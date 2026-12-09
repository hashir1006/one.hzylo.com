import React, { useEffect, useState } from "react";
import { api, downloadFile } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Modal, PlanGate, StatusBadge } from "../components/ui";

export function InspirationsPage() {
  const [tab, setTab] = useState<"Global" | "Custom">("Global");
  const [styles, setStyles] = useState<string[]>([]);
  const [styleFilter, setStyleFilter] = useState("All");
  const [items, setItems] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [style, setStyle] = useState("Contemporary");
  const [imageUrl, setImageUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const load = async () => {
    const [st, list] = await Promise.all([api<string[]>("/crmapi/inspirations/design-styles/global"), api<any[]>("/crmapi/inspirations")]);
    setStyles(st);
    setItems(list);
  };
  useEffect(() => {
    load();
  }, []);

  const filtered = items.filter((i) => i.scope === tab && (styleFilter === "All" || i.style === styleFilter));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold">Inspirations</h1>
          {(["Global", "Custom"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${tab === t ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>{t}</button>
          ))}
        </div>
        <button onClick={() => setOpen(true)} className="btn-primary px-4 py-2 text-xs">+ Add Inspiration</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {["All", ...styles].map((s) => (
          <button key={s} onClick={() => setStyleFilter(s)} className={`rounded-full px-3 py-1 text-xs ${styleFilter === s ? "bg-[#fee1e3] text-[#fc5e6a] font-semibold" : "bg-white border"}`}>{s}</button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
        {filtered.map((it) => (
          <div key={it.id} className="card-surface overflow-hidden">
            <img src={it.imageUrl} alt={it.title} className="h-48 w-full object-cover" />
            <div className="p-3 text-xs">
              <div className="font-semibold text-sm">{it.title}</div>
              <div className="mt-1 flex justify-between text-gray-500"><span>{it.style} · {it.roomType}</span></div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={open} title="Upload Inspiration" onClose={() => setOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData();
            fd.append("title", title);
            fd.append("style", style);
            fd.append("scope", tab);
            fd.append("image_url", imageUrl);
            if (file) fd.append("file", file);
            await api("/crmapi/inspirations", { method: "POST", body: fd });
            setOpen(false);
            setTitle("");
            load();
          }}
          className="space-y-3 text-xs"
        >
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="w-full rounded border px-3 py-2" />
          <select value={style} onChange={(e) => setStyle(e.target.value)} className="w-full rounded border px-3 py-2">
            {styles.map((s) => <option key={s}>{s}</option>)}
          </select>
          <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="Image URL (or upload file below)" className="w-full rounded border px-3 py-2" />
          <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <button type="submit" className="btn-primary w-full py-2">Upload Now</button>
        </form>
      </Modal>
    </div>
  );
}

export function VirtualTourPage() {
  const [tours, setTours] = useState<any[]>([]);
  const [tab, setTab] = useState<"All" | "Virtual Tours" | "Concept board">("All");
  const [viewer, setViewer] = useState<any>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");

  const load = () => api<any[]>("/aicoreapi/virtual-tours").then(setTours);
  useEffect(() => {
    load();
  }, []);

  const filtered = tours.filter((t) => tab === "All" || t.tourType === tab);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Virtual Tour Dashboard <span className="text-xs font-normal text-gray-500">· Hzylo Tours</span></h1>
        </div>
        <button onClick={() => setCreateOpen(true)} className="btn-primary px-4 py-2 text-xs">Create</button>
      </div>
      <div className="flex gap-2">
        {(["All", "Virtual Tours", "Concept board"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${tab === t ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>{t}</button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
        {filtered.map((t) => (
          <div key={t.id} onClick={() => setViewer(t)} className="card-surface cursor-pointer overflow-hidden hover:border-[#fc5e6a]">
            <img src={t.thumbnailUrl} alt={t.title} className="h-44 w-full object-cover" />
            <div className="p-3.5 text-xs">
              <StatusBadge label={t.tourType} color="#E6CFF2" />
              <div className="mt-1.5 font-bold text-sm">{t.title}</div>
              <div className="text-gray-500">{t.projectName}</div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={!!viewer} title={viewer?.title || ""} onClose={() => setViewer(null)} widthClass="max-w-3xl">
        {viewer && (
          <div className="space-y-3">
            <img src={viewer.scenes?.[0]?.image || viewer.thumbnailUrl} alt={viewer.title} className="w-full rounded-xl max-h-96 object-cover" />
            <p className="text-xs text-gray-600">Interactive walkthrough preview for {viewer.projectName || "Project"} (vtour.hzylo).</p>
          </div>
        )}
      </Modal>
      <Modal open={createOpen} title="Create Virtual Tour / Concept Board" onClose={() => setCreateOpen(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api("/aicoreapi/virtual-tours", { method: "POST", body: JSON.stringify({ title, project_name: "Koregaon Park 4BHK" }) }); setCreateOpen(false); setTitle(""); load(); }} className="space-y-3 text-xs">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tour Title" className="w-full rounded border px-3 py-2" />
          <button type="submit" className="btn-primary w-full py-2">Create</button>
        </form>
      </Modal>
    </div>
  );
}

export function AttendancePage({ mode }: { mode: "my" | "admin" | "live" }) {
  const { user } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ request_type: "Leave Request", leave_type: "Casual", start_date: new Date().toISOString().slice(0, 10), end_date: new Date().toISOString().slice(0, 10), half_day: false, reason: "" });

  const load = async () => {
    const [st, lv, sum] = await Promise.all([
      api("/coreapi/presence/leave/yearLeaveStatistics"),
      api<any[]>(mode === "admin" ? "/coreapi/presence/leave/companyWithStatus" : `/coreapi/presence/leave/userLeavesWithStatus?userId=${user?.id || 1}`),
      api("/coreapi/presence/dashboard-summary")
    ]);
    setStats(st);
    setLeaves(lv);
    setSummary(sum);
  };
  useEffect(() => {
    load();
  }, [mode, user?.id]);

  const applyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/coreapi/presence/leave", { method: "POST", body: JSON.stringify(form) });
    setModalOpen(false);
    setForm({ ...form, reason: "" });
    await load();
  };

  if (mode === "live") {
    return (
      <PlanGate requiredPlan="Enterprise" featureTitle="Unlock Advanced Attendance Tracking" subtitle="Real-time GPS field check-ins, geo-fenced site visits, and live employee locations." bullets={["Live Map Pins", "Field Visit Tracking", "Geo-Fence Alerts", "Site Checkout Approvals"]}>
        <div className="space-y-4">
          <h1 className="text-xl font-bold">Live Attendance Tracker</h1>
          <div className="card-surface overflow-x-auto p-4">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">Employee</th><th className="p-2">Date</th><th className="p-2">Check-In</th><th className="p-2">Location</th><th className="p-2">Coordinates</th></tr></thead>
              <tbody>
                {(summary?.records || []).map((r: any) => (
                  <tr key={r.id} className="border-b"><td className="p-2 font-semibold">{r.userName}</td><td className="p-2">{r.workDate}</td><td className="p-2">{r.checkInTime}</td><td className="p-2">{r.checkInLocation}</td><td className="p-2 font-mono">{r.lat}, {r.lng}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </PlanGate>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{mode === "admin" ? "Attendance Report" : "Attendance Dashboard"}</h1>
        <div className="flex gap-2">
          <button onClick={() => downloadFile("/crmapi/reports/manpower?format=xlsx", "attendance-report.xlsx")} className="rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold">Export to Excel</button>
          <button onClick={() => setModalOpen(true)} className="btn-primary px-4 py-1.5 text-xs">Apply (Leave/WFH)</button>
        </div>
      </div>

      {mode === "my" && stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="card-surface p-4"><div className="text-xs text-gray-500">Available / Paid Leaves</div><div className="text-xl font-bold">{stats.availablePaidLeaves}</div></div>
          <div className="card-surface p-4"><div className="text-xs text-gray-500">Paid Leaves Used</div><div className="text-xl font-bold">{stats.paidLeavesUsed}</div></div>
          <div className="card-surface p-4"><div className="text-xs text-gray-500">Unpaid Leaves</div><div className="text-xl font-bold">{stats.unpaidLeaves}</div></div>
          <div className="card-surface p-4"><div className="text-xs text-gray-500">Work From Home</div><div className="text-xl font-bold">{stats.wfhUsed}</div></div>
        </div>
      )}

      {mode === "admin" && summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="card-surface p-4"><div className="text-xs text-gray-500">Total Employees</div><div className="text-xl font-bold">{summary.totalEmployees}</div></div>
          <div className="card-surface p-4"><div className="text-xs text-gray-500">Total Checkin</div><div className="text-xl font-bold text-green-600">{summary.totalCheckin}</div></div>
          <div className="card-surface p-4"><div className="text-xs text-gray-500">On Leave</div><div className="text-xl font-bold text-amber-600">{summary.onLeave}</div></div>
          <div className="card-surface p-4"><div className="text-xs text-gray-500">Work From Home</div><div className="text-xl font-bold text-[#007aff]">{summary.workFromHome}</div></div>
        </div>
      )}

      <div className="card-surface overflow-x-auto p-4">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">Employee</th><th className="p-2">Type</th><th className="p-2">Dates</th><th className="p-2">Days</th><th className="p-2">Reason</th><th className="p-2">Status</th>{mode === "admin" && <th className="p-2">Action</th>}</tr></thead>
          <tbody>
            {leaves.map((l) => (
              <tr key={l.id} className="border-b">
                <td className="p-2 font-medium">{l.userName || user?.name}</td>
                <td className="p-2">{l.requestType} ({l.leaveType})</td>
                <td className="p-2">{l.startDate} → {l.endDate}</td>
                <td className="p-2">{l.daysCount}</td>
                <td className="p-2">{l.reason}</td>
                <td className="p-2"><StatusBadge label={l.status} color={l.status === "Approved" ? "#D4EDBC" : "#FFE5A0"} /></td>
                {mode === "admin" && (
                  <td className="p-2 flex gap-2">
                    <button onClick={async () => { await api(`/coreapi/presence/leave/${l.id}?status=Approved`, { method: "PATCH" }); load(); }} className="text-green-600 font-semibold">Approve</button>
                    <button onClick={async () => { await api(`/coreapi/presence/leave/${l.id}?status=Rejected`, { method: "PATCH" }); load(); }} className="text-red-600 font-semibold">Reject</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={modalOpen} title="Leave Request" onClose={() => setModalOpen(false)}>
        <form onSubmit={applyLeave} className="space-y-3 text-xs">
          <select value={form.request_type} onChange={(e) => setForm({ ...form, request_type: e.target.value, half_day: false })} className="w-full rounded border px-3 py-2">
            <option>Leave Request</option>
            <option>Apply for WFH</option>
          </select>
          {form.request_type === "Leave Request" && (
            <select value={form.leave_type} onChange={(e) => setForm({ ...form, leave_type: e.target.value })} className="w-full rounded border px-3 py-2">
              {["Sick", "Casual", "Unpaid", "Other"].map((t) => <option key={t}>{t}</option>)}
            </select>
          )}
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="rounded border px-3 py-2" />
            <input type="date" disabled={form.half_day} value={form.half_day ? form.start_date : form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className="rounded border px-3 py-2 disabled:bg-gray-100" />
          </div>
          {form.request_type === "Leave Request" && (
            <label className="flex items-center gap-2 text-gray-600">
              <input type="checkbox" checked={form.half_day} onChange={(e) => setForm({ ...form, half_day: e.target.checked })} />
              Half day (uses 0.5 leave day)
            </label>
          )}
          <textarea maxLength={250} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Reason (max 250 chars)" className="w-full rounded border px-3 py-2" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2">Cancel</button>
            <button type="submit" className="btn-primary px-5 py-2">Done</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function OrganizationsPage() {
  const [data, setData] = useState<any>({ branches: [] });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", city: "", manager_name: "" });
  const load = () => api("/coreapi/organizations?includeCounts=true").then(setData);
  useEffect(() => {
    load();
  }, []);

  return (
    <PlanGate requiredPlan="Professional" featureTitle="Multi-Organization Management" subtitle="Manage regional studios and branches from one workspace.">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Organizations</h1>
          <button onClick={() => setOpen(true)} className="btn-primary px-4 py-2 text-xs">+ Add Branch</button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {data.branches.map((b: any) => (
            <div key={b.id} className="card-surface p-5 text-xs space-y-1">
              <div className="flex justify-between font-bold text-sm"><span>{b.name}</span><StatusBadge label={b.status} color="#D4EDBC" /></div>
              <div className="text-gray-500">City: {b.city} · Manager: {b.managerName}</div>
              <div>Users: {b.usersCount} · Projects: {b.projectsCount}</div>
            </div>
          ))}
        </div>
        <Modal open={open} title="Add Branch Organization" onClose={() => setOpen(false)}>
          <form onSubmit={async (e) => { e.preventDefault(); await api("/coreapi/organizations", { method: "POST", body: JSON.stringify(form) }); setOpen(false); load(); }} className="space-y-3 text-xs">
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Branch Name" className="w-full rounded border px-3 py-2" />
            <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="City" className="w-full rounded border px-3 py-2" />
            <button type="submit" className="btn-primary w-full py-2">Create Branch</button>
          </form>
        </Modal>
      </div>
    </PlanGate>
  );
}

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [cat, setCat] = useState("Integrations");
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [logs, setLogs] = useState<any>({ webhooks: [], emails: [] });
  const [statuses, setStatuses] = useState<any[]>([]);
  const [newStatus, setNewStatus] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");

  const categories = [
    "Integrations", "AI Agents", "Quotations", "Lead & Project", "Finances",
    "Task Management", "Procurement & Inventory", "HR & Operations", "Customer Service Config", "Account"
  ];

  const load = async () => {
    const [ints, lgs, sts] = await Promise.all([
      api<any[]>("/coreapi/integrations"),
      api<any>("/coreapi/integrations/logs"),
      api<any[]>("/coreapi/account/leadConfig?type=LEAD_STATUS")
    ]);
    setIntegrations(ints);
    setLogs(lgs);
    setStatuses(sts);
    const wh = ints.find((i) => i.key === "webhooks");
    if (wh) setWebhookUrl(wh.config?.webhook_url || "");
    const ant = ints.find((i) => i.key === "anthropic_ai");
    if (ant) setAnthropicKey(ant.config?.api_key || "");
  };
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Settings</h1>
      <div className="grid gap-4 md:grid-cols-12">
        <div className="card-surface p-2 md:col-span-3 space-y-1">
          {categories.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium ${cat === c ? "bg-[#fc5e6a] text-white" : "hover:bg-[#fee1e3]"}`}>
              {c}
            </button>
          ))}
        </div>

        <div className="card-surface p-5 md:col-span-9 space-y-4 text-xs">
          {cat === "Account" && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold">Subscription Plan Tier (Localhost Preview Switcher)</h3>
              <p className="text-gray-600">Switch plan tiers to preview Growth/Professional plan gates or keep Enterprise active for all features.</p>
              <div className="flex gap-2">
                {(["Growth", "Professional", "Enterprise"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={async () => {
                      await api("/coreapi/organization/plan", { method: "PATCH", body: JSON.stringify({ plan: p }) });
                      await refreshUser();
                    }}
                    className={`rounded-lg px-4 py-2 font-semibold ${user?.organizationPlan === p ? "bg-[#fc5e6a] text-white" : "border"}`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(cat === "Integrations" || cat === "AI Agents") && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold">{cat}</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {integrations.filter((i) => i.category === cat).map((intg) => (
                  <div key={intg.key} className="rounded-xl border border-[#ececec] p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm">{intg.name}</span>
                      <button
                        onClick={async () => {
                          await api(`/coreapi/integrations/${intg.key}`, { method: "PATCH", body: JSON.stringify({ enabled: !intg.enabled }) });
                          load();
                        }}
                        className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${intg.enabled ? "bg-[#D4EDBC] text-green-800" : "bg-gray-100 text-gray-600"}`}
                      >
                        {intg.enabled ? "Enabled" : "Disabled"}
                      </button>
                    </div>
                    <p className="text-gray-500">{intg.description}</p>
                    {intg.key === "webhooks" && (
                      <div className="flex gap-1.5 pt-1">
                        <input value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="https://webhook.site/..." className="flex-1 rounded border px-2 py-1" />
                        <button onClick={async () => { await api("/coreapi/integrations/webhooks", { method: "PATCH", body: JSON.stringify({ enabled: true, config: { webhook_url: webhookUrl } }) }); await api("/coreapi/integrations/test-webhook", { method: "POST" }); load(); }} className="btn-primary px-2.5 py-1">Test</button>
                      </div>
                    )}
                    {intg.key === "anthropic_ai" && (
                      <div className="flex gap-1.5 pt-1">
                        <input type="password" value={anthropicKey} onChange={(e) => setAnthropicKey(e.target.value)} placeholder="sk-ant-... (BYOK)" className="flex-1 rounded border px-2 py-1" />
                        <button onClick={async () => { await api("/coreapi/integrations/anthropic_ai", { method: "PATCH", body: JSON.stringify({ enabled: true, config: { api_key: anthropicKey } }) }); load(); }} className="btn-primary px-2.5 py-1">Save</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {cat === "Integrations" && (
                <div className="grid gap-3 md:grid-cols-2 pt-2">
                  <div className="rounded-lg bg-[#f8f8fa] p-3">
                    <div className="font-bold mb-1">Recent Webhook Deliveries</div>
                    {logs.webhooks.length === 0 ? <div className="text-gray-400">No webhook calls yet.</div> : logs.webhooks.slice(0, 5).map((w: any) => (
                      <div key={w.id} className="truncate">{w.eventName} → {w.statusCode}</div>
                    ))}
                  </div>
                  <div className="rounded-lg bg-[#f8f8fa] p-3">
                    <div className="font-bold mb-1">Local SMTP / Email Outbox</div>
                    {logs.emails.length === 0 ? <div className="text-gray-400">No emails sent yet.</div> : logs.emails.slice(0, 5).map((em: any) => (
                      <div key={em.id} className="truncate">{em.toEmail}: {em.subject} ({em.status})</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {cat === "Lead & Project" && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold">Lead Statuses ({statuses.length})</h3>
              <div className="flex gap-2">
                <input value={newStatus} onChange={(e) => setNewStatus(e.target.value)} placeholder="New custom lead status..." className="rounded border px-3 py-1.5" />
                <button onClick={async () => { if (!newStatus.trim()) return; await api("/coreapi/account/leadConfig", { method: "POST", body: JSON.stringify({ config_type: "LEAD_STATUS", name: newStatus }) }); setNewStatus(""); load(); }} className="btn-primary px-4 py-1.5">Add Status</button>
              </div>
              <div className="flex flex-wrap gap-2">
                {statuses.map((s) => <StatusBadge key={s.id} label={s.name} color={s.colorCode} />)}
              </div>
            </div>
          )}

          {!["Account", "Integrations", "AI Agents", "Lead & Project"].includes(cat) && (
            <div>
              <h3 className="text-sm font-bold">{cat} Configuration</h3>
              <p className="mt-1 text-gray-600">All {cat.toLowerCase()} rules, approval workflows, and templates are active on localhost.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function UsersPage() {
  const [license, setLicense] = useState<any>({});
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [tab, setTab] = useState<"Active" | "Managers" | "Roles" | "Groups" | "Deactivated">("Active");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", role_name: "Sales" });

  const load = async () => {
    const [lic, us, rl, gr] = await Promise.all([
      api("/crmapi/accountLicense"),
      api<any[]>("/crmapi/getAllUsers"),
      api<any[]>("/crmapi/getAllRoles"),
      api<any[]>("/crmapi/groups")
    ]);
    setLicense(lic);
    setUsers(us);
    setRoles(rl);
    setGroups(gr);
  };
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Users</h1>
        <div className="flex gap-2">
          <button onClick={async () => { await api("/crmapi/users/buy-licenses?count=5", { method: "POST" }); load(); }} className="btn-outline-primary px-3 py-1.5 text-xs">Buy Users (+5)</button>
          <button onClick={() => setOpen(true)} className="btn-primary px-4 py-1.5 text-xs">Add New User</button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="card-surface p-4"><div className="text-xs text-gray-500">Purchased Licenses</div><div className="text-xl font-bold">{license.purchasedLicenses || 12}</div></div>
        <div className="card-surface p-4"><div className="text-xs text-gray-500">Active</div><div className="text-xl font-bold text-green-600">{license.activeUsers || 0}</div></div>
        <div className="card-surface p-4"><div className="text-xs text-gray-500">Unused</div><div className="text-xl font-bold">{String(license.unusedLicenses || 0).padStart(2, "0")}</div></div>
      </div>

      <div className="flex gap-2">
        {(["Active", "Managers", "Roles", "Groups", "Deactivated"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${tab === t ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>{t}</button>
        ))}
      </div>

      <div className="card-surface overflow-x-auto p-4 text-xs">
        {tab === "Roles" ? (
          <table className="w-full text-left"><thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">Role</th><th className="p-2">Description</th></tr></thead><tbody>{roles.map((r) => <tr key={r.id} className="border-b"><td className="p-2 font-bold">{r.name}</td><td className="p-2">{r.description}</td></tr>)}</tbody></table>
        ) : tab === "Groups" ? (
          <table className="w-full text-left"><thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">Group</th><th className="p-2">Members</th></tr></thead><tbody>{groups.map((g) => <tr key={g.id} className="border-b"><td className="p-2 font-bold">{g.name}</td><td className="p-2">{g.memberIds.length} members</td></tr>)}</tbody></table>
        ) : (
          <table className="w-full text-left">
            <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">User Name</th><th className="p-2">DOB</th><th className="p-2">Mobile No.</th><th className="p-2">Role</th><th className="p-2">Manager</th><th className="p-2">Actions</th></tr></thead>
            <tbody>
              {users
                .filter((u) => (tab === "Deactivated" ? !u.isActive : u.isActive))
                .map((u) => (
                  <tr key={u.id} className="border-b">
                    <td className="p-2 font-semibold">{u.name}</td>
                    <td className="p-2">{u.dob || "—"}</td>
                    <td className="p-2">{u.phone}</td>
                    <td className="p-2"><StatusBadge label={u.roleName} color="#E6CFF2" /></td>
                    <td className="p-2">{u.managerName}</td>
                    <td className="p-2"><button onClick={async () => { await api(`/crmapi/users/${u.id}/toggle`, { method: "PATCH" }); load(); }} className="text-[#007aff] font-semibold">{u.isActive ? "Deactivate" : "Activate"}</button></td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={open} title="Add New User" onClose={() => setOpen(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api("/crmapi/users", { method: "POST", body: JSON.stringify(form) }); setOpen(false); load(); }} className="space-y-3 text-xs">
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Full Name" className="w-full rounded border px-3 py-2" />
          <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="w-full rounded border px-3 py-2" />
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Mobile No." className="w-full rounded border px-3 py-2" />
          <select value={form.role_name} onChange={(e) => setForm({ ...form, role_name: e.target.value })} className="w-full rounded border px-3 py-2">
            {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
          </select>
          <button type="submit" className="btn-primary w-full py-2">Create User</button>
        </form>
      </Modal>
    </div>
  );
}

export function ReportsPage() {
  const [preview, setPreview] = useState<{ title: string; headers: string[]; rows: any[][] } | null>(null);
  const cards = [
    { key: "payment", title: "Payment Report", desc: "Project receivables, disbursements, and TDS breakdown." },
    { key: "client", title: "Client Report", desc: "Active client projects, stages, values, and handover dates." },
    { key: "lead", title: "Lead Report", desc: "Complete pipeline export with status, source, and budgets." },
    { key: "user", title: "User Report", desc: "Active users, roles, licenses, and activity timestamps." },
    { key: "manpower", title: "Manpower Report", desc: "Daily check-ins, site locations, and attendance logs." }
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Reports</h1>
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
        {cards.map((c) => (
          <div key={c.key} className="card-surface p-5 text-xs space-y-3">
            <div className="font-bold text-sm">{c.title}</div>
            <p className="text-gray-500">{c.desc}</p>
            <div className="flex gap-2">
              <button onClick={async () => { const d = await api<any>(`/crmapi/reports/${c.key}`); setPreview({ title: c.title, ...d }); }} className="rounded-lg border px-3 py-1.5 font-semibold">Preview</button>
              <button onClick={() => downloadFile(`/crmapi/reports/${c.key}?format=xlsx`, `hzylo-${c.key}-report.xlsx`)} className="btn-primary px-3 py-1.5">Download Excel</button>
            </div>
          </div>
        ))}
      </div>
      {preview && (
        <div className="card-surface overflow-x-auto p-4 text-xs">
          <div className="mb-2 flex justify-between font-bold text-sm"><span>{preview.title}</span><button onClick={() => setPreview(null)} className="text-gray-400">Close</button></div>
          <table className="w-full text-left">
            <thead className="border-b bg-[#f8f8fa]"><tr>{preview.headers.map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
            <tbody>{preview.rows.map((r, i) => <tr key={i} className="border-b">{r.map((cell, j) => <td key={j} className="p-2">{String(cell ?? "")}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function DrivePage() {
  const [scope, setScope] = useState<"My Company" | "Global Data">("My Company");
  const [items, setItems] = useState<any[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [desc, setDesc] = useState("");

  const load = () => api<any[]>(`/coreapi/resources?scope=${encodeURIComponent(scope)}`).then(setItems);
  useEffect(() => {
    load();
  }, [scope]);

  const folders = items.filter((i) => i.itemType === "folder");
  const files = items.filter((i) => i.itemType === "file");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold">Drive</h1>
          {(["My Company", "Global Data"] as const).map((s) => (
            <button key={s} onClick={() => setScope(s)} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${scope === s ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>{s}</button>
          ))}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file) return;
            const fd = new FormData();
            fd.append("file", file);
            fd.append("scope", scope);
            fd.append("description", desc);
            await api("/coreapi/resources/upload", { method: "POST", body: fd });
            setFile(null);
            setDesc("");
            load();
          }}
          className="flex items-center gap-2 text-xs"
        >
          <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="File description..." className="rounded border bg-white px-2.5 py-1.5" />
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs" />
          <button type="submit" className="btn-primary px-4 py-1.5">Upload</button>
        </form>
      </div>

      <div>
        <h3 className="mb-2 text-xs font-bold text-gray-500">Folders ({folders.length})</h3>
        <div className="grid gap-3 sm:grid-cols-4">
          {folders.map((f) => (
            <div key={f.id} className="card-surface flex items-center gap-3 p-3.5 text-xs">
              <span className="material-icons text-amber-500 !text-3xl">folder</span>
              <div><div className="font-bold">{f.name}</div><div className="text-gray-500 truncate">{f.description}</div></div>
            </div>
          ))}
        </div>
      </div>

      <div className="card-surface overflow-x-auto p-4 text-xs">
        <h3 className="mb-2 font-bold text-gray-600">Files ({files.length})</h3>
        <table className="w-full text-left">
          <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">S.No.</th><th className="p-2">Name</th><th className="p-2">Description</th><th className="p-2">Uploaded Date</th><th className="p-2">Uploaded by</th><th className="p-2">Tags</th><th className="p-2">Action</th></tr></thead>
          <tbody>
            {files.map((f, idx) => (
              <tr key={f.id} className="border-b">
                <td className="p-2">{idx + 1}</td>
                <td className="p-2 font-semibold">{f.name}</td>
                <td className="p-2">{f.description}</td>
                <td className="p-2">{f.uploadedAt}</td>
                <td className="p-2">{f.uploadedBy}</td>
                <td className="p-2">{f.tags.join(", ")}</td>
                <td className="p-2 flex gap-2">
                  {f.fileUrl && <a href={f.fileUrl} target="_blank" className="text-[#007aff] font-semibold">Open</a>}
                  <button onClick={async () => { await api(`/coreapi/resources/${f.id}`, { method: "DELETE" }); load(); }} className="text-red-600">Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [pwMsg, setPwMsg] = useState("");
  const [totpSetup, setTotpSetup] = useState<any>(null);
  const [totpCode, setTotpCode] = useState("");

  if (!user) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-5 text-xs">
      <div className="card-surface flex items-center justify-between p-5">
        <div className="flex items-center gap-4">
          <span className="material-icons !text-5xl text-[#fc5e6a]">account_circle</span>
          <div>
            <h1 className="text-lg font-bold">{user.name}</h1>
            <div className="text-gray-500">{user.email} · {user.roleName}</div>
          </div>
        </div>
        <span className="rounded-full bg-[#fee1e3] px-3 py-1 font-bold text-[#fc5e6a]">{user.organizationPlan} Plan</span>
      </div>

      <div className="card-surface p-5 space-y-3">
        <h3 className="text-sm font-bold">Preferences &amp; Integrations</h3>
        <div className="flex items-center justify-between border-b pb-3">
          <div><strong>Google Calendar</strong><div className="text-gray-500">{user.googleCalendarIntegrated ? `Connected (${user.googleCalendarEmail})` : "Not connected"}</div></div>
          <button
            onClick={async () => {
              await api("/crmapi/user-profile", { method: "PATCH", body: JSON.stringify({ google_calendar_integrated: !user.googleCalendarIntegrated, google_calendar_email: user.email }) });
              refreshUser();
            }}
            className="btn-outline-primary px-3 py-1.5"
          >
            {user.googleCalendarIntegrated ? "Disconnect" : "Connect"}
          </button>
        </div>
        <div className="flex items-center justify-between border-b pb-3">
          <div><strong>Device Notifications</strong><div className="text-gray-500">Receive desktop alerts for tasks and chat</div></div>
          <input type="checkbox" checked={user.deviceNotifications} onChange={async (e) => { await api("/crmapi/user-profile", { method: "PATCH", body: JSON.stringify({ device_notifications: e.target.checked }) }); refreshUser(); }} />
        </div>
        <div className="flex items-center justify-between">
          <div><strong>Two-Factor Authentication (TOTP)</strong><div className="text-gray-500">Status: {user.is_two_factor_enabled ? "Enabled" : "Disabled"}</div></div>
          {user.is_two_factor_enabled ? (
            <button onClick={async () => { await api("/auth/2fa/disable", { method: "POST" }); refreshUser(); }} className="rounded border border-red-200 px-3 py-1.5 text-red-600">Disable 2FA</button>
          ) : (
            <button onClick={async () => { const s = await api("/auth/2fa/setup", { method: "POST" }); setTotpSetup(s); }} className="btn-primary px-3 py-1.5">Enable 2FA</button>
          )}
        </div>
        {totpSetup && (
          <div className="rounded-lg bg-[#f8f8fa] p-3 space-y-2">
            <div>Secret: <code className="font-bold">{totpSetup.secret}</code></div>
            <div className="break-all text-[11px] text-gray-500">{totpSetup.otpauth_uri}</div>
            <div className="flex gap-2">
              <input value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="6-digit TOTP code" className="rounded border bg-white px-2.5 py-1" />
              <button onClick={async () => { await api("/auth/2fa/enable", { method: "POST", body: JSON.stringify({ code: totpCode }) }); setTotpSetup(null); refreshUser(); }} className="btn-primary px-3 py-1">Verify &amp; Activate</button>
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("/auth/change-password", { method: "POST", body: JSON.stringify(pw) });
            setPwMsg("Password updated.");
            setPw({ current_password: "", new_password: "" });
          } catch (err: any) {
            setPwMsg(err.message);
          }
        }}
        className="card-surface p-5 space-y-3"
      >
        <h3 className="text-sm font-bold">Change Password</h3>
        <div className="grid grid-cols-2 gap-3">
          <input type="password" required value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} placeholder="Current Password" className="rounded border px-3 py-2" />
          <input type="password" required value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} placeholder="New Password" className="rounded border px-3 py-2" />
        </div>
        {pwMsg && <div className="text-green-700 font-medium">{pwMsg}</div>}
        <button type="submit" className="btn-primary px-4 py-1.5">Update Password</button>
      </form>
    </div>
  );
}

export function SupportPage() {
  const [academy, setAcademy] = useState<any>(null);
  const [tab, setTab] = useState<"videos" | "launches">("videos");
  useEffect(() => {
    api("/coreapi/hzyloAcademy").then(setAcademy);
  }, []);

  if (!academy) return null;

  return (
    <div className="space-y-5 text-xs">
      <h1 className="text-xl font-bold">Support &amp; Training</h1>
      <div className="card-surface flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h3 className="text-base font-bold">{academy.dailyQuerySession.title}</h3>
          <p className="text-gray-500">{academy.dailyQuerySession.time}</p>
        </div>
        <div className="flex gap-2">
          <a href={academy.dailyQuerySession.meetUrl} target="_blank" className="btn-primary px-4 py-2">Join Query Session</a>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-bold">Weekly Live Training</h3>
        <div className="grid gap-3 sm:grid-cols-4">
          {academy.weeklyTraining.map((w: any) => (
            <div key={w.module} className="card-surface p-4 space-y-1">
              <div className="font-bold text-sm">{w.module}</div>
              <div className="text-gray-500">{w.day} · {w.time}</div>
              <div className="text-[11px] text-[#fc5e6a]">Host: {w.host}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        <button onClick={() => setTab("videos")} className={`rounded-lg px-4 py-1.5 font-semibold ${tab === "videos" ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>Training Videos</button>
        <button onClick={() => setTab("launches")} className={`rounded-lg px-4 py-1.5 font-semibold ${tab === "launches" ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>New Launches</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {(tab === "videos" ? academy.videos : academy.newLaunches).map((item: any, idx: number) => (
          <div key={idx} className="card-surface p-4 space-y-1">
            <StatusBadge label={item.module || item.tag} color="#fee1e3" />
            <div className="font-bold text-sm mt-1">{item.title}</div>
            <div className="text-gray-500">{item.summary || `${item.language} · ${item.duration}`}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
