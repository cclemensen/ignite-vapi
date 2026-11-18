import {
  KNOWN_BRAND_IDS,
  SERVICE_OPTIONS,
  SIMULATED_PRESETS,
  cloneProfile,
  type ServiceId,
  type SimulatedProfile,
} from './simulatedProfiles.js';

const BRAND_LABELS: Record<string, string> = {
  'five-star-rated': 'Five Star Rated',
  'best-pick-reports': 'Best Pick Reports',
  'ignite-visibility': 'Ignite Visibility',
  socius: 'Socius',
  'legacy-market-hardware': 'Market Hardware',
  'legacy-jimmy-marketing': 'Jimmy Marketing',
  'legacy-qiigo': 'Qiigo',
};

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
}: DeveloperPanelProps) {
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
              {KNOWN_BRAND_IDS.map((id) => (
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
                  <span>{BRAND_LABELS[id] ?? id}</span>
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
                        services: toggleListValue(draft.services, id) as ServiceId[],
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
