/**
 * Filter definitions for the search filter template. `id` is the key the API filters on
 * (`and[<id>]=...`) and the key the value is stored under; `name` is the label.
 */
export class FilterObject {
  constructor(
    public id: string,
    public type: FilterType,
    public name: string,
    public filterDefinition: any,
    public itemPanelSize: number | null = null,
  ) {}
}

export enum FilterType {
  DateRange = 'date-range',
  Dropdown = 'dropdown',
  MultiSelect = 'multi-select',
  Checkbox = 'check-box',
  RadioPicker = 'radio-picker',
  SliderToggle = 'slider-toggle',
}

/** Maps a date range filter onto the two URL/API params it writes. */
export class DateFilterDefinition {
  constructor(
    public startDateId: string,
    public startDateLabel = 'Start Date',
    public endDateId: string,
    public endDateLabel = 'End Date',
    public minDate = new Date('01-01-1900'),
    public maxDate = new Date(),
  ) {}
}

export class FilterGroupObject {
  constructor(
    public name: string,
    public labelPrefix: string,
    public labelPostfix: string,
  ) {}
}

/**
 * Typeahead multi-select. `matchId` means URL values are option `id`/`code`s to be resolved back
 * to option objects; without it the raw URL string is kept.
 */
export class MultiSelectDefinition {
  constructor(
    public options: any[] = [],
    public selectedOptions: any[] = [],
    public group: FilterGroupObject | null = null,
    public collection: FilterObject[] | null = null,
    public matchId = false,
  ) {}
}

export type FilterValues = Record<string, any>;

export interface SearchPackage {
  keywords: string;
  keywordsChanged: boolean;
  subset: string | null;
  filters: Record<string, any>;
}

/** Splits a comma-joined URL value back into the option objects the multi-select renders. */
function resolveOptions(raw: string, options: any[]): any[] {
  const wanted = decodeURIComponent(raw).split(',');
  const matched = options.filter(
    (option) => wanted.includes(option.id) || wanted.includes(option.code),
  );
  return matched.length > 0 ? matched : wanted.filter((value) => value !== '');
}

/**
 * Typed text as yyyy-mm-dd, with or without the dashes. `null` unless it is a real calendar day:
 * the round trip through `Date` refuses a 31st of February, which the pattern alone accepts.
 */
export function parseIsoDate(text: string): string | null {
  const typed = text.trim();
  const iso = /^\d{8}$/.test(typed)
    ? `${typed.slice(0, 4)}-${typed.slice(4, 6)}-${typed.slice(6)}`
    : typed;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const at = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Links saved from the Angular site hold a full ISO time where the filters take a day. */
function withoutTime(value: string): string {
  return value.replace(/T.*$/, '');
}

/** The real calendar day a URL value names, as yyyy-mm-dd, or `null`. */
export function dayOfUrlValue(value: string): string | null {
  return parseIsoDate(withoutTime(value));
}

/** Seeds the filter form from URL params, mirroring the Angular form group construction. */
export function initialFilterValues(
  filters: FilterObject[],
  urlValues: FilterValues = {},
): FilterValues {
  const values: FilterValues = {};

  for (const filter of filters) {
    if (filter.type === FilterType.DateRange) {
      const { startDateId, endDateId } = filter.filterDefinition;
      // A day that does not exist is kept: the host queries by the raw URL, so the form shows it.
      for (const id of [startDateId, endDateId]) {
        if (urlValues[id]) values[id] = withoutTime(String(urlValues[id]));
      }
    } else if (filter.type === FilterType.MultiSelect) {
      if (urlValues[filter.id]) {
        values[filter.id] = resolveOptions(
          String(urlValues[filter.id]),
          filter.filterDefinition.options ?? [],
        );
      } else if (filter.filterDefinition.selectedOptions?.length) {
        values[filter.id] = filter.filterDefinition.selectedOptions;
      }
    } else if (urlValues[filter.id]) {
      values[filter.id] = urlValues[filter.id];
    }
  }

  return values;
}

/** Turns the filter form values into the package the host component navigates with. */
export function buildSearchPackage(
  filters: FilterObject[],
  values: FilterValues,
  keywords: string,
  keywordsChanged: boolean,
): SearchPackage {
  const searchFilters: Record<string, any> = {};

  for (const filter of filters) {
    if (filter.type === FilterType.DateRange) {
      const { startDateId, endDateId } = filter.filterDefinition;
      for (const id of [startDateId, endDateId]) {
        const value = values[id];
        if (!value) continue;
        const date = new Date(value);
        if (!isNaN(date.getTime())) {
          searchFilters[id] = date.toISOString();
        }
      }
    } else if (filter.type === FilterType.MultiSelect) {
      const selected: any[] = values[filter.id] ?? [];
      if (selected.length > 0) {
        searchFilters[filter.id] = selected.map((item) => item.id ?? item.code ?? item);
      }
    } else if (values[filter.id]) {
      searchFilters[filter.id] = values[filter.id];
    }
  }

  return { keywords, keywordsChanged, subset: null, filters: searchFilters };
}

export function hasActiveFilters(values: FilterValues, keywords: string): boolean {
  if (keywords) {
    return true;
  }

  return Object.values(values).some((value) => {
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'string') return value.trim() !== '';
    return !!value;
  });
}
