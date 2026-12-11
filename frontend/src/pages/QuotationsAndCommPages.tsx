import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Doughnut } from "react-chartjs-2";
import { api, downloadFile, formatINR } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Modal, PlanGate, StatusBadge } from "../components/ui";
import { QuotationEstimateBuilder } from "../components/QuotationEstimateBuilder";
import { openQuotePdfWindow } from "../components/QuotePrintDocument";

type TabKey = "Summary" | "My Quotations" | "All Quotations" | "Approvals" | "Master Data";
type SummaryPeriod = "THIS_MONTH" | "ONE_MONTH" | "THREE_MONTHS" | "SIX_MONTHS";

const QUOTATION_STATUSES = [
  "Created",
  "In Review",
  "Changes Requested",
  "Internally Approved",
  "Under Negotiation",
  "Rejected By Client",
  "Accepted By Client",
  "Contract Created",
  "Discarded"
];

const STATUS_BADGE_COLORS: Record<string, string> = {
  Created: "#E8EEF5",
  "Draft Quote": "#E8EEF5",
  "In Review": "#FEF3C7",
  "Changes Requested": "#FDE68A",
  "Internally Approved": "#DBEAFE",
  "Under Negotiation": "#E0E7FF",
  "Rejected By Client": "#FEE2E2",
  "Accepted By Client": "#D1FAE5",
  "Contract Created": "#BBF7D0",
  Discarded: "#F3F4F6"
};

const PERIOD_OPTIONS: { key: SummaryPeriod; label: string }[] = [
  { key: "THIS_MONTH", label: "This Month" },
  { key: "ONE_MONTH", label: "1 Month" },
  { key: "THREE_MONTHS", label: "3 Months" },
  { key: "SIX_MONTHS", label: "6 Months" }
];

const PRICING_TYPES = ["Rate", "Fixed", "RFt", "Running feet", "At Actual"];
const PROPERTY_TYPES = ["1 BHK", "2 BHK", "3 BHK", "4 BHK", "Commercial", "Villa"];

type RoomTemplateKey = "default" | "2bhk" | "3bhk";

const DEFAULT_ROOM_ORDER = [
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
  "OTHER ITEMS"
];

const THREE_BHK_ROOM_ORDER = [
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
];

const ROOM_TEMPLATE_OPTIONS: { key: RoomTemplateKey; label: string; hint: string }[] = [
  {
    key: "default",
    label: "Default Ordered Rooms",
    hint: "Empty 13-room hierarchy (Entrance → Foyer → Living → Kitchen → Bedrooms → Other Items) ready for items"
  },
  {
    key: "2bhk",
    label: "2 BHK Standard BOQ Template",
    hint: "Prefills ordered 2 BHK rooms & BOQ items using live Master Data rates"
  },
  {
    key: "3bhk",
    label: "3 BHK Standard BOQ Template",
    hint: "Prefills ordered 3 BHK rooms (incl. Guest Bedroom) & BOQ items using live Master Data rates"
  }
];

function formatCompactINR(amount: number | undefined | null): string {
  const n = Number(amount || 0);
  if (Math.abs(n) >= 10000000) return `₹ ${(n / 10000000).toFixed(2)}Cr`;
  if (Math.abs(n) >= 100000) return `₹ ${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)}L`;
  return formatINR(n);
}

function formatShortDate(raw?: string): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
}

function getInitials(name?: string): string {
  const parts = (name || "U").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function defaultDateRangeLabel(period: SummaryPeriod): string {
  const end = new Date();
  const start = new Date(end);
  if (period === "THIS_MONTH") start.setDate(1);
  else if (period === "ONE_MONTH") start.setMonth(end.getMonth() - 1);
  else if (period === "THREE_MONTHS") start.setMonth(end.getMonth() - 3);
  else start.setMonth(end.getMonth() - 6);
  const fmt = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  return `${fmt(start)} - ${fmt(end)}`;
}

// Defensive field reader so both camelCase and snake_case backend payloads work seamlessly
function masterField(m: any) {
  return {
    id: Number(m.id),
    itemName: String(m.itemName ?? m.item_name ?? ""),
    itemType: String(m.itemType ?? m.item_type ?? ""),
    specification: String(m.specification ?? ""),
    defaultQty: Number(m.defaultQty ?? m.default_qty ?? 1),
    pricingType: String(m.pricingType ?? m.pricing_type ?? "Rate"),
    rate: Number(m.rate ?? 0),
    fixedAmount: Number(m.fixedAmount ?? m.fixed_amount ?? 0),
    isActive: m.isActive ?? m.is_active ?? true
  };
}

function requestField(r: any) {
  return {
    id: Number(r.id),
    quotationId: r.quotationId ?? r.quotation_id ?? null,
    itemName: String(r.itemName ?? r.item_name ?? ""),
    itemType: String(r.itemType ?? r.item_type ?? ""),
    specification: String(r.specification ?? ""),
    defaultQty: Number(r.defaultQty ?? r.default_qty ?? 1),
    pricingType: String(r.pricingType ?? r.pricing_type ?? "Rate"),
    rate: Number(r.rate ?? 0),
    fixedAmount: Number(r.fixedAmount ?? r.fixed_amount ?? 0),
    reason: String(r.reason ?? ""),
    requestedById: Number(r.requestedById ?? r.requested_by_id ?? 0),
    requestedByName: String(r.requestedByName ?? r.requested_by_name ?? ""),
    status: String(r.status ?? "Pending"),
    reviewNote: String(r.reviewNote ?? r.review_note ?? ""),
    createdAt: String(r.createdAt ?? r.created_at ?? "")
  };
}

export function QuotationsPage() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const { quoteId: routeQuoteId } = useParams<{ quoteId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const qpSourceType = searchParams.get("sourceType") || "";
  const qpSourceId = Number(searchParams.get("sourceId") || 0);
  const qpCreate = searchParams.get("create");
  const qpQuoteId = Number(searchParams.get("quoteId") || routeQuoteId || 0);
  const qpTab = searchParams.get("tab");
  const hasSourceParam = Boolean(qpSourceType && qpSourceId > 0);

  const isAdmin = user?.roleName === "Admin";
  const canViewAll = can("quotations.all") || isAdmin;
  const canAddEdit = can("quotations.add_edit") || isAdmin;
  const canApprove = can("quotations.approve") || isAdmin;
  const canDelete = can("quotations.delete");

  const resolveTabParam = (raw: string | null): TabKey | null => {
    const v = (raw || "").trim().toLowerCase();
    if (v === "master-data" || v === "masterdata" || v === "master data") return "Master Data";
    if (v === "approvals") return "Approvals";
    if (v === "my" || v === "my-quotations" || v === "my quotations") return "My Quotations";
    if (v === "all" || v === "all-quotations" || v === "all quotations") return canViewAll ? "All Quotations" : "My Quotations";
    if (v === "summary") return "Summary";
    return null;
  };

  const [tab, setTab] = useState<TabKey>(
    resolveTabParam(qpTab) ?? (hasSourceParam || qpQuoteId > 0 ? (canViewAll ? "All Quotations" : "My Quotations") : "Summary")
  );

  // Data state
  const [summaryPeriod, setSummaryPeriod] = useState<SummaryPeriod>("ONE_MONTH");
  const [summaryAuthorId, setSummaryAuthorId] = useState<string>("");
  const [summary, setSummary] = useState<any>(null);
  const [summaryLoading, setSummaryLoading] = useState<boolean>(true);
  const [summaryError, setSummaryError] = useState<string>("");

  const [quotes, setQuotes] = useState<any[]>([]);
  const [quotesLoading, setQuotesLoading] = useState<boolean>(true);
  const [leads, setLeads] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [masterItems, setMasterItems] = useState<any[]>([]);
  const [masterRequests, setMasterRequests] = useState<any[]>([]);

  // Active builder & toast
  const [activeQuote, setActiveQuote] = useState<any>(null);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
    links?: { label: string; to: string }[];
  } | null>(null);
  const autoOpenedQuoteIdRef = useRef<number | null>(null);

  // Listing toolbar filters & columns
  const [search, setSearch] = useState("");
  const [statusFilters, setStatusFilters] = useState<string[]>([]);
  const [authorFilter, setAuthorFilter] = useState<string>("");
  const [sourceTypeFilter, setSourceTypeFilter] = useState<string>("");
  const [starredOnly, setStarredOnly] = useState<boolean>(false);
  const [visibleCols, setVisibleCols] = useState({ ver: true, items: true, state: true, activity: true });

  // Popovers & menus
  const [colsOpen, setColsOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [toolbarMoreOpen, setToolbarMoreOpen] = useState(false);
  const [rowMenuId, setRowMenuId] = useState<number | null>(null);

  // Create quotation modal
  const [createOpen, setCreateOpen] = useState(false);
  const [sourceSearch, setSourceSearch] = useState("");
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [templateTouched, setTemplateTouched] = useState(false);
  const [form, setForm] = useState({
    name: "",
    quotation_type: "Regular",
    pricing_mode: "estimate" as "estimate" | "legacy",
    property_type: "2 BHK",
    room_template: "2bhk" as RoomTemplateKey,
    source_type: (qpSourceType === "Projects" ? "Projects" : "Leads") as "Leads" | "Projects",
    source_id: qpSourceId > 0 ? qpSourceId : 0,
    reference_number: `MAK1-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`
  });

  // Master Data tab state
  const [mdSearch, setMdSearch] = useState("");
  const [mdCategory, setMdCategory] = useState("");
  const [mdPricingType, setMdPricingType] = useState("");
  const [mdPage, setMdPage] = useState(1);
  const [mdShowAll, setMdShowAll] = useState(false);

  // Admin Master Item Add/Edit modal
  const [masterModalOpen, setMasterModalOpen] = useState(false);
  const [editingMasterId, setEditingMasterId] = useState<number | null>(null);
  const [masterForm, setMasterForm] = useState({
    item_name: "",
    item_type: "",
    specification: "",
    default_qty: 1,
    pricing_type: "Rate",
    rate: 0,
    fixed_amount: 0,
    is_active: true
  });

  // Sales Request Master Item modal
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqForm, setReqForm] = useState({
    item_name: "",
    item_type: "",
    specification: "",
    default_qty: 1,
    pricing_type: "Rate",
    rate: 0,
    fixed_amount: 0,
    reason: ""
  });

  // Admin Approve/Reject Request modals
  const [approveReqModal, setApproveReqModal] = useState<ReturnType<typeof requestField> | null>(null);
  const [approveForm, setApproveForm] = useState({
    item_name: "",
    item_type: "",
    specification: "",
    default_qty: 1,
    pricing_type: "Rate",
    rate: 0,
    fixed_amount: 0,
    review_note: ""
  });
  const [rejectReqModal, setRejectReqModal] = useState<ReturnType<typeof requestField> | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  const showToast = (type: "success" | "error", message: string, links?: { label: string; to: string }[]) => {
    setToast({ type, message, links });
  };

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-popover]")) {
        setColsOpen(false);
        setFilterOpen(false);
        setToolbarMoreOpen(false);
        setRowMenuId(null);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, []);

  const loadSummary = useCallback(async (period: SummaryPeriod, authorId: string) => {
    setSummaryLoading(true);
    setSummaryError("");
    try {
      const qs = authorId ? `?author_id=${encodeURIComponent(authorId)}` : "";
      const s = await api(`/aicoreapi/quotation/summary/${period}${qs}`);
      setSummary(s);
    } catch (err: any) {
      setSummaryError(err?.message || "Failed to load quotation summary");
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const loadMasterData = useCallback(async () => {
    try {
      const [itemsResp, reqsResp] = await Promise.all([
        api<any>(`/aicoreapi/boq-master${isAdmin ? "?include_inactive=true" : ""}`).catch(() => ({ items: [] })),
        api<any>("/aicoreapi/boq-master/requests").catch(() => [])
      ]);
      const itemsList = Array.isArray(itemsResp)
        ? itemsResp
        : Array.isArray(itemsResp?.items)
          ? itemsResp.items
          : [];
      const reqsList = Array.isArray(reqsResp)
        ? reqsResp
        : Array.isArray(reqsResp?.requests)
          ? reqsResp.requests
          : Array.isArray(reqsResp?.items)
            ? reqsResp.items
            : [];
      setMasterItems(itemsList);
      setMasterRequests(reqsList);
    } catch {}
  }, [isAdmin]);

  const loadListings = useCallback(async () => {
    setQuotesLoading(true);
    try {
      const [q, l, p] = await Promise.all([
        api<any[]>("/aicoreapi/quotations"),
        api<any[]>("/crmapi/allLeads", { method: "POST" }).catch(() => []),
        api<any[]>("/crmapi/allProjects").catch(() => [])
      ]);
      setQuotes(Array.isArray(q) ? q : []);
      setLeads(Array.isArray(l) ? l : []);
      setProjects(Array.isArray(p) ? p : []);
    } finally {
      setQuotesLoading(false);
    }
  }, []);

  const refreshAll = async () => {
    await Promise.all([loadSummary(summaryPeriod, summaryAuthorId), loadListings(), loadMasterData()]);
  };

  useEffect(() => {
    loadListings();
    loadMasterData();
  }, [loadListings, loadMasterData]);

  useEffect(() => {
    loadSummary(summaryPeriod, summaryAuthorId);
  }, [summaryPeriod, summaryAuthorId, loadSummary]);

  // URL param lifecycle: prefill source, tab deep link & open create modal without stuck reopen
  useEffect(() => {
    const resolvedTab = resolveTabParam(qpTab);
    if (resolvedTab) {
      setTab(resolvedTab);
    } else if (hasSourceParam) {
      setTab(canViewAll ? "All Quotations" : "My Quotations");
    }
    if (hasSourceParam) {
      setForm((f) => ({
        ...f,
        source_type: qpSourceType === "Projects" ? "Projects" : "Leads",
        source_id: qpSourceId
      }));
    }
    if (qpCreate === "1") {
      setForm((f) => ({
        ...f,
        source_type: qpSourceType === "Projects" ? "Projects" : "Leads",
        source_id: qpSourceId > 0 ? qpSourceId : f.source_id,
        reference_number: `MAK1-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`
      }));
      setCreateOpen(true);
    }
  }, [qpTab, hasSourceParam, qpSourceType, qpSourceId, qpCreate, canViewAll]);

  // Ensure default source_id points to a real lead/project when lists arrive
  useEffect(() => {
    if (form.source_id === 0) {
      if (form.source_type === "Leads" && leads.length > 0) {
        setForm((f) => ({ ...f, source_id: leads[0].id }));
      } else if (form.source_type === "Projects" && projects.length > 0) {
        setForm((f) => ({ ...f, source_id: projects[0].id }));
      }
    }
  }, [leads, projects, form.source_type, form.source_id]);

  // Open Estimate Builder when ?quoteId= or /quotations/:quoteId is present
  useEffect(() => {
    if (qpQuoteId <= 0) {
      autoOpenedQuoteIdRef.current = null;
      return;
    }
    if (autoOpenedQuoteIdRef.current === qpQuoteId) return;
    const match = quotes.find((q) => q.id === qpQuoteId);
    if (match) {
      autoOpenedQuoteIdRef.current = qpQuoteId;
      setTab(canViewAll ? "All Quotations" : "My Quotations");
      setActiveQuote(match);
    } else if (!quotesLoading) {
      autoOpenedQuoteIdRef.current = qpQuoteId;
      api(`/aicoreapi/quotations/${qpQuoteId}`)
        .then((q) => {
          if (q?.id) {
            setTab(canViewAll ? "All Quotations" : "My Quotations");
            setActiveQuote(q);
          }
        })
        .catch(() => {});
    }
  }, [qpQuoteId, quotes, quotesLoading, canViewAll]);

  const clearUrlParamKeys = (keys: string[]) => {
    const next = new URLSearchParams(searchParams);
    keys.forEach((k) => next.delete(k));
    if (routeQuoteId) {
      const qs = next.toString();
      navigate(`/quotations${qs ? `?${qs}` : ""}`, { replace: true });
    } else {
      setSearchParams(next, { replace: true });
    }
  };

  const closeCreateModal = () => {
    setCreateOpen(false);
    if (qpCreate) clearUrlParamKeys(["create"]);
  };

  const closeEstimateBuilder = () => {
    setActiveQuote(null);
    if (qpQuoteId > 0) clearUrlParamKeys(["quoteId"]);
  };

  const openCreateModal = () => {
    setSourceSearch("");
    setTemplateTouched(false);
    setForm((f) => ({
      ...f,
      name: "",
      room_template: f.property_type === "2 BHK" ? "2bhk" : f.property_type === "3 BHK" ? "3bhk" : "default",
      reference_number: `MAK1-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`,
      source_type: qpSourceType === "Projects" ? "Projects" : f.source_type,
      source_id: qpSourceId > 0 ? qpSourceId : f.source_id || leads[0]?.id || projects[0]?.id || 0
    }));
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateSubmitting(true);
    try {
      const sourceList = form.source_type === "Projects" ? projects : leads;
      const matched = sourceList.find((x) => x.id === form.source_id);
      const sourceName =
        form.source_type === "Projects"
          ? matched?.projectName || matched?.clientName || "Project"
          : matched?.clientName || matched?.projectName || "Client";

      const roomOrder = form.room_template === "3bhk" ? THREE_BHK_ROOM_ORDER : DEFAULT_ROOM_ORDER;
      const payload: Record<string, any> = {
        name: form.name.trim(),
        quotation_type: form.quotation_type,
        pricing_mode: form.pricing_mode,
        property_type: form.property_type,
        source_type: form.source_type,
        source_id: form.source_id || null,
        source_name: sourceName,
        reference_number: form.reference_number.trim(),
        room_order: roomOrder,
        template: form.room_template === "2bhk" ? "2BHK" : form.room_template === "3bhk" ? "3BHK" : undefined,
        client_details: {
          name: matched?.clientName || sourceName,
          phone: matched?.phone || "",
          address: [matched?.city, matched?.state].filter(Boolean).join(", "),
          propertyType: form.property_type,
          estimateDate: new Date().toISOString().slice(0, 10),
          estimateBy: user?.name || ""
        }
      };

      const created = await api("/aicoreapi/quotations", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      closeCreateModal();
      await Promise.all([loadListings(), loadSummary(summaryPeriod, summaryAuthorId)]);
      setTab(canViewAll ? "All Quotations" : "My Quotations");
      if (created?.id) {
        setActiveQuote(created);
      }
      showToast("success", `Quotation "${created?.name || form.name}" created.`);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to create quotation");
    } finally {
      setCreateSubmitting(false);
    }
  };

  // Quotation row actions
  const toggleStar = async (q: any) => {
    try {
      const updated = await api(`/aicoreapi/quotations/${q.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_starred: !q.isStarred })
      });
      setQuotes((prev) => prev.map((row) => (row.id === q.id ? updated : row)));
    } catch (err: any) {
      showToast("error", err?.message || "Could not update star");
    }
  };

  const updateQuoteStatus = async (q: any, status: string) => {
    try {
      await api(`/aicoreapi/quotations/${q.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      await Promise.all([loadListings(), loadSummary(summaryPeriod, summaryAuthorId)]);
      showToast("success", `"${q.name}" updated to ${status}.`);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to update status");
    }
  };

  const cloneVersion = async (q: any) => {
    try {
      const cloned = await api(`/aicoreapi/quotations/${q.id}/clone-version`, { method: "POST" });
      await Promise.all([loadListings(), loadSummary(summaryPeriod, summaryAuthorId)]);
      showToast("success", `Cloned version v${cloned?.version || (q.version || 1) + 1} (${cloned?.referenceNumber || ""}).`);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to clone version");
    }
  };

  const shareWithClient = async (q: any) => {
    try {
      await api(`/aicoreapi/quotations/${q.id}/share`, { method: "POST" });
      await Promise.all([loadListings(), loadSummary(summaryPeriod, summaryAuthorId)]);
      showToast("success", `Shared "${q.name}" with client (prices locked, moved to Under Negotiation).`);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to share quotation");
    }
  };

  const createContract = async (q: any) => {
    try {
      const res = await api(`/aicoreapi/quotations/${q.id}/create-contract`, { method: "POST" });
      await Promise.all([loadListings(), loadSummary(summaryPeriod, summaryAuthorId)]);
      showToast(
        "success",
        `Contract created for "${q.name}"${res?.projectId ? ` (Project #${res.projectId})` : ""}.`,
        [
          { label: "Open Projects", to: "/projects" },
          { label: "View Payments", to: "/payments" }
        ]
      );
    } catch (err: any) {
      showToast("error", err?.message || "Failed to create contract");
    }
  };

  const exportQuoteExcel = async (q: any) => {
    try {
      await downloadFile(`/aicoreapi/quotations/${q.id}/export`, `${q.referenceNumber || q.name || "quotation"}.xlsx`);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to export Excel");
    }
  };

  const printQuotePdf = async (q: any) => {
    try {
      const hasFull =
        Array.isArray(q?.items) &&
        Array.isArray(q?.materialSpecs) &&
        Array.isArray(q?.paymentSlabs);
      const fullQuote = hasFull ? q : await api(`/aicoreapi/quotations/${q.id}`);
      openQuotePdfWindow(fullQuote);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to open Print / Save Quote PDF");
    }
  };

  const deleteQuote = async (q: any) => {
    if (!window.confirm(`Delete quotation "${q.name}" (${q.referenceNumber})?`)) return;
    try {
      await api(`/aicoreapi/quotations/${q.id}`, { method: "DELETE" });
      await Promise.all([loadListings(), loadSummary(summaryPeriod, summaryAuthorId)]);
      showToast("success", `Deleted "${q.name}".`);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to delete quotation");
    }
  };

  // Derived lists & counts
  const normalizedRequests = useMemo(() => masterRequests.map(requestField), [masterRequests]);
  const pendingMasterRequests = useMemo(
    () => normalizedRequests.filter((r) => r.status === "Pending"),
    [normalizedRequests]
  );
  const pendingApprovalQuotes = useMemo(
    () => quotes.filter((q) => q.status === "In Review" || (user && q.reviewerId === user.id && q.status === "In Review")),
    [quotes, user]
  );

  const uniqueAuthors = useMemo(() => {
    const fromSummary: { id: number; name: string }[] = Array.isArray(summary?.authors) ? summary.authors : [];
    if (fromSummary.length > 0) return fromSummary;
    const map = new Map<number, string>();
    quotes.forEach((q) => {
      if (q.authorId && q.authorName) map.set(q.authorId, q.authorName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [summary?.authors, quotes]);

  const tabBaseQuotes = useMemo(() => {
    if (tab === "My Quotations" && user) return quotes.filter((q) => q.authorId === user.id);
    if (tab === "Approvals") return quotes.filter((q) => q.status === "In Review" || (user && q.reviewerId === user.id));
    return quotes;
  }, [tab, quotes, user]);

  const filteredQuotes = useMemo(() => {
    const qText = search.trim().toLowerCase();
    return tabBaseQuotes.filter((q) => {
      if (hasSourceParam) {
        const matchesSource =
          qpSourceType === "Projects"
            ? (q.sourceType === "Projects" && q.sourceId === qpSourceId) || q.contractProjectId === qpSourceId
            : q.sourceType === qpSourceType && q.sourceId === qpSourceId;
        if (!matchesSource) return false;
      }
      if (statusFilters.length > 0 && !statusFilters.includes(q.status)) return false;
      if (authorFilter && String(q.authorId) !== authorFilter) return false;
      if (sourceTypeFilter && q.sourceType !== sourceTypeFilter) return false;
      if (starredOnly && !q.isStarred) return false;
      if (qText) {
        const hay = `${q.name || ""} ${q.referenceNumber || ""} ${q.sourceName || ""} ${q.authorName || ""}`.toLowerCase();
        if (!hay.includes(qText)) return false;
      }
      return true;
    });
  }, [tabBaseQuotes, hasSourceParam, qpSourceType, qpSourceId, statusFilters, authorFilter, sourceTypeFilter, starredOnly, search]);

  const exportCsvSummary = () => {
    const header = ["#", "Reference", "Name", "Version", "Source Type", "Source Name", "Status", "Items", "Total Amount", "Author", "Created"];
    const rows = filteredQuotes.map((q, idx) => [
      idx + 1,
      q.referenceNumber || "",
      q.name || "",
      `v${q.version || 1}`,
      q.sourceType || "",
      q.sourceName || "",
      q.status || "",
      Array.isArray(q.items) ? q.items.length : 0,
      Number(q.totalAmount || 0),
      q.authorName || "",
      q.createdAt || ""
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `quotations-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Summary derived metrics (uses API values when present, with clean fallbacks)
  const summaryView = useMemo(() => {
    const scopedQuotes = summaryAuthorId ? quotes.filter((q) => String(q.authorId) === summaryAuthorId) : quotes;
    const sumBy = (statuses: string[]) =>
      scopedQuotes.filter((q) => statuses.includes(q.status)).reduce((acc, q) => acc + Number(q.totalAmount || 0), 0);
    const countBy = (statuses: string[]) => scopedQuotes.filter((q) => statuses.includes(q.status)).length;

    const perf = summary?.quotationPerformanceSummary || {};
    const totalCreated = Number(perf.totalCreated ?? scopedQuotes.length);
    const quotesConverted = Number(perf.quotesConverted ?? countBy(["Accepted By Client", "Contract Created"]));
    const discarded = Number(perf.discarded ?? countBy(["Discarded", "Rejected By Client"]));
    const yetToConvert = Number(perf.yetToConvert ?? Math.max(0, totalCreated - quotesConverted - discarded));

    const totalCreatedValue = Number(perf.totalCreatedValue ?? perf.totalValue ?? scopedQuotes.reduce((a, q) => a + Number(q.totalAmount || 0), 0));
    const convertedValue = Number(perf.convertedValue ?? perf.quotesConvertedValue ?? sumBy(["Accepted By Client", "Contract Created"]));
    const discardedValue = Number(perf.discardedValue ?? sumBy(["Discarded", "Rejected By Client"]));
    const yetToConvertValue = Number(perf.yetToConvertValue ?? Math.max(0, totalCreatedValue - convertedValue - discardedValue));

    const rawRange = summary?.dateRange;
    const dateRangeLabel =
      typeof rawRange === "string"
        ? rawRange
        : rawRange?.from && rawRange?.to
          ? `${formatShortDate(rawRange.from)} - ${formatShortDate(rawRange.to)}`
          : rawRange?.dateFrom && rawRange?.dateTo
            ? `${formatShortDate(rawRange.dateFrom)} - ${formatShortDate(rawRange.dateTo)}`
            : defaultDateRangeLabel(summaryPeriod);

    const pipeArr: any[] = Array.isArray(summary?.quotationPipelineSummary) ? summary.quotationPipelineSummary : [];
    const findPipe = (aliases: string[], fallbackStatuses: string[], defaultAvg: number) => {
      const hit = pipeArr.find((p) => aliases.some((a) => String(p.stage || "").toLowerCase() === a.toLowerCase()));
      return {
        count: Number(hit?.count ?? countBy(fallbackStatuses)),
        value: Number(hit?.value ?? hit?.totalValue ?? sumBy(fallbackStatuses)),
        avgDays: Number(hit?.avgDays ?? defaultAvg),
        acceptedCount: Number(hit?.acceptedCount ?? countBy(["Accepted By Client"])),
        acceptedValue: Number(hit?.acceptedValue ?? sumBy(["Accepted By Client"])),
        rejectedCount: Number(hit?.rejectedCount ?? countBy(["Rejected By Client"])),
        rejectedValue: Number(hit?.rejectedValue ?? sumBy(["Rejected By Client"]))
      };
    };

    const pipelineCards = [
      { key: "draft", label: "Draft Quotation", dotColor: "#64748b", isClient: false, ...findPipe(["Draft Quotation", "Created", "Draft Quote"], ["Created", "Draft Quote"], 2) },
      { key: "approval", label: "Internal Approval", dotColor: "#f59e0b", isClient: false, ...findPipe(["Internal Approval", "In Review", "Internally Approved"], ["In Review", "Changes Requested", "Internally Approved"], 3) },
      { key: "negotiation", label: "Under Negotiation", dotColor: "#6366f1", isClient: false, ...findPipe(["Under Negotiation"], ["Under Negotiation"], 5) },
      { key: "client", label: "Client", dotColor: "#14b8a6", isClient: true, ...findPipe(["Client", "Accepted By Client"], ["Accepted By Client", "Rejected By Client"], 4) },
      { key: "contract", label: "Finance Contract Creation", dotColor: "#22c55e", isClient: false, ...findPipe(["Finance Contract Creation", "Contract Created"], ["Contract Created"], 1) }
    ];

    const distObj = summary?.quotationValueDistribution;
    const distArr: any[] = Array.isArray(distObj)
      ? distObj
      : Array.isArray(distObj?.buckets)
        ? distObj.buckets
        : [];
    const distCounts =
      distArr.length >= 3
        ? [0, 1, 2].map((idx) => Number(distArr[idx]?.count ?? 0))
        : [Number(distObj?.small ?? 0), Number(distObj?.medium ?? 0), Number(distObj?.large ?? 0)];
    const distTotal = Number(distObj?.totalCount ?? distCounts.reduce((a, b) => a + b, 0));
    const distBuckets = [
      { label: "Small < ₹5L", count: distCounts[0], color: "#007aff" },
      { label: "Medium ₹5L - ₹15L", count: distCounts[1], color: "#f68524" },
      { label: "Large > ₹15L", count: distCounts[2], color: "#fc5e6a" }
    ].map((b) => ({
      ...b,
      pct: distTotal > 0 ? Math.round((b.count / distTotal) * 100) : 0
    }));

    const revObj = summary?.revenueAnalysis;
    const revRowsRaw: any[] = Array.isArray(revObj)
      ? revObj
      : Array.isArray(revObj?.rows)
        ? revObj.rows
        : [];
    const readCell = (val: any, countFallback?: any, valAmt?: any) => {
      if (val && typeof val === "object") {
        return { count: Number(val.count ?? 0), value: Number(val.value ?? 0) };
      }
      return { count: Number(val ?? countFallback ?? 0), value: Number(valAmt ?? 0) };
    };
    const desiredStages = [
      { label: "Created Quotations", aliases: ["Created Quotations", "Created", "Draft Quotation"] },
      { label: "Internal Approval", aliases: ["Internal Approval", "In Review"] },
      { label: "Under Negotiation", aliases: ["Under Negotiation"] }
    ];
    const revRows = desiredStages.map((st) => {
      const hit = revRowsRaw.find((r) => st.aliases.some((a) => String(r.stage || "").toLowerCase() === a.toLowerCase()));
      return {
        stage: st.label,
        onTrack: readCell(hit?.onTrack, hit?.onTrackCount, hit?.onTrackValue),
        needAttention: readCell(hit?.needAttention, hit?.needAttentionCount, hit?.needAttentionValue),
        atRisk: readCell(hit?.atRisk, hit?.atRiskCount, hit?.atRiskValue)
      };
    });

    const revTilesSource = revObj?.buckets || summary?.revenueRiskSummary || summary?.revenueAnalysisSummary;
    const sumTile = (key: "onTrack" | "needAttention" | "atRisk") => ({
      count: Number(revTilesSource?.[key]?.count ?? revRows.reduce((a, r) => a + r[key].count, 0)),
      value: Number(revTilesSource?.[key]?.value ?? revRows.reduce((a, r) => a + r[key].value, 0))
    });

    return {
      dateRangeLabel,
      kpis: { totalCreated, totalCreatedValue, quotesConverted, convertedValue, yetToConvert, yetToConvertValue, discarded, discardedValue },
      pipelineCards,
      distBuckets,
      distTotal,
      revRows,
      revTiles: {
        onTrack: sumTile("onTrack"),
        needAttention: sumTile("needAttention"),
        atRisk: sumTile("atRisk")
      }
    };
  }, [summary, summaryPeriod, summaryAuthorId, quotes]);

  // Master Data derived rows & categories
  const normalizedMaster = useMemo(() => masterItems.map(masterField), [masterItems]);
  const masterCategories = useMemo(
    () => Array.from(new Set(normalizedMaster.map((m) => m.itemType).filter(Boolean))).sort(),
    [normalizedMaster]
  );
  const filteredMaster = useMemo(() => {
    const q = mdSearch.trim().toLowerCase();
    return normalizedMaster.filter((m) => {
      if (mdCategory && m.itemType !== mdCategory) return false;
      if (mdPricingType && m.pricingType.toLowerCase() !== mdPricingType.toLowerCase()) return false;
      if (q) {
        const hay = `${m.itemName} ${m.itemType} ${m.specification} ${m.pricingType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [normalizedMaster, mdSearch, mdCategory, mdPricingType]);

  const mdPageSize = 50;
  const mdTotalPages = Math.max(1, Math.ceil(filteredMaster.length / mdPageSize));
  const pagedMaster = useMemo(() => {
    if (mdShowAll) return filteredMaster;
    const safePage = Math.min(mdPage, mdTotalPages);
    return filteredMaster.slice((safePage - 1) * mdPageSize, safePage * mdPageSize);
  }, [filteredMaster, mdShowAll, mdPage, mdTotalPages]);

  // Master Data CRUD handlers
  const openAddMasterModal = () => {
    setEditingMasterId(null);
    setMasterForm({
      item_name: "",
      item_type: masterCategories[0] || "Carpentry",
      specification: "",
      default_qty: 1,
      pricing_type: "Rate",
      rate: 0,
      fixed_amount: 0,
      is_active: true
    });
    setMasterModalOpen(true);
  };

  const openEditMasterModal = (item: ReturnType<typeof masterField>) => {
    setEditingMasterId(item.id);
    setMasterForm({
      item_name: item.itemName,
      item_type: item.itemType,
      specification: item.specification,
      default_qty: item.defaultQty,
      pricing_type: item.pricingType,
      rate: item.rate,
      fixed_amount: item.fixedAmount,
      is_active: Boolean(item.isActive)
    });
    setMasterModalOpen(true);
  };

  const saveMasterItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingMasterId) {
        await api(`/aicoreapi/boq-master/${editingMasterId}`, {
          method: "PATCH",
          body: JSON.stringify(masterForm)
        });
        showToast("success", `Updated "${masterForm.item_name}".`);
      } else {
        await api("/aicoreapi/boq-master", {
          method: "POST",
          body: JSON.stringify(masterForm)
        });
        showToast("success", `Added "${masterForm.item_name}" to Master Data.`);
      }
      setMasterModalOpen(false);
      await loadMasterData();
    } catch (err: any) {
      showToast("error", err?.message || "Failed to save Master Data item");
    }
  };

  const deleteMasterItem = async (item: ReturnType<typeof masterField>) => {
    if (!window.confirm(`Delete Master BOQ item "${item.itemName}"?`)) return;
    try {
      await api(`/aicoreapi/boq-master/${item.id}`, { method: "DELETE" });
      showToast("success", `Deleted "${item.itemName}".`);
      await loadMasterData();
    } catch (err: any) {
      showToast("error", err?.message || "Failed to delete Master Data item");
    }
  };

  const submitMasterRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api("/aicoreapi/boq-master/requests", {
        method: "POST",
        body: JSON.stringify(reqForm)
      });
      setReqModalOpen(false);
      setReqForm({ item_name: "", item_type: "", specification: "", default_qty: 1, pricing_type: "Rate", rate: 0, fixed_amount: 0, reason: "" });
      await loadMasterData();
      showToast("success", "Submitted new BOQ item request for Admin approval.");
    } catch (err: any) {
      showToast("error", err?.message || "Failed to submit request");
    }
  };

  const openApproveRequest = (req: ReturnType<typeof requestField>) => {
    setApproveReqModal(req);
    setApproveForm({
      item_name: req.itemName,
      item_type: req.itemType,
      specification: req.specification,
      default_qty: req.defaultQty,
      pricing_type: req.pricingType,
      rate: req.rate,
      fixed_amount: req.fixedAmount,
      review_note: ""
    });
  };

  const confirmApproveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveReqModal) return;
    try {
      await api(`/aicoreapi/boq-master/requests/${approveReqModal.id}/approve`, {
        method: "POST",
        body: JSON.stringify(approveForm)
      });
      setApproveReqModal(null);
      await loadMasterData();
      showToast("success", `Approved "${approveForm.item_name}" and added to Master Data.`);
    } catch (err: any) {
      showToast("error", err?.message || "Failed to approve request");
    }
  };

  const confirmRejectRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectReqModal) return;
    try {
      await api(`/aicoreapi/boq-master/requests/${rejectReqModal.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ review_note: rejectNote })
      });
      setRejectReqModal(null);
      setRejectNote("");
      await loadMasterData();
      showToast("success", "Rejected BOQ item request.");
    } catch (err: any) {
      showToast("error", err?.message || "Failed to reject request");
    }
  };

  const tabs: { key: TabKey; icon: string; badge?: number }[] = [
    { key: "Summary", icon: "analytics" },
    { key: "My Quotations", icon: "description" },
    ...(canViewAll ? [{ key: "All Quotations" as TabKey, icon: "folder_copy" }] : []),
    {
      key: "Approvals",
      icon: "fact_check",
      badge: canApprove ? pendingApprovalQuotes.length + pendingMasterRequests.length : pendingApprovalQuotes.length
    },
    {
      key: "Master Data",
      icon: "inventory_2",
      badge: isAdmin ? pendingMasterRequests.length : undefined
    }
  ];

  const hasActiveFilters =
    statusFilters.length > 0 || Boolean(authorFilter) || Boolean(sourceTypeFilter) || starredOnly || Boolean(search.trim()) || hasSourceParam;

  const sourceOptions = (form.source_type === "Projects" ? projects : leads).filter((item) => {
    const q = sourceSearch.trim().toLowerCase();
    if (!q) return true;
    const hay = `${item.clientName || ""} ${item.projectName || ""} ${item.phone || ""}`.toLowerCase();
    return hay.includes(q);
  });

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {qpSourceType === "Leads" && qpSourceId > 0 && (
            <Link
              to={`/leadConfig/${qpSourceId}`}
              className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold text-[#fc5e6a] hover:bg-[#fee1e3]/40"
            >
              <span className="material-icons !text-sm">arrow_back</span>
              Back to Lead
            </Link>
          )}
          <div>
            <h1 className="text-xl font-bold text-[#1d1b20]">Quotations</h1>
          </div>
          {hasSourceParam && (
            <button
              onClick={() => clearUrlParamKeys(["sourceType", "sourceId"])}
              className="inline-flex items-center gap-1 rounded-full bg-[#fee1e3] px-3 py-1 text-xs font-semibold text-[#fc5e6a]"
              title="Clear source filter"
            >
              {qpSourceType === "Projects" ? "Project" : "Lead"} #{qpSourceId} ×
            </button>
          )}
        </div>
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
            toast.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <span className="material-icons !text-base">{toast.type === "success" ? "check_circle" : "error"}</span>
            <span>{toast.message}</span>
            {toast.links?.map((lk) => (
              <Link key={lk.to} to={lk.to} className="ml-2 rounded-md bg-white px-2.5 py-1 font-semibold text-[#1d1b20] shadow-sm hover:bg-gray-50">
                {lk.label} →
              </Link>
            ))}
          </div>
          <button onClick={() => setToast(null)} className="text-gray-500 hover:text-gray-800">
            <span className="material-icons !text-base">close</span>
          </button>
        </div>
      )}

      {/* Top Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#e5e7eb] bg-white px-3 pt-1 rounded-t-xl">
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => {
                setTab(t.key);
                if (qpTab) clearUrlParamKeys(["tab"]);
              }}
              className={`relative inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
                active
                  ? "border-[#22c55e] text-[#15803d]"
                  : "border-transparent text-gray-500 hover:text-[#1d1b20]"
              }`}
            >
              <span className={`material-icons-outlined !text-[17px] ${active ? "text-[#16a34a]" : "text-gray-400"}`}>
                {t.icon}
              </span>
              <span>{t.key}</span>
              {typeof t.badge === "number" && t.badge > 0 && (
                <span className="ml-1 rounded-full bg-[#fc5e6a] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* SUMMARY TAB */}
      {tab === "Summary" && (
        <div className="space-y-4">
          {/* Summary Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ececec] bg-white px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#f8f8fa] px-3 py-1.5 text-xs font-medium text-gray-700">
                <span className="material-icons-outlined !text-sm text-gray-500">date_range</span>
                ({summaryView.dateRangeLabel})
              </span>
              <button
                onClick={() => loadSummary(summaryPeriod, summaryAuthorId)}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                title="Refresh summary"
              >
                <span className={`material-icons !text-sm ${summaryLoading ? "animate-spin" : ""}`}>refresh</span>
                Refresh
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-gray-200 bg-[#f8f8fa] p-0.5">
                {PERIOD_OPTIONS.map((p) => (
                  <button
                    key={p.key}
                    onClick={() => setSummaryPeriod(p.key)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      summaryPeriod === p.key ? "bg-white text-[#15803d] shadow-sm" : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <select
                value={summaryAuthorId}
                onChange={(e) => setSummaryAuthorId(e.target.value)}
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700"
              >
                <option value="">All Authors</option>
                {uniqueAuthors.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {summaryLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="card-surface h-24 animate-pulse bg-gray-100/80 p-4" />
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="card-surface h-24 animate-pulse bg-gray-100/80 p-3.5" />
                ))}
              </div>
              <div className="grid gap-5 md:grid-cols-2">
                <div className="card-surface h-72 animate-pulse bg-gray-100/80 p-4" />
                <div className="card-surface h-72 animate-pulse bg-gray-100/80 p-4" />
              </div>
            </div>
          ) : summaryError && !summary ? (
            <div className="card-surface flex items-center justify-between p-6 text-xs text-red-700">
              <span>{summaryError}</span>
              <button onClick={() => loadSummary(summaryPeriod, summaryAuthorId)} className="btn-primary px-4 py-1.5">
                Retry
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Row 1: 4 KPI Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: "Total Quotation Created",
                    count: summaryView.kpis.totalCreated,
                    value: summaryView.kpis.totalCreatedValue,
                    icon: "request_quote",
                    iconBg: "bg-blue-50 text-blue-600"
                  },
                  {
                    label: "Quotes Converted",
                    count: summaryView.kpis.quotesConverted,
                    value: summaryView.kpis.convertedValue,
                    icon: "check_circle",
                    iconBg: "bg-emerald-50 text-emerald-600"
                  },
                  {
                    label: "Yet to Convert",
                    count: summaryView.kpis.yetToConvert,
                    value: summaryView.kpis.yetToConvertValue,
                    icon: "hourglass_top",
                    iconBg: "bg-amber-50 text-amber-600"
                  },
                  {
                    label: "Discarded Quotations",
                    count: summaryView.kpis.discarded,
                    value: summaryView.kpis.discardedValue,
                    icon: "cancel",
                    iconBg: "bg-rose-50 text-rose-600"
                  }
                ].map((kpi) => (
                  <div key={kpi.label} className="card-surface flex items-center justify-between p-4">
                    <div>
                      <div className="text-xs font-medium text-gray-500">{kpi.label}</div>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-[#1d1b20]">{kpi.count}</span>
                        <span className="text-xs font-semibold text-gray-600">{formatINR(kpi.value)}</span>
                      </div>
                    </div>
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${kpi.iconBg}`}>
                      <span className="material-icons-outlined !text-2xl">{kpi.icon}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Row 2: Pipeline summary */}
              <div className="card-surface p-4">
                <div className="mb-3 text-sm font-semibold text-[#1d1b20]">Pipeline summary</div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {summaryView.pipelineCards.map((p) => (
                    <div key={p.key} className="rounded-xl border border-[#ececec] bg-[#fafafa] p-3.5 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-[#1d1b20]">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: p.dotColor }} />
                        <span className="truncate">{p.label}</span>
                      </div>
                      {p.isClient ? (
                        <div className="mt-2.5 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="rounded-full bg-[#fee1e3] px-2 py-0.5 text-[10px] font-bold text-[#fc5e6a]">
                              Accepted
                            </span>
                            <span className="font-semibold text-[#1d1b20]">
                              {p.acceptedCount} · {formatCompactINR(p.acceptedValue)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-bold text-gray-700">
                              Rejected
                            </span>
                            <span className="font-semibold text-gray-600">
                              {p.rejectedCount} · {formatCompactINR(p.rejectedValue)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="mt-2 flex items-baseline justify-between">
                            <span className="text-sm font-bold text-[#1d1b20]">{p.count} Quotes</span>
                            <span className="font-semibold text-gray-700">{formatINR(p.value)}</span>
                          </div>
                          <div className="mt-1.5 text-[11px] text-gray-500">Avg days in Stage: {p.avgDays}d</div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Row 3: Value Distribution & Revenue Risk Analysis */}
              <div className="grid gap-4 lg:grid-cols-2">
                {/* Left: Quotation Value Distribution */}
                <div className="card-surface p-4">
                  <h4 className="mb-3 text-sm font-semibold text-[#1d1b20]">Quotation Value Distribution</h4>
                  <div className="grid items-center gap-4 sm:grid-cols-12">
                    <div className="relative mx-auto h-52 w-52 sm:col-span-6">
                      <Doughnut
                        data={{
                          labels: summaryView.distBuckets.map((b) => b.label),
                          datasets: [
                            {
                              data:
                                summaryView.distTotal > 0
                                  ? summaryView.distBuckets.map((b) => b.count)
                                  : [1, 0, 0],
                              backgroundColor:
                                summaryView.distTotal > 0
                                  ? summaryView.distBuckets.map((b) => b.color)
                                  : ["#e5e7eb", "#e5e7eb", "#e5e7eb"],
                              borderWidth: 2,
                              borderColor: "#ffffff"
                            }
                          ]
                        }}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          cutout: "70%",
                          plugins: { legend: { display: false } }
                        }}
                      />
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-xl font-bold text-[#1d1b20]">{summaryView.distTotal}</span>
                        <span className="text-[11px] font-medium text-gray-500">Quotes</span>
                      </div>
                    </div>

                    <div className="space-y-2.5 sm:col-span-6">
                      {summaryView.distBuckets.map((b) => (
                        <div key={b.label} className="flex items-center justify-between rounded-xl border border-[#ececec] bg-[#fafafa] px-3.5 py-2.5 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: b.color }} />
                            <span className="font-semibold text-[#1d1b20]">{b.label}</span>
                          </div>
                          <div className="text-right">
                            <span className="font-bold text-[#1d1b20]">{b.count}</span>
                            <span className="ml-1.5 text-[11px] text-gray-500">({b.pct}%)</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right: Revenue Risk Analysis */}
                <div className="card-surface p-4">
                  <h4 className="mb-3 text-sm font-semibold text-[#1d1b20]">Revenue Risk Analysis</h4>
                  <div className="mb-3 grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs">
                      <div className="font-medium text-emerald-800">On Track (&lt;1 mon)</div>
                      <div className="mt-1 text-sm font-bold text-emerald-900">{formatCompactINR(summaryView.revTiles.onTrack.value)}</div>
                      <div className="text-[11px] text-emerald-700">({summaryView.revTiles.onTrack.count} Quotations)</div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-xs">
                      <div className="font-medium text-amber-800">Need Attention (1 - 3 mon)</div>
                      <div className="mt-1 text-sm font-bold text-amber-900">{formatCompactINR(summaryView.revTiles.needAttention.value)}</div>
                      <div className="text-[11px] text-amber-700">({summaryView.revTiles.needAttention.count} Quotations)</div>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-2.5 text-xs">
                      <div className="font-medium text-rose-800">At Risk (&gt; 3 mon)</div>
                      <div className="mt-1 text-sm font-bold text-rose-900">{formatCompactINR(summaryView.revTiles.atRisk.value)}</div>
                      <div className="text-[11px] text-rose-700">({summaryView.revTiles.atRisk.count} Quotations)</div>
                    </div>
                  </div>

                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-[#f8f8fa] text-gray-600">
                      <tr>
                        <th className="p-2.5 font-semibold">Stage</th>
                        <th className="p-2.5 font-semibold">On Track</th>
                        <th className="p-2.5 font-semibold">Need Attention</th>
                        <th className="p-2.5 font-semibold">At Risk</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summaryView.revRows.map((r) => (
                        <tr key={r.stage} className="border-b last:border-b-0">
                          <td className="p-2.5 font-medium text-[#1d1b20]">{r.stage}</td>
                          <td className="p-2.5 font-semibold text-emerald-700">
                            {r.onTrack.count} {r.onTrack.value > 0 ? `(${formatCompactINR(r.onTrack.value)})` : ""}
                          </td>
                          <td className="p-2.5 font-semibold text-amber-700">
                            {r.needAttention.count} {r.needAttention.value > 0 ? `(${formatCompactINR(r.needAttention.value)})` : ""}
                          </td>
                          <td className="p-2.5 font-semibold text-rose-700">
                            {r.atRisk.count} {r.atRisk.value > 0 ? `(${formatCompactINR(r.atRisk.value)})` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* LISTING TABS: My Quotations / All Quotations / Approvals */}
      {(tab === "My Quotations" || tab === "All Quotations" || tab === "Approvals") && (
        <div className="space-y-3">
          {tab === "Approvals" && isAdmin && pendingMasterRequests.length > 0 && (
            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <span>
                <strong>{pendingMasterRequests.length}</strong> custom BOQ item request(s) waiting for Master Data approval.
              </span>
              <button onClick={() => setTab("Master Data")} className="rounded-lg bg-white px-3 py-1 font-semibold text-amber-900 shadow-sm hover:bg-amber-100">
                Review in Master Data →
              </button>
            </div>
          )}

          {/* Toolbar */}
          <div className="card-surface p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={refreshAll}
                  className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  <span className={`material-icons !text-sm ${quotesLoading ? "animate-spin" : ""}`}>refresh</span>
                  Refresh
                </button>

                {/* Columns Toggle */}
                <div className="relative" data-popover>
                  <button
                    onClick={() => {
                      setColsOpen((v) => !v);
                      setFilterOpen(false);
                      setToolbarMoreOpen(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    <span className="material-icons-outlined !text-sm">view_column</span>
                    Columns
                  </button>
                  {colsOpen && (
                    <div className="absolute left-0 top-full z-30 mt-1.5 w-44 rounded-xl border border-gray-200 bg-white p-2.5 shadow-lg text-xs">
                      <div className="mb-1.5 font-semibold text-gray-500">Toggle Columns</div>
                      {(
                        [
                          { key: "ver", label: "Ver" },
                          { key: "items", label: "Items / Amount" },
                          { key: "state", label: "State" },
                          { key: "activity", label: "Activity" }
                        ] as const
                      ).map((c) => (
                        <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-gray-50">
                          <input
                            type="checkbox"
                            checked={visibleCols[c.key]}
                            onChange={(e) => setVisibleCols((prev) => ({ ...prev, [c.key]: e.target.checked }))}
                          />
                          <span>{c.label}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                {/* Filter Popover */}
                <div className="relative" data-popover>
                  <button
                    onClick={() => {
                      setFilterOpen((v) => !v);
                      setColsOpen(false);
                      setToolbarMoreOpen(false);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      hasActiveFilters ? "border-[#fc5e6a] bg-[#fee1e3]/40 text-[#fc5e6a]" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <span className="material-icons-outlined !text-sm">filter_alt</span>
                    Filter
                  </button>
                  {filterOpen && (
                    <div className="absolute left-0 top-full z-30 mt-1.5 w-80 rounded-xl border border-gray-200 bg-white p-3.5 shadow-xl text-xs space-y-3">
                      <div>
                        <div className="mb-1.5 font-semibold text-gray-600">Status</div>
                        <div className="flex flex-wrap gap-1.5">
                          {QUOTATION_STATUSES.map((st) => {
                            const selected = statusFilters.includes(st);
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  setStatusFilters((prev) => (selected ? prev.filter((s) => s !== st) : [...prev, st]))
                                }
                                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                                  selected ? "border-[#fc5e6a] bg-[#fee1e3] text-[#fc5e6a]" : "border-gray-200 bg-gray-50 text-gray-700"
                                }`}
                              >
                                {st}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="font-semibold text-gray-600">Author</label>
                          <select
                            value={authorFilter}
                            onChange={(e) => setAuthorFilter(e.target.value)}
                            className="mt-1 w-full rounded-lg border px-2 py-1.5"
                          >
                            <option value="">All Authors</option>
                            {uniqueAuthors.map((a) => (
                              <option key={a.id} value={String(a.id)}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="font-semibold text-gray-600">Source</label>
                          <select
                            value={sourceTypeFilter}
                            onChange={(e) => setSourceTypeFilter(e.target.value)}
                            className="mt-1 w-full rounded-lg border px-2 py-1.5"
                          >
                            <option value="">All Sources</option>
                            <option value="Leads">Leads</option>
                            <option value="Projects">Projects</option>
                          </select>
                        </div>
                      </div>

                      <label className="flex cursor-pointer items-center gap-2 font-medium text-gray-700">
                        <input type="checkbox" checked={starredOnly} onChange={(e) => setStarredOnly(e.target.checked)} />
                        Starred only
                      </label>

                      <div className="flex justify-between border-t pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setStatusFilters([]);
                            setAuthorFilter("");
                            setSourceTypeFilter("");
                            setStarredOnly(false);
                          }}
                          className="text-gray-500 hover:underline"
                        >
                          Reset
                        </button>
                        <button type="button" onClick={() => setFilterOpen(false)} className="btn-primary px-3 py-1">
                          Apply
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <span className="material-icons-outlined absolute left-2.5 top-1/2 -translate-y-1/2 !text-sm text-gray-400">search</span>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="by quotation name, MAK ref, project/lead"
                    className="w-64 rounded-lg border border-gray-200 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-[#fc5e6a] focus:outline-none"
                  />
                </div>

                {canAddEdit && (
                  <button onClick={openCreateModal} className="btn-primary px-4 py-1.5 text-xs">
                    + Create Quotation
                  </button>
                )}

                <div className="relative" data-popover>
                  <button
                    onClick={() => {
                      setToolbarMoreOpen((v) => !v);
                      setColsOpen(false);
                      setFilterOpen(false);
                    }}
                    className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-600 hover:bg-gray-50"
                    title="More actions"
                  >
                    <span className="material-icons !text-base">more_vert</span>
                  </button>
                  {toolbarMoreOpen && (
                    <div className="absolute right-0 top-full z-30 mt-1.5 w-48 rounded-xl border border-gray-200 bg-white py-1 shadow-lg text-xs">
                      <button
                        onClick={() => {
                          setToolbarMoreOpen(false);
                          setTab("Master Data");
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-gray-50"
                      >
                        <span className="material-icons-outlined !text-sm text-gray-500">inventory_2</span>
                        Open Master Data
                      </button>
                      <button
                        onClick={() => {
                          setToolbarMoreOpen(false);
                          exportCsvSummary();
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-gray-50"
                      >
                        <span className="material-icons-outlined !text-sm text-gray-500">download</span>
                        Export Summary CSV
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Selected Filters Inline Bar */}
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-2 text-[11px]">
                <span className="font-semibold text-gray-500">Selected Filters:</span>
                {statusFilters.map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilters((prev) => prev.filter((s) => s !== st))}
                    className="inline-flex items-center gap-1 rounded-full bg-[#fee1e3] px-2.5 py-0.5 font-semibold text-[#fc5e6a]"
                  >
                    {st} ×
                  </button>
                ))}
                {authorFilter && (
                  <button
                    onClick={() => setAuthorFilter("")}
                    className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700"
                  >
                    Author: {uniqueAuthors.find((a) => String(a.id) === authorFilter)?.name || authorFilter} ×
                  </button>
                )}
                {sourceTypeFilter && (
                  <button
                    onClick={() => setSourceTypeFilter("")}
                    className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 font-semibold text-purple-700"
                  >
                    Source: {sourceTypeFilter} ×
                  </button>
                )}
                {starredOnly && (
                  <button
                    onClick={() => setStarredOnly(false)}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-700"
                  >
                    Starred only ×
                  </button>
                )}
                {search.trim() && (
                  <button
                    onClick={() => setSearch("")}
                    className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-0.5 font-semibold text-gray-700"
                  >
                    Search: "{search.trim()}" ×
                  </button>
                )}
                <button
                  onClick={() => {
                    setStatusFilters([]);
                    setAuthorFilter("");
                    setSourceTypeFilter("");
                    setStarredOnly(false);
                    setSearch("");
                    if (hasSourceParam) clearUrlParamKeys(["sourceType", "sourceId"]);
                  }}
                  className="ml-1 font-semibold text-gray-500 hover:text-gray-800 hover:underline"
                >
                  Clear all
                </button>
              </div>
            )}
          </div>

          {/* Quotations Table */}
          <div className="card-surface overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[#f8f8fa] text-gray-600">
                <tr>
                  <th className="p-3 font-semibold">#</th>
                  <th className="p-3 font-semibold">Project/Lead</th>
                  <th className="p-3 font-semibold">Quotation name</th>
                  {visibleCols.ver && <th className="p-3 font-semibold">Ver</th>}
                  {visibleCols.items && <th className="p-3 font-semibold">Amount / Items</th>}
                  {visibleCols.state && <th className="p-3 font-semibold">State</th>}
                  <th className="p-3 font-semibold">Action</th>
                  {visibleCols.activity && <th className="p-3 font-semibold">Activity</th>}
                </tr>
              </thead>
              <tbody>
                {filteredQuotes.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-gray-400">
                      {quotesLoading ? "Loading quotations..." : "No quotations match the current view."}
                    </td>
                  </tr>
                ) : (
                  filteredQuotes.map((q, idx) => {
                    const sourceLink = q.sourceType === "Leads" && q.sourceId ? `/leadConfig/${q.sourceId}` : "/projects";
                    const itemCount = Array.isArray(q.items) ? q.items.length : 0;
                    const authorInitials = getInitials(q.authorName);

                    return (
                      <tr key={q.id} className="border-b last:border-b-0 hover:bg-[#f8f8fa]/70">
                        <td className="p-3 font-medium text-gray-500">{idx + 1}</td>

                        {/* Project/Lead */}
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <div>
                              <div className="font-semibold text-[#1d1b20]">{q.sourceName || "Unlinked"}</div>
                              <div className="text-[11px] text-gray-500">{q.sourceType || "Leads"}</div>
                            </div>
                            <Link
                              to={sourceLink}
                              className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-[#fc5e6a]"
                              title={`Open ${q.sourceType === "Leads" ? "Lead" : "Projects"}`}
                            >
                              <span className="material-icons-outlined !text-sm">open_in_new</span>
                            </Link>
                          </div>
                        </td>

                        {/* Quotation name + MAK ref + Star + 3-dot menu */}
                        <td className="p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <span className="material-icons-outlined mt-0.5 !text-base text-[#007aff]">description</span>
                              <div>
                                <button
                                  onClick={() => setActiveQuote(q)}
                                  className="text-left font-semibold text-[#1d1b20] hover:text-[#fc5e6a] hover:underline"
                                >
                                  {q.name}
                                </button>
                                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-gray-500">
                                  <span>{q.referenceNumber}</span>
                                  {q.pricingMode === "estimate" && (
                                    <span className="rounded bg-emerald-50 px-1.5 py-0.2 font-sans text-[10px] font-semibold text-emerald-700">
                                      BOQ
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0" data-popover>
                              <button
                                onClick={() => toggleStar(q)}
                                className="rounded p-1 hover:bg-gray-100"
                                title={q.isStarred ? "Unstar quotation" : "Star quotation"}
                              >
                                <span className={`material-icons !text-base ${q.isStarred ? "text-amber-500" : "text-gray-300"}`}>
                                  {q.isStarred ? "star" : "star_border"}
                                </span>
                              </button>

                              <div className="relative">
                                <button
                                  onClick={() => setRowMenuId(rowMenuId === q.id ? null : q.id)}
                                  className="rounded p-1 text-gray-500 hover:bg-gray-100"
                                  title="Quotation actions"
                                >
                                  <span className="material-icons !text-base">more_vert</span>
                                </button>
                                {rowMenuId === q.id && (
                                  <div className="absolute right-0 top-full z-30 mt-1 w-52 rounded-xl border border-gray-200 bg-white py-1 shadow-xl text-xs">
                                    <button
                                      onClick={() => {
                                        setRowMenuId(null);
                                        setActiveQuote(q);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50"
                                    >
                                      <span className="material-icons-outlined !text-sm text-blue-600">edit_note</span>
                                      Open Estimate Builder
                                    </button>
                                    <button
                                      onClick={() => {
                                        setRowMenuId(null);
                                        cloneVersion(q);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50"
                                    >
                                      <span className="material-icons-outlined !text-sm text-gray-600">content_copy</span>
                                      Clone New Version
                                    </button>
                                    <button
                                      onClick={() => {
                                        setRowMenuId(null);
                                        updateQuoteStatus(q, "In Review");
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50"
                                    >
                                      <span className="material-icons-outlined !text-sm text-amber-600">send</span>
                                      Submit for Approval
                                    </button>
                                    <button
                                      onClick={() => {
                                        setRowMenuId(null);
                                        shareWithClient(q);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50"
                                    >
                                      <span className="material-icons-outlined !text-sm text-indigo-600">share</span>
                                      Share with Client
                                    </button>
                                    <button
                                      onClick={() => {
                                        setRowMenuId(null);
                                        updateQuoteStatus(q, "Accepted By Client");
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50"
                                    >
                                      <span className="material-icons-outlined !text-sm text-emerald-600">check_circle</span>
                                      Mark Accepted By Client
                                    </button>
                                    <button
                                      onClick={() => {
                                        setRowMenuId(null);
                                        updateQuoteStatus(q, "Rejected By Client");
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50"
                                    >
                                      <span className="material-icons-outlined !text-sm text-rose-600">cancel</span>
                                      Mark Rejected By Client
                                    </button>
                                    <button
                                      onClick={() => {
                                        setRowMenuId(null);
                                        exportQuoteExcel(q);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50"
                                    >
                                      <span className="material-icons-outlined !text-sm text-emerald-700">table_view</span>
                                      Download Excel (.xlsx)
                                    </button>
                                    <button
                                      onClick={() => {
                                        setRowMenuId(null);
                                        printQuotePdf(q);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50"
                                    >
                                      <span className="material-icons-outlined !text-sm text-rose-600">picture_as_pdf</span>
                                      Print / Save Quote PDF
                                    </button>
                                    <button
                                      onClick={() => {
                                        setRowMenuId(null);
                                        updateQuoteStatus(q, "Discarded");
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50"
                                    >
                                      <span className="material-icons-outlined !text-sm text-gray-500">block</span>
                                      Discard
                                    </button>
                                    {canDelete && (
                                      <button
                                        onClick={() => {
                                          setRowMenuId(null);
                                          deleteQuote(q);
                                        }}
                                        className="flex w-full items-center gap-2 border-t border-gray-100 px-3 py-1.5 text-left text-red-600 hover:bg-red-50"
                                      >
                                        <span className="material-icons-outlined !text-sm">delete</span>
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Ver */}
                        {visibleCols.ver && (
                          <td className="p-3">
                            <button
                              onClick={() => cloneVersion(q)}
                              className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] font-semibold text-gray-700 hover:border-[#fc5e6a] hover:bg-[#fee1e3]/40 hover:text-[#fc5e6a]"
                              title="Click to clone new version"
                            >
                              ver {q.version || 1}
                            </button>
                          </td>
                        )}

                        {/* Amount / Items */}
                        {visibleCols.items && (
                          <td className="p-3">
                            <div className="font-bold text-[#1d1b20]">{formatCompactINR(q.totalAmount)}</div>
                            <div className="text-[11px] text-gray-500">{itemCount} Items</div>
                          </td>
                        )}

                        {/* State */}
                        {visibleCols.state && (
                          <td className="p-3">
                            <div className="flex flex-col items-start gap-1">
                              <StatusBadge label={q.status} color={STATUS_BADGE_COLORS[q.status] || "#E6E6E6"} />
                              <select
                                value={q.status}
                                onChange={(e) => updateQuoteStatus(q, e.target.value)}
                                className="rounded border border-gray-200 bg-white px-1.5 py-0.5 text-[11px] text-gray-600"
                              >
                                {QUOTATION_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                        )}

                        {/* Action */}
                        <td className="p-3">
                          {q.status === "Accepted By Client" ? (
                            <button
                              onClick={() => createContract(q)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#22c55e] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#16a34a]"
                            >
                              <span className="material-icons-outlined !text-sm">handshake</span>
                              Create Contract
                            </button>
                          ) : tab === "Approvals" && q.status === "In Review" && canApprove ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => updateQuoteStatus(q, "Internally Approved")}
                                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => updateQuoteStatus(q, "Changes Requested")}
                                className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                Reject
                              </button>
                            </div>
                          ) : q.status === "Contract Created" ? (
                            <Link
                              to="/projects"
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              View Contract
                            </Link>
                          ) : (
                            <button
                              onClick={() => shareWithClient(q)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#fc5e6a] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#fc5e6a] hover:bg-[#fee1e3]/40"
                            >
                              Share with Client
                            </button>
                          )}
                        </td>

                        {/* Activity */}
                        {visibleCols.activity && (
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <div
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e0e7ff] text-[10px] font-bold text-[#3730a3]"
                                title={q.authorName || "Author"}
                              >
                                {authorInitials}
                              </div>
                              <div className="text-[11px] leading-tight text-gray-500">
                                <div>Created: {formatShortDate(q.createdAt)}</div>
                                <div>Updated: {formatShortDate(q.updatedAt || q.stageChangedAt || q.createdAt)}</div>
                              </div>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MASTER DATA TAB */}
      {tab === "Master Data" && (
        <div className="space-y-4">
          {/* Role Banner + Top Controls */}
          <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[#1d1b20]">BOQ Master Data Catalog ({filteredMaster.length})</h2>
              {!isAdmin && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-semibold text-amber-800">
                  <span className="material-icons-outlined !text-sm">lock</span>
                  Master Data Editing Restricted to Admin
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAdmin ? (
                <button onClick={openAddMasterModal} className="btn-primary px-4 py-1.5 text-xs">
                  + Add BOQ Item
                </button>
              ) : (
                <button onClick={() => setReqModalOpen(true)} className="btn-primary px-4 py-1.5 text-xs">
                  + Request New BOQ Item for MasterData
                </button>
              )}
            </div>
          </div>

          {/* Admin: Pending Custom Item Requests Panel */}
          {isAdmin && (
            <div className="card-surface border-amber-200 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#1d1b20]">
                  <span className="material-icons-outlined !text-lg text-amber-600">pending_actions</span>
                  Pending Custom Item Requests ({pendingMasterRequests.length})
                </h3>
              </div>
              {pendingMasterRequests.length === 0 ? (
                <div className="text-xs text-gray-500">No pending custom BOQ item requests from salespersons.</div>
              ) : (
                <div className="space-y-2">
                  {pendingMasterRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold text-[#1d1b20]">
                          {req.itemName}{" "}
                          <span className="ml-1 rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                            {req.itemType || "General"} · {req.pricingType}
                          </span>
                        </div>
                        <div className="text-[11px] text-gray-600">{req.specification || "No specification"}</div>
                        <div className="text-[11px] text-gray-500">
                          Requested by <strong>{req.requestedByName || "Sales"}</strong> · Rate: {formatINR(req.rate)} · Fixed: {formatINR(req.fixedAmount)}
                          {req.reason ? ` · Reason: "${req.reason}"` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openApproveRequest(req)}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                        >
                          Approve &amp; Add to MasterData
                        </button>
                        <button
                          onClick={() => {
                            setRejectReqModal(req);
                            setRejectNote("");
                          }}
                          className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Non-Admin: My Submitted Requests Status List */}
          {!isAdmin && (
            <div className="card-surface p-4">
              <h3 className="mb-2.5 text-sm font-bold text-[#1d1b20]">My Submitted Requests ({normalizedRequests.length})</h3>
              {normalizedRequests.length === 0 ? (
                <div className="text-xs text-gray-500">You haven't requested any new MasterData BOQ items yet.</div>
              ) : (
                <div className="space-y-2">
                  {normalizedRequests.map((req) => (
                    <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#ececec] bg-[#fafafa] px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-[#1d1b20]">{req.itemName}</span>{" "}
                        <span className="text-gray-500">({req.itemType} · {req.pricingType} · {formatINR(req.rate || req.fixedAmount)})</span>
                        {req.reviewNote && <div className="text-[11px] text-gray-500">Admin note: {req.reviewNote}</div>}
                      </div>
                      <StatusBadge
                        label={req.status}
                        color={req.status === "Approved" ? "#D1FAE5" : req.status === "Rejected" ? "#FEE2E2" : "#FEF3C7"}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Search & Filters */}
          <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <span className="material-icons-outlined absolute left-2.5 top-1/2 -translate-y-1/2 !text-sm text-gray-400">search</span>
                <input
                  value={mdSearch}
                  onChange={(e) => {
                    setMdSearch(e.target.value);
                    setMdPage(1);
                  }}
                  placeholder="Search item, category, specification..."
                  className="w-64 rounded-lg border border-gray-200 pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
              <select
                value={mdCategory}
                onChange={(e) => {
                  setMdCategory(e.target.value);
                  setMdPage(1);
                }}
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs"
              >
                <option value="">All Categories</option>
                {masterCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                value={mdPricingType}
                onChange={(e) => {
                  setMdPricingType(e.target.value);
                  setMdPage(1);
                }}
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs"
              >
                <option value="">All Pricing Types</option>
                {PRICING_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs text-gray-600">
              <span>
                Showing {pagedMaster.length} of {filteredMaster.length}
              </span>
              <button
                onClick={() => setMdShowAll((v) => !v)}
                className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 font-semibold hover:bg-gray-50"
              >
                {mdShowAll ? "Paginate (50)" : "Show All"}
              </button>
            </div>
          </div>

          {/* Master Data Table */}
          <div className="card-surface overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[#f8f8fa] text-gray-600">
                <tr>
                  <th className="p-2.5 font-semibold">#</th>
                  <th className="p-2.5 font-semibold">Item Name</th>
                  <th className="p-2.5 font-semibold">Category / Type</th>
                  <th className="p-2.5 font-semibold">Specification</th>
                  <th className="p-2.5 font-semibold">Default Qty</th>
                  <th className="p-2.5 font-semibold">Pricing Type</th>
                  <th className="p-2.5 font-semibold">Rate</th>
                  <th className="p-2.5 font-semibold">Fixed Amount</th>
                  {isAdmin && <th className="p-2.5 font-semibold">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {pagedMaster.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 9 : 8} className="p-8 text-center text-gray-400">
                      No Master Data BOQ items match the filter.
                    </td>
                  </tr>
                ) : (
                  pagedMaster.map((m, idx) => (
                    <tr key={m.id} className={`border-b last:border-b-0 hover:bg-[#f8f8fa] ${!m.isActive ? "opacity-50" : ""}`}>
                      <td className="p-2.5 text-gray-500">{(mdShowAll ? 0 : (mdPage - 1) * mdPageSize) + idx + 1}</td>
                      <td className="p-2.5 font-semibold text-[#1d1b20]">{m.itemName}</td>
                      <td className="p-2.5">{m.itemType}</td>
                      <td className="p-2.5 max-w-xs text-gray-600">{m.specification}</td>
                      <td className="p-2.5">{m.defaultQty}</td>
                      <td className="p-2.5">
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-700">
                          {m.pricingType}
                        </span>
                      </td>
                      <td className="p-2.5 font-medium">{formatINR(m.rate)}</td>
                      <td className="p-2.5 font-medium">{formatINR(m.fixedAmount)}</td>
                      {isAdmin && (
                        <td className="p-2.5">
                          <div className="flex items-center gap-2">
                            <button onClick={() => openEditMasterModal(m)} className="font-semibold text-[#007aff] hover:underline">
                              Edit
                            </button>
                            <button onClick={() => deleteMasterItem(m)} className="font-semibold text-red-600 hover:underline">
                              Delete
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {!mdShowAll && mdTotalPages > 1 && (
              <div className="flex items-center justify-between border-t bg-[#fafafa] px-4 py-2.5 text-xs">
                <span>
                  Page {mdPage} of {mdTotalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={mdPage <= 1}
                    onClick={() => setMdPage((p) => Math.max(1, p - 1))}
                    className="rounded border bg-white px-3 py-1 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    disabled={mdPage >= mdTotalPages}
                    onClick={() => setMdPage((p) => Math.min(mdTotalPages, p + 1))}
                    className="rounded border bg-white px-3 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE QUOTATION MODAL */}
      <Modal open={createOpen} title="Create Quotation" onClose={closeCreateModal} widthClass="max-w-lg">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold">Quotation Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., 2 BHK Modular & Turnkey Estimate"
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold">Quotation Mode</label>
              <select
                value={form.pricing_mode}
                onChange={(e) => setForm({ ...form, pricing_mode: e.target.value as "estimate" | "legacy" })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              >
                <option value="estimate">Estimate BOQ (Standard_Estimate)</option>
                <option value="legacy">Standard GST (18%)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold">Property Type</label>
              <select
                value={form.property_type}
                onChange={(e) => {
                  const pt = e.target.value;
                  setForm((f) => ({
                    ...f,
                    property_type: pt,
                    room_template: templateTouched
                      ? f.room_template
                      : pt === "2 BHK"
                        ? "2bhk"
                        : pt === "3 BHK"
                          ? "3bhk"
                          : "default"
                  }));
                }}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              >
                {PROPERTY_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold">Category</label>
              <select
                value={form.quotation_type}
                onChange={(e) => setForm({ ...form, quotation_type: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              >
                <option value="Regular">Regular</option>
                <option value="Modular">Modular</option>
              </select>
            </div>
            <div>
              <label className="font-semibold">Reference Number *</label>
              <input
                required
                value={form.reference_number}
                onChange={(e) => setForm({ ...form, reference_number: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2 font-mono"
              />
            </div>
          </div>

          {/* Link to Lead or Project */}
          <div className="rounded-xl border border-gray-200 bg-[#fafafa] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Link to</label>
              <div className="inline-flex rounded-lg border bg-white p-0.5">
                {(["Leads", "Projects"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      const nextList = st === "Projects" ? projects : leads;
                      setForm((f) => ({ ...f, source_type: st, source_id: nextList[0]?.id || 0 }));
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      form.source_type === st ? "bg-[#fc5e6a] text-white" : "text-gray-600"
                    }`}
                  >
                    {st === "Leads" ? "Lead" : "Project"}
                  </button>
                ))}
              </div>
            </div>
            <input
              value={sourceSearch}
              onChange={(e) => setSourceSearch(e.target.value)}
              placeholder={`Search ${form.source_type === "Leads" ? "lead" : "project"}...`}
              className="w-full rounded-lg border bg-white px-3 py-1.5"
            />
            <select
              value={form.source_id}
              onChange={(e) => setForm({ ...form, source_id: Number(e.target.value) })}
              className="w-full rounded-lg border bg-white px-3 py-2"
            >
              {sourceOptions.length === 0 && <option value={0}>No matching records</option>}
              {sourceOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {form.source_type === "Projects"
                    ? `${item.projectName || item.clientName} (${item.clientName || "Project"})`
                    : `${item.clientName} (${item.projectName || item.phone || `Lead #${item.id}`})`}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold">Room / Template Setup</label>
            <div className="grid grid-cols-1 gap-1.5">
              {ROOM_TEMPLATE_OPTIONS.map((opt) => {
                const selected = form.room_template === opt.key;
                return (
                  <label
                    key={opt.key}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 transition ${
                      selected
                        ? "border-emerald-400 bg-emerald-50/70 text-emerald-950"
                        : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="room_template"
                      value={opt.key}
                      checked={selected}
                      onChange={() => {
                        setTemplateTouched(true);
                        setForm((f) => ({ ...f, room_template: opt.key }));
                      }}
                      className="mt-0.5 accent-emerald-600"
                    />
                    <div className="leading-snug">
                      <div className="font-semibold">{opt.label}</div>
                      <div className="text-[11px] text-gray-500">{opt.hint}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={closeCreateModal} className="rounded-lg border px-4 py-2 font-semibold text-gray-600">
              Cancel
            </button>
            <button type="submit" disabled={createSubmitting} className="btn-primary px-5 py-2">
              {createSubmitting ? "Creating..." : "Create & Open Builder"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ADMIN ADD/EDIT MASTER DATA MODAL */}
      <Modal
        open={masterModalOpen}
        title={editingMasterId ? "Edit Master BOQ Item" : "Add Master BOQ Item"}
        onClose={() => setMasterModalOpen(false)}
      >
        <form onSubmit={saveMasterItem} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold">Item Name *</label>
            <input
              required
              value={masterForm.item_name}
              onChange={(e) => setMasterForm({ ...masterForm, item_name: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold">Category / Type *</label>
              <input
                required
                value={masterForm.item_type}
                onChange={(e) => setMasterForm({ ...masterForm, item_type: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Pricing Type</label>
              <select
                value={masterForm.pricing_type}
                onChange={(e) => setMasterForm({ ...masterForm, pricing_type: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              >
                {PRICING_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="font-semibold">Specification</label>
            <textarea
              rows={2}
              value={masterForm.specification}
              onChange={(e) => setMasterForm({ ...masterForm, specification: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold">Default Qty</label>
              <input
                type="number"
                step="any"
                value={masterForm.default_qty}
                onChange={(e) => setMasterForm({ ...masterForm, default_qty: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Rate (₹)</label>
              <input
                type="number"
                step="any"
                value={masterForm.rate}
                onChange={(e) => setMasterForm({ ...masterForm, rate: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Fixed Amount (₹)</label>
              <input
                type="number"
                step="any"
                value={masterForm.fixed_amount}
                onChange={(e) => setMasterForm({ ...masterForm, fixed_amount: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={masterForm.is_active}
              onChange={(e) => setMasterForm({ ...masterForm, is_active: e.target.checked })}
            />
            Active in Catalog
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMasterModalOpen(false)} className="px-4 py-2">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2">
              Save
            </button>
          </div>
        </form>
      </Modal>

      {/* SALES: REQUEST NEW MASTERDATA ITEM MODAL */}
      <Modal open={reqModalOpen} title="Request New BOQ Item for MasterData" onClose={() => setReqModalOpen(false)}>
        <form onSubmit={submitMasterRequest} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold">Item Name *</label>
            <input
              required
              value={reqForm.item_name}
              onChange={(e) => setReqForm({ ...reqForm, item_name: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold">Category / Type *</label>
              <input
                required
                value={reqForm.item_type}
                onChange={(e) => setReqForm({ ...reqForm, item_type: e.target.value })}
                placeholder="e.g. Carpentry, Civil, Modular"
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Pricing Type</label>
              <select
                value={reqForm.pricing_type}
                onChange={(e) => setReqForm({ ...reqForm, pricing_type: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              >
                {PRICING_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="font-semibold">Specification</label>
            <textarea
              rows={2}
              value={reqForm.specification}
              onChange={(e) => setReqForm({ ...reqForm, specification: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold">Default Qty</label>
              <input
                type="number"
                step="any"
                value={reqForm.default_qty}
                onChange={(e) => setReqForm({ ...reqForm, default_qty: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Rate (₹)</label>
              <input
                type="number"
                step="any"
                value={reqForm.rate}
                onChange={(e) => setReqForm({ ...reqForm, rate: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Fixed Amount (₹)</label>
              <input
                type="number"
                step="any"
                value={reqForm.fixed_amount}
                onChange={(e) => setReqForm({ ...reqForm, fixed_amount: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="font-semibold">Reason / Justification</label>
            <input
              value={reqForm.reason}
              onChange={(e) => setReqForm({ ...reqForm, reason: e.target.value })}
              placeholder="Why should this be added to Master Data?"
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReqModalOpen(false)} className="px-4 py-2">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2">
              Submit Request
            </button>
          </div>
        </form>
      </Modal>

      {/* ADMIN APPROVE REQUEST MODAL (WITH OPTIONAL RATE/SPEC EDIT) */}
      <Modal
        open={!!approveReqModal}
        title="Approve & Add to MasterData"
        onClose={() => setApproveReqModal(null)}
      >
        <form onSubmit={confirmApproveRequest} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold">Item Name *</label>
            <input
              required
              value={approveForm.item_name}
              onChange={(e) => setApproveForm({ ...approveForm, item_name: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold">Category / Type *</label>
              <input
                required
                value={approveForm.item_type}
                onChange={(e) => setApproveForm({ ...approveForm, item_type: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Pricing Type</label>
              <select
                value={approveForm.pricing_type}
                onChange={(e) => setApproveForm({ ...approveForm, pricing_type: e.target.value })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              >
                {PRICING_TYPES.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="font-semibold">Specification</label>
            <textarea
              rows={2}
              value={approveForm.specification}
              onChange={(e) => setApproveForm({ ...approveForm, specification: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold">Default Qty</label>
              <input
                type="number"
                step="any"
                value={approveForm.default_qty}
                onChange={(e) => setApproveForm({ ...approveForm, default_qty: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Rate (₹)</label>
              <input
                type="number"
                step="any"
                value={approveForm.rate}
                onChange={(e) => setApproveForm({ ...approveForm, rate: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Fixed Amount (₹)</label>
              <input
                type="number"
                step="any"
                value={approveForm.fixed_amount}
                onChange={(e) => setApproveForm({ ...approveForm, fixed_amount: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="font-semibold">Review Note (optional)</label>
            <input
              value={approveForm.review_note}
              onChange={(e) => setApproveForm({ ...approveForm, review_note: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApproveReqModal(null)} className="px-4 py-2">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-emerald-600 px-5 py-2 font-semibold text-white hover:bg-emerald-700">
              Approve &amp; Add
            </button>
          </div>
        </form>
      </Modal>

      {/* ADMIN REJECT REQUEST MODAL */}
      <Modal open={!!rejectReqModal} title="Reject BOQ Item Request" onClose={() => setRejectReqModal(null)} widthClass="max-w-md">
        <form onSubmit={confirmRejectRequest} className="space-y-3 text-xs">
          <div className="text-gray-600">
            Reject request for <strong>{rejectReqModal?.itemName}</strong>?
          </div>
          <div>
            <label className="font-semibold">Rejection Note</label>
            <textarea
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Explain why this item was rejected..."
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRejectReqModal(null)} className="px-4 py-2">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-rose-600 px-5 py-2 font-semibold text-white hover:bg-rose-700">
              Confirm Reject
            </button>
          </div>
        </form>
      </Modal>

      {/* QUOTATION ESTIMATE BUILDER */}
      {activeQuote && (
        <QuotationEstimateBuilder
          quotationId={activeQuote.id}
          initialQuote={activeQuote}
          masterItems={masterItems}
          isAdmin={isAdmin}
          onClose={closeEstimateBuilder}
          onSaved={async (updatedQuote) => {
            if (updatedQuote?.id) {
              setActiveQuote(updatedQuote);
              setQuotes((prev) => prev.map((q) => (q.id === updatedQuote.id ? updatedQuote : q)));
            }
            await Promise.all([loadListings(), loadSummary(summaryPeriod, summaryAuthorId)]);
          }}
          onMasterChanged={loadMasterData}
        />
      )}
    </div>
  );
}

export function CommunicationPage({ channel }: { channel: "hzylochat" | "whatsapp" }) {
  const { user, refreshUnreads } = useAuth();
  const [threads, setThreads] = useState<any[]>([]);
  const [activeThread, setActiveThread] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const wsRef = useRef<WebSocket | null>(null);

  const loadThreads = async () => {
    const list = await api<any[]>(`/coreapi/chat/threads?channel=${channel}`);
    setThreads(list);
    if (list.length > 0 && !activeThread) {
      selectThread(list[0]);
    }
  };

  const selectThread = async (t: any) => {
    setActiveThread(t);
    const msgs = await api<any[]>(`/coreapi/chat/threads/${t.id}/messages`);
    setMessages(msgs);
    await refreshUnreads();
  };

  useEffect(() => {
    setActiveThread(null);
    loadThreads();
  }, [channel]);

  useEffect(() => {
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${window.location.host}/ws/chat`);
    ws.onmessage = (ev) => {
      try {
        const pkt = JSON.parse(ev.data);
        if (pkt.type === "message" && activeThread && pkt.message.threadId === activeThread.id) {
          setMessages((prev) => (prev.some((m) => m.id === pkt.message.id) ? prev : [...prev, pkt.message]));
        }
      } catch {}
    };
    wsRef.current = ws;
    return () => ws.close();
  }, [activeThread?.id]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !activeThread) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ threadId: activeThread.id, body: draft, senderName: user?.name || "Team" }));
    } else {
      const m = await api(`/coreapi/chat/threads/${activeThread.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: draft })
      });
      setMessages((prev) => [...prev, m]);
    }
    setDraft("");
  };

  const body = (
    <div className="card-surface grid h-[calc(100vh-140px)] overflow-hidden md:grid-cols-12">
      <div className="border-r border-[#ececec] p-3 md:col-span-4 flex flex-col">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold text-sm">{channel === "hzylochat" ? "Hzylo Chat" : "WhatsApp Business"}</h2>
        </div>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations..." className="mb-3 rounded-lg border px-3 py-1.5 text-xs" />
        <div className="flex-1 space-y-1.5 overflow-y-auto">
          {threads
            .filter((t) => t.title.toLowerCase().includes(search.toLowerCase()))
            .map((t) => (
              <div
                key={t.id}
                onClick={() => selectThread(t)}
                className={`cursor-pointer rounded-lg p-2.5 text-xs ${
                  activeThread?.id === t.id ? "bg-[#fee1e3] text-[#1d1b20]" : "hover:bg-[#f8f8fa]"
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span className="truncate">{t.title}</span>
                  {t.unreadCount > 0 && (
                    <span className="rounded-full bg-[#007aff] px-1.5 text-[10px] text-white">{t.unreadCount}</span>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-gray-500">Stage: {t.stage}</div>
              </div>
            ))}
        </div>
      </div>

      <div className="flex flex-col md:col-span-8">
        {activeThread ? (
          <>
            <div className="border-b border-[#ececec] px-5 py-3">
              <div className="font-semibold text-sm">{activeThread.title}</div>
              <div className="text-[11px] text-gray-500">Chat with your team and clients (Real-time WebSocket)</div>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto bg-[#f8f8fa] p-4">
              {messages.map((m) => (
                <div key={m.id} className={`flex flex-col ${m.senderType === "team" ? "items-end" : "items-start"}`}>
                  <div className={`max-w-md rounded-xl px-3.5 py-2 text-xs shadow-sm ${m.senderType === "team" ? "bg-[#fc5e6a] text-white" : "bg-white"}`}>
                    <div className="mb-0.5 text-[10px] opacity-80">{m.senderName}</div>
                    <div>{m.body}</div>
                  </div>
                </div>
              ))}
            </div>
            <form onSubmit={send} className="flex gap-2 border-t border-[#ececec] bg-white p-3">
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type a message..." className="flex-1 rounded-lg border px-3 py-2 text-xs" />
              <button type="submit" className="btn-primary px-5 py-2 text-xs">Send</button>
            </form>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center text-xs text-gray-400">Select a conversation</div>
        )}
      </div>
    </div>
  );

  if (channel === "whatsapp") {
    return (
      <PlanGate
        requiredPlan="Enterprise"
        featureTitle="Unlock WhatsApp Integration"
        subtitle="Connect your business WhatsApp number, trigger template alerts, and chat with leads in one inbox."
        bullets={["Shared Team Inbox", "Template Campaigns", "AI Lead Replies", "Project Updates"]}
      >
        {body}
      </PlanGate>
    );
  }
  return body;
}
