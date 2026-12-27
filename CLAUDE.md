# Overlap

A static phone-first web app that finds when two to six people are all free, from
screenshots of their work schedules. `docs/how-it-works.md` covers how it works,
and `docs/development.md` which file does what.

# Working here

- TypeScript and Vite, no framework. Rules live in their own files, with
  tests; `src/main.ts` is only the interface.
- `npm run check`, then `npm run smoke` (needs Chrome) and
  `npm run smoke -- --safari`. Without them installed, both run in Docker with
  `mcr.microsoft.com/playwright`, at the version of `playwright-core`.
- Every change gets a version in `package.json` and an entry in
  `CHANGELOG.md`. CI checks that they match. A change people would notice also gets
  a short line in `src/news.ts`, in both languages.
- **Merging to `main` publishes the live site.** Say so before merging.
  Approval to commit covers the commit only, not pushing or merging.
- Test with made-up names and schedules. Real screenshots stay in
  `private/`, which git ignores, and never go in tests, issues or commits.

# Rules that must hold

- Unknown is never free. Unread hours, a week missing from a list, and
  days outside a schedule are left out of suggestions.
- Never drop shifts silently. Say what saving replaces.
- Screenshots and shifts never leave the browser. Nothing loads from
  another site; the page test checks this.
- Saved data from older versions keeps working (`upgrade` in
  `src/store.ts`).

# Decisions

- Unread day (0.1.1): a striped row with a "Check hours" label. Chosen over
  an empty dashed row, and over stripes with a note under the best time.
- Several weeks (0.2.0): keep them all, with arrows. Chosen over picking
  one week, and over one long list of all weeks.
- Groups (0.3.0): names first, then schedules. The week is shaded by how many
  are free, with each person a tap away. Chosen over a lane per person, and
  over lanes for small groups. Two people keep their two lanes.
- New screenshots (0.4.0): add by default, with Replace for a schedule that
  changed. An unread day stays unread until the user settles it, even when
  the added screenshot has hours that day.
- Calendars (0.5.0): a file before a Google sign-in, which would load from
  another site and cap users at 100 until Google reviews the app. Event names
  aren't kept, and a week with no events counts as unknown.
- Calendar screenshots (0.6.0): hours outside the picture are unknown (`hidden`
  on a week). Anything on a day that isn't a coloured block leaves the day
  unread. Month views are refused, since they show no hours.
- Losing work (0.7.0): Cancel asks, only when something changed or was just
  read. Chosen over closing at once with an Undo pill. Deleting always asks
  and says what stays.
- Hebrew (0.8.0): time runs from the right, like the text. Chosen over
  keeping the English direction. Texts live in `src/text.ts`, with no
  gendered forms aimed at the reader. "Discard" is "leave without saving",
  since "ביטול" is already Cancel.
- Arabic: dropped by Amit (December 2026), no reason given. English and Hebrew
  only; don't suggest it again.
- Unreadable screenshot (0.9.1): stop, with "Try another screenshot" and "Type
  it in". Chosen over a week with every day to check, and over days marked
  "Not filled in".
- Offline (0.9.0): the 5 MB screenshot reader is kept after its first use.
  Chosen over downloading it on the first visit, and over a download button.
  No offline banner, and new versions come quietly. Caches are shared with
  her other sites on the same address: only ever delete `overlap-` ones.
- Wide windows (0.10.0): two columns, the answer beside the week. Chosen over
  the week across the whole width. Narrow windows keep the phone layout.
- Fields (0.11.0): times are typed or picked from a list of half hours. Chosen
  over minus and plus. The date opens a small calendar with the week marked.
- Sharing the best time as a message: dropped by Amit (December 2026), no reason
  given; don't suggest it again.
- Open tabs (0.12.1): each takes in what another saved. When both changed the same
  schedule, the one being edited stays open and says what saving replaces.
- Several people from one rota (0.13.0): one list of the group, saved together.
  Chosen over tapping several names, and over offering the others after saving.
  Similar names are listed first but never picked. With only one person of the
  group in the table, their own schedule opens as before. Adding someone new
  from the table was left for later.
- Motion (0.14.0): one springy feel that passes its mark and settles, on
  everything. The editor springs up from the bottom. Chosen over a soft glide,
  over things that stretch as they travel, and over the editor growing out of
  the card that was tapped.
- Colours and font (0.15.0): tomato, where the first two people's pink and yellow
  seem to mix into the shared colour, with Fredoka up to weight 600. Buttons are
  burgundy, so they don't look like the best time. Chosen over green, plum and
  the earlier indigo, and over Assistant, Miriam Libre, IBM Plex Sans Hebrew and
  Rubik.
- Adding to a calendar (0.16.0): one window from a button on the best time, which
  is already picked. Chosen over a button on each person's card, and over
  calendar buttons on every row with a bar at the bottom. An .ics file, for the
  week on screen. Only the first person's shifts show as busy, so other people's
  don't block the calendar, or come back as theirs if it is read here again.
- Naming a schedule (0.16.0): a name field under each picked schedule, for its
  shifts and, when it's picked alone, the file. The first person's starts as
  "Work". Chosen over typing in the preview, and over a name for the file only.
- License (0.16.2): MIT. Chosen over AGPL-3.0 and Apache-2.0. `public/licenses.txt`
  ships with the site and covers everything bundled.
- Version and What's new (0.17.0): at the bottom, with a dot until What's new is
  opened. Chosen over no dot, and over a version pill beside the name. No dot for
  new visitors, or for versions with only developers' notes.
- README (0.17.1): a banner with an English and a Hebrew phone, then short
  sections. Chosen over a picture for each step, and over a list beside one phone.
  Details go in `docs/`. Run `npm run banner` when the design changes.
- Releases (0.17.3): after a merge is live and tested, every version gets a tag, and
  a release is made only when people would notice a change. Chosen over tags only,
  and over doing it by hand. Notes come from `CHANGELOG.md`.
- Several screenshots (0.18.0): in the add window, for one person, and dropping on a
  card opens it. Chosen over reading in the card itself, and over one pile for
  everyone. Names come from a rota as before, so one with several of the group still
  opens the list. Pasting works in the window, not on the main page.
- Meeting hours (0.19.0): Any, Morning, Afternoon and Evening right above the best
  time. Chosen over a field in the preferences, and over dragging exact hours. A
  preference, not a filter. It starts on Evening, which ranks as before.
- Corrections (0.19.1): they belong to the name they were made for. Another spelling
  keeps them, and another person never gets them. What a name added later says is
  shown even when it repeats hours that were corrected.
- Several groups (0.20.0): a menu beside the logo, shown only with two groups or
  more. Chosen over a row of groups at the top, and over a first page listing them.
  One schedule per person, shared by their groups. Own meeting hours for each group;
  travel time is shared. Names are optional. Each tab stays in its own group.
- Pull to refresh (0.21.0): the logo's two halves slide together above the page.
  Chosen over a floating button, and over a full-width bar with words. It looks for
  a new version and opens it, by touch only, and not while something is edited.
- When storage is full, the oldest screenshot images go first and the
  shifts stay.
