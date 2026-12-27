import { Router } from "express";
import { withUserQuery } from "../db.js";
import { asyncHandler, requireAuth } from "../middleware.js";
import { computeGardenStage, computeStreaks, todayIsoDate } from "../utils.js";

const router = Router();

router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const today = todayIsoDate("UTC");

    const data = await withUserQuery(userId, async (client) => {
      const groupsRes = await client.query<{
        id: string;
        name: string;
        description: string;
        invitation_code: string;
        invite_enabled: boolean;
        timezone: string;
        status: string;
        created_at: string;
        member_id: string;
        role: "CREATOR" | "MEMBER";
        joined_at: string;
        member_count: string;
        active_quests_count: string;
        my_completed_count: string;
        my_today_completed: string;
      }>(
        `SELECT
           g.id,
           g.name,
           g.description,
           CASE WHEN gm.role = 'CREATOR' THEN g.invitation_code ELSE NULL END AS invitation_code,
           g.invite_enabled,
           g.timezone,
           g.status,
           g.created_at,
           gm.id AS member_id,
           gm.role,
           gm.joined_at,
           (SELECT COUNT(*) FROM group_members m2 WHERE m2.group_id = g.id AND m2.status = 'ACTIVE') AS member_count,
           (SELECT COUNT(*) FROM quests q WHERE q.group_id = g.id AND q.status = 'ACTIVE') AS active_quests_count,
           (
             SELECT COUNT(*)
             FROM quest_progress qp
             JOIN quests q ON q.id = qp.quest_id
             WHERE qp.member_id = gm.id
               AND q.group_id = g.id
               AND qp.completion_status = 'COMPLETED'
           ) AS my_completed_count,
           (
             SELECT COUNT(*)
             FROM quest_progress qp
             JOIN quests q ON q.id = qp.quest_id
             WHERE qp.member_id = gm.id
               AND q.group_id = g.id
               AND qp.progress_date = $2::date
               AND qp.completion_status = 'COMPLETED'
           ) AS my_today_completed
         FROM group_members gm
         JOIN groups g ON g.id = gm.group_id
         WHERE gm.user_id = $1
           AND gm.status = 'ACTIVE'
         ORDER BY gm.joined_at DESC`,
        [userId, today]
      );

      const completedDatesRes = await client.query<{ progress_date: string }>(
        `SELECT DISTINCT qp.progress_date
         FROM quest_progress qp
         JOIN group_members gm ON gm.id = qp.member_id
         WHERE gm.user_id = $1
           AND gm.status = 'ACTIVE'
           AND qp.completion_status = 'COMPLETED'
         ORDER BY qp.progress_date ASC`,
        [userId]
      );

      const groups = groupsRes.rows.map((row) => {
        const activeQuestsCount = Number(row.active_quests_count);
        const myCompletedCount = Number(row.my_completed_count);
        const myTodayCompleted = Number(row.my_today_completed);
        const approxRate =
          activeQuestsCount > 0
            ? Math.min(100, Math.round((myCompletedCount / (activeQuestsCount * 3)) * 100))
            : myCompletedCount > 0
            ? 100
            : 0;
        const garden = computeGardenStage(myCompletedCount, approxRate);

        return {
          id: row.id,
          name: row.name,
          description: row.description,
          invitationCode: row.invitation_code,
          inviteEnabled: row.invite_enabled,
          timezone: row.timezone,
          status: row.status,
          createdAt: row.created_at,
          memberId: row.member_id,
          role: row.role,
          joinedAt: row.joined_at,
          memberCount: Number(row.member_count),
          activeQuestsCount,
          myCompletedCount,
          myTodayCompleted,
          garden,
        };
      });

      const createdGroups = groups.filter((g) => g.role === "CREATOR");
      const joinedGroups = groups.filter((g) => g.role === "MEMBER");

      const totalCompleted = groups.reduce((acc, g) => acc + g.myCompletedCount, 0);
      const totalTodayCompleted = groups.reduce((acc, g) => acc + g.myTodayCompleted, 0);
      const totalActiveQuests = groups.reduce((acc, g) => acc + g.activeQuestsCount, 0);
      const overallRate =
        totalActiveQuests > 0
          ? Math.min(100, Math.round((totalTodayCompleted / totalActiveQuests) * 100))
          : 0;

      const streaks = computeStreaks(
        completedDatesRes.rows.map((r) => r.progress_date),
        today
      );

      return {
        createdGroups,
        joinedGroups,
        stats: {
          createdCount: createdGroups.length,
          joinedCount: joinedGroups.length,
          totalActiveQuests,
          totalCompleted,
          totalTodayCompleted,
          todayCompletionRate: overallRate,
          currentStreak: streaks.currentStreak,
          longestStreak: streaks.longestStreak,
        },
        myGarden: {
          stage: computeGardenStage(totalCompleted, overallRate),
          totalCompleted,
          currentStreak: streaks.currentStreak,
          longestStreak: streaks.longestStreak,
          plots: groups.map((g) => ({
            groupId: g.id,
            groupName: g.name,
            role: g.role,
            completedCount: g.myCompletedCount,
            stage: g.garden,
          })),
        },
      };
    });

    res.json(data);
  })
);

export default router;
