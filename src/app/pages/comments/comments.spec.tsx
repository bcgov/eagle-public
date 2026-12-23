import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from 'vitest';
import { renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { openDocumentDownload } from 'app/utils/utils';
import { loadConfig } from 'app/config/config';
import { queryClient } from 'app/api/query-client';
import { logger } from 'app/config/logging';
import { clearToasts, useToasts } from 'app/state/toast';
import { renderAt } from '../../../test-utils';
import { Comments } from './comments';

vi.mock('app/utils/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('app/utils/utils')>()),
  openDocumentDownload: vi.fn(),
}));

const DAY = 24 * 60 * 60 * 1000;

function toastMessages(): string[] {
  return renderHook(() => useToasts()).result.current.map((toast) => toast.message);
}

/** The period as DEMI answers it, filed under the project's Track id with its Eagle id joined on. */
const PERIOD = {
  id: 'cp1',
  projectId: '26',
  projectEagleId: 'proj1',
  dateStarted: new Date(Date.now() - DAY).toISOString(),
  dateCompleted: new Date(Date.now() + DAY).toISOString(),
  instructions: '<p id="instruction-body">Read the guidance</p>',
  additionalText: 'Additional text here',
  informationLabel: 'Information label here',
  relatedDocuments: ['relatedDoc1'],
  openHouses: [{ eventDate: '2026-09-01T07:00:00.000Z', description: 'Community hall' }],
};

/** The project as DEMI answers it: Track's field names, the proponent as a bare scalar. */
const DEMI_PROJECT = {
  eagleId: 'proj1',
  name: 'Site C',
  projectType: 'Energy-Electricity',
  sector: 'Hydroelectric',
  proponentName: 'BC Hydro',
  eacDecision: { name: 'Certificate Issued' },
};

const COMMENTS = [
  {
    id: 'c1',
    author: 'Jane',
    location: 'Victoria',
    comment: 'First comment',
    dateAdded: '2026-08-01T07:00:00.000Z',
    documents: ['commentDoc1'],
  },
  {
    // An anonymous comment carries no author field at all rather than a null one, but eagle-api
    // keeps its location.
    id: 'c2',
    location: 'Nanaimo',
    comment: 'Anonymous comment',
    dateAdded: '2026-08-02T07:00:00.000Z',
    documents: [],
  },
];

/** The documents as DEMI's native `/documents` answers them. */
const DOCUMENTS = [
  { id: 'relatedDoc1', displayName: 'Related report.pdf' },
  { id: 'relatedData', displayName: 'Related data.xlsx' },
  { id: 'unnamedDoc', displayName: null },
  { id: 'unnamedPdf', displayName: null, mimeType: 'application/pdf' },
  { id: 'commentDoc1', documentFileName: 'attachment.pdf', documentSource: 'COMMENT' },
];

const PERIOD_READ = '/demi/api/comment-periods/cp1';
const COMMENT_LIST_PREFIX = '/demi/api/comments?';
const DOCUMENT_PREFIX = '/demi/api/documents?';

interface Sent {
  url: string;
  init?: RequestInit;
}

let sent: Sent[];
let commentCount: number;
let period: typeof PERIOD;
let demiProject: Record<string, unknown>;
let notificationFails: boolean;
let projectFails: boolean;

function json(body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      sent.push({ url, init });

      if (url === PERIOD_READ) return json(period);
      if (url.startsWith('/demi-projects/proj1')) {
        if (projectFails) return new Response('', { status: 500 });
        return json(demiProject);
      }
      if (url.startsWith('/demi/api/notifications/')) {
        if (notificationFails) return new Response('', { status: 500 });
        return json({ id: '5c8a3a3ce7f1f1002466c2b1', name: 'Notified Project' });
      }
      if (url.startsWith(COMMENT_LIST_PREFIX)) {
        return json(COMMENTS.slice(0, commentCount), { 'x-total-count': String(commentCount) });
      }
      if (url.startsWith(DOCUMENT_PREFIX)) {
        const ids = new URL(url, 'http://x').searchParams.get('ids')?.split(',') ?? [];
        return json(DOCUMENTS.filter((doc) => ids.includes(doc.id)));
      }
      return json([]);
    }),
  );
}

function renderComments(path = '/p/proj1/cp/cp1/details') {
  return renderAt(path, [
    { path: '/p/:projId/cp/:commentPeriodId/details', Component: Comments },
    { path: '/pn/:projId/cp/:commentPeriodId/details', Component: Comments },
    { path: '/p/:projId', element: <h1>Project page</h1> },
    { path: '/pn/:projId', element: <h1>Notification page</h1> },
    { path: '/search', element: <h1>Search page</h1> },
  ]).router;
}

function lastCommentListUrl(): string | undefined {
  return sent.filter((entry) => entry.url.startsWith(COMMENT_LIST_PREFIX)).at(-1)?.url;
}

describe('comments', () => {
  const originalEnv = window.__env;

  beforeEach(async () => {
    sent = [];
    commentCount = 2;
    period = PERIOD;
    demiProject = DEMI_PROJECT;
    notificationFails = false;
    projectFails = false;
    // The project read goes through the app-wide cache, which would otherwise carry one test's
    // project into the next.
    queryClient.clear();
    clearToasts();
    // jsdom has no scrollIntoView; the grid calls it on a page change.
    Element.prototype.scrollIntoView = vi.fn();
    window.__env = { logLevel: 4, DEMI_PROJECTS_PATH: '/demi-projects' };
    await loadConfig();
    vi.mocked(openDocumentDownload).mockClear();
    stubFetch();
  });

  afterEach(() => {
    window.__env = originalEnv;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /** The blue band, once the project name is in its h1. */
  async function findBanner(name = 'Site C'): Promise<HTMLElement> {
    // The first render in a worker pays jsdom and React warm-up, which can outlast the 1 s default.
    const heading = await screen.findByRole('heading', { level: 1, name }, { timeout: 4000 });
    const band = heading.closest('.page-masthead.comment-banner');
    expect(band, 'the title is not in the comment banner').not.toBeNull();
    return band as HTMLElement;
  }

  it('holds the period, its instructions and the project facts in the banner under the title', async () => {
    renderComments();

    const band = await findBanner();

    const [status, dates] = within(band).getAllByRole('heading', { level: 2 });
    expect(status).toHaveTextContent('Public Comment Period is Now Open');
    expect(dates.textContent).toMatch(
      /^\w{3} \d{1,2}, \d{4} - \w+ \d{2} @ \d{2}:\d{2} [AP]M P[DS]T$/,
    );
    expect(band.querySelector('#instructions')?.innerHTML).toBe(
      '<p id="instruction-body">Read the guidance</p>',
    );
    expect(within(band).getByText('Additional text here')).toBeInTheDocument();
    expect(within(band).getByText('Information label here')).toBeInTheDocument();

    const fact = (term: string) =>
      within(band).getByText(term, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(fact('Proponent')).toBe('BC Hydro');
    expect(fact('Type')).toBe('Energy-Electricity');
    expect(fact('Sub-type')).toBe('Hydroelectric');
  });

  it('dates the banner from its first day in BC time, whatever zone the browser is in', async () => {
    vi.stubEnv('TZ', 'UTC');
    // 03:00 UTC is the previous evening in Vancouver.
    period = {
      ...PERIOD,
      dateStarted: '2025-03-03T03:00:00.000Z',
      dateCompleted: '2025-04-02T03:00:00.000Z',
    };
    renderComments();

    const [, dates] = within(await findBanner()).getAllByRole('heading', { level: 2 });
    expect(dates).toHaveTextContent(/^Mar 2, 2025 - April 01/);
  });

  it('heads the banner with the status alone when the period has no dates', async () => {
    period = {
      ...PERIOD,
      dateStarted: '',
      dateCompleted: '',
      relatedDocuments: [],
      openHouses: [],
    };
    renderComments();

    expect(within(await findBanner()).getAllByRole('heading', { level: 2 })).toHaveLength(1);
  });

  it.each([
    ['Certificate Issued', 'success'],
    ['Certificate Refused', 'danger'],
    ['Assessment Terminated', 'danger'],
    ['Exemption Order', 'info'],
  ])('shows the "%s" decision in the banner as a read-only %s pill', async (decision, tone) => {
    demiProject = { ...DEMI_PROJECT, eacDecision: { name: decision } };
    renderComments();

    const pill = within(await findBanner()).getByText(decision);
    expect(pill).toHaveClass('status-pill', `status-pill--${tone}`);
    expect(pill.closest('button, a')).toBeNull();
  });

  it('leaves the decision pill out when the project has none', async () => {
    demiProject = { ...DEMI_PROJECT, eacDecision: undefined };
    renderComments();

    const band = await findBanner();
    expect(within(band).getByText('Proponent', { selector: 'dt' })).toBeInTheDocument();
    expect(band.querySelector('.status-pill')).toBeNull();
  });

  it('leaves the main landmark to the app shell', async () => {
    renderComments();

    await findBanner();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
  });

  it('lists the related documents and open houses in the banner, and downloads a document', async () => {
    renderComments();

    const band = await findBanner();
    const docs = await within(band).findByRole('region', { name: 'Related Documents' });
    await userEvent.click(within(docs).getByRole('button', { name: /Related report.pdf/ }));
    expect(openDocumentDownload).toHaveBeenCalledWith(
      expect.objectContaining({ _id: 'relatedDoc1' }),
    );

    const openHouses = within(band).getByRole('region', { name: 'Open Houses' });
    expect(within(openHouses).getByText('Community hall')).toBeInTheDocument();
  });

  it('shows a dash for an open house with no date', async () => {
    period = { ...PERIOD, openHouses: [{ eventDate: '', description: 'Community hall' }] };
    renderComments();

    const openHouses = within(await findBanner()).getByRole('region', { name: 'Open Houses' });
    expect(within(openHouses).getByRole('listitem')).toHaveTextContent(/^Date: -Description:/);
  });

  it('opens a related PDF without announcing a download', async () => {
    renderComments();

    await userEvent.click(await screen.findByRole('button', { name: /Related report.pdf/ }));

    expect(openDocumentDownload).toHaveBeenCalledOnce();
    expect(toastMessages()).not.toContain('Downloading document');
  });

  it('announces the download of a related file the browser cannot show', async () => {
    period = { ...PERIOD, relatedDocuments: ['relatedData'] };
    renderComments();

    await userEvent.click(await screen.findByRole('button', { name: /Related data.xlsx/ }));

    expect(toastMessages()).toContain('Downloading document');
  });

  it('says a related PDF opens in a new tab, and a file that downloads does not', async () => {
    period = { ...PERIOD, relatedDocuments: ['relatedDoc1', 'relatedData'] };
    renderComments();

    expect(
      await screen.findByRole('button', { name: /^Related report\.pdf\s*\(opens in new tab\)$/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Related data.xlsx' })).toBeInTheDocument();
  });

  it('names an unnamed related PDF as opening, not downloading', async () => {
    period = { ...PERIOD, relatedDocuments: ['unnamedPdf'] };
    renderComments();

    expect(
      await screen.findByRole('button', { name: 'Open unnamed document (opens in new tab)' }),
    ).toBeInTheDocument();
  });

  it('leaves an unnamed related document blank on its own row, still named for a screen reader', async () => {
    period = { ...PERIOD, relatedDocuments: ['relatedDoc1', 'unnamedDoc'] };
    renderComments();

    const docs = await screen.findByRole('region', { name: 'Related Documents' });
    const unnamed = await within(docs).findByRole('button', { name: 'Download unnamed document' });
    const label = unnamed.querySelector('span');
    expect(label).toHaveTextContent(/^$/);
    expect(label).not.toHaveAttribute('title');
    expect(unnamed.closest('li')?.parentElement).toBe(docs.querySelector('ul'));
    expect(docs.textContent).not.toMatch(/undefined|null|[-·|,]\s*$/);
    expect(sent.map((entry) => entry.url)).toContain(
      '/demi/api/documents?pageSize=2&ids=relatedDoc1%2CunnamedDoc',
    );

    await userEvent.click(unnamed);
    expect(openDocumentDownload).toHaveBeenCalledWith(
      expect.objectContaining({ _id: 'unnamedDoc' }),
    );
  });

  it('leaves out the document and open house cards when the period has neither', async () => {
    period = { ...PERIOD, relatedDocuments: [], openHouses: [] };
    renderComments();

    await findBanner();
    await screen.findByText('First comment');
    expect(screen.queryByRole('region', { name: 'Related Documents' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Open Houses' })).not.toBeInTheDocument();
  });

  it('ends the banner with Back in the on-dark button style', async () => {
    renderComments();

    const band = await findBanner();
    expect(within(band).getByRole('button', { name: 'Back to Project Details' })).toHaveClass(
      'btn-on-dark',
    );
    expect(band).not.toHaveAttribute('aria-busy');
  });

  it.each([
    [
      'Public Comment Period is Now Closed',
      '2017-04-05T19:00:00.000Z',
      '2017-05-04T16:00:00.000Z',
      'Apr 5, 2017 - May 04 @ 09:00 AM PDT',
    ],
    [
      'Public Comment Period is Upcoming',
      '2026-03-02T20:00:00.000Z',
      '2026-03-31T16:00:00.000Z',
      'Mar 2, 2026 - March 31 @ 09:00 AM PDT',
    ],
  ])('states "%s" and the date range under the title', async (status, start, end, range) => {
    vi.setSystemTime(new Date('2026-03-01T20:00:00.000Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    period = { ...PERIOD, dateStarted: start, dateCompleted: end };
    renderComments();

    const [heading, dates] = within(await findBanner()).getAllByRole('heading', { level: 2 });
    expect(heading).toHaveTextContent(status);
    expect(dates).toHaveTextContent(range);
  });

  it('leads back through the project in the banner trail', async () => {
    renderComments();

    const band = await findBanner();
    const trail = within(band).getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(within(trail).getByRole('link', { name: 'Search' })).toHaveAttribute(
      'href',
      '/search?record=projects',
    );
    expect(within(trail).getByRole('link', { name: 'Site C' })).toHaveAttribute('href', '/p/proj1');
    expect(within(trail).getByText('Comment period')).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('navigation', { name: 'Breadcrumb' })).toHaveLength(1);
  });

  it('holds the banner busy, with no Back button, until the period loads', async () => {
    renderComments();

    const loading = screen.getByText('Loading comment period');
    expect(loading.closest('.page-masthead')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('button', { name: /Back to/ })).not.toBeInTheDocument();
    expect(await findBanner()).not.toHaveAttribute('aria-busy');
  });

  it('leaves the project facts off a project notification period', async () => {
    renderComments('/pn/5c8a3a3ce7f1f1002466c2b1/cp/cp1/details');

    const band = await findBanner('Notified Project');
    expect(within(band).getByText('Additional text here')).toBeInTheDocument();
    expect(within(band).queryByText('Proponent', { selector: 'dt' })).not.toBeInTheDocument();
    expect(band.querySelector('.status-pill')).toBeNull();
    expect(within(band).getByText('Public Comment Period is Now Open')).toBeInTheDocument();
  });

  it('lists each comment under its author, with place and files, resolving files in one batch', async () => {
    renderComments();

    expect(await screen.findByText('First comment')).toBeInTheDocument();
    const [jane, anonymous] = screen
      .getAllByRole('listitem')
      .filter((item) => within(item).queryByRole('heading', { level: 3 }));
    expect(within(jane).getByRole('heading', { level: 3 })).toHaveTextContent('Jane');
    expect(within(jane).getByText(/August 1, 2026.*Victoria$/)).toBeInTheDocument();
    expect(within(jane).getByText('1 document')).toBeInTheDocument();
    expect(
      within(jane).getByRole('link', { name: /^attachment\.pdf\s*\(opens in new tab\)$/ }),
    ).toHaveAttribute('href', '/demi-search/documents/commentDoc1/download?inline=1');
    expect(within(anonymous).getByRole('heading', { level: 3 })).toHaveTextContent('Anonymous');
    expect(within(anonymous).getByText('Anonymous comment')).toBeInTheDocument();

    const attachmentReads = sent.filter((entry) => entry.url.includes('ids=commentDoc1'));
    expect(attachmentReads.map((entry) => entry.url)).toEqual([
      '/demi/api/documents?pageSize=1&ids=commentDoc1',
    ]);
  });

  // Both paths hand the document to `openDocumentDownload`. The deployed CSP bars fetching a
  // presigned URL from script, so nothing here may fetch one.
  it('opens a comment attachment through openDocumentDownload', async () => {
    renderComments();

    await userEvent.click(await screen.findByText('attachment.pdf'));

    expect(openDocumentDownload).toHaveBeenCalledWith(
      expect.objectContaining({ _id: 'commentDoc1' }),
    );
  });

  it('opens a related document through openDocumentDownload', async () => {
    renderComments();

    await userEvent.click(await screen.findByText('Related report.pdf'));

    expect(openDocumentDownload).toHaveBeenCalledWith(
      expect.objectContaining({ _id: 'relatedDoc1' }),
    );
  });

  it('reads the period named in the route, then the first page of its comments, newest first', async () => {
    renderComments();

    await screen.findByText('First comment');
    expect(sent.some((entry) => entry.url === PERIOD_READ)).toBe(true);
    const listRequest = sent.find((entry) => entry.url.startsWith(COMMENT_LIST_PREFIX));
    expect(listRequest?.url).toBe(
      `${COMMENT_LIST_PREFIX}page=1&pageSize=10&count=true&sort=-dateAdded&period=cp1`,
    );
  });

  it('pages through comments and returns to page one on a page-size change', async () => {
    commentCount = 25;
    renderComments();

    await screen.findByText('First comment');
    await userEvent.click(screen.getAllByLabelText('Go to page 2')[0]);
    await waitFor(() => expect(lastCommentListUrl()).toContain('?page=2&pageSize=10&'));

    await userEvent.click(screen.getAllByTitle('Show 25 records per page')[0]);
    await waitFor(() => expect(lastCommentListUrl()).toContain('?page=1&pageSize=25&'));
  });

  it('counts the comments above the list, with a pager beside the count', async () => {
    commentCount = 25;
    renderComments();

    const count = await screen.findByText('1–10 of 25 comments');
    expect(count).toHaveAttribute('role', 'status');
    const bar = count.closest('.display-grid__bar') as HTMLElement;
    const topPager = within(bar).getByRole('navigation', { name: 'Comment pages, top' });

    await userEvent.click(within(topPager).getByLabelText('Go to page 2'));
    await waitFor(() => expect(lastCommentListUrl()).toContain('?page=2&pageSize=10&'));
    expect(await screen.findByText('11–20 of 25 comments')).toBeInTheDocument();
    // The bottom pager stays.
    expect(screen.getByRole('navigation', { name: 'Result pages' })).toBeInTheDocument();
    // The grid's own top pager would repeat the toolbar's.
    expect(screen.queryByRole('navigation', { name: 'Result pages, top' })).toBeNull();
  });

  it('says so when there are no comments', async () => {
    commentCount = 0;
    renderComments();

    expect(await screen.findByText('There are no comments.')).toBeInTheDocument();
  });

  it('holds back the no-comments message until the period and its comments have loaded', async () => {
    commentCount = 0;
    renderComments();

    expect(screen.getByText('Loading comment period')).toBeInTheDocument();
    expect(screen.queryByText('There are no comments.')).not.toBeInTheDocument();
    expect(await screen.findByText('There are no comments.')).toBeInTheDocument();
  });

  it('keeps the place off an anonymous comment and shows it on a named one', async () => {
    renderComments();

    await screen.findByText('Anonymous comment');
    const [named, anonymous] = screen
      .getAllByRole('listitem')
      .filter((item) => within(item).queryByRole('heading', { level: 3 }));
    expect(within(named).getByText(/Victoria$/)).toBeInTheDocument();
    expect(within(anonymous).queryByText(/Nanaimo/)).not.toBeInTheDocument();
  });

  it('goes back to the project page', async () => {
    const router = renderComments();

    await userEvent.click(await screen.findByRole('button', { name: 'Back to Project Details' }));
    expect(router.state.location.pathname).toBe('/p/proj1');
  });

  it('names a project notification from its record and links the trail to its page', async () => {
    renderComments('/pn/5c8a3a3ce7f1f1002466c2b1/cp/cp1/details');

    const band = await findBanner('Notified Project');
    expect(
      sent.some((entry) => entry.url === '/demi/api/notifications/5c8a3a3ce7f1f1002466c2b1'),
    ).toBe(true);
    expect(
      sent.some((entry) => entry.url.startsWith('/demi-projects/5c8a3a3ce7f1f1002466c2b1')),
    ).toBe(false);

    const trail = within(band).getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Search' })).toHaveAttribute(
      'href',
      '/search?record=projects&recordKind=notification',
    );
    expect(within(trail).getByRole('link', { name: 'Notified Project' })).toHaveAttribute(
      'href',
      '/pn/5c8a3a3ce7f1f1002466c2b1',
    );
  });

  it('sends Back on a project notification period to the notification page', async () => {
    const router = renderComments('/pn/5c8a3a3ce7f1f1002466c2b1/cp/cp1/details');

    await findBanner('Notified Project');
    await userEvent.click(
      screen.getByRole('button', { name: 'Back to Project Notification Details' }),
    );
    expect(router.state.location.pathname).toBe('/pn/5c8a3a3ce7f1f1002466c2b1');
  });

  it('still shows the period and its comments when the notification fails to load', async () => {
    notificationFails = true;
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const router = renderComments('/pn/5c8a3a3ce7f1f1002466c2b1/cp/cp1/details');

    expect(await screen.findByText('First comment')).toBeInTheDocument();
    expect(screen.getByText('Public Comment Period is Now Open')).toBeInTheDocument();
    await waitFor(() =>
      expect(warn.mock.calls.map((call) => call[0])).toContain(
        'Error loading project notification',
      ),
    );

    // With no record to name, Back falls back to the notification rows of the projects list.
    await userEvent.click(screen.getByRole('button', { name: 'Back to Project Notifications' }));
    expect(router.state.location.pathname + router.state.location.search).toBe(
      '/search?record=projects&recordKind=notification',
    );
  });

  it('leaves the unnamed record out of the trail links when the notification fails to load', async () => {
    notificationFails = true;
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    renderComments('/pn/5c8a3a3ce7f1f1002466c2b1/cp/cp1/details');

    await screen.findByText('First comment');
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(
      within(trail)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/', '/search?record=projects&recordKind=notification']);
  });

  it('sends Back to the projects list when the project fails to load', async () => {
    projectFails = true;
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const router = renderComments();

    await screen.findByText('First comment');
    await userEvent.click(screen.getByRole('button', { name: 'Back to Projects' }));
    expect(router.state.location.pathname + router.state.location.search).toBe(
      '/search?record=projects',
    );
  });

  it('offers no way to submit a comment on an open period', async () => {
    renderComments();

    await screen.findByText('Public Comment Period is Now Open');
    // The comment list settling is what puts the whole page on screen; asserting before it
    // would pass whether or not the entry point is there.
    await screen.findByText('First comment');
    expect(screen.queryByRole('button', { name: /Submit|Add.*Comment/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
