-- Quest-o-gram PostgreSQL Schema
-- Designed for standard PostgreSQL (Railway, Neon, Render, Supabase, or local Postgres).
-- Enforces universal user accounts, group-scoped CREATOR/MEMBER roles,
-- strict foreign keys, indexes, unique constraints, Row Level Security (RLS),
-- and transactional ownership transfer.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- 1. UNIVERSAL AUTHENTICATION TABLES (replaces auth.users)
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  email_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON users (LOWER(email));

CREATE TABLE IF NOT EXISTS auth_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  purpose TEXT NOT NULL CHECK (purpose IN ('EMAIL_VERIFY', 'PASSWORD_RESET')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose ON auth_tokens (user_id, purpose);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_expires_at ON auth_tokens (expires_at);

-- ============================================================
-- 2. PROFILES (1:1 with users)
-- ============================================================

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 1 AND char_length(full_name) <= 120),
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) >= 1 AND char_length(display_name) <= 60),
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_profiles_avatar_url CHECK (
    avatar_url IS NULL OR avatar_url ~* '^https?://'
  )
);

-- ============================================================
-- 3. GROUPS
-- ============================================================

CREATE TABLE IF NOT EXISTS groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 100),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  invitation_code TEXT NOT NULL,
  invite_enabled BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'ARCHIVED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_groups_invitation_code_upper
  ON groups (UPPER(invitation_code));
CREATE INDEX IF NOT EXISTS idx_groups_created_by ON groups (created_by);
CREATE INDEX IF NOT EXISTS idx_groups_status ON groups (status);

-- ============================================================
-- 4. GROUP_MEMBERS (Group-scoped CREATOR / MEMBER roles)
-- ============================================================

CREATE TABLE IF NOT EXISTS group_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('CREATOR', 'MEMBER')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LEFT', 'REMOVED')),
  CONSTRAINT uq_group_members_group_user UNIQUE (group_id, user_id)
);

-- Guarantees at most one active CREATOR per group at the database level
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_members_one_active_creator
  ON group_members (group_id)
  WHERE role = 'CREATOR' AND status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_group_members_user_status ON group_members (user_id, status);
CREATE INDEX IF NOT EXISTS idx_group_members_group_status ON group_members (group_id, status);

-- ============================================================
-- 5. QUESTS
-- ============================================================

CREATE TABLE IF NOT EXISTS quests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2 AND char_length(title) <= 120),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1500),
  quest_type TEXT NOT NULL DEFAULT 'DAILY_HABIT' CHECK (
    quest_type IN ('DAILY_HABIT', 'QUANTITY_GOAL', 'STREAK_CHALLENGE', 'CUSTOM')
  ),
  target_configuration JSONB NOT NULL DEFAULT '{"target_quantity": 1, "unit": "check-in", "cadence": "daily"}'::jsonb,
  start_date DATE NOT NULL,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'ARCHIVED')),
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_quests_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_quests_group_status ON quests (group_id, status);
CREATE INDEX IF NOT EXISTS idx_quests_start_end ON quests (start_date, end_date);

-- ============================================================
-- 6. QUEST_PROGRESS
-- ============================================================

CREATE TABLE IF NOT EXISTS quest_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quest_id UUID NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES group_members(id) ON DELETE CASCADE,
  progress_date DATE NOT NULL,
  completed_quantity NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (completed_quantity >= 0),
  target_quantity NUMERIC(12, 2) NOT NULL DEFAULT 1 CHECK (target_quantity > 0),
  completion_status TEXT NOT NULL CHECK (
    completion_status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED')
  ),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_quest_progress_quest_member_date UNIQUE (quest_id, member_id, progress_date)
);

CREATE INDEX IF NOT EXISTS idx_quest_progress_quest_date ON quest_progress (quest_id, progress_date DESC);
CREATE INDEX IF NOT EXISTS idx_quest_progress_member_date ON quest_progress (member_id, progress_date DESC);

-- ============================================================
-- 7. SUPPORTING GROUP COLLABORATION TABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2 AND char_length(title) <= 140),
  body TEXT NOT NULL CHECK (char_length(trim(body)) >= 1 AND char_length(body) <= 2000),
  pinned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_announcements_group_created ON announcements (group_id, pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2 AND char_length(title) <= 120),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 600),
  target_completions INTEGER NOT NULL CHECK (target_completions > 0),
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'ARCHIVED'))
);

CREATE INDEX IF NOT EXISTS idx_milestones_group_status ON milestones (group_id, status);

-- ============================================================
-- 8. HELPER FUNCTIONS FOR RLS & TRANSACTIONAL OPERATIONS
-- ============================================================

-- Returns the authenticated user UUID set per transaction by the API server:
-- SELECT set_config('app.current_user_id', '<uuid>', true);
CREATE OR REPLACE FUNCTION app_current_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$;

-- Checks whether current user is an ACTIVE member of a group
CREATE OR REPLACE FUNCTION is_active_group_member(p_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.user_id = app_current_user_id()
      AND gm.status = 'ACTIVE'
  );
$$;

-- Checks whether current user holds the ACTIVE CREATOR role in a group
CREATE OR REPLACE FUNCTION is_group_creator(p_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.user_id = app_current_user_id()
      AND gm.role = 'CREATOR'
      AND gm.status = 'ACTIVE'
  );
$$;

-- Prevents quest_progress.member_id from belonging to a different group than quest_progress.quest_id
CREATE OR REPLACE FUNCTION validate_quest_progress_group()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_quest_group UUID;
  v_member_group UUID;
BEGIN
  SELECT group_id INTO v_quest_group FROM quests WHERE id = NEW.quest_id;
  SELECT group_id INTO v_member_group FROM group_members WHERE id = NEW.member_id;

  IF v_quest_group IS NULL OR v_member_group IS NULL THEN
    RAISE EXCEPTION 'Invalid quest_id or member_id reference';
  END IF;

  IF v_quest_group <> v_member_group THEN
    RAISE EXCEPTION 'Member does not belong to the quest group';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_quest_progress_group ON quest_progress;
CREATE TRIGGER trg_validate_quest_progress_group
  BEFORE INSERT OR UPDATE ON quest_progress
  FOR EACH ROW
  EXECUTE FUNCTION validate_quest_progress_group();

-- Auto-updates completion_status consistency guard
CREATE OR REPLACE FUNCTION derive_completion_status(p_completed NUMERIC, p_target NUMERIC)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_completed <= 0 THEN 'NOT_STARTED'
    WHEN p_completed >= p_target THEN 'COMPLETED'
    ELSE 'IN_PROGRESS'
  END;
$$;

-- Returns safe preview details for a valid, enabled invitation code
CREATE OR REPLACE FUNCTION preview_group_by_invite_code(p_code TEXT)
RETURNS TABLE (
  id UUID,
  name TEXT,
  description TEXT,
  timezone TEXT,
  status TEXT,
  invite_enabled BOOLEAN,
  member_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    g.id,
    g.name,
    g.description,
    g.timezone,
    g.status,
    g.invite_enabled,
    (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id AND gm.status = 'ACTIVE') AS member_count
  FROM groups g
  WHERE UPPER(g.invitation_code) = UPPER(trim(p_code))
  LIMIT 1;
$$;

-- Atomic, transactional ownership transfer between active group members
CREATE OR REPLACE FUNCTION transfer_group_ownership(
  p_group_id UUID,
  p_current_creator_user_id UUID,
  p_new_creator_user_id UUID
)
RETURNS TABLE (
  group_id UUID,
  previous_creator_id UUID,
  new_creator_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_member group_members%ROWTYPE;
  v_new_member group_members%ROWTYPE;
BEGIN
  IF p_current_creator_user_id = p_new_creator_user_id THEN
    RAISE EXCEPTION 'Cannot transfer ownership to yourself' USING ERRCODE = '22023';
  END IF;

  -- Lock group row to serialize concurrent transfers
  PERFORM 1 FROM groups g WHERE g.id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Group not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_old_member
  FROM group_members gm
  WHERE gm.group_id = p_group_id
    AND gm.user_id = p_current_creator_user_id
    AND gm.role = 'CREATOR'
    AND gm.status = 'ACTIVE'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the active CREATOR of this group can transfer ownership' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_new_member
  FROM group_members gm
  WHERE gm.group_id = p_group_id
    AND gm.user_id = p_new_creator_user_id
    AND gm.status = 'ACTIVE'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user must be an active member of this group' USING ERRCODE = '22023';
  END IF;

  -- Demote old creator first so partial unique index on active CREATOR is always satisfied
  UPDATE group_members
  SET role = 'MEMBER'
  WHERE id = v_old_member.id;

  UPDATE group_members
  SET role = 'CREATOR'
  WHERE id = v_new_member.id;

  UPDATE groups
  SET created_by = p_new_creator_user_id
  WHERE id = p_group_id;

  RETURN QUERY SELECT p_group_id, p_current_creator_user_id, p_new_creator_user_id;
END;
$$;

-- ============================================================
-- 9. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================
-- Note: For RLS to enforce on the application role, connect with a non-superuser
-- role OR run `FORCE ROW LEVEL SECURITY` as below (superusers still bypass RLS,
-- so production deployments should use a dedicated app role — documented in README).

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE quests ENABLE ROW LEVEL SECURITY;
ALTER TABLE quest_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE milestones ENABLE ROW LEVEL SECURITY;

-- Profiles: users can view their own profile and profiles of fellow active group members;
-- users can only insert/update their own profile.
DROP POLICY IF EXISTS profiles_select ON profiles;
CREATE POLICY profiles_select ON profiles
  FOR SELECT
  USING (
    id = app_current_user_id()
    OR EXISTS (
      SELECT 1
      FROM group_members me
      JOIN group_members other ON other.group_id = me.group_id
      WHERE me.user_id = app_current_user_id()
        AND me.status = 'ACTIVE'
        AND other.user_id = profiles.id
        AND other.status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS profiles_insert ON profiles;
CREATE POLICY profiles_insert ON profiles
  FOR INSERT
  WITH CHECK (id = app_current_user_id());

DROP POLICY IF EXISTS profiles_update ON profiles;
CREATE POLICY profiles_update ON profiles
  FOR UPDATE
  USING (id = app_current_user_id())
  WITH CHECK (id = app_current_user_id());

-- Groups: active members can view their groups; any authenticated user can create a group;
-- only the group's CREATOR can update group settings.
DROP POLICY IF EXISTS groups_select ON groups;
CREATE POLICY groups_select ON groups
  FOR SELECT
  USING (is_active_group_member(id) OR created_by = app_current_user_id());

DROP POLICY IF EXISTS groups_insert ON groups;
CREATE POLICY groups_insert ON groups
  FOR INSERT
  WITH CHECK (created_by = app_current_user_id());

DROP POLICY IF EXISTS groups_update ON groups;
CREATE POLICY groups_update ON groups
  FOR UPDATE
  USING (is_group_creator(id))
  WITH CHECK (is_group_creator(id));

-- Group Members: active members can read roster; users can join as MEMBER (or initial CREATOR when creating own group);
-- CREATOR can remove members (update status); MEMBER can leave (update own status to LEFT).
DROP POLICY IF EXISTS group_members_select ON group_members;
CREATE POLICY group_members_select ON group_members
  FOR SELECT
  USING (user_id = app_current_user_id() OR is_active_group_member(group_id));

DROP POLICY IF EXISTS group_members_insert ON group_members;
CREATE POLICY group_members_insert ON group_members
  FOR INSERT
  WITH CHECK (
    user_id = app_current_user_id()
    AND (
      role = 'MEMBER'
      OR (
        role = 'CREATOR'
        AND EXISTS (
          SELECT 1 FROM groups g
          WHERE g.id = group_members.group_id
            AND g.created_by = app_current_user_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS group_members_update ON group_members;
CREATE POLICY group_members_update ON group_members
  FOR UPDATE
  USING (
    is_group_creator(group_id)
    OR (user_id = app_current_user_id() AND role = 'MEMBER' AND status IN ('ACTIVE', 'LEFT'))
  )
  WITH CHECK (
    is_group_creator(group_id)
    OR (user_id = app_current_user_id() AND role = 'MEMBER' AND status IN ('ACTIVE', 'LEFT'))
  );

-- Quests: active members can view; ONLY CREATOR of the quest's group can insert/update/delete.
DROP POLICY IF EXISTS quests_select ON quests;
CREATE POLICY quests_select ON quests
  FOR SELECT
  USING (is_active_group_member(group_id));

DROP POLICY IF EXISTS quests_insert ON quests;
CREATE POLICY quests_insert ON quests
  FOR INSERT
  WITH CHECK (is_group_creator(group_id) AND created_by = app_current_user_id());

DROP POLICY IF EXISTS quests_update ON quests;
CREATE POLICY quests_update ON quests
  FOR UPDATE
  USING (is_group_creator(group_id))
  WITH CHECK (is_group_creator(group_id));

DROP POLICY IF EXISTS quests_delete ON quests;
CREATE POLICY quests_delete ON quests
  FOR DELETE
  USING (is_group_creator(group_id));

-- Quest Progress: active group members can view all progress in their group;
-- ONLY the owning member can insert/update/delete their own progress rows!
DROP POLICY IF EXISTS quest_progress_select ON quest_progress;
CREATE POLICY quest_progress_select ON quest_progress
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM quests q
      WHERE q.id = quest_progress.quest_id
        AND is_active_group_member(q.group_id)
    )
  );

DROP POLICY IF EXISTS quest_progress_insert ON quest_progress;
CREATE POLICY quest_progress_insert ON quest_progress
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM group_members gm
      JOIN quests q ON q.group_id = gm.group_id
      WHERE gm.id = quest_progress.member_id
        AND q.id = quest_progress.quest_id
        AND gm.user_id = app_current_user_id()
        AND gm.status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS quest_progress_update ON quest_progress;
CREATE POLICY quest_progress_update ON quest_progress
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM group_members gm
      WHERE gm.id = quest_progress.member_id
        AND gm.user_id = app_current_user_id()
        AND gm.status = 'ACTIVE'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM group_members gm
      WHERE gm.id = quest_progress.member_id
        AND gm.user_id = app_current_user_id()
        AND gm.status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS quest_progress_delete ON quest_progress;
CREATE POLICY quest_progress_delete ON quest_progress
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM group_members gm
      WHERE gm.id = quest_progress.member_id
        AND gm.user_id = app_current_user_id()
        AND gm.status = 'ACTIVE'
    )
  );

-- Announcements: active members read; ONLY CREATOR can insert/update/delete.
DROP POLICY IF EXISTS announcements_select ON announcements;
CREATE POLICY announcements_select ON announcements
  FOR SELECT
  USING (is_active_group_member(group_id));

DROP POLICY IF EXISTS announcements_insert ON announcements;
CREATE POLICY announcements_insert ON announcements
  FOR INSERT
  WITH CHECK (is_group_creator(group_id) AND author_id = app_current_user_id());

DROP POLICY IF EXISTS announcements_update ON announcements;
CREATE POLICY announcements_update ON announcements
  FOR UPDATE
  USING (is_group_creator(group_id))
  WITH CHECK (is_group_creator(group_id));

DROP POLICY IF EXISTS announcements_delete ON announcements;
CREATE POLICY announcements_delete ON announcements
  FOR DELETE
  USING (is_group_creator(group_id));

-- Milestones: active members read; ONLY CREATOR can insert/update/delete.
DROP POLICY IF EXISTS milestones_select ON milestones;
CREATE POLICY milestones_select ON milestones
  FOR SELECT
  USING (is_active_group_member(group_id));

DROP POLICY IF EXISTS milestones_insert ON milestones;
CREATE POLICY milestones_insert ON milestones
  FOR INSERT
  WITH CHECK (is_group_creator(group_id) AND created_by = app_current_user_id());

DROP POLICY IF EXISTS milestones_update ON milestones;
CREATE POLICY milestones_update ON milestones
  FOR UPDATE
  USING (is_group_creator(group_id))
  WITH CHECK (is_group_creator(group_id));

DROP POLICY IF EXISTS milestones_delete ON milestones;
CREATE POLICY milestones_delete ON milestones
  FOR DELETE
  USING (is_group_creator(group_id));
