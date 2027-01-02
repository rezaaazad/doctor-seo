import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { verify, quota, reserve, db } from "./auth";
import { publicIP, normalize, resolveTarget } from "./web";
import { inspect } from "./seo";
import { parseSpeed } from "./services";
test("SEO boundaries and graph", () => {
  for (const n of [29, 30, 60, 61]) {
    const { checks, links } = inspect(
      "<title>" +
        "ت".repeat(n) +
        '</title><meta name="description" content="' +
        "a".repeat(70) +
        '"><meta name="robots" content="NOINDEX"><h1>A</h1><h3>B</h3><img><script type="application/ld+json">{"@graph":[{"@type":"Product"}]}</script><a href="/abc">a</a>',
      new URL("https://example.org"),
    );
    assert.equal(checks[0].state, +(n < 30 || n > 60));
    assert.equal(checks[1].state, 0);
    assert.equal(checks[2].state, 1);
    assert.equal(checks[4].state, 2);
    assert(checks.some((x) => x.detail === "Product"));
    assert.deepEqual(links, ["https://example.org/abc"]);
  }
});
test("SSRF rejects internal, mapped, alternate notation and non-web URLs", async () => {
  for (const a of [
    "::1",
    "::ffff:127.0.0.1",
    "10.2.3.4",
    "192.168.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "fc00::1",
    "0.0.0.0",
    "172.31.0.1",
  ])
    assert(!publicIP(a));
  assert(publicIP("8.8.8.8"));
  for (const url of ["file:///tmp", "ftp://test", "https://user@example.com"])
    assert.throws(() => normalize(url));
  for (const url of ["http://2130706433", "http://[::1]", "https://localhost"])
    await assert.rejects(
      resolveTarget(normalize(url), AbortSignal.timeout(1000)),
    );
});
test("JWT signature, algorithm, lifetime, mandatory fields", async () => {
  const secret = randomBytes(32).toString("hex");
  const now = Math.floor(Date.now() / 1000);
  const sign = (ttl = 60, alg = "HS256", role = "user", iat = now) =>
    new SignJWT({
      role,
      fullName: "رضا",
      phone: "test",
      jti: "test",
      sub: "id",
      iat,
      exp: iat + ttl,
    })
      .setProtectedHeader({ alg })
      .sign(Buffer.from(secret));
  assert.equal((await verify(await sign(), secret)).owner, "id");
  for (const t of [
    await sign(61),
    await sign(60, "HS512"),
    await sign(60, "HS256", ""),
    await sign(60, "HS256", "user", now - 80),
  ])
    await assert.rejects(verify(t, secret));
  await assert.rejects(verify(await sign(), secret + "x"));
});
test("quota uses Tehran midnight and stable identities", () => {
  const q = (time: string) =>
    quota(undefined, "8.8.8.8", new Date("2026-12-01T" + time + "Z"));
  assert.notEqual(q("20:29:59").key, q("20:30:00").key);
  assert.equal(q("20:30:00").limit, 3);
  assert.equal(quota("user", "").limit, 30);
});
test(
  "concurrent database quota",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    assert.equal(process.env.DATABASE_URL, process.env.TEST_DATABASE_URL);
    for (const limit of [3, 30]) {
      const key = randomUUID();
      const results = await Promise.all(
        Array.from({ length: limit + 5 }, () => reserve({ key, limit })),
      );
      assert.equal(results.filter(Boolean).length, limit);
      await db.quota.delete({ where: { key } });
    }
  },
);
test("CrUX INP fallback and missing data", () => {
  const s = parseSpeed({
    loadingExperience: {
      metrics: {
        INTERACTION_TO_NEXT_PAINT: { percentile: 210, category: "AVERAGE" },
      },
    },
    lighthouseResult: {
      categories: { performance: { score: 0.91 } },
      audits: {},
    },
  });
  assert.equal(s.metrics[1].state, 1);
  assert.equal(s.metrics[0].value, "—");
  assert.deepEqual(s.scores, [91, null, null, null]);
});

test("PSI and AI adapters use expected endpoints and omit screenshots from prompt", async () => {
  const { MockAgent, getGlobalDispatcher, setGlobalDispatcher } =
    await import("undici");
  const { speed, explain } = await import("./services");
  const previous = getGlobalDispatcher(),
    mock = new MockAgent();
  const env = process.env;
  process.env = {
    ...env,
    AI_BASE_URL: "https://ai.example/v1",
    AI_API_KEY: randomUUID(),
    PSI_API_KEY: randomUUID(),
    OUTBOUND_PROXY_URL: "",
  };
  mock.disableNetConnect();
  setGlobalDispatcher(mock);
  try {
    for (const strategy of ["mobile", "desktop"]) {
      mock
        .get("https://www.googleapis.com")
        .intercept({
          path: (path) => {
            const u = new URL(path, "https://www.googleapis.com");
            return (
              u.pathname === "/pagespeedonline/v5/runPagespeed" &&
              u.searchParams.get("strategy") === strategy &&
              u.searchParams.getAll("category").length === 4
            );
          },
        })
        .reply(200, {
          lighthouseResult: {
            categories: { seo: { score: 0.8 } },
            audits: {
              "final-screenshot": { details: { data: "image-sentinel" } },
            },
          },
        });
    }
    const [mobile, desktop] = await Promise.all(
      ["mobile", "desktop"].map((s) => speed("https://example.org", s)),
    );
    assert.equal(desktop?.scores[1], 80);
    mock
      .get("https://ai.example")
      .intercept({
        path: "/v1/chat/completions",
        method: "POST",
        body: (s) => !s.includes("image-sentinel") && s.includes("scores"),
      })
      .reply(200, { choices: [{ message: { content: "نتیجه" } }] });
    assert.equal(await explain({ mobile, desktop, checks: [] }), "نتیجه");
    mock.assertNoPendingInterceptors();
  } finally {
    process.env = env;
    setGlobalDispatcher(previous);
    await mock.close();
  }
});
