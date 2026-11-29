import { NextResponse, type NextRequest } from "next/server";
import { flagsmith } from "@/lib/server/flagsmith";
import { clearSession, SESSION_COOKIE } from "@/lib/server/session";

// Signs out of Switchboard and also revokes the Flagsmith token.
export async function POST(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (token) await flagsmith(token, "/api/v1/auth/token/", { method: "DELETE" }).catch(() => {});
  const res = NextResponse.json({ ok: true });
  clearSession(res);
  return res;
}
