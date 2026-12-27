import { Router } from "express";
import { z } from "zod";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  signAccessToken,
  verifyPassword,
} from "../auth.js";
import { pool, withTransaction, withUserQuery } from "../db.js";
import {
  buildPasswordResetEmail,
  buildVerificationEmail,
  sendEmail,
} from "../email.js";
import { asyncHandler, HttpError, requireAuth } from "../middleware.js";

const router = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required").max(120),
  displayName: z.string().trim().min(1, "Display name is required").max(60),
  email: z.string().trim().email("Please enter a valid email address").max(255),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
  avatarUrl: z
    .string()
    .trim()
    .url("Avatar URL must be a valid http(s) URL")
    .refine((u) => /^https?:\/\//i.test(u), "Avatar URL must use http or https")
    .optional()
    .or(z.literal("")),
});

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

const tokenSchema = z.object({
  token: z.string().trim().min(16, "Invalid token"),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, "Invalid reset token"),
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required").max(120).optional(),
  displayName: z
    .string()
    .trim()
    .min(1, "Display name is required")
    .max(60)
    .optional(),
  avatarUrl: z
    .string()
    .trim()
    .refine(
      (u) => u === "" || /^https?:\/\/.+/i.test(u),
      "Avatar URL must start with http:// or https://"
    )
    .nullable()
    .optional(),
});

async function loadUserProfile(userId: string) {
  const result = await withUserQuery(userId, (client) =>
    client.query<{
      id: string;
      email: string;
      email_verified_at: string | null;
      full_name: string;
      display_name: string;
      avatar_url: string | null;
      created_at: string;
      created_groups_count: string;
      joined_groups_count: string;
    }>(
      `SELECT
         u.id,
         u.email,
         u.email_verified_at,
         p.full_name,
         p.display_name,
         p.avatar_url,
         p.created_at,
         (SELECT COUNT(*) FROM group_members gm WHERE gm.user_id = u.id AND gm.role = 'CREATOR' AND gm.status = 'ACTIVE') AS created_groups_count,
         (SELECT COUNT(*) FROM group_members gm WHERE gm.user_id = u.id AND gm.role = 'MEMBER' AND gm.status = 'ACTIVE') AS joined_groups_count
       FROM users u
       JOIN profiles p ON p.id = u.id
       WHERE u.id = $1`,
      [userId]
    )
  );

  if (result.rowCount === 0) return null;
  const row = result.rows[0];
  return {
    id: row.id,
    email: row.email,
    emailVerified: Boolean(row.email_verified_at),
    emailVerifiedAt: row.email_verified_at,
    fullName: row.full_name,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
    createdGroupsCount: Number(row.created_groups_count),
    joinedGroupsCount: Number(row.joined_groups_count),
  };
}

// Universal account registration — no separate creator/member signup
router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const input = registerSchema.parse(req.body);
    const normalizedEmail = input.email.toLowerCase();
    const avatarUrl = input.avatarUrl ? input.avatarUrl.trim() : null;

    const existing = await pool.query(
      "SELECT 1 FROM users WHERE LOWER(email) = $1",
      [normalizedEmail]
    );
    if ((existing.rowCount ?? 0) > 0) {
      throw new HttpError(
        409,
        "An account with this email already exists.",
        "EMAIL_TAKEN"
      );
    }

    const passwordHash = await hashPassword(input.password);
    const { rawToken, tokenHash } = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const userId = await withTransaction(async (client) => {
      const userInsert = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash)
         VALUES ($1, $2)
         RETURNING id`,
        [normalizedEmail, passwordHash]
      );
      const newUserId = userInsert.rows[0].id;

      await client.query("SELECT set_config('app.current_user_id', $1, true)", [
        newUserId,
      ]);

      await client.query(
        `INSERT INTO profiles (id, full_name, display_name, avatar_url)
         VALUES ($1, $2, $3, $4)`,
        [newUserId, input.fullName, input.displayName, avatarUrl]
      );

      await client.query(
        `INSERT INTO auth_tokens (user_id, token_hash, purpose, expires_at)
         VALUES ($1, $2, 'EMAIL_VERIFY', $3)`,
        [newUserId, tokenHash, expiresAt.toISOString()]
      );

      return newUserId;
    });

    const emailResult = await sendEmail(
      buildVerificationEmail(normalizedEmail, input.displayName, rawToken)
    );
    const token = signAccessToken(userId, normalizedEmail);
    const user = await loadUserProfile(userId);

    res.status(201).json({
      token,
      user,
      emailVerification: {
        sent: emailResult.delivered,
        devPreviewUrl: emailResult.devPreviewUrl ?? null,
      },
    });
  })
);

// Universal account login — single endpoint for everyone
router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const normalizedEmail = input.email.toLowerCase();

    const userRes = await pool.query<{
      id: string;
      email: string;
      password_hash: string;
    }>(
      `SELECT id, email, password_hash
       FROM users
       WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    if (userRes.rowCount === 0) {
      throw new HttpError(401, "Invalid email or password.", "INVALID_CREDENTIALS");
    }

    const account = userRes.rows[0];
    const ok = await verifyPassword(input.password, account.password_hash);
    if (!ok) {
      throw new HttpError(401, "Invalid email or password.", "INVALID_CREDENTIALS");
    }

    const token = signAccessToken(account.id, account.email);
    const user = await loadUserProfile(account.id);

    res.json({ token, user });
  })
);

router.post("/logout", (_req, res) => {
  res.json({ ok: true });
});

router.post(
  "/verify-email",
  asyncHandler(async (req, res) => {
    const { token } = tokenSchema.parse(req.body);
    const tokenHash = hashOpaqueToken(token);

    const userId = await withTransaction(async (client) => {
      const tokenRes = await client.query<{
        id: string;
        user_id: string;
        expires_at: string;
        used_at: string | null;
      }>(
        `SELECT id, user_id, expires_at, used_at
         FROM auth_tokens
         WHERE token_hash = $1 AND purpose = 'EMAIL_VERIFY'
         FOR UPDATE`,
        [tokenHash]
      );

      if (tokenRes.rowCount === 0) {
        throw new HttpError(400, "Invalid verification link.", "INVALID_TOKEN");
      }

      const row = tokenRes.rows[0];
      if (row.used_at) {
        throw new HttpError(
          400,
          "This verification link has already been used.",
          "TOKEN_USED"
        );
      }
      if (new Date(row.expires_at).getTime() < Date.now()) {
        throw new HttpError(
          400,
          "This verification link has expired. Request a new one from your profile.",
          "TOKEN_EXPIRED"
        );
      }

      await client.query("UPDATE auth_tokens SET used_at = now() WHERE id = $1", [
        row.id,
      ]);
      await client.query(
        "UPDATE users SET email_verified_at = now(), updated_at = now() WHERE id = $1",
        [row.user_id]
      );

      return row.user_id;
    });

    const user = await loadUserProfile(userId);
    res.json({ verified: true, user });
  })
);

router.post(
  "/resend-verification",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const user = await loadUserProfile(userId);
    if (!user) {
      throw new HttpError(404, "Account not found.", "NOT_FOUND");
    }
    if (user.emailVerified) {
      return res.json({ alreadyVerified: true, sent: false });
    }

    const { rawToken, tokenHash } = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await pool.query(
      `INSERT INTO auth_tokens (user_id, token_hash, purpose, expires_at)
       VALUES ($1, $2, 'EMAIL_VERIFY', $3)`,
      [userId, tokenHash, expiresAt.toISOString()]
    );

    const emailResult = await sendEmail(
      buildVerificationEmail(user.email, user.displayName, rawToken)
    );

    res.json({
      sent: emailResult.delivered,
      devPreviewUrl: emailResult.devPreviewUrl ?? null,
    });
  })
);

router.post(
  "/forgot-password",
  asyncHandler(async (req, res) => {
    const { email } = forgotPasswordSchema.parse(req.body);
    const normalizedEmail = email.toLowerCase();

    const userRes = await withTransaction(async (client) => {
      const found = await client.query<{ id: string }>(
        "SELECT id FROM users WHERE LOWER(email) = $1",
        [normalizedEmail]
      );
      if (found.rowCount === 0) return null;
      const uid = found.rows[0].id;
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [uid]);
      return client.query<{
        id: string;
        email: string;
        display_name: string;
      }>(
        `SELECT u.id, u.email, p.display_name
         FROM users u
         JOIN profiles p ON p.id = u.id
         WHERE u.id = $1`,
        [uid]
      );
    });

    let devPreviewUrl: string | null = null;

    if (userRes && (userRes.rowCount ?? 0) > 0) {
      const account = userRes.rows[0];
      const { rawToken, tokenHash } = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await pool.query(
        `INSERT INTO auth_tokens (user_id, token_hash, purpose, expires_at)
         VALUES ($1, $2, 'PASSWORD_RESET', $3)`,
        [account.id, tokenHash, expiresAt.toISOString()]
      );

      const emailResult = await sendEmail(
        buildPasswordResetEmail(account.email, account.display_name, rawToken)
      );
      devPreviewUrl = emailResult.devPreviewUrl ?? null;
    }

    // Generic message prevents account enumeration
    res.json({
      message:
        "If an account exists for that email, a password reset link has been sent.",
      devPreviewUrl,
    });
  })
);

router.post(
  "/reset-password",
  asyncHandler(async (req, res) => {
    const { token, newPassword } = resetPasswordSchema.parse(req.body);
    const tokenHash = hashOpaqueToken(token);
    const newHash = await hashPassword(newPassword);

    await withTransaction(async (client) => {
      const tokenRes = await client.query<{
        id: string;
        user_id: string;
        expires_at: string;
        used_at: string | null;
      }>(
        `SELECT id, user_id, expires_at, used_at
         FROM auth_tokens
         WHERE token_hash = $1 AND purpose = 'PASSWORD_RESET'
         FOR UPDATE`,
        [tokenHash]
      );

      if (tokenRes.rowCount === 0) {
        throw new HttpError(400, "Invalid password reset link.", "INVALID_TOKEN");
      }

      const row = tokenRes.rows[0];
      if (row.used_at) {
        throw new HttpError(
          400,
          "This password reset link has already been used.",
          "TOKEN_USED"
        );
      }
      if (new Date(row.expires_at).getTime() < Date.now()) {
        throw new HttpError(
          400,
          "This password reset link has expired. Please request a new one.",
          "TOKEN_EXPIRED"
        );
      }

      await client.query("UPDATE auth_tokens SET used_at = now() WHERE id = $1", [
        row.id,
      ]);
      await client.query(
        "UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2",
        [newHash, row.user_id]
      );
    });

    res.json({
      reset: true,
      message: "Password updated successfully. You can now sign in.",
    });
  })
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await loadUserProfile(req.user!.id);
    if (!user) {
      throw new HttpError(404, "Profile not found.", "NOT_FOUND");
    }
    res.json({ user });
  })
);

router.patch(
  "/profile",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = updateProfileSchema.parse(req.body);
    const userId = req.user!.id;

    const updates: string[] = [];
    const values: unknown[] = [];

    if (input.fullName !== undefined) {
      values.push(input.fullName);
      updates.push(`full_name = $${values.length}`);
    }
    if (input.displayName !== undefined) {
      values.push(input.displayName);
      updates.push(`display_name = $${values.length}`);
    }
    if (input.avatarUrl !== undefined) {
      values.push(input.avatarUrl === "" ? null : input.avatarUrl);
      updates.push(`avatar_url = $${values.length}`);
    }

    if (updates.length > 0) {
      values.push(userId);
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE profiles SET ${updates.join(", ")} WHERE id = $${values.length}`,
          values
        );
      }, userId);
    }

    const user = await loadUserProfile(userId);
    res.json({ user });
  })
);

export default router;
