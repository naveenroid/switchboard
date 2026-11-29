import { NextResponse, type NextRequest } from "next/server";
import { flagsmith } from "@/lib/server/flagsmith";
import { analyzeWebsite } from "@/lib/server/analyzer/analyze";
import { downloadGitHubZip, readZip, SourceError } from "@/lib/server/analyzer/extract";
import { errorResponse, withSession } from "@/lib/server/session";
import type { WebsiteAnalysis } from "@/lib/types";

// POST /api/websites/analyze (multipart form)
//   siteUrl: the website's address
//   code:    a ZIP of the website's source code (any repo, private included), or
//   repoUrl: a public GitHub repository (https://github.com/owner/repo, …/tree/branch, git@github.com:owner/repo.git)
// Reads the code (never runs it) and returns the features that can become switches.
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form) return errorResponse(400, "Send the website link and its code.");

  const siteUrl = String(form.get("siteUrl") ?? "").trim();
  try {
    const u = new URL(siteUrl);
    if (!/^https?:$/.test(u.protocol)) throw new Error();
  } catch {
    return errorResponse(400, "Enter the website's full address, like https://www.example.com.");
  }
  const code = form.get("code");
  const repoUrl = String(form.get("repoUrl") ?? "").trim();
  if (!(code instanceof File && code.size > 0) && !repoUrl) {
    return errorResponse(400, "Upload the website's code as a ZIP, or give a public GitHub link.");
  }

  return withSession(req, async (token) => {
    const me = await flagsmith<{ email: string }>(token, "/api/v1/auth/users/me/");
    try {
      let bytes: Uint8Array;
      let source: WebsiteAnalysis["source"];
      if (code instanceof File && code.size > 0) {
        bytes = new Uint8Array(await code.arrayBuffer());
        source = { kind: "zip", name: code.name };
      } else {
        const gh = await downloadGitHubZip(repoUrl);
        bytes = gh.bytes;
        source = { kind: "github", repo: gh.repo, branch: gh.branch };
      }
      const { files, packageJson } = readZip(bytes);
      const analysis = await analyzeWebsite({ siteUrl, files, packageJson, createdBy: me.email, source });
      return NextResponse.json(analysis);
    } catch (err) {
      if (err instanceof SourceError) return errorResponse(400, err.message);
      throw err;
    }
  });
}
