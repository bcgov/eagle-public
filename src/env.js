(function (window) {
  window.__env = window.__env || {};

  // The config document (CONFIG_PATH) merges over these values, locally too; keys it lacks stay as
  // set here. Deploy workflows sed each anchored `window.__env.X =` line and grep that it took.

  // Keep SEARCH_API_PATH and CONFIG_PATH relative: the site's own host serves both, and an absolute
  // value left here would make a deployed site's calls cross-origin.

  // true = merge the CONFIG_PATH document at startup, and show an error page if it cannot be read.
  // false = these values only. Both deploy workflows sed it to true.
  window.__env.configEndpoint = true;

  // Empty = DEFAULT_CONFIG_PATH in src/app/config/config.ts. Read before the merge, so the config
  // document cannot change it: a new value needs a redeploy.
  window.__env.CONFIG_PATH = '';

  // Log level: 0 = All, 1 = Debug, 2 = Info, 3 = Warn, 4 = Error
  window.__env.logLevel = 0;

  // Environment label
  window.__env.ENVIRONMENT = 'dev';

  // Host of the admin site: `adminUrl()` in src/app/config/config.ts resolves a relative ADMIN_PATH
  // against this origin. Unset, the path stays on the public site's own host.
  window.__env.API_LOCATION = 'https://eagle-test.apps.silver.devops.gov.bc.ca';

  // Base path that `/gate` and `/documents/...` are appended to. Empty = DEFAULT_SEARCH_API_PATH in
  // src/app/config/config.ts; the deploy workflows fail unless it is empty here.
  window.__env.SEARCH_API_PATH = '';

  // Only a literal true shows the switch that searches inside document text. The config document
  // can set it with no redeploy.
  window.__env.CONTENT_SEARCH = false;

  // Shared-password curtain. Only a literal true closes it; the config document flips it with no
  // redeploy.
  window.__env.ACCESS_GATE = false;

  // eagle-admin link
  window.__env.ADMIN_PATH = 'https://eagle-test.apps.silver.devops.gov.bc.ca/admin/';

  // eagle-notify base; empty hides the subscribe control. Only the Vite server proxies `/notify-api`
  // (to the test notify API), so both deploy workflows sed this; the config document lacks it.
  window.__env.NOTIFY_API = '/notify-api';

  // Analytics client options. eagle-api stopped serving these three, so what ships here is what
  // the client uses; the deploy workflows sed ANALYTICS_DEBUG off.
  window.__env.ANALYTICS_DEBUG = true;
  window.__env.ANALYTICS_ENHANCED_TRACKING = true;
  window.__env.ANALYTICS_TRAFFIC_TRACKING = true;

  // eagle-analytics ingest base; the client appends /events. Empty turns the client off, and no
  // workflow sets it: a deployed value comes from the config document.
  window.__env.EAGLE_ANALYTICS_URL = '';

  // Eagle project id to a key of EXTENDED_CONTENT, e.g. { '<projectId>': 'pacific-link' }. An
  // unlisted project or unknown key keeps the EAO page. The config document can set it.
  window.__env.EXTENDED_PROJECT_PAGES = {};

  // Build hash — replaced during CI build
  window.__env.GH_HASH = 'local-build';

}(this));
