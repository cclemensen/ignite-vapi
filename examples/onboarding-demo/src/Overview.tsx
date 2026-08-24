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
          Rather than rebuild the integration for every product, we built it once: one contract, one Gateway — each
          host app sends <code>pageContent</code> from its own route/CMS so the agent knows what's on screen.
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
            <strong><code>pageContent</code></strong> — the host app sends what the user sees on screen (copy,
            headings, checklists) each turn. This is the primary source for page questions — no parallel markdown
            corpus per route.
          </li>
          <li>
            <strong><code>search_knowledge</code></strong> — onboarding data-element how-tos only (Google Ads CID,
            GA4 access, etc.) — a small shared reference, not per-page site content.
          </li>
          <li>
            <strong><code>get_context</code></strong> — returns page metadata, <code>pageContent</code>, and
            whitelisted <code>state</code>. Cross-system billing and account data come via server tools / harvest.
          </li>
          <li>
            <strong><code>escalate_to_human</code></strong> — hands off to a person with the transcript (mock team inbox in the demo)
            and full <code>PageContext</code>.
          </li>
        </ol>
      </section>

      <section className="card">
        <h2>V2 — harvest agent</h2>
        <p className="prose">
          Beyond page context: live Rallio lookups today, unified client record across Salesforce, Stripe,
          EverConnect, and call transcripts tomorrow — one <code>PlatformAdapter</code> interface for both.
        </p>
        <p className="prose">
          <a className="inline-link" href="#v2">
            Open the V2 Harvest tab →
          </a>{' '}
          for the full architecture walkthrough (near-term vs long-term, myth vs reality, build sequence).
        </p>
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
            <div className="arch-tool">pageContent<br /><span>host page copy</span></div>
            <div className="arch-tool">search_knowledge<br /><span>data-element how-tos</span></div>
            <div className="arch-tool">get_context<br /><span>page + state</span></div>
            <div className="arch-tool">escalate_to_human<br /><span>Team hand-off</span></div>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Where it is today</h2>
        <p className="prose">
          This is the <strong>crawl</strong> phase: chat and voice on the same assistant (Gateway-proxied chat;
          voice via scoped Vapi token + Gateway proxy). Run keyless in mock mode for local demos, or point at a real
          Vapi assistant when you are ready to go live.
        </p>
      </section>

      <section className="card card-callout">
        <h2>Try it</h2>
        <p className="prose">
          Open the chat launcher in the bottom-right corner — it stays available on every tab. Ask{' '}
          <em>"How do I find my Google Ads Customer ID?"</em> from anywhere, or switch to{' '}
          <strong>Example page</strong>, walk through Package → Review → Contract → Confirmation, and ask{' '}
          <em>&ldquo;What&apos;s left on this step?&rdquo;</em> on each screen to see page-aware answers and live
          context deltas.
        </p>
      </section>
    </main>
  );
}
