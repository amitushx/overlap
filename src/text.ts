/** Every text on screen, in each language. Names arrive ready to use as HTML. */
export type Language = 'en' | 'he'
/** Whose schedule: a name, or null for a first person who has none yet. */
type Owner = string | null
/** What `describeWindow` calls a part of the day. */
export type DayPart = 'all day' | 'morning' | 'daytime' | 'afternoon' | 'evening' | 'late evening'

const list = (locale: string) => (items: string[]) => new Intl.ListFormat(locale).format(items)

const enList = list('en-GB')
const plural = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`
const possessive = (owner: Owner) => (owner === null ? 'your' : `${owner}’s`)
const capital = (text: string) => text.replace(/^your/, 'Your')
const goal = (pair: boolean) => (pair ? 'your times together' : 'times for everyone')

const en = {
  locale: 'en-GB',
  dir: 'ltr',
  month: 'short' as 'short' | 'long',
  weekday: 'short' as 'short' | 'narrow',
  title: 'Overlap: when is everyone free?',
  list: enList,
  range: (from: string, to: string) => `${from} to ${to}`,
  to: 'to',
  midnight: 'midnight',
  unnamed: (who: number) => ['You', 'Partner'][who] ?? `Person ${who + 1}`,
  duration(minutes: number): string {
    const [h, m] = [Math.floor(minutes / 60), minutes % 60]
    return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ')
  },
  shifts: (count: number) => plural(count, 'shift'),
  events: (count: number) => plural(count, 'event'),
  schedule: (owner: Owner) => capital(`${possessive(owner)} schedule`),

  weeks: 'Weeks',
  earlier: 'Earlier week',
  later: 'Later week',
  storageFull: 'This browser’s storage is full, so changes will be lost when you close the page.',
  privacy: 'Everything is read and kept on this device. Nothing is uploaded.',
  cancel: 'Cancel',

  discardTitle: 'Discard your changes?',
  discard: 'Discard',
  keepEditing: 'Keep editing',
  keepsPeople: 'The names and schedules you saved stay as they were.',
  keepsSchedule: (owner: Owner) => `${capital(possessive(owner))} schedule stays as you last saved it.`,
  notSavedYet: 'Nothing here has been saved yet.',
  keepIt: 'Keep it',
  deleteSchedule: 'Delete schedule',
  deleteScheduleTitle: (owner: Owner) => `Delete ${possessive(owner)} schedule?`,
  deleteScheduleText: (owner: Owner, weeks: number, images: number) =>
    `This deletes ${enList([plural(weeks, 'week'), ...(images ? [plural(images, 'screenshot')] : [])])} from this device and can’t be undone. ${owner === null ? 'The person' : `${owner}’s name`} and everyone else’s schedules stay.`,
  deleteAll: 'Delete everything',
  deleteAllTitle: 'Delete everything?',
  deleteAllText: 'All names, schedules, screenshots and settings are deleted from this device. This can’t be undone.',
  deleteFailed: 'This browser didn’t let me delete anything. Try clearing this site’s data in the browser’s settings.',

  schedules: 'Schedules',
  changePeople: 'Add or change people',
  whenFree: (pair: boolean) => `When are we ${pair ? 'both' : 'all'} free?`,
  addEach: 'Add each person’s schedule to find your best time together.',
  moreToGo: (count: number) => `${count === 1 ? 'One' : count} more to go`,
  addMissing: (owners: Owner[], pair: boolean) =>
    `Add ${enList(owners.map(possessive))} ${owners.length === 1 ? 'schedule' : 'schedules'} to see ${goal(pair)}.`,
  addSchedule: 'Add schedule',
  nothingYet: 'Nothing added yet',
  notAddedYet: 'not added yet',
  addMore: 'Add more',
  checkOrEdit: 'Check or edit',
  noCommonDays: 'No days in common',
  noCommonDaysText: 'The schedules cover different days of this week.',
  isMissing: (owner: Owner) => `${capital(possessive(owner))} schedule is missing`,
  addWeek: (week: string, pair: boolean) => `Add ${week} to see ${goal(pair)}.`,
  areMissing: (count: number) => `${count} schedules are missing`,
  addWeekFor: (week: string, names: string[], pair: boolean) => `Add ${week} for ${enList(names)} to see ${goal(pair)}.`,

  bestTime: (people: number) => (people === 2 ? 'Best time together' : `Best time for all ${people}`),
  parts: {
    'all day': 'all day', morning: 'morning', daytime: 'daytime', afternoon: 'afternoon', evening: 'evening', 'late evening': 'late evening',
  } as Record<DayPart, string>,
  weekOver: 'That week is over',
  seeNext: 'Use the arrow above to see the next one.',
  planNext: 'Add new screenshots to plan the next one.',
  hoursMissing: 'Some hours are missing',
  hoursMissingText: 'Check the striped parts of the week below to see your times together.',
  noTimeForAll: (people: number) => `No time for all ${people}`,
  noTimeForAllText: 'These times suit everyone but one. A shorter meeting or less travel time may help too.',
  noTime: 'No shared time this long',
  noTimeText: 'Try a shorter meeting or less travel time below.',
  alsoPossible: 'Also possible',
  almostEveryone: 'Almost everyone',
  without: (day: string, name: string) => `${day}, without ${name}`,
  preferences: 'Preferences',
  minLength: 'At least',
  buffer: 'Travel time around shifts',
  none: 'None',

  theWeek: 'The week',
  tapDay: 'Tap a day to see who’s free.',
  free: (name: string) => `${name} free`,
  countFree: (count: number) => `${count} free`,
  both: 'Both',
  everyone: 'Everyone',
  notInScreenshot: 'Not in the screenshot',
  checkHours: 'Check hours',
  checkHoursOn: (day: string, name: string) => `Check hours on ${day}, ${name}`,
  bothFree: (times: string) => `Both free: ${times}`,
  everyoneFree: (day: string, times: string) => `${day}. Everyone free: ${times}`,
  freeAt: (times: string) => `Free: ${times}`,
  noTimes: 'none',

  whoMeets: 'Who’s meeting?',
  whoMeetsText: 'Add everyone first, then their work schedules.',
  name: 'Name',
  nameOf: (person: number) => `Name of person ${person}`,
  person: (person: number) => `person ${person}`,
  removePerson: (name: string) => `Remove ${name}`,
  addPerson: 'Add person',
  upTo: (people: number) => `Up to ${people} people.`,
  savingDeletes: (owners: Owner[]) =>
    `Saving deletes ${enList(owners.map(possessive))} ${owners.length === 1 ? 'schedule' : 'schedules'} from this device. The others stay as they are.`,
  saveAndDelete: (count: number) => `Save and delete ${plural(count, 'schedule')}`,
  save: 'Save',
  continue: 'Continue',
  namesStay: 'Names stay on this device.',
  needTwo: 'Add at least two names.',
  needName: 'Everyone with a schedule needs a name.',
  sameName: 'Two people have the same name. Add a last name or an initial.',

  addTo: (owner: Owner) => `Add to ${possessive(owner)} schedule`,
  screenshot: 'Screenshot',
  screenshotText: 'Work rota, shift list or calendar',
  needsConnection: 'Needs a connection the first time',
  calendarFile: 'Calendar file',
  calendarFileText: 'An .ics or .zip file from Google, Apple or Outlook',
  typeIn: 'Type it in',
  typeInText: 'Add busy hours by hand',
  calendarHelp: 'How do I get a calendar file?',
  calendarGoogle: 'on a computer, open Google Calendar’s Settings, then Import &amp; export, then Export.',
  calendarApple: 'on a Mac, pick the calendar in Calendar, then File, Export, Export.',
  calendarOutlook: 'save the calendar as an iCalendar (.ics) file.',
  calendarPrivacy: 'Everything is read on this device. Only the hours are kept from a calendar, not the event names.',
  notCalendar: 'This isn’t a calendar file. Choose an .ics file, or the .zip from Google Calendar.',
  emptyCalendar: (until: string) => `There’s nothing in this calendar up to ${until}. Is it the right one?`,
  readUpTo: (until: string) => `Read up to ${until}. Weeks with nothing in them are left out, since they may not be filled in yet.`,
  unreadableEvents: (names: string[]) => `I couldn’t work out the dates of ${enList(names.map((name) => `“${name}”`))}, so check the days marked below.`,
  unknownZones: (names: string[]) => `I don’t know the time zone ${enList(names.map((name) => `“${name}”`))}, so its hours are as written. Check them if it isn’t yours.`,
  calendarFailed: 'I couldn’t open this file. Try exporting the calendar again.',
  anEvent: 'An event',

  reading: 'Reading the screenshot. A big table can take up to a minute on a phone.',
  noHours: 'I couldn’t find any hours in this image. For a calendar, try its week view with the dates and hours showing. You can also add them by hand.',
  guessedMonth: 'I couldn’t read the month, so check the date under “Week starting”.',
  noDates: 'I couldn’t find the dates in this table. You can add the shifts by hand.',
  imageFailed: 'I couldn’t read this image. Try a PNG or JPEG screenshot, or add the shifts by hand.',
  readerMissing: 'I couldn’t download the screenshot reader. Try again with a connection, or add the shifts by hand.',
  weekTaken: 'Another week already covers those dates.',

  nothingToAdd: 'Nothing to add yet.',
  summary: (added: string, fresh: number, clash: boolean) =>
    `${added} here, ${fresh || 'none'} new. ${clash ? 'Some overlap hours you already have. If the schedule changed, replace instead.' : 'What you already have stays.'}`,
  showScreenshot: 'Show screenshot',
  uploaded: 'Uploaded schedule',
  weekStarting: 'Week starting',
  addAWeek: 'Add a week',
  removeWeek: 'Remove this week',
  whichOne: (name: string) => `Which one is ${name}?`,
  whoFor: 'Who is this for?',
  replaceAndSave: 'Replace and save',
  addToSchedule: 'Add to schedule',
  saveSchedule: 'Save schedule',
  hiddenHours: (times: string[]) => `The screenshot doesn’t show ${enList(times)}, so those hours aren’t suggested. Add a screenshot of them too, or:`,
  freeOutside: 'Free outside the screenshot',
  modeLabel: 'What to do with the schedule you already have',
  add: 'Add',
  replace: 'Replace',
  savingReplaces: (weeks: string[]) => `Saving replaces what you already have for ${enList(weeks)}.`,
  namesInTable: 'Names in this table',
  spellings: 'If the name shows up with more than one spelling, tap each of them.',
  tapName: (owner: Owner | undefined) =>
    `Tap ${owner === undefined ? 'the right' : possessive(owner)} name. If it shows up with more than one spelling, tap each of them.`,

  isNew: 'New',
  startOf: (day: string) => `${day} start`,
  endOf: (day: string) => `${day} end`,
  remove: 'Remove',
  removeShift: (day: string, time: string) => `Remove ${day} ${time} shift`,
  alreadyThere: 'Already there',
  on: (action: string, day: string) => `${action} on ${day}`,
  unreadName: (again: boolean) => `The name is on this day${again ? ' again, but those' : ', but the'} hours couldn’t be read.`,
  unreadMaybe: (more: boolean) => `There may be ${more ? 'more' : 'something'} on this day that couldn’t be read.`,
  addHours: 'Add hours',
  addShift: 'Add shift',
  nothingElse: 'Nothing else',
  freeThatDay: 'Free that day',
  stillMissing: 'Hours still missing',
  freeDay: 'Free',
}

export type Text = typeof en

const heList = list('he')
/** "One" follows the noun in Hebrew, and pairs of some words have their own form. */
const count = (n: number, one: string, many: string, two = `2 ${many}`) => (n === 1 ? one : n === 2 ? two : `${n} ${many}`)
const of = (owner: Owner) => (owner === null ? 'שלך' : `של ${owner}`)
const ofAll = (owners: Owner[]) => (owners.length === 1 ? of(owners[0]!) : `של ${heList(owners.map((owner, i) => owner ?? he.unnamed(i)))}`)
const quoted = (names: string[]) => heList(names.map((name) => `”${name}“`))

/** Phrased without a gender, since the app doesn't know who is reading. */
const he: Text = {
  locale: 'he-IL',
  dir: 'rtl',
  month: 'long',
  weekday: 'narrow',
  title: 'Overlap: מתי נפגשים?',
  list: heList,
  range: (from, to) => `${from} עד ${to}`,
  to: 'עד',
  midnight: 'חצות',
  unnamed: (who) => `משתתף ${who + 1}`,
  duration(minutes) {
    const [h, m] = [Math.floor(minutes / 60), minutes % 60]
    const whole = h ? count(h, 'שעה', 'שעות', 'שעתיים') : ''
    return !m ? whole : !h ? `${m} דקות` : `${whole} ${m === 30 ? 'וחצי' : `ו-${m} דקות`}`
  },
  shifts: (n) => count(n, 'משמרת אחת', 'משמרות'),
  events: (n) => count(n, 'אירוע אחד', 'אירועים'),
  schedule: (owner) => `הסידור ${of(owner)}`,

  weeks: 'שבועות',
  earlier: 'השבוע הקודם',
  later: 'השבוע הבא',
  storageFull: 'אין יותר מקום בדפדפן, ולכן השינויים יימחקו כשהדף ייסגר.',
  privacy: 'הכול נקרא ונשמר במכשיר הזה. שום דבר לא נשלח.',
  cancel: 'ביטול',

  discardTitle: 'לצאת בלי לשמור?',
  discard: 'לצאת בלי לשמור',
  keepEditing: 'להמשיך לערוך',
  keepsPeople: 'השמות והסידורים השמורים יישארו כמו שהיו.',
  keepsSchedule: (owner) => `הסידור ${of(owner)} יישאר כמו בשמירה האחרונה.`,
  notSavedYet: 'שום דבר כאן עוד לא נשמר.',
  keepIt: 'להשאיר',
  deleteSchedule: 'מחיקת הסידור',
  deleteScheduleTitle: (owner) => `למחוק את הסידור ${of(owner)}?`,
  deleteScheduleText: (owner, weeks, images) =>
    `יימחקו מהמכשיר: ${heList([count(weeks, 'שבוע אחד', 'שבועות', 'שבועיים'), ...(images ? [count(images, 'צילום מסך אחד', 'צילומי מסך')] : [])])}. אי אפשר לשחזר אחרי המחיקה. ${owner === null ? 'המקום ברשימה' : `השם ${owner}`} והסידורים של כל השאר יישארו.`,
  deleteAll: 'מחיקת הכול',
  deleteAllTitle: 'למחוק הכול?',
  deleteAllText: 'כל השמות, הסידורים, צילומי המסך וההגדרות יימחקו מהמכשיר הזה. אי אפשר לשחזר אחרי המחיקה.',
  deleteFailed: 'הדפדפן לא אפשר למחוק. אפשר לנסות למחוק את נתוני האתר בהגדרות הדפדפן.',

  schedules: 'סידורים',
  changePeople: 'הוספה או שינוי של שמות',
  whenFree: () => 'מתי נפגשים?',
  addEach: 'מוסיפים את סידורי העבודה ומוצאים את הזמן הכי טוב להיפגש.',
  moreToGo: (n) => (n === 1 ? 'חסר עוד סידור אחד' : `חסרים עוד ${n} סידורים`),
  addMissing: (owners) => `צריך להוסיף את ${owners.length === 1 ? 'הסידור' : 'הסידורים'} ${ofAll(owners)} כדי לראות מתי אפשר להיפגש.`,
  addSchedule: 'הוספת סידור',
  nothingYet: 'עוד לא נוסף כלום',
  notAddedYet: 'עוד לא נוסף',
  addMore: 'הוספה',
  checkOrEdit: 'בדיקה ועריכה',
  noCommonDays: 'אין ימים משותפים',
  noCommonDaysText: 'הסידורים מכסים ימים שונים בשבוע הזה.',
  isMissing: (owner) => `חסר הסידור ${of(owner)}`,
  addWeek: (week) => `צריך להוסיף את ${week} כדי לראות מתי אפשר להיפגש.`,
  areMissing: (n) => `חסרים ${n} סידורים`,
  addWeekFor: (week, names) => `צריך להוסיף את ${week} של ${heList(names)} כדי לראות מתי אפשר להיפגש.`,

  bestTime: (people) => (people === 2 ? 'הזמן הכי טוב להיפגש' : `הזמן הכי טוב לכל ה-${people}`),
  parts: {
    'all day': 'כל היום', morning: 'בבוקר', daytime: 'במשך היום', afternoon: 'אחר הצהריים', evening: 'בערב', 'late evening': 'מאוחר בערב',
  },
  weekOver: 'השבוע הזה כבר עבר',
  seeNext: 'החץ למעלה מוביל לשבוע הבא.',
  planNext: 'כדי לתכנן את השבוע הבא, צריך להוסיף צילומי מסך חדשים.',
  hoursMissing: 'חסרות שעות',
  hoursMissingText: 'צריך לבדוק את החלקים המפוספסים בשבוע שלמטה כדי לראות מתי אפשר להיפגש.',
  noTimeForAll: (people) => `אין זמן שמתאים לכל ה-${people}`,
  noTimeForAllText: 'הזמנים האלה מתאימים כמעט לכולם. אולי יעזרו גם פגישה קצרה יותר או פחות זמן נסיעה.',
  noTime: 'אין זמן משותף באורך הזה',
  noTimeText: 'אפשר לנסות פגישה קצרה יותר או פחות זמן נסיעה, כאן למטה.',
  alsoPossible: 'עוד אפשרויות',
  almostEveryone: 'כמעט כולם',
  without: (day, name) => `${day}, בלי ${name}`,
  preferences: 'העדפות',
  minLength: 'לפחות',
  buffer: 'זמן נסיעה לפני ואחרי משמרת',
  none: 'בלי',

  theWeek: 'השבוע',
  tapDay: 'לחיצה על יום מראה למי יש זמן.',
  free: (name) => `זמן פנוי: ${name}`,
  countFree: (n) => `זמן פנוי ל-${n}`,
  both: 'משותף',
  everyone: 'כולם',
  notInScreenshot: 'לא מופיע בצילום',
  checkHours: 'לבדוק שעות',
  checkHoursOn: (day, name) => `לבדוק שעות ב${day}, ${name}`,
  bothFree: (times) => `זמן פנוי משותף: ${times}`,
  everyoneFree: (day, times) => `${day}. זמן פנוי לכולם: ${times}`,
  freeAt: (times) => `זמן פנוי: ${times}`,
  noTimes: 'אין',

  whoMeets: 'מי נפגשים?',
  whoMeetsText: 'קודם השמות, אחר כך סידורי העבודה.',
  name: 'שם',
  nameOf: (person) => `שם ${person}`,
  person: (person) => `שם ${person}`,
  removePerson: (name) => `הסרה: ${name}`,
  addPerson: 'הוספת עוד מישהו',
  upTo: (people) => `עד ${people} משתתפים.`,
  savingDeletes: (owners) => `השמירה תמחק מהמכשיר את ${owners.length === 1 ? 'הסידור' : 'הסידורים'} ${ofAll(owners)}. כל השאר יישאר כמו שהוא.`,
  saveAndDelete: (n) => `שמירה ומחיקה של ${count(n, 'סידור אחד', 'סידורים')}`,
  save: 'שמירה',
  continue: 'המשך',
  namesStay: 'השמות נשארים במכשיר הזה.',
  needTwo: 'צריך לפחות שני שמות.',
  needName: 'לכל סידור צריך להיות שם.',
  sameName: 'יש שני שמות זהים. אפשר להוסיף שם משפחה או אות.',

  addTo: (owner) => `הוספה לסידור ${of(owner)}`,
  screenshot: 'צילום מסך',
  screenshotText: 'סידור עבודה, רשימת משמרות או יומן',
  needsConnection: 'בפעם הראשונה צריך חיבור לאינטרנט',
  calendarFile: 'קובץ יומן',
  calendarFileText: 'קובץ ICS או ZIP מ-Google, Apple או Outlook',
  typeIn: 'הקלדה',
  typeInText: 'הוספת שעות תפוסות ביד',
  calendarHelp: 'איך משיגים קובץ יומן?',
  calendarGoogle: 'במחשב, בהגדרות של יומן Google, נכנסים ל״ייבוא וייצוא״ ואז ״ייצוא״.',
  calendarApple: 'במק, בוחרים יומן באפליקציית היומן, ואז ״קובץ״, ״ייצוא״, ״ייצוא״.',
  calendarOutlook: 'שומרים את היומן כקובץ iCalendar (ICS).',
  calendarPrivacy: 'הכול נקרא במכשיר הזה. מהיומן נשמרות רק השעות, בלי שמות האירועים.',
  notCalendar: 'זה לא קובץ יומן. צריך קובץ ICS, או את קובץ ה-ZIP מיומן Google.',
  emptyCalendar: (until) => `אין ביומן הזה כלום עד ${until}. זה היומן הנכון?`,
  readUpTo: (until) => `היומן נקרא עד ${until}. שבועות ריקים לא נוספו, כי אולי עוד לא מילאו אותם.`,
  unreadableEvents: (names) => `לא הצלחתי להבין את התאריכים של ${quoted(names)}, ולכן כדאי לבדוק את הימים המסומנים למטה.`,
  unknownZones: (names) => `אזור הזמן ${quoted(names)} לא מוכר לי, ולכן השעות הן כמו שכתוב בקובץ. כדאי לבדוק אותן אם זה אזור זמן אחר.`,
  calendarFailed: 'לא הצלחתי לפתוח את הקובץ. אפשר לנסות לייצא את היומן שוב.',
  anEvent: 'אירוע',

  reading: 'קורא את צילום המסך. טבלה גדולה יכולה לקחת עד דקה בטלפון.',
  noHours: 'לא מצאתי שעות בתמונה. ביומן, כדאי לצלם תצוגת שבוע שרואים בה תאריכים ושעות. אפשר גם להוסיף ביד.',
  guessedMonth: 'לא הצלחתי לקרוא את החודש, ולכן כדאי לבדוק את התאריך ליד ״תחילת השבוע״.',
  noDates: 'לא מצאתי את התאריכים בטבלה. אפשר להוסיף את המשמרות ביד.',
  imageFailed: 'לא הצלחתי לקרוא את התמונה. אפשר לנסות צילום מסך מסוג PNG או JPEG, או להוסיף את המשמרות ביד.',
  readerMissing: 'לא הצלחתי להוריד את מה שצריך לקריאת צילומי מסך. אפשר לנסות שוב עם חיבור לאינטרנט, או להוסיף את המשמרות ביד.',
  weekTaken: 'כבר יש שבוע אחר בתאריכים האלה.',

  nothingToAdd: 'עוד אין מה להוסיף.',
  summary: (added, fresh, clash) =>
    `יש כאן ${added}, ${fresh ? `מתוכן חדשות: ${fresh}` : 'בלי שום דבר חדש'}. ${clash ? 'חלק מהשעות חופפות לשעות שכבר יש. אם הסידור השתנה, עדיף להחליף.' : 'מה שכבר יש יישאר.'}`,
  showScreenshot: 'הצגת צילום המסך',
  uploaded: 'צילום הסידור',
  weekStarting: 'תחילת השבוע',
  addAWeek: 'הוספת שבוע',
  removeWeek: 'הסרת השבוע הזה',
  whichOne: (name) => `איפה ${name} בטבלה?`,
  whoFor: 'של מי הסידור?',
  replaceAndSave: 'החלפה ושמירה',
  addToSchedule: 'הוספה לסידור',
  saveSchedule: 'שמירת הסידור',
  hiddenHours: (times) => `בצילום לא רואים את השעות ${heList(times)}, ולכן הן לא יוצעו. אפשר להוסיף גם צילום שלהן, או:`,
  freeOutside: 'אין כלום מחוץ לצילום',
  modeLabel: 'מה לעשות עם הסידור שכבר יש',
  add: 'הוספה',
  replace: 'החלפה',
  savingReplaces: (weeks) => `השמירה תחליף את מה שכבר יש: ${heList(weeks)}.`,
  namesInTable: 'השמות בטבלה',
  spellings: 'אם השם מופיע בכמה צורות כתיבה, צריך ללחוץ על כולן.',
  tapName: (owner) => `צריך ללחוץ על השם ${owner === undefined ? 'הנכון' : of(owner)}. אם הוא מופיע בכמה צורות כתיבה, לוחצים על כולן.`,

  isNew: 'חדש',
  startOf: (day) => `${day}, שעת התחלה`,
  endOf: (day) => `${day}, שעת סיום`,
  remove: 'הסרה',
  removeShift: (day, time) => `הסרת המשמרת ב${day} ב-${time}`,
  alreadyThere: 'כבר בסידור',
  on: (action, day) => `${action}, ${day}`,
  unreadName: (again) => (again ? 'השם מופיע ביום הזה שוב, אבל לא הצלחתי לקרוא את השעות הנוספות.' : 'השם מופיע ביום הזה, אבל לא הצלחתי לקרוא את השעות.'),
  unreadMaybe: (more) => (more ? 'אולי יש ביום הזה עוד משהו שלא הצלחתי לקרוא.' : 'אולי יש ביום הזה משהו שלא הצלחתי לקרוא.'),
  addHours: 'הוספת שעות',
  addShift: 'הוספת משמרת',
  nothingElse: 'אין עוד',
  freeThatDay: 'יום חופשי',
  stillMissing: 'עדיין חסרות שעות',
  freeDay: 'חופשי',
}

export const texts: Record<Language, Text> = { en, he }
/** Each language's own name, on the button that switches to it. */
export const languageNames: Record<Language, string> = { en: 'English', he: 'עברית' }
export const otherLanguage = (language: Language): Language => (language === 'en' ? 'he' : 'en')

/** The first of the browser's languages that the app speaks. Older systems call Hebrew "iw". */
export function pickLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    if (/^(he|iw)\b/i.test(tag)) return 'he'
    if (/^en\b/i.test(tag)) return 'en'
  }
  return 'en'
}
