import { ApiError } from '../../../api';
import { ddmmyyyy, fmtDate } from '../../../components/ui';
import { monthText } from '../../../form';
import type { BatchStatus, PastLevel, Stage } from './types';

/* The officers' screens in the panel (Sarthi's /ipp-approvals …). */
export const DASHBOARD_PATH = '/manage/officer';
export const APPLICATIONS_PATH = '/manage/officer/applications';
export const BATCHES_PATH = '/manage/officer/batches';
export const OFFICERS_PATH = '/manage/officer/officers';
export const applicationPath = (id: string) => `${APPLICATIONS_PATH}/${encodeURIComponent(id)}`;
export const batchPath = (id: string) => `${BATCHES_PATH}/${encodeURIComponent(id)}`;

/*
 * The applications a figure of the dashboard counts: every one the user sees (the All list), filtered. centre = the batch's
 * centre code (the list's URL parameter `centre`).
 */
export function applicationsPath(
  filters: { stage?: Stage; past?: PastLevel; batchStatus?: BatchStatus; course?: string; centre?: string } = {},
): string {
  const query = new URLSearchParams({ view: 'ALL' });
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  return `${APPLICATIONS_PATH}?${query.toString()}`;
}
export function batchesPath(filters: { status?: BatchStatus; centre?: string } = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  const search = query.toString();
  return search ? `${BATCHES_PATH}?${search}` : BATCHES_PATH;
}

/* The centre code a list was opened with (URL parameter `centre`); one longer than the API takes (60) reads as "not set". */
export const centreParam = (text: (key: string) => string): string => {
  const code = text('centre');
  return code.length <= 60 ? code : '';
};

/* Handed to the application's page by a list: the rows around it (Previous / Next) and the list to go back to. */
export interface ListState {
  ids: string[];
  back: string;
}

export const isStatus = (err: unknown, ...statuses: number[]): boolean => err instanceof ApiError && statuses.includes(err.status);
export const errorText = (err: unknown): string => (err instanceof Error && err.message ? err.message : 'Unexpected error');

/* What the last decision did; kept on the page. */
export interface NoticeValue {
  tone: 'ok' | 'err';
  text: string;
}

/* 1,23,456 */
export const fmt = (n: number): string => n.toLocaleString('en-IN');
/* A moment as every screen shows it (components/ui fmtDate): "02/12/2026, 05:49 pm". */
export const fmtDateTime = (iso: string | null | undefined): string => fmtDate(iso);

/* A day without a time ("2026-12-01" → "01/12/2026"); anything else is shown as it came. */
export const fmtDay = (day: string | null): string => ddmmyyyy(day);
/* "2024-06" → "06/2024", as the student's form shows it. */
export const fmtMonth = (month: string): string => monthText(month);

/* What a form field says: readable texts, except dates (type DATE) and months (type MONTH); '' = not answered. */
export function fieldText({ type, text }: { type: string; text: string }): string {
  if (!text) return '—';
  if (type === 'DATE') return fmtDay(text);
  return type === 'MONTH' ? fmtMonth(text) : text;
}

export const fileSize = (bytes: number): string =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/* Form rules, the same as the API's: a rejection, and a second approval, need a reason of 3–500 characters. */
export const REASON_MIN = 3;
export const REASON_MAX = 500;
export function reasonIssue(reason: string, what: 'a reason' | 'an approval reason'): string | undefined {
  const typed = reason.trim();
  if (typed.length < REASON_MIN) return `Enter ${what} of at least ${REASON_MIN} characters`;
  if (typed.length > REASON_MAX) return `The reason can have at most ${REASON_MAX} characters`;
  return undefined;
}
