import type { HelpArticle } from './types';

// #32 Google Calendar integration — LIVE (2026-07-03). Google's OAuth verification
// was approved and Calendar graduated from The Beanie Lab to an official
// Settings → Calendars card (named Google Calendar until 2026-12), so this article is published on the Help Center.
const CALENDAR_SYNC_HELP_LIVE = true;
const CALENDAR_SYNC_ARTICLE: HelpArticle = {
  slug: 'google-calendar-sync',
  category: 'security',
  title: 'How beanies Syncs Your Activities to Google Calendar',
  excerpt:
    'Connect a Google calendar and your family activities appear there automatically — one-way, with beanies as the source of truth.',
  icon: '\u{1F4C5}',
  readTime: 5,
  updatedDate: '2026-12-13',
  sections: [
    { type: 'heading', content: 'How it works', level: 2, id: 'how-it-works' },
    {
      type: 'paragraph',
      content:
        'Connect a Google calendar in <strong>Settings → Calendars</strong> and beanies pushes your family activities straight into the calendar you already use. It is <strong>one-way</strong>: beanies stays the single source of truth and your activities flow out to your calendars, never the other way around. Make every change in beanies; the calendar simply mirrors it.',
    },
    { type: 'heading', content: 'Why the sync is push only', level: 2, id: 'push-only' },
    {
      type: 'paragraph',
      content:
        'The sync is <strong>push only</strong>: beanies sends your activities to Google Calendar, and nothing comes back the other way. That keeps one place where your family’s plans are decided. If changes flowed both ways, an edit made in Google and a different edit made in beanies could quietly overwrite each other, and nobody would know which one was right.',
    },
    {
      type: 'paragraph',
      content:
        'So make every change in beanies, and the calendar shows the result. Nothing you change in Google is copied back into beanies: if you edit a synced event there, beanies puts its own version back on the next sync. beanies never changes anything else in your calendar.',
    },
    { type: 'heading', content: 'Choosing the calendar', level: 2, id: 'choosing' },
    {
      type: 'paragraph',
      content:
        'In <strong>Settings → Calendars</strong>, tap <strong>Add a Calendar</strong> and choose <strong>Google Calendar</strong>. You choose which calendar beanies adds your activities to as part of connecting, then tap <strong>Connect Calendar</strong>. Connecting, disconnecting and importing need a family member who can manage the pod. Anyone can disconnect a calendar they connected themselves, and anyone can tap <strong>Sync now</strong>. Once it is connected, the calendar is shown as fixed text, not a list you can change. To use a different calendar, connect another one, or disconnect this one and connect again.',
    },
    { type: 'heading', content: 'It covers the whole family', level: 2, id: 'family-wide' },
    {
      type: 'paragraph',
      content:
        'A connected calendar is shared across your family. <strong>Every</strong> family activity is pushed to it, no matter who added it, so a connected calendar always shows the full family schedule, not just your own events.',
    },
    { type: 'heading', content: 'What gets sent', level: 2, id: 'what-gets-sent' },
    {
      type: 'paragraph',
      content:
        'beanies sends the activity’s title, date and time, and packs the extra details it tracks (who is going, drop-off and pick-up, instructor, cost, and notes) into the event’s description, formatted to read cleanly. Every event beanies creates is marked <strong>“Synced from beanies.family”</strong> and links back to the activity in the app.',
    },
    {
      type: 'heading',
      content: 'Which time zone events are written in',
      level: 2,
      id: 'time-zone',
    },
    {
      type: 'paragraph',
      content:
        'Events beanies creates are written in your family’s <strong>home time zone</strong>, whichever device does the syncing. A relative visiting from another time zone opens the app and nothing in your calendar moves. Set the home time zone in <strong>Settings → Region &amp; Holidays</strong>. If you change it, beanies sends the events it created again within a few minutes so they match. Events you imported from Google keep their own time zone until you edit them in beanies.',
    },
    { type: 'heading', content: 'Editing and removing', level: 2, id: 'editing' },
    {
      type: 'list',
      content: '',
      items: [
        'Edit an activity in beanies and the change syncs to your calendar.',
        'Change or remove just <strong>one session</strong> of a repeating activity — reschedule it, edit only that session, or delete only that session — and only that one event on your calendar updates; the rest of the series stays exactly as it was.',
        'If you edit a synced event directly in Google, beanies restores its own version on the next sync, so always edit in beanies.',
        'Disconnect a calendar any time in <strong>Settings → Calendars</strong> (a member who can manage the pod can disconnect any of them, and anyone can disconnect one they connected); beanies removes the events it added and stops syncing. Your activities stay safe in beanies.',
      ],
    },
    {
      type: 'paragraph',
      content:
        'One small difference for a <em>single session</em> of a repeating activity: beanies writes your change to your calendar once, but doesn’t keep re-asserting it. If you then hand-edit that one session directly in Google, beanies will put its version back the next time you change that session in the app — not automatically. (A whole activity, by contrast, is restored on every sync.) Either way, beanies stays the source of truth.',
    },
    { type: 'heading', content: 'When it syncs', level: 2, id: 'when' },
    {
      type: 'paragraph',
      content:
        'Syncing happens while beanies is open on any of your devices. Add an activity on your phone and it appears in your calendar shortly after; if the app was closed, it catches up the next time you open it.',
    },
    {
      type: 'paragraph',
      content:
        'If a repeating event from beanies gets split into a second copy in Google Calendar, beanies removes the out-of-date copy so your calendar shows one event per activity. Google keeps removed events in the calendar\u2019s trash for 30 days.',
    },
    { type: 'heading', content: 'Your privacy', level: 2, id: 'privacy' },
    {
      type: 'paragraph',
      content:
        'beanies only ever creates and updates <strong>its own</strong> events, and never changes anything else in your calendar. To find out-of-date copies of its own events, beanies checks the titles and notes of events on the synced calendar about once a day. That check runs on your device, and nothing it reads is saved or sent anywhere. Everything else is read only when you ask, such as when you run the <a href="/help/features/import-your-google-calendar">one-time import</a>. Events go from your device straight to your own Google account and never pass through a beanies server.',
    },
    { type: 'heading', content: 'Reconnecting when access lapses', level: 2, id: 'reconnecting' },
    {
      type: 'paragraph',
      content:
        'Every so often Google asks you to re-approve access — after a password change, a long gap, or one of Google’s periodic security refreshes. When that happens, beanies tells you right away: a <strong>reconnect prompt</strong> appears and a notification lands in the bell, so a lapsed connection is never silent. Until you reconnect, new activities simply wait; nothing is lost.',
    },
    {
      type: 'paragraph',
      content:
        'Reconnecting is <strong>one tap on any device</strong> — your phone, the installed app, or a desktop browser all work the same way. Tap <strong>Reconnect</strong> on the prompt (or open <strong>Settings → Calendars</strong>, tap the calendar to open it, and tap Reconnect there), approve access with Google, and syncing resumes on its own. The prompt and the notification clear themselves the moment the connection recovers.',
    },
    {
      type: 'paragraph',
      content:
        'If you have two calendars connected on the same Google account, disconnecting one leaves the other working.',
    },
    {
      type: 'paragraph',
      content:
        'Reconnecting is completely safe: beanies stays the single source of truth, nothing in your calendar is deleted, and your family’s activities are untouched. It simply hands beanies a fresh key to keep pushing your schedule out.',
    },
    {
      type: 'paragraph',
      content:
        'Bringing events from another app? See <a href="/help/features/import-a-calendar-file">Import a Calendar File</a>. Connect your Google calendar first, so the imported events are checked against it and never added twice.',
    },
    {
      type: 'infoBox',
      content:
        'Connecting a calendar lets beanies keep it in sync from any of your family’s devices, and the connection is shared with your family the same way your other family data is. Connect only the calendars you’re happy for your family to sync to.',
      title: 'Shared with your family',
      icon: '\u{1F465}',
    },
  ],
};

// #34 External-calendar clash nudge — LIVE alongside the `calendarClashNudge`
// flag (2026-06-12), so the "What's this?" link in the activity drawer resolves
// and the article is listed in the help index + sitemap + llms-full. As of
// 2026-07-03 the calendar/clash features are official (Settings → Google
// Calendar), no longer Lab-gated.
const CLASH_NUDGE_HELP_LIVE = true;
const CLASH_NUDGE_ARTICLE: HelpArticle = {
  slug: 'external-calendar-clash-nudge',
  category: 'security',
  title: 'Clash Warnings From Your Other Calendars',
  excerpt:
    'beanies can gently warn you when a family activity overlaps something on a connected calendar — reading only when your events are, never what they are.',
  icon: '\u{1F4C5}',
  readTime: 3,
  updatedDate: '2026-12-03',
  sections: [
    { type: 'heading', content: 'What it does', level: 2, id: 'what-it-does' },
    {
      type: 'paragraph',
      content:
        'Once you’ve connected a calendar, beanies can give you a gentle heads-up when a family activity lands at the same time as something already on that calendar — a work meeting, an appointment, anything beanies can’t otherwise see. It’s a subtle nudge on the planner, not an error or a blocker.',
    },
    { type: 'heading', content: 'It reads only when, never what', level: 2, id: 'times-only' },
    {
      type: 'paragraph',
      content:
        'To find a clash, beanies asks your calendar for just the <strong>start and end times</strong> of your events — using a request that lists times only and leaves out the title, notes, location, and guests. None of that content is ever requested or read, so it never reaches beanies. The check runs from your device straight to your own Google account, never passes through a beanies server, and nothing is saved.',
    },
    {
      type: 'paragraph',
      content:
        'beanies also recognises its own synced activities and skips them, so it never warns you about a clash with itself. Events you’ve marked as <strong>“free”</strong> (like some birthdays or public holidays) don’t count as a clash either.',
    },
    {
      type: 'paragraph',
      content:
        'A calendar your family has added as <strong>view only</strong> is checked for overlaps too. Its events are already read to show them on your family calendar (title, time, location and link, never descriptions or guest lists), so the clash check makes no extra request for them. Read more in <a href="/help/features/view-another-calendar">View Any Google Calendar</a>.',
    },
    { type: 'heading', content: 'Quieting an overlap', level: 2, id: 'quieting' },
    {
      type: 'paragraph',
      content:
        'Some overlaps are completely expected, and you don’t need to be reminded every time. Open the activity and tap <strong>“This is OK”</strong> — the warning shrinks to a small quiet mark, and that choice is remembered for your whole family across devices. Changed your mind? Open it again and tap <strong>Undo</strong>. Nothing is ever deleted: because a clash is worked out from live calendar data, beanies keeps the mark so a real conflict can never be hidden for good. And if you later <strong>reschedule</strong> the activity to a new time, the warning quietly comes back — so a brand-new overlap still gets your attention.',
    },
    { type: 'heading', content: 'Turning it on or off', level: 2, id: 'toggle' },
    {
      type: 'paragraph',
      content:
        'The warning is on by default once a calendar is connected. Turn it off any time in <strong>Settings → Calendars</strong> — the warnings disappear and beanies stops reading your event times.',
    },
    {
      type: 'infoBox',
      content:
        'beanies never writes anything to your calendar. The clash warning is read-only and reads only your events’ times, never their content — a heads-up, nothing more.',
      title: 'Read-only and private',
      icon: '\u{1F512}',
    },
  ],
};

/**
 * "Your beanies magic link" (2026-09-17). The article a locked-out person actually
 * lands on, so it has to answer the question they have — how do I get in, or get
 * another link — before it explains anything.
 *
 * Two things it must NOT do. It must not suggest the link limits access to one
 * person's data: it unwraps the FAMILY key, and the PIN that follows gates the screen,
 * not the ciphertext. And it must not say "create a new one in Settings" without
 * saying WHERE, because the reader is on a device that cannot self-serve.
 */
const MAGIC_LINK_ARTICLE: HelpArticle = {
  slug: 'your-beanies-magic-link',
  category: 'security',
  title: 'Your beanies Magic Link',
  excerpt:
    'A link or QR code, made on the spot by someone already signed in, that opens your family file on a new device with just your PIN. It lasts 15 minutes.',
  icon: '\u{1F517}',
  readTime: 3,
  updatedDate: '2026-10-01',
  sections: [
    { type: 'heading', content: 'What it is', level: 2, id: 'what-it-is' },
    {
      type: 'paragraph',
      content:
        'A magic link unlocks your family file. Open it on a new device (or scan its QR code with the phone’s camera) and you go straight to your own PIN entry — no recovery kit, no passwords. Anyone already signed in can make one from the profile menu, <strong>Sign In Another Device</strong>, or from <strong>Settings → Security &amp; Recovery → Magic Links</strong>. It asks who is signing in, then your PIN, and shows the link and QR code. The pod owner and admins can make one for any family member; everyone else can make one for themselves.',
    },
    { type: 'heading', content: 'Keep it somewhere you trust', level: 2, id: 'keep-it-safe' },
    {
      type: 'paragraph',
      content:
        '<strong>Anyone who has the link can open your family’s information</strong> until it expires. It is not limited to one person, and the PIN afterwards does not change that — the link is what unlocks the file. Send it straight to the person signing in, or let them scan the QR code from your screen. Do not post it in a group chat.',
    },
    { type: 'heading', content: 'It lasts 15 minutes', level: 2, id: 'expiry' },
    {
      type: 'paragraph',
      content:
        'A magic link works for 15 minutes from the moment you create it. After that it stops working and you need a new one. This is deliberate: a link that unlocks your family file should not sit in an old message. There is nothing to save — make one when you need it.',
    },
    {
      type: 'heading',
      content: 'If your link has expired or stopped working',
      level: 2,
      id: 'expired',
    },
    {
      type: 'paragraph',
      content:
        'Create a new one from a device where you are <strong>already signed in</strong> — the profile menu → Sign In Another Device, or Settings → Security &amp; Recovery → Create a Magic Link. You cannot create one from the device you are locked out of, because making a link requires your family file to be open.',
    },
    {
      type: 'list',
      content: '',
      items: [
        'If you have another device signed in, create a new link there and open it on the new device.',
        'If you do not, ask a grown-up in your family who is signed in to make one for you, or tap <strong>Show my approval code instead</strong> on the new device and have them scan it.',
        'If nobody in your family is signed in anywhere, use your recovery kit or the family passphrase.',
        'If a link opens your browser instead of the app, open beanies and use <strong>“Have a link? Paste it here”</strong> on the first screen.',
      ],
    },
    {
      type: 'heading',
      content: 'A link that went somewhere it should not have',
      level: 2,
      id: 'revoking',
    },
    {
      type: 'paragraph',
      content:
        'Making a new link does not cancel an earlier one; each link simply runs out on its own after 15 minutes. If a link has gone somewhere it should not have, the fix is time: it is useless a quarter of an hour after it was made, and whoever opens it still needs a family member’s PIN. beanies never shows you an existing link again; it can only make you a new one.',
    },
    { type: 'heading', content: 'Magic link, recovery kit, or invite?', level: 2, id: 'which-one' },
    {
      type: 'list',
      content: '',
      items: [
        '<strong>Magic link</strong> — the everyday way onto another device, made by someone already signed in. Lasts 15 minutes.',
        '<strong>Recovery kit</strong> — the family’s break-glass. It does not expire, and it gets you in when nobody is signed in anywhere.',
        '<strong>Joining link</strong> — for someone who is not in the family yet.',
      ],
    },
  ],
};

/**
 * Removing a family member (tracker #77). ⚠️ SAY ONLY WHAT IS TRUE. Every member shares one
 * family key and it is not rotated on removal (#117), so this must never claim "their keys
 * are destroyed" or "their password no longer opens the family's data on any device" —
 * copy drafted during #76 said both, and neither is true of what removal can do.
 */
const REMOVING_A_MEMBER_ARTICLE: HelpArticle = {
  slug: 'removing-a-family-member',
  category: 'security',
  title: 'What Happens When You Remove a Family Member',
  excerpt:
    'Removing someone stops their sign-ins, links and file access from then on. Anything already on their own device stays with them.',
  icon: '\u{1F6AA}',
  readTime: 3,
  updatedDate: '2026-09-23',
  sections: [
    { type: 'heading', content: 'What removal does', level: 2, id: 'what-it-does' },
    {
      type: 'paragraph',
      content:
        'An owner or manager can remove a family member from their page in <strong>Meet the Beans</strong>. From that moment:',
    },
    {
      type: 'list',
      content: '',
      items: [
        'Their PIN, password, face or fingerprint sign-in and magic link can no longer be used to open your family file as it is from now on.',
        'Every invite link that has not been used yet stops working too. If you were in the middle of inviting someone else, send them a new one.',
        'Their access to your family file in <strong>Google Drive</strong> is removed, so their app can no longer load anything new.',
        'On any device that can still read your family file, beanies signs them out and removes their sign-in from it. It clears your family from that device completely when nobody else in the family uses it and nothing unsaved is waiting on it; otherwise it locks your family on that device, so only people still in the family can open it.',
      ],
    },
    {
      type: 'callout',
      title: 'It needs a connection',
      icon: '\u{1F4F6}',
      content:
        'If your family file is in Google Drive, you need to be online to remove someone, so the removal reaches every device at once.',
    },
    { type: 'heading', content: 'What removal cannot do', level: 2, id: 'limits' },
    {
      type: 'paragraph',
      content:
        'Removal protects everything your family adds <strong>from now on</strong>. It cannot reach what is already on their own device:',
    },
    {
      type: 'list',
      content: '',
      items: [
        'Anything they already downloaded or copied stays readable to them. That includes the offline copy the app keeps on their phone or computer, which their PIN or fingerprint may still open if that device never sees the removal.',
        'Photos are shared by link, so a photo link they kept still opens that photo.',
        'If they knew your family recovery passphrase or had a copy of your recovery kit, those still open any copy of the family file they already have.',
      ],
    },
    {
      type: 'heading',
      content: 'If beanies asks you to check Google Drive',
      level: 2,
      id: 'check-drive',
    },
    {
      type: 'paragraph',
      content:
        'Sometimes beanies cannot confirm their Drive access was removed, for example if they were invited with a different email address than the one on their profile. beanies tells you when that happens. Open Google Drive, find your <strong>beanies.family</strong> folder, choose <strong>Share</strong>, and remove them from the folder and from your family file.',
    },
  ],
};

export const SECURITY_ARTICLES: HelpArticle[] = [
  MAGIC_LINK_ARTICLE,
  REMOVING_A_MEMBER_ARTICLE,
  {
    slug: 'how-your-data-is-encrypted',
    category: 'security',
    title: 'How Your Data Is Encrypted',
    excerpt:
      'AES-256-GCM encryption with PBKDF2 key derivation. Your data is encrypted before it ever leaves your device.',
    icon: '\u{1F510}',
    readTime: 5,
    popular: true,
    updatedDate: '2026-10-07',
    sections: [
      {
        type: 'heading',
        content: 'Encryption at a glance',
        level: 2,
        id: 'at-a-glance',
      },
      {
        type: 'paragraph',
        content:
          'Every piece of data in your pod is encrypted using <strong>AES-256-GCM</strong> \u2014 the same standard used by banks and governments. The keys that open it never leave your device.',
      },
      {
        type: 'heading',
        content: 'How it works',
        level: 2,
        id: 'how-it-works',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'When you create a pod, a random 256-bit <strong>family key</strong> is generated',
          'A <strong>wrapping key</strong> is made from a secret only your family holds \u2014 the recovery kit code created with your family, an optional family passphrase, or (for members of older families) a password run through <strong>PBKDF2</strong> (hundreds of thousands of rounds, SHA-256, recorded with the data so it can be raised again without anyone doing anything) with a random 16-byte salt',
          'The family key is wrapped (encrypted) with your wrapping key using <strong>AES-KW</strong>',
          'All your family data (Automerge binary) is encrypted with the family key using <strong>AES-GCM</strong> with a random 12-byte IV',
          'The encrypted payload, wrapped keys, and salts are stored in the <code>.beanpod</code> file',
        ],
      },
      {
        type: 'heading',
        content: 'Key details',
        level: 2,
        id: 'key-details',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Algorithm:</strong> AES-256-GCM (encryption) + AES-KW (key wrapping)',
          '<strong>Key derivation:</strong> PBKDF2 with hundreds of thousands of iterations, SHA-256, 16-byte random salt (for passphrase and password wraps); the iteration count is recorded with the data so it can be raised again without anyone doing anything',
          '<strong>IV:</strong> 12 bytes, randomly generated for each save',
          '<strong>Implementation:</strong> Web Crypto API (native browser cryptography)',
        ],
      },
      {
        type: 'paragraph',
        content:
          'If you set an optional family passphrase, the app suggests six words drawn from a large public list, and a phrase you type yourself is strength-checked as you type. An older, shorter suggestion is gently flagged in Settings so you can swap it when you have a minute. A strong passphrase makes guessing very expensive, but no passphrase is a promise of anything: keep it private, and keep your recovery kit too.',
      },
      {
        type: 'callout',
        content:
          'All encryption happens in your browser using the native Web Crypto API. No keys, PINs, passwords, recovery codes, or unencrypted data are ever transmitted to any server.',
        title: 'Client-side only',
        icon: '\u{1F6E1}\uFE0F',
      },
    ],
  },
  {
    slug: 'the-beanpod-file-explained',
    category: 'security',
    title: 'The .beanpod File Explained',
    excerpt:
      "Your entire family's data in one encrypted file. Understand the v4 file format and what's inside.",
    icon: '\u{1F4E6}',
    readTime: 4,
    popular: true,
    updatedDate: '2026-08-28',
    sections: [
      {
        type: 'heading',
        content: 'What is a .beanpod file?',
        level: 2,
        id: 'what-is-beanpod',
      },
      {
        type: 'paragraph',
        content:
          "A <code>.beanpod</code> file is the single encrypted file that contains all of your family's data. It uses the <strong>v4.0</strong> file format with per-member key wrapping.",
      },
      {
        type: 'heading',
        content: 'File structure',
        level: 2,
        id: 'file-structure',
      },
      {
        type: 'paragraph',
        content: 'Inside a <code>.beanpod</code> file (JSON):',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>version</strong> \u2014 File format version (<code>"4.0"</code>)',
          '<strong>familyId</strong> \u2014 Unique identifier for your family',
          "<strong>familyName</strong> \u2014 Your family's display name",
          '<strong>keyId</strong> \u2014 Key rotation identifier',
          '<strong>wrappedKeys</strong> \u2014 Per-member password-wrapped copies of the family key (older families)',
          '<strong>recoveryKeys</strong> \u2014 Recovery-kit wrapped copies of the family key \u2014 how new families are opened (see <a href="/help/security/password-recovery">Your Recovery Kit</a>)',
          '<strong>passkeyWrappedKeys</strong> \u2014 Per-passkey wrapped copies (for biometric login in the installed app)',
          '<strong>inviteKeys</strong> \u2014 Active invite link packages (24-hour expiry)',
          '<strong>encryptedPayload</strong> \u2014 Your actual data: IV + AES-GCM encrypted Automerge binary',
        ],
      },
      {
        type: 'infoBox',
        content:
          'In families created before PINs arrived, each member has their own wrapped copy of the family key, derived from their password. New families start with a recovery-kit wrap instead \u2014 everyday sign-in is each member\u2019s 6-digit PIN, which travels inside the encrypted family data itself, never in the file wrapper and never on a server.',
        title: 'How the key is wrapped',
        icon: '\u{1F511}',
      },
      {
        type: 'heading',
        content: 'Where is it stored?',
        level: 2,
        id: 'where-stored',
      },
      {
        type: 'paragraph',
        content:
          'By default, your pod data lives in IndexedDB (an encrypted cache in your browser). If you connect Google Drive, the <code>.beanpod</code> file is also saved there \u2014 but always encrypted before upload.',
      },
      {
        type: 'heading',
        content: 'Opening your file from any account or device',
        level: 2,
        id: 'open-from-anywhere',
      },
      {
        type: 'paragraph',
        content:
          'Because the file is yours, you can open it from anywhere you can reach it \u2014 not just the Google account that first created it. On the sign-in screen, under <strong>\u201cLoad a saved family file\u201d</strong>, you can pick a <code>.beanpod</code> from another Google account, from a different device, or from a backup you\u2019ve restored. This works on the web, on Android, and on iOS.',
      },
      {
        type: 'paragraph',
        content:
          'On a phone, the system file picker can reach files stored in Google Drive, iCloud, or on the device itself. On a desktop Chrome or Edge browser, opening a file that lives only in a <em>different</em> Google account means downloading it to your computer first, then choosing it.',
      },
      {
        type: 'infoBox',
        content:
          'The file is still encrypted \u2014 opening it on a fresh device always needs something only your family holds: your recovery kit code, your family passphrase, or a link from a device that\u2019s already signed in (then your PIN). A copied <code>.beanpod</code> is useless to anyone without one of those.',
        title: 'Still needs your key',
        icon: '\u{1F510}',
      },
      {
        type: 'heading',
        content: 'One file, shared by the whole family',
        level: 2,
        id: 'one-file-per-family',
      },
      {
        type: 'paragraph',
        content:
          'Your family has exactly <strong>one</strong> <code>.beanpod</code> file, and everyone works on that same file. Whoever set the family up owns it in their Google Drive and shares it with everyone else \u2014 so if you joined by invite, the file lives in someone else\u2019s Drive and that is completely normal. It is still your family\u2019s file, and you can edit it just like they can.',
      },
      {
        type: 'paragraph',
        content:
          'beanies never makes a second copy of your family\u2019s file. A copy would quietly split your family in two \u2014 each half adding to a different file, each seeing only its own changes \u2014 so it is not something the app will do on its own, and not something it will offer to do.',
      },
      {
        type: 'heading',
        content: 'If beanies can\u2019t reach your family\u2019s file',
        level: 2,
        id: 'cannot-reach-file',
      },
      {
        type: 'paragraph',
        content:
          'Sometimes the app can open your data but can\u2019t confirm it is able to <em>save</em> to it \u2014 you\u2019re offline, your Google connection has expired, the file has been moved or put in the bin, or the person who shared it has stopped sharing it. When that happens you\u2019ll see a banner at the top of the app explaining which of those it is, with a button that takes you back to the original file. Your changes stay safely on your device in the meantime.',
      },
      {
        type: 'infoBox',
        content:
          'If a banner tells you you\u2019re working on a <strong>copy</strong> of your family\u2019s file, it means your changes aren\u2019t reaching everyone else. Tap \u201cSwitch to your family\u2019s file\u201d \u2014 the changes on your device come across with you, and the copy is left alone.',
        title: 'Working on a copy',
        icon: '\u{1F500}',
      },
    ],
  },
  {
    slug: 'zero-knowledge-architecture',
    category: 'security',
    title: 'Zero-Knowledge Architecture',
    excerpt:
      "We can't see your data. Period. Learn about the zero-knowledge design that keeps your family finances private.",
    icon: '\u{1F440}',
    readTime: 3,
    updatedDate: '2026-08-28',
    sections: [
      {
        type: 'heading',
        content: 'What does zero-knowledge mean?',
        level: 2,
        id: 'what-is-zk',
      },
      {
        type: 'paragraph',
        content:
          '<strong>Zero-knowledge</strong> means that nobody \u2014 not even the developers of beanies.family \u2014 can access your data. All encryption and decryption happens entirely in your browser.',
      },
      {
        type: 'heading',
        content: 'Design principles',
        level: 2,
        id: 'principles',
      },
      {
        type: 'list',
        content: '',
        items: [
          "<strong>No server-side storage</strong> \u2014 We don't run a database. Your data lives on your device and optionally in your own Google Drive.",
          "<strong>No secret transmission</strong> \u2014 Your PIN, password, and recovery codes never leave your browser. They're used locally to unlock encryption keys.",
          "<strong>No analytics on data</strong> \u2014 We can't compute on, index, or profile your financial information.",
          '<strong>Open encryption</strong> \u2014 We use standard Web Crypto API algorithms (AES-256-GCM, PBKDF2, AES-KW) with no custom crypto.',
        ],
      },
      {
        type: 'callout',
        content:
          'The only server-side component is a stateless OAuth proxy for Google Drive token exchange. It processes OAuth tokens \u2014 never your pod data.',
        title: 'OAuth proxy',
        icon: '\u{1F4E1}',
      },
      {
        type: 'heading',
        content: 'What Google sees',
        level: 2,
        id: 'what-google-sees',
      },
      {
        type: 'paragraph',
        content:
          "If you use Google Drive sync, Google stores your <code>.beanpod</code> file \u2014 but it's fully encrypted. Google sees the file name and size, but the contents are indistinguishable from random data without your family's keys.",
      },
      {
        type: 'heading',
        content: 'What we collect to keep the app working',
        level: 2,
        id: 'diagnostics',
      },
      {
        type: 'paragraph',
        content:
          'To find and fix bugs, beanies.family collects <strong>anonymous diagnostic logs</strong> on our own servers. These contain <strong>no</strong> names, balances, transactions, photos, or anything you type \u2014 only a random family identifier, which screen you were on, your browser and version, and technical error details. They are kept for 90 days and then deleted automatically. If you arrived from a link carrying a campaign tag (which of our own ads or posts it was), that tag is kept on your device for up to 30 days and recorded with your family\u2019s registry entry when you create a pod. It identifies the ad, not you, and is never shared with the ad platform. The same registry entry also holds your answer to \u201Chow did you hear about us\u201D, if you gave one. Separately, our marketing website keeps its own first-party record of ad arrivals and store-badge taps for up to 13 months; it holds no IP address, cookie or anything that identifies you.',
      },
      {
        type: 'callout',
        content:
          'Diagnostic logs are <strong>not</strong> your family data. Your financial data stays encrypted and never leaves your control \u2014 the diagnostics only describe <em>that</em> something failed and <em>where</em>, never <em>what</em> your data contains. They live in our own infrastructure, not a third-party analytics service.',
        title: 'Diagnostics \u2260 your data',
        icon: '\u{1FAE7}',
      },
    ],
  },
  {
    slug: 'password-recovery',
    category: 'security',
    title: 'Your Recovery Kit (and Other Ways Back In)',
    excerpt:
      'Your recovery kit is what gets you back into your family\u2019s data. Learn how to store it, the family passphrase option, and every other way back in if a PIN or device is lost.',
    icon: '\u{1F5DD}\uFE0F',
    readTime: 5,
    updatedDate: '2026-10-07',
    sections: [
      {
        type: 'heading',
        content: 'The recovery kit is what gets you back in',
        level: 2,
        id: 'what-is-the-kit',
      },
      {
        type: 'paragraph',
        content:
          'Day to day you sign in with your personal <strong>6-digit PIN</strong>, on any device where your family is set up. Behind that sits one family-wide way back in: your <strong>recovery kit</strong> \u2014 a generated code you can save as a printable PDF with a QR code. If every device and every PIN were ever lost, the kit is the only way back into your family\u2019s data.',
      },
      {
        type: 'paragraph',
        content:
          'The kit is created when your family is created. The family owner or a pod manager can also create a new one any time in <strong>Settings \u2192 Security &amp; Recovery</strong> (a kit can reset every PIN, so other members cannot). Every kit has a short <strong>kit ID</strong> printed on it, and <strong>Manage Kits</strong> lists every kit your family has ever made by that ID: live kits show who created them and when, and invalidated kits show when and by whom they were invalidated.',
      },
      {
        type: 'paragraph',
        content:
          '<strong>Creating a new kit does not switch off an old one.</strong> If a kit is lost, photographed, or you simply no longer trust it, the family owner or a pod manager can <strong>invalidate</strong> it from Manage Kits. An invalidated kit stops opening your family\u2019s data on every device as soon as they sync, and stays listed as invalidated so an old printout can be recognised. This cannot be undone. Your only remaining kit can be <strong>replaced</strong> but never removed outright: a new kit is created and saved first, and the old one is invalidated only once the new one is safely on file.',
      },
      {
        type: 'callout',
        content:
          'Invalidating a kit protects your family file from now on. A copy of the file saved <em>before</em> the invalidation can still be opened with the old kit, because the file itself is not re-encrypted. Destroy any printout you no longer trust.',
        title: 'One limit to know about',
        icon: '\u{1F4CB}',
      },
      {
        type: 'callout',
        content:
          'Keep the kit somewhere <em>other than</em> the Google Drive that holds your family\u2019s data \u2014 print it and put it with your important documents, save it in a password manager, or keep it in a different cloud account. If the kit sits right next to the file it unlocks, losing one account exposes both.',
        title: 'Store it away from your family\u2019s data',
        icon: '\u{1F5C4}\uFE0F',
      },
      {
        type: 'heading',
        content: 'The family passphrase (optional)',
        level: 2,
        id: 'recovery-passphrase',
      },
      {
        type: 'paragraph',
        content:
          'If you\u2019d rather remember something than store something, you can also set a <strong>family passphrase</strong> in <strong>Settings \u2192 Security &amp; Recovery</strong> \u2014 a memorable phrase that can open your family\u2019s data on a fresh device, just like the kit. It\u2019s optional, and it works alongside the kit rather than replacing it.',
      },
      {
        type: 'paragraph',
        content:
          'The suggested phrase is six words from a large public list, and a phrase you type yourself is checked for strength as you type. If your family passphrase came from the older, shorter suggestion, Settings will gently flag it so you can choose a new one when you have a minute. It stays optional, and it always sits alongside your recovery kit.',
      },
      {
        type: 'heading',
        content: 'Forgot your PIN?',
        level: 2,
        id: 'forgot-pin',
      },
      {
        type: 'paragraph',
        content: 'A forgotten PIN is not an emergency. You have two easy ways back in:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Ask another parent</strong> \u2014 any pod manager can reset your PIN from your bean page, right in the app. (This is also how parents set or reset a child\u2019s PIN.)',
          '<strong>Use your recovery kit</strong> \u2014 it unlocks your family\u2019s data on the device and then offers to set you a new PIN. (Using the kit does <em>not</em> replace your PIN by itself: if you remember it after all, just sign in with it. The kit is the only thing that can reset a PIN, which is why the option appears there and nowhere else.)',
          '<strong>Or your family passphrase</strong> \u2014 it unlocks your family\u2019s data the same way, but it cannot reset a PIN.',
        ],
      },
      {
        type: 'heading',
        content: 'Signing in on a new device',
        level: 2,
        id: 'new-device',
      },
      {
        type: 'paragraph',
        content:
          'Most of the time you will not need the kit for this at all \u2014 use <a href="/help/security/your-beanies-magic-link">your beanies magic link</a>, the personal link you were given when you created or joined your family. Open it on the new device and you go straight to your PIN. The kit is for when that is gone too.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'On a device that\u2019s already signed in, open <strong>Settings \u2192 Security &amp; Recovery</strong> and tap <strong>Link a Device</strong>.',
          'A QR code and link appear \u2014 they work for <strong>15 minutes</strong>.',
          'Scan the QR code (or open the link) on the new device.',
          'Pick yourself and sign in with your PIN. That\u2019s it \u2014 the new device is set up.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'No signed-in device handy? Your recovery kit or family passphrase opens your family\u2019s data on a fresh device too.',
      },
      {
        type: 'heading',
        content: 'Trusted devices and signing out',
        level: 2,
        id: 'trusted-devices',
      },
      {
        type: 'paragraph',
        content:
          'A <strong>trusted device</strong> is one you use yourself. When you sign out of it, it keeps what it needs to let you straight back in with your PIN. The device you create or join your family on is trusted automatically. Any other device asks you, the first time you sign in, whether to trust it.',
      },
      {
        type: 'paragraph',
        content:
          'The sign-out screen shows whether this device is trusted, with a tick you can change right there. On a borrowed or shared device, untick it, or choose the option to clear all data from the device, so nothing is left behind for the next person.',
      },
      {
        type: 'callout',
        content:
          'If you haven\u2019t saved your recovery kit, signing out of a device that won\u2019t keep your key asks you to create one first. You can still choose <strong>Sign out anyway</strong>, but if that device was your only way in, you could lose access to your family\u2019s data for good.',
        title: 'Save your kit before you sign out',
        icon: '\u26A0\uFE0F',
      },
      {
        type: 'heading',
        content: 'What about passwords?',
        level: 2,
        id: 'passwords',
      },
      {
        type: 'paragraph',
        content:
          'New families don\u2019t have passwords at all. If you created your family before PINs arrived, your old password still works to sign in on a new device \u2014 and once you\u2019re in, beanies offers to set up a PIN so you can leave the password behind.',
      },
      {
        type: 'heading',
        content: 'The honest trade-off',
        level: 2,
        id: 'honest-trade-off',
      },
      {
        type: 'paragraph',
        content:
          'beanies is built so that <strong>nobody but your family</strong> \u2014 not even us \u2014 can open your data. That means there is no \u201creset by email\u201d: we hold nothing that could unlock it. If every signed-in device is gone, the recovery kit is lost, and no family passphrase was set, the data is unrecoverable. That\u2019s not a punishment \u2014 it\u2019s the proof that no one else could get in either.',
      },
      {
        type: 'callout',
        content:
          'This is intentional. It\u2019s the same reason a safe deposit box key can\u2019t be conjured up by the bank \u2014 the security depends on no one else having a way in.',
        title: 'By design, not by accident',
        icon: '\u{1F512}',
      },
      {
        type: 'infoBox',
        content:
          'You\u2019ll rarely need the kit itself: any family member with a signed-in device can link your new device, and a pod manager can reset your PIN. The kit is for the day <em>all</em> of that is gone \u2014 which is exactly why it\u2019s worth storing well.',
        title: 'Family safety net',
        icon: '\u{1F91D}',
      },
    ],
  },
  {
    slug: 'biometric-login',
    category: 'security',
    title: 'Unlock With Biometrics (Face ID & Fingerprint)',
    excerpt:
      'In the installed iPhone and Android app, Face ID or a fingerprint signs you in with a tap. Everywhere else, your 6-digit PIN is the way in.',
    icon: '\u{1F441}\uFE0F',
    readTime: 3,
    updatedDate: '2026-08-28',
    sections: [
      {
        type: 'heading',
        content: 'What biometric unlock does',
        level: 2,
        id: 'what-it-does',
      },
      {
        type: 'paragraph',
        content:
          'In the <strong>installed iPhone or Android app</strong>, biometric unlock lets you sign back in with <strong>Face ID or a fingerprint</strong> instead of typing your PIN every time. One tap opens your family\u2019s data <em>and</em> signs you in as you, so you land straight in your own account.',
      },
      {
        type: 'paragraph',
        content:
          'Your everyday sign-in everywhere is your personal <strong>6-digit PIN</strong>. It works on any device where your family is set up \u2014 phone, tablet, or browser \u2014 and it travels safely inside your family\u2019s encrypted data, never on a server. Biometrics are simply a faster way past the PIN on a device with the app installed.',
      },
      {
        type: 'callout',
        content:
          'Biometrics and your PIN are for everyday convenience. If a device is lost or replaced, your <strong>recovery kit</strong> (or family passphrase) is what gets your family back in \u2014 see <a href="/help/security/password-recovery">Your Recovery Kit (and Other Ways Back In)</a>.',
        title: 'What the recovery kit is for',
        icon: '\u{1F5DD}\uFE0F',
      },
      {
        type: 'heading',
        content: 'How to turn it on',
        level: 2,
        id: 'turn-it-on',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Install the beanies.family app from the App Store or Google Play and sign in with your PIN.',
          'When the app offers biometric unlock, confirm with Face ID or your fingerprint \u2014 or turn it on later in <strong>Settings \u2192 Account &amp; Sign-In</strong>.',
          'That\u2019s it \u2014 next time you open the app on that device, one tap signs you in.',
        ],
      },
      {
        type: 'heading',
        content: 'Only in the installed app',
        level: 2,
        id: 'app-only',
      },
      {
        type: 'paragraph',
        content:
          'Biometric unlock uses your phone\u2019s <strong>secure hardware</strong>, which only the installed app can reach \u2014 so it isn\u2019t available in a browser. In a browser, you sign in with your PIN.',
      },
      {
        type: 'infoBox',
        content:
          'Older versions of beanies offered biometric sign-in (passkeys) in the browser. That has been retired \u2014 a passkey saved in your browser no longer signs you in there. Your PIN replaces it, and biometrics live on in the installed app.',
        title: 'Had browser biometrics before?',
        icon: '\u{1F310}',
      },
      {
        type: 'heading',
        content: 'Sharing a device with someone else',
        level: 2,
        id: 'shared-devices',
      },
      {
        type: 'paragraph',
        content:
          'Sign-in is always <strong>per family member</strong> \u2014 on a shared tablet, each of you signs in with your own PIN and lands in your own account. More than one of you can set up biometric unlock on the same device; beanies simply asks who is signing in first, and there\u2019s always a <strong>\u201cNot you? Switch account\u201d</strong> link if the wrong bean comes up.',
      },
      {
        type: 'heading',
        content: 'How it stays private',
        level: 2,
        id: 'privacy',
      },
      {
        type: 'list',
        content: '',
        items: [
          'Your <strong>biometrics never leave your device</strong> \u2014 Face ID and fingerprint data are handled by your phone\u2019s secure hardware, and beanies.family never sees them.',
          'The unlock key is kept inside that same secure hardware and only released when your face or fingerprint matches. See <a href="/help/security/how-your-data-is-encrypted">How Your Data Is Encrypted</a>.',
        ],
      },
      {
        type: 'infoBox',
        content:
          'On a device without Face ID or a fingerprint reader set up \u2014 or in any browser \u2014 you simply sign in with your PIN instead. Nothing breaks.',
        title: 'No biometrics? No problem',
        icon: '\u{1F50F}',
      },
    ],
  },
  // #133 / #30 — beanies AI privacy explainer. LIVE as of the 2026-06-07 soft launch
  // (alongside the consent modal's PRIVACY_ARTICLE_LIVE flip + this deploy-web run).
  {
    slug: 'how-beanies-ai-handles-your-photos',
    category: 'security',
    title: 'Magic Beans: How beanies Reads Your Photos & Documents',
    excerpt:
      'Hand beanies a "magic bean" — a photo or booking — and it sprouts the details for you. Here is exactly what we send, where it goes, and what we keep (which is nothing).',
    icon: '\u{1FAD8}',
    readTime: 5,
    updatedDate: '2026-10-03',
    sections: [
      {
        type: 'heading',
        content: 'What the magic beans do',
        level: 2,
        id: 'what-it-does',
      },
      {
        type: 'paragraph',
        content:
          "Tap the orange <strong>+</strong> button (or a <strong>✨ Magic beans</strong> button on a page), then type or paste into the box that opens, or attach a photo or file, and tap <strong>Send</strong>. Give beanies one thing — a photo, a file, a link, or some text you pasted. A party invitation, a flight itinerary, a hotel confirmation, the details from a class-group message. beanies works out what it is for you, pulls out the key details, and opens a pre-filled activity, trip or recipe to check and save, or, for a bank statement, a list of its transactions to check before anything is added. You never have to say which it is first. As you probably guessed, it's not actually magic: it's secure, private AI. It only ever runs on the one thing you pick, and nothing is sent until you tap <strong>Send</strong>.",
      },
      {
        type: 'callout',
        content:
          "Picked a PDF? beanies reads its first few pages — not just the first — so a return flight on page two or a second day's plan gets picked up too. Very long PDFs read the first several pages, and either way the full original document stays attached to whatever it creates, so nothing is lost. A photo is read as a single image.",
        title: 'Multi-page PDFs',
      },
      {
        type: 'heading',
        content: 'One bean per thing you hand over',
        level: 2,
        id: 'one-bean',
      },
      {
        type: 'paragraph',
        content:
          'Every time beanies reads something for you, that counts as <strong>one magic bean</strong> — one photo, one document, one link, one piece of pasted text. Several photos of the same invitation are one thing, so they are one bean. (A bank statement is the exception: it is read page by page, one bean per page, see <strong>Bank statements</strong> below.) <strong>Finding duplicates in a shopping list is free</strong>: tapping ✨ Find Duplicates never uses a magic bean. It counts even when beanies cannot work out what it is: we still read it for you, and counting it is what keeps "paste it again and again until something sticks" from being free for everyone else.',
      },
      {
        type: 'callout',
        content:
          'If beanies decides your recipe is a trip, or your invitation is a recipe, tap <strong>Tell beanies what it is</strong> on the review screen and pick the right one. beanies reads it again, properly this time — and that second read is <strong>free</strong>, because the mistake was ours, not yours. One free correction per thing you hand over. (Re-reading something as a bank statement is not free: it costs one bean per page, and beanies says so before it starts. A read where beanies simply could not tell has no free retry — nothing was got wrong, so there is nothing to correct.)',
        title: 'Got it wrong? Putting it right is free',
        icon: '\u{2728}',
      },
      {
        type: 'paragraph',
        content:
          'If you bring your own AI provider (BYOK) or run a model on your own device, your reads go to your provider and are paid for by you, so they are not counted against a beanies allowance at all.',
      },
      {
        type: 'heading',
        content: 'What we send',
        level: 2,
        id: 'what-we-send',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Only the one photo, document or piece of text</strong> you chose for that action.',
          "<strong>Never the rest of your family's data</strong> — your accounts, activities, trips, members, and notes never leave your device for this.",
          'Nothing is sent until you confirm. You can decline and fill it in by hand.',
        ],
      },
      {
        type: 'callout',
        content:
          "Bank statements are one exception, and beanies asks you about it first. To suggest categories you already use, beanies sends the names of shops and payees your family has filed before, and the category each went under. It never sends amounts, dates, account numbers or anyone's name. A statement is read page by page, so each page is one bean, and the statement sheet tells you how many before anything is sent. (If you have switched off the privacy check in Settings, that sheet appears only for your first statement; after that the page count shows as each page is read.) The statement itself is not kept, by the AI service or by beanies.",
        title: 'Bank statements',
        icon: '\u{1F3E6}',
      },
      {
        type: 'callout',
        content:
          'Shopping lists are the other exception, and beanies asks you about it first too. When you tap <strong>✨ Find Duplicates</strong> on a week\'s shopping list, beanies sends the ingredient lines on that list, exactly as they read, so the AI can spot the same item written two ways (like "500 g ground beef" and "250g lean ground beef"). It never sends recipe names, meal dates or who\'s eating. The AI only says which lines match; it never writes amounts. Every merged line is built on your device from your own lines, and you see it before anything is saved. (If you have switched off the privacy check in Settings, beanies still asks the first time.) Finding duplicates is free.',
        title: 'Shopping lists',
        icon: '\u{1F6D2}',
      },
      {
        type: 'heading',
        content: 'Where it goes',
        level: 2,
        id: 'where-it-goes',
      },
      {
        type: 'paragraph',
        content:
          'On the default setting, what you picked is encrypted in transit and sent to a private, secure AI service that processes it and keeps nothing. It passes through a beanies server on the way, which holds it only for the moment it takes to forward it, and stores nothing. If you bring your own AI provider (BYOK), it goes straight to that provider instead, using your key, and never touches a beanies server.',
      },
      {
        type: 'callout',
        content:
          'The AI service processes your document inside a secure, attested environment - hardware that the company running the servers cannot see into - and retains nothing after it answers. Your document is encrypted every time it crosses the network. We are working towards encrypting it so that <em>only</em> that secure hardware can open it, and not even our own server could read it in between.',
        title: 'Private and secure as can be',
        icon: '\u{1F512}',
      },
      {
        type: 'heading',
        content: 'How your data is kept secure',
        level: 2,
        id: 'how-its-secured',
      },
      {
        type: 'paragraph',
        content:
          'On the default setting, what you picked is read by a specialist AI model running inside <strong>attested confidential-compute hardware</strong>. It is a sealed environment, built on AMD SEV-SNP and Intel TDX chips, that the company operating the servers cannot see into. It is encrypted on the way there and back, read only to pull out the details, and then it is gone.',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Sealed processing:</strong> your document is decrypted and read only inside the attested enclave, not on an ordinary server someone could log into.',
          '<strong>Encrypted in transit:</strong> it is encrypted on the way to the enclave and on the way back.',
          '<strong>Nothing kept, nothing trained on:</strong> the AI service retains nothing once it has answered, and never uses your data to train its models.',
          '<strong>You can verify it:</strong> the enclave publishes a live <em>attestation</em>, a cryptographic proof of exactly what hardware and code are running, so the privacy promise is not just our word for it.',
          '<strong>Or skip it entirely:</strong> bring your own AI provider and key (BYOK) and your document goes straight to your provider, never through ours.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Today that secure hardware is provided by <strong>Tinfoil</strong>, a privacy-focused AI host whose enclaves both we and you can verify on every request. If we ever change providers, it will only be to one that meets the same verifiable standard. We try to be precise rather than boastful: the AI genuinely does read your document to pull out the details, but that only ever happens inside sealed, verifiable hardware, and nothing is kept.',
      },
      {
        type: 'heading',
        content: 'What happens afterwards',
        level: 2,
        id: 'afterwards',
      },
      {
        type: 'paragraph',
        content:
          "The AI service does not retain any data or information. A photo or document you picked is saved only with your own family's data file, and attached to the activity, trip, or other item it created, so you can find it later. You can remove it before saving if you'd like. Text you shared is used to fill in the form and is not kept separately.",
      },
      {
        type: 'heading',
        content: 'The “don’t ask again” choice',
        level: 2,
        id: 'dont-ask-again',
      },
      {
        type: 'infoBox',
        content:
          'Ticking "don’t ask again" in the consent box turns off the AI consent prompt for <strong>your whole family</strong>, not just your device, because the setting is shared with your family data. You can turn the prompt back on any time in <strong>Settings → AI &amp; Privacy</strong>.',
        title: 'It applies to your whole family',
        icon: '\u{1F465}',
      },
    ],
  },
  {
    slug: 'knowing-your-data-is-saved',
    category: 'security',
    title: 'Knowing Your Data Is Saved',
    excerpt:
      'The save indicator in the sidebar shows everyone — not just the family owner — that your latest changes were saved, and quietly flags it if a save is struggling.',
    icon: '\u{1F4BE}',
    readTime: 3,
    updatedDate: '2026-08-06',
    sections: [
      {
        type: 'heading',
        content: 'Where to find it',
        level: 2,
        id: 'where',
      },
      {
        type: 'paragraph',
        content:
          "At the bottom of the sidebar — just above your data file name and the encryption badge — there's a small save indicator. On a phone it lives inside the menu you open with the ☰ button. Everyone in the family can see it, whatever their role.",
      },
      {
        type: 'heading',
        content: 'What the states mean',
        level: 2,
        id: 'states',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Saved · a few minutes ago</strong> — your latest changes are safely stored. Tap it any time to see when the last save happened.',
          '<strong>Saving…</strong> — a save is in progress. This is normal and usually flashes by.',
          "<strong>Having trouble saving</strong> — a save didn't go through and beanies is retrying. It's shown in warm orange, never alarming red, because your work isn't lost — it's held safely on your device until the next save lands.",
        ],
      },
      {
        type: 'callout',
        content:
          "A single hiccup won't bother you — the indicator only speaks up if a save keeps failing. If it does escalate, a full banner appears at the top of the screen with next steps.",
        title: "We won't nag over a blip",
        icon: '\u{1F343}',
      },
      {
        type: 'heading',
        content: 'Tap for details',
        level: 2,
        id: 'details',
      },
      {
        type: 'paragraph',
        content:
          "Tapping the indicator opens a small panel showing your connection (for Google Drive) and when you last saved. If you're the family owner, you'll also see a shortcut to reconnect or switch your data file. Other members see the status but not those controls — recovering a save is the owner's job, so nobody hits a dead end.",
      },
      {
        type: 'callout',
        content:
          "Local files don't show a “connection” line — there's nothing to connect to. They simply show when you last saved to your device.",
        title: 'Local files vs Google Drive',
        icon: '\u{1F4C1}',
      },
    ],
  },
  ...(CALENDAR_SYNC_HELP_LIVE ? [CALENDAR_SYNC_ARTICLE] : []),
  ...(CLASH_NUDGE_HELP_LIVE ? [CLASH_NUDGE_ARTICLE] : []),
];
