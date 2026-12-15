import { requireAuthenticatedUser, supabase } from "@/lib/supabase";
import { getCurrentMonth, getTodayISO } from "@/lib/format";
import type {
  Bed,
  BedCategory,
  BedStatus,
  BedTenantSummary,
  DashboardSummary,
  DocType,
  FlatType,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  PgConfigFlatInput,
  PgConfigSummary,
  PgSettings,
  PoliceVerificationStatus,
  RentPayment,
  Room,
  SharingType,
  Tenant,
  TenantDocument,
} from "@/types";

const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_UPLOAD_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf"]);
function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlobUrl(dataUrl: string): string {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = header?.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : "application/octet-stream";
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mime });
  return URL.createObjectURL(blob);
}

const SHARING_BED_DEFAULTS: Record<SharingType, number> = {
  single: 1,
  double: 2,
  triple: 3,
  quad: 4,
  five: 5,
  custom: 6,
};

const COUNT_TO_SHARING: Record<number, SharingType> = {
  1: "single",
  2: "double",
  3: "triple",
  4: "quad",
  5: "five",
};

const DEFAULT_BED_LABELS = [
  "Hall Bed 1",
  "Hall Bed 2",
  "Bedroom Bed 1",
  "Bedroom Bed 2",
  "Midway Bed",
];

function bedLabelForIndex(idx: number): string {
  if (idx < DEFAULT_BED_LABELS.length) return DEFAULT_BED_LABELS[idx];
  return `Extra Bed ${idx + 1}`;
}

function sharingTypeForCount(count: number): SharingType {
  return COUNT_TO_SHARING[count] || "custom";
}

function computePaymentStatus(
  amountDue: number,
  amountPaid: number,
  dueDate?: string | null
): PaymentStatus {
  if (amountPaid >= amountDue) return "paid";
  if (amountPaid > 0) return "partial";
  if (dueDate && dueDate < getTodayISO()) return "overdue";
  return "pending";
}

function throwIfError(error: { message: string } | null, fallback: string): void {
  if (error) {
    throw new Error(error.message || fallback);
  }
}

interface RawRoom {
  id: number;
  room_number: string;
  floor: string;
  flat_type: FlatType;
  flat_type_label: string | null;
  sharing_type: SharingType;
  total_beds: number;
  monthly_rent: number | string;
  security_deposit: number | string;
  amenities: string[] | null;
  notes: string | null;
  created_at: string;
}

interface RawBedCategory {
  id: number;
  code: string;
  name: string;
  description: string | null;
  default_rent: number | string;
  color: string;
  created_at: string;
}

interface RawBed {
  id: number;
  room_id: number;
  bed_code: string | null;
  bed_label: string;
  category_id: number | null;
  monthly_rent: number | string | null;
  status: BedStatus;
}

interface RawTenant {
  id: number;
  full_name: string;
  phone: string;
  email: string | null;
  gender: "male" | "female" | "other";
  date_of_birth: string | null;
  occupation: string | null;
  company_or_college: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  city: string | null;
  permanent_address: string | null;
  room_id: number | null;
  bed_id: number | null;
  room_snapshot: string | null;
  move_in_date: string;
  move_out_date: string | null;
  monthly_rent: number | string;
  security_deposit: number | string;
  deposit_paid: boolean;
  status: "active" | "notice_period" | "checked_out";
  kyc_verified: boolean;
  police_verification_status?: PoliceVerificationStatus | null;
  police_station?: string | null;
  police_verification_number?: string | null;
  police_submitted_at?: string | null;
  police_verified_at?: string | null;
  police_notes?: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface RawPayment {
  id: number;
  tenant_id: number;
  billing_month: string;
  payment_type: PaymentType;
  amount_due: number | string;
  amount_paid: number | string;
  due_date: string | null;
  payment_date: string | null;
  payment_method: PaymentMethod | null;
  status: PaymentStatus;
  reference_number: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function hydrateRooms(
  rawRooms: RawRoom[],
  rawBeds: RawBed[],
  activeTenants: Array<{
    id: number;
    full_name: string;
    phone: string;
    status: string;
    room_id: number | null;
    bed_id: number | null;
  }>,
  categoryById: Map<number, RawBedCategory> = new Map()
): Room[] {
  const occupantByBed = new Map<number, BedTenantSummary>();
  for (const t of activeTenants) {
    if (t.bed_id !== null) {
      occupantByBed.set(t.bed_id, {
        id: t.id,
        full_name: t.full_name,
        phone: t.phone,
        status: t.status,
      });
    }
  }

  const bedsByRoom = new Map<number, RawBed[]>();
  for (const b of rawBeds) {
    const arr = bedsByRoom.get(b.room_id) || [];
    arr.push(b);
    bedsByRoom.set(b.room_id, arr);
  }

  return rawRooms.map((r) => {
    const roomRent = Number(r.monthly_rent);
    const roomBeds = (bedsByRoom.get(r.id) || [])
      .slice()
      .sort((a, b) => a.id - b.id)
      .map((b, idx): Bed => {
        const cat = b.category_id != null ? categoryById.get(b.category_id) : undefined;
        return {
          id: b.id,
          room_id: b.room_id,
          bed_code: b.bed_code || `${r.room_number}-B${idx + 1}`,
          bed_label: b.bed_label,
          category_id: b.category_id,
          category_code: cat?.code || null,
          category_name: cat?.name || null,
          monthly_rent: b.monthly_rent !== null ? Number(b.monthly_rent) : roomRent,
          status: b.status,
          occupant: occupantByBed.get(b.id) || null,
        };
      });

    return {
      id: r.id,
      room_number: r.room_number,
      floor: r.floor,
      flat_type: r.flat_type || "other",
      flat_type_label: r.flat_type_label,
      sharing_type: r.sharing_type,
      total_beds: r.total_beds,
      monthly_rent: roomRent,
      security_deposit: Number(r.security_deposit),
      amenities: Array.isArray(r.amenities) ? r.amenities : [],
      notes: r.notes,
      created_at: r.created_at,
      occupied_beds: roomBeds.filter((b) => b.status === "occupied").length,
      available_beds: roomBeds.filter((b) => b.status === "available").length,
      beds: roomBeds,
    };
  });
}

function hydrateTenants(
  rawTenants: RawTenant[],
  roomById: Map<number, RawRoom>,
  bedById: Map<number, RawBed>,
  docs: Array<{ id: number; tenant_id: number }>,
  payments: Array<{
    tenant_id: number;
    amount_due: number | string;
    amount_paid: number | string;
    status: string;
  }>,
  categoryById?: Map<number, RawBedCategory>
): Tenant[] {
  const docCountByTenant = new Map<number, number>();
  for (const d of docs) {
    docCountByTenant.set(d.tenant_id, (docCountByTenant.get(d.tenant_id) || 0) + 1);
  }

  const pendingByTenant = new Map<number, number>();
  for (const p of payments) {
    if (p.status !== "paid") {
      const rem = Math.max(0, Number(p.amount_due) - Number(p.amount_paid));
      pendingByTenant.set(p.tenant_id, (pendingByTenant.get(p.tenant_id) || 0) + rem);
    }
  }

  return rawTenants.map((t) => {
    const room = t.room_id !== null ? roomById.get(t.room_id) : undefined;
    const bed = t.bed_id !== null ? bedById.get(t.bed_id) : undefined;
    const cat =
      bed?.category_id != null && categoryById
        ? categoryById.get(bed.category_id)
        : undefined;
    return {
      id: t.id,
      full_name: t.full_name,
      phone: t.phone,
      email: t.email,
      gender: t.gender,
      date_of_birth: t.date_of_birth,
      occupation: t.occupation,
      company_or_college: t.company_or_college,
      emergency_contact_name: t.emergency_contact_name,
      emergency_contact_phone: t.emergency_contact_phone,
      city: t.city || null,
      permanent_address: t.permanent_address,
      room_id: t.room_id,
      bed_id: t.bed_id,
      room_snapshot: t.room_snapshot,
      room_number: room?.room_number || null,
      bed_code: bed?.bed_code || null,
      bed_label: bed?.bed_label || null,
      category_code: cat?.code || null,
      category_name: cat?.name || null,
      move_in_date: t.move_in_date,
      move_out_date: t.move_out_date,
      monthly_rent: Number(t.monthly_rent),
      security_deposit: Number(t.security_deposit),
      deposit_paid: t.deposit_paid,
      status: t.status,
      kyc_verified: t.kyc_verified,
      police_verification_status: t.police_verification_status || "pending",
      police_station: t.police_station || null,
      police_verification_number: t.police_verification_number || null,
      police_submitted_at: t.police_submitted_at || null,
      police_verified_at: t.police_verified_at || null,
      police_notes: t.police_notes || null,
      notes: t.notes,
      created_at: t.created_at,
      updated_at: t.updated_at,
      documents_count: docCountByTenant.get(t.id) || 0,
      pending_dues: pendingByTenant.get(t.id) || 0,
    };
  });
}

function hydratePayments(
  rawPayments: RawPayment[],
  tenantById: Map<number, RawTenant>,
  roomById: Map<number, RawRoom>,
  bedById: Map<number, RawBed>
): RentPayment[] {
  return rawPayments.map((p) => {
    const tenant = tenantById.get(p.tenant_id);
    const room = tenant?.room_id != null ? roomById.get(tenant.room_id) : undefined;
    const bed = tenant?.bed_id != null ? bedById.get(tenant.bed_id) : undefined;
    const roomLabel =
      room && bed ? `Room ${room.room_number} • ${bed.bed_label}` : tenant?.room_snapshot || null;

    return {
      id: p.id,
      tenant_id: p.tenant_id,
      tenant_name: tenant?.full_name || "",
      tenant_phone: tenant?.phone || "",
      room_label: roomLabel,
      floor: room?.floor || null,
      room_number: room?.room_number || null,
      billing_month: p.billing_month,
      payment_type: p.payment_type,
      amount_due: Number(p.amount_due),
      amount_paid: Number(p.amount_paid),
      due_date: p.due_date,
      payment_date: p.payment_date,
      payment_method: p.payment_method,
      status: p.status,
      reference_number: p.reference_number,
      notes: p.notes,
      created_at: p.created_at,
      updated_at: p.updated_at,
    };
  });
}

export const api = {
  // Health, Dashboard & Demo
  checkHealth: async () => {
    await requireAuthenticatedUser();
    const { error } = await supabase.from("rooms").select("id", { head: true, count: "exact" });
    throwIfError(error, "Supabase connection failed");
    return { status: "ok", service: "staypal-supabase", database: "connected" };
  },

  getDashboard: async (): Promise<DashboardSummary> => {
    await requireAuthenticatedUser();
    const currentMonth = getCurrentMonth();

    const [roomsRes, bedsRes, tenantsRes, docsRes, paymentsRes] = await Promise.all([
      supabase.from("rooms").select("*"),
      supabase
        .from("beds")
        .select("id, room_id, bed_code, bed_label, category_id, monthly_rent, status"),
      supabase.from("tenants").select("*").order("created_at", { ascending: false }),
      supabase.from("tenant_documents").select("id, tenant_id"),
      supabase
        .from("rent_payments")
        .select("*")
        .order("billing_month", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

    throwIfError(roomsRes.error, "Failed to load rooms");
    throwIfError(bedsRes.error, "Failed to load beds");
    throwIfError(tenantsRes.error, "Failed to load tenants");
    throwIfError(docsRes.error, "Failed to load documents");
    throwIfError(paymentsRes.error, "Failed to load payments");

    const rawRooms = (roomsRes.data || []) as RawRoom[];
    const rawBeds = (bedsRes.data || []) as RawBed[];
    const rawTenants = (tenantsRes.data || []) as RawTenant[];
    const rawDocs = (docsRes.data || []) as Array<{ id: number; tenant_id: number }>;
    const rawPayments = (paymentsRes.data || []) as RawPayment[];

    const roomById = new Map(rawRooms.map((r) => [r.id, r]));
    const bedById = new Map(rawBeds.map((b) => [b.id, b]));
    const tenantById = new Map(rawTenants.map((t) => [t.id, t]));

    const totalRooms = rawRooms.length;
    const totalBeds = rawBeds.length;
    const occupiedBeds = rawBeds.filter((b) => b.status === "occupied").length;
    const availableBeds = rawBeds.filter((b) => b.status === "available").length;
    const maintenanceBeds = rawBeds.filter((b) => b.status === "maintenance").length;
    const occupancyRate =
      totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 1000) / 10 : 0;

    const activeTenants = rawTenants.filter((t) => t.status === "active").length;
    const noticeTenants = rawTenants.filter((t) => t.status === "notice_period").length;
    const kycPendingTenants = rawTenants.filter(
      (t) => t.status !== "checked_out" && !t.kyc_verified
    ).length;

    const collectedThisMonth = rawPayments
      .filter((p) => p.billing_month === currentMonth)
      .reduce((sum, p) => sum + Number(p.amount_paid), 0);

    const unpaidPayments = rawPayments.filter((p) => p.status !== "paid");
    const pendingDuesTotal = unpaidPayments.reduce(
      (sum, p) => sum + Math.max(0, Number(p.amount_due) - Number(p.amount_paid)),
      0
    );

    const hydratedTenants = hydrateTenants(
      rawTenants.slice(0, 5),
      roomById,
      bedById,
      rawDocs,
      rawPayments
    );
    const hydratedPendingPayments = hydratePayments(
      unpaidPayments.slice(0, 6),
      tenantById,
      roomById,
      bedById
    );

    return {
      total_rooms: totalRooms,
      total_beds: totalBeds,
      occupied_beds: occupiedBeds,
      available_beds: availableBeds,
      maintenance_beds: maintenanceBeds,
      occupancy_rate: occupancyRate,
      active_tenants: activeTenants,
      notice_period_tenants: noticeTenants,
      kyc_pending_tenants: kycPendingTenants,
      current_month: currentMonth,
      collected_this_month: collectedThisMonth,
      pending_dues_total: pendingDuesTotal,
      pending_dues_count: unpaidPayments.length,
      recent_tenants: hydratedTenants,
      pending_payments: hydratedPendingPayments,
    };
  },

  seedDemoData: async () => {
    const user = await requireAuthenticatedUser();
    const { data: existingRooms, error: checkErr } = await supabase
      .from("rooms")
      .select("id")
      .limit(1);
    throwIfError(checkErr, "Failed to check existing rooms");
    if (existingRooms && existingRooms.length > 0) {
      throw new Error("Database already contains rooms. Clear data before seeding demo records.");
    }

    const roomsSpec: Array<{
      room_number: string;
      floor: string;
      flat_type: FlatType;
      sharing_type: SharingType;
      total_beds: number;
      monthly_rent: number;
      security_deposit: number;
      amenities: string[];
    }> = [
      { room_number: "101", floor: "1st Floor", flat_type: "2bhk", sharing_type: "five", total_beds: 5, monthly_rent: 6500, security_deposit: 13000, amenities: ["AC", "Attached Bath", "WiFi", "Wardrobe"] },
      { room_number: "102", floor: "1st Floor", flat_type: "2bhk", sharing_type: "five", total_beds: 5, monthly_rent: 6500, security_deposit: 13000, amenities: ["AC", "WiFi", "Wardrobe", "Balcony"] },
      { room_number: "103", floor: "1st Floor", flat_type: "1bhk", sharing_type: "triple", total_beds: 3, monthly_rent: 6800, security_deposit: 12000, amenities: ["WiFi", "Wardrobe", "RO Water"] },
      { room_number: "104", floor: "1st Floor", flat_type: "studio", sharing_type: "double", total_beds: 2, monthly_rent: 7500, security_deposit: 15000, amenities: ["WiFi", "Attached Bath", "Geyser"] },
      { room_number: "201", floor: "2nd Floor", flat_type: "2bhk", sharing_type: "five", total_beds: 5, monthly_rent: 6200, security_deposit: 12000, amenities: ["WiFi", "Attached Bath", "Geyser"] },
      { room_number: "202", floor: "2nd Floor", flat_type: "2bhk", sharing_type: "five", total_beds: 5, monthly_rent: 6200, security_deposit: 12000, amenities: ["WiFi", "Wardrobe", "RO Water"] },
      { room_number: "203", floor: "2nd Floor", flat_type: "1bhk", sharing_type: "triple", total_beds: 3, monthly_rent: 6400, security_deposit: 12000, amenities: ["WiFi", "Wardrobe", "Power Backup"] },
      { room_number: "204", floor: "2nd Floor", flat_type: "studio", sharing_type: "double", total_beds: 2, monthly_rent: 7200, security_deposit: 14000, amenities: ["WiFi", "Balcony", "Geyser"] },
      { room_number: "301", floor: "3rd Floor", flat_type: "2bhk", sharing_type: "five", total_beds: 5, monthly_rent: 6000, security_deposit: 12000, amenities: ["WiFi", "Laundry Access", "Power Backup"] },
      { room_number: "302", floor: "3rd Floor", flat_type: "2bhk", sharing_type: "five", total_beds: 5, monthly_rent: 6000, security_deposit: 12000, amenities: ["WiFi", "Wardrobe", "RO Water"] },
      { room_number: "401", floor: "4th Floor", flat_type: "2bhk", sharing_type: "five", total_beds: 5, monthly_rent: 5800, security_deposit: 11000, amenities: ["WiFi", "Attached Bath", "Geyser"] },
      { room_number: "402", floor: "4th Floor", flat_type: "1bhk", sharing_type: "triple", total_beds: 3, monthly_rent: 6000, security_deposit: 11000, amenities: ["WiFi", "Wardrobe", "RO Water"] },
    ];

    const { data: existingCatCheck } = await supabase
      .from("bed_categories")
      .select("id")
      .limit(1);

    let demoCategories: RawBedCategory[] = [];
    if (!existingCatCheck || existingCatCheck.length === 0) {
      const { data: insCats, error: catErr } = await supabase
        .from("bed_categories")
        .insert([
          { owner_id: user.id, code: "BREEZE", name: "Window AC Deluxe", description: "Corner window + AC", default_rent: 7500, color: "teal" },
          { owner_id: user.id, code: "HAVEN", name: "Attached Bath Pod", description: "En-suite bath access", default_rent: 7000, color: "indigo" },
          { owner_id: user.id, code: "SKYLINE", name: "Balcony View", description: "Private balcony side", default_rent: 6500, color: "emerald" },
          { owner_id: user.id, code: "LOUNGE", name: "Standard Hall", description: "Shared hall bed", default_rent: 6000, color: "amber" },
          { owner_id: user.id, code: "COSY", name: "Economy Twin", description: "Budget sharing bed", default_rent: 5500, color: "slate" },
        ])
        .select("*");
      throwIfError(catErr, "Failed to create demo bed categories");
      demoCategories = (insCats || []) as RawBedCategory[];
    } else {
      const { data: allCats } = await supabase.from("bed_categories").select("*");
      demoCategories = (allCats || []) as RawBedCategory[];
    }

    const { data: insertedRooms, error: roomInsertErr } = await supabase
      .from("rooms")
      .insert(roomsSpec.map((r) => ({ ...r, owner_id: user.id })))
      .select("*");
    throwIfError(roomInsertErr, "Failed to create demo rooms");
    const createdRooms = (insertedRooms || []) as RawRoom[];

    const bedInserts: Array<{
      owner_id: string;
      room_id: number;
      bed_code: string;
      bed_label: string;
      category_id: number | null;
      monthly_rent: number;
      status: BedStatus;
    }> = [];
    for (const room of createdRooms) {
      for (let idx = 0; idx < room.total_beds; idx += 1) {
        const cat = demoCategories.length > 0 ? demoCategories[idx % demoCategories.length] : null;
        const catCode = cat ? cat.code : "B";
        bedInserts.push({
          owner_id: user.id,
          room_id: room.id,
          bed_code: `${room.room_number}-${catCode}-${idx + 1}`,
          bed_label: bedLabelForIndex(idx),
          category_id: cat ? cat.id : null,
          monthly_rent: Number(room.monthly_rent) + (idx >= 2 ? 300 : 0),
          status: "available",
        });
      }
    }

    const { data: insertedBeds, error: bedInsertErr } = await supabase
      .from("beds")
      .insert(bedInserts)
      .select("*");
    throwIfError(bedInsertErr, "Failed to create demo beds");
    const createdBeds = (insertedBeds || []) as RawBed[];

    const roomByNum = new Map(createdRooms.map((r) => [r.room_number, r]));
    const bedsByRoom = new Map<number, RawBed[]>();
    for (const b of createdBeds) {
      const list = bedsByRoom.get(b.room_id) || [];
      list.push(b);
      bedsByRoom.set(b.room_id, list);
    }

    const today = new Date();
    const daysAgoISO = (days: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() - days);
      return d.toISOString().slice(0, 10);
    };
    const currentMonth = getCurrentMonth();
    const dueDateStr = `${currentMonth}-05`;

    const demoTenants = [
      {
        full_name: "Aarav Sharma",
        phone: "+91 98765 43210",
        email: "aarav.sharma@example.com",
        gender: "male" as const,
        occupation: "Working Professional",
        company_or_college: "Infosys Ltd",
        emergency_contact_name: "Rajesh Sharma",
        emergency_contact_phone: "+91 98765 11111",
        permanent_address: "14 Civil Lines, Jaipur, Rajasthan",
        room_number: "101",
        move_in_date: daysAgoISO(45),
        deposit_paid: true,
        rent_paid: true,
        kyc_verified: true,
        status: "active" as const,
      },
      {
        full_name: "Rohan Kulkarni",
        phone: "+91 98230 55412",
        email: "rohan.k@example.com",
        gender: "male" as const,
        occupation: "Working Professional",
        company_or_college: "TCS Digital",
        emergency_contact_name: "Sunita Kulkarni",
        emergency_contact_phone: "+91 98230 22222",
        permanent_address: "Kothrud, Pune, Maharashtra",
        city: "Pune",
        room_number: "102",
        move_in_date: daysAgoISO(20),
        deposit_paid: true,
        rent_paid: false,
        kyc_verified: false,
        status: "active" as const,
      },
      {
        full_name: "Vikram Nair",
        phone: "+91 97412 88901",
        email: "vikram.nair@example.com",
        gender: "male" as const,
        occupation: "Student",
        company_or_college: "RV College of Engineering",
        emergency_contact_name: "Meera Nair",
        emergency_contact_phone: "+91 97412 33333",
        permanent_address: "Edappally, Kochi, Kerala",
        room_number: "201",
        move_in_date: daysAgoISO(90),
        deposit_paid: true,
        rent_paid: true,
        kyc_verified: true,
        status: "notice_period" as const,
      },
      {
        full_name: "Karthik Reddy",
        phone: "+91 90123 77889",
        email: "karthik.r@example.com",
        gender: "male" as const,
        occupation: "Working Professional",
        company_or_college: "Razorpay",
        emergency_contact_name: "Srinivas Reddy",
        emergency_contact_phone: "+91 90123 44444",
        permanent_address: "Madhapur, Hyderabad, Telangana",
        room_number: "202",
        move_in_date: daysAgoISO(10),
        deposit_paid: false,
        rent_paid: false,
        kyc_verified: false,
        status: "active" as const,
      },
    ];

    for (const spec of demoTenants) {
      const room = roomByNum.get(spec.room_number);
      if (!room) continue;
      const bed = (bedsByRoom.get(room.id) || [])[0];
      if (!bed) continue;
      const bedRent = bed.monthly_rent !== null ? Number(bed.monthly_rent) : Number(room.monthly_rent);

      await supabase.from("beds").update({ status: "occupied" }).eq("id", bed.id);

      const { data: insertedTenant, error: tErr } = await supabase
        .from("tenants")
        .insert({
          owner_id: user.id,
          full_name: spec.full_name,
          phone: spec.phone,
          email: spec.email,
          gender: spec.gender,
          occupation: spec.occupation,
          company_or_college: spec.company_or_college,
          emergency_contact_name: spec.emergency_contact_name,
          emergency_contact_phone: spec.emergency_contact_phone,
          city: "city" in spec ? (spec as { city?: string }).city || null : null,
          permanent_address: spec.permanent_address,
          room_id: room.id,
          bed_id: bed.id,
          room_snapshot: `Room ${room.room_number} • ${bed.bed_label}`,
          move_in_date: spec.move_in_date,
          monthly_rent: bedRent,
          security_deposit: Number(room.security_deposit),
          deposit_paid: spec.deposit_paid,
          status: spec.status,
          kyc_verified: spec.kyc_verified,
        })
        .select("id")
        .single();
      throwIfError(tErr, "Failed to insert demo tenant");

      const tenantId = (insertedTenant as { id: number }).id;
      await supabase.from("rent_payments").insert([
        {
          owner_id: user.id,
          tenant_id: tenantId,
          billing_month: currentMonth,
          payment_type: "deposit",
          amount_due: Number(room.security_deposit),
          amount_paid: spec.deposit_paid ? Number(room.security_deposit) : 0,
          due_date: spec.move_in_date,
          payment_date: spec.deposit_paid ? spec.move_in_date : null,
          payment_method: spec.deposit_paid ? "upi" : null,
          status: spec.deposit_paid ? "paid" : "pending",
          notes: "Security deposit",
        },
        {
          owner_id: user.id,
          tenant_id: tenantId,
          billing_month: currentMonth,
          payment_type: "rent",
          amount_due: bedRent,
          amount_paid: spec.rent_paid ? bedRent : 0,
          due_date: dueDateStr,
          payment_date: spec.rent_paid ? daysAgoISO(2) : null,
          payment_method: spec.rent_paid ? "upi" : null,
          status: spec.rent_paid ? "paid" : "pending",
          notes: `Monthly rent for ${currentMonth}`,
        },
      ]);
    }

    return {
      message: "Demo data seeded successfully.",
      rooms_created: createdRooms.length,
      tenants_created: demoTenants.length,
    };
  },

  // Bed Categories
  listBedCategories: async (): Promise<BedCategory[]> => {
    await requireAuthenticatedUser();
    const { data, error } = await supabase
      .from("bed_categories")
      .select("*")
      .order("id", { ascending: true });
    throwIfError(error, "Failed to load bed categories");
    return ((data || []) as RawBedCategory[]).map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      default_rent: Number(c.default_rent),
      color: c.color,
      created_at: c.created_at,
    }));
  },

  saveBedCategoriesBulk: async (
    categories: Array<{
      id?: number | null;
      code: string;
      name: string;
      description?: string | null;
      default_rent: number;
      color?: string;
    }>,
    deletedCategoryIds: number[] = []
  ): Promise<BedCategory[]> => {
    const user = await requireAuthenticatedUser();
    const seenCodes = new Set<string>();
    for (const c of categories) {
      const code = c.code.trim().toUpperCase();
      if (!code) throw new Error("Every bed category must have a catchy short tag (e.g. BREEZE, SKYLINE).");
      if (!c.name.trim()) throw new Error(`Category ${code} must have a name.`);
      if (!c.default_rent || c.default_rent <= 0) {
        throw new Error(`Category ${code} needs a default charge above ₹0.`);
      }
      if (seenCodes.has(code)) {
        throw new Error(`Duplicate bed category code '${code}'.`);
      }
      seenCodes.add(code);
    }

    const incomingIds = new Set(
      categories.map((c) => c.id).filter((id): id is number => id != null)
    );
    const toDelete = Array.from(new Set(deletedCategoryIds)).filter(
      (id) => !incomingIds.has(id)
    );
    if (toDelete.length > 0) {
      const { error: delErr } = await supabase
        .from("bed_categories")
        .delete()
        .in("id", toDelete);
      throwIfError(delErr, "Failed to remove deleted bed categories");
    }

    for (const c of categories) {
      const payload = {
        code: c.code.trim().toUpperCase(),
        name: c.name.trim(),
        description: c.description?.trim() || null,
        default_rent: Number(c.default_rent),
        color: c.color || "teal",
      };
      if (c.id != null) {
        const { error: upErr } = await supabase
          .from("bed_categories")
          .update(payload)
          .eq("id", c.id);
        throwIfError(upErr, `Failed to update category ${payload.code}`);
      } else {
        const { error: insErr } = await supabase
          .from("bed_categories")
          .insert({ ...payload, owner_id: user.id });
        throwIfError(insErr, `Failed to create category ${payload.code}`);
      }
    }

    return api.listBedCategories();
  },

  // Rooms & Beds
  listRooms: async (): Promise<Room[]> => {
    await requireAuthenticatedUser();
    const [roomsRes, bedsRes, tenantsRes, catsRes] = await Promise.all([
      supabase
        .from("rooms")
        .select("*")
        .order("floor", { ascending: true })
        .order("room_number", { ascending: true }),
      supabase
        .from("beds")
        .select("id, room_id, bed_code, bed_label, category_id, monthly_rent, status"),
      supabase
        .from("tenants")
        .select("id, full_name, phone, status, room_id, bed_id")
        .in("status", ["active", "notice_period"]),
      supabase.from("bed_categories").select("*"),
    ]);

    throwIfError(roomsRes.error, "Failed to load rooms");
    throwIfError(bedsRes.error, "Failed to load beds");
    throwIfError(tenantsRes.error, "Failed to load occupants");
    throwIfError(catsRes.error, "Failed to load bed categories");

    const catMap = new Map(
      ((catsRes.data || []) as RawBedCategory[]).map((c) => [c.id, c])
    );

    return hydrateRooms(
      (roomsRes.data || []) as RawRoom[],
      (bedsRes.data || []) as RawBed[],
      (tenantsRes.data || []) as Array<{
        id: number;
        full_name: string;
        phone: string;
        status: string;
        room_id: number | null;
        bed_id: number | null;
      }>,
      catMap
    );
  },

  createRoom: async (payload: {
    room_number: string;
    floor: string;
    flat_type?: FlatType;
    flat_type_label?: string;
    sharing_type: SharingType;
    total_beds?: number;
    monthly_rent: number;
    security_deposit: number;
    amenities: string[];
    notes?: string;
    beds?: {
      bed_code?: string | null;
      bed_label: string;
      category_id?: number | null;
      monthly_rent: number;
    }[];
  }): Promise<Room> => {
    const user = await requireAuthenticatedUser();
    const roomNum = payload.room_number.trim();
    const { data: existing } = await supabase
      .from("rooms")
      .select("id")
      .eq("room_number", roomNum)
      .maybeSingle();
    if (existing) {
      throw new Error(`Room ${roomNum} already exists.`);
    }

    const totalBeds = payload.beds?.length
      ? payload.beds.length
      : payload.total_beds || SHARING_BED_DEFAULTS[payload.sharing_type];

    const flatType = payload.flat_type || "other";
    const { data: insertedRoom, error: roomErr } = await supabase
      .from("rooms")
      .insert({
        owner_id: user.id,
        room_number: roomNum,
        floor: payload.floor.trim(),
        flat_type: flatType,
        flat_type_label:
          flatType === "other" && payload.flat_type_label?.trim()
            ? payload.flat_type_label.trim()
            : null,
        sharing_type: payload.sharing_type,
        total_beds: totalBeds,
        monthly_rent: payload.monthly_rent,
        security_deposit: payload.security_deposit || 0,
        amenities: payload.amenities.map((a) => a.trim()).filter(Boolean),
        notes: payload.notes || null,
      })
      .select("*")
      .single();
    throwIfError(roomErr, "Failed to create room");
    const room = insertedRoom as RawRoom;

    const bedsToInsert = payload.beds?.length
      ? payload.beds.map((b, idx) => ({
          owner_id: user.id,
          room_id: room.id,
          bed_code: b.bed_code?.trim() || `${roomNum}-B${idx + 1}`,
          bed_label: b.bed_label.trim(),
          category_id: b.category_id ?? null,
          monthly_rent: b.monthly_rent,
          status: "available" as BedStatus,
        }))
      : Array.from({ length: totalBeds }, (_, idx) => ({
          owner_id: user.id,
          room_id: room.id,
          bed_code: `${roomNum}-B${idx + 1}`,
          bed_label: bedLabelForIndex(idx),
          category_id: null,
          monthly_rent: payload.monthly_rent,
          status: "available" as BedStatus,
        }));

    const { data: insertedBeds, error: bedsErr } = await supabase
      .from("beds")
      .insert(bedsToInsert)
      .select("*");
    throwIfError(bedsErr, "Failed to create room beds");

    return hydrateRooms([room], (insertedBeds || []) as RawBed[], [])[0];
  },

  updateRoom: async (
    roomId: number,
    payload: Partial<{
      room_number: string;
      floor: string;
      flat_type: FlatType;
      flat_type_label: string | null;
      sharing_type: SharingType;
      monthly_rent: number;
      security_deposit: number;
      amenities: string[];
      notes: string;
    }>
  ): Promise<Room> => {
    await requireAuthenticatedUser();
    const updateData: Record<string, unknown> = { ...payload };
    if (typeof updateData.room_number === "string") {
      const newNum = updateData.room_number.trim();
      const { data: dup } = await supabase
        .from("rooms")
        .select("id")
        .eq("room_number", newNum)
        .neq("id", roomId)
        .maybeSingle();
      if (dup) throw new Error(`Room ${newNum} already exists.`);
      updateData.room_number = newNum;
    }
    if (Array.isArray(updateData.amenities)) {
      updateData.amenities = (updateData.amenities as string[]).map((a) => a.trim()).filter(Boolean);
    }

    const { error } = await supabase.from("rooms").update(updateData).eq("id", roomId);
    throwIfError(error, "Failed to update room");

    const all = await api.listRooms();
    const updated = all.find((r) => r.id === roomId);
    if (!updated) throw new Error("Room not found.");
    return updated;
  },

  deleteRoom: async (roomId: number): Promise<void> => {
    await requireAuthenticatedUser();
    const { data: activeTenant, error: tErr } = await supabase
      .from("tenants")
      .select("id")
      .eq("room_id", roomId)
      .in("status", ["active", "notice_period"])
      .limit(1);
    throwIfError(tErr, "Failed to verify room occupancy");
    if (activeTenant && activeTenant.length > 0) {
      throw new Error(
        "Cannot delete a room that has active tenants. Check out or transfer tenants first."
      );
    }

    const { error } = await supabase.from("rooms").delete().eq("id", roomId);
    throwIfError(error, "Failed to delete room");
  },

  updateBed: async (
    bedId: number,
    payload: {
      bed_code?: string | null;
      bed_label?: string;
      category_id?: number | null;
      monthly_rent?: number;
      status?: "available" | "maintenance";
    }
  ): Promise<Bed> => {
    await requireAuthenticatedUser();
    const { data: existing, error: fetchErr } = await supabase
      .from("beds")
      .select("*, rooms(monthly_rent)")
      .eq("id", bedId)
      .single();
    throwIfError(fetchErr, "Bed not found.");

    const bedRow = existing as RawBed & { rooms: { monthly_rent: number | string } | null };
    if (payload.status !== undefined && bedRow.status === "occupied") {
      throw new Error(
        "Cannot change status of an occupied bed. Transfer or check out the tenant first."
      );
    }

    const updateFields: Record<string, unknown> = {};
    if (payload.bed_code !== undefined) updateFields.bed_code = payload.bed_code?.trim() || null;
    if (payload.bed_label !== undefined) updateFields.bed_label = payload.bed_label.trim();
    if (payload.category_id !== undefined) updateFields.category_id = payload.category_id;
    if (payload.monthly_rent !== undefined) updateFields.monthly_rent = payload.monthly_rent;
    if (payload.status !== undefined) updateFields.status = payload.status;

    const { data: updated, error: upErr } = await supabase
      .from("beds")
      .update(updateFields)
      .eq("id", bedId)
      .select("*")
      .single();
    throwIfError(upErr, "Failed to update bed");
    const row = updated as RawBed;
    const fallbackRent = bedRow.rooms ? Number(bedRow.rooms.monthly_rent) : 0;

    return {
      id: row.id,
      room_id: row.room_id,
      bed_code: row.bed_code,
      bed_label: row.bed_label,
      category_id: row.category_id,
      monthly_rent: row.monthly_rent !== null ? Number(row.monthly_rent) : fallbackRent,
      status: row.status,
      occupant: null,
    };
  },

  // PG Configuration
  getPgConfig: async (): Promise<PgConfigSummary> => {
    const [flats, categories] = await Promise.all([
      api.listRooms(),
      api.listBedCategories(),
    ]);
    const floors = new Set(flats.map((r) => r.floor));
    return {
      total_floors: floors.size,
      total_flats: flats.length,
      total_beds: flats.reduce((sum, r) => sum + r.total_beds, 0),
      flats,
      categories,
    };
  },

  applyPgConfig: async (payload: {
    flats: PgConfigFlatInput[];
    deleted_flat_ids: number[];
  }): Promise<PgConfigSummary> => {
    const user = await requireAuthenticatedUser();
    const seenNumbers = new Set<string>();
    const seenBedCodes = new Set<string>();
    for (const flat of payload.flats) {
      const num = flat.room_number.trim();
      if (!num) throw new Error("Every flat must have a non-empty flat/room number.");
      if (seenNumbers.has(num)) {
        throw new Error(`Duplicate flat number '${num}' in configuration.`);
      }
      seenNumbers.add(num);
      if (!flat.beds || flat.beds.length === 0) {
        throw new Error(`Flat ${num} must have at least 1 bed.`);
      }
      for (const b of flat.beds) {
        if (!b.bed_label.trim() || !b.monthly_rent || b.monthly_rent <= 0) {
          throw new Error(`Every bed in Flat ${num} needs a label and monthly cost > ₹0.`);
        }
        const code = b.bed_code?.trim();
        if (code) {
          const normalizedCode = code.toUpperCase();
          if (seenBedCodes.has(normalizedCode)) {
            throw new Error(
              `Duplicate Bed ID '${code}'. Every bed in the PG must have a unique Bed ID.`
            );
          }
          seenBedCodes.add(normalizedCode);
        }
      }
    }

    const incomingIds = new Set(
      payload.flats.map((f) => f.id).filter((id): id is number => id != null)
    );
    const deleteIds = Array.from(new Set(payload.deleted_flat_ids)).filter(
      (id) => !incomingIds.has(id)
    );

    if (deleteIds.length > 0) {
      const { data: activeInDeleted, error: occErr } = await supabase
        .from("tenants")
        .select("room_id, rooms(room_number)")
        .in("room_id", deleteIds)
        .in("status", ["active", "notice_period"]);
      throwIfError(occErr, "Failed to verify flat occupancy");
      if (activeInDeleted && activeInDeleted.length > 0) {
        const first = activeInDeleted[0] as unknown as {
          rooms: { room_number: string } | null;
        };
        throw new Error(
          `Cannot remove Flat ${first.rooms?.room_number || ""} while active tenants reside in it.`
        );
      }

      const { error: delErr } = await supabase.from("rooms").delete().in("id", deleteIds);
      throwIfError(delErr, "Failed to delete removed flats");
    }

    const existingFlats = await api.listRooms();
    const existingById = new Map(existingFlats.map((r) => [r.id, r]));
    const existingByNumber = new Map(existingFlats.map((r) => [r.room_number, r]));

    for (const flat of payload.flats) {
      const num = flat.room_number.trim();
      const conflict = existingByNumber.get(num);
      if (conflict && conflict.id !== flat.id) {
        throw new Error(`Flat number '${num}' already exists.`);
      }

      const defaultRent = Math.min(...flat.beds.map((b) => Number(b.monthly_rent)));
      const flatLabel =
        flat.flat_type === "other" && flat.flat_type_label?.trim()
          ? flat.flat_type_label.trim()
          : null;
      const sharing = sharingTypeForCount(flat.beds.length);
      const amenities = (flat.amenities || []).map((a) => a.trim()).filter(Boolean);

      if (flat.id != null) {
        const currentRoom = existingById.get(flat.id);
        if (!currentRoom) throw new Error(`Flat with id ${flat.id} not found.`);

        const { error: upRoomErr } = await supabase
          .from("rooms")
          .update({
            room_number: num,
            floor: flat.floor.trim(),
            flat_type: flat.flat_type,
            flat_type_label: flatLabel,
            sharing_type: sharing,
            total_beds: flat.beds.length,
            monthly_rent: defaultRent,
            security_deposit: Number(flat.security_deposit || 0),
            amenities,
            notes: flat.notes || null,
          })
          .eq("id", flat.id);
        throwIfError(upRoomErr, `Failed to update Flat ${num}`);

        const existingBedsById = new Map(currentRoom.beds.map((b) => [b.id, b]));
        const keptBedIds = new Set(
          flat.beds
            .map((b) => b.id)
            .filter((id): id is number => id != null && existingBedsById.has(id))
        );

        const removedBedIds: number[] = [];
        for (const [bedId, bed] of existingBedsById.entries()) {
          if (!keptBedIds.has(bedId)) {
            if (bed.status === "occupied" || bed.occupant) {
              throw new Error(
                `Cannot remove occupied bed '${bed.bed_label}' in Flat ${num}.`
              );
            }
            removedBedIds.push(bedId);
          }
        }
        if (removedBedIds.length > 0) {
          const { error: delBedErr } = await supabase
            .from("beds")
            .delete()
            .in("id", removedBedIds);
          throwIfError(delBedErr, `Failed to remove beds in Flat ${num}`);
        }

        const newBeds: Array<{
          owner_id: string;
          room_id: number;
          bed_code: string;
          bed_label: string;
          category_id: number | null;
          monthly_rent: number;
          status: BedStatus;
        }> = [];
        for (let idx = 0; idx < flat.beds.length; idx += 1) {
          const bedIn = flat.beds[idx];
          const bedCode = bedIn.bed_code?.trim().toUpperCase() || `${num}-B${idx + 1}`;
          if (bedIn.id != null && existingBedsById.has(bedIn.id)) {
            const { error: upBedErr } = await supabase
              .from("beds")
              .update({
                bed_code: bedCode,
                bed_label: bedIn.bed_label.trim(),
                category_id: bedIn.category_id ?? null,
                monthly_rent: Number(bedIn.monthly_rent),
              })
              .eq("id", bedIn.id);
            throwIfError(upBedErr, `Failed to update bed '${bedIn.bed_label}'`);
          } else {
            newBeds.push({
              owner_id: user.id,
              room_id: flat.id,
              bed_code: bedCode,
              bed_label: bedIn.bed_label.trim(),
              category_id: bedIn.category_id ?? null,
              monthly_rent: Number(bedIn.monthly_rent),
              status: "available",
            });
          }
        }
        if (newBeds.length > 0) {
          const { error: insBedErr } = await supabase.from("beds").insert(newBeds);
          throwIfError(insBedErr, `Failed to add beds to Flat ${num}`);
        }
      } else {
        const { data: createdRoom, error: insRoomErr } = await supabase
          .from("rooms")
          .insert({
            owner_id: user.id,
            room_number: num,
            floor: flat.floor.trim(),
            flat_type: flat.flat_type,
            flat_type_label: flatLabel,
            sharing_type: sharing,
            total_beds: flat.beds.length,
            monthly_rent: defaultRent,
            security_deposit: Number(flat.security_deposit || 0),
            amenities,
            notes: flat.notes || null,
          })
          .select("id")
          .single();
        throwIfError(insRoomErr, `Failed to create Flat ${num}`);

        const roomId = (createdRoom as { id: number }).id;
        const { error: insBedsErr } = await supabase.from("beds").insert(
          flat.beds.map((b, idx) => ({
            owner_id: user.id,
            room_id: roomId,
            bed_code: b.bed_code?.trim().toUpperCase() || `${num}-B${idx + 1}`,
            bed_label: b.bed_label.trim(),
            category_id: b.category_id ?? null,
            monthly_rent: Number(b.monthly_rent),
            status: "available" as BedStatus,
          }))
        );
        throwIfError(insBedsErr, `Failed to create beds for Flat ${num}`);
      }
    }

    return api.getPgConfig();
  },

  // Tenants
  listTenants: async (params?: {
    status?: string;
    room_id?: number;
    kyc_verified?: boolean;
    police_verification_status?: PoliceVerificationStatus;
    search?: string;
  }): Promise<Tenant[]> => {
    await requireAuthenticatedUser();
    let query = supabase
      .from("tenants")
      .select("*")
      .order("created_at", { ascending: false });

    if (params?.status) query = query.eq("status", params.status);
    if (params?.room_id !== undefined) query = query.eq("room_id", params.room_id);
    if (params?.kyc_verified !== undefined)
      query = query.eq("kyc_verified", params.kyc_verified);
    if (params?.police_verification_status !== undefined)
      query = query.eq("police_verification_status", params.police_verification_status);

    const [tenantsRes, roomsRes, bedsRes, catsRes, docsRes, paymentsRes] = await Promise.all([
      query,
      supabase.from("rooms").select("*"),
      supabase
        .from("beds")
        .select("id, room_id, bed_code, bed_label, category_id, monthly_rent, status"),
      supabase.from("bed_categories").select("*"),
      supabase.from("tenant_documents").select("id, tenant_id"),
      supabase.from("rent_payments").select("tenant_id, amount_due, amount_paid, status"),
    ]);

    throwIfError(tenantsRes.error, "Failed to load tenants");
    throwIfError(roomsRes.error, "Failed to load rooms");
    throwIfError(bedsRes.error, "Failed to load beds");
    throwIfError(catsRes.error, "Failed to load bed categories");
    throwIfError(docsRes.error, "Failed to load documents");
    throwIfError(paymentsRes.error, "Failed to load payments");

    const roomById = new Map(((roomsRes.data || []) as RawRoom[]).map((r) => [r.id, r]));
    const bedById = new Map(((bedsRes.data || []) as RawBed[]).map((b) => [b.id, b]));
    const categoryById = new Map(
      ((catsRes.data || []) as RawBedCategory[]).map((c) => [c.id, c])
    );

    let rawTenants = (tenantsRes.data || []) as RawTenant[];
    if (params?.search && params.search.trim()) {
      const term = params.search.trim().toLowerCase();
      rawTenants = rawTenants.filter((t) => {
        const room = t.room_id != null ? roomById.get(t.room_id) : undefined;
        const bed = t.bed_id != null ? bedById.get(t.bed_id) : undefined;
        const cat =
          bed?.category_id != null ? categoryById.get(bed.category_id) : undefined;
        return (
          t.full_name.toLowerCase().includes(term) ||
          t.phone.toLowerCase().includes(term) ||
          (t.email && t.email.toLowerCase().includes(term)) ||
          (t.company_or_college && t.company_or_college.toLowerCase().includes(term)) ||
          (t.city && t.city.toLowerCase().includes(term)) ||
          (t.police_station && t.police_station.toLowerCase().includes(term)) ||
          (t.police_verification_number &&
            t.police_verification_number.toLowerCase().includes(term)) ||
          (t.room_snapshot && t.room_snapshot.toLowerCase().includes(term)) ||
          (room?.room_number && room.room_number.toLowerCase().includes(term)) ||
          (bed?.bed_code && bed.bed_code.toLowerCase().includes(term)) ||
          (bed?.bed_label && bed.bed_label.toLowerCase().includes(term)) ||
          (cat?.code && cat.code.toLowerCase().includes(term)) ||
          (cat?.name && cat.name.toLowerCase().includes(term))
        );
      });
    }

    return hydrateTenants(
      rawTenants,
      roomById,
      bedById,
      (docsRes.data || []) as Array<{ id: number; tenant_id: number }>,
      (paymentsRes.data || []) as Array<{
        tenant_id: number;
        amount_due: number | string;
        amount_paid: number | string;
        status: string;
      }>,
      categoryById
    );
  },

  getTenant: async (tenantId: number): Promise<Tenant> => {
    await requireAuthenticatedUser();
    const [tenantRes, docsRes, paymentsRes] = await Promise.all([
      supabase.from("tenants").select("*").eq("id", tenantId).single(),
      supabase.from("tenant_documents").select("id, tenant_id").eq("tenant_id", tenantId),
      supabase
        .from("rent_payments")
        .select("tenant_id, amount_due, amount_paid, status")
        .eq("tenant_id", tenantId),
    ]);

    throwIfError(tenantRes.error, "Tenant not found.");
    const t = tenantRes.data as RawTenant;

    const [roomRes, bedRes] = await Promise.all([
      t.room_id != null
        ? supabase.from("rooms").select("*").eq("id", t.room_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      t.bed_id != null
        ? supabase.from("beds").select("*").eq("id", t.bed_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    const roomById = new Map<number, RawRoom>();
    const bedById = new Map<number, RawBed>();
    const categoryById = new Map<number, RawBedCategory>();
    if (roomRes.data) roomById.set((roomRes.data as RawRoom).id, roomRes.data as RawRoom);
    if (bedRes.data) {
      const bedRow = bedRes.data as RawBed;
      bedById.set(bedRow.id, bedRow);
      if (bedRow.category_id != null) {
        const { data: catData } = await supabase
          .from("bed_categories")
          .select("*")
          .eq("id", bedRow.category_id)
          .maybeSingle();
        if (catData) categoryById.set((catData as RawBedCategory).id, catData as RawBedCategory);
      }
    }

    return hydrateTenants(
      [t],
      roomById,
      bedById,
      (docsRes.data || []) as Array<{ id: number; tenant_id: number }>,
      (paymentsRes.data || []) as Array<{
        tenant_id: number;
        amount_due: number | string;
        amount_paid: number | string;
        status: string;
      }>,
      categoryById
    )[0];
  },

  registerTenant: async (payload: {
    full_name: string;
    phone: string;
    email?: string;
    gender: "male" | "female" | "other";
    date_of_birth?: string;
    occupation?: string;
    company_or_college?: string;
    emergency_contact_name?: string;
    emergency_contact_phone?: string;
    city?: string;
    permanent_address?: string;
    room_id: number;
    bed_id: number;
    move_in_date: string;
    monthly_rent?: number;
    security_deposit?: number;
    deposit_paid: boolean;
    collect_initial_rent: boolean;
    payment_method?: PaymentMethod;
    police_verification_status?: PoliceVerificationStatus;
    police_station?: string;
    police_verification_number?: string;
    police_submitted_at?: string;
    police_verified_at?: string;
    police_notes?: string;
    notes?: string;
  }): Promise<Tenant> => {
    const user = await requireAuthenticatedUser();
    const { data: roomData, error: roomErr } = await supabase
      .from("rooms")
      .select("*")
      .eq("id", payload.room_id)
      .single();
    throwIfError(roomErr, "Selected room not found.");
    const room = roomData as RawRoom;

    const { data: bedData, error: bedErr } = await supabase
      .from("beds")
      .select("*")
      .eq("id", payload.bed_id)
      .single();
    throwIfError(bedErr, "Selected bed not found.");
    const bed = bedData as RawBed;

    if (bed.room_id !== room.id) {
      throw new Error("Selected bed does not belong to the selected room.");
    }
    if (bed.status !== "available") {
      throw new Error(`${bed.bed_label} in Room ${room.room_number} is currently ${bed.status}.`);
    }

    const defaultBedRent =
      bed.monthly_rent !== null ? Number(bed.monthly_rent) : Number(room.monthly_rent);
    const monthlyRent =
      payload.monthly_rent !== undefined ? payload.monthly_rent : defaultBedRent;
    const securityDeposit =
      payload.security_deposit !== undefined
        ? payload.security_deposit
        : Number(room.security_deposit);
    const bedDisplay = bed.bed_code ? `${bed.bed_code} (${bed.bed_label})` : bed.bed_label;
    const roomSnapshot = `Room ${room.room_number} • ${bedDisplay}`;

    const { error: occBedErr } = await supabase
      .from("beds")
      .update({ status: "occupied" })
      .eq("id", bed.id);
    throwIfError(occBedErr, "Failed to reserve selected bed.");

    const { data: insertedTenant, error: tErr } = await supabase
      .from("tenants")
      .insert({
        owner_id: user.id,
        full_name: payload.full_name.trim(),
        phone: payload.phone.trim(),
        email: payload.email?.trim() || null,
        gender: payload.gender,
        date_of_birth: payload.date_of_birth || null,
        occupation: payload.occupation || null,
        company_or_college: payload.company_or_college || null,
        emergency_contact_name: payload.emergency_contact_name || null,
        emergency_contact_phone: payload.emergency_contact_phone || null,
        city: payload.city?.trim() || null,
        permanent_address: payload.permanent_address || null,
        room_id: room.id,
        bed_id: bed.id,
        room_snapshot: roomSnapshot,
        move_in_date: payload.move_in_date,
        monthly_rent: monthlyRent,
        security_deposit: securityDeposit,
        deposit_paid: payload.deposit_paid,
        status: "active",
        kyc_verified: false,
        police_verification_status: payload.police_verification_status || "pending",
        police_station: payload.police_station?.trim() || null,
        police_verification_number: payload.police_verification_number?.trim() || null,
        police_submitted_at: payload.police_submitted_at || null,
        police_verified_at: payload.police_verified_at || null,
        police_notes: payload.police_notes?.trim() || null,
        notes: payload.notes || null,
      })
      .select("id")
      .single();

    if (tErr || !insertedTenant) {
      await supabase.from("beds").update({ status: "available" }).eq("id", bed.id);
      throw new Error(tErr?.message || "Failed to register tenant.");
    }

    const tenantId = (insertedTenant as { id: number }).id;
    const billingMonth = payload.move_in_date.slice(0, 7);
    const paymentRows: Array<Record<string, unknown>> = [];

    if (securityDeposit > 0) {
      paymentRows.push({
        owner_id: user.id,
        tenant_id: tenantId,
        billing_month: billingMonth,
        payment_type: "deposit",
        amount_due: securityDeposit,
        amount_paid: payload.deposit_paid ? securityDeposit : 0,
        due_date: payload.move_in_date,
        payment_date: payload.deposit_paid ? payload.move_in_date : null,
        payment_method: payload.deposit_paid ? payload.payment_method || "upi" : null,
        status: payload.deposit_paid ? "paid" : "pending",
        notes: "Security deposit upon registration",
      });
    }

    paymentRows.push({
      owner_id: user.id,
      tenant_id: tenantId,
      billing_month: billingMonth,
      payment_type: "rent",
      amount_due: monthlyRent,
      amount_paid: payload.collect_initial_rent ? monthlyRent : 0,
      due_date: payload.move_in_date,
      payment_date: payload.collect_initial_rent ? payload.move_in_date : null,
      payment_method: payload.collect_initial_rent ? payload.payment_method || "upi" : null,
      status: payload.collect_initial_rent ? "paid" : "pending",
      notes: `Initial rent for ${billingMonth}`,
    });

    const { error: payErr } = await supabase.from("rent_payments").insert(paymentRows);
    throwIfError(payErr, "Tenant registered, but initial billing creation failed.");

    return api.getTenant(tenantId);
  },

  updateTenant: async (
    tenantId: number,
    payload: Partial<{
      full_name: string;
      phone: string;
      email: string;
      occupation: string;
      company_or_college: string;
      emergency_contact_name: string;
      emergency_contact_phone: string;
      city: string;
      permanent_address: string;
      monthly_rent: number;
      security_deposit: number;
      deposit_paid: boolean;
      status: "active" | "notice_period";
      kyc_verified: boolean;
      police_verification_status: PoliceVerificationStatus;
      police_station: string | null;
      police_verification_number: string | null;
      police_submitted_at: string | null;
      police_verified_at: string | null;
      police_notes: string | null;
      notes: string;
    }>
  ): Promise<Tenant> => {
    await requireAuthenticatedUser();
    const { error } = await supabase.from("tenants").update(payload).eq("id", tenantId);
    throwIfError(error, "Failed to update tenant.");
    return api.getTenant(tenantId);
  },

  transferTenant: async (
    tenantId: number,
    payload: {
      new_room_id: number;
      new_bed_id: number;
      update_rent_to_room_default: boolean;
    }
  ): Promise<Tenant> => {
    await requireAuthenticatedUser();
    const { data: tenantData, error: tErr } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .single();
    throwIfError(tErr, "Tenant not found.");
    const tenant = tenantData as RawTenant;
    if (tenant.status === "checked_out") {
      throw new Error("Cannot transfer a checked-out tenant.");
    }

    const [{ data: roomData, error: rErr }, { data: bedData, error: bErr }] = await Promise.all([
      supabase.from("rooms").select("*").eq("id", payload.new_room_id).single(),
      supabase.from("beds").select("*").eq("id", payload.new_bed_id).single(),
    ]);
    throwIfError(rErr, "Target room not found.");
    throwIfError(bErr, "Target bed not found.");
    const newRoom = roomData as RawRoom;
    const newBed = bedData as RawBed;

    if (newBed.room_id !== newRoom.id) {
      throw new Error("Target bed does not belong to target room.");
    }
    if (newBed.status !== "available") {
      throw new Error(
        `${newBed.bed_label} in Room ${newRoom.room_number} is currently ${newBed.status}.`
      );
    }

    if (tenant.bed_id !== null) {
      await supabase.from("beds").update({ status: "available" }).eq("id", tenant.bed_id);
    }
    const { error: occErr } = await supabase
      .from("beds")
      .update({ status: "occupied" })
      .eq("id", newBed.id);
    throwIfError(occErr, "Failed to occupy new bed.");

    const nextRent =
      newBed.monthly_rent !== null ? Number(newBed.monthly_rent) : Number(newRoom.monthly_rent);
    const newBedDisplay = newBed.bed_code
      ? `${newBed.bed_code} (${newBed.bed_label})`
      : newBed.bed_label;
    const updateBody: Record<string, unknown> = {
      room_id: newRoom.id,
      bed_id: newBed.id,
      room_snapshot: `Room ${newRoom.room_number} • ${newBedDisplay}`,
    };
    if (payload.update_rent_to_room_default) {
      updateBody.monthly_rent = nextRent;
    }

    const { error: upErr } = await supabase
      .from("tenants")
      .update(updateBody)
      .eq("id", tenantId);
    throwIfError(upErr, "Failed to update tenant assignment.");

    return api.getTenant(tenantId);
  },

  checkoutTenant: async (
    tenantId: number,
    payload: { move_out_date?: string; notes?: string }
  ): Promise<Tenant> => {
    await requireAuthenticatedUser();
    const { data: tenantData, error: tErr } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .single();
    throwIfError(tErr, "Tenant not found.");
    const tenant = tenantData as RawTenant;
    if (tenant.status === "checked_out") {
      throw new Error("Tenant is already checked out.");
    }

    if (tenant.bed_id !== null) {
      await supabase.from("beds").update({ status: "available" }).eq("id", tenant.bed_id);
    }

    const mergedNotes = payload.notes
      ? tenant.notes
        ? `${tenant.notes}\nCheckout: ${payload.notes}`.trim()
        : payload.notes
      : tenant.notes;

    const { error: upErr } = await supabase
      .from("tenants")
      .update({
        status: "checked_out",
        move_out_date: payload.move_out_date || getTodayISO(),
        room_id: null,
        bed_id: null,
        notes: mergedNotes,
      })
      .eq("id", tenantId);
    throwIfError(upErr, "Failed to check out tenant.");

    return api.getTenant(tenantId);
  },

  // Documents / KYC
  listDocuments: async (tenantId: number): Promise<TenantDocument[]> => {
    await requireAuthenticatedUser();
    const { data, error } = await supabase
      .from("tenant_documents")
      .select("id, tenant_id, doc_type, doc_number, file_name, content_type, file_size, uploaded_at")
      .eq("tenant_id", tenantId)
      .order("uploaded_at", { ascending: false });
    throwIfError(error, "Failed to load documents.");
    return (data || []) as TenantDocument[];
  },

  uploadDocument: async (
    tenantId: number,
    payload: { doc_type: DocType; doc_number?: string; file: File }
  ): Promise<TenantDocument> => {
    const user = await requireAuthenticatedUser();
    if (payload.file.size > MAX_UPLOAD_SIZE_BYTES) {
      throw new Error("File exceeds maximum allowed size of 10 MB.");
    }
    const dotIdx = payload.file.name.lastIndexOf(".");
    const ext = dotIdx >= 0 ? payload.file.name.slice(dotIdx).toLowerCase() : "";
    if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      throw new Error("Allowed file types: JPG, PNG, WEBP, or PDF.");
    }

    const safeFileName = payload.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `db/${tenantId}/${Date.now()}-${safeFileName}`;
    const dataUrl = await readFileAsDataUrl(payload.file);

    const { data: docRow, error: dbErr } = await supabase
      .from("tenant_documents")
      .insert({
        owner_id: user.id,
        tenant_id: tenantId,
        doc_type: payload.doc_type,
        doc_number: payload.doc_number?.trim() || null,
        file_name: payload.file.name,
        storage_path: storagePath,
        content_type: payload.file.type || "application/octet-stream",
        file_size: payload.file.size,
      })
      .select("id, tenant_id, doc_type, doc_number, file_name, content_type, file_size, uploaded_at")
      .single();

    throwIfError(dbErr, "Failed to save document metadata.");
    const createdDoc = docRow as TenantDocument;

    const { error: fileErr } = await supabase.from("tenant_document_files").insert({
      document_id: createdDoc.id,
      data_url: dataUrl,
    });

    if (fileErr) {
      await supabase.from("tenant_documents").delete().eq("id", createdDoc.id);
      throw new Error(fileErr.message || "Failed to store document file.");
    }

    return createdDoc;
  },

  deleteDocument: async (docId: number): Promise<void> => {
    await requireAuthenticatedUser();
    const { error: delErr } = await supabase.from("tenant_documents").delete().eq("id", docId);
    throwIfError(delErr, "Failed to delete document record.");
  },

  setKycStatus: async (tenantId: number, kyc_verified: boolean) => {
    await requireAuthenticatedUser();
    const { error } = await supabase
      .from("tenants")
      .update({ kyc_verified })
      .eq("id", tenantId);
    throwIfError(error, "Failed to update KYC status.");
    return { tenant_id: tenantId, kyc_verified };
  },

  getDocumentSignedUrl: async (docId: number): Promise<string> => {
    await requireAuthenticatedUser();
    const { data, error } = await supabase
      .from("tenant_document_files")
      .select("data_url")
      .eq("document_id", docId)
      .single();
    throwIfError(error, "Document file not found.");
    const row = data as { data_url?: string } | null;
    if (!row?.data_url) throw new Error("Document file not found.");
    return dataUrlToBlobUrl(row.data_url);
  },

  // Payments
  listPayments: async (params?: {
    billing_month?: string;
    status?: string;
    payment_type?: string;
    tenant_id?: number;
  }): Promise<RentPayment[]> => {
    await requireAuthenticatedUser();
    let query = supabase
      .from("rent_payments")
      .select("*")
      .order("billing_month", { ascending: false })
      .order("created_at", { ascending: false });

    if (params?.billing_month) query = query.eq("billing_month", params.billing_month);
    if (params?.status) query = query.eq("status", params.status);
    if (params?.payment_type) query = query.eq("payment_type", params.payment_type);
    if (params?.tenant_id !== undefined) query = query.eq("tenant_id", params.tenant_id);

    const [paymentsRes, tenantsRes, roomsRes, bedsRes] = await Promise.all([
      query,
      supabase.from("tenants").select("*"),
      supabase.from("rooms").select("*"),
      supabase
        .from("beds")
        .select("id, room_id, bed_code, bed_label, category_id, monthly_rent, status"),
    ]);

    throwIfError(paymentsRes.error, "Failed to load payments.");
    throwIfError(tenantsRes.error, "Failed to load tenants.");
    throwIfError(roomsRes.error, "Failed to load rooms.");
    throwIfError(bedsRes.error, "Failed to load beds.");

    const tenantById = new Map(((tenantsRes.data || []) as RawTenant[]).map((t) => [t.id, t]));
    const roomById = new Map(((roomsRes.data || []) as RawRoom[]).map((r) => [r.id, r]));
    const bedById = new Map(((bedsRes.data || []) as RawBed[]).map((b) => [b.id, b]));

    return hydratePayments(
      (paymentsRes.data || []) as RawPayment[],
      tenantById,
      roomById,
      bedById
    );
  },

  createPayment: async (payload: {
    tenant_id: number;
    billing_month: string;
    payment_type: PaymentType;
    amount_due: number;
    amount_paid: number;
    due_date?: string;
    payment_date?: string;
    payment_method?: PaymentMethod;
    reference_number?: string;
    notes?: string;
  }): Promise<RentPayment> => {
    const user = await requireAuthenticatedUser();
    const computedStatus = computePaymentStatus(
      payload.amount_due,
      payload.amount_paid,
      payload.due_date
    );
    const paymentDate =
      payload.amount_paid > 0 && !payload.payment_date
        ? getTodayISO()
        : payload.payment_date || null;

    const { data, error } = await supabase
      .from("rent_payments")
      .insert({
        owner_id: user.id,
        tenant_id: payload.tenant_id,
        billing_month: payload.billing_month,
        payment_type: payload.payment_type,
        amount_due: payload.amount_due,
        amount_paid: payload.amount_paid,
        due_date: payload.due_date || null,
        payment_date: paymentDate,
        payment_method: payload.payment_method || null,
        status: computedStatus,
        reference_number: payload.reference_number || null,
        notes: payload.notes || null,
      })
      .select("id")
      .single();
    throwIfError(error, "Failed to create payment.");

    if (payload.payment_type === "deposit" && computedStatus === "paid") {
      await supabase
        .from("tenants")
        .update({ deposit_paid: true })
        .eq("id", payload.tenant_id);
    }

    return api.getPayment((data as { id: number }).id);
  },

  generateMonthlyRent: async (payload: { billing_month: string; due_day?: number }) => {
    const user = await requireAuthenticatedUser();
    const dueDay = String(Math.min(28, Math.max(1, payload.due_day ?? 5))).padStart(2, "0");
    const dueDate = `${payload.billing_month}-${dueDay}`;

    const [tenantsRes, existingRes] = await Promise.all([
      supabase
        .from("tenants")
        .select("id, monthly_rent")
        .in("status", ["active", "notice_period"]),
      supabase
        .from("rent_payments")
        .select("tenant_id")
        .eq("billing_month", payload.billing_month)
        .eq("payment_type", "rent"),
    ]);

    throwIfError(tenantsRes.error, "Failed to load active tenants.");
    throwIfError(existingRes.error, "Failed to check existing monthly bills.");

    const existingSet = new Set(
      ((existingRes.data || []) as Array<{ tenant_id: number }>).map((r) => r.tenant_id)
    );
    const activeTenants = (tenantsRes.data || []) as Array<{
      id: number;
      monthly_rent: number | string;
    }>;

    const toInsert: Array<Record<string, unknown>> = [];
    let skippedCount = 0;

    for (const t of activeTenants) {
      if (existingSet.has(t.id)) {
        skippedCount += 1;
        continue;
      }
      toInsert.push({
        owner_id: user.id,
        tenant_id: t.id,
        billing_month: payload.billing_month,
        payment_type: "rent",
        amount_due: Number(t.monthly_rent),
        amount_paid: 0,
        due_date: dueDate,
        status: computePaymentStatus(Number(t.monthly_rent), 0, dueDate),
        notes: `Monthly rent for ${payload.billing_month}`,
      });
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase.from("rent_payments").insert(toInsert);
      throwIfError(insErr, "Failed to generate monthly rent bills.");
    }

    return {
      billing_month: payload.billing_month,
      created_count: toInsert.length,
      skipped_count: skippedCount,
    };
  },

  getPayment: async (paymentId: number): Promise<RentPayment> => {
    await requireAuthenticatedUser();
    const { data: pData, error: pErr } = await supabase
      .from("rent_payments")
      .select("*")
      .eq("id", paymentId)
      .single();
    throwIfError(pErr, "Payment record not found.");
    const p = pData as RawPayment;

    const { data: tData } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", p.tenant_id)
      .maybeSingle();
    const tenant = tData as RawTenant | null;

    const roomById = new Map<number, RawRoom>();
    const bedById = new Map<number, RawBed>();
    const tenantById = new Map<number, RawTenant>();
    if (tenant) {
      tenantById.set(tenant.id, tenant);
      const [rRes, bRes] = await Promise.all([
        tenant.room_id != null
          ? supabase.from("rooms").select("*").eq("id", tenant.room_id).maybeSingle()
          : Promise.resolve({ data: null }),
        tenant.bed_id != null
          ? supabase.from("beds").select("*").eq("id", tenant.bed_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      if (rRes.data) roomById.set((rRes.data as RawRoom).id, rRes.data as RawRoom);
      if (bRes.data) bedById.set((bRes.data as RawBed).id, bRes.data as RawBed);
    }

    return hydratePayments([p], tenantById, roomById, bedById)[0];
  },

  updatePayment: async (
    paymentId: number,
    payload: {
      amount_paid?: number;
      payment_date?: string;
      payment_method?: PaymentMethod;
      status?: PaymentStatus;
      reference_number?: string;
      notes?: string;
    }
  ): Promise<RentPayment> => {
    await requireAuthenticatedUser();
    const { data: existingData, error: fetchErr } = await supabase
      .from("rent_payments")
      .select("*")
      .eq("id", paymentId)
      .single();
    throwIfError(fetchErr, "Payment record not found.");
    const existing = existingData as RawPayment;

    const nextAmountPaid =
      payload.amount_paid !== undefined ? payload.amount_paid : Number(existing.amount_paid);
    const nextStatus =
      payload.status !== undefined
        ? payload.status
        : computePaymentStatus(Number(existing.amount_due), nextAmountPaid, existing.due_date);
    const nextPaymentDate =
      payload.payment_date !== undefined
        ? payload.payment_date
        : nextAmountPaid > 0 && !existing.payment_date
        ? getTodayISO()
        : existing.payment_date;

    const { error: upErr } = await supabase
      .from("rent_payments")
      .update({
        amount_paid: nextAmountPaid,
        payment_date: nextPaymentDate,
        payment_method:
          payload.payment_method !== undefined
            ? payload.payment_method
            : existing.payment_method,
        status: nextStatus,
        reference_number:
          payload.reference_number !== undefined
            ? payload.reference_number
            : existing.reference_number,
        notes: payload.notes !== undefined ? payload.notes : existing.notes,
      })
      .eq("id", paymentId);
    throwIfError(upErr, "Failed to update payment.");

    if (existing.payment_type === "deposit" && nextStatus === "paid") {
      await supabase
        .from("tenants")
        .update({ deposit_paid: true })
        .eq("id", existing.tenant_id);
    }

    return api.getPayment(paymentId);
  },

  // Settings
  getSettings: async (): Promise<PgSettings> => {
    const user = await requireAuthenticatedUser();
    const { data, error } = await supabase
      .from("pg_settings")
      .select("upi_id, payee_name, city")
      .eq("owner_id", user.id)
      .maybeSingle();
    throwIfError(error, "Failed to load settings.");
    if (!data) {
      return { upi_id: "", payee_name: "PGNest", city: null };
    }
    return data as PgSettings;
  },

  updateSettings: async (payload: Partial<PgSettings>): Promise<PgSettings> => {
    const user = await requireAuthenticatedUser();
    const existing = await api.getSettings();
    const clean: PgSettings = {
      upi_id: payload.upi_id !== undefined ? payload.upi_id.trim() : existing.upi_id,
      payee_name:
        payload.payee_name !== undefined
          ? payload.payee_name.trim() || "PGNest"
          : existing.payee_name,
      city:
        payload.city !== undefined
          ? payload.city?.trim() || null
          : existing.city ?? null,
    };
    const { data, error } = await supabase
      .from("pg_settings")
      .upsert(
        {
          owner_id: user.id,
          upi_id: clean.upi_id,
          payee_name: clean.payee_name,
          city: clean.city,
        },
        { onConflict: "owner_id" }
      )
      .select("upi_id, payee_name, city")
      .single();
    throwIfError(error, "Failed to save settings.");
    return data as PgSettings;
  },
};
