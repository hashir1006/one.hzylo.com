import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, downloadFile, formatINR } from "../lib/api";
import { ChartCard, Modal, StatusBadge } from "../components/ui";

export function LeadsPage({ workspace = false }: { workspace?: boolean }) {
  const navigate = useNavigate();
  const [leads, setLeads] = useState<any[]>([]);
  const [statuses, setStatuses] = useState<any[]>([]);
  const [formCfg, setFormCfg] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [quickChip, setQuickChip] = useState<string>("ALL");
  const [wsTab, setWsTab] = useState<"Leads" | "Leads Overview" | "Followups" | "Call Logs">("Leads");
  const [followups, setFollowups] = useState<any[]>([]);
  const [callLogs, setCallLogs] = useState<any[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [copied, setCopied] = useState(false);
  const [sortAsc, setSortAsc] = useState(false);

  const load = async () => {
    const [list, cfg, fc] = await Promise.all([
      api<any[]>(workspace ? "/crmapi/myLeads" : "/crmapi/allLeads", { method: "POST" }),
      api<any[]>("/coreapi/account/leadConfig?type=LEAD_STATUS"),
      api("/coreapi/leadAndVendorForm/LEAD")
    ]);
    setLeads(list);
    setStatuses(cfg);
    setFormCfg(fc);
    if (workspace) {
      const [fups, clogs] = await Promise.all([api<any[]>("/coreapi/follow-ups"), api<any[]>("/crmapi/call-logs")]);
      setFollowups(fups);
      setCallLogs(clogs);
    }
  };

  useEffect(() => {
    load();
  }, [workspace]);

  const statusColorMap = Object.fromEntries(statuses.map((s) => [s.name, s.colorCode]));

  const filtered = leads
    .filter((l) => {
      if (statusFilter !== "ALL" && l.status !== statusFilter) return false;
      if (quickChip === "Hot" && l.status !== "Hot") return false;
      if (quickChip === "Prospect" && !l.isProspect) return false;
      if (quickChip === "Top" && l.rating < 4) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          l.clientName.toLowerCase().includes(q) ||
          l.phone.toLowerCase().includes(q) ||
          (l.projectName || "").toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => (sortAsc ? a.id - b.id : b.id - a.id));

  const totalValue = filtered.reduce((acc, x) => acc + Number(x.leadValue || 0), 0);
  const formUrl = `${window.location.origin}/form/lead/${formCfg?.formId || "makemyinteriors71"}`;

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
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

        <div className="flex items-center gap-3">
          <div className="card-surface px-4 py-2 text-xs">
            Leads Count <strong className="ml-1 text-sm">{filtered.length}</strong>
          </div>
          <div className="card-surface px-4 py-2 text-xs">
            Leads Value <strong className="ml-1 text-sm">{formatINR(totalValue)}</strong>
          </div>
          <button onClick={() => navigate("/addLead")} className="btn-primary px-4 py-2 text-xs">
            + New Lead
          </button>
          <div className="relative">
            <button onClick={() => setMenuOpen((o) => !o)} className="card-surface p-2">
              <span className="material-icons !text-base">more_vert</span>
            </button>
            {menuOpen && (
              <div className="absolute right-0 z-30 mt-1 w-52 rounded-lg border bg-white py-1 shadow-lg text-xs">
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    downloadFile("/crmapi/leads/export", "hzylo-leads.xlsx");
                  }}
                  className="block w-full px-4 py-2 text-left hover:bg-[#fee1e3]"
                >
                  Export Leads To Excel
                </button>
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    downloadFile("/crmapi/leads/template", "hzylo-lead-import-template.xlsx");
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
              </div>
            )}
          </div>
        </div>
      </div>

      {workspace && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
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
          <div className="flex gap-1.5">
            {["ALL", "Hot", "Top", "Prospect"].map((c) => (
              <button
                key={c}
                onClick={() => setQuickChip(c)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  quickChip === c ? "bg-[#fee1e3] text-[#fc5e6a]" : "bg-white border border-[#ececec]"
                }`}
              >
                {c === "ALL" ? "All Leads" : c}
              </button>
            ))}
          </div>
        </div>
      )}

      {workspace && wsTab === "Followups" ? (
        <div className="card-surface p-4 space-y-2">
          {followups.map((f) => (
            <div key={f.id} className="flex items-center justify-between rounded-lg border p-3 text-xs">
              <div>
                <div className="font-semibold">{f.title}</div>
                <div className="text-gray-500">{f.type} · {f.scheduledDate} {f.scheduledTime}</div>
              </div>
              <StatusBadge label={f.status} color="#BFE1F6" />
            </div>
          ))}
        </div>
      ) : workspace && wsTab === "Call Logs" ? (
        <div className="card-surface p-4 space-y-2">
          {callLogs.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border p-3 text-xs">
              <div>
                <div className="font-semibold">{c.contactName} ({c.phone})</div>
                <div className="text-gray-500">{c.direction} · {c.durationSec}s · {c.notes}</div>
              </div>
              <StatusBadge label={c.status} color="#D4EDBC" />
            </div>
          ))}
        </div>
      ) : (
        <div className="card-surface p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client, phone, project..."
              className="w-64 rounded-lg border border-[#ececec] px-3 py-1.5 text-xs"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#ececec] px-3 py-1.5 text-xs"
            >
              <option value="ALL">Status {statuses.length}/{statuses.length}</option>
              {statuses.map((s) => (
                <option key={s.id} value={s.name}>{s.name}</option>
              ))}
            </select>
            <button onClick={() => setSortAsc((s) => !s)} className="rounded-lg border border-[#ececec] px-3 py-1.5 text-xs">
              Sort {sortAsc ? "↑" : "↓"}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#ececec] bg-[#f8f8fa] text-gray-600">
                <tr>
                  <th className="p-2.5">ID</th>
                  <th className="p-2.5">Client Name</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Phone</th>
                  {workspace && <th className="p-2.5">Email</th>}
                  <th className="p-2.5">Project Name</th>
                  <th className="p-2.5">Assigned To</th>
                  {workspace && <th className="p-2.5">Budget</th>}
                  <th className="p-2.5">Description</th>
                  <th className="p-2.5">Latest Remark</th>
                  <th className="p-2.5">Source</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((l) => (
                  <tr key={l.id} className="border-b border-[#ececec] hover:bg-[#f8f8fa]">
                    <td className="p-2.5 font-semibold">#{l.id}</td>
                    <td className="p-2.5 font-medium">{l.clientName}</td>
                    <td className="p-2.5">
                      <select
                        value={l.status}
                        onChange={(e) => updateStatus(l.id, e.target.value)}
                        style={{ backgroundColor: statusColorMap[l.status] || "#E6E6E6" }}
                        className="rounded-full px-2.5 py-1 text-xs font-medium outline-none"
                      >
                        {statuses.map((s) => (
                          <option key={s.id} value={s.name}>{s.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2.5">{l.phone}</td>
                    {workspace && <td className="p-2.5">{l.email || "—"}</td>}
                    <td className="p-2.5">{l.projectName || "—"}</td>
                    <td className="p-2.5">{l.assignedToName || "—"}</td>
                    {workspace && <td className="p-2.5">{l.budget || "—"}</td>}
                    <td className="p-2.5 max-w-[180px] truncate">{l.description || "—"}</td>
                    <td className="p-2.5 max-w-[180px] truncate">{l.latestRemark || "—"}</td>
                    <td className="p-2.5">{l.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
    lead_value: 0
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
          Additional Information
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
          </div>
        )}
      </div>
    </form>
  );
}

export function LeadInsightsPage() {
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<"Overview" | "Team">("Overview");
  const [funnelMode, setFunnelMode] = useState<"Count" | "Value">("Count");

  useEffect(() => {
    api("/crmapi/lead-audit-dashboard", { method: "POST" }).then(setData);
  }, []);

  if (!data) return <div className="p-6 text-sm text-gray-500">Loading Insights...</div>;
  const ca = data.conversionAnalysis;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Insights</h1>
        <div className="flex gap-2">
          {(["Overview", "Team"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${tab === t ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
        {[
          ["Unassigned Leads", ca.unassignedLeads],
          ["Received", ca.received],
          ["Converted", ca.converted],
          ["Lost", ca.lost],
          ["Junk", ca.junk],
          ["Conversion Rate", `${ca.conversionRate}%`]
        ].map(([k, v]) => (
          <div key={String(k)} className="card-surface p-4">
            <div className="text-xs text-gray-500">{k}</div>
            <div className="mt-1 text-xl font-bold text-[#1d1b20]">{v}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <ChartCard
          title="Lead Count Trends (Weekly)"
          type="line"
          labels={data.weeklyTrends.map((w: any) => w.label)}
          datasets={[{ label: "Leads", data: data.weeklyTrends.map((w: any) => w.count), borderColor: "#fc5e6a", backgroundColor: "#fee1e3", fill: true }]}
        />
        <ChartCard
          title="Lead Source Overview"
          type="doughnut"
          labels={data.sourceOverview.map((s: any) => s.source)}
          datasets={[{ data: data.sourceOverview.map((s: any) => s.count), backgroundColor: ["#fc5e6a", "#007aff", "#34c759", "#c575f0", "#f68524", "#94a3b8"] }]}
          rightSlot={
            <button onClick={() => downloadFile("/crmapi/leads/export", "lead-source-data.xlsx")} className="text-xs font-semibold text-[#007aff]">
              Export Lead Source Data
            </button>
          }
        />
        <ChartCard
          title="Location Distribution"
          type="bar"
          labels={data.locationDistribution.map((l: any) => l.city)}
          datasets={[{ label: "Leads by City", data: data.locationDistribution.map((l: any) => l.count), backgroundColor: "#007aff" }]}
        />
        <ChartCard
          title="Sales Funnel Value Stages"
          type="bar"
          labels={data.funnelStages.map((f: any) => f.stage)}
          datasets={[
            {
              label: funnelMode === "Count" ? "Leads Count" : "Value (₹)",
              data: data.funnelStages.map((f: any) => (funnelMode === "Count" ? f.count : f.value)),
              backgroundColor: "#fc5e6a"
            }
          ]}
          rightSlot={
            <button onClick={() => setFunnelMode((m) => (m === "Count" ? "Value" : "Count"))} className="rounded bg-[#f3f3f3] px-2.5 py-1 text-xs font-semibold">
              Toggle: {funnelMode}
            </button>
          }
        />
      </div>
    </div>
  );
}

export function FollowUpsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [calls, setCalls] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [tab, setTab] = useState<"Team Overview" | "Individual Overview" | "Follow Ups" | "Call Logs">("Follow Ups");
  const [statusChip, setStatusChip] = useState("All");
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    followup_type: "Callback",
    lead_id: 1,
    title: "",
    meet_link: "",
    duration_minutes: 30,
    scheduled_date: new Date().toISOString().slice(0, 10),
    scheduled_time: "11:30",
    priority: "Medium",
    notes: ""
  });

  const load = async () => {
    const [f, c, l] = await Promise.all([
      api<any[]>("/coreapi/follow-ups"),
      api<any[]>("/crmapi/call-logs"),
      api<any[]>("/crmapi/allLeads", { method: "POST" })
    ]);
    setItems(f);
    setCalls(c);
    setLeads(l);
  };

  useEffect(() => {
    load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/coreapi/follow-ups", { method: "POST", body: JSON.stringify(form) });
    setModalOpen(false);
    setForm({ ...form, title: "", notes: "" });
    await load();
  };

  const filtered = items.filter((f) => statusChip === "All" || f.status === statusChip);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Follow Ups</h1>
        <button onClick={() => setModalOpen(true)} className="btn-primary px-4 py-2 text-xs">
          Add Follow Up
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["Team Overview", "Individual Overview", "Follow Ups", "Call Logs"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${tab === t ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === "Call Logs" ? (
        <div className="card-surface p-4 space-y-2">
          {calls.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border p-3 text-xs">
              <div>
                <div className="font-semibold">{c.contactName} · {c.phone}</div>
                <div className="text-gray-500">{c.direction} · {c.durationSec}s · {c.notes}</div>
              </div>
              <StatusBadge label={c.status} color="#D4EDBC" />
            </div>
          ))}
        </div>
      ) : (
        <div className="card-surface p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {["All", "Missed", "Pending", "Done", "Rescheduled", "Cancelled"].map((st) => (
              <button key={st} onClick={() => setStatusChip(st)} className={`rounded-full px-3 py-1 text-xs font-medium ${statusChip === st ? "bg-[#fee1e3] text-[#fc5e6a]" : "bg-[#f3f3f3]"}`}>
                {st}
              </button>
            ))}
          </div>

          {filtered.map((f) => (
            <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ececec] p-3.5 text-xs">
              <div>
                <div className="flex items-center gap-2">
                  <StatusBadge label={f.type} color="#E6CFF2" />
                  <span className="font-semibold text-sm">{f.title}</span>
                </div>
                <div className="mt-1 text-gray-500">
                  {f.scheduledDate} at {f.scheduledTime} · Assignee: {f.assigneeName}
                  {f.meetLink && <> · <a href={f.meetLink} target="_blank" className="text-[#007aff] underline">Meet Link</a></>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a href={`/coreapi/follow-ups/${f.id}/ics`} className="rounded border px-2.5 py-1 text-[11px] font-semibold text-[#007aff]">
                  .ICS Calendar
                </a>
                <select
                  value={f.status}
                  onChange={async (e) => {
                    await api(`/coreapi/follow-ups/${f.id}`, { method: "PATCH", body: JSON.stringify({ status: e.target.value }) });
                    await load();
                  }}
                  className="rounded-lg border px-2 py-1 text-xs"
                >
                  {["Pending", "Done", "Missed", "Rescheduled", "Cancelled"].map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} title="New Follow-Up" onClose={() => setModalOpen(false)}>
        <form onSubmit={create} className="space-y-3">
          <div className="flex gap-4 text-xs font-semibold">
            {(["Callback", "Meeting"] as const).map((t) => (
              <label key={t} className="flex items-center gap-1.5">
                <input type="radio" checked={form.followup_type === t} onChange={() => setForm({ ...form, followup_type: t })} />
                {t}
              </label>
            ))}
          </div>
          <div>
            <label className="text-xs font-semibold">LEAD *</label>
            <select value={form.lead_id} onChange={(e) => setForm({ ...form, lead_id: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
              {leads.map((l) => <option key={l.id} value={l.id}>{l.clientName} ({l.projectName || l.phone})</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold">TITLE *</label>
            <input required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          {form.followup_type === "Meeting" && (
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#f3f3f3] p-3">
              <div>
                <label className="text-xs font-semibold">MEET LINK</label>
                <input value={form.meet_link} onChange={(e) => setForm({ ...form, meet_link: e.target.value })} placeholder="https://meet.google.com/..." className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs" />
              </div>
              <div>
                <label className="text-xs font-semibold">DURATION (Minutes)</label>
                <input type="number" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })} className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs" />
              </div>
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold">DATE</label>
              <input type="date" value={form.scheduled_date} onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} className="mt-1 w-full rounded-lg border px-2 py-2 text-xs" />
            </div>
            <div>
              <label className="text-xs font-semibold">TIME</label>
              <input type="time" value={form.scheduled_time} onChange={(e) => setForm({ ...form, scheduled_time: e.target.value })} className="mt-1 w-full rounded-lg border px-2 py-2 text-xs" />
            </div>
            <div>
              <label className="text-xs font-semibold">PRIORITY</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="mt-1 w-full rounded-lg border px-2 py-2 text-xs">
                {["Low", "Medium", "High"].map((p) => <option key={p}>{p}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="btn-primary px-5 py-2 text-xs">Create</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
