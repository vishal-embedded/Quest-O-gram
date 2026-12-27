import React, { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, CheckCircle2, Mail, Sprout } from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../auth-context";
import { useToast } from "../components/Toast";

type AuthMode = "login" | "register" | "forgot" | "reset" | "verify";

export function AuthPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, login, register, refreshUser } = useAuth();
  const { notify } = useToast();

  const initialMode: AuthMode =
    location.pathname === "/verify-email"
      ? "verify"
      : location.pathname === "/reset-password"
      ? "reset"
      : location.pathname === "/forgot-password"
      ? "forgot"
      : "login";

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [devPreviewUrl, setDevPreviewUrl] = useState<string | null>(null);

  // Fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  // Auto-verify email when visiting /verify-email?token=...
  useEffect(() => {
    if (mode !== "verify") return;
    const token = searchParams.get("token");
    if (!token) {
      setError("Verification token is missing from the link.");
      return;
    }

    let cancelled = false;
    setSubmitting(true);
    setError(null);

    apiRequest<{ verified: boolean }>("/api/auth/verify-email", {
      method: "POST",
      auth: false,
      body: { token },
    })
      .then(async () => {
        if (cancelled) return;
        setInfo("Your email address has been verified.");
        if (user) {
          await refreshUser();
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not verify email.");
        }
      })
      .finally(() => {
        if (!cancelled) setSubmitting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, searchParams, refreshUser, user]);

  useEffect(() => {
    if (user && mode !== "verify") {
      navigate("/", { replace: true });
    }
  }, [user, mode, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setDevPreviewUrl(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        await login(email, password);
        notify("Welcome back to Quest-o-gram.");
        navigate("/");
      } else if (mode === "register") {
        const res = await register({
          fullName,
          displayName,
          email,
          password,
          avatarUrl: avatarUrl.trim() || undefined,
        });
        notify("Account created! You can now create or join shared quests.");
        if (res.devVerificationUrl) {
          setDevPreviewUrl(res.devVerificationUrl);
        }
        navigate("/");
      } else if (mode === "forgot") {
        const res = await apiRequest<{ message: string; devPreviewUrl?: string | null }>(
          "/api/auth/forgot-password",
          {
            method: "POST",
            auth: false,
            body: { email },
          }
        );
        setInfo(res.message);
        if (res.devPreviewUrl) setDevPreviewUrl(res.devPreviewUrl);
      } else if (mode === "reset") {
        const token = searchParams.get("token");
        if (!token) {
          throw new Error("Reset token is missing from the link.");
        }
        const res = await apiRequest<{ message: string }>(
          "/api/auth/reset-password",
          {
            method: "POST",
            auth: false,
            body: { token, newPassword },
          }
        );
        setInfo(res.message);
        setMode("login");
        navigate("/auth", { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-cream-50 lg:grid lg:grid-cols-12">
      {/* Left botanical intro */}
      <div className="relative flex flex-col justify-between bg-forest-800 px-8 py-10 text-cream-50 lg:col-span-5 lg:px-12 lg:py-14">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest-600 text-cream-50">
              <Sprout className="h-6 w-6" />
            </div>
            <span className="font-display text-2xl font-semibold">Quest-o-gram</span>
          </div>
          <h1 className="mt-12 font-display text-3xl font-medium leading-tight text-white sm:text-4xl">
            One account. Every shared quest and garden you grow.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-forest-100/90">
            Register once with equal platform access. Create your own shared quest
            groups to become their <strong className="font-semibold text-white">CREATOR</strong>, or join friends' groups using an
            invitation code as a <strong className="font-semibold text-white">MEMBER</strong>.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-3 border-t border-forest-700 pt-6 text-xs text-forest-100 sm:grid-cols-2">
          <div className="rounded-xl bg-forest-700/50 p-3.5">
            <div className="font-semibold uppercase tracking-wider text-forest-200">
              Group-Scoped Roles
            </div>
            <p className="mt-1 leading-relaxed text-forest-100/80">
              Be a CREATOR in one group and a MEMBER in several others at the same time.
            </p>
          </div>
          <div className="rounded-xl bg-forest-700/50 p-3.5">
            <div className="font-semibold uppercase tracking-wider text-forest-200">
              Private Progress
            </div>
            <p className="mt-1 leading-relaxed text-forest-100/80">
              View group progress together, while only you can update your own daily check-ins.
            </p>
          </div>
        </div>
      </div>

      {/* Right universal auth form */}
      <div className="flex items-center justify-center px-6 py-12 lg:col-span-7 lg:px-16">
        <div className="w-full max-w-md">
          {mode !== "verify" && mode !== "reset" && (
            <div className="mb-6 grid grid-cols-2 rounded-xl border border-cream-200 bg-cream-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                  setInfo(null);
                }}
                className={`rounded-lg py-2 text-sm font-medium transition ${
                  mode === "login"
                    ? "bg-white text-forest-900 shadow-sm"
                    : "text-forest-600 hover:text-forest-900"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                  setInfo(null);
                }}
                className={`rounded-lg py-2 text-sm font-medium transition ${
                  mode === "register"
                    ? "bg-white text-forest-900 shadow-sm"
                    : "text-forest-600 hover:text-forest-900"
                }`}
              >
                Create account
              </button>
            </div>
          )}

          <div className="card p-7">
            <h2 className="font-display text-2xl font-semibold text-forest-900">
              {mode === "login" && "Sign in to Quest-o-gram"}
              {mode === "register" && "Create your Quest-o-gram account"}
              {mode === "forgot" && "Reset your password"}
              {mode === "reset" && "Choose a new password"}
              {mode === "verify" && "Email verification"}
            </h2>
            <p className="mt-1.5 text-sm text-forest-600">
              {mode === "login" && "Use your universal Quest-o-gram account."}
              {mode === "register" &&
                "Everyone starts with the same account and can create or join groups."}
              {mode === "forgot" &&
                "Enter your account email and we will send a secure reset link."}
              {mode === "reset" && "Enter a new password of at least 8 characters."}
              {mode === "verify" && "Confirming your email address..."}
            </p>

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            {info && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-forest-200 bg-forest-50 px-4 py-3 text-sm text-forest-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest-600" />
                <div>{info}</div>
              </div>
            )}

            {devPreviewUrl && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <div className="font-semibold">Local dev email link:</div>
                <a
                  href={devPreviewUrl}
                  className="mt-1 block break-all underline hover:text-amber-700"
                >
                  {devPreviewUrl}
                </a>
              </div>
            )}

            {mode === "verify" ? (
              <div className="mt-6 flex flex-col gap-3">
                {submitting && (
                  <p className="text-sm text-forest-600">Verifying link...</p>
                )}
                <button
                  type="button"
                  onClick={() => navigate(user ? "/" : "/auth")}
                  className="btn-primary w-full"
                >
                  {user ? "Go to Dashboard" : "Return to Sign in"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {mode === "register" && (
                  <>
                    <div>
                      <label className="label" htmlFor="fullName">
                        Full name
                      </label>
                      <input
                        id="fullName"
                        className="input"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Alex Rivera"
                      />
                    </div>
                    <div>
                      <label className="label" htmlFor="displayName">
                        Display name
                      </label>
                      <input
                        id="displayName"
                        className="input"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Alex"
                      />
                    </div>
                  </>
                )}

                {mode !== "reset" && (
                  <div>
                    <label className="label" htmlFor="email">
                      Email address
                    </label>
                    <input
                      id="email"
                      type="email"
                      className="input"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                    />
                  </div>
                )}

                {(mode === "login" || mode === "register") && (
                  <div>
                    <label className="label" htmlFor="password">
                      Password
                    </label>
                    <input
                      id="password"
                      type="password"
                      className="input"
                      required
                      minLength={mode === "register" ? 8 : 1}
                      autoComplete={
                        mode === "register" ? "new-password" : "current-password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === "register" ? "At least 8 characters" : "••••••••"
                      }
                    />
                  </div>
                )}

                {mode === "register" && (
                  <div>
                    <label className="label" htmlFor="avatarUrl">
                      Profile picture URL (optional)
                    </label>
                    <input
                      id="avatarUrl"
                      type="url"
                      className="input"
                      value={avatarUrl}
                      onChange={(e) => setAvatarUrl(e.target.value)}
                      placeholder="https://example.com/avatar.jpg"
                    />
                  </div>
                )}

                {mode === "reset" && (
                  <div>
                    <label className="label" htmlFor="newPassword">
                      New password
                    </label>
                    <input
                      id="newPassword"
                      type="password"
                      className="input"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary w-full"
                >
                  {mode === "login" && (submitting ? "Signing in..." : "Sign in")}
                  {mode === "register" &&
                    (submitting ? "Creating account..." : "Create universal account")}
                  {mode === "forgot" && (
                    <>
                      <Mail className="h-4 w-4" />
                      {submitting ? "Sending link..." : "Send reset link"}
                    </>
                  )}
                  {mode === "reset" &&
                    (submitting ? "Updating..." : "Update password")}
                </button>
              </form>
            )}

            <div className="mt-5 text-center text-xs text-forest-600">
              {mode === "login" && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("forgot");
                    setError(null);
                    setInfo(null);
                  }}
                  className="font-medium text-forest-700 underline-offset-2 hover:underline"
                >
                  Forgot your password?
                </button>
              )}
              {(mode === "forgot" || mode === "reset") && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                    setInfo(null);
                    navigate("/auth");
                  }}
                  className="font-medium text-forest-700 underline-offset-2 hover:underline"
                >
                  Back to sign in
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
