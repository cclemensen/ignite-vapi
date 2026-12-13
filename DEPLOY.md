# Deploy on Render (recommended — one URL for everything)

One Render **Web Service** serves:

- **POC demo UI** at `https://<your-service>.onrender.com/`
- **Rallio Assistant** at `/rallio/`: `embed.js` for Rallio pages, plus a demo page that hosts it (see `apps/rallio-web/README.md`)
- **Gateway API** at `/v1/*` on the same host (no cross-origin CORS setup)
- **Session JWT** at `/api/session` (demo auth)

The POC and the Rallio launch share this one service. Each product has its own Vapi assistant, tool allowlist and feature flags (`apps/gateway/registry/*.json`); the Gateway enforces them.

### Rallio Assistant on the same service

1. Rallio is answered by the existing **Rallio - Customer Support** squad (`23053e4e…`, Router `54617d39…`), set in `registry/rallio.json`. Nothing to create. Rallio never inherits the global `VAPI_ASSISTANT_ID` (the "Support Integration" assistant, which has account-data tools); `VAPI_SQUAD_ID_RALLIO` / `VAPI_ASSISTANT_ID_RALLIO` override the registry if ever needed.
2. Rallio auth: set `HOST_JWT_PUBLIC_KEY` to Rallio's RS256 public key (and `HOST_JWT_ISSUER` / `HOST_JWT_AUDIENCE` if Rallio sets them). Keep `HOST_JWT_SECRET` for the demo pages: the Gateway accepts both, by token algorithm.
3. Add each Rallio app origin (e.g. `https://app.rallio.com`) to `ALLOWED_ORIGINS`.
4. Optional: `PHONE_NUMBER_RALLIO` (E.164) shows "Call Rallio". Unset, the control is hidden.
5. Intercom: the one webhook (`/v1/intercom/webhook`) serves both products, since they share the service.
6. Check: `/healthz` lists `rallio` with `assistant:<id>`; `/rallio/` shows the assistant; `/` is unchanged.

Vercel is optional — only needed if you want the frontend on a separate domain.

## Prerequisites

- GitHub repo pushed
- [Vapi](https://vapi.ai) private + public API keys and org ID
- [Render](https://render.com) account

---

## 1. Deploy

1. Render Dashboard → **New** → **Blueprint** → connect the repo (`render.yaml`).
2. Fill environment secrets:

| Variable | Value |
|----------|--------|
| `VAPI_PRIVATE_KEY` | Vapi dashboard |
| `VAPI_PUBLIC_KEY` | Vapi dashboard — add your Render URL to allowed origins |
| `VAPI_ORG_ID` | Vapi dashboard |
| `VAPI_TOOL_SECRET` | Long random string |
| `HOST_JWT_SECRET` | Long random string (demo session signing) |
| `DEMO_SESSION_ENABLED` | `true` in `render.yaml` for the public demo — turns on `/api/session` (simulated `sim_*` users only). Turn off for any real host integration. |
| `ALLOWED_ORIGINS` | Your Render URL, e.g. `https://agentkit.onrender.com` |
| `RALLIO_API_KEY` / `RALLIO_API_BASE_URL` | Optional |

3. Wait for deploy. Open `https://<your-service>.onrender.com/` — you should see the demo.

4. Confirm API: `curl https://<your-service>.onrender.com/healthz`

Use **Starter** plan or higher so cold starts don't break Vapi tool calls.

---

## 2. Point Vapi at Render

```bash
cd apps/gateway

GATEWAY_PUBLIC_URL=https://agentkit.onrender.com \
VAPI_PRIVATE_KEY=... \
VAPI_TOOL_SECRET=... \
VAPI_ASSISTANT_ID=301fa3ae-66db-4825-92ea-0ded88b050b1 \
node vapi/create-assistant.mjs
```

In Vapi → API Keys → Public key → allow origin: `https://agentkit.onrender.com`

---

## 3. Share with Chuck

Send the single Render URL. Chat, voice, V2 Harvest, Example page, and escalation all work from that link.

---

## Local development (unchanged)

```bash
pnpm dev:gateway   # :8787
pnpm dev:demo      # :5173  (VITE_GATEWAY_URL=http://localhost:8787)
```

---

## Optional: Vercel frontend only

If you prefer the UI on Vercel and API on Render:

1. Deploy Gateway on Render **without** needing to visit `/` (API only).
2. Vercel project root: `examples/onboarding-demo`
3. Set `VITE_GATEWAY_URL=https://agentkit.onrender.com`. The demo mints sessions from the Gateway's `/api/session`, so Vercel needs no secrets.
4. Set Render `ALLOWED_ORIGINS` to include the Vercel URL.

See `examples/onboarding-demo/vercel.json` for build settings.

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Blank page at `/` | Check deploy logs — demo build runs inside Docker; `DEMO_STATIC_DIR` must point at `dist` |
| CORS errors | `ALLOWED_ORIGINS` must match the browser origin exactly |
| Voice fails | `VAPI_PUBLIC_KEY` set + Render URL in Vapi public key allowed origins |
| Tool timeouts | Cold start — upgrade plan or retry |
