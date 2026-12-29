import { load } from "cheerio";
import { read } from "./web";
export type Check = {
  title: string;
  state: number;
  detail: string;
  fix: string;
};
export function inspect(html: string, u: URL) {
  const $ = load(html),
    checks: Check[] = [];
  function add(title: string, state: number, detail: string, fix: string) {
    checks.push({
      title,
      state,
      detail: detail.slice(0, 4000) || "یافت نشد",
      fix,
    });
  }
  const meta = (key: string) =>
    $('meta[name="' + key + '" i]')
      .first()
      .attr("content")
      ?.trim() || "";
  function length(title: string, s: string, min: number, max: number) {
    const n = Array.from(s).length;
    add(
      title,
      !n ? 2 : n < min || n > max ? 1 : 0,
      n + " نویسه • " + s,
      "متنی مرتبط بین " + min + " تا " + max + " نویسه بنویسید.",
    );
  }
  length("عنوان صفحه", $("title").first().text().trim(), 30, 60);
  length("توضیح متا", meta("description"), 70, 160);
  const h = $("h1,h2,h3")
    .toArray()
    .map((e) => Number(e.name[1]));
  add(
    "ساختار تیترها",
    !h.includes(1)
      ? 2
      : $("h1").length !== 1 || h.some((v, i) => v > (h[i - 1] || 0) + 1)
        ? 1
        : 0,
    [1, 2, 3].map((n) => "H" + n + " × " + $("h" + n).length).join(" • "),
    "یک H1 و سپس زیرعنوان‌ها را بدون پرش سطح قرار دهید.",
  );
  const canonical = $('link[rel~="canonical" i]');
  const href = canonical.attr("href")?.trim();
  add(
    "نشانی اصلی",
    canonical.length === 1 &&
      href &&
      /^https?:$/.test(URL.parse(href, u)?.protocol || "")
      ? 0
      : 1,
    href || "",
    "یک canonical معتبر برای نسخه اصلی تعیین کنید.",
  );
  const robots = $('meta[name="robots" i],meta[name="googlebot" i]')
    .toArray()
    .map((e) => $(e).attr("content"))
    .join(", ");
  add(
    "اجازه نمایه‌سازی",
    /\b(noindex|none)\b/i.test(robots) ? 2 : robots ? 0 : 1,
    robots || "دستور متا وجود ندارد و نمایه‌سازی پیش‌فرض آزاد است.",
    "برای صفحه عمومی دستور noindex را حذف و index,follow را تنظیم کنید.",
  );
  for (const [key, pattern, fix] of [
    [
      "lang",
      /^[a-z]{2,3}(-[a-z0-9]+)*$/i,
      "زبان را با lang مانند fa مشخص کنید.",
    ],
    ["dir", /^(rtl|ltr|auto)$/, "برای فارسی dir را rtl بگذارید."],
  ] as const) {
    const v = $("html").attr(key) || "";
    add(key === "lang" ? "زبان" : "جهت متن", pattern.test(v) ? 0 : 1, v, fix);
  }
  const missing = ["title", "image", "url", "type", "description"].filter(
    (k) =>
      !$('meta[property="og:' + k + '"]')
        .attr("content")
        ?.trim(),
  );
  add(
    "پیش‌نمایش اجتماعی",
    +!!missing.length,
    missing.length
      ? "موارد ناقص " + missing.join("، ")
      : "برچسب‌های اصلی کامل‌اند.",
    "برچسب‌های Open Graph ناقص را در سرصفحه اضافه کنید.",
  );
  const types = new Set<string>();
  let invalid = false;
  $('script[type="application/ld+json"]').each((_, e) => {
    try {
      const stack = [JSON.parse($(e).text())];
      while (stack.length) {
        const obj = stack.pop();
        if (!obj || typeof obj !== "object") continue;
        for (const t of [obj["@type"]].flat())
          if (typeof t === "string") types.add(t);
        for (const x of Object.values(obj))
          if (typeof x === "object") stack.push(x);
      }
    } catch {
      invalid = true;
    }
  });
  add(
    "داده ساختاریافته",
    invalid ? 2 : types.size ? 0 : 1,
    (invalid ? "خطای JSON • " : "") + [...types].join("، "),
    "اسکیمای معتبر JSON-LD با @type متناسب اضافه کنید.",
  );
  const alt = $("img:not([alt])").length;
  add(
    "متن جایگزین تصاویر",
    alt ? 1 : 0,
    alt + " تصویر بدون alt از " + $("img").length,
    "تصاویر معنادار را توصیف کنید و برای تصاویر تزئینی alt خالی بگذارید.",
  );
  const viewport = meta("viewport");
  add(
    "نمای موبایل",
    /width\s*=\s*device-width/i.test(viewport) ? 0 : 2,
    viewport,
    "در viewport مقدار width=device-width را قرار دهید.",
  );
  const links = new Set<string>();
  let inside = 0,
    outside = 0;
  const base = URL.parse($("base").attr("href") || "", u) || u;
  $("a[href]").each((_, e) => {
    const link = URL.parse($(e).attr("href")!, base);
    if (
      !link ||
      !/^https?:$/.test(link.protocol) ||
      link.username ||
      link.password
    )
      return;
    link.hash = "";
    if (link.origin === u.origin) inside++;
    else outside++;
    if (links.size < 30 && link.href !== u.href) links.add(link.href);
  });
  add(
    "پیوندها",
    inside ? 0 : 1,
    inside + " داخلی • " + outside + " خارجی",
    "به صفحه‌های مرتبط سایت پیوند بدهید.",
  );
  return { checks, links: [...links], add };
}
export async function audit(raw: string) {
  const { html, u, status, chain } = await read(raw);
  const { checks, links, add } = inspect(html, u);
  add(
    "پاسخ سرور",
    status >= 400 ? 2 : status >= 300 ? 1 : 0,
    String(status),
    "خطای سرور یا مسیر صفحه را رفع کنید.",
  );
  add(
    "مسیر تغییر نشانی",
    chain.length > 2 ? 1 : 0,
    chain.join("\n"),
    "به نشانی نهایی مستقیم پیوند دهید.",
  );
  const secure = u.protocol === "https:";
  add(
    "HTTPS و گواهی SSL",
    secure ? 0 : 2,
    secure
      ? "گواهی در اتصال نهایی تأیید شد."
      : "اتصال نهایی رمزگذاری نشده است.",
    "گواهی معتبر نصب و HTTP را به HTTPS هدایت کنید.",
  );
  for (const path of ["/robots.txt", "/sitemap.xml"]) {
    const file = await read(u.origin + path).catch(() => null);
    const ok =
      file?.status === 200 &&
      (path.endsWith("xml")
        ? /<(urlset|sitemapindex)\b/i
        : /^\s*user-agent\s*:/im
      ).test(file.html);
    add(
      path,
      ok ? 0 : 1,
      ok ? "در دسترس است." : "پاسخ معتبر یافت نشد.",
      "فایل معتبر را در ریشه سایت منتشر کنید.",
    );
  }
  const broken: string[] = [],
    unknown: string[] = [];
  let index = 0;
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (index < links.length) {
        const url = links[index++];
        const code = await read(url, true)
          .then((r) => r.status)
          .catch(() => 0);
        if ([404, 410].includes(code) || code >= 500)
          broken.push(code + " " + url);
        else if (!code || code >= 300) unknown.push(url);
      }
    }),
  );
  add(
    "سلامت پیوندها",
    broken.length ? 2 : unknown.length ? 1 : 0,
    links.length +
      " بررسی • " +
      broken.length +
      " خراب • " +
      unknown.length +
      " نامشخص\n" +
      broken.join("\n") +
      (unknown.length ? "\nنامشخص\n" + unknown.join("\n") : ""),
    "مقصدهای خراب را اصلاح و پاسخ‌های نامشخص HEAD را دستی بررسی کنید.",
  );
  return checks;
}
