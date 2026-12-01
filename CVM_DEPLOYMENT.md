# ClassNote CVM deployment

This deployment runs the current Worker bundle on a Tencent CVM with persistent SQLite and private local file storage. It does not call CloudBase. The app container listens only on the internal Docker network; Caddy terminates HTTPS on ports 80/443.

## Files and secrets

- Keep `.env` outside source control. It must contain `SESSION_SECRET`, `ADMIN_PASSWORD_HASH`, `CLASSNOTE_SITE_HOST`, and `CLASSNOTE_PUBLIC_BASE_URL`.
- Put the database snapshot at the project root as `classnote-db-predeploy-20261128.json.gz` before the first migration.
- Persistent database, uploaded media, and generated backups are stored in the Docker volume `classnote-data`.
- The database snapshot includes the database rows, but not the original private media object bytes. Those files must be restored separately if they are available.

## First deployment

On Ubuntu 24.04, install Docker Engine and the Compose plugin, then copy the source archive, `.env`, and the database snapshot into `/opt/classnote`. Keep `.env` mode `0600`.

From `/opt/classnote`, run:

```sh
docker compose -f docker-compose.cvm.yml --profile migration run --rm migrate
docker compose -f docker-compose.cvm.yml up -d --build
docker compose -f docker-compose.cvm.yml ps
curl --fail http://127.0.0.1/healthz
```

The import is idempotent by snapshot hash. Before running the import against a non-empty volume, take a separate database copy and inspect it; rerunning the same snapshot is a no-op, and a successful import preserves foreign-key integrity.

`CLASSNOTE_PUBLIC_BASE_URL` is the externally verified browser address (for example `https://classnote.example.com`). It is used for generated pairing and help links; ordinary browser API calls remain same-origin. Do not set it to an address with an invalid TLS certificate. A bare IP normally cannot obtain a public HTTPS certificate: use a real domain before advertising HTTPS/WSS, or intentionally serve HTTP only on a trusted private network.

## Migration behavior

- The snapshot importer restores matching tables into the existing SQLite schema and checks foreign keys.
- Pending display commands are marked expired so stale remote operations cannot unexpectedly run after the move.
- Old backup metadata remains visible as failed because the database export does not include the private backup objects.
- Media database metadata is preserved. Missing media bytes are reported by the app's integrity check rather than replaced with placeholder files.
- Admin sessions are ephemeral and are not restored. The existing administrator password hash remains valid when the matching `SESSION_SECRET` is used.

## Operations

```sh
docker compose -f docker-compose.cvm.yml logs --tail=100 app caddy
docker compose -f docker-compose.cvm.yml restart app
docker compose -f docker-compose.cvm.yml down
```

Do not use `docker compose down -v` unless intentionally deleting the database and file storage volume.
