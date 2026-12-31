import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '../support/fixtures';
import { escapeRe, projectsInView, ready, waitForNativePage } from '../support/helpers';

/* Controls the route specs miss: sort columns, page size, map filters, header tab order.
   The region map test reads `.app-card__region`, which only this build has: run it locally. */

const ROWS = '.display-grid__row';

test('every projects column header sorts through the URL and the API', async ({ page }) => {
  await page.goto('/search?record=projects');
  await ready(page);

  const headers = page.locator('.display-grid thead button.display-grid__sort');
  const count = await headers.count();
  expect(count, 'no sortable column headers').toBeGreaterThan(0);

  for (let i = 0; i < count; i++) {
    const label = (await headers.nth(i).innerText()).trim();
    const search = waitForNativePage(page, 'project-records');
    await headers.nth(i).click();
    const listed = await search;
    expect(listed.status, `projects read after sorting on "${label}"`).toBe(200);
    // `+name` survives a round trip through URLSearchParams as `" name"`.
    const sortBy = new URL(page.url()).searchParams.get('sortBy');
    expect(sortBy, `sortBy after sorting on "${label}"`).toMatch(/^[+ -]\S/);
    await expect(page.locator(ROWS)).toHaveCount(Math.min(25, listed.total));
  }
});

test('the page size picker drives pageSize in the URL and the rendered rows', async ({ page }) => {
  await page.goto('/search?record=projects');
  await ready(page);

  // 25 is the grid's default, so picking it would write nothing to the URL.
  const picker = page.getByRole('group', { name: 'Rows per page' });
  await expect(picker).toBeVisible();

  const search = waitForNativePage(page, 'project-records', 'pageSize=50');
  await picker.getByText('50', { exact: true }).click();
  const listed = await search;

  await expect(page).toHaveURL((url) => url.searchParams.get('pageSize') === '50');
  await expect(page.locator(ROWS)).toHaveCount(Math.min(50, listed.total));
});

test('@data the map region filter keeps only that region and syncs the URL', async ({ page }) => {
  // No fly animation, so the count is read off a map that has stopped moving.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/projects');
  const count = page.locator('[data-testid="results-count"]');
  await expect(count).toHaveText(/^[1-9]\d* projects? in view$/, { timeout: 60_000 });
  const unfiltered = projectsInView(await count.innerText());

  await page.getByRole('button', { name: /Filters/ }).click();
  await page.locator('#region').click();
  const option = page.getByRole('option').first();
  const regionName = (await option.innerText()).trim();
  await option.click();

  await expect(page).toHaveURL((url) =>
    /^[0-9a-f]{24}$/i.test(url.searchParams.get('regions') ?? ''),
  );
  const regionCells = page.locator('[data-testid="project-card"] .app-card__region');
  const exactly = new RegExp(`^${escapeRe(regionName)}$`);
  await expect(regionCells.filter({ hasText: exactly })).not.toHaveCount(0);
  await expect(regionCells.filter({ hasNotText: exactly })).toHaveCount(0);
  await expect.poll(async () => projectsInView(await count.innerText())).toBeLessThan(unfiltered);
});

test('@data the region filter works by keyboard alone, with no axe violations', async ({
  page,
}) => {
  await page.goto('/projects');
  await expect(page.locator('[data-testid="results-count"]')).toHaveText(/^[1-9]/, {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: /Filters/ }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', { name: 'Project Type' })).toBeFocused();
  // Chrome also puts a scrolling box in the Tab order, so the open list must not become a stop.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  const region = page.getByRole('combobox', { name: 'Region' });
  await expect(region).toBeFocused();

  await page.keyboard.type('pea');
  const options = page.getByRole('listbox').getByRole('option');
  await expect(options).toHaveText(['Peace']);
  const peace = options.filter({ hasText: 'Peace' });
  await page.keyboard.press('ArrowDown');
  await expect(region).toHaveAttribute('aria-activedescendant', (await peace.getAttribute('id'))!);
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL((url) =>
    /^[0-9a-f]{24}$/i.test(url.searchParams.get('regions') ?? ''),
  );
  await expect(region).toBeFocused();
  await expect(peace).toHaveAttribute('aria-selected', 'true');
  const results = await new AxeBuilder({ page })
    .include('#applist-filters')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

for (const [name, viewport] of [
  ['390px', { width: 390, height: 844 }],
  ['1440px', { width: 1440, height: 900 }],
] as const) {
  test(`@data the phase filter shows whole option names and 24px buttons at ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/projects');
    await page.getByRole('button', { name: /Filters/ }).click();
    await page.getByRole('combobox', { name: 'Project Phase' }).click();
    const list = page.getByRole('listbox', { name: 'Project Phase options' });
    // Longer than the control at both widths, so its chip is cut short.
    const longest = list.getByRole('option', { name: /^Post Decision - Transfer of/ }).first();
    await expect(longest).toBeVisible();
    const cut = await list
      .locator('.custom-multi-select__option-label')
      .evaluateAll((labels) =>
        labels.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent),
      );
    expect(cut).toEqual([]);

    await longest.click();
    for (const button of [
      page.getByRole('button', { name: /^Remove Post Decision - Transfer of/ }),
      page.getByRole('button', { name: 'Clear all Project Phase selections' }),
    ]) {
      const box = await button.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(24);
      expect(box?.height).toBeGreaterThanOrEqual(24);
    }
  });
}

/** The text content of whatever holds focus, whitespace collapsed; image alt text is not in it. */
async function focusedName(page: Page): Promise<string> {
  return page.evaluate(() =>
    (document.activeElement?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  );
}

test('the header tabs through its links in visual order', async ({ page }) => {
  await page.goto('/');
  await ready(page);

  // Start on the masthead's home link, so the skip link that sits ahead of the header does not
  // have to be counted. The Menu toggler is display:none at this viewport, so it is not a stop.
  const home = page.getByRole('banner').getByRole('link', {
    name: 'EAO Environmental Assessment Office Project Information Centre',
    exact: true,
  });
  await home.focus();

  const seen = [await focusedName(page)];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Tab');
    seen.push(await focusedName(page));
  }

  // `seen` is textContent, so the home link reads as its title without the lockup's alt.
  expect(seen).toEqual(['Project Information Centre', 'Map Explorer', 'Search', 'About']);
});
