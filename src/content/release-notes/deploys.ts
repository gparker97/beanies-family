/**
 * Per-deploy release notes — the steady stream of brief "what's new" entries
 * authored at deploy time. The deploy skills prepend to this array on a Vue
 * deploy (see `scripts/deploy/release-note-guide.md`); the registry (`index.ts`)
 * merges them with the curated monthly releases and sorts newest-first.
 *
 * Most entries are a one-line `summary` (+ `month` as the display date). A
 * significant deploy sets `spotlight: true` so it auto-opens the drawer once;
 * minor ones just badge the bell.
 *
 * PUBLIC CONTENT: the repo is public and this ships in the JS bundle, so every
 * message here is effectively public. Keep them user-facing and benefit-framed;
 * NEVER name security-fix specifics or internals — a security deploy gets a
 * generic line. The granular record lives in `CHANGELOG.md`.
 */
import type { ReleaseNote } from './index';

export const DEPLOY_NOTES: ReleaseNote[] = [
  {
    version: '2026.12.14',
    date: '2026-12-14',
    month: '14 december 2026',
    summary: {
      en: 'Repeating events that were split into a second copy in Google Calendar are now tidied up automatically.',
      beanie:
        'repeating events that were split into a second copy in google calendar are now tidied up automatically.',
    },
  },
  {
    version: '2026.12.12',
    date: '2026-12-12',
    month: '12 december 2026',
    summary: {
      en: 'Clearer plan and magic beans details, plus tidy-ups for a few rare saving edge cases.',
      beanie:
        'clearer plan and magic beans details, plus tidy-ups for a few rare saving edge cases.',
    },
  },
  {
    version: '2026.12.10',
    date: '2026-12-10',
    month: '10 december 2026',
    summary: {
      en: 'Who Owns What is now hidden from children unless a grown-up turns it on.',
      beanie: 'who owns what is now hidden from children unless a grown-up turns it on.',
    },
    features: [
      {
        icon: '🃏',
        title: {
          en: 'Who Owns What Is for Grown-Ups First',
          beanie: 'who owns what is for grown-ups first',
        },
        description: {
          en: 'Children no longer see Who Owns What or its cards by default. A grown-up can turn it on for each child, and skipped cards stay hidden from children either way.',
          beanie:
            'children no longer see who owns what or its cards by default. a grown-up can turn it on for each child, and skipped cards stay hidden from children either way.',
        },
      },
      {
        icon: '🔑',
        title: { en: 'Permissions Are Easier to Find', beanie: 'permissions are easier to find' },
        description: {
          en: 'What each bean can see and do is now always visible when editing them, and on their own page.',
          beanie:
            'what each bean can see and do is now always visible when editing them, and on their own page.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.12.09',
    date: '2026-12-09',
    month: '9 december 2026',
    spotlight: true,
    summary: {
      en: 'Apple Calendar events can now be imported straight from an iPhone or iPad.',
      beanie: 'apple calendar events can now be imported straight from an iphone or ipad.',
    },
    features: [
      {
        icon: '📱',
        title: { en: 'Import from Apple Calendar', beanie: 'import from apple calendar' },
        description: {
          en: 'Events from the calendars on an iPhone or iPad can now be brought in with one tap of Allow, with no file to export. Everything is shown for review before it is saved, and nothing in Apple Calendar is changed.',
          beanie:
            'events from the calendars on an iphone or ipad can now be brought in with one tap of allow, with no file to export. everything is shown for review before it is saved, and nothing in apple calendar is changed.',
        },
        tryItRoute: '/settings',
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.12.06',
    date: '2026-12-06',
    month: '6 december 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.12.04',
    date: '2026-12-04',
    month: '4 december 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.12.03',
    date: '2026-12-03',
    month: '3 december 2026',
    spotlight: true,
    summary: {
      en: 'Events can now be imported from another calendar app.',
      beanie: 'events can now be imported from another calendar app.',
    },
    features: [
      {
        icon: '📥',
        title: { en: 'Import a calendar file', beanie: 'import a calendar file' },
        description: {
          en: 'Events from Apple Calendar, Google Calendar, Outlook and other apps can now be brought in from an exported calendar file (.ics). Everything is shown for review before it is saved, past events included, and an import can be removed later.',
          beanie:
            'events from apple calendar, google calendar, outlook and other apps can now be brought in from an exported calendar file (.ics). everything is shown for review before it is saved, past events included, and an import can be removed later.',
        },
        tryItRoute: '/settings',
      },
      {
        icon: '🗓️',
        title: {
          en: 'One Calendars area in Settings',
          beanie: 'one calendars area in settings',
        },
        description: {
          en: 'Connecting a calendar and importing events are now in one place, Settings > Calendars. These actions are for family members who can manage the pod.',
          beanie:
            'connecting a calendar and importing events are now in one place, settings > calendars. these actions are for family members who can manage the pod.',
        },
      },
      {
        icon: '🛠️',
        title: { en: 'Also new', beanie: 'also new' },
        description: {
          en: 'Phone numbers and email addresses on contacts can now be tapped to call or write, and the notice about an updated family file is now one short message with one button.',
          beanie:
            'phone numbers and email addresses on contacts can now be tapped to call or write, and the notice about an updated family file is now one short message with one button.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.11.27',
    date: '2026-11-27',
    month: '27 november 2026',
    summary: {
      en: 'Travel plans now tell the family at home when someone is landing.',
      beanie: 'travel plans now tell the family at home when someone is landing.',
    },
    features: [
      {
        icon: '🛬',
        title: { en: 'Family flight arrivals', beanie: 'family flight arrivals' },
        description: {
          en: 'When someone is flying home, everyone else sees when they land in the daily briefing, with the airport and terminal, and gets a reminder before landing. The switch and timing are in Settings > Reminders.',
          beanie:
            'when someone is flying home, everyone else sees when they land in the daily briefing, with the airport and terminal, and gets a reminder before landing. the switch and timing are in settings > reminders.',
        },
        tryItRoute: '/settings',
      },
      {
        icon: '🛫',
        title: { en: 'Both terminals on a flight', beanie: 'both terminals on a flight' },
        description: {
          en: 'A flight now shows its departure terminal and its arrival terminal, each under its own airport.',
          beanie:
            'a flight now shows its departure terminal and its arrival terminal, each under its own airport.',
        },
        tryItRoute: '/travel',
      },
      {
        icon: '🛠️',
        title: { en: 'Fixes', beanie: 'fixes' },
        description: {
          en: 'A delayed flight is now checked until it lands. Fixed a notification bell item not opening on the first tap, and small text in Settings.',
          beanie:
            'a delayed flight is now checked until it lands. fixed a notification bell item not opening on the first tap, and small text in settings.',
        },
      },
    ],
  },
  {
    version: '2026.11.23',
    date: '2026-11-23',
    month: '23 november 2026',
    spotlight: true,
    summary: {
      en: 'Any Google calendar can now be added as view only.',
      beanie: 'any google calendar can now be added as view only.',
    },
    features: [
      {
        icon: '👀',
        title: { en: 'View only calendars', beanie: 'view only calendars' },
        description: {
          en: "Any Google calendar can now be added as view only in Settings: one that is shared with you, like a grandparent's, or one you can sign in to, like a work calendar. Its events show next to your family's plans. Nothing on it is ever changed. The phone apps get it with their next update.",
          beanie:
            "any google calendar can now be added as view only in settings: one that is shared with you, like a grandparent's, or one you can sign in to, like a work calendar. its events show next to your family's plans. nothing on it is ever changed. the phone apps get it with their next update.",
        },
        tryItRoute: '/settings',
      },
      {
        icon: '🛠️',
        title: { en: 'Small fixes', beanie: 'small fixes' },
        description: {
          en: 'The weekly reward is now always named on the Beanie Wall, tall photos fit the photo viewer, and pinch zoom is blocked in the phone and tablet apps.',
          beanie:
            'the weekly reward is now always named on the beanie wall, tall photos fit the photo viewer, and pinch zoom is blocked in the phone and tablet apps.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.11.19',
    date: '2026-11-19',
    month: '19 november 2026',
    spotlight: true,
    summary: {
      en: 'Address suggestions and Join Call links are here.',
      beanie: 'address suggestions and join call links are here.',
    },
    features: [
      {
        icon: '📍',
        title: { en: 'Address suggestions', beanie: 'address suggestions' },
        description: {
          en: 'Location and address fields now suggest places from Google Maps as you type, keep the unit or room you typed, and open the exact place on the map. A pod manager can turn it off in Settings.',
          beanie:
            'location and address fields now suggest places from google maps as you type, keep the unit or room you typed, and open the exact place on the map. a pod manager can turn it off in settings.',
        },
      },
      {
        icon: '📹',
        title: { en: 'Join Call from the calendar', beanie: 'join call from the calendar' },
        description: {
          en: "A video call link in an activity's location now shows as Join Call, in the planner, on the Beanie Wall and in reminders. A link read from an invitation by magic beans is placed there too.",
          beanie:
            "a video call link in an activity's location now shows as join call, in the planner, on the beanie wall and in reminders. a link read from an invitation by magic beans is placed there too.",
        },
      },
      {
        icon: '🏷️',
        title: { en: 'Categories picked for you', beanie: 'categories picked for you' },
        description: {
          en: 'The category is now picked from what is typed on a new activity or transaction, with Change one tap away. Category pickers can also be searched.',
          beanie:
            'the category is now picked from what is typed on a new activity or transaction, with change one tap away. category pickers can also be searched.',
        },
      },
      {
        icon: '⭐',
        title: { en: 'Stars on the Beanie Wall', beanie: 'stars on the beanie wall' },
        description: {
          en: "Tapping a child's face on the wall Choreboard now shows their stars and rewards, and reaching the weekly reward is celebrated. Scrapbook photos can be tapped to see them bigger.",
          beanie:
            "tapping a child's face on the wall choreboard now shows their stars and rewards, and reaching the weekly reward is celebrated. scrapbook photos can be tapped to see them bigger.",
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.11.17',
    date: '2026-11-17',
    month: '17 november 2026',
    summary: {
      en: 'Stars and Rewards are now on the Choreboard.',
      beanie: 'stars and rewards are now on the choreboard.',
    },
    features: [
      {
        icon: '⭐',
        title: { en: 'Stars and Rewards', beanie: 'stars and rewards' },
        description: {
          en: "Chores can now earn stars toward a weekly reward and special rewards like a trip or a movie night. It stays off until a grown-up turns it on in the Choreboard's Rewards view.",
          beanie:
            "chores can now earn stars toward a weekly reward and special rewards like a trip or a movie night. it stays off until a grown-up turns it on in the choreboard's rewards view.",
        },
        tryItRoute: '/choreboard?view=rewards',
      },
      {
        icon: '📊',
        title: { en: 'Star Report', beanie: 'star report' },
        description: {
          en: "Each child's week is now shown in one place: chores done, stars earned, bonus stars and progress toward special rewards.",
          beanie:
            "each child's week is now shown in one place: chores done, stars earned, bonus stars and progress toward special rewards.",
        },
      },
      {
        icon: '✈️',
        title: { en: 'Clearer trip titles', beanie: 'clearer trip titles' },
        description: {
          en: 'Flights and other trip segments are now titled from their details everywhere they appear, and a title can be typed in the segment editor.',
          beanie:
            'flights and other trip segments are now titled from their details everywhere they appear, and a title can be typed in the segment editor.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.11.15',
    date: '2026-11-15',
    month: '15 november 2026',
    summary: {
      en: "The app opens faster, and the beanie wall's Lists board is easier to read.",
      beanie: "the app opens faster, and the beanie wall's lists board is easier to read.",
    },
  },
  {
    version: '2026.11.14',
    date: '2026-11-14',
    month: '14 november 2026',
    spotlight: true,
    summary: {
      en: "The Choreboard is here: chores by time of day, with a celebration when they're done.",
      beanie:
        "the choreboard is here: chores by time of day, with a celebration when they're done.",
    },
    features: [
      {
        icon: '🧹',
        title: { en: 'The Choreboard', beanie: 'the choreboard' },
        description: {
          en: 'Each bean gets their own chores for the morning, afternoon and evening, and finishing a time of day sets off a celebration. Every day starts fresh, with nothing to reset. The phone apps get it with their next update.',
          beanie:
            'each bean gets their own chores for the morning, afternoon and evening, and finishing a time of day sets off a celebration. every day starts fresh, with nothing to reset. the phone apps get it with their next update.',
        },
        tryItRoute: '/choreboard',
      },
      {
        icon: '⭐',
        title: { en: 'Chores Done and This Week', beanie: 'chores done and this week' },
        description: {
          en: "See how everyone's week went at a glance, day by day.",
          beanie: "see how everyone's week went at a glance, day by day.",
        },
      },
      {
        icon: '🖼️',
        title: {
          en: 'On the wall and in your briefing',
          beanie: 'on the wall and in your briefing',
        },
        description: {
          en: 'Chores have their own view on the beanie wall, and the daily briefing shows who still has chores to do.',
          beanie:
            'chores have their own view on the beanie wall, and the daily briefing shows who still has chores to do.',
        },
      },
      {
        icon: '📝',
        title: { en: 'Lists that work like to-dos', beanie: 'lists that work like to-dos' },
        description: {
          en: 'A list can now belong to several people, carry a due date, and show up only when it is needed.',
          beanie:
            'a list can now belong to several people, carry a due date, and show up only when it is needed.',
        },
      },
      {
        icon: '✈️',
        title: { en: 'Follow a flight live', beanie: 'follow a flight live' },
        description: {
          en: 'Around the day of travel, a flight number in a travel plan can be tapped to follow the flight on FlightAware.',
          beanie:
            'around the day of travel, a flight number in a travel plan can be tapped to follow the flight on flightaware.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.11.12',
    date: '2026-11-12',
    month: '12 november 2026',
    spotlight: true,
    summary: {
      en: "Your family's photos now light up the beanie wall, along with a round of wall fixes.",
      beanie:
        "your family's photos now light up the beanie wall, along with a round of wall fixes.",
    },
    features: [
      {
        icon: '🖼️',
        title: {
          en: 'A photo slideshow for the beanie wall',
          beanie: 'a photo slideshow for the beanie wall',
        },
        description: {
          en: "The sleeping wall can now show your family's photos: milestones, beans and recipe dishes, around the clock or full screen, at the speed and brightness you choose.",
          beanie:
            "the sleeping wall can now show your family's photos: milestones, beans and recipe dishes, around the clock or full screen, at the speed and brightness you choose.",
        },
      },
      {
        icon: '📖',
        title: { en: 'The scrapbook, on the wall', beanie: 'the scrapbook, on the wall' },
        description: {
          en: "Tapping a bean's face on the wall now opens the family scrapbook to read, even while the wall is locked. The Scrapbook page also has a new Timeline view.",
          beanie:
            "tapping a bean's face on the wall now opens the family scrapbook to read, even while the wall is locked. the scrapbook page also has a new timeline view.",
        },
      },
      {
        icon: '🧱',
        title: { en: 'A tidier beanie wall', beanie: 'a tidier beanie wall' },
        description: {
          en: 'Wall drawers now open taller, trip chips sit in the title row, and a wall setting that sometimes did not save is fixed.',
          beanie:
            'wall drawers now open taller, trip chips sit in the title row, and a wall setting that sometimes did not save is fixed.',
        },
      },
      {
        icon: '✈️',
        title: {
          en: 'Live flight checks, value by value',
          beanie: 'live flight checks, value by value',
        },
        description: {
          en: 'Flight times and airports now carry a green live tick when they match the airline, and a new Check Now link asks the airline again.',
          beanie:
            'flight times and airports now carry a green live tick when they match the airline, and a new check now link asks the airline again.',
        },
      },
      {
        icon: '🌱',
        title: { en: 'Lighter family files', beanie: 'lighter family files' },
        description: {
          en: 'Under the hood, family .beanpod files are now kept smaller and quicker to open as they grow.',
          beanie:
            'under the hood, family .beanpod files are now kept smaller and quicker to open as they grow.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.11.11',
    date: '2026-11-11',
    month: '11 november 2026',
    spotlight: true,
    summary: {
      en: 'To-dos now show up when you want them to, and your widget can be all about them.',
      beanie: 'to-dos now show up when you want them to, and your widget can be all about them.',
    },
    features: [
      {
        icon: '🗓️',
        title: { en: 'Choose when a to-do shows', beanie: 'choose when a to-do shows' },
        description: {
          en: 'A to-do with a due date is now shown every day on the daily briefing, the Nook and your widgets until it is done. A new Show From date lets one stay out of sight until the day it should start showing, and a repeating to-do can be shown a chosen number of days before each due date.',
          beanie:
            'a to-do with a due date is now shown every day on the daily briefing, the nook and your widgets until it is done. a new show from date lets one stay out of sight until the day it should start showing, and a repeating to-do can be shown a chosen number of days before each due date.',
        },
        tryItRoute: '/todo',
      },
      {
        icon: '📋',
        title: { en: 'A tidier To-Dos page', beanie: 'a tidier to-dos page' },
        description: {
          en: 'Open to-dos are now grouped into Overdue, Due Today, Coming Up and Not Showing Yet, so what needs doing first is at the top.',
          beanie:
            'open to-dos are now grouped into overdue, due today, coming up and not showing yet, so what needs doing first is at the top.',
        },
      },
      {
        icon: '📱',
        title: { en: 'One family view on your widgets', beanie: 'one family view on your widgets' },
        description: {
          en: 'Phone widgets now show a single family view, with no My Day or Our Day choice to make. The lock screen still shows your own events.',
          beanie:
            'phone widgets now show a single family view, with no my day or our day choice to make. the lock screen still shows your own events.',
        },
      },
      {
        icon: '⚡',
        title: { en: 'Dates save in one tap', beanie: 'dates save in one tap' },
        description: {
          en: "A date picked in a to-do's or a transaction's details is now saved right away, with no extra tick to tap.",
          beanie:
            "a date picked in a to-do's or a transaction's details is now saved right away, with no extra tick to tap.",
        },
      },
      {
        icon: '📱',
        title: { en: 'A To-dos focus for your widget', beanie: 'a to-dos focus for your widget' },
        description: {
          en: "A widget's Focus can now be set to To-dos. It fills with your to-dos from the top, grouped into overdue, due today and coming up, on every size. Upcoming events and tonight's meal can be added as extras.",
          beanie:
            "a widget's focus can now be set to to-dos. it fills with your to-dos from the top, grouped into overdue, due today and coming up, on every size. upcoming events and tonight's meal can be added as extras.",
        },
      },
      {
        icon: '🔎',
        title: { en: 'Automatic text size', beanie: 'automatic text size' },
        description: {
          en: 'With the To-dos focus on a medium or large widget, a short list is now shown in bigger text, so it is easier to read at a glance.',
          beanie:
            'with the to-dos focus on a medium or large widget, a short list is now shown in bigger text, so it is easier to read at a glance.',
        },
      },
      {
        icon: '🧳',
        title: {
          en: 'Every upcoming trip on the beanie wall',
          beanie: 'every upcoming trip on the beanie wall',
        },
        description: {
          en: "The wall's trip drawer now lists every upcoming trip, so you can tap between them.",
          beanie:
            "the wall's trip drawer now lists every upcoming trip, so you can tap between them.",
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.11.10',
    date: '2026-11-10',
    month: '10 november 2026',
    spotlight: true,
    summary: {
      en: 'Flight changes now reach your phone, even when the app is closed.',
      beanie: 'flight changes now reach your phone, even when the app is closed.',
    },
    features: [
      {
        icon: '✈️',
        title: { en: 'Flight changes find you', beanie: 'flight changes find you' },
        description: {
          en: 'When an airline moves a flight in your travel plans to a new time, day or terminal, or cancels it, a notification is sent to your iPhone or Android phone even while the app is closed. The plan is updated the next time the app is opened. Included with magic beans, and on during the free trial.',
          beanie:
            'when an airline moves a flight in your travel plans to a new time, day or terminal, or cancels it, a notification is sent to your iphone or android phone even while the app is closed. the plan is updated the next time the app is opened. included with magic beans, and on during the free trial.',
        },
        tryItRoute: '/travel',
      },
      {
        icon: '🔒',
        title: { en: 'Your trip stays yours', beanie: 'your trip stays yours' },
        description: {
          en: 'To send that notification, only the flight number, the date and a push address for your phone are kept on the beanies.family server, and only until the flight has landed. Names, trips and bookings never leave your family file.',
          beanie:
            'to send that notification, only the flight number, the date and a push address for your phone are kept on the beanies.family server, and only until the flight has landed. names, trips and bookings never leave your family file.',
        },
      },
    ],
  },
  {
    version: '2026.11.05',
    date: '2026-11-05',
    month: '5 november 2026',
    spotlight: true,
    summary: {
      en: 'Drag and drop is here, and the whole month fits on your phone.',
      beanie: 'drag and drop is here, and the whole month fits on your phone.',
    },
    features: [
      {
        icon: '🖐️',
        title: { en: 'Drag and drop', beanie: 'drag and drop' },
        description: {
          en: 'Move an activity by dragging it to another day on the Month view, or to a new day and time on Week and Day. Pull its bottom edge to make it longer or shorter. Repeating activities ask which sessions to move, and Undo is one tap away.',
          beanie:
            'move an activity by dragging it to another day on the month view, or to a new day and time on week and day. pull its bottom edge to make it longer or shorter. repeating activities ask which sessions to move, and undo is one tap away.',
        },
        tryItRoute: '/activities',
      },
      {
        icon: '📅',
        title: { en: 'The month at a glance', beanie: 'the month at a glance' },
        description: {
          en: 'On a phone, the new Grid view sits beside the day-by-day list and shows the whole month on one screen: faces, bars or titles for each day, pinch to switch, and tap a day to see its plans. On a computer, a Density menu fits the month to your screen.',
          beanie:
            'on a phone, the new grid view sits beside the day-by-day list and shows the whole month on one screen: faces, bars or titles for each day, pinch to switch, and tap a day to see its plans. on a computer, a density menu fits the month to your screen.',
        },
      },
      {
        icon: '💌',
        title: { en: 'Special days', beanie: 'special days' },
        description: {
          en: 'Birthdays, anniversaries and days to remember for family and friends outside your pod live under Occasions. Each one repeats every year, with a reminder on the day and a heads-up a week before.',
          beanie:
            'birthdays, anniversaries and days to remember for family and friends outside your pod live under special days. each one repeats every year, with a reminder on the day and a heads-up a week before.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.11.01',
    date: '2026-11-01',
    month: '1 november 2026',
    summary: {
      en: 'Special days have been added, thanks to beanie feedback.',
      beanie: 'special days have been added, thanks to beanie feedback.',
    },
    features: [
      {
        icon: '💌',
        title: { en: 'Special days', beanie: 'special days' },
        description: {
          en: "Birthdays, anniversaries and days to remember for family and friends outside your pod now live under Occasions. Each one repeats every year, with a reminder on the day and a heads-up a week before. Add the year to see who's turning 60.",
          beanie:
            "birthdays, anniversaries and days to remember for family and friends outside your pod now live under special days. each one repeats every year, with a reminder on the day and a heads-up a week before. add the year to see who's turning 60.",
        },
        tryItRoute: '/activities',
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.10.28',
    date: '2026-10-28',
    month: '28 october 2026',
    summary: {
      en: 'Repeating lists now show up on your Nook as due today on the day they reset.',
      beanie: 'repeating lists now show up on your nook as due today on the day they reset.',
    },
  },
  {
    version: '2026.10.24',
    date: '2026-10-24',
    month: '24 october 2026',
    summary: {
      en: 'Minor improvements and bug fixes.',
      beanie: 'minor improvements and bug fixes.',
    },
  },
  {
    version: '2026.10.20',
    date: '2026-10-20',
    month: '20 october 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.10.19',
    date: '2026-10-19',
    month: '19 october 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.10.18.2',
    date: '2026-10-18',
    month: '18 october 2026',
    summary: {
      en: 'Minor fixes and improvements to choosing a plan.',
      beanie: 'minor fixes and improvements to choosing a plan.',
    },
  },
  {
    version: '2026.10.18',
    date: '2026-10-18',
    month: '18 october 2026',
    spotlight: true,
    summary: {
      en: 'beanies.family v1 is here! Plans are now available from the website, and the weather has reached your home-screen widgets.',
      beanie:
        'beanies.family v1 is here! plans are now available from the website, and the weather has reached your home-screen widgets.',
    },
    features: [
      {
        icon: '🎉',
        title: { en: 'beanies.family v1 is here', beanie: 'beanies.family v1 is here' },
        description: {
          en: "Plans are now available from the website. Every family gets 90 days free, no card needed, and your family's data stays yours whatever you decide.",
          beanie:
            "plans are now available from the website. every family gets 90 days free, no card needed, and your family's data stays yours whatever you decide.",
        },
        tryItRoute: '/settings/plan',
        cta: {
          label: { en: 'Read the post', beanie: 'read the post' },
          href: 'https://beanies.family/blog/v1-is-here',
        },
      },
      {
        title: { en: 'Weather on your widgets', beanie: 'weather on your widgets' },
        description: {
          en: "Today's weather sits beside the date on your home-screen widgets, and the temperature on the iPhone lock screen, from the home town you set in Settings.",
          beanie:
            "today's weather sits beside the date on your home-screen widgets, and the temperature on the iphone lock screen, from the home town you set in settings.",
        },
      },
      {
        title: {
          en: 'Choose what the lock-screen circle shows',
          beanie: 'choose what the lock-screen circle shows',
        },
        description: {
          en: "The iPhone circle now shows what's next up, with a countdown through the last hour. Long-press it, Edit Widget, Show, to switch to your next handoff, to-dos left or things left.",
          beanie:
            "the iphone circle now shows what's next up, with a countdown through the last hour. long-press it, edit widget, show, to switch to your next handoff, to-dos left or things left.",
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.10.16',
    date: '2026-10-16',
    month: '16 october 2026',
    summary: {
      en: 'Weather is now on the beanie wall, its night screen and the Nook, plus other minor fixes and improvements.',
      beanie:
        'weather is now on the beanie wall, its night screen and the nook, plus other minor fixes and improvements.',
    },
    features: [
      {
        title: { en: 'Weather on the beanie wall', beanie: 'weather on the beanie wall' },
        description: {
          en: "Set your family's home town once in Settings, Region & Holidays, and today's weather with the next three days is shown on the beanie wall, its night screen and the Nook, so coats and umbrellas get decided at a glance. Only the town you type is used; your device's location is never read.",
          beanie:
            "set your family's home town once in settings, region & holidays, and today's weather with the next three days is shown on the beanie wall, its night screen and the nook, so coats and umbrellas get decided at a glance. only the town you type is used; your device's location is never read.",
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.10.14',
    date: '2026-10-14',
    month: '14 october 2026',
    summary: {
      en: 'Minor updates and bug fixes.',
      beanie: 'minor updates and bug fixes.',
    },
  },
  {
    version: '2026.10.13',
    date: '2026-10-13',
    month: '13 october 2026',
    spotlight: true,
    summary: {
      en: "Home-screen widgets are here on iPhone and Android: your family's day at a glance, plus other minor fixes and improvements.",
      beanie:
        "home-screen widgets are here on iphone and android: your family's day at a glance, plus other minor fixes and improvements.",
    },
    features: [
      {
        title: { en: 'Your day on your home screen', beanie: 'your day on your home screen' },
        description: {
          en: "A beanies widget can now be added to your phone's home screen, showing today's calendar with your to-dos and lists underneath, and one tap opens the right screen. Each widget can show my day or our day, which parts to include, a text size, and how much of your wallpaper shows through.",
          beanie:
            "a beanies widget can now be added to your phone's home screen, showing today's calendar with your to-dos and lists underneath, and one tap opens the right screen. each widget can show my day or our day, which parts to include, a text size, and how much of your wallpaper shows through.",
        },
      },
      {
        title: {
          en: 'Next up on the iPhone lock screen',
          beanie: 'next up on the iphone lock screen',
        },
        description: {
          en: 'On iPhone, a small widget can also sit on the lock screen, showing your next pick-up or the next thing on. Event titles can be hidden there in Settings, Reminders.',
          beanie:
            'on iphone, a small widget can also sit on the lock screen, showing your next pick-up or the next thing on. event titles can be hidden there in settings, reminders.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.10.10',
    date: '2026-10-10',
    month: '10 october 2026',
    summary: {
      en: 'To-dos can now repeat, Who Owns What cards can now carry reminders, and the Beanie Wall now switches to night mode on its own. The full plan is now called magic beans, plus other minor fixes and improvements.',
      beanie:
        'to-dos can now repeat, who owns what cards can now carry reminders, and the beanie wall now switches to night mode on its own. the full plan is now called magic beans, plus other minor fixes and improvements.',
    },
  },
  {
    version: '2026.10.08.1',
    date: '2026-10-08',
    month: '8 october 2026',
    summary: {
      en: 'Improvements to the onboarding process, plus other minor fixes and improvements.',
      beanie: 'improvements to the onboarding process, plus other minor fixes and improvements.',
    },
  },
  {
    version: '2026.10.08',
    date: '2026-10-08',
    month: '8 october 2026',
    spotlight: true,
    summary: {
      en: 'Tidying up the security corners on the way to v1: a round of small, long-standing issues around sign-in, permissions and the family file have been closed.',
      beanie:
        'tidying up the security corners on the way to v1: a round of small, long-standing issues around sign-in, permissions and the family file have been closed.',
    },
    features: [
      {
        icon: '\u{1F510}',
        title: {
          en: 'Stronger passphrases, quietly',
          beanie: 'stronger passphrases, quietly',
        },
        description: {
          en: 'Suggested family passphrases are now six words from a large public list, and a typed passphrase is checked for strength as you type. The way your password and passphrase lock the family file now records how it was made, so that protection can be strengthened over time without anyone having to do anything.',
          beanie:
            'suggested family passphrases are now six words from a large public list, and a typed passphrase is checked for strength as you type. the way your password and passphrase lock the family file now records how it was made, so that protection can be strengthened over time without anyone having to do anything.',
        },
      },
      {
        icon: '\u{1F46A}',
        title: {
          en: 'Permissions come from the family file',
          beanie: 'permissions come from the family file',
        },
        description: {
          en: "Fixed an edge case where, on a device that could not open its family file, a grown-up's permissions were taken from the saved sign-in instead. They now always come from the file itself, and a device that cannot open its file is offered the reconnect options instead.",
          beanie:
            "fixed an edge case where, on a device that could not open its family file, a grown-up's permissions were taken from the saved sign-in instead. they now always come from the file itself, and a device that cannot open its file is offered the reconnect options instead.",
        },
      },
      {
        icon: '\u{1F511}',
        title: { en: 'Your PIN, where it matters', beanie: 'your pin, where it matters' },
        description: {
          en: 'Deleting a family now always asks for your PIN, including when the family file is not loaded. Creating a magic link asks for it too, and only members who can manage the pod can create a link for someone else.',
          beanie:
            'deleting a family now always asks for your pin, including when the family file is not loaded. creating a magic link asks for it too, and only members who can manage the pod can create a link for someone else.',
        },
      },
      {
        icon: '\u{1F4C2}',
        title: { en: 'Keeping family files apart', beanie: 'keeping family files apart' },
        description: {
          en: "Patched a long-standing edge case where creating a new family while the app was still connected to another family's storage could write into the wrong file. The app now stops and asks where to keep the new family's file.",
          beanie:
            "patched a long-standing edge case where creating a new family while the app was still connected to another family's storage could write into the wrong file. the app now stops and asks where to keep the new family's file.",
        },
      },
      {
        icon: '\u{1F517}',
        title: { en: 'Safer links and quieter logs', beanie: 'safer links and quieter logs' },
        description: {
          en: 'A crafted sign-in link can no longer send you to another website, and invite codes are shortened before they reach the diagnostic logs, so a failed join never records the full code.',
          beanie:
            'a crafted sign-in link can no longer send you to another website, and invite codes are shortened before they reach the diagnostic logs, so a failed join never records the full code.',
        },
      },
      {
        icon: '\u{1F50E}',
        title: {
          en: 'A sweep of the security corners',
          beanie: 'a sweep of the security corners',
        },
        description: {
          en: 'As part of getting ready for v1, the sign-in, permission and recovery paths were reviewed and a number of small, pesky issues were tidied up along the way, including biometric unlock keys that could outlive the app on an iPhone. None of these changed how your family’s data is protected at its core; they close the small gaps around it, and none needed anything from you.',
          beanie:
            'as part of getting ready for v1, the sign-in, permission and recovery paths were reviewed and a number of small, pesky issues were tidied up along the way, including biometric unlock keys that could outlive the app on an iphone. none of these changed how your family’s data is protected at its core; they close the small gaps around it, and none needed anything from you.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.10.07',
    date: '2026-10-07',
    month: '7 october 2026',
    spotlight: true,
    summary: {
      en: 'Tidying up the edge cases on the way to v1: a round of robustness improvements to saving, syncing and the calendar.',
      beanie:
        'tidying up the edge cases on the way to v1: a round of robustness improvements to saving, syncing and the calendar.',
    },
    features: [
      {
        icon: '\u{1F4F6}',
        title: {
          en: 'Saving on a very slow connection',
          beanie: 'saving on a very slow connection',
        },
        description: {
          en: 'Fixed an edge case where a large family file on a weak mobile signal could run out of time mid-upload and show a "can\'t save" alarm. The save now waits and retries as "Waiting to Save", and bigger files get the time they need.',
          beanie:
            'fixed an edge case where a large family file on a weak mobile signal could run out of time mid-upload and show a "can\'t save" alarm. the save now waits and retries as "waiting to save", and bigger files get the time they need.',
        },
      },
      {
        icon: '\u{1F91D}',
        title: {
          en: 'The same item edited on two devices at once',
          beanie: 'the same item edited on two devices at once',
        },
        description: {
          en: 'Patched a longstanding edge case that applied when two people changed the same list, recipe, holiday vote, goal or loan between syncs: the later save could win over the earlier one. Both edits are now kept, and a form only writes the fields you changed.',
          beanie:
            'patched a longstanding edge case that applied when two people changed the same list, recipe, holiday vote, goal or loan between syncs: the later save could win over the earlier one. both edits are now kept, and a form only writes the fields you changed.',
        },
      },
      {
        icon: '\u{1F4B0}',
        title: {
          en: 'Balance adjustments from two devices',
          beanie: 'balance adjustments from two devices',
        },
        description: {
          en: 'In the rare case where two devices adjusted the same account, goal or loan before syncing, one adjustment could replace the other. They now add up.',
          beanie:
            'in the rare case where two devices adjusted the same account, goal or loan before syncing, one adjustment could replace the other. they now add up.',
        },
      },
      {
        icon: '\u{1F552}',
        title: {
          en: 'Calendar sync from a device abroad',
          beanie: 'calendar sync from a device abroad',
        },
        description: {
          en: "Fixed an edge case where a family member syncing from another time zone could shift Google Calendar events to their local time. Events are now written in the family's home time zone, which you can set in Settings, and any that were moved are put back.",
          beanie:
            "fixed an edge case where a family member syncing from another time zone could shift google calendar events to their local time. events are now written in the family's home time zone, which you can set in settings, and any that were moved are put back.",
        },
      },
      {
        icon: '\u{1F4C2}',
        title: {
          en: 'Small safeguards around the family file',
          beanie: 'small safeguards around the family file',
        },
        description: {
          en: 'A device on a much older version is now asked to update before it writes over a tidied-up family file, joining a family does one unhurried upload instead of two, and the "can\'t save locally" message now tells you why.',
          beanie:
            'a device on a much older version is now asked to update before it writes over a tidied-up family file, joining a family does one unhurried upload instead of two, and the "can\'t save locally" message now tells you why.',
        },
      },
      {
        icon: '\u{1F50E}',
        title: { en: 'A sweep of the save paths', beanie: 'a sweep of the save paths' },
        description: {
          en: 'As part of getting ready for v1, we reviewed how beanies saves, switches between families, restores from your file and attaches photos, and tidied up a number of corner cases along the way.',
          beanie:
            'as part of getting ready for v1, we reviewed how beanies saves, switches between families, restores from your file and attaches photos, and tidied up a number of corner cases along the way.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.10.05',
    date: '2026-10-05',
    month: '5 october 2026',
    summary: {
      en: 'Anything in your daily briefing can now be cleared once it is done, and the Android app no longer opens a blank browser page when it starts.',
      beanie:
        'anything in your daily briefing can now be cleared once it is done, and the android app no longer opens a blank browser page when it starts.',
    },
  },
  {
    version: '2026.10.04',
    date: '2026-10-04',
    month: '4 october 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.10.02',
    date: '2026-10-02',
    month: '2 october 2026',
    summary: {
      en: 'Magic beans is out of beta, the sidebar fits your screen, and the app now reads naturally in Chinese.',
      beanie:
        'magic beans is out of beta, the sidebar fits your screen, and the app now reads naturally in chinese.',
    },
    features: [
      {
        icon: '\u2728',
        title: { en: 'Magic beans, out of beta', beanie: 'magic beans, out of beta' },
        description: {
          en: 'Its settings now live on a Magic beans card in Settings: how documents are processed and whether to ask before reading a photo. No experimental switch needed.',
          beanie:
            'its settings now live on a magic beans card in settings: how documents are processed and whether to ask before reading a photo. no experimental switch needed.',
        },
      },
      {
        icon: '\u{1F4CB}',
        title: { en: 'A sidebar that fits your screen', beanie: 'a sidebar that fits your screen' },
        description: {
          en: 'Only the section you are in starts open; the other two fold to a strip of icons, still one tap away. Help and Discord sit on your profile card.',
          beanie:
            'only the section you are in starts open; the other two fold to a strip of icons, still one tap away. help and discord sit on your profile card.',
        },
      },
      {
        icon: '\u{1F6D2}',
        title: { en: 'A shopping list from any meal', beanie: 'a shopping list from any meal' },
        description: {
          en: 'Open a planned meal and tap Shopping List: the same checklist the cookbook uses, sized for who is eating that night.',
          beanie:
            'open a planned meal and tap shopping list: the same checklist the cookbook uses, sized for who is eating that night.',
        },
      },
      {
        icon: '\u{1F517}',
        title: {
          en: 'Share a magic link to your other device',
          beanie: 'share a magic link to your other device',
        },
        description: {
          en: 'The magic link panel has copy and share buttons, so a link made on your phone can go straight to your tablet or laptop.',
          beanie:
            'the magic link panel has copy and share buttons, so a link made on your phone can go straight to your tablet or laptop.',
        },
      },
      {
        icon: '\u{1F30F}',
        title: { en: 'Chinese that reads like Chinese', beanie: 'chinese that reads like chinese' },
        description: {
          en: 'Every string in the Chinese interface was rewritten by hand, so it reads like an app written in Chinese rather than a translation.',
          beanie:
            'every string in the chinese interface was rewritten by hand, so it reads like an app written in chinese rather than a translation.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.10.01',
    date: '2026-10-01',
    month: '1 october 2026',
    summary: {
      en: 'Edits from two devices now both survive the sync, and saving a form only writes what you changed.',
      beanie:
        'edits from two devices now both survive the sync, and saving a form only writes what you changed.',
    },
    features: [
      {
        icon: '\u{1F91D}',
        title: {
          en: 'Nothing lost when the pod merges',
          beanie: 'nothing lost when the pod merges',
        },
        description: {
          en: 'Tick a list on one phone while someone adds to it on another, attach photos to the same recipe, vote on the same holiday idea: after the sync, both sides keep their changes.',
          beanie:
            'tick a list on one phone while someone adds to it on another, attach photos to the same recipe, vote on the same holiday idea: after the sync, both sides keep their changes.',
        },
      },
      {
        icon: '\u270F\uFE0F',
        title: {
          en: 'Forms save only what you changed',
          beanie: 'forms save only what you changed',
        },
        description: {
          en: 'Renaming an account, a goal or a family member no longer rewrites every other field, so an edit made on another device is never undone by an unrelated save.',
          beanie:
            'renaming an account, a goal or a family member no longer rewrites every other field, so an edit made on another device is never undone by an unrelated save.',
        },
      },
      {
        icon: '\u{1F331}',
        title: { en: 'Your beanies Plan, in Settings', beanie: 'your beanies plan, in settings' },
        description: {
          en: 'Settings now shows your plan. Every family is on the free beta today; nothing is charged and nothing changes until v1.',
          beanie:
            'settings now shows your plan. every family is on the free beta today; nothing is charged and nothing changes until v1.',
        },
        tryItRoute: '/settings',
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.09.30.2',
    date: '2026-09-30',
    month: '30 september 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.09.30',
    date: '2026-09-30',
    month: '30 september 2026',
    summary: {
      en: 'The Meal Planner can now make one shopping list for the whole week.',
      beanie: 'the meal planner can now make one shopping list for the whole week.',
    },
    features: [
      {
        icon: '\u{1F6D2}',
        title: { en: 'A shopping list for the week', beanie: 'a shopping list for the week' },
        description: {
          en: 'One list for the week, one section per recipe, with a Cook \u00D7N marker so you know how many lots to buy. Things you need for more than one meal go on one line, and \u2728 Find Duplicates (free) catches the ones written differently.',
          beanie:
            'one list for the week, one section per recipe, with a cook \u00D7n marker so you know how many lots to buy. things you need for more than one meal go on one line, and \u2728 find duplicates (free) catches the ones written differently.',
        },
        tryItRoute: '/meal-planner',
      },
      {
        icon: '\u{1F37D}\uFE0F',
        title: { en: 'Ingredients in the meal drawer', beanie: 'ingredients in the meal drawer' },
        description: {
          en: 'Open a planned meal to see its ingredients and add them to a shopping list, without going to the cookbook.',
          beanie:
            'open a planned meal to see its ingredients and add them to a shopping list, without going to the cookbook.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.09.29',
    date: '2026-09-29',
    month: '29 september 2026',
    spotlight: true,
    summary: {
      en: 'Magic beans now finds your to-dos, and every activity keeps its own to-dos and lists.',
      beanie:
        'magic beans now finds your to-dos, and every activity keeps its own to-dos and lists.',
    },
    features: [
      {
        icon: '\u2728',
        title: { en: 'Magic beans finds to-dos', beanie: 'magic beans finds to-dos' },
        description: {
          en: "Just type 'remind me to walk the dog on Fri at 10am' and magic beans turns it into a to-do, time and all. Share a school letter and 'return the signed slip by Friday' becomes a to-do for the right person with a sensible date. One note can add the activity and its to-dos together, and reading it again won't add them twice.",
          beanie:
            "just type 'remind me to walk the dog on fri at 10am' and magic beans turns it into a to-do, time and all. share a school letter and 'return the signed slip by friday' becomes a to-do for the right person with a sensible date. one note can add the activity and its to-dos together, and reading it again won't add them twice.",
        },
        tryItRoute: '/todo',
      },
      {
        title: {
          en: 'To-dos and lists live with the activity',
          beanie: 'to-dos and lists live with the activity',
        },
        description: {
          en: 'Open any activity to see its to-dos, tick them off, or add one in a single line. Start a list for it too, blank or from a template. On a repeating activity, what you add belongs to that session.',
          beanie:
            'open any activity to see its to-dos, tick them off, or add one in a single line. start a list for it too, blank or from a template. on a repeating activity, what you add belongs to that session.',
        },
        tryItRoute: '/activities',
      },
      {
        title: { en: 'Plus', beanie: 'plus' },
        description: {
          en: 'Minor bug fixes and improvements.',
          beanie: 'minor bug fixes and improvements.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.09.28',
    date: '2026-09-28',
    month: '28 september 2026',
    spotlight: true,
    summary: {
      en: 'Who Owns What is here, in beta: a deck of household cards that shows who looks after what.',
      beanie:
        'who owns what is here, in beta: a deck of household cards that shows who looks after what.',
    },
    features: [
      {
        icon: '\u{1F0CF}',
        title: { en: 'Who Owns What (beta)', beanie: 'who owns what (beta)' },
        description: {
          en: 'Find it in The Treehouse. About 80 cards cover the jobs that keep a family running, from cooking dinner to date nights. Keep or skip each one, hand it to someone in one tap, split it by child or by place, and re-deal it whenever life changes. It is still in beta, so tell us what works and what does not.',
          beanie:
            'find it in the treehouse. about 80 cards cover the jobs that keep a family running, from cooking dinner to date nights. keep or skip each one, hand it to someone in one tap, split it by child or by place, and re-deal it whenever life changes. it is still in beta, so tell us what works and what does not.',
        },
        tryItRoute: '/who-owns-what',
      },
      {
        title: { en: 'Family check-ins', beanie: 'family check-ins' },
        description: {
          en: "Every few weeks the cards worth talking about come up. Mark each one No Issues, We've Talked or Save for Next Time, and deal any card nobody holds yet.",
          beanie:
            "every few weeks the cards worth talking about come up. mark each one no issues, we've talked or save for next time, and deal any card nobody holds yet.",
        },
      },
      {
        title: { en: 'The card in hand', beanie: 'the card in hand' },
        description: {
          en: 'Cards have their own illustrations, and opening one shows the card with its full history. The desktop board fills the screen, and the deck prints as a fridge sheet.',
          beanie:
            'cards have their own illustrations, and opening one shows the card with its full history. the desktop board fills the screen, and the deck prints as a fridge sheet.',
        },
      },
      {
        title: { en: 'The Bean Pod in the sidebar', beanie: 'the bean pod in the sidebar' },
        description: {
          en: 'Meet the Beans, the Scrapbook, Milestones, the Cookbook, Care & Safety and Emergency Contacts are now one click away.',
          beanie:
            'meet the beans, the scrapbook, milestones, the cookbook, care & safety and emergency contacts are now one click away.',
        },
      },
      {
        title: { en: 'Also new', beanie: 'also new' },
        description: {
          en: 'All-day activities that repeat can now last several days, overnight events show on the next morning too, and several calendar layout fixes.',
          beanie:
            'all-day activities that repeat can now last several days, overnight events show on the next morning too, and several calendar layout fixes.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.09.25',
    date: '2026-09-25',
    month: '25 september 2026',
    spotlight: true,
    summary: {
      en: 'Magic beans can now read your bank statements.',
      beanie: 'magic beans can now read your bank statements.',
    },
    features: [
      {
        icon: '\u{1F3E6}',
        title: { en: 'Import a bank statement', beanie: 'import a bank statement' },
        description: {
          en: 'Hand magic beans a statement as a PDF, a photo, a CSV or pasted text, and beanies lists every transaction for you to check before anything is added. It spots the ones already in beanies and flags possible duplicates, so nothing is counted twice.',
          beanie:
            'hand magic beans a statement as a pdf, a photo, a csv or pasted text, and beanies lists every transaction for you to check before anything is added. it spots the ones already in beanies and flags possible duplicates, so nothing is counted twice.',
        },
        tryItRoute: '/transactions',
      },
      {
        title: { en: 'Tell magic beans what it is', beanie: 'tell magic beans what it is' },
        description: {
          en: "Tap a tile to say what you're sharing, and each page picks its own for you.",
          beanie: "tap a tile to say what you're sharing, and each page picks its own for you.",
        },
      },
      {
        title: { en: "Save tells you what's missing", beanie: "save tells you what's missing" },
        description: {
          en: 'Every drawer now shows what still needs filling in before you save.',
          beanie: 'every drawer now shows what still needs filling in before you save.',
        },
      },
      {
        title: { en: 'Manage your recovery kits', beanie: 'manage your recovery kits' },
        description: {
          en: "See every recovery kit you've made and cancel any you no longer trust.",
          beanie: "see every recovery kit you've made and cancel any you no longer trust.",
        },
      },
      {
        title: { en: 'Also new', beanie: 'also new' },
        description: {
          en: 'An Interest income category, helpful hints in your daily briefing, and Import a statement now comes first on Budgets.',
          beanie:
            'an interest income category, helpful hints in your daily briefing, and import a statement now comes first on budgets.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.09.24',
    date: '2026-09-24',
    month: '24 september 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.09.23.2',
    date: '2026-09-23',
    month: '23 september 2026',
    spotlight: true,
    summary: {
      en: 'Signing in is smoother than ever.',
      beanie: 'signing in is smoother than ever.',
    },
    features: [
      {
        icon: '\u{1F510}',
        title: { en: 'Smoother sign-in, everywhere', beanie: 'smoother sign-in, everywhere' },
        description: {
          en: "Sign in on a new device by scanning a code from one you're already using, then approve it in one step with your passkey or PIN. beanies links open straight in the app, and your PIN works everywhere a password used to.",
          beanie:
            "sign in on a new device by scanning a code from one you're already using, then approve it in one step with your passkey or pin. beanies links open straight in the app, and your pin works everywhere a password used to.",
        },
      },
      {
        title: { en: 'Security improvements', beanie: 'security improvements' },
        description: {
          en: "When you remove someone from your family, their access to your family's data goes with them.",
          beanie:
            "when you remove someone from your family, their access to your family's data goes with them.",
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.09.23',
    date: '2026-09-23',
    month: '23 september 2026',
    summary: {
      en: 'beanies links now open straight in the app, and your PIN works everywhere a password used to be asked for.',
      beanie:
        'beanies links now open straight in the app, and your pin works everywhere a password used to be asked for.',
    },
  },
  {
    version: '2026.09.20',
    date: '2026-09-20',
    month: '20 september 2026',
    summary: {
      en: 'Scan a code from the menu to sign in another device, approve a new device with one tap and your PIN, and one magic link that picks the right Google account for you.',
      beanie:
        'scan a code from the menu to sign in another device, approve a new device with one tap and your pin, and one magic link that picks the right google account for you.',
    },
  },
  {
    version: '2026.09.18',
    date: '2026-09-18',
    month: '18 september 2026',
    summary: {
      en: 'Sign in on a new device by scanning a code, and new family members can join from an iPhone again.',
      beanie:
        'sign in on a new device by scanning a code, and new family members can join from an iphone again.',
    },
  },
  {
    version: '2026.09.17',
    date: '2026-09-17',
    month: '17 september 2026',
    spotlight: true,
    summary: {
      en: 'Your own magic link signs you in on any device.',
      beanie: 'your own magic link signs you in on any device.',
    },
    features: [
      {
        icon: '\u{1F517}',
        title: { en: 'Your beanies magic link', beanie: 'your beanies magic link' },
        description: {
          en: 'A personal link and QR code that signs you in on a new device and takes you straight to your PIN. Save it somewhere safe, and make a fresh one any time in Settings.',
          beanie:
            'a personal link and qr code that signs you in on a new device and takes you straight to your pin. save it somewhere safe, and make a fresh one any time in settings.',
        },
      },
      {
        title: {
          en: 'Signing in and joining, smoothed out',
          beanie: 'signing in and joining, smoothed out',
        },
        description: {
          en: 'We fixed a run of problems that could leave you stuck joining a family or signing in on a second device, including being asked to go and find your own family file.',
          beanie:
            'we fixed a run of problems that could leave you stuck joining a family or signing in on a second device, including being asked to go and find your own family file.',
        },
      },
      {
        title: { en: 'Magic links by email, soon', beanie: 'magic links by email, soon' },
        description: {
          en: "Sending a sign-in link straight to a family member's email is next on the list.",
          beanie: "sending a sign-in link straight to a family member's email is next on the list.",
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.09.15',
    date: '2026-09-15',
    month: '15 september 2026',
    summary: {
      en: 'Magic beans reads what you hand it, wherever you are - and a wrong read is free to fix.',
      beanie:
        'magic beans reads what you hand it, wherever you are - and a wrong read is free to fix.',
    },
  },
  {
    version: '2026.09.13',
    date: '2026-09-13',
    month: '13 september 2026',
    summary: {
      en: 'Turn a recipe into a shopping list, and get reminded when a list is due.',
      beanie: 'turn a recipe into a shopping list, and get reminded when a list is due.',
    },
    features: [
      {
        icon: '\u{1F6D2}',
        title: {
          en: 'Turn a recipe into a shopping list',
          beanie: 'turn a recipe into a shopping list',
        },
        description: {
          en: 'Open a recipe, tap Shopping List, and beanies fills a new list with its ingredients so you do not have to type them out. Check it over, remove what is already in the cupboard, say who is shopping and when it is needed, then create it. Tap it again later and beanies shows you the list you already started, so you can carry on where you left off.',
          beanie:
            'open a recipe, tap shopping list, and beanies fills a new list with its ingredients so you do not have to type them out. check it over, remove what is already in the cupboard, say who is shopping and when it is needed, then create it. tap it again later and beanies shows you the list you already started, so you can carry on where you left off.',
        },
      },
      {
        icon: '\u{1F9FE}',
        title: { en: 'Lists that remind you', beanie: 'lists that remind you' },
        description: {
          en: 'Give a list a due date and the person it belongs to gets a reminder on the morning it is due, saying how many items are still left. It shows up in your notifications too, and tapping it opens the list. Lists with no due date stay in the daily briefing and keep quiet.',
          beanie:
            'give a list a due date and the person it belongs to gets a reminder on the morning it is due, saying how many items are still left. it shows up in your notifications too, and tapping it opens the list. lists with no due date stay in the daily briefing and keep quiet.',
        },
      },
      {
        icon: '\u{1F527}',
        title: { en: 'Other minor bugs and fixes', beanie: 'other minor bugs and fixes' },
        description: {
          en: 'Plus a batch of smaller fixes: calendar syncing, photos that could look missing, long-haul flights that land two days later, and a few buttons that were hard to reach on a phone.',
          beanie:
            'plus a batch of smaller fixes: calendar syncing, photos that could look missing, long-haul flights that land two days later, and a few buttons that were hard to reach on a phone.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.09.12',
    date: '2026-09-12',
    month: '12 september 2026',
    summary: {
      en: 'Tap a birthday to see whose it is and how many sleeps away.',
      beanie: 'tap a bean day to see whose it is and how many sleeps away.',
    },
  },
  {
    version: '2026.09.11.2',
    date: '2026-09-11',
    month: '11 september 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.09.11',
    date: '2026-09-11',
    month: '11 september 2026',
    spotlight: true,
    summary: {
      en: 'Bring your Google Calendar across, and see every birthday on the planner.',
      beanie: 'bring your google calendar across, and see every birthday on the planner.',
    },
    features: [
      {
        icon: '\u{1F4C5}',
        title: { en: 'Import your Google Calendar', beanie: 'import your google calendar' },
        description: {
          en: 'Connecting a calendar used to send your beanies activities out to Google but never bring anything in. Now it can: pick which calendars to read, see everything found in the next 12 months, untick anything you would rather leave, and import the rest. An event you created is kept in sync, so editing it here updates the original in Google - no second copy. Guest lists are never read.',
          beanie:
            'connecting a calendar used to send your beanies activities out to google but never bring anything in. now it can: pick which calendars to read, see everything found in the next 12 months, untick anything you would rather leave, and import the rest. an event you created is kept in sync, so editing it here updates the original in google - no second copy. guest lists are never read.',
        },
      },
      {
        icon: '\u{1F382}',
        title: { en: 'Every birthday, on the calendar', beanie: 'every bean day, on the calendar' },
        description: {
          en: "Family birthdays now show on the month and week views, worked out from the date on each bean's profile - pets included. Nothing to add, nothing to keep up to date, and correcting a date of birth fixes every year at once.",
          beanie:
            "family bean days now show on the month and week views, worked out from the date on each bean's profile - pets included. nothing to add, nothing to keep up to date, and correcting a date of birth fixes every year at once.",
        },
      },
      {
        icon: '\u{1F4FA}',
        title: {
          en: 'The beanie wall takes typing again',
          beanie: 'the beanie wall takes typing again',
        },
        description: {
          en: 'On an Android tablet the on-screen keyboard closed the instant it opened, so nothing could be added from the wall. The wall now knows the difference between a keyboard covering the screen and a screen too small to be a wall.',
          beanie:
            'on an android tablet the on-screen keyboard closed the instant it opened, so nothing could be added from the wall. the wall now knows the difference between a keyboard covering the screen and a screen too small to be a wall.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.09.10',
    date: '2026-09-10',
    month: '10 september 2026',
    summary: {
      en: 'Signing in is clearer, and the beanie wall can be edited from the wall.',
      beanie: 'signing in is clearer, and the beanie wall can be edited from the wall.',
    },
    features: [
      {
        icon: '\u{1F513}',
        title: { en: 'Signing in makes sense now', beanie: 'signing in makes sense now' },
        description: {
          en: 'The first screen says what it is doing: unlocking your family file, then signing you in. It asks for the secret your family actually uses, the family passphrase has one name everywhere, and the ways in that used to dead-end all go through now.',
          beanie:
            'the first screen says what it is doing: unlocking your family file, then signing you in. it asks for the secret your family actually uses, the family passphrase has one name everywhere, and the ways in that used to dead-end all go through now.',
        },
      },
      {
        icon: '\u{1F4FA}',
        title: {
          en: 'A wall you can fix from the wall',
          beanie: 'a wall you can fix from the wall',
        },
        description: {
          en: 'Unlock the beanie wall to add, rename and remove jobs in place, with Undo. The chore board stops hiding jobs behind “+N more”, and a travel plan now shows the whole trip.',
          beanie:
            'unlock the beanie wall to add, rename and remove jobs in place, with undo. the chore board stops hiding jobs behind “+N more”, and a travel plan now shows the whole trip.',
        },
        tryItRoute: '/wall',
        tryItLabel: { en: 'Open the wall', beanie: 'open the wall' },
      },
    ],
  },
  {
    version: '2026.09.09',
    date: '2026-09-09',
    month: '9 september 2026',
    spotlight: true,
    summary: {
      en: 'The beanie wall is here, recipes can be sent to anyone, and Google Drive stays connected.',
      beanie:
        'the beanie wall is here, recipes can be sent to anyone, and google drive stays connected.',
    },
    features: [
      {
        icon: '\u{1F4FA}',
        title: { en: 'The beanie wall', beanie: 'the beanie wall' },
        description: {
          en: "Mount a spare tablet on the kitchen wall and beanies shows the family's week at a glance, with no sidebar, header or buttons in the way. Four views to switch between, and it keeps itself awake, so the answer to \u201Cwhat is happening today\u201D is just there on the wall.",
          beanie:
            "mount a spare tablet on the kitchen wall and beanies shows the family's week at a glance, with no sidebar, header or buttons in the way. four views to switch between, and it keeps itself awake, so the answer to \u201Cwhat is happening today\u201D is just there on the wall.",
        },
        tryItRoute: '/wall',
        tryItLabel: { en: 'Open the wall', beanie: 'open the wall' },
      },
      {
        icon: '\u{1F373}',
        title: { en: 'Send a recipe to anyone', beanie: 'send a recipe to anyone' },
        description: {
          en: 'Share sits on the recipe itself, beside Edit, and one message goes to any app you like. Whoever receives it can read the whole recipe without an account, and keep it in their own cookbook in one tap. Recipes captured from a website can also be read again later.',
          beanie:
            'share sits on the recipe itself, beside edit, and one message goes to any app you like. whoever receives it can read the whole recipe without an account, and keep it in their own cookbook in one tap. recipes captured from a website can also be read again later.',
        },
        tryItRoute: '/pod/cookbook',
        tryItLabel: { en: 'Open the cookbook', beanie: 'open the cookbook' },
      },
      {
        icon: '\u{1F510}',
        title: { en: 'Google Drive stays connected', beanie: 'google drive stays connected' },
        description: {
          en: 'The sign-in screen used to come back every few hours, on every device at once, because each one could throw away a working connection in favour of a stale one your other devices had shared. beanies now checks with Google before swapping, and keeps what works. Reconnecting also actually reconnects, rather than saying it did.',
          beanie:
            'the sign-in screen used to come back every few hours, on every device at once, because each one could throw away a working connection in favour of a stale one your other devices had shared. beanies now checks with google before swapping, and keeps what works. reconnecting also actually reconnects, rather than saying it did.',
        },
      },
      {
        icon: '\u{1F4BE}',
        title: { en: 'Restore from Drive, in the app', beanie: 'restore from drive, in the app' },
        description: {
          en: 'The apps offered only Browse, and the file picker they need does not exist on a phone, so restoring your family file was web-only. You can now pick it straight from Google Drive on the iPhone and Android apps.',
          beanie:
            'the apps offered only browse, and the file picker they need does not exist on a phone, so restoring your family file was web-only. you can now pick it straight from google drive on the iphone and android apps.',
        },
      },
      {
        icon: '\u{1F4CB}',
        title: { en: 'Copy a list to several beans', beanie: 'copy a list to several beans' },
        description: {
          en: 'Keeping the same chores or packing list for each child meant building it again every time. Copy a list to one bean or to several at once, and the whole thing comes with it.',
          beanie:
            'keeping the same chores or packing list for each child meant building it again every time. copy a list to one bean or to several at once, and the whole thing comes with it.',
        },
      },
      {
        icon: '\u{1F3E1}',
        title: { en: 'Built for the long term', beanie: 'built for the long term' },
        description: {
          en: "beanies keeps every change your family has ever made, so any device can catch up from anywhere. That history only grows, and a family file that grows forever eventually gets slow to open. The owner can now tidy the family file down to what matters, from Settings, so your family's home keeps running smoothly for years and not just months. beanies tells you first if anyone is on an older version, and what it costs if they have not updated yet.",
          beanie:
            "beanies keeps every change your family has ever made, so any device can catch up from anywhere. that history only grows, and a family file that grows forever eventually gets slow to open. the owner can now tidy the family file down to what matters, from settings, so your family's home keeps running smoothly for years and not just months. beanies tells you first if anyone is on an older version, and what it costs if they have not updated yet.",
        },
      },
      {
        icon: '\u{1F527}',
        title: { en: 'And a lot of smaller repairs', beanie: 'and a lot of smaller repairs' },
        description: {
          en: 'Invites sent from the iPhone app now open. Recovery-kit QR codes printed from iOS now scan. Prep time, cook time and servings get filled in far more often. Buttons no longer vanish under the cursor in dark mode. And when beanies cannot open your family file, it now tells you why and stays on screen instead of flashing a message that disappears.',
          beanie:
            'invites sent from the iphone app now open. recovery-kit qr codes printed from ios now scan. prep time, cook time and servings get filled in far more often. buttons no longer vanish under the cursor in dark mode. and when beanies cannot open your family file, it now tells you why and stays on screen instead of flashing a message that disappears.',
        },
      },
    ],
  },
  {
    version: '2026.09.04',
    date: '2026-09-04',
    month: '4 september 2026',
    spotlight: true,
    summary: {
      en: 'A cookbook you can actually navigate, a dark mode you can read, and downloads that work in the apps.',
      beanie:
        'a cookbook you can actually navigate, a dark mode you can read, and downloads that work in the apps.',
    },
    features: [
      {
        icon: '\u{1F4D6}',
        title: { en: 'Find any recipe fast', beanie: 'find any recipe fast' },
        description: {
          en: 'Recipes can now carry a course, any number of your own tags, and the meals they suit. Group the cookbook by meal or by course, filter by course, and sort by A-Z, recently added or most cooked. Your grouping is remembered on that device; the filter is not, so the cookbook always opens showing everything.',
          beanie:
            'recipes can now carry a course, any number of your own tags, and the meals they suit. group the cookbook by meal or by course, filter by course, and sort by a-z, recently added or most cooked. your grouping is remembered on that device; the filter is not, so the cookbook always opens showing everything.',
        },
        tryItRoute: '/pod/cookbook',
        tryItLabel: { en: 'Open the cookbook', beanie: 'open the cookbook' },
      },
      {
        icon: '\u{1F319}',
        title: { en: 'Dark mode you can read', beanie: 'dark mode you can read' },
        description: {
          en: 'The whole palette after sunset has been rebuilt on measured contrast, so every shade of text now reads clearly on every surface it can land on. Bright colours stay bright, and warm places like the cookbook and the scrapbook keep their warmth rather than turning grey.',
          beanie:
            'the whole palette after sunset has been rebuilt on measured contrast, so every shade of text now reads clearly on every surface it can land on. bright colours stay bright, and warm places like the cookbook and the scrapbook keep their warmth rather than turning grey.',
        },
      },
      {
        icon: '\u{1F4E5}',
        title: { en: 'Downloads work in the apps', beanie: 'downloads work in the apps' },
        description: {
          en: 'Saving or sharing a file from the iPhone and Android apps did nothing at all: the recovery kit, meal-plan PDFs, data exports and saved photos all reported success and produced no file. They now open the share sheet, where "Save to Files" (or "Save to device" on Android) puts the file where you want it.',
          beanie:
            'saving or sharing a file from the iphone and android apps did nothing at all: the recovery kit, meal-plan pdfs, data exports and saved photos all reported success and produced no file. they now open the share sheet, where "save to files" (or "save to device" on android) puts the file where you want it.',
        },
      },
      {
        icon: '\u{1F5BC}\u{FE0F}',
        title: { en: 'Recipes arrive with their photo', beanie: 'recipes arrive with their photo' },
        description: {
          en: 'A recipe captured from a web link now picks up the dish photo far more often. beanies works through the page\u2019s own images in order and accepts modern formats it used to refuse. A recipe with no photo gets an on-brand illustration instead of an empty card.',
          beanie:
            'a recipe captured from a web link now picks up the dish photo far more often. beanies works through the page\u2019s own images in order and accepts modern formats it used to refuse. a recipe with no photo gets an on-brand illustration instead of an empty card.',
        },
      },
      {
        icon: '\u{1F504}',
        title: { en: 'Tablets can turn sideways', beanie: 'tablets can turn sideways' },
        description: {
          en: 'On an iPad or an Android tablet the app now rotates freely and follows your own rotation-lock setting, which is the only sensible way to mount a beanie wall. Phones stay portrait, as before.',
          beanie:
            'on an ipad or an android tablet the app now rotates freely and follows your own rotation-lock setting, which is the only sensible way to mount a beanie wall. phones stay portrait, as before.',
        },
      },
    ],
  },
  {
    version: '2026.09.03',
    date: '2026-09-03',
    month: '3 september 2026',
    spotlight: true,
    summary: {
      en: "Plan the family's week of meals, see who is cooking at a glance, and print it for the fridge.",
      beanie:
        "plan the family's week of meals, see who is cooking at a glance, and print it for the fridge.",
    },
    features: [
      {
        icon: '\u{1F372}',
        title: { en: 'Meal plans are here!', beanie: 'meal plans are here!' },
        description: {
          en: 'Plan breakfast, lunch, dinner and snacks across the whole week. Drop a recipe onto a day, say who is cooking, add a serve time or a guest, and mark it off once it is made. When the week is set, print or share it as a one-page sheet for the fridge.',
          beanie:
            'plan breakfast, lunch, dinner and snacks across the whole week. drop a recipe onto a day, say who is cooking, add a serve time or a guest, and mark it off once it is made. when the week is set, print or share it as a one-page sheet for the fridge.',
        },
        tryItRoute: '/meal-planner',
        tryItLabel: { en: 'Plan this week', beanie: 'plan this week' },
      },
      {
        icon: '\u{1F3A8}',
        title: { en: 'Colour now means the bean', beanie: 'colour now means the bean' },
        description: {
          en: 'Everywhere a card appears, on the calendar, the wall, to-dos and lists, it is coloured by the bean it belongs to rather than by the kind of activity. The activity keeps its own emoji to say what it is, so one glance tells you whose it is. An event shared by two beans blends both their colours.',
          beanie:
            'everywhere a card appears, on the calendar, the wall, to-dos and lists, it is coloured by the bean it belongs to rather than by the kind of activity. the activity keeps its own emoji to say what it is, so one glance tells you whose it is. an event shared by two beans blends both their colours.',
        },
      },
      {
        icon: '\u{1F382}',
        title: { en: 'Birthdays look like birthdays', beanie: 'birthdays look like birthdays' },
        description: {
          en: 'A birthday, an anniversary or a celebration now stands out wherever it appears, with a scatter of beans across the card. Open one and the beans come down to meet you.',
          beanie:
            'a birthday, an anniversary or a celebration now stands out wherever it appears, with a scatter of beans across the card. open one and the beans come down to meet you.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.08.29',
    date: '2026-08-29',
    month: '29 august 2026',
    spotlight: true,
    summary: {
      en: 'Passwords are retired: a personal 6-digit PIN now signs you in everywhere, and a one-page Recovery Kit becomes your family\u2019s master key. Every member should create their PIN \u2014 and every family should save their Recovery Kit \u2014 today.',
      beanie:
        'passwords are retired: a personal 6-digit pin now signs you in everywhere, and a one-page recovery kit becomes your family\u2019s master key. every member should create their pin \u2014 and every family should save their recovery kit \u2014 today.',
    },
    features: [
      {
        title: {
          en: 'Your PIN replaces your password',
          beanie: 'your pin replaces your password',
        },
        icon: '\u{1F522}',
        description: {
          en: 'Every family member now signs in with their own 6-digit PIN \u2014 the same PIN on every device where your family is set up, and much quicker to type than a password. Anyone still on a password is offered a PIN at their next sign-in, and parents can set or reset a child\u2019s PIN from their bean page. Face ID and fingerprint unlock continue as before in the iPhone and Android apps.',
          beanie:
            'every family member now signs in with their own 6-digit pin \u2014 the same pin on every device where your family is set up, and much quicker to type than a password. anyone still on a password is offered a pin at their next sign-in, and parents can set or reset a child\u2019s pin from their bean page. face id and fingerprint unlock continue as before in the iphone and android apps.',
        },
        tryItRoute: '/settings?open=account',
        tryItLabel: { en: 'Create your PIN now', beanie: 'create your pin now' },
      },
      {
        title: {
          en: 'Your family\u2019s Recovery Kit',
          beanie: 'your family\u2019s recovery kit',
        },
        icon: '\u{1F5DD}\uFE0F',
        description: {
          en: 'The Recovery Kit is a one-page master key (a printable PDF with a QR code) that opens your family\u2019s data even if every device and PIN is ever lost. Every family should download theirs \u2014 new families create one during setup, and existing families can get theirs now from Settings \u2192 Security & Recovery. Keep it somewhere safe, outside your family\u2019s own Google Drive. An optional memorable passphrase can be added there too.',
          beanie:
            'the recovery kit is a one-page master key (a printable pdf with a qr code) that opens your family\u2019s data even if every device and pin is ever lost. every family should download theirs \u2014 new families create one during setup, and existing families can get theirs now from settings \u2192 security & recovery. keep it somewhere safe, outside your family\u2019s own google drive. an optional memorable passphrase can be added there too.',
        },
        tryItRoute: '/settings?open=security',
        tryItLabel: { en: 'Get your Recovery Kit', beanie: 'get your recovery kit' },
      },
      {
        title: {
          en: 'Link a new device in seconds',
          beanie: 'link a new device in seconds',
        },
        icon: '\u{1F517}',
        description: {
          en: 'Signing in on a new phone or computer? A signed-in device can now show a QR code (Settings \u2192 Security & Recovery \u2192 Link a Device) \u2014 scan it with the new device, sign in with your PIN, done. No password, no re-invite.',
          beanie:
            'signing in on a new phone or computer? a signed-in device can now show a qr code (settings \u2192 security & recovery \u2192 link a device) \u2014 scan it with the new device, sign in with your pin, done. no password, no re-invite.',
        },
        tryItRoute: '/settings?open=security',
      },
      {
        title: {
          en: 'The month calendar scrolls continuously',
          beanie: 'the month calendar scrolls continuously',
        },
        icon: '\u{1F4C5}',
        description: {
          en: 'On your phone, keep scrolling past the end of a month and the next one carries straight on, with its name marking where it starts. Swiping either way brings you to the start of that month. On a computer, scrolling at the edge of the calendar turns the month.',
          beanie:
            'on your phone, keep scrolling past the end of a month and the next one carries straight on, with its name marking where it starts. swiping either way brings you to the start of that month. on a computer, scrolling at the edge of the calendar turns the month.',
        },
        tryItRoute: '/activities',
        tryItLabel: { en: 'Open the planner', beanie: 'open the planner' },
      },
    ],
  },
  {
    version: '2026.08.28',
    date: '2026-08-28',
    month: '28 august 2026',
    spotlight: true,
    summary: {
      en: 'Passwords are retired: a personal 6-digit PIN now signs you in everywhere, and a one-page Recovery Kit becomes your family\u2019s master key. Every member should create their PIN \u2014 and every family should save their Recovery Kit \u2014 today.',
      beanie:
        'passwords are retired: a personal 6-digit pin now signs you in everywhere, and a one-page recovery kit becomes your family\u2019s master key. every member should create their pin \u2014 and every family should save their recovery kit \u2014 today.',
    },
    features: [
      {
        title: {
          en: 'Your PIN replaces your password',
          beanie: 'your pin replaces your password',
        },
        icon: '\u{1F522}',
        description: {
          en: 'Every family member now signs in with their own 6-digit PIN \u2014 the same PIN on every device where your family is set up, and much quicker to type than a password. Anyone still on a password is offered a PIN at their next sign-in, and parents can set or reset a child\u2019s PIN from their bean page. Face ID and fingerprint unlock continue as before in the iPhone and Android apps.',
          beanie:
            'every family member now signs in with their own 6-digit pin \u2014 the same pin on every device where your family is set up, and much quicker to type than a password. anyone still on a password is offered a pin at their next sign-in, and parents can set or reset a child\u2019s pin from their bean page. face id and fingerprint unlock continue as before in the iphone and android apps.',
        },
        tryItRoute: '/settings?open=account',
        tryItLabel: { en: 'Create your PIN now', beanie: 'create your pin now' },
      },
      {
        title: {
          en: 'Your family\u2019s Recovery Kit',
          beanie: 'your family\u2019s recovery kit',
        },
        icon: '\u{1F5DD}\uFE0F',
        description: {
          en: 'The Recovery Kit is a one-page master key (a printable PDF with a QR code) that opens your family\u2019s data even if every device and PIN is ever lost. Every family should download theirs \u2014 new families create one during setup, and existing families can get theirs now from Settings \u2192 Security & Recovery. Keep it somewhere safe, outside your family\u2019s own Google Drive. An optional memorable passphrase can be added there too.',
          beanie:
            'the recovery kit is a one-page master key (a printable pdf with a qr code) that opens your family\u2019s data even if every device and pin is ever lost. every family should download theirs \u2014 new families create one during setup, and existing families can get theirs now from settings \u2192 security & recovery. keep it somewhere safe, outside your family\u2019s own google drive. an optional memorable passphrase can be added there too.',
        },
        tryItRoute: '/settings?open=security',
        tryItLabel: { en: 'Get your Recovery Kit', beanie: 'get your recovery kit' },
      },
      {
        title: {
          en: 'Link a new device in seconds',
          beanie: 'link a new device in seconds',
        },
        icon: '\u{1F517}',
        description: {
          en: 'Signing in on a new phone or computer? A signed-in device can now show a QR code (Settings \u2192 Security & Recovery \u2192 Link a Device) \u2014 scan it with the new device, sign in with your PIN, done. No password, no re-invite.',
          beanie:
            'signing in on a new phone or computer? a signed-in device can now show a qr code (settings \u2192 security & recovery \u2192 link a device) \u2014 scan it with the new device, sign in with your pin, done. no password, no re-invite.',
        },
        tryItRoute: '/settings?open=security',
      },
    ],
  },
  {
    version: '2026.08.26',
    date: '2026-08-26',
    month: '26 august 2026',
    spotlight: true,
    summary: {
      en: 'Share anything to beanies - a photo, a PDF, a recipe page or a video - and it works out what it is and fills in the form.',
      beanie:
        'share anything to beanies - a photo, a pdf, a recipe page or a video - and it works out what it is and fills in the form.',
    },
    features: [
      {
        title: {
          en: 'Share to beanies from any app',
          beanie: 'share to beanies from any app',
        },
        icon: '\u{1F4E4}',
        description: {
          en: "beanies now appears in your phone's share menu. Send it the school letter, the party invite, the flight confirmation or a recipe you spotted, and beanies reads it, works out whether it is an activity, a trip or a recipe, and opens the right form already filled in. Several photos of the same thing are read together as one item. Nothing is saved until you check it and confirm.",
          beanie:
            "beanies now appears in your phone's share menu. send it the school letter, the party invite, the flight confirmation or a recipe you spotted, and beanies reads it, works out whether it is an activity, a trip or a recipe, and opens the right form already filled in. several photos of the same thing are read together as one item. nothing is saved until you check it and confirm.",
        },
      },
      {
        title: {
          en: 'Recipes from a link or a video',
          beanie: 'recipes from a link or a video',
        },
        icon: '\u{1F373}',
        description: {
          en: 'Share a recipe page and beanies fills in the ingredients and steps, with the exact quantities when the site publishes them properly. Share a cooking video and it reads the recipe from the description or the blog post it links to. If the video only says the recipe out loud, beanies still starts it for you: saved under the video\u2019s own name with the video kept as its source link, so you can type the rest in while you watch.',
          beanie:
            'share a recipe page and beanies fills in the ingredients and steps, with the exact quantities when the site publishes them properly. share a cooking video and it reads the recipe from the description or the blog post it links to. if the video only says the recipe out loud, beanies still starts it for you: saved under the video\u2019s own name with the video kept as its source link, so you can type the rest in while you watch.',
        },
      },
      {
        title: {
          en: 'Face ID and fingerprint unlock now work on iPhone',
          beanie: 'face id and fingerprint unlock now work on iphone',
        },
        icon: '\u{1F510}',
        description: {
          en: 'Unlocking with Face ID or your fingerprint was quietly unavailable on iPhone and looked like your device did not support it. It does, and it now works.',
          beanie:
            'unlocking with face id or your fingerprint was quietly unavailable on iphone and looked like your device did not support it. it does, and it now works.',
        },
      },
      {
        icon: '\u{1F4AC}',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://discord.gg/NE4grWzjxV',
        },
      },
    ],
    fixes: [
      {
        text: {
          en: 'The close button on a photo is reachable again on phones. It sat under the system clock, which took the taps, and there was no other way out of the photo. Pressing Escape closes it too.',
          beanie:
            'the close button on a photo is reachable again on phones. it sat under the system clock, which took the taps, and there was no other way out of the photo. pressing escape closes it too.',
        },
      },
      {
        text: {
          en: 'A recipe opened moments after saving no longer shows an empty frame with the title floating over it. The photo was still uploading; beanies now waits for it and shows the same "photo coming" frame in the meantime.',
          beanie:
            'a recipe opened moments after saving no longer shows an empty frame with the title floating over it. the photo was still uploading; beanies now waits for it and shows the same "photo coming" frame in the meantime.',
        },
      },
      {
        text: {
          en: 'Deleting a recipe takes you back to the cookbook, instead of leaving you on a "recipe not found" page for the one you just deleted.',
          beanie:
            'deleting a recipe takes you back to the cookbook, instead of leaving you on a "recipe not found" page for the one you just deleted.',
        },
      },
    ],
  },
  {
    version: '2026.08.24',
    date: '2026-08-24',
    month: '24 august 2026',
    spotlight: true,
    summary: {
      en: 'Set up anything that repeats with one friendly schedule picker, and repeating activity costs are now counted correctly.',
      beanie:
        'set up anything that repeats with one friendly schedule picker, and repeating activity costs are now counted correctly.',
    },
    features: [
      {
        title: {
          en: 'A single, friendly way to set up anything that repeats',
          beanie: 'a single, friendly way to set up anything that repeats',
        },
        icon: '🔁',
        description: {
          en: 'Setting up a repeating income, bill, activity or to-do now uses the same simple schedule picker everywhere. The common rhythms (daily, weekly, every two weeks, monthly, yearly) are one tap, and a "custom" option covers the rest: every few weeks or months, particular weekdays, "the last day of the month" or "the 4th Sunday", and an ending that can be never, a date, or after a set number of times. You only see the options that apply to what you picked, with a plain-language summary as you build it. Everything you already set up keeps working exactly as before.',
          beanie:
            'setting up a repeating income, bill, activity or to-do now uses the same simple schedule picker everywhere. the common rhythms (daily, weekly, every two weeks, monthly, yearly) are one tap, and a "custom" option covers the rest: every few weeks or months, particular weekdays, "the last day of the month" or "the 4th sunday", and an ending that can be never, a date, or after a set number of times. you only see the options that apply to what you picked, with a plain-language summary as you build it. everything you already set up keeps working exactly as before.',
        },
        cta: {
          label: { en: 'Join us on Discord', beanie: 'join us on discord' },
          href: 'https://discord.gg/NE4grWzjxV',
        },
      },
    ],
    fixes: [
      {
        text: {
          en: 'Repeating activity costs are now counted at their real frequency. Some paid activities that repeat less often than weekly (for example every two weeks, monthly or yearly) were being added up as if they happened every week, so their cost showed too high; daily ones showed too low. Amounts correct themselves the next time you save the activity. Weekly activities were already right and are unchanged.',
          beanie:
            'repeating activity costs are now counted at their real frequency. some paid activities that repeat less often than weekly (for example every two weeks, monthly or yearly) were being added up as if they happened every week, so their cost showed too high; daily ones showed too low. amounts correct themselves the next time you save the activity. weekly activities were already right and are unchanged.',
        },
      },
      {
        text: {
          en: 'Monthly repeats set to the 29th, 30th or 31st now land on the last day of shorter months. If you edit one of these, it will start including a payment in months like February (on the 28th or 29th) that it may have skipped before.',
          beanie:
            'monthly repeats set to the 29th, 30th or 31st now land on the last day of shorter months. if you edit one of these, it will start including a payment in months like february (on the 28th or 29th) that it may have skipped before.',
        },
      },
      {
        text: {
          en: 'Dates written as year-month-day no longer read a day early if you live west of the UK.',
          beanie:
            'dates written as year-month-day no longer read a day early if you live west of the uk.',
        },
      },
    ],
  },
  {
    version: '2026.08.20',
    date: '2026-08-20',
    month: '20 august 2026',
    // Summary-only (no `features`) → not a spotlight: badges the bell, doesn't
    // auto-open the drawer. Generic line by design — covers minor fixes plus
    // dependency/security updates without naming specifics (per this file's rule).
    summary: {
      en: 'Minor revisions and security updates.',
      beanie: 'minor revisions and security updates.',
    },
  },
  {
    version: '2026.08.17',
    date: '2026-08-17',
    month: '17 august 2026',
    summary: {
      en: "Opening beanies is faster and uses less data. When your family's data hasn't changed since you last looked, the app shows what you already have instead of downloading it all again.",
      beanie:
        "opening beanies is faster and uses less data. when your family's data hasn't changed since you last looked, the app shows what you already have instead of downloading it all again.",
    },
  },
  {
    version: '2026.08.15',
    date: '2026-08-15',
    month: '15 august 2026',
    summary: {
      en: 'Editing one session of a repeating activity no longer moves it to another date or makes it disappear, and repeating payments and bills stay intact.',
      beanie:
        'editing one session of a repeating activity no longer moves it to another date or makes it disappear, and repeating payments and bills stay intact.',
    },
  },
  {
    version: '2026.08.14',
    date: '2026-08-14',
    month: '14 august 2026',
    summary: {
      en: 'The "wrong Google account" message no longer appears when your family data is loading fine, and beanies now shows the account you\'re actually signed in with.',
      beanie:
        'the "wrong google account" message no longer appears when your family data is loading fine, and beanies now shows the account you\'re actually signed in with.',
    },
  },
  {
    version: '2026.08.13',
    date: '2026-08-13',
    month: '13 august 2026',
    summary: {
      en: 'Your Google sign-in now stays connected reliably, so beanies stops asking you to reconnect.',
      beanie:
        'your google sign-in now stays connected reliably, so beanies stops asking you to reconnect.',
    },
  },
  {
    version: '2026.08.06',
    date: '2026-08-06',
    month: '6 august 2026',
    summary: {
      en: 'Trip plans now lead with the date and time, and everyone can see their data is saved.',
      beanie:
        'trip plans now lead with the date and time, and everyone can see their data is saved.',
    },
    features: [
      {
        icon: '✈️',
        title: { en: 'Trip plans lead with the when', beanie: 'trip plans lead with the when' },
        description: {
          en: "Open any travel plan - a flight, stay, cruise, car, or activity - and its times come first, shown as a clear band at the top: departure to arrival, or check-in to check-out. Past days read as done with a quiet grey check instead of fading out, and a stay you're currently in shows a 'staying now' marker until you check out, so nothing you're in the middle of looks finished.",
          beanie:
            "open any travel plan - a flight, stay, cruise, car, or activity - and its times come first, shown as a clear band at the top: departure to arrival, or check-in to check-out. past days read as done with a quiet grey check instead of fading out, and a stay you're currently in shows a 'staying now' marker until you check out, so nothing you're in the middle of looks finished.",
        },
      },
      {
        icon: '💾',
        title: { en: 'Always know your data is saved', beanie: 'always know your data is saved' },
        description: {
          en: 'A quiet save indicator now sits at the bottom of the sidebar (and in the mobile menu) for everyone in the family, not just the owner. It shows when you last saved, flags it gently in orange if a save is struggling (your changes stay safe on your device), and lets owners reconnect or switch the data file in a tap.',
          beanie:
            'a quiet save indicator now sits at the bottom of the sidebar (and in the mobile menu) for everyone in the family, not just the owner. it shows when you last saved, flags it gently in orange if a save is struggling (your changes stay safe on your device), and lets owners reconnect or switch the data file in a tap.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.08.05',
    date: '2026-08-05',
    month: '5 august 2026',
    spotlight: true,
    summary: {
      en: 'Keep account details in one place, and add links to your activities.',
      beanie: 'keep account details in one place, and add links to your activities.',
    },
    features: [
      {
        icon: '🏦',
        title: {
          en: 'Account details, all in one place',
          beanie: 'account details, all in one place',
        },
        description: {
          en: 'Accounts can now keep the reference bits you always hunt for - account number, online-banking link and login, card network and last 4, even crypto wallet addresses - tucked under More Details. For your safety we never store passwords, PINs, card security codes, or seed phrases.',
          beanie:
            'accounts can now keep the reference bits you always hunt for - account number, online-banking link and login, card network and last 4, even crypto wallet addresses - tucked under more details. for your safety we never store passwords, pins, card security codes, or seed phrases.',
        },
      },
      {
        icon: '👪',
        title: { en: "Joint owners, and who it's for", beanie: "joint owners, and who it's for" },
        description: {
          en: "Add extra owners to a shared account, and mark who a savings, investment, or education account is for, like a child's college fund.",
          beanie:
            "add extra owners to a shared account, and mark who a savings, investment, or education account is for, like a child's college fund.",
        },
      },
      {
        icon: '🔗',
        title: { en: 'Links on activities', beanie: 'links on activities' },
        description: {
          en: "Add a booking page, class info, or event link to any calendar activity, so it's one tap away when you need it.",
          beanie:
            "add a booking page, class info, or event link to any calendar activity, so it's one tap away when you need it.",
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.07.24',
    date: '2026-07-24',
    month: '24 july 2026',
    spotlight: true,
    summary: {
      en: 'Helpful Hints: gentle prep to-dos before birthdays, parties and trips.',
      beanie: 'helpful hints: gentle prep to-dos before birthdays, parties and trips.',
    },
    features: [
      {
        icon: '🎁',
        title: { en: 'Helpful Hints', beanie: 'helpful hints' },
        description: {
          en: 'Beanies now drops a gentle, clearly-marked to-do into your family list before the things that sneak up on you - buy a present before a birthday, start packing before a trip, check passports before you fly - each with a reminder so nothing slips. Keep the ones you want, dismiss the rest, and choose how far ahead each kind appears in Settings, under Reminders.',
          beanie:
            'beanies now drops a gentle, clearly-marked to-do into your family list before the things that sneak up on you - buy a present before a birthday, start packing before a trip, check passports before you fly - each with a reminder so nothing slips. keep the ones you want, dismiss the rest, and choose how far ahead each kind appears in settings, under reminders.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.07.23',
    date: '2026-07-23',
    month: '23 july 2026',
    spotlight: true,
    summary: {
      en: 'Reminders are here on the Android app - your phone can nudge you before things start.',
      beanie:
        'reminders are here on the android app - your phone can nudge you before things start.',
    },
    features: [
      {
        icon: '🔔',
        title: {
          en: 'Reminders before things start',
          beanie: 'reminders before things start',
        },
        description: {
          en: 'In the app, beanies now notifies you ahead of an activity, a travel departure or a timed to-do, even when the app is closed. Available on Android now, with iPhone to follow. Set how much notice each kind gets in Settings, under Reminders.',
          beanie:
            'in the app, beanies now notifies you ahead of an activity, a travel departure or a timed to-do, even when the app is closed. available on android now, with iphone to follow. set how much notice each kind gets in settings, under reminders.',
        },
        cta: {
          label: { en: 'Get the Android app', beanie: 'get the android app' },
          href: 'https://play.google.com/store/apps/details?id=family.beanies.app',
        },
      },
      {
        title: {
          en: 'Your existing activities are ready',
          beanie: 'your existing activities are ready',
        },
        description: {
          en: 'Every activity you already had has been given 30 minutes of notice, so reminders work straight away. If you had deliberately set one to "None", it has been reset too - we could not tell the two apart. Set it back and it will stick.',
          beanie:
            'every activity you already had has been given 30 minutes of notice, so reminders work straight away. if you had deliberately set one to "none", it has been reset too - we could not tell the two apart. set it back and it will stick.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.07.21',
    date: '2026-07-21',
    month: '21 july 2026',
    // Explicitly false: `isSpotlightRelease` defaults to TRUE for any note with
    // feature cards, and this change is only visible to people creating a NEW
    // family - existing users (the ones who see this note) see nothing change.
    spotlight: false,
    summary: {
      en: 'Anyone can create a family now - no invite code needed. Setting up starts with a short welcome that walks you through the three steps.',
      beanie:
        'anyone can create a family now - no invite code needed. setting up starts with a short welcome that walks you through the three steps.',
    },
    features: [
      {
        icon: '🌱',
        title: { en: 'No more invite codes', beanie: 'no more invite codes' },
        description: {
          en: 'beanies.family is open to everyone, so you can share it with friends and family without passing along a code.',
          beanie:
            'beanies.family is open to everyone, so you can share it with friends and family without passing along a code.',
        },
      },
      {
        title: { en: 'A warmer start', beanie: 'a warmer start' },
        description: {
          en: 'Creating a family now opens with a quick preview of the three setup steps, and how your data stays private.',
          beanie:
            'creating a family now opens with a quick preview of the three setup steps, and how your data stays private.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.07.15',
    date: '2026-07-15',
    month: '15 july 2026',
    summary: {
      en: 'Your family data loads fast again - no more long waits after signing in or refreshing, however much history you have.',
      beanie:
        'your family data loads fast again - no more long waits after signing in or refreshing, however much history you have.',
    },
  },
  {
    version: '2026.07.14.2',
    date: '2026-07-14',
    month: '14 july 2026',
    summary: {
      en: "Biometric sign-in is smoother: it's offered as soon as you reach your family when you've set it up, and turning it on no longer hangs. The installed app can now unlock with your device's own Face ID or fingerprint too.",
      beanie:
        "biometric sign-in is smoother: it's offered as soon as you reach your family when you've set it up, and turning it on no longer hangs. the installed app can now unlock with your device's own face id or fingerprint too.",
    },
  },
  {
    version: '2026.07.14',
    date: '2026-07-14',
    month: '14 july 2026',
    summary: {
      en: 'Behind-the-scenes improvements to biometric sign-in, and polish for the app.',
      beanie: 'behind-the-scenes improvements to biometric sign-in, and polish for the app.',
    },
  },
  {
    version: '2026.07.13',
    date: '2026-07-13',
    month: '13 july 2026',
    summary: {
      en: "Reliability improvements so your family's data loads and saves more dependably.",
      beanie: "reliability improvements so your family's data loads and saves more dependably.",
    },
  },
  {
    version: '2026.07.09',
    date: '2026-07-09',
    month: '9 july 2026',
    summary: {
      en: 'You can now tell me what you think right inside the app - a quick score and a few words, in about ten seconds.',
      beanie:
        'you can now tell me what you think right inside the app - a quick score and a few words, in about ten seconds.',
    },
    features: [
      {
        icon: '📣',
        title: { en: 'Share your feedback', beanie: 'share your feedback' },
        description: {
          en: "Open the menu and tap Share feedback: rate how likely you'd recommend beanies.family and add a few words, in about ten seconds. Stay anonymous or leave your details if you'd like a reply, and you can switch off the occasional prompt any time in Settings.",
          beanie:
            "open the menu and tap share feedback: rate how likely you'd recommend beanies.family and add a few words, in about ten seconds. stay anonymous or leave your details if you'd like a reply, and you can switch off the occasional prompt any time in settings.",
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.07.08',
    date: '2026-07-08',
    month: '8 july 2026',
    spotlight: true,
    summary: {
      en: 'You can now move money between your accounts and pay down credit cards, so your account balances stay correct. Thanks to my early-adopter beanie whose feedback on Discord made this happen!',
      beanie:
        'you can now move money between your accounts and pay down credit cards, so your account balances stay correct. thanks to my early-adopter beanie whose feedback on discord made this happen!',
    },
    features: [
      {
        icon: '🔄',
        title: {
          en: 'Transfers and credit-card payments',
          beanie: 'transfers and credit-card payments',
        },
        description: {
          en: "Add a transaction, pick Transfer, and choose where the money leaves and where it lands. Both balances update at once. Paying a credit card is simply a transfer to the card, and transfers between different currencies convert automatically. This one came straight from an early-adopter beanie's feedback on Discord.",
          beanie:
            "add a transaction, pick transfer, and choose where the money leaves and where it lands. both balances update at once. paying a credit card is simply a transfer to the card, and transfers between different currencies convert automatically. this one came straight from an early-adopter beanie's feedback on discord.",
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not). Your feedback shapes what we build next, just like this update.",
          beanie:
            "get the latest beanies news and tell us what's working (or not). your feedback shapes what we build next, just like this update.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.07.07',
    date: '2026-07-07',
    month: '7 july 2026',
    spotlight: true,
    summary: {
      en: "Improved data handling under the hood, and the app no longer feels frozen when you open it after you've been away.",
      beanie:
        "improved data handling under the hood, and the app no longer feels frozen when you open it after you've been away.",
    },
    features: [
      {
        icon: '⚡',
        title: {
          en: 'Smoother loading, no more freeze',
          beanie: 'smoother loading, no more freeze',
        },
        description: {
          en: "Loading and syncing your family's data now happens in the background, so the app stays responsive even when there's a lot to catch up on, like when you haven't opened it in a while. We also improved how your data is saved and synced, so your most recent change is safer and updates do less work.",
          beanie:
            "loading and syncing your family's data now happens in the background, so the app stays responsive even when there's a lot to catch up on, like when you haven't opened it in a while. we also improved how your data is saved and synced, so your most recent change is safer and updates do less work.",
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.07.06',
    date: '2026-07-06',
    month: '6 july 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.07.03',
    date: '2026-07-03',
    month: '3 july 2026',
    spotlight: true,
    summary: {
      en: 'Google Calendar sync is now official, plus a clearer privacy promise as you set up.',
      beanie: 'google calendar sync is now official, plus a clearer privacy promise as you set up.',
    },
    features: [
      {
        icon: '📅',
        title: {
          en: 'Google Calendar sync is official',
          beanie: 'google calendar sync is official',
        },
        description: {
          en: "Syncing your family's activities to your Google Calendar is now a proper feature with its own card in Settings, no experimental toggle needed. Connect a calendar, choose where events go, and beanies keeps it in sync. Google's review is done, so anyone can turn it on.",
          beanie:
            "syncing your family's activities to your google calendar is now a proper feature with its own card in settings, no experimental toggle needed. connect a calendar, choose where events go, and beanies keeps it in sync. google's review is done, so anyone can turn it on.",
        },
      },
      {
        icon: '🔒',
        title: { en: 'Your data stays with you', beanie: 'your data stays with you' },
        description: {
          en: 'When you add your first account, beanies now spells out the privacy promise with a quick "How?" note: your data lives in a file only you hold, it stays locked to your key even in the cloud, and we can\'t read it. Ever.',
          beanie:
            'when you add your first account, beanies now spells out the privacy promise with a quick "how?" note: your data lives in a file only you hold, it stays locked to your key even in the cloud, and we can\'t read it. ever.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.07.02',
    date: '2026-07-02',
    month: '2 july 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.07.01',
    date: '2026-07-01',
    month: '1 july 2026',
    spotlight: true,
    summary: {
      en: 'Scanning a PDF invite or itinerary now reads past the first page.',
      beanie: 'scanning a pdf invite or itinerary now reads past the first page.',
    },
    features: [
      {
        icon: '📄',
        title: { en: 'Multi-page PDFs', beanie: 'multi-page pdfs' },
        description: {
          en: "When you scan a PDF invitation or travel itinerary with magic beans, beanies now reads its first several pages instead of just page one - so a return flight, a second day's schedule, or the RSVP on the back gets picked up too. The full document is still saved alongside whatever it creates.",
          beanie:
            "when you scan a pdf invitation or travel itinerary with magic beans, beanies now reads its first several pages instead of just page one - so a return flight, a second day's schedule, or the rsvp on the back gets picked up too. the full document is still saved alongside whatever it creates.",
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.06.28',
    date: '2026-06-28',
    month: '28 june 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.06.26',
    date: '2026-06-26',
    month: '26 june 2026',
    summary: {
      en: 'Setting up a new family is simpler now - one password, and add your family right in setup.',
      beanie:
        'setting up a new family is simpler now - one password, and add your family right in setup.',
    },
  },
  {
    version: '2026.06.20',
    date: '2026-06-20',
    month: '20 june 2026',
    summary: {
      en: 'Creating or joining a family on iPhone now works smoothly - no more getting stuck partway through Google sign-in.',
      beanie:
        'creating or joining a family on iphone now works smoothly - no more getting stuck partway through google sign-in.',
    },
  },
  {
    version: '2026.06.19',
    date: '2026-06-19',
    month: '19 june 2026',
    summary: {
      en: 'Smoother sign-up, especially on iPhone.',
      beanie: 'smoother sign-up, especially on iphone.',
    },
    features: [
      {
        title: { en: 'A more reliable sign-up', beanie: 'a more reliable sign-up' },
        description: {
          en: "Setting up your family is now more dependable. If a first attempt gets interrupted, beanies picks up where it left off instead of getting stuck, and it's clearer when Google needs permission to save your family file. Mostly felt on iPhone.",
          beanie:
            "setting up your family is now more dependable. if a first attempt gets interrupted, beanies picks up where it left off instead of getting stuck, and it's clearer when google needs permission to save your family file. mostly felt on iphone.",
        },
      },
    ],
  },
  {
    version: '2026.06.18.2',
    date: '2026-06-18',
    month: '18 june 2026',
    spotlight: true,
    summary: {
      en: 'Introducing - Beanie Lists!',
      beanie: 'introducing - beanie lists!',
    },
    features: [
      {
        icon: '🧾',
        title: { en: 'Beanie Lists', beanie: 'beanie lists' },
        description: {
          en: 'Shared checklists for the little things that make up life - groceries, before school, packing, chores, and more. Set a list with a due date, or assign a repeating list to yourself or your partner that automatically resets itself each cycle. Sort by category, assign an owner, and link lists directly to your travel plans or activities.',
          beanie:
            'shared checklists for the little things that make up life - groceries, before school, packing, chores, and more. set a list with a due date, or assign a repeating list to yourself or your partner that automatically resets itself each cycle. sort by category, assign an owner, and link lists directly to your travel plans or activities.',
        },
        tryItRoute: '/lists',
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.06.18',
    date: '2026-06-18',
    month: '18 june 2026',
    summary: {
      en: 'The Travel Plans badge now flags what still needs booking.',
      beanie: 'the travel plans badge now flags what still needs booking.',
    },
  },
  {
    version: '2026.06.15',
    date: '2026-06-15',
    month: '15 june 2026',
    spotlight: true,
    summary: {
      en: 'A smoother, more reliable setup - and a more fully translated app.',
      beanie: 'a smoother, more reliable setup - and a more fully translated app.',
    },
    features: [
      {
        title: { en: 'Smoother sign-up and joining', beanie: 'smoother sign-up and joining' },
        description: {
          en: 'Creating a family - or joining one by invite - is more reliable now, with fixes for a sign-up screen that could get stuck, especially on iPhone and Safari.',
          beanie:
            'creating a family - or joining one by invite - is more reliable now, with fixes for a sign-up screen that could get stuck, especially on iphone and safari.',
        },
      },
      {
        title: { en: 'Fuller Chinese translation', beanie: 'fuller chinese translation' },
        description: {
          en: 'If you use beanies in Chinese, the whole app is now translated - we cleaned up screens that were still showing English or garbled text.',
          beanie:
            'if you use beanies in chinese, the whole app is now translated - we cleaned up screens that were still showing english or garbled text.',
        },
      },
      {
        icon: '💬',
        title: { en: 'Join us on Discord', beanie: 'join us on discord' },
        description: {
          en: "Get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
          beanie:
            "get the latest beanies news and tell us what's working (or not) - report any issues or share feedback, and help shape what's next.",
        },
        cta: {
          label: { en: 'Join the Discord', beanie: 'join the discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  {
    version: '2026.06.14',
    date: '2026-06-14',
    month: '14 june 2026',
    spotlight: false,
    summary: {
      en: 'Reliability and behind-the-scenes improvements.',
      beanie: 'reliability and behind-the-scenes improvements.',
    },
  },
  {
    version: '2026.06.12.2',
    date: '2026-06-12',
    month: '12 june 2026',
    spotlight: false,
    summary: {
      en: "The connection to your family data file is now more reliable, so you'll be asked to reconnect and sign in far less often.",
      beanie:
        "the connection to your family data file is now more reliable, so you'll be asked to reconnect and sign in far less often.",
    },
  },
  {
    version: '2026.06.12',
    date: '2026-06-12',
    month: '12 june 2026',
    spotlight: false,
    summary: {
      en: "The app now stays in portrait, so it won't flip when your phone's rotation is locked.",
      beanie:
        "the app now stays in portrait, so it won't flip when your phone's rotation is locked.",
    },
  },
  // 2026.06.08 "magic beans got smarter" note PARKED 2026-06-12 — AI reader is
  // soft-launched, not announced. Copy preserved in `deploys.parked.ts`.
  {
    version: '2026.06.07.2',
    date: '2026-06-07',
    month: '7 june 2026',
    spotlight: false,
    summary: {
      en: 'Help us grow beanies.family together on Discord.',
      beanie: 'help us grow beanies.family together on discord.',
    },
    features: [
      {
        icon: '💬',
        title: {
          en: 'Join the beanies community',
          beanie: 'join the beanies community',
        },
        description: {
          en: "We're building a community of early beanie families on Discord - help shape what we build, swap tips, hear what's coming next, or just have a chat. All our early beans are welcome. Come say hi.",
          beanie:
            "we're building a community of early beanie families on discord - help shape what we build, swap tips, hear what's coming next, or just have a chat. all our early beans are welcome. come say hi.",
        },
        cta: {
          label: { en: 'Join us on Discord', beanie: 'join us on discord' },
          href: 'https://beanies.family/discord',
        },
      },
    ],
  },
  // 2026.06.07 "magic beans" launch spotlight PARKED 2026-06-12 — AI reader is
  // soft-launched, not announced. Copy preserved in `deploys.parked.ts`.
  // ⚠️ Re-launch under a FRESH version/date — re-adding 2026.06.07 won't
  // re-announce (already seen; de-dupes by version). See deploys.parked.ts.
  {
    version: '2026.06.05',
    date: '2026-06-05',
    month: '5 june 2026',
    spotlight: true,
    summary: {
      en: 'Keep your booking documents right with your trips.',
      beanie: 'keep your booking documents right with your trips.',
    },
    features: [
      {
        title: {
          en: 'Attach documents to your travel plans',
          beanie: 'attach documents to your travel plans',
        },
        description: {
          en: 'Add the images and PDFs of your bookings - e-tickets, hotel confirmations, rental agreements - onto each flight, stay, or transfer, so the paperwork is always there when you need it.',
          beanie:
            'add the images and pdfs of your bookings - e-tickets, hotel confirmations, rental agreements - onto each flight, stay, or transfer, so the paperwork is always there when you need it.',
        },
      },
    ],
  },
  {
    version: '2026.06.04',
    date: '2026-06-04',
    month: '4 june 2026',
    summary: {
      en: 'Minor bug fixes and improvements.',
      beanie: 'minor bug fixes and improvements.',
    },
  },
  {
    version: '2026.05.31',
    date: '2026-05-31',
    month: '31 may 2026',
    summary: {
      en: "Travel ideas can be skipped now, and the travel badge counts what's still open.",
      beanie: "travel ideas can be skipped now, and the travel badge counts what's still open.",
    },
  },
  {
    version: '2026.05.29',
    date: '2026-05-29',
    month: '29 may 2026',
    spotlight: true,
    summary: {
      en: "Today's tip lives in the bell.",
      beanie: "today's tip lives in the bell.",
    },
    features: [
      {
        title: {
          en: "Today's tip lives in the bell",
          beanie: "today's tip lives in the bell",
        },
        description: {
          en: "Each day brings a small tip from the beanies in your notification bell. Tap to read the full tip and try the feature it points to. Tips stay in your bell after you've read them, so you can always scroll back to one you liked. Turn them off in Settings if you'd rather not.",
          beanie:
            "each day brings a small tip from the beanies in your notification bell. tap to read the full tip and try the feature it points to. tips stay in your bell after you've read them, so you can always scroll back to one you liked. turn them off in settings if you'd rather not.",
        },
      },
      {
        title: {
          en: 'Mobile header has room to breathe',
          beanie: 'mobile header has room to breathe',
        },
        description: {
          en: 'The greeting on smaller phones no longer gets cut off. The peek-a-boo beanie eyes are still in the side menu and on every figure you tap.',
          beanie:
            'the greeting on smaller phones no longer gets cut off. the peek-a-boo beanie eyes are still in the side menu and on every figure you tap.',
        },
      },
    ],
  },
  {
    version: '2026.05.27',
    date: '2026-05-27',
    month: '27 may 2026',
    spotlight: true,
    // `summary` = the at-a-glance bell-row line. `features` = the headline +
    // detail block(s) in the note body (one here; list more for a multi-feature
    // deploy). See `scripts/deploy/release-note-guide.md`.
    summary: {
      en: 'Notifications are here!',
      beanie: 'notifications are here!',
    },
    features: [
      {
        icon: '🔔',
        title: {
          en: 'Notifications are here!',
          beanie: 'notifications are here!',
        },
        description: {
          en: "A friendly bell in the header now keeps track of what needs you: tasks coming due, things a family member assigns you, events you're part of, and what's new. Nothing slips through the cracks.",
          beanie:
            "a friendly bell in the header now keeps track of what needs you: tasks coming due, things a family member assigns you, events you're part of, and what's new. nothing slips through the cracks.",
        },
      },
    ],
  },
  // Newest first. The deploy skill prepends new entries here. A significant note
  // pairs a one-line `summary` (the bell row) with `features` (headline + detail
  // block per new thing — list several for a multi-feature deploy), e.g.:
  // {
  //   version: '2026.05.27',
  //   date: '2026-05-27',
  //   month: '27 may 2026',
  //   spotlight: true, // omit/false for minor "fixes & improvements" notes
  //   summary: { en: 'A short, warm one-liner.', beanie: 'a short, warm one-liner.' },
  //   features: [
  //     {
  //       title: { en: 'Short bold headline', beanie: 'short bold headline' },
  //       description: {
  //         en: 'A concise sentence on what it is and why it helps the family.',
  //         beanie: 'a concise sentence on what it is and why it helps the family.',
  //       },
  //       // icon: '✨',          // optional lead emoji (shown for a single-feature note)
  //       // tryItRoute: '/path', // optional "try it →" deep-link
  //     },
  //   ],
  // },
  //
  // A minor "fixes & improvements" deploy stays summary-only (no `features`,
  // `spotlight` omitted): { ..., summary: { en: '...', beanie: '...' } }.
];
