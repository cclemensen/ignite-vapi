export function Overview() {
  return (
    <main className="content">
      <h1>Why we built AgentKit</h1>
      <p className="blurb">
        Ignite runs several platforms — onboarding, Rallio, EverConnect, and more — each with its own UI,
        data, and support patterns. We built AgentKit so we can think holistically about one voice and chat
        layer that sits on top of any of them, instead of rebuilding a point solution every time.
      </p>

      <section className="card">
        <h2>The idea</h2>
        <p className="prose">
          One reusable agent that knows <strong>where the user is</strong> in whatever product they are in,
          answers in context, and escalates when it should. Onboarding is the pilot in this demo; the same
          contract and Gateway work for Rallio, EverConnect, or the next surface — each host sends{' '}
          <code>pageContent</code> from its own app and keeps control of identity and data boundaries.
        </p>
        <p className="prose">
          That lets us standardize how clients get help across Ignite: same widget patterns, same server-tool
          model, same escalation path — while each platform still owns its routes, CMS, and backend systems.
        </p>
      </section>

      <section className="card">
        <h2>What problem it solves</h2>
        <p className="prose">
          Clients stall when they cannot find things — a Google Ads Customer ID, GA4 access, the right billing
          contact — and support tickets repeat the same “where do I click?” work. A page-aware agent answers{' '}
          <strong>what</strong>, <strong>why</strong>, and <strong>where</strong> on the screen they are already
          looking at, then hands off to a person with full context when needed.
        </p>
      </section>

      <section className="card">
        <h2>Three pieces (build once, adopt everywhere)</h2>
        <ul className="piece-list">
          <li>
            <strong><code>@ignite/agent-sdk</code></strong> — drop-in voice + chat widget. The host maps its
            router and session to the contract and renders the widget.
          </li>
          <li>
            <strong>Agent Gateway</strong> — self-hostable service that holds Vapi keys, runs server tools, and
            proxies chat/voice. Secrets never reach the browser.
          </li>
          <li>
            <strong><code>@ignite/agent-contract</code></strong> — shared <code>PageContext</code> and tool
            schemas so SDK and Gateway stay aligned across every Ignite product.
          </li>
        </ul>
      </section>

      <section className="card">
        <h2>How context reaches the agent</h2>
        <ol className="feed-list">
          <li>
            <strong>Page snapshot</strong> — product, page, flow step, and role templated into the system prompt
            at session start.
          </li>
          <li>
            <strong>Live context delta</strong> — when the user navigates (switch tabs in this demo), the next
            turn carries what changed.
          </li>
          <li>
            <strong><code>pageContent</code></strong> — the host sends what the user actually sees (copy,
            headings, checklists). Primary source for page questions — not a parallel markdown KB per route.
          </li>
          <li>
            <strong><code>search_knowledge</code></strong> — shared onboarding how-tos only (Google Ads CID,
            GA4 access, etc.).
          </li>
          <li>
            <strong><code>get_context</code></strong> — authoritative page metadata, <code>pageContent</code>,
            and whitelisted <code>state</code>; cross-system data via server tools / harvest.
          </li>
          <li>
            <strong><code>escalate_to_human</code></strong> — hand-off with transcript and full{' '}
            <code>PageContext</code> (mock team inbox in this demo).
          </li>
        </ol>
      </section>

      <section className="card">
        <h2>Phased rollout</h2>
        <p className="prose">
          <strong>
            <a className="inline-link" href="#v1">
              V1 — MVP →
            </a>
          </strong>{' '}
          — page-aware chat and voice on onboarding, SDK + Gateway + contract, core server tools, demo deploy.
        </p>
        <p className="prose">
          <strong>
            <a className="inline-link" href="#v2">
              V2 — Full client context →
            </a>
          </strong>{' '}
          — cross-system client data (Rallio live lookups now; unified record, CRM, billing, transcripts later).
        </p>
        <p className="prose">
          Same widget and Gateway for every phase — each Ignite platform adopts by sending{' '}
          <code>pageContent</code> and wiring host auth.
        </p>
      </section>

      <section className="card card-muted">
        <h2>Architecture</h2>
        <div className="arch-diagram" aria-label="Browser to Vapi architecture">
          <div className="arch-row">
            <div className="arch-box">Any Ignite platform<br /><span>onboarding · rallio · …</span></div>
            <div className="arch-arrow" aria-hidden="true">→</div>
            <div className="arch-box arch-accent">@ignite/agent-sdk<br /><span>widget + PageContext</span></div>
            <div className="arch-arrow" aria-hidden="true">→</div>
            <div className="arch-box arch-gateway">Agent Gateway<br /><span>chat + voice + tools</span></div>
            <div className="arch-arrow" aria-hidden="true">→</div>
            <div className="arch-box">Vapi<br /><span>assistant + LLM</span></div>
          </div>
          <div className="arch-tools">
            <div className="arch-tool">pageContent<br /><span>host page copy</span></div>
            <div className="arch-tool">search_knowledge<br /><span>shared how-tos</span></div>
            <div className="arch-tool">get_context<br /><span>page + state</span></div>
            <div className="arch-tool">escalate_to_human<br /><span>team hand-off</span></div>
          </div>
        </div>
      </section>

      <section className="card card-callout">
        <h2>Try it</h2>
        <p className="prose">
          Open the chat launcher in the bottom-right — it follows you on every tab. Ask{' '}
          <em>&ldquo;How do I find my Google Ads Customer ID?&rdquo;</em> from anywhere, or open{' '}
          <strong>Example page</strong>, walk through Package → Review → Contract → Confirmation, and ask{' '}
          <em>&ldquo;What&apos;s left on this step?&rdquo;</em> on each screen to see page-aware answers and
          live context deltas.
        </p>
      </section>
    </main>
  );
}
