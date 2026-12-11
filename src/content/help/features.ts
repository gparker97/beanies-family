import type { HelpArticle } from './types';
import { ADDRESS_SUGGESTIONS_HELP_LIVE, APPLE_CALENDAR_IMPORT_HELP_LIVE } from './liveFlags';

// View-only external calendars (#145). Published 2026-11-23, in the same change that
// flipped the `viewOnlyCalendars` flag in `src/config/featureFlags.committed.ts` after
// Google approved the `calendar.events.readonly` scope. Setting this back to false takes
// the article out of the index, search, sitemap and llms-full through the spread at the
// end of FEATURES_ARTICLES (the same pattern as `CALENDAR_SYNC_HELP_LIVE` in security.ts).
const VIEW_ANOTHER_CALENDAR_HELP_LIVE = true;
const VIEW_ANOTHER_CALENDAR_ARTICLE: HelpArticle = {
  slug: 'view-another-calendar',
  category: 'features',
  title: 'View Any Google Calendar',
  excerpt:
    'Add any Google calendar as view only, one that is shared with you, like a grandparent’s, or one you can sign in to, like a work calendar, so its events show on your family calendar. beanies.family never changes it.',
  icon: '\u{1F440}',
  readTime: 5,
  updatedDate: '2026-12-03',
  sections: [
    {
      type: 'paragraph',
      content:
        'Some of the plans that matter most to your family live in a calendar you do not own: a grandparent’s babysitting days, a partner’s work calendar. If you are working out who has school pickup, it helps to see those events right next to your own. <strong>View only</strong> lets you add any Google calendar you can see: one that is shared with you, or one in a Google account you can sign in to, such as a work account. Its events show on your family calendar, the Nook and the beanie wall.',
    },
    {
      type: 'paragraph',
      content:
        'By the end of this guide you will have that calendar showing on yours, set up the way you like, and you will know exactly what beanies.family reads from it.',
    },
    { type: 'heading', content: 'Before you start', level: 2, id: 'before-you-start' },
    {
      type: 'paragraph',
      content:
        'The calendar has to be in the <strong>Google Calendar list</strong> of the account you sign in with. A calendar in an account of your own, such as a work account, is already there: sign in with that account when you add it. For a calendar that belongs to someone else, ask its owner to <strong>share it with your Google account</strong> (they can choose <strong>See all event details</strong> or <strong>See only free/busy</strong>), then accept the invitation or add it in Google Calendar so it appears under <strong>Other calendars</strong>. beanies.family can only offer calendars that are already in the list, and not one your family already syncs to or views.',
    },
    { type: 'heading', content: 'Adding the calendar', level: 2, id: 'adding' },
    {
      type: 'steps',
      content: '',
      items: [
        'Go to <strong>Settings</strong> and open the <strong>Calendars</strong> card',
        'Tap <strong>Add a Calendar</strong>, then choose <strong>Google Calendar</strong>',
        'Under <strong>How Should beanies.family Use It?</strong>, choose <strong>View Only</strong>',
        'Pick the Google account the calendar is shared with, or tap <strong>Use a Different Google Account</strong>, then follow Google’s sign-in',
        'Choose the calendar from the list and tap <strong>Connect Calendar</strong>',
      ],
    },
    {
      type: 'paragraph',
      content:
        'Only a member who can manage the pod can add a view only calendar or change its settings. Anyone can disconnect a calendar they connected themselves. Everyone else sees them but cannot change them.',
    },
    { type: 'heading', content: 'What view only means', level: 2, id: 'what-it-means' },
    {
      type: 'list',
      content: '',
      items: [
        'Its events appear with <strong>soft stripes</strong> and the calendar’s name, so you can tell them from your own activities at a glance.',
        'They <strong>cannot be changed in beanies.family</strong>: no editing, deleting, dragging or resizing. Tap one to see its details, with a link to open it in Google Calendar.',
        'beanies.family <strong>never changes anything in Google</strong>, and never adds your activities to a view only calendar.',
        'On the beanie wall, tapping one opens its details with no PIN and no link to Google.',
      ],
    },
    { type: 'heading', content: 'Show Details or Show as Busy Only', level: 2, id: 'detail-level' },
    {
      type: 'paragraph',
      content:
        'Each calendar has a detail setting in <strong>Settings → Calendars</strong>. <strong>Show Details</strong> shows the title, time and place. <strong>Show as Busy Only</strong> shows just the time and the calendar’s name, which suits a work calendar. A calendar that was shared with you as <strong>busy times only</strong> always shows as busy, and the setting is locked. An event the owner marked private also shows as busy only. Events Google added from an email, such as a dinner booking or a flight, show their details only on a calendar you own, even though Google marks them private by default. On a calendar someone shared with you, even with permission to make changes, they show as busy only.',
    },
    { type: 'heading', content: 'The two switches and color', level: 2, id: 'color-and-switches' },
    {
      type: 'list',
      content: '',
      items: [
        '<strong>Include in Daily Briefing</strong>: adds that calendar’s events for today to your daily briefing. Off by default.',
        '<strong>Include in Home-Screen Widgets</strong>: shows them in your home-screen widgets. Off by default. To do this, beanies.family saves that calendar’s events <strong>on that device</strong> for the widget. They stay on the device and never go to your family file or a server.',
      ],
    },
    {
      type: 'paragraph',
      content:
        'Pick a <strong>Color</strong> for each view only calendar so you can tell several apart. The first one starts out a soft gray.',
    },
    { type: 'heading', content: 'Who sees these events', level: 2, id: 'who-sees' },
    {
      type: 'callout',
      content:
        'Everyone in your family sees the events of a view only calendar. Before you add one, check with its owner. beanies.family does not contact them. A child’s widget and daily briefing never include these events.',
      title: 'Check with the calendar’s owner',
      icon: '\u{1F465}',
    },
    { type: 'heading', content: 'What beanies.family reads', level: 2, id: 'what-it-reads' },
    {
      type: 'paragraph',
      content:
        'For a view only calendar, beanies.family reads each event’s <strong>title, time, location and link</strong>. It never reads descriptions or guest lists. The events are kept only on each device while the app is in use, and never in your family file or on a beanies.family server.',
    },
    {
      type: 'paragraph',
      content:
        'Signing in lets your family’s devices read <strong>that Google account’s calendars</strong>, but beanies.family only fetches the ones you add.',
    },
    { type: 'heading', content: 'Clashes', level: 2, id: 'clashes' },
    {
      type: 'paragraph',
      content:
        'If a family activity overlaps an event on a view only calendar, you see the same small overlap mark as for your other calendars. Open the activity and the message names the calendar it overlaps. <strong>This is OK</strong> works as it does for any clash. Read more in <a href="/help/security/external-calendar-clash-nudge">Clash Warnings From Your Other Calendars</a>.',
    },
    { type: 'heading', content: 'If something looks off', level: 2, id: 'messages' },
    {
      type: 'list',
      content: '',
      items: [
        '<strong>No longer shared with you</strong>: the owner stopped sharing the calendar. Tap <strong>Disconnect</strong>, and ask them to share it again if you still need it.',
        '<strong>Sign in again to keep seeing this calendar</strong>: Google needs you to approve access again. Tap <strong>Reconnect</strong> and sign in.',
        '<strong>Couldn’t refresh just now. Showing the last update.</strong>: a hiccup reaching Google. It tries again by itself.',
      ],
    },
    { type: 'heading', content: 'Removing a calendar', level: 2, id: 'disconnect' },
    {
      type: 'paragraph',
      content:
        'In <strong>Settings → Calendars</strong>, tap the calendar under <strong>View Only</strong> to open it, then tap <strong>Disconnect</strong> and confirm. Its events disappear for the whole family. Nothing changes in Google, and a calendar you also sync to keeps working.',
    },
    { type: 'heading', content: 'What’s next?', level: 2, id: 'whats-next' },
    {
      type: 'list',
      content: '',
      items: [
        '<a href="/help/features/import-your-google-calendar">Import your Google Calendar</a>: bring your own events across, once',
        '<a href="/help/features/import-a-calendar-file">Import a Calendar File</a>: bring events in from Apple Calendar, Outlook, TimeTree, Cozi and more',
        '<a href="/help/security/google-calendar-sync">How beanies Syncs Your Activities to Google Calendar</a>: how your activities get to your calendar',
      ],
    },
  ],
};

// Address suggestions and call links (#150). Hidden until its feature flag ships
// (see ADDRESS_SUGGESTIONS_HELP_LIVE in ./liveFlags.ts); the spread at the end of
// FEATURES_ARTICLES keeps it out of the index, search, sitemap and llms-full until then.
const ADDRESS_SUGGESTIONS_ARTICLE: HelpArticle = {
  slug: 'address-suggestions-and-call-links',
  category: 'features',
  title: 'Address Suggestions and Call Links',
  excerpt:
    'Pick a suggested place while you type an address, keep your own unit or room detail, and paste a video call link that shows up as Join Call.',
  icon: '\u{1F4CD}',
  readTime: 4,
  updatedDate: '2026-11-18',
  sections: [
    {
      type: 'paragraph',
      content:
        'Typing a full address on a phone is fiddly, and the unit number or room is the part people forget. When you type in a location or address field, beanies.family can suggest matching places from <strong>Google Maps</strong>. Pick one and the address fills in, the map link opens that exact place, and any detail you typed, like a block, unit or room, stays visible right under it.',
    },
    {
      type: 'paragraph',
      content:
        'By the end of this guide you will know how to pick a place, keep your own words, take a picked place back off, and add a video call link to an activity.',
    },
    { type: 'heading', content: 'Where it works', level: 2, id: 'where' },
    {
      type: 'list',
      content: '',
      items: [
        'The <strong>Location or Link</strong> field on an activity',
        'Locations, accommodation and transport addresses, and trip ideas in <a href="/help/features/travel-plans-and-vacations">travel plans</a>',
        'The <strong>Address</strong> on an <a href="/help/features/emergency-contacts">emergency contact</a>',
      ],
    },
    { type: 'heading', content: 'Picking a suggested place', level: 2, id: 'picking' },
    {
      type: 'steps',
      content: '',
      items: [
        'Start typing in the field. After three characters, suggestions appear in a list under it',
        'Type the unit, block or room too if you like, for example <em>127 south bridge road block 48 unit 04-19 function room</em>',
        'Tap a suggestion. The field shows the full address, and the part the suggestion did not include, <em>block 48 unit 04-19 function room</em>, appears on its own line below it',
        'Edit that line if you want to change it, then save as usual',
      ],
    },
    {
      type: 'paragraph',
      content:
        'The map link now opens that exact place in Google Maps, and your unit or room detail shows beside the address everywhere the location is shown. If you pick a business or another named place, like a restaurant, its name is kept above the address. Nothing you typed is thrown away.',
    },
    { type: 'heading', content: 'Keeping exactly what you typed', level: 2, id: 'keep-typed' },
    {
      type: 'paragraph',
      content:
        'You never have to accept a suggestion. Tap <strong>Keep what I typed</strong> at the bottom of the list, or just carry on and save. The text is kept exactly as you typed it, and the map link searches for it, as it always has.',
    },
    { type: 'heading', content: 'Removing a picked place', level: 2, id: 'removing' },
    {
      type: 'paragraph',
      content:
        'Tap the <strong>Remove</strong> button on the picked place to go back to plain typing. If you are still in the same edit, your original text comes back. If you come back to it later, the saved address and detail are put back in the box as ordinary text. Either way, no characters are lost.',
    },
    { type: 'heading', content: 'Adding a video call link', level: 2, id: 'call-links' },
    {
      type: 'paragraph',
      content:
        'The activity field is called <strong>Location or Link</strong> because it takes either, or both. Paste a Zoom, Google Meet, Microsoft Teams, Webex, VooV (Tencent Meeting), FaceTime, Whereby or similar link and the activity shows a <strong>Join Call</strong> button. Any other web link shows as a link you can tap. A pasted Google Maps link shows as a map link. A line under the field tells you what beanies.family understood.',
    },
    {
      type: 'paragraph',
      content:
        'If the field holds an address and a link, both show. A link is never sent off to a map search. On the beanie wall a call shows by its service name, with no link to tap. When magic beans reads an invitation that has a video call link, beanies.family puts the link with the location, so the new activity shows <strong>Join Call</strong>.',
    },
    { type: 'heading', content: 'What is sent, and how to turn it off', level: 2, id: 'privacy' },
    {
      type: 'callout',
      content:
        'To find matches, <strong>what you type in a location field is sent to Google Maps</strong>, along with your app language and your family’s home town as a rough hint (rounded to about a kilometre, plus its country). Nothing else about you or your family is sent: no names, no family id, and never your device’s location. Text that contains a link is never sent. The address you pick is saved in your family’s own data.',
      title: 'Sent to Google Maps',
      icon: '\u{1F512}',
    },
    {
      type: 'paragraph',
      content:
        'A pod manager can turn this off. Go to <strong>Settings</strong>, open the <strong>Region and Holidays</strong> drawer and switch off <strong>Address Suggestions</strong>. Nothing is sent after that, on any device in the family, and the fields go back to plain typing. Addresses you already picked keep working. Members who are not pod managers can see the switch but not change it.',
    },
    {
      type: 'paragraph',
      content:
        'The same goes when you are offline: the field works as a plain box, and nothing is sent. Read more in the <a href="/privacy">privacy policy</a>.',
    },
    { type: 'heading', content: 'What’s next?', level: 2, id: 'whats-next' },
    {
      type: 'list',
      content: '',
      items: [
        '<a href="/help/features/family-planner-and-activities">Family planner and activities</a>: where the location and link live',
        '<a href="/help/features/weather-on-the-wall-and-nook">Weather on the wall and Nook</a>: where the home town is set',
      ],
    },
  ],
};

// Apple Calendar import on iPhone and iPad (#160). Gated by APPLE_CALENDAR_IMPORT_HELP_LIVE,
// which follows the committed `appleCalendarImport` flag. The labels in <strong> are the
// `en` values of `calendarDevice.*` in `uiStrings.ts`.
const IMPORT_FROM_APPLE_CALENDAR_ARTICLE: HelpArticle = {
  slug: 'import-from-apple-calendar',
  category: 'features',
  title: 'Import from Apple Calendar',
  excerpt:
    'On an iPhone or iPad, bring events across from the calendars on your device with one permission tap, review them first, and undo the import if you change your mind. No file needed.',
  icon: '\u{1F4C5}',
  readTime: 5,
  updatedDate: '2026-12-09',
  sections: [
    {
      type: 'paragraph',
      content:
        'If your family schedule lives in Apple Calendar, you should not have to retype it. On the beanies.family app for iPhone and iPad, you can read the calendars on your device, choose the events you want, and bring them across as ordinary activities. No file to export and no Mac needed.',
    },
    {
      type: 'paragraph',
      content:
        'By the end of this guide you will have your chosen Apple Calendar events on your family calendar, and you will know exactly what beanies.family does and does not touch.',
    },
    { type: 'heading', content: 'Importing your events', level: 2, id: 'how-to-import' },
    {
      type: 'steps',
      content: '',
      items: [
        'Open the beanies.family app on your iPhone or iPad',
        'Go to <strong>Settings</strong> and open the <strong>Calendars</strong> card',
        'Tap <strong>Import Events</strong>, then choose <strong>From Apple Calendar</strong>',
        'Read the short note and tap <strong>Continue</strong>. iOS asks if beanies.family may read your calendars; tap to allow it',
        'Choose the calendars you want (see below)',
        'Pick how far back to look: <strong>3, 6, 9 or 12 months</strong> of past events. Upcoming events come in too, up to 24 months ahead',
        'Review the list, then import the events you want',
      ],
    },
    {
      type: 'paragraph',
      content:
        'Only a family member who can manage the pod can import. Everyone in the family then sees the events. This import is only in the iPhone and iPad app. On the web or an Android phone, use <a href="/help/features/import-a-calendar-file">Import a Calendar File</a> instead.',
    },
    { type: 'heading', content: 'What the permission means', level: 2, id: 'permission' },
    {
      type: 'list',
      content: '',
      items: [
        'beanies.family reads the calendars on your device so you can choose events from them.',
        '<strong>Nothing in your calendar is changed.</strong> beanies.family never adds, edits or deletes anything in Apple Calendar.',
        'Your events are read on your device and <strong>are never uploaded to beanies servers</strong>. Only the events you choose to import are saved, inside your family pod.',
      ],
    },
    { type: 'heading', content: 'Choosing calendars', level: 2, id: 'choosing-calendars' },
    {
      type: 'list',
      content: '',
      items: [
        'Your ordinary calendars, such as Home, Work and Family, start <strong>ticked</strong>.',
        'Subscribed calendars, such as holidays or a sports team’s fixtures, start <strong>unticked</strong>. Tick one if you want its events too.',
        'The built-in Birthdays calendar is not offered.',
      ],
    },
    { type: 'heading', content: 'The review screen', level: 2, id: 'review' },
    {
      type: 'list',
      content: '',
      items: [
        'Three counts sit at the top and work as filters: <strong>Will Import</strong>, <strong>Already Here</strong> and <strong>Can’t Import</strong>.',
        'Events are grouped by month. Use the search box to find one, <strong>select all</strong> to tick everything shown, or tick events one by one.',
        'beanies guesses a <strong>category</strong> for each event from its title. Tap the category on a row to change it.',
        '<strong>Who are these for?</strong> starts as Everyone. Choose specific family members if the events belong to them.',
        'Anything that cannot come across is listed under <strong>Can’t Import</strong> with the reason.',
      ],
    },
    {
      type: 'paragraph',
      content:
        'It is the same review screen as the calendar file import, so the details in <a href="/help/features/import-a-calendar-file#review">The review screen</a> and <a href="/help/features/import-a-calendar-file#what-comes-across">What comes across</a> apply here too.',
    },
    { type: 'heading', content: 'A one-time copy, not a sync', level: 2, id: 'one-time' },
    {
      type: 'callout',
      content:
        'This copies your events once. Changes you make in Apple Calendar later do not arrive in beanies.family, and changes in beanies.family do not go back to Apple Calendar. To pick up new events, run the import again. Events that are already here show under <strong>Already Here</strong>, so you never get second copies.',
      title: 'Run it again any time',
      icon: '\u{1F501}',
    },
    { type: 'heading', content: 'Removing an import', level: 2, id: 'remove' },
    {
      type: 'paragraph',
      content:
        'Changed your mind? Go to <strong>Settings → Calendars</strong>, open the import under <strong>Imported</strong> and tap <strong>Remove this import</strong>. It works just like removing a file import: see <a href="/help/features/import-a-calendar-file#remove">Removing an import</a>.',
    },
    {
      type: 'heading',
      content: 'Turning calendar access back on',
      level: 2,
      id: 'calendar-access',
    },
    {
      type: 'paragraph',
      content:
        'If you tapped Don’t Allow, or chose a lower level of access, you can change it any time. Go to <strong>Settings › beanies.family › Calendars</strong> in iOS and choose <strong>Full Access</strong>. beanies.family needs full access because iOS only lets an app read events when it has it. iOS restarts the app when you change this setting, which is normal. Then open <strong>Import Events</strong> and choose <strong>From Apple Calendar</strong> again.',
    },
    { type: 'heading', content: 'What’s next?', level: 2, id: 'whats-next' },
    {
      type: 'list',
      content: '',
      items: [
        '<a href="/help/features/import-a-calendar-file">Import a Calendar File</a>: for Outlook, TimeTree, Cozi and other apps',
        '<a href="/help/features/import-your-google-calendar">Import your Google Calendar</a>: the one-time import straight from Google',
      ],
    },
  ],
};

export const FEATURES_ARTICLES: HelpArticle[] = [
  {
    slug: 'transfers-and-credit-card-payments',
    category: 'features',
    title: 'Transfers & credit-card payments',
    excerpt:
      'Move money between your own accounts — and pay down or spend on a credit card — so every balance stays right.',
    icon: '\u{1F504}',
    readTime: 3,
    updatedDate: '2026-07-08',
    sections: [
      {
        type: 'paragraph',
        content:
          'Sometimes money just moves from one of your accounts to another — savings from checking, cash to a family member, or a payment to your credit card. A <strong>transfer</strong> records exactly that: it takes the amount out of one account and puts it into the other, in a single step.',
      },
      {
        type: 'heading',
        content: 'Move money between accounts',
        level: 2,
        id: 'transfers',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Tap <strong>Add transaction</strong>.',
          'At the top, choose <strong>🔄 Transfer</strong>.',
          'Pick the account the money leaves (<strong>From</strong>) and where it lands (<strong>To</strong>).',
          'Enter the amount and tap <strong>Add Transfer</strong>. Both balances update right away.',
        ],
      },
      {
        type: 'heading',
        content: 'Paying a credit card',
        level: 2,
        id: 'card-payments',
      },
      {
        type: 'paragraph',
        content:
          'Paying a card <em>is</em> a transfer — money leaves your checking or cash account and goes <strong>to</strong> the card. Choose your funding account as <strong>From</strong> and the card as <strong>To</strong>; the payment lowers what you owe on the card and the cash you paid with. beanies reminds you of this right under the destination.',
      },
      {
        type: 'heading',
        content: 'Spending on a credit card',
        level: 2,
        id: 'card-spending',
      },
      {
        type: 'paragraph',
        content:
          'To record a purchase you made on a card, add a normal <strong>expense</strong> and pick the card as the account. That raises what you owe on it — the mirror image of a payment. (When the money genuinely moves between two accounts, use a transfer instead.)',
      },
      {
        type: 'heading',
        content: 'Accounts in different currencies',
        level: 2,
        id: 'cross-currency',
      },
      {
        type: 'paragraph',
        content:
          "If the two accounts use different currencies, beanies converts the amount at today's rate and shows you exactly what will arrive before you save. If there's no rate for that pair yet, add one in <strong>Settings → Currencies</strong> and the transfer will convert automatically.",
      },
      {
        type: 'infoBox',
        content:
          'If you tracked a credit card or loan before this update by logging its spending directly on the card, take a quick look at that account’s balance once. Going forward, a purchase on a card raises what you owe and a payment lowers it — the way you’d expect.',
      },
    ],
  },
  {
    slug: 'planning-your-familys-meals',
    category: 'features',
    title: "Planning your family's meals",
    excerpt:
      "Plan the week from your cookbook — who's cooking what, when — and share it so nobody has to ask what's for dinner.",
    icon: '\u{1F372}',
    readTime: 5,
    updatedDate: '2026-09-30',
    sections: [
      {
        type: 'paragraph',
        content:
          "The <strong>Meal Planner</strong> (under 🌳 the Treehouse) lays your week out as a board — days across the top, meals down the side. Plan breakfast, lunch, dinner and as many snacks as you like, say who's cooking, and share the whole thing with the family.",
      },
      {
        type: 'heading',
        content: 'Add a meal',
        level: 2,
        id: 'add-a-meal',
      },
      {
        type: 'paragraph',
        content:
          'On a computer, drag a recipe from your cookbook straight onto a day. On a phone, tap a slot and pick one. If the recipe is not in your cookbook yet, just type its name — beanies adds it as a quick recipe you can fill in later.',
      },
      {
        type: 'list',
        content: '',
        items: [
          "<strong>Who's cooking</strong> — assign a cook; it shows on the meal and in that person's daily briefing (no phone reminder in this version).",
          "<strong>Who's eating</strong> — pick family members, and add guests by name for the night someone's over.",
          '<strong>Eating out, leftovers or skipping?</strong> — drop one of those in instead of a recipe. No recipe needed.',
        ],
      },
      {
        type: 'heading',
        content: 'Mark a meal cooked',
        level: 2,
        id: 'mark-cooked',
      },
      {
        type: 'paragraph',
        content:
          "Open a planned meal and tap <strong>Mark cooked</strong>. beanies opens the cook-log so you can give it a quick rating — that entry is saved to the recipe's history, so your cookbook remembers how it went.",
      },
      {
        type: 'heading',
        content: 'Copy a week & share',
        level: 2,
        id: 'copy-and-share',
      },
      {
        type: 'paragraph',
        content:
          'Had a good week? Tap <strong>Copy last week</strong> to reuse it — meals and cooks come across, ready to tweak. You can also open any past week from the arrows and copy it forward. Tap <strong>Share</strong> to send the plan to the family over WhatsApp, Messages or wherever you chat.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Share</strong>: turns the whole week into a friendly one-page picture and sends it on, so you can drop it straight into WhatsApp, Messages or email.',
          '<strong>Export as PDF</strong>: makes the same one-page week as a PDF, perfect for printing and sticking on the fridge. In a browser on a computer or tablet it saves the PDF; in the tablet app it opens your share sheet. On a phone only Share shows, as a round icon.',
        ],
      },
      {
        type: 'infoBox',
        content:
          "Copying a week <strong>replaces</strong> whatever was already planned in the target week — beanies warns you first. Anything you'd already marked cooked keeps its history. The picture and PDF are made <strong>on your device</strong> — nothing about your plan is uploaded to make them, and they always show the whole week (not a single day).",
      },
      {
        type: 'heading',
        content: 'Make a Shopping List for the Week',
        level: 2,
        id: 'shopping-list',
      },
      {
        type: 'paragraph',
        content:
          'Tap <strong>🛒 Shopping List</strong> at the top of the Meal Planner to turn the week you are looking at into one shopping list. The number on the button is how many recipes it will use. With no recipes planned that week, the button is grayed out.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>One section per recipe, as written.</strong> A recipe planned twice in the week is one section. Every ingredient is listed exactly as the recipe has it: beanies never changes an amount. Eating out, leftovers and skipped meals are left out.',
          '<strong>Cook ×N says how many batches.</strong> beanies compares how many people are eating at each meal (the family members picked, plus guests) with the number the recipe serves, rounds up to whole batches for each meal, and adds those up. Tacos for 5 on Tuesday and 3 on Friday, from a recipe that serves 4, is 2 batches plus 1: <strong>Cook ×3</strong>. A recipe with no servings set counts as one batch per meal.',
          '<strong>Nobody picked means everyone.</strong> If no one is picked under Who’s eating, the whole family is counted (plus any guests), and the meal shows as “Everyone”.',
          '<strong>Lines end in (×N).</strong> Every line of a ×3 recipe ends in “(×3)”, like “8 taco shells (×3)”, so the list still says to buy three lots once it is on the Lists page. A recipe cooked once has no suffix.',
          '<strong>In More Than One Meal.</strong> A line that is exactly the same in two recipes (say “1 cup basmati rice”) is put on one line at the top, with the recipes it came from. Its (×N) is the total across those recipes.',
          '<strong>✨ Find Duplicates.</strong> One tap asks magic beans to find the same item written differently, like “500 g ground beef” and “250 g lean ground beef”, and puts them on one line with both amounts. It is free and does not use your magic beans. Only the ingredient lines are sent, and it only groups your lines: it never makes up an amount.',
          '<strong>Split undoes a merge.</strong> Tap <strong>Split</strong> under a merged line to put its lines back in their recipes.',
          '<strong>Review before it is written.</strong> Untick what you already have (each section has its own <strong>Untick All</strong>), change any line, add your own, then choose <strong>New List</strong> or <strong>Add to a List</strong>. Adding to a list does not check for doubles, so add before you go shopping.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'You can also see a single meal’s ingredients without leaving the planner: open the meal and they are listed under the recipe with that meal’s Cook ×N. Who’s eating starts with everyone picked; tap <strong>Clear</strong> to pick just some people (it then reads <strong>Everyone</strong> to pick them all again), and the count updates straight away. Tap <strong>Add</strong> to put the ingredients on a shopping list; that happens straight away, whether or not you then save the meal.',
      },
      {
        type: 'infoBox',
        content:
          'Want batch counts for your family? Open the recipe, tap edit, and set <strong>Servings</strong> to the number of people it feeds. Without it, each meal counts as one batch.',
      },
    ],
  },
  {
    slug: 'notifications',
    category: 'features',
    title: 'Notifications & reminders — staying on top of what needs you',
    excerpt:
      "The bell in your header keeps track of what's coming due, assigned, and coming up — and the app can give you a timely heads-up before activities, travel and timed to-dos start.",
    icon: '\u{1F514}',
    readTime: 4,
    updatedDate: '2026-11-27',
    sections: [
      {
        type: 'paragraph',
        content:
          "Family life has a lot of moving parts. The notification bell in the top bar gathers the things that need <em>you</em> into one calm place, with warm orange ring-lines beside it when there's something unread. Tap it to open your notifications.",
      },
      {
        type: 'heading',
        content: 'What the bell shows',
        level: 2,
        id: 'what-it-shows',
      },
      {
        type: 'list',
        content: '',
        items: [
          "<strong>Tasks coming due</strong> — a to-do that's yours, with a due date: in the morning for all-day tasks, or about 30 minutes before for tasks with a time. If it slips past due, it's gently flagged as overdue.",
          '<strong>Tasks assigned to you</strong> — when a family member gives you something to do (and for your own no-deadline reminders, so they’re never lost).',
          "<strong>Events coming up</strong> — activities you're part of — whether you're going, dropping off, or picking up — around their reminder time.",
          "<strong>What's new</strong> — each beanies.family update now lives in the bell instead of popping up over your screen.",
          "<strong>Today's tip</strong> — one small tip a day from the beanies, with a 💡 icon. Tap to read the full tip and try the feature it points to.",
        ],
      },
      {
        type: 'heading',
        content: 'Reading, clearing, and re-opening',
        level: 2,
        id: 'reading',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Tap the <strong>bell</strong> to see your list, grouped by day.',
          'Tap any notification to open its details — that marks it read.',
          'From the details, tap <strong>Open</strong> to jump straight to the task or event, or <strong>Mark unread</strong> if you want to come back to it.',
          'Tap <strong>Mark all read</strong> to clear everything at once — the dot disappears everywhere.',
        ],
      },
      {
        type: 'heading',
        content: 'Reminders before things start',
        level: 2,
        id: 'reminders',
      },
      {
        type: 'paragraph',
        content:
          'On the beanies app (iOS and Android), you can get a notification <em>before</em> something starts — a drop-off, a flight, a timed to-do — so you leave and prepare on time, even when the app is closed. Reminders arrive ahead of the event, not the moment it begins.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Settings → Reminders</strong> and turn on <strong>Reminders on this device</strong>.',
          'The first time, your phone asks permission to send notifications — tap <strong>Allow</strong>.',
          'Under <strong>How much notice?</strong>, choose how far ahead each kind arrives.',
        ],
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Activities</strong> use the reminder time set on each activity, so you can give an important one more notice.',
          '<strong>Travel</strong> reminds you before each departure — flights and cruises two hours ahead by default, trains and ferries one hour, all adjustable.',
          '<strong>Timed to-dos</strong> (ones with a time) remind you a set amount before they’re due.',
          '<strong>Family Flight Arrivals</strong> tells you before someone lands on their flight home, so you can leave for the airport on time: one hour ahead by default, adjustable under <strong>How much notice before landing</strong>. Everyone at home gets it, children included; the people on the flight do not. The same switch also shows the landing in your daily briefing and in the bell, so turning it off removes all three on this device. The notification uses the planned landing time, unless the app has been open to see a newer estimate from the airline.',
        ],
      },
      {
        type: 'infoBox',
        content:
          'Reminders are per-device: turning them off on your phone doesn’t affect your tablet or your partner’s phone. Each device sends its own, from the same family plan.',
        title: 'Set per device',
        icon: '\u{1F4F1}',
      },
      {
        type: 'infoBox',
        content:
          'If notifications are switched off for beanies in your phone’s settings, reminders can’t be sent — but nothing is lost: the bell and your daily briefing still show everything the moment you open the app. Turn them back on any time in your device’s notification settings.',
        title: 'If reminders are off',
        icon: '\u{1F514}',
      },
      {
        type: 'heading',
        content: 'A daily tip from the beanies',
        level: 2,
        id: 'daily-tip',
      },
      {
        type: 'paragraph',
        content:
          "Once a day, the beanies drop a small tip in the bell: a feature you might've missed, a habit that helps, a corner of the app worth exploring. Each tip has a 💡 icon and a <strong>try it →</strong> link to the spot it talks about.",
      },
      {
        type: 'paragraph',
        content:
          "Tips stay in the bell after you've read them, so you can always scroll back to one you liked. If you'd rather not see new ones, turn them off in <strong>Settings → Appearance → Daily Tips</strong>. The tips already in your bell stay there; only future ones stop appearing.",
      },
      {
        type: 'infoBox',
        content:
          'Tips are per-device: you may see a different tip on your phone than on your laptop. That keeps them light, just a small daily nudge wherever you happen to open the app.',
        title: 'One tip per device, per day',
        icon: '\u{1F4A1}',
      },
      {
        type: 'infoBox',
        content:
          "Reading a notification on one device clears the dot on your others — your read-state travels with your family file. (Your family already shares the underlying tasks and events; only which ones you've read is added.)",
        title: 'It follows you across devices',
        icon: '\u{1F4F1}',
      },
      {
        type: 'infoBox',
        content:
          'The bell and your daily briefing work everywhere — phone, tablet and the web app. The timed reminders described above are delivered by the iOS and Android apps; on the web the same items still appear in your briefing when you open beanies.',
        title: 'Where reminders reach you',
        icon: '\u{1F331}',
      },
    ],
  },
  {
    slug: 'home-screen-widgets',
    category: 'features',
    title: "Put your family's day on your home screen",
    excerpt:
      "A beanies widget shows today's plan right on your phone's Home Screen, so you can see what's on without opening the app, and one tap takes you to the right screen.",
    icon: '\u{1F4F1}',
    readTime: 5,
    updatedDate: '2026-11-14',
    sections: [
      {
        type: 'paragraph',
        content:
          "Most days you only need a quick look: what's on, who is dropping off, what's for dinner. A beanies widget puts that on your Home Screen, so you can glance at your phone and know. Tap any part of it and beanies opens on the right screen.",
      },
      {
        type: 'heading',
        content: 'Add the widget on iPhone',
        level: 2,
        id: 'add-on-iphone',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Touch and hold an empty spot on your Home Screen until the icons start to wiggle.',
          'Tap the <strong>+</strong> in the corner.',
          'Search for <strong>beanies</strong>.',
          'Swipe to choose a size, then tap <strong>Add Widget</strong>.',
        ],
      },
      {
        type: 'heading',
        content: 'Add the widget on Android',
        level: 2,
        id: 'add-on-android',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Touch and hold an empty spot on your Home screen.',
          'Tap <strong>Widgets</strong>.',
          'Find <strong>beanies</strong> and drag the widget onto your screen.',
          'Choose what it shows on the setup screen, then save.',
        ],
      },
      {
        type: 'infoBox',
        content:
          'Widgets are per-device: adding one to your phone does not add one to anyone else’s. Each device shows its own, from your family plan. On iPhone, widgets need iOS 17 or later.',
        title: 'Set per device',
        icon: '\u{1F4F1}',
      },
      {
        type: 'heading',
        content: 'Three sizes',
        level: 2,
        id: 'sizes',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Small</strong> shows the date, the weather, how many things are on today, and the next thing coming up, even when that is later in the week. That is the <strong>Your day</strong> focus; set <strong>Focus</strong> to <strong>To-dos</strong> and it shows how many to-dos you have, then the to-dos themselves, with "N more" when they do not all fit.',
          "<strong>Medium</strong> shows your calendar, with drop-offs and pick-ups, tonight's dinner, and your to-dos underneath.",
          '<strong>Large</strong> shows the same, with room for more of the week and more to-dos.',
        ],
      },
      {
        type: 'heading',
        content: 'Focus on your day or your to-dos',
        level: 2,
        id: 'focus',
      },
      {
        type: 'paragraph',
        content:
          'Each widget has a <strong>Focus</strong> setting, the first row of its settings. <strong>Your day</strong> is the layout described below: the calendar on top, the to-dos underneath. <strong>To-dos</strong> puts your to-dos at the top instead, with no blank calendar space above them. On the medium and large widgets they are grouped under <strong>overdue</strong>, <strong>due today</strong> and <strong>coming up</strong>, starting from the top. When there is nothing to do, the widget says "all clear".',
      },
      {
        type: 'paragraph',
        content:
          'With the To-dos focus you can add two optional extras, both off to start: <strong>Upcoming events</strong>, a short list of what is coming up under your to-dos, and <strong>Tonight’s meal</strong>. Neither shows on the small widget. Choosing To-dos swaps the Your day part switches for these two, and each focus remembers its own settings.',
      },
      {
        type: 'paragraph',
        content:
          'On the medium and large widgets, tap a to-do and beanies opens on it; a tap on the small widget opens your To-Dos page. You cannot tick a to-do off from the widget. A child’s widget always stays on Your day. Settings belong to each widget, so two widgets on the same phone can each have a different focus.',
      },
      {
        type: 'heading',
        content: 'Your calendar first, your to-dos underneath',
        level: 2,
        id: 'calendar-and-to-dos',
      },
      {
        type: 'paragraph',
        content:
          'With the Your day focus the widget is always laid out the same way. <strong>The calendar is at the top:</strong> today’s activities, family trips ("day 3 of 6"), including ones you are not on, and birthdays. When today is quiet, the rest of the week fills the space, each day under its own date, with <strong>tomorrow</strong> marked, so you always know when you are looking ahead.',
      },
      {
        type: 'paragraph',
        content:
          '<strong>To-dos and lists sit underneath</strong>, in the same place every time. To-dos, helpful hints, reminders and lists share one order: overdue first, then what is due today, then anything without a date, then what is due later. A to-do with a <strong>Show from</strong> date waits until that day. When there are to-dos, they always keep a little room, and "2 more" tells you how many did not fit.',
      },
      {
        type: 'paragraph',
        content:
          'On Android the calendar scrolls through the week while the to-dos stay put. On iPhone, widgets cannot scroll, so the widget shows as much as fits and <strong>later ›</strong> opens beanies for the rest. Nothing is ever squeezed in: if it does not fit, it is left out, so the text stays easy to read.',
      },
      {
        type: 'heading',
        content: 'What the widget shows',
        level: 2,
        id: 'what-the-widget-shows',
      },
      {
        type: 'paragraph',
        content:
          'The widget shows the whole family’s calendar, so every activity is there. The to-dos and lists underneath are the same ones as in your daily briefing on the Nook: yours, anything nobody has been given, and your children’s. A child’s routine stays off your widget unless <strong>Keep parents posted</strong> is on for it, or it was missed. You can also pick which parts show: the plan, who is where, dinner, to-dos and lists, trips and birthdays, and helpful hints. To change the text, choose a <strong>Text size</strong>: Automatic, Standard, Large or Larger. With <strong>Automatic</strong>, a widget whose Focus is To-dos shows a short list in bigger text on the medium and large sizes, and everywhere else it matches Standard. Pick Standard, Large or Larger for a fixed size. A widget whose text size was already set keeps that size until you pick Automatic. Bigger text means fewer rows fit, never squashed ones, and the widget also follows your phone’s own text size. Set the <strong>Background</strong> to 70% or 40% to let your wallpaper show through (100% is solid).',
      },
      {
        type: 'steps',
        content: '',
        items: [
          '<strong>iPhone:</strong> touch and hold the widget, then tap <strong>Edit Widget</strong>.',
          '<strong>Android:</strong> you choose when you add it. To change it later, touch and hold the widget, then tap its settings or reconfigure option.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Chores from <a href="/help/features/the-choreboard">The Choreboard</a> show among the to-dos as one row per person for today, like <strong>Juno · 2 left</strong> with the time of day, or <strong>Juno · done</strong> once they are finished. They follow the same rule as your briefing: a child’s chores reach a grown-up’s widget only with <strong>Keep Parents Posted</strong> on, or once a time of day has ended with some undone. For now, tapping a chore row opens the Nook.',
      },
      {
        type: 'heading',
        content: 'Weather on your widget',
        level: 2,
        id: 'weather',
      },
      {
        type: 'paragraph',
        content:
          'The weather shows beside the date on the medium and large widgets, and on the small widget in the spot where a peek at what is coming used to be. The peek returns whenever there is no weather to show. It comes from your family’s home town, which is set once for everyone in <strong>Settings → Region &amp; Holidays</strong>. Until a home town is set, no weather is shown.',
      },
      {
        type: 'paragraph',
        content:
          'When a reading gets old, the widget shows how old it is. After a longer while the current temperature is hidden, and today’s high and low stay.',
      },
      {
        type: 'heading',
        content: 'Lock-screen widgets on iPhone',
        level: 2,
        id: 'lock-screen',
      },
      {
        type: 'paragraph',
        content:
          'On iPhone you can also add a small beanies widget to your Lock Screen. Because anyone can read a Lock Screen, these widgets show only your own events, your children’s and the ones you drive, never another adult’s. The inline and rectangular ones show the current temperature along with your next pick-up or the next thing on. The circle shows one thing at a glance, and you choose which.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Touch and hold the circle widget, then tap <strong>Edit Widget</strong>.',
          'Tap <strong>Show</strong> and choose an option.',
        ],
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Next up</strong> shows when your next thing starts.',
          '<strong>Next handoff</strong> shows when you next drop off or pick up.',
          '<strong>To-dos left</strong> shows how many are due today.',
          '<strong>Things left</strong> shows how much of today is still to come.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Android has no lock-screen widget, so the circle and the lock-screen temperature are iPhone only. If you would rather keep event titles private when the phone is locked, open <strong>Settings → Reminders</strong> and turn off <strong>Show event titles on the lock screen</strong>. The widget then shows only times and first names.',
      },
      {
        type: 'heading',
        content: 'What a child sees',
        level: 2,
        id: 'children',
      },
      {
        type: 'paragraph',
        content:
          'When a child is signed in, the widget shows only their own day, in bigger type. It does not show other family members, to-dos or hints.',
      },
      {
        type: 'heading',
        content: 'Taps and the occasional hiccup',
        level: 2,
        id: 'taps-and-hiccups',
      },
      {
        type: 'list',
        content: '',
        items: [
          'Tap an event to open that day in the calendar; dinner opens the meal planner; what is due opens your to-dos.',
          'Tap the date, or <strong>later ›</strong>, to open today in the calendar.',
          'If the widget says <strong>open beanies to refresh</strong>, it could not read its information. Opening beanies fixes it.',
          'If it says <strong>sign in to see your day</strong>, you are signed out. Open beanies and sign in.',
        ],
      },
      {
        type: 'callout',
        icon: '\u{1F512}',
        title: 'Private to your phone',
        content:
          'The widget’s copy of the day stays on your phone. It never includes money information, and it is removed when you sign out.',
      },
    ],
  },
  {
    slug: 'helpful-hints',
    category: 'features',
    title: 'Helpful Hints — gentle reminders before the things that matter',
    excerpt:
      'Ahead of birthdays, parties, and trips, beanies can drop a gentle, clearly-marked suggestion into your family to-do list — buy a present, start packing, check passports — so the obvious prep never slips.',
    icon: '\u{1F4A1}',
    readTime: 3,
    updatedDate: '2026-11-01',
    sections: [
      {
        type: 'paragraph',
        content:
          'Some prep is obvious in hindsight: a present before a birthday, a bag before a trip, passports before you fly. Helpful Hints notices what is coming up on your calendar and quietly adds a suggested to-do a little ahead of time, so nothing important gets forgotten in the rush.',
      },
      {
        type: 'heading',
        content: 'What is a hint, and how is it different from my own to-dos?',
        level: 2,
        id: 'what-is-a-hint',
      },
      {
        type: 'paragraph',
        content:
          'A hint is a suggested to-do beanies added for you — not something you typed. It sits at the top of your to-do list in a soft warm card with a <strong>Hint</strong> tag and a little icon, so it never looks like one of your own tasks. It also shows in your daily briefing on the Family Nook, framed as <em>Helpful hint: …</em>, after your other items for the day. Tap the <strong>?</strong> beside it any time to remember what it is. Each hint also gives you a gentle notification around the time it appears, using your normal reminder settings.',
      },
      {
        type: 'heading',
        content: 'What can I do with a hint?',
        level: 2,
        id: 'keep-or-dismiss',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Keep it</strong> (the 📌 button) — the hint becomes a normal to-do you own: assign it, add a due time, tick it off. It keeps a small marker so you remember where it came from.',
          '<strong>Dismiss it</strong> (the ✕ button on your to-do list, in the to-do\u2019s details, or in your daily briefing) — one tap and it is gone for the whole family, no confirmation, with an Undo in the message that follows. It will not come back for that event.',
          '<strong>Ignore it</strong> — do nothing, and the hint quietly disappears on its own once the event has passed. It never nags and never turns red.',
        ],
      },
      {
        type: 'heading',
        content: 'Which events create hints?',
        level: 2,
        id: 'which-events',
      },
      {
        type: 'list',
        content: '',
        items: [
          "<strong>Birthdays</strong>: a couple of weeks before a family member's birthday, the grown-ups get a nudge to plan a present or party.",
          '<strong>Parties &amp; celebrations</strong>: a couple of days before a birthday party, wedding, or other celebration on the calendar, the people going get a gift reminder.',
          '<strong>Anniversaries</strong>: a couple of weeks ahead, a nudge to plan something. Anniversaries now live under <strong>Occasions</strong> in the activity form and keep this two-week hint.',
          '<strong>Occasion heads-up</strong>: a week before a birthday, a day to remember or another occasion for someone outside your family, a nudge goes to whoever is remembering it, or to all the grown-ups if nobody is.',
          '<strong>Big occasions</strong>: a month before a round birthday (30, 40, 50 and so on) or a big anniversary (10, 25, 40, 50, 60, 70 or 75 years), you get an earlier nudge so there is time to plan. Like other surprise hints, it stays off the family wall.',
          '<strong>Trips</strong> — a week before you travel, a reminder to check passports, visas and travel insurance; a couple of days before, a nudge to start packing.',
        ],
      },
      {
        type: 'heading',
        content: 'How do I turn hints on or off?',
        level: 2,
        id: 'settings',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Settings → Reminders</strong> and find <strong>Helpful Hints</strong>.',
          'The main switch turns hints on or off <strong>for the whole family</strong>. Off means no hints are created, and any not-yet-kept hints disappear for everyone.',
          'Below it, each kind of hint has its own switch. These control whether <em>you</em> get a notification for that kind on <em>this</em> device.',
        ],
      },
      {
        type: 'infoBox',
        content:
          'The birthday person never sees their own present hint — so a surprise stays a surprise. It shows up only for the grown-ups planning it.',
        title: 'Surprises stay secret',
        icon: '\u{1F381}',
      },
      {
        type: 'infoBox',
        content:
          'A hint\u2019s title is fixed on the day it appears. If you add a year to an occasion later (so it can say \u201cturns 60\u201d), the new wording shows from next year\u2019s hint.',
        title: 'Adding a year later',
        icon: '\u{1F4C5}',
      },
      {
        type: 'infoBox',
        content:
          'The per-kind switches only silence <em>your</em> notifications on the device you change them on. The hint itself still appears in the shared family to-do list for everyone — you just will not be pinged about it.',
        title: 'Your notifications, your device',
        icon: '\u{1F4F1}',
      },
    ],
  },
  {
    slug: 'managing-accounts',
    category: 'features',
    title: 'Managing Accounts',
    excerpt:
      'Add bank accounts, credit cards, investments, and more. Track balances across your entire family.',
    icon: '\u{1F3E6}',
    readTime: 3,
    updatedDate: '2026-03-09',
    sections: [
      {
        type: 'heading',
        content: 'Account types',
        level: 2,
        id: 'account-types',
      },
      {
        type: 'paragraph',
        content:
          'beanies.family supports a range of account types to match your real-world finances:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Checking</strong> \u2014 Everyday spending accounts',
          '<strong>Savings</strong> \u2014 Savings and deposit accounts',
          '<strong>Credit Card</strong> \u2014 Credit cards (treated as liabilities)',
          '<strong>Investment</strong> \u2014 Brokerage and investment accounts',
          '<strong>Crypto</strong> \u2014 Cryptocurrency wallets and exchanges',
          '<strong>Cash</strong> \u2014 Physical cash on hand',
          '<strong>Loan</strong> \u2014 Mortgages, personal loans, etc. (treated as liabilities)',
          '<strong>Other</strong> \u2014 Anything else',
        ],
      },
      {
        type: 'heading',
        content: 'Adding an account',
        level: 2,
        id: 'adding-account',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Go to <strong>Accounts</strong> in the Piggy Bank section',
          'Click <strong>Add Account</strong>',
          'Choose the account type, name, currency, and starting balance',
          'Assign it to a family member',
          'Toggle <strong>Include in Net Worth</strong> if it should count towards your totals',
        ],
      },
      {
        type: 'infoBox',
        content:
          'Credit cards and loans are automatically subtracted from your net worth. Their balance represents what you owe.',
        title: 'Liabilities',
        icon: '\u{1F4B3}',
      },
    ],
  },
  {
    slug: 'recording-transactions',
    category: 'features',
    title: 'Recording Transactions',
    excerpt:
      'Track income, expenses, and transfers between accounts with categories and recurring schedules.',
    icon: '\u{1F4B8}',
    readTime: 3,
    updatedDate: '2026-11-18',
    sections: [
      {
        type: 'heading',
        content: 'Transaction types',
        level: 2,
        id: 'transaction-types',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Income</strong> \u2014 Money coming in (salary, freelance, gifts, etc.)',
          '<strong>Expense</strong> \u2014 Money going out (groceries, bills, entertainment, etc.)',
          '<strong>Transfer</strong> \u2014 Moving money between your own accounts',
        ],
      },
      {
        type: 'heading',
        content: 'Adding a transaction',
        level: 2,
        id: 'adding-transaction',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Go to <strong>Transactions</strong> in the Piggy Bank section',
          'Click <strong>Add Transaction</strong>',
          'Choose the type (income, expense, or transfer)',
          'Select the account, enter the amount, and pick a category',
          'Add a date and optional description',
        ],
      },
      {
        type: 'callout',
        content:
          'Have a bank statement? Import it instead of typing: beanies reads it and shows you every line to check first. See <a href="/help/features/import-a-bank-statement">Import a Bank Statement with Magic Beans</a>.',
        title: 'Import instead of typing',
        icon: '\u{1F3E6}',
      },
      {
        type: 'heading',
        content: 'Recurring transactions',
        level: 2,
        id: 'recurring',
      },
      {
        type: 'paragraph',
        content:
          'For regular income or bills, toggle <strong>Recurring</strong> when creating a transaction, then choose how it repeats. The common cadences — daily, weekly, every 2 weeks, monthly, yearly — are one tap. Pick <strong>Custom</strong> for anything else: every few weeks or months, specific weekdays, or the day of the month it lands on.',
      },
      {
        type: 'paragraph',
        content:
          'A monthly schedule can land <strong>on a set date</strong> (for example the 23rd) or <strong>on a weekday</strong> (for example the 4th Sunday). To keep it valid in every month, the set-date option tops out at the 28th, with a <strong>last day of the month</strong> choice for month-ends. The schedule follows the start date you choose, and a plain-language summary shows exactly what you set as you build it.',
      },
      {
        type: 'paragraph',
        content:
          'You can also decide when it <strong>ends</strong>: never, on a specific date, or after a set number of times. Recurring transactions are generated automatically and show up on your calendar in the Family Planner.',
      },
      {
        type: 'heading',
        content: 'Categories',
        level: 2,
        id: 'categories',
      },
      {
        type: 'paragraph',
        content:
          'Transactions are organised into categories (Housing, Food, Transport, etc.) for budgeting and reporting. Each category has a colour and icon for easy visual identification.',
      },
      {
        type: 'paragraph',
        content:
          'When you add a new income or expense, beanies picks a category from the description as you type and shows it under the field, with the word it picked from. Tap <strong>Change</strong> to choose another: a category you pick yourself always wins, and editing a saved transaction never changes its category. The category list has a search box at the top, so you can find a category by its name or by any related word.',
      },
    ],
  },
  {
    slug: 'setting-and-tracking-goals',
    category: 'features',
    title: 'Setting & Tracking Goals',
    excerpt:
      'Set savings goals, debt payoff targets, and purchase plans. Track progress with visual indicators.',
    icon: '\u{1F3AF}',
    readTime: 3,
    updatedDate: '2026-03-09',
    sections: [
      {
        type: 'heading',
        content: 'Goal types',
        level: 2,
        id: 'goal-types',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Savings</strong> \u2014 Save towards a target amount',
          '<strong>Debt Payoff</strong> \u2014 Track progress paying down a debt',
          '<strong>Investment</strong> \u2014 Grow an investment to a target value',
          '<strong>Purchase</strong> \u2014 Save up for a specific purchase',
        ],
      },
      {
        type: 'heading',
        content: 'Creating a goal',
        level: 2,
        id: 'creating-goal',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Go to <strong>Goals</strong> in the Piggy Bank section',
          'Click <strong>Add Goal</strong>',
          'Name your goal, set the target amount, and pick a type',
          'Optionally set a deadline and priority level',
          'Assign it to a family member or keep it as a family-wide goal',
        ],
      },
      {
        type: 'heading',
        content: 'Tracking progress',
        level: 2,
        id: 'tracking-progress',
      },
      {
        type: 'paragraph',
        content:
          "Update the current amount as you make progress. The goal card shows a visual progress bar and percentage. When you hit 100%, you'll see a celebration animation!",
      },
      {
        type: 'infoBox',
        content:
          'Set priority to <strong>Critical</strong> or <strong>High</strong> to pin goals to the top of your list and see them on the dashboard.',
        title: 'Tip',
        icon: '\u{1F4A1}',
      },
    ],
  },
  {
    slug: 'budgets-and-category-limits',
    category: 'features',
    title: 'Budgets & Category Limits',
    excerpt:
      'Set monthly budgets with per-category spending limits. Track your pace throughout the month.',
    icon: '\u{1F4B5}',
    readTime: 4,
    popular: true,
    updatedDate: '2026-03-09',
    sections: [
      {
        type: 'heading',
        content: 'Budget modes',
        level: 2,
        id: 'budget-modes',
      },
      {
        type: 'paragraph',
        content: 'beanies.family offers two budget modes:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Fixed amount</strong> \u2014 Set a specific monthly spending limit (e.g. $3,000)',
          '<strong>Percentage of income</strong> \u2014 Set a savings target as a percentage, and the spending budget is calculated from your actual income (e.g. save 20% = spend 80%)',
        ],
      },
      {
        type: 'heading',
        content: 'Category limits',
        level: 2,
        id: 'category-limits',
      },
      {
        type: 'paragraph',
        content:
          'Within your budget, you can set limits for individual spending categories (e.g. $500 for Food, $200 for Entertainment). Category cards show a progress bar and status:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>OK</strong> \u2014 Under 75% of the limit',
          '<strong>Warning</strong> \u2014 Between 75% and 100%',
          '<strong>Over</strong> \u2014 Exceeded the limit',
        ],
      },
      {
        type: 'heading',
        content: 'Pace status',
        level: 2,
        id: 'pace-status',
      },
      {
        type: 'paragraph',
        content:
          'The budget summary card shows your <strong>pace status</strong> \u2014 how your spending compares to where you should be at this point in the month:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Great</strong> \u2014 Well under pace',
          '<strong>On Track</strong> \u2014 Spending is roughly on pace',
          '<strong>Caution</strong> \u2014 Slightly ahead of pace',
          '<strong>Over Budget</strong> \u2014 Already exceeded your monthly budget',
        ],
      },
    ],
  },
  {
    slug: 'family-todo-lists',
    category: 'features',
    title: 'Family To-Do Lists',
    excerpt:
      'Create tasks, assign them to family members, set due dates, and track what gets done. Your shared family task board.',
    icon: '\u2705',
    readTime: 6,
    popular: true,
    updatedDate: '2026-11-10',
    sections: [
      {
        type: 'heading',
        content: 'Why to-do lists?',
        level: 2,
        id: 'why-todos',
      },
      {
        type: 'paragraph',
        content:
          'Family life runs on small tasks \u2014 pick up milk, sign the permission slip, call the dentist. The <strong>Family To-Do</strong> page gives everyone a shared place to track what needs doing, who\u2019s responsible, and what\u2019s already been ticked off. No more sticky notes on the fridge.',
      },
      {
        type: 'heading',
        content: 'Creating a to-do',
        level: 2,
        id: 'creating',
      },
      {
        type: 'paragraph',
        content:
          'There are three ways to add a to-do, all from the To-Do page: the <strong>+ Add To-do</strong> button, the quick-add bar, or <strong>\u2728 Magic beans</strong>. Whichever you use, the new to-do (the topmost of them, when magic beans adds several) is scrolled into view and glows for a moment so you can see where it landed, unless a member filter is hiding it.',
      },
      {
        type: 'heading',
        content: 'With the Add To-do button',
        level: 3,
        id: 'creating-sidebar',
      },
      {
        type: 'paragraph',
        content:
          'Use this when you already know the details. It opens a side panel with room for everything at once.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Go to <strong>To-Do</strong> in the Treehouse section of the sidebar',
          'Tap <strong>+ Add To-do</strong> at the top right of the page (on a phone it is the round <strong>+</strong> button)',
          'Type the task in <strong>What needs to be done?</strong>',
          'Optionally add a <strong>description</strong> (any links you paste become buttons), choose <strong>who</strong> it is for, and set a <strong>due date</strong>. Once a date is set you can also pick a <strong>time</strong>',
          'Tap <strong>Add To-do</strong> to save it',
        ],
      },
      {
        type: 'paragraph',
        content:
          'On your phone, the <strong>To-do</strong> tile in the quick-add menu (the orange <strong>+</strong> button) opens the same panel.',
      },
      {
        type: 'heading',
        content: 'With the quick-add bar',
        level: 3,
        id: 'creating-quick-bar',
      },
      {
        type: 'paragraph',
        content: 'The quick-add bar at the top of the list is the fastest way to jot down a task.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Type your task in the <strong>What needs to be done?</strong> field',
          'Optionally, click the \u{1F4C5} calendar icon to set a <strong>due date</strong>',
          'Optionally, use the assignee picker to assign the task to one or more family members',
          'Click <strong>Add</strong> (or press <strong>Enter</strong>) to create the task',
        ],
      },
      {
        type: 'heading',
        content: 'With magic beans',
        level: 3,
        id: 'creating-magic',
      },
      {
        type: 'paragraph',
        content:
          'Tap <strong>\u2728 Magic beans</strong> at the top of the page (or the magic beans card inside the Add To-do panel) and snap or share a note, a list or a school email. beanies reads it with <strong>To-do</strong> already picked, then shows you the to-dos it found to check before anything is saved.',
      },
      {
        type: 'infoBox',
        content:
          'You don\u2019t need to fill in everything upfront. A title is all that\u2019s required \u2014 you can always add a due date, assignee, or description later by tapping on the task.',
        title: 'Keep it simple',
        icon: '\u{1F4A1}',
      },
      {
        type: 'heading',
        content: 'Viewing and editing a to-do',
        level: 2,
        id: 'editing',
      },
      {
        type: 'paragraph',
        content:
          'Tap any task to open its detail panel. From here you can edit everything about the task:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Title</strong> \u2014 Click the title text to rename it',
          '<strong>Due date</strong> \u2014 Click to set or change when the task is due',
          '<strong>Due time</strong> \u2014 Appears once a due date is set. Pick a specific time if needed',
          '<strong>Show from</strong> \u2014 Appears once a due date is set. Choose the day the to-do starts showing on your daily briefing, the Nook and your widgets (see <em>When a to-do starts showing</em> below)',
          '<strong>Assignees</strong> \u2014 Assign the task to one or more family members',
          '<strong>Description</strong> \u2014 Add notes or extra details. Any links you include are automatically detected and shown as clickable buttons',
        ],
      },
      {
        type: 'paragraph',
        content:
          'The panel also shows who created the task and, if it\u2019s been completed, who completed it.',
      },
      {
        type: 'heading',
        content: 'Completing a to-do',
        level: 2,
        id: 'completing',
      },
      {
        type: 'paragraph',
        content: 'There are two ways to mark a task as done:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Tap the checkbox</strong> next to the task in the list \u2014 quick and satisfying',
          '<strong>Open the task</strong> and click <strong>Mark Completed</strong> at the bottom',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Either way, you\u2019ll get a little celebration and the task moves to the <strong>Completed</strong> section at the bottom of the page. Changed your mind? You can reopen a completed task from its detail panel or by tapping the undo button.',
      },
      {
        type: 'heading',
        content: 'Someday \u00b7 Maybe to-dos',
        level: 2,
        id: 'someday-maybe',
      },
      {
        type: 'paragraph',
        content:
          'Not everything on your mind is a real commitment. <strong>Someday \u00b7 Maybe</strong> is for the loose ideas \u2014 \u201ctake the kids camping\u201d, \u201cre-do the garden\u201d, \u201clearn to bake sourdough\u201d \u2014 things you\u2019d <em>like</em> to get to one day but aren\u2019t scheduling and might never do. They stay visible so you don\u2019t lose the idea, without cluttering your real task list.',
      },
      {
        type: 'paragraph',
        content:
          'It\u2019s the difference between \u201cbuy a birthday present\u201d \u2014 a real to-do, even if it doesn\u2019t have a date yet \u2014 and \u201clearn to bake sourdough\u201d, which is a lovely idea with no pressure attached. Both belong on the To-Do page; only one of them should be nagging you in your daily briefing.',
      },
      {
        type: 'paragraph',
        content: 'There are two ways to park a task as Someday \u00b7 Maybe:',
      },
      {
        type: 'list',
        content: '',
        items: [
          'Open the task and switch <strong>Track as</strong> from <strong>\u{1F4CB} To-do</strong> to <strong>\u{1F4AD} Someday \u00b7 Maybe</strong>',
          'On a computer, hover over a task in the list and tap the <strong>\u{1F4AD}</strong> button to park it \u2014 or the <strong>\u{1F4CB}</strong> button on a parked task to make it active again',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Someday \u00b7 Maybe tasks collect in their own <strong>\u{1F4AD} Someday \u00b7 Maybe</strong> section on the To-Do page, just below your open tasks. The section is always visible (it doesn\u2019t collapse) so the ideas stay in sight \u2014 but these tasks are deliberately kept <em>out of the way</em> everywhere you\u2019re meant to be focused: they don\u2019t appear in your <strong>daily briefing</strong>, the <strong>To-Do widget</strong> on the Family Nook, the planner sidebar, or the calendar.',
      },
      {
        type: 'infoBox',
        content:
          'Marking a task as Someday \u00b7 Maybe clears its due date and time \u2014 a someday item is, by definition, not scheduled. If you later switch it back to <strong>\u{1F4CB} To-do</strong>, it becomes a normal undated task and you can give it a due date again.',
        title: 'No due dates on someday tasks',
        icon: '\u{1F4A1}',
      },
      {
        type: 'paragraph',
        content:
          'You can still tick off a Someday \u00b7 Maybe task \u2014 it moves to <strong>Completed</strong> like any other. Reopen it and it returns to the Someday \u00b7 Maybe section, not your active list.',
      },
      {
        type: 'heading',
        content: 'Sorting and filtering',
        level: 2,
        id: 'sorting',
      },
      {
        type: 'paragraph',
        content: 'Use the <strong>Sort</strong> dropdown at the top-right to order your tasks:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Newest</strong> \u2014 Most recently created first (default)',
          '<strong>Oldest</strong> \u2014 Oldest tasks first',
          '<strong>Due Date</strong> \u2014 Soonest deadlines first, with undated tasks at the end',
        ],
      },
      {
        type: 'paragraph',
        content:
          'On desktop, you\u2019ll also see <strong>member filter chips</strong> below the sort menu. Tap a family member\u2019s name to see only their tasks.',
      },
      {
        type: 'heading',
        content: 'When a to-do starts showing',
        level: 2,
        id: 'show-from',
      },
      {
        type: 'paragraph',
        content:
          'A to-do with a due date shows on your daily briefing, the Nook and your widgets every day until it is done, tagged with its due date. <strong>Show from</strong> sits beside the due date and starts at today. Move it later, up to the due date, to keep the to-do out of the way until then. <strong>On the due date</strong> is the one-tap shortcut. A to-do is never hidden on or after its due date, and one with no due date always shows.',
      },
      {
        type: 'paragraph',
        content:
          'A repeating to-do has three choices instead of a date: <strong>On each due date</strong> (the default), <strong>Days before</strong> (from 1 to 30, starting at 3, so a monthly rent reminder can start showing on the 28th) and <strong>Every day</strong>.',
      },
      {
        type: 'paragraph',
        content:
          'The To-Do page always shows everything, in groups: <strong>Overdue</strong>, <strong>Due Today</strong>, <strong>Coming Up</strong> and <strong>Not Showing Yet</strong>. A to-do that is not showing yet is tagged with the day it starts, for example <em>Shows from Tue 24 Nov</em>. It still reminds you on time: the bell and phone reminders follow the due date and time, whatever Show from says.',
      },
      {
        type: 'heading',
        content: 'Overdue tasks',
        level: 2,
        id: 'overdue',
      },
      {
        type: 'paragraph',
        content:
          'If a task\u2019s due date has passed and it\u2019s still open, it\u2019s marked as <strong>overdue</strong> with an orange badge. Overdue tasks also appear in your <strong>daily briefing</strong> on the Family Nook so you don\u2019t lose track of them.',
      },
      {
        type: 'heading',
        content: 'Deleting a to-do',
        level: 2,
        id: 'deleting',
      },
      {
        type: 'paragraph',
        content:
          'Open the task and click the <strong>delete</strong> button in the bottom corner. You\u2019ll be asked to confirm before the task is permanently removed.',
      },
      {
        type: 'callout',
        content:
          'Deleting a task is permanent \u2014 it can\u2019t be undone. If you\u2019re not sure, consider marking it as completed instead so you have a record of it.',
        title: 'Heads up',
        icon: '\u26A0\uFE0F',
      },
      {
        type: 'heading',
        content: 'Repeating to-dos',
        level: 2,
        id: 'repeating',
      },
      {
        type: 'paragraph',
        content:
          'A to-do can repeat. Turn on <strong>Repeat This To-do</strong> when you add one, pick how often, and it stays a single to-do that moves to its next date each time it is done or skipped. Every repeating to-do in the family is listed in the <strong>Reminders</strong> section on a phone, or the <strong>Family Reminders</strong> panel on desktop. See <a href="/help/features/repeating-to-dos-and-card-reminders">Repeating to-dos and card reminders</a> for the details.',
      },
      {
        type: 'heading',
        content: 'To-dos linked to an activity',
        level: 2,
        id: 'linked-activity',
      },
      {
        type: 'paragraph',
        content:
          'When magic beans finds an activity and to-dos in the same note (a field trip letter with a permission slip to return, say), it saves the to-dos first and links them to the activity once you save it. <a href="/help/features/share-to-beanies">Share Something Straight to beanies</a> explains how that works.',
      },
      {
        type: 'list',
        content: '',
        items: [
          'In the list, a linked to-do shows a small chip with the activity\u2019s name and date. Tap it to open the activity in the planner.',
          'In the task\u2019s detail panel, the <strong>Linked Activity</strong> row does the same.',
          'If the activity is deleted, the chip simply disappears. The to-do stays.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Deleting an activity that still has open linked to-dos asks what should happen to them: <strong>Keep the to-dos</strong> (the default) or delete them too. To-dos that are already done are always kept. Deleting a to-do never touches its activity.',
      },
      {
        type: 'heading',
        content: 'See and add to-dos from the activity',
        level: 3,
        id: 'add-from-activity',
      },
      {
        type: 'paragraph',
        content:
          'Open any activity in the planner and its <strong>To-dos</strong> section lists everything linked to it, open ones first. Tick one off right there, or tap it to see the details. Ticking works from either place: the To-Dos page and the activity always agree.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open the activity in the planner',
          'Type the to-do in the <strong>Add a To-do</strong> row under To-dos',
          'Press Enter. It is linked to the activity straight away',
        ],
      },
      {
        type: 'paragraph',
        content:
          'A new to-do is given to you and due the day before the activity (or today, if that day has already passed). Change either one in the add row before you press Enter.',
      },
      {
        type: 'infoBox',
        content:
          'On a repeating activity, a to-do you add belongs to the session you opened: add \u201Cbring orange slices\u201D on Saturday the 10th and it shows on that Saturday only. To-dos that came from a shared note belong to the whole activity, so they show on every session with an <strong>Every Session</strong> tag. Deleting a single session never deletes its to-dos; they stay on your To-Dos page.',
        title: 'Repeating activities',
        icon: '\u{1F501}',
      },
      {
        type: 'heading',
        content: 'To-dos on the Family Nook',
        level: 2,
        id: 'nook-integration',
      },
      {
        type: 'paragraph',
        content:
          'Your open tasks also appear on the <strong>Family Nook</strong> homepage in the To-Do widget, with a quick-add bar so you can jot things down without leaving the Nook. Tasks assigned to you that are due today, overdue, due later, or without a due date also show up in your <strong>daily briefing</strong> (the orange box), unless you chose a later <strong>Show from</strong> date.',
      },
      {
        type: 'paragraph',
        content: 'Two of those rules go a little wider than "assigned to you":',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>A to-do assigned only to a child</strong> shows up in <em>every</em> grown-up’s daily briefing too — framed by the child’s name (<em>"Emma: wear AM uniform for school photos"</em>) — so the parent who actually has to make it happen sees it. The child still sees it as their own task. Want just one parent on the hook instead of all of them? Add that parent as an assignee alongside the child.',
          '<strong>A to-do with no assignee</strong> shows up for <em>everyone</em> (<em>"Buy milk (anyone can do this)"</em>) and stays there until someone ticks it off — so a loose task doesn’t fall through the cracks. Whoever does it gets the credit.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'The full briefing rules — dates, sorting, the five-item limit, medication reminders — are in the <a href="/help/how-it-works/your-daily-briefing">Your Daily Briefing</a> guide.',
      },
    ],
  },
  {
    slug: 'travel-plans-and-vacations',
    category: 'features',
    title: 'Travel Plans & Vacations',
    excerpt:
      'Plan family trips from start to finish \u2014 flights, hotels, transport, activities, and ideas \u2014 all in one place.',
    icon: '\u2708\uFE0F',
    readTime: 5,
    updatedDate: '2026-11-16',
    sections: [
      {
        type: 'heading',
        content: 'Why plan trips in beanies.family?',
        level: 2,
        id: 'why-travel',
      },
      {
        type: 'paragraph',
        content:
          'Planning a family trip usually means juggling flight confirmations in email, hotel bookings in a spreadsheet, and everyone\u2019s ideas in a group chat. <strong>Travel Plans</strong> brings it all together in one place \u2014 flights, stays, transport, activities, and your family\u2019s wish list \u2014 so nothing falls through the cracks.',
      },
      {
        type: 'heading',
        content: 'Creating a trip',
        level: 2,
        id: 'creating',
      },
      {
        type: 'paragraph',
        content:
          'The trip wizard walks you through five steps. You don\u2019t need to fill in everything at once \u2014 you can always come back and add details later.',
      },
      {
        type: 'heading',
        content: 'Step 1: Trip basics',
        level: 3,
        id: 'step-basics',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Go to <strong>Travel Plans</strong> in the Treehouse section',
          'Click <strong>Plan a Trip</strong>',
          'Give your trip a name (e.g., "Bali Spring Break")',
          'Pick a trip type \u2014 Fly & Stay, Cruise, Road Trip, Combo, Camping, or Adventure',
          'Choose which family members are going',
        ],
      },
      {
        type: 'heading',
        content: 'Step 2: Travel',
        level: 3,
        id: 'step-travel',
      },
      {
        type: 'paragraph',
        content:
          'Add your travel segments \u2014 flights, cruises, cars, trains, or ferries. For flights, you\u2019ll be asked if it\u2019s one-way or round trip, and the return flight is set up automatically. Each segment has fields for dates, times, booking references, and notes.',
      },
      {
        type: 'heading',
        content: 'Step 3: Stay',
        level: 3,
        id: 'step-stay',
      },
      {
        type: 'paragraph',
        content:
          'Add your accommodation \u2014 hotels, Airbnbs, campgrounds, or staying with family and friends. Check-in and check-out dates are pre-filled from your travel dates when possible. You can add the address, room type, confirmation number, and whether breakfast is included.' +
          (ADDRESS_SUGGESTIONS_HELP_LIVE
            ? ' As you type an address, beanies.family can suggest matching places from Google Maps; pick one to keep your room or unit detail on its own line. See <a href="/help/features/address-suggestions-and-call-links">Address suggestions and call links</a>.'
            : ''),
      },
      {
        type: 'heading',
        content: 'Step 4: Getting around',
        level: 3,
        id: 'step-transport',
      },
      {
        type: 'paragraph',
        content:
          'Add local transport \u2014 airport shuttles, rental cars, taxis, or buses. Include pickup times, booking references, and agency details so everything is in one place when you land.',
      },
      {
        type: 'heading',
        content: 'Step 5: Ideas',
        level: 3,
        id: 'step-ideas',
      },
      {
        type: 'paragraph',
        content:
          'This is the fun part! Add things your family wants to do \u2014 beaches, restaurants, excursions, shows. Each idea can have a category, estimated cost, and duration. Family members can vote on ideas with the \u2764\uFE0F heart button to help decide what makes the cut.',
      },
      {
        type: 'infoBox',
        content:
          'You can skip any step in the wizard and come back to it later. Click <strong>Save Vacation</strong> on the last step to save what you have, then edit anytime from the trip page.',
        title: 'No pressure',
        icon: '\u{1F60C}',
      },
      {
        type: 'heading',
        content: 'The trip timeline',
        level: 2,
        id: 'timeline',
      },
      {
        type: 'paragraph',
        content:
          'Once your trip is saved, you\u2019ll see a visual <strong>timeline</strong> showing everything in chronological order \u2014 flights, hotel check-ins, transport, and planned activities. Each segment is a collapsible card that you can tap to see full details or click <strong>Edit</strong> to change.',
      },
      {
        type: 'paragraph',
        content:
          'A segment\u2019s title is built from its details: a flight reads as its route (for example <strong>SIN \u2192 CAN</strong>), and a train or ferry as its stations. The same title shows on the calendar, the timeline, and your reminders. To call a segment something else, type your own <strong>Title</strong> in its edit drawer; clear it, or tap <strong>Use Automatic Title</strong>, to go back.',
      },
      {
        type: 'paragraph',
        content:
          'You can add more segments anytime using the <strong>+ add a plan</strong> button at the bottom of the timeline.',
      },
      {
        type: 'heading',
        content: 'Attaching booking documents',
        level: 2,
        id: 'attachments',
      },
      {
        type: 'paragraph',
        content:
          'Every travel segment, stay, and transport item can hold the original booking — attach <strong>images, screenshots, or PDFs</strong> of your airline e-ticket, hotel confirmation, or rental agreement so you can always refer back to the source. Open a segment’s edit drawer (or add it in the trip wizard), then drop files into <strong>Booking documents</strong> or tap to pick them. A \u{1F4CE} count appears on the segment card whenever it has attachments.',
      },
      {
        type: 'paragraph',
        content:
          'Tap an attachment to view it — images open in a full-screen lightbox, and PDFs open for reading (with an <strong>Open in new tab</strong> option on phones). Remove an attachment anytime from the segment’s edit drawer.',
      },
      {
        type: 'infoBox',
        content:
          'Attachments are stored in your family’s Drive folder the same way photos are — so cloud sync needs to be on. They are not separately encrypted, and anyone who has a file’s link can open it, so think before attaching something sensitive. Images are compressed automatically; PDFs are kept as-is, up to 25 MB each. Removing an attachment is reversible only within a short grace window before it’s cleaned up.',
        title: 'How attachments are stored',
        icon: '\u{1F510}',
      },
      {
        type: 'heading',
        content: 'Booking progress',
        level: 2,
        id: 'booking-progress',
      },
      {
        type: 'paragraph',
        content:
          'Each segment can be marked as <strong>Booked</strong> or <strong>Pending</strong>. The trip card and header show a progress bar (e.g., "3 of 5 booked") so you can see at a glance what still needs confirming. Items marked as pending show an <em>"items need booking"</em> badge.',
      },
      {
        type: 'heading',
        content: 'Accommodation gap warnings',
        level: 2,
        id: 'gaps',
      },
      {
        type: 'paragraph',
        content:
          'beanies.family automatically checks your accommodation dates against your trip dates. If there are nights where you don\u2019t have a place to stay, you\u2019ll see a \u{1F3E8} warning in the timeline with a quick link to add accommodation for those dates.',
      },
      {
        type: 'heading',
        content: 'Ideas and voting',
        level: 2,
        id: 'ideas',
      },
      {
        type: 'paragraph',
        content:
          'The <strong>Ideas</strong> panel (on the right side of the trip page, or below the timeline on mobile) is your family\u2019s shared wish list. Anyone can add ideas, and family members vote with the \u2764\uFE0F heart button. Ideas with the most votes float to the top, making it easy to see what everyone\u2019s excited about.',
      },
      {
        type: 'paragraph',
        content:
          'Ideas can be marked as <strong>Planned</strong> once you\u2019ve decided to do them. Planned ideas appear in a separate section so you can see what\u2019s confirmed versus what\u2019s still on the wish list.',
      },
      {
        type: 'heading',
        content: 'Lists for your trip',
        level: 3,
        id: 'trip-lists',
      },
      {
        type: 'paragraph',
        content:
          'Under the ideas, the <strong>Lists</strong> section keeps the trip\u2019s checklists with the trip: tap <strong>+ New List</strong>, pick a template such as <strong>Vacation Packing</strong>, or <strong>Attach a List</strong> you already have. You can also start one from <strong>+ Add a Plan</strong> \u2192 <strong>List</strong>. Tick items off right there, or open a list to edit it.',
      },
      {
        type: 'heading',
        content: 'Trip countdown',
        level: 2,
        id: 'countdown',
      },
      {
        type: 'paragraph',
        content:
          'Each upcoming trip shows a countdown badge \u2014 the number of days until your adventure begins. The message is personalised to your trip type: "5 days until takeoff!" for flights, "until we set sail!" for cruises, and so on. Past trips show a "Completed" badge instead.',
      },
      {
        type: 'heading',
        content: 'Past trips',
        level: 2,
        id: 'past-trips',
      },
      {
        type: 'paragraph',
        content:
          'Completed trips move to the <strong>Past Trips</strong> section at the bottom of the page. Click to expand and revisit the details \u2014 useful for rebooking a favourite hotel or remembering that amazing restaurant.',
      },
      {
        type: 'callout',
        content:
          'Upcoming trips also appear on the <strong>Family Nook</strong> homepage and across the <strong>Family Planner</strong> \u2014 as a countdown ribbon in the calendar\u2019s top bar and as a coloured band on the trip\u2019s actual dates in the calendar grid. Tap either one to jump to the full trip.',
        title: 'Nook and Planner integration',
        icon: '\u{1F3E0}',
      },
      {
        type: 'infoBox',
        content:
          'On a phone you can skip the app entirely: wherever the booking confirmation already is, tap <strong>Share</strong> and choose <strong>beanies.family</strong>. beanies reads it and opens this same form, filled in. See <strong>Share Something Straight to beanies</strong>.',
        title: 'Straight from another app',
        icon: '\u{1F4E4}',
      },
    ],
  },
  {
    slug: 'the-family-nook',
    category: 'features',
    title: 'The Family Nook \u2014 Your Home Base',
    excerpt:
      'Your family\u2019s homepage at a glance \u2014 what\u2019s happening today, upcoming events, to-dos, milestones, and finances, all in one place.',
    icon: '\u{1F3E1}',
    readTime: 5,
    popular: true,
    updatedDate: '2026-10-16',
    sections: [
      {
        type: 'heading',
        content: 'What is the Family Nook?',
        level: 2,
        id: 'what-is-it',
      },
      {
        type: 'paragraph',
        content:
          'The <strong>Family Nook</strong> is the first thing you see when you open beanies.family. Think of it as your family\u2019s home base \u2014 a single page that shows you everything that matters right now: today\u2019s schedule, open tasks, upcoming milestones, and a snapshot of your finances. Instead of jumping between different pages, the Nook brings the highlights to you.',
      },
      {
        type: 'heading',
        content: 'Your personal greeting',
        level: 2,
        id: 'greeting',
      },
      {
        type: 'paragraph',
        content:
          'At the top of the Nook, you\u2019ll see a welcome message with your name and today\u2019s date. It\u2019s a small touch, but it\u2019s your reminder that this space is personalised for <em>you</em>.',
      },
      {
        type: 'heading',
        content: 'The daily briefing',
        level: 2,
        id: 'daily-briefing',
      },
      {
        type: 'paragraph',
        content:
          'The warm orange box below the greeting is your <strong>daily briefing</strong>. It shows a daily motivational message and a quick count of today\u2019s activities and open tasks. If you have things that need your personal attention \u2014 a pickup, a drop-off, overdue tasks \u2014 they appear as tappable items right in the box.',
      },
      {
        type: 'infoBox',
        content:
          'The daily briefing is personal to you \u2014 each family member sees their own. Want to know exactly what appears here and why? See our <em>Your Daily Briefing</em> article in the How It Works section.',
        title: 'Learn more',
        icon: '\u{1F4D6}',
      },
      {
        type: 'heading',
        content: 'Your Beans',
        level: 2,
        id: 'your-beans',
      },
      {
        type: 'paragraph',
        content:
          'A scrollable row of family member avatars. Tap any member to jump to their profile on the Family page, or tap the <strong>+</strong> button at the end to add a new family member.',
      },
      {
        type: 'heading',
        content: 'Schedule cards',
        level: 2,
        id: 'schedule-cards',
      },
      {
        type: 'paragraph',
        content: 'Two side-by-side cards give you a quick view of what\u2019s coming up:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Today\u2019s Schedule</strong> \u2014 All activities and to-dos for today, sorted by time. If nothing\u2019s on, it\u2019ll say so.',
          '<strong>This Week</strong> \u2014 The next seven days of activities and tasks (up to six items). A <strong>Full Calendar \u2192</strong> link takes you to the Family Planner for the complete view.',
        ],
      },
      {
        type: 'paragraph',
        content: 'Tap any item in either card to open it directly.',
      },
      {
        type: 'heading',
        content: 'Upcoming vacation',
        level: 2,
        id: 'vacation-card',
      },
      {
        type: 'paragraph',
        content:
          'If you have an upcoming trip planned in <strong>Travel Plans</strong>, a card appears showing the trip name, dates, booking progress, and a countdown (e.g., "12 days until takeoff!"). Tap it to jump straight to the trip details. If no trips are planned, this card is hidden.',
      },
      {
        type: 'heading',
        content: 'Family To-Do',
        level: 2,
        id: 'todo-widget',
      },
      {
        type: 'paragraph',
        content:
          'A full-width widget showing your family\u2019s open tasks (up to eight). It includes its own quick-add bar, so you can jot down a task without leaving the Nook. You can check off tasks right from here, or tap one to see its full details. A <strong>View All \u2192</strong> link takes you to the full To-Do page.',
      },
      {
        type: 'heading',
        content: 'Milestones',
        level: 2,
        id: 'milestones',
      },
      {
        type: 'paragraph',
        content: 'The milestones card shows up to four upcoming events to look forward to:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Birthdays</strong> \u{1F382} \u2014 Any family member\u2019s birthday coming up in the next 30 days, with a countdown (e.g., "7 days away")',
          '<strong>Goal deadlines</strong> \u{1F3AF} \u2014 Active financial goals with upcoming target dates',
          '<strong>Completed goals</strong> \u2705 \u2014 Recently achieved goals get a well-deserved moment in the spotlight',
        ],
      },
      {
        type: 'heading',
        content: 'Piggy Bank',
        level: 2,
        id: 'piggy-bank',
      },
      {
        type: 'paragraph',
        content:
          'A compact finance snapshot showing your family\u2019s <strong>net worth</strong> and <strong>monthly budget progress</strong>. The net worth figure animates when it loads, and a monthly change indicator shows how things are trending. Tap <strong>Open Piggy Bank</strong> to go to the full financial dashboard.',
      },
      {
        type: 'callout',
        content:
          'The Piggy Bank card only appears for family members who have <strong>finance view</strong> permission. If you don\u2019t see it, check with the family owner about your role permissions in the Family page.',
        title: 'Finance permissions',
        icon: '\u{1F512}',
      },
      {
        type: 'heading',
        content: 'Recent Activity',
        level: 2,
        id: 'recent-activity',
      },
      {
        type: 'paragraph',
        content:
          'The last section shows recent happenings \u2014 completed tasks from the past week and your latest transactions. Tap any item to view its details. A <strong>See All \u2192</strong> link takes you to the full Transactions page.',
      },
      {
        type: 'heading',
        content: 'Weather',
        level: 2,
        id: 'weather',
      },
      {
        type: 'paragraph',
        content:
          'Once your family has set a home town, the Nook shows the weather too. On a phone it joins the date line at the top. On a desktop it appears as a small weather card with today\u2019s high and low and the next three days. If no home town is set yet, a gentle link takes you to Settings to add one. See <a href="/help/features/weather-on-the-wall-and-nook">Show the weather on the beanie wall and in the Nook</a>.',
      },
      {
        type: 'heading',
        content: 'First-time setup',
        level: 2,
        id: 'onboarding',
      },
      {
        type: 'paragraph',
        content:
          'The very first time you open the Nook after creating your pod, a setup wizard walks you through the basics \u2014 adding accounts, setting up recurring items, and inviting family members. You can skip any step and come back to it later. Once you finish (or skip), the wizard disappears and the full Nook is revealed.',
      },
    ],
  },
  {
    slug: 'family-planner-and-activities',
    category: 'features',
    title: 'Family Planner & Activities',
    excerpt:
      'Schedule lessons, appointments, and recurring activities for your family with calendar views and smart recurrence.',
    icon: '\u{1F4C5}',
    readTime: 5,
    updatedDate: '2026-11-18',
    sections: [
      {
        type: 'heading',
        content: 'Overview',
        level: 2,
        id: 'overview',
      },
      {
        type: 'paragraph',
        content:
          "The <strong>Family Planner</strong> is your calendar hub for scheduling and tracking family activities \u2014 lessons, sports, appointments, social events, and more. View your family's schedule at a glance with the month calendar, day agenda, and upcoming activities list.",
      },
      {
        type: 'heading',
        content: 'Creating activities',
        level: 2,
        id: 'creating',
      },
      {
        type: 'paragraph',
        content:
          'Click <strong>+ Add Activity</strong> to open the activity form. Give it a title, pick a category from the grouped list (appointments, lessons, sports, school, food, fun, occasions, parties, pets, work and more), and set a date. You can assign the activity to a specific family member and add a start/end time.',
      },
      {
        type: 'paragraph',
        content:
          'As you type the title of a new activity, beanies picks the category for you (<strong>Softball practice</strong> lands on Softball) and shows it under the title, with the word it picked from. Tap <strong>Change</strong> to choose another: a category you pick yourself always wins, and editing a saved activity never changes its category. To find a category quickly, type any related word into the search at the top of the list, such as <strong>ball</strong> for Softball and Baseball.',
      },
      {
        type: 'paragraph',
        content:
          'To set the time, tap the <strong>start time</strong>, then pick the hour and the minute, or tap a recent time. Your picks show in orange, and the time you already have shows in blue. Tap <strong>End time</strong> and the same sheet asks how long the activity lasts; tap a length, then <strong>Done</strong>. For anything else, type a time such as <strong>415p</strong>. Tap <strong>All day</strong> to skip times altogether. The end time follows the start until you set it yourself.',
      },
      {
        type: 'paragraph',
        content:
          'Activities can be <strong>one-off</strong> (a single date) or <strong>recurring</strong> (repeating on a schedule). Toggle between these modes at the top of the form.',
      },
      {
        type: 'heading',
        content: 'Occasions',
        level: 2,
        id: 'occasions',
      },
      {
        type: 'paragraph',
        content:
          'Use <strong>Occasions</strong> for birthdays, anniversaries and days to remember for people outside your pod, like friends, aunts and uncles. Pick Birthday, Anniversary, Remembrance or Other Occasion and the form fills in the rest: the activity is all-day, repeats every year, and reminds you at 9 AM on the day.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Who\u2019s remembering?</strong> starts as you. Change it if someone else in the family keeps track of this one.',
          '<strong>Year (optional).</strong> Add the year and the calendar can say \u201cturns 60\u201d, \u201c40th anniversary\u201d or \u201c10 years\u201d.',
          '<strong>Your own family\u2019s birthdays</strong> come from member profiles, so there is nothing to add here for them.',
          '<strong>Google Calendar</strong> shows the plain title without the age.',
        ],
      },
      {
        type: 'heading',
        content: 'Recurring activities',
        level: 2,
        id: 'recurring',
      },
      {
        type: 'paragraph',
        content: 'Recurring activities repeat on a schedule you define. Supported frequencies:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Weekly</strong> \u2014 Repeats every week. Select specific days (e.g., Monday and Wednesday) for multi-day schedules.',
          '<strong>Daily</strong> \u2014 Repeats every day.',
          '<strong>Monthly</strong> \u2014 Repeats on the same day each month.',
          '<strong>Yearly</strong> \u2014 Repeats on the same date each year.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'You can set an optional <strong>end date</strong> for recurring activities. No new occurrences will be generated after this date.',
      },
      {
        type: 'heading',
        content: 'Editing a single occurrence',
        level: 2,
        id: 'editing-occurrence',
      },
      {
        type: 'paragraph',
        content:
          "When you tap on an occurrence of a recurring activity and click <strong>Edit</strong>, you'll see three options:",
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>This Occurrence Only</strong> \u2014 Changes only this specific date. A one-off copy is created, leaving all other occurrences untouched.',
          '<strong>This & All Future</strong> \u2014 Splits the schedule at this date. The original ends the day before, and a new schedule starts from this date with your changes.',
          '<strong>All Occurrences</strong> \u2014 Updates the entire recurring template. Every past and future occurrence reflects the change.',
        ],
      },
      {
        type: 'callout',
        content:
          'The same options appear when deleting a recurring activity occurrence. You can remove just one date, end the schedule from a certain point, or delete the entire series.',
        title: 'Tip',
        icon: '\u{1F4A1}',
      },
      {
        type: 'paragraph',
        content:
          'Once a single session has been rescheduled or edited, opening it shows a small note (e.g. “Moved from Wed, 6 Mar”). From there you can <strong>Delete</strong> that session — which removes just it and leaves the rest of the series alone, and it won’t reappear — or tap <strong>Reset to series</strong> to put it back to its original recurring time. Delete means gone; reset means back to the series default.',
      },
      {
        type: 'heading',
        content: 'Activity details',
        level: 2,
        id: 'details',
      },
      {
        type: 'paragraph',
        content: 'Each activity can include additional details:',
      },
      {
        type: 'list',
        content: '',
        items: [
          ADDRESS_SUGGESTIONS_HELP_LIVE
            ? '<strong>Location or Link</strong> \u2014 Where the activity takes place, or a video call link. Suggested places from Google Maps appear as you type, and a pasted call link shows as <strong>Join Call</strong>. See <a href="/help/features/address-suggestions-and-call-links">Address suggestions and call links</a>.'
            : '<strong>Location</strong> \u2014 Where the activity takes place.',
          '<strong>Transport</strong> \u2014 Assign family members for dropoff and pickup.',
          '<strong>Instructor / Coach</strong> \u2014 Name and contact information.',
          '<strong>Notes</strong> \u2014 Any additional information.',
          '<strong>Fees</strong> \u2014 Track costs per session, month, or term.',
        ],
      },
      {
        type: 'heading',
        content: 'Calendar views',
        level: 2,
        id: 'calendar-views',
      },
      {
        type: 'paragraph',
        content:
          'A bar at the top of the planner stays with you as you scroll, so you always know which month, week, or day you\u2019re looking at. It has arrows and a <strong>Today</strong> button to move around, the Month / Week / Day switch, the family filter, and the <strong>+ Add</strong> button \u2014 all in one place.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Month</strong>: the whole month on one screen, with no scrolling. See <strong>Month at a glance</strong> below. On a computer, keep scrolling at the edge of the calendar and it turns to the next month, one month per scroll. Swipe on a phone and you arrive at the start of the next or previous month.',
          '<strong>Week</strong> \u2014 A timeline of the week. On phones a two-week strip across the top lets you hop between days at a glance; it tucks down to a single week as you scroll into the timeline so your events get more room.',
          '<strong>Day</strong> \u2014 A single day in detail, with a column for each family member so you can see who\u2019s doing what. The <strong>Agenda</strong> button opens a tidy, time-sorted list for that day.',
        ],
      },
      {
        type: 'heading',
        content: 'Month at a glance',
        level: 2,
        id: 'month-at-a-glance',
      },
      {
        type: 'paragraph',
        content:
          'The Month view shows the whole month on one screen. Days from the month before and after are greyed at the edges of the grid, so every week is a full row of seven and the month you are looking at stands out. Weekends are marked in terracotta. Open the Month view and everything fits: no scrolling to find the last week.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Trips</strong> appear as one named bar across the week, with the faces of the family members who are travelling.',
          '<strong>Today</strong> is the day number filled in with orange.',
          '<strong>Birthdays</strong> show a small cake beside the day number. Tap it to see whose birthday it is.',
          '<strong>Holidays</strong> tint the day a soft clay. On a computer the name sits beside the day number; on a phone, tap the day to see it.',
          '<strong>+N more</strong> opens that day in place, so you can see everything on it without leaving the month.',
        ],
      },
      {
        type: 'heading',
        content: 'Density on a computer',
        level: 3,
        id: 'month-density',
      },
      {
        type: 'paragraph',
        content:
          'Above the grid, the <strong>Density</strong> menu changes how much each day shows. <strong>Compact</strong> fits the most days and activities on screen. <strong>Comfortable</strong> gives each activity a little more room. Two switches sit in the same menu: <strong>Hide Times</strong> (Compact only) drops the start times so titles get more space, and <strong>Hide Faces on Solo Chips</strong> hides the face on an activity that belongs to just one person.',
      },
      {
        type: 'heading',
        content: 'On a phone',
        level: 3,
        id: 'month-on-phone',
      },
      {
        type: 'list',
        content: '',
        items: [
          'Tap the <strong>M</strong> button a second time to switch between <strong>Grid</strong> and <strong>List</strong>. The small picture under the M shows which one you are on. Grid is the whole month at a glance; List is the day-by-day agenda.',
          'In Grid, choose how much each day shows: <strong>Faces</strong> (who is busy), <strong>Bars</strong> (coloured bars for each activity) or <strong>Titles</strong> (the activity names). The choice lives in <strong>Settings → Appearance</strong> under <strong>Month Grid on a Phone</strong>, and pinching two fingers together or apart on the grid changes it too.',
          'Tap a day to see its list right under that week. Tap the same day again to open it in Day view.',
        ],
      },
      {
        type: 'infoBox',
        content:
          'Density, the Hide Times and Hide Faces switches, Grid or List, and Faces, Bars or Titles stay on the device you set them on. Your phone and your laptop can each look the way you like.',
        title: 'Set per device',
        icon: '\u{1F4F1}',
      },
      {
        type: 'heading',
        content: 'Moving things by dragging',
        level: 2,
        id: 'moving-by-dragging',
      },
      {
        type: 'paragraph',
        content:
          'Plans change. Instead of opening an activity to edit its date, you can pick it up and drop it where it belongs, and resize it to change how long it lasts.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Month:</strong> on a computer, press an activity and move it onto another day. On a phone, tap a day to open its list, then press and hold an activity and drop it on a day in the grid.',
          '<strong>Week and Day:</strong> drag an activity to a new day or a new time. Drag from the bottom edge to change when it ends. Times move in 15-minute steps, and an activity is always at least 15 minutes long.',
          '<strong>Day view on a computer:</strong> drop an activity into another person\u2019s column to give it to them. This works when the activity belongs to just one person.',
          '<strong>Week on a phone:</strong> drop an activity on a day in the strip at the top to change its day.',
          '<strong>Repeating activities</strong> always ask first: just this one, this and later ones, or all of them.',
          '<strong>Birthdays, holidays and trips</strong> cannot be dragged.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'After a move, tap <strong>Undo</strong> in the message to put it back. The one exception is <strong>this and later</strong>, which has no Undo; drag the activity back to change it again.',
      },
      {
        type: 'paragraph',
        content:
          '<strong>Using the keyboard:</strong> press <strong>Space</strong> on an activity to pick it up, use the arrow keys to move it, press <strong>Enter</strong> to drop it, or <strong>Escape</strong> to cancel. On the Week and Day views, hold <strong>Shift</strong> with the up and down arrows to change when it ends.',
      },
      {
        type: 'infoBox',
        content:
          'If an activity came from Google Calendar and your family owns the event, it moves in Google Calendar too. If someone else invited your family to it, it moves only in beanies.family, and the message tells you Google\u2019s copy wasn\u2019t changed.',
        title: 'Google Calendar',
        icon: '\u{1F4C6}',
      },
      {
        type: 'heading',
        content: 'Inline editing',
        level: 2,
        id: 'inline-editing',
      },
      {
        type: 'paragraph',
        content:
          'Tap any activity to open its detail view. From there, you can edit most fields directly \u2014 title, time, location, assignee, transport, instructor, and notes \u2014 without opening the full edit form. Changes save automatically when you click away.',
      },
      {
        type: 'infoBox',
        content:
          'On a phone you can skip the app entirely: wherever the invitation or notice already is, tap <strong>Share</strong> and choose <strong>beanies.family</strong>. beanies reads it and opens this same form, filled in. See <strong>Share Something Straight to beanies</strong>.',
        title: 'Straight from another app',
        icon: '\u{1F4E4}',
      },
    ],
  },
  {
    slug: 'beanie-lists',
    category: 'features',
    title: 'Beanie Lists',
    excerpt:
      'Shared, categorized checklists for the stuff family life runs on: groceries, packing, party prep, household jobs. One-off or auto-repeating.',
    icon: '\u{1F9FE}',
    readTime: 6,
    popular: true,
    updatedDate: '2026-11-14',
    sections: [
      { type: 'heading', content: 'Why Beanie Lists?', level: 2, id: 'why' },
      {
        type: 'paragraph',
        content:
          'So much of family life is a checklist — the weekly grocery run, the before-school scramble, what to pack for a trip, the jobs to do before a party. <strong>Beanie Lists</strong> give your family one shared home for all of them, sorted by what they’re for, so nothing gets forgotten and everyone can see what’s left to do. You’ll find them under <strong>Beanie Lists</strong> in the Treehouse section of the sidebar.',
      },

      {
        type: 'heading',
        content: 'Lists or to-dos — which do I use?',
        level: 2,
        id: 'lists-vs-todos',
      },
      {
        type: 'paragraph',
        content:
          'A <strong>to-do</strong> is a single task (“call the dentist”). A <strong>list</strong> is a checklist of many items that belong together (“Groceries”, “Before-school”, “Italy packing”) — especially the routines that come back week after week.',
      },
      {
        type: 'infoBox',
        content:
          'Rule of thumb: if it’s one thing, make it a to-do. If it’s a bundle of things you tick off together — or a routine that repeats — make it a list.',
        title: 'Which is which?',
        icon: '\u{1F9ED}',
      },
      {
        type: 'paragraph',
        content:
          'Kids’ chores have their own home now: <a href="/help/features/the-choreboard">The Choreboard</a>, which sorts each child’s chores into morning, afternoon, evening and anytime, and starts every day fresh without a reset. Beanie Lists are for everything else.',
      },

      { type: 'heading', content: 'Creating a list', level: 2, id: 'creating' },
      {
        type: 'steps',
        content: '',
        items: [
          'Go to <strong>Beanie Lists</strong> in the Treehouse section of the sidebar',
          'Tap the <strong>New List</strong> button (the orange <strong>+</strong>)',
          'In <strong>Start a New List</strong>, pick a <strong>Category</strong> (Home, Kids, Trips…)',
          'Choose a ready-made option under <strong>Start from a Template</strong> — or tap <strong>Start Blank List</strong> to begin from scratch',
        ],
      },
      {
        type: 'infoBox',
        content:
          'Templates are just a head start — they drop in a name and a few starter items (a grocery list arrives with “Bananas, Spinach, Oat milk…”). Once created, the list is yours to rename, add to, and edit however you like.',
        title: 'Templates give you a running start',
        icon: '\u{1F4A1}',
      },
      {
        type: 'heading',
        content: 'Making a chores list for the kids?',
        level: 3,
        id: 'chores-on-the-choreboard',
      },
      {
        type: 'paragraph',
        content:
          'Chores start on the choreboard, so all of a child’s chores are in one place. In <strong>Start a New List</strong> you’ll see a <strong>Making a chores list for the kids?</strong> row, and the <strong>Kids’ chores</strong> and <strong>Before-school</strong> templates are tagged <strong>On the Choreboard</strong>. Tapping any of the three doesn’t make a list. Instead the sheet says <strong>Chores live on the choreboard</strong>, with a line like “Let’s set up Before-school there for Pip and Juno, so all their chores are in one place.”',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Go to the Choreboard</strong> closes the sheet and opens <strong>Add Chores</strong> on the choreboard, with a set of chores already on the list: <strong>School Morning</strong> for Before-school, and <strong>Tidy-Up</strong> for Kids’ chores and for the row. Change or remove any of them, then add them.',
          'Anyone you picked under <strong>Who’s It For?</strong> comes with you. If you didn’t pick anyone, Add Chores starts with all the children selected.',
          '<strong>Stay Here</strong> takes you back to the sheet just as you left it.',
          'A child who taps one sees “Ask a grown-up to set up chores on the choreboard.” and <strong>Stay Here</strong>, because only grown-ups set up chores.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'When you start a list from a trip, an activity or a Who Owns What card, the row and the two chore templates aren’t shown, because a list made there is linked to it. Chore lists you made before the choreboard arrived stay in Beanie Lists and keep working; <a href="/help/features/the-choreboard#things-to-know">here’s how to move them over</a> if you’d like.',
      },

      { type: 'heading', content: 'One-off or repeating?', level: 2, id: 'one-off-or-repeating' },
      {
        type: 'paragraph',
        content:
          'Every list is one of two kinds. You set this when editing a list, under <strong>Repeats?</strong>:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>One-off</strong> — a list you finish once, like packing for a trip or party prep. Give it a <strong>Due Date</strong> if timing matters. When every item is ticked, it moves to the <strong>Completed</strong> area.',
          '<strong>Repeats</strong> — a routine that comes back: <strong>Daily</strong>, <strong>Weekly</strong>, or <strong>Monthly</strong>. A repeating list never “finishes” — instead it unchecks itself at the start of each new period so you start fresh (your grocery list clears every week; before-school clears every morning). On the day it resets, it shows up on your Daily Briefing as due today, so the fresh round lands on your plate.',
        ],
      },
      {
        type: 'callout',
        content:
          'A repeating list clearing its checkmarks isn’t a glitch — it’s the point: it “unchecks itself each cycle so you start fresh.” It shows up on the Nook as due today on the day it resets (and on the day you first set it up), then stays quiet until the next round, unless you choose to show it earlier (see “When a list shows up” below). Your items stay put; only the ticks reset.',
        title: 'Repeating lists reset themselves',
        icon: '\u{1F504}',
      },

      { type: 'heading', content: 'Working with a list', level: 2, id: 'working' },
      { type: 'paragraph', content: 'Tap any list to open it. From there you can:' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Tick items off</strong> as you go — a little progress bar fills up',
          '<strong>Add an item</strong> with the “Add an item…” field',
          '<strong>Rename</strong> the list, or change its <strong>Category</strong>',
          'Choose who the list is for (see below)',
          'Set a <strong>Due Date</strong>, or switch <strong>Repeats?</strong> on and pick a frequency',
          'Choose when it shows up with <strong>Show From</strong> or <strong>Show</strong> (see below)',
          '<strong>Link</strong> it to a trip or activity (see below)',
          '<strong>Delete List</strong> when you’re finished with it for good',
        ],
      },

      { type: 'heading', content: 'Editing and reordering items', level: 2, id: 'editing' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Rename the list</strong> — tap the list’s name at the top of the drawer, type the new name, and press Enter (or tap away) to save. Press Esc to cancel.',
          '<strong>Fix an item’s text</strong> — tap the item’s words to turn them into an editable field; Enter or tap-away saves, Esc cancels.',
          '<strong>Reorder items</strong> — drag the grip handle (<strong>⠿</strong>) on the left of a row up or down to put items in the order your family works through them.',
        ],
      },
      {
        type: 'infoBox',
        content:
          'Emptying an item’s text doesn’t delete it — it just keeps the previous text. To remove an item, use its <strong>✕</strong> button instead. Reordering is saved per list and syncs to the whole family.',
        title: 'Good to know',
        icon: '\u{1F4A1}',
      },

      { type: 'heading', content: 'Who a list is for', level: 2, id: 'owner' },
      {
        type: 'paragraph',
        content:
          'A list can be for <strong>one or more people</strong>, just like a to-do. It shows up for each of them, and whoever completes it gets the credit. If a one-off list is for a child, grown-ups see it in their briefing too, framed by the child’s name, so the parent who actually makes it happen doesn’t miss it. A child’s repeating list stays off the grown-ups’ briefing unless you turn on <strong>Keep Parents Posted</strong> in the list’s Repeats section.',
      },
      {
        type: 'infoBox',
        content:
          'Putting several people on one list means they <strong>share</strong> it: one list, ticked off together. Copying a list to several beans (<strong>Copy to several beans</strong>) is different: it makes a separate list for each bean, so everyone gets their own set of ticks.',
        title: 'Shared list or separate copies?',
        icon: '\u{1F46A}',
      },

      { type: 'heading', content: 'When a list shows up', level: 2, id: 'when-it-shows' },
      {
        type: 'paragraph',
        content:
          'A list with a <strong>Due Date</strong> shows on the Daily Briefing, the Nook, the beanie wall and your widgets on its due date, and only then by default. Want a heads-up sooner? Use the show settings in the list:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>One-off list</strong>: pick a <strong>Show From</strong> date and the list appears from that day, ahead of its due date.',
          '<strong>Repeating list</strong>: <strong>Show</strong> has three choices: <strong>On Each Due Date</strong> (the default; a weekly list appears on its reset day), <strong>Days Before</strong> (it appears that many days ahead), or <strong>Every Day</strong>.',
        ],
      },
      {
        type: 'infoBox',
        content:
          '<strong>Days Before</strong> brings a repeating list to the Daily Briefing and widgets early, but not to the beanie wall; the wall shows it on its due date, or every day if you pick <strong>Every Day</strong>. Whatever you choose, a list is always on the Beanie Lists page. If one isn’t showing yet, it carries a “Shows from…” tag.',
        title: 'The Lists page always has everything',
        icon: '\u{1F4C5}',
      },

      { type: 'heading', content: 'Linking a list to a trip or activity', level: 2, id: 'linking' },
      {
        type: 'paragraph',
        content:
          'A packing list really belongs <em>with</em> your trip. Link them and the list appears right on that trip (or activity) under <strong>Lists</strong> — so you can tick items off without leaving the page.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open the list and find the <strong>Link</strong> row',
          'Tap <strong>Link to a trip</strong> or <strong>Link to an activity</strong>',
          'Search for the trip or activity and pick it — that’s it',
        ],
      },
      {
        type: 'infoBox',
        content:
          'You can link to your upcoming trips and activities. To remove a link later, open the list and tap <strong>Unlink</strong>.',
        title: 'Good to know',
        icon: '\u{1F517}',
      },
      {
        type: 'paragraph',
        content:
          'You can also start or attach a list from the trip or activity itself. Open it and, under <strong>Lists</strong>, tap <strong>+ New List</strong> for a blank one, <strong>From a Template</strong> to pick a ready-made list, or <strong>Attach a List</strong> to link lists you already have. A new list is linked straight away and opens so you can fill it in; a blank list you close without adding anything is removed again. On a trip, <strong>Vacation Packing</strong> is marked <strong>Suggested</strong> and a blank list starts in Trips; for a party or a day out, the template that fits best is suggested. On a trip you can also start one from <strong>+ Add a Plan</strong> → <strong>List</strong>.',
      },
      {
        type: 'paragraph',
        content:
          '<strong>Attach a List</strong> shows the lists that aren’t on a trip (or an activity) yet, so attaching never quietly moves a list away from another one. To move a list that is already linked somewhere else, open it and change its <strong>Link</strong> row.',
      },
      {
        type: 'paragraph',
        content:
          'On a repeating activity, a list you start this way belongs to the session you opened, the same as a to-do. A list linked to the whole activity shows on every session with an <strong>Every Session</strong> tag.',
      },

      { type: 'heading', content: 'History for repeating lists', level: 2, id: 'history' },
      {
        type: 'paragraph',
        content:
          'When a repeating list starts a fresh cycle, the finished one isn’t thrown away — it’s kept exactly as you left it, <strong>including anything that never got ticked</strong>. You’ll find them on the Beanie Lists page under <strong>Repeating list history</strong>, newest first, grouped by this week, last week and then by month. So if you want to know whether the bins actually went out last Tuesday, you can go and look.',
      },
      {
        type: 'list',
        content: '',
        items: [
          'A cycle is saved <strong>even if nothing was ticked</strong> — “0 of 5” on a Tuesday is a real record, not a glitch.',
          'If a list wasn’t opened for a while, you get <strong>one entry covering the whole gap</strong> (dated from–to) rather than one for every day.',
          'Saved cycles are <strong>read-only</strong>. You can look back at them, but you can’t tick something in last week’s list.',
        ],
      },
      {
        type: 'callout',
        icon: '\u{1F5C2}',
        title: 'These are kept for about 3 months, then removed',
        content:
          'Once a saved cycle is around three months old, beanies removes it the next time you open the app on a device you use regularly. The removal is <strong>permanent</strong>: there is no undo, and no copy kept anywhere else. It applies <strong>only to these automatic snapshots of repeating lists</strong> — a list you made and completed yourself is never deleted automatically, however old it gets. If you want to keep a particular cycle, open it and note down what you need before it ages out. We do this to keep the page useful to look through, and so beanies isn’t holding on to your family’s data for longer than it’s useful.',
      },
      { type: 'heading', content: 'Where your lists show up', level: 2, id: 'where' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>The Beanie Lists page</strong> — a <strong>Due soon</strong> shelf at the top, your lists grouped by category below, and a <strong>Completed</strong> area at the bottom. Every list is always here, with a “Shows from…” tag on any that aren’t showing elsewhere yet. The filter chips (<strong>All</strong>, Home, Kids…) narrow the view.',
          '<strong>Your Daily Briefing, the Nook, the beanie wall and widgets</strong>: a list shows on its due date by default (a weekly list on its reset day), or earlier if you set <strong>Show From</strong>, <strong>Days Before</strong> or <strong>Every Day</strong>.',
          '<strong>The menu badge</strong> — the little orange number beside Beanie Lists counts lists that are overdue or due today, so you know at a glance when something needs you.',
          '<strong>A linked trip or activity</strong> — any list you’ve linked appears there under Lists.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Finish a one-off list and you’ll get a little <strong>List complete! \u{1F389}</strong> celebration — because every bean counts.',
      },

      { type: 'heading', content: 'List categories', level: 2, id: 'categories' },
      {
        type: 'paragraph',
        content: 'Every list lives in one of nine categories, so the page stays tidy:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '\u{1F3E0} <strong>Home & Household</strong> — chores, repairs, household routines',
          '\u{1F6D2} <strong>Out & Errands</strong> — groceries, shopping, errands around town',
          '\u{1F9D2} <strong>Kids & School</strong> — before-school, homework, kids’ chores',
          '\u{1FA7A} <strong>Health & Safety</strong> — appointments, medicines, safety checks',
          '\u{1F389} <strong>Celebrations & Traditions</strong> — parties, holidays, gatherings',
          '\u{1F49E} <strong>People We Love</strong> - date nights, grandparents, family near and far',
          '\u{1F9F3} <strong>Trips & Packing</strong> — what to pack and prep for travel',
          '✅ <strong>Projects & Honey-dos</strong> — bigger job bundles and partner lists',
          '✨ <strong>Just for Me</strong> — your own personal lists',
        ],
      },

      { type: 'heading', content: 'Ready-made templates', level: 2, id: 'templates' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Grocery list</strong> — weekly, auto-resets',
          '<strong>Kids’ chores</strong>: opens the choreboard with the Tidy-Up set (see above)',
          '<strong>Before-school</strong>: opens the choreboard with the School Morning set (see above)',
          '<strong>Vacation packing</strong> — one-off; link it to a trip',
          '<strong>Honey-do list</strong> — a one-off list for your partner',
          '<strong>Party prep</strong> — one-off; pick a date',
        ],
      },

      {
        type: 'callout',
        content:
          'Deleting a list removes it and all of its items for everyone in the family, and there’s no undo. Deleting is for lists you’re truly done with — for a routine that comes around again, just leave it to reset.',
        title: 'Deleting a list can’t be undone',
        icon: '⚠️',
      },

      { type: 'heading', content: 'What’s next?', level: 2, id: 'whats-next' },
      {
        type: 'list',
        content: '',
        items: [
          '<a href="/help/features/the-choreboard">The Choreboard</a>: for kids’ chores, by time of day',
          '<strong>Family To-Do Lists</strong> — for single, shareable tasks',
          '<strong>Travel Plans & Vacations</strong> — link a packing list to your next trip',
          '<strong>Your Daily Briefing</strong> — where your due lists come to find you',
        ],
      },
    ],
  },
  {
    slug: 'the-choreboard',
    category: 'features',
    title: 'The Choreboard: chores by time of day',
    excerpt:
      'Give each child their own chores for the morning, afternoon and evening, let them tick them off, and celebrate when a time of day is done. Nothing to reset, ever.',
    icon: '\u{1F9F9}',
    readTime: 9,
    updatedDate: '2026-11-18',
    sections: [
      {
        type: 'paragraph',
        content:
          'Chores belong to a time of day: make your bed in the morning, feed the dog after school, pajamas at bedtime. <strong>The Choreboard</strong> gives every child (and any grown-up who wants one) their own chores, sorted into <strong>Morning</strong>, <strong>Afternoon</strong>, <strong>Evening</strong> and <strong>Anytime</strong>, so everyone can see what to do right now. Each day starts fresh on its own, and when a child finishes a time of day, beanies throws them a little party.',
      },
      {
        type: 'paragraph',
        content:
          'By the end of this guide you will have chores set up for your kids, know who can tick what, and know where chores show up around the app: the Nook, your widgets and the beanie wall.',
      },

      { type: 'heading', content: 'Finding the choreboard', level: 2, id: 'finding-it' },
      {
        type: 'paragraph',
        content:
          'Go to <strong>The Choreboard</strong> in the Treehouse section of the sidebar, right after Beanie Lists (on a phone, it’s in the <strong>Planning</strong> tab). Grown-ups land on the home page, with a card for each person who has chores. A child goes straight to their own day.',
      },
      {
        type: 'infoBox',
        content:
          'A to-do is a single task, and a Beanie List is a checklist like groceries or packing. A chore is something a person does again and again at a certain time of day. Chores now live here, in their own place, so a shopping list never sits in the middle of a child’s chores.',
        title: 'Chores, lists or to-dos?',
        icon: '\u{1F9ED}',
      },

      { type: 'heading', content: 'The four times of day', level: 2, id: 'times-of-day' },
      {
        type: 'paragraph',
        content:
          'Every chore sits in one of four times of day, each with its own color everywhere it appears. The one happening right now gets an orange ring and a <strong>Now</strong> tag, and the home page shows it at the top, for example <strong>Morning now</strong>, until 12:00 PM.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Morning</strong>: from 6:00 AM until Afternoon starts. Before 6:00 AM it is still Morning, so an early riser sees the morning chores.',
          '<strong>Afternoon</strong>: from 12:00 PM until Evening starts.',
          '<strong>Evening</strong>: from 5:00 PM until midnight. There is no cut-off before bedtime.',
          '<strong>Anytime</strong>: shows all day, for chores that can be done whenever (tidying your room, brushing the pet).',
        ],
      },
      {
        type: 'steps',
        content: '',
        items: [
          'To change when each time of day starts, tap <strong>Hours</strong> at the top of the choreboard home page',
          'In <strong>Time of Day Hours</strong>, pick a new <strong>Starts At</strong> time for Morning, Afternoon or Evening',
          'Tap <strong>Save Hours</strong>',
        ],
      },
      {
        type: 'paragraph',
        content:
          'The hours are the same for the whole family, and the four times of day themselves stay fixed. Morning has to start before Afternoon, and Afternoon before Evening; if they are out of order, beanies tells you and won’t save. Changing the hours never touches anyone’s ticks. It only changes which time of day is happening now. Only grown-ups can change the hours.',
      },

      { type: 'heading', content: 'Adding chores', level: 2, id: 'adding-chores' },
      {
        type: 'paragraph',
        content:
          'Add Chores builds one list of chores and gives it to one or several people at once, each with their own copy to tick.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'On the choreboard home page, tap <strong>Add Chores</strong> (the orange <strong>+</strong>). On a phone you can also use the <strong>Chore</strong> tile in the quick-add menu.',
          'Under <strong>Who’s It For?</strong>, choose who gets these chores. It starts with all the children in your family selected.',
          'To start from a suggestion, tap a set under <strong>Add a Set of Chores</strong>: <strong>School Morning</strong>, <strong>Bedtime</strong>, <strong>Pet Care</strong> or <strong>Tidy-Up</strong>. You’ll see what’s in it first; tap its add button (for example <strong>Add 6 to List</strong>) to drop those chores into your list. Anything your list already has is dimmed and left out.',
          'To add your own, tap <strong>Add to Morning</strong> (or Afternoon, Evening, Anytime) under <strong>Chores to Add</strong>, type the chore and press Enter. Enter opens another new row in the same time of day, so you can type several in a row.',
          'Change anything before you add it: tap a chore’s name to rename it, its time of day to move it, its picture to pick another, or the little calendar to choose its days. Tap <strong>✕</strong> to take a chore off the list.',
          'Tap the button at the bottom, for example <strong>Add 6 Chores Each for Pip and Juno</strong>',
        ],
      },
      {
        type: 'list',
        content: '',
        items: [
          'Sets are just suggestions. <strong>School Morning</strong> is set to school days (Monday to Friday); the others are every day. <strong>Pet Care</strong> spreads its chores across the morning, afternoon and evening.',
          'If someone already has a chore with the same name in the same time of day, it is skipped for them, and a message tells you how many were skipped. Nobody gets the same chore twice.',
          'The list you are building is kept while the app is open, so you can close the sheet and come back to it. <strong>Clear List</strong> starts over. Once you add the chores, the list empties.',
          'Only grown-ups can add chores.',
        ],
      },

      { type: 'heading', content: 'Pictures', level: 2, id: 'pictures' },
      {
        type: 'paragraph',
        content:
          'Every chore has a picture, so even a child who can’t read yet knows what it is. When you type a chore, beanies picks a picture from its name: “Feed the cat” gets a cat and “Homework” gets a pencil. A chore from a set brings its own picture. To change one, tap the picture beside the chore and choose from <strong>Emoji</strong> or <strong>Beanie Pictures</strong>. You can always choose your own. Renaming a chore to something different that beanies recognizes, like “Make bed” to “Brush teeth” or “Clear your plate” to “Feed the dog”, picks a fresh picture, even over one you chose. A small change to the name, like “Clear your plate” to “Clear your plate after dinner”, keeps the picture it has.',
      },

      { type: 'heading', content: 'Editing someone’s chores', level: 2, id: 'editing' },
      {
        type: 'paragraph',
        content:
          'Each person’s chores are one list, like a Beanie List. Open it from their card on the home page (the pencil, <strong>Edit Chores</strong>), from <strong>Edit Chores</strong> at the top of their day, or by tapping the name of any of their chores. It opens on the side as <strong>Pip’s Chores</strong>, with every chore for every day of the week, under its time of day.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Rename</strong>: tap the chore’s name, type, then press Enter or tap away. Esc cancels.',
          '<strong>Move it to another time of day</strong>: tap its time of day and pick another.',
          '<strong>Choose its days</strong>: tap the little calendar (or its days, if it already has some) and pick <strong>Every Day</strong>, <strong>School Days</strong> (Monday to Friday), <strong>Weekends</strong> or <strong>Pick Days</strong> to choose the exact weekdays. A chore always keeps at least one day.',
          '<strong>Reorder</strong>: drag the grip handle (<strong>⠿</strong>) up or down within a time of day.',
          '<strong>Add more</strong>: use <strong>Add to Morning</strong> (or another time of day) at the foot of each group, or add a set from <strong>Add a Set of Chores</strong> at the top.',
          '<strong>Remove one</strong>: tap its <strong>✕</strong>. <strong>Remove All</strong> takes every chore off this person’s list, after asking you first.',
        ],
      },
      {
        type: 'callout',
        content:
          'There is no Save button. Every change saves as you make it, and <strong>Done</strong> simply closes the list. Removing a chore happens straight away and has no undo, so check before you tap ✕.',
        title: 'Changes save as you make them',
        icon: '\u{1F4BE}',
      },

      { type: 'heading', content: 'Copying chores to someone else', level: 2, id: 'copying' },
      {
        type: 'steps',
        content: '',
        items: [
          'On the person’s card, tap the copy button (📋), or tap <strong>Copy Chores</strong> at the top of their day',
          'Under <strong>Copy To</strong>, pick one or more people',
          'Under <strong>Which Chores?</strong>, choose which times of day to copy',
          'Tap the button at the bottom, for example <strong>Copy 5 Chores to Juno</strong>',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Each person gets their own copy, with the same pictures and days, to change however you like. A chore someone already has by the same name, in the same time of day, is skipped, so nothing doubles up.',
      },

      { type: 'heading', content: 'Ticking chores off', level: 2, id: 'ticking' },
      {
        type: 'paragraph',
        content:
          'Tap the big circle beside a chore to tick it. Tap it again to untick it. A ticked chore stays where it is and glows orange, so a child can see everything they’ve done.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Children tick their own chores.</strong> A child sees only their own day, and can’t add, change or remove chores.',
          '<strong>Grown-ups manage everything.</strong> They add and edit chores, and can tick any child’s chores too, from that child’s card or day.',
          '<strong>On the beanie wall, anyone can tick.</strong> See “On the beanie wall” below.',
          'Only today’s chores can be ticked. Earlier days are there to look back at, not to change.',
        ],
      },

      { type: 'heading', content: 'Finishing a time of day', level: 2, id: 'all-done' },
      {
        type: 'paragraph',
        content:
          'When a child ticks the last chore in a time of day, stars burst out of that tick, the beanies do a little dance (a different one for each day of the week), a cheer pops up (“High five, Pip! Morning is all done.”) and a happy sound plays. After about three seconds it settles into an all-done banner, like <strong>Morning, all done!</strong> with a star for every chore. Tap <strong>Show Chores</strong> on the banner to see the chores again, for example to untick one ticked by mistake. If your family has turned on <a href="/help/features/stars-and-rewards">Stars and Rewards</a>, each chore a child ticks also earns a star toward the week.',
      },
      {
        type: 'callout',
        content:
          'The celebration plays <strong>once</strong> per person, per time of day, per day, on every device. If a child unticks a chore and ticks it again, they get the all-done banner, not a second party. That’s on purpose, so ticking and unticking isn’t more fun than the chores themselves. If you add a new chore to a finished time of day, it opens up again, and finishing it shows the banner only.',
        title: 'One celebration, then the banner',
        icon: '\u{1F389}',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Reduce Motion</strong>: if the device is set to reduce motion, there are no flying stars or dancing beanies. The banner and its cheer appear straight away.',
          '<strong>Sound</strong>: there are eight sounds, taken in turn so the same one doesn’t come round too often. To turn them off, switch off <strong>Sound Effects</strong> in <strong>Settings</strong>, under <strong>Quick Settings</strong>.',
        ],
      },

      { type: 'heading', content: 'The home page', level: 2, id: 'home-page' },
      {
        type: 'paragraph',
        content:
          'Each person with chores has a card. Its top line says how the day is going (<strong>3 left today</strong>, <strong>All done today</strong>, or <strong>No chores today</strong> when all their chores are on other days), with a count like <strong>5 of 11</strong>. Below that is a row for each time of day they have chores in today, with its count and a progress bar. The time of day happening now is open, so you can tick right there; tap any other row to open it. Tap the person’s name at the top of the card to open their day.',
      },
      {
        type: 'paragraph',
        content:
          'People who don’t have any chores yet are listed together under <strong>No Chores Yet</strong>, each with an <strong>Add Chores</strong> button that opens their chore list. If someone leaves the family, any chores that were only theirs appear under <strong>No One’s Chores</strong>, where you can remove them with ✕.',
      },

      { type: 'heading', content: 'A person’s day', level: 2, id: 'a-persons-day' },
      {
        type: 'paragraph',
        content:
          'A person’s day starts with a greeting (“Good morning, Pip!”) and a progress bar for the whole day. Below it, every time of day they have chores in today is open with its chores: the one happening now comes first, then Anytime, then the ones still to come, then the ones that have passed. Tap a time of day’s heading to fold it away (it opens again next time). A <strong>Today</strong> summary shows each time of day at a glance; tap one to jump to it. A time of day whose hours have passed with chores still to do shows how many are left, in orange.',
      },

      { type: 'heading', content: 'Chores Done and This Week', level: 2, id: 'chores-done' },
      {
        type: 'paragraph',
        content:
          'Below the cards, grown-ups see <strong>Chores Done</strong>: a square for each person, for each day of this week, and each person’s total for the week. The week starts on the day set under <strong>Week Starts On</strong> in Settings (Monday unless you’ve changed it). A child sees their own week on their day. Grown-ups can step back up to four weeks with the week stepper in the board’s header, whether or not <a href="/help/features/stars-and-rewards">Stars and Rewards</a> is on; the earlier weeks are the same board, read only.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Some Done</strong>: the square shows how many were done (“3 of 5”), in orange that gets stronger the more was done.',
          '<strong>All Done</strong>: every chore that day was ticked. The strongest orange, with a star.',
          '<strong>Nothing Done</strong>: chores were due but none was ticked. A dashed square.',
          '<strong>No Chores Due</strong>: nothing was due that day. A plain, faint square.',
          '<strong>Still to Come</strong>: a day later this week. An empty outline.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Today has an orange ring. Tap today, or an earlier day that had chores due, to see what was ticked, grouped by time of day, with each chore marked done or not done. Earlier days are <strong>Read Only</strong>; to tick today’s chores, open the person’s day (on the home page, today’s summary has an <strong>Open Pip’s Day</strong> button).',
      },
      {
        type: 'paragraph',
        content:
          'Beside or below it, <strong>This Week</strong> shows each person’s chores done out of the chores due so far this week, from the first day of the week up to today (“32 of 44”), and how many perfect days the family has had. A perfect day is a day when someone had chores due and ticked every one. Days with nothing due don’t count either way. Tap a person’s row to open their day.',
      },

      { type: 'heading', content: 'Keep Parents Posted', level: 2, id: 'keep-parents-posted' },
      {
        type: 'paragraph',
        content:
          'Your daily briefing on the Nook and your home-screen widget can tell you how a child’s chores are going. <strong>Keep Parents Posted</strong> decides how much. It is one switch per child, at the bottom of that child’s chore list (open <strong>Edit Chores</strong>), and only grown-ups can see or change it. It starts off.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Off</strong>: grown-ups hear about a child’s chores only when a time of day ends with some still to do. Morning chores show up once Afternoon starts, and Afternoon chores once Evening starts. Evening and Anytime chores have no end time, so with the switch off they don’t reach a grown-up’s briefing or widget.',
          '<strong>On</strong>: grown-ups see the child’s chores in their briefing and widget all day (“Juno has 2 morning chores left”), not just the ones left undone.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Either way, a child always sees their own chores, brothers and sisters never see each other’s, and the choreboard itself always shows grown-ups every child’s chores. A new chore added for a child follows their switch, so adding chores never turns it off.',
      },

      { type: 'heading', content: 'On the beanie wall', level: 2, id: 'beanie-wall' },
      {
        type: 'paragraph',
        content:
          'If your family has a <a href="/help/getting-started/set-up-the-beanie-wall">beanie wall</a>, chores have their own view there. Pick <strong>Chores</strong> in the wall’s view switcher, or tap the <strong>Chores</strong> card (it shows how many of the current time of day’s chores are done, like “7 of 12 morning chores done”). Your Beanie Lists have their own view and card, called <strong>Lists</strong>.',
      },
      {
        type: 'list',
        content: '',
        items: [
          'Each person with chores today gets a lane, with the time of day happening now open first and big ticks for small fingers. Anytime is open too. Later times of day, and ones that have passed, are a single line with a count; tap one to open it.',
          'Anyone can tick on the wall, even while it is locked. Finishing a time of day plays the same celebration, once, and leaves the all-done banner in that lane.',
          'Adding chores needs a grown-up. Tap the padlock, choose <strong>Unlock editing</strong> and enter a grown-up’s PIN, and each lane gets an add row (for example <strong>Add a morning chore</strong>). While the wall is unlocked, everyone gets a lane, so you can add someone’s first chore. A chore added there goes in the time of day happening now, every day. To rename, remove, change days or pictures, use the app.',
          'With <a href="/help/features/stars-and-rewards">Stars and Rewards</a> on, each child’s lane also shows a thin arc around their picture and a star count for the week, and reaching the weekly reward plays its own celebration in that lane, once.',
          'Tap anyone’s face in their lane to see their stars and rewards on the wall. More in <a href="/help/features/stars-and-rewards#on-the-wall">Stars and Rewards: on the beanie wall</a>.',
        ],
      },

      {
        type: 'heading',
        content: 'Your daily briefing and widgets',
        level: 2,
        id: 'briefing-and-widgets',
      },
      {
        type: 'paragraph',
        content:
          'Your <a href="/help/how-it-works/your-daily-briefing">daily briefing</a> on the Nook shows one chore line per person you follow, with your own first: “You have 2 morning chores left”, or “Juno has 1 afternoon chore left”. Tap a line to open that person’s day on the choreboard. Once someone’s chores are all done, their line goes away. Dismissing a line hides it for today, and if that person has chores left in another time of day, that line can still show.',
      },
      {
        type: 'paragraph',
        content:
          'Your <a href="/help/features/home-screen-widgets">home-screen widget</a> shows one row per person among your to-dos, like <strong>Juno · 2 left</strong>, tagged with the time of day (or <strong>overdue</strong> once that time of day has passed), and <strong>Juno · done</strong> once they are finished. For now, tapping a chore row opens the Nook rather than the choreboard. Both follow the Keep Parents Posted rules above.',
      },

      { type: 'heading', content: 'Things to know', level: 2, id: 'things-to-know' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Chores don’t reset.</strong> Nothing is cleared at midnight. Each tick belongs to the day it was made, so a new day simply starts with nothing ticked. Each device works this out from its own clock, so a parent traveling in another time zone may see a different day’s chores than the kids at home.',
          '<strong>A tick stays with its day.</strong> Moving a chore to another time of day, or renaming it, keeps today’s tick. Earlier days keep theirs too, and you can’t change them.',
          '<strong>Changing a chore’s days counts from that day on.</strong> It applies straight away, and earlier days aren’t judged by the new days: a chore ticked back then still counts, and one that wasn’t ticked is simply left out of that day.',
          '<strong>Removing a chore removes it from the week’s counts.</strong> Its ticks drop out of Chores Done and This Week, earlier days included.',
          '<strong>Several devices at once is fine.</strong> If two phones (or a phone and the wall) tick chores at the same time, even offline, every tick from both is kept once they catch up, and the same chore ticked on both counts once. The one rare exception: two devices that are both offline and both finish the same time of day may each play the celebration once.',
        ],
      },
      {
        type: 'callout',
        content:
          'Chore lists you made in <a href="/help/features/beanie-lists">Beanie Lists</a> before the choreboard arrived stay exactly where they are, and keep working as lists (on the wall, they’re in <strong>Lists</strong>). Nothing is moved for you. To bring them over, add the same chores here with <strong>Add Chores</strong> (a set may get you most of the way), then delete the old list in Beanie Lists. Deleting a list can’t be undone, so add the chores here first.',
        title: 'Already have a chores list?',
        icon: '\u{1F9FE}',
      },

      { type: 'heading', content: 'What’s next?', level: 2, id: 'whats-next' },
      {
        type: 'list',
        content: '',
        items: [
          '<a href="/help/features/beanie-lists">Beanie Lists</a>: for groceries, packing and every other checklist',
          '<a href="/help/getting-started/set-up-the-beanie-wall">Set up the beanie wall on a tablet</a>: put the chores on the kitchen wall',
          '<a href="/help/how-it-works/your-daily-briefing">Your Daily Briefing</a>: where chore lines come to find you',
          '<a href="/help/features/stars-and-rewards">Stars and rewards for chores</a>: a star for every chore, an optional weekly reward and special rewards',
        ],
      },
    ],
  },
  {
    slug: 'stars-and-rewards',
    category: 'features',
    title: 'Stars and rewards for chores',
    excerpt:
      'Turn every ticked chore into a star, pick an optional weekly reward and bigger special rewards, and see how each child’s week is going. Stars are never money.',
    icon: '\u{2B50}',
    readTime: 8,
    updatedDate: '2026-11-18',
    sections: [
      {
        type: 'paragraph',
        content:
          'Kids love seeing their effort add up. <strong>Stars and Rewards</strong> turns each chore a child ticks on <a href="/help/features/the-choreboard">The Choreboard</a> into a star, so a week of chores becomes a path toward something to look forward to, like ice cream on Friday or a sleepover next month. There is no points system to run and nothing to spend. It is off until a grown-up turns it on.',
      },
      {
        type: 'paragraph',
        content:
          'By the end of this guide you will have Stars and Rewards switched on, a weekly reward and special rewards set up if you want them, and you will know how to give bonus stars, take stars away, and read the Star Report.',
      },

      { type: 'heading', content: 'Turning it on', level: 2, id: 'turning-it-on' },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>The Choreboard</strong> as a grown-up. Children don’t see the view switch.',
          'At the top, tap <strong>Rewards</strong>, the last pill in the view switch. The view is headed <strong>Stars and Rewards</strong>.',
          'Tap <strong>Turn On Stars and Rewards</strong>.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Once it is on, the same view shows the <strong>Enable Rewards</strong> switch at the top with everything you can set up. Every setting is optional. Only chores belonging to children earn stars, and a grown-up’s chores never do.',
      },

      { type: 'heading', content: 'What kids see', level: 2, id: 'what-kids-see' },
      {
        type: 'paragraph',
        content:
          'Children keep doing exactly what they did before: tick their chores. On their day they see a thin arc around their picture, a star count like <strong>4 stars this week</strong>, and what each chore is worth, like <strong>Worth 2 stars</strong>. There is nothing to tap and nothing to set up. If a weekly reward is on, the arc fills toward it. When it is reached, the reward’s picture bursts out with stars, a happy sound plays (if the device’s sound is on), and a banner says so, like <strong>Ice Cream earned!</strong> That celebration plays once per child per week, across all your devices, on the next screen that shows that child: their lane on the beanie wall or their day in the app. For the rest of the week a small star sits on the arc around their picture. The same arc and count appear in each child’s lane on the <a href="/help/getting-started/set-up-the-beanie-wall">beanie wall</a>.',
      },

      { type: 'heading', content: 'On the beanie wall', level: 3, id: 'on-the-wall' },
      {
        type: 'paragraph',
        content:
          'On the wall’s <strong>Chores</strong> view, a child can tap their own face in their lane to see their stars and rewards: this week’s path to the weekly reward, every special reward with its progress (a finished one says <strong>Earned</strong>), and this week’s bonus stars and stars taken away, with the note, the day and who gave them. Once the weekly reward is reached, the sheet opens with a banner like <strong>Ice Cream earned!</strong> every time that week. If Stars and Rewards is off, or a child has no reward set up yet, the sheet explains that a grown-up can set it up in the app. Tapping a grown-up’s face shows a button for each child, to look at theirs.',
      },
      {
        type: 'callout',
        content:
          'Nothing can be changed from the stars sheet, and anyone at the wall can read it, bonus notes included. Write notes you are happy for a visitor to see.',
        title: 'Read only, and readable by anyone at the wall',
        icon: '\u{1F440}',
      },

      { type: 'heading', content: 'Setting a weekly reward', level: 2, id: 'weekly-reward' },
      {
        type: 'paragraph',
        content:
          'The <strong>Weekly Reward</strong> is one reward for each child who reaches the bar this week, such as ice cream or a movie night. It starts fresh at the start of every week, on the day set under <strong>Week Starts On</strong> in Settings.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Tap <strong>Rewards</strong> in the view switch, then switch on <strong>Weekly Reward</strong>.',
          'Type a <strong>Reward Name</strong> and, if you like, tap the emoji to <strong>Pick an Emoji</strong>.',
          'Under <strong>The Bar</strong>, choose how much of a full week’s stars a child needs, from 50% to 100% in steps of 5. Each child’s own “N of M stars” is listed below it, so you can see what the bar means for them.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Changes save as you make them, and there is no Save button. When a child reaches the bar, the reward shows <strong>Achieved</strong>. Nothing is spent and nothing is marked off: it is a way to celebrate, and handing over the ice cream is up to you.',
      },

      { type: 'heading', content: 'What chores are worth', level: 2, id: 'chore-worth' },
      {
        type: 'paragraph',
        content:
          'Every chore starts at 1 star. If some chores deserve more, set them under <strong>What Chores Are Worth</strong>.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Under <strong>Whose Chores</strong>, pick a child.',
          'Use the stepper beside a chore to give it 1 to 5 stars.',
          'Watch <strong>Pip’s Week So Far</strong> to see the change at once. The line <strong>A full week for Pip</strong> shows the most stars that child can earn from chores.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'A chore shared by two children has one value for both. If a child has no chores yet, you will see a note to add some first.',
      },

      {
        type: 'heading',
        content: 'Extra special rewards',
        level: 2,
        id: 'extra-special-rewards',
      },
      {
        type: 'paragraph',
        content:
          'A special reward comes on top of the weekly reward, which is what makes it special. The weekly reward might be an allowance; a special reward is something bigger, like ice cream, a day at the park, a sleepover or a trip. Special rewards are optional, and you can have as many as you like.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Under <strong>Extra Special Rewards</strong>, tap <strong>Add Special Reward</strong>.',
          'Type the <strong>Special reward name</strong>.',
          'Choose the <strong>Kind</strong>. <strong>This Week</strong> counts this week’s stars only and starts again every week. <strong>Saved Up</strong> keeps counting across weeks until it is reached, and nothing is spent along the way.',
          'For a Saved Up special reward, choose <strong>One Time or Repeats</strong>. <strong>One Time</strong> can be achieved once. <strong>Repeats</strong> starts again from zero the week after a child reaches it.',
          'For a One Time special reward, choose <strong>After It’s Achieved</strong>. <strong>Leaves on Its Own</strong> (the default) takes it off the board when the week it was achieved in ends. <strong>Stays Until Given</strong> keeps it on the board until a grown-up marks it as given.',
          'Set the <strong>Price</strong>, either in full weeks or in stars (type in either box), then tap <strong>Add Special Reward</strong>.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'To change or delete a special reward, tap it in the list. Deleting takes it off the list for every child, and stars already earned stay where they are. Under <strong>Who Is It For</strong>, a special reward can be for <strong>All Kids</strong> or only the children you pick. For the weekly reward and special rewards alike, the icon is picked from the name as you type, you can choose your own, and renaming a reward to something different that it recognizes picks a fresh one.',
      },
      {
        type: 'callout',
        content:
          'A child with big chores can earn far more stars in a week than a child with small ones, so the same star price can take one child a month and another a whole season. Pricing in <strong>full weeks</strong> asks the same effort of each child. The special reward form shows <strong>What That Means for Each Child</strong>, and if the difference is large it suggests a price in full weeks instead. A price above one full week means bonus stars are needed to reach it.',
        title: 'Price in full weeks to keep it fair',
        icon: '\u{2696}\u{FE0F}',
      },

      {
        type: 'heading',
        content: 'Bonus stars and taking stars away',
        level: 2,
        id: 'bonus-and-take-away',
      },
      {
        type: 'paragraph',
        content:
          'Sometimes a child deserves a little extra, and sometimes a day goes sideways. A grown-up can always do either.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Tap <strong>Give Stars</strong>. It sits at the top of the <strong>Star Report</strong> and <strong>Rewards</strong> views, and on a child’s day (<strong>Give Pip Stars</strong>).',
          'Pick <strong>Who</strong>, then choose <strong>Give Bonus</strong> or <strong>Take Away</strong>.',
          'Pick <strong>How Many</strong>, from 1 to 20.',
          'For a bonus, <strong>What For (Optional)</strong> is a short note the child will see. For taking stars away, <strong>A Short Reason</strong> is required, because the child reads it. Say it the way you would say it to them.',
          'Check <strong>Pip Will See</strong>, which shows exactly what the child will be shown, then tap <strong>Give 3 Stars</strong> or <strong>Take Away 2 Stars</strong>.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'A child sees a bonus as a friendly note, like “Mom gave you 3 bonus stars!”. Taking stars away is shown gently, like “Dad took away 1 star.”, with the reason in quotes and a reminder that the next chore wins it right back. You can only take away as many stars as the child has this week. If you made a mistake, tap the child’s <strong>Bonus</strong> number in the Star Report to see that week’s bonus stars, and remove one from this week there.',
      },

      { type: 'heading', content: 'The Star Report', level: 2, id: 'star-report' },
      {
        type: 'paragraph',
        content:
          'Tap <strong>Star Report</strong> in the view switch (it appears between <strong>Chores</strong> and <strong>Rewards</strong> once Stars and Rewards is on) to see how each child’s week went. At the top is the <strong>Chores Done</strong> board, with <strong>Stars</strong>, <strong>Bonus</strong> and weekly reward columns beside each child: the stars earned from chores, the bonus (like “+2” for bonus stars or “-1” when a star was taken away), and the total against the bar (like “12 of 15”) or the day the weekly reward was <strong>Achieved</strong>. When a child has any bonus stars that week, tap their <strong>Bonus</strong> number to see who gave or took away how many, on which day, and why. Below the board, <strong>Stars by Week</strong> charts each child’s weeks with their total, and <strong>Special Rewards Progress</strong> shows a progress bar for each child toward each special reward, or the day it was <strong>Achieved</strong>. An achieved <strong>One Time</strong> special reward that is still on the board shows a <strong>Mark as Given</strong> button on each child’s line while this week is showing, so a grown-up can mark it as handed over. The toast that follows has an <strong>Undo</strong> for a few seconds, and after that it cannot be undone. Tap <strong>Add Special Reward</strong> there to add one, or tap a special reward to change it. Each child is shown against their own weeks, never ranked against a sibling. Tap a week’s bar in <strong>Stars by Week</strong> to see what made up that week: each day’s chores and stars, the bonus stars, and the total.',
      },
      {
        type: 'paragraph',
        content:
          'Use the week stepper in the <strong>Chores Done</strong> board’s header to go back up to four weeks, then <strong>Back to This Week</strong> to return. The Chores view has the same stepper on its <strong>Chores Done</strong> board, with a note that you are looking back, and today’s cards above it stay live. Earlier weeks are read only: nothing in them can be ticked or changed.',
      },

      { type: 'heading', content: 'Things to know', level: 2, id: 'things-to-know' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Stars are not money.</strong> They have nothing to do with the accounts or budgets in beanies.family, and nothing is ever spent or taken from a balance. A reached reward just says <strong>Achieved</strong>.',
          '<strong>Saved Up special rewards priced in full weeks show progress in stars, and those numbers can shift.</strong> A full week is worked out from a child’s chores, so adding, removing or re-valuing a chore changes the number of stars the special reward needs.',
          '<strong>An achieved special reward can stop showing as achieved.</strong> If a grown-up raises a special reward’s price later, a child who had reached the old price may need more stars again. A reward marked as given stays gone, even if stars are taken back or the price is raised. Lowering the price can make a Leaves on Its Own reward leave at once, so choose <strong>Stays Until Given</strong> if you want to hand it over first.',
          '<strong>Changing After It’s Achieved works on what is already there.</strong> Switching a reward to <strong>Leaves on Its Own</strong> removes rewards achieved in an earlier week right away and for good. Switching to <strong>Stays Until Given</strong> does not bring back rewards that already left. A finished reward stays in the rewards settings list tagged <strong>Finished</strong>, where it can be edited or deleted.',
          '<strong>A finished week is recorded when a device opens the family.</strong> That has to happen within about four weeks of the week ending. Otherwise the Star Report says <strong>No record for this week</strong>.',
          '<strong>Changing a chore’s value applies to the whole current week.</strong> Stars already earned from that chore this week change with it, so a change on Thursday also changes Monday’s tick.',
          '<strong>A past week cannot be changed.</strong> Once a week is finished, its stars, special rewards and bonus stars are fixed.',
          '<strong>Only grown-ups can set this up.</strong> Children tick chores and see their stars, and nothing else changes for them.',
        ],
      },
      {
        type: 'callout',
        content:
          'To stop, tap <strong>Rewards</strong> in the view switch and switch off <strong>Enable Rewards</strong>. Stars and rewards pause, the stars each child earned so far that week are kept, and chores carry on exactly as before.',
        title: 'Changed your mind?',
        icon: '\u{1F44D}',
      },

      { type: 'heading', content: 'What’s next?', level: 2, id: 'whats-next' },
      {
        type: 'list',
        content: '',
        items: [
          '<a href="/help/features/the-choreboard">The Choreboard: chores by time of day</a>: add and tick the chores that earn the stars',
          '<a href="/help/getting-started/set-up-the-beanie-wall">Set up the beanie wall on a tablet</a>: put the stars on the kitchen wall',
        ],
      },
    ],
  },
  {
    slug: 'sharing-feedback',
    category: 'features',
    title: 'Sharing feedback with the beanies team',
    excerpt:
      'Tell us how beanies.family is treating your family — a quick score and a few words go straight to the people building it.',
    icon: '\u{1F4AC}',
    readTime: 2,
    updatedDate: '2026-12-04',
    sections: [
      {
        type: 'paragraph',
        content:
          "beanies.family is built by a small team that genuinely wants to hear from you. The quickest way to reach us from inside the app is to share a little feedback — how likely you'd be to recommend beanies, and anything on your mind.",
      },
      {
        type: 'heading',
        content: 'Sharing feedback any time',
        level: 2,
        id: 'share',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open the menu and tap <strong>Share feedback</strong> (in the footer, near Help and Settings).',
          'Tap a number from 0 to 10 for how likely you are to recommend beanies.family.',
          'Add a few words if you like — the question tailors itself to your score, and it’s always optional.',
          'Tap <strong>Send feedback</strong>. That’s it — usually about ten seconds.',
        ],
      },
      {
        type: 'heading',
        content: 'The occasional prompt',
        level: 2,
        id: 'prompt',
      },
      {
        type: 'paragraph',
        content:
          'Every so often the same short prompt may pop up on its own when you open the app, so you don’t have to go looking for it. You can answer it, or just close it — closing counts as “asked,” so we won’t bring it up again for a while. You’ll never see it stacked on top of another pop-up.',
      },
      {
        type: 'paragraph',
        content:
          'Prefer not to be prompted? Turn it off any time in <strong>Settings → Occasional feedback prompt</strong>. The <strong>Share feedback</strong> menu entry stays available whenever you do want to reach us.',
      },
      {
        type: 'heading',
        content: 'Rating beanies.family in the app stores',
        level: 2,
        id: 'rate',
      },
      {
        type: 'paragraph',
        content:
          'If beanies.family is working well for your family, a review in the app store is one of the best ways for other families to find it. It is entirely up to you, and nothing in the app depends on it.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Any time:</strong> tap <strong>Rate beanies.family</strong> in <strong>Settings</strong>, just under the feedback prompt switch. On iPhone it opens the App Store review screen, on Android it opens the Google Play listing, and on the web it opens a page that links to both stores.',
          '<strong>After you send feedback:</strong> the thank-you screen also has a rate link.',
          '<strong>An occasional ask:</strong> after something good happens, the app may gently ask. On iPhone this is Apple’s own rating window; on Android it is a small card with <strong>Rate</strong> and <strong>Not now</strong>.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'The ask is rare (at most every couple of months on a device), never appears right when the app opens, and never lands close to the feedback prompt.',
      },
      {
        type: 'heading',
        content: 'What we can (and can’t) see',
        level: 2,
        id: 'privacy',
      },
      {
        type: 'infoBox',
        content:
          'Your feedback never includes any of your financial data — just your score and whatever words you choose to write. Contact details are optional and only used if you asked us to reply; they’re never shared.',
      },
    ],
  },
  {
    slug: 'account-details',
    category: 'features',
    title: 'Keep account details in one place',
    excerpt:
      'Store the reference details you always dig for — account number, online-banking link, card last-4, crypto wallets — right on the account.',
    icon: '\u{1F3E6}',
    readTime: 3,
    updatedDate: '2026-08-05',
    sections: [
      {
        type: 'paragraph',
        content:
          "An account can hold more than a balance. Under <strong>More Details</strong> on any account you can jot down the reference details you always end up hunting for — the account number, where you log in, which card ends in what, or the public addresses of your crypto wallets. It's all optional, so add only what's useful to you.",
      },
      {
        type: 'heading',
        content: 'Add details to an account',
        level: 2,
        id: 'add-details',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open an account and tap <strong>Edit</strong> (or add a new one).',
          'Tap <strong>More Details</strong> to expand the extra fields.',
          'Fill in whatever you like and tap <strong>Save</strong>. Blank fields are simply skipped.',
        ],
      },
      {
        type: 'heading',
        content: 'Which fields appear',
        level: 2,
        id: 'which-fields',
      },
      {
        type: 'paragraph',
        content:
          'Every account can carry an <strong>account number</strong> (except cash, crypto, and credit cards), an <strong>online-banking link and user ID</strong>, and free-form <strong>notes</strong>. Beyond those, the fields adapt to the account type:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Checking / savings</strong> — routing or sort code, IBAN, SWIFT/BIC (and an interest rate for savings).',
          '<strong>Credit card</strong> — network, the last 4 digits, expiry, credit limit, and your statement and payment-due days.',
          '<strong>Crypto</strong> — a list of labelled public wallet addresses, each with an optional chain.',
        ],
      },
      {
        type: 'callout',
        title: 'Visible to your whole family',
        icon: '\u{1F46A}',
        content:
          'Account details are stored <strong>encrypted</strong> in your Family Data File, but everyone in your family can see them — the same as your balances. Only add what you’re happy for your family to see.',
      },
      {
        type: 'callout',
        title: 'What beanies never stores',
        icon: '\u{1F512}',
        content:
          'For your safety, beanies deliberately does <strong>not</strong> store your card’s CVV / security code, your PINs, your full card number, your online-banking password, or a crypto seed phrase or private key. Card details keep only the last 4 digits — just enough to recognise the card. A dedicated secure area for passwords is planned for a future update.',
      },
    ],
  },
  {
    slug: 'share-to-beanies',
    category: 'features',
    title: 'Share Something Straight to beanies',
    excerpt:
      'Send a photo, screenshot, PDF, link or selected text from any app on your phone into beanies, and it works out whether it is an activity, a trip, a recipe, a bank statement or a to-do.',
    icon: '\u{1F4E4}',
    readTime: 6,
    updatedDate: '2026-10-03',
    sections: [
      {
        type: 'heading',
        content: 'Why this exists',
        level: 2,
        id: 'why',
      },
      {
        type: 'paragraph',
        content:
          'The things worth putting into beanies almost never start in beanies. A party invitation arrives in a message, a flight confirmation lands in your email, a recipe turns up on a friend\u2019s feed. Until now, getting any of those in meant opening beanies, finding the right reader, and hunting for the file all over again.',
      },
      {
        type: 'paragraph',
        content:
          'Now you can send it straight across from wherever it already is. beanies reads it, works out what it is, and opens the right form with everything filled in for you to check.',
      },
      {
        type: 'heading',
        content: 'How to share something',
        level: 2,
        id: 'how',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'In whichever app the photo, screenshot, PDF or text is in, tap <strong>Share</strong> \u2014 for text, select the part you want first',
          'Choose <strong>beanies.family</strong> from the list that appears',
          'The first time, beanies asks your permission to send this one thing to be read \u2014 have a look at what it says, then agree',
          'beanies reads it and opens the matching form, already filled in',
          'Check it over and tap <strong>Save</strong>',
        ],
      },
      {
        type: 'callout',
        content:
          'Nothing is saved until you press <strong>Save</strong>. If beanies reads something wrong \u2014 or you change your mind \u2014 just close the form and nothing is added.',
        title: 'You always get the last word',
        icon: '\u2713',
      },
      {
        type: 'heading',
        content: 'What beanies can read',
        level: 2,
        id: 'what',
      },
      {
        type: 'paragraph',
        content:
          'Photos, screenshots, PDFs, links \u2014 and text you have selected. Share a recipe page, an event page or a YouTube video and beanies opens the page, reads it, and fills in the form. Anything else, like a spreadsheet or a zip file, simply will not list beanies as a choice.',
      },
      {
        type: 'paragraph',
        content:
          'beanies decides for itself which of five things it is looking at: an <strong>activity</strong> (an invitation, a school notice, a flyer), a <strong>trip</strong> (a flight, a hotel, a booking confirmation), a <strong>recipe</strong>, a <strong>bank statement</strong> (its lines become transactions for you to check), or a <strong>to-do</strong> (something someone has to do, like returning a form). If it genuinely cannot tell, it says so instead of guessing, and you can still add the item yourself.',
      },
      {
        type: 'heading',
        content: 'When a note is also a to-do',
        level: 2,
        id: 'todos',
      },
      {
        type: 'paragraph',
        content:
          'A lot of what gets forwarded is really something to do: \u201Creturn the signed permission slip by Friday\u201D, \u201Cpay the $12 trip fee\u201D, \u201Cpack sunscreen on the day\u201D. beanies picks these out as <strong>to-dos</strong>. Something you <em>do</em> (return, sign, pay, bring, pack, book, reply) is a to-do; something you <em>go to</em> at a time and place is an activity.',
      },
      {
        type: 'paragraph',
        content:
          'A note that is only a to-do, like \u201Cplease return the library book by Friday\u201D, opens the <strong>Family To-Do</strong> page with the to-do ready to check. A note that has an activity <em>and</em> things to do for it, like a field trip letter, gives you both from one read:',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'beanies shows <strong>Here\u2019s What We Found</strong>: the activity at the top (you finish it in the next step) and each to-do underneath',
          'Check each to-do. You can change its wording, who does it and when it is due, or tap <strong>Skip</strong> to leave it out (<strong>Undo skip</strong> brings it back)',
          'Tap the button at the bottom. It says what happens next, for example <strong>Save 3 to-dos, then add the activity</strong>',
          'The activity form opens with the details filled in. Check it and tap <strong>Save</strong>',
        ],
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Who does it.</strong> The person the note names, if they are in your family. Otherwise the person who holds the matching card in <strong>Who Owns What</strong> (School Forms, for a permission slip). Otherwise you, since you shared it. The reason shows under each to-do until you change it.',
          '<strong>When it is due.</strong> The date the note gives. Without one, something for the day itself is due on the activity\u2019s date, and anything else is due the day before so it is ready in time. When beanies works a date out for you, it never picks one that has already passed; a date the note states is kept as written. A time the note gives (\u201Cwalk the dog tomorrow at 10am\u201D) is kept when the to-do has a date. If beanies works out today as the date and the time has already passed, the time is left off. So \u201Ccall grandma at 3pm\u201D with no day stays undated, with no time.',
          '<strong>Already on your list.</strong> Read the same note twice and the to-dos you already have are shown as <strong>Already on your list</strong> (or <strong>Already done</strong>) and left out. Tap <strong>Add anyway</strong> if you really do want a second one.',
          '<strong>Links.</strong> A to-do\u2019s links go in its description, where they show as buttons. The activity\u2019s own web page goes in its <strong>Link</strong> field.',
        ],
      },
      {
        type: 'callout',
        content:
          'Your to-dos are saved before the activity form opens, so closing the form without saving keeps them; they are just not linked to an activity. Save the activity and each to-do shows a small link to it that opens the activity. Closing <strong>Here\u2019s What We Found</strong> with the \u2715 saves nothing at all.',
        title: 'The to-dos come first',
        icon: '\u2705',
      },
      {
        type: 'heading',
        content: 'Sharing text you have selected',
        level: 2,
        id: 'text',
      },
      {
        type: 'paragraph',
        content:
          'Sometimes there is no attachment at all \u2014 the details <em>are</em> the message. A class-group message with the trip date and the drop-off time, an email confirming a booking, a note a friend sent. Select the part with the details in it, tap <strong>Share</strong>, and choose beanies.',
      },
      {
        type: 'paragraph',
        content:
          'A whole message is fine; you do not need to trim it down to the useful part. beanies reads what you send and works out for itself whether it is an activity, a trip, a recipe, a bank statement or a to-do, exactly as it does for a photo. A tighter selection is still read a little more precisely, so it is worth trimming an enormous thread.',
      },
      {
        type: 'callout',
        content:
          'The text you select is sent to the private AI reader so it can be understood, in exactly the same way a photo is. It is used to fill in the form and is not kept separately. Nothing is added to your family\u2019s data until you check the form and press <strong>Save</strong>.',
        title: 'What happens to the text you share',
        icon: '\u{1F512}',
      },
      {
        type: 'heading',
        content: 'When beanies says no to some text',
        level: 3,
        id: 'text-limits',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Too little to go on.</strong> A few words cannot carry a date, a time and a place, so beanies asks for a bit more rather than guessing.',
          '<strong>A very long thread.</strong> An ordinary email is fine. Something enormous \u2014 a whole thread with every reply \u2014 is more than beanies reads in one go: it reads the beginning and tells you it did, so check the form before saving.',
          '<strong>A lot of reading in a short time.</strong> There is a limit on how much beanies reads for one family in an hour. It is there to keep costs predictable for everyone, and it tells you when it lifts. Sharing photos and PDFs is not affected.',
        ],
      },
      {
        type: 'heading',
        content: 'When what you share has a link in it',
        level: 3,
        id: 'text-with-links',
      },
      {
        type: 'paragraph',
        content:
          'Most messages worth sharing have a link somewhere \u2014 the school website, a payment page, a signature. beanies looks at how much you actually sent: share a <strong>whole message</strong> and it reads the message, treating the links in it as part of the text; share a <strong>link with a few words around it</strong> and it opens the link instead. You do not have to choose.',
      },
      {
        type: 'heading',
        content: 'Sharing a link',
        level: 2,
        id: 'links',
      },
      {
        type: 'paragraph',
        content:
          'Share a link the same way you share a photo \u2014 from the browser, from YouTube, from wherever it is. beanies opens the page, reads it, and works out whether it is an activity, a trip or a recipe.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Recipe pages</strong> often carry their recipe in a form beanies can read exactly \u2014 when they do, you get the real quantities and times, with nothing guessed at all.',
          '<strong>YouTube videos</strong> are read from the description, not the video. If the cook put a link to their recipe in the description, beanies follows it \u2014 which is usually where the exact quantities live.',
          '<strong>Pages behind a login or a paywall</strong> cannot be read. beanies will say so rather than guessing.',
        ],
      },
      {
        type: 'infoBox',
        content:
          'Sharing a photo with a caption? beanies reads the <strong>photo</strong> and ignores the caption \u2014 one share is always one item.',
        title: 'Photos win over captions',
        icon: '\u{1F4CE}',
      },
      {
        type: 'heading',
        content: 'Sharing several photos at once',
        level: 2,
        id: 'several',
      },
      {
        type: 'paragraph',
        content:
          'If one thing spreads across several photos \u2014 a two-page invitation, a recipe photographed from both sides of the card \u2014 select them all and share them together. beanies reads them as the pages of <strong>one</strong> item and gives you a single form, not one form per photo.',
      },
      {
        type: 'infoBox',
        content:
          'beanies reads up to five pages at a time. Share more than that and it will tell you it only read the first few \u2014 it never drops pages quietly. The first photo is the one kept and attached to the saved item.',
        title: 'How many at once',
        icon: '\u{1F5BC}\uFE0F',
      },
      {
        type: 'heading',
        content: 'If nothing happens',
        level: 2,
        id: 'troubleshooting',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>\u201CSign in first\u201D</strong> \u2014 beanies needs you signed in before it can put anything in your pod. Open beanies, sign in, then share it again.',
          '<strong>\u201CAlmost ready\u201D</strong> \u2014 beanies was still opening your family\u2019s data. Give it a moment and share it again.',
          '<strong>\u201CStill reading\u201D</strong> \u2014 one document is already being read. Wait for that one to finish, then share the next.',
          '<strong>\u201CReader unavailable\u201D</strong> \u2014 beanies worked out what it was, but that reader is switched off for your family, or your role does not include editing that part of the pod. An owner can check this in Settings.',
        ],
      },
      {
        type: 'heading',
        content: 'What happens to what you share',
        level: 2,
        id: 'privacy',
      },
      {
        type: 'paragraph',
        content:
          'The same thing that happens with the readers inside the app: the document is sent to be read, and nothing else about your family goes with it. You are asked for permission the first time, and the details are in the note that appears \u2014 there is more in <strong>How beanies AI handles your photos</strong>.',
      },
      {
        type: 'infoBox',
        content:
          'Inside the app, opened from a page\u2019s <strong>✨ Magic beans</strong> button, the magic beans drawer has a row of tiles under the paste box. If you already know what you are handing over, tap its tile (activity, trip, recipe, bank statement or to-do) before you read it and beanies reads it as that straight away. Picking <strong>To-do</strong> gives you only the to-dos; picking <strong>Activity</strong> still brings along any to-dos that come with it. Opened from a page, the drawer picks that page\u2019s tile for you (Transactions on the Transactions page, Trip on Travel Plans); tap it again to clear it. The box behind the <strong>+</strong> button has no tiles: type or attach, tap <strong>Send</strong>, and beanies works it out. With no tile picked, beanies works it out. Either way, <strong>Not right?</strong> at the bottom of the review still lets you change it afterwards.',
        title: 'Tell beanies what it is first, if you like',
        icon: '\u2728',
      },
    ],
  },
  {
    slug: 'import-a-bank-statement',
    category: 'features',
    title: 'Import a Bank Statement with Magic Beans',
    excerpt:
      'Hand beanies a bank or card statement and check the transactions it finds before anything is added, with the ones you already entered matched up instead of doubled.',
    icon: '\u{1F3E6}',
    readTime: 5,
    updatedDate: '2026-10-03',
    sections: [
      {
        type: 'paragraph',
        content:
          'Typing every transaction by hand is the fastest way to stop keeping track at all. Instead, give beanies your statement: a PDF from your bank, a photo or screenshot of your recent transactions, a CSV export, or text copied from your banking app. beanies reads it, lines it up against what you have already entered, and shows you everything before a single transaction is added.',
      },
      {
        type: 'callout',
        content:
          'Nothing is saved until you confirm the list. The statement itself is not kept, by the AI service or by beanies.',
        title: 'You check everything first',
        icon: '\u{1F9FE}',
      },
      {
        type: 'heading',
        content: 'Importing a statement',
        level: 2,
        id: 'how-to-import',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Budgets</strong> and tap <strong>Import a statement</strong>, or tap the <strong>+</strong> button anywhere, attach the statement (or paste its text) and tap <strong>Send</strong>: beanies recognizes a statement and reads it page by page',
          'Paste the text, take a photo, or choose the file',
          'beanies tells you how many pages it will read and what it sends. Tap <strong>Read my statement</strong> (with the privacy check switched off in Settings, this step appears only the first time)',
          'Check the account at the top. beanies picks it from the statement when it can; change it if it is wrong',
          'Go through the list, change anything you need to, and tap <strong>Add</strong> at the bottom',
        ],
      },
      {
        type: 'heading',
        content: 'What the list shows',
        level: 2,
        id: 'the-list',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>A plain line</strong> is new. It is ticked, so it will be added. Untick it to leave it out, or tap its name to change the date, amount, category or account.',
          '<strong>A card with two sides</strong> looks like something you already entered: the statement on the left, your entry on the right. <strong>Merge</strong> keeps your entry (its name, its link to a recurring payment or an activity) and updates it with the amount and date from the statement. <strong>Keep both</strong> adds the statement line as well. <strong>Skip</strong> leaves it out. A card with a <strong>dashed border</strong> says <strong>Possibly already in beanies</strong>: the amount is close to something you have (often a charge entered twice, or one added by an earlier import), but not close enough to be sure. Both are kept unless you choose Merge or Skip, and Merge all never touches these cards.',
          "<strong>A dashed line</strong> was added by an earlier import, so it is unticked. Overlapping imports (last week's screenshot and this week's) never add the same line twice.",
          '<strong>Tick all</strong>, <strong>Untick all</strong> and <strong>Merge all</strong> (and friends) work on the whole list, and the tick beside each day works on that day. You can still change any line afterwards.',
        ],
      },
      {
        type: 'callout',
        content:
          'A recurring payment you set up for the 1st often leaves your account mid-month, and not always for the exact amount. beanies still offers to merge it, as long as it lands in the same month. One charged in a different month from when it was due shows as a new line instead, so check it before you add it.',
        title: 'Recurring payments',
        icon: '\u{1F501}',
      },
      {
        type: 'heading',
        content: 'Long statements, and what each read costs',
        level: 2,
        id: 'long-statements',
      },
      {
        type: 'paragraph',
        content:
          'beanies reads a statement one page at a time, and each page is one magic bean. Pages that are only terms, adverts or a payment slip are left out, and the list says so, with a <strong>Read it anyway</strong> button in case beanies got one wrong. If a page could not be read, the list tells you that too, so you know which lines to look for.',
      },
      {
        type: 'heading',
        content: 'After you import',
        level: 2,
        id: 'afterwards',
      },
      {
        type: 'paragraph',
        content:
          'Every added or merged transaction is marked <strong>reconciled</strong>: it matches your bank. Its details show what it said on your statement, so you can recognise it next month. A reconciled transaction that belongs to a recurring payment no longer changes when you edit that recurring payment, because it now records what the bank actually took.',
      },
      {
        type: 'paragraph',
        content: 'Only family members who can see the finances can import a statement.',
      },
    ],
  },
  {
    slug: 'import-your-google-calendar',
    category: 'features',
    title: 'Import your Google Calendar',
    excerpt:
      'Import the events you already have in Google, once, choosing exactly which ones come across and what happens to each afterwards.',
    icon: '\u{1F4C5}',
    readTime: 5,
    updatedDate: '2026-12-03',
    sections: [
      {
        type: 'paragraph',
        content:
          'When you connect Google Calendar, beanies starts sending your beanies activities out to it. What it does not do on its own is bring your existing Google events IN. If you already have a year of swimming lessons, football and dentist appointments in Google, retyping them is a lot to ask, and typing them by hand leaves you with two of everything.',
      },
      {
        type: 'paragraph',
        content:
          'So there is a one-time import. You choose which calendars to read, beanies shows you what it found, and you tick what you want. Nothing is imported until you pick it.',
      },
      {
        type: 'callout',
        content:
          'The import itself runs once. It does not start watching your Google Calendar, and it will not pull in events you add there later. You can run the import again whenever you like, and it never re-imports anything it has already imported.',
        title: 'An import, not a feed',
        icon: '\u{1F9F3}',
      },
      {
        type: 'heading',
        content: 'Importing your events',
        level: 2,
        id: 'how-to-import',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Go to <strong>Settings</strong> and open the <strong>Calendars</strong> card',
          'Tap <strong>Import Events</strong>, then choose <strong>From Google Calendar</strong> and the calendar you connected (or tap <strong>Import my events</strong> on its card)',
          'Tick the calendars you want beanies to read. Only calendars you own or can edit can be ticked. A calendar that is only shared with you to view, or one you subscribe to, like a holidays feed, is greyed out',
          'Tap <strong>Find events to import</strong>. beanies reads the next 12 months. Nothing is written yet',
          'Everything it found is already ticked. Untick anything you do not want imported',
          'Tap <strong>Import N events</strong>, and confirm',
        ],
      },
      {
        type: 'heading',
        content: 'What happens to each event afterwards',
        level: 2,
        id: 'what-happens',
      },
      {
        type: 'paragraph',
        content:
          'This is the part worth reading, because not every event can be treated the same way. Each row in the list tells you which it is.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>kept in sync</strong> — you created this event, so beanies can keep it in step with Google. Editing it in beanies updates the original event there. No second copy, nothing duplicated.',
          '<strong>copy only</strong> — someone else created this one, so beanies is not allowed to change it in Google. beanies takes a copy, the Google event is left exactly as it is, your beanies edits stay in beanies, and their later changes stay in Google.',
          '<strong>next date only</strong> — this one repeats in a way beanies cannot match exactly. Rather than guess and get your schedule wrong, beanies imports a single event on the next date the series happens.',
        ],
      },
      {
        type: 'callout',
        content:
          'An event marked "copy only" stays labelled in your planner afterwards, so months later you are never left wondering why an edit you made in beanies did not show up in Google. It is not a fault: beanies genuinely cannot change an event that someone else created.',
        title: 'Why some edits do not reach Google',
        icon: 'ℹ️',
      },
      {
        type: 'heading',
        content: 'Time zones',
        level: 2,
        id: 'time-zones',
      },
      {
        type: 'paragraph',
        content:
          'Imported events are converted into your family’s <strong>home time zone</strong>, so a 10:45 swimming lesson stays at 10:45 on every device, wherever it is. Set the home time zone in <strong>Settings → Region &amp; Holidays</strong>. An event you imported keeps its own time zone in Google until you edit it in beanies. After that, beanies writes it in the home time zone.',
      },
      {
        type: 'heading',
        content: 'Repeating events',
        level: 2,
        id: 'repeating-events',
      },
      {
        type: 'paragraph',
        content:
          'A weekly swimming lesson is imported as <strong>one repeating activity</strong>, not as thirty separate ones. That holds even when the lesson started a long time ago: beanies reads the next 12 months, but a series that began two years ago and is still running is still found.',
      },
      {
        type: 'paragraph',
        content:
          'A few repeat patterns cannot be matched faithfully, usually because Google allows shapes beanies has no way to describe. Those are the ones labelled <strong>next date only</strong>. A series you have been pruning is treated the same way: if you have deleted the odd occurrence in Google, beanies will not put those back. Nothing is lost in Google either; the original series carries on exactly as before.',
      },
      {
        type: 'heading',
        content: 'What beanies reads, and what it does not',
        level: 2,
        id: 'what-it-reads',
      },
      {
        type: 'list',
        content: '',
        items: [
          'It reads the <strong>title, description, place, times and repeat pattern</strong> of your events.',
          'It does <strong>not</strong> read your guest lists. Other people’s email addresses are never requested and never stored in your family file.',
          'It reads only the calendars you tick, and only calendars you own or can edit can be ticked. A calendar that is shared with you to view only is greyed out in the import.',
          'beanies reads the content of your events only when you ask it to, such as when you run this import.',
        ],
      },
      {
        type: 'callout',
        content:
          'beanies never deletes an event it did not create. Deleting an imported activity removes it from beanies and leaves the Google event where it was. The same is true if you disconnect the calendar, or change which calendar beanies syncs to: nothing you imported is deleted from Google.',
        title: 'Your Google events are safe',
        icon: '\u{1F512}',
      },
      {
        type: 'heading',
        content: 'Things worth knowing',
        level: 2,
        id: 'good-to-know',
      },
      {
        type: 'list',
        content: '',
        items: [
          'beanies can only keep events <strong>in sync</strong> if they live on the calendar it syncs to. Events on your other calendars are imported as copies.',
          'If you later change which calendar beanies syncs to, events that were kept in sync become copies. They stay exactly where they are in Google — beanies simply stops claiming them, so you never end up with two.',
          'Imported activities arrive assigned to you and without a category, so you may want to tidy a few of them afterwards.',
          'If you have a great many events, beanies lists the soonest 200 that are new to it and tells you it has done so.',
          'Running the import again is safe. Anything already imported is shown but cannot be picked twice.',
          'Connecting, disconnecting and importing need a family member who can manage the pod.',
          'Coming from another app? Use <a href="/help/features/import-a-calendar-file">Import a Calendar File</a> instead.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Once your events are in, they behave like any other beanies activity: they show up on the <strong>Family Planner</strong>, on the beanie wall, and in your daily briefing.',
      },
    ],
  },
  // Calendar file import (#159). Per-app export sections carry heading ids
  // (`apple-calendar`, `google-calendar`, `outlook`, `timetree`, `cozi`) that the import
  // screen's "How do I get this file from..." pills link to; do not rename them.
  {
    slug: 'import-a-calendar-file',
    category: 'features',
    title: 'Import a Calendar File',
    excerpt:
      'Bring your events across from Apple Calendar, Outlook, TimeTree, Cozi or any app that can save a calendar file, review them first, and undo the import if you change your mind.',
    icon: '\u{1F4C5}',
    readTime: 7,
    updatedDate: '2026-12-09',
    sections: [
      {
        type: 'paragraph',
        content:
          'Moving to beanies from another calendar app should not mean retyping a year of swimming lessons and dentist visits. Most calendar apps can save your events as a <strong>calendar file</strong> (it ends in <code>.ics</code>). Hand that file to beanies, look over what it found, and your schedule comes across as ordinary activities.',
      },
      {
        type: 'paragraph',
        content:
          'The file is read <strong>on your device</strong> and is never uploaded anywhere. Nothing is saved until you have reviewed the list and tapped import.',
      },
      { type: 'heading', content: 'Importing the file', level: 2, id: 'how-to-import' },
      {
        type: 'steps',
        content: '',
        items: [
          'Get the file from your old app. The sections further down cover <a href="#apple-calendar">Apple Calendar</a>, <a href="#google-calendar">Google Calendar</a>, <a href="#outlook">Outlook</a>, <a href="#timetree">TimeTree</a> and <a href="#cozi">Cozi</a>',
          'In beanies, go to <strong>Settings</strong> and open the <strong>Calendars</strong> card',
          'Tap <strong>Import Events</strong>, then choose <strong>From a calendar file</strong>',
          'Choose your file, or drop it onto the window. beanies checks what is inside the file, not what it is called',
          'Pick how far back to look: <strong>3, 6, 9 or 12 months</strong> of past events. All upcoming events always come in',
          'Review the list (see below), then import the ones you want',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Only a family member who can manage the pod can import a file. Everyone in the family then sees the events.',
      },
      { type: 'heading', content: 'What comes across', level: 2, id: 'what-comes-across' },
      {
        type: 'list',
        content: '',
        items: [
          'The <strong>title, notes and location</strong> of each event.',
          '<strong>All-day, timed and multi-day</strong> events, in your family’s home time zone.',
          '<strong>Repeating events</strong> arrive as one repeating activity, with any dates that were skipped and any single dates that were edited.',
          'Guest lists, attachments and reminders are not read.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Some repeats cannot be matched exactly, for example a pattern beanies has no way to describe. Those are listed under <strong>Can’t Import</strong> with the reason, and you can choose to bring them in as <strong>one-time events</strong> on their original date instead. The button tells you how many will arrive.',
      },
      { type: 'heading', content: 'The review screen', level: 2, id: 'review' },
      {
        type: 'list',
        content: '',
        items: [
          'Three counts sit at the top and work as filters: <strong>Will Import</strong>, <strong>Already Here</strong> and <strong>Can’t Import</strong>.',
          'Events are grouped by month. Use the search box to find one, <strong>select all</strong> to tick everything shown, or tick events one by one.',
          'beanies guesses a <strong>category</strong> for each event from its title. Tap the category on a row to change it. If it cannot tell, the event is filed under Other.',
          '<strong>Who are these for?</strong> starts as Everyone. Choose specific family members if the events belong to them.',
        ],
      },
      {
        type: 'callout',
        content:
          'Importing the same file again adds nothing. Anything already in beanies, including events from the Google import, is shown under <strong>Already Here</strong> and cannot be picked twice.',
        title: 'Safe to run twice',
        icon: '\u{1F501}',
      },
      {
        type: 'heading',
        content: 'If a Google calendar is connected',
        level: 2,
        id: 'with-google',
      },
      {
        type: 'paragraph',
        content:
          'Imported events are ordinary activities, so they are added to a connected Google calendar like any other activity. To avoid doubles, beanies first looks in the connected calendar. An event that is already there is matched and <strong>never added twice</strong>.',
      },
      {
        type: 'list',
        content: '',
        items: [
          'For an event that was matched, later edits you make in beanies are <strong>not sent</strong> to that Google calendar. The Google copy stays as it is.',
          'If a connected calendar cannot be read, the import waits until it can. You can try again, reconnect it or disconnect it.',
          'A known limit: an event that reached Google by a route that changed its identifier is not recognized, and is added as a new event.',
        ],
      },
      {
        type: 'callout',
        content:
          'Connect Google Calendar <strong>before</strong> you import (or use the <a href="/help/features/import-your-google-calendar">Google import</a> instead). A calendar you connect afterwards receives the imported events as new ones, so you could end up with two of each.',
        title: 'Connect first, then import',
        icon: '\u{1F4A1}',
      },
      { type: 'heading', content: 'Removing an import', level: 2, id: 'remove' },
      {
        type: 'paragraph',
        content:
          'Changed your mind? Go to <strong>Settings → Calendars</strong>, open the import under <strong>Imported</strong> and tap <strong>Remove this import</strong>. The confirmation tells you exactly how many events will go. beanies deletes the events from that import that nobody has changed, and keeps the ones that were edited or are in use since (for example, on a list or a to-do).',
      },
      {
        type: 'heading',
        content: 'How do I get the file from my app?',
        level: 2,
        id: 'get-the-file',
      },
      {
        type: 'paragraph',
        content:
          'Menus change from time to time, so if a label looks a little different on your screen, look for the closest match.',
      },
      { type: 'heading', content: 'Apple Calendar', level: 3, id: 'apple-calendar' },
      {
        type: 'paragraph',
        content:
          'Apple Calendar can only export a file from the <strong>Calendar app on a Mac</strong>. An iPhone, an iPad or iCloud.com cannot save a calendar file, so borrow a Mac that is signed in to the same Apple account.',
      },
      ...(APPLE_CALENDAR_IMPORT_HELP_LIVE
        ? [
            {
              type: 'paragraph' as const,
              content:
                'On an iPhone or iPad, the beanies.family app can read your Apple calendars directly, so no file is needed. See <a href="/help/features/import-from-apple-calendar">Import from Apple Calendar</a>.',
            },
          ]
        : []),
      {
        type: 'steps',
        content: '',
        items: [
          'On the Mac, open the <strong>Calendar</strong> app',
          'Click the calendar you want in the sidebar',
          'In the menu bar choose <strong>File → Export → Export…</strong>',
          'Save the file, then bring it to the device you use for beanies (AirDrop, email or a cloud folder all work)',
        ],
      },
      { type: 'heading', content: 'Google Calendar', level: 3, id: 'google-calendar' },
      {
        type: 'paragraph',
        content:
          'Google gives you a single zip file with one calendar file per calendar inside. beanies does not open zip files, so unzip it first. (If you use Google Calendar with beanies, the <a href="/help/features/import-your-google-calendar">Google import</a> may be easier.)',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'On a computer, open Google Calendar and go to <strong>Settings</strong>',
          'Choose <strong>Import &amp; export</strong>, then <strong>Export</strong>',
          'Save the zip and unzip it',
          'Import the <code>.ics</code> file for the calendar you want. Repeat for each calendar',
        ],
      },
      { type: 'heading', content: 'Outlook', level: 3, id: 'outlook' },
      {
        type: 'paragraph',
        content:
          'In classic Outlook for Windows, <strong>Export to a file</strong> under Import/Export does not give you a calendar file, so use <strong>Save Calendar</strong> instead.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'In classic Outlook for Windows, open your calendar',
          'Choose <strong>File → Save Calendar</strong>',
          'Pick the date range you want and save it as an <code>.ics</code> file',
        ],
      },
      {
        type: 'paragraph',
        content:
          'For Outlook.com, you get a published link instead. Go to <strong>Settings → Calendar → Shared calendars</strong>, publish your calendar, and copy the ICS link. Open that link in a browser, then save the file it gives you.',
      },
      { type: 'heading', content: 'TimeTree', level: 3, id: 'timetree' },
      {
        type: 'paragraph',
        content:
          'TimeTree has no export of its own. A community tool called <strong>TimeTree-Exporter</strong> can write your calendar to an <code>.ics</code> file. It is <strong>unofficial</strong>, it is not made by TimeTree or by beanies.family, and it asks for your TimeTree password. That happens on your own computer, and beanies never sees it.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Find TimeTree-Exporter on GitHub and follow its instructions on your computer',
          'Sign in to TimeTree when the tool asks',
          'Let it write the <code>.ics</code> file, then import that file here',
        ],
      },
      { type: 'heading', content: 'Cozi', level: 3, id: 'cozi' },
      {
        type: 'paragraph',
        content:
          'Cozi gives you a calendar feed link rather than a file. Open the link in a browser and save the result as a file.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'In Cozi, go to <strong>Settings → Shared Cozi Calendars</strong>',
          'Copy the calendar link for the calendar you want',
          'Paste it into a browser. It downloads, or shows the calendar text',
          'If it shows text, save the page as a file ending in <code>.ics</code>',
        ],
      },
      { type: 'heading', content: 'Good to know', level: 2, id: 'good-to-know' },
      {
        type: 'list',
        content: '',
        items: [
          'beanies looks inside the file, so it does not matter what the file is called.',
          'A file from another app is only as good as that app’s export. If an app writes a fresh identity for every event each time you export, importing a second export of it can bring in doubles.',
          'Very large files are refused with a plain message. Choose a shorter look-back, or export one calendar at a time.',
        ],
      },
      { type: 'heading', content: 'What’s next?', level: 2, id: 'whats-next' },
      {
        type: 'list',
        content: '',
        items: [
          '<a href="/help/features/import-your-google-calendar">Import your Google Calendar</a>: the one-time import straight from Google',
          '<a href="/help/security/google-calendar-sync">How beanies Syncs Your Activities to Google Calendar</a>: how your activities reach your calendar',
        ],
      },
    ],
  },
  // Who Owns What (#109): the full how-to. Mirrors `WhoOwnsWhatPage` and its drawers;
  // the labels in <strong> are the `en` values in `uiStrings.ts` (`whoOwnsWhat.*`).
  {
    slug: 'who-owns-what',
    category: 'features',
    title: 'Who Owns What: Share the Jobs That Keep Your Home Running',
    excerpt:
      'A deck of household jobs your family keeps or skips, then hands out, so who owns what is never a debate. Split cards by child, re-deal when life changes, check in together and print the deck for the fridge.',
    icon: '\u{1F64B}',
    readTime: 9,
    updatedDate: '2026-12-10',
    sections: [
      { type: 'heading', content: 'What is Who Owns What?', level: 2, id: 'what' },
      {
        type: 'paragraph',
        content:
          "Running a home is hundreds of small jobs, and most of them live in one person's head. <strong>Who Owns What</strong> puts them on the table as a deck of cards, one for each job: cooking dinner, school forms, trash night, the big holidays, time to yourself. Your family keeps the cards that apply, skips the ones that don't, and gives every kept card a holder. From then on, everyone can see who owns what, and nobody has to carry the whole list alone.",
      },
      {
        type: 'paragraph',
        content:
          'You’ll find it under <strong>Who Owns What</strong> in the Treehouse section of the sidebar, right after the Meal Planner (on a phone, it’s in the Planning tab). The page has three views: <strong>Overview</strong> (where you land), <strong>Deal</strong> and <strong>Deck</strong>.',
      },
      {
        type: 'callout',
        title: 'Who Owns What is in beta',
        icon: '\u{1F9EA}',
        content:
          'Who Owns What is new and still in beta, so you may see it change and improve over the coming weeks. Tell us what works and what doesn’t: your feedback shapes it.',
      },
      {
        type: 'callout',
        title: 'Only grown-ups deal',
        icon: '\u{1F9D1}',
        content:
          'Grown-ups deal, re-deal, skip, split and edit cards. Kids can hold cards, but they can’t change the deck. They only see the page if a grown-up turns it on for them (see <a href="#kids">What children can see</a>).',
      },
      {
        type: 'heading',
        content: 'Deal the deck for the first time',
        level: 2,
        id: 'first-deal',
      },
      {
        type: 'paragraph',
        content:
          'The first time you open the page, the Overview shows <strong>Let’s deal the deck</strong>. The deal takes one pass through the cards, category by category.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Tap <strong>Start Dealing</strong>. (Want a look first? Tap <strong>Browse the Deck First</strong>.)',
          'The top card asks <strong>Keep this card, or skip it?</strong> Tap <strong>Keep</strong> if the job exists in your home, or <strong>Skip</strong> if it doesn’t.',
          'When you keep a card, beanies asks <strong>Who owns it?</strong> Tap a family member’s face. The card flies to them, so you can see who got what.',
          'Not sure yet? Tap <strong>Decide Later</strong>. The card stays in your deck, waiting for a holder.',
          'For cards that come in groups (like everything about the car or the yard), beanies offers a shortcut such as <strong>No car?</strong> with <strong>Skip</strong> for the whole group.',
          'Made a mistake? Every keep, deal and skip shows a toast with <strong>Undo</strong> for a few seconds.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Under the pile, <strong>Kept</strong> lists the cards you kept and who has each one, and <strong>Skipped</strong> lists the ones you skipped, newest first. Use the arrows on either side of the card, or swipe on a phone, to step back and forward through the cards, including ones you already decided. Tap a card in either list to bring it back onto the pile: from there you can <strong>Give It to Someone Else</strong>, <strong>Skip Instead</strong>, <strong>Split It</strong>, or <strong>Bring Back</strong> a skipped card. <strong>Back to</strong> takes you to the next card still to decide.',
      },
      {
        type: 'paragraph',
        content:
          'When every kept card has a holder, beanies celebrates: <em>Every card has a holder!</em> You don’t have to finish in one sitting. Come back any time and the deal picks up where you left off.',
      },
      {
        type: 'heading',
        content: 'Split a card by child or by place',
        level: 2,
        id: 'split',
      },
      {
        type: 'paragraph',
        content:
          'Some jobs are really several. Bedtime for two kids, or cleaning two floors of a house, can each have their own holder.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open the <strong>Deck</strong> view and tap the card to open <strong>Card Details</strong>.',
          'Tap <strong>Edit</strong>.',
          'Under <strong>Split It?</strong>, choose <strong>By Child</strong> for one part per child, or <strong>Custom</strong> to name the parts yourself (for example, "upstairs" and "downstairs").',
          'Under <strong>Who Holds Each Part?</strong>, pick a holder for each part. With <strong>Custom</strong>, use <strong>Add a Part</strong> to add more.',
          'Save the card.',
        ],
      },
      {
        type: 'infoBox',
        title: 'When the family changes',
        icon: '\u{1F476}',
        content:
          'On a card split by child, a new child gets their own part with nobody yet, and a child who leaves the family drops off the card. If anyone who held a card is removed from the family, that card simply goes back to waiting for a holder.',
      },
      {
        type: 'heading',
        content: 'Re-deal a card when life changes',
        level: 2,
        id: 're-deal',
      },
      {
        type: 'paragraph',
        content:
          'Jobs move around: a new work schedule, a new baby, a kid old enough to take on laundry. Re-dealing is quick, and beanies keeps each card’s full history (see <a href="#card-details">Look at a card up close</a>), so you can always see who holds it, since when, and who held it before.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>From the card:</strong> open it in the <strong>Deck</strong> view, tap <strong>Edit</strong>, choose someone else under <strong>Who Holds This Card?</strong> and save.',
          '<strong>In the Deal view:</strong> the cards come one at a time, just like the first deal. Tap a card in the <strong>Kept</strong> list below the pile and choose <strong>Give It to Someone Else</strong>.',
          '<strong>On a computer or tablet:</strong> prefer to see everything at once? Use the <strong>Card by Card</strong> | <strong>Board View</strong> switch at the top right of the Deal view (it shows a little drawing of each layout). The board fills the screen: the cards still to deal are in the rail on the left, and everyone who holds a card has a lane showing their cards. Drag a card onto someone’s lane to deal it, or tap a card in the rail and pick a name (this works on touch screens and with a keyboard). Family members who don’t hold any cards yet sit together in a row at the bottom, <strong>Not Holding Any Cards Yet</strong>: drop a card on their face to deal it and they get a lane of their own. <strong>Skipped</strong> sits folded at the very bottom; drop a card on it to skip it, or tap <strong>Show</strong> to see the skipped cards. beanies remembers which layout you like.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'When a card changes hands, both the person who held it and the person who now holds it get a short note in their daily briefing for a week. While any kept card is still waiting for a holder (or a split card has a part nobody holds yet), grown-ups see an orange number next to <strong>Who Owns What</strong> in the menu: it counts the cards under <strong>Waiting for a Holder</strong> on the Overview.',
      },
      {
        type: 'heading',
        content: 'Look at a card up close',
        level: 2,
        id: 'card-details',
      },
      {
        type: 'paragraph',
        content:
          'Tap any card, in the Deck view, a lane on the board, By Person, or the Overview, to open <strong>Card Details</strong>. It opens on the card itself, just as it looks when it’s dealt: its picture, the job, what done looks like, its category and who holds it.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Flip through the cards:</strong> use the arrows either side of the card, the ← and → keys on a keyboard, or swipe left and right on a phone or tablet. You move through the list you opened it from (for example, that category’s shelf in the Deck, or one person’s lane), and the line above the card shows where you are, such as <em>Home &amp; Household · 3 of 15</em>.',
          '<strong>Split cards:</strong> a card split by child or into custom parts lists each part and who holds it below the card, including any part nobody holds yet.',
          '<strong>History:</strong> below the card, <strong>History</strong> lists everything that happened to it, newest first: when it was first sorted, every deal and hand-over, and every time it was talked about at a <a href="/help/features/family-check-in">family check-in</a>.',
          '<strong>beanies Uses This Card For</strong> shows where the card fills things in for you (see below).',
          'Grown-ups can tap <strong>Edit</strong> to change the holder, split the card or change what done looks like.',
        ],
      },
      {
        type: 'heading',
        content: 'Skip, bring back, add and delete cards',
        level: 2,
        id: 'skip-add',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Skip</strong> keeps a card out of your deck and out of every number. Find skipped cards with the <strong>Skipped</strong> pill in the Deck view (or <strong>See Skipped Cards</strong> in the ⋯ menu) and tap <strong>Bring Back</strong> whenever a job starts to apply, say when you get a dog or move to a house with a yard.',
          '<strong>Add your own:</strong> tap <strong>Add a Card</strong>, fill in <strong>What’s the Job?</strong>, an emoji, a category and optionally a holder, then tap <strong>Add to Our Deck</strong>.',
          '<strong>What done looks like:</strong> every card has a short line describing the minimum that counts as done. Edit it on any card under <strong>What Done Looks Like (at a Minimum)</strong>, or leave it blank to use the default.',
          '<strong>Delete:</strong> only cards your family made can be deleted, from the delete button in <strong>Card Details</strong>. Built-in cards can’t be deleted, but you can always skip them.',
        ],
      },
      {
        type: 'heading',
        content: 'Read the Overview',
        level: 2,
        id: 'overview',
      },
      {
        type: 'paragraph',
        content:
          'The <strong>Overview</strong> shows how much of your deck has a holder, how many cards are still waiting and how many you skipped. Below that you’ll see coverage <strong>By Category</strong> with the faces of the people holding cards there, a list of cards <strong>Waiting for a Holder</strong> (each with a <strong>Deal</strong> button), <strong>Recent Moves</strong> from the last month, and your family check-in.',
      },
      {
        type: 'paragraph',
        content:
          'The <strong>Good to Know</strong> panel adds a few gentle signals about how balanced your deck is: whether every grown-up holds a <em>Just for Me</em> card (time that’s only yours counts as a job too), how many cards are split between people, and whether the kids hold cards of their own.',
      },
      {
        type: 'callout',
        title: 'Coverage, never comparison',
        icon: '\u{1F91D}',
        content:
          'The Overview never shows how many cards each person holds. The goal is that every job has an owner, not that everyone holds the same number. A big job and a small job are both one card, so counting them would tell you very little.',
      },
      {
        type: 'heading',
        content: 'The family check-in',
        level: 2,
        id: 'check-in',
      },
      {
        type: 'paragraph',
        content:
          'Every few weeks (every 4 weeks unless you change it), beanies suggests ten minutes together to look at the deck. The check-in brings up cards you saved from last time, a few that haven’t changed hands in a long while, cards that moved since last time, and anything still to deal. For each card you answer <strong>No Issues</strong>, <strong>We’ve Talked</strong> (recorded in the card’s history) or <strong>Save for Next Time</strong> (it comes back at the next check-in), or re-deal it on the spot. There are no scores, only a nudge to talk.',
      },
      {
        type: 'paragraph',
        content:
          'While check-ins are on, start one any time from the <strong>Family Check-in</strong> panel on the Overview with <strong>Start a Check-in</strong>. For the full walkthrough, including exactly which cards come up and where to see your answers afterwards, read <a href="/help/features/family-check-in">The Family Check-in: How It Works</a>.',
      },
      {
        type: 'heading',
        content: 'Print the deck for the fridge',
        level: 2,
        id: 'fridge-sheet',
      },
      {
        type: 'paragraph',
        content:
          'The fridge sheet puts your dealt deck on paper: every kept card by category, with each holder’s initial beside it. Cards still waiting for a holder get a dashed line so you can write a name in, and skipped cards are left off. <strong>Share the Deck</strong> and <strong>Export as PDF</strong> sit at the top of every Who Owns What view on a computer or tablet. In a browser on a computer or tablet, <strong>Export as PDF</strong> saves a PDF you can print; in the tablet app it opens your share sheet. On a phone, use the round share icon. A big deck spills onto more pages, and a long category continues on the next one under “(continued)”. <strong>Share the Deck</strong> sends a picture of it, for example to a family chat.',
      },
      {
        type: 'heading',
        content: 'How beanies uses your cards',
        level: 2,
        id: 'defaults',
      },
      {
        type: 'paragraph',
        content:
          'Once a card has a single holder, beanies uses it to fill things in for you when you create something new. You can always change the result, and changing it never changes the card.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Meals:</strong> a new dinner in the Meal Planner starts with the holder of <em>Cooking Dinner</em> as the cook, and a new breakfast starts with the holder of <em>Breakfast</em>. The meal shows a small note such as <em>"Sofia holds Cooking Dinner in Who Owns What."</em> Eating out, leftovers and skipped meals never get a cook.',
          '<strong>Lists:</strong> a new list from the grocery template is owned by the holder of <em>Grocery Shopping</em>, and a vacation packing list by the holder of <em>Trip Packing</em>. The template shows who it will go to before you pick it.',
          '<strong>Helpful hints:</strong> gift reminders, occasion heads-ups and big-occasion reminders go to the holder of <em>Gifts for Others</em> (for an occasion, only when that person is one of the people remembering it), anniversary plans to the holder of <em>Date Nights</em>, and trip reminders to the holders of <em>Trip Packing</em> and <em>Passports and Documents</em>. The hint says <em>Assigned from Who Owns What</em>. A birthday-present hint still never goes to the person whose birthday it is.',
        ],
      },
      {
        type: 'infoBox',
        title: 'Only for new things',
        icon: '\u{1F4A1}',
        content:
          'Defaults apply only when something is created. Re-dealing a card never moves meals, lists or hints you already have, and a split card isn’t used as a default. Open any card and look under <strong>beanies Uses This Card For</strong> to see where it is used.',
      },
      {
        type: 'heading',
        content: 'Start over with the default cards',
        level: 2,
        id: 'restore',
      },
      {
        type: 'paragraph',
        content:
          'Open the ⋯ menu and choose <strong>Restore Default Cards</strong> to bring every built-in card back (including skipped ones) and deal the deck again from the start. Choose <strong>Keep our own cards</strong> to keep the cards your family made (they come back waiting for a holder) or <strong>Clear our own cards too</strong>, then tap <strong>Restore and start over</strong>. Your check-in history is kept, but cards saved for the next check-in don’t carry into the new deal.',
      },
      {
        type: 'callout',
        title: 'This can’t be undone',
        icon: '⚠️',
        content:
          'Restoring clears every holder, split and card history in your deck. If you only want to change a few cards, re-deal or skip them instead.',
      },
      {
        type: 'heading',
        content: 'Reminders on cards',
        level: 2,
        id: 'reminders',
      },
      {
        type: 'paragraph',
        content:
          'A grown-up can attach a repeating reminder to a card, such as a Tuesday night nudge on Trash Night. It follows whoever holds the card and shows up in their to-dos and daily briefing. Open the card, tap <strong>Edit</strong> and turn on <strong>Remind the Holder</strong>. The full steps are in <a href="/help/features/repeating-to-dos-and-card-reminders">Repeating to-dos and card reminders</a>.',
      },
      {
        type: 'heading',
        content: 'What children can see',
        level: 2,
        id: 'kids',
      },
      {
        type: 'paragraph',
        content:
          'Some cards mention things like the tooth fairy and holiday gifts, so children do not see Who Owns What unless a grown-up turns it on for them. It is off for every child by default, including in families that already had the page.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open the child’s page in <strong>Meet the Beans</strong> (or tap <strong>Edit</strong> on their card on the Family page).',
          'In <strong>What Maya Can See and Do</strong> (with the bean’s own name), turn on <strong>See Who Owns What</strong>. It saves as soon as you tap it, and you can turn it off again any time.',
        ],
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Read-only:</strong> a child who can see the page cannot deal, skip, split or edit cards, and never sees the cards your family skipped.',
          '<strong>Card names stay hidden elsewhere:</strong> for a child without the switch, the names of cards are also left out of to-dos made by a card that are not theirs, daily briefing notes and search. A reminder on a card a child holds still reaches that child as a normal to-do.',
          '<strong>The beanie wall:</strong> because anyone can glance at it, the wall no longer shows a grown-up’s card reminders, only the ones assigned to children.',
        ],
      },
      {
        type: 'infoBox',
        title: 'Hidden, not locked away',
        icon: '\u{1F4A1}',
        content:
          'This hides cards in the app. A device still running an older version of the app keeps showing the page until it updates.',
      },
      {
        type: 'heading',
        content: 'What’s next?',
        level: 2,
        id: 'whats-next',
      },
      {
        type: 'paragraph',
        content:
          'Learn exactly how <a href="/help/features/family-check-in">the family check-in</a> works, see how card changes show up each morning in <a href="/help/how-it-works/your-daily-briefing">Your Daily Briefing</a>, and learn more about <a href="/help/features/helpful-hints">helpful hints</a>.',
      },
    ],
  },
  {
    slug: 'repeating-to-dos-and-card-reminders',
    category: 'features',
    title: 'Repeating to-dos and card reminders',
    excerpt:
      'Make a to-do repeat on its own, see every repeating reminder in the family, and attach a reminder to a Who Owns What card so it follows whoever holds the card.',
    icon: '\u{1F501}',
    readTime: 6,
    updatedDate: '2026-10-09',
    sections: [
      {
        type: 'heading',
        content: 'Why repeating to-dos?',
        level: 2,
        id: 'why',
      },
      {
        type: 'paragraph',
        content:
          'Some jobs come back every week: trash night, a Sunday-night schedule check, a monthly bill. Instead of adding the same to-do again and again, you can make one to-do repeat. It stays a single to-do that moves to its next date each time it is dealt with, so your list never fills up with copies.',
      },
      {
        type: 'heading',
        content: 'Make a to-do repeat',
        level: 2,
        id: 'repeat',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'On the <strong>To-Dos</strong> page, tap <strong>+ Add To-do</strong> and fill in the title, who it is for and a due date. If you turn on the repeat without a due date, today is used.',
          'Turn on <strong>Repeat This To-do</strong>. The row changes to <strong>Create a Repeating Family Reminder</strong> and a picker opens.',
          'Choose how often it repeats (for example weekly on Wednesday) and, if you like, when it stops. A summary under the picker reads back what you chose, such as <em>Repeats weekly on Wed at 8:00 PM</em>.',
          'Optionally set a due time, then save.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'You can also turn on a repeat for an existing to-do. Open it and look for the <strong>Repeats</strong> field in the drawer. Repeating to-dos show a small repeat badge on their row.',
      },
      {
        type: 'heading',
        content: 'What happens when you complete, skip or miss it',
        level: 2,
        id: 'what-happens',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Complete it:</strong> the to-do does not move to the Completed list. It is recorded as done for that date and jumps to its next date. If the repeat has an end and that was the last one, the to-do completes normally.',
          '<strong>Skip it:</strong> open the to-do and tap <strong>Skip This Time</strong>. The date is recorded as skipped and the to-do moves on to its next date.',
          '<strong>Miss it:</strong> if a date passes without being done or skipped, the to-do rolls forward to the next date on its own once that day is over. The missed date appears in the <strong>Recent</strong> strip.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'The <strong>Recent</strong> strip in the drawer lists the last few dates with who did them, or <em>Skipped</em> and <em>missed</em> for the ones that were not done.',
      },
      {
        type: 'callout',
        title: 'The due date follows the schedule',
        icon: '\u{1F4C5}',
        content:
          'On a repeating to-do the due date is not edited by hand, because it always matches the schedule. To move it, tap <strong>Skip This Time</strong> or change the repeat. The due time can still be changed, and it applies to every date. To stop repeating, open the to-do and tap <strong>Turn off repeat</strong>; it stays as an ordinary to-do on its current date.',
      },
      {
        type: 'heading',
        content: 'See every repeating reminder in the family',
        level: 2,
        id: 'reminders-list',
      },
      {
        type: 'paragraph',
        content:
          'On a phone, open the <strong>Reminders</strong> section below your open to-dos. On desktop, the <strong>Family Reminders</strong> panel sits on the right of the To-Dos page. Both list everything that repeats, grouped by the person it reminds, with how often it repeats and when it is <strong>Next</strong> due. Tap a row to open the to-do. The member filter at the top of the page applies here as well.',
      },
      {
        type: 'heading',
        content: 'Set a reminder on a Who Owns What card',
        level: 2,
        id: 'card-reminders',
      },
      {
        type: 'paragraph',
        content:
          'A <a href="/help/features/who-owns-what">Who Owns What</a> card can carry its own reminder, so the nudge stays with the job rather than with one person. Only grown-ups can set it.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open the card and tap <strong>Edit</strong>. (A brand-new custom card gets its reminder the first time you edit it after saving.)',
          'Turn on <strong>Remind the Holder</strong>.',
          'Under <strong>What to Say</strong>, type the words for the reminder. Leave it blank to use the card’s name.',
          'Under <strong>How Often</strong>, choose how the reminder repeats.',
          'Under <strong>At</strong>, pick the time of day.',
          'Save the card.',
        ],
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>It follows the holder.</strong> The reminder lands on whoever holds the card today. When the card is re-dealt, it moves to the new holder. If nobody holds it yet, it starts as soon as someone does.',
          '<strong>Split cards:</strong> each part can have its own reminder, going to that part’s holder.',
          '<strong>Kids:</strong> a reminder for a child holder belongs to the child. Grown-ups see it in their briefing once its time has passed and it is still unticked, or every time if you turn on <strong>Keep Parents Posted</strong> on the card reminder (or on the to-do itself, for a repeating to-do you made on the To-Dos page).',
          '<strong>Turning it off:</strong> edit the card and turn off <strong>Remind the Holder</strong>. Skipping the card also stops it.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'The reminder becomes a repeating to-do in the holder’s list. Because the card owns it, that to-do cannot be renamed, re-dated or deleted from To-Dos or the wall; it says <em>Set on the card</em> and points you back to the card. Its description stays editable. A small card chip on the row and the <strong>Linked Card</strong> row in the drawer both open the card. In the Nook’s daily briefing, the holder sees it on the day as <em>Reminder for Leo: Trash Night at 8:00 PM!</em>',
      },
      {
        type: 'heading',
        content: 'What’s next?',
        level: 2,
        id: 'whats-next',
      },
      {
        type: 'paragraph',
        content:
          'See the basics in <a href="/help/features/family-todo-lists">Family To-Do Lists</a>, learn how the deck works in <a href="/help/features/who-owns-what">Who Owns What</a>, and see how reminders appear each morning in <a href="/help/how-it-works/your-daily-briefing">Your Daily Briefing</a>.',
      },
    ],
  },
  {
    slug: 'family-check-in',
    category: 'features',
    title: 'The Family Check-in: How It Works',
    excerpt:
      'Every few weeks, ten minutes together to look at your Who Owns What deck. Which cards come up, what No Issues, We’ve Talked and Save for Next Time each do, and where to see the results afterwards.',
    icon: '\u{1F5D3}️',
    readTime: 5,
    updatedDate: '2026-09-28',
    sections: [
      { type: 'heading', content: 'Why a check-in?', level: 2, id: 'why' },
      {
        type: 'paragraph',
        content:
          'A <a href="/help/features/who-owns-what">Who Owns What</a> deck is only useful while it matches real life. Jobs drift: someone picks up a new shift, a child gets old enough to take out the trash, a card nobody wanted quietly never gets done. The <strong>Family Check-in</strong> is a short, regular moment for the grown-ups to look at the deck together and catch that drift early. It takes about ten minutes. There are no scores and nothing is graded; it’s just a chance to talk.',
      },
      {
        type: 'paragraph',
        content:
          'By the end of this article you’ll know when a check-in is due, which cards it brings up and why, exactly what each answer does, and where to find what you decided afterwards.',
      },
      {
        type: 'callout',
        title: 'Who can run a check-in',
        icon: '\u{1F9D1}',
        content:
          'Grown-ups start and finish check-ins. Kids can see the <strong>Family Check-in</strong> panel on the Overview, but can’t run one.',
      },
      { type: 'heading', content: 'When a check-in is due', level: 2, id: 'when' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Every 4 weeks by default.</strong> The clock starts when your family first puts a card into the deck, and restarts each time you finish a check-in.',
          '<strong>Change the rhythm</strong> from the ⋯ menu on the Who Owns What page: <strong>Check-in Rhythm</strong> lets you pick <strong>Every 2 Weeks</strong>, <strong>Every 4 Weeks</strong>, <strong>Every 8 Weeks</strong> or <strong>Off</strong>. With <strong>Off</strong> there are no check-ins or reminders.',
          '<strong>When it’s due,</strong> the <strong>Family Check-in</strong> panel on the Overview says so, and grown-ups see a reminder in their <a href="/help/how-it-works/your-daily-briefing">daily briefing</a> every day until your family finishes one.',
          '<strong>Not a good week?</strong> Tap <strong>Remind Me Later</strong> to hide the reminder for a week.',
          '<strong>You don’t have to wait.</strong> While a rhythm is set, <strong>Start a Check-in</strong> is always on the Overview, so you can check in whenever it suits you.',
        ],
      },
      { type: 'heading', content: 'Run a check-in', level: 2, id: 'run' },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Who Owns What</strong> and stay on the <strong>Overview</strong>. In the <strong>Family Check-in</strong> panel, tap <strong>Start a Check-in</strong>.',
          'Work down the agenda together (the sections are explained below). For each card, tap the answer that fits. You can change an answer until you finish, except on a card you re-deal: that one stays <strong>Re-deal</strong> (use <strong>Undo</strong> on the toast if you change your mind).',
          'Under <strong>Still to Deal</strong>, tap <strong>Deal Now</strong> on any card nobody holds yet and pick who takes it. Like everywhere else, a deal shows a toast with <strong>Undo</strong> for a few seconds.',
          'Tap <strong>Finish Check-in</strong>. You’ll see <strong>Deck checked</strong> with a summary of your answers, the cards you saved for next time, and when the next check-in is due.',
          'If cards are still waiting to be dealt, the button reads <strong>Deal the Remaining</strong> (or <strong>Deal the Last Card</strong>) and takes you straight to them. Otherwise tap <strong>Done</strong>.',
        ],
      },
      {
        type: 'callout',
        title: 'Close without finishing and your answers aren’t saved',
        icon: '⚠️',
        content:
          'The answers are saved together when you tap <strong>Finish Check-in</strong>. If you close the check-in before that, the answers are dropped (any cards you dealt stay dealt). Starting again brings up the same cards.',
      },
      { type: 'heading', content: 'Which cards come up, and why', level: 2, id: 'agenda' },
      {
        type: 'paragraph',
        content:
          'beanies builds the agenda when you open the check-in. It’s kept short on purpose, so you talk about the cards most likely to need it. Each section only appears when it has something in it.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Saved From Last Time:</strong> cards your last check-in answered <strong>Save for Next Time</strong>. They come first, because you already decided they needed another look.',
          '<strong>Haven’t Moved in a While:</strong> up to three cards the same person has held for three months or more, longest first. A long-held job is worth a quick “still OK with this?”.',
          '<strong>Moved Since Last Time:</strong> cards that changed hands since your last check-in, with who they moved from and to. New owners often need a little time to settle, so it helps to ask how it’s going.',
          '<strong>Still to Deal:</strong> cards your family kept but nobody holds yet, each with <strong>Deal Now</strong>. Below them, a line counts the cards nobody has sorted at all (kept or skipped). Those can be dealt from <strong>Deal the Remaining</strong> when you finish.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'If nothing needs a look, the check-in says so: every card has a holder and nothing has moved. You can still tap <strong>Finish Check-in</strong> to record that you checked.',
      },
      { type: 'heading', content: 'What each answer does', level: 2, id: 'answers' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>👍 No Issues:</strong> this card is fine, nothing to follow up. The card is closed out for this check-in. Nothing changes on the card.',
          '<strong>💬 We’ve Talked:</strong> you discussed this card together. The card is closed out, and the conversation is recorded in the card’s <strong>History</strong> as <em>Talked about at a family check-in</em>, with the date.',
          '<strong>📌 Save for Next Time:</strong> not settled yet. Nothing changes now, and the card comes back at the top of your next check-in under <strong>Saved From Last Time</strong>.',
          '<strong>🔁 Re-deal</strong> (on cards that haven’t moved in a while, when someone else could take it): pick who takes the card next. The card changes hands right away, the same as re-dealing it anywhere else. Once a card is re-dealt in a check-in, its answer stays Re-deal; use the toast’s <strong>Undo</strong> if you change your mind.',
        ],
      },
      {
        type: 'infoBox',
        title: 'Saved cards stay saved until you answer them',
        icon: '\u{1F4CC}',
        content:
          'A card under <strong>Saved From Last Time</strong> starts on <strong>Save for Next Time</strong>, and it keeps coming back check-in after check-in until you answer <strong>No Issues</strong> or <strong>We’ve Talked</strong>. It never drops off by accident.',
      },
      {
        type: 'paragraph',
        content:
          'Any other card you leave unanswered is simply closed out, the same as <strong>No Issues</strong>. It isn’t counted in the summary, and it won’t come back unless it moves again, stays with the same person for a long time, or has nobody holding it.',
      },
      { type: 'heading', content: 'Where to see what you decided', level: 2, id: 'results' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Right after finishing:</strong> the <strong>Deck checked</strong> screen shows how many cards had no issues, were talked about, were saved, were re-dealt and were dealt, and names the cards you saved for next time.',
          '<strong>On a card:</strong> open the card (tap it in the Deck view, or anywhere a card appears) and look under <strong>History</strong>. Every <strong>We’ve Talked</strong> shows there with its date, alongside every deal and hand-over.',
          '<strong>On the Overview:</strong> the <strong>Family Check-in</strong> panel shows when the last check-in was and when the next is due, and previews what’s coming up, including the cards saved from last time. <strong>Recent Moves</strong> lists the check-in too.',
          '<strong>At the next check-in:</strong> saved cards are waiting at the top.',
        ],
      },
      {
        type: 'callout',
        title: 'Talk, don’t track',
        icon: '\u{1F91D}',
        content:
          'Check-ins never score anyone, never compare who holds how many cards, and never create to-dos. Your answers don’t notify anyone; they record only what you need to pick the conversation up next time. (A card you re-deal or deal during a check-in moves like any other deal, so its old and new holders see the usual note in their daily briefing.)',
      },
      { type: 'heading', content: 'Good to know', level: 2, id: 'good-to-know' },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Every device, one check-in.</strong> A finished check-in is part of your family’s data, so the next check-in shows the same saved cards on any phone, tablet or computer in your family.',
          '<strong>Older app versions.</strong> A check-in finished on an older version of beanies records the summary but not which cards were talked about or saved. If saved cards don’t come back, make sure everyone who runs check-ins has updated the app.',
          '<strong>Starting over.</strong> <strong>Restore Default Cards</strong> keeps your check-in history, but saved cards don’t carry into the new deal, and a card’s history starts again from when it’s sorted.',
        ],
      },
      { type: 'heading', content: 'What’s next?', level: 2, id: 'whats-next' },
      {
        type: 'paragraph',
        content:
          'Read the full <a href="/help/features/who-owns-what">Who Owns What</a> guide for dealing, splitting and re-dealing cards, and see how the check-in reminder shows up in <a href="/help/how-it-works/your-daily-briefing">Your Daily Briefing</a>.',
      },
    ],
  },
  {
    slug: 'plans-trial-and-read-only',
    category: 'features',
    title: 'Plans, your trial, and what read-only means',
    excerpt:
      'What the 90-day trial includes, what changes when it ends, how to choose a plan from the website, and what happens to your family’s data if you stop paying (nothing).',
    icon: '\u{1F331}',
    readTime: 5,
    updatedDate: '2026-12-11',
    sections: [
      {
        type: 'paragraph',
        content:
          'beanies.family is built and paid for by one family, for families. There are no ads and nothing is sold on, so at some point a plan is what keeps the lights on. This article explains what the trial includes, exactly what changes when it ends, and how to choose a plan when you are ready. The short version: <strong>everything you add is always yours, export always works, and nothing is ever deleted</strong>.',
      },
      {
        type: 'heading',
        content: 'The 90-day trial',
        level: 2,
        id: 'trial',
      },
      {
        type: 'paragraph',
        content:
          'Every family gets <strong>90 days with everything included</strong>: every feature, every member, every device, and one magic bean a day for reading paperwork. Nothing is charged during the trial, and no card is asked for. In <strong>Settings → Your beanies Plan</strong> you can see which day of the trial you are on and the exact date and time it ends, in your own time zone.',
      },
      {
        type: 'paragraph',
        content:
          'If you choose a plan during the trial, billing begins that day. If you do nothing, <strong>nothing is charged</strong>: when the trial ends, beanies.family becomes read-only until a plan is chosen.',
      },
      {
        type: 'heading',
        content: 'What read-only means',
        level: 2,
        id: 'read-only',
      },
      {
        type: 'paragraph',
        content:
          'When the trial ends without a plan, beanies.family goes <strong>read-only</strong>. Everything stays exactly where it was: your accounts, activities, recipes, lists, photos and cards are all still there to look at, and every member can still sign in and sync. What changes is that nothing new can be added or edited until a plan is chosen. A small band at the top of the app says so, and any change you try is gently declined rather than lost.',
      },
      {
        type: 'list',
        content: 'Always works, plan or no plan:',
        items: [
          'Signing in, on every device',
          'Removing a family member (taking away someone’s access is always allowed)',
          'Choosing a plan (a grown-up in the family can do this from the website)',
          'Reading everything your family has added',
          '<strong>Export My Data</strong> (your whole family file, encrypted, from the band or from Settings)',
          'Changing the look of the app: theme, language, text size',
          'Receiving changes from a family member who is still adding',
        ],
      },
      {
        type: 'callout',
        title: 'Nothing is ever deleted',
        icon: '\u{1F512}',
        content:
          'Read-only is a pause, not a countdown. A family that stays read-only for a year loses nothing. Choosing a plan later picks up exactly where you left off.',
      },
      {
        type: 'heading',
        content: 'The two plans',
        level: 2,
        id: 'plans',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>beanies basic</strong>: the whole app for the whole family, sold by the year. Includes one magic bean a month, so the paperwork reader is there when you need it.',
          '<strong>the magic beans plan</strong>: everything in basic, plus <span data-bean-limit="full" data-live="{count} magic beans a day">a daily allowance of magic beans</span>, so statements, invitations, recipes and itineraries can be read straight into the app. It also includes <a href="/help/features/live-flight-checks">live flight checks</a>: your flights are checked with the airline, and you are told when one changes. Monthly or yearly.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Magic beans are counted per family, not per person. <strong>One magic bean reads one document</strong>, however many pages it has: a bank statement can be up to 5 pages on the trial and up to 12 pages on a paid plan. If a statement is longer than your limit, beanies.family tells you before it reads anything, so no bean is spent. The trial and the magic beans plan reset every day, and beanies basic resets once a month; the app shows the exact reset time in your local time. If you use your <strong>own AI key</strong> (Settings → AI) there is no limit at all, on any plan, because the reading happens with your key rather than ours.',
      },
      {
        type: 'heading',
        content: 'Choosing a plan',
        level: 2,
        id: 'choose',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>app.beanies.family</strong> in a web browser and sign in as a grown-up. Only adults in the family can choose or manage a plan; children do not see the plan page, and in read-only they are asked to get a grown-up.',
          'Go to <strong>Settings → Your beanies Plan</strong> and tap <strong>See Plans</strong>.',
          'Pick your currency, then a plan. On the magic beans plan you can also pick <strong>Yearly</strong> or <strong>Monthly</strong>.',
          'Pay in the box on the same page. It is Stripe’s secure checkout; beanies.family never sees your card.',
          'That’s it. The page switches to your active plan, and every device in the family picks it up the next time it checks in.',
        ],
      },
      {
        type: 'callout',
        title: 'Plans are chosen on the website, not in the iPhone or Android app',
        icon: '\u{1F4BB}',
        content:
          'The iOS and Android apps show your plan but cannot start or change one. Open beanies.family in any browser, sign in as usual, and everything is there.',
      },
      {
        type: 'heading',
        content: 'Changing your card, switching plan, cancelling',
        level: 2,
        id: 'manage',
      },
      {
        type: 'paragraph',
        content:
          'On the plan page, <strong>Manage Plan</strong> opens Stripe’s secure portal where you can update your card, switch between the two plans, download <strong>Receipts</strong>, or cancel. Cancelling stops the next payment; your plan runs to the end of what you have paid for, and <strong>Your beanies Plan</strong> shows the date it ends with a <strong>Restart Plan</strong> button in case you change your mind. After that date beanies.family goes read-only. Nothing is deleted, and you can come back any time.',
      },
      {
        type: 'paragraph',
        content:
          'Switching plans takes effect straight away. Moving up (basic to the magic beans plan) charges the difference today, with the unused part of your old plan taken off; moving down credits the unused part against your next bill. The confirmation screen shows what is due today and what each renewal will cost from then on. If you have already cancelled and want a different plan, choose <strong>Renew</strong> in the portal first, then <strong>Update plan</strong>.',
      },
      {
        type: 'paragraph',
        content:
          'If a payment fails, Stripe emails you and retries for a while before the plan ends. During those retries everything stays included; the card says <strong>Payment Issue</strong> and offers <strong>Update Card</strong>.',
      },
      {
        type: 'heading',
        content: 'Troubleshooting',
        level: 2,
        id: 'plan-troubleshooting',
      },
      {
        type: 'paragraph',
        content:
          '<strong>I paid on another device and this one still says read-only.</strong> Tap <strong>Check Again</strong> in the read-only band. It asks beanies.family for your latest plan straight away. Opening the app again also checks within a minute. If it still says read-only after a few minutes, send us feedback from Settings and we will sort it out.',
      },
      {
        type: 'paragraph',
        content:
          '<strong>My plan is active but Manage Plan is missing.</strong> Your plan is fine; this device just needs to reconnect to it. Settings → Your beanies Plan shows a line saying so. It usually fixes itself after a short while online. If the line stays, send us feedback from Settings and we will reconnect it for you. You will not be charged again.',
      },
      {
        type: 'infoBox',
        content:
          'Self-hosting beanies.family stays free, and always will. Plans are for the hosted service at beanies.family.',
      },
      {
        type: 'paragraph',
        content:
          'Related: <a href="/help/features/sharing-feedback">Sharing feedback</a> if anything about your plan looks wrong, and <a href="/help/security/how-your-data-is-encrypted">How your data is encrypted</a> for what is stored where.',
      },
    ],
  },
  {
    slug: 'weather-on-the-wall-and-nook',
    category: 'features',
    title: 'Show the weather on the beanie wall and in the Nook',
    excerpt:
      'Set your family\u2019s home town once and see today\u2019s weather and the next three days on the beanie wall, its night screen and the Nook.',
    icon: '\u{1F324}\u{FE0F}',
    readTime: 3,
    updatedDate: '2026-10-16',
    sections: [
      {
        type: 'paragraph',
        content:
          'Is it a coat day or a sandals day? The weather sits right beside the plan for the day, so the family can see it at a glance without picking up a phone. You set a home town once, and the beanie wall, its night screen and the Nook all use it.',
      },
      {
        type: 'heading',
        content: 'Set your home town',
        level: 2,
        id: 'set-home-town',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Settings</strong> and go to <strong>Region &amp; Holidays</strong>.',
          'Make sure <strong>Show Weather</strong> is switched on.',
          'In <strong>Home Town</strong>, type a city or a ZIP code and pick your town from the list that appears.',
          'Under <strong>Temperature</strong>, choose \u00b0F or \u00b0C. The default is \u00b0F for the United States and \u00b0C everywhere else.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'The home town is shared by the whole family and is set by a pod manager. Everyone then sees the same weather on their own device.',
      },
      {
        type: 'heading',
        content: 'Where the weather shows up',
        level: 2,
        id: 'where-it-shows',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>The beanie wall:</strong> a weather card with the conditions now, today\u2019s high and low, and the next three days. Each wall has its own <strong>Size on This Wall</strong> setting: <strong>Large</strong> (now, plus the next 3 days, the default), <strong>Small</strong> (just right now) or <strong>Off</strong>.',
          '<strong>The wall\u2019s night screen:</strong> a quiet weather line under the clock. It shows the three days unless the wall is set to <strong>Off</strong>.',
          '<strong>The Nook:</strong> on a phone, the weather joins the date line at the top; on a desktop, it is a small weather card.',
        ],
      },
      {
        type: 'heading',
        content: 'When the weather is out of date',
        level: 2,
        id: 'out-of-date',
      },
      {
        type: 'paragraph',
        content:
          'beanies.family refreshes the weather while the app is open. If the device is offline or the weather service is busy, the last reading stays on screen with a note such as <strong>As of 3h ago</strong>, so you always know how fresh it is. A reading older than 12 hours stops showing the current temperature, because it would be misleading.',
      },
      {
        type: 'paragraph',
        content:
          'If there is no reading at all, you will see <strong>Weather is unavailable right now. We\u2019ll keep trying.</strong> You do not need to do anything: it tries again on its own, and the weather comes back as soon as it can reach the service.',
      },
      {
        type: 'callout',
        content:
          'A parent who is travelling still sees the weather for your home town, not for where they are. That is on purpose: it is the family\u2019s weather.',
        title: 'Home weather, wherever you are',
        icon: '\u{1F9F3}',
      },
      {
        type: 'heading',
        content: 'Your privacy',
        level: 2,
        id: 'privacy',
      },
      {
        type: 'paragraph',
        content:
          'Your location is only used with your consent, when a pod manager types a home town. beanies.family <strong>never reads your device\u2019s location</strong>, and no GPS is involved. The weather comes from Open-Meteo, and the only things sent are the town you type (to find it) and its rough location, about a kilometre. Nothing else about your family is shared. The readings are kept on your device only.' +
          (ADDRESS_SUGGESTIONS_HELP_LIVE
            ? ' The home town is also used, rounded to about a kilometre with its country, as a rough hint when beanies.family suggests addresses from Google Maps. A pod manager can turn address suggestions off in the same drawer.'
            : ''),
      },
      {
        type: 'heading',
        content: 'Turning weather off',
        level: 2,
        id: 'turning-off',
      },
      {
        type: 'paragraph',
        content:
          'Switch <strong>Show Weather</strong> off in <strong>Settings \u2192 Region &amp; Holidays</strong> and every weather lookup stops for the whole family. Your home town is kept, so switching it back on picks up where you left off. To hide the weather on just one wall, set that wall\u2019s <strong>Size on This Wall</strong> to <strong>Off</strong>.',
      },
      {
        type: 'paragraph',
        content:
          'Related: <a href="/help/getting-started/set-up-the-beanie-wall">Set up the beanie wall on a tablet</a> and <a href="/help/features/the-family-nook">The Family Nook</a>.',
      },
    ],
  },
  {
    slug: 'live-flight-checks',
    category: 'features',
    title: 'Live flight checks',
    excerpt:
      'beanies.family checks your family’s flights against the airline’s live schedule, so the plan you trust is the plan the airline is running.',
    icon: '✈\u{FE0F}',
    readTime: 5,
    updatedDate: '2026-11-27',
    sections: [
      {
        type: 'paragraph',
        content:
          'You booked the flight weeks ago and typed it into your trip once. Airlines move times and terminals, and sometimes cancel. <strong>Live flight checks</strong> let beanies.family keep an eye on that for you, so the plan you trust is the plan the airline is actually running.',
      },
      {
        type: 'heading',
        content: 'What gets checked',
        level: 2,
        id: 'what-is-checked',
      },
      {
        type: 'paragraph',
        content:
          "Any flight in a trip that has a flight number and a date. A flight is checked <strong>once when you enter or change it</strong>, so a schedule the airline has already moved, or a number that flies a different route, shows up right away. After that, checks begin <strong>three days before departure</strong>. Until then, the flight shows <strong>Checks from</strong> and the date it starts. Once checks are on, beanies looks when you open the app and every so often on the day, and a small chip on the flight tells you how fresh the answer is, such as <strong>Checked 12 min ago</strong>. A small tick in a <strong>Live</strong> pill means the airline's latest answer matches that value; each flight shows its <strong>departure terminal</strong> under the departure airport and its <strong>arrival terminal</strong> under the arrival airport, and each gets a Live pill too when the airline agrees with your plan. Both terminals are filled in from the airline and kept current. If a far-away flight's first check left something unresolved, such as a change that could not be saved or a flight the airline could not find, beanies asks again after a week.",
      },
      {
        type: 'heading',
        content: 'When the airline changes the time, terminal or date',
        level: 2,
        id: 'changes',
      },
      {
        type: 'paragraph',
        content:
          'The plan updates itself. You do not have to confirm anything, and everyone travelling is told, for example: <strong>SQ318 now leaves at 18:30 from Terminal 3. Your plan has been updated.</strong>',
      },
      {
        type: 'list',
        content: '',
        items: [
          'The old time stays on the card, struck through, until you fly, so you can see what moved.',
          'A note on the flight records what it was before.',
          'Your reminder moves with the new time.',
          'Changed your mind? Tap <strong>Put it back</strong> to restore the old values. Tap <strong>Got it</strong> to tuck the notice away on this device; the Changed chip and the struck-out old values stay on the card until the flight leaves, and tapping the chip brings the notice back.',
        ],
      },
      {
        type: 'heading',
        content: 'When a flight is cancelled',
        level: 2,
        id: 'cancellations',
      },
      {
        type: 'paragraph',
        content:
          'The flight goes back to <strong>pending</strong>, and everyone travelling is told. Your booking reference stays right there on the card, ready for when you call the airline.',
      },
      {
        type: 'heading',
        content: 'The Conflict chip',
        level: 2,
        id: 'conflict',
      },
      {
        type: 'paragraph',
        content:
          'If you change a flight by hand, your edit wins. beanies will not overwrite it. But if the airline’s schedule and your plan disagree, the flight shows <strong>Conflict</strong> with both values side by side. This also happens after you tap <strong>Put it back</strong>. Tap <strong>Update with airline data</strong> to take the airline’s value; your plan updates and a confirmation appears with <strong>Undo</strong>, which puts your own values back. Or tap <strong>Got it</strong> to keep yours and fold the message away; the Conflict chip stays and brings it back. If the airline changes the flight again, the new change is applied as usual.',
      },
      {
        type: 'heading',
        content: 'Live gate and estimated times',
        level: 2,
        id: 'live-info',
      },
      {
        type: 'paragraph',
        content:
          'On the day, you may also see the <strong>gate</strong>, the <strong>baggage belt</strong> and an <strong>estimated</strong> departure or arrival. These are shown for information only. They are never written into your plan, so a running-late estimate will not change the time you booked.',
      },
      {
        type: 'heading',
        content: 'Follow a flight live',
        level: 2,
        id: 'follow-live',
      },
      {
        type: 'paragraph',
        content:
          'From a day before departure until after it has landed, the flight number on the card becomes a link. Tap it to open the flight on <strong>FlightAware</strong> in a new tab, with its full status and real-time updates, so the traveller and everyone watching at home can follow along. It works on every plan, and the link carries only the flight number.',
      },
      {
        type: 'heading',
        content: 'Flights in the daily briefing',
        level: 2,
        id: 'daily-briefing',
      },
      {
        type: 'paragraph',
        content:
          'On the day, the people flying see their departure in the <strong>daily briefing</strong> on the Family Nook, for example <strong>Jill flies at 5pm today</strong>. Everyone else in the family sees when a traveller lands on the <strong>flight home</strong>, for example <strong>Jill lands at 12:40am</strong>, with the flight number, the arrival airport and its terminal, and, while the flight is being checked, the airline’s estimated time and the baggage belt. A flight that lands before 6am also shows the evening before, as <strong>Jill lands tonight at 12:40am</strong>. Tap either row to open the trip in Travel Plans with that flight open. Like every briefing row, each can be dismissed on its own.',
      },
      {
        type: 'paragraph',
        content:
          'The landing row, and a notification before the flight home lands (an hour ahead by default), are switched on or off together in <strong>Settings → Reminders → Family Flight Arrivals</strong>, where you can also choose how much notice the notification gives; it uses the planned time unless the app has been open to see a newer estimate.',
      },
      {
        type: 'paragraph',
        content:
          'The flight home is worked out from the trip. For each traveller it is their last flight, when that flight lands where their first one left from, or was added as the <strong>Return</strong> of a round trip. A trip with only one flight for a traveller also shows its landing, since it may be the flight home. Flights out on a round trip, connections on the way and cancelled flights get no landing row.',
      },
      {
        type: 'heading',
        content: 'What is not checked',
        level: 2,
        id: 'not-checked',
      },
      {
        type: 'paragraph',
        content:
          'Trains, cruises, buses, hotels and rental cars are not checked live, and their cards say <strong>Not checked live</strong>. You still get your reminder before each departure, and every timed departure appears in the daily briefing on its day.',
      },
      {
        type: 'heading',
        content: 'Your privacy',
        level: 2,
        id: 'privacy',
      },
      {
        type: 'paragraph',
        content:
          'To check a flight, beanies.family sends only the <strong>flight number and the date</strong>. Your trip, your names and your bookings stay in your family file.',
      },
      {
        type: 'paragraph',
        content:
          'On a phone, a change can also reach you while the app is closed. To make that possible, beanies.family’s server keeps the <strong>flight number and date</strong> together with a <strong>push address</strong> for the phone, until the flight has landed. The server cannot tell whose phone it is: it holds no family, no name, no trip and no booking, and nothing else leaves your device.',
      },
      {
        type: 'heading',
        content: 'The switches and who gets it',
        level: 2,
        id: 'switches',
      },
      {
        type: 'paragraph',
        content:
          'Live flight checks are a <strong>magic beans</strong> feature, included in your free trial. There are two switches in <strong>Settings → Reminders</strong>, under <strong>Live flight checks</strong>: <strong>Live Flight Checks</strong>, and <strong>Tell Me When a Flight Changes</strong>. Both are on by default and apply to this device. Flight reminders stay on for every plan, with or without magic beans.',
      },
      {
        type: 'paragraph',
        content:
          '<strong>Tell Me When a Flight Changes</strong> also covers alerts while the app is closed, on the iPhone and Android apps. When the airline moves a flight, the phone shows a notice even if beanies.family is not open, and the plan itself is updated the next time you open the app. That notice covers a change of time, date, departure terminal or a cancellation; a changed arrival terminal is shown the next time you open beanies.family. The web app shows changes when you open it. Notices go to every adult in the family, and to a travelling child’s phone. When the notice arrives depends on the airline’s feed, so a delivery time cannot be promised; the change always shows up in the app on your next open.',
      },
      {
        type: 'paragraph',
        content:
          'Related: <a href="/help/features/travel-plans-and-vacations">Travel plans and vacations</a>.',
      },
    ],
  },
  ...(VIEW_ANOTHER_CALENDAR_HELP_LIVE ? [VIEW_ANOTHER_CALENDAR_ARTICLE] : []),
  ...(ADDRESS_SUGGESTIONS_HELP_LIVE ? [ADDRESS_SUGGESTIONS_ARTICLE] : []),
  ...(APPLE_CALENDAR_IMPORT_HELP_LIVE ? [IMPORT_FROM_APPLE_CALENDAR_ARTICLE] : []),
];
