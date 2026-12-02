# Auth

Read this when the app needs sign-in. The goal is a browser that's already signed in when recording starts, so the
video shows the app, not the sign-in. Sign in after `open` and before `video-start`, with plain Playwright, not
the presenter helpers.

## Ways to sign in

Use what the caller gives; otherwise find what the project uses (below). Common forms:

- **Storage state file** (cookies and local storage of a signed-in browser): the primary way with `playwright-cli`.
  Run `playwright-cli state-load <file>` before the first `goto`.
- **Test user credentials** (user name and password, often in env vars): `goto` the app, `snapshot`, fill the
  sign-in form and submit it, then wait until the app shows. Let the shell expand the variables, and discard the
  output, because `fill` echoes the typed value:
  `playwright-cli fill <ref> "$TEST_PASSWORD" > /dev/null`. `run-code` can't read env vars: it has no `process`.
- **Preloaded**: the browser already starts signed in (e.g. a persistent profile, or a session attached to the
  user's browser). Just open the app.
- **Token, cookie or header**: set it before the first `goto`, e.g. with `playwright-cli cookie-set` or
  `localstorage-set`, or with `page.context().addCookies()` / `setExtraHTTPHeaders()` in `run-code`.
- **Auth bypass** in dev or test mode (an env flag, a mock user): start the app with it.

After signing in any other way, save the state with `playwright-cli state-save <file>` (outside the output dir, which
gets shared, and the repository) and `state-load` it after resetting the page or opening a new browser, so you sign in
only once.

## Finding how the project signs in

When the caller gave no auth, its end-to-end tests usually solve this, so reuse their way rather than inventing
one. Look, in this order, at:

- the Playwright config: `storageState`, `globalSetup`, setup projects (`dependencies`, `*.setup.ts`);
- auth fixtures and helpers in the test folders (search for `storageState`, `signIn`, `login`, `auth`);
- the env var names they read (credentials, test users, tokens, auth bypass flags) and where they're set: `.env*`
  files, the dev script, the README.

An existing storage state file that's still fresh can be loaded as is. Otherwise run the project's setup project
or sign-in helper, or repeat its requests or form steps with `playwright-cli`.

## Verify

After signing in and `goto`, the page is the app, not a sign-in page. Check this before recording.

## Secrets

Credentials and tokens stay secret: pass them through env vars, never print them, write them into the scenario
file, or show them in the video. When the project gives no way to sign in without a person (e.g. single sign-on
with a second factor), ask the user to sign in in the opened browser and then save the state, or to provide a
storage state file or test credentials.
