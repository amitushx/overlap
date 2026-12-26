# Overlap

Two to six people, their work schedules, one question: when are we all free?

Name everyone, add a screenshot or calendar file for each, and Overlap shows the best times that week to meet. It is a static web app made for phones, with no backend and no account.

**Try it: https://amitushx.github.io/overlap/**

## What it reads

- **Personal shift lists**, such as a shift app's "my shifts" page: a date followed by the hours worked.
- **Calendar screenshots**: a week, a few days or one day drawn against the hours, or a list of events. Coloured blocks become busy hours. Month views don't show hours, so they can't be read.
- **Calendar files**: an .ics file, or the .zip that Google Calendar exports. This week and the next three are read, or more if someone's schedule goes further. Repeating events and time zones are handled, and events marked as free are left out.
- **Team rotas**: a ruled table with a date per column and names in the cells. You tap your name once and it collects your shifts. If others in your group are in it too, you can add them all from the same screenshot. Hebrew and English names work, and so do right-to-left tables.

Dates are read day first (28/12). You can check and correct every shift before saving, or type the week in by hand.

Photos taken at an angle and tables without grid lines are not supported.

## How it ranks times

- It looks between 09:00 and midnight.
- An hour between 18:00 and 23:00 counts four times as much as an afternoon hour.
- Travel time (30 minutes by default) is kept clear on both sides of each shift.
- After a shift that ends between midnight and 06:00, the next 8 hours are left for sleep.
- Every week in a screenshot is kept, and arrows move between them. A new screenshot adds to what's there without repeating the same hours, or replaces the days it covers if you choose.
- Hours outside a calendar screenshot are unknown, so they're striped and not suggested until another screenshot shows them or you say they're free.
- A day of a calendar screenshot is left to check when it has grey, outlined or all-day events.
- A week with nothing in a calendar file is left out, since it may not be filled in yet. An all-day event marked as busy fills the day.
- Only days covered by every schedule are compared.
- In a group of three or more, it also lists times that suit everyone but one. The week view's colour gets stronger as more people are free; tap a day to see who.
- A day whose hours couldn't be read is striped and never suggested until you add the hours or mark it free.

## Adding to a calendar

"Add to calendar" makes one .ics file from what you pick for the week on screen: the best time to begin with, other shared times, and anyone's schedule. The first person in the list is taken to be you, so only their shifts show as busy. Everything else is marked as free. Hours that couldn't be read are pointed out and aren't in the file. Your shifts are called "Work" and other people's "Rob: work", and you can type another name for each. It's kept for next time, and names the file when that schedule is the only thing picked. Apple and Outlook calendars open the file; Google Calendar imports it on a computer.

## Privacy

Screenshots are read in the browser with [Tesseract.js](https://github.com/naptha/tesseract.js), using an engine and language files served with the app. Calendar files are read in the browser too, and only the hours are kept, not event names. Screenshots and shifts are stored in that browser's `localStorage` and are not sent anywhere. If storage fills up, the oldest screenshots are dropped and the shifts are kept. A calendar file you export holds names and hours, and is made on the device. You can delete one person's schedule, or everything, from the app.

A team rota contains other people's names. Keep real screenshots out of this repository; the `private/` folder is ignored by git for local testing.

## Without a connection

After one visit Overlap opens offline. The app itself is kept at once; the screenshot reader (about 5 MB) is kept the first time it's used, Hebrew and English separately. A new version downloads in the background and shows the next time the app is opened.

## Development

```bash
npm install
npm run dev
```

`npm test` runs the tests. `npm run build` writes a static site to `dist/`, which works from any path, including GitHub Pages.

`npm run check` runs what CI runs, except the page test: `npm run smoke` opens the built site in Chrome and reads two made-up screenshots. Add `-- --safari` for Safari's engine.

Merging to `main` runs the checks, publishes to GitHub Pages and tests the live site. Versions are listed in [CHANGELOG.md](CHANGELOG.md).

| File | Role |
| --- | --- |
| `src/grid.ts` | Finds the cells of a ruled table |
| `src/reader.ts` | Runs OCR on a screenshot |
| `src/language.ts` | Tells whether a rota's names are Hebrew or English |
| `src/parse.ts` | Turns OCR text into shifts |
| `src/rota.ts` | Matches the people in the group to the names in a rota |
| `src/calendar.ts` | Reads busy hours from calendar files |
| `src/calview.ts` | Reads busy hours from calendar screenshots |
| `src/export.ts` | Writes free times and schedules as a calendar file |
| `src/zip.ts` | Opens the .zip Google Calendar exports |
| `src/overlap.ts` | Finds and ranks shared free time |
| `src/weeks.ts` | Splits, merges and pages through weeks |
| `src/sw.js` | Keeps the app and the screenshot reader for offline use |
| `src/offline.ts` | Checks what's already on the device |
| `src/store.ts` | Saves to `localStorage` |
| `src/tabs.ts` | Takes in what another open tab changed |
| `src/pickers.ts` | The time, date and preference fields |
| `src/motion.ts` | Moves what changes on screen |
| `src/news.ts` | What's new in each version, in English and Hebrew |
| `src/text.ts` | Every text on screen, in English and Hebrew |
| `src/main.ts` | The interface |

## License

[MIT](LICENSE). The font, the icons and the screenshot reader have licenses of their own, listed in [licenses.txt](public/licenses.txt).
