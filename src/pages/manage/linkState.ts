import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { LinkStatus } from '../../types';

/*
 * Whether the connection to Sarthi is on (GET /manage/link, switched on the server): asked once per page load and shared by
 * every batch on the screen. null = not known (yet, or an older API): then nothing is hidden because of it.
 */
let asked: Promise<boolean | null> | null = null;

export function forgetLinkState(): void {
  asked = null;
}

/* What Settings → Sarthi connection just read, so the batches agree with it. */
export function rememberLinkState(on: boolean): void {
  asked = Promise.resolve(on);
}

export function useLinkOn(canSee: boolean): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (!canSee) return;
    let live = true;
    asked ??= api<LinkStatus>('/manage/link', { realm: 'manage' }).then(
      (res) => res.data.enabled,
      () => {
        asked = null;
        return null;
      },
    );
    void asked.then((v) => {
      if (live) setOn(v);
    });
    return () => {
      live = false;
    };
  }, [canSee]);
  return canSee ? on : null;
}
