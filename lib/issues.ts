import { createHash } from "node:crypto";
import type { ReportData, Speed } from "./services";
import { normalize } from "./web";

export function domain(url: string) {
  return normalize(url)
    .hostname.toLowerCase()
    .replace(/^www\./, "")
    .replace(/\.$/, "");
}
export function issueId(code: string, url: string, target = "") {
  return (
    "iss_" +
    createHash("sha1")
      .update([code, normalize(url).href, target].join("|"))
      .digest("hex")
      .slice(0, 12)
  );
}
const audits: Record<string, string> = {
  "server-response-time": "perf_ttfb",
  "document-latency-insight": "perf_ttfb",
  "uses-optimized-images": "image_not_compressed",
  "efficient-animated-content": "image_not_compressed",
  "modern-image-formats": "image_not_next_gen",
  "image-delivery-insight": "image_not_next_gen",
  "uses-responsive-images": "image_oversized",
  "offscreen-images": "image_no_lazyload",
  "unsized-images": "image_no_dimensions",
  "uses-text-compression": "text_compression_off",
  "uses-long-cache-ttl": "cache_headers_weak",
  "cache-insight": "cache_headers_weak",
  "render-blocking-resources": "render_blocking",
  "render-blocking-insight": "render_blocking",
  "unused-css-rules": "asset_bloat",
  "unused-javascript": "asset_bloat",
  "legacy-javascript": "asset_bloat",
  "legacy-javascript-insight": "asset_bloat",
  "color-contrast": "a11y_color_contrast",
  "link-name": "a11y_link_name",
  "target-size": "a11y_target_size",
};
function scores(speed: Speed | null) {
  const [
    performance = null,
    seo = null,
    accessibility = null,
    best_practices = null,
  ] = speed?.scores || [];
  return { performance, seo, accessibility, best_practices };
}
function kind(code: string, target: string) {
  if (code.startsWith("title_")) return "meta_title";
  if (code.startsWith("meta_description_")) return "meta_description";
  if (code === "image_alt_missing" && target) return "image_alt";
  if (code.startsWith("canonical_")) return "canonical";
  if (code === "noindex_present") return "robots_meta";
  if (/^schema_(?:(?:product|faq|breadcrumb)_)?missing$/.test(code))
    return "schema";
  return "none";
}
export function structured(
  report_id: string,
  scanned_url: string,
  url: string,
  data: ReportData,
  site: {
    is_wordpress: boolean;
    seo_plugin: string;
    detected_plugins: string[];
  },
) {
  const wp = {
    object_type: new URL(url).pathname === "/" ? "front_page" : "unknown",
    object_id: null,
    post_type: null,
  };
  const issues: Array<ReturnType<typeof issue>> = [];
  function issue(
    code: string,
    state: number,
    title: string,
    detail: string,
    guidance: string,
    target = "",
    source = "onpage",
    ref = "",
  ) {
    const fix_kind =
      code === "image_alt_missing" &&
      target &&
      new URL(target).hostname.replace(/^www\./, "") !== domain(url)
        ? "none"
        : kind(code, target);
    const fixability =
      fix_kind === "none"
        ? "manual"
        : ["meta_title", "meta_description", "image_alt"].includes(fix_kind)
          ? "ai_assisted"
          : "auto";
    const scope = code.startsWith("image_")
      ? "image"
      : /^(broken_links|links_unverified)$/.test(code)
        ? "link"
        : /^(html_|robots_txt|sitemap_|viewport_|https_)/.test(code)
          ? "site"
          : "page";
    return {
      id: issueId(code, url, target),
      code,
      source,
      source_ref: ref || "lib/seo.ts:" + code,
      severity: state === 2 ? "error" : "warning",
      state,
      scope,
      url,
      wp,
      fixability,
      fix_kind,
      title,
      detail,
      guidance,
      evidence: { images: scope === "image" && target ? [target] : [], target },
      fix_params: {
        types: fix_kind === "schema" ? ["breadcrumb", "product", "faq"] : [],
      },
    };
  }
  for (const c of data.checks)
    for (const f of c.findings)
      issues.push(
        issue(f.code, f.state ?? c.state, c.title, c.detail, c.fix, f.target),
      );
  const onpage = Math.max(
    0,
    100 - issues.reduce((n, x) => n + (x.state === 2 ? 10 : 3), 0),
  );
  for (const [source, speed] of Object.entries({
    psi_mobile: data.mobile,
    psi_desktop: data.desktop,
  })) {
    if (!speed) continue;
    for (const a of speed.issues)
      issues.push(
        issue(
          audits[a.id] || "psi_other",
          1,
          a.title,
          a.description,
          "این مورد را در گزارش سرعت بررسی کنید.",
          source + ":" + a.id,
          source,
          "lighthouse:" + a.id,
        ),
      );
    speed.metrics.forEach((m, i) => {
      if (m.state === 1 || m.state === 2)
        issues.push(
          issue(
            [
              "cwv_lcp",
              "cwv_inp",
              "cwv_cls",
              "metric_fcp",
              "metric_tbt",
              "metric_speed_index",
            ][i],
            m.state,
            m.name,
            m.value,
            "گزارش سرعت را بررسی کنید.",
            source,
            source,
            "metric:" + m.name,
          ),
        );
    });
  }
  const count = (key: string) =>
    issues.filter((x) => x.severity === key || x.fixability === key).length;
  return {
    schema_version: "1.0",
    report_id,
    scanned_url,
    final_url: url,
    scanned_at: new Date().toISOString(),
    site: { ...site, host: domain(url) },
    scores: {
      onpage,
      psi_mobile: scores(data.mobile),
      psi_desktop: scores(data.desktop),
    },
    pages: [{ url, wp }],
    issues,
    summary: {
      error: count("error"),
      warning: count("warning"),
      notice: 0,
      manual: count("manual"),
      auto: count("auto"),
      ai_assisted: count("ai_assisted"),
    },
  };
}
export type Structured = ReturnType<typeof structured>;
