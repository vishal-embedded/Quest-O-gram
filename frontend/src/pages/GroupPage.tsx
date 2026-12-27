import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Archive,
  ArrowLeft,
  ArrowRightLeft,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Flag,
  Flame,
  Flower2,
  History,
  LogOut,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Settings,
  Target,
  Trash2,
  Trophy,
  UserMinus,
  Users,
} from "lucide-react";
import { apiRequest } from "../api";
import { GardenVisual } from "../components/GardenVisual";
import { Modal } from "../components/Modal";
import { RoleBadge } from "../components/RoleBadge";
import { useToast } from "../components/Toast";
import type {
  GroupDetailPayload,
  GroupGardenPayload,
  GroupMember,
  HistoryPayload,
  LeaderboardEntry,
  QuestItem,
} from "../types";

type TabKey =
  | "quests"
  | "garden"
  | "leaderboard"
  | "milestones"
  | "announcements"
  | "members"
  | "history"
  | "settings";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export function GroupPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [tab, setTab] = useState<TabKey>("quests");
  const [detail, setDetail] = useState<GroupDetailPayload | null>(null);
  const [quests, setQuests] = useState<QuestItem[]>([]);
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [garden, setGarden] = useState<GroupGardenPayload | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [history, setHistory] = useState<HistoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Quest editor modal
  const [questModalOpen, setQuestModalOpen] = useState(false);
  const [editingQuest, setEditingQuest] = useState<QuestItem | null>(null);
  const [qTitle, setQTitle] = useState("");
  const [qDesc, setQDesc] = useState("");
  const [qType, setQType] = useState<QuestItem["questType"]>("DAILY_HABIT");
  const [qTargetQty, setQTargetQty] = useState("1");
  const [qUnit, setQUnit] = useState("check-in");
  const [qCadence, setQCadence] = useState<"daily" | "weekdays" | "weekly" | "custom">(
    "daily"
  );
  const [qStart, setQStart] = useState(todayStr());
  const [qEnd, setQEnd] = useState("");
  const [qSaving, setQSaving] = useState(false);

  // Inline progress draft values per questId
  const [progressDrafts, setProgressDrafts] = useState<Record<string, string>>({});
  const [savingQuestId, setSavingQuestId] = useState<string | null>(null);

  // Announcement form
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annPinned, setAnnPinned] = useState(false);

  // Milestone form
  const [msTitle, setMsTitle] = useState("");
  const [msDesc, setMsDesc] = useState("");
  const [msTarget, setMsTarget] = useState("25");

  // Settings form
  const [setName, setSetName] = useState("");
  const [setDesc, setSetDesc] = useState("");
  const [setTz, setSetTz] = useState("UTC");
  const [setStatus, setSetStatus] = useState<"ACTIVE" | "PAUSED" | "ARCHIVED">(
    "ACTIVE"
  );
  const [setInviteEnabled, setSetInviteEnabled] = useState(true);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Transfer ownership modal
  const [transferTarget, setTransferTarget] = useState<GroupMember | null>(null);
  const [transferring, setTransferring] = useState(false);

  const isCreator = detail?.myMembership.role === "CREATOR";

  const loadGroup = useCallback(async () => {
    if (!groupId) return;
    setError(null);
    try {
      const data = await apiRequest<GroupDetailPayload>(`/api/groups/${groupId}`);
      setDetail(data);
      setSetName(data.group.name);
      setSetDesc(data.group.description);
      setSetTz(data.group.timezone);
      setSetStatus(data.group.status);
      setSetInviteEnabled(data.group.inviteEnabled);
      if (data.myMembership.role !== "CREATOR" && tab === "settings") {
        setTab("quests");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load group.");
    } finally {
      setLoading(false);
    }
  }, [groupId, tab]);

  const loadQuests = useCallback(
    async (dateOverride?: string) => {
      if (!groupId) return;
      const dateParam = dateOverride ?? selectedDate;
      const res = await apiRequest<{ selectedDate: string; quests: QuestItem[] }>(
        `/api/groups/${groupId}/quests?date=${encodeURIComponent(dateParam)}`
      );
      setQuests(res.quests);
      setSelectedDate(res.selectedDate);
      const drafts: Record<string, string> = {};
      for (const q of res.quests) {
        drafts[q.id] = String(q.myProgress?.completedQuantity ?? 0);
      }
      setProgressDrafts(drafts);
    },
    [groupId, selectedDate]
  );

  const loadTabData = useCallback(
    async (activeTab: TabKey) => {
      if (!groupId) return;
      try {
        if (activeTab === "garden") {
          setGarden(
            await apiRequest<GroupGardenPayload>(`/api/groups/${groupId}/garden`)
          );
        } else if (activeTab === "leaderboard") {
          const res = await apiRequest<{ leaderboard: LeaderboardEntry[] }>(
            `/api/groups/${groupId}/leaderboard`
          );
          setLeaderboard(res.leaderboard);
        } else if (activeTab === "history") {
          setHistory(
            await apiRequest<HistoryPayload>(`/api/groups/${groupId}/history`)
          );
        }
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Failed to refresh view.",
          "error"
        );
      }
    },
    [groupId, notify]
  );

  useEffect(() => {
    void loadGroup();
    void loadQuests();
  }, [groupId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (tab === "garden" || tab === "leaderboard" || tab === "history") {
      void loadTabData(tab);
    }
  }, [tab, loadTabData]);

  function openNewQuestModal() {
    setEditingQuest(null);
    setQTitle("");
    setQDesc("");
    setQType("DAILY_HABIT");
    setQTargetQty("1");
    setQUnit("check-in");
    setQCadence("daily");
    setQStart(selectedDate || todayStr());
    setQEnd("");
    setQuestModalOpen(true);
  }

  function openEditQuestModal(q: QuestItem) {
    setEditingQuest(q);
    setQTitle(q.title);
    setQDesc(q.description);
    setQType(q.questType);
    setQTargetQty(String(q.targetConfiguration.target_quantity));
    setQUnit(q.targetConfiguration.unit);
    setQCadence(q.targetConfiguration.cadence);
    setQStart(q.startDate);
    setQEnd(q.endDate ?? "");
    setQuestModalOpen(true);
  }

  async function handleSaveQuest(e: React.FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    setQSaving(true);
    try {
      const payload = {
        title: qTitle,
        description: qDesc,
        questType: qType,
        targetConfiguration: {
          target_quantity: Number(qTargetQty) || 1,
          unit: qUnit.trim() || "check-in",
          cadence: qCadence,
        },
        startDate: qStart,
        endDate: qEnd.trim() === "" ? null : qEnd,
      };
      if (editingQuest) {
        await apiRequest(`/api/groups/${groupId}/quests/${editingQuest.id}`, {
          method: "PATCH",
          body: payload,
        });
        notify("Quest updated.");
      } else {
        await apiRequest(`/api/groups/${groupId}/quests`, {
          method: "POST",
          body: payload,
        });
        notify("Quest created.");
      }
      setQuestModalOpen(false);
      await loadQuests();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save quest.", "error");
    } finally {
      setQSaving(false);
    }
  }

  async function handleArchiveQuest(q: QuestItem) {
    if (!groupId) return;
    try {
      await apiRequest(`/api/groups/${groupId}/quests/${q.id}`, {
        method: "PATCH",
        body: { status: q.status === "ARCHIVED" ? "ACTIVE" : "ARCHIVED" },
      });
      notify(q.status === "ARCHIVED" ? "Quest restored." : "Quest archived.");
      await loadQuests();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Action failed.", "error");
    }
  }

  async function handleDeleteQuest(q: QuestItem) {
    if (!groupId) return;
    if (!window.confirm(`Permanently delete "${q.title}" and its progress logs?`)) {
      return;
    }
    try {
      await apiRequest(`/api/groups/${groupId}/quests/${q.id}`, {
        method: "DELETE",
      });
      notify("Quest deleted.");
      await loadQuests();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete quest.", "error");
    }
  }

  async function handleUpdateMyProgress(q: QuestItem, quantity: number) {
    if (!groupId) return;
    setSavingQuestId(q.id);
    try {
      await apiRequest(`/api/groups/${groupId}/quests/${q.id}/progress`, {
        method: "PUT",
        body: {
          progressDate: selectedDate,
          completedQuantity: Math.max(0, quantity),
        },
      });
      notify(`Updated your progress for "${q.title}".`);
      await Promise.all([loadQuests(), loadGroup()]);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not save progress.",
        "error"
      );
    } finally {
      setSavingQuestId(null);
    }
  }

  async function handlePostAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    try {
      await apiRequest(`/api/groups/${groupId}/announcements`, {
        method: "POST",
        body: { title: annTitle, body: annBody, pinned: annPinned },
      });
      setAnnTitle("");
      setAnnBody("");
      setAnnPinned(false);
      notify("Announcement posted.");
      await loadGroup();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not post announcement.",
        "error"
      );
    }
  }

  async function handleDeleteAnnouncement(id: string) {
    if (!groupId) return;
    try {
      await apiRequest(`/api/groups/${groupId}/announcements/${id}`, {
        method: "DELETE",
      });
      notify("Announcement removed.");
      await loadGroup();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not delete announcement.",
        "error"
      );
    }
  }

  async function handleCreateMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    try {
      await apiRequest(`/api/groups/${groupId}/milestones`, {
        method: "POST",
        body: {
          title: msTitle,
          description: msDesc,
          targetCompletions: Number(msTarget) || 10,
        },
      });
      setMsTitle("");
      setMsDesc("");
      setMsTarget("25");
      notify("Milestone created.");
      await loadGroup();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not create milestone.",
        "error"
      );
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    try {
      await apiRequest(`/api/groups/${groupId}`, {
        method: "PATCH",
        body: {
          name: setName,
          description: setDesc,
          timezone: setTz,
          status: setStatus,
          inviteEnabled: setInviteEnabled,
        },
      });
      notify("Group settings saved.");
      await loadGroup();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not save settings.",
        "error"
      );
    }
  }

  async function handleRegenerateInvite() {
    if (!groupId) return;
    if (
      !window.confirm(
        "Regenerating the invitation code will invalidate the previous code. Continue?"
      )
    ) {
      return;
    }
    try {
      await apiRequest(`/api/groups/${groupId}/invite-code/regenerate`, {
        method: "POST",
      });
      notify("New invitation code generated.");
      await loadGroup();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not regenerate code.",
        "error"
      );
    }
  }

  async function handleRemoveMember(member: GroupMember) {
    if (!groupId) return;
    if (!window.confirm(`Remove ${member.displayName} from this group?`)) return;
    try {
      await apiRequest(`/api/groups/${groupId}/members/${member.id}/remove`, {
        method: "POST",
      });
      notify(`${member.displayName} was removed from the group.`);
      await loadGroup();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not remove member.", "error");
    }
  }

  async function handleLeaveGroup() {
    if (!groupId || !detail) return;
    if (!window.confirm(`Leave "${detail.group.name}"?`)) return;
    try {
      await apiRequest(`/api/groups/${groupId}/leave`, { method: "POST" });
      notify(`You left "${detail.group.name}".`);
      navigate("/");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not leave group.", "error");
    }
  }

  async function handleConfirmTransfer() {
    if (!groupId || !transferTarget) return;
    setTransferring(true);
    try {
      await apiRequest(`/api/groups/${groupId}/transfer-ownership`, {
        method: "POST",
        body: { newCreatorUserId: transferTarget.userId },
      });
      notify(
        `Ownership transferred to ${transferTarget.displayName}. Your role in this group is now MEMBER.`
      );
      setTransferTarget(null);
      await loadGroup();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Ownership transfer failed.",
        "error"
      );
    } finally {
      setTransferring(false);
    }
  }

  async function copyInvite() {
    if (!detail?.group.invitationCode) return;
    await navigator.clipboard.writeText(detail.group.invitationCode);
    setCopiedInvite(true);
    notify("Invitation code copied.");
    window.setTimeout(() => setCopiedInvite(false), 2000);
  }

  if (loading) {
    return <div className="card h-72 animate-pulse bg-cream-100" />;
  }

  if (error || !detail) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm text-red-700">{error ?? "Group not found."}</p>
        <Link to="/" className="btn-secondary mt-4">
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: "quests", label: "Quests", icon: Target },
    { key: "garden", label: "Garden", icon: Flower2 },
    { key: "leaderboard", label: "Leaderboard", icon: Trophy },
    { key: "milestones", label: "Milestones", icon: Flag },
    { key: "announcements", label: "Announcements", icon: Megaphone },
    { key: "members", label: `Members (${detail.members.length})`, icon: Users },
    { key: "history", label: "History", icon: History },
  ];
  if (isCreator) {
    tabs.push({ key: "settings", label: "Settings", icon: Settings });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <Link
          to="/"
          className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-forest-600 hover:text-forest-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>

        <div className="card p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-3xl font-semibold text-forest-900">
                  {detail.group.name}
                </h1>
                <RoleBadge role={detail.myMembership.role} />
                {detail.group.status !== "ACTIVE" && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    {detail.group.status}
                  </span>
                )}
              </div>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-forest-600">
                {detail.group.description ||
                  "Shared quest workspace for daily consistency and collective garden growth."}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-forest-500">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" />
                  {detail.members.length} active
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {detail.group.timezone}
                </span>
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {detail.totalGroupCompletions} total completions
                </span>
              </div>
            </div>

            {isCreator && detail.group.invitationCode ? (
              <div className="flex items-center gap-3 rounded-xl border border-forest-200 bg-forest-50 px-4 py-3">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-forest-500">
                    Invite Code ({detail.group.inviteEnabled ? "Active" : "Paused"})
                  </div>
                  <div className="font-mono text-sm font-bold tracking-widest text-forest-900">
                    {detail.group.invitationCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={copyInvite}
                  className="rounded-lg bg-white p-2 text-forest-700 shadow-sm hover:bg-cream-100"
                  title="Copy invitation code"
                >
                  {copiedInvite ? (
                    <Check className="h-4 w-4 text-forest-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleLeaveGroup}
                className="btn-secondary shrink-0 text-red-700 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" />
                Leave Group
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              tab === key
                ? "bg-forest-700 text-white shadow-sm"
                : "border border-cream-200 bg-white text-forest-700 hover:bg-cream-100"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === "quests" && (
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold uppercase tracking-wide text-forest-600">
                Progress date
              </label>
              <input
                type="date"
                className="input w-auto py-1.5"
                value={selectedDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedDate(next);
                  void loadQuests(next);
                }}
              />
            </div>

            {isCreator && (
              <button
                type="button"
                onClick={openNewQuestModal}
                className="btn-primary"
              >
                <Plus className="h-4 w-4" />
                Create Quest
              </button>
            )}
          </div>

          {quests.length === 0 ? (
            <div className="card p-10 text-center">
              <Target className="mx-auto h-8 w-8 text-forest-400" />
              <h3 className="mt-3 font-display text-lg font-semibold text-forest-900">
                No quests yet
              </h3>
              <p className="mt-1 text-sm text-forest-600">
                {isCreator
                  ? "Create your first quest to start tracking daily progress with your group."
                  : "Waiting for this group's CREATOR to add shared quests."}
              </p>
              {isCreator && (
                <button
                  type="button"
                  onClick={openNewQuestModal}
                  className="btn-primary mt-5"
                >
                  <Plus className="h-4 w-4" />
                  Create First Quest
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {quests.map((q) => {
                const targetQty = q.targetConfiguration.target_quantity;
                const myDone = q.myProgress?.completionStatus === "COMPLETED";
                const draftVal = progressDrafts[q.id] ?? "0";
                const pct = Math.min(
                  100,
                  Math.round(
                    ((q.myProgress?.completedQuantity ?? 0) / Math.max(1, targetQty)) *
                      100
                  )
                );

                return (
                  <div key={q.id} className="card p-5 sm:p-6">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-xl font-semibold text-forest-900">
                            {q.title}
                          </h3>
                          <span className="rounded-full bg-cream-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-forest-600">
                            {q.questType.replace("_", " ")}
                          </span>
                          {myDone && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-forest-100 px-2.5 py-0.5 text-[11px] font-semibold text-forest-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Done
                            </span>
                          )}
                        </div>
                        {q.description && (
                          <p className="mt-1.5 text-sm text-forest-600">
                            {q.description}
                          </p>
                        )}
                        <div className="mt-2.5 flex flex-wrap gap-4 text-xs text-forest-500">
                          <span>
                            Target: {targetQty} {q.targetConfiguration.unit} (
                            {q.targetConfiguration.cadence})
                          </span>
                          <span>
                            Schedule: {q.startDate}
                            {q.endDate ? ` → ${q.endDate}` : " → Ongoing"}
                          </span>
                        </div>
                      </div>

                      {isCreator && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditQuestModal(q)}
                            className="rounded-lg border border-cream-200 p-2 text-forest-700 hover:bg-cream-100"
                            title="Edit quest"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchiveQuest(q)}
                            className="rounded-lg border border-cream-200 p-2 text-forest-700 hover:bg-cream-100"
                            title="Archive quest"
                          >
                            <Archive className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuest(q)}
                            className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50"
                            title="Delete quest"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* My daily progress control — strictly own membership only */}
                    <div className="mt-5 rounded-xl border border-cream-200 bg-cream-50 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex-1">
                          <div className="text-xs font-semibold uppercase tracking-wider text-forest-600">
                            Your progress ({selectedDate})
                          </div>
                          <div className="mt-2 h-2 w-full max-w-sm overflow-hidden rounded-full bg-cream-200">
                            <div
                              className="h-full rounded-full bg-forest-600 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={draftVal}
                            onChange={(e) =>
                              setProgressDrafts((prev) => ({
                                ...prev,
                                [q.id]: e.target.value,
                              }))
                            }
                            className="input w-24 py-1.5"
                            aria-label="Completed quantity"
                          />
                          <span className="text-xs text-forest-600">
                            / {targetQty} {q.targetConfiguration.unit}
                          </span>
                          <button
                            type="button"
                            disabled={savingQuestId === q.id}
                            onClick={() =>
                              handleUpdateMyProgress(q, Number(draftVal) || 0)
                            }
                            className="btn-secondary py-1.5 text-xs"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            disabled={savingQuestId === q.id}
                            onClick={() => handleUpdateMyProgress(q, targetQty)}
                            className="btn-primary py-1.5 text-xs"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Complete
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* All members' progress (read-only for others) */}
                    <div className="mt-4">
                      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-forest-500">
                        Group progress on {selectedDate}
                      </div>
                      {q.memberProgress.length === 0 ? (
                        <p className="text-xs text-forest-500">
                          No check-ins logged for this date yet.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {q.memberProgress.map((mp) => (
                            <div
                              key={mp.id}
                              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${
                                mp.completionStatus === "COMPLETED"
                                  ? "border-forest-200 bg-forest-50 text-forest-800"
                                  : "border-cream-300 bg-white text-forest-700"
                              }`}
                            >
                              <span className="font-semibold">
                                {mp.displayName}
                                {mp.isMe ? " (You)" : ""}
                              </span>
                              <span className="text-forest-500">
                                {mp.completedQuantity}/{mp.targetQuantity}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "garden" && (
        <div className="space-y-6">
          {!garden ? (
            <div className="card h-48 animate-pulse bg-cream-100" />
          ) : (
            <>
              <div className="card flex flex-col items-center gap-6 p-7 sm:flex-row">
                <GardenVisual stage={garden.groupStage.stage} size="md" />
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-forest-500">
                    Shared Group Garden • Stage {garden.groupStage.stage}/5
                  </div>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-forest-900">
                    {garden.groupStage.label}
                  </h2>
                  <p className="mt-1.5 text-sm text-forest-600">
                    {garden.groupStage.description}
                  </p>
                  <div className="mt-3 text-xs font-medium text-forest-700">
                    {garden.totalCompleted} collective completions across{" "}
                    {garden.activeMembersCount} active members
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {garden.memberPlots.map((plot) => (
                  <div
                    key={plot.memberId}
                    className="card flex flex-col items-center p-5 text-center"
                  >
                    <GardenVisual stage={plot.stage.stage} size="sm" />
                    <div className="mt-3 flex items-center gap-2">
                      <span className="font-semibold text-forest-900">
                        {plot.displayName}
                        {plot.isMe ? " (You)" : ""}
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <RoleBadge role={plot.role} size="xs" />
                    </div>
                    <p className="mt-2 text-xs text-forest-600">
                      {plot.stage.label} • {plot.completedCount} completed
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === "leaderboard" && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-cream-200 bg-cream-50 text-xs uppercase tracking-wider text-forest-600">
                <tr>
                  <th className="px-5 py-3.5">Rank</th>
                  <th className="px-5 py-3.5">Person</th>
                  <th className="px-5 py-3.5">Group Role</th>
                  <th className="px-5 py-3.5 text-right">Completed</th>
                  <th className="px-5 py-3.5 text-right">Current Streak</th>
                  <th className="px-5 py-3.5 text-right">Best Streak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {leaderboard.map((row) => (
                  <tr
                    key={row.memberId}
                    className={row.isMe ? "bg-forest-50/50" : "bg-white"}
                  >
                    <td className="px-5 py-3.5 font-display text-lg font-semibold text-forest-700">
                      #{row.rank}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-forest-900">
                      {row.displayName}
                      {row.isMe && (
                        <span className="ml-1.5 text-xs text-forest-500">(You)</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <RoleBadge role={row.role} size="xs" />
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-forest-900">
                      {row.completedCount}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <span className="inline-flex items-center gap-1 font-medium text-forest-800">
                        <Flame className="h-3.5 w-3.5 text-terracotta-500" />
                        {row.currentStreak}d
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right text-forest-600">
                      {row.longestStreak}d
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "milestones" && (
        <div className="space-y-5">
          {isCreator && (
            <form onSubmit={handleCreateMilestone} className="card space-y-4 p-5">
              <h3 className="font-display text-lg font-semibold text-forest-900">
                Add a group milestone
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <input
                  className="input sm:col-span-2"
                  required
                  value={msTitle}
                  onChange={(e) => setMsTitle(e.target.value)}
                  placeholder="First 50 collective check-ins"
                />
                <input
                  className="input"
                  type="number"
                  min={1}
                  required
                  value={msTarget}
                  onChange={(e) => setMsTarget(e.target.value)}
                  placeholder="Target completions"
                />
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  className="input flex-1"
                  value={msDesc}
                  onChange={(e) => setMsDesc(e.target.value)}
                  placeholder="Optional note or celebration reward"
                />
                <button type="submit" className="btn-primary shrink-0">
                  <Plus className="h-4 w-4" />
                  Add Milestone
                </button>
              </div>
            </form>
          )}

          {detail.milestones.length === 0 ? (
            <div className="card p-10 text-center text-sm text-forest-600">
              No group milestones set yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {detail.milestones.map((ms) => (
                <div key={ms.id} className="card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-lg font-semibold text-forest-900">
                      {ms.title}
                    </h3>
                    {ms.reached && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-forest-100 px-2.5 py-0.5 text-xs font-semibold text-forest-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Reached
                      </span>
                    )}
                  </div>
                  {ms.description && (
                    <p className="mt-1 text-sm text-forest-600">{ms.description}</p>
                  )}
                  <div className="mt-4">
                    <div className="mb-1.5 flex justify-between text-xs font-medium text-forest-600">
                      <span>
                        {ms.currentCompletions} / {ms.targetCompletions} completions
                      </span>
                      <span>{ms.progressPct}%</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-cream-200">
                      <div
                        className="h-full rounded-full bg-forest-600 transition-all"
                        style={{ width: `${ms.progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "announcements" && (
        <div className="space-y-5">
          {isCreator && (
            <form onSubmit={handlePostAnnouncement} className="card space-y-4 p-5">
              <h3 className="font-display text-lg font-semibold text-forest-900">
                Post an announcement
              </h3>
              <input
                className="input"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Announcement headline"
              />
              <textarea
                className="input min-h-[90px]"
                required
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Share updates, encouragement, or schedule reminders..."
              />
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-sm text-forest-700">
                  <input
                    type="checkbox"
                    checked={annPinned}
                    onChange={(e) => setAnnPinned(e.target.checked)}
                    className="rounded border-cream-300 text-forest-700 focus:ring-forest-400"
                  />
                  Pin to top
                </label>
                <button type="submit" className="btn-primary">
                  Post Announcement
                </button>
              </div>
            </form>
          )}

          {detail.announcements.length === 0 ? (
            <div className="card p-10 text-center text-sm text-forest-600">
              No announcements posted in this group yet.
            </div>
          ) : (
            <div className="space-y-3">
              {detail.announcements.map((a) => (
                <div key={a.id} className="card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        {a.pinned && (
                          <Pin className="h-3.5 w-3.5 text-terracotta-500" />
                        )}
                        <h3 className="font-display text-lg font-semibold text-forest-900">
                          {a.title}
                        </h3>
                      </div>
                      <p className="mt-0.5 text-xs text-forest-500">
                        {a.authorDisplayName} •{" "}
                        {new Date(a.createdAt).toLocaleString()}
                      </p>
                    </div>
                    {isCreator && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAnnouncement(a.id)}
                        className="rounded-lg p-1.5 text-forest-400 hover:bg-red-50 hover:text-red-600"
                        title="Delete announcement"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-forest-700">
                    {a.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "members" && (
        <div className="card overflow-hidden">
          <div className="divide-y divide-cream-200">
            {detail.members.map((m) => (
              <div
                key={m.id}
                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-3.5">
                  {m.avatarUrl ? (
                    <img
                      src={m.avatarUrl}
                      alt={m.displayName}
                      className="h-10 w-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-forest-100 text-sm font-semibold text-forest-700">
                      {m.displayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-forest-900">
                        {m.displayName}
                        {m.isMe ? " (You)" : ""}
                      </span>
                      <RoleBadge role={m.role} size="xs" />
                    </div>
                    <div className="text-xs text-forest-500">
                      {m.fullName} • Joined{" "}
                      {new Date(m.joinedAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>

                {isCreator && !m.isMe && m.role === "MEMBER" && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setTransferTarget(m)}
                      className="btn-secondary py-1.5 text-xs"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Transfer Ownership
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m)}
                      className="btn-danger py-1.5 text-xs"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                )}

                {!isCreator && m.isMe && (
                  <button
                    type="button"
                    onClick={handleLeaveGroup}
                    className="btn-danger py-1.5 text-xs"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Leave Group
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "history" && (
        <div className="space-y-6">
          {!history ? (
            <div className="card h-48 animate-pulse bg-cream-100" />
          ) : (
            <>
              <div className="card p-5">
                <h3 className="font-display text-lg font-semibold text-forest-900">
                  Archived / Paused Quests
                </h3>
                {history.archivedQuests.length === 0 ? (
                  <p className="mt-2 text-sm text-forest-500">
                    No archived quests yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {history.archivedQuests.map((aq) => (
                      <div
                        key={aq.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cream-200 bg-cream-50 px-4 py-3 text-sm"
                      >
                        <div>
                          <span className="font-semibold text-forest-900">
                            {aq.title}
                          </span>
                          <span className="ml-2 text-xs text-forest-500">
                            {aq.startDate}
                            {aq.endDate ? ` → ${aq.endDate}` : ""}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-forest-600">
                          {aq.totalCompletions} completions • {aq.status}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card overflow-hidden">
                <div className="border-b border-cream-200 px-5 py-4">
                  <h3 className="font-display text-lg font-semibold text-forest-900">
                    Recent Progress Logs
                  </h3>
                </div>
                {history.recentLogs.length === 0 ? (
                  <p className="p-5 text-sm text-forest-500">
                    No progress history logged yet.
                  </p>
                ) : (
                  <div className="divide-y divide-cream-200">
                    {history.recentLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"
                      >
                        <div>
                          <span className="font-semibold text-forest-900">
                            {log.displayName}
                          </span>
                          <span className="mx-1.5 text-forest-400">logged</span>
                          <span className="font-medium text-forest-800">
                            {log.completedQuantity}/{log.targetQuantity}
                          </span>
                          <span className="mx-1.5 text-forest-400">on</span>
                          <span className="text-forest-700">{log.questTitle}</span>
                        </div>
                        <div className="text-xs text-forest-500">
                          {log.progressDate} • {log.completionStatus.replace("_", " ")}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {tab === "settings" && isCreator && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="card space-y-5 p-6 lg:col-span-7"
          >
            <h2 className="font-display text-xl font-semibold text-forest-900">
              Group Settings
            </h2>
            <div>
              <label className="label">Group name</label>
              <input
                className="input"
                required
                value={setName}
                onChange={(e) => setSetName(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Description</label>
              <textarea
                className="input min-h-[100px]"
                value={setDesc}
                onChange={(e) => setSetDesc(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Timezone</label>
                <input
                  className="input"
                  value={setTz}
                  onChange={(e) => setSetTz(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Status</label>
                <select
                  className="input"
                  value={setStatus}
                  onChange={(e) =>
                    setSetStatus(e.target.value as "ACTIVE" | "PAUSED" | "ARCHIVED")
                  }
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="PAUSED">PAUSED</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-forest-700">
              <input
                type="checkbox"
                checked={setInviteEnabled}
                onChange={(e) => setSetInviteEnabled(e.target.checked)}
                className="rounded border-cream-300 text-forest-700"
              />
              Allow new members to join using the invitation code
            </label>
            <div className="flex justify-end">
              <button type="submit" className="btn-primary">
                Save Settings
              </button>
            </div>
          </form>

          <div className="card space-y-5 p-6 lg:col-span-5">
            <h2 className="font-display text-xl font-semibold text-forest-900">
              Invitation Code
            </h2>
            <p className="text-sm text-forest-600">
              Share this code so anyone with a Quest-o-gram account can preview this
              group and join as a <strong>MEMBER</strong>.
            </p>
            <div className="rounded-xl border border-forest-200 bg-forest-50 p-4 text-center">
              <div className="font-mono text-2xl font-bold tracking-widest text-forest-900">
                {detail.group.invitationCode}
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              <button type="button" onClick={copyInvite} className="btn-secondary">
                {copiedInvite ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedInvite ? "Copied" : "Copy Invitation Code"}
              </button>
              <button
                type="button"
                onClick={handleRegenerateInvite}
                className="btn-secondary"
              >
                <RefreshCw className="h-4 w-4" />
                Regenerate Code
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Quest Modal */}
      <Modal
        open={questModalOpen}
        title={editingQuest ? "Edit Quest" : "Create Quest"}
        subtitle="Configure the quest target and schedule for all group members."
        onClose={() => setQuestModalOpen(false)}
      >
        <form onSubmit={handleSaveQuest} className="space-y-4">
          <div>
            <label className="label">Quest title</label>
            <input
              className="input"
              required
              minLength={2}
              value={qTitle}
              onChange={(e) => setQTitle(e.target.value)}
              placeholder="Read 20 pages"
            />
          </div>
          <div>
            <label className="label">Description</label>
            <textarea
              className="input min-h-[80px]"
              value={qDesc}
              onChange={(e) => setQDesc(e.target.value)}
              placeholder="Optional instructions or encouragement"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Quest type</label>
              <select
                className="input"
                value={qType}
                onChange={(e) => setQType(e.target.value as QuestItem["questType"])}
              >
                <option value="DAILY_HABIT">Daily Habit</option>
                <option value="QUANTITY_GOAL">Quantity Goal</option>
                <option value="STREAK_CHALLENGE">Streak Challenge</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </div>
            <div>
              <label className="label">Cadence</label>
              <select
                className="input"
                value={qCadence}
                onChange={(e) =>
                  setQCadence(
                    e.target.value as "daily" | "weekdays" | "weekly" | "custom"
                  )
                }
              >
                <option value="daily">Daily</option>
                <option value="weekdays">Weekdays</option>
                <option value="weekly">Weekly</option>
                <option value="custom">Custom</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Target quantity</label>
              <input
                className="input"
                type="number"
                min={0.1}
                step="any"
                required
                value={qTargetQty}
                onChange={(e) => setQTargetQty(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Unit</label>
              <input
                className="input"
                required
                value={qUnit}
                onChange={(e) => setQUnit(e.target.value)}
                placeholder="pages / minutes / check-in"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Start date</label>
              <input
                className="input"
                type="date"
                required
                value={qStart}
                onChange={(e) => setQStart(e.target.value)}
              />
            </div>
            <div>
              <label className="label">End date (optional)</label>
              <input
                className="input"
                type="date"
                value={qEnd}
                onChange={(e) => setQEnd(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setQuestModalOpen(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={qSaving} className="btn-primary">
              {qSaving
                ? "Saving..."
                : editingQuest
                ? "Save Changes"
                : "Create Quest"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Transfer Ownership Modal */}
      <Modal
        open={Boolean(transferTarget)}
        title="Transfer Group Ownership"
        subtitle="This action runs transactionally inside PostgreSQL."
        onClose={() => setTransferTarget(null)}
      >
        {transferTarget && (
          <div className="space-y-5">
            <p className="text-sm leading-relaxed text-forest-700">
              Transfer the <strong>CREATOR</strong> role for{" "}
              <strong>{detail.group.name}</strong> to{" "}
              <strong>{transferTarget.displayName}</strong>? Your membership role in
              this group will immediately change to <strong>MEMBER</strong>, and you
              will no longer have management controls here unless transferred back.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setTransferTarget(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={transferring}
                onClick={handleConfirmTransfer}
                className="btn-primary"
              >
                {transferring ? "Transferring..." : "Confirm Transfer"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
