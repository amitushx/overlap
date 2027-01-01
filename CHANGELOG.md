# Change log

What changed for the people using Overlap. Internal changes are under "For developers".

## 0.21.1 - 2027-01-01

- Calendar screenshots with a 12-hour clock are read correctly when AM and PM are written only once: 1:00 after 12:00 is the afternoon.
- A round button over a calendar is no longer taken for an event. The hours under it count as not in the screenshot.

### For developers

- Hours that could be night or afternoon, with nothing to tell them apart, aren't guessed.

## 0.21.0 - 2026-12-27

- Pull the page down to refresh it. The two halves of the logo slide together, and it says whether you have the newest version.
- A new version opens right away, instead of the next time you open Overlap. Your schedules stay as they are.

### For developers

- `src/pull.ts` follows the finger, and `findUpdate` in `src/offline.ts` looks for a new version.
- It doesn't work while something is being edited, and never reloads over unsaved work.

## 0.20.0 - 2026-12-27

- Keep several groups, and switch between them from the group's name at the top. Someone in more than one group has one schedule, and a change to it shows in all of them.
- Each group has its own meeting hours. Travel time and the shortest time to meet are shared.
- Naming a group is optional: without a name, it's called by its people.
- Deleting a group says whose schedules go with it. People who are in another group stay.
- With one group, only a "New group" button is new.

### For developers

- `src/groups.ts` has the rules. `state.people` is still the open group, and people who are only in others wait in `state.others`.
- Each open tab stays in its own group.

## 0.19.1 - 2026-12-27

- Tapping another spelling of a name keeps what you corrected: changed, added and removed shifts, days marked free, removed weeks and moved dates.
- Corrections made for one person are never applied to another. They come back if you pick that name again.

### For developers

- `src/corrections.ts` finds what was corrected and applies it when the names change.
- A rota's dates move only when there is room for everyone in it. Before, someone without room stayed behind.

## 0.19.0 - 2026-12-27

- Choose when you like to meet, right above the best time: any time, mornings, afternoons or evenings. Those hours come first, and the others are still listed.
- When nobody shares the hours you chose, Overlap says so and shows the best of the rest.

### For developers

- `liking` in the saved state is evening for everyone who hasn't chosen, which ranks times as before.

## 0.18.0 - 2026-12-27

- Add several screenshots at once. They become one schedule to check, and hours that are in more than one are counted once.
- Paste a screenshot, or drop it in the window or on someone's card.
- One screenshot that can't be read no longer stops the others.

### For developers

- `src/gather.ts` holds the rules for joining screenshots and telling files apart. They join the way saving does, with `combineWeeks`.
- A rota can come from several screenshots, and changing the dates of one moves only that one.

## 0.17.4 - 2026-12-26

### For developers

- The page test waits for the dot of "What's new" to go, instead of looking a moment too early.

## 0.17.3 - 2026-12-26

### For developers

- After a merge is live and tested, `npm run release` tags every new version. It makes a GitHub release when people would notice a change, with its notes from this file.

## 0.17.2 - 2026-12-26

### For developers

- A form for reporting bugs, which asks people not to attach real schedules.

## 0.17.1 - 2026-12-26

### For developers

- The README is short, with a banner. The details moved to `docs/how-it-works.md` and `docs/development.md`.
- `npm run banner` draws the banner from the built app, with made-up people.

## 0.17.0 - 2026-12-26

- The version is at the bottom of the page, beside "What's new", which lists what changed in each one. A dot shows when there's something you haven't seen.

### For developers

- `src/news.ts` holds the lines for "What's new", in English and Hebrew. A test checks that it has the same versions as this file.

## 0.16.2 - 2026-12-26

### For developers

- Overlap is under the MIT License. `public/licenses.txt` ships with the site and holds the licenses of everything it includes.
- A test fails when a bundled package changes version, as a reminder to check that file.

## 0.16.1 - 2026-12-26

- The names screen is no longer squeezed into columns after deleting everything. The same is fixed when going back a month in the date picker, and back to a rota.

### For developers

- The back button's class is now `backlink`. As `back` it also styled everything that slides back.

## 0.16.0 - 2026-12-26

- Add to a calendar: pick shared free times, your schedule or anyone else's, and get one calendar file. The best time is already picked, and you choose what each schedule is called.

### For developers

- `src/export.ts` writes the .ics file, with times in UTC.

## 0.15.0 - 2026-12-25

- New colours: pink and yellow overlap in tomato. The icon matches, and the letters are rounder.

### For developers

- The font is Fredoka in place of Rubik, both under the Open Font License.

## 0.14.0 - 2026-12-25

- Everything moves with a little bounce: buttons, the Add and Replace switch, names, lists and schedules. When you change the week or a preference, the hours slide to their new place and only the digits that changed roll.

### For developers

- One spring for the whole app, `--spring` in `src/style.css`, with a calmer `--spring-far` for the editor. `src/motion.ts` moves the main screen from what was drawn before to what is drawn now.
- The page test checks that nothing is left over from an animation, and that reduced motion has none.

## 0.13.3 - 2026-12-25

- In Safari, screenshots can be read without a connection.

### For developers

- The page test also runs in Safari's engine, with `npm run smoke -- --safari`.

## 0.13.2 - 2026-12-25

- Overlap has its own icon when it's added to an iPhone's home screen.

## 0.13.1 - 2026-12-25

- Hebrew first names in a rota are no longer read as English letters.

## 0.13.0 - 2026-12-25

- Add everyone in a team rota from one screenshot. When it has the names of two or more people in your group, check them in one list and save together.

## 0.12.1 - 2026-12-25

- The best time keeps up when the page stays open, instead of showing one that has passed.
- Changes made in one tab are no longer lost when another tab saves.
- A shift that ends the next day says so, and one longer than 16 hours asks you to check it.

## 0.12.0 - 2026-12-25

- Softer movement: schedules slide in and out, shifts open and close gently, and a new best time fades in.

## 0.11.0 - 2026-12-25

- Times can be typed or picked from a list, always in 24 hours. Dates open a small calendar.

## 0.10.0 - 2026-12-25

- On wide windows, the week sits beside the best times.

## 0.9.1 - 2026-12-25

- A screenshot that can't be read no longer opens a week of free days. You can try another one or type the hours in.

## 0.9.0 - 2026-12-25

- Overlap opens and works without a connection after the first visit. Reading screenshots works offline once you've read one.
- If the screenshot reader can't be downloaded, Overlap says so instead of waiting forever.

## 0.8.0 - 2026-12-25

- Overlap in Hebrew, right to left. It follows the browser's language, and a link at the top switches.

## 0.7.0 - 2026-12-25

- Cancel asks before discarding changes.
- Delete one person's schedule, or everything stored on the device.

## 0.6.0 - 2026-12-25

- Add a screenshot of a calendar: a week, a day or a list of events. Hours outside the picture aren't suggested.

## 0.5.0 - 2026-12-25

- Add a calendar file (.ics) from Google, Apple or Outlook. Only the hours are kept, not event names.

## 0.4.0 - 2026-12-25

- A new screenshot adds to a schedule, without repeating the same hours. Choose Replace when a schedule has changed.

## 0.3.0 - 2026-12-25

- Up to six people. Name everyone first, then add their schedules.
- In a group, the week shows how many are free. Tap a day to see who.
- When a time suits everyone but one, it's listed too.

## 0.2.1 - 2026-12-25

For developers:

- Checks on every pull request: versions, lint, types, tests and a test of the real page in Chrome.
- GitHub Actions publishes the site after a merge to `main`, replacing the script that force-pushed `gh-pages`.

## 0.2.0 - 2026-12-25

- Every week in a screenshot is kept, with arrows to move between weeks.
- A new screenshot replaces only the days it covers.

## 0.1.1 - 2026-12-25

- A day whose hours couldn't be read is marked "Check hours" and is never suggested.

## 0.1.0 - 2026-12-25

- First version: add two work schedules and see when you're both free.
