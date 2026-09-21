import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { jwtDecode } from "jwt-decode";
import { apiClient } from "./apiClient";

// El frontend no valida el campo `type` -- esa es responsabilidad
// exclusiva del Gateway (authenticate.ts). Acá solo se documenta la
// forma completa del payload para que el tipo sea preciso.
interface DecodedToken {
  sub: string;
  rol: "user" | "staff";
  type: "access" | "refresh";
  exp: number;
}

interface AuthUser {
  id: string;
  name: string;
  email: string;
  rol: "user" | "staff";
}

interface AuthResponse {
  user: { id: string; name: string; email: string; created_at: string };
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

interface AuthContextValue {
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function extractRol(accessToken: string): "user" | "staff" {
  return jwtDecode<DecodedToken>(accessToken).rol;
}

function toAuthUser(
  rawUser: { id: string; name: string; email: string },
  accessToken: string
): AuthUser {
  return {
    id: rawUser.id,
    name: rawUser.name,
    email: rawUser.email,
    rol: extractRol(accessToken),
  };
}

function persistSession(data: AuthResponse) {
  localStorage.setItem("access_token", data.access_token);
  localStorage.setItem("refresh_token", data.refresh_token);
  localStorage.setItem(
    "user",
    JSON.stringify({ id: data.user.id, name: data.user.name, email: data.user.email })
  );
}

function clearSession() {
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
  localStorage.removeItem("user");
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    const storedUser = localStorage.getItem("user");
    if (token && storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setUser(toAuthUser(parsed, token));
      } catch {
        clearSession();
      }
    }
    setLoading(false);
  }, []);

  async function login(email: string, password: string) {
    const { data } = await apiClient.post<AuthResponse>("/auth/login", {
      email,
      password,
    });
    persistSession(data);
    setUser(toAuthUser(data.user, data.access_token));
  }

  async function logout() {
    const refreshToken = localStorage.getItem("refresh_token");
    try {
      await apiClient.post("/auth/logout", { refresh_token: refreshToken });
    } catch {
      // igual se limpia la sesión local aunque el logout remoto falle
    } finally {
      clearSession();
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}

