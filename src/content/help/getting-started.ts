import type { HelpArticle } from './types';

export const GETTING_STARTED_ARTICLES: HelpArticle[] = [
  {
    slug: 'creating-your-first-pod',
    category: 'getting-started',
    title: 'Creating Your First Pod',
    excerpt:
      'Set up your family pod in minutes. Choose a PIN, save your recovery kit, and start tracking your family finances.',
    icon: '\u{1F331}',
    readTime: 3,
    popular: true,
    updatedDate: '2026-10-08',
    sections: [
      {
        type: 'heading',
        content: 'What is a pod?',
        level: 2,
        id: 'what-is-a-pod',
      },
      {
        type: 'paragraph',
        content:
          "A <strong>pod</strong> is your family's private space in beanies.family. It holds all your financial data, family members, activities, and goals \u2014 encrypted and stored in a single <code>.beanpod</code> file that you control.",
      },
      {
        type: 'heading',
        content: 'Step-by-step setup',
        level: 2,
        id: 'step-by-step',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <a href="https://app.beanies.family" target="_blank" rel="noopener">app.beanies.family</a> and click <strong>Create a New Family</strong>',
          'Enter your name and your email address \u2014 your family name is suggested from your name, and you can change it',
          'Choose where your family file is saved \u2014 Google Drive (recommended), or on desktop a local file if you only plan to use one device. If you cancel Google\u2019s permission screen, nothing is lost: tap <strong>Try again</strong>',
          'Choose a 6-digit PIN \u2014 this is how you sign in on devices where your family is already set up',
          'Save your recovery kit when beanies shows it \u2014 this is what gets you in on a brand-new device. Tap <strong>Open my pod</strong> when it is safe',
          'Add your family members so they\u2019re ready to assign to accounts and activities \u2014 or tap <strong>I\u2019ll do this later</strong> and add them any time',
          'Answer the one-tap \u201Chow did you hear about us?\u201D question (or skip it)',
          "Your pod is created! You'll land in the Family Nook",
        ],
      },
      {
        type: 'callout',
        content:
          'Your PIN signs you in on devices where your family is already set up. It cannot open your family file on a brand-new device \u2014 only your recovery kit can. Save the kit somewhere safe: we never see or store it, so if every device is lost and the kit is gone, nobody can open your data.',
        title: 'Your PIN and your recovery kit do different jobs',
        icon: '\u26A0\uFE0F',
      },
      {
        type: 'heading',
        content: 'What happens next?',
        level: 2,
        id: 'whats-next',
      },
      {
        type: 'paragraph',
        content:
          'After creating your pod, you can add family members, set up bank accounts, record transactions, and start tracking goals. Everything is stored locally on your device until you choose to save to Google Drive.',
      },
      {
        type: 'paragraph',
        content:
          'On a computer you\u2019ll also see a small <strong>use beanies on your phone too</strong> link at the end of setup. You can find the same thing later in <strong>Settings</strong>.',
      },
    ],
  },
  {
    slug: 'adding-family-members',
    category: 'getting-started',
    title: 'Adding Family Members',
    excerpt:
      'Invite your partner, kids, or other family members to join your pod with secure invite links.',
    icon: '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}',
    readTime: 3,
    updatedDate: '2026-12-10',
    sections: [
      {
        type: 'heading',
        content: 'How invites work',
        level: 2,
        id: 'how-invites-work',
      },
      {
        type: 'paragraph',
        content:
          "Family members join your pod through a <strong>secure invite link</strong>. The link contains a token that grants access to your pod's encryption key, and it stops working after 24 hours. Until then anyone who has it can use it, so send it only to the person it is for.",
      },
      {
        type: 'heading',
        content: 'Sending an invite',
        level: 2,
        id: 'sending-invite',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Go to <strong>Family</strong> in the sidebar',
          'Click <strong>Add to Family</strong>',
          "Enter the new member's name, email, and role",
          'Copy the invite link and send it to them securely',
          "They open the link, choose their own 6-digit PIN, and they're in!",
        ],
      },
      {
        type: 'heading',
        content: 'Member roles',
        level: 2,
        id: 'member-roles',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Owner</strong> \u2014 Full access. Can manage the pod, members, and all financial data.',
          '<strong>Parent Bean</strong> \u2014 Can view and manage finances, activities, and family settings.',
          '<strong>Big Bean</strong> \u2014 Can view activities and limited financial info based on permissions.',
          '<strong>Little Bean</strong> \u2014 View-only access to activities and the Family Nook.',
        ],
      },
      {
        type: 'heading',
        content: 'What each bean can see and do',
        level: 2,
        id: 'permissions',
      },
      {
        type: 'paragraph',
        content:
          'Whenever you add or edit a bean, the <strong>What Maya Can See and Do</strong> (with the bean’s own name) section is open on the form, with four switches:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>See Who Owns What:</strong> the family’s responsibility cards. Grown-ups always have it.',
          '<strong>See and Edit Finances:</strong> accounts, budgets, transactions and goals.',
          '<strong>Edit Activities and Plans:</strong> add and change things on the family calendar.',
          '<strong>Manage Family Members:</strong> add, edit and invite beans. It turns on everything above.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'For a child, <strong>See Who Owns What</strong> starts off. When you turn it on, a short note reminds you that some cards mention things like the tooth fairy and holiday gifts.',
      },
      {
        type: 'infoBox',
        content: "You can change a member's role and permissions at any time from the Family page.",
        title: 'Tip',
        icon: '\u{1F4A1}',
      },
    ],
  },
  {
    slug: 'language-and-currency',
    category: 'getting-started',
    title: 'Language & Currency',
    excerpt:
      'Set your preferred language and base currency. beanies.family supports multi-currency tracking with automatic conversion.',
    icon: '\u{1F30D}',
    readTime: 2,
    updatedDate: '2026-10-02',
    sections: [
      {
        type: 'heading',
        content: 'Setting your base currency',
        level: 2,
        id: 'base-currency',
      },
      {
        type: 'paragraph',
        content:
          'Your <strong>base currency</strong> is the currency used for all summary totals, net worth, and dashboard cards. You can set it during onboarding or change it anytime in <strong>Settings</strong>.',
      },
      {
        type: 'heading',
        content: 'Multi-currency support',
        level: 2,
        id: 'multi-currency',
      },
      {
        type: 'paragraph',
        content:
          'Each account and transaction stores its original currency. When displaying totals, beanies.family converts amounts to your base currency using the latest exchange rates.',
      },
      {
        type: 'infoBox',
        content:
          'Exchange rates are fetched automatically from a free currency API. You can also set manual rates in Settings if you prefer.',
        title: 'Exchange rates',
        icon: '\u{1F4B1}',
      },
      {
        type: 'heading',
        content: 'Language options',
        level: 2,
        id: 'language',
      },
      {
        type: 'paragraph',
        content:
          'beanies.family currently supports <strong>English</strong> and <strong>Chinese</strong>. The Chinese interface is written by the beanies.family team alongside the English, and both languages work offline. You can switch languages in Settings.',
      },
    ],
  },
  {
    slug: 'connecting-google-drive',
    category: 'getting-started',
    title: 'Connecting Google Drive',
    excerpt:
      'Save your encrypted pod file to Google Drive for cross-device access and automatic backups.',
    icon: '\u2601\uFE0F',
    readTime: 3,
    updatedDate: '2026-10-19',
    sections: [
      {
        type: 'heading',
        content: 'Why connect Google Drive?',
        level: 2,
        id: 'why-drive',
      },
      {
        type: 'paragraph',
        content:
          'By default, your pod lives only on your device. Connecting Google Drive lets you save your encrypted <code>.beanpod</code> file to the cloud, so you can access it from any device and have automatic backups.',
      },
      {
        type: 'callout',
        content:
          "Your data is encrypted <strong>before</strong> it leaves your device. Google can't read your pod file \u2014 it's just encrypted bytes to them.",
        title: 'Your data stays private',
        icon: '\u{1F512}',
      },
      {
        type: 'paragraph',
        content:
          'Already saving your pod to a local file? You don\u2019t have to start over \u2014 you can move it to Google Drive (or back to a local file) any time. See the <strong>Moving your pod between local file and Google Drive</strong> guide.',
      },
      {
        type: 'heading',
        content: 'How to connect',
        level: 2,
        id: 'how-to-connect',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Go to <strong>Settings</strong> \u2192 <strong>Family Data Options</strong>',
          'Click <strong>Connect Google Drive</strong>',
          'Sign in with your Google account and grant permission',
          'Choose a folder in your Drive (or let us create one)',
          'Your pod will now auto-save to Drive after every change',
        ],
      },
      {
        type: 'heading',
        content: 'Accessing from another device',
        level: 2,
        id: 'another-device',
      },
      {
        type: 'paragraph',
        content:
          'On a new device, click <strong>Load Existing Family</strong> on the login page, connect your Google account, and select your pod file. Enter your recovery code to open it, then choose a PIN for that device.',
      },
      {
        type: 'heading',
        content: "If Google Drive won't connect",
        level: 2,
        id: 'drive-wont-connect',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>The file box wasn\u2019t ticked</strong> \u2014 Google shows one checkbox for file access. Tap <strong>Try again</strong> and tick it so beanies.family can create your family file.',
          "<strong>Pop-ups are blocked</strong> \u2014 beanies switches to a full-page Google sign-in by itself, so you can usually just carry on. If it keeps happening, allow pop-ups for <strong>beanies.family</strong> in your browser. There's no need to turn your pop-up blocker off everywhere.",
          '<strong>Your Google Drive is full</strong> \u2014 free up some space in Drive, or sign in with a different Google account that has room.',
          '<strong>A work or school account is blocked</strong> \u2014 the administrator of that account may not allow apps like beanies. Use a personal Google account instead.',
        ],
      },
      {
        type: 'callout',
        content:
          '\u201CSee, edit, create, and delete only the specific Google Drive files you use with this app\u201D',
        title: 'What the box says',
        icon: '\u2611\uFE0F',
      },
      {
        type: 'callout',
        content:
          'The beanies app can keep your family file on your device instead of Google Drive, so you can get started without connecting anything.',
        title: 'Prefer to skip Google Drive?',
        icon: '\u{1F4F1}',
      },
    ],
  },
  {
    slug: 'moving-your-pod-storage',
    category: 'getting-started',
    title: 'Moving your pod between local file and Google Drive',
    excerpt:
      'Started on a local file but want cross-device access — or the other way round? Move your pod between storage types from Settings, without losing anything.',
    icon: '\u{1F69A}',
    readTime: 4,
    updatedDate: '2026-05-12',
    sections: [
      {
        type: 'heading',
        content: 'Why you might move your pod',
        level: 2,
        id: 'why-move',
      },
      {
        type: 'paragraph',
        content:
          'When you first set up your pod, you chose where it lives: a <strong>local file</strong> on your device, or a <strong>file on your Google Drive</strong>. That choice isn’t permanent. Maybe you started with a local file to keep things simple, and now you want to open your pod on your phone too — that means moving it to Google Drive. Or maybe the opposite: you’re on Drive and you’d rather keep everything on your own device. Either move takes a few seconds and doesn’t touch your data.',
      },
      {
        type: 'paragraph',
        content:
          'Your pod stays encrypted the whole time — same family key, same way in. Moving it just copies the encrypted <code>.beanpod</code> file to the new spot and starts saving there. Nothing is decrypted, re-uploaded in the clear, or exposed.',
      },
      {
        type: 'callout',
        content:
          'Only the pod <strong>owner</strong> can move storage. If you’re a family member, ask whoever set up the pod to do it.',
        title: 'Owner only',
        icon: '\u{1F511}',
      },
      {
        type: 'heading',
        content: 'How to move your pod',
        level: 2,
        id: 'how-to-move',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Settings</strong> and go to <strong>Family Data Options</strong>.',
          'Find the <strong>Move to Google Drive</strong> row (if you’re currently on a local file) or <strong>Move to a local file</strong> row (if you’re currently on Drive), and click the <strong>Move</strong> button next to it.',
          'Read the confirmation — it tells you what happens to your current file — then confirm.',
          'If you’re moving <em>to</em> Google Drive: sign in with your Google account if you haven’t already this session. If you’re moving <em>to</em> a local file: pick where to save the new <code>.beanpod</code> file on your device.',
          'That’s it — your pod is now saved to the new spot, and it’ll keep auto-saving there from now on.',
        ],
      },
      {
        type: 'heading',
        content: 'What happens to the file you were using',
        level: 2,
        id: 'old-file',
      },
      {
        type: 'paragraph',
        content:
          'It stays exactly where it is — we don’t delete it. It just stops updating once you’ve moved. We recommend keeping it for a little while as a backup, until you’re happy everything’s working in the new spot. After that, you’re welcome to delete it yourself.',
      },
      {
        type: 'callout',
        content:
          'If you use beanies.family on more than one device, the others are still pointed at the <em>old</em> location and will show an error the next time they try to save. On each of those devices, sign out and load the pod again from the new location (Drive file or local file). They’ll pick up right where they left off.',
        title: 'Using more than one device?',
        icon: '\u{1F4F1}',
      },
      {
        type: 'heading',
        content: 'If something goes wrong mid-move',
        level: 2,
        id: 'troubleshoot',
      },
      {
        type: 'paragraph',
        content:
          'If the move can’t finish — say your network drops while creating the Drive file — beanies.family puts you back on your original storage automatically and shows you what happened. Your data is never in limbo: it’s always saved in at least one place. Just try the move again when you’re ready. In the very rare case it tells you to <strong>sign out and sign back in to recover</strong>, do that — your pod is safe in your file, and signing back in re-attaches the app to it.',
      },
    ],
  },
  {
    slug: 'install-as-app',
    category: 'getting-started',
    title: 'Installing beanies.family as an app',
    excerpt:
      'Add beanies.family to your home screen or desktop so it opens like a real app — full screen, one tap away, works offline.',
    icon: '\u{1F4F1}',
    readTime: 3,
    popular: true,
    updatedDate: '2026-04-21',
    sections: [
      {
        type: 'heading',
        content: 'Why install?',
        level: 2,
        id: 'why-install',
      },
      {
        type: 'paragraph',
        content:
          'beanies.family is a <strong>Progressive Web App (PWA)</strong> — the same app you use in your browser, but with a home-screen icon and a full-screen launch (no browser bars). Installing gets you:',
      },
      {
        type: 'list',
        content: '',
        items: [
          'A real app icon on your home screen / dock',
          'Opens instantly in full-screen, no URL bar',
          'Works offline once it\u2019s loaded',
          'Still 100% local-first \u2014 no app-store account, no review process, no data leaves your device unless you enable sync',
        ],
      },
      {
        type: 'heading',
        content: 'Jump to the steps for your device',
        level: 2,
        id: 'pick-device',
      },
      {
        type: 'paragraph',
        content:
          '<a href="#install-ios" style="display: inline-flex; align-items: center; gap: 0.5rem; margin: 0 0.5rem 0.5rem 0; padding: 0.875rem 1.25rem; background: #F15D22; color: #ffffff; border-radius: 12px; font-family: Outfit, sans-serif; font-weight: 600; text-decoration: none; min-width: 44px;">\u{1F4F1} iPhone / iPad</a><a href="#install-android" style="display: inline-flex; align-items: center; gap: 0.5rem; margin: 0 0.5rem 0.5rem 0; padding: 0.875rem 1.25rem; background: #F15D22; color: #ffffff; border-radius: 12px; font-family: Outfit, sans-serif; font-weight: 600; text-decoration: none; min-width: 44px;">\u{1F916} Android</a><a href="#install-desktop" style="display: inline-flex; align-items: center; gap: 0.5rem; margin: 0 0.5rem 0.5rem 0; padding: 0.875rem 1.25rem; background: #2C3E50; color: #ffffff; border-radius: 12px; font-family: Outfit, sans-serif; font-weight: 600; text-decoration: none; min-width: 44px;">\u{1F4BB} Desktop (Mac / Windows / Linux)</a>',
      },
      {
        type: 'heading',
        content: '\u{1F4F1} iPhone / iPad',
        level: 2,
        id: 'install-ios',
      },
      {
        type: 'paragraph',
        content:
          'On iPhone and iPad, you install through the <strong>Share</strong> menu in <strong>Safari</strong>. This is the only browser on iOS that can install a PWA \u2014 if you\u2019re using Chrome or Firefox, switch to Safari first.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <a href="https://app.beanies.family" target="_blank" rel="noopener">app.beanies.family</a> in <strong>Safari</strong> \u2014 no need to sign in yet, you\u2019ll do that once the installed app opens',
          'Tap the <strong>Share</strong> button at the bottom of the screen (the square with an up-arrow)',
          'Scroll down in the share sheet and tap <strong>Add to Home Screen</strong>',
          'Edit the name if you want (or leave it as "beanies.family") and tap <strong>Add</strong> in the top-right',
          'The beanies icon now appears on your home screen. Tap it to open the app full-screen.',
        ],
      },
      {
        type: 'paragraph',
        content:
          '<img src="/help/pwa-install/install-app-iphone-share.webp" alt="Safari browser with the Share button highlighted at the bottom" width="738" height="1594" loading="lazy" decoding="async" style="max-width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 16px rgba(44,62,80,0.08);" />',
      },
      {
        type: 'paragraph',
        content:
          '<img src="/help/pwa-install/install-app-iphone-addtohome.webp" alt="The iOS share sheet with Add to Home Screen highlighted" width="736" height="1590" loading="lazy" decoding="async" style="max-width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 16px rgba(44,62,80,0.08);" />',
      },
      {
        type: 'infoBox',
        content:
          'Once the icon is on your home screen, skip ahead to <a href="#sign-in-after">After installing</a> to sign in.',
        title: 'Next step',
        icon: '\u{1F449}',
      },
      {
        type: 'heading',
        content: '\u{1F916} Android',
        level: 2,
        id: 'install-android',
      },
      {
        type: 'paragraph',
        content:
          'On Android (Chrome, Edge, Brave, Samsung Internet, and most other browsers), you have <strong>three ways</strong> to install \u2014 pick whichever shows up for you first.',
      },
      {
        type: 'heading',
        content: 'Option 1 \u2014 Accept the automatic install prompt',
        level: 3,
        id: 'install-android-prompt',
      },
      {
        type: 'paragraph',
        content:
          'After using beanies.family for a minute or two, your browser may show a small pop-up asking if you want to install the app. If you see it, tap <strong>Install</strong> (or <strong>Add</strong>) and you\u2019re done \u2014 skip to <a href="#sign-in-after">After installing</a>.',
      },
      {
        type: 'paragraph',
        content:
          '<img src="/help/pwa-install/install-app-android-prompt.webp" alt="The install prompt that appears in Chrome on Android, with an Install button" width="800" height="1785" loading="lazy" decoding="async" style="max-width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 16px rgba(44,62,80,0.08);" />',
      },
      {
        type: 'heading',
        content: 'Option 2 \u2014 Install from inside the app (Settings)',
        level: 3,
        id: 'install-android-settings',
      },
      {
        type: 'paragraph',
        content:
          'If you\u2019re already signed in and using beanies.family in a browser tab, there\u2019s a shortcut right inside the app:',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Tap the <strong>Settings</strong> link in the sidebar (or the menu on mobile)',
          'Scroll down to the <strong>Install App</strong> section',
          'Tap the <strong>Install beanies.family</strong> button',
          'Confirm in the browser pop-up \u2014 the app icon is added to your home screen',
        ],
      },
      {
        type: 'paragraph',
        content:
          '<img src="/help/pwa-install/install-app-android-addtohome-settings.webp" alt="The Install App section in beanies.family Settings with the Install beanies.family button" width="800" height="1785" loading="lazy" decoding="async" style="max-width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 16px rgba(44,62,80,0.08);" />',
      },
      {
        type: 'heading',
        content: 'Option 3 \u2014 Install from the browser menu',
        level: 3,
        id: 'install-android-manual',
      },
      {
        type: 'paragraph',
        content:
          'If the prompt didn\u2019t appear and you don\u2019t see the Install App section in Settings, you can always install manually from the browser:',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <a href="https://app.beanies.family" target="_blank" rel="noopener">app.beanies.family</a> in <strong>Chrome</strong> \u2014 no need to sign in yet, you\u2019ll do that once the installed app opens',
          'Tap the <strong>three-dot menu</strong> (\u22EE) in the top-right corner',
          'Tap <strong>Install app</strong> or <strong>Add to Home screen</strong> (the exact label depends on your Android version)',
          'Tap <strong>Install</strong> in the pop-up to confirm',
          'The beanies icon appears on your home screen \u2014 tap it to launch the app',
        ],
      },
      {
        type: 'paragraph',
        content:
          '<img src="/help/pwa-install/install-app-android-3-dot-menu.webp" alt="Chrome on Android with the three-dot menu open, showing Install app" width="712" height="1522" loading="lazy" decoding="async" style="max-width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 16px rgba(44,62,80,0.08);" />',
      },
      {
        type: 'infoBox',
        content:
          'Edge, Samsung Internet, and Firefox work too \u2014 the steps are the same: open the browser menu and look for "Install app" or "Add to Home screen".',
        title: 'Using a different Android browser?',
        icon: '\u2139\uFE0F',
      },
      {
        type: 'infoBox',
        content:
          'Installed the app? Skip ahead to <a href="#sign-in-after">After installing</a> to sign in.',
        title: 'Next step',
        icon: '\u{1F449}',
      },
      {
        type: 'heading',
        content: '\u{1F4BB} Desktop (Mac, Windows, Linux)',
        level: 2,
        id: 'install-desktop',
      },
      {
        type: 'paragraph',
        content:
          'On your computer, Chrome-based browsers \u2014 Chrome, Edge, Brave, Arc, and others \u2014 all support PWA install. You have <strong>two ways</strong> to do it.',
      },
      {
        type: 'heading',
        content: 'Option 1 \u2014 Click the install icon in the URL bar',
        level: 3,
        id: 'install-desktop-urlbar',
      },
      {
        type: 'paragraph',
        content:
          'Look for the <strong>install icon</strong> at the right edge of the URL bar \u2014 it looks like a small monitor with a down-arrow.',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <a href="https://app.beanies.family" target="_blank" rel="noopener">app.beanies.family</a> in Chrome / Edge / Brave \u2014 no need to sign in yet, you\u2019ll do that once the installed app opens',
          'Click the <strong>install icon</strong> in the URL bar (right side, near the bookmark star)',
          'If you don\u2019t see the icon, open the browser menu (\u22EE or \u2026) and look for <strong>Install beanies.family</strong> or <strong>Apps \u2192 Install this site as an app</strong>',
          'Click <strong>Install</strong> in the confirmation pop-up',
          'beanies.family opens in its own window and is added to your Applications / Start Menu',
        ],
      },
      {
        type: 'heading',
        content: 'Option 2 \u2014 Install from inside the app (Settings)',
        level: 3,
        id: 'install-desktop-settings',
      },
      {
        type: 'paragraph',
        content:
          'Already signed in? Click <strong>Settings</strong> in the sidebar, scroll to the <strong>Install App</strong> section, and click <strong>Install beanies.family</strong>. Confirm in the pop-up and the app is added to your machine.',
      },
      {
        type: 'infoBox',
        content:
          'Safari on macOS can install PWAs as of Sonoma (14.0+). Open <a href="https://app.beanies.family" target="_blank" rel="noopener">app.beanies.family</a> in Safari, then from the menu bar choose <strong>File \u2192 Add to Dock</strong>.',
        title: 'Safari on macOS',
        icon: '\u{1F34E}',
      },
      {
        type: 'heading',
        content: 'After installing',
        level: 2,
        id: 'sign-in-after',
      },
      {
        type: 'paragraph',
        content:
          'Launch the app from its new icon and sign in with your Google account. If you already have a family pod, choose <strong>Load Existing Family</strong> and pick your <code>.beanpod</code> file from Google Drive. Enter your recovery code and you\u2019re in.',
      },
      {
        type: 'heading',
        content: 'How to uninstall',
        level: 2,
        id: 'uninstall',
      },
      {
        type: 'paragraph',
        content:
          'Uninstalling removes the app icon and clears the app\u2019s local cache on that device. <strong>Your pod file on Google Drive is not affected</strong> \u2014 you can re-install any time and load it back.',
      },
      {
        type: 'heading',
        content: 'Uninstall on iPhone / iPad',
        level: 3,
        id: 'uninstall-ios',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Find the <strong>beanies</strong> icon on your home screen',
          'Touch and hold the icon until a menu appears',
          'Tap <strong>Remove App</strong> (or <strong>Delete Bookmark</strong> on older iOS)',
          'Confirm <strong>Delete from Home Screen</strong> or <strong>Delete App</strong>',
        ],
      },
      {
        type: 'heading',
        content: 'Uninstall on Android',
        level: 3,
        id: 'uninstall-android',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Find the <strong>beanies</strong> icon on your home screen or app drawer',
          'Touch and hold the icon',
          'Drag it to <strong>Uninstall</strong> at the top of the screen, or tap <strong>Uninstall</strong> in the pop-up menu',
          'Confirm <strong>OK</strong> / <strong>Uninstall</strong>',
        ],
      },
      {
        type: 'paragraph',
        content:
          '<img src="/help/pwa-install/install-app-android-uninstall.webp" alt="Android app info screen with the Uninstall button" width="800" height="1785" loading="lazy" decoding="async" style="max-width: 100%; height: auto; border-radius: 12px; box-shadow: 0 4px 16px rgba(44,62,80,0.08);" />',
      },
      {
        type: 'heading',
        content: 'Uninstall on desktop (Chrome / Edge / Brave)',
        level: 3,
        id: 'uninstall-desktop',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open the installed app',
          'Click the <strong>three-dot menu</strong> (\u22EE) in the app window\u2019s top-right',
          'Click <strong>Uninstall beanies.family</strong>',
          'Confirm <strong>Remove</strong> (optionally tick "Also clear data" to wipe the cache)',
        ],
      },
      {
        type: 'callout',
        content:
          'Uninstalling clears local data on that device only. As long as your <code>.beanpod</code> file is still on Google Drive (or wherever you saved it), your pod is safe and you can restore it by re-installing and choosing <strong>Load Existing Family</strong>.',
        title: 'Your data is safe',
        icon: '\u2705',
      },
      {
        type: 'heading',
        content: 'Troubleshooting',
        level: 2,
        id: 'troubleshooting',
      },
      {
        type: 'heading',
        content: '"Install app" option is greyed out or missing',
        level: 3,
        id: 'troubleshoot-missing',
      },
      {
        type: 'paragraph',
        content:
          'Make sure you\u2019re using a supported browser (Chrome, Edge, Brave, Safari on iOS 16.4+). If you\u2019re already in private / incognito mode, switch to a normal window \u2014 private browsing blocks PWA install on most browsers.',
      },
      {
        type: 'heading',
        content: 'The app opens but shows a URL bar at the top',
        level: 3,
        id: 'troubleshoot-url-bar',
      },
      {
        type: 'paragraph',
        content:
          'That means the app wasn\u2019t installed directly from <a href="https://app.beanies.family" target="_blank" rel="noopener">app.beanies.family</a>. Uninstall the current icon (steps above), then visit <a href="https://app.beanies.family" target="_blank" rel="noopener">app.beanies.family</a> fresh and re-install using the steps for your device. The new install will launch in full-screen mode.',
      },
      {
        type: 'heading',
        content: 'I don\u2019t see the icon after installing',
        level: 3,
        id: 'troubleshoot-icon',
      },
      {
        type: 'paragraph',
        content:
          'On Android and iOS, check your full app drawer / all apps list \u2014 the icon might have been placed there rather than on the main home screen. On desktop, look in your Applications folder (macOS) or Start Menu (Windows).',
      },
    ],
  },
  {
    slug: 'family-holidays-on-the-planner',
    category: 'getting-started',
    title: 'See your family\u2019s public holidays on the planner',
    excerpt:
      'Tell beanies.family where your family lives and the Family Planner will mark your country\u2019s public holidays \u2014 the days when school is usually out.',
    icon: '\u{1F30D}',
    readTime: 2,
    updatedDate: '2026-10-16',
    sections: [
      {
        type: 'heading',
        content: 'Why this matters',
        level: 2,
        id: 'why-holidays',
      },
      {
        type: 'paragraph',
        content:
          'Public holidays are the days school is usually closed and many workplaces shut. Having them right there on the planner makes it easy to see when the term is interrupted, line up childcare, or plan a trip around a long weekend.',
      },
      {
        type: 'heading',
        content: 'Turning it on',
        level: 2,
        id: 'turning-on',
      },
      {
        type: 'paragraph',
        content:
          'You can pick your country during the first-run setup (step 1, next to the currency picker), or any time afterwards in <strong>Settings \u2192 Region &amp; Holidays</strong>. Choose your country from the list and that\u2019s it \u2014 holidays appear on the planner straight away.',
      },
      {
        type: 'heading',
        content: 'What you\u2019ll see',
        level: 2,
        id: 'what-you-see',
      },
      {
        type: 'list',
        content: '',
        items: [
          'On the <strong>month view</strong>: the holiday\u2019s name sits beside the day number on a soft clay-tinted day, e.g. \u201cMemorial Day (US)\u201d, \u201cVesak Day (SG)\u201d.',
          'On the <strong>week view</strong>: the day\u2019s header is tinted, with the holiday name in the all-day row.',
          'On the <strong>day view</strong> and the day agenda: a small banner at the top \u2014 \u201cVesak Day (SG) \u2014 public holiday\u201d.',
          'Upcoming holidays in the next 30 days also show in the planner\u2019s sidebar.',
        ],
      },
      {
        type: 'paragraph',
        content:
          'Tap a holiday anywhere it appears to see a short detail card with the date, the country, and a note about what it usually means.',
      },
      {
        type: 'heading',
        content: 'Changing or turning it off',
        level: 2,
        id: 'changing',
      },
      {
        type: 'paragraph',
        content:
          'In <strong>Settings \u2192 Region &amp; Holidays</strong> you can pick a different country, or choose <strong>Not set</strong> to turn the feature off entirely. There\u2019s also a <strong>Show public holidays on the planner</strong> toggle so you can hide them without forgetting which country you picked.',
      },
      {
        type: 'infoBox',
        content:
          'The country list and holiday data are bundled with the app, so looking up holidays sends nothing anywhere. If you set a home town for the weather, see <a href="/help/features/weather-on-the-wall-and-nook">Show the weather on the beanie wall and in the Nook</a>.',
        title: 'Private, like everything else',
        icon: '\u{1F512}',
      },
      {
        type: 'heading',
        content: 'Good to know',
        level: 2,
        id: 'good-to-know',
      },
      {
        type: 'list',
        content: '',
        items: [
          'It\u2019s <strong>display-only</strong> \u2014 holidays never get added to your calendar, and you can\u2019t edit or delete one. Deleting a real activity that happens to fall on a holiday doesn\u2019t touch the holiday marker.',
          '<strong>Observance varies.</strong> \u201cWork and school are probably off\u201d is the typical case, not a guarantee \u2014 it depends on your region, sector, and employer. Please check.',
          '<strong>National holidays only, for now.</strong> State, province, and other regional holidays aren\u2019t included yet.',
          '<strong>Public holidays only.</strong> Bank-only days and purely ceremonial \u201cobservance\u201d days aren\u2019t shown.',
          'Holiday names are shown in <strong>English</strong> (a local-language name appears in the detail card where we have one).',
          'If no holidays appear for your country, the dataset doesn\u2019t cover it yet \u2014 nothing breaks, you just won\u2019t see any.',
          'A holiday during a trip keeps the trip\u2019s colour on the calendar, but the holiday label still appears.',
        ],
      },
    ],
  },
  // \u26a0\ufe0f The "Which way up" section below mirrors the orientation policy: tablets
  // rotate freely (MainActivity's sw600dp `allow_rotation` on Android, the iPad
  // Info.plist, `applyOrientationPolicy()` in a browser), phones stay portrait, and
  // an installed Android PWA keeps the manifest's `portrait`. Revisit it if any of
  // those change (`useWallOrientation.ts`, `vite.config.ts` manifest `orientation`).
  {
    slug: 'set-up-the-beanie-wall',
    category: 'getting-started',
    title: 'Set up the beanie wall on a tablet',
    excerpt:
      'Turn a spare tablet into the family wall display, and set the two device settings that keep it awake and keep small hands inside the app.',
    icon: '\u{1F9F1}',
    readTime: 6,
    updatedDate: '2026-11-18',
    sections: [
      {
        type: 'paragraph',
        content:
          "The <strong>beanie wall</strong> turns a spare tablet into the family's wall display: the week, everyone's jobs, and what is happening today, big enough to read from across the kitchen. It is the thing a fridge calendar does, except it keeps itself up to date. By the end of this guide you will have the wall running on a tablet that stays awake, stays on beanies, and stays where you hung it.",
      },
      {
        type: 'paragraph',
        content:
          'Setting it up takes about ten minutes, once. Most of that is two settings on the tablet itself, which is what the rest of this guide is about. You only ever do it on the tablet that lives on the wall.',
      },
      {
        type: 'callout',
        content:
          'Leaving the wall asks for your PIN, which is what stops a child tapping their way back into the full app. So you need a PIN on your own profile before you can start. If you do not have one yet, the Beanie Wall card in Settings will offer to set one up for you first.',
        title: 'You need a PIN first',
        icon: '\u{1F511}',
      },
      {
        type: 'heading',
        content: 'Turn the wall on',
        level: 2,
        id: 'turn-the-wall-on',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'On the tablet you want to use, open beanies and sign in as yourself',
          'Go to <strong>Settings</strong> and find the <strong>Beanie Wall</strong> card',
          'Tap <strong>Start the wall</strong> (if it says <strong>Set a PIN and start</strong>, it will walk you through the PIN first)',
          'Pick a view from the switcher: <strong>The week</strong>, <strong>Each bean</strong>, <strong>Today</strong>, <strong>Chores</strong> or <strong>Lists</strong>',
        ],
      },
      {
        type: 'paragraph',
        content:
          'That is the wall running. Everything below is about the tablet, not about beanies, and it is what turns "a browser tab that happens to be open" into something that survives a whole day on a wall.',
      },
      {
        type: 'heading',
        content: 'Make the screen stay on',
        level: 2,
        id: 'keep-the-screen-on',
      },
      {
        type: 'paragraph',
        content:
          "While the wall is showing, beanies asks the tablet to keep the screen awake by itself. Most modern browsers allow this. Some, particularly on older iPads, do not, and on those the tablet's own auto-lock setting is the <strong>only</strong> thing keeping the screen lit. Setting it either way costs nothing and means the wall does not go dark on you, so it is worth doing regardless of which tablet you have.",
      },
      {
        type: 'heading',
        content: 'Keep an iPad or iPhone awake',
        level: 3,
        id: 'screen-on-apple',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Settings</strong> on the iPad',
          'Tap <strong>Display &amp; Brightness</strong>',
          'Tap <strong>Auto-Lock</strong>',
          'Choose <strong>Never</strong>',
        ],
      },
      {
        type: 'heading',
        content: 'Keep an Android tablet awake',
        level: 3,
        id: 'screen-on-android',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Settings</strong> on the tablet',
          'Tap <strong>Display</strong>',
          'Tap <strong>Screen timeout</strong>',
          'Choose the longest option offered (many Android tablets stop at 30 minutes, which is exactly why the setting above matters)',
        ],
      },
      {
        type: 'callout',
        content:
          'Android manufacturers rename these screens freely. On a Samsung tablet the wording differs slightly from a Pixel, and some models tuck screen timeout under Display, others under Advanced. If a menu name here does not match yours, search the tablet\'s own Settings for "timeout" and you will land in the right place.',
        title: 'Android menus vary by manufacturer',
        icon: '\u{1F50D}',
      },
      {
        type: 'heading',
        content: 'Stop small hands wandering off',
        level: 2,
        id: 'stop-wandering',
      },
      {
        type: 'paragraph',
        content:
          'The wall is designed to be safe to tap: locked, it lets anyone tick a job or change the day, and nothing else. What it cannot do on its own is stop someone leaving beanies altogether and opening YouTube instead. That is a job for the tablet, and both Apple and Android have a setting for exactly it.',
      },
      {
        type: 'heading',
        content: 'Turn on Guided Access (Apple)',
        level: 3,
        id: 'guided-access-apple',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Settings</strong>, tap <strong>Accessibility</strong>, then tap <strong>Guided Access</strong>',
          'Turn <strong>Guided Access</strong> on',
          'Tap <strong>Passcode Settings</strong>, then <strong>Set Guided Access Passcode</strong>, and choose a code the children do not know',
          'Open beanies and start the wall',
          'Triple-click the <strong>Home</strong> button. On an iPad that has no Home button, triple-click the <strong>top</strong> button instead',
          'If a shortcuts panel appears, tap <strong>Guided Access</strong>',
          'Tap <strong>Start</strong>',
        ],
      },
      {
        type: 'paragraph',
        content:
          'To finish a Guided Access session later, triple-click that same button again and enter the passcode.',
      },
      {
        type: 'heading',
        content: 'Turn on screen pinning (Android)',
        level: 3,
        id: 'screen-pinning-android',
      },
      {
        type: 'steps',
        content: '',
        items: [
          'Open <strong>Settings</strong> and find the security section. On a Pixel this is <strong>Security &amp; privacy</strong> then <strong>More security &amp; privacy</strong>; on a Samsung it is <strong>Security and privacy</strong> then <strong>More security settings</strong>',
          'Turn on <strong>App pinning</strong> (a Samsung tablet calls this <strong>Allow apps to be pinned</strong>)',
          'Turn on the option to ask for your PIN, pattern or password before unpinning, which is the part that actually keeps a child in the app',
          'Open beanies and start the wall',
          'Open <strong>Recents</strong>, tap the beanies icon at the top of its card, then tap <strong>Pin</strong>',
        ],
      },
      {
        type: 'paragraph',
        content:
          'How you unpin depends on how you navigate the tablet. If you use gestures, which is the default on most modern Android tablets, swipe up from the bottom and hold. If you use the three-button bar, touch and hold <strong>Back</strong> and <strong>Home</strong> together, or <strong>Back</strong> and <strong>Recents</strong> on a Samsung. Then enter your code.',
      },
      {
        type: 'callout',
        content:
          'As with the screen timeout above, Android manufacturers name these screens differently, and they move between versions. If the path here does not match your tablet, search its own Settings for "pinning" and you will find it.',
        title: 'Android menus vary here too',
        icon: '\u{1F50D}',
      },
      {
        type: 'heading',
        content: 'Which way up',
        level: 2,
        id: 'which-way-up',
      },
      {
        type: 'paragraph',
        content:
          'Either way works. Hang the tablet sideways (landscape) or upright (portrait), and turn it whenever you like: the wall rearranges itself to fit. Sideways shows the whole week across the screen; upright fits fewer days across, and everything else is the same. This works in the beanies app on an iPad or an Android tablet, and in a browser tab on any tablet.',
      },
      {
        type: 'paragraph',
        content:
          'Any tablet will do, including the small 8-inch ones, and the wall makes itself a little more compact on those so it still reads from across the kitchen. A phone is genuinely too small, so beanies says so rather than showing you something unreadable.',
      },
      {
        type: 'callout',
        content:
          'The wall follows the tablet’s own rotation lock. If it will not turn, switch rotation lock off, or turn the tablet the way you plan to hang it first and then lock it there. One exception: if you added beanies to an Android tablet’s home screen from Chrome, rather than installing the app from Google Play, it stays upright. For sideways there, use the Android app or a browser tab.',
        title: 'If the wall will not turn',
        icon: '\u{1F504}',
      },
      {
        type: 'heading',
        content: 'Hanging it and keeping it charged',
        level: 2,
        id: 'mounting-and-charging',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Pick the spot first, then the mount.</strong> The wall earns its keep somewhere everyone passes, which is usually the kitchen. A cheap adhesive or magnetic tablet mount is all you need.',
          '<strong>Hang it within reach of a socket.</strong> A wall tablet is a plugged-in tablet; battery life stops being the constraint and cable length starts being one.',
          '<strong>Put it at adult eye level, not child eye level.</strong> The children can still reach it to tick things off, and it stays readable from across the room.',
        ],
      },
      {
        type: 'callout',
        content:
          'A tablet held at 100% all day, every day, will swell its battery over a year or two. Many Android tablets can cap the charge for exactly this reason (look for Battery protection or Protect battery, often around 85%). Most iPads have no equivalent hard cap, though Optimised Battery Charging helps. If you can, put it on a socket or smart plug you can switch off overnight.',
        title: 'Do not leave it charging at 100% forever',
        icon: '\u{1F50B}',
      },
      {
        type: 'heading',
        content: 'Family memories on the wall',
        level: 2,
        id: 'family-memories',
      },
      {
        type: 'paragraph',
        content:
          'While the wall sleeps, it can show your family\u2019s own photos instead of a dark screen: milestone photos, bean photos and recipe dish photos. Choose how in <strong>Settings</strong>, <strong>Beanie Wall</strong>, <strong>Family Memories</strong>, under <strong>Sleep Slideshow</strong>:',
      },
      {
        type: 'list',
        content: '',
        items: [
          '<strong>Around the Clock</strong> shows photos around the time',
          '<strong>Full Screen</strong> shows one photo at a time',
          '<strong>Off</strong> keeps the plain clock',
        ],
      },
      {
        type: 'paragraph',
        content:
          'It is on by default (Around the Clock, Medium brightness, Medium speed). <strong>Brightness</strong> can be <strong>Dim</strong>, <strong>Medium</strong> or <strong>Bright</strong>, and it changes the memories only, not the clock. <strong>Speed</strong> sets how often the memories change: <strong>Slow</strong> (every minute), <strong>Medium</strong> (every 30 seconds, the default) or <strong>Fast</strong> (every 15 seconds). Photos need the internet the first time each night. If the wall cannot load them, it shows notes and sayings, or the plain clock.',
      },
      {
        type: 'heading',
        content: 'Opening the scrapbook from the wall',
        level: 3,
        id: 'scrapbook-on-the-wall',
      },
      {
        type: 'paragraph',
        content:
          'Tap the scrapbook in the bottom right of the wall to open the family scrapbook as a timeline, newest first, to read. The scrapbook picture and the beanies.family name beside it are one button, so either one opens it. A bean\u2019s face chip in an activity\u2019s or a trip\u2019s details opens it too. In the bottom row, tapping a bean filters the wall to them; tapping that same bean again while it is the only one lit opens the scrapbook as well. <strong>Everyone</strong> clears the filter. Tap a photo in the scrapbook to see it big, and step through that memory\u2019s other photos.',
      },
      {
        type: 'paragraph',
        content:
          'A face on a lane in <strong>Chores</strong> opens that person\u2019s stars and rewards instead. That sheet is read only, and anyone at the wall can read it, bonus notes included. More in <a href="/help/features/stars-and-rewards#on-the-wall">Stars and Rewards: on the beanie wall</a>.',
      },
      {
        type: 'list',
        content: '',
        items: [
          'The scrapbook can be opened while the wall is locked, and visitors can read it',
          'Nothing can be added or changed from the wall',
          'Each kind of memory has its own switch under <strong>What to Show</strong>: <strong>Photos and Milestones</strong>, <strong>Favorites</strong>, <strong>Sayings</strong> and <strong>Notes</strong>',
          '<strong>Scrapbook on the Wall</strong> turns the whole thing off',
          'These settings belong to that device only',
        ],
      },
      {
        type: 'heading',
        content: 'What the wall shows, and what it never shows',
        level: 2,
        id: 'what-the-wall-shows',
      },
      {
        type: 'list',
        content: '',
        items: [
          'What is on today and this week, for everyone',
          'Everyone\u2019s chores from The Choreboard, a lane per person, and the to-dos due today, ready to tick',
          'Your beanie lists, including the shared ones like the grocery list, on their own Lists board, where every list has its own card and the to-dos that are late or due today come first, on one family card',
          'An upcoming trip, with its flights, hotels and transport in the order they happen',
          'The meal plan, once that feature is switched on for your family',
        ],
      },
      {
        type: 'paragraph',
        content:
          'On <strong>Chores</strong>, each person with chores today gets a lane, with the time of day happening now open first and big ticks for small fingers. Anyone can tick, even while the wall is locked, and finishing a time of day plays the choreboard\u2019s celebration once. Unlocked, each lane gets an add row for a new chore in the time of day happening now; everything else about chores is set up in the app. The <strong>Chores</strong> card on the wall opens this view, and the <strong>Lists</strong> card opens the lists board. More in <a href="/help/features/the-choreboard#beanie-wall">The Choreboard: chores by time of day</a>.',
      },
      {
        type: 'callout',
        content:
          "No financial information is ever shown on the wall. No accounts, no balances, no transactions, no goals, no net worth. This is not a setting you have to remember to turn off, and it does not depend on who is signed in: none of the wall's screens will render any of it. A tablet on the kitchen wall is the last place your family's money should be readable from.",
        title: 'Never any money on the wall',
        icon: '\u{1F512}',
      },
      {
        type: 'heading',
        content: 'Weather on the wall',
        level: 2,
        id: 'weather-on-the-wall',
      },
      {
        type: 'paragraph',
        content:
          'Once your family has set a home town, the wall shows a weather card with the conditions right now, today\u2019s high and low, and the next three days. On a shorter wall it shrinks to a single line so everything else still fits. The night screen shows the three days too, in the same soft colours as the clock.',
      },
      {
        type: 'paragraph',
        content:
          'To choose how much weather this tablet shows, open the wall\u2019s settings and look for <strong>Size on This Wall</strong>: <strong>Large</strong> (now, plus the next 3 days, the default), <strong>Small</strong> (just right now) or <strong>Off</strong>. It is a setting for this tablet only, so a phone or another wall can differ. Setting the home town itself is covered in <a href="/help/features/weather-on-the-wall-and-nook">Show the weather on the beanie wall and in the Nook</a>.',
      },
      {
        type: 'heading',
        content: 'Getting back out',
        level: 2,
        id: 'getting-back-out',
      },
      {
        type: 'paragraph',
        content:
          "Tap the padlock in the corner of the wall. <strong>Unlock editing</strong> lets any grown-up in the family add, rename or remove things with their PIN, and hands the wall back to the children automatically after a couple of quiet minutes, or immediately with <strong>Lock the wall again</strong>. <strong>Start night mode now</strong> dims the screen to a large clock, which you can wake with a touch. <strong>Leave the beanie wall</strong> returns to the full app, and asks for <em>your own</em> PIN rather than any grown-up's, because it resumes your session with everything your account can reach.",
      },
      {
        type: 'paragraph',
        content:
          'Night mode also starts on its own. Between 9 PM and 7 AM, once nobody has touched the wall for 10 minutes, it dims to its night clock, and it wakes again at 7 AM. A touch wakes it any time. To change the hours or the wait, or to turn this off, go to <strong>Settings</strong> → <strong>Beanie Wall</strong>. These settings belong to each device, so a kitchen tablet and a hallway screen can keep different hours.',
      },
      {
        type: 'heading',
        content: 'What next',
        level: 2,
        id: 'what-next',
      },
      {
        type: 'paragraph',
        content:
          'The wall is only as useful as what is on it. If the week looks empty, add your family\'s activities on the <strong>Family Planner</strong>, and set up your children\u2019s chores on <a href="/help/features/the-choreboard">The Choreboard</a> so the Chores view has something to tick. Both have their own guides in this help center.',
      },
    ],
  },
];
