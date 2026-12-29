import { session, quota, reserve, db } from "../../../lib/auth";
import { normalize, resolveTarget } from "../../../lib/web";
import { audit } from "../../../lib/seo";
import { speed, explain } from "../../../lib/services";
import { isIP } from "node:net";
let active = 0;
export async function POST(req: Request) {
  if (active >= 2)
    return Response.json(
      { error: "دو بررسی در حال اجراست. کمی بعد دوباره تلاش کنید." },
      { status: 503 },
    );
  active++;
  try {
    return await scan(req);
  } finally {
    active--;
  }
}
async function scan(req: Request) {
  const fail = (error: string, status: number) =>
    Response.json({ error }, { status });
  if (
    req.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return fail("درخواست نامعتبر", 403);
  let url: string;
  try {
    url = normalize((await req.json()).url).href;
  } catch {
    return fail("نشانی کامل صفحه را با پروتکل وب وارد کنید.", 400);
  }
  const owner = (await session())?.owner;
  const address =
    req.headers.get("x-real-ip") ||
    (process.env.NODE_ENV === "development" ? "127.0.0.1" : "");
  if (!owner && !isIP(address))
    return fail("نشانی کاربر از پراکسی دریافت نشد.", 503);
  if (!(await reserve(quota(owner, address))))
    return fail("سهمیه امروز تمام شده است.", 429);
  try {
    await resolveTarget(new URL(url), AbortSignal.timeout(10000));
  } catch {
    return fail("فقط نشانی عمومی و قابل دسترس پذیرفته می‌شود.", 400);
  }
  const [mobile, desktop, checks] = await Promise.all([
    speed(url, "mobile").catch(() => null),
    speed(url, "desktop").catch(() => null),
    audit(url).catch((e) => [
      {
        title: "دریافت صفحه و اعتبار SSL",
        state: 2,
        detail: /CERT|TLS|SSL/.test(e.code || "")
          ? "گواهی یا اتصال امن معتبر نیست."
          : "دریافت صفحه در محدوده زمان، حجم یا سیاست امنیتی ممکن نشد.",
        fix: "گواهی، مسیر انتقال و دسترسی خزنده را بررسی کنید.",
      },
    ]),
  ]);
  const data = { mobile, desktop, checks };
  const interpretation = await explain(data).catch(() => null);
  const { id } = await db.report.create({
    data: { owner, url, data, interpretation },
    select: { id: true },
  });
  return Response.json({ id });
}
