import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { track } from 'app/analytics/analytics';
import { DisplayGrid } from 'app/components/display-grid/display-grid';
import { sortStateOf } from 'app/components/display-grid/grid-helpers';
import { GridToolbar } from 'app/components/display-grid/grid-toolbar';
import type { ListRowField } from 'app/components/display-grid/list-row';
import { SearchFilterTemplate } from 'app/components/filters/search-filter-template';
import type { SearchPackage } from 'app/components/filters/filter-object';
import { toggleDocument } from 'app/components/table/document-row';
import { tableObject } from 'app/components/table/table-object';
import {
  getFiltersFromParams,
  getFiltersFromSearchPackage,
  paramsToObject,
  toggleSortDirection,
  toSearchParams,
  updateTableObjectWithUrlParams,
  type Params,
} from 'app/components/table/table-params';
import { useTable, type TableQueryConfig } from 'app/components/table/use-table';
import { usePageSelection } from 'app/components/table/use-page-selection';
import { bulkDownloadEnabled } from 'app/config/config';
import {
  clearSelection,
  openSelectionReview,
  selectAllMatching,
  toSize,
  useSelection,
  type SelectedDocument,
} from 'app/state/bulk-download';
import { ANONYMOUS_ROW_DEPTH, documentFilters, reachableTotal } from 'app/api/document';
import { createProjectTabModifiers, idToListName } from 'app/utils/utils';
import { documentColumns, type DocumentRow } from './document-columns';
import { buildDocumentFilters, DATE_FILTER_LIST, filterListFrom } from './document-filters';
import { useProjectContext } from './project-context';
import './project-document-tab.css';

interface ProjectDocumentTabProps {
  tableId: string;
  emptyMessage: string;
  /** Renders the featured-star column. */
  showFeatured?: boolean;
  /**
   * `Constants.optionalProjectDocTabs` key. Set for the Application / Certificate / Amendment
   * tabs, which select documents by type and milestone; the main Documents tab lists them all.
   */
  tabKey?: string;
  /** Advanced filter ids mapped to their panel widths. Omitted means no filter panel at all. */
  panelSizes?: Record<string, number>;
  /** Groups multi-select options by the legislation year they belong to. */
  groupedFilters?: boolean;
  /** Reports filter use to analytics. Only the main Documents tab does. */
  trackFilters?: boolean;
}

/** A row off the page or off select-all, which type `datePosted` differently. */
type SelectableRow = Pick<DocumentRow, '_id' | 'displayName' | 'type' | 'internalSize'> & {
  datePosted?: string | Date;
  project?: string;
  projectName?: string;
};

/** Counts by filter, for the Document Filters Applied analytics event. */
function countFilters(queryFilters: Params): Record<string, number | boolean> {
  const count = (value: unknown) => (value == null ? 0 : Array.isArray(value) ? value.length : 1);
  const counts = {
    milestone: count(queryFilters['milestone']),
    type: count(queryFilters['type']),
    documentAuthorType: count(queryFilters['documentAuthorType']),
    projectPhase: count(queryFilters['projectPhase']),
    hasDateRange: !!(queryFilters['datePostedStart'] || queryFilters['datePostedEnd']),
  };
  return {
    ...counts,
    total:
      counts.milestone +
      counts.type +
      counts.documentAuthorType +
      counts.projectPhase +
      (counts.hasDateRange ? 1 : 0),
  };
}

/**
 * The document grid shared by the Documents, Application, Certificate and Amendment tabs. They
 * differ only in which documents they select, whether they offer filters, and their empty message.
 */
export function ProjectDocumentTab({
  tableId,
  emptyMessage,
  showFeatured = false,
  tabKey,
  panelSizes,
  groupedFilters = false,
  trackFilters = false,
}: ProjectDocumentTabProps) {
  const { project, projId, lists } = useProjectContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(() => paramsToObject(searchParams), [searchParams]);

  const filterList = useMemo(() => (panelSizes ? filterListFrom(panelSizes) : []), [panelSizes]);
  const filters = useMemo(
    () => (panelSizes ? buildDocumentFilters(lists, panelSizes, groupedFilters) : []),
    [lists, panelSizes, groupedFilters],
  );

  // The paging, sort and page size the URL carries, with this table's defaults behind them.
  const base = useMemo(
    () => updateTableObjectWithUrlParams(params, tableObject({ tableId })),
    [params, tableId],
  );

  const activeFilters = useMemo(
    () => (panelSizes ? getFiltersFromParams(params, [...filterList, ...DATE_FILTER_LIST]) : {}),
    [params, panelSizes, filterList],
  );

  const query: TableQueryConfig = useMemo(
    () => ({
      projId,
      // The optional tabs identify their documents by List ids, so they cannot run until the lists
      // have loaded.
      enabled: !!projId && (!tabKey || lists.length > 0),
      keywords: panelSizes ? params['keywords'] || '' : '',
      page: base.currentPage,
      pageSize: base.pageSize,
      sortBy: base.sortBy,
      filters: documentFilters(
        tabKey ? createProjectTabModifiers(tabKey, lists) : {},
        activeFilters,
      ),
    }),
    [projId, tabKey, lists, panelSizes, params, base, activeFilters],
  );

  const result = useTable(tableId, query);
  // An optional tab's query waits on the lists; until then it is pending, not empty.
  const pending = result.loading || (!!tabKey && lists.length === 0);
  // `datePosted` arrives as the ISO string DEMI sends; the legacy model types it as a `Date`.
  const rows = result.data as unknown as DocumentRow[];
  // DEMI refuses pages past its anonymous depth, so the pager stops there.
  const pagedTotal = reachableTotal(result.totalListItems, base.pageSize);

  const columns = useMemo(() => documentColumns(lists, showFeatured), [lists, showFeatured]);

  // The selection helpers read the page off a table object.
  const data = useMemo(
    () => ({
      ...base,
      items: rows.map((rowData) => ({ rowData })),
      totalListItems: result.totalListItems,
      options: { ...base.options, selectable: bulkDownloadEnabled() },
    }),
    [base, rows, result.totalListItems],
  );

  const projectName = project?.name;
  const toSelected = useCallback(
    (row: SelectableRow): SelectedDocument => ({
      id: row._id,
      displayName: row.displayName ?? row._id,
      size: toSize(row.internalSize),
      projectId: row.project ?? projId,
      // The row has the name while the project is still loading; a notification's row never does.
      projectName: projectName ?? row.projectName,
      type: idToListName(row.type ?? '', lists),
      datePosted: row.datePosted,
    }),
    [lists, projId, projectName],
  );

  const {
    selectable,
    selectedCount,
    showSelectAll,
    selectAllText,
    selectAllLabel,
    selectAllTitle,
    toggleAllOnPage,
  } = usePageSelection(data, toSelected);
  const selection = useSelection();
  const selectedIds = useMemo(() => [...selection.keys()], [selection]);

  function submit(next: Params): void {
    setSearchParams(toSearchParams(next), { replace: true });
  }

  function executeSearch(searchPackage: SearchPackage): void {
    const queryFilters = getFiltersFromSearchPackage(searchPackage, filterList, DATE_FILTER_LIST);
    if (trackFilters) {
      track('Document Filters Applied', {
        project_id: projId,
        ...countFilters(queryFilters),
        has_keyword: !!searchPackage.keywords,
        keyword_length: searchPackage.keywords?.length || 0,
      });
    }
    const hasKeywords = searchPackage.keywords?.trim();
    submit({
      ...params,
      pageSize: params['pageSize'],
      currentPage: 1,
      keywords: hasKeywords || null,
      sortBy: hasKeywords
        ? searchPackage.keywordsChanged
          ? '-score'
          : params['sortBy'] || '-datePosted'
        : '-datePosted',
      ...queryFilters,
    });
  }

  /** The card has room for what no column carries; the star has no cell of its own there. */
  function narrowExtras(row: DocumentRow): ListRowField[] {
    return showFeatured && row.isFeatured === true ? [{ label: 'Featured', value: 'Yes' }] : [];
  }

  return (
    <>
      {panelSizes && (
        <section>
          <SearchFilterTemplate
            onSearch={executeSearch}
            advancedFilters
            filterToggle="filters"
            showAdvancedFilters={[...filterList, ...DATE_FILTER_LIST].some((key) => params[key])}
            searchOnFilterChange
            filters={filters}
            onToggleFiltersPanel={
              trackFilters
                ? ({ showPanel }) =>
                    track('Document Filters Panel Toggled', {
                      project_id: projId,
                      is_open: showPanel,
                    })
                : undefined
            }
          />
        </section>
      )}

      <DisplayGrid<DocumentRow>
        caption="Project documents"
        columns={columns}
        rows={rows}
        loading={pending}
        emptyMessage={emptyMessage}
        selectable={selectable}
        sort={sortStateOf(base.sortBy)}
        onSort={(key, dir) =>
          submit({
            ...params,
            sortBy: dir ? `${dir}${key}` : toggleSortDirection(base.sortBy, key),
            currentPage: 1,
          })
        }
        narrowExtras={narrowExtras}
        page={base.currentPage}
        pageSize={base.pageSize}
        total={pagedTotal}
        onPageChange={(page) => submit({ ...params, currentPage: page })}
        onPageSizeChange={(pageSize) => submit({ ...params, pageSize, currentPage: 1 })}
        rowId={(row) => row._id}
        rowLabel={(row) => row.displayName ?? row._id}
        selectedIds={selectedIds}
        onToggleRow={(row) => toggleDocument(toSelected(row))}
        onToggleAllOnPage={() => toggleAllOnPage()}
        toolbar={
          <GridToolbar<DocumentRow>
            noun="documents"
            page={base.currentPage}
            pageSize={base.pageSize}
            total={result.totalListItems}
            loading={pending}
            narrowed={!!params['keywords'] || Object.keys(activeFilters).length > 0}
            selectedCount={selectable ? selectedCount : 0}
            onClearSelection={clearSelection}
            onReviewSelection={openSelectionReview}
            selectAll={
              showSelectAll
                ? {
                    text: selectAllText,
                    label: selectAllLabel,
                    title: selectAllTitle,
                    onSelect: () => void selectAllMatching(query, toSelected),
                  }
                : undefined
            }
          />
        }
      />
      {pagedTotal < result.totalListItems && (
        <p className="project-document-tab__depth-hint">
          {`Showing the first ${ANONYMOUS_ROW_DEPTH.toLocaleString('en-CA')} of ${result.totalListItems.toLocaleString('en-CA')} documents. Narrow with a keyword or filter to see the rest.`}
        </p>
      )}
    </>
  );
}
