"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight, FileText, Search, Send, UserPlus, Users } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/format";
import type { Tenant } from "@/types";
import { KycBadge, PoliceVerificationBadge, TenantStatusBadge } from "@/components/StatusBadge";
import { SharePaymentModal, type SharePaymentTarget } from "@/components/SharePaymentModal";

const FILTER_CHIPS = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "notice_period", label: "Notice" },
  { id: "checked_out", label: "Checked Out" },
  { id: "kyc_pending", label: "KYC Pending" },
  { id: "police_pending", label: "Police Pending" },
];

export default function TenantsPage() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [activeChip, setActiveChip] = useState("all");
  const [shareTarget, setShareTarget] = useState<SharePaymentTarget | null>(null);

  const loadTenants = useCallback(async () => {
    try {
      setError(null);
      const statusParam =
        activeChip === "active" ||
        activeChip === "notice_period" ||
        activeChip === "checked_out"
          ? activeChip
          : undefined;
      const kycParam = activeChip === "kyc_pending" ? false : undefined;
      const policeParam = activeChip === "police_pending" ? "pending" : undefined;

      const data = await api.listTenants({
        status: statusParam,
        kyc_verified: kycParam,
        police_verification_status: policeParam,
        search: search.trim() || undefined,
      });
      setTenants(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tenants.");
    } finally {
      setLoading(false);
    }
  }, [activeChip, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadTenants();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadTenants]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Residents & KYC
          </h1>
          <p className="text-xs text-slate-500">Tap any resident to manage KYC, bed, or rent</p>
        </div>
        <Link href="/tenants/register" className="btn-primary">
          <UserPlus className="h-4 w-4" />
          Register
        </Link>
      </div>

      {/* Search & Horizontal Filter Chips */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, bed ID, category, or police ref..."
            className="input-field bg-white pl-10 shadow-sm"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {FILTER_CHIPS.map((chip) => {
            const active = activeChip === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActiveChip(chip.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  active
                    ? "bg-teal-700 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      ) : tenants.length === 0 ? (
        <div className="app-card border-dashed border-slate-300 p-10 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-bold text-slate-900">No residents found</h2>
          <p className="mt-1 text-xs text-slate-500">
            Change filters or register a new tenant.
          </p>
          <Link href="/tenants/register" className="btn-primary mt-4">
            <UserPlus className="h-4 w-4" />
            Register Tenant
          </Link>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {tenants.map((t) => (
            <div
              key={t.id}
              className="app-card flex flex-col justify-between gap-3 p-4 transition hover:border-teal-300"
            >
              <Link
                href={`/tenants/detail?id=${t.id}`}
                className="flex items-center justify-between gap-3 active:scale-[0.99]"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-sm font-bold text-teal-800">
                    {t.full_name
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{t.full_name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {t.room_number && t.bed_label
                        ? `Room ${t.room_number} • ${t.bed_label}`
                        : t.room_snapshot || "Unassigned"}{" "}
                      • {t.phone}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {t.bed_code && (
                        <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-teal-800 ring-1 ring-teal-200/80">
                          {t.bed_code}
                        </span>
                      )}
                      {t.category_name && (
                        <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                          {t.category_name}
                        </span>
                      )}
                      <TenantStatusBadge status={t.status} />
                      <KycBadge verified={t.kyc_verified} />
                      <PoliceVerificationBadge status={t.police_verification_status} />
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        <FileText className="h-3 w-3" />
                        {t.documents_count}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <div className="text-right">
                    <p className="font-mono text-xs font-bold text-slate-900">
                      {formatINR(t.monthly_rent)}
                    </p>
                    {t.pending_dues > 0 ? (
                      <p className="font-mono text-[11px] font-semibold text-rose-600">
                        Due {formatINR(t.pending_dues)}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400">{formatDate(t.move_in_date)}</p>
                    )}
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-300" />
                </div>
              </Link>

              {t.pending_dues > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setShareTarget({
                      tenantId: t.id,
                      tenantName: t.full_name,
                      tenantPhone: t.phone,
                      roomLabel:
                        t.room_number && t.bed_label
                          ? `Room ${t.room_number} • ${t.bed_label}`
                          : t.room_snapshot,
                      amount: t.pending_dues,
                    })
                  }
                  className="btn-secondary w-full justify-center py-2 text-xs text-teal-800"
                >
                  <Send className="h-3.5 w-3.5 text-teal-700" />
                  Send UPI Link (WhatsApp / SMS)
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <SharePaymentModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}
