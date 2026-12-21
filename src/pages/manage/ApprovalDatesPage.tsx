import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type RefusedStudent } from '../../api';
import { fmtDate, Notice } from '../../components/ui';
import { ManageShell } from './ManageLayout';
import { messageOf } from './masters/shared';

/*
 * Super Admin → Approval dates (docs/APPROVAL_DATE_EDIT.md of the API): change the real date and time a batch was approved at
 * an officer level (Divisional Officer / COEP / Head Office). The Super Admin picks a batch, a level and a new date and time in
 * IST, previews exactly which rows would change (approval events, the applications' stage date, and the matching audit log
 * rows), and applies it. The actual data changes — it is not a display override — so the preview and the refusals are shown in
 * full before anything is saved. The whole page only exists while the build and the API both have the switch on.
 */

const BASE = '/manage/officer/approval-dates';

interface Level {
  level: string;
  name: string;
}
interface ApprovalLine {
  level: string;
  name: string;
  approved: number;
  students: number;
  at: string | null;
}
interface PickBatch {
  id: string;
  code: string;
  name: string;
  approvalStatus?: { lines: ApprovalLine[] } | null;
}
interface EventChange {
  registrationId: string | null;
  name: string;
  from: string;
  to: string | null;
  oldAt: string;
  newAt: string;
}
interface StageChange {
  registrationId: string | null;
  name: string;
  oldAt: string | null;
  newAt: string;
}
interface AuditChange {
  id: number;
  action: string;
  resource: string;
  resourceId: string | null;
  oldAt: string;
  newAt: string;
}
interface SharedAudit {
  id: number;
  action: string;
  resourceId: string | null;
  oldAt: string;
  otherBatches: string[];
}
interface Preview {
  batch: { id: string; code: string; name: string };
  level: string;
  levelName: string;
  newAt: string;
  students: number;
  approvalEvents: EventChange[];
  stageUpdated: StageChange[];
  auditLogs: AuditChange[];
  auditLogsShared: SharedAudit[];
  blockers: RefusedStudent[];
  canApply: boolean;
}

const batchLabel = (b: PickBatch) => `${b.code} — ${b.name}`;

export default function ApprovalDatesPage() {
  const [off, setOff] = useState(false);
  const [levels, setLevels] = useState<Level[]>([]);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<PickBatch[]>([]);
  const [batch, setBatch] = useState<PickBatch | null>(null);
  const [level, setLevel] = useState('');
  const [at, setAt] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');

  /* The editable levels, straight from the API (it answers 404 when the feature is off). */
  useEffect(() => {
    api<{ levels: Level[] }>(`${BASE}/levels`, { realm: 'manage' })
      .then((r) => setLevels(r.data.levels))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 404) setOff(true);
        else setError(messageOf(e, 'Could not load the levels'));
      });
  }, []);

  /* The batch search: the officer batches list (the Super Admin sees every batch). */
  const latest = useRef(0);
  useEffect(() => {
    const q = search.trim();
    if (!q) {
      setResults([]);
      return;
    }
    const id = ++latest.current;
    const t = setTimeout(() => {
      api<PickBatch[]>('/manage/officer/batches', { realm: 'manage', query: { search: q, limit: 15 } })
        .then((r) => {
          if (id === latest.current) setResults(r.data ?? []);
        })
        .catch(() => {
          if (id === latest.current) setResults([]);
        });
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const reset = () => {
    setPreview(null);
    setConfirming(false);
    setError('');
  };
  const pick = (b: PickBatch | null) => {
    setBatch(b);
    reset();
    setFlash('');
  };

  const runPreview = useCallback(async () => {
    if (!batch || !level || !at) return;
    setLoading(true);
    setError('');
    setConfirming(false);
    setFlash('');
    try {
      const res = await api<Preview>(`${BASE}/preview`, { method: 'POST', realm: 'manage', body: { batchId: batch.id, level, at } });
      setPreview(res.data);
    } catch (e) {
      setPreview(null);
      setError(messageOf(e, 'Could not build the preview'));
    } finally {
      setLoading(false);
    }
  }, [batch, level, at]);

  const apply = async () => {
    if (!batch || !preview?.canApply) return;
    setApplying(true);
    setError('');
    try {
      const res = await api<{ approvalEvents: number; stageUpdated: number; auditLogs: number; auditLogsLeft: number }>(`${BASE}/apply`, {
        method: 'POST',
        realm: 'manage',
        body: { batchId: batch.id, level, at },
      });
      const d = res.data;
      setFlash(
        `Done. ${d.approvalEvents} approval event(s), ${d.stageUpdated} application date(s) and ${d.auditLogs} audit log row(s) set to ${fmtDate(preview.newAt)}.` +
          (d.auditLogsLeft ? ` ${d.auditLogsLeft} shared audit row(s) left unchanged.` : ''),
      );
      setPreview(null);
      setConfirming(false);
    } catch (e) {
      setError(messageOf(e, 'Could not change the approval date'));
      if (e instanceof ApiError && e.students.length) setPreview((p) => (p ? { ...p, blockers: e.students, canApply: false } : p));
    } finally {
      setApplying(false);
    }
  };

  if (off)
    return (
      <ManageShell wide>
        <h2 style={{ marginTop: 0 }}>Approval dates</h2>
        <Notice tone="warn">Approval date editing is switched off.</Notice>
      </ManageShell>
    );

  const currentLine = batch?.approvalStatus?.lines.find((l) => l.level === level) ?? null;

  return (
    <ManageShell wide>
      <h2 style={{ marginTop: 0 }}>Approval dates</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Change the real date and time a batch was approved at an officer level. This changes the actual records (approval
        events, the application’s stage date and the matching audit log rows), in Indian Standard Time. Preview first, then
        apply.
      </p>
      {flash ? <Notice tone="ok">{flash}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="card no-print" style={{ padding: 16, marginBottom: 16 }}>
        <div className="grid">
          <div className="field">
            <label htmlFor="ad-batch">Batch</label>
            <div className="field-body">
              <input
                id="ad-batch"
                className="inp"
                placeholder="Search by code or name"
                aria-label="Search batches"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {results.length ? (
                <select
                  className="inp"
                  aria-label="Batch"
                  size={Math.min(6, results.length)}
                  value={batch?.id ?? ''}
                  onChange={(e) => pick(results.find((b) => b.id === e.target.value) ?? null)}
                  style={{ marginTop: 6 }}
                >
                  {results.map((b) => (
                    <option key={b.id} value={b.id}>
                      {batchLabel(b)}
                    </option>
                  ))}
                </select>
              ) : null}
              {batch ? (
                <span className="hint">
                  Chosen: <b>{batchLabel(batch)}</b>
                </span>
              ) : null}
            </div>
          </div>

          <div className="field">
            <label htmlFor="ad-level">Approved by</label>
            <div className="field-body">
              <select
                id="ad-level"
                className="inp"
                aria-label="Approved by"
                value={level}
                onChange={(e) => {
                  setLevel(e.target.value);
                  reset();
                }}
              >
                <option value="">Choose a level…</option>
                {levels.map((l) => (
                  <option key={l.level} value={l.level}>
                    {l.name}
                  </option>
                ))}
              </select>
              {currentLine ? (
                <span className="hint">
                  {currentLine.approved >= currentLine.students && currentLine.at
                    ? `Now: ${fmtDate(currentLine.at)}`
                    : `Not fully approved yet (${currentLine.approved}/${currentLine.students}).`}
                </span>
              ) : batch && level ? (
                <span className="hint">No {levels.find((l) => l.level === level)?.name} approval on this batch yet.</span>
              ) : null}
            </div>
          </div>

          <div className="field">
            <label htmlFor="ad-at">New date and time (IST)</label>
            <div className="field-body">
              <input
                id="ad-at"
                className="inp"
                type="datetime-local"
                aria-label="New date and time (IST)"
                value={at}
                onChange={(e) => {
                  setAt(e.target.value);
                  reset();
                }}
              />
            </div>
          </div>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={() => void runPreview()} disabled={!batch || !level || !at || loading}>
            {loading ? 'Building preview…' : 'Preview changes'}
          </button>
        </div>
      </div>

      {preview ? <PreviewView preview={preview} /> : null}

      {preview ? (
        <div className="row no-print" style={{ marginTop: 16, gap: 8, flexWrap: 'wrap' }}>
          <button className="btn ghost" onClick={() => window.print()}>
            Print
          </button>
          <span className="spacer" />
          {preview.canApply ? (
            confirming ? (
              <>
                <span className="muted" style={{ alignSelf: 'center' }}>
                  This changes the real records. Apply?
                </span>
                <button className="btn" onClick={() => void apply()} disabled={applying}>
                  {applying ? 'Applying…' : 'Yes, apply the change'}
                </button>
                <button className="btn ghost" onClick={() => setConfirming(false)} disabled={applying}>
                  Cancel
                </button>
              </>
            ) : (
              <button className="btn" onClick={() => setConfirming(true)}>
                Apply change
              </button>
            )
          ) : (
            <span className="muted" style={{ alignSelf: 'center' }}>
              Fix the problems above before this can be applied.
            </span>
          )}
        </div>
      ) : null}
    </ManageShell>
  );
}

/* The read-only preview: the four sections with counts, and the problems that stop it. */
function PreviewView({ preview: p }: { preview: Preview }) {
  return (
    <div className="print-area">
      <h3>
        {p.batch.code} — {p.batch.name}: {p.levelName} → {fmtDate(p.newAt)}
      </h3>
      {!p.canApply ? (
        <Notice tone="error">
          <b>Cannot be applied.</b>
          <ul style={{ margin: '6px 0 0' }}>
            {p.blockers.map((b, i) => (
              <li key={i}>
                {b.registration_id ? `${b.registration_id} (${b.name}): ` : b.name ? `${b.name}: ` : ''}
                {b.reason}
              </li>
            ))}
          </ul>
        </Notice>
      ) : (
        <Notice tone="info">Ready to apply. {p.students} student(s) in the batch.</Notice>
      )}

      <Section title={`A) Approval events to change (${p.approvalEvents.length})`}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Registration ID</th>
              <th>Student</th>
              <th>Step</th>
              <th>Old (IST)</th>
              <th>New (IST)</th>
            </tr>
          </thead>
          <tbody>
            {p.approvalEvents.map((e, i) => (
              <tr key={i}>
                <td>{e.registrationId ?? '—'}</td>
                <td>{e.name}</td>
                <td>{[e.from, e.to].filter(Boolean).join(' → ')}</td>
                <td>{fmtDate(e.oldAt)}</td>
                <td>{fmtDate(e.newAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title={`B) Application stage date to sync (${p.stageUpdated.length})`}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Registration ID</th>
              <th>Student</th>
              <th>Old (IST)</th>
              <th>New (IST)</th>
            </tr>
          </thead>
          <tbody>
            {p.stageUpdated.map((s, i) => (
              <tr key={i}>
                <td>{s.registrationId ?? '—'}</td>
                <td>{s.name}</td>
                <td>{fmtDate(s.oldAt)}</td>
                <td>{fmtDate(s.newAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title={`C) Audit log rows to shift (${p.auditLogs.length})`}>
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>Action</th>
              <th>Resource</th>
              <th>Old (IST)</th>
              <th>New (IST)</th>
            </tr>
          </thead>
          <tbody>
            {p.auditLogs.map((a) => (
              <tr key={a.id}>
                <td>{a.id}</td>
                <td>{a.action}</td>
                <td>{[a.resource, a.resourceId].filter(Boolean).join(' ')}</td>
                <td>{fmtDate(a.oldAt)}</td>
                <td>{fmtDate(a.newAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title={`D) Audit log rows left unchanged — shared with other batches (${p.auditLogsShared.length})`}>
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>Action</th>
              <th>Old (IST)</th>
              <th>Also covers batches</th>
            </tr>
          </thead>
          <tbody>
            {p.auditLogsShared.map((a) => (
              <tr key={a.id}>
                <td>{a.id}</td>
                <td>{a.action}</td>
                <td>{fmtDate(a.oldAt)}</td>
                <td>{a.otherBatches.join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: 14 }}>
      <h4 style={{ margin: '0 0 6px' }}>{title}</h4>
      <div className="tbl-wrap">{children}</div>
    </div>
  );
}
