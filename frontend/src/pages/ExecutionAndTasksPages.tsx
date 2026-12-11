import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, formatINR } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ChartCard, Drawer, Modal, PlanGate, StatusBadge } from "../components/ui";

export function ProjectsPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const [projects, setProjects] = useState<any[]>([]);
  const [stages, setStages] = useState<any[]>([]);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [stageFilter, setStageFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const load = async () => {
    const [p, st, qs] = await Promise.all([
      api<any[]>("/crmapi/allProjects", { method: "POST" }),
      api<any[]>("/coreapi/account/leadConfig?type=PROJECT_STATUS"),
      api<any[]>("/aicoreapi/quotations").catch(() => [])
    ]);
    setProjects(p);
    setStages(st);
    setQuotations(qs);
  };

  const quoteLinkFor = (p: any) => {
    const match =
      quotations.find((q) => q.contractProjectId === p.id || (q.sourceType === "Projects" && q.sourceId === p.id)) ||
      (p.leadId ? quotations.find((q) => q.sourceType === "Leads" && q.sourceId === p.leadId) : null);
    if (!match && !p.leadId && !p.budget) return null;
    const url = match
      ? `/quotations?sourceType=${match.sourceType || "Projects"}&sourceId=${match.sourceId || p.id}&quoteId=${match.id}`
      : p.leadId
        ? `/quotations?sourceType=Leads&sourceId=${p.leadId}`
        : `/quotations?sourceType=Projects&sourceId=${p.id}`;
    return { url, label: match?.status === "Contract Created" ? "Contract BOQ" : "Quotations / Contract" };
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = projects.filter((p) => {
    if (stageFilter !== "ALL" && p.stage !== stageFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return p.projectName.toLowerCase().includes(q) || p.clientName.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold">Projects</h1>
          <span className="card-surface px-3 py-1 text-xs font-semibold">Projects Count: {filtered.length}</span>
        </div>
        {can("execution.projects.add_edit") && (
          <button onClick={() => navigate("/addProject")} className="btn-primary px-4 py-2 text-xs">
            + New Project
          </button>
        )}
      </div>

      <div className="card-surface p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search project or client..." className="w-64 rounded-lg border px-3 py-1.5 text-xs" />
          <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="rounded-lg border px-3 py-1.5 text-xs">
            <option value="ALL">Project Stage: Planning +{Math.max(0, stages.length - 1)}</option>
            {stages.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[#f8f8fa] text-gray-600">
              <tr>
                <th className="p-2.5">ID</th>
                <th className="p-2.5">Client Name</th>
                <th className="p-2.5">Phone</th>
                <th className="p-2.5">Project Name</th>
                <th className="p-2.5">Stage</th>
                <th className="p-2.5">Progress</th>
                <th className="p-2.5">Project Owner</th>
                <th className="p-2.5">Tentative Start</th>
                <th className="p-2.5">Hand-over Date</th>
                <th className="p-2.5">Latest Remark</th>
                <th className="p-2.5">Sales Owner</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b hover:bg-[#f8f8fa]">
                  <td className="p-2.5 font-semibold">#{p.id}</td>
                  <td className="p-2.5">{p.clientName}</td>
                  <td className="p-2.5">{p.phone}</td>
                  <td className="p-2.5 font-semibold">
                    <div>{p.projectName}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {p.leadId && (
                        <Link
                          to={`/leadConfig/${p.leadId}`}
                          className="inline-block rounded-full bg-[#fee1e3] px-2 py-0.5 text-[10px] font-semibold text-[#fc5e6a] hover:underline"
                        >
                          From Lead LD-{String(p.leadId).padStart(4, "0")}
                        </Link>
                      )}
                      {(() => {
                        const ql = quoteLinkFor(p);
                        return ql ? (
                          <Link
                            to={ql.url}
                            className="inline-block rounded-full bg-[#f3e8ff] px-2 py-0.5 text-[10px] font-semibold text-[#9333ea] hover:underline"
                          >
                            {ql.label}
                          </Link>
                        ) : null;
                      })()}
                    </div>
                  </td>
                  <td className="p-2.5">
                    <select
                      value={p.stage}
                      disabled={!can("execution.projects.add_edit")}
                      onChange={async (e) => {
                        await api(`/crmapi/projects/${p.id}`, { method: "PATCH", body: JSON.stringify({ stage: e.target.value }) });
                        await load();
                      }}
                      className="rounded-full bg-[#BFE1F6] px-2.5 py-1 text-xs font-medium disabled:opacity-70"
                    >
                      {stages.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
                    </select>
                  </td>
                  <td className="p-2.5">{Number(p.progress).toFixed(0)}%</td>
                  <td className="p-2.5">{p.projectOwnerName}</td>
                  <td className="p-2.5">{p.tentativeStartDate || "—"}</td>
                  <td className="p-2.5">{p.handoverDate || "—"}</td>
                  <td className="p-2.5 max-w-[180px] truncate">{p.latestRemark || "—"}</td>
                  <td className="p-2.5">{p.salesOwnerName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AddProjectPage() {
  const navigate = useNavigate();
  const [stages, setStages] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [form, setForm] = useState({
    client_name: "",
    phone: "",
    email: "",
    project_name: "",
    stage: "Planning",
    project_owner_id: 1,
    sales_owner_id: 1,
    project_type: "Residential",
    scope: "Full Turnkey",
    budget: "20-30 L",
    project_value: 2500000,
    estimated_expenses: 1750000,
    tentative_start_date: "",
    handover_date: "",
    latest_remark: ""
  });

  useEffect(() => {
    Promise.all([
      api<any[]>("/coreapi/account/leadConfig?type=PROJECT_STATUS"),
      api<any[]>("/crmapi/getActiveUsers")
    ]).then(([st, us]) => {
      setStages(st);
      setUsers(us);
    });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/crmapi/projects", { method: "POST", body: JSON.stringify(form) });
    navigate("/projects");
  };

  return (
    <form onSubmit={save} className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Add Project</h1>
        <button type="submit" className="btn-primary px-6 py-2 text-sm">Save</button>
      </div>
      <div className="card-surface p-5 grid gap-4 md:grid-cols-2">
        <div>
          <label className="text-xs font-semibold">Client Name *</label>
          <input required value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold">Client Number *</label>
          <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold">Project Name *</label>
          <input required value={form.project_name} onChange={(e) => setForm({ ...form, project_name: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold">Stage</label>
          <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
            {stages.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold">Project Owner</label>
          <select value={form.project_owner_id} onChange={(e) => setForm({ ...form, project_owner_id: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold">Project Value (₹)</label>
          <input type="number" value={form.project_value} onChange={(e) => setForm({ ...form, project_value: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold">Tentative Start Date</label>
          <input type="date" value={form.tentative_start_date} onChange={(e) => setForm({ ...form, tentative_start_date: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold">Expected Handover Date</label>
          <input type="date" value={form.handover_date} onChange={(e) => setForm({ ...form, handover_date: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div className="md:col-span-2">
          <label className="text-xs font-semibold">Latest Remark</label>
          <textarea value={form.latest_remark} onChange={(e) => setForm({ ...form, latest_remark: e.target.value })} rows={2} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
      </div>
    </form>
  );
}

export function ProjectInsightsPage() {
  const [data, setData] = useState<any>(null);
  const [showFinancials, setShowFinancials] = useState(true);
  useEffect(() => {
    api("/crmapi/project-dashboard/insights/summary").then(setData);
  }, []);
  if (!data) return <div className="p-6 text-sm text-gray-500">Loading Project Insights...</div>;
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Project Insights</h1>
        <label className="flex items-center gap-2 text-xs font-semibold">
          <input type="checkbox" checked={showFinancials} onChange={(e) => setShowFinancials(e.target.checked)} />
          Financials
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="card-surface p-4"><div className="text-xs text-gray-500">Active Projects</div><div className="text-xl font-bold">{data.kpis.activeProjects}</div></div>
        <div className="card-surface p-4"><div className="text-xs text-gray-500">On Track</div><div className="text-xl font-bold text-green-600">{data.kpis.onTrack}</div></div>
        <div className="card-surface p-4"><div className="text-xs text-gray-500">Running Late</div><div className="text-xl font-bold text-[#fc5e6a]">{data.kpis.runningLate}</div></div>
        <div className="card-surface p-4"><div className="text-xs text-gray-500">Delivered</div><div className="text-xl font-bold text-[#007aff]">{data.kpis.delivered}</div></div>
        {showFinancials && <div className="card-surface p-4"><div className="text-xs text-gray-500">Portfolio Value</div><div className="text-xl font-bold">{formatINR(data.kpis.totalValue)}</div></div>}
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <ChartCard
          title="Project by Stage"
          type="bar"
          labels={data.byStage.map((x: any) => x.stage)}
          datasets={[{ label: "Projects", data: data.byStage.map((x: any) => x.count), backgroundColor: "#fc5e6a" }]}
        />
        <ChartCard
          title="Project Status (On Track vs Delayed)"
          type="doughnut"
          labels={["On Track", "Running Late", "Delivered"]}
          datasets={[{ data: [data.kpis.onTrack, data.kpis.runningLate, data.kpis.delivered], backgroundColor: ["#34c759", "#fc5e6a", "#007aff"] }]}
        />
      </div>
    </div>
  );
}

export function MeasurementSheetPage() {
  const [sheets, setSheets] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [projectName, setProjectName] = useState("Kothrud Penthouse");
  const [roomName, setRoomName] = useState("Kitchen");
  const [desc, setDesc] = useState("Modular Base Unit");
  const [length, setLength] = useState(12);
  const [width, setWidth] = useState(8);
  const [rate, setRate] = useState(2150);

  const load = () => api<any[]>("/coreapi/mb-sheets").then(setSheets);
  useEffect(() => {
    load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/coreapi/mb-sheets", {
      method: "POST",
      body: JSON.stringify({ title, project_name: projectName, room_name: roomName, items: [{ description: desc, length, width, qty: 1, rate }] })
    });
    setOpen(false);
    setTitle("");
    load();
  };

  return (
    <PlanGate requiredPlan="Professional" featureTitle="Unlock MB Sheets" subtitle="Room-wise measurement sheets and automatic area billing.">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">MB Sheets</h1>
          <button onClick={() => setOpen(true)} className="btn-primary px-4 py-2 text-xs">+ New MB Sheet</button>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {sheets.map((s) => (
            <div key={s.id} className="card-surface p-4 space-y-2 text-xs">
              <div className="flex justify-between font-bold text-sm">
                <span>{s.title}</span>
                <span className="text-[#fc5e6a]">{formatINR(s.totalAmount)}</span>
              </div>
              <div className="text-gray-500">{s.projectName} · {s.roomName} · Total Area: {s.totalArea} Sq.Ft</div>
            </div>
          ))}
        </div>
        <Modal open={open} title="Create Measurement Sheet" onClose={() => setOpen(false)}>
          <form onSubmit={create} className="space-y-3 text-xs">
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sheet Title" className="w-full rounded-lg border px-3 py-2" />
            <div className="grid grid-cols-2 gap-2">
              <input value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Project" className="rounded-lg border px-3 py-2" />
              <input value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="Room" className="rounded-lg border px-3 py-2" />
            </div>
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Item Description" className="w-full rounded-lg border px-3 py-2" />
            <div className="grid grid-cols-3 gap-2">
              <input type="number" value={length} onChange={(e) => setLength(Number(e.target.value))} placeholder="Length" className="rounded-lg border px-3 py-2" />
              <input type="number" value={width} onChange={(e) => setWidth(Number(e.target.value))} placeholder="Width" className="rounded-lg border px-3 py-2" />
              <input type="number" value={rate} onChange={(e) => setRate(Number(e.target.value))} placeholder="Rate" className="rounded-lg border px-3 py-2" />
            </div>
            <button type="submit" className="btn-primary w-full py-2">Save Sheet</button>
          </form>
        </Modal>
      </div>
    </PlanGate>
  );
}

export function TasksPage({ mode }: { mode: "my" | "all" | "reviews" }) {
  const { user, can } = useAuth();
  const [tasks, setTasks] = useState<any[]>([]);
  const [view, setView] = useState<"Board" | "Table" | "Calendar" | "Dashboard">("Board");
  const [selected, setSelected] = useState<any>(null);
  const [commentText, setCommentText] = useState("");
  const [checkInput, setCheckInput] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newTask, setNewTask] = useState({ title: "", priority: "Medium", rank: 20, due_date: "", description: "" });

  const load = async () => {
    const query =
      mode === "my" && user
        ? `?assignedTo=${user.id}`
        : mode === "reviews" && user
          ? `?reviewerId=${user.id}`
          : "";
    const list = await api<any[]>(`/coreapi/tasks${query}`);
    setTasks(list);
    if (selected) {
      const updated = list.find((t) => t.id === selected.id);
      if (updated) setSelected(updated);
    }
  };

  useEffect(() => {
    load();
  }, [mode, user?.id]);

  const title = mode === "my" ? "My Works" : mode === "all" ? "All Works" : "My Reviews";

  const content = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold">{title}</h1>
          <span className="card-surface px-3 py-1 text-xs font-semibold">Total Tasks {tasks.length}</span>
        </div>
        <div className="flex items-center gap-2">
          {(["Board", "Table", "Calendar", "Dashboard"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === v ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>
              {v}
            </button>
          ))}
          <button onClick={() => setCreateOpen(true)} className="btn-primary px-4 py-1.5 text-xs">+ New Task</button>
        </div>
      </div>

      {view === "Board" && (
        <div className="grid gap-4 md:grid-cols-3">
          {(["Created", "In-Progress", "Done"] as const).map((col) => {
            const colTasks = tasks.filter((t) => t.status === col);
            return (
              <div key={col} className="rounded-xl bg-[#f3f3f3] p-3">
                <div className="mb-3 flex items-center justify-between px-1 text-xs font-bold">
                  <span>{col}</span>
                  <span className="rounded-full bg-white px-2 py-0.5">{colTasks.length}</span>
                </div>
                <div className="space-y-2.5">
                  {colTasks.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => setSelected(t)}
                      className="cursor-pointer rounded-xl border border-[#ececec] bg-white p-3.5 shadow-sm hover:border-[#fc5e6a]"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[#fc5e6a]">{t.code}</span>
                        <StatusBadge label={t.priority} color={t.priority === "Critical" ? "#FFBCBC" : "#FFE5A0"} />
                      </div>
                      <div className="mt-1.5 text-xs font-semibold text-[#1d1b20]">{t.title}</div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-gray-500">
                        {t.projectOrLeadType === "Lead" && t.projectOrLeadId ? (
                          <Link
                            to={`/leadConfig/${t.projectOrLeadId}?tab=plan`}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-full bg-[#fee1e3] px-2 py-0.5 font-medium text-[#fc5e6a] hover:underline"
                          >
                            {t.projectOrLeadName || `Lead #${t.projectOrLeadId}`}
                          </Link>
                        ) : (
                          <span>{t.projectOrLeadName || "General"}</span>
                        )}
                        <span>{t.dueDate || "No due date"}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {view === "Table" && (
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[#f8f8fa]">
              <tr>
                <th className="p-2">Code</th>
                <th className="p-2">Title</th>
                <th className="p-2">Status</th>
                <th className="p-2">Priority</th>
                <th className="p-2">Assignee</th>
                <th className="p-2">Due Date</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id} onClick={() => setSelected(t)} className="cursor-pointer border-b hover:bg-[#f8f8fa]">
                  <td className="p-2 font-bold text-[#fc5e6a]">{t.code}</td>
                  <td className="p-2 font-medium">{t.title}</td>
                  <td className="p-2"><StatusBadge label={t.status} color="#BFE1F6" /></td>
                  <td className="p-2"><StatusBadge label={t.priority} color="#FFE5A0" /></td>
                  <td className="p-2">{t.assigneeName}</td>
                  <td className="p-2">{t.dueDate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "Calendar" && (
        <div className="card-surface p-5 space-y-2">
          <h3 className="text-sm font-semibold">Scheduled Due Dates</h3>
          {tasks.map((t) => (
            <div key={t.id} onClick={() => setSelected(t)} className="flex cursor-pointer items-center justify-between rounded-lg border p-2.5 text-xs">
              <span><strong>{t.dueDate || "Unscheduled"}</strong> · {t.code} — {t.title}</span>
              <StatusBadge label={t.status} color="#D4EDBC" />
            </div>
          ))}
        </div>
      )}

      {view === "Dashboard" && (
        <div className="grid gap-4 md:grid-cols-2">
          <ChartCard
            title="Tasks by Status"
            type="doughnut"
            labels={["Created", "In-Progress", "Done"]}
            datasets={[{
              data: [
                tasks.filter((t) => t.status === "Created").length,
                tasks.filter((t) => t.status === "In-Progress").length,
                tasks.filter((t) => t.status === "Done").length
              ],
              backgroundColor: ["#E6E6E6", "#BFE1F6", "#D4EDBC"]
            }]}
          />
          <ChartCard
            title="Tasks by Priority"
            type="bar"
            labels={["Critical", "High", "Medium", "Low"]}
            datasets={[{
              label: "Count",
              data: ["Critical", "High", "Medium", "Low"].map((p) => tasks.filter((t) => t.priority === p).length),
              backgroundColor: "#fc5e6a"
            }]}
          />
        </div>
      )}

      <Drawer open={!!selected} title={selected ? `${selected.code} — Task Detail` : ""} onClose={() => setSelected(null)}>
        {selected && (
          <div className="grid gap-6 md:grid-cols-12 text-xs">
            <div className="space-y-4 md:col-span-7">
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={async () => {
                    await api(`/coreapi/tasks/${selected.id}`, { method: "PATCH", body: JSON.stringify({ status: "Done" }) });
                    await load();
                  }}
                  className="btn-primary px-3 py-1.5"
                >
                  Mark Done
                </button>
                <button
                  onClick={async () => {
                    await api(`/coreapi/tasks/${selected.id}`, { method: "PATCH", body: JSON.stringify({ review_status: "Pending" }) });
                    await load();
                  }}
                  className="rounded-lg border px-3 py-1.5 font-semibold"
                >
                  Send for Review
                </button>
                {can("tasks.delete") && (
                  <button
                    onClick={async () => {
                      await api(`/coreapi/tasks/${selected.id}`, { method: "DELETE" });
                      setSelected(null);
                      await load();
                    }}
                    className="rounded-lg border border-red-200 px-3 py-1.5 text-red-600"
                  >
                    Delete Task
                  </button>
                )}
              </div>
              <h2 className="text-base font-bold">{selected.title}</h2>
              <p className="text-gray-600">{selected.description || "No description."}</p>
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#f8f8fa] p-3">
                <div>
                  <span className="text-gray-500">Status</span>
                  <select
                    value={selected.status}
                    onChange={async (e) => {
                      await api(`/coreapi/tasks/${selected.id}`, { method: "PATCH", body: JSON.stringify({ status: e.target.value }) });
                      await load();
                    }}
                    className="mt-1 w-full rounded border bg-white px-2 py-1"
                  >
                    {["Created", "In-Progress", "Done"].map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <span className="text-gray-500">Priority</span>
                  <select
                    value={selected.priority}
                    onChange={async (e) => {
                      await api(`/coreapi/tasks/${selected.id}`, { method: "PATCH", body: JSON.stringify({ priority: e.target.value }) });
                      await load();
                    }}
                    className="mt-1 w-full rounded border bg-white px-2 py-1"
                  >
                    {["Critical", "High", "Medium", "Low"].map((p) => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <h4 className="font-semibold mb-2">Checklists ({selected.checklists.filter((c: any) => c.done).length}/{selected.checklists.length})</h4>
                <div className="space-y-1.5">
                  {selected.checklists.map((c: any, idx: number) => (
                    <label key={idx} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={c.done}
                        onChange={async () => {
                          const next = selected.checklists.map((x: any, i: number) => (i === idx ? { ...x, done: !x.done } : x));
                          await api(`/coreapi/tasks/${selected.id}`, { method: "PATCH", body: JSON.stringify({ checklists: next }) });
                          await load();
                        }}
                      />
                      <span className={c.done ? "line-through text-gray-400" : ""}>{c.text}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  <input value={checkInput} onChange={(e) => setCheckInput(e.target.value)} placeholder="Add checklist item" className="flex-1 rounded border px-2.5 py-1.5" />
                  <button
                    onClick={async () => {
                      if (!checkInput.trim()) return;
                      const next = [...selected.checklists, { text: checkInput, done: false }];
                      await api(`/coreapi/tasks/${selected.id}`, { method: "PATCH", body: JSON.stringify({ checklists: next }) });
                      setCheckInput("");
                      await load();
                    }}
                    className="btn-primary px-3 py-1"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>

            <div className="border-l border-[#ececec] pl-5 md:col-span-5 space-y-3">
              <h4 className="font-semibold">Activity</h4>
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {selected.activities.map((a: any) => (
                  <div key={a.id} className="rounded-lg bg-[#f8f8fa] p-2.5">
                    <div className="font-semibold">{a.userName}</div>
                    <div className="text-gray-600">{a.comment}</div>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Write a comment..." className="flex-1 rounded border px-2.5 py-1.5" />
                <button
                  onClick={async () => {
                    if (!commentText.trim()) return;
                    await api(`/coreapi/tasks/${selected.id}/comments`, { method: "POST", body: JSON.stringify({ comment: commentText }) });
                    setCommentText("");
                    await load();
                  }}
                  className="btn-primary px-3 py-1"
                >
                  Send
                </button>
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={createOpen} title="Create New Task" onClose={() => setCreateOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api("/coreapi/tasks", { method: "POST", body: JSON.stringify(newTask) });
            setCreateOpen(false);
            setNewTask({ title: "", priority: "Medium", rank: 20, due_date: "", description: "" });
            await load();
          }}
          className="space-y-3 text-xs"
        >
          <input required value={newTask.title} onChange={(e) => setNewTask({ ...newTask, title: e.target.value })} placeholder="Enter Task Name" className="w-full rounded-lg border px-3 py-2" />
          <div className="grid grid-cols-3 gap-2">
            <select value={newTask.priority} onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })} className="rounded-lg border px-2 py-2">
              {["Critical", "High", "Medium", "Low"].map((p) => <option key={p}>{p}</option>)}
            </select>
            <input type="number" min={1} max={99} value={newTask.rank} onChange={(e) => setNewTask({ ...newTask, rank: Number(e.target.value) })} className="rounded-lg border px-2 py-2" />
            <input type="date" value={newTask.due_date} onChange={(e) => setNewTask({ ...newTask, due_date: e.target.value })} className="rounded-lg border px-2 py-2" />
          </div>
          <textarea value={newTask.description} onChange={(e) => setNewTask({ ...newTask, description: e.target.value })} rows={3} placeholder="Description" className="w-full rounded-lg border px-3 py-2" />
          <button type="submit" className="btn-primary w-full py-2">Create Task</button>
        </form>
      </Modal>
    </div>
  );

  if (mode === "all" && view === "Dashboard") {
    return (
      <PlanGate
        requiredPlan="Enterprise"
        featureTitle="Unlock Advanced Dashboard Insights"
        subtitle="Get company-wide task analytics, workload heatmaps, and SLA tracking across every team."
        bullets={["Company Task Overview", "Team Workload Split", "SLA Breach Alerts", "Approval Velocity"]}
      >
        {content}
      </PlanGate>
    );
  }
  return content;
}
