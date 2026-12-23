import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Outlet } from 'react-router';
import { GridToolbar } from 'app/components/display-grid/grid-toolbar';
import { loadConfig } from 'app/config/config';
import { json } from 'app/pages/home/home-fetch.spec-helper';
import {
  addJob,
  clearSelection,
  closeSelectionReview,
  dismissAll,
  openSelectionReview,
  setSelected,
  useSelection,
  type SelectedDocument,
} from 'app/state/bulk-download';
import { Constants } from 'app/utils/constants';
import { renderAt } from '../../../test-utils';
import { SelectedDocuments } from './selected-documents';

const PERMIT: SelectedDocument = {
  id: 'permit',
  displayName: 'Water permit',
  projectId: 'p-mine',
  projectName: 'Alpha Mine',
  type: 'Order',
};
const LETTER: SelectedDocument = {
  id: 'letter',
  displayName: 'Comment letter',
  projectId: 'p-mine',
  projectName: 'Alpha Mine',
  type: 'Letter',
};
const REPORT: SelectedDocument = {
  id: 'report',
  displayName: 'Fish habitat report',
  projectId: 'p-dam',
  projectName: 'Cedar Dam',
  type: 'Report',
};

/** `count` documents of one project, named "Drawing 1" on. */
function drawings(count: number): SelectedDocument[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `drawing-${i + 1}`,
    displayName: `Drawing ${i + 1}`,
    projectId: 'p-quarry',
    projectName: 'Bear Quarry',
  }));
}

/** The shell's landmark, the toolbar button that opens the dialog, and the dialog. */
function Shell() {
  return (
    <>
      <main id="main-content" tabIndex={-1}>
        <GridToolbar
          noun="documents"
          page={1}
          pageSize={25}
          total={340}
          selectedCount={useSelection().size}
          onClearSelection={clearSelection}
          onReviewSelection={openSelectionReview}
        />
        <Outlet />
      </main>
      <SelectedDocuments />
    </>
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

const dialog = () => screen.getByRole('dialog', { name: 'Selected documents' });
const button = (name: string | RegExp) => within(dialog()).getByRole('button', { name });
const queryButton = (name: string | RegExp) => within(dialog()).queryByRole('button', { name });
const filterBox = () => within(dialog()).getByLabelText('Filter documents');
const box = (name: string) => within(dialog()).getByRole('checkbox', { name });
const status = () => within(dialog()).getByRole('status');

/** The documents on screen, by the button that removes each: a folded group lists none. */
function listed(): string[] {
  return within(dialog())
    .queryAllByRole('listitem')
    .map((row) => within(row).getByRole('button').getAttribute('aria-label') ?? '')
    .map((label) => label.replace(/^Remove /, ''));
}

/** Selects `docs` and opens the dialog the way a reader does. */
async function review(docs: SelectedDocument[]) {
  setSelected(docs);
  const user = userEvent.setup();
  const { router } = renderAt('/search', [
    { Component: Shell, children: [{ path: '*', element: null }] },
  ]);
  const opener = screen.getByRole('button', { name: /^Review and download/ });
  await user.click(opener);
  return { user, router, opener };
}

describe('the selected documents dialog', () => {
  beforeEach(async () => {
    window.__env = { logLevel: 4, SEARCH_API_PATH: '/demi-search' };
    await loadConfig();
    fetchMock = vi.fn(async () => json({ id: 'job-1', status: 'queued', documentCount: 2 }));
    vi.stubGlobal('fetch', fetchMock);
    clearSelection();
    closeSelectionReview();
    dismissAll();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('groups the documents by project, in the order they were ticked', async () => {
    await review([PERMIT, REPORT, LETTER]);

    const headings = within(dialog()).getAllByRole('heading', { level: 3 });
    expect(headings).toHaveLength(2);
    expect(headings[0]).toHaveTextContent('Alpha Mine (2)');
    expect(headings[1]).toHaveTextContent('Cedar Dam (1)');
    expect(listed()).toEqual(['Water permit', 'Comment letter', 'Fish habitat report']);
  });

  it('names a group from whichever of its documents carries the project name', async () => {
    await review([{ ...PERMIT, projectName: undefined }, LETTER]);

    expect(button(/Alpha Mine \(2\)/)).toBeInTheDocument();
  });

  it('states the type, date and size of a document, and the size of them all', async () => {
    await review([
      { ...PERMIT, datePosted: '2025-01-02T20:00:00.000Z', size: 2 * 1024 * 1024 },
      { ...LETTER, size: 3 * 1024 * 1024 },
    ]);

    expect(within(dialog()).getByText('Order · January 2, 2025 · 2.0 MB')).toBeInTheDocument();
    expect(within(dialog()).getByText('2 of 100 documents').closest('p')).toHaveTextContent(
      '2 of 100 documents, about 5.0 MB',
    );
  });

  it('says how to add others once the selection is full', async () => {
    await review(drawings(100));

    expect(within(dialog()).getByText('100 of 100 documents').closest('p')).toHaveTextContent(
      'You have reached the limit. Remove some documents to add others.',
    );
  });

  it('leaves out a type and a date the document does not have', async () => {
    await review([{ ...PERMIT, type: '-', datePosted: Constants.NO_DATE, size: 2048 }]);

    expect(within(dialog()).getByText('2.0 KB')).toBeInTheDocument();
  });

  it('removes one document and moves to the next Remove button', async () => {
    const { user } = await review([PERMIT, LETTER, REPORT]);

    await user.click(button('Remove Comment letter'));

    expect(listed()).toEqual(['Water permit', 'Fish habitat report']);
    expect(button('Remove Fish habitat report')).toHaveFocus();
    expect(status()).toHaveTextContent('Comment letter removed. 2 documents left.');
  });

  it('moves to the previous Remove button when the last document is removed', async () => {
    const { user } = await review([PERMIT, LETTER, REPORT]);

    await user.click(button('Remove Fish habitat report'));

    expect(button('Remove Comment letter')).toHaveFocus();
  });

  it('ticks a document without changing the selection or the download', async () => {
    const { user, opener } = await review([
      { ...PERMIT, size: 2 * 1024 * 1024 },
      { ...LETTER, size: 3 * 1024 * 1024 },
    ]);
    expect(box('Select Water permit')).not.toBeChecked();

    await user.click(box('Select Water permit'));

    expect(box('Select Water permit')).toBeChecked();
    expect(opener).toHaveTextContent('Review and download (2)');
    expect(within(dialog()).getByText('2 of 100 documents').closest('p')).toHaveTextContent(
      '2 of 100 documents, about 5.0 MB',
    );
    expect(button('Download 2 documents')).toBeInTheDocument();
  });

  it('removes the ticked documents from the selection and moves to Select all', async () => {
    const { user, opener } = await review([PERMIT, LETTER, REPORT]);
    expect(button('Remove selected (0)')).toBeDisabled();
    await user.click(box('Select Water permit'));
    await user.click(box('Select Fish habitat report'));

    await user.click(button('Remove selected (2)'));

    expect(listed()).toEqual(['Comment letter']);
    expect(opener).toHaveTextContent('Review and download (1)');
    expect(box('Select all')).toHaveFocus();
    expect(status()).toHaveTextContent('2 documents removed. 1 document left.');
    expect(button('Remove selected (0)')).toBeDisabled();
  });

  it('ticks the rest from a mixed Select all, and unticks them all on the next press', async () => {
    const { user } = await review([PERMIT, LETTER, REPORT]);
    await user.click(box('Select Comment letter'));
    expect(box('Select all')).toBePartiallyChecked();

    await user.click(box('Select all'));
    expect(box('Select all')).toBeChecked();
    expect(button('Remove selected (3)')).toBeEnabled();

    await user.click(box('Select all'));
    expect(box('Select all')).not.toBeChecked();
    expect(button('Remove selected (0)')).toBeDisabled();
  });

  it('ticks the documents of one project from its heading', async () => {
    const { user } = await review([PERMIT, LETTER, REPORT]);

    await user.click(box('Select all documents in Alpha Mine'));
    expect(box('Select Water permit')).toBeChecked();
    expect(box('Select Comment letter')).toBeChecked();
    expect(box('Select Fish habitat report')).not.toBeChecked();

    await user.click(box('Select Water permit'));
    expect(box('Select all documents in Alpha Mine')).toBePartiallyChecked();
  });

  it('removes everything at once and stays open to say so', async () => {
    const { user } = await review([PERMIT, REPORT]);

    await user.click(box('Select all'));
    await user.click(button('Remove selected (2)'));

    expect(within(dialog()).getByText('No documents in this list.')).toBeInTheDocument();
    expect(queryButton(/^Download/)).not.toBeInTheDocument();
    expect(dialog()).toHaveFocus();
  });

  it('forgets the ticked documents once closed', async () => {
    const { user, opener } = await review([PERMIT, REPORT]);
    await user.click(box('Select Water permit'));

    await user.keyboard('{Escape}');
    await user.click(opener);

    expect(box('Select Water permit')).not.toBeChecked();
    expect(button('Remove selected (0)')).toBeDisabled();
  });

  // A "Select all" on the page behind can finish after the dialog has opened.
  it('lists a removed document unticked when it is selected again', async () => {
    const { user } = await review([PERMIT, REPORT]);
    await user.click(box('Select Water permit'));
    await user.click(button('Remove Water permit'));
    expect(listed()).toEqual(['Fish habitat report']);

    act(() => {
      setSelected([PERMIT]);
    });

    expect(box('Select Water permit')).not.toBeChecked();
    expect(button('Remove selected (0)')).toBeDisabled();
  });

  it('offers no filter for ten documents, which are quicker to read', async () => {
    await review(drawings(10));

    expect(listed()).toHaveLength(10);
    expect(within(dialog()).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('keeps the filter box while it is open, and drops it once reopened with ten', async () => {
    const { user, opener } = await review(drawings(11));

    await user.click(button('Remove Drawing 1'));
    expect(listed()).toHaveLength(10);
    expect(filterBox()).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await user.click(opener);
    expect(listed()).toHaveLength(10);
    expect(within(dialog()).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it.each([
    ['the name', 'HABITAT', ['Fish habitat report']],
    ['the project name', 'alpha', ['Water permit', 'Comment letter']],
    ['the type', 'order', ['Water permit']],
    ['words split between the type and the project', 'letter mine', ['Comment letter']],
  ])('filters on %s', async (_field, typed, expected) => {
    const { user } = await review([PERMIT, LETTER, REPORT, ...drawings(10)]);

    await user.type(filterBox(), typed);

    expect(listed()).toEqual(expected);
    expect(within(dialog()).getByText(`Showing ${expected.length} of 13`)).toBeInTheDocument();
  });

  it('says when nothing matches, the dash of an unknown type included', async () => {
    const { user } = await review([{ ...PERMIT, type: '-' }, ...drawings(10)]);

    await user.type(filterBox(), '-');

    expect(within(dialog()).getByText('No documents match "-".')).toBeInTheDocument();
  });

  it('reads the filter result out only once the typing stops', async () => {
    await review([PERMIT, LETTER, ...drawings(10)]);
    vi.useFakeTimers();

    fireEvent.change(filterBox(), { target: { value: 'mine' } });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(status()).not.toHaveTextContent('shown');
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(status()).toHaveTextContent('2 of 12 documents shown');
  });

  it('downloads the whole selection whatever the filter shows', async () => {
    const { user } = await review([PERMIT, ...drawings(10)]);

    await user.type(filterBox(), 'permit');

    expect(listed()).toEqual(['Water permit']);
    expect(button('Download 11 documents')).toBeInTheDocument();
  });

  it('ticks and removes only the documents shown, then clears the emptied filter', async () => {
    const { user } = await review([PERMIT, LETTER, REPORT, ...drawings(8)]);
    await user.click(box('Select Fish habitat report'));
    await user.type(filterBox(), 'mine');
    expect(button('Remove selected (0)')).toBeDisabled();

    await user.click(box('Select all shown'));
    await user.click(button('Remove selected (2)'));

    expect(filterBox()).toHaveValue('');
    expect(listed()).toHaveLength(9);
    expect(box('Select Fish habitat report')).toBeChecked();
    expect(button('Remove selected (1)')).toBeEnabled();
  });

  it('keeps the filter while it still shows a document', async () => {
    const { user } = await review([PERMIT, LETTER, ...drawings(9)]);
    await user.type(filterBox(), 'mine');

    await user.click(box('Select Water permit'));
    await user.click(button('Remove selected (1)'));

    expect(filterBox()).toHaveValue('mine');
    expect(listed()).toEqual(['Comment letter']);
  });

  it.each([
    ['folds 26 documents from two projects', [...drawings(25), REPORT], 0],
    ['leaves 25 documents from two projects open', [...drawings(24), REPORT], 25],
    ['leaves 26 documents from one project open', drawings(26), 26],
  ])('%s', async (_case, docs, rows) => {
    await review(docs);

    expect(listed()).toHaveLength(rows);
  });

  it('opens a folded project on a press', async () => {
    const { user } = await review([...drawings(25), REPORT]);

    await user.click(button(/Cedar Dam \(1\)/));

    expect(listed()).toEqual(['Fish habitat report']);
  });

  it('posts the selection and moves to the page once the download is accepted', async () => {
    const { user } = await review([PERMIT, REPORT]);

    await user.click(button('Download 2 documents'));

    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/demi-search/bulk-downloads');
    expect(JSON.parse(init.body)).toEqual({ documentIds: ['permit', 'report'] });
  });

  it('returns to the button that opened it when the download is refused', async () => {
    fetchMock.mockResolvedValue(json({}, 503));
    const { user, opener } = await review([PERMIT, REPORT]);

    await user.click(button('Download 2 documents'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(opener).toHaveFocus();
    expect(opener).toHaveTextContent('Review and download (2)');
  });

  it('holds the download back, and says why, while three are in progress', async () => {
    ['job-1', 'job-2', 'job-3'].forEach((id) => addJob({ id, count: 2, startedAt: 0 }));
    await review([PERMIT]);

    expect(button('Download 1 document')).toBeDisabled();
    expect(button('Download 1 document')).toHaveAccessibleDescription(
      '3 downloads are already in progress. Wait for one to finish.',
    );
  });

  it('closes when the reader goes to another page', async () => {
    const { router } = await review([PERMIT]);

    await act(() => router.navigate('/projects'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('stays open when only the query string of the page changes', async () => {
    const { router } = await review([PERMIT]);

    await act(() => router.navigate('/search?keywords=fish'));

    expect(dialog()).toBeInTheDocument();
  });
});
