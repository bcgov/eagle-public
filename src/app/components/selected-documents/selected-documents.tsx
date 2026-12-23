import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { useLocation } from 'react-router';
import { Modal } from 'app/components/modal/modal';
import {
  clearSelection,
  closeSelectionReview,
  MAX_JOBS_IN_FLIGHT,
  removeSelected,
  SELECT_ALL_MAX,
  selectionSummary,
  startDownload,
  useDownloadInProgress,
  useSelection,
  useSelectionReviewOpen,
  type DocumentSelection,
  type SelectedDocument,
} from 'app/state/bulk-download';
import { Constants } from 'app/utils/constants';
import { fileSize, sizeEstimate } from 'app/utils/file-size';
import { longDate } from 'app/utils/utils';
import './selected-documents.css';

/** Up to this many rows are quicker to read than to filter. */
const FILTER_ABOVE = 10;
/** Past this many documents from several projects, the list opens as folded project headings. */
const FOLD_ABOVE = 25;
/** Long enough that a reader hears the filter result once, not after every letter. */
const ANNOUNCE_MS = 500;

const documents = (count: number) => `${count} document${count === 1 ? '' : 's'}`;

/** `idToListName` answers '-' for a type it cannot name. */
const typeName = (doc: SelectedDocument) => (doc.type === '-' ? '' : (doc.type ?? ''));

function details(doc: SelectedDocument): string {
  const posted = doc.datePosted === Constants.NO_DATE ? '' : longDate(doc.datePosted);
  return [typeName(doc), posted, fileSize(doc.size)].filter(Boolean).join(' · ');
}

/** True when every typed word is in the document's name, project name or type, whatever the case. */
function matchesFilter(doc: SelectedDocument, text: string): boolean {
  const haystack = [doc.displayName, doc.projectName, typeName(doc)].join(' ').toLowerCase();
  return text
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

interface ProjectGroup {
  key: string;
  name: string;
  total: number;
  /** The documents the filter lets through; all of them when there is none. */
  shown: SelectedDocument[];
}

/** Projects, and the documents in each, in the order they were ticked. */
function groupByProject(selection: DocumentSelection, text: string): ProjectGroup[] {
  const byProject = new Map<string, SelectedDocument[]>();
  selection.forEach((doc) => {
    const key = doc.projectId ?? doc.projectName ?? '';
    byProject.set(key, [...(byProject.get(key) ?? []), doc]);
  });
  return [...byProject].map(([key, docs]) => {
    // Some rows carry no project name, so the group takes it from any row that does.
    const name = docs.find((doc) => doc.projectName)?.projectName ?? 'Project not listed';
    const shown = docs.filter((doc) => matchesFilter({ ...doc, projectName: name }, text));
    return { key, name, total: docs.length, shown };
  });
}

/** Mounted only while open, so the filter, the folds and the status line start fresh each time. */
function SelectionReview() {
  const selection = useSelection();
  const downloadInProgress = useDownloadInProgress();
  const filterId = useId();
  const waitId = useId();
  const list = useRef<HTMLDivElement>(null);
  const filter = useRef<HTMLInputElement>(null);
  const announcement = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [found, setFound] = useState('');
  // Decided once per opening: a box that left as the list got shorter would take the focus with it.
  const [filterable] = useState(() => selection.size > FILTER_ABOVE);
  const [startFolded] = useState(
    () => selection.size > FOLD_ABOVE && groupByProject(selection, '').length > 1,
  );
  // Groups folded or opened by hand. A filter opens every match, so it keeps its own set.
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const [filterFolds, setFilterFolds] = useState<Record<string, boolean>>({});

  useEffect(() => () => clearTimeout(announcement.current), []);

  const count = selection.size;
  const filtering = text.trim() !== '';
  const groups = groupByProject(selection, text);
  const matching = groups.filter((group) => group.shown.length > 0);
  const shownIds = matching.flatMap((group) => group.shown.map((doc) => doc.id));
  const size = sizeEstimate(selectionSummary(selection));

  const isFolded = (key: string) =>
    filtering ? (filterFolds[key] ?? false) : (folds[key] ?? startFolded);

  function toggleFold(key: string): void {
    const change = { [key]: !isFolded(key) };
    if (filtering) setFilterFolds({ ...filterFolds, ...change });
    else setFolds({ ...folds, ...change });
  }

  function changeFilter(next: string): void {
    clearTimeout(announcement.current);
    setText(next);
    setFilterFolds({});
    setNote('');
    setFound('');
    if (!next.trim()) return;
    const matches = groupByProject(selection, next).reduce(
      (sum, { shown }) => sum + shown.length,
      0,
    );
    announcement.current = setTimeout(
      () => setFound(`${matches} of ${documents(count)} shown`),
      ANNOUNCE_MS,
    );
  }

  function focusOn(target: HTMLElement | null | undefined): void {
    (target ?? list.current?.closest('dialog'))?.focus();
  }

  function remove(ids: string[], what: string): void {
    clearTimeout(announcement.current);
    const left = count - ids.length;
    setFound('');
    setNote(`${what} removed. ${left ? `${documents(left)} selected.` : 'No documents selected.'}`);
    removeSelected(ids);
  }

  // Focus moves before the removal: the control it goes to is already on screen, and the pressed
  // one never drops it to the page behind.
  function removeDocument(event: MouseEvent<HTMLButtonElement>, doc: SelectedDocument): void {
    const rows = [
      ...(list.current?.querySelectorAll<HTMLElement>('.selected-documents__remove') ?? []),
    ];
    const at = rows.indexOf(event.currentTarget);
    focusOn(rows[at + 1] ?? rows[at - 1]);
    remove([doc.id], doc.displayName);
  }

  function removeGroup(event: MouseEvent<HTMLButtonElement>, group: ProjectGroup): void {
    const section = event.currentTarget.closest('.selected-documents__group');
    const neighbour = section?.nextElementSibling ?? section?.previousElementSibling;
    focusOn(neighbour?.querySelector<HTMLElement>('.selected-documents__fold'));
    remove(
      group.shown.map((doc) => doc.id),
      `${documents(group.shown.length)} from ${group.name}`,
    );
  }

  function removeShown(): void {
    // The filter box leaves with the last document.
    focusOn(shownIds.length < count ? filter.current : null);
    remove(shownIds, documents(shownIds.length));
    setText('');
  }

  function removeAll(): void {
    focusOn(null);
    clearSelection();
    setNote('All documents removed. No documents selected.');
  }

  return (
    <Modal
      open
      onClose={closeSelectionReview}
      title="Selected documents"
      className="selected-documents"
    >
      {count > 0 && (
        <div className="selected-documents__summary">
          <div className="selected-documents__line">
            <p className="selected-documents__count">
              <strong>
                {count} of {SELECT_ALL_MAX} documents
              </strong>
              {size && `, ${size}`}
              {count >= SELECT_ALL_MAX &&
                '. You have reached the limit. Remove some documents to add others.'}
            </p>
            {!filtering && (
              <button type="button" className="selected-documents__tool" onClick={removeAll}>
                Remove all
              </button>
            )}
          </div>

          {filterable && (
            <>
              <label className="selected-documents__label" htmlFor={filterId}>
                Filter selected documents
              </label>
              <div className="selected-documents__filter">
                <input
                  ref={filter}
                  id={filterId}
                  type="text"
                  autoComplete="off"
                  className="selected-documents__input"
                  value={text}
                  onChange={(event) => changeFilter(event.target.value)}
                />
                {text !== '' && (
                  <button
                    type="button"
                    className="selected-documents__tool"
                    aria-label="Clear filter"
                    onClick={() => {
                      filter.current?.focus();
                      changeFilter('');
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </>
          )}

          {filtering && (
            <div className="selected-documents__line selected-documents__line--shown">
              <p className="selected-documents__shown">
                Showing {shownIds.length} of {count}
              </p>
              {shownIds.length > 0 && (
                <button type="button" className="selected-documents__tool" onClick={removeShown}>
                  Remove {shownIds.length} shown
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="selected-documents__list" ref={list}>
        {matching.map((group) => {
          const folded = isFolded(group.key);
          const shown = group.shown.length;
          const removeLabel = shown === 1 ? 'Remove this one' : `Remove these ${shown}`;
          return (
            <div className="selected-documents__group" key={group.key}>
              <div className="selected-documents__group-head">
                <h3 className="selected-documents__project">
                  <button
                    type="button"
                    className="selected-documents__fold"
                    aria-expanded={!folded}
                    onClick={() => toggleFold(group.key)}
                  >
                    <i className="material-icons" aria-hidden="true">
                      {folded ? 'chevron_right' : 'expand_more'}
                    </i>
                    <span>
                      {group.name} ({filtering ? `${shown} of ${group.total}` : group.total})
                    </span>
                  </button>
                </h3>
                {groups.length > 1 && (
                  <button
                    type="button"
                    className="selected-documents__tool"
                    aria-label={`${removeLabel} from ${group.name}`}
                    onClick={(event) => removeGroup(event, group)}
                  >
                    {removeLabel}
                  </button>
                )}
              </div>
              {!folded && (
                <ul className="selected-documents__rows">
                  {group.shown.map((doc) => {
                    const meta = details(doc);
                    return (
                      <li className="selected-documents__row" key={doc.id}>
                        <div className="selected-documents__text">
                          <p className="selected-documents__name">{doc.displayName}</p>
                          {meta && <p className="selected-documents__meta">{meta}</p>}
                        </div>
                        <button
                          type="button"
                          className="selected-documents__remove"
                          aria-label={`Remove ${doc.displayName}`}
                          onClick={(event) => removeDocument(event, doc)}
                        >
                          Remove
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}

        {count === 0 && (
          <div className="selected-documents__empty">
            <p className="selected-documents__empty-title">No documents selected.</p>
            <p className="selected-documents__empty-text">
              Tick documents on a project's Documents tab or in Search.
            </p>
          </div>
        )}
        {count > 0 && matching.length === 0 && (
          <div className="selected-documents__empty">
            <p className="selected-documents__empty-title">
              No selected documents match "{text.trim()}".
            </p>
          </div>
        )}
      </div>

      <div className="selected-documents__foot">
        {count > 0 && downloadInProgress && (
          <p className="selected-documents__wait" id={waitId}>
            {MAX_JOBS_IN_FLIGHT} downloads are already in progress. Wait for one to finish.
          </p>
        )}
        {/* Inside the dialog because the page behind it, toasts included, is inert. */}
        <div className="selected-documents__status" role="status">
          {note && <p className="selected-documents__note">{note}</p>}
          <span className="visually-hidden">{found}</span>
        </div>
        <button
          type="button"
          className="selected-documents__secondary"
          onClick={closeSelectionReview}
        >
          Close
        </button>
        {count > 0 && (
          <button
            type="button"
            className="selected-documents__primary"
            disabled={downloadInProgress}
            aria-describedby={downloadInProgress ? waitId : undefined}
            onClick={() => {
              closeSelectionReview();
              void startDownload();
            }}
          >
            Download {documents(count)}
          </button>
        )}
      </div>
    </Modal>
  );
}

/** The dialog the grid toolbars open, mounted once for the whole app because the selection is shared. */
export function SelectedDocuments() {
  const { pathname } = useLocation();
  const open = useSelectionReviewOpen();
  const empty = useSelection().size === 0;
  const reviewed = useRef(false);

  // Path only: `/search` writes its query string a moment after a search, under an open dialog.
  useEffect(() => closeSelectionReview(), [pathname]);

  // Modal hands focus back to the control that opened it, unless that has left the page. It can also
  // leave later, when an accepted download empties the selection, so both moments are watched.
  useEffect(() => {
    if (open) {
      reviewed.current = true;
      return;
    }
    if (!reviewed.current) return;
    if (empty) reviewed.current = false;
    if (document.activeElement === document.body) {
      document.getElementById('main-content')?.focus({ preventScroll: true });
    }
  }, [open, empty]);

  return open ? <SelectionReview /> : null;
}
