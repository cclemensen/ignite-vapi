import type { PageContext } from '@ignite/agent-contract';
import { PAGES, TOTAL_STEPS, type DemoPage } from './pages.js';

interface ExamplePageProps {
  page: DemoPage;
  context: PageContext;
  events: string[];
  onNavigate: (route: string) => void;
}

function StepPreview({ page }: { page: DemoPage }) {
  const s = page.state;

  if (page.step === 'package') {
    const plans = ['Starter', 'Growth', 'Enterprise'];
    const selected = String(s.selectedPlan ?? 'Growth');
    return (
      <section className="card example-stage">
        <h2>Choose your plan</h2>
        <div className="plan-grid">
          {plans.map((plan) => (
            <div key={plan} className={plan === selected ? 'plan-card plan-card-selected' : 'plan-card'}>
              <strong>{plan}</strong>
              <span className="plan-meta">
                {plan === 'Starter' && '1–2 locations · core Paid Media'}
                {plan === 'Growth' && 'Up to 5 locations · Paid Media + Socius + Earned'}
                {plan === 'Enterprise' && 'Unlimited locations · full suite + dedicated CSM'}
              </span>
              {plan === selected ? <span className="plan-badge">Selected</span> : null}
            </div>
          ))}
        </div>
        <p className="stage-note">
          <strong>{String(s.selectedPlan)}</strong> · {String(s.monthlyPrice)}/mo · {String(s.locationsIncluded)}{' '}
          locations · {String(s.modules)}
        </p>
      </section>
    );
  }

  if (page.step === 'review-details') {
    return (
      <section className="card example-stage">
        <h2>Onboarding summary</h2>
        <dl className="review-grid">
          <div><dt>Business</dt><dd>{String(s.businessName)}</dd></div>
          <div><dt>Package</dt><dd>{String(s.plan)}</dd></div>
          <div><dt>Locations</dt><dd>{String(s.locations)}</dd></div>
          <div><dt>Services</dt><dd>{String(s.services)}</dd></div>
          <div><dt>Primary contact</dt><dd>{String(s.primaryContact)}</dd></div>
        </dl>
        <p className="stage-note">Looks good? Continue to generate your agreement.</p>
      </section>
    );
  }

  if (page.step === 'contract') {
    return (
      <section className="card example-stage">
        <h2>Agreement ready</h2>
        <div className="contract-box">
          <p>
            <strong>Ignite Visibility — Marketing Services Agreement</strong>
          </p>
          <ul className="contract-meta">
            <li>Term: {String(s.termMonths)} months</li>
            <li>Plan: Growth · 5 locations</li>
            <li>Status: {String(s.contractStatus).replace(/_/g, ' ')}</li>
            <li>Signer: {String(s.signerEmail)}</li>
          </ul>
          <button type="button" className="example-cta" disabled>
            Review &amp; sign (demo)
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="card example-stage example-stage-success">
      <h2>Welcome aboard</h2>
      <p className="success-lead">Your contract is signed. Activation starts soon.</p>
      <ul className="success-list">
        <li>
          <strong>Activation:</strong> {String(s.activationEta)}
        </li>
        <li>
          <strong>Next:</strong> {String(s.nextStep)}
        </li>
        <li>
          <strong>CSM outreach:</strong> {String(s.csmOutreach)}
        </li>
      </ul>
    </section>
  );
}

/** Interactive onboarding sandbox — step nav, sample data, PageContext + SDK events. */
export function ExamplePage({ page, context, events, onNavigate }: ExamplePageProps) {
  return (
    <div className="body">
      <nav className="steps">
        <p className="steps-label">Onboarding</p>
        {PAGES.map((item) => (
          <button
            key={item.route}
            type="button"
            className={item.route === page.route ? 'step step-active' : 'step'}
            onClick={() => onNavigate(item.route)}
          >
            <span className="step-number">{item.stepNumber}</span>
            <span>
              <strong>{item.shortTitle}</strong>
              <em>
                Step {item.stepNumber} of {TOTAL_STEPS} · {item.title}
              </em>
            </span>
          </button>
        ))}
        <p className="steps-hint">
          Switch steps mid-conversation — the agent gets a live context delta on the next turn.
        </p>
      </nav>

      <main className="content">
        <h1>{page.title}</h1>
        <p className="blurb">{page.blurb}</p>

        <StepPreview page={page} />

        <section className="card">
          <h2>What&apos;s left on this step</h2>
          <ul>
            {page.checklist.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="card card-callout">
          <h2>Try asking the agent</h2>
          <ul className="suggested-questions">
            {page.suggestedQuestions.map((q) => (
              <li key={q}>
                <em>&ldquo;{q}&rdquo;</em>
              </li>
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
            {events.map((line, index) => (
              <li key={`${index}-${line}`}>{line}</li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
