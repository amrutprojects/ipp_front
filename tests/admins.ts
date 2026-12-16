import { screen } from '@testing-library/react';
import type { Admin, CentreRef, Permission } from '../src/types';

/* Every permission of the catalogue (a Super Admin has them all). */
export const ALL_PERMISSIONS: Permission[] = [
  'dashboard.view',
  'students.view',
  'students.export',
  'students.edit',
  'students.delete',
  'documents.view',
  'documents.verify',
  'approval.approve',
  'final_approved.view',
  'followups.view',
  'followups.create',
  'batches.view',
  'batches.create',
  'batches.edit',
  'batches.run',
  'batches.export',
  'batches.remove',
  'batch_changes.manage',
  'settings.view',
  'settings.edit',
  'technologies.view',
  'technologies.edit',
  'masters.view',
  'masters.edit',
  'centres.view',
  'centres.edit',
  'cms.view',
  'cms.edit',
  'activity.view',
  'officer.view',
  'officer.division',
  'officer.coep',
  'officer.head_office',
  'officer.batch_dates',
];

/*
 * A centre's login with every permission but the officers' (not the Super Admin): the one who approves forms together
 * (Approve selected) and makes batches (Create batch), both not offered to the Super Admin.
 */
export const CENTRE_ALL: Permission[] = ALL_PERMISSIONS.filter((p) => !p.startsWith('officer.'));

/* What a view-only account may do: see everything (exports included), change nothing. Not an officer's screens. */
export const VIEW_PERMISSIONS: Permission[] = ALL_PERMISSIONS.filter((p) => (p.endsWith('.view') || p.endsWith('.export')) && !p.startsWith('officer.'));

/*
 * Who a test signs in as: ADMIN = the Super Admin (every permission), VIEWER = a role with the view permissions only, or a role
 * with exactly these permissions.
 */
export type TestRole = 'ADMIN' | 'VIEWER' | Permission[];

/* The access part of GET /manage/me for a test role (spread it into the admin object). */
export function access(role: TestRole = 'ADMIN', centres: CentreRef[] | null = null): Omit<Admin, 'id' | 'name' | 'email'> {
  if (role === 'ADMIN')
    return {
      username: 'admin',
      role: { id: 'r-super', name: 'Super Admin', is_super: true },
      is_super: true,
      permissions: [...ALL_PERMISSIONS],
      centres: null,
      all_centres: true,
    };
  const permissions = role === 'VIEWER' ? [...VIEW_PERMISSIONS] : [...role];
  return {
    username: 'user',
    role: { id: role === 'VIEWER' ? 'r-viewer' : 'r-custom', name: role === 'VIEWER' ? 'Viewer' : 'Custom', is_super: false },
    is_super: false,
    permissions,
    centres,
    all_centres: centres === null,
  };
}

/* A whole signed-in panel account. */
export function adminOf(role: TestRole = 'ADMIN', over: Partial<Admin> = {}): Admin {
  return { id: 'm1', name: 'Program Admin', email: 'admin@example.com', ...access(role), ...over };
}

/* Waits until the panel header shows who is signed in (their role's name): the session is loaded. */
export function findSignedInRole(name: string) {
  return screen.findByText((_, el) => !!el?.classList.contains('who') && !!el.textContent?.startsWith(name));
}
