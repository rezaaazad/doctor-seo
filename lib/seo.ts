import { load } from "cheerio";
import { read } from "./web";
export type Finding = { code: string; target?: string; state?: number };
export type Check = {
  code: string;
  findings: Finding[];
  title: string;
  state: number;
  detail: string;
  fix: string;
};
export function inspect(html: string, u: URL) {
  const $ = load(html),
    checks: Check[] = [];
  function add(
    input: string | Finding[],
    title: string,
    state: number,
    detail: string,
    fix: string,
  ) {
    const findings = typeof input === "string" ? [{ code: input }] : input;
    checks.push({
      code: state ? findings[0]?.code || "ok" : "ok",
      findings: state ? findings : [],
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
  function length(
    prefix: string,
    title: string,
    s: string,
    min: number,
    max: number,
  ) {
    const n = Array.from(s).length;
    add(
      prefix + (n ? "_length" : "_missing"),
      title,
      !n ? 2 : n < min || n > max ? 1 : 0,
      n + " نویسه • " + s,
      "متنی مرتبط بین " + min + " تا " + max + " نویسه بنویسید.",
    );
  }
  length("title", "عنوان صفحه", $("title").first().text().trim(), 30, 60);
  length("meta_description", "توضیح متا", meta("description"), 70, 160);
  const h = $("h1,h2,h3")
    .toArray()
    .map((e) => Number(e.name[1]));
  add(
    [
      ...(!h.includes(1)
        ? [{ code: "h1_missing", state: 2 }]
        : $("h1").length > 1
          ? [{ code: "h1_multiple" }]
          : []),
      ...(h.some((v, i) => v > (h[i - 1] || 0) + 1)
        ? [{ code: "heading_level_skip", state: 1 }]
        : []),
    ],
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
    !canonical.length
      ? "canonical_missing"
      : canonical.length > 1
        ? "canonical_multiple"
        : "canonical_invalid",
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
    "noindex_present",
    "اجازه نمایه‌سازی",
    /\b(noindex|none)\b/i.test(robots) ? 2 : 0,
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
    add(
      "html_" + key + "_invalid",
      key === "lang" ? "زبان" : "جهت متن",
      pattern.test(v) ? 0 : 1,
      v,
      fix,
    );
  }
  const missing = ["title", "image", "url", "type", "description"].filter(
    (k) =>
      !$('meta[property="og:' + k + '"]')
        .attr("content")
        ?.trim(),
  );
  add(
    "og_tags_missing",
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
    invalid ? "schema_invalid_json" : "schema_missing",
    "داده ساختاریافته",
    invalid ? 2 : types.size ? 0 : 1,
    (invalid ? "خطای JSON • " : "") + [...types].join("، "),
    "اسکیمای معتبر JSON-LD با @type متناسب اضافه کنید.",
  );
  if (!invalid && types.size) {
    const missingTypes = [
      {
        type: "Product",
        kind: "product",
        needed:
          $("body.single-product, meta[property='og:type'][content='product']")
            .length > 0,
      },
      {
        type: "FAQPage",
        kind: "faq",
        needed: $("h2,h3,h4")
          .toArray()
          .some((e) => /[؟?]$/.test($(e).text().trim())),
      },
      {
        type: "BreadcrumbList",
        kind: "breadcrumb",
        needed:
          u.pathname !== "/" &&
          $("body.single,body.page,body.single-product").length > 0,
      },
    ].filter((x) => x.needed && !types.has(x.type));
    for (const x of missingTypes)
      add(
        "schema_" + x.kind + "_missing",
        "اسکیمای " + x.type,
        1,
        "نوع " + x.type + " یافت نشد.",
        "پیش از افزودن، داده‌های واقعی صفحه را بررسی کنید.",
      );
  }
  const images = [
    ...new Set(
      $("img:not([alt])")
        .toArray()
        .map((e) => URL.parse($(e).attr("src") || "invalid:", u))
        .filter(
          (x) =>
            x && /^https?:$/.test(x.protocol) && !x.username && !x.password,
        )
        .map((x) => x!.href),
    ),
  ].slice(0, 200);
  const alt = $("img:not([alt])").length;
  add(
    images.length
      ? images.map((target) => ({ code: "image_alt_missing", target }))
      : "image_alt_missing",
    "متن جایگزین تصاویر",
    alt ? 1 : 0,
    alt + " تصویر بدون alt از " + $("img").length,
    "تصاویر معنادار را توصیف کنید و برای تصاویر تزئینی alt خالی بگذارید.",
  );
  const viewport = meta("viewport");
  add(
    "viewport_missing",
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
    "internal_links_none",
    "پیوندها",
    inside ? 0 : 1,
    inside + " داخلی • " + outside + " خارجی",
    "به صفحه‌های مرتبط سایت پیوند بدهید.",
  );
  const plugins = [
    /woocommerce/i.test(html) ? "woocommerce" : "",
    /yoast/i.test(html) ? "yoast" : "",
    /rank-math/i.test(html) ? "rankmath" : "",
  ].filter(Boolean);
  return {
    checks,
    links: [...links],
    add,
    site: {
      is_wordpress: /wp-(content|includes)|WordPress/i.test(html),
      seo_plugin: plugins.find((x) => x !== "woocommerce") || "unknown",
      detected_plugins: plugins,
    },
  };
}
export async function audit(raw: string) {
  const { html, u, status, chain } = await read(raw);
  const { checks, links, add, site } = inspect(html, u);
  add(
    status >= 400 ? "http_status_error" : "http_status_redirect",
    "پاسخ سرور",
    status >= 400 ? 2 : status >= 300 ? 1 : 0,
    String(status),
    "خطای سرور یا مسیر صفحه را رفع کنید.",
  );
  add(
    "redirect_chain",
    "مسیر تغییر نشانی",
    chain.length > 2 ? 1 : 0,
    chain.join("\n"),
    "به نشانی نهایی مستقیم پیوند دهید.",
  );
  const secure = u.protocol === "https:";
  add(
    "https_missing",
    "HTTPS و گواهی SSL",
    secure ? 0 : 2,
    secure
      ? "گواهی در اتصال نهایی تأیید شد."
      : "اتصال نهایی رمزگذاری نشده است.",
    "گواهی معتبر نصب و HTTP را به HTTPS هدایت کنید.",
  );
  const robotsFile = await read(u.origin + "/robots.txt").catch(() => null);
  const robotsText = robotsFile?.status === 200 ? robotsFile.html : "";
  const valid = /^\s*user-agent\s*:/im.test(robotsText);
  add(
    "robots_txt_invalid",
    "/robots.txt",
    valid ? 0 : 1,
    valid ? "در دسترس است." : "پاسخ معتبر یافت نشد.",
    "فایل معتبر را در ریشه سایت منتشر کنید.",
  );
  let sitemap = "";
  for (const candidate of sitemapUrls(u, robotsText)) {
    const file = await read(candidate).catch(() => null);
    if (file?.status === 200 && /<(urlset|sitemapindex)\b/i.test(file.html)) {
      sitemap = candidate;
      break;
    }
  }
  add(
    "sitemap_missing",
    "/sitemap.xml",
    sitemap ? 0 : 1,
    sitemap || "پاسخ معتبر یافت نشد.",
    "نشانی نقشه سایت را در robots.txt درج کنید.",
  );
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
    [
      ...broken.map((x) => ({
        code: "broken_links",
        target: x.slice(x.indexOf(" ") + 1),
        state: 2,
      })),
      ...unknown.map((target) => ({
        code: "links_unverified",
        target,
        state: 1,
      })),
    ],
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
  return { checks, site, finalUrl: u.href };
}

export function sitemapUrls(u: URL, text: string) {
  const urls = new Set(
    ["/sitemap.xml", "/wp-sitemap.xml", "/sitemap_index.xml"].map(
      (p) => u.origin + p,
    ),
  );
  for (const m of text.matchAll(/^[ \t]*sitemap\s*:\s*([^\s#]+)/gim)) {
    const v = URL.parse(m[1], u.origin);
    if (v?.origin === u.origin && !v.username && !v.password) urls.add(v.href);
    if (urls.size >= 6) break;
  }
  return [...urls];
}
