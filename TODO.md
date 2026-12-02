# Open work on the `react` branch

Read the Angular behaviour from `develop` with `git show origin/develop:<path>`.

## Cutover prerequisites

The app has no fallback to eagle-api, so each line blocks the cutover unless it says otherwise.

- 2026-10-20 eagle-public: Email subscribe is hidden on test and prod: `NOTIFY_API` is in neither config document and eagle-notify has no prod deployment. Decide whether `v3.0.0` ships without it.
- 2026-10-20 eagle-public: Once prod serves this line, set `NOTIFY_UPDATE_READER_LINKS=true` on eagle-demi prod so update emails link to `/updates/:id`; until then they link to the project page.
- 2026-10-20 eagle-public: Not blocking: set `DEMI_PROJECTS_PATH` in the prod config document to match test (empty now; the app defaults to `/demi-projects`).
- 2026-10-20 eagle-public: Not blocking: move `EAGLE_ANALYTICS_URL` from `/api/usage` to `/analytics` on test and prod, so it stops looking like an eagle-api call in the logs.
- 2026-10-20 eagle-public: After cutover, check `eagle-logs-prod` `AzureDiagnostics`, category `FrontDoorAccessLog`: rows with `routingRuleName_s == "eagle-api"`, `referer_s` host `projects.eao.gov.bc.ca` or `www.`, referer path not under `/admin`, must be 0 apart from 302s of old document links.
- 2026-10-20 eagle-public: When eagle-api retires, drop the 85 `CACUser` records, the `cacRemoveMember` route and the `projectCAC` flag (18 projects). blocked on Daniel: wait for retirement, or act sooner?

## Accessibility

- 2026-10-20 eagle-public: `components/filters/custom-multi-select.tsx` (project document tab filters, `search-filter-template.tsx`) is a div combobox without ARIA 1.2 structure. Rebuild it on a real input with `aria-activedescendant`.
- 2026-10-20 eagle-public: `pages/search/unified-search.tsx:737,803`: the scope switch and record-type pills are `aria-pressed` buttons; rebuild them as a radiogroup (`role="radio"`, `aria-checked`).
- 2026-10-20 eagle-public: `modal.tsx:92-95`: drop `role="dialog"` and the eslint-disable; fix `update-gallery.spec` and `open-for-comment.spec`, which depend on it.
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

- 2026-10-20 eagle-public: Check on test that `documents/<id>/download#page=N` keeps the `#page=` fragment through the presigned redirect, so passage links open the PDF at that page.
- 2026-10-20 eagle-public: `pages/search/types/activities.tsx`: a stored link whose last segment has no file extension is named "Attached document" where it used to show the segment.

## Parity harness


## Projects and maps


## Extended project pages


## Cleanup

- 2026-10-20 eagle-public: `config/config.ts:216,220`: `surveyUrl()` and `showSurveyBanner()` have no consumer. Decide if the survey returns; if not, delete both and the `SURVEY_URL` and `SHOW_SURVEY_BANNER` keys.
- 2026-10-21 eagle-public: `/search` scrolls sideways at 768 and 1024 px (page width 1183 and 1191). Causes: `table.display-grid__table` at 768, `.new-tab-hint__icon` and `.visually-hidden` spans at 1024. Header not involved.
- 2026-10-29 eagle-public: `routes.tsx:71,83,112,124,147,153`: legacy redirects rebuild paths from router-decoded `projId` and `commentPeriodId` without `encodeURIComponent`, so an id holding `?` or `#` breaks the redirect.
- 2026-11-02 eagle-public: `e2e/tests/page-layout.spec.ts`: move the `ready(page, 500)` calls to a locator, then delete the number branch of `ready()` in `e2e/support/helpers.ts`.
- 2026-11-02 eagle-public: trim the six comment blocks over 2 lines in e2e/parity/states.ts (lines 1, 13, 21, 51, 95 and one more) to the non-obvious why only.
- 2026-11-02 eagle-public: `src/env.js`: 8 comment blocks run past 2 lines (relative-paths note, `configEndpoint`, `CONFIG_PATH`, `API_LOCATION`, `SEARCH_API_PATH`, `CONTENT_SEARCH`, `EAGLE_ANALYTICS_URL`, `EXTENDED_PROJECT_PAGES`); trim each to the non-obvious why.
- 2026-11-06 eagle-public: `src/app/layout/page-masthead.css`: 5 comment blocks run past 2 lines (lines 1, 7, 32, 51, 92); trim each to the non-obvious why.
