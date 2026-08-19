import { useState } from 'react';
import { CodeBlock } from './CodeBlock.js';
import { GATEWAY_ENV, INSTALL, LIVE_CONTEXT, REACT_SETUP, VANILLA_SETUP } from './snippets.js';

type Flavor = 'react' | 'vanilla';

export function EmbedGuide() {
  const [flavor, setFlavor] = useState<Flavor>('react');

  return (
    <main className="content">
      <h1>Embed &amp; use</h1>
      <p className="blurb">
        AgentKit is two installable pieces — the <code>@ignite/agent-sdk</code> frontend package and a Gateway you
        host — plus this shared contract. Drop the widget into any app in ~10 lines.
      </p>

      <section className="card">
        <h2>1 · Install</h2>
        <CodeBlock title="Add the SDK" language="bash" code={INSTALL} />
      </section>

      <section className="card">
        <h2>2 · Add the widget</h2>
        <div className="subtabs" role="tablist" aria-label="Framework">
          <button
            type="button"
            role="tab"
            aria-selected={flavor === 'react'}
            className={flavor === 'react' ? 'subtab subtab-active' : 'subtab'}
            onClick={() => setFlavor('react')}
          >
            React
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={flavor === 'vanilla'}
            className={flavor === 'vanilla' ? 'subtab subtab-active' : 'subtab'}
            onClick={() => setFlavor('vanilla')}
          >
            Vanilla
          </button>
        </div>
        {flavor === 'react' ? (
          <CodeBlock title="React" language="tsx" code={REACT_SETUP} />
        ) : (
          <CodeBlock title="Vanilla" language="ts" code={VANILLA_SETUP} />
        )}
      </section>

      <section className="card">
        <h2>3 · Keep it page-aware</h2>
        <p className="card-note">
          The agent only stays current if you call <code>setPageContext</code> on every route and state change — it
          has no other way to know the user moved. Wire it into your router once:
        </p>
        <CodeBlock title="Router hook" language="ts" code={LIVE_CONTEXT} />
      </section>

      <section className="card">
        <h2>4 · Point it at your Gateway + go live</h2>
        <p className="card-note">
          These live on the Gateway you host, never in the browser. The Vapi key stays server-side, which is why the
          widget talks only to your Gateway.
        </p>
        <CodeBlock title="Gateway environment" language="bash" code={GATEWAY_ENV} />
      </section>

      <p className="closing">
        This demo is itself a host app — it uses the exact code above (see <code>src/App.tsx</code>).
      </p>
    </main>
  );
}
