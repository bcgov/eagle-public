import { createStore, useStore } from './store';
import { track } from 'app/analytics/analytics';
import { ApiError, createBulkDownload, type BulkDownloadStatus } from 'app/api/api';
import { readDocuments, type DocumentQuery } from 'app/api/document';
import { logger } from 'app/config/logging';
import type { Document } from 'app/models/document';
import type { SizeEstimate } from 'app/utils/file-size';
import { triggerDownload } from 'app/utils/utils';
import { showToast } from './toast';

/** Anonymous cap demi-api enforces per job. Also the ceiling on "select all matching". */
export const SELECT_ALL_MAX = 100;

/** What every refused selection says, wherever it is refused. */
export const CAP_MESSAGE = `You can select up to ${SELECT_ALL_MAX} documents at a time.`;

export const SELECT_ALL_FAILED_MESSAGE = 'Could not select all matching documents. Try again.';

/** What the download posts (the id) and what the list of selected documents shows. */
export interface SelectedDocument {
  id: string;
  displayName: string;
  /** Bytes, when the row carried a parseable `internalSize`; omitted otherwise. */
  size?: number;
  projectId?: string;
  projectName?: string;
  /** The type's name, not its List id. */
  type?: string;
  datePosted?: string | Date;
}

/** Coerces `internalSize` (a byte count as a string) to a usable number, or drops it. */
export function toSize(value: unknown): number | undefined {
  const size = Number(value);
  return Number.isFinite(size) && size > 0 ? size : undefined;
}

export interface BulkDownloadJob {
  id: string;
  count: number;
  startedAt: number;
  /** Last status demi-api reported. Absent until the panel has polled once. */
  status?: BulkDownloadStatus['status'];
  /** The selection's size when the job was posted: demi-api's 202 carries no byte count. */
  estimate?: SizeEstimate;
  /** When the ready parts were fired; the guard against firing them a second time. */
  downloadedAt?: number;
}

/** demi-api stops moving the job at these; polling stops with it, and so does the wait. */
export function isTerminal(status?: string): boolean {
  return (
    status === 'ready' || status === 'failed' || status === 'expired' || status === 'cancelled'
  );
}

/** Keyed by document id, in the order the documents were selected. */
export type DocumentSelection = Map<string, SelectedDocument>;

/** Sum of the known sizes in a selection, with a count of the documents that carried none. */
export function selectionSummary(docs: DocumentSelection): SizeEstimate {
  let bytes = 0;
  let unknownCount = 0;
  docs.forEach((doc) => {
    if (doc.size === undefined) unknownCount += 1;
    else bytes += doc.size;
  });
  return { bytes, unknownCount };
}

const selection = createStore<DocumentSelection>(new Map());

/** False when the cap refuses the addition; removals always go through. */
export function toggleSelected(doc: SelectedDocument): boolean {
  if (selection.get().has(doc.id)) {
    removeSelected([doc.id]);
    return true;
  }
  return setSelected([doc]);
}

/**
 * Adds documents to the selection; the ones already in it stay. All or nothing: false when the
 * whole batch would take the selection past the cap.
 */
export function setSelected(docs: SelectedDocument[]): boolean {
  const next = new Map(selection.get());
  docs.forEach((doc) => next.set(doc.id, doc));
  if (next.size > SELECT_ALL_MAX) return false;
  selection.set(next);
  return true;
}

export function removeSelected(ids: string[]): void {
  const next = new Map(selection.get());
  ids.forEach((id) => next.delete(id));
  selection.set(next);
}

export function clearSelection(): void {
  selection.set(new Map());
}

export function useSelection(): DocumentSelection {
  return useStore(selection);
}

const reviewOpen = createStore(false);

export function openSelectionReview(): void {
  reviewOpen.set(true);
}

export function closeSelectionReview(): void {
  reviewOpen.set(false);
}

/** Whether the list of selected documents is open. */
export function useSelectionReviewOpen(): boolean {
  return useStore(reviewOpen);
}

/**
 * Selects what the filters match, up to the cap, which is also DEMI's largest anonymous page. False
 * when the request failed or some were left out. Only offered with matches, so zero rows is a failure.
 */
export async function selectAllMatching(
  query: DocumentQuery,
  toSelected: (row: Document) => SelectedDocument,
): Promise<boolean> {
  const rows = await readDocuments({ ...query, pageSize: SELECT_ALL_MAX, page: 1 }).then(
    (page) => page.rows,
    (error: unknown) => {
      logger.error('Select all matching documents failed', 'bulk-download', error);
      return [];
    },
  );
  if (rows.length === 0) {
    showToast(SELECT_ALL_FAILED_MESSAGE, { type: 'warning' });
    return false;
  }
  const current = selection.get();
  const missing = rows.map(toSelected).filter((doc) => !current.has(doc.id));
  // Trimmed here because setSelected would refuse the whole batch for one document too many.
  const fits = missing.slice(0, SELECT_ALL_MAX - current.size);
  setSelected(fits);
  if (fits.length === missing.length) return true;
  showToast(CAP_MESSAGE, { type: 'warning' });
  return false;
}

/** How many jobs demi-api runs at once for one requester; a fourth POST is refused with 429. */
export const MAX_JOBS_IN_FLIGHT = 3;
/** How many jobs the panel keeps, finished ones included. */
const MAX_JOBS = 5;

// In memory only: leaving the site cancels whatever is still being zipped, so nothing survives it.
const jobs = createStore<BulkDownloadJob[]>([]);

/** Newest first. */
export function useJobs(): BulkDownloadJob[] {
  return useStore(jobs);
}

export function addJob(job: BulkDownloadJob): void {
  const list = [job, ...jobs.get()];
  if (list.length > MAX_JOBS) {
    // The oldest finished job falls off first; one still zipping only goes if there is no other.
    const oldest =
      [...list].reverse().find((other) => isTerminal(other.status)) ?? list[list.length - 1];
    jobs.set(list.filter((other) => other !== oldest));
    return;
  }
  jobs.set(list);
}

function patchJob(id: string, change: Partial<BulkDownloadJob>): void {
  jobs.set(jobs.get().map((job) => (job.id === id ? { ...job, ...change } : job)));
}

/** Removes one job; the others keep going. */
export function dismissJob(id: string): void {
  jobs.set(jobs.get().filter((job) => job.id !== id));
}

/** Records what the panel last read, so the toolbar knows a finished job is not still running. */
export function setJobStatus(id: string, status: BulkDownloadStatus['status']): void {
  const current = jobs.get().find((job) => job.id === id);
  if (!current || current.status === status) return;
  patchJob(id, { status });
}

/**
 * Claims a job's one automatic download, returning false if it was already claimed. Read off the
 * store rather than a render's copy, so StrictMode's second effect pass cannot fire a second zip.
 */
export function claimDownload(id: string): boolean {
  const current = jobs.get().find((job) => job.id === id);
  if (!current || current.downloadedAt) return false;
  patchJob(id, { downloadedAt: Date.now() });
  return true;
}

/** True once demi-api is preparing as many jobs as it will take: a fourth would be refused. */
export function useDownloadInProgress(): boolean {
  const list = useStore(jobs);
  return list.filter((job) => !isTerminal(job.status)).length >= MAX_JOBS_IN_FLIGHT;
}

/** What each refused POST tells the reader. Anything else is a fault they cannot act on. */
const START_ERRORS: Record<number, string> = {
  429: "You've reached the download limit. Try again later.",
  503: 'Bulk download is not available right now.',
};
const START_FAILED = 'That download could not be started. Please try again.';

const startError = createStore<string | null>(null);

export function useStartError(): string | null {
  return useStore(startError);
}

/** Forgets every job and any failed start: the panel is closed and nothing is left to show. */
export function dismissAll(): void {
  startError.set(null);
  jobs.set([]);
}

/**
 * Posts every selected document as one job. The posted documents leave the selection once demi-api
 * has them, so a failed start leaves the reader their selection to try again with.
 */
export async function startDownload(): Promise<void> {
  const selected = selection.get();
  const ids = [...selected.keys()];
  if (ids.length === 0) return;
  // demi-api reports no size, so this is the only one the panel has while zipping runs.
  const estimate = selectionSummary(selected);
  startError.set(null);
  track('Bulk Download Started', { count: ids.length });

  try {
    const result = await createBulkDownload(ids);
    // Not a clear: a document ticked while the request was in flight was never posted.
    removeSelected(ids);
    // One document never gets a job: demi-api answers with the presigned URL itself.
    if ('single' in result) {
      triggerDownload(result.url);
      return;
    }
    addJob({ id: result.id, count: ids.length, startedAt: Date.now(), estimate });
  } catch (failure) {
    logger.warn('Bulk download could not be started', 'bulk-download', failure);
    const status = failure instanceof ApiError ? failure.status : 0;
    startError.set(START_ERRORS[status] ?? START_FAILED);
  }
}
