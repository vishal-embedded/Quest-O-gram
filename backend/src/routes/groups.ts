import { Router } from "express";
import { z } from "zod";
import { pool, withUserQuery } from "../db.js";
import {
  asyncHandler,
  HttpError,
  requireAuth,
  requireGroupMembership,
} from "../middleware.js";
import {
  computeGardenStage,
  computeStreaks,
  generateInvitationCode,
  isValidUuid,
  normalizeInviteCode,
  todayIsoDate,
} from "../utils.js";

const router = Router();

router.use(requireAuth);

const createGroupSchema = z.object({
  name: z.string().trim().min(2, "Group name must be at least 2 characters").max(100),
  description: z.string().trim().max(1000).optional().default(""),
  timezone: z.string().trim().min(1).max(64).optional().default("UTC"),
});

const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(1000).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  status: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]).optional(),
  inviteEnabled: z.boolean().optional(),
});

const joinGroupSchema = z.object({
  invitationCode: z.string().trim().min(4, "Please enter a valid invitation code").max(32),
});

const transferOwnershipSchema = z.object({
  newCreatorUserId: z.string().uuid("Valid member user ID is required"),
});

const announcementSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(140),
  body: z.string().trim().min(1, "Announcement message is required").max(2000),
  pinned: z.boolean().optional().default(false),
});

const milestoneSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(120),
  description: z.string().trim().max(600).optional().default(""),
  targetCompletions: z.number().int().min(1).max(100_000),
});

const updateMilestoneSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(600).optional(),
  targetCompletions: z.number().int().min(1).max(100_000).optional(),
  status: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]).optional(),
});

async function generateUniqueInviteCode(
  queryFn: (sql: string, params: unknown[]) => Promise<{ rowCount: number | null }>
): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = generateInvitationCode();
    const exists = await queryFn(
      "SELECT 1 FROM groups WHERE UPPER(invitation_code) = UPPER($1)",
      [code]
    );
    if ((exists.rowCount ?? 0) === 0) return code;
  }
  throw new HttpError(500, "Could not generate a unique invitation code. Please retry.");
}

// List current user's active groups split by group-specific role
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const groups = await withUserQuery(userId, async (client) => {
      const result = await client.query<{
        id: string;
        name: string;
        description: string;
        invitation_code: string | null;
        invite_enabled: boolean;
        timezone: string;
        status: string;
        created_at: string;
        member_id: string;
        role: "CREATOR" | "MEMBER";
        joined_at: string;
        member_count: string;
        active_quests_count: string;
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
           (SELECT COUNT(*) FROM quests q WHERE q.group_id = g.id AND q.status = 'ACTIVE') AS active_quests_count
         FROM group_members gm
         JOIN groups g ON g.id = gm.group_id
         WHERE gm.user_id = $1 AND gm.status = 'ACTIVE'
         ORDER BY gm.joined_at DESC`,
        [userId]
      );

      return result.rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        invitationCode: r.invitation_code,
        inviteEnabled: r.invite_enabled,
        timezone: r.timezone,
        status: r.status,
        createdAt: r.created_at,
        memberId: r.member_id,
        role: r.role,
        joinedAt: r.joined_at,
        memberCount: Number(r.member_count),
        activeQuestsCount: Number(r.active_quests_count),
      }));
    });

    res.json({
      created: groups.filter((g) => g.role === "CREATOR"),
      joined: groups.filter((g) => g.role === "MEMBER"),
    });
  })
);

// Create a shared quest group — caller automatically becomes CREATOR in this group
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = createGroupSchema.parse(req.body);
    const userId = req.user!.id;

    const created = await withUserQuery(userId, async (client) => {
      const inviteCode = await generateUniqueInviteCode((sql, params) =>
        client.query(sql, params)
      );

      const groupRes = await client.query<{
        id: string;
        name: string;
        description: string;
        invitation_code: string;
        invite_enabled: boolean;
        created_by: string;
        timezone: string;
        created_at: string;
        status: string;
      }>(
        `INSERT INTO groups (name, description, invitation_code, created_by, timezone)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, description, invitation_code, invite_enabled, created_by, timezone, created_at, status`,
        [input.name, input.description, inviteCode, userId, input.timezone]
      );
      const group = groupRes.rows[0];

      const memberRes = await client.query<{ id: string; role: "CREATOR" }>(
        `INSERT INTO group_members (group_id, user_id, role, status)
         VALUES ($1, $2, 'CREATOR', 'ACTIVE')
         RETURNING id, role`,
        [group.id, userId]
      );

      return {
        id: group.id,
        name: group.name,
        description: group.description,
        invitationCode: group.invitation_code,
        inviteEnabled: group.invite_enabled,
        createdBy: group.created_by,
        timezone: group.timezone,
        createdAt: group.created_at,
        status: group.status,
        memberId: memberRes.rows[0].id,
        role: memberRes.rows[0].role,
        memberCount: 1,
      };
    });

    res.status(201).json({ group: created });
  })
);

// Preview group details by invitation code BEFORE joining
router.get(
  "/invite/:code",
  asyncHandler(async (req, res) => {
    const code = normalizeInviteCode(req.params.code ?? "");
    if (code.length < 4) {
      throw new HttpError(400, "Please enter a valid invitation code.", "INVALID_CODE");
    }

    const previewRes = await pool.query<{
      id: string;
      name: string;
      description: string;
      timezone: string;
      status: string;
      invite_enabled: boolean;
      member_count: string;
    }>("SELECT * FROM preview_group_by_invite_code($1)", [code]);

    if (previewRes.rowCount === 0) {
      throw new HttpError(
        404,
        "No shared quest group matches that invitation code.",
        "INVITE_NOT_FOUND"
      );
    }

    const group = previewRes.rows[0];
    if (!group.invite_enabled || group.status === "ARCHIVED") {
      throw new HttpError(
        403,
        "This invitation code is no longer accepting new members.",
        "INVITE_DISABLED"
      );
    }

    const membershipRes = await withUserQuery(req.user!.id, (client) =>
      client.query<{ status: string; role: string }>(
        `SELECT status, role
         FROM group_members
         WHERE group_id = $1 AND user_id = $2`,
        [group.id, req.user!.id]
      )
    );

    const existingMembership = membershipRes.rows[0] ?? null;

    res.json({
      group: {
        id: group.id,
        name: group.name,
        description: group.description,
        timezone: group.timezone,
        status: group.status,
        memberCount: Number(group.member_count),
        invitationCode: code,
      },
      existingMembership: existingMembership
        ? {
            status: existingMembership.status,
            role: existingMembership.role,
          }
        : null,
    });
  })
);

// Join a shared quest group using its invitation code (assigns MEMBER role)
router.post(
  "/join",
  asyncHandler(async (req, res) => {
    const { invitationCode } = joinGroupSchema.parse(req.body);
    const code = normalizeInviteCode(invitationCode);
    const userId = req.user!.id;

    const previewRes = await pool.query<{
      id: string;
      name: string;
      description: string;
      timezone: string;
      status: string;
      invite_enabled: boolean;
    }>("SELECT id, name, description, timezone, status, invite_enabled FROM preview_group_by_invite_code($1)", [code]);

    if (previewRes.rowCount === 0) {
      throw new HttpError(
        404,
        "No shared quest group matches that invitation code.",
        "INVITE_NOT_FOUND"
      );
    }

    const targetGroup = previewRes.rows[0];
    if (!targetGroup.invite_enabled || targetGroup.status === "ARCHIVED") {
      throw new HttpError(
        403,
        "This invitation code is disabled or the group is archived.",
        "INVITE_DISABLED"
      );
    }

    const membership = await withUserQuery(userId, async (client) => {
      const existingRes = await client.query<{
        id: string;
        status: string;
        role: "CREATOR" | "MEMBER";
      }>(
        `SELECT id, status, role
         FROM group_members
         WHERE group_id = $1 AND user_id = $2
         FOR UPDATE`,
        [targetGroup.id, userId]
      );

      if ((existingRes.rowCount ?? 0) > 0) {
        const existing = existingRes.rows[0];
        if (existing.status === "ACTIVE") {
          throw new HttpError(
            409,
            "You are already an active member of this shared quest group.",
            "ALREADY_MEMBER"
          );
        }
        if (existing.status === "REMOVED") {
          throw new HttpError(
            403,
            "You were previously removed from this group and cannot rejoin with this code.",
            "MEMBER_REMOVED"
          );
        }

        // Voluntarily left earlier -> reactivate strictly as MEMBER
        const rejoined = await client.query<{ id: string; role: "MEMBER"; joined_at: string }>(
          `UPDATE group_members
           SET status = 'ACTIVE', role = 'MEMBER', joined_at = now()
           WHERE id = $1
           RETURNING id, role, joined_at`,
          [existing.id]
        );
        return rejoined.rows[0];
      }

      const inserted = await client.query<{ id: string; role: "MEMBER"; joined_at: string }>(
        `INSERT INTO group_members (group_id, user_id, role, status)
         VALUES ($1, $2, 'MEMBER', 'ACTIVE')
         RETURNING id, role, joined_at`,
        [targetGroup.id, userId]
      );
      return inserted.rows[0];
    });

    res.status(201).json({
      group: {
        id: targetGroup.id,
        name: targetGroup.name,
        description: targetGroup.description,
        timezone: targetGroup.timezone,
        status: targetGroup.status,
      },
      membership: {
        id: membership.id,
        role: membership.role,
        joinedAt: membership.joined_at,
      },
    });
  })
);

// Full group workspace details
router.get(
  "/:groupId",
  requireGroupMembership(),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const userId = req.user!.id;
    const myMembership = req.membership!;

    const detail = await withUserQuery(userId, async (client) => {
      const groupRes = await client.query<{
        id: string;
        name: string;
        description: string;
        invitation_code: string;
        invite_enabled: boolean;
        created_by: string;
        timezone: string;
        created_at: string;
        status: string;
      }>(
        `SELECT id, name, description, invitation_code, invite_enabled, created_by, timezone, created_at, status
         FROM groups
         WHERE id = $1`,
        [groupId]
      );

      if (groupRes.rowCount === 0) {
        throw new HttpError(404, "Group not found.", "NOT_FOUND");
      }
      const g = groupRes.rows[0];

      const membersRes = await client.query<{
        id: string;
        user_id: string;
        role: "CREATOR" | "MEMBER";
        joined_at: string;
        status: string;
        full_name: string;
        display_name: string;
        avatar_url: string | null;
      }>(
        `SELECT
           gm.id,
           gm.user_id,
           gm.role,
           gm.joined_at,
           gm.status,
           p.full_name,
           p.display_name,
           p.avatar_url
         FROM group_members gm
         JOIN profiles p ON p.id = gm.user_id
         WHERE gm.group_id = $1 AND gm.status = 'ACTIVE'
         ORDER BY CASE WHEN gm.role = 'CREATOR' THEN 0 ELSE 1 END, gm.joined_at ASC`,
        [groupId]
      );

      const announcementsRes = await client.query<{
        id: string;
        title: string;
        body: string;
        pinned: boolean;
        created_at: string;
        author_id: string;
        author_display_name: string;
        author_avatar_url: string | null;
      }>(
        `SELECT
           a.id,
           a.title,
           a.body,
           a.pinned,
           a.created_at,
           a.author_id,
           p.display_name AS author_display_name,
           p.avatar_url AS author_avatar_url
         FROM announcements a
         JOIN profiles p ON p.id = a.author_id
         WHERE a.group_id = $1
         ORDER BY a.pinned DESC, a.created_at DESC`,
        [groupId]
      );

      const totalCompletedRes = await client.query<{ count: string }>(
        `SELECT COUNT(*) AS count
         FROM quest_progress qp
         JOIN quests q ON q.id = qp.quest_id
         WHERE q.group_id = $1 AND qp.completion_status = 'COMPLETED'`,
        [groupId]
      );
      const totalGroupCompletions = Number(totalCompletedRes.rows[0]?.count ?? 0);

      const milestonesRes = await client.query<{
        id: string;
        title: string;
        description: string;
        target_completions: number;
        status: string;
        created_at: string;
      }>(
        `SELECT id, title, description, target_completions, status, created_at
         FROM milestones
         WHERE group_id = $1 AND status <> 'ARCHIVED'
         ORDER BY created_at DESC`,
        [groupId]
      );

      return {
        group: {
          id: g.id,
          name: g.name,
          description: g.description,
          // Invitation code management is exposed to the group's CREATOR only
          invitationCode: myMembership.role === "CREATOR" ? g.invitation_code : null,
          inviteEnabled: g.invite_enabled,
          createdBy: g.created_by,
          timezone: g.timezone,
          createdAt: g.created_at,
          status: g.status,
        },
        myMembership: {
          id: myMembership.id,
          role: myMembership.role,
          status: myMembership.status,
        },
        members: membersRes.rows.map((m) => ({
          id: m.id,
          userId: m.user_id,
          role: m.role,
          joinedAt: m.joined_at,
          status: m.status,
          fullName: m.full_name,
          displayName: m.display_name,
          avatarUrl: m.avatar_url,
          isMe: m.user_id === userId,
        })),
        announcements: announcementsRes.rows.map((a) => ({
          id: a.id,
          title: a.title,
          body: a.body,
          pinned: a.pinned,
          createdAt: a.created_at,
          authorId: a.author_id,
          authorDisplayName: a.author_display_name,
          authorAvatarUrl: a.author_avatar_url,
        })),
        milestones: milestonesRes.rows.map((ms) => ({
          id: ms.id,
          title: ms.title,
          description: ms.description,
          targetCompletions: ms.target_completions,
          currentCompletions: totalGroupCompletions,
          progressPct: Math.min(
            100,
            Math.round((totalGroupCompletions / ms.target_completions) * 100)
          ),
          reached: totalGroupCompletions >= ms.target_completions || ms.status === "COMPLETED",
          status: ms.status,
          createdAt: ms.created_at,
        })),
        totalGroupCompletions,
      };
    });

    res.json(detail);
  })
);

// Update group settings (CREATOR only)
router.patch(
  "/:groupId",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const input = updateGroupSchema.parse(req.body);
    const userId = req.user!.id;

    const sets: string[] = [];
    const values: unknown[] = [];

    if (input.name !== undefined) {
      values.push(input.name);
      sets.push(`name = $${values.length}`);
    }
    if (input.description !== undefined) {
      values.push(input.description);
      sets.push(`description = $${values.length}`);
    }
    if (input.timezone !== undefined) {
      values.push(input.timezone);
      sets.push(`timezone = $${values.length}`);
    }
    if (input.status !== undefined) {
      values.push(input.status);
      sets.push(`status = $${values.length}`);
    }
    if (input.inviteEnabled !== undefined) {
      values.push(input.inviteEnabled);
      sets.push(`invite_enabled = $${values.length}`);
    }

    if (sets.length === 0) {
      throw new HttpError(400, "No settings provided to update.", "EMPTY_UPDATE");
    }

    values.push(groupId);
    const updated = await withUserQuery(userId, async (client) => {
      const result = await client.query(
        `UPDATE groups
         SET ${sets.join(", ")}
         WHERE id = $${values.length}
         RETURNING id, name, description, invitation_code, invite_enabled, timezone, status, created_by, created_at`,
        values
      );
      return result.rows[0];
    });

    res.json({
      group: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        invitationCode: updated.invitation_code,
        inviteEnabled: updated.invite_enabled,
        timezone: updated.timezone,
        status: updated.status,
        createdBy: updated.created_by,
        createdAt: updated.created_at,
      },
    });
  })
);

// Regenerate invitation code (CREATOR only)
router.post(
  "/:groupId/invite-code/regenerate",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const userId = req.user!.id;

    const newCode = await withUserQuery(userId, async (client) => {
      const code = await generateUniqueInviteCode((sql, params) =>
        client.query(sql, params)
      );
      await client.query("UPDATE groups SET invitation_code = $1 WHERE id = $2", [
        code,
        groupId,
      ]);
      return code;
    });

    res.json({ invitationCode: newCode });
  })
);

// Leave a group (MEMBER only — CREATOR must transfer ownership first)
router.post(
  "/:groupId/leave",
  requireGroupMembership(),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const userId = req.user!.id;
    const membership = req.membership!;

    if (membership.role === "CREATOR") {
      throw new HttpError(
        409,
        "As this group's CREATOR, please transfer ownership to another active member before leaving.",
        "CREATOR_CANNOT_LEAVE"
      );
    }

    await withUserQuery(userId, async (client) => {
      await client.query(
        "UPDATE group_members SET status = 'LEFT' WHERE id = $1 AND group_id = $2",
        [membership.id, groupId]
      );
    });

    res.json({ left: true });
  })
);

// Remove a member from a group (CREATOR only)
router.post(
  "/:groupId/members/:memberId/remove",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const { groupId, memberId } = req.params;
    const userId = req.user!.id;

    if (!isValidUuid(memberId)) {
      throw new HttpError(400, "Invalid member ID.", "INVALID_MEMBER_ID");
    }

    await withUserQuery(userId, async (client) => {
      const targetRes = await client.query<{ id: string; user_id: string; role: string }>(
        `SELECT id, user_id, role
         FROM group_members
         WHERE id = $1 AND group_id = $2 AND status = 'ACTIVE'`,
        [memberId, groupId]
      );

      if (targetRes.rowCount === 0) {
        throw new HttpError(404, "Active member not found in this group.", "NOT_FOUND");
      }

      const target = targetRes.rows[0];
      if (target.user_id === userId || target.role === "CREATOR") {
        throw new HttpError(
          400,
          "You cannot remove yourself as CREATOR. Transfer ownership first.",
          "CANNOT_REMOVE_CREATOR"
        );
      }

      await client.query(
        "UPDATE group_members SET status = 'REMOVED' WHERE id = $1",
        [target.id]
      );
    });

    res.json({ removed: true });
  })
);

// Transactional ownership transfer (CREATOR only)
router.post(
  "/:groupId/transfer-ownership",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const currentCreatorId = req.user!.id;
    const { newCreatorUserId } = transferOwnershipSchema.parse(req.body);

    const transfer = await withUserQuery(currentCreatorId, async (client) => {
      const result = await client.query<{
        group_id: string;
        previous_creator_id: string;
        new_creator_id: string;
      }>("SELECT * FROM transfer_group_ownership($1, $2, $3)", [
        groupId,
        currentCreatorId,
        newCreatorUserId,
      ]);
      return result.rows[0];
    });

    res.json({
      transferred: true,
      groupId: transfer.group_id,
      previousCreatorId: transfer.previous_creator_id,
      newCreatorId: transfer.new_creator_id,
    });
  })
);

// Post an announcement (CREATOR only)
router.post(
  "/:groupId/announcements",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const userId = req.user!.id;
    const input = announcementSchema.parse(req.body);

    const announcement = await withUserQuery(userId, async (client) => {
      const result = await client.query<{
        id: string;
        title: string;
        body: string;
        pinned: boolean;
        created_at: string;
      }>(
        `INSERT INTO announcements (group_id, author_id, title, body, pinned)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, title, body, pinned, created_at`,
        [groupId, userId, input.title, input.body, input.pinned]
      );
      const profile = await client.query<{ display_name: string; avatar_url: string | null }>(
        "SELECT display_name, avatar_url FROM profiles WHERE id = $1",
        [userId]
      );
      return {
        id: result.rows[0].id,
        title: result.rows[0].title,
        body: result.rows[0].body,
        pinned: result.rows[0].pinned,
        createdAt: result.rows[0].created_at,
        authorId: userId,
        authorDisplayName: profile.rows[0]?.display_name ?? "Creator",
        authorAvatarUrl: profile.rows[0]?.avatar_url ?? null,
      };
    });

    res.status(201).json({ announcement });
  })
);

// Delete an announcement (CREATOR only)
router.delete(
  "/:groupId/announcements/:announcementId",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const { groupId, announcementId } = req.params;
    if (!isValidUuid(announcementId)) {
      throw new HttpError(400, "Invalid announcement ID.");
    }

    await withUserQuery(req.user!.id, async (client) => {
      const result = await client.query(
        "DELETE FROM announcements WHERE id = $1 AND group_id = $2",
        [announcementId, groupId]
      );
      if (result.rowCount === 0) {
        throw new HttpError(404, "Announcement not found.");
      }
    });

    res.json({ deleted: true });
  })
);

// Create a group milestone (CREATOR only)
router.post(
  "/:groupId/milestones",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const userId = req.user!.id;
    const input = milestoneSchema.parse(req.body);

    const milestone = await withUserQuery(userId, async (client) => {
      const result = await client.query<{
        id: string;
        title: string;
        description: string;
        target_completions: number;
        status: string;
        created_at: string;
      }>(
        `INSERT INTO milestones (group_id, title, description, target_completions, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, title, description, target_completions, status, created_at`,
        [groupId, input.title, input.description, input.targetCompletions, userId]
      );
      return result.rows[0];
    });

    res.status(201).json({
      milestone: {
        id: milestone.id,
        title: milestone.title,
        description: milestone.description,
        targetCompletions: milestone.target_completions,
        status: milestone.status,
        createdAt: milestone.created_at,
      },
    });
  })
);

// Update a group milestone (CREATOR only)
router.patch(
  "/:groupId/milestones/:milestoneId",
  requireGroupMembership({ role: "CREATOR" }),
  asyncHandler(async (req, res) => {
    const { groupId, milestoneId } = req.params;
    if (!isValidUuid(milestoneId)) {
      throw new HttpError(400, "Invalid milestone ID.");
    }
    const input = updateMilestoneSchema.parse(req.body);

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
    if (input.targetCompletions !== undefined) {
      values.push(input.targetCompletions);
      sets.push(`target_completions = $${values.length}`);
    }
    if (input.status !== undefined) {
      values.push(input.status);
      sets.push(`status = $${values.length}`);
    }

    if (sets.length === 0) {
      throw new HttpError(400, "No milestone updates provided.");
    }

    values.push(milestoneId, groupId);
    const updated = await withUserQuery(req.user!.id, async (client) => {
      const result = await client.query(
        `UPDATE milestones
         SET ${sets.join(", ")}
         WHERE id = $${values.length - 1} AND group_id = $${values.length}
         RETURNING id, title, description, target_completions, status, created_at`,
        values
      );
      if (result.rowCount === 0) {
        throw new HttpError(404, "Milestone not found.");
      }
      return result.rows[0];
    });

    res.json({ milestone: updated });
  })
);

// Shared Group Garden view (all active members)
router.get(
  "/:groupId/garden",
  requireGroupMembership(),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const userId = req.user!.id;

    const gardenData = await withUserQuery(userId, async (client) => {
      const groupRes = await client.query<{ timezone: string }>(
        "SELECT timezone FROM groups WHERE id = $1",
        [groupId]
      );
      const today = todayIsoDate(groupRes.rows[0]?.timezone ?? "UTC");

      const membersRes = await client.query<{
        member_id: string;
        user_id: string;
        display_name: string;
        avatar_url: string | null;
        role: "CREATOR" | "MEMBER";
        completed_count: string;
        in_progress_count: string;
        today_completed: string;
      }>(
        `SELECT
           gm.id AS member_id,
           gm.user_id,
           p.display_name,
           p.avatar_url,
           gm.role,
           COUNT(qp.id) FILTER (WHERE qp.completion_status = 'COMPLETED') AS completed_count,
           COUNT(qp.id) FILTER (WHERE qp.completion_status = 'IN_PROGRESS') AS in_progress_count,
           COUNT(qp.id) FILTER (WHERE qp.progress_date = $2::date AND qp.completion_status = 'COMPLETED') AS today_completed
         FROM group_members gm
         JOIN profiles p ON p.id = gm.user_id
         LEFT JOIN quest_progress qp ON qp.member_id = gm.id
         WHERE gm.group_id = $1 AND gm.status = 'ACTIVE'
         GROUP BY gm.id, gm.user_id, p.display_name, p.avatar_url, gm.role
         ORDER BY completed_count DESC, p.display_name ASC`,
        [groupId, today]
      );

      const memberPlots = membersRes.rows.map((m) => {
        const completedCount = Number(m.completed_count);
        const rate = Math.min(100, completedCount * 12);
        return {
          memberId: m.member_id,
          userId: m.user_id,
          displayName: m.display_name,
          avatarUrl: m.avatar_url,
          role: m.role,
          completedCount,
          inProgressCount: Number(m.in_progress_count),
          todayCompleted: Number(m.today_completed),
          isMe: m.user_id === userId,
          stage: computeGardenStage(completedCount, rate),
        };
      });

      const totalCompleted = memberPlots.reduce((sum, p) => sum + p.completedCount, 0);
      const averagePerMember =
        memberPlots.length > 0 ? totalCompleted / memberPlots.length : 0;
      const groupRate = Math.min(100, Math.round(averagePerMember * 15));

      return {
        groupStage: computeGardenStage(Math.round(averagePerMember), groupRate),
        totalCompleted,
        activeMembersCount: memberPlots.length,
        memberPlots,
      };
    });

    res.json(gardenData);
  })
);

// Group Leaderboard (all active members)
router.get(
  "/:groupId/leaderboard",
  requireGroupMembership(),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const userId = req.user!.id;

    const leaderboard = await withUserQuery(userId, async (client) => {
      const groupRes = await client.query<{ timezone: string }>(
        "SELECT timezone FROM groups WHERE id = $1",
        [groupId]
      );
      const today = todayIsoDate(groupRes.rows[0]?.timezone ?? "UTC");

      const membersRes = await client.query<{
        member_id: string;
        user_id: string;
        display_name: string;
        avatar_url: string | null;
        role: "CREATOR" | "MEMBER";
        completed_count: string;
        total_quantity_completed: string;
      }>(
        `SELECT
           gm.id AS member_id,
           gm.user_id,
           p.display_name,
           p.avatar_url,
           gm.role,
           COUNT(qp.id) FILTER (WHERE qp.completion_status = 'COMPLETED') AS completed_count,
           COALESCE(SUM(qp.completed_quantity), 0) AS total_quantity_completed
         FROM group_members gm
         JOIN profiles p ON p.id = gm.user_id
         LEFT JOIN quest_progress qp ON qp.member_id = gm.id
         WHERE gm.group_id = $1 AND gm.status = 'ACTIVE'
         GROUP BY gm.id, gm.user_id, p.display_name, p.avatar_url, gm.role
         ORDER BY completed_count DESC, total_quantity_completed DESC, p.display_name ASC`,
        [groupId]
      );

      const datesRes = await client.query<{
        member_id: string;
        progress_date: string;
      }>(
        `SELECT DISTINCT qp.member_id, qp.progress_date
         FROM quest_progress qp
         JOIN quests q ON q.id = qp.quest_id
         WHERE q.group_id = $1 AND qp.completion_status = 'COMPLETED'
         ORDER BY qp.progress_date ASC`,
        [groupId]
      );

      const datesByMember = new Map<string, string[]>();
      for (const row of datesRes.rows) {
        const list = datesByMember.get(row.member_id) ?? [];
        list.push(row.progress_date);
        datesByMember.set(row.member_id, list);
      }

      return membersRes.rows.map((row, index) => {
        const streaks = computeStreaks(datesByMember.get(row.member_id) ?? [], today);
        return {
          rank: index + 1,
          memberId: row.member_id,
          userId: row.user_id,
          displayName: row.display_name,
          avatarUrl: row.avatar_url,
          role: row.role,
          completedCount: Number(row.completed_count),
          totalQuantityCompleted: Number(row.total_quantity_completed),
          currentStreak: streaks.currentStreak,
          longestStreak: streaks.longestStreak,
          isMe: row.user_id === userId,
        };
      });
    });

    res.json({ leaderboard });
  })
);

// Quest history & recent activity feed (all active members)
router.get(
  "/:groupId/history",
  requireGroupMembership(),
  asyncHandler(async (req, res) => {
    const groupId = req.params.groupId;
    const userId = req.user!.id;

    const history = await withUserQuery(userId, async (client) => {
      const archivedQuestsRes = await client.query<{
        id: string;
        title: string;
        description: string;
        quest_type: string;
        start_date: string;
        end_date: string | null;
        status: string;
        total_completions: string;
      }>(
        `SELECT
           q.id,
           q.title,
           q.description,
           q.quest_type,
           q.start_date,
           q.end_date,
           q.status,
           COUNT(qp.id) FILTER (WHERE qp.completion_status = 'COMPLETED') AS total_completions
         FROM quests q
         LEFT JOIN quest_progress qp ON qp.quest_id = q.id
         WHERE q.group_id = $1 AND q.status IN ('ARCHIVED', 'PAUSED')
         GROUP BY q.id
         ORDER BY q.created_at DESC`,
        [groupId]
      );

      const logsRes = await client.query<{
        id: string;
        quest_id: string;
        quest_title: string;
        member_id: string;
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
           qp.quest_id,
           q.title AS quest_title,
           qp.member_id,
           p.display_name,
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
         ORDER BY qp.progress_date DESC, qp.updated_at DESC
         LIMIT 80`,
        [groupId]
      );

      return {
        archivedQuests: archivedQuestsRes.rows.map((q) => ({
          id: q.id,
          title: q.title,
          description: q.description,
          questType: q.quest_type,
          startDate: q.start_date,
          endDate: q.end_date,
          status: q.status,
          totalCompletions: Number(q.total_completions),
        })),
        recentLogs: logsRes.rows.map((l) => ({
          id: l.id,
          questId: l.quest_id,
          questTitle: l.quest_title,
          memberId: l.member_id,
          displayName: l.display_name,
          role: l.role,
          progressDate: l.progress_date,
          completedQuantity: Number(l.completed_quantity),
          targetQuantity: Number(l.target_quantity),
          completionStatus: l.completion_status,
          updatedAt: l.updated_at,
        })),
      };
    });

    res.json(history);
  })
);

export default router;
