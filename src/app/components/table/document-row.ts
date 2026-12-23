import {
  CAP_MESSAGE,
  removeSelected,
  setSelected,
  toggleSelected,
  type DocumentSelection,
  type SelectedDocument,
} from 'app/state/bulk-download';
import { showToast } from 'app/state/toast';

/** Selects or deselects a document, or says why it cannot be selected. */
export function toggleDocument(doc: SelectedDocument): void {
  if (!toggleSelected(doc)) showToast(CAP_MESSAGE, { type: 'warning' });
}

/** Selects every document on a page, or deselects them when all of them already are. */
export function toggleDocuments(docs: SelectedDocument[], selection: DocumentSelection): void {
  if (docs.every((doc) => selection.has(doc.id))) removeSelected(docs.map((doc) => doc.id));
  else if (!setSelected(docs)) showToast(CAP_MESSAGE, { type: 'warning' });
}
