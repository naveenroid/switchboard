"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Candidate, CreateWebsiteResult, PullRequestResult, WebsiteAnalysis, Workspace } from "@/lib/types";
import { Logo } from "./Logo";

type Step = 1 | 2 | 3;
type PatchPreview = { changes: { path: string; what: string }[]; manual: string[] };

const CONFIDENCE: Record<Candidate["confidence"], { label: string; cls: string }> = {
  high: { label: "Clear match", cls: "bg-good-soft text-ink" },
  medium: { label: "Likely", cls: "bg-warning-soft text-ink" },
  low: { label: "Needs a developer", cls: "bg-canvas text-ink-soft" },
};

export function AddWebsite() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);

  // Step 1
  const [siteUrl, setSiteUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [repoUrl, setRepoUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 2
  const [analysis, setAnalysis] = useState<WebsiteAnalysis | null>(null);
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const [descriptions, setDescriptions] = useState<Record<string, string>>({});
  const [orgId, setOrgId] = useState<number | null>(null);
  const [projectName, setProjectName] = useState("");

  // Step 3
  const [result, setResult] = useState<CreateWebsiteResult | null>(null);
  const [preview, setPreview] = useState<PatchPreview | null>(null);
  const [prRepo, setPrRepo] = useState("");
  const [prToken, setPrToken] = useState("");
  const [tokenOnServer, setTokenOnServer] = useState(false);
  const [prBusy, setPrBusy] = useState(false);
  const [prError, setPrError] = useState<string | null>(null);
  const [pr, setPr] = useState<PullRequestResult | null>(null);

  useEffect(() => {
    fetch("/api/workspace", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) {
          router.replace("/login");
          return null;
        }
        return r.json();
      })
      .then((ws: Workspace | null) => {
        if (!ws) return;
        setWorkspace(ws);
        setOrgId(ws.organisations[0]?.id ?? null);
      })
      .catch(() => {});
  }, [router]);

  const selectedKeys = useMemo(
    () => (analysis ? analysis.candidates.filter((c) => chosen[c.key]).map((c) => c.key) : []),
    [analysis, chosen],
  );
  const production = result?.environments.find((e) => e.isProduction) ?? result?.environments[0];

  async function analyze(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("siteUrl", siteUrl.trim());
      if (file) form.set("code", file);
      else form.set("repoUrl", repoUrl.trim());
      const res = await fetch("/api/websites/analyze", { method: "POST", body: form });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) return router.replace("/login");
      if (!res.ok) throw new Error(body.error || "Analysis failed.");
      const a = body as WebsiteAnalysis;
      setAnalysis(a);
      setPrRepo(
        a.source.kind === "github"
          ? `https://github.com/${a.source.repo}${a.source.branch ? `/tree/${a.source.branch}` : ""}`
          : "",
      );
      setPr(null);
      setChosen(Object.fromEntries(a.candidates.map((c) => [c.key, c.recommended])));
      setDescriptions(Object.fromEntries(a.candidates.map((c) => [c.key, c.description])));
      setProjectName(a.hostname);
      setStep(2);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    if (!analysis || !orgId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/websites/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          analysisId: analysis.id,
          organisationId: orgId,
          projectName,
          switches: selectedKeys.map((key) => ({ key, description: descriptions[key] })),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't create the switches.");
      const r = body as CreateWebsiteResult;
      setResult(r);
      const prod = r.environments.find((e) => e.isProduction) ?? r.environments[0];
      const p = await fetch(
        `/api/websites/${analysis.id}/patch?format=json&env=${prod.apiKey}&switches=${selectedKeys.join(",")}`,
      ).then((x) => x.json());
      setPreview(p);
      const gh = await fetch(`/api/websites/${analysis.id}/pull-request`)
        .then((x) => x.json())
        .catch(() => ({}));
      setTokenOnServer(Boolean(gh.tokenOnServer));
      setStep(3);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openPullRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!analysis || !production) return;
    setPrBusy(true);
    setPrError(null);
    try {
      const res = await fetch(`/api/websites/${analysis.id}/pull-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          env: production.apiKey,
          switches: selectedKeys,
          repoUrl: prRepo.trim(),
          githubToken: prToken.trim() || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) return router.replace("/login");
      if (!res.ok) throw new Error(body.error || "Couldn't open the pull request.");
      setPr(body as PullRequestResult);
      setPrToken(""); // used once, not kept
    } catch (err) {
      setPrError((err as Error).message);
    } finally {
      setPrBusy(false);
    }
  }

  function openSwitches() {
    if (production) localStorage.setItem("switchboard:env", production.apiKey);
    router.push("/");
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-5 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[17px] font-semibold tracking-tight">Switchboard</span>
          </Link>
          <span className="text-muted">/</span>
          <span className="text-sm font-medium">Add a website</span>
          <Link href="/" className="ml-auto text-sm text-muted hover:text-ink">
            ← Back to switches
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-8">
        <ol className="mb-8 flex flex-wrap gap-2 text-sm" aria-label="Steps">
          {["Website & code", "Choose switches", "Connect the site"].map((label, i) => {
            const n = (i + 1) as Step;
            return (
              <li
                key={label}
                aria-current={step === n ? "step" : undefined}
                className={[
                  "flex items-center gap-2 rounded-full border px-3 py-1.5",
                  step === n ? "border-ink bg-ink text-white" : step > n ? "border-line bg-good-soft" : "border-line bg-surface text-muted",
                ].join(" ")}
              >
                <span className="font-semibold">{step > n ? "✓" : n}</span> {label}
              </li>
            );
          })}
        </ol>

        {error && (
          <div role="alert" className="mb-5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {step === 1 && (
          <form onSubmit={analyze} className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
            <h1 className="text-xl font-semibold">Add a website</h1>
            <p className="mt-1 max-w-2xl text-[15px] text-ink-soft">
              Give Switchboard the website&apos;s address and its code. It finds the parts of the site that can be
              switched on and off (WhatsApp buttons, forms, popups, prices…), creates the switches in Flagsmith, and
              writes the small code change that connects them.
            </p>

            <label className="mt-6 block text-sm font-medium">
              Website address
              <input
                type="url"
                required
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                placeholder="https://www.example.com"
                className="mt-1 block w-full max-w-xl rounded-lg border border-line-strong bg-surface px-3 py-2 font-normal"
              />
            </label>

            <fieldset className="mt-5">
              <legend className="text-sm font-medium">Website code: upload a ZIP or give a GitHub repository</legend>
              <div className="mt-2 grid max-w-3xl items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
                <label
                  className={[
                    "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed bg-canvas px-4 py-7 text-center hover:border-ink-soft",
                    file ? "border-ink bg-good-soft" : "border-line-strong",
                  ].join(" ")}
                >
                  <span className="text-[13px] font-semibold uppercase tracking-wide text-muted">Upload a ZIP</span>
                  <span className="text-[15px] font-medium">{file ? `✓ ${file.name}` : "Choose the code ZIP"}</span>
                  <span className="text-[13px] text-muted">
                    {file
                      ? `${(file.size / 1024 / 1024).toFixed(1)} MB`
                      : "Works for private code. On GitHub: Code → Download ZIP."}
                  </span>
                  <input
                    ref={fileInput}
                    type="file"
                    accept=".zip,application/zip"
                    className="sr-only"
                    aria-label="Website code ZIP"
                    onChange={(e) => {
                      setFile(e.target.files?.[0] ?? null);
                      if (e.target.files?.[0]) setRepoUrl("");
                    }}
                  />
                </label>
                <span className="self-center text-center text-sm font-medium text-muted">or</span>
                <div
                  className={[
                    "flex flex-col justify-center gap-2 rounded-xl border-2 bg-canvas px-4 py-5",
                    repoUrl.trim() ? "border-ink bg-good-soft" : "border-line-strong",
                  ].join(" ")}
                >
                  <label htmlFor="repo-url" className="text-[13px] font-semibold uppercase tracking-wide text-muted">
                    GitHub repository URL
                  </label>
                  <input
                    id="repo-url"
                    type="text"
                    inputMode="url"
                    value={repoUrl}
                    onChange={(e) => {
                      setRepoUrl(e.target.value);
                      if (e.target.value.trim()) {
                        setFile(null);
                        if (fileInput.current) fileInput.current.value = "";
                      }
                    }}
                    placeholder="https://github.com/owner/repo"
                    className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-[14px]"
                  />
                  <span className="text-[13px] text-muted">Public repos. A branch link (…/tree/main) works too.</span>
                </div>
              </div>
            </fieldset>

            <p className="mt-5 max-w-2xl text-[13px] text-muted">
              Switchboard only reads the code, it never runs it. It keeps the few files it needs to write the code change, on
              this Switchboard server only.
            </p>
            <button
              type="submit"
              disabled={busy || !siteUrl || (!file && !repoUrl.trim())}
              className="mt-5 rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
            >
              {busy ? (file ? "Reading the ZIP…" : "Downloading from GitHub…") : "Analyze website"}
            </button>
          </form>
        )}

        {step === 2 && analysis && (
          <section aria-label="Choose switches">
            <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
              <h1 className="text-xl font-semibold">
                {analysis.candidates.length === 0
                  ? `Nothing switchable found on ${analysis.hostname} yet`
                  : `Found ${analysis.candidates.length} thing${analysis.candidates.length === 1 ? "" : "s"} you can switch on ${analysis.hostname}`}
              </h1>
              <p className="mt-1 text-[15px] text-ink-soft">
                {analysis.siteTitle ? `“${analysis.siteTitle}” · ` : ""}
                {analysis.framework} · {analysis.filesScanned} source files read from{" "}
                {analysis.source.kind === "github"
                  ? `github.com/${analysis.source.repo}${analysis.source.branch ? ` (${analysis.source.branch})` : ""}`
                  : analysis.source.name}{" "}
                ·{" "}
                {analysis.liveError ? `live site not checked (${analysis.liveError})` : "live site checked"}
              </p>
              <div className="mt-5 flex flex-wrap gap-4">
                {workspace && workspace.organisations.length > 1 && (
                  <label className="text-sm font-medium">
                    Flagsmith organisation
                    <select
                      value={orgId ?? ""}
                      onChange={(e) => setOrgId(Number(e.target.value))}
                      className="mt-1 block rounded-lg border border-line-strong bg-surface px-2.5 py-2 font-normal"
                    >
                      {workspace.organisations.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="text-sm font-medium">
                  Project name in Flagsmith
                  <input
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="mt-1 block w-72 rounded-lg border border-line-strong bg-surface px-3 py-2 font-normal"
                  />
                </label>
              </div>
            </div>

            <ul className="mt-5 space-y-3">
              {analysis.candidates.map((c) => (
                <li
                  key={c.key}
                  className={[
                    "rounded-2xl border bg-surface p-5 transition-colors",
                    chosen[c.key] ? "border-ink/40 shadow-sm" : "border-line",
                  ].join(" ")}
                >
                  <div className="flex items-start gap-4">
                    <input
                      type="checkbox"
                      checked={Boolean(chosen[c.key])}
                      onChange={(e) => setChosen((s) => ({ ...s, [c.key]: e.target.checked }))}
                      aria-label={`Make a switch for ${c.title}`}
                      className="mt-1 h-5 w-5 accent-[var(--color-on)]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[16px] font-semibold">{c.title}</h2>
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-canvas px-1.5 py-0.5 text-[12px] font-medium text-ink-soft">
                          <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                          {c.area}
                        </span>
                        <span className={`rounded-md px-1.5 py-0.5 text-[12px] font-medium ${CONFIDENCE[c.confidence].cls}`}>
                          {CONFIDENCE[c.confidence].label}
                        </span>
                        {c.seenLive && (
                          <span className="rounded-md bg-good-soft px-1.5 py-0.5 text-[12px] font-medium">✓ Seen on the live site</span>
                        )}
                        <code className="rounded-md bg-canvas px-1.5 py-0.5 font-mono text-[12px] text-muted">{c.key}</code>
                      </div>
                      <input
                        value={descriptions[c.key] ?? ""}
                        onChange={(e) => setDescriptions((s) => ({ ...s, [c.key]: e.target.value }))}
                        aria-label={`Description for ${c.title}`}
                        className="mt-2 w-full rounded-lg border border-transparent bg-transparent px-0 py-0.5 text-[14px] text-ink-soft hover:border-line focus:border-line-strong focus:px-2"
                      />
                      <div className="mt-2 text-[13px] text-ink-soft">
                        {c.anchors.length ? (
                          <>
                            Controls{" "}
                            {c.anchors.map((a, i) => (
                              <span key={`${a.path}:${a.line}`}>
                                {i > 0 && ", "}
                                <code className="font-mono text-[12px]">&lt;{a.tag}&gt;</code> in{" "}
                                <code className="font-mono text-[12px]">
                                  {a.path}:{a.line}
                                </code>
                              </span>
                            ))}
                          </>
                        ) : (
                          <>No single element found: a developer adds the switch by hand.</>
                        )}
                      </div>
                      {(c.anchors[0]?.snippet || c.evidence[0]) && (
                        <pre className="mt-2 overflow-x-auto rounded-lg bg-canvas px-3 py-2 font-mono text-[12px] leading-relaxed text-ink-soft">
                          <span className="text-muted">
                            {c.anchors[0]
                              ? `${c.anchors[0].path}:${c.anchors[0].line}  (gets data-flag="${c.key}")`
                              : `${c.evidence[0].path}:${c.evidence[0].line}`}
                          </span>
                          {"\n"}
                          {c.anchors[0]?.snippet ?? c.evidence[0].snippet}
                        </pre>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <div className="sticky bottom-0 mt-5 flex flex-wrap items-center gap-3 border-t border-line bg-canvas/95 py-4 backdrop-blur">
              <button
                onClick={create}
                disabled={busy || !selectedKeys.length || !projectName.trim() || !orgId}
                className="rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
              >
                {busy ? "Creating…" : `Create ${selectedKeys.length} switch${selectedKeys.length === 1 ? "" : "es"}`}
              </button>
              <button onClick={() => setStep(1)} className="rounded-lg border border-line-strong px-4 py-2.5 text-sm font-medium">
                Back
              </button>
              <span className="text-[13px] text-muted">
                Every switch starts ON, so the website keeps working exactly as it does today.
              </span>
            </div>
          </section>
        )}

        {step === 3 && result && analysis && production && (
          <section aria-label="Connect the site" className="space-y-5">
            <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
              <h1 className="text-xl font-semibold">
                ✓ {result.projectName} has {selectedKeys.length} switch{selectedKeys.length === 1 ? "" : "es"} in Flagsmith
              </h1>
              <p className="mt-1 text-[15px] text-ink-soft">
                {result.created.length > 0 && `Created ${result.created.length}. `}
                {result.existing.length > 0 &&
                  `${result.existing.length} already existed and ${result.existing.length === 1 ? "was" : "were"} kept as ${result.existing.length === 1 ? "it is" : "they are"}. `}
                Environments: {result.environments.map((e) => e.name).join(" and ")}.
                {result.organisationCreated &&
                  ` Flagsmith's free self-hosted plan allows one project per organisation, so Switchboard created the organisation “${result.organisationCreated}” for this website.`}
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
              <h2 className="text-lg font-semibold">Connect the website (one code change)</h2>
              <p className="mt-1 text-[15px] text-ink-soft">
                Switchboard opens a pull request on the website&apos;s GitHub repository, so the developer only has to
                review and merge it. It connects the site to <strong>{production.name}</strong>.
              </p>
              {preview && (
                <ul className="mt-4 space-y-1.5 text-[14px]">
                  {preview.changes.map((ch) => (
                    <li key={`${ch.path}-${ch.what}`} className="flex gap-2">
                      <span className="text-on">+</span>
                      <span>
                        <code className="font-mono text-[13px]">{ch.path}</code>: {ch.what}
                      </span>
                    </li>
                  ))}
                  {preview.manual.map((m) => (
                    <li key={m} className="flex gap-2 text-ink-soft">
                      <span>✎</span>
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-5 grid items-stretch gap-3 md:grid-cols-[3fr_auto_2fr]">
                <section
                  aria-label="Open a pull request"
                  className={[
                    "rounded-xl border-2 bg-canvas p-4",
                    pr ? "border-ink bg-good-soft" : "border-line-strong",
                  ].join(" ")}
                >
                  <h3 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
                    Open a pull request on GitHub
                    <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
                      Recommended
                    </span>
                  </h3>
                  {pr ? (
                    <div className="mt-2 space-y-2 text-[14px]">
                      <p className="font-medium">
                        ✓ Pull request #{pr.number} {pr.existing ? "was already open" : "is open"} on {pr.repo}, into{" "}
                        <code className="font-mono text-[13px]">{pr.base}</code>
                      </p>
                      <p className="text-ink-soft">
                        Branch <code className="font-mono text-[13px]">{pr.branch}</code>. Merging changes nothing
                        visible until someone turns a switch off.
                      </p>
                      <a
                        href={pr.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-ink/90"
                      >
                        Review pull request #{pr.number} on GitHub ↗
                      </a>
                    </div>
                  ) : (
                    <form onSubmit={openPullRequest} className="mt-3 space-y-3">
                      <label className="block text-[13px] font-medium">
                        GitHub repository
                        <input
                          id="pr-repo"
                          type="text"
                          inputMode="url"
                          required
                          value={prRepo}
                          onChange={(e) => setPrRepo(e.target.value)}
                          placeholder="https://github.com/owner/repo"
                          className="mt-1 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-[14px] font-normal"
                        />
                      </label>
                      {tokenOnServer ? (
                        <p className="text-[13px] text-muted">Uses the GitHub token set up on this Switchboard server.</p>
                      ) : (
                        <label className="block text-[13px] font-medium">
                          GitHub token
                          <input
                            id="pr-token"
                            type="password"
                            autoComplete="off"
                            required
                            value={prToken}
                            onChange={(e) => setPrToken(e.target.value)}
                            placeholder="ghp_… or github_pat_…"
                            className="mt-1 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 font-mono text-[14px] font-normal"
                          />
                          <span className="mt-1 block font-normal text-muted">
                            It needs to push to the repository (classic token: <code>repo</code>; fine-grained: Contents
                            and Pull requests, read and write). Used once for this pull request, never stored.
                          </span>
                        </label>
                      )}
                      {prError && (
                        <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[14px]">
                          {prError}
                        </p>
                      )}
                      <button
                        type="submit"
                        disabled={prBusy || !prRepo.trim() || (!tokenOnServer && !prToken.trim())}
                        className="rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
                      >
                        {prBusy ? "Opening the pull request…" : "Open pull request"}
                      </button>
                    </form>
                  )}
                </section>

                <span className="self-center text-center text-sm font-medium text-muted">or</span>

                <section aria-label="Download the patch" className="rounded-xl border-2 border-line-strong bg-canvas p-4">
                  <h3 className="text-[15px] font-semibold">Download the patch</h3>
                  <p className="mt-1 text-[13px] text-muted">
                    The same change as a file, for code that isn&apos;t on GitHub or to apply it yourself.
                  </p>
                  <a
                    href={`/api/websites/${analysis.id}/patch?env=${production.apiKey}&switches=${selectedKeys.join(",")}`}
                    download
                    className="mt-3 inline-block rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-semibold hover:border-ink-soft"
                  >
                    Download switchboard-{analysis.hostname}.patch
                  </a>
                  <p className="mt-3 text-[13px] text-ink-soft">
                    Then, in the website&apos;s folder:{" "}
                    <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[12px]">
                      git apply switchboard-{analysis.hostname}.patch
                    </code>
                  </p>
                </section>
              </div>

              <ol className="mt-5 list-decimal space-y-1.5 pl-5 text-[14px] text-ink-soft">
                <li>Merge the pull request (or apply the patch) and deploy the site as usual.</li>
                <li>Flip the switches in Switchboard: the site follows within a few seconds, no redeploy.</li>
              </ol>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
              <h2 className="text-lg font-semibold">Environment keys</h2>
              <p className="mt-1 text-[14px] text-ink-soft">For developers who prefer the Flagsmith SDK directly.</p>
              <dl className="mt-3 grid gap-2 text-[14px] sm:grid-cols-2">
                {result.environments.map((e) => (
                  <div key={e.apiKey} className="rounded-lg bg-canvas px-3 py-2">
                    <dt className="text-muted">{e.name}</dt>
                    <dd className="font-mono text-[13px]">{e.apiKey}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <button
              onClick={openSwitches}
              className="rounded-lg bg-on px-5 py-2.5 text-sm font-semibold text-white hover:bg-on/90"
            >
              Open {result.projectName}&apos;s switches →
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
