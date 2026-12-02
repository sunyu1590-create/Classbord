# ClassNote 2.3.0

ClassNote is a daily knowledge manager for teachers and classroom displays. This repository contains the management workspace, classroom display, API, and SQLite-based Tencent CVM runtime. The current CVM deployment target is `111.231.136.38`; the management and display routes are `/admin` and `/display.html`.

The source tree also retains legacy CloudBase build and migration tooling for compatibility. It is not the current CVM deployment path. Do not use the legacy CloudBase commands to publish this release to the CVM.

## Current runtime

- Node.js 22 in Docker; the app listens on port 3000 inside the Compose network.
- SQLite and uploaded media/backups persist in the `classnote-data` Docker volume mounted at `/data`.
- Caddy proxies the app and handles the public HTTP/HTTPS entry points on ports 80 and 443.
- Ordinary browser API requests are same-origin. Set `CLASSNOTE_PUBLIC_BASE_URL` to the externally verified address used for generated links and pairing.
- The application uses existing session authentication, CSRF protection, class isolation, and terminal command/heartbeat behavior. Keep `.env` and administrator credentials out of source control.

The intended production addresses are:

- Management: `https://111.231.136.38/admin`
- Classroom display: `https://111.231.136.38/display.html`

These are configured targets, not proof that the current source revision is deployed or that the endpoint's TLS certificate is valid. A bare IP address may require a separately configured certificate or a domain name.

## Local development and checks

Requirements: Node.js 20.19+ and npm.

```sh
npm ci
npm run dev
```

The development server starts locally and builds the Worker bundle before serving it. Before preparing a release, run:

```sh
npm run check
npm test
```

## Tencent CVM deployment

Use the current CVM runbook in [CVM_DEPLOYMENT.md](CVM_DEPLOYMENT.md). The release is built with `npm run build` and the CVM image is defined by `Dockerfile.cvm`; Compose configuration is in `docker-compose.cvm.yml`. The production host must have a valid, trusted TLS setup before advertising HTTPS/WSS to managed devices.

Do not run `docker compose down -v` during routine deployments; it removes the persistent data volume. Before a schema or data migration, make and verify a database backup and follow the runbook's migration steps.

## Release 2.3.0

This release updates the management quick-create entry, whiteboard tool switching and local brush preferences, page controls, first-stroke handling, and shared Solid Glass/motion tokens. The detailed release notes are available in the in-app changelog. This source release has not been confirmed as deployed on the production CVM from the current development environment.

## Data and legacy tooling

The CVM runtime uses SQLite and persistent local storage. Migration utilities and CloudBase adapter files remain in the repository to support prior environments and data-import workflows; their presence does not mean the current CVM runtime uses CloudBase. Preserve existing databases and media volumes when changing hosts.

For backups, media recovery, environment variables, health checks, and first-deployment procedures, see [CVM_DEPLOYMENT.md](CVM_DEPLOYMENT.md).
