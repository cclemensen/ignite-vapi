import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import { getHostSession } from './hostSession.js';
import './styles.css';

declare const __AGENT_ONLY_DEMO__: boolean;

const root = createRoot(document.getElementById('root')!);

function render(user: { id: string; role: string }) {
  root.render(
    <StrictMode>
      <App user={user} />
    </StrictMode>,
  );
}

// Agent-only demo mints its own simulated profile inside AgentOnlyDemo.
if (__AGENT_ONLY_DEMO__) {
  render({ id: 'user_sim_pending', role: 'owner' });
} else {
  // The host app knows who the user is before it renders; so does this walkthrough.
  void getHostSession().then((session) => render(session.user));
}
