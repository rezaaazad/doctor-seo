import { notFound } from "next/navigation";
import PluginCode from "../../plugin-code";
import { db, session } from "../../../lib/auth";
import type { ReportData } from "../../../lib/services";
import Performance from "../../speed";
import { Share } from "../../form";
export const metadata = { robots: { index: false, follow: false } };
export default async function Report({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const row = await db.report.findUnique({ where: { id: (await params).id } });
  if (!row) notFound();
  const mine = !!row.owner && row.owner === (await session())?.owner;
  const { mobile, desktop, checks } = row.data as unknown as ReportData;
  return (
    <>
      <div className="flex flex-wrap gap-4 justify-between items-center mb-6">
        <div>
          <h1 className="font-black text-2xl">گزارش واکاوی</h1>
          <p dir="ltr">{row.url}</p>
          <small>
            {row.created.toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}
          </small>
        </div>
        <Share />
      </div>
      {mine && <PluginCode id={row.id} />}
      <Performance mobile={mobile} desktop={desktop} />
      <section>
        <h2>سئوی داخلی</h2>
        {checks
          .sort((a, b) => b.state - a.state)
          .map((x) => (
            <details key={x.title}>
              <summary>
                <span className={"ml-3 s" + x.state}>
                  {["موفق", "هشدار", "خطا"][x.state]}
                </span>
                {x.title}
              </summary>
              <p dir="auto">{x.detail}</p>
              {!!x.state && <p className="text-teal-800">{x.fix}</p>}
            </details>
          ))}
      </section>
      <section>
        <h2>تفسیر هوش مصنوعی</h2>
        <p className="whitespace-pre-line leading-9">
          {row.interpretation || "تفسیر هوشمند برای این گزارش در دسترس نیست."}
        </p>
        <a
          className="block p-5 rounded-xl bg-teal-900 text-white mt-6"
          href="https://doctor-site.ir"
        >
          برای رفع حرفه‌ای این مشکلات با تیم دکتر سایت در تماس باشید ←
        </a>
      </section>
    </>
  );
}
