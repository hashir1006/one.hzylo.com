import React, { useEffect, useRef, useState } from "react";
import { api, formatINR } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ChartCard, Drawer, Modal, PlanGate, StatusBadge } from "../components/ui";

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

export function QuotationsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<"Summary" | "My Quotations" | "All Quotations" | "Approvals">("Summary");
  const [summary, setSummary] = useState<any>(null);
  const [quotes, setQuotes] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [activeQuote, setActiveQuote] = useState<any>(null);
  const [newItem, setNewItem] = useState({ room: "Kitchen", item: "", unit: "Sq.Ft", qty: 10, rate: 2000 });

  const [form, setForm] = useState({
    name: "",
    quotation_type: "Regular",
    source_type: "Leads",
    source_id: 1,
    source_name: "",
    reference_number: `MAK1-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`
  });

  const load = async () => {
    const [s, q, l] = await Promise.all([
      api("/aicoreapi/quotation/summary/ONE_MONTH"),
      api<any[]>("/aicoreapi/quotations"),
      api<any[]>("/crmapi/allLeads", { method: "POST" })
    ]);
    setSummary(s);
    setQuotes(q);
    setLeads(l);
  };

  useEffect(() => {
    load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const matched = leads.find((x) => x.id === form.source_id);
    await api("/aicoreapi/quotations", {
      method: "POST",
      body: JSON.stringify({ ...form, source_name: matched?.clientName || "Client" })
    });
    setCreateOpen(false);
    setForm({ ...form, name: "" });
    await load();
  };

  const listToRender =
    tab === "My Quotations" && user
      ? quotes.filter((q) => q.authorId === user.id)
      : tab === "Approvals"
        ? quotes.filter((q) => q.status === "In Review" || q.reviewerId === user?.id)
        : quotes;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Quotations</h1>
        <div className="flex gap-2">
          <button onClick={load} className="rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold">Refresh Now</button>
          <button onClick={() => setCreateOpen(true)} className="btn-primary px-4 py-1.5 text-xs">+ Create Quotation</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["Summary", "My Quotations", "All Quotations", "Approvals"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${tab === t ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === "Summary" && summary ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="card-surface p-4"><div className="text-xs text-gray-500">Total Quotation Created</div><div className="text-xl font-bold">{summary.quotationPerformanceSummary.totalCreated}</div></div>
            <div className="card-surface p-4"><div className="text-xs text-gray-500">Quotes Converted</div><div className="text-xl font-bold text-green-600">{summary.quotationPerformanceSummary.quotesConverted}</div></div>
            <div className="card-surface p-4"><div className="text-xs text-gray-500">Yet to Convert</div><div className="text-xl font-bold text-[#007aff]">{summary.quotationPerformanceSummary.yetToConvert}</div></div>
            <div className="card-surface p-4"><div className="text-xs text-gray-500">Discarded Quotations</div><div className="text-xl font-bold text-gray-500">{summary.quotationPerformanceSummary.discarded}</div></div>
          </div>

          <div className="grid gap-3 sm:grid-cols-5">
            {summary.quotationPipelineSummary.map((p: any) => (
              <div key={p.stage} className="card-surface p-3.5 text-xs">
                <div className="font-semibold text-gray-600">{p.stage}</div>
                <div className="mt-1 text-lg font-bold">{p.count}</div>
                <div className="text-[11px] text-gray-400">Avg {p.avgDays} days</div>
              </div>
            ))}
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <ChartCard
              title="Quotation Value Distribution"
              type="doughnut"
              labels={summary.quotationValueDistribution.map((x: any) => x.bucket)}
              datasets={[{ data: summary.quotationValueDistribution.map((x: any) => x.count), backgroundColor: ["#007aff", "#f68524", "#fc5e6a"] }]}
            />
            <div className="card-surface p-4">
              <h4 className="mb-3 text-sm font-semibold">Revenue Risk Analysis</h4>
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-[#f8f8fa]">
                  <tr><th className="p-2">Stage</th><th className="p-2">On Track</th><th className="p-2">Need Attention</th><th className="p-2">At Risk</th></tr>
                </thead>
                <tbody>
                  {summary.revenueAnalysis.map((r: any) => (
                    <tr key={r.stage} className="border-b">
                      <td className="p-2">{r.stage}</td>
                      <td className="p-2 text-green-600 font-semibold">{r.onTrack}</td>
                      <td className="p-2 text-amber-600">{r.needAttention}</td>
                      <td className="p-2 text-red-600">{r.atRisk}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[#f8f8fa]">
              <tr>
                <th className="p-2.5">Ref No.</th>
                <th className="p-2.5">Quotation Name</th>
                <th className="p-2.5">Type</th>
                <th className="p-2.5">Source</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Total Amount</th>
                <th className="p-2.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {listToRender.map((q) => (
                <tr key={q.id} className="border-b hover:bg-[#f8f8fa]">
                  <td className="p-2.5 font-mono text-[11px]">{q.referenceNumber}</td>
                  <td className="p-2.5 font-semibold">{q.name}</td>
                  <td className="p-2.5">{q.quotationType}</td>
                  <td className="p-2.5">{q.sourceName}</td>
                  <td className="p-2.5">
                    <select
                      value={q.status}
                      onChange={async (e) => {
                        await api(`/aicoreapi/quotations/${q.id}`, { method: "PATCH", body: JSON.stringify({ status: e.target.value }) });
                        await load();
                      }}
                      className="rounded-full bg-[#BFE1F6] px-2.5 py-1 text-xs font-medium"
                    >
                      {QUOTATION_STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <td className="p-2.5 font-bold">{formatINR(q.totalAmount)}</td>
                  <td className="p-2.5">
                    <button onClick={() => setActiveQuote(q)} className="text-[#007aff] font-semibold hover:underline">
                      Open BOQ
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={createOpen} title="Create Quotation" onClose={() => setCreateOpen(false)}>
        <form onSubmit={create} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold">Quotation Name *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Enter quotation name" className="mt-1 w-full rounded-lg border px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold">Type *</label>
              <select value={form.quotation_type} onChange={(e) => setForm({ ...form, quotation_type: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2">
                <option>Regular</option>
                <option>Modular</option>
              </select>
            </div>
            <div>
              <label className="font-semibold">Reference number *</label>
              <input required value={form.reference_number} onChange={(e) => setForm({ ...form, reference_number: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2" />
            </div>
          </div>
          <div>
            <label className="font-semibold">Select Lead</label>
            <select value={form.source_id} onChange={(e) => setForm({ ...form, source_id: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2">
              {leads.map((l) => <option key={l.id} value={l.id}>{l.clientName} ({l.projectName || l.phone})</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2">Cancel</button>
            <button type="submit" className="btn-primary px-5 py-2">Create</button>
          </div>
        </form>
      </Modal>

      <Drawer open={!!activeQuote} title={activeQuote ? `BOQ Builder — ${activeQuote.name}` : ""} onClose={() => setActiveQuote(null)}>
        {activeQuote && (
          <div className="space-y-4 text-xs">
            <div className="flex justify-between rounded-lg bg-[#f8f8fa] p-3">
              <div><strong>Ref:</strong> {activeQuote.referenceNumber} · <strong>Client:</strong> {activeQuote.sourceName}</div>
              <div><strong>Subtotal:</strong> {formatINR(activeQuote.subtotal)} · <strong>GST (18%):</strong> {formatINR(activeQuote.taxAmount)} · <strong className="text-[#fc5e6a]">Total: {formatINR(activeQuote.totalAmount)}</strong></div>
            </div>
            <table className="w-full text-left">
              <thead className="border-b bg-[#f3f3f3]">
                <tr><th className="p-2">Room</th><th className="p-2">Item</th><th className="p-2">Unit</th><th className="p-2">Qty</th><th className="p-2">Rate</th><th className="p-2">Amount</th></tr>
              </thead>
              <tbody>
                {activeQuote.items.map((it: any, i: number) => (
                  <tr key={i} className="border-b">
                    <td className="p-2">{it.room}</td>
                    <td className="p-2">{it.item}</td>
                    <td className="p-2">{it.unit}</td>
                    <td className="p-2">{it.qty}</td>
                    <td className="p-2">{formatINR(it.rate)}</td>
                    <td className="p-2 font-semibold">{formatINR(it.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="grid grid-cols-5 gap-2 border-t pt-3">
              <input value={newItem.room} onChange={(e) => setNewItem({ ...newItem, room: e.target.value })} placeholder="Room" className="rounded border px-2 py-1.5" />
              <input value={newItem.item} onChange={(e) => setNewItem({ ...newItem, item: e.target.value })} placeholder="BOQ Item Description" className="col-span-2 rounded border px-2 py-1.5" />
              <input type="number" value={newItem.qty} onChange={(e) => setNewItem({ ...newItem, qty: Number(e.target.value) })} placeholder="Qty" className="rounded border px-2 py-1.5" />
              <div className="flex gap-1">
                <input type="number" value={newItem.rate} onChange={(e) => setNewItem({ ...newItem, rate: Number(e.target.value) })} placeholder="Rate" className="w-full rounded border px-2 py-1.5" />
                <button
                  onClick={async () => {
                    if (!newItem.item.trim()) return;
                    const updatedItems = [...activeQuote.items, { ...newItem, amount: newItem.qty * newItem.rate }];
                    const updated = await api(`/aicoreapi/quotations/${activeQuote.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({ items: updatedItems })
                    });
                    setActiveQuote(updated);
                    setNewItem({ ...newItem, item: "" });
                    await load();
                  }}
                  className="btn-primary px-3"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        )}
      </Drawer>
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
