const STYLE_ELEMENT_ID = 'agentkit-widget-styles';

const css = `
.agentkit-root {
  --agentkit-accent: #4338ca;
  --agentkit-accent-soft: color-mix(in srgb, var(--agentkit-accent) 12%, white);
  --agentkit-surface: #ffffff;
  --agentkit-ink: #12141a;
  --agentkit-muted: #626b7d;
  --agentkit-line: #e5e7ef;
  color-scheme: light;
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2147483000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  font-family: ui-sans-serif, -apple-system, "Segoe UI", Inter, system-ui, sans-serif;
  color: var(--agentkit-ink);
}
.agentkit-launcher {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 0;
  border-radius: 999px;
  padding: 13px 20px;
  background: var(--agentkit-accent);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 10px 30px -8px rgba(18, 20, 26, 0.45);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.agentkit-launcher:hover { transform: translateY(-1px); box-shadow: 0 14px 34px -8px rgba(18, 20, 26, 0.5); }
.agentkit-launcher:focus-visible { outline: 3px solid var(--agentkit-accent); outline-offset: 3px; }
.agentkit-launcher-dot { width: 8px; height: 8px; border-radius: 50%; background: #4ade80; }

.agentkit-panel {
  display: none;
  flex-direction: column;
  width: min(400px, calc(100vw - 32px));
  height: min(620px, calc(100vh - 120px));
  background: var(--agentkit-surface);
  border: 1px solid var(--agentkit-line);
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 30px 70px -20px rgba(18, 20, 26, 0.4);
}
.agentkit-root[data-open="true"] .agentkit-panel { display: flex; }
.agentkit-root[data-open="true"] .agentkit-launcher { display: none; }

.agentkit-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--agentkit-line);
  background: var(--agentkit-accent-soft);
}
.agentkit-header h2 { margin: 0; font-size: 15px; font-weight: 650; }
.agentkit-header p { margin: 2px 0 0; font-size: 12px; color: var(--agentkit-muted); }
.agentkit-header-actions { display: flex; gap: 4px; }
.agentkit-icon-button {
  border: 0;
  background: transparent;
  border-radius: 8px;
  width: 30px;
  height: 30px;
  cursor: pointer;
  color: var(--agentkit-muted);
  font-size: 15px;
  line-height: 1;
}
.agentkit-icon-button:hover { background: rgba(18, 20, 26, 0.06); color: var(--agentkit-ink); }

.agentkit-messages {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  scroll-behavior: smooth;
}
.agentkit-message { max-width: 88%; font-size: 14px; line-height: 1.5; }
.agentkit-message p { margin: 0 0 8px; }
.agentkit-message p:last-child { margin-bottom: 0; }
.agentkit-message ul, .agentkit-message ol { margin: 0 0 8px; padding-left: 20px; }
.agentkit-message li { margin: 2px 0; }
.agentkit-message code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
  background: rgba(18, 20, 26, 0.07);
  padding: 1px 5px;
  border-radius: 5px;
}
.agentkit-message a { color: var(--agentkit-accent); text-decoration: underline; }
.agentkit-message-user {
  align-self: flex-end;
  background: var(--agentkit-accent);
  color: #fff;
  padding: 10px 13px;
  border-radius: 14px 14px 4px 14px;
}
.agentkit-message-user a { color: #fff; }
.agentkit-message-assistant {
  align-self: flex-start;
  background: #f5f6fa;
  padding: 10px 13px;
  border-radius: 14px 14px 14px 4px;
}
.agentkit-message-team {
  align-self: flex-start;
  background: #ecfdf3;
  border: 1px solid #bbf7d0;
  padding: 8px 13px 10px;
  border-radius: 14px 14px 14px 4px;
}
.agentkit-author { font-size: 11px; font-weight: 650; color: #15803d; margin-bottom: 3px; }
.agentkit-tabs {
  display: flex;
  gap: 4px;
  padding: 6px 12px 0;
  border-bottom: 1px solid var(--agentkit-line);
}
.agentkit-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: transparent;
  color: var(--agentkit-muted);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  padding: 8px 10px 9px;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  cursor: pointer;
}
.agentkit-tab[aria-selected="true"] { color: var(--agentkit-ink); border-bottom-color: var(--agentkit-accent); }
.agentkit-tab:focus-visible { outline: 2px solid var(--agentkit-accent); outline-offset: -2px; border-radius: 6px; }
.agentkit-tab-dot { width: 7px; height: 7px; border-radius: 50%; background: #16a34a; }
.agentkit-tab-dot[data-visible="false"], .agentkit-tab-badge[data-visible="false"] { display: none; }
.agentkit-tab-badge {
  min-width: 17px;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--agentkit-accent);
  color: #fff;
  font-size: 11px;
  line-height: 15px;
  text-align: center;
}
.agentkit-chats {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--agentkit-line);
}
.agentkit-chats[hidden] { display: none; }
.agentkit-chat-select {
  flex: 1;
  min-width: 0;
  font: inherit;
  font-size: 12px;
  color: var(--agentkit-ink);
  background: var(--agentkit-surface);
  border: 1px solid var(--agentkit-line);
  border-radius: 8px;
  padding: 5px 8px;
}
.agentkit-chat-select[hidden] { display: none; }
.agentkit-new-chat {
  margin-left: auto;
  flex-shrink: 0;
  border: 1px solid var(--agentkit-line);
  background: var(--agentkit-surface);
  color: var(--agentkit-accent);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  border-radius: 8px;
  padding: 5px 10px;
  cursor: pointer;
}
.agentkit-new-chat:disabled { color: var(--agentkit-muted); cursor: default; opacity: 0.6; }
.agentkit-chat-select:focus-visible, .agentkit-new-chat:focus-visible { outline: 2px solid var(--agentkit-accent); outline-offset: 1px; }
.agentkit-banner-link {
  border: 0;
  background: none;
  padding: 0;
  margin-left: 6px;
  font: inherit;
  font-weight: 650;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.agentkit-message-system {
  align-self: center;
  font-size: 12px;
  color: var(--agentkit-muted);
  text-align: center;
}
.agentkit-caret {
  display: inline-block;
  width: 7px;
  height: 14px;
  margin-left: 2px;
  background: var(--agentkit-accent);
  vertical-align: -2px;
  animation: agentkit-blink 1s steps(2, start) infinite;
}
@keyframes agentkit-blink { to { visibility: hidden; } }

.agentkit-banner {
  display: none;
  gap: 8px;
  align-items: flex-start;
  margin: 0 16px 12px;
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.45;
}
.agentkit-banner[data-visible="true"] { display: flex; }
.agentkit-banner-escalated { background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; }
.agentkit-banner-error { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }

.agentkit-composer {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  padding: 12px 16px 14px;
  border-top: 1px solid var(--agentkit-line);
}
.agentkit-composer textarea {
  flex: 1;
  resize: none;
  min-height: 42px;
  max-height: 120px;
  padding: 11px 12px;
  border: 1px solid var(--agentkit-line);
  border-radius: 11px;
  font: inherit;
  font-size: 14px;
  color: inherit;
  background: #fff;
}
.agentkit-composer textarea:focus-visible { outline: 2px solid var(--agentkit-accent); outline-offset: -1px; border-color: var(--agentkit-accent); }
.agentkit-composer[hidden] { display: none !important; }
.agentkit-send {
  border: 0;
  border-radius: 11px;
  padding: 0 16px;
  height: 42px;
  background: var(--agentkit-accent);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.agentkit-send:disabled { opacity: 0.5; cursor: not-allowed; }
.agentkit-footnote { padding: 0 16px 12px; margin: 0; font-size: 11px; color: var(--agentkit-muted); }

.agentkit-mode {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 10px 12px 0;
}
.agentkit-mode[hidden] { display: none !important; }
.agentkit-mode-button {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid var(--agentkit-line);
  background: #fff;
  color: var(--agentkit-ink);
  border-radius: 999px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.agentkit-mode-button svg { width: 16px; height: 16px; display: block; flex-shrink: 0; }
.agentkit-mode-button[aria-pressed="true"] {
  background: var(--agentkit-accent);
  border-color: var(--agentkit-accent);
  color: #fff;
}
.agentkit-mode-button:focus-visible {
  outline: 3px solid var(--agentkit-accent);
  outline-offset: 2px;
}
.agentkit-mode-button:disabled { opacity: 0.45; cursor: not-allowed; }

.agentkit-voice-stage {
  display: none;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 20px 16px 8px;
  border-top: 1px solid var(--agentkit-line);
}
.agentkit-voice-stage[data-visible="true"] { display: flex; }
.agentkit-voice-stage[hidden] { display: none !important; }
.agentkit-voice-orb {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 35% 30%, #fff 0%, var(--agentkit-accent) 42%, #013a6f 100%);
  box-shadow: 0 0 0 8px color-mix(in srgb, var(--agentkit-accent) 16%, transparent);
}
.agentkit-voice-stage[data-phase="connecting"] .agentkit-voice-orb {
  animation: agentkit-voice-connect 1.6s ease-in-out infinite;
}
.agentkit-voice-stage[data-phase="listening"] .agentkit-voice-orb {
  animation: agentkit-voice-listen 2.4s ease-in-out infinite;
}
.agentkit-voice-stage[data-phase="speaking"] .agentkit-voice-orb {
  animation: agentkit-voice-speak 0.9s ease-in-out infinite;
}
@keyframes agentkit-voice-connect {
  0%, 100% { opacity: 0.55; transform: scale(0.94); }
  50% { opacity: 1; transform: scale(1); }
}
@keyframes agentkit-voice-listen {
  0%, 100% { box-shadow: 0 0 0 8px color-mix(in srgb, var(--agentkit-accent) 14%, transparent); }
  50% { box-shadow: 0 0 0 16px color-mix(in srgb, var(--agentkit-accent) 6%, transparent); }
}
@keyframes agentkit-voice-speak {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.08); }
}
.agentkit-voice-status-text { margin: 0; }
.agentkit-voice-label {
  font-size: 15px;
  font-weight: 650;
  color: var(--agentkit-ink);
  letter-spacing: -0.01em;
}
.agentkit-voice-actions { display: flex; gap: 8px; width: 100%; }
.agentkit-voice-mute,
.agentkit-voice-end {
  flex: 1;
  min-height: 44px;
  border-radius: 999px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.agentkit-voice-mute {
  background: #fff;
  border: 1px solid var(--agentkit-line);
  color: var(--agentkit-ink);
}
.agentkit-voice-mute[aria-pressed="true"] {
  background: var(--agentkit-accent-soft);
  border-color: var(--agentkit-accent);
  color: var(--agentkit-accent);
}
.agentkit-voice-mute:focus-visible,
.agentkit-voice-end:focus-visible {
  outline: 3px solid var(--agentkit-accent);
  outline-offset: 2px;
}
.agentkit-voice-mute:disabled { opacity: 0.45; cursor: not-allowed; }
.agentkit-voice-end {
  border: 0;
  background: #013a6f;
  color: #fff;
}
.agentkit-voice-end:hover { filter: brightness(1.08); }

@media (prefers-reduced-motion: reduce) {
  .agentkit-voice-orb { animation: none !important; }
}

.agentkit-root[data-theme="dark"] {
  color-scheme: dark;
  --agentkit-surface: #14161d;
  --agentkit-ink: #f2f3f7;
  --agentkit-muted: #9aa3b5;
  --agentkit-line: #262a35;
  --agentkit-accent-soft: color-mix(in srgb, var(--agentkit-accent) 26%, #14161d);
}
.agentkit-root[data-theme="dark"] .agentkit-message-assistant { background: #1d2028; }
.agentkit-root[data-theme="dark"] .agentkit-message-team { background: #0f2a1a; border-color: #14532d; }
.agentkit-root[data-theme="dark"] .agentkit-author { color: #86efac; }
.agentkit-root[data-theme="dark"] .agentkit-composer textarea { background: #1a1d25; color: var(--agentkit-ink); }
.agentkit-root[data-theme="dark"] .agentkit-mode-button,
.agentkit-root[data-theme="dark"] .agentkit-voice-mute { background: #1a1d25; color: var(--agentkit-ink); }
.agentkit-root[data-theme="dark"] .agentkit-mode-button[aria-pressed="true"] { background: var(--agentkit-accent); color: #fff; }
.agentkit-root[data-theme="dark"] .agentkit-message code { background: rgba(255, 255, 255, 0.1); }
.agentkit-root[data-theme="dark"] .agentkit-banner-escalated { background: #3a2410; border-color: #7c4a15; color: #fed7aa; }
.agentkit-root[data-theme="dark"] .agentkit-banner-error { background: #3a1414; border-color: #7f1d1d; color: #fecaca; }

@media (prefers-color-scheme: dark) {
  .agentkit-root[data-theme="auto"] {
    color-scheme: dark;
    --agentkit-surface: #14161d;
    --agentkit-ink: #f2f3f7;
    --agentkit-muted: #9aa3b5;
    --agentkit-line: #262a35;
    --agentkit-accent-soft: color-mix(in srgb, var(--agentkit-accent) 26%, #14161d);
  }
  .agentkit-root[data-theme="auto"] .agentkit-message-assistant { background: #1d2028; }
  .agentkit-root[data-theme="auto"] .agentkit-message-team { background: #0f2a1a; border-color: #14532d; }
  .agentkit-root[data-theme="auto"] .agentkit-author { color: #86efac; }
  .agentkit-root[data-theme="auto"] .agentkit-composer textarea { background: #1a1d25; color: var(--agentkit-ink); }
  .agentkit-root[data-theme="auto"] .agentkit-mode-button,
  .agentkit-root[data-theme="auto"] .agentkit-voice-mute { background: #1a1d25; color: var(--agentkit-ink); }
  .agentkit-root[data-theme="auto"] .agentkit-mode-button[aria-pressed="true"] { background: var(--agentkit-accent); color: #fff; }
  .agentkit-root[data-theme="auto"] .agentkit-message code { background: rgba(255, 255, 255, 0.1); }
}
`;

export function injectStyles(doc: Document = document): void {
  if (doc.getElementById(STYLE_ELEMENT_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = css;
  doc.head.append(style);
}
