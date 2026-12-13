/*
 * Values typed in the form but not yet saved on the server (e.g. the connection dropped), kept in this browser
 * (localStorage edp.pending.<accountId>) until they are, so a reload does not lose them.
 *
 * The Aadhaar number is never written there: on a shared computer at a centre it would stay readable in the browser for
 * every student whose form was filled on it. An unsaved Aadhaar number stays in memory only and is sent when the connection
 * is back; if the page is reloaded before that, it is typed again.
 */
export type Pending = Record<number, Record<string, string>>;

const PREFIX = 'edp.pending.';
/* Fields never kept in this browser's storage. */
const NOT_KEPT = ['aadhaar_number'];

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/* The pending values without the fields that are never kept, and without steps left empty by that. */
function keepable(p: unknown): Pending {
  const out: Pending = {};
  if (!isObject(p)) return out;
  for (const [step, values] of Object.entries(p)) {
    if (!isObject(values)) continue;
    const kept = { ...(values as Record<string, string>) };
    for (const key of NOT_KEPT) delete kept[key];
    if (Object.keys(kept).length) out[Number(step)] = kept;
  }
  return out;
}

export function readPending(accountId: string): Pending {
  try {
    return keepable(JSON.parse(localStorage.getItem(PREFIX + accountId) ?? '{}'));
  } catch {
    return {};
  }
}

export function writePending(accountId: string, p: Pending) {
  try {
    const kept = keepable(p);
    if (Object.keys(kept).length) localStorage.setItem(PREFIX + accountId, JSON.stringify(kept));
    else localStorage.removeItem(PREFIX + accountId);
  } catch {
    /* storage unavailable: autosave still works online */
  }
}

/*
 * Removes from this browser every Aadhaar number an earlier portal version left in the unsaved values, for every account
 * (the centre's staff fill in the forms of many students). Run once when the portal loads; the other values stay.
 */
export function forgetStoredAadhaar() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      let stored: unknown;
      try {
        stored = JSON.parse(localStorage.getItem(key) ?? '{}');
      } catch {
        /* unreadable, so never sent: removed */
        localStorage.removeItem(key);
        continue;
      }
      writePending(key.slice(PREFIX.length), stored as Pending);
    }
  } catch {
    /* storage unavailable: nothing is kept in it either */
  }
}
