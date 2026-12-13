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

.agentkit-voice-bar {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-top: 1px solid var(--agentkit-line);
  background: var(--agentkit-accent-soft);
}
.agentkit-voice-bar[data-visible="true"] { display: flex; }
.agentkit-voice-status { display: flex; align-items: center; gap: 8px; min-width: 0; }
.agentkit-voice-label { font-size: 13px; font-weight: 550; color: var(--agentkit-ink); }
.agentkit-voice-pulse {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #ef4444;
  flex-shrink: 0;
  animation: agentkit-pulse 1.4s ease-in-out infinite;
}
@keyframes agentkit-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.55; transform: scale(0.85); }
}
.agentkit-voice-end {
  border: 0;
  border-radius: 999px;
  padding: 8px 14px;
  background: #ef4444;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.agentkit-voice-end:hover { filter: brightness(0.95); }
.agentkit-icon-button.agentkit-voice[data-active="true"] {
  color: var(--agentkit-accent);
  background: var(--agentkit-accent-soft);
}
.agentkit-icon-button.agentkit-voice:disabled { opacity: 0.45; cursor: not-allowed; }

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
