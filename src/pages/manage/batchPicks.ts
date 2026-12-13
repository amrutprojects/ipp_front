import type { Applicant } from '../../types';

/* A student ticked for a new batch, as kept while the list is paged or filtered. */
export interface BatchPick {
  id: string;
  name: string;
  registration_id: string | null;
  district_id: string | null;
  district: string;
  /* The center chosen in the form; its id is null from an older API. */
  centre: string | null;
  centre_id: string | null;
  /* The name of the technology chosen in the form; null = none, undefined = not told (an older API). */
  technology?: string | null;
}

export const toPick = (r: Applicant): BatchPick => ({
  id: r.id,
  name: r.name,
  registration_id: r.registration_id,
  district_id: r.district_id,
  district: r.district ?? '—',
  centre: r.centre,
  centre_id: r.centre_id ?? null,
  technology: r.technology,
});

/* How many of these students chose another center than this one (told by the id, else by the name). */
export const choseOther = (picks: BatchPick[], centre: { id: string; name: string }) => {
  const plain = (name: string) => name.trim().toLowerCase();
  return picks.filter((p) => (p.centre_id ? p.centre_id !== centre.id : p.centre && plain(p.centre) !== plain(centre.name))).length;
};

/*
 * What a batch must be: at least one student and at most the batch size of its centre (Settings → Batch size, per centre;
 * null = not loaded), all of one centre (centres decide their own batches) and of one district (or without one, if not
 * required). With fewer it has free places, and it starts only when complete.
 */
export interface BatchRules {
  /* null = the sizes are not loaded. */
  size: number | null;
  /* The size of a new batch at each of the user's centres, by id. */
  sizes: Record<string, number>;
  districtRequired: boolean;
}

const centreOf = (picks: Pick<BatchPick, 'centre_id'>[]) => picks.find((p) => p.centre_id)?.centre_id ?? null;
/* The district of the picks; null = none of them has one. */
export const pickedDistrict = (picks: BatchPick[]): string | null => picks.find((p) => p.district_id)?.district ?? null;
/* The centre of the picks (name); null = none yet. */
export const pickedCentre = (picks: BatchPick[]): string | null => picks.find((p) => p.centre_id)?.centre ?? null;
/* How many students a batch of these must have: the size of their centre (null = not loaded, or not a centre of the user). */
export function sizeFor(picks: Pick<BatchPick, 'centre_id'>[], { size, sizes }: Pick<BatchRules, 'size' | 'sizes'>): number | null {
  const centre = centreOf(picks);
  if (size === null || !centre) return null;
  return sizes[centre] ?? null;
}

/* Whether these can make a batch: one at least, all of one centre, never more than its size. */
export const isBatch = (picks: BatchPick[], rules: BatchRules): boolean =>
  picks.length > 0 && picks.length <= (sizeFor(picks, rules) ?? 0);

/*
 * Why a student who waits for a batch cannot be ticked now; null = can be (or is). `show` = said in the row, not only on the
 * checkbox.
 */
export function pickBlocked(r: Applicant, picks: BatchPick[], rules: BatchRules): { reason: string; show: boolean } | null {
  if (picks.some((p) => p.id === r.id)) return null;
  if (rules.size === null) return { reason: 'The batch size is not loaded', show: false };
  if (!r.centre_id) return { reason: 'The student has no centre', show: true };
  if (picks.some((p) => p.centre_id !== r.centre_id)) return { reason: `A batch has one centre: ${pickedCentre(picks)}`, show: true };
  const size = sizeFor([...picks, { centre_id: r.centre_id ?? null }], rules);
  if (size === null) return { reason: 'Not a centre of yours', show: true };
  if (!r.district_id && rules.districtRequired) return { reason: 'The form has no district', show: true };
  if (r.district_id && picks.some((p) => p.district_id && p.district_id !== r.district_id))
    return { reason: `A batch has one district: ${pickedDistrict(picks)}`, show: true };
  if (picks.length >= size) return { reason: `${size} of ${size} are selected`, show: false };
  return null;
}

/* The picks with every student of these rows who can be added, in order (the first one's centre, up to the batch size). */
export function addPicks(rows: Applicant[], picks: BatchPick[], rules: BatchRules): BatchPick[] {
  return rows.reduce(
    (all, r) => (r.can_batch && !all.some((p) => p.id === r.id) && !pickBlocked(r, all, rules) ? [...all, toPick(r)] : all),
    picks,
  );
}
