import { renderMarkdown } from './markdown.js';
import { injectStyles } from './styles.js';
import type { Agent, AgentState, AgentUiOptions } from './types.js';

const DEFAULTS = {
  title: 'Support assistant',
  subtitle: 'Answers about this page',
  greeting: "Hi — I can see the page you're on. Ask me anything about this step, or ask for a person any time.",
  launcherLabel: 'Ask for help',
  placeholder: 'Ask about this page…',
  accentColor: '#4338ca',
  theme: 'light',
} as const;

export function mountWidget(agent: Agent, target: HTMLElement, ui: AgentUiOptions): () => void {
  injectStyles(target.ownerDocument);
  const doc = target.ownerDocument;
  const copy = { ...DEFAULTS, ...ui };
  const voiceEnabled = copy.voiceEnabled !== false;
  const footnote = voiceEnabled
    ? "The assistant explains and guides — it can't change anything in your account. Voice calls may be recorded for quality."
    : "The assistant explains and guides — it can't change anything in your account.";

  const root = doc.createElement('div');
  root.className = 'agentkit-root';
  root.style.setProperty('--agentkit-accent', copy.accentColor);
  root.dataset.theme = copy.theme;
  root.dataset.open = String(agent.getState().open);
  root.innerHTML = `
    <button type="button" class="agentkit-launcher" aria-haspopup="dialog">
      <span class="agentkit-launcher-dot"></span>${escapeAttribute(copy.launcherLabel)}
    </button>
    <section class="agentkit-panel" role="dialog" aria-label="${escapeAttribute(copy.title)}" aria-modal="false">
      <div class="agentkit-header">
        <div>
          <h2>${escapeAttribute(copy.title)}</h2>
          <p>${escapeAttribute(copy.subtitle)}</p>
        </div>
        <div class="agentkit-header-actions">
          ${voiceEnabled ? '<button type="button" class="agentkit-icon-button agentkit-voice" title="Start a voice call" aria-label="Start a voice call">🎤</button>' : ''}
          <button type="button" class="agentkit-icon-button agentkit-reset" title="Start a new conversation" aria-label="Start a new conversation">⟲</button>
          <button type="button" class="agentkit-icon-button agentkit-close" title="Close" aria-label="Close">✕</button>
        </div>
      </div>
      <div class="agentkit-messages" role="log" aria-live="polite"></div>
      <div class="agentkit-banner" data-visible="false"></div>
      <form class="agentkit-composer">
        <textarea rows="1" placeholder="${escapeAttribute(copy.placeholder)}" aria-label="Message"></textarea>
        <button type="submit" class="agentkit-send">Send</button>
      </form>
      ${
        voiceEnabled
          ? `<div class="agentkit-voice-bar" data-visible="false">
        <div class="agentkit-voice-status">
          <span class="agentkit-voice-pulse"></span>
          <span class="agentkit-voice-label">On call — speak naturally</span>
        </div>
        <button type="button" class="agentkit-voice-end">End call</button>
      </div>`
          : ''
      }
      <p class="agentkit-footnote">${escapeAttribute(footnote)}</p>
    </section>
  `;

  target.append(root);

  const launcher = root.querySelector<HTMLButtonElement>('.agentkit-launcher')!;
  const closeButton = root.querySelector<HTMLButtonElement>('.agentkit-close')!;
  const resetButton = root.querySelector<HTMLButtonElement>('.agentkit-reset')!;
  const voiceButton = root.querySelector<HTMLButtonElement>('.agentkit-voice');
  const voiceBar = root.querySelector<HTMLDivElement>('.agentkit-voice-bar');
  const voiceEndButton = root.querySelector<HTMLButtonElement>('.agentkit-voice-end');
  const list = root.querySelector<HTMLDivElement>('.agentkit-messages')!;
  const banner = root.querySelector<HTMLDivElement>('.agentkit-banner')!;
  const form = root.querySelector<HTMLFormElement>('.agentkit-composer')!;
  const input = root.querySelector<HTMLTextAreaElement>('textarea')!;
  const sendButton = root.querySelector<HTMLButtonElement>('.agentkit-send')!;

  const submit = () => {
    const text = input.value;
    if (!text.trim()) return;
    input.value = '';
    input.style.height = 'auto';
    void agent.sendMessage(text);
  };

  const onLauncher = () => {
    agent.open();
    input.focus();
  };
  const onClose = () => agent.close();
  const onReset = () => {
    agent.reset();
    input.focus();
  };
  const onVoice = () => {
    if (!voiceEnabled) return;
    agent.open();
    void agent.startVoice();
  };
  const onVoiceEnd = () => agent.stopVoice();
  const onSubmit = (event: Event) => {
    event.preventDefault();
    submit();
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit();
      return;
    }
    if (event.key === 'Escape') agent.close();
  };
  const onInput = () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  };

  launcher.addEventListener('click', onLauncher);
  closeButton.addEventListener('click', onClose);
  resetButton.addEventListener('click', onReset);
  voiceButton?.addEventListener('click', onVoice);
  voiceEndButton?.addEventListener('click', onVoiceEnd);
  form.addEventListener('submit', onSubmit);
  input.addEventListener('keydown', onKeydown);
  input.addEventListener('input', onInput);

  const render = (state: AgentState) => {
    root.dataset.open = String(state.open);

    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    const busy = state.status === 'sending' || state.status === 'streaming';
    const onVoiceCall = state.status === 'voice-connecting' || state.status === 'voice-active';

    root.dataset.voice = String(onVoiceCall);
    form.style.display = onVoiceCall ? 'none' : '';
    if (voiceBar) {
      voiceBar.dataset.visible = String(onVoiceCall);
      voiceBar.querySelector<HTMLSpanElement>('.agentkit-voice-label')!.textContent =
        state.status === 'voice-connecting'
          ? (state.voiceStatusLabel ?? 'Connecting…')
          : 'On call — speak naturally';
    }

    list.innerHTML = '';
    if (state.messages.length === 0) {
      list.append(bubble(doc, 'assistant', renderMarkdown(copy.greeting)));
    }
    for (const message of state.messages) {
      const html = renderMarkdown(message.content) + (message.streaming ? '<span class="agentkit-caret"></span>' : '');
      list.append(bubble(doc, message.role, html));
    }
    if (atBottom || busy || onVoiceCall) list.scrollTop = list.scrollHeight;

    if (state.error) {
      banner.dataset.visible = 'true';
      banner.className = 'agentkit-banner agentkit-banner-error';
      banner.textContent = state.error;
    } else if (state.escalated) {
      banner.dataset.visible = 'true';
      banner.className = 'agentkit-banner agentkit-banner-escalated';
      banner.textContent = "You're chatting with the Rallio team. They'll reply here.";
    } else {
      banner.dataset.visible = 'false';
      banner.textContent = '';
    }

    sendButton.disabled = busy || onVoiceCall;
    sendButton.textContent = busy ? '…' : 'Send';
    if (voiceButton) {
      voiceButton.disabled = onVoiceCall || busy;
      voiceButton.dataset.active = String(onVoiceCall);
    }
  };

  const unsubscribe = agent.on('state', render);
  render(agent.getState());

  return () => {
    unsubscribe();
    launcher.removeEventListener('click', onLauncher);
    closeButton.removeEventListener('click', onClose);
    resetButton.removeEventListener('click', onReset);
    voiceButton?.removeEventListener('click', onVoice);
    voiceEndButton?.removeEventListener('click', onVoiceEnd);
    form.removeEventListener('submit', onSubmit);
    input.removeEventListener('keydown', onKeydown);
    input.removeEventListener('input', onInput);
    root.remove();
  };
}

function bubble(doc: Document, role: string, html: string): HTMLDivElement {
  const el = doc.createElement('div');
  el.className = `agentkit-message agentkit-message-${role}`;
  el.innerHTML = html;
  return el;
}

const escapeAttribute = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
