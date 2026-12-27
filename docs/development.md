# Development

```bash
npm install
npm run dev
```

`npm test` runs the tests. `npm run build` writes a static site to `dist/`, which works from any path, including GitHub Pages.

`npm run check` runs what CI runs, except the page test: `npm run smoke` opens the built site in Chrome and reads two made-up screenshots. Add `-- --safari` for Safari's engine.

Merging to `main` runs the checks, publishes to GitHub Pages and tests the live site. Then it tags every new version, and makes a GitHub release when people would notice a change (`npm run release`, with `-- --dry-run` to only see what it would do). Versions are listed in [CHANGELOG.md](../CHANGELOG.md).

`npm run banner` draws the picture at the top of the README again, from the built app. Run it when the design changes.

## Which file does what

| File | Role |
| --- | --- |
| `src/grid.ts` | Finds the cells of a ruled table |
| `src/reader.ts` | Runs OCR on a screenshot |
| `src/language.ts` | Tells whether a rota's names are Hebrew or English |
| `src/parse.ts` | Turns OCR text into shifts |
| `src/gather.ts` | Joins several screenshots, and tells dropped files apart |
| `src/corrections.ts` | Keeps corrections when other names are picked |
| `src/rota.ts` | Matches the people in the group to the names in a rota |
| `src/calendar.ts` | Reads busy hours from calendar files |
| `src/calview.ts` | Reads busy hours from calendar screenshots |
| `src/export.ts` | Writes free times and schedules as a calendar file |
| `src/zip.ts` | Opens the .zip Google Calendar exports |
| `src/overlap.ts` | Finds and ranks shared free time |
| `src/weeks.ts` | Splits, merges and pages through weeks |
| `src/sw.js` | Keeps the app and the screenshot reader for offline use |
| `src/offline.ts` | Checks what's already on the device |
| `src/groups.ts` | Several groups that share people |
| `src/store.ts` | Saves to `localStorage` |
| `src/tabs.ts` | Takes in what another open tab changed |
| `src/pickers.ts` | The time, date and preference fields |
| `src/pull.ts` | Pulling the page down to refresh it |
| `src/motion.ts` | Moves what changes on screen |
| `src/news.ts` | What's new in each version, in English and Hebrew |
| `src/text.ts` | Every text on screen, in English and Hebrew |
| `src/main.ts` | The interface |
