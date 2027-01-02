import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID, randomBytes } from "node:crypto";
import { db, hash, reserve } from "./auth";
import { inspect, sitemapUrls } from "./seo";
import { parseSpeed } from "./services";
import { structured, issueId } from "./issues";
import { plugin, compare } from "./plugin";
import { issueCode, monthKey } from "./plugin-auth";

test("robots defaults, sitemap directives, stable src and Lighthouse ids", () => {
  const u = new URL("https://example.org/");
  const a = inspect(
    '<h1>x</h1><h1>y</h1><h3>z</h3><img src="/a.jpg"><img alt="" src="/b.jpg">',
    u,
  );
  assert.equal(a.checks[4].state, 0);
  assert.deepEqual(
    sitemapUrls(
      u,
      "SITEMAP: https://example.org/custom.xml\nSitemap: https://other.test/x",
    ),
    ["sitemap", "wp-sitemap", "sitemap_index", "custom"].map(
      (x) => u.href + x + ".xml",
    ),
  );
  const mobile = parseSpeed({
    lighthouseResult: {
      categories: {},
      audits: {
        "color-contrast": {
          score: 0,
          title: "example",
          description: "example",
        },
      },
    },
  });
  assert.equal(mobile.issues[0].id, "color-contrast");
  const r = structured(
    "r",
    u.href,
    u.href,
    { mobile, desktop: null, checks: a.checks },
    a.site,
  );
  const codes = r.issues.map((x) => x.code);
  for (const code of [
    "h1_multiple",
    "heading_level_skip",
    "a11y_color_contrast",
    "title_missing",
  ])
    assert(codes.includes(code));
  const alt = r.issues.filter((x) => x.code === "image_alt_missing");
  assert.equal(alt.length, 1);
  assert.equal(
    alt[0].id,
    issueId("image_alt_missing", u.href + "#fragment", u.href + "a.jpg"),
  );
  assert.deepEqual(
    compare(r, { ...r, issues: r.issues.filter((x) => x !== alt[0]) }).resolved,
    [alt[0].id],
  );
});
test(
  "plugin ownership, one-use codes, replay, quota and disconnect",
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    assert.equal(process.env.DATABASE_URL, process.env.TEST_DATABASE_URL);
    process.env.PLUGIN_HMAC_SECRET = randomBytes(32).toString("hex");
    const owner = randomUUID(),
      host = owner + ".test",
      url = "https://" + host + "/",
      id = randomUUID(),
      other = randomUUID(),
      foreign = randomUUID();
    const { site, checks } = inspect("", new URL(url));
    const r = structured(
      id,
      url,
      url,
      { checks, mobile: null, desktop: null },
      site,
    );
    const data = JSON.parse(JSON.stringify({ issues_v1: r }));
    await db.report.createMany({
      data: [
        { id, owner, url, data },
        { id: other, url, owner: other, data },
        { id: foreign, url: "https://another.test/", owner, data },
      ],
    });
    await db.pluginEntitlement.create({
      data: {
        owner,
        host,
        tier: "business",
        aiLimit: 1,
        expires: new Date(Date.now() + 360000),
      },
    });
    const base = "https://seo.test/api/plugin/v1/";
    const call = (req: Request) =>
      plugin(req, () => {
        throw Error("unexpected job");
      });
    const code = await issueCode(owner, id);
    const post = (h = host) =>
      call(
        new Request(base + "connect", {
          method: "POST",
          body: JSON.stringify({ ...code, host: h }),
        }),
      );
    assert.equal((await post("other.test")).status, 403);
    await assert.rejects(issueCode(owner, other));
    const res = await post();
    assert.equal(res.status, 200);
    const { connection_id: cid, connection_secret: secret } = await res.json();
    t.after(async () => {
      await db.pluginNonce.deleteMany({ where: { connectionId: cid } });
      await db.pluginConnection.deleteMany({ where: { id: cid } });
      await db.pluginEntitlement.deleteMany({ where: { owner } });
      await db.fixResult.deleteMany({ where: { connectionId: cid } });
      await db.report.deleteMany({
        where: { id: { in: [id, other, foreign] } },
      });
      await db.quota.deleteMany({ where: { key: monthKey(owner) } });
    });
    assert.equal((await post()).status, 401);
    function signed(
      path: string,
      body?: object,
      ts = Math.floor(Date.now() / 1000),
      method = body ? "POST" : "GET",
    ) {
      const nonce = randomBytes(16).toString("hex"),
        raw = JSON.stringify(body);
      const sig = createHmac("sha256", secret)
        .update(
          [method, "/api/plugin/v1/" + path, ts, nonce, hash(raw || "")].join(
            "\n",
          ),
        )
        .digest("hex");
      return new Request(base + path, {
        method,
        body: raw,
        headers: {
          "X-DSSC-Connection": cid,
          "X-DSSC-Signature": sig,
          "X-DSSC-Nonce": nonce,
          "X-DSSC-Timestamp": String(ts),
        },
      });
    }
    const req = signed("reports/latest");
    assert.equal((await (await call(req)).json()).report.report_id, id);
    assert.equal((await call(req)).status, 401);
    const bad = signed("connection");
    bad.headers.set("X-DSSC-Signature", "0".repeat(64));
    assert.equal((await call(bad)).status, 401);
    assert.equal(
      (await call(signed("connection", undefined, 1000000000))).status,
      401,
    );
    for (const i of [other, foreign])
      assert.equal((await call(signed("reports/" + i))).status, 404);
    assert.equal(
      (
        await call(
          signed("rescans", {
            baseline_report_id: id,
            urls: ["https://other.test"],
          }),
        )
      ).status,
      403,
    );
    const batch = {
      report_id: id,
      batch_id: randomUUID(),
      results: [
        {
          issue_id: r.issues[0].id,
          code: r.issues[0].code,
          url,
          status: "applied",
        },
      ],
    };
    for (let n = 0; n < 2; n++)
      assert.equal((await call(signed("fixes", batch))).status, 200);
    assert.equal(await db.fixResult.count({ where: { connectionId: cid } }), 1);
    await reserve({ key: monthKey(owner), limit: 1 });
    process.env.AI_API_KEY = randomUUID();
    assert.equal(
      (await call(signed("ai/suggest", { kind: "image_alt", context: {} })))
        .status,
      429,
    );
    assert.equal(
      (await call(signed("connection", undefined, undefined, "DELETE"))).status,
      200,
    );
    assert.equal((await call(signed("connection"))).status, 401);
  },
);
