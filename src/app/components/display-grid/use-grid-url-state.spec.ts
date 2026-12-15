import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import {
  parseGridParams,
  serializeGridParams,
  useGridUrlState,
  type GridDefaults,
  type GridUrlApi,
} from './use-grid-url-state';

/** The hook plus the address it has written, so a spec can assert on the URL the reader can copy. */
function renderGrid(initial = '/search', defaults: GridDefaults = {}) {
  function wrapper({ children }: { children: ReactNode }) {
    return createElement(MemoryRouter, { initialEntries: [initial] }, children);
  }
  return renderHook(
    (): { grid: GridUrlApi; search: string } => ({
      grid: useGridUrlState(defaults),
      search: useLocation().search,
    }),
    { wrapper },
  );
}

/** A record type whose own order is by name, as the projects tab's is. */
const PROJECTS: GridDefaults = { defaultSort: '+name' };

/** A record type that starts with one column switched off, the way projects hides Last updated. */
const HIDES_DATE: GridDefaults = { defaultHiddenColumns: ['dateUpdated'] };

/** A record type with a date column, which filters by `datePostedStart` and `datePostedEnd`. */
const DATE_COLUMN: GridDefaults = { dateFilterIds: ['datePosted'] };

function params(search: string): URLSearchParams {
  return new URLSearchParams(search);
}

describe('parseGridParams', () => {
  it('falls back to the defaults the plan names', () => {
    const state = parseGridParams(params(''));

    expect(state).toMatchObject({
      keywords: '',
      record: 'documents',
      scope: 'names',
      sortBy: '-datePosted',
      currentPage: 1,
      pageSize: 25,
      hiddenColumns: [],
      filters: {},
    });
  });

  it('refuses a record type and a page size it does not know', () => {
    const state = parseGridParams(params('?record=recipes&pageSize=37'));

    expect(state.record).toBe('documents');
    expect(state.pageSize).toBe(25);
  });

  it('restores a sort sign the form decoder ate', () => {
    expect(parseGridParams(params('?sortBy= name')).sortBy).toBe('+name');
  });

  it('sorts by match count when the scope is inside documents', () => {
    expect(parseGridParams(params('?scope=inside')).sortBy).toBe('-matches');
  });

  it('ranks by relevance when a keyword is set and the address names no sort', () => {
    const state = parseGridParams(params('?keywords=trans&record=projects'), PROJECTS);

    expect(state.sortBy).toBe('-score');
  });

  it('uses the record type default for a keyword too short to be sent', () => {
    expect(parseGridParams(params('?keywords=a&record=projects'), PROJECTS).sortBy).toBe('+name');
  });

  it('keeps a sort the address names over relevance when a keyword is set', () => {
    const state = parseGridParams(params('?keywords=trans&sortBy=-name'), PROJECTS);

    expect(state.sortBy).toBe('-name');
  });

  it("uses the record type's own sort when there is no keyword", () => {
    expect(parseGridParams(params('?record=projects'), PROJECTS).sortBy).toBe('+name');
  });

  it('reads a relevance sort with no keyword as the record type default', () => {
    expect(parseGridParams(params('?sortBy=-score'), PROJECTS).sortBy).toBe('+name');
  });

  it('treats every other param as a filter, comma lists as several values', () => {
    const state = parseGridParams(params('?type=Amendment,Order&milestone=Construction'));

    expect(state.filters).toEqual({ type: ['Amendment', 'Order'], milestone: 'Construction' });
  });

  it('reads the hidden columns off cols', () => {
    expect(parseGridParams(params('?cols=status,phase')).hiddenColumns).toEqual([
      'status',
      'phase',
    ]);
  });

  it("hides the record type's own columns when the address names none", () => {
    expect(parseGridParams(params(''), HIDES_DATE).hiddenColumns).toEqual(['dateUpdated']);
  });

  it('reads cols=none as the reader having switched every column back on', () => {
    expect(parseGridParams(params('?cols=none'), HIDES_DATE).hiddenColumns).toEqual([]);
  });

  it('lets a named column list win over the record type defaults', () => {
    expect(parseGridParams(params('?cols=region'), HIDES_DATE).hiddenColumns).toEqual(['region']);
  });
});

describe('serializeGridParams', () => {
  it('leaves defaults and empty values out of the address', () => {
    const state = parseGridParams(params(''));

    expect(serializeGridParams({ ...state, sortBy: '' }).toString()).toBe('');
  });

  it('round-trips a narrowed view', () => {
    const search = '?keywords=sediment&record=documents&type=Amendment,Order&currentPage=3';
    const state = parseGridParams(params(search));

    const round = parseGridParams(serializeGridParams(state));
    expect(round).toEqual(state);
  });

  it('writes cols=none when a record type that hides a column has none hidden', () => {
    const state = parseGridParams(params(''), HIDES_DATE);

    const search = serializeGridParams({ ...state, hiddenColumns: [] }, HIDES_DATE);
    expect(search.get('cols')).toBe('none');
  });

  it('round-trips "every column on" rather than reading it back as the default', () => {
    const state = parseGridParams(params('?cols=none'), HIDES_DATE);
    expect(state.hiddenColumns).toEqual([]);

    const round = parseGridParams(serializeGridParams(state, HIDES_DATE), HIDES_DATE);
    expect(round.hiddenColumns).toEqual([]);
  });

  it('leaves cols off when the record type hides nothing of its own', () => {
    const state = parseGridParams(params(''));

    expect(serializeGridParams({ ...state, hiddenColumns: [] }).get('cols')).toBeNull();
  });
});

describe('useGridUrlState', () => {
  it('writes the keyword and returns to the first page', () => {
    const { result } = renderGrid('/search?currentPage=4');

    act(() => result.current.grid.setKeyword('  sediment  '));

    expect(params(result.current.search).get('keywords')).toBe('sediment');
    expect(result.current.grid.state.currentPage).toBe(1);
  });

  it('keeps only the keyword when the record type changes', () => {
    const { result } = renderGrid(
      '/search?keywords=sediment&record=documents&scope=inside&type=Order&sortBy=-matches&cols=phase&currentPage=5',
    );

    act(() => result.current.grid.setRecord('activities'));

    const next = params(result.current.search);
    expect(next.get('keywords')).toBe('sediment');
    expect(next.get('record')).toBe('activities');
    expect(next.get('scope')).toBeNull();
    expect(next.get('type')).toBeNull();
    expect(next.get('sortBy')).toBeNull();
    expect(next.get('cols')).toBeNull();
    expect(next.get('currentPage')).toBeNull();
  });

  it('drops the record param when the type returns to the default', () => {
    const { result } = renderGrid('/search?record=projects');

    act(() => result.current.grid.setRecord('documents'));

    expect(params(result.current.search).get('record')).toBeNull();
    expect(result.current.grid.state.record).toBe('documents');
  });

  it('sorts by match count inside documents and by date back in names and details', () => {
    const { result } = renderGrid('/search?record=documents');

    act(() => result.current.grid.setScope('inside'));
    expect(params(result.current.search).get('sortBy')).toBe('-matches');
    expect(result.current.grid.state.scope).toBe('inside');

    act(() => result.current.grid.setScope('names'));
    expect(result.current.grid.state.sortBy).toBe('-datePosted');
    expect(params(result.current.search).get('scope')).toBeNull();
  });

  it('returns to relevance, not the names default, when a keyword search leaves inside', () => {
    const { result } = renderGrid('/search?keywords=trans&scope=inside&sortBy=-matches');

    act(() => result.current.grid.setScope('names'));

    expect(result.current.grid.state.sortBy).toBe('-score');
  });

  it('applies a filter, joins several values and returns to the first page', () => {
    const { result } = renderGrid('/search?currentPage=6');

    act(() => result.current.grid.setFilter('type', ['Amendment', 'Order']));

    expect(params(result.current.search).get('type')).toBe('Amendment,Order');
    expect(params(result.current.search).get('currentPage')).toBeNull();
    expect(result.current.grid.state.filters['type']).toEqual(['Amendment', 'Order']);
  });

  it('removes a filter set to null', () => {
    const { result } = renderGrid('/search?type=Order');

    act(() => result.current.grid.setFilter('type', null));

    expect(params(result.current.search).get('type')).toBeNull();
  });

  it('keeps both of two filter writes made in one event', () => {
    const { result } = renderGrid('/search?datePostedStart=2024-01-01&datePostedEnd=2024-12-31');

    act(() => {
      result.current.grid.setFilter('datePostedStart', null);
      result.current.grid.setFilter('datePostedEnd', null);
    });

    expect(result.current.search).toBe('');
  });

  it("rewrites an old link's year as the whole-year range on the address", () => {
    const { result } = renderGrid('/search?datePosted=2024', DATE_COLUMN);

    const address = params(result.current.search);
    expect(address.has('datePosted')).toBe(false);
    expect(address.get('datePostedStart')).toBe('2024-01-01');
    expect(address.get('datePostedEnd')).toBe('2024-12-31');
  });

  it("keeps a bound the address already holds over an old link's year", () => {
    const { result } = renderGrid('/search?datePosted=2024&datePostedEnd=2024-03-31', DATE_COLUMN);

    expect(result.current.grid.state.filters).toEqual({
      datePostedStart: '2024-01-01',
      datePostedEnd: '2024-03-31',
    });
  });

  it("keeps a start bound the address already holds over an old link's year", () => {
    const { result } = renderGrid(
      '/search?datePosted=2024&datePostedStart=2024-02-01',
      DATE_COLUMN,
    );

    expect(result.current.grid.state.filters).toEqual({
      datePostedStart: '2024-02-01',
      datePostedEnd: '2024-12-31',
    });
  });

  it('drops a year param that holds no year', () => {
    const { result } = renderGrid('/search?datePosted=lately', DATE_COLUMN);

    expect(result.current.search).toBe('');
    expect(result.current.grid.state.filters).toEqual({});
  });

  it('flips the direction on a second click of the same column and returns to the first page', () => {
    const { result } = renderGrid('/search?currentPage=3');

    act(() => result.current.grid.setSort('name'));
    expect(params(result.current.search).get('sortBy')).toBe('+name');
    expect(params(result.current.search).get('currentPage')).toBeNull();

    act(() => result.current.grid.setSort('name'));
    expect(params(result.current.search).get('sortBy')).toBe('-name');
  });

  it('starts a date column newest first when it is not the column already sorted', () => {
    const { result } = renderGrid('/search?sortBy=%2Bname');

    act(() => result.current.grid.setSort('datePosted', '-'));

    expect(params(result.current.search).get('sortBy')).toBe('-datePosted');
  });

  it('flips the default sort column rather than restarting it', () => {
    const { result } = renderGrid();

    act(() => result.current.grid.setSort('datePosted', '-'));

    expect(params(result.current.search).get('sortBy')).toBe('+datePosted');
  });

  it('keeps the page out of the address on page one', () => {
    const { result } = renderGrid('/search?currentPage=4');

    act(() => result.current.grid.setPage(1));

    expect(params(result.current.search).get('currentPage')).toBeNull();
    expect(result.current.grid.state.currentPage).toBe(1);
  });

  it('returns to the first page when the page size changes', () => {
    const { result } = renderGrid('/search?currentPage=4');

    act(() => result.current.grid.setPageSize(100));

    expect(params(result.current.search).get('pageSize')).toBe('100');
    expect(params(result.current.search).get('currentPage')).toBeNull();
  });

  it('records the hidden columns and drops the param once every column is back', () => {
    const { result } = renderGrid();

    act(() => result.current.grid.setHiddenColumns(['status', 'phase']));
    expect(params(result.current.search).get('cols')).toBe('status,phase');

    act(() => result.current.grid.setHiddenColumns([]));
    expect(params(result.current.search).get('cols')).toBeNull();
  });

  it('starts a record type on its own hidden columns, with nothing on the address', () => {
    const { result } = renderGrid('/search?record=projects', HIDES_DATE);

    expect(result.current.grid.state.hiddenColumns).toEqual(['dateUpdated']);
    expect(params(result.current.search).get('cols')).toBeNull();
  });

  it('records switching that column on as cols=none, so a reload keeps it on', () => {
    const { result } = renderGrid('/search?record=projects', HIDES_DATE);

    act(() => result.current.grid.setHiddenColumns([]));

    expect(params(result.current.search).get('cols')).toBe('none');
    expect(result.current.grid.state.hiddenColumns).toEqual([]);
  });

  it('clears the filters but keeps the keyword and the arrangement', () => {
    const { result } = renderGrid(
      '/search?keywords=sediment&record=documents&type=Order&pageSize=50&currentPage=3',
    );

    act(() => result.current.grid.clearFilters());

    const next = params(result.current.search);
    expect(next.get('type')).toBeNull();
    expect(next.get('keywords')).toBe('sediment');
    expect(next.get('pageSize')).toBe('50');
    expect(next.get('currentPage')).toBeNull();
  });

  it('clears the keyword and the filters together, leaving the arrangement', () => {
    const { result } = renderGrid(
      '/search?keywords=sediment&record=documents&type=Order&sortBy=-datePosted&pageSize=50',
    );

    act(() => result.current.grid.clearAll());

    const next = params(result.current.search);
    expect(next.get('keywords')).toBeNull();
    expect(next.get('type')).toBeNull();
    expect(next.get('record')).toBe('documents');
    expect(next.get('sortBy')).toBe('-datePosted');
    expect(next.get('pageSize')).toBe('50');
  });

  it('ranks by relevance once a keyword is typed, and by the default once it is cleared', () => {
    const { result } = renderGrid('/search?record=projects', PROJECTS);

    act(() => result.current.grid.setKeyword('trans'));
    expect(result.current.grid.state.sortBy).toBe('-score');

    act(() => result.current.grid.setKeyword(''));
    expect(result.current.grid.state.sortBy).toBe('+name');
  });

  it('keeps a sort the reader picked when the keyword changes or is cleared', () => {
    const { result } = renderGrid('/search?record=projects&sortBy=-name', PROJECTS);

    act(() => result.current.grid.setKeyword('trans'));
    expect(result.current.grid.state.sortBy).toBe('-name');

    act(() => result.current.grid.setKeyword(''));
    expect(result.current.grid.state.sortBy).toBe('-name');
  });

  it('clears the sort from the address when the reader picks relevance', () => {
    const { result } = renderGrid('/search?keywords=trans&sortBy=%2Bname', PROJECTS);

    act(() => result.current.grid.setSort('score', '-'));

    expect(params(result.current.search).get('sortBy')).toBeNull();
    expect(result.current.grid.state.sortBy).toBe('-score');
  });

  it('keeps the rest of the view when only the keyword changes', () => {
    const { result } = renderGrid('/search?record=documents&type=Order&cols=phase&pageSize=50');

    act(() => result.current.grid.setKeyword('sediment'));

    const next = params(result.current.search);
    expect(next.get('record')).toBe('documents');
    expect(next.get('type')).toBe('Order');
    expect(next.get('cols')).toBe('phase');
    expect(next.get('pageSize')).toBe('50');
  });
});
