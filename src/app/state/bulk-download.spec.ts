import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { createBulkDownload } from 'app/api/api';
import { readDocuments, type DocumentQuery } from 'app/api/document';
import { toggleDocument, toggleDocuments } from 'app/components/table/document-row';
import { Document } from 'app/models/document';
import { clearToasts, useToasts } from './toast';
import {
  addJob,
  claimDownload,
  clearSelection,
  dismissAll,
  dismissJob,
  removeSelected,
  selectAllMatching,
  SELECT_ALL_FAILED_MESSAGE,
  SELECT_ALL_MAX,
  selectionSummary,
  setJobStatus,
  setSelected,
  startDownload,
  toggleSelected,
  useDownloadInProgress,
  useJobs,
  useSelection,
  useStartError,
  type BulkDownloadJob,
  type DocumentSelection,
} from './bulk-download';

vi.mock('app/api/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('app/api/api')>()),
  createBulkDownload: vi.fn(),
}));

vi.mock('app/api/document', async (importOriginal) => ({
  ...(await importOriginal<typeof import('app/api/document')>()),
  readDocuments: vi.fn(),
}));

/** The table query select-all reruns: page 4 of ten, newest first, one milestone. */
const QUERY: DocumentQuery = {
  projId: 'eagle-1',
  page: 4,
  pageSize: 10,
  sortBy: '-datePosted',
  filters: { milestoneId: ['ms-1'] },
};

/** A page `readDocuments` answers, from `_id`/`displayName` pairs. */
function documents(rows: { _id: string; displayName?: string; internalSize?: string }[]) {
  return { rows: rows.map((row) => new Document(row)), total: rows.length };
}

const ALPHA = { id: 'doc-a', displayName: 'Alpha' };
const BETA = { id: 'doc-b', displayName: 'Beta' };
const GAMMA = { id: 'doc-c', displayName: 'Gamma' };
const DELTA = { id: 'doc-d', displayName: 'Delta' };

/** The store's read surface is a hook; every assertion goes through it. */
function selected(): DocumentSelection {
  return renderHook(() => useSelection()).result.current;
}

function toastMessages(): string[] {
  return renderHook(() => useToasts()).result.current.map((toast) => toast.message);
}

describe('bulk download selection', () => {
  beforeEach(() => {
    clearSelection();
  });

  it('toggles a document in and back out', () => {
    toggleSelected(ALPHA);
    expect([...selected().keys()]).toEqual(['doc-a']);

    toggleSelected(ALPHA);
    expect(selected().size).toBe(0);
  });

  it('adds a page of documents without dropping what is already selected', () => {
    toggleSelected(ALPHA);

    setSelected([BETA]);

    expect([...selected().keys()]).toEqual(['doc-a', 'doc-b']);
  });

  it('ticks the rest of a page that is partly ticked, rather than unticking it', () => {
    setSelected([BETA]);

    toggleDocuments([ALPHA, BETA], selected());

    expect([...selected().keys()].sort()).toEqual(['doc-a', 'doc-b']);
  });

  it('removes only the documents named, one or several', () => {
    setSelected([ALPHA, BETA, GAMMA, DELTA]);

    removeSelected(['doc-b']);
    expect([...selected().keys()]).toEqual(['doc-a', 'doc-c', 'doc-d']);

    removeSelected(['doc-a', 'doc-d']);
    expect([...selected().keys()]).toEqual(['doc-c']);
  });
});

/** The bar's estimate: rows carry `internalSize`, and plenty of them carry nothing. */
describe('the size of a selection', () => {
  beforeEach(() => {
    clearSelection();
  });

  it('sums the sizes it knows and counts the documents carrying none', () => {
    setSelected([
      { id: 'doc-a', displayName: 'Alpha', size: 2 * 1024 * 1024 },
      { id: 'doc-b', displayName: 'Beta', size: 3 * 1024 * 1024 },
      { id: 'doc-c', displayName: 'Gamma' },
    ]);

    expect(selectionSummary(selected())).toEqual({
      bytes: 5 * 1024 * 1024,
      unknownCount: 1,
    });
  });

  it('knows nothing about a selection where no size came through', () => {
    setSelected([ALPHA, BETA]);

    expect(selectionSummary(selected())).toEqual({ bytes: 0, unknownCount: 2 });
  });
});

/** demi-api caps an anonymous job at 100 documents. */
describe('the selection cap', () => {
  const page = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: `doc-${from + i}`,
      displayName: `Doc ${from + i}`,
    }));

  beforeEach(() => {
    clearSelection();
  });

  it('refuses the document past the cap and keeps the ones already selected', () => {
    setSelected(page(1, SELECT_ALL_MAX));

    expect(toggleSelected({ id: 'doc-101', displayName: 'Doc 101' })).toBe(false);
    expect(selected().size).toBe(SELECT_ALL_MAX);
    expect(selected().has('doc-101')).toBe(false);
  });

  it('tells the reader when a row could not be ticked', () => {
    clearToasts();
    setSelected(page(1, SELECT_ALL_MAX));

    toggleDocument({ id: 'doc-101', displayName: 'Doc 101' });

    expect(toastMessages()).toEqual(['You can select up to 100 documents at a time.']);
  });

  it('tells the reader when a page could not be ticked', () => {
    clearToasts();
    setSelected(page(1, 90));

    toggleDocuments(page(101, 25), selected());

    expect(selected().size).toBe(90);
    expect(toastMessages()).toEqual(['You can select up to 100 documents at a time.']);
  });

  it('deselects at the cap, which frees a slot', () => {
    setSelected(page(1, SELECT_ALL_MAX));

    expect(toggleSelected({ id: 'doc-1', displayName: 'Doc 1' })).toBe(true);
    expect(toggleSelected({ id: 'doc-101', displayName: 'Doc 101' })).toBe(true);
    expect(selected().size).toBe(SELECT_ALL_MAX);
  });

  it('refuses a whole page rather than filling the last slots of it', () => {
    setSelected(page(1, SELECT_ALL_MAX));

    expect(setSelected(page(101, 100))).toBe(false);
    expect(selected().size).toBe(SELECT_ALL_MAX);
  });

  // The same document ticked in two views is one document, so it takes one slot.
  it('counts documents, not ticks', () => {
    setSelected(page(1, 60));

    expect(setSelected(page(41, 60))).toBe(true);
    expect(selected().size).toBe(SELECT_ALL_MAX);
  });
});

describe('selectAllMatching', () => {
  const toSelected = (row: Document) => ({ id: row._id, displayName: row.displayName });
  const rows = (from: number, count: number) =>
    documents(
      Array.from({ length: count }, (_, i) => ({
        _id: `row-${from + i}`,
        displayName: `Row ${from + i}`,
      })),
    );

  beforeEach(() => {
    clearSelection();
    clearToasts();
    vi.mocked(readDocuments).mockReset();
  });

  it('reruns the table request at page 1, a full page of 100, and selects every row it returns', async () => {
    vi.mocked(readDocuments).mockResolvedValue(
      documents([
        { _id: 'doc-a', displayName: 'Alpha' },
        { _id: 'doc-b', displayName: 'Beta' },
      ]),
    );

    const ok = await selectAllMatching(QUERY, toSelected);

    expect(vi.mocked(readDocuments).mock.calls[0][0]).toEqual({
      ...QUERY,
      page: 1,
      pageSize: 100,
    });
    expect(ok).toBe(true);
    expect([...selected().values()]).toEqual([ALPHA, BETA]);
    expect(toastMessages()).toEqual([]);
  });

  it('fills the selection to the cap, keeping what was there, and says some were left out', async () => {
    setSelected([{ id: 'row-150', displayName: 'Row 150' }]);
    vi.mocked(readDocuments).mockResolvedValue(rows(0, SELECT_ALL_MAX));

    await selectAllMatching(QUERY, toSelected);

    expect(selected().size).toBe(SELECT_ALL_MAX);
    expect(selected().has('row-150')).toBe(true);
    expect(toastMessages()).toEqual(['You can select up to 100 documents at a time.']);
  });

  // 50 selected, 30 of them among the 80 matches: counted twice, they would crowd out the last 30.
  it('does not count a match that is already selected against the cap', async () => {
    setSelected(rows(0, 50).rows.map(toSelected));
    vi.mocked(readDocuments).mockResolvedValue(rows(20, 80));

    await selectAllMatching(QUERY, toSelected);

    expect(selected().size).toBe(SELECT_ALL_MAX);
    expect(toastMessages()).toEqual([]);
  });

  // The banner only renders once the table already found more than a page of matches, so a failed
  // read and an empty answer both mean the request went wrong, not a real zero.
  it.each([
    ['fails', () => vi.mocked(readDocuments).mockRejectedValue(new Error('400 Bad Request'))],
    ['comes back empty', () => vi.mocked(readDocuments).mockResolvedValue(documents([]))],
  ])('says so and keeps the prior selection when the request %s', async (_case, answer) => {
    setSelected([ALPHA]);
    answer();

    const ok = await selectAllMatching(QUERY, toSelected);

    expect(ok).toBe(false);
    expect(toastMessages()).toEqual([SELECT_ALL_FAILED_MESSAGE]);
    expect([...selected().keys()]).toEqual(['doc-a']);
  });
});

describe('starting a download', () => {
  beforeEach(() => {
    clearSelection();
    dismissAll();
    vi.mocked(createBulkDownload).mockReset();
  });

  it('takes the posted documents out of the selection, not one ticked while it was sending', async () => {
    let accept!: (job: Awaited<ReturnType<typeof createBulkDownload>>) => void;
    vi.mocked(createBulkDownload).mockReturnValue(
      new Promise((resolve) => {
        accept = resolve;
      }),
    );
    setSelected([ALPHA, BETA]);

    const started = startDownload();
    toggleSelected(GAMMA);
    accept({
      id: 'job-1',
      status: 'queued',
      documentCount: 2,
      estimatedPartCount: 1,
      statusUrl: '/bulk-downloads/job-1',
    });
    await started;

    expect(vi.mocked(createBulkDownload).mock.calls).toEqual([[['doc-a', 'doc-b']]]);
    expect([...selected().keys()]).toEqual(['doc-c']);
  });

  it('keeps the selection when the download could not be started', async () => {
    vi.mocked(createBulkDownload).mockRejectedValue(new Error('offline'));
    setSelected([ALPHA, BETA]);

    await startDownload();

    expect(renderHook(() => useStartError()).result.current).not.toBeNull();
    expect([...selected().keys()]).toEqual(['doc-a', 'doc-b']);
  });
});

/** Jobs live in memory only, and several can be in flight at once. */
describe('bulk download jobs', () => {
  const job = (id: string, extra: Partial<BulkDownloadJob> = {}): BulkDownloadJob => ({
    id,
    count: 3,
    startedAt: Date.now(),
    ...extra,
  });

  /** Every assertion on the store goes through the hook the panel reads. */
  const jobsNow = () => renderHook(() => useJobs()).result.current;

  beforeEach(() => {
    dismissAll();
  });

  it('keeps every job, newest first', () => {
    addJob(job('job-1'));
    addJob(job('job-2'));

    expect(jobsNow().map((one) => one.id)).toEqual(['job-2', 'job-1']);
  });

  it('dismisses the job asked for and leaves the others alone', () => {
    addJob(job('job-1'));
    addJob(job('job-2'));
    addJob(job('job-3'));

    dismissJob('job-2');

    expect(jobsNow().map((one) => one.id)).toEqual(['job-3', 'job-1']);
  });

  it('forgets them all on dismissAll', () => {
    addJob(job('job-1'));
    addJob(job('job-2'));

    dismissAll();

    expect(jobsNow()).toEqual([]);
  });

  it('records a status against one job only', () => {
    addJob(job('job-1'));
    addJob(job('job-2'));

    setJobStatus('job-2', 'ready');

    expect(jobsNow().map((one) => one.status)).toEqual(['ready', undefined]);
  });

  it('claims the download of the job asked for, once only', () => {
    addJob(job('job-1'));
    addJob(job('job-2'));

    expect(claimDownload('job-2')).toBe(true);
    // The zip only ever goes once, however often the panel re-renders.
    expect(claimDownload('job-2')).toBe(false);
    expect(jobsNow().find((one) => one.id === 'job-1')?.downloadedAt).toBeUndefined();
    expect(claimDownload('job-1')).toBe(true);
  });

  // job-1 is older than the finished job, so a plain "drop the last" would take the zip still running.
  it('drops the oldest finished job once the list is full', () => {
    ['job-1', 'job-2', 'job-3', 'job-4', 'job-5'].forEach((id) => addJob(job(id)));
    setJobStatus('job-2', 'ready');
    setJobStatus('job-4', 'ready');

    addJob(job('job-6'));

    expect(jobsNow().map((one) => one.id)).toEqual(['job-6', 'job-5', 'job-4', 'job-3', 'job-1']);
  });

  it('drops the oldest of all when none of them has finished', () => {
    ['job-1', 'job-2', 'job-3', 'job-4', 'job-5'].forEach((id) => addJob(job(id)));

    addJob(job('job-6'));

    expect(jobsNow().map((one) => one.id)).toEqual(['job-6', 'job-5', 'job-4', 'job-3', 'job-2']);
  });

  /** demi-api runs three jobs at once per requester and answers 429 above that. */
  it('holds the next download back only once three jobs are in flight', () => {
    const inFlight = renderHook(() => useDownloadInProgress());

    addJob(job('job-1'));
    addJob(job('job-2'));
    inFlight.rerender();
    expect(inFlight.result.current).toBe(false);

    addJob(job('job-3'));
    inFlight.rerender();
    expect(inFlight.result.current).toBe(true);

    // A job that reached its last status is not still being prepared.
    setJobStatus('job-1', 'ready');
    inFlight.rerender();
    expect(inFlight.result.current).toBe(false);
  });

  /** A cancelled job is finished as far as the toolbar is concerned. */
  it('releases the next download when a job is cancelled', () => {
    const inFlight = renderHook(() => useDownloadInProgress());
    ['job-1', 'job-2', 'job-3'].forEach((id) => addJob(job(id)));
    inFlight.rerender();
    expect(inFlight.result.current).toBe(true);

    setJobStatus('job-1', 'cancelled');
    inFlight.rerender();

    expect(inFlight.result.current).toBe(false);
  });
});
