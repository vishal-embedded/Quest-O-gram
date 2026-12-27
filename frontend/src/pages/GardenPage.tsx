import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Flame, Sprout } from "lucide-react";
import { apiRequest } from "../api";
import { GardenVisual } from "../components/GardenVisual";
import { RoleBadge } from "../components/RoleBadge";
import type { DashboardPayload } from "../types";

export function GardenPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<DashboardPayload>("/api/dashboard")
      .then(setData)
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Could not load garden.")
      )
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="card h-64 animate-pulse bg-cream-100" />;
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {error ?? "Garden unavailable."}
      </div>
    );
  }

  const { myGarden } = data;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">
          My Garden
        </h1>
        <p className="mt-1.5 text-sm text-forest-600">
          Every completed quest waters your garden across all groups you create or join.
        </p>
      </div>

      <div className="card flex flex-col items-center gap-8 p-8 md:flex-row">
        <GardenVisual stage={myGarden.stage.stage} size="lg" />
        <div className="flex-1 text-center md:text-left">
          <div className="text-xs font-semibold uppercase tracking-wider text-forest-500">
            Stage {myGarden.stage.stage} of 5
          </div>
          <h2 className="mt-1 font-display text-3xl font-semibold text-forest-900">
            {myGarden.stage.label}
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-forest-600">
            {myGarden.stage.description}
          </p>

          <div className="mt-5 max-w-md">
            <div className="mb-1.5 flex justify-between text-xs font-medium text-forest-600">
              <span>Growth to next stage</span>
              <span>{myGarden.stage.progressToNext}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-cream-200">
              <div
                className="h-full rounded-full bg-forest-600 transition-all"
                style={{ width: `${myGarden.stage.progressToNext}%` }}
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-6 text-sm md:justify-start">
            <div>
              <div className="text-xs uppercase tracking-wide text-forest-500">
                Total Completed
              </div>
              <div className="mt-0.5 font-display text-2xl font-semibold text-forest-900">
                {myGarden.totalCompleted}
              </div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wide text-forest-500">
                Current Streak
              </div>
              <div className="mt-0.5 inline-flex items-center gap-1 font-display text-2xl font-semibold text-forest-900">
                <Flame className="h-5 w-5 text-terracotta-500" />
                {myGarden.currentStreak}d
              </div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wide text-forest-500">
                Longest Streak
              </div>
              <div className="mt-0.5 font-display text-2xl font-semibold text-forest-900">
                {myGarden.longestStreak}d
              </div>
            </div>
          </div>
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-forest-900">
          Group Garden Plots
        </h2>

        {myGarden.plots.length === 0 ? (
          <div className="card flex flex-col items-center px-6 py-12 text-center">
            <Sprout className="h-8 w-8 text-forest-500" />
            <p className="mt-3 text-sm text-forest-600">
              Create or join a shared quest group to plant your first garden plot.
            </p>
            <div className="mt-5 flex gap-3">
              <Link to="/create" className="btn-primary">
                Create Shared Quest
              </Link>
              <Link to="/join" className="btn-secondary">
                Join with Code
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {myGarden.plots.map((plot) => (
              <Link
                key={plot.groupId}
                to={`/groups/${plot.groupId}`}
                className="card flex flex-col items-center p-6 text-center transition hover:border-forest-300 hover:shadow-md"
              >
                <GardenVisual stage={plot.stage.stage} size="sm" />
                <div className="mt-4">
                  <RoleBadge role={plot.role} size="xs" />
                </div>
                <h3 className="mt-2 font-display text-lg font-semibold text-forest-900">
                  {plot.groupName}
                </h3>
                <p className="mt-1 text-xs text-forest-600">
                  {plot.stage.label} • {plot.completedCount} completed check-ins
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-forest-700">
                  Visit group garden
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
