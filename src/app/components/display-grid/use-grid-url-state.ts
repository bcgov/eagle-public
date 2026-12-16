import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router';
import {
  normalizeSortBy,
  paramsToObject,
  toSearchParams,
  toggleSortDirection,
  type Params,
} from 'app/components/table/table-params';
import { dayOfUrlValue } from 'app/components/filters/filter-object';
import { typeaheadKeywords } from 'app/components/filters/typeahead';
import type { FilterValue, FilterValues } from './types';

export type RecordType = 'projects' | 'documents' | 'activities' | 'commentPeriods';
export type SearchScope = 'names' | 'inside';

export const RECORD_TYPES: RecordType[] = ['projects', 'documents', 'activities', 'commentPeriods'];
export const PAGE_SIZES = [10, 25, 50, 100];

/* Documents: what a bare /search has always listed, from the Angular page through to the design. */
export const DEFAULT_RECORD: RecordType = 'documents';
export const DEFAULT_PAGE_SIZE = 25;
/** Names & details sorts by posted date; inside-document search sorts by match count. */
export const DEFAULT_SORT = '-datePosted';
export const INSIDE_SORT = '-matches';
/** demi-search's own ranking against the keyword; it reads `-score` as "issue no $orderby". */
export const RELEVANCE_SORT = '-score';

/** URL keys the grid owns. Anything else on the query string is a filter id. */
const RESERVED = ['keywords', 'record', 'scope', 'sortBy', 'currentPage', 'pageSize', 'cols'];

/**
 * What `cols` carries once the reader has switched on every column of a record type that starts
 * with one off. An absent `cols` means "the record type's own default", so an empty list needs a
 * value of its own to say the reader chose it. No column key can be `none`.
 */
const NO_HIDDEN_COLUMNS = 'none';

/** One identity, so a caller that names no default columns does not re-parse the URL each render. */
const NO_COLUMNS: string[] = [];

function readHiddenColumns(raw: unknown, byDefault: string[]): string[] {
  if (raw == null || raw === '') return byDefault;
  if (raw === NO_HIDDEN_COLUMNS) return [];
  return String(raw).split(',').filter(Boolean);
}

function writeHiddenColumns(hidden: string[], byDefault: string[]): string | null {
  if (hidden.length > 0) return hidden.join(',');
  return byDefault.length > 0 ? NO_HIDDEN_COLUMNS : null;
}

export interface GridUrlState {
  keywords: string;
  record: RecordType;
  scope: SearchScope;
  sortBy: string;
  /** 1-based, as the API counts pages. */
  currentPage: number;
  pageSize: number;
  /** Columns the reader has switched off. */
  hiddenColumns: string[];
  /** Filter id to value. A multi-value filter carries an array. */
  filters: FilterValues;
}

export interface GridDefaults {
  /** Sort applied when the URL names none and there is no keyword to rank by. */
  defaultSort?: string;
  defaultRecord?: RecordType;
  defaultPageSize?: number;
  /** Columns a record type starts with switched off, until the URL says otherwise. */
  defaultHiddenColumns?: string[];
  /** Date columns, which filter by the `<id>Start` and `<id>End` range. */
  dateFilterIds?: string[];
  /** Other date filters, by the full name on the URL, such as `decisionDateStart`. */
  dateParams?: string[];
}

/**
 * The old year filter (`datePosted=2024`) as the range it stood for, so a saved link still narrows
 * the same way. A bound the URL already holds wins. `null` when there is nothing to rewrite.
 */
export function yearsToRanges(params: Params, dateFilterIds: string[]): Params | null {
  let next: Params | null = null;
  for (const id of dateFilterIds) {
    const year = params[id];
    if (year == null) continue;
    next ??= { ...params };
    next[id] = null;
    if (/^\d{4}$/.test(String(year))) {
      next[`${id}Start`] ||= `${year}-01-01`;
      next[`${id}End`] ||= `${year}-12-31`;
    }
  }
  return next;
}

function readFilterValue(raw: string): FilterValue {
  // A comma is how a multi-select column writes several picks; a single pick stays a string so
  // callers do not have to unwrap one-element arrays everywhere.
  return raw.includes(',') ? raw.split(',').filter((part) => part !== '') : raw;
}

/**
 * The sort in force. One the URL names wins; otherwise a keyword ranks by relevance and no keyword
 * falls back to the record's own order. Relevance with no keyword is no order at all, so a link
 * that kept `-score` after its keyword was cleared reads as the default. `keywords` is the one the
 * request sends: a keyword under the typeahead minimum is not sent, so it does not rank.
 */
function readSort(raw: unknown, scope: SearchScope, keywords: string, defaultSort: string): string {
  const named = raw ? normalizeSortBy(String(raw)) : '';
  if (named && (keywords || named !== RELEVANCE_SORT)) return named;
  if (scope === 'inside') return INSIDE_SORT;
  return keywords ? RELEVANCE_SORT : defaultSort;
}

/** Reads the grid's URL schema off a query string. Pure, so the legacy redirect can reuse it. */
export function parseGridParams(
  search: URLSearchParams,
  defaults: GridDefaults = {},
): GridUrlState {
  const { dateFilterIds = NO_COLUMNS, dateParams = NO_COLUMNS } = defaults;
  const raw = paramsToObject(search);
  const params = yearsToRanges(raw, dateFilterIds) ?? raw;
  const dates = [...dateFilterIds.flatMap((id) => [`${id}Start`, `${id}End`]), ...dateParams];
  const record = RECORD_TYPES.includes(params['record'] as RecordType)
    ? (params['record'] as RecordType)
    : (defaults.defaultRecord ?? DEFAULT_RECORD);
  const scope: SearchScope = params['scope'] === 'inside' ? 'inside' : 'names';

  const page = Number.parseInt(String(params['currentPage'] ?? ''), 10);
  const size = Number.parseInt(String(params['pageSize'] ?? ''), 10);

  const filters: FilterValues = {};
  for (const [key, value] of Object.entries(params)) {
    if (RESERVED.includes(key) || value == null || value === '') continue;
    const text = String(value);
    const read = dates.includes(key) ? dayOfUrlValue(text) : readFilterValue(text);
    if (read !== null) filters[key] = read;
  }

  const keywords = String(params['keywords'] ?? '');

  return {
    keywords,
    record,
    scope,
    sortBy: readSort(
      params['sortBy'],
      scope,
      typeaheadKeywords(keywords).trim(),
      defaults.defaultSort ?? DEFAULT_SORT,
    ),
    currentPage: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: PAGE_SIZES.includes(size) ? size : (defaults.defaultPageSize ?? DEFAULT_PAGE_SIZE),
    hiddenColumns: readHiddenColumns(params['cols'], defaults.defaultHiddenColumns ?? []),
    filters,
  };
}

/** The inverse: state back to a query string, with defaults and empty values left out. */
export function serializeGridParams(
  state: GridUrlState,
  defaults: GridDefaults = {},
): URLSearchParams {
  const out: Params = {
    keywords: state.keywords || null,
    record: state.record === (defaults.defaultRecord ?? DEFAULT_RECORD) ? null : state.record,
    scope: state.scope === 'names' ? null : state.scope,
    sortBy: state.sortBy || null,
    currentPage: state.currentPage > 1 ? state.currentPage : null,
    pageSize:
      state.pageSize === (defaults.defaultPageSize ?? DEFAULT_PAGE_SIZE) ? null : state.pageSize,
    cols: writeHiddenColumns(state.hiddenColumns, defaults.defaultHiddenColumns ?? []),
  };

  for (const [id, value] of Object.entries(state.filters)) {
    const joined = Array.isArray(value) ? value.join(',') : value;
    out[id] = joined || null;
  }

  return toSearchParams(out);
}

export interface GridUrlApi {
  state: GridUrlState;
  setKeyword: (keywords: string) => void;
  setRecord: (record: RecordType) => void;
  setScope: (scope: SearchScope) => void;
  setFilter: (id: string, value: FilterValue | null) => void;
  /** Same key twice flips the direction; a new key starts at `fallback`. */
  setSort: (key: string, fallback?: '+' | '-') => void;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
  setHiddenColumns: (keys: string[]) => void;
  clearFilters: () => void;
  clearAll: () => void;
}

/**
 * The grid's whole reader-visible state, held in the address bar so a view can be linked and
 * shared. Writes replace the history entry: typing a keyword must not fill the back button with
 * one entry per character.
 */
export function useGridUrlState(defaults: GridDefaults = {}): GridUrlApi {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    defaultSort = DEFAULT_SORT,
    defaultRecord = DEFAULT_RECORD,
    defaultPageSize = DEFAULT_PAGE_SIZE,
    defaultHiddenColumns = NO_COLUMNS,
    dateFilterIds = NO_COLUMNS,
    dateParams = NO_COLUMNS,
  } = defaults;

  // Depend on the values, not the options object: a caller passing an object literal would
  // otherwise re-parse the URL on every render.
  const state = useMemo(
    () =>
      parseGridParams(searchParams, {
        defaultSort,
        defaultRecord,
        defaultPageSize,
        defaultHiddenColumns,
        dateFilterIds,
        dateParams,
      }),
    [
      searchParams,
      defaultSort,
      defaultRecord,
      defaultPageSize,
      defaultHiddenColumns,
      dateFilterIds,
      dateParams,
    ],
  );

  /* What was last written, ahead of the render that brings it back: two writes in one event, such
     as a date range cleared at both ends, would otherwise each start from the same old URL. */
  const latest = useRef(searchParams);
  useLayoutEffect(() => {
    latest.current = searchParams;
  }, [searchParams]);

  const write = useCallback(
    (next: Params) => {
      latest.current = toSearchParams(next);
      setSearchParams(latest.current, { replace: true });
    },
    [setSearchParams],
  );

  const current = useCallback(() => paramsToObject(latest.current), []);

  // An old year link is rewritten once, so the address holds the one range the page filters by.
  useEffect(() => {
    const next = yearsToRanges(paramsToObject(searchParams), dateFilterIds);
    if (next) write(next);
  }, [searchParams, dateFilterIds, write]);

  const setKeyword = useCallback(
    (keywords: string) => {
      // A new term can push the reader past the end of the result set, so paging restarts.
      write({ ...current(), keywords: keywords.trim() || null, currentPage: null });
    },
    [current, write],
  );

  const setRecord = useCallback(
    (record: RecordType) => {
      // The keyword carries across record types; filters, sort and scope belong to one type.
      write({
        keywords: state.keywords || null,
        record: record === defaultRecord ? null : record,
      });
    },
    [state.keywords, defaultRecord, write],
  );

  const setScope = useCallback(
    (scope: SearchScope) => {
      write({
        ...current(),
        scope: scope === 'names' ? null : scope,
        // Inside documents ranks by how many passages matched; names & details reads its own
        // default back off the keyword, so no sort is pinned on the way out.
        sortBy: scope === 'inside' ? INSIDE_SORT : null,
        currentPage: null,
      });
    },
    [current, write],
  );

  const setFilter = useCallback(
    (id: string, value: FilterValue | null) => {
      const joined = Array.isArray(value) ? value.join(',') : value;
      write({ ...current(), [id]: joined || null, currentPage: null });
    },
    [current, write],
  );

  const setSort = useCallback(
    (key: string, fallback: '+' | '-' = '+') => {
      const next = toggleSortDirection(state.sortBy, key, fallback);
      write({
        ...current(),
        // Relevance is what a keyword reads by default; pinning it would outlive the keyword.
        sortBy: next === RELEVANCE_SORT ? null : next,
        currentPage: null,
      });
    },
    [current, state.sortBy, write],
  );

  const setPage = useCallback(
    (page: number) => {
      write({ ...current(), currentPage: page > 1 ? page : null });
    },
    [current, write],
  );

  const setPageSize = useCallback(
    (size: number) => {
      write({ ...current(), pageSize: size, currentPage: null });
    },
    [current, write],
  );

  const setHiddenColumns = useCallback(
    (keys: string[]) => {
      write({ ...current(), cols: writeHiddenColumns(keys, defaultHiddenColumns) });
    },
    [current, defaultHiddenColumns, write],
  );

  const clearFilters = useCallback(() => {
    const params = current();
    const kept: Params = {};
    for (const key of RESERVED) {
      if (params[key] != null) kept[key] = params[key];
    }
    kept['currentPage'] = null;
    write(kept);
  }, [current, write]);

  const clearAll = useCallback(() => {
    // What the chip row's "Clear all" undoes: the keyword and every filter. How the reader has
    // arranged the grid — record type, sort, columns, page size — is not a narrowing.
    const params = current();
    write({
      record: params['record'] ?? null,
      scope: params['scope'] ?? null,
      sortBy: params['sortBy'] ?? null,
      pageSize: params['pageSize'] ?? null,
      cols: params['cols'] ?? null,
    });
  }, [current, write]);

  return {
    state,
    setKeyword,
    setRecord,
    setScope,
    setFilter,
    setSort,
    setPage,
    setPageSize,
    setHiddenColumns,
    clearFilters,
    clearAll,
  };
}
