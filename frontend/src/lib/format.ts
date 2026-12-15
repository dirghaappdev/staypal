export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getCurrentMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function getTodayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export const DOC_TYPE_LABELS: Record<string, string> = {
  aadhaar: "Aadhaar Card",
  pan: "PAN Card",
  passport: "Passport",
  voter_id: "Voter ID",
  driving_license: "Driving License",
  police_verification: "Police Verification / NOC",
  photo: "Passport Photo",
  other: "Other ID",
};

export const SHARING_LABELS: Record<string, string> = {
  single: "Single Sharing",
  double: "Double Sharing",
  triple: "Triple Sharing",
  quad: "4-Bed Sharing",
  five: "5-Bed Sharing",
  custom: "Custom Sharing",
};

export const FLAT_TYPE_LABELS: Record<string, string> = {
  studio: "Studio",
  "1bhk": "1BHK",
  "2bhk": "2BHK",
  other: "Other",
};

export function getFlatTypeDisplay(
  flatType?: string | null,
  customLabel?: string | null
): string {
  if (flatType === "other" && customLabel && customLabel.trim()) {
    return customLabel.trim();
  }
  return FLAT_TYPE_LABELS[flatType || "other"] || "Other";
}
