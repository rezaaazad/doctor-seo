import { after } from "next/server";
import { plugin } from "../../../../../lib/plugin";
export const maxDuration = 240;
function handle(req: Request) {
  return plugin(req, after);
}
export { handle as GET, handle as POST, handle as DELETE };
