"use client";

// Feature flags from Flagsmith (self-hosted or cloud).
//
// Every flag has a default that matches how the site behaves today, so if
// NEXT_PUBLIC_FLAGSMITH_ENVIRONMENT_KEY is not set (or Flagsmith is down)
// the site works exactly as before. With a key set, the owner can switch
// these on and off from Switchboard / Flagsmith without a redeploy, and the
// SDK reports which features visitors actually see (enableAnalytics).

import { createContext, useContext, useEffect, useState } from "react";
import flagsmith from "flagsmith";

export const FLAG_DEFAULTS = {
  /** First-visit "register to see more" popup after 20 seconds. */
  visitor_popup: true,
  /** Floating WhatsApp chat button. */
  whatsapp_button: true,
  /** Quick Inquiry form section on the home page. */
  inquiry_form: true,
  /** Show prices on listings; when off, shows "Call for price". */
  show_prices: true,
  /** "Stay connected" newsletter box in the footer. */
  newsletter_signup: true,
} as const;

export type FlagName = keyof typeof FLAG_DEFAULTS;

const ENVIRONMENT_KEY = process.env.NEXT_PUBLIC_FLAGSMITH_ENVIRONMENT_KEY;
// e.g. http://localhost:8000/api/v1/ for self-hosted Flagsmith. Unset = Flagsmith cloud.
const API_URL = process.env.NEXT_PUBLIC_FLAGSMITH_API_URL;
const REFRESH_MS = Number(process.env.NEXT_PUBLIC_FLAGSMITH_REFRESH_MS || 5000);
const VISITOR_KEY = "visitor-id";

const FlagsContext = createContext({ ready: false, version: 0 });

function visitorId(): string {
  let id = localStorage.getItem(VISITOR_KEY);
  if (!id) {
    id = `visitor-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(VISITOR_KEY, id);
  }
  return id;
}

export function FlagsProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState({ ready: false, version: 0 });

  useEffect(() => {
    if (!ENVIRONMENT_KEY) return;
    let active = true;
    flagsmith
      .init({
        environmentID: ENVIRONMENT_KEY,
        api: API_URL || undefined,
        identity: visitorId(),
        enableAnalytics: true,
        cacheFlags: false,
        onChange: () => {
          if (active) setState((s) => ({ ready: true, version: s.version + 1 }));
        },
        onError: () => {
          if (active) setState((s) => ({ ...s, ready: true }));
        },
      })
      .then(() => flagsmith.startListening(REFRESH_MS))
      .catch(() => {
        // Flagsmith unreachable: keep the defaults.
      });
    return () => {
      active = false;
      flagsmith.stopListening();
    };
  }, []);

  return <FlagsContext.Provider value={state}>{children}</FlagsContext.Provider>;
}

/** True when the feature is on. Falls back to the default until Flagsmith answers. */
export function useFlag(name: FlagName): boolean {
  const { ready } = useContext(FlagsContext);
  if (!ENVIRONMENT_KEY || !ready) return FLAG_DEFAULTS[name];
  if (!(name in flagsmith.getAllFlags())) return FLAG_DEFAULTS[name];
  return flagsmith.hasFeature(name);
}
