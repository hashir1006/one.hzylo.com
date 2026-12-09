import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, formatINR } from "../lib/api";
import { BusinessProfileGate, Modal, PlanGate, StatusBadge } from "../components/ui";

export function ProcurementPage({ tab }: { tab: "requests" | "rfq" | "orders" | "deliveries" }) {
  const [data, setData] = useState<any>({ requests: [], rfqs: [], orders: [] });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ item_name: "", project_name: "Pashan Courtyard Villa", quantity: 10, unit: "Nos", vendor_name: "Deccan Woodcraft", total_amount: 45000 });
  const load = () => api("/coreapi/procurement/overview").then(setData);
  useEffect(() => {
    load();
  }, [tab]);

  const title = { requests: "Material Requests", rfq: "Request For Quotation (RFQ)", orders: "Purchase Orders", deliveries: "Delivery Acceptance" }[tab];

  return (
    <PlanGate requiredPlan="Professional" featureTitle={`Unlock ${title}`} subtitle="Streamline site material requests, vendor RFQs, purchase orders, and delivery acceptance.">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">{title}</h1>
          {tab !== "deliveries" && (
            <button onClick={() => setOpen(true)} className="btn-primary px-4 py-2 text-xs">+ New</button>
          )}
        </div>

        <div className="card-surface overflow-x-auto p-4">
          {tab === "requests" && (
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">Code</th><th className="p-2">Project</th><th className="p-2">Item</th><th className="p-2">Qty</th><th className="p-2">Required Date</th><th className="p-2">Status</th></tr></thead>
              <tbody>
                {data.requests.map((r: any) => (
                  <tr key={r.id} className="border-b"><td className="p-2 font-bold">{r.requestCode}</td><td className="p-2">{r.projectName}</td><td className="p-2">{r.itemName}</td><td className="p-2">{r.quantity} {r.unit}</td><td className="p-2">{r.requiredDate}</td><td className="p-2"><StatusBadge label={r.status} color="#FFE5A0" /></td></tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "rfq" && (
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">RFQ #</th><th className="p-2">Vendor</th><th className="p-2">Summary</th><th className="p-2">Quoted</th><th className="p-2">Delivery Days</th><th className="p-2">Status</th></tr></thead>
              <tbody>
                {data.rfqs.map((r: any) => (
                  <tr key={r.id} className="border-b"><td className="p-2 font-bold">{r.rfqCode}</td><td className="p-2">{r.vendorName}</td><td className="p-2">{r.itemSummary}</td><td className="p-2 font-bold">{formatINR(r.quotedAmount)}</td><td className="p-2">{r.deliveryDays}d</td><td className="p-2"><StatusBadge label={r.status} color="#BFE1F6" /></td></tr>
                ))}
              </tbody>
            </table>
          )}
          {(tab === "orders" || tab === "deliveries") && (
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">PO #</th><th className="p-2">Project</th><th className="p-2">Vendor</th><th className="p-2">Amount</th><th className="p-2">Expected</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead>
              <tbody>
                {data.orders.map((o: any) => (
                  <tr key={o.id} className="border-b">
                    <td className="p-2 font-bold">{o.poNumber}</td><td className="p-2">{o.projectName}</td><td className="p-2">{o.vendorName}</td>
                    <td className="p-2 font-bold">{formatINR(o.totalAmount)}</td><td className="p-2">{o.expectedDelivery}</td>
                    <td className="p-2"><StatusBadge label={o.status} color={o.status === "Accepted" ? "#D4EDBC" : "#FFE5A0"} /></td>
                    <td className="p-2">
                      {o.status !== "Accepted" && (
                        <button onClick={async () => { await api(`/coreapi/procurement/orders/${o.id}/accept`, { method: "PATCH" }); load(); }} className="text-green-600 font-semibold">
                          Accept Delivery
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <Modal open={open} title={`Create ${title}`} onClose={() => setOpen(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (tab === "requests") {
                await api("/coreapi/procurement/requests", { method: "POST", body: JSON.stringify(form) });
              } else if (tab === "rfq") {
                await api("/coreapi/procurement/rfqs", { method: "POST", body: JSON.stringify({ vendor_name: form.vendor_name, item_summary: form.item_name, quoted_amount: form.total_amount }) });
              } else {
                await api("/coreapi/procurement/orders", { method: "POST", body: JSON.stringify({ project_name: form.project_name, vendor_name: form.vendor_name, total_amount: form.total_amount }) });
              }
              setOpen(false);
              load();
            }}
            className="space-y-3 text-xs"
          >
            <input required value={form.item_name} onChange={(e) => setForm({ ...form, item_name: e.target.value })} placeholder="Item / Material Description" className="w-full rounded border px-3 py-2" />
            <input value={form.vendor_name} onChange={(e) => setForm({ ...form, vendor_name: e.target.value })} placeholder="Vendor Name" className="w-full rounded border px-3 py-2" />
            <input type="number" value={form.total_amount} onChange={(e) => setForm({ ...form, total_amount: Number(e.target.value) })} placeholder="Amount (₹)" className="w-full rounded border px-3 py-2" />
            <button type="submit" className="btn-primary w-full py-2">Submit</button>
          </form>
        </Modal>
      </div>
    </PlanGate>
  );
}

export function InventoryPage() {
  const [items, setItems] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ sku: "", name: "", category: "Hardware", unit: "Pcs", stock_qty: 20, reorder_level: 10, unit_cost: 500 });
  const load = () => api<any[]>("/coreapi/inventory").then(setItems);
  useEffect(() => {
    load();
  }, []);

  return (
    <PlanGate requiredPlan="Enterprise" featureTitle="Unlock Inventory Management" subtitle="Track central store stock levels, warehouse transfers, and low-stock reorder alerts." bullets={["Warehouse Stock", "Reorder Alerts", "Issue to Project", "Unit Valuation"]}>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Inventory</h1>
          <button onClick={() => setOpen(true)} className="btn-primary px-4 py-2 text-xs">+ Add Item</button>
        </div>
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">SKU</th><th className="p-2">Name</th><th className="p-2">Category</th><th className="p-2">Stock</th><th className="p-2">Unit Cost</th><th className="p-2">Warehouse</th><th className="p-2">Adjust</th></tr></thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id} className="border-b">
                  <td className="p-2 font-mono">{it.sku}</td>
                  <td className="p-2 font-semibold">{it.name}</td>
                  <td className="p-2">{it.category}</td>
                  <td className={`p-2 font-bold ${it.stockQty <= it.reorderLevel ? "text-red-600" : "text-green-700"}`}>{it.stockQty} {it.unit}</td>
                  <td className="p-2">{formatINR(it.unitCost)}</td>
                  <td className="p-2">{it.warehouse}</td>
                  <td className="p-2 flex gap-2">
                    <button onClick={async () => { await api(`/coreapi/inventory/${it.id}?delta=5`, { method: "PATCH" }); load(); }} className="rounded border px-2 py-0.5">+5</button>
                    <button onClick={async () => { await api(`/coreapi/inventory/${it.id}?delta=-1`, { method: "PATCH" }); load(); }} className="rounded border px-2 py-0.5">-1</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Modal open={open} title="Add Inventory SKU" onClose={() => setOpen(false)}>
          <form onSubmit={async (e) => { e.preventDefault(); await api("/coreapi/inventory", { method: "POST", body: JSON.stringify(form) }); setOpen(false); load(); }} className="space-y-3 text-xs">
            <input required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="SKU" className="w-full rounded border px-3 py-2" />
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Item Name" className="w-full rounded border px-3 py-2" />
            <input type="number" value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: Number(e.target.value) })} placeholder="Opening Stock" className="w-full rounded border px-3 py-2" />
            <button type="submit" className="btn-primary w-full py-2">Save Item</button>
          </form>
        </Modal>
      </div>
    </PlanGate>
  );
}

export function OrderManagementPage({ mode }: { mode: "responses" | "orders" }) {
  const [profile, setProfile] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const load = async () => {
    const [p, o] = await Promise.all([api("/aicoreapi/global-vendors/profile"), api<any[]>("/aicoreapi/sales-orders")]);
    setProfile(p);
    setOrders(o);
  };
  useEffect(() => {
    load();
  }, []);

  if (!profile) return null;

  return (
    <BusinessProfileGate profileCompleted={profile.profileCompleted}>
      <div className="space-y-4">
        <h1 className="text-xl font-bold">{mode === "responses" ? "Response To Quotation" : "My Orders"}</h1>
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">Order #</th><th className="p-2">Client</th><th className="p-2">Project</th><th className="p-2">Amount</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-b">
                  <td className="p-2 font-bold">{o.orderNumber}</td>
                  <td className="p-2">{o.clientName}</td>
                  <td className="p-2">{o.projectName}</td>
                  <td className="p-2 font-bold">{formatINR(o.amount)}</td>
                  <td className="p-2"><StatusBadge label={o.status} color="#D4EDBC" /></td>
                  <td className="p-2">
                    <select value={o.status} onChange={async (e) => { await api(`/aicoreapi/sales-orders/${o.id}?status=${encodeURIComponent(e.target.value)}`, { method: "PATCH" }); load(); }} className="rounded border px-2 py-1">
                      {["Pending Response", "Accepted", "In Progress", "Delivered"].map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </BusinessProfileGate>
  );
}

export function VendorsPage() {
  const navigate = useNavigate();
  const [vendors, setVendors] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");

  const load = async () => {
    const [v, c] = await Promise.all([api<any[]>("/crmapi/fetchAllVendorsDynamic", { method: "POST" }), api<any[]>("/crmapi/vendor/categories")]);
    setVendors(v);
    setCategories(c);
  };
  useEffect(() => {
    load();
  }, []);

  const formUrl = `${window.location.origin}/form/vendor/makemyinteriors-vendors`;

  const filtered = vendors.filter((v) => {
    if (catFilter !== "ALL" && !v.categories.includes(catFilter)) return false;
    if (search.trim() && !v.businessName.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold">Vendors</h1>
          <button onClick={() => window.open(formUrl, "_blank")} className="rounded-full border bg-white px-3 py-1 text-xs font-medium text-[#007aff]">
            Vendor Form ↗
          </button>
        </div>
        <button onClick={() => navigate("/addVendor")} className="btn-primary px-4 py-2 text-xs">+ New Vendor</button>
      </div>

      <div className="card-surface p-4">
        <div className="mb-3 flex flex-wrap gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search vendors..." className="w-60 rounded-lg border px-3 py-1.5 text-xs" />
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-lg border px-3 py-1.5 text-xs">
            <option value="ALL">All Categories ({categories.length})</option>
            {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2.5">Vendor Name</th><th className="p-2.5">Phone no.</th><th className="p-2.5">City</th><th className="p-2.5">Category</th><th className="p-2.5">Working Model</th><th className="p-2.5">Status</th><th className="p-2.5">Action</th></tr></thead>
          <tbody>
            {filtered.map((v) => (
              <tr key={v.id} className="border-b">
                <td className="p-2.5 font-semibold">{v.businessName}</td>
                <td className="p-2.5">{v.phone}</td>
                <td className="p-2.5">{v.city}</td>
                <td className="p-2.5">{v.categories.join(", ")}</td>
                <td className="p-2.5">{v.workingModel}</td>
                <td className="p-2.5"><StatusBadge label={v.status} color="#D4EDBC" /></td>
                <td className="p-2.5"><button onClick={async () => { await api(`/crmapi/vendors/${v.id}`, { method: "DELETE" }); load(); }} className="text-red-600">Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AddVendorPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"basic" | "location" | "banking">("basic");
  const [cats, setCats] = useState<any[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [form, setForm] = useState({
    business_name: "",
    phone: "",
    email: "",
    contact_person: "",
    status: "Active",
    categories: [] as string[],
    working_model: "Labour + Material only",
    gst: "",
    pan: "",
    aadhar: "",
    description: "",
    city: "Pune",
    state: "Maharashtra",
    tds_slab: "194C - 2%",
    bank_details: { accountHolder: "", accountNumber: "", ifsc: "", branch: "" }
  });

  useEffect(() => {
    Promise.all([api<any[]>("/crmapi/vendor/categories"), api<any[]>("/crmapi/staticConfig?type=CONTRACTOR_MODEL")]).then(([c, m]) => {
      setCats(c);
      setModels(m);
    });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/crmapi/vendors", { method: "POST", body: JSON.stringify(form) });
    navigate("/vendorListing");
  };

  return (
    <form onSubmit={save} className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Add Vendor</h1>
        <button type="submit" className="btn-primary px-6 py-2 text-xs">Save Vendor</button>
      </div>
      <div className="flex gap-2">
        {([["basic", "Basic Details"], ["location", "Location Details"], ["banking", "Banking"]] as const).map(([k, l]) => (
          <button type="button" key={k} onClick={() => setTab(k)} className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${tab === k ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>{l}</button>
        ))}
      </div>

      <div className="card-surface p-5 text-xs space-y-4">
        {tab === "basic" && (
          <div className="grid gap-4 md:grid-cols-2">
            <div><label className="font-semibold">Business Name *</label><input required value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">Phone Number * (+91)</label><input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">Email Id</label><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">Contact Person</label><input value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div>
              <label className="font-semibold">Working Model *</label>
              <select value={form.working_model} onChange={(e) => setForm({ ...form, working_model: e.target.value })} className="mt-1 w-full rounded border px-3 py-2">
                {models.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
              </select>
            </div>
            <div><label className="font-semibold">GST Number</label><input value={form.gst} onChange={(e) => setForm({ ...form, gst: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div className="md:col-span-2">
              <label className="font-semibold">Categories (22 available)</label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {cats.map((c) => {
                  const active = form.categories.includes(c.name);
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => setForm({ ...form, categories: active ? form.categories.filter((x) => x !== c.name) : [...form.categories, c.name] })}
                      className={`rounded-full px-2.5 py-1 text-[11px] ${active ? "bg-[#fc5e6a] text-white" : "bg-[#f3f3f3]"}`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        {tab === "location" && (
          <div className="grid gap-4 md:grid-cols-2">
            <div><label className="font-semibold">City</label><input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">State</label><input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
          </div>
        )}
        {tab === "banking" && (
          <div className="grid gap-4 md:grid-cols-2">
            <div><label className="font-semibold">Account Holder Name</label><input value={form.bank_details.accountHolder} onChange={(e) => setForm({ ...form, bank_details: { ...form.bank_details, accountHolder: e.target.value } })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">Account Number</label><input value={form.bank_details.accountNumber} onChange={(e) => setForm({ ...form, bank_details: { ...form.bank_details, accountNumber: e.target.value } })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">IFSC Code</label><input value={form.bank_details.ifsc} onChange={(e) => setForm({ ...form, bank_details: { ...form.bank_details, ifsc: e.target.value } })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">TDS Slab</label><select value={form.tds_slab} onChange={(e) => setForm({ ...form, tds_slab: e.target.value })} className="mt-1 w-full rounded border px-3 py-2"><option>194C - 1%</option><option>194C - 2%</option><option>194J - 10%</option></select></div>
          </div>
        )}
      </div>
    </form>
  );
}

export function FindSuppliersPage() {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [selected, setSelected] = useState<any>(null);

  useEffect(() => {
    Promise.all([api<any[]>("/aicoreapi/global-vendors", { method: "POST" }), api<any[]>("/aicoreapi/global-vendors/category-config")]).then(([s, c]) => {
      setSuppliers(s);
      setCats(c);
    });
  }, []);

  const filtered = suppliers.filter(
    (s) =>
      (!search || s.profileName.toLowerCase().includes(search.toLowerCase())) &&
      (!city || s.city.toLowerCase().includes(city.toLowerCase()))
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Explore Vendors</h1>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search suppliers..." className="w-64 rounded-lg border bg-white px-3 py-1.5 text-xs" />
      </div>
      <div className="grid gap-4 md:grid-cols-12">
        <div className="card-surface p-4 md:col-span-3 space-y-4 text-xs">
          <div>
            <div className="font-bold text-gray-500">LOCATION</div>
            <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Filter city..." className="mt-1 w-full rounded border px-2.5 py-1.5" />
          </div>
          <div>
            <div className="font-bold text-gray-500 mb-1">CATEGORY</div>
            {cats.map((g) => (
              <div key={g.group} className="mb-2">
                <div className="font-semibold">{g.group}</div>
                <div className="text-gray-500 text-[11px]">{g.subCategories.join(" · ")}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 md:col-span-9">
          {filtered.map((s) => (
            <div key={s.id} className="card-surface p-5 text-xs space-y-2">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-sm font-bold">{s.profileName}</h3>
                  <div className="text-gray-500">{s.city}, {s.state}</div>
                </div>
                <StatusBadge label={`${s.yearsOfExperience}y exp`} color="#fee1e3" />
              </div>
              <p className="text-gray-600">{s.description}</p>
              <div className="text-[11px] text-gray-500">{s.projectsCompleted} projects · {s.categories.join(", ")}</div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setSelected(s)} className="btn-primary px-3 py-1.5">View Profile</button>
                <button onClick={() => navigator.clipboard.writeText(window.location.href)} className="rounded-lg border px-3 py-1.5">Share</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Modal open={!!selected} title={selected?.profileName || ""} onClose={() => setSelected(null)}>
        {selected && (
          <div className="space-y-2 text-xs">
            <p>{selected.description}</p>
            <div><strong>Location:</strong> {selected.city}, {selected.state}</div>
            <div><strong>Phone:</strong> {selected.phone} · <strong>Email:</strong> {selected.email}</div>
            <div><strong>Categories:</strong> {selected.categories.join(", ")}</div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function BusinessProfileSetupPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    profile_name: "Make My Interiors",
    phone: "+919667413741",
    email: "admin@one.hzylo.local",
    years_of_experience: 8,
    projects_completed: 65,
    categories: ["Design & Consulting"],
    city: "Pune",
    state: "Maharashtra",
    gst_number: "",
    about_text: "Full turnkey residential & commercial interior studio."
  });

  useEffect(() => {
    api<any>("/aicoreapi/global-vendors/profile").then((p) => {
      setForm((f) => ({ ...f, profile_name: p.profileName, phone: p.phone, email: p.email, years_of_experience: p.yearsOfExperience || 8, projects_completed: p.projectsCompleted || 65 }));
    });
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/aicoreapi/global-vendors/profile", { method: "PUT", body: JSON.stringify(form) });
    navigate("/sales-orders");
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">Business Profile</h1>
      <div className="flex gap-2 text-xs font-semibold">
        {[1, 2, 3].map((n) => (
          <button key={n} type="button" onClick={() => setStep(n)} className={`rounded-lg px-3 py-1.5 ${step === n ? "bg-[#fc5e6a] text-white" : "bg-white border"}`}>
            {n === 1 ? "1. Basic Info" : n === 2 ? "2. Services & Portfolio" : "3. Location & Tax"}
          </button>
        ))}
      </div>
      <div className="card-surface p-5 space-y-3 text-xs">
        {step === 1 && (
          <>
            <div><label className="font-semibold">Name *</label><input required value={form.profile_name} onChange={(e) => setForm({ ...form, profile_name: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">Phone *</label><input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">Email Address *</label><input required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="font-semibold">Years of Experience</label><input type="number" value={form.years_of_experience} onChange={(e) => setForm({ ...form, years_of_experience: Number(e.target.value) })} className="mt-1 w-full rounded border px-3 py-2" /></div>
              <div><label className="font-semibold">No. of Projects</label><input type="number" value={form.projects_completed} onChange={(e) => setForm({ ...form, projects_completed: Number(e.target.value) })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            </div>
          </>
        )}
        {step === 2 && (
          <div>
            <label className="font-semibold">About Business</label>
            <textarea value={form.about_text} onChange={(e) => setForm({ ...form, about_text: e.target.value })} rows={4} className="mt-1 w-full rounded border px-3 py-2" />
          </div>
        )}
        {step === 3 && (
          <div className="grid grid-cols-2 gap-3">
            <div><label className="font-semibold">City</label><input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div><label className="font-semibold">State</label><input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
            <div className="col-span-2"><label className="font-semibold">GSTIN</label><input value={form.gst_number} onChange={(e) => setForm({ ...form, gst_number: e.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></div>
          </div>
        )}
        <div className="flex justify-between pt-2">
          {step > 1 ? <button type="button" onClick={() => setStep(step - 1)} className="rounded border px-4 py-2">Back</button> : <span />}
          {step < 3 ? <button type="button" onClick={() => setStep(step + 1)} className="btn-primary px-5 py-2">Next</button> : <button type="submit" className="btn-primary px-5 py-2">Publish Profile &amp; Unlock Orders</button>}
        </div>
      </div>
    </form>
  );
}

export function CustomerRequestsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ client_name: "", project_name: "", subject: "", priority: "Medium" });
  const load = () => api<any[]>("/coreapi/customer-requests").then(setRows);
  useEffect(() => {
    load();
  }, []);

  return (
    <PlanGate requiredPlan="Professional" featureTitle="Unlock Customer Requests" subtitle="Track post-handover snagging tickets, warranty requests, and client SLA resolution.">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Customer Requests</h1>
          <button onClick={() => setOpen(true)} className="btn-primary px-4 py-2 text-xs">+ New Request</button>
        </div>
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-[#f8f8fa]"><tr><th className="p-2">Ticket</th><th className="p-2">Client</th><th className="p-2">Project</th><th className="p-2">Subject</th><th className="p-2">Priority</th><th className="p-2">Status</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b">
                  <td className="p-2 font-bold">{r.ticketCode}</td>
                  <td className="p-2">{r.clientName}</td>
                  <td className="p-2">{r.projectName}</td>
                  <td className="p-2">{r.subject}</td>
                  <td className="p-2"><StatusBadge label={r.priority} color="#FFE5A0" /></td>
                  <td className="p-2">
                    <select value={r.status} onChange={async (e) => { await api(`/coreapi/customer-requests/${r.id}?status=${encodeURIComponent(e.target.value)}`, { method: "PATCH" }); load(); }} className="rounded border px-2 py-1">
                      {["Open", "In Progress", "Resolved"].map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Modal open={open} title="Log Customer Request" onClose={() => setOpen(false)}>
          <form onSubmit={async (e) => { e.preventDefault(); await api("/coreapi/customer-requests", { method: "POST", body: JSON.stringify(form) }); setOpen(false); load(); }} className="space-y-3 text-xs">
            <input required value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} placeholder="Client Name" className="w-full rounded border px-3 py-2" />
            <input value={form.project_name} onChange={(e) => setForm({ ...form, project_name: e.target.value })} placeholder="Project Name" className="w-full rounded border px-3 py-2" />
            <input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Issue / Request Subject" className="w-full rounded border px-3 py-2" />
            <button type="submit" className="btn-primary w-full py-2">Submit Ticket</button>
          </form>
        </Modal>
      </div>
    </PlanGate>
  );
}
