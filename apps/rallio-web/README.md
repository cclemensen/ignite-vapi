# Rallio Assistant (launch)

The Rallio-specific launch of the AgentKit assistant: a bottom-right assistant, like an Intercom launcher, that Rallio loads on every page.

- **Design source of truth:** [`reference/approved-prototype-v13.html`](reference/approved-prototype-v13.html). The widget uses its markup, class names, icons and CSS verbatim, inside a shadow root, so Rallio's styles can't change it and it can't change Rallio's.
- **Behavior:** the shared SDK core (`@ignite/agent-sdk` `createAgent`) and the Gateway. None of the prototype's simulated replies are used.
- **Hosting:** the existing Render service builds this folder and serves it at `/rallio/`, next to the POC at `/`. There's no second environment.

## Embedding it in Rallio

```html
<script src="https://<service>.onrender.com/rallio/embed.js" defer></script>
<script>
  window.addEventListener('DOMContentLoaded', () => {
    window.RallioAssistant.init({
      // Rallio auth: a short-lived RS256 JWT for the signed-in user.
      getSessionToken: () => rallioAuth.getAssistantToken(),
      page: { route: location.pathname, title: 'Calendar' },
    });
  });
  // On every in-app navigation:
  // window.RallioAssistant.setPage({ route: location.pathname, title: 'Reviews' });
</script>
```

| Call | What it does |
|---|---|
| `init({ getSessionToken, page?, startOpen?, gatewayUrl? })` | Mounts the launcher and panel. `gatewayUrl` defaults to the origin `embed.js` came from. |
| `setPage({ route, title?, content?, state? })` | Tells the assistant where the user is. The suggested questions follow `title`/`route`. |
| `open()` / `close()` / `destroy()` | Control the panel. |

### The session token (Rallio auth)

The Gateway takes identity **only** from this token, never from the page or the model. Rallio signs it with its private key, and the Gateway verifies it with `HOST_JWT_PUBLIC_KEY`.

| Claim | Required | Use |
|---|---|---|
| `sub` | yes | Rallio user id. Also the Intercom `external_id` for support history and handoff. |
| `email`, `name` | recommended | Intercom contact on handoff. |
| `account_id` | optional | Rallio account. |
| `role` | optional | Shown to the assistant as the user's role. |
| `exp` | yes | Keep it short (e.g. 15 min). `getSessionToken` is called when a token is needed. |

Add Rallio's app origins to the service's `ALLOWED_ORIGINS`.

## Launch scope

Enforced by `apps/gateway/registry/rallio.json`. A feature that's off is refused by the Gateway (tool endpoints, voice, handoff and history routes), not only hidden in the UI.

| Capability | Launch | How |
|---|---|---|
| Text conversation | ✓ | `/v1/chat` → the Rallio - Customer Support Vapi squad |
| Voice ("Talk to Rallio") | ✓ | Vapi web call; typed messages during a call join the call |
| Rallio Help Center answers, with source links | ✓ | `search_knowledge`, limited to `knowledge/rallio-help`; `sources` frames |
| Conversation history (list, search, detail, continue) | ✓ | Intercom only, `/v1/support/history` |
| Recognizing an earlier issue | ✓ | `/v1/support/related`, checked once per conversation before the first question |
| Contact Support (consent, then the same thread) | ✓ | `/v1/handoff` → Intercom; replies relayed back |
| Call Rallio | when configured | Shown only if `PHONE_NUMBER_RALLIO` is set |
| Account data, program/budget changes, website management | ✗ deferred | MCP, not yet reviewed. `accountData: false`; the tools aren't on the assistant and are refused by the Gateway |

## Deviations from the approved HTML

Each one comes from a launch-scope decision. All are listed here for approval.

1. **No 👍 / 👎 / copy row under answers.** Removed, as decided: there's no feedback mechanism yet.
2. **"Call Rallio" uses the same color as "Contact Support"** (`#375875`; the prototype had `#64758a`). The font size and weight already matched. This is the approved adjustment.
3. **Welcome line:** "Get answers about Rallio or connect with our support team." The prototype's line promised performance insights and service changes, which aren't in the launch.
4. **Suggested questions:** Help Center topics per page, in place of the prototype's "How's my business performing?" / "What services do I have?" (MCP). The layout is unchanged.
5. **Phone dialog:** the intro reads "Get answers about Rallio or reach our support team by phone.", and the "Example number" placeholder line is gone (16 px shorter). The dialog appears only with a real number.
6. **No prototype guide button** (it was a testing aid), **and no "Phone call" items in history** (there's no phone channel at launch).
7. **Related-conversation wording** names the conversation's subject ("…from Dec 3 about paid media analytics access…") instead of the prototype's hand-written sentence.
8. **While an answer streams**, the "Rallio Assistant" label appears first and the text fills in. The prototype had no waiting state.

Everything else, including dimensions, spacing, type, colors, shadows, icons, hover, focus, expanded and mobile layouts, the voice bar, history, consent and connected states, was measured against the reference at the same viewport and matches to within 0.5 px, with identical computed styles.

## Build and run

```bash
pnpm build                     # builds everything, including apps/rallio-web/dist
pnpm --filter @ignite/rallio-web build
```

Locally, the Gateway serves `dist/` at `/rallio/` when `RALLIO_STATIC_DIR=../rallio-web/dist` is set. With `VAPI_MOCK=true`, `DEMO_MOCK_SUPPORT_ENABLED=true` and no Intercom token, the demo page works offline: mock Help Center answers, sample history, and the demo team inbox for handoffs.
