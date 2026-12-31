import { describe, it, expect } from 'vitest';
import { matchRoutes } from 'react-router';
import { routes, searchLoader } from './routes';
import { ContentTabRoute } from './pages/project/extended/extended-route';

function findRoute(path: string) {
  return routes[0].children?.find((route) => route.path === path);
}

async function loaderLocation(path: string, url: string): Promise<string | null> {
  const response = await (findRoute(path)!.loader as any)({ request: new Request(url) });
  return response ? response.headers.get('Location') : null;
}

describe('the legacy list routes', () => {
  it.each([
    {
      path: 'projects-list',
      from: 'http://localhost/projects-list?keywords=coal&currentPage=2',
      to: '/search?record=projects&keywords=coal&currentPage=2',
    },
    {
      path: 'news',
      from: 'http://localhost/news?keywords=fish&currentPage=2',
      to: '/search?record=activities&keywords=fish&currentPage=2',
    },
    {
      path: 'project-notifications',
      from: 'http://localhost/project-notifications?keywords=mine&pcp=open&region=Skeena',
      to: '/search?record=projects&recordKind=notification&keywords=mine&region=Skeena&pcp=open',
    },
    {
      path: 'search/content',
      from: 'http://localhost/search/content?keywords=water&currentPage=3&pageSize=10&sortBy=-score',
      to: '/search?record=documents&scope=inside&keywords=water&currentPage=3&pageSize=10',
    },
  ])(
    'sends /$path to unified search instead of rendering a page of its own',
    async ({ path, from, to }) => {
      expect(await loaderLocation(path, from)).toBe(to);
    },
  );
});

describe('the old static page routes', () => {
  it.each([
    { path: 'process', section: 'legislation' },
    { path: 'legislation', section: 'legislation' },
    { path: 'compliance-oversight', section: 'compliance' },
    { path: 'contact', section: 'contact' },
  ])('sends /$path to its section of /about', async ({ path, section }) => {
    expect(await loaderLocation(path, `http://localhost/${path}`)).toBe(`/about#${section}`);
  });

  it('keeps the query string ahead of the section hash', async () => {
    expect(await loaderLocation('contact', 'http://localhost/contact?x=1')).toBe(
      '/about?x=1#contact',
    );
  });
});

describe('searchLoader', () => {
  it('reads an Angular /search as documents when it carries a document param', async () => {
    expect(
      await loaderLocation('search', 'http://localhost/search?keywords=coal&milestone=m1'),
    ).toBe('/search?record=documents&keywords=coal&milestone=m1');
  });

  it('reads an Angular /search with no document param as documents, the tab it opens on', async () => {
    expect(await loaderLocation('search', 'http://localhost/search?keywords=coal')).toBe(
      '/search?record=documents&keywords=coal',
    );
  });

  it('leaves a new-style /search address to the page', async () => {
    expect(
      await searchLoader({
        request: new Request('http://localhost/search?record=documents&keywords=coal'),
      } as any),
    ).toBeNull();
  });
});

describe('routes', () => {
  it('redirects the wildcard route home', async () => {
    const wildcard = findRoute('*');
    expect(wildcard).toBeDefined();
    const response = await (wildcard!.loader as any)({});
    expect(response.headers.get('Location')).toBe('/');
  });

  it('redirects a bare comment period URL to its details page', async () => {
    const route = findRoute('p/:projId/cp/:commentPeriodId');
    const response = await (route!.loader as any)({
      params: { projId: 'abc', commentPeriodId: 'def' },
    });
    expect(response.headers.get('Location')).toBe('/p/abc/cp/def/details');
  });

  it('gives the project route its top-level tabs plus an index redirect', () => {
    const project = findRoute('p/:projId');
    const paths = project?.children?.map((child) => child.path);
    expect(paths?.filter((path) => !path?.startsWith(':'))).toEqual([
      undefined,
      'overview',
      'timeline',
      'updates',
      'engagement',
      'documents',
      'application',
      'certificates',
      'amendments',
      'project-details',
      'commenting',
      'decisions',
      'compliance',
    ]);
  });

  it('sends a bare project URL to Overview', async () => {
    const index = findRoute('p/:projId')?.children?.find((child) => child.path === undefined);
    const response = await (index!.loader as any)({ params: { projId: 'abc' } });
    expect(response.headers.get('Location')).toBe('/p/abc/overview');
  });

  it('nests the document-type tabs under documents', () => {
    const documents = findRoute('p/:projId')?.children?.find((child) => child.path === 'documents');
    expect(documents?.children?.map((child) => child.path)).toEqual([
      undefined,
      'application',
      'certificates',
      'amendments',
      'compliance',
      'management-plans',
    ]);
  });

  it.each(['application', 'certificates', 'amendments'])(
    'redirects the old top-level /%s path to its sub-tab, filters intact',
    async (tab) => {
      const route = findRoute('p/:projId')?.children?.find(
        (child) => child.path === tab && !!child.loader,
      );
      const response = await (route!.loader as any)({
        params: { projId: 'abc' },
        request: new Request(`http://localhost/p/abc/${tab}?currentPage=2&sortBy=-datePosted`),
      });
      expect(response.headers.get('Location')).toBe(
        `/p/abc/documents/${tab}?currentPage=2&sortBy=-datePosted`,
      );
    },
  );

  it.each([
    ['project-details', 'overview'],
    ['commenting', 'engagement'],
  ])('redirects the renamed /%s path to /%s, search intact', async (from, to) => {
    const route = findRoute('p/:projId')?.children?.find((child) => child.path === from);
    const response = await (route!.loader as any)({
      params: { projId: 'abc' },
      request: new Request(`http://localhost/p/abc/${from}?search=fish`),
    });
    expect(response.headers.get('Location')).toBe(`/p/abc/${to}?search=fish`);
  });

  // Matched through the router, which decodes the params the loaders rebuild a path from.
  it.each([
    { from: '/pn/a%3Fb%23c/cp/d%3Fe%23f', to: '/pn/a%3Fb%23c/cp/d%3Fe%23f/details' },
    { from: '/pn/a%3Fb%23c', to: '/pn/a%3Fb%23c/overview' },
    { from: '/p/a%3Fb%23c/cp/d%3Fe%23f', to: '/p/a%3Fb%23c/cp/d%3Fe%23f/details' },
    { from: '/p/a%3Fb%23c', to: '/p/a%3Fb%23c/overview' },
    { from: '/p/a%3Fb%23c/certificates', to: '/p/a%3Fb%23c/documents/certificates' },
    { from: '/p/a%3Fb%23c/commenting', to: '/p/a%3Fb%23c/engagement' },
  ])('keeps an id holding ? and # encoded when $from redirects', async ({ from, to }) => {
    const leaf = matchRoutes(routes, from)!.at(-1)!;
    const response = await (leaf.route.loader as any)({
      params: leaf.params,
      request: new Request(`http://localhost${from}`),
    });
    expect(response.headers.get('Location')).toBe(to);
  });

  // ContentTabRoute sends any path with a rest, or a segment no extended page owns, to Overview;
  // its own specs prove that. Here: these paths reach it, not a tab or the home redirect.
  it.each([
    { path: '/p/abc/documents/foo', segment: 'documents', rest: 'foo' },
    { path: '/p/abc/overview/foo', segment: 'overview', rest: 'foo' },
    { path: '/p/abc/cp', segment: 'cp', rest: '' },
    { path: '/p/abc/cp/def/details/foo', segment: 'cp', rest: 'def/details/foo' },
  ])('hands $path to the route that sends it to Overview', ({ path, segment, rest }) => {
    const leaf = matchRoutes(routes, path)?.at(-1);
    expect(leaf?.route.Component).toBe(ContentTabRoute);
    expect(leaf?.params).toMatchObject({ projId: 'abc', segment, '*': rest });
  });
});
