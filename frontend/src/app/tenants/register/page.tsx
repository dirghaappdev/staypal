"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BedDouble,
  CheckCircle2,
  FileUp,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import { api } from "@/lib/api";
import { MaharashtraCitySelect } from "@/components/MaharashtraCitySelect";
import { DOC_TYPE_LABELS, formatDate, formatINR, getFlatTypeDisplay, getTodayISO } from "@/lib/format";
import type {
  DocType,
  GenderType,
  PaymentMethod,
  PoliceVerificationStatus,
  Room,
} from "@/types";

interface QueuedDoc {
  id: string;
  doc_type: DocType;
  doc_number: string;
  file: File;
}

function RegisterTenantContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [rooms, setRooms] = useState<Room[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [gender, setGender] = useState<GenderType>("male");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [occupation, setOccupation] = useState("Working Professional");
  const [companyOrCollege, setCompanyOrCollege] = useState("");

  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [city, setCity] = useState("");
  const [permanentAddress, setPermanentAddress] = useState("");

  const [selectedFloor, setSelectedFloor] = useState<string>("");
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [selectedBedId, setSelectedBedId] = useState<number | null>(null);

  const [moveInDate, setMoveInDate] = useState(getTodayISO());
  const [monthlyRent, setMonthlyRent] = useState("");
  const [securityDeposit, setSecurityDeposit] = useState("");
  const [depositPaid, setDepositPaid] = useState(true);
  const [collectInitialRent, setCollectInitialRent] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("upi");
  const [policeStatus, setPoliceStatus] = useState<PoliceVerificationStatus>("pending");
  const [policeStation, setPoliceStation] = useState("");
  const [policeRefNumber, setPoliceRefNumber] = useState("");
  const [notes, setNotes] = useState("");

  const [docType, setDocType] = useState<DocType>("aadhaar");
  const [docNumber, setDocNumber] = useState("");
  const [queuedDocs, setQueuedDocs] = useState<QueuedDoc[]>([]);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await api.listRooms();
        setRooms(data);

        const paramRoomId = Number(searchParams.get("roomId"));
        const paramBedId = Number(searchParams.get("bedId"));

        const matchedRoom =
          data.find((r) => r.id === paramRoomId) ||
          data.find((r) => r.available_beds > 0) ||
          null;

        if (matchedRoom) {
          setSelectedFloor(matchedRoom.floor);
          setSelectedRoomId(matchedRoom.id);
          setSecurityDeposit(String(matchedRoom.security_deposit));

          const matchedBed =
            matchedRoom.beds.find((b) => b.id === paramBedId && b.status === "available") ||
            matchedRoom.beds.find((b) => b.status === "available") ||
            null;
          setSelectedBedId(matchedBed ? matchedBed.id : null);
          setMonthlyRent(
            String(matchedBed ? matchedBed.monthly_rent : matchedRoom.monthly_rent)
          );
        } else if (data.length > 0) {
          setSelectedFloor(data[0].floor);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load rooms.");
      } finally {
        setLoadingRooms(false);
      }
    };
    load();
  }, [searchParams]);

  const floors = useMemo(() => {
    const map = new Map<string, { floor: string; availableBeds: number; roomCount: number }>();
    for (const room of rooms) {
      const entry = map.get(room.floor) || {
        floor: room.floor,
        availableBeds: 0,
        roomCount: 0,
      };
      entry.availableBeds += room.available_beds;
      entry.roomCount += 1;
      map.set(room.floor, entry);
    }
    return Array.from(map.values());
  }, [rooms]);

  const roomsOnFloor = useMemo(
    () => rooms.filter((r) => r.floor === selectedFloor),
    [rooms, selectedFloor]
  );

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  const handleSelectRoom = (room: Room) => {
    setSelectedFloor(room.floor);
    setSelectedRoomId(room.id);
    setSecurityDeposit(String(room.security_deposit));
    const firstAvailable = room.beds.find((b) => b.status === "available");
    setSelectedBedId(firstAvailable ? firstAvailable.id : null);
    setMonthlyRent(String(firstAvailable ? firstAvailable.monthly_rent : room.monthly_rent));
  };

  const handleSelectFloor = (floor: string) => {
    setSelectedFloor(floor);
    const floorRooms = rooms.filter((r) => r.floor === floor);
    const nextRoom = floorRooms.find((r) => r.available_beds > 0) || floorRooms[0] || null;
    if (nextRoom) {
      setSelectedRoomId(nextRoom.id);
      setSecurityDeposit(String(nextRoom.security_deposit));
      const firstAvailable = nextRoom.beds.find((b) => b.status === "available");
      setSelectedBedId(firstAvailable ? firstAvailable.id : null);
      setMonthlyRent(
        String(firstAvailable ? firstAvailable.monthly_rent : nextRoom.monthly_rent)
      );
    } else {
      setSelectedRoomId(null);
      setSelectedBedId(null);
    }
  };

  const handleAddDocToQueue = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQueuedDocs((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        doc_type: docType,
        doc_number: docNumber,
        file,
      },
    ]);
    setDocNumber("");
    e.target.value = "";
  };

  const handleRemoveQueuedDoc = (id: string) => {
    setQueuedDocs((prev) => prev.filter((d) => d.id !== id));
  };

  const selectedBed = useMemo(
    () => selectedRoom?.beds.find((b) => b.id === selectedBedId) || null,
    [selectedRoom, selectedBedId]
  );

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoomId || !selectedBedId) {
      setError("Please select an available room and bed before registering.");
      return;
    }
    setError(null);
    setConfirmStep(true);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleConfirmRegister = async () => {
    if (!selectedRoomId || !selectedBedId) {
      setError("Please select an available room and bed before registering.");
      setConfirmStep(false);
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const tenant = await api.registerTenant({
        full_name: fullName,
        phone,
        email: email || undefined,
        gender,
        date_of_birth: dateOfBirth || undefined,
        occupation: occupation || undefined,
        company_or_college: companyOrCollege || undefined,
        emergency_contact_name: emergencyName || undefined,
        emergency_contact_phone: emergencyPhone || undefined,
        city: city.trim() || undefined,
        permanent_address: permanentAddress || undefined,
        room_id: selectedRoomId,
        bed_id: selectedBedId,
        move_in_date: moveInDate,
        monthly_rent: monthlyRent ? Number(monthlyRent) : undefined,
        security_deposit: securityDeposit ? Number(securityDeposit) : undefined,
        deposit_paid: depositPaid,
        collect_initial_rent: collectInitialRent,
        payment_method: paymentMethod,
        police_verification_status: policeStatus,
        police_station: policeStation.trim() || undefined,
        police_verification_number: policeRefNumber.trim() || undefined,
        police_submitted_at:
          policeStatus === "submitted" || policeStatus === "verified"
            ? getTodayISO()
            : undefined,
        police_verified_at: policeStatus === "verified" ? getTodayISO() : undefined,
        notes: notes || undefined,
      });

      for (const doc of queuedDocs) {
        await api.uploadDocument(tenant.id, {
          doc_type: doc.doc_type,
          doc_number: doc.doc_number || undefined,
          file: doc.file,
        });
      }

      router.push(`/tenants/detail?id=${tenant.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register tenant.");
      setSubmitting(false);
    }
  };

  const hasAvailableBeds = rooms.some((r) => r.available_beds > 0);
  const rentAmount = Number(monthlyRent || 0);
  const depositAmount = Number(securityDeposit || 0);
  const collectedToday =
    (depositPaid ? depositAmount : 0) + (collectInitialRent ? rentAmount : 0);

  if (confirmStep && selectedRoom && selectedBed) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Step 2 of 2 • Confirmation
            </span>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Confirm Tenant Registration
            </h1>
            <p className="text-xs text-slate-500">
              Review all room, resident, and rent details before completing registration.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        {/* Room & Bed Summary */}
        <section className="app-card border-teal-200 bg-teal-50/40 p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-teal-800">
            Room &amp; Bed Allocation
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div>
              <p className="text-slate-500">Floor</p>
              <p className="font-bold text-slate-900">{selectedRoom.floor}</p>
            </div>
            <div>
              <p className="text-slate-500">Room</p>
              <p className="font-bold text-slate-900">Room {selectedRoom.room_number}</p>
            </div>
            <div>
              <p className="text-slate-500">Bed</p>
              <p className="font-bold text-teal-800">{selectedBed.bed_label}</p>
            </div>
            <div>
              <p className="text-slate-500">Move-in Date</p>
              <p className="font-bold text-slate-900">{formatDate(moveInDate)}</p>
            </div>
          </div>
        </section>

        {/* Resident Details Summary */}
        <section className="app-card p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Resident Information
          </p>
          <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
            <div>
              <p className="text-slate-500">Full Name</p>
              <p className="text-sm font-bold text-slate-900">{fullName}</p>
            </div>
            <div>
              <p className="text-slate-500">Mobile Number</p>
              <p className="font-mono font-bold text-slate-900">{phone}</p>
            </div>
            {email && (
              <div>
                <p className="text-slate-500">Email</p>
                <p className="font-semibold text-slate-800">{email}</p>
              </div>
            )}
            <div>
              <p className="text-slate-500">Gender &amp; Occupation</p>
              <p className="font-semibold capitalize text-slate-800">
                {gender} • {occupation}
                {companyOrCollege ? ` (${companyOrCollege})` : ""}
              </p>
            </div>
            {(emergencyName || emergencyPhone) && (
              <div>
                <p className="text-slate-500">Emergency Contact</p>
                <p className="font-semibold text-slate-800">
                  {emergencyName || "—"} {emergencyPhone ? `(${emergencyPhone})` : ""}
                </p>
              </div>
            )}
            {city.trim() && (
              <div>
                <p className="text-slate-500">City (Maharashtra)</p>
                <p className="font-semibold text-slate-800">{city.trim()}</p>
              </div>
            )}
            {permanentAddress && (
              <div className="sm:col-span-2">
                <p className="text-slate-500">Permanent Address</p>
                <p className="font-medium text-slate-800">{permanentAddress}</p>
              </div>
            )}
          </div>
        </section>

        {/* Financial Terms Summary */}
        <section className="app-card p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Rent &amp; Deposit Summary
          </p>
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
              <span className="text-slate-600">Monthly Rent</span>
              <span className="font-mono font-bold text-slate-900">
                {formatINR(rentAmount)}{" "}
                <span
                  className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    collectInitialRent
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {collectInitialRent ? "Collected" : "Pending"}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
              <span className="text-slate-600">Security Deposit</span>
              <span className="font-mono font-bold text-slate-900">
                {formatINR(depositAmount)}{" "}
                <span
                  className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    depositPaid
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {depositPaid ? "Paid" : "Pending"}
                </span>
              </span>
            </div>
            {(depositPaid || collectInitialRent) && (
              <div className="flex items-center justify-between rounded-xl bg-teal-50 px-3.5 py-2.5">
                <span className="font-semibold text-teal-900">
                  Total Collected Today ({paymentMethod.replace("_", " ").toUpperCase()})
                </span>
                <span className="font-mono text-sm font-bold text-teal-900">
                  {formatINR(collectedToday)}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* KYC & Notes */}
        {(queuedDocs.length > 0 || notes.trim()) && (
          <section className="app-card p-4 sm:p-5 text-xs">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              KYC Documents &amp; Notes
            </p>
            {queuedDocs.length > 0 && (
              <ul className="mt-2 space-y-1">
                {queuedDocs.map((doc) => (
                  <li key={doc.id} className="font-semibold text-slate-800">
                    • {DOC_TYPE_LABELS[doc.doc_type]}: {doc.file.name}
                    {doc.doc_number ? ` (${doc.doc_number})` : ""}
                  </li>
                ))}
              </ul>
            )}
            {notes.trim() && <p className="mt-2 text-slate-600">Notes: {notes}</p>}
          </section>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setConfirmStep(false)}
            className="btn-secondary flex-1 py-3.5"
          >
            <ArrowLeft className="h-4 w-4" />
            Edit Details
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirmRegister}
            className="btn-primary flex-[2] py-3.5 text-base shadow-md"
          >
            <CheckCircle2 className="h-5 w-5" />
            {submitting ? "Registering Resident..." : "Confirm & Register Resident"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          Register New Resident
        </h1>
        <p className="text-xs text-slate-500">
          Assign a bed, record deposit & rent, and attach KYC ID proof.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {!loadingRooms && !hasAvailableBeds && (
        <div className="app-card border-amber-200 bg-amber-50 p-5">
          <p className="text-sm font-bold text-amber-900">No free beds available</p>
          <p className="mt-1 text-xs text-amber-800">
            Add a room first or check out an existing tenant to free a bed.
          </p>
          <Link href="/rooms" className="btn-primary mt-3">
            <BedDouble className="h-4 w-4" />
            Open Rooms
          </Link>
        </div>
      )}

      <form onSubmit={handleReviewSubmit} className="space-y-4">
        {/* 1. Floor, Room & Bed Allocation */}
        <section className="app-card p-4 sm:p-5">
          <h2 className="text-sm font-bold text-slate-900">1. Select Floor, Room & Bed *</h2>
          {loadingRooms ? (
            <div className="mt-3 h-24 animate-pulse rounded-2xl bg-slate-100" />
          ) : (
            <div className="mt-3 space-y-4">
              {/* Floor Selector */}
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600">Select Floor:</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {floors.map((f) => {
                    const active = f.floor === selectedFloor;
                    const disabled = f.availableBeds === 0;
                    return (
                      <button
                        key={f.floor}
                        type="button"
                        onClick={() => handleSelectFloor(f.floor)}
                        className={`rounded-2xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                          active
                            ? "border-teal-700 bg-teal-700 text-white shadow-sm"
                            : disabled
                            ? "border-slate-200 bg-slate-100 text-slate-400"
                            : "border-slate-200 bg-slate-50 text-slate-800 hover:bg-white"
                        }`}
                      >
                        <p className="text-xs font-bold">{f.floor}</p>
                        <p
                          className={`mt-0.5 text-[11px] ${
                            active ? "text-teal-100" : "text-slate-500"
                          }`}
                        >
                          {f.roomCount} rooms • {f.availableBeds} free
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rooms on Selected Floor */}
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600">
                  Select Room on {selectedFloor || "Floor"}:
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {roomsOnFloor.map((room) => {
                    const isSelected = room.id === selectedRoomId;
                    const disabled = room.available_beds === 0;
                    return (
                      <button
                        key={room.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelectRoom(room)}
                        className={`rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
                          isSelected
                            ? "border-teal-700 bg-teal-50/70 ring-2 ring-teal-700/20"
                            : disabled
                            ? "cursor-not-allowed border-slate-200 bg-slate-100 opacity-50"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-sm font-bold text-slate-900">
                            Flat {room.room_number}
                          </span>
                          <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                            {getFlatTypeDisplay(room.flat_type, room.flat_type_label)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          <span className="font-semibold text-emerald-700">
                            {room.available_beds}/{room.total_beds} free
                          </span>
                          {" • "}
                          <span className="font-mono font-semibold text-slate-700">
                            from {formatINR(room.monthly_rent)}
                          </span>
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Beds in Selected Room */}
              {selectedRoom && (
                <div className="rounded-2xl bg-slate-50 p-3.5">
                  <p className="text-xs font-semibold text-slate-600">
                    Pick Bed in Room {selectedRoom.room_number} ({selectedRoom.floor}):
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {selectedRoom.beds.map((bed) => {
                      const available = bed.status === "available";
                      const chosen = bed.id === selectedBedId;
                      return (
                        <button
                          key={bed.id}
                          type="button"
                          disabled={!available}
                          onClick={() => {
                            setSelectedBedId(bed.id);
                            setMonthlyRent(String(bed.monthly_rent));
                          }}
                          className={`inline-flex min-h-[42px] items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-95 ${
                            chosen
                              ? "border-teal-700 bg-teal-700 text-white shadow-sm"
                              : available
                              ? "border-emerald-300 bg-white text-emerald-800"
                              : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            {chosen && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                            {bed.bed_code && (
                              <span
                                className={`rounded px-1 py-0.5 font-mono text-[10px] font-bold ${
                                  chosen
                                    ? "bg-white/20 text-white"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {bed.bed_code}
                              </span>
                            )}
                            <span className="truncate">{bed.bed_label}</span>
                          </span>
                          <span
                            className={`font-mono text-[10px] font-bold ${
                              chosen
                                ? "text-teal-100"
                                : available
                                ? "text-emerald-700"
                                : "text-slate-400"
                            }`}
                          >
                            {available ? formatINR(bed.monthly_rent) : bed.status}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 2. Resident Details */}
        <section className="app-card p-4 sm:p-5">
          <h2 className="text-sm font-bold text-slate-900">2. Resident Details</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Full Name *
              </label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Mobile Number *
              </label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tenant@example.com"
                className="input-field"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Gender *
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as GenderType)}
                  className="input-field"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">DOB</label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Occupation
              </label>
              <select
                value={occupation}
                onChange={(e) => setOccupation(e.target.value)}
                className="input-field"
              >
                <option value="Working Professional">Working Professional</option>
                <option value="Student">Student</option>
                <option value="Freelancer">Freelancer</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Company / College
              </label>
              <input
                value={companyOrCollege}
                onChange={(e) => setCompanyOrCollege(e.target.value)}
                placeholder="e.g. Infosys / RV College"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Emergency Contact Name
              </label>
              <input
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                placeholder="Parent / guardian"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Emergency Phone
              </label>
              <input
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                placeholder="+91 98..."
                className="input-field"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                City (Maharashtra Tier 1 / 2 / 3)
              </label>
              <MaharashtraCitySelect value={city} onChange={setCity} />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Permanent Address
              </label>
              <textarea
                rows={2}
                value={permanentAddress}
                onChange={(e) => setPermanentAddress(e.target.value)}
                placeholder="Full home address as per ID proof"
                className="input-field"
              />
            </div>
          </div>
        </section>

        {/* 3. Rent, Deposit & Payment */}
        <section className="app-card p-4 sm:p-5">
          <h2 className="text-sm font-bold text-slate-900">3. Rent & Deposit Terms</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Move-in Date *
              </label>
              <input
                type="date"
                required
                value={moveInDate}
                onChange={(e) => setMoveInDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Monthly Rent (₹) *
              </label>
              <input
                type="number"
                required
                min={500}
                value={monthlyRent}
                onChange={(e) => setMonthlyRent(e.target.value)}
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Security Deposit (₹)
              </label>
              <input
                type="number"
                min={0}
                value={securityDeposit}
                onChange={(e) => setSecurityDeposit(e.target.value)}
                className="input-field font-mono"
              />
            </div>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <label className="flex min-h-[44px] items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800">
              <span>Security deposit received</span>
              <input
                type="checkbox"
                checked={depositPaid}
                onChange={(e) => setDepositPaid(e.target.checked)}
                className="h-5 w-5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
            </label>
            <label className="flex min-h-[44px] items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800">
              <span>First month rent collected</span>
              <input
                type="checkbox"
                checked={collectInitialRent}
                onChange={(e) => setCollectInitialRent(e.target.checked)}
                className="h-5 w-5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
            </label>
          </div>

          {(depositPaid || collectInitialRent) && (
            <div className="mt-3">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Payment Mode
              </label>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    ["upi", "UPI"],
                    ["bank_transfer", "Bank"],
                    ["cash", "Cash"],
                    ["card", "Card"],
                  ] as [PaymentMethod, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setPaymentMethod(val)}
                    className={`rounded-xl border py-2 text-xs font-bold transition active:scale-95 ${
                      paymentMethod === val
                        ? "border-teal-700 bg-teal-700 text-white"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 4. KYC Upload */}
        <section className="app-card p-4 sm:p-5">
          <h2 className="text-sm font-bold text-slate-900">
            4. Attach KYC / ID Proofs (Optional)
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as DocType)}
              className="input-field"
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
              className="input-field"
            />
            <label className="btn-secondary cursor-pointer">
              <FileUp className="h-4 w-4 text-teal-700" />
              Attach Photo / PDF
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                onChange={handleAddDocToQueue}
                className="hidden"
              />
            </label>
          </div>

          {queuedDocs.length > 0 && (
            <div className="mt-3 space-y-2">
              {queuedDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <span className="truncate font-semibold text-slate-800">
                    {DOC_TYPE_LABELS[doc.doc_type]} • {doc.file.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveQueuedDoc(doc.id)}
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Police Verification Status</span>
              <span className="text-[10px] font-medium text-slate-500">
                Upload NOC / Receipt below
              </span>
            </div>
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
                  onClick={() => setPoliceStatus(val)}
                  className={`rounded-xl border py-2 text-xs font-bold transition active:scale-95 ${
                    policeStatus === val
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                value={policeStation}
                onChange={(e) => setPoliceStation(e.target.value)}
                placeholder="Police station (e.g. Hinjawadi PS)"
                className="input-field bg-white text-xs"
              />
              <input
                value={policeRefNumber}
                onChange={(e) => setPoliceRefNumber(e.target.value)}
                placeholder="PCC / Ack reference no. (optional)"
                className="input-field bg-white font-mono text-xs"
              />
            </div>
          </div>

          <div className="mt-3">
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes (food preference, vehicle number...)"
              className="input-field"
            />
          </div>
        </section>

        <button
          type="submit"
          disabled={submitting || !selectedRoomId || !selectedBedId}
          className="btn-primary w-full py-3.5 text-base shadow-md"
        >
          <UserPlus className="h-5 w-5" />
          Review &amp; Confirm Registration
        </button>
      </form>
    </div>
  );
}

export default function RegisterTenantPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-200" />}>
      <RegisterTenantContent />
    </Suspense>
  );
}
