import { forgetStoredAadhaar, readPending, writePending } from '../src/pendingValues';

afterEach(() => localStorage.clear());

describe('unsaved form values in this browser', () => {
  it('are kept without the Aadhaar number, and a step with nothing else is not kept', () => {
    writePending('a1', { 1: { father_name: 'Ramesh', aadhaar_number: '234123412346' }, 2: { aadhaar_number: '234123412346' } });
    expect(JSON.parse(localStorage.getItem('edp.pending.a1')!)).toEqual({ 1: { father_name: 'Ramesh' } });
    writePending('a2', { 1: { aadhaar_number: '234123412346' } });
    expect(localStorage.getItem('edp.pending.a2')).toBeNull();
  });

  it('are read without an Aadhaar number an earlier version stored', () => {
    localStorage.setItem('edp.pending.a1', JSON.stringify({ 1: { aadhaar_number: '234123412346', taluka: 'Haveli' } }));
    expect(readPending('a1')).toEqual({ 1: { taluka: 'Haveli' } });
    localStorage.setItem('edp.pending.a2', 'not json');
    expect(readPending('a2')).toEqual({});
  });

  it('on loading the portal, every account loses its stored Aadhaar number and keeps the rest; other keys stay', () => {
    localStorage.setItem('edp.pending.a1', JSON.stringify({ 1: { aadhaar_number: '234123412346', taluka: 'Haveli' } }));
    localStorage.setItem('edp.pending.manage.s7', JSON.stringify({ 1: { aadhaar_number: '987698769876' } }));
    localStorage.setItem('edp.pending.manage.s8', '{broken');
    localStorage.setItem('edp.pending.manage.s9', JSON.stringify(null));
    localStorage.setItem('edp.lang', 'mr');
    forgetStoredAadhaar();
    expect(JSON.parse(localStorage.getItem('edp.pending.a1')!)).toEqual({ 1: { taluka: 'Haveli' } });
    expect(localStorage.getItem('edp.pending.manage.s7')).toBeNull();
    expect(localStorage.getItem('edp.pending.manage.s8')).toBeNull();
    expect(localStorage.getItem('edp.pending.manage.s9')).toBeNull();
    expect(localStorage.getItem('edp.lang')).toBe('mr');
    expect(Object.keys(localStorage).join(' ')).not.toMatch(/aadhaar/);
  });
});
