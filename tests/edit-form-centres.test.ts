import { ownCentresOnly } from '../src/pages/manage/EditFormPage';
import type { Admin, Options } from '../src/types';

/* The panel's Edit form: the Centre offers only the user's centres, so another centre and its technologies are never shown. */
const centre = (id: string, name: string) => ({ id, name, code: id.toUpperCase(), district_name: 'Pune' });
const OPTIONS = {
  centres: [centre('c1', 'Pune Centre'), centre('c2', 'Satara Centre'), centre('c3', 'Nashik Centre')],
  centre_technologies: { c1: ['T01'], c2: ['T02'], c3: ['T03'] },
} as unknown as Options;
const userOf = (over: Partial<Admin>) => ({ is_super: false, all_centres: false, centres: null, ...over }) as Admin;
const ids = (o: Options) => (o.centres ?? []).map((c) => c.id);

describe('ownCentresOnly', () => {
  it("a user of some centres: only theirs (any capitals), and the student's own", () => {
    const abc = userOf({ centres: [{ id: 'C1', name: 'Pune Centre' }, { id: 'c2', name: 'Satara Centre' }] as Admin['centres'] });
    expect(ids(ownCentresOnly(OPTIONS, abc, 'c1'))).toEqual(['c1', 'c2']);
    const pune = userOf({ centres: [{ id: 'c1', name: 'Pune Centre' }] as Admin['centres'] });
    expect(ids(ownCentresOnly(OPTIONS, pune, 'c1'))).toEqual(['c1']);
    expect(ids(ownCentresOnly(OPTIONS, pune, 'C3'))).toEqual(['c1', 'c3']);
    /* Nothing else changes. */
    expect(ownCentresOnly(OPTIONS, pune, 'c1').centre_technologies).toBe(OPTIONS.centre_technologies);
  });

  it('a user of every centre, the Super Admin and no user: every centre, as before', () => {
    expect(ownCentresOnly(OPTIONS, userOf({ all_centres: true }), 'c1')).toBe(OPTIONS);
    expect(ownCentresOnly(OPTIONS, userOf({ is_super: true, centres: null }), 'c1')).toBe(OPTIONS);
    expect(ownCentresOnly(OPTIONS, null, 'c1')).toBe(OPTIONS);
  });
});
