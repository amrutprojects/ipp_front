import type { CentreTexts, Options } from './types';

/*
 * What a student of this centre is shown (Welcome, Support, Help): the centre's own when it saved them, else the defaults.
 * No centre yet: the defaults.
 */
export function textsOf(options: Options, centreId: string | null | undefined): Partial<CentreTexts> {
  const own = centreId ? options.centre_settings?.[centreId] : undefined;
  return {
    support: own?.support ?? options.support,
    welcome: own?.welcome ?? options.welcome,
    help: own?.help ?? options.help,
  };
}
