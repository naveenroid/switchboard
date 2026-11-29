// Reads a website's source code from a ZIP (an upload, or a public GitHub repo),
// keeping only the text files worth scanning. Nothing is executed.

import { unzipSync, strFromU8 } from "fflate";

export type SourceFile = { path: string; text: string };

const SCAN_EXTENSIONS = /\.(tsx|ts|jsx|js|mjs|vue|svelte|astro|html?|php|liquid|hbs|ejs|njk)$/i;
const SKIP_DIRS =
  /(^|\/)(node_modules|\.next|\.nuxt|\.svelte-kit|\.git|\.vercel|dist|build|out|coverage|vendor|\.cache|\.turbo)(\/|$)/;
const MAX_FILE_BYTES = 300_000;
const MAX_FILES = 3000;
const MAX_ZIP_BYTES = 80 * 1024 * 1024;

export class SourceError extends Error {}

export function readZip(bytes: Uint8Array): { files: SourceFile[]; packageJson: Record<string, unknown> | null } {
  if (bytes.byteLength > MAX_ZIP_BYTES) throw new SourceError("That ZIP is larger than 80 MB.");
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: (f) =>
        !f.name.endsWith("/") &&
        !SKIP_DIRS.test(f.name) &&
        (SCAN_EXTENSIONS.test(f.name) || /(^|\/)package\.json$/.test(f.name)) &&
        f.originalSize <= MAX_FILE_BYTES,
    });
  } catch {
    throw new SourceError("That file isn't a ZIP Switchboard can read.");
  }

  const names = Object.keys(entries);
  // GitHub and most tools wrap everything in one top-level folder; drop it.
  const firstSegments = new Set(names.map((n) => n.split("/")[0]));
  const prefix = firstSegments.size === 1 && names.every((n) => n.includes("/")) ? `${[...firstSegments][0]}/` : "";

  const files: SourceFile[] = [];
  let packageJson: Record<string, unknown> | null = null;
  for (const name of names.sort()) {
    const path = name.slice(prefix.length);
    if (!path || path.startsWith("__MACOSX/")) continue;
    const text = strFromU8(entries[name]);
    if (path === "package.json") {
      try {
        packageJson = JSON.parse(text);
      } catch {
        // ignore a broken package.json
      }
      continue;
    }
    if (path.endsWith("package.json")) continue;
    if (text.includes("\u0000")) continue; // binary
    files.push({ path, text });
    if (files.length >= MAX_FILES) break;
  }
  if (files.length === 0) throw new SourceError("No website source files (HTML, JS, TS, Vue…) were found in that ZIP.");
  return { files, packageJson };
}

/** Reads owner/repo (and an optional branch) from the ways people paste GitHub links. */
export function parseGitHubUrl(input: string): { owner: string; repo: string; branch: string | null } | null {
  const text = input.trim().replace(/^git@github\.com:/i, "https://github.com/").replace(/^(www\.)?github\.com\//i, "https://github.com/");
  const match = text.match(/^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([\w./-]+?))?\/?$/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2], branch: match[3] ?? null };
}

/** Downloads a public GitHub repository as a ZIP. */
export async function downloadGitHubZip(
  repoUrl: string,
): Promise<{ bytes: Uint8Array; repo: string; branch: string | null }> {
  const parsed = parseGitHubUrl(repoUrl);
  if (!parsed) throw new SourceError("Use a GitHub link like https://github.com/owner/repo.");
  const { owner, repo, branch } = parsed;
  const ref = branch ? `refs/heads/${branch}` : "HEAD";
  const res = await fetch(`https://codeload.github.com/${owner}/${repo}/zip/${ref}`, {
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 404) {
    throw new SourceError(
      branch
        ? `GitHub can't find the branch “${branch}” in ${owner}/${repo}, or the repository is private. For a private repo, upload its ZIP.`
        : `GitHub says ${owner}/${repo} doesn't exist or is private. For a private repo, upload its ZIP (Code → Download ZIP).`,
    );
  }
  if (!res.ok) throw new SourceError(`GitHub answered ${res.status} for ${owner}/${repo}.`);
  return { bytes: new Uint8Array(await res.arrayBuffer()), repo: `${owner}/${repo}`, branch };
}
