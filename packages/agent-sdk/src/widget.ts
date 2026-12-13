import { renderMarkdown } from './markdown.js';
import { injectStyles } from './styles.js';
import type { Agent, AgentLane, AgentMessage, AgentState, AgentUiOptions } from './types.js';

const ICON_CHAT =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 16.5V7.8A2.8 2.8 0 0 1 7.8 5h8.4A2.8 2.8 0 0 1 19 7.8v5.4a2.8 2.8 0 0 1-2.8 2.8H9L5 19.2v-2.7z"/></svg>';
const ICON_VOICE =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5"/></svg>';

const DEFAULTS = {
  title: 'Support assistant',
  subtitle: 'Answers about this page',
  greeting: "Hi — I can see the page you're on. Ask me anything about this step, or ask for a person any time.",
  launcherLabel: 'Ask for help',
  placeholder: 'Ask about this page…',
  accentColor: '#4338ca',
  theme: 'light',
  assistantTabLabel: 'Assistant',
  teamTabLabel: 'Team',
  teamName: 'the support team',
  teamPlaceholder: 'Message the team…',
  newChatLabel: '+ New chat',
  teamGreeting:
    "Need a person? Send a message here and a teammate will reply in this tab. You can keep asking the assistant questions in the other tab meanwhile.",
} as const;

export function mountWidget(agent: Agent, target: HTMLElement, ui: AgentUiOptions): () => void {
  injectStyles(target.ownerDocument);
  const doc = target.ownerDocument;
  const copy = { ...DEFAULTS, ...ui };
  const voiceEnabled = copy.voiceEnabled !== false;
  const lanesEnabled = copy.teamLane !== false;
  const chatsEnabled = copy.multipleChats !== false;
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
          <button type="button" class="agentkit-icon-button agentkit-reset" title="${chatsEnabled ? 'Clear all chats' : 'Start a new conversation'}" aria-label="${chatsEnabled ? 'Clear all chats' : 'Start a new conversation'}">⟲</button>
          <button type="button" class="agentkit-icon-button agentkit-close" title="Close" aria-label="Close">✕</button>
        </div>
      </div>
      ${
        voiceEnabled
          ? `<div class="agentkit-mode" role="group" aria-label="Conversation mode">
        <button type="button" class="agentkit-mode-button" data-mode="chat" aria-pressed="true">${ICON_CHAT}<span>Chat</span></button>
        <button type="button" class="agentkit-mode-button" data-mode="voice" aria-pressed="false">${ICON_VOICE}<span>Voice</span></button>
      </div>`
          : ''
      }
      ${
        lanesEnabled
          ? `<div class="agentkit-tabs" role="tablist" aria-label="Conversations">
        <button type="button" role="tab" class="agentkit-tab" data-lane="assistant">${escapeAttribute(copy.assistantTabLabel)}</button>
        <button type="button" role="tab" class="agentkit-tab" data-lane="team">${escapeAttribute(copy.teamTabLabel)}<span class="agentkit-tab-dot" data-visible="false"></span><span class="agentkit-tab-badge" data-visible="false"></span></button>
      </div>`
          : ''
      }
      ${
        chatsEnabled
          ? `<div class="agentkit-chats">
        <select class="agentkit-chat-select" aria-label="Assistant chats"></select>
        <button type="button" class="agentkit-new-chat">${escapeAttribute(copy.newChatLabel)}</button>
      </div>`
          : ''
      }
      <div class="agentkit-messages" role="log" aria-live="polite"></div>
      <div class="agentkit-banner" data-visible="false"></div>
      <form class="agentkit-composer">
        <textarea rows="1" placeholder="${escapeAttribute(copy.placeholder)}" aria-label="Message"></textarea>
        <button type="submit" class="agentkit-send">Send</button>
      </form>
      ${
        voiceEnabled
          ? `<div class="agentkit-voice-stage" data-visible="false" data-phase="connecting" hidden>
        <div class="agentkit-voice-orb" aria-hidden="true"></div>
        <p class="agentkit-voice-status-text"><span class="agentkit-voice-label">Connecting</span></p>
        <div class="agentkit-voice-actions">
          <button type="button" class="agentkit-voice-mute" aria-pressed="false">Mute</button>
          <button type="button" class="agentkit-voice-end">End</button>
        </div>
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
  const voiceStage = root.querySelector<HTMLDivElement>('.agentkit-voice-stage');
  const voiceLabel = root.querySelector<HTMLSpanElement>('.agentkit-voice-label');
  const voiceMuteButton = root.querySelector<HTMLButtonElement>('.agentkit-voice-mute');
  const voiceEndButton = root.querySelector<HTMLButtonElement>('.agentkit-voice-end');
  const modeButtons = [...root.querySelectorAll<HTMLButtonElement>('.agentkit-mode-button')];
  const modeBar = root.querySelector<HTMLDivElement>('.agentkit-mode');
  const list = root.querySelector<HTMLDivElement>('.agentkit-messages')!;
  const banner = root.querySelector<HTMLDivElement>('.agentkit-banner')!;
  const form = root.querySelector<HTMLFormElement>('.agentkit-composer')!;
  const input = root.querySelector<HTMLTextAreaElement>('textarea')!;
  const sendButton = root.querySelector<HTMLButtonElement>('.agentkit-send')!;
  const chatBar = root.querySelector<HTMLDivElement>('.agentkit-chats');
  const chatSelect = root.querySelector<HTMLSelectElement>('.agentkit-chat-select');
  const newChatButton = root.querySelector<HTMLButtonElement>('.agentkit-new-chat');
  let chatOptionsKey = '';
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('.agentkit-tab')];
  const teamTab = tabs.find((tab) => tab.dataset.lane === 'team');
  const teamDot = root.querySelector<HTMLSpanElement>('.agentkit-tab-dot');
  const teamBadge = root.querySelector<HTMLSpanElement>('.agentkit-tab-badge');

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
  const onMode = (event: Event) => {
    if (!voiceEnabled) return;
    const mode = (event.currentTarget as HTMLButtonElement).dataset.mode;
    if (mode === 'voice') {
      agent.open();
      void agent.startVoice();
      return;
    }
    agent.stopVoice();
    input.focus();
  };
  const onVoiceMute = () => agent.toggleVoiceMute();
  const onVoiceEnd = () => {
    agent.stopVoice();
    input.focus();
  };
  const onTab = (event: Event) => {
    const lane = (event.currentTarget as HTMLButtonElement).dataset.lane as AgentLane;
    agent.setLane(lane);
    input.focus();
  };
  const onNewChat = () => {
    agent.newChat();
    input.focus();
  };
  const onChatSelect = () => {
    if (chatSelect) agent.switchChat(chatSelect.value);
  };
  const onBanner = (event: Event) => {
    if ((event.target as HTMLElement).closest('.agentkit-banner-link')) agent.setLane('team');
  };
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
  voiceMuteButton?.addEventListener('click', onVoiceMute);
  voiceEndButton?.addEventListener('click', onVoiceEnd);
  for (const button of modeButtons) button.addEventListener('click', onMode);
  form.addEventListener('submit', onSubmit);
  input.addEventListener('keydown', onKeydown);
  input.addEventListener('input', onInput);
  for (const tab of tabs) tab.addEventListener('click', onTab);
  banner.addEventListener('click', onBanner);
  newChatButton?.addEventListener('click', onNewChat);
  chatSelect?.addEventListener('change', onChatSelect);

  const render = (state: AgentState) => {
    root.dataset.open = String(state.open);

    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    const busy = state.status === 'sending' || state.status === 'streaming';
    const onVoiceCall = state.status === 'voice-connecting' || state.status === 'voice-active';

    root.dataset.voice = String(onVoiceCall);
    form.hidden = onVoiceCall;
    if (voiceStage && voiceLabel) {
      voiceStage.hidden = !onVoiceCall;
      voiceStage.dataset.visible = String(onVoiceCall);
      const phase = state.status === 'voice-connecting' ? 'connecting' : state.voiceSpeaking ? 'speaking' : 'listening';
      voiceStage.dataset.phase = phase;
      voiceLabel.textContent =
        state.status === 'voice-connecting' ? (state.voiceStatusLabel ?? 'Connecting') : state.voiceSpeaking ? 'Speaking' : 'Listening';
    }
    if (voiceMuteButton) {
      voiceMuteButton.disabled = state.status !== 'voice-active';
      voiceMuteButton.setAttribute('aria-pressed', String(state.voiceMuted));
      voiceMuteButton.textContent = state.voiceMuted ? 'Unmute' : 'Mute';
    }
    for (const button of modeButtons) {
      const selected = button.dataset.mode === 'voice' ? onVoiceCall : !onVoiceCall;
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = busy && button.dataset.mode === 'voice';
    }

    const lane: AgentLane = lanesEnabled ? state.lane : 'assistant';
    const onTeam = lane === 'team';
    if (modeBar) modeBar.hidden = onTeam;
    root.dataset.lane = lane;
    for (const tab of tabs) {
      const selected = tab.dataset.lane === lane;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    if (teamTab && teamDot && teamBadge) {
      teamDot.dataset.visible = String(state.teamOpen);
      teamBadge.dataset.visible = String(state.teamUnread > 0);
      teamBadge.textContent = state.teamUnread > 9 ? '9+' : String(state.teamUnread);
      teamTab.title = state.teamOpen ? `Connected with ${copy.teamName}` : `Message ${copy.teamName}`;
    }
    input.placeholder = onTeam ? copy.teamPlaceholder : copy.placeholder;

    if (chatBar && chatSelect && newChatButton) {
      chatBar.hidden = onTeam;
      const locked = busy || onVoiceCall;
      // Rebuild options only when they change, so an open picker isn't reset mid-stream.
      const key = `${state.activeChatId}|${state.chats.map((c) => `${c.id}:${c.title}`).join('|')}`;
      if (key !== chatOptionsKey) {
        chatOptionsKey = key;
        chatSelect.innerHTML = '';
        state.chats.forEach((chat, index) => {
          const option = doc.createElement('option');
          option.value = chat.id;
          option.textContent = chat.title || (index === 0 ? 'Chat' : 'New chat');
          option.selected = chat.id === state.activeChatId;
          chatSelect.append(option);
        });
      }
      chatSelect.hidden = state.chats.length < 2;
      chatSelect.disabled = locked;
      newChatButton.disabled = locked || state.messages.length === 0;
    }

    const shown = onTeam ? state.teamMessages : state.messages;
    list.innerHTML = '';
    if (shown.length === 0) {
      list.append(bubble(doc, onTeam ? 'system' : 'assistant', renderMarkdown(onTeam ? copy.teamGreeting : copy.greeting)));
    }
    for (const message of shown) list.append(messageBubble(doc, message));
    if (atBottom || busy || onVoiceCall) list.scrollTop = list.scrollHeight;

    if (state.error) {
      banner.dataset.visible = 'true';
      banner.className = 'agentkit-banner agentkit-banner-error';
      banner.textContent = state.error;
    } else if (state.teamOpen && !onTeam && lanesEnabled) {
      banner.dataset.visible = 'true';
      banner.className = 'agentkit-banner agentkit-banner-escalated';
      banner.innerHTML = `${escapeAttribute(capitalize(copy.teamName))} is on your issue too. <button type="button" class="agentkit-banner-link">Open ${escapeAttribute(copy.teamTabLabel)} tab</button>`;
    } else if (state.teamOpen) {
      banner.dataset.visible = 'true';
      banner.className = 'agentkit-banner agentkit-banner-escalated';
      banner.textContent = `You're chatting with ${copy.teamName}. They'll reply here.`;
    } else {
      banner.dataset.visible = 'false';
      banner.textContent = '';
    }

    sendButton.disabled = busy || onVoiceCall;
    sendButton.textContent = busy ? '…' : 'Send';
  };

  const unsubscribe = agent.on('state', render);
  render(agent.getState());

  return () => {
    unsubscribe();
    launcher.removeEventListener('click', onLauncher);
    closeButton.removeEventListener('click', onClose);
    resetButton.removeEventListener('click', onReset);
    voiceMuteButton?.removeEventListener('click', onVoiceMute);
    voiceEndButton?.removeEventListener('click', onVoiceEnd);
    for (const button of modeButtons) button.removeEventListener('click', onMode);
    for (const tab of tabs) tab.removeEventListener('click', onTab);
    banner.removeEventListener('click', onBanner);
    newChatButton?.removeEventListener('click', onNewChat);
    chatSelect?.removeEventListener('change', onChatSelect);
    form.removeEventListener('submit', onSubmit);
    input.removeEventListener('keydown', onKeydown);
    input.removeEventListener('input', onInput);
    root.remove();
  };
}

function messageBubble(doc: Document, message: AgentMessage): HTMLDivElement {
  const html = renderMarkdown(message.content) + (message.streaming ? '<span class="agentkit-caret"></span>' : '');
  if (message.role !== 'team') return bubble(doc, message.role, html);
  const author = `<div class="agentkit-author">${escapeAttribute(message.author ?? 'Teammate')}</div>`;
  return bubble(doc, 'team', author + html);
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function bubble(doc: Document, role: string, html: string): HTMLDivElement {
  const el = doc.createElement('div');
  el.className = `agentkit-message agentkit-message-${role}`;
  el.innerHTML = html;
  return el;
}

const escapeAttribute = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
