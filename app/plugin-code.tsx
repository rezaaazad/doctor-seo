"use client";
import { useState } from "react";
export default function PluginCode({ id }: { id: string }) {
  const [value, setValue] = useState(""),
    [busy, setBusy] = useState(false);
  async function generate() {
    setBusy(true);
    setValue("");
    try {
      const response = await fetch("/api/plugin-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report_id: id }),
      });
      const data = await response.json();
      if (!response.ok) throw Error();
      setValue(data.connection_code);
    } catch {
      setValue("error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>اتصال افزونه وردپرس</h2>
      <p>
        کد محرمانه را در تب «تعمیر سئو» وارد کنید. کد فقط یک بار و تا پنج دقیقه
        اعتبار دارد.
      </p>
      <button type="button" disabled={busy} onClick={generate}>
        {busy ? "در حال ساخت…" : "ساخت کد اتصال"}
      </button>
      {value === "error" ? (
        <p role="alert">ساخت کد ناموفق بود. دوباره وارد حساب شوید.</p>
      ) : (
        value && (
          <input
            dir="ltr"
            className="w-full"
            aria-label="کد اتصال"
            readOnly
            value={value}
            onFocus={(e) => e.target.select()}
          />
        )
      )}
    </section>
  );
}
