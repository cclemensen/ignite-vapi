import type { PageContext } from '@ignite/agent-contract';
import { PAGES, TOTAL_STEPS, type DemoPage } from './pages.js';

interface ExamplePageProps {
  page: DemoPage;
  context: PageContext;
  events: string[];
  onNavigate: (route: string) => void;
}

/** Interactive onboarding sandbox — step nav, sample data, PageContext + SDK events. */
export function ExamplePage({ page, context, events, onNavigate }: ExamplePageProps) {
  return (
    <div className="body">
      <nav className="steps">
        <p className="steps-label">Setup</p>
        {PAGES.map((item) => (
          <button
            key={item.route}
            type="button"
            className={item.route === page.route ? 'step step-active' : 'step'}
            onClick={() => onNavigate(item.route)}
          >
            <span className="step-number">{item.stepNumber}</span>
            <span>
              <strong>{item.title}</strong>
              <em>
                Step {item.stepNumber} of {TOTAL_STEPS}
              </em>
            </span>
          </button>
        ))}
        <p className="steps-hint">
          Switch pages mid-conversation — the agent gets a live context delta on the next turn.
        </p>
      </nav>

      <main className="content">
        <h1>{page.title}</h1>
        <p className="blurb">{page.blurb}</p>

        <section className="card">
          <h2>What’s left on this step</h2>
          <ul>
            {page.checklist.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="card card-muted">
          <h2>PageContext sent to the Gateway</h2>
          <pre>{JSON.stringify(context, null, 2)}</pre>
        </section>

        <section className="card card-muted">
          <h2>SDK events</h2>
          {events.length === 0 ? <p className="empty">No events yet — open the chat and ask something.</p> : null}
          <ul className="events">
            {events.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
