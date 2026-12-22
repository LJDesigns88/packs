# Packs

A personal website for tracking Pokémon product orders, sales, stock and profit. It is served as plain files by GitHub Pages. Read `docs/design.md` for how it is put together.

## Commands

- `npm start` opens the site at http://localhost:4173
- `npm test` runs the fast tests (math, parsing, data, page shell)
- `npm run test:browser` runs the site in a real browser on desktop and phone sizes. It needs Playwright with Chromium.
- `npm run preload` after adding or removing a file in `js/`. It updates the list in `index.html`.
- `npm run vendor` after changing a library version. It refreshes `lib/`, the icons and `lib/LICENSES.txt`.

Run both test commands before you commit.

## Rules

- No build step. The browser runs the files in `js/` as they are.
- Only relative links, because the site lives in a folder on GitHub Pages.
- Nothing may load from another site. The security policy in `index.html` only allows GitHub (sync) and Anthropic (optional reading).
- This repository is public. Never put real orders, receipts, names, keys or other private details in code, tests or commits. The samples in the tests are made up.
- Money and stock math goes in `js/core/`, with a test. A cost that is not known is `null`, never 0.
- Every record that is saved needs `updatedAt`, or sync cannot tell which edit is newer. Use `commit()` in `js/store.js`.
- Old data has to keep working. A new field needs a fallback for records that do not have it.

## Look and words

- Black, one blue for actions, green and red for money. No new colors.
- Plain, short words. Say "What you make on each", not "unit margin".
- Text in inputs is 16px or bigger, so phones do not zoom in.
- Every screen has to fit from 320px wide up to a big desktop. `tests/browser/phone.test.mjs` checks this.
