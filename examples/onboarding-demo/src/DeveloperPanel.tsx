import {
  BRAND_OPTIONS,
  SERVICE_OPTIONS,
  SIMULATED_PRESETS,
  cloneProfile,
  type SimulatedProfile,
} from './simulatedProfiles.js';
import {
  KNOWLEDGE_SOURCES,
  knowledgeSourceIdFor,
  sourceStatus,
  statusLabel,
  type LoadedKnowledge,
} from './knowledgeSources.js';

interface DeveloperPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: SimulatedProfile;
  applied: SimulatedProfile;
  applying: boolean;
  onDraftChange: (next: SimulatedProfile) => void;
  onSelectPreset: (presetId: string) => void;
  onApply: () => void;
  onResetDraft: () => void;
  /** Applies the source's preset immediately (re-mints the session, resets chat). */
  onSelectKnowledgeSource: (sourceId: string) => void;
  loadedKnowledge: LoadedKnowledge | null;
}

function toggleListValue<T extends string>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/** Hidden-by-default testing controls — not part of the customer-facing Rallio UI. */
export function DeveloperPanel({
  open,
  onOpenChange,
  draft,
  applied,
  applying,
  onDraftChange,
  onSelectPreset,
  onApply,
  onResetDraft,
  onSelectKnowledgeSource,
  loadedKnowledge,
}: DeveloperPanelProps) {
  const activeSourceId = knowledgeSourceIdFor(applied.brands);
  const activeSource = KNOWLEDGE_SOURCES.find((source) => source.id === activeSourceId);
  const activeStatus = activeSource ? sourceStatus(activeSource, loadedKnowledge) : undefined;

  return (
    <div className="dev-panel-root">
      <button
        type="button"
        className="dev-panel-trigger"
        aria-expanded={open}
        aria-controls="rallio-dev-panel"
        title="Developer settings"
        onClick={() => onOpenChange(!open)}
      >
        <span className="dev-panel-trigger-icon" aria-hidden="true">
          ⚙
        </span>
        <span className="dev-panel-trigger-label">Developer</span>
      </button>

      {open ? (
        <aside id="rallio-dev-panel" className="dev-panel" aria-label="Developer testing panel">
          <header className="dev-panel-header">
            <div>
              <h2 className="dev-panel-title">Simulate Rallio login</h2>
              <p className="dev-panel-banner">Simulation — not production customer data</p>
            </div>
            <button type="button" className="dev-panel-close" onClick={() => onOpenChange(false)}>
              Close
            </button>
          </header>

          <label className="dev-panel-field dev-panel-kb">
            <span>Knowledge base</span>
            <select
              value={activeSourceId}
              disabled={applying}
              onChange={(event) => {
                if (event.target.value !== 'custom') onSelectKnowledgeSource(event.target.value);
              }}
            >
              {KNOWLEDGE_SOURCES.map((source) => {
                const { status } = sourceStatus(source, loadedKnowledge);
                return (
                  <option key={source.id} value={source.id}>
                    {source.label}
                    {status === 'not-loaded' ? ' — draft, not loaded' : status === 'partial' ? ' — partly loaded' : ''}
                  </option>
                );
              })}
              {activeSourceId === 'custom' ? <option value="custom">Custom brand mix (edited below)</option> : null}
            </select>
            <small className={`dev-panel-kb-status dev-panel-kb-${activeStatus?.status ?? 'unknown'}`}>
              {applying
                ? 'Switching…'
                : activeStatus
                  ? `${statusLabel(activeStatus.status, activeStatus.entries)} · switches instantly and resets the chat`
                  : 'Custom brand mix — use Apply below'}
            </small>
          </label>

          <label className="dev-panel-field">
            <span>Preset profile</span>
            <select
              value={SIMULATED_PRESETS.some((p) => p.presetId === draft.presetId) ? draft.presetId : 'custom'}
              onChange={(event) => {
                const value = event.target.value;
                if (value === 'custom') {
                  onDraftChange({ ...cloneProfile(draft), presetId: 'custom' });
                  return;
                }
                onSelectPreset(value);
              }}
            >
              {SIMULATED_PRESETS.map((preset) => (
                <option key={preset.presetId} value={preset.presetId}>
                  {preset.label}
                </option>
              ))}
              <option value="custom">Custom (edited)</option>
            </select>
          </label>

          <div className="dev-panel-grid">
            <label className="dev-panel-field">
              <span>Customer name</span>
              <input
                value={draft.name}
                onChange={(event) =>
                  onDraftChange({ ...draft, presetId: 'custom', name: event.target.value })
                }
              />
            </label>
            <label className="dev-panel-field">
              <span>Company</span>
              <input
                value={draft.company}
                onChange={(event) =>
                  onDraftChange({ ...draft, presetId: 'custom', company: event.target.value })
                }
              />
            </label>
            <label className="dev-panel-field">
              <span>Account ID</span>
              <input
                value={draft.accountId}
                onChange={(event) =>
                  onDraftChange({ ...draft, presetId: 'custom', accountId: event.target.value })
                }
                spellCheck={false}
              />
            </label>
            <label className="dev-panel-field">
              <span>Email</span>
              <input
                value={draft.email}
                onChange={(event) =>
                  onDraftChange({ ...draft, presetId: 'custom', email: event.target.value })
                }
              />
            </label>
            <label className="dev-panel-field dev-panel-field-wide">
              <span>Location</span>
              <input
                value={draft.location}
                onChange={(event) =>
                  onDraftChange({ ...draft, presetId: 'custom', location: event.target.value })
                }
              />
            </label>
          </div>

          <fieldset className="dev-panel-fieldset">
            <legend>Brand(s)</legend>
            <div className="dev-panel-checks">
              {BRAND_OPTIONS.map(({ id, label }) => (
                <label key={id} className="dev-panel-check">
                  <input
                    type="checkbox"
                    checked={draft.brands.includes(id)}
                    onChange={() =>
                      onDraftChange({
                        ...draft,
                        presetId: 'custom',
                        brands: toggleListValue(draft.brands, id),
                      })
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="dev-panel-fieldset">
            <legend>Purchased services</legend>
            <div className="dev-panel-checks">
              {SERVICE_OPTIONS.map(({ id, label }) => (
                <label key={id} className="dev-panel-check">
                  <input
                    type="checkbox"
                    checked={draft.services.includes(id)}
                    onChange={() =>
                      onDraftChange({
                        ...draft,
                        presetId: 'custom',
                        services: toggleListValue(draft.services, id),
                      })
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <p className="dev-panel-hint">
            Active: {applied.name || '—'}
            {applied.company ? ` · ${applied.company}` : ''} · {applied.accountId}
            {applied.brands.length ? ` · ${applied.brands.join(', ')}` : ' · no brand'}
          </p>

          <div className="dev-panel-actions">
            <button type="button" className="dev-panel-secondary" onClick={onResetDraft}>
              Reset form
            </button>
            <button type="button" className="dev-panel-primary" disabled={applying} onClick={onApply}>
              {applying ? 'Applying…' : 'Apply & reset chat'}
            </button>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
