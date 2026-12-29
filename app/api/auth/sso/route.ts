import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { verify, hash, cookie, db } from "../../../../lib/auth";
export async function GET(req: Request) {
  try {
    const { owner, name, ...used } = await verify(
      new URL(req.url).searchParams.get("token") || "",
    );
    const token = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 7 * 86400000);
    await db.$transaction([
      db.usedSsoToken.create({ data: used }),
      db.session.create({ data: { owner, name, hash: hash(token), expires } }),
    ]);
    const res = NextResponse.redirect("https://seo.doctor-site.ir/");
    res.headers.set("Referrer-Policy", "no-referrer");
    res.headers.set("Cache-Control", "no-store");
    res.cookies.set(cookie, token, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      expires,
    });
    return res;
  } catch {
    return new Response("ورود ناموفق بود. از دکتر سایت دوباره وارد شوید.", {
      status: 401,
    });
  }
}
