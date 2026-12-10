import { useOfficerCentres } from './hooks';

/*
 * The centre of the batches a list or the dashboard shows (GET /centres): every active centre (and any with a batch), by name. Showing and
 * filtering only: it changes nobody's access. value / onChange: the centre code, '' = all centres.
 */
export default function CentreFilter({ id, value, onChange }: { id: string; value: string; onChange: (code: string) => void }) {
  const centres = useOfficerCentres();
  const options = centres.data ?? [];
  return (
    <label htmlFor={id}>
      Centre
      <select id={id} className="inp" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All centres</option>
        {options.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name} ({c.code})
          </option>
        ))}
        {/* A centre from the URL that the list does not (yet) hold. */}
        {value && !options.some((c) => c.code === value) ? <option value={value}>Centre {value}</option> : null}
      </select>
    </label>
  );
}
