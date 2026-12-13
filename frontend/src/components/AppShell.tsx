"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BedDouble,
  Building2,
  Database,
  Eye,
  EyeOff,
  Home,
  IndianRupee,
  KeyRound,
  LogOut,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { SUPABASE_URL, supabase } from "@/lib/supabase";

const TAB_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/rooms", label: "Rooms", icon: BedDouble },
  { href: "/tenants/register", label: "Register", icon: UserPlus, primary: true },
  { href: "/tenants", label: "Tenants", icon: Users },
  { href: "/payments", label: "Rent", icon: IndianRupee },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPayPage = pathname === "/pay" || pathname.startsWith("/pay/");

  const [authLoading, setAuthLoading] = useState(!isPayPage);
  const [user, setUser] = useState<User | null>(null);
  const [showAccountModal, setShowAccountModal] = useState(false);

  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncUser = useCallback(async () => {
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error) {
        setUser(null);
      } else {
        setUser(data.user);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isPayPage) {
      setAuthLoading(false);
      return;
    }

    syncUser();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [isPayPage, syncUser]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const cleanedPin = pin.replace(/\D/g, "");
    if (cleanedPin.length !== 6) {
      setAuthError("Enter the 6-digit PG Admin / Manager PIN.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const { data, error } = await supabase.rpc("verify_manager_pin", {
        p_pin: cleanedPin,
      });

      if (error) {
        throw new Error(error.message || "PIN verification failed.");
      }

      const result = data as {
        ok?: boolean;
        error?: string;
        email?: string;
        secret?: string;
      } | null;

      if (!result?.ok || !result.email || !result.secret) {
        throw new Error(result?.error || "Invalid manager PIN for today.");
      }

      const { data: signInData, error: signInErr } =
        await supabase.auth.signInWithPassword({
          email: result.email,
          password: result.secret,
        });

      if (signInErr) {
        const lower = signInErr.message.toLowerCase();
        if (lower.includes("email not confirmed")) {
          throw new Error(
            "Manager account pending one-time confirmation in Supabase Dashboard → Authentication → Users (confirm admin@staypal.app)."
          );
        }
        if (lower.includes("invalid login credentials")) {
          const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
            email: result.email,
            password: result.secret,
          });
          if (signUpErr) throw signUpErr;
          if (!signUpData.session) {
            throw new Error(
              "Manager account created! Confirm admin@staypal.app once in Supabase Dashboard → Authentication → Users, then enter PIN again."
            );
          }
        } else {
          throw signInErr;
        }
      } else if (!signInData.session) {
        throw new Error("Could not establish manager session.");
      }

      setPin("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Invalid PIN.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setShowAccountModal(false);
    setUser(null);
    setPin("");
  };

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/tenants") {
      return (
        pathname === "/tenants" ||
        pathname === "/tenants/" ||
        pathname.startsWith("/tenants/detail")
      );
    }
    return pathname.startsWith(href);
  };

  if (isPayPage) {
    return <div className="min-h-screen bg-slate-100/90">{children}</div>;
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100/90 p-4">
        <div className="app-card w-full max-w-sm p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-white">
            <Building2 className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-bold text-slate-900">Connecting to Staypal...</p>
          <p className="mt-1 text-xs text-slate-500">Checking PG Manager session</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100/90 p-4">
        <div className="app-card w-full max-w-sm p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-teal-800 text-white shadow-sm">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">Staypal</h1>
              <p className="text-xs text-slate-500">PG Admin / Manager Access</p>
            </div>
          </div>

          <div className="mt-5 rounded-2xl border border-teal-100 bg-teal-50/60 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-teal-900">
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              <span>Daily Manager PIN Required</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-teal-800/80">
              Enter today&apos;s 6-digit PG Admin / Manager PIN to unlock rooms, tenants, KYC,
              and rent records.
            </p>
          </div>

          {authError && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {authError}
            </div>
          )}

          <form onSubmit={handlePinSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="manager-pin"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                6-Digit Manager PIN
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="manager-pin"
                  required
                  autoFocus
                  type={showPin ? "text" : "password"}
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••••"
                  className="input-field pl-10 pr-11 text-center font-mono text-lg font-bold tracking-[0.4em]"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label={showPin ? "Hide PIN" : "Show PIN"}
                >
                  {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authSubmitting || pin.length !== 6}
              className="btn-primary w-full py-3 text-sm"
            >
              {authSubmitting ? "Verifying PIN..." : "Unlock PG Dashboard"}
            </button>
          </form>

          <p className="mt-4 text-center text-[11px] text-slate-500">
            Admin / Manager session verified by Supabase.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100/90 pb-24">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-3 active:opacity-80">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-teal-800 text-white shadow-sm">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-slate-900">
                Staypal
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                PG Admin / Manager
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/configure"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                pathname.startsWith("/configure")
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
              title="Setup PG floors, flats & bed pricing"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Setup PG</span>
            </Link>
            <button
              type="button"
              onClick={() => setShowAccountModal(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition active:scale-95"
              title="PG Manager session & lock"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="hidden sm:inline">Manager Active</span>
              <span className="sm:hidden">Admin</span>
            </button>
          </div>
        </div>
      </header>

      {/* App Content Canvas */}
      <main className="mx-auto max-w-4xl px-4 pt-5 sm:px-6">{children}</main>

      {/* Persistent Mobile / Tablet Bottom Tab Bar */}
      <nav
        aria-label="App navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 pb-safe backdrop-blur-lg"
      >
        <div className="mx-auto flex max-w-xl items-center justify-around px-2 py-1.5">
          {TAB_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);

            if (item.primary) {
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl px-3.5 py-1.5 transition active:scale-95 ${
                    active
                      ? "bg-teal-800 text-white shadow-md shadow-teal-900/20"
                      : "bg-teal-700 text-white shadow-sm hover:bg-teal-800"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[10px] font-bold tracking-wide">{item.label}</span>
                </Link>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-w-[60px] flex-col items-center justify-center gap-1 rounded-2xl px-2.5 py-1.5 transition active:scale-95 ${
                  active ? "text-teal-700" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <div
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                    active ? "bg-teal-50" : "bg-transparent"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span className={`text-[11px] ${active ? "font-bold" : "font-medium"}`}>
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Manager Session Modal */}
      {showAccountModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          onClick={() => setShowAccountModal(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-teal-700" />
                <h2 className="text-base font-bold text-slate-900">PG Admin / Manager</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="font-semibold text-slate-500">Active Role</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  PG Admin / Manager ({user.email || "admin@staypal.app"})
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="font-semibold text-slate-500">Supabase Project</p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-800">
                  {SUPABASE_URL}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAccountModal(false)}
                  className="btn-secondary"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700"
                >
                  <LogOut className="h-4 w-4" />
                  Lock / Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
