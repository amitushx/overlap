/** What people would notice in each version, for "What's new". Developers' notes are only in CHANGELOG.md. */
import type { Language } from './text.ts'

export interface News {
  version: string
  /** As in the change log: 2026-12-26. */
  date: string
  text: Record<Language, string[]>
}

/** Newest first. A test checks that it matches the change log. */
export const news: News[] = [
  {
    version: '0.21.1',
    date: '2027-01-01',
    text: {
      en: ['Calendar screenshots with a 12-hour clock are read correctly.'],
      he: ['צילומי מסך של יומן עם שעון של 12 שעות נקראים נכון.'],
    },
  },
  {
    version: '0.21.0',
    date: '2026-12-27',
    text: {
      en: ['Pull the page down to refresh it and get the newest version right away.'],
      he: ['משיכה של הדף למטה מרעננת אותו ומביאה מיד את הגרסה החדשה.'],
    },
  },
  {
    version: '0.20.0',
    date: '2026-12-27',
    text: {
      en: ['Keep several groups, and switch between them at the top. Someone in more than one group needs only one schedule.'],
      he: ['אפשר לשמור כמה קבוצות ולעבור ביניהן למעלה. מי שבכמה קבוצות צריך רק סידור אחד.'],
    },
  },
  {
    version: '0.19.1',
    date: '2026-12-27',
    text: {
      en: ['Tapping another spelling of a name keeps the shifts you corrected.'],
      he: ['בחירה בכתיב נוסף של שם שומרת על התיקונים במשמרות.'],
    },
  },
  {
    version: '0.19.0',
    date: '2026-12-27',
    text: {
      en: ['Choose when you like to meet: mornings, afternoons or evenings. It’s right above the best time.'],
      he: ['אפשר לבחור מתי הכי נוח להיפגש: בבוקר, אחר הצהריים או בערב. הבחירה נמצאת ממש מעל הזמן הכי טוב.'],
    },
  },
  {
    version: '0.18.0',
    date: '2026-12-27',
    text: {
      en: ['Add several screenshots at once, for one schedule.', 'Paste a screenshot, or drop it on someone’s card.'],
      he: ['אפשר להוסיף כמה צילומי מסך בבת אחת, לסידור אחד.', 'אפשר להדביק צילום מסך, או לגרור אותו לכרטיס המתאים.'],
    },
  },
  {
    version: '0.17.0',
    date: '2026-12-26',
    text: {
      en: ['The version is at the bottom of the page, with what’s new in it. A dot shows when there’s something you haven’t seen.'],
      he: ['הגרסה מופיעה בתחתית הדף, ולידה מה חדש בה. נקודה מסמנת חידושים שעוד לא נפתחו.'],
    },
  },
  {
    version: '0.16.1',
    date: '2026-12-26',
    text: {
      en: ['The names screen, the date picker and rotas keep their layout when you go back.'],
      he: ['מסך השמות, בחירת התאריך והסידור הצוותי נשארים מסודרים גם כשחוזרים אחורה.'],
    },
  },
  {
    version: '0.16.0',
    date: '2026-12-26',
    text: {
      en: ['Add to a calendar: pick shared free times and schedules, and get one calendar file.'],
      he: ['הוספה ליומן: בוחרים זמנים פנויים משותפים וסידורים, ומקבלים קובץ יומן אחד.'],
    },
  },
  {
    version: '0.15.0',
    date: '2026-12-25',
    text: {
      en: ['New colours: pink and yellow overlap in tomato. The letters are rounder.'],
      he: ['צבעים חדשים: ורוד וצהוב נפגשים באדום עגבנייה. גם האותיות עגולות יותר.'],
    },
  },
  {
    version: '0.14.0',
    date: '2026-12-25',
    text: {
      en: ['Everything moves with a little bounce.'],
      he: ['כל תנועה במסך קצת קפיצית.'],
    },
  },
  {
    version: '0.13.3',
    date: '2026-12-25',
    text: {
      en: ['In Safari, screenshots can be read without a connection.'],
      he: ['ב-Safari אפשר לקרוא צילומי מסך גם בלי חיבור לאינטרנט.'],
    },
  },
  {
    version: '0.13.2',
    date: '2026-12-25',
    text: {
      en: ['Overlap has its own icon on an iPhone’s home screen.'],
      he: ['ל-Overlap יש סמל משלה במסך הבית של iPhone.'],
    },
  },
  {
    version: '0.13.1',
    date: '2026-12-25',
    text: {
      en: ['Hebrew first names in a rota are no longer read as English letters.'],
      he: ['שמות פרטיים בעברית בסידור צוותי כבר לא נקראים כאותיות באנגלית.'],
    },
  },
  {
    version: '0.13.0',
    date: '2026-12-25',
    text: {
      en: ['Add everyone in a team rota from one screenshot.'],
      he: ['אפשר להוסיף את כולם מסידור צוותי בצילום מסך אחד.'],
    },
  },
  {
    version: '0.12.1',
    date: '2026-12-25',
    text: {
      en: [
        'The best time keeps up when the page stays open.',
        'Changes made in one tab are no longer lost when another tab saves.',
        'A shift longer than 16 hours asks you to check it.',
      ],
      he: [
        'הזמן הכי טוב מתעדכן גם כשהדף נשאר פתוח.',
        'שינויים בלשונית אחת כבר לא הולכים לאיבוד כששומרים באחרת.',
        'משמרת של יותר מ-16 שעות מסומנת לבדיקה.',
      ],
    },
  },
  {
    version: '0.12.0',
    date: '2026-12-25',
    text: {
      en: ['Softer movement when schedules and shifts open and close.'],
      he: ['תנועה רכה יותר כשסידורים ומשמרות נפתחים ונסגרים.'],
    },
  },
  {
    version: '0.11.0',
    date: '2026-12-25',
    text: {
      en: ['Times can be typed or picked from a list, and dates open a small calendar.'],
      he: ['אפשר להקליד שעות או לבחור מרשימה, ולבחור תאריך בלוח שנה קטן.'],
    },
  },
  {
    version: '0.10.0',
    date: '2026-12-25',
    text: {
      en: ['On wide windows, the week sits beside the best times.'],
      he: ['בחלון רחב, השבוע מופיע לצד הזמנים הכי טובים.'],
    },
  },
  {
    version: '0.9.1',
    date: '2026-12-25',
    text: {
      en: ['When a screenshot can’t be read, you can try another one or type the hours in.'],
      he: ['כשאי אפשר לקרוא צילום מסך, אפשר לנסות אחר או להקליד את השעות.'],
    },
  },
  {
    version: '0.9.0',
    date: '2026-12-25',
    text: {
      en: ['Overlap works without a connection after the first visit.'],
      he: ['אחרי הביקור הראשון, Overlap עובדת גם בלי חיבור לאינטרנט.'],
    },
  },
  {
    version: '0.8.0',
    date: '2026-12-25',
    text: {
      en: ['Overlap in Hebrew, right to left.'],
      he: ['Overlap בעברית, מימין לשמאל.'],
    },
  },
  {
    version: '0.7.0',
    date: '2026-12-25',
    text: {
      en: ['Cancel asks before discarding changes.', 'Delete one person’s schedule, or everything on the device.'],
      he: ['לפני שיוצאים בלי לשמור, מופיעה שאלה.', 'אפשר למחוק סידור של אדם אחד, או את כל מה שנשמר במכשיר.'],
    },
  },
  {
    version: '0.6.0',
    date: '2026-12-25',
    text: {
      en: ['Add a screenshot of a calendar.'],
      he: ['אפשר להוסיף צילום מסך של יומן.'],
    },
  },
  {
    version: '0.5.0',
    date: '2026-12-25',
    text: {
      en: ['Add a calendar file from Google, Apple or Outlook.'],
      he: ['אפשר להוסיף קובץ יומן מ-Google, מ-Apple או מ-Outlook.'],
    },
  },
  {
    version: '0.4.0',
    date: '2026-12-25',
    text: {
      en: ['A new screenshot adds to a schedule, or replaces it if you choose.'],
      he: ['צילום מסך חדש מתווסף לסידור, או מחליף אותו לפי הבחירה.'],
    },
  },
  {
    version: '0.3.0',
    date: '2026-12-25',
    text: {
      en: ['Up to six people, with a week that shows how many are free.', 'When a time suits everyone but one, it’s listed too.'],
      he: ['עד שישה אנשים, ושבוע שמראה כמה מהם פנויים.', 'גם זמן שמתאים לכולם חוץ מאחד מופיע ברשימה.'],
    },
  },
  {
    version: '0.2.0',
    date: '2026-12-25',
    text: {
      en: ['Every week in a screenshot is kept, with arrows to move between weeks.'],
      he: ['כל השבועות בצילום המסך נשמרים, ועוברים ביניהם בחצים.'],
    },
  },
  {
    version: '0.1.1',
    date: '2026-12-25',
    text: {
      en: ['A day whose hours couldn’t be read is marked and never suggested.'],
      he: ['יום שאי אפשר היה לקרוא את השעות שלו מסומן, ולא מוצע אף פעם.'],
    },
  },
  {
    version: '0.1.0',
    date: '2026-12-25',
    text: {
      en: ['First version: add two work schedules and see when you’re both free.'],
      he: ['גרסה ראשונה: מוסיפים שני סידורי עבודה ורואים מתי שניכם פנויים.'],
    },
  },
]

export const newest = news[0]!.version

/** Whether there is anything since the version whose news was last opened. Without one, it never was. */
export function isUnseen(seen: string | undefined): boolean {
  // Any other version counts as older: going back to an earlier one only happens after a faulty release.
  return seen !== newest
}
