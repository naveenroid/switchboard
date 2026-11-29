// Shapes shared by the API routes and the dashboard.

export type EnvironmentSummary = {
  id: number;
  name: string;
  apiKey: string;
  /** Named like production ("Production", "prod", "live"): changes ask for confirmation. */
  isProduction: boolean;
};

export type ProjectSummary = {
  id: number;
  name: string;
  organisationName: string;
  environments: EnvironmentSummary[];
};

export type Workspace = {
  user: { name: string; email: string };
  flagsmithUrl: string;
  organisations: { id: number; name: string }[];
  projects: ProjectSummary[];
};

export type Tag = { id: number; label: string; color: string };

export type Feature = {
  id: number;
  name: string;
  /** Human title derived from the code name, e.g. new_checkout -> "New checkout". */
  title: string;
  description: string;
  tags: Tag[];
  enabled: boolean;
  featureStateId: number;
  /** Remote-config value, if the flag carries one (shown read-only). */
  value: string | number | boolean | null;
  segmentOverrides: number;
  identityOverrides: number;
  owners: string[];
  createdAt: string;
};

export type FeaturesResponse = {
  environment: EnvironmentSummary & {
    /** Flagsmith requires approved change requests here; Switchboard won't bypass them. */
    needsChangeRequests: boolean;
    usesVersioning: boolean;
  };
  projectId: number;
  features: Feature[];
};

export type FeatureUsage = {
  lastHour: number;
  last24h: number;
  last7d: number;
  /** Distinct users (identities) in the last 24 hours, when the SDK reports them. */
  users24h: number | null;
  lastSeen: string | null;
  /** Share of checks in the last 2 minutes that saw the feature ON (0..1), when known. */
  onShareNow: number | null;
  /** Checks per minute for the last 30 minutes, oldest first. */
  perMinute: number[] | null;
  /** Checks per day for the last 7 days, oldest first (daily mode only). */
  perDay: { day: string; count: number }[] | null;
};

export type UsageResponse = {
  /** live: read from Flagsmith's usage table within seconds. daily: Flagsmith API, refreshed hourly. */
  source: "live" | "daily";
  generatedAt: string;
  features: Record<string, FeatureUsage>;
};

export type ActivityEntry = {
  at: string;
  userName: string;
  userEmail: string;
  environmentKey: string;
  environmentName: string;
  featureId: number;
  featureName: string;
  featureTitle: string;
  enabled: boolean;
  /** True when this change was the Undo of the previous one. */
  undo: boolean;
};

// ---- Add a website ----

export type Anchor = { path: string; line: number; tag: string; snippet?: string };

export type Candidate = {
  key: string;
  title: string;
  description: string;
  area: string;
  color: string;
  confidence: "high" | "medium" | "low";
  recommended: boolean;
  /** Seen in the live page's HTML (null when the site couldn't be checked or the feature only appears after JavaScript runs). */
  seenLive: boolean | null;
  evidence: { path: string; line: number; snippet: string }[];
  /** Elements the switch will hide (where data-flag goes). Empty: needs a developer. */
  anchors: Anchor[];
};

export type WebsiteAnalysis = {
  id: string;
  createdAt: string;
  createdBy: string;
  siteUrl: string;
  hostname: string;
  siteTitle: string | null;
  liveError: string | null;
  framework: string;
  filesScanned: number;
  /** Where the code came from. */
  source: { kind: "zip"; name: string } | { kind: "github"; repo: string; branch: string | null };
  candidates: Candidate[];
  /** Where the <script> tag goes; path null when it must be added by hand. */
  include: { path: string | null; publicDir: string; jsx: boolean };
};

export type CreateWebsiteResult = {
  projectId: number;
  projectName: string;
  /** Set when Flagsmith's plan limit meant the website got its own new organisation. */
  organisationCreated: string | null;
  created: string[];
  existing: string[];
  environments: { name: string; apiKey: string; isProduction: boolean }[];
};

export type PullRequestResult = {
  url: string;
  number: number;
  repo: string;
  base: string;
  branch: string;
  /** True when these switches already had a pull request, which is returned instead of a new one. */
  existing: boolean;
};

export type ApiError = { error: string };
