import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, formatINR } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Modal, StatusBadge } from "../components/ui";

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [attendance, setAttendance] = useState<any>({});
  const [projects, setProjects] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [expenseSummary, setExpenseSummary] = useState<any>({ amount: 0 });
  const [expenseList, setExpenseList] = useState<any[]>([]);

  const [visitModal, setVisitModal] = useState<{ open: boolean; isPast: boolean }>({ open: false, isPast: false });
  const [visitProject, setVisitProject] = useState("Kothrud Penthouse");
  const [visitLocation, setVisitLocation] = useState("Pune Site");
  const [visitNotes, setVisitNotes] = useState("");
  const [taskModal, setTaskModal] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");

  const loadAll = async () => {
    if (!user) return;
    const [att, proj, tsk, lvs, exp] = await Promise.all([
      api("/coreapi/presence/lastAttendance"),
      api<any[]>("/crmapi/allProjects"),
      api<any[]>(`/coreapi/tasks?assignedTo=${user.id}`),
      api<any[]>(`/coreapi/presence/leave/userLeavesWithStatus?userId=${user.id}`),
      api<any[]>(`/coreapi/expense/user/${user.id}`)
    ]);
    setAttendance(att);
    setProjects(proj);
    setTasks(tsk);
    setLeaves(lvs);
    setExpenseSummary(exp[0] || { amount: 0 });
    setExpenseList(exp[1] || []);
  };

  useEffect(() => {
    loadAll();
  }, [user?.id]);

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good Morning!" : hour < 17 ? "Good Afternoon!" : "Good Evening!";
  const dateLabel = now.toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });
  const todayIso = now.toISOString().slice(0, 10);

  const upcomingTasks = tasks.filter((t) => t.status !== "Done" && (!t.dueDate || t.dueDate >= todayIso));
  const pastDueTasks = tasks.filter((t) => t.status !== "Done" && t.dueDate && t.dueDate < todayIso);

  const handleCheckIn = async () => {
    const res = await api("/coreapi/presence/check-in", {
      method: "POST",
      body: JSON.stringify({ location: "Make My Interiors Studio, Pune" })
    });
    setAttendance(res);
  };

  const handleCheckOut = async () => {
    const res = await api("/coreapi/presence/check-out", {
      method: "POST",
      body: JSON.stringify({ location: "Make My Interiors Studio, Pune" })
    });
    setAttendance(res);
  };

  const submitVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/coreapi/presence/field-visits", {
      method: "POST",
      body: JSON.stringify({
        project_name: visitProject,
        location: visitLocation,
        notes: visitNotes,
        is_past: visitModal.isPast
      })
    });
    setVisitModal({ open: false, isPast: false });
    setVisitNotes("");
    await loadAll();
  };

  const endActiveVisit = async () => {
    if (!attendance.activeVisit?.id) return;
    await api(`/coreapi/presence/field-visits/${attendance.activeVisit.id}/end`, { method: "POST" });
    await loadAll();
  };

  const createQuickTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await api("/coreapi/tasks", {
      method: "POST",
      body: JSON.stringify({ title: newTaskTitle, due_date: todayIso, priority: "Medium" })
    });
    setNewTaskTitle("");
    setTaskModal(false);
    await loadAll();
  };

  return (
    <div className="space-y-5">
      {/* Greeting Bar */}
      <div className="card-surface flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fee1e3]">
            <span className="material-icons text-[#fc5e6a] !text-2xl">
              {hour < 17 ? "wb_sunny" : "nights_stay"}
            </span>
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#1d1b20]">
              {greeting} {user?.name}
            </h1>
            <p className="text-xs text-gray-500">{dateLabel}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => navigate("/leadInsights")}
            className="flex items-center gap-1.5 rounded-lg border border-[#ececec] bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#fee1e3] hover:text-[#fc5e6a]"
          >
            <span className="material-icons !text-base text-[#fc5e6a]">trending_up</span>
            Lead Dashboard
          </button>
          <button
            onClick={() => navigate("/project-insights")}
            className="flex items-center gap-1.5 rounded-lg border border-[#ececec] bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#fee1e3] hover:text-[#fc5e6a]"
          >
            <span className="material-icons !text-base text-[#007aff]">engineering</span>
            Project Dashboard
          </button>
          <button
            onClick={() => navigate("/quotations")}
            className="flex items-center gap-1.5 rounded-lg border border-[#ececec] bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#fee1e3] hover:text-[#fc5e6a]"
          >
            <span className="material-icons !text-base text-[#34c759]">request_quote</span>
            Quotation Dashboard
          </button>
        </div>
      </div>

      {/* Main 2-Column Dashboard Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column */}
        <div className="space-y-5 lg:col-span-4">
          {/* Attendance Widget */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Attendance</h3>
              <button onClick={() => navigate("/attendance/dashboard")} className="text-xs font-semibold text-[#007aff] hover:underline">
                My Reports
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                disabled={attendance.checkedinState}
                onClick={handleCheckIn}
                className="btn-primary py-2 text-xs"
              >
                Check In
              </button>
              <button
                disabled={!attendance.checkedinState}
                onClick={handleCheckOut}
                className="rounded-lg border border-[#ececec] bg-[#f3f3f3] py-2 text-xs font-semibold text-gray-700 disabled:opacity-50"
              >
                Check Out
              </button>
            </div>
            <div className="mt-4 space-y-1.5 text-xs text-gray-600">
              <div className="flex items-center gap-2">
                <span className="material-icons !text-sm text-gray-400">schedule</span>
                <span>{attendance.checkInTime ? `Checked in at ${attendance.checkInTime}` : "No Check-In Time"}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="material-icons !text-sm text-gray-400">location_on</span>
                <span>{attendance.checkInLocation || "No Check-In Location"}</span>
              </div>
              {attendance.checkOutTime && (
                <div className="text-green-700 font-medium">Checked out at {attendance.checkOutTime}</div>
              )}
            </div>
          </div>

          {/* Field Visit Widget */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Field Visit</h3>
              <button
                onClick={() => setVisitModal({ open: true, isPast: true })}
                className="text-xs font-semibold text-[#007aff] hover:underline"
              >
                + Past Visit
              </button>
            </div>
            {attendance.activeVisit ? (
              <div className="mt-3 rounded-lg bg-[#fee1e3]/50 p-3 text-xs">
                <div className="font-semibold text-[#1d1b20]">{attendance.activeVisit.projectName}</div>
                <div className="text-gray-600">{attendance.activeVisit.location} · Started {attendance.activeVisit.startedAt}</div>
                <button onClick={endActiveVisit} className="btn-primary mt-3 w-full py-1.5 text-xs">
                  End Visit
                </button>
              </div>
            ) : (
              <div className="mt-3 flex items-center justify-between rounded-lg bg-[#f3f3f3] p-3">
                <div>
                  <div className="text-xs font-semibold text-[#1d1b20]">Ready to start</div>
                  <div className="text-[11px] text-gray-500">Start a field visit</div>
                </div>
                <button
                  onClick={() => setVisitModal({ open: true, isPast: false })}
                  className="btn-primary px-4 py-1.5 text-xs"
                >
                  Start
                </button>
              </div>
            )}
          </div>

          {/* Leaves Widget */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Leaves</h3>
              <button onClick={() => navigate("/attendance/dashboard")} className="text-xs font-semibold text-[#007aff] hover:underline">
                Apply
              </button>
            </div>
            {leaves.length === 0 ? (
              <p className="mt-6 py-4 text-center text-xs text-gray-400">No leaves to display</p>
            ) : (
              <div className="mt-3 space-y-2">
                {leaves.slice(0, 3).map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-lg border border-[#ececec] px-3 py-2 text-xs">
                    <div>
                      <div className="font-semibold">{l.leaveType} ({l.daysCount}d)</div>
                      <div className="text-gray-500">{l.startDate}</div>
                    </div>
                    <StatusBadge label={l.status} color={l.status === "Approved" ? "#D4EDBC" : "#FFE5A0"} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-5 lg:col-span-8">
          {/* Active Projects Horizontal Scroller */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Active Projects</h3>
              <button onClick={() => navigate("/projects")} className="text-xs font-semibold text-[#007aff] hover:underline">
                View all →
              </button>
            </div>
            <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
              {projects.slice(0, 6).map((p) => {
                const initials = (p.projectOwnerName || "BD")
                  .split(" ")
                  .map((s: string) => s[0])
                  .join("")
                  .slice(0, 2);
                return (
                  <div
                    key={p.id}
                    onClick={() => navigate("/projects")}
                    className="min-w-[260px] max-w-[260px] cursor-pointer rounded-xl border border-[#ececec] p-3.5 hover:border-[#fc5e6a]"
                  >
                    <div className="flex items-center justify-between">
                      <StatusBadge label={p.stage} color="#BFE1F6" />
                      <span className="text-xs font-semibold text-gray-600">Progress {Number(p.progress).toFixed(2)}%</span>
                    </div>
                    <div className="mt-2 font-semibold text-sm truncate">{p.projectName}</div>
                    <div className="text-xs text-gray-500">{p.clientName}</div>
                    <div className="mt-2 flex items-center gap-2 text-xs text-gray-600">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#fee1e3] text-[10px] font-bold text-[#fc5e6a]">
                        {initials}
                      </span>
                      <span className="truncate">{p.latestRemark || "Active execution"}</span>
                    </div>
                    <div className="mt-2 flex justify-between border-t border-[#ececec] pt-2 text-[11px] text-gray-400">
                      <span>Created: {p.createdAt || "—"}</span>
                      <span>Handover: {p.handoverDate || "—"}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* My Tasks (Upcoming) */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">My Tasks (Upcoming)</h3>
              <button onClick={() => setTaskModal(true)} className="btn-primary px-3 py-1.5 text-xs">
                Create Task
              </button>
            </div>
            {upcomingTasks.length === 0 ? (
              <p className="py-5 text-center text-xs text-gray-400">No Upcoming tasks for now.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {upcomingTasks.slice(0, 4).map((t) => (
                  <div
                    key={t.id}
                    onClick={() => navigate("/tasks/my-works/board")}
                    className="flex cursor-pointer items-center justify-between rounded-lg border border-[#ececec] px-3 py-2 text-xs hover:bg-[#f8f8fa]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#fc5e6a]">{t.code}</span>
                      <span className="font-medium">{t.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge label={t.priority} color={t.priority === "Critical" ? "#FFBCBC" : "#FFE5A0"} />
                      <span className="text-gray-500">{t.dueDate}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Past Due Tasks */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Past Due Tasks</h3>
              <button onClick={() => navigate("/tasks/my-works/board")} className="text-xs font-semibold text-[#007aff] hover:underline">
                View all →
              </button>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#ececec] text-gray-500">
                  <tr>
                    <th className="py-2">Task Name</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Priority</th>
                    <th className="py-2">Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  {pastDueTasks.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-gray-400">No past due tasks</td>
                    </tr>
                  ) : (
                    pastDueTasks.map((t) => (
                      <tr key={t.id} className="border-b border-[#ececec] last:border-0">
                        <td className="py-2 font-medium">{t.code} — {t.title}</td>
                        <td className="py-2"><StatusBadge label={t.status} color="#E6E6E6" /></td>
                        <td className="py-2"><StatusBadge label={t.priority} color="#FFBCBC" /></td>
                        <td className="py-2 text-red-600">{t.dueDate}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* My Expense */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <h3 className="font-semibold">My Expense</h3>
                <span className="rounded-full bg-[#fee1e3] px-3 py-0.5 text-xs font-bold text-[#fc5e6a]">
                  Balance: {expenseSummary.amount}
                </span>
              </div>
              <button onClick={() => navigate("/petty-finance")} className="text-xs font-semibold text-[#007aff] hover:underline">
                View all →
              </button>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#ececec] text-gray-500">
                  <tr>
                    <th className="py-2">Id</th>
                    <th className="py-2">Project Name</th>
                    <th className="py-2">Transaction Date</th>
                    <th className="py-2">Amount</th>
                    <th className="py-2">Category</th>
                    <th className="py-2">Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {expenseList.slice(0, 5).map((tx) => (
                    <tr key={tx.id} className="border-b border-[#ececec] last:border-0">
                      <td className="py-2">#{tx.id}</td>
                      <td className="py-2">{tx.projectName || "—"}</td>
                      <td className="py-2">{tx.transactionDate}</td>
                      <td className={`py-2 font-semibold ${tx.txType === "Fund" ? "text-green-600" : "text-red-600"}`}>
                        {tx.txType === "Fund" ? "+" : "-"} {formatINR(tx.amount)}
                      </td>
                      <td className="py-2">{tx.category}</td>
                      <td className="py-2 text-gray-500">{tx.remark}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Field Visit Modal */}
      <Modal
        open={visitModal.open}
        title={visitModal.isPast ? "Log Past Field Visit" : "Start Field Visit"}
        onClose={() => setVisitModal({ open: false, isPast: false })}
      >
        <form onSubmit={submitVisit} className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-gray-600">Project Name</label>
            <input required value={visitProject} onChange={(e) => setVisitProject(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600">Location</label>
            <input required value={visitLocation} onChange={(e) => setVisitLocation(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600">Visit Notes</label>
            <textarea value={visitNotes} onChange={(e) => setVisitNotes(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setVisitModal({ open: false, isPast: false })} className="px-4 py-2 text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-sm">
              {visitModal.isPast ? "Save Past Visit" : "Start Visit"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Task Modal */}
      <Modal open={taskModal} title="Create Task" onClose={() => setTaskModal(false)}>
        <form onSubmit={createQuickTask} className="space-y-3">
          <input
            required
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="Task name..."
            className="w-full rounded-lg border px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTaskModal(false)} className="px-4 py-2 text-sm">Cancel</button>
            <button type="submit" className="btn-primary px-5 py-2 text-sm">Create</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
