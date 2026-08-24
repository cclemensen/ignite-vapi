import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import { getHostSession } from './hostSession.js';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

// The host app knows who the user is before it renders; so does this demo.
void getHostSession().then((session) => {
  root.render(
    <StrictMode>
      <App user={session.user} />
    </StrictMode>,
  );
});
