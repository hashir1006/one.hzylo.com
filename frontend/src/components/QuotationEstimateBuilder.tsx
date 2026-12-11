import React, { useEffect, useMemo, useState } from "react";
import { api, downloadFile, formatINR } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Modal } from "./ui";
import { QuotePrintDocument, openQuotePdfWindow } from "./QuotePrintDocument";

export interface QuotationEstimateBuilderProps {
  quotationId: number;
  initialQuote?: any;
  masterItems: any[];
  isAdmin: boolean;
  onClose: () => void;
  onSaved: (updatedQuote?: any) => void;
  onMasterChanged?: () => void;
}

type PricingType = "Rate" | "RFt" | "Running feet" | "Fixed" | "At Actual";

interface EstimateLineItem {
  _key: string;
  uid?: string;
  room: string;
  item: string;
  item_type: string;
  specification: string;
  pricing_type: PricingType;
  width: number;
  height: number;
  qty: number;
  rate: number;
  fixed_amount: number;
  amount: number;
  unit: string;
  master_item_id: number | null;
  is_custom: boolean;
  requested?: boolean;
  rate_locked?: boolean;
  rate_locked_at?: string;
  rate_locked_by_id?: number | null;
  rate_locked_by_name?: string;
  locked_rate?: number;
  locked_fixed_amount?: number;
}

interface NormalizedMasterItem {
  id: number;
  item_name: string;
  item_type: string;
  specification: string;
  default_qty: number;
  pricing_type: PricingType;
  rate: number;
  fixed_amount: number;
  is_active: boolean;
}

interface ClientDetails {
  name: string;
  address: string;
  phone: string;
  propertyType: string;
  estimateDate: string;
  estimateBy: string;
}

interface PaymentSlab {
  label: string;
  pct: number;
  description: string;
  amount: number;
}

const PROPERTY_TYPES = ["1 BHK", "2 BHK", "3 BHK", "4 BHK", "Villa", "Commercial"] as const;
const PRICING_TYPES: PricingType[] = ["Rate", "RFt", "Running feet", "Fixed", "At Actual"];
const CANONICAL_ROOM_ORDER = [
  "ENTRANCE",
  "FOYER AREA",
  "LIVING ROOM",
  "LIVING ROOM BALCONY",
  "DINNING AREA",
  "COMMON PASSAGE AREA",
  "KITCHEN",
  "DRY BALCONY",
  "MASTER BEDROOM",
  "MASTER BEDROOM BATHROOM",
  "MASTER BEDROOM BALCONY",
  "KIDS BEDROOM",
  "GUEST BEDROOM",
  "OTHER ITEMS"
] as const;

const DEFAULT_INITIAL_ROOMS: string[] = [
  "ENTRANCE",
  "FOYER AREA",
  "LIVING ROOM",
  "LIVING ROOM BALCONY",
  "KITCHEN",
  "DRY BALCONY",
  "MASTER BEDROOM",
  "MASTER BEDROOM BALCONY",
  "OTHER ITEMS"
];

const ROOM_ALIASES: Record<string, string> = {
  "LIVING AREA": "LIVING ROOM",
  "LIVING AREA BALCONY": "LIVING ROOM BALCONY",
  "MASTER BEDROOM GALLERY": "MASTER BEDROOM BALCONY",
  "KIDS ROOM": "KIDS BEDROOM"
};

function roomCanonicalRank(name: string): number {
  const upper = String(name || "").trim().toUpperCase();
  const canonical = ROOM_ALIASES[upper] || upper;
  const idx = (CANONICAL_ROOM_ORDER as readonly string[]).indexOf(canonical);
  if (idx === -1) return CANONICAL_ROOM_ORDER.length - 1;
  if (canonical === "OTHER ITEMS") return CANONICAL_ROOM_ORDER.length;
  return idx;
}

function sortItemsByRoomsOrder(list: EstimateLineItem[], order: string[]): EstimateLineItem[] {
  const rankMap = new Map<string, number>();
  order.forEach((r, idx) => rankMap.set(r, idx));
  return list
    .map((it, origIdx) => ({ it, origIdx }))
    .sort((a, b) => {
      const ra = rankMap.has(a.it.room) ? rankMap.get(a.it.room)! : order.length + roomCanonicalRank(a.it.room);
      const rb = rankMap.has(b.it.room) ? rankMap.get(b.it.room)! : order.length + roomCanonicalRank(b.it.room);
      if (ra !== rb) return ra - rb;
      return a.origIdx - b.origIdx;
    })
    .map((x) => x.it);
}

function formatLockTime(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

const DEFAULT_MATERIAL_SPECS: string[] = [
  "Plywood / Blockboard: Century / Greenply / Austin 710 BWP Marine Grade IS:710 (18mm & 12mm) for Kitchen & Wet Areas; MR IS:303 for Dry Areas.",
  "Laminate (External & Internal): Merino / Greenlam / Royale Touche 1.0mm external decorative laminate & 0.8mm inner off-white laminate.",
  "Hardware & Channels: Hettich / Ebco / Blum soft-close hinges, telescopic channels & tandem drawers as per BOQ specification.",
  "Adhesives & Edge Banding: Fevicol Marine / Heatx & 2.0mm / 0.8mm matching PVC edge banding machine-pressed.",
  "Painting & Polish: Asian Paints Royale Luxury Emulsion / Apcolite Premium Enamel / PU Matte & Gloss Polish with 2 coats wall putty.",
  "Electrical & False Ceiling: Polycab / Finolex FR wires, Anchor / Legrand modular switches & Saint-Gobain Gyproc 12.5mm board with GI channels."
];

const DEFAULT_PAYMENT_SLABS: Omit<PaymentSlab, "amount">[] = [
  { label: "Advance", pct: 5, description: "Booking, Site Measurement & Design Kickoff" },
  { label: "1st Slab", pct: 30, description: "Design Freeze & Material Procurement Initiation" },
  { label: "2nd Slab", pct: 25, description: "Carcass & Plywood Structure Completion at Site" },
  { label: "3rd Slab", pct: 20, description: "Laminate Pressing, Hardware & False Ceiling" },
  { label: "4th Slab", pct: 15, description: "Painting, Polishing, Electrical & Countertop" },
  { label: "5th Slab", pct: 5, description: "Final Deep Cleaning, Snag Check & Handover" }
];

const STANDARD_TERMS = `1. Quotation Validity: This estimate is valid for 30 days from the date of issue.
2. Taxes: GST @ 18% is extra as applicable unless explicitly included in the summary above.
3. Measurement & Billing: Final billing will be based on actual site measurements taken after completion.
4. Timeline: Standard execution timeline is 45-60 working days from design sign-off & 1st slab clearance.
5. Exclusions: Core civil alterations, plumbing relocation, appliances, loose decor & society permissions unless listed in BOQ.
6. Warranty: 5-year service warranty on modular woodwork and manufacturer warranty on branded hardware.`;

const COMPANY_DETAILS = {
  name: "Make My Interiors",
  address: "Office No. 201, 2nd Floor, Reelicon Capital, Pune, Maharashtra",
  contact: "9881951312 / 9834375579 / 8888859349",
  email: "info@makemyinteriors.in",
  website: "makemyinteriors.in",
  gstin: "27AANCM6061F1ZA"
};

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizePricingType(raw: unknown): PricingType {
  const s = String(raw || "Rate").trim().toLowerCase();
  if (s === "rft") return "RFt";
  if (s === "running feet" || s === "r.ft" || s === "running_feet") return "Running feet";
  if (s === "fixed" || s === "lumpsum" || s === "lump sum") return "Fixed";
  if (s === "at actual" || s === "at_actual" || s === "actual") return "At Actual";
  return "Rate";
}

function unitForPricing(pt: PricingType): string {
  if (pt === "RFt" || pt === "Running feet") return "R.Ft";
  if (pt === "Fixed") return "Fixed";
  if (pt === "At Actual") return "At Actual";
  return "Sq.Ft";
}

function computeLineAmount(item: EstimateLineItem): number {
  if (item.pricing_type === "Fixed") return round2(item.fixed_amount || item.rate || 0);
  if (item.pricing_type === "At Actual") return round2(item.amount || 0);
  return round2((Number(item.qty) || 0) * (Number(item.rate) || 0));
}

function normalizeMasterItem(m: any): NormalizedMasterItem {
  const pt = normalizePricingType(m.pricingType ?? m.pricing_type);
  return {
    id: Number(m.id || 0),
    item_name: String(m.itemName ?? m.item_name ?? m.item ?? "").trim(),
    item_type: String(m.itemType ?? m.item_type ?? "").trim(),
    specification: String(m.specification ?? ""),
    default_qty: Number(m.defaultQty ?? m.default_qty ?? 1) || 1,
    pricing_type: pt,
    rate: Number(m.rate ?? 0) || 0,
    fixed_amount: Number(m.fixedAmount ?? m.fixed_amount ?? 0) || 0,
    is_active: m.isActive !== undefined ? Boolean(m.isActive) : m.is_active !== undefined ? Boolean(m.is_active) : true
  };
}

function normalizeLineItem(raw: any): EstimateLineItem {
  const pt = normalizePricingType(raw.pricing_type ?? raw.pricingType ?? (raw.unit === "R.Ft" ? "RFt" : "Rate"));
  const width = Number(raw.width ?? 0) || 0;
  const height = Number(raw.height ?? 0) || 0;
  const rawQty = Number(raw.qty ?? 1) || 0;
  const qty = width > 0 && height > 0 && pt !== "Fixed" && pt !== "At Actual" ? round2(width * height) : rawQty;
  const rate = Number(raw.rate ?? raw.locked_rate ?? raw.lockedRate ?? 0) || 0;
  const fixedAmount =
    Number(raw.fixed_amount ?? raw.fixedAmount ?? raw.locked_fixed_amount ?? raw.lockedFixedAmount ?? (pt === "Fixed" ? raw.amount ?? rate : 0)) || 0;
  const rawAmount = Number(raw.amount ?? 0) || 0;
  const masterId = raw.master_item_id ?? raw.masterItemId ?? null;
  const isCustom = masterId
    ? false
    : raw.is_custom !== undefined
      ? Boolean(raw.is_custom)
      : raw.isCustom !== undefined
        ? Boolean(raw.isCustom)
        : true;
  const rateLocked = Boolean(raw.rate_locked ?? raw.rateLocked ?? false);
  const rawUid = raw.uid != null && String(raw.uid).trim() ? String(raw.uid).trim() : undefined;
  const base: EstimateLineItem = {
    _key: rawUid || uid(),
    uid: rawUid,
    room: String(raw.room || "LIVING ROOM").trim().toUpperCase(),
    item: String(raw.item ?? raw.item_name ?? ""),
    item_type: String(raw.item_type ?? raw.itemType ?? ""),
    specification: String(raw.specification ?? ""),
    pricing_type: pt,
    width,
    height,
    qty: pt === "Fixed" || pt === "At Actual" ? 1 : qty,
    rate: pt === "Fixed" ? fixedAmount : rate,
    fixed_amount: fixedAmount,
    amount: pt === "At Actual" ? rawAmount : 0,
    unit: String(raw.unit || unitForPricing(pt)),
    master_item_id: masterId,
    is_custom: isCustom,
    rate_locked: rateLocked,
    rate_locked_at: raw.rate_locked_at ?? raw.rateLockedAt ?? undefined,
    rate_locked_by_id: raw.rate_locked_by_id ?? raw.rateLockedById ?? null,
    rate_locked_by_name: raw.rate_locked_by_name ?? raw.rateLockedByName ?? undefined,
    locked_rate: raw.locked_rate !== undefined ? Number(raw.locked_rate) : raw.lockedRate !== undefined ? Number(raw.lockedRate) : undefined,
    locked_fixed_amount:
      raw.locked_fixed_amount !== undefined
        ? Number(raw.locked_fixed_amount)
        : raw.lockedFixedAmount !== undefined
          ? Number(raw.lockedFixedAmount)
          : undefined
  };
  base.amount = pt === "At Actual" ? rawAmount : computeLineAmount(base);
  return base;
}

function parseJsonField<T>(val: unknown, fallback: T): T {
  if (val == null) return fallback;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return (parsed ?? fallback) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

type StarterSpec = {
  room: string;
  exactItemNames: string[];
  fallbackItem: string;
  fallbackType: string;
  fallbackSpec: string;
  pt: PricingType;
  w: number;
  h: number;
  qty: number;
  rate: number;
  fixed: number;
};

function instantiateStarterSpecs(specs: StarterSpec[], masters: NormalizedMasterItem[]): EstimateLineItem[] {
  const created = specs.map((sp) => {
    const matched = masters.find((m) =>
      sp.exactItemNames.some((n) => m.item_name.trim().toUpperCase() === n.trim().toUpperCase())
    );
    const idKey = uid();
    if (matched) {
      const pt = matched.pricing_type;
      const w = pt === "Fixed" || pt === "At Actual" ? 0 : sp.w;
      const h = pt === "Fixed" || pt === "At Actual" ? 0 : sp.h;
      const qty = pt === "Fixed" || pt === "At Actual" ? 1 : w > 0 && h > 0 ? round2(w * h) : sp.qty || matched.default_qty;
      const fixed = pt === "Fixed" ? matched.fixed_amount || matched.rate || sp.fixed : 0;
      const rate = pt === "Fixed" ? fixed : matched.rate || sp.rate;
      const item: EstimateLineItem = {
        _key: idKey,
        room: sp.room,
        item: matched.item_name,
        item_type: matched.item_type,
        specification: matched.specification || sp.fallbackSpec,
        pricing_type: pt,
        width: w,
        height: h,
        qty,
        rate,
        fixed_amount: fixed,
        amount: 0,
        unit: unitForPricing(pt),
        master_item_id: matched.id,
        is_custom: false,
        rate_locked: false
      };
      item.amount = computeLineAmount(item);
      return item;
    }
    const fallback: EstimateLineItem = {
      _key: idKey,
      room: sp.room,
      item: sp.fallbackItem,
      item_type: sp.fallbackType,
      specification: sp.fallbackSpec,
      pricing_type: sp.pt,
      width: sp.w,
      height: sp.h,
      qty: sp.qty,
      rate: sp.rate,
      fixed_amount: sp.fixed,
      amount: 0,
      unit: unitForPricing(sp.pt),
      master_item_id: null,
      is_custom: true,
      rate_locked: false
    };
    fallback.amount = computeLineAmount(fallback);
    return fallback;
  });
  return created.sort((a, b) => roomCanonicalRank(a.room) - roomCanonicalRank(b.room));
}

function build2BhkStarterItems(masters: NormalizedMasterItem[]): EstimateLineItem[] {
  const specs: StarterSpec[] = [
    { room: "ENTRANCE", exactItemNames: ["SAFETY DOOR", "MAIN DOOR"], fallbackItem: "Safety Door", fallbackType: "MS Safety Door with Veneer/Laminate", fallbackSpec: "18mm BWP plywood paneling with heavy MS grill & Godrej mortise lock", pt: "Fixed", w: 0, h: 0, qty: 1, rate: 28000, fixed: 28000 },
    { room: "FOYER AREA", exactItemNames: ["SHOE RACK"], fallbackItem: "Shoe Rack", fallbackType: "Floor Mounted Shoe Unit", fallbackSpec: "18mm BWR ply, 1.0mm external laminate, soft-close louvers & seating ledge", pt: "Rate", w: 4, h: 3, qty: 12, rate: 1450, fixed: 0 },
    { room: "LIVING ROOM", exactItemNames: ["TV UNIT", "TV CABINET"], fallbackItem: "TV Unit", fallbackType: "Modular TV Unit with Back Panel", fallbackSpec: "18mm ply box & fluted laminate panelling with 2 soft-close drawers", pt: "Rate", w: 7, h: 6, qty: 42, rate: 1550, fixed: 0 },
    { room: "LIVING ROOM", exactItemNames: ["FALSE CEILING"], fallbackItem: "False Ceiling", fallbackType: "Gyproc Gypsum Ceiling", fallbackSpec: "Saint-Gobain 12.5mm gypsum board on GI frame with cove provision", pt: "Rate", w: 14, h: 12, qty: 168, rate: 115, fixed: 0 },
    { room: "LIVING ROOM BALCONY", exactItemNames: ["BALCONY STORAGE SEAT", "BALCONY UNIT"], fallbackItem: "Balcony Storage Seat", fallbackType: "WPC Outdoor Storage Bench", fallbackSpec: "Waterproof WPC board bench with cushion top & louvered shutters", pt: "Rate", w: 5, h: 2, qty: 10, rate: 1500, fixed: 0 },
    { room: "DINNING AREA", exactItemNames: ["CROCKERY UNIT"], fallbackItem: "Crockery Unit", fallbackType: "Tall Crockery & Display Unit", fallbackSpec: "18mm BWR ply with fluted glass shutters, warm LED strip & drawers", pt: "Rate", w: 5, h: 7, qty: 35, rate: 1650, fixed: 0 },
    { room: "COMMON PASSAGE AREA", exactItemNames: ["PASSAGE PANELLING", "WALL PANELLING"], fallbackItem: "Passage Panelling", fallbackType: "Fluted Wall Panelling with Mirror", fallbackSpec: "12mm BWR ply backing with charcoal fluted louvers & warm strip light", pt: "Rate", w: 4, h: 8, qty: 32, rate: 1250, fixed: 0 },
    { room: "KITCHEN", exactItemNames: ["KITCHEN SHUTTERS", "KITCHEN BASE UNIT"], fallbackItem: "Kitchen Base Unit", fallbackType: "Modular BWP Marine Kitchen Base", fallbackSpec: "Century 710 BWP ply, 1.0mm laminate, 6 Hettich tandem drawers & SS cutlery", pt: "Rate", w: 12, h: 2.75, qty: 33, rate: 2100, fixed: 0 },
    { room: "KITCHEN", exactItemNames: ["KITCHEN OVERHEAD UNIT", "KITCHEN LOFT"], fallbackItem: "Kitchen Overhead Unit", fallbackType: "Modular Kitchen Wall & Loft Unit", fallbackSpec: "18mm BWP marine ply with hydraulic lift-up shutters & frosted glass", pt: "Rate", w: 12, h: 2.5, qty: 30, rate: 1750, fixed: 0 },
    { room: "DRY BALCONY", exactItemNames: ["UTILITY STORAGE UNIT", "DRY BALCONY STORAGE"], fallbackItem: "Utility Storage Unit", fallbackType: "BWP Marine Utility & Washing Machine Counter", fallbackSpec: "18mm BWP marine ply cabinet with granite top & overhead storage", pt: "Rate", w: 5, h: 3, qty: 15, rate: 1650, fixed: 0 },
    { room: "MASTER BEDROOM", exactItemNames: ["WARDROBE", "SLIDING WARDROBE"], fallbackItem: "Wardrobe", fallbackType: "Sliding / Hinged Full-Height Wardrobe", fallbackSpec: "18mm MR/BWR ply with loft, 2 drawers, SS hanging rod & mirror finish", pt: "Rate", w: 7, h: 9, qty: 63, rate: 1650, fixed: 0 },
    { room: "MASTER BEDROOM", exactItemNames: ["HYDRAULIC BED", "BED"], fallbackItem: "Hydraulic Bed", fallbackType: "Queen / King Hydraulic Storage Bed", fallbackSpec: "18mm BWP ply frame with heavy-duty Hettich gas lift & cushioned headboard", pt: "Fixed", w: 0, h: 0, qty: 1, rate: 48000, fixed: 48000 },
    { room: "MASTER BEDROOM BATHROOM", exactItemNames: ["BATHROOM VANITY", "VANITY UNIT"], fallbackItem: "Bathroom Vanity", fallbackType: "BWP Marine Floating Vanity Unit", fallbackSpec: "18mm BWP marine ply with HDHMR fluted shutters & under-counter storage", pt: "Fixed", w: 0, h: 0, qty: 1, rate: 18500, fixed: 18500 },
    { room: "MASTER BEDROOM BALCONY", exactItemNames: ["BALCONY PANELLING", "WPC PANELLING"], fallbackItem: "Balcony Panelling", fallbackType: "WPC Louvered Feature Wall", fallbackSpec: "Exterior-grade WPC louvers with planter ledge & warm sconce point", pt: "Rate", w: 4, h: 8, qty: 32, rate: 1350, fixed: 0 },
    { room: "KIDS BEDROOM", exactItemNames: ["WARDROBE"], fallbackItem: "Wardrobe", fallbackType: "2-Door Hinged Wardrobe with Loft", fallbackSpec: "18mm ply with pastel matte laminate, study shelf & soft-close hinges", pt: "Rate", w: 5, h: 9, qty: 45, rate: 1600, fixed: 0 },
    { room: "KIDS BEDROOM", exactItemNames: ["STUDY TABLE"], fallbackItem: "Study Table", fallbackType: "Wall Mounted Study Table & Overhead Bookshelf", fallbackSpec: "18mm ply with 2 drawers, keyboard tray & open display niches", pt: "Rate", w: 4, h: 2.5, qty: 10, rate: 1500, fixed: 0 },
    { room: "OTHER ITEMS", exactItemNames: ["INTERNAL PAINTING", "PAINTING"], fallbackItem: "Internal Painting", fallbackType: "2 Coats Putty + Royale Luxury Emulsion", fallbackSpec: "Asian Paints Royale Matte across walls & ceiling with primer coat", pt: "Rate", w: 1, h: 1250, qty: 1250, rate: 38, fixed: 0 },
    { room: "OTHER ITEMS", exactItemNames: ["ELECTRICAL WORK", "ELECTRICAL"], fallbackItem: "Electrical Work", fallbackType: "Concealed Point & LED Fixture Installation", fallbackSpec: "Polycab FR wiring, modular switchboard shifting & profile light installation", pt: "Rate", w: 0, h: 0, qty: 45, rate: 450, fixed: 0 }
  ];
  return instantiateStarterSpecs(specs, masters);
}

function build3BhkStarterItems(masters: NormalizedMasterItem[]): EstimateLineItem[] {
  const base2Bhk = build2BhkStarterItems(masters).filter((it) => it.room !== "OTHER ITEMS");
  const extra3BhkSpecs: StarterSpec[] = [
    { room: "GUEST BEDROOM", exactItemNames: ["WARDROBE", "SLIDING WARDROBE"], fallbackItem: "Wardrobe", fallbackType: "Hinged Wardrobe with Loft", fallbackSpec: "18mm MR/BWR ply with 1.0mm laminate, 2 internal drawers & soft-close hinges", pt: "Rate", w: 6, h: 9, qty: 54, rate: 1600, fixed: 0 },
    { room: "GUEST BEDROOM", exactItemNames: ["STORAGE BED", "HYDRAULIC BED", "BED"], fallbackItem: "Storage Bed", fallbackType: "Queen Storage Bed with Side Tables", fallbackSpec: "18mm BWP ply frame with box storage & laminate headboard", pt: "Fixed", w: 0, h: 0, qty: 1, rate: 42000, fixed: 42000 },
    { room: "OTHER ITEMS", exactItemNames: ["INTERNAL PAINTING", "PAINTING"], fallbackItem: "Internal Painting (3 BHK)", fallbackType: "2 Coats Putty + Royale Luxury Emulsion", fallbackSpec: "Asian Paints Royale Matte across 3 BHK walls & ceiling with primer coat", pt: "Rate", w: 1, h: 1650, qty: 1650, rate: 38, fixed: 0 },
    { room: "OTHER ITEMS", exactItemNames: ["ELECTRICAL WORK", "ELECTRICAL"], fallbackItem: "Electrical Work (3 BHK)", fallbackType: "Concealed Point & LED Fixture Installation", fallbackSpec: "Polycab FR wiring, modular switchboard shifting & profile light installation", pt: "Rate", w: 0, h: 0, qty: 60, rate: 450, fixed: 0 }
  ];
  return [...base2Bhk, ...instantiateStarterSpecs(extra3BhkSpecs, masters)].sort(
    (a, b) => roomCanonicalRank(a.room) - roomCanonicalRank(b.room)
  );
}

export function QuotationEstimateBuilder({
  quotationId,
  initialQuote,
  masterItems,
  isAdmin,
  onClose,
  onSaved,
  onMasterChanged
}: QuotationEstimateBuilderProps) {
  const { user } = useAuth();
  const [activeId, setActiveId] = useState<number>(quotationId);
  const [quoteMeta, setQuoteMeta] = useState<any>(initialQuote || null);
  const [loading, setLoading] = useState<boolean>(!initialQuote);
  const [saving, setSaving] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<string>("");
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [pricesLocked, setPricesLocked] = useState<boolean>(false);
  const [pricingMode, setPricingMode] = useState<"estimate" | "legacy">("estimate");
  const [items, setItems] = useState<EstimateLineItem[]>([]);
  const [roomsOrder, setRoomsOrder] = useState<string[]>(DEFAULT_INITIAL_ROOMS);
  const [editingRoom, setEditingRoom] = useState<string | null>(null);
  const [roomDraft, setRoomDraft] = useState<string>("");
  const [newRoomName, setNewRoomName] = useState<string>("");
  const [draggedRoom, setDraggedRoom] = useState<string | null>(null);
  const [dragOverRoom, setDragOverRoom] = useState<string | null>(null);
  const [showPdfPreview, setShowPdfPreview] = useState<boolean>(false);

  const [clientDetails, setClientDetails] = useState<ClientDetails>({
    name: "",
    address: "",
    phone: "",
    propertyType: "2 BHK",
    estimateDate: new Date().toISOString().slice(0, 10),
    estimateBy: ""
  });

  const [designingFeePct, setDesigningFeePct] = useState<number>(5);
  const [otherChargesPct, setOtherChargesPct] = useState<number>(9);
  const [discountPct, setDiscountPct] = useState<number>(0);
  const [discountFlat, setDiscountFlat] = useState<number>(0);
  const [taxPct, setTaxPct] = useState<number>(0);

  const [materialSpecs, setMaterialSpecs] = useState<string[]>(DEFAULT_MATERIAL_SPECS);
  const [paymentSlabs, setPaymentSlabs] = useState<Omit<PaymentSlab, "amount">[]>(DEFAULT_PAYMENT_SLABS);
  const [termsText, setTermsText] = useState<string>(STANDARD_TERMS);
  const [bottomTab, setBottomTab] = useState<"specs" | "slabs" | "terms">("specs");

  // Request Admin MasterData Modal
  const [requestTargetKey, setRequestTargetKey] = useState<string | null>(null);
  const [requestReason, setRequestReason] = useState<string>("");

  const normalizedMasters = useMemo(
    () => masterItems.map(normalizeMasterItem).filter((m) => m.is_active && m.item_name),
    [masterItems]
  );

  const uniqueCategories = useMemo(
    () => Array.from(new Set(normalizedMasters.map((m) => m.item_name))),
    [normalizedMasters]
  );

  const hydrateFromQuote = (q: any) => {
    if (!q) return;
    setQuoteMeta(q);
    const mode = (q.pricingMode ?? q.pricing_mode ?? "estimate") === "legacy" ? "legacy" : "estimate";
    setPricingMode(mode);
    setPricesLocked(Boolean(q.pricesLocked ?? q.prices_locked ?? false));

    const rawItems: any[] = Array.isArray(q.items) ? q.items : parseJsonField<any[]>(q.items_json, []);
    const normItems = rawItems.map(normalizeLineItem);

    const cd = parseJsonField<Partial<ClientDetails> & { roomOrder?: string[] }>(
      q.clientDetails ?? q.client_details ?? q.client_details_json,
      {}
    );
    const rawRoomOrder = parseJsonField<string[]>(q.roomOrder ?? q.room_order ?? cd.roomOrder, []);
    const normalizedSavedRooms = Array.isArray(rawRoomOrder)
      ? rawRoomOrder.map((r) => String(r || "").trim().toUpperCase()).filter(Boolean)
      : [];
    const itemRooms = Array.from(new Set(normItems.map((it) => it.room).filter(Boolean)));
    const resolvedRooms =
      normalizedSavedRooms.length > 0
        ? Array.from(new Set([...normalizedSavedRooms, ...itemRooms]))
        : itemRooms.length > 0
          ? itemRooms.sort((a, b) => roomCanonicalRank(a) - roomCanonicalRank(b))
          : DEFAULT_INITIAL_ROOMS;
    setRoomsOrder(resolvedRooms);
    setItems(sortItemsByRoomsOrder(normItems, resolvedRooms));

    setClientDetails({
      name: cd.name || q.sourceName || q.source_name || "",
      address: cd.address || "",
      phone: cd.phone || "",
      propertyType: cd.propertyType || "2 BHK",
      estimateDate: cd.estimateDate || q.createdAt || new Date().toISOString().slice(0, 10),
      estimateBy: cd.estimateBy || q.authorName || ""
    });

    const isLegacy = mode === "legacy";
    const dFeePct = Number(q.designingFeePct ?? q.designing_fee_pct ?? (isLegacy ? 0 : 5));
    const oChgPct = Number(q.otherChargesPct ?? q.other_charges_pct ?? (isLegacy ? 0 : 9));
    setDesigningFeePct(dFeePct);
    setOtherChargesPct(oChgPct);
    const dPct = Number(q.discountPct ?? q.discount_pct ?? 0) || 0;
    setDiscountPct(dPct);
    const totalDisc = Number(q.discountAmount ?? q.discount_amount ?? 0) || 0;
    setDiscountFlat(dPct > 0 ? 0 : totalDisc);
    setTaxPct(Number(q.taxPct ?? q.tax_pct ?? (isLegacy ? 18 : 0)));

    const specs = parseJsonField<any[]>(q.materialSpecs ?? q.material_specs ?? q.material_specs_json, []);
    if (Array.isArray(specs) && specs.length > 0) {
      setMaterialSpecs(specs.map((s) => (typeof s === "string" ? s : `${s.title || ""}: ${s.detail || ""}`.trim())));
    } else {
      setMaterialSpecs(DEFAULT_MATERIAL_SPECS);
    }

    const slabs = parseJsonField<any[]>(q.paymentSlabs ?? q.payment_slabs ?? q.payment_slabs_json, []);
    if (Array.isArray(slabs) && slabs.length > 0) {
      setPaymentSlabs(
        slabs.map((s) => ({
          label: String(s.label || ""),
          pct: Number(s.pct || 0),
          description: String(s.description || "")
        }))
      );
    } else {
      setPaymentSlabs(DEFAULT_PAYMENT_SLABS);
    }

    const rawTerms = q.termsText ?? q.terms_text ?? q.notes ?? "";
    setTermsText(rawTerms || STANDARD_TERMS);
  };

  useEffect(() => {
    setActiveId(quotationId);
  }, [quotationId]);

  useEffect(() => {
    if (initialQuote) hydrateFromQuote(initialQuote);
    let cancelled = false;
    (async () => {
      try {
        const fresh = await api<any>(`/aicoreapi/quotations/${activeId}`);
        if (!cancelled && fresh) hydrateFromQuote(fresh);
      } catch {
        // Fallback to initialQuote if single-quote GET isn't available yet
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  // Live financial formula chain
  const totals = useMemo(() => {
    const grossTotal = round2(items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0));
    const designingFeeAmount = round2((grossTotal * designingFeePct) / 100);
    const otherChargesAmount = round2((grossTotal * otherChargesPct) / 100);
    const finalAmount = round2(grossTotal + designingFeeAmount + otherChargesAmount);
    const discountAmount =
      discountPct > 0
        ? round2((finalAmount * discountPct) / 100)
        : round2(Math.max(0, Number(discountFlat) || 0));
    const netAfterDiscount = Math.max(0, round2(finalAmount - discountAmount));
    const taxAmount = round2((netAfterDiscount * taxPct) / 100);
    const finalisedAmount = round2(netAfterDiscount + taxAmount);
    return {
      grossTotal,
      designingFeeAmount,
      otherChargesAmount,
      finalAmount,
      discountAmount,
      netAfterDiscount,
      taxAmount,
      finalisedAmount
    };
  }, [items, designingFeePct, otherChargesPct, discountPct, discountFlat, taxPct]);

  const computedSlabs: PaymentSlab[] = useMemo(
    () =>
      paymentSlabs.map((s) => ({
        ...s,
        amount: round2((totals.finalisedAmount * (Number(s.pct) || 0)) / 100)
      })),
    [paymentSlabs, totals.finalisedAmount]
  );

  const slabPctSum = useMemo(
    () => round2(paymentSlabs.reduce((sum, s) => sum + (Number(s.pct) || 0), 0)),
    [paymentSlabs]
  );

  const notify = (type: "ok" | "err", text: string) => setBanner({ type, text });

  const updateItem = (key: string, patch: Partial<EstimateLineItem>) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it._key !== key) return it;
        const next: EstimateLineItem = { ...it, ...patch };
        next.amount = next.pricing_type === "At Actual" && patch.amount !== undefined
          ? round2(patch.amount)
          : computeLineAmount(next);
        return next;
      })
    );
  };

  const handleCategoryChange = (key: string, category: string) => {
    const existing = items.find((i) => i._key === key);
    if (existing?.rate_locked) return;
    if (category === "__CUSTOM__") {
      updateItem(key, {
        is_custom: true,
        master_item_id: null,
        item: "",
        item_type: "",
        specification: "",
        pricing_type: "Rate",
        rate: 0,
        fixed_amount: 0,
        qty: 1,
        width: 0,
        height: 0
      });
      return;
    }
    const matching = normalizedMasters.filter((m) => m.item_name === category);
    const first = matching[0];
    if (first) {
      const pt = first.pricing_type;
      const qty = pt === "Fixed" || pt === "At Actual" ? 1 : first.default_qty || 1;
      updateItem(key, {
        is_custom: false,
        master_item_id: first.id,
        item: first.item_name,
        item_type: first.item_type,
        specification: first.specification,
        pricing_type: pt,
        rate: pt === "Fixed" ? first.fixed_amount || first.rate : first.rate,
        fixed_amount: first.fixed_amount,
        width: 0,
        height: 0,
        qty,
        unit: unitForPricing(pt),
        amount: pt === "Fixed" ? first.fixed_amount || first.rate : pt === "At Actual" ? 0 : round2(qty * first.rate)
      });
    } else {
      updateItem(key, { item: category, is_custom: false });
    }
  };

  const handleTypeChange = (key: string, typeName: string, category: string) => {
    const current = items.find((i) => i._key === key);
    if (current?.rate_locked) return;
    const match = normalizedMasters.find((m) => m.item_name === category && m.item_type === typeName);
    if (!match) {
      updateItem(key, { item_type: typeName });
      return;
    }
    const pt = match.pricing_type;
    const hasDims = current && current.width > 0 && current.height > 0 && pt !== "Fixed" && pt !== "At Actual";
    const qty = pt === "Fixed" || pt === "At Actual" ? 1 : hasDims ? round2(current!.width * current!.height) : match.default_qty || 1;
    updateItem(key, {
      is_custom: false,
      master_item_id: match.id,
      item_type: match.item_type,
      specification: match.specification,
      pricing_type: pt,
      rate: pt === "Fixed" ? match.fixed_amount || match.rate : match.rate,
      fixed_amount: match.fixed_amount,
      qty,
      unit: unitForPricing(pt),
      amount: pt === "Fixed" ? match.fixed_amount || match.rate : pt === "At Actual" ? current?.amount || 0 : round2(qty * match.rate)
    });
  };

  const handleDimensionChange = (key: string, field: "width" | "height", val: number) => {
    const current = items.find((i) => i._key === key);
    if (!current) return;
    const w = field === "width" ? val : current.width;
    const h = field === "height" ? val : current.height;
    const nextQty = w > 0 && h > 0 ? round2(w * h) : current.qty;
    updateItem(key, { width: w, height: h, qty: nextQty });
  };

  const reorderRooms = (nextOrder: string[]) => {
    const uniqueOrder = Array.from(new Set(nextOrder));
    setRoomsOrder(uniqueOrder);
    setItems((prev) => sortItemsByRoomsOrder(prev, uniqueOrder));
  };

  const moveRoom = (room: string, dir: -1 | 1) => {
    const idx = allRooms.indexOf(room);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= allRooms.length) return;
    const next = [...allRooms];
    [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
    reorderRooms(next);
  };

  const addItemToRoom = (room: string) => {
    const firstMaster = normalizedMasters[0];
    const idKey = uid();
    const newItem: EstimateLineItem = firstMaster
      ? {
          _key: idKey,
          room,
          item: firstMaster.item_name,
          item_type: firstMaster.item_type,
          specification: firstMaster.specification,
          pricing_type: firstMaster.pricing_type,
          width: 0,
          height: 0,
          qty: firstMaster.pricing_type === "Fixed" || firstMaster.pricing_type === "At Actual" ? 1 : firstMaster.default_qty || 1,
          rate: firstMaster.pricing_type === "Fixed" ? firstMaster.fixed_amount || firstMaster.rate : firstMaster.rate,
          fixed_amount: firstMaster.fixed_amount,
          amount: 0,
          unit: unitForPricing(firstMaster.pricing_type),
          master_item_id: firstMaster.id,
          is_custom: false,
          rate_locked: false
        }
      : {
          _key: idKey,
          room,
          item: "",
          item_type: "",
          specification: "",
          pricing_type: "Rate",
          width: 0,
          height: 0,
          qty: 1,
          rate: 0,
          fixed_amount: 0,
          amount: 0,
          unit: "Sq.Ft",
          master_item_id: null,
          is_custom: true,
          rate_locked: false
        };
    newItem.amount = computeLineAmount(newItem);
    const nextOrder = allRooms.includes(room) ? allRooms : [...allRooms, room];
    if (!allRooms.includes(room)) setRoomsOrder(nextOrder);
    setItems((prev) => sortItemsByRoomsOrder([...prev, newItem], nextOrder));
  };

  const addRoom = (roomName?: string, isPreset = false) => {
    const clean = (roomName || newRoomName).trim().toUpperCase();
    if (!clean) return;
    if (!allRooms.includes(clean)) {
      const next = [...allRooms];
      if (isPreset) {
        const targetRank = roomCanonicalRank(clean);
        const insertIdx = next.findIndex((r) => roomCanonicalRank(r) > targetRank);
        if (insertIdx === -1) next.push(clean);
        else next.splice(insertIdx, 0, clean);
      } else {
        const otherIdx = next.indexOf("OTHER ITEMS");
        if (otherIdx === -1) next.push(clean);
        else next.splice(otherIdx, 0, clean);
      }
      reorderRooms(next);
    }
    setNewRoomName("");
  };

  const commitRoomRename = (oldRoom: string) => {
    const clean = roomDraft.trim().toUpperCase();
    setEditingRoom(null);
    if (!clean || clean === oldRoom) return;
    const mappedOrder = Array.from(new Set(allRooms.map((r) => (r === oldRoom ? clean : r))));
    setRoomsOrder(mappedOrder);
    setItems((prev) =>
      sortItemsByRoomsOrder(
        prev.map((it) => (it.room === oldRoom ? { ...it, room: clean } : it)),
        mappedOrder
      )
    );
  };

  const syncRatesFromMaster = () => {
    let updatedCount = 0;
    setItems((prev) =>
      prev.map((it) => {
        if (it.rate_locked || it.is_custom) return it;
        const m =
          (it.master_item_id ? normalizedMasters.find((x) => x.id === it.master_item_id) : undefined) ||
          normalizedMasters.find((x) => x.item_name === it.item && x.item_type === it.item_type);
        if (!m) return it;
        updatedCount += 1;
        const pt = m.pricing_type;
        const next: EstimateLineItem = {
          ...it,
          master_item_id: m.id,
          pricing_type: pt,
          rate: pt === "Fixed" ? m.fixed_amount || m.rate : m.rate,
          fixed_amount: m.fixed_amount,
          unit: unitForPricing(pt)
        };
        next.amount = pt === "At Actual" ? it.amount : computeLineAmount(next);
        return next;
      })
    );
    notify("ok", `Synced ${updatedCount} live MasterData item(s) with latest rates (locked items unchanged).`);
  };

  const loadTemplate = async (kind: "2bhk" | "3bhk") => {
    const label = kind === "3bhk" ? "3 BHK" : "2 BHK";
    if (
      items.length > 0 &&
      !window.confirm(`Load standard ${label} starter items? Existing items will be kept and new items will use live MasterData rates.`)
    ) {
      return;
    }
    setBusyAction(`template-${kind}`);
    let starter: EstimateLineItem[] = [];
    try {
      const resp = await api<any>("/aicoreapi/boq-templates");
      const tplKey = kind === "3bhk" ? "3BHK" : "2BHK";
      const rawList = resp?.templates?.[tplKey];
      if (Array.isArray(rawList) && rawList.length > 0) {
        starter = rawList.map((raw: any) => ({
          ...normalizeLineItem(raw),
          rate_locked: false
        }));
      }
    } catch {
      // Fallback to exact-name MasterData match below when offline
    } finally {
      setBusyAction("");
    }
    if (starter.length === 0) {
      starter = kind === "3bhk" ? build3BhkStarterItems(normalizedMasters) : build2BhkStarterItems(normalizedMasters);
    }
    const starterRooms = Array.from(new Set(starter.map((s) => s.room)));
    const nextRooms = [...allRooms];
    for (const r of starterRooms) {
      if (!nextRooms.includes(r)) {
        const targetRank = roomCanonicalRank(r);
        const insertIdx = nextRooms.findIndex((existing) => roomCanonicalRank(existing) > targetRank);
        if (insertIdx === -1) nextRooms.push(r);
        else nextRooms.splice(insertIdx, 0, r);
      }
    }
    setRoomsOrder(nextRooms);
    setItems((prev) => sortItemsByRoomsOrder([...prev, ...starter], nextRooms));
    if (pricingMode === "legacy") {
      setPricingMode("estimate");
      setDesigningFeePct(5);
      setOtherChargesPct(9);
      setTaxPct(0);
    }
    notify("ok", `Loaded ${starter.length} standard ${label} estimate items with live MasterData rates.`);
  };

  const buildPatchPayload = (
    itemList: EstimateLineItem[] = items,
    lockOverride: boolean = false,
    extraMeta?: Record<string, any>
  ) => {
    const orderedItems = sortItemsByRoomsOrder(itemList, allRooms);
    const cleanItems = orderedItems.map(({ _key, requested, ...rest }) => ({
      ...rest,
      uid: rest.uid || undefined,
      amount: rest.pricing_type === "At Actual" ? round2(rest.amount) : computeLineAmount({ ...rest, _key })
    }));
    const nextGross = round2(cleanItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0));
    const nextDesignAmt = round2((nextGross * designingFeePct) / 100);
    const nextOtherAmt = round2((nextGross * otherChargesPct) / 100);
    const nextFinal = round2(nextGross + nextDesignAmt + nextOtherAmt);
    const nextDiscAmt =
      discountPct > 0 ? round2((nextFinal * discountPct) / 100) : round2(Math.max(0, Number(discountFlat) || 0));
    const nextNet = Math.max(0, round2(nextFinal - nextDiscAmt));
    const nextTaxAmt = round2((nextNet * taxPct) / 100);
    const nextFinalised = round2(nextNet + nextTaxAmt);
    const nextSlabs = paymentSlabs.map((s) => ({
      ...s,
      amount: round2((nextFinalised * (Number(s.pct) || 0)) / 100)
    }));

    return {
      pricing_mode: pricingMode,
      ...(lockOverride ? { prices_locked: true } : { prices_locked: false }),
      room_order: allRooms,
      items: cleanItems,
      subtotal: nextGross,
      designing_fee_pct: designingFeePct,
      designing_fee_amount: nextDesignAmt,
      other_charges_pct: otherChargesPct,
      other_charges_amount: nextOtherAmt,
      discount_pct: discountPct,
      discount_amount: nextDiscAmt,
      tax_pct: taxPct,
      tax_amount: nextTaxAmt,
      total_amount: nextFinalised,
      client_details: { ...clientDetails, roomOrder: allRooms },
      material_specs: materialSpecs.filter((s) => s.trim().length > 0),
      payment_slabs: nextSlabs,
      terms_text: termsText,
      notes: termsText,
      ...(extraMeta || {})
    };
  };

  const lockItemRates = async () => {
    const nowIso = new Date().toISOString();
    const lockUserId = user?.id ?? null;
    const lockUserName = user?.name || clientDetails.estimateBy || "User";
    const stampedItems = items.map((it) => {
      if (it.rate_locked) return it;
      return {
        ...it,
        uid: it.uid || undefined,
        rate_locked: true,
        rate_locked_at: nowIso,
        rate_locked_by_id: lockUserId,
        rate_locked_by_name: lockUserName,
        locked_rate: it.rate,
        locked_fixed_amount: it.fixed_amount
      };
    });
    setItems(stampedItems);
    setPricesLocked(true);
    setSaving(true);
    try {
      const payload = buildPatchPayload(stampedItems, true, {
        prices_locked_at: quoteMeta?.pricesLockedAt ?? quoteMeta?.prices_locked_at ?? nowIso,
        prices_locked_by_id: quoteMeta?.pricesLockedById ?? quoteMeta?.prices_locked_by_id ?? lockUserId,
        prices_locked_by_name: quoteMeta?.pricesLockedByName ?? quoteMeta?.prices_locked_by_name ?? lockUserName
      });
      const updated = await api<any>(`/aicoreapi/quotations/${activeId}`, {
        method: "PATCH",
        body: JSON.stringify(payload)
      });
      hydrateFromQuote(updated);
      notify("ok", `MasterData rates locked on ${formatLockTime(nowIso)} by ${lockUserName}.`);
      onSaved(updated);
    } catch (e: any) {
      notify("err", e?.message || "Failed to lock rates.");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (): Promise<any | null> => {
    setSaving(true);
    try {
      const updated = await api<any>(`/aicoreapi/quotations/${activeId}`, {
        method: "PATCH",
        body: JSON.stringify(buildPatchPayload(items, false))
      });
      hydrateFromQuote(updated);
      notify("ok", "Estimate saved successfully.");
      onSaved(updated);
      return updated;
    } catch (e: any) {
      notify("err", e?.message || "Failed to save estimate.");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    setBusyAction("share");
    try {
      const nowIso = new Date().toISOString();
      const lockUserId = user?.id ?? null;
      const lockUserName = user?.name || clientDetails.estimateBy || "User";
      const stampedItems = items.map((it) =>
        it.rate_locked
          ? it
          : {
              ...it,
              uid: it.uid || undefined,
              rate_locked: true,
              rate_locked_at: nowIso,
              rate_locked_by_id: lockUserId,
              rate_locked_by_name: lockUserName,
              locked_rate: it.rate,
              locked_fixed_amount: it.fixed_amount
            }
      );
      const patchBody = buildPatchPayload(stampedItems, true, {
        prices_locked_at: quoteMeta?.pricesLockedAt ?? quoteMeta?.prices_locked_at ?? nowIso,
        prices_locked_by_id: quoteMeta?.pricesLockedById ?? quoteMeta?.prices_locked_by_id ?? lockUserId,
        prices_locked_by_name: quoteMeta?.pricesLockedByName ?? quoteMeta?.prices_locked_by_name ?? lockUserName
      });
      await api<any>(`/aicoreapi/quotations/${activeId}`, {
        method: "PATCH",
        body: JSON.stringify(patchBody)
      });
      const res = await api<any>(`/aicoreapi/quotations/${activeId}/share`, { method: "POST" });
      setPricesLocked(true);
      if (res) hydrateFromQuote(res);
      notify("ok", "Prices locked & quotation shared with client (Under Negotiation).");
      onSaved(res);
    } catch (e: any) {
      notify("err", e?.message || "Failed to share quotation.");
    } finally {
      setBusyAction("");
    }
  };

  const handleClone = async () => {
    setBusyAction("clone");
    try {
      await handleSave();
      const cloned = await api<any>(`/aicoreapi/quotations/${activeId}/clone-version`, { method: "POST" });
      if (cloned?.id) {
        setActiveId(cloned.id);
        hydrateFromQuote(cloned);
        notify("ok", `Cloned as ${cloned.referenceNumber || `v${cloned.version}`}.`);
        onSaved(cloned);
      }
    } catch (e: any) {
      notify("err", e?.message || "Failed to clone version.");
    } finally {
      setBusyAction("");
    }
  };

  const handleExportExcel = async () => {
    setBusyAction("export");
    try {
      const ref = quoteMeta?.referenceNumber || quoteMeta?.reference_number || `Estimate_${activeId}`;
      const ver = quoteMeta?.version || 1;
      await downloadFile(`/aicoreapi/quotations/${activeId}/export`, `${ref}_v${ver}.xlsx`);
      notify("ok", "Excel estimate downloaded.");
    } catch (e: any) {
      notify("err", e?.message || "Export failed.");
    } finally {
      setBusyAction("");
    }
  };

  const handleSaveCustomToMaster = async (it: EstimateLineItem) => {
    if (!it.item.trim() || !it.item_type.trim()) {
      notify("err", "Enter Item Name and Type before saving to MasterData.");
      return;
    }
    setBusyAction(`master-${it._key}`);
    try {
      const created = await api<any>("/aicoreapi/boq-master", {
        method: "POST",
        body: JSON.stringify({
          item_name: it.item.trim(),
          item_type: it.item_type.trim(),
          specification: it.specification,
          default_qty: it.qty || 1,
          pricing_type: it.pricing_type,
          rate: it.rate || 0,
          fixed_amount: it.fixed_amount || 0
        })
      });
      updateItem(it._key, { is_custom: false, master_item_id: created?.id ?? null });
      notify("ok", `Added "${it.item} - ${it.item_type}" to MasterData.`);
      onMasterChanged?.();
    } catch (e: any) {
      notify("err", e?.message || "Failed to save to MasterData.");
    } finally {
      setBusyAction("");
    }
  };

  const submitMasterRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = items.find((i) => i._key === requestTargetKey);
    if (!target) return;
    if (!target.item.trim() || !target.item_type.trim()) {
      notify("err", "Enter Item Name and Type before sending request.");
      return;
    }
    setBusyAction("request");
    try {
      await api("/aicoreapi/boq-master/requests", {
        method: "POST",
        body: JSON.stringify({
          quotation_id: activeId,
          item_name: target.item.trim(),
          item_type: target.item_type.trim(),
          specification: target.specification,
          default_qty: target.qty || 1,
          pricing_type: target.pricing_type,
          rate: target.rate || 0,
          fixed_amount: target.fixed_amount || 0,
          reason: requestReason.trim() || "Requested from Estimate Builder"
        })
      });
      updateItem(target._key, { requested: true });
      setRequestTargetKey(null);
      setRequestReason("");
      notify("ok", `Sent "${target.item}" to Admin for MasterData approval.`);
    } catch (e: any) {
      notify("err", e?.message || "Failed to submit MasterData request.");
    } finally {
      setBusyAction("");
    }
  };

  const version = Number(quoteMeta?.version || 1);
  const refNo = quoteMeta?.referenceNumber || quoteMeta?.reference_number || `#${activeId}`;
  const status = quoteMeta?.status || "Draft Quote";
  const allRooms = useMemo(() => {
    const itemRooms = items.map((i) => i.room).filter(Boolean);
    return Array.from(new Set([...roomsOrder, ...itemRooms]));
  }, [roomsOrder, items]);

  const lockedItemsCount = useMemo(() => items.filter((it) => it.rate_locked).length, [items]);
  const unlockedItemsCount = useMemo(() => items.filter((it) => !it.rate_locked).length, [items]);
  const firstLockedItem = useMemo(() => items.find((it) => it.rate_locked), [items]);
  const effectiveLockedAt =
    quoteMeta?.pricesLockedAt ?? quoteMeta?.prices_locked_at ?? firstLockedItem?.rate_locked_at ?? "";
  const effectiveLockedBy =
    quoteMeta?.pricesLockedByName ?? quoteMeta?.prices_locked_by_name ?? firstLockedItem?.rate_locked_by_name ?? "";
  const hasLockedRates = Boolean(effectiveLockedAt || effectiveLockedBy || lockedItemsCount > 0);

  const printableQuoteSnapshot = useMemo(() => {
    const orderedItems = sortItemsByRoomsOrder(items, allRooms).map(({ _key, requested, ...rest }) => ({
      ...rest,
      uid: rest.uid || undefined,
      amount: rest.pricing_type === "At Actual" ? round2(rest.amount) : computeLineAmount({ ...rest, _key })
    }));
    const cleanSpecs = materialSpecs.filter((s) => s.trim().length > 0);
    return {
      ...(quoteMeta || {}),
      id: activeId,
      referenceNumber: refNo,
      reference_number: refNo,
      version,
      name: quoteMeta?.name || "Quotation Estimate",
      status,
      pricingMode,
      pricing_mode: pricingMode,
      pricesLocked: hasLockedRates || pricesLocked,
      prices_locked: hasLockedRates || pricesLocked,
      pricesLockedAt: effectiveLockedAt,
      prices_locked_at: effectiveLockedAt,
      pricesLockedByName: effectiveLockedBy,
      prices_locked_by_name: effectiveLockedBy,
      clientDetails,
      client_details: clientDetails,
      companyDetails: quoteMeta?.companyDetails || COMPANY_DETAILS,
      roomOrder: allRooms,
      room_order: allRooms,
      items: orderedItems,
      subtotal: totals.grossTotal,
      designingFeePct,
      designing_fee_pct: designingFeePct,
      designingFeeAmount: totals.designingFeeAmount,
      designing_fee_amount: totals.designingFeeAmount,
      otherChargesPct,
      other_charges_pct: otherChargesPct,
      otherChargesAmount: totals.otherChargesAmount,
      other_charges_amount: totals.otherChargesAmount,
      finalBeforeDiscount: totals.finalAmount,
      discountPct,
      discount_pct: discountPct,
      discountAmount: totals.discountAmount,
      discount_amount: totals.discountAmount,
      taxPct,
      tax_pct: taxPct,
      taxAmount: totals.taxAmount,
      tax_amount: totals.taxAmount,
      totalAmount: totals.finalisedAmount,
      total_amount: totals.finalisedAmount,
      materialSpecs: cleanSpecs,
      material_specs: cleanSpecs,
      paymentSlabs: computedSlabs,
      payment_slabs: computedSlabs,
      termsText,
      terms_text: termsText,
      notes: termsText,
      createdAt: quoteMeta?.createdAt || clientDetails.estimateDate
    };
  }, [
    quoteMeta,
    activeId,
    refNo,
    version,
    status,
    pricingMode,
    hasLockedRates,
    pricesLocked,
    effectiveLockedAt,
    effectiveLockedBy,
    clientDetails,
    allRooms,
    items,
    totals,
    designingFeePct,
    otherChargesPct,
    discountPct,
    taxPct,
    materialSpecs,
    computedSlabs,
    termsText
  ]);

  const requestItemObj = items.find((i) => i._key === requestTargetKey) || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4 print:static print:bg-white print:p-0">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .estimate-print-root, .estimate-print-root * { visibility: visible; }
          .estimate-print-root {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            box-shadow: none !important;
            border-radius: 0 !important;
          }
          .no-print { display: none !important; }
          .print-scroll-visible { overflow: visible !important; height: auto !important; }
        }
      `}</style>

      <div className="estimate-print-root flex h-[95vh] w-full max-w-[1440px] flex-col overflow-hidden rounded-2xl border border-[#ececec] bg-[#f8f8fa] shadow-2xl">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#ececec] bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg bg-[#fee1e3] px-2.5 py-1 text-xs font-bold text-[#fc5e6a]">
              {refNo} · v{version}
            </span>
            <h2 className="text-base font-bold text-[#1d1b20]">
              {quoteMeta?.name || "Quotation Estimate Builder"}
            </h2>
            <span className="rounded-full bg-[#BFE1F6] px-2.5 py-0.5 text-xs font-semibold text-[#1d1b20]">
              {status}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn-primary flex items-center gap-1 px-3.5 py-1.5 text-xs"
            >
              <span className="material-icons !text-sm">save</span>
              {saving ? "Saving..." : "Save Estimate"}
            </button>
            <button
              type="button"
              onClick={handleShare}
              disabled={busyAction === "share"}
              className="rounded-lg bg-[#007aff] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0066d6] disabled:opacity-50"
            >
              {busyAction === "share" ? "Sharing..." : "Share with Client"}
            </button>
            <button
              type="button"
              onClick={handleClone}
              disabled={busyAction === "clone"}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              {busyAction === "clone" ? "Cloning..." : `Clone v${version + 1}`}
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={busyAction === "export"}
              className="rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              {busyAction === "export" ? "Exporting..." : "Download Excel (.xlsx)"}
            </button>
            <button
              type="button"
              onClick={() => setShowPdfPreview(true)}
              className="rounded-lg border border-[#fc5e6a] bg-[#fee1e3]/40 px-3 py-1.5 text-xs font-semibold text-[#fc5e6a] hover:bg-[#fee1e3]"
            >
              Preview Quote PDF
            </button>
            <button
              type="button"
              onClick={() => openQuotePdfWindow(printableQuoteSnapshot)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-200 bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-200"
            >
              Close
            </button>
          </div>
        </div>

        {/* Price-Lock Banner */}
        <div
          className={`no-print flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2 text-xs ${
            hasLockedRates
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            {hasLockedRates ? (
              <>
                <span className="font-semibold">
                  🔒 MasterData Rates Locked
                  {effectiveLockedAt ? ` on ${formatLockTime(effectiveLockedAt)}` : ""}
                  {effectiveLockedBy ? ` by ${effectiveLockedBy}` : ""}
                </span>
                {unlockedItemsCount > 0 && (
                  <>
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                      {unlockedItemsCount} new live {unlockedItemsCount === 1 ? "item" : "items"}
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={lockItemRates}
                      className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      🔒 Lock New Item Rates
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                <span className="font-semibold">⚠️ LIVE PRICES - Rates can sync with Master Data</span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={lockItemRates}
                  className="rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  🔒 Lock Prices (Safe to Send)
                </button>
              </>
            )}
            {pricingMode === "legacy" && (
              <button
                type="button"
                onClick={() => {
                  setPricingMode("estimate");
                  setDesigningFeePct(5);
                  setOtherChargesPct(9);
                  setTaxPct(0);
                  notify("ok", "Switched to Estimate formula mode (5% Design + 9% Other Charges).");
                }}
                className="rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
              >
                Apply Estimate Formula (5% + 9%)
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {unlockedItemsCount > 0 && (
              <button
                type="button"
                onClick={syncRatesFromMaster}
                className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Sync Live Items from MasterData
              </button>
            )}
            <button
              type="button"
              onClick={() => loadTemplate("2bhk")}
              className="rounded-lg border border-[#fc5e6a] bg-white px-3 py-1 text-xs font-semibold text-[#fc5e6a] hover:bg-[#fee1e3]/40"
            >
              Load 2 BHK Template
            </button>
            <button
              type="button"
              onClick={() => loadTemplate("3bhk")}
              className="rounded-lg border border-[#fc5e6a] bg-white px-3 py-1 text-xs font-semibold text-[#fc5e6a] hover:bg-[#fee1e3]/40"
            >
              Load 3 BHK Template
            </button>
          </div>
        </div>

        {/* Status Toast / Banner */}
        {banner && (
          <div
            className={`no-print flex items-center justify-between px-4 py-2 text-xs font-medium ${
              banner.type === "ok" ? "bg-emerald-600 text-white" : "bg-red-600 text-white"
            }`}
          >
            <span>{banner.text}</span>
            <button onClick={() => setBanner(null)} className="ml-4 font-bold opacity-80 hover:opacity-100">
              ×
            </button>
          </div>
        )}

        {/* Scrollable Estimate Body */}
        <div className="print-scroll-visible flex-1 space-y-4 overflow-y-auto p-4">
          {loading ? (
            <div className="card-surface p-10 text-center text-sm text-gray-500">Loading quotation estimate...</div>
          ) : (
            <>
              {/* Company & Client Details Card */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="card-surface p-4 text-xs">
                  <div className="mb-3 flex items-center justify-between border-b pb-2">
                    <h3 className="text-sm font-bold text-[#1d1b20]">Client&apos;s Details</h3>
                    <span className="text-[11px] text-gray-400">Estimate Sheet Header</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="font-semibold text-gray-600">Name</label>
                      <input
                        value={clientDetails.name}
                        onChange={(e) => setClientDetails({ ...clientDetails, name: e.target.value })}
                        placeholder="Client Name"
                        className="mt-1 w-full rounded-lg border px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-gray-600">Phone No.</label>
                      <input
                        value={clientDetails.phone}
                        onChange={(e) => setClientDetails({ ...clientDetails, phone: e.target.value })}
                        placeholder="Phone Number"
                        className="mt-1 w-full rounded-lg border px-2.5 py-1.5"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-semibold text-gray-600">Project Address</label>
                      <input
                        value={clientDetails.address}
                        onChange={(e) => setClientDetails({ ...clientDetails, address: e.target.value })}
                        placeholder="Site / Project Address"
                        className="mt-1 w-full rounded-lg border px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-gray-600">Property</label>
                      <select
                        value={clientDetails.propertyType}
                        onChange={(e) => setClientDetails({ ...clientDetails, propertyType: e.target.value })}
                        className="mt-1 w-full rounded-lg border px-2.5 py-1.5"
                      >
                        {PROPERTY_TYPES.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="font-semibold text-gray-600">Date</label>
                        <input
                          type="date"
                          value={clientDetails.estimateDate}
                          onChange={(e) => setClientDetails({ ...clientDetails, estimateDate: e.target.value })}
                          className="mt-1 w-full rounded-lg border px-2 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-gray-600">Estimate By</label>
                        <input
                          value={clientDetails.estimateBy}
                          onChange={(e) => setClientDetails({ ...clientDetails, estimateBy: e.target.value })}
                          placeholder="Author"
                          className="mt-1 w-full rounded-lg border px-2 py-1.5"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card-surface flex flex-col justify-between p-4 text-xs">
                  <div>
                    <div className="mb-3 flex items-center justify-between border-b pb-2">
                      <h3 className="text-sm font-bold text-[#fc5e6a]">{COMPANY_DETAILS.name}</h3>
                      <span className="rounded bg-[#fee1e3] px-2 py-0.5 text-[11px] font-bold text-[#fc5e6a]">
                        GSTIN: {COMPANY_DETAILS.gstin}
                      </span>
                    </div>
                    <div className="space-y-1.5 text-gray-700">
                      <p><strong>Address:</strong> {COMPANY_DETAILS.address}</p>
                      <p><strong>Contact:</strong> {COMPANY_DETAILS.contact}</p>
                      <p><strong>Email:</strong> {COMPANY_DETAILS.email}</p>
                      <p><strong>Website:</strong> {COMPANY_DETAILS.website}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-lg bg-[#f8f8fa] px-3 py-2 text-[11px] text-gray-600">
                    <span>Ref: <strong className="text-[#1d1b20]">{refNo}</strong> · Version <strong className="text-[#1d1b20]">v{version}</strong></span>
                    <span>Items: <strong className="text-[#1d1b20]">{items.length}</strong> · Finalised: <strong className="text-[#fc5e6a]">{formatINR(totals.finalisedAmount)}</strong></span>
                  </div>
                </div>
              </div>

              {/* Room / Area BOQ Table */}
              <div className="card-surface overflow-hidden">
                <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b bg-[#f8f8fa] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-[#1d1b20]">Estimate BOQ Sheet</h3>
                    <span className="text-xs text-gray-500">({items.length} line items across {allRooms.length} areas)</span>
                    {lockedItemsCount > 0 && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        🔒 {lockedItemsCount} Locked
                      </span>
                    )}
                    {unlockedItemsCount > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        LIVE: {unlockedItemsCount}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) addRoom(e.target.value, true);
                      }}
                      className="rounded-lg border bg-white px-2.5 py-1 text-xs"
                    >
                      <option value="">+ Quick Add Room...</option>
                      {CANONICAL_ROOM_ORDER.filter((r) => !allRooms.includes(r)).map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                    <input
                      value={newRoomName}
                      onChange={(e) => setNewRoomName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addRoom(undefined, false);
                        }
                      }}
                      placeholder="Custom room name..."
                      className="rounded-lg border bg-white px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => addRoom(undefined, false)}
                      className="rounded-lg border border-gray-300 bg-white px-3 py-1 text-xs font-semibold hover:bg-gray-100"
                    >
                      + Add Room
                    </button>
                  </div>
                </div>

                {items.length === 0 && (
                  <div className="p-8 text-center text-xs text-gray-500">
                    <p className="mb-3">No BOQ line items yet. Start from a standard 2 BHK or 3 BHK estimate, or add items to any room below.</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => loadTemplate("2bhk")}
                        className="btn-primary px-4 py-2 text-xs"
                      >
                        Load 2 BHK Template
                      </button>
                      <button
                        type="button"
                        onClick={() => loadTemplate("3bhk")}
                        className="rounded-lg border border-[#fc5e6a] bg-white px-4 py-2 text-xs font-semibold text-[#fc5e6a] hover:bg-[#fee1e3]/40"
                      >
                        Load 3 BHK Template
                      </button>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1060px] border-collapse text-left text-xs">
                    <thead className="border-b bg-[#f3f3f3] text-[11px] font-bold uppercase text-gray-600">
                      <tr>
                        <th className="w-[170px] p-2.5">ITEM</th>
                        <th className="w-[190px] p-2.5">TYPE</th>
                        <th className="min-w-[220px] p-2.5">SPECIFICATION</th>
                        <th className="w-[72px] p-2.5 text-center">W (ft)</th>
                        <th className="w-[72px] p-2.5 text-center">H (ft)</th>
                        <th className="w-[95px] p-2.5 text-center">Sq.Ft / Qty</th>
                        <th className="w-[140px] p-2.5 text-right">RATE (₹)</th>
                        <th className="w-[125px] p-2.5 text-right">AMOUNT (₹)</th>
                        <th className="no-print w-[46px] p-2.5"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {allRooms.map((room, roomIdx) => {
                        const roomItems = items.filter((it) => it.room === room);
                        const roomSubtotal = round2(roomItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0));
                        const isDragTarget = dragOverRoom === room && draggedRoom !== room;
                        return (
                          <React.Fragment key={room}>
                            <tr
                              draggable={editingRoom !== room}
                              onDragStart={(e) => {
                                setDraggedRoom(room);
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData("text/plain", room);
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                if (draggedRoom && draggedRoom !== room) setDragOverRoom(room);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                const src = draggedRoom || e.dataTransfer.getData("text/plain");
                                if (src && src !== room) {
                                  const next = [...allRooms];
                                  const from = next.indexOf(src);
                                  const to = next.indexOf(room);
                                  if (from !== -1 && to !== -1) {
                                    next.splice(from, 1);
                                    next.splice(to, 0, src);
                                    reorderRooms(next);
                                  }
                                }
                                setDraggedRoom(null);
                                setDragOverRoom(null);
                              }}
                              onDragEnd={() => {
                                setDraggedRoom(null);
                                setDragOverRoom(null);
                              }}
                              className={`border-y border-[#e5e5ea] bg-[#fee1e3]/45 transition-colors ${
                                isDragTarget ? "ring-2 ring-inset ring-[#fc5e6a] bg-[#fee1e3]/80" : ""
                              }`}
                            >
                              <td colSpan={7} className="px-3 py-2 font-bold text-[#1d1b20]">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className="no-print material-icons cursor-grab !text-base text-gray-400 hover:text-gray-700"
                                    title="Drag to reorder room"
                                  >
                                    drag_indicator
                                  </span>
                                  <div className="no-print flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      disabled={roomIdx === 0}
                                      onClick={() => moveRoom(room, -1)}
                                      title="Move room up"
                                      className="rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      ↑
                                    </button>
                                    <button
                                      type="button"
                                      disabled={roomIdx === allRooms.length - 1}
                                      onClick={() => moveRoom(room, 1)}
                                      title="Move room down"
                                      className="rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      ↓
                                    </button>
                                  </div>
                                  {editingRoom === room ? (
                                    <input
                                      autoFocus
                                      value={roomDraft}
                                      onChange={(e) => setRoomDraft(e.target.value)}
                                      onBlur={() => commitRoomRename(room)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") commitRoomRename(room);
                                        if (e.key === "Escape") setEditingRoom(null);
                                      }}
                                      className="rounded border bg-white px-2 py-0.5 text-xs font-bold uppercase"
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingRoom(room);
                                        setRoomDraft(room);
                                      }}
                                      title="Click to rename room"
                                      className="flex items-center gap-1 text-left font-bold uppercase tracking-wide hover:text-[#fc5e6a]"
                                    >
                                      {room}
                                      <span className="no-print material-icons !text-xs text-gray-400">edit</span>
                                    </button>
                                  )}
                                  <span className="text-[11px] font-normal text-gray-500">({roomItems.length} items)</span>
                                  <button
                                    type="button"
                                    onClick={() => addItemToRoom(room)}
                                    className="no-print ml-2 rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#fc5e6a] shadow-sm hover:bg-[#fc5e6a] hover:text-white"
                                  >
                                    + Add Item to {room}
                                  </button>
                                </div>
                              </td>
                              <td className="px-2.5 py-2 text-right font-bold text-[#1d1b20]">
                                {formatINR(roomSubtotal)}
                              </td>
                              <td className="no-print px-2 py-2 text-center">
                                {roomItems.length === 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setRoomsOrder((prev) => prev.filter((r) => r !== room))}
                                    title="Remove empty room"
                                    className="text-gray-400 hover:text-red-600"
                                  >
                                    <span className="material-icons !text-sm">delete_outline</span>
                                  </button>
                                )}
                              </td>
                            </tr>

                            {roomItems.map((it) => {
                              const typeOptions = normalizedMasters.filter((m) => m.item_name === it.item);
                              const isFixed = it.pricing_type === "Fixed";
                              const isAtActual = it.pricing_type === "At Actual";
                              const hasDims = it.width > 0 && it.height > 0;
                              const isRateLocked = Boolean(it.rate_locked);
                              return (
                                <tr key={it._key} className="border-b border-[#f0f0f3] align-top hover:bg-[#fafafa]">
                                  {/* ITEM */}
                                  <td className="p-2">
                                    <select
                                      disabled={isRateLocked}
                                      value={it.is_custom ? "__CUSTOM__" : it.item}
                                      onChange={(e) => handleCategoryChange(it._key, e.target.value)}
                                      className="w-full rounded border bg-white px-2 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600"
                                    >
                                      {!it.is_custom && it.item && !uniqueCategories.includes(it.item) && (
                                        <option value={it.item}>{it.item}</option>
                                      )}
                                      {uniqueCategories.map((cat) => (
                                        <option key={cat} value={cat}>{cat}</option>
                                      ))}
                                      <option value="__CUSTOM__">+ Custom BOQ Item</option>
                                    </select>
                                    {it.is_custom && (
                                      <div className="mt-1 space-y-1">
                                        <input
                                          disabled={isRateLocked}
                                          value={it.item}
                                          onChange={(e) => updateItem(it._key, { item: e.target.value })}
                                          placeholder="Custom item name..."
                                          className="w-full rounded border border-amber-300 bg-amber-50/40 px-2 py-1 text-xs disabled:cursor-not-allowed disabled:bg-gray-100"
                                        />
                                        <div className="no-print flex flex-wrap items-center gap-1">
                                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                            Custom
                                          </span>
                                          {isAdmin ? (
                                            <button
                                              type="button"
                                              disabled={busyAction === `master-${it._key}`}
                                              onClick={() => handleSaveCustomToMaster(it)}
                                              className="rounded bg-[#007aff] px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#0066d6]"
                                            >
                                              {busyAction === `master-${it._key}` ? "Saving..." : "Save directly to MasterData"}
                                            </button>
                                          ) : it.requested ? (
                                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                              Requested ✓
                                            </span>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setRequestTargetKey(it._key);
                                                setRequestReason("");
                                              }}
                                              className="rounded border border-[#007aff] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#007aff] hover:bg-blue-50"
                                            >
                                              Send to Admin for MasterData
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </td>

                                  {/* TYPE */}
                                  <td className="p-2">
                                    {it.is_custom ? (
                                      <div className="space-y-1">
                                        <input
                                          disabled={isRateLocked}
                                          value={it.item_type}
                                          onChange={(e) => updateItem(it._key, { item_type: e.target.value })}
                                          placeholder="Item type / finish..."
                                          className="w-full rounded border px-2 py-1 text-xs disabled:cursor-not-allowed disabled:bg-gray-100"
                                        />
                                        <select
                                          disabled={isRateLocked}
                                          value={it.pricing_type}
                                          onChange={(e) => {
                                            const pt = e.target.value as PricingType;
                                            updateItem(it._key, {
                                              pricing_type: pt,
                                              unit: unitForPricing(pt),
                                              qty: pt === "Fixed" || pt === "At Actual" ? 1 : it.qty || 1
                                            });
                                          }}
                                          className="w-full rounded border bg-gray-50 px-1.5 py-0.5 text-[11px] disabled:cursor-not-allowed disabled:bg-gray-100"
                                        >
                                          {PRICING_TYPES.map((pt) => (
                                            <option key={pt} value={pt}>{pt}</option>
                                          ))}
                                        </select>
                                      </div>
                                    ) : (
                                      <select
                                        disabled={isRateLocked}
                                        value={it.item_type}
                                        onChange={(e) => handleTypeChange(it._key, e.target.value, it.item)}
                                        className="w-full rounded border bg-white px-2 py-1 text-xs disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600"
                                      >
                                        {it.item_type && !typeOptions.some((t) => t.item_type === it.item_type) && (
                                          <option value={it.item_type}>{it.item_type}</option>
                                        )}
                                        {typeOptions.map((m) => (
                                          <option key={m.id} value={m.item_type}>{m.item_type}</option>
                                        ))}
                                      </select>
                                    )}
                                  </td>

                                  {/* SPECIFICATION */}
                                  <td className="p-2">
                                    <textarea
                                      rows={2}
                                      value={it.specification}
                                      onChange={(e) => updateItem(it._key, { specification: e.target.value })}
                                      placeholder="Technical specification..."
                                      className="w-full rounded border px-2 py-1 text-xs leading-snug"
                                    />
                                  </td>

                                  {/* WIDTH */}
                                  <td className="p-2 text-center">
                                    {isFixed || isAtActual ? (
                                      <span className="text-gray-400">—</span>
                                    ) : (
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={it.width || ""}
                                        onChange={(e) => handleDimensionChange(it._key, "width", Number(e.target.value) || 0)}
                                        placeholder="0"
                                        className="w-full rounded border px-1.5 py-1 text-center text-xs"
                                      />
                                    )}
                                  </td>

                                  {/* HEIGHT */}
                                  <td className="p-2 text-center">
                                    {isFixed || isAtActual ? (
                                      <span className="text-gray-400">—</span>
                                    ) : (
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={it.height || ""}
                                        onChange={(e) => handleDimensionChange(it._key, "height", Number(e.target.value) || 0)}
                                        placeholder="0"
                                        className="w-full rounded border px-1.5 py-1 text-center text-xs"
                                      />
                                    )}
                                  </td>

                                  {/* QTY / BADGE */}
                                  <td className="p-2 text-center">
                                    {isFixed ? (
                                      <span className="inline-block rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                                        Fixed
                                      </span>
                                    ) : isAtActual ? (
                                      <span className="inline-block rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
                                        At Actual
                                      </span>
                                    ) : (
                                      <div>
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          value={it.qty}
                                          readOnly={hasDims}
                                          onChange={(e) => updateItem(it._key, { qty: Number(e.target.value) || 0 })}
                                          className={`w-full rounded border px-1.5 py-1 text-center text-xs font-semibold ${
                                            hasDims ? "bg-gray-100 text-gray-700" : "bg-white"
                                          }`}
                                          title={hasDims ? "Auto-computed from Width × Height" : "Enter Qty directly"}
                                        />
                                        <div className="mt-0.5 text-[10px] text-gray-400">{it.pricing_type}</div>
                                      </div>
                                    )}
                                  </td>

                                  {/* RATE */}
                                  <td className="p-2 text-right">
                                    {isAtActual ? (
                                      <span className="text-[11px] text-gray-400">At Actual</span>
                                    ) : isFixed ? (
                                      <input
                                        type="number"
                                        step="1"
                                        min="0"
                                        disabled={isRateLocked || !it.is_custom}
                                        value={it.fixed_amount}
                                        onChange={(e) => {
                                          const v = Number(e.target.value) || 0;
                                          updateItem(it._key, { fixed_amount: v, rate: v });
                                        }}
                                        className="w-full rounded border px-2 py-1 text-right text-xs font-medium disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600"
                                        title={
                                          isRateLocked
                                            ? "Fixed Lumpsum Amount (Locked)"
                                            : !it.is_custom
                                              ? "Live Master Rate (Auto) — switch Item to + Custom BOQ Item for custom pricing"
                                              : "Fixed Lumpsum Amount"
                                        }
                                      />
                                    ) : (
                                      <input
                                        type="number"
                                        step="1"
                                        min="0"
                                        disabled={isRateLocked || !it.is_custom}
                                        value={it.rate}
                                        onChange={(e) => updateItem(it._key, { rate: Number(e.target.value) || 0 })}
                                        className="w-full rounded border px-2 py-1 text-right text-xs font-medium disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600"
                                        title={
                                          isRateLocked
                                            ? "Rate Locked"
                                            : !it.is_custom
                                              ? "Live Master Rate (Auto) — switch Item to + Custom BOQ Item for custom pricing"
                                              : "Custom Rate"
                                        }
                                      />
                                    )}
                                    <div className="no-print mt-1 flex justify-end">
                                      {isRateLocked ? (
                                        <span
                                          className="inline-flex items-center rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800"
                                          title={`Rate locked${it.rate_locked_at ? ` at ${formatLockTime(it.rate_locked_at)}` : ""}${it.rate_locked_by_name ? ` by ${it.rate_locked_by_name}` : ""}`}
                                        >
                                          🔒 Locked ({formatLockTime(it.rate_locked_at) || "Saved"}
                                          {it.rate_locked_by_name ? ` · ${it.rate_locked_by_name}` : ""})
                                        </span>
                                      ) : !it.is_custom ? (
                                        <span
                                          className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                                          title="Pulled automatically from MasterData. Switch Item to + Custom BOQ Item to override."
                                        >
                                          LIVE · Live Master Rate (Auto)
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                          LIVE · Custom
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  {/* AMOUNT */}
                                  <td className="p-2 text-right font-bold text-[#1d1b20]">
                                    {isAtActual ? (
                                      <input
                                        type="number"
                                        step="1"
                                        min="0"
                                        disabled={isRateLocked}
                                        value={it.amount}
                                        onChange={(e) => updateItem(it._key, { amount: Number(e.target.value) || 0 })}
                                        className="w-full rounded border px-2 py-1 text-right text-xs font-bold disabled:cursor-not-allowed disabled:bg-gray-100"
                                      />
                                    ) : (
                                      formatINR(it.amount)
                                    )}
                                  </td>

                                  {/* DELETE */}
                                  <td className="no-print p-2 text-center">
                                    <button
                                      type="button"
                                      onClick={() => setItems((prev) => prev.filter((x) => x._key !== it._key))}
                                      className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
                                      title="Delete line"
                                    >
                                      <span className="material-icons !text-base">delete</span>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Estimate Summary Footer */}
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="card-surface p-4 text-xs lg:col-span-7">
                  <div className="no-print mb-3 flex flex-wrap gap-2 border-b pb-2">
                    <button
                      type="button"
                      onClick={() => setBottomTab("specs")}
                      className={`rounded-lg px-3 py-1.5 font-semibold ${
                        bottomTab === "specs" ? "bg-[#fc5e6a] text-white" : "bg-[#f3f3f3] text-gray-700"
                      }`}
                    >
                      MATERIAL SPECIFICATION ({materialSpecs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBottomTab("slabs")}
                      className={`rounded-lg px-3 py-1.5 font-semibold ${
                        bottomTab === "slabs" ? "bg-[#fc5e6a] text-white" : "bg-[#f3f3f3] text-gray-700"
                      }`}
                    >
                      PAYMENT SLAB ({slabPctSum}%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBottomTab("terms")}
                      className={`rounded-lg px-3 py-1.5 font-semibold ${
                        bottomTab === "terms" ? "bg-[#fc5e6a] text-white" : "bg-[#f3f3f3] text-gray-700"
                      }`}
                    >
                      Terms &amp; Note
                    </button>
                  </div>

                  <div className={bottomTab === "specs" ? "space-y-2" : "hidden space-y-2 print:block print:mb-4"}>
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-[#1d1b20]">MATERIAL SPECIFICATION</h4>
                        <button
                          type="button"
                          onClick={() => setMaterialSpecs((prev) => [...prev, ""])}
                          className="no-print rounded border border-[#fc5e6a] px-2.5 py-1 text-[11px] font-semibold text-[#fc5e6a] hover:bg-[#fee1e3]/40"
                        >
                          + Add Spec
                        </button>
                      </div>
                      {materialSpecs.map((spec, idx) => (
                        <div key={idx} className="flex items-start gap-2">
                          <span className="mt-2 w-5 text-center font-bold text-gray-400">{idx + 1}.</span>
                          <input
                            value={spec}
                            onChange={(e) =>
                              setMaterialSpecs((prev) => prev.map((s, i) => (i === idx ? e.target.value : s)))
                            }
                            className="flex-1 rounded-lg border px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setMaterialSpecs((prev) => prev.filter((_, i) => i !== idx))}
                            className="no-print mt-1 rounded p-1 text-gray-400 hover:text-red-600"
                          >
                            <span className="material-icons !text-sm">close</span>
                          </button>
                        </div>
                      ))}
                  </div>

                  <div className={bottomTab === "slabs" ? "space-y-2" : "hidden space-y-2 print:block print:mb-4"}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-bold text-[#1d1b20]">PAYMENT SLAB SCHEDULE</h4>
                        {Math.abs(slabPctSum - 100) > 0.01 && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            ⚠️ Slab sum is {slabPctSum}% (must equal 100%)
                          </span>
                        )}
                      </div>
                      <table className="w-full text-left text-xs">
                        <thead className="border-b bg-[#f8f8fa]">
                          <tr>
                            <th className="p-2">Milestone</th>
                            <th className="w-20 p-2 text-center">%</th>
                            <th className="p-2">Stage Description</th>
                            <th className="w-32 p-2 text-right">Amount (₹)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {computedSlabs.map((slab, idx) => (
                            <tr key={idx} className="border-b">
                              <td className="p-1.5">
                                <input
                                  value={slab.label}
                                  onChange={(e) =>
                                    setPaymentSlabs((prev) =>
                                      prev.map((s, i) => (i === idx ? { ...s, label: e.target.value } : s))
                                    )
                                  }
                                  className="w-full rounded border px-2 py-1 font-semibold"
                                />
                              </td>
                              <td className="p-1.5">
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  max="100"
                                  value={slab.pct}
                                  onChange={(e) =>
                                    setPaymentSlabs((prev) =>
                                      prev.map((s, i) => (i === idx ? { ...s, pct: Number(e.target.value) || 0 } : s))
                                    )
                                  }
                                  className="w-full rounded border px-1.5 py-1 text-center font-semibold"
                                />
                              </td>
                              <td className="p-1.5">
                                <input
                                  value={slab.description}
                                  onChange={(e) =>
                                    setPaymentSlabs((prev) =>
                                      prev.map((s, i) => (i === idx ? { ...s, description: e.target.value } : s))
                                    )
                                  }
                                  className="w-full rounded border px-2 py-1"
                                />
                              </td>
                              <td className="p-1.5 text-right font-bold text-[#1d1b20]">
                                {formatINR(slab.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                  </div>

                  <div className={bottomTab === "terms" ? "space-y-2" : "hidden space-y-2 print:block"}>
                      <h4 className="font-bold text-[#1d1b20]">Terms &amp; Note</h4>
                      <textarea
                        rows={7}
                        value={termsText}
                        onChange={(e) => setTermsText(e.target.value)}
                        className="w-full rounded-lg border p-2.5 text-xs leading-relaxed"
                      />
                  </div>
                </div>

                {/* Financial Formula Card */}
                <div className="card-surface p-4 text-xs lg:col-span-5">
                  <h4 className="mb-3 border-b pb-2 text-sm font-bold text-[#1d1b20]">Estimate Summary</h4>
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-gray-600">Gross Total</span>
                      <span className="text-sm font-bold">{formatINR(totals.grossTotal)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-gray-600">Designing Fees (%)</span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={designingFeePct}
                          onChange={(e) => setDesigningFeePct(Number(e.target.value) || 0)}
                          className="w-16 rounded border px-2 py-1 text-center font-semibold"
                        />
                      </div>
                      <span className="font-semibold">{formatINR(totals.designingFeeAmount)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-gray-600">Other Charges (%)</span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={otherChargesPct}
                          onChange={(e) => setOtherChargesPct(Number(e.target.value) || 0)}
                          className="w-16 rounded border px-2 py-1 text-center font-semibold"
                        />
                      </div>
                      <span className="font-semibold">{formatINR(totals.otherChargesAmount)}</span>
                    </div>

                    <div className="flex items-center justify-between border-t pt-2">
                      <span className="font-semibold text-gray-800">Final Amount</span>
                      <span className="text-sm font-bold">{formatINR(totals.finalAmount)}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-gray-600">Discount</span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={discountPct}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0);
                            setDiscountPct(v);
                            if (v > 0) setDiscountFlat(0);
                          }}
                          className="w-14 rounded border px-1.5 py-1 text-center"
                          title="Discount %"
                        />
                        <span className="text-gray-400">%</span>
                        {discountPct === 0 && (
                          <>
                            <span className="text-gray-400">or Flat ₹</span>
                            <input
                              type="number"
                              step="100"
                              min="0"
                              value={discountFlat}
                              onChange={(e) => setDiscountFlat(Math.max(0, Number(e.target.value) || 0))}
                              className="w-20 rounded border px-1.5 py-1 text-right"
                              title="Flat ₹ discount (when Discount % is 0)"
                            />
                          </>
                        )}
                      </div>
                      <span className="font-semibold text-emerald-700">
                        - {formatINR(totals.discountAmount)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#f8f8fa] px-2.5 py-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-gray-700">GST</span>
                        <button
                          type="button"
                          onClick={() => setTaxPct(taxPct === 18 ? 0 : 18)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            taxPct === 18
                              ? "bg-[#fc5e6a] text-white"
                              : "border border-gray-300 bg-white text-gray-700"
                          }`}
                        >
                          {taxPct === 18 ? "18% Included" : "0% (GST Extra as applicable 18%)"}
                        </button>
                      </div>
                      <span className="font-semibold">{formatINR(totals.taxAmount)}</span>
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-[#fee1e3]/70 px-3 py-3 text-base font-extrabold text-[#1d1b20]">
                      <span>Finalised Amount</span>
                      <span className="text-[#fc5e6a]">{formatINR(totals.finalisedAmount)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Quote PDF Preview Modal */}
      <Modal
        open={showPdfPreview}
        title={`Quote.pdf Preview · ${refNo} v${version}`}
        onClose={() => setShowPdfPreview(false)}
        widthClass="max-w-5xl"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-[#f8f8fa] px-3 py-2 text-xs">
            <span className="text-gray-600">
              Live A4 print preview reflecting your current unsaved/saved items and room order.
            </span>
            <button
              type="button"
              onClick={() => openQuotePdfWindow(printableQuoteSnapshot)}
              className="btn-primary flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
            >
              <span className="material-icons !text-sm">print</span>
              Print / Save as PDF
            </button>
          </div>
          <div className="max-h-[72vh] overflow-y-auto rounded-lg border bg-gray-100 p-4">
            <div className="mx-auto max-w-[820px] bg-white shadow">
              <QuotePrintDocument quote={printableQuoteSnapshot} />
            </div>
          </div>
        </div>
      </Modal>

      {/* Request Admin to Add MasterData Modal */}
      <Modal
        open={!!requestTargetKey && !!requestItemObj}
        title="Send Custom BOQ Item to Admin for MasterData"
        onClose={() => setRequestTargetKey(null)}
      >
        {requestItemObj && (
          <form onSubmit={submitMasterRequest} className="space-y-3 text-xs">
            <div className="rounded-lg bg-[#f8f8fa] p-3 space-y-1">
              <div><strong>Item:</strong> {requestItemObj.item || "—"}</div>
              <div><strong>Type:</strong> {requestItemObj.item_type || "—"}</div>
              <div><strong>Pricing:</strong> {requestItemObj.pricing_type} · <strong>Rate:</strong> {formatINR(requestItemObj.pricing_type === "Fixed" ? requestItemObj.fixed_amount : requestItemObj.rate)}</div>
              {requestItemObj.specification && <div><strong>Spec:</strong> {requestItemObj.specification}</div>}
            </div>
            <div>
              <label className="font-semibold">Reason / Project Justification</label>
              <textarea
                rows={3}
                value={requestReason}
                onChange={(e) => setRequestReason(e.target.value)}
                placeholder="Why should this item be added to MasterData?"
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRequestTargetKey(null)} className="px-4 py-2">
                Cancel
              </button>
              <button type="submit" disabled={busyAction === "request"} className="btn-primary px-5 py-2">
                {busyAction === "request" ? "Sending..." : "Submit Request"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
