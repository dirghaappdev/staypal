export type FlatType = "studio" | "1bhk" | "2bhk" | "other";
export type SharingType = "single" | "double" | "triple" | "quad" | "five" | "custom";
export type BedStatus = "available" | "occupied" | "maintenance";
export type TenantStatus = "active" | "notice_period" | "checked_out";
export type GenderType = "male" | "female" | "other";
export type DocType =
  | "aadhaar"
  | "pan"
  | "passport"
  | "voter_id"
  | "driving_license"
  | "police_verification"
  | "photo"
  | "other";
export type PoliceVerificationStatus = "pending" | "submitted" | "verified";
export type PaymentType = "rent" | "deposit" | "maintenance" | "other";
export type PaymentMethod = "upi" | "cash" | "bank_transfer" | "card" | "other";
export type PaymentStatus = "pending" | "partial" | "paid" | "overdue";

export interface BedTenantSummary {
  id: number;
  full_name: string;
  phone: string;
  status: string;
}

export interface BedCategory {
  id: number;
  code: string;
  name: string;
  description: string | null;
  default_rent: number;
  color: string;
  created_at: string;
}

export interface Bed {
  id: number;
  room_id: number;
  bed_code: string | null;
  bed_label: string;
  category_id: number | null;
  category_code?: string | null;
  category_name?: string | null;
  monthly_rent: number;
  status: BedStatus;
  occupant: BedTenantSummary | null;
}

export interface Room {
  id: number;
  room_number: string;
  floor: string;
  flat_type: FlatType;
  flat_type_label: string | null;
  sharing_type: SharingType;
  total_beds: number;
  monthly_rent: number;
  security_deposit: number;
  amenities: string[];
  notes: string | null;
  created_at: string;
  occupied_beds: number;
  available_beds: number;
  beds: Bed[];
}

export interface PgConfigBedInput {
  id?: number | null;
  bed_code?: string | null;
  bed_label: string;
  category_id?: number | null;
  monthly_rent: number;
}

export interface PgConfigFlatInput {
  id?: number | null;
  room_number: string;
  floor: string;
  flat_type: FlatType;
  flat_type_label?: string | null;
  security_deposit: number;
  amenities: string[];
  notes?: string | null;
  beds: PgConfigBedInput[];
}

export interface PgConfigSummary {
  total_floors: number;
  total_flats: number;
  total_beds: number;
  flats: Room[];
  categories: BedCategory[];
}

export interface Tenant {
  id: number;
  full_name: string;
  phone: string;
  email: string | null;
  gender: GenderType;
  date_of_birth: string | null;
  occupation: string | null;
  company_or_college: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  city?: string | null;
  permanent_address: string | null;
  room_id: number | null;
  bed_id: number | null;
  room_snapshot: string | null;
  room_number: string | null;
  bed_code?: string | null;
  bed_label: string | null;
  category_code?: string | null;
  category_name?: string | null;
  move_in_date: string;
  move_out_date: string | null;
  monthly_rent: number;
  security_deposit: number;
  deposit_paid: boolean;
  status: TenantStatus;
  kyc_verified: boolean;
  police_verification_status: PoliceVerificationStatus;
  police_station: string | null;
  police_verification_number: string | null;
  police_submitted_at: string | null;
  police_verified_at: string | null;
  police_notes: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  documents_count: number;
  pending_dues: number;
}

export interface TenantDocument {
  id: number;
  tenant_id: number;
  doc_type: DocType;
  doc_number: string | null;
  file_name: string;
  content_type: string;
  file_size: number;
  uploaded_at: string;
}

export interface RentPayment {
  id: number;
  tenant_id: number;
  tenant_name: string;
  tenant_phone: string;
  room_label: string | null;
  floor?: string | null;
  room_number?: string | null;
  billing_month: string;
  payment_type: PaymentType;
  amount_due: number;
  amount_paid: number;
  due_date: string | null;
  payment_date: string | null;
  payment_method: PaymentMethod | null;
  status: PaymentStatus;
  reference_number: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DashboardSummary {
  total_rooms: number;
  total_beds: number;
  occupied_beds: number;
  available_beds: number;
  maintenance_beds: number;
  occupancy_rate: number;
  active_tenants: number;
  notice_period_tenants: number;
  kyc_pending_tenants: number;
  current_month: string;
  collected_this_month: number;
  pending_dues_total: number;
  pending_dues_count: number;
  recent_tenants: Tenant[];
  pending_payments: RentPayment[];
}

export interface PgSettings {
  upi_id: string;
  payee_name: string;
  city?: string | null;
}
