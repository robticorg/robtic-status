# RobTic Status

Public status page for Robtic, a Cloudflare Worker at https://status.robtic.org (runs outside Robtic's servers).

- Every 5 minutes (cron): checks each service from outside (`src/core.js` SERVICES) plus the server's own summary
  (`HEALTH_URL`, robtic-admin `/api/status/health`) for what has no public address, stores results in D1
  (`robtic-status`, schema.sql), and posts to Discord when a service changes state.
- `GET /` the page · `GET /api/status` JSON.
- Secrets (Worker settings): `HEALTH_URL`, `STATUS_TOKEN`, `ACCESS_CLIENT_ID`, `ACCESS_CLIENT_SECRET`, `DISCORD_WEBHOOK` (optional).
  Without `HEALTH_URL`, only the outside checks run (server-only services are hidden, never shown as down).

```
bun test
bun build src/index.js --target=browser --format=esm --outfile dist/worker.js   # what is uploaded
```
