import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, clearTokens, getAccess, setTokens } from "./api";
import type { ActionKey, ModuleKey, User } from "./types";

type AuthState = {
  user: User | null;
  loading: boolean;
  login: (rut: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (module: ModuleKey, action?: ActionKey) => boolean;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getAccess()) {
      setLoading(false);
      return;
    }
    api<User>("/api/auth/me/")
      .then(setUser)
      .catch(() => {
        clearTokens();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      async login(rut, password) {
        const data = await api<{ access: string; refresh: string; user: User }>("/api/auth/login/", {
          method: "POST",
          body: JSON.stringify({ rut, email: rut, password }),
        });
        setTokens(data.access, data.refresh);
        setUser(data.user);
      },
      async logout() {
        const refresh = localStorage.getItem("enjamarine.refresh");
        try {
          await api("/api/auth/logout/", { method: "POST", body: JSON.stringify({ refresh }) });
        } catch {
          /* session already closed */
        }
        clearTokens();
        setUser(null);
      },
      can(module, action = "view") {
        return Boolean(user?.permissions?.[module]?.includes(action));
      },
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("AuthProvider requerido");
  return ctx;
}
