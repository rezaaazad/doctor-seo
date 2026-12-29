import { db, session } from "../../lib/auth";
import type { ReportData } from "../../lib/services";
export default async function Compare({
  searchParams,
}: {
  searchParams: Promise<{ id?: string[] }>;
}) {
  const user = await session(),
    { id } = await searchParams;
  const rows =
    user && Array.isArray(id) && id.length === 2
      ? await db.report.findMany({
          where: { owner: user.owner, id: { in: id } },
          orderBy: { created: "asc" },
        })
      : [];
  if (rows.length !== 2 || rows[0].url !== rows[1].url)
    return <a href="/">از تاریخچه دو گزارش متفاوت یک نشانی را انتخاب کنید.</a>;
  const data = rows.map((r) => r.data as unknown as ReportData);
  const names = ["عملکرد", "سئو", "دسترس‌پذیری", "بهترین روش‌ها"];
  return (
    <section>
      <h2>مقایسه از قدیم به جدید</h2>
      <p dir="ltr">{rows[0].url}</p>
      <table className="w-full table-fixed text-center text-sm">
        <thead>
          <tr>
            <th>شاخص</th>
            {rows.map((r) => (
              <th key={r.id}>
                <a href={"/r/" + r.id}>
                  {r.created.toLocaleString("fa-IR", {
                    timeZone: "Asia/Tehran",
                  })}
                </a>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(["mobile", "desktop"] as const).map((key) => {
            const sample = data[0][key] || data[1][key];
            return [
              ...names,
              ...(sample?.metrics.map((m) => m.name) || []),
            ].map((n, i) => (
              <tr className="border-t" key={key + n}>
                <td>
                  {key === "mobile" ? "موبایل" : "دسکتاپ"} · {n}
                </td>
                {data.map((d, j) => (
                  <td key={j} dir="ltr">
                    {(i < 4
                      ? d[key]?.scores[i]
                      : d[key]?.metrics[i - 4].value) ?? "—"}
                  </td>
                ))}
              </tr>
            ));
          })}
          {Array.from(
            new Set(data.flatMap((d) => d.checks.map((x) => x.title))),
          ).map((n) => (
            <tr className="border-t" key={n}>
              <td>{n}</td>
              {data.map((d, j) => (
                <td key={j}>
                  {["موفق", "هشدار", "خطا"][
                    d.checks.find((c) => c.title === n)?.state ?? 3
                  ] || "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
