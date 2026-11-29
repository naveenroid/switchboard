import { NextResponse, type NextRequest } from "next/server";
import { describeFlagsmithError, FlagsmithError } from "./flagsmith";

export const SESSION_COOKIE = "switchboard_session";
const WEEK = 60 * 60 * 24 * 7;

export function setSession(res: NextResponse, req: NextRequest, token: string) {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: WEEK,
    secure: req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https",
  });
}

export function clearSession(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

export function errorResponse(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

/**
 * Runs a handler with the signed-in user's Flagsmith token, and turns
 * Flagsmith's answers into plain-language errors for the dashboard.
 */
export async function withSession(
  req: NextRequest,
  handler: (token: string) => Promise<NextResponse>,
): Promise<NextResponse> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return errorResponse(401, "Please sign in.");
  try {
    return await handler(token);
  } catch (err) {
    if (err instanceof FlagsmithError) {
      if (err.status === 401) {
        const res = errorResponse(401, "Your session has ended. Please sign in again.");
        clearSession(res);
        return res;
      }
      if (err.status === 403) {
        return errorResponse(403, "Flagsmith says you don't have permission to do that here.");
      }
      if (err.status === 404) return errorResponse(404, "That no longer exists in Flagsmith.");
      if (err.status >= 500) return errorResponse(502, describeFlagsmithError(err));
      return errorResponse(err.status, describeFlagsmithError(err));
    }
    console.error(err);
    return errorResponse(500, "Something went wrong in Switchboard. Check the panel logs.");
  }
}
