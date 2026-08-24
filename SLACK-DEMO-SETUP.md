> **Superseded — no Slack API access available.** See `CURSOR-PROMPT-mock-escalation-demo.md` instead, which demos the same round-trip with a mocked "team inbox" and no external Slack app. Keeping this file in case Slack access becomes available later.

# Slack demo bridge — one-time setup (do this yourself in Slack)

This is a **demo-only** loop: escalation → Slack thread → teammate replies → reply shows up back in the chat as a "Support team" message. It is not the production notification design — that remains a separate product decision. Everything below is scoped to a throwaway demo Slack app so nothing here implies a final architecture.

Verified against Slack's current Socket Mode docs (docs.slack.dev, checked Aug 2026).

## 1. Create the app

1. Go to https://api.slack.com/apps?new_app=1 → **From scratch**.
2. Name it something obviously demo-only, e.g. `AgentKit Demo Bridge`. Pick your dev/demo workspace.

## 2. Turn on Socket Mode

1. In the app's settings, go to **Socket Mode** → toggle **Enable Socket Mode** on.
2. It'll prompt you to generate an **app-level token** — name it anything, grant it the `connections:write` scope, click **Generate**. Copy this token (starts with `xapp-`) → this is `SLACK_DEMO_APP_TOKEN`.

## 3. Add bot scopes

1. Go to **OAuth & Permissions** → **Scopes** → **Bot Token Scopes** → add:
   - `chat:write` (post the escalation message)
   - `channels:history` (read replies in a public channel) — use `groups:history` instead if you'll use a private channel.
2. Go to **Event Subscriptions** → toggle it on → under **Subscribe to bot events**, add `message.channels` (or `message.groups` for a private channel).
3. Go back to **OAuth & Permissions** → **Install App to Workspace** → approve.
4. Copy the **Bot User OAuth Token** (starts with `xoxb-`) → this is `SLACK_DEMO_BOT_TOKEN`.

## 4. Pick/create the channel

1. Create or pick a channel for this demo, e.g. `#agentkit-demo-escalations`.
2. Invite the bot: `/invite @AgentKit Demo Bridge` (or whatever you named it) in that channel.
3. Get the channel ID: right-click the channel name → **View channel details** → scroll down / copy the ID at the bottom (starts with `C`). This is `SLACK_DEMO_CHANNEL_ID`.

## 5. Add to `.env`

```
DEMO_SLACK_BRIDGE_ENABLED=true
SLACK_DEMO_BOT_TOKEN=xoxb-...
SLACK_DEMO_APP_TOKEN=xapp-...
SLACK_DEMO_CHANNEL_ID=C0123456789
```

Once `CURSOR-PROMPT-slack-demo-bridge.md` is implemented and the Gateway is restarted, escalating in the demo chat should post a threaded message into that channel, and replying in-thread should surface back in the browser within a few seconds.

## Known gap — document for production planning, not this demo

This loop only works while the client's chat is open — the reply is delivered by the browser polling the Gateway, so if the client closes the tab before the teammate answers, the reply has nowhere to land. Production will need a fallback (most likely: capture the client's email at escalation time, and email them when a teammate replies, with a link back in). That is an open design question alongside internal staff notification — not something to solve for this demo.
