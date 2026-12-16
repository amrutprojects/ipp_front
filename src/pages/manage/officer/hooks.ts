import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useManage } from '../../../session';
import { officerApi } from './api';
import { plural, type OfficerLevel } from './labels';
import type { ApplicationDetail, ApplicationListQuery, ApproveResult, BatchListQuery } from './types';
import { errorText, isStatus, type NoticeValue } from './utils';

/*
 * The data of the officers' screens: each read is asked again after every write (one decision changes the lists, the counts
 * and the batches; Sarthi does this with react-query's invalidation of the module's keys), and also after a refusal: a 409
 * says that the application has moved on in the meantime, so what is on screen is old.
 */
let version = 0;
const listeners = new Set<() => void>();
export function officerDataChanged() {
  version++;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const useVersion = () => useSyncExternalStore(subscribe, () => version);

export interface Load<T> {
  data: T | undefined;
  error: unknown;
  isError: boolean;
  /* Nothing to show yet. */
  isPending: boolean;
  isFetching: boolean;
  isSuccess: boolean;
  /* The data on screen is of an earlier key (keepPrevious), while the new one loads. */
  isPlaceholderData: boolean;
  refetch: () => void;
}

/*
 * One read, by key (null = not asked). Only the answer for the newest key counts. `keepPrevious`: the data of the previous
 * key stays on screen while the next one loads (a list's next page).
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>, keepPrevious = false): Load<T> {
  const v = useVersion();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string | null; data?: T; error?: unknown; fetching: boolean }>({ key: null, fetching: false });
  const latest = useRef(load);
  latest.current = load;
  const seq = useRef(0);
  useEffect(() => {
    const id = ++seq.current;
    if (key === null) return;
    setState((s) => ({ ...s, fetching: true }));
    latest.current().then(
      (data) => id === seq.current && setState({ key, data, fetching: false }),
      (error: unknown) => id === seq.current && setState((s) => ({ key, data: s.key === key ? s.data : undefined, error, fetching: false })),
    );
  }, [key, v, attempt]);
  const refetch = useCallback(() => setAttempt((n) => n + 1), []);
  const own = state.key === key;
  const data = own || keepPrevious ? state.data : undefined;
  const error = own ? state.error : undefined;
  return {
    data: key === null ? undefined : data,
    error,
    isError: own && state.error !== undefined,
    isPending: key !== null && data === undefined && !(own && state.error !== undefined),
    isFetching: key !== null && (state.fetching || !own),
    isSuccess: own && state.data !== undefined && state.error === undefined,
    isPlaceholderData: !own && data !== undefined,
    refetch,
  };
}

export const useApprovalSummary = () => useLoad('summary', officerApi.summary);
/*
 * The officer levels the signed-in user holds, for what their counts and Stage filter show (labels.ts officerStages):
 * null for the Super Admin; the Head Office's for a user who holds none (officer.view alone), as their dashboard is.
 */
export function useOfficerLevels(): OfficerLevel[] | null {
  const user = useManage().user;
  if (!user || user.is_super) return null;
  const has = (p: string) => user.permissions.includes(p as (typeof user.permissions)[number]);
  const levels: OfficerLevel[] = [
    ...(has('officer.division') ? (['DO'] as const) : []),
    ...(has('officer.coep') ? (['COEP'] as const) : []),
    ...(has('officer.head_office') ? (['HO'] as const) : []),
  ];
  return levels.length ? levels : ['HO'];
}
/* The figures of one centre when centreCode is given; the previous ones stay on screen while another centre's load. */
export const useDashboardFigures = (centreCode?: string) => useLoad(`dashboard:${centreCode ?? ''}`, () => officerApi.dashboard(centreCode), true);
export const useOfficerDistricts = (enabled = true) => useLoad(enabled ? 'districts' : null, officerApi.districts);
export const useOfficerCentres = (enabled = true) => useLoad(enabled ? 'centres' : null, officerApi.centres);
export const useOfficerGenders = () => useLoad('genders', officerApi.genders);
/* Server-paged list; the previous page stays on screen while the next one loads. */
export const useApplications = (query: ApplicationListQuery) =>
  useLoad(`applications:${JSON.stringify(query)}`, () => officerApi.applications(query), true);
export const useApplication = (id: string) => useLoad(id ? `application:${id}` : null, () => officerApi.application(id));
export const useBatches = (query: BatchListQuery) => useLoad(`batches:${JSON.stringify(query)}`, () => officerApi.batches(query), true);
export const useBatch = (id: string) => useLoad(id ? `batch:${id}` : null, () => officerApi.batch(id));
export const useBatchOptions = (districtId: string | undefined, enabled: boolean) =>
  useLoad(enabled ? `batch-options:${districtId ?? ''}` : null, () => officerApi.batchOptions(districtId));
export const useOfficers = () => useLoad('officers', officerApi.officers);
export const useHeadOffice = () => useLoad('head-office', officerApi.headOffice);
export const useChain = () => useLoad('chain', officerApi.chain);

export interface Write<V, R> {
  mutate: (vars: V, handlers?: { onSuccess?: (result: R) => void; onError?: (err: unknown) => void }) => void;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  data: R | undefined;
  reset: () => void;
}

/* A write: the officers' data is read again afterwards, also after a refusal. */
export function useWrite<V, R>(write: (vars: V) => Promise<R>): Write<V, R> {
  const [state, setState] = useState<{ pending: boolean; error?: unknown; data?: R }>({ pending: false });
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const latest = useRef(write);
  latest.current = write;
  const mutate: Write<V, R>['mutate'] = useCallback((vars, handlers) => {
    setState({ pending: true });
    latest.current(vars).then(
      (data) => {
        if (live.current) setState({ pending: false, data });
        handlers?.onSuccess?.(data);
        officerDataChanged();
      },
      (error: unknown) => {
        if (live.current) setState({ pending: false, error });
        handlers?.onError?.(error);
        officerDataChanged();
      },
    );
  }, []);
  const reset = useCallback(() => setState({ pending: false }), []);
  return { mutate, isPending: state.pending, isError: state.error !== undefined, error: state.error, data: state.data, reset };
}

/*
 * Whether the screens name who decided. Officers (a user whose permissions are only the officers') see the role only:
 * "Approved by COEP", not "Approved by Keshav Mahale (COEP)", as in Sarthi's IPP workspace. The Super Admin and the panel's
 * staff see the name with the role. "Final approved candidates: View" (every role has it) does not make an officer panel staff.
 */
const OFFICERS_TOO = new Set(['final_approved.view']);
export function useShowNames(): boolean {
  const user = useManage().user;
  return !!user && (user.is_super || user.permissions.some((p) => !p.startsWith('officer.') && !OFFICERS_TOO.has(p)));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/*
 * The filters, sorting and page of a list, kept in the URL (shareable, and Back returns to the same list). A value the
 * API would refuse reads as "not set". Any change except paging goes back to page 1.
 */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const text = (key: string) => params.get(key)?.trim() ?? '';
  const id = (key: string) => (UUID.test(text(key)) ? text(key) : '');
  const oneOf = <T extends string>(key: string, allowed: readonly T[]): T | undefined => allowed.find((v) => v === params.get(key));
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const update = (patch: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
        if (!('page' in patch)) next.delete('page');
        return next;
      },
      { replace: true },
    );
  return { text, id, oneOf, page, update };
}

/* The newest version of a function that each render makes anew, for effects that must not run because of it. */
function useLatest<A extends unknown[]>(fn: (...args: A) => void) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  return ref;
}

/* A search box committed after a pause in typing; it follows the URL (Back, Reset). */
export function useDebouncedSearch(committed: string, commit: (value: string) => void) {
  const [input, setInput] = useState(committed);
  const latest = useLatest(commit);
  useEffect(() => setInput(committed), [committed]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (input.trim() !== committed) latest.current(input.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [input, committed, latest]);
  return [input, setInput] as const;
}

/* After a decision the last page may no longer exist: go to the one that does. */
export function useExistingPage(page: number, totalPages: number | undefined, goTo: (page: number) => void) {
  const latest = useLatest(goTo);
  useEffect(() => {
    if (totalPages !== undefined && page > Math.max(1, totalPages)) latest.current(Math.max(1, totalPages));
  }, [page, totalPages, latest]);
}

/*
 * The applications chosen for "Approve selected". Kept across pages; cleared when the tab or a filter changes
 * (`scope`), so nothing out of sight of the list being worked on is ever approved. `wholeBatch` = every application
 * of the filtered batch that waits for me, on this page or not.
 */
export function useRowSelection(scope: string) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const [wholeBatch, setWholeBatch] = useState(false);
  const clear = () => {
    setIds(new Set());
    setWholeBatch(false);
  };
  useEffect(clear, [scope]);
  return {
    ids,
    wholeBatch,
    clear,
    has: (id: string) => ids.has(id),
    set: (rowIds: string[], on: boolean) =>
      setIds((prev) => {
        const next = new Set(prev);
        rowIds.forEach((id) => (on ? next.add(id) : next.delete(id)));
        return next;
      }),
    selectBatch: () => {
      setIds(new Set());
      setWholeBatch(true);
    },
  };
}
export type RowSelection = ReturnType<typeof useRowSelection>;

const RELOADED = ' The current state was loaded again.';

/* "3 applications approved; 1 skipped: it no longer waits for you." */
export function approveResultText({ approved, skipped }: ApproveResult): string {
  const skip = skipped ? `${plural(skipped, 'application')} skipped: not waiting for you any more` : '';
  if (!approved) return skip ? `Nothing approved; ${skip}.` : 'Nothing was waiting for you.';
  return `${plural(approved, 'application')} approved${skip ? `; ${skip}` : ''}.`;
}

interface Outcome {
  onDone: () => void;
  onFailed: () => void;
}

/*
 * The decisions, each with its reason, with the outcome as a notice that stays on the page until `scope` (the tab and the
 * filters, or the application) changes. A refusal because the application has moved on (409) says that the current state was
 * loaded again. Any other refusal of a reason (422) is shown in the dialog, which stays open.
 */
export function useDecisions(scope: string) {
  const [notice, setNotice] = useState<NoticeValue | null>(null);
  useEffect(() => setNotice(null), [scope]);
  const many = useWrite(({ ids, reason }: { ids: string[]; reason: string | null }) => officerApi.approve(ids, reason));
  const batch = useWrite(({ batchId, reason }: { batchId: string; reason: string | null }) => officerApi.approveBatch(batchId, reason));
  const one = useWrite(({ id, reason }: { id: string; reason: string | null }) => officerApi.approveOne(id, reason));
  const rejection = useWrite(({ id, reason }: { id: string; reason: string }) => officerApi.reject(id, reason));

  const ok = (text: string) => setNotice({ tone: 'ok', text });
  const failed = (err: unknown) => setNotice({ tone: 'err', text: errorText(err) + (isStatus(err, 409) ? RELOADED : '') });
  const decided = (d: ApplicationDetail, what: string) => ok(`${d.name} (${d.registrationId}) ${what}. Now: ${d.stageLabel}.`);

  /* The approval that failed last, unless the application had moved on (that closes the dialog). */
  const approveFailure = [one, many, batch].find((m) => m.isError)?.error;

  return {
    notice,
    busy: many.isPending || batch.isPending || one.isPending,
    /* A refused reason (422) is shown in the dialog. */
    approveError: approveFailure && !isStatus(approveFailure, 409) ? errorText(approveFailure) : null,
    resetApprove: () => {
      one.reset();
      many.reset();
      batch.reset();
    },
    rejecting: rejection.isPending,
    rejectError: rejection.isError && !isStatus(rejection.error, 409) ? errorText(rejection.error) : null,
    resetReject: rejection.reset,

    approveMany(choice: { ids: string[] } | { batchId: string }, reason: string | null, { onDone, onFailed }: Outcome) {
      const handlers = {
        onSuccess: (r: ApproveResult) => {
          onDone();
          ok(approveResultText(r));
        },
        onError: (err: unknown) => {
          if (isStatus(err, 422)) return;
          onFailed();
          failed(err);
        },
      };
      if ('batchId' in choice) batch.mutate({ batchId: choice.batchId, reason }, handlers);
      else many.mutate({ ids: choice.ids, reason }, handlers);
    },
    approveOne(id: string, reason: string | null, done: () => void) {
      one.mutate(
        { id, reason },
        {
          onSuccess: (d) => {
            done();
            decided(d, 'approved');
          },
          onError: (err) => {
            if (!isStatus(err, 409)) return;
            done();
            failed(err);
          },
        },
      );
    },
    reject(id: string, reason: string, done: () => void) {
      rejection.mutate(
        { id, reason },
        {
          onSuccess: (d) => {
            done();
            decided(d, 'rejected');
          },
          onError: (err) => {
            if (!isStatus(err, 409)) return;
            done();
            failed(err);
          },
        },
      );
    },
  };
}
