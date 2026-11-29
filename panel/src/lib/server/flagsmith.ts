// Server-side client for the Flagsmith Admin API. The user's Flagsmith token
// never reaches the browser: it lives in an httpOnly cookie and is only used here.

export const config = {
  apiUrl: (process.env.FLAGSMITH_API_URL || "http://localhost:8000").replace(/\/$/, ""),
  publicUrl: (process.env.FLAGSMITH_PUBLIC_URL || process.env.FLAGSMITH_API_URL || "http://localhost:8000").replace(
    /\/$/,
    "",
  ),
  usageDatabaseUrl: process.env.USAGE_DATABASE_URL || "",
  loginHint: process.env.SWITCHBOARD_LOGIN_HINT || "",
};

export class FlagsmithError extends Error {
  constructor(
    public status: number,
    public body: unknown,
    path: string,
  ) {
    super(`Flagsmith ${path} answered ${status}`);
  }
}

type RequestOptions = { method?: string; body?: unknown };

export async function flagsmith<T>(token: string | null, path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Token ${token}`;

  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
    });
  } catch {
    throw new FlagsmithError(502, { detail: `Could not reach Flagsmith at ${config.apiUrl}` }, path);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw new FlagsmithError(res.status, data, path);
  return data as T;
}

type Page<T> = { results: T[]; next: string | null };

/** Fetches every page of a paginated Flagsmith list (or a plain array). */
export async function listAll<T>(token: string, path: string): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = path;
  for (let guard = 0; next && guard < 50; guard++) {
    const data: Page<T> | T[] = await flagsmith<Page<T> | T[]>(token, next);
    if (Array.isArray(data)) return data;
    items.push(...data.results);
    // `next` is an absolute URL on whatever host Flagsmith thinks it is; keep only path + query.
    next = data.next ? new URL(data.next).pathname + new URL(data.next).search : null;
  }
  return items;
}

/** Turns a Flagsmith error body into one readable sentence. */
export function describeFlagsmithError(err: FlagsmithError): string {
  const body = err.body as Record<string, unknown> | string | null;
  if (typeof body === "string" && /^\s*</.test(body)) {
    // An HTML error page (proxy or Flagsmith crash): don't show markup to people.
    return `Flagsmith had a problem (HTTP ${err.status}). Try again in a moment.`;
  }
  if (typeof body === "string" && body.length < 200) return body;
  if (body && typeof body === "object") {
    if (typeof body.detail === "string") return body.detail;
    const first = Object.values(body)[0];
    if (Array.isArray(first) && typeof first[0] === "string") return first[0];
  }
  return `Flagsmith answered ${err.status}.`;
}

// Words people expect spelled a particular way in a title.
const SPECIAL_WORDS: Record<string, string> = {
  whatsapp: "WhatsApp",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  github: "GitHub",
  sms: "SMS",
  otp: "OTP",
  faq: "FAQ",
  seo: "SEO",
  api: "API",
  ui: "UI",
  url: "URL",
  id: "ID",
  ai: "AI",
  pdf: "PDF",
};

/** new_checkout -> "New checkout", whatsapp_button -> "WhatsApp button". */
export function humanize(name: string): string {
  const words = name
    .replace(/[_\-.]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => SPECIAL_WORDS[w.toLowerCase()] ?? w);
  const title = words.join(" ");
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function isProductionName(name: string): boolean {
  return /\b(prod|production|live)\b/i.test(name);
}
