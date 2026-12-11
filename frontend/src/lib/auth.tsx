import React, { createContext, useContext, useEffect, useState } from "react";
import { api, getToken, setToken } from "./api";

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  phone: string;
  dob: string;
  roleName: string;
  is_two_factor_enabled: boolean;
  googleCalendarIntegrated: boolean;
  googleCalendarEmail: string;
  deviceNotifications: boolean;
  organizationPlan: "Growth" | "Professional" | "Enterprise";
  permissions?: string[];
}

interface Unreads {
  hzyloChat: number;
  whatsappMessages: number;
  totalUnreadMessages: number;
  unreadNotifications: number;
}

interface AuthCtx {
  user: UserProfile | null;
  loading: boolean;
  unreads: Unreads;
  can: (permKey: string) => boolean;
  refreshUser: () => Promise<void>;
  refreshUnreads: () => Promise<void>;
  setAuthSession: (token: string) => Promise<void>;
  logout: () => void;
}

const Ctx = createContext<AuthCtx>(null!);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreads, setUnreads] = useState<Unreads>({
    hzyloChat: 0,
    whatsappMessages: 0,
    totalUnreadMessages: 0,
    unreadNotifications: 0
  });

  const refreshUnreads = async () => {
    if (!getToken()) return;
    try {
      const u = await api<Unreads>("/coreapi/unreadMessages");
      setUnreads(u);
    } catch {}
  };

  const refreshUser = async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await api<UserProfile>("/crmapi/user-profile");
      setUser(profile);
      await refreshUnreads();
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const setAuthSession = async (token: string) => {
    setToken(token);
    await refreshUser();
  };

  const logout = () => {
    setToken(null);
    setUser(null);
  };

  const can = (permKey: string): boolean => {
    const perms = user?.permissions;
    if (!perms || perms.length === 0) return false;
    if (perms.includes("all") && permKey !== "sales.leads.phone_masking") return true;
    if (permKey.endsWith(".*")) {
      const prefix = permKey.slice(0, -1);
      return perms.some((p) => p.startsWith(prefix));
    }
    return perms.includes(permKey);
  };

  return (
    <Ctx.Provider value={{ user, loading, unreads, can, refreshUser, refreshUnreads, setAuthSession, logout }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  return useContext(Ctx);
}
