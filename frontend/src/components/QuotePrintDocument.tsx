import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

export type PricingType = "Rate" | "RFt" | "Running feet" | "Fixed" | "At Actual";

export interface QuotePrintLineItem {
  room?: string;
  item?: string;
  item_name?: string;
  itemName?: string;
  item_type?: string;
  itemType?: string;
  specification?: string;
  pricing_type?: string;
  pricingType?: string;
  width?: number | string;
  height?: number | string;
  qty?: number | string;
  total_sqft?: number | string;
  totalSqFt?: number | string;
  rate?: number | string;
  fixed_amount?: number | string;
  fixedAmount?: number | string;
  amount?: number | string;
  unit?: string;
}

export interface QuotePrintClientDetails {
  name?: string;
  address?: string;
  phone?: string;
  propertyType?: string;
  property_type?: string;
  estimateDate?: string;
  estimate_date?: string;
  estimateBy?: string;
  estimate_by?: string;
}

export interface QuotePrintCompanyDetails {
  companyName?: string;
  name?: string;
  address?: string;
  contact?: string;
  email?: string;
  website?: string;
  gstin?: string;
}

export interface QuotePrintPaymentSlab {
  label?: string;
  pct?: number | string;
  description?: string;
  amount?: number | string;
}

export interface QuotePrintData {
  id?: number;
  referenceNumber?: string;
  reference_number?: string;
  name?: string;
  quotationType?: string;
  quotation_type?: string;
  sourceName?: string;
  source_name?: string;
  authorName?: string;
  author_name?: string;
  createdAt?: string;
  created_at?: string;
  roomOrder?: string[] | string;
  room_order?: string[] | string;
  roomsOrder?: string[] | string;
  rooms_order?: string[] | string;
  items?: QuotePrintLineItem[] | string;
  items_json?: QuotePrintLineItem[] | string;
  clientDetails?: QuotePrintClientDetails | string;
  client_details?: QuotePrintClientDetails | string;
  client_details_json?: QuotePrintClientDetails | string;
  companyDetails?: QuotePrintCompanyDetails | string;
  company_details?: QuotePrintCompanyDetails | string;
  subtotal?: number | string;
  grossTotal?: number | string;
  gross_total?: number | string;
  designingFeePct?: number | string;
  designing_fee_pct?: number | string;
  designingFeeAmount?: number | string;
  designing_fee_amount?: number | string;
  otherChargesPct?: number | string;
  other_charges_pct?: number | string;
  otherChargesAmount?: number | string;
  other_charges_amount?: number | string;
  finalBeforeDiscount?: number | string;
  final_before_discount?: number | string;
  finalAmount?: number | string;
  final_amount?: number | string;
  discountPct?: number | string;
  discount_pct?: number | string;
  discountFlat?: number | string;
  discount_flat?: number | string;
  discountAmount?: number | string;
  discount_amount?: number | string;
  taxPct?: number | string;
  tax_pct?: number | string;
  taxAmount?: number | string;
  tax_amount?: number | string;
  totalAmount?: number | string;
  total_amount?: number | string;
  finalisedAmount?: number | string;
  finalised_amount?: number | string;
  materialSpecs?: Array<string | { title?: string; detail?: string }> | string;
  material_specs?: Array<string | { title?: string; detail?: string }> | string;
  material_specs_json?: Array<string | { title?: string; detail?: string }> | string;
  paymentSlabs?: QuotePrintPaymentSlab[] | string;
  payment_slabs?: QuotePrintPaymentSlab[] | string;
  payment_slabs_json?: QuotePrintPaymentSlab[] | string;
  termsText?: string;
  terms_text?: string;
  notes?: string;
  noteLines?: string[] | string;
  note_lines?: string[] | string;
  [key: string]: unknown;
}

export type QuotePrintDocumentData = QuotePrintData;

const DEFAULT_COMPANY: Required<QuotePrintCompanyDetails> = {
  companyName: "Make My Interiors",
  name: "Make My Interiors",
  address:
    "Office No. 201, 2nd Floor, Reelicon Capital, Above Chandukaka Saraf, Pune-Satara Road, Walvekar Nagar, 411 009",
  contact: "9881951312 / 9834375579 / 8888859349",
  email: "info@makemyinteriors.in",
  website: "makemyinteriors.in",
  gstin: "27AANCM6061F1ZA"
};

const DEFAULT_MATERIAL_SPECS: string[] = [
  "Alternate Gurjan face plywood for all woodwork.",
  "1mm internal off white laminate and 1mm color laminate for external finishes, as per the selections.",
  "Hardware fittings - ONYX soft-close hinges and ONYX non-soft-close channels, Onyx soft-close sliding tracks.",
  "Onyx Tandem drawer for kitchen.",
  "Electrical work is carried out using Polycab wires, ensuring safety and reliability.",
  "Painting work - Asian Paints, with the category of paint selected based on the client's preference."
];

const DEFAULT_PAYMENT_SLABS: QuotePrintPaymentSlab[] = [
  {
    label: "Advance",
    pct: 5,
    description:
      "After receiving this slab, we will take the final detailed measurements and share the 2d layout and 3d designs (This cost will be non refundable)."
  },
  {
    label: "1st Slab",
    pct: 30,
    description:
      "After Receiving This Slab, POP, Electric Work Related To POP & Carpentry Material (Ply Internal Laminate, Fevicol & Basic Hardware) Will Delivered On Site & Pasting Will Done."
  },
  {
    label: "2nd Slab",
    pct: 25,
    description:
      "After Receiving This Slab, Major Carpentry Structural Work Will Start & Finish (Including Kitchen Boxes & Bathroom Boxes) & Hardware Order Placed & Delivered (Hinges, Channels, wardrobe track, bed fitting etc)."
  },
  {
    label: "3rd Slab",
    pct: 20,
    description:
      "After Receiving This Slab, External Laminate, Kitchen Shutter Order, Mandir Jali, Safety Door Jali etc material Will Delivered On Site. Electric Ceiling Light Fitting Will Done."
  },
  {
    label: "4th Slab",
    pct: 15,
    description:
      "After Receiving This Slab, All Carpentry Finishing Work Will Done, Cushion, Sofa, Wallpaper Order Placed & Painting Work Finished. All Electric Work Will Finish."
  },
  {
    label: "5th Slab",
    pct: 5,
    description:
      "After Receiving This Slab, Checklist Point Will Be Clear & Sofa & Cushion Will Delivered On Site. Deep Cleaning Will Done."
  }
];

const DEFAULT_TERMS_TEXT = `1. Above Quotation includes Material & Labour Charges.
2. 18% GST will be charged additionally, as per applicable company policy and payment mode.
3. The project includes 5 years of free maintenance from the date of completion.
4. Any additional work beyond the agreed scope will only be undertaken upon prior written approval and will be charged separately.
5. The estimate is based on initial discussions and site visits and remains valid for 30 days. (Final estimates will depend on approved design.)
6. The final bill amount may vary depending on actual site measurements and completed work.
7. Work progress will depend on timely cash flow as per the agreed payment schedule.
8. The cost of decorative items such as lights, curtains, mattresses, and artifacts will be billed at actuals based on client selection.
9. All layouts, drawings, and designs remain the intellectual property of Make My Interiors and may not be shared, reproduced, or used without prior written consent.`;

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function parseJson<T>(val: unknown, fallback: T): T {
  if (val == null) return fallback;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return fallback;
    try {
      const parsed = JSON.parse(trimmed);
      return (parsed ?? fallback) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function pickDefinedNum(...values: unknown[]): number | undefined {
  for (const v of values) {
    if (v !== undefined && v !== null && v !== "") {
      const num = Number(v);
      if (Number.isFinite(num)) return num;
    }
  }
  return undefined;
}

function normalizePricingType(raw: unknown, unit?: unknown): PricingType {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "rft") return "RFt";
  if (s === "running feet" || s === "r.ft" || s === "running_feet") return "Running feet";
  if (s === "fixed" || s === "lumpsum" || s === "lump sum") return "Fixed";
  if (s === "at actual" || s === "at_actual" || s === "actual") return "At Actual";
  if (!s && String(unit || "").trim().toLowerCase() === "r.ft") return "RFt";
  return "Rate";
}

function formatDateDDMMYYYY(raw: unknown): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (isoMatch) {
    return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  }
  const slashMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (slashMatch) {
    return `${slashMatch[1]}-${slashMatch[2]}-${slashMatch[3]}`;
  }
  return s;
}

function formatIndianNumber(val: number): string {
  const n = round2(Number(val) || 0);
  if (Math.abs(n) < 0.005) return "0";
  if (Math.abs(n - Math.round(n)) < 0.005) {
    return Math.round(n).toLocaleString("en-IN");
  }
  return n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDimension(val: number): string {
  const n = round2(val);
  if (n <= 0) return "";
  if (Math.abs(n - Math.round(n)) < 0.005) return String(Math.round(n));
  return n.toFixed(2);
}

function formatQty(val: number): string {
  const n = round2(val);
  if (n <= 0) return "";
  if (Math.abs(n - Math.round(n)) < 0.005) return Math.round(n).toLocaleString("en-IN");
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function formatPct(val: number): string {
  const n = round2(val);
  if (Math.abs(n - Math.round(n)) < 0.005) return String(Math.round(n));
  return String(n);
}

interface NormalizedLineItem {
  room: string;
  item: string;
  itemType: string;
  specification: string;
  pricingType: PricingType;
  width: number;
  height: number;
  qty: number;
  rate: number;
  amount: number;
}

interface NormalizedQuoteData {
  referenceNumber: string;
  company: Required<QuotePrintCompanyDetails>;
  client: {
    name: string;
    address: string;
    phone: string;
    propertyType: string;
    estimateDate: string;
    estimateBy: string;
  };
  roomGroups: Array<{ room: string; items: NormalizedLineItem[] }>;
  totals: {
    grossTotal: number;
    designingFeePct: number;
    designingFeeAmount: number;
    otherChargesPct: number;
    otherChargesAmount: number;
    finalAmount: number;
    discountPct: number;
    discountAmount: number;
    isFlatDiscount: boolean;
    taxPct: number;
    taxAmount: number;
    finalisedAmount: number;
  };
  materialSpecs: string[];
  paymentSlabs: Array<{ label: string; description: string; pct: number; amount: number }>;
  slabPctSum: number;
  noteLines: string[];
  termsLines: string[];
}

function normalizeQuotePrintData(quote: QuotePrintData): NormalizedQuoteData {
  const rawCompany = parseJson<QuotePrintCompanyDetails>(
    quote.companyDetails ?? quote.company_details,
    {}
  );
  const company: Required<QuotePrintCompanyDetails> = {
    companyName: String(rawCompany.companyName || rawCompany.name || DEFAULT_COMPANY.companyName),
    name: String(rawCompany.name || rawCompany.companyName || DEFAULT_COMPANY.name),
    address: String(rawCompany.address || DEFAULT_COMPANY.address),
    contact: String(rawCompany.contact || DEFAULT_COMPANY.contact),
    email: String(rawCompany.email || DEFAULT_COMPANY.email),
    website: String(rawCompany.website || DEFAULT_COMPANY.website),
    gstin: String(rawCompany.gstin || DEFAULT_COMPANY.gstin)
  };

  const rawClient = parseJson<QuotePrintClientDetails>(
    quote.clientDetails ?? quote.client_details ?? quote.client_details_json,
    {}
  );
  const client = {
    name: String(rawClient.name || quote.sourceName || quote.source_name || ""),
    address: String(rawClient.address || ""),
    phone: String(rawClient.phone || ""),
    propertyType: String(
      rawClient.propertyType || rawClient.property_type || quote.quotationType || quote.quotation_type || ""
    ),
    estimateDate: formatDateDDMMYYYY(
      rawClient.estimateDate || rawClient.estimate_date || quote.createdAt || quote.created_at || ""
    ),
    estimateBy: String(
      rawClient.estimateBy || rawClient.estimate_by || quote.authorName || quote.author_name || ""
    )
  };

  const rawItems = parseJson<QuotePrintLineItem[]>(quote.items ?? quote.items_json, []);
  const normItems: NormalizedLineItem[] = (Array.isArray(rawItems) ? rawItems : []).map((raw) => {
    const pt = normalizePricingType(raw.pricing_type ?? raw.pricingType, raw.unit);
    const width = Number(raw.width ?? 0) || 0;
    const height = Number(raw.height ?? 0) || 0;
    const rawQty = Number(raw.qty ?? raw.total_sqft ?? raw.totalSqFt ?? 0) || 0;
    const qty =
      pt === "Fixed" || pt === "At Actual"
        ? 0
        : width > 0 && height > 0 && rawQty <= 0
          ? round2(width * height)
          : rawQty;
    const rate = Number(raw.rate ?? 0) || 0;
    const fixedAmt = Number(raw.fixed_amount ?? raw.fixedAmount ?? 0) || 0;
    const rawAmount = Number(raw.amount ?? 0) || 0;
    let amount = rawAmount;
    if (amount === 0) {
      if (pt === "Fixed") amount = round2(fixedAmt || rate);
      else if (pt !== "At Actual") amount = round2(qty * rate);
    }
    const specRaw = String(raw.specification ?? "").trim();
    return {
      room: String(raw.room || "OTHER ITEMS").trim().toUpperCase() || "OTHER ITEMS",
      item: String(raw.item ?? raw.item_name ?? raw.itemName ?? "").trim().toUpperCase(),
      itemType: String(raw.item_type ?? raw.itemType ?? "").trim().toUpperCase(),
      specification: pt === "At Actual" && !specRaw ? "At Actual" : specRaw,
      pricingType: pt,
      width: pt === "Fixed" || pt === "At Actual" ? 0 : width,
      height: pt === "Fixed" || pt === "At Actual" ? 0 : height,
      qty,
      rate: pt === "Fixed" || pt === "At Actual" ? 0 : rate,
      amount: round2(amount)
    };
  });

  const byRoom = new Map<string, NormalizedLineItem[]>();
  for (const it of normItems) {
    const list = byRoom.get(it.room);
    if (list) list.push(it);
    else byRoom.set(it.room, [it]);
  }

  const rawRoomOrder = parseJson<string[]>(
    quote.roomOrder ?? quote.room_order ?? quote.roomsOrder ?? quote.rooms_order,
    []
  );
  const orderedRoomKeys: string[] = [];
  const seen = new Set<string>();
  if (Array.isArray(rawRoomOrder)) {
    for (const rm of rawRoomOrder) {
      const key = String(rm || "").trim().toUpperCase();
      if (key && byRoom.has(key) && !seen.has(key)) {
        seen.add(key);
        orderedRoomKeys.push(key);
      }
    }
  }
  for (const key of byRoom.keys()) {
    if (!seen.has(key)) {
      seen.add(key);
      orderedRoomKeys.push(key);
    }
  }

  const roomGroups = orderedRoomKeys.map((room) => ({
    room,
    items: byRoom.get(room) || []
  }));

  const itemsSum = round2(normItems.reduce((acc, it) => acc + it.amount, 0));
  const grossTotal = round2(
    pickDefinedNum(quote.subtotal, quote.grossTotal, quote.gross_total) ?? itemsSum
  );
  const designingFeePct =
    pickDefinedNum(quote.designingFeePct, quote.designing_fee_pct) ?? 0;
  const designingFeeAmount = round2(
    pickDefinedNum(quote.designingFeeAmount, quote.designing_fee_amount) ??
      (grossTotal * designingFeePct) / 100
  );
  const otherChargesPct =
    pickDefinedNum(quote.otherChargesPct, quote.other_charges_pct) ?? 0;
  const otherChargesAmount = round2(
    pickDefinedNum(quote.otherChargesAmount, quote.other_charges_amount) ??
      (grossTotal * otherChargesPct) / 100
  );
  const finalAmount = round2(
    pickDefinedNum(
      quote.finalAmount,
      quote.final_amount,
      quote.finalBeforeDiscount,
      quote.final_before_discount
    ) ?? grossTotal + designingFeeAmount + otherChargesAmount
  );
  const discountPct = pickDefinedNum(quote.discountPct, quote.discount_pct) ?? 0;
  const flatDisc = pickDefinedNum(quote.discountFlat, quote.discount_flat) ?? 0;
  const discountAmount = round2(
    pickDefinedNum(quote.discountAmount, quote.discount_amount) ??
      (discountPct > 0 ? (finalAmount * discountPct) / 100 : Math.max(0, flatDisc))
  );
  const isFlatDiscount = discountPct <= 0 && discountAmount > 0;
  const netAfterDiscount = Math.max(0, round2(finalAmount - discountAmount));
  const taxPct = pickDefinedNum(quote.taxPct, quote.tax_pct) ?? 0;
  const taxAmount = round2(
    pickDefinedNum(quote.taxAmount, quote.tax_amount) ?? (netAfterDiscount * taxPct) / 100
  );
  const finalisedAmount = round2(
    pickDefinedNum(
      quote.finalisedAmount,
      quote.finalised_amount,
      quote.totalAmount,
      quote.total_amount
    ) ?? netAfterDiscount + taxAmount
  );

  const rawSpecsProp = quote.materialSpecs ?? quote.material_specs ?? quote.material_specs_json;
  const parsedSpecs = parseJson<Array<string | { title?: string; detail?: string }>>(
    rawSpecsProp,
    []
  );
  const materialSpecs =
    rawSpecsProp === undefined
      ? DEFAULT_MATERIAL_SPECS
      : (Array.isArray(parsedSpecs) ? parsedSpecs : [])
          .map((s) => (typeof s === "string" ? s.trim() : `${s.title || ""}: ${s.detail || ""}`.trim()))
          .filter(Boolean);

  const rawSlabsProp = quote.paymentSlabs ?? quote.payment_slabs ?? quote.payment_slabs_json;
  const parsedSlabs = parseJson<QuotePrintPaymentSlab[]>(rawSlabsProp, []);
  const slabSource =
    rawSlabsProp === undefined || (Array.isArray(parsedSlabs) && parsedSlabs.length === 0)
      ? DEFAULT_PAYMENT_SLABS
      : Array.isArray(parsedSlabs)
        ? parsedSlabs
        : [];
  const paymentSlabs = slabSource.map((s) => {
    const pct = Number(s.pct || 0) || 0;
    const explicitAmt = pickDefinedNum(s.amount);
    const amount = round2(
      explicitAmt !== undefined && explicitAmt > 0
        ? explicitAmt
        : (finalisedAmount * pct) / 100
    );
    return {
      label: String(s.label || "").trim(),
      description: String(s.description || "").trim(),
      pct,
      amount
    };
  });
  const slabPctSum = round2(paymentSlabs.reduce((sum, s) => sum + s.pct, 0));

  const rawTerms = String(quote.termsText ?? quote.terms_text ?? "").trim();
  const rawNotes = String(quote.notes ?? "").trim();
  const rawNoteLines = parseJson<string[]>(quote.noteLines ?? quote.note_lines, []);
  const noteLines =
    Array.isArray(rawNoteLines) && rawNoteLines.length > 0
      ? rawNoteLines.map((l) => String(l).trim()).filter(Boolean)
      : rawNotes && rawNotes !== rawTerms
        ? rawNotes
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
        : [];

  const effectiveTerms = rawTerms || rawNotes || DEFAULT_TERMS_TEXT;
  const termsLines = effectiveTerms
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return {
    referenceNumber: String(quote.referenceNumber ?? quote.reference_number ?? ""),
    company,
    client,
    roomGroups,
    totals: {
      grossTotal,
      designingFeePct,
      designingFeeAmount,
      otherChargesPct,
      otherChargesAmount,
      finalAmount,
      discountPct,
      discountAmount,
      isFlatDiscount,
      taxPct,
      taxAmount,
      finalisedAmount
    },
    materialSpecs,
    paymentSlabs,
    slabPctSum,
    noteLines,
    termsLines
  };
}

const QUOTE_PRINT_CSS = `
@page {
  size: A4 portrait;
  margin: 9mm;
}
.mmi-quote-doc {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  background: #ffffff;
  color: #000000;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 9pt;
  line-height: 1.3;
  box-sizing: border-box;
}
.mmi-quote-doc, .mmi-quote-doc * {
  box-sizing: border-box;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}
.mmi-quote-doc table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  border: 1.5px solid #000000;
}
.mmi-quote-doc th,
.mmi-quote-doc td {
  border: 1px solid #000000;
  padding: 4px 6px;
  vertical-align: middle;
  word-wrap: break-word;
  overflow-wrap: break-word;
}
.mmi-rose {
  background-color: #e6c8c8;
  color: #000000;
  font-weight: 700;
}
.mmi-sage {
  background-color: #d7dac2;
  color: #000000;
  font-weight: 700;
}
.mmi-mauve {
  background-color: #cfc0cc;
}
.mmi-header-box {
  border: 1.5px solid #000000;
  border-bottom: none;
  background: #ffffff;
}
.mmi-brand-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 10px 14px 8px;
}
.mmi-brand-title {
  font-size: 22pt;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.1;
  color: #111111;
  margin: 0;
}
.mmi-brand-sub {
  font-size: 9.5pt;
  font-style: italic;
  color: #222222;
  text-align: center;
  margin-top: 2px;
  letter-spacing: 0.02em;
}
.mmi-address-bar {
  border-top: 1px solid #000000;
  padding: 4px 10px;
  text-align: center;
  font-size: 8.5pt;
  font-weight: 500;
}
.mmi-client-table {
  border-bottom: none !important;
}
.mmi-client-table tr:last-child td {
  border-bottom: none;
}
.mmi-client-table td,
.mmi-client-table th {
  font-size: 8.5pt;
  padding: 3.5px 6px;
}
.mmi-boq-table thead {
  display: table-header-group;
}
.mmi-boq-table th {
  font-size: 8.5pt;
  text-align: center;
  padding: 5px 4px;
}
.mmi-room-row {
  break-after: avoid;
  page-break-after: avoid;
}
.mmi-room-row td {
  background-color: #e6c8c8;
  color: #000000;
  font-weight: 700;
  text-align: center;
  text-transform: uppercase;
  font-size: 9pt;
  padding: 4.5px 6px;
}
.mmi-item-row {
  break-inside: avoid;
  page-break-inside: avoid;
}
.mmi-item-row td {
  background-color: #ffffff;
  font-size: 8.2pt;
  padding: 4px 5px;
}
.mmi-num {
  font-variant-numeric: tabular-nums;
}
.mmi-totals-row {
  break-inside: avoid;
  page-break-inside: avoid;
}
.mmi-totals-row td {
  font-size: 8.5pt;
  padding: 4px 6px;
}
.mmi-spacer {
  height: 10px;
}
.mmi-avoid-break {
  break-inside: avoid;
  page-break-inside: avoid;
}
.mmi-spec-table td,
.mmi-spec-table th {
  text-align: center;
  font-size: 8.5pt;
  padding: 4.5px 8px;
}
.mmi-slab-table th,
.mmi-slab-table td {
  font-size: 8.3pt;
  padding: 4px 6px;
}
.mmi-note-box {
  border: 1.5px solid #000000;
  background: #ffffff;
}
.mmi-note-header {
  background-color: #e6c8c8;
  color: #000000;
  font-weight: 700;
  text-align: center;
  font-size: 9pt;
  padding: 4px 8px;
  border-bottom: 1px solid #000000;
}
.mmi-note-body {
  padding: 8px 12px 10px;
  font-size: 8.3pt;
  line-height: 1.42;
}
.mmi-note-body p {
  margin: 0 0 3px;
}
.mmi-terms-heading {
  font-weight: 700;
  margin: 6px 0 4px;
  font-size: 8.5pt;
}
.mmi-sign-regards {
  text-align: right;
  font-weight: 700;
  margin-top: 12px;
}
.mmi-sign-company {
  text-align: left;
  font-weight: 700;
  margin-top: 14px;
}
@media print {
  body {
    margin: 0;
    background: #ffffff;
  }
  .mmi-quote-doc {
    max-width: none;
    width: 100%;
  }
}
`;

function MakeMyInteriorsLogo() {
  return (
    <svg
      width="58"
      height="54"
      viewBox="0 0 64 60"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* U frame */}
      <path
        d="M8 10V36C8 47.0457 16.9543 56 28 56H36C47.0457 56 56 47.0457 56 36V10H49V36C49 43.1797 43.1797 49 36 49H28C20.8203 49 15 43.1797 15 36V10H8Z"
        fill="#262626"
      />
      {/* Dark charcoal walls */}
      <rect x="19" y="24" width="26" height="22" fill="#262626" />
      {/* Red roof */}
      <path d="M13 26L32 9L51 26H46L32 13.5L18 26H13Z" fill="#b91c1c" />
      <polygon points="17,26 32,12 47,26" fill="#b91c1c" />
      {/* 4-pane window */}
      <rect x="26.5" y="29" width="11" height="11" fill="#ffffff" />
      <line x1="32" y1="29" x2="32" y2="40" stroke="#262626" strokeWidth="1.5" />
      <line x1="26.5" y1="34.5" x2="37.5" y2="34.5" stroke="#262626" strokeWidth="1.5" />
    </svg>
  );
}

export function QuotePrintDocument({ quote }: { quote: QuotePrintData }) {
  const data = normalizeQuotePrintData(quote);
  const { company, client, roomGroups, totals, materialSpecs, paymentSlabs, slabPctSum, noteLines, termsLines } = data;

  const discountBadge = totals.discountPct > 0
    ? `${formatPct(totals.discountPct)}%`
    : totals.isFlatDiscount
      ? "Flat"
      : "0%";

  const totalRows: Array<{ label: string; pct: string; value: number; bold: boolean }> = [
    { label: "Gross Total", pct: "", value: totals.grossTotal, bold: false },
    { label: "Designing Fees", pct: `${formatPct(totals.designingFeePct)}%`, value: totals.designingFeeAmount, bold: false },
    { label: "Other Charges", pct: `${formatPct(totals.otherChargesPct)}%`, value: totals.otherChargesAmount, bold: false },
    { label: "Final Amount", pct: "", value: totals.finalAmount, bold: false },
    { label: "Discount", pct: discountBadge, value: totals.discountAmount, bold: false }
  ];
  if (totals.taxPct > 0) {
    totalRows.push({ label: "GST", pct: `${formatPct(totals.taxPct)}%`, value: totals.taxAmount, bold: false });
  }
  totalRows.push({ label: "Finalised Amount", pct: "", value: totals.finalisedAmount, bold: true });

  return (
    <div className="mmi-quote-doc">
      <style>{QUOTE_PRINT_CSS}</style>

      {/* Header Banner + Address Row */}
      <div className="mmi-header-box">
        <div className="mmi-brand-wrap">
          <MakeMyInteriorsLogo />
          <div>
            <h1 className="mmi-brand-title">{company.companyName}</h1>
            <div className="mmi-brand-sub">— the joy of best living —</div>
          </div>
        </div>
        <div className="mmi-address-bar">{company.address}</div>
      </div>

      {/* Client's Details | Company Details Split Table */}
      <table className="mmi-client-table">
        <colgroup>
          <col style={{ width: "15%" }} />
          <col style={{ width: "35%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "36%" }} />
        </colgroup>
        <tbody>
          <tr>
            <th colSpan={2} className="mmi-rose" style={{ textAlign: "center" }}>
              Client&apos;s Details
            </th>
            <th colSpan={2} className="mmi-rose" style={{ textAlign: "center" }}>
              Company Details
            </th>
          </tr>
          <tr>
            <td className="mmi-sage">Name:</td>
            <td>{client.name}</td>
            <td className="mmi-sage">Contact No. :</td>
            <td>{company.contact}</td>
          </tr>
          <tr>
            <td className="mmi-sage">Project Address:</td>
            <td>{client.address}</td>
            <td className="mmi-sage">Email:</td>
            <td>{company.email}</td>
          </tr>
          <tr>
            <td className="mmi-sage">Phone No.:</td>
            <td>{client.phone}</td>
            <td className="mmi-sage">Website:</td>
            <td>{company.website}</td>
          </tr>
          <tr>
            <td className="mmi-sage">Property:</td>
            <td>{client.propertyType}</td>
            <td className="mmi-sage">GSTIN:</td>
            <td>{company.gstin}</td>
          </tr>
          <tr>
            <td className="mmi-sage">Date:</td>
            <td>{client.estimateDate}</td>
            <td className="mmi-sage">Estimate By :</td>
            <td>{client.estimateBy}</td>
          </tr>
        </tbody>
      </table>

      {/* 8-Column BOQ Table + Totals Footer */}
      <table className="mmi-boq-table">
        <colgroup>
          <col style={{ width: "13%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "31%" }} />
          <col style={{ width: "7.5%" }} />
          <col style={{ width: "7.5%" }} />
          <col style={{ width: "8%" }} />
          <col style={{ width: "8%" }} />
          <col style={{ width: "11%" }} />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2} className="mmi-rose">ITEM</th>
            <th rowSpan={2} className="mmi-rose">TYPE</th>
            <th rowSpan={2} className="mmi-rose">SPECIFICATION</th>
            <th colSpan={3} className="mmi-rose">SIZE</th>
            <th rowSpan={2} className="mmi-rose">RATE</th>
            <th rowSpan={2} className="mmi-rose">AMOUNT</th>
          </tr>
          <tr>
            <th className="mmi-rose">Width</th>
            <th className="mmi-rose">Height</th>
            <th className="mmi-rose">Total sq. ft</th>
          </tr>
        </thead>
        <tbody>
          {roomGroups.map((group) => (
            <React.Fragment key={group.room}>
              <tr className="mmi-room-row">
                <td colSpan={8}>{group.room}</td>
              </tr>
              {group.items.map((it, idx) => {
                const isFlatOrActual = it.pricingType === "Fixed" || it.pricingType === "At Actual";
                return (
                  <tr key={`${group.room}-${idx}`} className="mmi-item-row">
                    <td style={{ textAlign: "center", fontWeight: 700 }}>{it.item}</td>
                    <td style={{ textAlign: "center" }}>{it.itemType}</td>
                    <td style={{ textAlign: "center" }}>{it.specification}</td>
                    <td className="mmi-num" style={{ textAlign: "center" }}>
                      {isFlatOrActual ? "" : formatDimension(it.width)}
                    </td>
                    <td className="mmi-num" style={{ textAlign: "center" }}>
                      {isFlatOrActual ? "" : formatDimension(it.height)}
                    </td>
                    <td className="mmi-num" style={{ textAlign: "center" }}>
                      {isFlatOrActual ? "" : formatQty(it.qty)}
                    </td>
                    <td className="mmi-num" style={{ textAlign: "right" }}>
                      {isFlatOrActual || it.rate <= 0 ? "" : formatIndianNumber(it.rate)}
                    </td>
                    <td className="mmi-num" style={{ textAlign: "right", fontWeight: 600 }}>
                      {formatIndianNumber(it.amount)}
                    </td>
                  </tr>
                );
              })}
            </React.Fragment>
          ))}

          {totalRows.map((row, idx) => (
            <tr key={row.label} className="mmi-totals-row">
              {idx === 0 && <td colSpan={3} rowSpan={totalRows.length} className="mmi-mauve" />}
              <td
                colSpan={3}
                className="mmi-rose"
                style={{ textAlign: "right", fontWeight: row.bold ? 700 : 600 }}
              >
                {row.label}
              </td>
              <td className="mmi-num" style={{ textAlign: "center", fontWeight: row.bold ? 700 : 400 }}>
                {row.pct}
              </td>
              <td className="mmi-num" style={{ textAlign: "right", fontWeight: row.bold ? 700 : 600 }}>
                {formatIndianNumber(row.value)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* MATERIAL SPECIFICATION Box */}
      {materialSpecs.length > 0 && (
        <>
          <div className="mmi-spacer" />
          <table className="mmi-spec-table mmi-avoid-break">
            <tbody>
              <tr>
                <th className="mmi-rose">MATERIAL SPECIFICATION</th>
              </tr>
              {materialSpecs.map((spec, idx) => (
                <tr key={idx}>
                  <td style={{ backgroundColor: "#ffffff" }}>{spec}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {/* PAYMENT SLAB Table */}
      {paymentSlabs.length > 0 && (
        <>
          <div className="mmi-spacer" />
          <table className="mmi-slab-table mmi-avoid-break">
            <colgroup>
              <col style={{ width: "14%" }} />
              <col style={{ width: "64%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "13%" }} />
            </colgroup>
            <tbody>
              <tr>
                <th colSpan={4} className="mmi-rose" style={{ textAlign: "center" }}>
                  PAYMENT SLAB
                </th>
              </tr>
              {paymentSlabs.map((slab, idx) => (
                <tr key={idx}>
                  <td style={{ textAlign: "center", fontWeight: 700 }}>{slab.label}</td>
                  <td style={{ textAlign: "left" }}>{slab.description}</td>
                  <td className="mmi-num" style={{ textAlign: "center", fontWeight: 600 }}>
                    {formatPct(slab.pct)}%
                  </td>
                  <td className="mmi-num" style={{ textAlign: "right", fontWeight: 600 }}>
                    {formatIndianNumber(slab.amount)}
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={2} className="mmi-rose" style={{ textAlign: "right", fontWeight: 700 }}>
                  TOTAL
                </td>
                <td className="mmi-num" style={{ textAlign: "center", fontWeight: 700 }}>
                  {formatPct(slabPctSum)}%
                </td>
                <td className="mmi-num" style={{ textAlign: "right", fontWeight: 700 }}>
                  {formatIndianNumber(totals.finalisedAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      {/* NOTE & TERMS OF ESTIMATE Box */}
      <div className="mmi-spacer" />
      <div className="mmi-note-box mmi-avoid-break">
        <div className="mmi-note-header">Note</div>
        <div className="mmi-note-body">
          {noteLines.map((line, idx) => (
            <p key={`note-${idx}`}>{line}</p>
          ))}
          <div className="mmi-terms-heading">TERMS OF ESTIMATE :</div>
          {termsLines.map((line, idx) => (
            <p key={`term-${idx}`}>{line}</p>
          ))}
          <div className="mmi-sign-regards">Regards,</div>
          <div className="mmi-sign-company">{company.companyName}</div>
        </div>
      </div>
    </div>
  );
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function openQuotePdfWindow(quote: QuotePrintData): void {
  const ref = String(quote.referenceNumber ?? quote.reference_number ?? "Quote").trim() || "Quote";
  const win = typeof window !== "undefined" ? window.open("", "_blank", "width=960,height=900") : null;
  if (!win) {
    if (typeof window !== "undefined") window.print();
    return;
  }

  const bodyHtml = renderToStaticMarkup(<QuotePrintDocument quote={quote} />);
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtmlText(ref)} - Make My Interiors Estimate</title>
  <style>${QUOTE_PRINT_CSS}</style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();

  const triggerPrint = () => {
    try {
      win.focus();
      win.print();
    } catch {
      // Ignore browser print cancellation/sandbox errors
    }
  };

  if (win.document.readyState === "complete") {
    setTimeout(triggerPrint, 180);
  } else {
    win.addEventListener("load", () => setTimeout(triggerPrint, 120), { once: true });
  }
}
