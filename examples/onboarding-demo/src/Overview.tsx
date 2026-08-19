export function Overview() {
  return (
    <main className="content content-wide">
      <h1>Overview</h1>
      <p className="blurb blurb-wide">
        AgentKit is a reusable layer on Vapi that drops a page-aware voice/chat support agent into any SaaS
        surface. Onboarding is the pilot; Rallio and EverConnect are next. Each product adopts it in about ten
        lines via one shared contract.
      </p>

      <section className="card">
        <h2>Why we built it</h2>
        <p className="prose">
          Clients stall during onboarding when they cannot find things — a Google Ads Customer ID, GA4 access,
          the right billing contact. The agent answers <strong>what</strong>, <strong>why</strong>, and{' '}
          <strong>where</strong> in the context of the page they are on, and escalates to a human when needed.
        </p>
        <p className="prose">
          Rather than rebuild the integration for every product, we built it once: one contract, one Gateway, one
          knowledge base — reused everywhere.
        </p>
      </section>

      <section className="card">
        <h2>Three pieces</h2>
        <ul className="piece-list">
          <li>
            <strong><code>@ignite/agent-sdk</code></strong> — the drop-in chat widget this demo mounts. Your host
            app maps its router and session to the contract and renders the widget.
          </li>
          <li>
            <strong>Agent Gateway</strong> — a self-hostable service that holds the Vapi key, runs server tools,
            and proxies chat. The browser never talks to Vapi directly.
          </li>
          <li>
            <strong><code>@ignite/agent-contract</code></strong> — the shared <code>PageContext</code> shape and
            tool schemas so the SDK and Gateway cannot drift.
          </li>
        </ul>
      </section>

      <section className="card">
        <h2>How data feeds the agent</h2>
        <ol className="feed-list">
          <li>
            <strong>Page-context snapshot</strong> — templated into the system prompt at chat start (product, page,
            flow step, role).
          </li>
          <li>
            <strong>Live context delta</strong> — pushed when navigation changes. Switching tabs in this demo updates
            what the agent knows on the next turn.
          </li>
          <li>
            <strong><code>search_knowledge</code></strong> — searches a curated markdown knowledge base (~37 entries
            across Paid Media, Socius, and Earned) with reference links for access/how-to questions.
          </li>
          <li>
            <strong><code>get_context</code></strong> — returns the current page context the host supplied (step,
            role, plan when provided). Cross-system billing and account data will come later via the harvesting layer.
          </li>
          <li>
            <strong><code>escalate_to_human</code></strong> — hands off to a person (Slack today) with the transcript
            and full <code>PageContext</code>.
          </li>
        </ol>
      </section>

      <section className="card card-muted">
        <h2>Architecture</h2>
        <div className="arch-diagram" aria-label="Browser to Vapi architecture">
          <div className="arch-row">
            <div className="arch-box">Browser<br /><span>host SaaS app</span></div>
            <div className="arch-arrow" aria-hidden="true">→</div>
            <div className="arch-box arch-accent">@ignite/agent-sdk<br /><span>widget + PageContext</span></div>
            <div className="arch-arrow" aria-hidden="true">→</div>
            <div className="arch-box arch-gateway">Agent Gateway<br /><span>chat proxy + tools</span></div>
            <div className="arch-arrow" aria-hidden="true">→</div>
            <div className="arch-box">Vapi<br /><span>assistant + LLM</span></div>
          </div>
          <div className="arch-tools">
            <div className="arch-tool">search_knowledge<br /><span>markdown KB</span></div>
            <div className="arch-tool">get_context<br /><span>page + account</span></div>
            <div className="arch-tool">escalate_to_human<br /><span>Slack hand-off</span></div>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Where it is today</h2>
        <p className="prose">
          This is the <strong>crawl</strong> phase: chat only (voice later, same assistant). Chat is Gateway-proxied
          so no Vapi key reaches the browser. Run keyless in mock mode for local demos, or point at a real Vapi
          assistant when you are ready to go live.
        </p>
      </section>

      <section className="card card-callout">
        <h2>Try it</h2>
        <p className="prose">
          Open the chat launcher in the bottom-right corner — it stays available on every tab. Ask{' '}
          <em>"How do I find my Google Ads Customer ID?"</em> from anywhere, or switch to{' '}
          <strong>Example page</strong>, change steps, and ask <em>"What step am I on?"</em> to see live context
          deltas in action.
        </p>
      </section>
    </main>
  );
}
