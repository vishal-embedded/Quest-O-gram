import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, getStoredToken, setStoredToken } from "./api";
import type { UserProfile } from "./types";

interface RegisterInput {
  fullName: string;
  displayName: string;
  email: string;
  password: string;
  avatarUrl?: string;
}

interface AuthResult {
  devVerificationUrl?: string | null;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<AuthResult>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest<{ user: UserProfile }>("/api/auth/me");
      setUser(data.user);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiRequest<{ token: string; user: UserProfile }>(
      "/api/auth/login",
      {
        method: "POST",
        auth: false,
        body: { email, password },
      }
    );
    setStoredToken(data.token);
    setUser(data.user);
  }, []);

  const register = useCallback(async (input: RegisterInput): Promise<AuthResult> => {
    const data = await apiRequest<{
      token: string;
      user: UserProfile;
      emailVerification?: { sent: boolean; devPreviewUrl: string | null };
    }>("/api/auth/register", {
      method: "POST",
      auth: false,
      body: input,
    });
    setStoredToken(data.token);
    setUser(data.user);
    return { devVerificationUrl: data.emailVerification?.devPreviewUrl ?? null };
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
