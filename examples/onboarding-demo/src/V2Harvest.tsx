import { useAgent, useAgentState } from '@ignite/agent-sdk/react';
import { ConnectedIntelligence, ProductionArchitecture, TwinGraph } from './v2TwinVisuals.js';
import {
  ACME_TWIN_NODES,
  DEFAULT_CONTEXT_USED,
  DEMO_QUESTIONS,
  IGNITE_TWIN_NODES,
  matchDemoQuestion,
} from './v2TwinData.js';

const IGNITE_EXAMPLES = [
  'Paid Media',
  'SEO',
  'Earned Media',
  'CRO',
  'Analytics',
  'Attribution',
  'Local Marketing',
  'Strategy',
  'Playbooks',
  'Heuristics',
  'Benchmarks',
  'Experience',
];

const ACME_EXAMPLES = [
  'Business',
  'Goals',
  'People',
  'Performance',
  'Campaigns',
  'Markets',
  'Meetings',
  'Decisions',
  'History',
  'Operations',
  'Conversations',
];

function V2AgentDemo() {
  const agent = useAgent();
  const state = useAgentState(agent);
  const lastUser = [...state.messages].reverse().find((message) => message.role === 'user')?.content;
  const matched = matchDemoQuestion(lastUser);
  const context = matched?.context ?? DEFAULT_CONTEXT_USED;

  const ask = (text: string) => {
    agent.open();
    void agent.sendMessage(text);
  };

  return (
    <section className="card card-callout v2-demo">
      <div className="twin-status">
        <span className="twin-status-dot" aria-hidden="true" />
        <div>
          <strong>Acme Home Services</strong>
          <span>Digital Twin Connected</span>
        </div>
      </div>
      <h2>Ask the existing assistant</h2>
      <p className="prose">
        Same Vapi widget as every other tab — chat or mic, bottom-right. On this tab it reads Ignite expertise
        plus Acme context via <code>search_knowledge</code>. Click a prompt to send it.
      </p>
      <ul className="twin-prompts">
        {DEMO_QUESTIONS.map((question) => (
          <li key={question.id}>
            <button
              type="button"
              className={matched?.id === question.id ? 'twin-prompt twin-prompt-active' : 'twin-prompt'}
              onClick={() => ask(question.text)}
            >
              {question.text}
            </button>
          </li>
        ))}
      </ul>
      <div className="context-used">
        <h3>Context used</h3>
        <p className="context-used-note">
          {matched
            ? 'Mapped to the question you just asked — demo-safe attribution, not a live tracer.'
            : 'Example mix for the connected-intelligence path. Ask a prompt to update this panel.'}
        </p>
        <div className="context-used-grid">
          <div>
            <span className="context-used-label">Ignite expertise</span>
            <ul>
              {context.ignite.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <span className="context-used-label">Acme knowledge</span>
            <ul>
              {context.acme.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
        <p className="context-used-signals">{context.signals} knowledge relationships</p>
      </div>
    </section>
  );
}

export function V2Harvest() {
  return (
    <main className="content">
      <p className="v2-eyebrow">V2 · Digital Twin Intelligence</p>
      <h1>Your best people. Every client. Every conversation.</h1>
      <p className="blurb">
        Turn Ignite&apos;s institutional expertise into a digital twin, connect it to everything known about each
        client, and make that intelligence available in every conversation.
      </p>

      <section className="card card-callout">
        <h2>The capability</h2>
        <div className="twin-equation" aria-label="Ignite expertise plus client context equals connected intelligence">
          <div className="twin-eq-term">
            <strong>Ignite expertise</strong>
            <span>How senior strategists think</span>
          </div>
          <span className="twin-eq-op" aria-hidden="true">
            +
          </span>
          <div className="twin-eq-term">
            <strong>Client context</strong>
            <span>What we know about this account</span>
          </div>
          <span className="twin-eq-op" aria-hidden="true">
            =
          </span>
          <div className="twin-eq-term twin-eq-result">
            <strong>Connected intelligence</strong>
            <span>Advice grounded in both</span>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Two types of intelligence</h2>
        <div className="harvest-split">
          <div className="harvest-panel harvest-panel-live">
            <span className="phase-badge phase-now">Ignite Digital Twin</span>
            <h3>How Ignite thinks</h3>
            <p className="prose">Not a document dump — a structured model of principles, playbooks, and judgment.</p>
            <ul className="twin-chip-row">
              {IGNITE_EXAMPLES.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="harvest-panel harvest-panel-acme">
            <span className="phase-badge phase-acme">Acme Digital Twin</span>
            <h3>Everything Ignite knows about Acme</h3>
            <p className="prose">Goals, people, performance, meetings, and the decisions already on the record.</p>
            <ul className="twin-chip-row">
              {ACME_EXAMPLES.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Ignite Digital Twin</h2>
        <p className="card-note">A digital representation of how Ignite&apos;s senior experts think. Hover or tap a node.</p>
        <TwinGraph
          variant="ignite"
          centerLines={['Ignite', 'Digital Twin']}
          caption="Expertise graph — principles sit behind every channel node."
          nodes={IGNITE_TWIN_NODES}
          showKnowledgeTypes
        />
      </section>

      <section className="card">
        <h2>Acme Client Digital Twin</h2>
        <p className="card-note">Everything Ignite knows about this client. Source: knowledge/acme/*.md.</p>
        <TwinGraph
          variant="acme"
          centerLines={['Acme', 'Home Services']}
          caption="Client graph — 32 locations · $185M · $1.1M/month paid · Ignite since March 2025."
          nodes={ACME_TWIN_NODES}
        />
      </section>

      <section className="card card-callout">
        <h2>Connected intelligence</h2>
        <p className="prose">
          Knowledge becomes valuable when it&apos;s connected. The agent does not just retrieve files — it links
          Ignite expertise to this client&apos;s goal, KPI, constraint, and next move.
        </p>
        <ConnectedIntelligence />
        <p className="harvest-footnote">
          Demo path is authored so the traversal is visible. Production would assemble the same shape from the
          orchestrator, not from a slide.
        </p>
      </section>

      <V2AgentDemo />

      <section className="card">
        <h2>How this scales</h2>
        <p className="prose">
          Vapi is the conversation layer. It is not the knowledge database. Today the orchestrator reads Markdown;
          later it reads a graph, vectors, and live systems — same agent, same widget.
        </p>
        <ProductionArchitecture />
        <p className="harvest-footnote">
          Near-term live lookup already exists: <code>query_rallio_account</code> on the Gateway. Same adapter
          pattern feeds the client twin over time.
        </p>
      </section>
    </main>
  );
}
