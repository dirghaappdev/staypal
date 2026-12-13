"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BedDouble,
  Building2,
  CheckCircle2,
  Database,
  Layers,
  Lock,
  Minus,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { FLAT_TYPE_LABELS, formatINR } from "@/lib/format";
import type { BedCategory, BedStatus, BedTenantSummary, FlatType, Room } from "@/types";

interface DraftBedCategory {
  clientId: string;
  id: number | null;
  code: string;
  name: string;
  description: string;
  default_rent: number;
  color: string;
}

interface DraftBed {
  clientId: string;
  id: number | null;
  bed_code: string;
  bed_label: string;
  category_id: number | null;
  category_client_id: string | null;
  monthly_rent: number;
  status: BedStatus;
  occupant: BedTenantSummary | null;
}

interface DraftFlat {
  clientId: string;
  id: number | null;
  room_number: string;
  floor: string;
  flat_type: FlatType;
  flat_type_label: string;
  security_deposit: number;
  amenities: string[];
  notes: string;
  beds: DraftBed[];
}

const STARTER_CATEGORIES: Array<Omit<DraftBedCategory, "clientId" | "id">> = [
  {
    code: "A1",
    name: "Window AC Deluxe",
    description: "AC room corner window bed",
    default_rent: 8000,
    color: "teal",
  },
  {
    code: "B1",
    name: "Attached Bath Pod",
    description: "Bedroom bed with en-suite bath",
    default_rent: 7200,
    color: "indigo",
  },
  {
    code: "C1",
    name: "Balcony View",
    description: "Private balcony side bed",
    default_rent: 6800,
    color: "emerald",
  },
  {
    code: "D1",
    name: "Standard Hall",
    description: "Spacious hall sharing bed",
    default_rent: 6200,
    color: "amber",
  },
  {
    code: "E1",
    name: "Economy Twin",
    description: "Value sharing bed",
    default_rent: 5500,
    color: "slate",
  },
];

const CATEGORY_COLORS = ["teal", "indigo", "emerald", "amber", "rose", "slate"];

const FLAT_CATEGORY_PRESETS: Record<
  FlatType,
  { beds: number; rent: number; deposit: number; labels: string[] }
> = {
  studio: {
    beds: 2,
    rent: 7500,
    deposit: 15000,
    labels: ["Studio Bed 1", "Studio Bed 2"],
  },
  "1bhk": {
    beds: 3,
    rent: 6800,
    deposit: 13000,
    labels: ["Hall Bed 1", "Bedroom Bed 1", "Bedroom Bed 2"],
  },
  "2bhk": {
    beds: 5,
    rent: 6200,
    deposit: 12000,
    labels: ["Hall Bed 1", "Hall Bed 2", "Bedroom 1 Bed", "Bedroom 2 Bed", "Balcony Bed"],
  },
  other: {
    beds: 2,
    rent: 6000,
    deposit: 12000,
    labels: ["Bed 1", "Bed 2"],
  },
};

function makeClientId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function ordinalFloor(num: number): string {
  if (num === 0) return "Ground Floor";
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th Floor`;
  switch (num % 10) {
    case 1:
      return `${num}st Floor`;
    case 2:
      return `${num}nd Floor`;
    case 3:
      return `${num}rd Floor`;
    default:
      return `${num}th Floor`;
  }
}

function floorSortWeight(floor: string): number {
  const lower = floor.toLowerCase();
  if (lower.includes("ground")) return 0;
  const match = lower.match(/^(\d+)/);
  if (match) return Number(match[1]);
  return 999;
}

function sortFloors(floors: string[]): string[] {
  return [...floors].sort((a, b) => {
    const wa = floorSortWeight(a);
    const wb = floorSortWeight(b);
    if (wa !== wb) return wa - wb;
    return a.localeCompare(b);
  });
}

function defaultBedLabel(flatType: FlatType, index: number): string {
  const labels = FLAT_CATEGORY_PRESETS[flatType].labels;
  if (index < labels.length) return labels[index];
  return `Bed ${index + 1}`;
}

function floorPrefix(floor: string): string {
  const lower = floor.toLowerCase();
  if (lower.includes("ground")) return "G";
  const match = floor.match(/^(\d+)/);
  if (match) return match[1];
  const letters = floor.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase();
  return letters || "F";
}

function nextFlatNumber(floor: string, existingNumbers: Set<string>): string {
  const prefix = floorPrefix(floor);
  let seq = 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(2, "0")}`;
    if (!existingNumbers.has(candidate)) return candidate;
    seq += 1;
  }
}

function buildUniqueBedCode(
  roomNumber: string,
  categoryCode: string | null | undefined,
  index: number,
  usedCodes: Set<string>
): string {
  const cat = (categoryCode || "B").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  let seq = index + 1;
  while (true) {
    const candidate = `${roomNumber}-${cat}-${seq}`.toUpperCase();
    if (!usedCodes.has(candidate)) {
      usedCodes.add(candidate);
      return candidate;
    }
    seq += 1;
  }
}

function dbCatToDraft(c: BedCategory): DraftBedCategory {
  return {
    clientId: `cat-${c.id}`,
    id: c.id,
    code: c.code,
    name: c.name,
    description: c.description || "",
    default_rent: c.default_rent,
    color: c.color || "teal",
  };
}

function roomToDraftFlat(room: Room, catById: Map<number, DraftBedCategory>): DraftFlat {
  return {
    clientId: `room-${room.id}`,
    id: room.id,
    room_number: room.room_number,
    floor: room.floor,
    flat_type: room.flat_type || "other",
    flat_type_label: room.flat_type_label || "",
    security_deposit: room.security_deposit,
    amenities: room.amenities || [],
    notes: room.notes || "",
    beds: room.beds.map((b, idx) => {
      const cat = b.category_id != null ? catById.get(b.category_id) : undefined;
      return {
        clientId: `bed-${b.id}`,
        id: b.id,
        bed_code: b.bed_code || `${room.room_number}-B${idx + 1}`,
        bed_label: b.bed_label,
        category_id: b.category_id ?? null,
        category_client_id: cat?.clientId ?? null,
        monthly_rent: b.monthly_rent,
        status: b.status,
        occupant: b.occupant,
      };
    }),
  };
}

function ConfigurePgContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isInitialSetupFlow = searchParams.get("setup") === "1";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingCategories, setSavingCategories] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Step 1: Bed Categories
  const [categories, setCategories] = useState<DraftBedCategory[]>([]);
  const [deletedCategoryIds, setDeletedCategoryIds] = useState<number[]>([]);
  const [categoriesDirty, setCategoriesDirty] = useState(false);

  // Step 2: Floors & Flats per Floor
  const [floorCount, setFloorCount] = useState<number>(2);
  const [includeGroundFloor, setIncludeGroundFloor] = useState<boolean>(false);
  const [selectedFloors, setSelectedFloors] = useState<string[]>(["1st Floor", "2nd Floor"]);
  const [customFloorInput, setCustomFloorInput] = useState("");
  const [activeFloorTab, setActiveFloorTab] = useState<string>("all");

  const [flatsPerFloor, setFlatsPerFloor] = useState<number>(2);
  const [generatorCategory, setGeneratorCategory] = useState<FlatType>("2bhk");
  const [generatorCustomLabel, setGeneratorCustomLabel] = useState("");
  const [generatorBedsPerFlat, setGeneratorBedsPerFlat] = useState<number>(4);
  const [generatorBedCategoryClientId, setGeneratorBedCategoryClientId] = useState<string>("auto");
  const [generatorDeposit, setGeneratorDeposit] = useState<number>(12000);

  // Step 3: Flats & Beds
  const [flats, setFlats] = useState<DraftFlat[]>([]);
  const [deletedFlatIds, setDeletedFlatIds] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);
  const [bulkRentInputs, setBulkRentInputs] = useState<Record<string, string>>({});

  const loadConfig = useCallback(async () => {
    try {
      setError(null);
      const data = await api.getPgConfig();

      let loadedCats: DraftBedCategory[] = data.categories.map(dbCatToDraft);
      let catsAreDirty = false;
      if (loadedCats.length === 0) {
        loadedCats = STARTER_CATEGORIES.map((c) => ({
          ...c,
          clientId: makeClientId(),
          id: null,
        }));
        catsAreDirty = true;
      }
      setCategories(loadedCats);
      setDeletedCategoryIds([]);
      setCategoriesDirty(catsAreDirty);

      const catById = new Map<number, DraftBedCategory>();
      for (const c of loadedCats) {
        if (c.id != null) catById.set(c.id, c);
      }

      const loadedFlats = data.flats.map((r) => roomToDraftFlat(r, catById));
      setFlats(loadedFlats);
      setDeletedFlatIds([]);
      setDirty(false);

      const existingFloors = sortFloors(Array.from(new Set(loadedFlats.map((f) => f.floor))));
      if (existingFloors.length > 0) {
        setSelectedFloors(existingFloors);
        setFloorCount(existingFloors.length);
        setIncludeGroundFloor(existingFloors.some((f) => f.toLowerCase().includes("ground")));
        setFlatsPerFloor(Math.max(1, Math.round(loadedFlats.length / existingFloors.length)));
      } else {
        setSelectedFloors(["1st Floor", "2nd Floor"]);
        setFloorCount(2);
        setIncludeGroundFloor(false);
        setFlatsPerFloor(2);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load PG configuration.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const applyFloorCountSelection = (nextCount: number, withGround: boolean) => {
    const clamped = Math.max(1, Math.min(15, nextCount));
    setFloorCount(clamped);
    setIncludeGroundFloor(withGround);

    const generated: string[] = [];
    for (let i = 0; i < clamped; i += 1) {
      generated.push(ordinalFloor(withGround ? i : i + 1));
    }

    // Preserve any floors that already have flats
    const floorsWithFlats = flats.map((f) => f.floor);
    setSelectedFloors(sortFloors(Array.from(new Set([...generated, ...floorsWithFlats]))));
  };

  const toggleFloor = (floorName: string) => {
    const hasFlatsOnFloor = flats.some((f) => f.floor === floorName);
    if (selectedFloors.includes(floorName)) {
      if (hasFlatsOnFloor) {
        setError(`Remove flats on "${floorName}" first before unselecting that floor.`);
        return;
      }
      if (selectedFloors.length <= 1) {
        setError("At least one floor must be selected.");
        return;
      }
      setSelectedFloors((prev) => prev.filter((f) => f !== floorName));
      if (activeFloorTab === floorName) setActiveFloorTab("all");
    } else {
      setError(null);
      setSelectedFloors((prev) => sortFloors([...prev, floorName]));
    }
  };

  const handleAddCustomFloor = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customFloorInput.trim();
    if (!trimmed) return;
    if (!selectedFloors.includes(trimmed)) {
      setSelectedFloors((prev) => sortFloors([...prev, trimmed]));
    }
    setCustomFloorInput("");
  };

  // Bed Category Handlers
  const handleAddCategory = () => {
    const nextIdx = categories.length;
    const letter = String.fromCharCode(65 + (nextIdx % 26));
    const code = `${letter}1`;
    setCategories((prev) => [
      ...prev,
      {
        clientId: makeClientId(),
        id: null,
        code,
        name: `Category ${code}`,
        description: "",
        default_rent: 6500,
        color: CATEGORY_COLORS[nextIdx % CATEGORY_COLORS.length],
      },
    ]);
    setCategoriesDirty(true);
    setSuccessMsg(null);
  };

  const handleUpdateCategory = (
    clientId: string,
    patch: Partial<DraftBedCategory>
  ) => {
    setCategories((prev) =>
      prev.map((c) => (c.clientId === clientId ? { ...c, ...patch } : c))
    );
    setCategoriesDirty(true);
    setSuccessMsg(null);
  };

  const handleRemoveCategory = (clientId: string) => {
    const target = categories.find((c) => c.clientId === clientId);
    if (!target) return;
    if (categories.length <= 1) {
      setError("Keep at least 1 bed category.");
      return;
    }
    if (target.id != null) {
      setDeletedCategoryIds((prev) => [...prev, target.id as number]);
    }
    setCategories((prev) => prev.filter((c) => c.clientId !== clientId));
    // Unlink any draft beds pointing to this category
    setFlats((prev) =>
      prev.map((f) => ({
        ...f,
        beds: f.beds.map((b) =>
          b.category_client_id === clientId
            ? { ...b, category_client_id: null, category_id: null }
            : b
        ),
      }))
    );
    setCategoriesDirty(true);
  };

  const persistCategories = async (): Promise<DraftBedCategory[]> => {
    const saved = await api.saveBedCategoriesBulk(
      categories.map((c) => ({
        id: c.id,
        code: c.code.trim().toUpperCase(),
        name: c.name.trim(),
        description: c.description.trim() || null,
        default_rent: Number(c.default_rent),
        color: c.color,
      })),
      deletedCategoryIds
    );

    const nextDrafts = saved.map(dbCatToDraft);
    // Map old clientId -> new DB id/clientId by code so draft beds stay linked
    const byCode = new Map(nextDrafts.map((c) => [c.code.toUpperCase(), c]));
    const oldClientToCode = new Map(
      categories.map((c) => [c.clientId, c.code.trim().toUpperCase()])
    );

    setCategories(nextDrafts);
    setDeletedCategoryIds([]);
    setCategoriesDirty(false);

    setFlats((prev) =>
      prev.map((f) => ({
        ...f,
        beds: f.beds.map((b) => {
          const oldCode = b.category_client_id
            ? oldClientToCode.get(b.category_client_id)
            : null;
          const matched = oldCode ? byCode.get(oldCode) : undefined;
          if (!matched) return b;
          return {
            ...b,
            category_id: matched.id,
            category_client_id: matched.clientId,
          };
        }),
      }))
    );

    return nextDrafts;
  };

  const handleSaveCategoriesOnly = async () => {
    setError(null);
    setSuccessMsg(null);
    try {
      setSavingCategories(true);
      const saved = await persistCategories();
      setSuccessMsg(`Saved ${saved.length} bed categories.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save bed categories.");
    } finally {
      setSavingCategories(false);
    }
  };

  const handleGeneratorCategoryChange = (cat: FlatType) => {
    setGeneratorCategory(cat);
    const preset = FLAT_CATEGORY_PRESETS[cat];
    setGeneratorBedsPerFlat(preset.beds);
    setGeneratorDeposit(preset.deposit);
  };

  const collectUsedBedCodes = (sourceFlats: DraftFlat[]): Set<string> => {
    const used = new Set<string>();
    for (const f of sourceFlats) {
      for (const b of f.beds) {
        if (b.bed_code.trim()) used.add(b.bed_code.trim().toUpperCase());
      }
    }
    return used;
  };

  const createDraftFlat = (
    floor: string,
    existingNumbers: Set<string>,
    usedBedCodes: Set<string>
  ): DraftFlat => {
    const flatType = generatorCategory;
    const bedsCount = Math.max(1, Math.min(20, generatorBedsPerFlat || 1));
    const deposit = Math.max(0, generatorDeposit || 0);
    const roomNum = nextFlatNumber(floor, existingNumbers);
    existingNumbers.add(roomNum);

    const beds: DraftBed[] = Array.from({ length: bedsCount }, (_, idx) => {
      const chosenCat =
        generatorBedCategoryClientId === "auto"
          ? categories[idx % Math.max(1, categories.length)]
          : categories.find((c) => c.clientId === generatorBedCategoryClientId) ||
            categories[0];

      const catCode = chosenCat?.code || "B";
      const rent = chosenCat?.default_rent || FLAT_CATEGORY_PRESETS[flatType].rent;
      return {
        clientId: makeClientId(),
        id: null,
        bed_code: buildUniqueBedCode(roomNum, catCode, idx, usedBedCodes),
        bed_label: defaultBedLabel(flatType, idx),
        category_id: chosenCat?.id ?? null,
        category_client_id: chosenCat?.clientId ?? null,
        monthly_rent: rent,
        status: "available",
        occupant: null,
      };
    });

    return {
      clientId: makeClientId(),
      id: null,
      room_number: roomNum,
      floor,
      flat_type: flatType,
      flat_type_label: flatType === "other" ? generatorCustomLabel : "",
      security_deposit: deposit,
      amenities: ["WiFi", "Wardrobe"],
      notes: "",
      beds,
    };
  };

  const handleGenerateLayout = () => {
    setError(null);
    setSuccessMsg(null);
    if (selectedFloors.length === 0) {
      setError("Please select at least one floor first.");
      return;
    }

    const perFloorTarget = Math.max(1, Math.min(25, Number(flatsPerFloor) || 1));
    const workingFlats = [...flats];
    const newlyDeletedIds = [...deletedFlatIds];
    const existingNumbers = new Set(workingFlats.map((f) => f.room_number.trim()));
    const usedBedCodes = collectUsedBedCodes(workingFlats);

    for (const fl of selectedFloors) {
      const onFloor = workingFlats.filter((f) => f.floor === fl);
      if (onFloor.length < perFloorTarget) {
        const needed = perFloorTarget - onFloor.length;
        for (let i = 0; i < needed; i += 1) {
          workingFlats.push(createDraftFlat(fl, existingNumbers, usedBedCodes));
        }
      } else if (onFloor.length > perFloorTarget) {
        let toTrim = onFloor.length - perFloorTarget;
        for (let i = workingFlats.length - 1; i >= 0 && toTrim > 0; i -= 1) {
          const candidate = workingFlats[i];
          if (
            candidate.floor === fl &&
            !candidate.beds.some((b) => b.status === "occupied")
          ) {
            if (candidate.id !== null) newlyDeletedIds.push(candidate.id);
            workingFlats.splice(i, 1);
            toTrim -= 1;
          }
        }
      }
    }

    setFlats(workingFlats);
    setDeletedFlatIds(newlyDeletedIds);
    setDirty(true);
  };

  const handleAddSingleFlat = (floor: string) => {
    setError(null);
    setSuccessMsg(null);
    const existingNumbers = new Set(flats.map((f) => f.room_number.trim()));
    const usedBedCodes = collectUsedBedCodes(flats);
    const created = createDraftFlat(floor, existingNumbers, usedBedCodes);
    setFlats((prev) => [...prev, created]);
    setDirty(true);
  };

  const handleRemoveFlat = (clientId: string) => {
    const target = flats.find((f) => f.clientId === clientId);
    if (!target) return;
    if (target.beds.some((b) => b.status === "occupied")) {
      setError(`Cannot remove Flat ${target.room_number} while it has occupied beds.`);
      return;
    }
    setError(null);
    if (target.id !== null) {
      setDeletedFlatIds((prev) => [...prev, target.id as number]);
    }
    setFlats((prev) => prev.filter((f) => f.clientId !== clientId));
    setDirty(true);
  };

  const updateFlat = (clientId: string, updater: (flat: DraftFlat) => DraftFlat) => {
    setError(null);
    setSuccessMsg(null);
    setFlats((prev) => prev.map((f) => (f.clientId === clientId ? updater(f) : f)));
    setDirty(true);
  };

  const handleChangeFlatBedCount = (clientId: string, nextCount: number) => {
    const clamped = Math.max(1, Math.min(20, nextCount));
    const flat = flats.find((f) => f.clientId === clientId);
    if (!flat || clamped === flat.beds.length) return;

    if (clamped > flat.beds.length) {
      const usedCodes = collectUsedBedCodes(flats);
      const added: DraftBed[] = [];
      for (let idx = flat.beds.length; idx < clamped; idx += 1) {
        const chosenCat = categories[idx % Math.max(1, categories.length)];
        added.push({
          clientId: makeClientId(),
          id: null,
          bed_code: buildUniqueBedCode(flat.room_number, chosenCat?.code, idx, usedCodes),
          bed_label: defaultBedLabel(flat.flat_type, idx),
          category_id: chosenCat?.id ?? null,
          category_client_id: chosenCat?.clientId ?? null,
          monthly_rent: chosenCat?.default_rent || FLAT_CATEGORY_PRESETS[flat.flat_type].rent,
          status: "available",
          occupant: null,
        });
      }
      updateFlat(clientId, (f) => ({ ...f, beds: [...f.beds, ...added] }));
    } else {
      const nextBeds = [...flat.beds];
      let toDrop = flat.beds.length - clamped;
      for (let i = nextBeds.length - 1; i >= 0 && toDrop > 0; i -= 1) {
        if (nextBeds[i].status !== "occupied") {
          nextBeds.splice(i, 1);
          toDrop -= 1;
        }
      }
      if (toDrop > 0) {
        setError(`Cannot reduce beds below occupied count in Flat ${flat.room_number}.`);
        return;
      }
      updateFlat(clientId, (f) => ({ ...f, beds: nextBeds }));
    }
  };

  const handleBedCategoryChange = (
    flatClientId: string,
    bedClientId: string,
    nextCategoryClientId: string
  ) => {
    const cat = categories.find((c) => c.clientId === nextCategoryClientId) || null;
    updateFlat(flatClientId, (f) => ({
      ...f,
      beds: f.beds.map((b) =>
        b.clientId === bedClientId
          ? {
              ...b,
              category_id: cat?.id ?? null,
              category_client_id: cat?.clientId ?? null,
              monthly_rent: cat ? cat.default_rent : b.monthly_rent,
            }
          : b
      ),
    }));
  };

  const handleRemoveSingleBed = (flatClientId: string, bedClientId: string) => {
    const flat = flats.find((f) => f.clientId === flatClientId);
    if (!flat) return;
    if (flat.beds.length <= 1) {
      setError(`Flat ${flat.room_number} must have at least 1 bed.`);
      return;
    }
    const bed = flat.beds.find((b) => b.clientId === bedClientId);
    if (bed?.status === "occupied") {
      setError(`Bed "${bed.bed_label}" is occupied and cannot be removed.`);
      return;
    }
    updateFlat(flatClientId, (f) => ({
      ...f,
      beds: f.beds.filter((b) => b.clientId !== bedClientId),
    }));
  };

  const handleApplyUniformRentToFlat = (flatClientId: string) => {
    const raw = bulkRentInputs[flatClientId];
    const amount = Number(raw);
    if (!amount || amount <= 0) {
      setError("Enter a valid monthly charge above ₹0 to apply to all beds.");
      return;
    }
    updateFlat(flatClientId, (f) => ({
      ...f,
      beds: f.beds.map((b) => ({ ...b, monthly_rent: amount })),
    }));
  };

  const handleSaveConfiguration = async () => {
    setError(null);
    setSuccessMsg(null);

    if (flats.length === 0) {
      setError(
        "Generate or add at least one room/flat before saving PG configuration."
      );
      return;
    }

    const seenNumbers = new Set<string>();
    const seenBedCodes = new Set<string>();

    for (const flat of flats) {
      const num = flat.room_number.trim();
      if (!num) {
        setError("Every flat/room must have a room number.");
        return;
      }
      if (seenNumbers.has(num)) {
        setError(`Duplicate flat/room number "${num}". Each number must be unique.`);
        return;
      }
      seenNumbers.add(num);

      if (flat.beds.length === 0) {
        setError(`Room ${num} must have at least 1 bed.`);
        return;
      }
      for (const bed of flat.beds) {
        const code = bed.bed_code.trim().toUpperCase();
        if (!code) {
          setError(`Every bed in Room ${num} needs a unique Bed ID.`);
          return;
        }
        if (seenBedCodes.has(code)) {
          setError(
            `Duplicate Bed ID "${code}". Every bed across the entire PG must have a distinct Bed ID.`
          );
          return;
        }
        seenBedCodes.add(code);

        if (!bed.bed_label.trim()) {
          setError(`Bed ${code} in Room ${num} needs a bed name/label.`);
          return;
        }
        if (!bed.monthly_rent || bed.monthly_rent <= 0) {
          setError(`Set a valid monthly charge (> ₹0) for Bed ${code}.`);
          return;
        }
      }
    }

    try {
      setSaving(true);
      let activeCats = categories;
      if (categoriesDirty || categories.some((c) => c.id == null)) {
        activeCats = await persistCategories();
      }
      const catByClientId = new Map(activeCats.map((c) => [c.clientId, c]));
      const catByCode = new Map(activeCats.map((c) => [c.code.toUpperCase(), c]));
      const oldClientToCode = new Map(
        categories.map((c) => [c.clientId, c.code.trim().toUpperCase()])
      );

      const saved = await api.applyPgConfig({
        flats: flats.map((f) => ({
          id: f.id,
          room_number: f.room_number.trim(),
          floor: f.floor.trim(),
          flat_type: f.flat_type,
          flat_type_label:
            f.flat_type === "other" && f.flat_type_label.trim()
              ? f.flat_type_label.trim()
              : null,
          security_deposit: Number(f.security_deposit || 0),
          amenities: f.amenities,
          notes: f.notes.trim() || null,
          beds: f.beds.map((b) => {
            const matchedCat =
              (b.category_client_id && catByClientId.get(b.category_client_id)) ||
              (b.category_client_id &&
                oldClientToCode.get(b.category_client_id) &&
                catByCode.get(oldClientToCode.get(b.category_client_id)!)) ||
              null;
            return {
              id: b.id,
              bed_code: b.bed_code.trim().toUpperCase(),
              bed_label: b.bed_label.trim(),
              category_id: matchedCat?.id ?? b.category_id ?? null,
              monthly_rent: Number(b.monthly_rent),
            };
          }),
        })),
        deleted_flat_ids: deletedFlatIds,
      });

      const refreshedCats = saved.categories.map(dbCatToDraft);
      const refreshedCatById = new Map<number, DraftBedCategory>();
      for (const c of refreshedCats) {
        if (c.id != null) refreshedCatById.set(c.id, c);
      }

      setCategories(refreshedCats);
      setDeletedCategoryIds([]);
      setCategoriesDirty(false);

      const refreshedFlats = saved.flats.map((r) => roomToDraftFlat(r, refreshedCatById));
      setFlats(refreshedFlats);
      setDeletedFlatIds([]);
      setDirty(false);
      setSelectedFloors(
        sortFloors(
          Array.from(new Set([...selectedFloors, ...refreshedFlats.map((r) => r.floor)]))
        )
      );
      setSuccessMsg(
        `PG setup saved! ${saved.total_flats} flats, ${saved.total_beds} unique beds across ${saved.total_floors} floors.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save PG configuration.");
    } finally {
      setSaving(false);
    }
  };

  const handleSeedDemo = async () => {
    try {
      setSeedingDemo(true);
      setError(null);
      await api.seedDemoData();
      router.push("/rooms");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load demo data.");
    } finally {
      setSeedingDemo(false);
    }
  };

  const allAvailableFloors = useMemo(() => {
    const preset = Array.from({ length: 9 }, (_, i) => ordinalFloor(i));
    return sortFloors(Array.from(new Set([...preset, ...selectedFloors])));
  }, [selectedFloors]);

  const totalBedsCount = useMemo(
    () => flats.reduce((sum, f) => sum + f.beds.length, 0),
    [flats]
  );

  const potentialMonthlyRevenue = useMemo(
    () =>
      flats.reduce(
        (sum, f) => sum + f.beds.reduce((bSum, b) => bSum + Number(b.monthly_rent || 0), 0),
        0
      ),
    [flats]
  );

  const visibleFloors = useMemo(() => {
    const base = sortFloors(
      Array.from(new Set([...selectedFloors, ...flats.map((f) => f.floor)]))
    );
    if (activeFloorTab === "all") return base;
    return base.filter((fl) => fl === activeFloorTab);
  }, [selectedFloors, flats, activeFloorTab]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-12">
      {/* Initial Setup Banner when PG has no rooms yet */}
      {(flats.length === 0 || isInitialSetupFlow) && (
        <div className="rounded-3xl bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 p-5 text-white shadow-md">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
                Initial PG Setup Wizard
              </span>
              <h1 className="mt-2 text-xl font-bold tracking-tight sm:text-2xl">
                Set Up Your PG Structure
              </h1>
              <p className="mt-1 max-w-xl text-xs text-teal-100/90">
                1) Create catchy Bed Categories (A1, B1, C1...) → 2) Set Floors &amp; Rooms per
                floor → 3) Assign unique Bed IDs &amp; individual charges per bed.
              </p>
            </div>
            {flats.length === 0 && (
              <button
                type="button"
                onClick={handleSeedDemo}
                disabled={seedingDemo}
                className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/25"
              >
                <Database className="h-4 w-4" />
                {seedingDemo ? "Loading Demo..." : "Or Load Demo PG"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-teal-700" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Setup &amp; Configure PG
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Bed categories, floors, rooms per floor, unique Bed IDs, and per-bed charges.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {flats.length > 0 && (
            <Link href="/rooms" className="btn-secondary text-xs">
              View Rooms
            </Link>
          )}
          <button
            type="button"
            onClick={handleSaveConfiguration}
            disabled={saving}
            className="btn-primary text-xs sm:text-sm"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : dirty || categoriesDirty ? "Save Setup" : "Save Configuration"}
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Bed Categories</p>
          <p className="mt-0.5 font-mono text-xl font-bold text-teal-700">
            {categories.length}
          </p>
        </div>
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Floors</p>
          <p className="mt-0.5 font-mono text-xl font-bold text-slate-900">
            {selectedFloors.length}
          </p>
        </div>
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">
            Rooms / Unique Beds
          </p>
          <p className="mt-0.5 font-mono text-xl font-bold text-indigo-700">
            {flats.length} / {totalBedsCount}
          </p>
        </div>
        <div className="app-card px-3.5 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Monthly Capacity</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-emerald-700">
            {formatINR(potentialMonthlyRevenue)}
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
          <Link href="/rooms" className="font-bold text-emerald-900 underline">
            Go to Rooms &amp; Beds →
          </Link>
        </div>
      )}

      {/* STEP 1: Create Bed Categories Before Adding Beds */}
      <section className="app-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-teal-700" />
              <h3 className="text-sm font-bold text-slate-900">
                Step 1: Bed Categories (Create before adding beds)
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Define 5, 6, 7+ catchy categories like A1, B1, C1 with default monthly charges.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddCategory}
              className="btn-secondary min-h-[38px] px-3 py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Category
            </button>
            <button
              type="button"
              onClick={handleSaveCategoriesOnly}
              disabled={savingCategories}
              className="btn-primary min-h-[38px] px-3 py-1.5 text-xs"
            >
              {savingCategories ? "Saving..." : "Save Categories"}
            </button>
          </div>
        </div>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <div
              key={cat.clientId}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  value={cat.code}
                  onChange={(e) =>
                    handleUpdateCategory(cat.clientId, {
                      code: e.target.value.toUpperCase().slice(0, 10),
                    })
                  }
                  placeholder="A1"
                  aria-label="Category code"
                  className="w-20 rounded-xl border border-teal-200 bg-white px-2.5 py-1.5 text-center font-mono text-xs font-bold uppercase text-teal-800 focus:border-teal-600 focus:outline-none"
                />
                <div className="flex items-center gap-1">
                  <span className="text-xs font-semibold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={100}
                    value={cat.default_rent}
                    onChange={(e) =>
                      handleUpdateCategory(cat.clientId, {
                        default_rent: Number(e.target.value || 0),
                      })
                    }
                    aria-label="Category default monthly charge"
                    className="w-24 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveCategory(cat.clientId)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Delete category"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <input
                value={cat.name}
                onChange={(e) =>
                  handleUpdateCategory(cat.clientId, { name: e.target.value })
                }
                placeholder="Catchy name (e.g. Window AC Deluxe)"
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
              />
              <input
                value={cat.description}
                onChange={(e) =>
                  handleUpdateCategory(cat.clientId, { description: e.target.value })
                }
                placeholder="Short note (optional)"
                className="mt-1.5 w-full rounded-xl border border-transparent bg-white/70 px-2.5 py-1 text-[11px] text-slate-600 focus:border-slate-200 focus:bg-white focus:outline-none"
              />
            </div>
          ))}
        </div>
      </section>

      {/* STEP 2: Floors & Flats / Rooms per Floor */}
      <section className="app-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Step 2: Floors, Rooms per Floor &amp; Beds per Room
            </h3>
          </div>
          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
            {selectedFloors.length} floors
          </span>
        </div>

        {/* Number of Floors + Ground Floor Toggle */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
            <label className="block text-xs font-semibold text-slate-700">
              Number of Floors
            </label>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyFloorCountSelection(floorCount - 1, includeGroundFloor)}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-100"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="number"
                min={1}
                max={15}
                value={floorCount}
                onChange={(e) =>
                  applyFloorCountSelection(Number(e.target.value || 1), includeGroundFloor)
                }
                className="input-field min-h-[38px] py-1 text-center font-mono font-bold"
              />
              <button
                type="button"
                onClick={() => applyFloorCountSelection(floorCount + 1, includeGroundFloor)}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <label className="mt-2.5 flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={includeGroundFloor}
                onChange={(e) => applyFloorCountSelection(floorCount, e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              Include Ground Floor
            </label>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3 sm:col-span-2">
            <p className="text-xs font-semibold text-slate-700">Active Floors</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {allAvailableFloors.map((floorName) => {
                const selected = selectedFloors.includes(floorName);
                const flatCount = flats.filter((f) => f.floor === floorName).length;
                return (
                  <button
                    key={floorName}
                    type="button"
                    onClick={() => toggleFloor(floorName)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition active:scale-95 ${
                      selected
                        ? "border-teal-700 bg-teal-700 text-white shadow-sm"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <span>{floorName}</span>
                    {flatCount > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          selected ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {flatCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleAddCustomFloor} className="mt-2.5 flex gap-2 sm:max-w-sm">
              <input
                value={customFloorInput}
                onChange={(e) => setCustomFloorInput(e.target.value)}
                placeholder="Add custom floor (e.g. Terrace)"
                className="input-field min-h-[36px] bg-white py-1 text-xs"
              />
              <button type="submit" className="btn-secondary min-h-[36px] shrink-0 px-3 text-xs">
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>
          </div>
        </div>

        {/* Rooms per Floor & Beds per Room Generator */}
        <div className="rounded-2xl border border-teal-100 bg-teal-50/40 p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-teal-900">
            <Sparkles className="h-4 w-4 text-teal-700" />
            <span>Rooms per Floor &amp; Beds per Room Generator</span>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Flats / Rooms per Floor
              </label>
              <input
                type="number"
                min={1}
                max={25}
                value={flatsPerFloor}
                onChange={(e) => setFlatsPerFloor(Number(e.target.value))}
                className="input-field bg-white font-mono"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Flat / Room Type
              </label>
              <select
                value={generatorCategory}
                onChange={(e) => handleGeneratorCategoryChange(e.target.value as FlatType)}
                className="input-field bg-white"
              >
                <option value="studio">Studio</option>
                <option value="1bhk">1BHK</option>
                <option value="2bhk">2BHK</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Beds per Room
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={generatorBedsPerFlat}
                onChange={(e) => setGeneratorBedsPerFlat(Number(e.target.value))}
                className="input-field bg-white font-mono"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Bed Category
              </label>
              <select
                value={generatorBedCategoryClientId}
                onChange={(e) => setGeneratorBedCategoryClientId(e.target.value)}
                className="input-field bg-white"
              >
                <option value="auto">Rotate Categories (A1, B1...)</option>
                {categories.map((c) => (
                  <option key={c.clientId} value={c.clientId}>
                    {c.code} — {c.name} ({formatINR(c.default_rent)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Deposit (₹)
              </label>
              <input
                type="number"
                min={0}
                value={generatorDeposit}
                onChange={(e) => setGeneratorDeposit(Number(e.target.value))}
                className="input-field bg-white font-mono"
              />
            </div>
          </div>

          {generatorCategory === "other" && (
            <div className="mt-3 sm:max-w-xs">
              <input
                value={generatorCustomLabel}
                onChange={(e) => setGeneratorCustomLabel(e.target.value)}
                placeholder="Custom flat type (e.g. 3BHK, Dorm)"
                className="input-field bg-white text-xs"
              />
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-600">
              Generates {selectedFloors.length * Math.max(1, flatsPerFloor)} rooms across{" "}
              {selectedFloors.length} floor{selectedFloors.length === 1 ? "" : "s"} with unique
              Bed IDs (e.g. <span className="font-mono font-semibold">101-A1-1</span>).
            </p>
            <button
              type="button"
              onClick={handleGenerateLayout}
              className="btn-primary text-xs"
            >
              <Building2 className="h-4 w-4" />
              Generate {flatsPerFloor} Rooms × {selectedFloors.length} Floors
            </button>
          </div>
        </div>
      </section>

      {/* STEP 3: Per-Floor Rooms, Unique Bed IDs, Bed Category & Per-Bed Charge */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Step 3: Rooms, Unique Bed IDs, Categories &amp; Per-Bed Charges
          </h3>

          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveFloorTab("all")}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition ${
                activeFloorTab === "all"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600"
              }`}
            >
              All Floors ({flats.length})
            </button>
            {selectedFloors.map((fl) => {
              const count = flats.filter((f) => f.floor === fl).length;
              return (
                <button
                  key={fl}
                  type="button"
                  onClick={() => setActiveFloorTab(fl)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition ${
                    activeFloorTab === fl
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {fl} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {visibleFloors.map((floorName) => {
          const floorFlats = flats.filter((f) => f.floor === floorName);
          const floorBeds = floorFlats.reduce((s, f) => s + f.beds.length, 0);

          return (
            <div key={floorName} className="space-y-3">
              <div className="flex items-center justify-between rounded-2xl bg-slate-200/70 px-4 py-2.5">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{floorName}</h4>
                  <p className="text-[11px] text-slate-600">
                    {floorFlats.length} room{floorFlats.length === 1 ? "" : "s"} • {floorBeds}{" "}
                    bed{floorBeds === 1 ? "" : "s"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddSingleFlat(floorName)}
                  className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-teal-700 shadow-sm ring-1 ring-slate-200 transition active:scale-95 hover:bg-teal-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Room
                </button>
              </div>

              {floorFlats.length === 0 ? (
                <div className="app-card border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                  No rooms on {floorName} yet. Click{" "}
                  <button
                    type="button"
                    onClick={() => handleAddSingleFlat(floorName)}
                    className="font-bold text-teal-700 underline"
                  >
                    Add Room
                  </button>{" "}
                  or click <strong>Generate</strong> in Step 2 above.
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {floorFlats.map((flat) => {
                    const hasOccupied = flat.beds.some((b) => b.status === "occupied");
                    const flatTotalRent = flat.beds.reduce(
                      (sum, b) => sum + Number(b.monthly_rent || 0),
                      0
                    );

                    return (
                      <div key={flat.clientId} className="app-card p-4">
                        {/* Flat Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="grid flex-1 grid-cols-2 gap-2">
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                                Room / Flat No.
                              </label>
                              <input
                                value={flat.room_number}
                                onChange={(e) =>
                                  updateFlat(flat.clientId, (f) => ({
                                    ...f,
                                    room_number: e.target.value,
                                  }))
                                }
                                placeholder="e.g. 101"
                                className="input-field min-h-[38px] py-1.5 font-bold"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                                Deposit (₹)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={flat.security_deposit}
                                onChange={(e) =>
                                  updateFlat(flat.clientId, (f) => ({
                                    ...f,
                                    security_deposit: Number(e.target.value || 0),
                                  }))
                                }
                                className="input-field min-h-[38px] py-1.5 font-mono"
                              />
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={hasOccupied}
                            onClick={() => handleRemoveFlat(flat.clientId)}
                            title={
                              hasOccupied
                                ? "Cannot delete room with occupied beds"
                                : "Remove room"
                            }
                            className="mt-5 rounded-xl p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {hasOccupied ? (
                              <Lock className="h-4 w-4 text-indigo-500" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </div>

                        {/* Flat Category Pills */}
                        <div className="mt-3">
                          <label className="mb-1.5 block text-[11px] font-semibold text-slate-500">
                            Flat / Room Category
                          </label>
                          <div className="grid grid-cols-4 gap-1.5">
                            {(["studio", "1bhk", "2bhk", "other"] as FlatType[]).map((cat) => (
                              <button
                                key={cat}
                                type="button"
                                onClick={() =>
                                  updateFlat(flat.clientId, (f) => ({
                                    ...f,
                                    flat_type: cat,
                                  }))
                                }
                                className={`rounded-xl border py-1.5 text-xs font-bold transition active:scale-95 ${
                                  flat.flat_type === cat
                                    ? "border-teal-700 bg-teal-700 text-white"
                                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {FLAT_TYPE_LABELS[cat]}
                              </button>
                            ))}
                          </div>
                          {flat.flat_type === "other" && (
                            <input
                              value={flat.flat_type_label}
                              onChange={(e) =>
                                updateFlat(flat.clientId, (f) => ({
                                  ...f,
                                  flat_type_label: e.target.value,
                                }))
                              }
                              placeholder="Custom category (e.g. 3BHK, Duplex, Dorm)"
                              className="input-field mt-2 min-h-[36px] py-1 text-xs"
                            />
                          )}
                        </div>

                        {/* Beds Count & Quick Set All */}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                          <div className="flex items-center gap-2">
                            <BedDouble className="h-4 w-4 text-teal-700" />
                            <span className="text-xs font-bold text-slate-800">Beds:</span>
                            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                              <button
                                type="button"
                                onClick={() =>
                                  handleChangeFlatBedCount(flat.clientId, flat.beds.length - 1)
                                }
                                className="px-2 py-1 text-slate-600 hover:bg-slate-100"
                                aria-label="Decrease beds"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[28px] text-center font-mono text-xs font-bold text-slate-900">
                                {flat.beds.length}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleChangeFlatBedCount(flat.clientId, flat.beds.length + 1)
                                }
                                className="px-2 py-1 text-slate-600 hover:bg-slate-100"
                                aria-label="Increase beds"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={100}
                              placeholder="Set all ₹"
                              value={bulkRentInputs[flat.clientId] ?? ""}
                              onChange={(e) =>
                                setBulkRentInputs((prev) => ({
                                  ...prev,
                                  [flat.clientId]: e.target.value,
                                }))
                              }
                              className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleApplyUniformRentToFlat(flat.clientId)}
                              className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-900"
                            >
                              Apply All
                            </button>
                          </div>
                        </div>

                        {/* Individual Bed Rows: Bed ID + Label + Category + Charge */}
                        <div className="mt-3 space-y-2">
                          {flat.beds.map((bed) => {
                            const occupied = bed.status === "occupied";
                            return (
                              <div
                                key={bed.clientId}
                                className={`space-y-1.5 rounded-xl border p-2.5 ${
                                  occupied
                                    ? "border-indigo-200 bg-indigo-50/50"
                                    : "border-slate-200 bg-white"
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <input
                                    value={bed.bed_code}
                                    onChange={(e) =>
                                      updateFlat(flat.clientId, (f) => ({
                                        ...f,
                                        beds: f.beds.map((b) =>
                                          b.clientId === bed.clientId
                                            ? { ...b, bed_code: e.target.value.toUpperCase() }
                                            : b
                                        ),
                                      }))
                                    }
                                    placeholder="Bed ID"
                                    title="Unique Bed ID across PG"
                                    className="w-28 shrink-0 rounded-lg border border-teal-200 bg-teal-50/50 px-2 py-1 font-mono text-[11px] font-bold uppercase text-teal-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                                  />
                                  <input
                                    value={bed.bed_label}
                                    onChange={(e) =>
                                      updateFlat(flat.clientId, (f) => ({
                                        ...f,
                                        beds: f.beds.map((b) =>
                                          b.clientId === bed.clientId
                                            ? { ...b, bed_label: e.target.value }
                                            : b
                                        ),
                                      }))
                                    }
                                    placeholder="Bed label"
                                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50/50 px-2 py-1 text-xs font-semibold text-slate-900 focus:border-teal-500 focus:bg-white focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={occupied || flat.beds.length <= 1}
                                    onClick={() =>
                                      handleRemoveSingleBed(flat.clientId, bed.clientId)
                                    }
                                    title={
                                      occupied
                                        ? "Occupied bed cannot be removed"
                                        : flat.beds.length <= 1
                                        ? "Room requires at least 1 bed"
                                        : "Remove bed"
                                    }
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-35"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                  <select
                                    value={bed.category_client_id || ""}
                                    onChange={(e) =>
                                      handleBedCategoryChange(
                                        flat.clientId,
                                        bed.clientId,
                                        e.target.value
                                      )
                                    }
                                    aria-label="Bed category"
                                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 focus:border-teal-600 focus:bg-white focus:outline-none"
                                  >
                                    <option value="">No category</option>
                                    {categories.map((c) => (
                                      <option key={c.clientId} value={c.clientId}>
                                        {c.code} • {c.name}
                                      </option>
                                    ))}
                                  </select>

                                  <div className="flex items-center gap-1">
                                    <span className="text-xs font-semibold text-slate-400">₹</span>
                                    <input
                                      type="number"
                                      min={1}
                                      value={bed.monthly_rent}
                                      onChange={(e) =>
                                        updateFlat(flat.clientId, (f) => ({
                                          ...f,
                                          beds: f.beds.map((b) =>
                                            b.clientId === bed.clientId
                                              ? {
                                                  ...b,
                                                  monthly_rent: Number(e.target.value || 0),
                                                }
                                              : b
                                          ),
                                        }))
                                      }
                                      aria-label={`Monthly charge for ${bed.bed_code}`}
                                      className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-right font-mono text-xs font-bold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                                    />
                                    <span className="text-[10px] text-slate-400">/mo</span>
                                  </div>
                                </div>

                                {occupied && bed.occupant && (
                                  <p className="text-[10px] font-semibold text-indigo-700">
                                    Occupied by {bed.occupant.full_name}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                          <span>
                            {flat.beds.length} bed{flat.beds.length === 1 ? "" : "s"} configured
                          </span>
                          <span className="font-mono font-bold text-slate-700">
                            Room Total: {formatINR(flatTotalRent)}/mo
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Bottom Save Action */}
      <div className="app-card flex flex-wrap items-center justify-between gap-3 border-teal-200 bg-teal-50/50 p-4">
        <div className="text-xs">
          <p className="font-bold text-slate-900">
            Ready to save PG setup ({categories.length} categories, {flats.length} rooms,{" "}
            {totalBedsCount} unique beds)
          </p>
          <p className="text-slate-600">
            Unique Bed IDs, categories, and per-bed charges apply immediately in Rooms, Move Bed,
            and Registration.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSaveConfiguration}
          disabled={saving}
          className="btn-primary"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save PG Setup"}
        </button>
      </div>
    </div>
  );
}

export default function ConfigurePgPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <ConfigurePgContent />
    </Suspense>
  );
}
