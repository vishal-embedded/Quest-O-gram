# Quest-o-gram

Quest-o-gram is a full-stack shared quest and botanical garden application designed around **universal user accounts** and **group-scoped roles (`CREATOR` and `MEMBER`)**.

- **Frontend** (`/frontend`): React + Vite + TypeScript + Tailwind CSS — ready to deploy on **Vercel**.
- **Backend** (`/backend`): Node.js + Express + TypeScript REST API — ready to deploy on **Railway**.
- **Database** (`backend/db/schema.sql`): Pure **PostgreSQL** SQL schema with foreign keys, indexes, unique constraints, **Row Level Security (RLS)** policies, and a transactional `transfer_group_ownership()` function.

---

## Core Design Principles

1. **One universal account system**: Every person registers and signs in through the same authentication interface with equal platform privileges. There is no separate host/user signup or login.
2. **Roles are group-scoped, never permanent**: Every membership in `group_members` holds either `CREATOR` or `MEMBER` for that specific group. One person can simultaneously be a `CREATOR` in one group and a `MEMBER` in several others.
3. **Server-side & SQL enforcement**: Every mutation is checked by Express authorization middleware **and** scoped inside PostgreSQL transactions setting `app.current_user_id` for RLS policies.
4. **Progress isolation**: All active group members can view one another's progress, but no user — not even a group's `CREATOR` — can modify another member's `quest_progress` rows.
5. **Transactional ownership transfer**: `transfer_group_ownership(group_id, current_creator_id, new_creator_id)` locks the group row, demotes the old `CREATOR` to `MEMBER`, promotes the target `MEMBER` to `CREATOR`, and updates `groups.created_by` atomically. A partial unique index guarantees at most one active `CREATOR` per group.

---

## Database Tables (`backend/db/schema.sql`)

| Table | Purpose |
| --- | --- |
| `users` | Universal authentication credentials (`id`, `email`, `password_hash`, `email_verified_at`) |
| `auth_tokens` | Single-use SHA-256 hashed tokens for email verification and password resets |
| `profiles` | Public member profiles (`id`, `full_name`, `display_name`, `avatar_url`, `created_at`) |
| `groups` | Shared quest groups (`id`, `name`, `description`, `invitation_code`, `invite_enabled`, `created_by`, `timezone`, `created_at`, `status`) |
| `group_members` | Group memberships (`id`, `group_id`, `user_id`, `role` ∈ `CREATOR`/`MEMBER`, `joined_at`, `status`) |
| `quests` | Quests inside a group (`id`, `group_id`, `title`, `description`, `quest_type`, `target_configuration`, `start_date`, `end_date`, `status`, `created_by`, `created_at`) |
| `quest_progress` | Per-member daily logs (`id`, `quest_id`, `member_id`, `progress_date`, `completed_quantity`, `target_quantity`, `completion_status`, `updated_at`) |
| `announcements` | Group announcements posted by the group's `CREATOR` |
| `milestones` | Collective group completion targets visible to all active members |

---

## Group Role Matrix

| Capability | `CREATOR` (this group) | `MEMBER` (this group) |
| --- | :---: | :---: |
| Create / edit / archive / delete quests | Yes | No |
| Configure quest schedules & targets | Yes | No |
| View all member progress | Yes | Yes |
| Update own daily progress | Yes | Yes |
| Update another member's progress | No | No |
| Access group garden, leaderboard, history, milestones | Yes | Yes |
| Post / delete announcements | Yes | No |
| Remove members | Yes | No |
| Manage group settings & invitation codes | Yes | No |
| Transfer ownership to another member | Yes | No |
| Leave group | Transfer ownership first | Yes |

---

## Local Development

### Prerequisites
- Node.js 20+
- PostgreSQL 15+

### 1. Create the local database
```bash
createdb questogram
```

### 2. Configure and start the backend
```bash
cd backend
cp .env.example .env
# Edit DATABASE_URL in .env if your local Postgres uses different credentials
npm install
npm run db:migrate
npm run dev
```
The API listens on `http://localhost:4000`. In development (when `RESEND_API_KEY` is blank), email verification and password reset links are printed to the API console and surfaced in the UI for easy testing.

### 3. Start the frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` requests directly to `http://localhost:4000`.

### 4. Run tests & builds
```bash
# Backend integration tests (universal auth, roles, invite codes, progress isolation, ownership transfer)
cd backend && npm test && npm run build

# Frontend production build
cd frontend && npm run build
```

---

## Production Deployment

### Backend + PostgreSQL on Railway
1. Create a new Railway project and add a **PostgreSQL** service.
2. Add a service connected to this repo with **Root Directory** set to `backend` (`railway.json` is pre-configured to run `npm run db:migrate && npm start`).
3. Configure environment variables on the backend service:
   - `DATABASE_URL` (reference Railway's Postgres variable)
   - `DATABASE_SSL=true`
   - `NODE_ENV=production`
   - `JWT_SECRET` (generate with `openssl rand -hex 32`)
   - `APP_URL` (your Vercel frontend URL, e.g. `https://quest-o-gram.vercel.app`)
   - `CORS_ORIGINS` (your Vercel frontend URL, comma-separated if multiple)
   - `RESEND_API_KEY` & `EMAIL_FROM` (optional, for real verification & reset emails)
4. *(Recommended for DB-enforced RLS)*: Because Postgres superusers bypass RLS, create a dedicated non-superuser app role with `SELECT, INSERT, UPDATE, DELETE` grants on the tables and point `DATABASE_URL` to that role.

### Frontend on Vercel
1. Import this repository in Vercel with **Root Directory** set to `frontend` (`vercel.json` handles SPA routing).
2. Add environment variable:
   - `VITE_API_URL` = your Railway backend URL (no trailing slash, e.g. `https://quest-o-gram-api.up.railway.app`)
3. Deploy. Vercel will build the static bundle with `npm run build`.
