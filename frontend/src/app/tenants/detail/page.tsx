"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileUp,
  LogOut,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { SharePaymentModal, type SharePaymentTarget } from "@/components/SharePaymentModal";
import {
  DOC_TYPE_LABELS,
  formatDate,
  formatFileSize,
  formatINR,
  getTodayISO,
} from "@/lib/format";
import type {
  DocType,
  PaymentMethod,
  PoliceVerificationStatus,
  RentPayment,
  Room,
  Tenant,
  TenantDocument,
} from "@/types";
import {
  KycBadge,
  PaymentStatusBadge,
  PoliceVerificationBadge,
  TenantStatusBadge,
} from "@/components/StatusBadge";

function TenantDetailContent() {
  const searchParams = useSearchParams();
  const tenantId = Number(searchParams.get("id"));

  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [documents, setDocuments] = useState<TenantDocument[]>([]);
  const [payments, setPayments] = useState<RentPayment[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "kyc" | "payments">("overview");

  const [docType, setDocType] = useState<DocType>("aadhaar");
  const [docNumber, setDocNumber] = useState("");
  const [uploading, setUploading] = useState(false);

  const [showTransfer, setShowTransfer] = useState(false);
  const [targetFloor, setTargetFloor] = useState<string>("");
  const [targetRoomId, setTargetRoomId] = useState<number>(0);
  const [targetBedId, setTargetBedId] = useState<number>(0);
  const [updateRentDefault, setUpdateRentDefault] = useState(false);

  const [showCheckout, setShowCheckout] = useState(false);
  const [moveOutDate, setMoveOutDate] = useState(getTodayISO());
  const [checkoutNotes, setCheckoutNotes] = useState("");

  const [payingItem, setPayingItem] = useState<RentPayment | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("upi");
  const [payRef, setPayRef] = useState("");
  const [shareTarget, setShareTarget] = useState<SharePaymentTarget | null>(null);

  const [policeStatus, setPoliceStatus] = useState<PoliceVerificationStatus>("pending");
  const [policeStation, setPoliceStation] = useState("");
  const [policeNumber, setPoliceNumber] = useState("");
  const [policeSubmittedAt, setPoliceSubmittedAt] = useState("");
  const [policeVerifiedAt, setPoliceVerifiedAt] = useState("");
  const [policeNotes, setPoliceNotes] = useState("");
  const [savingPolice, setSavingPolice] = useState(false);
  const [policeSavedMsg, setPoliceSavedMsg] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const loadAll = useCallback(async () => {
    if (!tenantId || Number.isNaN(tenantId)) {
      setError("Invalid tenant ID.");
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const [tData, dData, pData, rData] = await Promise.all([
        api.getTenant(tenantId),
        api.listDocuments(tenantId),
        api.listPayments({ tenant_id: tenantId }),
        api.listRooms(),
      ]);
      setTenant(tData);
      setDocuments(dData);
      setPayments(pData);
      setRooms(rData);
      setPoliceStatus(tData.police_verification_status || "pending");
      setPoliceStation(tData.police_station || "");
      setPoliceNumber(tData.police_verification_number || "");
      setPoliceSubmittedAt(tData.police_submitted_at || "");
      setPoliceVerifiedAt(tData.police_verified_at || "");
      setPoliceNotes(tData.police_notes || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tenant profile.");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleKyc = async () => {
    if (!tenant) return;
    try {
      setError(null);
      await api.setKycStatus(tenant.id, !tenant.kyc_verified);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update KYC status.");
    }
  };

  const handleSavePoliceVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    try {
      setSavingPolice(true);
      setError(null);
      setPoliceSavedMsg(null);
      const today = getTodayISO();
      const nextSubmitted =
        policeSubmittedAt ||
        (policeStatus === "submitted" || policeStatus === "verified" ? today : "");
      const nextVerified =
        policeStatus === "verified" ? policeVerifiedAt || today : policeVerifiedAt || "";

      await api.updateTenant(tenant.id, {
        police_verification_status: policeStatus,
        police_station: policeStation.trim() || null,
        police_verification_number: policeNumber.trim() || null,
        police_submitted_at: nextSubmitted || null,
        police_verified_at: policeStatus === "verified" ? nextVerified || today : null,
        police_notes: policeNotes.trim() || null,
      });
      await loadAll();
      setPoliceSavedMsg("Police verification updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save police verification.");
    } finally {
      setSavingPolice(false);
    }
  };

  const handleCopyPoliceIntimation = async () => {
    if (!tenant) return;
    const lines = [
      `TENANT POLICE VERIFICATION SUMMARY`,
      `Name: ${tenant.full_name}`,
      `Mobile: ${tenant.phone}`,
      `Email: ${tenant.email || "—"}`,
      `Room / Bed: ${
        tenant.room_number && tenant.bed_label
          ? `Room ${tenant.room_number} • ${tenant.bed_code || tenant.bed_label}`
          : tenant.room_snapshot || "—"
      }`,
      `Move-in Date: ${tenant.move_in_date}`,
      `Occupation / Org: ${
        [tenant.occupation, tenant.company_or_college].filter(Boolean).join(" - ") || "—"
      }`,
      `Home City: ${tenant.city || "—"}`,
      `Permanent Address: ${tenant.permanent_address || "—"}`,
      `Emergency Contact: ${
        [tenant.emergency_contact_name, tenant.emergency_contact_phone]
          .filter(Boolean)
          .join(" / ") || "—"
      }`,
      `Police Station: ${policeStation || "—"}`,
      `Verification Status: ${policeStatus.toUpperCase()}${
        policeNumber ? ` (Ref: ${policeNumber})` : ""
      }`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      setError("Could not copy to clipboard.");
    }
  };

  const handleToggleNotice = async () => {
    if (!tenant || tenant.status === "checked_out") return;
    const nextStatus = tenant.status === "notice_period" ? "active" : "notice_period";
    try {
      setError(null);
      await api.updateTenant(tenant.id, { status: nextStatus });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status.");
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !tenant) return;
    try {
      setUploading(true);
      setError(null);
      await api.uploadDocument(tenant.id, {
        doc_type: docType,
        doc_number: docNumber || undefined,
        file,
      });
      setDocNumber("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Document upload failed.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleDeleteDoc = async (docId: number) => {
    if (!confirm("Delete this KYC document?")) return;
    try {
      await api.deleteDocument(docId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete document.");
    }
  };

  const handleOpenDoc = async (docId: number) => {
    try {
      setError(null);
      const url = await api.getDocumentSignedUrl(docId);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open KYC document.");
    }
  };

  const openTransferModal = () => {
    const availRoom = rooms.find((r) => r.available_beds > 0);
    if (availRoom) {
      setTargetFloor(availRoom.floor);
      setTargetRoomId(availRoom.id);
      const availBed = availRoom.beds.find((b) => b.status === "available");
      setTargetBedId(availBed ? availBed.id : 0);
    }
    setShowTransfer(true);
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !targetRoomId || !targetBedId) return;
    try {
      setError(null);
      await api.transferTenant(tenant.id, {
        new_room_id: targetRoomId,
        new_bed_id: targetBedId,
        update_rent_to_room_default: updateRentDefault,
      });
      setShowTransfer(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transfer failed.");
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    try {
      setError(null);
      await api.checkoutTenant(tenant.id, {
        move_out_date: moveOutDate,
        notes: checkoutNotes || undefined,
      });
      setShowCheckout(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed.");
    }
  };

  const openPayModal = (payment: RentPayment) => {
    setPayingItem(payment);
    setPayAmount(String(payment.amount_due));
    setPayMethod(payment.payment_method || "upi");
    setPayRef(payment.reference_number || "");
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingItem) return;
    try {
      setError(null);
      await api.updatePayment(payingItem.id, {
        amount_paid: Number(payAmount),
        payment_method: payMethod,
        reference_number: payRef || undefined,
      });
      setPayingItem(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update payment.");
    }
  };

  if (loading) {
    return <div className="h-64 animate-pulse rounded-3xl bg-slate-200" />;
  }

  if (!tenant) {
    return (
      <div className="app-card p-8 text-center">
        <p className="text-sm font-semibold text-rose-700">{error || "Tenant not found."}</p>
        <Link href="/tenants" className="btn-secondary mt-4">
          Back to Tenants
        </Link>
      </div>
    );
  }

  const selectedTransferRoom = rooms.find((r) => r.id === targetRoomId);

  return (
    <div className="space-y-4">
      <Link
        href="/tenants"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All Residents
      </Link>

      {/* Profile Hero App Card */}
      <section className="app-card p-4 sm:p-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-teal-800 text-lg font-bold text-white shadow-sm">
            {tenant.full_name
              .split(" ")
              .map((p) => p[0])
              .slice(0, 2)
              .join("")
              .toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold text-slate-900">{tenant.full_name}</h1>
            <p className="text-xs font-medium text-slate-500">
              {tenant.room_number && tenant.bed_label
                ? `Room ${tenant.room_number} • ${tenant.bed_label}`
                : tenant.room_snapshot || "Unassigned"}{" "}
              • {tenant.phone}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tenant.bed_code && (
                <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-teal-800 ring-1 ring-teal-200">
                  {tenant.bed_code}
                </span>
              )}
              {tenant.category_name && (
                <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                  {tenant.category_code ? `${tenant.category_code} • ` : ""}
                  {tenant.category_name}
                </span>
              )}
              <TenantStatusBadge status={tenant.status} />
              <KycBadge verified={tenant.kyc_verified} />
              <PoliceVerificationBadge status={tenant.police_verification_status} />
            </div>
          </div>
        </div>

        {/* Action Pill Strip */}
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={handleToggleKyc}
            className="btn-secondary shrink-0 px-3.5 py-2 text-xs"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
            {tenant.kyc_verified ? "Revoke KYC" : "Verify KYC"}
          </button>
          {tenant.status !== "checked_out" && (
            <>
              <button
                type="button"
                onClick={handleToggleNotice}
                className="btn-secondary shrink-0 px-3.5 py-2 text-xs"
              >
                {tenant.status === "notice_period" ? "Set Active" : "Notice Period"}
              </button>
              <button
                type="button"
                onClick={openTransferModal}
                className="btn-secondary shrink-0 px-3.5 py-2 text-xs"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                Transfer Bed
              </button>
              {tenant.pending_dues > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setShareTarget({
                      tenantId: tenant.id,
                      tenantName: tenant.full_name,
                      tenantPhone: tenant.phone,
                      roomLabel:
                        tenant.room_number && tenant.bed_label
                          ? `Room ${tenant.room_number} • ${tenant.bed_label}`
                          : tenant.room_snapshot,
                      amount: tenant.pending_dues,
                    })
                  }
                  className="btn-secondary shrink-0 px-3.5 py-2 text-xs text-teal-800"
                >
                  <Send className="h-3.5 w-3.5 text-teal-700" />
                  Request UPI
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCheckout(true)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 active:scale-95"
              >
                <LogOut className="h-3.5 w-3.5" />
                Check Out
              </button>
            </>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Segmented App Control */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-200/80 p-1">
        {[
          { id: "overview", label: "Overview" },
          { id: "kyc", label: `KYC (${documents.length})` },
          { id: "payments", label: `Rent (${payments.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as "overview" | "kyc" | "payments")}
            className={`rounded-xl py-2.5 text-xs font-bold transition ${
              activeTab === tab.id
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="app-card p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Monthly Rent</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {formatINR(tenant.monthly_rent)}
              </p>
            </div>
            <div className="app-card p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Deposit</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {formatINR(tenant.security_deposit)}
              </p>
              <p className="text-[10px] font-semibold text-teal-700">
                {tenant.deposit_paid ? "Paid" : "Pending"}
              </p>
            </div>
            <div className="app-card p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Due Now</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-rose-700">
                {formatINR(tenant.pending_dues)}
              </p>
            </div>
          </div>

          <section className="app-card p-4 sm:p-5">
            <h2 className="text-sm font-bold text-slate-900">Resident Information</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[11px] font-medium text-slate-500">Email</dt>
                <dd className="text-xs font-semibold text-slate-800">{tenant.email || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-slate-500">Occupation</dt>
                <dd className="text-xs font-semibold text-slate-800">
                  {[tenant.occupation, tenant.company_or_college].filter(Boolean).join(" • ") ||
                    "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-slate-500">Emergency Contact</dt>
                <dd className="text-xs font-semibold text-slate-800">
                  {[tenant.emergency_contact_name, tenant.emergency_contact_phone]
                    .filter(Boolean)
                    .join(" • ") || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-slate-500">Stay Dates</dt>
                <dd className="text-xs font-semibold text-slate-800">
                  In {formatDate(tenant.move_in_date)}
                  {tenant.move_out_date ? ` • Out ${formatDate(tenant.move_out_date)}` : ""}
                </dd>
              </div>
              {tenant.city && (
                <div>
                  <dt className="text-[11px] font-medium text-slate-500">Home City</dt>
                  <dd className="text-xs font-semibold text-slate-800">{tenant.city}</dd>
                </div>
              )}
              <div className="sm:col-span-2">
                <dt className="text-[11px] font-medium text-slate-500">Permanent Address</dt>
                <dd className="text-xs text-slate-800">{tenant.permanent_address || "—"}</dd>
              </div>
              {tenant.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-medium text-slate-500">Notes</dt>
                  <dd className="whitespace-pre-line text-xs text-slate-800">{tenant.notes}</dd>
                </div>
              )}
            </dl>
          </section>

          {/* Police Verification Card */}
          <section className="app-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {policeStatus === "verified" ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                )}
                <h2 className="text-sm font-bold text-slate-900">Police Verification</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPoliceIntimation}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 active:scale-95"
                >
                  {copiedSummary ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Intimation
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDocType("police_verification");
                    setActiveTab("kyc");
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 active:scale-95"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Upload NOC
                </button>
              </div>
            </div>

            {policeSavedMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {policeSavedMsg}
              </div>
            )}

            <form onSubmit={handleSavePoliceVerification} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["pending", "Pending"],
                    ["submitted", "Submitted"],
                    ["verified", "Verified"],
                  ] as [PoliceVerificationStatus, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setPoliceStatus(val);
                      setPoliceSavedMsg(null);
                      if (val === "submitted" && !policeSubmittedAt) {
                        setPoliceSubmittedAt(getTodayISO());
                      }
                      if (val === "verified") {
                        if (!policeSubmittedAt) setPoliceSubmittedAt(getTodayISO());
                        if (!policeVerifiedAt) setPoliceVerifiedAt(getTodayISO());
                      }
                    }}
                    className={`rounded-xl border py-2 text-xs font-bold transition active:scale-95 ${
                      policeStatus === val
                        ? val === "verified"
                          ? "border-emerald-700 bg-emerald-700 text-white"
                          : val === "submitted"
                          ? "border-indigo-700 bg-indigo-700 text-white"
                          : "border-rose-700 bg-rose-700 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Police Station / Jurisdiction
                  </label>
                  <input
                    value={policeStation}
                    onChange={(e) => setPoliceStation(e.target.value)}
                    placeholder="e.g. Hinjawadi Police Station"
                    className="input-field min-h-[38px] text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    PCC / Ack Reference No.
                  </label>
                  <input
                    value={policeNumber}
                    onChange={(e) => setPoliceNumber(e.target.value)}
                    placeholder="e.g. MH-PCC-2026-1042"
                    className="input-field min-h-[38px] font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Submitted Date
                  </label>
                  <input
                    type="date"
                    value={policeSubmittedAt}
                    onChange={(e) => setPoliceSubmittedAt(e.target.value)}
                    className="input-field min-h-[38px] text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Verified / Clearance Date
                  </label>
                  <input
                    type="date"
                    value={policeVerifiedAt}
                    onChange={(e) => setPoliceVerifiedAt(e.target.value)}
                    className="input-field min-h-[38px] text-xs"
                  />
                </div>
              </div>

              <div>
                <input
                  value={policeNotes}
                  onChange={(e) => setPoliceNotes(e.target.value)}
                  placeholder="Officer remarks / portal tracking note (optional)"
                  className="input-field min-h-[38px] text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={savingPolice}
                className="btn-primary w-full py-2.5 text-xs"
              >
                {savingPolice ? "Saving..." : "Save Police Verification"}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Tab 2: KYC Vault */}
      {activeTab === "kyc" && (
        <section className="app-card p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">KYC Documents Vault</h2>
              <p className="text-[11px] text-slate-500">JPG, PNG, WEBP, PDF up to 10 MB</p>
            </div>
            {tenant.kyc_verified && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700">
                <CheckCircle2 className="h-4 w-4" /> Verified
              </span>
            )}
          </div>

          <div className="mt-3 grid gap-2.5 rounded-2xl bg-slate-50 p-3.5 sm:grid-cols-3">
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as DocType)}
              className="input-field bg-white"
            >
              {Object.entries(DOC_TYPE_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
            <input
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              placeholder="ID Number (optional)"
              className="input-field bg-white"
            />
            <label className="btn-primary cursor-pointer">
              <FileUp className="h-4 w-4" />
              {uploading ? "Uploading..." : "Upload File"}
              <input
                type="file"
                disabled={uploading}
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                onChange={handleUploadDoc}
                className="hidden"
              />
            </label>
          </div>

          {documents.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No KYC documents uploaded yet.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 p-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                      {DOC_TYPE_LABELS[doc.doc_type] || doc.doc_type}
                    </p>
                    {doc.doc_number && (
                      <p className="font-mono text-[11px] text-slate-600">{doc.doc_number}</p>
                    )}
                    <p className="truncate text-[11px] text-slate-500">
                      {doc.file_name} • {formatFileSize(doc.file_size)}
                    </p>
                  </div>
                  <div className="ml-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenDoc(doc.id)}
                      title="Open KYC document"
                      className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:text-teal-700"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDoc(doc.id)}
                      className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Payments */}
      {activeTab === "payments" && (
        <section className="app-card overflow-hidden">
          {payments.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No payment records.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {p.billing_month}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                        {p.payment_type}
                      </span>
                      <PaymentStatusBadge status={p.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Paid {formatINR(p.amount_paid)} of {formatINR(p.amount_due)}
                      {p.payment_date ? ` • ${formatDate(p.payment_date)}` : ""}
                    </p>
                  </div>
                  {p.status !== "paid" && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setShareTarget({
                            paymentId: p.id,
                            tenantId: tenant.id,
                            tenantName: tenant.full_name,
                            tenantPhone: tenant.phone,
                            roomLabel:
                              tenant.room_number && tenant.bed_label
                                ? `Room ${tenant.room_number} • ${tenant.bed_label}`
                                : tenant.room_snapshot,
                            billingMonth: p.billing_month,
                            paymentType: p.payment_type,
                            amount: Math.max(0, p.amount_due - p.amount_paid),
                          })
                        }
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-teal-800 active:scale-95"
                        title="Send UPI Link"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openPayModal(p)}
                        className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white active:scale-95"
                      >
                        Collect
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Transfer Bottom Sheet */}
      {showTransfer && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          onClick={() => setShowTransfer(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-lg font-bold text-slate-900">Transfer Bed</h2>
              <button
                type="button"
                onClick={() => setShowTransfer(false)}
                className="rounded-full p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleTransfer} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Target Floor
                </label>
                <select
                  value={targetFloor}
                  onChange={(e) => {
                    const fl = e.target.value;
                    setTargetFloor(fl);
                    const rm = rooms.find((r) => r.floor === fl && r.available_beds > 0);
                    setTargetRoomId(rm ? rm.id : 0);
                    const firstAvail = rm?.beds.find((b) => b.status === "available");
                    setTargetBedId(firstAvail ? firstAvail.id : 0);
                  }}
                  className="input-field"
                >
                  {Array.from(new Set(rooms.filter((r) => r.available_beds > 0).map((r) => r.floor))).map(
                    (fl) => (
                      <option key={fl} value={fl}>
                        {fl}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Target Room
                </label>
                <select
                  value={targetRoomId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setTargetRoomId(id);
                    const rm = rooms.find((r) => r.id === id);
                    const firstAvail = rm?.beds.find((b) => b.status === "available");
                    setTargetBedId(firstAvail ? firstAvail.id : 0);
                  }}
                  className="input-field"
                >
                  {rooms
                    .filter((r) => r.available_beds > 0 && (!targetFloor || r.floor === targetFloor))
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        Room {r.room_number} — {r.available_beds} free
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Target Bed
                </label>
                <select
                  value={targetBedId}
                  onChange={(e) => setTargetBedId(Number(e.target.value))}
                  className="input-field"
                >
                  {selectedTransferRoom?.beds
                    .filter((b) => b.status === "available")
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bed_code ? `[${b.bed_code}] ` : ""}
                        {b.bed_label}
                        {b.category_code ? ` (${b.category_code})` : ""} —{" "}
                        {formatINR(b.monthly_rent)}/mo
                      </option>
                    ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={updateRentDefault}
                  onChange={(e) => setUpdateRentDefault(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700"
                />
                Update monthly rent to new room default
              </label>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTransfer(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button type="submit" disabled={!targetBedId} className="btn-primary flex-1">
                  Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Checkout Bottom Sheet */}
      {showCheckout && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          onClick={() => setShowCheckout(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-lg font-bold text-slate-900">Check Out Resident</h2>
              <button
                type="button"
                onClick={() => setShowCheckout(false)}
                className="rounded-full p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCheckout} className="space-y-4">
              <p className="text-xs text-slate-600">
                Checking out <strong>{tenant.full_name}</strong> immediately frees their bed for
                new registrations.
              </p>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Move-out Date
                </label>
                <input
                  type="date"
                  required
                  value={moveOutDate}
                  onChange={(e) => setMoveOutDate(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Settlement Notes
                </label>
                <textarea
                  rows={2}
                  value={checkoutNotes}
                  onChange={(e) => setCheckoutNotes(e.target.value)}
                  placeholder="Deposit refunded, keys returned..."
                  className="input-field"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCheckout(false)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white active:scale-95"
                >
                  Check Out
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Collect Payment Bottom Sheet */}
      {payingItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          onClick={() => setPayingItem(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-lg font-bold text-slate-900">Record Payment</h2>
              <button
                type="button"
                onClick={() => setPayingItem(null)}
                className="rounded-full p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Amount Paid (₹) — Due {formatINR(payingItem.amount_due)}
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="input-field font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="input-field"
                >
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Reference #
                </label>
                <input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional UPI ref"
                  className="input-field"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingItem(null)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary flex-1">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <SharePaymentModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}

export default function TenantDetailPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-slate-200" />}>
      <TenantDetailContent />
    </Suspense>
  );
}
