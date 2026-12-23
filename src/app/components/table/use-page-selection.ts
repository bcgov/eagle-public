import { useMemo } from 'react';
import { SELECT_ALL_MAX, useSelection, type SelectedDocument } from 'app/state/bulk-download';
import { toggleDocuments } from './document-row';
import type { TableObject } from './table-object';

const SELECT_ALL_CAP_TITLE = `Downloads are limited to ${SELECT_ALL_MAX} documents at a time`;

/** Page-level selection state shared by the table frames: the header checkbox and select-all. */
export function usePageSelection<Row>(
  data: TableObject,
  /** Hold it still across renders: the page's documents are rebuilt whenever it changes. */
  toSelected: (row: Row) => SelectedDocument,
) {
  const selectable = !!data.options.selectable;
  const selection = useSelection();
  const selectedCount = selection.size;
  // Every row subscribes to the selection store, so a new array here re-renders the whole page.
  const pageDocs: SelectedDocument[] = useMemo(
    () => data.items.filter((item) => item.rowData?._id).map((item) => toSelected(item.rowData)),
    [data.items, toSelected],
  );
  // The count alone is not enough: documents selected in other views can outnumber the matches here.
  const moreToSelect =
    data.totalListItems > selectedCount || pageDocs.some((doc) => !selection.has(doc.id));
  const showSelectAll =
    selectable && selectedCount > 0 && selectedCount < SELECT_ALL_MAX && moreToSelect;
  // Past the cap there is nothing more to select than the cap itself; the link says so instead
  // of a count the click could never actually select.
  const selectAllOverCap = data.totalListItems > SELECT_ALL_MAX;
  const selectAllText = selectAllOverCap
    ? `Select ${SELECT_ALL_MAX} (download limit)`
    : `Select all ${data.totalListItems.toLocaleString()}`;
  const selectAllLabel = selectAllOverCap ? selectAllText : `${selectAllText} documents`;
  const selectAllTitle = selectAllOverCap ? SELECT_ALL_CAP_TITLE : undefined;

  function toggleAllOnPage(): void {
    toggleDocuments(pageDocs, selection);
  }

  return {
    selectable,
    selectedCount,
    showSelectAll,
    selectAllText,
    selectAllLabel,
    selectAllTitle,
    toggleAllOnPage,
  };
}
