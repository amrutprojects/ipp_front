import {
  anyBatchFilter,
  batchFiltersFromAddress,
  batchFiltersToAddress,
  batchListQuery,
  batchRangeIssue,
  NO_BATCH_FILTERS,
  type BatchFilters,
} from '../src/pages/manage/BatchFilters';

const C1 = 'c1111111-1111-4111-8111-111111111111';
const SET: BatchFilters = {
  search: 'pune',
  centre_id: C1,
  district_id: '',
  technology_id: '',
  delivery_mode: 'BLENDED',
  status: 'ONGOING',
  capacity: 'COMPLETE',
  place: 'APPROVED',
  rejected: 'NO',
  created_from: '2026-11-01',
  created_to: '',
  start_from: '',
  start_to: '2026-12-31',
  sort: 'NAME_DESC',
};

describe('Batch filters in the address', () => {
  it('writes only what is set, and reads it back as it was', () => {
    const address = batchFiltersToAddress(SET);
    expect(Object.fromEntries(address)).toEqual({
      search: 'pune',
      centre_id: C1,
      delivery_mode: 'BLENDED',
      status: 'ONGOING',
      capacity: 'COMPLETE',
      place: 'APPROVED',
      rejected: 'NO',
      created_from: '2026-11-01',
      start_to: '2026-12-31',
      sort: 'NAME_DESC',
    });
    expect(batchFiltersFromAddress(address)).toEqual(SET);
    /* Newest first is the default: not written. */
    expect(batchFiltersToAddress(NO_BATCH_FILTERS).toString()).toBe('');
  });

  it('leaves out a value the list does not offer', () => {
    const read = batchFiltersFromAddress(
      new URLSearchParams('status=STARTED&place=BATCH&centre_id=c1&created_to=2026-13&sort=SIZE&rejected=yes&delivery_mode=online'),
    );
    expect(read).toEqual(NO_BATCH_FILTERS);
  });

  it('asks the list for what is set, with the order as sortBy / sortOrder', () => {
    const query = batchListQuery(SET);
    expect(Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined))).toEqual({
      search: 'pune',
      centre_id: C1,
      delivery_mode: 'BLENDED',
      status: 'ONGOING',
      capacity: 'COMPLETE',
      place: 'APPROVED',
      rejected: 'NO',
      created_from: '2026-11-01',
      start_to: '2026-12-31',
      sortBy: 'name',
      sortOrder: 'DESC',
    });
    expect(Object.values(batchListQuery(NO_BATCH_FILTERS)).filter((v) => v !== undefined)).toEqual([]);
  });

  it('knows when anything is set (the order aside) and when a date range is wrong', () => {
    expect(anyBatchFilter(NO_BATCH_FILTERS)).toBe(false);
    expect(anyBatchFilter({ ...NO_BATCH_FILTERS, sort: 'OLDEST' })).toBe(false);
    expect(anyBatchFilter({ ...NO_BATCH_FILTERS, rejected: 'YES' })).toBe(true);
    expect(batchRangeIssue(SET)).toBe('');
    expect(batchRangeIssue({ ...SET, created_to: '2026-10-31' })).toBe('End date must be on or after the start date');
    expect(batchRangeIssue({ ...SET, start_from: '2027-01-01' })).toBe('End date must be on or after the start date');
    expect(batchRangeIssue({ ...SET, start_from: '2026-12-31' })).toBe('');
  });
});
