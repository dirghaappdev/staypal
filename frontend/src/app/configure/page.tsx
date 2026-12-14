"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Layers,
  Lock,
  Minus,
  Plus,
  Save,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { MaharashtraCitySelect } from "@/components/MaharashtraCitySelect";
import { FLAT_TYPE_LABELS, formatINR, getFlatTypeDisplay } from "@/lib/format";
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

type WizardStep = 1 | 2 | 3;
type FloorMixSpec = Record<FlatType, number>;

const FLAT_TYPES_ORDER: FlatType[] = ["studio", "1bhk", "2bhk", "other"];

const DEFAULT_BEDS_PER_FLAT_TYPE: Record<FlatType, number> = {
  studio: 2,
  "1bhk": 3,
  "2bhk": 5,
  other: 2,
};

function makeFloorMixSpec(defaultType: FlatType, count: number): FloorMixSpec {
  return {
    studio: 0,
    "1bhk": 0,
    "2bhk": 0,
    other: 0,
    [defaultType]: Math.max(0, count),
  };
}

const STARTER_CATEGORIES: Array<Omit<DraftBedCategory, "clientId" | "id">> = [
  {
    code: "BREEZE",
    name: "Window AC Deluxe",
    description: "AC room corner window bed",
    default_rent: 8000,
    color: "teal",
  },
  {
    code: "HAVEN",
    name: "Attached Bath Pod",
    description: "Bedroom bed with en-suite bath",
    default_rent: 7200,
    color: "indigo",
  },
  {
    code: "SKYLINE",
    name: "Balcony View",
    description: "Private balcony side bed",
    default_rent: 6800,
    color: "emerald",
  },
  {
    code: "LOUNGE",
    name: "Standard Hall",
    description: "Spacious hall sharing bed",
    default_rent: 6200,
    color: "amber",
  },
  {
    code: "COSY",
    name: "Economy Twin",
    description: "Value sharing bed",
    default_rent: 5500,
    color: "slate",
  },
];

const EXTRA_CATCHY_CATEGORIES: Array<{ code: string; name: string; default_rent: number }> = [
  { code: "SUNLIT", name: "Sunlit Corner", default_rent: 7500 },
  { code: "SERENE", name: "Quiet Inner Pod", default_rent: 6800 },
  { code: "OASIS", name: "Cool Breeze Wing", default_rent: 7200 },
  { code: "NEST", name: "Cozy Nook", default_rent: 6200 },
  { code: "VISTA", name: "Front View", default_rent: 7000 },
  { code: "SUMMIT", name: "Upper Wing", default_rent: 6500 },
  { code: "MEADOW", name: "Fresh Air Bed", default_rent: 6000 },
  { code: "ZENITH", name: "Executive Suite", default_rent: 8500 },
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

  const [step, setStep] = useState<WizardStep>(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Step 1: Bed Categories
  const [categories, setCategories] = useState<DraftBedCategory[]>([]);
  const [deletedCategoryIds, setDeletedCategoryIds] = useState<number[]>([]);
  const [categoriesDirty, setCategoriesDirty] = useState(false);

  // Step 2: Floors & Rooms per Floor
  const [pgCity, setPgCity] = useState<string>("");
  const [floorCount, setFloorCount] = useState<number>(2);
  const [includeGroundFloor, setIncludeGroundFloor] = useState<boolean>(false);
  const [selectedFloors, setSelectedFloors] = useState<string[]>(["1st Floor", "2nd Floor"]);
  const [customFloorInput, setCustomFloorInput] = useState("");
  const [showFloorChips, setShowFloorChips] = useState(false);

  const [flatsPerFloor, setFlatsPerFloor] = useState<number>(2);
  const [layoutMode, setLayoutMode] = useState<"uniform" | "per_floor">("uniform");
  const [bedsPerFlatType, setBedsPerFlatType] = useState<Record<FlatType, number>>(
    DEFAULT_BEDS_PER_FLAT_TYPE
  );
  const [floorMixMap, setFloorMixMap] = useState<Record<string, FloorMixSpec>>({});
  const [generatorCategory, setGeneratorCategory] = useState<FlatType>("2bhk");
  const [generatorCustomLabel, setGeneratorCustomLabel] = useState("");
  const [generatorBedsPerFlat, setGeneratorBedsPerFlat] = useState<number>(4);
  const [generatorBedCategoryClientId, setGeneratorBedCategoryClientId] = useState<string>("auto");
  const [categoryMixCounts, setCategoryMixCounts] = useState<Record<string, number>>({});
  const [generatorDeposit, setGeneratorDeposit] = useState<number>(12000);

  // Step 3: Flats & Beds (Mobile Accordion + Single-Floor Focus)
  const [flats, setFlats] = useState<DraftFlat[]>([]);
  const [deletedFlatIds, setDeletedFlatIds] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);
  const [activeFloor, setActiveFloor] = useState<string>("1st Floor");
  const [expandedFlatId, setExpandedFlatId] = useState<string | null>(null);
  const [bulkRentInputs, setBulkRentInputs] = useState<Record<string, string>>({});

  const loadConfig = useCallback(async () => {
    try {
      setError(null);
      const [data, settingsData] = await Promise.all([
        api.getPgConfig(),
        api.getSettings().catch(() => ({ upi_id: "", payee_name: "PGNest", city: null })),
      ]);
      setPgCity(settingsData.city || "");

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
        setActiveFloor(existingFloors[0]);
        const firstOnFloor = loadedFlats.find((f) => f.floor === existingFloors[0]);
        setExpandedFlatId(firstOnFloor?.clientId ?? null);

        // Build per-floor flat mix snapshot from loaded flats
        const initialMix: Record<string, FloorMixSpec> = {};
        for (const fl of existingFloors) {
          const spec: FloorMixSpec = { studio: 0, "1bhk": 0, "2bhk": 0, other: 0 };
          for (const rf of loadedFlats.filter((f) => f.floor === fl)) {
            spec[rf.flat_type] = (spec[rf.flat_type] || 0) + 1;
          }
          initialMix[fl] = spec;
        }
        setFloorMixMap(initialMix);

        // Auto-select Per-Floor Mix mode when floors differ in room count or flat types
        const floorSignatures = new Set(
          existingFloors.map((fl) =>
            FLAT_TYPES_ORDER.map((t) => `${t}:${initialMix[fl][t]}`).join("|")
          )
        );
        if (floorSignatures.size > 1) {
          setLayoutMode("per_floor");
        }

        // Jump straight to step 3 if already configured and not initial setup
        if (!isInitialSetupFlow) {
          setStep(3);
        }
      } else {
        setSelectedFloors(["1st Floor", "2nd Floor"]);
        setFloorCount(2);
        setIncludeGroundFloor(false);
        setFlatsPerFloor(2);
        setActiveFloor("1st Floor");
        setStep(1);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load PG configuration.");
    } finally {
      setLoading(false);
    }
  }, [isInitialSetupFlow]);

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

    const floorsWithFlats = flats.map((f) => f.floor);
    const nextFloors = sortFloors(Array.from(new Set([...generated, ...floorsWithFlats])));
    setSelectedFloors(nextFloors);
    if (!nextFloors.includes(activeFloor) && nextFloors.length > 0) {
      setActiveFloor(nextFloors[0]);
    }
  };

  const toggleFloor = (floorName: string) => {
    const hasFlatsOnFloor = flats.some((f) => f.floor === floorName);
    if (selectedFloors.includes(floorName)) {
      if (hasFlatsOnFloor) {
        setError(`Remove rooms on "${floorName}" first before unselecting that floor.`);
        return;
      }
      if (selectedFloors.length <= 1) {
        setError("At least one floor must be selected.");
        return;
      }
      const next = selectedFloors.filter((f) => f !== floorName);
      setSelectedFloors(next);
      if (activeFloor === floorName && next.length > 0) setActiveFloor(next[0]);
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
    const existingCodes = new Set(categories.map((c) => c.code.trim().toUpperCase()));
    const preset = EXTRA_CATCHY_CATEGORIES.find((p) => !existingCodes.has(p.code));
    const code = preset ? preset.code : `TIER${nextIdx + 1}`;
    const name = preset ? preset.name : `Custom Tier ${nextIdx + 1}`;
    const defaultRent = preset ? preset.default_rent : 6500;
    setCategories((prev) => [
      ...prev,
      {
        clientId: makeClientId(),
        id: null,
        code,
        name,
        description: "",
        default_rent: defaultRent,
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

  const handleSaveCategoriesAndNext = async () => {
    setError(null);
    setSuccessMsg(null);
    try {
      setSaving(true);
      await persistCategories();
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save bed categories.");
    } finally {
      setSaving(false);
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
    usedBedCodes: Set<string>,
    overrideFlatType?: FlatType,
    overrideBedsCount?: number
  ): DraftFlat => {
    const flatType = overrideFlatType ?? generatorCategory;
    const bedsCount = Math.max(
      1,
      Math.min(20, overrideBedsCount ?? generatorBedsPerFlat ?? 1)
    );
    const deposit = overrideFlatType
      ? FLAT_CATEGORY_PRESETS[flatType].deposit
      : Math.max(0, generatorDeposit || 0);
    const roomNum = nextFlatNumber(floor, existingNumbers);
    existingNumbers.add(roomNum);

    const bedsSpecCats: DraftBedCategory[] = [];
    if (
      generatorBedCategoryClientId === "mix" &&
      categories.length > 0 &&
      overrideBedsCount === undefined
    ) {
      for (const c of categories) {
        const count = Math.max(0, Number(categoryMixCounts[c.clientId] || 0));
        for (let k = 0; k < count; k += 1) {
          bedsSpecCats.push(c);
        }
      }
    }

    const effectiveBedsCount = bedsSpecCats.length > 0 ? bedsSpecCats.length : bedsCount;
    const beds: DraftBed[] = Array.from({ length: effectiveBedsCount }, (_, idx) => {
      const chosenCat =
        bedsSpecCats.length > 0
          ? bedsSpecCats[idx]
          : generatorBedCategoryClientId === "auto" || generatorBedCategoryClientId === "mix"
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

  const getFloorMix = useCallback(
    (fl: string): FloorMixSpec =>
      floorMixMap[fl] || makeFloorMixSpec(generatorCategory, flatsPerFloor),
    [floorMixMap, generatorCategory, flatsPerFloor]
  );

  const handleSwitchLayoutMode = (nextMode: "uniform" | "per_floor") => {
    setLayoutMode(nextMode);
    if (nextMode === "per_floor") {
      setFloorMixMap((prev) => {
        const next: Record<string, FloorMixSpec> = { ...prev };
        for (const fl of selectedFloors) {
          if (!next[fl]) {
            const onFloor = flats.filter((f) => f.floor === fl);
            if (onFloor.length > 0) {
              const spec = makeFloorMixSpec(generatorCategory, 0);
              for (const rf of onFloor) {
                spec[rf.flat_type] = (spec[rf.flat_type] || 0) + 1;
              }
              next[fl] = spec;
            } else {
              next[fl] = makeFloorMixSpec(generatorCategory, flatsPerFloor);
            }
          }
        }
        return next;
      });
    }
  };

  const handleUpdateFloorMixCount = (fl: string, ft: FlatType, nextCount: number) => {
    const clamped = Math.max(0, Math.min(25, nextCount));
    setFloorMixMap((prev) => ({
      ...prev,
      [fl]: {
        ...(prev[fl] || makeFloorMixSpec(generatorCategory, flatsPerFloor)),
        [ft]: clamped,
      },
    }));
  };

  const handleCopyFloorMixToAll = (sourceFloor: string) => {
    const source = getFloorMix(sourceFloor);
    setFloorMixMap((prev) => {
      const next = { ...prev };
      for (const fl of selectedFloors) {
        next[fl] = { ...source };
      }
      return next;
    });
  };

  const plannedRoomsTotal = useMemo(() => {
    if (layoutMode === "uniform") {
      return selectedFloors.length * flatsPerFloor;
    }
    return selectedFloors.reduce((total, fl) => {
      const mix = getFloorMix(fl);
      return (
        total +
        FLAT_TYPES_ORDER.reduce((sum, ft) => sum + (mix[ft] || 0), 0)
      );
    }, 0);
  }, [layoutMode, selectedFloors, flatsPerFloor, getFloorMix]);

  const handleGenerateAndContinue = () => {
    setError(null);
    setSuccessMsg(null);
    if (selectedFloors.length === 0) {
      setError("Please select at least one floor first.");
      return;
    }

    const workingFlats = [...flats];
    const newlyDeletedIds = [...deletedFlatIds];
    const existingNumbers = new Set(workingFlats.map((f) => f.room_number.trim()));
    const usedBedCodes = collectUsedBedCodes(workingFlats);

    if (layoutMode === "uniform") {
      const perFloorTarget = Math.max(1, Math.min(25, Number(flatsPerFloor) || 1));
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
    } else {
      if (plannedRoomsTotal === 0) {
        setError("Add at least 1 flat across your floors before generating.");
        return;
      }

      for (const fl of selectedFloors) {
        const mix = getFloorMix(fl);
        const remainingDesired: FloorMixSpec = { ...mix };
        const onFloor = workingFlats.filter((f) => f.floor === fl);

        const occupied = onFloor.filter((f) => f.beds.some((b) => b.status === "occupied"));
        const unoccupied = onFloor.filter((f) => !f.beds.some((b) => b.status === "occupied"));

        for (const occ of occupied) {
          if (remainingDesired[occ.flat_type] > 0) {
            remainingDesired[occ.flat_type] -= 1;
          }
        }

        const desiredQueue: FlatType[] = [];
        for (const ft of FLAT_TYPES_ORDER) {
          for (let k = 0; k < (remainingDesired[ft] || 0); k += 1) {
            desiredQueue.push(ft);
          }
        }

        // Pair exact flat_type matches in unoccupied flats first
        const unmatchedSlots: FlatType[] = [];
        const reusableUnoccupied = [...unoccupied];
        for (const targetType of desiredQueue) {
          const matchIdx = reusableUnoccupied.findIndex((f) => f.flat_type === targetType);
          if (matchIdx >= 0) {
            reusableUnoccupied.splice(matchIdx, 1);
          } else {
            unmatchedSlots.push(targetType);
          }
        }

        // Repurpose remaining unoccupied flats on this floor cleanly
        for (const targetType of unmatchedSlots) {
          const targetBedsCount = Math.max(
            1,
            Math.min(20, bedsPerFlatType[targetType] || FLAT_CATEGORY_PRESETS[targetType].beds)
          );
          const candidate = reusableUnoccupied.shift();
          if (candidate) {
            const idxInWorking = workingFlats.findIndex(
              (f) => f.clientId === candidate.clientId
            );
            if (idxInWorking >= 0) {
              for (const b of candidate.beds) {
                usedBedCodes.delete(b.bed_code.trim().toUpperCase());
              }
              const freshBeds = createDraftFlat(
                fl,
                new Set([candidate.room_number]),
                usedBedCodes,
                targetType,
                targetBedsCount
              ).beds;
              workingFlats[idxInWorking] = {
                ...candidate,
                flat_type: targetType,
                flat_type_label: targetType === "other" ? generatorCustomLabel : "",
                security_deposit: FLAT_CATEGORY_PRESETS[targetType].deposit,
                beds: freshBeds,
              };
            }
          } else {
            workingFlats.push(
              createDraftFlat(
                fl,
                existingNumbers,
                usedBedCodes,
                targetType,
                targetBedsCount
              )
            );
          }
        }

        // Remove any surplus unoccupied flats on this floor
        if (reusableUnoccupied.length > 0) {
          const removeClientIds = new Set(reusableUnoccupied.map((r) => r.clientId));
          for (let i = workingFlats.length - 1; i >= 0; i -= 1) {
            if (removeClientIds.has(workingFlats[i].clientId)) {
              if (workingFlats[i].id !== null) {
                newlyDeletedIds.push(workingFlats[i].id as number);
              }
              workingFlats.splice(i, 1);
            }
          }
        }
      }
    }

    setFlats(workingFlats);
    setDeletedFlatIds(newlyDeletedIds);
    setDirty(true);

    const firstFloor =
      selectedFloors.find((fl) => workingFlats.some((f) => f.floor === fl)) ||
      selectedFloors[0];
    setActiveFloor(firstFloor);
    const firstRoom = workingFlats.find((f) => f.floor === firstFloor);
    setExpandedFlatId(firstRoom?.clientId ?? null);
    setStep(3);
  };

  const handleAddSingleFlat = (floor: string) => {
    setError(null);
    setSuccessMsg(null);
    const existingNumbers = new Set(flats.map((f) => f.room_number.trim()));
    const usedBedCodes = collectUsedBedCodes(flats);
    const created = createDraftFlat(floor, existingNumbers, usedBedCodes);
    setFlats((prev) => [...prev, created]);
    setExpandedFlatId(created.clientId);
    setDirty(true);
  };

  const handleRemoveFlat = (clientId: string) => {
    const target = flats.find((f) => f.clientId === clientId);
    if (!target) return;
    if (target.beds.some((b) => b.status === "occupied")) {
      setError(`Cannot remove Room ${target.room_number} while it has occupied beds.`);
      return;
    }
    setError(null);
    if (target.id !== null) {
      setDeletedFlatIds((prev) => [...prev, target.id as number]);
    }
    setFlats((prev) => prev.filter((f) => f.clientId !== clientId));
    if (expandedFlatId === clientId) setExpandedFlatId(null);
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
        setError(`Cannot reduce beds below occupied count in Room ${flat.room_number}.`);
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
    const usedCodes = collectUsedBedCodes(flats);
    updateFlat(flatClientId, (f) => ({
      ...f,
      beds: f.beds.map((b, idx) => {
        if (b.clientId !== bedClientId) return b;
        let nextBedCode = b.bed_code;
        if (cat && b.status !== "occupied") {
          usedCodes.delete(b.bed_code.trim().toUpperCase());
          nextBedCode = buildUniqueBedCode(f.room_number, cat.code, idx, usedCodes);
        }
        return {
          ...b,
          bed_code: nextBedCode,
          category_id: cat?.id ?? null,
          category_client_id: cat?.clientId ?? null,
          monthly_rent: cat ? cat.default_rent : b.monthly_rent,
        };
      }),
    }));
  };

  const handleRemoveSingleBed = (flatClientId: string, bedClientId: string) => {
    const flat = flats.find((f) => f.clientId === flatClientId);
    if (!flat) return;
    if (flat.beds.length <= 1) {
      setError(`Room ${flat.room_number} must have at least 1 bed.`);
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
      setError("Enter a valid monthly charge above ₹0.");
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
      setError("Add at least one room in Step 2 or Step 3 before saving.");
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
        setError(`Duplicate room number "${num}". Each room number must be unique.`);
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
          setError(`Duplicate Bed ID "${code}". Every bed in the PG needs a unique ID.`);
          return;
        }
        seenBedCodes.add(code);

        if (!bed.bed_label.trim()) {
          setError(`Bed ${code} in Room ${num} needs a label.`);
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
      await api.updateSettings({ city: pgCity.trim() || null });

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

      const nextFloors = sortFloors(
        Array.from(new Set([...selectedFloors, ...refreshedFlats.map((r) => r.floor)]))
      );
      setSelectedFloors(nextFloors);
      if (!nextFloors.includes(activeFloor) && nextFloors.length > 0) {
        setActiveFloor(nextFloors[0]);
      }

      setSuccessMsg(
        `Saved ${saved.total_flats} rooms & ${saved.total_beds} unique beds across ${saved.total_floors} floors.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save PG setup.");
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

  const allFloorsForTabs = useMemo(
    () => sortFloors(Array.from(new Set([...selectedFloors, ...flats.map((f) => f.floor)]))),
    [selectedFloors, flats]
  );

  const floorFlats = useMemo(
    () => flats.filter((f) => f.floor === activeFloor),
    [flats, activeFloor]
  );

  const totalBedsCount = useMemo(
    () => flats.reduce((sum, f) => sum + f.beds.length, 0),
    [flats]
  );

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-20 animate-pulse rounded-2xl bg-slate-200" />
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-10">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            Setup PG
          </h1>
          <p className="text-[11px] text-slate-500">
            {categories.length} categories • {selectedFloors.length} floors • {flats.length}{" "}
            rooms • {totalBedsCount} beds
          </p>
        </div>
        {flats.length === 0 ? (
          <button
            type="button"
            onClick={handleSeedDemo}
            disabled={seedingDemo}
            className="btn-secondary min-h-[38px] px-3 py-1.5 text-xs"
          >
            <Database className="h-3.5 w-3.5 text-teal-700" />
            {seedingDemo ? "Loading..." : "Load Demo"}
          </button>
        ) : (
          <Link href="/rooms" className="btn-secondary min-h-[38px] px-3 py-1.5 text-xs">
            View Rooms
          </Link>
        )}
      </div>

      {/* Mobile 3-Step Segmented Stepper */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-sm">
        {[
          { num: 1 as WizardStep, label: "Categories", icon: Tag },
          { num: 2 as WizardStep, label: "Floors", icon: Layers },
          { num: 3 as WizardStep, label: "Beds & Cost", icon: BedDouble },
        ].map((item) => {
          const active = step === item.num;
          const completed = step > item.num;
          const Icon = item.icon;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => setStep(item.num)}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-bold transition active:scale-95 ${
                active
                  ? "bg-teal-700 text-white shadow-sm"
                  : completed
                  ? "bg-teal-50 text-teal-800"
                  : "text-slate-500 hover:bg-slate-50"
              }`}
            >
              {completed ? (
                <Check className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Icon className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate">
                {item.num}. {item.label}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
          <Link href="/rooms" className="font-bold text-emerald-900 underline">
            Open Rooms →
          </Link>
        </div>
      )}

      {/* STEP 1: Bed Categories (Mobile-friendly compact list) */}
      {step === 1 && (
        <section className="space-y-3">
          <div className="app-card p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Bed Categories</h2>
                <p className="text-[11px] text-slate-500">
                  Use catchy names (BREEZE, SKYLINE...) so bed IDs and customers are easy to spot.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddCategory}
                className="btn-secondary min-h-[36px] px-3 py-1 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              {categories.map((cat) => (
                <div
                  key={cat.clientId}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={cat.code}
                      onChange={(e) =>
                        handleUpdateCategory(cat.clientId, {
                          code: e.target.value.toUpperCase().slice(0, 12),
                        })
                      }
                      placeholder="BREEZE"
                      aria-label="Category tag"
                      className="order-1 w-28 shrink-0 rounded-xl border border-teal-200 bg-white px-2.5 py-2 text-center font-mono text-xs font-bold uppercase text-teal-800 focus:border-teal-600 focus:outline-none"
                    />
                    <input
                      value={cat.name}
                      onChange={(e) =>
                        handleUpdateCategory(cat.clientId, { name: e.target.value })
                      }
                      placeholder="Category name (e.g. Window AC Deluxe)"
                      aria-label="Category name"
                      className="order-4 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none sm:order-2 sm:min-w-0 sm:w-auto sm:flex-1"
                    />
                    <div className="order-2 ml-auto flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 sm:order-3 sm:ml-0">
                      <span className="text-[11px] text-slate-400">₹</span>
                      <input
                        type="number"
                        min={100}
                        value={cat.default_rent}
                        onChange={(e) =>
                          handleUpdateCategory(cat.clientId, {
                            default_rent: Number(e.target.value || 0),
                          })
                        }
                        aria-label="Default monthly charge"
                        className="w-16 text-right font-mono text-xs font-bold text-slate-900 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCategory(cat.clientId)}
                      className="order-3 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 sm:order-4"
                      title="Delete category"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveCategoriesAndNext}
            disabled={saving}
            className="btn-primary w-full py-3.5 text-sm shadow-md"
          >
            {saving ? "Saving Categories..." : "Next: Floors & Rooms"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </section>
      )}

      {/* STEP 2: Floors & Rooms per Floor */}
      {step === 2 && (
        <section className="space-y-3">
          <div className="app-card space-y-4 p-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Building Layout</h2>
              <p className="text-[11px] text-slate-500">
                Set PG city, floors, rooms per floor, and beds per room.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                PG City (Maharashtra Tier 1 / 2 / 3)
              </label>
              <MaharashtraCitySelect
                value={pgCity}
                onChange={(val) => {
                  setPgCity(val);
                  setDirty(true);
                }}
              />
            </div>

            {/* Floor Setup Mode Toggle */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => handleSwitchLayoutMode("uniform")}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  layoutMode === "uniform"
                    ? "bg-white text-teal-800 shadow-sm"
                    : "text-slate-600"
                }`}
              >
                Same on All Floors
              </button>
              <button
                type="button"
                onClick={() => handleSwitchLayoutMode("per_floor")}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  layoutMode === "per_floor"
                    ? "bg-white text-teal-800 shadow-sm"
                    : "text-slate-600"
                }`}
              >
                Per-Floor Mix (1BHK / 2BHK)
              </button>
            </div>

            {/* Steppers: Floors & Rooms/Floor & Beds/Room (or Floors stepper in Per-Floor mode) */}
            <div className={layoutMode === "uniform" ? "grid grid-cols-3 gap-2" : "grid grid-cols-1 gap-2"}>
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 text-center">
                <span className="block text-[11px] font-semibold text-slate-500">Floors</span>
                <div className="mt-1.5 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      applyFloorCountSelection(floorCount - 1, includeGroundFloor)
                    }
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 active:scale-95"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="font-mono text-base font-bold text-slate-900">
                    {floorCount}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      applyFloorCountSelection(floorCount + 1, includeGroundFloor)
                    }
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 active:scale-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {layoutMode === "uniform" && (
                <>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 text-center">
                    <span className="block text-[11px] font-semibold text-slate-500">
                      Rooms/Flr
                    </span>
                    <div className="mt-1.5 flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setFlatsPerFloor((v) => Math.max(1, v - 1))}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 active:scale-95"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-mono text-base font-bold text-slate-900">
                        {flatsPerFloor}
                      </span>
                      <button
                        type="button"
                        onClick={() => setFlatsPerFloor((v) => Math.min(25, v + 1))}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 active:scale-95"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 text-center">
                    <span className="block text-[11px] font-semibold text-slate-500">
                      Beds/Room
                    </span>
                    <div className="mt-1.5 flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setGeneratorBedsPerFlat((v) => Math.max(1, v - 1))}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 active:scale-95"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-mono text-base font-bold text-slate-900">
                        {generatorBedsPerFlat}
                      </span>
                      <button
                        type="button"
                        onClick={() => setGeneratorBedsPerFlat((v) => Math.min(20, v + 1))}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 active:scale-95"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={includeGroundFloor}
                  onChange={(e) => applyFloorCountSelection(floorCount, e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700"
                />
                Include Ground Floor
              </label>
              <button
                type="button"
                onClick={() => setShowFloorChips((v) => !v)}
                className="text-xs font-bold text-teal-700"
              >
                {showFloorChips ? "Hide floor names" : "Customize floors"}
              </button>
            </div>

            {showFloorChips && (
              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-3">
                <div className="flex flex-wrap gap-1.5">
                  {allAvailableFloors.map((floorName) => {
                    const selected = selectedFloors.includes(floorName);
                    return (
                      <button
                        key={floorName}
                        type="button"
                        onClick={() => toggleFloor(floorName)}
                        className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                          selected
                            ? "border-teal-700 bg-teal-700 text-white"
                            : "border-slate-200 bg-white text-slate-600"
                        }`}
                      >
                        {floorName}
                      </button>
                    );
                  })}
                </div>
                <form onSubmit={handleAddCustomFloor} className="flex gap-2">
                  <input
                    value={customFloorInput}
                    onChange={(e) => setCustomFloorInput(e.target.value)}
                    placeholder="Custom floor (e.g. Terrace)"
                    className="input-field min-h-[38px] bg-white py-1 text-xs"
                  />
                  <button
                    type="submit"
                    className="btn-secondary min-h-[38px] shrink-0 px-3 text-xs"
                  >
                    Add
                  </button>
                </form>
              </div>
            )}

            {/* Room Type (Uniform) OR Per-Floor Flat Mix Cards */}
            {layoutMode === "uniform" ? (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Default Flat / Room Category
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {FLAT_TYPES_ORDER.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleGeneratorCategoryChange(cat)}
                      className={`rounded-xl border py-2 text-xs font-bold transition active:scale-95 ${
                        generatorCategory === cat
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                    >
                      {FLAT_TYPE_LABELS[cat]}
                    </button>
                  ))}
                </div>
                {generatorCategory === "other" && (
                  <input
                    value={generatorCustomLabel}
                    onChange={(e) => setGeneratorCustomLabel(e.target.value)}
                    placeholder="Custom type (e.g. 3BHK, Dorm)"
                    className="input-field min-h-[38px] text-xs"
                  />
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {/* Default Beds per Flat Type */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div>
                    <p className="text-xs font-bold text-slate-800">
                      Default Beds per Flat Type
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Set starting beds per flat type (you can also tweak any individual room in Step 3).
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {FLAT_TYPES_ORDER.map((ft) => (
                      <div
                        key={ft}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-2.5 py-1.5"
                      >
                        <span className="text-[11px] font-bold text-slate-700">
                          {FLAT_TYPE_LABELS[ft]}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setBedsPerFlatType((prev) => ({
                                ...prev,
                                [ft]: Math.max(1, prev[ft] - 1),
                              }))
                            }
                            className="rounded border border-slate-200 p-0.5 text-slate-600"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-4 text-center font-mono text-xs font-bold text-slate-900">
                            {bedsPerFlatType[ft]}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setBedsPerFlatType((prev) => ({
                                ...prev,
                                [ft]: Math.min(20, prev[ft] + 1),
                              }))
                            }
                            className="rounded border border-slate-200 p-0.5 text-slate-600"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Floor-by-Floor Flat Type Mix */}
                <div className="space-y-2">
                  {selectedFloors.map((fl, flIdx) => {
                    const mix = getFloorMix(fl);
                    const totalOnFloor = FLAT_TYPES_ORDER.reduce(
                      (sum, ft) => sum + (mix[ft] || 0),
                      0
                    );
                    const bedsOnFloor = FLAT_TYPES_ORDER.reduce(
                      (sum, ft) => sum + (mix[ft] || 0) * (bedsPerFlatType[ft] || 1),
                      0
                    );
                    return (
                      <div
                        key={fl}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold text-slate-900">{fl}</span>
                            <span className="ml-2 text-[11px] text-slate-500">
                              {totalOnFloor} flat{totalOnFloor === 1 ? "" : "s"} • {bedsOnFloor}{" "}
                              beds
                            </span>
                          </div>
                          {flIdx === 0 && selectedFloors.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleCopyFloorMixToAll(fl)}
                              className="text-[11px] font-bold text-teal-700 hover:underline"
                            >
                              Copy to all floors
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {FLAT_TYPES_ORDER.map((ft) => (
                            <div
                              key={ft}
                              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-2.5 py-1.5"
                            >
                              <span className="text-xs font-semibold text-slate-700">
                                {FLAT_TYPE_LABELS[ft]}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateFloorMixCount(fl, ft, (mix[ft] || 0) - 1)
                                  }
                                  className="rounded-md border border-slate-200 p-1 text-slate-600 active:scale-95"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-4 text-center font-mono text-xs font-bold text-slate-900">
                                  {mix[ft] || 0}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateFloorMixCount(fl, ft, (mix[ft] || 0) + 1)
                                  }
                                  className="rounded-md border border-slate-200 p-1 text-slate-600 active:scale-95"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Beds in Each Room
                </label>
                <select
                  value={generatorBedCategoryClientId}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setGeneratorBedCategoryClientId(nextVal);
                    if (nextVal === "mix" && categories.length > 0) {
                      const totalExisting = Object.values(categoryMixCounts).reduce(
                        (s, n) => s + (n || 0),
                        0
                      );
                      if (totalExisting === 0) {
                        const seeded: Record<string, number> = {};
                        const targetTotal = Math.max(1, generatorBedsPerFlat || 2);
                        for (let i = 0; i < targetTotal; i += 1) {
                          const cat = categories[i % categories.length];
                          seeded[cat.clientId] = (seeded[cat.clientId] || 0) + 1;
                        }
                        setCategoryMixCounts(seeded);
                      }
                    }
                  }}
                  className="input-field text-xs"
                >
                  <option value="auto">Rotate catchy tiers</option>
                  <option value="mix">Custom mix per room</option>
                  {categories.map((c) => (
                    <option key={c.clientId} value={c.clientId}>
                      All {c.code} • {c.name}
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
                  className="input-field font-mono text-xs"
                />
              </div>
            </div>

            {generatorBedCategoryClientId === "mix" && categories.length > 0 && (
              <div className="space-y-2 rounded-2xl border border-teal-100 bg-teal-50/40 p-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-teal-900">Mix categories inside each room</span>
                  <span className="font-mono font-semibold text-teal-700">
                    {generatorBedsPerFlat} beds/room
                  </span>
                </div>
                <div className="space-y-1.5">
                  {categories.map((c) => {
                    const cnt = Math.max(0, Number(categoryMixCounts[c.clientId] || 0));
                    return (
                      <div
                        key={c.clientId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-bold text-teal-800">
                            {c.code}
                          </span>
                          <span className="ml-1.5 text-xs font-medium text-slate-700">
                            {c.name}
                          </span>
                          <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                            ({formatINR(c.default_rent)})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextMap = {
                                ...categoryMixCounts,
                                [c.clientId]: Math.max(0, cnt - 1),
                              };
                              const nextTotal = Object.values(nextMap).reduce(
                                (s, n) => s + (n || 0),
                                0
                              );
                              if (nextTotal < 1) return;
                              setCategoryMixCounts(nextMap);
                              setGeneratorBedsPerFlat(nextTotal);
                            }}
                            className="rounded-lg border border-slate-200 p-1 text-slate-600 active:scale-95"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-5 text-center font-mono text-xs font-bold text-slate-900">
                            {cnt}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextTotal = generatorBedsPerFlat + 1;
                              if (nextTotal > 20) return;
                              setCategoryMixCounts({
                                ...categoryMixCounts,
                                [c.clientId]: cnt + 1,
                              });
                              setGeneratorBedsPerFlat(nextTotal);
                            }}
                            className="rounded-lg border border-slate-200 p-1 text-slate-600 active:scale-95"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="btn-secondary flex-1 py-3.5 text-xs"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              onClick={handleGenerateAndContinue}
              className="btn-primary flex-[2] py-3.5 text-sm shadow-md"
            >
              <Sparkles className="h-4 w-4" />
              Generate {plannedRoomsTotal} Rooms &amp; Next
            </button>
          </div>
          {flats.length > 0 && (
            <button
              type="button"
              onClick={() => setStep(3)}
              className="w-full py-2 text-center text-xs font-semibold text-teal-700 underline"
            >
              Skip generator &amp; edit existing {flats.length} rooms →
            </button>
          )}
        </section>
      )}

      {/* STEP 3: Single-Floor View + Expandable Room Accordions */}
      {step === 3 && (
        <section className="space-y-3">
          {/* Floor Selector Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {allFloorsForTabs.map((fl) => {
              const count = flats.filter((f) => f.floor === fl).length;
              const active = fl === activeFloor;
              return (
                <button
                  key={fl}
                  type="button"
                  onClick={() => {
                    setActiveFloor(fl);
                    const first = flats.find((f) => f.floor === fl);
                    setExpandedFlatId(first?.clientId ?? null);
                  }}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                    active
                      ? "bg-teal-700 text-white shadow-sm"
                      : "border border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {fl} ({count})
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleAddSingleFlat(activeFloor)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Room
            </button>
          </div>

          {floorFlats.length === 0 ? (
            <div className="app-card border-dashed border-slate-300 p-7 text-center">
              <BedDouble className="mx-auto h-9 w-9 text-slate-400" />
              <p className="mt-2 text-sm font-bold text-slate-900">
                No rooms on {activeFloor} yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Add a room here or use Step 2 to generate all floors at once.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="btn-secondary text-xs"
                >
                  Go to Step 2
                </button>
                <button
                  type="button"
                  onClick={() => handleAddSingleFlat(activeFloor)}
                  className="btn-primary text-xs"
                >
                  <Plus className="h-4 w-4" />
                  Add Room
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {floorFlats.map((flat) => {
                const isExpanded = expandedFlatId === flat.clientId;
                const hasOccupied = flat.beds.some((b) => b.status === "occupied");
                const rents = flat.beds.map((b) => Number(b.monthly_rent || 0));
                const minRent = rents.length > 0 ? Math.min(...rents) : 0;
                const maxRent = rents.length > 0 ? Math.max(...rents) : 0;
                const rentSummary =
                  minRent === maxRent
                    ? formatINR(minRent)
                    : `${formatINR(minRent)}–${formatINR(maxRent)}`;
                const catCounts = new Map<string, number>();
                for (const b of flat.beds) {
                  const cat = categories.find((c) => c.clientId === b.category_client_id);
                  if (cat?.code) {
                    catCounts.set(cat.code, (catCounts.get(cat.code) || 0) + 1);
                  }
                }

                return (
                  <div key={flat.clientId} className="app-card overflow-hidden">
                    {/* Accordion Header */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setExpandedFlatId(isExpanded ? null : flat.clientId)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setExpandedFlatId(isExpanded ? null : flat.clientId);
                        }
                      }}
                      className="flex cursor-pointer items-center justify-between gap-2 px-4 py-3.5 active:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            Room {flat.room_number}
                          </span>
                          <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                            {getFlatTypeDisplay(flat.flat_type, flat.flat_type_label)}
                          </span>
                          {hasOccupied && (
                            <Lock className="h-3.5 w-3.5 text-indigo-500" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {flat.beds.length} bed{flat.beds.length === 1 ? "" : "s"} •{" "}
                          <span className="font-mono font-semibold text-slate-700">
                            {rentSummary}/mo
                          </span>
                        </p>
                        {catCounts.size > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {Array.from(catCounts.entries()).map(([code, qty]) => (
                              <span
                                key={code}
                                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700"
                              >
                                {code}×{qty}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!hasOccupied && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveFlat(flat.clientId);
                            }}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete room"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                        {isExpanded ? (
                          <ChevronUp className="h-5 w-5 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-5 w-5 text-slate-400" />
                        )}
                      </div>
                    </div>

                    {/* Expanded Room & Bed Details */}
                    {isExpanded && (
                      <div className="space-y-3 border-t border-slate-100 bg-slate-50/40 p-3.5">
                        <div className="grid grid-cols-2 gap-2">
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
                              className="input-field min-h-[38px] bg-white py-1 text-xs font-bold"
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
                              className="input-field min-h-[38px] bg-white py-1 font-mono text-xs"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-1">
                          {(["studio", "1bhk", "2bhk", "other"] as FlatType[]).map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() =>
                                updateFlat(flat.clientId, (f) => ({ ...f, flat_type: cat }))
                              }
                              className={`rounded-lg border py-1.5 text-[11px] font-bold transition ${
                                flat.flat_type === cat
                                  ? "border-teal-700 bg-teal-700 text-white"
                                  : "border-slate-200 bg-white text-slate-600"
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
                            placeholder="Custom type (e.g. 3BHK)"
                            className="input-field min-h-[36px] bg-white py-1 text-xs"
                          />
                        )}

                        {/* Bed Count & Quick Set All */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">Beds:</span>
                            <button
                              type="button"
                              onClick={() =>
                                handleChangeFlatBedCount(flat.clientId, flat.beds.length - 1)
                              }
                              className="rounded-lg border border-slate-200 p-1 text-slate-600"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {flat.beds.length}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleChangeFlatBedCount(flat.clientId, flat.beds.length + 1)
                              }
                              className="rounded-lg border border-slate-200 p-1 text-slate-600"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={100}
                              placeholder="All ₹"
                              value={bulkRentInputs[flat.clientId] ?? ""}
                              onChange={(e) =>
                                setBulkRentInputs((prev) => ({
                                  ...prev,
                                  [flat.clientId]: e.target.value,
                                }))
                              }
                              className="w-20 rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs focus:border-teal-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleApplyUniformRentToFlat(flat.clientId)}
                              className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              Set
                            </button>
                          </div>
                        </div>

                        {/* Compact Bed Rows */}
                        <p className="text-[11px] text-slate-500">
                          Mix categories freely — each bed in this room can use its own tier &amp; rent.
                        </p>
                        <div className="space-y-2">
                          {flat.beds.map((bed) => {
                            const occupied = bed.status === "occupied";
                            return (
                              <div
                                key={bed.clientId}
                                className={`space-y-1.5 rounded-xl border p-2.5 ${
                                  occupied
                                    ? "border-indigo-200 bg-indigo-50/60"
                                    : "border-slate-200 bg-white"
                                }`}
                              >
                                <div className="flex items-center gap-1.5">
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
                                    placeholder="ID"
                                    className="w-28 shrink-0 rounded-lg border border-teal-200 bg-teal-50/60 px-2 py-1 font-mono text-[11px] font-bold uppercase text-teal-900 focus:border-teal-600 focus:bg-white focus:outline-none"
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
                                    placeholder="Bed name"
                                    className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-900 focus:border-teal-500 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={occupied || flat.beds.length <= 1}
                                    onClick={() =>
                                      handleRemoveSingleBed(flat.clientId, bed.clientId)
                                    }
                                    className="rounded-lg p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                <div className="flex items-center gap-2">
                                  <select
                                    value={bed.category_client_id || ""}
                                    onChange={(e) =>
                                      handleBedCategoryChange(
                                        flat.clientId,
                                        bed.clientId,
                                        e.target.value
                                      )
                                    }
                                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                                  >
                                    <option value="">No category</option>
                                    {categories.map((c) => (
                                      <option key={c.clientId} value={c.clientId}>
                                        {c.code} • {c.name}
                                      </option>
                                    ))}
                                  </select>

                                  <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                                    <span className="text-[11px] text-slate-400">₹</span>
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
                                      className="w-16 bg-transparent text-right font-mono text-xs font-bold text-slate-900 focus:outline-none"
                                    />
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
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Step 3 Save Action */}
          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="btn-secondary flex-1 py-3.5 text-xs"
            >
              <ArrowLeft className="h-4 w-4" />
              Step 2
            </button>
            <button
              type="button"
              onClick={handleSaveConfiguration}
              disabled={saving}
              className="btn-primary flex-[2] py-3.5 text-sm shadow-md"
            >
              <Save className="h-4 w-4" />
              {saving
                ? "Saving..."
                : dirty || categoriesDirty
                ? "Save PG Setup"
                : "Save Changes"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

export default function ConfigurePgPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-3">
          <div className="h-20 animate-pulse rounded-2xl bg-slate-200" />
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <ConfigurePgContent />
    </Suspense>
  );
}
