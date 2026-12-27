import crypto from "node:crypto";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateInvitationCode(): string {
  const bytes = crypto.randomBytes(8);
  let part1 = "";
  let part2 = "";
  for (let i = 0; i < 4; i++) {
    part1 += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
    part2 += INVITE_ALPHABET[bytes[i + 4] % INVITE_ALPHABET.length];
  }
  return `QG-${part1}-${part2}`;
}

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function deriveCompletionStatus(
  completedQuantity: number,
  targetQuantity: number
): "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" {
  if (completedQuantity <= 0) return "NOT_STARTED";
  if (completedQuantity >= targetQuantity) return "COMPLETED";
  return "IN_PROGRESS";
}

export interface GardenStageInfo {
  stage: number;
  label: string;
  description: string;
  progressToNext: number;
}

/**
 * Calculates botanical garden growth stage from completion ratio and total completions.
 */
export function computeGardenStage(completedCount: number, completionRatePct: number): GardenStageInfo {
  const score = completedCount * 10 + Math.round(completionRatePct * 0.5);
  if (score >= 220) {
    return {
      stage: 5,
      label: "Flourishing Grove",
      description: "Consistent daily quests have grown a lush, blooming sanctuary.",
      progressToNext: 100,
    };
  }
  if (score >= 130) {
    return {
      stage: 4,
      label: "Blooming Canopy",
      description: "Strong momentum is filling your garden with vivid blossoms.",
      progressToNext: Math.min(100, Math.round(((score - 130) / 90) * 100)),
    };
  }
  if (score >= 65) {
    return {
      stage: 3,
      label: "Budding Shrub",
      description: "Steady habits are taking root and buds are beginning to open.",
      progressToNext: Math.min(100, Math.round(((score - 65) / 65) * 100)),
    };
  }
  if (score >= 20) {
    return {
      stage: 2,
      label: "Leafy Sprout",
      description: "Your first check-ins have brought healthy green shoots above the soil.",
      progressToNext: Math.min(100, Math.round(((score - 20) / 45) * 100)),
    };
  }
  return {
    stage: 1,
    label: "Planted Seed",
    description: "Complete quest check-ins to water the soil and sprout your garden.",
    progressToNext: Math.min(100, Math.round((score / 20) * 100)),
  };
}

export function todayIsoDate(timezone = "UTC"): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Computes the longest and current daily completion streak given sorted unique YYYY-MM-DD strings.
 */
export function computeStreaks(completedDates: string[], today: string): {
  currentStreak: number;
  longestStreak: number;
} {
  if (completedDates.length === 0) return { currentStreak: 0, longestStreak: 0 };

  const uniqueSorted = Array.from(new Set(completedDates)).sort();
  let longestStreak = 1;
  let run = 1;

  for (let i = 1; i < uniqueSorted.length; i++) {
    const prev = Date.parse(`${uniqueSorted[i - 1]}T00:00:00Z`);
    const curr = Date.parse(`${uniqueSorted[i]}T00:00:00Z`);
    const diffDays = Math.round((curr - prev) / 86_400_000);
    if (diffDays === 1) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else if (diffDays > 1) {
      run = 1;
    }
  }

  // Current streak counts backward from today or yesterday
  const dateSet = new Set(uniqueSorted);
  let cursor = Date.parse(`${today}T00:00:00Z`);
  if (!dateSet.has(today)) {
    cursor -= 86_400_000;
    const yesterday = new Date(cursor).toISOString().slice(0, 10);
    if (!dateSet.has(yesterday)) {
      return { currentStreak: 0, longestStreak };
    }
  }

  let currentStreak = 0;
  while (dateSet.has(new Date(cursor).toISOString().slice(0, 10))) {
    currentStreak += 1;
    cursor -= 86_400_000;
  }

  return { currentStreak, longestStreak };
}
