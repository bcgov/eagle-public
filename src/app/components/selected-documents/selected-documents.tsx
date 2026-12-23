import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Modal } from 'app/components/modal/modal';
import {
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

/** Picks one document or several: ticked when they all are, mixed when only some are. */
function PickBox({
  docs,
  picked,
  onPick,
  className,
  name,
  children,
}: {
  docs: SelectedDocument[];
  picked: ReadonlySet<string>;
  onPick: (docs: SelectedDocument[]) => void;
  className: string;
  /** The accessible name, where the visible text does not give a good one. */
  name?: string;
  children?: ReactNode;
}) {
  const ticked = docs.filter((doc) => picked.has(doc.id)).length;
  const all = ticked > 0 && ticked === docs.length;
  return (
    <label className={className}>
      <input
        type="checkbox"
        className="display-grid__checkbox"
        aria-label={name}
        checked={all}
        disabled={docs.length === 0}
        ref={(input) => {
          if (input) input.indeterminate = ticked > 0 && !all;
        }}
        onChange={() => onPick(docs)}
      />
      {children}
    </label>
  );
}

/** Mounted only while open, so the picks, filter, folds and status line start fresh each time. */
function SelectionReview() {
  const selection = useSelection();
  const downloadInProgress = useDownloadInProgress();
  const filterId = useId();
  const waitId = useId();
  const list = useRef<HTMLDivElement>(null);
  const filter = useRef<HTMLInputElement>(null);
  const announcement = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Rows ticked for "Remove selected". They have no say in what downloads.
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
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
  const matching = groupByProject(selection, text).filter((group) => group.shown.length > 0);
  const shownDocs = matching.flatMap((group) => group.shown);
  // Only what the filter shows, so a pick it hides is never removed.
  const pickedShown = shownDocs.filter((doc) => picked.has(doc.id));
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

  /** Unpicks the documents when all of them are picked, and otherwise picks them all. */
  function pick(docs: SelectedDocument[]): void {
    const next = new Set(picked);
    const unpick = docs.every((doc) => picked.has(doc.id));
    docs.forEach((doc) => (unpick ? next.delete(doc.id) : next.add(doc.id)));
    setPicked(next);
  }

  function focusOn(target: HTMLElement | null | undefined): void {
    (target ?? list.current?.closest('dialog'))?.focus();
  }

  function remove(ids: string[], what: string): void {
    clearTimeout(announcement.current);
    const left = count - ids.length;
    setFound('');
    setNote(`${what} removed. ${left ? documents(left) : 'No documents'} left.`);
    setPicked(new Set([...picked].filter((id) => !ids.includes(id))));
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

  function removePicked(event: MouseEvent<HTMLButtonElement>): void {
    const selectAll = event.currentTarget.parentElement?.querySelector('input');
    // The controls leave with the last document.
    focusOn(pickedShown.length < count ? selectAll : null);
    remove(
      pickedShown.map((doc) => doc.id),
      documents(pickedShown.length),
    );
    // With every match gone, the filter has nothing left to show.
    if (pickedShown.length === shownDocs.length) setText('');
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
          <p className="selected-documents__count">
            <strong>
              {count} of {SELECT_ALL_MAX} documents
            </strong>
            {size && `, ${size}`}
            {count >= SELECT_ALL_MAX &&
              '. You have reached the limit. Remove some documents to add others.'}
          </p>

          {filterable && (
            <>
              <label className="selected-documents__label" htmlFor={filterId}>
                Filter documents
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
            <p className="selected-documents__shown">
              Showing {shownDocs.length} of {count}
            </p>
          )}

          <div className="selected-documents__controls">
            <PickBox
              className="selected-documents__pick-all"
              docs={shownDocs}
              picked={picked}
              onPick={pick}
            >
              {filtering ? 'Select all shown' : 'Select all'}
            </PickBox>
            <button
              type="button"
              className="selected-documents__danger"
              disabled={pickedShown.length === 0}
              onClick={removePicked}
            >
              Remove selected ({pickedShown.length})
            </button>
          </div>
        </div>
      )}

      <div className="selected-documents__list" ref={list}>
        {matching.map((group) => {
          const folded = isFolded(group.key);
          return (
            <div className="selected-documents__group" key={group.key}>
              <div className="selected-documents__group-head">
                <PickBox
                  className="selected-documents__pick-group"
                  docs={group.shown}
                  picked={picked}
                  onPick={pick}
                  name={`Select all ${filtering ? 'shown ' : ''}documents in ${group.name}`}
                />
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
                      {group.name} (
                      {filtering ? `${group.shown.length} of ${group.total}` : group.total})
                    </span>
                  </button>
                </h3>
              </div>
              {!folded && (
                <ul className="selected-documents__rows">
                  {group.shown.map((doc) => {
                    const meta = details(doc);
                    return (
                      <li
                        className={`selected-documents__row${picked.has(doc.id) ? ' selected-documents__row--picked' : ''}`}
                        key={doc.id}
                      >
                        <PickBox
                          className="selected-documents__pick"
                          docs={[doc]}
                          picked={picked}
                          onPick={pick}
                          name={`Select ${doc.displayName}`}
                        >
                          <span className="selected-documents__text">
                            <span className="selected-documents__name">{doc.displayName}</span>
                            {meta && <span className="selected-documents__meta">{meta}</span>}
                          </span>
                        </PickBox>
                        <button
                          type="button"
                          className="selected-documents__remove"
                          aria-label={`Remove ${doc.displayName}`}
                          title="Remove"
                          onClick={(event) => removeDocument(event, doc)}
                        >
                          <i className="material-icons" aria-hidden="true">
                            close
                          </i>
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
            <p className="selected-documents__empty-title">No documents in this list.</p>
            <p className="selected-documents__empty-text">
              Tick documents on a project's Documents tab or in Search.
            </p>
          </div>
        )}
        {count > 0 && matching.length === 0 && (
          <div className="selected-documents__empty">
            <p className="selected-documents__empty-title">No documents match "{text.trim()}".</p>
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
