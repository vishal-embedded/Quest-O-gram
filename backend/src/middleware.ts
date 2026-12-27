import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { verifyAccessToken } from "./auth.js";
import { pool, withUserQuery } from "./db.js";
import { isValidUuid } from "./utils.js";

export type GroupRole = "CREATOR" | "MEMBER";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
  };
  membership?: {
    id: string;
    groupId: string;
    userId: string;
    role: GroupRole;
    status: string;
  };
}

export class HttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = "ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new HttpError(401, "Authentication required.", "UNAUTHORIZED");
    }
    const token = authHeader.slice(7).trim();
    const payload = verifyAccessToken(token);

    // Confirm account still exists
    const userRes = await pool.query<{ id: string; email: string }>(
      "SELECT id, email FROM users WHERE id = $1",
      [payload.sub]
    );
    if (userRes.rowCount === 0) {
      throw new HttpError(401, "Account not found or session expired.", "UNAUTHORIZED");
    }

    req.user = { id: userRes.rows[0].id, email: userRes.rows[0].email };
    next();
  } catch (err) {
    if (err instanceof HttpError) return next(err);
    return next(new HttpError(401, "Invalid or expired session token.", "INVALID_TOKEN"));
  }
}

/**
 * Loads the authenticated user's ACTIVE membership in `:groupId` and optionally
 * enforces that the user holds a specific group-level role (e.g. CREATOR).
 */
export function requireGroupMembership(options?: { role?: GroupRole }) {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      const groupId = req.params.groupId;
      if (!userId) {
        throw new HttpError(401, "Authentication required.", "UNAUTHORIZED");
      }
      if (!groupId || !isValidUuid(groupId)) {
        throw new HttpError(400, "Invalid group identifier.", "INVALID_GROUP_ID");
      }

      const memberRes = await withUserQuery(userId, (client) =>
        client.query<{
          id: string;
          group_id: string;
          user_id: string;
          role: GroupRole;
          status: string;
        }>(
          `SELECT id, group_id, user_id, role, status
           FROM group_members
           WHERE group_id = $1 AND user_id = $2 AND status = 'ACTIVE'`,
          [groupId, userId]
        )
      );

      if (memberRes.rowCount === 0) {
        throw new HttpError(
          403,
          "You are not an active member of this shared quest group.",
          "NOT_GROUP_MEMBER"
        );
      }

      const membership = memberRes.rows[0];
      if (options?.role && membership.role !== options.role) {
        throw new HttpError(
          403,
          `This action requires the ${options.role} role for this group.`,
          "INSUFFICIENT_GROUP_ROLE"
        );
      }

      req.membership = {
        id: membership.id,
        groupId: membership.group_id,
        userId: membership.user_id,
        role: membership.role,
        status: membership.status,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }

  if (err instanceof ZodError) {
    const first = err.issues[0];
    const message = first
      ? `${first.path.join(".") || "input"}: ${first.message}`
      : "Invalid request payload.";
    return res.status(400).json({ error: message, code: "VALIDATION_ERROR", issues: err.issues });
  }

  const pgErr = err as { code?: string; message?: string; detail?: string };
  if (pgErr?.code === "23505") {
    return res.status(409).json({
      error: "A record with this unique value already exists.",
      code: "DUPLICATE_RECORD",
    });
  }
  if (pgErr?.code === "22P02" || pgErr?.code === "22023") {
    return res.status(400).json({
      error: pgErr.message || "Invalid input value.",
      code: "INVALID_INPUT",
    });
  }
  if (pgErr?.code === "42501") {
    return res.status(403).json({
      error: pgErr.message || "Permission denied for this group action.",
      code: "FORBIDDEN",
    });
  }
  if (pgErr?.code === "P0002") {
    return res.status(404).json({
      error: pgErr.message || "Resource not found.",
      code: "NOT_FOUND",
    });
  }

  console.error("Unhandled server error:", err);
  return res.status(500).json({
    error: "An unexpected server error occurred.",
    code: "INTERNAL_SERVER_ERROR",
  });
}
