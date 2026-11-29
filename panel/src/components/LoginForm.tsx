"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "./Logo";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [info, setInfo] = useState<{ flagsmithUrl: string; hint: string | null } | null>(null);

  useEffect(() => {
    fetch("/api/login")
      .then((r) => r.json())
      .then(setInfo)
      .catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Sign-in failed.");
      router.replace("/");
    } catch (err) {
      setError((err as Error).message);
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10 text-ink">
      <div className="w-full max-w-[400px]">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <Logo />
          <span className="text-xl font-semibold tracking-tight">Switchboard</span>
        </div>
        <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
          <h1 className="text-lg font-semibold">Sign in with your Flagsmith account</h1>
          <p className="mt-1 text-sm text-muted">
            Switchboard uses your Flagsmith login, so you see and change only what Flagsmith allows you to.
          </p>
          <label className="mt-5 block text-sm font-medium">
            Email
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 font-normal"
            />
          </label>
          <label className="mt-3 block text-sm font-medium">
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 font-normal"
            />
          </label>
          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className="mt-5 w-full rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-ink/90 disabled:opacity-60"
          >
            {pending ? "Signing in…" : "Sign in"}
          </button>
          {info?.hint && <p className="mt-4 rounded-lg bg-canvas px-3 py-2 text-center text-[13px] text-ink-soft">{info.hint}</p>}
        </form>
        {info?.flagsmithUrl && (
          <p className="mt-4 text-center text-[13px] text-muted">
            Connected to Flagsmith at <span className="font-mono">{info.flagsmithUrl.replace(/^https?:\/\//, "")}</span>
          </p>
        )}
      </div>
    </main>
  );
}
