import { Router } from "express";
import { z } from "zod";
import { withUserQuery } from "../db.js";
import {
  asyncHandler,
  HttpError,
  requireAuth,
  requireGroupMembership,
} from "../middleware.js";
import {
  deriveCompletionStatus,
  isValidUuid,
  todayIsoDate,
} from "../utils.js";

const router = Router({ mergeParams: true });

router.use(requireAuth);

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const targetConfigSchema = z.object({
  target_quantity: z.number().positive().max(100_000).default(1),
  unit: z.string().trim().min(1).max(32).default("check-in"),
  cadence: z.enum(["daily", "weekdays", "weekly", "custom"]).default("daily"),
});

const createQuestSchema = z
  .object({
    title: z.string().trim().min(2, "Quest title must be at least 2 characters").max(120),
    description: z.string().trim().max(1500).optional().default(""),
    questType: z
      .enum(["DAILY_HABIT", "QUANTITY_GOAL", "STREAK_CHALLENGE", "CUSTOM"])
      .default("DAILY_HABIT"),
    targetConfiguration: targetConfigSchema.default({
      target_quantity: 1,
      unit: "check-in",
      cadence: "daily",
    }),
    startDate: z.string().regex(isoDateRegex, "startDate must be YYYY-MM-DD"),
    endDate: z
      .string()
      .regex(isoDateRegex, "endDate must be YYYY-MM-DD")
      .nullable()
      .optional(),
  })
  .refine((d) => !d.endDate || d.endDate >= d.startDate, {
    message: "End date cannot be earlier than start date",
    path: ["endDate"],
  });

const updateQuestSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1500).optional(),
  questType: z
    .enum(["DAILY_HABIT", "QUANTITY_GOAL", "STREAK_CHALLENGE", "CUSTOM"])
    .optional(),
  targetConfiguration: targetConfigSchema.optional(),
  startDate: z.string().regex(isoDateRegex, "startDate must be YYYY-MM-DD").optional(),
  endDate: z
    .string()
    .regex(isoDateRegex, "endDate must be YYYY-MM-DD")
    .nullable()
    .optional(),
  status: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]).optional(),
});

const updateProgressSchema = z.object({
  progressDate: z.string().regex(isoDateRegex, "progressDate must be YYYY-MM-DD").optional(),
  completedQuantity: z.number().min(0).max(100_000),
  // Explicit guard: if a client tries to pass another member's ID, reject it clearly.
  memberId: z.string().uuid().optional(),
});

// List quests for a group + progress for selected date (default today in group timezone)
router.get(
  "/",
  requireGroupMembership(),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const myMembership = req.membership!;
    const userId = req.user!.id;
    const includeArchived = req.query.includeArchived === "true";
    const requestedDate =
      typeof req.query.date === "string" && isoDateRegex.test(req.query.date)
        ? req.query.date
        : null;

    const payload = await withUserQuery(userId, async (client) => {
      const groupRes = await client.query<{ timezone: string }>(
        "SELECT timezone FROM groups WHERE id = $1",
        [groupId]
      );
      const selectedDate =
        requestedDate ?? todayIsoDate(groupRes.rows[0]?.timezone ?? "UTC");

      const questsRes = await client.query<{
        id: string;
        group_id: string;
        title: string;
        description: string;
        quest_type: string;
        target_configuration: {
          target_quantity: number;
          unit: string;
          cadence: string;
        };
        start_date: string;
        end_date: string | null;
        status: string;
        created_by: string;
        created_at: string;
      }>(
        `SELECT id, group_id, title, description, quest_type, target_configuration, start_date, end_date, status, created_by, created_at
         FROM quests
         WHERE group_id = $1
           ${includeArchived ? "" : "AND status <> 'ARCHIVED'"}
         ORDER BY CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END, created_at DESC`,
        [groupId]
      );

      const progressRes = await client.query<{
        id: string;
        quest_id: string;
        member_id: string;
        user_id: string;
        display_name: string;
        avatar_url: string | null;
        role: "CREATOR" | "MEMBER";
        progress_date: string;
        completed_quantity: number;
        target_quantity: number;
        completion_status: string;
        updated_at: string;
      }>(
        `SELECT
           qp.id,
           qp.quest_id,
           qp.member_id,
           gm.user_id,
           p.display_name,
           p.avatar_url,
           gm.role,
           qp.progress_date,
           qp.completed_quantity,
           qp.target_quantity,
           qp.completion_status,
           qp.updated_at
         FROM quest_progress qp
         JOIN quests q ON q.id = qp.quest_id
         JOIN group_members gm ON gm.id = qp.member_id
         JOIN profiles p ON p.id = gm.user_id
         WHERE q.group_id = $1
           AND qp.progress_date = $2::date
           AND gm.status = 'ACTIVE'
         ORDER BY p.display_name ASC`,
        [groupId, selectedDate]
      );

      const progressByQuest = new Map<
        string,
        Array<{
          id: string;
          memberId: string;
          userId: string;
          displayName: string;
          avatarUrl: string | null;
          role: "CREATOR" | "MEMBER";
          progressDate: string;
          completedQuantity: number;
          targetQuantity: number;
          completionStatus: string;
          updatedAt: string;
          isMe: boolean;
        }>
      >();

      for (const p of progressRes.rows) {
        const list = progressByQuest.get(p.quest_id) ?? [];
        list.push({
          id: p.id,
          memberId: p.member_id,
          userId: p.user_id,
          displayName: p.display_name,
          avatarUrl: p.avatar_url,
          role: p.role,
          progressDate: p.progress_date,
          completedQuantity: Number(p.completed_quantity),
          targetQuantity: Number(p.target_quantity),
          completionStatus: p.completion_status,
          updatedAt: p.updated_at,
          isMe: p.member_id === myMembership.id,
        });
        progressByQuest.set(p.quest_id, list);
      }

      const quests = questsRes.rows.map((q) => {
        const memberProgress = progressByQuest.get(q.id) ?? [];
        const myProgress = memberProgress.find((p) => p.memberId === myMembership.id) ?? null;
        return {
          id: q.id,
          groupId: q.group_id,
          title: q.title,
          description: q.description,
          questType: q.quest_type,
          targetConfiguration: q.target_configuration,
          startDate: q.start_date,
          endDate: q.end_date,
          status: q.status,
          createdBy: q.created_by,
          createdAt: q.created_at,
          myProgress,
          memberProgress,
        };
      });

      return { selectedDate, quests };
    });

    res.json(payload);
  })
);

// Create a quest (CREATOR only)
router.post(
  "/",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const userId = req.user!.id;
    const input = createQuestSchema.parse(req.body);

    const quest = await withUserQuery(userId, async (client) => {
      const result = await client.query<{
        id: string;
        group_id: string;
        title: string;
        description: string;
        quest_type: string;
        target_configuration: {
          target_quantity: number;
          unit: string;
          cadence: string;
        };
        start_date: string;
        end_date: string | null;
        status: string;
        created_by: string;
        created_at: string;
      }>(
        `INSERT INTO quests (group_id, title, description, quest_type, target_configuration, start_date, end_date, created_by)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::date, $7::date, $8)
         RETURNING id, group_id, title, description, quest_type, target_configuration, start_date, end_date, status, created_by, created_at`,
        [
          groupId,
          input.title,
          input.description,
          input.questType,
          JSON.stringify(input.targetConfiguration),
          input.startDate,
          input.endDate ?? null,
          userId,
        ]
      );
      return result.rows[0];
    });

    res.status(201).json({
      quest: {
        id: quest.id,
        groupId: quest.group_id,
        title: quest.title,
        description: quest.description,
        questType: quest.quest_type,
        targetConfiguration: quest.target_configuration,
        startDate: quest.start_date,
        endDate: quest.end_date,
        status: quest.status,
        createdBy: quest.created_by,
        createdAt: quest.created_at,
      },
    });
  })
);

// Update / archive a quest (CREATOR only)
router.patch(
  "/:questId",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const { groupId, questId } = req.params;
    if (!isValidUuid(questId)) {
      throw new HttpError(400, "Invalid quest ID.");
    }
    const input = updateQuestSchema.parse(req.body);
    const userId = req.user!.id;

    const updated = await withUserQuery(userId, async (client) => {
      const existingRes = await client.query<{
        id: string;
        start_date: string;
        end_date: string | null;
      }>("SELECT id, start_date, end_date FROM quests WHERE id = $1 AND group_id = $2", [
        questId,
        groupId,
      ]);
      if (existingRes.rowCount === 0) {
        throw new HttpError(404, "Quest not found in this group.", "NOT_FOUND");
      }

      const nextStart = input.startDate ?? existingRes.rows[0].start_date;
      const nextEnd =
        input.endDate === undefined ? existingRes.rows[0].end_date : input.endDate;
      if (nextEnd && nextEnd < nextStart) {
        throw new HttpError(
          400,
          "End date cannot be earlier than start date.",
          "INVALID_SCHEDULE"
        );
      }

      const sets: string[] = [];
      const values: unknown[] = [];
      if (input.title !== undefined) {
        values.push(input.title);
        sets.push(`title = $${values.length}`);
      }
      if (input.description !== undefined) {
        values.push(input.description);
        sets.push(`description = $${values.length}`);
      }
      if (input.questType !== undefined) {
        values.push(input.questType);
        sets.push(`quest_type = $${values.length}`);
      }
      if (input.targetConfiguration !== undefined) {
        values.push(JSON.stringify(input.targetConfiguration));
        sets.push(`target_configuration = $${values.length}::jsonb`);
      }
      if (input.startDate !== undefined) {
        values.push(input.startDate);
        sets.push(`start_date = $${values.length}::date`);
      }
      if (input.endDate !== undefined) {
        values.push(input.endDate);
        sets.push(`end_date = $${values.length}::date`);
      }
      if (input.status !== undefined) {
        values.push(input.status);
        sets.push(`status = $${values.length}`);
      }

      if (sets.length === 0) {
        throw new HttpError(400, "No quest fields provided to update.");
      }

      values.push(questId, groupId);
      const result = await client.query(
        `UPDATE quests
         SET ${sets.join(", ")}
         WHERE id = $${values.length - 1} AND group_id = $${values.length}
         RETURNING id, group_id, title, description, quest_type, target_configuration, start_date, end_date, status, created_by, created_at`,
        values
      );
      return result.rows[0];
    });

    res.json({
      quest: {
        id: updated.id,
        groupId: updated.group_id,
        title: updated.title,
        description: updated.description,
        questType: updated.quest_type,
        targetConfiguration: updated.target_configuration,
        startDate: updated.start_date,
        endDate: updated.end_date,
        status: updated.status,
        createdBy: updated.created_by,
        createdAt: updated.created_at,
      },
    });
  })
);

// Delete a quest permanently (CREATOR only)
router.delete(
  "/:questId",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const { groupId, questId } = req.params;
    if (!isValidUuid(questId)) {
      throw new HttpError(400, "Invalid quest ID.");
    }

    await withUserQuery(req.user!.id, async (client) => {
      const result = await client.query(
        "DELETE FROM quests WHERE id = $1 AND group_id = $2",
        [questId, groupId]
      );
      if (result.rowCount === 0) {
        throw new HttpError(404, "Quest not found in this group.", "NOT_FOUND");
      }
    });

    res.json({ deleted: true });
  })
);

// View all members' progress for a specific quest
router.get(
  "/:questId/progress",
  requireGroupMembership(),
  asyncHandler(async (req, res) => {
    const { groupId, questId } = req.params;
    if (!isValidUuid(questId)) {
      throw new HttpError(400, "Invalid quest ID.");
    }

    const userId = req.user!.id;
    const progress = await withUserQuery(userId, async (client) => {
      const questCheck = await client.query(
        "SELECT id FROM quests WHERE id = $1 AND group_id = $2",
        [questId, groupId]
      );
      if (questCheck.rowCount === 0) {
        throw new HttpError(404, "Quest not found in this group.", "NOT_FOUND");
      }

      const result = await client.query<{
        id: string;
        member_id: string;
        user_id: string;
        display_name: string;
        role: "CREATOR" | "MEMBER";
        progress_date: string;
        completed_quantity: number;
        target_quantity: number;
        completion_status: string;
        updated_at: string;
      }>(
        `SELECT
           qp.id,
           qp.member_id,
           gm.user_id,
           p.display_name,
           gm.role,
           qp.progress_date,
           qp.completed_quantity,
           qp.target_quantity,
           qp.completion_status,
           qp.updated_at
         FROM quest_progress qp
         JOIN group_members gm ON gm.id = qp.member_id
         JOIN profiles p ON p.id = gm.user_id
         WHERE qp.quest_id = $1 AND gm.status = 'ACTIVE'
         ORDER BY qp.progress_date DESC, p.display_name ASC
         LIMIT 200`,
        [questId]
      );

      return result.rows.map((r) => ({
        id: r.id,
        memberId: r.member_id,
        userId: r.user_id,
        displayName: r.display_name,
        role: r.role,
        progressDate: r.progress_date,
        completedQuantity: Number(r.completed_quantity),
        targetQuantity: Number(r.target_quantity),
        completionStatus: r.completion_status,
        updatedAt: r.updated_at,
        isMe: r.member_id === req.membership!.id,
      }));
    });

    res.json({ progress });
  })
);

// Update ONLY the authenticated caller's own daily progress for a quest
router.put(
  "/:questId/progress",
  requireGroupMembership(),
  asyncHandler(async (req, res) => {
    const { groupId, questId } = req.params;
    if (!isValidUuid(questId)) {
      throw new HttpError(400, "Invalid quest ID.");
    }

    const input = updateProgressSchema.parse(req.body);
    const myMembership = req.membership!;
    const userId = req.user!.id;

    // Never allow any user (even CREATOR) to modify another member's progress
    if (input.memberId && input.memberId !== myMembership.id) {
      throw new HttpError(
        403,
        "You can only update your own quest progress.",
        "CANNOT_EDIT_OTHER_MEMBER_PROGRESS"
      );
    }

    const progress = await withUserQuery(userId, async (client) => {
      const questRes = await client.query<{
        id: string;
        status: string;
        target_configuration: { target_quantity?: number };
        timezone: string;
      }>(
        `SELECT q.id, q.status, q.target_configuration, g.timezone
         FROM quests q
         JOIN groups g ON g.id = q.group_id
         WHERE q.id = $1 AND q.group_id = $2`,
        [questId, groupId]
      );

      if (questRes.rowCount === 0) {
        throw new HttpError(404, "Quest not found in this group.", "NOT_FOUND");
      }

      const quest = questRes.rows[0];
      if (quest.status !== "ACTIVE") {
        throw new HttpError(
          400,
          "Progress can only be logged for ACTIVE quests.",
          "QUEST_NOT_ACTIVE"
        );
      }

      const targetQuantity = Number(quest.target_configuration?.target_quantity ?? 1);
      const progressDate = input.progressDate ?? todayIsoDate(quest.timezone);
      const completionStatus = deriveCompletionStatus(
        input.completedQuantity,
        targetQuantity
      );

      const upsert = await client.query<{
        id: string;
        quest_id: string;
        member_id: string;
        progress_date: string;
        completed_quantity: number;
        target_quantity: number;
        completion_status: string;
        updated_at: string;
      }>(
        `INSERT INTO quest_progress (
           quest_id,
           member_id,
           progress_date,
           completed_quantity,
           target_quantity,
           completion_status
         )
         VALUES ($1, $2, $3::date, $4, $5, $6)
         ON CONFLICT (quest_id, member_id, progress_date)
         DO UPDATE SET
           completed_quantity = EXCLUDED.completed_quantity,
           target_quantity = EXCLUDED.target_quantity,
           completion_status = EXCLUDED.completion_status,
           updated_at = now()
         RETURNING id, quest_id, member_id, progress_date, completed_quantity, target_quantity, completion_status, updated_at`,
        [
          questId,
          myMembership.id,
          progressDate,
          input.completedQuantity,
          targetQuantity,
          completionStatus,
        ]
      );

      const row = upsert.rows[0];
      return {
        id: row.id,
        questId: row.quest_id,
        memberId: row.member_id,
        progressDate: row.progress_date,
        completedQuantity: Number(row.completed_quantity),
        targetQuantity: Number(row.target_quantity),
        completionStatus: row.completion_status,
        updatedAt: row.updated_at,
      };
    });

    res.json({ progress });
  })
);

export default router;
