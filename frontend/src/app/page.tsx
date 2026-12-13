"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BedDouble,
  Building2,
  ChevronRight,
  Database,
  IndianRupee,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/format";
import type { DashboardSummary, Room } from "@/types";

export default function DashboardPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [dashData, roomData] = await Promise.all([
        api.getDashboard(),
        api.listRooms(),
      ]);
      if (dashData.total_rooms === 0) {
        router.replace("/configure?setup=1");
        return;
      }
      setSummary(dashData);
      setRooms(roomData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect to backend API.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSeedDemo = async () => {
    try {
      setSeeding(true);
      await api.seedDemoData();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load demo data.");
    } finally {
      setSeeding(false);
    }
  };

  const floorStats = useMemo(() => {
    const map = new Map<
      string,
      { floor: string; rooms: number; totalBeds: number; occupiedBeds: number; availableBeds: number }
    >();
    for (const r of rooms) {
      const entry = map.get(r.floor) || {
        floor: r.floor,
        rooms: 0,
        totalBeds: 0,
        occupiedBeds: 0,
        availableBeds: 0,
      };
      entry.rooms += 1;
      entry.totalBeds += r.total_beds;
      entry.occupiedBeds += r.occupied_beds;
      entry.availableBeds += r.available_beds;
      map.set(r.floor, entry);
    }
    return Array.from(map.values());
  }, [rooms]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-3xl bg-slate-200" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-bold">Connection Issue</p>
            <p className="mt-0.5 text-xs text-rose-700">{error}</p>
          </div>
        </div>
      )}

      {summary && (
        <>
          {/* Hero Occupancy & Collection Card */}
          <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 p-5 text-white shadow-md sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold tracking-wide text-teal-50">
                  {summary.current_month} Overview
                </span>
                <h1 className="mt-2.5 text-2xl font-bold tracking-tight sm:text-3xl">
                  {summary.occupancy_rate}% Occupied
                </h1>
                <p className="mt-1 text-xs text-teal-100/90 sm:text-sm">
                  {summary.occupied_beds} of {summary.total_beds} beds filled across{" "}
                  {summary.total_rooms} rooms
                </p>
              </div>
              <div className="rounded-2xl bg-white/10 px-3.5 py-2.5 text-right backdrop-blur-sm">
                <p className="text-[11px] font-medium text-teal-100">Free Beds</p>
                <p className="font-mono text-2xl font-bold text-white">
                  {summary.available_beds}
                </p>
              </div>
            </div>

            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-emerald-300 transition-all duration-500"
                style={{ width: `${Math.min(100, summary.occupancy_rate)}%` }}
              />
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4">
              <div>
                <p className="text-[11px] font-medium text-teal-100/80">Collected This Month</p>
                <p className="mt-0.5 font-mono text-lg font-bold text-white sm:text-xl">
                  {formatINR(summary.collected_this_month)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-teal-100/80">Pending Dues</p>
                <p className="mt-0.5 font-mono text-lg font-bold text-amber-300 sm:text-xl">
                  {formatINR(summary.pending_dues_total)}
                </p>
              </div>
            </div>
          </section>

          {/* Key Manager Stats */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Link
              href="/tenants"
              className="app-card p-3.5 transition hover:border-teal-300 active:scale-[0.98]"
            >
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-[11px] font-semibold uppercase">Residents</span>
                <Users className="h-4 w-4 text-teal-700" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900">
                {summary.active_tenants}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {summary.notice_period_tenants} on notice
              </p>
            </Link>

            <Link
              href="/rooms"
              className="app-card p-3.5 transition hover:border-teal-300 active:scale-[0.98]"
            >
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-[11px] font-semibold uppercase">Bed Capacity</span>
                <BedDouble className="h-4 w-4 text-indigo-700" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900">
                {summary.available_beds}
                <span className="text-sm font-normal text-slate-400">/{summary.total_beds}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Free • {summary.maintenance_beds} maint.
              </p>
            </Link>

            <Link
              href="/payments"
              className="app-card p-3.5 transition hover:border-teal-300 active:scale-[0.98]"
            >
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-[11px] font-semibold uppercase">Pending Bills</span>
                <IndianRupee className="h-4 w-4 text-amber-700" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-rose-700">
                {summary.pending_dues_count}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                {formatINR(summary.pending_dues_total)} due
              </p>
            </Link>

            <Link
              href="/tenants"
              className="app-card p-3.5 transition hover:border-teal-300 active:scale-[0.98]"
            >
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-[11px] font-semibold uppercase">KYC Pending</span>
                <ShieldAlert className="h-4 w-4 text-rose-700" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900">
                {summary.kyc_pending_tenants}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Unverified IDs</p>
            </Link>
          </section>

          {/* Empty State Onboarding */}
          {summary.total_rooms === 0 && (
            <section className="app-card border-dashed border-slate-300 p-7 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <BedDouble className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-base font-bold text-slate-900">
                Start Managing Your PG
              </h2>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                Add your first room & sharing beds, or load sample PG data to test tenant
                registration right away.
              </p>
              <div className="mt-4 flex flex-col justify-center gap-2.5 sm:flex-row">
                <Link href="/configure" className="btn-primary">
                  <SlidersHorizontal className="h-4 w-4" />
                  Configure PG Floors &amp; Flats
                </Link>
                <Link href="/rooms" className="btn-secondary">
                  <Plus className="h-4 w-4" />
                  Add Room
                </Link>
                <button
                  type="button"
                  onClick={handleSeedDemo}
                  disabled={seeding}
                  className="btn-secondary"
                >
                  <Database className="h-4 w-4 text-teal-700" />
                  {seeding ? "Loading..." : "Load Demo Data"}
                </button>
              </div>
            </section>
          )}

          {/* Floor-Wise Occupancy Snapshot */}
          {floorStats.length > 0 && (
            <section className="app-card p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Building2 className="h-4 w-4 text-teal-700" />
                  Floor Occupancy
                </h2>
                <Link
                  href="/rooms"
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-teal-700"
                >
                  View Rooms <ChevronRight className="h-4 w-4" />
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {floorStats.map((fl) => {
                  const pct =
                    fl.totalBeds > 0 ? Math.round((fl.occupiedBeds / fl.totalBeds) * 100) : 0;
                  return (
                    <div
                      key={fl.floor}
                      className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">{fl.floor}</span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {fl.rooms} rooms
                        </span>
                      </div>
                      <p className="mt-1.5 font-mono text-sm font-bold text-slate-900">
                        {fl.occupiedBeds}/{fl.totalBeds}{" "}
                        <span className="font-sans text-[11px] font-normal text-slate-500">
                          occupied
                        </span>
                      </p>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-teal-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                        {fl.availableBeds} beds free
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Manager Action Bar & Alerts */}
          <section className="grid gap-3 sm:grid-cols-2">
            <Link
              href="/tenants/register"
              className="btn-primary justify-between px-4 py-3.5"
            >
              <span className="flex items-center gap-2">
                <UserPlus className="h-4 w-4" />
                Register New Resident
              </span>
              <ChevronRight className="h-4 w-4 opacity-80" />
            </Link>
            <Link
              href="/payments"
              className="btn-secondary justify-between px-4 py-3.5"
            >
              <span className="flex items-center gap-2">
                <IndianRupee className="h-4 w-4 text-teal-700" />
                Floor-Wise Rent Ledger
              </span>
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </Link>
          </section>
        </>
      )}
    </div>
  );
}
