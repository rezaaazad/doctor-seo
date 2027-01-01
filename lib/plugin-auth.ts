import { createHmac, randomBytes, timingSafeEqual, verify } from "node:crypto";
import type { PluginConnection } from "@prisma/client";
import { db, hash } from "./auth";
import { domain } from "./issues";

const messages: Record<string, string> = {
  invalid_request: "درخواست نامعتبر است.",
  bad_signature: "امضای درخواست معتبر نیست.",
  stale_timestamp: "ساعت سرور را بررسی کنید.",
  nonce_reused: "درخواست تکراری است.",
  challenge_expired: "کد اتصال نامعتبر یا منقضی است.",
  license_invalid: "مجوز معتبر نیست.",
  license_expired: "مهلت مجوز تمام شده است.",
  license_revoked: "مجوز لغو شده است.",
  domain_mismatch: "دامنه با اتصال مطابقت ندارد.",
  seo_fix_not_subscribed: "اشتراک فعال تعمیر سئو لازم است.",
  report_not_found: "گزارشی برای این دامنه یافت نشد.",
  report_not_structured: "لطفاً صفحه را دوباره واکاوی کنید.",
  connection_exists: "ابتدا اتصال قبلی را قطع کنید.",
  quota_exceeded: "سهمیه تمام شده است.",
  busy: "سرویس فعلاً در دسترس نیست. کمی بعد تلاش کنید.",
};
export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export function fail(status = 400, code = "invalid_request"): never {
  throw json({ error: { code, message: messages[code] } }, status);
}
export async function safe(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Response) return e;
    return json({ error: { code: "busy", message: messages.busy } }, 503);
  }
}
export function hostOf(url: string) {
  try {
    return domain(url);
  } catch {
    fail();
  }
}
export async function issueCode(owner: string, id: string) {
  const report = await db.report.findFirst({
    where: { id, owner },
    select: { url: true },
  });
  if (!report) fail(404, "report_not_found");
  const host = hostOf(report.url);
  const code = randomBytes(24).toString("hex");
  await db.$transaction([
    db.pluginChallenge.deleteMany({
      where: { OR: [{ owner, host }, { expires: { lte: new Date() } }] },
    }),
    db.pluginChallenge.create({
      data: {
        owner,
        host,
        hash: hash(code),
        expires: new Date(Date.now() + 300000),
      },
    }),
  ]);
  return { connection_code: code, expires_in: 300 };
}
function secret(id: string) {
  const key = process.env.PLUGIN_HMAC_SECRET;
  if (!key || Buffer.byteLength(key) < 32) fail(503, "busy");
  return createHmac("sha256", key)
    .update("dssc-v1:" + id)
    .digest("base64");
}
export function monthKey(owner: string) {
  return (
    "plugin-ai:" +
    new Date()
      .toLocaleDateString("sv-SE", { timeZone: "Asia/Tehran" })
      .slice(0, 7) +
    ":" +
    owner
  );
}
export async function entitlement(
  c: Pick<PluginConnection, "owner" | "host" | "licenseExpires">,
  required = true,
) {
  const { owner, host, licenseExpires } = c;
  const sub = await db.pluginEntitlement.findUnique({
    where: { owner_host: { owner, host } },
  });
  const expired = licenseExpires && licenseExpires <= new Date();
  if (required && expired) fail(403, "license_expired");
  if (required && sub?.revoked) fail(403, "license_revoked");
  const enabled = !!sub && !sub.revoked && !expired && sub.expires > new Date();
  if (required && !enabled) fail(402, "seo_fix_not_subscribed");
  const usage = await db.quota.findUnique({ where: { key: monthKey(owner) } });
  return {
    license_tier: sub?.tier,
    report_owner: owner,
    seo_fix: {
      enabled,
      plan: "seo_fix_monthly",
      expires_at: sub?.expires,
      monthly_ai_quota: sub?.aiLimit ?? 0,
      monthly_fix_quota: sub?.fixLimit ?? 0,
      used_ai_quota: usage?.count ?? 0,
    },
  };
}
function license(input: unknown, host: string) {
  if (input == null) return null;
  try {
    const { payload, signature } = input as {
      payload: string;
      signature: string;
    };
    const raw = Buffer.from(payload, "base64");
    if (
      !verify(
        "RSA-SHA256",
        raw,
        process.env.DSSC_LICENSE_PUBLIC_KEY!.replace(/\\n/g, "\n"),
        Buffer.from(signature, "base64"),
      )
    )
      fail(403, "license_invalid");
    const data = JSON.parse(raw.toString());
    if (hostOf("https://" + data.host) !== host) fail(403, "domain_mismatch");
    const expires = new Date(Number(data.expires) * 1000);
    if (!Number.isFinite(expires.getTime())) fail(403, "license_invalid");
    return expires;
  } catch (e) {
    if (e instanceof Response) throw e;
    fail(403, "license_invalid");
  }
}
export async function connect(body: Record<string, unknown>) {
  if (
    typeof body.connection_code !== "string" ||
    typeof body.host !== "string" ||
    !body.host ||
    /[\s/@:?#]/.test(body.host)
  )
    fail();
  const host = hostOf("https://" + body.host);
  const digest = hash(body.connection_code);
  const challenge = await db.pluginChallenge.findUnique({
    where: { hash: digest },
  });
  if (!challenge || challenge.expires <= new Date())
    fail(401, "challenge_expired");
  if (
    host !== challenge.host ||
    (body.site_url && hostOf(String(body.site_url)) !== host)
  )
    fail(403, "domain_mismatch");
  const c = {
    id: "con_" + randomBytes(24).toString("hex"),
    owner: challenge.owner,
    host,
    licenseExpires: license(body.license, host),
  };
  const status = await entitlement(c);
  const connection_secret = secret(c.id);
  await db.$transaction(async (tx) => {
    const used = await tx.pluginChallenge.deleteMany({
      where: { hash: digest, expires: { gt: new Date() } },
    });
    if (!used.count) fail(401, "challenge_expired");
    const inserted = await tx.pluginConnection.createMany({
      data: [c],
      skipDuplicates: true,
    });
    if (!inserted.count) fail(409, "connection_exists");
  });
  return json({ ...status, connection_id: c.id, connection_secret });
}
export async function authenticate(req: Request, raw: string) {
  const h = (k: string) => req.headers.get("X-DSSC-" + k) || "";
  const id = h("Connection"),
    ts = h("Timestamp"),
    nonce = h("Nonce"),
    sig = h("Signature");
  if (!/^\d{10}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300)
    fail(401, "stale_timestamp");
  if (
    !/^[a-f0-9]{32}$/.test(nonce) ||
    !/^con_[a-f0-9]{48}$/.test(id) ||
    !/^[a-f0-9]{64}$/.test(sig)
  )
    fail(401, "bad_signature");
  const url = new URL(req.url);
  const canonical = [
    req.method,
    url.pathname + url.search,
    ts,
    nonce,
    hash(raw),
  ].join("\n");
  const expected = createHmac("sha256", secret(id)).update(canonical).digest();
  if (!timingSafeEqual(expected, Buffer.from(sig, "hex")))
    fail(401, "bad_signature");
  const c = await db.pluginConnection.findUnique({ where: { id } });
  if (!c) fail(401, "bad_signature");
  await db.pluginNonce.deleteMany({ where: { expires: { lt: new Date() } } });
  const saved = await db.pluginNonce.createMany({
    data: [
      { connectionId: id, nonce, expires: new Date((Number(ts) + 301) * 1000) },
    ],
    skipDuplicates: true,
  });
  if (!saved.count) fail(401, "nonce_reused");
  return c;
}
