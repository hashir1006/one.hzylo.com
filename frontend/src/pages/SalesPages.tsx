import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, downloadFile, formatINR } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ChartCard, Modal, StatusBadge } from "../components/ui";
import {
  FollowUpCreateModal,
  FollowUpDetailsModal,
  MarkAsDoneModal,
  RescheduleFollowUpModal,
  emitFollowUpsChanged
} from "../components/FollowUpModals";

// --- Shared Date & Export Helpers ---
function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, delta: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  return d;
}

function exportCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const LEAD_MODULES = [
  { key: "summary", label: "Summary", icon: "dashboard" },
  { key: "details", label: "Details", icon: "person_outline" },
  { key: "notes", label: "Notes", icon: "sticky_note_2" },
  { key: "quotation", label: "Quotation 2.0", icon: "request_quote" },
  { key: "inspirations", label: "Inspirations", icon: "palette" },
  { key: "documents", label: "Documents", icon: "folder_open" },
  { key: "plan", label: "Project Plan", icon: "task_alt" },
  { key: "finance", label: "Finance Plan", icon: "account_balance_wallet" },
  { key: "communication", label: "Communication", icon: "forum" }
] as const;

type ColumnKey =
  | "id"
  | "clientName"
  | "status"
  | "phone"
  | "email"
  | "projectName"
  | "assignedTo"
  | "budget"
  | "followUp"
  | "description"
  | "latestRemark"
  | "source"
  | "createdAt"
  | "updatedAt"
  | "rating"
  | "location";

const ALL_COLUMNS: { key: ColumnKey; label: string; defaultAll: boolean; defaultWs: boolean }[] = [
  { key: "id", label: "ID", defaultAll: true, defaultWs: true },
  { key: "clientName", label: "Client Name", defaultAll: true, defaultWs: true },
  { key: "status", label: "Status", defaultAll: true, defaultWs: true },
  { key: "phone", label: "Phone", defaultAll: true, defaultWs: true },
  { key: "email", label: "Email", defaultAll: false, defaultWs: true },
  { key: "projectName", label: "Project Name", defaultAll: true, defaultWs: true },
  { key: "assignedTo", label: "Assigned To", defaultAll: true, defaultWs: true },
  { key: "budget", label: "Budget", defaultAll: false, defaultWs: true },
  { key: "followUp", label: "Follow Up", defaultAll: true, defaultWs: true },
  { key: "description", label: "Description", defaultAll: true, defaultWs: true },
  { key: "latestRemark", label: "Latest Remark", defaultAll: true, defaultWs: true },
  { key: "source", label: "Source", defaultAll: true, defaultWs: true },
  { key: "createdAt", label: "Created Date", defaultAll: false, defaultWs: false },
  { key: "updatedAt", label: "Last Update Date", defaultAll: false, defaultWs: false },
  { key: "rating", label: "Rating", defaultAll: false, defaultWs: false },
  { key: "location", label: "Location", defaultAll: false, defaultWs: false }
];

type DynamicFilterKey =
  | "assignedTo"
  | "salesOwner"
  | "createdRange"
  | "updatedRange"
  | "source"
  | "projectType"
  | "scope"
  | "budget"
  | "financialYear"
  | "rating"
  | "prospect"
  | "location";

const DYNAMIC_FILTER_DEFS: { key: DynamicFilterKey; label: string }[] = [
  { key: "assignedTo", label: "Assigned To" },
  { key: "salesOwner", label: "Sales Owner" },
  { key: "createdRange", label: "Created Date (Between)" },
  { key: "updatedRange", label: "Updated Date (Between)" },
  { key: "source", label: "Source" },
  { key: "projectType", label: "Project Type" },
  { key: "scope", label: "Scope" },
  { key: "budget", label: "Budget" },
  { key: "financialYear", label: "Financial Year" },
  { key: "rating", label: "Rating" },
  { key: "prospect", label: "Prospect" },
  { key: "location", label: "Location" }
];

function isFollowUpOverdue(f: any): boolean {
  if (!f) return false;
  if (f.status === "Missed") return true;
  if (!f.scheduledDate) return false;
  const timePart = (f.scheduledTime || "23:59").slice(0, 5);
  const dt = new Date(`${f.scheduledDate}T${timePart}:00`);
  return !Number.isNaN(dt.getTime()) && dt.getTime() < Date.now();
}

// --- Shared Modals ---

function CallLogCreateModal({
  open,
  onClose,
  leads,
  onSaved
}: {
  open: boolean;
  onClose: () => void;
  leads: any[];
  onSaved: () => Promise<void> | void;
}) {
  const [form, setForm] = useState({
    lead_id: leads[0]?.id || 0,
    contact_name: "",
    phone: "",
    direction: "Outbound",
    duration_sec: 120,
    status: "Completed",
    notes: ""
  });

  useEffect(() => {
    if (open && leads.length > 0 && !form.lead_id) {
      const first = leads[0];
      setForm((f) => ({
        ...f,
        lead_id: first.id,
        contact_name: first.clientName || "",
        phone: first.phone || ""
      }));
    }
  }, [open, leads]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const matched = leads.find((l) => l.id === form.lead_id);
    await api("/crmapi/call-logs", {
      method: "POST",
      body: JSON.stringify({
        ...form,
        lead_id: form.lead_id || null,
        contact_name: form.contact_name || matched?.clientName || "Client",
        phone: form.phone || matched?.phone || ""
      })
    });
    setForm((f) => ({ ...f, notes: "" }));
    onClose();
    await onSaved();
  };

  return (
    <Modal open={open} title="Add Call Log" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-xs">
        <div>
          <label className="font-semibold">Lead</label>
          <select
            value={form.lead_id}
            onChange={(e) => {
              const lid = Number(e.target.value);
              const l = leads.find((x) => x.id === lid);
              setForm({
                ...form,
                lead_id: lid,
                contact_name: l?.clientName || form.contact_name,
                phone: l?.phone || form.phone
              });
            }}
            className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
          >
            <option value={0}>General / Unlinked</option>
            {leads.map((l) => (
              <option key={l.id} value={l.id}>
                LD-{String(l.id).padStart(4, "0")} · {l.clientName} ({l.phone})
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="font-semibold">Contact Name *</label>
            <input
              required
              value={form.contact_name}
              onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="font-semibold">Customer Phone *</label>
            <input
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="font-semibold">Direction</label>
            <select
              value={form.direction}
              onChange={(e) => setForm({ ...form, direction: e.target.value })}
              className="mt-1 w-full rounded-lg border px-2 py-2"
            >
              <option>Outbound</option>
              <option>Inbound</option>
            </select>
          </div>
          <div>
            <label className="font-semibold">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="mt-1 w-full rounded-lg border px-2 py-2"
            >
              <option>Completed</option>
              <option>Missed</option>
              <option>No Answer</option>
            </select>
          </div>
          <div>
            <label className="font-semibold">Duration (Sec)</label>
            <input
              type="number"
              value={form.duration_sec}
              onChange={(e) => setForm({ ...form, duration_sec: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border px-2 py-2"
            />
          </div>
        </div>
        <div>
          <label className="font-semibold">Notes</label>
          <textarea
            rows={3}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="mt-1 w-full rounded-lg border px-3 py-2"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2">Cancel</button>
          <button type="submit" className="btn-primary px-5 py-2">Save Call Log</button>
        </div>
      </form>
    </Modal>
  );
}



// =========================================================================
// 1. LEADS PAGE & MY WORKSPACE (/leadListing & /my-sales)
// =========================================================================
export function LeadsPage({ workspace = false }: { workspace?: boolean }) {
  const navigate = useNavigate();
  const { user, can } = useAuth();

  const [leads, setLeads] = useState<any[]>([]);
  const [statuses, setStatuses] = useState<any[]>([]);
  const [sources, setSources] = useState<any[]>([]);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [scopes, setScopes] = useState<any[]>([]);
  const [projectTypes, setProjectTypes] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [formCfg, setFormCfg] = useState<any>(null);
  const [followups, setFollowups] = useState<any[]>([]);
  const [callLogs, setCallLogs] = useState<any[]>([]);
  const [wsOverview, setWsOverview] = useState<any>(null);

  // Header & Workspace tabs
  const [showValue, setShowValue] = useState(true);
  const [wsTab, setWsTab] = useState<"Leads" | "Leads Overview" | "Followups" | "Call Logs">("Leads");
  const [quickChips, setQuickChips] = useState<string[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [copied, setCopied] = useState(false);

  // Search, Sort, Status Multi-Select
  const [search, setSearch] = useState("");
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [statusPopOpen, setStatusPopOpen] = useState(false);

  // Dynamic Filters Popover
  const [filterPopOpen, setFilterPopOpen] = useState(false);
  const [activeFilters, setActiveFilters] = useState<DynamicFilterKey[]>([]);
  const [userFilterSearch, setUserFilterSearch] = useState("");
  const [filterVals, setFilterVals] = useState<{
    assignedTo: number[];
    salesOwner: number[];
    createdFrom: string;
    createdTo: string;
    updatedFrom: string;
    updatedTo: string;
    source: string[];
    projectType: string[];
    scope: string[];
    budget: string[];
    financialYear: string[];
    rating: number;
    prospect: "" | "yes" | "no";
    location: string;
  }>({
    assignedTo: [],
    salesOwner: [],
    createdFrom: "",
    createdTo: "",
    updatedFrom: "",
    updatedTo: "",
    source: [],
    projectType: [],
    scope: [],
    budget: [],
    financialYear: [],
    rating: 0,
    prospect: "",
    location: ""
  });

  // Dynamic Columns Popover
  const [colPopOpen, setColPopOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Record<ColumnKey, boolean>>(() => {
    const init = {} as Record<ColumnKey, boolean>;
    ALL_COLUMNS.forEach((c) => {
      init[c.key] = workspace ? c.defaultWs : c.defaultAll;
    });
    return init;
  });

  useEffect(() => {
    setVisibleCols((prev) => {
      const next = { ...prev };
      ALL_COLUMNS.forEach((c) => {
        next[c.key] = workspace ? c.defaultWs : c.defaultAll;
      });
      return next;
    });
  }, [workspace]);

  // Row Interactions
  const [remarkLead, setRemarkLead] = useState<any>(null);
  const [remarkDraft, setRemarkDraft] = useState("");
  const [fupLeadId, setFupLeadId] = useState<number | undefined>(undefined);
  const [fupType, setFupType] = useState<"Callback" | "Meeting">("Callback");
  const [fupModalOpen, setFupModalOpen] = useState(false);
  const [callModalOpen, setCallModalOpen] = useState(false);
  const [detailsTarget, setDetailsTarget] = useState<any>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<any>(null);
  const [doneTarget, setDoneTarget] = useState<any>(null);
  const [exploreLeadId, setExploreLeadId] = useState<number | null>(null);

  // Workspace Leads Overview toggles
  const [stageMode, setStageMode] = useState<"Value" | "Count">("Value");
  const [locMode, setLocMode] = useState<"City" | "State">("City");

  const load = async () => {
    const [list, stCfg, srcCfg, bdgCfg, scpCfg, ptCfg, activeUsers, fc, fups, clogs] = await Promise.all([
      api<any[]>(workspace ? "/crmapi/myLeads" : "/crmapi/allLeads", { method: "POST" }),
      api<any[]>("/coreapi/account/leadConfig?type=LEAD_STATUS"),
      api<any[]>("/coreapi/account/leadConfig?type=SOURCE"),
      api<any[]>("/coreapi/account/leadConfig?type=BUDGET"),
      api<any[]>("/coreapi/account/leadConfig?type=SCOPE"),
      api<any[]>("/coreapi/account/leadConfig?type=PROJECT_TYPE"),
      api<any[]>("/crmapi/getActiveUsers"),
      api("/coreapi/leadAndVendorForm/LEAD"),
      api<any[]>("/coreapi/follow-ups"),
      api<any[]>("/crmapi/call-logs")
    ]);
    setLeads(list);
    setStatuses(stCfg);
    setSources(srcCfg);
    setBudgets(bdgCfg);
    setScopes(scpCfg);
    setProjectTypes(ptCfg);
    setUsers(activeUsers);
    setFormCfg(fc);
    setFollowups(fups);
    setCallLogs(clogs);
    setSelectedStatuses((prev) => (prev.length === 0 ? stCfg.map((s) => s.name) : prev));

    if (workspace && user) {
      const ov = await api("/crmapi/lead-audit-dashboard", {
        method: "POST",
        body: JSON.stringify({ userId: user.id })
      }).catch(() => null);
      setWsOverview(ov);
    }
  };

  useEffect(() => {
    load();
  }, [workspace, user?.id]);

  useEffect(() => {
    const onChanged = () => {
      load();
    };
    window.addEventListener("hzylo:followups-changed", onChanged);
    return () => window.removeEventListener("hzylo:followups-changed", onChanged);
  }, [workspace, user?.id]);

  const statusColorMap = useMemo(
    () => Object.fromEntries(statuses.map((s) => [s.name, s.colorCode])),
    [statuses]
  );

  // Map leadId -> next pending follow-up & grouped scheduled/pending follow-ups
  const { nextFollowUpMap, followUpsByLead, followUpById } = useMemo(() => {
    const nextMap: Record<number, any> = {};
    const grouped: Record<number, any[]> = {};
    const byId: Record<number, any> = {};
    for (const f of followups) {
      byId[f.id] = f;
      if (!f.leadId) continue;
      if (f.status === "Pending" || f.status === "Missed" || f.status === "Rescheduled") {
        if (!grouped[f.leadId]) grouped[f.leadId] = [];
        grouped[f.leadId].push(f);
        if (!nextMap[f.leadId] || f.scheduledDate < nextMap[f.leadId].scheduledDate) {
          nextMap[f.leadId] = f;
        }
      }
    }
    for (const lid of Object.keys(grouped)) {
      grouped[Number(lid)].sort((a, b) =>
        `${a.scheduledDate} ${a.scheduledTime}`.localeCompare(`${b.scheduledDate} ${b.scheduledTime}`)
      );
    }
    return { nextFollowUpMap: nextMap, followUpsByLead: grouped, followUpById: byId };
  }, [followups]);

  const todayIso = isoDate(new Date());
  const sevenDaysAgoIso = isoDate(addDays(new Date(), -7));

  const filtered = useMemo(() => {
    return leads
      .filter((l) => {
        // Multi-select status filter
        if (statuses.length > 0 && selectedStatuses.length < statuses.length) {
          if (!selectedStatuses.includes(l.status)) return false;
        }

        // Workspace Quick Chips
        if (workspace && quickChips.length > 0) {
          for (const chip of quickChips) {
            if (chip === "My" && l.assignedToId !== user?.id && l.salesOwnerId !== user?.id) return false;
            if (chip === "New" && !["Created", "Assigned"].includes(l.status)) return false;
            if (chip === "Attention") {
              const fup = nextFollowUpMap[l.id];
              const needsAttention =
                ["Hot", "Call Not Received", "Follow-Up Scheduled"].includes(l.status) ||
                (fup && fup.scheduledDate <= todayIso);
              if (!needsAttention) return false;
            }
            if (chip === "Recent" && (l.updatedAt || l.createdAt || "") < sevenDaysAgoIso) return false;
            if (chip === "Prospect" && !l.isProspect) return false;
          }
        }

        // Dynamic Filters
        if (filterVals.assignedTo.length > 0 && !filterVals.assignedTo.includes(l.assignedToId)) return false;
        if (filterVals.salesOwner.length > 0 && !filterVals.salesOwner.includes(l.salesOwnerId)) return false;
        if (filterVals.createdFrom && (l.createdAt || "") < filterVals.createdFrom) return false;
        if (filterVals.createdTo && (l.createdAt || "") > filterVals.createdTo) return false;
        if (filterVals.updatedFrom && (l.updatedAt || "") < filterVals.updatedFrom) return false;
        if (filterVals.updatedTo && (l.updatedAt || "") > filterVals.updatedTo) return false;
        if (filterVals.source.length > 0 && !filterVals.source.includes(l.source)) return false;
        if (filterVals.projectType.length > 0 && !filterVals.projectType.includes(l.projectType)) return false;
        if (filterVals.scope.length > 0 && !filterVals.scope.includes(l.scope)) return false;
        if (filterVals.budget.length > 0 && !filterVals.budget.includes(l.budget)) return false;
        if (filterVals.financialYear.length > 0 && !filterVals.financialYear.includes(l.financialYear)) return false;
        if (filterVals.rating > 0 && Number(l.rating || 0) < filterVals.rating) return false;
        if (filterVals.prospect === "yes" && !l.isProspect) return false;
        if (filterVals.prospect === "no" && l.isProspect) return false;
        if (filterVals.location.trim()) {
          const locQ = filterVals.location.toLowerCase();
          const locText = `${l.city || ""} ${l.state || ""} ${l.country || ""}`.toLowerCase();
          if (!locText.includes(locQ)) return false;
        }

        // Search
        if (search.trim()) {
          const q = search.toLowerCase();
          const match =
            (l.clientName || "").toLowerCase().includes(q) ||
            (l.phone || "").toLowerCase().includes(q) ||
            (l.projectName || "").toLowerCase().includes(q) ||
            (l.email || "").toLowerCase().includes(q) ||
            `ld-${String(l.id).padStart(4, "0")}`.includes(q) ||
            String(l.id) === q;
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => (sortAsc ? a.id - b.id : b.id - a.id));
  }, [
    leads,
    statuses.length,
    selectedStatuses,
    workspace,
    quickChips,
    user?.id,
    nextFollowUpMap,
    todayIso,
    sevenDaysAgoIso,
    filterVals,
    search,
    sortAsc
  ]);

  const totalValue = filtered.reduce((acc, x) => acc + Number(x.leadValue || 0), 0);
  const formUrl = `${window.location.origin}/form/lead/${formCfg?.formId || "makemyinteriors71"}`;

  const toggleArr = <T,>(arr: T[], val: T): T[] =>
    arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

  const removeDynamicFilter = (k: DynamicFilterKey) => {
    setActiveFilters((prev) => prev.filter((x) => x !== k));
    setFilterVals((prev) => {
      switch (k) {
        case "assignedTo": return { ...prev, assignedTo: [] };
        case "salesOwner": return { ...prev, salesOwner: [] };
        case "createdRange": return { ...prev, createdFrom: "", createdTo: "" };
        case "updatedRange": return { ...prev, updatedFrom: "", updatedTo: "" };
        case "source": return { ...prev, source: [] };
        case "projectType": return { ...prev, projectType: [] };
        case "scope": return { ...prev, scope: [] };
        case "budget": return { ...prev, budget: [] };
        case "financialYear": return { ...prev, financialYear: [] };
        case "rating": return { ...prev, rating: 0 };
        case "prospect": return { ...prev, prospect: "" };
        case "location": return { ...prev, location: "" };
      }
    });
  };

  const activeFilterPills = useMemo(() => {
    const pills: { key: DynamicFilterKey; label: string }[] = [];
    if (filterVals.assignedTo.length) {
      const names = filterVals.assignedTo.map((id) => users.find((u) => u.id === id)?.name || id).join(", ");
      pills.push({ key: "assignedTo", label: `Assigned To: ${names}` });
    }
    if (filterVals.salesOwner.length) {
      const names = filterVals.salesOwner.map((id) => users.find((u) => u.id === id)?.name || id).join(", ");
      pills.push({ key: "salesOwner", label: `Sales Owner: ${names}` });
    }
    if (filterVals.createdFrom || filterVals.createdTo) {
      pills.push({ key: "createdRange", label: `Created: ${filterVals.createdFrom || "…"} → ${filterVals.createdTo || "…"}` });
    }
    if (filterVals.updatedFrom || filterVals.updatedTo) {
      pills.push({ key: "updatedRange", label: `Updated: ${filterVals.updatedFrom || "…"} → ${filterVals.updatedTo || "…"}` });
    }
    if (filterVals.source.length) pills.push({ key: "source", label: `Source: ${filterVals.source.join(", ")}` });
    if (filterVals.projectType.length) pills.push({ key: "projectType", label: `Type: ${filterVals.projectType.join(", ")}` });
    if (filterVals.scope.length) pills.push({ key: "scope", label: `Scope: ${filterVals.scope.join(", ")}` });
    if (filterVals.budget.length) pills.push({ key: "budget", label: `Budget: ${filterVals.budget.join(", ")}` });
    if (filterVals.financialYear.length) pills.push({ key: "financialYear", label: `FY: ${filterVals.financialYear.join(", ")}` });
    if (filterVals.rating > 0) pills.push({ key: "rating", label: `Rating ≥ ${filterVals.rating}★` });
    if (filterVals.prospect) pills.push({ key: "prospect", label: `Prospect: ${filterVals.prospect === "yes" ? "Yes" : "No"}` });
    if (filterVals.location.trim()) pills.push({ key: "location", label: `Location: ${filterVals.location}` });
    return pills;
  }, [filterVals, users]);

  const updateStatus = async (id: number, status: string) => {
    await api(`/crmapi/leads/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    await load();
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) return;
    const fd = new FormData();
    fd.append("file", importFile);
    await api("/crmapi/leads/import", { method: "POST", body: fd });
    setImportOpen(false);
    setImportFile(null);
    await load();
  };

  // Personal Workspace computed overview + followups + call logs
  const myLeadIds = useMemo(() => new Set(leads.map((l) => l.id)), [leads]);
  const myFollowups = useMemo(
    () => followups.filter((f) => f.assigneeId === user?.id || (f.leadId && myLeadIds.has(f.leadId))),
    [followups, user?.id, myLeadIds]
  );
  const myCallLogs = useMemo(
    () => callLogs.filter((c) => c.userId === user?.id || (c.leadId && myLeadIds.has(c.leadId))),
    [callLogs, user?.id, myLeadIds]
  );

  const personalAnalytics = useMemo(() => {
    const total = leads.length;
    const converted = leads.filter((l) => l.status === "Converted").length;
    const rate = total ? Math.round((converted / total) * 1000) / 10 : 0;

    const stageMap: Record<string, { count: number; value: number }> = {};
    const srcMap: Record<string, number> = {};
    const cityMap: Record<string, number> = {};
    const stateMap: Record<string, number> = {};

    for (const l of leads) {
      const st = l.status || "Created";
      if (!stageMap[st]) stageMap[st] = { count: 0, value: 0 };
      stageMap[st].count += 1;
      stageMap[st].value += Number(l.leadValue || 0);
      srcMap[l.source || "Other"] = (srcMap[l.source || "Other"] || 0) + 1;
      cityMap[l.city || "Unknown"] = (cityMap[l.city || "Unknown"] || 0) + 1;
      stateMap[l.state || "Unknown"] = (stateMap[l.state || "Unknown"] || 0) + 1;
    }

    // 6-month conversion track
    const now = new Date();
    const months: { ym: string; label: string; total: number; converted: number; lost: number; rate: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
      const mLeads = leads.filter((l) => (l.createdAt || "").startsWith(ym));
      const mConv = mLeads.filter((l) => l.status === "Converted").length;
      const mLost = mLeads.filter((l) => l.status === "Lost" || l.status === "Junk").length;
      months.push({
        ym,
        label,
        total: mLeads.length,
        converted: mConv,
        lost: mLost,
        rate: mLeads.length ? Math.round((mConv / mLeads.length) * 1000) / 10 : 0
      });
    }

    return {
      total,
      converted,
      rate,
      stages: Object.entries(stageMap).map(([stage, v]) => ({ stage, ...v })),
      sources: Object.entries(srcMap).map(([source, count]) => ({ source, count })),
      cities: Object.entries(cityMap).map(([name, count]) => ({ name, count })),
      states: Object.entries(stateMap).map(([name, count]) => ({ name, count })),
      monthlyTrack: months,
      stageConversionTrack: Array.isArray(wsOverview?.conversionTrack) ? wsOverview.conversionTrack : []
    };
  }, [leads, wsOverview]);

  const statusChipSummary = useMemo(() => {
    if (statuses.length === 0 || selectedStatuses.length === statuses.length) return "All Statuses";
    if (selectedStatuses.length === 0) return "None Selected";
    if (selectedStatuses.length <= 2) return selectedStatuses.join(", ");
    return `${selectedStatuses[0]} +${selectedStatuses.length - 1}`;
  }, [statuses.length, selectedStatuses]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold">{workspace ? "My Workspace" : "Leads"}</h1>
          <div className="flex items-center gap-1.5 rounded-full border border-[#ececec] bg-white px-3 py-1 text-xs">
            <span className="font-medium text-gray-600">Lead Form</span>
            <button
              onClick={() => {
                navigator.clipboard.writeText(formUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="text-[#007aff]"
              title="Copy Public Lead Form Link"
            >
              <span className="material-icons !text-sm">{copied ? "check" : "content_copy"}</span>
            </button>
            <button onClick={() => window.open(formUrl, "_blank")} className="text-[#007aff]" title="Open Public Lead Form">
              <span className="material-icons !text-sm">open_in_new</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="card-surface px-4 py-2 text-xs">
            Leads Count <strong className="ml-1 text-sm">{filtered.length}</strong>
          </div>
          <div className="card-surface flex items-center gap-2 px-4 py-2 text-xs">
            <span>
              Leads Value <strong className="ml-1 text-sm">{showValue ? formatINR(totalValue) : "₹ ••••••"}</strong>
            </span>
            <button
              onClick={() => setShowValue((s) => !s)}
              className="text-gray-500 hover:text-[#1d1b20]"
              title={showValue ? "Mask Value" : "Show Value"}
            >
              <span className="material-icons !text-sm">{showValue ? "visibility" : "visibility_off"}</span>
            </button>
          </div>
          {can("sales.leads.add_edit") && (
            <button onClick={() => navigate("/addLead")} className="btn-primary px-4 py-2 text-xs">
              + New Lead
            </button>
          )}
          {(can("sales.leads.export") || can("sales.leads.add_edit")) && (
            <div className="relative">
              <button onClick={() => setMenuOpen((o) => !o)} className="card-surface p-2">
                <span className="material-icons !text-base">more_vert</span>
              </button>
              {menuOpen && (
                <div className="absolute right-0 z-30 mt-1 w-52 rounded-lg border bg-white py-1 shadow-lg text-xs">
                  {can("sales.leads.export") && (
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        downloadFile("/crmapi/leads/export", "hzylo-leads.xlsx");
                      }}
                      className="block w-full px-4 py-2 text-left hover:bg-[#fee1e3]"
                    >
                      Export Leads To Excel
                    </button>
                  )}
                  {can("sales.leads.add_edit") && (
                    <>
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          downloadFile("/crmapi/leads/template", "lead_bulk_import_template.xlsx");
                        }}
                        className="block w-full px-4 py-2 text-left hover:bg-[#fee1e3]"
                      >
                        Get Bulk Import Template
                      </button>
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          setImportOpen(true);
                        }}
                        className="block w-full px-4 py-2 text-left hover:bg-[#fee1e3]"
                      >
                        Import Leads in Bulk
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Workspace Tabs & Quick Chips */}
      {workspace && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {(["Leads", "Leads Overview", "Followups", "Call Logs"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setWsTab(t)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  wsTab === t ? "bg-[#fc5e6a] text-white" : "bg-white border border-[#ececec]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {wsTab === "Leads" && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(["My", "New", "Attention", "Recent", "Prospect"] as const).map((chip) => {
                const active = quickChips.includes(chip);
                return (
                  <button
                    key={chip}
                    onClick={() => setQuickChips((prev) => toggleArr(prev, chip))}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      active ? "bg-[#fee1e3] text-[#fc5e6a] border border-[#fc5e6a]" : "bg-white border border-[#ececec] text-gray-700"
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
              {quickChips.length > 0 && (
                <button onClick={() => setQuickChips([])} className="text-xs font-semibold text-[#007aff] px-1">
                  Reset
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* WORKSPACE TAB: LEADS OVERVIEW */}
      {workspace && wsTab === "Leads Overview" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Total Leads</div>
              <div className="mt-1 text-2xl font-bold">{personalAnalytics.total}</div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Converted</div>
              <div className="mt-1 text-2xl font-bold text-green-600">{personalAnalytics.converted}</div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Conversion Rate</div>
              <div className="mt-1 text-2xl font-bold text-[#fc5e6a]">{personalAnalytics.rate}%</div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">My Pipeline Value</div>
              <div className="mt-1 text-2xl font-bold text-[#007aff]">
                {formatINR(leads.reduce((a, b) => a + Number(b.leadValue || 0), 0))}
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <ChartCard
              title="Leads by Pipeline Stage"
              type="bar"
              labels={personalAnalytics.stages.map((s) => s.stage)}
              datasets={[
                {
                  label: stageMode === "Value" ? "Value (₹)" : "Count",
                  data: personalAnalytics.stages.map((s) => (stageMode === "Value" ? s.value : s.count)),
                  backgroundColor: "#fc5e6a"
                }
              ]}
              rightSlot={
                <div className="flex rounded-lg border bg-[#f8f8fa] p-0.5 text-[11px] font-semibold">
                  {(["Value", "Count"] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setStageMode(m)}
                      className={`rounded px-2.5 py-0.5 ${stageMode === m ? "bg-white shadow text-[#fc5e6a]" : "text-gray-500"}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              }
            />

            <ChartCard
              title="Source"
              type="doughnut"
              labels={personalAnalytics.sources.map((s) => s.source)}
              datasets={[
                {
                  data: personalAnalytics.sources.map((s) => s.count),
                  backgroundColor: ["#fc5e6a", "#007aff", "#34c759", "#c575f0", "#f68524", "#94a3b8"]
                }
              ]}
            />

            <ChartCard
              title={`Location (${locMode})`}
              type="bar"
              labels={(locMode === "City" ? personalAnalytics.cities : personalAnalytics.states).map((x) => x.name)}
              datasets={[
                {
                  label: `Leads by ${locMode}`,
                  data: (locMode === "City" ? personalAnalytics.cities : personalAnalytics.states).map((x) => x.count),
                  backgroundColor: "#007aff"
                }
              ]}
              rightSlot={
                <div className="flex rounded-lg border bg-[#f8f8fa] p-0.5 text-[11px] font-semibold">
                  {(["State", "City"] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setLocMode(m)}
                      className={`rounded px-2.5 py-0.5 ${locMode === m ? "bg-white shadow text-[#007aff]" : "text-gray-500"}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              }
            />

            <div className="card-surface p-4 space-y-4">
              <div>
                <h4 className="mb-3 text-sm font-semibold">Conversion Track (Last 6 Months)</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-[#f8f8fa] text-gray-600">
                      <tr>
                        <th className="p-2">Month</th>
                        <th className="p-2">Received</th>
                        <th className="p-2">Converted</th>
                        <th className="p-2">Lost / Junk</th>
                        <th className="p-2">Conv. Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {personalAnalytics.monthlyTrack.map((m) => (
                        <tr key={m.ym} className="border-b">
                          <td className="p-2 font-medium">{m.label}</td>
                          <td className="p-2">{m.total}</td>
                          <td className="p-2 font-semibold text-green-600">{m.converted}</td>
                          <td className="p-2 text-red-500">{m.lost}</td>
                          <td className="p-2 font-semibold">{m.rate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {personalAnalytics.stageConversionTrack.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">Stage Conversion Funnel</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b bg-[#f8f8fa] text-gray-600">
                        <tr>
                          <th className="p-2">Stage</th>
                          <th className="p-2">Leads</th>
                          <th className="p-2">Rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {personalAnalytics.stageConversionTrack.map((row: any) => (
                          <tr key={row.stage} className="border-b">
                            <td className="p-2 font-medium">{row.stage}</td>
                            <td className="p-2">{row.count}</td>
                            <td className="p-2 font-semibold text-[#fc5e6a]">{row.rate}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : workspace && wsTab === "Followups" ? (
        <div className="card-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">My Followups ({myFollowups.length})</h3>
            <button
              onClick={() => {
                setFupLeadId(leads[0]?.id);
                setFupType("Callback");
                setFupModalOpen(true);
              }}
              className="btn-primary px-3.5 py-1.5 text-xs"
            >
              + Add Follow Up
            </button>
          </div>
          {myFollowups.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-500">No follow-ups in your workspace yet.</div>
          ) : (
            myFollowups.map((f) => {
              const matchedLead = leads.find((l) => l.id === f.leadId);
              return (
                <div
                  key={f.id}
                  onClick={() => setDetailsTarget(f)}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ececec] p-3 text-xs hover:border-[#fc5e6a]/50 hover:bg-[#fcfcfd]"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge label={f.type} color="#E6CFF2" />
                      <StatusBadge
                        label={f.status}
                        color={f.status === "Done" ? "#D4EDBC" : f.status === "Missed" ? "#FFCFC9" : "#BFE1F6"}
                      />
                      {Number(f.rescheduleCount || 0) > 0 && (
                        <StatusBadge label={`Rescheduled ${f.rescheduleCount}x`} color="#FFE5A0" />
                      )}
                      <span className="font-semibold text-sm">{f.title}</span>
                    </div>
                    <div className="mt-1 text-gray-500">
                      {f.scheduledDate} {f.scheduledTime}
                      {f.leadId && (
                        <>
                          {" "}
                          ·{" "}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/leadConfig/${f.leadId}?tab=details&subtab=followups`);
                            }}
                            className="font-semibold text-[#007aff] hover:underline"
                          >
                            {matchedLead ? matchedLead.clientName : `Lead #${f.leadId}`}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {f.status !== "Done" && (
                      <button
                        onClick={() => setDoneTarget(f)}
                        className="rounded border border-green-300 bg-green-50 px-2.5 py-1 font-semibold text-green-700"
                      >
                        Done
                      </button>
                    )}
                    <button
                      onClick={() => setRescheduleTarget(f)}
                      className="rounded border px-2.5 py-1 font-semibold hover:bg-gray-50"
                    >
                      Reschedule
                    </button>
                    {f.status !== "Cancelled" && (
                      <button
                        onClick={async () => {
                          await api(`/coreapi/follow-ups/${f.id}`, { method: "PATCH", body: JSON.stringify({ status: "Cancelled" }) });
                          emitFollowUpsChanged();
                          await load();
                        }}
                        className="rounded border border-red-200 px-2.5 py-1 font-semibold text-red-600"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : workspace && wsTab === "Call Logs" ? (
        <div className="card-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">My Call Logs ({myCallLogs.length})</h3>
            <button onClick={() => setCallModalOpen(true)} className="btn-primary px-3.5 py-1.5 text-xs">
              + Add Call Log
            </button>
          </div>
          {myCallLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-500">No call logs recorded yet.</div>
          ) : (
            myCallLogs.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ececec] p-3 text-xs">
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    <StatusBadge label={c.direction} color={c.direction === "Inbound" ? "#BFE1F6" : "#E6CFF2"} />
                    {c.leadId ? (
                      <button
                        onClick={() => navigate(`/leadConfig/${c.leadId}?tab=details&subtab=calls`)}
                        className="text-[#007aff] hover:underline"
                      >
                        {c.contactName}
                      </button>
                    ) : (
                      <span>{c.contactName}</span>
                    )}
                    <span className="text-gray-400">({c.phone})</span>
                  </div>
                  <div className="mt-1 text-gray-500">
                    {c.durationSec}s · {c.notes || "No notes"} · {(c.calledAt || "").slice(0, 16).replace("T", " ")}
                  </div>
                </div>
                <StatusBadge label={c.status} color={c.status === "Completed" ? "#D4EDBC" : "#FFE5A0"} />
              </div>
            ))
          )}
        </div>
      ) : (
        /* LEADS TABLE VIEW (All Leads & My Workspace -> Leads) */
        <div className="card-surface p-4 space-y-3">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client, phone, project, ID..."
                className="w-60 rounded-lg border border-[#ececec] px-3 py-1.5 text-xs"
              />

              {/* Status (N) Multi-Select Popover */}
              <div className="relative">
                <button
                  onClick={() => {
                    setStatusPopOpen((o) => !o);
                    setFilterPopOpen(false);
                    setColPopOpen(false);
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-[#ececec] bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#f8f8fa]"
                >
                  <span>Status ({selectedStatuses.length})</span>
                  <span className="material-icons !text-sm">expand_more</span>
                </button>
                {statusPopOpen && (
                  <div className="absolute left-0 z-30 mt-1 w-64 rounded-xl border bg-white p-3 shadow-xl text-xs">
                    <div className="mb-2 flex items-center justify-between border-b pb-2 font-semibold">
                      <button
                        onClick={() => setSelectedStatuses(statuses.map((s) => s.name))}
                        className="text-[#007aff] hover:underline"
                      >
                        Select All
                      </button>
                      <button
                        onClick={() => setSelectedStatuses(statuses.map((s) => s.name))}
                        className="text-gray-600 hover:underline"
                      >
                        Reset
                      </button>
                      <button
                        onClick={() => setSelectedStatuses([])}
                        className="text-red-500 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="max-h-60 space-y-1 overflow-y-auto">
                      {statuses.map((s) => (
                        <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-[#f8f8fa]">
                          <input
                            type="checkbox"
                            checked={selectedStatuses.includes(s.name)}
                            onChange={() => setSelectedStatuses((prev) => toggleArr(prev, s.name))}
                          />
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: s.colorCode || "#ccc" }} />
                          <span className="truncate">{s.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {!workspace && (
                <button
                  onClick={() => setStatusPopOpen((o) => !o)}
                  className="rounded-full bg-[#f3f3f3] px-3 py-1 text-xs font-medium text-gray-700"
                >
                  Status: {statusChipSummary}
                </button>
              )}

              {/* Dynamic Filters Popover */}
              <div className="relative">
                <button
                  onClick={() => {
                    setFilterPopOpen((o) => !o);
                    setStatusPopOpen(false);
                    setColPopOpen(false);
                  }}
                  className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    activeFilterPills.length > 0 ? "border-[#fc5e6a] bg-[#fee1e3] text-[#fc5e6a]" : "border-[#ececec] bg-white"
                  }`}
                >
                  <span className="material-icons !text-sm">filter_list</span>
                  Filters {activeFilterPills.length > 0 ? `(${activeFilterPills.length})` : ""}
                </button>

                {filterPopOpen && (
                  <div className="absolute left-0 z-30 mt-1 w-80 sm:w-96 rounded-xl border bg-white p-4 shadow-xl text-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm">Dynamic Filters</span>
                      <select
                        value=""
                        onChange={(e) => {
                          const k = e.target.value as DynamicFilterKey;
                          if (k && !activeFilters.includes(k)) setActiveFilters((p) => [...p, k]);
                        }}
                        className="rounded-lg border border-[#007aff] px-2 py-1 text-xs font-semibold text-[#007aff]"
                      >
                        <option value="">+ Add Filter</option>
                        {DYNAMIC_FILTER_DEFS.filter((d) => !activeFilters.includes(d.key)).map((d) => (
                          <option key={d.key} value={d.key}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {activeFilters.length === 0 ? (
                      <div className="py-3 text-center text-gray-400">Choose a field from "+ Add Filter" above.</div>
                    ) : (
                      <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                        {activeFilters.map((fk) => (
                          <div key={fk} className="rounded-lg border bg-[#f8f8fa] p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between font-semibold">
                              <span>{DYNAMIC_FILTER_DEFS.find((d) => d.key === fk)?.label}</span>
                              <button onClick={() => removeDynamicFilter(fk)} className="text-red-500">
                                Remove
                              </button>
                            </div>

                            {fk === "assignedTo" && (
                              <div className="space-y-1.5">
                                <input
                                  value={userFilterSearch}
                                  onChange={(e) => setUserFilterSearch(e.target.value)}
                                  placeholder="Search user..."
                                  className="w-full rounded border bg-white px-2 py-1"
                                />
                                <div className="max-h-28 space-y-1 overflow-y-auto">
                                  {users
                                    .filter((u) => u.name.toLowerCase().includes(userFilterSearch.toLowerCase()))
                                    .map((u) => (
                                      <label key={u.id} className="flex items-center gap-2">
                                        <input
                                          type="checkbox"
                                          checked={filterVals.assignedTo.includes(u.id)}
                                          onChange={() =>
                                            setFilterVals((v) => ({ ...v, assignedTo: toggleArr(v.assignedTo, u.id) }))
                                          }
                                        />
                                        <span>{u.name}</span>
                                      </label>
                                    ))}
                                </div>
                              </div>
                            )}

                            {fk === "salesOwner" && (
                              <div className="max-h-28 space-y-1 overflow-y-auto">
                                {users.map((u) => (
                                  <label key={u.id} className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={filterVals.salesOwner.includes(u.id)}
                                      onChange={() =>
                                        setFilterVals((v) => ({ ...v, salesOwner: toggleArr(v.salesOwner, u.id) }))
                                      }
                                    />
                                    <span>{u.name}</span>
                                  </label>
                                ))}
                              </div>
                            )}

                            {fk === "createdRange" && (
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="date"
                                  value={filterVals.createdFrom}
                                  onChange={(e) => setFilterVals((v) => ({ ...v, createdFrom: e.target.value }))}
                                  className="rounded border bg-white px-2 py-1"
                                />
                                <input
                                  type="date"
                                  value={filterVals.createdTo}
                                  onChange={(e) => setFilterVals((v) => ({ ...v, createdTo: e.target.value }))}
                                  className="rounded border bg-white px-2 py-1"
                                />
                              </div>
                            )}

                            {fk === "updatedRange" && (
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="date"
                                  value={filterVals.updatedFrom}
                                  onChange={(e) => setFilterVals((v) => ({ ...v, updatedFrom: e.target.value }))}
                                  className="rounded border bg-white px-2 py-1"
                                />
                                <input
                                  type="date"
                                  value={filterVals.updatedTo}
                                  onChange={(e) => setFilterVals((v) => ({ ...v, updatedTo: e.target.value }))}
                                  className="rounded border bg-white px-2 py-1"
                                />
                              </div>
                            )}

                            {fk === "source" && (
                              <div className="max-h-28 space-y-1 overflow-y-auto">
                                {sources.map((s) => (
                                  <label key={s.id} className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={filterVals.source.includes(s.name)}
                                      onChange={() => setFilterVals((v) => ({ ...v, source: toggleArr(v.source, s.name) }))}
                                    />
                                    <span>{s.name}</span>
                                  </label>
                                ))}
                              </div>
                            )}

                            {fk === "projectType" && (
                              <div className="space-y-1">
                                {projectTypes.map((p) => (
                                  <label key={p.id} className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={filterVals.projectType.includes(p.name)}
                                      onChange={() =>
                                        setFilterVals((v) => ({ ...v, projectType: toggleArr(v.projectType, p.name) }))
                                      }
                                    />
                                    <span>{p.name}</span>
                                  </label>
                                ))}
                              </div>
                            )}

                            {fk === "scope" && (
                              <div className="space-y-1">
                                {scopes.map((s) => (
                                  <label key={s.id} className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={filterVals.scope.includes(s.name)}
                                      onChange={() => setFilterVals((v) => ({ ...v, scope: toggleArr(v.scope, s.name) }))}
                                    />
                                    <span>{s.name}</span>
                                  </label>
                                ))}
                              </div>
                            )}

                            {fk === "budget" && (
                              <div className="max-h-28 space-y-1 overflow-y-auto">
                                {budgets.map((b) => (
                                  <label key={b.id} className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={filterVals.budget.includes(b.name)}
                                      onChange={() => setFilterVals((v) => ({ ...v, budget: toggleArr(v.budget, b.name) }))}
                                    />
                                    <span>{b.name}</span>
                                  </label>
                                ))}
                              </div>
                            )}

                            {fk === "financialYear" && (
                              <div className="flex gap-3">
                                {["2025-26", "2026-27", "2027-28"].map((fy) => (
                                  <label key={fy} className="flex items-center gap-1.5">
                                    <input
                                      type="checkbox"
                                      checked={filterVals.financialYear.includes(fy)}
                                      onChange={() =>
                                        setFilterVals((v) => ({ ...v, financialYear: toggleArr(v.financialYear, fy) }))
                                      }
                                    />
                                    <span>{fy}</span>
                                  </label>
                                ))}
                              </div>
                            )}

                            {fk === "rating" && (
                              <select
                                value={filterVals.rating}
                                onChange={(e) => setFilterVals((v) => ({ ...v, rating: Number(e.target.value) }))}
                                className="w-full rounded border bg-white px-2 py-1"
                              >
                                <option value={0}>Any Rating</option>
                                {[1, 2, 3, 4, 5].map((r) => (
                                  <option key={r} value={r}>
                                    {r}+ Stars
                                  </option>
                                ))}
                              </select>
                            )}

                            {fk === "prospect" && (
                              <select
                                value={filterVals.prospect}
                                onChange={(e) => setFilterVals((v) => ({ ...v, prospect: e.target.value as "" | "yes" | "no" }))}
                                className="w-full rounded border bg-white px-2 py-1"
                              >
                                <option value="">Any</option>
                                <option value="yes">Prospect Only</option>
                                <option value="no">Non-Prospect</option>
                              </select>
                            )}

                            {fk === "location" && (
                              <input
                                value={filterVals.location}
                                onChange={(e) => setFilterVals((v) => ({ ...v, location: e.target.value }))}
                                placeholder="City or State..."
                                className="w-full rounded border bg-white px-2 py-1"
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex justify-end gap-2 border-t pt-2">
                      <button
                        onClick={() => activeFilters.forEach(removeDynamicFilter)}
                        className="px-3 py-1 text-gray-600"
                      >
                        Clear All
                      </button>
                      <button onClick={() => setFilterPopOpen(false)} className="btn-primary px-3 py-1">
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Dynamic Columns Popover */}
              <div className="relative">
                <button
                  onClick={() => {
                    setColPopOpen((o) => !o);
                    setStatusPopOpen(false);
                    setFilterPopOpen(false);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-[#ececec] bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#f8f8fa]"
                >
                  <span className="material-icons !text-sm">view_column</span>
                  Columns
                </button>
                {colPopOpen && (
                  <div className="absolute left-0 z-30 mt-1 w-56 rounded-xl border bg-white p-3 shadow-xl text-xs">
                    <div className="mb-2 flex items-center justify-between border-b pb-1.5 font-semibold">
                      <span>Toggle Columns</span>
                      <button
                        onClick={() => {
                          const reset = {} as Record<ColumnKey, boolean>;
                          ALL_COLUMNS.forEach((c) => {
                            reset[c.key] = workspace ? c.defaultWs : c.defaultAll;
                          });
                          setVisibleCols(reset);
                        }}
                        className="text-[#007aff] hover:underline"
                      >
                        Reset
                      </button>
                    </div>
                    <div className="max-h-64 space-y-1 overflow-y-auto">
                      {ALL_COLUMNS.map((c) => (
                        <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-[#f8f8fa]">
                          <input
                            type="checkbox"
                            checked={visibleCols[c.key]}
                            onChange={() => setVisibleCols((v) => ({ ...v, [c.key]: !v[c.key] }))}
                          />
                          <span>{c.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button onClick={() => setSortAsc((s) => !s)} className="rounded-lg border border-[#ececec] px-3 py-1.5 text-xs">
                Sort {sortAsc ? "↑" : "↓"}
              </button>
            </div>
          </div>

          {/* Active Filter Pills */}
          {activeFilterPills.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeFilterPills.map((p) => (
                <span
                  key={p.key}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#fee1e3] px-3 py-1 text-xs font-medium text-[#87030e]"
                >
                  {p.label}
                  <button onClick={() => removeDynamicFilter(p.key)} className="font-bold hover:text-black">
                    ×
                  </button>
                </span>
              ))}
              <button
                onClick={() => activeFilters.forEach(removeDynamicFilter)}
                className="text-xs font-semibold text-[#007aff] hover:underline ml-1"
              >
                Clear All
              </button>
            </div>
          )}

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#ececec] bg-[#f8f8fa] text-gray-600">
                <tr>
                  {visibleCols.id && <th className="p-2.5">ID</th>}
                  {visibleCols.clientName && <th className="p-2.5">Client Name</th>}
                  {visibleCols.status && <th className="p-2.5">Status</th>}
                  {visibleCols.phone && <th className="p-2.5">Phone</th>}
                  {visibleCols.email && <th className="p-2.5">Email</th>}
                  {visibleCols.projectName && <th className="p-2.5">Project Name</th>}
                  {visibleCols.assignedTo && <th className="p-2.5">Assigned To</th>}
                  {visibleCols.budget && <th className="p-2.5">Budget</th>}
                  {visibleCols.followUp && <th className="p-2.5">Follow Up</th>}
                  {visibleCols.description && <th className="p-2.5">Description</th>}
                  {visibleCols.latestRemark && <th className="p-2.5">Latest Remark</th>}
                  {visibleCols.source && <th className="p-2.5">Source</th>}
                  {visibleCols.createdAt && <th className="p-2.5">Created Date</th>}
                  {visibleCols.updatedAt && <th className="p-2.5">Last Update Date</th>}
                  {visibleCols.rating && <th className="p-2.5">Rating</th>}
                  {visibleCols.location && <th className="p-2.5">Location</th>}
                  <th className="p-2.5 text-right">Modules</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((l) => {
                  const nextFup = nextFollowUpMap[l.id];
                  const isExploreOpen = exploreLeadId === l.id;
                  return (
                    <tr key={l.id} className="border-b border-[#ececec] hover:bg-[#f8f8fa]">
                      {visibleCols.id && (
                        <td className="p-2.5 font-semibold">
                          <button
                            onClick={() => setExploreLeadId(isExploreOpen ? null : l.id)}
                            className="text-[#007aff] hover:underline"
                          >
                            LD-{String(l.id).padStart(4, "0")}
                          </button>
                        </td>
                      )}
                      {visibleCols.clientName && (
                        <td className="p-2.5 font-medium">
                          <button
                            onClick={() => setExploreLeadId(isExploreOpen ? null : l.id)}
                            className="text-left font-semibold text-[#1d1b20] hover:text-[#fc5e6a]"
                          >
                            {l.clientName}
                          </button>
                        </td>
                      )}
                      {visibleCols.status && (
                        <td className="p-2.5">
                          <select
                            value={l.status}
                            disabled={!can("sales.leads.add_edit")}
                            onChange={(e) => updateStatus(l.id, e.target.value)}
                            style={{ backgroundColor: statusColorMap[l.status] || "#E6E6E6" }}
                            className="rounded-full px-2.5 py-1 text-xs font-medium outline-none disabled:opacity-70"
                          >
                            {statuses.map((s) => (
                              <option key={s.id} value={s.name}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      )}
                      {visibleCols.phone && <td className="p-2.5 whitespace-nowrap">{l.phone}</td>}
                      {visibleCols.email && <td className="p-2.5">{l.email || "—"}</td>}
                      {visibleCols.projectName && <td className="p-2.5">{l.projectName || "—"}</td>}
                      {visibleCols.assignedTo && <td className="p-2.5">{l.assignedToName || "—"}</td>}
                      {visibleCols.budget && <td className="p-2.5">{l.budget || "—"}</td>}
                      {visibleCols.followUp && (() => {
                        const leadFollowUps: any[] =
                          Array.isArray(l.followUpsSummary) && l.followUpsSummary.length > 0
                            ? l.followUpsSummary
                            : followUpsByLead[l.id] || [];
                        const pendingCount = Number(
                          l.pendingFollowUpsCount ??
                            leadFollowUps.filter((f: any) => f.status === "Pending").length
                        );
                        const overdueCount = Number(
                          l.overdueFollowUpsCount ??
                            leadFollowUps.filter(
                              (f: any) => f.status === "Pending" && (f.scheduledDate || "") < todayIso
                            ).length
                        );
                        return (
                          <td className="p-2.5 min-w-[210px]">
                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                onClick={() => {
                                  setFupLeadId(l.id);
                                  setFupType("Callback");
                                  setFupModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-[#ececec] bg-[#f8f8fa] px-2 py-0.5 text-[11px] font-semibold text-[#1d1b20] hover:border-[#fc5e6a] hover:text-[#fc5e6a]"
                                title="Schedule Callback"
                              >
                                <span className="material-icons-outlined !text-xs">call</span>
                                Call
                              </button>
                              <button
                                onClick={() => {
                                  setFupLeadId(l.id);
                                  setFupType("Meeting");
                                  setFupModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#007aff] px-2 py-0.5 text-[11px] font-semibold text-[#007aff] hover:bg-blue-50"
                                title="Schedule Follow-Up / Meeting"
                              >
                                <span className="material-icons-outlined !text-xs">add</span>
                                Meet
                              </button>
                              {pendingCount > 0 && (
                                <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#007aff]">
                                  {pendingCount} Pending
                                </span>
                              )}
                              {overdueCount > 0 && (
                                <span className="rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-600">
                                  {overdueCount} Overdue
                                </span>
                              )}
                            </div>
                            {leadFollowUps.length > 0 && (
                              <div className="mt-1.5 flex flex-col gap-1">
                                {leadFollowUps.map((f: any) => {
                                  const overdue =
                                    f.status !== "Done" &&
                                    f.status !== "Cancelled" &&
                                    isFollowUpOverdue(f);
                                  const fullFup = followUpById[f.id] || {
                                    ...f,
                                    leadId: l.id,
                                    leadName: l.clientName,
                                    leadPhone: l.phone
                                  };
                                  return (
                                    <button
                                      key={f.id}
                                      onClick={() => setDetailsTarget(fullFup)}
                                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-left text-[11px] font-medium transition ${
                                        overdue
                                          ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                                          : "border-blue-200 bg-[#e0f2fe] text-[#007aff] hover:bg-[#bae6fd]"
                                      }`}
                                      title={f.title || `${f.type} ${f.scheduledDate} ${f.scheduledTime}`}
                                    >
                                      <span className="material-icons-outlined !text-xs shrink-0">
                                        {f.type === "Meeting" ? "videocam" : "phone_in_talk"}
                                      </span>
                                      <span className="truncate">
                                        {f.scheduledDate} {f.scheduledTime}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        );
                      })()}
                      {visibleCols.description && (
                        <td className="p-2.5 max-w-[160px] truncate" title={l.description || ""}>
                          {l.description || "—"}
                        </td>
                      )}
                      {visibleCols.latestRemark && (
                        <td className="p-2.5 max-w-[180px]">
                          <button
                            onClick={() => {
                              setRemarkLead(l);
                              setRemarkDraft(l.latestRemark || "");
                            }}
                            className="flex w-full items-center justify-between gap-1 rounded px-1.5 py-0.5 text-left hover:bg-[#fee1e3]"
                            title="Click to update remark"
                          >
                            <span className="truncate">{l.latestRemark || "Add remark..."}</span>
                            <span className="material-icons !text-xs text-gray-400">edit</span>
                          </button>
                        </td>
                      )}
                      {visibleCols.source && <td className="p-2.5">{l.source}</td>}
                      {visibleCols.createdAt && <td className="p-2.5 whitespace-nowrap">{l.createdAt || "—"}</td>}
                      {visibleCols.updatedAt && <td className="p-2.5 whitespace-nowrap">{l.updatedAt || "—"}</td>}
                      {visibleCols.rating && (
                        <td className="p-2.5 whitespace-nowrap">
                          {"★".repeat(Number(l.rating || 0)) || "—"}
                        </td>
                      )}
                      {visibleCols.location && (
                        <td className="p-2.5 whitespace-nowrap">{[l.city, l.state].filter(Boolean).join(", ") || "—"}</td>
                      )}
                      <td className="p-2.5 text-right relative">
                        <button
                          onClick={() => setExploreLeadId(isExploreOpen ? null : l.id)}
                          className="rounded-lg border border-[#ececec] p-1 hover:bg-[#fee1e3] hover:text-[#fc5e6a]"
                          title="Explore Lead Modules"
                        >
                          <span className="material-icons !text-base">apps</span>
                        </button>
                        {isExploreOpen && (
                          <div className="absolute right-2 top-9 z-40 w-56 rounded-xl border bg-white p-2 text-left shadow-2xl">
                            <div className="mb-1.5 flex items-center justify-between border-b px-2 pb-1.5">
                              <span className="font-bold text-[11px] text-gray-500 uppercase">Explore Lead Modules</span>
                              <button onClick={() => setExploreLeadId(null)} className="text-gray-400 hover:text-black">
                                <span className="material-icons !text-sm">close</span>
                              </button>
                            </div>
                            <div className="grid grid-cols-1 gap-0.5">
                              {LEAD_MODULES.map((m) => (
                                <button
                                  key={m.key}
                                  onClick={() => {
                                    setExploreLeadId(null);
                                    navigate(`/leadConfig/${l.id}?tab=${m.key}`);
                                  }}
                                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#1d1b20] hover:bg-[#fee1e3] hover:text-[#fc5e6a]"
                                >
                                  <span className="material-icons !text-sm">{m.icon}</span>
                                  <span>{m.label}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={17} className="py-10 text-center text-gray-400">
                      No leads match your current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Update Remarks Modal */}
      <Modal
        open={Boolean(remarkLead)}
        title={`Update Remarks — ${remarkLead?.clientName || ""}`}
        onClose={() => setRemarkLead(null)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!remarkLead) return;
            await api(`/crmapi/leads/${remarkLead.id}`, {
              method: "PATCH",
              body: JSON.stringify({ latest_remark: remarkDraft })
            });
            setRemarkLead(null);
            await load();
          }}
          className="space-y-3 text-xs"
        >
          <textarea
            rows={4}
            required
            value={remarkDraft}
            onChange={(e) => setRemarkDraft(e.target.value)}
            placeholder="Enter latest remark..."
            className="w-full rounded-lg border px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRemarkLead(null)} className="px-4 py-2">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2">
              Confirm
            </button>
          </div>
        </form>
      </Modal>

      <FollowUpCreateModal
        open={fupModalOpen}
        onClose={() => setFupModalOpen(false)}
        leads={leads}
        users={users}
        defaultLeadId={fupLeadId}
        defaultType={fupType}
        onSaved={load}
      />

      <CallLogCreateModal
        open={callModalOpen}
        onClose={() => setCallModalOpen(false)}
        leads={leads}
        onSaved={load}
      />

      <FollowUpDetailsModal
        followUp={detailsTarget}
        users={users}
        onClose={() => setDetailsTarget(null)}
        onSaved={load}
      />

      <RescheduleFollowUpModal
        followUp={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onSaved={load}
      />

      <MarkAsDoneModal
        followUp={doneTarget}
        onClose={() => setDoneTarget(null)}
        onSaved={load}
      />

      <Modal open={importOpen} title="Import Leads in Bulk (CSV / XLSX)" onClose={() => setImportOpen(false)}>
        <form onSubmit={handleBulkImport} className="space-y-3">
          <input
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => setImportFile(e.target.files?.[0] || null)}
            className="w-full text-xs"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setImportOpen(false)} className="px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="btn-primary px-4 py-2 text-xs">Upload &amp; Import</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// =========================================================================
// 2. ADD LEAD PAGE (/addLead)
// =========================================================================
export function AddLeadPage() {
  const navigate = useNavigate();
  const [statuses, setStatuses] = useState<any[]>([]);
  const [sources, setSources] = useState<any[]>([]);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [scopes, setScopes] = useState<any[]>([]);
  const [types, setTypes] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [extraOpen, setExtraOpen] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    client_name: "",
    phone: "",
    email: "",
    role: "Owner",
    allow_multiple_phone: false,
    project_name: "",
    sales_owner_id: 1,
    assigned_to_id: 1,
    status: "Created",
    budget: "",
    scope: "",
    project_type: "Residential",
    tentative_start_date: "",
    financial_year: "2026-27",
    description: "",
    latest_remark: "",
    source: "Website",
    meta_details: "",
    rating: 0,
    is_prospect: false,
    client_portal_enabled: true,
    lead_value: 0,
    city: "Pune",
    state: "Maharashtra",
    country: "India"
  });

  useEffect(() => {
    Promise.all([
      api<any[]>("/coreapi/account/leadConfig?type=LEAD_STATUS"),
      api<any[]>("/coreapi/account/leadConfig?type=SOURCE"),
      api<any[]>("/coreapi/account/leadConfig?type=BUDGET"),
      api<any[]>("/coreapi/account/leadConfig?type=SCOPE"),
      api<any[]>("/coreapi/account/leadConfig?type=PROJECT_TYPE"),
      api<any[]>("/crmapi/getActiveUsers")
    ]).then(([st, src, bdg, scp, pt, us]) => {
      setStatuses(st);
      setSources(src);
      setBudgets(bdg);
      setScopes(scp);
      setTypes(pt);
      setUsers(us);
    });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api("/crmapi/leads", { method: "POST", body: JSON.stringify(form) });
      navigate("/leadListing");
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <form onSubmit={save} className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate(-1)} className="card-surface p-2">
            <span className="material-icons !text-base">arrow_back</span>
          </button>
          <h1 className="text-xl font-bold">Add Lead</h1>
        </div>
        <button type="submit" className="btn-primary px-6 py-2 text-sm">Save</button>
      </div>

      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-600">{error}</div>}

      <div className="card-surface flex flex-wrap items-center gap-6 p-4 text-xs">
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={form.is_prospect} onChange={(e) => setForm({ ...form, is_prospect: e.target.checked })} />
          Prospect
        </label>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={form.client_portal_enabled} onChange={(e) => setForm({ ...form, client_portal_enabled: e.target.checked })} />
          Enable Client App Login
        </label>
        <div className="flex items-center gap-1">
          <span className="font-semibold mr-1">Rating:</span>
          {[1, 2, 3, 4, 5].map((star) => (
            <button key={star} type="button" onClick={() => setForm({ ...form, rating: star })}>
              <span className={`material-icons !text-lg ${form.rating >= star ? "text-amber-400" : "text-gray-300"}`}>star</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card-surface p-5 space-y-4">
        <h3 className="font-semibold text-sm">Contact Details</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="text-xs font-semibold">Client Name *</label>
            <input required maxLength={255} value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold">Client Number * (+91)</label>
            <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+919820011223" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold">Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="youname@email.com" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold">Role *</label>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
              {["Owner", "Site Manager", "Consultant", "Maintenance"].map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-600">
          <input type="checkbox" checked={form.allow_multiple_phone} onChange={(e) => setForm({ ...form, allow_multiple_phone: e.target.checked })} />
          Allow multiple leads with same phone
        </label>
      </div>

      <div className="card-surface p-5 space-y-4">
        <h3 className="font-semibold text-sm">Project Details</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="text-xs font-semibold">Project Name</label>
            <input value={form.project_name} onChange={(e) => setForm({ ...form, project_name: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold">Status</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
              {statuses.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold">Sales Owner</label>
            <select value={form.sales_owner_id} onChange={(e) => setForm({ ...form, sales_owner_id: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
              {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.roleName})</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold">Assigned To</label>
            <select value={form.assigned_to_id} onChange={(e) => setForm({ ...form, assigned_to_id: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold">Budget</label>
            <select value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
              <option value="">Select Budget</option>
              {budgets.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold">Scope</label>
            <select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
              <option value="">Select Scope</option>
              {scopes.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold">Project Type</label>
            <select value={form.project_type} onChange={(e) => setForm({ ...form, project_type: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
              {types.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold">Lead Value (₹)</label>
            <input type="number" value={form.lead_value} onChange={(e) => setForm({ ...form, lead_value: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold">Tentative Start Date</label>
            <input type="date" value={form.tentative_start_date} onChange={(e) => setForm({ ...form, tentative_start_date: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold">Financial Year</label>
            <select value={form.financial_year} onChange={(e) => setForm({ ...form, financial_year: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
              <option>2026-27</option>
              <option>2025-26</option>
            </select>
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold">Description</label>
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold">Latest Remark</label>
          <textarea value={form.latest_remark} onChange={(e) => setForm({ ...form, latest_remark: e.target.value })} rows={2} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
      </div>

      <div className="card-surface p-5">
        <button type="button" onClick={() => setExtraOpen((o) => !o)} className="flex w-full items-center justify-between text-sm font-semibold">
          Additional Information &amp; Location
          <span className="material-icons">{extraOpen ? "expand_less" : "expand_more"}</span>
        </button>
        {extraOpen && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-xs font-semibold">Source</label>
              <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                {sources.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold">Meta Details</label>
              <input value={form.meta_details} onChange={(e) => setForm({ ...form, meta_details: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold">City</label>
              <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold">State</label>
              <input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
          </div>
        )}
      </div>
    </form>
  );
}

// =========================================================================
// 3. LEAD INSIGHTS PAGE (/leadInsights)
// =========================================================================
export function LeadInsightsPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<"Overview" | "Team">("Overview");
  const [preset, setPreset] = useState<"Last 30 Days" | "This Month" | "Last Month" | "Last 3 Months" | "Custom Range">("Last 30 Days");
  const [customStart, setCustomStart] = useState(isoDate(addDays(new Date(), -30)));
  const [customEnd, setCustomEnd] = useState(isoDate(new Date()));
  const [dateBasis, setDateBasis] = useState<"Created" | "Assigned">("Created");
  const [selectedUserId, setSelectedUserId] = useState<string>("ALL");

  const [funnelMode, setFunnelMode] = useState<"Count" | "Value">("Count");
  const [funnelSort, setFunnelSort] = useState<"Count" | "Status">("Count");
  const [trendMode, setTrendMode] = useState<"Weekly" | "Monthly" | "Daily">("Weekly");
  const [locMode, setLocMode] = useState<"City" | "State">("City");

  const [leads, setLeads] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [statuses, setStatuses] = useState<any[]>([]);
  const [backendAudit, setBackendAudit] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const dateWindow = useMemo(() => {
    const now = new Date();
    if (preset === "Last 30 Days") return { start: isoDate(addDays(now, -30)), end: isoDate(now) };
    if (preset === "This Month") return { start: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), end: isoDate(now) };
    if (preset === "Last Month") {
      const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 0);
      return { start: isoDate(s), end: isoDate(e) };
    }
    if (preset === "Last 3 Months") return { start: isoDate(addDays(now, -90)), end: isoDate(now) };
    return { start: customStart, end: customEnd };
  }, [preset, customStart, customEnd]);

  useEffect(() => {
    setLoading(true);
    const apiRange =
      preset === "Last 30 Days"
        ? "30d"
        : preset === "Last 3 Months"
          ? "90d"
          : "custom";
    Promise.all([
      api<any[]>("/crmapi/allLeads", { method: "POST" }),
      api<any[]>("/crmapi/getActiveUsers"),
      api<any[]>("/coreapi/account/leadConfig?type=LEAD_STATUS"),
      api("/crmapi/lead-audit-dashboard", {
        method: "POST",
        body: JSON.stringify({
          range: apiRange,
          dateField: dateBasis === "Assigned" ? "updated_at" : "created_at",
          dateFrom: dateWindow.start,
          dateTo: dateWindow.end,
          userId: selectedUserId === "ALL" ? null : Number(selectedUserId)
        })
      }).catch(() => null)
    ])
      .then(([l, u, st, audit]) => {
        setLeads(l);
        setUsers(u);
        setStatuses(st);
        setBackendAudit(audit);
      })
      .finally(() => setLoading(false));
  }, [preset, dateWindow.start, dateWindow.end, dateBasis, selectedUserId]);

  const statusColorMap = useMemo(
    () => Object.fromEntries(statuses.map((s) => [s.name, s.colorCode])),
    [statuses]
  );
  const statusOrderMap = useMemo(
    () => Object.fromEntries(statuses.map((s, idx) => [s.name, idx])),
    [statuses]
  );

  // Filter leads accurately by selected window, basis, and user
  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      if (selectedUserId !== "ALL") {
        const uid = Number(selectedUserId);
        if (l.assignedToId !== uid && l.salesOwnerId !== uid) return false;
      }
      const d = dateBasis === "Created" ? l.createdAt : l.updatedAt || l.createdAt;
      if (d && dateWindow.start && d < dateWindow.start) return false;
      if (d && dateWindow.end && d > dateWindow.end) return false;
      return true;
    });
  }, [leads, selectedUserId, dateBasis, dateWindow]);

  const insights = useMemo(() => {
    // If allLeads has dates outside window during seed testing, still compute faithfully from filteredLeads
    const src = filteredLeads;
    const total = src.length;
    const converted = src.filter((l) => l.status === "Converted").length;
    const lost = src.filter((l) => l.status === "Lost").length;
    const junk = src.filter((l) => l.status === "Junk").length;
    const unassigned = src.filter((l) => !l.assignedToId).length;
    const conversionRate = total ? Math.round((converted / total) * 1000) / 10 : 0;

    // Funnel stages
    const stageMap: Record<string, { count: number; value: number }> = {};
    const sourceMap: Record<string, number> = {};
    const cityMap: Record<string, number> = {};
    const stateMap: Record<string, number> = {};

    for (const l of src) {
      const st = l.status || "Created";
      if (!stageMap[st]) stageMap[st] = { count: 0, value: 0 };
      stageMap[st].count += 1;
      stageMap[st].value += Number(l.leadValue || 0);
      sourceMap[l.source || "Other"] = (sourceMap[l.source || "Other"] || 0) + 1;
      cityMap[l.city || "Unknown"] = (cityMap[l.city || "Unknown"] || 0) + 1;
      stateMap[l.state || "Unknown"] = (stateMap[l.state || "Unknown"] || 0) + 1;
    }

    const funnel = Object.entries(stageMap)
      .map(([stage, v]) => ({ stage, count: v.count, value: v.value }))
      .sort((a, b) => {
        if (funnelSort === "Status") {
          return (statusOrderMap[a.stage] ?? 999) - (statusOrderMap[b.stage] ?? 999);
        }
        return funnelMode === "Count" ? b.count - a.count : b.value - a.value;
      });

    // Trends
    const weeklyMap: Record<string, number> = {};
    const monthlyMap: Record<string, number> = {};
    const dailyMap: Record<string, number> = {};
    for (const l of src) {
      const dStr = (dateBasis === "Created" ? l.createdAt : l.updatedAt || l.createdAt) || isoDate(new Date());
      const dt = new Date(dStr);
      const dayKey = dStr;
      const monthKey = dStr.slice(0, 7);
      const wkStart = isoDate(addDays(dt, -((dt.getDay() + 6) % 7)));
      weeklyMap[wkStart] = (weeklyMap[wkStart] || 0) + 1;
      monthlyMap[monthKey] = (monthlyMap[monthKey] || 0) + 1;
      dailyMap[dayKey] = (dailyMap[dayKey] || 0) + 1;
    }

    const toTrendArr = (m: Record<string, number>) =>
      Object.entries(m)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([label, count]) => ({ label, count }));

    const trends =
      trendMode === "Weekly"
        ? toTrendArr(weeklyMap).length
          ? toTrendArr(weeklyMap)
          : backendAudit?.weeklyTrends || []
        : trendMode === "Monthly"
          ? toTrendArr(monthlyMap)
          : toTrendArr(dailyMap);

    // Team performance table (computed from date-filtered leads across all active users)
    const dateFilteredAll = leads.filter((l) => {
      const d = dateBasis === "Created" ? l.createdAt : l.updatedAt || l.createdAt;
      if (d && dateWindow.start && d < dateWindow.start) return false;
      if (d && dateWindow.end && d > dateWindow.end) return false;
      return true;
    });

    const teamRows = users.map((u) => {
      const uLeads = dateFilteredAll.filter((l) => l.assignedToId === u.id || l.salesOwnerId === u.id);
      const uConv = uLeads.filter((l) => l.status === "Converted").length;
      const uHot = uLeads.filter((l) => ["Hot", "Visit Planned", "Estimate Shared", "In Negotiation"].includes(l.status)).length;
      const uLost = uLeads.filter((l) => l.status === "Lost").length;
      const uJunk = uLeads.filter((l) => l.status === "Junk").length;
      const uVal = uLeads.reduce((a, b) => a + Number(b.leadValue || 0), 0);
      return {
        id: u.id,
        name: u.name,
        roleName: u.roleName,
        total: uLeads.length,
        hot: uHot,
        converted: uConv,
        lost: uLost,
        junk: uJunk,
        value: uVal,
        rate: uLeads.length ? Math.round((uConv / uLeads.length) * 1000) / 10 : 0
      };
    });

    return {
      ca: { received: total, converted, lost, junk, unassignedLeads: unassigned, conversionRate },
      funnel,
      trends,
      sources: Object.entries(sourceMap)
        .map(([source, count]) => ({ source, count }))
        .sort((a, b) => b.count - a.count),
      cities: Object.entries(cityMap)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      states: Object.entries(stateMap)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      teamRows
    };
  }, [filteredLeads, leads, users, funnelSort, funnelMode, statusOrderMap, trendMode, dateBasis, dateWindow, backendAudit]);

  if (loading) return <div className="p-6 text-sm text-gray-500">Loading Insights...</div>;

  const maxFunnelVal = Math.max(
    1,
    ...insights.funnel.map((f) => (funnelMode === "Count" ? f.count : f.value))
  );

  return (
    <div className="space-y-5">
      {/* Header + Overview/Team Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Lead Insights</h1>
        <div className="flex gap-2">
          {(["Overview", "Team"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                tab === t ? "bg-[#fc5e6a] text-white" : "bg-white border border-[#ececec]"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["Last 30 Days", "This Month", "Last Month", "Last 3 Months", "Custom Range"] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPreset(p)}
              className={`rounded-full px-3 py-1 font-semibold ${
                preset === p ? "bg-[#fee1e3] text-[#fc5e6a]" : "bg-[#f3f3f3] text-gray-700 hover:bg-gray-200"
              }`}
            >
              {p}
            </button>
          ))}
          {preset === "Custom Range" && (
            <div className="flex items-center gap-1.5 ml-1">
              <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="rounded border px-2 py-1" />
              <span>to</span>
              <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="rounded border px-2 py-1" />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border bg-[#f8f8fa] p-0.5 font-semibold">
            {(["Created", "Assigned"] as const).map((b) => (
              <button
                key={b}
                onClick={() => setDateBasis(b)}
                className={`rounded px-2.5 py-1 ${dateBasis === b ? "bg-white shadow text-[#fc5e6a]" : "text-gray-500"}`}
              >
                {b}
              </button>
            ))}
          </div>

          <select
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            className="rounded-lg border border-[#ececec] bg-white px-3 py-1.5 text-xs font-semibold"
          >
            <option value="ALL">All Users</option>
            {users.map((u) => (
              <option key={u.id} value={String(u.id)}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tab === "Team" ? (
        <div className="card-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Team Performance ({dateWindow.start} → {dateWindow.end})</h3>
            {can("sales.leads.export") && (
              <button
                onClick={() =>
                  exportCsv(
                    "team-lead-performance.csv",
                    ["Name", "Role", "Leads", "Active/Hot", "Converted", "Lost", "Junk", "Value", "Conversion %"],
                    insights.teamRows.map((r) => [r.name, r.roleName, r.total, r.hot, r.converted, r.lost, r.junk, r.value, `${r.rate}%`])
                  )
                }
                className="text-xs font-semibold text-[#007aff] hover:underline"
              >
                Export CSV
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[#f8f8fa] text-gray-600">
                <tr>
                  <th className="p-2.5">Team Member</th>
                  <th className="p-2.5">Role</th>
                  <th className="p-2.5">Total Leads</th>
                  <th className="p-2.5">Active / Hot</th>
                  <th className="p-2.5">Converted</th>
                  <th className="p-2.5">Lost</th>
                  <th className="p-2.5">Junk</th>
                  <th className="p-2.5">Pipeline Value</th>
                  <th className="p-2.5">Conversion Rate</th>
                </tr>
              </thead>
              <tbody>
                {insights.teamRows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => {
                      setSelectedUserId(String(r.id));
                      setTab("Overview");
                    }}
                    className="cursor-pointer border-b hover:bg-[#f8f8fa]"
                  >
                    <td className="p-2.5 font-semibold text-[#007aff]">{r.name}</td>
                    <td className="p-2.5 text-gray-500">{r.roleName}</td>
                    <td className="p-2.5 font-bold">{r.total}</td>
                    <td className="p-2.5">{r.hot}</td>
                    <td className="p-2.5 font-semibold text-green-600">{r.converted}</td>
                    <td className="p-2.5 text-red-500">{r.lost}</td>
                    <td className="p-2.5 text-gray-500">{r.junk}</td>
                    <td className="p-2.5 font-medium">{formatINR(r.value)}</td>
                    <td className="p-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-gray-100">
                          <div className="h-full bg-[#34c759]" style={{ width: `${Math.min(100, r.rate)}%` }} />
                        </div>
                        <span className="font-semibold">{r.rate}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Lead Conversion Analysis */}
          <div className="card-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Lead Conversion Analysis</h3>
              <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-green-700">
                Conversion Rate: {insights.ca.conversionRate}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              {[
                ["Received", insights.ca.received, "#1d1b20"],
                ["Converted", insights.ca.converted, "#16a34a"],
                ["Lost", insights.ca.lost, "#dc2626"],
                ["Junk", insights.ca.junk, "#64748b"],
                ["Unassigned Leads", insights.ca.unassignedLeads, "#d97706"],
                ["Conversion Rate", `${insights.ca.conversionRate}%`, "#fc5e6a"]
              ].map(([k, v, col]) => (
                <div key={String(k)} className="rounded-xl border border-[#ececec] bg-[#f8f8fa] p-3.5">
                  <div className="text-xs text-gray-500">{k}</div>
                  <div className="mt-1 text-xl font-bold" style={{ color: String(col) }}>
                    {v}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-gray-500">
                <span>Conversion Progress</span>
                <span>{insights.ca.converted} of {insights.ca.received} leads converted</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-[#34c759] transition-all"
                  style={{ width: `${Math.min(100, insights.ca.conversionRate)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Charts Grid */}
          <div className="grid gap-5 md:grid-cols-2">
            {/* Sales Funnel Value Stages (Horizontal Proportional Bars) */}
            <div className="card-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">Sales Funnel Value Stages</h4>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <div className="flex rounded border bg-[#f8f8fa] p-0.5 font-semibold">
                    {(["Count", "Value"] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => setFunnelMode(m)}
                        className={`rounded px-2 py-0.5 ${funnelMode === m ? "bg-white shadow text-[#fc5e6a]" : "text-gray-500"}`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => setFunnelSort((s) => (s === "Count" ? "Status" : "Count"))}
                    className="rounded border bg-white px-2 py-1 font-semibold text-gray-700"
                  >
                    Sort by: {funnelSort}
                  </button>
                  {can("sales.leads.export") && (
                    <button
                      onClick={() =>
                        exportCsv(
                          "sales-funnel-stages.csv",
                          ["Stage", "Count", "Value (INR)"],
                          insights.funnel.map((f) => [f.stage, f.count, f.value])
                        )
                      }
                      className="rounded border bg-white px-2 py-1 font-semibold text-[#007aff]"
                    >
                      Export
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {insights.funnel.length === 0 ? (
                  <div className="py-10 text-center text-xs text-gray-400">No funnel data for selected filters.</div>
                ) : (
                  insights.funnel.map((f) => {
                    const metric = funnelMode === "Count" ? f.count : f.value;
                    const pct = Math.max(4, Math.round((metric / maxFunnelVal) * 100));
                    const barColor = statusColorMap[f.stage] || "#fc5e6a";
                    return (
                      <div key={f.stage} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 font-medium">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: barColor }} />
                            {f.stage}
                          </span>
                          <span className="font-semibold">
                            {funnelMode === "Count" ? `${f.count} leads` : formatINR(f.value)}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#f3f3f3]">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: barColor === "#E6E6E6" ? "#94a3b8" : barColor }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Lead Count Trends */}
            <ChartCard
              title={`Lead Count Trends (${trendMode})`}
              type="line"
              labels={insights.trends.map((w: any) => w.label)}
              datasets={[
                {
                  label: "Leads",
                  data: insights.trends.map((w: any) => w.count),
                  borderColor: "#fc5e6a",
                  backgroundColor: "#fee1e3",
                  fill: true
                }
              ]}
              rightSlot={
                <div className="flex rounded-lg border bg-[#f8f8fa] p-0.5 text-[11px] font-semibold">
                  {(["Weekly", "Monthly", "Daily"] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setTrendMode(m)}
                      className={`rounded px-2 py-0.5 ${trendMode === m ? "bg-white shadow text-[#fc5e6a]" : "text-gray-500"}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              }
            />

            {/* Lead Source Overview */}
            <ChartCard
              title="Lead Source Overview"
              type="doughnut"
              labels={insights.sources.map((s) => s.source)}
              datasets={[
                {
                  data: insights.sources.map((s) => s.count),
                  backgroundColor: ["#fc5e6a", "#007aff", "#34c759", "#c575f0", "#f68524", "#94a3b8", "#0ea5e9"]
                }
              ]}
              rightSlot={
                can("sales.leads.export") ? (
                  <button
                    onClick={() =>
                      exportCsv(
                        "lead-source-overview.csv",
                        ["Source", "Count"],
                        insights.sources.map((s) => [s.source, s.count])
                      )
                    }
                    className="text-xs font-semibold text-[#007aff] hover:underline"
                  >
                    Export
                  </button>
                ) : undefined
              }
            />

            {/* Location Distribution */}
            <ChartCard
              title={`Location Distribution (${locMode})`}
              type="bar"
              labels={(locMode === "City" ? insights.cities : insights.states).map((l) => l.name)}
              datasets={[
                {
                  label: `Leads by ${locMode}`,
                  data: (locMode === "City" ? insights.cities : insights.states).map((l) => l.count),
                  backgroundColor: "#007aff"
                }
              ]}
              rightSlot={
                <div className="flex rounded-lg border bg-[#f8f8fa] p-0.5 text-[11px] font-semibold">
                  {(["State", "City"] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setLocMode(m)}
                      className={`rounded px-2 py-0.5 ${locMode === m ? "bg-white shadow text-[#007aff]" : "text-gray-500"}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 4. FOLLOW-UPS PAGE (/followups/list)
// =========================================================================
export function FollowUpsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();

  const [items, setItems] = useState<any[]>([]);
  const [calls, setCalls] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [summaryData, setSummaryData] = useState<any>(null);

  const isAdmin = user?.roleName === "Admin" || (user?.permissions || []).includes("all");
  const visibleTabs = (
    isAdmin
      ? ["Leaderboard", "Individual Overview", "Follow Ups", "Call Logs", "Calendar View"]
      : ["Individual Overview", "Follow Ups", "Call Logs", "Calendar View"]
  ) as ("Leaderboard" | "Individual Overview" | "Follow Ups" | "Call Logs" | "Calendar View")[];

  const [tab, setTab] = useState<"Leaderboard" | "Individual Overview" | "Follow Ups" | "Call Logs" | "Calendar View">("Follow Ups");
  const [calTypeFilter, setCalTypeFilter] = useState<"All" | "Follow-Ups" | "Meetings" | "Calls">("All");
  const [dateChip, setDateChip] = useState<"All" | "Today" | "Yesterday" | "Tomorrow" | "This Week" | "This Month" | "Custom">("All");
  const [customStart, setCustomStart] = useState(isoDate(new Date()));
  const [customEnd, setCustomEnd] = useState(isoDate(addDays(new Date(), 7)));
  const [selectedUserId, setSelectedUserId] = useState<string>("ALL");

  const [statusChip, setStatusChip] = useState("All");
  const [search, setSearch] = useState("");
  const [callSearch, setCallSearch] = useState("");

  // Calendar grid state for Individual Overview
  const [calMonth, setCalMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [selectedCalDate, setSelectedCalDate] = useState<string>("");

  // Modals
  const [fupModalOpen, setFupModalOpen] = useState(false);
  const [callModalOpen, setCallModalOpen] = useState(false);
  const [detailsTarget, setDetailsTarget] = useState<any>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<any>(null);
  const [doneTarget, setDoneTarget] = useState<any>(null);

  const dateRange = useMemo(() => {
    const today = new Date();
    const tIso = isoDate(today);
    if (dateChip === "Today") return { from: tIso, to: tIso };
    if (dateChip === "Yesterday") {
      const y = isoDate(addDays(today, -1));
      return { from: y, to: y };
    }
    if (dateChip === "Tomorrow") {
      const tm = isoDate(addDays(today, 1));
      return { from: tm, to: tm };
    }
    if (dateChip === "This Week") {
      const day = (today.getDay() + 6) % 7;
      const start = addDays(today, -day);
      return { from: isoDate(start), to: isoDate(addDays(start, 6)) };
    }
    if (dateChip === "This Month") {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { from: isoDate(start), to: isoDate(end) };
    }
    if (dateChip === "Custom") return { from: customStart, to: customEnd };
    return { from: "", to: "" };
  }, [dateChip, customStart, customEnd]);

  const loadSummary = async () => {
    const qs = new URLSearchParams();
    if (dateRange.from) qs.set("from", dateRange.from);
    if (dateRange.to) qs.set("to", dateRange.to);
    if (selectedUserId !== "ALL") qs.set("assignee", selectedUserId);
    const qStr = qs.toString();
    const sum = await api<any>(`/coreapi/follow-ups/summary${qStr ? `?${qStr}` : ""}`).catch(() => null);
    setSummaryData(sum);
  };

  const load = async () => {
    const [f, c, l, u] = await Promise.all([
      api<any[]>("/coreapi/follow-ups"),
      api<any[]>("/crmapi/call-logs"),
      api<any[]>("/crmapi/allLeads", { method: "POST" }),
      api<any[]>("/crmapi/getActiveUsers")
    ]);
    setItems(f);
    setCalls(c);
    setLeads(l);
    setUsers(u);
    await loadSummary();
  };

  useEffect(() => {
    load();
    const onChanged = () => {
      load();
    };
    window.addEventListener("hzylo:followups-changed", onChanged);
    return () => window.removeEventListener("hzylo:followups-changed", onChanged);
  }, []);

  useEffect(() => {
    const openId = searchParams.get("openFollowUp");
    if (!openId || items.length === 0) return;
    const found = items.find((f) => f.id === Number(openId));
    if (found) {
      setDetailsTarget(found);
      const next = new URLSearchParams(searchParams);
      next.delete("openFollowUp");
      setSearchParams(next, { replace: true });
    }
  }, [items, searchParams]);

  useEffect(() => {
    loadSummary();
  }, [dateRange.from, dateRange.to, selectedUserId]);

  const leadMap = useMemo(() => Object.fromEntries(leads.map((l) => [l.id, l])), [leads]);

  // Base filtered followups by dateChip + user dropdown
  const scopedFollowups = useMemo(() => {
    return items.filter((f) => {
      if (selectedUserId !== "ALL" && f.assigneeId !== Number(selectedUserId)) return false;
      if (dateRange.from && f.scheduledDate < dateRange.from) return false;
      if (dateRange.to && f.scheduledDate > dateRange.to) return false;
      return true;
    });
  }, [items, selectedUserId, dateRange]);

  const scopedCalls = useMemo(() => {
    return calls.filter((c) => {
      if (selectedUserId !== "ALL" && c.userId !== Number(selectedUserId)) return false;
      const d = (c.calledAt || "").slice(0, 10);
      if (dateRange.from && d && d < dateRange.from) return false;
      if (dateRange.to && d && d > dateRange.to) return false;
      return true;
    });
  }, [calls, selectedUserId, dateRange]);

  const statusPillCounts = useMemo(() => {
    const keys = ["All", "Meeting", "Callback", "Missed", "Pending", "Done", "Rescheduled", "Cancelled"];
    return keys.map((k) => ({
      key: k,
      count:
        k === "All"
          ? scopedFollowups.length
          : k === "Meeting" || k === "Callback"
            ? scopedFollowups.filter((f) => f.type === k).length
            : scopedFollowups.filter((f) => f.status === k).length
    }));
  }, [scopedFollowups]);

  const filteredFollowups = useMemo(() => {
    return scopedFollowups.filter((f) => {
      if (statusChip === "Meeting" || statusChip === "Callback") {
        if (f.type !== statusChip) return false;
      } else if (statusChip !== "All" && f.status !== statusChip) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const leadName = (leadMap[f.leadId]?.clientName || "").toLowerCase();
        return (
          (f.title || "").toLowerCase().includes(q) ||
          (f.assigneeName || "").toLowerCase().includes(q) ||
          (f.notes || "").toLowerCase().includes(q) ||
          leadName.includes(q)
        );
      }
      return true;
    });
  }, [scopedFollowups, statusChip, search, leadMap]);

  const groupedFollowups = useMemo(() => {
    const groups: Record<string, any[]> = {};
    for (const f of filteredFollowups) {
      const k = f.scheduledDate || "Unscheduled";
      if (!groups[k]) groups[k] = [];
      groups[k].push(f);
    }
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredFollowups]);

  // Unified Calendar Grid events (Follow-Ups, Meetings, and Calls)
  const calendarEvents = useMemo(() => {
    const fupEvents = scopedFollowups.map((f) => ({
      key: `fup-${f.id}`,
      raw: f,
      kind: f.type === "Meeting" ? ("Meetings" as const) : ("Follow-Ups" as const),
      badge: f.type === "Meeting" ? "Meeting" : "Follow-Up",
      date: f.scheduledDate || "",
      time: f.scheduledTime || "10:00",
      title: f.title,
      status: f.status,
      owner: f.assigneeName,
      leadId: f.leadId,
      notes: f.notes,
      color: f.type === "Meeting" ? "#E6CFF2" : f.status === "Done" ? "#D4EDBC" : f.status === "Missed" ? "#FFCFC9" : "#BFE1F6",
    }));
    const callEvents = scopedCalls.map((c) => ({
      key: `call-${c.id}`,
      raw: null as any,
      kind: "Calls" as const,
      badge: `${c.direction || "Call"} Call`,
      date: (c.calledAt || "").slice(0, 10),
      time: (c.calledAt || "").slice(11, 16) || "—",
      title: c.contactName || c.phone || "Call Log",
      status: c.status,
      owner: c.userName || "",
      leadId: c.leadId,
      notes: c.notes,
      color: "#FFE5A0",
    }));
    return [...fupEvents, ...callEvents].filter((ev) => calTypeFilter === "All" || ev.kind === calTypeFilter);
  }, [scopedFollowups, scopedCalls, calTypeFilter]);

  const calendarCells = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday start
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { date: string; dayNum: number | null; items: typeof calendarEvents }[] = [];
    for (let i = 0; i < startOffset; i++) cells.push({ date: `pad-${i}`, dayNum: null, items: [] });
    for (let d = 1; d <= daysInMonth; d++) {
      const dIso = isoDate(new Date(year, month, d));
      cells.push({
        date: dIso,
        dayNum: d,
        items: calendarEvents.filter((ev) => ev.date === dIso)
      });
    }
    return cells;
  }, [calMonth, calendarEvents]);

  const upcomingRail = useMemo(() => {
    if (selectedCalDate) return calendarEvents.filter((ev) => ev.date === selectedCalDate);
    const tIso = isoDate(new Date());
    return calendarEvents.filter((ev) => ev.date >= tIso && ev.status !== "Cancelled").slice(0, 12);
  }, [calendarEvents, selectedCalDate]);

  // Leaderboard stats (prefers GET /coreapi/follow-ups/summary when available)
  const leaderboard = useMemo(() => {
    const tIso = isoDate(new Date());
    const myItems = items.filter((f) => !user || f.assigneeId === user.id);
    const fallbackToday = myItems.filter((f) => f.scheduledDate === tIso).length;
    const fallbackDone = myItems.filter((f) => f.status === "Done").length;
    const fallbackPending = myItems.filter((f) => f.status === "Pending" || f.status === "Rescheduled").length;
    const fallbackOverdue = myItems.filter((f) => f.status === "Missed" || (f.status === "Pending" && f.scheduledDate < tIso)).length;

    const mdp = summaryData?.myDayPlan;
    const todayCount = mdp?.total ?? fallbackToday;
    const completedCount = mdp?.completed ?? mdp?.done ?? fallbackDone;
    const pendingCount = mdp?.pending ?? fallbackPending;
    const overdueCount = mdp?.overdue ?? mdp?.missed ?? fallbackOverdue;

    const meetings = scopedFollowups.filter((f) => f.type === "Meeting");
    const callbacks = scopedFollowups.filter((f) => f.type === "Callback");
    const ms = summaryData?.meetingSummary;
    const cs = summaryData?.callSummary;

    const perUser = users
      .map((u) => {
        const uItems = scopedFollowups.filter((f) => f.assigneeId === u.id);
        const done = uItems.filter((f) => f.status === "Done").length;
        const missed = uItems.filter((f) => f.status === "Missed").length;
        const pending = uItems.filter((f) => f.status === "Pending" || f.status === "Rescheduled").length;
        const pct = uItems.length ? Math.round((done / uItems.length) * 100) : 0;
        return { id: u.id, name: u.name, roleName: u.roleName, total: uItems.length, done, missed, pending, pct };
      })
      .sort((a, b) => b.done - a.done || b.pct - a.pct);

    return {
      myDayPlan: { todayCount, completedCount, pendingCount, overdueCount },
      meetingSummary: {
        total: ms?.total ?? meetings.length,
        done: ms?.done ?? meetings.filter((m) => m.status === "Done").length,
        pending: ms?.pending ?? meetings.filter((m) => m.status === "Pending").length
      },
      callSummary: {
        totalCalls: cs?.callLogsTotal ?? scopedCalls.length,
        completedCalls: cs?.completedCalls ?? scopedCalls.filter((c) => c.status === "Completed").length,
        callbacksPending: cs?.pending ?? callbacks.filter((c) => c.status === "Pending").length
      },
      perUser,
      topPerformer: perUser[0] || null
    };
  }, [items, user, scopedFollowups, scopedCalls, users, summaryData]);

  const filteredCalls = useMemo(() => {
    if (!callSearch.trim()) return scopedCalls;
    const q = callSearch.toLowerCase();
    return scopedCalls.filter(
      (c) =>
        (c.contactName || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.userName || "").toLowerCase().includes(q) ||
        (c.notes || "").toLowerCase().includes(q)
    );
  }, [scopedCalls, callSearch]);

  const todayIso = isoDate(new Date());

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Follow Ups</h1>
        <div className="flex gap-2">
          <button onClick={() => setCallModalOpen(true)} className="btn-outline-primary px-3.5 py-2 text-xs">
            + Add Call Log
          </button>
          <button onClick={() => setFupModalOpen(true)} className="btn-primary px-4 py-2 text-xs">
            + Add Follow Up
          </button>
        </div>
      </div>

      {/* Tabs (Leaderboard visible to Admins only) */}
      <div className="flex flex-wrap gap-2">
        {visibleTabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              tab === t ? "bg-[#fc5e6a] text-white" : "bg-white border border-[#ececec]"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Shared Date Chips + User Filter */}
      <div className="card-surface flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["All", "Today", "Yesterday", "Tomorrow", "This Week", "This Month", "Custom"] as const).map((dc) => (
            <button
              key={dc}
              onClick={() => setDateChip(dc)}
              className={`rounded-full px-3 py-1 font-semibold ${
                dateChip === dc ? "bg-[#fee1e3] text-[#fc5e6a]" : "bg-[#f3f3f3] text-gray-700 hover:bg-gray-200"
              }`}
            >
              {dc === "All" ? "All Dates" : dc}
            </button>
          ))}
          {dateChip === "Custom" && (
            <div className="flex items-center gap-1.5 ml-1">
              <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="rounded border px-2 py-1" />
              <span>to</span>
              <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="rounded border px-2 py-1" />
            </div>
          )}
        </div>

        <select
          value={selectedUserId}
          onChange={(e) => setSelectedUserId(e.target.value)}
          className="rounded-lg border border-[#ececec] bg-white px-3 py-1.5 text-xs font-semibold"
        >
          <option value="ALL">All Users</option>
          {users.map((u) => (
            <option key={u.id} value={String(u.id)}>
              {u.name}
            </option>
          ))}
        </select>
      </div>

      {/* TAB 1: LEADERBOARD (Admin only) */}
      {isAdmin && tab === "Leaderboard" && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            {/* My Day Plan */}
            <div className="card-surface p-4 space-y-3">
              <h3 className="text-sm font-bold">My Day Plan</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-[#f8f8fa] p-3">
                  <div className="text-gray-500">Today's Followups</div>
                  <div className="mt-1 text-lg font-bold">{leaderboard.myDayPlan.todayCount}</div>
                </div>
                <div className="rounded-lg bg-green-50 p-3">
                  <div className="text-green-700">Completed</div>
                  <div className="mt-1 text-lg font-bold text-green-700">{leaderboard.myDayPlan.completedCount}</div>
                </div>
                <div className="rounded-lg bg-blue-50 p-3">
                  <div className="text-[#007aff]">Pending</div>
                  <div className="mt-1 text-lg font-bold text-[#007aff]">{leaderboard.myDayPlan.pendingCount}</div>
                </div>
                <div className="rounded-lg bg-red-50 p-3">
                  <div className="text-red-600">Overdue</div>
                  <div className="mt-1 text-lg font-bold text-red-600">{leaderboard.myDayPlan.overdueCount}</div>
                </div>
              </div>
            </div>

            {/* Meeting Summary */}
            <div className="card-surface p-4 space-y-3">
              <h3 className="text-sm font-bold">Meeting Summary</h3>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-[#f3e8ff] p-3">
                  <div className="text-purple-700">Total</div>
                  <div className="mt-1 text-lg font-bold text-purple-800">{leaderboard.meetingSummary.total}</div>
                </div>
                <div className="rounded-lg bg-green-50 p-3">
                  <div className="text-green-700">Done</div>
                  <div className="mt-1 text-lg font-bold text-green-700">{leaderboard.meetingSummary.done}</div>
                </div>
                <div className="rounded-lg bg-amber-50 p-3">
                  <div className="text-amber-700">Pending</div>
                  <div className="mt-1 text-lg font-bold text-amber-700">{leaderboard.meetingSummary.pending}</div>
                </div>
              </div>
            </div>

            {/* Call Summary */}
            <div className="card-surface p-4 space-y-3">
              <h3 className="text-sm font-bold">Call Summary</h3>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-[#e0f2fe] p-3">
                  <div className="text-[#007aff]">Logged Calls</div>
                  <div className="mt-1 text-lg font-bold text-[#007aff]">{leaderboard.callSummary.totalCalls}</div>
                </div>
                <div className="rounded-lg bg-green-50 p-3">
                  <div className="text-green-700">Connected</div>
                  <div className="mt-1 text-lg font-bold text-green-700">{leaderboard.callSummary.completedCalls}</div>
                </div>
                <div className="rounded-lg bg-[#fee1e3] p-3">
                  <div className="text-[#fc5e6a]">Pending CB</div>
                  <div className="mt-1 text-lg font-bold text-[#fc5e6a]">{leaderboard.callSummary.callbacksPending}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Performance Section */}
          <div className="card-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold">Performance</h3>
              {leaderboard.topPerformer && (
                <div className="flex items-center gap-2 rounded-full bg-amber-50 border border-amber-200 px-3.5 py-1 text-xs font-bold text-amber-800">
                  <span className="material-icons !text-base text-amber-500">emoji_events</span>
                  TOP PERFORMER - THIS WEEK: {leaderboard.topPerformer.name} ({leaderboard.topPerformer.pct}%)
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {leaderboard.perUser.map((u) => {
                const r = 24;
                const circ = 2 * Math.PI * r;
                const dash = (u.pct / 100) * circ;
                return (
                  <div key={u.id} className="flex items-center gap-3 rounded-xl border border-[#ececec] p-3.5 text-xs">
                    <svg width="64" height="64" className="shrink-0 -rotate-90">
                      <circle cx="32" cy="32" r={r} stroke="#f3f3f3" strokeWidth="6" fill="none" />
                      <circle
                        cx="32"
                        cy="32"
                        r={r}
                        stroke="#fc5e6a"
                        strokeWidth="6"
                        fill="none"
                        strokeDasharray={`${dash} ${circ}`}
                        strokeLinecap="round"
                      />
                      <text
                        x="32"
                        y="36"
                        textAnchor="middle"
                        className="rotate-90 origin-center fill-[#1d1b20] text-[11px] font-bold"
                      >
                        {u.pct}%
                      </text>
                    </svg>
                    <div className="min-w-0">
                      <div className="font-bold truncate">{u.name}</div>
                      <div className="text-[11px] text-gray-500 truncate">{u.roleName}</div>
                      <div className="mt-1 flex flex-wrap gap-2 text-[11px]">
                        <span className="text-green-600 font-semibold">{u.done} Done</span>
                        <span className="text-[#007aff]">{u.pending} Pending</span>
                        <span className="text-red-500">{u.missed} Missed</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2 & 5: CALENDAR VIEW / INDIVIDUAL OVERVIEW (Follow-Ups, Meetings & Calls) */}
      {(tab === "Individual Overview" || tab === "Calendar View") && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card-surface p-4 lg:col-span-2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold">
                  {calMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
                </h3>
                <div className="flex flex-wrap gap-1 text-[11px]">
                  {(["All", "Follow-Ups", "Meetings", "Calls"] as const).map((cf) => (
                    <button
                      key={cf}
                      onClick={() => setCalTypeFilter(cf)}
                      className={`rounded-full px-2.5 py-0.5 font-semibold ${
                        calTypeFilter === cf ? "bg-[#fee1e3] text-[#fc5e6a]" : "bg-[#f3f3f3] text-gray-600"
                      }`}
                    >
                      {cf}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}
                  className="rounded border px-2.5 py-1 hover:bg-gray-50"
                >
                  Prev
                </button>
                <button
                  onClick={() => {
                    const n = new Date();
                    setCalMonth(new Date(n.getFullYear(), n.getMonth(), 1));
                    setSelectedCalDate(isoDate(n));
                  }}
                  className="rounded border px-2.5 py-1 font-semibold text-[#fc5e6a]"
                >
                  Today
                </button>
                <button
                  onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}
                  className="rounded border px-2.5 py-1 hover:bg-gray-50"
                >
                  Next
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-gray-500">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell) => {
                if (!cell.dayNum) return <div key={cell.date} className="min-h-[76px] rounded-lg bg-[#fafafa]" />;
                const isToday = cell.date === todayIso;
                const isSelected = cell.date === selectedCalDate;
                return (
                  <button
                    key={cell.date}
                    onClick={() => setSelectedCalDate(isSelected ? "" : cell.date)}
                    className={`flex min-h-[76px] flex-col items-start rounded-lg border p-1.5 text-left text-[11px] transition ${
                      isSelected
                        ? "border-[#fc5e6a] bg-[#fee1e3]/40"
                        : isToday
                          ? "border-[#007aff] bg-blue-50/40"
                          : "border-[#ececec] bg-white hover:bg-[#f8f8fa]"
                    }`}
                  >
                    <span className={`font-bold ${isToday ? "text-[#007aff]" : "text-gray-700"}`}>{cell.dayNum}</span>
                    <div className="mt-1 w-full space-y-0.5">
                      {cell.items.slice(0, 2).map((ev) => (
                        <div
                          key={ev.key}
                          onClick={(e) => {
                            if (ev.raw) {
                              e.stopPropagation();
                              setDetailsTarget(ev.raw);
                            }
                          }}
                          className="truncate rounded px-1 py-0.5 text-[10px] font-medium"
                          style={{ backgroundColor: ev.color }}
                        >
                          {ev.time} {ev.title}
                        </div>
                      ))}
                      {cell.items.length > 2 && (
                        <div className="text-[10px] font-semibold text-gray-500">+{cell.items.length - 2} more</div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="card-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {selectedCalDate ? `Schedule · ${selectedCalDate}` : "Upcoming Follow-Ups, Meetings & Calls"}
              </h3>
              {selectedCalDate && (
                <button onClick={() => setSelectedCalDate("")} className="text-xs font-semibold text-[#007aff]">
                  Show All
                </button>
              )}
            </div>
            {upcomingRail.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-400">No follow-ups, meetings, or calls in this view.</div>
            ) : (
              <div className="space-y-2 max-h-[480px] overflow-y-auto">
                {upcomingRail.map((ev) => (
                  <div
                    key={ev.key}
                    onClick={() => ev.raw && setDetailsTarget(ev.raw)}
                    className={`rounded-xl border border-[#ececec] p-3 text-xs space-y-1.5 ${
                      ev.raw ? "cursor-pointer hover:border-[#fc5e6a]/50 hover:bg-[#fcfcfd]" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <StatusBadge label={ev.badge} color={ev.color} />
                      <StatusBadge label={ev.status} color={ev.status === "Done" || ev.status === "Completed" ? "#D4EDBC" : "#BFE1F6"} />
                    </div>
                    <div className="font-semibold">{ev.title}</div>
                    <div className="text-gray-500">
                      {ev.date} at {ev.time} · {ev.owner}
                    </div>
                    {ev.notes && <div className="text-[11px] text-gray-500">{ev.notes}</div>}
                    {ev.leadId && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/leadConfig/${ev.leadId}?tab=details&subtab=followups`);
                        }}
                        className="text-[#007aff] font-semibold hover:underline"
                      >
                        Open Lead ({leadMap[ev.leadId]?.clientName || `#${ev.leadId}`}) →
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: FOLLOW UPS (Date-grouped Cards + Status Pills + Quick Actions) */}
      {tab === "Follow Ups" && (
        <div className="card-surface p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {statusPillCounts.map((sp) => (
                <button
                  key={sp.key}
                  onClick={() => setStatusChip(sp.key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    statusChip === sp.key ? "bg-[#fee1e3] text-[#fc5e6a] font-semibold" : "bg-[#f3f3f3] text-gray-700"
                  }`}
                >
                  {sp.key} ({sp.count})
                </button>
              ))}
            </div>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, lead, assignee..."
              className="w-60 rounded-lg border border-[#ececec] px-3 py-1.5 text-xs"
            />
          </div>

          {groupedFollowups.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-400">No follow-ups match these filters.</div>
          ) : (
            <div className="space-y-4">
              {groupedFollowups.map(([dateKey, groupItems]) => (
                <div key={dateKey} className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                    <span className="material-icons !text-sm text-[#fc5e6a]">calendar_today</span>
                    <span>{dateKey === todayIso ? `Today · ${dateKey}` : dateKey}</span>
                    <span className="rounded-full bg-[#f3f3f3] px-2 py-0.5 text-[11px]">{groupItems.length}</span>
                  </div>

                  {groupItems.map((f) => {
                    const matchedLead = f.leadId ? leadMap[f.leadId] : null;
                    return (
                      <div
                        key={f.id}
                        onClick={() => setDetailsTarget(f)}
                        className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ececec] p-3.5 text-xs hover:border-[#fc5e6a]/50 hover:bg-[#fcfcfd]"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge label={f.type} color="#E6CFF2" />
                            <StatusBadge
                              label={f.status}
                              color={
                                f.status === "Done"
                                  ? "#D4EDBC"
                                  : f.status === "Missed" || f.status === "Cancelled"
                                    ? "#FFCFC9"
                                    : "#BFE1F6"
                              }
                            />
                            <StatusBadge label={f.priority} color={f.priority === "High" ? "#FFBCBC" : "#FFE5A0"} />
                            {Number(f.rescheduleCount || 0) > 0 && (
                              <StatusBadge label={`Rescheduled ${f.rescheduleCount}x`} color="#FFE5A0" />
                            )}
                            <span className="font-semibold text-sm">{f.title}</span>
                          </div>
                          <div className="mt-1 text-gray-500">
                            {f.scheduledTime} · Assignee: <strong>{f.assigneeName}</strong>
                            {f.leadId && (
                              <>
                                {" "}
                                · Lead:{" "}
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigate(`/leadConfig/${f.leadId}?tab=details&subtab=followups`);
                                  }}
                                  className="font-semibold text-[#007aff] hover:underline"
                                >
                                  LD-{String(f.leadId).padStart(4, "0")} {matchedLead ? `· ${matchedLead.clientName}` : ""}
                                </button>
                              </>
                            )}
                            {f.meetLink && (
                              <>
                                {" "}
                                ·{" "}
                                <a
                                  href={f.meetLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-[#007aff] underline"
                                >
                                  Meet Link
                                </a>
                              </>
                            )}
                          </div>
                          {f.notes && <div className="mt-1 text-gray-600">{f.notes}</div>}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          {f.status !== "Done" && (
                            <button
                              onClick={() => setDoneTarget(f)}
                              className="rounded border border-green-300 bg-green-50 px-2.5 py-1 font-semibold text-green-700"
                            >
                              Mark Done
                            </button>
                          )}
                          <button
                            onClick={() => setRescheduleTarget(f)}
                            className="rounded border px-2.5 py-1 font-semibold text-gray-700 hover:bg-gray-50"
                          >
                            Reschedule
                          </button>
                          {f.status !== "Cancelled" && (
                            <button
                              onClick={async () => {
                                await api(`/coreapi/follow-ups/${f.id}`, {
                                  method: "PATCH",
                                  body: JSON.stringify({ status: "Cancelled" })
                                });
                                emitFollowUpsChanged();
                                await load();
                              }}
                              className="rounded border border-red-200 px-2.5 py-1 font-semibold text-red-600"
                            >
                              Cancel
                            </button>
                          )}
                          <a href={`/coreapi/follow-ups/${f.id}/ics`} className="rounded border px-2.5 py-1 text-[11px] font-semibold text-[#007aff]">
                            Download .ics
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: CALL LOGS */}
      {tab === "Call Logs" && (
        <div className="card-surface p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              value={callSearch}
              onChange={(e) => setCallSearch(e.target.value)}
              placeholder="Search contact, phone, agent, notes..."
              className="w-64 rounded-lg border border-[#ececec] px-3 py-1.5 text-xs"
            />
            <button onClick={() => setCallModalOpen(true)} className="btn-primary px-3.5 py-1.5 text-xs">
              + Add Call Log
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[#f8f8fa] text-gray-600">
                <tr>
                  <th className="p-2.5">Direction</th>
                  <th className="p-2.5">Lead</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Agent</th>
                  <th className="p-2.5">Customer No.</th>
                  <th className="p-2.5">Notes</th>
                  <th className="p-2.5">Duration</th>
                  <th className="p-2.5">Created At</th>
                </tr>
              </thead>
              <tbody>
                {filteredCalls.map((c) => (
                  <tr key={c.id} className="border-b hover:bg-[#f8f8fa]">
                    <td className="p-2.5">
                      <StatusBadge label={c.direction} color={c.direction === "Inbound" ? "#BFE1F6" : "#E6CFF2"} />
                    </td>
                    <td className="p-2.5 font-semibold">
                      {c.leadId ? (
                        <button
                          onClick={() => navigate(`/leadConfig/${c.leadId}?tab=details&subtab=calls`)}
                          className="text-[#007aff] hover:underline"
                        >
                          {c.contactName || `Lead #${c.leadId}`}
                        </button>
                      ) : (
                        <span>{c.contactName || "—"}</span>
                      )}
                    </td>
                    <td className="p-2.5">
                      <StatusBadge label={c.status} color={c.status === "Completed" ? "#D4EDBC" : "#FFE5A0"} />
                    </td>
                    <td className="p-2.5">{c.userName || "—"}</td>
                    <td className="p-2.5 whitespace-nowrap">{c.phone}</td>
                    <td className="p-2.5 max-w-[220px] truncate" title={c.notes || ""}>{c.notes || "—"}</td>
                    <td className="p-2.5 whitespace-nowrap">{c.durationSec}s</td>
                    <td className="p-2.5 whitespace-nowrap">{(c.calledAt || "").slice(0, 16).replace("T", " ")}</td>
                  </tr>
                ))}
                {filteredCalls.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-gray-400">
                      No call logs found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <FollowUpCreateModal open={fupModalOpen} onClose={() => setFupModalOpen(false)} leads={leads} users={users} onSaved={load} />
      <CallLogCreateModal open={callModalOpen} onClose={() => setCallModalOpen(false)} leads={leads} onSaved={load} />
      <FollowUpDetailsModal followUp={detailsTarget} users={users} onClose={() => setDetailsTarget(null)} onSaved={load} />
      <RescheduleFollowUpModal followUp={rescheduleTarget} onClose={() => setRescheduleTarget(null)} onSaved={load} />
      <MarkAsDoneModal followUp={doneTarget} onClose={() => setDoneTarget(null)} onSaved={load} />
    </div>
  );
}
