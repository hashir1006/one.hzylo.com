import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Modal } from "./ui";

interface NavChild {
  label: string;
  to: string;
  badge?: number;
}
interface NavItem {
  key: string;
  label: string;
  icon: string;
  to?: string;
  children?: NavChild[];
  group?: string;
  badge?: number;
  action?: "logout";
}

export function Layout() {
  const { user, unreads, logout, refreshUnreads } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    sales: true,
    execution: false,
    tasks: false,
    communication: false,
    finance: false,
    procurement: false,
    ordermanagement: false,
    vendors: false,
    attendance: false
  });

  const [smartMenuOpen, setSmartMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [daizyOpen, setDaizyOpen] = useState(false);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const [notifications, setNotifications] = useState<any[]>([]);
  const [notifTab, setNotifTab] = useState<"User" | "Client" | "Tasks">("User");
  const [announcements, setAnnouncements] = useState<any[]>([]);

  // Daizy Smart AI state
  const [daizyPrompt, setDaizyPrompt] = useState("");
  const [daizyReply, setDaizyReply] = useState<string>("");
  const [daizyBusy, setDaizyBusy] = useState(false);

  // Global Quick Task state
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState("Medium");
  const [taskDueDate, setTaskDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [taskDesc, setTaskDesc] = useState("");

  const [feedbackText, setFeedbackText] = useState("");

  const navItems: NavItem[] = [
    { key: "dashboard", label: "Dashboard", icon: "dashboard", to: "/dashboard" },
    { key: "organization", label: "Organizations", icon: "apartment", to: "/organization" },
    {
      key: "sales",
      label: "Sales",
      icon: "trending_up",
      children: [
        { label: "Leads", to: "/leadListing" },
        { label: "Lead Insights", to: "/leadInsights" },
        { label: "Follow-Ups", to: "/followups/list" },
        { label: "My Workspace", to: "/my-sales" }
      ]
    },
    {
      key: "execution",
      label: "Execution",
      icon: "engineering",
      children: [
        { label: "Projects", to: "/projects" },
        { label: "Project Insights", to: "/project-insights" },
        { label: "MB Sheets", to: "/measurement-sheet" }
      ]
    },
    {
      key: "tasks",
      label: "Tasks",
      icon: "task_alt",
      children: [
        { label: "My Task", to: "/tasks/my-works/board" },
        { label: "All Task", to: "/tasks/all-works/dashboard" },
        { label: "My Reviews", to: "/tasks/approvals/list" }
      ]
    },
    { key: "quotations", label: "Quotations", icon: "request_quote", to: "/quotations" },
    {
      key: "communication",
      label: "Communication",
      icon: "forum",
      badge: unreads.totalUnreadMessages,
      children: [
        { label: "HzyloChat", to: "/communication", badge: unreads.hzyloChat },
        { label: "WhatsApp", to: "/whatsapp-chat", badge: unreads.whatsappMessages }
      ]
    },
    { key: "invoice", label: "Invoice", icon: "receipt_long", to: "/invoiceManager", group: "ACCOUNTING" },
    {
      key: "finance",
      label: "Finance",
      icon: "account_balance_wallet",
      children: [
        { label: "Petty Expenses", to: "/petty-finance" },
        { label: "Approvals", to: "/finance-approvals" },
        { label: "Payments", to: "/payments" },
        { label: "Account Payables", to: "/account-payables" },
        { label: "Account Receivables", to: "/account-receivables" },
        { label: "TDS Deductions", to: "/tds-deductions" }
      ]
    },
    {
      key: "procurement",
      label: "Procurement",
      icon: "shopping_cart",
      group: "OPERATIONS",
      children: [
        { label: "Requests", to: "/material-request" },
        { label: "RFQ", to: "/request-for-quotation" },
        { label: "Orders", to: "/purchase-orders" },
        { label: "Acceptance", to: "/deliveries" }
      ]
    },
    { key: "inventory", label: "Inventory", icon: "inventory_2", to: "/inventory-management" },
    {
      key: "ordermanagement",
      label: "Order Management",
      icon: "local_shipping",
      children: [
        { label: "Response To Quotation", to: "/response-to-quotation" },
        { label: "My Orders", to: "/sales-orders" }
      ]
    },
    {
      key: "vendors",
      label: "Vendors",
      icon: "store",
      children: [
        { label: "My Vendors", to: "/vendorListing" },
        { label: "Find Suppliers", to: "/business-profiles" },
        { label: "My Supplier Profile", to: "/business-profile/setup" }
      ]
    },
    { key: "customer_req", label: "Customer Requests", icon: "support_agent", to: "/customer-request" },
    { key: "inspirations", label: "Inspirations", icon: "palette", to: "/inspirations/list", group: "DESIGNERS" },
    { key: "vtour", label: "Virtual Tour", icon: "360", to: "/virtual-tour" },
    {
      key: "attendance",
      label: "Attendance",
      icon: "event_available",
      group: "HR",
      children: [
        { label: "My Dashboard", to: "/attendance/dashboard" },
        { label: "Admin Report", to: "/attendance/report" },
        { label: "Live Tracker", to: "/attendance/live-dashboard" }
      ]
    },
    { key: "settings", label: "Settings", icon: "settings", to: "/componentConfig", group: "ADMIN" },
    { key: "users", label: "Users", icon: "group", to: "/userActivation" },
    { key: "reports", label: "Reports", icon: "assessment", to: "/reports" },
    { key: "drive", label: "Drive", icon: "folder_shared", to: "/drive", group: "OTHERS" },
    { key: "profile", label: "Profile", icon: "account_circle", to: "/myProfile" },
    { key: "support", label: "Support & Training", icon: "help_outline", to: "/support" },
    { key: "logout", label: "Logout", icon: "logout", action: "logout" }
  ];

  useEffect(() => {
    navItems.forEach((item) => {
      if (item.children?.some((c) => location.pathname.startsWith(c.to))) {
        setOpenGroups((prev) => ({ ...prev, [item.key]: true }));
      }
    });
  }, [location.pathname]);

  const openNotifModal = async () => {
    setNotifOpen(true);
    const list = await api<any[]>("/coreapi/crm/notifications");
    setNotifications(list);
  };

  const openAnnounceModal = async () => {
    setAnnounceOpen(true);
    const list = await api<any[]>("/coreapi/announcements");
    setAnnouncements(list);
  };

  const runDaizy = async (promptText?: string) => {
    const q = (promptText ?? daizyPrompt).trim();
    if (!q) return;
    setDaizyBusy(true);
    try {
      const res = await api<any>("/aicoreapi/smart-actions", {
        method: "POST",
        body: JSON.stringify({ prompt: q })
      });
      setDaizyReply(res.reply);
      if (res.navigate) {
        navigate(res.navigate);
      }
    } catch (e: any) {
      setDaizyReply(e.message);
    } finally {
      setDaizyBusy(false);
    }
  };

  const submitQuickTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    await api("/coreapi/tasks", {
      method: "POST",
      body: JSON.stringify({
        title: taskTitle,
        priority: taskPriority,
        due_date: taskDueDate,
        description: taskDesc
      })
    });
    setTaskTitle("");
    setTaskDesc("");
    setNewTaskOpen(false);
    navigate("/tasks/my-works/board");
  };

  const q = sidebarSearch.trim().toLowerCase();
  const filteredItems = q
    ? navItems.filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.children?.some((c) => c.label.toLowerCase().includes(q))
      )
    : navItems;

  return (
    <div className="flex h-screen flex-col bg-[#f8f8fa]">
      {/* Top Header (60px height, pure white) */}
      <header className="flex h-[60px] shrink-0 items-center justify-between bg-white px-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-gray-100"
            title="Toggle Sidebar"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <rect x="3" y="3" width="8" height="8" rx="2" fill="#fc5e6a" />
              <rect x="13" y="3" width="8" height="8" rx="2" fill="#1d1b20" opacity="0.85" />
              <rect x="3" y="13" width="8" height="8" rx="2" fill="#1d1b20" opacity="0.85" />
              <rect x="13" y="13" width="8" height="8" rx="2" fill="#fc5e6a" opacity="0.55" />
            </svg>
          </button>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-[#1d1b20]">Make My Interiors</h2>
            <span className="rounded-full bg-[#fee1e3] px-2 py-0.5 text-[11px] font-semibold text-[#fc5e6a]">
              one.hzylo
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Smart Actions by Daizy */}
          <div className="relative">
            <button
              onClick={() => setSmartMenuOpen((o) => !o)}
              className="daizy-btn flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-[#1d1b20]"
            >
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
                <defs>
                  <linearGradient id="daizyGrad" x1="0" y1="0" x2="20" y2="20">
                    <stop offset="0%" stopColor="#FF4F5D" />
                    <stop offset="50%" stopColor="#EA1AEA" />
                    <stop offset="100%" stopColor="#4476C6" />
                  </linearGradient>
                </defs>
                <path
                  d="M10 1L12.3 7.7L19 10L12.3 12.3L10 19L7.7 12.3L1 10L7.7 7.7L10 1Z"
                  fill="url(#daizyGrad)"
                />
              </svg>
              <span>Smart Actions by Daizy</span>
              <span className="material-icons !text-base">keyboard_arrow_down</span>
            </button>
            {smartMenuOpen && (
              <div
                className="absolute right-0 z-40 mt-2 w-48 rounded-lg border border-[#ececec] bg-white py-1 shadow-lg"
                onMouseLeave={() => setSmartMenuOpen(false)}
              >
                <button
                  onClick={() => {
                    setSmartMenuOpen(false);
                    setNewTaskOpen(true);
                  }}
                  className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-[#fee1e3]"
                >
                  <span className="material-icons !text-base text-[#fc5e6a]">add_task</span>
                  New Task
                </button>
                <button
                  onClick={() => {
                    setSmartMenuOpen(false);
                    setDaizyOpen(true);
                  }}
                  className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-[#fee1e3]"
                >
                  <span className="material-icons !text-base text-[#c575f0]">auto_awesome</span>
                  Smart AI
                </button>
                <button
                  onClick={() => {
                    setSmartMenuOpen(false);
                    navigate("/tasks/my-works/board");
                  }}
                  className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-[#fee1e3]"
                >
                  <span className="material-icons !text-base text-[#007aff]">view_kanban</span>
                  View Tasks
                </button>
              </div>
            )}
          </div>

          {/* Notifications Bell */}
          <button
            onClick={openNotifModal}
            className="relative flex h-9 w-9 items-center justify-center rounded-lg hover:bg-gray-100"
            title="Notifications"
          >
            <span className="material-icons text-[#fc5e6a]">notifications</span>
            {unreads.unreadNotifications > 0 && (
              <span className="absolute -right-0.5 -top-0.5 rounded-full bg-[#fc5e6a] px-1.5 text-[10px] font-bold text-white">
                {unreads.unreadNotifications}
              </span>
            )}
          </button>

          {/* Announcements Megaphone */}
          <button
            onClick={openAnnounceModal}
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-gray-100"
            title="Latest Announcements"
          >
            <span className="material-icons-outlined text-gray-700">campaign</span>
          </button>

          {/* User Menu */}
          <div className="relative">
            <button
              onClick={() => setUserMenuOpen((o) => !o)}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium hover:bg-gray-100"
            >
              <span className="material-icons text-gray-600 !text-2xl">account_circle</span>
              <span className="hidden sm:inline">{user?.name}</span>
              <span className="material-icons !text-base text-gray-500">more_vert</span>
            </button>
            {userMenuOpen && (
              <div
                className="absolute right-0 z-40 mt-2 w-48 rounded-lg border border-[#ececec] bg-white py-1 shadow-lg"
                onMouseLeave={() => setUserMenuOpen(false)}
              >
                <button
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate("/myProfile");
                  }}
                  className="block w-full px-4 py-2 text-left text-sm hover:bg-[#fee1e3]"
                >
                  Profile
                </button>
                <button
                  onClick={() => {
                    setUserMenuOpen(false);
                    setFeedbackOpen(true);
                  }}
                  className="block w-full px-4 py-2 text-left text-sm hover:bg-[#fee1e3]"
                >
                  Feedback
                </button>
                <button
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate("/support");
                  }}
                  className="block w-full px-4 py-2 text-left text-sm hover:bg-[#fee1e3]"
                >
                  Customer Support
                </button>
                <hr className="my-1 border-[#ececec]" />
                <button
                  onClick={() => {
                    logout();
                    navigate("/login");
                  }}
                  className="block w-full px-4 py-2 text-left text-sm text-[#fc5e6a] hover:bg-[#fee1e3]"
                >
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Body: Collapsible Left Sidebar + Content */}
      <div className="flex min-h-0 flex-1 border-t border-[#ececec]">
        <aside
          style={{ width: collapsed ? 80 : 234 }}
          className="flex shrink-0 flex-col border-r border-[#ececec] bg-white transition-all duration-300"
        >
          {/* Sidebar Search & Toggle */}
          <div className="flex items-center gap-1.5 px-3 py-2.5">
            {!collapsed && (
              <div className="flex flex-1 items-center gap-1.5 rounded-lg border border-[#ececec] bg-[#f8f8fa] px-2.5 py-1.5">
                <span className="material-icons !text-base text-gray-400">search</span>
                <input
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder="Search"
                  className="w-full bg-transparent text-xs outline-none"
                />
              </div>
            )}
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#ececec] text-gray-600 hover:bg-gray-100"
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              <span className="material-icons !text-base">{collapsed ? "chevron_right" : "chevron_left"}</span>
            </button>
          </div>
          <hr className="border-[#ececec]" />

          <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-0.5">
            {filteredItems.map((item) => {
              const isOpen = !!openGroups[item.key] || Boolean(q);
              return (
                <React.Fragment key={item.key}>
                  {item.group && !collapsed && (
                    <div className="pt-3 pb-1 px-2 text-[11px] font-bold tracking-wider text-gray-400">
                      {item.group}
                    </div>
                  )}
                  {item.group && collapsed && <hr className="my-2 border-[#ececec]" />}

                  {item.action === "logout" ? (
                    <button
                      onClick={() => {
                        logout();
                        navigate("/login");
                      }}
                      className="sidebar-item flex w-full items-center gap-2.5 text-sm font-medium"
                    >
                      <span className="material-icons-outlined shrink-0">{item.icon}</span>
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  ) : item.to ? (
                    <NavLink
                      to={item.to}
                      className={({ isActive }) =>
                        `sidebar-item flex items-center gap-2.5 text-sm font-medium ${isActive ? "active" : ""}`
                      }
                    >
                      <span className="material-icons-outlined shrink-0">{item.icon}</span>
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  ) : (
                    <div>
                      <button
                        onClick={() =>
                          collapsed
                            ? setCollapsed(false)
                            : setOpenGroups((p) => ({ ...p, [item.key]: !p[item.key] }))
                        }
                        className="sidebar-item flex w-full items-center justify-between text-sm font-medium"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="material-icons-outlined shrink-0">{item.icon}</span>
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </div>
                        {!collapsed && (
                          <div className="flex items-center gap-1.5">
                            {Boolean(item.badge && item.badge > 0) && (
                              <span className="rounded-full bg-[#007aff] px-1.5 py-0.2 text-[11px] font-bold text-white">
                                {item.badge}
                              </span>
                            )}
                            <span className="material-icons !text-base text-gray-400">
                              {isOpen ? "expand_less" : "expand_more"}
                            </span>
                          </div>
                        )}
                      </button>

                      {!collapsed && isOpen && item.children && (
                        <div className="ml-6 mt-0.5 space-y-0.5 border-l border-[#ececec] pl-2.5">
                          {item.children.map((sub) => (
                            <NavLink
                              key={sub.to}
                              to={sub.to}
                              className={({ isActive }) =>
                                `sidebar-item flex items-center justify-between text-[13px] ${isActive ? "active" : ""}`
                              }
                            >
                              <span className="truncate">{sub.label}</span>
                              {Boolean(sub.badge && sub.badge > 0) && (
                                <span className="rounded-full bg-[#007aff] px-1.5 text-[11px] font-bold text-white">
                                  {sub.badge}
                                </span>
                              )}
                            </NavLink>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto p-5">
          <Outlet />
        </main>
      </div>

      {/* Notifications Modal */}
      <Modal open={notifOpen} title="Notifications" onClose={() => setNotifOpen(false)}>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex gap-2">
            {(["User", "Client", "Tasks"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setNotifTab(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  notifTab === tab ? "bg-[#fc5e6a] text-white" : "bg-[#f3f3f3] text-gray-700"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <button
            onClick={async () => {
              await api("/coreapi/crm/notifications", { method: "PATCH" });
              setNotifications((n) => n.map((x) => ({ ...x, isRead: true })));
              await refreshUnreads();
            }}
            className="text-xs font-semibold text-[#007aff] hover:underline"
          >
            Mark all read
          </button>
        </div>
        <div className="space-y-2">
          {notifications
            .filter((n) => n.category === notifTab)
            .map((n) => (
              <div
                key={n.id}
                onClick={() => {
                  setNotifOpen(false);
                  navigate(n.link || "/dashboard");
                }}
                className={`cursor-pointer rounded-lg border p-3 ${
                  n.isRead ? "border-[#ececec] bg-white" : "border-[#fc5e6a]/40 bg-[#fee1e3]/30"
                }`}
              >
                <div className="text-sm font-semibold">{n.title}</div>
                <div className="text-xs text-gray-600">{n.body}</div>
              </div>
            ))}
        </div>
      </Modal>

      {/* Announcements Modal */}
      <Modal open={announceOpen} title="Latest Announcements" onClose={() => setAnnounceOpen(false)}>
        <div className="space-y-3">
          {announcements.map((a) => (
            <div key={a.id} className="rounded-lg border border-[#ececec] p-4">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-[#1d1b20]">{a.title}</h4>
                <span className="text-xs text-gray-400">{a.publishedAt}</span>
              </div>
              <p className="mt-1 text-sm text-gray-600">{a.summary}</p>
            </div>
          ))}
        </div>
      </Modal>

      {/* Smart AI by Daizy Modal */}
      <Modal open={daizyOpen} title="Smart Actions by Daizy" onClose={() => setDaizyOpen(false)}>
        <p className="text-sm text-gray-600">
          Type an action. I have learned to do lead, projects and task actions.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            "Create task Finalize ceiling layout",
            "Add lead Priya Kulkarni +919820011223",
            "Create project Baner Skyview 3BHK",
            "Summarize pipeline"
          ].map((chip) => (
            <button
              key={chip}
              onClick={() => {
                setDaizyPrompt(chip);
                runDaizy(chip);
              }}
              className="rounded-full bg-[#f3f3f3] px-3 py-1 text-xs font-medium hover:bg-[#fee1e3] hover:text-[#fc5e6a]"
            >
              {chip}
            </button>
          ))}
        </div>
        <textarea
          value={daizyPrompt}
          onChange={(e) => setDaizyPrompt(e.target.value)}
          rows={3}
          placeholder="Ask Daizy..."
          className="mt-3 w-full rounded-lg border border-[#ececec] p-3 text-sm outline-none focus:border-[#fc5e6a]"
        />
        <div className="mt-3 flex justify-end">
          <button disabled={daizyBusy} onClick={() => runDaizy()} className="btn-primary px-5 py-2 text-sm">
            {daizyBusy ? "Working..." : "Send"}
          </button>
        </div>
        {daizyReply && (
          <div className="mt-4 rounded-lg bg-[#f3f3f3] p-3 text-sm text-[#1d1b20]">{daizyReply}</div>
        )}
      </Modal>

      {/* Global Create New Task Modal */}
      <Modal open={newTaskOpen} title="Create New Task" onClose={() => setNewTaskOpen(false)}>
        <form onSubmit={submitQuickTask} className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-gray-600">Enter Task Name *</label>
            <input
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
              placeholder="e.g. Confirm modular wardrobe laminate"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-gray-600">Priority</label>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
              >
                {["Critical", "High", "Medium", "Low"].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Due Date</label>
              <input
                type="date"
                value={taskDueDate}
                onChange={(e) => setTaskDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600">Description</label>
            <textarea
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-lg border border-[#ececec] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewTaskOpen(false)} className="rounded-lg px-4 py-2 text-sm hover:bg-gray-100">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-sm">
              Create Task
            </button>
          </div>
        </form>
      </Modal>

      {/* Feedback Modal */}
      <Modal open={feedbackOpen} title="Send Feedback" onClose={() => setFeedbackOpen(false)}>
        <textarea
          value={feedbackText}
          onChange={(e) => setFeedbackText(e.target.value)}
          rows={4}
          placeholder="Tell us how we can improve one.hzylo..."
          className="w-full rounded-lg border border-[#ececec] p-3 text-sm"
        />
        <div className="mt-3 flex justify-end">
          <button
            onClick={() => {
              setFeedbackText("");
              setFeedbackOpen(false);
            }}
            className="btn-primary px-5 py-2 text-sm"
          >
            Submit Feedback
          </button>
        </div>
      </Modal>
    </div>
  );
}
