import { session, db } from "../lib/auth";
import { Scan } from "./form";
export default async function Home() {
  const user = await session();
  const history = user
    ? await db.report.findMany({
        where: { owner: user.owner },
        orderBy: { created: "desc" },
        select: { id: true, created: true, url: true },
      })
    : [];
  return (
    <>
      <div className="text-center py-16">
        <span className="text-teal-800 bg-teal-100 rounded-full px-4 py-1 text-sm">
          سرعت و سئوی داخلی
        </span>
        <h1 className="text-3xl md:text-5xl font-black mt-8 mb-5">
          واکاوی صفحه <span className="text-teal-700">دکتر سایت</span>
        </h1>
        <p className="mb-9 text-slate-600">
          ببینید چه چیزی صفحه را کند می‌کند و اصلاحات را از کجا شروع کنید.
        </p>
        <Scan />
        <small className="block mt-6">
          {user ? "۳۰" : "۳"} تست در روز · گزارش با لینک عمومی در دسترس است. فقط
          نشانی عمومی و بدون اطلاعات محرمانه وارد کنید.
        </small>
      </div>
      <div className="grid md:grid-cols-3 gap-4">
        {[
          [
            "سرعت بارگذاری",
            "امتیازهای گوگل برای موبایل و دسکتاپ و تجربه واقعی کاربران در صورت وجود داده",
          ],
          [
            "سئوی داخلی",
            "بررسی عنوان، تیترها، تصاویر، پیوندها و دسترسی موتورهای جست‌وجو",
          ],
          [
            "راهنمای هوشمند",
            "توضیح ساده مشکلات و سه پیشنهاد اولویت‌دار برای بهبود صفحه",
          ],
        ].map(([title, text], i) => (
          <section key={title}>
            <b className="text-teal-700">۰{["۱", "۲", "۳"][i]} ━</b>
            <h2 className="mt-4">{title}</h2>
            <p>{text}</p>
          </section>
        ))}
      </div>
      {user && (
        <section>
          <h2>تاریخچه تست‌ها</h2>
          {!history.length ? (
            "هنوز صفحه‌ای بررسی نکرده‌اید."
          ) : (
            <form action="/compare">
              <p>برای مقایسه، دو گزارش از یک نشانی انتخاب کنید.</p>
              {history.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-3 border-b py-4"
                >
                  <input
                    type="checkbox"
                    name="id"
                    value={r.id}
                    aria-label={"انتخاب " + r.url}
                  />
                  <a
                    className="flex-1 text-teal-800"
                    href={"/r/" + r.id}
                    dir="ltr"
                  >
                    {r.url}
                  </a>
                  <small>
                    {r.created.toLocaleString("fa-IR", {
                      timeZone: "Asia/Tehran",
                    })}
                  </small>
                </div>
              ))}
              <button className="mt-4">مقایسه دو گزارش</button>
            </form>
          )}
        </section>
      )}
    </>
  );
}
