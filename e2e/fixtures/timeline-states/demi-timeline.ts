/** Answers every DEMI read of one made-up project's page, so nothing on it comes from live data. */
import type { Page, Route } from '@playwright/test';

import { LISTS, type TimelineState } from './projects';

const CONFIG = {
  ENVIRONMENT: 'timeline-states',
  SEARCH_API_PATH: '/demi-search',
  ACCESS_GATE: false,
  DEBUG_MODE: false,
};

/** A path with no fixture answers 404, so a read the page starts making is noticed. */
export async function routeTimelineState(page: Page, state: TimelineState): Promise<void> {
  const rowsByKind: Record<string, unknown[]> = {
    lists: LISTS,
    documents: state.documents,
    'comment-periods': state.commentPeriods,
    updates: [],
  };
  const notHeld = (route: Route) =>
    route.fulfill({ status: 404, json: { error: `no fixture for ${route.request().url()}` } });

  await page.route('**/demi-search/**', (route) =>
    route.request().url().endsWith('/config') ? route.fulfill({ json: CONFIG }) : notHeld(route),
  );
  await page.route('**/demi-projects/**', (route) =>
    route.request().url().endsWith(`/${state.eagleId}`)
      ? route.fulfill({ json: state.project })
      : notHeld(route),
  );
  await page.route('**/demi/api/**', (route) => {
    const url = new URL(route.request().url());
    const kind = url.pathname.replace(/.*\/demi\/api\//, '');
    const held = rowsByKind[kind];
    if (!held) return notHeld(route);
    // DEMI files documents and comment periods under its own id, not the Eagle one in the address.
    const asked = url.searchParams.get('project');
    const rows = asked === null || asked === state.project['id'] ? held : [];
    return route.fulfill({ json: rows, headers: { 'x-total-count': String(rows.length) } });
  });
}
