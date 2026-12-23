import activities from '../fixtures/unified-search/activities.json';
import { routeDemiSearch } from '../fixtures/unified-search/demi-search';
import { test, expect, type Page } from '../support/fixtures';
import {
  checkBaseline,
  gridCount,
  ready,
  recordApiCalls,
  waitForNativePage,
} from '../support/helpers';

/**
 * /search. Reads are answered from `e2e/fixtures/unified-search`, so counts and row order are
 * fixed; the first test alone hits the real backend, because the calls it pins are the point.
 */

const ROWS = '.display-grid__row';
/** The body of the update the activities list opens on, long enough to be cut to an excerpt. */
const LONG_UPDATE = activities.find((update) => update._id === 'u1')?.content ?? '';
/** The first data cell of a row. A selectable table puts its checkbox cell ahead of it. */
const NAME = 'td.display-grid__cell:not(.display-grid__cell--select)';
/** The documents tab's first row: its name links to its project's documents tab, in place. */
const FIRST_DOCUMENT = 'Amendment #3 Application — Volume 1';
const SECOND_DOCUMENT = 'Application Information Requirements — Draft';

/** Fixture-backed page: deterministic rows, and nothing leaves the box. */
async function openSearch(page: Page, url = '/search'): Promise<void> {
  await routeDemiSearch(page);
  await page.goto(url);
  await page.locator('.display-grid').waitFor({ state: 'visible' });
}

function pill(page: Page, label: string) {
  return page.locator('[data-tour="types"] button').filter({ hasText: label });
}

/**
 * The next page read of a native list, with the query it sent. The fixture answers 400 for a
 * parameter the list does not take or a text filter given twice, so the status checks the name too.
 */
function nextNativeRead(page: Page, kind: string) {
  return page
    .waitForResponse((r) => {
      const url = new URL(r.url());
      return url.pathname.endsWith(`/demi/api/${kind}`) && url.searchParams.has('page');
    })
    .then((r) => ({ status: r.status(), params: new URL(r.url()).searchParams }));
}

function keywordField(page: Page) {
  return page.getByRole('searchbox', {
    name: 'Search projects, documents, updates and comment periods',
  });
}

test('the projects tab lists projects from the native project-records list', async ({ page }) => {
  const calls = recordApiCalls(page);
  const answer = waitForNativePage(page, 'project-records');
  await page.goto('/search?record=projects');
  const listed = await answer;
  await ready(page);
  expect(listed.status).toBe(200);

  await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible();
  for (const column of ['Project', 'Proponent', 'Type', 'Region', 'Phase']) {
    await expect(page.getByRole('columnheader', { name: column, exact: true })).toBeVisible();
  }
  // Last updated starts switched off, so the tab opens on what a project is rather than its date.
  await expect(page.getByRole('columnheader', { name: 'Last updated', exact: true })).toHaveCount(
    0,
  );

  const rows = page.locator(ROWS);
  await expect(rows).toHaveCount(Math.min(25, listed.total));
  await expect(rows.first().locator(NAME).first()).toHaveText(listed.rows[0]?.name ?? '');
  expect((await gridCount(page)).total).toBe(listed.total);

  checkBaseline('search', calls);
});

/** A colour as its sRGB channels, whatever notation the browser reports it in. */
function channels(colour: string): number[] {
  const numbers = colour.match(/[\d.]+/g)?.map(Number) ?? [];
  return colour.startsWith('color(')
    ? numbers.slice(0, 3)
    : numbers.slice(0, 3).map((n) => n / 255);
}

/** Rough lightness, enough to say one fill is a step towards white from another. */
function lightness(colour: string): number {
  const [r, g, b] = channels(colour);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('the chosen record pill is a white chip, and hover lifts the fill of the others', async ({
  page,
}) => {
  await openSearch(page, '/search?record=projects');

  const bandBlue = await page
    .locator('.page-masthead')
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  const style = (label: string) =>
    pill(page, label).evaluate((el) => {
      const computed = getComputedStyle(el);
      return { colour: computed.color, background: computed.backgroundColor };
    });

  // Chosen: the band's blue on white, the reverse of the band's own ink.
  expect(await style('Projects')).toEqual({ colour: bandBlue, background: 'rgb(255, 255, 255)' });
  // The rest carry no fill at all, so the band shows through.
  expect((await style('Documents')).background).toBe('rgba(0, 0, 0, 0)');

  await pill(page, 'Documents').hover();
  const hovered = await style('Documents');
  expect(hovered.colour).toBe('rgb(255, 255, 255)');
  expect(hovered.background, 'the hover fill is not the bare band').not.toBe(bandBlue);
  expect(
    lightness(hovered.background),
    'the hover fill is the band blue a step towards white',
  ).toBeGreaterThan(lightness(bandBlue));
});

test('a table row takes no hover tint or pointer, because only its link opens anything', async ({
  page,
}) => {
  await openSearch(page, '/search?record=projects');
  const row = page.locator(`tbody ${ROWS}`).first();
  const style = () =>
    row.evaluate((el) => {
      const computed = getComputedStyle(el);
      return { background: computed.backgroundColor, cursor: computed.cursor };
    });
  const resting = await style();

  // The last cell, not the name: hovering the link itself would say nothing about the row.
  await row.locator('td').last().hover();
  expect(await style()).toEqual(resting);
  expect(resting.cursor).toBe('auto');
});

test('every record pill carries its own count for the typed keyword', async ({ page }) => {
  await openSearch(page);
  await keywordField(page).fill('mine');

  // Four projects and two notifications.
  await expect(pill(page, 'Projects').locator('.unified-search__pill-count')).toHaveText('6');
  await expect(pill(page, 'Documents').locator('.unified-search__pill-count')).toHaveText('0');
  await expect(pill(page, 'Updates').locator('.unified-search__pill-count')).toHaveText('1');
  // Notifications are rows of the projects tab, with no pill of their own.
  await expect(pill(page, 'Project notifications')).toHaveCount(0);
});

test('a keyword narrows the rows and lands in the URL', async ({ page }) => {
  await openSearch(page, '/search?record=projects');
  await keywordField(page).fill('coal');

  await expect(page.locator(ROWS)).toHaveCount(1);
  await expect(page.locator(ROWS).first().locator(NAME).first()).toHaveText('Sukunka Coal');
  await expect(page).toHaveURL(/[?&]keywords=coal(&|$)/);
  expect(await gridCount(page)).toEqual({ first: 1, last: 1, total: 1 });
});

test('the projects tab opens in name order, and the header reverses it', async ({ page }) => {
  await openSearch(page, '/search?record=projects');
  const header = page.getByRole('columnheader', { name: 'Project', exact: true });
  const firstName = page.locator(ROWS).first().locator(NAME).first();

  // The tab's own sort, with nothing on the address to say so.
  await expect(header).toHaveAttribute('aria-sort', 'ascending');
  expect(new URL(page.url()).searchParams.get('sortBy')).toBeNull();
  await expect(firstName).toHaveText('7 Mile Renewable Fuels Production Facility');

  await header.getByRole('button').click();
  // The URL settles first; reading aria-sort before it would find the pre-click value.
  await expect.poll(() => new URL(page.url()).searchParams.get('sortBy')).toBe('-name');
  await expect(header).toHaveAttribute('aria-sort', 'descending');
  await expect(firstName).toHaveText('Willow Creek Wind');

  await header.getByRole('button').click();
  // `+name` goes on the wire unencoded, so a URL parser reads it back as " name".
  await expect.poll(() => new URL(page.url()).searchParams.get('sortBy')).toMatch(/^[+ ]name$/);
  await expect(header).toHaveAttribute('aria-sort', 'ascending');
  await expect(firstName).toHaveText('7 Mile Renewable Fuels Production Facility');
});

test('a deep link restores the keyword, the sort and the page size', async ({ page }) => {
  await openSearch(page, '/search?record=projects&keywords=mine&sortBy=-name&pageSize=10');

  await expect(keywordField(page)).toHaveValue('mine');
  await expect(page.locator(ROWS)).toHaveCount(6);
  await expect(page.locator(ROWS).first().locator(NAME).first()).toHaveText('Sukunka Coal');
  expect(await gridCount(page)).toEqual({ first: 1, last: 6, total: 6 });
});

test('pagination moves to the second page and records it in the URL', async ({ page }) => {
  await openSearch(page, '/search?record=projects&pageSize=10');
  await expect(page.locator(ROWS)).toHaveCount(10);

  await page.getByRole('button', { name: 'Go to page 2' }).first().click();

  expect(new URL(page.url()).searchParams.get('currentPage')).toBe('2');
  await expect(page.locator(ROWS)).toHaveCount(10);
  // 11th of the 12 projects and 8 notifications in name order, which is what the tab lists by.
  await expect(page.locator(ROWS).first().getByRole('link')).toHaveAccessibleName(
    'Nechako Valley Wind Project notification',
  );
  expect(await gridCount(page)).toEqual({ first: 11, last: 20, total: 20 });
});

test('a filter in the header row narrows the rows to that value', async ({ page }) => {
  await openSearch(page, '/search?record=projects');
  await page.locator('[data-tour="filterrow"] button[aria-label="Filter by Region"]').click();
  await page.getByRole('group', { name: 'Filter by Region' }).getByText('Skeena').click();

  expect(new URL(page.url()).searchParams.get('region')).toBe('Skeena');
  // Five projects and one notification.
  await expect(page.locator(ROWS)).toHaveCount(6);
  await expect(page.locator(ROWS).first().locator(NAME).first()).toHaveText('Cedar LNG');
});

/** Opens a tab whose Proponent column offers 60 names, over the 40 a list shows unsearched. */
async function openWithManyProponents(page: Page, url: string): Promise<void> {
  await routeDemiSearch(page);
  const names = Array.from({ length: 60 }, (_, index) => ({
    id: `org-${index}`,
    name: `Proponent ${String(index).padStart(2, '0')} Ltd.`,
    companyType: 'Proponent/Certificate Holder',
  }));
  await page.route('**/demi/api/organizations**', (route) => {
    const first = new URL(route.request().url()).searchParams.get('page') === '1';
    return route.fulfill({ json: first ? names : [], headers: { 'x-total-count': '60' } });
  });
  const orgs = page.waitForResponse((r) => r.url().includes('/demi/api/organizations'));
  await page.goto(url);
  await orgs;
  await page.locator(ROWS).first().waitFor({ state: 'visible' });
}

test('a long proponent list opens as a tall checkbox list under a focused search box', async ({
  page,
}) => {
  await openWithManyProponents(page, '/search?record=projects');

  await page.getByRole('button', { name: 'Filter by Proponent' }).click();

  const popover = page.getByRole('group', { name: 'Filter by Proponent' });
  await expect(popover.getByRole('searchbox', { name: 'Search proponent' })).toBeFocused();
  const rect = await popover.boundingBox();
  const inside = await popover.getByRole('checkbox').evaluateAll(
    (boxes, area) =>
      boxes.filter((box) => {
        const at = box.getBoundingClientRect();
        return area !== null && at.top >= area.y && at.bottom <= area.y + area.height;
      }).length,
    rect,
  );
  expect(inside).toBeGreaterThanOrEqual(5);
});

test('the proponent popover draws over the site footer it overlaps', async ({ page }) => {
  // One row, so the footer sits close under the filter row.
  await openWithManyProponents(page, '/search?record=projects&nameContains=Cedar%20LNG');
  await expect(page.locator(ROWS)).toHaveCount(1);
  const button = page.getByRole('button', { name: 'Filter by Proponent' });
  await button.evaluate((element) => {
    window.scrollBy(0, element.getBoundingClientRect().top - 200);
  });

  await button.click();

  const popover = await page.locator('.display-grid__picker').boundingBox();
  const footer = await page.locator('#footer').boundingBox();
  expect(popover).not.toBeNull();
  expect(footer).not.toBeNull();
  const pop = popover as NonNullable<typeof popover>;
  const foot = footer as NonNullable<typeof footer>;
  // The point must be one the two boxes share, or the check below proves nothing.
  const y = Math.max(pop.y, foot.y) + 10;
  expect(y).toBeLessThan(Math.min(pop.y + pop.height, foot.y + foot.height));
  const onTop = await page.evaluate(
    ([x, atY]) => Boolean(document.elementFromPoint(x, atY)?.closest('.display-grid__picker')),
    [pop.x + pop.width / 2, y] as const,
  );
  expect(onTop).toBe(true);
});

test('copy link puts the address of the current view on the clipboard', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSearch(page, '/search?keywords=mine&sortBy=-name');
  const copy = page.locator('[data-tour="copy"]');

  await copy.click();

  // The button carries a Material Icons ligature next to its label, so the label is a substring.
  await expect(copy).toContainText('Link copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
});

test('the documents pill switches the grid to the document columns', async ({ page }) => {
  await openSearch(page);
  await pill(page, 'Documents').click();

  expect(new URL(page.url()).searchParams.get('record')).toBe('documents');
  for (const column of [
    'Name',
    'Date posted',
    'Document type',
    'Milestone',
    'Project phase',
    'Author',
  ]) {
    await expect(page.getByRole('columnheader', { name: column, exact: true })).toBeVisible();
  }
  await expect(page.locator(ROWS)).toHaveCount(18);
  await expect(
    page.locator(ROWS).first().locator(NAME).first().getByRole('link'),
  ).toHaveAccessibleName(FIRST_DOCUMENT);
});

test('the activities pill lists updates as full-width rows', async ({ page }) => {
  await openSearch(page);
  await pill(page, 'Updates').click();

  expect(new URL(page.url()).searchParams.get('record')).toBe('activities');
  // A list has no column headings, and nothing to hide, so no column picker either.
  await expect(page.getByRole('columnheader')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Columns shown' })).toHaveCount(0);

  const rows = page.locator(ROWS);
  await expect(rows).toHaveCount(10);
  // Newest first, which for an update is `dateAdded`.
  const first = rows.first();
  await expect(first.getByRole('heading', { level: 3 })).toHaveText(
    'Amendment #3 application accepted for review',
  );
  await expect(first.getByRole('link', { name: 'Cedar LNG' })).toHaveAttribute('href', '/p/p1');
  await expect(
    first.getByRole('link', { name: 'Amendment #3 Application — Volume 1.pdf' }),
  ).toBeVisible();

  // Rows stack their parts with nothing beside them, so the body runs the full row width.
  const size = await first.evaluate((row) => {
    const body = row.querySelector('.display-grid__row-body') as HTMLElement;
    return {
      row: row.getBoundingClientRect().width,
      body: body.getBoundingClientRect().width,
      cap: getComputedStyle(body).maxWidth,
    };
  });
  expect(size.cap).toBe('none');
  expect(size.body).toBeGreaterThan(size.row * 0.9);
});

test('a long update is cut to an excerpt until Show more opens it', async ({ page }) => {
  await openSearch(page, '/search?record=activities');
  const first = page.locator(ROWS).first();
  const body = first.locator('.display-grid__row-body');

  // The cut is by character rather than by line, so the row says the same thing at every width.
  const excerpt = (await body.innerText()).trim();
  expect(excerpt).toMatch(/…$/);
  expect(excerpt.length).toBeLessThan(LONG_UPDATE.length);
  expect(
    LONG_UPDATE.startsWith(excerpt.slice(0, -1)),
    'the excerpt is the head of the update',
  ).toBe(true);

  await first.getByRole('button', { name: 'Show more' }).click();

  await expect(body).toHaveText(LONG_UPDATE);
  await expect(first.getByRole('button', { name: 'Show less' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );

  await first.getByRole('button', { name: 'Show less' }).click();

  await expect(body).toHaveText(excerpt);
  await expect(first.getByRole('button', { name: 'Show more' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('the projects tab narrows to notifications, each marked and linked to its own page', async ({
  page,
}) => {
  await openSearch(page, '/search?record=projects');
  await page.getByRole('button', { name: /More filters/ }).click();
  await page.getByLabel('Project or notification').selectOption('Project notification');

  expect(new URL(page.url()).searchParams.get('recordKind')).toBe('notification');
  const rows = page.locator(`tbody ${ROWS}`);
  await expect(rows).toHaveCount(8);
  await expect(rows.getByRole('img', { name: 'Project notification' })).toHaveCount(8);
  const first = rows.first();
  await expect(first.getByRole('link', { name: 'Bear Creek Aggregate Expansion' })).toHaveAttribute(
    'href',
    '/pn/5c8a3a3ce7f1f1002466c2d1',
  );
});

test('the comment period filter lives in the panel, because it has no column', async ({ page }) => {
  await openSearch(page, '/search?record=projects');

  await page.getByRole('button', { name: /More filters/ }).click();
  await page.getByLabel('Comment period status').selectOption('Open');

  expect(new URL(page.url()).searchParams.get('pcp')).toBe('open');
  await expect(page.locator(`tbody ${ROWS}`)).toHaveCount(2);
  expect((await gridCount(page)).total).toBe(2);
});

test('the Sub-type filter narrows projects by their sector', async ({ page }) => {
  await openSearch(page, '/search?record=projects');
  await expect(page.locator(ROWS)).toHaveCount(20);
  // Sub-type starts hidden, and a hidden column draws no filter.
  await page.getByRole('button', { name: 'Columns', exact: true }).click();
  await page
    .getByRole('group', { name: 'Columns shown' })
    .getByRole('checkbox', { name: 'Sub-type' })
    .click();
  await page.getByRole('button', { name: 'Columns', exact: true }).click();

  const read = nextNativeRead(page, 'project-records');
  await page.getByRole('button', { name: 'Filter by Sub-type' }).click();
  await page
    .getByRole('group', { name: 'Filter by Sub-type' })
    .getByRole('checkbox', { name: 'Metal Mines' })
    .click();
  const sent = await read;

  expect(sent.status).toBe(200);
  expect(sent.params.getAll('sector')).toEqual(['Metal Mines']);
  await expect(page.locator(ROWS)).toHaveCount(3);
  await expect(page.locator(ROWS).first().locator(NAME).first()).toHaveText(
    'Eskay Creek Revitalization',
  );
});

test('the Phase header sorts projects by the phase name', async ({ page }) => {
  await openSearch(page, '/search?record=projects');
  await expect(page.locator(ROWS)).toHaveCount(20);
  const header = page.getByRole('columnheader', { name: 'Phase', exact: true });

  const read = nextNativeRead(page, 'project-records');
  await header.getByRole('button').click();
  const sent = await read;

  // The phase is a `List` ref: DEMI sorts it by the name inside and answers 400 for the bare key.
  expect(sent.params.get('sort')).toBe('currentPhaseName.name');
  expect(sent.status).toBe(200);
  await expect(header).toHaveAttribute('aria-sort', 'ascending');
  // Second only in phase order: both are in Application Development and Review.
  await expect(page.locator(ROWS).nth(1).locator(NAME).first()).toHaveText(
    'Tilbury Phase 2 LNG Expansion',
  );
});

test('a project name with a comma goes out as one nameContains value', async ({ page }) => {
  await openSearch(page, '/search?record=projects');
  await expect(page.locator(ROWS)).toHaveCount(20);

  const read = nextNativeRead(page, 'project-records');
  await page.getByRole('textbox', { name: 'Filter by Project' }).fill('Cedar, LNG');
  const sent = await read;

  // DEMI answers 400 for a text filter given twice, which a split on the comma would send.
  expect(sent.params.getAll('nameContains')).toEqual(['Cedar, LNG']);
  expect(sent.status).toBe(200);
  await expect(page.getByRole('textbox', { name: 'Filter by Project' })).toHaveValue('Cedar, LNG');
});

test('Documents attached keeps only the updates that carry a document', async ({ page }) => {
  await openSearch(page, '/search?record=activities');
  await expect(page.locator(ROWS)).toHaveCount(10);
  await page.getByRole('button', { name: /More filters/ }).click();
  const attached = page.getByRole('checkbox', { name: 'Documents attached' });

  const read = nextNativeRead(page, 'updates');
  /* `click`, not `check`: the box is controlled by the URL, which is written a tick after the
     click, so `check`'s own read of the state lands in between. */
  await attached.click();
  const sent = await read;

  expect(sent.status).toBe(200);
  expect(sent.params.get('hasDocumentUrl')).toBe('true');
  await expect(attached).toBeChecked();
  expect(new URL(page.url()).searchParams.get('documentUrl')).toBe('true');
  await expect(page.locator(ROWS)).toHaveCount(9);
});

test('switching Documents attached off drops hasDocumentUrl from the read', async ({ page }) => {
  // Opened with the toggle on, so the read without it is not one the page already holds.
  const first = nextNativeRead(page, 'updates');
  await openSearch(page, '/search?record=activities&documentUrl=true');
  expect((await first).params.get('hasDocumentUrl')).toBe('true');
  await expect(page.locator(ROWS)).toHaveCount(9);
  await page.getByRole('button', { name: /More filters/ }).click();

  const read = nextNativeRead(page, 'updates');
  await page.getByRole('checkbox', { name: 'Documents attached' }).click();
  const sent = await read;

  expect(sent.status).toBe(200);
  expect(sent.params.has('hasDocumentUrl')).toBe(false);
  expect(new URL(page.url()).searchParams.has('documentUrl')).toBe(false);
  await expect(page.locator(ROWS)).toHaveCount(10);
});

test("a document's name opens its project's documents tab with the keyword", async ({ page }) => {
  await openSearch(page, '/search?record=documents&keywords=Amendment');
  const link = page.locator(ROWS).first().locator(NAME).first().getByRole('link');
  await expect(link).toHaveAccessibleName(FIRST_DOCUMENT);

  await link.click();

  await expect(page).toHaveURL(/\/p\/p1\/documents\?keywords=Amendment$/);
});

test('selecting a document offers it for download', async ({ page }) => {
  await openSearch(page, '/search?record=documents');
  const firstRow = page.locator(ROWS).first();
  await expect(firstRow.locator(NAME).first().getByRole('link')).toHaveAccessibleName(
    FIRST_DOCUMENT,
  );

  await firstRow.getByRole('checkbox').check();

  await expect(page.locator('.display-grid__count')).toHaveText(
    '1 selected · 1–18 of 18 documents',
  );
  await expect(page.getByRole('button', { name: 'Review and download (1)' })).toBeVisible();

  await page.getByRole('button', { name: 'Clear selection', exact: true }).click();
  expect(await gridCount(page)).toEqual({ first: 1, last: 18, total: 18 });
});

test('a selected document is listed under its project, and removing it empties the selection', async ({
  page,
}) => {
  await openSearch(page, '/search?record=documents');
  const checkbox = page.locator(ROWS).first().getByRole('checkbox');
  await checkbox.check();
  await page.getByRole('button', { name: 'Review and download (1)' }).click();

  const dialog = page.getByRole('dialog', { name: 'Selected documents' });
  await expect(dialog.getByRole('heading', { level: 3, name: 'Cedar LNG (1)' })).toBeVisible();
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await expect(dialog.getByRole('listitem')).toContainText(FIRST_DOCUMENT);

  await dialog.getByRole('button', { name: `Remove ${FIRST_DOCUMENT}` }).click();

  await expect(dialog.getByText('No documents in this list.', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('listitem')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(checkbox).not.toBeChecked();
  await expect(page.getByRole('button', { name: /^Review and download/ })).toHaveCount(0);
  expect(await gridCount(page)).toEqual({ first: 1, last: 18, total: 18 });
});

test('Remove selected unticks only the picked documents in the results', async ({ page }) => {
  await openSearch(page, '/search?record=documents');
  const first = page.locator(ROWS).nth(0).getByRole('checkbox');
  const second = page.locator(ROWS).nth(1).getByRole('checkbox');
  await first.check();
  await second.check();
  await page.getByRole('button', { name: 'Review and download (2)' }).click();

  const dialog = page.getByRole('dialog', { name: 'Selected documents' });
  await dialog.getByRole('checkbox', { name: `Select ${FIRST_DOCUMENT}` }).check();
  await dialog.getByRole('button', { name: 'Remove selected (1)' }).click();

  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await expect(dialog.getByRole('listitem')).toContainText(SECOND_DOCUMENT);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(first).not.toBeChecked();
  await expect(second).toBeChecked();
  await expect(page.getByRole('button', { name: 'Review and download (1)' })).toBeVisible();
});

test('on a short screen every day of the calendar scrolls into view', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await openSearch(page, '/search?record=documents');
  await page.getByRole('button', { name: /More filters/ }).click();
  const open = page.getByRole('button', { name: 'Choose Posted from' });
  // Mid-screen, the calendar has the room it needs neither below the field nor above it.
  await open.evaluate((button) => {
    window.scrollBy(0, button.getBoundingClientRect().top - window.innerHeight / 2);
  });
  await open.click();
  const calendar = page.getByRole('dialog', { name: 'Choose Posted from' });
  await expect(calendar).toBeInViewport({ ratio: 1 });

  const fromEnd = () =>
    calendar.evaluate((box) => box.scrollHeight - box.clientHeight - box.scrollTop);
  await calendar.hover();
  await page.mouse.wheel(0, 2000);

  await expect.poll(fromEnd).toBe(0);
  await expect(calendar.locator('.rdp-day_button').last()).toBeInViewport({ ratio: 1 });

  // One gesture stays with the box it started in; a second one from the end would scroll the page.
  const pageTop = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 2000);
  // Wheels land in order, so once one back up has moved the days, the one before it has landed.
  await page.mouse.wheel(0, -40);
  await expect.poll(fromEnd).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(pageTop);
  await expect(calendar).toBeVisible();
});

function helpLink(page: Page) {
  return page.getByRole('link', { name: 'Search help' });
}

test('search help opens over the results and Escape gives the page back', async ({ page }) => {
  await openSearch(page);
  await helpLink(page).click();

  const help = page.getByRole('dialog', { name: 'Search help' });
  await expect(help.getByRole('heading', { name: 'Quotes' })).toBeVisible();
  await expect(help.getByRole('heading', { name: 'Hyphens' })).toBeVisible();
  // The long-form page keeps the folder-structure lists this summary does not repeat.
  await expect(help.getByRole('link', { name: 'Advanced search help' })).toHaveAttribute(
    'href',
    '/search-help',
  );

  await page.keyboard.press('Escape');

  await expect(help).toBeHidden();
  await expect(helpLink(page)).toBeFocused();
});

test('the tour recounts when a narrow layout drops a control', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await openSearch(page);
  await helpLink(page).click();
  await page.getByRole('button', { name: 'Take the tour' }).click();

  const card = page.getByRole('dialog');
  for (const _step of [1, 2, 3, 4]) {
    await card.getByRole('button', { name: 'Next' }).click();
  }
  await expect(card.getByText('Step 5 of 7', { exact: true })).toBeVisible();
  await expect(card.getByRole('heading', { name: 'Filters that are not columns' })).toBeVisible();

  // Below 720px the column filter row is not rendered at all, so the walk is one step shorter.
  await page.setViewportSize({ width: 500, height: 900 });

  await expect(page.locator('[data-tour="filterrow"]')).toHaveCount(0);
  await expect(card.getByText('Step 4 of 6', { exact: true })).toBeVisible();
  await expect(card.getByRole('heading', { name: 'Filters that are not columns' })).toBeVisible();

  await card.getByRole('button', { name: 'Next' }).click();

  await expect(card.getByText('Step 5 of 6', { exact: true })).toBeVisible();
  await expect(card.getByRole('heading', { name: 'Choose your columns' })).toBeVisible();
});

test('the tour walks every control from the keyboard', async ({ page }) => {
  await openSearch(page);
  await helpLink(page).click();
  await page.getByRole('button', { name: 'Take the tour' }).click();

  const card = page.getByRole('dialog', { name: 'One search box' });
  await expect(card).toBeVisible();

  // Each step lands focus on the card, and Shift+Tab out of it wraps to the last control in it,
  // which is Next. Seven steps, so Next is pressed six times.
  for (const step of [1, 2, 3, 4, 5, 6]) {
    const open = page.getByRole('dialog');
    // Exact: the card's own count and the announcement beside it both open with this text.
    await expect(open.getByText(`Step ${step} of 7`, { exact: true })).toBeVisible();
    await expect(open).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(open.getByRole('button', { name: 'Next' })).toBeFocused();
    await page.keyboard.press('Enter');
  }

  const last = page.getByRole('dialog');
  await expect(last.getByText('Step 7 of 7', { exact: true })).toBeVisible();
  await expect(last.getByRole('button', { name: 'Done' })).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(helpLink(page)).toBeFocused();
});
