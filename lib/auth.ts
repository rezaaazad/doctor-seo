import { PrismaClient } from "@prisma/client";
import { jwtVerify } from "jose";
import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import ip from "ipaddr.js";
const globalDB = globalThis as typeof globalThis & { db?: PrismaClient };
export const db = (globalDB.db ??= new PrismaClient());
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const cookie = "__Host-seo";
export async function session() {
  const token = (await cookies()).get(cookie)?.value;
  if (!token) return null;
  return db.session.findFirst({
    where: { hash: hash(token), expires: { gt: new Date() } },
  });
}
export async function verify(
  token: string,
  secret = process.env.SEO_SSO_SECRET,
) {
  if (!secret) throw Error();
  const { payload: p } = await jwtVerify(
    token,
    new TextEncoder().encode(secret),
    {
      algorithms: ["HS256"],
      requiredClaims: ["sub", "phone", "fullName", "role", "jti", "iat", "exp"],
      maxTokenAge: 60,
    },
  );
  for (const k of ["sub", "phone", "fullName", "role", "jti"])
    if (typeof p[k] !== "string" || !p[k].trim()) throw Error();
  if (
    !Number.isSafeInteger(p.iat) ||
    !Number.isSafeInteger(p.exp) ||
    p.exp! - p.iat! !== 60 ||
    p.iat! > Date.now() / 1000
  )
    throw Error();
  return {
    owner: p.sub!,
    name: p.fullName as string,
    jti: p.jti!,
    expires: new Date(p.exp! * 1000),
  };
}
export function quota(
  owner: string | undefined,
  address: string,
  date = new Date(),
) {
  const day = date.toLocaleDateString("sv-SE", { timeZone: "Asia/Tehran" });
  return {
    key:
      day +
      ":" +
      (owner ? "user:" + owner : "ip:" + hash(ip.process(address).toString())),
    limit: owner ? 30 : 3,
  };
}
export async function reserve({ key, limit }: ReturnType<typeof quota>) {
  const rows =
    await db.$executeRaw`INSERT INTO "Quota" ("key","count") VALUES (${key},1)
 ON CONFLICT ("key") DO UPDATE SET "count"="Quota"."count"+1 WHERE "Quota"."count"<${limit}`;
  return rows === 1;
}
