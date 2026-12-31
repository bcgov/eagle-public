import AxeBuilder from '@axe-core/playwright';
import { routeTimelineState } from '../fixtures/timeline-states/demi-timeline';
import {
  ACT_1996,
  PLANNED_2018,
  SECOND_ASSESSMENT,
  type TimelineState,
} from '../fixtures/timeline-states/projects';
import { test, expect, type Page } from '../support/fixtures';

/**
 * The Timeline tab in three states no live project is in: a second assessment, planned dates under
 * the 2018 Act, and a tidy 1996 Act project. The clock is held on the day of the design shots.
 */

const TODAY = new Date('2026-10-26T19:00:00.000Z');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

const STATES = {
  'second-assessment': SECOND_ASSESSMENT,
  'planned-2018': PLANNED_2018,
  'act-1996': ACT_1996,
};

async function openState(page: Page, state: TimelineState) {
  await page.clock.setFixedTime(TODAY);
  await routeTimelineState(page, state);
  await page.goto(`/p/${state.eagleId}/timeline?item=${state.item}`);
  await expect(page.getByRole('list', { name: 'Timeline, oldest first' })).toBeVisible({
    timeout: 60_000,
  });
}

/** The rows of the list; on a phone the selected row's details sit outside its button. */
const rows = (page: Page) => page.locator('.timeline-list__button');

const details = (page: Page) => page.getByRole('complementary', { name: 'Selected item' });

for (const [width, viewport] of [
  ['1440px', DESKTOP],
  ['390px', PHONE],
] as const) {
  test.describe(`at ${width}`, () => {
    test.use({ viewport });

    test('second assessment: it begins after the first is terminated, and holds the certificate', async ({
      page,
    }) => {
      await openState(page, SECOND_ASSESSMENT);

      await expect(
        rows(page).filter({ hasText: /^(Assessment terminated|Second assessment begins)/ }),
      ).toHaveText([
        /^Assessment terminated.*19 Mar 2021.*a second assessment followed/,
        /^Second assessment begins.*2 May 2022/,
      ]);
      await expect(
        rows(page).filter({ hasText: 'Environmental Assessment Certificate issued' }),
      ).toHaveText(/25 Jul 2025.*Second assessment · under the 2018 Act · in force 15 months/);
      await expect(details(page).getByRole('heading', { level: 3 })).toHaveText(
        'Second assessment begins',
      );
    });

    test('2018 planned: each milestone ahead of the open work carries a Planned tag', async ({
      page,
    }) => {
      await openState(page, PLANNED_2018);

      await expect(details(page).getByRole('heading', { level: 3 })).toHaveText(
        'Joint Complex Amendment 2',
      );
      await expect(
        details(page)
          .getByRole('region', { name: 'Milestones · 6' })
          .getByRole('listitem')
          .filter({ has: page.getByText('Planned', { exact: true }) }),
      ).toHaveText([
        /Engagement plan.*23 Nov 2026/,
        /Public comment.*18 Jan 2027/,
        /Referral.*29 Mar 2027/,
        /Decision.*10 May 2027/,
      ]);
    });

    test('2018 planned: each work shows its own status, in all six kinds', async ({ page }) => {
      await openState(page, PLANNED_2018);

      // Three works received the same day start folded; the arrow opens them without selecting.
      await rows(page).filter({ hasText: '3 works received the same day' }).press('ArrowRight');

      await expect(rows(page).filter({ has: page.locator('.timeline-chip') })).toHaveText([
        /^Amendment 1.*Completed/,
        /^Extension 1.*Completed/,
        /^Joint Complex Amendment 1.*Completed/,
        /^Amendment 2.*Withdrawn/,
        /^Transfer 1.*Completed/,
        /^Amendment 3.*Completed/,
        /^Material alteration 1.*Closed/,
        /^Extension 2.*Completed/,
        /^Amendment 4.*Suspended/,
        /^Amendment 5.*Terminated/,
        /^Substantial start.*Substantially started/,
        /^Joint Complex Amendment 2.*In progress/,
      ]);
    });

    test('2018 planned: the Other work filter keeps the substantial start', async ({ page }) => {
      await openState(page, PLANNED_2018);

      await page.getByRole('button', { name: 'Other work', exact: true }).click();

      await expect(rows(page).filter({ hasText: /^Amendment 1/ })).toHaveCount(0);
      await expect(rows(page).filter({ hasText: /^Substantial start/ })).toHaveText(
        /Deadline 25 Aug 2027 · decided 15 Jun 2026/,
      );
    });

    test('1996 Act: undated phases, its own certificate, amendment documents and no stage', async ({
      page,
    }) => {
      await openState(page, ACT_1996);

      await expect(rows(page).filter({ hasText: 'no dates recorded' })).toHaveText([
        /^Pre-Application.*Not dated/,
        /^Application Review.*Not dated/,
        /^Referral.*Not dated/,
      ]);
      await expect(
        rows(page).filter({ hasText: /^Project Approval Certificate issued/ }),
      ).toHaveText(/20 Aug 1999/);
      await expect(rows(page).filter({ hasText: 'Document posted' })).toHaveText([
        /^Amendment Package.*7 May 2001/,
        /^Amendment Package.*16 Feb 2004/,
        /^Amendment Information.*1 Mar 2004/,
        /^Amendment Package.*2 Mar 2009/,
      ]);
      await expect(
        page
          .getByRole('region', { name: 'Stage after the certificate' })
          .getByText('Current stage: Not recorded', { exact: true }),
      ).toBeVisible();
    });

    for (const [name, state] of Object.entries(STATES)) {
      test(`${name}: no WCAG 2.2 A/AA axe violations`, async ({ page }, testInfo) => {
        await openState(page, state);
        // For the eye, not compared: a baseline would differ by machine.
        await page.evaluate(() => document.fonts.ready);
        await page
          .locator('.timeline-tab')
          .screenshot({ path: testInfo.outputPath(`${name}-${width}.png`) });

        const results = await new AxeBuilder({ page })
          .include('.timeline-tab')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const found = results.violations.map(
          (violation) =>
            `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
        );
        expect(found).toEqual([]);
      });
    }
  });
}

// A phone draws the strip in place of the lanes, and it names none of them.
test.describe('lanes', () => {
  test.use({ viewport: DESKTOP });

  /** A mark on the lane with this label. */
  const markOn = (page: Page, lane: string, id: string) =>
    page
      .locator('.timeline-lanes__label--lane', { hasText: lane })
      .locator(`+ .timeline-lanes__track [data-id="${id}"]`);

  test('a second assessment gets its own lane, which holds the certificate', async ({ page }) => {
    await openState(page, SECOND_ASSESSMENT);

    await expect(page.locator('.timeline-lanes__label--lane')).toHaveText([
      /^First assessment/,
      /^↳ Second assessment/,
      /^Amendments/,
      /^Other work/,
    ]);
    await expect(markOn(page, 'Second assessment', 'certificate')).not.toHaveCount(0);
    await expect(markOn(page, 'First assessment', 'certificate')).toHaveCount(0);
  });

  test('the substantial start sits on the Other work lane', async ({ page }) => {
    await openState(page, PLANNED_2018);

    await expect(markOn(page, 'Other work', 'substantial-start')).not.toHaveCount(0);
  });
});

test.describe('phone', () => {
  test.use({ viewport: PHONE });

  for (const [name, state] of Object.entries(STATES)) {
    test(`${name}: nothing in the tab runs past the screen edge`, async ({ page }) => {
      await openState(page, state);

      // The page cuts off what is too wide, so its own scroll width would never show it.
      const rightEdge = await page
        .locator('.timeline-tab')
        .evaluate((tab) => tab.getBoundingClientRect().left + tab.scrollWidth);
      expect(rightEdge).toBeLessThanOrEqual(PHONE.width);
    });
  }
});
