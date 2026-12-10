import type { ReactNode } from 'react';
import type { PageMeta } from '../../../api';
import { useInSarthiFrame } from './SarthiFrame';

export interface ServerColumn<T> {
  key: string;
  label: string;
  /* Shown in the header instead of the label, e.g. a checkbox that selects the page. */
  header?: ReactNode;
  render: (row: T) => ReactNode;
  /* The API's sortBy value; when set, the header toggles the sorting. */
  sortKey?: string;
}

export interface ServerSort {
  sortBy: string;
  sortOrder: 'ASC' | 'DESC';
}

interface Props<T> {
  rows: T[];
  rowKey: (row: T) => string;
  columns: ServerColumn<T>[];
  meta?: PageMeta;
  page: number;
  onPage: (page: number) => void;
  sort?: ServerSort;
  onSort?: (sort: ServerSort) => void;
  fetching?: boolean;
  emptyText?: string;
  label: string;
}

/*
 * A list paged by the API (Sarthi's ServerTable): the API pages, searches, filters and sorts; this draws the page, the
 * headers that sort and the pager, in the panel's table style.
 */
export default function ServerTable<T>({ rows, rowKey, columns, meta, page, onPage, sort, onSort, fetching, emptyText = 'No records found', label }: Props<T>) {
  const pages = Math.max(meta?.totalPages ?? 1, 1);
  const sarthi = useInSarthiFrame();
  const toggle = (key: string) => onSort?.({ sortBy: key, sortOrder: sort?.sortBy === key && sort.sortOrder === 'ASC' ? 'DESC' : 'ASC' });
  return (
    <>
      <div className="tbl-wrap">
        <table className="tbl oa-tbl" aria-label={label} aria-busy={fetching || undefined}>
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sort && c.sortKey && sort.sortBy === c.sortKey ? (sort.sortOrder === 'ASC' ? 'ascending' : 'descending') : undefined}
                >
                  {c.header ? (
                    c.header
                  ) : c.sortKey && onSort ? (
                    <button type="button" className="oa-sort" onClick={() => toggle(c.sortKey!)}>
                      {c.label}
                      {sort?.sortBy === c.sortKey ? (sort.sortOrder === 'ASC' ? ' ▲' : ' ▼') : ''}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody style={fetching ? { opacity: 0.6 } : undefined}>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="center muted" style={{ padding: 28 }}>
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={rowKey(r)}>
                  {columns.map((c) => (
                    <td key={c.key}>{c.render(r)}</td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {meta && meta.total > 0 && sarthi ? (
        /* Sarthi's pager (components/tables/ServerTable): "Showing 1–25 of 67" and ‹ 1 / 3 ›. */
        <div className="sa-tbl-bot">
          <div className="info">
            Showing{' '}
            <b>
              {(page - 1) * meta.limit + 1}–{Math.min(meta.total, page * meta.limit)}
            </b>{' '}
            of <b>{meta.total}</b>
          </div>
          <div className="sa-pager" role="navigation" aria-label="Pagination">
            <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
              ‹
            </button>
            <button type="button" className="on" aria-current="page">
              {page} / {pages}
            </button>
            <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
              ›
            </button>
          </div>
        </div>
      ) : meta && meta.total > 0 ? (
        <div className="pager">
          <span className="muted">
            Showing{' '}
            <b>
              {(page - 1) * meta.limit + 1}–{Math.min(meta.total, page * meta.limit)}
            </b>{' '}
            of <b>{meta.total.toLocaleString('en-IN')}</b>
          </span>
          <span className="spacer" />
          <button type="button" className="btn ghost sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
            ← Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button type="button" className="btn ghost sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
            Next →
          </button>
        </div>
      ) : null}
    </>
  );
}
