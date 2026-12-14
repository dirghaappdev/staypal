import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://exjvjyxxhchcnzuntysg.supabase.co";

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_eex3AkvFeF2LBCC7lYbHEQ_sqXjBy1D";

export const DEFAULT_PG_OWNER_ID = "00000000-0000-0000-0000-000000000000";
const SESSION_STORAGE_KEY = "staypal_manager_session_token";

export function getManagerSessionToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const token = window.localStorage.getItem(SESSION_STORAGE_KEY);
    return token && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

export function setManagerSessionToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearManagerSessionToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

const sessionAwareFetch: typeof fetch = (input, init) => {
  const token = getManagerSessionToken();
  if (!token) {
    return fetch(input, init);
  }
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  headers.set("x-staypal-session", token);
  return fetch(input, { ...init, headers });
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
  global: {
    fetch: sessionAwareFetch,
  },
});

export async function requireAuthenticatedUser() {
  const token = getManagerSessionToken();
  if (!token) {
    throw new Error("Please unlock with today's Manager PIN.");
  }
  return { id: DEFAULT_PG_OWNER_ID, token };
}
