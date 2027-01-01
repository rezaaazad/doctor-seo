import { randomUUID } from "node:crypto";
import type { PluginConnection } from "@prisma/client";
import { db, quota, reserve } from "./auth";
import {
  authenticate,
  connect,
  entitlement,
  fail,
  hostOf,
  json,
  monthKey,
  safe,
} from "./plugin-auth";
import { acquire, analyze } from "./scan";
import { suggest } from "./services";
import type { Structured } from "./issues";
import { normalize } from "./web";

function same(c: PluginConnection, url: unknown): asserts url is string {
  if (typeof url !== "string" || hostOf(url) !== c.host)
    fail(403, "domain_mismatch");
}
async function report(
  c: PluginConnection,
  id?: string,
  filter?: string | null,
) {
  if (filter) same(c, filter);
  const rows = await db.report.findMany({
    where: {
      owner: c.owner,
      ...(id ? { id } : {}),
      ...(filter ? { url: normalize(filter).href } : {}),
    },
    select: { id: true, url: true },
    orderBy: [{ created: "desc" }, { id: "desc" }],
  });
  const matches = rows.filter((r) => hostOf(r.url) === c.host);
  if (!matches.length) fail(404, "report_not_found");
  const row = await db.report.findFirst({
    where: { id: matches[0].id, owner: c.owner },
    select: { data: true },
  });
  const r = (row?.data as { issues_v1?: Structured } | null)?.issues_v1;
  if (!r) fail(409, "report_not_structured");
  same(c, r.scanned_url);
  same(c, r.final_url);
  return { report: r, previous_report_id: matches[1]?.id ?? null };
}
export function compare(before: Structured, after: Structured) {
  const a = new Set(before.issues.map((x) => x.id)),
    b = new Set(after.issues.map((x) => x.id));
  return {
    before: { report_id: before.report_id, scores: before.scores },
    after: { report_id: after.report_id, scores: after.scores },
    resolved: [...a].filter((i) => !b.has(i)),
    remaining: [...a].filter((i) => b.has(i)),
    new: [...b].filter((i) => !a.has(i)),
  };
}
type Schedule = (task: () => Promise<void>) => void;
async function enqueue(
  c: PluginConnection,
  b: Record<string, unknown>,
  schedule: Schedule,
) {
  if (
    typeof b.baseline_report_id !== "string" ||
    !b.baseline_report_id ||
    !Array.isArray(b.urls) ||
    !b.urls.length ||
    b.urls.length > 20
  )
    fail();
  for (const url of b.urls) same(c, url);
  const { report: before } = await report(c, b.baseline_report_id);
  const release = acquire();
  if (!release) fail(503, "busy");
  const id = "job_" + randomUUID();
  try {
    if (!(await reserve(quota(c.owner, "")))) fail(429, "quota_exceeded");
    await db.rescanJob.create({
      data: {
        id,
        connectionId: c.id,
        baseline: before.report_id,
        status: "queued",
      },
    });
    schedule(async () => {
      try {
        await db.rescanJob.update({
          where: { id },
          data: { status: "running" },
        });
        // Each baseline represents one document. Image/attachment URLs are not pages to scan.
        const after = await analyze(
          before.scanned_url,
          c.owner,
          b.include_psi !== false,
          c.host,
        );
        await db.rescanJob.update({
          where: { id },
          data: { status: "done", result: compare(before, after) },
        });
      } catch {
        await db.rescanJob.update({
          where: { id },
          data: { status: "failed" },
        });
      } finally {
        release();
      }
    });
  } catch (e) {
    release();
    throw e;
  }
  return json({ job_id: id, status: "queued" }, 202);
}
export function plugin(req: Request, schedule: Schedule) {
  return safe(async () => {
    const url = new URL(req.url);
    const path = url.pathname.slice("/api/plugin/v1/".length);
    const route = req.method + " " + path;
    if (Number(req.headers.get("content-length")) > 65536) fail();
    const raw = await req.text();
    if (Buffer.byteLength(raw) > 65536) fail();
    let b: Record<string, unknown> = {};
    if (req.method === "POST") {
      try {
        b = JSON.parse(raw);
      } catch {
        fail();
      }
      if (!b || typeof b !== "object" || Array.isArray(b)) fail();
    }
    if (route === "POST connect") return connect(b);
    const c = await authenticate(req, raw);
    if (route === "DELETE connection") {
      await db.pluginConnection.delete({ where: { id: c.id } });
      return json({ disconnected: true });
    }
    if (route === "GET connection")
      return json({
        connection_id: c.id,
        host: c.host,
        ...(await entitlement(c, false)),
      });
    if (route === "GET reports/latest")
      return json(await report(c, undefined, url.searchParams.get("url")));
    if (/^GET reports\/[\w-]+$/.test(route))
      return json(await report(c, path.split("/")[1]));
    if (/^GET rescans\/[\w-]+$/.test(route)) {
      const job = await db.rescanJob.findFirst({
        where: { id: path.split("/")[1], connectionId: c.id },
      });
      if (!job) fail(404, "report_not_found");
      const stale =
        ["queued", "running"].includes(job.status) &&
        Date.now() - job.created.getTime() > 210000;
      return json({
        job_id: job.id,
        status: stale ? "failed" : job.status,
        ...(job.result as object),
      });
    }
    if (route === "POST fixes") {
      if (
        typeof b.report_id !== "string" ||
        !b.report_id ||
        typeof b.batch_id !== "string" ||
        !b.batch_id ||
        b.batch_id.length > 100 ||
        !Array.isArray(b.results) ||
        b.results.length > 20
      )
        fail();
      const { report: r } = await report(c, b.report_id);
      for (const x of b.results) {
        if (
          !x ||
          !r.issues.some((i) => i.id === x.issue_id && i.code === x.code) ||
          !["applied", "failed", "skipped", "rolled_back"].includes(x.status)
        )
          fail();
        same(c, x.url);
      }
      const key = { connectionId: c.id, batchId: b.batch_id };
      const saved = await db.fixResult.upsert({
        where: { connectionId_batchId: key },
        create: { ...key, reportId: b.report_id, results: b.results },
        update: {},
      });
      if (saved.reportId !== b.report_id) fail(409);
      return json({
        accepted: (saved.results as unknown[]).length,
        rejected: [],
      });
    }
    const sub = (await entitlement(c)).seo_fix;
    if (route === "POST rescans") return enqueue(c, b, schedule);
    if (route === "POST ai/suggest") {
      if (
        typeof b.kind !== "string" ||
        !["meta_title", "meta_description", "image_alt"].includes(b.kind) ||
        !b.context ||
        typeof b.context !== "object" ||
        raw.length > 16000
      )
        fail();
      if (!process.env.AI_API_KEY) fail(503, "busy");
      const key = monthKey(c.owner),
        limit = sub.monthly_ai_quota;
      if (limit <= 0 || !(await reserve({ key, limit })))
        fail(429, "quota_exceeded");
      const suggestion = await suggest(b.kind, b.context).catch(() => null);
      if (!suggestion) {
        await db.quota.update({
          where: { key },
          data: { count: { decrement: 1 } },
        });
        fail(503, "busy");
      }
      const used = (await db.quota.findUniqueOrThrow({ where: { key } })).count;
      return json({
        suggestion,
        quota: { used, limit, remaining: Math.max(0, limit - used) },
      });
    }
    fail(404);
  });
}
