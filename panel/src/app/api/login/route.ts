import { NextResponse, type NextRequest } from "next/server";
import { config, describeFlagsmithError, flagsmith, FlagsmithError } from "@/lib/server/flagsmith";
import { errorResponse, setSession } from "@/lib/server/session";

// GET: what the sign-in page needs to know (no secrets).
export async function GET() {
  return NextResponse.json({ flagsmithUrl: config.publicUrl, hint: config.loginHint || null });
}

// POST: sign in with an existing Flagsmith account. Flagsmith checks the password
// and returns a token; Switchboard keeps it in an httpOnly cookie.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { email?: string; password?: string } | null;
  if (!body?.email || !body?.password) return errorResponse(400, "Enter your email and password.");

  try {
    const data = await flagsmith<{ key?: string; ephemeral_token?: string }>(null, "/api/v1/auth/login/", {
      method: "POST",
      body: { email: body.email, password: body.password },
    });
    if (!data.key) {
      return errorResponse(
        400,
        "This account uses two-factor sign-in, which Switchboard doesn't support yet. Use a token-free account.",
      );
    }
    const res = NextResponse.json({ ok: true });
    setSession(res, req, data.key);
    return res;
  } catch (err) {
    if (err instanceof FlagsmithError) {
      if (err.status === 400 || err.status === 401) {
        return errorResponse(401, "That email and password didn't work in Flagsmith.");
      }
      if (err.status === 429) return errorResponse(429, "Too many attempts. Wait a minute and try again.");
      return errorResponse(502, describeFlagsmithError(err));
    }
    throw err;
  }
}
