# How Overlap works

## What it reads

- **Personal shift lists**, such as a shift app's "my shifts" page: a date followed by the hours worked.
- **Calendar screenshots**: a week, a few days or one day drawn against the hours, or a list of events. Coloured blocks become busy hours. Month views don't show hours, so they can't be read.
- **Calendar files**: an .ics file, or the .zip that Google Calendar exports. This week and the next three are read, or more if someone's schedule goes further. Repeating events and time zones are handled, and events marked as free are left out.
- **Team rotas**: a ruled table with a date per column and names in the cells. You tap your name once and it collects your shifts. If your name is spelled in more than one way, tap each one: what you already corrected stays. If others in your group are in it too, you can add them all from the same screenshot. Hebrew and English names work, and so do right-to-left tables.

You can add several screenshots at once: choose them together, paste them, or drop them in the window or on someone's card. They are read one after another and become one schedule to check, with hours that are in more than one counted once. A screenshot that can't be read is marked and adds nothing. If someone's name is in one rota and not in another, Overlap says which.

Dates are read day first (28/12). You can check and correct every shift before saving, or type the week in by hand.

Photos taken at an angle and tables without grid lines are not supported.

## How it ranks times

- It looks between 09:00 and midnight.
- You choose when you like to meet: any time, morning (09:00 to 12:00), afternoon (12:00 to 18:00) or evening (18:00 to 23:00). It starts on evening. The hours you choose come first and the others are still listed, with a line saying so when nobody shares them.
- For evenings, an hour between 18:00 and 23:00 counts four times as much as an afternoon hour. For mornings and afternoons, the time with the most of those hours comes first. For any time, the longest does.
- Travel time (30 minutes by default) is kept clear on both sides of each shift.
- After a shift that ends between midnight and 06:00, the next 8 hours are left for sleep.
- Every week in a screenshot is kept, and arrows move between them. A new screenshot adds to what's there without repeating the same hours, or replaces the days it covers if you choose.
- Hours outside a calendar screenshot are unknown, so they're striped and not suggested until another screenshot shows them or you say they're free.
- A round button floating over a calendar hides what's under it, so those hours are unknown too.
- A day of a calendar screenshot is left to check when it has grey, outlined or all-day events.
- A week with nothing in a calendar file is left out, since it may not be filled in yet. An all-day event marked as busy fills the day.
- Only days covered by every schedule are compared.
- In a group of three or more, it also lists times that suit everyone but one. The week view's colour gets stronger as more people are free; tap a day to see who.
- A day whose hours couldn't be read is striped and never suggested until you add the hours or mark it free.

## Several groups

"New group" makes another group of two to six people. Those you already have bring their schedule with them, and typing the name of someone in another group means that same person. Everyone has one schedule, so changing or deleting it shows in all their groups. The group's name at the top opens a menu of the others. Each group has its own meeting hours, while travel time and the shortest time to meet are shared. Removing someone from a group, or deleting the group, deletes their schedule only if they are in no other.

## Adding to a calendar

"Add to calendar" makes one .ics file from what you pick for the week on screen: the best time to begin with, other shared times, and anyone's schedule. The first person in the list is taken to be you, so only their shifts show as busy. Everything else is marked as free. Hours that couldn't be read are pointed out and aren't in the file. Your shifts are called "Work" and other people's "Rob: work", and you can type another name for each. It's kept for next time, and names the file when that schedule is the only thing picked. Apple and Outlook calendars open the file; Google Calendar imports it on a computer.

## Privacy

Screenshots are read in the browser with [Tesseract.js](https://github.com/naptha/tesseract.js), using an engine and language files served with the app. Calendar files are read in the browser too, and only the hours are kept, not event names. Screenshots and shifts are stored in that browser's `localStorage` and are not sent anywhere. If storage fills up, the oldest screenshots are dropped and the shifts are kept. A calendar file you export holds names and hours, and is made on the device. You can delete one person's schedule, or everything, from the app.

A team rota contains other people's names. Keep real screenshots out of this repository; the `private/` folder is ignored by git for local testing.

## Without a connection

After one visit Overlap opens offline. The app itself is kept at once; the screenshot reader (about 5 MB) is kept the first time it's used, Hebrew and English separately. A new version downloads in the background and shows the next time the app is opened. On a touch screen, pulling the page down looks for one and opens it right away.
