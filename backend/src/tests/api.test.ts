import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import type { AddressInfo } from "node:net";
import { createApp } from "../index.js";
import { pool } from "../db.js";

let server: http.Server;
let baseUrl: string;

async function api<T = any>(
  method: string,
  path: string,
  options?: { token?: string; body?: unknown }
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options?.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

function extractTokenFromPreviewUrl(url: string | null | undefined): string {
  assert.ok(url, "Expected devPreviewUrl to be present in dev mode");
  const parsed = new URL(url);
  const token = parsed.searchParams.get("token");
  assert.ok(token, "Expected token query parameter in preview URL");
  return token;
}

describe("Quest-o-gram universal auth, group roles & permissions", () => {
  const suffix = Date.now();
  const aliceEmail = `alice-${suffix}@example.com`;
  const bobEmail = `bob-${suffix}@example.com`;
  const carolEmail = `carol-${suffix}@example.com`;

  let aliceToken = "";
  let aliceId = "";
  let bobToken = "";
  let bobId = "";
  let carolToken = "";

  let groupAId = "";
  let groupAInvite = "";
  let groupBId = "";
  let questAId = "";
  let bobMemberIdInA = "";
  let carolMemberIdInA = "";

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    try {
      // Cleanup test records cleanly (best-effort when running under strict RLS app role)
      await pool.query("DELETE FROM groups WHERE id = ANY($1)", [
        [groupAId, groupBId].filter(Boolean),
      ]);
      await pool.query("DELETE FROM users WHERE email = ANY($1)", [
        [aliceEmail, bobEmail, carolEmail],
      ]);
    } catch {
      // Under non-superuser RLS roles, test rows are removed outside the app role by the runner
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
      await pool.end();
    }
  });

  it("registers universal accounts and verifies email", async () => {
    const rAlice = await api("POST", "/api/auth/register", {
      body: {
        fullName: "Alice Gardener",
        displayName: "Alice",
        email: aliceEmail,
        password: "Password123!",
      },
    });
    assert.equal(rAlice.status, 201);
    aliceToken = rAlice.data.token;
    aliceId = rAlice.data.user.id;
    assert.equal(rAlice.data.user.emailVerified, false);

    // Verify email using single-use token
    const verifyToken = extractTokenFromPreviewUrl(
      rAlice.data.emailVerification.devPreviewUrl
    );
    const verified = await api("POST", "/api/auth/verify-email", {
      body: { token: verifyToken },
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.data.user.emailVerified, true);

    // Reusing token must fail
    const reused = await api("POST", "/api/auth/verify-email", {
      body: { token: verifyToken },
    });
    assert.equal(reused.status, 400);

    const rBob = await api("POST", "/api/auth/register", {
      body: {
        fullName: "Bob Runner",
        displayName: "Bob",
        email: bobEmail,
        password: "Password123!",
      },
    });
    assert.equal(rBob.status, 201);
    bobToken = rBob.data.token;
    bobId = rBob.data.user.id;

    const rCarol = await api("POST", "/api/auth/register", {
      body: {
        fullName: "Carol Reader",
        displayName: "Carol",
        email: carolEmail,
        password: "Password123!",
      },
    });
    assert.equal(rCarol.status, 201);
    carolToken = rCarol.data.token;
  });

  it("supports secure forgot-password and reset-password flow", async () => {
    const forgot = await api("POST", "/api/auth/forgot-password", {
      body: { email: bobEmail },
    });
    assert.equal(forgot.status, 200);
    const resetToken = extractTokenFromPreviewUrl(forgot.data.devPreviewUrl);

    const reset = await api("POST", "/api/auth/reset-password", {
      body: { token: resetToken, newPassword: "NewPassword456!" },
    });
    assert.equal(reset.status, 200);

    const oldLogin = await api("POST", "/api/auth/login", {
      body: { email: bobEmail, password: "Password123!" },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await api("POST", "/api/auth/login", {
      body: { email: bobEmail, password: "NewPassword456!" },
    });
    assert.equal(newLogin.status, 200);
    bobToken = newLogin.data.token;
  });

  it("allows same account to be CREATOR in one group and MEMBER in another", async () => {
    const createA = await api("POST", "/api/groups", {
      token: aliceToken,
      body: {
        name: "Morning Reading Circle",
        description: "Read 20 pages together every morning.",
        timezone: "UTC",
      },
    });
    assert.equal(createA.status, 201);
    assert.equal(createA.data.group.role, "CREATOR");
    groupAId = createA.data.group.id;
    groupAInvite = createA.data.group.invitationCode;
    assert.match(groupAInvite, /^QG-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const createB = await api("POST", "/api/groups", {
      token: bobToken,
      body: {
        name: "Evening Walks",
        description: "Walk 30 minutes after sunset.",
        timezone: "UTC",
      },
    });
    assert.equal(createB.status, 201);
    assert.equal(createB.data.group.role, "CREATOR");
    groupBId = createB.data.group.id;

    // Preview invite code before joining
    const preview = await api("GET", `/api/groups/invite/${groupAInvite}`, {
      token: bobToken,
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.group.name, "Morning Reading Circle");
    assert.equal(preview.data.group.description, "Read 20 pages together every morning.");

    // Join as MEMBER
    const joinBob = await api("POST", "/api/groups/join", {
      token: bobToken,
      body: { invitationCode: groupAInvite },
    });
    assert.equal(joinBob.status, 201);
    assert.equal(joinBob.data.membership.role, "MEMBER");
    bobMemberIdInA = joinBob.data.membership.id;

    // Prevent duplicate membership
    const dupJoin = await api("POST", "/api/groups/join", {
      token: bobToken,
      body: { invitationCode: groupAInvite },
    });
    assert.equal(dupJoin.status, 409);

    // Carol joins Group A too
    const joinCarol = await api("POST", "/api/groups/join", {
      token: carolToken,
      body: { invitationCode: groupAInvite },
    });
    assert.equal(joinCarol.status, 201);
    carolMemberIdInA = joinCarol.data.membership.id;

    // Dashboard for Bob shows Group B under createdGroups and Group A under joinedGroups
    const bobDash = await api("GET", "/api/dashboard", { token: bobToken });
    assert.equal(bobDash.status, 200);
    assert.equal(bobDash.data.createdGroups.length, 1);
    assert.equal(bobDash.data.createdGroups[0].id, groupBId);
    assert.equal(bobDash.data.joinedGroups.length, 1);
    assert.equal(bobDash.data.joinedGroups[0].id, groupAId);
  });

  it("enforces CREATOR vs MEMBER permissions strictly per group", async () => {
    // Non-member Alice cannot access Group B
    const aliceViewB = await api("GET", `/api/groups/${groupBId}`, {
      token: aliceToken,
    });
    assert.equal(aliceViewB.status, 403);

    // Bob (MEMBER in Group A, CREATOR in Group B) cannot create quests in Group A
    const bobCreateQuestA = await api("POST", `/api/groups/${groupAId}/quests`, {
      token: bobToken,
      body: {
        title: "Unauthorized Quest",
        questType: "DAILY_HABIT",
        startDate: "2026-12-21",
      },
    });
    assert.equal(bobCreateQuestA.status, 403);

    // Alice (CREATOR in Group A) can create a quest in Group A
    const aliceCreateQuest = await api("POST", `/api/groups/${groupAId}/quests`, {
      token: aliceToken,
      body: {
        title: "Read 20 pages",
        description: "Any book counts.",
        questType: "QUANTITY_GOAL",
        targetConfiguration: {
          target_quantity: 20,
          unit: "pages",
          cadence: "daily",
        },
        startDate: "2026-12-01",
      },
    });
    assert.equal(aliceCreateQuest.status, 201);
    questAId = aliceCreateQuest.data.quest.id;

    // Bob cannot edit or delete Alice's quest
    const bobEditQuest = await api(
      "PATCH",
      `/api/groups/${groupAId}/quests/${questAId}`,
      { token: bobToken, body: { title: "Hacked" } }
    );
    assert.equal(bobEditQuest.status, 403);

    const bobDeleteQuest = await api(
      "DELETE",
      `/api/groups/${groupAId}/quests/${questAId}`,
      { token: bobToken }
    );
    assert.equal(bobDeleteQuest.status, 403);

    // Bob cannot post announcements, rotate invite code, or update settings in Group A
    assert.equal(
      (
        await api("POST", `/api/groups/${groupAId}/announcements`, {
          token: bobToken,
          body: { title: "Nope", body: "Not allowed" },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await api("POST", `/api/groups/${groupAId}/invite-code/regenerate`, {
          token: bobToken,
        })
      ).status,
      403
    );
    assert.equal(
      (
        await api("PATCH", `/api/groups/${groupAId}`, {
          token: bobToken,
          body: { name: "Renamed" },
        })
      ).status,
      403
    );

    // Bob cannot view Group A invitation code in group detail response
    const bobViewA = await api("GET", `/api/groups/${groupAId}`, {
      token: bobToken,
    });
    assert.equal(bobViewA.status, 200);
    assert.equal(bobViewA.data.group.invitationCode, null);

    // Bob cannot remove Carol
    const bobRemoveCarol = await api(
      "POST",
      `/api/groups/${groupAId}/members/${carolMemberIdInA}/remove`,
      { token: bobToken }
    );
    assert.equal(bobRemoveCarol.status, 403);
  });

  it("isolates daily progress updates to each member's own row", async () => {
    // Bob updates his own progress
    const bobLog = await api(
      "PUT",
      `/api/groups/${groupAId}/quests/${questAId}/progress`,
      {
        token: bobToken,
        body: { progressDate: "2026-12-21", completedQuantity: 20 },
      }
    );
    assert.equal(bobLog.status, 200);
    assert.equal(bobLog.data.progress.completionStatus, "COMPLETED");
    assert.equal(bobLog.data.progress.memberId, bobMemberIdInA);

    // Carol tries to overwrite Bob's progress -> rejected
    const carolHack = await api(
      "PUT",
      `/api/groups/${groupAId}/quests/${questAId}/progress`,
      {
        token: carolToken,
        body: {
          progressDate: "2026-12-21",
          completedQuantity: 0,
          memberId: bobMemberIdInA,
        },
      }
    );
    assert.equal(carolHack.status, 403);

    // Even CREATOR Alice cannot modify Bob's progress
    const aliceHack = await api(
      "PUT",
      `/api/groups/${groupAId}/quests/${questAId}/progress`,
      {
        token: aliceToken,
        body: {
          progressDate: "2026-12-21",
          completedQuantity: 5,
          memberId: bobMemberIdInA,
        },
      }
    );
    assert.equal(aliceHack.status, 403);

    // All active members can view other members' progress
    const viewProgress = await api(
      "GET",
      `/api/groups/${groupAId}/quests/${questAId}/progress`,
      { token: carolToken }
    );
    assert.equal(viewProgress.status, 200);
    assert.equal(viewProgress.data.progress.length, 1);
    assert.equal(viewProgress.data.progress[0].completedQuantity, 20);
  });

  it("handles transactional ownership transfer and creator leave guard", async () => {
    // Alice (CREATOR) cannot leave without transferring ownership
    const creatorLeave = await api("POST", `/api/groups/${groupAId}/leave`, {
      token: aliceToken,
    });
    assert.equal(creatorLeave.status, 409);

    // Alice transfers Group A ownership to Bob atomically
    const transfer = await api(
      "POST",
      `/api/groups/${groupAId}/transfer-ownership`,
      {
        token: aliceToken,
        body: { newCreatorUserId: bobId },
      }
    );
    assert.equal(transfer.status, 200);
    assert.equal(transfer.data.newCreatorId, bobId);
    assert.equal(transfer.data.previousCreatorId, aliceId);

    // Now Bob is CREATOR and can edit the quest
    const bobNowEdits = await api(
      "PATCH",
      `/api/groups/${groupAId}/quests/${questAId}`,
      { token: bobToken, body: { title: "Read 25 pages" } }
    );
    assert.equal(bobNowEdits.status, 200);
    assert.equal(bobNowEdits.data.quest.title, "Read 25 pages");

    // Alice is now MEMBER and loses CREATOR permissions in Group A
    const aliceNowBlocked = await api(
      "POST",
      `/api/groups/${groupAId}/announcements`,
      { token: aliceToken, body: { title: "Old creator", body: "Should fail" } }
    );
    assert.equal(aliceNowBlocked.status, 403);

    // Alice can now leave Group A cleanly as a MEMBER
    const aliceLeaves = await api("POST", `/api/groups/${groupAId}/leave`, {
      token: aliceToken,
    });
    assert.equal(aliceLeaves.status, 200);
    assert.equal(aliceLeaves.data.left, true);

    // Bob (now CREATOR of Group A) exercises garden, leaderboard, milestones, announcements, history & invite rotation
    const postAnn = await api("POST", `/api/groups/${groupAId}/announcements`, {
      token: bobToken,
      body: { title: "Welcome!", body: "Let's read daily.", pinned: true },
    });
    assert.equal(postAnn.status, 201);

    const createMs = await api("POST", `/api/groups/${groupAId}/milestones`, {
      token: bobToken,
      body: { title: "10 Check-ins", targetCompletions: 10 },
    });
    assert.equal(createMs.status, 201);

    const garden = await api("GET", `/api/groups/${groupAId}/garden`, {
      token: carolToken,
    });
    assert.equal(garden.status, 200);
    assert.equal(garden.data.totalCompleted, 1);

    const leaderboard = await api("GET", `/api/groups/${groupAId}/leaderboard`, {
      token: carolToken,
    });
    assert.equal(leaderboard.status, 200);
    assert.equal(leaderboard.data.leaderboard[0].userId, bobId);

    const history = await api("GET", `/api/groups/${groupAId}/history`, {
      token: carolToken,
    });
    assert.equal(history.status, 200);
    assert.equal(history.data.recentLogs.length, 1);

    const regen = await api(
      "POST",
      `/api/groups/${groupAId}/invite-code/regenerate`,
      { token: bobToken }
    );
    assert.equal(regen.status, 200);
    assert.notEqual(regen.data.invitationCode, groupAInvite);
    assert.match(regen.data.invitationCode, /^QG-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Old invite code is immediately invalid
    const oldPreview = await api("GET", `/api/groups/invite/${groupAInvite}`, {
      token: aliceToken,
    });
    assert.equal(oldPreview.status, 404);

    // Bob removes Carol
    const removeCarol = await api(
      "POST",
      `/api/groups/${groupAId}/members/${carolMemberIdInA}/remove`,
      { token: bobToken }
    );
    assert.equal(removeCarol.status, 200);
  });
});
