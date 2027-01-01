import { session, quota, reserve } from "../../../lib/auth";
import { normalize, resolveTarget } from "../../../lib/web";
import { acquire, analyze } from "../../../lib/scan";

import { isIP } from "node:net";

export async function POST(req: Request) {
  const release = acquire();
  if (!release)
    return Response.json(
      { error: "دو بررسی در حال اجراست. کمی بعد دوباره تلاش کنید." },
      { status: 503 },
    );

  try {
    return await scan(req);
  } finally {
    release();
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
  const { report_id: id } = await analyze(url, owner);
  return Response.json({ id });
}
