export type GroupRole = "CREATOR" | "MEMBER";

export interface UserProfile {
  id: string;
  email: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  fullName: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
  createdGroupsCount: number;
  joinedGroupsCount: number;
}

export interface GardenStageInfo {
  stage: number;
  label: string;
  description: string;
  progressToNext: number;
}

export interface GroupSummary {
  id: string;
  name: string;
  description: string;
  invitationCode: string | null;
  inviteEnabled: boolean;
  timezone: string;
  status: "ACTIVE" | "PAUSED" | "ARCHIVED";
  createdAt: string;
  memberId: string;
  role: GroupRole;
  joinedAt: string;
  memberCount: number;
  activeQuestsCount: number;
  myCompletedCount?: number;
  myTodayCompleted?: number;
  garden?: GardenStageInfo;
}

export interface DashboardPayload {
  createdGroups: GroupSummary[];
  joinedGroups: GroupSummary[];
  stats: {
    createdCount: number;
    joinedCount: number;
    totalActiveQuests: number;
    totalCompleted: number;
    totalTodayCompleted: number;
    todayCompletionRate: number;
    currentStreak: number;
    longestStreak: number;
  };
  myGarden: {
    stage: GardenStageInfo;
    totalCompleted: number;
    currentStreak: number;
    longestStreak: number;
    plots: Array<{
      groupId: string;
      groupName: string;
      role: GroupRole;
      completedCount: number;
      stage: GardenStageInfo;
    }>;
  };
}

export interface GroupMember {
  id: string;
  userId: string;
  role: GroupRole;
  joinedAt: string;
  status: string;
  fullName: string;
  displayName: string;
  avatarUrl: string | null;
  isMe: boolean;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  authorId: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
}

export interface Milestone {
  id: string;
  title: string;
  description: string;
  targetCompletions: number;
  currentCompletions: number;
  progressPct: number;
  reached: boolean;
  status: string;
  createdAt: string;
}

export interface GroupDetailPayload {
  group: {
    id: string;
    name: string;
    description: string;
    invitationCode: string | null;
    inviteEnabled: boolean;
    createdBy: string;
    timezone: string;
    createdAt: string;
    status: "ACTIVE" | "PAUSED" | "ARCHIVED";
  };
  myMembership: {
    id: string;
    role: GroupRole;
    status: string;
  };
  members: GroupMember[];
  announcements: Announcement[];
  milestones: Milestone[];
  totalGroupCompletions: number;
}

export interface QuestTargetConfig {
  target_quantity: number;
  unit: string;
  cadence: "daily" | "weekdays" | "weekly" | "custom";
}

export interface QuestProgressEntry {
  id: string;
  memberId: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  role: GroupRole;
  progressDate: string;
  completedQuantity: number;
  targetQuantity: number;
  completionStatus: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
  updatedAt: string;
  isMe: boolean;
}

export interface QuestItem {
  id: string;
  groupId: string;
  title: string;
  description: string;
  questType: "DAILY_HABIT" | "QUANTITY_GOAL" | "STREAK_CHALLENGE" | "CUSTOM";
  targetConfiguration: QuestTargetConfig;
  startDate: string;
  endDate: string | null;
  status: "ACTIVE" | "PAUSED" | "ARCHIVED";
  createdBy: string;
  createdAt: string;
  myProgress: QuestProgressEntry | null;
  memberProgress: QuestProgressEntry[];
}

export interface GroupGardenPayload {
  groupStage: GardenStageInfo;
  totalCompleted: number;
  activeMembersCount: number;
  memberPlots: Array<{
    memberId: string;
    userId: string;
    displayName: string;
    avatarUrl: string | null;
    role: GroupRole;
    completedCount: number;
    inProgressCount: number;
    todayCompleted: number;
    isMe: boolean;
    stage: GardenStageInfo;
  }>;
}

export interface LeaderboardEntry {
  rank: number;
  memberId: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  role: GroupRole;
  completedCount: number;
  totalQuantityCompleted: number;
  currentStreak: number;
  longestStreak: number;
  isMe: boolean;
}

export interface HistoryPayload {
  archivedQuests: Array<{
    id: string;
    title: string;
    description: string;
    questType: string;
    startDate: string;
    endDate: string | null;
    status: string;
    totalCompletions: number;
  }>;
  recentLogs: Array<{
    id: string;
    questId: string;
    questTitle: string;
    memberId: string;
    displayName: string;
    role: GroupRole;
    progressDate: string;
    completedQuantity: number;
    targetQuantity: number;
    completionStatus: string;
    updatedAt: string;
  }>;
}
