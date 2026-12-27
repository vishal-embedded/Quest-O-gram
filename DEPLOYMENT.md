# Quest-o-gram Deployment Guide

This guide walks you step-by-step through pushing **Quest-o-gram** to GitHub and deploying it online.

---

## First: How the App Fits Together

Quest-o-gram has three parts:

| Part | Folder | What it does | Where to host |
| --- | --- | --- | --- |
| **Frontend** | `frontend/` | React + Vite website | **Vercel** *(recommended)* or **GitHub Pages** |
| **Backend API** | `backend/` | Node.js + Express server (auth, roles, quests, API) | **Railway** *(pre-configured)* or **Render** |
| **Database** | `backend/db/schema.sql` | PostgreSQL SQL database | **Railway Postgres** or **Render / Neon Postgres** |

> **Important note about GitHub Pages:** GitHub Pages can only host static files (`frontend/`). It **cannot** run the Node.js backend or PostgreSQL database. You can use GitHub Pages for the frontend, as long as the backend and database are deployed on a server like Railway or Render (Step 1).
>
> **Vercel is simpler than GitHub Pages** for this app because `frontend/vercel.json` already handles page refreshes, email verification links, and clean URLs out of the box.

---

## Step 0: Push Your Project to GitHub

1. Create a new empty repository on [GitHub](https://github.com/new) (for example, `Quest-o-gram`). Do **not** add a README or `.gitignore` on GitHub since this project already has both.
2. From the project root folder, run:

```bash
cd /Users/vishal/Documents/Projects/Quest-o-gram
git init
git add .
git commit -m "Initial Quest-o-gram commit"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo-name>.git
git push -u origin main
```

Your root `.gitignore` already excludes `node_modules/`, `dist/`, and `.env` files so no secrets will be committed.

---

## Step 1: Deploy Backend + PostgreSQL (Required)

### Option A: Railway *(Recommended — pre-configured)*

The repository already includes [backend/railway.json](backend/railway.json), which automatically builds the backend, runs `npm run db:migrate`, starts the server, and checks `/api/health`.

1. Sign in to [Railway](https://railway.app) with your GitHub account.
2. Click **New Project** → **Database** → **Add PostgreSQL**.
3. In the same project, click **+ Create** → **GitHub Repo** and choose your `Quest-o-gram` repository.
4. Open the new backend service → **Settings**:
   - Set **Root Directory** to `backend`.
   - Confirm Railway picks up `railway.json` (Build Command: `npm install && npm run build`, Start Command: `npm run db:migrate && npm start`).
5. Go to the **Variables** tab and add:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` *(use Railway's variable reference)* |
| `DATABASE_SSL` | `true` *(try `false` if Railway uses private internal networking and TLS handshake fails)* |
| `JWT_SECRET` | A random string at least 32 characters long (generate locally with `openssl rand -hex 32`) |
| `APP_URL` | Placeholder `https://example.com` for now — update this after Step 2 |
| `CORS_ORIGINS` | Placeholder `https://example.com` for now — update this after Step 2 |
| `RESEND_API_KEY` | *(Optional)* Your [Resend](https://resend.com) API key for real verification & password-reset emails |
| `EMAIL_FROM` | *(Optional)* Sender address verified in Resend, e.g. `Quest-o-gram <noreply@yourdomain.com>` |

> Do **not** hardcode `PORT` — Railway injects it automatically and the server reads `process.env.PORT`.

6. Under **Settings** → **Networking**, click **Generate Domain** to get a public backend URL like:
   ```text
   https://quest-o-gram-production.up.railway.app
   ```
7. Verify it works by opening `https://<your-railway-domain>/api/health` in your browser. You should see:
   ```json
   { "status": "ok", "database": "connected" }
   ```

### Option B: Render *(Alternative)*

1. Sign in to [Render](https://render.com) and create a **PostgreSQL** database first; copy its **Internal Database URL** (or External URL if needed).
2. Create a **Web Service** connected to your GitHub repo:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm run db:migrate && npm start`
   - **Health Check Path:** `/api/health`
3. Add the same environment variables as listed in the Railway table above (`DATABASE_SSL=true` for Render external Postgres connections).
4. Note your public Render URL (e.g. `https://quest-o-gram-api.onrender.com`).

---

## Step 2 (Option A): Deploy Frontend on Vercel *(Recommended)*

1. Sign in to [Vercel](https://vercel.com) with your GitHub account.
2. Click **Add New…** → **Project** and import your `Quest-o-gram` repository.
3. Configure the project:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build` *(default)*
   - **Output Directory:** `dist` *(default)*
4. Under **Environment Variables**, add:
   - **Name:** `VITE_API_URL`
   - **Value:** Your backend URL from Step 1 **with no trailing slash**, e.g.
     ```text
     https://quest-o-gram-production.up.railway.app
     ```
5. Click **Deploy**. Vercel builds the site and gives you a URL like:
   ```text
   https://quest-o-gram.vercel.app
   ```
6. **Connect CORS & Email Links back on Railway/Render:**
   Update these two variables on your **backend** service (with **no trailing slash**), then redeploy the backend:
   - `APP_URL` = `https://quest-o-gram.vercel.app`
   - `CORS_ORIGINS` = `https://quest-o-gram.vercel.app`

---

## Step 2 (Option B): Deploy Frontend on GitHub Pages

You can host `frontend/` on GitHub Pages for free alongside your Step 1 backend. Because GitHub Pages serves projects from a subpath (`https://<username>.github.io/<repo-name>/`) and does not natively support SPA route rewrites like `frontend/vercel.json`, follow these exact steps:

### 1. Set the Vite `base` path

Edit `frontend/vite.config.ts` so built asset paths work under your repository subpath:

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? "/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
});
```

### 2. Configure React Router for the subpath

In `frontend/src/App.tsx`, pass `basename` to `<BrowserRouter>`:

```tsx
<BrowserRouter basename={import.meta.env.BASE_URL}>
```

> **About refreshing nested pages (like `/groups/...` or `/verify-email`):** On GitHub Pages, direct visits to nested routes hit GitHub's 404 page unless you add a `404.html` fallback. Copying `dist/index.html` to `dist/404.html` in the workflow below makes nested pages and email links load cleanly (browsers will still load the app, though the initial HTTP status code is 404).

### 3. Add a GitHub Actions workflow

Create `.github/workflows/deploy-pages.yml` in the root of your repo:

```yaml
name: Deploy Frontend to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build-and-deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
          cache-dependency-path: frontend/package-lock.json

      - name: Install dependencies
        working-directory: frontend
        run: npm ci

      - name: Build frontend
        working-directory: frontend
        env:
          VITE_API_URL: ${{ vars.VITE_API_URL }}
          VITE_BASE_PATH: /${{ github.event.repository.name }}/
        run: npm run build

      - name: Add SPA fallback (404.html)
        run: cp frontend/dist/index.html frontend/dist/404.html

      - name: Upload Pages artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: frontend/dist

      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

### 4. Configure GitHub repository settings

1. Go to your repo on GitHub → **Settings** → **Pages**:
   - Under **Build and deployment** → **Source**, select **GitHub Actions**.
2. Go to **Settings** → **Secrets and variables** → **Actions** → **Variables** tab:
   - Click **New repository variable**.
   - **Name:** `VITE_API_URL`
   - **Value:** Your backend URL from Step 1 (no trailing slash), e.g. `https://quest-o-gram-production.up.railway.app`.
3. Commit and push the changes to `main`. Watch the **Actions** tab until deployment finishes. Your site will be live at:
   ```text
   https://<your-username>.github.io/<your-repo-name>/
   ```

### 5. Update Backend `APP_URL` and `CORS_ORIGINS`

> **Watch out for CORS!** Browsers only send the **origin** (`scheme + host`, with **no repo path**) in the `Origin` header, whereas email links need the full app path.

Set these on your Railway/Render backend and redeploy:

- `APP_URL` = `https://<your-username>.github.io/<your-repo-name>` *(no trailing slash)*
- `CORS_ORIGINS` = `https://<your-username>.github.io` *(origin only — no repo name!)*

*(If you want to support both Vercel and GitHub Pages during testing, separate origins with commas in `CORS_ORIGINS`.)*

---

## Step 3: Sending Real Verification & Password-Reset Emails (Optional)

In production (`NODE_ENV=production`), Quest-o-gram hides `devPreviewUrl` from API responses for security. To actually deliver verification and password-reset emails:

1. Create a free account at [Resend](https://resend.com) and verify a sending domain (or use Resend's sandbox sender for testing).
2. Copy your API key and set these variables on your backend (Railway/Render):
   - `RESEND_API_KEY` = `re_...`
   - `EMAIL_FROM` = `Quest-o-gram <noreply@yourdomain.com>`
3. Redeploy the backend.

---

## Step 4: Post-Deployment Verification Checklist

- [ ] `https://<backend-url>/api/health` returns `{"status":"ok","database":"connected"}`.
- [ ] Opening the frontend URL shows the single universal Sign In / Create Account screen.
- [ ] Registering a first account logs you in and loads the Dashboard.
- [ ] Creating a Shared Quest generates a `QG-XXXX-XXXX` invitation code and shows the `CREATOR` badge.
- [ ] Registering a second account (in an incognito window) and joining via that invitation code shows the group preview before joining and assigns the `MEMBER` role.
- [ ] Logging daily progress updates only your own row, and refreshing the page preserves all data in PostgreSQL.

---

## Optional Security Hardening: Dedicated Non-Superuser DB Role

Because PostgreSQL superusers bypass Row Level Security (RLS), the backend enforces permissions in Express middleware **and** sets `app.current_user_id` per transaction for RLS. For full database-layer RLS enforcement in production, run this once against your production Postgres as admin (replacing `strong_password_here`), then point `DATABASE_URL` to `questogram_app`:

```sql
CREATE ROLE questogram_app LOGIN PASSWORD 'strong_password_here'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

GRANT USAGE ON SCHEMA public TO questogram_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO questogram_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO questogram_app;
```

---

## Troubleshooting

| Problem | Cause | Fix |
| --- | --- | --- |
| Browser console shows **CORS error** | `CORS_ORIGINS` doesn't exactly match frontend origin | Set `CORS_ORIGINS` to `https://<host>` with **no trailing slash** and **no subpath** (e.g. `https://username.github.io`), then redeploy backend. |
| API calls return **404 HTML** or hit the wrong domain | `VITE_API_URL` is missing or empty during build | Set `VITE_API_URL` in Vercel env vars (or GitHub Actions Variables) to your Railway/Render URL and **trigger a fresh frontend rebuild** (`VITE_*` values are baked in at build time). |
| Backend crashes on boot with `JWT_SECRET` error | `JWT_SECRET` is missing or shorter than 32 chars in production | Generate one with `openssl rand -hex 32` and add it to backend env vars. |
| Backend fails to connect to Postgres (`SSL` error) | `DATABASE_SSL` doesn't match the host's TLS setup | Toggle `DATABASE_SSL` between `true` and `false` and redeploy. |
| Refreshing `/groups/<id>` shows 404 on GitHub Pages | Missing `404.html` fallback or `basename` | Verify the `cp frontend/dist/index.html frontend/dist/404.html` step ran in GitHub Actions and `BrowserRouter` has `basename={import.meta.env.BASE_URL}`. |
| Assets load blank on GitHub Pages | Missing Vite `base` subpath | Ensure `VITE_BASE_PATH=/<repo-name>/` is set during the build and `vite.config.ts` reads it. |
