// Opens a pull request on the website's GitHub repository with the changes that
// connect it to its switches, so the developer reviews and merges a normal PR
// instead of applying a patch file by hand.
//
// The token is used for this one request and never stored or logged. It needs
// permission to push to the repository (classic token: "repo", or "public_repo"
// for a public repository; fine-grained token: Contents and Pull requests, read
// and write).

import { createHash } from "node:crypto";
import { parseGitHubUrl, SourceError } from "./analyzer/extract";
import type { FileChange } from "./analyzer/patch";
import type { PullRequestResult } from "../types";

const API = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");

export const githubTokenOnServer = () => Boolean(process.env.GITHUB_TOKEN?.trim());

class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function gh<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "switchboard",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new GitHubError(res.status, data?.message ?? `HTTP ${res.status}`);
  return data as T;
}

/** The id git gives a file's contents, to check the branch still has the code that was analyzed. */
function blobSha(text: string): string {
  const bytes = Buffer.from(text, "utf8");
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export async function openPullRequest(input: {
  repoUrl: string;
  token: string;
  /** Branch to merge into; the repository's default branch when null. */
  base: string | null;
  branch: string;
  title: string;
  body: string;
  files: FileChange[];
}): Promise<PullRequestResult> {
  const parsed = parseGitHubUrl(input.repoUrl);
  if (!parsed) throw new SourceError("Use a GitHub link like https://github.com/owner/repo.");
  const repoPath = `/repos/${parsed.owner}/${parsed.repo}`;
  const token = input.token;

  try {
    const repo = await gh<{ full_name: string; default_branch: string; permissions?: { push?: boolean } }>(
      token,
      "GET",
      repoPath,
    );
    if (repo.permissions && !repo.permissions.push) {
      throw new SourceError(
        `This token can read ${repo.full_name} but can't push to it. Use a token from an account with write access, or download the patch instead.`,
      );
    }
    const base = input.base ?? parsed.branch ?? repo.default_branch;

    // Already opened for this analysis (a second click, or a retry)? Return that one.
    const found = await findPullRequest(token, repoPath, parsed.owner, input.branch);
    if (found) return { ...found, repo: repo.full_name, base, branch: input.branch, existing: true };

    const ref = await gh<{ object: { sha: string } }>(token, "GET", `${repoPath}/git/ref/heads/${encodePath(base)}`).catch(
      (err) => {
        if (err instanceof GitHubError && err.status === 404) {
          throw new SourceError(`${repo.full_name} has no branch “${base}”.`);
        }
        throw err;
      },
    );
    const baseSha = ref.object.sha;
    const commit = await gh<{ tree: { sha: string } }>(token, "GET", `${repoPath}/git/commits/${baseSha}`);

    // Only change files that are exactly what Switchboard analyzed, so newer work is never overwritten.
    for (const f of input.files) {
      if (f.before === null) continue;
      const current = await gh<{ sha: string }>(
        token,
        "GET",
        `${repoPath}/contents/${encodePath(f.path)}?ref=${baseSha}`,
      ).catch((err) => {
        if (err instanceof GitHubError && err.status === 404) return null;
        throw err;
      });
      if (!current || current.sha !== blobSha(f.before)) {
        throw new SourceError(
          `${f.path} on ${base} isn't the same as the code Switchboard analyzed. Analyze the site again from the latest code, then open the pull request.`,
        );
      }
    }

    const tree = await gh<{ sha: string }>(token, "POST", `${repoPath}/git/trees`, {
      base_tree: commit.tree.sha,
      tree: input.files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.after })),
    });
    const newCommit = await gh<{ sha: string }>(token, "POST", `${repoPath}/git/commits`, {
      message: input.title,
      tree: tree.sha,
      parents: [baseSha],
    });
    await gh(token, "POST", `${repoPath}/git/refs`, { ref: `refs/heads/${input.branch}`, sha: newCommit.sha }).catch(
      (err) => {
        // Left over from an attempt that stopped before the pull request: the branch is Switchboard's own, so reuse it.
        if (err instanceof GitHubError && err.status === 422) {
          return gh(token, "PATCH", `${repoPath}/git/refs/heads/${encodePath(input.branch)}`, {
            sha: newCommit.sha,
            force: true,
          });
        }
        throw err;
      },
    );
    const pr = await gh<{ html_url: string; number: number }>(token, "POST", `${repoPath}/pulls`, {
      title: input.title,
      head: input.branch,
      base,
      body: input.body,
    });
    return { url: pr.html_url, number: pr.number, repo: repo.full_name, base, branch: input.branch, existing: false };
  } catch (err) {
    if (err instanceof GitHubError) throw new SourceError(describe(err, `${parsed.owner}/${parsed.repo}`));
    throw err;
  }
}

async function findPullRequest(
  token: string,
  repoPath: string,
  owner: string,
  branch: string,
): Promise<{ url: string; number: number } | null> {
  const list = await gh<{ html_url: string; number: number }[]>(
    token,
    "GET",
    `${repoPath}/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}`,
  );
  return list[0] ? { url: list[0].html_url, number: list[0].number } : null;
}

function describe(err: GitHubError, repo: string): string {
  if (err.status === 401) return "GitHub didn't accept that token. Check it hasn't expired, or create a new one.";
  if (err.status === 404) {
    return `GitHub can't find ${repo} with this token. Check the link, and that the token can see the repository.`;
  }
  if (err.status === 403) {
    return `GitHub refused (${err.message}). The token needs permission to push to ${repo} and open pull requests.`;
  }
  if (err.status === 422) return `GitHub couldn't create the pull request: ${err.message}.`;
  return `GitHub answered ${err.status}: ${err.message}.`;
}
