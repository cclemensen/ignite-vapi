# Deploy on Render (recommended — one URL for everything)

One Render **Web Service** serves:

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
