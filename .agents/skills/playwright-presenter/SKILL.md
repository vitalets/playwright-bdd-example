---

name: playwright-presenter
description: Records a video presentation of a web app feature or user flow with the Playwright CLI (or Playwright MCP), in the real browser, with a hand pointer, drag-selection highlights with captions and click ripples that show what happens and prove it works. Use when asked to record, demo, present or verify a feature on video, or to highlight, point at or caption elements in a Playwright recording.
metadata:
  version: "2026-12-01"
---

# Playwright presenter

Records **one video** of the main test case for the given context: a short presentation that shows a feature to a
viewer who has never opened the app, and proves it works. It may visit several pages; for more videos, the user
asks again.

**The app's source code is read-only.** The video shows the app as it is: when a step fails because the app is
wrong, record the failure and report it. Never edit the app's code, data or config to make the scenario pass;
only `scenario.js` and `setup.js` are yours to fix.

The presenter visuals (a hand pointer that moves to each target, a yellow drag-selection with a caption, a ripple
on clicks) are drawn with Playwright's screencast overlays, so they show in the video but not in the page DOM,
snapshots or screenshots of the app's own code.

`<skill-dir>` below is this skill's base directory, e.g. `.agents/skills/playwright-presenter` or
`.claude/skills/playwright-presenter`.

## Inputs

The caller may pass any of these explicitly; infer the rest. Explicit inputs always win.

| Input        | When not given                                                                                                                                                                                                                                            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What to show | The user's request.                                                                                                                                                                                                                                       |
| App URL      | Infer from the project: a running dev server, the Playwright config's `baseURL` or `webServer`, the dev script in `package.json`. When nothing responds there, start the app (see "Make sure the app is running").                                        |
| Auth         | Given as a storage state file (load it with `state-load`), test user credentials, or as _preloaded_ (the browser already starts signed in). Otherwise, if the app needs sign-in, see [auth.md](references/auth.md). When it has no sign-in, just open it. |
| Output dir   | `recordings/<YYYY-MM-DD>/recording-<N>/` in the current working directory, with today's date and `<N>` the lowest number from 1 that no folder there uses yet. A folder, never a file path.                                                               |
| Video size   | 1280×720.                                                                                                                                                                                                                                                 |
| Size limit   | None. Given as MB, passed to the trim script (step 4).                                                                                                                                                                                                    |
| Video format | MP4, which plays nearly everywhere (e.g. Jira previews it, not WebM). Given as `mp4` or `webm`, passed to the trim script (step 4).                                                                                                                       |
| Attempts     | 3: how many times step 3 may record the scenario, the first time included.                                                                                                                                                                                |

When you create `recordings/`, add a `.gitignore` in it that contains `*`, so git ignores the recordings. Create
the output dir before step 1; everything goes in it: the plan as `plan.md` (step 1), the scenario as `scenario.js`
and its data setup, if any, as `setup.js` (step 2) and the video, the **video path**, as `video.webm` (step 3),
which step 4 converts, e.g. to `video.mp4`.

### Make sure the app is running

Before opening the browser, check that the app's URL responds (e.g. `curl -sf -o /dev/null <url>`). If it doesn't,
start it yourself; don't ask the user to:

1. Find how the project starts the app: its README or docs, `package.json` scripts (`dev`, `start`, `preview`), a
   `Makefile`, `docker-compose.yml`, or the equivalent for its language. Use the documented command and port.
2. Install dependencies first if they're missing (e.g. no `node_modules`), with the project's package manager.
3. Start it in the background and wait until the URL responds, up to a minute or two. If it fails, read its output
   and fix how you start it (e.g. the wrong port or command), or report it.
4. When you're done recording, stop the app if you started it.

## Running the CLI

Run it as `playwright-cli` when that's on the PATH, otherwise as `npx playwright cli` when the project's
Playwright bundles it (1.59 or newer: check with `npx --no-install playwright --version`); the commands below use
`playwright-cli`. When neither is available, don't install anything on your own: ask the user to approve
installing it globally with `npm install -g @playwright/cli@latest`, run that only after they approve, and stop
and report when they decline. Run its commands one at a time, never in parallel: they all drive the same browser.
`playwright-cli --help` and `playwright-cli <command> --help` list the rest.

**Wait like Playwright's auto-waiting.** Pages keep loading after `goto` and clicks return: lists, counters, menus
and other data appear seconds later, and until then the page may show an empty state (e.g. "No items found") or a
spinner. So every step waits for what it needs, up to the presenter's timeout (`page.presenter.options.timeout`,
20 seconds by default), before you decide it's missing. Right after loading the helpers, make it the page's default
timeout, so `waitFor`, `waitForEvent` and actions all use it, with no hardcoded values:
`playwright-cli run-code "async page => { page.setDefaultTimeout(page.presenter.options.timeout) }"`. Then wait for
the content your plan expects, e.g.
`playwright-cli run-code "async page => { await page.getByText(/\d+ items?/).filter({ visible: true }).waitFor() }"`,
then take the `snapshot`. Wait with `.filter({ visible: true })`, not `.first()`: the first match may be a hidden
copy (see step 2), and the wait then runs into its timeout. Playwright actions and the presenter helpers wait for
their element the same way.

**With Playwright MCP** instead of the CLI, the same steps apply: load the helpers by calling
`browser_run_code_unsafe` with `{ "filename": "<skill-dir>/scripts/presenter.js" }`, then call them with
`browser_run_code_unsafe` and
`{ "code": "async (page) => { await page.presenter.highlightPageHeading('Todos page'); }" }`, and run the scenario
with `{ "filename": "<scenario path>" }`.

## Presenter helpers

`<skill-dir>/scripts/presenter.js` adds the helpers to the page as `page.presenter`. If the `playwright-presenter`
npm package is installed, `require.resolve('playwright-presenter/presenter.js')` returns the path of the same file.

```bash
playwright-cli run-code --filename <skill-dir>/scripts/presenter.js
```

- Load it after `goto` and before `video-start`. It prints `Installed page.presenter: …`.
- Load it once, on the first page. It survives navigations and follows new tabs: a tab the app opens (a link with
  `target="_blank"`, `window.open`) gets its own pointer, and the helpers act there when given its locators (see
  "A page in a new tab"). Loading it twice is safe: the old pointers are removed.

All methods are async and return a short message. Call them with
`playwright-cli run-code "async page => { … }"` (one line):

| Method                                                     | Example                                                                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `highlightPageHeading(caption, page?)` selects the heading | `await page.presenter.highlightPageHeading('Todos page')`                                              |
| `highlight(locator, caption, options?)`                    | `await page.presenter.highlight(page.getByRole('listitem'), '3 todos, 1 done')`                        |
| … with a wrong value                                       | `await page.presenter.highlight(page.getByText('0 items'), 'Should be 3 items', { style: 'error' })`   |
| … an element without a box of its own                      | `await page.presenter.highlight(page.locator('.filters'), 'Filters', { area: 'box' })`                 |
| `click(locator, caption?)` moves, clicks                   | `await page.presenter.click(page.getByRole('button', { name: 'Add' }))`                                |
| … saying why, before the click                             | `await page.presenter.click(page.getByRole('button', { name: 'Active' }), 'Keep only active todos')`   |
| `hover(locator, caption?)`                                 | `await page.presenter.hover(page.getByRole('link', { name: 'About' }))`                                |
| `fill(locator, text, caption?)`                            | `await page.presenter.fill(page.getByPlaceholder('What needs to be done?'), 'Buy milk', 'Add a todo')` |
| `configure(options)`                                       | `page.presenter.configure({ moveMs: 600, colors: { ripple: '#38bdf8' } })`                             |

- `highlightPageHeading(caption, page?)` drags a selection over the page's main heading and shows the caption, so
  viewers see which page they're on. Pass the page when it's a new tab.
- `highlight` drags one selection over the area of every element the locator matches (scrolling along when they
  don't fit on screen, and stopping a gap above the bottom), then shows the caption, and keeps the page still
  meanwhile. The caption goes above the selection when there's room, otherwise inside it when it's large enough,
  or next to it, so add no captions of your own. Options:
  - `{ style: 'error' }`: the selection and caption are red instead of yellow, for an element that shows a wrong
    value (see "Highlight a wrong value in red").
  - `{ area }`: what to select. By default (`'auto'`), a single matched element that draws no box of its own (no
    background, shadow, or left or right border, e.g. a paragraph or an underlined title) is selected only where its
    text is, not across its full width, and anything else whole. Several matched elements are always selected whole.
    `{ area: 'box' }` selects the whole element; `{ area: 'text' }` only its text, even when it has a border or
    background (e.g. a card).
- `click`, `hover` and `fill` do the action, with the pointer moving there first and a ripple on clicks. With a
  caption, they rest the pointer on the element and show the caption next to it, without a selection, then act.
- `highlight` takes any number of matches; `click`, `hover` and `fill` need exactly 1 visible match. Hidden
  matches (e.g. a mobile copy of a menu) are ignored. All of them throw if nothing visible matches within the
  timeout. The errors say what's wrong:
  - `no visible element matches … (2 hidden matches)`: the element exists but isn't shown. Open the menu, tab or
    section that shows it first, with a helper so the viewer sees it. Without a hidden count, nothing matched: fix
    the locator.
  - `the locator must match exactly 1 visible element, it matches 2`: narrow it (see step 2), rather than with
    `.first()`, which may point at a different element than you meant.

## 1. Plan

Pick the **test case**: the one main thing the context asks to show, and the result that proves it works.

When the app's source is available, read it before you open the browser:

- **Where users see it.** One page is rarely enough evidence: a change in shared code (a common component, hook,
  constant or layout) shows on every page built from it. Search for where the components, functions or constants
  are used and follow the usages up to the pages that render them, to know their URLs and what they show.
- **What they see.** The exact texts, labels and states to expect.

Then plan the video as a **short tour**: the fewest steps that prove the change works. Pick them by what each one
adds:

- **Spread.** When the change shows on several pages, show it on more than one, preferring the pages that differ
  most from each other.
- **Behaviour.** When the change affects something users can change (e.g. paging, filtering, opening a dialog),
  do it and check the result again.

Stop when the next step would only repeat what the video already shows. The video is as long as its steps take,
e.g. 10 seconds for a changed label, up to a limit of 3 pages and about 1 minute, unless the user asks for a longer
flow.

On each page, **highlight what proves it**: the value that shows the result (e.g. a counter, a label, a total) and
the elements it applies to (e.g. the list items, the changed button). Move between pages **through the app's own
menus and links**, as a user would, so viewers see how they got there. Open a URL directly only for the first page.

For example, for the Active filter hiding done todos: open `/`, highlight the counter ("3 todos, 1 done"), then the
done todo ("Done already"); click "Active" and highlight the counter and the todos again; click "Completed" and
highlight the done todo there.

Write the plan down in your reasoning:

- A **coverage list**: every page where the change shows, marked _shown_ or _follow-up_. The follow-ups go into
  the report (step 5), so the user can ask for them in another video.
- For the shown pages: their order and URLs, how to get from one to the next (menu and link names), and per page
  what to highlight, the texts and values to expect, and the captions. No locators yet: you find them on the live
  pages while exploring.

At the end of planning, before exploring, write the plan to `plan.md` in the output dir. It's for a stakeholder
reviewing what the video will check, so keep it short and in plain words: the test case as the title, then a
`## Setup` section with a bullet list of what the test starts from (the browser size, the user it signs in as, the
data it adds or relies on), then a `## Steps` section with one numbered list for the whole video. The first step
opens the first page; each later page is reached by a step that navigates there (menu and link names). Each step
says what's done or highlighted, the texts and values to expect, and the caption. Leave out the coverage list: its
follow-ups go into the report. No locators or code, and never credentials or tokens (see
[auth.md](references/auth.md)). For example:

```markdown
# The Active filter hides done todos

## Setup

- Browser window at 1280×720.
- 3 todos added: "Buy milk", "Walk the dog" (done) and "Pay rent".

## Steps

1. Open `/` and show the page heading. Caption: "Todos page".
2. Highlight the counter, "3 items". Caption: "3 todos, 1 done".
3. Highlight "Walk the dog", checked. Caption: "Done already".
4. Click "Active". Caption: "Keep only active todos".
5. Highlight the counter, "2 active items". Caption: "Done todo hidden".
6. Highlight the todos, 2 of them. Caption: "2 left to do".
```

Keep the file in sync with the video: when exploring or recording changes the plan (a step dropped or
changed, a value that differs), update it to match what the video shows. Leave the steps unmarked until recording
is done (step 3 marks them).

## 2. Explore

Go through the plan once on the live app, without recording, to find working locators and check the flow, and
write it down as the scenario, a script that step 3 runs without searching.

1. Run `playwright-cli open`, then `playwright-cli resize 1280 720` (the video size), so the page lays out as it
   will in the video. With a storage state file, run `playwright-cli state-load <file>` before the first `goto`.
2. Run `playwright-cli goto <URL of the first page>`, wait for its data and run `playwright-cli snapshot`. If it
   lands on a sign-in page, fix the auth first. When the plan needs data the app doesn't start with (e.g. 20
   todos to make the list scroll), add it now with one `run-code` call, the **setup**, and save its code as
   `setup.js` in the output dir. Then load the helpers (see "Presenter helpers").
3. Follow the plan step by step. Look around with `snapshot` and plain Playwright in
   `playwright-cli run-code "async page => { … }"`, then write each step of the video with the helpers and run it
   right away, with its check, e.g.
   `playwright-cli run-code "async page => { await page.presenter.click(page.getByRole('button', { name: 'Active' })) }"`.
   Do every step, including the ones that change data: step 3 runs them again in a new browser session. Debug freely:
   nothing is recorded.
4. **Check every locator against the live page**: compare `await loc.count()` with
   `await loc.filter({ visible: true }).count()`. Pages often render hidden copies of an element (e.g. a mobile
   and a desktop layout), and a locator that also matches them makes the helpers wait for an invisible element.
   A locator for an action (click, hover, fill) must match exactly the one visible element to act on; a locator
   for a highlight must match exactly the visible elements that prove the point (e.g. the one counter, or all 3
   todos). Narrow a locator that matches more, e.g. with `.filter({ visible: true })`, a container, an exact name
   or `filter({ hasText })` on a row or list item. Prefer role, label and text locators over `aria-ref` refs, which
   change after a reload.
5. Write a **check** for each step that changes the page (opening it, a click, typing): plain Playwright that
   waits for what the step should show (a text, a value, a count of elements) and throws when it's wrong.
   Playwright Test's `expect` isn't available in `run-code`, so wait with `waitFor()` (it uses the default timeout
   set after loading the helpers) and compare values yourself, e.g.
   `const n = await todos.count(); if (n !== 3) throw new Error('expected 3 todos, got ' + n)`. A check only reads
   the page: no clicks, scrolling or navigation. Run each check right after its step and make sure it passes.
6. Write the **scenario** to `scenario.js` in the output dir: one function expression for `run-code`, with every
   step as a `step(title, action, check)` call, in order. `action` is the helper call you ran in point 3, with your
   checked locators, and `check` the check from point 5, for the steps that change the page. The titles say what
   each step does in plain words, like the steps of the plan. `step` numbers the steps, adds the step's number and
   title to an error, and the scenario returns the steps that ran with what their helpers returned (e.g.
   `No heading found.` from `highlightPageHeading`). Start the file with a two-line comment that names, in order, the
   `playwright-cli` commands expected to run before this file: `open`, `resize`, `state-load` when signing in,
   `goto`, `run-code (setup.js)` when there is a setup, and `run-code (presenter helpers)`. Only the command names,
   no values (sizes, URLs, file paths): they come from the inputs and the plan. Leave out the video commands (the
   file may run without recording) and how to run the file itself:

   ```js
   // Before the scenario, run the following playwright-cli commands:
   // open, resize, state-load, goto, run-code (presenter helpers).
   async (page) => {
     page.setDefaultTimeout(page.presenter.options.timeout);
     const ran = [];
     const step = async (title, action, check) => {
       const name = `Step ${ran.length + 1} (${title})`;
       let result;
       try { result = await action(); } catch (e) { e.message = `${name}, action: ${e.message}`; throw e; }
       try { await check?.(); } catch (e) { e.message = `${name}, check: ${e.message}`; throw e; }
       ran.push(`${ran.length + 1}. ${title}: ${result}`);
     };
     const counter = page.getByRole('status').filter({ visible: true });
     const todos = page.getByRole('listitem').filter({ visible: true });

     await step(
       'Show the Todos page',
       () => page.presenter.highlightPageHeading('Todos page'),
       async () => {
         await counter.getByText('3 items').waitFor();
         const n = await todos.count();
         if (n !== 3) throw new Error('expected 3 todos, got ' + n);
       },
     );
     await step('Highlight the counter', () => page.presenter.highlight(counter, '3 todos, 1 done'));
     const done = todos.filter({ hasText: 'Walk the dog' });
     await step('Highlight the done todo', () => page.presenter.highlight(done, 'Done already'));
     await step(
       'Keep only active todos',
       () => page.presenter.click(page.getByRole('button', { name: 'Active' }), 'Keep only active todos'),
       () => counter.getByText('2 active items').waitFor(),
     );
     return ran;
   }
   ```

   Code outside the steps runs before the first one, so keep it to the default timeout line
   and locators, which do nothing until used. Don't end the file with `;`: `run-code` rejects that.

### A page in a new tab

When a step opens a new tab, wait for the tab in that step's action, starting before the click, and keep it in a
variable for the steps that follow:

```js
let about;
await step(
  'Open the About page',
  async () => {
    const opened = page.waitForEvent('popup');
    const result = await page.presenter.click(aboutLink, 'Open the About page');
    about = await opened;
    about.setDefaultTimeout(page.presenter.options.timeout);
    return result;
  },
  () => about.getByRole('heading', { name: 'About Todos' }).filter({ visible: true }).waitFor(),
);
await step('Show the About page', () => page.presenter.highlightPageHeading('About page', about));
await step('Highlight the version', () => page.presenter.highlight(about.getByText('1.4.0'), 'Current version'));
```

- Keep everything in one scenario file. Call the helpers through `page.presenter`, with locators from the new tab
  (`about.getBy…`), and pass the tab to `highlightPageHeading`.
- While exploring, `tab-list` and `tab-select <n>` switch the tab that `run-code` and `snapshot` see: after
  `tab-select 1`, `page` in `run-code` is the new tab, and `page.presenter` works there too.
- Once the video moves to a new tab, it stays there: don't close the tab or go back to an earlier one. Each tab
  records its own video, and step 4 joins them in the order the tabs opened. If the plan needs to go back, open
  that page again in the new tab with `goto`.

When the feature is broken (the expected element is missing or shows a wrong value after waiting, so a check
fails), end the scenario at that step. For a wrong value, the last step highlights it in red (see "Highlight a
wrong value in red"). For a missing element, leave out the failing check: the video ends on the page without it,
and the report says what's missing.

## 3. Record video

Write the scenario in step 2 by the rules for the video below, then record it here.

Use the helpers for everything in the video. Don't use the CLI's `click`, `fill` and `hover` commands while
recording: viewers wouldn't see the pointer.

Call `highlightPageHeading('<caption>')` right after the first page opens and after each navigation. The caption
names the page for a viewer who doesn't know the app: the heading plus "page" when it says that already (e.g.
"Todos page"), or a short description when the heading alone doesn't (e.g. "Todo details page" for a heading that
is just an ID). Choose whichever gives viewers more context.

The helpers scroll smoothly to off-screen elements themselves, and only then, just far enough to show them: an
element already on screen stays put, with its caption on whichever side has room. **Scroll only when the next
element is off screen**, since scrolling is hard for viewers to follow: leave scrolling to the helpers rather than
scrolling yourself (e.g. with `mouse.wheel`, `scrollIntoView`, `window.scrollTo` or pressing End), and plan the
scenario so that elements on the same screen are shown before moving down. When several elements prove the same
point, prefer one that is already on screen.

- **Captions are short and say what the highlight proves**, in plain words for stakeholders, with the key value:
  e.g. "2 left to do" rather than "Todos: the counter shows 2 active items". No locators,
  code or technical terms.
- **Don't repeat the text inside the selection**: viewers can already read it. Say why this region matters at
  this step. A counter showing "2 active items" after a todo was checked off gets "One less after checking it off",
  not "2 active items"; a newly added todo "Buy milk" gets "New, not done yet", not "Buy milk". When the selection
  covers several items, give their count and state ("5 todos, 2 done"), not a list of their names.
- **Caption the actions that move the scenario forward** with what the step does or why ("Mark the todo as done",
  "Keep only active todos"). Don't caption routine actions, like focusing a field before typing, or an action
  whose result you highlight right after with a caption that already explains it.
- **Highlight what the caption names, as viewers see it.** A check and a highlight may use different locators:
  the check proves the point with whatever is easiest to find and read (e.g. the title of each item in a list),
  while the highlight shows the things the caption talks about as a whole (for "2 left to do", the todos, not
  their titles). In the snapshot, find the element that holds each item (often a `listitem`, `row` or `article`,
  otherwise the parent that repeats once per item) and narrow it to the proven ones, e.g.
  `page.getByRole('listitem').filter({ has: <the check's locator> })`. Check while exploring that it matches as
  many elements as the check counted.
- **Nothing moves while something is highlighted**, so viewers can focus on it: highlight one thing at a time
  (e.g. first the counter, then the todos), and the smallest elements that prove the point (e.g. the counter,
  not the whole footer).
- **A caption never comes before its evidence.** Highlight only what a check has already confirmed (e.g. the
  counter after the check waited for `3 items`), so the video never shows a claim before the page
  supports it, e.g. while a list is still loading.
- **Highlight a wrong value in red.** When a check fails because the element is there but shows a value that
  doesn't meet the expectation (e.g. `2 items` instead of `3 items`), highlight it with
  `{ style: 'error' }` and a caption saying what's wrong, e.g. "2 todos, expected 3". A missing element has
  nothing to point at, so it gets no highlight.
- Leave out chapters (`video-chapter`, `page.screencast.showChapter`), `video-show-actions`,
  `video-start --cursor` and `locator.highlight()`: they cover the page, show technical action names, or draw a
  second pointer.
- Captions use the page's body font, then a system sans-serif. If they come out serif on a bare Linux machine,
  install `fonts-liberation`.

Each recording is an **attempt**; make at most as many as the attempts input says. Each one:

1. Starts in a new browser session, even when a reload would reset the app: run `playwright-cli close`, then the
   commands the scenario's header comment names, with the values from step 2 (the video size, the first page's URL),
   before starting the video, so the video starts from a
   fresh page. When the new session still shows what exploring or an earlier attempt changed (e.g. an added todo, an
   empty list), ask the user how to restore the starting state. Never delete or reset the app's data yourself: it can
   harm the user's setup.
2. Runs `playwright-cli video-start <video path> --size 1280x720`, with the same size as the viewport (another
   size when the user asks for one: then `resize` to it too). Without `--size`, the video is shrunk to fit
   800×800 and small text gets blurry. Always record, even when exploring found the feature broken or the page
   didn't load: then the video shows that state.
3. Runs the whole scenario in one call, `playwright-cli run-code --filename <scenario path>`, so the video has no
   pauses between steps. It returns the steps that ran, or an error naming the step that failed and whether its
   action or its check did.
4. Runs `playwright-cli video-stop`, then checks that the video file exists. Each tab the scenario opened has its
   own video next to it: the first tab records to `video.webm`, and the tabs it opens to `video-1.webm`,
   `video-2.webm`, … in the order they opened. Leave them there for step 4, and delete them with the video when an
   attempt is dropped.

When the scenario passes, that video is the one: run `playwright-cli close`. When it fails, telling a real bug
from a broken script is your job. Before closing the browser, look at the page as the failure left it: `snapshot`,
and try locators and values with `run-code`. The video is already saved and this attempt's video is dropped, so
you may click and scroll.

- **The script is wrong** (a locator, timing, an expected value, a step that doesn't fit the page): fix
  `scenario.js`, delete the video and start the next attempt.
- **The app is wrong** (the page really shows a wrong value or lacks an element): end the scenario at that step
  as step 2 says, delete the video and make the next attempt the last one, so the video shows the failure.

When no attempts are left, keep the last video and report the failure.

When recording is done, mark every step in `plan.md` by the final video: put ✅ in front of each step that
passed and ❌ in front of the step that failed, followed on the failed step by what the page showed, e.g.
"**Failed:** shows 2 items". Steps that didn't run after a failure stay as written, without a mark.
For example:

```markdown
1. ✅ Open `/` and show the page heading. Caption: "Todos page".
2. ❌ Highlight the counter, "3 items". Caption: "3 todos, 1 done".
   **Failed:** shows 2 items. Highlighted in red, caption: "2 todos, expected 3".
3. Highlight "Walk the dog", checked. Caption: "Done already".
```

## 4. Trim the video and convert it

Unless the caller trims it, and only when `ffmpeg` is on the PATH, run
`node <skill-dir>/scripts/post-process.mjs <video path>`, adding `--max-mb <size limit>` when there is one and
`--format webm` when the video format is WebM. It shortens the still stretches (e.g. while the first page loads),
fits the size limit and converts the video to the video format (see the script's header). Pass only the first
video: the script joins the videos of the other tabs, `video-<N>.webm`, into it, each from where its tab opened, and
deletes them. The WebM recording is
replaced by e.g. `<video name>.mp4`, the path the script prints first: that's the video path from now
on. Run it once per video: a second run would cut the shortened stills again. Use the `ffmpeg` on the PATH, not the
build in Playwright's browser cache (`ms-playwright/ffmpeg-*`): it's stripped down for recording and lacks the
filters and encoders this needs. Without FFmpeg, skip this step and say the video is untrimmed and still WebM, and
that installing ffmpeg would fix it.

## 5. Report

Report to the caller:

- **Test case:** a short name of what the video proves, e.g. "The Active filter hides done todos".
- **Steps:** what you did and checked, a few short items, e.g. "Open `/`", "Assert there are **2** todos
  in the list". Leave out signing in.
- **Checks:** whether all passed; for a failed one, what it expected and what the page showed (from a `snapshot`
  or `run-code` after it failed), and whether the feature or the check itself looks wrong (e.g. a locator found
  nothing although the page shows the element, the page didn't load, or the data needed is missing). Say so when
  you can't tell.
- **Attempts:** how many recordings it took, and what you fixed in the scenario between them.
- **Video:** its path after step 4 (e.g. the `.mp4`), as a link.
- **Plan:** the path of `plan.md`, as a link.
- **Scenario:** the path of `scenario.js`, as a link.
- **Follow-up:** the coverage list's follow-ups, each as a short request the user can send for another video, e.g.
  "show the Completed filter". Leave it out when there are none.
