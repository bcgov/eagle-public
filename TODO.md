# Open work on the `react` branch

Read the Angular behaviour from `develop` with `git show origin/develop:<path>`.

## Cutover prerequisites

The app has no fallback to eagle-api, so each line blocks the cutover unless it says otherwise.

- 2026-10-20 eagle-public: Once prod serves this line, set `NOTIFY_UPDATE_READER_LINKS=true` on eagle-demi prod so update emails link to `/updates/:id`; until then they link to the project page.
- 2026-10-20 eagle-public: After cutover, check `eagle-logs-prod` `AzureDiagnostics`, category `FrontDoorAccessLog`: rows with `routingRuleName_s == "eagle-api"`, `referer_s` host `projects.eao.gov.bc.ca` or `www.`, referer path not under `/admin`, must be 0 apart from 302s of old document links.
- 2026-10-20 eagle-public: When eagle-api retires, drop the 85 `CACUser` records and the `projectCAC` flag (18 projects). blocked on Daniel: wait for retirement, or act sooner?

## Accessibility

- 2026-10-20 eagle-public: Design decision: the gold active-tab underline (`src/assets/styles/components/tab-nav.css` `.nav-tabs .nav-link.active`) measures 1.72:1 against white, under the 3:1 non-text floor (WCAG 1.4.11).
- 2026-10-20 eagle-public: Design decision: the guided-tour gold spotlight ring (`--theme-gold-90`, `components/display-grid/guided-tour.tsx:447`) measures 1.73:1 against white, under 3:1.
- 2026-10-20 eagle-public: Design decision: the row checkbox is 16px (13px in the phone passage list), under the 24px target size; the grid tables share it.
- 2026-10-20 eagle-public: Design decision before the grid ships to prod: control borders in `display-grid.css` (`--theme-gray-50`, 1.55:1), the same token on the unselected record pill in `unified-search.css`, and the inactive sort arrow (`--theme-gray-60`, 1.54:1) are under 3:1.

## Jira and design reconciliation

- 2026-10-20 eagle-public: PUBLIC-158 asks for a homepage map; the home page has a slim Map Explorer band linking to `/projects`. Confirm it satisfies the ticket or keep it open.
- 2026-10-20 eagle-public: PUBLIC-146: the ticket asks Geoff whether the home rail rows are exempt from the display grid contract. If they are not, move them onto the grid.
- 2026-10-22 eagle-public: PUBLIC-163 C&E to confirm phone 250-387-0131 (constants.ts); chase via Carly Greene Hill (Comms).
- 2026-11-06 eagle-public: Ask the EAO whether the About page's 2002 Act card and Contact us section should go; their content revision document leaves both out.

## Search and home page


## Cleanup

- 2026-10-20 eagle-public: `config/config.ts:216,220`: `surveyUrl()` and `showSurveyBanner()` have no consumer. Decide if the survey returns; if not, delete both and the `SURVEY_URL` and `SHOW_SURVEY_BANNER` keys.
- 2026-11-02 eagle-public: `e2e/tests/page-layout.spec.ts`: move the `ready(page, 500)` calls to a locator, then delete the number branch of `ready()` in `e2e/support/helpers.ts`.
- 2026-12-30 eagle-public: Timeline parity left: Care and Maintenance cell, 1996 undated span and its key entry, 1996 step names, Substantial start order against Today, lanes heading year; each needs the timeline model. blocked on Daniel: build which?
