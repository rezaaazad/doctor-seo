import http from "node:http";
import https from "node:https";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";

export function publicIP(address: string) {
  const a = ip.parse(address);
  return (
    a.range() === "unicast" &&
    (a.kind() === "ipv4" || (a.toByteArray()[0] & 224) === 32) &&
    address !== "168.63.129.16"
  );
}
export function normalize(raw: string) {
  const u = new URL(raw);
  if (
    !["http:", "https:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.href.length > 2048 ||
    u.port
  )
    throw Error();
  u.hash = "";
  return u;
}
export async function resolveTarget(u: URL, signal: AbortSignal) {
  const name = u.hostname.replace(/^\[|\]$/g, "");
  if (/(^|\.)(localhost|local|internal)\.?$/i.test(name)) throw Error();
  const answers = await Promise.race([
    lookup(name, { all: true }),
    new Promise<never>((_, reject) =>
      signal.addEventListener("abort", () => reject(Error()), { once: true }),
    ),
  ]);
  if (!answers.length || answers.some((a) => !publicIP(a.address)))
    throw Error();
  return answers.find((a) => a.family === 4) || answers[0];
}
export async function read(raw: string, head = false) {
  const signal = AbortSignal.timeout(head ? 4000 : 10000);
  const chain: string[] = [];
  for (let i = 0; i <= 5; i++) {
    const u = normalize(raw);
    signal.throwIfAborted();
    const { address, family } = await resolveTarget(u, signal);
    const response = await new Promise<http.IncomingMessage>(
      (resolve, reject) => {
        const request = u.protocol === "https:" ? https.request : http.request;
        request(
          u,
          {
            agent: false,
            signal,
            method: head ? "HEAD" : "GET",
            headers: {
              "user-agent": "DoctorSiteSEO/1.0 (+https://seo.doctor-site.ir)",
              "accept-encoding": "identity",
            },
            family,
            lookup: (_host, _opts, cb) => cb(null, address, family),
          },
          resolve,
        )
          .on("error", reject)
          .end();
      },
    );
    const status = response.statusCode!;
    chain.push(status + " " + u.href);
    if (
      [301, 302, 303, 307, 308].includes(status) &&
      response.headers.location
    ) {
      response.destroy();
      raw = new URL(response.headers.location, u).href;
      continue;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const part of response) {
      size += part.length;
      if (size > 3145728) throw Error();
      chunks.push(part);
    }
    return { status, chain, u, html: Buffer.concat(chunks).toString() };
  }
  throw Error();
}
