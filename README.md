# Classbord · ClassNote 2.0 · CloudBase

ClassNote is a daily knowledge manager for teachers and classroom displays. The mobile-first interface and API are prepared for Tencent CloudBase Run. Published entries, drafts, versions, sessions, scheduling, queue state, and logs live in CloudBase PostgreSQL. Media and private JSON backups are configured for a private CloudBase Storage bucket.

## Production URLs

- Classroom display: `https://<CloudBase Run service URL>/display.html` (also `/`) — pending CloudRun activation
- Management workspace: `https://<CloudBase Run service URL>/admin.html` — pending CloudRun activation
- The former GPT Site is `https://classnote-2-daily-knowledge.brownacorn65.chatgpt.site`. After cutover it is restricted to its owner and is no longer the public production site.

The CloudBase target is environment `widespread-whippet-d9cyr87cbb986` in `ap-shanghai`, service `classnote`, with private bucket `classnote-private`. PostgreSQL schema and bucket are ready. CloudBase returned `ResourceNotFound: 云托管资源未开通` on the initial deploy attempt, so the service URL is not available yet. Enable CloudRun for the environment in the CloudBase console, then rerun the deploy command. The environment also reports pay-as-you-go over-limit billing disabled; review the billing prompt before turning on any additional billing option.

## Run and deploy

Requires Node.js 20.19+ and the CloudBase CLI. The source is built as a native HTML/CSS/JavaScript bundle; CloudRun serves that bundle and the API on port 3000 (or the injected `PORT`).

```sh
npm install
npm run check
npm run cloudbase:build
npm run cloudbase:deploy
npm run cloudbase:status
```

Before the first deploy, run `tcb login` and select the domestic environment in `cloudbaserc.json`. CloudRun must be enabled for this environment before deployment. `cloudbase:deploy` builds the current UI/API and deploys `cloudbase/runtime` to CloudRun. It reads a private JSON file outside the source tree at `/workspace/data/classnote-cloudbase-runtime-secrets.json`; that file contains only the server-side CloudBase Storage API key and a random session-signing secret. Set `CLOUDBASE_RUNTIME_SECRETS` to another private file path when needed. Never commit that file or put its values in browser code. Tencent Cloud credentials used for PostgreSQL are injected by CloudRun at runtime.

For a GitHub-connected CloudRun environment, select the repository root as the build context; the root `Dockerfile` builds the app bundle and starts the CloudRun adapter. Configure `CLOUDBASE_ENV_ID`, `CLOUDBASE_REGION`, `CLOUDBASE_STORAGE_BUCKET`, `CLOUDBASE_STORAGE_API_KEY`, and `SESSION_SECRET` as CloudRun environment settings. Keep the API key and session secret in the console's secret settings, never in GitHub. Enable the repository deployment trigger in CloudRun if each pushed commit should roll out automatically; otherwise deploy the selected commit from the console. Later code changes should be committed to the connected repository and deployed through that CloudRun source connection.

After the initial deployment, future source changes go to Tencent Cloud by running `npm run cloudbase:deploy`. The CloudRun environment ID and region are in `cloudbaserc.json`. The deployment script keeps the service at one maximum replica and scales to zero when idle; the service is publicly reachable so the display and workspace can open without a separate login.

## Data migration

The source of truth before cutover was the live GPT Site D1 database (`DB`). A final bounded read of all eight application tables found zero rows in `knowledge_entries`, `knowledge_versions`, `knowledge_drafts`, `admin_sessions`, `system_logs`, `migration_history`, `display_queue`, and `scheduled_entries`. There were no content records or sessions to copy. CloudBase PostgreSQL now has the compatible schema and a migration-history record for the source snapshot hash.

The byte-for-byte D1 export and a migration report are kept outside this repository under `/workspace/data/migrations/` and `/workspace/data/reports/`. The migration report records the source project, table counts, target environment, and snapshot hash. No local SQLite database file was present in the workspace at cutover.

## Storage and backups

- The runtime is configured to store media uploads in the private CloudBase Storage bucket and serve them through `/api/media/`; supported formats remain PNG, JPEG, GIF, WebP (up to 10 MB) and MP4/WebM (up to 50 MB).
- Manual JSON snapshots will be stored privately in the same bucket. Restoring a snapshot first creates a `pre-restore` backup. The newest 20 snapshots are retained by default (`BACKUP_RETENTION`).
- CloudRun checks due scheduled publishing every minute while running and checks again at startup/first request. Scheduled backups are set for daily at 02:00 UTC, weekly on Monday at 02:00 UTC, and monthly on day 1 at 02:00 UTC. With scale-to-zero, a missed task catches up at the first request after its due time.
- The database migration is in `cloudbase/migrations/20261126220000_classnote_schema.sql`. PostgreSQL inserts use parameter escaping in the D1 compatibility adapter; database transactions are sent as one transaction to CloudBase PostgreSQL.
- The private bucket row is provisioned. A CLI upload smoke attempt from this task environment failed with `STORAGE_COS_ERROR` / COS TLS handshake timeout and created no object; upload/download must be verified again from the deployed CloudRun runtime after CloudRun is enabled.

## Security boundary

There is no per-user ClassNote login or password. Anyone who can reach the public management URL can manage content. Write requests still require a server-issued HttpOnly session and matching CSRF token, but that is request forgery protection, not user authorization. Keep the service on a trusted network or behind a controlled reverse proxy if the editor should be limited to teachers. CloudBase Storage is private, and its server API key and session secret are not shipped to the browser.

The former GPT Site source is retained for reference but its public access is restricted. It is not the deployment target for future changes.
