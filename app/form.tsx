"use client";
import { useState } from "react";
export function Scan() {
  const [busy, set] = useState(false),
    [error, warn] = useState("");
  return (
    <form
      className="max-w-3xl mx-auto"
      onSubmit={async (e) => {
        e.preventDefault();
        const url = new FormData(e.currentTarget).get("url");
        set(true);
        warn("");
        try {
          const r = await fetch("/api/scan", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ url }),
          });
          const result = await r.json();
          if (result.id) {
            location.assign("/r/" + result.id);
            return;
          }
          warn(result.error);
        } catch {
          warn("ارتباط برقرار نشد. دوباره تلاش کنید.");
        }
        set(false);
      }}
    >
      <div className="flex flex-col sm:flex-row gap-2 rounded-2xl bg-white p-2 shadow-lg shadow-teal-900/10 border border-teal-100">
        <input
          className="rounded-xl p-3 flex-1 min-w-0"
          name="url"
          required
          type="url"
          dir="ltr"
          aria-label="نشانی صفحه"
          placeholder="https://example.com"
          maxLength={2048}
        />
        <button disabled={busy}>
          {busy ? "در حال بررسی…" : "واکاوی صفحه ←"}
        </button>
      </div>
      <p role="status" className={busy ? "animate-pulse mt-4" : "s2"}>
        {busy
          ? "در حال بررسی موبایل، دسکتاپ و سئو؛ این پنجره را باز نگه دارید."
          : error}
      </p>
    </form>
  );
}
export function Share() {
  const [label, set] = useState("کپی لینک عمومی");
  return (
    <button
      onClick={() =>
        navigator.clipboard
          .writeText(location.origin + location.pathname)
          .then(() => set("لینک کپی شد"))
          .catch(() => set("نشانی مرورگر را کپی کنید"))
      }
    >
      {label}
    </button>
  );
}
