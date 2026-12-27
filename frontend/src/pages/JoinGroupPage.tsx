import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, Globe, KeyRound, Search, Users } from "lucide-react";
import { apiRequest } from "../api";
import { RoleBadge } from "../components/RoleBadge";
import { useToast } from "../components/Toast";
import type { GroupRole } from "../types";

interface PreviewPayload {
  group: {
    id: string;
    name: string;
    description: string;
    timezone: string;
    status: string;
    memberCount: number;
    invitationCode: string;
  };
  existingMembership: {
    status: string;
    role: GroupRole;
  } | null;
}

export function JoinGroupPage() {
  const navigate = useNavigate();
  const { notify } = useToast();

  const [code, setCode] = useState("");
  const [validating, setValidating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);

  async function handleValidate(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) return;

    setValidating(true);
    setError(null);
    setPreview(null);

    try {
      const data = await apiRequest<PreviewPayload>(
        `/api/groups/invite/${encodeURIComponent(cleaned)}`
      );
      setPreview(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not validate invitation code."
      );
    } finally {
      setValidating(false);
    }
  }

  async function handleConfirmJoin() {
    if (!preview) return;
    setJoining(true);
    setError(null);

    try {
      const res = await apiRequest<{
        group: { id: string; name: string };
        membership: { role: GroupRole };
      }>("/api/groups/join", {
        method: "POST",
        body: { invitationCode: preview.group.invitationCode },
      });
      notify(`Joined ${res.group.name} as a ${res.membership.role}.`);
      navigate(`/groups/${res.group.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join group.");
    } finally {
      setJoining(false);
    }
  }

  const isAlreadyActive = preview?.existingMembership?.status === "ACTIVE";
  const wasRemoved = preview?.existingMembership?.status === "REMOVED";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">
          Join with Invitation Code
        </h1>
        <p className="mt-1.5 text-sm text-forest-600">
          Enter an invitation code to preview the group name and description before
          confirming your membership as a <strong>MEMBER</strong>.
        </p>
      </div>

      <div className="card p-6 sm:p-8">
        <form onSubmit={handleValidate} className="space-y-4">
          <label className="label" htmlFor="inviteCode">
            Invitation code
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-400" />
              <input
                id="inviteCode"
                className="input pl-10 font-mono uppercase tracking-widest"
                required
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setPreview(null);
                  setError(null);
                }}
                placeholder="QG-XXXX-XXXX"
              />
            </div>
            <button type="submit" disabled={validating} className="btn-primary shrink-0">
              <Search className="h-4 w-4" />
              {validating ? "Checking..." : "Preview Group"}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {preview && (
          <div className="mt-6 rounded-2xl border border-forest-200 bg-forest-50/70 p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-forest-500">
                  Group Preview
                </div>
                <h2 className="mt-1 font-display text-2xl font-semibold text-forest-900">
                  {preview.group.name}
                </h2>
              </div>
              <RoleBadge
                role={
                  isAlreadyActive && preview.existingMembership
                    ? preview.existingMembership.role
                    : "MEMBER"
                }
              />
            </div>

            <p className="mt-3 text-sm leading-relaxed text-forest-700">
              {preview.group.description ||
                "No description was provided for this shared quest group."}
            </p>

            <div className="mt-4 flex flex-wrap gap-4 text-xs text-forest-600">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" />
                {preview.group.memberCount}{" "}
                {preview.group.memberCount === 1 ? "active member" : "active members"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5" />
                {preview.group.timezone}
              </span>
            </div>

            <div className="mt-6 border-t border-forest-200/70 pt-5">
              {isAlreadyActive ? (
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-forest-800">
                    <CheckCircle2 className="h-4 w-4 text-forest-600" />
                    You are already an active member of this group.
                  </span>
                  <Link
                    to={`/groups/${preview.group.id}`}
                    className="btn-primary shrink-0"
                  >
                    Open Group
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : wasRemoved ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  You were previously removed from this group and cannot rejoin using this
                  invitation code.
                </div>
              ) : (
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <p className="text-xs text-forest-600">
                    By joining, you receive the <strong>MEMBER</strong> role in this
                    group.
                  </p>
                  <button
                    type="button"
                    disabled={joining}
                    onClick={handleConfirmJoin}
                    className="btn-primary shrink-0"
                  >
                    {joining ? "Joining..." : "Confirm & Join Group"}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
