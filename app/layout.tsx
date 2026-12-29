import "@fontsource-variable/vazirmatn";
import "./style.css";
import { session } from "../lib/auth";
export const metadata = {
  title: "واکاوی صفحه دکتر سایت",
  referrer: "no-referrer",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await session();
  return (
    <html lang="fa" dir="rtl">
      <body>
        <header className="bg-white border-b">
          <nav className="flex items-center justify-between py-5">
            <a href="/" className="font-black text-lg">
              <span className="bg-teal-700 rounded-xl text-white p-2 ml-2">
                ↗
              </span>
              دکتر سایت
            </a>
            {user ? (
              <a href="/">{user.name} · تاریخچه</a>
            ) : (
              <a
                href="https://doctor-site.ir/api/account/seo-sso"
                className="text-teal-800 font-bold"
              >
                ورود با دکتر سایت ←
              </a>
            )}
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
