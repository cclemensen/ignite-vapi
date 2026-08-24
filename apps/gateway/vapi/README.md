# Make it real — going from mock to a live Vapi agent

The crawl runs in `VAPI_MOCK=true`, which echoes context instead of thinking. These steps switch it to a real agent. The permanent Vapi assistant holds the system prompt (`../prompts/onboarding.md`) and the two tools; the Gateway just feeds it `variableValues` each turn.

## 1. Expose the Gateway (only needed for tools)

Basic Q&A works with the Gateway running locally, because context rides in on the outbound `/chat` call. But `get_context` and `escalate_to_human` make Vapi call **back** to the Gateway, so those need a public URL:

```bash
# either deploy the Gateway, or tunnel it for testing:
ngrok http 8787      # → https://abc123.ngrok.app
```

## 2. Create the assistant

```bash
cd apps/gateway
VAPI_PRIVATE_KEY=sk_...              \
GATEWAY_PUBLIC_URL=https://abc123.ngrok.app \
VAPI_TOOL_SECRET=choose-a-secret     \
node vapi/create-assistant.mjs
```

It reads `prompts/onboarding.md`, wires both tools to your Gateway URL, and prints the new assistant id. (Set `VAPI_ASSISTANT_ID=…` to update instead of create. Swap the model with `VAPI_MODEL_PROVIDER`/`VAPI_MODEL`.)

## 3. Point the Gateway at it

- `registry/onboarding.json` → `"assistantId": "<printed id>"`
- `.env`:
  ```
  VAPI_PRIVATE_KEY=sk_...
  VAPI_ORG_ID=org_...
  VAPI_TOOL_SECRET=choose-a-secret     # same value used in step 2
  VAPI_MOCK=false
  ```

## 4. Restart the Gateway

The demo at `:5173` now talks to a real agent — page-aware answers, real `get_context`, and escalation via the mock team inbox on `escalate_to_human`.

> Keep `prompts/onboarding.md` as the source of truth. After editing it, re-run the script with `VAPI_ASSISTANT_ID=…` to push the change to Vapi.
