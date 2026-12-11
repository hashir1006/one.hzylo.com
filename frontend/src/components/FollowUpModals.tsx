import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { Modal, StatusBadge } from "./ui";

export const REMINDER_OPTIONS = [
  { label: "10 mins before", value: 10 },
  { label: "15 mins before", value: 15 },
  { label: "30 mins before", value: 30 },
  { label: "1 hour before", value: 60 },
  { label: "None", value: 0 }
] as const;

export const RESCHEDULE_REASONS = [
  "No Show",
  "Call Not Picked",
  "Client Request",
  "Salesperson Request",
  "Technical Issue",
  "Emergency",
  "Other"
] as const;

export function localIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function emitFollowUpsChanged() {
  window.dispatchEvent(new Event("hzylo:followups-changed"));
}

export function formatReminderLabel(mins?: number | null): string {
  if (mins === 0) return "None";
  const found = REMINDER_OPTIONS.find((r) => r.value === mins);
  if (found) return found.label;
  return mins ? `${mins} mins before` : "10 mins before";
}

function statusBadgeColor(status?: string): string {
  switch (status) {
    case "Done":
      return "#D4EDBC";
    case "Missed":
    case "Cancelled":
      return "#FFCFC9";
    case "Rescheduled":
      return "#FFE5A0";
    default:
      return "#BFE1F6";
  }
}

export function FollowUpCreateModal({
  open,
  onClose,
  leads,
  users,
  defaultLeadId,
  defaultType = "Callback",
  onSaved
}: {
  open: boolean;
  onClose: () => void;
  leads: any[];
  users?: any[];
  defaultLeadId?: number;
  defaultType?: "Callback" | "Meeting";
  onSaved: () => Promise<void> | void;
}) {
  const [form, setForm] = useState({
    followup_type: defaultType as "Callback" | "Meeting",
    lead_id: defaultLeadId || leads[0]?.id || 0,
    assignee_id: 0,
    title: "",
    meet_link: "",
    duration_minutes: 30,
    scheduled_date: localIsoDate(),
    scheduled_time: "11:30",
    priority: "Medium",
    reminder_minutes: defaultType === "Meeting" ? 60 : 10,
    notes: ""
  });
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const t = defaultType || "Callback";
    setForm({
      followup_type: t,
      lead_id: defaultLeadId || leads[0]?.id || 0,
      assignee_id: 0,
      title: "",
      meet_link: "",
      duration_minutes: 30,
      scheduled_date: localIsoDate(),
      scheduled_time: "11:30",
      priority: "Medium",
      reminder_minutes: t === "Meeting" ? 60 : 10,
      notes: ""
    });
    setAttachmentFile(null);
    setError("");
  }, [open, defaultLeadId, defaultType, leads]);

  const setType = (t: "Callback" | "Meeting") => {
    setForm((prev) => ({
      ...prev,
      followup_type: t,
      reminder_minutes: t === "Meeting" ? 60 : 10
    }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    setError("");
    try {
      const created = await api<{ id: number }>("/coreapi/follow-ups", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          lead_id: form.lead_id || undefined,
          assignee_id: form.assignee_id || undefined
        })
      });
      if (attachmentFile && created?.id) {
        const fd = new FormData();
        fd.append("file", attachmentFile);
        await api(`/coreapi/follow-ups/${created.id}/attachments`, {
          method: "POST",
          body: fd
        });
      }
      emitFollowUpsChanged();
      onClose();
      await onSaved();
    } catch (err: any) {
      setError(err.message || "Failed to create follow-up");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="Schedule Follow-Up" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-xs">
        {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</div>}

        {/* Segmented Toggle: Callback vs Meeting */}
        <div className="grid grid-cols-2 rounded-xl bg-[#f3f3f3] p-1 font-semibold">
          {(["Callback", "Meeting"] as const).map((t) => {
            const active = form.followup_type === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                  active ? "bg-white text-[#fc5e6a] shadow-sm" : "text-gray-600 hover:text-[#1d1b20]"
                }`}
              >
                <span className="material-icons-outlined !text-sm">
                  {t === "Meeting" ? "videocam" : "phone_in_talk"}
                </span>
                {t}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="font-semibold text-gray-600">LEAD *</label>
            <select
              required
              value={form.lead_id}
              onChange={(e) => setForm({ ...form, lead_id: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
            >
              {leads.length === 0 && <option value={0}>No leads available</option>}
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  LD-{String(l.id).padStart(4, "0")} · {l.clientName} ({l.projectName || l.phone})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-semibold text-gray-600">ASSIGNED TO</label>
            <select
              value={form.assignee_id}
              onChange={(e) => setForm({ ...form, assignee_id: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
            >
              <option value={0}>Myself (Current User)</option>
              {(users || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="font-semibold text-gray-600">TITLE *</label>
          <input
            required
            maxLength={200}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder={
              form.followup_type === "Meeting"
                ? "e.g. Concept presentation & BOQ walkthrough"
                : "e.g. Follow up on quotation feedback"
            }
            className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
          />
        </div>

        {form.followup_type === "Meeting" && (
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#f3f3f3] p-3">
            <div>
              <label className="font-semibold text-gray-600">MEET LINK</label>
              <input
                value={form.meet_link}
                onChange={(e) => setForm({ ...form, meet_link: e.target.value })}
                placeholder="https://meet.google.com/..."
                className="mt-1 w-full rounded-lg border border-[#ececec] bg-white px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold text-gray-600">DURATION (Minutes)</label>
              <input
                type="number"
                min={5}
                value={form.duration_minutes}
                onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-[#ececec] bg-white px-2.5 py-1.5"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="font-semibold text-gray-600">DATE</label>
            <input
              type="date"
              required
              value={form.scheduled_date}
              onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#ececec] px-2 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-gray-600">TIME</label>
            <input
              type="time"
              required
              value={form.scheduled_time}
              onChange={(e) => setForm({ ...form, scheduled_time: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#ececec] px-2 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-gray-600">PRIORITY</label>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#ececec] px-2 py-2"
            >
              {["Low", "Medium", "High"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-semibold text-gray-600">REMINDER</label>
            <select
              value={form.reminder_minutes}
              onChange={(e) => setForm({ ...form, reminder_minutes: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[#ececec] px-2 py-2"
            >
              {REMINDER_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="font-semibold text-gray-600">NOTES</label>
          <textarea
            rows={2}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Agenda, context, or talking points..."
            className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2"
          />
        </div>

        <div>
          <label className="font-semibold text-gray-600">ATTACHMENTS (Optional)</label>
          <div className="mt-1 flex items-center gap-2 rounded-lg border border-dashed border-[#d8d8d8] px-3 py-2">
            <input
              type="file"
              onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
              className="w-full text-xs"
            />
            {attachmentFile && (
              <button
                type="button"
                onClick={() => setAttachmentFile(null)}
                className="text-red-500 hover:underline shrink-0"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 hover:bg-gray-100">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary px-5 py-2 disabled:opacity-50">
            {busy ? "Saving..." : `Create ${form.followup_type}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function RescheduleFollowUpModal({
  followUp,
  onClose,
  onSaved
}: {
  followUp: any | null;
  onClose: () => void;
  onSaved: (updated?: any) => Promise<void> | void;
}) {
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (followUp) {
      setScheduledDate(followUp.scheduledDate || localIsoDate());
      setScheduledTime(followUp.scheduledTime || "11:00");
      setReason("");
      setNote("");
      setError("");
    }
  }, [followUp]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUp) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api(`/coreapi/follow-ups/${followUp.id}/reschedule`, {
        method: "POST",
        body: JSON.stringify({
          scheduled_date: scheduledDate,
          scheduled_time: scheduledTime,
          reason,
          note
        })
      });
      emitFollowUpsChanged();
      onClose();
      await onSaved(updated);
    } catch (err: any) {
      setError(err.message || "Failed to reschedule follow-up");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={Boolean(followUp)} title="Reschedule Follow-Up" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-xs">
        {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</div>}
        {followUp && (
          <div className="rounded-lg bg-[#f8f8fa] px-3 py-2 text-gray-600">
            <span className="font-semibold text-[#1d1b20]">{followUp.title}</span>
            <span className="ml-2 text-[11px]">
              Current: {followUp.scheduledDate} {followUp.scheduledTime}
            </span>
          </div>
        )}

        <div>
          <label className="font-semibold text-gray-600">New Date &amp; Time *</label>
          <div className="mt-1 grid grid-cols-2 gap-3">
            <input
              type="date"
              required
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
            />
            <input
              type="time"
              required
              value={scheduledTime}
              onChange={(e) => setScheduledTime(e.target.value)}
              className="w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="font-semibold text-gray-600">Reason *</label>
          <select
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
          >
            <option value="">Select reason...</option>
            {RESCHEDULE_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="font-semibold text-gray-600">Reschedule Note</label>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional context for rescheduling..."
            className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 hover:bg-gray-100">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary px-5 py-2 disabled:opacity-50">
            {busy ? "Saving..." : "Confirm Reschedule"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function MarkAsDoneModal({
  followUp,
  onClose,
  onSaved
}: {
  followUp: any | null;
  onClose: () => void;
  onSaved: (updated?: any) => Promise<void> | void;
}) {
  const [summaryNote, setSummaryNote] = useState("");
  const [addToLeadRemark, setAddToLeadRemark] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (followUp) {
      setSummaryNote("");
      setAddToLeadRemark(true);
      setError("");
    }
  }, [followUp]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUp || !summaryNote.trim()) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api(`/coreapi/follow-ups/${followUp.id}/complete`, {
        method: "POST",
        body: JSON.stringify({
          summary_note: summaryNote.trim(),
          add_to_lead_remark: addToLeadRemark
        })
      });
      emitFollowUpsChanged();
      onClose();
      await onSaved(updated);
    } catch (err: any) {
      setError(err.message || "Failed to mark follow-up as done");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={Boolean(followUp)} title="Mark Follow-Up as Done" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-xs">
        {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</div>}
        {followUp && (
          <div className="rounded-lg bg-[#f8f8fa] px-3 py-2 text-gray-600">
            <span className="font-semibold text-[#1d1b20]">{followUp.title}</span>
            {followUp.leadName && <span className="ml-2">· {followUp.leadName}</span>}
          </div>
        )}

        <div>
          <label className="font-semibold text-gray-600">Summary Notes *</label>
          <textarea
            required
            rows={4}
            value={summaryNote}
            onChange={(e) => setSummaryNote(e.target.value)}
            placeholder="Summarize outcome, client feedback, and next steps..."
            className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1d1b20]">
          <input
            type="checkbox"
            checked={addToLeadRemark}
            onChange={(e) => setAddToLeadRemark(e.target.checked)}
          />
          Add to lead latest remark
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 hover:bg-gray-100">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary px-5 py-2 disabled:opacity-50">
            {busy ? "Saving..." : "Mark as Done"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function FollowUpDetailsModal({
  followUp,
  users,
  onClose,
  onSaved
}: {
  followUp: any | null;
  users?: any[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const navigate = useNavigate();
  const [detail, setDetail] = useState<any | null>(followUp);
  const [leadData, setLeadData] = useState<any | null>(null);
  const [rightTab, setRightTab] = useState<"comments" | "calls" | "leadHistory" | "reschedules">("comments");

  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  const [callForm, setCallForm] = useState({
    direction: "Outbound",
    status: "Completed",
    duration_sec: 120,
    notes: ""
  });
  const [callBusy, setCallBusy] = useState(false);
  const [callNotice, setCallNotice] = useState("");
  const [error, setError] = useState("");

  const [rescheduleTarget, setRescheduleTarget] = useState<any | null>(null);
  const [doneTarget, setDoneTarget] = useState<any | null>(null);

  const loadLeadContext = async (lid?: number | null) => {
    if (!lid) {
      setLeadData(null);
      return;
    }
    const res = await api<any>(`/crmapi/leads/${lid}`).catch(() => null);
    setLeadData(res);
  };

  useEffect(() => {
    if (!followUp) {
      setDetail(null);
      setLeadData(null);
      return;
    }
    setDetail(followUp);
    setRightTab("comments");
    setCommentText("");
    setCallNotice("");
    setError("");
    loadLeadContext(followUp.leadId);

    if (followUp.comments === undefined || followUp.rescheduleHistory === undefined) {
      api<any[]>(`/coreapi/follow-ups${followUp.leadId ? `?lead_id=${followUp.leadId}` : ""}`)
        .then((list) => {
          const found = list.find((x) => x.id === followUp.id);
          if (found) setDetail(found);
        })
        .catch(() => {});
    }
  }, [followUp]);

  if (!detail) return null;

  const isMeeting = detail.type === "Meeting";
  const leadCode = detail.leadId ? `LD-${String(detail.leadId).padStart(4, "0")}` : "";
  const leadName = detail.leadName || leadData?.lead?.clientName || "";
  const leadPhone = detail.leadPhone || leadData?.lead?.phone || "";
  const rescheduleHistory: any[] = Array.isArray(detail.rescheduleHistory) ? detail.rescheduleHistory : [];
  const rescheduleCount = Number(detail.rescheduleCount ?? rescheduleHistory.length ?? 0);
  const comments: any[] = Array.isArray(detail.comments) ? detail.comments : [];
  const attachments: any[] = Array.isArray(detail.attachments) ? detail.attachments : [];
  const leadActivities: any[] = Array.isArray(leadData?.activities) ? leadData.activities : [];

  const patchField = async (patch: Record<string, any>) => {
    setError("");
    try {
      await api(`/coreapi/follow-ups/${detail.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch)
      });
      const updatedUser = patch.assignee_id
        ? users?.find((u) => u.id === patch.assignee_id)?.name || detail.assigneeName
        : detail.assigneeName;
      setDetail((prev: any) => ({
        ...prev,
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
        ...(patch.assignee_id !== undefined ? { assigneeId: patch.assignee_id, assigneeName: updatedUser } : {}),
        ...(patch.reminder_minutes !== undefined ? { reminderMinutes: patch.reminder_minutes } : {})
      }));
      emitFollowUpsChanged();
      await loadLeadContext(detail.leadId);
      await onSaved();
    } catch (err: any) {
      setError(err.message || "Update failed");
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setCommentBusy(true);
    setError("");
    try {
      const updated = await api(`/coreapi/follow-ups/${detail.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ text: commentText.trim() })
      });
      setDetail(updated);
      setCommentText("");
      emitFollowUpsChanged();
      await onSaved();
    } catch (err: any) {
      setError(err.message || "Failed to post comment");
    } finally {
      setCommentBusy(false);
    }
  };

  const uploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const updated = await api(`/coreapi/follow-ups/${detail.id}/attachments`, {
        method: "POST",
        body: fd
      });
      setDetail(updated);
      emitFollowUpsChanged();
      await onSaved();
    } catch (err: any) {
      setError(err.message || "Attachment upload failed");
    } finally {
      setUploadBusy(false);
      e.target.value = "";
    }
  };

  const submitCallLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setCallBusy(true);
    setError("");
    setCallNotice("");
    try {
      await api("/crmapi/call-logs", {
        method: "POST",
        body: JSON.stringify({
          lead_id: detail.leadId || null,
          contact_name: leadName || "Client",
          phone: leadPhone || "",
          ...callForm
        })
      });
      setCallForm((f) => ({ ...f, notes: "" }));
      setCallNotice("Call logged");
      await loadLeadContext(detail.leadId);
      await onSaved();
    } catch (err: any) {
      setError(err.message || "Failed to log call");
    } finally {
      setCallBusy(false);
    }
  };

  const commentTimeline = [
    ...comments.map((c: any) => ({
      key: `c-${c.id || c.createdAt}`,
      kind: "comment",
      userName: c.userName || "User",
      text: c.text || c.comment || "",
      createdAt: c.createdAt || ""
    })),
    ...rescheduleHistory.map((r: any) => ({
      key: `r-${r.id || r.createdAt}`,
      kind: "reschedule",
      userName: r.userName || "User",
      text: `Rescheduled ${r.fromDate} ${r.fromTime} → ${r.toDate} ${r.toTime} (${r.reason})${r.note ? ` · ${r.note}` : ""}`,
      createdAt: r.createdAt || ""
    }))
  ].sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));

  const rightTabs: { key: typeof rightTab; icon: string; label: string }[] = [
    { key: "comments", icon: "chat_bubble_outline", label: "Comments" },
    { key: "calls", icon: "call", label: "Log Call" },
    { key: "leadHistory", icon: "history", label: "Lead History" },
    { key: "reschedules", icon: "event_repeat", label: "Reschedule History" }
  ];

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
        <div
          className="flex w-full max-w-5xl max-h-[90vh] flex-col overflow-hidden rounded-xl border border-[#ececec] bg-white shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ececec] px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-[#1d1b20]">Follow-up Details</h3>
              <StatusBadge
                label={detail.type || "Callback"}
                color={isMeeting ? "#E6CFF2" : "#E0F2FE"}
              />
              <StatusBadge label={detail.status || "Pending"} color={statusBadgeColor(detail.status)} />
              {detail.leadId && (
                <span className="rounded-full bg-[#f3f3f3] px-2.5 py-0.5 text-xs font-semibold text-[#1d1b20]">
                  {leadCode}
                  {leadName ? ` · ${leadName}` : ""}
                </span>
              )}
              {rescheduleCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  Rescheduled {rescheduleCount}x
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {detail.leadId && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/leadConfig/${detail.leadId}?tab=details&subtab=followups`);
                  }}
                  className="rounded-lg border border-[#ececec] px-3 py-1.5 text-xs font-semibold text-[#007aff] hover:bg-blue-50"
                >
                  Open Lead
                </button>
              )}
              <button onClick={onClose} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100">
                <span className="material-icons">close</span>
              </button>
            </div>
          </div>

          {error && <div className="mx-5 mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

          {/* Two-column split body */}
          <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-12">
            {/* Left Column */}
            <div className="space-y-4 border-b border-[#ececec] p-5 text-xs md:col-span-6 md:border-b-0 md:border-r">
              <div>
                <div className="text-[11px] font-semibold uppercase text-gray-400">Title</div>
                <div className="mt-1 text-base font-bold text-[#1d1b20]">{detail.title}</div>
                <div className="mt-1.5 flex flex-wrap items-center gap-3">
                  {isMeeting && detail.meetLink && (
                    <a
                      href={detail.meetLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#007aff] hover:underline"
                    >
                      <span className="material-icons-outlined !text-sm">videocam</span>
                      Join Meet ({detail.durationMinutes || 30}m)
                    </a>
                  )}
                  <a
                    href={`/coreapi/follow-ups/${detail.id}/ics`}
                    className="inline-flex items-center gap-1 font-semibold text-gray-600 hover:text-[#007aff]"
                  >
                    <span className="material-icons-outlined !text-sm">event</span>
                    Download .ics
                  </a>
                </div>
              </div>

              {/* Phone + Call Now */}
              <div className="flex items-center justify-between rounded-xl border border-[#ececec] bg-[#f8f8fa] px-3.5 py-2.5">
                <div>
                  <div className="text-[11px] font-semibold uppercase text-gray-400">Phone</div>
                  <div className="mt-0.5 font-semibold text-sm text-[#1d1b20]">{leadPhone || "—"}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setRightTab("calls")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#fc5e6a] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  <span className="material-icons !text-sm">call</span>
                  Call Now
                </button>
              </div>

              {/* Clickable DATE & TIME -> Reschedule */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(detail)}
                  className="group rounded-xl border border-[#ececec] p-3 text-left hover:border-[#fc5e6a] hover:bg-[#fee1e3]/20"
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-gray-400">
                    <span>DATE</span>
                    <span className="material-icons-outlined !text-sm text-gray-400 group-hover:text-[#fc5e6a]">edit_calendar</span>
                  </div>
                  <div className="mt-1 font-bold text-sm text-[#1d1b20]">{detail.scheduledDate || "—"}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(detail)}
                  className="group rounded-xl border border-[#ececec] p-3 text-left hover:border-[#fc5e6a] hover:bg-[#fee1e3]/20"
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-gray-400">
                    <span>TIME</span>
                    <span className="material-icons-outlined !text-sm text-gray-400 group-hover:text-[#fc5e6a]">schedule</span>
                  </div>
                  <div className="mt-1 font-bold text-sm text-[#1d1b20]">{detail.scheduledTime || "—"}</div>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold uppercase text-gray-400">PRIORITY</label>
                  <select
                    value={detail.priority || "Medium"}
                    onChange={(e) => patchField({ priority: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#ececec] px-2.5 py-2 text-xs font-semibold"
                  >
                    {["Low", "Medium", "High"].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase text-gray-400">STATUS</label>
                  <select
                    value={detail.status || "Pending"}
                    onChange={(e) => {
                      const nextStatus = e.target.value;
                      if (nextStatus === "Done") {
                        setDoneTarget(detail);
                      } else {
                        patchField({ status: nextStatus });
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-[#ececec] px-2.5 py-2 text-xs font-semibold"
                  >
                    {["Pending", "Done", "Missed", "Rescheduled", "Cancelled"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold uppercase text-gray-400">ASSIGNED TO</label>
                  {users && users.length > 0 ? (
                    <select
                      value={detail.assigneeId || 0}
                      onChange={(e) => patchField({ assignee_id: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-[#ececec] px-2.5 py-2 text-xs font-semibold"
                    >
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="mt-1 rounded-lg border border-[#ececec] px-2.5 py-2 font-semibold">
                      {detail.assigneeName || "Unassigned"}
                    </div>
                  )}
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase text-gray-400">REMINDER</label>
                  <select
                    value={detail.reminderMinutes ?? (isMeeting ? 60 : 10)}
                    onChange={(e) => patchField({ reminder_minutes: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-[#ececec] px-2.5 py-2 text-xs font-semibold"
                  >
                    {REMINDER_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase text-gray-400">NOTES</div>
                <div className="mt-1 rounded-lg bg-[#f8f8fa] p-3 text-gray-700 whitespace-pre-wrap">
                  {detail.notes || "No notes added."}
                </div>
                {detail.completionNote && (
                  <div className="mt-2 rounded-lg border border-green-200 bg-green-50 p-2.5 text-green-800">
                    <span className="font-semibold">Completion Note:</span> {detail.completionNote}
                  </div>
                )}
              </div>

              {/* ATTACHMENTS */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase text-gray-400">
                    ATTACHMENTS ({attachments.length})
                  </span>
                  <label className="cursor-pointer rounded-lg border border-[#ececec] px-2.5 py-1 text-[11px] font-semibold text-[#007aff] hover:bg-blue-50">
                    {uploadBusy ? "Uploading..." : "+ Upload File"}
                    <input type="file" disabled={uploadBusy} onChange={uploadAttachment} className="hidden" />
                  </label>
                </div>
                {attachments.length === 0 ? (
                  <div className="text-[11px] text-gray-400">No attachments uploaded yet.</div>
                ) : (
                  <div className="space-y-1">
                    {attachments.map((a: any, i: number) => {
                      const label = typeof a === "string" ? a : a.name || a.filename || `Attachment ${i + 1}`;
                      const url = typeof a === "string" ? a : a.url;
                      return (
                        <div key={i} className="flex items-center justify-between rounded-lg border border-[#ececec] px-2.5 py-1.5">
                          <span className="truncate font-medium text-[#1d1b20]">{label}</span>
                          {url && (
                            <a href={url} target="_blank" rel="noreferrer" className="text-[#007aff] font-semibold hover:underline ml-2 shrink-0">
                              Open
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column with 4 vertical icon tabs */}
            <div className="flex min-h-[380px] md:col-span-6">
              <div className="flex flex-1 flex-col justify-between p-5 text-xs">
                {rightTab === "comments" && (
                  <div className="flex h-full flex-col justify-between gap-3">
                    <div className="space-y-2.5 overflow-y-auto max-h-[360px] pr-1">
                      <div className="text-[11px] font-semibold uppercase text-gray-400">
                        Comments &amp; Activity Timeline
                      </div>
                      <div className="rounded-lg bg-[#f8f8fa] px-3 py-2 text-[11px] text-gray-600">
                        Created {detail.type || "Callback"} scheduled for {detail.scheduledDate} {detail.scheduledTime}
                      </div>
                      {commentTimeline.length === 0 ? (
                        <div className="py-6 text-center text-gray-400">No comments yet.</div>
                      ) : (
                        commentTimeline.map((item) => (
                          <div
                            key={item.key}
                            className={`rounded-xl border p-2.5 ${
                              item.kind === "reschedule"
                                ? "border-amber-200 bg-amber-50/50"
                                : "border-[#ececec] bg-white"
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] text-gray-500">
                              <span className="font-semibold text-[#1d1b20]">{item.userName}</span>
                              <span>{(item.createdAt || "").slice(0, 16).replace("T", " ")}</span>
                            </div>
                            <div className="mt-1 text-gray-700">{item.text}</div>
                          </div>
                        ))
                      )}
                    </div>
                    <form onSubmit={submitComment} className="flex gap-2 border-t border-[#ececec] pt-3">
                      <input
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Write a comment..."
                        className="flex-1 rounded-lg border border-[#ececec] px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={commentBusy || !commentText.trim()}
                        className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
                      >
                        {commentBusy ? "..." : "Post"}
                      </button>
                    </form>
                  </div>
                )}

                {rightTab === "calls" && (
                  <form onSubmit={submitCallLog} className="space-y-3">
                    <div className="text-[11px] font-semibold uppercase text-gray-400">Log Call</div>
                    {callNotice && (
                      <div className="rounded-lg bg-green-50 px-3 py-2 text-green-700 font-semibold">{callNotice}</div>
                    )}
                    <div className="rounded-lg bg-[#f8f8fa] px-3 py-2 text-gray-600">
                      {leadName || "Lead"} · <span className="font-semibold text-[#1d1b20]">{leadPhone || "No phone"}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="font-semibold text-gray-600">Direction</label>
                        <select
                          value={callForm.direction}
                          onChange={(e) => setCallForm({ ...callForm, direction: e.target.value })}
                          className="mt-1 w-full rounded-lg border border-[#ececec] px-2 py-2"
                        >
                          <option>Outbound</option>
                          <option>Inbound</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-gray-600">Status</label>
                        <select
                          value={callForm.status}
                          onChange={(e) => setCallForm({ ...callForm, status: e.target.value })}
                          className="mt-1 w-full rounded-lg border border-[#ececec] px-2 py-2"
                        >
                          <option>Completed</option>
                          <option>Missed</option>
                          <option>No Answer</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-gray-600">Duration (s)</label>
                        <input
                          type="number"
                          min={0}
                          value={callForm.duration_sec}
                          onChange={(e) => setCallForm({ ...callForm, duration_sec: Number(e.target.value) })}
                          className="mt-1 w-full rounded-lg border border-[#ececec] px-2 py-2"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-semibold text-gray-600">Call Notes</label>
                      <textarea
                        rows={4}
                        value={callForm.notes}
                        onChange={(e) => setCallForm({ ...callForm, notes: e.target.value })}
                        placeholder="Outcome of call..."
                        className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button type="submit" disabled={callBusy} className="btn-primary px-4 py-2 text-xs">
                        {callBusy ? "Saving..." : "Save Call Log"}
                      </button>
                    </div>
                  </form>
                )}

                {rightTab === "leadHistory" && (
                  <div className="space-y-2.5 overflow-y-auto max-h-[420px] pr-1">
                    <div className="text-[11px] font-semibold uppercase text-gray-400">
                      Lead History ({leadActivities.length})
                    </div>
                    {!detail.leadId ? (
                      <div className="py-8 text-center text-gray-400">No lead linked to this follow-up.</div>
                    ) : leadActivities.length === 0 ? (
                      <div className="py-8 text-center text-gray-400">No lead activities recorded yet.</div>
                    ) : (
                      leadActivities.map((a: any) => (
                        <div key={a.id} className="rounded-xl border border-[#ececec] p-2.5">
                          <div className="flex items-center justify-between text-[11px] text-gray-500">
                            <span className="font-semibold uppercase text-[#fc5e6a]">{a.activityType}</span>
                            <span>{(a.createdAt || "").slice(0, 16).replace("T", " ")}</span>
                          </div>
                          <div className="mt-1 text-[#1d1b20]">{a.content}</div>
                          <div className="mt-0.5 text-[11px] text-gray-400">By {a.userName || "System"}</div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {rightTab === "reschedules" && (
                  <div className="space-y-2.5 overflow-y-auto max-h-[420px] pr-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase text-gray-400">
                        Reschedule History · Rescheduled {rescheduleCount}x
                      </span>
                      <button
                        type="button"
                        onClick={() => setRescheduleTarget(detail)}
                        className="text-xs font-semibold text-[#007aff] hover:underline"
                      >
                        + Reschedule
                      </button>
                    </div>
                    {rescheduleHistory.length === 0 ? (
                      <div className="py-8 text-center text-gray-400">Never rescheduled.</div>
                    ) : (
                      rescheduleHistory.map((r: any, idx: number) => (
                        <div key={r.id || idx} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-1">
                          <div className="flex items-center justify-between font-semibold text-[#1d1b20]">
                            <span>{r.reason || "Rescheduled"}</span>
                            <span className="text-[11px] font-normal text-gray-500">
                              {(r.createdAt || "").slice(0, 16).replace("T", " ")}
                            </span>
                          </div>
                          <div className="text-gray-700">
                            {r.fromDate} {r.fromTime} <span className="mx-1">→</span>{" "}
                            <strong>
                              {r.toDate} {r.toTime}
                            </strong>
                          </div>
                          {r.note && <div className="text-gray-600">{r.note}</div>}
                          <div className="text-[11px] text-gray-400">By {r.userName || "User"}</div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* 4 vertical icon tabs rail */}
              <div className="flex w-14 shrink-0 flex-col items-center gap-2 border-l border-[#ececec] bg-[#f8f8fa] py-4">
                {rightTabs.map((t) => {
                  const active = rightTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      title={t.label}
                      onClick={() => setRightTab(t.key)}
                      className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                        active
                          ? "bg-[#fc5e6a] text-white shadow-sm"
                          : "text-gray-500 hover:bg-white hover:text-[#1d1b20]"
                      }`}
                    >
                      <span className="material-icons-outlined !text-lg">{t.icon}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      <RescheduleFollowUpModal
        followUp={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onSaved={async (updated) => {
          if (updated) setDetail(updated);
          await loadLeadContext(detail.leadId);
          await onSaved();
        }}
      />

      <MarkAsDoneModal
        followUp={doneTarget}
        onClose={() => setDoneTarget(null)}
        onSaved={async (updated) => {
          if (updated) setDetail(updated);
          await loadLeadContext(detail.leadId);
          await onSaved();
        }}
      />
    </>
  );
}
