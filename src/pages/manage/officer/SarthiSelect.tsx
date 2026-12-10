import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

/*
 * Sarthi's dropdown with a search box (sarthi_admin components/ui/SearchableSelect), for the Batch filter in Sarthi's frame.
 * - The trigger looks like the other inputs; opening it puts focus in the search box.
 * - Typing filters by any part of the label, case-insensitively.
 * - Keyboard: Enter / Space / ArrowDown open; ArrowUp / ArrowDown move; Enter chooses; Escape closes and returns focus to
 *   the trigger. A press outside closes it.
 */
export default function SarthiSelect({
  id,
  label,
  options,
  value,
  onChange,
  placeholder = 'Select',
  searchPlaceholder = 'Search…',
}: {
  /* Id of the trigger button, so a <label htmlFor> focuses it. */
  id: string;
  /* Field name, read out for the search box and the list ("Search batch"). */
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);
  const matches = useMemo(() => {
    const t = term.trim().toLocaleLowerCase();
    return t ? options.filter((o) => o.label.toLocaleLowerCase().includes(t)) : options;
  }, [options, term]);

  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-opt-${i}`;

  const openList = () => {
    setTerm('');
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };
  const choose = (o: SelectOption) => {
    onChange(o.value);
    close(true);
  };

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  /* Keep the highlighted row in view while moving with the keyboard. */
  useEffect(() => {
    if (open) listRef.current?.querySelector(`#${CSS.escape(optionId(active))}`)?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, open]);

  function onTriggerKey(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openList();
    }
  }

  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!matches.length) return;
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + dir + matches.length) % matches.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = matches[active];
      if (o) choose(o);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Tab') {
      close(false);
    }
  }

  return (
    <div ref={rootRef} className="sa-sel">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className="inp sa-sel-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onTriggerKey}
      >
        <span className={selected ? 'sa-sel-value' : 'sa-sel-value muted'}>{selected ? selected.label : placeholder}</span>
        <svg className={open ? 'sa-sel-chev open' : 'sa-sel-chev'} width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9 18 6-6-6-6" />
        </svg>
      </button>

      {open ? (
        <div className="sa-sel-pop">
          <div className="sa-sel-search">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={searchRef}
              className="inp"
              role="combobox"
              aria-label={`Search ${label}`}
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={matches[active] ? optionId(active) : undefined}
              autoComplete="off"
              placeholder={searchPlaceholder}
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                setActive(0);
              }}
              onKeyDown={onSearchKey}
            />
          </div>
          <div ref={listRef} className="sa-sel-list" id={listId} role="listbox" aria-label={label}>
            {matches.length ? (
              matches.map((o, i) => (
                <div
                  key={o.value}
                  id={optionId(i)}
                  role="option"
                  aria-selected={o.value === value}
                  className={i === active ? 'sa-sel-opt active' : 'sa-sel-opt'}
                  onMouseEnter={() => setActive(i)}
                  /* Keep focus in the search box so its blur does not close the list before the click lands. */
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                >
                  {o.label}
                </div>
              ))
            ) : (
              <div className="sa-sel-none" role="status">
                Nothing matches “{term.trim()}”.
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
