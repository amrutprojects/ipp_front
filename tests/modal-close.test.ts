/*
 * Every dialog of the tracking panel has a ✕ in its top-right corner that closes it (Modal's closeLabel), as Cancel and
 * Escape do. Read from the source, so a dialog added later without it is caught here.
 */
const PANEL = import.meta.glob('../src/pages/manage/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const FORM = import.meta.glob('../src/pages/ApplicationPage.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/* The opening line of each <Modal …> of a file. */
const modalsOf = (source: string): string[] =>
  [...source.matchAll(/<Modal(?=[\s>])/g)].map((m) => source.slice(m.index, source.indexOf('\n', m.index)));

it('every Modal of the tracking panel has the ✕ in its corner', () => {
  const all = Object.entries(PANEL).flatMap(([file, source]) => modalsOf(source).map((line) => ({ file, line })));
  /* The panel's dialogs: approve, batches, follow-ups, masters, officers, roles, users, … (not a vacuous pass). */
  expect(all.length).toBeGreaterThanOrEqual(21);
  expect(all.filter((m) => !/closeLabel=/.test(m.line))).toEqual([]);
});

it("the form the centre fills in the panel has it in its three dialogs; the student portal's keep their own buttons", () => {
  const source = Object.values(FORM)[0]!;
  const modals = modalsOf(source);
  expect(modals).toHaveLength(3);
  expect(modals.every((line) => line.includes('closeLabel={panelX}'))).toBe(true);
  expect(source).toContain("const panelX = realm === 'student' ? undefined : 'Close';");
});
