export function V2Harvest() {
  return (
    <main className="content content-wide">
      <p className="v2-eyebrow">V2 architecture</p>
      <h1>Harvest agent</h1>
      <p className="blurb blurb-wide">
        How the support assistant gets client context beyond the current page — for stakeholder reviews,
        franchise onboarding, and eventually every Ignite surface. Two layers: the <strong>conversational agent</strong>{' '}
        (voice/chat you talk to) and the <strong>harvest layer</strong> (background data plumbing it reads from).
      </p>

      <section className="card card-callout">
        <h2>At a glance</h2>
        <p className="prose">
          It is <strong>not</strong> a separate bot running 24/7 tailing each customer in real time. It is a{' '}
          <strong>data layer</strong>: near-term, live lookups when the assistant needs them; long-term, a scheduled
          job that refreshes a unified client record the same assistant reads.
        </p>
      </section>

      <section className="card">
        <h2>Two systems, one interface</h2>
        <div className="harvest-split">
          <div className="harvest-panel harvest-panel-live">
            <span className="phase-badge phase-now">Real-time · conversation</span>
            <h3>What you speak to</h3>
            <p className="prose">
              Vapi assistant + AgentKit Gateway. A franchise owner (or internal reviewer) opens onboarding,
              uses chat or voice, and asks questions. The model calls Gateway <strong>server tools</strong> when
              it needs more than the visible page.
            </p>
            <ul className="harvest-mini-list">
              <li>Triggered per question / per call</li>
              <li>Identity from host JWT (<code>accountId</code>, role)</li>
              <li>Never trusts what the user claims about who they are</li>
            </ul>
          </div>
          <div className="harvest-panel harvest-panel-batch">
            <span className="phase-badge phase-later">Background · harvest</span>
            <h3>What fills the record</h3>
            <p className="prose">
              A <strong>harvesting orchestrator</strong> (cron or queue worker) calls the same{' '}
              <code>PlatformAdapter</code> plugins on a schedule and writes a <strong>Unified Client Record</strong>{' '}
              — refreshed periodically, not streamed in real time.
            </p>
            <ul className="harvest-mini-list">
              <li>Keyed by <code>unifying_client_id</code></li>
              <li>Per-field provenance (source + fetchedAt)</li>
              <li>Synthesis step → health / risk summary for the agent</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Near-term — live Rallio <span className="status-pill status-built">built</span></h2>
        <p className="prose">
          <code>query_rallio_account</code> is read-only: answer questions about Rallio setup, never write. Rallio
          already shares an account key with onboarding, so no new identity mapping is required for this platform.
        </p>
        <div className="harvest-flow" aria-label="Near-term Rallio lookup flow">
          <div className="harvest-flow-step">
            <strong>User asks</strong>
            <span>&ldquo;What&apos;s my Rallio setup?&rdquo;</span>
          </div>
          <div className="harvest-flow-arrow" aria-hidden="true">↓</div>
          <div className="harvest-flow-step">
            <strong>Vapi → Gateway tool</strong>
            <span><code>POST /v1/tools/query_rallio_account</code></span>
          </div>
          <div className="harvest-flow-arrow" aria-hidden="true">↓</div>
          <div className="harvest-flow-step">
            <strong>Session identity</strong>
            <span><code>accountId</code> from verified host JWT</span>
          </div>
          <div className="harvest-flow-arrow" aria-hidden="true">↓</div>
          <div className="harvest-flow-step harvest-flow-accent">
            <strong>Rallio adapter</strong>
            <span>GET Rallio API · ~5 min in-memory cache per account</span>
          </div>
          <div className="harvest-flow-arrow" aria-hidden="true">↓</div>
          <div className="harvest-flow-step">
            <strong>Assistant answers</strong>
            <span>JSON fields returned to the model</span>
          </div>
        </div>
        <p className="prose harvest-footnote">
          No durable customer log yet — stateless across sessions. Each tool call means &ldquo;what does Rallio say
          right now?&rdquo;
        </p>
      </section>

      <section className="card">
        <h2>Long-term — unified client record <span className="status-pill status-planned">planned</span></h2>
        <p className="prose">
          Salesforce, Stripe, EverConnect, and 33 Mile Radius do not share one key like Rallio. Long-term adds identity
          resolution, then materializes one record per client.
        </p>
        <div className="harvest-flow harvest-flow-compact" aria-label="Long-term harvest flow">
          <div className="harvest-flow-step">
            <strong>client_id_map</strong>
            <span>
              <code>unifying_client_id</code> → rallio_id, salesforce_id, stripe_id, …
            </span>
          </div>
          <div className="harvest-flow-arrow" aria-hidden="true">↓</div>
          <div className="harvest-flow-step">
            <strong>Harvest orchestrator</strong>
            <span>Scheduled / event-driven · calls every registered adapter</span>
          </div>
          <div className="harvest-flow-arrow" aria-hidden="true">↓</div>
          <div className="harvest-flow-step harvest-flow-accent">
            <strong>Unified Client Record</strong>
            <span>DB / warehouse · value + source + fetchedAt per field</span>
          </div>
          <div className="harvest-flow-arrow" aria-hidden="true">↓</div>
          <div className="harvest-flow-step">
            <strong>Synthesis layer</strong>
            <span>Health signals, outstanding items, cross-session narrative</span>
          </div>
          <div className="harvest-flow-arrow" aria-hidden="true">↓</div>
          <div className="harvest-flow-step">
            <strong>get_context graduates</strong>
            <span>Reads synthesized record; live tools remain for fresher reads</span>
          </div>
        </div>
        <p className="prose">
          <strong>Call transcripts</strong> join as the next harvested source once voice/chat history is stored
          (webhooks → warehouse → transcript adapter).
        </p>
      </section>

      <section className="card">
        <h2>Myth vs reality</h2>
        <table className="harvest-table">
          <thead>
            <tr>
              <th scope="col">Question</th>
              <th scope="col">Answer</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Self-running agent per client?</td>
              <td>
                <strong>Partially.</strong> A background worker refreshes records; the chat/voice agent stays
                reactive.
              </td>
            </tr>
            <tr>
              <td>Real-time log of everything?</td>
              <td>
                <strong>No.</strong> Periodic materialization + provenance; live tools when freshness matters.
              </td>
            </tr>
            <tr>
              <td>One client ID everywhere?</td>
              <td>
                <strong>Long-term:</strong> <code>unifying_client_id</code> + per-platform IDs in{' '}
                <code>client_id_map</code>.
              </td>
            </tr>
            <tr>
              <td>Cross-session &ldquo;memory&rdquo;?</td>
              <td>
                <strong>Long-term:</strong> reading the unified record + synthesis — not a separate memory store.
              </td>
            </tr>
            <tr>
              <td>Is near-term Rallio throwaway?</td>
              <td>
                <strong>No.</strong> Same <code>PlatformAdapter</code> interface the orchestrator reuses later.
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Build sequence</h2>
        <ol className="build-sequence">
          <li className="build-done">
            <strong>Now</strong> — <code>PlatformAdapter</code> + Rallio + <code>query_rallio_account</code> (live,
            read-only)
          </li>
          <li>
            <strong>Next platform</strong> — repeat adapter pattern (likely Salesforce as CRM anchor)
          </li>
          <li>
            <strong>2+ platforms without shared key</strong> — <code>client_id_map</code> identity resolution
          </li>
          <li>
            <strong>Several adapters</strong> — orchestrator + Unified Client Record + provenance
          </li>
          <li>
            <strong>Record has history</strong> — synthesis layer; <code>get_context</code> reads from it
          </li>
          <li>
            <strong>Voice landed</strong> — call transcripts as another adapter
          </li>
        </ol>
        <p className="prose harvest-footnote">
          Full spec: <code>HARVEST-AGENT-STRATEGY.md</code> in the repo root.
        </p>
      </section>

      <section className="card card-muted">
        <h2>PlatformAdapter (the through-line)</h2>
        <pre className="harvest-code">{`interface PlatformAdapter {
  platform: string;                 // 'rallio', later 'salesforce', …
  fetchClientData(clientRef: string): Promise<{
    fields: Record<string, unknown>;
    fetchedAt: string;              // ISO — provenance starts here
    source: string;
  }>;
}`}</pre>
        <p className="prose">
          Near-term: Gateway invokes the adapter on each tool call. Long-term: the orchestrator invokes the{' '}
          <em>same</em> adapters on a schedule and persists the output.
        </p>
      </section>

      <section className="card card-callout">
        <h2>Try it in the demo</h2>
        <p className="prose">
          Open the assistant (chat or <strong>mic</strong> on any tab) and ask:
        </p>
        <ul className="piece-list">
          <li>
            <em>&ldquo;How does the harvest agent work?&rdquo;</em> — architecture from pageContent on this tab
          </li>
          <li>
            <em>&ldquo;What&apos;s in my Rallio account?&rdquo;</em> — triggers live{' '}
            <code>query_rallio_account</code> (demo account from session)
          </li>
          <li>
            On <strong>Example page</strong>, walk onboarding steps and ask step-specific questions — page context +
            tools together
          </li>
        </ul>
      </section>
    </main>
  );
}
