import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { config, flagsmith } from "@/lib/server/flagsmith";
import { getEnvironment } from "@/lib/server/environments";
import { loadAnalysis } from "@/lib/server/analyzer/analyze";
import { parseGitHubUrl, SourceError } from "@/lib/server/analyzer/extract";
import { planConnection } from "@/lib/server/analyzer/patch";
import { githubTokenOnServer, openPullRequest } from "@/lib/server/github";
import { errorResponse, withSession } from "@/lib/server/session";
import type { WebsiteAnalysis } from "@/lib/types";

type Body = { env?: string; switches?: string[]; repoUrl?: string; githubToken?: string };

// GET /api/websites/:id/pull-request: whether this Switchboard has its own GitHub token (GITHUB_TOKEN).
export async function GET(req: NextRequest) {
  return withSession(req, async () => NextResponse.json({ tokenOnServer: githubTokenOnServer() }));
}

// POST /api/websites/:id/pull-request { env, switches, repoUrl, githubToken? }
// Opens a pull request on the website's repository with the same changes as the patch.
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as Body | null;
  const keys = (body?.switches ?? []).filter((k) => typeof k === "string" && k);
  const envKey = body?.env ?? "";
  const repoUrl = (body?.repoUrl ?? "").trim();
  if (!keys.length || !envKey) return errorResponse(400, "Missing switches or environment.");
  const repo = parseGitHubUrl(repoUrl);
  if (!repo) return errorResponse(400, "Enter the website's GitHub repository, like https://github.com/owner/repo.");
  const githubToken = body?.githubToken?.trim() || process.env.GITHUB_TOKEN?.trim() || "";
  if (!githubToken) return errorResponse(400, "Paste a GitHub token that can push to the repository.");

  return withSession(req, async (token) => {
    const stored = await loadAnalysis(id);
    const me = await flagsmith<{ email: string }>(token, "/api/v1/auth/users/me/");
    if (!stored || stored.analysis.createdBy !== me.email) return errorResponse(404, "That analysis has expired. Analyze the site again.");
    const env = await getEnvironment(token, envKey); // must be an environment this person can see

    const { analysis } = stored;
    const apiUrl = `${config.publicUrl}/api/v1/`;
    const plan = planConnection(analysis, stored.files, keys, envKey, apiUrl);
    if (!plan.keys.length) return errorResponse(400, "None of those switches were found in the analysis.");

    // Analyzed from GitHub: merge into the branch that was read, when it's the same repository.
    const source = analysis.source;
    const sameRepo = source.kind === "github" && source.repo.toLowerCase() === `${repo.owner}/${repo.repo}`.toLowerCase();
    const base = repo.branch ?? (sameRepo && source.kind === "github" ? source.branch : null);

    const fingerprint = createHash("sha1").update(`${analysis.id}|${envKey}|${plan.keys.join(",")}`).digest("hex");
    const branch = `switchboard/${analysis.hostname.replace(/[^a-zA-Z0-9.-]/g, "-")}-${fingerprint.slice(0, 8)}`;

    try {
      const pr = await openPullRequest({
        repoUrl,
        token: githubToken,
        base,
        branch,
        title: `Connect ${analysis.hostname} to Switchboard switches`,
        body: describePullRequest(analysis, plan, env.name, envKey, apiUrl),
        files: plan.files,
      });
      return NextResponse.json(pr);
    } catch (err) {
      if (err instanceof SourceError) return errorResponse(400, err.message);
      throw err;
    }
  });
}

/** Shows HTML tags as code, so GitHub doesn't render "<a>" as a link. */
const code = (text: string) => text.replace(/<[^<>]+>/g, (tag) => `\`${tag}\``);

function describePullRequest(
  analysis: WebsiteAnalysis,
  plan: ReturnType<typeof planConnection>,
  envName: string,
  envKey: string,
  apiUrl: string,
): string {
  const byKey = new Map(analysis.candidates.map((c) => [c.key, c]));
  const rows = plan.keys.map((k) => {
    const c = byKey.get(k)!;
    const where = c.anchors.length ? c.anchors.map((a) => `\`${a.path}:${a.line}\``).join(", ") : "added by hand (see below)";
    return `| ${c.title} | \`${k}\` | ${where} |`;
  });
  const local = /\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(apiUrl);
  return [
    `Opened from **Switchboard** for ${analysis.siteUrl}.`,
    "",
    "After this is merged, the people who run the site can turn these parts on and off in Switchboard, with no redeploy:",
    "",
    "| Switch | Flag | Element |",
    "|---|---|---|",
    ...rows,
    "",
    "**Merging changes nothing visible on its own.** An element is hidden only while its switch is OFF, and new switches start ON.",
    "",
    "### What changed",
    ...plan.changes.map((ch) => `- \`${ch.path}\`: ${code(ch.what)}`),
    ...(plan.manual.length ? ["", "### Still to do by hand", ...plan.manual.map((m) => `- ${code(m)}`)] : []),
    "",
    "### How it works",
    `The site reads its switches from the Flagsmith environment **${envName}** (\`${envKey}\`) at \`${apiUrl}\`. ` +
      `\`switchboard-flags.js\` (about 2 KB, no dependencies) hides each \`[data-flag]\` element whose switch is OFF, and reports which ones visitors were shown.`,
    ...(local
      ? [
          "",
          `> **Before merging:** \`${apiUrl}\` only works on the computer running Flagsmith. Point the script's \`data-switchboard-api\` at your Flagsmith's public address first. Until then the live site can't read its switches and simply shows everything.`,
        ]
      : []),
  ].join("\n");
}
