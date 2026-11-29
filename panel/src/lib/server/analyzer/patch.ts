// Builds a git-style patch that connects a website to its switches:
//  - adds data-flag="name" to each element a switch controls,
//  - adds the runtime script file,
//  - adds one <script> tag to the site's layout / index.html.
// Apply with `git apply switchboard.patch` (or `patch -p1 < switchboard.patch`).

import { structuredPatch } from "diff";
import { RUNTIME_FILE, RUNTIME_JS } from "./runtime";
import type { WebsiteAnalysis } from "../../types";

export type PatchResult = {
  patch: string;
  changes: { path: string; what: string }[];
  manual: string[];
};

function filePatch(path: string, before: string, after: string): string {
  const p = structuredPatch(`a/${path}`, `b/${path}`, before, after, "", "", { context: 3 });
  let out = `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n`;
  for (const h of p.hunks) {
    out += `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@\n${h.lines.join("\n")}\n`;
  }
  return out;
}

function newFilePatch(path: string, text: string): string {
  const lines = text.replace(/\n$/, "").split("\n");
  return (
    `diff --git a/${path} b/${path}\nnew file mode 100644\n--- /dev/null\n+++ b/${path}\n` +
    `@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join("\n")}\n`
  );
}

/** The same markup works in HTML and JSX. */
function scriptTag(envKey: string, apiUrl: string, src: string): string {
  return `<script src="${src}" data-switchboard-env="${envKey}" data-switchboard-api="${apiUrl}" async></script>`;
}

/** Inserts the script tag before </head>, or right after the <body ...> tag. */
function addInclude(text: string, tag: string): string | null {
  const lines = text.split("\n");
  const head = lines.findIndex((l) => /<\/head>/i.test(l) || /<\/Head>/.test(l));
  if (head >= 0) {
    const indent = (lines[head].match(/^\s*/)?.[0] ?? "") + "  ";
    lines.splice(head, 0, `${indent}${tag}`);
    return lines.join("\n");
  }
  const body = lines.findIndex((l) => /<body\b/i.test(l));
  if (body >= 0) {
    let end = body;
    while (end < lines.length && !/>\s*$/.test(lines[end])) end++;
    if (end >= lines.length) return null;
    const indent = (lines[body].match(/^\s*/)?.[0] ?? "") + "  ";
    lines.splice(end + 1, 0, `${indent}${tag}`);
    return lines.join("\n");
  }
  return null;
}

/** The full new text of every file the connection touches (for a patch or a pull request). */
export type FileChange = { path: string; before: string | null; after: string };

export type ConnectPlan = {
  files: FileChange[];
  changes: { path: string; what: string }[];
  manual: string[];
  keys: string[];
};

export function planConnection(
  analysis: WebsiteAnalysis,
  files: Record<string, string>,
  keys: string[],
  envKey: string,
  apiUrl: string,
): ConnectPlan {
  const selected = analysis.candidates.filter((c) => keys.includes(c.key));
  const edited = new Map<string, string[]>();
  const changes: ConnectPlan["changes"] = [];
  const manual: string[] = [];

  for (const c of selected) {
    if (!c.anchors.length) {
      const where = c.evidence[0] ? `${c.evidence[0].path}:${c.evidence[0].line}` : "the code";
      manual.push(`${c.title}: add data-flag="${c.key}" to the element that shows it (found near ${where}).`);
      continue;
    }
    for (const a of c.anchors) {
      const original = files[a.path];
      if (original === undefined) continue;
      const lines = edited.get(a.path) ?? original.split("\n");
      const i = a.line - 1;
      if (lines[i]?.includes("data-flag=")) {
        manual.push(`${c.title}: ${a.path}:${a.line} already has a data-flag; check it by hand.`);
        continue;
      }
      const re = new RegExp(`<${a.tag}(?=[\\s>/]|$)`);
      if (!re.test(lines[i] ?? "")) {
        manual.push(`${c.title}: couldn't find <${a.tag}> at ${a.path}:${a.line}.`);
        continue;
      }
      lines[i] = lines[i].replace(re, `<${a.tag} data-flag="${c.key}"`);
      edited.set(a.path, lines);
      changes.push({ path: a.path, what: `<${a.tag}> on line ${a.line} is now controlled by “${c.title}”` });
    }
  }

  const src = `/${RUNTIME_FILE}`;
  const tag = scriptTag(envKey, apiUrl, src);
  if (analysis.include.path && files[analysis.include.path] !== undefined) {
    const base = edited.get(analysis.include.path)?.join("\n") ?? files[analysis.include.path];
    const withTag = base.includes("data-switchboard-env") ? base : addInclude(base, tag);
    if (withTag) {
      edited.set(analysis.include.path, withTag.split("\n"));
      changes.push({ path: analysis.include.path, what: "loads the Switchboard script" });
    } else {
      manual.push(`Add this to every page's <head>: ${tag}`);
    }
  } else {
    manual.push(`Add this to every page's <head>: ${tag}`);
  }

  const runtimePath = analysis.include.publicDir ? `${analysis.include.publicDir}/${RUNTIME_FILE}` : RUNTIME_FILE;
  changes.push({ path: runtimePath, what: "new file: the Switchboard runtime (about 2 KB, no dependencies)" });

  const changed: FileChange[] = [...edited.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, lines]) => ({ path, before: files[path], after: lines.join("\n") }));
  changed.push({ path: runtimePath, before: null, after: RUNTIME_JS });

  return { files: changed, changes, manual, keys: selected.map((c) => c.key) };
}

export function buildPatch(
  analysis: WebsiteAnalysis,
  files: Record<string, string>,
  keys: string[],
  envKey: string,
  apiUrl: string,
): PatchResult {
  const plan = planConnection(analysis, files, keys, envKey, apiUrl);
  const header =
    `# Switchboard integration for ${analysis.hostname}\n` +
    `# Switches: ${plan.keys.join(", ")}\n` +
    `# Apply from the website's folder:  git apply switchboard-${analysis.hostname}.patch\n` +
    (plan.manual.length ? `# Also by hand:\n${plan.manual.map((m) => `#  - ${m}`).join("\n")}\n` : "") +
    "\n";

  const body = plan.files
    .map((f) => (f.before === null ? newFilePatch(f.path, f.after) : filePatch(f.path, f.before, f.after)))
    .join("");

  return { patch: header + body, changes: plan.changes, manual: plan.manual };
}
