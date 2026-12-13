# Deploy on Render (recommended — one URL for everything)

The POC on `main` and the Rallio launch are separate Render services. Rallio is the first section. The POC steps follow.

## Rallio launch instance

A second service, from the `rallio` branch, using [`render.rallio.yaml`](render.rallio.yaml). It serves the Rallio support page at `/` and the same Gateway at `/v1`. It does not use the four-specialist Squad.

1. Render → **New** → **Blueprint**. Connect this repo, branch **`rallio`**, blueprint path **`render.rallio.yaml`**. That creates `rallio-support`. Do not change the existing `agentkit` service's branch or blueprint.
2. Create the Vapi assistant (see `apps/gateway/vapi/README.md`, product `rallio`). Put the printed id in `VAPI_ASSISTANT_ID`. Leave `VAPI_SQUAD_ID` unset. If that variable is set, it overrides every product, including Rallio, and the Squad answers instead of the Rallio assistant.
3. Set the other secrets from the table in `render.rallio.yaml`: `VAPI_PRIVATE_KEY`, `VAPI_PUBLIC_KEY`, `VAPI_ORG_ID`, `VAPI_TOOL_SECRET`, `HOST_JWT_SECRET`, `ALLOWED_ORIGINS` (the new service's URL). Add that URL to the Vapi public key's allowed origins.
4. Intercom: create an app (or a second webhook subscription) whose endpoint is `https://<rallio-service>.onrender.com/v1/intercom/webhook`, and put that app's token, client secret, and admin id in this service. Intercom delivers each app's webhooks to one URL. If the webhook still points at the POC gateway, teammate replies for Rallio conversations never reach this service. The Help Center articles are already in `knowledge/rallio-help` and do not need a second sync.
5. In the Vapi dashboard, attach the Rallio MCP tools to this assistant. Re-running `create-assistant.mjs` with `VAPI_ASSISTANT_ID` set keeps tools whose server URL is not this Gateway.
6. Open the service URL. The page is Rallio Support (white canvas, navy bar). Chat, the Chat / Voice control, and the Team tab should be there. There is no developer panel and no brand switcher.

`DEMO_SESSION_ENABLED=true` mints one simulated Rallio customer so the page can be tried before a real Rallio login. Turn it off when a host app issues the session JWT.

---

One Render **Web Service** serves the POC:

- **Demo UI** at `https://<your-service>.onrender.com/`
- **Gateway API** at `/v1/*` on the same host (no cross-origin CORS setup)
- **Session JWT** at `/api/session` (demo auth)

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
