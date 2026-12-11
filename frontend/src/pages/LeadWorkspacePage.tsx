import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, downloadFile, formatINR } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Modal, StatusBadge } from "../components/ui";
import {
  FollowUpCreateModal,
  FollowUpDetailsModal,
  MarkAsDoneModal,
  RescheduleFollowUpModal,
  emitFollowUpsChanged
} from "../components/FollowUpModals";

type WorkspaceTab =
  | "summary"
  | "details"
  | "notes"
  | "quotation"
  | "inspirations"
  | "documents"
  | "plan"
  | "finance"
  | "communication";

type DetailsSubTab = "details" | "followups" | "calls" | "activity" | "location";

const WORKSPACE_TABS: { key: WorkspaceTab; label: string; icon: string }[] = [
  { key: "summary", label: "Summary", icon: "dashboard" },
  { key: "details", label: "Details", icon: "person_outline" },
  { key: "notes", label: "Notes", icon: "sticky_note_2" },
  { key: "quotation", label: "Quotation 2.0", icon: "request_quote" },
  { key: "inspirations", label: "Inspirations", icon: "palette" },
  { key: "documents", label: "Documents", icon: "folder_open" },
  { key: "plan", label: "Project Plan", icon: "task_alt" },
  { key: "finance", label: "Finance Plan", icon: "account_balance_wallet" },
  { key: "communication", label: "Communication", icon: "forum" }
];

const normalizePhone = (p?: string) => (p || "").replace(/\D/g, "").slice(-10);

export function LeadWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const leadId = Number(id);

  const rawTab = (searchParams.get("tab") || "summary") as WorkspaceTab;
  const activeTab: WorkspaceTab = WORKSPACE_TABS.some((t) => t.key === rawTab) ? rawTab : "summary";
  const rawSub = (searchParams.get("subtab") || "details") as DetailsSubTab;
  const activeSubTab: DetailsSubTab = ["details", "followups", "calls", "activity", "location"].includes(rawSub)
    ? rawSub
    : "details";

  const setTab = (tab: WorkspaceTab, subtab?: DetailsSubTab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    if (subtab) next.set("subtab", subtab);
    else next.delete("subtab");
    setSearchParams(next);
  };

  const [loading, setLoading] = useState(true);
  const [lead, setLead] = useState<any>(null);
  const [allLeads, setAllLeads] = useState<any[]>([]);
  const [allProjects, setAllProjects] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [statuses, setStatuses] = useState<any[]>([]);
  const [sources, setSources] = useState<any[]>([]);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [scopes, setScopes] = useState<any[]>([]);
  const [projectTypes, setProjectTypes] = useState<any[]>([]);

  const [followups, setFollowups] = useState<any[]>([]);
  const [callLogs, setCallLogs] = useState<any[]>([]);
  const [notes, setNotes] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [backendDuplicates, setBackendDuplicates] = useState<any[]>([]);
  const [linkedProject, setLinkedProject] = useState<any>(null);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [inspirations, setInspirations] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [threads, setThreads] = useState<any[]>([]);

  const [form, setForm] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [quoteBusyId, setQuoteBusyId] = useState<number | null>(null);
  const [toast, setToast] = useState<string>("");
  const [error, setError] = useState<string>("");

  // Duplicate contacts filter
  const [dupFilter, setDupFilter] = useState<"All" | "Leads" | "Projects">("All");

  // Modals
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [welcomeForm, setWelcomeForm] = useState({ to_email: "", subject: "", body: "" });
  const [promoteOpen, setPromoteOpen] = useState(false);

  const [fupModalOpen, setFupModalOpen] = useState(false);
  const [detailsTarget, setDetailsTarget] = useState<any>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<any>(null);
  const [doneTarget, setDoneTarget] = useState<any>(null);

  const [callModalOpen, setCallModalOpen] = useState(false);
  const [callForm, setCallForm] = useState({
    direction: "Outbound",
    status: "Completed",
    duration_sec: 120,
    notes: ""
  });

  // Notes & @mention
  const [noteInput, setNoteInput] = useState("");
  const [mentionIds, setMentionIds] = useState<number[]>([]);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [createTaskFromNote, setCreateTaskFromNote] = useState(false);
  const [noteTaskDue, setNoteTaskDue] = useState(new Date().toISOString().slice(0, 10));
  const [noteAssigneeId, setNoteAssigneeId] = useState<number>(0);

  // Tasks & Docs & Inspirations & Communication
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: "",
    assignee_id: 0,
    priority: "Medium",
    due_date: new Date().toISOString().slice(0, 10),
    description: ""
  });
  const [uploadBusy, setUploadBusy] = useState(false);
  const [docDesc, setDocDesc] = useState("");
  const [inspFilter, setInspFilter] = useState("All");
  const [previewInsp, setPreviewInsp] = useState<any>(null);
  const [commMsg, setCommMsg] = useState({ subject: "", body: "" });
  const [tagInput, setTagInput] = useState("");

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3000);
  };

  const syncFormFromLead = (l: any) => {
    setForm({
      client_name: l.clientName || "",
      phone: l.phone || "",
      email: l.email || "",
      role: l.role || "Owner",
      allow_multiple_phone: Boolean(l.allowMultiplePhone),
      alternate_contacts: Array.isArray(l.alternateContacts) ? l.alternateContacts : [],
      project_name: l.projectName || "",
      status: l.status || "Created",
      sales_owner_id: l.salesOwnerId || 1,
      assigned_to_id: l.assignedToId || 1,
      budget: l.budget || "",
      scope: l.scope || "",
      project_type: l.projectType || "Residential",
      lead_value: Number(l.leadValue || 0),
      tentative_start_date: l.tentativeStartDate || "",
      financial_year: l.financialYear || "2026-27",
      description: l.description || "",
      latest_remark: l.latestRemark || "",
      source: l.source || "Website",
      meta_details: l.metaDetails || "",
      tags: Array.isArray(l.tags) ? l.tags : [],
      rating: Number(l.rating || 0),
      is_prospect: Boolean(l.isProspect),
      client_portal_enabled: l.clientPortalEnabled ?? true,
      city: l.city || "Pune",
      state: l.state || "Maharashtra",
      country: l.country || "India"
    });
  };

  const loadAll = async () => {
    if (!leadId) return;
    setLoading(true);
    setError("");
    try {
      const [
        directLead,
        leadsList,
        projectsList,
        activeUsers,
        stCfg,
        srcCfg,
        bdgCfg,
        scpCfg,
        ptCfg,
        inspList,
        chatList,
        richFups,
        leadQuotes
      ] = await Promise.all([
        api<any>(`/crmapi/leads/${leadId}`).catch(() => null),
        api<any[]>("/crmapi/allLeads", { method: "POST" }).catch(() => []),
        api<any[]>("/crmapi/allProjects", { method: "POST" }).catch(() => []),
        api<any[]>("/crmapi/getActiveUsers").catch(() => []),
        api<any[]>("/coreapi/account/leadConfig?type=LEAD_STATUS").catch(() => []),
        api<any[]>("/coreapi/account/leadConfig?type=SOURCE").catch(() => []),
        api<any[]>("/coreapi/account/leadConfig?type=BUDGET").catch(() => []),
        api<any[]>("/coreapi/account/leadConfig?type=SCOPE").catch(() => []),
        api<any[]>("/coreapi/account/leadConfig?type=PROJECT_TYPE").catch(() => []),
        api<any[]>("/crmapi/inspirations").catch(() => []),
        api<any[]>("/coreapi/chat/threads?channel=hzylochat").catch(() => []),
        api<any[]>(`/coreapi/follow-ups?lead_id=${leadId}`).catch(() => null),
        api<any[]>(`/aicoreapi/quotations?source_type=Leads&source_id=${leadId}`).catch(() => null)
      ]);

      const leadObj = directLead?.lead || directLead || leadsList.find((x) => x.id === leadId) || null;
      setLead(leadObj);
      setLinkedProject(directLead?.project || null);
      if (leadObj) {
        syncFormFromLead(leadObj);
        setWelcomeForm({
          to_email: leadObj.email || "",
          subject: `Welcome to Make My Interiors — ${leadObj.projectName || "Your Interior Project"}`,
          body: `Hi ${leadObj.clientName},\n\nThank you for connecting with us regarding ${leadObj.projectName || "your interior project"}. Our design consultant ${leadObj.assignedToName || ""} will guide you through the next steps.\n\nWarm regards,\nMake My Interiors`
        });
        setCommMsg({
          subject: `Update regarding ${leadObj.projectName || leadObj.clientName}`,
          body: ""
        });
      }

      setAllLeads(leadsList);
      setAllProjects(projectsList);
      setUsers(activeUsers);
      setStatuses(stCfg);
      setSources(srcCfg);
      setBudgets(bdgCfg);
      setScopes(scpCfg);
      setProjectTypes(ptCfg);
      setInspirations(inspList);
      setThreads(chatList);

      if (directLead && directLead.lead) {
        const actList = Array.isArray(directLead.activities) ? directLead.activities : [];
        setActivities(actList);
        setNotes(actList.filter((a: any) => a.activityType === "note"));
        setFollowups(
          Array.isArray(richFups)
            ? richFups
            : Array.isArray(directLead.followUps)
              ? directLead.followUps
              : []
        );
        setCallLogs(Array.isArray(directLead.callLogs) ? directLead.callLogs : []);
        setTasks(Array.isArray(directLead.tasks) ? directLead.tasks : []);
        setQuotations(
          Array.isArray(leadQuotes)
            ? leadQuotes
            : Array.isArray(directLead.quotations)
              ? directLead.quotations
              : []
        );
        setDocuments(Array.isArray(directLead.documents) ? directLead.documents : []);
        setBackendDuplicates(Array.isArray(directLead.duplicates) ? directLead.duplicates : []);
      } else {
        const [fupList, callList, quoteList, taskList, resAll] = await Promise.all([
          api<any[]>("/coreapi/follow-ups").catch(() => []),
          api<any[]>("/crmapi/call-logs").catch(() => []),
          api<any[]>("/aicoreapi/quotations").catch(() => []),
          api<any[]>("/coreapi/tasks").catch(() => []),
          api<any[]>("/coreapi/resources").catch(() => [])
        ]);
        setFollowups(fupList.filter((f) => f.leadId === leadId));
        setCallLogs(callList.filter((c) => c.leadId === leadId));
        setQuotations(quoteList.filter((q) => q.sourceType === "Leads" && q.sourceId === leadId));
        setTasks(taskList.filter((t) => t.projectOrLeadType === "Lead" && t.projectOrLeadId === leadId));
        const leadTag = `lead-${leadId}`;
        setDocuments(resAll.filter((d) => d.leadId === leadId || (Array.isArray(d.tags) && d.tags.includes(leadTag))));
        setActivities([]);
        setNotes([]);
        setBackendDuplicates([]);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load lead workspace");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const onChanged = () => {
      loadAll();
    };
    window.addEventListener("hzylo:followups-changed", onChanged);
    return () => window.removeEventListener("hzylo:followups-changed", onChanged);
  }, [leadId]);

  const statusColorMap = useMemo(
    () => Object.fromEntries(statuses.map((s) => [s.name, s.colorCode])),
    [statuses]
  );

  // Duplicate contacts matched via backend duplicates + live phone/email across Leads & Projects
  const duplicates = useMemo(() => {
    if (!lead) return [];
    const targetPhone = normalizePhone(form?.phone || lead.phone);
    const targetEmail = (form?.email || lead.email || "").trim().toLowerCase();
    const out: { kind: "Lead" | "Project"; id: number; name: string; project: string; phone: string; email: string; status: string }[] = [];
    const seenLeadIds = new Set<number>();

    if (dupFilter !== "Projects") {
      for (const l of backendDuplicates) {
        if (l.id === lead.id || seenLeadIds.has(l.id)) continue;
        seenLeadIds.add(l.id);
        out.push({
          kind: "Lead",
          id: l.id,
          name: l.clientName,
          project: l.projectName || "—",
          phone: l.phone,
          email: l.email || "—",
          status: l.status
        });
      }
      for (const l of allLeads) {
        if (l.id === lead.id || seenLeadIds.has(l.id)) continue;
        const matchPhone = targetPhone.length >= 7 && normalizePhone(l.phone) === targetPhone;
        const matchEmail = targetEmail && (l.email || "").trim().toLowerCase() === targetEmail;
        if (matchPhone || matchEmail) {
          seenLeadIds.add(l.id);
          out.push({
            kind: "Lead",
            id: l.id,
            name: l.clientName,
            project: l.projectName || "—",
            phone: l.phone,
            email: l.email || "—",
            status: l.status
          });
        }
      }
    }
    if (dupFilter !== "Leads") {
      for (const p of allProjects) {
        const matchPhone = targetPhone.length >= 7 && normalizePhone(p.phone) === targetPhone;
        const matchEmail = targetEmail && (p.email || "").trim().toLowerCase() === targetEmail;
        if (matchPhone || matchEmail) {
          out.push({
            kind: "Project",
            id: p.id,
            name: p.clientName,
            project: p.projectName || "—",
            phone: p.phone,
            email: p.email || "—",
            status: p.stage
          });
        }
      }
    }
    return out;
  }, [lead, form?.phone, form?.email, backendDuplicates, allLeads, allProjects, dupFilter]);

  const refreshDuplicates = async () => {
    try {
      const list = await api<any[]>(`/crmapi/leads/${leadId}/duplicates`);
      setBackendDuplicates(Array.isArray(list) ? list : []);
      flash("Duplicate contacts refreshed");
    } catch (err: any) {
      setError(err.message || "Failed to refresh duplicates");
    }
  };

  // Combined timeline for Activity subtab
  const timeline = useMemo(() => {
    const actIcon = (t?: string) => {
      switch (t) {
        case "note": return { icon: "sticky_note_2", color: "#fef3c7", label: "Note" };
        case "status": return { icon: "swap_horiz", color: "#e0f2fe", label: "Status Changed" };
        case "promotion": return { icon: "rocket_launch", color: "#dcfce7", label: "Promoted to Project" };
        case "welcome": return { icon: "waving_hand", color: "#f3e8ff", label: "Welcome Message" };
        default: return { icon: "history", color: "#fee1e3", label: t ? t.charAt(0).toUpperCase() + t.slice(1) : "Activity" };
      }
    };
    if (activities.length > 0) {
      return activities.map((a: any) => {
        const meta = actIcon(a.activityType);
        return {
          id: `act-${a.id}`,
          activityType: a.activityType,
          title: meta.label,
          content: a.content,
          userName: a.userName || "System",
          createdAt: (a.createdAt || "").slice(0, 16).replace("T", " "),
          icon: meta.icon,
          color: meta.color
        };
      });
    }
    if (!lead) return [];
    const list: { id: string; activityType: string; title: string; content: string; userName: string; createdAt: string; icon: string; color: string }[] = [];
    list.push({
      id: `lead-created-${lead.id}`,
      activityType: "created",
      title: "Lead Created",
      content: `${lead.clientName} (${lead.source || "Direct"}) · Status: ${lead.status}`,
      userName: lead.salesOwnerName || "System",
      createdAt: lead.createdAt || "",
      icon: "person_add",
      color: "#fee1e3"
    });
    for (const f of followups) {
      list.push({
        id: `fup-${f.id}`,
        activityType: "followup",
        title: `${f.type} Follow-Up (${f.status})`,
        content: f.title,
        userName: f.assigneeName || "Team",
        createdAt: `${f.scheduledDate} ${f.scheduledTime || ""}`.trim(),
        icon: f.type === "Meeting" ? "groups" : "phone_callback",
        color: "#BFE1F6"
      });
    }
    for (const c of callLogs) {
      list.push({
        id: `call-${c.id}`,
        activityType: "call",
        title: `${c.direction} Call (${c.status})`,
        content: c.notes || `${c.durationSec}s call with ${c.contactName}`,
        userName: c.userName || "Agent",
        createdAt: (c.calledAt || "").slice(0, 16).replace("T", " "),
        icon: "call",
        color: "#D4EDBC"
      });
    }
    return list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  }, [activities, lead, followups, callLogs]);

  const handleUpdateLead = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError("");
    try {
      const updated = await api(`/crmapi/leads/${leadId}`, {
        method: "PATCH",
        body: JSON.stringify(form)
      });
      setLead(updated);
      syncFormFromLead(updated);
      flash("Lead updated successfully");
    } catch (err: any) {
      setError(err.message || "Update failed");
    } finally {
      setSaving(false);
    }
  };

  const handlePromote = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await api<any>(`/crmapi/leads/${leadId}/promote`, {
        method: "POST",
        body: JSON.stringify({})
      });
      const promotedLead = res?.lead || res;
      setLead(promotedLead);
      if (res?.project) setLinkedProject(res.project);
      syncFormFromLead(promotedLead);
      setPromoteOpen(false);
      flash("Lead promoted to Project! View it in Execution → Projects.");
      await loadAll();
    } catch (err: any) {
      setError(err.message || "Promotion failed");
    } finally {
      setSaving(false);
    }
  };

  const handleSendWelcome = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api<any>(`/crmapi/leads/${leadId}/welcome`, {
        method: "POST"
      });
      if (res?.activity) {
        setActivities((prev) => [res.activity, ...prev]);
      }
      setWelcomeOpen(false);
      flash("Welcome message sent & logged");
    } catch (err: any) {
      setError(err.message || "Failed to send welcome message");
    }
  };

  const handleCreateCallLog = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/crmapi/call-logs", {
      method: "POST",
      body: JSON.stringify({
        lead_id: leadId,
        contact_name: lead?.clientName || "",
        phone: lead?.phone || "",
        ...callForm
      })
    });
    setCallModalOpen(false);
    setCallForm({ direction: "Outbound", status: "Completed", duration_sec: 120, notes: "" });
    flash("Call log recorded");
    await loadAll();
  };

  const handleNoteInputChange = (val: string) => {
    setNoteInput(val);
    const match = val.match(/@([A-Za-z0-9_ ]{0,24})$/);
    if (match) {
      setMentionOpen(true);
      setMentionQuery(match[1].toLowerCase());
    } else {
      setMentionOpen(false);
    }
  };

  const insertMention = (u: any) => {
    const replaced = noteInput.replace(/@([A-Za-z0-9_ ]{0,24})$/, `@${u.name} `);
    setNoteInput(replaced);
    if (!mentionIds.includes(u.id)) setMentionIds([...mentionIds, u.id]);
    if (!noteAssigneeId) setNoteAssigneeId(u.id);
    setMentionOpen(false);
  };

  const submitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    const text = noteInput.trim();
    try {
      const res = await api<any>(`/crmapi/leads/${leadId}/notes`, {
        method: "POST",
        body: JSON.stringify({
          content: text,
          mentioned_user_ids: mentionIds,
          create_task: createTaskFromNote,
          task_due_date: noteTaskDue
        })
      });
      if (res?.activity) {
        setActivities((prev) => [res.activity, ...prev]);
        if (res.activity.activityType === "note") {
          setNotes((prev) => [res.activity, ...prev]);
        }
      }
      if (res?.createdTask) {
        setTasks((prev) => [res.createdTask, ...prev]);
      }
      setNoteInput("");
      setMentionIds([]);
      setCreateTaskFromNote(false);
      flash(res?.createdTask ? "Note saved & Task created" : "Note saved");
    } catch (err: any) {
      setError(err.message || "Failed to save note");
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("scope", "My Company");
      fd.append("parent_path", "/");
      fd.append("lead_id", String(leadId));
      fd.append("description", docDesc);
      fd.append("tags", `lead-${leadId}`);
      await api("/coreapi/resources/upload", { method: "POST", body: fd });
      setDocDesc("");
      flash("Document uploaded");
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploadBusy(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskForm.title.trim()) return;
    await api("/coreapi/tasks", {
      method: "POST",
      body: JSON.stringify({
        title: taskForm.title,
        assignee_id: taskForm.assignee_id || lead?.assignedToId || user?.id,
        priority: taskForm.priority,
        due_date: taskForm.due_date,
        description: taskForm.description,
        project_or_lead_type: "Lead",
        project_or_lead_id: leadId,
        project_or_lead_name: lead?.projectName || lead?.clientName || ""
      })
    });
    setTaskModalOpen(false);
    setTaskForm({ title: "", assignee_id: 0, priority: "Medium", due_date: new Date().toISOString().slice(0, 10), description: "" });
    flash("Task added to Project Plan");
    await loadAll();
  };

  if (loading && !lead) {
    return <div className="p-8 text-sm text-gray-500">Loading Lead Workspace...</div>;
  }

  if (!lead || !form) {
    return (
      <div className="card-surface mx-auto mt-10 max-w-lg p-8 text-center space-y-3">
        <span className="material-icons !text-4xl text-gray-400">person_off</span>
        <div className="text-base font-semibold">Lead #{id} not found</div>
        <button onClick={() => navigate("/leadListing")} className="btn-primary px-4 py-2 text-xs">
          Back to Leads
        </button>
      </div>
    );
  }

  const leadCode = `LD-${String(lead.id).padStart(4, "0")}`;
  const isConverted = lead.status === "Converted";
  const pendingFollowups = followups.filter((f) => f.status === "Pending" || f.status === "Missed");
  const totalQuoted = quotations.reduce((acc, q) => acc + Number(q.totalAmount || 0), 0);
  const approvedQuoted = quotations
    .filter((q) => ["Internally Approved", "Accepted By Client", "Contract Created"].includes(q.status))
    .reduce((acc, q) => acc + Number(q.totalAmount || 0), 0);
  const activeQuote =
    quotations.find(
      (q) =>
        ["Contract Created", "Accepted By Client", "Internally Approved", "Under Negotiation"].includes(q.status) &&
        Array.isArray(q.paymentSlabs) &&
        q.paymentSlabs.length > 0
    ) ||
    quotations.find((q) => Array.isArray(q.paymentSlabs) && q.paymentSlabs.length > 0) ||
    quotations[0];

  const handleQuoteAction = async (qId: number, action: "share" | "create-contract") => {
    setQuoteBusyId(qId);
    setError("");
    try {
      await api(`/aicoreapi/quotations/${qId}/${action}`, { method: "POST" });
      await loadAll();
      flash(action === "share" ? "Quotation shared & prices locked" : "Contract created & payment slabs generated");
    } catch (err: any) {
      setError(err.message || `Failed to ${action === "share" ? "share quotation" : "create contract"}`);
    } finally {
      setQuoteBusyId(null);
    }
  };

  const summaryTiles: {
    title: string;
    subtitle: string;
    icon: string;
    bg: string;
    fg: string;
    metric: string;
    onClick: () => void;
  }[] = [
    {
      title: "Details",
      subtitle: "Contact, project info & duplicates",
      icon: "person_outline",
      bg: "#fee1e3",
      fg: "#fc5e6a",
      metric: `${lead.projectType || "Residential"} · ${lead.city || "Pune"}`,
      onClick: () => setTab("details", "details")
    },
    {
      title: "Follow Ups",
      subtitle: "Scheduled callbacks & meetings",
      icon: "event_available",
      bg: "#e0f2fe",
      fg: "#007aff",
      metric: `${pendingFollowups.length} pending / ${followups.length} total`,
      onClick: () => setTab("details", "followups")
    },
    {
      title: "Call Logs",
      subtitle: "Inbound & outbound call history",
      icon: "call",
      bg: "#dcfce7",
      fg: "#16a34a",
      metric: `${callLogs.length} logged calls`,
      onClick: () => setTab("details", "calls")
    },
    {
      title: "Notes",
      subtitle: "Project notes & @mention tasks",
      icon: "sticky_note_2",
      bg: "#fef3c7",
      fg: "#d97706",
      metric: `${notes.length} notes`,
      onClick: () => setTab("notes")
    },
    {
      title: "Quotation 2.0",
      subtitle: "BOQs, modular & regular quotes",
      icon: "request_quote",
      bg: "#f3e8ff",
      fg: "#9333ea",
      metric: `${quotations.length} quotes · ${formatINR(totalQuoted)}${activeQuote?.version ? ` (v${activeQuote.version})` : ""}`,
      onClick: () => setTab("quotation")
    },
    {
      title: "Inspirations",
      subtitle: "Design styles & mood references",
      icon: "palette",
      bg: "#ffe4e6",
      fg: "#e11d48",
      metric: `${inspirations.length} designs`,
      onClick: () => setTab("inspirations")
    },
    {
      title: "Documents",
      subtitle: "Floor plans, briefs & attachments",
      icon: "folder_open",
      bg: "#e0e7ff",
      fg: "#4f46e5",
      metric: `${documents.length} files`,
      onClick: () => setTab("documents")
    },
    {
      title: "Project Plan",
      subtitle: "Lead tasks, milestones & assignees",
      icon: "task_alt",
      bg: "#ccfbf1",
      fg: "#0d9488",
      metric: `${tasks.length} tasks`,
      onClick: () => setTab("plan")
    },
    {
      title: "Finance Plan",
      subtitle: "Budget, value & conversion readiness",
      icon: "account_balance_wallet",
      bg: "#fef9c3",
      fg: "#ca8a04",
      metric: formatINR(lead.leadValue),
      onClick: () => setTab("finance")
    },
    {
      title: "Communication",
      subtitle: "Email, WhatsApp & HzyloChat",
      icon: "forum",
      bg: "#f1f5f9",
      fg: "#334155",
      metric: lead.email || lead.phone,
      onClick: () => setTab("communication")
    }
  ];

  const inspStyles = ["All", ...Array.from(new Set(inspirations.map((i) => i.style).filter(Boolean)))];
  const filteredInsps = inspFilter === "All" ? inspirations : inspirations.filter((i) => i.style === inspFilter);

  return (
    <div className="space-y-4">
      {/* Breadcrumb + Top Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <button onClick={() => navigate("/leadListing")} className="font-semibold text-[#007aff] hover:underline">
              Leads
            </button>
            <span className="material-icons !text-sm">chevron_right</span>
            <span className="font-semibold text-[#1d1b20]">
              {leadCode} - {lead.clientName}
              {lead.projectName ? ` - ${lead.projectName}` : ""}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[#1d1b20]">{lead.projectName || lead.clientName}</h1>
            <StatusBadge label={lead.status} color={statusColorMap[lead.status] || "#E6E6E6"} />
            {lead.isProspect && <StatusBadge label="Prospect" color="#FFE5A0" />}
            <span className="text-xs text-gray-500">
              Owner: <strong>{lead.assignedToName || "Unassigned"}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setWelcomeOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-[#ececec] bg-white px-3 py-2 text-xs font-semibold hover:bg-[#f8f8fa]"
          >
            <span className="material-icons !text-sm text-[#007aff]">waving_hand</span>
            Send Welcome Message
          </button>

          {can("sales.leads.promote") && (
            isConverted ? (
              <button
                onClick={() => navigate("/projects")}
                className="flex items-center gap-1.5 rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-xs font-semibold text-green-700"
              >
                <span className="material-icons !text-sm">check_circle</span>
                {linkedProject?.projectName ? `Converted · ${linkedProject.projectName}` : "Converted · View Project"}
              </button>
            ) : (
              <button
                onClick={() => setPromoteOpen(true)}
                className="flex items-center gap-1.5 rounded-lg border border-[#fc5e6a] bg-[#fee1e3] px-3 py-2 text-xs font-semibold text-[#fc5e6a] hover:bg-[#fc5e6a] hover:text-white transition-colors"
              >
                <span className="material-icons !text-sm">rocket_launch</span>
                Promote to Project
              </button>
            )
          )}

          {can("sales.leads.add_edit") && (
            <button
              onClick={() => handleUpdateLead()}
              disabled={saving}
              className="btn-primary flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <span className="material-icons !text-sm">save</span>
              {saving ? "Updating..." : "Update"}
            </button>
          )}
        </div>
      </div>

      {toast && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-xs font-medium text-green-700">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Horizontal Workspace Tabs */}
      <div className="card-surface flex items-center gap-1 overflow-x-auto px-2 py-1.5">
        {WORKSPACE_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === t.key ? "bg-[#fc5e6a] text-white" : "text-gray-600 hover:bg-[#f8f8fa]"
            }`}
          >
            <span className="material-icons !text-sm">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: SUMMARY */}
      {activeTab === "summary" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Lead Value</div>
              <div className="mt-1 text-lg font-bold">{formatINR(lead.leadValue)}</div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Budget / Scope</div>
              <div className="mt-1 text-sm font-bold truncate">{lead.budget || "Not set"}</div>
              <div className="text-[11px] text-gray-500 truncate">{lead.scope || "—"}</div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Pending Follow-Ups</div>
              <div className="mt-1 text-lg font-bold text-[#007aff]">{pendingFollowups.length}</div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Quotations Value</div>
              <div className="mt-1 text-lg font-bold text-[#9333ea]">{formatINR(totalQuoted)}</div>
              <div className="text-[11px] text-gray-500 truncate">
                {approvedQuoted > 0 ? `Approved: ${formatINR(approvedQuoted)}` : `${quotations.length} quote(s)`}
              </div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Project Plan Tasks</div>
              <div className="mt-1 text-lg font-bold text-[#0d9488]">{tasks.length}</div>
            </div>
          </div>

          <div className="card-surface p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#1d1b20]">Explore Lead Modules</h2>
              <span className="text-xs text-gray-500">Click any module tile to jump straight in</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {summaryTiles.map((tile) => (
                <button
                  key={tile.title}
                  onClick={tile.onClick}
                  className="group flex flex-col items-start rounded-xl border border-[#ececec] bg-white p-4 text-left transition hover:border-[#fc5e6a] hover:shadow-md"
                >
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-xl"
                    style={{ backgroundColor: tile.bg, color: tile.fg }}
                  >
                    <span className="material-icons">{tile.icon}</span>
                  </div>
                  <div className="mt-3 font-semibold text-sm text-[#1d1b20] group-hover:text-[#fc5e6a]">
                    {tile.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-gray-500">{tile.subtitle}</div>
                  <div className="mt-2 rounded-full bg-[#f8f8fa] px-2.5 py-0.5 text-[11px] font-semibold text-gray-700">
                    {tile.metric}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {lead.latestRemark && (
            <div className="card-surface flex items-center justify-between p-4 text-xs">
              <div>
                <span className="font-semibold text-gray-500">Latest Remark: </span>
                <span className="text-[#1d1b20]">{lead.latestRemark}</span>
              </div>
              <button onClick={() => setTab("notes")} className="font-semibold text-[#007aff] hover:underline">
                Add Note →
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DETAILS */}
      {activeTab === "details" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["details", "Details"],
                ["followups", `Follow Ups (${followups.length})`],
                ["calls", `Call Logs (${callLogs.length})`],
                ["activity", "Activity"],
                ["location", "Location"]
              ] as [DetailsSubTab, string][]
            ).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setTab("details", k)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  activeSubTab === k ? "bg-[#fee1e3] text-[#fc5e6a]" : "bg-white border border-[#ececec] text-gray-600"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {activeSubTab === "details" && (
            <form onSubmit={handleUpdateLead} className="space-y-4">
              {/* Top Flags */}
              <div className="card-surface flex flex-wrap items-center gap-6 p-4 text-xs">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_prospect}
                    onChange={(e) => setForm({ ...form, is_prospect: e.target.checked })}
                  />
                  Prospect
                </label>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.client_portal_enabled}
                    onChange={(e) => setForm({ ...form, client_portal_enabled: e.target.checked })}
                  />
                  Enable Client App Login
                </label>
                <div className="flex items-center gap-1">
                  <span className="mr-1 font-semibold">Rating:</span>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button key={star} type="button" onClick={() => setForm({ ...form, rating: star })}>
                      <span className={`material-icons !text-lg ${form.rating >= star ? "text-amber-400" : "text-gray-300"}`}>
                        star
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Contact Details */}
              <div className="card-surface p-5 space-y-4">
                <h3 className="text-sm font-bold">Contact Details</h3>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Client Name *</label>
                    <input
                      required
                      value={form.client_name}
                      onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Phone *</label>
                    <input
                      required
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Email</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Role</label>
                    <select
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    >
                      {["Owner", "Site Manager", "Consultant", "Maintenance"].map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-gray-600">
                    <input
                      type="checkbox"
                      checked={form.allow_multiple_phone}
                      onChange={(e) => setForm({ ...form, allow_multiple_phone: e.target.checked })}
                    />
                    Allow multiple leads with same phone
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        alternate_contacts: [...form.alternate_contacts, { name: "", phone: "", role: "Family" }]
                      })
                    }
                    className="text-xs font-semibold text-[#007aff] hover:underline"
                  >
                    + Add Alternate Contact
                  </button>
                </div>

                {form.alternate_contacts.length > 0 && (
                  <div className="space-y-2 pt-2">
                    {form.alternate_contacts.map((ac: any, idx: number) => (
                      <div key={idx} className="grid grid-cols-1 gap-2 rounded-lg bg-[#f8f8fa] p-2.5 sm:grid-cols-4">
                        <input
                          placeholder="Contact name"
                          value={ac.name || ""}
                          onChange={(e) => {
                            const next = [...form.alternate_contacts];
                            next[idx] = { ...next[idx], name: e.target.value };
                            setForm({ ...form, alternate_contacts: next });
                          }}
                          className="rounded border bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          placeholder="Phone"
                          value={ac.phone || ""}
                          onChange={(e) => {
                            const next = [...form.alternate_contacts];
                            next[idx] = { ...next[idx], phone: e.target.value };
                            setForm({ ...form, alternate_contacts: next });
                          }}
                          className="rounded border bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          placeholder="Relation / Role"
                          value={ac.role || ""}
                          onChange={(e) => {
                            const next = [...form.alternate_contacts];
                            next[idx] = { ...next[idx], role: e.target.value };
                            setForm({ ...form, alternate_contacts: next });
                          }}
                          className="rounded border bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              alternate_contacts: form.alternate_contacts.filter((_: any, i: number) => i !== idx)
                            })
                          }
                          className="text-xs font-semibold text-red-600"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Project Details */}
              <div className="card-surface p-5 space-y-4">
                <h3 className="text-sm font-bold">Project Details</h3>
                <div className="grid gap-4 md:grid-cols-3">
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Project Name</label>
                    <input
                      value={form.project_name}
                      onChange={(e) => setForm({ ...form, project_name: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Status</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    >
                      {statuses.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Lead Value (₹)</label>
                    <input
                      type="number"
                      value={form.lead_value}
                      onChange={(e) => setForm({ ...form, lead_value: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Sales Owner</label>
                    <select
                      value={form.sales_owner_id}
                      onChange={(e) => setForm({ ...form, sales_owner_id: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    >
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.roleName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Assigned To</label>
                    <select
                      value={form.assigned_to_id}
                      onChange={(e) => setForm({ ...form, assigned_to_id: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    >
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Budget</label>
                    <select
                      value={form.budget}
                      onChange={(e) => setForm({ ...form, budget: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    >
                      <option value="">Select Budget</option>
                      {budgets.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Scope</label>
                    <select
                      value={form.scope}
                      onChange={(e) => setForm({ ...form, scope: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    >
                      <option value="">Select Scope</option>
                      {scopes.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Project Type</label>
                    <select
                      value={form.project_type}
                      onChange={(e) => setForm({ ...form, project_type: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    >
                      {projectTypes.map((pt) => (
                        <option key={pt.id} value={pt.name}>
                          {pt.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Tentative Start Date</label>
                    <input
                      type="date"
                      value={form.tentative_start_date}
                      onChange={(e) => setForm({ ...form, tentative_start_date: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Financial Year</label>
                    <select
                      value={form.financial_year}
                      onChange={(e) => setForm({ ...form, financial_year: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    >
                      <option>2026-27</option>
                      <option>2025-26</option>
                      <option>2027-28</option>
                    </select>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Description</label>
                    <textarea
                      rows={2}
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Latest Remark</label>
                    <textarea
                      rows={2}
                      value={form.latest_remark}
                      onChange={(e) => setForm({ ...form, latest_remark: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Additional Information */}
              <div className="card-surface p-5 space-y-4">
                <h3 className="text-sm font-bold">Additional Information</h3>
                <div className="grid gap-4 md:grid-cols-3">
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Source</label>
                    <select
                      value={form.source}
                      onChange={(e) => setForm({ ...form, source: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    >
                      {sources.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Meta Details</label>
                    <input
                      value={form.meta_details}
                      onChange={(e) => setForm({ ...form, meta_details: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600">Tags</label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && tagInput.trim()) {
                            e.preventDefault();
                            if (!form.tags.includes(tagInput.trim())) {
                              setForm({ ...form, tags: [...form.tags, tagInput.trim()] });
                            }
                            setTagInput("");
                          }
                        }}
                        placeholder="Add tag & press Enter"
                        className="w-full rounded-lg border border-[#ececec] px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {form.tags.map((tg: string) => (
                        <span key={tg} className="inline-flex items-center gap-1 rounded-full bg-[#fee1e3] px-2.5 py-0.5 text-[11px] font-medium text-[#fc5e6a]">
                          {tg}
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, tags: form.tags.filter((x: string) => x !== tg) })}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Duplicate Contacts Checker */}
              <div className="card-surface p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">Duplicate Contacts</h3>
                    <p className="text-xs text-gray-500">
                      Checks matching phone ({form.phone || "—"}) or email ({form.email || "—"}) across Leads &amp; Projects
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(["All", "Leads", "Projects"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setDupFilter(f)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          dupFilter === f ? "bg-[#fc5e6a] text-white" : "bg-[#f3f3f3] text-gray-700"
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={refreshDuplicates}
                      className="rounded-full border border-[#ececec] bg-white px-2.5 py-1 text-xs font-semibold text-[#007aff] hover:bg-blue-50"
                      title="Refresh duplicates from server"
                    >
                      Refresh
                    </button>
                  </div>
                </div>
                {duplicates.length === 0 ? (
                  <div className="rounded-lg bg-green-50 px-3 py-2 text-xs text-green-700">
                    No duplicate contacts found in {dupFilter}.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b bg-[#f8f8fa] text-gray-600">
                        <tr>
                          <th className="p-2">Type</th>
                          <th className="p-2">Name</th>
                          <th className="p-2">Project</th>
                          <th className="p-2">Phone</th>
                          <th className="p-2">Email</th>
                          <th className="p-2">Status / Stage</th>
                        </tr>
                      </thead>
                      <tbody>
                        {duplicates.map((d) => (
                          <tr
                            key={`${d.kind}-${d.id}`}
                            onClick={() => navigate(d.kind === "Lead" ? `/leadConfig/${d.id}` : "/projects")}
                            className="cursor-pointer border-b hover:bg-[#f8f8fa]"
                          >
                            <td className="p-2 font-semibold">{d.kind} #{d.id}</td>
                            <td className="p-2 text-[#007aff] font-medium">{d.name}</td>
                            <td className="p-2">{d.project}</td>
                            <td className="p-2">{d.phone}</td>
                            <td className="p-2">{d.email}</td>
                            <td className="p-2"><StatusBadge label={d.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </form>
          )}

          {activeSubTab === "followups" && (
            <div className="card-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Lead Follow Ups</h3>
                <button onClick={() => setFupModalOpen(true)} className="btn-primary px-3.5 py-1.5 text-xs">
                  + Add Follow Up
                </button>
              </div>
              {followups.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500">No follow-ups scheduled for this lead yet.</div>
              ) : (
                <div className="space-y-2">
                  {followups.map((f) => (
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
                            color={f.status === "Done" ? "#D4EDBC" : f.status === "Missed" ? "#FFCFC9" : "#BFE1F6"}
                          />
                          {Number(f.rescheduleCount || 0) > 0 && (
                            <StatusBadge label={`Rescheduled ${f.rescheduleCount}x`} color="#FFE5A0" />
                          )}
                          <span className="font-semibold text-sm">{f.title}</span>
                        </div>
                        <div className="mt-1 text-gray-500">
                          {f.scheduledDate} at {f.scheduledTime} · Priority: {f.priority} · Assignee: {f.assigneeName}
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
                              await api(`/coreapi/follow-ups/${f.id}`, { method: "PATCH", body: JSON.stringify({ status: "Cancelled" }) });
                              emitFollowUpsChanged();
                              await loadAll();
                            }}
                            className="rounded border border-red-200 px-2.5 py-1 font-semibold text-red-600"
                          >
                            Cancel
                          </button>
                        )}
                        <a href={`/coreapi/follow-ups/${f.id}/ics`} className="rounded border px-2.5 py-1 font-semibold text-[#007aff]">
                          .ICS
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSubTab === "calls" && (
            <div className="card-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Lead Call Logs</h3>
                <button onClick={() => setCallModalOpen(true)} className="btn-primary px-3.5 py-1.5 text-xs">
                  + Add Call Log
                </button>
              </div>
              {callLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500">No call logs recorded for this lead yet.</div>
              ) : (
                <div className="space-y-2">
                  {callLogs.map((c) => (
                    <div key={c.id} className="flex items-center justify-between rounded-xl border border-[#ececec] p-3.5 text-xs">
                      <div>
                        <div className="flex items-center gap-2 font-semibold">
                          <StatusBadge label={c.direction} color={c.direction === "Inbound" ? "#BFE1F6" : "#E6CFF2"} />
                          <span>{c.contactName}</span>
                          <span className="text-gray-400">({c.phone})</span>
                        </div>
                        <div className="mt-1 text-gray-500">
                          Agent: {c.userName} · Duration: {c.durationSec}s · {(c.calledAt || "").slice(0, 16).replace("T", " ")}
                        </div>
                        {c.notes && <div className="mt-1 text-gray-700">{c.notes}</div>}
                      </div>
                      <StatusBadge label={c.status} color={c.status === "Completed" ? "#D4EDBC" : "#FFE5A0"} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSubTab === "activity" && (
            <div className="card-surface p-5 space-y-3">
              <h3 className="text-sm font-bold">Lead Activity Timeline</h3>
              {timeline.length === 0 ? (
                <div className="py-6 text-center text-xs text-gray-500">No activity recorded yet.</div>
              ) : (
                <div className="space-y-3">
                  {timeline.map((ev: any, idx: number) => (
                    <div key={ev.id || idx} className="flex items-start gap-3 border-l-2 border-[#ececec] pl-3">
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                        style={{ backgroundColor: ev.color || "#fee1e3" }}
                      >
                        <span className="material-icons !text-base text-[#1d1b20]">{ev.icon || "history"}</span>
                      </div>
                      <div className="flex-1 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#1d1b20]">
                            {ev.title || ev.activityType || "Activity"}
                          </span>
                          <span className="text-[11px] text-gray-400">{ev.createdAt}</span>
                        </div>
                        <div className="mt-0.5 text-gray-600">{ev.content}</div>
                        <div className="mt-0.5 text-[11px] text-gray-400">By {ev.userName || "System"}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSubTab === "location" && (
            <form onSubmit={handleUpdateLead} className="card-surface p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Site / Lead Location</h3>
                {can("sales.leads.add_edit") && (
                  <button type="submit" disabled={saving} className="btn-primary px-4 py-1.5 text-xs">
                    {saving ? "Saving..." : "Save Location"}
                  </button>
                )}
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600">City</label>
                  <input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600">State</label>
                  <input
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600">Country</label>
                  <input
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: NOTES */}
      {activeTab === "notes" && (
        <div className="space-y-4">
          <form onSubmit={submitNote} className="card-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Project Notes</h3>
              <button
                type="button"
                onClick={() => {
                  setNoteInput((n) => (n ? `${n} @` : "@"));
                  setMentionOpen(true);
                  setMentionQuery("");
                }}
                className="rounded-lg border px-2.5 py-1 text-xs font-semibold text-[#007aff] hover:bg-blue-50"
              >
                @ Mention Teammate
              </button>
            </div>

            <div className="relative">
              <textarea
                rows={3}
                value={noteInput}
                onChange={(e) => handleNoteInputChange(e.target.value)}
                placeholder="Write a project note... Type @ to mention a teammate and optionally auto-create a task."
                className="w-full rounded-lg border border-[#ececec] p-3 text-sm"
              />
              {mentionOpen && (
                <div className="absolute left-0 top-full z-20 mt-1 max-h-48 w-72 overflow-y-auto rounded-lg border bg-white py-1 shadow-xl text-xs">
                  {users
                    .filter((u) => u.name.toLowerCase().includes(mentionQuery))
                    .map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => insertMention(u)}
                        className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-[#fee1e3]"
                      >
                        <span className="font-semibold">{u.name}</span>
                        <span className="text-gray-400">{u.roleName}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createTaskFromNote}
                    onChange={(e) => setCreateTaskFromNote(e.target.checked)}
                  />
                  Auto-create Task (create_task)
                </label>
                {createTaskFromNote && (
                  <>
                    <select
                      value={noteAssigneeId || user?.id || 1}
                      onChange={(e) => setNoteAssigneeId(Number(e.target.value))}
                      className="rounded border px-2 py-1 text-xs"
                    >
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          Assignee: {u.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={noteTaskDue}
                      onChange={(e) => setNoteTaskDue(e.target.value)}
                      className="rounded border px-2 py-1 text-xs"
                    />
                  </>
                )}
              </div>
              <button type="submit" className="btn-primary px-4 py-2 text-xs">
                Save Note
              </button>
            </div>
          </form>

          <div className="card-surface p-5 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-gray-500">Saved Notes ({notes.length})</h4>
            {notes.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-500">
                No structured notes yet. Latest remark: {lead.latestRemark || "—"}
              </div>
            ) : (
              notes.map((n) => (
                <div key={n.id} className="rounded-xl border border-[#ececec] p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#1d1b20]">{n.userName || n.authorName || "Team Member"}</span>
                    <span className="text-[11px] text-gray-400">{(n.createdAt || "").slice(0, 16).replace("T", " ")}</span>
                  </div>
                  <div className="text-gray-700 whitespace-pre-wrap">{n.content}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: QUOTATION 2.0 */}
      {activeTab === "quotation" && (
        <div className="card-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold">Quotation 2.0</h3>
              <p className="text-xs text-gray-500">Quotations linked to {lead.clientName} ({leadCode})</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => navigate(`/quotations?sourceType=Leads&sourceId=${lead.id}&create=1`)}
                className="btn-primary px-4 py-2 text-xs"
              >
                + Create Quotation
              </button>
            </div>
          </div>

          {quotations.length === 0 ? (
            <div className="rounded-xl border border-dashed p-8 text-center text-xs text-gray-500">
              No quotations linked to this lead yet. Click <strong>+ Create Quotation</strong> to build one in Quotation 2.0.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-[#f8f8fa] text-gray-600">
                  <tr>
                    <th className="p-2.5">Ref / Ver</th>
                    <th className="p-2.5">Quotation Name</th>
                    <th className="p-2.5">Type / Pricing</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Gross Total</th>
                    <th className="p-2.5">Fees &amp; GST</th>
                    <th className="p-2.5">Finalised Amount</th>
                    <th className="p-2.5">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {quotations.map((q) => {
                    const isLocked = q.pricesLocked !== false;
                    const designFee = Number(q.designingFeeAmount || 0);
                    const otherFee = Number(q.otherChargesAmount || 0);
                    const taxAmt = Number(q.taxAmount || 0);
                    const isEstimate = q.pricingMode === "estimate" || designFee > 0 || otherFee > 0 || (q.paymentSlabs?.length || 0) > 0;
                    const canShare = !["Accepted By Client", "Contract Created", "Discarded", "Rejected By Client"].includes(q.status);
                    return (
                      <tr key={q.id} className="border-b hover:bg-[#f8f8fa]">
                        <td className="p-2.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px]">{q.referenceNumber}</span>
                            <span className="rounded bg-[#f3e8ff] px-1.5 py-0.5 text-[10px] font-bold text-[#9333ea]">
                              v{q.version || 1}
                            </span>
                          </div>
                          <div className={`mt-0.5 inline-flex items-center gap-1 text-[10px] ${isLocked ? "text-amber-700" : "text-emerald-700"}`}>
                            <span className="material-icons !text-[12px]">{isLocked ? "lock" : "lock_open"}</span>
                            <span>{isLocked ? "Prices Locked" : "Live Prices"}</span>
                          </div>
                        </td>
                        <td className="p-2.5 font-semibold">{q.name}</td>
                        <td className="p-2.5">
                          <div>{q.quotationType}</div>
                          {isEstimate && <span className="text-[10px] text-gray-500">Estimate BOQ</span>}
                        </td>
                        <td className="p-2.5"><StatusBadge label={q.status} color="#BFE1F6" /></td>
                        <td className="p-2.5">{formatINR(q.subtotal ?? q.totalAmount)}</td>
                        <td className="p-2.5 text-[11px] text-gray-600">
                          {designFee > 0 && <div>Design: {formatINR(designFee)}</div>}
                          {otherFee > 0 && <div>Other: {formatINR(otherFee)}</div>}
                          {taxAmt > 0 && <div>GST: {formatINR(taxAmt)}</div>}
                          {designFee === 0 && otherFee === 0 && taxAmt === 0 && "—"}
                        </td>
                        <td className="p-2.5 font-bold">{formatINR(q.totalAmount)}</td>
                        <td className="p-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => navigate(`/quotations?sourceType=Leads&sourceId=${lead.id}&quoteId=${q.id}`)}
                              className="font-semibold text-[#007aff] hover:underline"
                            >
                              Open Estimate
                            </button>
                            {canShare && (
                              <button
                                disabled={quoteBusyId === q.id}
                                onClick={() => handleQuoteAction(q.id, "share")}
                                className="rounded border border-[#007aff]/30 bg-[#e0f2fe] px-2 py-0.5 text-[11px] font-semibold text-[#007aff] hover:bg-[#bae6fd] disabled:opacity-50"
                              >
                                Share
                              </button>
                            )}
                            {q.status === "Accepted By Client" && (
                              <button
                                disabled={quoteBusyId === q.id}
                                onClick={() => handleQuoteAction(q.id, "create-contract")}
                                className="rounded bg-[#16a34a] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#15803d] disabled:opacity-50"
                              >
                                Create Contract
                              </button>
                            )}
                            {q.status === "Contract Created" && q.contractProjectId && (
                              <button
                                onClick={() => navigate("/projects")}
                                className="inline-flex items-center gap-1 rounded-full bg-[#dcfce7] px-2 py-0.5 text-[10px] font-semibold text-[#15803d] hover:underline"
                              >
                                Contract Project #{q.contractProjectId}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: INSPIRATIONS */}
      {activeTab === "inspirations" && (
        <div className="card-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold">Design Inspirations</h3>
              <p className="text-xs text-gray-500">Share interior concepts and mood references with {lead.clientName}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={inspFilter}
                onChange={(e) => setInspFilter(e.target.value)}
                className="rounded-lg border px-3 py-1.5 text-xs"
              >
                {inspStyles.map((st) => (
                  <option key={st}>{st}</option>
                ))}
              </select>
              <button
                onClick={() => navigate("/inspirations/list")}
                className="btn-outline-primary px-3.5 py-1.5 text-xs"
              >
                Open Inspirations Library
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {filteredInsps.map((insp) => (
              <div
                key={insp.id}
                onClick={() => setPreviewInsp(insp)}
                className="cursor-pointer overflow-hidden rounded-xl border border-[#ececec] bg-white transition hover:shadow-md"
              >
                <img src={insp.imageUrl} alt={insp.title} className="h-40 w-full object-cover" />
                <div className="p-3 text-xs">
                  <div className="font-semibold truncate">{insp.title}</div>
                  <div className="mt-0.5 text-gray-500">{insp.style} · {insp.roomType}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: DOCUMENTS */}
      {activeTab === "documents" && (
        <div className="card-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold">Lead Documents</h3>
              <p className="text-xs text-gray-500">Floor plans, site photos, KYC &amp; briefs attached to {leadCode}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={docDesc}
                onChange={(e) => setDocDesc(e.target.value)}
                placeholder="Description (optional)"
                className="rounded-lg border px-3 py-1.5 text-xs"
              />
              <label className="btn-primary cursor-pointer px-4 py-2 text-xs">
                {uploadBusy ? "Uploading..." : "+ Upload Document"}
                <input type="file" onChange={handleUploadDoc} className="hidden" disabled={uploadBusy} />
              </label>
            </div>
          </div>

          {documents.length === 0 ? (
            <div className="rounded-xl border border-dashed p-8 text-center text-xs text-gray-500">
              No documents uploaded for this lead yet.
            </div>
          ) : (
            <div className="space-y-2">
              {documents.map((doc) => (
                <div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ececec] p-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="material-icons text-[#4f46e5]">description</span>
                    <div>
                      <div className="font-semibold">{doc.name}</div>
                      <div className="text-gray-500">
                        {Math.max(1, Math.round(Number(doc.sizeBytes || 0) / 1024))} KB · Uploaded by {doc.uploadedBy} on {doc.uploadedAt}
                        {doc.description ? ` · ${doc.description}` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {doc.fileUrl && (
                      <button
                        onClick={() => downloadFile(doc.fileUrl, doc.name)}
                        className="rounded border px-2.5 py-1 font-semibold text-[#007aff]"
                      >
                        Download
                      </button>
                    )}
                    {can("drive.delete") && (
                      <button
                        onClick={async () => {
                          await api(`/coreapi/resources/${doc.id}`, { method: "DELETE" });
                          flash("Document deleted");
                          await loadAll();
                        }}
                        className="rounded border border-red-200 px-2.5 py-1 font-semibold text-red-600"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: PROJECT PLAN */}
      {activeTab === "plan" && (
        <div className="card-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold">Project Plan (Lead Tasks)</h3>
              <p className="text-xs text-gray-500">Track pre-sales site visits, measurements &amp; BOQ tasks for {leadCode}</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => navigate("/tasks/my-works/board")} className="btn-outline-primary px-3.5 py-1.5 text-xs">
                Open Task Board
              </button>
              <button onClick={() => setTaskModalOpen(true)} className="btn-primary px-4 py-1.5 text-xs">
                + Add Task
              </button>
            </div>
          </div>

          {tasks.length === 0 ? (
            <div className="rounded-xl border border-dashed p-8 text-center text-xs text-gray-500">
              No tasks linked to this lead yet.
            </div>
          ) : (
            <div className="space-y-2">
              {tasks.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ececec] p-3.5 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-gray-500">{t.code}</span>
                      <span className="font-semibold text-sm">{t.title}</span>
                      <StatusBadge label={t.priority} color={t.priority === "High" || t.priority === "Critical" ? "#FFBCBC" : "#FFE5A0"} />
                    </div>
                    <div className="mt-1 text-gray-500">
                      Assignee: {t.assigneeName} · Due: {t.dueDate || "Not set"} {t.dueTime || ""}
                    </div>
                  </div>
                  <select
                    value={t.status}
                    onChange={async (e) => {
                      await api(`/coreapi/tasks/${t.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ status: e.target.value })
                      });
                      await loadAll();
                    }}
                    className="rounded-lg border px-2.5 py-1 text-xs font-semibold"
                  >
                    <option>Created</option>
                    <option>In-Progress</option>
                    <option>Done</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 8: FINANCE PLAN */}
      {activeTab === "finance" && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-4">
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Client Budget Band</div>
              <div className="mt-1 text-lg font-bold">{lead.budget || "Not Specified"}</div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Estimated Lead Value</div>
              <div className="mt-1 text-lg font-bold text-[#fc5e6a]">{formatINR(lead.leadValue)}</div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Total Quoted Value</div>
              <div className="mt-1 text-lg font-bold text-[#007aff]">{formatINR(totalQuoted)}</div>
            </div>
            <div className="card-surface p-4">
              <div className="text-xs text-gray-500">Approved / Accepted Quotes</div>
              <div className="mt-1 text-lg font-bold text-green-600">{formatINR(approvedQuoted)}</div>
            </div>
          </div>

          {Array.isArray(activeQuote?.paymentSlabs) && activeQuote.paymentSlabs.length > 0 && (
            <div className="card-surface p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold">Payment Slab Breakdown</h3>
                  <p className="text-xs text-gray-500">
                    {activeQuote.referenceNumber} · v{activeQuote.version || 1} ({activeQuote.status}) · Finalised {formatINR(activeQuote.totalAmount)}
                  </p>
                </div>
                <button
                  onClick={() => navigate(`/quotations?sourceType=Leads&sourceId=${lead.id}&quoteId=${activeQuote.id}`)}
                  className="text-xs font-semibold text-[#007aff] hover:underline"
                >
                  Open Estimate
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-[#f8f8fa] text-gray-600">
                    <tr>
                      <th className="p-2">Slab</th>
                      <th className="p-2">%</th>
                      <th className="p-2">Milestone</th>
                      <th className="p-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeQuote.paymentSlabs.map((slab: any, idx: number) => {
                      const amt = slab.amount ?? (Number(activeQuote.totalAmount || 0) * Number(slab.pct || 0)) / 100;
                      return (
                        <tr key={idx} className="border-b last:border-0">
                          <td className="p-2 font-semibold">{slab.label || `Slab ${idx + 1}`}</td>
                          <td className="p-2">{Number(slab.pct || 0)}%</td>
                          <td className="p-2 text-gray-600">{slab.description || "—"}</td>
                          <td className="p-2 text-right font-bold">{formatINR(amt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="card-surface flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="max-w-xl space-y-1">
              <h3 className="text-sm font-bold">Ready for Execution Accounting?</h3>
              <p className="text-xs text-gray-600">
                Promote this lead to an active Project to unlock milestone payment schedules, client invoices, vendor payables, and project P&amp;L tracking.
              </p>
            </div>
            {can("sales.leads.promote") && !isConverted ? (
              <button onClick={() => setPromoteOpen(true)} className="btn-primary px-5 py-2.5 text-xs">
                Promote to Project
              </button>
            ) : (
              <button onClick={() => navigate("/payments")} className="btn-outline-primary px-5 py-2.5 text-xs">
                Open Project Payments
              </button>
            )}
          </div>
        </div>
      )}

      {/* TAB 9: COMMUNICATION */}
      {activeTab === "communication" && (
        <div className="grid gap-4 md:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!commMsg.body.trim()) return;
              if (lead.email) {
                await api("/coreapi/integrations/send-email", {
                  method: "POST",
                  body: JSON.stringify({ to_email: lead.email, subject: commMsg.subject, body: commMsg.body })
                });
              }
              await api(`/crmapi/leads/${leadId}/notes`, {
                method: "POST",
                body: JSON.stringify({
                  content: `[Communication] ${commMsg.subject}: ${commMsg.body}`,
                  note: `[Communication] ${commMsg.subject}: ${commMsg.body}`,
                  create_task: false
                })
              }).catch(() => null);
              setCommMsg({ ...commMsg, body: "" });
              flash("Message sent & logged");
              await loadAll();
            }}
            className="card-surface p-5 space-y-3"
          >
            <h3 className="text-sm font-bold">Quick Client Message / Email</h3>
            <div className="text-xs text-gray-500">
              Recipient: <strong>{lead.clientName}</strong> ({lead.email || lead.phone})
            </div>
            <input
              value={commMsg.subject}
              onChange={(e) => setCommMsg({ ...commMsg, subject: e.target.value })}
              placeholder="Subject"
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
            <textarea
              rows={4}
              required
              value={commMsg.body}
              onChange={(e) => setCommMsg({ ...commMsg, body: e.target.value })}
              placeholder="Write your update or follow-up message..."
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
            <div className="flex justify-end">
              <button type="submit" className="btn-primary px-4 py-2 text-xs">
                Send &amp; Log
              </button>
            </div>
          </form>

          <div className="card-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Omnichannel Threads</h3>
              <div className="flex gap-2">
                <button onClick={() => navigate("/communication")} className="btn-outline-primary px-3 py-1.5 text-xs">
                  HzyloChat
                </button>
                <button onClick={() => navigate("/whatsapp-chat")} className="rounded-lg border border-green-500 px-3 py-1.5 text-xs font-semibold text-green-700">
                  WhatsApp
                </button>
              </div>
            </div>
            <div className="space-y-2 text-xs">
              {threads.slice(0, 4).map((th) => (
                <div
                  key={th.id}
                  onClick={() => navigate("/communication")}
                  className="flex cursor-pointer items-center justify-between rounded-lg border p-3 hover:bg-[#f8f8fa]"
                >
                  <div>
                    <div className="font-semibold">{th.title}</div>
                    <div className="text-gray-500">Stage: {th.stage}</div>
                  </div>
                  {th.unreadCount > 0 && <StatusBadge label={`${th.unreadCount} unread`} color="#fee1e3" />}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      <Modal open={welcomeOpen} title="Send Welcome Message" onClose={() => setWelcomeOpen(false)}>
        <form onSubmit={handleSendWelcome} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold">Client Email</label>
            <input
              type="email"
              value={welcomeForm.to_email}
              onChange={(e) => setWelcomeForm({ ...welcomeForm, to_email: e.target.value })}
              placeholder="client@example.com"
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="font-semibold">Subject</label>
            <input
              required
              value={welcomeForm.subject}
              onChange={(e) => setWelcomeForm({ ...welcomeForm, subject: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="font-semibold">Message</label>
            <textarea
              rows={5}
              required
              value={welcomeForm.body}
              onChange={(e) => setWelcomeForm({ ...welcomeForm, body: e.target.value })}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setWelcomeOpen(false)} className="px-4 py-2">Cancel</button>
            <button type="submit" className="btn-primary px-5 py-2">Send Welcome Message</button>
          </div>
        </form>
      </Modal>

      <Modal open={promoteOpen} title="Promote Lead to Project" onClose={() => setPromoteOpen(false)}>
        <div className="space-y-4 text-xs">
          <p className="text-sm text-gray-700">
            Promoting <strong>{lead.clientName}</strong> ({leadCode}) will mark the lead status as{" "}
            <strong>Converted</strong> and create a live execution project in <strong>Projects</strong>.
          </p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setPromoteOpen(false)} className="px-4 py-2">Cancel</button>
            <button onClick={handlePromote} disabled={saving} className="btn-primary px-5 py-2">
              {saving ? "Promoting..." : "Confirm & Promote"}
            </button>
          </div>
        </div>
      </Modal>

      <FollowUpCreateModal
        open={fupModalOpen}
        onClose={() => setFupModalOpen(false)}
        leads={allLeads.length > 0 ? allLeads : [lead]}
        users={users}
        defaultLeadId={leadId}
        onSaved={async () => {
          flash("Follow-up scheduled");
          await loadAll();
        }}
      />

      <FollowUpDetailsModal
        followUp={detailsTarget}
        users={users}
        onClose={() => setDetailsTarget(null)}
        onSaved={loadAll}
      />

      <RescheduleFollowUpModal
        followUp={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onSaved={async () => {
          flash("Follow-up rescheduled");
          await loadAll();
        }}
      />

      <MarkAsDoneModal
        followUp={doneTarget}
        onClose={() => setDoneTarget(null)}
        onSaved={async () => {
          flash("Follow-up marked as Done");
          await loadAll();
        }}
      />

      <Modal open={callModalOpen} title={`Log Call — ${lead.clientName}`} onClose={() => setCallModalOpen(false)}>
        <form onSubmit={handleCreateCallLog} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold">Direction</label>
              <select value={callForm.direction} onChange={(e) => setCallForm({ ...callForm, direction: e.target.value })} className="mt-1 w-full rounded-lg border px-2.5 py-2">
                <option>Outbound</option>
                <option>Inbound</option>
              </select>
            </div>
            <div>
              <label className="font-semibold">Status</label>
              <select value={callForm.status} onChange={(e) => setCallForm({ ...callForm, status: e.target.value })} className="mt-1 w-full rounded-lg border px-2.5 py-2">
                <option>Completed</option>
                <option>Missed</option>
                <option>No Answer</option>
              </select>
            </div>
            <div>
              <label className="font-semibold">Duration (Sec)</label>
              <input type="number" value={callForm.duration_sec} onChange={(e) => setCallForm({ ...callForm, duration_sec: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-2.5 py-2" />
            </div>
          </div>
          <div>
            <label className="font-semibold">Notes</label>
            <textarea rows={3} value={callForm.notes} onChange={(e) => setCallForm({ ...callForm, notes: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCallModalOpen(false)} className="px-4 py-2">Cancel</button>
            <button type="submit" className="btn-primary px-5 py-2">Save Call Log</button>
          </div>
        </form>
      </Modal>

      <Modal open={taskModalOpen} title={`Add Task to ${leadCode}`} onClose={() => setTaskModalOpen(false)}>
        <form onSubmit={handleCreateTask} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold">Title *</label>
            <input required value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold">Assignee</label>
              <select value={taskForm.assignee_id || lead.assignedToId || user?.id || 1} onChange={(e) => setTaskForm({ ...taskForm, assignee_id: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-2 py-2">
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold">Priority</label>
              <select value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })} className="mt-1 w-full rounded-lg border px-2 py-2">
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
                <option>Critical</option>
              </select>
            </div>
            <div>
              <label className="font-semibold">Due Date</label>
              <input type="date" value={taskForm.due_date} onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })} className="mt-1 w-full rounded-lg border px-2 py-2" />
            </div>
          </div>
          <div>
            <label className="font-semibold">Description</label>
            <textarea rows={2} value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTaskModalOpen(false)} className="px-4 py-2">Cancel</button>
            <button type="submit" className="btn-primary px-5 py-2">Create Task</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(previewInsp)} title={previewInsp?.title || "Inspiration"} onClose={() => setPreviewInsp(null)} widthClass="max-w-2xl">
        {previewInsp && (
          <div className="space-y-3 text-xs">
            <img src={previewInsp.imageUrl} alt={previewInsp.title} className="max-h-[60vh] w-full rounded-lg object-cover" />
            <div className="flex items-center justify-between">
              <span className="font-semibold">{previewInsp.style} · {previewInsp.roomType}</span>
              <button onClick={() => navigate("/inspirations/list")} className="text-[#007aff] font-semibold hover:underline">
                Open in Inspirations →
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
