import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Flame,
  KeyRound,
  PlusCircle,
  Sprout,
  Target,
  Users,
} from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../auth-context";
import { GardenVisual } from "../components/GardenVisual";
import { RoleBadge } from "../components/RoleBadge";
import type { DashboardPayload, GroupSummary } from "../types";

export function DashboardPage({
  view = "all",
}: {
  view?: "all" | "created" | "joined";
}) {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await apiRequest<DashboardPayload>("/api/dashboard");
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function renderGroupCard(group: GroupSummary) {
    return (
      <Link
        key={group.id}
        to={`/groups/${group.id}`}
        className="card group flex flex-col justify-between p-5 transition hover:-translate-y-0.5 hover:border-forest-300 hover:shadow-md"
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-lg font-semibold text-forest-900 group-hover:text-forest-700">
              {group.name}
            </h3>
            <RoleBadge role={group.role} size="xs" />
          </div>
          <p className="mt-2 line-clamp-2 text-sm text-forest-600">
            {group.description || "A shared quest group growing daily habits together."}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-cream-200 pt-3.5 text-xs text-forest-600">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {group.memberCount} {group.memberCount === 1 ? "member" : "members"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Target className="h-3.5 w-3.5" />
              {group.activeQuestsCount} active
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-semibold text-forest-700">
            Open
            <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
          </span>
        </div>
      </Link>
    );
  }

  const pageTitle =
    view === "created"
      ? "My Shared Quests"
      : view === "joined"
      ? "Joined Quests"
      : `Welcome back, ${user?.displayName ?? ""}`;

  const pageSubtitle =
    view === "created"
      ? "Groups where you hold the CREATOR role and manage quests, schedules, members, and invite codes."
      : view === "joined"
      ? "Groups created by others where you participate as a MEMBER and log your own daily progress."
      : "Your personal hub across every quest group you create or join.";

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold text-forest-900">
            {pageTitle}
          </h1>
          <p className="mt-1.5 text-sm text-forest-600">{pageSubtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link to="/join" className="btn-secondary">
            <KeyRound className="h-4 w-4" />
            Join with Code
          </Link>
          <Link to="/create" className="btn-primary">
            <PlusCircle className="h-4 w-4" />
            Create Shared Quest
          </Link>
        </div>
      </div>

      {!user?.emailVerified && view === "all" && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900 sm:flex-row sm:items-center">
          <span>
            Your email address isn&apos;t verified yet. Visit your profile to resend a
            verification link.
          </span>
          <Link
            to="/profile"
            className="shrink-0 font-semibold text-amber-900 underline underline-offset-2"
          >
            Go to My Profile
          </Link>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card h-40 animate-pulse bg-cream-100" />
          ))}
        </div>
      ) : data ? (
        <>
          {view === "all" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:col-span-8">
                <div className="card p-5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-forest-500">
                    My Shared Quests
                  </div>
                  <div className="mt-2 font-display text-3xl font-semibold text-forest-900">
                    {data.stats.createdCount}
                  </div>
                  <div className="mt-1 text-xs text-forest-500">CREATOR role</div>
                </div>
                <div className="card p-5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-forest-500">
                    Joined Quests
                  </div>
                  <div className="mt-2 font-display text-3xl font-semibold text-forest-900">
                    {data.stats.joinedCount}
                  </div>
                  <div className="mt-1 text-xs text-forest-500">MEMBER role</div>
                </div>
                <div className="card p-5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-forest-500">
                    Completed Logs
                  </div>
                  <div className="mt-2 font-display text-3xl font-semibold text-forest-900">
                    {data.stats.totalCompleted}
                  </div>
                  <div className="mt-1 text-xs text-forest-500">
                    {data.stats.totalTodayCompleted} today
                  </div>
                </div>
                <div className="card p-5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-forest-500">
                    Current Streak
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1.5 font-display text-3xl font-semibold text-forest-900">
                    <Flame className="h-6 w-6 text-terracotta-500" />
                    {data.stats.currentStreak}
                  </div>
                  <div className="mt-1 text-xs text-forest-500">
                    Best: {data.stats.longestStreak} days
                  </div>
                </div>
              </div>

              <Link
                to="/garden"
                className="card flex items-center gap-4 p-5 transition hover:border-forest-300 lg:col-span-4"
              >
                <GardenVisual stage={data.myGarden.stage.stage} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-forest-500">
                    My Garden
                  </div>
                  <div className="mt-0.5 font-display text-lg font-semibold text-forest-900">
                    {data.myGarden.stage.label}
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-cream-200">
                    <div
                      className="h-full rounded-full bg-forest-600 transition-all"
                      style={{ width: `${data.myGarden.stage.progressToNext}%` }}
                    />
                  </div>
                  <div className="mt-1.5 text-xs text-forest-500">
                    Stage {data.myGarden.stage.stage} of 5
                  </div>
                </div>
              </Link>
            </div>
          )}

          {(view === "all" || view === "created") && (
            <section className="space-y-4">
              {view === "all" && (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-display text-xl font-semibold text-forest-900">
                      My Shared Quests
                    </h2>
                    <span className="rounded-full bg-forest-100 px-2.5 py-0.5 text-xs font-semibold text-forest-700">
                      {data.createdGroups.length}
                    </span>
                  </div>
                  <Link
                    to="/my-shared-quests"
                    className="text-sm font-medium text-forest-700 hover:underline"
                  >
                    View all
                  </Link>
                </div>
              )}

              {data.createdGroups.length === 0 ? (
                <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-50 text-forest-600">
                    <Sprout className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-forest-900">
                    No created quest groups yet
                  </h3>
                  <p className="mt-1.5 max-w-md text-sm text-forest-600">
                    Start a shared quest group to receive the CREATOR role for that group,
                    generate an invitation code, and invite friends.
                  </p>
                  <Link to="/create" className="btn-primary mt-5">
                    <PlusCircle className="h-4 w-4" />
                    Create Shared Quest
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {data.createdGroups.map(renderGroupCard)}
                </div>
              )}
            </section>
          )}

          {(view === "all" || view === "joined") && (
            <section className="space-y-4">
              {view === "all" && (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-display text-xl font-semibold text-forest-900">
                      Joined Quests
                    </h2>
                    <span className="rounded-full bg-cream-200 px-2.5 py-0.5 text-xs font-semibold text-forest-700">
                      {data.joinedGroups.length}
                    </span>
                  </div>
                  <Link
                    to="/joined-quests"
                    className="text-sm font-medium text-forest-700 hover:underline"
                  >
                    View all
                  </Link>
                </div>
              )}

              {data.joinedGroups.length === 0 ? (
                <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cream-100 text-forest-600">
                    <KeyRound className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-forest-900">
                    No joined quest groups yet
                  </h3>
                  <p className="mt-1.5 max-w-md text-sm text-forest-600">
                    Have an invitation code? Preview the group details and join as a
                    MEMBER with the same account.
                  </p>
                  <Link to="/join" className="btn-secondary mt-5">
                    <KeyRound className="h-4 w-4" />
                    Join with Invitation Code
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {data.joinedGroups.map(renderGroupCard)}
                </div>
              )}
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
