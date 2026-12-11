import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatINR } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Modal, PlanGate, StatusBadge } from "../components/ui";

export function PettyFinancePage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<any[]>([]);
  const [txs, setTxs] = useState<any[]>([]);
  const [tab, setTab] = useState<"Dashboard" | "My Expense" | "My Fund" | "All Expenses" | "All Funds">("Dashboard");
  const [selectedUid, setSelectedUid] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    tx_type: "Expense",
    amount: 500,
    category: "Site Misc",
    project_name: "Kothrud Penthouse",
    tx_date: new Date().toISOString().slice(0, 10),
    payment_mode: "UPI",
    remark: ""
  });

  const load = async () => {
    const [s, t] = await Promise.all([
      api<any[]>("/coreapi/pettyUserSummary"),
      api<any[]>("/coreapi/pettyExpense/account")
    ]);
    setSummary(s);
    setTxs(t);
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = txs.filter((t) => {
    if (tab === "My Expense") return t.userId === user?.id && t.txType === "Expense";
    if (tab === "My Fund") return t.userId === user?.id && t.txType === "Fund";
    if (tab === "All Expenses") return t.txType === "Expense";
    if (tab === "All Funds") return t.txType === "Fund";
    if (selectedUid) return t.userId === selectedUid;
    return true;
  });

  const activeUser = summary.find((s) => s.userId === (selectedUid || user?.id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Petty Finance</h1>
        <button onClick={() => setOpen(true)} className="btn-primary px-4 py-2 text-xs">+ Add Expense / Fund</button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["Dashboard", "My Expense", "My Fund", "All Expenses", "All Funds"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${tab === t ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-12">
        <div className="card-surface p-3 md:col-span-3 space-y-1.5">
          <div className="text-xs font-bold text-gray-500 px-2">Team Balances</div>
          {summary.map((u) => (
            <button
              key={u.userId}
              onClick={() => setSelectedUid(u.userId === selectedUid ? null : u.userId)}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs ${selectedUid === u.userId ? "bg-[#fee1e3] font-semibold" : "hover:bg-[#f8f8fa]"}`}
            >
              <span className="truncate">{u.userName}</span>
              <span className="font-bold">{formatINR(u.balance)}</span>
            </button>
          ))}
        </div>

        <div className="space-y-4 md:col-span-9">
          <div className="grid grid-cols-3 gap-3">
            <div className="card-surface p-4"><div className="text-xs text-gray-500">Balance</div><div className="text-xl font-bold">{formatINR(activeUser?.balance)}</div></div>
            <div className="card-surface p-4"><div className="text-xs text-gray-500">Total Funds</div><div className="text-xl font-bold text-green-600">{formatINR(activeUser?.totalFunds)}</div></div>
            <div className="card-surface p-4"><div className="text-xs text-gray-500">Total Expenses</div><div className="text-xl font-bold text-[#fc5e6a]">{formatINR(activeUser?.totalExpenses)}</div></div>
          </div>

          <div className="card-surface overflow-x-auto p-4">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[#f8f8fa]">
                <tr><th className="p-2">User</th><th className="p-2">Type</th><th className="p-2">Project</th><th className="p-2">Date</th><th className="p-2">Category</th><th className="p-2">Amount</th><th className="p-2">Status</th></tr>
              </thead>
              <tbody>
                {filtered.map((tx) => (
                  <tr key={tx.id} className="border-b">
                    <td className="p-2">{tx.userName}</td>
                    <td className="p-2 font-semibold">{tx.txType}</td>
                    <td className="p-2">{tx.projectName || "—"}</td>
                    <td className="p-2">{tx.transactionDate}</td>
                    <td className="p-2">{tx.category}</td>
                    <td className="p-2 font-bold">{formatINR(tx.amount)}</td>
                    <td className="p-2"><StatusBadge label={tx.approvalStatus} color={tx.approvalStatus === "Approved" ? "#D4EDBC" : "#FFE5A0"} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Modal open={open} title="Record Petty Transaction" onClose={() => setOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api("/coreapi/petty-transactions", { method: "POST", body: JSON.stringify(form) });
            setOpen(false);
            await load();
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-2">
            <select value={form.tx_type} onChange={(e) => setForm({ ...form, tx_type: e.target.value })} className="rounded border px-3 py-2">
              <option>Expense</option>
              <option>Fund</option>
            </select>
            <input type="number" required value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} placeholder="Amount" className="rounded border px-3 py-2" />
          </div>
          <input value={form.project_name} onChange={(e) => setForm({ ...form, project_name: e.target.value })} placeholder="Project Name" className="w-full rounded border px-3 py-2" />
          <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Category" className="w-full rounded border px-3 py-2" />
          <textarea value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} placeholder="Remark" className="w-full rounded border px-3 py-2" />
          <button type="submit" className="btn-primary w-full py-2">Submit</button>
        </form>
      </Modal>
    </div>
  );
}

export function FinanceApprovalsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const load = () => api<any[]>("/coreapi/pendingExpenseApprovals").then(setRows);
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Finance Approvals</h1>
      <div className="card-surface overflow-x-auto p-4">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-[#f8f8fa]">
            <tr><th className="p-2">User</th><th className="p-2">Type</th><th className="p-2">Project</th><th className="p-2">Amount</th><th className="p-2">Remark</th><th className="p-2">Status</th><th className="p-2">Actions</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b">
                <td className="p-2 font-medium">{r.userName}</td>
                <td className="p-2">{r.txType}</td>
                <td className="p-2">{r.projectName}</td>
                <td className="p-2 font-bold">{formatINR(r.amount)}</td>
                <td className="p-2">{r.remark}</td>
                <td className="p-2"><StatusBadge label={r.approvalStatus} color={r.approvalStatus === "Approved" ? "#D4EDBC" : r.approvalStatus === "Rejected" ? "#FFCFC9" : "#FFE5A0"} /></td>
                <td className="p-2 flex gap-2">
                  <button onClick={async () => { await api(`/coreapi/petty-transactions/${r.id}/approve?status=Approved`, { method: "PATCH" }); load(); }} className="text-green-600 font-semibold">Approve</button>
                  <button onClick={async () => { await api(`/coreapi/petty-transactions/${r.id}/approve?status=Rejected`, { method: "PATCH" }); load(); }} className="text-red-600 font-semibold">Reject</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PaymentsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [slabCounts, setSlabCounts] = useState<Record<number, number>>({});
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ project_id: 1, tx_type: "FundReceived", party_name: "Client", amount: 100000, mode: "Bank Transfer" });

  const load = async () => {
    const [d, recs] = await Promise.all([
      api<any>("/coreapi/financial/projects-payments", { method: "POST" }),
      api<any[]>("/coreapi/financial/transactions?tx_type=Receivable").catch(() => [])
    ]);
    setRows(d.paymentsDataList || []);
    const counts: Record<number, number> = {};
    for (const t of recs) {
      if (/Contract|Slab|MAK1-/i.test(`${t.notes || ""} ${t.referenceNo || ""}`)) {
        counts[t.projectId] = (counts[t.projectId] || 0) + 1;
      }
    }
    setSlabCounts(counts);
  };
  useEffect(() => {
    load();
  }, []);

  const sum = (k: string) => rows.reduce((a, r) => a + Number(r[k] || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Payments Dashboard</h1>
        <div className="flex gap-2">
          <button onClick={load} className="rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold">Refresh</button>
          <button onClick={() => setOpen(true)} className="btn-primary px-4 py-1.5 text-xs">Import Payments</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["Total Projects", rows.length],
          ["Project Value", formatINR(sum("projectValue"))],
          ["Funds Received", formatINR(sum("fundsReceived"))],
          ["Receivable Dues", formatINR(sum("receivableDues"))],
          ["Cash Flow", formatINR(sum("cashFlow"))]
        ].map(([k, v]) => (
          <div key={String(k)} className="card-surface p-4"><div className="text-xs text-gray-500">{k}</div><div className="text-lg font-bold">{v}</div></div>
        ))}
      </div>

      <div className="card-surface overflow-x-auto p-4">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-[#f8f8fa]">
            <tr>
              <th className="p-2">Client Name</th><th className="p-2">Project Name</th><th className="p-2">Project Value</th>
              <th className="p-2">Funds Received</th><th className="p-2">Total Receivables</th><th className="p-2">Receivable Dues</th>
              <th className="p-2">Est Expenses</th><th className="p-2">Disbursed</th><th className="p-2">Payables Dues</th><th className="p-2">Cash Flow</th><th className="p-2">CF %</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={`border-b ${slabCounts[r.id] ? "bg-purple-50/40" : ""}`}>
                <td className="p-2">{r.clientName}</td>
                <td className="p-2 font-semibold">
                  <div>{r.projectName}</div>
                  {slabCounts[r.id] && (
                    <Link to={`/quotations?sourceType=Projects&sourceId=${r.id}`} className="inline-block rounded-full bg-[#f3e8ff] px-2 py-0.5 text-[10px] font-semibold text-[#9333ea] hover:underline">
                      Contract Slabs ({slabCounts[r.id]})
                    </Link>
                  )}
                </td>
                <td className="p-2">{formatINR(r.projectValue)}</td>
                <td className="p-2 text-green-600">{formatINR(r.fundsReceived)}</td>
                <td className="p-2">{formatINR(r.totalReceivables)}</td>
                <td className="p-2 text-amber-600">{formatINR(r.receivableDues)}</td>
                <td className="p-2">{formatINR(r.estimatedExpenses)}</td>
                <td className="p-2">{formatINR(r.disbursedAmount)}</td>
                <td className="p-2">{formatINR(r.payableDues)}</td>
                <td className="p-2 font-bold">{formatINR(r.cashFlow)}</td>
                <td className="p-2">{r.cashFlowPercentage}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={open} title="Record / Import Payment" onClose={() => setOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api("/coreapi/financial/transactions", { method: "POST", body: JSON.stringify(form) });
            setOpen(false);
            load();
          }}
          className="space-y-3 text-xs"
        >
          <select value={form.project_id} onChange={(e) => setForm({ ...form, project_id: Number(e.target.value) })} className="w-full rounded border px-3 py-2">
            {rows.map((r) => <option key={r.id} value={r.id}>{r.projectName}</option>)}
          </select>
          <select value={form.tx_type} onChange={(e) => setForm({ ...form, tx_type: e.target.value })} className="w-full rounded border px-3 py-2">
            <option value="FundReceived">Fund Received</option>
            <option value="Disbursed">Vendor Disbursed</option>
          </select>
          <input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="w-full rounded border px-3 py-2" />
          <button type="submit" className="btn-primary w-full py-2">Save Payment</button>
        </form>
      </Modal>
    </div>
  );
}

export function InvoicesPage() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ client_name: "", issue_date: new Date().toISOString().slice(0, 10), due_date: new Date().toISOString().slice(0, 10), desc: "Design Milestone", rate: 150000 });
  const load = () => api<any[]>("/coreapi/invoices").then(setInvoices);
  useEffect(() => {
    load();
  }, []);

  return (
    <PlanGate requiredPlan="Professional" featureTitle="Unlock Invoice Manager" subtitle="Create GST-ready client invoices and track receivables.">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Invoice Manager</h1>
          <button onClick={() => setOpen(true)} className="btn-primary px-4 py-2 text-xs">+ Create Invoice</button>
        </div>
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[#f8f8fa]">
              <tr><th className="p-2">Invoice #</th><th className="p-2">Client</th><th className="p-2">Issue Date</th><th className="p-2">Due Date</th><th className="p-2">Total</th><th className="p-2">Status</th><th className="p-2">Action</th></tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id} className="border-b">
                  <td className="p-2 font-bold">{inv.invoiceNumber}</td>
                  <td className="p-2">{inv.clientName}</td>
                  <td className="p-2">{inv.issueDate}</td>
                  <td className="p-2">{inv.dueDate}</td>
                  <td className="p-2 font-bold">{formatINR(inv.totalAmount)}</td>
                  <td className="p-2"><StatusBadge label={inv.status} color={inv.status === "Paid" ? "#D4EDBC" : "#FFE5A0"} /></td>
                  <td className="p-2">
                    {inv.status !== "Paid" && (
                      <button onClick={async () => { await api(`/coreapi/invoices/${inv.id}?status=Paid`, { method: "PATCH" }); load(); }} className="text-[#007aff] font-semibold">
                        Mark Paid
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Modal open={open} title="Create Invoice" onClose={() => setOpen(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api("/coreapi/invoices", {
                method: "POST",
                body: JSON.stringify({ client_name: form.client_name, issue_date: form.issue_date, due_date: form.due_date, items: [{ description: form.desc, qty: 1, rate: form.rate }] })
              });
              setOpen(false);
              load();
            }}
            className="space-y-3 text-xs"
          >
            <input required value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} placeholder="Client Name" className="w-full rounded border px-3 py-2" />
            <input required value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} placeholder="Line Item" className="w-full rounded border px-3 py-2" />
            <input type="number" value={form.rate} onChange={(e) => setForm({ ...form, rate: Number(e.target.value) })} placeholder="Amount (₹)" className="w-full rounded border px-3 py-2" />
            <button type="submit" className="btn-primary w-full py-2">Create Invoice</button>
          </form>
        </Modal>
      </div>
    </PlanGate>
  );
}

export function LedgerPage({ mode }: { mode: "payables" | "receivables" | "tds" }) {
  const [rows, setRows] = useState<any[]>([]);
  const load = () => {
    const q = mode === "payables" ? "?tx_type=Payable" : mode === "receivables" ? "?tx_type=Receivable" : "";
    api<any[]>(`/coreapi/financial/transactions${q}`).then((list) =>
      setRows(mode === "tds" ? list.filter((x) => x.tdsAmount > 0 || x.tdsRate > 0) : list)
    );
  };
  useEffect(() => {
    load();
  }, [mode]);

  const meta = {
    payables: { title: "Account Payables", gateTitle: "Unlock Account Payables", sub: "Turn scattered vendor payments into one clear ledger." },
    receivables: { title: "Account Receivables", gateTitle: "Unlock Account Receivables", sub: "Track milestone collections and client overdue schedules." },
    tds: { title: "TDS Deductions", gateTitle: "Unlock TDS", sub: "Track section 194C/194J TDS deductions and vendor filings." }
  }[mode];

  return (
    <PlanGate requiredPlan="Enterprise" featureTitle={meta.gateTitle} subtitle={meta.sub} bullets={["Payment Tracking", "Approval Workflow", "TDS Management", "Vendor History"]}>
      <div className="space-y-4">
        <h1 className="text-xl font-bold">{meta.title}</h1>
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[#f8f8fa]">
              <tr><th className="p-2">Project</th><th className="p-2">Party</th><th className="p-2">Amount</th><th className="p-2">TDS</th><th className="p-2">Due/Date</th><th className="p-2">Status</th><th className="p-2">Action</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const isSlab = /Contract|Slab|MAK1-/i.test(`${r.notes || ""} ${r.referenceNo || ""}`);
                return (
                <tr key={r.id} className={`border-b ${isSlab ? "bg-purple-50/40" : ""}`}>
                  <td className="p-2 font-medium">
                    <div>{r.projectName}</div>
                    {isSlab && (
                      <Link to={`/quotations?sourceType=Projects&sourceId=${r.projectId}`} title={r.notes} className="inline-block rounded-full bg-[#f3e8ff] px-2 py-0.5 text-[10px] font-semibold text-[#9333ea] hover:underline">
                        Contract Slab
                      </Link>
                    )}
                  </td>
                  <td className="p-2">{r.partyName}</td>
                  <td className="p-2 font-bold">{formatINR(r.amount)}</td>
                  <td className="p-2">{formatINR(r.tdsAmount)} ({r.tdsRate}%)</td>
                  <td className="p-2">{r.dueDate || r.txDate}</td>
                  <td className="p-2"><StatusBadge label={r.status} color={r.status === "Completed" ? "#D4EDBC" : "#FFE5A0"} /></td>
                  <td className="p-2">
                    {r.status !== "Completed" && (
                      <button onClick={async () => { await api(`/coreapi/financial/transactions/${r.id}?status=Completed`, { method: "PATCH" }); load(); }} className="text-[#007aff] font-semibold">
                        Settle
                      </button>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </PlanGate>
  );
}
