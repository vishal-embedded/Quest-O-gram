import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Check, Copy, ShieldCheck, Sparkles } from "lucide-react";
import { apiRequest } from "../api";
import { RoleBadge } from "../components/RoleBadge";
import { useToast } from "../components/Toast";

const TIMEZONES = [
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
].filter((tz, idx, arr) => arr.indexOf(tz) === idx);

export function CreateGroupPage() {
  const navigate = useNavigate();
  const { notify } = useToast();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [timezone, setTimezone] = useState(TIMEZONES[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [createdGroup, setCreatedGroup] = useState<{
    id: string;
    name: string;
    invitationCode: string;
    role: "CREATOR";
  } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        group: {
          id: string;
          name: string;
          invitationCode: string;
          role: "CREATOR";
        };
      }>("/api/groups", {
        method: "POST",
        body: { name, description, timezone },
      });
      setCreatedGroup(res.group);
      notify("Shared quest group created! You are its CREATOR.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    } finally {
      setSubmitting(false);
    }
  }

  async function copyCode() {
    if (!createdGroup) return;
    await navigator.clipboard.writeText(createdGroup.invitationCode);
    setCopied(true);
    notify("Invitation code copied.");
    window.setTimeout(() => setCopied(false), 2000);
  }

  if (createdGroup) {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <div className="card p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-100 text-forest-700">
            <Sparkles className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold text-forest-900">
            {createdGroup.name} is ready
          </h1>
          <div className="mt-2 flex justify-center">
            <RoleBadge role={createdGroup.role} />
          </div>
          <p className="mt-3 text-sm text-forest-600">
            Share this unique invitation code with anyone you want to invite. They
            will preview the group details and join as a <strong>MEMBER</strong>.
          </p>

          <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-forest-200 bg-forest-50 px-5 py-4">
            <div className="text-left">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-forest-500">
                Invitation Code
              </div>
              <div className="mt-0.5 font-mono text-2xl font-bold tracking-widest text-forest-900">
                {createdGroup.invitationCode}
              </div>
            </div>
            <button type="button" onClick={copyCode} className="btn-secondary shrink-0">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => navigate(`/groups/${createdGroup.id}`)}
              className="btn-primary"
            >
              Open Group Workspace
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">
          Create Shared Quest
        </h1>
        <p className="mt-1.5 text-sm text-forest-600">
          Launch a new shared quest group. You will automatically receive the{" "}
          <strong>CREATOR</strong> role for this group only.
        </p>
      </div>

      <div className="card p-6 sm:p-8">
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-forest-100 bg-forest-50 px-4 py-3 text-sm text-forest-800">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-forest-600" />
          <div>
            Your elevated permissions apply strictly inside the group you create:
            creating quests, scheduling, posting announcements, managing members,
            rotating invitation codes, and transferring ownership.
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="label" htmlFor="groupName">
              Group name
            </label>
            <input
              id="groupName"
              className="input"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Morning Reading Circle"
            />
          </div>

          <div>
            <label className="label" htmlFor="groupDesc">
              Description
            </label>
            <textarea
              id="groupDesc"
              className="input min-h-[110px] resize-y"
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What daily quests will this group work toward together?"
            />
          </div>

          <div>
            <label className="label" htmlFor="groupTimezone">
              Group timezone
            </label>
            <select
              id="groupTimezone"
              className="input"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-forest-500">
              Used as the default day boundary for daily quest check-ins and streaks.
            </p>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? "Creating group..." : "Create Shared Quest Group"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
