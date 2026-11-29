// Finds switchable features in a website's source code.
//
// Static analysis only: it reads text, never runs the code. For each detector it
// scores the lines that match, ignores commented-out code, and picks the HTML
// element a data-flag attribute should go on, so the switch can hide that part.

import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DETECTORS, type Detector } from "./detectors";
import type { SourceFile } from "./extract";
import type { Anchor, Candidate, WebsiteAnalysis } from "../../types";

const DATA_DIR = process.env.ANALYSIS_DIR || join(process.env.ACTIVITY_FILE ? join(process.env.ACTIVITY_FILE, "..") : "./data", "analyses");
const MARKUP_FILES = /\.(tsx|jsx|vue|svelte|astro|html?|php|liquid|hbs|ejs|njk)$/i;
const CODE_LINE =
  /[;=]\s*$|^\s*(import|export|const|let|var|function|if|for|while|switch|case|await|return\s+[^(<])\b|=>\s*\{?\s*$|^\s*\{\s*[\w"']+\s*:/;
// Back-office screens, API routes and tests aren't what visitors see.
const NOT_PUBLIC = /(^|\/)(admin|dashboard|cms|backoffice|internal|api|setup|test-data|tests?|__tests__|stories)(\/|$)|\.(test|spec|stories)\.[jt]sx?$/i;
// A conditional wrapper like `{open && (`: the element starts on the next lines.
const WRAPPER_LINE = /(&&|\?|\()\s*\(?\s*$/;
const JSX_PROP = /^\s*[\w-]+=\{[^}]*\}\s*\/?>?\s*$/;

type ScannedFile = SourceFile & { lines: string[]; comment: boolean[] };

/** Marks lines that are comments or inside a commented-out block. */
function commentMask(lines: string[]): boolean[] {
  const mask: boolean[] = [];
  let inBlock: "js" | "html" | null = null;
  for (const line of lines) {
    const t = line.trim();
    if (inBlock) {
      mask.push(true);
      if ((inBlock === "js" && t.includes("*/")) || (inBlock === "html" && t.includes("-->"))) inBlock = null;
      continue;
    }
    if (t.startsWith("//") || t.startsWith("*")) {
      mask.push(true);
      continue;
    }
    if (t.startsWith("/*") || t.startsWith("{/*")) {
      mask.push(true);
      if (!t.includes("*/")) inBlock = "js";
      continue;
    }
    if (t.startsWith("<!--")) {
      mask.push(true);
      if (!t.includes("-->")) inBlock = "html";
      continue;
    }
    mask.push(false);
  }
  return mask;
}

const OPEN_TAG = /<([a-z][a-z0-9-]*)(?=[\s>/]|$)/;

function tagRe(tag: string) {
  return new RegExp(`<${tag}(?=[\\s>/]|$)`);
}

function findAnchor(file: ScannedFile, hit: number, d: Detector): Anchor | null {
  const { lines, comment } = file;
  const window = d.window ?? 25;

  if (d.anchor === "component-root") {
    // The element a component renders: the first tag after its last `return (`.
    for (let i = lines.length - 1; i >= 0; i--) {
      if (comment[i] || !/\breturn\s*\(\s*$/.test(lines[i])) continue;
      for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
        const m = !comment[j] && lines[j].match(OPEN_TAG);
        if (m && d.tags.includes(m[1])) return { path: file.path, line: j + 1, tag: m[1], snippet: lines[j].trim().slice(0, 160) };
      }
    }
    return null;
  }

  // A section comment above the hit, e.g. {/* Newsletter Section */}: use the
  // first element after the farthest matching one, so the whole section is covered.
  if (d.section) {
    for (let i = Math.max(0, hit - window); i < hit; i++) {
      const text = lines[i];
      if (!comment[i] || text.includes("<") || text.length > 140 || !d.section.test(text)) continue;
      for (let j = i + 1; j <= Math.min(lines.length - 1, hit + 4); j++) {
        if (comment[j]) continue;
        const m = lines[j].match(OPEN_TAG);
        if (m) return { path: file.path, line: j + 1, tag: m[1], snippet: lines[j].trim().slice(0, 160) };
        if (/^\s*<[A-Z]/.test(lines[j])) break; // a component: try something else
      }
    }
  }

  // A conditional wrapper on the hit line: the element starts just below it.
  if (WRAPPER_LINE.test(lines[hit]) && !OPEN_TAG.test(lines[hit])) {
    for (let j = hit + 1; j < Math.min(lines.length, hit + 4); j++) {
      const m = !comment[j] && lines[j].match(OPEN_TAG);
      if (m && d.tags.includes(m[1])) return { path: file.path, line: j + 1, tag: m[1], snippet: lines[j].trim().slice(0, 160) };
    }
  }

  // Otherwise the nearest suitable element above (or on) the hit line.
  for (const tag of d.tags) {
    const re = tagRe(tag);
    for (let i = hit; i >= Math.max(0, hit - window); i--) {
      if (!comment[i] && re.test(lines[i])) return { path: file.path, line: i + 1, tag, snippet: lines[i].trim().slice(0, 160) };
    }
  }
  return null;
}

function scoreLine(file: ScannedFile, i: number, d: Detector): number {
  if (file.comment[i]) return 0;
  const line = file.lines[i];
  let best = 0;
  for (const p of d.patterns) if (p.re.test(line)) best = Math.max(best, p.weight);
  if (!best) return 0;
  if (!MARKUP_FILES.test(file.path)) return best * 0.2; // plain .js/.ts: logic, not markup
  if (JSX_PROP.test(line) && !/href|src/i.test(line)) return best * 0.1; // passing a prop to a component
  if (CODE_LINE.test(line) && !/<|>/.test(line)) return best * 0.3; // code, not markup
  return best;
}

function detect(files: ScannedFile[], d: Detector, live: string | null): Candidate | null {
  type FileHits = { file: ScannedFile; score: number; hits: number[] };
  const perFile: FileHits[] = [];
  for (const file of files) {
    if (NOT_PUBLIC.test(file.path)) continue;
    if (d.requireInFile && !d.requireInFile.test(file.text)) continue;
    const hits: number[] = [];
    let score = 0;
    for (let i = 0; i < file.lines.length; i++) {
      const s = scoreLine(file, i, d);
      if (s > 0) {
        hits.push(i);
        score += s;
      }
    }
    if (!hits.length) continue;
    if (d.fileHint?.test(file.path)) score += d.fileHintWeight ?? 4;
    perFile.push({ file, score, hits });
  }
  if (!perFile.length) return null;
  perFile.sort((a, b) => b.score - a.score);

  const anchors: Anchor[] = [];
  const evidence: Candidate["evidence"] = [];
  for (const { file, hits } of perFile) {
    // Strongest markup hit first.
    const ordered = [...hits].sort((a, b) => scoreLine(file, b, d) - scoreLine(file, a, d));
    if (anchors.length < d.maxAnchors) {
      for (const hit of ordered) {
        if (scoreLine(file, hit, d) < 1) break;
        const anchor = findAnchor(file, hit, d);
        if (anchor) {
          anchors.push(anchor);
          break;
        }
      }
    }
    if (evidence.length < 6) {
      evidence.push({ path: file.path, line: ordered[0] + 1, snippet: file.lines[ordered[0]].trim().slice(0, 160) });
    }
  }

  const total = perFile.reduce((s, f) => s + f.score, 0);
  const seenLive = live && d.live ? d.live.test(live) : null;
  if (total < 3 && !seenLive) return null;
  const confidence: Candidate["confidence"] =
    anchors.length && (total >= 8 || seenLive) ? "high" : anchors.length ? "medium" : "low";

  return {
    key: d.key,
    title: d.title,
    description: d.description,
    area: d.area,
    color: d.color,
    confidence,
    recommended: d.recommended && confidence === "high",
    seenLive,
    evidence,
    anchors,
  };
}

function detectFramework(pkg: Record<string, unknown> | null, files: SourceFile[]): string {
  const deps = {
    ...((pkg?.dependencies as Record<string, string>) ?? {}),
    ...((pkg?.devDependencies as Record<string, string>) ?? {}),
  };
  if (deps.next) return "Next.js";
  if (deps.nuxt) return "Nuxt";
  if (deps["@sveltejs/kit"]) return "SvelteKit";
  if (deps.astro) return "Astro";
  if (deps.vue) return "Vue";
  if (deps.react) return "React";
  if (files.some((f) => f.path.endsWith(".php"))) return "PHP";
  if (files.some((f) => /\.html?$/.test(f.path))) return "Static HTML";
  return "Unknown";
}

/** Where the one <script> tag goes, and where the runtime file lives. */
function findInclude(framework: string, files: SourceFile[]): WebsiteAnalysis["include"] {
  const find = (re: RegExp) => files.find((f) => re.test(f.path))?.path ?? null;
  if (framework === "Next.js") {
    const layout = find(/^(src\/)?app\/layout\.(tsx|jsx|js)$/);
    if (layout) return { path: layout, publicDir: "public", jsx: true };
    const doc = find(/^(src\/)?pages\/_document\.(tsx|jsx|js)$/);
    if (doc) return { path: doc, publicDir: "public", jsx: true };
    return { path: null, publicDir: "public", jsx: true };
  }
  if (framework === "SvelteKit") return { path: find(/^src\/app\.html$/), publicDir: "static", jsx: false };
  const indexHtml = find(/^(public\/)?index\.html?$/) ?? find(/(^|\/)index\.html?$/);
  const publicDir = ["React", "Vue", "Astro", "Nuxt"].includes(framework) ? "public" : indexHtml?.split("/").slice(0, -1).join("/") ?? "";
  return { path: indexHtml, publicDir, jsx: false };
}

async function fetchLive(siteUrl: string): Promise<{ html: string | null; title: string | null; error?: string }> {
  try {
    const url = new URL(siteUrl);
    if (!/^https?:$/.test(url.protocol)) return { html: null, title: null, error: "Only http and https links can be checked." };
    const res = await fetch(url, {
      headers: { "User-Agent": "Switchboard site check" },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { html: null, title: null, error: `The site answered ${res.status}.` };
    const html = (await res.text()).slice(0, 3_000_000);
    const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? null;
    return { html, title };
  } catch {
    return { html: null, title: null, error: "The site couldn't be reached from Switchboard." };
  }
}

export async function analyzeWebsite(input: {
  siteUrl: string;
  files: SourceFile[];
  packageJson: Record<string, unknown> | null;
  createdBy: string;
  source: WebsiteAnalysis["source"];
}): Promise<WebsiteAnalysis> {
  const scanned: ScannedFile[] = input.files.map((f) => {
    const lines = f.text.split("\n");
    return { ...f, lines, comment: commentMask(lines) };
  });
  const framework = detectFramework(input.packageJson, input.files);
  const live = await fetchLive(input.siteUrl);
  const candidates = DETECTORS.map((d) => detect(scanned, d, live.html)).filter((c): c is Candidate => Boolean(c));
  candidates.sort(
    (a, b) =>
      Number(b.recommended) - Number(a.recommended) ||
      ["high", "medium", "low"].indexOf(a.confidence) - ["high", "medium", "low"].indexOf(b.confidence),
  );

  const hostname = new URL(input.siteUrl).hostname.replace(/^www\./, "");
  const include = findInclude(framework, input.files);
  const analysis: WebsiteAnalysis = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    createdBy: input.createdBy,
    siteUrl: input.siteUrl,
    hostname,
    siteTitle: live.title,
    liveError: live.error ?? null,
    framework,
    filesScanned: input.files.length,
    source: input.source,
    candidates,
    include,
  };

  // Keep only the files the patch will touch.
  const needed = new Set<string>([...candidates.flatMap((c) => c.anchors.map((a) => a.path))]);
  if (include.path) needed.add(include.path);
  const files = Object.fromEntries(input.files.filter((f) => needed.has(f.path)).map((f) => [f.path, f.text]));
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(join(DATA_DIR, `${analysis.id}.json`), JSON.stringify({ analysis, files }), "utf8");
  return analysis;
}

export async function loadAnalysis(id: string): Promise<{ analysis: WebsiteAnalysis; files: Record<string, string> } | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  try {
    return JSON.parse(await readFile(join(DATA_DIR, `${id}.json`), "utf8"));
  } catch {
    return null;
  }
}
