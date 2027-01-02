"use client";
import { useState } from "react";
import type { Speed } from "../lib/services";
const fieldLabels: Record<string, string> = {
  FIRST_CONTENTFUL_PAINT_MS: "اولین نمایش محتوا",
  LARGEST_CONTENTFUL_PAINT_MS: "نمایش بزرگ‌ترین بخش محتوا",
  CUMULATIVE_LAYOUT_SHIFT_SCORE: "جابجایی چیدمان",
  INTERACTION_TO_NEXT_PAINT: "پاسخ به تعامل",
  INTERACTION_TO_NEXT_PAINT_MS: "پاسخ به تعامل",
  FIRST_INPUT_DELAY_MS: "تأخیر اولین ورودی",
  EXPERIMENTAL_TIME_TO_FIRST_BYTE: "دریافت اولین بایت",
  TIME_TO_FIRST_BYTE_MS: "دریافت اولین بایت",
};
export const labels = ["عملکرد", "سئو", "دسترس‌پذیری", "بهترین روش‌ها"];
export default function Performance({
  mobile,
  desktop,
}: {
  mobile: Speed | null;
  desktop: Speed | null;
}) {
  const [pc, set] = useState(!mobile && !!desktop);
  const s = pc ? desktop : mobile;
  return (
    <>
      <section>
        <div className="flex justify-center gap-2 mb-7">
          {["موبایل", "دسکتاپ"].map((v, i) => (
            <button
              key={v}
              aria-pressed={pc === !!i}
              className={
                pc === !!i
                  ? ""
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }
              onClick={() => set(!!i)}
            >
              {v}
            </button>
          ))}
        </div>
        {!s ? (
          <p>داده سرعت این دستگاه از گوگل دریافت نشد.</p>
        ) : (
          <div key={String(pc)}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 text-center mb-9">
              {s.scores.map((n, i) => (
                <div key={i}>
                  <div
                    className={
                      "relative mx-auto max-w-32 s" +
                      (n === null ? 3 : n >= 90 ? 0 : n >= 50 ? 1 : 2)
                    }
                  >
                    <svg
                      viewBox="0 0 100 100"
                      className="-rotate-90"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="7"
                    >
                      <circle cx="50" cy="50" r="44" opacity=".12" />
                      <circle
                        className="meter"
                        cx="50"
                        cy="50"
                        r="44"
                        pathLength="100"
                        strokeDasharray={(n ?? 0) + " 100"}
                        strokeLinecap="round"
                      />
                    </svg>
                    <strong className="absolute inset-0 grid place-items-center text-3xl">
                      {n ?? "—"}
                    </strong>
                  </div>
                  <b>{labels[i]}</b>
                </div>
              ))}
            </div>
            <div className="flex gap-4 flex-wrap items-center">
              <div className="grid grid-cols-2 flex-1 min-w-56 gap-2">
                {s.metrics.map((m) => (
                  <div className="p-3 bg-slate-50 rounded-xl" key={m.name}>
                    {m.name}
                    <b dir="ltr" className={"block text-xl s" + m.state}>
                      {m.value}
                    </b>
                  </div>
                ))}
              </div>
              {s.shot && (
                <img
                  className="max-h-64 max-w-full mx-auto rounded-xl border"
                  src={s.shot}
                  alt="نمای نهایی صفحه"
                />
              )}
            </div>
            <small>
              سبز مطلوب، نارنجی نیازمند بهبود، قرمز ضعیف و خط تیره یعنی داده
              موجود نیست. برای INP در نبود سنجش آزمایشگاهی از داده واقعی استفاده
              می‌شود.
            </small>
            {!!s.field.length && (
              <>
                <h2 className="mt-6">داده واقعی کاربران</h2>
                <small>صدک ۷۵ در گزارش تجربه کاربران کروم</small>
                {s.field.map((f) => (
                  <div
                    key={f.name}
                    className="border-t py-2 flex gap-2 justify-between"
                  >
                    <span dir="ltr">
                      {fieldLabels[f.name] || f.name.replaceAll("_", " ")}
                    </span>
                    <b
                      dir="ltr"
                      className={
                        f.status === "FAST"
                          ? "s0"
                          : f.status === "SLOW"
                            ? "s2"
                            : "s1"
                      }
                    >
                      {f.name.includes("LAYOUT_SHIFT")
                        ? f.value / 100
                        : f.value + " ms"}
                    </b>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </section>
      {s && (
        <section>
          <h2>فرصت‌ها و تشخیص‌ها</h2>
          {!s.issues.length && "موردی ثبت نشد."}
          {s.issues.map((x, i) => (
            <details key={i}>
              <summary>
                {x.title}{" "}
                {(x.ms > 0 || x.kb > 0) && (
                  <small className="s1">
                    {" "}
                    · صرفه‌جویی احتمالی {x.ms > 0 && x.ms + " میلی‌ثانیه "}
                    {x.kb > 0 && x.kb + " کیلوبایت"}
                  </small>
                )}
              </summary>
              <p>{x.description}</p>
            </details>
          ))}
        </section>
      )}
    </>
  );
}
