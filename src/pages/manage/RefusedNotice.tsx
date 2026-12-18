import { useEffect, useRef } from 'react';
import type { RefusedStudent } from '../../api';
import { Notice } from '../../components/ui';

/*
 * Why the API refused the students of a batch (Create batch, Add candidates): its message, and which students (ApiError
 * .students). One: the name, Registration ID and reason under the message; several: a table, scrolling inside itself. None
 * named (an older API, or only students of another centre): the message alone, as before. It is brought into view: the
 * button just pressed is at the other end of the dialog.
 */
export default function RefusedNotice({ message, students }: { message: string; students: RefusedStudent[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    /* Nothing returned: it gives a promise in newer browsers, which React would take for a clean-up. */
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const one = students.length === 1 ? students[0]! : null;
  return (
    <div ref={ref} className="refused">
      <Notice tone="error">
        {message}
        {one ? (
          <p className="refused-one">
            <b>{one.name}</b> · Registration ID <b className="mono">{one.registration_id ?? '—'}</b>{' '}
            <span>{one.reason}</span>
          </p>
        ) : students.length ? (
          <div className="tbl-wrap refused-students">
            <table className="tbl stack">
              <thead>
                <tr>
                  <th>Registration ID</th>
                  <th>Student name</th>
                  <th>Validation</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s, i) => (
                  <tr key={i}>
                    <td className="nowrap" data-label="Registration ID">
                      <span className="mono">{s.registration_id ?? '—'}</span>
                    </td>
                    <td data-label="Student name">{s.name}</td>
                    <td data-label="Validation">{s.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Notice>
    </div>
  );
}
