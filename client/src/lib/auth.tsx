import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { LoginResponse, MeDTO, Permission } from "@avtoservis/shared";
import { api, getToken, setToken } from "./api";

interface AuthContextValue {
  user: MeDTO | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<MeDTO>;
  logout: () => Promise<void>;
  setUser: (user: MeDTO | null) => void;
  can: (permission: Permission) => boolean;
  isSuperAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MeDTO | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const finish = (next: MeDTO | null) => {
      if (active) {
        setUser(next);
        setLoading(false);
      }
    };
    api
      .get<{ user: MeDTO }>("/api/auth/me")
      .then((response) => finish(response.user))
      .catch(() => finish(null));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener("avtoservis:unauthorized", onUnauthorized);
    return () => window.removeEventListener("avtoservis:unauthorized", onUnauthorized);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const response = await api.post<LoginResponse>("/api/auth/login", { username, password });
    setToken(response.token);
    setUser(response.user);
    return response.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post("/api/auth/logout");
    } catch {
      /* session may already be gone */
    }
    setToken(null);
    setUser(null);
  }, []);

  const can = useCallback(
    (permission: Permission) => {
      if (!user) return false;
      return user.isSuperAdmin || user.permissions.includes(permission);
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      login,
      logout,
      setUser,
      can,
      isSuperAdmin: Boolean(user?.isSuperAdmin),
    }),
    [user, loading, login, logout, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

export function hasStoredToken(): boolean {
  return Boolean(getToken());
}
