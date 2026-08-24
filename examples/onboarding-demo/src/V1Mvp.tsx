export function V1Mvp() {
  return (
    <main className="content">
      <p className="v2-eyebrow">V1 · MVP</p>
      <h1>What ships first</h1>
      <p className="blurb">
        The minimum lovable product: a page-aware voice and chat agent on the onboarding pilot, with the SDK,
        Gateway, and contract built so the next Ignite platform is an adoption project — not a rewrite.
      </p>

      <section className="card card-callout">
        <h2>MVP in one sentence</h2>
        <p className="prose">
          Clients get contextual help on the screen they are on — chat or voice — with safe escalation; Ignite
          gets one integration pattern to repeat across products.
        </p>
      </section>

      <section className="card">
        <h2>User experience</h2>
        <ul className="piece-list">
          <li>
            <strong>Chat + voice</strong> — same assistant, launcher on every page; Gateway proxies Vapi so keys
            never hit the browser
          </li>
          <li>
            <strong>Page-aware Q&amp;A</strong> — host sends <code>pageContent</code> + <code>PageContext</code>;
            agent answers about what the user actually sees
          </li>
          <li>
            <strong>Live navigation</strong> — context delta on route/step change without restarting the
            conversation
          </li>
          <li>
            <strong>Escalation</strong> — <code>escalate_to_human</code> with transcript; demo uses mock team
            inbox for round-trip
          </li>
        </ul>
      </section>

      <section className="card">
        <h2>Technical deliverables</h2>
        <table className="harvest-table">
          <thead>
            <tr>
              <th scope="col">Piece</th>
              <th scope="col">MVP includes</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><code>@ignite/agent-sdk</code></td>
              <td>Widget, PageContextProvider, chat SSE, voice (Vapi web), escalation UI</td>
            </tr>
            <tr>
              <td>Agent Gateway</td>
              <td>Chat proxy, voice session + proxy, server tools, registry, webhooks, demo static UI</td>
            </tr>
            <tr>
              <td><code>@ignite/agent-contract</code></td>
              <td><code>PageContext</code>, tool schemas, variable flattening / deltas</td>
            </tr>
            <tr>
              <td>Server tools</td>
              <td>
                <code>get_context</code>, <code>search_knowledge</code>, <code>escalate_to_human</code>
              </td>
            </tr>
            <tr>
              <td>Knowledge</td>
              <td>Shared onboarding how-tos (data elements) — not a per-page markdown corpus</td>
            </tr>
            <tr>
              <td>Auth</td>
              <td>Host JWT verification; demo session mint at <code>/api/session</code></td>
            </tr>
            <tr>
              <td>Deploy</td>
              <td>Docker image, Render blueprint, health check, env-driven config</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Pilot product</h2>
        <p className="prose">
          <strong>Onboarding</strong> is the first host: registry entry, system prompt, and this demo’s Example
          page walkthrough (package → review → contract → confirmation). Proves the loop before Rallio or
          EverConnect adopt the same widget.
        </p>
      </section>

      <section className="card card-muted">
        <h2>Explicitly not in MVP</h2>
        <p className="prose">
          Deferred to{' '}
          <a className="inline-link" href="#v2">
            V2 — Full client context →
          </a>{' '}
          or later phases:
        </p>
        <ul className="piece-list">
          <li>Unified client record, harvest orchestrator, <code>client_id_map</code>, synthesis layer</li>
          <li>Live lookups across CRM, billing, Rallio, call transcripts (<code>query_rallio_account</code> is V2)</li>
          <li>Cross-session memory beyond in-chat history + Vapi thread chaining</li>
          <li>Production ticketing / live-agent queue integrations</li>
          <li>Write actions or UI automation from the agent</li>
          <li>Redis sessions for horizontal Gateway scale-out</li>
        </ul>
      </section>

      <section className="card card-callout">
        <h2>Try it</h2>
        <p className="prose">
          Everything on this tab is live in the demo. Open <strong>Example page</strong>, use chat or the mic, and
          ask step-specific questions — or ask{' '}
          <em>&ldquo;What&apos;s included in the MVP?&rdquo;</em> from this tab.
        </p>
      </section>
    </main>
  );
}
