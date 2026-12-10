import { useMemo, useState } from 'react';
import { Callout } from './common';

/*
 * Check boxes for the districts of a Divisional Officer (Sarthi's MultiSelectList): a search box narrows the list; "Select
 * all" / "Select none" act on the rows on screen. A district can carry a note (who has it now); one that another officer has
 * is offered disabled, but a saved one can always be unticked. Saved districts no longer offered stay ticked as "(inactive)".
 */
export interface DistrictOption {
  id: string;
  label: string;
  sub?: string | null;
  note?: string | null;
  disabled?: boolean;
  inactive?: boolean;
}

export default function DistrictPicker({
  id,
  label,
  options,
  saved = [],
  value,
  onChange,
  loading,
  error,
  onRetry,
  fieldError,
  disabled,
}: {
  id: string;
  label: string;
  options: DistrictOption[];
  saved?: DistrictOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  fieldError?: string;
  disabled?: boolean;
}) {
  const [term, setTerm] = useState('');
  const all = useMemo(() => {
    const offered = new Set(options.map((o) => o.id));
    return [...options, ...saved.filter((s) => !offered.has(s.id)).map((s) => ({ ...s, inactive: true }))];
  }, [options, saved]);
  const needle = term.trim().toLowerCase();
  const visible = needle ? all.filter((o) => [o.label, o.sub ?? ''].some((t) => t.toLowerCase().includes(needle))) : all;
  const selected = new Set(value);
  const selectable = (o: DistrictOption) => (!o.inactive && !o.disabled) || selected.has(o.id);
  const toggle = (o: DistrictOption) => {
    if (disabled || !selectable(o)) return;
    onChange(selected.has(o.id) ? value.filter((v) => v !== o.id) : [...value, o.id]);
  };
  const activeCount = all.filter((o) => !o.inactive && !o.disabled).length;

  return (
    <fieldset className="field oa-picker" aria-describedby={fieldError ? `${id}-error` : undefined} disabled={disabled}>
      <legend id={`${id}-label`}>{label}</legend>
      {error ? (
        <Callout tone="err" title="Could not load the districts. ">
          {error}{' '}
          {onRetry ? (
            <button type="button" className="btn ghost sm" onClick={onRetry}>
              Retry
            </button>
          ) : null}
        </Callout>
      ) : loading ? (
        <p className="muted" aria-live="polite">
          Loading districts…
        </p>
      ) : !all.length ? (
        <p className="muted">No active districts in the District Master.</p>
      ) : (
        <>
          <div className="row">
            <input
              className="inp"
              type="search"
              placeholder="Search districts"
              aria-label={`Search ${label.toLowerCase()}`}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              style={{ maxWidth: 280 }}
            />
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => onChange([...value, ...visible.filter((o) => !o.inactive && !o.disabled && !selected.has(o.id)).map((o) => o.id)])}
            >
              Select all
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                const drop = new Set(visible.map((o) => o.id));
                onChange(value.filter((v) => !drop.has(v)));
              }}
            >
              Select none
            </button>
            <span className="muted fs13" aria-live="polite">
              {value.length} of {activeCount} districts selected
            </span>
          </div>
          {visible.length ? (
            <div className="centre-picks">
              {visible.map((o) => (
                <label key={o.id} className="check">
                  <input type="checkbox" checked={selected.has(o.id)} disabled={!selectable(o)} onChange={() => toggle(o)} /> {o.label}
                  {o.inactive ? <span className="hint"> (inactive)</span> : null}
                  {o.sub ? <span className="hint"> ({o.sub})</span> : null}
                  {o.note ? <span className="hint"> · {o.note}</span> : null}
                </label>
              ))}
            </div>
          ) : (
            <p className="muted">No districts match “{term.trim()}”.</p>
          )}
        </>
      )}
      {fieldError ? (
        <span className="err" role="alert" id={`${id}-error`}>
          {fieldError}
        </span>
      ) : null}
    </fieldset>
  );
}
