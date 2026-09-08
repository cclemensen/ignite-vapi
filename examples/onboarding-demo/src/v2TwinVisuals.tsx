import { useMemo, useState } from 'react';
import {
  ACME_KNOWLEDGE_FILES,
  CONNECTED_STEPS,
  IGNITE_KNOWLEDGE_TYPES,
  type TwinNode,
} from './v2TwinData.js';

const CANVAS_W = 720;
const CANVAS_H = 400;
const CX = CANVAS_W / 2;
const CY = CANVAS_H / 2;
const RADIUS = 148;

function polar(index: number, count: number): { x: number; y: number } {
  const angle = ((-90 + (360 / count) * index) * Math.PI) / 180;
  return { x: CX + RADIUS * Math.cos(angle), y: CY + RADIUS * Math.sin(angle) };
}

interface TwinGraphProps {
  variant: 'ignite' | 'acme';
  centerLines: [string, string];
  caption: string;
  nodes: TwinNode[];
  showKnowledgeTypes?: boolean;
}

export function TwinGraph({ variant, centerLines, caption, nodes, showKnowledgeTypes }: TwinGraphProps) {
  const [activeId, setActiveId] = useState<string | null>(nodes[0]?.id ?? null);
  const active = nodes.find((n) => n.id === activeId) ?? nodes[0];
  const points = useMemo(() => nodes.map((_, i) => polar(i, nodes.length)), [nodes]);

  return (
    <div className={`twin-graph twin-graph-${variant}`}>
      <div className="twin-canvas" role="img" aria-label={caption}>
        <svg viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`} className="twin-edges" aria-hidden="true">
          {nodes.map((node, i) => {
            const p = points[i]!;
            return (
              <line
                key={node.id}
                x1={CX}
                y1={CY}
                x2={p.x}
                y2={p.y}
                data-peripheral={node.peripheral ? 'true' : 'false'}
                className={active?.id === node.id ? 'twin-edge twin-edge-active' : 'twin-edge'}
              />
            );
          })}
        </svg>
        <button type="button" className="twin-hub" style={{ left: '50%', top: '50%' }} onClick={() => setActiveId(null)}>
          <span>{centerLines[0]}</span>
          <span>{centerLines[1]}</span>
        </button>
        {nodes.map((node, i) => {
          const p = points[i]!;
          return (
            <button
              key={node.id}
              type="button"
              className={active?.id === node.id ? 'twin-spoke twin-spoke-active' : 'twin-spoke'}
              data-peripheral={node.peripheral ? 'true' : 'false'}
              style={{ left: `${(p.x / CANVAS_W) * 100}%`, top: `${(p.y / CANVAS_H) * 100}%` }}
              onClick={() => setActiveId(node.id)}
              onMouseEnter={() => setActiveId(node.id)}
            >
              {node.label}
            </button>
          );
        })}
      </div>
      <p className="twin-graph-caption">{caption}</p>
      {showKnowledgeTypes ? (
        <ul className="twin-type-row">
          {IGNITE_KNOWLEDGE_TYPES.map((type) => (
            <li key={type}>{type}</li>
          ))}
        </ul>
      ) : null}
      {active ? (
        <div className="twin-children" aria-live="polite">
          <strong>{active.label}</strong>
          <ul>
            {active.children.map((child) => (
              <li key={child.id}>{child.label}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function ConnectedIntelligence() {
  return (
    <div className="connected-path">
      {CONNECTED_STEPS.map((step, i) => (
        <div key={step.id} className="connected-step-wrap">
          <div className={`connected-step ${i === CONNECTED_STEPS.length - 1 ? 'connected-step-end' : ''}`}>
            <span className="connected-kind">{step.kind}</span>
            <strong>{step.title}</strong>
          </div>
          {step.relation ? (
            <div className="connected-rel" aria-hidden="true">
              <span>{step.relation}</span>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function ProductionArchitecture() {
  return (
    <>
      <div className="arch-diagram twin-arch" aria-label="Conversation stack">
        <div className="arch-row">
          <div className="arch-box">
            User
            <span>Voice / chat</span>
          </div>
        </div>
        <div className="arch-arrow">↓</div>
        <div className="arch-row">
          <div className="arch-box">
            Vapi
            <span>Conversation layer — not the knowledge store</span>
          </div>
        </div>
        <div className="arch-arrow">↓</div>
        <div className="arch-row">
          <div className="arch-box arch-accent">
            Agent / LLM
            <span>Reasons over assembled context</span>
          </div>
        </div>
        <div className="arch-arrow">↓</div>
        <div className="arch-row">
          <div className="arch-box arch-gateway">
            Context orchestrator
            <span>Retrieve → rank → connect → assemble</span>
          </div>
        </div>
        <div className="arch-arrow">↓</div>
        <div className="arch-row">
          <div className="arch-box arch-accent">
            Ignite Digital Twin
            <span>Expertise graph</span>
          </div>
          <div className="arch-box arch-accent">
            Client Digital Twin
            <span>Acme + every other client</span>
          </div>
        </div>
        <div className="arch-arrow">↓</div>
        <div className="arch-row">
          <div className="arch-box arch-accent">
            Context graph
            <span>Connected relationships</span>
          </div>
        </div>
      </div>

      <div className="harvest-split twin-source-split">
        <div className="harvest-panel harvest-panel-live">
          <span className="phase-badge phase-later">Today · demo</span>
          <h3>Markdown context</h3>
          <p className="prose">
            This demo loads a small corpus via <code>search_knowledge</code>. Not the production store.
          </p>
          <ul className="harvest-mini-list">
            {ACME_KNOWLEDGE_FILES.map((file) => (
              <li key={file}>
                <code>{file}</code>
              </li>
            ))}
          </ul>
        </div>
        <div className="harvest-panel harvest-panel-batch">
          <span className="phase-badge phase-later">Later · production</span>
          <h3>Knowledge layer</h3>
          <ul className="harvest-mini-list">
            <li>Graph database</li>
            <li>Vector retrieval</li>
            <li>Structured warehouse data</li>
            <li>Client systems / APIs</li>
          </ul>
        </div>
      </div>

      <div className="harvest-split">
        <div className="harvest-panel">
          <h3>Ignite sources</h3>
          <ul className="harvest-mini-list">
            <li>Expert interviews</li>
            <li>Playbooks &amp; frameworks</li>
            <li>Case studies &amp; benchmarks</li>
            <li>Historical decisions</li>
          </ul>
        </div>
        <div className="harvest-panel">
          <h3>Client sources</h3>
          <ul className="harvest-mini-list">
            <li>CRM · ads · analytics · call tracking</li>
            <li>Meeting transcripts · email</li>
            <li>Campaign &amp; performance history</li>
            <li>Live adapters (Rallio already built)</li>
          </ul>
        </div>
      </div>
    </>
  );
}
