import { ddmmyyyy, fmtDate, fmtDateTime24 } from '../src/components/ui';
import { whenText } from '../src/pages/manage/masters/shared';
import { fieldText, fmtDateTime, fmtDay, fmtMonth } from '../src/pages/manage/officer/utils';

/* Every date the screens show reads DD/MM/YYYY; a time beside it stays, in the program's time zone (Asia/Kolkata). */
describe('fmtDate', () => {
  it('shows a moment as DD/MM/YYYY with its time in Asia/Kolkata', () => {
    expect(fmtDate('2026-12-14T10:35:00Z')).toBe('14/12/2026, 04:05 pm');
    expect(fmtDate('2026-12-14T10:35:00.000+00:00')).toBe('14/12/2026, 04:05 pm');
    expect(fmtDate('2027-03-02T05:00:00Z')).toBe('02/03/2027, 10:30 am');
  });

  it('pads the day, the month and the hour, and writes midnight and noon as 12', () => {
    expect(fmtDate('2026-01-04T18:30:00Z')).toBe('05/01/2026, 12:00 am');
    expect(fmtDate('2026-01-05T06:30:00Z')).toBe('05/01/2026, 12:00 pm');
    expect(fmtDate('2026-01-05T03:31:00Z')).toBe('05/01/2026, 09:01 am');
  });

  it("takes the day where the program is run, not the moment's UTC day", () => {
    /* 20:00 UTC on 13 December is 1:30 am on 14 December in Asia/Kolkata. */
    expect(fmtDate('2026-12-13T20:00:00Z')).toBe('14/12/2026, 01:30 am');
    expect(fmtDate('2026-12-13T20:00:00Z', false)).toBe('14/12/2026');
  });

  it('leaves out the time when asked', () => {
    expect(fmtDate('2026-12-14T10:35:00Z', false)).toBe('14/12/2026');
  });

  it('shows a calendar day (YYYY-MM-DD) as that day, with no time and no time-zone shift', () => {
    expect(fmtDate('2026-03-02')).toBe('02/03/2026');
    expect(fmtDate('2026-12-31', false)).toBe('31/12/2026');
  });

  it('says — for none and shows any other text as it came, never read month first', () => {
    for (const none of [null, undefined, '']) expect(fmtDate(none)).toBe('—');
    expect(fmtDate('05/06/2023')).toBe('05/06/2023');
    expect(fmtDate('Not given')).toBe('Not given');
    expect(fmtDate('2026-13-45T99:99:00Z')).toBe('2026-13-45T99:99:00Z');
  });

  it('never shows a month name or an unpadded day or month', () => {
    for (let m = 0; m < 12; m++) {
      const text = fmtDate(new Date(Date.UTC(2026, m, 1, 6, 0)).toISOString());
      expect(text).toMatch(/^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2} (am|pm)$/);
    }
  });
});

describe('ddmmyyyy', () => {
  it('shows a day, or the day of a moment, as DD/MM/YYYY', () => {
    expect(ddmmyyyy('2002-06-01')).toBe('01/06/2002');
    expect(ddmmyyyy('2026-12-13T20:00:00Z')).toBe('14/12/2026');
  });

  it('says — for none and keeps other text', () => {
    expect(ddmmyyyy('')).toBe('—');
    expect(ddmmyyyy(null)).toBe('—');
    expect(ddmmyyyy('10:30')).toBe('10:30');
  });
});

describe('fmtDateTime24', () => {
  it('shows a moment as DD/MM/YYYY with a 24-hour time in Asia/Kolkata, no am/pm', () => {
    expect(fmtDateTime24('2026-12-14T10:35:00Z')).toBe('14/12/2026, 16:05');
    expect(fmtDateTime24('2027-01-20T09:05:00.000Z')).toBe('20/01/2027, 14:35');
    expect(fmtDateTime24('2026-01-05T03:31:00Z')).toBe('05/01/2026, 09:01');
  });

  it('writes midnight as 00:00 of the next day where the program is run, and noon as 12:00', () => {
    expect(fmtDateTime24('2026-01-04T18:30:00Z')).toBe('05/01/2026, 00:00');
    expect(fmtDateTime24('2026-01-05T06:30:00Z')).toBe('05/01/2026, 12:00');
    expect(fmtDateTime24('2026-12-13T20:00:00Z')).toBe('14/12/2026, 01:30');
  });

  it('shows anything that is not a moment as ddmmyyyy does', () => {
    expect(fmtDateTime24('2026-03-02')).toBe('02/03/2026');
    for (const none of [null, undefined, '']) expect(fmtDateTime24(none)).toBe('—');
    expect(fmtDateTime24('Not given')).toBe('Not given');
    expect(fmtDateTime24('2026-13-45T99:99:00Z')).toBe('2026-13-45T99:99:00Z');
  });

  it('never shows an unpadded day, month or hour', () => {
    for (let h = 0; h < 24; h++) {
      expect(fmtDateTime24(new Date(Date.UTC(2026, 0, 1, h, 0)).toISOString())).toMatch(/^\d{2}\/\d{2}\/\d{4}, ([01]\d|2[0-3]):\d{2}$/);
    }
  });
});

describe('the other date helpers go through fmtDate', () => {
  it("the officers' screens", () => {
    expect(fmtDateTime('2026-12-02T12:19:11Z')).toBe('02/12/2026, 05:49 pm');
    expect(fmtDateTime(null)).toBe('—');
    expect(fmtDay('2026-12-01')).toBe('01/12/2026');
    expect(fmtDay(null)).toBe('—');
    expect(fmtDay('Not a day')).toBe('Not a day');
    expect(fmtMonth('2024-06')).toBe('06/2024');
    expect(fieldText({ type: 'DATE', text: '2002-06-01' })).toBe('01/06/2002');
    expect(fieldText({ type: 'MONTH', text: '2024-06' })).toBe('06/2024');
    expect(fieldText({ type: 'DATE', text: '' })).toBe('—');
  });

  it("the masters' pages", () => {
    expect(whenText('2026-12-14T10:35:00Z')).toBe('14/12/2026, 04:05 pm');
    expect(whenText(null)).toBe('');
  });
});
