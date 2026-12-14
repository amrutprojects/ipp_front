import { useRef, useState } from 'react';
import { ApiError } from '../../api';
import { Notice } from '../../components/ui';

/* The files a page offers: an Excel workbook, a PDF of the list (a table), a PDF with each record's details. */
type Kind = 'excel' | 'pdfList' | 'pdfDetails';
const LABEL: Record<Kind, string> = { excel: 'Export to Excel', pdfList: 'Export PDF (list)', pdfDetails: 'Export PDF (details)' };
const FORMAT: Record<Kind, 'Excel' | 'PDF'> = { excel: 'Excel', pdfList: 'PDF', pdfDetails: 'PDF' };
const ORDER: Kind[] = ['excel', 'pdfList', 'pdfDetails'];

interface Exports {
  /* What is exported, as the error says it: "the students" → "Could not export the students to PDF." */
  what: string;
  /* Each download (downloadFile with the page's filters, search and order, never its page); none = no such button. */
  excel?: () => Promise<void>;
  pdfList?: () => Promise<void>;
  pdfDetails?: () => Promise<void>;
  /* Why the list cannot be exported now (e.g. a wrong date range), told instead of asking the server; '' = fine. */
  check?: () => string;
}

/*
 * The export buttons of a page, side by side in this order: Export to Excel, Export PDF (list), Export PDF (details), each
 * only when the page gives its download. The server builds every file and checks the login; the page only downloads it. One
 * export at a time: while a file is being made every button is disabled and the clicked one says so, and the ref stops a
 * second click before the buttons show they are busy. `buttons` go in the page's toolbar (they are its own children, no
 * wrapper), `problem` under it.
 */
export function useExports({ what, excel, pdfList, pdfDetails, check }: Exports) {
  const busy = useRef(false);
  const [running, setRunning] = useState<Kind | null>(null);
  const [error, setError] = useState('');
  const runs: Record<Kind, (() => Promise<void>) | undefined> = { excel, pdfList, pdfDetails };
  const start = (kind: Kind, run: () => Promise<void>) => {
    if (busy.current) return;
    const issue = check?.() ?? '';
    if (issue) {
      setError(issue);
      return;
    }
    busy.current = true;
    setRunning(kind);
    setError('');
    void run()
      /* The server's own reason (too many rows, a filter refused, the session ended, no connection); never its internals. */
      .catch((e: unknown) =>
        setError(e instanceof ApiError && e.status < 500 ? e.message : `Could not export ${what} to ${FORMAT[kind]}. Please try again.`),
      )
      .finally(() => {
        busy.current = false;
        setRunning(null);
      });
  };
  return {
    buttons: (
      <>
        {ORDER.map((kind) => {
          const run = runs[kind];
          return run ? (
            <button
              key={kind}
              type="button"
              className="btn sm"
              disabled={running !== null}
              aria-busy={running === kind}
              onClick={() => start(kind, run)}
            >
              {running === kind ? `Preparing ${FORMAT[kind]}…` : LABEL[kind]}
            </button>
          ) : null;
        })}
      </>
    ),
    problem: error ? <Notice tone="error">{error}</Notice> : null,
  };
}
