# Deployment Guide

This covers deployment for both versions. **v2 is complete**: the Next.js frontend signs users in
with Supabase Auth, the FastAPI backend verifies their JWTs, and everything in Part 1 can be set up
today. `SUPABASE_URL` is mandatory for the backend. Live collaboration (y-sweet), attachments
(Storage) and publishing to GitHub are optional and switch on when their settings are present.

## Production today

| Component | Where | Notes |
|---|---|---|
| Frontend | Vercel project `folium`, https://folium-steel.vercel.app | Root directory `frontend/`, deploys from `main` |
| Backend | Render web service `folium-api`, https://folium-api-zp7d.onrender.com | Free plan, Singapore, Python 3.12 (`.python-version`); build runs `alembic upgrade head` |
| Database + Auth | Supabase project `cvbenbpltsbewfagyqou` (ap-south-1) | **This is production.** Confirm email is on; Site URL is the Vercel URL |

The Free plan's second project slot was not available, so the one Supabase project that used to
be for development became production. That changes how you develop locally:

> **Never point local development or the e2e tests at the production project.** The tests sign up
> dozens of throwaway accounts per run and need email confirmation off. Until a development
> project exists, run the backend against a local PostgreSQL and sign in through a local stand-in
> for Supabase Auth, or create a second Supabase project for development. The choice is tracked in
> #95. If your `backend/.env` or `frontend/.env.local` still holds the
> `cvbenbpltsbewfagyqou` URL, it now points at production.

The free Render instance sleeps when idle, so the first request after a quiet spell takes about a
minute. Upgrade before the private beta (#94); AI responses stream and need a warm instance.

---

# Part 1 — v2 deployment

## Topology

| Component | Platform | Notes |
|---|---|---|
| Frontend (Next.js) | Vercel | Root directory set to `frontend/` |
| Backend (FastAPI) | Render or Fly.io | Root directory set to `backend/` |
| Database + Auth | Supabase | PostgreSQL, Auth, and Storage in one project |
| Real-time collab | y-sweet (self-hosted or Jamsocket) | Optional; chosen in Phase 4 |

Both applications live in one repository and deploy independently. Vercel and Render both support
targeting a subdirectory, which is what makes this work.

> **Verify free-tier limits before committing.** Free tiers and inactivity-pause policies change
> frequently, so no specific quotas are recorded here. Check each provider's current pricing page.

## Order of setup

Set up Supabase first — both other services need its credentials.

### 1. Supabase

1. Create a **new** project at https://supabase.com for production — not the one local
   development and the tests use. (The live deployment could not do this; see *Production today*
   above.) The tests create dozens of throwaway accounts per run, and the
   development project has email confirmation turned off so they can sign up; neither belongs next
   to real users. The Free plan allows two active projects (paused ones do not count), so
   development and production both fit. Use the same region as the backend host.
2. From **Project Settings → API**, record:
   - Project URL
   - `anon` public key — safe for the browser
   - `service_role` key — **only if you want attachments.** It bypasses row-level security, so treat
     it as a database password: backend only, never `NEXT_PUBLIC_*`, never committed. Skip it and
     attachments are simply off; everything else works unchanged.
3. From **Project Settings → Database**, record the connection string for Alembic and SQLAlchemy.
4. Under **Authentication → Providers**, enable email/password and any OAuth providers you want.
   Leave **Confirm email** on: only the development project turns it off, for the e2e tests.
5. Under **Authentication → URL Configuration**, add the production frontend URL as a redirect URL.
   Local URLs belong in the development project.
6. For attachments, create the storage bucket once — a script rather than a migration, because CI
   runs a plain PostgreSQL with no `storage` schema:

   ```bash
   cd backend && python scripts/create_storage_bucket.py
   ```

### 2. Backend (Render)

1. **New → Web Service**, connect the repository.
2. Set **Root Directory** to `backend`.
3. Configure:
   - **Runtime:** Python. The version comes from `.python-version` at the repository root
     (`3.12`, what CI tests on). Without it Render picks its own default, which for new services
     is a newer Python than Folium is tested on.
   - **Build command:** `pip install -e . && alembic upgrade head`
   - **Start command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`

   The migration is part of the build because Render's free instance type has neither a shell nor
   a pre-deploy command, so there is nowhere else to run it. Migrations are idempotent: a deploy
   with nothing new to apply does nothing. On a paid instance, move `alembic upgrade head` to
   **Pre-Deploy Command** instead, so a failed migration cancels the deploy rather than the build.
4. Environment variables:

   ```
   DATABASE_URL=<Supabase connection string>
   SUPABASE_URL=<project URL>
   FRONTEND_ORIGIN=<your Vercel URL>
   ENVIRONMENT=production
   ```

   For `DATABASE_URL`, take the **Session pooler** string (Project Settings → Database → Connect,
   port `5432`), not the Transaction pooler (`6543`): transaction mode breaks the prepared
   statements asyncpg uses. Paste it as Supabase gives it — the `postgresql://` prefix is turned
   into `postgresql+asyncpg://` by the backend — and percent-encode any `@ : / #` in the password.
   `FRONTEND_ORIGIN` is the Vercel URL exactly as the browser shows it, e.g.
   `https://folium.vercel.app`; comma-separate several.

   Optional, and each blank means the feature is off rather than broken:

   ```
   Y_SWEET_CONNECTION_STRING=<y-sweet connection string>   # live collaboration (see below)
   SUPABASE_SERVICE_ROLE_KEY=<service_role key>            # attachments
   GITHUB_TOKEN=<fine-grained token>                       # publish to GitHub
   GITHUB_REPO=<owner/name>
   GITHUB_BRANCH=main                                      # optional, default main
   GITHUB_BASE_PATH=<folder>                               # optional
   ANTHROPIC_API_KEY=<key>                                 # AI features (see #93: set a spend limit first)
   AI_ENABLED=true                                         # optional kill switch, default true
   AI_DAILY_LIMIT=20                                       # optional, requests per user per day
   ```

   **On the GitHub token.** Publishing commits Markdown to a private repository through the GitHub
   Contents API. Create the token at GitHub -> Settings -> Developer settings -> Personal access
   tokens -> *Fine-grained tokens*: set **Repository access** to *Only select repositories* and pick
   the one docs repository, and under **Repository permissions** grant **Contents: Read and write**
   and nothing else. Prefer a dedicated bot or team account over one person's, and set an expiry
   you will remember: when it lapses, publishing answers "Folium's GitHub token was rejected" and
   nothing else breaks. Backend only -- it is never sent to the browser, returned by an API or
   logged, and must never be a `NEXT_PUBLIC_*` variable. A malformed `GITHUB_REPO` stops the
   service starting, rather than failing at the first publish.

   **On the service-role key.** It bypasses row-level security and is the most dangerous value in
   the deployment, so it is worth being explicit about why it is here. Attachments are stored in a
   private bucket, and the backend is the only thing that touches it: it checks permission with the
   same rules as every other route, then uploads, or mints a short-lived signed URL for a download.
   The alternative — letting the browser reach Storage directly under RLS policies — needs no key,
   but it restates Folium's ownership-and-shares model in SQL, and two implementations of one
   permission model drift.

   Set it on the backend only. It must never appear as a `NEXT_PUBLIC_*` variable, which ships to
   the browser by definition.

   **On live collaboration.** y-sweet is open source and can run anywhere that keeps a process up
   and gives it a disk or an S3 bucket (`npx y-sweet serve`, as `npm run collab` does locally). The
   hosted option this guide first had in mind, Jamsocket, has since joined Modal Labs — check that
   its y-sweet service is still offered before relying on it. Without the variable, the editor
   saves for one person at a time and nothing else changes.

5. Migrations run in the build command above. To run them by hand instead (from your machine,
   against the production database): `cd backend && DATABASE_URL=<session pooler string> alembic
   upgrade head`.

**Free-tier caveat:** free instances sleep after inactivity, so the first request after idle can take
30–60 seconds. This is tolerable for REST traffic and is exactly why real-time collaboration is
handled by a separate always-on managed service rather than by this process.

### 3. Frontend (Vercel)

1. **Add New → Project**, import the repository.
2. Set **Root Directory** to `frontend`.
3. Framework preset: Next.js (auto-detected).
4. Environment variables:

   ```
   NEXT_PUBLIC_SUPABASE_URL=<project URL>
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   NEXT_PUBLIC_API_URL=<your Render backend URL>
   NEXT_PUBLIC_ENABLE_OAUTH=false   # "true" only once OAuth providers are set up in Supabase
   ```

   `NEXT_PUBLIC_*` values are baked into the build, so changing one needs a redeploy, not just a
   restart.

   Only `NEXT_PUBLIC_`-prefixed variables reach the browser. The `service_role` key must **never**
   appear here.

5. Deploy, then add the resulting URL to `FRONTEND_ORIGIN` on the backend and to Supabase's redirect
   URL list.

### 4. CORS

Already handled: `app/main.py` allows exactly the origins in `FRONTEND_ORIGIN`, with credentials,
and no wildcard. A trailing slash is ignored. If the browser console shows a CORS error after
deploying, the Vercel URL in `FRONTEND_ORIGIN` does not match the one in the address bar — preview
deployments get their own URLs, so add any you use.

## Verifying a v2 deployment

1. Open the frontend URL — the marketing page should load.
2. Sign up with a real email; confirm the verification email arrives.
3. Log in, create a document, type, and refresh — content persists.
4. Share it with a second account; confirm that account sees it under documents shared with them.
5. Sign in as a third account and request the document id directly — expect **404**, not 403.
6. With y-sweet configured, open the same document in two browsers and confirm live cursors.
7. With GitHub configured, publish a document as its owner and confirm the commit appears in the
   repository; as a viewer, confirm there is no Publish button. `GET /api/v1/features` (signed in)
   reports which optional features the deployment has on.

Step 5 is the important one: it is the test that protects real users' private documents.

---

# Part 2 — v1 deployment (current code)

## Why not Vercel

v1 persists documents to a local SQLite file (`frontend/data/app.sqlite`) via `node:sqlite`. That requires a
**long-running process with a writable, persistent local disk**. Vercel's default model runs Next.js
API routes as ephemeral serverless functions with no shared filesystem across invocations, so a local
SQLite file would not reliably survive between requests.

This constraint is specific to v1's storage choice and **disappears in v2**, where Postgres is a
network service.

## Option A: Railway

1. Push the project to a GitHub repository.
2. https://railway.app → **New Project** → **Deploy from GitHub repo** → select the repo.
3. Set the service's **Root Directory** to `frontend`, so Railway builds and runs the Next.js app
   instead of the repo root (Part 1 does the same for the v2 services).
4. Railway auto-detects Node. No environment variables are required.
5. Under **Settings**, confirm:
   - **Build command:** `npm install && npm run build`
   - **Start command:** `npm run start`
   - **Node version:** 22.x — Railway reads `engines.node` from `package.json`, already set to
     `>=22.5.0`. Set it explicitly under Settings → Environment if it isn't picked up.
6. Deploy. Railway provisions a persistent disk by default, surviving restarts within the same
   deployment. A fresh deploy resets `frontend/data/`, which is expected for a demo — the app
   auto-seeds.
7. Open the generated `*.up.railway.app` URL.

## Option B: Render

1. Push the project to a GitHub repository.
2. https://render.com → **New** → **Web Service** → connect the repo.
3. Set **Root Directory** to `frontend`, so build and start commands run inside the Next.js app
   (Part 1 does the same for the v2 services).
4. Configure:
   - **Runtime:** Node
   - **Build command:** `npm install && npm run build`
   - **Start command:** `npm run start`
   - **Node version:** set `NODE_VERSION=22.5.0` or newer, or rely on `engines` in `package.json`.
5. On the free tier the local disk persists only for the lifetime of the running instance — a redeploy
   or a spin-down resets `frontend/data/app.sqlite`, and the app re-seeds on next boot. For persistence
   across redeploys, attach a **Render Disk** (paid) mounted at `/opt/render/project/src/frontend/data`.
6. Deploy and open the generated `*.onrender.com` URL.

## Verifying a v1 deployment

1. Open the URL — the login screen with three seeded accounts should appear.
2. Log in as Alice; confirm the "Welcome to Folium" document is visible.
3. Create a document, type, refresh — content should persist.
4. Share with `bob@example.com`, log in as Bob, confirm it appears under "Shared with Me".
5. Upload a `.md` file and confirm the conversion applied formatting.

If a step fails, check the platform's build and runtime logs first. The most common issue is a Node
version older than 22.5, which `node:sqlite` requires.

## Local Docker alternative

Any host that can run a persistent Node 22+ container works. Build from the repo root, copying from
`frontend/` so the image only contains the Next.js app:

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ .
RUN npm run build
EXPOSE 3000
CMD ["npm", "run", "start"]
```

Mount a volume at `/app/data` to persist the SQLite file across container restarts.
