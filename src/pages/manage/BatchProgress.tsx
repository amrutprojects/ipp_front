/*
 * How full a new batch is: the students added (selected) against the batch size of its centre (Settings → Batch size), as a
 * bar that fills as students are added. It fills with moving stripes while there are free places, turns green with a short
 * pulse once the batch size is reached, and red when more are added than a batch of the centre can have. size null = the
 * batch size is not known yet (not loaded, or no student picked). Without motion when the user asks for reduced motion.
 */
export function BatchProgress({ added, size }: { added: number; size: number | null }) {
  const state = size === null ? 'unknown' : added > size ? 'over' : added === size ? 'full' : 'filling';
  const percent = size ? Math.min(100, Math.round((added / size) * 100)) : 0;
  const text = size === null ? `${added} candidate${added === 1 ? '' : 's'} added` : `${added} of ${size} candidates added`;
  return (
    <span className={`batch-progress ${state}`}>
      <span
        className="batch-progress-track"
        role="progressbar"
        aria-label="Candidates added to the batch"
        aria-valuemin={0}
        aria-valuemax={size ?? undefined}
        aria-valuenow={added}
        aria-valuetext={text}
      >
        <span className="batch-progress-fill" style={{ width: `${percent}%` }} />
      </span>
      <span className="batch-progress-count">
        <b>{added}</b> / {size ?? '…'} candidates added
      </span>
    </span>
  );
}
