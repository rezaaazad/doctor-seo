import { session } from "../../../lib/auth";
import { safe, fail, issueCode, json } from "../../../lib/plugin-auth";
export async function POST(req: Request) {
  return safe(async () => {
    if (
      req.headers.get("sec-fetch-site") !== "same-origin" ||
      req.headers.get("content-type") !== "application/json"
    )
      fail(403);
    const user = await session();
    if (!user) fail(401);
    const body = await req.json().catch(() => null);
    if (typeof body?.report_id !== "string" || !body.report_id) fail();
    return json(await issueCode(user.owner, body.report_id));
  });
}
