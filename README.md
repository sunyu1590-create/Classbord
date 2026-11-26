# ClassNote 2.0 · Site

ClassNote is a daily knowledge manager for teachers and classroom displays. This Site build keeps the same static HTML/CSS/JavaScript interface and moves the API to a Cloudflare Worker with D1 and R2 storage.

## Open the site

- `/` and `/display.html` open the classroom display.
- `/admin.html` opens the management workspace.
- The current Site is public. There is no additional ClassNote login screen; anyone who can access the Site can manage its content. Restrict platform access if editing should be limited to a trusted group.

## Hosting

The tracked `.openai/hosting.json` declares the Site project ID and D1 (`DB`) and R2 (`BUCKET`) bindings. The deployment artifact is a Worker ES module at `dist/server/index.js`, with the local frontend assets embedded at build time. The D1 schema and Drizzle journal live in `drizzle/`; the build copies them to `dist/.openai/drizzle/`, where the Sites deployment workflow reads and applies them.

Set the `SESSION_SECRET` runtime variable in Sites to a stable random value of at least 32 bytes and mark it secret. The management API creates HttpOnly, Secure, SameSite Strict session cookies and checks a session-bound CSRF token on each write. The secret is never stored in this source tree. The Site also uses a Content Security Policy and does not render user supplied raw HTML.

## Build and package

Requires Node.js 20 or newer. No npm runtime dependencies are needed.

```sh
npm install
npm run check
npm test
npm run package
npm run dev
```

`npm run build` embeds the files in `public/`, bundles official Lucide SVGs from the `lucide-static` build dependency, and emits `dist/server/index.js`, `dist/.openai/hosting.json`, and the D1 migration bundle. The Worker API adds optional bounded `limit`/`offset` parameters to existing admin entry and draft list routes; requests without pagination keep their previous response shape. `npm run package` creates `classnote-site.tar.gz` with the manifest, Worker output, and Drizzle migration source. `npm run dev` rebuilds first and serves the Worker with temporary local SQLite/R2 adapters for UI/API checks; it does not use hosted data. The source workflow pushes the tracked source; publishing uses the exact pushed commit and this artifact.

## Data, backups, and limits

- Published content, drafts, scheduled entries, versions, sessions, the display queue, and operation logs are stored in D1. Editor image and video uploads are stored privately in R2 and served through `/api/media/` URLs. Supported formats are PNG, JPEG, GIF, WebP (up to 10 MB) and MP4, WebM (up to 50 MB). Uploaded media remains in R2 if its Markdown reference is removed.
- Scheduled entries are published on the first classroom `/api/knowledge` or `/api/queue` request after their due time. The display polls every five seconds while open. The Worker cron handler also publishes due entries if the host attaches a Cron Trigger; without traffic or an attached trigger, publication can be late. A same-date conflict remains visible under 待发布.
- Manual JSON snapshots are stored in private R2. The workspace can list, download, and restore them. Restore creates a `pre-restore` snapshot first. By default, the newest 20 backups are retained; Sites can set `BACKUP_RETENTION` to change that count.
- The Worker includes a scheduled backup handler for daily, weekly, and monthly Cloudflare Cron Trigger events. The Sites hosting manifest does not declare Cron Triggers, so scheduled backups are not active unless the host attaches those trigger expressions. Use the manual backup action until then.
- The integrity screen checks D1 date, duplicate publication, and version-reference consistency. It does not expose D1's internal file-level SQLite `PRAGMA integrity_check`.
- This Site deployment does not import a local `knowledge.json` or the local SQLite database automatically. Use the management workspace's JSON import after publishing if you need to bring in entries.
- D1/R2 are hosted resources managed by Sites. Local `npm run build` does not connect to or modify production data.

## Security boundary

There is no per-user ClassNote account or password. Platform Site access is the access boundary. The current public Site allows every visitor to create, edit, delete, import, and restore knowledge records.
