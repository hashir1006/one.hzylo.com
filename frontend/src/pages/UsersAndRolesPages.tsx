import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Modal, StatusBadge } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

type TabKey = "active" | "managers" | "roles" | "groups" | "deactivated";
type ActivityFilter = "all" | "active_today" | "inactive_today" | "inactive_7" | "inactive_30" | "never";

interface UserRecord {
  id: number;
  name: string;
  email: string;
  phone?: string;
  dob?: string;
  roleName: string;
  isGlobalRole?: boolean;
  managerId?: number | null;
  managerName?: string;
  isActive: boolean;
  lastActiveAt?: string | null;
}

interface RoleRecord {
  id: number;
  name: string;
  description?: string;
  permissions?: string[];
  isGlobal?: boolean;
  is_global?: boolean;
  isSystem?: boolean;
  userCount?: number;
}

interface GroupRecord {
  id: number;
  name: string;
  memberIds: number[];
}

interface LicenseInfo {
  purchasedLicenses?: number;
  activeUsers?: number;
  unusedLicenses?: number;
}

interface PermissionItem {
  key: string;
  label: string;
  description?: string;
}

interface PermissionSubGroup {
  name: string;
  permissions: PermissionItem[];
}

interface PermissionModule {
  name: string;
  subGroups: PermissionSubGroup[];
}

const AVATAR_COLORS = ["#fc5e6a", "#007aff", "#34c759", "#f68524", "#c575f0", "#0ea5e9", "#6366f1", "#ec4899"];

function getInitials(name?: string): string {
  if (!name || name === "—") return "—";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getAvatarColor(seed: string | number): string {
  const s = String(seed);
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function UserAvatar({ name, seed, size = "md" }: { name: string; seed?: string | number; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-7 w-7 text-[11px]" : "h-8 w-8 text-xs";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${dim}`}
      style={{ backgroundColor: getAvatarColor(seed ?? name) }}
      title={name}
    >
      {getInitials(name)}
    </span>
  );
}

function getInactiveDays(lastActiveAt?: string | null): number | null {
  if (!lastActiveAt) return null;
  const ts = new Date(lastActiveAt).getTime();
  if (Number.isNaN(ts)) return null;
  return Math.max(0, Math.floor((Date.now() - ts) / 86400000));
}

function formatActivityTime(lastActiveAt?: string | null): string {
  if (!lastActiveAt) return "Never logged in";
  const d = new Date(lastActiveAt);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function ActivityBadge({ lastActiveAt }: { lastActiveAt?: string | null }) {
  const days = getInactiveDays(lastActiveAt);
  if (days === null) {
    return (
      <div>
        <StatusBadge label="Never Logged In" color="#f3f4f6" />
        <div className="mt-0.5 text-[11px] text-gray-400">Never logged in</div>
      </div>
    );
  }
  if (days === 0) {
    return (
      <div>
        <span className="inline-flex items-center rounded-full bg-[#dcfce7] px-2.5 py-0.5 text-xs font-medium text-[#15803d]">
          Active Today
        </span>
        <div className="mt-0.5 text-[11px] text-gray-400">{formatActivityTime(lastActiveAt)}</div>
      </div>
    );
  }
  const colorClass = days > 7 ? "bg-[#fee2e2] text-[#b91c1c]" : "bg-[#fef3c7] text-[#b45309]";
  return (
    <div>
      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${colorClass}`}>
        Inactive since {days} day(s)
      </span>
      <div className="mt-0.5 text-[11px] text-gray-400">{formatActivityTime(lastActiveAt)}</div>
    </div>
  );
}

function EmptyState({ title, subtitle, onReset }: { title: string; subtitle: string; onReset?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#f3f3f3] text-gray-400">
        <span className="material-icons !text-3xl">person_search</span>
      </div>
      <div className="text-sm font-semibold text-[#1d1b20]">{title}</div>
      <div className="mt-1 text-xs text-gray-500">{subtitle}</div>
      {onReset && (
        <button onClick={onReset} className="btn-outline-primary mt-4 px-3.5 py-1.5 text-xs">
          Reset Filters
        </button>
      )}
    </div>
  );
}

const VALID_TABS: TabKey[] = ["active", "managers", "roles", "groups", "deactivated"];

export function UsersPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const canEditUsers = can("users.add_edit");
  const canManageRoles = can("users.role_management");
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") as TabKey | null;
  const tab: TabKey = rawTab && VALID_TABS.includes(rawTab) ? rawTab : "active";

  const [license, setLicense] = useState<LicenseInfo>({});
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [expandedManagers, setExpandedManagers] = useState<Record<number, boolean>>({});
  const [customRolesOpen, setCustomRolesOpen] = useState(true);
  const [globalRolesOpen, setGlobalRolesOpen] = useState(true);

  // Modals
  const [buyModalOpen, setBuyModalOpen] = useState(false);
  const [buyCount, setBuyCount] = useState(5);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [userForm, setUserForm] = useState({
    name: "",
    email: "",
    phone: "",
    dob: "",
    role_name: "Sales",
    manager_id: "" as string,
    password: ""
  });
  const [resetUser, setResetUser] = useState<UserRecord | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<GroupRecord | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupMemberIds, setGroupMemberIds] = useState<number[]>([]);
  const [groupMemberSearch, setGroupMemberSearch] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [lic, us, rl, gr] = await Promise.all([
        api<LicenseInfo>("/crmapi/accountLicense"),
        api<UserRecord[]>("/crmapi/getAllUsers"),
        api<RoleRecord[]>("/crmapi/getAllRoles"),
        api<GroupRecord[]>("/crmapi/groups")
      ]);
      setLicense(lic || {});
      setUsers(us || []);
      setRoles(rl || []);
      setGroups(gr || []);
    } catch (e: any) {
      setError(e?.message || "Failed to load users and roles");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const closeMenu = () => setOpenMenuId(null);
    window.addEventListener("click", closeMenu);
    return () => window.removeEventListener("click", closeMenu);
  }, []);

  const setTab = (next: TabKey) => {
    setSearch("");
    setSearchParams({ tab: next });
  };

  const activeUsers = useMemo(() => users.filter((u) => u.isActive), [users]);
  const deactivatedUsers = useMemo(() => users.filter((u) => !u.isActive), [users]);
  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const filterCounts = useMemo(() => {
    let activeToday = 0;
    let inactiveToday = 0;
    let inactive7 = 0;
    let inactive30 = 0;
    let never = 0;
    for (const u of activeUsers) {
      const d = getInactiveDays(u.lastActiveAt);
      if (d === null) never++;
      else if (d === 0) activeToday++;
      else {
        inactiveToday++;
        if (d > 7) inactive7++;
        if (d > 30) inactive30++;
      }
    }
    return { all: activeUsers.length, activeToday, inactiveToday, inactive7, inactive30, never };
  }, [activeUsers]);

  const filteredActiveUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeUsers.filter((u) => {
      if (q && !u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q) && !(u.phone || "").includes(q)) {
        return false;
      }
      if (roleFilter !== "all" && u.roleName !== roleFilter) return false;
      const d = getInactiveDays(u.lastActiveAt);
      if (activityFilter === "active_today") return d === 0;
      if (activityFilter === "inactive_today") return d !== null && d >= 1;
      if (activityFilter === "inactive_7") return d !== null && d > 7;
      if (activityFilter === "inactive_30") return d !== null && d > 30;
      if (activityFilter === "never") return d === null;
      return true;
    });
  }, [activeUsers, search, roleFilter, activityFilter]);

  const managerGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byManager = new Map<number, UserRecord[]>();
    for (const u of activeUsers) {
      if (u.managerId) {
        const list = byManager.get(u.managerId) || [];
        list.push(u);
        byManager.set(u.managerId, list);
      }
    }
    const items: { manager: UserRecord; reportees: UserRecord[] }[] = [];
    for (const [mId, reportees] of byManager.entries()) {
      const manager = userMap.get(mId);
      if (!manager) continue;
      if (!q) {
        items.push({ manager, reportees });
      } else {
        const managerMatch = manager.name.toLowerCase().includes(q) || manager.email.toLowerCase().includes(q);
        const filteredReportees = reportees.filter(
          (r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
        );
        if (managerMatch) items.push({ manager, reportees });
        else if (filteredReportees.length > 0) items.push({ manager, reportees: filteredReportees });
      }
    }
    return items.sort((a, b) => a.manager.name.localeCompare(b.manager.name));
  }, [activeUsers, userMap, search]);

  const roleUserCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const u of users) counts[u.roleName] = (counts[u.roleName] || 0) + 1;
    return counts;
  }, [users]);

  const { customRoles, globalRoles } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = roles.filter(
      (r) => !q || r.name.toLowerCase().includes(q) || (r.description || "").toLowerCase().includes(q)
    );
    const custom: RoleRecord[] = [];
    const global: RoleRecord[] = [];
    for (const r of filtered) {
      if (r.isGlobal || r.is_global || r.isSystem) global.push(r);
      else custom.push(r);
    }
    return { customRoles: custom, globalRoles: global };
  }, [roles, search]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.filter((g) => !q || g.name.toLowerCase().includes(q));
  }, [groups, search]);

  const filteredDeactivated = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deactivatedUsers.filter(
      (u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [deactivatedUsers, search]);

  const openCreateUser = () => {
    setEditingUser(null);
    setUserForm({
      name: "",
      email: "",
      phone: "",
      dob: "",
      role_name: roles[0]?.name || "Sales",
      manager_id: activeUsers[0] ? String(activeUsers[0].id) : "",
      password: ""
    });
    setUserModalOpen(true);
  };

  const openEditUser = (u: UserRecord) => {
    setEditingUser(u);
    setUserForm({
      name: u.name,
      email: u.email,
      phone: u.phone || "",
      dob: u.dob || "",
      role_name: u.roleName,
      manager_id: u.managerId ? String(u.managerId) : "",
      password: ""
    });
    setUserModalOpen(true);
  };

  const submitUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, any> = {
        name: userForm.name.trim(),
        email: userForm.email.trim(),
        phone: userForm.phone.trim(),
        dob: userForm.dob.trim(),
        role_name: userForm.role_name,
        manager_id: userForm.manager_id ? Number(userForm.manager_id) : null
      };
      if (editingUser) {
        await api(`/crmapi/users/${editingUser.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        if (userForm.password) payload.password = userForm.password;
        await api("/crmapi/users", { method: "POST", body: JSON.stringify(payload) });
      }
      setUserModalOpen(false);
      await load();
    } catch (err: any) {
      alert(err?.message || "Failed to save user");
    } finally {
      setSaving(false);
    }
  };

  const toggleUserActive = async (u: UserRecord) => {
    try {
      await api(`/crmapi/users/${u.id}/toggle`, { method: "PATCH" });
      await load();
    } catch (err: any) {
      alert(err?.message || "Failed to update user status");
    }
  };

  const submitResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setSaving(true);
    try {
      await api(`/crmapi/users/${resetUser.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ new_password: newPassword })
      });
      setResetUser(null);
      setNewPassword("");
    } catch (err: any) {
      alert(err?.message || "Failed to reset password");
    } finally {
      setSaving(false);
    }
  };

  const submitBuyLicenses = async () => {
    setSaving(true);
    try {
      await api(`/crmapi/users/buy-licenses?count=${buyCount}`, { method: "POST" });
      setBuyModalOpen(false);
      await load();
    } catch (err: any) {
      alert(err?.message || "Failed to purchase licenses");
    } finally {
      setSaving(false);
    }
  };

  const deleteRole = async (r: RoleRecord) => {
    if (!window.confirm(`Delete role "${r.name}"?`)) return;
    try {
      await api(`/crmapi/roles/${r.id}`, { method: "DELETE" });
      await load();
    } catch (err: any) {
      alert(err?.message || "Failed to delete role");
    }
  };

  const openCreateGroup = () => {
    setEditingGroup(null);
    setGroupName("");
    setGroupMemberIds([]);
    setGroupMemberSearch("");
    setGroupModalOpen(true);
  };

  const openEditGroup = (g: GroupRecord) => {
    setEditingGroup(g);
    setGroupName(g.name);
    setGroupMemberIds(g.memberIds || []);
    setGroupMemberSearch("");
    setGroupModalOpen(true);
  };

  const submitGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { name: groupName.trim(), member_ids: groupMemberIds };
      if (editingGroup) {
        await api(`/crmapi/groups/${editingGroup.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await api("/crmapi/groups", { method: "POST", body: JSON.stringify(payload) });
      }
      setGroupModalOpen(false);
      await load();
    } catch (err: any) {
      alert(err?.message || "Failed to save group");
    } finally {
      setSaving(false);
    }
  };

  const deleteGroup = async (g: GroupRecord) => {
    if (!window.confirm(`Delete group "${g.name}"?`)) return;
    try {
      await api(`/crmapi/groups/${g.id}`, { method: "DELETE" });
      await load();
    } catch (err: any) {
      alert(err?.message || "Failed to delete group");
    }
  };

  const searchPlaceholder =
    tab === "roles" ? "Search Roles" : tab === "groups" ? "Search Groups" : tab === "managers" ? "Search Managers" : "Search Users";

  const purchased = license.purchasedLicenses ?? 0;
  const activeCount = license.activeUsers ?? activeUsers.length;
  const unused = license.unusedLicenses ?? Math.max(0, purchased - activeCount);

  const tabs: { key: TabKey; label: string; icon: string }[] = [
    { key: "active", label: "Active", icon: "person" },
    { key: "managers", label: "Managers", icon: "manage_accounts" },
    { key: "roles", label: "Roles", icon: "admin_panel_settings" },
    { key: "groups", label: "Groups", icon: "groups" },
    { key: "deactivated", label: "Deactivated", icon: "person_off" }
  ];

  const quickFilters: { key: ActivityFilter; label: string; count: number }[] = [
    { key: "all", label: "All Users", count: filterCounts.all },
    { key: "active_today", label: "Active Today", count: filterCounts.activeToday },
    { key: "inactive_today", label: "Inactive Today", count: filterCounts.inactiveToday },
    { key: "inactive_7", label: "Inactive > 7 Days", count: filterCounts.inactive7 },
    { key: "inactive_30", label: "Inactive > 30 Days", count: filterCounts.inactive30 },
    { key: "never", label: "Never Logged In", count: filterCounts.never }
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-bold text-[#1d1b20]">Users</h1>
          <span className="inline-flex items-center rounded-full bg-[#f3f3f3] px-3 py-1 text-xs font-medium text-[#1d1b20]">
            Purchased Licenses <strong className="ml-1">{purchased}</strong>
          </span>
          {tab === "active" && (
            <>
              <span className="inline-flex items-center rounded-full bg-[#dcfce7] px-3 py-1 text-xs font-medium text-[#15803d]">
                Active <strong className="ml-1">{activeCount}</strong>
              </span>
              <span className="inline-flex items-center rounded-full bg-[#fef3c7] px-3 py-1 text-xs font-medium text-[#b45309]">
                Unused <strong className="ml-1">{String(unused).padStart(2, "0")}</strong>
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <span className="material-icons pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 !text-base text-gray-400">
              search
            </span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-52 rounded-lg border border-[#ececec] bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#fc5e6a] focus:outline-none"
            />
          </div>
          {canEditUsers && (
            <button onClick={() => setBuyModalOpen(true)} className="btn-outline-primary px-3 py-1.5 text-xs">
              Buy Users
            </button>
          )}
          {tab === "roles" ? (
            canManageRoles && (
              <button onClick={() => navigate("/addRole?mode=create")} className="btn-primary px-3.5 py-1.5 text-xs">
                + New Role
              </button>
            )
          ) : tab === "groups" ? (
            canEditUsers && (
              <button onClick={openCreateGroup} className="btn-primary px-3.5 py-1.5 text-xs">
                + New Group
              </button>
            )
          ) : (
            canEditUsers && (
              <button onClick={openCreateUser} className="btn-primary px-3.5 py-1.5 text-xs">
                + Add New User
              </button>
            )
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-6 border-b border-[#ececec] bg-white px-4 rounded-t-xl">
        {tabs.map((t) => {
          const isActive = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 border-b-2 py-3 text-xs font-semibold transition-colors ${
                isActive ? "border-[#fc5e6a] text-[#fc5e6a]" : "border-transparent text-gray-500 hover:text-[#1d1b20]"
              }`}
            >
              <span className="material-icons !text-[17px]">{t.icon}</span>
              {t.label}
            </button>
          );
        })}
      </div>

      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      {loading ? (
        <div className="card-surface p-10 text-center text-xs text-gray-500">Loading users &amp; roles...</div>
      ) : tab === "active" ? (
        <div className="space-y-3">
          {/* Quick Filters */}
          <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {quickFilters.map((f) => {
                const selected = activityFilter === f.key;
                return (
                  <button
                    key={f.key}
                    onClick={() => setActivityFilter(f.key)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      selected
                        ? "bg-[#fc5e6a] text-white"
                        : "bg-[#f3f3f3] text-[#1d1b20] hover:bg-[#fee1e3] hover:text-[#fc5e6a]"
                    }`}
                  >
                    {f.label} ({f.count})
                  </button>
                );
              })}
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-lg border border-[#ececec] bg-white px-3 py-1.5 text-xs text-[#1d1b20]"
            >
              <option value="all">All Roles</option>
              {roles.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="card-surface overflow-visible text-xs">
            {filteredActiveUsers.length === 0 ? (
              <EmptyState
                title="No matching users found"
                subtitle="Try clearing your search or selecting a different activity filter."
                onReset={() => {
                  setSearch("");
                  setActivityFilter("all");
                  setRoleFilter("all");
                }}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b bg-[#f8f8fa] text-[11px] uppercase text-gray-500">
                    <tr>
                      <th className="px-4 py-3">User Name</th>
                      <th className="px-4 py-3">DOB</th>
                      <th className="px-4 py-3">Mobile No.</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Activity</th>
                      <th className="px-4 py-3">Manager</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredActiveUsers.map((u) => (
                      <tr key={u.id} className="border-b last:border-b-0 hover:bg-[#fafafa]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar name={u.name} seed={u.id} />
                            <div>
                              <div className="font-semibold text-[#1d1b20]">{u.name}</div>
                              <div className="text-[11px] text-gray-500">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-gray-600">{u.dob || "—"}</td>
                        <td className="px-4 py-3 text-gray-600">{u.phone || "—"}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge label={u.roleName} color="#E6CFF2" />
                            {u.isGlobalRole && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#e0f2fe] px-2 py-0.5 text-[11px] font-medium text-[#0369a1]">
                                <span className="material-icons !text-[12px]">public</span>
                                Global
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <ActivityBadge lastActiveAt={u.lastActiveAt} />
                        </td>
                        <td className="px-4 py-3">
                          {u.managerName && u.managerName !== "—" ? (
                            <div className="flex items-center gap-1.5" title={u.managerName}>
                              <UserAvatar name={u.managerName} seed={u.managerId || u.managerName} size="sm" />
                              <span className="hidden xl:inline text-gray-600">{u.managerName}</span>
                            </div>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="relative px-4 py-3 text-right">
                          {canEditUsers ? (
                            <>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(openMenuId === u.id ? null : u.id);
                                }}
                                className="rounded-lg p-1 text-gray-500 hover:bg-gray-100"
                                aria-label="User actions"
                              >
                                <span className="material-icons !text-lg">more_vert</span>
                              </button>
                              {openMenuId === u.id && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute right-4 top-10 z-20 w-48 rounded-lg border border-[#ececec] bg-white py-1 text-left shadow-lg"
                                >
                                  <button
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      openEditUser(u);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-xs text-[#1d1b20] hover:bg-[#f8f8fa]"
                                  >
                                    <span className="material-icons !text-sm text-gray-500">edit</span>
                                    Edit User / Assign Manager
                                  </button>
                                  <button
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setResetUser(u);
                                      setNewPassword("");
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-xs text-[#1d1b20] hover:bg-[#f8f8fa]"
                                  >
                                    <span className="material-icons !text-sm text-gray-500">lock_reset</span>
                                    Reset Password
                                  </button>
                                  <button
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      toggleUserActive(u);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-xs text-red-600 hover:bg-red-50"
                                  >
                                    <span className="material-icons !text-sm">person_off</span>
                                    Deactivate
                                  </button>
                                </div>
                              )}
                            </>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : tab === "managers" ? (
        <div className="space-y-3">
          {managerGroups.length === 0 ? (
            <div className="card-surface">
              <EmptyState title="No managers found" subtitle="Assign a manager to users to view reporting hierarchies." />
            </div>
          ) : (
            managerGroups.map(({ manager, reportees }) => {
              const isExpanded = expandedManagers[manager.id] ?? true;
              return (
                <div key={manager.id} className="card-surface overflow-hidden">
                  <button
                    onClick={() => setExpandedManagers((prev) => ({ ...prev, [manager.id]: !isExpanded }))}
                    className="flex w-full items-center justify-between bg-[#fafafa] px-4 py-3 text-left hover:bg-[#f3f3f3]"
                  >
                    <div className="flex items-center gap-3">
                      <UserAvatar name={manager.name} seed={manager.id} />
                      <div>
                        <div className="text-sm font-semibold text-[#1d1b20]">{manager.name}</div>
                        <div className="text-xs text-gray-500">{manager.email}</div>
                      </div>
                      <span className="ml-2 rounded-full bg-[#fee1e3] px-2.5 py-0.5 text-[11px] font-semibold text-[#fc5e6a]">
                        Active Reportees: {reportees.length}
                      </span>
                    </div>
                    <span className="material-icons text-gray-500">{isExpanded ? "expand_less" : "expand_more"}</span>
                  </button>
                  {isExpanded && (
                    <div className="overflow-x-auto border-t border-[#ececec]">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b bg-white text-[11px] uppercase text-gray-400">
                          <tr>
                            <th className="px-4 py-2.5">Reportee</th>
                            <th className="px-4 py-2.5">Role</th>
                            <th className="px-4 py-2.5">Mobile No.</th>
                            <th className="px-4 py-2.5">Activity</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reportees.map((r) => (
                            <tr key={r.id} className="border-b last:border-b-0 hover:bg-[#fafafa]">
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-2">
                                  <UserAvatar name={r.name} seed={r.id} size="sm" />
                                  <div>
                                    <div className="font-medium text-[#1d1b20]">{r.name}</div>
                                    <div className="text-[11px] text-gray-500">{r.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-2.5">
                                <StatusBadge label={r.roleName} color="#E6CFF2" />
                              </td>
                              <td className="px-4 py-2.5 text-gray-600">{r.phone || "—"}</td>
                              <td className="px-4 py-2.5">
                                <ActivityBadge lastActiveAt={r.lastActiveAt} />
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                {canEditUsers ? (
                                  <>
                                    <button
                                      onClick={() => openEditUser(r)}
                                      className="mr-3 font-semibold text-[#007aff] hover:underline"
                                    >
                                      Reassign Manager
                                    </button>
                                    <button
                                      onClick={() => openEditUser(r)}
                                      className="font-semibold text-gray-600 hover:underline"
                                    >
                                      View User
                                    </button>
                                  </>
                                ) : (
                                  <span className="text-gray-300">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : tab === "roles" ? (
        <div className="space-y-4">
          {/* Custom Roles */}
          <div className="card-surface overflow-hidden">
            <button
              onClick={() => setCustomRolesOpen((v) => !v)}
              className="flex w-full items-center justify-between bg-[#fafafa] px-4 py-3 text-left"
            >
              <span className="text-sm font-semibold text-[#1d1b20]">Custom Roles ({customRoles.length})</span>
              <span className="material-icons text-gray-500">{customRolesOpen ? "expand_less" : "expand_more"}</span>
            </button>
            {customRolesOpen && (
              <div className="overflow-x-auto border-t border-[#ececec]">
                {customRoles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-gray-500">No custom roles found.</div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-[#f8f8fa] text-[11px] uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-2.5">Role Name</th>
                        <th className="px-4 py-2.5">Description</th>
                        <th className="px-4 py-2.5">No. of Users</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customRoles.map((r) => (
                        <tr key={r.id} className="border-b last:border-b-0 hover:bg-[#fafafa]">
                          <td className="px-4 py-3 font-semibold text-[#1d1b20]">{r.name}</td>
                          <td className="px-4 py-3 text-gray-600">{r.description || "—"}</td>
                          <td className="px-4 py-3">{r.userCount ?? roleUserCounts[r.name] ?? 0}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => navigate(`/addRole?roleId=${r.id}&mode=view`)}
                                className="rounded p-1 text-gray-500 hover:bg-gray-100"
                                title="View Role"
                              >
                                <span className="material-icons !text-base">visibility</span>
                              </button>
                              {canManageRoles && (
                                <>
                                  <button
                                    onClick={() => navigate(`/addRole?roleId=${r.id}&mode=edit`)}
                                    className="rounded p-1 text-[#007aff] hover:bg-blue-50"
                                    title="Edit Role"
                                  >
                                    <span className="material-icons !text-base">edit</span>
                                  </button>
                                  <button
                                    onClick={() => deleteRole(r)}
                                    className="rounded p-1 text-red-600 hover:bg-red-50"
                                    title="Delete Role"
                                  >
                                    <span className="material-icons !text-base">delete</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>

          {/* Global Roles */}
          <div className="card-surface overflow-hidden">
            <button
              onClick={() => setGlobalRolesOpen((v) => !v)}
              className="flex w-full flex-wrap items-center justify-between gap-2 bg-[#fafafa] px-4 py-3 text-left"
            >
              <span className="text-sm font-semibold text-[#1d1b20]">Global Roles ({globalRoles.length})</span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                  <span className="material-icons !text-sm">lock</span>
                  View only - global roles cannot be edited or deleted
                </span>
                <span className="material-icons text-gray-500">{globalRolesOpen ? "expand_less" : "expand_more"}</span>
              </div>
            </button>
            {globalRolesOpen && (
              <div className="overflow-x-auto border-t border-[#ececec]">
                {globalRoles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-gray-500">No global roles found.</div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-[#f8f8fa] text-[11px] uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-2.5">Role Name</th>
                        <th className="px-4 py-2.5">Description</th>
                        <th className="px-4 py-2.5">No. of Users</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {globalRoles.map((r) => (
                        <tr key={r.id} className="border-b last:border-b-0 hover:bg-[#fafafa]">
                          <td className="px-4 py-3 font-semibold text-[#1d1b20]">{r.name}</td>
                          <td className="px-4 py-3 text-gray-600">{r.description || "—"}</td>
                          <td className="px-4 py-3">{r.userCount ?? roleUserCounts[r.name] ?? 0}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => navigate(`/addRole?roleId=${r.id}&mode=view`)}
                              className="rounded p-1 text-gray-500 hover:bg-gray-100"
                              title="View Role"
                            >
                              <span className="material-icons !text-base">visibility</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      ) : tab === "groups" ? (
        <div className="card-surface overflow-hidden text-xs">
          {filteredGroups.length === 0 ? (
            <EmptyState title="No groups found" subtitle="Create a group to organize users into teams." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b bg-[#f8f8fa] text-[11px] uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Group Name</th>
                    <th className="px-4 py-3">Members</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGroups.map((g) => {
                    const members = (g.memberIds || []).map((id) => userMap.get(id)).filter(Boolean) as UserRecord[];
                    return (
                      <tr key={g.id} className="border-b last:border-b-0 hover:bg-[#fafafa]">
                        <td className="px-4 py-3 font-semibold text-[#1d1b20]">{g.name}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="flex -space-x-2">
                              {members.slice(0, 4).map((m) => (
                                <UserAvatar key={m.id} name={m.name} seed={m.id} size="sm" />
                              ))}
                            </div>
                            <span className="text-gray-600">
                              {g.memberIds.length} {g.memberIds.length === 1 ? "member" : "members"}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canEditUsers ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => openEditGroup(g)}
                                className="rounded p-1 text-[#007aff] hover:bg-blue-50"
                                title="Edit Group"
                              >
                                <span className="material-icons !text-base">edit</span>
                              </button>
                              <button
                                onClick={() => deleteGroup(g)}
                                className="rounded p-1 text-red-600 hover:bg-red-50"
                                title="Delete Group"
                              >
                                <span className="material-icons !text-base">delete</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Deactivated tab */
        <div className="card-surface overflow-hidden text-xs">
          {filteredDeactivated.length === 0 ? (
            <EmptyState title="No deactivated users" subtitle="All users are currently active." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b bg-[#f8f8fa] text-[11px] uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3">User Name</th>
                    <th className="px-4 py-3">DOB</th>
                    <th className="px-4 py-3">Mobile No.</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Manager</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDeactivated.map((u) => (
                    <tr key={u.id} className="border-b last:border-b-0 hover:bg-[#fafafa]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar name={u.name} seed={u.id} />
                          <div>
                            <div className="font-semibold text-[#1d1b20]">{u.name}</div>
                            <div className="text-[11px] text-gray-500">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{u.dob || "—"}</td>
                      <td className="px-4 py-3 text-gray-600">{u.phone || "—"}</td>
                      <td className="px-4 py-3">
                        <StatusBadge label={u.roleName} color="#E6CFF2" />
                      </td>
                      <td className="px-4 py-3 text-gray-600">{u.managerName || "—"}</td>
                      <td className="px-4 py-3 text-right">
                        {canEditUsers ? (
                          <button
                            onClick={() => toggleUserActive(u)}
                            className="btn-outline-primary px-3 py-1 text-xs"
                          >
                            Activate
                          </button>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Buy Licenses Modal */}
      <Modal open={buyModalOpen} title="Buy User Licenses" onClose={() => setBuyModalOpen(false)} widthClass="max-w-md">
        <div className="space-y-4 text-xs">
          <p className="text-gray-600">Select how many additional user licenses you want to add to your organization.</p>
          <div className="grid grid-cols-3 gap-2">
            {[1, 5, 10].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setBuyCount(n)}
                className={`rounded-lg border py-2.5 font-semibold ${
                  buyCount === n ? "border-[#fc5e6a] bg-[#fee1e3] text-[#fc5e6a]" : "border-[#ececec] bg-white"
                }`}
              >
                +{n} {n === 1 ? "License" : "Licenses"}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setBuyModalOpen(false)} className="rounded-lg border px-4 py-2 font-semibold">
              Cancel
            </button>
            <button onClick={submitBuyLicenses} disabled={saving} className="btn-primary px-4 py-2">
              {saving ? "Purchasing..." : `Buy +${buyCount} Licenses`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Add / Edit User Modal */}
      <Modal
        open={userModalOpen}
        title={editingUser ? "Edit User" : "Add New User"}
        onClose={() => setUserModalOpen(false)}
      >
        <form onSubmit={submitUser} className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-gray-700">Full Name *</label>
              <input
                required
                value={userForm.name}
                onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                placeholder="Full Name"
                className="w-full rounded-lg border border-[#ececec] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-gray-700">Email *</label>
              <input
                required
                type="email"
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                placeholder="email@company.com"
                className="w-full rounded-lg border border-[#ececec] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-gray-700">Mobile No.</label>
              <input
                value={userForm.phone}
                onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                placeholder="+91 9876543210"
                className="w-full rounded-lg border border-[#ececec] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-gray-700">DOB</label>
              <input
                type="date"
                value={userForm.dob}
                onChange={(e) => setUserForm({ ...userForm, dob: e.target.value })}
                className="w-full rounded-lg border border-[#ececec] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-gray-700">Role</label>
              <select
                value={userForm.role_name}
                onChange={(e) => setUserForm({ ...userForm, role_name: e.target.value })}
                className="w-full rounded-lg border border-[#ececec] px-3 py-2"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-gray-700">Manager</label>
              <select
                value={userForm.manager_id}
                onChange={(e) => setUserForm({ ...userForm, manager_id: e.target.value })}
                className="w-full rounded-lg border border-[#ececec] px-3 py-2"
              >
                <option value="">None</option>
                {activeUsers
                  .filter((u) => !editingUser || u.id !== editingUser.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          {!editingUser && (
            <div>
              <label className="mb-1 block font-medium text-gray-700">Password</label>
              <input
                type="password"
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                placeholder="Leave blank for default password"
                className="w-full rounded-lg border border-[#ececec] px-3 py-2"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUserModalOpen(false)} className="rounded-lg border px-4 py-2 font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-5 py-2">
              {saving ? "Saving..." : editingUser ? "Save Changes" : "Create User"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetUser)}
        title={`Reset Password — ${resetUser?.name || ""}`}
        onClose={() => setResetUser(null)}
        widthClass="max-w-md"
      >
        <form onSubmit={submitResetPassword} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-gray-700">New Password *</label>
            <input
              required
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password (min 6 chars)"
              className="w-full rounded-lg border border-[#ececec] px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setResetUser(null)} className="rounded-lg border px-4 py-2 font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-4 py-2">
              {saving ? "Resetting..." : "Reset Password"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Group Modal */}
      <Modal
        open={groupModalOpen}
        title={editingGroup ? "Edit Group" : "Create New Group"}
        onClose={() => setGroupModalOpen(false)}
      >
        <form onSubmit={submitGroup} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-gray-700">Group Name *</label>
            <input
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="e.g. North Sales Team"
              className="w-full rounded-lg border border-[#ececec] px-3 py-2"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-medium text-gray-700">Members ({groupMemberIds.length} selected)</label>
              <input
                value={groupMemberSearch}
                onChange={(e) => setGroupMemberSearch(e.target.value)}
                placeholder="Filter users..."
                className="w-44 rounded border border-[#ececec] px-2 py-1 text-[11px]"
              />
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-[#ececec] p-2">
              {activeUsers
                .filter(
                  (u) =>
                    !groupMemberSearch.trim() ||
                    u.name.toLowerCase().includes(groupMemberSearch.toLowerCase()) ||
                    u.email.toLowerCase().includes(groupMemberSearch.toLowerCase())
                )
                .map((u) => {
                  const checked = groupMemberIds.includes(u.id);
                  return (
                    <label key={u.id} className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 hover:bg-[#f8f8fa]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setGroupMemberIds((prev) =>
                            checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                          )
                        }
                        className="accent-[#fc5e6a]"
                      />
                      <UserAvatar name={u.name} seed={u.id} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-[#1d1b20]">{u.name}</div>
                        <div className="truncate text-[11px] text-gray-400">{u.roleName}</div>
                      </div>
                    </label>
                  );
                })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGroupModalOpen(false)} className="rounded-lg border px-4 py-2 font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-4 py-2">
              {saving ? "Saving..." : editingGroup ? "Save Group" : "Create Group"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function normalizeCatalog(raw: any): PermissionModule[] {
  const list = Array.isArray(raw) ? raw : raw?.modules || [];
  return list.map((m: any) => {
    const subRaw = m.subGroups || m.groups || m.sections;
    const subGroups: PermissionSubGroup[] = Array.isArray(subRaw)
      ? subRaw.map((sg: any) => ({
          name: sg.name || sg.label || "General",
          permissions: (sg.permissions || []).map((p: any) =>
            typeof p === "string" ? { key: p, label: p } : { key: p.key || p.id, label: p.label || p.name || p.key, description: p.description }
          )
        }))
      : [
          {
            name: "General",
            permissions: (m.permissions || []).map((p: any) =>
              typeof p === "string" ? { key: p, label: p } : { key: p.key || p.id, label: p.label || p.name || p.key, description: p.description }
            )
          }
        ];
    return {
      name: m.label || m.name || m.module || "Module",
      subGroups
    };
  });
}

export function AddRolePage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const canManageRoles = can("users.role_management");
  const [searchParams] = useSearchParams();
  const roleId = searchParams.get("roleId");
  const modeParam = searchParams.get("mode");
  const mode: "view" | "edit" | "create" =
    modeParam === "view" || modeParam === "edit" || modeParam === "create"
      ? modeParam
      : roleId
        ? "view"
        : "create";
  const isView = mode === "view" || !canManageRoles;

  const [catalog, setCatalog] = useState<PermissionModule[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [inheritFrom, setInheritFrom] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [permSearch, setPermSearch] = useState("");
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [catRaw, allRoles] = await Promise.all([
          api<any>("/crmapi/permissionCatalog"),
          api<RoleRecord[]>("/crmapi/getAllRoles")
        ]);
        if (!active) return;
        const norm = normalizeCatalog(catRaw);
        setCatalog(norm);
        setRoles(allRoles || []);
        const initExpanded: Record<string, boolean> = {};
        norm.forEach((m) => {
          initExpanded[m.name] = true;
        });
        setExpandedModules(initExpanded);

        if (roleId) {
          const found = (allRoles || []).find((r) => String(r.id) === String(roleId));
          if (found) {
            setName(found.name);
            setDescription((found.description || "").slice(0, 155));
            setSelectedPerms(found.permissions || []);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [roleId]);

  const allCatalogKeys = useMemo(
    () => catalog.flatMap((m) => m.subGroups.flatMap((sg) => sg.permissions.map((p) => p.key))),
    [catalog]
  );

  // Expand wildcard "all" into concrete keys when reading/toggling
  const effectivePermSet = useMemo(() => {
    if (selectedPerms.includes("all")) return new Set(allCatalogKeys);
    return new Set(selectedPerms);
  }, [selectedPerms, allCatalogKeys]);

  const togglePermission = (key: string) => {
    if (isView) return;
    const next = new Set(effectivePermSet);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelectedPerms(Array.from(next));
  };

  const toggleModuleAll = (mod: PermissionModule) => {
    if (isView) return;
    const keys = mod.subGroups.flatMap((sg) => sg.permissions.map((p) => p.key));
    const allChecked = keys.length > 0 && keys.every((k) => effectivePermSet.has(k));
    const next = new Set(effectivePermSet);
    if (allChecked) keys.forEach((k) => next.delete(k));
    else keys.forEach((k) => next.add(k));
    setSelectedPerms(Array.from(next));
  };

  const handleInheritChange = (sourceRoleId: string) => {
    setInheritFrom(sourceRoleId);
    const src = roles.find((r) => String(r.id) === sourceRoleId);
    if (src) setSelectedPerms([...(src.permissions || [])]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isView) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim().slice(0, 155),
        permissions: Array.from(effectivePermSet)
      };
      if (mode === "edit" && roleId) {
        await api(`/crmapi/roles/${roleId}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await api("/crmapi/roles", { method: "POST", body: JSON.stringify(payload) });
      }
      navigate("/userActivation?tab=roles");
    } catch (err: any) {
      alert(err?.message || "Failed to save role");
    } finally {
      setSaving(false);
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return catalog;
    return catalog
      .map((m) => {
        const modMatch = m.name.toLowerCase().includes(q);
        const subGroups = m.subGroups
          .map((sg) => {
            const sgMatch = sg.name.toLowerCase().includes(q);
            const permissions = sg.permissions.filter(
              (p) => modMatch || sgMatch || p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q)
            );
            return { ...sg, permissions };
          })
          .filter((sg) => sg.permissions.length > 0);
        return { ...m, subGroups };
      })
      .filter((m) => m.subGroups.length > 0);
  }, [catalog, permSearch]);

  const titleLabel = mode === "view" ? "View Role" : mode === "edit" ? "Edit Role" : "New Role";

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate("/userActivation?tab=roles")}
          className="inline-flex items-center gap-1.5 text-lg font-bold text-[#1d1b20] hover:text-[#fc5e6a]"
        >
          <span className="material-icons">chevron_left</span>
          {titleLabel}
        </button>
        {!isView && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/userActivation?tab=roles")}
              className="rounded-lg border border-[#ececec] bg-white px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving || !name.trim()} className="btn-primary px-5 py-2 text-xs">
              {saving ? "Saving..." : "Save Role"}
            </button>
          </div>
        )}
      </div>

      {/* Role Details */}
      <div className="card-surface grid gap-4 p-5 text-xs md:grid-cols-3">
        <div>
          <label className="mb-1 block font-medium text-gray-700">Role Name *</label>
          <input
            required
            disabled={isView}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Senior Designer"
            className="w-full rounded-lg border border-[#ececec] px-3 py-2 disabled:bg-[#f8f8fa]"
          />
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="font-medium text-gray-700">Description</label>
            <span className="text-[11px] text-gray-400">({description.length}/155)</span>
          </div>
          <input
            disabled={isView}
            maxLength={155}
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, 155))}
            placeholder="Short description of this role"
            className="w-full rounded-lg border border-[#ececec] px-3 py-2 disabled:bg-[#f8f8fa]"
          />
        </div>
        <div>
          <label className="mb-1 block font-medium text-gray-700">Inherit From</label>
          <select
            disabled={isView}
            value={inheritFrom}
            onChange={(e) => handleInheritChange(e.target.value)}
            className="w-full rounded-lg border border-[#ececec] px-3 py-2 disabled:bg-[#f8f8fa]"
          >
            <option value="">Select role to copy permissions</option>
            {roles
              .filter((r) => String(r.id) !== String(roleId))
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </select>
        </div>
      </div>

      {/* Permissions Header & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-[#1d1b20]">Permissions:</h2>
        <div className="relative">
          <span className="material-icons pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 !text-base text-gray-400">
            search
          </span>
          <input
            value={permSearch}
            onChange={(e) => setPermSearch(e.target.value)}
            placeholder="Search permissions"
            className="w-60 rounded-lg border border-[#ececec] bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#fc5e6a] focus:outline-none"
          />
        </div>
      </div>

      {/* Module Accordions */}
      {loading ? (
        <div className="card-surface p-8 text-center text-xs text-gray-500">Loading permission catalog...</div>
      ) : filteredCatalog.length === 0 ? (
        <div className="card-surface p-8 text-center text-xs text-gray-500">No matching permissions found.</div>
      ) : (
        <div className="space-y-3">
          {filteredCatalog.map((mod) => {
            const modKeys = mod.subGroups.flatMap((sg) => sg.permissions.map((p) => p.key));
            const checkedCount = modKeys.filter((k) => effectivePermSet.has(k)).length;
            const allChecked = modKeys.length > 0 && checkedCount === modKeys.length;
            const isOpen = expandedModules[mod.name] ?? true;

            return (
              <div key={mod.name} className="card-surface overflow-hidden">
                <div
                  onClick={() => setExpandedModules((prev) => ({ ...prev, [mod.name]: !isOpen }))}
                  className="flex cursor-pointer items-center justify-between bg-[#fafafa] px-4 py-3 hover:bg-[#f3f3f3]"
                >
                  <div className="flex items-center gap-2">
                    <span className="material-icons text-gray-500">{isOpen ? "expand_less" : "expand_more"}</span>
                    <span className="text-sm font-semibold text-[#1d1b20]">{mod.name}</span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-gray-500 border border-[#ececec]">
                      {checkedCount}/{modKeys.length}
                    </span>
                  </div>
                  <label
                    onClick={(e) => e.stopPropagation()}
                    className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-gray-700"
                  >
                    <input
                      type="checkbox"
                      disabled={isView}
                      checked={allChecked}
                      onChange={() => toggleModuleAll(mod)}
                      className="accent-[#fc5e6a]"
                    />
                    Enable All
                  </label>
                </div>
                {isOpen && (
                  <div className="grid gap-3 border-t border-[#ececec] p-4 sm:grid-cols-2 lg:grid-cols-3">
                    {mod.subGroups.map((sg) => (
                      <div key={sg.name} className="rounded-lg border border-[#ececec] bg-white p-3">
                        <div className="mb-2 border-b border-[#f3f3f3] pb-1.5 text-xs font-semibold text-[#1d1b20]">
                          {sg.name}
                        </div>
                        <div className="space-y-1.5">
                          {sg.permissions.map((p) => (
                            <label key={p.key} className="flex cursor-pointer items-start gap-2 text-xs text-gray-700">
                              <input
                                type="checkbox"
                                disabled={isView}
                                checked={effectivePermSet.has(p.key)}
                                onChange={() => togglePermission(p.key)}
                                className="mt-0.5 accent-[#fc5e6a]"
                              />
                              <span>{p.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </form>
  );
}
