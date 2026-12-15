# Rallio Assistant (launch)

The Rallio-specific launch of the AgentKit assistant: a bottom-right assistant, like an Intercom launcher, that Rallio loads on every page.

- **Design source of truth:** [`reference/approved-prototype-v13.html`](reference/approved-prototype-v13.html). The widget uses its markup, class names, icons and CSS verbatim, inside a shadow root, so Rallio's styles can't change it and it can't change Rallio's. A look-and-feel refresh (`src/refresh.css`) and visual answers (`src/cards.css`) are layered on top and need Chuck's sign-off; see [Look-and-feel refresh](#look-and-feel-refresh-needs-chucks-sign-off) and [Visual answers](#visual-answers-needs-chucks-sign-off).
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
      // Optional: lets answers offer "Go to Calendar" and similar buttons.
      navigate: (destination) => rallioRouter.open(destination.id),
    });
  });
  // On every in-app navigation:
  // window.RallioAssistant.setPage({ route: location.pathname, title: 'Reviews' });
</script>
```

| Call | What it does |
|---|---|
| `init({ getSessionToken, page?, startOpen?, gatewayUrl?, navigate?, sampleData? })` | Mounts the launcher and panel. `gatewayUrl` defaults to the origin `embed.js` came from. `navigate` and `sampleData` are described under [Visual answers](#visual-answers-needs-chucks-sign-off). |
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

### Content Security Policy

If Rallio's pages set a CSP, answers need these image hosts for Help Center screenshots:

```
img-src https://rallio-1db1e446138a.intercom-attachments-1.com https://rallio-1db1e446138a.intercom-attachments-7.com https://downloads.intercomcdn.com
```

Those are the hosts the Help Center uses today. A screenshot that can't load is dropped from the answer, so a missing host costs the pictures, never the answer.

## Launch scope

Enforced by `apps/gateway/registry/rallio.json`. A feature that's off is refused by the Gateway (tool endpoints, voice, handoff and history routes), not only hidden in the UI.

| Capability | Launch | How |
|---|---|---|
| Text conversation | ✓ | `/v1/chat` → the Rallio - Customer Support Vapi squad |
| Voice ("Talk") | ✓ | Vapi web call; typed messages during a call join the call |
| Rallio Help Center answers, with source links | ✓ | `search_knowledge`, limited to `knowledge/rallio-help`; `sources` frames |
| Steps card, Help Center screenshots, "Go to" button | ✓ (needs sign-off) | Screenshots ride on `sources`; "Go to" needs the host's `navigate` |
| Account data cards (performance, locations, reviews, schedule) | demo only | Sample numbers with `sampleData: true`; nothing reads Rallio data |
| Conversation history (list, search, detail, continue) | ✓ | Intercom only, `/v1/support/history` |
| Recognizing an earlier issue | ✓ | `/v1/support/related`, checked once per conversation before the first question |
| Contact Support (consent, then the same thread) | ✓ | `/v1/handoff` → Intercom; replies relayed back |
| Call Rallio | when configured | In the ⋯ menu, only if `PHONE_NUMBER_RALLIO` is set |
| Account data, program/budget changes, website management | ✗ deferred | MCP, not yet reviewed. `accountData: false`; the tools aren't on the assistant and are refused by the Gateway |

## Deviations from the approved HTML

### Launch scope (approved)

Each one comes from a launch-scope decision.

1. **No 👍 / 👎 / copy row under answers.** Removed, as decided: there's no feedback mechanism yet.
2. **Suggested questions:** Help Center topics per page, in place of the prototype's "How's my business performing?" / "What services do I have?" (MCP).
3. **Phone dialog:** the intro reads "Get answers about Rallio or reach our support team by phone.", and the "Example number" placeholder line is gone (16 px shorter). The dialog appears only with a real number.
4. **No prototype guide button** (it was a testing aid), **and no "Phone call" items in history** (there's no phone channel at launch).
5. **Related-conversation wording** names the conversation's subject ("…from Dec 3 about paid media analytics access…") instead of the prototype's hand-written sentence.

### Look-and-feel refresh (needs Chuck's sign-off)

The widget follows approved prototype v13, so this redesign needs Chuck's sign-off before it ships. It makes the assistant smaller and less like a typical chatbot. No features were added, and chat, voice, history, Contact Support, Call Rallio and source links behave as before. `src/prototype.css` is unchanged: the refresh is a separate layer, `src/refresh.css`, loaded after it, plus markup changes in `src/widget.ts`.

1. **Size and surface:** a portrait card, 400 × 680 (was 460 × 790), shorter only when the window is. 22 px corners, a hairline edge, a layered soft shadow, and a faint Rallio-blue glow at the top. "Expand assistant" still gives 680 × 790. Phones stay full screen.
2. **Launcher:** a round Rallio mark with "Ask Rallio", replacing the "Help & support" pill. The panel scales and fades in from the launcher's corner.
3. **Header:** slimmer, with a smaller round mark and no divider until the conversation scrolls under it. The current page title shows under "Rallio Assistant" ("Rallio Support · Connected" after a handoff).
4. **Opening view:** a glowing Rallio mark, "How can I help today?" and one supporting line, centered in the space. The page's suggested questions sit just above the composer as full-width cards, each with an icon tile and an arrow, and they rise in one after another. This replaces the large left-aligned headline and the divided list.
5. **Composer:** one raised, rounded field ("Ask Rallio anything…") with the Talk button inside it. Send takes Talk's place once text is typed. Conversation text fades out under the field instead of meeting a hard edge. "Contact Support" is a quiet centered link below. "Call Rallio" is in the ⋯ menu.
6. **Answers:** no "Rallio Assistant" label on each answer (replies from a person keep the "Rallio Support" label), tighter text, and numbered steps as small numbered circles. A list split by a blank line keeps counting. Bold on-screen labels such as **Content → Creator** show as small chips. Sources are one footnote line ("Sources: title ↗ · title ↗"); long titles are shortened, with the full title on hover. The user's message is a small right-aligned bubble.
7. **Waiting:** "Searching the Help Center…" shows until the answer starts streaming.
8. **Color and type:** Rallio navy `#013a6f` and blue `#2584f2` with neutral grays. Talk keeps the prototype's gradient and moving voice bars, in Rallio blue to navy (the purple is gone), with a soft glow, a light sweep and a slight lift on hover. The voice bar is navy.
9. **Motion:** short open, new-message and expand transitions. All of them are off with `prefers-reduced-motion`.

History, consent, connected states and the phone dialog keep the prototype's layout, with the refreshed colors, chips and spacing. Before the refresh, the widget was measured against the reference at the same viewport and matched to within 0.5 px; removing the `refresh.css` import and the markup changes returns it to that state.

### Visual answers (needs Chuck's sign-off)

Answers can show more than text. Styles are in `src/cards.css`.

1. **Steps card.** Numbered steps sit in a light card, with anything written between them.
2. **Help Center screenshots.** Up to three thumbnails from the article the answer is built on, in article order, under the steps. Clicking one opens a viewer with previous/next (arrow keys work), a count, and a link to the article.
   - The model never sees the screenshots: the Gateway removes them from what `search_knowledge` returns and attaches them to the answer's `sources` frame.
   - Intercom image links expire. The corpus stores each link without its signature, and at answer time the Gateway reads the public article page for current links (`apps/gateway/src/help-images.ts`). That read starts when the search runs and is cached for 5 minutes. Screenshots the page doesn't have, or a page that can't be read within 2.5 s, are left out, and the answer shows without them.
   - Live answers get screenshots once the deployed Gateway runs this code, because Vapi calls the deployed Gateway's tools. Mock answers (`VAPI_MOCK=true`) show them locally.
3. **"Go to" button.** When the host passes `navigate`, an answer that names a known screen gets a button such as "Go to Creator". A screen counts when it's in bold (the assistant's prompt asks for bold on-screen labels, such as **Content → Creator**, though the model doesn't always comply), in quotes, or capitalized mid-sentence in a step ("tap More, then Reviews"). Only the screens below qualify, and no button appears for the page the customer is already on. On phones, the panel closes after navigating so the screen is visible.

   | `destination.id` | Button | Recognized labels |
   |---|---|---|
   | `creator` | Go to Creator | Creator, Content Creator, Post Creator |
   | `calendar` | Go to Calendar | Calendar, Content Calendar |
   | `media` | Go to Media Gallery | Media Gallery, Media Library |
   | `reviews` | Go to Reviews | Reviews, Reputation |
   | `analytics` | Go to Analytics | Analytics |
   | `settings` | Go to Settings | Settings, Account Settings, Notification Settings |

   A path resolves by its last step, then its first ("Analytics → Social" → Analytics). Rallio maps each id to its own route; the demo page maps them to its nav.

4. **Sample data cards (demo only).** With `sampleData: true`, which only the demo page sets, account questions get cards with made-up numbers, each labelled "Sample data", to show what answers could look like once Rallio data is connected. They follow the prototype's MCP cards (`mcp-card`, `mcp-grid`, `mcp-chart`), restyled. Nothing reads or changes a Rallio account, and how-to questions ("How do I…", "Where is…") always go to the Help Center.

   | Ask | Card |
   |---|---|
   | "How are my locations doing?" (chip on Overview and Analytics) | 4 metrics with change vs the prior 30 days, an 8-week engagement chart, follow-up buttons |
   | "Compare my locations" | Table of the top 4 locations and Northgate, flagged "Needs attention", with engagement bars |
   | "Which reviews need a reply?" (chip on Reviews) | 3 reviews; the lowest-rated has a drafted reply with Edit and Approve (approving is simulated) |
   | "What's scheduled this week?" (chip on Calendar) | The next 7 days of posts, dated from today, with "Go to Calendar" |

   The mock Rallio assistant also shapes Help Center prose the way the live prompt asks the model to (a lead line, numbered steps, bold labels), so the demo shows the steps card, screenshots and "Go to" together.

## Build and run

```bash
pnpm build                     # builds everything, including apps/rallio-web/dist
pnpm --filter @ignite/rallio-web build
```

Locally, the Gateway serves `dist/` at `/rallio/` when `RALLIO_STATIC_DIR=../rallio-web/dist` is set. With `VAPI_MOCK=true`, `DEMO_MOCK_SUPPORT_ENABLED=true` and no Intercom token, the demo page works offline: mock Help Center answers, sample history, and the demo team inbox for handoffs. Screenshots need network access to `intercom.help` for current links; without it, answers show without them.
