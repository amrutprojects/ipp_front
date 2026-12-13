import { useRef, useState } from 'react';
import { ApiError } from '../../../api';
import { Callout } from './common';

/*
 * "Export to Excel" of an officers' list: every row it shows over all its pages, with its filters, search and order (the
 * server checks the login and gives only what the list shows). One at a time: the ref stops a second click before the
 * button shows it is busy. `button` goes beside the filters, `problem` under them.
 */
export function useExcelExport(what: string, run: () => Promise<void>) {
  const busy = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const start = () => {
    if (busy.current) return;
    busy.current = true;
    setExporting(true);
    setError('');
    void run()
      /* The server's own reason (too many rows, a filter refused, no connection); never its internals. */
      .catch((e: unknown) => setError(e instanceof ApiError && e.status < 500 ? e.message : `Could not export ${what} to Excel. Please try again.`))
      .finally(() => {
        busy.current = false;
        setExporting(false);
      });
  };
  return {
    button: (
      <button type="button" className="btn sm" disabled={exporting} aria-busy={exporting} onClick={start}>
        {exporting ? 'Preparing Excel…' : 'Export to Excel'}
      </button>
    ),
    problem: error ? <Callout tone="err">{error}</Callout> : null,
  };
}
