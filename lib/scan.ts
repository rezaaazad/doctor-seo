import { randomUUID } from "node:crypto";
import { db } from "./auth";
import { audit } from "./seo";
import { speed, explain } from "./services";
import { structured, domain } from "./issues";
let active = 0;
export function acquire() {
  if (active >= 2) return null;
  active++;
  return () => {
    active--;
  };
}
export async function analyze(
  url: string,
  owner?: string,
  psi = true,
  host?: string,
) {
  const [mobile, desktop, result] = await Promise.all([
    !psi ? null : speed(url, "mobile").catch(() => null),
    !psi ? null : speed(url, "desktop").catch(() => null),
    audit(url).catch((e) => ({
      finalUrl: url,
      site: {
        is_wordpress: false,
        seo_plugin: "unknown",
        detected_plugins: [],
      },
      checks: [
        {
          code: "page_fetch_failed",
          findings: [{ code: "page_fetch_failed" }],
          title: "دریافت صفحه و اعتبار SSL",
          state: 2,
          detail: /CERT|TLS|SSL/.test(e.code || "")
            ? "گواهی یا اتصال امن معتبر نیست."
            : "دریافت صفحه در محدوده زمان، حجم یا سیاست امنیتی ممکن نشد.",
          fix: "گواهی، مسیر انتقال و دسترسی خزنده را بررسی کنید.",
        },
      ],
    })),
  ]);

  const { checks, site, finalUrl } = result;
  if (
    host &&
    (domain(finalUrl) !== host ||
      checks.some((x) => x.code === "page_fetch_failed"))
  )
    throw Error("scan failed");
  const id = randomUUID();
  const basic = { mobile, desktop, checks };
  const issues_v1 = structured(id, url, finalUrl, basic, site);
  const interpretation = host ? null : await explain(basic).catch(() => null);
  await db.report.create({
    data: {
      owner,
      url,
      id,
      data: JSON.parse(JSON.stringify({ ...basic, issues_v1 })),
      interpretation,
    },
    select: { id: true },
  });
  return issues_v1;
}
