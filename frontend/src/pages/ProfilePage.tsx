import React, { useState } from "react";
import { Calendar, CheckCircle2, Mail, ShieldAlert } from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../auth-context";
import { useToast } from "../components/Toast";

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { notify } = useToast();

  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [resending, setResending] = useState(false);
  const [devVerifyUrl, setDevVerifyUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest("/api/auth/profile", {
        method: "PATCH",
        body: {
          fullName,
          displayName,
          avatarUrl: avatarUrl.trim() === "" ? null : avatarUrl.trim(),
        },
      });
      await refreshUser();
      notify("Profile updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleResendVerification() {
    setResending(true);
    setDevVerifyUrl(null);
    try {
      const res = await apiRequest<{
        sent: boolean;
        alreadyVerified?: boolean;
        devPreviewUrl?: string | null;
      }>("/api/auth/resend-verification", { method: "POST" });

      if (res.alreadyVerified) {
        notify("Your email is already verified.");
        await refreshUser();
      } else {
        notify("Verification link generated.");
        if (res.devPreviewUrl) setDevVerifyUrl(res.devPreviewUrl);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not send link.", "error");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">
          My Profile
        </h1>
        <p className="mt-1.5 text-sm text-forest-600">
          One universal account for every group you create or join. Your roles
          (CREATOR / MEMBER) are assigned per group, never permanently on your account.
        </p>
      </div>

      <div className="card p-6 sm:p-8">
        <div className="mb-6 flex flex-col gap-5 border-b border-cream-200 pb-6 sm:flex-row sm:items-center">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              className="h-20 w-20 rounded-2xl border border-cream-200 object-cover"
            />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-forest-100 text-2xl font-bold text-forest-700">
              {user.displayName.slice(0, 2).toUpperCase()}
            </div>
          )}

          <div className="flex-1">
            <h2 className="font-display text-2xl font-semibold text-forest-900">
              {user.fullName}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-forest-600">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" />
                {user.email}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Joined {new Date(user.createdAt).toLocaleDateString()}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-forest-200 bg-forest-50 px-2.5 py-1 font-semibold text-forest-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Email verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Email unverified
                </span>
              )}
              <span className="rounded-full bg-cream-100 px-2.5 py-1 font-medium text-forest-700">
                CREATOR in {user.createdGroupsCount}{" "}
                {user.createdGroupsCount === 1 ? "group" : "groups"}
              </span>
              <span className="rounded-full bg-cream-100 px-2.5 py-1 font-medium text-forest-700">
                MEMBER in {user.joinedGroupsCount}{" "}
                {user.joinedGroupsCount === 1 ? "group" : "groups"}
              </span>
            </div>
          </div>
        </div>

        {!user.emailVerified && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <span>Verify your email to keep your account recovery secure.</span>
              <button
                type="button"
                disabled={resending}
                onClick={handleResendVerification}
                className="btn-secondary shrink-0 border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
              >
                {resending ? "Sending..." : "Resend verification link"}
              </button>
            </div>
            {devVerifyUrl && (
              <div className="mt-3 text-xs">
                <span className="font-semibold">Local dev verification link: </span>
                <a href={devVerifyUrl} className="break-all underline">
                  {devVerifyUrl}
                </a>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="profFullName">
                Full name
              </label>
              <input
                id="profFullName"
                className="input"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="profDisplayName">
                Display name
              </label>
              <input
                id="profDisplayName"
                className="input"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="profAvatar">
              Profile picture URL (optional)
            </label>
            <input
              id="profAvatar"
              type="url"
              className="input"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://example.com/photo.jpg"
            />
          </div>

          <div>
            <label className="label">Account ID</label>
            <div className="rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 font-mono text-xs text-forest-600">
              {user.id}
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "Saving..." : "Save Profile Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
