import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { AgentOnlyDemo } from './AgentOnlyDemo.js';
import App from './App.js';
import { getHostSession } from './hostSession.js';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

function render(node: ReactNode) {
  root.render(<StrictMode>{node}</StrictMode>);
}

// Agent-only demo mints its own simulated profile inside AgentOnlyDemo.
if (__AGENT_ONLY_DEMO__) {
  render(<AgentOnlyDemo />);
} else {
  // The host app knows who the user is before it renders; so does this walkthrough.
  getHostSession()
    .then((session) => render(<App user={session.user} />))
    .catch((error: unknown) => {
      console.error('[demo] could not mint a host session', error);
      render(<p className="empty">Could not start a demo session. Check that the Gateway is running, then reload.</p>);
    });
}
