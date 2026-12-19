/*
 * Whether this build has the CMS (Manage → CMS) and, with it, the public website (public/landing.html). Only
 * VITE_CMS_ENABLED=false switches both off: the CMS is hidden from everyone, the Super Admin included, and the website's
 * addresses open the staff login. Not set, empty or anything else = on. Vite writes the value into the build, so a change
 * needs a new build (README.md).
 */
export const isCmsEnabled = (value: string | undefined): boolean => value?.trim().toLowerCase() !== 'false';

export const cmsEnabled = (): boolean => isCmsEnabled(import.meta.env.VITE_CMS_ENABLED as string | undefined);
