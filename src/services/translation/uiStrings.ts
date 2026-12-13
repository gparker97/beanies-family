/**
 * UI Strings Registry
 *
 * All user-facing text in the application should be defined here.
 *
 * STRING_DEFS is the single source of truth for English. Both plain English (en)
 * and optional beanie-themed overrides (beanie) are defined side by side;
 * UI_STRINGS and BEANIE_STRINGS are derived automatically — no manual duplication.
 *
 * Every string has three values, written in the same edit: `en` and `beanie`
 * here, and its Simplified Chinese value in the sibling module `zh.ts`
 * (`ZH_STRINGS`, typed `Record<UIStringKey, string>`, so a missing or removed zh
 * key fails type-check; a changed English meaning is only caught by editing
 * all three together). Style and glossary: docs/TRANSLATION.md.
 */

type StringEntry = { en: string; beanie?: string };

const STRING_DEFS = {
  // App branding
  'app.name': { en: 'beanies.family' },
  'app.tagline': { en: 'every bean counts' },
  // The single word in `app.tagline` rendered with the brand gradient on the
  // welcome page. Kept separate so the i18n value stays plain text.
  'app.taglineAccent': { en: 'bean' },

  // Global search
  // Blog
  'blog.title': {
    en: 'Welcome to the Beanie Beanstalk!',
    beanie: 'welcome to the beanie beanstalk!',
  },
  'blog.tagline': {
    en: 'The latest beanie news and updates',
    beanie: 'the latest beanie news and updates',
  },
  'blog.featured': { en: 'Featured', beanie: 'featured' },
  'blog.backToAll': { en: 'All Posts', beanie: 'all posts' },
  'blog.newer': { en: 'Newer', beanie: 'newer' },
  'blog.older': { en: 'Older', beanie: 'older' },
  'blog.empty': {
    en: 'No posts yet — the beanstalk is still growing!',
    beanie: 'no posts yet — the beanstalk is still growing!',
  },
  'blog.noPostsInCategory': {
    en: 'No posts in this category yet',
    beanie: 'no posts in this category yet',
  },
  'blog.postNotFound': {
    en: 'This post seems to have wandered off...',
    beanie: 'this post seems to have wandered off...',
  },

  // Global search
  'search.placeholder': { en: 'Search everything...', beanie: 'search your beans...' },
  'search.noResults': { en: 'No results found', beanie: 'no beans found' },
  'search.activities': { en: 'Activities', beanie: 'activities' },
  'search.vacations': { en: 'Travel Plans', beanie: 'beanie trips' },
  'search.todos': { en: 'To-dos', beanie: 'to-dos' },
  'search.accounts': { en: 'Accounts', beanie: 'accounts' },
  'search.transactions': { en: 'Transactions', beanie: 'transactions' },
  'search.goals': { en: 'Goals', beanie: 'goals' },
  'search.assets': { en: 'Assets', beanie: 'assets' },
  'search.members': { en: 'Family Members', beanie: 'beanies' },

  // Common labels
  'common.totalAssets': { en: 'Total Assets', beanie: 'total assets' },
  'common.totalLiabilities': { en: 'Total Liabilities', beanie: 'total liabilities' },
  'common.totalValue': { en: 'Total Value', beanie: 'total value' },
  'common.netAssetValue': { en: 'Net Asset Value', beanie: 'net asset value' },
  'common.appreciation': { en: 'Appreciation', beanie: 'appreciation' },
  'common.depreciation': { en: 'Depreciation', beanie: 'depreciation' },
  'common.assetLoans': { en: 'Asset Loans', beanie: 'asset loans' },
  'common.loanOutstanding': { en: 'Loan Outstanding', beanie: 'loan outstanding' },
  'common.purchaseValue': { en: 'Purchase Value', beanie: 'what you paid' },
  'common.currentValue': { en: 'Current Value', beanie: 'worth today' },
  // Standard "created by + when" drawer footer (see CreatedMeta.vue). Reads as
  // a phrase ("Created by Greg · 21 Apr 2026 at 8:30am") so en uses Sentence case.
  'common.createdBy': { en: 'Created by', beanie: 'created by' },
  'common.purchased': { en: 'Purchased', beanie: 'purchased' },
  'common.save': { en: 'Save', beanie: 'save' },
  'common.beta': { en: 'Beta', beanie: 'beta' },
  'common.cancel': { en: 'Cancel', beanie: 'cancel' },
  'common.delete': { en: 'Delete', beanie: 'delete' },
  'common.saving': { en: 'Saving...', beanie: 'counting beans...' },
  'common.shared': { en: 'Shared', beanie: 'everyone' },
  'common.all': { en: 'All', beanie: 'all' },
  // Pick every member at once (the family picker's Clear / Everyone toggle).
  'common.everyone': { en: 'Everyone', beanie: 'everyone' },
  // The accessible name of the "?" hint badge.
  'common.moreInfo': { en: 'More info', beanie: 'more info' },
  'common.none': { en: 'None', beanie: 'none' },
  'common.whatsThis': { en: "What's this?", beanie: "what's this?" },
  'common.family': { en: 'Family', beanie: 'the pod' },

  // BaseCombobox shared
  'combobox.showingHint': {
    en: 'Showing {visible} of {total} — keep typing to narrow',
    beanie: 'showing {visible} of {total} — keep typing to narrow',
  },

  // Category guess (#152): the category picked from the words typed, shown under the field
  'categoryGuess.pickedFrom': { en: 'Picked from "{word}"', beanie: 'picked from "{word}"' },

  // Modal shared labels
  'modal.selectCategory': { en: 'Select a category', beanie: 'select a category' },
  'modal.selectSubcategory': { en: 'Select a type', beanie: 'select a type' },
  'modal.searchCategories': { en: 'Search categories', beanie: 'search categories' },
  'modal.noCategoryMatch': {
    en: 'No category matches "{query}". Try another word, or clear the search to see them all.',
    beanie: 'no category matches "{query}". try another word, or clear the search to see them all.',
  },
  'modal.selectTime': { en: 'Select a time', beanie: 'select a time' },
  'modal.schedule': { en: 'Schedule', beanie: 'schedule' },
  'modal.recurring': { en: 'Recurring', beanie: 'recurring' },
  'modal.oneOff': { en: 'One-off', beanie: 'one-off' },
  'modal.oneTime': { en: 'One-time', beanie: 'one-time' },
  'modal.whichDays': { en: 'Which Days?', beanie: 'which days?' },
  'modal.howOften': { en: 'How Often?', beanie: 'how often?' },
  'modal.willShowOnCalendar': {
    en: 'Will show on your calendar',
    beanie: 'will show on your calendar',
  },
  'modal.moneyIn': { en: 'Money In', beanie: 'money in' },
  'modal.moneyOut': { en: 'Money Out', beanie: 'money out' },
  'modal.direction': { en: 'Direction', beanie: 'direction' },
  // Transfers (move money between accounts; a credit-card payment is a transfer)
  'transfer.type': { en: 'Transfer', beanie: 'transfer' },
  'transfer.from': { en: 'From', beanie: 'from' },
  'transfer.to': { en: 'To', beanie: 'to' },
  'transfer.selectDestination': {
    en: 'Select destination account...',
    beanie: 'select destination account...',
  },
  'transfer.liabilityHint': {
    en: 'Paying this reduces what you owe on it.',
    beanie: 'paying this reduces what you owe on it.',
  },
  'transfer.youSend': { en: 'You send', beanie: 'you send' },
  'transfer.theyReceive': { en: 'They receive', beanie: 'they receive' },
  'transfer.convertedNote': {
    en: "Converted at today's exchange rate.",
    beanie: "converted at today's exchange rate.",
  },
  'transfer.noRate': {
    en: 'No exchange rate for {from} → {to}. Add one in Settings → Currencies.',
    beanie: 'no exchange rate for {from} → {to}. add one in settings → currencies.',
  },
  'transfer.filter': { en: 'Transfers', beanie: 'transfers' },
  // Account-picker groups + the "owed" prefix shown for liability balances
  'txn.owedLabel': { en: 'owed', beanie: 'owed' },
  'txn.accountGroup.cash': { en: 'Cash & Bank', beanie: 'cash & bank' },
  'txn.accountGroup.cards': { en: 'Credit Cards', beanie: 'credit cards' },
  'txn.accountGroup.investments': { en: 'Investments', beanie: 'investments' },
  'txn.accountGroup.loans': { en: 'Loans', beanie: 'loans' },
  'txn.accountGroup.other': { en: 'Other', beanie: 'other' },
  'modal.includeInNetWorth': { en: 'Include in Net Worth', beanie: 'include in net worth' },
  'modal.includeInNetWorthDesc': {
    en: 'Count this towards your family net worth',
    beanie: 'count this towards your family net worth',
  },
  'modal.linkToActivity': { en: 'Link to Activity', beanie: 'link to activity' },
  'modal.selectActivity': { en: 'Select an activity...', beanie: 'select an activity...' },
  'modal.noMoreActivities': { en: 'No activities yet', beanie: 'no activities yet' },
  'modal.parentBean': { en: 'Parent Bean', beanie: 'parent bean' },
  'modal.littleBean': { en: 'Little Bean', beanie: 'little bean' },
  'modal.bigBean': { en: 'Big Bean', beanie: 'big bean' },
  'modal.petBean': { en: 'Pet Bean', beanie: 'pet bean' },
  'modal.addPet': { en: 'Add Pet', beanie: 'add pet' },
  'modal.editPet': { en: 'Edit Pet', beanie: 'edit pet' },
  'modal.savePet': { en: 'Save Pet', beanie: 'save pet' },
  'modal.addPetToPod': { en: 'Add to Family', beanie: 'add to pod' },
  'modal.petHint': {
    en: "Pets are part of your pod, but don't ask them to sign in — they're notoriously bad at using computers.",
    beanie:
      "pets are part of your pod, but don't ask them to sign in — they're notoriously bad at using computers.",
  },
  'modal.addToPod': { en: 'Add to Family', beanie: 'add to pod' },
  'modal.welcomeToPod': { en: 'Welcome to the family!', beanie: 'welcome to the pod!' },
  'modal.moreDetails': { en: 'More Details', beanie: 'more details' },
  'modal.whatsTheActivity': { en: "What's the activity?", beanie: "what's the activity?" },
  'modal.whatNeedsDoing': { en: 'What needs doing?', beanie: 'what needs doing?' },
  'modal.costPerSession': { en: 'Cost', beanie: 'cost' },
  'modal.whosGoing': { en: 'Who?', beanie: 'who?' },
  'modal.time': { en: 'Time', beanie: 'time' },
  'modal.startTime': { en: 'Start Time', beanie: 'start time' },
  'modal.endTime': { en: 'End Time', beanie: 'end time' },
  'modal.addActivity': { en: 'Add Activity', beanie: 'add activity' },
  'modal.saveActivity': { en: 'Save Activity', beanie: 'save activity' },
  'modal.addTask': { en: 'Add Task', beanie: 'add task' },
  'modal.addToCalendar': { en: 'Add to Calendar', beanie: 'add to calendar' },
  'modal.saveTask': { en: 'Save Task', beanie: 'save task' },
  'modal.toSave': { en: 'to save', beanie: 'to save' },
  'modal.addAccount': { en: 'Add Account', beanie: 'add account' },
  'modal.saveAccount': { en: 'Save Account', beanie: 'save account' },
  'modal.addTransaction': { en: 'Add Transaction', beanie: 'add transaction' },
  'modal.saveTransaction': { en: 'Save Transaction', beanie: 'save transaction' },
  'modal.addGoal': { en: 'Add Goal', beanie: 'plant a goal' },
  'modal.saveGoal': { en: 'Save Goal', beanie: 'save goal' },
  'modal.addAsset': { en: 'Add Asset', beanie: 'add asset' },
  'modal.saveAsset': { en: 'Save Asset', beanie: 'save asset' },
  'modal.addMember': { en: 'Add Member', beanie: 'add a bean' },
  'modal.saveMember': { en: 'Save Member', beanie: 'save member' },
  'modal.accountName': { en: 'Account Name', beanie: 'account name' },
  'modal.accountType': { en: 'Account Type', beanie: 'account type' },
  'modal.balance': { en: 'Current Balance', beanie: 'current balance' },
  'modal.owner': { en: 'Owner', beanie: 'owner' },
  'modal.goalName': { en: 'Goal Name', beanie: 'goal name' },
  'modal.targetAmount': { en: 'Target Amount', beanie: 'target amount' },
  'modal.currentAmount': { en: 'Current Amount', beanie: 'current amount' },
  'modal.remainingAmount': { en: 'Remaining Amount', beanie: 'remaining amount' },
  'modal.priority': { en: 'Priority', beanie: 'priority' },
  'modal.deadline': { en: 'Deadline', beanie: 'deadline' },
  'modal.memberName': { en: 'Name', beanie: 'name' },
  'modal.role': { en: 'Role', beanie: 'role' },
  'modal.birthday': { en: 'Birthday', beanie: 'birthday' },
  'modal.profileColor': { en: 'Profile Color', beanie: 'profile color' },

  // Status labels
  'status.active': { en: 'Active', beanie: 'active' },
  'status.inactive': { en: 'Inactive', beanie: 'resting' },
  'status.excluded': { en: 'Excluded', beanie: 'excluded' },
  'status.paused': { en: 'Paused', beanie: 'snoozing' },
  'status.recurring': { en: 'Recurring', beanie: 'recurring' },
  'status.completed': { en: 'Completed', beanie: 'done!' },
  'status.overdue': { en: 'Overdue', beanie: 'overdue' },

  // Navigation
  'nav.dashboard': { en: 'Financial Dashboard', beanie: 'finance corner' },
  'nav.accounts': { en: 'Accounts', beanie: 'accounts' },
  'nav.transactions': { en: 'Transactions', beanie: 'transactions' },
  'nav.assets': { en: 'Assets', beanie: 'assets' },
  'nav.goals': { en: 'Goals', beanie: 'goals' },
  'nav.reports': { en: 'Reports', beanie: 'reports' },
  'nav.forecast': { en: 'Forecast', beanie: 'finance forecast' },
  'nav.family': { en: 'Family Hub', beanie: 'my family' },
  'nav.pod': { en: 'The Pod', beanie: 'the pod' },
  'nav.pod.meetBeans': { en: 'Meet the Beans', beanie: 'meet the beans' },
  'nav.pod.scrapbook': { en: 'Family Scrapbook', beanie: 'family scrapbook' },
  'nav.pod.milestones': { en: 'Family Milestones', beanie: 'family milestones' },
  'nav.pod.cookbook': { en: 'Family Cookbook', beanie: 'family cookbook' },
  'nav.pod.safety': { en: 'Care & Safety', beanie: 'care & safety' },
  'nav.pod.contacts': { en: 'Emergency Contacts', beanie: 'emergency contacts' },
  'bean.detail.title': { en: 'Bean Detail', beanie: 'meet this bean' },
  'bean.backToPod': { en: 'Back to the Pod', beanie: 'back to the pod' },
  'bean.tab.overview': { en: 'Overview', beanie: 'overview' },
  'bean.tab.favorites': { en: 'Favorites', beanie: 'favorites' },
  'bean.tab.sayings': { en: 'Sayings', beanie: 'sayings' },
  'bean.tab.allergies': { en: 'Allergies', beanie: 'allergies' },
  'bean.tab.medications': { en: 'Medications', beanie: 'medications' },
  'bean.tab.notes': { en: 'Notes', beanie: 'notes' },
  'bean.hero.birthday': { en: 'Birthday', beanie: 'birthday' },
  'bean.hero.role.parent': { en: 'Adult', beanie: 'parent bean' },
  'bean.hero.role.child': { en: 'Child', beanie: 'little bean' },
  // The member permissions card (MemberPermissionsCard), shared by the edit-member form and
  // the bean's own page. It decides what a person in the family can see and change, so the
  // beanie values keep the real nouns (finances, family members, who owns what) and only
  // drop case; `memberPermissions.` is on the important-surface list in uiStrings.test.ts.
  'memberPermissions.title': {
    en: 'What {name} Can See and Do',
    beanie: 'what {name} can see and do',
  },
  // A new bean before their name is typed.
  'memberPermissions.titleUnnamed': {
    en: 'What They Can See and Do',
    beanie: 'what they can see and do',
  },
  'memberPermissions.subtitle.form': {
    en: 'You can change these any time.',
    beanie: 'you can change these any time.',
  },
  'memberPermissions.subtitle.panel': {
    en: 'Only pod managers see this card. Each switch saves as soon as you tap it.',
    beanie: 'only pod managers see this card. each switch saves as soon as you tap it.',
  },
  'memberPermissions.whoOwnsWhat.title': {
    en: 'See Who Owns What',
    beanie: 'see who owns what',
  },
  'memberPermissions.whoOwnsWhat.desc': {
    en: "The family's responsibility cards.",
    beanie: "the family's responsibility cards.",
  },
  'memberPermissions.finances.title': {
    en: 'See and Edit Finances',
    beanie: 'see and edit finances',
  },
  'memberPermissions.finances.desc': {
    en: 'Accounts, budgets, transactions and goals.',
    beanie: 'accounts, budgets, transactions and goals.',
  },
  'memberPermissions.activities.title': {
    en: 'Edit Activities and Plans',
    beanie: 'edit activities and plans',
  },
  'memberPermissions.activities.desc': {
    en: 'Add and change things on the family calendar.',
    beanie: 'add and change things on the family calendar.',
  },
  'memberPermissions.managePod.title': {
    en: 'Manage Family Members',
    beanie: 'manage family members',
  },
  'memberPermissions.managePod.desc': {
    en: 'Add, edit and invite beans. Turns on everything above.',
    beanie: 'add, edit and invite beans. turns on everything above.',
  },
  // Shown under "See Who Owns What" while it is on for a child. Two keys so the lead word can
  // be styled as an accent; the body continues the lead's sentence, hence its lowercase start.
  'memberPermissions.headsUp.lead': { en: 'Heads up:', beanie: 'heads up:' },
  'memberPermissions.headsUp.body': {
    en: 'some cards mention things like the tooth fairy and holiday gifts.',
    beanie: 'some cards mention things like the tooth fairy and holiday gifts.',
  },
  'memberPermissions.saved': { en: 'Permissions saved', beanie: 'permissions saved' },
  // Bean Detail → "Account access" panel — admin-only recovery surface.
  // Shown when the viewing admin can reset the bean's password (not self,
  // not owner, not pet, member has joined).
  'bean.account.title': { en: 'Account Access', beanie: 'account access' },
  'bean.account.description': {
    en: "{name} signs in with their 6-digit PIN. If they've forgotten it (or never had one), you can set a new PIN here and share it with them.",
    beanie:
      "{name} signs in with their 6-digit pin. if they've forgotten it (or never had one), set a new one here and share it.",
  },
  // ⚠️ Deliberately plain. This copy used to explain the MECHANISM — "is marked as
  // joined, so you cannot send them a new invite… if they never actually got in, or they
  // lost the link part way through" — which is the internal state model, not a thing the
  // reader needs or asked about. Someone on this screen has one question: how do I get
  // them another invite. Answer that and stop. (greg, 2026-09-17.)
  'bean.unclaim.title': {
    en: 'Resend Invite',
    beanie: 'resend invite',
  },
  'bean.unclaim.description': {
    en: 'Clears the existing invite link for {name} and lets you send a new one.',
    beanie: 'clears the existing invite link for {name} and lets you send a new one.',
  },
  'bean.unclaim.button': {
    en: 'Resend Invite',
    beanie: 'resend invite',
  },
  'bean.unclaim.confirm.title': {
    en: 'Resend invite?',
    beanie: 'resend invite?',
  },
  // The one consequence worth keeping: their PIN stops working, and their data does not
  // go anywhere. Everything else was mechanism.
  'bean.unclaim.confirm.message': {
    en: 'This clears the existing invite link and their PIN, so you can send a new invite. They keep their beans, photos and history.',
    beanie:
      'this clears the existing invite link and their pin, so you can send a new invite. they keep their beans, photos and history.',
  },
  'bean.unclaim.confirm.action': {
    en: 'Resend Invite',
    beanie: 'resend invite',
  },
  'bean.unclaim.done': {
    en: 'Done. You can send {name} a new invite now.',
    beanie: 'done. you can send {name} a new invite now.',
  },
  'bean.unclaim.failed': {
    en: 'That did not work. Try again in a moment.',
    beanie: 'that did not work. try again in a moment.',
  },
  'bean.account.resetButton': { en: "Reset {name}'s PIN", beanie: "reset {name}'s pin" },
  'bean.notFound.title': { en: "We can't find this member", beanie: "can't find this bean" },
  'bean.notFound.body': {
    en: "This member isn't in your pod (or has been removed).",
    beanie: "this bean isn't in your pod",
  },
  'bean.overview.comingSoon': {
    en: 'More details about this member land here soon.',
    beanie: 'more details about this bean land here soon',
  },
  'bean.overview.favorites.empty': {
    en: 'No favorites yet',
    beanie: 'no favorites yet',
  },
  'bean.overview.sayings.empty': {
    en: 'No sayings yet',
    beanie: 'no sayings yet',
  },
  'bean.overview.notes.empty': {
    en: 'No notes yet',
    beanie: 'no notes yet',
  },
  'bean.overview.allergies.empty': {
    en: 'No allergies on file',
    beanie: 'no allergies on file',
  },
  'bean.overview.medications.empty': {
    en: 'No medications on file',
    beanie: 'no medications on file',
  },
  'bean.overview.milestones.empty': {
    en: 'No milestones yet',
    beanie: 'no milestones yet',
  },
  'bean.overview.viewAll': { en: 'View all →', beanie: 'view all →' },
  'bean.overview.about': { en: 'About', beanie: 'about' },
  'bean.stats.favorites': { en: 'favorites', beanie: 'favorites' },
  'bean.stats.sayings': { en: 'sayings', beanie: 'sayings' },
  'bean.stats.notes': { en: 'notes', beanie: 'notes' },
  'bean.stats.age': { en: 'years old', beanie: 'years old' },
  'bean.hero.edit': { en: 'Edit', beanie: 'edit' },
  'bean.hero.addSomething': { en: 'Add Something', beanie: 'add something' },
  'bean.hero.invite': { en: 'Invite {name}', beanie: 'invite {name}' },
  'bean.hero.add.favorite': { en: '💝 Favorite', beanie: '💝 favorite' },
  'bean.hero.add.saying': { en: '💬 Saying', beanie: '💬 saying' },
  'bean.hero.add.milestone': { en: '🌟 Milestone', beanie: '🌟 milestone' },
  'bean.hero.add.note': { en: '📝 Note', beanie: '📝 note' },
  'bean.hero.add.allergy': { en: '⚠️ Allergy', beanie: '⚠️ allergy' },
  'bean.hero.add.medication': { en: '💊 Medication', beanie: '💊 medication' },
  'bean.about.role': { en: 'Role', beanie: 'role' },
  'bean.about.birthday': { en: 'Birthday', beanie: 'birthday' },
  'bean.about.joined': { en: 'Joined The Pod', beanie: 'joined the pod' },
  'bean.about.ageOnly': { en: 'age {age}', beanie: 'age {age}' },
  'bean.about.joinedAgo.day': { en: '{n} day ago', beanie: '{n} day ago' },
  'bean.about.joinedAgo.days': { en: '{n} days ago', beanie: '{n} days ago' },
  'bean.about.joinedAgo.week': { en: '{n} week ago', beanie: '{n} week ago' },
  'bean.about.joinedAgo.weeks': { en: '{n} weeks ago', beanie: '{n} weeks ago' },
  'bean.about.joinedAgo.month': { en: '{n} month ago', beanie: '{n} month ago' },
  'bean.about.joinedAgo.months': { en: '{n} months ago', beanie: '{n} months ago' },
  'bean.about.joinedAgo.year': { en: '{n} year ago', beanie: '{n} year ago' },
  'bean.about.joinedAgo.years': { en: '{n} years ago', beanie: '{n} years ago' },
  // Favorites
  'favorites.addTitle': { en: 'Add a Favorite', beanie: 'add a favorite' },
  'favorites.editTitle': { en: 'Edit Favorite', beanie: 'edit favorite' },
  'favorites.addTile': { en: 'Add favorite', beanie: 'add favorite' },
  'favorites.field.category': { en: 'Category', beanie: 'category' },
  'favorites.field.name': { en: 'Name', beanie: 'name' },
  'favorites.field.description': { en: 'Why it matters', beanie: 'why it matters' },
  'favorites.placeholder.name': {
    en: 'e.g. Spaghetti carbonara',
    beanie: 'e.g. spaghetti carbonara',
  },
  'favorites.placeholder.description': {
    en: 'A short note — optional',
    beanie: 'a short note — optional',
  },
  'favorites.category.food': { en: 'Food', beanie: 'food' },
  'favorites.category.place': { en: 'Place', beanie: 'place' },
  'favorites.category.book': { en: 'Book', beanie: 'book' },
  'favorites.category.song': { en: 'Song', beanie: 'song' },
  'favorites.category.toy': { en: 'Toy', beanie: 'toy' },
  'favorites.category.other': { en: 'Other', beanie: 'other' },
  'favorites.empty': {
    en: 'No favorites for this member yet',
    beanie: 'no favorites for this bean yet',
  },
  'favorites.emptyCTA': { en: 'Add the first one', beanie: 'add the first one' },
  'favorites.deleteConfirm.title': {
    en: 'Delete this favorite?',
    beanie: 'delete this favorite?',
  },
  'favorites.deleteConfirm.body': {
    en: 'You can always add it again later.',
    beanie: 'you can always add it again later',
  },
  // Sayings
  'sayings.addTitle': { en: 'Add a Saying', beanie: 'add a saying' },
  'sayings.editTitle': { en: 'Edit Saying', beanie: 'edit saying' },
  'sayings.addTile': { en: 'Add saying', beanie: 'add saying' },
  'sayings.field.words': { en: 'What they said', beanie: 'what they said' },
  'sayings.field.saidOn': { en: 'Date', beanie: 'date' },
  'sayings.field.place': { en: 'Place', beanie: 'place' },
  'sayings.field.context': { en: 'Context', beanie: 'context' },
  'sayings.placeholder.words': {
    en: 'e.g. "I\'m the captain now"',
    beanie: 'e.g. "i\'m the captain now"',
  },
  'sayings.placeholder.place': { en: 'e.g. kitchen', beanie: 'e.g. kitchen' },
  'sayings.placeholder.context': {
    en: 'What led up to it — optional',
    beanie: 'what led up to it — optional',
  },
  'sayings.empty': {
    en: 'No sayings saved for this member yet',
    beanie: 'no sayings saved for this bean yet',
  },
  'sayings.emptyCTA': { en: 'Add the first one', beanie: 'add the first one' },
  'sayings.deleteConfirm.title': { en: 'Delete this saying?', beanie: 'delete this saying?' },
  'sayings.deleteConfirm.body': {
    en: "This can't be undone — the quote will be removed.",
    beanie: "this can't be undone — the quote will be removed",
  },
  // Member notes
  'memberNotes.addTitle': { en: 'Add a Note', beanie: 'add a note' },
  'memberNotes.editTitle': { en: 'Edit Note', beanie: 'edit note' },
  'memberNotes.addTile': { en: 'Add note', beanie: 'add note' },
  'memberNotes.field.title': { en: 'Title', beanie: 'title' },
  'memberNotes.field.body': { en: 'Note', beanie: 'note' },
  'memberNotes.placeholder.title': {
    en: 'e.g. Bedtime routine',
    beanie: 'e.g. bedtime routine',
  },
  'memberNotes.placeholder.body': {
    en: 'Anything worth remembering',
    beanie: 'anything worth remembering',
  },
  'memberNotes.empty': {
    en: 'No notes for this member yet',
    beanie: 'no notes for this bean yet',
  },
  'memberNotes.emptyCTA': { en: 'Add the first one', beanie: 'add the first one' },
  'memberNotes.deleteConfirm.title': { en: 'Delete this note?', beanie: 'delete this note?' },
  'memberNotes.deleteConfirm.body': {
    en: "This can't be undone.",
    beanie: "this can't be undone",
  },
  // Allergies
  'allergies.addTitle': { en: 'Add an Allergy', beanie: 'add an allergy' },
  'allergies.editTitle': { en: 'Edit Allergy', beanie: 'edit allergy' },
  'allergies.addTile': { en: 'Add allergy', beanie: 'add allergy' },
  'allergies.field.name': { en: 'What they are allergic to', beanie: 'what they are allergic to' },
  'allergies.field.type': { en: 'Type', beanie: 'type' },
  'allergies.field.severity': { en: 'Severity', beanie: 'severity' },
  'allergies.field.avoidList': { en: 'Things to avoid', beanie: 'things to avoid' },
  'allergies.field.reaction': { en: 'Reaction', beanie: 'reaction' },
  'allergies.field.emergencyResponse': {
    en: 'Emergency response',
    beanie: 'emergency response',
  },
  'allergies.field.diagnosedBy': { en: 'Diagnosed by', beanie: 'diagnosed by' },
  'allergies.field.reviewedOn': { en: 'Last reviewed', beanie: 'last reviewed' },
  'allergies.placeholder.name': { en: 'e.g. Peanuts', beanie: 'e.g. peanuts' },
  'allergies.placeholder.avoidList': {
    en: 'Specific foods, ingredients, etc.',
    beanie: 'specific foods, ingredients, etc.',
  },
  'allergies.placeholder.reaction': {
    en: 'e.g. Hives, swelling',
    beanie: 'e.g. hives, swelling',
  },
  'allergies.placeholder.emergencyResponse': {
    en: 'e.g. Use EpiPen, call 911',
    beanie: 'e.g. use epipen, call 911',
  },
  'allergies.placeholder.diagnosedBy': {
    en: 'e.g. Dr. Chen, pediatrician',
    beanie: 'e.g. dr. chen, pediatrician',
  },
  'allergies.type.food': { en: 'Food', beanie: 'food' },
  'allergies.type.medication': { en: 'Medication', beanie: 'medication' },
  'allergies.type.environmental': { en: 'Environmental', beanie: 'environmental' },
  'allergies.type.contact': { en: 'Contact', beanie: 'contact' },
  'allergies.type.insect': { en: 'Insect', beanie: 'insect' },
  'allergies.severity.severe': { en: 'Severe', beanie: 'severe' },
  'allergies.severity.moderate': { en: 'Moderate', beanie: 'moderate' },
  'allergies.severity.mild': { en: 'Mild', beanie: 'mild' },
  'allergies.empty': {
    en: 'No allergies on file for this member',
    beanie: 'no allergies on file for this bean',
  },
  'allergies.emptyCTA': { en: 'Add the first one', beanie: 'add the first one' },
  'allergies.deleteConfirm.title': { en: 'Delete this allergy?', beanie: 'delete this allergy?' },
  'allergies.deleteConfirm.body': {
    en: 'Safety info — deleting this removes it from the Care & Safety page too.',
    beanie: 'safety info — deletes from care & safety page too',
  },
  // Medications
  'medications.addTitle': { en: 'Add a Medication', beanie: 'add a medication' },
  'medications.editTitle': { en: 'Edit Medication', beanie: 'edit medication' },
  'medications.addTile': { en: 'Add medication', beanie: 'add medication' },
  'medications.field.name': { en: 'Name', beanie: 'name' },
  'medications.field.dose': { en: 'Dose', beanie: 'dose' },
  'medications.field.frequency': { en: 'Frequency', beanie: 'frequency' },
  'medications.field.dosesPerDay': {
    en: 'How often each day?',
    beanie: 'how often each day?',
  },
  'medications.dosesOption.once': { en: 'Once', beanie: 'once' },
  'medications.dosesOption.twice': { en: 'Twice', beanie: 'twice' },
  'medications.dosesOption.three': { en: '3×', beanie: '3×' },
  'medications.dosesOption.four': { en: '4×', beanie: '4×' },
  'medications.dosesOption.other': { en: 'Other / as needed', beanie: 'other / as needed' },
  'medications.frequencyAuto.onceDaily': { en: 'once daily', beanie: 'once daily' },
  'medications.frequencyAuto.twiceDaily': { en: 'twice daily', beanie: 'twice daily' },
  'medications.frequencyAuto.threeDaily': { en: '3 times daily', beanie: '3 times daily' },
  'medications.frequencyAuto.fourDaily': { en: '4 times daily', beanie: '4 times daily' },
  'medications.willDisplayAs': { en: 'Will display as:', beanie: 'will display as:' },
  'medications.frequencyDescribe': {
    en: 'Describe the schedule',
    beanie: 'describe the schedule',
  },
  'medications.field.startDate': { en: 'Start date', beanie: 'start date' },
  'medications.field.endDate': { en: 'End date', beanie: 'end date' },
  'medications.field.schedule': { en: 'Schedule', beanie: 'schedule' },
  'medications.schedule.ongoing': { en: 'Ongoing', beanie: 'ongoing' },
  'medications.schedule.hasEndDate': { en: 'Has an End Date', beanie: 'has an end date' },
  'medications.schedule.ongoingHint': {
    en: 'No end date — this stays on the active list until you remove it.',
    beanie: 'no end date — this stays on the active list until you remove it.',
  },
  'medications.field.notes': { en: 'Notes', beanie: 'notes' },
  'medications.field.photo': { en: 'Bottle photo', beanie: 'bottle photo' },
  'medications.placeholder.name': {
    en: 'e.g. Amoxicillin',
    beanie: 'e.g. amoxicillin',
  },
  'medications.placeholder.dose': {
    en: 'e.g. 5 ml, 1 tablet',
    beanie: 'e.g. 5 ml, 1 tablet',
  },
  'medications.placeholder.frequency': {
    en: 'e.g. 3 times a day',
    beanie: 'e.g. 3 times a day',
  },
  'medications.placeholder.notes': {
    en: 'Take with food, etc.',
    beanie: 'take with food, etc.',
  },
  'medications.empty': {
    en: 'No medications on file for this member',
    beanie: 'no medications on file for this bean',
  },
  'medications.emptyCTA': { en: 'Add the first one', beanie: 'add the first one' },
  'medications.active': { en: 'Active', beanie: 'active' },
  'medications.ended': { en: 'Ended', beanie: 'ended' },
  'medications.endedSection.title': {
    en: 'Ended medications',
    beanie: 'ended medications',
  },
  'medications.deleteConfirm.title': {
    en: 'Delete this medication?',
    beanie: 'delete this medication?',
  },
  'medications.deleteConfirm.body': {
    en: 'All dose history for this medication will also be removed. The bottle photo will be cleaned up after 24 hours.',
    beanie:
      'all dose history for this medication will also be removed. the bottle photo will be cleaned up after 24 hours',
  },
  // ── Milestones ───────────────────────────────────────────────────────────
  // Big-moment captures: lost a tooth, first day of school, graduation,
  // wedding, new home, etc. Per-bean by default with a family-wide toggle.
  // Voice: warm, simple. Beanie variants are all lowercase.
  'milestone.tab.label': { en: 'Milestones', beanie: 'milestones' },
  'milestone.addTile': { en: 'Add a milestone', beanie: 'add a milestone' },
  'milestone.empty': {
    en: 'No big moments yet',
    beanie: 'no big moments yet',
  },
  'milestone.emptyCTA': { en: 'Capture the first one', beanie: 'capture the first one' },
  'milestone.addTitle': { en: 'Add Milestone', beanie: 'add milestone' },
  'milestone.editTitle': { en: 'Edit Milestone', beanie: 'edit milestone' },
  'milestone.field.for': { en: 'For', beanie: 'for' },
  'milestone.field.milestone': { en: 'Milestone', beanie: 'milestone' },
  'milestone.field.title': { en: 'Title', beanie: 'title' },
  'milestone.field.date': { en: 'Date', beanie: 'date' },
  'milestone.field.description': { en: 'Description', beanie: 'description' },
  'milestone.field.photos': { en: 'Photos & Files', beanie: 'photos & files' },
  'milestone.placeholder.title': {
    en: 'A few words to remember it by',
    beanie: 'a few words to remember it by',
  },
  'milestone.placeholder.description': {
    en: 'Anything else worth remembering...',
    beanie: 'anything else worth remembering...',
  },
  'milestone.familyPill': { en: 'Family', beanie: 'family' },
  'milestone.familyChip': { en: 'Family', beanie: 'family' },
  'milestone.unknownBean': { en: 'Unknown member', beanie: 'unknown bean' },
  'milestone.addPhotos': { en: 'Add photos or files', beanie: 'add photos or files' },
  'milestone.addPhotosHint': {
    en: 'Pick a member first, then add photos or files any time.',
    beanie: 'pick a bean first, then add photos or files any time.',
  },
  'milestone.group.firsts': { en: 'Firsts', beanie: 'firsts' },
  'milestone.group.achievements': { en: 'Achievements', beanie: 'achievements' },
  'milestone.group.family': { en: 'Family Events', beanie: 'family events' },
  'milestone.group.celebrations': { en: 'Celebrations', beanie: 'celebrations' },
  'milestone.invalidDate': {
    en: 'Please pick a valid date',
    beanie: 'please pick a valid date',
  },
  'milestone.deleteConfirm.title': {
    en: 'Delete this milestone?',
    beanie: 'delete this milestone?',
  },
  'milestone.deleteConfirm.body': {
    en: 'This will be removed from the timeline and the scrapbook. Photos will be cleaned up after 24 hours.',
    beanie:
      'this will be removed from the timeline and the scrapbook. photos will be cleaned up after 24 hours',
  },
  // ── Milestone categories ────────────────────────────────────────────────
  'milestone.cat.birthday': { en: 'Birthday', beanie: 'birthday' },
  'milestone.cat.lostTooth': { en: 'Lost a Tooth', beanie: 'lost a tooth' },
  'milestone.cat.firstWord': { en: 'First Word', beanie: 'first word' },
  'milestone.cat.firstStep': { en: 'First Step', beanie: 'first step' },
  'milestone.cat.firstDaySchool': { en: 'First Day of School', beanie: 'first day of school' },
  'milestone.cat.graduation': { en: 'Graduation', beanie: 'graduation' },
  'milestone.cat.bigTest': { en: 'Big Test', beanie: 'big test' },
  'milestone.cat.recital': { en: 'Recital', beanie: 'recital' },
  'milestone.cat.bigWin': { en: 'Big Win', beanie: 'big win' },
  'milestone.cat.newHome': { en: 'New Home', beanie: 'new home' },
  'milestone.cat.newJob': { en: 'New Job', beanie: 'new job' },
  'milestone.cat.newPet': { en: 'New Pet', beanie: 'new pet' },
  'milestone.cat.newLittleBean': { en: 'New Little Bean', beanie: 'new little bean' },
  'milestone.cat.wedding': { en: 'Wedding Day', beanie: 'wedding day' },
  'milestone.cat.anniversary': { en: 'Anniversary', beanie: 'anniversary' },
  'milestone.cat.bigTrip': { en: 'Big Trip', beanie: 'big trip' },
  'milestone.cat.license': { en: 'License', beanie: 'license' },
  'milestone.cat.custom': { en: 'Custom Milestone', beanie: 'custom milestone' },
  // ── Milestones page (cross-family chronological view) ───────────────────
  'milestones.pageTitle': { en: 'Milestones', beanie: 'milestones' },
  'milestones.pageSubtitle': {
    en: 'Big moments, year by year',
    beanie: 'big moments, year by year',
  },
  'milestones.empty': {
    en: 'No big moments yet',
    beanie: 'no big moments yet',
  },
  'milestones.emptyHint': {
    en: 'Tap + to capture the first one.',
    beanie: 'tap + to capture the first one.',
  },
  'milestones.filter.beans': { en: 'Beans', beanie: 'beans' },
  'milestones.filter.categories': { en: 'Categories', beanie: 'categories' },
  'milestones.filter.includeFamilyWide': {
    en: 'Include family-wide moments',
    beanie: 'include family-wide moments',
  },
  'milestones.filter.allBeans': { en: 'All beans', beanie: 'all beans' },
  'milestones.filter.allCategories': { en: 'All categories', beanie: 'all categories' },
  'milestones.add': { en: 'Add a milestone', beanie: 'add a milestone' },
  // ── Quick-add (FAB) wiring ──────────────────────────────────────────────
  'quickAdd.milestone.label': { en: 'Milestone', beanie: 'milestone' },
  'quickAdd.milestone.hint': {
    en: 'Capture a big moment',
    beanie: 'capture a big moment',
  },
  // ── Errors ─────────────────────────────────────────────────────────────
  'error.milestoneSaveFailed': {
    en: "Couldn't save your milestone",
    beanie: "couldn't save your milestone",
  },
  'error.milestoneSaveFailedHelp': {
    en: 'Check your connection and try again. Support has been notified.',
    beanie: 'check your connection and try again. support has been notified.',
  },
  // ── Scrapbook chip filter ──────────────────────────────────────────────
  'scrapbook.chip.milestones': { en: 'Milestones', beanie: 'milestones' },
  'scrapbook.add': { en: 'Add to scrapbook', beanie: 'add to scrapbook' },
  // ── Scrapbook spreads (v3 redesign — tabbed scrapbook of spreads) ──────
  'scrapbook.spine.everyone': { en: 'Everyone', beanie: 'everyone' },
  'scrapbook.everyone.title': {
    en: 'Our family scrapbook',
    beanie: 'our family scrapbook',
  },
  'scrapbook.everyone.familyMoments': {
    en: 'Family moments',
    beanie: 'family moments',
  },
  'scrapbook.everyone.lately': {
    en: "What's happening lately",
    beanie: "what's happening lately",
  },
  'scrapbook.everyone.openBeanPage': {
    en: "Open {name}'s scrapbook page",
    beanie: "open {name}'s scrapbook page",
  },
  'scrapbook.everyone.empty': {
    en: 'no scraps yet — tap + to add the first one',
    beanie: 'no scraps yet — tap + to add the first one',
  },
  'scrapbook.bean.empty': {
    en: 'no scraps yet for {name} — tap + to start',
    beanie: 'no scraps yet for {name} — tap + to start',
  },
  'scrapbook.bean.subtitle.age': { en: 'age {age}', beanie: 'age {age}' },
  'scrapbook.bean.subtitle.joined': { en: 'joined {year}', beanie: 'joined {year}' },
  'scrapbook.bean.subtitle.both': {
    en: 'age {age} · joined {year}',
    beanie: 'age {age} · joined {year}',
  },
  'scrapbook.section.sayings': { en: 'Things they say', beanie: 'things they say' },
  'scrapbook.section.favorites': { en: 'Favorites', beanie: 'favorites' },
  'scrapbook.section.milestones': { en: 'Big moments', beanie: 'big moments' },
  'scrapbook.section.notes': { en: 'About them', beanie: 'about them' },
  'scrapbook.seeAll': { en: 'see all →', beanie: 'see all →' },
  'scrapbook.timeline.beans': { en: 'Whose Memories', beanie: 'whose memories' },
  'scrapbook.timeline.jump': { en: 'Jump to a Month', beanie: 'jump to a month' },
  // ── Medication administration log ────────────────────────────────────────
  // Log-entry creation, undo, confirmation, and delete strings.
  // Brand voice: friendly + factual. Heritage Orange for the confirm variant,
  // never Alert Red.
  'medicationLog.giveDose': {
    en: 'Log a dose',
    beanie: 'log a dose',
  },
  'medicationLog.doseLogged': {
    en: 'Dose logged',
    beanie: 'dose logged',
  },
  'medicationLog.undo': { en: 'Undo', beanie: 'undo' },
  'medicationLog.modalTitlePrefix': {
    en: 'Log a dose of',
    beanie: 'log a dose of',
  },
  'medicationLog.confirmLogDose': {
    en: 'Log dose',
    beanie: 'log dose',
  },
  'medicationLog.givenTodayHeader': {
    en: 'Given today',
    beanie: 'given today',
  },
  'medicationLog.noneYetToday': {
    en: 'No doses logged today yet.',
    beanie: 'no doses logged today yet.',
  },
  'medicationLog.whenHeader': {
    en: 'When was this dose given?',
    beanie: 'when was this dose given?',
  },
  'medicationLog.dateFieldLabel': { en: 'Date', beanie: 'date' },
  'medicationLog.timeFieldLabel': { en: 'Time', beanie: 'time' },
  'medicationLog.now': { en: 'Now', beanie: 'now' },
  'medicationLog.errors.futureNotAllowed': {
    en: "You can't log a dose in the future.",
    beanie: "you can't log a dose in the future.",
  },
  'medicationLog.recentHeader': {
    en: 'Recent doses',
    beanie: 'recent doses',
  },
  'medicationLog.empty': {
    en: 'No doses logged yet.',
    beanie: 'no doses logged yet.',
  },
  'medicationLog.lastDosePrefix': {
    en: 'last dose:',
    beanie: 'last dose:',
  },
  'medicationLog.lastDoseNever': {
    en: 'no doses logged yet',
    beanie: 'no doses logged yet',
  },
  'medicationLog.dose': { en: 'dose', beanie: 'dose' },
  'medicationLog.doses': { en: 'doses', beanie: 'doses' },
  'medicationLog.dosesTodaySuffix': {
    en: 'today',
    beanie: 'today',
  },
  'medicationLog.viewAll': {
    en: 'View all',
    beanie: 'view all',
  },
  'medicationLog.showLess': {
    en: 'Show less',
    beanie: 'show less',
  },
  'medicationLog.deleteConfirm.title': {
    en: 'Remove this entry?',
    beanie: 'remove this entry?',
  },
  'medicationLog.deleteConfirm.body': {
    en: "This dose will be removed from the log. This can't be undone.",
    beanie: "this dose will be removed from the log. this can't be undone.",
  },
  'medicationLog.medDeleted': {
    en: 'This medication was removed.',
    beanie: 'this medication was removed.',
  },
  'medicationLog.errors.noCurrentMember': {
    en: 'Pick a member to continue',
    beanie: 'pick a member to continue',
  },
  'medicationLog.errors.noCurrentMember.detail': {
    en: 'Sign in as the family member giving the dose so we know who to credit.',
    beanie: 'sign in as the member giving the dose so we know who to credit.',
  },
  'medicationLog.someone': { en: 'someone', beanie: 'someone' },
  // Over-limit copy. Heritage Orange, informative — never alarming. `{over}`,
  // `{limit}`, `{count}`, `{name}` are interpolated via `.replace()` in the
  // component (the translation layer has no built-in interpolation).
  'medicationLog.overNote': {
    en: '{over} more than the recommended {limit} a day.',
    beanie: '{over} more than the recommended {limit} a day.',
  },
  'medicationLog.overWarning.title': {
    en: '{count} doses in a single day',
    beanie: '{count} doses in a single day',
  },
  'medicationLog.overWarning.body': {
    en: "{name}'s recommended limit is {limit} a day. It's worth double-checking the spacing since the last dose — you can still log it if that's right.",
    beanie:
      "{name}'s recommended limit is {limit} a day. it's worth double-checking the spacing since the last dose — you can still log it if that's right.",
  },
  'family.discardChanges.title': {
    en: 'Discard your changes?',
    beanie: 'discard your changes?',
  },
  'family.discardChanges.body': {
    en: "You've edited this member but haven't saved. Close without saving?",
    beanie: "you've edited this member but haven't saved — close without saving?",
  },
  // Care & Safety page
  'careSafety.title': { en: 'Care & Safety', beanie: 'care & safety' },
  'careSafety.subtitle': {
    en: 'Allergies, active medications, and key contacts — at a glance',
    beanie: 'allergies, meds, and key contacts — at a glance',
  },
  'careSafety.section.allergies': { en: 'Allergies', beanie: 'allergies' },
  'careSafety.section.medications': { en: 'Active Medications', beanie: 'active meds' },
  'careSafety.section.keyContacts': { en: 'Key Contacts', beanie: 'key contacts' },
  'careSafety.add.allergy': { en: 'Add Allergy', beanie: 'add allergy' },
  'careSafety.add.medication': { en: 'Add Medication', beanie: 'add medication' },
  'careSafety.add.contact': { en: 'Add Contact', beanie: 'add contact' },
  'careSafety.keyContacts.cta': {
    en: 'Open full Emergency Contacts →',
    beanie: 'open emergency contacts →',
  },
  'careSafety.empty.allergies': {
    en: 'No allergies on file across the family',
    beanie: 'no allergies on file across the family',
  },
  'careSafety.empty.medications': {
    en: 'No active medications across the family',
    beanie: 'no active meds across the family',
  },
  'careSafety.empty.keyContacts': {
    en: 'No emergency contacts yet — add some so sitters and grandparents always have a phonebook handy.',
    beanie:
      'no emergency contacts yet — add some so sitters and grandparents always have a phonebook',
  },
  'careSafety.stats.allergies': { en: 'allergies', beanie: 'allergies' },
  'careSafety.stats.severe': { en: 'severe', beanie: 'severe' },
  'careSafety.stats.activeMeds': { en: 'active meds', beanie: 'active meds' },
  // Cookbook page
  'cookbook.title': { en: 'Secret Family Recipes', beanie: 'secret family recipes' },
  'cookbook.subtitle': { en: "shhh… don't tell anyone 🤫", beanie: "shhh… don't tell anyone 🤫" },
  'cookbook.addRecipe': { en: 'Add a recipe', beanie: 'add a recipe' },
  'cookbook.empty': { en: 'No recipes in the family cookbook yet', beanie: 'no recipes yet' },
  'cookbook.emptyCTA': { en: 'Write the first one', beanie: 'write the first one' },
  'cookbook.stats.recipes': { en: 'Recipes', beanie: 'recipes' },
  'cookbook.stats.cooked': { en: 'Times cooked', beanie: 'times cooked' },
  'cookbook.stats.avgRating': { en: 'Avg rating', beanie: 'avg rating' },
  'cookbook.card.noPhoto': { en: 'no photo yet', beanie: 'no photo yet' },
  'cookbook.card.ingredients': { en: 'ingredients', beanie: 'ingredients' },
  // Recipe form modal
  'recipes.addTitle': { en: 'Add a Recipe', beanie: 'add a recipe' },
  'recipes.editTitle': { en: 'Edit Recipe', beanie: 'edit recipe' },
  'recipes.field.name': { en: 'Recipe name', beanie: 'recipe name' },
  'recipes.field.subtitle': { en: 'Subtitle', beanie: 'subtitle' },
  'recipes.field.prepTime': { en: 'Prep time', beanie: 'prep time' },
  'recipes.field.cookTime': { en: 'Cook time', beanie: 'cook time' },
  'recipes.field.servings': { en: 'Servings', beanie: 'servings' },
  // Servings is a number of people (#116). "Serves [− 4 +] people" in the form; "Serves 4" on display.
  'recipes.servesN': { en: 'Serves {n}', beanie: 'serves {n}' },
  'recipes.servingsUnit': { en: 'people', beanie: 'people' },
  'recipes.servingsHint': {
    en: 'Used to size shopping lists for the people eating.',
    beanie: 'used to size shopping lists for the people eating.',
  },
  // Generic −/+ labels for NumberStepper (screen readers only).
  'common.stepper.fewer': { en: 'Fewer', beanie: 'fewer' },
  'common.stepper.more': { en: 'More', beanie: 'more' },
  'recipes.field.ingredients': { en: 'Ingredients', beanie: 'ingredients' },
  'recipes.field.steps': { en: 'Preparation steps', beanie: 'preparation steps' },
  'recipes.field.notes': { en: 'Family notes', beanie: 'family notes' },
  'recipes.field.photos': { en: 'Photos & Files', beanie: 'photos & files' },
  'recipes.photos.saveFirst': {
    en: 'Add a recipe name above to attach photos or files',
    beanie: 'add a recipe name above to attach photos or files',
  },
  'medications.photos.saveFirst': {
    en: 'Fill in name, dose, and frequency to attach a photo',
    beanie: 'fill in name, dose, and frequency to attach a photo',
  },
  'cookLog.photos.saveFirst': {
    en: 'Add a rating to attach a photo',
    beanie: 'add a rating to attach a photo',
  },
  'recipes.placeholder.name': {
    en: "e.g. Grandma's Bolognese",
    beanie: "e.g. grandma's bolognese",
  },
  'recipes.placeholder.subtitle': {
    en: 'e.g. passed down from Mary, ~1972',
    beanie: 'e.g. passed down from mary, ~1972',
  },
  'recipes.placeholder.prepTime': { en: 'e.g. 4h', beanie: 'e.g. 4h' },
  'recipes.placeholder.cookTime': { en: 'e.g. 45 min', beanie: 'e.g. 45 min' },
  'recipes.placeholder.ingredients': {
    en: 'One per line — 500g ground beef\\n3 carrots\\n…',
    beanie: 'one per line — 500g ground beef\\n3 carrots\\n…',
  },
  'recipes.placeholder.steps': {
    en: 'One step per line — brown the meat\\nsweat the mirepoix\\n…',
    beanie: 'one step per line',
  },
  'recipes.placeholder.notes': {
    en: 'e.g. Ansel asks for this every Sunday. Eats it with a big spoon.',
    beanie: 'e.g. little notes passed down with the recipe',
  },
  'recipes.deleteConfirm.title': { en: 'Delete this recipe?', beanie: 'delete this recipe?' },
  'recipes.deleteConfirm.body': {
    en: 'This will also remove {count} cook-log {label} — this cannot be undone.',
    beanie: 'also removes {count} cook-log {label} — cannot be undone',
  },
  'recipes.deleteConfirm.bodyNoLogs': {
    en: 'You can always add it again later.',
    beanie: 'you can always add it again later',
  },
  'recipes.cookLogs.entries': { en: 'entries', beanie: 'entries' },
  'recipes.cookLogs.entry': { en: 'entry', beanie: 'entry' },
  // Recipe detail
  'recipes.detail.backToCookbook': {
    en: 'Back to the Cookbook',
    beanie: 'back to the cookbook',
  },
  'recipes.detail.openPhoto': {
    en: 'View recipe photo',
    beanie: 'view recipe photo',
  },
  'recipes.detail.ingredients': { en: 'Ingredients', beanie: 'ingredients' },
  'recipes.detail.steps': { en: 'How to make it', beanie: 'how to make it' },
  'recipes.detail.notes': { en: 'Family notes', beanie: 'family notes' },
  'recipes.detail.cookLog': { en: 'Cook Log', beanie: 'cook log' },
  'recipes.detail.iCooked': { en: 'I cooked this today', beanie: 'i cooked this today' },
  'recipes.detail.noIngredients': { en: 'No ingredients listed', beanie: 'no ingredients listed' },
  'recipes.detail.noSteps': { en: 'No steps listed', beanie: 'no steps listed' },
  'recipes.detail.notFound.title': {
    en: "We can't find this recipe",
    beanie: "can't find this recipe",
  },
  'recipes.detail.notFound.body': {
    en: 'It may have been removed from the cookbook.',
    beanie: 'it may have been removed from the cookbook',
  },
  // Cook log form + cards
  'cookLog.addTitle': { en: 'Log a cook', beanie: 'log a cook' },
  'cookLog.editTitle': { en: 'Edit cook log', beanie: 'edit cook log' },
  'cookLog.field.cookedOn': { en: 'Date', beanie: 'date' },
  'cookLog.field.cookedBy': { en: 'Who cooked', beanie: 'who cooked' },
  'cookLog.field.rating': { en: 'How was it?', beanie: 'how was it?' },
  'cookLog.field.servings': { en: 'Servings', beanie: 'servings' },
  'cookLog.field.wentWell': { en: 'What went well', beanie: 'what went well' },
  'cookLog.field.toImprove': { en: 'What to try next time', beanie: 'what to try next time' },
  'cookLog.field.photo': { en: 'Dish photo', beanie: 'dish photo' },
  'cookLog.placeholder.servings': { en: 'e.g. serves 6', beanie: 'e.g. serves 6' },
  'cookLog.placeholder.wentWell': {
    en: 'e.g. nailed the sauce reduction',
    beanie: 'e.g. nailed the sauce reduction',
  },
  'cookLog.placeholder.toImprove': {
    en: 'e.g. more salt, longer simmer',
    beanie: 'e.g. more salt, longer simmer',
  },
  'cookLog.empty': { en: 'No cook logs yet', beanie: 'no cook logs yet' },
  'cookLog.emptyCTA': { en: 'Log the first cook', beanie: 'log the first cook' },
  'cookLog.deleteConfirm.title': {
    en: 'Delete this cook log?',
    beanie: 'delete this cook log?',
  },
  'cookLog.deleteConfirm.body': {
    en: 'The entry and any dish photo will be removed.',
    beanie: 'the entry and any dish photo will be removed',
  },
  'cookLog.stats.times': { en: 'times cooked', beanie: 'times cooked' },
  'cookLog.stats.avg': { en: 'avg rating', beanie: 'avg rating' },
  'cookLog.stats.lastCooked': { en: 'last cooked', beanie: 'last cooked' },
  'cookLog.stats.daysSince': { en: '{n} days ago', beanie: '{n} days ago' },
  'cookLog.stats.never': { en: 'never cooked', beanie: 'never cooked' },
  'cookLog.stats.today': { en: 'today', beanie: 'today' },
  'cookLog.stats.yesterday': { en: 'yesterday', beanie: 'yesterday' },
  'cookLog.byline.cookedBy': { en: 'cooked by', beanie: 'cooked by' },
  'cookLog.byline.someone': { en: 'someone', beanie: 'someone' },
  'favorites.fromCookbook': {
    en: '🥘 From the Family Cookbook →',
    beanie: '🥘 from the family cookbook →',
  },
  'favorites.field.recipe': { en: 'Family recipe', beanie: 'family recipe' },
  'favorites.recipe.none': {
    en: '— Not from our cookbook —',
    beanie: 'not from our cookbook',
  },
  'favorites.recipe.addNew': {
    en: '＋ Add a new recipe…',
    beanie: '＋ add a new recipe…',
  },
  'favorites.food.detailsLabel': { en: 'Food details', beanie: 'food details' },
  'favorites.food.hint': {
    en: 'pick a family recipe, or just type one in 🍝',
    beanie: 'pick a family recipe, or just type one in 🍝',
  },
  'favorites.food.or': { en: 'or', beanie: 'or' },
  'favorites.field.typeItIn': { en: 'Type it in', beanie: 'type it in' },
  'favorites.placeholder.typeItIn': {
    en: "e.g. McDonald's Happy Meal, gelato di Rome…",
    beanie: "e.g. mcdonald's happy meal, gelato di rome…",
  },
  'favorites.field.why': { en: "Why it's a favorite", beanie: "why it's a favorite" },
  'favorites.placeholder.why': {
    en: 'e.g. asks for it every Sunday. eats it with a big spoon.',
    beanie: 'e.g. asks for it every sunday. eats it with a big spoon.',
  },
  // Family Scrapbook
  'scrapbook.view.label': { en: 'Scrapbook view', beanie: 'scrapbook view' },
  'scrapbook.view.spreads': { en: 'Spreads', beanie: 'spreads' },
  'scrapbook.view.timeline': { en: 'Timeline', beanie: 'timeline' },
  'scrapbook.title': { en: 'Family Scrapbook', beanie: 'family scrapbook' },
  'scrapbook.subtitle': {
    en: 'everything about your family, in one place',
    beanie: 'everything about your beans, in one place',
  },
  'scrapbook.filter.types': { en: 'Show', beanie: 'show' },
  'scrapbook.filter.members': { en: 'Members', beanie: 'beans' },
  'scrapbook.filter.all': { en: 'All', beanie: 'all' },
  'scrapbook.filter.favorites': { en: 'Favorites', beanie: 'favorites' },
  'scrapbook.filter.sayings': { en: 'Sayings', beanie: 'sayings' },
  'scrapbook.filter.notes': { en: 'Notes', beanie: 'notes' },
  'scrapbook.type.favorite': { en: 'Favorite', beanie: 'favorite' },
  'scrapbook.type.saying': { en: 'Saying', beanie: 'saying' },
  'scrapbook.type.note': { en: 'Note', beanie: 'note' },
  'scrapbook.empty': {
    en: 'Nothing in the scrapbook yet — add some favorites, sayings, or notes to see them here.',
    beanie: 'nothing in the scrapbook yet',
  },
  'scrapbook.noResults': {
    en: 'Nothing matches these filters. Try showing more types or beans.',
    beanie: 'nothing matches these filters',
  },
  'scrapbook.loadMore': { en: 'Load more', beanie: 'load more' },
  // Emergency contacts
  'contacts.title': { en: 'Emergency Contacts', beanie: 'emergency contacts' },
  'contacts.subtitleLead': {
    en: 'keep this where everyone can find it.',
    beanie: 'keep this where everyone can find it.',
  },
  'contacts.subtitle': {
    en: "Family phonebook — doctors, dentists, teachers, sitters, and anyone you'd want a babysitter or grandparent to reach in a pinch.",
    beanie: 'family phonebook — anyone a sitter or grandparent might need to reach',
  },
  'contacts.addContact': { en: 'Add contact', beanie: 'add contact' },
  'contacts.searchPlaceholder': {
    en: 'Search by name, role, or phone…',
    beanie: 'search by name, role, or phone…',
  },
  'contacts.filter.all': { en: 'All', beanie: 'all' },
  'contacts.empty': {
    en: 'No contacts yet — add the first one so sitters and grandparents always have a phonebook handy.',
    beanie: 'no contacts yet',
  },
  'contacts.emptyCTA': { en: 'Add the first contact', beanie: 'add the first contact' },
  'contacts.noResults': {
    en: 'No contacts match that search.',
    beanie: 'no contacts match that search',
  },
  'contacts.addTitle': { en: 'Add a Contact', beanie: 'add a contact' },
  'contacts.editTitle': { en: 'Edit Contact', beanie: 'edit contact' },
  'contacts.field.category': { en: 'Category', beanie: 'category' },
  'contacts.field.customCategory': {
    en: 'Custom label (optional)',
    beanie: 'custom label (optional)',
  },
  'contacts.field.name': { en: 'Name', beanie: 'name' },
  'contacts.field.role': { en: 'Role or relationship', beanie: 'role or relationship' },
  'contacts.field.phone': { en: 'Phone', beanie: 'phone' },
  'contacts.field.email': { en: 'Email', beanie: 'email' },
  'contacts.field.address': { en: 'Address', beanie: 'address' },
  'contacts.field.notes': { en: 'Notes', beanie: 'notes' },
  'contacts.placeholder.name': { en: 'e.g. Dr. Rachel Kim', beanie: 'e.g. dr. rachel kim' },
  'contacts.placeholder.role': {
    en: 'e.g. Pediatric allergist · for Ansel',
    beanie: 'e.g. pediatric allergist · for neil',
  },
  'contacts.placeholder.phone': { en: '(415) 555-0182', beanie: '(415) 555-0182' },
  'contacts.placeholder.email': { en: 'name@example.com', beanie: 'name@example.com' },
  'contacts.placeholder.customCategory': {
    en: 'e.g. emergency pickup, hotline',
    beanie: 'e.g. emergency pickup, hotline',
  },
  'contacts.placeholder.notes': {
    en: 'Best times to call, quirks, insurance…',
    beanie: 'best times to call, quirks, insurance…',
  },
  'contacts.category.doctor': { en: 'Doctor', beanie: 'doctor' },
  'contacts.category.dentist': { en: 'Dentist', beanie: 'dentist' },
  'contacts.category.nurse': { en: 'Nurse', beanie: 'nurse' },
  'contacts.category.teacher': { en: 'Teacher', beanie: 'teacher' },
  'contacts.category.school': { en: 'School', beanie: 'school' },
  'contacts.category.other': { en: 'Other', beanie: 'other' },
  'contacts.deleteConfirm.title': { en: 'Delete this contact?', beanie: 'delete this contact?' },
  'contacts.deleteConfirm.body': {
    en: 'You can always add them again later.',
    beanie: 'you can always add them again later',
  },
  'contacts.action.call': { en: 'Call', beanie: 'call' },
  'contacts.action.email': { en: 'Email', beanie: 'email' },
  'nav.settings': { en: 'Settings', beanie: 'settings' },
  'nav.community': { en: 'Beanies Discord', beanie: 'beanies discord' },
  // ── Discord community (onboarding card, nudge, settings, open-failure) ──────
  'discord.openFailedTitle': { en: "Couldn't open Discord", beanie: "couldn't open discord" },
  'discord.openFailedBody': {
    en: 'Please try again, or visit beanies.family/discord in your browser.',
    beanie: 'please try again, or visit beanies.family/discord in your browser.',
  },
  'onboarding.discordEyebrow': { en: "You're an early bean 🫘", beanie: "you're an early bean 🫘" },
  'onboarding.discordTitle': { en: 'Help us grow beanies', beanie: 'help us grow beanies' },
  'onboarding.discordBody': {
    en: "We're still new, and you're one of our first families. Join the other beanies on Discord to swap tips, hear what's next, tell us what to build, and just have a chat.",
    beanie:
      "we're still new, and you're one of our first families. join the other beanies on discord to swap tips, hear what's next, tell us what to build, and just have a chat.",
  },
  'onboarding.discordPrimary': { en: 'Join us on Discord', beanie: 'join us on discord' },
  'onboarding.discordSkip': { en: 'Maybe later', beanie: 'maybe later' },
  'communityNudge.label': { en: 'From the beanstalk', beanie: 'from the beanstalk' },
  'communityNudge.join': { en: 'Join us on Discord', beanie: 'join us on discord' },
  'communityNudge.snooze': { en: 'Not now', beanie: 'not now' },
  'communityNudge.joined': { en: "I'm already there!", beanie: "i'm already there!" },
  // #45 — in-app feedback / NPS
  'feedback.shareEntry': { en: 'Share Feedback', beanie: 'share feedback' },
  'feedback.form.title': { en: 'Share Your Feedback', beanie: 'share your feedback' },
  'feedback.form.send': { en: 'Send Feedback', beanie: 'send feedback' },
  'feedback.form.commentGeneric': {
    en: 'Anything you would like to add? (optional)',
    beanie: 'anything you want to add? (optional)',
  },
  'feedback.form.commentDetractor': {
    en: "What's letting you down? What would make it better? (optional)",
    beanie: "what's letting you down? what would make it better? (optional)",
  },
  'feedback.form.commentPassive': {
    en: 'What is one thing you wish beanies could do? (optional)',
    beanie: 'what is one thing you wish beanies could do? (optional)',
  },
  'feedback.form.commentPromoter': {
    en: 'What do you love most? (and anything you wish it did?) (optional)',
    beanie: 'what do you love most? (and anything you wish it did?) (optional)',
  },
  'feedback.form.contactToggle': {
    en: 'Want a reply? Add your contact (optional)',
    beanie: 'want a reply? add your contact (optional)',
  },
  'feedback.form.contactHelp': {
    en: 'Only used if you want us to get back to you. Never shared.',
    beanie: 'only used if you want us to get back to you. never shared.',
  },
  'feedback.form.anonymousLabel': { en: 'Send anonymously', beanie: 'send anonymously' },
  'feedback.form.anonymousHint': {
    en: "If ticked, we won't include your family name in the submission. But you also won't be able to get a reply from us (well... me).",
    beanie:
      "if ticked, we won't include your family name in the submission. but you also won't be able to get a reply from us (well... me).",
  },
  'feedback.form.contactNamePlaceholder': {
    en: 'Your name (optional)',
    beanie: 'your name (optional)',
  },
  'feedback.form.contactEmailPlaceholder': { en: 'Email (optional)', beanie: 'email (optional)' },
  'feedback.form.privacyNote': {
    en: 'No financial data is ever included — just your score and words.',
    beanie: 'no financial data is ever included, just your score and words.',
  },
  'feedback.nps.question': {
    en: 'How likely are you to recommend beanies.family to a friend?',
    beanie: 'how likely are you to recommend beanies.family to a friend?',
  },
  'feedback.nps.low': { en: 'Not likely', beanie: 'not likely' },
  'feedback.nps.high': { en: 'Very likely', beanie: 'very likely' },
  'feedback.nps.scoreAria': { en: 'Score {score} out of 10', beanie: 'score {score} out of 10' },
  'feedback.thanks.defaultTitle': { en: 'Thanks - we hear you', beanie: 'thanks - we hear you' },
  'feedback.thanks.defaultBody': {
    en: 'This is exactly the stuff that makes beanies better. If you would like to talk it through, the door is open.',
    beanie:
      'this is exactly the stuff that makes beanies better. if you want to talk it through, the door is open.',
  },
  'feedback.thanks.promoterTitle': {
    en: "Thanks - you've made our day!",
    beanie: "thanks - you've made our day!",
  },
  'feedback.thanks.promoterBody': {
    en: 'Every bit of what you told us helps the beanies grow. Want to help shape what comes next?',
    beanie:
      'every bit of what you told us helps the beanies grow. want to help shape what comes next?',
  },
  'feedback.thanks.discordCta': { en: 'Join Us on Discord', beanie: 'join us on discord' },
  'feedback.thanks.dismiss': { en: 'No thanks, maybe later', beanie: 'no thanks, maybe later' },
  'storeReview.reason': {
    en: 'Reviews help other families find beanies.family, and greg reads every one.',
    beanie: 'reviews help other families find beanies.family, and greg reads every one.',
  },
  'storeReview.title': { en: 'Rate beanies.family', beanie: 'rate beanies.family' },
  'storeReview.rate': { en: 'Rate', beanie: 'rate' },
  'storeReview.notNow': { en: 'Not now', beanie: 'not now' },
  'storeReview.cardTitle': { en: 'A small favor', beanie: 'a small favor, my beanie friend' },
  'feedback.settings.toggleLabel': {
    en: 'Occasional Feedback Prompt',
    beanie: 'occasional feedback prompt',
  },
  'feedback.settings.toggleHint': {
    en: 'Once in a while, ask how likely you are to recommend beanies.family. You can turn this off any time.',
    beanie:
      'once in a while, ask how likely you are to recommend beanies.family. you can turn this off any time.',
  },
  'installNudge.label': { en: 'Install the app', beanie: 'plant beanies on your home screen' },
  'installNudge.tagline': {
    en: 'Keep your family data reliably connected.',
    beanie: 'keep your family data reliably connected.',
  },
  'installNudge.description': {
    en: 'Add beanies to your home screen and it stays reliably signed in to your data - no more being asked to reconnect after a while. Tap Share, then "Add to Home Screen".',
    beanie:
      'add beanies to your home screen and it stays reliably signed in to your data - no more being asked to reconnect after a while. tap share, then "add to home screen".',
  },
  'installNudge.showHow': { en: 'Show me how', beanie: 'show me how!' },
  'installNudge.dismiss': { en: 'Not now', beanie: 'not now' },
  'installNudge.installed': { en: 'Already installed', beanie: "i've already done it!" },
  'nav.section.treehouse': { en: 'The Treehouse', beanie: 'family treehouse' },
  'nav.section.piggyBank': { en: 'The Piggy Bank', beanie: 'piggy bank' },
  'nav.section.beanPod': { en: 'The Bean Pod', beanie: 'the bean pod' },
  'nav.nook': { en: 'Family Dashboard', beanie: 'family nook' },
  'nav.activities': { en: 'Family Activities', beanie: 'our activities' },
  'nav.travel': { en: 'Travel Plans', beanie: 'travel plans' },
  'nav.todo': { en: 'To-Dos', beanie: 'to-dos' },
  'nav.lists': { en: 'Beanie Lists', beanie: 'beanie lists' },
  // Meal Planner (#27)
  'common.previous': { en: 'Previous', beanie: 'previous' },
  'common.next': { en: 'Next', beanie: 'next' },
  'common.remove': { en: 'Remove', beanie: 'remove' },
  'nav.mealPlanner': { en: 'Meal Planner', beanie: 'meal planner' },
  'mobileNav.hint.mealPlanner': { en: "Plan the week's meals", beanie: "what's cooking this week" },
  'nav.whoOwnsWhat': { en: 'Who Owns What', beanie: 'who owns what' },
  'mobileNav.hint.whoOwnsWhat': {
    en: 'Who looks after which job',
    beanie: 'who looks after which job',
  },
  'mealPlanner.title': { en: 'Meal Planner', beanie: 'meal planner' },
  'mealPlanner.welcome': {
    en: "what's cooking this week? 🌱",
    beanie: "what's cooking this week? 🌱",
  },
  'mealPlanner.thisWeek': { en: 'This week', beanie: 'this week' },
  'mealPlanner.pastWeeks': { en: 'Past weeks', beanie: 'past weeks' },
  'mealPlanner.copyLastWeek': { en: 'Copy last week', beanie: 'copy last week' },
  'mealPlanner.copyHere': { en: 'Copy to this week', beanie: 'copy to this week' },
  'mealPlanner.clearDay': { en: 'Clear day', beanie: 'clear day' },
  // Day-scoped. `mealPlanner.thisWeek` is week-scoped and stays in use for the
  // jump-to-this-week button, so the day badge needed its own word rather than a reword.
  'mealPlanner.today': { en: 'Today', beanie: 'today' },
  'mealPlanner.clearWeek': { en: 'Clear week', beanie: 'clear week' },
  'mealPlanner.clear.dayTitle': { en: 'Clear this day?', beanie: 'clear this day?' },
  'mealPlanner.clear.dayMessage': {
    en: 'This removes every meal planned for this day. Cook logs you already saved are kept.',
    beanie: 'this removes every meal planned for this day. cook logs you already saved are kept.',
  },
  'mealPlanner.clear.weekTitle': { en: 'Clear this week?', beanie: 'clear this week?' },
  'mealPlanner.clear.weekMessage': {
    en: 'This removes every meal planned this week. Cook logs you already saved are kept.',
    beanie: 'this removes every meal planned this week. cook logs you already saved are kept.',
  },
  'mealPlanner.clear.confirmLabel': { en: 'Clear', beanie: 'clear' },
  'mealPlanner.cookbook': { en: 'Cookbook', beanie: 'cookbook' },
  'mealPlanner.railHint': {
    en: 'drag a recipe onto a day 🍝',
    beanie: 'drag a recipe onto a day 🍝',
  },
  'mealPlanner.search': { en: 'Search recipes…', beanie: 'search recipes…' },
  'mealPlanner.newRecipe': { en: 'New recipe', beanie: 'new recipe' },
  'mealPlanner.removeHint': { en: 'Drop here to remove', beanie: 'drop here to remove' },
  'mealPlanner.removed': { en: 'Removed from the plan', beanie: 'removed from the plan' },
  'mealPlanner.duplicate': { en: 'Already on the menu', beanie: 'already on the menu' },
  'mealPlanner.duplicateHelp': {
    en: 'That one is already in this meal.',
    beanie: 'that one is already in this meal.',
  },
  'mealPlanner.addMeal': { en: 'Add a meal', beanie: 'add a meal' },
  'mealPlanner.addMealTo': {
    en: 'Add a meal to {slot} on {day}',
    beanie: 'add a meal to {slot} on {day}',
  },
  'mealPlanner.emptyWeek': {
    en: 'No meals planned this week yet — drop a recipe onto a day to start.',
    beanie: 'no meals planned this week yet — drop a recipe onto a day to start.',
  },
  'mealPlanner.slot.breakfast': { en: 'Breakfast', beanie: 'breakfast' },
  'mealPlanner.slot.lunch': { en: 'Lunch', beanie: 'lunch' },
  'mealPlanner.slot.dinner': { en: 'Dinner', beanie: 'dinner' },
  'mealPlanner.slot.snack': { en: 'Snacks', beanie: 'snacks' },
  'mealPlanner.kind.eat_out': { en: 'Eat out', beanie: 'eat out' },
  'mealPlanner.kind.leftovers': { en: 'Leftovers', beanie: 'leftovers' },
  'mealPlanner.kind.skip': { en: 'Skip', beanie: 'skip' },
  'mealPlanner.kind.other': { en: 'Other', beanie: 'other' },
  'mealPlanner.card.toCook': { en: 'to cook', beanie: 'to cook' },
  'mealPlanner.card.cooked': { en: 'cooked', beanie: 'cooked' },
  'mealPlanner.card.anyone': { en: 'anyone', beanie: 'anyone' },
  'mealPlanner.card.recipeRemoved': { en: 'Recipe removed', beanie: 'recipe removed' },
  'mealPlanner.card.guests': { en: '+{count} guests', beanie: '+{count} guests' },
  'mealPlanner.editor.addTitle': { en: 'Add a meal', beanie: 'add a meal' },
  'mealPlanner.editor.editTitle': { en: 'Edit meal', beanie: 'edit meal' },
  'mealPlanner.editor.plan': { en: "What's the plan?", beanie: "what's the plan?" },
  'mealPlanner.editor.recipe': { en: 'Recipe', beanie: 'recipe' },
  'mealPlanner.editor.choose': { en: 'Choose a recipe', beanie: 'choose a recipe' },
  'mealPlanner.editor.change': { en: 'Change', beanie: 'change' },
  'mealPlanner.editor.editRecipe': { en: 'Edit recipe', beanie: 'edit recipe' },
  'mealPlanner.editor.cook': { en: "Who's cooking?", beanie: "who's cooking?" },
  'mealPlanner.editor.cookHint': { en: 'shown on the card', beanie: 'shown on the card' },
  'mealPlanner.editor.anyone': { en: 'Anyone', beanie: 'anyone' },
  'mealPlanner.editor.eaters': { en: "Who's eating?", beanie: "who's eating?" },
  'mealPlanner.editor.addGuest': { en: 'Add a guest', beanie: 'add a guest' },
  'mealPlanner.editor.guestName': { en: 'Guest name', beanie: 'guest name' },
  'mealPlanner.editor.note': { en: 'Note', beanie: 'note' },
  'mealPlanner.editor.notePlaceholder': {
    en: 'e.g. double batch for leftovers',
    beanie: 'e.g. double batch for leftovers',
  },
  'mealPlanner.editor.serveTime': { en: 'Serve time', beanie: 'serve time' },
  'mealPlanner.editor.label': { en: 'Label', beanie: 'label' },
  'mealPlanner.editor.labelPlaceholder': { en: "e.g. Grandma's", beanie: "e.g. grandma's" },
  'mealPlanner.editor.markCooked': { en: 'Mark cooked', beanie: 'mark cooked' },
  'mealPlanner.editor.viewCookLog': { en: 'View cook log', beanie: 'view cook log' },
  'mealPlanner.editor.save': { en: 'Save meal', beanie: 'save meal' },
  'mealPlanner.editor.deleteConfirmTitle': { en: 'Remove this meal?', beanie: 'remove this meal?' },
  'mealPlanner.editor.deleteConfirmMessage': {
    en: 'This removes the meal from the plan. Any cook log you already saved is kept.',
    beanie: 'this removes the meal from the plan. any cook log you already saved is kept.',
  },
  'mealPlanner.picker.title': { en: 'Pick a meal', beanie: 'pick a meal' },
  'mealPlanner.picker.quickAddHint': {
    en: 'not in the cookbook? just name it 🍝',
    beanie: 'not in the cookbook? just name it 🍝',
  },
  'mealPlanner.picker.quickAddPlaceholder': { en: 'New recipe name', beanie: 'new recipe name' },
  'mealPlanner.picker.alternatives': { en: 'Or an alternative', beanie: 'or an alternative' },
  'mealPlanner.copy.confirmTitle': { en: 'Copy over this week?', beanie: 'copy over this week?' },
  'mealPlanner.copy.confirmMessage': {
    en: 'This week already has meals planned. Copying will replace them. Meals you have already cooked keep their history.',
    beanie:
      'this week already has meals planned. copying will replace them. meals you have already cooked keep their history.',
  },
  'mealPlanner.copy.confirmLabel': { en: 'Replace & copy', beanie: 'replace & copy' },
  'mealPlanner.copy.empty': { en: 'Nothing to copy', beanie: 'nothing to copy' },
  'mealPlanner.copy.emptyHelp': {
    en: 'That week has no meals planned.',
    beanie: 'that week has no meals planned.',
  },
  'mealPlanner.copy.done': { en: 'Week copied', beanie: 'week copied' },
  'mealPlanner.recipeDelete.title': { en: 'Delete this recipe?', beanie: 'delete this recipe?' },
  'mealPlanner.recipeDelete.message': {
    en: 'This recipe is used in {count} meal plan(s). Deleting it removes the recipe and marks those meals as "recipe removed". Cook logs are kept.',
    beanie:
      'this recipe is used in {count} meal plan(s). deleting it removes the recipe and marks those meals as "recipe removed". cook logs are kept.',
  },
  'mealPlanner.share.title': { en: 'Meal plan', beanie: 'meal plan' },
  'mealPlanner.export.share': { en: 'Share', beanie: 'share' },
  // The fridge sheet's shared page actions (SheetExportActions: Meal Planner, Who Owns What).
  'sheetExport.exportPdf': { en: 'Export as PDF', beanie: 'export as pdf' },
  'sheetExport.building': { en: 'Preparing…', beanie: 'preparing…' },
  // The week's shopping list (#116). One section per recipe, ingredients as written, with a
  // Cook ×N count from who's eating vs the recipe's servings. Ordinary product copy, so
  // beanie values stay playful-lowercase.
  'mealPlanner.shopping.button': { en: 'Shopping List', beanie: 'shopping list' },
  'mealPlanner.shopping.disabledHint': {
    en: 'Plan a recipe this week to build a shopping list.',
    beanie: 'plan a recipe this week to build a shopping list.',
  },
  'mealPlanner.shopping.badge.one': { en: '1 recipe this week', beanie: '1 recipe this week' },
  'mealPlanner.shopping.badge.other': {
    en: '{n} recipes this week',
    beanie: '{n} recipes this week',
  },
  'mealPlanner.shopping.title': { en: 'Shopping List', beanie: 'shopping list' },
  // "Week of 28 Sep, 4 recipes, 5 meals": {recipes} and {meals} are the plural keys below.
  'mealPlanner.shopping.subtitle': {
    en: 'Week of {date}, {recipes}, {meals}',
    beanie: 'week of {date}, {recipes}, {meals}',
  },
  'mealPlanner.shopping.recipes.one': { en: '1 recipe', beanie: '1 recipe' },
  'mealPlanner.shopping.recipes.other': { en: '{n} recipes', beanie: '{n} recipes' },
  'mealPlanner.shopping.meals.one': { en: '1 meal', beanie: '1 meal' },
  'mealPlanner.shopping.meals.other': { en: '{n} meals', beanie: '{n} meals' },
  'mealPlanner.shopping.listTitle': { en: 'Shopping for {date}', beanie: 'shopping for {date}' },
  // One pill per meal a recipe is served at: "Tue, 5 Eating" / "Thu, Everyone (5)" (nobody
  // picked = the whole family).
  'mealPlanner.shopping.eatingPill': { en: '{day}, {n} Eating', beanie: '{day}, {n} eating' },
  'mealPlanner.shopping.everyonePill': {
    en: '{day}, Everyone ({n})',
    beanie: '{day}, everyone ({n})',
  },
  // How many times the recipe gets cooked. The glyph lives in the string so a locale can
  // move it; the aria variants are what a screen reader hears.
  'mealPlanner.shopping.cook.once': { en: 'Cook Once', beanie: 'cook once' },
  'mealPlanner.shopping.cook.onceAria': { en: 'Cook once', beanie: 'cook once' },
  'mealPlanner.shopping.cook.times': { en: 'Cook ×{n}', beanie: 'cook ×{n}' },
  'mealPlanner.shopping.cook.timesAria': { en: 'Cook {n} times', beanie: 'cook {n} times' },
  // Servings unset: one batch for each meal.
  'mealPlanner.shopping.noServingsPerMeal': {
    en: 'No servings set, so one batch per meal.',
    beanie: 'no servings set, so one batch per meal.',
  },
  // Duplicates across the week's recipes: identical lines merge on their own; ✨ Find
  // Duplicates asks magic beans (free) for the same item written differently.
  'mealPlanner.shopping.dupes.title': {
    en: 'In More Than One Meal',
    beanie: 'in more than one meal',
  },
  'mealPlanner.shopping.dupes.find': { en: 'Find Duplicates', beanie: 'find duplicates' },
  'mealPlanner.shopping.dupes.free': { en: 'Free', beanie: 'free' },
  // The card's wait text (swept by the magic shimmer while the read is in flight).
  'mealPlanner.shopping.dupes.running': {
    en: 'Finding duplicates…',
    beanie: 'counting beans…',
  },
  'mealPlanner.shopping.dupes.found.one': { en: '1 found', beanie: '1 found' },
  'mealPlanner.shopping.dupes.found.other': { en: '{n} found', beanie: '{n} found' },
  'mealPlanner.shopping.dupes.none': { en: 'No other duplicates', beanie: 'no other duplicates' },
  // The toast after Split (its action is `action.undo`). {n} is always 2 or more.
  'mealPlanner.shopping.dupes.splitDone': {
    en: 'Split into {n} lines',
    beanie: 'split into {n} lines',
  },
  'mealPlanner.shopping.ingredients': { en: 'Ingredients', beanie: 'ingredients' },
  'mealPlanner.shopping.forEating': { en: 'For {n}, serves {s}', beanie: 'for {n}, serves {s}' },
  // The exported sheet's own copy (rendered into the picture/PDF).
  'mealPlanner.export.heading': { en: "This Week's Meals", beanie: "this week's meals" },
  'mealPlanner.export.accent': { en: "what's cooking? 🌱", beanie: "what's cooking? 🌱" },
  'mealPlanner.export.weekOf': { en: 'week of', beanie: 'week of' },
  'mealPlanner.export.cooksLabel': { en: 'Cooks', beanie: 'cooks' },
  // Split in two: the footer key now prints only the parts the sheet actually uses, so it
  // never explains a symbol that is not on the page.
  'mealPlanner.export.legendServeTime': { en: '⏰ serve time', beanie: '⏰ serve time' },
  'mealPlanner.export.legendGuests': { en: '👥 guests', beanie: '👥 guests' },
  'mealPlanner.export.failed': {
    en: "Couldn't create the file",
    beanie: "couldn't create the file",
  },
  'mealPlanner.export.failedHelp': {
    en: 'Something went wrong preparing your meal plan. Please try again.',
    beanie: 'something went wrong preparing your meal plan. please try again.',
  },
  'mealPlanner.briefing.owner': { en: "You're cooking: {meal}", beanie: "you're cooking: {meal}" },
  'mealPlanner.briefing.forChild': {
    en: '{name} is cooking: {meal}',
    beanie: '{name} is cooking: {meal}',
  },
  'mealPlanner.briefing.unassigned': { en: 'Needs a cook: {meal}', beanie: 'needs a cook: {meal}' },
  'mealPlanner.nook.title': { en: "Today's meals", beanie: "today's meals" },
  'mealPlanner.nook.empty': {
    en: 'No meals planned for today.',
    beanie: 'no meals planned for today.',
  },
  'nav.overview': { en: 'Overview', beanie: 'finance corner' },
  'nav.budgets': { en: 'Budgets', beanie: 'budgets' },
  'nav.comingSoon': { en: 'Soon!', beanie: 'soon!' },
  'nav.aria.countAttention': {
    en: '{label}, {count} need attention',
    beanie: '{label}, {count} need attention',
  },
  'mobileNav.attentionBadge': {
    en: 'This section has items that need your attention',
    beanie: 'this section has items that need your attention',
  },

  // Common actions
  'action.add': { en: 'Add', beanie: 'add' },
  'action.edit': { en: 'Edit', beanie: 'edit' },
  'action.copy': { en: 'Copy', beanie: 'copy' },
  'action.delete': { en: 'Delete', beanie: 'delete' },
  'action.moreOptions': { en: 'More Options', beanie: 'more options' },
  'action.undo': { en: 'Undo', beanie: 'undo' },
  'action.save': { en: 'Save', beanie: 'save' },
  'action.saveAndClose': { en: 'Save & Close', beanie: 'save & close' },
  'action.saveChanges': { en: 'Save Changes', beanie: 'save changes' },
  'action.cancel': { en: 'Cancel', beanie: 'cancel' },
  'action.confirm': { en: 'Confirm', beanie: 'confirm' },
  'action.close': { en: 'Close', beanie: 'close' },
  'action.dismiss': { en: 'Dismiss', beanie: 'dismiss' },
  'action.done': { en: 'Done', beanie: 'done' },
  'action.view': { en: 'View', beanie: 'view' },
  'action.back': { en: 'Back', beanie: 'back' },
  'action.change': { en: 'Change', beanie: 'change' },
  'action.next': { en: 'Next', beanie: 'next' },
  'action.submit': { en: 'Submit', beanie: 'submit' },
  'action.search': { en: 'Search', beanie: 'search' },
  'action.filter': { en: 'Filter', beanie: 'filter' },
  'action.clear': { en: 'Clear', beanie: 'clear' },
  'action.refresh': { en: 'Refresh', beanie: 'refresh' },
  'action.loading': { en: 'Loading...', beanie: 'counting beans...' },
  'action.pause': { en: 'Pause', beanie: 'pause' },
  'action.resume': { en: 'Resume', beanie: 'resume' },
  'action.markCompleted': { en: 'Mark Complete', beanie: 'mark complete' },
  'action.expandAll': { en: 'Expand All', beanie: 'expand all' },
  'action.collapseAll': { en: 'Collapse All', beanie: 'collapse all' },
  'action.export': { en: 'Export', beanie: 'export' },
  'action.import': { en: 'Import', beanie: 'import' },
  'action.move': { en: 'Move', beanie: 'move' },

  // Dashboard
  'dashboard.netWorth': { en: 'Family Net Worth', beanie: 'alllllll your beans' },
  'dashboard.netWorthBreakdown': { en: 'Net Worth Breakdown', beanie: 'net worth breakdown' },
  'dashboard.breakdown.cash': { en: 'Cash', beanie: 'cash' },
  'dashboard.breakdown.crypto': { en: 'Crypto', beanie: 'crypto' },
  'dashboard.breakdown.investments': { en: 'Investments', beanie: 'investments' },
  'dashboard.breakdown.retirement': { en: 'Retirement', beanie: 'retirement' },
  'dashboard.breakdown.assets': { en: 'Assets', beanie: 'assets' },
  'dashboard.breakdown.liabilities': { en: 'Liabilities', beanie: 'liabilities' },
  'dashboard.breakdown.viewAllAccounts': { en: 'View All Accounts', beanie: 'view all accounts' },
  'dashboard.breakdown.viewAllAssets': { en: 'View All Assets', beanie: 'view all assets' },
  'dashboard.assets': { en: 'Assets', beanie: 'your assets' },
  'dashboard.liabilities': { en: 'Liabilities', beanie: 'beans owed' },
  'dashboard.monthlyIncome': { en: 'Monthly Income', beanie: 'beans coming in' },
  'dashboard.monthlyExpenses': { en: 'Monthly Expenses', beanie: 'beans going out' },
  'dashboard.netCashFlow': { en: 'Net Cash Flow', beanie: 'net cash flow' },
  'dashboard.recentTransactions': { en: 'Recent Transactions', beanie: 'recent transactions' },
  'dashboard.upcomingTransactions': { en: 'Upcoming Transactions', beanie: 'coming up' },
  'dashboard.assetsSummary': { en: 'Assets Summary', beanie: 'assets summary' },
  'dashboard.activeGoals': { en: 'Active Goals', beanie: 'beanie goals' },
  'dashboard.noTransactions': {
    en: 'No transactions yet. Add your first transaction to get started.',
    beanie: 'nothing yet — add your first one to get growing!',
  },
  'dashboard.noUpcoming': {
    en: 'No upcoming transactions in the next 30 days',
    beanie: 'no beans on the horizon for the next 30 days',
  },
  'dashboard.noAssets': {
    en: 'No assets yet. Add assets to track your property and valuables.',
    beanie: 'no big beans yet. add your property and valuables to grow your patch.',
  },
  'dashboard.noGoals': {
    en: 'No active goals. Set a financial goal to track your progress.',
    beanie: 'no goals sprouting yet. plant one and watch it grow!',
  },

  // Recurring
  'recurring.title': { en: 'Recurring', beanie: 'recurring' },
  'recurring.items': { en: 'Recurring Items', beanie: 'recurring items' },
  'recurring.monthlyIncome': {
    en: 'Monthly Recurring Income',
    beanie: 'beans coming in each month',
  },
  'recurring.monthlyExpenses': {
    en: 'Monthly Recurring Expenses',
    beanie: 'beans going out each month',
  },
  'recurring.netMonthly': { en: 'Monthly Savings', beanie: 'beans saved each month' },
  'recurring.noItems': { en: 'No recurring items yet.', beanie: 'no recurring items yet.' },
  'recurring.getStarted': {
    en: 'Click "Add Recurring" to set up automatic transactions.',
    beanie: 'click "add recurring" to plant some automatic moves.',
  },
  'recurring.addItem': { en: 'Add Recurring Item', beanie: 'add recurring item' },
  'recurring.editItem': { en: 'Edit Recurring Item', beanie: 'edit recurring item' },
  'recurring.deleteConfirm': {
    en: 'Are you sure you want to delete this recurring item? Existing transactions will not be affected.',
    beanie:
      'are you sure you want to delete this recurring item? existing transactions will not be affected.',
  },
  'recurring.next': { en: 'Next', beanie: 'next' },
  'recurring.active': { en: 'Active', beanie: 'active' },
  'recurring.paused': { en: 'Paused', beanie: 'paused' },
  'recurring.pauseItem': { en: 'Pause recurring', beanie: 'pause recurring' },
  'recurring.resumeItem': { en: 'Resume recurring', beanie: 'resume recurring' },
  'recurring.editScopeTitle': { en: 'Edit Recurring', beanie: 'edit recurring item' },
  'recurring.scopeThisOnly': { en: 'This Occurrence Only', beanie: 'just this item' },
  'recurring.scopeThisOnlyDesc': { en: 'Change only this date', beanie: 'change only this date' },
  'recurring.scopeAll': { en: 'All Occurrences', beanie: 'all items' },
  'recurring.scopeAllDesc': { en: 'Update the template', beanie: 'update the template' },
  'recurring.scopeThisAndFuture': { en: 'This & All Future', beanie: 'this & future items' },
  'recurring.scopeThisAndFutureDesc': {
    en: 'Split from this date forward',
    beanie: 'split from here on',
  },

  // Accounts
  'accounts.title': { en: 'Accounts', beanie: 'accounts' },
  'accounts.subtitle': {
    en: 'Manage your bank accounts and credit cards',
    beanie: 'where all your beans live',
  },
  'accounts.addAccount': { en: '+ Add Account', beanie: '+ add an account' },
  'accounts.editAccount': { en: 'Edit Account', beanie: 'edit an account' },
  'accounts.deleteAccount': { en: 'Delete Account', beanie: 'remove account' },
  'accounts.noAccounts': { en: 'No accounts yet', beanie: 'no accounts yet' },
  'accounts.getStarted': {
    en: 'Get started by adding your first account',
    beanie: 'add your first bean jar to get growing!',
  },
  'accounts.totalBalance': { en: 'Total Balance', beanie: 'total beans' },
  'accounts.accountName': { en: 'Account Name', beanie: 'account name' },
  'accounts.accountType': { en: 'Account Type', beanie: 'account type' },
  'accounts.currentBalance': { en: 'Current Balance', beanie: 'beans today' },
  'accounts.type.checking': { en: 'Checking Account', beanie: 'checking account' },
  'accounts.type.savings': { en: 'Savings Account', beanie: 'savings account' },
  'accounts.type.credit_card': { en: 'Credit Card', beanie: 'credit card' },
  'accounts.type.investment': { en: 'Investment Account', beanie: 'investment account' },
  'accounts.type.crypto': { en: 'Cryptocurrency', beanie: 'crypto account' },
  'accounts.type.cash': { en: 'Cash', beanie: 'cash' },
  'accounts.type.loan': { en: 'Loan', beanie: 'loan' },
  'accounts.type.other': { en: 'Other', beanie: 'other' },
  'accounts.type.retirement_401k': { en: '401k', beanie: '401k' },
  'accounts.type.retirement_ira': { en: 'IRA', beanie: 'ira' },
  'accounts.type.retirement_roth_ira': { en: 'Roth IRA', beanie: 'roth ira' },
  'accounts.type.retirement_bene_ira': { en: 'Bene IRA', beanie: 'bene ira' },
  'accounts.type.retirement_kids_ira': { en: 'Kids IRA', beanie: 'kids ira' },
  'accounts.type.retirement': { en: 'Retirement', beanie: 'retirement' },
  'accounts.type.education_529': { en: 'College Fund (529)', beanie: 'college fund (529)' },
  'accounts.type.education_savings': { en: 'Education Savings', beanie: 'education savings' },

  // Account view modal (activity log, balance adjustments)
  'accountView.title': { en: 'Account', beanie: 'account' },
  'accountView.activity': { en: 'Activity', beanie: 'activity' },
  'accountView.noActivity': {
    en: 'No activity yet — manual balance updates and transactions will show here.',
    beanie: 'no beans have moved yet — updates and transactions will show up here.',
  },
  'accountView.viewAll': { en: 'View all →', beanie: 'view all →' },
  'accountView.notFound': {
    en: "Hmm, we couldn't find that account. It may have been deleted.",
    beanie: "hmm, we couldn't find that account — it may have been deleted.",
  },
  'accountView.filter.all': { en: 'All', beanie: 'all' },
  'accountView.filter.manual': { en: 'Manual', beanie: 'manual' },
  'accountView.filter.recurring': { en: 'Recurring', beanie: 'recurring' },
  'accountView.filter.loans': { en: 'Loans', beanie: 'loans' },
  'accountView.filter.goals': { en: 'Goals', beanie: 'goals' },
  'accountView.filter.transfers': { en: 'Transfers', beanie: 'transfers' },
  'accountView.adjustedBy': { en: 'Adjusted by {name}', beanie: 'adjusted by {name}' },
  'accountView.adjustedByYou': { en: 'Adjusted by you', beanie: 'adjusted by you' },
  'accountView.adjustError.noAuthor': {
    en: "Balance updated, but we couldn't record who made the change.",
    beanie: "balance updated — but we couldn't record who changed it.",
  },
  'accountView.adjustError.noAuthorHelp': {
    en: 'No signed-in family member was found. Sign in and try again.',
    beanie: 'no signed-in member was found. sign in and try again.',
  },
  'accountView.recurringLabel': { en: 'Recurring: {name}', beanie: 'recurring: {name}' },
  'accountView.loanLabel': { en: 'Loan payment', beanie: 'loan payment' },
  'accountView.goalLabel': { en: 'Goal allocation', beanie: 'goal allocation' },
  'accountView.transferTo': { en: 'Transfer → {account}', beanie: 'transfer → {account}' },
  'accountView.transferFrom': { en: 'Transfer ← {account}', beanie: 'transfer ← {account}' },

  // Transaction metadata used outside the account view
  'txn.balanceAdjusted': { en: 'Balance adjusted', beanie: 'balance adjusted' },
  'txn.accountColumn': { en: 'Account', beanie: 'account' },
  'txn.whoColumn': { en: 'Who', beanie: 'who' },
  'txn.filteredByAccount': { en: 'Filtered: {name}', beanie: 'filtered: {name}' },
  'txn.filteredByGoal': { en: 'Goal: {name}', beanie: 'goal: {name}' },
  'txn.clearFilter': { en: 'Clear filter', beanie: 'clear filter' },
  'txn.filter.accountNotFound': {
    en: "We couldn't find that account — the filter has been cleared.",
    beanie: "we couldn't find that account — the filter has been cleared.",
  },
  'txn.filter.goalNotFound': {
    en: "We couldn't find that goal — the filter has been cleared.",
    beanie: "we couldn't find that goal — the filter has been cleared.",
  },

  // Goal view modal (activity log)
  'goalView.title': { en: 'Goal', beanie: 'goal' },
  'goalView.activity': { en: 'Activity', beanie: 'activity' },
  'goalView.noActivity': {
    en: 'No contributions yet — automated transactions and manual contributions will show here.',
    beanie: 'no beans added yet — contributions will show up here.',
  },
  'goalView.viewAll': { en: 'View all →', beanie: 'view all →' },
  'goalView.notFound': {
    en: "Hmm, we couldn't find that goal. It may have been deleted.",
    beanie: "hmm, we couldn't find that goal — it may have been deleted.",
  },
  'goalView.progressLabel': { en: 'Progress', beanie: 'progress' },
  'goalView.deadlineLabel': { en: 'Target date', beanie: 'target date' },
  'goalView.priorityLabel': { en: 'Priority', beanie: 'priority' },
  'goalView.adjustedBy': { en: 'Contribution by {name}', beanie: 'contribution by {name}' },
  'goalView.adjustedByYou': { en: 'Your contribution', beanie: 'your contribution' },

  // Goal quick-contribute modal
  'goalContribute.title': { en: 'Contribute to goal', beanie: 'contribute to goal' },
  'goalContribute.amountLabel': { en: 'Amount', beanie: 'amount' },
  'goalContribute.amountPlaceholder': { en: 'e.g. 50', beanie: 'e.g. 50' },
  'goalContribute.noteLabel': { en: 'Note (optional)', beanie: 'note (optional)' },
  'goalContribute.notePlaceholder': {
    en: "e.g. mom's birthday money, bonus, savings from groceries",
    beanie: "e.g. mom's birthday money, bonus, savings from groceries",
  },
  'goalContribute.button': { en: 'Contribute', beanie: 'contribute' },
  'goalContribute.successToast': {
    en: '🎉 Contribution added!',
    beanie: '🎉 contribution added!',
  },
  'goalContribute.undoLabel': { en: 'Undo', beanie: 'undo' },
  'goalContribute.revertedToast': {
    en: 'Contribution reverted.',
    beanie: 'contribution reverted.',
  },
  'goalContribute.undoFailed': {
    en: "We couldn't undo that contribution — the goal may have been deleted.",
    beanie: "we couldn't undo that contribution — the goal may have been deleted.",
  },
  'goalContribute.error.noAuthor': {
    en: "We couldn't record who's contributing.",
    beanie: "we couldn't record who's contributing.",
  },
  'goalContribute.error.noAuthorHelp': {
    en: 'No signed-in family member was found. Sign in and try again.',
    beanie: 'no signed-in member was found. sign in and try again.',
  },
  'goalContribute.deleteConfirmTitle': {
    en: 'Delete this contribution?',
    beanie: 'delete this contribution?',
  },
  'goalContribute.deleteConfirmMessage': {
    en: "This will subtract it from your goal's progress.",
    beanie: "this will subtract it from your goal's progress.",
  },

  // Milestone celebration
  'celebration.goalMilestone': {
    en: 'Milestone reached — keep going!',
    beanie: 'milestone reached — keep going!',
  },

  // Generic fallbacks used by transactionLabel
  'family.unknownMember': { en: 'Unknown', beanie: 'unknown' },
  // Natural-reading inline variant — for messages where the member name
  // is interpolated into a sentence (e.g. "Don't forget: Antibiotics for
  // {member}"). "Unknown" reads awkwardly there; "a family member" keeps
  // the sentence flowing while still signalling the data is missing.
  'family.unknownMemberInline': {
    en: 'a family member',
    beanie: 'a family member',
  },
  'family.unknownAccount': { en: 'Unknown account', beanie: 'unknown account' },

  // Account categories & subtypes (used in AccountCategoryPicker)
  'accounts.cat.bank': { en: 'Bank', beanie: 'bank' },
  'accounts.cat.investment': { en: 'Investment', beanie: 'investment' },
  'accounts.cat.retirement': { en: 'Retirement', beanie: 'retirement' },
  'accounts.cat.cash': { en: 'Cash', beanie: 'cash' },
  'accounts.cat.loan': { en: 'Loan', beanie: 'loan' },
  'accounts.cat.other': { en: 'Other', beanie: 'other' },
  'accounts.subtype.savings': { en: 'Savings', beanie: 'savings' },
  'accounts.subtype.checking': { en: 'Checking', beanie: 'checking' },
  'accounts.subtype.creditCard': { en: 'Credit Card', beanie: 'credit card' },
  'accounts.subtype.brokerage': { en: 'Brokerage', beanie: 'brokerage' },
  'accounts.subtype.crypto': { en: 'Crypto', beanie: 'crypto' },
  'accounts.subtype.retirement': { en: 'Retirement', beanie: 'retirement' },
  'accounts.subtype.401k': { en: '401k', beanie: '401k' },
  'accounts.subtype.ira': { en: 'IRA', beanie: 'ira' },
  'accounts.subtype.rothIra': { en: 'ROTH IRA', beanie: 'roth ira' },
  'accounts.subtype.beneIra': { en: 'BENE IRA', beanie: 'bene ira' },
  'accounts.subtype.kidsIra': { en: 'Kids IRA', beanie: 'kids ira' },
  'accounts.subtype.retirementGeneral': { en: 'Retirement', beanie: 'retirement' },
  'accounts.subtype.education': { en: 'Education', beanie: 'education' },
  'accounts.subtype.collegeFund529': { en: 'College Fund (529)', beanie: 'college fund (529)' },
  'accounts.subtype.educationSavings': { en: 'Education Savings', beanie: 'education savings' },
  'modal.accountOwner': { en: 'Account Owner', beanie: 'account owner' },

  'accounts.pageTitle': { en: 'Our Accounts', beanie: 'our bean jars' },
  'accounts.subtitleCounts': {
    en: '{members} members · {accounts} accounts',
    beanie: '{members} members · {accounts} accounts',
  },
  'accounts.groupByMember': { en: 'Member', beanie: 'member' },
  'accounts.groupByCategory': { en: 'Category', beanie: 'category' },
  'accounts.addAnAccount': { en: 'Add an Account', beanie: 'add a bean jar' },
  'accounts.assetClass.cash': { en: 'Cash', beanie: 'cash' },
  'accounts.assetClass.investments': { en: 'Investments', beanie: 'investments' },
  'accounts.liabilityClass.creditCards': { en: 'Credit Cards', beanie: 'credit cards' },
  'accounts.liabilityClass.loans': { en: 'Loans', beanie: 'loans' },

  // Transactions
  'transactions.title': { en: 'Transactions', beanie: 'transaction' },
  'transactions.subtitle': {
    en: 'Track your income and expenses',
    beanie: 'watch your beans come and go',
  },
  'transactions.addTransaction': { en: '+ Add Transaction', beanie: '+ add transaction' },
  'transactions.editTransaction': { en: 'Edit Transaction', beanie: 'edit transaction' },
  'transactions.deleteTransaction': { en: 'Delete Transaction', beanie: 'remove transaction' },
  'transactions.noTransactions': {
    en: 'No transactions recorded yet.',
    beanie: 'no bean moves recorded yet.',
  },
  'transactions.getStarted': {
    en: 'Click "Add Transaction" to get started.',
    beanie: 'click "add bean move" to start tracking.',
  },
  'transactions.allTransactions': { en: 'All Transactions', beanie: 'all transactions' },
  'transactions.thisMonthIncome': { en: 'This Month Income', beanie: 'beans in this month' },
  'transactions.thisMonthExpenses': { en: 'This Month Expenses', beanie: 'beans out this month' },
  'transactions.netCashFlow': { en: 'Net Cash Flow', beanie: 'net bean flow' },
  'transactions.oneTime': { en: 'One Time Transactions', beanie: 'one-off transaction' },
  'transactions.recurringTransactions': {
    en: 'Recurring Transactions',
    beanie: 'regular bean moves',
  },
  'transactions.addRecurring': { en: 'Add Recurring', beanie: 'add recurring' },
  'transactions.type.income': { en: 'Income', beanie: 'income' },
  'transactions.type.expense': { en: 'Expense', beanie: 'expense' },
  'transactions.type.transfer': { en: 'Transfer', beanie: 'transfer' },
  'transactions.type.balance_adjustment': {
    en: 'Balance adjustment',
    beanie: 'balance adjustment',
  },

  // Assets
  'assets.title': { en: 'Assets', beanie: 'big beans' },
  'assets.subtitle': {
    en: 'Track your property, vehicles, and valuables',
    beanie: 'your biggest stuff — property, vehicles, and more',
  },
  'assets.addAsset': { en: '+ Add Asset', beanie: '+ add asset' },
  'assets.addAnAsset': { en: 'Add an asset', beanie: 'add an asset' },
  'assets.editAsset': { en: 'Edit Asset', beanie: 'edit asset' },
  'assets.deleteAsset': { en: 'Delete Asset', beanie: 'delete asset' },
  'assets.noAssets': { en: 'No assets yet', beanie: 'no stuff created yet' },
  'assets.getStarted': {
    en: 'Get started by adding your first asset',
    beanie: 'add your first big bean!',
  },
  'assets.assetName': { en: 'Asset Name', beanie: 'asset name' },
  'assets.assetType': { en: 'Asset Type', beanie: 'asset type' },
  'assets.includeInNetWorthDesc': {
    en: "Count this asset towards your family's net worth",
    beanie: "count this asset towards your pod's net worth",
  },
  'assets.hasLoan': { en: 'Has a Loan', beanie: 'has a loan' },
  'assets.hasLoanDesc': {
    en: 'Track mortgage, auto loan, or other financing',
    beanie: 'track mortgage, auto loan, or other financing',
  },
  'assets.loanDetails': { en: 'Loan Details', beanie: 'loan details' },
  'assets.originalLoanAmount': { en: 'Original Loan Amount', beanie: 'original loan amount' },
  'assets.outstandingBalance': { en: 'Outstanding Balance', beanie: 'outstanding balance' },
  'assets.interestRate': { en: 'Interest Rate (%)', beanie: 'interest rate (%)' },
  'assets.monthlyPayment': { en: 'Monthly Payment', beanie: 'monthly payment' },
  'assets.loanTerm': { en: 'Loan Term (months)', beanie: 'loan term (months)' },
  'assets.lender': { en: 'Lender', beanie: 'lender' },
  'assets.loanStartDate': { en: 'Loan Start Date', beanie: 'loan start date' },
  'assets.purchaseDate': { en: 'Purchase Date', beanie: 'purchase date' },
  'assets.type.real_estate': { en: 'Real Estate', beanie: 'real estate' },
  'assets.type.vehicle': { en: 'Vehicle', beanie: 'vehicle' },
  'assets.type.boat': { en: 'Boat', beanie: 'boat' },
  'assets.type.jewelry': { en: 'Jewelry', beanie: 'jewelry' },
  'assets.type.electronics': { en: 'Electronics', beanie: 'electronics' },
  'assets.type.equipment': { en: 'Equipment', beanie: 'equipment' },
  'assets.type.art': { en: 'Art', beanie: 'art' },
  'assets.type.investment': { en: 'Investment', beanie: 'investment' },
  'assets.type.crypto': { en: 'Cryptocurrency', beanie: 'cryptocurrency' },
  'assets.type.collectible': { en: 'Collectible', beanie: 'collectible' },
  'assets.type.other': { en: 'Other', beanie: 'other' },
  'assets.equity': { en: 'Equity', beanie: 'equity' },
  'assets.activeLoans': { en: 'active loans', beanie: 'active loans' },
  'assets.afterLoanDeductions': { en: 'After loan deductions', beanie: 'after loan deductions' },
  'assets.overall': { en: 'overall', beanie: 'overall' },

  // Goals
  'goals.title': { en: 'Goals', beanie: 'beanie goals' },
  'goals.subtitle': {
    en: 'Set and track your financial goals',
    beanie: 'plant a goal and watch it grow',
  },
  'goals.addGoal': { en: '+ Add Goal', beanie: '+ add goal' },
  'goals.editGoal': { en: 'Edit Goal', beanie: 'edit goal' },
  'goals.deleteGoal': { en: 'Delete Goal', beanie: 'delete goal' },
  'goals.noGoals': { en: 'No goals set yet.', beanie: 'no goals planted yet.' },
  'goals.getStarted': {
    en: 'Click "Add Goal" to create your first financial goal.',
    beanie: 'click "add goal" to plant your first bean dream!',
  },
  'goals.allGoals': { en: 'All Goals', beanie: 'all goals' },
  'goals.activeGoals': { en: 'Active Goals', beanie: 'ongoing goals' },
  'goals.completedGoals': { en: 'Completed Goals', beanie: 'completed goals!' },
  'goals.overdueGoals': { en: 'Overdue Goals', beanie: 'overdue goals' },
  'goals.goalName': { en: 'Goal Name', beanie: 'goal name' },
  'goals.goalType': { en: 'Goal Type', beanie: 'goal type' },
  'goals.assignTo': { en: 'Assign to', beanie: 'assign to' },
  'goals.familyWide': { en: 'Family-wide goal', beanie: 'a goal for your whole pod' },
  'goals.deadlineOptional': { en: 'Deadline (Optional)', beanie: 'deadline (optional)' },
  'goals.type.savings': { en: 'Savings', beanie: 'saving beans' },
  'goals.type.debt_payoff': { en: 'Debt Payoff', beanie: 'debt payoff' },
  'goals.type.investment': { en: 'Investment', beanie: 'investment' },
  'goals.type.vacation': { en: 'Vacation', beanie: 'vacation' },
  'goals.type.vehicle': { en: 'Vehicle', beanie: 'vehicle' },
  'goals.type.home': { en: 'Home', beanie: 'home' },
  'goals.type.education': { en: 'Education', beanie: 'education' },
  'goals.type.emergency': { en: 'Emergency Fund', beanie: 'emergency fund' },
  'goals.type.purchase': { en: 'Other Purchase', beanie: 'saving for' },
  'goals.priority.label': { en: 'priority', beanie: 'priority' },
  'goals.priority.low': { en: 'Low', beanie: 'low' },
  'goals.priority.medium': { en: 'Medium', beanie: 'medium' },
  'goals.priority.high': { en: 'High', beanie: 'high' },
  'goals.priority.critical': { en: 'Critical', beanie: 'critical' },
  'goals.progress': { en: 'Progress', beanie: 'growth' },
  'goals.deadline': { en: 'Deadline', beanie: 'deadline' },
  'goals.reopenGoal': { en: 'Reopen Goal', beanie: 'replant this beanie!' },
  'goals.noCompletedGoals': { en: 'No completed goals yet.', beanie: 'no goals completed yet.' },
  'goals.completedOn': { en: 'Completed', beanie: 'done' },
  'goals.achievedGoals': { en: 'Achieved Goals', beanie: 'achieved goals' },
  'goals.needsAttention': { en: 'Needs Attention', beanie: 'needs attention' },
  'goals.groupByMember': { en: 'By Member', beanie: 'by member' },
  'goals.groupByPriority': { en: 'By Priority', beanie: 'by priority' },
  'goals.addAGoal': { en: 'Add a goal', beanie: 'plant a goal' },
  'goals.almostThere': { en: 'Almost There!', beanie: 'almost there!' },
  'goals.letsCatchUp': { en: "Let's catch up", beanie: "let's catch up" },
  'goals.encourage.planted': {
    en: 'Just planted — every bean counts!',
    beanie: 'just planted — every bean counts!',
  },
  'goals.encourage.growing': {
    en: 'Halfway there — keep growing!',
    beanie: 'halfway there — keep growing!',
  },
  'goals.encourage.pastHalf': {
    en: 'Past the halfway mark — amazing!',
    beanie: 'past the halfway mark — amazing!',
  },
  'goals.encourage.almostThere': {
    en: 'So close — just {remaining} to go!',
    beanie: 'so close — just {remaining} to go!',
  },
  'goals.encourage.overdue': {
    en: 'A little behind — no worries, keep going!',
    beanie: 'a little behind — no worries, keep going!',
  },
  'goals.achieved': { en: 'Achieved!', beanie: 'achieved!' },

  // Goal Link (transaction-to-goal allocation)
  'goalLink.title': { en: 'Link to Goal', beanie: 'link to goal' },
  'goalLink.hintIntro': {
    en: 'When linked, each incoming payment automatically contributes towards this goal. Choose how much:',
    beanie:
      'when linked, each incoming payment automatically goes towards this goal. choose how much:',
  },
  'goalLink.hintPercentage': {
    en: 'Percentage — a share of every payment (e.g. 20% of each payday)',
    beanie: 'percentage — a share of every payment (e.g. 20% of each payday)',
  },
  'goalLink.hintFixed': {
    en: 'Fixed amount — the same amount from every payment, up to the remaining goal balance',
    beanie: 'fixed amount — the same amount from every payment, up to the remaining goal balance',
  },
  'goalLink.selectGoal': { en: 'Select Goal', beanie: 'pick a goal' },
  'goalLink.allocMode': { en: 'Contribution', beanie: 'contribution' },
  'goalLink.percentage': { en: 'Percentage', beanie: 'percentage' },
  'goalLink.fixedAmount': { en: 'Fixed Amount', beanie: 'fixed amount' },
  'goalLink.capped': { en: 'Reduced to meet goal', beanie: 'reduced to meet goal' },
  'goalLink.noGoals': {
    en: 'No active goals in this currency',
    beanie: 'no active goals in this currency',
  },

  // Transaction — Link Payment
  'txLink.linkPayment': { en: 'Link Payment', beanie: 'link payment' },
  'txLink.quickLinkPrompt': {
    en: 'Link to a loan or activity?',
    beanie: 'link to a loan or activity?',
  },
  'txLink.hintLinkPaymentIntro': {
    en: 'Link this outgoing payment to an activity or loan:',
    beanie: 'link this outgoing payment to an activity or loan:',
  },
  'txLink.hintLinkPaymentActivity': {
    en: 'Activity — tracks the cost against a family activity (e.g. swim class, music lesson). The payment appears on the activity timeline.',
    beanie:
      'activity — tracks the cost against a family activity. the payment shows on the activity timeline.',
  },
  'txLink.hintLinkPaymentLoan': {
    en: 'Loan — each payment is automatically split into interest and principal using standard amortization, reducing the outstanding loan balance over time.',
    beanie:
      'loan — each payment is split into interest and principal, reducing the loan balance over time.',
  },
  'txLink.activity': { en: 'Activity', beanie: 'activity' },
  'txLink.loan': { en: 'Loan', beanie: 'loan' },
  'txLink.selectLoan': { en: 'Select a Loan', beanie: 'pick a loan' },
  'txLink.noLoans': { en: 'No Active Loans', beanie: 'no loans around' },
  'txLink.interestPortion': { en: 'Interest', beanie: 'interest' },
  'txLink.principalPortion': { en: 'Principal', beanie: 'principal' },
  'txLink.remainingBalance': { en: 'Remaining', beanie: 'remaining' },
  'txLink.amortizationBreakdown': { en: 'Amortization Breakdown', beanie: 'payment split' },
  'txLink.amountLocked': {
    en: 'Amount set by linked payment',
    beanie: 'amount set by linked payment',
  },
  'txLink.extraPaymentNote': {
    en: 'Extra payment \u2014 full amount goes to principal',
    beanie: 'extra payment \u2014 all goes to principal',
  },
  'txLink.linkedLoan': { en: 'Linked Loan', beanie: 'linked loan' },
  'txLink.linkedActivity': { en: 'Linked Activity', beanie: 'linked activity' },
  'txLink.monthlyTransaction': { en: 'Monthly Transaction', beanie: 'monthly transaction' },
  'txLink.recentTransactions': { en: 'Recent Transactions', beanie: 'recent transactions' },
  'txLink.linkedTransactions': { en: 'Linked Transactions', beanie: 'linked transactions' },
  'txLink.hintDirection': {
    en: 'Linked payments are always outgoing. To change, remove the link from the activity or loan.',
    beanie: 'linked payments are always outgoing',
  },
  'txLink.hintCurrency': {
    en: 'Currency is set by the linked activity or loan and cannot be changed here.',
    beanie: 'currency is set by the linked item',
  },
  'txLink.hintFrequency': {
    en: 'Frequency is managed by the linked activity or loan. Edit the source to change.',
    beanie: 'frequency is managed by the linked item',
  },
  'txLink.hintSchedule': {
    en: 'Schedule dates are managed by the linked activity or loan.',
    beanie: 'schedule is managed by the linked item',
  },
  'txLink.hintLinkedActivity': {
    en: 'This transaction is linked to the activity above. To unlink, disable the monthly payment from the activity.',
    beanie: 'linked to the activity above — disable monthly payment to unlink',
  },
  'txLink.hintLinkedLoan': {
    en: 'This transaction is linked to the loan above. Payments automatically reduce the outstanding balance.',
    beanie: 'linked to the loan above — payments reduce the balance',
  },
  'txLink.hintDateView': {
    en: 'Date is managed by the recurring schedule and cannot be changed for individual transactions.',
    beanie: 'date is managed by the recurring schedule',
  },
  'txLink.hintAmortizationIntro': {
    en: 'Each payment is split into interest and principal using standard amortization:',
    beanie: 'Each payment is split into interest and principal using standard amortization:',
  },
  'txLink.hintAmortizationInterest': {
    en: 'Interest = outstanding balance \u00d7 (annual rate \u00f7 12). This is the cost of borrowing for the month.',
    beanie:
      'Interest = outstanding balance \u00d7 (annual rate \u00f7 12). This is the cost of borrowing for the month.',
  },
  'txLink.hintAmortizationPrincipal': {
    en: 'Principal = payment \u2212 interest. This portion reduces your outstanding balance.',
    beanie: 'Principal = payment \u2212 interest. This portion reduces your outstanding balance.',
  },
  'txLink.hintAmortizationOverTime': {
    en: 'As the balance decreases, more of each payment goes to principal and less to interest.',
    beanie:
      'As the balance decreases, more of each payment goes to principal and less to interest.',
  },

  // Recurring Payment Prompt
  'recurringPrompt.createPayment': {
    en: 'Create Monthly Payment',
    beanie: 'create monthly payment',
  },
  'recurringPrompt.createPaymentHint': {
    en: 'Enable this to automatically create a recurring monthly transaction linked to this item. This helps you accurately track your spending each month and keeps your payments and activities connected — so you always know where your money is going.',
    beanie:
      'Enable this to automatically create a recurring monthly transaction linked to this item. This helps you accurately track your spending each month and keeps your payments and activities connected — so you always know where your money is going.',
  },
  'recurringPrompt.createOneTimePayment': {
    en: 'Create One-Time Payment',
    beanie: 'create one-time payment',
  },
  'recurringPrompt.createOneTimePaymentHint': {
    en: 'Create a single expense transaction for the full amount on the start date. Use this for upfront payments that cover all sessions in the activity.',
    beanie:
      'create a single expense transaction for the full amount on the start date. use this for upfront payments that cover all sessions in the activity.',
  },
  'recurringPrompt.payFrom': { en: 'Pay From', beanie: 'pay from' },
  'recurringPrompt.paymentCreated': {
    en: 'Monthly Payment Created',
    beanie: 'monthly payment created',
  },
  'recurringPrompt.paymentCreatedDetail': {
    en: 'A recurring payment has been set up for this activity',
    beanie: 'a recurring payment has been set up for this activity',
  },
  'recurringPrompt.viewTransactions': {
    en: 'View Transactions',
    beanie: 'view transactions',
  },
  'recurringPrompt.paymentRemoved': {
    en: 'Monthly Payment Removed',
    beanie: 'monthly payment removed',
  },
  'recurringPrompt.paymentRemovedDetail': {
    en: 'The recurring payment and all future transactions have been removed for this activity',
    beanie: 'the recurring payment and all future transactions have been removed',
  },

  // Loan Account Fields
  'loanAccount.details': { en: 'Loan Details', beanie: 'loan details' },
  'loanAccount.interestRate': { en: 'Interest Rate (%)', beanie: 'interest rate (%)' },
  'loanAccount.monthlyPayment': { en: 'Monthly Payment', beanie: 'monthly payment' },
  'loanAccount.loanTerm': { en: 'Loan Term (Months)', beanie: 'loan term (months)' },
  'loanAccount.startDate': { en: 'Loan Start Date', beanie: 'loan start date' },

  // Joint ownership + "for whom" (account form)
  'accounts.jointOwnerAdd': { en: 'Add joint owner', beanie: 'add joint owner' },
  'accounts.jointOwnerRemove': { en: 'Remove joint owners', beanie: 'remove joint owners' },
  'accounts.jointOwners': { en: 'Joint Owners', beanie: 'joint owners' },
  'accounts.forWhom': { en: 'For', beanie: 'for' },

  // Account details (optional reference info under "More Details")
  'accountDetails.section.caption': {
    en: 'Optional. Everything here is safe to leave blank — beanies stores it encrypted in your Family Data File.',
    beanie:
      'optional. everything here is safe to leave blank — beanies stores it encrypted in your family data file.',
  },
  'accountDetails.field.accountNumber': { en: 'Account Number', beanie: 'account number' },
  'accountDetails.field.onlineBankingUrl': {
    en: 'Online Banking URL',
    beanie: 'online banking url',
  },
  'accountDetails.field.onlineBankingUserId': {
    en: 'Online Banking User ID',
    beanie: 'online banking user id',
  },
  'accountDetails.field.notes': { en: 'Notes', beanie: 'notes' },
  'accountDetails.field.notesPlaceholder': {
    en: 'Anything worth remembering about this account…',
    beanie: 'anything worth remembering about this account…',
  },
  'accountDetails.bank.title': { en: 'Bank Details', beanie: 'bank details' },
  'accountDetails.field.routingNumber': {
    en: 'Routing / Sort Code',
    beanie: 'routing / sort code',
  },
  'accountDetails.field.iban': { en: 'IBAN', beanie: 'iban' },
  'accountDetails.field.swiftBic': { en: 'SWIFT / BIC', beanie: 'swift / bic' },
  'accountDetails.field.interestRate': { en: 'Interest Rate (%)', beanie: 'interest rate (%)' },
  'accountDetails.field.interestRateHint': {
    en: 'Annual % — savings accounts.',
    beanie: 'annual % — savings accounts.',
  },
  'accountDetails.card.title': { en: 'Credit Card Details', beanie: 'credit card details' },
  'accountDetails.field.cardNetwork': { en: 'Card Network', beanie: 'card network' },
  'accountDetails.field.cardLast4': { en: 'Last 4 Digits', beanie: 'last 4 digits' },
  'accountDetails.field.cardExpiry': { en: 'Expiry (MM/YY)', beanie: 'expiry (mm/yy)' },
  'accountDetails.field.creditLimit': { en: 'Credit Limit', beanie: 'credit limit' },
  'accountDetails.field.statementDay': { en: 'Statement Day', beanie: 'statement day' },
  'accountDetails.field.paymentDueDay': { en: 'Payment-Due Day', beanie: 'payment-due day' },
  'accountDetails.card.cvvNote': {
    en: 'Your CVV / security code is never stored — beanies keeps only what you need to recognise the card.',
    beanie:
      'your cvv / security code is never stored — beanies keeps only what you need to recognise the card.',
  },
  'accountDetails.crypto.title': { en: 'Wallets', beanie: 'wallets' },
  'accountDetails.crypto.publicOnly': {
    en: 'Public addresses only — never a seed phrase or private key.',
    beanie: 'public addresses only — never a seed phrase or private key.',
  },
  'accountDetails.wallets.walletLabel': { en: 'Wallet', beanie: 'wallet' },
  'accountDetails.wallets.labelField': { en: 'Label', beanie: 'label' },
  'accountDetails.wallets.labelPlaceholder': {
    en: 'e.g. Cold storage — Ledger',
    beanie: 'e.g. cold storage — ledger',
  },
  'accountDetails.wallets.address': { en: 'Public Address', beanie: 'public address' },
  'accountDetails.wallets.addressPlaceholder': { en: '0x… / bc1…', beanie: '0x… / bc1…' },
  'accountDetails.wallets.chain': { en: 'Chain', beanie: 'chain' },
  'accountDetails.wallets.chainOptional': { en: 'Chain (optional)', beanie: 'chain (optional)' },
  'accountDetails.wallets.add': { en: 'Add Wallet', beanie: 'add wallet' },
  'accountDetails.wallets.remove': { en: 'Remove wallet', beanie: 'remove wallet' },
  'accountDetails.err.last4': {
    en: 'Enter the last 4 digits (numbers only).',
    beanie: 'enter the last 4 digits (numbers only).',
  },
  'accountDetails.err.expiry': { en: 'Use MM/YY, e.g. 08/27.', beanie: 'use mm/yy, e.g. 08/27.' },
  'accountDetails.err.day': {
    en: 'Enter a day from 1 to 31.',
    beanie: 'enter a day from 1 to 31.',
  },
  'accountDetails.err.walletIncomplete': {
    en: 'Add both a label and an address, or remove this wallet.',
    beanie: 'add both a label and an address, or remove this wallet.',
  },
  'accountDetails.view.title': { en: 'Account Details', beanie: 'account details' },
  'accountDetails.view.card': { en: 'Card', beanie: 'card' },
  'accountDetails.view.expiry': { en: 'Expiry', beanie: 'expiry' },
  'accountDetails.view.statementDue': { en: 'Statement / Due Day', beanie: 'statement / due day' },
  'accountDetails.view.onlineBanking': { en: 'Online Banking', beanie: 'online banking' },
  'accountDetails.view.userId': { en: 'User ID', beanie: 'user id' },
  'accountDetails.copyAddress': { en: 'Copy address', beanie: 'copy address' },
  'accountDetails.copied': { en: 'Address copied', beanie: 'address copied' },
  'accountDetails.copyFailedTitle': { en: "Couldn't copy", beanie: "couldn't copy" },
  'accountDetails.copyFailedMsg': {
    en: 'Copy the address manually.',
    beanie: 'copy the address manually.',
  },

  // Family
  'family.title': { en: 'Family', beanie: 'the pod' },
  'family.addMember': { en: 'Add Member', beanie: 'add a beanie' },
  'family.editMember': { en: 'Edit Member', beanie: 'edit beanie' },
  'family.deleteMember': { en: 'Delete Member', beanie: 'remove member' },
  'family.noMembers': {
    en: 'No family members yet.',
    beanie: 'your bean pod is empty — add your first beanie!',
  },
  // Shown when a member without edit rights reaches a mutation another way — a quick-add
  // intent, the keyboard, or a view that went stale after their role changed. Info, not
  // error: nothing is broken and they have done nothing wrong.
  // Explicit .one/.other pair — the project's pluralization convention. This was a
  // hardcoded English 'night'/'nights' ternary inside a template EXPRESSION, which the
  // CI-blocking bare-string rule cannot see.
  'travel.gapNights.one': { en: '{count} night', beanie: '{count} night' },
  'travel.gapNights.other': { en: '{count} nights', beanie: '{count} nights' },
  'travel.addAPlan': { en: 'Add a Plan', beanie: 'add a plan' },
  // The "+ Add a Plan" menu chip that starts a list linked to the trip.
  'travel.addList': { en: 'List', beanie: 'list' },
  'travel.calendarStale.title': {
    en: 'Trip Saved, Calendar May Lag',
    beanie: 'trip saved, calendar may lag',
  },
  'travel.calendarStale.message': {
    en: 'Your trip is safe. Refresh the page if the calendar looks out of date.',
    beanie: 'your trip is safe. refresh the page if the calendar looks out of date.',
  },
  'travel.jumpToIdeas': { en: 'Jump to trip ideas', beanie: 'jump to trip ideas' },
  'travel.openTrip': { en: 'Open trip: {name}', beanie: 'open trip: {name}' },
  'travel.segmentGone.title': { en: 'That Booking Is Gone', beanie: 'that booking is gone' },
  'travel.segmentGone.message': {
    en: 'Someone removed this booking while you had it open, so there was nothing to save it to.',
    beanie:
      'someone removed this booking while you had it open, so there was nothing to save it to.',
  },
  'permissions.readOnly.title': { en: 'View Only', beanie: 'view only' },
  'permissions.readOnly.message': {
    en: 'You can look around, but changes are down to the grown-ups who manage this pod.',
    beanie: 'you can look around, but changes are down to the grown-ups who manage this pod.',
  },
  'family.role.owner': { en: 'Owner', beanie: 'head beanie' },
  'family.role.admin': { en: 'Admin', beanie: 'admin beanie' },
  'family.role.member': { en: 'Member', beanie: 'beanie' },
  'family.role.pet': { en: '🐾 Pet Beanie', beanie: '🐾 pet beanie' },
  'family.role.ownerBadge': { en: 'Pod Owner', beanie: 'pod owner' },
  'family.normalizeRolesFailed': {
    en: 'Could not finish updating member roles. Reload the page to try again.',
    beanie: 'could not finish updating member roles. reload to try again.',
  },

  // ── Change Password (Settings → Security & Privacy) ──────────────────────
  'changePassword.tileTitle': { en: 'Password', beanie: 'password' },
  'changePassword.tileDescription': {
    en: 'Change the password you use to unlock your beanpod and sign in.',
    beanie: 'change the password you use to unlock your beanpod and sign in.',
  },
  'changePassword.tileAction': { en: 'Change', beanie: 'change' },
  'changePassword.modalTitle': { en: 'Change Password', beanie: 'change password' },
  'changePassword.modalDescription': {
    en: 'Enter your current password, then choose a new one. Other devices will pick up the change next time they sync.',
    beanie:
      'enter your current password, then choose a new one. other devices will pick up the change next time they sync.',
  },
  'changePassword.currentPassword': { en: 'Current Password', beanie: 'current password' },
  'changePassword.currentPasswordPlaceholder': {
    en: 'Your current password',
    beanie: 'your current password',
  },
  'changePassword.newPassword': { en: 'New Password', beanie: 'new password' },
  'changePassword.newPasswordPlaceholder': {
    en: 'Choose a new password',
    beanie: 'choose a new password',
  },
  'changePassword.confirmNewPassword': {
    en: 'Confirm New Password',
    beanie: 'confirm new password',
  },
  'changePassword.confirmNewPasswordPlaceholder': {
    en: 'Re-enter the new password',
    beanie: 're-enter the new password',
  },
  'changePassword.submit': { en: 'Update Password', beanie: 'update password' },
  'changePassword.success': {
    en: 'Password updated.',
    beanie: 'password updated.',
  },
  'changePassword.error.required': {
    en: 'Please fill in all three fields.',
    beanie: 'please fill in all three fields.',
  },
  'changePassword.error.mismatch': {
    en: "New password and confirmation don't match.",
    beanie: "new password and confirmation don't match.",
  },
  'changePassword.error.sameAsCurrent': {
    en: 'New password must be different from your current one.',
    beanie: 'new password must be different from your current one.',
  },
  'changePassword.error.failed': {
    en: 'Could not update password. Please try again.',
    beanie: 'could not update password. please try again.',
  },
  'changePassword.error.saveFailed': {
    en: "Couldn't save your new password. Nothing changed — your current password still works. Please check your connection and try again.",
    beanie:
      "couldn't save your new password. nothing changed — your current password still works. please check your connection and try again.",
  },
  'changePassword.error.noConnection': {
    en: "You'll need a connection to change your password. Reconnect and try again.",
    beanie: "you'll need a connection to change your password. reconnect and try again.",
  },
  'changePassword.error.rollbackFailed': {
    en: "Something went wrong and we couldn't fully undo the change. Please sign out and back in to be safe, then try again.",
    beanie:
      "something went wrong and we couldn't fully undo the change. please sign out and back in to be safe, then try again.",
  },

  // ── Admin/owner reset of another member's password ────────────────────────
  // Used by ResetMemberPasswordModal. Error keys map 1:1 onto `ResetError`
  // in authStore — adding a new ResetError requires adding a key here.
  'family.resetPin.modalTitle': { en: "Reset {name}'s PIN", beanie: "reset {name}'s pin" },
  'family.resetPin.modalDescription': {
    en: 'Choose a new 6-digit PIN for {name}. They can change it themselves later in Settings.',
    beanie: 'choose a new 6-digit pin for {name}. they can change it later in settings.',
  },
  'family.resetPin.submit': { en: 'Reset PIN', beanie: 'reset pin' },
  'family.resetPin.success': {
    en: "{name}'s PIN has been reset.",
    beanie: "{name}'s pin has been reset.",
  },
  'family.resetPin.warning': {
    en: "{name}'s new PIN works on every family device. Their old PIN stops working on this device right away — other devices update the next time the family data syncs.",
    beanie: "{name}'s new pin works on every family device.",
  },
  // The five `family.resetPassword.*` chrome keys were deleted here: the modal already
  // rendered `family.resetPin.*` for its title, description, warning, submit and success.
  // Shared spinner label while a password change/reset blocks on the durable
  // Drive save (BeanieFormModal `submitting-label`). Used by both rotation modals.
  'auth.passwordRotation.savingLabel': {
    en: 'Saving your new password…',
    beanie: 'saving your new password…',
  },
  'family.resetPin.error.notAuthenticated': {
    en: 'Your session has expired. Sign in again and try.',
    beanie: 'your session has expired. sign in again and try.',
  },
  'family.resetPin.error.memberNotFound': {
    en: "Couldn't find that family member.",
    beanie: "couldn't find that family member.",
  },
  'family.resetPin.error.cannotResetSelf': {
    en: 'Change your own PIN from Settings → Account & Sign-In.',
    beanie: 'change your own pin from settings → account & sign-in.',
  },
  'family.resetPin.error.isPet': {
    en: "Pets don't need a PIN.",
    beanie: "pets don't need a pin.",
  },
  'family.resetPin.error.cannotResetOwner': {
    en: 'The pod owner changes their own PIN from Settings.',
    beanie: 'the pod owner changes their own pin from settings.',
  },
  'family.resetPin.error.notAuthorized': {
    en: "You don't have permission to reset another member's PIN.",
    beanie: "you don't have permission to reset another member's pin.",
  },
  'family.resetPin.error.familyKeyMissing': {
    en: 'Could not load family key — please sign out and back in, then try again.',
    beanie: 'could not load family key — please sign out and back in, then try again.',
  },
  'family.resetPin.error.wrapFailed': {
    en: 'Failed to re-wrap the account key. Please try again.',
    beanie: 'failed to re-wrap the account key. please try again.',
  },
  'family.resetPin.error.updateFailed': {
    en: "Couldn't update their PIN. Nothing was changed. Please try again.",
    beanie: "couldn't update their pin. nothing was changed. please try again.",
  },
  'family.resetPin.error.saveFailed': {
    en: "Couldn't save the new PIN. Nothing changed — their current PIN still works. Please check your connection and try again.",
    beanie:
      "couldn't save the new pin. nothing changed — their current pin still works. please check your connection and try again.",
  },
  'family.resetPin.error.noConnection': {
    en: "You'll need a connection to reset their PIN. Reconnect and try again.",
    beanie: "you'll need a connection to reset their pin. reconnect and try again.",
  },
  'family.resetPin.error.rollbackFailed': {
    en: "Something went wrong and we couldn't fully undo the change. Please sign out and back in to be safe, then try again.",
    beanie:
      "something went wrong and we couldn't fully undo the change. please sign out and back in to be safe, then try again.",
  },
  'family.resetPin.error.unexpected': {
    en: 'Something went wrong. Please try again.',
    beanie: 'something went wrong. please try again.',
  },

  // ── Transfer Ownership ────────────────────────────────────────────────────
  'transferOwnership.entryTitle': {
    en: 'Transfer Pod Ownership',
    beanie: 'transfer pod ownership',
  },
  'transferOwnership.entryDescription': {
    en: 'Hand the super-admin role to another adult in your pod.',
    beanie: 'hand the super-admin role to another adult in your pod.',
  },
  'transferOwnership.pickTitle': { en: 'Choose New Owner', beanie: 'choose new owner' },
  'transferOwnership.pickDescription': {
    en: 'Pick the adult who should become the pod owner. Children and pets cannot be owners.',
    beanie: 'pick the adult who should become the pod owner. children and pets cannot be owners.',
  },
  'transferOwnership.warning': {
    en: "You'll lose super-admin rights. The new owner can revoke any of your permissions, including transferring ownership back to you.",
    beanie:
      "you'll lose super-admin rights. the new owner can revoke any of your permissions, including transferring ownership back to you.",
  },
  'transferOwnership.noEligibleRecipients': {
    en: 'No eligible recipients. Adults must join your pod (set up their account) before they can become owner.',
    beanie:
      'no eligible recipients. adults must join your pod (set up their account) before they can become owner.',
  },
  'transferOwnership.continue': { en: 'Continue', beanie: 'continue' },
  // #80 step-up gate: action-neutral defaults for ReauthChallenge, which is no longer
  // transfer-ownership-only. TransferOwnership passes its own keys to keep its wording.
  'reauth.description': {
    en: 'Confirm it’s really you before continuing.',
    beanie: 'confirm it’s really you before continuing.',
  },
  'reauth.noCredential': {
    en: 'You need a PIN or a password set up before you can do this. Open Settings → Account & Sign-In to add one, then try again.',
    beanie:
      'you need a pin or a password set up before you can do this. open settings → account & sign-in to add one, then try again.',
  },
  'settings.deleteFamilyExportFailed': {
    en: 'Nothing was deleted',
    beanie: 'nothing was deleted',
  },
  'settings.deleteFamilyExportFailedHelp': {
    en: "Your data couldn't be exported, so your family has been left exactly as it was. Try the export again, or untick it if you'd rather continue without a copy.",
    beanie:
      "your data couldn't be exported, so your family has been left exactly as it was. try the export again, or untick it if you'd rather continue without a copy.",
  },
  'settings.deleteFamilyExportCheckTitle': {
    en: 'Did your export save?',
    beanie: 'did your export save?',
  },
  'settings.deleteFamilyExportCheckMsg': {
    en: "Check your files and make sure the export is really there. Once you continue, your family is deleted and this copy is all you'll have.",
    beanie:
      "check your files and make sure the export is really there. once you continue, your family is deleted and this copy is all you'll have.",
  },
  'settings.deleteFamilyExportCheckConfirm': {
    en: "Yes, it's saved",
    beanie: "yes, it's saved",
  },
  'settings.deleteFamilyFailed': {
    en: "Couldn't finish deleting",
    beanie: "couldn't finish deleting",
  },
  'settings.deleteFamilyFailedHelp': {
    en: 'Something went wrong part-way through. Check Settings to see what is left, and try again.',
    beanie:
      'something went wrong part-way through. check settings to see what is left, and try again.',
  },
  'settings.clearDataFailed': {
    en: 'Your data couldn’t be cleared. Nothing was removed — try again in a moment.',
    beanie: 'your data couldn’t be cleared. nothing was removed — try again in a moment.',
  },
  'family.deleteFailed': {
    en: 'That bean couldn’t be removed. Try again in a moment.',
    beanie: 'that bean couldn’t be removed. try again in a moment.',
  },
  'reauth.unavailableTitle': { en: 'Not Ready Yet', beanie: 'not ready yet' },
  'reauth.unavailable': {
    en: 'Your family is still loading, so we can’t check it’s you yet. Give it a moment and try again.',
    beanie: 'your family is still loading, so we can’t check it’s you yet. try again in a moment.',
  },
  'reauth.title': { en: 'Verify Identity', beanie: 'verify identity' },
  'transferOwnership.reauthDescription': {
    en: 'Confirm it’s really you before transferring ownership.',
    beanie: 'confirm it’s really you before transferring ownership.',
  },
  'reauth.passwordDescription': {
    en: 'Enter your password to confirm it is really you.',
    beanie: 'enter your password to confirm it is really you.',
  },
  'reauth.passkeyButton': {
    en: 'Verify with Passkey',
    beanie: 'verify with passkey',
  },
  'reauth.passwordButton': {
    en: 'Use Password Instead',
    beanie: 'use password instead',
  },
  'reauth.verifyButton': { en: 'Verify', beanie: 'verify' },
  // Neutral failure for a verification that THREW (corrupt hash, WebCrypto unavailable)
  // rather than a credential being wrong. Must not name a method: it is reported on the
  // PIN path and the password path, where "Biometric verification failed. Try again or
  // use your PIN." rendered directly under the PIN pad the person had just used.
  'reauth.verifyFailed': {
    en: 'We could not check that just now. Please try again.',
    beanie: 'we could not check that just now. please try again.',
  },
  'reauth.passkeyFailed': {
    en: 'Biometric verification failed. Try again or use your PIN.',
    beanie: 'biometric verification failed. try again or use your pin.',
  },
  'reauth.wrongPassword': {
    en: 'Incorrect password. Try again.',
    beanie: 'incorrect password. try again.',
  },
  'reauth.wrongMember': {
    en: 'That passkey belongs to a different member. Use yours.',
    beanie: 'that passkey belongs to a different member. use yours.',
  },
  'reauth.sessionMissing': {
    en: 'Your session expired. Sign in again to continue.',
    beanie: 'your session expired. sign in again to continue.',
  },
  'reauth.noPassword': {
    en: 'This account has no password on file.',
    beanie: 'this account has no password on file.',
  },
  'transferOwnership.reauthNoCredential': {
    en: 'You need a PIN or a password set up to transfer ownership. Open Settings → Account & Sign-In to add one, then try again.',
    beanie:
      'you need a pin or a password set up to transfer ownership. open settings → account & sign-in to add one, then try again.',
  },
  'transferOwnership.confirmTitle': { en: 'Confirm Transfer', beanie: 'confirm transfer' },
  'transferOwnership.confirmMessage': {
    en: '{name} will become the pod owner. You will become a regular member.',
    beanie: '{name} will become the pod owner. you will become a regular member.',
  },
  'transferOwnership.confirmAction': { en: 'Transfer Ownership', beanie: 'transfer ownership' },
  'transferOwnership.success': {
    en: 'Ownership transferred to {name}.',
    beanie: 'ownership transferred to {name}.',
  },
  'transferOwnership.failed': {
    en: 'Could not transfer ownership. Please try again.',
    beanie: 'could not transfer ownership. please try again.',
  },
  'transferOwnership.invalidTarget': {
    en: 'That member can’t become the owner.',
    beanie: 'that member can’t become the owner.',
  },
  'settings.transferOwnership': { en: 'Transfer Pod Ownership', beanie: 'transfer pod ownership' },
  'settings.transferOwnershipDesc': {
    en: 'Move the super-admin role to another adult.',
    beanie: 'move the super-admin role to another adult.',
  },
  'settings.podOwnershipSection': { en: 'Pod Ownership', beanie: 'pod ownership' },
  'settings.currentOwner': { en: 'Current owner', beanie: 'current owner' },
  'settings.transferOwnershipAction': {
    en: 'Transfer ownership…',
    beanie: 'transfer ownership…',
  },
  'family.email': { en: 'Email', beanie: 'email' },
  'family.gender': { en: 'Gender', beanie: 'gender' },
  'family.gender.male': { en: 'Male', beanie: 'boy beanie' },
  'family.gender.female': { en: 'Female', beanie: 'girl beanie' },
  'family.gender.other': { en: 'Other', beanie: 'other' },
  'family.ageGroup': { en: 'Age Group', beanie: 'age group' },
  'family.ageGroup.adult': { en: 'Adult', beanie: 'big beanie' },
  'family.ageGroup.child': { en: 'Child', beanie: 'little beanie' },
  'family.dateOfBirth': { en: 'Date of Birth', beanie: 'beanie birthday' },
  'family.dateOfBirth.month': { en: 'Month', beanie: 'month' },
  'family.dateOfBirth.day': { en: 'Day', beanie: 'day' },
  'family.dateOfBirth.year': { en: 'Year (optional)', beanie: 'year (optional)' },
  'family.avatarPreview': { en: 'Avatar Preview', beanie: 'your beanie' },

  // Reports
  'reports.title': { en: 'Reports', beanie: 'bean reports' },
  'reports.subtitle': {
    en: 'Visualize your financial data with charts and reports',
    beanie: 'see how your beanies are growing',
  },
  'reports.noData': {
    en: 'No data available for reports yet.',
    beanie: 'no beanies to make a report yet!',
  },
  'reports.familyMember': { en: 'Family Member', beanie: 'family member' },
  'reports.netWorthOverTime': { en: 'Net Worth Over Time', beanie: 'net worth over time' },
  'reports.netWorthDescription': {
    en: 'Projected net worth based on current assets and recurring transactions',
    beanie: 'how your bean patch could grow',
  },
  'reports.currentNetWorth': { en: 'Current Net Worth', beanie: 'net worth now' },
  'reports.projectedNetWorth': { en: 'Projected Net Worth', beanie: 'net worth later' },
  'reports.projectedChange': { en: 'Projected Change', beanie: 'projected change' },
  'reports.incomeVsExpenses': { en: 'Income vs Expenses', beanie: 'beans in vs beans out' },
  'reports.incomeVsExpensesDescription': {
    en: 'Monthly breakdown of income and expenses by category',
    beanie: 'monthly breakdown of beans coming in and going out',
  },
  'reports.totalIncome': { en: 'Total Income', beanie: 'total beans in' },
  'reports.totalExpenses': { en: 'Total Expenses', beanie: 'total beans out' },
  'reports.netCashFlow': { en: 'Net Cash Flow', beanie: 'net bean flow' },

  // Forecast
  'forecast.title': { en: 'Forecast', beanie: 'bean forecast' },
  'forecast.noData': {
    en: 'No data available for forecasting yet.',
    beanie: 'plant some beans first — then we can forecast your harvest!',
  },
  'forecast.comingSoon': {
    en: 'Coming soon to your bean patch',
    beanie: 'coming soon to your bean patch',
  },
  'forecast.comingSoonDescription': {
    en: "We're growing something special. Financial forecasting will help you see where your family is headed.",
    beanie:
      "we're growing something special. financial forecasting will help you see where your beanies are headed.",
  },
  'forecast.feature.projections': {
    en: 'Recurring transaction projections',
    beanie: 'recurring transaction projections',
  },
  'forecast.feature.cashFlow': {
    en: 'Cash flow forecast (3, 6, and 12 months)',
    beanie: 'cash flow forecast (3, 6, and 12 months)',
  },
  'forecast.feature.goals': {
    en: 'Goal achievement projections',
    beanie: 'goal achievement projections',
  },
  'forecast.feature.scenarios': {
    en: '"What if" scenario simulation',
    beanie: '"what if" scenario simulation',
  },

  // Settings
  'settings.title': { en: 'Settings', beanie: 'settings' },
  'settings.subtitle': { en: 'Configure your app preferences', beanie: 'tune your beanie patch' },
  'settings.general': { en: 'General', beanie: 'general' },
  'settings.editProfile': { en: 'Edit Profile', beanie: 'edit profile' },
  // Discord moved out of the settings-card grid to a standalone CTA at the
  // bottom of the page — joining a community is an invitation, not a
  // preference to configure.
  'settings.discordCta': { en: 'Come say hello on Discord', beanie: 'come say hello on discord' },
  'settings.discordCtaDesc': {
    en: 'Meet other families, ask us anything, help decide what we build next',
    beanie: 'meet other families, ask us anything, help decide what we build next',
  },
  'settings.discordCtaAction': { en: 'Join', beanie: 'join' },
  'settings.card.reminders': { en: 'Reminders', beanie: 'reminders' },
  'settings.card.remindersDesc': {
    en: 'Notification timing for activities, travel & to-dos',
    beanie: 'when we nudge you',
  },
  'settings.card.appearance': { en: 'Appearance', beanie: 'appearance' },
  'settings.card.appearanceDesc': { en: 'Theme & display preferences', beanie: 'how things look' },
  'settings.card.currency': { en: 'Currency & Rates', beanie: 'currency & rates' },
  'settings.card.currencyDesc': {
    en: 'Base currency & exchange rates',
    beanie: 'your bean currency',
  },
  'settings.card.account': { en: 'Account & Sign-In', beanie: 'account & sign-in' },
  'settings.card.accountDesc': {
    en: 'Password, PIN, and biometrics',
    beanie: 'password, pin, biometrics',
  },
  'settings.card.security': { en: 'Security & Recovery', beanie: 'security & recovery' },
  'settings.card.securityDesc': {
    en: 'Device trust, recovery kit, emergencies',
    beanie: 'device trust, recovery kit, emergencies',
  },
  'settings.accountModal.title': { en: 'Account & Sign-In', beanie: 'account & sign-in' },
  'settings.card.familyMembers': { en: 'Family Members', beanie: 'family members' },
  'settings.card.familyMembersDesc': { en: 'Manage your family', beanie: 'manage your pod' },
  'settings.card.familyData': { en: 'Family Data', beanie: 'family data' },
  'settings.card.familyDataDesc': { en: 'Cloud storage & sync', beanie: 'your family file & sync' },
  'settings.card.dataManagement': { en: 'Data Management', beanie: 'data management' },
  'settings.card.dataManagementDesc': { en: 'Export & clear data', beanie: 'export & clear data' },
  'settings.card.countryHolidays': { en: 'Region & Holidays', beanie: 'region & holidays' },
  'settings.card.countryHolidaysDesc': {
    en: 'Your country, home time zone, home town for the weather, and public holidays',
    beanie: 'your country, home time zone, home town for the weather, and public holidays',
  },
  'settings.quickToggles': { en: 'Quick Settings', beanie: 'quick settings' },
  'settings.darkMode': { en: 'Dark Mode', beanie: 'dark mode' },
  'settings.darkModeDescription': {
    en: 'Switch to a darker color scheme that is easier on the eyes',
    beanie: 'switch to a darker color scheme that is easier on the eyes',
  },
  'settings.baseCurrency': { en: 'Base Currency', beanie: 'base currency' },
  'settings.baseCurrencyHint': {
    en: 'Your primary currency for displaying totals and conversions',
    beanie: 'your primary currency for displaying totals and conversions',
  },
  'settings.displayCurrency': { en: 'Display Currency', beanie: 'display currency' },
  'settings.theme': { en: 'Theme', beanie: 'theme' },
  'settings.theme.light': { en: 'Light', beanie: 'light' },
  'settings.theme.dark': { en: 'Dark', beanie: 'dark' },
  'settings.theme.system': { en: 'System', beanie: 'system' },
  'settings.themeHint': {
    en: 'Choose your preferred color scheme',
    beanie: 'choose your preferred color scheme',
  },
  'settings.textSize': { en: 'Text Size', beanie: 'text size' },
  'settings.textSize.normal': { en: 'Normal', beanie: 'normal' },
  'settings.textSize.large': { en: 'Large', beanie: 'large' },
  'settings.textSizeHint': {
    en: 'Make text and buttons easier to read',
    beanie: 'make text and buttons easier to read',
  },
  'settings.persistFailed': {
    en: "Couldn't save your preference",
    beanie: "couldn't save your preference",
  },
  'common.retry': { en: 'Retry', beanie: 'retry' },
  'settings.weekStart': { en: 'Week Starts On', beanie: 'week starts on' },
  'settings.weekStart.sunday': { en: 'Sunday', beanie: 'sunday' },
  'settings.weekStart.monday': { en: 'Monday', beanie: 'monday' },
  'settings.weekStartHint': {
    en: 'Choose which day the calendar week starts on',
    beanie: 'choose which day the calendar week starts on',
  },
  'settings.phoneMonthDensity': { en: 'Month Grid on a Phone', beanie: 'month grid on a phone' },
  'settings.phoneMonthDensityHint': {
    en: "What each day shows in the phone's month grid. Pinching the grid changes it too.",
    beanie: "what each day shows in the phone's month grid. pinching the grid changes it too.",
  },
  'settings.country': { en: 'Country', beanie: 'country' },
  'settings.countryNotSet': { en: 'Not set', beanie: 'not set' },
  'settings.countryHelp': {
    en: "We'll show your country's public holidays on the Family Planner. Your country and time zone stay in your family file.",
    beanie:
      "we'll show your country's public holidays on the family planner. your country and time zone stay in your family file.",
  },
  'settings.homeTimeZone': { en: 'Home Time Zone', beanie: 'home time zone' },
  'settings.homeTimeZoneHelp': {
    en: 'Google Calendar sync and imports use this time zone, wherever each device is.',
    beanie: 'google calendar sync and imports use this time zone, wherever each device is.',
  },
  'settings.homeTimeZoneNotSet': {
    en: "Not set (this device's time zone)",
    beanie: "not set (this device's time zone)",
  },
  'settings.showPublicHolidays': {
    en: 'Show public holidays on the planner',
    beanie: 'show public holidays on the planner',
  },
  'settings.showPublicHolidaysNeedsCountry': {
    en: 'Pick your country first',
    beanie: 'pick your country first',
  },
  'holiday.publicHolidaySuffix': { en: 'public holiday', beanie: 'public holiday' },
  'holiday.observanceNote': {
    en: 'Work and school are probably off — please check!',
    beanie: 'work and school are probably off — please check!',
  },
  'holiday.referenceNote': {
    en: "This is just reference info — it doesn't add anything to your calendar.",
    beanie: "this is just reference info — it doesn't add anything to your calendar.",
  },
  'holiday.upcomingHeading': { en: 'Upcoming holidays', beanie: 'upcoming holidays' },
  'holiday.loadFailedRetryHint': {
    en: "Couldn't load holidays right now — they'll appear once you're back online.",
    beanie: "couldn't load holidays right now — they'll show up once you're back online.",
  },
  'settings.language': { en: 'Language', beanie: 'language' },
  'settings.beanieMode': { en: 'Beanie Mode', beanie: 'get me out of beanie mode' },
  'settings.beanieModeDescription': {
    en: 'Talk like a real beanie!',
    beanie: "what's with all this dumb bean talk?! just give me plain english!",
  },
  'settings.beanieModeDisabled': {
    en: 'Beanie Mode is only available in English',
    beanie: 'sorry, beanie mode is only available in english',
  },
  'settings.soundEffects': { en: 'Sound Effects', beanie: 'sound effects' },
  'settings.soundEffectsDescription': {
    en: 'Play fun sounds for actions and celebrations',
    beanie: 'play fun sounds for actions and celebrations',
  },
  'settings.dailyTips': { en: 'Daily Tips', beanie: 'daily tips' },
  'settings.dailyTipsDescription': {
    en: 'One small tip per day in your notification bell',
    beanie: 'one small tip per day in your notification bell',
  },
  'settings.sync': { en: 'Sync', beanie: 'sync' },
  'settings.fileSync': { en: 'File Sync', beanie: 'file sync' },
  'settings.syncToFile': { en: 'Sync to a File', beanie: 'sync to a file' },
  'settings.syncToFileDescription': {
    en: 'Save your data to a JSON file. Place it in Google Drive, Dropbox, or any synced folder for cloud backup.',
    beanie:
      'save your data to a json file. place it in google drive, dropbox, or any synced folder for cloud backup.',
  },
  'settings.createNewSyncFile': { en: 'Create New Sync File', beanie: 'create new sync file' },
  'settings.loadFromExistingFile': {
    en: 'Load from Existing File',
    beanie: 'load from existing file',
  },
  'settings.syncEnabled': { en: 'Sync Enabled', beanie: 'sync enabled' },
  'settings.autoSync': { en: 'Auto Sync', beanie: 'auto sync' },
  'settings.encryption': { en: 'Encryption', beanie: 'encryption' },
  'settings.exchangeRates': { en: 'Exchange Rates', beanie: 'exchange rates' },
  'settings.aiInsights': { en: 'AI Insights', beanie: 'ai insights' },
  'settings.aiPoweredInsights': { en: 'AI-Powered Insights', beanie: 'bean advisor' },
  'settings.aiComingSoon': {
    en: 'Coming soon - Get personalized financial advice powered by AI',
    beanie: 'coming soon — your very own bean advisor!',
  },
  'settings.dataManagement': { en: 'Data Management', beanie: 'data management' },
  'settings.exportData': { en: 'Export Encrypted Backup', beanie: 'export encrypted backup' },
  'settings.exportDataDescription': {
    en: 'Download your data as an encrypted .beanpod file (password-protected)',
    beanie: 'download your data as an encrypted .beanpod file (password-protected)',
  },
  'settings.clearAllData': { en: 'Clear This Device', beanie: 'clear this device' },
  'settings.clearAllDataDescription': {
    en: 'Remove beanies.family data from this device only. Your family data file and other devices are not affected.',
    beanie:
      'remove beanies.family data from this device only. your family data file and other devices are not affected.',
  },
  'settings.clearData': { en: 'Clear Data', beanie: 'clear data' },
  'settings.clearDataConfirmation': {
    en: 'Remove all beanies.family data from this device? Your family data file stays safe, and you can sign in again any time.',
    beanie:
      'remove all beanies.family data from this device? your family data file stays safe, and you can sign in again any time.',
  },
  'settings.yesDeleteEverything': {
    en: 'Yes, Clear This Device',
    beanie: 'yes, clear this device',
  },
  'settings.reconnectDrive': { en: 'Reconnect', beanie: 'reconnect' },
  'settings.forceSave': { en: 'Force Save', beanie: 'force save' },
  // Three variants, picked by `cacheFailureCause` (src/utils/cacheFailureCause.ts, #100):
  // `.otherTabs` and `.storage` name the cause when it is known; the bare key is the
  // fallback and keeps its hedge ("often") because there the cause genuinely is unknown.
  'settings.cachePersistWarning.otherTabs': {
    en: 'Local cache is not updating, so your data may not survive a page refresh. beanies.family is open in another tab or window, which is stopping this one from saving. Close the other beanies.family tabs, then refresh this one.',
    beanie:
      "local cache isn't saving, so your data might not survive a refresh. beanies.family is open in another tab or window, which is stopping this one from saving. close the other beanies.family tabs, then refresh this one.",
  },
  'settings.cachePersistWarning.storage': {
    en: 'Local cache is not updating, so your data may not survive a page refresh. This browser could not write to local storage: it may be low on space or in private mode. Your saved copy is safe.',
    beanie:
      "local cache isn't saving, so your data might not survive a refresh. this browser couldn't write to local storage: it may be low on space or in private mode. your saved copy is safe.",
  },
  'settings.cachePersistWarning': {
    en: 'Local cache is not updating — your data may not survive a page refresh. This often happens when beanies.family is open in more than one tab. Close the others, then refresh this one. If it keeps happening, your browser may be low on storage or in private mode.',
    beanie:
      "local cache isn't saving — your data might not survive a refresh. this often happens when beanies.family is open in more than one tab. close the others, then refresh this one. if it keeps happening, your browser may be low on storage or in private mode.",
  },
  'sync.durabilityBannerTitle': {
    en: "This device can't save locally right now",
    beanie: "this device can't save locally right now",
  },
  'sync.durabilityBanner': {
    en: 'Recent changes might not survive a refresh on this device. Your saved copy is safe. This often happens when beanies.family is open in more than one tab — close the others, then refresh.',
    beanie:
      'recent changes might not survive a refresh on this device. your saved copy is safe. this often happens when beanies.family is open in more than one tab — close the others, then refresh.',
  },
  'sync.durabilityBanner.otherTabs': {
    en: 'beanies.family is open in another tab or window, which is stopping this one from saving locally. Your saved copy is safe. Close the other beanies.family tabs, then refresh this one.',
    beanie:
      'beanies.family is open in another tab or window, which is stopping this one from saving locally. your saved copy is safe. close the other beanies.family tabs, then refresh this one.',
  },
  'sync.durabilityBanner.storage': {
    en: 'This browser could not write to local storage. It may be low on space or in private mode. Your saved copy is safe.',
    beanie:
      "this browser couldn't write to local storage. it may be low on space or in private mode. your saved copy is safe.",
  },
  'sync.durabilityBannerCta': {
    en: "What's This?",
    beanie: "what's this?",
  },
  'settings.about': { en: 'About', beanie: 'about' },
  'settings.appName': { en: 'beanies.family', beanie: 'beanies.family' },
  'settings.noRatesWarning': {
    en: 'Exchange rates have not been loaded yet. Currency conversions will not work correctly without them.',
    beanie:
      'exchange rates have not been loaded yet. currency conversions will not work correctly without them.',
  },
  'settings.fetchRatesNow': { en: 'Fetch Rates Now', beanie: 'fetch rates now' },
  'settings.switchAnyway': { en: 'Switch Anyway', beanie: 'switch anyway' },
  'settings.ratesFetchFailed': {
    en: 'Could not fetch exchange rates. Check your connection and try again.',
    beanie: 'could not fetch exchange rates. check your connection and try again.',
  },
  'settings.appDescription': {
    en: 'A secure, privacy-focused family finance and planning application.',
    beanie: "a private and secure home for your family's precious beanies",
  },
  'settings.privacyNote': {
    en: 'Your data is always encrypted, both in transit and at rest, and saved to a file you control. Nothing is stored on our servers — your precious financial and family data never leaves your hands.',
    beanie:
      'Your data is always encrypted, both in transit and at rest, and saved to a file you control. Nothing is stored on our servers — your precious financial and family data never leaves your hands.',
  },

  // Self-host vs cloud-host indicator (Settings footer + cloud-only feature tooltips)
  'selfHost.badge.cloud': { en: 'Cloud-hosted version', beanie: 'cloud-hosted version' },
  'selfHost.badge.devBuild': {
    en: 'Self-hosted · Developer build',
    beanie: 'self-hosted · developer build',
  },
  'selfHost.badge.community': {
    en: 'Self-hosted · Community build',
    beanie: 'self-hosted · community build',
  },
  'selfHost.learnMore': { en: 'Learn more', beanie: 'learn more' },
  'selfHost.inviteUnavailableTooltip': {
    en: 'Inviting family members requires the cloud-hosted version of beanies.family.',
    beanie: 'inviting family members requires the cloud-hosted version of beanies.family.',
  },
  'selfHost.driveUnavailableTooltip': {
    en: 'Google Drive sync is not configured in this build. See SELF_HOSTING.md.',
    beanie: 'google drive sync is not configured in this build. see SELF_HOSTING.md.',
  },
  'selfHost.driveUnavailableNoProxyTooltip': {
    en: 'Google Drive sync needs an OAuth proxy. See SELF_HOSTING.md → Path B.',
    beanie: 'google drive sync needs an oauth proxy. see SELF_HOSTING.md → path b.',
  },
  'selfHost.notConfigured': { en: 'Not configured', beanie: 'not configured' },
  'selfHost.localUnsupported': {
    en: "This browser can't store a local file. Open beanies.family in Chrome or Edge on a computer to set up your pod.",
    beanie:
      "this browser can't store a local file. open beanies.family in chrome or edge on a computer to set up your pod.",
  },

  // Form labels
  'form.name': { en: 'Name', beanie: 'name' },
  'form.email': { en: 'Email', beanie: 'email' },
  'form.type': { en: 'Type', beanie: 'type' },
  'form.amount': { en: 'Amount', beanie: 'amount' },
  'form.currency': { en: 'Currency', beanie: 'currency' },
  'form.balance': { en: 'Balance', beanie: 'balance' },
  'form.date': { en: 'Date', beanie: 'date' },
  'form.category': { en: 'Category', beanie: 'category' },
  'family.colorTakenBy': {
    en: "Already {name}'s colour",
    beanie: "already {name}'s colour",
  },
  'family.colorAllTaken': {
    en: 'All colours are taken — {name} will share with {other}.',
    beanie: 'all colours are taken — {name} will share with {other}.',
  },
  'form.description': { en: 'Description', beanie: 'description' },
  'form.account': { en: 'Account', beanie: 'account' },
  'form.selectAccount': { en: 'Select an account', beanie: 'select an account' },
  'form.fromAccount': { en: 'From Account', beanie: 'from account' },
  'form.toAccount': { en: 'To Account', beanie: 'to account' },
  'form.owner': { en: 'Owner', beanie: 'owner' },
  'form.institution': { en: 'Financial Institution', beanie: 'banks' },
  'form.country': { en: 'Country', beanie: 'country' },
  'form.other': { en: 'Other', beanie: 'other' },
  'form.searchInstitutions': { en: 'Search institutions...', beanie: 'find your bank...' },
  'form.searchCountries': { en: 'Search countries...', beanie: 'search countries...' },
  'form.enterCustomName': { en: 'Enter institution name', beanie: 'enter institution name' },
  'form.customBadge': { en: 'Custom', beanie: 'custom' },
  'form.frequency': { en: 'Frequency', beanie: 'frequency' },
  'form.frequency.daily': { en: 'Daily', beanie: 'daily' },
  'form.frequency.weekly': { en: 'Weekly', beanie: 'weekly' },
  'form.frequency.monthly': { en: 'Monthly', beanie: 'monthly' },
  'form.frequency.yearly': { en: 'Yearly', beanie: 'yearly' },
  'form.startDate': { en: 'Start Date', beanie: 'start date' },
  'form.endDate': { en: 'End Date', beanie: 'end date' },
  'form.targetAmount': { en: 'Target Amount', beanie: 'target to reach' },
  'form.currentAmount': { en: 'Current Amount', beanie: 'beans so far' },
  'form.priority': { en: 'Priority', beanie: 'priority' },
  'form.notes': { en: 'Notes', beanie: 'notes' },
  'form.includeInNetWorth': {
    en: 'Include in Net Worth',
    beanie: 'count this in my total net worth',
  },
  'form.isActive': { en: 'Active', beanie: 'active' },
  'form.month': { en: 'Month', beanie: 'month' },
  'form.required': { en: 'Required', beanie: 'required' },

  // Validation messages
  'validation.required': { en: 'This field is required', beanie: 'this field is required' },
  // The "still needed" toast from useFormValidation: shown when Save is tapped while required
  // fields are empty. `{fields}` is the missing fields' own on-screen labels, in page order.
  'form.missing.title': { en: 'A Few Things Are Missing', beanie: 'a few things are missing' },
  'form.missing.message': { en: 'Still needed: {fields}', beanie: 'still needed: {fields}' },
  'validation.invalidEmail': {
    en: 'Please enter a valid email address',
    beanie: 'please enter a valid email address',
  },
  'validation.invalidAmount': {
    en: 'Please enter a valid amount',
    beanie: 'please enter a valid amount',
  },
  'validation.minLength': {
    en: 'Must be at least {min} characters',
    beanie: 'must be at least {min} characters',
  },

  // Confirmation dialogs
  'confirm.delete': {
    en: 'Are you sure you want to delete this item?',
    beanie: 'remove this item for good?',
  },
  'confirm.deleteAccount': {
    en: 'Are you sure you want to delete this account? All associated transactions will also be deleted.',
    beanie: 'delete this account? all its transactions go with it.',
  },
  'confirm.deleteMember': {
    en: 'Are you sure you want to delete this family member?',
    beanie: 'remove this member from your pod?',
  },
  'confirm.unsavedChanges': {
    en: 'You have unsaved changes. Are you sure you want to leave?',
    beanie: "you've got unsaved changes! leave anyway?",
  },

  // Success messages
  'success.saved': { en: 'Changes saved successfully', beanie: 'beanies saved!' },
  'success.created': { en: 'Created successfully', beanie: 'beanie added!' },
  'success.deleted': { en: 'Deleted successfully', beanie: 'gone!' },
  'success.updated': { en: 'Updated successfully', beanie: 'beanies updated!' },

  // Error messages
  'error.generic': {
    en: 'Something went wrong. Please try again.',
    beanie: 'something went wrong. try again?',
  },
  'error.loadFailed': { en: 'Failed to load data', beanie: "couldn't load your data" },
  'error.saveFailed': { en: 'Failed to save changes', beanie: "hmm, couldn't save your changes" },
  'error.deleteFailed': { en: 'Failed to delete', beanie: "couldn't delete that" },
  'error.networkError': {
    en: 'Network error. Please check your connection.',
    beanie: 'no connection — your data is still here though!',
  },
  'error.backgroundRefreshFailed': {
    en: "Couldn't refresh your data",
    beanie: "couldn't refresh your data",
  },
  'error.backgroundRefreshFailedHelp': {
    en: 'Some data may be out of date. Try refreshing the app. If it keeps happening, sign out and sign back in.',
    beanie:
      'some data may be out of date. try refreshing the app. if it keeps happening, sign out and sign back in.',
  },
  'docWorker.updateFailed': {
    en: "We couldn't update your data",
    beanie: "couldn't update your data",
  },
  'error.refreshFailed': {
    en: 'Refresh failed',
    beanie: "couldn't refresh",
  },
  'error.refreshFailedHelp': {
    en: 'Try closing and reopening the app.',
    beanie: 'try closing and reopening the app.',
  },
  'error.supportNotified': {
    en: 'Support has been notified.',
    beanie: 'support has been notified.',
  },
  'error.travelSegmentNotFound': {
    en: "We couldn't open that travel segment",
    beanie: "couldn't open that travel segment",
  },
  'error.travelSegmentNotFoundHelp': {
    en: 'It may have just been removed. Try refreshing the calendar.',
    beanie: 'it may have just been removed. try refreshing the calendar.',
  },
  'error.travelSegmentVanished': {
    en: 'That travel segment was just removed',
    beanie: 'that travel segment was just removed',
  },
  'error.travelSegmentVanishedHelp': {
    en: 'Someone in your family deleted it on another device. We closed the editor.',
    beanie: 'someone in your family deleted it on another device. we closed the editor.',
  },
  'error.translationLoadFailed': {
    en: "We couldn't load translations",
    beanie: "couldn't load translations",
  },
  'error.translationLoadFailedHelp': {
    en: 'Check your connection and try again. The app stays in your previous language until then.',
    beanie:
      'check your connection and try again. the app stays in your previous language until then.',
  },
  'error.unexpectedFailure': {
    en: 'Something went wrong',
    beanie: 'something went wrong',
  },
  'error.unexpectedFailureHelp': {
    en: 'Please refresh and try again. Support has been notified.',
    beanie: 'please refresh and try again. support has been notified.',
  },

  // Not Found (404)
  'notFound.title': { en: 'Not Found', beanie: 'not found' },
  'notFound.heading': { en: 'Oops! This page got lost...', beanie: 'oops! this bean got lost...' },
  'notFound.description': {
    en: "The page you're looking for has wandered off. Let's get you back to your family.",
    beanie: "the page you're looking for has wandered off. let's get you back to your beanies.",
  },
  'notFound.goHome': { en: 'Back to Dashboard', beanie: 'back to dashboard' },

  // No Access (permission denied)
  'noAccess.title': { en: 'No Access', beanie: 'no access' },
  'noAccess.heading': {
    en: 'This area is off-limits',
    beanie: 'this area is off-limits, little bean',
  },
  'noAccess.description': {
    en: "You don't have permission to view this page. Ask a pod manager to update your access.",
    beanie: "you don't have permission to view this page. ask a pod manager to update your access.",
  },
  'noAccess.backToNook': { en: 'Back to the Nook', beanie: 'back to the nook' },
  'settings.adminOnly': {
    en: 'Only a family admin can change this. Ask one if it needs updating.',
    beanie: 'only a family admin can change this. ask one if it needs updating.',
  },

  // Empty states
  'empty.noData': { en: 'No data available', beanie: 'no beans here yet' },
  'empty.noResults': { en: 'No results found', beanie: 'no beans matched your search' },

  // Filter
  'filter.members': { en: 'Members', beanie: 'members' },
  'filter.allMembers': { en: 'All Members', beanie: 'all members' },
  'filter.filteredTo': { en: 'Filtered to: {names}', beanie: 'filtered to: {names}' },

  // Date/Time
  'date.today': { en: 'Today', beanie: 'today' },
  'date.yesterday': { en: 'Yesterday', beanie: 'yesterday' },
  'date.thisWeek': { en: 'This Week', beanie: 'this week' },
  'date.thisMonth': { en: 'This Month', beanie: 'this month' },
  'date.thisYear': { en: 'This Year', beanie: 'this year' },
  'date.tomorrow': { en: 'Tomorrow', beanie: 'tomorrow' },
  'date.pick': { en: 'Pick a Date', beanie: 'pick a date' },
  'date.jumpToToday': { en: 'Jump to Today', beanie: 'jump to today' },
  'date.clear': { en: 'Clear', beanie: 'clear' },
  'date.clearAriaLabel': { en: 'Clear date', beanie: 'clear date' },
  'time.clear': { en: 'Clear', beanie: 'clear' },
  'time.clearAriaLabel': { en: 'Clear time', beanie: 'clear time' },
  'time.done': { en: 'Done', beanie: 'done' },
  'time.recent': { en: 'Recent', beanie: 'recent' },
  'time.morning': { en: 'Morning', beanie: 'morning' },
  'time.afternoon': { en: 'Afternoon', beanie: 'afternoon' },
  'time.evening': { en: 'Evening', beanie: 'evening' },
  'time.night': { en: 'Night', beanie: 'night' },
  'time.nightHours': { en: 'Night Hours', beanie: 'night hours' },
  'time.fiveMinuteSteps': { en: '5-Minute Steps', beanie: '5-minute steps' },
  'time.typePlaceholder': { en: 'Or type a time, like 415p', beanie: 'or type a time, like 415p' },
  'time.typeAriaLabel': { en: 'Type a time', beanie: 'type a time' },
  'time.nextEndTime': { en: 'End Time', beanie: 'end time' },
  'time.enterSets': { en: 'Enter sets {time}', beanie: 'enter sets {time}' },
  'time.typeHint': { en: 'Try 415p, 4:15pm or 1615', beanie: 'try 415p, 4:15pm or 1615' },
  'time.until': { en: 'until {time}', beanie: 'until {time}' },
  'time.backToStart': { en: 'Start {time}', beanie: 'start {time}' },
  'time.duration.30': { en: '30 min', beanie: '30 min' },
  'time.duration.45': { en: '45 min', beanie: '45 min' },
  'time.duration.60': { en: '1 hr', beanie: '1 hr' },
  'time.duration.90': { en: '1½ hr', beanie: '1½ hr' },
  'time.duration.120': { en: '2 hr', beanie: '2 hr' },
  'time.duration.180': { en: '3 hr', beanie: '3 hr' },
  'date.days': { en: 'days', beanie: 'days' },
  'date.currentMonth': { en: 'Current Month', beanie: 'current month' },
  'date.lastMonth': { en: 'Last Month', beanie: 'last month' },
  'date.last3Months': { en: 'Last 3 Months', beanie: 'last 3 months' },
  'date.last6Months': { en: 'Last 6 Months', beanie: 'last 6 months' },
  'date.last12Months': { en: 'Last 12 Months', beanie: 'last 12 months' },
  'date.last2Years': { en: 'Last 2 Years', beanie: 'last 2 years' },
  'date.customRange': { en: 'Custom Range', beanie: 'custom range' },
  'date.allTime': { en: 'All Time', beanie: 'all time' },
  'date.previousMonth': { en: 'Previous Month', beanie: 'previous month' },

  // Months
  'month.january': { en: 'January', beanie: 'january' },
  'month.february': { en: 'February', beanie: 'february' },
  'month.march': { en: 'March', beanie: 'march' },
  'month.april': { en: 'April', beanie: 'april' },
  'month.may': { en: 'May', beanie: 'may' },
  'month.june': { en: 'June', beanie: 'june' },
  'month.july': { en: 'July', beanie: 'july' },
  'month.august': { en: 'August', beanie: 'august' },
  'month.september': { en: 'September', beanie: 'september' },
  'month.october': { en: 'October', beanie: 'october' },
  'month.november': { en: 'November', beanie: 'november' },
  'month.december': { en: 'December', beanie: 'december' },

  // Dashboard (additional)
  'dashboard.savingsGoals': { en: 'Savings Goals', beanie: 'your savings goals' },
  'dashboard.seeAll': { en: 'See All →', beanie: 'see all →' },
  'dashboard.yourBeans': { en: 'Your Family', beanie: 'your bean pod' },
  'dashboard.addBean': { en: 'Add Family Member', beanie: 'add a beanie' },
  'dashboard.healthy': { en: 'Healthy', beanie: 'growing strong' },
  'dashboard.savingsRate': { en: 'savings rate', beanie: 'savings rate' },
  'dashboard.recurringSummary': { en: 'Recurring Summary', beanie: 'recurring summary' },
  'dashboard.netRecurring': { en: 'Net Recurring (Monthly)', beanie: 'recurring (monthly)' },
  'dashboard.upcoming': { en: 'Upcoming', beanie: 'coming up' },
  'dashboard.noRecurringItems': { en: 'No recurring items yet', beanie: 'no recurring beans yet' },
  'dashboard.roleParent': { en: 'Parent', beanie: 'big bean' },
  'dashboard.roleLittleBean': { en: 'Little Beanie', beanie: 'little beanie' },
  'dashboard.rolePet': { en: 'Pet Beanie', beanie: 'pet beanie' },
  'dashboard.chartHidden': { en: 'Chart hidden', beanie: 'chart hidden' },
  'dashboard.noDataYet': { en: 'No data yet', beanie: 'no beans to chart yet' },
  'dashboard.comingUp': { en: 'Coming Up', beanie: 'coming up' },
  'dashboard.yourAssets': { en: 'Your Assets', beanie: 'your assets' },
  'dashboard.yourAccounts': { en: 'Your Accounts', beanie: 'your accounts' },
  'dashboard.noAccounts': {
    en: 'No accounts yet. Add accounts to track your finances.',
    beanie: 'no bean jars yet. add some to start counting!',
  },
  'dashboard.budgetSummary': { en: 'Budget', beanie: 'bean budget' },
  'dashboard.noBudget': {
    en: 'No active budget yet. Set one up to track your spending.',
    beanie: 'no bean budget yet. set one up to keep your beans in check!',
  },
  'dashboard.createBudget': { en: 'Create Budget →', beanie: 'create budget →' },
  'dashboard.budgetSpent': { en: 'spent', beanie: 'spent' },
  'dashboard.budgetRemaining': { en: 'remaining', beanie: 'left' },
  'dashboard.budgetCategories': { en: 'Top Categories', beanie: 'top categories' },
  'dashboard.budgetOver': { en: 'over', beanie: 'over' },

  // Greeting
  'greeting.morning': { en: 'Good morning,', beanie: 'good morning,' },
  'greeting.afternoon': { en: 'Good afternoon,', beanie: 'good afternoon,' },
  'greeting.evening': { en: 'Good evening,', beanie: 'good evening,' },

  // Header / Privacy
  'header.hideFinancialFigures': {
    en: 'Hide financial figures',
    beanie: 'cover the beans',
  },
  'header.showFinancialFigures': {
    en: 'Show financial figures',
    beanie: 'show the beans',
  },
  'header.financialFiguresVisible': { en: 'Finances visible', beanie: 'finances visible' },
  'header.financialFiguresHidden': { en: 'Finances hidden', beanie: 'finances hidden' },
  'header.notifications': {
    en: 'Notifications - Coming Soon',
    beanie: 'notifications - coming soon!',
  },
  'header.editProfile': { en: 'Edit Profile', beanie: 'edit profile' },
  'header.accountMenu': { en: 'Your account', beanie: 'your account' },
  'header.settings': { en: 'Settings', beanie: 'settings' },
  'header.refreshAll': { en: 'Refresh All Data', beanie: 'refresh all beans' },
  'header.refreshSuccess': { en: 'Data refreshed', beanie: 'beans are fresh' },
  'header.refreshAuthFailed': {
    en: "Couldn't refresh. Your sign-in has expired, so you may not be seeing the latest.",
    beanie: "couldn't refresh. your sign-in has expired, so you may not be seeing the latest.",
  },
  'header.refreshNoSync': {
    en: 'No cloud sync configured',
    beanie: 'no cloud sync configured',
  },
  'header.newVersionReady': {
    en: 'A new version is ready',
    beanie: 'fresh beans are ready',
  },
  'header.reloadNow': { en: 'Reload Now', beanie: 'reload now' },

  // Sidebar
  'sidebar.noDataFile': { en: 'No data file', beanie: 'no data file' },
  'sidebar.dataEncrypted': { en: 'Data encrypted', beanie: 'data encrypted' },
  'sidebar.notEncrypted': { en: 'Not encrypted', beanie: 'not encrypted' },
  'sidebar.noDataFileConfigured': {
    en: 'No data file configured',
    beanie: 'no data file configured',
  },
  'sidebar.dataEncryptedFull': {
    en: 'Data encrypted (AES-256-GCM)',
    beanie: 'data encrypted (aes-256-gcm)',
  },
  'sidebar.dataFileNotEncrypted': {
    en: 'Data file not encrypted',
    beanie: 'data file not encrypted',
  },

  // Save-status indicator (sidebar security cluster + mobile drawer)
  'saveStatus.saved': { en: 'Saved', beanie: 'saved' },
  'saveStatus.savedAgo': { en: 'Saved · {time}', beanie: 'saved · {time}' },
  'saveStatus.saving': { en: 'Saving…', beanie: 'saving…' },
  'saveStatus.degraded': { en: 'Having trouble saving', beanie: 'having trouble saving' },
  'saveStatus.rowAria': {
    en: 'Save status — tap for details',
    beanie: 'save status — tap for details',
  },
  'saveStatus.needsAttention': { en: 'save needs attention', beanie: 'save needs attention' },
  // Popover
  'saveStatus.titleSafe': { en: 'Your beans are safe', beanie: 'your beans are safe' },
  'saveStatus.connection': { en: 'Connection', beanie: 'connection' },
  'saveStatus.connected': { en: 'Connected', beanie: 'connected' },
  'saveStatus.reconnecting': { en: 'Reconnecting…', beanie: 'reconnecting…' },
  'saveStatus.lastSaved': { en: 'Last saved', beanie: 'last saved' },
  'saveStatus.lastGoodSave': { en: 'Last good save', beanie: 'last good save' },
  'saveStatus.never': { en: 'Not saved yet', beanie: 'not saved yet' },
  'saveStatus.manageConnection': { en: 'Manage connection', beanie: 'manage connection' },
  'saveStatus.waiting': { en: 'Waiting to Save', beanie: 'waiting to save' },
  'saveStatus.reassuranceQueued': {
    en: 'Your changes are held safely on this device and will save when the connection allows.',
    beanie: 'your changes are held safely on this device and will save when the connection allows.',
  },
  'saveStatus.reassuranceOk': {
    en: 'Everything is saving normally.',
    beanie: 'everything is saving normally.',
  },
  'saveStatus.reassuranceDegradedOwner': {
    en: 'Your recent changes are held safely on this device until the next save lands.',
    beanie: 'your recent changes are held safely on this device until the next save lands.',
  },
  'saveStatus.reassuranceDegradedMember': {
    en: 'Your changes are safe on this device. If it keeps up, let your family owner know.',
    beanie: 'your changes are safe on this device. if it keeps up, let your family owner know.',
  },
  'saveStatus.reassuranceDegradedRecovery': {
    en: 'Your changes are safe on this device. Reconnect from Family Data to pick up where you left off.',
    beanie:
      'your changes are safe on this device. reconnect from family data to pick up where you left off.',
  },

  // Transactions (additional)
  'transactions.showing': { en: 'Showing:', beanie: 'showing:' },
  'transactions.income': { en: 'Income', beanie: 'beans in' },
  'transactions.expenses': { en: 'Expenses', beanie: 'beans out' },
  'transactions.net': { en: 'Net', beanie: 'net' },
  'transactions.noTransactionsForPeriod': {
    en: 'No transactions found for this period',
    beanie: 'no transactions found for this period',
  },
  'transactions.tryDifferentRange': {
    en: 'Try selecting a different date range or add a new transaction.',
    beanie: 'try a different date range or add a new transaction.',
  },
  'transactions.editingProjected': {
    en: 'Editing projected transaction for {date}',
    beanie: 'editing this projected bean for {date}',
  },
  'transactions.deleteConfirm': {
    en: 'Are you sure you want to delete this transaction?',
    beanie: 'remove this transaction for good?',
  },
  'transactions.createdTitle': {
    en: 'Transaction Created',
    beanie: 'transaction created',
  },
  'transactions.createdMessage': {
    en: 'Your transaction has been created!',
    beanie: 'your transaction has been created!',
  },
  'transactions.nextMonthPreview': {
    en: 'Coming Up Next Month',
    beanie: 'beans sprouting next month',
  },
  'transactions.descriptionPlaceholder': {
    en: 'e.g., Grocery shopping',
    beanie: 'e.g., grocery shopping',
  },
  'transactions.filterAll': { en: 'All', beanie: 'all beans' },
  'transactions.filterRecurring': { en: 'Recurring', beanie: 'recurring' },
  'transactions.filterOneTime': { en: 'One-time', beanie: 'one-off' },
  'transactions.filterIncoming': { en: 'Incoming', beanie: 'beans in' },
  'transactions.filterOutgoing': { en: 'Outgoing', beanie: 'beans out' },
  'transactions.showingIncome': { en: 'Showing: Income', beanie: 'showing: beans in' },
  'transactions.showingExpenses': { en: 'Showing: Expenses', beanie: 'showing: beans out' },
  'transactions.searchPlaceholder': {
    en: 'Search transactions...',
    beanie: 'find a bean...',
  },
  'transactions.recurringCount': { en: 'Recurring', beanie: 'recurring' },
  'transactions.oneTimeCount': { en: 'One-time', beanie: 'one-off' },
  'transactions.typeRecurring': { en: 'recurring', beanie: 'recurring' },
  'transactions.typeOneTime': { en: 'one-time', beanie: 'one-off' },
  'transactions.transactionCount': { en: 'transactions', beanie: 'beans' },
  'transactions.projected': { en: 'Projected', beanie: 'future bean' },
  'transactions.projectedLabel': { en: 'projected', beanie: 'projected' },
  'transactions.pageTitle': { en: 'All Transactions', beanie: 'all beans' },
  'transactions.dayOfMonth': { en: 'Day of month', beanie: 'day of month' },

  // Reports (additional)
  'reports.next3Months': { en: 'Next 3 Months', beanie: 'next 3 months' },
  'reports.next6Months': { en: 'Next 6 Months', beanie: 'next 6 months' },
  'reports.next1Year': { en: 'Next 1 Year', beanie: 'next 1 year' },
  'reports.next2Years': { en: 'Next 2 Years', beanie: 'next 2 years' },
  'reports.next5Years': { en: 'Next 5 Years', beanie: 'next 5 years' },
  'reports.next10Years': { en: 'Next 10 Years', beanie: 'next 10 years' },
  'reports.next15Years': { en: 'Next 15 Years', beanie: 'next 15 years' },
  'reports.next20Years': { en: 'Next 20 Years', beanie: 'next 20 years' },
  'reports.allFamilyMembers': { en: 'All Family Members', beanie: 'all family members' },
  'reports.allCategories': { en: 'All Categories', beanie: 'all categories' },

  // Family (additional)
  'family.cannotDeleteOwner': {
    en: 'Cannot delete the owner account.',
    beanie: 'cannot delete the owner account.',
  },
  'family.deleteConfirm': {
    en: 'They will lose access to your family’s data on every device from now on. Anything already saved on their own device stays with them.',
    beanie:
      'they will lose access to your family’s data on every device from now on. anything already saved on their own device stays with them.',
  },
  'family.removeDone': { en: 'Family member removed.', beanie: 'member removed.' },
  'family.removedMemberKitsNudge': {
    en: 'Some recovery kits could not be tied to a member. Review your recovery kits and consider changing the family recovery passphrase.',
    beanie:
      'some recovery kits could not be tied to a member. review your recovery kits and consider changing the family recovery passphrase.',
  },
  'family.removeSavePending': {
    en: 'Removed on this device. Other devices will see it the next time your family data saves.',
    beanie:
      'removed on this device. other devices will see it the next time your family data saves.',
  },
  'family.removeOfflineTitle': { en: 'You’re Offline', beanie: 'you’re offline' },
  'family.removeOffline': {
    en: 'Reconnect to remove a family member, so the removal reaches every device.',
    beanie: 'reconnect to remove a family member, so the removal reaches every device.',
  },
  'family.removeDriveManualTitle': {
    en: 'Check Google Drive Sharing',
    beanie: 'check google drive sharing',
  },
  'family.removeDriveManual': {
    en: 'We couldn’t confirm their access to your family file in Google Drive was removed. Open Google Drive, find your beanies.family folder, choose Share, and remove them there.',
    beanie:
      'we couldn’t confirm their access to your family file in google drive was removed. open google drive, find your beanies.family folder, choose share, and remove them there.',
  },
  'family.editFamilyName': { en: 'Edit family name', beanie: 'edit family name' },
  'family.createLogin': { en: 'Create Login', beanie: 'create login' },
  'family.enterName': { en: 'Enter name', beanie: 'enter name' },
  'family.enterEmail': { en: 'Enter email', beanie: 'enter email' },
  'family.emailNotSet': { en: 'No email yet', beanie: 'no email yet' },
  'family.profileColor': { en: 'Profile Color', beanie: 'profile color' },
  'family.year': { en: 'Year', beanie: 'year' },
  'family.status.waitingToJoin': {
    en: 'Waiting to join',
    beanie: 'waiting to join',
  },
  'family.status.active': {
    en: 'Active',
    beanie: 'active',
  },
  'family.lastSeen': { en: 'Last seen {date}', beanie: 'last seen {date}' },
  'family.neverLoggedIn': { en: 'Never signed in', beanie: 'never signed in' },
  'family.inviteMember': { en: 'Invite {name}', beanie: 'invite {name}' },
  'family.linkCopied': {
    en: 'Invite link copied!',
    beanie: 'magic bean link copied!',
  },
  'family.copyInviteLinkHint': {
    en: 'Copy and share your magic link with your family member',
    beanie: 'copy the magic bean link for this beanie',
  },
  'family.memberAdded': { en: 'Member Added!', beanie: 'new beanie added!' },
  'family.addMemberFailed': {
    en: "Couldn't add that member — please try again.",
    beanie: "couldn't add that member — please try again",
  },
  'family.scanOrShare': {
    en: 'Scan QR code or share the link',
    beanie: 'scan the magic code or share the link',
  },
  'family.linkExpiry': {
    en: 'This link expires in 24 hours',
    beanie: 'this magic link expires in 24 hours',
  },
  'family.inviteSection.title': {
    en: 'Invite to join',
    beanie: 'invite this beanie',
  },
  'family.inviteSection.desc': {
    en: "This member hasn't joined yet. Share the link below so they can set up their account.",
    beanie: "this beanie hasn't joined yet! share the magic link so they can join your pod.",
  },
  'family.inviteSection.step1': {
    en: 'Copy the invite link and send it to them',
    beanie: 'copy the magic bean link and send it their way',
  },
  'family.inviteSection.step3': {
    en: "They're in! They can now sign in with their own account",
    beanie: "they're in! they can now sign into your family pod",
  },

  // Family Hub
  'family.hub.title': { en: 'Meet the Beans', beanie: 'meet the beans' },
  'family.hub.kicker': { en: 'The Pod · Family Scrapbook', beanie: 'the pod · family scrapbook' },
  'family.hub.stats.summary': {
    en: '{beans} beans · {favorites} favorites · {sayings} sayings · {recipes} recipes · {meds} active meds · {allergies} allergies',
    beanie:
      '{beans} beans · {favorites} favorites · {sayings} sayings · {recipes} recipes · {meds} active meds · {allergies} allergies',
  },
  'family.hub.inviteBean': { en: 'Invite Beanie', beanie: 'invite beanie' },
  'family.hub.addBean': { en: 'Add Beanie', beanie: 'add beanie' },
  'family.hub.recentSayings': {
    en: 'Recent family sayings 💬',
    beanie: 'recent family sayings 💬',
  },
  'family.hub.recentSayings.viewAll': { en: 'See all →', beanie: 'see all →' },
  'family.hub.recentSayings.empty': {
    en: 'Capture a few sayings and they show up here.',
    beanie: 'capture a few sayings and they show up here',
  },
  'family.hub.cookbook.title': { en: 'Secret Family Recipes', beanie: 'secret family recipes' },
  'family.hub.cookbook.sub': {
    en: "shhh… don't tell anyone 🤫",
    beanie: "shhh… don't tell anyone 🤫",
  },
  'family.hub.cookbook.open': { en: 'Open cookbook →', beanie: 'open cookbook →' },
  'family.hub.cookbook.add': { en: 'Add a recipe', beanie: 'add a recipe' },
  'family.hub.cookbook.noPhoto': { en: 'no photo yet', beanie: 'no photo yet' },
  'family.hub.sidebar.allergies': { en: 'Heads up — allergies', beanie: 'heads up — allergies' },
  'family.hub.sidebar.todaysCare': { en: "Today's care", beanie: "today's care" },
  'family.hub.sidebar.noAllergies': {
    en: 'No allergies on file across the family.',
    beanie: 'no allergies on file across the family',
  },
  'family.hub.sidebar.noMeds': {
    en: 'No active medications across the family.',
    beanie: 'no active meds across the family',
  },
  'family.hub.sidebar.viewAllAllergies': {
    en: 'View all {count} →',
    beanie: 'view all {count} →',
  },
  'family.hub.sidebar.viewAllMeds': {
    en: 'View all {count} →',
    beanie: 'view all {count} →',
  },
  'family.card.fave': { en: 'Fave', beanie: 'fave' },
  'family.card.latestSaying': { en: 'Latest saying', beanie: 'latest saying' },
  'family.card.headsUp': { en: 'Heads up — Allergies', beanie: 'heads up — allergies' },
  'family.card.care': { en: 'Care', beanie: 'care' },
  'family.card.noteLabel': { en: 'Notes', beanie: 'notes' },
  'family.card.allergy': { en: 'allergy', beanie: 'allergy' },
  'family.card.allergies': { en: 'allergies', beanie: 'allergies' },
  'family.card.med': { en: 'med', beanie: 'med' },
  'family.card.meds': { en: 'meds', beanie: 'meds' },
  'family.card.view': { en: 'View {name} →', beanie: 'view {name} →' },
  'family.hub.subtitle': {
    en: '{count} Beans Growing Strong',
    beanie: '{count} beans growing strong',
  },
  'family.hub.familyStats': { en: 'Family Stats', beanie: 'family stats' },
  'family.hub.members': { en: 'Members', beanie: 'beanies' },
  'family.hub.totalActivities': { en: 'Total Activities', beanie: 'total activities' },
  'family.hub.upcomingEvents': { en: 'Upcoming Events', beanie: 'upcoming events' },
  'family.hub.eventsThisWeek': { en: 'Events This Week', beanie: 'events this week' },
  'family.hub.noEvents': { en: 'No Events This Week', beanie: 'no events this week' },
  'family.hub.stat.activities': { en: 'Activities', beanie: 'activities' },
  'family.hub.stat.todos': { en: 'Todos', beanie: 'todos' },
  'family.hub.stat.goals': { en: 'Goals', beanie: 'goals' },
  'family.hub.stat.events': { en: 'Events', beanie: 'events' },
  'family.hub.statBeans': { en: 'beans', beanie: 'beans' },
  'family.hub.statUpcoming': { en: 'upcoming', beanie: 'upcoming' },
  'family.hub.highlight.birthday': { en: 'Birthday!', beanie: 'birthday!' },
  'family.hub.highlight.thisWeek': { en: 'This Week', beanie: 'this week' },

  // Settings (additional)
  'settings.preferredCurrencies': { en: 'Preferred Currencies', beanie: 'preferred currencies' },
  'settings.preferredCurrenciesHint': {
    en: 'Select up to 4 currencies to show in the header',
    beanie: 'select up to 4 currencies to show in the header',
  },
  'settings.addCurrency': { en: 'Add currency...', beanie: 'add currency...' },
  'settings.searchCurrencies': { en: 'Search currencies...', beanie: 'search currencies...' },
  'settings.selected': { en: 'Selected', beanie: 'selected' },
  'settings.familyDataOptions': { en: 'Family Data Options', beanie: 'family data options' },
  'settings.familyDataDescription': {
    en: "Your family's financial data is encrypted and safely stored in a file you control.",
    beanie: 'your data is safe — encrypted and stored in a file only you control.',
  },
  'settings.saveDataToFile': { en: 'Save your data to a file', beanie: 'save your data to a file' },
  'settings.createOrLoadDataFile': {
    en: 'Finish setting up your encrypted data file, or load an existing one.',
    beanie: 'finish setting up your encrypted data file, or load an existing one.',
  },
  'settings.resumeSetup': {
    en: 'Resume Setup',
    beanie: 'resume setup',
  },
  'settings.loadExistingDataFile': {
    en: 'Load Existing Family Data File',
    beanie: 'load existing family data file',
  },
  'settings.reconnectNoFamily': {
    en: 'This device no longer remembers which family to reconnect. Use Load Existing Family Data File instead.',
    beanie:
      'this device no longer remembers which family to reconnect. use load existing family data file instead.',
  },
  'settings.reconnectAndReload': {
    en: 'Reconnect and Reload My Data',
    beanie: 'reconnect and reload my data',
  },
  'settings.dataReconnecting': {
    en: 'Reconnecting your data…',
    beanie: 'reconnecting your data…',
  },
  'settings.dataReconnectingDesc': {
    en: 'Re-establishing the connection to your family data file. Your data is safe.',
    beanie: 're-establishing the connection to your family data file. your data is safe.',
  },
  // ⚠️ TWO STRINGS, ONE DIALOG. This is the FIRST-LOAD case (no data file yet):
  // the picked file BECOMES the family's data file, so saying "your family
  // keeps using the same storage" here would be false — there is none yet.
  // `settings.switchFileConfirmation` below is the restore case. Both are
  // selected by the same `hasPod` predicate that decides `keepCurrentPod`, so
  // the words and the behaviour cannot disagree.
  'settings.loadFileConfirmation': {
    en: 'This will replace all local data with the contents of the selected file and set it as your data file. Continue?',
    beanie:
      'this will replace all local data with the contents of the selected file and set it as your data file. continue?',
  },
  'settings.yesLoadFile': { en: 'Yes, Load File', beanie: 'yes, load file' },
  'settings.grantPermissionPrompt': {
    en: 'Click to grant permission to access your data file.',
    beanie: 'click to grant permission to access your data file.',
  },
  'settings.grantPermission': { en: 'Grant Permission', beanie: 'grant permission' },
  'settings.myFamilyData': { en: "My Family's Data", beanie: "my family's data" },
  'settings.saving': { en: 'Saving...', beanie: 'saving beans...' },
  'settings.error': { en: 'Error', beanie: 'error' },
  'settings.saved': { en: 'Saved', beanie: 'saved' },
  'settings.lastSaved': { en: 'Last Saved', beanie: 'last saved' },
  'settings.lastSyncNever': { en: 'Never', beanie: 'never' },
  'settings.loadAnotherDataFile': {
    en: 'Load another Family Data File',
    beanie: 'load another family data file',
  },
  // Reworded away from "switch" (B7): this restores your family's data FROM a
  // file; it does not move the family onto it.
  'settings.switchDataFile': {
    en: "Restore your family's data from a file",
    beanie: "restore your family's data from a file",
  },
  // ⚠️ THE TITLE FOLLOWS THE SAME `hasPod` PREDICATE AS THE BODY. With one
  // hard-coded title, a FIRST load was headed "Restore your family's data from a
  // file" above a body saying the picked file BECOMES your data file — two
  // different operations described in one dialog. One predicate, three
  // consequences (title, body, `keepCurrentPod`), read in one place.
  'settings.useAsDataFileTitle': {
    en: 'Use this file as your family data file',
    beanie: 'use this file as your family data file',
  },
  'settings.browse': { en: 'Browse...', beanie: 'browse...' },
  // ⚠️ TWO BUTTONS, NOT ONE THAT GUESSES. A single "Browse" that chose the
  // source itself walked a Drive family into Google's consent screen with no way
  // to say the file is on this device.
  // ⚠️ THE COHORT MOST LIKELY TO WANT A RESTORE. `isConfigured` is true but no
  // provider is installed (a cache-only session after the stored config was
  // evicted), so beanies cannot see which file is the family's — and replacing
  // the data from here would either strand every other device or point the
  // family at a backup.
  // ⚠️ THE FILE LOADED FINE; WHAT FAILED IS ESTABLISHING WHO YOU ARE. Saying
  // "could not load" would be false and would send someone looking for a data
  // problem that does not exist.
  'settings.loadedOtherFamilyNeedsSignIn': {
    en: 'That file belongs to a different family, and beanies could not work out which member you are in it. Your data is safe. Sign out and sign back in to open that family.',
    beanie:
      'that file belongs to a different family, and beanies could not work out which member you are in it. your data is safe. sign out and sign back in to open that family.',
  },
  'settings.restoreNeedsConnection': {
    en: "beanies is not connected to your family's storage right now, so it cannot safely replace your data. Reconnect your storage above, then try again.",
    beanie:
      "beanies is not connected to your family's storage right now, so it cannot safely replace your data. reconnect your storage above, then try again.",
  },
  'settings.browseDrive': { en: 'Google Drive...', beanie: 'google drive...' },
  'settings.browseDevice': { en: 'This device...', beanie: 'this device...' },
  // ⚠️ NEVER THE RAW REASON. These replace rendering `picked.message`, which for
  // a `config` failure put the literal text "VITE_GOOGLE_API_KEY is not
  // configured" in front of a family. Each says what the person can do next.
  'settings.drivePickerUnavailable': {
    en: 'beanies could not open Google Drive to pick a file. You can still choose a file saved on this device.',
    beanie:
      'beanies could not open google drive to pick a file. you can still choose a file saved on this device.',
  },
  'settings.drivePickerAuth': {
    en: 'beanies needs you to reconnect your Google account before it can open Google Drive.',
    beanie: 'beanies needs you to reconnect your google account before it can open google drive.',
  },
  'settings.drivePickerFailed': {
    en: 'beanies could not open the Google file picker. Try again in a moment, or choose a file saved on this device.',
    beanie:
      'beanies could not open the google file picker. try again in a moment, or choose a file saved on this device.',
  },
  'settings.restoreFileNotFound': {
    en: 'That file is no longer in your Google Drive. If it was the copy beanies saved before reorganising, it may have been removed.',
    beanie:
      'that file is no longer in your google drive. if it was the copy beanies saved before reorganising, it may have been removed.',
  },
  // ⚠️ IT NO LONGER PROMISES TO "SWITCH TO THAT FILE", because it no longer
  // does. Loading a file now REPLACES YOUR FAMILY'S DATA and leaves the family
  // on the data file it already has — which is what makes it a restore rather
  // than a move, and what stops every other device being abandoned on the old
  // file. Moving the family between storage is a different control
  // ("Move to Google Drive" / "Move to a local file").
  // ⚠️ IT NO LONGER PROMISES A REPLACE, BECAUSE THE POLICY DOES NOT PERFORM ONE.
  // A restore travels as the `user-file` context, and `podLineage.ts`'s POLICY
  // maps `same × user-file` to `merge` — only `ours-newer × user-file` adopts.
  // For a pod that has never been compacted, both files carry the same lineage
  // generation, so a restore UNIONS with the live document: entries added since
  // the backup survive, and a deletion made since it still wins. Telling a
  // person their data is "replaced everywhere" on a red destructive dialog, and
  // then merging, is the worst kind of wrong — they accept it believing an undo
  // they are not getting. The copy now describes the union, and says the one
  // thing that IS unconditionally true: nothing is lost.
  // ⚠️ IT NO LONGER SAYS "NOTHING IS DELETED", BECAUSE THAT WAS NOT TRUE.
  // Choosing a file yourself is the `user-file` lineage context, and the policy
  // table maps BOTH `ours-newer` and `conflict` under it to `adopt` — wholesale
  // replacement of this device's document, in exactly the flow this dialog
  // exists for. The union is what happens on the common arm; it is not a
  // guarantee, so the sentence promises the file will win where they disagree.
  'settings.switchFileConfirmation': {
    en: "beanies will bring the contents of the selected file into your family's data. Anything in the file that is missing here is added back, and anything added since is kept where the two agree. Where they disagree, the file you chose wins, so changes made since it was saved can be replaced. Your family stays on the same data file, and your other devices pick the change up on their own. Continue?",
    beanie:
      "beanies will bring the contents of the selected file into your family's data. anything in the file that is missing here is added back, and anything added since is kept where the two agree. where they disagree, the file you chose wins, so changes made since it was saved can be replaced. your family stays on the same data file, and your other devices pick the change up on their own. continue?",
  },
  'settings.dataLoadedSuccess': {
    en: 'Data loaded successfully!',
    beanie: 'data loaded successfully!',
  },
  'settings.familyKeyStatus': { en: 'Family Key', beanie: 'family key' },
  'settings.familyKeyActive': {
    en: 'End-to-End Encrypted',
    beanie: 'end-to-end encrypted',
  },
  'settings.familyKeyDescription': {
    en: 'Your data is protected with AES-256 encryption',
    beanie: 'your data is locked with aes-256 encryption',
  },
  'settings.exportAsJson': { en: 'Export Readable Data', beanie: 'export readable data' },
  'settings.exportAsJsonDesc': {
    en: 'Download all your data as a plain-text JSON file (not encrypted)',
    beanie: 'download all your data as a plain-text json file (not encrypted)',
  },
  'settings.noAutoSyncWarning': {
    en: "Your browser doesn't support automatic file saving. Use manual export/import instead. For automatic saving, use Chrome or Edge.",
    beanie:
      "your browser doesn't support automatic file saving. use manual export/import instead. for automatic saving, use chrome or edge.",
  },
  'settings.downloadYourData': { en: 'Download Your Data', beanie: 'download your data' },
  'settings.downloadDataDescription': {
    en: 'Download your data as a JSON file',
    beanie: 'download your data as a json file',
  },
  'settings.loadDataFile': { en: 'Load Data File', beanie: 'load data file' },
  'settings.loadDataFileDescription': {
    en: 'Load data from a JSON file',
    beanie: 'load data from a json file',
  },
  // Password modal
  'password.enterPassword': { en: 'Enter Password', beanie: 'enter password' },
  // Credential-NEUTRAL title + instruction for the `.beanpod` decrypt modal. The step is
  // "open this file"; WHICH secret opens it is the field's job to say (`secretFieldFor`),
  // and it differs per envelope. `password.enterPassword` / `enterPasswordDescription`
  // stay for the password-only default inside `PasswordModal`.
  'password.unlockFileTitle': { en: 'Unlock This File', beanie: 'unlock this file' },
  'password.unlockFileDescription': {
    en: 'This file is encrypted. Enter the secret that opens it to load your data.',
    beanie: 'this file is encrypted. enter the secret that opens it to load your data.',
  },
  'password.enterPasswordDescription': {
    en: 'This file is encrypted. Enter your password to decrypt and load the data.',
    beanie: 'this file is encrypted. enter your password to decrypt and load the data.',
  },
  'password.decryptAndLoad': { en: 'Decrypt & Load', beanie: 'decrypt & load' },
  'password.encryptionError': { en: 'Encryption Error', beanie: 'encryption error' },
  'password.password': { en: 'Password', beanie: 'password' },
  'password.enterPasswordPlaceholder': { en: 'Enter password', beanie: 'enter password' },
  'password.confirmPassword': { en: 'Confirm Password', beanie: 'confirm password' },
  'password.confirmPasswordPlaceholder': { en: 'Confirm password', beanie: 'confirm password' },
  'password.required': { en: 'Password is required', beanie: 'password is required' },
  'password.mismatch': { en: 'Passwords do not match', beanie: 'passwords do not match' },
  'password.incorrect': {
    en: 'Incorrect password. Please try again.',
    beanie: 'wrong password. try again.',
  },
  // Credential-NEUTRAL on purpose. `tryUnwrapFamilyKey` tries the member wraps and then
  // the recovery passphrase, so at the point this fires it cannot say which one the
  // person typed. Naming "password" here misdescribed every passphrase attempt.
  'password.decryptionError': {
    en: "That didn't open your family file. If you're sure it's right, ask a family member to open it first — we'll automatically repair the issue on your next sign-in.",
    beanie:
      "that didn't open your family file. if you're sure it's right, ask a family member to open it first — we'll quietly fix it next time you sign in.",
  },
  // Stale-file protection R5.23: the sign-in opened the file, but the family's data says this
  // access was removed. Never a generic "wrong password": the person did nothing wrong. An
  // auth surface, so the `beanie` value keeps the real nouns.
  'password.credentialRevoked': {
    en: 'Access with this sign-in was removed. Ask a family grown-up for a new joining link or magic link.',
    beanie:
      'access with this sign-in was removed. ask a family grown-up for a new joining link or magic link.',
  },

  // Setup (kept: keys used by CreatePodView.vue)
  'setup.yourName': { en: 'Your Name', beanie: 'your name' },
  'setup.fileCreateFailed': {
    en: 'Failed to create file. Please try again.',
    beanie: 'failed to create file. please try again.',
  },
  'setup.localFileUnsupported': {
    en: "This browser can't save to a local file. Use Google Drive instead — it works here and syncs to your family. (On a computer, Chrome or Edge also support local files.)",
    beanie:
      "this browser can't save to a local file. use google drive instead — it works here and syncs to your family. (on a computer, chrome or edge also support local files.)",
  },

  // Create-pod failures — one key per `CreatePodFailureReason` so the user
  // sees a message they can act on rather than a generic "something broke".
  // Used by CreatePodView.handleStep2Next's switch on `result.reason`.
  /**
   * The cross-family provider refusal. IMPORTANT SURFACE (data at risk), so the beanie value keeps
   * the real nouns — "device", "storage", "family file" — and only drops case.
   *
   * ⚠️ Deliberately does NOT mention the connection. The 2026-09-21 report had `online: true`; the
   * generic write message sent the person to check a connection that was fine. The recovery here is
   * to connect storage again, which replaces the foreign provider.
   */
  'createPod.failedReasonProviderMismatch': {
    en: "This device is still connected to a different family's storage, so nothing was written. Choose where to keep this family's file to continue.",
    beanie:
      "this device is still connected to a different family's storage, so nothing was written. choose where to keep this family's file to continue.",
  },
  'createPod.failedReasonWrite': {
    en: "We couldn't save your pod to your storage. Please check your connection and try again.",
    beanie:
      "we couldn't save your pod to your storage. please check your connection and try again.",
  },
  'createPod.failedReasonVerify': {
    en: "We saved your pod but couldn't verify it loaded correctly. Please try again — your previous attempt was set aside so it can't be loaded.",
    beanie:
      "we saved your pod but couldn't verify it loaded correctly. please try again - your previous attempt was set aside so it can't be loaded.",
  },
  'createPod.failedReasonPersist': {
    en: "We saved your pod, but couldn't cache it on this device. Please try again.",
    beanie: "we saved your pod, but couldn't cache it on this device. please try again.",
  },
  'createPod.failedReasonRegister': {
    en: "We saved your pod, but couldn't reach our family registry. Please check your connection and try again.",
    beanie:
      "we saved your pod, but couldn't reach our family registry. please check your connection and try again.",
  },
  'createPod.failedReasonPrecondition': {
    en: 'We hit a problem getting your pod ready. Please refresh the page and try again.',
    beanie: 'we hit a problem getting your pod ready. please refresh the page and try again.',
  },
  'createPod.failedReasonConcurrent': {
    en: 'Another pod setup is already in progress. Please wait a moment and try again.',
    beanie: 'another pod setup is already in progress. please wait a moment and try again.',
  },
  'createPod.failedReasonExistingPod': {
    en: "Your family already has a pod, so we didn't create a new one. Try loading your existing pod instead — your data is safe.",
    beanie:
      "your family already has a pod, so we didn't create a new one. try loading your existing pod instead — your data is safe.",
  },
  'createPod.duplicateFile': {
    en: "A pod file with this family name already exists in your Google Drive. Please pick a different family name and try again — we won't touch the existing file.",
    beanie:
      "a pod file with this family name already exists in your google drive. please pick a different family name and try again — we won't touch the existing file.",
  },
  'createPod.adoptExistingTitle': {
    en: 'Open your existing family file?',
    beanie: 'open your existing family file?',
  },
  'createPod.adoptExistingMessage': {
    en: 'We found a family file with this name already in your Google Drive. Would you like to open it instead of starting fresh?',
    beanie:
      'we found a family file with this name already in your google drive. would you like to open it instead of starting fresh?',
  },
  'createPod.adoptExistingConfirm': {
    en: 'Open it',
    beanie: 'open it',
  },
  'createPod.adoptExistingCancel': {
    en: 'Start fresh with a new name',
    beanie: 'start fresh with a new name',
  },
  'createPod.driveCheckUnavailable': {
    en: "We couldn't check your Google Drive just now, so we didn't create a file (to avoid duplicates). Please check your connection and try again.",
    beanie:
      "we couldn't check your google drive just now, so we didn't create a file (to avoid duplicates). please check your connection and try again.",
  },

  // Auth
  'auth.signingIn': { en: 'Signing in...', beanie: 'signing in...' },
  'auth.creatingAccount': { en: 'Creating account...', beanie: 'creating account...' },
  'auth.storageBlocked': {
    en: "Your browser is blocking local storage, so we couldn't create your family. This usually happens in Private Browsing — turn it off, or use a normal window, and try again.",
    beanie:
      "your browser is blocking local storage, so we couldn't create your family. this usually happens in private browsing — turn it off, or use a normal window, and try again.",
  },
  'oauth.storageErrorTitle': {
    en: "Sign-in couldn't finish",
    beanie: "sign-in couldn't finish",
  },
  'oauth.storageErrorBody': {
    en: "We couldn't finish connecting to Google. Please try signing in again.",
    beanie: "we couldn't finish connecting to google. please try signing in again.",
  },
  'auth.signOut': { en: 'Sign Out', beanie: 'sign out' },
  'auth.signingOut': { en: 'Signing out…', beanie: 'signing out…' },
  'auth.signOutConfirmTitle': { en: 'Sign Out', beanie: 'sign out' },
  'auth.signOutConfirmMessage': {
    en: 'Are you sure you want to sign out?',
    beanie: 'are you sure you want to sign out?',
  },
  'auth.signOutConfirmHint': {
    en: 'Your data is saved and will be here when you come back.',
    beanie: 'your data is saved and will be here when you come back.',
  },
  'auth.signOutTrustDevice': {
    en: 'Trust this device so I can sign back in with my PIN',
    beanie: 'trust this device so i can sign back in with my pin',
  },
  'auth.signOutConfirmHintUntrusted': {
    en: "This device isn't trusted, so signing back in here will need a link from a family member's device or your recovery kit.",
    beanie:
      "this device isn't trusted, so signing back in here will need a link from a family member's device or your recovery kit.",
  },
  'auth.signOutAnyway': { en: 'Sign out anyway', beanie: 'sign out anyway' },
  // #100. Important surface (data deletion): the beanie values keep the real nouns.
  'auth.cacheKeptTitle': {
    en: 'Some data is still cached in this browser',
    beanie: 'some data is still cached in this browser',
  },
  'auth.cacheKept': {
    en: "beanies.family could not remove this family's cached data. If beanies.family is open in another tab or window (including the installed app), close it and try again. Otherwise clear this site's data in your browser settings.",
    beanie:
      "beanies.family couldn't remove this family's cached data. if beanies.family is open in another tab or window (including the installed app), close it and try again. otherwise clear this site's data in your browser settings.",
  },
  'auth.signedOutElsewhere': {
    en: "This family's data was cleared from this browser in another tab, so it was closed here too.",
    beanie:
      "this family's data was cleared from this browser in another tab, so it was closed here too.",
  },
  'auth.signOutFailed': {
    en: "Sign-out didn't finish. Try again, or reload the app.",
    beanie: "sign-out didn't finish. try again, or reload the app.",
  },
  'auth.trustSetFailed': {
    en: "We couldn't update this device's trust setting. Try again, or change it in Settings.",
    beanie: "we couldn't update this device's trust setting. try again, or change it in settings.",
  },
  // C6 (2026-10-03): the old copy promised "all traces" cleared (tier 3 cleared only the
  // active family's cache) and "family data untouched" (unsaved changes were deleted). It
  // now says what the clear removes, what survives, and that unsaved changes ask first.
  'auth.signOutClearDataHint': {
    en: 'Removes this device\u2019s copy of every family on it, with their keys and sign-ins. Useful on a shared device. Your family data file is not deleted, so you can sign back in here or anywhere else. Changes not yet saved to that file are lost, and if there are any we\u2019ll ask you first.',
    beanie:
      'removes this device\u2019s copy of every family on it, with their keys and sign-ins. useful on a shared device. your family data file is not deleted, so you can sign back in here or anywhere else. changes not yet saved to that file are lost, and if there are any we\u2019ll ask you first.',
  },
  // C6: the ONE "this delete would lose unsaved work" confirm (sign-out clear, Settings
  // Clear Data, forget family). Important surface: real nouns in beanie mode.
  'auth.unsavedTitle': {
    en: 'Unsaved Changes on This Device',
    beanie: 'unsaved changes on this device',
  },
  'auth.unsavedMessage': {
    en: 'Some changes on this device haven\u2019t reached your family data file yet. If you go ahead they are deleted for good. Keep them, then try again once the family data file has saved, or export a backup from Settings first.',
    beanie:
      'some changes on this device haven\u2019t reached your family data file yet. if you go ahead they are deleted for good. keep them, then try again once the family data file has saved, or export a backup from settings first.',
  },
  'auth.unsavedForgetMessage': {
    en: 'This device still holds changes for this family that never reached its family data file. Forgetting the family here deletes them for good. Keep them, then open the family on this device and let it save first.',
    beanie:
      'this device still holds changes for this family that never reached its family data file. forgetting the family here deletes them for good. keep them, then open the family on this device and let it save first.',
  },
  'auth.unsavedPhotosSignOutMessage': {
    en: 'Photos you added on this device are still waiting to upload. Signing out on a device that isn\u2019t trusted deletes them for good. Keep them and stay signed in until they upload, or discard them and sign out.',
    beanie:
      'photos you added on this device are still waiting to upload. signing out on a device that isn\u2019t trusted deletes them for good. keep them and stay signed in until they upload, or discard them and sign out.',
  },
  'auth.unsavedFamilies.one': {
    en: 'Unsaved changes for 1 family.',
    beanie: 'unsaved changes for 1 family.',
  },
  'auth.unsavedFamilies.other': {
    en: 'Unsaved changes for {count} families.',
    beanie: 'unsaved changes for {count} families.',
  },
  'auth.unsavedPhotos.one': {
    en: '1 photo is waiting to upload and exists only on this device.',
    beanie: '1 photo is waiting to upload and exists only on this device.',
  },
  'auth.unsavedPhotos.other': {
    en: '{count} photos are waiting to upload and exist only on this device.',
    beanie: '{count} photos are waiting to upload and exist only on this device.',
  },
  'auth.unsavedBlocked': {
    en: 'Your family data file can\u2019t be read right now, so nothing can be saved to it.',
    beanie: 'your family data file can\u2019t be read right now, so nothing can be saved to it.',
  },
  'auth.unsavedUnknown': {
    en: 'We couldn\u2019t check whether everything on this device was saved.',
    beanie: 'we couldn\u2019t check whether everything on this device was saved.',
  },
  // Disconnect Google (2026-10-23): the revoke leaves this device unable to save, so it asks
  // first, the same way a delete does. Important surface: real nouns in beanie mode.
  'auth.unsavedDisconnectMessage': {
    en: 'Disconnecting Google means this device can no longer save to your family data file. Some changes on this device haven\u2019t reached it yet, and if you go ahead they are deleted for good. Keep them, wait for the save to finish, then disconnect.',
    beanie:
      'disconnecting google means this device can no longer save to your family data file. some changes on this device haven\u2019t reached it yet, and if you go ahead they are deleted for good. keep them, wait for the save to finish, then disconnect.',
  },
  // Why the save run before the delete did not land (one sentence, by `saveFailure`).
  'auth.unsavedCauseAuth': {
    en: 'The last save failed because Google is disconnected on this device. Reconnect Google, let it save, then try again.',
    beanie:
      'the last save failed because google is disconnected on this device. reconnect google, let it save, then try again.',
  },
  'auth.unsavedCauseOffline': {
    en: 'The last save failed because Google couldn\u2019t be reached. Check your connection, let it save, then try again.',
    beanie:
      'the last save failed because google couldn\u2019t be reached. check your connection, let it save, then try again.',
  },
  'auth.unsavedCauseTimeout': {
    en: 'The last save was still running when we checked. Give it a moment, then try again.',
    beanie: 'the last save was still running when we checked. give it a moment, then try again.',
  },
  'auth.unsavedCauseNoHome': {
    en: 'This device isn\u2019t connected to your family data file right now, so the last save couldn\u2019t run. Reconnect Google or open the family file in Settings, let it save, then try again.',
    beanie:
      'this device isn\u2019t connected to your family data file right now, so the last save couldn\u2019t run. reconnect google or open the family file in settings, let it save, then try again.',
  },
  'auth.unsavedCauseError': {
    en: 'The last save failed. Export a backup from Settings before going ahead.',
    beanie: 'the last save failed. export a backup from settings before going ahead.',
  },
  'auth.unsavedDiscard': {
    en: 'Discard Unsaved Changes',
    beanie: 'discard unsaved changes',
  },
  'auth.unsavedKeep': {
    en: 'Keep My Changes',
    beanie: 'keep my changes',
  },
  // Stale-file protection R2.11 (2026-12-12): why this device kept its copy, one sentence by
  // `driveHoldsDevice()`'s reason. Important surface: real nouns in beanie mode.
  'auth.unsavedReasonDriveBehind': {
    en: 'Your family data file is missing changes that are on this device. Keep them so this device can save them again.',
    beanie:
      'your family data file is missing changes that are on this device. keep them so this device can save them again.',
  },
  'auth.unsavedReasonDriveChanged': {
    en: 'Your family data file changed after this device last saved, so we can\u2019t confirm it has everything from this device. Keep them and let this device sync first.',
    beanie:
      'your family data file changed after this device last saved, so we can\u2019t confirm it has everything from this device. keep them and let this device sync first.',
  },
  'auth.unsavedReasonNotRecorded': {
    en: 'This device hasn\u2019t confirmed a save to your family data file yet. Keep them and let it save first.',
    beanie:
      'this device hasn\u2019t confirmed a save to your family data file yet. keep them and let it save first.',
  },
  'auth.unsavedReasonUnreachable': {
    en: 'We couldn\u2019t reach your family data file to confirm it has everything from this device. Check your connection, or export a backup first.',
    beanie:
      'we couldn\u2019t reach your family data file to confirm it has everything from this device. check your connection, or export a backup first.',
  },
  // Clear Data's two ways through the confirm: a backup first (the default), or none.
  'auth.unsavedExportThenDiscard': {
    en: 'Export a backup first, then discard',
    beanie: 'export a backup first, then discard',
  },
  'auth.unsavedDiscardWithoutBackup': {
    en: 'Discard without a backup',
    beanie: 'discard without a backup',
  },
  'auth.unsavedExportCheckMsg': {
    en: "Check your files and make sure the backup is really there. Once you continue, the changes that haven't reached your family data file are deleted from this device, and this backup is the only copy of them.",
    beanie:
      "check your files and make sure the backup is really there. once you continue, the changes that haven't reached your family data file are deleted from this device, and this backup is the only copy of them.",
  },
  'settings.familyData.signedInAs': {
    en: 'Signed in with',
    beanie: 'signed in with',
  },
  'settings.familyData.switchAccount': {
    en: 'Switch Google account',
    beanie: 'switch google account',
  },
  'settings.familyData.switchAccountFailed': {
    en: "Couldn't switch accounts. Try again.",
    beanie: "couldn't switch accounts. try again",
  },
  // Move pod storage between local file and Google Drive
  'settings.familyData.migrate.moveToGoogleDrive': {
    en: 'Move to Google Drive',
    beanie: 'move to google drive',
  },
  'settings.familyData.migrate.moveToGoogleDriveDesc': {
    en: 'Save your pod to Google Drive for cross-device access.',
    beanie: 'save your pod to google drive for cross-device access',
  },
  'settings.familyData.migrate.moveToLocalFile': {
    en: 'Move to a local file',
    beanie: 'move to a local file',
  },
  'settings.familyData.migrate.moveToLocalFileDesc': {
    en: 'Save your pod to a file on this device.',
    beanie: 'save your pod to a file on this device',
  },
  'settings.familyData.migrate.confirmTitleToDrive': {
    en: 'Move your pod to Google Drive?',
    beanie: 'move your pod to google drive?',
  },
  'settings.familyData.migrate.confirmTitleToLocal': {
    en: 'Move your pod to a local file?',
    beanie: 'move your pod to a local file?',
  },
  'settings.familyData.migrate.confirmBodyToDrive': {
    en: "We'll create a new encrypted .beanpod file on your Google Drive and start saving there. The file you're using now stays where it is — it just stops updating, so keep it as a backup until you're happy with the move. Other devices signed in to this pod will need to load it again from Drive. Your password doesn't change.",
    beanie:
      "we'll create a new encrypted .beanpod file on your google drive and start saving there. the file you're using now stays where it is — it just stops updating, so keep it as a backup until you're happy with the move. other devices signed in to this pod will need to load it again from drive. your password doesn't change.",
  },
  'settings.familyData.migrate.confirmBodyToLocal': {
    en: "You'll pick a spot on this device for a new encrypted .beanpod file, and we'll start saving there. The Drive file you're using now stays where it is — it just stops updating, so keep it as a backup until you're happy with the move. Other devices signed in to this pod will need to load the new file. Your password doesn't change.",
    beanie:
      "you'll pick a spot on this device for a new encrypted .beanpod file, and we'll start saving there. the drive file you're using now stays where it is — it just stops updating, so keep it as a backup until you're happy with the move. other devices signed in to this pod will need to load the new file. your password doesn't change.",
  },
  'settings.familyData.migrate.confirmAction': {
    en: 'Move my pod',
    beanie: 'move my pod',
  },
  'settings.familyData.migrate.cancelledTitle': {
    en: 'Move cancelled',
    beanie: 'move cancelled',
  },
  'settings.familyData.migrate.cancelledBody': {
    en: 'Your pod is still saved to {source}.',
    beanie: 'your pod is still saved to {source}',
  },
  'settings.familyData.migrate.successTitle': {
    en: 'Your pod moved',
    beanie: 'your pod moved',
  },
  'settings.familyData.migrate.successBody': {
    en: 'Now saving to {dest}. {source} is still where it was — keep it as a backup if you like.',
    beanie:
      'now saving to {dest}. {source} is still where it was — keep it as a backup if you like',
  },
  'settings.familyData.migrate.failedTitle': {
    en: "Couldn't move your pod",
    beanie: "couldn't move your pod",
  },
  'settings.familyData.migrate.failedBody': {
    en: '{reason} Your pod is still saved to {source}.',
    beanie: '{reason} your pod is still saved to {source}',
  },
  'settings.familyData.migrate.recoveryNeededTitle': {
    en: 'Storage needs attention',
    beanie: 'storage needs attention',
  },
  'settings.familyData.migrate.recoveryNeededBody': {
    en: "The move failed and we couldn't fully switch back to your previous storage. Sign out and sign back in to recover — your data is safe in your file.",
    beanie:
      "the move failed and we couldn't fully switch back to your previous storage. sign out and sign back in to recover — your data is safe in your file.",
  },
  'auth.fillAllFields': { en: 'Please fill in all fields', beanie: 'please fill in all fields' },
  // Self-heal toast strings — defensive paths that only fire on bugs. Visible
  // user-facing text on the rare case that the heal flow itself crashes.
  'auth.signinHeal.unexpectedError': {
    en: "Couldn't re-sync your account key",
    beanie: "couldn't re-sync your account key",
  },
  'auth.signinHeal.unexpectedErrorHint': {
    en: 'Sign in worked, but the cross-device key sync needs attention. Try signing out and back in. Details in console.',
    beanie:
      'sign-in worked, but the cross-device key sync needs attention. try signing out and back in. details in console.',
  },
  'auth.familyName': { en: 'Family Name', beanie: 'family name' },
  'auth.familyNamePlaceholder': { en: 'The Smith Family', beanie: 'the smith family' },
  'auth.yourNamePlaceholder': { en: 'John Smith', beanie: 'john smith' },
  'auth.passwordPlaceholder': { en: 'At least 8 characters', beanie: 'at least 8 characters' },

  // Common actions (additional)
  'action.ok': { en: 'OK', beanie: 'ok' },
  'action.continue': { en: 'Continue', beanie: 'continue' },
  'action.apply': { en: 'Apply', beanie: 'apply' },
  'action.download': { en: 'Download', beanie: 'download' },
  'action.load': { en: 'Load', beanie: 'load' },
  'action.seeAll': { en: 'See All', beanie: 'see all' },
  'action.tryAgain': { en: 'Try again', beanie: 'try again' },
  // The retry ran and hit the same wall. Says what happened rather than
  // repeating the banner title sitting directly above it. Important surface, so
  // the beanie value keeps the real noun.
  'sync.retryFailedStillBlocked': {
    en: 'Still no luck — beanies could not open your family file this time either.',
    beanie: 'still no luck — beanies could not open your family file this time either.',
  },

  // Confirmation dialog titles
  'confirm.deleteAccountTitle': { en: 'Delete Account', beanie: 'remove account' },
  'confirm.deleteTransactionTitle': { en: 'Delete Transaction', beanie: 'remove transaction' },
  'confirm.deleteRecurringTitle': { en: 'Delete Recurring Item', beanie: 'remove recurring item' },
  'confirm.deleteAssetTitle': { en: 'Delete Asset', beanie: 'remove your asset' },
  'confirm.deleteGoalTitle': { en: 'Delete Goal', beanie: 'remove your goal' },
  'confirm.deleteMemberTitle': { en: 'Remove Family Member', beanie: 'remove member' },
  'confirm.removePasskeyTitle': { en: 'Remove Passkey', beanie: 'remove passkey' },
  'confirm.cannotDeleteOwnerTitle': { en: 'Cannot Delete Owner', beanie: 'cannot delete owner' },
  'confirm.notAllowedTitle': { en: 'Not Allowed', beanie: 'not allowed' },
  'family.removeNotAllowed': {
    en: 'Only a pod manager can remove a bean. Ask an owner or manager to do it.',
    beanie: 'only a pod manager can remove a bean. ask an owner or manager to do it.',
  },

  // Confirmation dialog messages
  'accounts.deleteConfirm': {
    en: 'Are you sure you want to delete this account?',
    beanie: 'delete this account for good?',
  },
  'assets.deleteConfirm': {
    en: 'Are you sure you want to delete this asset?',
    beanie: 'delete this asset for good?',
  },
  'goals.deleteConfirm': {
    en: 'Are you sure you want to delete this goal?',
    beanie: 'delete this goal for good?',
  },
  'goals.deleteCompletedConfirm': {
    en: 'Are you sure you want to delete this completed goal?',
    beanie: 'delete this finished goal?',
  },
  'passkey.removeConfirm': {
    en: 'Remove this passkey? You will no longer be able to sign in with it.',
    beanie: 'remove this passkey? you will no longer be able to sign in with it.',
  },

  // Passkey / biometric login
  'passkey.signInButton': { en: 'Biometric Sign In', beanie: 'biometric sign in' },
  'passkey.usePassword': { en: 'Use password instead', beanie: 'use password instead' },
  'passkey.authenticating': { en: 'Verifying...', beanie: 'verifying...' },
  'passkey.welcomeBack': { en: 'Welcome back', beanie: 'welcome back' },
  'passkey.promptTitle': {
    en: 'Unlock with your face or fingerprint?',
    beanie: 'unlock with your face or fingerprint?',
  },
  'passkey.promptDescription': {
    en: 'Next time you sign in, one tap is all it takes. No more typing passwords.',
    beanie: 'next time you sign in, one tap is all it takes. no more typing passwords.',
  },
  'passkey.promptEnable': { en: 'Enable biometric login', beanie: 'enable biometric login' },
  'passkey.promptDecline': { en: 'Not now', beanie: 'not now' },
  'passkey.promptHint': {
    en: 'You can manage this in Settings at any time.',
    beanie: 'you can manage this in settings at any time.',
  },
  'passkey.registerButton': { en: 'Register new biometric', beanie: 'register new biometric' },
  'passkey.registerSuccess': { en: 'Biometric login enabled!', beanie: 'biometric login enabled!' },
  'passkey.registerError': {
    en: 'Failed to register biometric. Please try again.',
    beanie: 'failed to register biometric. please try again.',
  },
  'auth.memberRemoved': {
    en: 'You’re no longer a member of this family, so its sign-in has been cleared from this device. Ask a family manager if this is a mistake.',
    beanie:
      'you’re no longer a member of this family, so its sign-in has been cleared from this device. ask a family manager if this is a mistake.',
  },
  'reauth.passkeyWaiting': {
    en: 'Checking it\u2019s you with your passkey\u2026',
    beanie: 'checking it\u2019s you with your passkey\u2026',
  },
  'pin.useInstead': { en: 'Use PIN Instead?', beanie: 'use pin instead?' },
  'passkey.signInError': {
    en: 'Biometric sign-in failed. Please try with your PIN.',
    beanie: 'biometric sign-in failed. please try with your pin.',
  },
  'passkey.wrongFamilyError': {
    en: 'This biometric does not belong to the current family. Please try again.',
    beanie: 'this biometric does not belong to the current family. please try again.',
  },
  // Right family, different bean. Deliberately NOT the re-enrol copy: this bean simply
  // has no biometric on this device, which is the normal case for everyone else in the
  // family — telling them their biometrics changed would be both wrong and alarming.
  'passkey.wrongMemberError': {
    en: 'That biometric belongs to a different bean. Use your PIN to sign in.',
    beanie: 'that biometric belongs to a different bean. use your pin to sign in.',
  },
  'passkey.fileLoadError': {
    en: 'Could not load your data file. Please sign in with your PIN.',
    beanie: 'could not load your data file. please sign in with your pin.',
  },
  'passkey.errNotSupported': {
    en: "Biometric unlock isn't available on this device right now. You can sign in with your PIN.",
    beanie:
      "biometric unlock isn't available on this device right now. you can sign in with your pin.",
  },
  'passkey.errSecurity': {
    en: 'A security error occurred. Please make sure you are on a secure (HTTPS) connection.',
    beanie: 'a security error occurred. please make sure you are on a secure (https) connection.',
  },
  // Native (installed app) hardware-Keystore biometric copy. See nativeBiometric.ts.
  'biometric.cancelled': {
    en: 'Biometric was cancelled. You can sign in with your password.',
    beanie: 'biometric was cancelled. you can sign in with your password.',
  },
  'biometric.reEnroll': {
    en: 'Biometric unlock was turned off because your device biometrics changed. Sign in with your password, then turn it back on in Settings.',
    beanie:
      'biometric unlock was turned off because your device biometrics changed. sign in with your password, then turn it back on in settings.',
  },
  'biometric.lockout': {
    en: 'Too many attempts. Please sign in with your password and try biometric again later.',
    beanie: 'too many attempts. please sign in with your password and try biometric again later.',
  },
  'biometric.notEnrolled': {
    en: "Set up your device's fingerprint or face unlock first, then you can enable biometric unlock.",
    beanie:
      "set up your device's fingerprint or face unlock first, then you can enable biometric unlock.",
  },
  'biometric.errGeneric': {
    en: 'Something went wrong with biometric unlock. You can sign in with your password.',
    beanie: 'something went wrong with biometric unlock. you can sign in with your password.',
  },
  'passkey.prfFull': { en: 'Full unlock', beanie: 'full unlock' },
  'passkey.prfCached': { en: 'Cached password', beanie: 'cached password' },
  'passkey.lastUsed': { en: 'Last used', beanie: 'last used' },
  'passkey.neverUsed': { en: 'Never used', beanie: 'never used' },
  'passkey.noAuthenticator': {
    en: 'No biometric authenticator is set up on this device yet. Your PIN signs you in meanwhile.',
    beanie:
      'no biometric authenticator is set up on this device yet. your pin signs you in meanwhile.',
  },
  'passkey.registeredPasskeys': { en: 'Registered biometrics', beanie: 'registered biometrics' },
  'passkey.settingsTitle': { en: 'Biometric Login', beanie: 'biometric login' },
  'passkey.settingsDescription': {
    en: 'Unlock beanies with your fingerprint or face — quicker than typing your PIN.',
    beanie: 'unlock beanies with your fingerprint or face — quicker than typing your pin.',
  },
  'passkey.noPasskeys': {
    en: 'No biometric logins registered yet.',
    beanie: 'no biometric logins registered yet.',
  },
  'passkey.webRetired': {
    en: 'Face ID and fingerprint unlock live in the beanies app for iPhone and Android. In your browser, your 6-digit PIN is the quick way in — nothing to set up here.',
    beanie:
      'face id and fingerprint unlock live in the beanies app for iphone and android. in your browser, your 6-digit pin is the quick way in — nothing to set up here.',
  },
  'passkey.webLeftoverNote': {
    en: 'Browser passkeys from before no longer sign you in — your PIN replaces them. You can remove these old entries.',
    beanie:
      'browser passkeys from before no longer sign you in — your pin replaces them. you can remove these old entries.',
  },
  'passkey.rename': { en: 'Rename', beanie: 'rename' },
  'passkey.renameLabel': { en: 'Device name', beanie: 'device name' },

  // Trusted device
  'trust.title': { en: 'Do you trust this device?', beanie: 'do you trust this device?' },
  'trust.description': {
    en: 'If this is a trusted device (i.e. your personal phone or laptop), you can keep your data cached locally for instant access next time you sign in.',
    beanie:
      'if this is a trusted device (i.e. your personal phone or laptop), you can keep your data cached locally for instant access next time you sign in.',
  },
  'trust.trustButton': { en: 'Yes, I trust this device', beanie: 'yes, i trust this device' },
  'trust.notNow': { en: 'Not now', beanie: 'not now' },
  'trust.hint': {
    en: 'You can change this in Settings, or when you sign out.',
    beanie: 'you can change this in settings, or when you sign out.',
  },
  'trust.settingsLabel': { en: 'Trusted device', beanie: 'trusted device' },
  'trust.settingsDesc': {
    en: 'Keep data cached locally (unecrypted) between sign-ins for faster access',
    beanie: 'keep data cached locally (unecrypted) between sign-ins for faster access',
  },
  // ⚠️ TWO LABELS, BECAUSE "BROWSER" IS A LIE INSIDE THE NATIVE APP. greg asked for "from this
  // browser", which is right on web and PWA and is the wording that makes the LOCAL-ONLY scope
  // unmistakable. But the same menu renders inside the iOS and Android shells, where there is no
  // browser the person can point at, so the native build says "device" instead. Same action,
  // same scope, a noun each audience recognises.
  'auth.signOutClearData': {
    en: 'Sign Out & Clear All Data From This Browser',
    beanie: 'sign out & clear all data from this browser',
  },
  'auth.signOutClearDataNative': {
    en: 'Sign Out & Clear All Data From This Device',
    beanie: 'sign out & clear all data from this device',
  },

  // File-based auth
  'auth.selectMember': { en: 'Select your profile', beanie: 'select your profile' },
  'auth.enterPassword': { en: 'Please enter your password', beanie: 'please enter your password' },
  'auth.loadingFile': { en: 'counting beans...', beanie: 'counting beans...' },
  // Shown under a sign-in spinner that has been up for 10 seconds. Important surface:
  // real nouns, and one thing the person can do.
  'auth.loadingSlow': {
    en: 'Still working. This is taking longer than usual. If it does not finish, close any other beanies.family tabs and reload this page.',
    beanie:
      'still working. this is taking longer than usual. if it does not finish, close any other beanies.family tabs and reload this page.',
  },
  'auth.reconnectFile': {
    en: 'Your data file was found but needs permission to access. Click below to reconnect.',
    beanie: 'your data file was found but needs permission to access. click below to reconnect.',
  },
  'auth.reconnectButton': { en: 'Reconnect to data file', beanie: 'reconnect to data file' },
  'auth.fileLoadFailed': {
    en: 'Failed to load file. Please try again.',
    beanie: 'failed to load file. please try again.',
  },
  'auth.password': { en: 'Password', beanie: 'password' },
  'auth.enterYourPassword': { en: 'Enter your password', beanie: 'enter your password' },
  'auth.signInFailed': { en: 'Sign in failed', beanie: 'sign in failed' },
  'auth.signUpFailed': { en: 'Sign up failed', beanie: 'sign up failed' },
  'auth.subscribeNewsletter': {
    en: 'Keep me updated with product news and features',
    beanie: 'keep me updated with product news and features',
  },

  // Login — Page titles
  'login.welcome': { en: 'Welcome', beanie: 'welcome' },
  'login.title': { en: 'Login', beanie: 'login' },
  'join.title': { en: 'Join Family', beanie: 'join the pod' },
  'create.title': { en: 'Create Family', beanie: 'start your pod' },

  // Login — Invite / Join
  'login.inviteTitle': { en: 'Invite family member', beanie: 'invite your beanies' },
  'login.inviteDesc': {
    en: 'Share this magic link with your family member so they can join your pod',
    beanie: 'share this magic link with your family member so they can join your pod',
  },
  'login.copied': { en: 'Copied!', beanie: 'copied!' },
  'login.copyLink': { en: 'Copy link', beanie: 'copy link' },
  'login.shareLink': { en: 'Share link', beanie: 'share link' },
  'magicLink.shareTitle': {
    en: 'Your beanies.family magic link',
    beanie: 'your beanies.family magic link',
  },

  // Login v6 redesign
  'loginV6.badgeEncrypted': { en: 'End-to-End Encrypted', beanie: 'end-to-end encrypted' },
  'loginV6.badgeSecurity': { en: 'Bank-Grade Security', beanie: 'bank-grade security' },
  'loginV6.badgeLove': { en: 'Built with Love', beanie: 'built with love' },
  'loginV6.badgeZeroServers': {
    en: 'Zero Data on Our Servers',
    beanie: 'zero data on our servers',
  },
  'loginV6.welcomeEyebrow': {
    en: 'Welcome home',
    beanie: 'welcome home',
  },
  'loginV6.welcomePrompt': {
    en: 'Where would you like to begin?',
    beanie: 'where would you like to begin?',
  },
  // The single word in the welcomePrompt that renders with the brand gradient.
  // Kept separate so it can be styled inline without HTML in the i18n value.
  'loginV6.welcomePromptAccent': {
    en: 'begin',
    beanie: 'begin',
  },
  'loginV6.orDivider': { en: 'Or', beanie: 'or' },
  'loginV6.openSavedFileLabel': {
    en: 'Load a saved family file',
    beanie: 'load a saved family file',
  },
  'loginV6.openSavedFileDesc': {
    en: "From another account, or a backup you've restored",
    beanie: "from another account, or a backup you've restored",
  },
  // C8: shown as the disabled reason when neither a local-file backend nor the Google
  // Picker can run here (a self-hosted build on Firefox/Safari). Honestly-scoped
  // guidance instead of silently hiding the affordance.
  'loginV6.openSavedFileUnavailableHint': {
    en: 'To open a saved file here, use Chrome or Edge, or set up Google Drive',
    beanie: 'to open a saved file here, use chrome or edge, or set up google drive',
  },
  'loginV6.signInTitle': { en: 'Welcome back', beanie: 'welcome back' },
  'loginV6.signInSubtitle': {
    en: 'Sign in with your .beanpod file',
    beanie: 'sign in with your .beanpod file',
  },
  'loginV6.createPill': { en: 'Start here', beanie: 'start here' },
  'loginV6.createTagline': { en: 'New to beanies?', beanie: 'new to beanies?' },
  'loginV6.createTitle': { en: 'Plant a new pod', beanie: 'plant a new pod' },
  'loginV6.createSubtitle': {
    en: "Start your family's bean pod - encrypted, yours to keep.",
    beanie: "start your family's bean pod - encrypted, yours to keep.",
  },
  'loginV6.joinTitle': { en: 'Join your family', beanie: 'join your family' },
  'loginV6.joinSubtitle': {
    en: 'Someone sent you a join link',
    beanie: 'someone sent you a join link',
  },
  'loginV6.loadPodTitle': { en: 'Load your pod', beanie: 'load your pod' },
  'loginV6.loadPodSubtitle': {
    en: 'Your data stays on your device — always',
    beanie: 'your data stays on your device — always',
  },
  'loginV6.dropZoneText': {
    en: 'Drop your .beanpod file here',
    beanie: 'drop your .beanpod file here',
  },
  'loginV6.dropZoneBrowse': { en: 'or click to browse', beanie: 'or click to browse' },
  'loginV6.securityYourData': { en: 'Your Data, Your Cloud', beanie: 'your data, your cloud' },
  'loginV6.securityEncrypted': { en: 'AES-256 Encrypted', beanie: 'aes-256 encrypted' },
  'loginV6.securityZeroServers': {
    en: 'Zero Servers, Zero Tracking',
    beanie: 'zero servers, zero tracking',
  },
  'loginV6.fileLoaded': { en: 'loaded', beanie: 'loaded' },
  // ── Step 1 of opening a family: DECRYPT THE BEANPOD ──
  // This screen used to be titled "Sign In", which is step 2. Opening a family is two
  // phases — unwrap the family key with a family-level secret (password, family
  // passphrase, recovery kit), THEN prove which member you are with a PIN — and the app
  // only ever said so after step 1 had already succeeded
  // (`recovery.passphraseAcceptedProve`). Headings and CTAs name the object as the
  // beanpod; the subtitle is where "your family's data" is spelled out.
  'loginV6.unlockTitle': { en: 'Unlock My Beanpod', beanie: 'unlock my beanpod' },
  // ⚠️ Deliberately names NO credential. The field label directly below already does, and
  // a subtitle that named one needed a variant per capability — which is the drift class
  // that produced the original "use password instead" bug on a kit-born family.
  // ⚠️ ONE SHORT LINE, AND NO LONGER PER-FAMILY. It used to spend a whole sentence
  // explaining the two-step model ("this decrypts X's family data, next you'll sign in as a
  // member") at the top of a screen greg described as a wall of text. The heading above it
  // already says Unlock My Beanpod; this says what happens next and stops.
  'loginV6.unlockSubtitle': {
    en: 'Next step: decrypt my beanpod',
    beanie: 'next step: decrypt my beanpod',
  },
  'loginV6.unlockButton': { en: 'Unlock My Beanpod', beanie: 'unlock my beanpod' },
  'loginV6.unlockMemberCount': {
    en: '{count} members in this family',
    beanie: '{count} members in this pod',
  },
  // The one line on this screen that DOES name the credential, so it stays derived from
  // the envelope's capabilities. It also carries the privacy reassurance, which is why it
  // says "we never see it" rather than only "we don't store it".
  'loginV6.unlockFooter': {
    en: "Your password decrypts this beanpod on this device. We never see it and can't recover it.",
    beanie:
      "your password decrypts this beanpod on this device. we never see it and can't recover it.",
  },
  'loginV6.unlockFooterPassphrase': {
    en: "Your family passphrase decrypts this beanpod on this device. We never see it and can't recover it.",
    beanie:
      "your family passphrase decrypts this beanpod on this device. we never see it and can't recover it.",
  },
  'loginV6.unlockFooterEither': {
    en: 'Your data is encrypted. We never see it.',
    beanie: 'your data is encrypted. we never see it.',
  },
  // ⚠️ ONE title, deliberately. This card greets anyone who opened a beanpod that is not
  // theirs, and the advice ("ask the owner for an invite") is the same whatever the file
  // can be opened with — so naming a credential here only risked naming the wrong one.
  // It replaces a pair split on `caps.password`, which said "Don't have the password?" to
  // families that have never had one.
  'loginV6.unlockNoAccessTitle': {
    en: "Can't unlock this beanpod?",
    beanie: "can't unlock this beanpod?",
  },
  // ⚠️ NEUTRAL ON AUDIENCE AS WELL AS CREDENTIAL. This card renders whenever a file is staged
  // and undecrypted (`hasPendingEncryptedFile`), which is TRUE for a member returning to their
  // OWN family on a new device — so it must not assert whose file it is. It previously said
  // "This file contains another family's encrypted data", which was written for a stranger and
  // read by everyone. The gate cannot tell the two apart; only the copy can stop claiming.
  // Name the routes in, assert nothing else. Keep `beanie` semantically identical (important
  // surface: the real nouns stay, only the case drops).
  'loginV6.unlockNoPasswordHint': {
    en: 'You’ll need one of these: a magic link, a recovery kit, or an invite link from someone in the family.',
    beanie:
      'you’ll need one of these: a magic link, a recovery kit, or an invite link from someone in the family.',
  },
  // Family picker view
  'familyPicker.title': { en: 'Which family?', beanie: 'which beanies?' },
  'familyPicker.forgetFailed': {
    en: "Couldn't Forget This Family",
    beanie: "couldn't forget this family",
  },
  'familyPicker.subtitle': { en: 'Choose a family to sign into', beanie: 'pick your pod of beans' },
  'familyPicker.loadDifferent': { en: 'Load a different file', beanie: 'load a different file' },
  'familyPicker.noFamilies': {
    en: 'No families found on this device',
    beanie: 'no families found on this device',
  },
  'familyPicker.loadFile': { en: 'Load a family data file', beanie: 'load a family data file' },
  'familyPicker.providerLocal': { en: 'Local file', beanie: 'local file' },
  'familyPicker.providerDrive': { en: 'Google Drive', beanie: 'google drive' },
  'familyPicker.loadError': {
    en: "Couldn't load your file — please locate it again",
    beanie: "couldn't load your file — please locate it again",
  },

  // Fast login (single-family auto-select)
  'fastLogin.notYou': { en: 'Not you? Switch account', beanie: 'not you? switch account' },
  // Shown only when two or more beans have enrolled biometric on the same device.
  'fastLogin.whoIsSigningIn': { en: "Who's signing in?", beanie: 'which bean is this?' },
  'fastLogin.welcomeBack': { en: 'Welcome back', beanie: 'welcome back' },
  'fastLogin.welcomeBackName': { en: 'Welcome back, {name}!', beanie: 'welcome back, {name}!' },
  'fastLogin.loadErrorLocal': {
    en: "We looked everywhere but can't find your file — please select it again",
    beanie: "we looked everywhere but can't find your file — please select it again",
  },
  'fastLogin.loadErrorDrive': {
    en: 'Your Google Drive credentials may have expired — please sign in again',
    beanie: 'your google drive credentials may have expired — please sign in again',
  },
  'loginV6.pickBeanTitle': { en: "Who's signing in?", beanie: 'which beanie are you?' },
  'loginV6.pickBeanSubtitle': { en: 'Pick your profile', beanie: 'pick your bean' },
  'loginV6.parentBean': { en: 'Adult', beanie: 'adult beanie' },
  'loginV6.littleBean': { en: 'Child', beanie: 'child beanie' },
  'loginV6.setupNeeded': { en: 'Set up', beanie: 'set up' },
  'loginV6.signInAs': { en: 'Sign in as', beanie: 'sign in as' },
  'loginV6.createStep1': { en: 'You', beanie: 'you' },
  'loginV6.createStep2': { en: 'Save & Secure', beanie: 'save & secure' },
  'loginV6.createStep3': { en: 'Family', beanie: 'family' },
  'loginV6.createNext': { en: 'Next', beanie: 'next' },
  'loginV6.createButton': { en: 'Create Pod', beanie: 'create pod' },
  // Resume-setup recovery screen — shown when an authenticated session exists
  // but no `.beanpod` file was ever written (a half-finished onboarding, or
  // an iOS Drive redirect mid-flight).
  'resumeSetup.title': {
    en: 'Finish setting up your pod',
    beanie: 'finish setting up your pod',
  },
  // #128 resume-setup: the header says why the person is here (phase-neutral by default, the
  // storage step's own line) and the PIN step (now last, just before the write) greets a known
  // name instead of re-asking it.
  'resumeSetup.subtitle': {
    en: 'Let’s finish setting up your pod.',
    beanie: 'let’s finish setting up your pod.',
  },
  'resumeSetup.subtitlePin': {
    en: 'Almost there. Your PIN unlocks your pod on this device.',
    beanie: 'almost there. your pin unlocks your pod on this device.',
  },
  'resumeSetup.choosePinFor': {
    en: 'Choose your PIN, {name}',
    beanie: 'choose your pin, {name}',
  },
  'resumeSetup.subtitleRecovery': {
    en: "Your last setup didn't quite finish. Re-enter your password to wrap things up — we never store it, so your data stays encrypted end-to-end.",
    beanie:
      "your last setup didn't quite finish. re-enter your password to wrap things up — we never store it, so your data stays encrypted end-to-end.",
  },
  'resumeSetup.storagePrompt': {
    en: 'Where should your pod live?',
    beanie: 'where should your pod live?',
  },
  'resumeSetup.finishing': {
    en: 'Finishing up your pod…',
    beanie: 'finishing up your pod…',
  },
  'resumeSetup.startOver': {
    en: 'Start over instead',
    beanie: 'start over instead',
  },
  // #128 drive-declined: the title of the notice the storage step shows when a Drive attempt
  // (popup or web redirect) stashed a `CreateDriveErrorCode`, e.g. a "no" at Google. The body
  // comes from `createPod.driveError.*`. A decision, not a fault (orange notice, never red). Important surface: beanie keeps Google, Drive, family file.
  'resumeSetup.driveDeclinedTitle': {
    en: 'Google needs a yes from you',
    beanie: 'google needs a yes from you',
  },

  // Auto-load (non-destructive) recovery — shown when the family registry
  // confirms the user already has a pod we can fetch. Replaces the
  // destructive "rebuild from scratch" path that produced the 2026-05-15
  // data loss for Shaun. See `attemptResumeFromRegistry` in syncStore.
  'resumeSetup.checking': {
    en: 'Looking for your pod…',
    beanie: 'looking for your pod…',
  },
  'resumeSetup.foundPod': {
    en: "We found your family's pod. Enter your password to unlock it.",
    beanie: "we found your family's pod. enter your password to unlock it.",
  },
  'resumeSetup.lastSaved': {
    en: 'Last saved:',
    beanie: 'last saved:',
  },
  'resumeSetup.unlockPod': {
    en: 'Open my pod',
    beanie: 'open my pod',
  },
  'resumeSetup.couldNotFindPod': {
    en: "We couldn't auto-load your pod — please pick where it lives below.",
    beanie: "we couldn't auto-load your pod — please pick where it lives below.",
  },
  'resumeSetup.registryError': {
    en: "We couldn't reach our family servers right now — please pick where your pod lives below, or try again in a moment.",
    beanie:
      "we couldn't reach our family servers right now — please pick where your pod lives below, or try again in a moment.",
  },
  'resumeSetup.retryBody': {
    en: "We found your family but couldn't reach your pod file just now. This is usually temporary — let's try again.",
    beanie:
      "we found your family but couldn't reach your pod file just now. this is usually temporary — let's try again.",
  },
  'resumeSetup.retryCta': {
    en: 'Try again',
    beanie: 'try again',
  },
  'resumeSetup.startNewCta': {
    en: 'Start a new pod instead',
    beanie: 'start a new pod instead',
  },
  'resumeSetup.startNewConfirmTitle': {
    en: 'Set up your family?',
    beanie: 'set up your family?',
  },
  'resumeSetup.startNewConfirmMessage': {
    en: "We'll set up your family now. If you already have a family file with this name, we'll find and open it instead — your data is safe.",
    beanie:
      "we'll set up your family now. if you already have a family file with this name, we'll find and open it instead — your data is safe.",
  },
  'resumeSetup.startNewConfirmCta': {
    en: 'Set up my family',
    beanie: 'set up my family',
  },
  // Create-flow Google Drive failures. Important surface: beanie keeps the real nouns
  // (Google Drive, Google account, pop-ups, app, device).
  'createPod.driveError.title': {
    en: "Google Drive didn't connect",
    beanie: "google drive didn't connect",
  },
  'createPod.driveError.timeout': {
    en: 'Google Drive took too long to answer. Try again.',
    beanie: 'google drive took too long to answer. try again.',
  },
  'createPod.driveError.popupAbandoned': {
    en: "The Google sign-in window didn't finish. Try again, and keep that window open until it closes on its own.",
    beanie:
      "the google sign-in window didn't finish. try again, and keep that window open until it closes on its own.",
  },
  'createPod.driveError.offline': {
    en: 'You look to be offline. Check your connection and try again.',
    beanie: 'you look to be offline. check your connection and try again.',
  },
  'createPod.driveError.accessDenied': {
    en: "Google didn't allow beanies to use this account. Try again, or sign in with a different Google account.",
    beanie:
      "google didn't allow beanies to use this account. try again, or sign in with a different google account.",
  },
  'createPod.driveError.appBlocked': {
    en: "The administrator of this Google account (work or school) doesn't allow beanies. Use a personal Google account, or keep your family file on this device instead.",
    beanie:
      "the administrator of this google account (work or school) doesn't allow beanies. use a personal google account, or keep your family file on this device instead.",
  },
  'createPod.driveError.busy': {
    en: 'Google Drive is busy right now. Try again in a moment.',
    beanie: 'google drive is busy right now. try again in a moment.',
  },
  'createPod.driveError.driveFull': {
    en: 'Your Google Drive is full. Free up some space, or use a different Google account.',
    beanie: 'your google drive is full. free up some space, or use a different google account.',
  },
  'createPod.driveError.apiDisabled': {
    en: "Something on our side stopped Google Drive from connecting. We've been told. Try again in a little while.",
    beanie:
      "something on our side stopped google drive from connecting. we've been told. try again in a little while.",
  },
  'createPod.driveError.unknown': {
    en: 'Something got in the way. Try again, and if it keeps happening, the help article explains the usual causes.',
    beanie:
      'something got in the way. try again, and if it keeps happening, the help article explains the usual causes.',
  },
  // Stale-file protection R1: the OAuth proxy refused this build a Drive token. An update
  // surface, so the `beanie` value keeps the real nouns.
  'createPod.driveError.appTooOld': {
    en: 'This version of beanies.family is too old to connect to Google Drive. Update beanies, then try again.',
    beanie:
      'this version of beanies.family is too old to connect to google drive. update beanies, then try again.',
  },
  'createPod.driveError.getApp': {
    en: 'Get the beanies App',
    beanie: 'get the beanies app',
  },
  'createPod.driveError.help': {
    en: "Why didn't Google Drive connect?",
    beanie: "why didn't google drive connect?",
  },
  'createPod.driveConsentDenied': {
    en: "The file box wasn't ticked. Try again and tick this one:",
    beanie: "the file box wasn't ticked. try again and tick this one:",
  },
  // Google's consent screen for Drive file access: the storage-step hint, the drawn copy of
  // Google's row (label is Google's own wording) and the step-1 email caption. Important surface:
  // beanie values keep the real nouns.
  'createPod.consent.hint': {
    en: 'Google will show one checkbox. Tick it so beanies.family can create your family file.',
    beanie: 'google will show one checkbox. tick it so beanies.family can create your family file.',
  },
  'createPod.consent.label': {
    en: 'See, edit, create, and delete only the specific Google Drive files you use with this app',
    beanie:
      'see, edit, create, and delete only the specific google drive files you use with this app',
  },
  'createPod.consent.tick': { en: 'Tick', beanie: 'tick' },
  'createPod.consent.rowAlt': {
    en: "Google's file access checkbox",
    beanie: "google's file access checkbox",
  },
  'createPod.consent.emailPurpose': {
    en: 'Only for mail from beanies.family. Never shared or sold.',
    beanie: 'only for mail from beanies.family. never shared or sold.',
  },
  // Shopping list from a recipe (#88). Ordinary product copy, so playful beanie
  // values are fine — EXCEPT `noMemberError`, whose `Error` suffix makes
  // `uiStrings.test.ts`'s KEY_SUFFIXES classify it as an important surface
  // automatically, so its beanie value keeps the real noun ("member").
  'lists.fromRecipe.title': { en: 'Make a shopping list', beanie: 'make a shopping list' },
  'lists.fromRecipe.body': {
    en: 'Untick what you already have, edit any line, or add your own.',
    beanie: 'untick what you already have, edit any line, or add your own.',
  },
  'lists.fromRecipe.listTitle': { en: 'Shopping for {recipe}', beanie: 'shopping for {recipe}' },
  'lists.fromRecipe.created': { en: 'Shopping list ready!', beanie: 'shopping list ready!' },
  'lists.fromRecipe.view': { en: 'View', beanie: 'view' },
  'lists.fromRecipe.openExisting': { en: 'Open Shopping List', beanie: 'open shopping list' },
  'lists.fromRecipe.reviewBody': {
    en: 'You already have a shopping list for this recipe. Open it to carry on, or start a fresh one.',
    beanie:
      'you already have a shopping list for this recipe. open it to carry on, or start a fresh one.',
  },
  'lists.fromRecipe.startAnother': { en: 'Start another list', beanie: 'start another list' },
  'lists.fromRecipe.readOnly': { en: 'read only', beanie: 'read only' },
  'lists.fromRecipe.ingredientsLabel': {
    en: "What's in this recipe",
    beanie: "what's in this recipe",
  },
  // Who shops and by when, set at creation. The due date is what arms the 9am
  // reminder, so `dueHint` states that consequence at the moment it is chosen
  // rather than leaving it to be discovered the next morning.
  'lists.fromRecipe.ownerLabel': { en: 'Who’s shopping', beanie: 'who’s shopping' },
  // No `dueDateLabel` of its own — the sheet reuses `lists.detail.dueDateLabel`,
  // the same field's label in the list drawer. The short-lived duplicate was
  // auto-translated into zh as a PERSON ("requirement provider"), because
  // "Needed by" reads as "by whom" without the field for context.
  'lists.error.unknownOwner': {
    en: 'That list needs a family member',
    beanie: 'that list needs a family member',
  },
  'lists.error.showRuleRefused': {
    en: "When this list shows can't be changed.",
    beanie: "when this list shows can't be changed.",
  },
  'lists.error.unknownOwnerHelp': {
    en: 'Pick who the list is for, then try again. A list with no one attached would not reach anybody.',
    beanie:
      'pick who the list is for, then try again. a list with no one attached would not reach anybody.',
  },
  'lists.fromRecipe.dueDatePlaceholder': { en: 'No due date', beanie: 'no due date' },
  // Deliberately says "that morning", never a literal hour: the hour lives in
  // `ALL_DAY_REMINDER_HOUR`, and spelling it here would put a copy of it in every
  // locale for the constant to drift away from.
  // ONE wording for every platform, at greg's request (2026-09-13). Says "on the
  // due date" rather than a literal hour, so `ALL_DAY_REMINDER_HOUR` stays the
  // single source of truth for when.
  //
  // ⚠️ On web and the PWA this is currently a promise the app does not keep:
  // `useLocalNotifications` returns early off-native and there is no
  // service-worker fallback, so no reminder is delivered there. It becomes true
  // everywhere once lists get a `list-due` bell entry (the drawer works on every
  // platform). Until then this overstates on web — deliberately, and recorded
  // here so it is not mistaken for an oversight.
  'lists.fromRecipe.dueHint': {
    en: 'A reminder will be sent to {name} on the due date.',
    beanie: 'a reminder will be sent to {name} on the due date.',
  },
  'lists.fromRecipe.someone': { en: 'Whoever owns it', beanie: 'whoever owns it' },
  'recipes.detail.openShoppingList': { en: 'Shopping List', beanie: 'shopping list' },
  'recipes.detail.newShoppingList': {
    en: 'Start another shopping list',
    beanie: 'start another shopping list',
  },
  // Explicit .one/.other, per the project's pluralization convention — `fillTemplate`
  // is a plain replace and has no plural machinery of its own.
  'lists.fromRecipe.headingsSkipped.one': {
    en: '1 heading line from the recipe was left out. Add it back if you want it.',
    beanie: '1 heading line from the recipe was left out. add it back if you want it.',
  },
  'lists.fromRecipe.headingsSkipped.other': {
    en: '{count} heading lines from the recipe were left out. Add them back if you want them.',
    beanie: '{count} heading lines from the recipe were left out. add them back if you want them.',
  },
  'lists.fromRecipe.noMemberError': {
    en: "We couldn't tell who you are",
    beanie: "we couldn't tell who you are",
  },
  'lists.fromRecipe.noMemberHelp': {
    en: 'Your member profile has not loaded yet. Please reopen the app and try again.',
    beanie: 'your member profile has not loaded yet. please reopen the app and try again.',
  },
  'lists.fromRecipe.recipeGoneError': {
    en: 'This recipe has been deleted',
    beanie: 'this recipe has been deleted',
  },
  'lists.fromRecipe.recipeGoneHelp': {
    en: 'Someone in your family removed it while this was open, so no list was created.',
    beanie: 'someone in your family removed it while this was open, so no list was created.',
  },
  'recipes.detail.makeShoppingList': { en: 'Shopping List', beanie: 'shopping list' },
  // Where a shopping checklist goes (#116): a New List, or Add to a List the family has.
  'lists.destination.heading': { en: 'Where It Goes', beanie: 'where it goes' },
  'lists.destination.newList': { en: 'New List', beanie: 'new list' },
  'lists.destination.addToList': { en: 'Add to a List', beanie: 'add to a list' },
  'lists.destination.nameLabel': { en: 'List Name', beanie: 'list name' },
  'lists.destination.noLists': { en: 'No lists yet', beanie: 'no lists yet' },
  'lists.destination.createList': { en: 'Create List', beanie: 'create list' },
  'lists.destination.addItems.one': { en: 'Add 1 Item', beanie: 'add 1 item' },
  'lists.destination.addItems.other': { en: 'Add {n} Items', beanie: 'add {n} items' },
  // The meal drawer's one-line summary and its short button.
  'lists.destination.addTo': { en: 'Add to {list}', beanie: 'add to {list}' },
  'lists.destination.addToNew': { en: 'Add to a New List', beanie: 'add to a new list' },
  'lists.destination.addShort': { en: 'Add {n}', beanie: 'add {n}' },
  'lists.destination.added': { en: 'Added', beanie: 'added' },
  'lists.destination.itemsAdded': { en: 'Added to your list!', beanie: 'added to your list!' },
  // A list deleted on another device before the ingredients were added. Important
  // surface: keeps the real nouns, and says nothing was added.
  'lists.destination.listGoneError': {
    en: 'That list was deleted',
    beanie: 'that list was deleted',
  },
  'lists.destination.listGoneHelp': {
    en: 'Someone in your family removed it while this was open, so nothing was added. Pick another list or make a new one.',
    beanie:
      'someone in your family removed it while this was open, so nothing was added. pick another list or make a new one.',
  },
  // The shared ingredient checklist (#116).
  'ingredients.tickAll': { en: 'Tick All', beanie: 'tick all' },
  'ingredients.untickAll': { en: 'Untick All', beanie: 'untick all' },
  'ingredients.addPlaceholder': { en: 'Add an item', beanie: 'add an item' },
  'ingredients.include': { en: 'Include {item}', beanie: 'include {item}' },
  'ingredients.edit': { en: 'Edit {item}', beanie: 'edit {item}' },
  // A recipe section whose every line was merged into "In More Than One Meal".
  'ingredients.allMerged': {
    en: 'All in More Than One Meal',
    beanie: 'all in more than one meal',
  },
  // A merged line: put its parts back into their recipes. The aria names the line.
  'ingredients.split': { en: 'Split', beanie: 'split' },
  'ingredients.splitAria': { en: 'Split {item}', beanie: 'split {item}' },
  // The ✨ on a line magic beans merged (the glyph is decorative; this is its name).
  'ingredients.byMagic': { en: 'Found by magic beans', beanie: 'found by magic beans' },
  'resumeSetup.podCorrupted': {
    en: "Your pod file appears damaged and can't be opened. Please contact support@beanies.family with the diagnostic details below — we may be able to help.",
    beanie:
      "your pod file appears damaged and can't be opened. please contact support@beanies.family with the diagnostic details below — we may be able to help.",
  },
  // The overlay now HIDES its Clear-data button for this message
  // (`setFatal(..., { clearDataHelps: false })` in
  // `utils/payloadFailureSurface.ts`), so the sentence about clearing is no
  // longer load-bearing against an adjacent button. It stays because the
  // instinct it heads off is the user's own — "the app is broken, wipe it and
  // start again" — and because the app cannot hide the Clear-data control in
  // Settings. Do not delete it on the grounds that the button is gone.
  'resumeSetup.podTooLarge': {
    en: 'This device ran out of memory opening a family file this size. Your file is safe: nothing is damaged and nothing has been deleted. Reloading is worth a try; clearing your data will not help, because the file itself is unchanged. A computer or a newer device will still open it. If it keeps happening, send support@beanies.family the details below and we can make the file smaller for you.',
    beanie:
      'this device ran out of memory opening a family file this size. your file is safe: nothing is damaged and nothing has been deleted. reloading is worth a try; clearing your data will not help, because the file itself is unchanged. a computer or a newer device will still open it. if it keeps happening, send support@beanies.family the details below and we can make the file smaller for you.',
  },
  // The INLINE variant, for the compact error slots under a password field
  // (LoadPodView, SettingsPage, the join and login flows). The overlay copy
  // above is three sentences and points at "the details below" and a Clear-data
  // button that exist only on the fatal overlay — using it here would reference
  // UI the user cannot see.
  'podTooLarge.inline': {
    en: 'This device ran out of memory opening your family file. Your file is safe; the problem is this device, not your data. A computer or a newer device will still open it.',
    beanie:
      'this device ran out of memory opening your family file. your file is safe; the problem is this device, not your data. a computer or a newer device will still open it.',
  },
  // The corrupt-payload INLINE variant. `loginFlow.recoveryCorruptBody` cannot
  // stand in for it: that string was written for OpenRecoveryPanel, which has a
  // load-a-different-file escape, so it says "try again, or load a different
  // copy" — advice that points at UI these compact slots do not have, and a
  // retype loop for a failure no password can fix. A join INVITEE has no copy of
  // the family file at all.
  // The import-a-file decrypt fallback in Settings. Deliberately generic: the
  // underlying `result.error` can be a raw exception message, which must not be
  // rendered to a non-English user.
  'settings.decryptFailed': {
    en: "That file couldn't be opened. Check you picked the right .beanpod file, then try again.",
    beanie: "that file couldn't be opened. check you picked the right .beanpod, then try again.",
  },
  // The post-init health check's "we finished but there is nothing here" case.
  // Was a hardcoded English literal rendered straight into the overlay.
  'app.initError.noData': {
    en: 'beanies started up but could not find your family data.',
    beanie: 'beanies woke up but could not find your family data.',
  },
  // The sync bar's toast title when the pod itself cannot be opened. The detail
  // line carries the specific reason (`podTooLarge.inline` / `podCorrupted.inline`).
  'sync.podUnopenable': {
    en: "Your family file couldn't be opened on this device",
    beanie: "your family file couldn't be opened on this device",
  },
  'header.refreshUnopenable': {
    en: "Nothing to refresh — this device can't open your family file. Your data on screen is still yours.",
    beanie:
      "nothing to refresh — this device can't open your family file. your data on screen is still yours.",
  },
  'join.error.fileCorrupt': {
    en: "Your family's data could not be read and may be damaged. A new invite link points at the same file, so it will not help. Please ask whoever invited you to get in touch with support@beanies.family.",
    beanie:
      "your family's data could not be read and may be damaged. a new invite link points at the same file, so it will not help. please ask whoever invited you to get in touch with support@beanies.family.",
  },
  // The join flow's out-of-memory case. Distinct from `join.error.fileDecrypt`,
  // which tells the joiner to ask for a new invite link: the invite is fine and
  // a new one changes nothing.
  'join.error.fileTooLarge': {
    en: "This device ran out of memory opening your family's data. Nothing is wrong with your invite; the pod is simply bigger than this device can open. Try again on a device with more memory.",
    beanie:
      "this device ran out of memory opening your family's data. nothing is wrong with your invite; the pod is simply bigger than this device can open. try again on a device with more memory.",
  },
  // The decrypt-step case, where a stale key and damaged bytes look identical.
  // Names the recoverable half, because that one has an action.
  // The overlay variant of `podCredentialStale.inline`. Names the recovery kit,
  // because at the point the OVERLAY is raised there is no password field on
  // screen and the saved key is the thing that failed.
  'resumeSetup.podCredentialStale': {
    en: "Your family's data could not be unlocked on this device. The saved key may be out of date — a family member may have changed the password or removed a member. Reload and sign in with your password, or use your recovery kit. Your data is safe.",
    beanie:
      "your family's data could not be unlocked on this device. the saved key may be out of date — a family member may have changed the password or removed a member. reload and sign in with your password, or use your recovery kit. your data is safe.",
  },
  // The two ways a lineage check can BLOCK. Both are recoverable, and both name
  // the action, because the alternative — a merge — would silently discard one
  // side's work about half the time.
  // Pod compaction (owner-only, dev-flagged). The confirm names the two things
  // that actually change for the family: other devices must catch up, and the
  // edit history goes.
  // The "?" popover. The question a person actually has is "if the history is
  // not needed, why is it there?" — and the honest answer is that it IS needed,
  // right up until every device is level.
  'compaction.why.record': {
    en: 'beanies keeps a record of past changes so your devices can catch up with each other after being offline. Once they have all caught up, the record is not needed.',
    beanie:
      'beanies keeps a record of past changes so your devices can catch up with each other after being offline. once they have all caught up, the record is not needed.',
  },
  'compaction.why.settled': {
    en: 'Compacting keeps every account, transaction, task and memory. Only the record of past changes is removed.',
    beanie:
      'compacting keeps every account, transaction, task and memory. only the record of past changes is removed.',
  },
  'compaction.why.older': {
    en: 'beanies saves a copy of the current file first, so you can go back to it if you ever need to.',
    beanie:
      'beanies saves a copy of the current file first, so you can go back to it if you ever need to.',
  },
  'compaction.why.devices': {
    en: 'Your other devices switch to the compacted file on their own. A device still on an older version of beanies stops syncing until it is updated, so it is worth asking anyone who has not updated to do it.',
    beanie:
      'your other devices switch to the compacted file on their own. a device still on an older version of beanies stops syncing until it is updated, so it is worth asking anyone who has not updated to do it.',
  },
  'compaction.bringDevicesOnline': {
    en: "Before you start, make sure your family's other devices have been online recently, so they are up to date.",
    beanie:
      "before you start, make sure your family's other devices have been online recently, so they are up to date.",
  },
  // Two variants, because the sibling copy is written only where the storage
  // provider can write one. Promising it to a local-file family would be asking
  // for consent to a one-way migration on a guarantee they were never given.
  // ── Compaction progress modal ──────────────────────────────────────────
  // ⚠️ NOT BEANIE-SPEAK IN THE FAILURE AND INSTRUCTION COPY. These sentences
  // tell someone which device to go and open; "bean" for a device makes a
  // precise instruction ambiguous at the one moment precision matters.
  'compactionProgress.title': {
    en: 'Tidying up your family file',
    beanie: 'tidying up your family file',
  },
  'compactionProgress.subtitle': {
    en: 'This takes a moment. Please keep beanies open.',
    beanie: 'this takes a moment. please keep beanies open.',
  },
  'compactionProgress.step0': {
    en: 'Checking everyone is up to date',
    beanie: 'checking everyone is up to date',
  },
  'compactionProgress.step1': {
    en: 'Saving a copy beside your family file',
    beanie: 'saving a copy beside your family file',
  },
  'compactionProgress.step2': { en: 'Tidying up the history', beanie: 'tidying up the history' },
  'compactionProgress.step3': {
    en: 'Sharing it with your family',
    beanie: 'sharing it with your family',
  },
  'compactionProgress.doneTitle': { en: 'All tidied up!', beanie: 'all tidied up!' },
  'compactionProgress.doneSubtitle': {
    en: 'Your family file is smaller and quicker to open.',
    beanie: 'your family file is smaller and quicker to open.',
  },
  // `{amount}` is a formatted size, `{percent}` a whole number.
  'compactionProgress.saved': {
    en: '{amount} smaller · {percent}% less to download',
    beanie: '{amount} smaller · {percent}% less to download',
  },
  'compactionProgress.doneNothingToDo': {
    en: 'Your other devices pick this up on their own the next time they open beanies.',
    beanie: 'your other devices pick this up on their own the next time they open beanies.',
  },
  'compactionProgress.todoTitle': {
    en: 'Still to do',
    beanie: 'still to do',
  },
  'compactionProgress.todoItem': {
    en: 'Open beanies on their device and let it update. Until then they keep seeing the older copy of your family data, and anything they add will not be kept.',
    beanie:
      'open beanies on their device and let it update. until then they keep seeing the older copy of your family data, and anything they add will not be kept.',
  },
  'compactionProgress.todoFoot': {
    en: 'Everyone else catches up on their own. Nothing is lost either way.',
    beanie: 'everyone else catches up on their own. nothing is lost either way.',
  },
  'compactionProgress.failedTitle': {
    en: 'That did not finish',
    beanie: 'that did not finish',
  },
  'compactionProgress.failedSubtitle': {
    en: 'Your family file has not been changed.',
    beanie: 'your family file has not been changed.',
  },
  'compaction.safetyCopyNote': {
    en: 'beanies keeps a copy of the current file beside it in your storage, and asks you to save one to this device too. To go back to the saved one, use Load another Family Data File above. The one in your storage is there if you ever need support to help you back.',
    beanie:
      'beanies keeps a copy of the current file beside it in your storage, and asks you to save one to this device too. to go back to the saved one, use load another family data file above. the one in your storage is there if you ever need support to help you back.',
  },
  'compaction.safetyCopyNoteManual': {
    en: 'beanies asks you to save a copy of the current file first. To go back to it, use Load another Family Data File above.',
    beanie:
      'beanies asks you to save a copy of the current file first. to go back to it, use load another family data file above.',
  },
  'compaction.confirmTitle': {
    en: 'Compact your family file?',
    beanie: 'compact your family file?',
  },
  'compaction.confirmMessage': {
    en: "beanies will rebuild your family file without its record of past changes, so it opens faster. Everything you've added stays. beanies saves a copy of the current file first, and your other devices switch over on their own once they are up to date.",
    beanie:
      "beanies will rebuild your family file without its record of past changes, so it opens faster. everything you've added stays. beanies saves a copy of the current file first, and your other devices switch over on their own once they are up to date.",
  },
  'compaction.confirmCta': { en: 'Compact it', beanie: 'compact it' },
  'compaction.refused': {
    en: "beanies didn't compact your family file",
    beanie: "beanies didn't compact your family file",
  },
  'compaction.refused.not-synced': {
    en: 'Some changes have not reached the cloud yet. Wait for the sync to finish, then try again.',
    beanie:
      'some changes have not reached the cloud yet. wait for the sync to finish, then try again.',
  },
  'compaction.refused.cannot-verify': {
    en: 'beanies could not check whether this device is up to date with the cloud. Your data is fine; the check itself failed. Try again in a moment.',
    beanie:
      'beanies could not check whether this device is up to date with the cloud. your data is fine; the check itself failed. try again in a moment.',
  },
  'compaction.refused.checkAgain': { en: 'Check Again', beanie: 'check again' },
  'compaction.refused.backup-not-delivered': {
    en: 'The backup was not saved, so beanies stopped. Nothing has changed. Try again and save the file when asked.',
    beanie:
      'the backup was not saved, so beanies stopped. nothing has changed. try again and save the file when asked.',
  },
  'compaction.refused.safety-copy-failed': {
    en: 'beanies could not save a copy of your family file next to it, so it stopped before changing anything. Check your storage connection and try again.',
    beanie:
      'beanies could not save a copy of your family file next to it, so it stopped before changing anything. check your storage connection and try again.',
  },
  'compaction.refused.safety-copy-damaged': {
    en: 'The copy beanies saved did not come back the same as it went out, so beanies stopped before changing anything. Nothing about your family file has changed. Check your storage connection and try again.',
    beanie:
      'the copy beanies saved did not come back the same as it went out, so beanies stopped before changing anything. nothing about your family file has changed. check your storage connection and try again.',
  },
  'compaction.refused.backup-too-large': {
    en: 'This device ran out of memory making the backup, so beanies stopped before changing anything. Nothing has changed. Try again on a device with more memory.',
    beanie:
      'this device ran out of memory making the backup, so beanies stopped before changing anything. nothing has changed. try again on a device with more memory.',
  },
  'compaction.exportCheckMsg': {
    en: "Check your files and make sure the copy is really there. Nothing is deleted either way; this is the copy you'd go back to if you ever needed it.",
    beanie:
      "check your files and make sure the copy is really there. nothing is deleted either way; this is the copy you'd go back to if you ever needed it.",
  },
  // The file was saved by a NEWER beanies. Four registers of one sentence
  // (sync bar, boot overlay, pod-access, join); the Help Center article is
  // written once and all four agree with it.
  'podNewerVersion.inline': {
    en: 'This family file was saved by a newer version of beanies. Update beanies on this device to open it. Nothing on this device is lost.',
    beanie:
      'this family file was saved by a newer version of beanies. update beanies on this device to open it. nothing on this device is lost.',
  },
  'resumeSetup.podNewerVersion': {
    en: 'This family file was saved by a newer version of beanies. Update beanies on this device to open it. Nothing on this device is lost.',
    beanie:
      'this family file was saved by a newer version of beanies. update beanies on this device to open it. nothing on this device is lost.',
  },
  // The native update prompt and the way out of the update block. The `beanie`
  // values are the same words all lowercase: plain English on this surface (no
  // bean or pod euphemism), matching the compaction copy decision, because a
  // person being asked to update should not have to decode anything.
  //
  // ⚠️ NOTHING HERE IS PLATFORM-SPECIFIC. iOS cannot update inside the app (it
  // opens the App Store); Android may. One message that is true on both.
  'appUpdate.prompt.title': {
    en: 'Update beanies',
    beanie: 'update beanies',
  },
  'appUpdate.prompt.message': {
    en: 'A newer version of beanies is available. Update to stay in step with your family.',
    beanie: 'a newer version of beanies is available. update to stay in step with your family.',
  },
  'appUpdate.prompt.confirm': {
    en: 'Update',
    beanie: 'update',
  },
  'appUpdate.prompt.notNow': {
    en: 'Not now',
    beanie: 'not now',
  },
  // The block's action label. It repeats the overlay message's own instruction,
  // which is what a label should do.
  'appUpdate.openStore': {
    en: 'Update beanies',
    beanie: 'update beanies',
  },
  // Toast after the "Update beanies" button on the web finds nothing newer.
  'appUpdate.alreadyCurrent': {
    en: 'beanies is already up to date.',
    beanie: 'beanies is already up to date.',
  },
  // Toast after the same button when this version was refused for saving (R1) and there is still
  // no newer version to load. Plain words in both values: a data surface, nothing to decode.
  'appUpdate.noNewerVersion': {
    en: 'No newer version is available yet. beanies.family will keep checking and start saving again as soon as it can.',
    beanie:
      'no newer version is available yet. beanies.family will keep checking and start saving again as soon as it can.',
  },
  'settings.importFailed': {
    en: 'That file could not be imported.',
    beanie: 'that file could not be imported.',
  },
  'settings.importNeedsPassword': {
    en: 'That file is encrypted. Enter its password to import it.',
    beanie: 'that file is encrypted. enter its password to import it.',
  },
  'podAccess.error.newerVersion': {
    en: 'That family file was saved by a newer version of beanies. Update beanies on this device to open it. Nothing on this device is lost.',
    beanie:
      'that family file was saved by a newer version of beanies. update beanies on this device to open it. nothing on this device is lost.',
  },
  'join.error.newerVersion': {
    en: 'That family file was saved by a newer version of beanies. Update beanies on this device, then open your invite link again. Nothing on this device is lost.',
    beanie:
      'that family file was saved by a newer version of beanies. update beanies on this device, then open your invite link again. nothing on this device is lost.',
  },
  // Stale-file protection R1, the join flow's copy: the joiner has nothing on this device yet,
  // so "everything here is safe" (the pod-access copy) would be untrue. Real nouns in `beanie`.
  'join.error.appTooOld': {
    en: 'This version of beanies.family is too old to open your family file. Update beanies on this device, then open your link again.',
    beanie:
      'this version of beanies.family is too old to open your family file. update beanies on this device, then open your link again.',
  },
  'compaction.refused.not-owner': {
    en: 'Only the person who set up your family can compact the family file.',
    beanie: 'only the person who set up your family can compact the family file.',
  },
  // The DUE note. Two variants, because a device that has actually failed to
  // open the file is a different fact from a file that has merely grown — and
  // the first is the one a family should act on today.
  'compaction.dueBecauseLarge': {
    en: 'Your family file has grown large. Compacting now is a good idea.',
    beanie: 'your family file has grown large. compacting now is a good idea.',
  },
  'compaction.dueBecauseFailed': {
    en: 'A device in your family could not open the family file. Compacting will fix that.',
    beanie: 'a device in your family could not open the family file. compacting will fix that.',
  },
  'compaction.doneOlderVersion': {
    en: 'Done. {list} will need to update beanies before it syncs again.',
    beanie: 'done. {list} will need to update beanies before it syncs again.',
  },
  // The standing notice in Settings and the confirm's detail, composed ONCE in
  // `usePodHealth`. Names people, never versions (absent on exactly those
  // rows) and never devices (beanies has no per-device identity).
  // ⚠️ IT MUST STATE THE CONSEQUENCE, not just the request. This used to read
  // "Ask them to update beanies before you compact." and stopped there, so the
  // owner clicked past a soft advisory with no idea what it cost. That advisory
  // was the only thing standing between a family and the 2026-09-08 loss: a
  // device below the floor cannot read a compacted pod but writes over it anyway,
  // and anything created on it in the meantime is NOT recoverable. Deliberately
  // still a choice rather than a refusal (the owner may have a good reason, and a
  // hard stop would block a legitimate compaction) - but an informed one.
  //
  // ⚠️ REAL NOUNS IN THE `beanie` VALUE. This is a data-loss surface, so "data",
  // "device" and "update" stay; only the case drops. See CLAUDE.md § Beanie mode.
  'compaction.olderVersion.notice': {
    en: '{list} last opened beanies on an older version. Please help them update to the latest version first. If you compact now, anything they add between now and when they update will be lost, and it cannot be recovered.',
    beanie:
      '{list} last opened beanies on an older version. please help them update to the latest version first. if you compact now, anything they add between now and when they update will be lost, and it cannot be recovered.',
  },
  'compaction.refused.no-envelope': {
    en: 'beanies could not find your family file details. Reload and try again.',
    beanie: 'beanies could not find your family file details. reload and try again.',
  },
  'compaction.refused.no-permission': {
    en: 'beanies cannot write to your family file at the moment, so it has not changed anything. Reconnect your storage, or grant access to the file again, then try tidying it once more.',
    beanie:
      'beanies cannot write to your family file at the moment, so it has not changed anything. reconnect your storage, or grant access to the file again, then try tidying it once more.',
  },
  'compaction.failedHelp': {
    en: 'Nothing has changed and your data is safe. If it keeps happening, send support@beanies.family the details.',
    beanie:
      'nothing has changed and your data is safe. if it keeps happening, send support@beanies.family the details.',
  },
  'compaction.needsUpdateHelp': {
    en: 'This family file holds changes made by a newer version of beanies. Update beanies on this device, then compact again. Nothing has changed and your data is safe.',
    beanie:
      'this family file holds changes made by a newer version of beanies. update beanies on this device, then compact again. nothing has changed and your data is safe.',
  },
  'compaction.publishFailed': {
    en: 'The compacted file was not saved to the cloud',
    beanie: 'the compacted file was not saved to the cloud',
  },
  'compaction.publishFailedHelp': {
    en: 'Your backup is on this device and your data is safe. Reload beanies and it will finish the job.',
    beanie:
      'your backup is on this device and your data is safe. reload beanies and it will finish the job.',
  },
  'settings.compactPod': { en: 'Compact Family File', beanie: 'compact family file' },
  'settings.compactSection': { en: 'Compact Your Family File', beanie: 'compact your family file' },
  'settings.compactSectionDesc': {
    en: "beanies keeps a record of every change to your family file. Over time that record makes the file bigger and slower to open, especially on older phones and tablets. Compacting removes the record and keeps everything you've added.",
    beanie:
      "beanies keeps a record of every change to your family file. over time that record makes the file bigger and slower to open, especially on older phones and tablets. compacting removes the record and keeps everything you've added.",
  },
  // One way forward, and the message names the loss and apologises. These keys sit
  // under the `podLineage.` important-surface floor: the beanie values keep the real nouns.
  'podLineage.bannerTitle': {
    en: 'Your family file was updated on another device',
    beanie: 'your family file was updated on another device',
  },
  'podLineage.bannerMessage': {
    en: 'Changes made on this device could not be merged with it. Loading the family file may remove them. If anything is missing afterwards, please add it again. Sorry for the inconvenience.',
    beanie:
      'changes made on this device could not be merged with it. loading the family file may remove them. if anything is missing afterwards, please add it again. sorry for the inconvenience.',
  },
  'podLineage.conflictTitle': {
    en: 'Your family file needs a hand',
    beanie: 'your family file needs a hand',
  },
  // The one button on the lineage banner, and the confirm label on
  // `LocalDocUnreadableBanner`'s dialog.
  'podLineage.useFileCta': {
    en: 'Load Family File',
    beanie: 'load family file',
  },
  'podLineage.useFileBusy': { en: 'Opening…', beanie: 'opening…' },
  'podLineage.useFileDone': {
    en: 'This device is now on the family file.',
    beanie: 'this device is now on the family file.',
  },
  // Stale-file protection (ADR-052): the calm notice after a repair, and the message that
  // stays when a repair fell short. Important surface (data loss): the beanie values keep the
  // real nouns and only drop case.
  'staleFile.repaired.title': {
    en: 'Family Data Refreshed',
    beanie: 'family data refreshed',
  },
  'staleFile.repaired.message': {
    en: 'An older copy of your family file was saved over a newer one. Nothing was lost; everything is back in place.',
    beanie:
      'an older copy of your family file was saved over a newer one. nothing was lost; everything is back in place.',
  },
  'staleFile.partial.title': {
    en: 'Some Recent Changes May Be Missing',
    beanie: 'some recent changes may be missing',
  },
  'staleFile.partial.message': {
    en: 'An older copy of your family file was saved over a newer one, and we could not bring everything back. Please keep this device signed in, and contact support@beanies.family so we can help recover your changes.',
    beanie:
      'an older copy of your family file was saved over a newer one, and we could not bring everything back. please keep this device signed in, and contact support@beanies.family so we can help recover your changes.',
  },
  'podLineage.useFileFailed': {
    en: 'beanies could not finish opening the family file. Check your connection and try again.',
    beanie:
      'beanies could not finish opening the family file. check your connection and try again.',
  },
  // The sync-bar and toast body for the same state: names the loss, same rule as the banner.
  'podLineage.unsyncedInline': {
    en: 'Your family file was updated on another device, and changes made on this device could not be merged with it. Loading the family file may remove them.',
    beanie:
      'your family file was updated on another device, and changes made on this device could not be merged with it. loading the family file may remove them.',
  },
  'podLineage.conflictInline': {
    en: 'Two devices compacted your family file at the same time. beanies cannot safely pick between them. Please contact support@beanies.family before making more changes.',
    beanie:
      'two devices compacted your family file at the same time. beanies cannot safely pick between them. please contact support@beanies.family before making more changes.',
  },
  'podMerge.failedInline': {
    en: 'beanies.family could not combine the changes in your family file with the ones on this device, so nothing has been written over. Your changes are kept here. Close any other beanies.family tabs and reload; if this keeps happening, export your changes from Settings and contact support@beanies.family.',
    beanie:
      'beanies.family could not combine the changes in your family file with the ones on this device, so nothing has been written over. your changes are kept here. close any other beanies.family tabs and reload; if this keeps happening, export your changes from settings and contact support@beanies.family.',
  },
  'podUnreadable.inline': {
    en: 'beanies could not read your family file this time. It may have been part-way through saving on another device, or it may have been written by a newer version of beanies. Nothing has been changed. Try again in a moment, and update beanies on this device if the message keeps coming back.',
    beanie:
      'beanies could not read your family file this time. it may have been part-way through saving on another device, or written by a newer version of beanies. nothing has been changed. try again in a moment, and update beanies on this device if it keeps happening.',
  },
  // ⚠️ THIS DEVICE'S OWN COPY, not the family file. Deliberately distinct from
  // `podUnreadable.inline` above, which is about the DOWNLOADED file and tells
  // the user to update beanies — advice that would be simply wrong here.
  // The reassurance comes first because it is the thing that is true and the
  // thing the user most needs: nothing has been replaced, their work is still
  // here. The two exits are named in order of likelihood.
  'podLocalUnreadable.inline': {
    en: 'beanies.family could not open this device\'s own copy of your family data, so it has not been replaced with the family file. Anything you have not saved yet is still here. This usually means beanies.family is open in another tab or window. Close the others and reload this page. If the message stays, choose "Load Family File" below (changes made only on this device will be let go), or export your data from Settings and contact support@beanies.family.',
    beanie:
      'beanies.family could not open this device\'s own copy of your family data, so it has not been replaced with the family file. anything you have not saved yet is still here. this usually means beanies.family is open in another tab or window. close the others and reload this page. if the message stays, choose "load family file" below (changes made only on this device will be let go), or export your data from settings and contact support@beanies.family.',
  },
  // The banner heading for the above. Short — the sentence does the work.
  'podLocalUnreadable.title': {
    en: "This device's copy could not be opened",
    beanie: "this device's copy could not be opened",
  },
  // The confirm before discarding this device's copy. It must be explicit that
  // the cost is unknown: we could not read the local copy, so we cannot say
  // what is in it — which is exactly why this is a `danger` confirm.
  'podLocalUnreadable.useFileConfirmTitle': {
    en: 'Use the family file instead?',
    beanie: 'use the family file instead?',
  },
  'podLocalUnreadable.useFileConfirmMessage': {
    en: "beanies.family will load your family file and let go of this device's own copy. Because that copy could not be opened, there is no way to tell whether it held anything that was never saved. Everything already saved to your family file is safe. If you would rather not risk it, close any other beanies.family tabs and reload this page first.",
    beanie:
      "beanies.family will load your family file and let go of this device's own copy. because that copy could not be opened, there is no way to tell whether it held anything that was never saved. everything already saved to your family file is safe. if you would rather not risk it, close any other beanies.family tabs and reload this page first.",
  },
  // ⚠️ THE OVERLAY VARIANT, and it names ONLY actions that exist before the app
  // shell is up. The inline copy points at "Load Family File" and Settings;
  // neither is on the sign-in or resume screen, so repeating it there would put
  // instructions on screen for buttons the user cannot see.
  // ⚠️ AN OLD FILE, NOT A NEW ONE. Its sibling `podNewerVersion.inline` tells the
  // user to update beanies, which is the right answer for a file from the future
  // and a wasted trip for one from the past. Naming the version is the point:
  // "could not be opened" sent people looking for damage that is not there.
  'podOlderVersion.inline': {
    en: 'This family file was saved by a much older version of beanies and can no longer be opened. Nothing is wrong with your current family data. If this is the only copy you have, contact support@beanies.family and we will help.',
    beanie:
      'this family file was saved by a much older version of beanies and can no longer be opened. nothing is wrong with your current family data. if this is the only copy you have, contact support@beanies.family and we will help.',
  },
  'resumeSetup.podOlderVersion': {
    en: 'This family file was saved by a much older version of beanies and can no longer be opened. Nothing is wrong with your family data. Contact support@beanies.family if this is the only copy you have.',
    beanie:
      'this family file was saved by a much older version of beanies and can no longer be opened. nothing is wrong with your family data. contact support@beanies.family if this is the only copy you have.',
  },
  'resumeSetup.podLocalUnreadable': {
    en: "beanies.family could not open this device's own copy of your family data. Nothing has been changed and nothing has been lost. This usually means beanies.family is already open in another tab or window, so close the others and reload this page. If it keeps happening, contact support@beanies.family.",
    beanie:
      "beanies.family could not open this device's own copy of your family data. nothing has been changed and nothing has been lost. this usually means beanies.family is already open in another tab or window, so close the others and reload this page. if it keeps happening, contact support@beanies.family.",
  },
  // The overlay variant, for a lineage block raised at OPEN where there is no
  // sync bar on screen.
  'resumeSetup.podLineageBlocked': {
    en: 'Your family file was reorganised on another device, and this one still has changes that were never saved to it. Nothing has been lost, but the two cannot be combined here and reloading will not change that. Please contact support@beanies.family before making more changes on this device.',
    beanie:
      'your family file was reorganised on another device, and this one still has changes that were never saved to it. nothing has been lost, but the two cannot be combined here and reloading will not change that. please contact support@beanies.family before making more changes on this device.',
  },
  'podCredentialStale.inline': {
    en: "Your family's data could not be unlocked. Your saved key may be out of date, so try your password. If that does not work, contact support@beanies.family.",
    beanie:
      "your family's data could not be unlocked. your saved key may be out of date, so try your password. if that does not work, contact support@beanies.family.",
  },
  'podCorrupted.inline': {
    en: 'Your family data could not be read and may be damaged. Trying again will not help. Please contact support@beanies.family so we can look at it with you.',
    beanie:
      'your family data could not be read and may be damaged. trying again will not help. please contact support@beanies.family so we can look at it with you.',
  },

  // Generic "wrong password" prompt — used by ResumePodSetup auto-load too.
  'auth.passwordIncorrect': {
    en: "That password didn't unlock the pod. Please try again.",
    beanie: "that password didn't unlock the pod. please try again.",
  },
  'loginV6.alreadyHavePod': { en: 'Already have a pod?', beanie: 'already have a pod?' },
  'loginV6.loadItLink': { en: 'Load it', beanie: 'load it' },
  'loginV6.storageTitle': {
    en: 'Where should we save your pod?',
    beanie: 'where should we save your pod?',
  },
  'loginV6.storageLocal': { en: 'Local file', beanie: 'local file' },
  'loginV6.storageLocalDesc': {
    en: 'Save a .beanpod file to your device',
    beanie: 'save a .beanpod file to your device',
  },
  'loginV6.addBeansTitle': { en: 'Add your family 🫘', beanie: 'add your family 🫘' },
  'loginV6.addMember': { en: 'Add member', beanie: 'add bean' },
  'loginV6.addAnotherBeanie': { en: 'Add another family member?', beanie: 'add another beanie?' },
  'loginV6.addAnAdult': { en: 'Add an adult', beanie: 'add an adult' },
  'loginV6.addALittleBean': { en: 'Add a child', beanie: 'add a little bean' },
  'loginV6.finish': {
    en: 'Finish · take me to the nook 🏡',
    beanie: 'finish · take me to the nook 🏡',
  },
  'loginV6.skip': { en: 'Skip — just me for now', beanie: 'skip — just me for now' },
  'loginV6.joinButton': { en: "Join My Family's Pod", beanie: 'join your pod!' },
  'loginV6.wantYourOwn': { en: 'Want your own?', beanie: 'want your own?' },
  'loginV6.createLink': { en: 'Create a new pod', beanie: 'create a new pod' },
  'loginV6.acceptsBeanpod': { en: 'Accepts .beanpod files', beanie: 'accepts .beanpod files' },
  'loginV6.reconnectToLoad': {
    en: 'Reconnect to Google to load {familyName}',
    beanie: 'reconnect to google to load {familyName}',
  },
  // ── Login-flow recovery panel (2026-08-28 login rethink) ──
  'loginFlow.recoveryTitle': { en: "You're Verified", beanie: "you're in — almost!" },
  'loginFlow.recoveryAuthBody': {
    en: 'We just need to reconnect to Google to fetch your family data. Your sign-in is done — one tap and your beans are back.',
    beanie:
      'we just need to reconnect to google to fetch your beans. your sign-in is done — one tap and they are back.',
  },
  'loginFlow.recoveryPermissionBody': {
    en: 'Your browser needs permission to read your family data file again. Grant it once and your beans are back.',
    beanie:
      'your browser needs permission to read your family file again. grant it once and your beans are back.',
  },
  'loginFlow.recoveryNotFoundBody': {
    en: "We couldn't find your family data file where it used to be. It may have moved — you can pick it again.",
    beanie:
      "we couldn't find your family file where it used to be. it may have moved — you can pick it again.",
  },
  'loginFlow.recoveryErrorBody': {
    en: "Something got in the way of loading your family data. It's usually temporary — try again.",
    beanie:
      "something got in the way of loading your family data. it's usually temporary — try again.",
  },
  // ── Logout tiers + Google disconnect (login rethink Phase 5) ──
  'auth.switchMember': { en: 'Switch Member', beanie: 'switch member' },
  'auth.switchMemberHint': {
    en: 'Hand the app to another family member — your family data stays open, they just sign in as themselves.',
    beanie:
      'hand the app to another member — your family data stays open, they just sign in as themselves.',
  },
  'googleDisconnect.title': {
    en: 'Disconnect Google Everywhere',
    beanie: 'disconnect google everywhere',
  },
  'googleDisconnect.description': {
    en: "For emergencies — if you think this device or your tokens were stolen. Cuts beanies' Google access for EVERY device and family member using this Google account; each will need to reconnect. For a normal sign-out, just use Sign Out.",
    beanie:
      "for emergencies — if you think this device or your tokens were stolen. cuts beanies' google access for every device on this google account.",
  },
  'googleDisconnect.action': { en: 'Disconnect Everywhere', beanie: 'disconnect everywhere' },
  'googleDisconnect.confirmTitle': {
    en: 'Disconnect Google Everywhere?',
    beanie: 'disconnect google everywhere?',
  },
  'googleDisconnect.confirmMessage': {
    en: 'Every device and family member using this Google account with beanies will lose access until they reconnect. Continue?',
    beanie:
      'every device and member using this google account with beanies will lose access until they reconnect. continue?',
  },
  // ── Recovery kit + passphrase (login rethink Phase 3) ──
  'deviceLink.title': { en: 'Quick Magic Link', beanie: 'quick magic link' },
  'deviceLink.description': {
    en: 'Signing in on a new phone or computer right now? Create a magic link, scan it with that device’s camera, then sign in there with your PIN.',
    beanie:
      'signing in on a new phone or computer right now? create a magic link, scan it with that device’s camera, then sign in there with your pin.',
  },
  // ⚠️ RESTORED AFTER AN ACCIDENTAL DELETION. A regex meant to remove the orphaned
  // `deviceLink.mint` label was non-greedy across lines, so starting at a SINGLE-LINE entry it
  // ran on to the next `\n  },` and swallowed this block too. `useMintedLink` reads this key on
  // both the watchdog and the throw paths, so losing it would have rendered a raw key to the
  // user at exactly the moment a mint failed.
  'deviceLink.mintFailed': {
    en: "Couldn't create the magic link. Check your connection and try again.",
    beanie: "couldn't create the magic link. check your connection and try again.",
  },
  'deviceLink.publishFailed': {
    en: "The magic link couldn't be saved to your family file. Check your connection and try again.",
    beanie:
      "the magic link couldn't be saved to your family file. check your connection and try again.",
  },
  // ⚠️ A SEPARATE KEY FROM `deviceLink.description`, AND NOT INTERCHANGEABLE. That one is the
  // pre-mint instruction on the card; this is the caption under the finished QR. Binding the
  // pre-mint copy here told the person to "create a magic link" while looking at the one they
  // had just created, and the likely recovery — tap back and mint again — destroys the first on
  // the sibling card's newest-wins path.
  //
  // It also carries the wire-compat warning the rewrite dropped:
  // `inviteService.ts:157-158` still states of `lk=1` that "the mint card's copy says the other
  // device needs 0.14+", and there is no version check anywhere, so a `lk=1` QR shown to a
  // pre-0.14 client falls through to the unclaimed-only claim flow and fails with a message
  // about invites.
  'deviceLink.mintedHint': {
    en: 'Point the other device\u2019s camera at this, then sign in there with your PIN. That device needs beanies 0.14 or later.',
    beanie:
      'point the other device\u2019s camera at this, then sign in there with your pin. that device needs beanies 0.14 or later.',
  },
  'deviceLink.expiryNote': {
    en: 'This magic link works for 15 minutes and can only be used with a family PIN.',
    beanie: 'this magic link works for 15 minutes and can only be used with a family pin.',
  },
  'recovery.podNotOpen': {
    en: 'Your family data must be open to do this.',
    beanie: 'your family data must be open to do this.',
  },
  'recovery.sectionTitle': { en: 'Recovery & Backup', beanie: 'recovery & backup' },
  'recovery.kitTitle': { en: 'Recovery Kit', beanie: 'recovery kit' },
  'recovery.kitDescription': {
    en: "A one-page recovery kit that opens your family data if every PIN is forgotten. Keep it somewhere safe — beanies can't recover your data without it.",
    beanie:
      'a one-page recovery kit that opens your family data if every pin is forgotten. keep it somewhere safe.',
  },
  'recovery.kitGenerate': { en: 'Create Recovery Kit', beanie: 'create recovery kit' },
  'recovery.kitGuardBody': {
    en: "We didn't detect you saving your recovery kit. Please create one before signing out, otherwise you will lose access to your family file forever.",
    beanie:
      "we didn't detect you saving your recovery kit. please create one before signing out, otherwise you will lose access to your family file forever.",
  },
  'recovery.kitSaving': { en: 'Saving your kit...', beanie: 'saving your kit...' },
  'recovery.kitNotSynced': {
    en: "Your new kit hasn't reached your family file yet. Check your connection and try again.",
    beanie:
      "your new kit hasn't reached your family file yet. check your connection and try again.",
  },
  'recovery.kitRegenerate': { en: 'Create a New Kit', beanie: 'create a new kit' },
  // ── Manage Kits (tracker #99). `recovery.` is an important surface: the beanie values
  // keep every real noun (kit, family file, device) and only drop case.
  'recovery.kitSummary': {
    en: '{live} live · {invalidated} invalidated · newest {newest}',
    beanie: '{live} live · {invalidated} invalidated · newest {newest}',
  },
  'recovery.kitsManage': { en: 'Manage Kits', beanie: 'manage kits' },
  'recovery.kitsModalTitle': { en: 'Recovery Kits', beanie: 'recovery kits' },
  'recovery.kitsModalIntro': {
    en: 'Each kit you have ever made still opens your family data until you invalidate it here. The ID matches the one printed on the kit.',
    beanie:
      'each kit you have ever made still opens your family data until you invalidate it here. the id matches the one printed on the kit.',
  },
  'recovery.kitRowLabel': { en: 'Kit {kitId}', beanie: 'kit {kitId}' },
  'recovery.kitCreatedBy': { en: 'Created {date} by {name}', beanie: 'created {date} by {name}' },
  'recovery.kitCreatedOn': { en: 'Created {date}', beanie: 'created {date}' },
  'recovery.kitInvalidatedBy': {
    en: 'Invalidated {date} by {name}',
    beanie: 'invalidated {date} by {name}',
  },
  'recovery.kitInvalidatedOn': { en: 'Invalidated {date}', beanie: 'invalidated {date}' },
  'recovery.kitNewest': { en: 'Newest', beanie: 'newest' },
  'recovery.kitInvalidatedPill': { en: 'Invalidated', beanie: 'invalidated' },
  'recovery.kitInvalidate': { en: 'Invalidate', beanie: 'invalidate' },
  'recovery.kitReplace': { en: 'Replace', beanie: 'replace' },
  'recovery.kitReplaceHint': {
    en: 'Your only kit. Replacing makes a new one first.',
    beanie: 'your only kit. replacing makes a new one first.',
  },
  'recovery.kitInvalidateTitle': { en: 'Invalidate This Kit?', beanie: 'invalidate this kit?' },
  'recovery.kitInvalidateBody': {
    en: 'This kit will stop opening your family data on every device as soon as they sync. This cannot be undone, and no device that missed the change can bring it back.',
    beanie:
      'this kit will stop opening your family data on every device as soon as they sync. this cannot be undone, and no device that missed the change can bring it back.',
  },
  'recovery.kitInvalidateLimit': {
    en: 'Kit {kitId}. One limit: a copy of your family file saved before today can still be opened with this kit. Destroy any printouts you no longer trust.',
    beanie:
      'kit {kitId}. one limit: a copy of your family file saved before today can still be opened with this kit. destroy any printouts you no longer trust.',
  },
  'recovery.kitInvalidateConfirm': { en: 'Invalidate Kit', beanie: 'invalidate kit' },
  'recovery.kitReplaceTitle': { en: 'Replace Your Only Kit', beanie: 'replace your only kit' },
  'recovery.kitReplaceBody': {
    en: 'This kit is the only way back into your family data if every PIN is lost, so it stays valid until a new kit is safely in your hands. First, create the new kit and save or print it. Once you confirm you have it, this kit is invalidated.',
    beanie:
      'this kit is the only way back into your family data if every pin is lost, so it stays valid until a new kit is safely in your hands. first, create the new kit and save or print it. once you confirm you have it, this kit is invalidated.',
  },
  'recovery.kitReplaceConfirm': { en: 'Create the New Kit', beanie: 'create the new kit' },
  'recovery.kitCreateTitle': { en: 'Create a New Kit?', beanie: 'create a new kit?' },
  'recovery.kitCreateBody': {
    en: 'A new kit is another full key to your family data. It does not switch off the kits you already have, so invalidate any you no longer trust from Manage Kits.',
    beanie:
      'a new kit is another full key to your family data. it does not switch off the kits you already have, so invalidate any you no longer trust from manage kits.',
  },
  'recovery.kitCreateHaveNone': {
    en: 'You have no live recovery kit yet.',
    beanie: 'you have no live recovery kit yet.',
  },
  'recovery.kitCreateHaveOne': {
    en: 'You already have 1 live recovery kit.',
    beanie: 'you already have 1 live recovery kit.',
  },
  'recovery.kitCreateHaveMany': {
    en: 'You already have {count} live recovery kits.',
    beanie: 'you already have {count} live recovery kits.',
  },
  'recovery.kitCreateConfirm': { en: 'Create Kit', beanie: 'create kit' },
  'recovery.kitReauthReason': {
    en: 'Invalidating a recovery kit cannot be undone, so please confirm it is you.',
    beanie: 'invalidating a recovery kit cannot be undone, so please confirm it is you.',
  },
  'recovery.kitInvalidated': {
    en: 'Kit invalidated. It no longer opens your family data.',
    beanie: 'kit invalidated. it no longer opens your family data.',
  },
  'recovery.kitInvalidateNotSynced': {
    en: 'Kit invalidated here. The change reaches your family file on the next save.',
    beanie: 'kit invalidated here. the change reaches your family file on the next save.',
  },
  'recovery.kitInvalidateFailed': {
    en: 'The kit could not be invalidated. It is still valid. Try again in a moment.',
    beanie: 'the kit could not be invalidated. it is still valid. try again in a moment.',
  },
  'recovery.kitReplaceNotSynced': {
    en: "Your new kit hasn't reached your family file yet, so your old kit is still valid. Once it has synced, invalidate the old one from Manage Kits.",
    beanie:
      "your new kit hasn't reached your family file yet, so your old kit is still valid. once it has synced, invalidate the old one from manage kits.",
  },
  'recovery.kitLastKit': {
    en: 'This is your only recovery kit, so it cannot be invalidated. Create a new kit first, or use Replace.',
    beanie:
      'this is your only recovery kit, so it cannot be invalidated. create a new kit first, or use replace.',
  },
  'recovery.kitWrongCodeOrInvalidated': {
    en: "That code doesn't match any live recovery kit for this family. A kit that was invalidated from Manage Kits no longer opens your family data.",
    beanie:
      "that code doesn't match any live recovery kit for this family. a kit that was invalidated from manage kits no longer opens your family data.",
  },
  'recovery.kitNone': {
    en: 'No recovery kit yet — we recommend creating one.',
    beanie: 'no recovery kit yet — we recommend creating one.',
  },
  'recovery.kitModalTitle': { en: 'Your Recovery Kit', beanie: 'your recovery kit' },
  'recovery.kitCodeLabel': { en: 'Recovery Code', beanie: 'recovery code' },
  'recovery.kitIdLabel': { en: 'Kit ID', beanie: 'kit id' },
  // Moved to the TOP of the kit modal and rewritten to say what the kit IS before
  // telling anyone what to do with it. It used to sit under the card as a footnote, which
  // put the instruction ahead of the explanation on the one screen where a person has to
  // decide how carefully to treat something they have never seen before.
  'recovery.kitStoreWarning': {
    en: 'This is your recovery code and QR link. Copy the code or store this kit somewhere safe. This is the only way back into your family pod if you forget your PIN or passphrase.',
    beanie:
      'this is your recovery code and qr link. copy the code or store this kit somewhere safe. this is the only way back into your family pod if you forget your pin or passphrase.',
  },
  'recovery.kitDownloadPdf': { en: 'Save as PDF', beanie: 'save as pdf' },
  'recovery.kitShare': { en: 'Share', beanie: 'share' },
  'recovery.kitScanPhoto': {
    en: 'Load your kit PDF or a photo of it',
    beanie: 'load your kit pdf or a photo of it',
  },
  'recovery.kitScanReading': { en: 'reading your kit...', beanie: 'reading your kit...' },
  'recovery.kitScanFailed': {
    en: "Couldn't read a QR code in that file — try the saved PDF or a clearer picture, or type the code.",
    beanie:
      "couldn't read a qr code in that file — try the saved pdf or a clearer picture, or type the code.",
  },
  'recovery.kitCopyCode': { en: 'Copy Code', beanie: 'copy code' },
  'recovery.kitCopied': { en: 'Copied!', beanie: 'copied!' },
  'recovery.kitConfirmStored': {
    en: "I've stored my kit somewhere safe",
    beanie: "i've stored my kit somewhere safe",
  },
  'recovery.kitPdfFailed': {
    en: "Couldn't create the PDF — copy the code above instead, or try again.",
    beanie: "couldn't make the pdf — copy the code above instead, or try again.",
  },
  'recovery.passphraseTitle': { en: 'Family Passphrase', beanie: 'family passphrase' },
  'recovery.passphraseDescription': {
    en: 'An optional memorable phrase that decrypts your beanpod on any device — sign in to Google, type the phrase, done. Anyone who knows it can open your family data, so make it strong and keep it private.',
    beanie:
      'an optional memorable phrase that decrypts your beanpod on any device. anyone who knows it can open your family data, so keep it private.',
  },
  'recovery.passphraseSet': { en: 'Set Family Passphrase', beanie: 'set family passphrase' },
  // The LOGIN-gate link. Deliberately NOT `recovery.passphraseSet` ('Set Passphrase'),
  // which is the Settings action button: on the sign-in screen that told a locked-out
  // person to create a passphrase rather than enter the one they have.
  'recovery.usePassphraseLink': {
    en: 'Use my family passphrase',
    beanie: 'use my family passphrase',
  },
  'recovery.passphraseChange': {
    en: 'Change Family Passphrase',
    beanie: 'change family passphrase',
  },
  'recovery.passphraseIsSet': {
    en: 'A family passphrase is set.',
    beanie: 'a family passphrase is set.',
  },
  'recovery.passphraseNotSet': {
    en: 'No family passphrase set.',
    beanie: 'no family passphrase set.',
  },
  'recovery.passphraseSuggestion': {
    en: 'Suggested Family Passphrase',
    beanie: 'suggested family passphrase',
  },
  'recovery.passphraseRegenerate': { en: 'Suggest Another', beanie: 'suggest another' },
  'recovery.passphraseUseOwn': { en: 'Use my own phrase', beanie: 'use my own phrase' },
  'recovery.passphraseRules': {
    en: "At least 14 characters and hard to guess. We'll check it as you type. Spaces or dashes between words are fine, and any characters are allowed. Your family or member names are too easy to guess and won't be accepted.",
    beanie:
      "at least 14 characters and hard to guess. we'll check it as you type. spaces or dashes are fine, any characters allowed. family or member names are too easy to guess.",
  },
  'recovery.passphraseTooWeak': {
    en: 'That phrase is too short. Use at least 14 characters.',
    beanie: 'that phrase is too short. use at least 14 characters.',
  },
  'recovery.passphraseTooGuessable': {
    en: 'That phrase is too easy to guess. Try more words, or use a suggested one.',
    beanie: 'that phrase is too easy to guess. try more words, or use a suggested one.',
  },
  'recovery.passphraseCheckUnavailable': {
    en: "We couldn't check that phrase right now. Use a suggested one or try again.",
    beanie: "we couldn't check that phrase right now. use a suggested one or try again.",
  },
  'recovery.strengthLabel': { en: 'Passphrase strength', beanie: 'passphrase strength' },
  'recovery.strengthWeak': { en: 'Weak', beanie: 'weak' },
  'recovery.strengthFair': { en: 'Fair', beanie: 'fair' },
  'recovery.strengthGood': { en: 'Good', beanie: 'good' },
  'recovery.strengthStrong': { en: 'Strong', beanie: 'strong' },
  'recovery.strengthHint.commonWord': {
    en: 'Common words and phrases are the first things guessed.',
    beanie: 'common words and phrases are the first things guessed.',
  },
  'recovery.strengthHint.repeats': {
    en: 'Repeated letters or words add very little strength.',
    beanie: 'repeated letters or words add very little strength.',
  },
  'recovery.strengthHint.sequences': {
    en: 'Sequences and keyboard patterns are easy to guess.',
    beanie: 'sequences and keyboard patterns are easy to guess.',
  },
  'recovery.strengthHint.dates': {
    en: 'Dates and years are easy to guess.',
    beanie: 'dates and years are easy to guess.',
  },
  'recovery.passphraseLegacyNudge': {
    en: 'Your family passphrase came from an older, shorter list. Choose a new one when you have a minute.',
    beanie:
      'your family passphrase came from an older, shorter list. choose a new one when you have a minute.',
  },
  'recovery.passphraseLegacyNudgeAction': {
    en: 'Change in Settings',
    beanie: 'change in settings',
  },
  'recovery.passphraseMatchesName': {
    en: "Your family or a member's name is too easy to guess — pick something else.",
    beanie: "your family or a member's name is too easy to guess — pick something else.",
  },
  'recovery.passphraseSaved': {
    en: 'Family passphrase saved. It decrypts your beanpod on any device from the next sync.',
    beanie: 'family passphrase saved. it decrypts your beanpod on any device from the next sync.',
  },
  // The line ABOVE the recovery-kit pill, naming the credential the person is currently
  // being asked for. The kit is an emergency exit, and a bare "Use a recovery kit" sitting
  // under a PIN box does not say WHEN to reach for it — so it read as an alternative
  // sign-in rather than the break-glass it is.
  'recovery.forgotPin': { en: 'Forgot your PIN?', beanie: 'forgot your pin?' },
  'recovery.forgotPassword': { en: 'Forgot your password?', beanie: 'forgot your password?' },
  'recovery.forgotPassphrase': {
    en: 'Forgot your family passphrase?',
    beanie: 'forgot your family passphrase?',
  },
  'recovery.forgotSecret': {
    en: 'Forgot your password or family passphrase?',
    beanie: 'forgot your password or family passphrase?',
  },
  'recovery.useKitLink': { en: 'Use a recovery kit', beanie: 'use a recovery kit' },
  'recovery.kitEnterBody': {
    en: 'Type the code from your recovery kit (the dashes are optional).',
    beanie: 'type the code from your recovery kit (dashes optional).',
  },
  'recovery.kitWrongCode': {
    en: "That code doesn't match this family's recovery kit.",
    beanie: "that code doesn't match this family's recovery kit.",
  },
  // C10: a kit entry in the family file could not be tried at all (damaged, unreadable),
  // which is NOT the person typing the code wrong.
  'recovery.kitUnusable': {
    en: "We couldn't check that code against this family's recovery kits. Try again, or use another way to sign in.",
    beanie:
      "we couldn't check that code against this family's recovery kits. try again, or use another way to sign in.",
  },
  'recovery.kitNoKits': {
    en: "This family doesn't have a recovery kit on file.",
    beanie: "this family doesn't have a recovery kit on file.",
  },
  'recovery.unlock': { en: 'Unlock My Beanpod', beanie: 'unlock my beanpod' },
  'recovery.resetPinTitle': { en: 'Set a New PIN', beanie: 'set a new pin' },
  'recovery.resetPinBody': {
    en: "You're in with your recovery kit — set a fresh 6-digit PIN to use from now on.",
    beanie: "you're in with your recovery kit — set a fresh 6-digit pin to use from now on.",
  },
  'recovery.resetPinAction': { en: 'Set PIN & Sign In', beanie: 'set pin & sign in' },
  // ⚠️ `recovery.passphraseHint` was deleted here. It read "Your password — or your
  // family recovery passphrase, if one was set." and sat under a SINGLE input, so one
  // field named two different credentials. The passphrase now has its own labelled form,
  // offered only when the envelope proves a passphrase exists.
  'recovery.passphraseLabel': {
    en: 'Family Passphrase',
    beanie: 'family passphrase',
  },
  // The one secret field accepts a member password OR the family recovery passphrase
  // (`tryUnwrapFamilyKey` tries the wraps, then the passphrase). When the envelope
  // carries both, it has to say so, or the passphrase silently works while the label
  // denies it.
  'recovery.secretEitherLabel': {
    en: 'Password or Family Passphrase',
    beanie: 'password or family passphrase',
  },
  'recovery.secretEitherPlaceholder': {
    en: 'Enter either one',
    beanie: 'enter either one',
  },
  'recovery.useSecretEitherLink': {
    en: 'Use my password or family passphrase',
    beanie: 'use my password or family passphrase',
  },
  'recovery.passphrasePlaceholder': {
    en: 'Enter your family passphrase',
    beanie: 'enter your family passphrase',
  },
  // The both-credentials partner. The "either one" field reported "Please enter your family
  // passphrase.", which is the same label/copy drift `secretField` exists to remove.
  'recovery.secretEitherRequired': {
    en: 'Please enter your password or family passphrase.',
    beanie: 'please enter your password or family passphrase.',
  },
  'recovery.passphraseRequired': {
    en: 'Please enter your family passphrase.',
    beanie: 'please enter your family passphrase.',
  },
  'recovery.passphraseAcceptedProve': {
    en: 'Family passphrase accepted. Your beanpod is open — now confirm who you are to sign in.',
    beanie:
      'family passphrase accepted. your beanpod is open — now confirm who you are to sign in.',
  },
  // ── Member PIN (login rethink Phase 2) ──
  'pin.invalidFormat': {
    en: 'Your PIN must be exactly 6 digits.',
    beanie: 'your pin must be exactly 6 digits.',
  },
  'pin.noSignedInMember': {
    en: 'beanies does not know who you are on this device yet, so it cannot set your PIN. Sign in as yourself from the welcome screen first, then set a PIN here.',
    beanie:
      'beanies does not know who you are on this device yet, so it cannot set your pin. sign in as yourself from the welcome screen first, then set a pin here.',
  },
  'pin.currentRequired': {
    en: 'Enter your current PIN to change it.',
    beanie: 'enter your current pin to change it.',
  },
  'pin.notSet': {
    en: "This member hasn't set a PIN yet.",
    beanie: "this member hasn't set a pin yet.",
  },
  'pin.incorrect': { en: "That PIN isn't right.", beanie: "that pin isn't right." },
  'pin.tooManyAttempts': {
    en: 'Too many tries. Wait {seconds}s and have another go.',
    beanie: 'too many tries. wait {seconds}s and have another go.',
  },
  'pin.attemptsLeft': {
    en: "That PIN isn't right — {count} attempts left before PIN unlock is turned off on this device.",
    beanie: "that pin isn't right — {count} tries left before pin unlock turns off on this device.",
  },
  'pin.lockedOut': {
    en: 'PIN unlock is turned off on this device after too many attempts. Sign in another way, then set it up again.',
    beanie:
      'pin unlock turned off on this device after too many tries. sign in another way, then set it up again.',
  },
  'pin.changedElsewhere': {
    en: 'Your PIN was changed on another device — enter your current PIN.',
    beanie: 'your pin changed on another device — enter your current pin.',
  },
  'pin.enterPin': { en: 'Enter Your PIN', beanie: 'enter your pin' },
  'pin.backspace': { en: 'Delete last digit', beanie: 'delete last digit' },
  'pin.signInWithPin': { en: 'Sign In with PIN', beanie: 'sign in with pin' },
  'pin.setTitle': { en: 'Set a PIN', beanie: 'set a pin' },
  'pin.changeTitle': { en: 'Change Your PIN', beanie: 'change your pin' },
  'pin.newPin': { en: 'New PIN', beanie: 'new pin' },
  'pin.confirmPin': { en: 'Confirm PIN', beanie: 'confirm pin' },
  'pin.currentPin': { en: 'Current PIN', beanie: 'current pin' },
  'pin.mismatch': { en: "Those PINs don't match.", beanie: "those pins don't match." },
  'pin.setSuccess': {
    en: 'PIN set! You can now sign in with it on any of your devices.',
    beanie: 'pin set! you can now sign in with it on any of your devices.',
  },
  'pin.settingsDescription': {
    en: 'A 6-digit PIN signs you in on any device where your family is set up — quicker than a password, and it never leaves your family data file.',
    beanie:
      'a 6-digit pin signs you in on any device where your family is set up — quicker than a password.',
  },
  'setup.choosePinLabel': { en: 'Choose Your PIN', beanie: 'choose your pin' },
  'setup.choosePinHint': {
    en: 'A 6-digit PIN signs you in on devices where your family is already set up. Your recovery kit (next step) is what gets you in on a brand-new one.',
    beanie:
      'a 6-digit pin signs you in on devices where your family is already set up. your recovery kit (next step) is what gets you in on a brand-new one.',
  },
  'recovery.kitPromptTitle': { en: 'Save Your Recovery Kit', beanie: 'save your recovery kit' },
  'recovery.kitPromptBody': {
    en: "Your recovery kit is what gets you back into your family's data — if every device and PIN is lost, it's the only way back in. Create it now and keep it somewhere safe.",
    beanie:
      "your recovery kit is what gets you back into your family's data — if every device and pin is lost, it's the only way back in. create it now and keep it somewhere safe.",
  },
  'pin.promptTitle': { en: 'Set Up a PIN?', beanie: 'set up a pin?' },
  'pin.promptBody': {
    en: 'Sign in with a quick 6-digit PIN instead of your password. You can set one up now or later in Settings.',
    beanie:
      'sign in with a quick 6-digit pin instead of your password. set one up now or later in settings.',
  },
  'loginFlow.recoveryOnlyBody': {
    en: 'Nothing on this device can open this beanpod yet. Use your recovery kit, your family passphrase, or a magic link from another family device.',
    beanie:
      'nothing on this device can open this beanpod yet. use your recovery kit, your family passphrase, or a magic link from another family device.',
  },
  'loginFlow.inviteNeededBody': {
    en: "This grown-up bean needs its own invite before it can be opened. Ask someone in your family to invite you from The Pod, and they'll send you a link that lets you set your own PIN.",
    beanie:
      "this grown-up bean needs its own invite first. ask someone in your family to invite you from the pod, and they'll send you a link so you can set your own pin.",
  },
  'loginFlow.recoveryTitleUnproven': { en: "Let's Reconnect", beanie: "let's reconnect" },
  'loginFlow.recoveryAuthBodyUnproven': {
    en: 'We need to reconnect to Google before you can sign in — one tap, then pick up right where you were.',
    beanie:
      'we need to reconnect to google before you can sign in — one tap, then right back to where you were.',
  },
  'loginFlow.recoveryCorruptBody': {
    en: "Your family data file couldn't be read — the file may be damaged. Try again, or load a different copy of your family file.",
    beanie:
      "your family file couldn't be read — it may be damaged. try again, or load a different copy.",
  },
  'auth.memberNotFound': { en: 'Member not found.', beanie: 'member not found.' },
  'auth.memberHasPassword': {
    en: 'This member already has a PIN or password set. Please sign in with it.',
    beanie: 'this member already has a pin or password set. please sign in with it.',
  },
  'auth.memberNeedsInvite': {
    en: 'This grown-up bean needs an invite before it can be opened. Ask someone in your family to invite you from The Pod.',
    beanie:
      'this grown-up bean needs an invite first. ask someone in your family to invite you from the pod.',
  },
  'loginFlow.recoveryReconnect': { en: 'Reconnect Google', beanie: 'reconnect google' },
  'loginFlow.recoveryGrant': { en: 'Grant Access', beanie: 'grant access' },
  'loginFlow.recoveryUseBootstrap': {
    en: 'Load a family file instead',
    beanie: 'load a family file instead',
  },
  'loginV6.googleDriveCardDesc': {
    en: 'Load from your cloud storage',
    beanie: 'load from your cloud storage',
  },
  'loginV6.securityYourDataDesc': {
    en: 'Your pod file lives in your cloud storage. We never see it.',
    beanie: 'your pod file lives in your cloud storage. we never see it.',
  },
  'loginV6.securityEncryptedDesc': {
    en: 'Military-grade AES-256 encryption protects your data.',
    beanie: 'military-grade aes-256 encryption protects your data.',
  },
  'loginV6.securityZeroServersDesc': {
    en: 'No servers, no tracking, no data collection.',
    beanie: 'no servers, no tracking, no data collection.',
  },
  'loginV6.pickBeanInfoText': {
    en: 'Members who have joined can sign in with their PIN. New members need a joining link first.',
    beanie:
      'members who have joined can sign in with their pin. new members need a joining link first.',
  },
  'loginV6.growPodTitle': {
    en: 'Start your pod \ud83c\udf31',
    beanie: 'start your pod \ud83c\udf31',
  },
  'loginV6.signInPasswordLabel': { en: 'Your sign-in password', beanie: 'your sign-in password' },
  'loginV6.signInPasswordHint': {
    en: '8+ characters. Used to sign into your profile.',
    beanie: '8+ characters. used to sign into your profile.',
  },
  'loginV6.storageSectionLabel': {
    en: 'Where should we save it?',
    beanie: 'where should we save it?',
  },
  'loginV6.howThisWorks.toggle': { en: 'How this works', beanie: 'how this works' },
  'loginV6.howThisWorks.lead': {
    en: "beanies.family doesn't run any server or database \u2014 your encrypted .beanpod file lives in your own storage.",
    beanie:
      "beanies.family doesn't run any server or database \u2014 your encrypted .beanpod file lives in your own storage.",
  },
  'loginV6.howThisWorks.bullet1': {
    en: 'AES-256 encryption. Only your family can open it.',
    beanie: 'aes-256 encryption. only your family can open it.',
  },
  'loginV6.howThisWorks.bullet2': {
    en: 'No tracking. No analytics on your finances.',
    beanie: 'no tracking. no analytics on your finances.',
  },
  'loginV6.howThisWorks.bullet3': {
    en: 'Open source. Audit the code on GitHub anytime.',
    beanie: 'open source. audit the code on github anytime.',
  },
  'loginV6.howThisWorks.leadStrong': {
    en: 'Your data stays yours.',
    beanie: 'your data stays yours.',
  },
  'loginV6.moreProvidersComingSoon': {
    en: 'More providers coming soon',
    beanie: 'more providers coming soon',
  },
  'loginV6.pickStorageToContinue': {
    en: 'Pick a storage to continue',
    beanie: 'pick a storage to continue',
  },
  'loginV6.addMemberFailed': {
    en: 'Failed to add member. Please try again.',
    beanie: 'failed to add member. please try again.',
  },
  'loginV6.removeMemberFailed': {
    en: 'Failed to remove member. Please try again.',
    beanie: 'failed to remove member. please try again.',
  },
  'loginV6.removeMember': { en: 'Remove', beanie: 'remove' },
  'loginV6.you': { en: 'You', beanie: 'you' },

  // "No pod yet on this account" empty-state panel — replaces the storage cards
  // when a Google Drive lookup confirms zero .beanpod files. Redirect framing,
  // not error: the most likely correct path is Create.
  'loginV6.noPodOnAccount.title': {
    en: 'No pod yet on this Google account',
    beanie: 'no pod yet on this google account',
  },
  'loginV6.noPodOnAccount.body': {
    en: "Pods are created once, then everyone in your family signs in to the same one. If this is your first time here, you'll want to create one.",
    beanie:
      "pods are created once, then everyone in your family signs in to the same one. if this is your first time here, you'll want to create one.",
  },
  'loginV6.noPodOnAccount.createCta': {
    en: 'Create a new pod',
    beanie: 'create a new pod',
  },
  'loginV6.noPodOnAccount.createDesc': {
    en: "Set up your family's encrypted file",
    beanie: "set up your family's encrypted file",
  },
  'loginV6.noPodOnAccount.switchCta': {
    en: 'Try a different Google account',
    beanie: 'try a different google account',
  },
  'loginV6.noPodOnAccount.loadLocalCta': {
    en: 'I have a .beanpod file to load',
    beanie: 'i have a .beanpod file to load',
  },
  'loginV6.noPodOnAccount.joinHint': {
    en: 'Already a family member? Ask for a join link →',
    beanie: 'already a family member? ask for a join link →',
  },
  'loginV6.noPodOnAccount.retryHint': {
    en: 'Just added a pod to this account? Check again →',
    beanie: 'just added a pod to this account? check again →',
  },
  'loginV6.checkedNothingFound': {
    en: 'Checked — nothing found',
    beanie: 'checked — nothing found',
  },

  // Join flow (magic link invites)
  'join.verifyTitle': { en: 'Join your family', beanie: 'join your family pod!' },
  'join.verifySubtitle': {
    en: 'You need a magic joining link from a family member',
    beanie: 'you need a magic joining link from a family member',
  },
  'join.verifyInvited': {
    en: "You've been invited to join {family}!",
    beanie: "you've been invited to join {family}!",
  },
  'join.verifyInvitedGeneric': {
    en: "You've been invited to join your family!",
    beanie: "you've been invited to join your family!",
  },
  'join.lookingUp': { en: 'Looking up your family...', beanie: 'finding your pod...' },
  'join.familyFound': { en: 'Family found!', beanie: 'found your pod!' },
  'join.familyNotFound': {
    en: 'Family not found. Check the code and try again.',
    beanie: 'your family could not be found. check the code and try again.',
  },
  'join.registryOffline': {
    en: "We couldn't reach the registry. You can still join by loading the shared file directly.",
    beanie:
      "we couldn't reach the registry. you can still join by loading the shared file directly.",
  },
  'join.needsFile': {
    en: 'You need the family data file',
    beanie: 'you need the family data file',
  },
  'join.needsFileDesc': {
    en: 'Ask the owner to share the .beanpod file with you via email, a shared cloud folder, or USB.',
    beanie:
      'ask the owner to share the .beanpod file with you via email, a shared cloud folder, or usb.',
  },
  'join.expectedFile': { en: 'Look for a file named:', beanie: 'look for a file named:' },
  'join.fileMismatch': {
    en: 'This file belongs to a different family. Please load the correct file.',
    beanie: 'this file belongs to a different family. please load the correct file.',
  },
  'join.loadFileButton': { en: 'Load .beanpod file', beanie: 'load .beanpod file' },
  'join.dropZoneText': {
    en: 'Drop the shared .beanpod file here',
    beanie: 'drop the shared .beanpod file here',
  },
  'join.pickMemberTitle': { en: 'Which one is you?', beanie: 'pick your bean!' },
  'join.pickMemberSubtitle': {
    en: 'Select the profile created for you',
    beanie: 'select the profile created for you',
  },
  'join.noUnclaimedMembers': {
    en: 'No unclaimed profiles found. Ask the family owner to create your profile first.',
    beanie: 'no unclaimed profiles found. ask the family owner to create your profile first.',
  },
  'join.inviteTokenInvalid': {
    en: 'This invite link is invalid. Ask the family owner for a new one.',
    beanie: 'this invite link is no good. ask the family owner for a new one.',
  },
  'join.inviteTokenExpired': {
    en: 'This invite link has expired. Ask the family owner for a new one.',
    beanie: 'this invite link has expired. ask the family owner for a new one.',
  },
  'join.generatingLink': {
    en: 'Generating secure invite link...',
    beanie: 'generating secure invite link...',
  },
  'join.setPinTitle': { en: 'Choose Your PIN', beanie: 'choose your pin' },
  'join.setPinSubtitle': {
    en: 'This 6-digit PIN is just for you — it signs you in on any of your family devices.',
    beanie: 'this 6-digit pin is just for you — it signs you in on any of your family devices.',
  },
  // ⚠️ Was `auth.createAndSignIn`, "Create Password & Sign In" — on the step where a joiner
  // sets a PIN. Password creation has not been part of joining since PINs replaced
  // passwords; that string was the last one on this surface still naming the old credential.
  'join.createPinAndSignIn': { en: 'Create PIN & Sign In', beanie: 'create pin & sign in' },
  'join.choosePinLabel': { en: 'Your PIN', beanie: 'your pin' },
  'join.pinHint': {
    en: 'To sign in on a brand-new device later, use a magic link or your recovery kit.',
    beanie: 'to sign in on a brand-new device later, use a magic link or your recovery kit.',
  },
  'join.completing': { en: 'Joining your family...', beanie: 'joining your family...' },
  'join.success': { en: 'Welcome to the family!', beanie: 'welcome to your pod!' },
  'join.shareFileNote': {
    en: 'Important: also share the .beanpod file with them (email, cloud folder, or USB)',
    beanie: 'important: also share the .beanpod file with them (email, cloud folder, or usb)',
  },
  'join.shareFileNoteCloud': {
    en: 'Your family member will be prompted to sign in with Google to access the shared file automatically.',
    beanie:
      'Your family member will be prompted to sign in with your cloud provider to access the shared file. Please ensure they have access to the file with their account',
  },
  'join.cloudLoadFailed': {
    en: "Couldn't load the file from cloud storage. You can load it manually below.",
    beanie: "couldn't load the file from cloud storage. you can load it manually below.",
  },
  'join.loadingFromCloud': {
    en: 'Loading family data from Google Drive...',
    beanie: 'fetching your family data from the cloud...',
  },
  'join.howToJoinTitle': { en: 'How to join', beanie: 'how to join' },
  'join.howToJoinStep1': {
    en: 'Ask a parent or family admin to open the Family page',
    beanie: 'ask a big bean to open the family page',
  },
  'join.howToJoinStep2': {
    en: "They'll tap Invite to generate a magic link",
    beanie: "they'll tap invite to make a magic link",
  },
  'join.howToJoinStep3': {
    en: "Open the link on your device — that's it!",
    beanie: "open the link on your device — that's it!",
  },
  'join.linkExpiryNote': {
    en: 'Invite links expire after 24 hours for security',
    beanie: 'invite links expire after 24 hours for security',
  },

  // Join flow — error registry. One entry per JoinErrorCode in
  // src/composables/useJoinFlow.ts. Adding a new code without a matching
  // i18n key fails the build via `t(messageKey)` strict typing.
  // FILE_READ_FAILED interpolates {hintEmail} and {actualEmail} at render
  // time when both are present in the error context; FILE_FAMILY_MISMATCH
  // interpolates {expected} and {actual}.
  'join.error.oauthRedirect': {
    en: "Couldn't finish signing in to Google. Please try again.",
    beanie: "couldn't finish signing in to google. please try again.",
  },
  'join.error.scopeDenied': {
    en: 'beanies.family needs permission to access the shared file. Please try again and allow Drive access.',
    beanie:
      'beanies needs permission to access the shared file. please try again and allow drive access.',
  },
  'join.error.popupBlocked': {
    en: 'Your browser blocked the sign-in popup. Allow popups for app.beanies.family or try again on a different device.',
    beanie:
      'your browser blocked the sign-in popup. allow popups for app.beanies.family or try again on a different device.',
  },
  'join.error.pickerScript': {
    en: "Couldn't load the Google file picker. Check your internet connection and try again.",
    beanie: "couldn't load the google file picker. check your internet and try again.",
  },
  'join.error.pickerFailed': {
    en: "The Google file picker couldn't open. This is a known iPhone limitation — try again, sign in with a different Google account, or continue on another device (computer or Android).",
    beanie:
      "the google file picker couldn't open. this is a known iphone hiccup — try again, sign in with a different google account, or continue on another device.",
  },
  'join.error.pickerTimeout': {
    en: "The Google file picker isn't responding. Please try again.",
    beanie: "the google file picker isn't responding. please try again.",
  },
  'join.error.fileRead': {
    en: "Couldn't read the data file with {actualEmail}. The invite was sent to {hintEmail} — try signing in with that account.",
    beanie:
      "couldn't read the data file with {actualEmail}. the invite was sent to {hintEmail} — try signing in with that account.",
  },
  'join.error.fileDecrypt': {
    en: "Couldn't unlock your family's data. Ask the inviter for a new invite link.",
    beanie: "couldn't unlock your family's data. ask the inviter for a new invite link.",
  },
  'join.error.familyMismatch': {
    en: 'This file belongs to a different family. Sign in with a different account or ask for a new invite.',
    beanie:
      'this file belongs to a different family. sign in with a different account or ask for a new invite.',
  },
  // ── Magic link ("your beanies magic link") ─────────────────────────────────
  // IMPORTANT SURFACE. This is auth + potential data loss, so per CLAUDE.md's beanie-mode
  // floor the `beanie` values keep the real nouns (device, family file, PIN, link) and
  // only drop case. No bean euphemisms, no playfulness — a reader who misunderstands any
  // of these can lock themselves out or leave a live credential somewhere careless.
  //
  // Every failure names the way OUT, and none of them says only "create a new one in
  // Settings": a person holding a dead link is on a device that CANNOT self-serve, so the
  // route is always "a device where you're already signed in" or "ask someone in your
  // family".
  'join.error.magicLinkNotFound': {
    en: "We couldn't find this link. Ask a signed-in device in your family to create a new one.",
    beanie:
      "we couldn't find this link. ask a signed-in device in your family to create a new one.",
  },
  'join.error.magicLinkExpired': {
    en: 'This link has expired. Create a new one in Settings on a device where you are already signed in.',
    beanie:
      'this link has expired. create a new one in settings on a device where you are already signed in.',
  },
  'join.error.magicLinkRevoked': {
    en: 'This link has been cancelled. A newer one was created. Ask a signed-in device in your family for a new one.',
    beanie:
      'this link has been cancelled. a newer one was created. ask a signed-in device in your family for a new one.',
  },
  'join.error.magicLinkKeyRotated': {
    en: 'This link is out of date. Ask a signed-in device in your family to create a new one.',
    beanie: 'this link is out of date. ask a signed-in device in your family to create a new one.',
  },
  'join.error.linkUnparseable': {
    en: 'This link could not be read — it may have been cut short when it was sent. Ask for a new one, or paste the whole link again.',
    beanie:
      'this link could not be read — it may have been cut short when it was sent. ask for a new one, or paste the whole link again.',
  },
  'join.error.magicLinkIncomplete': {
    en: 'This link is incomplete — it may have been cut short when it was sent. Ask for a new one.',
    beanie:
      'this link is incomplete — it may have been cut short when it was sent. ask for a new one.',
  },
  // ── "Sign in another device": the promoted, PIN-gated device-link mint. ──────────
  // Important surface (a family-wide credential + auth), so the `beanie` values keep the
  // real nouns — device, family, sign in — and only drop case. A reader who does not know
  // the joke must not be able to act wrongly here.
  // ── Device approval (W4): the cold device asks, a signed-in device answers. ──────
  // Important surface — a sign-in and a family-wide key. `beanie` keeps the real nouns
  // (device, family, beanpod, sign in) and only drops case.
  'deviceApproval.title': { en: 'Approve Login', beanie: 'approve login' },
  'deviceApproval.prompt': {
    en: 'A device is asking to open {family}.',
    beanie: 'a device is asking to open {family}.',
  },
  // Substituted whole, so it must read correctly on its own — the previous pairing put a
  // possessive after a definite article ("open the your family's beanpod") on the one
  // sentence stating what is being consented to.
  'deviceApproval.yourFamily': {
    en: 'your family\u2019s beanpod',
    beanie: 'your family\u2019s beanpod',
  },
  'deviceApproval.pinReason': {
    en: 'This lets another device open your family’s beanpod.',
    beanie: 'this lets another device open your family’s beanpod.',
  },
  'deviceApproval.compareHint': {
    en: 'Check this matches the code on the other device.',
    beanie: 'check this matches the code on the other device.',
  },
  'deviceApproval.approve': { en: 'Yes, Let It In', beanie: 'yes, let it in' },
  'deviceApproval.reject': {
    en: 'Sorry, I Don\u2019t Know This Beanie',
    beanie: 'sorry, i don\u2019t know this beanie',
  },
  'deviceApproval.waiting': {
    en: 'Waiting for approval (this may take up to 30 seconds)',
    beanie: 'waiting for approval (this may take up to 30 seconds)',
  },
  'deviceApproval.passkeyWaiting': {
    en: 'Approving with your passkey.',
    beanie: 'approving with your passkey.',
  },
  'deviceApproval.qrAlt': {
    en: 'Code for a signed-in device to scan',
    beanie: 'code for a signed-in device to scan',
  },
  'deviceApproval.qrUnavailable': {
    en: 'The code couldn\u2019t be drawn here. You can still use one of the other ways in below.',
    beanie:
      'the code couldn\u2019t be drawn here. you can still use one of the other ways in below.',
  },
  'deviceApproval.expired': {
    en: 'This code has expired.',
    beanie: 'this code has expired.',
  },
  'deviceApproval.tryAgain': { en: 'Show a new one', beanie: 'show a new one' },
  'coldEntry.pushTitle': {
    en: 'Scan a Magic Link',
    beanie: 'scan a magic link',
  },
  // ⚠️ THREE STEPS, AND THE THIRD IS THE ONE ABOUT *THIS* DEVICE. greg asked for the camera
  // instruction as a separate line; it became step 3 instead, because steps 1 and 2 are about
  // the OTHER device and a loose line after them reads like a caption belonging to nothing.
  'coldEntry.pushStep1': {
    en: 'On a signed-in device, open the app and tap your profile.',
    beanie: 'on a signed-in device, open the app and tap your profile.',
  },
  'coldEntry.pushStep2': {
    en: 'Choose Sign In Another Device and create a magic link.',
    beanie: 'choose sign in another device and create a magic link.',
  },
  'coldEntry.pushStep3': {
    en: 'Open your camera and scan the magic link.',
    beanie: 'open your camera and scan the magic link.',
  },
  'coldEntry.showMyCode': {
    en: 'Show my approval code instead',
    beanie: 'show my approval code instead',
  },
  'coldEntry.scanInstead': {
    en: 'Scan a magic link with this device instead',
    beanie: 'scan a magic link with this device instead',
  },
  'deviceApproval.expiredToast': {
    en: 'That approval code expired. Show a new one and scan it again.',
    beanie: 'that approval code expired. show a new one and scan it again.',
  },
  'qrScan.stillReading': {
    en: 'Still reading the last photo, one moment.',
    beanie: 'still reading the last photo, one moment.',
  },
  'qrScan.noCode': {
    en: 'We Couldn\u2019t Find a Code in That Photo',
    beanie: 'we couldn\u2019t find a code in that photo',
  },
  'qrScan.unsupportedDevice': {
    en: 'This Device Can\u2019t Read Photos Right Now',
    beanie: 'this device can\u2019t read photos right now',
  },
  'qrScan.decoderUnavailable': {
    en: 'We couldn\u2019t load the scanner. Check your connection and try again.',
    beanie: 'we couldn\u2019t load the scanner. check your connection and try again.',
  },
  'qrScan.unreadableImage': {
    en: 'We Couldn\u2019t Read That Image',
    beanie: 'we couldn\u2019t read that image',
  },
  'qrScan.pickerUnavailable': {
    en: 'The camera wouldn\u2019t open. You can paste the link instead.',
    beanie: 'the camera wouldn\u2019t open. you can paste the link instead.',
  },
  'qrScan.wrongCodeApproval': {
    en: 'That\u2019s the code a signed-out device shows. You need the code from a device that\u2019s already signed in.',
    beanie:
      'that\u2019s the code a signed-out device shows. you need the code from a device that\u2019s already signed in.',
  },
  'qrScan.wrongCodeInvite': {
    en: 'That\u2019s a joining link, not a magic link.',
    beanie: 'that\u2019s a joining link, not a magic link.',
  },
  'qrScan.wrongCodeKit': {
    en: 'That\u2019s your recovery kit code. You can use it, but on the \u201cuse my recovery kit\u201d screen.',
    beanie:
      'that\u2019s your recovery kit code. you can use it, but on the \u201cuse my recovery kit\u201d screen.',
  },
  'qrScan.wrongCodeUnknown': {
    en: 'That\u2019s a beanies code, but not one this screen can use.',
    beanie: 'that\u2019s a beanies code, but not one this screen can use.',
  },
  'qrScan.notBeanies': {
    en: 'That Doesn\u2019t Look Like a beanies Code',
    beanie: 'that doesn\u2019t look like a beanies code',
  },
  // ⚠️ NO BUTTON NAME, AND NO PLACEHOLDER. Earlier versions named a control ("close this",
  // then "reject it", then the Reject label through `fillTemplate`) and each was either wrong
  // or a translation hazard. greg's wording asks the person to make a judgement instead of
  // pointing at a button, which is both shorter and always accurate.
  'deviceApproval.provenanceBody': {
    en: 'Confirm that you know the person asking to access your family pod.',
    beanie: 'confirm that you know the person asking to access your family pod.',
  },
  'deviceApproval.failed': {
    en: 'That didn\u2019t work. You can try again, or use one of the other ways in below.',
    beanie: 'that didn\u2019t work. you can try again, or use one of the other ways in below.',
  },
  'deviceApproval.badCode': {
    en: 'That wasn\u2019t a beanies approval code.',
    beanie: 'that wasn\u2019t a beanies approval code.',
  },
  'deviceApproval.publishFailed': {
    en: 'We couldn\u2019t save the approval to your family file, so the other device won\u2019t see it. Check your connection and try again.',
    beanie:
      'we couldn\u2019t save the approval to your family file, so the other device won\u2019t see it. check your connection and try again.',
  },
  'deviceApproval.signedOutTitle': {
    en: 'Open beanies to Approve',
    beanie: 'open beanies to approve',
  },
  'deviceApproval.signedOutBody': {
    en: 'This code has to be approved from a device that’s signed in. Open the beanies app and try scanning again from there.',
    beanie:
      'this code has to be approved from a device that’s signed in. open the beanies app and try scanning again from there.',
  },
  'deviceApproval.doneTitle': { en: 'Login Approved!', beanie: 'login approved!' },
  // ONE body for both end states (saved, and saved-but-unconfirmed): either way the other
  // device only picks the approval up on its next check of the family file, which is what
  // greg saw take 5-10 seconds while this screen already said it was done.
  'deviceApproval.doneBody': {
    en: 'It may take up to 30 seconds for the other device to pick up the approval. Please be patient.',
    beanie:
      'it may take up to 30 seconds for the other device to pick up the approval. please be patient.',
  },
  // ⚠️ NEITHER STRING NAMES A BUTTON. The first draft said "Tap Approve to try again" — but
  // the approve button reads "The Codes Match, Let In My Beanie!" on every transport
  // except an in-app scan, so it named a control nobody could find, which is the exact
  // defect the comment on `provenanceBody` condemns.
  'deviceApproval.pinRequired': {
    en: 'Your PIN is needed before a device can be let in. Try again when you\u2019re ready.',
    beanie: 'your pin is needed before a device can be let in. try again when you\u2019re ready.',
  },
  // The dead end the retry copy must NOT be shown for: no PIN and no password means the gate
  // can never pass, so "try again" would loop forever.
  'deviceApproval.noCredential': {
    en: 'This member has no PIN or password set, so devices can\u2019t be approved from here. Set a PIN in Settings, or approve from another signed-in device.',
    beanie:
      'this member has no pin or password set, so devices can\u2019t be approved from here. set a pin in settings, or approve from another signed-in device.',
  },
  'deviceApproval.approvedTitle': { en: 'Approved', beanie: 'approved' },
  'deviceApproval.approvedBody': {
    en: 'Opening your family data on this device\u2026',
    beanie: 'opening your family data on this device\u2026',
  },
  'deviceApproval.approveChecked': {
    en: 'The Codes Match, Let In My Beanie!',
    beanie: 'the codes match, let in my beanie!',
  },
  // The promoted block on the unstaged cold surfaces (`cards`, `reconnect`). `coldEntry.` is an
  // important prefix in `uiStrings.test.ts`, so these `beanie` values keep the real nouns
  // (magic link, password, recovery code) and only drop case. A reader who does not know the
  // joke must still be able to act correctly on a sign-in screen.
  'coldEntry.fastestFlag': { en: 'Fastest', beanie: 'fastest' },
  'coldEntry.scanFirstTitle': {
    en: 'Use a Magic Link',
    beanie: 'use a magic link',
  },
  'coldEntry.scanFirstWhy': {
    en: 'If you\u2019re already signed in on another device, generate a magic link and use it to sign in this device.',
    beanie:
      'if you\u2019re already signed in on another device, generate a magic link and use it to sign in this device.',
  },
  'coldEntry.or': { en: 'or', beanie: 'or' },
  'coldEntry.scanTitle': {
    en: 'Scan This Code With a Device Where You\u2019re Already Signed In',
    beanie: 'scan this code with a device where you\u2019re already signed in',
  },
  'recovery.beforeYouGo': { en: 'Before You Go', beanie: 'before you go' },
  'recovery.kitAcknowledge': {
    en: 'I\u2019ve saved my recovery kit somewhere safe.',
    beanie: 'i\u2019ve saved my recovery kit somewhere safe.',
  },
  'recovery.kitGateHint': {
    en: 'Save, print, or tick the box to carry on.',
    beanie: 'save, print, or tick the box to carry on.',
  },
  'signInCode.menuItem': { en: 'Sign In Another Device', beanie: 'sign in another device' },
  // "Back to the Other Options" was true when this sheet opened on a two-card chooser. It
  // opens on the mint now, so the only thing behind this button is the mint's own gate step.
  'signInCode.back': {
    en: 'Back',
    beanie: 'back',
  },
  'signInCode.title': { en: 'Sign In Another Device', beanie: 'sign in another device' },
  'signInCode.pinReason': {
    en: 'This magic link opens your whole family\u2019s beanpod, so it\u2019s worth a quick check that it\u2019s you.',
    beanie:
      'this magic link opens your whole family\u2019s beanpod, so it\u2019s worth a quick check that it\u2019s you.',
  },
  'signInCode.notProved': {
    en: 'No magic link was created. You can try again whenever you\u2019re ready.',
    beanie: 'no magic link was created. you can try again whenever you\u2019re ready.',
  },
  // Rendered ONCE, below the code. It used to be printed twice — as a bare <p> above the panel
  // and again as the panel's own `hint` — which is the same duplication being removed here.
  'signInCode.gateLead': {
    en: 'Create a magic link for yourself or a family member to sign in to beanies.',
    beanie: 'create a magic link for yourself or a family member to sign in to beanies.',
  },
  'signInCode.createLink': {
    en: 'Create a Magic Link',
    beanie: 'create a magic link',
  },
  'signInCode.orScanHint': {
    en: 'Already see a magic link on your other device? Scan it with this device\u2019s camera to log in.',
    beanie:
      'already see a magic link on your other device? scan it with this device\u2019s camera to log in.',
  },
  'signInCode.scanLead': {
    en: 'Scan this link with the camera on your family member\u2019s device to allow them to sign in.',
    beanie:
      'scan this link with the camera on your family member\u2019s device to allow them to sign in.',
  },
  'signInCode.qrAlt': {
    en: 'Magic link to scan on your other device',
    beanie: 'magic link to scan on your other device',
  },
  'signInCode.expiryNote': {
    en: 'Works for the next 15 minutes.',
    beanie: 'works for the next 15 minutes.',
  },
  'magicLink.title': {
    en: 'Magic Links',
    beanie: 'magic links',
  },
  // States the risk AND the instruction in one line, because "keep it somewhere safe"
  // without the reason reads as boilerplate and gets ignored.
  // The CREATION surface's line about the link. Distinct from the join surface: here the
  // link sits beneath a permanent recovery kit, so it has to say plainly that this one is
  // the temporary artefact and where a replacement comes from.
  'magicLink.creationLead': {
    en: 'Use the below link to sign in on a new device. It is valid for 7 days. Create a new link anytime in Settings.',
    beanie:
      'use the below link to sign in on a new device. it is valid for 7 days. create a new link anytime in settings.',
  },
  // The JOIN surface's single line about the link. Replaces a stack of four that said the
  // same thing three ways.
  'magicLink.saveAndUse': {
    en: 'Save and use this link to sign in on any device. It will automatically unlock your family data file.',
    beanie:
      'save and use this link to sign in on any device. it will automatically unlock your family data file.',
  },
  'magicLink.cancelsPrevious': {
    en: 'Creating a new link cancels this one.',
    beanie: 'creating a new link cancels this one.',
  },
  'magicLink.needNewOne': {
    en: "Create a new beanies magic link anytime in Settings. If you've lost your link or forgotten your PIN, you will need the recovery kit to sign in.",
    beanie:
      "create a new beanies magic link anytime in settings. if you've lost your link or forgotten your pin, you will need the recovery kit to sign in.",
  },
  'magicLink.savedConfirm': {
    en: "I've saved my link",
    beanie: "i've saved my link",
  },
  'magicLink.settingsDesc': {
    en: 'Create a link that signs a family member in on another device. They finish with their own PIN. Each link lasts 15 minutes.',
    beanie:
      'create a link that signs a family member in on another device. they finish with their own pin. each link lasts 15 minutes.',
  },
  'magicLink.statusNone': { en: 'No active link.', beanie: 'no active link.' },
  'magicLink.statusActive': {
    en: 'One link active, expires {date}.',
    beanie: 'one link active, expires {date}.',
  },
  'magicLink.statusExpired': {
    en: 'Last link expired {date}.',
    beanie: 'last link expired {date}.',
  },
  'magicLink.create': { en: 'Create a magic link', beanie: 'create a magic link' },
  // ── "Who's signing in?" at mint time ──────────────────────────────────────────────────────
  // ⚠️ TARGET-AWARE COPY IS A REQUIREMENT, NOT POLISH. A magic link is newest-wins, so minting
  // one for another member DESTROYS the link they already hold. Saying "this cancels the old
  // one" without naming whose is how someone silently locks out their spouse.
  // `magicLink.` is an important prefix in `uiStrings.test.ts`, so these `beanie` values keep
  // the real nouns (magic link, joining link, member names) and only drop case.
  // ⚠️ ITS OWN KEY, NOT `loginV6.pickBeanTitle`. That one is shared with `PersonSelectView`,
  // the sign-in person picker, where "which beanie are you?" is the RIGHT question because you
  // are identifying yourself. Here you are choosing a RECIPIENT, and getting it wrong destroys
  // the link that person is currently holding, so the question has to name the other party.
  // ── The setup-time OFFER, not a task ─────────────────────────────────────────────────────
  // ⚠️ THE RECOVERY KIT IS THE ONLY THING SETUP ASKS YOU TO SAVE. It used to ask for the kit
  // AND a 7-day magic link side by side, which told the reader they were equally important.
  // They are not: the kit is the root of trust and cannot be regenerated, while a magic link
  // takes fifteen seconds to mint from Settings whenever you want one. Two urgent things means
  // neither reads as urgent, so the link became an offer you can take or ignore.
  //
  // ⚠️ THE CTA NAMES WHAT THE PERSON DOES, NOT WHAT THE BUTTON MAKES. greg's point: "create a
  // magic link" describes the machine's job; "scan a magic link with your phone" describes
  // theirs, which is the activity they are deciding whether to start.
  'setup.alsoOnPhone': {
    en: 'Also using beanies on your phone?',
    beanie: 'also using beanies on your phone?',
  },
  'setup.alsoOnPhoneBody': {
    en: 'Install the app, then scan a magic link to sign in there. You can do this any time from Settings, so there is nothing to save now.',
    beanie:
      'install the app, then scan a magic link to sign in there. you can do this any time from settings, so there is nothing to save now.',
  },
  'setup.scanWithPhone': {
    en: 'Scan a magic link with your phone',
    beanie: 'scan a magic link with your phone',
  },
  'magicLink.whichBeanieLoggingIn': {
    en: 'Which beanie is logging in?',
    beanie: 'which beanie is logging in?',
  },
  'magicLink.pickToContinue': {
    en: 'Pick who this link is for. They\u2019ll sign in with their own PIN.',
    beanie: 'pick who this link is for. they\u2019ll sign in with their own pin.',
  },
  'magicLink.pickSomeoneElse': {
    en: 'Create one for someone else',
    beanie: 'create one for someone else',
  },
  'magicLink.createFor': {
    en: 'Create a magic link for {name}',
    beanie: 'create a magic link for {name}',
  },
  'magicLink.createWarningFor': {
    en: 'This cancels the magic link {name} is holding now.',
    beanie: 'this cancels the magic link {name} is holding now.',
  },
  'magicLink.statusForMember': {
    en: 'Showing {name}\u2019s magic link.',
    beanie: 'showing {name}\u2019s magic link.',
  },
  'magicLink.notJoinedBadge': { en: 'not joined', beanie: 'not joined' },
  // ⚠️ ITS OWN KEY, NOT `magicLink.memberMissing`. That one is REDEMPTION-time copy ("That link
  // is for someone who is no longer in this family"), shown by `useLoginFlow` after an inbound
  // link resolved to a departed member. On a MINT surface there is no inbound link at all, so
  // reusing it told a signed-in owner their own link had been revoked, over a blank panel.
  'magicLink.pickerEmpty': {
    en: 'No one else in the family to pick yet.',
    beanie: 'no one else in the family to pick yet.',
  },
  'magicLink.routeToInvite': {
    en: '{name} hasn\u2019t joined yet, so they need a joining link instead. It also gives them access to your family file.',
    beanie:
      '{name} hasn\u2019t joined yet, so they need a joining link instead. it also gives them access to your family file.',
  },
  'magicLink.routeToInviteAction': {
    en: 'Send {name} a joining link',
    beanie: 'send {name} a joining link',
  },
  // Desktop replaces the camera step: a laptop pointed at a phone screen is absurd.
  'coldEntry.pushStep3Desktop': {
    en: 'Send the link to yourself, then paste it below.',
    beanie: 'send the link to yourself, then paste it below.',
  },
  'coldEntry.haveLinkInstead': {
    en: 'I have a magic link instead',
    beanie: 'i have a magic link instead',
  },
  'magicLink.createWarning': {
    en: 'Creating a new link cancels your current one.',
    beanie: 'creating a new link cancels your current one.',
  },
  'magicLink.onlyTimeShown': {
    en: 'This is the only time it will be shown.',
    beanie: 'this is the only time it will be shown.',
  },
  'magicLink.mintFailed': {
    en: "Your link wasn't saved. Check your connection and try again, or create one later in Settings.",
    beanie:
      "your link wasn't saved. check your connection and try again, or create one later in settings.",
  },
  // Paste fallback: the way in when a universal link fails to open the app (WhatsApp's
  // in-app browser, a deliberate "open in browser", an unverified Android App Link).
  'setup.saveBothTitle': { en: 'Save these two things', beanie: 'save these two things' },
  'setup.saveBothConfirm': { en: "I've saved both", beanie: "i've saved both" },
  'magicLink.qrUnavailable': {
    en: "Couldn't draw the QR code — use the link instead.",
    beanie: "couldn't draw the qr code — use the link instead.",
  },
  'magicLink.memberMissing': {
    en: 'That link is for someone who is no longer in this family. Pick who you are below.',
    beanie: 'that link is for someone who is no longer in this family. pick who you are below.',
  },
  // ⚠️ NEITHER STRING MAY SAY "MAGIC LINK" ALONE. This field takes a JOINING link as well as a
  // sign-in one — `useBeaniesLinkSubmit` calls `parseInviteLink`, and the placeholder below is
  // a `/join?...` URL. The old copy said "Have a magic link?" directly above a placeholder
  // showing the very link it was telling invitees they did not have.
  //
  // greg's terms, fixed: a MAGIC LINK signs you in; a JOINING LINK joins you to a family.
  'magicLink.pastePrompt': {
    en: 'Have a magic link? Paste it here',
    beanie: 'have a magic link? paste it here',
  },
  'magicLink.pasteLabel': {
    en: 'Paste a beanies link',
    beanie: 'paste a beanies link',
  },
  // Covers BOTH of greg's asks in one line: which link kinds this field takes, and that a
  // camera works too. It lives on `PasteLinkPanel`, so the welcome gate, the load-pod screen
  // and the join view all get it without three copies.
  'magicLink.pasteHelp': {
    en: 'A magic link or a joining link both work \u2014 you can also scan one with your camera.',
    beanie:
      'a magic link or a joining link both work \u2014 you can also scan one with your camera.',
  },
  'magicLink.pastePlaceholder': {
    en: 'https://app.beanies.family/join?...',
    beanie: 'https://app.beanies.family/join?...',
  },
  'magicLink.pasteAction': { en: 'Open link', beanie: 'open link' },
  'magicLink.pasteUnparseable': {
    en: "That doesn't look like a complete beanies link — check it copied fully.",
    beanie: "that doesn't look like a complete beanies link — check it copied fully.",
  },
  'join.error.tokenExpired': {
    en: 'This invite has expired. Ask the inviter for a new link.',
    beanie: 'this invite has expired. ask the inviter for a new link.',
  },
  'join.error.tokenInvalid': {
    en: "This invite link isn't recognized. Ask the inviter for a new one.",
    beanie: "this invite link isn't recognized. ask the inviter for a new one.",
  },
  'join.error.noUnclaimed': {
    en: 'Every member in this family has already been claimed. Ask a family admin to add you.',
    beanie: 'every member in this pod has already been claimed. ask a family admin to add you.',
  },
  // C10: two joiners picked the same member; the other one claimed it first.
  'join.error.memberClaimed': {
    en: 'Someone else just joined as this member. Pick yourself again, or ask a family admin to add you.',
    beanie:
      'someone else just joined as this member. pick yourself again, or ask a family admin to add you.',
  },

  // Recovery action button labels.
  'join.recovery.retry': { en: 'Try again', beanie: 'try again' },
  'join.recovery.signInDifferentAccount': {
    en: 'Sign in with a different account',
    beanie: 'sign in with a different account',
  },
  'join.recovery.tryAnotherDevice': {
    en: 'Continue on another device',
    beanie: 'continue on another device',
  },
  'join.recovery.updateApp': { en: 'Update beanies', beanie: 'update beanies' },
  'join.recovery.pickDifferentBean': {
    en: 'Pick a different member',
    beanie: 'pick a different bean',
  },

  // ── Pod access — reaching your family's data file ────────────────────────
  // Shown when the app can read your data but can't confirm it can SAVE to your
  // family's file. Tone rule for this whole block: never suggest making another
  // copy. Every message points back at the one file the family shares.
  'podAccess.bannerTitle': {
    en: 'Your family data file needs attention',
    beanie: 'your family data file needs attention',
  },
  'podAccess.error.offline': {
    en: "You're offline, so we couldn't check your family data file. Your changes are safe on this device and will save when you're back online.",
    beanie:
      "you're offline, so we couldn't check your family data file. your changes are safe on this device and will save when you're back online.",
  },
  'podAccess.error.permissionDenied': {
    en: "You no longer have permission to edit your family's data file. Ask whoever set up your family to share it with you again, then try again.",
    beanie:
      "you no longer have permission to edit your family's data file. ask whoever set up your family to share it with you again, then try again.",
  },
  'podAccess.error.consentExpired': {
    en: "Your Google connection has expired, so we can't save to your family's data file. Reconnect to carry on.",
    beanie:
      "your google connection has expired, so we can't save to your family's data file. reconnect to carry on.",
  },
  'podAccess.error.fileNotFound': {
    en: "We couldn't find your family's data file — it may have been moved, renamed, or put in the bin. Find it again to carry on saving.",
    beanie:
      "we couldn't find your family's data file — it may have been moved, renamed, or put in the bin. find it again to carry on saving.",
  },
  'podAccess.error.verifyUnavailable': {
    en: "We couldn't check your family's data file just now. Your changes are held safely on this device — try again in a moment.",
    beanie:
      "we couldn't check your family's data file just now. your changes are held safely on this device — try again in a moment.",
  },
  // The incident copy. Must not promise data loss, and must not promise a merge
  // in absolute terms — switching brings this device's changes across and leaves
  // the other file in place.
  'podAccess.error.canonicalMismatch': {
    en: "You're working on a copy of your family's data file, so your changes aren't reaching the rest of your family. Switch back to your family's file — the changes on this device will come with you.",
    beanie:
      "you're working on a copy of your family's data file, so your changes aren't reaching the rest of your family. switch back to your family's file — the changes on this device will come with you.",
  },
  'podAccess.error.noHome': {
    en: "This family isn't connected to a data file yet, so nothing is being saved. Choose your family's file to connect it.",
    beanie:
      "this family isn't connected to a data file yet, so nothing is being saved. choose your family's file to connect it.",
  },
  // Stale-file protection R1: the OAuth proxy refused this build a Drive token. The `beanie`
  // value keeps the real nouns (an update and data surface).
  'podAccess.error.appTooOld': {
    en: "This version of beanies.family is too old to save to your family's data file. Everything on this device is safe and you can keep using it. Update to start saving again.",
    beanie:
      "this version of beanies.family is too old to save to your family's data file. everything on this device is safe and you can keep using it. update to start saving again.",
  },
  'podAccess.recovery.retry': { en: 'Try again', beanie: 'try again' },
  'podAccess.recovery.reconnectAccount': {
    en: 'Reconnect Google',
    beanie: 'reconnect google',
  },
  'podAccess.recovery.pickFamilyFile': {
    en: "Choose your family's file",
    beanie: "choose your family's file",
  },
  'podAccess.recovery.pickFamilyFileOtherAccount': {
    en: 'Use a different Google account',
    beanie: 'use a different google account',
  },
  'podAccess.recovery.updateApp': { en: 'Update beanies', beanie: 'update beanies' },
  'podAccess.recovery.switchToCanonical': {
    en: "Switch to your family's file",
    beanie: "switch to your family's file",
  },
  // Diagnostic-info copy modal — shown from a small link below the error
  // block. The body is a JSON blob the user can paste back to support.
  'join.diagnostic.link': {
    en: 'Copy diagnostic info',
    beanie: 'copy diagnostic info',
  },
  'join.diagnostic.title': {
    en: 'Diagnostic info',
    beanie: 'diagnostic info',
  },
  'join.diagnostic.subtitle': {
    en: 'Paste this when asking for help — it tells us what your device saw.',
    beanie: 'paste this when asking for help — it tells us what your device saw.',
  },
  'join.diagnostic.copy': { en: 'Copy', beanie: 'copy' },
  'join.diagnostic.copied': { en: 'Copied!', beanie: 'copied!' },

  // Share-invite-modal title override when opened as the "Continue on
  // another device" recovery path on the join screen.
  'join.shareFallback.title': {
    en: 'Continue on another device',
    beanie: 'continue on another device',
  },
  'join.shareFallback.subtitle': {
    en: "Send the link to yourself and open it on a computer or Android phone — that's the most reliable way to finish first-load.",
    beanie:
      "send the link to yourself and open it on a computer or android phone — that's the most reliable way to finish first-load.",
  },

  // Google Picker join flow
  'join.awaiting.cancelled': {
    en: 'No file chosen yet. Tap below to open Google Drive and pick your family\u2019s file.',
    beanie:
      'no file picked yet. tap below to open google drive and choose your family\u2019s file.',
  },
  'join.awaiting.redirecting': {
    en: 'Taking you to Google to sign in\u2026 if nothing happens, tap below to try again.',
    beanie: 'taking you to google to sign in\u2026 if nothing happens, tap below to try again.',
  },
  'join.pickerPrompt.description': {
    en: "One last step to join: open your family's data file from Google Drive so you have access.",
    beanie:
      "one last step to join: open your family's data file from google drive so you have access.",
  },
  // ⚠️ NAMES GOOGLE'S OWN BUTTON, WHICH WE DO NOT CONTROL. The picker's CTA reads "Insert",
  // which greg found confusing next to a screen about opening a family file — it sounds like
  // it belongs to a document editor. We cannot relabel it, so we tell the person what to look
  // for. It is quoted and qualified ("the blue button") rather than stated flatly, because
  // Google localises that label and a hard promise would then be wrong.
  'join.pickerPrompt.fileHint': {
    en: 'After you tap, choose this file and then tap the blue \u201cInsert\u201d button at the bottom of Google\u2019s screen:',
    beanie:
      'after you tap, choose this file and then tap the blue \u201cinsert\u201d button at the bottom of google\u2019s screen:',
  },
  'join.pickerPrompt.button': {
    en: 'Open Your Family File',
    beanie: 'open your family file',
  },
  'join.pickerPrompt.orManual': {
    en: 'Or load a file from your device',
    beanie: 'or load from your device',
  },
  'join.pickerPrompt.error': {
    en: "Couldn't open file picker. Try loading the file manually.",
    beanie: "couldn't open the picker. try loading the file yourself",
  },
  'join.pickerPrompt.noBeanpodInFolder': {
    en: "That folder doesn't contain a beanies.family pod. Pick the folder your family member shared with you — it should be named 'beanies.family'.",
    beanie: "that folder doesn't have a pod inside. pick the beanies.family folder shared with you",
  },

  // Invite — reused from prior modal, still consumed by the new wizard
  'invite.shareEmail.placeholder': {
    en: 'family.member@gmail.com',
    beanie: 'bean@example.com',
  },
  'invite.shareEmail.error': {
    en: "Couldn't share the file. You can share it manually from Google Drive.",
    beanie: "couldn't share the family file. try sharing from google drive",
  },

  // Invite Wizard — 2-step wizard for inviting beanies
  'inviteWizard.step1.label': {
    en: 'Confirm Email',
    beanie: 'confirm email',
  },
  'inviteWizard.step2.label': {
    en: 'Send Invite',
    beanie: 'send invite',
  },
  'inviteWizard.step1.title': {
    en: 'Invite a Beanie',
    beanie: 'invite a beanie',
  },
  'inviteWizard.step1.titlePrefilled': {
    en: 'Sharing with {name}?',
    beanie: 'sharing with {name}?',
  },
  'inviteWizard.step1.subhead': {
    en: "Use the email they sign in to Google with — it's how they'll open the family pod.",
    beanie: "use the email they sign in to google with — it's how they'll open the family pod",
  },
  'inviteWizard.step1.confirmLabel.empty': {
    en: 'This is their Google account email for the family pod',
    beanie: 'this is their google account email for the family pod',
  },
  'inviteWizard.step1.confirmLabel.withEmail': {
    en: '{email} is their Google account email for the family pod',
    beanie: '{email} is their google account email for the family pod',
  },
  'inviteWizard.step1.cta.empty': {
    en: 'Enter an Email to Share',
    beanie: 'enter an email to share',
  },
  'inviteWizard.step1.cta.unconfirmed': {
    en: 'Confirm to Continue',
    beanie: 'confirm to continue',
  },
  'inviteWizard.step1.cta.share': {
    en: 'Share & Get Invite Link',
    beanie: 'share & get invite link',
  },
  'inviteWizard.step1.cta.confirm': {
    en: 'Confirm {email}',
    beanie: 'confirm {email}',
  },
  'inviteWizard.step1.nextHint': {
    en: "Next, you'll get a link + QR to send them - that's how they join.",
    beanie: "next, you'll get a link + qr to send them - that's how they join.",
  },
  'inviteWizard.step1.faq.toggle': {
    en: "You've got questions? We've got answers",
    beanie: "you've got questions? we've got answers",
  },
  'inviteWizard.step1.faq.q1': {
    en: 'Is this safe?',
    beanie: 'is this safe?',
  },
  'inviteWizard.step1.faq.a1': {
    en: "Yes. The family data file is encrypted with a key only you and your family members have. Google can't read what's inside — they're just storing the locked file for you.",
    beanie:
      "yes. the family file is encrypted with a key only you and your family members have. google can't read what's inside — they're just storing the locked file for you",
  },
  'inviteWizard.step1.faq.q2': {
    en: 'What about the children?',
    beanie: 'what about the little beanies?',
  },
  'inviteWizard.step1.faq.a2': {
    en: 'If they don\'t have their own Google account yet, share with one of your own emails — you can sign them in on their device with that account, and they\'ll see the family pod. When they\'re ready for their own, you can set up a free, parent-supervised Gmail through <a href="https://families.google/familylink/" target="_blank" rel="noopener" class="wizard-faq-link">Google Family Link</a>.',
    beanie:
      'if they don\'t have their own google account yet, share with one of your own emails — you can sign them in on their device with that account, and they\'ll see the family pod. when they\'re ready for their own, you can set up a free, parent-supervised gmail through <a href="https://families.google/familylink/" target="_blank" rel="noopener" class="wizard-faq-link">google family link</a>',
  },
  'inviteWizard.step1.faq.q3': {
    en: "What if they don't use Google?",
    beanie: "what if they don't use google?",
  },
  'inviteWizard.step1.faq.a3': {
    en: 'They\'ll need a free Google account to access the family pod — it lives in Google Drive. Setting one up takes about a minute at <a href="https://accounts.google.com" target="_blank" rel="noopener" class="wizard-faq-link">accounts.google.com</a>. For kids, <a href="https://families.google/familylink/" target="_blank" rel="noopener" class="wizard-faq-link">Google Family Link</a> creates a free, parent-supervised Gmail.',
    beanie:
      'they\'ll need a free google account to access the family pod — it lives in google drive. setting one up takes about a minute at <a href="https://accounts.google.com" target="_blank" rel="noopener" class="wizard-faq-link">accounts.google.com</a>. for kids, <a href="https://families.google/familylink/" target="_blank" rel="noopener" class="wizard-faq-link">google family link</a> creates a free, parent-supervised gmail',
  },
  'inviteWizard.step2.title': {
    en: 'Invite Link Ready',
    beanie: 'invite link ready',
  },
  'inviteWizard.step2.useThisLink': {
    en: "Send them this link or QR - it's how they join your family pod.",
    beanie: "send them this link or qr - it's how they join your family pod.",
  },
  'inviteWizard.step2.caption': {
    en: "Set up for {email} — they'll land in the right Google account automatically.",
    beanie: "set up for {email} — they'll land in the right google account automatically",
  },
  'inviteWizard.step2.qr.title': {
    en: 'In the Same Room?',
    beanie: 'in the same room?',
  },
  'inviteWizard.step2.qr.accent': {
    en: 'scan to join.',
    beanie: 'scan to join.',
  },
  'inviteWizard.step2.qr.help': {
    en: "Point a family member's camera at this — they'll be in the pod in seconds.",
    beanie: "point a beanie's camera at this — they'll be in the pod in seconds",
  },
  'inviteWizard.step2.qr.unavailable': {
    en: 'QR code unavailable — share via link instead.',
    beanie: 'qr code unavailable — share via link instead',
  },
  'inviteWizard.step2.orSendLink': {
    en: 'Or Send a Link',
    beanie: 'or send a link',
  },
  'inviteWizard.step2.useDifferent': {
    en: 'Use a Different Email',
    beanie: 'use a different email',
  },
  'inviteWizard.local.reminder': {
    en: "You'll send the .beanpod separately.",
    beanie: "you'll send the .beanpod separately",
  },
  'inviteWizard.error.invalidEmail': {
    en: 'Enter a valid email address.',
    beanie: 'enter a valid email address',
  },
  'inviteWizard.error.driveShareFailed': {
    en: "Couldn't share with Google Drive. Try again or use a different email.",
    beanie: "couldn't share with google drive. try again or use a different email",
  },
  'inviteWizard.error.invalidGoogleEmail': {
    en: "Sorry, we couldn't share with that email! Please double-check and use a valid Google account email.",
    beanie:
      "sorry, we couldn't share with that email! please double-check and use a valid google account email.",
  },
  'inviteWizard.error.linkGenerationFailed': {
    en: "Couldn't create the invite link. Please try again.",
    beanie: "couldn't create the invite link. please try again",
  },
  'inviteWizard.error.tryAgain': {
    en: 'Try Again',
    beanie: 'try again',
  },
  'inviteWizard.error.couldntCopy': {
    en: "Couldn't copy — try long-pressing the link.",
    beanie: "couldn't copy — try long-pressing the link",
  },
  'inviteWizard.error.channelOpenFailed': {
    en: "Couldn't open {channel}. Try Copy Link or another option.",
    beanie: "couldn't open {channel}. try copy link or another option",
  },
  'inviteWizard.picker.title': {
    en: "Who's joining the pod?",
    beanie: "who's joining the pod?",
  },
  'inviteWizard.picker.subhead': {
    en: 'Pick a family member to invite, or add someone new.',
    beanie: 'pick a beanie to invite, or add someone new',
  },
  'inviteWizard.picker.statusOwner': {
    en: '★ pod owner',
    beanie: '★ pod owner',
  },
  'inviteWizard.picker.statusJoined': {
    en: '✓ joined',
    beanie: '✓ joined',
  },
  'inviteWizard.picker.tileNoEmail': {
    en: 'no email yet',
    beanie: 'no email yet',
  },
  'inviteWizard.picker.addBean': {
    en: 'Add a new member',
    beanie: 'add a new beanie',
  },
  'inviteWizard.picker.empty': {
    en: 'No members waiting yet — add one to send your first invite.',
    beanie: 'no beanies waiting yet — add one to send your first invite',
  },
  'inviteWizard.invitee.label': {
    en: 'For',
    beanie: 'for',
  },
  'inviteWizard.invitee.change': {
    en: 'change',
    beanie: 'change',
  },
  'inviteWizard.step1.noEmailChip': {
    en: 'No default email on file — enter the Google account email {name} will sign in with.',
    beanie: 'no default email on file — enter the google account email {name} will sign in with',
  },
  'inviteWizard.step1.cta.addEmail': {
    en: 'Add an Email First',
    beanie: 'add an email first',
  },
  'inviteWizard.step1.childHint.toggle': {
    en: "What if my child doesn't have an email?",
    beanie: "what if my child doesn't have an email?",
  },
  'inviteWizard.step1.childHint.body1': {
    en: "That's fine — share with one of your own emails. You can sign them in on their device with that account, and they'll see the family pod. When they're ready for their own, you can set up a free, parent-supervised Gmail through",
    beanie:
      "that's fine — share with one of your own emails. you can sign them in on their device with that account, and they'll see the family pod. when they're ready for their own, you can set up a free, parent-supervised gmail through",
  },
  'inviteWizard.step1.childHint.linkLabel': {
    en: 'Google Family Link',
    beanie: 'google family link',
  },
  'inviteWizard.step1.childHint.body2': {
    en: '— then switch them over from settings.',
    beanie: '— then switch them over from settings',
  },

  // Share invite modal
  'share.title': { en: 'Share Invite Link', beanie: 'share the magic link' },
  'share.subtitle': {
    en: 'Choose how to send the invite',
    beanie: 'pick a way to send the magic link',
  },
  'share.copyLink': { en: 'Copy Link', beanie: 'copy link' },
  'share.orShareVia': { en: 'or share via', beanie: 'or share via' },
  'share.messageBody': {
    en: "Hi! {member} has invited you to join the {family} family!\nClick here to join your family's bean pod: {link}",
    beanie:
      "hi! {member} has invited you to join the {family} pod!\nclick here to join your family's bean pod: {link}",
  },
  'share.emailSubject': {
    en: "You're invited to join {family} on beanies.family!",
    beanie: "you're invited to join {family} on beanies.family!",
  },
  'share.wechatHint': {
    en: 'Link copied! Open WeChat and paste it in a chat to share with your contact.',
    beanie: 'link copied! open wechat and paste it in a chat to share with your beanie.',
  },

  // PWA / Offline / Install
  'pwa.offlineBanner': {
    en: "You're offline — changes are saved locally",
    beanie: "you're offline — changes are saved on this device",
  },
  'pwa.backOnline': {
    en: 'Back online',
    beanie: 'back online',
  },
  'pwa.installTitle': { en: 'Install beanies.family', beanie: 'install beanies.family' },
  'pwa.installDescription': {
    en: 'Add to your home screen for the best experience',
    beanie: 'plant the app on your home screen',
  },
  'pwa.installButton': { en: 'Install', beanie: 'plant it!' },
  'pwa.installDismiss': { en: 'Not now', beanie: 'not now' },
  'pwa.updated': {
    en: "You're on the latest version",
    beanie: 'you have fresh beans!',
  },
  'pwa.updatedMessage': {
    en: "We're always improving your beanies.family experience",
    beanie: "you're on the latest version - we're always improving",
  },
  'pwa.whatChanged': { en: 'What changed?', beanie: 'what changed?' },
  'settings.installApp': { en: 'Install App', beanie: 'install app' },
  'settings.installAppDesc': {
    en: 'Install beanies.family on this device for quick access',
    beanie: 'install beanies.family app!',
  },
  'settings.installAppButton': { en: 'Install beanies.family', beanie: 'install beanies.family' },
  'settings.appInstalled': { en: 'App is installed', beanie: 'your beanies are installed!' },

  'settings.deleteFamily': { en: 'Delete Family & All Data', beanie: 'delete family & all data' },
  'settings.deleteFamilyDesc': {
    en: 'Permanently remove this family and all data from all systems. This cannot be undone.',
    beanie:
      'permanently remove this family and all its data from everywhere. this cannot be undone.',
  },
  'settings.deleteFamilyWarning': {
    en: 'This will permanently delete all family data including members, accounts, transactions, activities, and settings. Data will be removed from this device, cloud storage, and all connected systems. This action cannot be undone.',
    beanie:
      'this will permanently delete all family data including members, accounts, transactions, activities, and settings. data will be removed from this device, cloud storage, and all connected systems. this cannot be undone.',
  },
  'settings.deleteFamilyExport': {
    en: 'Download all data as a readable file before deleting',
    beanie: 'download all data as a readable file before deleting',
  },
  'settings.deleteFamilyDriveDelete': {
    en: 'Also delete the encrypted .beanpod file from Google Drive',
    beanie: 'also delete the encrypted .beanpod file from google drive',
  },
  'settings.deleteFamilyTypeConfirm': {
    en: 'Type "delete" to confirm',
    beanie: 'type "delete" to confirm',
  },
  'settings.deleteFamilyAuthDesc': {
    en: 'This cannot be undone, and it affects every member of your pod.',
    beanie: 'this cannot be undone, and it affects every member of your pod.',
  },
  // The delete drawer's required "why are you leaving?" survey (ExitReasonSurvey). A deletion
  // surface, so the `beanie` values keep the real nouns (feature, design, google drive, app).
  // The Slack line reads the stable English labels in `@beanies/brand/exitReason`, never these.
  'settings.deleteFamilyReasonTitle': {
    en: 'Before you go, why are you leaving?',
    beanie: 'before you go, why are you leaving?',
  },
  'settings.deleteFamilyReason.missing_feature': {
    en: "It doesn't have a feature I want",
    beanie: "it doesn't have a feature i want",
  },
  'settings.deleteFamilyReason.design_layout': {
    en: 'Not a fan of the design or layout',
    beanie: 'not a fan of the design or layout',
  },
  'settings.deleteFamilyReason.too_slow': { en: 'Too slow', beanie: 'too slow' },
  'settings.deleteFamilyReason.no_google_drive': {
    en: "I don't have Google Drive",
    beanie: "i don't have google drive",
  },
  'settings.deleteFamilyReason.too_complicated': {
    en: 'Too complicated to set up',
    beanie: 'too complicated to set up',
  },
  'settings.deleteFamilyReason.privacy_concerns': {
    en: 'Privacy concerns',
    beanie: 'privacy concerns',
  },
  'settings.deleteFamilyReason.switched_app': {
    en: 'Switched to another app',
    beanie: 'switched to another app',
  },
  'settings.deleteFamilyReason.just_trying': {
    en: 'I was just trying it',
    beanie: 'i was just trying it',
  },
  'settings.deleteFamilyReason.other': { en: 'Something else', beanie: 'something else' },
  'settings.deleteFamilyReasonFeaturePlaceholder': {
    en: 'Which feature were you hoping for?',
    beanie: 'which feature were you hoping for?',
  },
  'settings.deleteFamilyReasonOtherPlaceholder': {
    en: 'Tell us more…',
    beanie: 'tell us more…',
  },
  'settings.deleteFamilyFarewellTitle': { en: 'Goodbye', beanie: 'goodbye' },
  'settings.deleteFamilyFarewellMsg': {
    en: "Your family data has been deleted from all systems. We're sorry to see you go — every bean counts.",
    beanie:
      "your family data has been deleted from everywhere. we're sorry to see you go — every bean counts.",
  },
  // Shown when the deletion could not prove it removed everything — the family
  // data file survived, or the registry entry that points at it did. Deliberately
  // does NOT enumerate which: the firehose carries that for triage, and a user
  // reading a farewell needs one true sentence and one action, not an inventory.
  // The `beanie` value keeps the real nouns ("family data", "device") — this is a
  // deletion surface, and the beanie floor forbids euphemism where a reader who
  // does not know the joke could act wrongly.
  // The DEFAULT outcome, and it needs its own sentence. The user chose to keep
  // their family data file, so "deleted from all systems" is false and "not
  // everything could be removed" is alarming for a state nothing failed in.
  'settings.deleteFamilyFarewellKeptFileMsg': {
    en: "Your family has been removed from this device. Your family data file is untouched, as you chose — it is yours to keep or delete. We're sorry to see you go — every bean counts.",
    beanie:
      "your family has been removed from this device. your family data file is untouched, as you chose — it is yours to keep or delete. we're sorry to see you go — every bean counts.",
  },
  'settings.deleteFamilyFarewellPartialMsg': {
    en: "Your family has been removed from this device. Not everything could be removed for you — get in touch and we can finish clearing it. We're sorry to see you go — every bean counts.",
    beanie:
      "your family has been removed from this device. not everything could be removed for you — get in touch and we can finish clearing it. we're sorry to see you go — every bean counts.",
  },

  // Family To-Do
  'todo.title': { en: 'To-Do List', beanie: 'our to-do list' },
  'todo.subtitle': {
    en: 'Keep track of to-dos for the whole family',
    beanie: 'what are your beanies busy with today?',
  },
  // An activity's To-dos section (#114)
  'activityTodos.title': { en: 'To-dos', beanie: 'to-dos' },
  'activityTodos.openCount': { en: '{count} open', beanie: '{count} open' },
  'activityTodos.done': { en: 'Done', beanie: 'done' },
  'activityTodos.addPlaceholder': { en: 'Add a to-do', beanie: 'add a to-do' },
  'activityTodos.addSessionPlaceholder': {
    en: 'Add a to-do for this session',
    beanie: 'add a to-do for this session',
  },
  'activityTodos.linksToSession': {
    en: 'Links to the {date} session',
    beanie: 'links to the {date} session',
  },
  'todo.newTask': { en: 'New To-do', beanie: 'new to-do' },
  'todo.addTodo': { en: 'Add To-do', beanie: 'add to-do' },
  'todo.error.noAuthor': {
    en: "We couldn't record who's adding this to-do.",
    beanie: "we couldn't record who's adding this to-do.",
  },
  'todo.error.noAuthorHelp': {
    en: 'No signed-in family member was found. Sign in and try again.',
    beanie: 'no signed-in family member was found. sign in and try again.',
  },
  // #123: refusals from `todoStore` (the backstop behind `todoCapabilities`). Error copy under
  // `todo.error.`, an important surface, so the beanie values keep the real nouns.
  'todo.error.repeatCardManaged': {
    en: 'This to-do is set by a card in Who Owns What. Change its repeat on the card.',
    beanie: 'this to-do is set by a card in who owns what. change its repeat on the card.',
  },
  'todo.error.repeatNoSomeday': {
    en: "A repeating to-do can't move to someday. Turn its repeat off first.",
    beanie: "a repeating to-do can't move to someday. turn its repeat off first.",
  },
  'todo.error.repeatNotRepeating': {
    en: "This to-do isn't repeating, so there's no occurrence to skip.",
    beanie: "this to-do isn't repeating, so there's no occurrence to skip.",
  },
  'todo.error.notFound': {
    en: 'This to-do no longer exists. It may have been deleted on another device.',
    beanie: 'this to-do no longer exists. it may have been deleted on another device.',
  },
  'todo.error.cardTodoNoDelete': {
    en: "This to-do comes from a card's reminder. To stop it, turn the reminder off on the card.",
    beanie:
      "this to-do comes from a card's reminder. to stop it, turn the reminder off on the card.",
  },
  // "Show from": `todoStore.setShowRule` refused (a card-made, done, someday or hint to-do, or
  // a malformed date or lead). The backstop behind the field's own limits.
  'todo.error.showRuleRefused': {
    en: "When this to-do shows can't be changed.",
    beanie: "when this to-do shows can't be changed.",
  },
  'todo.field.title': { en: 'To-do', beanie: 'to-do' },
  'todo.magicHint': {
    en: 'Snap a note, a list or a school email',
    beanie: 'snap a note, a list or a school email',
  },
  'todo.quickAddPlaceholder': {
    en: 'What needs to be done?',
    beanie: 'what needs doing, my bean?',
  },
  'todo.editTask': { en: 'Edit To-do', beanie: 'edit to-do' },
  'todo.deleteTask': { en: 'Delete To-do', beanie: 'delete to-do' },
  'todo.deleteConfirm': {
    en: 'Are you sure you want to delete this to-do?',
    beanie: 'remove this to-do for good?',
  },
  'todo.noTodos': { en: 'No to-dos yet', beanie: 'no to-dos yet' },
  'todo.getStarted': {
    en: 'Add your first to-do to get started!',
    beanie: 'add a to-do to get your beans moving!',
  },
  'todo.filter.all': { en: 'All', beanie: 'all' },
  'todo.filter.open': { en: 'Open', beanie: 'open' },
  'todo.filter.done': { en: 'Done', beanie: 'done' },
  'todo.filter.scheduled': { en: 'Scheduled', beanie: 'scheduled' },
  'todo.filter.noDate': { en: 'No date', beanie: 'no date' },
  'todo.sort.newest': { en: 'Newest first', beanie: 'newest first' },
  'todo.sort.oldest': { en: 'Oldest first', beanie: 'oldest first' },
  'todo.sort.dueDate': { en: 'Due date', beanie: 'due date' },
  'todo.section.open': { en: 'Open To-dos', beanie: 'open to-dos' },
  'todo.section.completed': { en: 'Completed', beanie: 'completed' },
  // "Show from": the To-Dos page's Open groups (`utils/todoPlate` TODO_GROUP_HEADER).
  'todo.section.overdue': { en: 'Overdue', beanie: 'overdue' },
  'todo.section.dueToday': { en: 'Due Today', beanie: 'due today' },
  'todo.section.comingUp': { en: 'Coming Up', beanie: 'coming up' },
  'todo.section.notShowingYet': { en: 'Not Showing Yet', beanie: 'not showing yet' },
  // "Show from": the tag on a to-do that is not showing yet (`showRuleLabel`). {date} is the
  // compact Nook date; {n} the days before each due date (a repeating to-do).
  'todo.show.tag.from': { en: 'Shows from {date}', beanie: 'shows from {date}' },
  'todo.show.tag.due': { en: 'Shows on the due date', beanie: 'shows on the due date' },
  'todo.show.tag.lead.one': { en: 'Shows 1 day before', beanie: 'shows 1 day before' },
  'todo.show.tag.lead.other': { en: 'Shows {n} days before', beanie: 'shows {n} days before' },
  // The page that always lists a subject, filled into the hints' {page} (`showRuleKinds`).
  'todo.show.page': { en: 'the To-Dos page', beanie: 'the to-dos page' },
  'todo.show.label': { en: 'Show From', beanie: 'show from' },
  'todo.show.today': { en: 'Today', beanie: 'today' },
  'todo.show.onDueDate': { en: 'On the Due Date', beanie: 'on the due date' },
  'todo.show.repeat.label': { en: 'Show', beanie: 'show' },
  'todo.show.repeat.due': { en: 'On Each Due Date', beanie: 'on each due date' },
  'todo.show.repeat.lead': { en: 'Days Before', beanie: 'days before' },
  'todo.show.repeat.now': { en: 'Every Day', beanie: 'every day' },
  'todo.show.lead.suffix.one': {
    en: 'day before each due date',
    beanie: 'day before each due date',
  },
  'todo.show.lead.suffix.other': {
    en: 'days before each due date',
    beanie: 'days before each due date',
  },
  'todo.show.lead.aria': { en: 'Days before each due date', beanie: 'days before each due date' },
  'todo.show.hint.once.now': {
    en: 'Shows on the daily briefing, the Nook and your widgets every day until it is done, tagged "Due {due}".',
    beanie:
      'shows on the daily briefing, the nook and your widgets every day until it is done, tagged "due {due}".',
  },
  'todo.show.hint.once.from': {
    en: 'Shows on the daily briefing, the Nook and your widgets from {date}, and is not overdue until {due}. Always on {page}.',
    beanie:
      'shows on the daily briefing, the nook and your widgets from {date}, and is not overdue until {due}. always on {page}.',
  },
  'todo.show.hint.once.due': {
    en: 'Shows on the daily briefing, the Nook and your widgets on {due}, the day it is due. Always on {page}.',
    beanie:
      'shows on the daily briefing, the nook and your widgets on {due}, the day it is due. always on {page}.',
  },
  'todo.show.hint.repeat.due': {
    en: 'Shows on the daily briefing, the Nook and your widgets on each due date. Always on {page}.',
    beanie:
      'shows on the daily briefing, the nook and your widgets on each due date. always on {page}.',
  },
  'todo.show.hint.repeat.lead.one': {
    en: 'Shows on the daily briefing, the Nook and your widgets 1 day before each due date. Always on {page}.',
    beanie:
      'shows on the daily briefing, the nook and your widgets 1 day before each due date. always on {page}.',
  },
  'todo.show.hint.repeat.lead.other': {
    en: 'Shows on the daily briefing, the Nook and your widgets {n} days before each due date. Always on {page}.',
    beanie:
      'shows on the daily briefing, the nook and your widgets {n} days before each due date. always on {page}.',
  },
  'todo.show.hint.repeat.now': {
    en: 'Shows on the daily briefing, the Nook and your widgets every day until it is done.',
    beanie: 'shows on the daily briefing, the nook and your widgets every day until it is done.',
  },
  'todo.someday': { en: 'Someday · Maybe', beanie: 'someday · maybe' },
  'todo.somedayHint': {
    en: 'Things you might do — no pressure, no due date.',
    beanie: 'things you might do — no pressure, no due date.',
  },
  // #40: Helpful Hints — section, badges, actions, and per-type titles ({name},
  // {date} are filled via fillTemplate at generation time).
  'todo.hint.section': { en: 'Helpful Hints', beanie: 'helpful hints' },
  'todo.hint.sectionHint': {
    en: "Gentle nudges before what's coming up. Keep the ones you want, or dismiss them.",
    beanie: "gentle nudges before what's coming up. keep the ones you want, or dismiss them.",
  },
  'todo.hint.badge': { en: 'Hint', beanie: 'hint' },
  'todo.hint.whatsThis': {
    en: 'A gentle suggestion beanies added ahead of an upcoming birthday, party, or trip. Keep it to make it your own to-do, or dismiss it.',
    beanie:
      'a gentle suggestion beanies added ahead of an upcoming birthday, party, or trip. keep it to make it your own to-do, or dismiss it.',
  },
  'todo.hint.learnMore': { en: 'Learn more', beanie: 'learn more' },
  'todo.hint.keep': { en: 'Keep', beanie: 'keep' },
  'todo.hint.dismiss': { en: 'Dismiss', beanie: 'dismiss' },
  'todo.hint.dismissedToast': { en: 'Hint dismissed', beanie: 'hint dismissed' },
  'todo.repeat.skipped': { en: 'Skipped. Next: {date}', beanie: 'skipped. next: {date}' },
  'todo.repeat.skippedLast': {
    en: 'Skipped. That was the last one.',
    beanie: 'skipped. that was the last one.',
  },
  // #123: repeating to-dos (form switch, the drawer's Repeats block, the reminders roster) and
  // the card a card-made to-do links back to.
  'todo.repeat.label': { en: 'Repeat', beanie: 'repeat' },
  'todo.repeat.toggle': { en: 'Repeat This To-do', beanie: 'repeat this to-do' },
  'todo.repeat.toggleHintOff': {
    en: 'Off. Turn on to make it a family reminder.',
    beanie: 'off. turn on to make it a family reminder.',
  },
  'todo.repeat.createTitle': {
    en: 'Create a Repeating Family Reminder',
    beanie: 'create a repeating family reminder',
  },
  'todo.repeat.createHint': {
    en: "One to-do that rolls to its next date. It joins the family's reminders on To-Dos.",
    beanie: "one to-do that rolls to its next date. it joins the family's reminders on to-dos.",
  },
  'todo.repeat.field': { en: 'Repeats', beanie: 'repeats' },
  'todo.repeat.setOnCard': { en: 'Set on the {card} card', beanie: 'set on the {card} card' },
  // The locked repeat on a card-made to-do, for a viewer who may not see Who Owns What: it
  // names no card, so a card such as "Tooth Fairy Duty" never reaches a child this way.
  'todo.repeat.lockedNeutral': {
    en: 'This repeat is set by a grown-up.',
    beanie: 'this repeat is set by a grown-up.',
  },
  'todo.repeat.next': {
    en: 'Done or skipped, it moves to {date}',
    beanie: 'done or skipped, it moves to {date}',
  },
  'todo.repeat.lastOne': { en: 'This is the last one.', beanie: 'this is the last one.' },
  'todo.repeat.skip': { en: 'Skip This Time', beanie: 'skip this time' },
  'todo.repeat.skipAria': {
    en: 'Skip this time and move to the next date',
    beanie: 'skip this time and move to the next date',
  },
  'todo.repeat.recent': { en: 'Recent', beanie: 'recent' },
  'todo.repeat.recentDone': { en: '{date}, {name}', beanie: '{date}, {name}' },
  'todo.repeat.recentSkipped': { en: 'Skipped {date}', beanie: 'skipped {date}' },
  'todo.repeat.recentMissed': { en: 'Skipped {date}, missed', beanie: 'skipped {date}, missed' },
  'todo.repeat.turnOff': { en: 'Turn off repeat', beanie: 'turn off repeat' },
  'todo.repeat.dateFollows': {
    en: 'Moves with the repeat. Skip it, or change the repeat to move it.',
    beanie: 'moves with the repeat. skip it, or change the repeat to move it.',
  },
  'todo.repeat.deleteOnCard': {
    en: 'To stop this reminder, turn it off on the {card} card.',
    beanie: 'to stop this reminder, turn it off on the {card} card.',
  },
  'todo.section.reminders': { en: 'Reminders', beanie: 'reminders' },
  'todo.section.remindersHint': {
    en: 'Everything that repeats in the family, by who it reminds.',
    beanie: 'everything that repeats in the family, by who it reminds.',
  },
  'todo.reminders.panelTitle': { en: 'Family Reminders', beanie: 'family reminders' },
  'todo.reminders.panelCount.one': {
    en: '{count} repeating to-do across the family',
    beanie: '{count} repeating to-do across the family',
  },
  'todo.reminders.panelCount.other': {
    en: '{count} repeating to-dos across the family',
    beanie: '{count} repeating to-dos across the family',
  },
  'todo.reminders.perPerson.one': { en: '{count} reminder', beanie: '{count} reminder' },
  'todo.reminders.perPerson.other': { en: '{count} reminders', beanie: '{count} reminders' },
  'todo.reminders.empty': {
    en: 'No repeating to-dos yet. Turn one on from any to-do, or set a reminder on a card in Who Owns What.',
    beanie:
      'no repeating to-dos yet. turn one on from any to-do, or set a reminder on a card in who owns what.',
  },
  'todo.reminders.next': { en: 'Next', beanie: 'next' },
  'todo.linkedCard': { en: 'Linked Card', beanie: 'linked card' },
  'todo.linkedCard.heldBy': { en: 'Held by {name}', beanie: 'held by {name}' },
  'todo.linkedCard.madeBy': { en: 'Made by the {card} card', beanie: 'made by the {card} card' },
  'todo.linkedCard.open': { en: 'Open the card', beanie: 'open the card' },
  'whoOwnsWhat.reminder.field': { en: 'Reminder', beanie: 'reminder' },
  'whoOwnsWhat.reminder.toggle': { en: 'Remind the Holder', beanie: 'remind the holder' },
  'whoOwnsWhat.reminder.togglePart': { en: 'Remind {name}', beanie: 'remind {name}' },
  'whoOwnsWhat.reminder.hintOff': {
    en: 'Off. Turn it on and {name} gets a repeating to-do with a nudge at the time you pick.',
    beanie: 'off. turn it on and {name} gets a repeating to-do with a nudge at the time you pick.',
  },
  'whoOwnsWhat.reminder.hintOn': {
    en: "Today that's {name}. It follows the card if it is re-dealt.",
    beanie: "today that's {name}. it follows the card if it is re-dealt.",
  },
  'whoOwnsWhat.reminder.hintNobody': {
    en: 'Nobody holds this yet. It starts reminding when someone does.',
    beanie: 'nobody holds this yet. it starts reminding when someone does.',
  },
  'whoOwnsWhat.reminder.none': {
    en: 'No reminder on this card.',
    beanie: 'no reminder on this card.',
  },
  'whoOwnsWhat.reminder.say': { en: 'What to Say', beanie: 'what to say' },
  'whoOwnsWhat.reminder.howOften': { en: 'How Often', beanie: 'how often' },
  'whoOwnsWhat.reminder.at': { en: 'At', beanie: 'at' },
  'whoOwnsWhat.reminder.goesOn': {
    en: '"{say}" goes on {name}\'s to-dos and nudges them at {time}.',
    beanie: '"{say}" goes on {name}\'s to-dos and nudges them at {time}.',
  },
  'whoOwnsWhat.reminder.goesOnAllDay': {
    en: '"{say}" goes on {name}\'s to-dos on the day.',
    beanie: '"{say}" goes on {name}\'s to-dos on the day.',
  },
  'whoOwnsWhat.reminder.partNone': { en: 'No reminder', beanie: 'no reminder' },
  'whoOwnsWhat.reminder.remindsHolder': {
    en: 'Reminds {name}: {cadence}',
    beanie: 'reminds {name}: {cadence}',
  },
  'whoOwnsWhat.reminder.perPartHint': {
    en: 'Each part has its own reminder, and it follows whoever holds that part.',
    beanie: 'each part has its own reminder, and it follows whoever holds that part.',
  },
  'whoOwnsWhat.reminder.editHint': {
    en: 'Edit the card to add one.',
    beanie: 'edit the card to add one.',
  },
  'whoOwnsWhat.reminder.change': { en: 'Change', beanie: 'change' },
  'whoOwnsWhat.reminder.openTodo': { en: 'Open the to-do', beanie: 'open the to-do' },
  'whoOwnsWhat.tile.reminderBadge': {
    en: 'This card has a reminder',
    beanie: 'this card has a reminder',
  },
  'todo.hint.drawerPrompt': {
    en: 'A helpful hint. Keep it as a to-do, or dismiss it.',
    beanie: 'a helpful hint. keep it as a to-do, or dismiss it.',
  },
  'todo.hint.title.birthdayPresent': {
    en: 'Plan a birthday present for {name} ({date})',
    beanie: 'plan a birthday present for {name} ({date})',
  },
  'todo.hint.title.birthdayPartyGift': {
    en: 'Get a present for {name} ({date})',
    beanie: 'get a present for {name} ({date})',
  },
  'todo.hint.title.celebrationGift': {
    en: 'Get a gift or card for {name} ({date})',
    beanie: 'get a gift or card for {name} ({date})',
  },
  'todo.hint.title.anniversaryPlan': {
    en: 'Plan something for {name} ({date})',
    beanie: 'plan something for {name} ({date})',
  },
  'todo.hint.title.tripPacking': {
    en: 'Start packing for {name} ({date})',
    beanie: 'start packing for {name} ({date})',
  },
  'todo.hint.title.tripDocuments': {
    en: 'Check passports and documents for {name} ({date})',
    beanie: 'check passports and documents for {name} ({date})',
  },
  // Occasions (#137): `{name}` is the occasion's display title, milestone included.
  'todo.hint.title.occasionHeadsUp': {
    en: '{name} is on {date}. Card, gift or a call?',
    beanie: '{name} is on {date}. card, gift or a call?',
  },
  'todo.hint.title.occasionHeadsUpRemembrance': {
    en: '{name} is on {date}. A good day to reach out.',
    beanie: '{name} is on {date}. a good day to reach out.',
  },
  'todo.hint.title.occasionMilestone': {
    en: '{name} is on {date}. A big one: plan something?',
    beanie: '{name} is on {date}. a big one: plan something?',
  },
  'todo.kind': { en: 'Track as', beanie: 'track as' },
  'todo.kind.todo': { en: 'To-do', beanie: 'to-do' },
  'todo.moveToSomeday': { en: 'Move to Someday', beanie: 'move to someday' },
  'todo.makeActive': { en: 'Make active', beanie: 'make active' },
  'todo.assignTo': { en: 'Assign to', beanie: 'assign to' },
  'todo.unassigned': { en: 'Unassigned', beanie: 'unassigned' },
  'todo.allBeans': { en: 'All Beans', beanie: 'all beanies' },
  'todo.selectDueDate': { en: 'Due Date', beanie: 'due date' },
  'todo.who': { en: 'Who', beanie: 'who' },
  'todo.assign': { en: 'Assign', beanie: 'assign' },
  'todo.dueDate': { en: 'Due date', beanie: 'due date' },
  'todo.dueTime': { en: 'Time', beanie: 'time' },
  'todo.description': { en: 'Description', beanie: 'description' },
  'todo.onCalendar': { en: 'On calendar', beanie: 'on calendar' },
  'todo.doneBy': { en: 'Done by', beanie: 'done by' },
  'todo.undo': { en: 'Undo', beanie: 'undo' },
  'todo.taskTitle': { en: 'To-do title', beanie: 'to-do title' },
  'todo.viewTask': { en: 'To-do Details', beanie: 'to-do details' },
  'todo.noDescription': { en: 'No description', beanie: 'no description' },
  'todo.links': { en: 'Links', beanie: 'links' },
  'todo.createdBy': { en: 'Created by', beanie: 'created by' },
  'todo.status': { en: 'Status', beanie: 'status' },
  'todo.status.open': { en: 'Open', beanie: 'open' },
  'todo.status.completed': { en: 'Completed', beanie: 'completed' },
  'todo.reopenTask': { en: 'Reopen To-do', beanie: 'reopen to-do' },
  'todo.noDueDate': { en: 'No due date', beanie: 'no due date' },
  'todo.noDateSet': { en: 'No date set', beanie: 'no date set' },
  'todo.addedToday': { en: 'Added today', beanie: 'added today' },
  'todo.addedYesterday': { en: 'Added yesterday', beanie: 'added yesterday' },
  'todo.addedDaysAgo': { en: 'Added {days} days ago', beanie: 'added {days} days ago' },
  'todo.sortLabel': { en: 'Sort:', beanie: 'sort:' },
  'todo.overdue': { en: 'Overdue', beanie: 'overdue!' },
  'todo.showingLabel': { en: 'Showing', beanie: 'showing' },
  'todo.filterEveryone': { en: 'Everyone', beanie: 'everyone' },
  'todo.filterGroupLabel': {
    en: 'Filter to-dos by member',
    beanie: 'filter to-dos by member',
  },

  // Beanie Lists (#33) — categorized family checklists
  'lists.title': { en: 'Beanie Lists', beanie: 'beanie lists' },
  'lists.welcomeSubtitle': {
    en: 'What are we tackling together?',
    beanie: 'what are we tackling together? 🌱',
  },
  'lists.newList': { en: 'New List', beanie: 'new list' },
  'lists.empty.title': { en: 'No lists yet', beanie: 'no lists yet' },
  'lists.empty.body': {
    en: 'Start your first family list to get organized.',
    beanie: 'start your first list and get your beans in a row!',
  },
  'lists.shelf.dueSoon': { en: 'Due soon', beanie: 'due soon' },
  'lists.shelf.completed': { en: 'Completed', beanie: 'completed' },
  'lists.filter.all': { en: 'All', beanie: 'all' },
  'lists.progress': { en: '{done}/{total}', beanie: '{done}/{total}' },
  // Categories (9)
  'lists.category.home': { en: 'Home & Household', beanie: 'home & household' },
  'lists.category.out': { en: 'Out & Errands', beanie: 'out & errands' },
  'lists.category.kids': { en: 'Kids & School', beanie: 'kids & school' },
  'lists.category.health': { en: 'Health & Safety', beanie: 'health & safety' },
  'lists.category.celebrations': {
    en: 'Celebrations & Traditions',
    beanie: 'celebrations & traditions',
  },
  'lists.category.people': { en: 'People We Love', beanie: 'people we love' },
  // Fallback shelf title for a list whose category this build doesn't know (a newer client's).
  'lists.category.other': { en: 'Other', beanie: 'other' },
  'lists.category.trips': { en: 'Trips & Packing', beanie: 'trips & packing' },
  'lists.category.projects': { en: 'Projects & Honey-dos', beanie: 'projects & honey-dos' },
  'lists.category.me': { en: 'Just for Me', beanie: 'just for me' },
  // Short category labels — used in filter chips + new-list pills (full names stay on tiles/meta)
  'lists.categoryShort.home': { en: 'Home', beanie: 'home' },
  'lists.categoryShort.out': { en: 'Out', beanie: 'out' },
  'lists.categoryShort.kids': { en: 'Kids', beanie: 'kids' },
  'lists.categoryShort.health': { en: 'Health', beanie: 'health' },
  'lists.categoryShort.celebrations': { en: 'Celebrate', beanie: 'celebrate' },
  'lists.categoryShort.people': { en: 'People', beanie: 'people' },
  'lists.categoryShort.trips': { en: 'Trips', beanie: 'trips' },
  'lists.categoryShort.projects': { en: 'Projects', beanie: 'projects' },
  'lists.categoryShort.me': { en: 'Just for Me', beanie: 'just for me' },
  // Status pills
  'lists.status.due': { en: 'Due {date}', beanie: 'due {date}' },
  'lists.status.overdue': { en: 'Overdue', beanie: 'overdue' },
  'lists.status.resets': { en: 'Resets {day}', beanie: 'resets {day}' },
  'lists.status.repeats.daily': { en: 'Repeats daily', beanie: 'repeats daily' },
  'lists.status.repeats.weekly': { en: 'Repeats weekly', beanie: 'repeats weekly' },
  'lists.status.repeats.monthly': { en: 'Repeats monthly', beanie: 'repeats monthly' },
  'lists.status.linked': { en: 'Linked', beanie: 'linked' },
  // Detail modal
  'lists.detail.title': { en: 'List', beanie: 'list' },
  'lists.detail.owner': { en: 'Owner', beanie: 'owner' },
  'lists.detail.addItem': { en: 'Add an item…', beanie: 'add an item…' },
  'lists.detail.itemPlaceholder': { en: 'What needs doing?', beanie: 'what needs doing?' },
  'lists.detail.dragHandle': { en: 'Drag to reorder', beanie: 'drag to reorder' },
  'lists.detail.editTitle': { en: 'Edit list name', beanie: 'edit list name' },
  'lists.detail.checkAll': { en: 'Tick all', beanie: 'tick all' },
  'lists.detail.uncheckAll': { en: 'Clear all ticks', beanie: 'clear all ticks' },
  'lists.detail.editItem': { en: 'Edit item', beanie: 'edit item' },
  'lists.detail.repeatsLabel': { en: 'Repeats?', beanie: 'repeats?' },
  'lists.detail.oneoff': { en: 'One-off', beanie: 'one-off' },
  'lists.detail.recurring': { en: 'Repeats', beanie: 'repeats' },
  'lists.detail.freq.daily': { en: 'Daily', beanie: 'daily' },
  'lists.detail.freq.weekly': { en: 'Weekly', beanie: 'weekly' },
  'lists.detail.freq.monthly': { en: 'Monthly', beanie: 'monthly' },
  'lists.detail.dueDateLabel': { en: 'Due date', beanie: 'due date' },
  // Who a list is for (#147): the drawer's people pill and the new-list sheet's row.
  'lists.detail.editPeople': {
    en: 'Change who this list is for',
    beanie: 'change who this list is for',
  },
  // Shared by every `ListPeoplePicker` host (lists, chores, starter sets), so it names no list.
  'lists.people.keepOne': {
    en: 'Pick at least one person.',
    beanie: 'pick at least one person.',
  },
  // When a list shows (#147): the page named in the show hints, and the Days Before note.
  'lists.show.page': { en: 'the Lists page', beanie: 'the lists page' },
  'lists.show.leadNotOnWall': {
    en: 'Shows early on the daily briefing and your widgets only. The Beanie Wall waits for each due date.',
    beanie:
      'shows early on the daily briefing and your widgets only. the beanie wall waits for each due date.',
  },
  'lists.detail.setDueDate': { en: 'Set a due date', beanie: 'set a due date' },
  'lists.detail.linkLabel': { en: 'Link', beanie: 'link' },
  'lists.detail.linkTrip': { en: 'Link to a trip', beanie: 'link to a trip' },
  'lists.detail.linkActivity': { en: 'Link to an activity', beanie: 'link to an activity' },
  'lists.detail.linkedToTrip': { en: 'On trip: {name}', beanie: 'on trip: {name}' },
  'lists.detail.linkedToActivity': { en: 'On activity: {name}', beanie: 'on activity: {name}' },
  'lists.detail.unlink': { en: 'Unlink', beanie: 'unlink' },
  'lists.detail.linkSearch': { en: 'Search…', beanie: 'search…' },
  'lists.detail.noMatches': { en: 'No matches', beanie: 'no matches' },
  'lists.detail.noUpcomingTrips': { en: 'No upcoming trips', beanie: 'no upcoming trips' },
  'lists.detail.noUpcomingActivities': {
    en: 'No upcoming activities',
    beanie: 'no upcoming activities',
  },
  // The Lists section on a trip or an activity (#114): start or attach a list linked to it.
  'linkedLists.section': { en: 'Lists', beanie: 'lists' },
  'linkedLists.newList': { en: '+ New List', beanie: '+ new list' },
  'linkedLists.fromTemplate': { en: 'From a Template', beanie: 'from a template' },
  'linkedLists.empty': { en: 'No lists yet', beanie: 'no lists yet' },
  // "Attach a List": the section's pill and the sheet's title.
  'linkedLists.attach': { en: 'Attach a List', beanie: 'attach a list' },
  'linkedLists.attachAction': { en: 'Attach', beanie: 'attach' },
  'linkedLists.attachEmpty': { en: 'No other lists to attach', beanie: 'no other lists to attach' },
  'linkedLists.attachNote': {
    en: 'Missing a list? One already on another trip or activity can be moved from its own Link row.',
    beanie:
      'missing a list? one already on another trip or activity can be moved from its own link row.',
  },
  // The badge on the template suggested for the activity's category (NewListSheet).
  'lists.new.suggested': { en: 'Suggested', beanie: 'suggested' },
  // Activity to-dos and lists (#114): the tag on an item linked to the whole of a repeating
  // activity, shown on every session.
  'activityLinks.everySession': { en: 'Every Session', beanie: 'every session' },
  // Embedded linked list card (rendered on a trip page or an activity drawer)
  'lists.embed.provenance': { en: 'Beanie list', beanie: 'beanie list' },
  'lists.embed.open': { en: 'Open list', beanie: 'open list' },
  'lists.embed.openShort': { en: 'Open', beanie: 'open' },
  'lists.embed.allDone': { en: 'All done', beanie: 'all done' },
  'lists.embed.empty': { en: 'No items yet', beanie: 'no items yet' },
  'lists.embed.more': { en: '+{count} more', beanie: '+{count} more' },
  'lists.detail.recurringHint': {
    en: 'Unchecks itself each cycle so you start fresh — no due date needed.',
    beanie: 'unchecks itself each cycle so you start fresh — no due date needed.',
  },
  'lists.detail.titlePlaceholder': { en: 'List name', beanie: 'list name' },
  'lists.detail.delete': { en: 'Delete List', beanie: 'delete list' },
  'lists.detail.deleteConfirm.title': { en: 'Delete this list?', beanie: 'delete this list?' },
  'lists.detail.deleteConfirm.message': {
    en: 'This removes the list and all its items for everyone.',
    beanie: 'this removes the whole list for everyone — sure?',
  },
  // New-list sheet
  'lists.new.title': { en: 'Start a New List', beanie: 'start a new list' },
  'lists.new.subtitle': {
    en: 'Pick a category, then a template — or start blank.',
    beanie: 'pick a category, then a template — or start fresh!',
  },
  'lists.new.categoryLabel': { en: 'Category', beanie: 'category' },
  'lists.new.whoLabel': { en: 'Who’s It For?', beanie: 'who’s it for?' },
  'lists.new.whoHint': {
    en: 'Starts with you. Pick more than one and the list shows for each of them.',
    beanie: 'starts with you. pick more than one and the list shows for each of them.',
  },
  'lists.new.templatesLabel': { en: 'Start from a Template', beanie: 'start from a template' },
  'lists.new.blank': { en: 'Start Blank List', beanie: 'start a blank list' },
  'lists.new.blankTitle': { en: 'My List', beanie: 'my list' },
  // The choreboard redirect (#146): chores always start on the choreboard, never as a list.
  'lists.new.choresRow': {
    en: 'Making a chores list for the kids?',
    beanie: 'making a chores list for the kids?',
  },
  'lists.new.choresHome': {
    en: 'Chores live on the choreboard',
    beanie: 'chores live on the choreboard',
  },
  'lists.new.choresTag': { en: 'On the Choreboard', beanie: 'on the choreboard' },
  'lists.new.choresBody': {
    en: 'Let’s set up {set} there for {names}, so all their chores are in one place.',
    beanie: 'let’s set up {set} there for {names}, so all their chores are in one place.',
  },
  'lists.new.choresBodyNoPeople': {
    en: 'Let’s set up {set} there, so all the chores are in one place.',
    beanie: 'let’s set up {set} there, so all the chores are in one place.',
  },
  'lists.new.choresAskGrownUp': {
    en: 'Ask a grown-up to set up chores on the choreboard.',
    beanie: 'ask a grown-up to set up chores on the choreboard.',
  },
  'lists.new.choresGo': { en: 'Go to the Choreboard', beanie: 'go to the choreboard' },
  'lists.new.choresStay': { en: 'Stay Here', beanie: 'stay here' },

  // Copy a list to one or several beans (#91).
  'lists.copy.title': { en: 'Copy List', beanie: 'copy list' },
  'lists.copy.nameLabel': { en: 'Name the Copies', beanie: 'name the copies' },
  'lists.copy.namePlaceholder': { en: "{bean}'s list", beanie: "{bean}'s list" },
  'lists.copy.titleDefault': { en: "{bean}'s {list}", beanie: "{bean}'s {list}" },
  'lists.copy.nameHint': {
    en: '{bean} becomes each bean’s name. Remove it to give every copy the same name.',
    beanie: '{bean} becomes each bean’s name. remove it to give every copy the same name.',
  },
  'lists.copy.beansLabel': { en: 'Make a Copy For', beanie: 'make a copy for' },
  'lists.copy.notLinked': {
    en: 'Copies aren’t linked, so changes made later won’t carry across.',
    beanie: 'copies aren’t linked, so changes made later won’t carry across.',
  },
  'lists.copy.createOne': { en: 'Create Copy', beanie: 'create copy' },
  'lists.copy.createOther': { en: 'Create {count} Copies', beanie: 'create {count} copies' },
  'lists.copy.doneOne': { en: 'Copied.', beanie: 'copied.' },
  'lists.copy.doneOther': { en: '{count} copies made.', beanie: '{count} copies made.' },
  'lists.copy.unknownMember': {
    en: 'One of the beans you picked is no longer in your family, so nothing was copied. Close this and try again.',
    beanie:
      'one of the beans you picked is no longer in your family, so nothing was copied. close this and try again.',
  },
  'lists.copy.verifyFailed': {
    en: 'The copies were made, but beanies cannot see them yet. Reload before trying again, so you don’t end up with two of each.',
    beanie:
      'the copies were made, but beanies cannot see them yet. reload before trying again, so you don’t end up with two of each.',
  },
  'lists.tile.openFor': { en: '{list}, {name}’s list', beanie: '{list}, {name}’s list' },
  'lists.copy.sourceGone': {
    en: 'That list is no longer here, so there was nothing to copy.',
    beanie: 'that list is no longer here, so there was nothing to copy.',
  },
  'lists.detail.deleteFailed': {
    en: 'That list couldn’t be deleted. Try again.',
    beanie: 'that list couldn’t be deleted. try again.',
  },
  // Templates (name + desc × 6)
  'lists.template.grocery.name': { en: 'Grocery list', beanie: 'grocery list' },
  'lists.template.grocery.desc': { en: 'Weekly · auto-resets', beanie: 'weekly · auto-resets' },
  'lists.template.vacationPacking.name': { en: 'Vacation packing', beanie: 'vacation packing' },
  'lists.template.vacationPacking.desc': {
    en: 'Link it to a trip',
    beanie: 'link it to a trip',
  },
  'lists.template.honeydo.name': { en: 'Honey-do list', beanie: 'honey-do list' },
  'lists.template.honeydo.desc': { en: 'For your partner', beanie: 'for your partner' },
  'lists.template.kidsChores.name': { en: "Kids' chores", beanie: "kids' chores" },
  'lists.template.kidsChores.desc': { en: 'Daily reset', beanie: 'daily reset' },
  'lists.template.beforeSchool.name': { en: 'Before-school', beanie: 'before-school' },
  'lists.template.beforeSchool.desc': { en: 'Daily checklist', beanie: 'daily checklist' },
  'lists.template.partyPrep.name': { en: 'Party prep', beanie: 'party prep' },
  'lists.template.partyPrep.desc': { en: 'One-off · pick a date', beanie: 'one-off · pick a date' },
  // Quick-Add (under the quickAdd.* namespace, per the quick-add invariant) + celebration
  'quickAdd.list.label': { en: 'New list', beanie: 'new list' },
  'quickAdd.list.hint': {
    en: 'Start a categorized family checklist',
    beanie: 'start a family checklist',
  },
  'lists.celebrate': { en: 'List complete! 🎉', beanie: 'all done — every bean counts! 🎉' },
  // Daily briefing (whole lists, never items) — owner / for-child / unassigned × due-state
  'lists.briefing.owner.today': {
    en: 'Your list “{list}” is due today',
    beanie: 'your list “{list}” is due today',
  },
  'lists.briefing.owner.overdue': {
    en: 'Your list “{list}” is overdue ({date})',
    beanie: 'your list “{list}” is overdue ({date})',
  },
  'lists.briefing.owner.noDue': {
    en: 'Your list “{list}” has {remaining} left',
    beanie: 'your list “{list}” has {remaining} left',
  },
  'lists.briefing.forChild.today': {
    en: '{children}’s list “{list}” is due today',
    beanie: '{children}’s list “{list}” is due today',
  },
  'lists.briefing.forChild.overdue': {
    en: '{children}’s list “{list}” is overdue ({date})',
    beanie: '{children}’s list “{list}” is overdue ({date})',
  },
  'lists.briefing.forChild.noDue': {
    en: '{children}’s list “{list}” has {remaining} left',
    beanie: '{children}’s list “{list}” has {remaining} left',
  },
  'lists.briefing.unassigned.today': {
    en: 'Family list “{list}” is due today',
    beanie: 'family list “{list}” is due today',
  },
  'lists.briefing.unassigned.overdue': {
    en: 'Family list “{list}” is overdue ({date})',
    beanie: 'family list “{list}” is overdue ({date})',
  },
  'lists.briefing.unassigned.noDue': {
    en: 'Family list “{list}” has {remaining} left',
    beanie: 'family list “{list}” has {remaining} left',
  },
  // A list shown early by its show rule ("Show From", Days Before, Every Day)
  'lists.briefing.owner.upcoming': {
    en: 'Coming up: your list “{list}”, due {date}',
    beanie: 'coming up: your list “{list}”, due {date}',
  },
  'lists.briefing.forChild.upcoming': {
    en: '{children}’s list “{list}”, due {date}',
    beanie: '{children}’s list “{list}”, due {date}',
  },
  'lists.briefing.unassigned.upcoming': {
    en: 'Family list “{list}”, due {date}',
    beanie: 'family list “{list}”, due {date}',
  },
  // Derived "list completed" notification
  'lists.notif.finishedBy': { en: 'Finished by {finisher}', beanie: 'finished by {finisher}' },

  'confirm.deleteTodoTitle': { en: 'Delete To-do', beanie: 'remove to-do' },
  'confirm.deleteLocalFamilyTitle': {
    en: 'Delete Local Family Data',
    beanie: 'delete local family data',
  },
  'confirm.deleteLocalFamily': {
    en: 'This will permanently remove all data, passkeys, and settings for this family from this device. The original file is not affected. This cannot be undone.',
    beanie:
      'this will permanently remove all data, passkeys, and settings for this family from this device. the original file is not affected. this cannot be undone.',
  },

  // Celebrations
  'celebration.setupComplete': {
    en: 'Setup complete — ready to start counting!',
    beanie: 'setup complete — ready to start counting your beans!',
  },
  'celebration.firstAccount': {
    en: 'Your first account is set up!',
    beanie: 'nice! your first bean is planted!',
  },
  'celebration.firstTransaction': {
    en: 'Every transaction counts!',
    beanie: 'yes! every beanie counts!',
  },
  'celebration.goalReached': {
    en: 'Task complete! Well done!',
    beanie: 'task complete! the beanies are proud!',
  },
  // ── file delivery ───────────────────────────────────────────────────────
  // The shared failure copy for every export, share and download. One block, so
  // it does not get scattered the way per-feature error copy has been before.
  'fileDelivery.failed': { en: "That file didn't save", beanie: "that file didn't save" },
  'fileDelivery.failedHelp': {
    en: 'Nothing was saved to your device. Check you have space free, then try again.',
    beanie: 'nothing was saved to your device. check you have space free, then try again.',
  },

  // ── beanie wall ─────────────────────────────────────────────────────────
  // One contiguous block: uiStrings.ts is ~9.6k lines and a feature's copy
  // scattered through it is unfindable. Keep new wall copy HERE.
  'wall.name': { en: 'Beanie Wall', beanie: 'beanie wall' },
  // ⚠️ "wider" was wrong: the gate tests BOTH axes, and on the 8" tablet that
  // prompted #96 it was the short side (the height, in landscape) that failed.
  // It also told someone standing at a tablet to go and find a tablet. This is
  // a device surface, so the `beanie` value keeps the real nouns and only drops
  // case — see the beanie-mode floor in CLAUDE.md.
  'wall.tooNarrow.title': {
    en: 'This screen is too small for the wall',
    beanie: 'this screen is too small for the wall',
  },
  'wall.tooNarrow.body': {
    en: 'The beanie wall is built to be read from across the room, so it needs room on both sides of the screen, not just width. It works on a tablet either way up. On a phone, or in a small window, there is not enough room to show the week.',
    beanie:
      'the beanie wall is built to be read from across the room, so it needs room on both sides of the screen, not just width. it works on a tablet either way up. on a phone, or in a small window, there is not enough room to show the week.',
  },
  'wall.tooNarrow.back': { en: 'Take Me Back', beanie: 'take me back' },
  'wall.view.days': { en: 'The week', beanie: 'the week' },
  'wall.view.lanes': { en: 'Each bean', beanie: 'each bean' },
  'wall.view.today': { en: 'Today', beanie: 'today' },
  'wall.view.jobs': { en: 'The chore board', beanie: 'the chore board' },
  'wall.jobsBoard.title': { en: 'The chore board', beanie: 'the chore board' },
  'wall.jobsBoard.back': { en: 'Back to {view}', beanie: 'back to {view}' },
  'wall.jobsBoard.progress': {
    en: '{done} of {total} done today',
    beanie: '{done} of {total} done today',
  },
  'wall.jobs.heading': { en: 'To-Dos', beanie: 'to-dos' },
  'wall.chores.heading': { en: 'Chores', beanie: 'chores' },
  'wall.sheet.todos': { en: 'Family To-Dos', beanie: 'family to-dos' },
  'wall.sheet.noTodos': { en: 'Nothing due today', beanie: 'nothing due today 🫘' },
  'wall.doneAt': { en: 'Done {time}', beanie: 'done {time}' },
  'wall.jobs.none': { en: 'Nothing today', beanie: 'free as a bean 🫘' },
  'wall.jobs.allDone': { en: 'All done!', beanie: 'all done!' },
  'wall.sharedLists': { en: 'Beanie Lists', beanie: 'beanie lists' },
  'wall.day.nothingOn': { en: 'Nothing on', beanie: 'nothing on 🫘' },
  'wall.tonight': { en: 'Tonight', beanie: 'tonight' },
  'wall.trip': { en: 'The trip', beanie: 'the trip' },
  'wall.trip.booked': { en: '{booked} of {total} booked', beanie: '{booked} of {total} booked' },
  'wall.trip.allBooked': { en: 'All booked', beanie: 'all booked' },
  'wall.trip.more': { en: '+{count} more', beanie: '+{count} more' },
  'wall.trip.switcher': { en: 'Upcoming Trips', beanie: 'upcoming trips' },
  'wall.trip.unbookedLeg': { en: 'Not booked', beanie: 'not booked' },
  'wall.trip.gaps.one': {
    en: '{count} night without a bed',
    beanie: '{count} night without a bed',
  },
  'wall.trip.gaps.other': {
    en: '{count} nights without a bed',
    beanie: '{count} nights without a bed',
  },
  'wall.lock.locked': { en: 'The wall is locked', beanie: 'the wall is locked' },
  'wall.lock.unlock': { en: 'Unlock editing', beanie: 'unlock editing' },
  'wall.lock.relock': { en: 'Lock the wall again', beanie: 'lock the wall again' },
  'wall.lock.nightNow': { en: 'Start night mode now', beanie: 'start night mode now' },
  'wall.lock.leave': { en: 'Leave the beanie wall', beanie: 'leave the beanie wall' },
  'wall.lock.unlocked': { en: 'Editing unlocked', beanie: 'editing unlocked' },
  'wall.exiting': { en: 'Leaving the wall…', beanie: 'leaving the wall…' },
  'wall.night.wake': { en: 'Touch to wake the wall', beanie: 'touch to wake the wall' },
  'wall.night.tomorrow.one': {
    en: '{count} thing on tomorrow',
    beanie: '{count} thing on tomorrow',
  },
  'wall.night.tomorrow.other': {
    en: '{count} things on tomorrow',
    beanie: '{count} things on tomorrow',
  },
  'wall.header.weekOf': { en: 'Week of {date}', beanie: 'week of {date}' },
  'wall.header.things.none': { en: 'Nothing on today', beanie: 'nothing on today' },
  'wall.header.things.one': { en: '{count} thing on today', beanie: '{count} thing on today' },
  'wall.header.things.other': { en: '{count} things on today', beanie: '{count} things on today' },
  'wall.card.chores': { en: 'Chores', beanie: 'chores' },
  'wall.card.choresProgress': {
    en: '{done} of {total} done · tap for the board',
    beanie: '{done} of {total} done · tap for the board',
  },
  'wall.card.todos': { en: 'Family To-Dos', beanie: 'family to-dos' },
  // The Lists board's to-dos card, under its title: what the card holds.
  'wall.todos.dueNow': { en: 'Late or due today', beanie: 'late or due today' },
  'wall.card.todosProgress': {
    en: '{done} of {total} done today',
    beanie: '{done} of {total} done today',
  },
  'wall.card.more': { en: '+{count} more', beanie: '+{count} more' },
  // The to-do card with nothing due today but open to-dos coming up or undated.
  'wall.card.todosNoneDue': {
    en: 'Nothing due today · {count} open',
    beanie: 'nothing due today · {count} open',
  },
  'wall.card.todosOpen': { en: '{count} open', beanie: '{count} open' },
  'wall.card.cooking': { en: '{name} is cooking', beanie: '{name} is cooking' },
  'wall.list.repeats': { en: 'Repeats', beanie: 'repeats' },
  'wall.list.ownerList': { en: "{name}'s list", beanie: "{name}'s list" },
  'wall.list.progress': { en: '{done} of {total} done', beanie: '{done} of {total} done' },
  'wall.lane.today': { en: '{count} today', beanie: '{count} today' },
  'wall.lane.tomorrow': { en: '{count} tomorrow', beanie: '{count} tomorrow' },
  // Used when the wall is browsing a day that is not today, where "{count} today"
  // would be a plain lie. `{day}` is a short weekday name.
  'wall.lane.onDay': { en: '{count} on {day}', beanie: '{count} on {day}' },
  // A wall board with nothing on it today, named for what THAT board shows: the chore lanes
  // (and the gate-off chore board) say chores, the Lists board says lists.
  // ⚠️ Scoped deliberately. It was "All clear", which is a claim about a whole person, and
  // each board only knows its own kind of job, so a bean with to-dos still due was being
  // publicly called clear.
  'wall.jobs.allClear': { en: 'No chores today', beanie: 'no chores today' },
  'wall.lists.allClear': { en: 'No lists today', beanie: 'no lists today' },
  'lists.cycle.archiveFailed': {
    en: 'Couldn’t save this list’s history. It’ll try again next time you open the app.',
    beanie: 'couldn’t save this list’s history. it’ll try again next time you open beanies.',
  },
  'lists.history.retention': { en: 'Kept for 3 months', beanie: 'kept for 3 months' },
  'lists.history.title': { en: 'Repeating list history', beanie: 'repeating list history' },
  'lists.completed.thisWeek': { en: 'This week', beanie: 'this week' },
  'lists.completed.lastWeek': { en: 'Last week', beanie: 'last week' },
  'lists.completed.earlier': { en: 'Earlier', beanie: 'earlier' },
  'wall.today.today': { en: 'Today', beanie: 'today' },
  'wall.today.backToToday': { en: 'Back to today', beanie: 'back to today' },
  // ── the time grid (the concertina axis) ──────────────────────────────
  'wall.grid.quietUntil': { en: 'Quiet until {time}', beanie: 'quiet until {time}' },
  'wall.grid.allDay': { en: 'All day', beanie: 'all day' },
  'wall.grid.everyone': { en: 'Everyone', beanie: 'everyone' },
  // Deliberately NOT `wall.today.now` ('Happening now'): the block marker has
  // room for one word and the today-view heading has room for two, so sharing
  // one key would degrade whichever surface lost the argument.
  'wall.grid.runningNow': { en: 'Now', beanie: 'now' },
  'wall.grid.nowAt': { en: 'Now {time}', beanie: 'now {time}' },
  'wall.grid.fallback': {
    en: 'Showing a simple list — the time grid could not be drawn',
    beanie: 'showing a simple list — the time grid could not be drawn 🫘',
  },
  'wall.filter.everyone': { en: 'Everyone', beanie: 'everyone' },
  'wall.sheet.activity': { en: 'Activity', beanie: 'the activity' },
  'wall.sheet.meals': { en: "Today's meals", beanie: "today's meals" },
  'wall.sheet.noMeals': { en: 'Nothing planned', beanie: 'nothing planned yet 🫘' },
  'wall.unlock.title': { en: "Enter {name}'s PIN", beanie: "enter {name}'s PIN" },
  'wall.unlock.anyGrownUp': { en: "Enter a grown-up's PIN", beanie: "enter a grown-up's pin" },
  'wall.unlock.leaveHint': {
    en: 'Leaving reopens the app as you, so this one has to be your own PIN.',
    beanie: 'leaving reopens the app as you, so this one has to be your own pin.',
  },
  'wall.unlock.tooMany': {
    en: 'Too many tries — wait {seconds}s',
    beanie: 'too many tries — wait {seconds}s',
  },
  'wall.unlock.failed': {
    en: "That didn't work — try again",
    beanie: "that didn't work — try again",
  },
  'wall.leave.busy': {
    en: 'Still saving. Give it a moment, then try leaving again.',
    beanie: 'still saving. give it a moment, then try leaving again.',
  },
  'wall.cheer.1': { en: 'Nice one!', beanie: 'nice one!' },
  'wall.cheer.2': { en: 'Boom 💥', beanie: 'boom 💥' },
  'wall.cheer.3': { en: 'Get in!', beanie: 'get in!' },
  'wall.cheer.4': { en: 'Look at you go', beanie: 'look at you go' },
  'wall.cheer.5': { en: 'One down!', beanie: 'one down!' },
  'wall.status.saved': { en: 'Saved {when}', beanie: 'saved {when}' },
  'wall.status.offline': {
    en: 'Offline — showing last known',
    beanie: 'offline — showing last known',
  },
  'wall.status.stale': { en: 'Last updated {when}', beanie: 'last updated {when}' },
  'wall.status.blocked': {
    en: "Can't reach your family file",
    beanie: "can't reach your family file",
  },
  // A lineage block is NOT a reachability failure — the file was read perfectly
  // well and then declined. "Can't reach your family file" sends the family to
  // check their wifi for a problem no network will ever fix.
  'wall.status.needsAttention': {
    en: 'Your family file needs attention',
    beanie: 'your family file needs attention',
  },
  'wall.jobFailed.title': { en: "That didn't save", beanie: "that didn't save" },
  'wall.jobFailed.message': {
    en: 'It may have been changed on another device. The wall will catch up on the next sync.',
    beanie: 'it may have been changed on another device. the wall will catch up on the next sync.',
  },
  'wall.addFailed.title': { en: "That didn't get added", beanie: "that didn't get added" },
  'wall.addFailed.message': {
    en: 'The list may have changed on another device. Try again in a moment.',
    beanie: 'the list may have changed on another device. try again in a moment.',
  },
  'wall.hero.when': { en: 'When', beanie: 'when' },
  'wall.orphanLists': { en: 'Other lists', beanie: 'other lists' },
  'wall.todo.overdue': { en: 'Late', beanie: 'late' },
  'wall.todo.today': { en: 'Today', beanie: 'today' },
  'wall.todo.upcoming': { en: 'Coming up', beanie: 'coming up' },
  'wall.todo.undated': { en: 'No date', beanie: 'no date' },
  'wall.todo.anyone': { en: 'Anyone', beanie: 'anyone' },
  // Chips on drawer rows. Two or more days only: one day late reads "Yesterday" (`date.yesterday`).
  'wall.todo.daysLate': { en: '{n} days late', beanie: '{n} days late' },
  'wall.todo.byTime': { en: 'By {time}', beanie: 'by {time}' },
  'wall.notes': { en: 'Notes', beanie: 'notes' },
  'wall.card.choresAndLists': { en: 'Chores & Lists', beanie: 'chores & lists' },
  // The choreboard on the wall (#146, gate on): the chore lanes view, its cards and lane copy.
  'wall.view.chores': {
    en: 'Chores',
    beanie: 'chores',
  },
  'wall.view.lists': {
    en: 'Lists',
    beanie: 'lists',
  },
  'wall.card.lists': {
    en: 'Lists',
    beanie: 'lists',
  },
  'wall.chores.progress.morning.one': {
    en: '{done} of {total} morning chore done',
    beanie: '{done} of {total} morning chore done',
  },
  'wall.chores.progress.morning.other': {
    en: '{done} of {total} morning chores done',
    beanie: '{done} of {total} morning chores done',
  },
  'wall.chores.progress.afternoon.one': {
    en: '{done} of {total} afternoon chore done',
    beanie: '{done} of {total} afternoon chore done',
  },
  'wall.chores.progress.afternoon.other': {
    en: '{done} of {total} afternoon chores done',
    beanie: '{done} of {total} afternoon chores done',
  },
  'wall.chores.progress.evening.one': {
    en: '{done} of {total} evening chore done',
    beanie: '{done} of {total} evening chore done',
  },
  'wall.chores.progress.evening.other': {
    en: '{done} of {total} evening chores done',
    beanie: '{done} of {total} evening chores done',
  },
  'wall.chores.progress.today.one': {
    en: '{done} of {total} chore done today',
    beanie: '{done} of {total} chore done today',
  },
  'wall.chores.progress.today.other': {
    en: '{done} of {total} chores done today',
    beanie: '{done} of {total} chores done today',
  },
  'wall.chores.lane.progress.morning': {
    en: '{done} of {total} this morning',
    beanie: '{done} of {total} this morning',
  },
  'wall.chores.lane.progress.afternoon': {
    en: '{done} of {total} this afternoon',
    beanie: '{done} of {total} this afternoon',
  },
  'wall.chores.lane.progress.evening': {
    en: '{done} of {total} this evening',
    beanie: '{done} of {total} this evening',
  },
  'wall.chores.lane.allDone': {
    en: '{block} all done',
    beanie: '{block} all done',
  },
  'wall.chores.lane.doneRule': {
    en: 'Done',
    beanie: 'done',
  },
  'wall.chores.lane.nothing.morning': {
    en: 'Nothing this morning',
    beanie: 'nothing this morning',
  },
  'wall.chores.lane.nothing.afternoon': {
    en: 'Nothing this afternoon',
    beanie: 'nothing this afternoon',
  },
  'wall.chores.lane.nothing.evening': {
    en: 'Nothing this evening',
    beanie: 'nothing this evening',
  },
  'wall.chores.lane.clear': {
    en: 'All clear for now',
    beanie: 'all clear for now',
  },
  'wall.chores.add.morning': {
    en: 'Add a morning chore',
    beanie: 'add a morning chore',
  },
  'wall.chores.add.afternoon': {
    en: 'Add an afternoon chore',
    beanie: 'add an afternoon chore',
  },
  'wall.chores.add.evening': {
    en: 'Add an evening chore',
    beanie: 'add an evening chore',
  },
  'wall.meals.slot.breakfast': { en: 'Breakfast', beanie: 'breakfast' },
  'wall.meals.slot.lunch': { en: 'Lunch', beanie: 'lunch' },
  'wall.meals.slot.dinner': { en: 'Dinner', beanie: 'dinner' },
  'wall.meals.slot.snack': { en: 'Snack', beanie: 'snack' },
  'wall.todoAddFailed.message': {
    en: 'That to-do was not saved. Try again in a moment.',
    beanie: 'that to-do was not saved. try again in a moment.',
  },
  // Removing a row is a DESTRUCTIVE action, so the `beanie` values keep the real
  // nouns (item, device) and only drop case. A reader who does not know the joke
  // must not be able to act wrongly here. See CLAUDE.md, beanie-mode floor.
  'wall.removeFailed.title': { en: "That didn't get removed", beanie: "that didn't get removed" },
  'wall.removeFailed.message': {
    en: 'It may have already been removed on another device. The wall will catch up on the next sync.',
    beanie:
      'it may have already been removed on another device. the wall will catch up on the next sync.',
  },
  'wall.undoFailed.title': { en: "That didn't come back", beanie: "that didn't come back" },
  'wall.undoFailed.message': {
    en: 'The item could not be restored. Add it again, or open the list in the app.',
    beanie: 'the item could not be restored. add it again, or open the list in the app.',
  },
  'wall.job.removed': { en: 'Removed "{title}"', beanie: 'removed "{title}"' },
  'wall.job.undo': { en: 'Undo', beanie: 'undo' },
  'wall.job.rename': { en: 'Rename', beanie: 'rename' },
  'wall.job.renamePlaceholder': { en: 'What should it say?', beanie: 'what should it say?' },
  'wall.list.addItem': { en: 'Add an item', beanie: 'add an item' },
  'wall.todo.add': { en: 'Add a to-do', beanie: 'add a to-do' },
  'wall.setup.title': { en: 'Beanie Wall', beanie: 'beanie wall' },
  'wall.setup.description': {
    en: "Turn a spare tablet into the family wall display: the week at a glance and everyone's jobs, ready to tap.",
    beanie:
      "turn a spare tablet into the family wall display: the week at a glance and everyone's jobs, ready to tap.",
  },
  // The card's device checklist. These tell a parent what to change on a real
  // device, so the beanie values keep the real nouns ("device", "settings",
  // "screen") and only drop case. Enforced by `uiStrings.test.ts`.
  'wall.setup.tips.lead': {
    en: 'Before you hang it up, three things on the device:',
    beanie: 'before you hang it up, three things on the device:',
  },
  // ⚠️ Neither line may say "this device". The card is usually opened ON the
  // wall tablet, but not always: a parent may be reading Settings on their phone
  // about an iPad in the other room. The platform half of the checklist survives
  // that (an iPhone and an iPad both say "Guided Access"), but wake-lock support
  // is a fact about the CURRENT browser, so any sentence pointing at "this
  // device" is wrong for exactly the reader who most needs it right.
  'wall.setup.tips.screenBacked': {
    en: 'Set the screen to never lock, so the wall stays on between taps',
    beanie: 'set the screen to never lock, so the wall stays on between taps',
  },
  'wall.setup.tips.screenOnly': {
    en: 'Set the screen to never lock. Some tablets, older iPads especially, stay on no other way',
    beanie:
      'set the screen to never lock. some tablets, older iPads especially, stay on no other way',
  },
  'wall.setup.tips.guidedAccess': {
    en: 'Turn on Guided Access, so a tap cannot wander off into another app',
    beanie: 'turn on Guided Access, so a tap cannot wander off into another app',
  },
  'wall.setup.tips.screenPinning': {
    en: 'Turn on screen pinning, so a tap cannot wander off into another app',
    beanie: 'turn on screen pinning, so a tap cannot wander off into another app',
  },
  'wall.setup.tips.lockGeneric': {
    en: 'Lock the device to this app, so a tap cannot wander off into another one',
    beanie: 'lock the device to this app, so a tap cannot wander off into another one',
  },
  'wall.setup.tips.power': {
    en: 'Hang it within reach of a socket',
    beanie: 'hang it within reach of a socket',
  },
  'wall.setup.help.link': {
    en: 'How to set your device up for the wall',
    beanie: 'how to set your device up for the wall',
  },
  'wall.settings.title': { en: 'Beanie Wall Settings', beanie: 'beanie wall settings' },
  'wall.settings.nightSection': { en: 'Night Mode', beanie: 'night mode' },
  'wall.sleep.auto': { en: 'Night Mode on Its Own', beanie: 'night mode on its own' },
  'wall.sleep.autoHint': {
    en: 'During night hours, the wall dims to its night clock once nobody has touched it for a while, and wakes again when night hours end.',
    beanie:
      'during night hours, the wall dims to its night clock once nobody has touched it for a while, and wakes again when night hours end.',
  },
  'wall.sleep.starts': { en: 'Night Starts', beanie: 'night starts' },
  'wall.sleep.ends': { en: 'Night Ends', beanie: 'night ends' },
  'wall.sleep.idle': { en: 'After Nobody Touches It For', beanie: 'after nobody touches it for' },
  'wall.sleep.idle.minutes': { en: '{n} minutes', beanie: '{n} minutes' },
  'wall.sleep.idle.hour': { en: '1 hour', beanie: '1 hour' },
  'settings.wall.memories.section': { en: 'Family Memories', beanie: 'family memories' },
  'settings.wall.memories.viewer': { en: 'Scrapbook on the Wall', beanie: 'scrapbook on the wall' },
  'settings.wall.memories.viewerHint': {
    en: 'A tap on a face opens the family scrapbook.',
    beanie: 'a tap on a face opens the family scrapbook.',
  },
  'settings.wall.memories.show': { en: 'What to Show', beanie: 'what to show' },
  'settings.wall.memories.type.milestone': {
    en: 'Photos and Milestones',
    beanie: 'photos and milestones',
  },
  'settings.wall.memories.type.favorite': { en: 'Favorites', beanie: 'favorites' },
  'settings.wall.memories.type.saying': { en: 'Sayings', beanie: 'sayings' },
  'settings.wall.memories.type.note': { en: 'Notes', beanie: 'notes' },
  'settings.wall.memories.slideshow': { en: 'Sleep Slideshow', beanie: 'sleep slideshow' },
  'settings.wall.memories.slideshow.off': { en: 'Off', beanie: 'off' },
  'settings.wall.memories.slideshow.around': { en: 'Around the Clock', beanie: 'around the clock' },
  'settings.wall.memories.slideshow.full': { en: 'Full Screen', beanie: 'full screen' },
  'settings.wall.memories.brightness': { en: 'Brightness', beanie: 'brightness' },
  'settings.wall.memories.brightness.dim': { en: 'Dim', beanie: 'dim' },
  'settings.wall.memories.brightness.medium': { en: 'Medium', beanie: 'medium' },
  'settings.wall.memories.brightness.bright': { en: 'Bright', beanie: 'bright' },
  'settings.wall.memories.speed': { en: 'Speed', beanie: 'speed' },
  'settings.wall.memories.speed.slow': { en: 'Slow', beanie: 'slow' },
  'settings.wall.memories.speed.medium': { en: 'Medium', beanie: 'medium' },
  'settings.wall.memories.speed.fast': { en: 'Fast', beanie: 'fast' },
  'settings.wall.memories.hint': {
    en: 'psst: tap the scrapbook in the bottom right of the wall to open it',
    beanie: 'psst: tap the scrapbook in the bottom right of the wall to open it',
  },
  'wall.memories.title': { en: 'Our Family Scrapbook', beanie: 'our family scrapbook' },
  'wall.memories.titleFor': { en: "{name}'s Moments", beanie: "{name}'s moments" },
  'wall.memories.openFor': {
    en: '{name}: open the family scrapbook',
    beanie: '{name}: open the family scrapbook',
  },
  // The footer's picture button: no word on screen, so this is its only name.
  'wall.memories.open': {
    en: 'Open the family scrapbook',
    beanie: 'open the family scrapbook',
  },
  'wall.memories.empty.typesOff': {
    en: 'Nothing to show here yet. Turn on a kind of memory in the wall settings.',
    beanie: 'nothing to show here yet. turn on a kind of memory in the wall settings.',
  },
  'wall.memories.empty.noEntries': {
    en: 'No memories here yet. Add milestones, sayings, favorites and notes in the Scrapbook.',
    beanie: 'no memories here yet. add milestones, sayings, favorites and notes in the scrapbook.',
  },
  // The Scrapbook page's photo viewer (#154): the way to the bean's page the photo tap used to be.
  'scrapbook.photo.beanPage': { en: "Open {name}'s Page", beanie: "open {name}'s page" },
  'wall.sleep.deviceOnly': {
    en: 'These wall settings apply to this device only.',
    beanie: 'these wall settings apply to this device only.',
  },
  'wall.setup.start': { en: 'Start the wall', beanie: 'start the wall' },
  'wall.setup.setPinAndStart': { en: 'Set a PIN and start', beanie: 'set a pin and start' },
  'wall.setup.needsPin.title': { en: 'Set a PIN first', beanie: 'set a PIN first' },
  'wall.setup.needsPin.message': {
    en: 'Leaving the wall asks for your PIN, so you need one before you start. Set it up in Account.',
    beanie:
      'leaving the wall asks for your PIN, so you need one before you start. set it up in account.',
  },
  // ── Plans and read-only (#95) ─────────────────────────────────────────────
  // Money and the family's data are at stake, so `plan.` and `readOnly.` are important
  // surfaces (uiStrings.test.ts): beanie values keep the real nouns and only drop case.
  // NATIVE copy carries no link, URL, price or purchase verb (Apple 3.1.3(f), Google Play).
  // `readOnly.native.*` is greg's final wording, verbatim, hyphen included.
  'plan.title': { en: 'Your beanies Plan', beanie: 'your beanies plan' },
  'plan.pill.beta': { en: 'Beta', beanie: 'beta' },
  'plan.pill.trial': { en: 'Trial', beanie: 'trial' },
  'plan.pill.active': { en: 'Active', beanie: 'active' },
  'plan.pill.readOnly': { en: 'Read-only', beanie: 'read-only' },
  'plan.beta.body': {
    en: "You're on the beta, so everything is free for now.",
    beanie: "you're on the beta, so everything is free for now.",
  },
  'plan.trial.meterLabel': { en: 'Trial progress', beanie: 'trial progress' },
  'plan.trial.day': { en: 'Day {day} of {total}.', beanie: 'day {day} of {total}.' },
  'plan.trial.endsNative': {
    en: 'Everything is included until {dateTime}, then beanies.family goes read-only until a plan is chosen.',
    beanie:
      'everything is included until {dateTime}, then beanies.family goes read-only until a plan is chosen.',
  },
  // Native only (trial, beta and active cards): where the plan can be seen and changed. No
  // link, no price, no purchase verb (App Review); the read-only state has its own line.
  'plan.native.manageOnWeb': {
    en: 'Your plan can be viewed and managed on the beanies.family website.',
    beanie: 'your plan can be viewed and managed on the beanies.family website.',
  },
  'plan.trial.endsWeb': {
    en: 'Everything is included until {dateTime}. After that, beanies.family is read-only until a plan is chosen. Nothing is charged unless you start a plan.',
    beanie:
      'everything is included until {dateTime}. after that, beanies.family is read-only until a plan is chosen. nothing is charged unless you start a plan.',
  },
  'plan.name.basic': { en: 'beanies basic', beanie: 'beanies basic' },
  'plan.name.full': { en: 'magic beans', beanie: 'magic beans' },
  'plan.active.renews': { en: 'Renews {date}.', beanie: 'renews {date}.' },
  // A cancelled plan keeps everything until the paid period ends; a failed renewal keeps the
  // plan while Stripe retries. Both are "active" to the server; the words and the CTA differ.
  'plan.pill.ending': { en: 'Ending', beanie: 'ending' },
  'plan.pill.paymentIssue': { en: 'Payment Issue', beanie: 'payment issue' },
  'plan.active.ends': {
    en: 'Cancelled. Everything stays included until {date}, then beanies.family goes read-only.',
    beanie:
      'cancelled. everything stays included until {date}, then beanies.family goes read-only.',
  },
  'plan.active.pastDue': {
    en: "Your last payment didn't go through. Update your card to keep everything included; Stripe will keep trying for a little while.",
    beanie:
      "your last payment didn't go through. update your card to keep everything included; stripe will keep trying for a little while.",
  },
  // Native variants: no card, Stripe or renewal wording (App Review).
  'plan.active.pastDueNative': {
    en: "Your last payment didn't go through. Everything stays included for now.",
    beanie: "your last payment didn't go through. everything stays included for now.",
  },
  'plan.active.native': {
    en: 'Everything is included in your plan.',
    beanie: 'everything is included in your plan.',
  },
  'plan.active.restart': { en: 'Restart Plan', beanie: 'restart plan' },
  'plan.active.updateCard': { en: 'Update Card', beanie: 'update card' },
  'plan.cohort.preV1': {
    en: 'Half price for life, for joining before v1.',
    beanie: 'half price for life, for joining before v1.',
  },
  'plan.cohort.firstTen': {
    en: 'One of the first ten families: your founding price is yours for life.',
    beanie: 'one of the first ten families: your founding price is yours for life.',
  },
  'plan.unknown': {
    en: 'Your plan details will show here once this device has checked in with beanies.family.',
    beanie: 'your plan details will show here once this device has checked in with beanies.family.',
  },
  'plan.action.seePlans': { en: 'See Plans', beanie: 'see plans' },
  // Phase 5: the Plan page (web only), checkout, the claim, the portal and the token paste.
  'plan.page.subtitle.trial': {
    en: 'Day {day} of your {total}-day trial. Everything is included until {dateTime}, then read-only until you pick a plan. Nothing is charged unless you start one.',
    beanie:
      'day {day} of your {total}-day trial. everything is included until {dateTime}, then read-only until you pick a plan. nothing is charged unless you start one.',
  },
  'plan.page.subtitle.beta': {
    en: "You're on the beta, so everything is free for now. Pick a plan to support beanies.family; billing begins today.",
    beanie:
      "you're on the beta, so everything is free for now. pick a plan to support beanies.family; billing begins today.",
  },
  'plan.page.subtitle.readOnly': {
    en: 'Pick a plan to keep adding to your family.',
    beanie: 'pick a plan to keep adding to your family.',
  },
  'plan.page.subtitle.active': {
    en: "You're all set - your plan details are below. Thanks so much for being a beanie supporter! You will be rewarded in this life and the next.",
    beanie:
      "you're all set - your plan details are below. thanks so much for being a beanie supporter! you will be rewarded in this life and the next.",
  },
  'plan.page.subtitle.ending': {
    en: "You've cancelled; everything stays included until {date}. Change your mind any time below: Restart Plan renews it, and you can switch plans once it's renewed.",
    beanie:
      "you've cancelled; everything stays included until {date}. change your mind any time below: restart plan renews it, and you can switch plans once it's renewed.",
  },
  'plan.page.subtitle.pastDue': {
    en: "Your plan is still active, but your last payment didn't go through.",
    beanie: "your plan is still active, but your last payment didn't go through.",
  },
  'plan.page.loading': { en: 'counting beans...', beanie: 'counting beans...' },
  'plan.currency.label': { en: 'Currency', beanie: 'currency' },
  'plan.select.aria': { en: 'Choose a plan', beanie: 'choose a plan' },
  'plan.cohort.page.preV1.lead': {
    en: 'Your pod joined before v1, so',
    beanie: 'your pod joined before v1, so',
  },
  'plan.cohort.page.preV1.bold': {
    en: 'every plan is half price, forever.',
    beanie: 'every plan is half price, forever.',
  },
  'plan.cohort.page.preV1.note': {
    en: 'Thanks for being an early beanie!',
    beanie: 'thanks for being an early beanie!',
  },
  'plan.cohort.page.firstTen.lead': {
    en: "You're one of the first ten families, so it's",
    beanie: "you're one of the first ten families, so it's",
  },
  'plan.cohort.page.firstTen.bold': {
    en: '{price} a month, forever.',
    beanie: '{price} a month, forever.',
  },
  'plan.cohort.page.noCode': { en: 'No code, nothing to do.', beanie: 'no code, nothing to do.' },
  'plan.basic.for': {
    en: 'The whole app for the whole family. Magic beans once a month.',
    beanie: 'the whole app for the whole family. magic beans once a month.',
  },
  'plan.full.for': {
    en: 'Everything in basic, plus beanies reads the paperwork for you.',
    beanie: 'everything in basic, plus beanies reads the paperwork for you.',
  },
  'plan.per.year': { en: 'a year', beanie: 'a year' },
  'plan.per.month': { en: 'a month', beanie: 'a month' },
  'plan.bullets.basic1': {
    en: 'All basic features, every member, every device',
    beanie: 'all basic features, every member, every device',
  },
  'plan.bullets.basic2': { en: '1 magic bean a month', beanie: '1 magic bean a month' },
  'plan.bullets.basic3': { en: 'Your own AI key: unlimited', beanie: 'your own AI key: unlimited' },
  'plan.bullets.full1': { en: '{count} magic beans a day', beanie: '{count} magic beans a day' },
  'plan.bullets.full1Fallback': {
    en: 'A daily allowance of magic beans',
    beanie: 'a daily allowance of magic beans',
  },
  'plan.bullets.full2': {
    en: 'Statements, invitations, recipes, itineraries',
    beanie: 'statements, invitations, recipes, itineraries',
  },
  'plan.bullets.fullFlights': {
    en: 'Live flight checks and change alerts',
    beanie: 'live flight checks and change alerts',
  },
  'plan.bullets.full3': {
    en: 'Cancel any time from this page',
    beanie: 'cancel any time from this page',
  },
  'plan.cycle.label': { en: 'Billing', beanie: 'billing' },
  'plan.cycle.yearly': { en: 'Yearly', beanie: 'yearly' },
  'plan.cycle.monthly': { en: 'Monthly {price}', beanie: 'monthly {price}' },
  'plan.checkout.loading': { en: 'Getting checkout ready...', beanie: 'getting checkout ready...' },
  'plan.checkout.retry': { en: 'Try Again', beanie: 'try again' },
  'plan.error.stripeJs': {
    en: "Checkout couldn't load. A content blocker may be stopping Stripe; allow js.stripe.com and try again.",
    beanie:
      "checkout couldn't load. a content blocker may be stopping stripe; allow js.stripe.com and try again.",
  },
  'plan.error.checkoutUnavailable': {
    en: "Checkout isn't available right now. Please try again in a moment, or send us feedback from Settings.",
    beanie:
      "checkout isn't available right now. please try again in a moment, or send us feedback from settings.",
  },
  'plan.error.notConfigured': {
    en: "Checkout isn't set up on this build of beanies.family.",
    beanie: "checkout isn't set up on this build of beanies.family.",
  },
  'plan.error.alreadySubscribed': {
    en: 'This family already has a plan. Refresh the page to see it.',
    beanie: 'this family already has a plan. refresh the page to see it.',
  },
  'plan.claim.working': { en: 'Setting up your plan...', beanie: 'setting up your plan...' },
  'plan.claim.done.title': { en: 'Plan active', beanie: 'plan active' },
  'plan.claim.done.message': {
    en: 'Thank you. Everything is included from now on.',
    beanie: 'thank you. everything is included from now on.',
  },
  'plan.claim.failed.title': {
    en: "Payment went through, but the plan didn't finish setting up",
    beanie: "payment went through, but the plan didn't finish setting up",
  },
  'plan.claim.failed.message': {
    en: 'Nothing else to pay. Tap Try Again, or send us feedback from Settings and we will sort it out.',
    beanie:
      'nothing else to pay. tap try again, or send us feedback from settings and we will sort it out.',
  },
  'plan.claim.retry': { en: 'Try Again', beanie: 'try again' },
  'plan.claim.dismiss': { en: 'Not Now', beanie: 'not now' },
  'plan.claim.permanent.title': {
    en: "That checkout couldn't be matched to this family",
    beanie: "that checkout couldn't be matched to this family",
  },
  'plan.claim.permanent.message': {
    en: 'If you were charged, send us feedback from Settings with the date and we will put it right.',
    beanie:
      'if you were charged, send us feedback from settings with the date and we will put it right.',
  },
  // The plan card's line while a paying family's plan token is lost and nothing on any device
  // could restore it (#95 WP2, R2.13). In place of Manage Plan, so no button fails.
  'plan.reconnect.line': {
    en: 'Your plan is active, but it needs to be reconnected to this family. Send us feedback from Settings or email support@beanies.family, and we will reconnect it.',
    beanie:
      'your plan is active, but it needs to be reconnected to this family. send us feedback from settings or email support@beanies.family, and we will reconnect it.',
  },
  'plan.active.manage': { en: 'Manage Plan', beanie: 'manage plan' },
  'plan.active.receipts': { en: 'Receipts', beanie: 'receipts' },
  'plan.active.finePrint': {
    en: "Manage plan opens Stripe's secure portal to change your card, switch plan or cancel. Switching takes effect today: moving up charges the difference, moving down credits your next bill.",
    beanie:
      "manage plan opens stripe's secure portal to change your card, switch plan or cancel. switching takes effect today: moving up charges the difference, moving down credits your next bill.",
  },
  'plan.error.portalUnavailable.title': {
    en: "Couldn't open the plan portal",
    beanie: "couldn't open the plan portal",
  },
  'plan.error.portalUnavailable.message': {
    en: 'Please try again in a moment.',
    beanie: 'please try again in a moment.',
  },
  'plan.error.portalUnavailable.badToken': {
    en: "Something's out of step with your plan on this device. We've been told and will put it right; there is nothing you need to do.",
    beanie:
      "something's out of step with your plan on this device. we've been told and will put it right; there is nothing you need to do.",
  },
  // The plan link support emails a paying owner whose plan needs reconnecting (#95 WP2): what
  // opening it did. Real nouns in beanie mode (plan, link, family); only the case drops.
  'plan.link.accepted.title': { en: 'Plan reconnected', beanie: 'plan reconnected' },
  'plan.link.accepted.message': {
    en: 'Your plan is connected to this family again. Manage Plan works as before.',
    beanie: 'your plan is connected to this family again. manage plan works as before.',
  },
  'plan.link.invalid.title': {
    en: 'This plan link is no longer valid',
    beanie: 'this plan link is no longer valid',
  },
  'plan.link.invalid.message': {
    en: 'Nothing was changed. If your plan still needs reconnecting, email support@beanies.family for a new link.',
    beanie:
      'nothing was changed. if your plan still needs reconnecting, email support@beanies.family for a new link.',
  },
  'plan.link.wrongFamily.title': {
    en: 'This plan link is for a different family',
    beanie: 'this plan link is for a different family',
  },
  'plan.link.wrongFamily.message': {
    en: 'Nothing was changed. Switch to that family, then open the link again.',
    beanie: 'nothing was changed. switch to that family, then open the link again.',
  },
  'plan.link.unchecked.title': {
    en: "Couldn't check your plan link",
    beanie: "couldn't check your plan link",
  },
  'plan.link.unchecked.message': {
    en: 'Nothing has changed yet. Please try again in a moment.',
    beanie: 'nothing has changed yet. please try again in a moment.',
  },
  'plan.action.details': { en: 'Plan Details', beanie: 'plan details' },
  'plan.backToSettings': { en: 'Back to Settings', beanie: 'back to settings' },
  'plan.allowance.meterLabel': { en: 'Magic beans used', beanie: 'magic beans used' },
  'header.plan': { en: 'Your beanies Plan', beanie: 'your beanies plan' },
  'readOnly.native.trialEnded': {
    en: 'Your trial has ended, so beanies.family is now read-only. Everything is still yours and export always works.',
    beanie:
      'your trial has ended, so beanies.family is now read-only. everything is still yours and export always works.',
  },
  'readOnly.native.plansElsewhere': {
    en: "Plans can't be chosen here - they can be managed from the beanies.family website.",
    beanie: "plans can't be chosen here - they can be managed from the beanies.family website.",
  },
  'readOnly.web.trialEnded': {
    en: 'Your trial has ended, so nothing new can be added until you pick a plan. Everything is still yours and export always works.',
    beanie:
      'your trial has ended, so nothing new can be added until you pick a plan. everything is still yours and export always works.',
  },
  // A child cannot choose a plan: the read-only paragraphs end with this and no button shows.
  'readOnly.child.ask': {
    en: 'Ask a grown-up in your family to choose a plan.',
    beanie: 'ask a grown-up in your family to choose a plan.',
  },
  'readOnly.lapsed': {
    en: 'Your plan has ended, so beanies.family is now read-only. Everything is still yours and export always works.',
    beanie:
      'your plan has ended, so beanies.family is now read-only. everything is still yours and export always works.',
  },
  // `{days}` is OFFLINE_GRACE_DAYS (src/constants/entitlement.ts), the number the rule enforces.
  'readOnly.stale': {
    en: "This device hasn't been able to confirm your plan for {days} days, so beanies.family is read-only until it is back online. Everything is still yours and export always works.",
    beanie:
      "this device hasn't been able to confirm your plan for {days} days, so beanies.family is read-only until it is back online. everything is still yours and export always works.",
  },
  // Phase 3's write-gate toast: reason-neutral, because it fires for trial end, lapse and stale.
  'readOnly.toast.title': { en: 'Read-only for now', beanie: 'read-only for now' },
  'readOnly.toast.message': {
    en: "beanies.family is read-only right now, so this change wasn't saved. Everything is still yours.",
    beanie:
      "beanies.family is read-only right now, so this change wasn't saved. everything is still yours.",
  },
  // Phase 3's band (ReadOnlyBanner). Its body reuses the sentences above via useReadOnlyCopy, and
  // "See plans" reuses `plan.action.seePlans`. The title matches the toast's: reason-neutral.
  'readOnly.band.title': { en: 'Read-only for now', beanie: 'read-only for now' },
  'readOnly.band.export': { en: 'Export My Data', beanie: 'export my data' },
  // R4.26: the band's "Check Again" (web and native; not a purchase verb) and its two results.
  // `.failed` shows when nothing could be confirmed, never the "still" line.
  'readOnly.checkAgain': { en: 'Check Again', beanie: 'check again' },
  'readOnly.checkAgain.still': {
    en: 'Still read-only. If you have just paid, give it a minute.',
    beanie: 'still read-only. if you have just paid, give it a minute.',
  },
  'readOnly.checkAgain.failed': {
    en: "Couldn't check right now. Try again in a minute.",
    beanie: "couldn't check right now. try again in a minute.",
  },
  // R5.31: the one-line reason a form's Save is disabled in read-only (ReadOnlyCaption).
  'readOnly.form.caption': {
    en: "beanies.family is read-only right now, so changes here can't be saved.",
    beanie: "beanies.family is read-only right now, so changes here can't be saved.",
  },
  'celebration.listComplete': {
    en: 'Whole list done! The beanies are cheering!',
    beanie: 'whole list done! the beanies are going wild!',
  },
  'celebration.firstSave': {
    en: 'Your data is safe and encrypted',
    beanie: 'all your beans are safely encrypted!',
  },
  'celebration.debtFree': {
    en: 'Debt-free! Time to celebrate!',
    beanie: 'debt-free! the beanies are celebrating!',
  },
  'celebration.recipe5Star': {
    en: '5-star meal! The whole pod approves.',
    beanie: '5-star meal! the whole pod approves',
  },
  'celebration.deckDealt': {
    en: 'Every card has a holder!',
    beanie: 'every card has a holder! the beanies are cheering!',
  },
  'celebration.checkInDone': {
    en: 'Deck checked! See you at the next check-in.',
    beanie: 'deck checked! see you at the next check-in.',
  },

  // Setup Progress Modal
  'setupProgress.title': {
    en: 'setting up the {name} pod',
    beanie: 'setting up the {name} pod',
  },
  'setupProgress.subtitle': {
    en: "hang tight — we're getting everything ready",
    beanie: "hang tight — we're planting your beans",
  },
  'setupProgress.step0.label': { en: 'planting your beans', beanie: 'planting your beans' },
  'setupProgress.step0.active': {
    en: 'creating family profile...',
    beanie: 'creating family profile...',
  },
  'setupProgress.step0.done': { en: 'family profile created', beanie: 'family profile created' },
  'setupProgress.step1.label': { en: 'sealing the pod', beanie: 'sealing the pod' },
  'setupProgress.step1.active': {
    en: 'generating encryption keys...',
    beanie: 'generating encryption keys...',
  },
  'setupProgress.step1.done': {
    en: 'pod sealed with AES-256',
    beanie: 'pod sealed with AES-256',
  },
  'setupProgress.step2.label': { en: 'gathering the family', beanie: 'gathering the beanies' },
  'setupProgress.step2.active': {
    en: 'setting up member profiles...',
    beanie: 'setting up beanie profiles...',
  },
  'setupProgress.step2.done': { en: 'members added', beanie: 'beanies gathered' },
  'setupProgress.step3.label': { en: 'saving your beanpod', beanie: 'saving your beanpod' },
  'setupProgress.step3.active': { en: 'saving to storage...', beanie: 'saving to storage...' },
  'setupProgress.step3.done': { en: 'beanpod saved', beanie: 'beanpod saved' },
  'setupProgress.step4.label': { en: 'finishing touches', beanie: 'finishing touches' },
  'setupProgress.step4.active': {
    en: 'preparing your home...',
    beanie: 'preparing your nook...',
  },
  'setupProgress.step4.done': { en: 'home is ready', beanie: 'nook is ready' },
  'setupProgress.msg0': {
    en: 'every bean counts — yours are being counted right now',
    beanie: 'every bean counts — yours are being counted right now',
  },
  'setupProgress.msg1': {
    en: "your data is yours — we're making sure it stays that way",
    beanie: "your beans are yours — we're making sure it stays that way",
  },
  'setupProgress.msg2': {
    en: 'the more beans, the merrier',
    beanie: 'the more beanies, the merrier',
  },
  'setupProgress.msg3': {
    en: "almost there — writing your family's story",
    beanie: "almost there — writing your beanies' story",
  },
  'setupProgress.msg4': {
    en: 'just a moment — putting the finishing touches on your home',
    beanie: 'just a moment — putting the finishing touches on your nook',
  },
  'setupProgress.error.title': {
    en: 'almost there — one last step hiccuped',
    beanie: 'almost there — one last step hiccuped',
  },
  'setupProgress.error.description': {
    en: "Your pod is created and your data is safe — we just couldn't finish a background step (a final save / arming auto-sync). Try again, continue (it'll retry next time you open the app), or go back.",
    beanie:
      "your pod is created and your data is safe — we just couldn't finish a background step (a final save / arming auto-sync). try again, continue (it'll retry next time you open the app), or go back.",
  },
  'setupProgress.error.retry': { en: 'Try Again', beanie: 'try again' },
  'setupProgress.error.continue': { en: 'Continue', beanie: 'continue' },
  'setupProgress.error.back': { en: 'Go Back', beanie: 'go back' },
  'setupProgress.success.title': { en: 'welcome home!', beanie: 'welcome to the nook!' },
  'setupProgress.success.subtitle': {
    en: 'the {name} pod is ready to go',
    beanie: 'the {name} beanpod is ready to go',
  },
  'setupProgress.success.cta': {
    en: "let's count some beans",
    beanie: "let's count some beans",
  },

  // Family Nook
  'nook.welcomeHome': { en: 'Welcome Home, {name}', beanie: 'welcome to your nook, {name}' },
  'nook.familyAtAGlance': {
    en: 'Your family at a glance',
    beanie: 'your bean pod at a glance',
  },
  'nook.todayCaption': {
    en: "It's {date} · Your family at a glance",
    beanie: "it's {date} · your bean pod at a glance",
  },
  'nook.motto0': {
    en: "Everyone's having a great week!",
    beanie: 'the beanies are thriving!',
  },
  'nook.motto1': {
    en: 'Together, anything is possible!',
    beanie: 'together, beans can do anything!',
  },
  'nook.motto2': {
    en: "Your family's doing amazing things!",
    beanie: 'your bean pod is sprouting magic!',
  },
  'nook.motto3': {
    en: 'Every little step counts!',
    beanie: 'every little bean counts!',
  },
  'nook.motto4': {
    en: "Look how far you've all come!",
    beanie: 'look how tall your beanstalk grew!',
  },
  'nook.motto5': {
    en: "What a wonderful crew you've got!",
    beanie: 'what a wonderful pod you have!',
  },
  'nook.motto6': {
    en: "Today's going to be a good one!",
    beanie: "today's a perfect day for beans!",
  },
  'nook.motto7': {
    en: 'Teamwork makes the dream work!',
    beanie: 'bean teamwork makes the dream sprout!',
  },
  'nook.motto8': {
    en: 'Small wins add up to big victories!',
    beanie: 'tiny beans grow into mighty stalks!',
  },
  'nook.motto9': {
    en: "Keep it up, you're all stars!",
    beanie: 'keep sprouting, little stars!',
  },
  'nook.motto10': {
    en: 'Home is where the heart is!',
    beanie: 'home is where the beans are!',
  },
  'nook.motto11': {
    en: "You're building something beautiful!",
    beanie: "you're growing something beautiful!",
  },
  'nook.motto12': {
    en: 'Another day, another adventure!',
    beanie: 'another day, another bean quest!',
  },
  'nook.motto13': {
    en: 'The best is yet to come!',
    beanie: 'the biggest harvest is yet to come!',
  },
  'nook.motto14': {
    en: 'Making memories, one day at a time!',
    beanie: 'planting memories, one bean at a time!',
  },
  'nook.motto15': {
    en: "Your family's strength is inspiring!",
    beanie: 'your bean pod is super strong!',
  },
  'nook.motto16': {
    en: 'Cheering for you all today!',
    beanie: 'cheering for every bean today!',
  },
  'nook.motto17': {
    en: "Happiness grows when it's shared!",
    beanie: 'happiness sprouts when beans share!',
  },
  'nook.motto18': {
    en: 'Great things happen together!',
    beanie: 'great things happen in the pod!',
  },
  'nook.motto19': {
    en: "You've got this, family!",
    beanie: "you've got this, beanies!",
  },
  'nook.motto20': {
    en: 'Beans, beans, good for your heart!',
    beanie: 'beans, beans, good for your heart!',
  },
  'nook.motto21': {
    en: 'In America, first you get the money, then you get the power, and then you get the beanies',
    beanie:
      'in america, first you get the money, then you get the power, and then you get the beanies',
  },
  'nook.motto22': {
    en: "Don't count your beans before they sprout!",
    beanie: "don't count your beans before they sprout!",
  },
  'nook.motto23': {
    en: 'Who let the beans out?!',
    beanie: 'who let the beans out?!',
  },
  'nook.motto24': {
    en: "You're one cool bean family!",
    beanie: "you're one cool bean pod!",
  },
  'nook.motto25': {
    en: 'Has anyone seen my beans?',
    beanie: 'has anyone seen my beans?',
  },
  'nook.motto26': {
    en: 'Life is what happens between bean counts!',
    beanie: 'life is what happens between bean counts!',
  },
  'nook.motto27': {
    en: 'Bean there, done that, got the family!',
    beanie: 'bean there, done that, got the pod!',
  },
  'nook.motto28': {
    en: 'Lonestar, I see your bean is as big as mine!',
    beanie: 'lonestar, I see your bean is as big as mine!',
  },
  'nook.motto29': {
    en: 'May the Schwartz be with your beans.',
    beanie: 'may the schwartz be with your beans.',
  },
  'nook.motto30': {
    en: "I am serious. And don't call me Shirley.",
    beanie: "i am serious. and don't call me beanie.",
  },
  'nook.motto31': {
    en: "So I got beans goin' for me, which is nice.",
    beanie: "so i got beans goin' for me, which is nice.",
  },
  'nook.motto32': {
    en: 'Be the bean, Danny.',
    beanie: 'be the bean, danny.',
  },
  'nook.motto33': {
    en: 'Fat, drunk, and counting beans is a great way to go through life.',
    beanie: 'fat, drunk, and counting beans is a great way to go through life.',
  },
  'nook.motto34': {
    en: "Today we're teaching beans how to fly!",
    beanie: "today we're teaching beans how to fly!",
  },
  'nook.motto35': {
    en: "Beans? Beans?? We don't need no stinking beans!!",
    beanie: "beans? beans?? we don't need no stinking beans!!",
  },
  'nook.motto36': {
    en: 'I picked the wrong week to quit counting beans.',
    beanie: 'i picked the wrong week to quit counting beans.',
  },
  'nook.motto37': {
    en: "There's more to life than being really, really, ridiculously beanie looking.",
    beanie: "there's more to life than being really, really, ridiculously beanie looking.",
  },
  'nook.briefingLabel': {
    en: 'Your Daily Briefing',
    beanie: 'your daily briefing',
  },
  'nook.statusSummary': {
    en: '{activities} activities planned today · {tasks} tasks coming up',
    beanie: '{activities} activities today · {tasks} tasks coming up!',
  },
  'nook.criticalPickup': {
    en: "Don't forget to pick up {child} from {activity} at {time} today!",
    beanie: "don't forget to pick up {child} from {activity} at {time} today!",
  },
  'nook.criticalPickupNoTime': {
    en: "Don't forget to pick up {child} from {activity} today!",
    beanie: "don't forget to pick up {child} from {activity} today!",
  },
  'nook.criticalDropoff': {
    en: 'Time to drop off {child} at {activity} at {time}!',
    beanie: 'time to drop {child} at {activity} at {time}!',
  },
  'nook.criticalDropoffNoTime': {
    en: 'Time to drop off {child} at {activity}!',
    beanie: 'time to drop {child} at {activity}!',
  },
  'nook.criticalActivity': {
    en: 'You have {activity} at {time} today!',
    beanie: 'you have {activity} at {time} today!',
  },
  'nook.criticalMedReminder': {
    en: "Don't forget: {medication} for {member} ({remaining} more today)",
    beanie: "don't forget: {medication} for {member} ({remaining} more today)",
  },
  'nook.criticalMedReminderOne': {
    en: "Don't forget: {medication} for {member} (1 more today)",
    beanie: "don't forget: {medication} for {member} (1 more today)",
  },
  'nook.criticalActivityNoTime': {
    en: "You have {activity} today — don't miss it!",
    beanie: "you have {activity} today — don't miss it!",
  },
  'nook.criticalTodoAssigned': {
    en: '{creator} asked you: {task} today!',
    beanie: '{creator} asked you: {task} today!',
  },
  'nook.criticalTodoSelf': {
    en: "Don't forget: {task} today!",
    beanie: "don't forget: {task} today!",
  },
  'nook.criticalTodoAssignedNoDue': {
    en: '{creator} asked you: {task}',
    beanie: '{creator} asked you: {task}',
  },
  'nook.criticalTodoSelfNoDue': {
    en: "Don't forget: {task}",
    beanie: "don't forget: {task}",
  },
  // #40: a Helpful Hint in the briefing. One fixed framing — never the overdue /
  // today / no-due variants (a hint's dueDate is its nudge date, not a deadline).
  'nook.reminderFor': {
    en: 'Reminder for {name}: {task} at {time}!',
    beanie: 'reminder for {name}: {task} at {time}!',
  },
  'nook.reminderForAllDay': {
    en: 'Reminder for {name}: {task} today!',
    beanie: 'reminder for {name}: {task} today!',
  },
  'nook.criticalHint': {
    en: 'Helpful hint: {task}',
    beanie: 'helpful hint: {task}',
  },
  'nook.briefing.dismiss': { en: 'Dismiss', beanie: 'dismiss' },
  'nook.briefing.hiddenToast': {
    en: 'Removed from your daily briefing',
    beanie: 'removed from your daily briefing',
  },
  'nook.briefing.hidden.todo': {
    en: 'The to-do is still open. Tap here to view it.',
    beanie: 'the to-do is still open. tap here to view it.',
  },
  'nook.briefing.hidden.activity': {
    en: 'It is still on your calendar. Tap here to view it.',
    beanie: 'it is still on your calendar. tap here to view it.',
  },
  'nook.briefing.hidden.other': {
    en: 'Nothing else has changed. Tap here to view it.',
    beanie: 'nothing else has changed. tap here to view it.',
  },
  'nook.briefing.hidden.plain': {
    en: 'Nothing else has changed.',
    beanie: 'nothing else has changed.',
  },
  'nook.criticalTodoAssignedOverdue': {
    en: '{creator} asked you: {task} — it was due {date}, whenever you get a chance!',
    beanie: '{creator} asked you: {task} — was due {date}, no rush!',
  },
  'nook.criticalTodoSelfOverdue': {
    en: 'A gentle reminder: {task} — it was due {date}',
    beanie: 'a gentle nudge: {task} — was due {date}',
  },
  'nook.criticalDropoffPickup': {
    en: 'Drop off & pick up {child} at {activity} ({startTime} → {endTime})',
    beanie: 'drop off & pick up {child} at {activity} ({startTime} → {endTime})',
  },
  'nook.criticalDropoffPickupStartOnly': {
    en: 'Drop off {child} at {activity} at {startTime} & pick up later!',
    beanie: 'drop off {child} at {activity} at {startTime} & pick up later!',
  },
  'nook.criticalDropoffPickupEndOnly': {
    en: 'Drop off & pick up {child} from {activity} at {endTime}!',
    beanie: 'drop off & pick up {child} from {activity} at {endTime}!',
  },
  'nook.criticalDropoffPickupNoTime': {
    en: 'Drop off & pick up {child} at {activity} today!',
    beanie: 'drop off & pick up {child} at {activity} today!',
  },
  // A to-do assigned only to a child (no adult assignee): shown to every adult,
  // framed by the child's name. {children} is one or more names ("Ansel" / "Ansel & Sam").
  'nook.criticalTodoForChild': {
    en: '{children}: {task} today!',
    beanie: '{children}: {task} today!',
  },
  'nook.criticalTodoForChildNoDue': {
    en: '{children}: {task}',
    beanie: '{children}: {task}',
  },
  'nook.criticalTodoForChildOverdue': {
    en: '{children}: {task} — it was due {date}',
    beanie: '{children}: {task} — was due {date}, no rush!',
  },
  // A to-do with no assignee: shown to everyone — "whoever's free".
  'nook.criticalTodoUnassigned': {
    en: '{task} today (anyone can do this)',
    beanie: '{task} today (anyone can do this)',
  },
  'nook.criticalTodoUnassignedNoDue': {
    en: '{task} (anyone can do this)',
    beanie: '{task} (anyone can do this)',
  },
  'nook.criticalTodoUnassignedOverdue': {
    en: 'A gentle reminder: {task} — it was due {date} (anyone can do this)',
    beanie: 'a gentle nudge: {task} — was due {date} (anyone can do this)',
  },
  // "Show from": a to-do due on a later day that is already showing. {date} is the compact
  // Nook date ("Fri, 13 Nov").
  'nook.criticalTodoSelfUpcoming': {
    en: 'Coming up: {task}, due {date}',
    beanie: 'coming up: {task}, due {date}',
  },
  'nook.criticalTodoAssignedUpcoming': {
    en: '{creator} asked you: {task}, due {date}',
    beanie: '{creator} asked you: {task}, due {date}',
  },
  'nook.criticalTodoForChildUpcoming': {
    en: '{children}: {task}, due {date}',
    beanie: '{children}: {task}, due {date}',
  },
  'nook.criticalTodoUnassignedUpcoming': {
    en: '{task}, due {date} (anyone can do this)',
    beanie: '{task}, due {date} (anyone can do this)',
  },
  // An activity assigned only to a child (no adult assignee): shown to every adult.
  'nook.criticalActivityForChild': {
    en: '{children}: {activity} at {time} today!',
    beanie: '{children}: {activity} at {time} today!',
  },
  'nook.criticalActivityForChildNoTime': {
    en: '{children}: {activity} today!',
    beanie: '{children}: {activity} today!',
  },
  'nook.dutyDone': {
    en: 'Done',
    beanie: 'done',
  },
  'nook.dutyMarkDone': {
    en: 'Mark done',
    beanie: 'mark done',
  },
  'nook.yourBeans': { en: 'Your Beans', beanie: 'your bean pod' },
  'nook.addBean': { en: 'Add Beanie', beanie: 'add a beanie' },
  'nook.todaySchedule': { en: "Today's Schedule", beanie: "today's beanie schedule" },
  'nook.thisWeek': { en: 'This Week', beanie: 'this week' },
  'nook.fullCalendar': { en: 'Full Calendar', beanie: 'full calendar' },
  'nook.familyTodo': { en: 'Family To-Do', beanie: 'beanie to-do' },
  'nook.openCount': { en: '{count} open', beanie: '{count} open' },
  'nook.viewAll': { en: 'View All', beanie: 'view all' },
  'nook.moretasks': { en: 'more tasks', beanie: 'more beans to count' },
  'nook.addTaskPlaceholder': {
    en: 'Add a task for the family...',
    beanie: 'add a task for the beanies...',
  },
  'nook.milestones': { en: 'Family Milestones', beanie: 'beanie milestones' },
  'nook.upcoming': { en: 'Upcoming', beanie: 'sprouting soon' },
  'nook.daysAway': { en: '{days} days away', beanie: '{days} sleeps away' },
  'nook.completedRecently': { en: 'Completed recently!', beanie: 'beans counted!' },
  'nook.piggyBank': { en: 'The Piggy Bank', beanie: 'the piggy bank' },
  'nook.familyNetWorth': { en: 'Family Net Worth', beanie: 'alllllll your beans' },
  'nook.thisMonth': { en: 'this month', beanie: 'this moon' },
  'nook.monthlyBudget': { en: 'Monthly Budget', beanie: 'monthly bean budget' },
  'nook.showFigures': { en: 'Show Figures', beanie: 'show figures' },
  'nook.openPiggyBank': { en: 'Open The Piggy Bank', beanie: 'open the piggy bank' },
  'nook.recentActivity': { en: 'Recent Family Activity', beanie: 'recent beanie activity' },
  'nook.seeAll': { en: 'See All', beanie: 'see all' },
  'nook.noEvents': { en: 'No events scheduled', beanie: 'no beans on the calendar' },
  'nook.comingSoon': { en: 'Coming soon', beanie: 'coming soon' },
  'nook.moreItems': { en: 'more this week', beanie: 'more beans this week' },
  'nook.noMilestones': { en: 'No milestones yet', beanie: 'no milestones yet' },
  'nook.noActivity': { en: 'No recent activity', beanie: 'the beanies are resting' },
  // The planner's derived birthday chip. Separate keys from `nook.birthday*`
  // because those carry the Nook's exclamation mark and its "bean day" overlay,
  // and a calendar chip is a label rather than a greeting. `{age}` arrives
  // already ordinal-formatted ("7th") from `getOrdinalSuffix`.
  'planner.birthday.withAge': {
    en: "{name}'s {age} birthday",
    beanie: "{name}'s {age} bean day",
  },
  'planner.birthday.noAge': { en: "{name}'s birthday", beanie: "{name}'s bean day" },
  // The read-only drawer a birthday opens. It is NOT an activity - there is
  // nothing stored to edit or delete - so the copy says where it comes from
  // rather than offering controls that cannot exist.
  'planner.birthday.today': { en: 'Today!', beanie: 'today!' },
  'planner.birthday.tomorrow': { en: 'Tomorrow', beanie: 'tomorrow' },
  'planner.birthday.sleeps': { en: '{count} sleeps away', beanie: '{count} sleeps away' },
  'planner.birthday.turns': { en: 'Turns {age}', beanie: 'turns {age}' },
  // Occasions (#137): the milestone appended to an occasion's title on the planner, in its
  // reminder and in its hint ("Uncle Bob's birthday (turns 60)"). `{n}` is the plain count,
  // `{ordinal}` the English ordinal ("40th"); a language picks whichever it needs. The title
  // itself is the family's own text and is never reworded.
  'planner.occasion.displayTitle': { en: '{title} ({milestone})', beanie: '{title} ({milestone})' },
  'planner.occasion.milestone.turns': { en: 'turns {n}', beanie: 'turns {n}' },
  'planner.occasion.milestone.anniversary': {
    en: '{ordinal} anniversary',
    beanie: '{ordinal} anniversary',
  },
  'planner.occasion.milestone.years.one': { en: '{n} year', beanie: '{n} year' },
  'planner.occasion.milestone.years.other': { en: '{n} years', beanie: '{n} years' },
  // The optional year field's label, per occasion type.
  'planner.occasion.year.bornIn': { en: 'Born in', beanie: 'born in' },
  'planner.occasion.year.marriedIn': { en: 'Married in', beanie: 'married in' },
  'planner.occasion.year.yearOfPassing': { en: 'Year of passing', beanie: 'year of passing' },
  'planner.occasion.year.since': { en: 'Since', beanie: 'since' },
  // The activity drawer in occasion mode (`useOccasionForm`). `setFor` marks a field the
  // drawer filled in when an Occasions category was chosen.
  'planner.occasion.setFor': { en: 'Set for Occasions', beanie: 'set for special days' },
  'planner.occasion.whoRemembering': { en: "Who's Remembering?", beanie: "who's remembering?" },
  'planner.occasion.whoRememberingHelp': {
    en: 'They get the heads-up and the reminder.',
    beanie: 'they get the heads-up and the reminder.',
  },
  'planner.occasion.whoRememberingEmpty': {
    en: 'No one picked, so all adults get the heads-up.',
    beanie: 'no one picked, so all adults get the heads-up.',
  },
  'planner.occasion.reminderCaption': {
    en: 'All-day reminders arrive at 9 AM on the day.',
    beanie: 'all-day reminders arrive at 9 am on the day.',
  },
  'planner.occasion.yearHelp': {
    en: 'Add the year to show the milestone on the calendar and in reminders.',
    beanie: 'add the year to show the milestone on the calendar and in reminders.',
  },
  // "turns 60 on Sat, 7 Nov": `{milestone}` is one of the `milestone.*` values above.
  'planner.occasion.yearPreview': { en: '{milestone} on {date}', beanie: '{milestone} on {date}' },
  'planner.occasion.bigOne.one': {
    en: "A big one. You'll also get a heads-up 1 day ahead.",
    beanie: "a big one. you'll also get a heads-up 1 day ahead.",
  },
  'planner.occasion.bigOne.other': {
    en: "A big one. You'll also get a heads-up {days} days ahead.",
    beanie: "a big one. you'll also get a heads-up {days} days ahead.",
  },
  // A past-year date picked for a yearly occasion (7 Nov 1966) becomes the year, and the
  // series starts on the next occurrence instead.
  'planner.occasion.dateMoved.withYear': {
    en: 'Moved {year} into the year field. The calendar starts from the next one.',
    beanie: 'moved {year} into the year field. the calendar starts from the next one.',
  },
  'planner.occasion.dateMoved.dateOnly': {
    en: 'The calendar starts from the next one.',
    beanie: 'the calendar starts from the next one.',
  },
  // Hard validation on the year field: real nouns in beanie mode too.
  'planner.occasion.yearError.future': {
    en: "That year hasn't happened yet.",
    beanie: "that year hasn't happened yet.",
  },
  'planner.occasion.yearError.tooEarly': {
    en: 'That looks too early. Check the year.',
    beanie: 'that looks too early. check the year.',
  },
  'planner.occasion.yearError.format': {
    en: 'Enter a four-digit year, like 1966.',
    beanie: 'enter a four-digit year, like 1966.',
  },
  'planner.birthday.source': {
    en: 'beanies works this out from the birthday on their profile, so there is nothing here to edit.',
    beanie:
      'beanies works this out from the birthday on their profile, so there is nothing here to edit.',
  },
  'planner.birthday.openProfile': { en: 'Open their profile', beanie: 'open their profile' },
  'nook.birthday': { en: "{name}'s Birthday", beanie: "{name}'s bean day" },
  'nook.birthdayWithAge': { en: "{name}'s {age} Birthday!", beanie: "{name}'s {age} bean day!" },
  'nook.taskCompleted': { en: 'completed a task', beanie: 'task completed' },
  'nook.spent': { en: 'Spent', beanie: 'spent' },
  'nook.received': { en: 'Received', beanie: 'received' },

  // Holiday briefing — day-of greetings (allowlist) + tomorrow heads-up.
  'nook.holiday.greeting.christmas': {
    en: 'Merry Christmas, beans',
    beanie: 'merry christmas, beans',
  },
  'nook.holiday.greeting.newYear': {
    en: 'Happy New Year, beans',
    beanie: 'happy new year, beans',
  },
  'nook.holiday.greeting.lunarNewYear': {
    en: 'Happy Lunar New Year, beans',
    beanie: 'happy lunar new year, beans',
  },
  'nook.holiday.greeting.easter': { en: 'Happy Easter, beans', beanie: 'happy easter, beans' },
  'nook.holiday.greeting.mothersDay': {
    en: "Happy Mother's Day, beans",
    beanie: "happy mother's day, beans",
  },
  'nook.holiday.greeting.fathersDay': {
    en: "Happy Father's Day, beans",
    beanie: "happy father's day, beans",
  },
  'nook.holiday.greeting.thanksgiving': {
    en: 'Happy Thanksgiving, beans',
    beanie: 'happy thanksgiving, beans',
  },
  'nook.holiday.greeting.diwali': {
    en: 'Happy Diwali, beans',
    beanie: 'happy diwali, beans',
  },
  'nook.holiday.greeting.eid': { en: 'Eid Mubarak, beans', beanie: 'eid mubarak, beans' },
  'nook.holiday.greeting.birthday': {
    en: 'Happy birthday, {name}!',
    beanie: 'happy birthday, {name}!',
  },
  'nook.holiday.birthday.caption': {
    en: "It's your special day",
    beanie: "it's your special day",
  },
  'nook.birthday.overlay': {
    en: 'Happy Birthday, {name}!',
    beanie: 'happy birthday, {name}!',
  },
  'nook.holiday.greeting.default': {
    en: 'Today is {holidayName}',
    beanie: 'today is {holidayName}',
  },
  'nook.holiday.banner.caption': {
    en: 'School and work may be off today',
    beanie: 'school and work may be off today',
  },
  'nook.holiday.tomorrow.message': {
    en: 'Tomorrow is {holidayName}',
    beanie: 'heads up: tomorrow is {holidayName}',
  },
  'nook.holiday.tomorrow.caption': {
    en: 'School and work may be off',
    beanie: 'school and work may be off',
  },

  // Mobile navigation — v3 bottom nav: 5 slots (Nook, Planning, Calendar,
  // Money, Pod). Calendar is the raised center one-tap leaf → /activities.
  'mobile.nook': { en: 'Nook', beanie: 'nook' },
  'mobile.planning': { en: 'Planning', beanie: 'planning' },
  'mobile.calendar': { en: 'Calendar', beanie: 'calendar' },
  'mobile.money': { en: 'Money', beanie: 'money' },
  'mobile.pod': { en: 'Pod', beanie: 'your pod' },
  'mobile.budget': { en: 'Budget', beanie: 'budget' },
  // v3 side-card hint copy. Each line is a one-line preview of what the
  // user finds on the route, capped at ~22 chars to never wrap on a
  // 360px phone. See docs/mockups/mobile-nav-bean-jar-v3.html.
  'mobileNav.hint.activities': { en: 'calendar & plans', beanie: 'calendar & plans' },
  'mobileNav.hint.todo': { en: 'shared family tasks', beanie: 'shared family tasks' },
  'mobileNav.hint.lists': { en: 'categorized family checklists', beanie: 'family checklists' },
  'mobileNav.hint.travel': { en: 'trips & ideas', beanie: 'trips & ideas' },
  'mobileNav.hint.overview': { en: 'your bottom line', beanie: 'your bottom line' },
  'mobileNav.hint.accounts': {
    en: 'checking, savings, cards',
    beanie: 'checking, savings, cards',
  },
  'mobileNav.hint.budgets': { en: 'tracked monthly', beanie: 'tracked monthly' },
  'mobileNav.hint.transactions': { en: 'income & expenses', beanie: 'income & expenses' },
  'mobileNav.hint.goals': { en: 'savings targets', beanie: 'savings targets' },
  'mobileNav.hint.assets': { en: 'home, cars, and more', beanie: 'home, cars, and more' },
  'mobileNav.hint.meetBeans': { en: 'everyone in the pod', beanie: 'everyone in the pod' },
  'mobileNav.hint.scrapbook': { en: 'photos & memories', beanie: 'photos & memories' },
  'mobileNav.hint.milestones': { en: 'big moments by year', beanie: 'big moments by year' },
  'mobileNav.hint.cookbook': { en: 'family recipes', beanie: 'family recipes' },
  'mobileNav.hint.safety': { en: 'meds, allergies, doses', beanie: 'meds, allergies, doses' },
  'mobileNav.hint.contacts': { en: 'contacts & info', beanie: 'contacts & info' },
  'mobile.menu': { en: 'Menu', beanie: 'menu' },
  'mobile.closeMenu': { en: 'Close menu', beanie: 'close menu' },
  'mobile.navigation': { en: 'Navigation', beanie: 'navigation' },
  'mobile.controls': { en: 'Controls', beanie: 'controls' },
  'mobile.viewingAll': { en: 'Viewing: All Members', beanie: 'viewing: all members' },

  // Google Drive integration
  'googleDrive.connecting': {
    en: 'Connecting to Google Drive...',
    beanie: 'connecting to google drive...',
  },
  'googleDrive.connected': { en: 'Connected to Google Drive', beanie: 'connected to google drive' },
  'googleDrive.disconnect': { en: 'Disconnect Google Drive', beanie: 'disconnect google drive' },
  'googleDrive.selectFile': {
    en: 'Select a pod from Google Drive',
    beanie: 'select a pod from google drive',
  },
  'googleDrive.noFilesFound': {
    en: 'No pod files found on Google Drive',
    beanie: 'no pod files found on google drive',
  },
  'googleDrive.reconnect': { en: 'Reconnect', beanie: 'reconnect' },
  // Unified Google reconnect prompt (tracker #62, commit 5) — one toast that
  // names what's disconnected (Drive, Calendar, or both) and reconnects in one
  // consent where possible.
  'reconnectPrompt.both.title': {
    en: 'Google Drive + Calendar disconnected',
    beanie: 'google drive + calendar disconnected',
  },
  'reconnectPrompt.both.body': {
    en: 'Reconnect once to restore saving and calendar sync.',
    beanie: 'reconnect once to restore saving and calendar sync.',
  },
  'reconnectPrompt.both.bodyMulti': {
    en: 'Reconnect to restore saving and calendar sync.',
    beanie: 'reconnect to restore saving and calendar sync.',
  },
  'reconnectPrompt.drive.title': {
    en: 'Google session expired',
    beanie: 'google session expired',
  },
  'reconnectPrompt.drive.body': {
    en: 'Reconnect to keep saving your family data.',
    beanie: 'reconnect to keep saving your family data.',
  },
  'reconnectPrompt.calendar.title': {
    en: 'Google Calendar disconnected',
    beanie: 'google calendar disconnected',
  },
  'reconnectPrompt.calendar.body': {
    en: 'Reconnect to keep your activities in sync.',
    beanie: 'reconnect to keep your activities in sync.',
  },
  // The same outage, told to a member who CANNOT repair it: no reconnect button
  // (it would open a consent screen for an account they don't have), and
  // dismissable, because an obstruction they can't clear blocks the whole app.
  // Real nouns throughout — someone who acts on a euphemism here leaves the
  // family's calendar broken.
  'calendarSync.toast.accountMismatch.title': {
    en: 'That is a different Google account',
    beanie: 'that is a different google account',
  },
  'calendarSync.toast.accountMismatch.message': {
    en: 'This calendar is connected to {account}. Sign in as that account to reconnect, or disconnect this calendar and connect the new one.',
    beanie:
      'this calendar is connected to {account}. sign in as that account to reconnect, or disconnect this calendar and connect the new one.',
  },
  'reconnectPrompt.calendar.noticeTitle': {
    en: 'Google Calendar is disconnected',
    beanie: 'google calendar is disconnected',
  },
  'reconnectPrompt.calendar.noticeBody': {
    en: 'New activities are not reaching Google. Ask {name} to reconnect it.',
    beanie: 'new activities are not reaching google. ask {name} to reconnect it.',
  },
  'reconnectPrompt.calendar.noticeBodyAccount': {
    en: 'New activities are not reaching Google. Ask whoever manages {account} to reconnect it.',
    beanie:
      'new activities are not reaching google. ask whoever manages {account} to reconnect it.',
  },
  'reconnectPrompt.calendar.noticeBodyUnknown': {
    en: 'New activities are not reaching Google. Ask whoever set up the calendar to reconnect it.',
    beanie:
      'new activities are not reaching google. ask whoever set up the calendar to reconnect it.',
  },
  'reconnectPrompt.action': { en: 'Reconnect', beanie: 'reconnect' },
  'reconnectPrompt.error': {
    en: "Reconnect didn't finish. Please try again.",
    beanie: "reconnect didn't finish. please try again.",
  },
  'reconnectPrompt.reconnected': {
    en: 'Reconnected to Google.',
    beanie: 'reconnected to google.',
  },
  'googleDrive.sessionExpired': {
    en: 'Google session expired. Reconnect to keep saving.',
    beanie: 'google session expired. reconnect to keep saving.',
  },
  'googleDrive.authFailed': {
    en: 'Google sign-in failed. Please try again.',
    beanie: 'google sign-in failed. please try again.',
  },
  /**
   * The person CLOSED or DECLINED the Google sign-in sheet. A decision, not a fault — so it must
   * not say "failed", which frames their own choice as a code error and tells them to retry
   * something that did exactly what they asked. Important surface (sign-in), so the `beanie`
   * value keeps the real nouns and only drops case.
   */
  'googleDrive.authCancelled': {
    en: 'Google sign-in was cancelled. You can try again whenever you like.',
    beanie: 'google sign-in was cancelled. you can try again whenever you like.',
  },
  'googleDrive.notConfigured': {
    en: 'Google Drive is not configured.',
    beanie: 'google drive is not configured.',
  },
  'googleDrive.offlineQueued': {
    en: 'Offline. Changes will save when you reconnect.',
    beanie: 'offline. changes will save when you reconnect.',
  },
  'googleDrive.loadError': {
    en: 'Failed to load from Google Drive',
    beanie: 'failed to load from google drive',
  },

  // Drive "Open with beanies.family" landing page (/open). Reached when the
  // user clicks "Open with" on a .beanpod file in Google Drive — see
  // OpenFromDrivePage.vue.
  'openFromDrive.title': { en: 'Opening from Drive', beanie: 'opening from drive' },
  'openFromDrive.loading': {
    en: 'counting beans from your drive...',
    beanie: 'counting beans from your drive...',
  },
  'openFromDrive.loadingHint': {
    en: "We're getting your family pod ready.",
    beanie: "we're getting your family pod ready.",
  },
  'openFromDrive.errorTitle': {
    en: "Couldn't open this pod",
    beanie: "couldn't open this pod",
  },
  'openFromDrive.invalidState': {
    en: "We couldn't read the file information from Drive. Try again from Drive's right-click menu, or sign in directly.",
    beanie:
      "we couldn't read the file information from drive. try again from drive's right-click menu, or sign in directly.",
  },
  'openFromDrive.loadFailed': {
    en: "We couldn't load this pod. The file may have been moved, deleted, or you may not have access to it.",
    beanie:
      "we couldn't load this pod. the file may have been moved, deleted, or you may not have access to it.",
  },
  'openFromDrive.driveNotConfigured': {
    en: "This build of beanies.family doesn't have Google Drive sync enabled. Sign in directly to use a local file instead.",
    beanie:
      "this build of beanies.family doesn't have google drive sync enabled. sign in directly to use a local file instead.",
  },
  'openFromDrive.unsupportedTitle': {
    en: "Can't open from Drive",
    beanie: "can't open from drive",
  },
  'openFromDrive.tryAgain': { en: 'Try again', beanie: 'try again' },
  'openFromDrive.continueWithGoogle': {
    en: 'Continue with Google',
    beanie: 'continue with google',
  },
  'openFromDrive.useDifferentFile': {
    en: 'or pick a different pod →',
    beanie: 'or pick a different pod →',
  },
  'openFromDrive.signIn': { en: 'Sign in to beanies.family', beanie: 'sign in to beanies.family' },
  'openFromDrive.popupBlockedTitle': {
    en: 'One more click to continue',
    beanie: 'one more click to continue',
  },
  'openFromDrive.popupBlockedHint': {
    en: "Your browser blocked the Google sign-in popup because it didn't follow a click. Tap Continue to bring it back.",
    beanie:
      "your browser blocked the google sign-in popup because it didn't follow a click. tap continue to bring it back.",
  },

  'googleDrive.filePickerTitle': {
    en: 'Your pods on Google Drive',
    beanie: 'your pods on google drive',
  },
  'googleDrive.lastModified': { en: 'Last modified', beanie: 'last modified' },
  'googleDrive.refresh': { en: 'Refresh', beanie: 'refresh' },
  'googleDrive.storageLabel': { en: 'Google Drive', beanie: 'google drive' },
  'googleDrive.fileCreated': {
    en: 'Your pod is planted! 🌱',
    beanie: 'your pod is planted! 🌱',
  },
  'googleDrive.fileCreatedSubtitle': {
    en: "Saved safely — let's add your family next.",
    beanie: "saved safely — let's add your family next.",
  },
  'googleDrive.fileLocation': {
    en: 'Location: beanies.family folder',
    beanie: 'location: beanies.family folder',
  },
  'googleDrive.openInDrive': { en: 'Open in Google Drive', beanie: 'open in google drive' },
  'googleDrive.savedTo': { en: 'Saved to Google Drive', beanie: 'saved to google drive' },
  'googleDrive.connectedAs': { en: 'Connected as {email}', beanie: 'connected as {email}' },
  'googleDrive.saveFailureTitle': {
    en: "Your data isn't being saved",
    beanie: "your data isn't being saved",
  },
  'googleDrive.saveFailureBody': {
    en: "Recent changes haven't been saved to Google Drive. Try refreshing the app.",
    beanie: "recent changes haven't been saved to google drive. try refreshing the app.",
  },
  'googleDrive.saveFailureRefresh': {
    en: 'Refresh app',
    beanie: 'refresh app',
  },
  'googleDrive.saveRetrying': {
    en: 'Save failed — retrying...',
    beanie: 'save failed — retrying...',
  },
  'googleDrive.fileNotFoundTitle': {
    en: 'Your data file was not found',
    beanie: "we can't find your family file",
  },
  'googleDrive.fileNotFoundBody': {
    en: "We couldn't find your data file in {email}'s Drive. It may have been deleted, moved, or you may be signed in with a different account.",
    beanie:
      "we couldn't find your family file in {email}'s drive. it may have been moved, deleted, or you may be signed in with a different account",
  },
  'googleDrive.thisAccount': {
    en: 'this account',
    beanie: 'this account',
  },
  'googleDrive.goToSettings': { en: 'Go to Settings', beanie: 'go to settings' },
  'googleDrive.fileNotFoundReselect': {
    en: 'Pick file from Drive',
    beanie: 'pick from drive',
  },
  'googleDrive.fileNotFoundReselectFailed': {
    en: "Couldn't load the picked file.",
    beanie: "couldn't load that file",
  },
  'googleDrive.reconnectFailed': {
    en: 'Could not reconnect. Try again.',
    beanie: "couldn't reconnect. try again",
  },
  'googleDrive.reconnected': {
    en: 'Reconnected — all data saved',
    beanie: 'reconnected — all data saved',
  },
  // ⚠️ RESTORED 2026-09-09, and the distinction from `googleDrive.reconnected`
  // above is the point. On the two Drive-RESTORE paths the reconnect succeeds and
  // the restore is then abandoned — nothing was saved and the user has to start
  // it again. Those sites were switched to the "all data saved" line, which told
  // them the opposite of both facts and dropped the only instruction that got
  // them out. Keep `googleDrive.reconnected` for the paths that really do reload
  // and re-arm (App.vue, silentReconnect).
  'settings.reconnectedTryAgain': {
    en: 'Reconnected to Google. Try loading the file again.',
    beanie: 'reconnected to google. try loading the file again.',
  },
  'googleDrive.noFilesHint': {
    en: 'Make sure the file is in a folder named "beanies.family" on this account.',
    beanie: 'check the beanies.family folder on this account',
  },
  'googleDrive.retrySearch': {
    en: 'Retry',
    beanie: 'try again',
  },
  'googleDrive.switchAccount': {
    en: 'Switch account',
    beanie: 'different account',
  },
  'sync.backgroundError': {
    en: 'Could not refresh from cloud. Using cached data.',
    beanie: 'could not refresh from the cloud. using the cached copy.',
  },
  'storage.localFile': { en: 'Local File', beanie: 'local file' },
  'storage.dropbox': { en: 'Dropbox', beanie: 'dropbox' },
  'storage.iCloud': { en: 'iCloud', beanie: 'icloud' },
  'storage.localFileWarningTitle': {
    en: 'A local file stays on this device',
    beanie: 'a local file stays on this device',
  },
  'storage.localFileWarning': {
    en: 'Only this device can open your pod unless you share the file yourself. Google Drive keeps everyone in sync.',
    beanie:
      'only this device can open your pod unless you share the file yourself. google drive keeps everyone in sync.',
  },
  'storage.localFileContinue': {
    en: 'Use a local file',
    beanie: 'use a local file',
  },
  'storage.useGoogleDriveInstead': {
    en: 'Use Google Drive instead',
    beanie: 'use google drive instead',
  },
  'storage.driveSyncsWithFamily': {
    en: 'Syncs with your whole family — on every device, automatically. Same encryption as a local file.',
    beanie:
      'syncs with your whole family — on every device, automatically. same encryption as a local file.',
  },
  'storage.connectGoogleDrive': {
    en: 'Connect Google Drive',
    beanie: 'connect google drive',
  },
  'storage.preferLocal': {
    en: 'Prefer to store your data locally on this device?',
    beanie: 'prefer to store your data locally on this device?',
  },
  'storage.useLocalInstead': {
    en: 'Use a local file instead',
    beanie: 'use a local file instead',
  },
  'storage.savingToLocalFile': {
    en: 'Saving to a local file on this device',
    beanie: 'saving to a local file on this device',
  },
  // Classified errors from LocalStorageProvider (see classifyFileError).
  // Kept generic so they apply equally to read and write paths.
  'storage.localFilePermissionLost': {
    en: 'Browser revoked file access. Please re-select your .beanpod file.',
    beanie: 'browser revoked file access. please re-select your .beanpod file.',
  },
  'storage.localFileDiskFull': {
    en: 'Your disk is full. Free up space and try again.',
    beanie: 'your disk is full. free up space and try again.',
  },
  'storage.localFileCorrupted': {
    en: "Couldn't read the file — it may be corrupted or another app is editing it.",
    beanie: "couldn't read the file — it may be corrupted or another app is editing it.",
  },
  'storage.localFileWriteFailed': {
    en: "Couldn't save your data file. Try again, or check the browser console for details.",
    beanie: "couldn't save your data file. try again, or check the browser console for details.",
  },
  'storage.localFileConflictDetected': {
    en: 'This file looks like a conflict copy from your cloud-storage provider. Beanies will merge it on load — you can delete the duplicate after.',
    beanie:
      'this file looks like a conflict copy from your cloud-storage provider. beanies will merge it on load — you can delete the duplicate after.',
  },
  'storage.comingSoon': { en: 'Coming Soon', beanie: 'coming soon' },
  'storage.recommended': { en: 'Recommended', beanie: 'recommended' },

  // Family Planner
  'planner.title': { en: 'Family Planner', beanie: 'beanie planner' },
  'planner.subtitle': {
    en: '{month} — {count} activities',
    beanie: '{month} — {count} activities',
  },
  'planner.addActivity': { en: 'Add Activity', beanie: 'new activity' },
  'planner.calendarNudge.title': {
    en: 'See these in your calendar too',
    beanie: 'see these in your calendar too',
  },
  'planner.calendarNudge.subtitle': {
    en: "Link your calendar and your family's plans show up there automatically.",
    beanie: "link your calendar and your family's plans show up there automatically.",
  },
  'planner.calendarNudge.connect': { en: 'Connect', beanie: 'connect' },
  'planner.calendarNudge.dismiss': { en: 'Dismiss', beanie: 'dismiss' },
  'planner.segmentDeparture': { en: 'Departure', beanie: 'departure' },
  'planner.segmentArrival': { en: 'Arrival', beanie: 'arrival' },
  'planner.segmentDepartureShort': { en: 'Dep', beanie: 'dep' },
  'planner.segmentArrivalShort': { en: 'Arr', beanie: 'arr' },
  'planner.editActivity': { en: 'Edit Activity', beanie: 'edit activity' },
  'planner.editingOccurrence': {
    en: 'Editing occurrence on {date}',
    beanie: 'editing this bean on {date}',
  },
  'planner.newActivity': { en: 'New Activity', beanie: 'new beanie activity' },
  'planner.deleteActivity': { en: 'Delete Activity', beanie: 'delete activity' },
  'planner.deleteConfirm': {
    en: 'Are you sure you want to delete this activity?',
    beanie: 'are you sure you want to delete this activity?',
  },
  // Delete a single session of a recurring activity (cancel this occurrence — never restore).
  'planner.deleteSession.title': { en: 'Delete this session?', beanie: 'delete this session?' },
  'planner.deleteSession.message': {
    en: 'Only this one is removed; the rest of the series stays.',
    beanie: 'only this one is removed; the rest of the series stays.',
  },
  // Context banner + reset-to-series action on a moved/edited single occurrence.
  'planner.override.movedFrom': { en: 'Moved from {date}.', beanie: 'moved from {date}.' },
  'planner.override.editedOnly': {
    en: 'Edited just for this session.',
    beanie: 'edited just for this session.',
  },
  'planner.reset.label': { en: 'Reset to series', beanie: 'reset to series' },
  'planner.reset.labelMoved': { en: 'Reset to series time', beanie: 'reset to series time' },
  'planner.reset.title': { en: 'Reset this session?', beanie: 'reset this session?' },
  'planner.reset.message': { en: 'Undo this one-off change.', beanie: 'undo this one-off change.' },
  'planner.reset.detailMoved': {
    en: 'It goes back to {date} and your one-off change is removed.',
    beanie: 'it goes back to {date} and your one-off change is removed.',
  },
  'planner.reset.detailEdited': {
    en: 'It goes back to the series default and your changes to it are removed.',
    beanie: 'it goes back to the series default and your changes to it are removed.',
  },
  'planner.reset.confirm': { en: 'Reset', beanie: 'reset' },
  'planner.sessionActionFailed.title': {
    en: 'Couldn’t update this session',
    beanie: 'couldn’t update this session',
  },
  'planner.sessionActionFailed.message': {
    en: 'Something went wrong — please try again.',
    beanie: 'something went wrong — please try again.',
  },
  'planner.scopeEditFailed.title': {
    en: "Couldn't move that",
    beanie: "couldn't move that",
  },
  'planner.scopeEditFailed.message': {
    en: "This plan's series couldn't be found, so the new date wasn't saved. Close and reopen the plan, then try again.",
    beanie:
      "this plan's series couldn't be found, so the new date wasn't saved. close and reopen the plan, then try again.",
  },
  'planner.multiDayMoveBlocked.title': {
    en: 'This activity repeats on multiple days each week',
    beanie: 'this activity repeats on multiple days each week',
  },
  'planner.multiDayMoveBlocked.message': {
    en: 'Moving one session can’t change the whole series. To move only this session, choose “This occurrence only”. To change the schedule, open the activity and edit the days it repeats on.',
    beanie:
      'moving one session can’t change the whole series. to move only this session, choose “this occurrence only”. to change the schedule, open the activity and edit the days it repeats on.',
  },
  // Calendar drag and drop (#142): drop toasts, refusals and screen-reader announcements.
  'planner.drag.moved': { en: 'Moved {title} to {when}', beanie: 'moved {title} to {when}' },
  /** The drop toast when its full title could not be built (the move is saved either way). */
  'planner.drag.movedPlain': { en: 'Moved {title}', beanie: 'moved {title}' },
  'planner.drag.movedSeries': {
    en: 'Moved {title} and later sessions to {when}',
    beanie: 'moved {title} and later sessions to {when}',
  },
  'planner.drag.resized': {
    en: '{title} now ends at {time}',
    beanie: '{title} now ends at {time}',
  },
  'planner.drag.reassigned': {
    en: 'Moved {title} to {member}, {when}',
    beanie: 'moved {title} to {member}, {when}',
  },
  'planner.drag.tooShort': {
    en: 'An activity needs at least 15 minutes',
    beanie: 'an activity needs at least 15 minutes',
  },
  'planner.drag.crossesMidnight': {
    en: 'To run past midnight, open the activity and set its end',
    beanie: 'to run past midnight, open the activity and set its end',
  },
  'planner.drag.googleUnchanged': {
    en: "Google's copy wasn't changed: your family doesn't own that event",
    beanie: "google's copy wasn't changed: your family doesn't own that event",
  },
  'planner.drag.a11y.lifted': {
    en: 'Picked up {title}. Use the arrow keys to move, Enter to drop, Escape to cancel.',
    beanie: 'picked up {title}. use the arrow keys to move, enter to drop, escape to cancel.',
  },
  'planner.drag.a11y.over': { en: 'Over {when}', beanie: 'over {when}' },
  'planner.drag.a11y.dropped': {
    en: 'Dropped {title} on {when}',
    beanie: 'dropped {title} on {when}',
  },
  'planner.drag.a11y.cancelled': { en: 'Move cancelled', beanie: 'move cancelled' },
  'planner.drag.a11y.dragHint': { en: 'Press Space to move', beanie: 'press space to move' },
  'planner.addAnotherActivity': {
    en: '+ add another activity',
    beanie: '+ add another activity',
  },
  'planner.viewCreatedActivity': { en: 'View Activity', beanie: 'view activity' },
  'planner.activityCreatedTitle': {
    en: 'Activity Created',
    beanie: 'activity created',
  },
  'planner.activityCreatedMessage': {
    en: 'Your activity has been created!',
    beanie: 'your activity has been created!',
  },
  'planner.noActivities': { en: 'No activities yet', beanie: 'no activities yet' },
  'planner.noActivitiesHint': {
    en: 'Add your first family activity to get started!',
    beanie: 'add your first family activity to get started!',
  },
  'planner.today': { en: 'Today', beanie: 'today' },
  'planner.homeTimeZoneNote': { en: 'Times are in {zone}', beanie: 'times are in {zone}' },
  'planner.prevPeriod': { en: 'Previous period', beanie: 'previous period' },
  'planner.nextPeriod': { en: 'Next period', beanie: 'next period' },
  'planner.openAgenda': { en: 'Open agenda view', beanie: 'open agenda view' },
  'planner.inactiveActivities': { en: 'Inactive Activities', beanie: 'inactive activities' },
  'planner.noInactive': { en: 'No inactive activities', beanie: 'no inactive activities' },
  'planner.showInactive': { en: 'Show inactive', beanie: 'show inactive' },
  // Inactive Activities list: skipped dates folded under their series
  'planner.inactive.skipped.one': {
    en: '{count} skipped date',
    beanie: '{count} skipped date',
  },
  'planner.inactive.skipped.other': {
    en: '{count} skipped dates',
    beanie: '{count} skipped dates',
  },
  'planner.comingSoon': { en: 'Coming soon', beanie: 'coming soon' },
  'planner.tasksDue': { en: 'Tasks Due', beanie: 'tasks due' },
  'planner.allDay': { en: 'All Day', beanie: 'all day' },
  'planner.allDayHint': {
    en: 'No specific start or end time',
    beanie: 'no specific start or end time',
  },
  'planner.agenda': { en: 'Agenda', beanie: 'agenda' },

  // Planner — Month grid chip overflow + mobile legend + week separators
  'planner.moreEvents': { en: '{count} more activities', beanie: '{count} more activities' },
  'planner.moreEventsShort': { en: 'more', beanie: 'more' },
  'planner.weekThis': { en: 'This week', beanie: 'this week' },
  'planner.weekNext': { en: 'Next week', beanie: 'next week' },
  'planner.weekUpcoming': { en: 'Upcoming', beanie: 'upcoming' },
  'planner.weekLast': { en: 'Last week', beanie: 'last week' },
  'planner.weekEarlier': { en: 'Earlier', beanie: 'earlier' },

  // Planner — View toggle
  'planner.view.month': { en: 'Month', beanie: 'month' },
  'planner.view.week': { en: 'Week', beanie: 'week' },
  'planner.view.day': { en: 'Day', beanie: 'day' },
  'planner.view.agenda': { en: 'Agenda', beanie: 'agenda' },
  'planner.nothingPlanned': { en: 'Nothing planned', beanie: 'nothing planned' },
  // #141: a day's item count (`dayCountLabel`); the zero case is `planner.nothingPlanned`.
  'planner.dayRow.count.one': { en: '1 thing on', beanie: '1 thing on' },
  'planner.dayRow.count.other': { en: '{count} things on', beanie: '{count} things on' },
  // #141: the phone day row's header hint (a second tap on the day opens the Day view).
  'planner.dayRow.tapAgain': { en: 'Tap again for the day', beanie: 'tap again for the day' },
  'planner.dayRow.close': { en: 'Close Day', beanie: 'close day' },
  // #141: the desktop month grid's density menu and day-numeral label.
  'planner.monthGrid.densityLabel': { en: 'Density', beanie: 'density' },
  'planner.monthGrid.compact': { en: 'Compact', beanie: 'compact' },
  'planner.monthGrid.comfortable': { en: 'Comfortable', beanie: 'comfortable' },
  'planner.monthGrid.hideTimes': { en: 'Hide Times', beanie: 'hide times' },
  'planner.monthGrid.hideSoloFaces': {
    en: 'Hide Faces on Solo Chips',
    beanie: 'hide faces on solo chips',
  },
  'planner.monthGrid.openDay': { en: 'Open {date}', beanie: 'open {date}' },
  // #141: the phone month grid's densities (Faces · Bars · Titles), chosen in Settings or by pinch.
  'planner.monthGrid.faces': { en: 'Faces', beanie: 'faces' },
  'planner.monthGrid.bars': { en: 'Bars', beanie: 'bars' },
  'planner.monthGrid.titles': { en: 'Titles', beanie: 'titles' },
  // #141: the phone M pill's accessible name, naming the current mode and the flip.
  'planner.monthMode.showList': {
    en: 'Month, grid. Tap again for the list',
    beanie: 'month, grid. tap again for the list',
  },
  'planner.monthMode.showGrid': {
    en: 'Month, list. Tap again for the grid',
    beanie: 'month, list. tap again for the grid',
  },
  'planner.tripRibbonLabel': { en: 'Coming up', beanie: 'coming up' },
  'planner.tripRibbonHide': { en: 'Hide upcoming trips', beanie: 'hide trips' },
  'planner.tripRibbonShow': { en: 'Show upcoming trips', beanie: 'show trips' },
  'planner.tripsOne': { en: '1 trip', beanie: '1 trip' },
  'planner.tripsMany': { en: '{n} trips', beanie: '{n} trips' },
  'planner.peekNextWeek': { en: 'Peek next week', beanie: 'peek next week' },

  // Planner — Activity Category Groups
  'planner.group.appointments': { en: 'Appointments', beanie: 'appointments' },
  'planner.group.competitions': { en: 'Competitions', beanie: 'competitions' },
  'planner.group.educational': { en: 'Educational', beanie: 'educational' },
  'planner.group.food': { en: 'Food', beanie: 'food' },
  'planner.group.fun': { en: 'Fun', beanie: 'fun' },
  'planner.group.lessons': { en: 'Lessons', beanie: 'lessons' },
  'planner.group.occasions': { en: 'Occasions', beanie: 'special days' },
  'planner.group.party': { en: 'Party', beanie: 'party' },
  'planner.group.pets': { en: 'Pets', beanie: 'pets' },
  'planner.group.religious': { en: 'Religious', beanie: 'religious' },
  'planner.group.school': { en: 'School', beanie: 'school' },
  'planner.group.social': { en: 'Social', beanie: 'social' },
  'planner.group.sports': { en: 'Sports', beanie: 'sports' },
  'planner.group.work': { en: 'Work', beanie: 'work' },
  'planner.group.other': { en: 'Other', beanie: 'other' },

  // Planner — Activity Categories
  'planner.category.dentist': { en: 'Dentist', beanie: 'dentist' },
  'planner.category.doctor': { en: 'Doctor', beanie: 'doctor' },
  'planner.category.eye_exam': { en: 'Eye Exam', beanie: 'eye exam' },
  'planner.category.haircut': { en: 'Haircut', beanie: 'haircut' },
  'planner.category.therapy': { en: 'Therapy', beanie: 'therapy' },
  'planner.category.other_appointment': { en: 'Other Appointment', beanie: 'other appointment' },
  'planner.category.cubing': { en: 'Cubing Competition', beanie: 'cubing competition' },
  'planner.category.gymnastics_competition': {
    en: 'Gymnastics Competition',
    beanie: 'gymnastics competition',
  },
  'planner.category.math_competition': { en: 'Math Competition', beanie: 'math competition' },
  'planner.category.spelling_bee': { en: 'Spelling Bee', beanie: 'spelling bee' },
  'planner.category.swimming_competition': {
    en: 'Swimming Competition',
    beanie: 'swimming competition',
  },
  'planner.category.track_field': { en: 'Track & Field', beanie: 'track & field' },
  'planner.category.other_competition': { en: 'Other Competition', beanie: 'other competition' },
  'planner.category.language': { en: 'Language', beanie: 'language' },
  'planner.category.math': { en: 'Math', beanie: 'math' },
  'planner.category.science': { en: 'Science', beanie: 'science' },
  'planner.category.tutoring': { en: 'Tutoring', beanie: 'tutoring' },
  'planner.category.other_educational': { en: 'Other Educational', beanie: 'other educational' },
  'planner.category.brunch': { en: 'Brunch', beanie: 'brunch' },
  'planner.category.coffee': { en: 'Coffee', beanie: 'coffee' },
  'planner.category.dining_out': { en: 'Dining Out', beanie: 'dining out' },
  'planner.category.drinks': { en: 'Drinks', beanie: 'drinks' },
  'planner.category.picnic': { en: 'Picnic', beanie: 'picnic' },
  'planner.category.other_food': { en: 'Other Food', beanie: 'other food' },
  'planner.category.arcade': { en: 'Arcade', beanie: 'arcade' },
  'planner.category.beach': { en: 'Beach', beanie: 'beach' },
  'planner.category.bowling': { en: 'Bowling', beanie: 'bowling' },
  'planner.category.concert': { en: 'Concert', beanie: 'concert' },
  'planner.category.festival': { en: 'Festival / Fair', beanie: 'festival / fair' },
  'planner.category.movie': { en: 'Movie', beanie: 'movie' },
  'planner.category.museum': { en: 'Museum', beanie: 'museum' },
  'planner.category.playground': { en: 'Playground / Park', beanie: 'playground / park' },
  'planner.category.pool': { en: 'Pool / Swim', beanie: 'pool / swim' },
  'planner.category.show': { en: 'Show / Musical', beanie: 'show / musical' },
  'planner.category.sporting_event': { en: 'Sporting Event', beanie: 'sporting event' },
  'planner.category.theme_park': { en: 'Theme Park', beanie: 'theme park' },
  'planner.category.zoo': { en: 'Zoo / Aquarium', beanie: 'zoo / aquarium' },
  'planner.category.other_entertainment': { en: 'Other Fun Thing', beanie: 'other fun thing' },
  'planner.category.art': { en: 'Art', beanie: 'art' },
  'planner.category.chess': { en: 'Chess', beanie: 'chess' },
  'planner.category.coding': { en: 'Coding / Robotics', beanie: 'coding / robotics' },
  'planner.category.dance': { en: 'Dance / Ballet', beanie: 'dance / ballet' },
  'planner.category.drama': { en: 'Drama / Acting', beanie: 'drama / acting' },
  'planner.category.drum': { en: 'Drum', beanie: 'drum' },
  'planner.category.guitar': { en: 'Guitar', beanie: 'guitar' },
  'planner.category.music': { en: 'Music', beanie: 'music' },
  'planner.category.piano': { en: 'Piano', beanie: 'piano' },
  'planner.category.voice': { en: 'Singing / Voice', beanie: 'singing / voice' },
  'planner.category.swimming': { en: 'Swimming', beanie: 'swimming' },
  'planner.category.trumpet': { en: 'Trumpet', beanie: 'trumpet' },
  'planner.category.other_lesson': { en: 'Other Lesson', beanie: 'other lesson' },
  'planner.category.anniversary': { en: 'Anniversary', beanie: 'anniversary' },
  'planner.category.baby_shower': { en: 'Baby Shower', beanie: 'baby shower' },
  'planner.category.bar_mitzvah': { en: 'Bar Mitzvah', beanie: 'bar mitzvah' },
  'planner.category.birthday': { en: 'Birthday Party', beanie: 'birthday party' },
  'planner.category.graduation': { en: 'Graduation', beanie: 'graduation' },
  'planner.category.wedding': { en: 'Wedding', beanie: 'wedding' },
  'planner.category.other_celebration': { en: 'Other Celebration', beanie: 'other celebration' },
  'planner.category.occasion_birthday': { en: 'Birthday', beanie: 'birthday' },
  'planner.category.remembrance': { en: 'Remembrance', beanie: 'remembrance' },
  'planner.category.other_occasion': { en: 'Other Occasion', beanie: 'other occasion' },
  'planner.category.pet_grooming': { en: 'Grooming', beanie: 'grooming' },
  'planner.category.vet': { en: 'Vet', beanie: 'vet' },
  'planner.category.other_pet': { en: 'Other Pet', beanie: 'other pet' },
  'planner.category.religious_class': { en: 'Religious Class', beanie: 'religious class' },
  'planner.category.worship': { en: 'Worship / Service', beanie: 'worship / service' },
  'planner.category.other_religious': { en: 'Other Religious', beanie: 'other religious' },
  'planner.category.after_school': { en: 'After School Activity', beanie: 'after school activity' },
  'planner.category.field_trip': { en: 'Field Trip', beanie: 'field trip' },
  'planner.category.school_recital': {
    en: 'School Recital / Presentation',
    beanie: 'school recital / presentation',
  },
  'planner.category.other_school': { en: 'Other School Activity', beanie: 'other school activity' },
  'planner.category.date_night': { en: 'Date Night', beanie: 'date night' },
  'planner.category.family_visit': { en: 'Family Visit', beanie: 'family visit' },
  'planner.category.playdate': { en: 'Playdate', beanie: 'playdate' },
  'planner.category.other_social': { en: 'Other Social', beanie: 'other social' },
  'planner.category.badminton': { en: 'Badminton', beanie: 'badminton' },
  'planner.category.baseball': { en: 'Baseball', beanie: 'baseball' },
  'planner.category.softball': { en: 'Softball', beanie: 'softball' },
  'planner.category.basketball': { en: 'Basketball', beanie: 'basketball' },
  'planner.category.football': { en: 'Football', beanie: 'football' },
  'planner.category.golf_activity': { en: 'Golf', beanie: 'golf' },
  'planner.category.gymnastics': { en: 'Gymnastics', beanie: 'gymnastics' },
  'planner.category.mma': { en: 'MMA', beanie: 'mma' },
  'planner.category.multi_sport': { en: 'Multi Sport', beanie: 'multi sport' },
  'planner.category.rugby': { en: 'Rugby', beanie: 'rugby' },
  'planner.category.soccer': { en: 'Soccer', beanie: 'soccer' },
  'planner.category.taekwondo': { en: 'Taekwondo', beanie: 'taekwondo' },
  'planner.category.tennis': { en: 'Tennis', beanie: 'tennis' },
  'planner.category.gym_activity': { en: 'Training', beanie: 'training' },
  'planner.category.yoga_activity': { en: 'Yoga / Pilates', beanie: 'yoga / pilates' },
  'planner.category.other_sports_activity': { en: 'Other Sports', beanie: 'other sports' },
  'planner.category.conference': { en: 'Conference', beanie: 'conference' },
  'planner.category.networking': { en: 'Networking', beanie: 'networking' },
  'planner.category.work_party': { en: 'Office Party', beanie: 'office party' },
  'planner.category.team_building': {
    en: 'Team Building / Outing',
    beanie: 'team building / outing',
  },
  'planner.category.work_dinner': { en: 'Work Dinner', beanie: 'work dinner' },
  'planner.category.work_drinks': { en: 'Work Drinks', beanie: 'work drinks' },
  'planner.category.other_work': { en: 'Other Work', beanie: 'other work' },
  'planner.category.other_activity': { en: 'Other Activity', beanie: 'other activity' },

  // Planner — Recurrence labels
  'planner.recurrence.weekly': { en: 'Weekly', beanie: 'weekly' },
  'planner.recurrence.daily': { en: 'Daily', beanie: 'daily' },
  'planner.recurrence.monthly': { en: 'Monthly', beanie: 'monthly' },
  'planner.recurrence.yearly': { en: 'Yearly', beanie: 'yearly' },
  'planner.recurrence.none': { en: 'One-time', beanie: 'one-time' },
  'planner.recurrence.biweekly': { en: 'Every 2 weeks', beanie: 'every 2 weeks' },
  'planner.recurrence.monthly-by-day': { en: 'Monthly by day', beanie: 'monthly by day' },
  // Used inside the weekly recurrence summary, e.g. "Weekly on Mon, Wed, Fri".
  'planner.recurrence.onSeparator': { en: 'on', beanie: 'on' },
  // Shown on disabled non-weekly chips when the user has selected multiple
  // days of the week — biweekly + monthly variants are single-anchor by
  // design, so they can't honour multi-day selection.
  'planner.recurrence.multiDayWeeklyOnlyHint': {
    en: 'Pick just one day of the week to use this option',
    beanie: 'pick just one day of the week to use this option',
  },

  // Short weekday names used by recurrence summaries (Sunday-first per JS Date).
  'planner.weekday.short.sun': { en: 'Sun', beanie: 'sun' },
  'planner.weekday.short.mon': { en: 'Mon', beanie: 'mon' },
  'planner.weekday.short.tue': { en: 'Tue', beanie: 'tue' },
  'planner.weekday.short.wed': { en: 'Wed', beanie: 'wed' },
  'planner.weekday.short.thu': { en: 'Thu', beanie: 'thu' },
  'planner.weekday.short.fri': { en: 'Fri', beanie: 'fri' },
  'planner.weekday.short.sat': { en: 'Sat', beanie: 'sat' },

  // Recurrence pill labels that include start-date-derived anchors.
  // `{date}` is replaced with an ordinal day-of-month string (e.g. "14th").
  // `{ordinal}` is replaced with a weekday ordinal (e.g. "2nd" or "last").
  // `{day}` is replaced with a short weekday name (e.g. "Tue").
  'planner.frequencyChip.monthlyOnDate': {
    en: 'Monthly on the {date}',
    beanie: 'monthly on the {date}',
  },
  'planner.frequencyChip.monthlyOnDay': {
    en: 'Monthly on the {ordinal} {day}',
    beanie: 'monthly on the {ordinal} {day}',
  },

  // ── Unified recurrence picker (#70) — shared across transactions,
  // activities and lists. `desc.*` are the composable summary fragments used by
  // `describeRule`; the rest are the picker's control labels.
  'recurrence.repeats': { en: 'Repeats', beanie: 'repeats' },
  'recurrence.resets': { en: 'Resets', beanie: 'resets' },
  'recurrence.mode.simple': { en: 'Simple', beanie: 'simple' },
  'recurrence.mode.custom': { en: 'Custom', beanie: 'custom' },
  'recurrence.mode.simpleTag': { en: 'common cadences', beanie: 'common cadences' },
  'recurrence.mode.customTag': { en: 'every N · advanced', beanie: 'every n · advanced' },
  'recurrence.cadence.daily': { en: 'Daily', beanie: 'daily' },
  'recurrence.cadence.weekly': { en: 'Weekly', beanie: 'weekly' },
  'recurrence.cadence.biweekly': { en: 'Every 2 weeks', beanie: 'every 2 weeks' },
  'recurrence.cadence.monthly': { en: 'Monthly', beanie: 'monthly' },
  'recurrence.cadence.yearly': { en: 'Yearly', beanie: 'yearly' },
  'recurrence.customEvery': { en: 'Repeat every', beanie: 'repeat every' },
  'recurrence.resetEvery': { en: 'Reset every', beanie: 'reset every' },
  'recurrence.unit.days': { en: 'days', beanie: 'days' },
  'recurrence.unit.weeks': { en: 'weeks', beanie: 'weeks' },
  'recurrence.unit.months': { en: 'months', beanie: 'months' },
  'recurrence.unit.years': { en: 'years', beanie: 'years' },
  'recurrence.ctx.days': { en: 'On which days?', beanie: 'on which days?' },
  'recurrence.ctx.day': { en: 'On which day?', beanie: 'on which day?' },
  'recurrence.ctx.monthly': {
    en: 'How should it land each month?',
    beanie: 'how should it land each month?',
  },
  'recurrence.weekdayHint': { en: 'Pick one or more', beanie: 'pick one or more' },
  'recurrence.monthly.onDate': { en: 'on the {date}', beanie: 'on the {date}' },
  'recurrence.monthly.onDay': { en: 'on the {ordinal} {day}', beanie: 'on the {ordinal} {day}' },
  'recurrence.monthly.lastDay': { en: 'on the last day', beanie: 'on the last day' },
  'recurrence.monthly.clampHint': {
    en: 'Months without a {date} use the last day.',
    beanie: 'months without a {date} use the last day.',
  },
  'recurrence.monthly.dateSub': { en: 'same date each month', beanie: 'same date each month' },
  'recurrence.monthly.daySub': { en: 'same weekday each month', beanie: 'same weekday each month' },
  'recurrence.startHint': {
    en: 'Based on your start date, {date}',
    beanie: 'based on your start date, {date}',
  },
  'recurrence.a11y.decrease': { en: 'Decrease', beanie: 'decrease' },
  'recurrence.a11y.increase': { en: 'Increase', beanie: 'increase' },
  'recurrence.a11y.unit': { en: 'Unit', beanie: 'unit' },
  'recurrence.ends': { en: 'Ends', beanie: 'ends' },
  'recurrence.ends.never': { en: 'never', beanie: 'never' },
  'recurrence.ends.onDate': { en: 'on a date', beanie: 'on a date' },
  'recurrence.ends.after': { en: 'after a number of times', beanie: 'after a number of times' },
  'recurrence.ends.times': { en: 'times', beanie: 'times' },
  'recurrence.desc.daily': { en: 'every day', beanie: 'every day' },
  'recurrence.desc.everyNDays': { en: 'every {n} days', beanie: 'every {n} days' },
  'recurrence.desc.weeklyOn': { en: 'weekly on {days}', beanie: 'weekly on {days}' },
  'recurrence.desc.everyNWeeksOn': {
    en: 'every {n} weeks on {days}',
    beanie: 'every {n} weeks on {days}',
  },
  'recurrence.desc.monthlyOnDate': {
    en: 'monthly on the {date}',
    beanie: 'monthly on the {date}',
  },
  'recurrence.desc.everyNMonthsOnDate': {
    en: 'every {n} months on the {date}',
    beanie: 'every {n} months on the {date}',
  },
  'recurrence.desc.monthlyOnDay': {
    en: 'monthly on the {ordinal} {day}',
    beanie: 'monthly on the {ordinal} {day}',
  },
  'recurrence.desc.everyNMonthsOnDay': {
    en: 'every {n} months on the {ordinal} {day}',
    beanie: 'every {n} months on the {ordinal} {day}',
  },
  'recurrence.desc.yearlyOn': { en: 'every year on {date}', beanie: 'every year on {date}' },
  'recurrence.desc.everyNYearsOn': {
    en: 'every {n} years on {date}',
    beanie: 'every {n} years on {date}',
  },
  'recurrence.desc.lastDay': { en: 'last day', beanie: 'last day' },
  'recurrence.desc.untilDate': { en: 'until {date}', beanie: 'until {date}' },
  'recurrence.desc.timesN': { en: '{n} times', beanie: '{n} times' },
  'recurrence.desc.atTime': { en: '{cadence} at {time}', beanie: '{cadence} at {time}' },
  'recurrence.notifyParents.title': { en: 'Keep Parents Posted', beanie: 'keep parents posted' },
  'recurrence.notifyParents.hintOff': {
    en: 'Off. Grown-ups see this routine only if it has a set time that passes unticked.',
    beanie: 'off. grown-ups see this routine only if it has a set time that passes unticked.',
  },
  'recurrence.notifyParents.hintOn': {
    en: 'On. Grown-ups see this routine every time, in their briefing and reminders.',
    beanie: 'on. grown-ups see this routine every time, in their briefing and reminders.',
  },
  'recurrence.notifyParents.adultsOnly': {
    en: 'Only a grown-up can change Keep Parents Posted.',
    beanie: 'only a grown-up can change keep parents posted.',
  },

  // Planner — Fee schedule labels
  'planner.fee.none': { en: 'No fees', beanie: 'no fees' },
  'planner.fee.per_session': { en: 'Each', beanie: 'each' },
  'planner.fee.weekly': { en: 'Weekly', beanie: 'weekly' },
  'planner.fee.monthly': { en: 'Monthly', beanie: 'monthly' },
  'planner.fee.quarterly': { en: 'Quarterly', beanie: 'quarterly' },
  'planner.fee.yearly': { en: 'Yearly', beanie: 'yearly' },
  'planner.fee.custom': { en: 'Custom', beanie: 'custom' },
  'planner.fee.all': { en: 'All', beanie: 'all' },
  'planner.fee.allDisabledHint': {
    en: 'Set an end date to use this option',
    beanie: 'set an end date to use this option',
  },
  'planner.fee.termly': { en: 'Per Term', beanie: 'per term' },
  'planner.fee.calculatedMonthly': { en: 'Monthly Charge', beanie: 'monthly charge' },
  'planner.fee.totalCost': { en: 'Total Cost', beanie: 'total cost' },
  'planner.fee.perSessionBreakdown': { en: 'Per Session', beanie: 'per session' },
  'planner.fee.monthlyCalcHint': {
    en: 'Calculated monthly equivalent based on your fee schedule. Linked transactions always use this monthly amount for consistent tracking.',
    beanie:
      'Calculated monthly equivalent based on your fee schedule. Linked transactions always use this monthly amount for consistent tracking.',
  },
  'planner.fee.scheduleHintIntro': {
    en: 'How often you pay this fee:',
    beanie: 'how often you pay this fee:',
  },
  'planner.fee.scheduleHintPerSession': {
    en: 'Each — charged per session the activity occurs',
    beanie: 'each — charged per session the activity occurs',
  },
  'planner.fee.scheduleHintWeekly': {
    en: 'Weekly — a fixed charge every week',
    beanie: 'weekly — a fixed charge every week',
  },
  'planner.fee.scheduleHintMonthly': {
    en: 'Monthly — a fixed charge every month',
    beanie: 'monthly — a fixed charge every month',
  },
  'planner.fee.scheduleHintQuarterly': {
    en: 'Quarterly — a fixed charge every 3 months',
    beanie: 'quarterly — a fixed charge every 3 months',
  },
  'planner.fee.scheduleHintYearly': {
    en: 'Yearly — a fixed charge once per year',
    beanie: 'yearly — a fixed charge once per year',
  },
  'planner.fee.scheduleHintCustom': {
    en: 'Custom — a set amount every N weeks or months',
    beanie: 'custom — a set amount every N weeks or months',
  },
  'planner.fee.scheduleHintAll': {
    en: 'All Sessions — one upfront payment covering every session from start to end date. Creates a one-time transaction instead of a recurring one',
    beanie:
      'all sessions — one upfront payment covering every session from start to end date. creates a one-time transaction instead of a recurring one',
  },
  'planner.fee.customPeriod': { en: 'Every', beanie: 'every' },
  // The custom fee period's field NAME (the toast prints it); `customPeriod` is the inline "Every".
  'planner.fee.customPeriodLabel': { en: 'Custom Period', beanie: 'custom period' },
  'planner.fee.weeks': { en: 'Weeks', beanie: 'weeks' },
  'planner.fee.months': { en: 'Months', beanie: 'months' },

  // Planner — Form fields
  'planner.field.title': { en: 'Activity Title', beanie: 'activity title' },
  'planner.field.date': { en: 'Start Date', beanie: 'start date' },
  'planner.field.dateOnly': { en: 'Date', beanie: 'date' },
  'planner.field.endDate': { en: 'End Date', beanie: 'end date' },
  'planner.field.lasts': { en: 'Lasts', beanie: 'lasts' },
  'planner.field.lastsUnit.one': { en: 'day', beanie: 'day' },
  'planner.field.lastsUnit.other': { en: 'days', beanie: 'days' },
  'planner.field.lastsDays.other': { en: '{n} days', beanie: '{n} days' },
  'planner.validation.lastsRange': {
    en: 'Enter a number from 1 to {max}, so each repeat ends before the next one starts.',
    beanie: 'enter a number from 1 to {max}, so each repeat ends before the next one starts.',
  },
  'planner.field.startTime': { en: 'Start Time', beanie: 'start time' },
  'planner.field.endTime': { en: 'End Time', beanie: 'end time' },
  'planner.field.category': { en: 'Category', beanie: 'category' },
  'planner.field.recurrence': { en: 'Repeats', beanie: 'repeats' },
  'planner.field.dayOfWeek': { en: 'Day of Week', beanie: 'day of week' },
  'planner.field.assignee': { en: 'Who', beanie: 'who' },
  'planner.field.dropoff': { en: 'Drop Off Duty', beanie: 'drop off duty' },
  'planner.field.pickup': { en: 'Pick Up Duty', beanie: 'pick up duty' },
  'planner.field.location': { en: 'Location', beanie: 'location' },
  'planner.field.feeSchedule': { en: 'Fee Schedule', beanie: 'fee schedule' },
  'planner.field.feeAmount': { en: 'Fee Amount', beanie: 'fee amount' },
  'planner.field.feePayer': { en: 'Who Pays?', beanie: 'who pays?' },
  'planner.field.instructor': { en: 'Instructor / Coach', beanie: 'instructor / coach' },
  'planner.field.instructorContact': { en: 'Contact', beanie: 'contact' },
  'planner.field.reminder': { en: 'Reminder', beanie: 'reminder' },
  'planner.field.notes': { en: 'Notes', beanie: 'notes' },
  'planner.field.link': { en: 'Link', beanie: 'link' },
  'planner.field.moreDetails': { en: 'Add more details', beanie: 'add more details' },
  'planner.field.color': { en: 'Highlight Color', beanie: 'highlight color' },
  'planner.field.active': { en: 'Active', beanie: 'active' },

  // Duplicate-activity detection (AI extraction) — confirm prompt when a re-uploaded document
  // matches an activity the family already has.
  'planner.duplicate.title': {
    en: 'Already on your calendar?',
    beanie: 'already on your calendar?',
  },
  'planner.duplicate.message': {
    en: 'Looks like you already have a similar activity. Update it instead of adding a new one?',
    beanie:
      'looks like you already have a similar activity. update it instead of adding a new one?',
  },
  'planner.duplicate.updateExisting': { en: 'Update Existing', beanie: 'update existing' },
  'planner.duplicate.addAnyway': { en: 'Add Anyway', beanie: 'add anyway' },

  // Activity photos — placeholder button + inline gate hint.
  'activities.addPhotos': { en: 'Add Photos', beanie: 'add photos' },
  'activities.photoGate.fillFirst': {
    en: 'Fill in the activity details to attach photos.',
    beanie: 'fill in the activity details to attach photos.',
  },

  // Planner — Day Agenda Sidebar
  'planner.dayAgenda': { en: 'Day Agenda', beanie: 'day agenda' },
  'planner.noActivitiesForDay': {
    en: 'No activities scheduled',
    beanie: 'no activities scheduled',
  },
  'planner.upcomingAfterDay': { en: 'Coming Up', beanie: 'coming up' },

  // Planner — Legend
  'planner.legend': { en: 'Legend', beanie: 'legend' },

  // Planner — Days of week (short)
  'planner.day.sun': { en: 'Sun', beanie: 'sun' },
  'planner.day.mon': { en: 'Mon', beanie: 'mon' },
  'planner.day.tue': { en: 'Tue', beanie: 'tue' },
  'planner.day.wed': { en: 'Wed', beanie: 'wed' },
  'planner.day.thu': { en: 'Thu', beanie: 'thu' },
  'planner.day.fri': { en: 'Fri', beanie: 'fri' },
  'planner.day.sat': { en: 'Sat', beanie: 'sat' },

  // Planner — View modal
  'planner.viewActivity': { en: 'Activity Details', beanie: 'activity details' },
  'planner.noLocation': { en: 'No location', beanie: 'no location' },
  'planner.openInMaps': { en: 'Open in Google Maps', beanie: 'open in maps' },
  // #150 location autofill and call links (LocationField, LocationLine).
  'planner.field.locationOrLink': { en: 'Location or Link', beanie: 'location or link' },
  'location.suggestions': { en: 'Suggested Places', beanie: 'suggested places' },
  'location.keepTyped': { en: 'Keep What I Typed', beanie: 'keep what i typed' },
  'location.keepTyped.hint': {
    en: 'No place is attached. The map link searches for your text.',
    beanie: 'no place is attached. the map link searches for your text.',
  },
  'location.detailLabel': {
    en: 'Unit, Room or Other Detail',
    beanie: 'unit, room or other detail',
  },
  'location.detailHint': {
    en: 'Unit, room or other detail. Kept from what you typed; change it if it is not right.',
    beanie: 'unit, room or other detail. kept from what you typed; change it if it is not right.',
  },
  'location.detailHintEmpty': {
    en: 'Add a unit, room or other detail if you need one.',
    beanie: 'add a unit, room or other detail if you need one.',
  },
  'location.removePlace': { en: 'Remove Place', beanie: 'remove place' },
  'location.joinCall': { en: 'Join {service} Call', beanie: 'join {service} call' },
  'location.callOf': { en: '{service} call', beanie: '{service} call' },
  'location.mapLink': { en: 'Map Link', beanie: 'map link' },
  'location.joinFromPhone': { en: 'Join from your phone', beanie: 'join from your phone' },
  'location.understood.call': {
    en: '{service} call. Shows as Join Call on the activity.',
    beanie: '{service} call. shows as join call on the activity.',
  },
  'location.understood.link': {
    en: 'Web link. Shows as a link on the activity.',
    beanie: 'web link. shows as a link on the activity.',
  },
  'location.understood.map': {
    en: 'Map link. Shows as a map link on the activity.',
    beanie: 'map link. shows as a map link on the activity.',
  },
  'location.understood.placeAndCall': {
    en: 'Place and {service} call. Both show on the activity.',
    beanie: 'place and {service} call. both show on the activity.',
  },
  'location.understood.placeAndLink': {
    en: 'Place and web link. Both show on the activity.',
    beanie: 'place and web link. both show on the activity.',
  },
  'location.pickFailed': {
    en: "Couldn't load that place. Your text is kept as typed, and the map link still works.",
    beanie: "couldn't load that place. your text is kept as typed, and the map link still works.",
  },
  'location.searching': { en: 'Searching for places', beanie: 'searching for places' },
  'location.noMatches': {
    en: 'No matching places. Your text is kept as typed.',
    beanie: 'no matching places. your text is kept as typed.',
  },
  'planner.noNotes': { en: 'No notes', beanie: 'no notes' },
  'planner.cost': { en: 'Cost', beanie: 'cost' },
  'planner.transport': { en: 'Transport', beanie: 'transport' },
  'planner.createdBy': { en: 'Created By', beanie: 'created by' },
  'planner.reschedule': { en: 'Reschedule This Session', beanie: 'reschedule this session' },
  'planner.rescheduleHint': {
    en: 'Move to a different date or time',
    beanie: 'move to a new date or time',
  },
  'planner.rescheduleEditHint': {
    en: 'To change the recurring schedule, use Edit below',
    beanie: 'to change the recurring schedule, use edit below',
  },
  'planner.rescheduleTo': { en: 'New Date', beanie: 'new date' },
  'planner.rescheduleConfirm': { en: 'Reschedule', beanie: 'reschedule' },
  'planner.oneOff': { en: 'One-off', beanie: 'one-off' },

  // Transactions — View modal
  'transactions.viewTransaction': { en: 'Transaction Details', beanie: 'transaction details' },
  'transactions.reconciled': { en: 'Reconciled', beanie: 'reconciled' },
  'transactions.onStatementAs': { en: 'On Your Statement As', beanie: 'on your statement as' },
  'transactions.status': { en: 'Status', beanie: 'status' },

  // ───── Budget Page ─────
  'budget.title': { en: 'Budget', beanie: 'bean budget' },
  'budget.subtitle': {
    en: 'Track your spending against your plan',
    beanie: 'keep your beans in line',
  },
  'budget.addBudget': { en: '+ Set Up Budget', beanie: '+ plant a budget' },
  'budget.editBudget': { en: 'Edit Budget', beanie: 'edit budget' },
  'budget.deleteBudget': { en: 'Delete Budget', beanie: 'delete budget' },

  // Budget — Hero card
  'budget.hero.spent': { en: 'Spent', beanie: 'spent' },
  'budget.hero.of': { en: 'of', beanie: 'of' },
  'budget.hero.remaining': { en: 'remaining', beanie: 'remaining' },
  'budget.hero.over': { en: 'over budget', beanie: 'over budget' },
  'budget.hero.percentageMode': { en: '% of income', beanie: '% of income' },
  'budget.hero.fixedMode': { en: 'Fixed amount', beanie: 'fixed amount' },

  // Budget — Motivational messages
  'budget.pace.great': { en: 'Looking great! Well under budget', beanie: 'beans are thriving!' },
  'budget.pace.onTrack': { en: 'Right on track this month', beanie: 'steady bean growth' },
  'budget.pace.caution': {
    en: 'Spending is picking up — stay mindful',
    beanie: 'careful with those beans!',
  },
  'budget.pace.over': { en: 'Over budget — time to rein it in', beanie: 'too many beans spent!' },

  // Budget — Summary cards
  'budget.summary.monthlyIncome': { en: 'Monthly Income', beanie: 'beans earned' },
  'budget.summary.currentSpending': { en: 'Current Spending', beanie: 'beans spent' },
  'budget.summary.monthlySavings': { en: 'Monthly Savings', beanie: 'beans saved' },
  'budget.summary.savingsRate': { en: 'savings rate', beanie: 'savings rate' },
  'budget.summary.recurring': { en: 'Recurring', beanie: 'recurring' },
  'budget.summary.oneTime': { en: 'One-time', beanie: 'one-time' },

  // Budget — Sections
  'budget.section.upcomingTransactions': {
    en: 'Upcoming Transactions',
    beanie: 'upcoming transactions',
  },
  'budget.section.spendingByCategory': {
    en: 'Spending by Category',
    beanie: 'spending by category',
  },
  'budget.section.budgetSettings': { en: 'Budget Settings', beanie: 'budget settings' },
  'budget.section.addTransactions': { en: 'Add Transactions', beanie: 'add transactions' },
  'budget.section.viewAll': { en: 'View All', beanie: 'view all' },

  // Budget — Quick Add
  'budget.quickAdd.title': { en: 'Quick Add', beanie: 'quick add' },
  'budget.quickAdd.moneyIn': { en: 'Money In', beanie: 'beans in' },
  'budget.quickAdd.moneyOut': { en: 'Money Out', beanie: 'beans out' },
  'budget.quickAdd.description': { en: 'Description', beanie: 'description' },
  'budget.quickAdd.amount': { en: 'Amount', beanie: 'amount' },
  'budget.quickAdd.category': { en: 'Category', beanie: 'category' },
  'budget.quickAdd.date': { en: 'Date', beanie: 'date' },
  'budget.quickAdd.account': { en: 'Account', beanie: 'account' },

  // Budget — Batch / CSV (coming soon)
  'budget.batchAdd.title': { en: 'Batch Add', beanie: 'batch add' },
  'budget.importStatement.title': { en: 'Import a Statement', beanie: 'import a statement' },
  'transactions.magicHint': {
    en: 'Import a bank statement: a PDF, screenshot, CSV or pasted text',
    beanie: 'import a bank statement: a pdf, screenshot, csv or pasted text',
  },
  'transactions.magicAria': {
    en: 'Magic beans: import a bank statement',
    beanie: 'magic beans: import a bank statement',
  },
  'budget.comingSoon': { en: 'Coming Soon', beanie: 'coming soon' },

  // Budget — Settings modal
  'budget.settings.title': { en: 'Budget Settings', beanie: 'budget settings' },
  'budget.settings.mode': { en: 'Savings Goal', beanie: 'savings goal' },
  'budget.settings.percentageOfIncome': { en: '% of Income', beanie: '% of income' },
  'budget.settings.fixedAmount': { en: 'Fixed Amount', beanie: 'fixed amount' },
  'budget.settings.percentageLabel': {
    en: 'Savings goal (% of income)',
    beanie: 'savings goal (% of income)',
  },
  'budget.settings.fixedLabel': {
    en: 'Savings goal (fixed amount)',
    beanie: 'savings goal (fixed amount)',
  },
  'budget.settings.categoryAllocations': {
    en: 'Category Allocations',
    beanie: 'category allocations',
  },
  'budget.settings.categoryHint': {
    en: 'Set spending limits per category (optional)',
    beanie: 'set spending limits per category (optional)',
  },
  'budget.settings.effectiveBudget': {
    en: 'Spending budget',
    beanie: 'spending budget',
  },
  'budget.settings.perMonth': { en: 'per month', beanie: 'per month' },
  'budget.settings.infoPercentage': {
    en: 'Your savings goal is {savingsPercent}% of income. The remaining {spendingPercent}% ({amount}) is your spending budget, which auto-adjusts when income changes.',
    beanie:
      'your bean stash goal is {savingsPercent}% of income. the other {spendingPercent}% ({amount}) is your spending budget, which grows with your harvest.',
  },
  'budget.settings.infoFixed': {
    en: 'Your spending budget is set to {amount} per month. Everything above this flows to savings. Adjust anytime from the settings.',
    beanie:
      'your spending budget is {amount} every month. everything above goes to your bean stash. tweak it whenever you like!',
  },

  // Budget — Empty state
  'budget.empty.title': { en: 'No budget yet', beanie: 'no bean plan yet' },
  'budget.empty.description': {
    en: 'Set up a monthly budget to track your spending and savings goals',
    beanie: 'plant a budget and watch your beans grow',
  },

  // Budget — Confirm dialog
  'budget.confirm.deleteTitle': { en: 'Delete Budget?', beanie: 'delete budget?' },
  'budget.confirm.deleteMessage': {
    en: 'This will remove your budget configuration. Your transactions will not be affected.',
    beanie: 'this will remove your budget configuration. your transactions will not be affected.',
  },

  // Budget — Category status
  'budget.category.onTrack': { en: 'On track', beanie: 'on track' },
  'budget.category.warning': { en: 'Watch it', beanie: 'watch it' },
  'budget.category.over': { en: 'Over', beanie: 'over' },
  'budget.category.noBudget': { en: 'No limit set', beanie: 'no limit set' },
  'budget.category.overAmount': { en: 'over', beanie: 'over' },
  'budget.category.overEncouragement': {
    en: 'just a little more to go',
    beanie: 'keep those beans tight',
  },

  // Hero card v7
  'budget.hero.budgetProgress': { en: 'Budget Progress', beanie: 'bean progress' },
  'budget.hero.dayLabel': { en: 'Day', beanie: 'day' },
  'budget.hero.daysOf': { en: 'of', beanie: 'of' },
  'budget.hero.percentSpent': { en: 'spent', beanie: 'spent' },

  // Add Transactions
  'budget.addTransactions.subtitle': {
    en: 'One-time or recurring — add them your way',
    beanie: 'plant beans one at a time or in bunches',
  },
  'budget.quickAdd.subtitle': {
    en: 'Add an expense or income instantly',
    beanie: 'add an expense or income instantly',
  },
  'budget.batchAdd.subtitle': {
    en: 'Add multiple transactions at once',
    beanie: 'add multiple transactions at once',
  },
  'budget.importStatement.subtitle': {
    en: 'PDF, screenshot, CSV or pasted text',
    beanie: 'pdf, screenshot, csv or pasted text',
  },

  // Upcoming transactions
  'budget.upcoming.today': { en: 'Today', beanie: 'today' },
  'budget.upcoming.tomorrow': { en: 'Tomorrow', beanie: 'tomorrow' },
  'budget.upcoming.inDays': { en: 'In {days} days', beanie: 'in {days} days' },
  'budget.upcoming.recurring': { en: 'recurring', beanie: 'recurring' },

  // Initialization error recovery
  'app.initError.title': { en: 'Something Went Wrong', beanie: 'something went wrong' },
  'app.initError.description': {
    en: 'The app failed to start properly. You can try reloading, or clear your data and start fresh.',
    beanie:
      'the app failed to start properly. you can try reloading, or clear your data and start fresh.',
  },
  'storageStall.title': {
    en: "This browser's storage is not responding",
    beanie: "this browser's storage is not responding",
  },
  'app.initError.registryBlocked': {
    en: 'beanies.family is open in another tab or window, and it is holding up a storage update. Close your other beanies.family tabs and windows (including the installed app), then reload this page.',
    beanie:
      'beanies.family is open in another tab or window and holding up a storage update. close your other beanies.family tabs and windows, then reload this page.',
  },
  'app.initError.stalled': {
    en: 'Setup is taking longer than expected. Reload to try again.',
    beanie: 'setup is taking longer than expected. reload to try again.',
  },
  'app.initError.reload': { en: 'Reload', beanie: 'reload' },
  // Same action as `auth.signOutClearData`, on the fatal-error screen. Kept device-neutral
  // because that screen can render before the native shell is known.
  'app.initError.clearData': {
    en: 'Sign Out & Clear All Local Data',
    beanie: 'sign out & clear all local data',
  },
  'app.initError.details': { en: 'Technical Details', beanie: 'technical details' },
  'app.initError.diagnostics': { en: 'Device Info', beanie: 'device info' },
  'app.initError.clearConfirm': {
    en: 'This will sign you out and delete all local data. Your cloud data (if any) will not be affected. Are you sure?',
    beanie:
      'this will sign you out and delete all local data. your cloud data (if any) will not be affected. are you sure?',
  },
  // ── Info Hints (summary card popovers) ─────────────────────────────────────
  'hints.transactionsIncome': {
    en: 'Total income for this month, including one-time and recurring transactions.',
    beanie: 'total income for this month, including one-time and recurring transactions.',
  },
  'hints.transactionsExpenses': {
    en: 'Total expenses for this month, including one-time and recurring transactions.',
    beanie: 'total expenses for this month, including one-time and recurring transactions.',
  },
  'hints.transactionsNet': {
    en: 'Income minus expenses for this month. Positive means you saved money.',
    beanie: 'income minus expenses for this month. positive means you saved money.',
  },
  'hints.dashboardIncome': {
    en: 'Total income this month from all accounts, including recurring items.',
    beanie: 'total income this month from all accounts, including recurring items.',
  },
  'hints.dashboardExpenses': {
    en: 'Total expenses this month from all accounts, including recurring items.',
    beanie: 'total expenses this month from all accounts, including recurring items.',
  },
  'hints.dashboardCashFlow': {
    en: 'Income minus expenses. A positive number means your family is saving money this month.',
    beanie: 'income minus expenses. a positive number means your family is saving this month.',
  },
  'hints.dashboardNetWorth': {
    en: 'Total value of all accounts and assets minus all liabilities (loans and credit cards).',
    beanie:
      'total value of all accounts and assets minus all liabilities (loans and credit cards).',
  },
  'hints.netWorthBreakdown': {
    en: 'How your net worth is distributed across cash, investments, crypto, retirement, and assets. Tap a category to see details.',
    beanie:
      'how your net worth is distributed across your accounts and assets. tap a category to see more.',
  },
  'hints.accountsAssets': {
    en: 'Sum of all non-liability accounts (checking, savings, investments, etc.) included in net worth.',
    beanie:
      'sum of all non-liability accounts (checking, savings, investments, etc.) included in net worth.',
  },
  'hints.accountsLiabilities': {
    en: 'Sum of all credit card balances and loan accounts, including asset-linked loans.',
    beanie: 'sum of all credit card balances and loan accounts, including asset-linked loans.',
  },
  'hints.assetsTotalValue': {
    en: 'Current market value of all your physical assets (property, vehicles, etc.).',
    beanie: 'current market value of all your physical assets (property, vehicles, etc.).',
  },
  'hints.assetsLoans': {
    en: 'Outstanding loan balances on your assets. These also appear as loan accounts.',
    beanie: 'outstanding loan balances on your assets. these also show up as loan accounts.',
  },
  'hints.assetsNetValue': {
    en: 'Asset value minus outstanding loans. Your equity in physical assets.',
    beanie: 'asset value minus outstanding loans. your equity in physical assets.',
  },
  'hints.assetsAppreciation': {
    en: 'Difference between current value and purchase price across all assets.',
    beanie: 'difference between current value and purchase price across all assets.',
  },
  'hints.nookNetWorth': {
    en: 'Your family net worth: all accounts and assets minus all liabilities.',
    beanie: 'your family net worth: all accounts and assets minus all liabilities.',
  },
  'hints.nookFiguresHidden': {
    en: 'Figures are hidden for privacy. You can also toggle them anytime by tapping the bean icon in the header.',
    beanie:
      'figures are hidden for privacy. you can also toggle them anytime by tapping the beanie in the header.',
  },

  'hints.budgetPaceIntro': {
    en: 'Pace compares spending progress to time elapsed in the month.',
    beanie: 'pace compares spending progress to time elapsed in the month.',
  },
  'hints.budgetPaceGreat': {
    en: 'Great — spending is 15%+ below time elapsed.',
    beanie: 'great — spending is 15%+ below time elapsed.',
  },
  'hints.budgetPaceOnTrack': {
    en: 'On Track — spending is within 15% of time elapsed.',
    beanie: 'on track — spending is within 15% of time elapsed.',
  },
  'hints.budgetPaceCaution': {
    en: 'Caution — spending is 15%+ ahead of time elapsed.',
    beanie: 'caution — spending is 15%+ ahead of time elapsed.',
  },
  'hints.budgetPaceOver': {
    en: 'Over Budget — spending has exceeded 100% of budget.',
    beanie: 'over budget — spending has exceeded 100% of budget.',
  },

  // Homepage
  'homepage.getStarted': { en: 'Get Started', beanie: 'get started' },
  'homepage.about': { en: 'About', beanie: 'about' },
  'homepage.heroDescription': {
    en: 'The family hub that keeps everyone organised, on track, and growing together.',
    beanie: 'the family hub that keeps all your beanies organised, on track, and growing together.',
  },
  'homepage.aboutDescription': {
    en: 'beanies.family is a local-first, privacy-focused family planning app. Your data is encrypted and stays on your devices — no servers, no tracking, no compromises.',
    beanie:
      'beanies.family is a local-first, privacy-focused family planning app. your data is encrypted and stays on your devices — no servers, no tracking, no compromises.',
  },
  'homepage.featureFinance': { en: 'Family finances', beanie: 'family finances' },
  'homepage.featurePlanner': { en: 'Activity planner', beanie: 'activity planner' },
  'homepage.featureTodo': { en: 'Shared to-do lists', beanie: 'shared to-do lists' },
  'homepage.featurePrivacy': { en: 'End-to-end encrypted', beanie: 'end-to-end encrypted' },
  'homepage.betaBadge': { en: 'Beta', beanie: 'beta' },
  'homepage.viewOnGithub': { en: 'View on GitHub', beanie: 'view on github' },
  'homepage.signIn': { en: 'Sign In / Join', beanie: 'sign in / join' },
  'homepage.learnMore': {
    en: 'Back to Homepage',
    beanie: 'back to homepage',
  },

  // REVIEW-DEMO: store-review demo mode. One contiguous block so retirement is a
  // single delete — see docs/runbooks/native-store-submission.md.
  'reviewDemo.entry': { en: 'App Review Access', beanie: 'app review access' },
  'reviewDemo.modalTitle': { en: 'App Review Access', beanie: 'app review access' },
  'reviewDemo.description': {
    en: 'Enter the access code from the App Review notes to open a demo family. No sign-in needed.',
    beanie:
      'enter the access code from the app review notes to open a demo family. no sign-in needed.',
  },
  'reviewDemo.codeLabel': { en: 'Access Code', beanie: 'access code' },
  'reviewDemo.codePlaceholder': { en: 'Enter your code', beanie: 'enter your code' },
  'reviewDemo.unlock': { en: 'Open Demo', beanie: 'open demo' },
  'reviewDemo.unlocking': { en: 'counting beans...', beanie: 'counting beans...' },
  'reviewDemo.codeRequired': {
    en: 'Please enter the access code',
    beanie: 'please enter the access code',
  },
  'reviewDemo.codeInvalid': {
    en: "That code doesn't look right. Check the App Review notes and try again.",
    beanie: "that code doesn't look right. check the app review notes and try again.",
  },
  'reviewDemo.codeExpired': {
    en: 'This demo code has expired. Please request an updated build.',
    beanie: 'this demo code has expired. please request an updated build.',
  },
  'reviewDemo.cryptoUnavailable': {
    en: "This browser can't verify the code securely. Open the app over https:// and try again.",
    beanie:
      "this browser can't verify the code securely. open the app over https:// and try again.",
  },
  'reviewDemo.bannerTitle': { en: 'Demo Family', beanie: 'demo family' },
  'reviewDemo.bannerMessage': {
    en: 'This is sample data for app review. Nothing here is saved to the cloud, and it disappears when you sign out.',
    beanie:
      'this is sample data for app review. nothing here is saved to the cloud, and it disappears when you sign out.',
  },
  'reviewDemo.seedFailedTitle': { en: "Couldn't open the demo", beanie: "couldn't open the demo" },
  'reviewDemo.seedFailed.sessionExists': {
    en: 'Someone is already signed in on this device. Sign out first, then enter the code again.',
    beanie:
      'someone is already signed in on this device. sign out first, then enter the code again.',
  },
  'reviewDemo.seedFailed.unavailable': {
    en: 'Demo mode is not available in this build. Please request an updated build.',
    beanie: 'demo mode is not available in this build. please request an updated build.',
  },
  'reviewDemo.seedFailed.storage': {
    en: "The demo couldn't set up its temporary storage. Please try again.",
    beanie: "the demo couldn't set up its temporary storage. please try again.",
  },
  'reviewDemo.seedFailed.generic': {
    en: "The demo family couldn't be created. Please try again.",
    beanie: "the demo family couldn't be created. please try again.",
  },

  // Invite gate
  'inviteGate.title': { en: 'Invite Only', beanie: 'invite only' },
  'inviteGate.description': {
    en: "We're still building! You need an exclusive invite to access beanies.family. If you're one of the lucky few, enter your invite bean below.",
    beanie:
      "we're still building! you need an exclusive invite to access beanies.family. if you're one of the lucky few, enter your invite bean below.",
  },
  'inviteGate.tokenLabel': { en: 'Invite Bean', beanie: 'invite bean' },
  'inviteGate.tokenPlaceholder': { en: 'Enter your token', beanie: 'enter your token' },
  'inviteGate.tokenRequired': { en: 'Please enter a token', beanie: 'please enter a token' },
  'inviteGate.tokenInvalid': {
    en: "That token doesn't look right. Check and try again.",
    beanie: "that token doesn't look right. check and try again.",
  },
  'inviteGate.unlock': { en: 'Unlock', beanie: 'unlock' },
  'inviteGate.noToken': { en: "Don't have one?", beanie: "don't have one?" },
  'inviteGate.requestOne': { en: 'Request an invite', beanie: 'request an invite' },
  'inviteGate.requestTitle': { en: 'Request an Invite', beanie: 'request an invite' },
  'inviteGate.requestDescription': {
    en: "Not on Discord? Leave your details and we'll send you a token when a spot opens.",
    beanie: "not on discord? leave your details and we'll send you a token when a spot opens.",
  },
  'inviteGate.nameLabel': { en: 'Name', beanie: 'name' },
  'inviteGate.namePlaceholder': { en: 'Your name', beanie: 'your name' },
  'inviteGate.emailLabel': { en: 'Email', beanie: 'email' },
  'inviteGate.emailPlaceholder': { en: 'you@example.com', beanie: 'you@example.com' },
  'inviteGate.messageLabel': { en: 'Message (optional)', beanie: 'message (optional)' },
  'inviteGate.messagePlaceholder': {
    en: 'Why are you interested?',
    beanie: 'why are you interested?',
  },
  'inviteGate.fieldsRequired': {
    en: 'Name and email are required',
    beanie: 'name and email are required',
  },
  'inviteGate.emailInvalid': {
    en: 'Please enter a valid email',
    beanie: 'please enter a valid email',
  },
  'inviteGate.sendRequest': { en: 'Send Request', beanie: 'send request' },
  'inviteGate.haveToken': { en: 'I have a token', beanie: 'i have a token' },
  'inviteGate.requestError': {
    en: 'Something went wrong. Please try again later.',
    beanie: 'something went wrong. please try again later.',
  },
  'inviteGate.confirmedTitle': { en: 'Request Sent!', beanie: 'request sent!' },
  'inviteGate.confirmedDescription': {
    en: "Thanks for your interest! We'll review your request and send you an invite bean soon.",
    beanie: "thanks for your interest! we'll review your request and send you an invite bean soon.",
  },
  'inviteGate.backToHome': { en: 'Back to Home', beanie: 'back to home' },
  'inviteGate.notInvitedYet': { en: 'Not invited yet?', beanie: 'not invited yet?' },
  'inviteGate.requestOnDiscord': {
    en: 'Ask for an Invite on Discord',
    beanie: 'ask for an invite on discord',
  },
  'inviteGate.discordHint': {
    en: 'Join the community and ask there. No email needed.',
    beanie: 'join the community and ask there. no email needed.',
  },
  'inviteGate.noDiscord': { en: "Don't use Discord?", beanie: "don't use discord?" },
  'inviteGate.sendMessage': { en: 'Send us a message', beanie: 'send us a message' },
  'inviteGate.askOnDiscordInstead': {
    en: 'Ask on Discord instead',
    beanie: 'ask on discord instead',
  },
  'inviteGate.privacyNote': {
    en: 'Your email goes only to the beanies team to send your invite. Nothing public, nothing stored in the app.',
    beanie:
      'your email goes only to the beanies team to send your invite. nothing public, nothing stored in the app.',
  },
  'inviteGate.confirmedJoinDiscord': { en: 'Join the Discord', beanie: 'join the discord' },

  // #128 onboarding UX: step 1's family-name default and subtitle, the creation kit modal, the
  // desktop phone hand-off line, and the members step's heading and exit.
  'auth.familyNameDefault': { en: 'The {name} family', beanie: 'the {name} family' },
  'loginV6.createSubtitleStep1': {
    en: "Two things and you're in.",
    beanie: "two things and you're in.",
  },
  'recovery.kitModalTitleCreation': { en: 'Your pod is ready', beanie: 'your pod is ready' },
  'recovery.kitOpenPod': { en: 'Open my pod', beanie: 'open my pod' },
  'setup.usePhoneToo': {
    en: 'Use beanies on your phone too',
    beanie: 'use beanies on your phone too',
  },
  'setup.whoIsInFamily': { en: "Who's in {family}?", beanie: "who's in {family}?" },
  'setup.addLater': { en: "I'll do this later", beanie: "i'll do this later" },

  // Create-pod "how did you hear about us?" survey (#128: the last step, after members, before /nook).
  // Rendered all-lowercase via CSS. The Slack attribution label is a separate stable-English
  // constant in CreatePodSurvey.vue (HEARD_OPTIONS.slackLabel) — NOT these display strings.
  'createSurvey.eyebrow': { en: 'One last thing', beanie: 'one last thing' },
  'createSurvey.title': { en: 'How did you hear about us?', beanie: 'how did you hear about us?' },
  'createSurvey.subtitle': {
    en: 'It helps us reach more families like yours. Totally optional.',
    beanie: 'it helps us reach more families like yours. totally optional.',
  },
  'createSurvey.optReddit': { en: 'Reddit', beanie: 'reddit' },
  'createSurvey.optProductHunt': { en: 'Product Hunt', beanie: 'product hunt' },
  'createSurvey.optSubstack': { en: 'Substack / blog', beanie: 'substack / blog' },
  'createSurvey.optGoogle': { en: 'Google search', beanie: 'google search' },
  'createSurvey.optAppStore': { en: 'App store', beanie: 'app store' },
  'createSurvey.optChatgptAd': { en: 'ChatGPT ad', beanie: 'a chatgpt ad' },
  'createSurvey.optAi': { en: 'ChatGPT / AI search', beanie: 'chatgpt / ai search' },
  'createSurvey.optFriend': { en: 'A friend', beanie: 'a friend' },
  'createSurvey.optOther': { en: 'Somewhere else', beanie: 'somewhere else' },
  'createSurvey.otherPlaceholder': { en: 'Tell us where…', beanie: 'tell us where…' },
  'createSurvey.cta': { en: 'Finish setup', beanie: 'finish setup' },

  // Linked asset accounts
  'accounts.linkedTo': { en: 'Linked to {asset}', beanie: 'linked to {asset}' },
  'accounts.editOnAssetsPage': {
    en: 'This loan is linked to an asset. Edit it on the Assets page.',
    beanie: 'this loan is linked to an asset. edit it on the assets page.',
  },

  // Onboarding wizard
  'onboarding.welcomePrefix': { en: 'Welcome to ', beanie: 'welcome to ' },
  'onboarding.welcomeBrand': { en: 'beanies' },
  'onboarding.currencyQuestion': {
    en: "What's your family's base currency?",
    beanie: "what's your family's base currency?",
  },
  'onboarding.countryQuestion': {
    en: 'Where does your family live?',
    beanie: 'where does your family live?',
  },
  'onboarding.countryPlaceholder': {
    en: 'Select your country (optional)',
    beanie: 'select your country (optional)',
  },
  'onboarding.welcomeTagline': {
    en: "let's set up your bean pod",
    beanie: "let's set up your bean pod",
  },
  'onboarding.welcomeCta': {
    en: "Let's Get This Pod Rolling \u{1F96B}",
    beanie: "let's get this pod rolling \u{1F96B}",
  },
  'onboarding.welcomeSubtitle': {
    en: 'a few quick steps \u00B7 takes about 2 minutes',
    beanie: 'a few quick steps \u00B7 takes about 2 minutes',
  },

  // Generic remove action (used by OnboardingAddedRow's delete button)
  'onboarding.remove': { en: 'Remove', beanie: 'remove' },

  // Account step
  'onboarding.account.titlePrefix': { en: 'Add your first ', beanie: 'add your first ' },
  'onboarding.account.titleHighlight': { en: 'account', beanie: 'account' },
  // Privacy reassurance shown before the first financial data entry.
  'onboarding.privacy.reassure': {
    en: 'Your data stays with you.',
    beanie: 'your data stays with you.',
  },
  'onboarding.privacy.guaranteed': { en: 'Privacy, guaranteed.', beanie: 'privacy, guaranteed.' },
  'onboarding.privacy.how': { en: 'How?', beanie: 'how?' },
  'onboarding.privacy.proof1': {
    en: 'your data lives in a file only you hold',
    beanie: 'your data lives in a file only you hold',
  },
  'onboarding.privacy.proof2': {
    en: "even in the cloud, it's locked to your key alone",
    beanie: "even in the cloud, it's locked to your key alone",
  },
  'onboarding.privacy.proof3': { en: "we can't read it, ever", beanie: "we can't read it, ever" },
  'onboarding.privacy.learnMore': { en: 'Learn how it works →', beanie: 'learn how it works →' },
  'onboarding.bank': { en: 'Bank', beanie: 'bank' },
  'onboarding.bankPlaceholder': { en: 'Select bank...', beanie: 'select bank...' },
  'onboarding.balance': { en: 'Balance', beanie: 'balance' },
  'onboarding.accountType': { en: 'Type', beanie: 'type' },
  'onboarding.accountType.checking': { en: 'Checking', beanie: 'checking' },
  'onboarding.accountType.savings': { en: 'Savings', beanie: 'savings' },
  'onboarding.accountType.investment': { en: 'Investment', beanie: 'investment' },
  'onboarding.addAccount': { en: 'Add Account', beanie: 'add account' },
  'onboarding.addAnother': { en: '+ Add another', beanie: '+ add another' },

  // Savings step
  'onboarding.savings.titlePrefix': { en: 'Set a ', beanie: 'set a ' },
  'onboarding.savings.titleHighlight': { en: 'savings goal', beanie: 'savings goal' },
  'onboarding.sectionSavings': {
    en: 'Set your savings goal each month',
    beanie: 'set your savings goal each month',
  },
  'onboarding.ofMyIncome': { en: 'of my income', beanie: 'of my income' },
  'onboarding.savingsNice': { en: 'Nice!', beanie: 'nice!' },
  'onboarding.savingsEncouragement': {
    en: "That's {amount}/month into your bean jar. \u{1F331}",
    beanie: "that's {amount}/month into your bean jar. \u{1F331}",
  },
  'onboarding.savingsMode.percent': { en: '% of Income', beanie: '% of income' },
  'onboarding.savingsMode.fixed': { en: 'Fixed $', beanie: 'fixed $' },

  // Recurring step
  'onboarding.recurring.titlePrefix': { en: 'Add a regular ', beanie: 'add a regular ' },
  'onboarding.recurring.titleHighlight': { en: 'transaction', beanie: 'transaction' },
  'onboarding.summaryIncome': { en: 'Income', beanie: 'income' },
  'onboarding.summaryFixedCosts': { en: 'Fixed costs', beanie: 'fixed costs' },
  'onboarding.addRecurring': { en: 'Add Regular Transaction', beanie: 'add regular transaction' },
  // Activity & recurring-transaction preset chip labels (activityPresets.ts)
  'activityPreset.piano': { en: 'Piano', beanie: 'piano' },
  'activityPreset.tennis': { en: 'Tennis', beanie: 'tennis' },
  'activityPreset.art': { en: 'Art', beanie: 'art' },
  'activityPreset.dance': { en: 'Dance', beanie: 'dance' },
  'activityPreset.tutoring': { en: 'Tutoring', beanie: 'tutoring' },
  'activityPreset.birthday': { en: 'Birthday', beanie: 'birthday' },
  'activityPreset.afterSchool': { en: 'After School', beanie: 'after school' },
  'activityPreset.other': { en: 'Other', beanie: 'other' },
  'activityPreset.salary': { en: 'Salary', beanie: 'salary' },
  'activityPreset.sideIncome': { en: 'Side Income', beanie: 'side income' },
  'activityPreset.rent': { en: 'Rent', beanie: 'rent' },
  'activityPreset.car': { en: 'Car', beanie: 'car' },
  'activityPreset.utilities': { en: 'Utilities', beanie: 'utilities' },
  'activityPreset.phone': { en: 'Phone', beanie: 'phone' },
  'activityPreset.insurance': { en: 'Insurance', beanie: 'insurance' },
  'onboarding.transactionNamePlaceholder': {
    en: 'e.g. Monthly Rent',
    beanie: 'e.g. monthly rent',
  },
  'onboarding.amount': { en: 'Amount', beanie: 'amount' },
  'onboarding.frequency': { en: 'Frequency', beanie: 'frequency' },
  'onboarding.frequency.daily': { en: 'Daily', beanie: 'daily' },
  'onboarding.frequency.monthly': { en: 'Monthly', beanie: 'monthly' },
  'onboarding.frequency.yearly': { en: 'Yearly', beanie: 'yearly' },

  // Activity step
  'onboarding.activity.titlePrefix': { en: 'Add an ', beanie: 'add an ' },
  'onboarding.activity.titleHighlight': { en: 'activity', beanie: 'activity' },
  'onboarding.assignee': { en: 'Who', beanie: 'who' },
  'onboarding.days': { en: 'Days', beanie: 'days' },
  'onboarding.startTime': { en: 'Start Time', beanie: 'start time' },
  'onboarding.endTime': { en: 'End Time', beanie: 'end time' },
  'onboarding.costPerMonth': { en: 'Cost / Month', beanie: 'cost / month' },
  'onboarding.addActivity': { en: 'Add Activity', beanie: 'add activity' },

  // Completion step
  'onboarding.completePrefix': { en: 'Your ', beanie: 'your ' },
  'onboarding.completeHighlight': { en: 'Bean Pod', beanie: 'bean pod' },
  'onboarding.completeSuffix': { en: ' is Ready!', beanie: ' is ready!' },
  'onboarding.completeDescription': {
    en: "That's it \u2014 you're all set. Explore, add more, and make beanies yours.",
    beanie: "that's it \u2014 you're all set. explore, add more, and make beanies yours.",
  },
  'onboarding.summaryAccount': { en: 'Account', beanie: 'account' },
  'onboarding.summaryRecurring': { en: 'Recurring', beanie: 'recurring' },
  'onboarding.summarySavings': { en: 'Savings', beanie: 'savings' },
  'onboarding.summaryActivity': { en: 'Activity', beanie: 'activity' },
  'onboarding.completeCta': {
    en: 'Enter The Nook \u{1F3E1}',
    beanie: 'enter the nook \u{1F3E1}',
  },
  'onboarding.completeSubtitle': {
    en: "go take care of your little beans \u2014 we'll take care of the rest. \u{1F96B}",
    beanie: "go take care of your little beans \u2014 we'll take care of the rest. \u{1F96B}",
  },

  // Step 6 invite panel
  'onboarding.invite.title': { en: 'Invite the rest?', beanie: 'invite the rest?' },
  'onboarding.invite.optional': { en: 'Optional', beanie: 'optional' },
  'onboarding.invite.lede': {
    en: "Each member gets their own personalised invite link. Tap Send and we'll walk you through sharing it via QR code, text, or email.",
    beanie:
      "each beanie gets their own personalised invite link. tap send and we'll walk you through sharing it via qr code, text, or email.",
  },
  'onboarding.invite.send': { en: 'Send \u2192', beanie: 'send \u2192' },
  'onboarding.invite.noEmail': {
    en: 'no email yet \u2014 add one on the next screen',
    beanie: 'no email yet \u2014 add one on the next screen',
  },
  'onboarding.invite.reminder': {
    en: '\u2728 you can always invite anytime later from My Pod',
    beanie: '\u2728 you can always invite anytime later from my pod',
  },

  // Error toasts (auto-routed via showToast -> errorReporter -> Slack)
  'onboarding.errors.addAccountFailed': {
    en: "Couldn't add that account. Please try again \u2014 support's been notified.",
    beanie: "couldn't add that account. please try again \u2014 support's been notified.",
  },
  'onboarding.errors.addRecurringFailed': {
    en: "Couldn't add that recurring transaction. Please try again \u2014 support's been notified.",
    beanie:
      "couldn't add that recurring transaction. please try again \u2014 support's been notified.",
  },
  'onboarding.errors.addActivityFailed': {
    en: "Couldn't add that activity. Please try again \u2014 support's been notified.",
    beanie: "couldn't add that activity. please try again \u2014 support's been notified.",
  },

  // Navigation
  'onboarding.back': { en: '\u2190 Back', beanie: '\u2190 back' },
  'onboarding.skip': { en: 'Skip for now', beanie: 'skip for now' },
  'onboarding.skipAddLater': {
    en: 'Skip \u2014 add later',
    beanie: 'skip \u2014 add later',
  },
  'onboarding.next': { en: 'Next \u2192', beanie: 'next \u2192' },

  // Settings
  'onboarding.restartOnboarding': {
    en: 'Restart Onboarding',
    beanie: 'restart onboarding',
  },
  'onboarding.restartOnboardingDescription': {
    en: 'Walk through the setup wizard again to add accounts, transactions, and activities.',
    beanie: 'walk through the setup wizard again to add accounts, transactions, and activities.',
  },
  'onboarding.restartButton': { en: 'Restart', beanie: 'restart' },
  // Beanie tip of the day
  'tips.label': { en: 'Beanie Tip of the Day', beanie: 'beanie tip of the day' },
  'tips.gotIt': { en: 'Got It', beanie: 'got it' },
  'tips.tryIt': { en: 'Try It', beanie: 'try it' },
  'tips.dontShowTips': { en: "Don't Show Tips", beanie: "don't show tips" },
  'tips.mutedConfirm': {
    en: 'Tips muted. You can re-enable them in Settings.',
    beanie: 'tips muted. you can re-enable them in settings.',
  },
  'tips.unavailable': {
    en: 'This tip is no longer available.',
    beanie: 'this tip is no longer available.',
  },

  // What's New modal
  'whatsNew.title': { en: "What's New", beanie: "what's new" },
  'whatsNew.gotItThanks': { en: 'Got It, Thanks', beanie: 'got it, thanks' },
  'whatsNew.seeAll': { en: 'See All Release Notes', beanie: 'see all release notes' },
  'whatsNew.alsoFixed': { en: 'Also Fixed', beanie: 'also fixed' },
  'whatsNew.tryIt': { en: 'Try It', beanie: 'try it' },
  'whatsNew.updateCount': { en: '{n} updates', beanie: '{n} updates' },

  // In-app notifications (the header bell + drawer)
  'notifications.title': { en: 'Notifications', beanie: 'notifications' },
  'notifications.empty': { en: "You're all caught up", beanie: "you're all caught up" },
  'notifications.emptyHint': {
    en: "We'll let you know when something needs you.",
    beanie: "we'll let you know when something needs you.",
  },
  'notifications.markAllRead': { en: 'Mark all read', beanie: 'mark all read' },
  'notifications.markUnread': { en: 'Mark unread', beanie: 'mark unread' },
  'notifications.open': { en: 'Open', beanie: 'open' },
  'notifications.back': { en: 'Back', beanie: 'back' },
  'notifications.unread': { en: 'unread', beanie: 'unread' },
  'notifications.kindTodoDue': { en: 'Coming due', beanie: 'coming due' },
  'notifications.kindTodoDueOverdue': { en: 'Overdue', beanie: 'overdue' },
  // Same register as the to-do pair above — a due list is the same shape of event.
  'notifications.kindListDue': { en: 'Coming due', beanie: 'coming due' },
  'notifications.kindListDueOverdue': { en: 'Overdue', beanie: 'overdue' },
  'notifications.kindTodoAssigned': { en: 'Assigned to you', beanie: 'assigned to you' },
  'notifications.kindActivityReminder': { en: 'Coming up', beanie: 'coming up' },
  'notifications.kindListCompleted': { en: 'List completed', beanie: 'list completed' },
  'notifications.kindCalendarReconnect': { en: 'Calendar sync', beanie: 'calendar sync' },
  'notifications.calendarReconnectSummary': {
    en: 'Reconnect to resume syncing',
    beanie: 'reconnect to resume syncing',
  },
  'notifications.kindWhatsNew': { en: "What's new", beanie: "what's new" },
  'notifications.kindAnnouncement': { en: 'Announcement', beanie: 'announcement' },
  'notifications.kindTip': { en: "Today's tip", beanie: "today's tip" },
  'notifications.due': { en: 'Due', beanie: 'due' },
  'notifications.yourTask': { en: 'Your task', beanie: 'your task' },
  'notifications.yourList': { en: 'Your list', beanie: 'your list' },
  'notifications.assignedByYou': {
    en: '{name} assigned this to you',
    beanie: '{name} assigned this to you',
  },
  'notifications.youDropoff': { en: "you're on drop-off", beanie: "you're on drop-off" },
  'notifications.youPickup': { en: "you're on pick-up", beanie: "you're on pick-up" },

  // Reminders (#55) — OS local-notification settings + notification copy
  'reminders.title': { en: 'Reminders', beanie: 'reminders' },
  'reminders.description': {
    en: 'A heads-up before activities, travel and to-dos — so you leave and prepare on time.',
    beanie: 'a heads-up before activities, travel and to-dos — so you leave and prepare on time.',
  },
  'reminders.masterToggle': { en: 'Reminders on this device', beanie: 'reminders on this device' },
  // #40: Helpful Hints settings — master (family-synced) + per-device per-type.
  'settings.helpfulHints.label': { en: 'Helpful Hints', beanie: 'helpful hints' },
  'settings.helpfulHints.title': { en: 'Helpful Hints', beanie: 'helpful hints' },
  'settings.helpfulHints.hint': {
    en: 'Suggest prep to-dos before birthdays, parties, and trips, for the whole family.',
    beanie: 'suggest prep to-dos before birthdays, parties, and trips, for the whole family.',
  },
  'settings.helpfulHints.perDeviceHint': {
    en: 'Choose which hints notify you on this device. Turning one off only silences your notifications — everyone still sees the to-do.',
    beanie:
      'choose which hints notify you on this device. turning one off only silences your notifications — everyone still sees the to-do.',
  },
  'settings.helpfulHints.type.birthdayPresent': {
    en: 'Family birthdays',
    beanie: 'family birthdays',
  },
  'settings.helpfulHints.type.birthdayPartyGift': {
    en: 'Party invitations',
    beanie: 'party invitations',
  },
  'settings.helpfulHints.type.celebrationGift': {
    en: 'Celebration gifts',
    beanie: 'celebration gifts',
  },
  'settings.helpfulHints.type.anniversaryPlan': { en: 'Anniversaries', beanie: 'anniversaries' },
  'settings.helpfulHints.type.tripPacking': { en: 'Trip packing', beanie: 'trip packing' },
  'settings.helpfulHints.type.tripDocuments': {
    en: 'Travel documents',
    beanie: 'travel documents',
  },
  'settings.helpfulHints.type.occasionHeadsUp': {
    en: 'Occasion heads-up',
    beanie: 'occasion heads-up',
  },
  'settings.helpfulHints.type.occasionMilestone': { en: 'Big occasions', beanie: 'big occasions' },
  // #40: per-type descriptions (shown under each hint in Settings).
  'settings.helpfulHints.desc.birthdayPresent': {
    en: 'Plan a present or party before someone in your own family has a birthday.',
    beanie: 'plan a present or party before someone in your own family has a birthday.',
  },
  'settings.helpfulHints.desc.birthdayPartyGift': {
    en: 'Bring a present before a birthday party on your calendar (e.g. one your child is invited to).',
    beanie:
      'bring a present before a birthday party on your calendar (e.g. one your child is invited to).',
  },
  'settings.helpfulHints.desc.celebrationGift': {
    en: 'A reminder to bring a gift or card before a wedding, shower, or other celebration.',
    beanie: 'a reminder to bring a gift or card before a wedding, shower, or other celebration.',
  },
  'settings.helpfulHints.desc.anniversaryPlan': {
    en: 'A reminder to plan something before an anniversary.',
    beanie: 'a reminder to plan something before an anniversary.',
  },
  'settings.helpfulHints.desc.tripPacking': {
    en: 'A reminder to start packing before a trip.',
    beanie: 'a reminder to start packing before a trip.',
  },
  'settings.helpfulHints.desc.tripDocuments': {
    en: 'A reminder to check passports, visas, and travel insurance before a trip.',
    beanie: 'a reminder to check passports, visas, and travel insurance before a trip.',
  },
  'settings.helpfulHints.desc.occasionHeadsUp': {
    en: 'Birthdays and days to remember, for whoever is remembering',
    beanie: 'birthdays and days to remember, for whoever is remembering',
  },
  'settings.helpfulHints.desc.occasionMilestone': {
    en: 'Round birthdays and anniversaries, a month ahead',
    beanie: 'round birthdays and anniversaries, a month ahead',
  },
  // #40: per-type lead-time control labels.
  'settings.helpfulHints.howFarAhead': { en: 'How far ahead', beanie: 'how far ahead' },
  'settings.helpfulHints.notifyOnDevice': {
    en: 'Notify me on this device',
    beanie: 'notify me on this device',
  },
  'settings.helpfulHints.leadDays.one': { en: '{n} day before', beanie: '{n} day before' },
  'settings.helpfulHints.leadDays.other': { en: '{n} days before', beanie: '{n} days before' },
  'reminders.masterToggleHint': {
    en: 'Get a nudge before things start. Reminders come from this device, so this switch only affects the phone or computer you’re on.',
    beanie:
      'get a nudge before things start. reminders come from this device, so this switch only affects the phone or computer you’re on.',
  },
  'reminders.howMuchNotice': { en: 'How much notice?', beanie: 'how much notice?' },
  'reminders.activities': { en: 'Activities', beanie: 'activities' },
  'reminders.activitiesHint': {
    en: 'The default for new activities — you can change it on any one of them',
    beanie: 'the default for new activities — you can change it on any one of them',
  },
  'reminders.flights': { en: 'Flights', beanie: 'flights' },
  'reminders.cruises': { en: 'Cruises', beanie: 'cruises' },
  'reminders.trains': { en: 'Trains', beanie: 'trains' },
  'reminders.ferries': { en: 'Ferries', beanie: 'ferries' },
  'reminders.timedTodos': { en: 'Timed to-dos', beanie: 'timed to-dos' },
  'reminders.familyArrivals': { en: 'Family Flight Arrivals', beanie: 'family flight arrivals' },
  'reminders.familyArrivalsHint': {
    en: 'Tells you before someone lands on their flight home, and shows it in your daily briefing. Never for a flight you are on.',
    beanie:
      'tells you before someone lands on their flight home, and shows it in your daily briefing. never for a flight you are on.',
  },
  'reminders.familyArrivalsNotice': {
    en: 'How much notice before landing',
    beanie: 'how much notice before landing',
  },
  'reminders.timedTodosHint': {
    en: 'To-dos that have a time set.',
    beanie: 'to-dos that have a time set.',
  },
  'reminders.permissionNudge': {
    en: 'Turn on notifications in your device settings to get these. Your in-app briefing still shows everything either way.',
    beanie:
      'turn on notifications in your device settings to get these. your in-app briefing still shows everything either way.',
  },
  'reminders.openDeviceSettings': { en: 'Open device settings', beanie: 'open device settings' },
  // Home-screen widgets (#130) - per-device lock-screen privacy
  'settings.widgets.heading': { en: 'Home-Screen Widgets', beanie: 'home-screen widgets' },
  'settings.widgets.lockScreenTitles': {
    en: 'Show event titles on the lock screen',
    beanie: 'show event titles on the lock screen',
  },
  'settings.widgets.lockScreenTitlesHint': {
    en: 'Turn off to show only times and first names on lock-screen widgets.',
    beanie: 'turn off to show only times and first names on lock-screen widgets.',
  },
  'settings.widgets.learnHow': {
    en: 'Learn how to add a widget',
    beanie: 'learn how to add a widget',
  },
  // Lead-time option labels
  'reminders.lead.atTime': { en: 'At the time', beanie: 'at the time' },
  'reminders.lead.dayBefore': { en: 'The day before', beanie: 'the day before' },
  'reminders.lead.hours': { en: '{n} hours before', beanie: '{n} hours before' },
  'reminders.lead.hourOne': { en: '{n} hour before', beanie: '{n} hour before' },
  'reminders.lead.minutes': { en: '{n} minutes before', beanie: '{n} minutes before' },
  'reminders.lead.minuteOne': { en: '{n} minute before', beanie: '{n} minute before' },
  // Travel-plan creation hint
  'reminders.travelHint': {
    en: 'We’ll remind you {lead} this trip.',
    beanie: 'we’ll remind you {lead} this trip.',
  },
  'reminders.travelHintLink': { en: 'Change reminder timing', beanie: 'change reminder timing' },
  // OS notification copy (BODY only — filled via fillTemplate). The notification
  // TITLE is the item's own name, passed straight through. It deliberately has
  // no key: a value that is nothing but `{title}` is a translation-pipeline
  // hazard, and the zh auto-translation duly replaced the placeholder with the
  // word "标题", destroying every notification title. The ZH_STRINGS suite now
  // rejects placeholder-losing translations, but the real fix is not to
  // round-trip a bare placeholder through t() at all.
  'reminders.activityBodyDropoff': {
    en: 'Time to drop off — {who}',
    beanie: 'time to drop off — {who}',
  },
  'reminders.activityBodyPickup': {
    en: 'Time to pick up — {who}',
    beanie: 'time to pick up — {who}',
  },
  'reminders.activityBodyWho': { en: 'Coming up · {who}', beanie: 'coming up · {who}' },
  'reminders.activityBody': { en: 'Coming up soon', beanie: 'coming up soon' },
  // Shown once per session if the OS refuses to arm the reminders. States the
  // fallback truthfully — the in-app bell is unaffected by an OS failure.
  'reminders.scheduleFailed': {
    en: "We couldn't set your device reminders",
    beanie: "we couldn't set your device reminders",
  },
  'reminders.scheduleFailedHelp': {
    en: "Your in-app reminders still show everything. We'll try again automatically.",
    beanie: "your in-app reminders still show everything. we'll try again automatically.",
  },
  // Exact-alarm recovery (Android 12/12L, where the permission is revocable).
  'reminders.exactAlarmHelp': {
    en: 'Reminders may arrive late. Allow exact alarms so they land on time.',
    beanie: 'reminders may arrive late. allow exact alarms so they land on time.',
  },
  'reminders.exactAlarmManual': {
    en: 'Open Settings → Apps → beanies.family → Alarms & reminders',
    beanie: 'open settings → apps → beanies.family → alarms & reminders',
  },
  'reminders.todoBody': { en: 'Due at {time}', beanie: 'due at {time}' },
  'reminders.todoBodyAllDay': { en: 'Due today', beanie: 'due today' },
  'reminders.travelBody': { en: 'Departs at {time}', beanie: 'departs at {time}' },
  'nook.criticalTravelGate': {
    en: 'Gate {gate}',
    beanie: 'gate {gate}',
  },
  'nook.criticalTravelBelt': {
    en: 'Belt {belt}',
    beanie: 'belt {belt}',
  },
  'notifications.kindTravelDeparture': {
    en: 'Departure',
    beanie: 'departure',
  },
  'notifications.kindTravelChange': {
    en: 'Travel Change',
    beanie: 'travel change',
  },
  'notifications.kindTravelArrival': {
    en: 'Arrival',
    beanie: 'arrival',
  },
  'reminders.liveChecks.title': {
    en: 'Live Flight Checks',
    beanie: 'live flight checks',
  },
  'reminders.liveChecks.checks': {
    en: 'Live Flight Checks',
    beanie: 'live flight checks',
  },
  'reminders.liveChecks.checksHint': {
    en: 'Checks your flights with the airline, from three days before takeoff.',
    beanie: 'checks your flights with the airline, from three days before takeoff.',
  },
  'reminders.liveChecks.alerts': {
    en: 'Tell Me When a Flight Changes',
    beanie: 'tell me when a flight changes',
  },
  'reminders.liveChecks.alertsHint': {
    en: 'A new time, terminal or cancellation is shown here and on this device. On a phone, it also reaches you when the app is closed.',
    beanie:
      'a new time, terminal or cancellation is shown here and on this device. on a phone, it also reaches you when the app is closed.',
  },
  'flightChecks.settings.lockedTrial': {
    en: "Live flight checks were part of your free trial. They're included with magic beans.",
    beanie: "live flight checks were part of your free trial. they're included with magic beans.",
  },
  'flightChecks.settings.lockedTrialNative': {
    en: 'Live flight checks were part of your free trial.',
    beanie: 'live flight checks were part of your free trial.',
  },
  'flightChecks.settings.privacy': {
    en: "To check a flight, beanies sends only the flight number and date. To warn you while the app is closed, beanies' server also keeps that flight number and date with a push address for this phone until the flight has landed. Your trip, names and bookings stay in your family file.",
    beanie:
      "to check a flight, beanies sends only the flight number and date. to warn you while the app is closed, beanies' server also keeps that flight number and date with a push address for this phone until the flight has landed. your trip, names and bookings stay in your family file.",
  },
  // List due-date reminder. Nounless "{n} left" mirrors the briefing's own
  // `lists.briefing.*` phrasing, so one wording covers singular and plural with
  // no `.one`/`.other` split, and beanie mode needs no euphemism for "item".
  // "Due today" is unconditional by construction — `listFireTime` can only ever
  // return a moment on the due day itself.
  'reminders.listBody': { en: 'Due today — {n} left', beanie: 'due today — {n} left' },
  // A parent seeing a child's list: name the child, or it reads as their own.
  'reminders.listBodyForChild': {
    en: '{who}’s list — {n} left',
    beanie: '{who}’s list — {n} left',
  },

  // Navigation
  'nav.beanstalk': { en: 'Beanie Beanstalk', beanie: 'beanie beanstalk' },
  'nav.help': { en: 'Help', beanie: 'help' },

  // ── Vacation Planner ──────────────────────────────────────────────────────

  // Toggle & entry
  'vacation.planningATrip': {
    en: 'Add a Travel Plan!',
    beanie: 'add a travel plan!',
  },
  'vacation.planningSubtitle': {
    en: 'Plan a trip with flights, hotels, ideas & more',
    beanie: 'plan a trip with flights, hotels, ideas & more',
  },

  // Wizard
  'vacation.wizardTitle': { en: 'Plan a Vacation', beanie: 'plan a vacation' },
  'vacation.wizardTitleEdit': { en: 'Edit Vacation', beanie: 'edit vacation' },
  'vacation.step.trip': { en: 'Trip', beanie: 'trip' },
  'vacation.step.travel': { en: 'Travel', beanie: 'travel' },
  'vacation.step.stay': { en: 'Stay', beanie: 'stay' },
  'vacation.step.gettingAround': { en: 'Getting Around', beanie: 'getting around' },
  'vacation.step.ideas': { en: 'Ideas', beanie: 'ideas' },

  // Step 1
  'vacation.step1.title': {
    en: 'Where Are the Beans Going?',
    beanie: 'where are the beanies going?',
  },
  'vacation.step1.subtitle': {
    en: 'Pick your adventure type and give it a name!',
    beanie: 'pick your adventure type and give it a name!',
  },
  'vacation.field.vacationName': { en: 'Vacation Name', beanie: 'vacation name' },
  'vacation.field.vacationNamePlaceholder': {
    en: 'e.g. bali beach bonanza',
    beanie: 'e.g. bali beach bonanza',
  },
  'vacation.field.tripType': { en: 'Trip Type', beanie: 'trip type' },
  'vacation.field.whosGoing': { en: "Who's Going?", beanie: "who's going?" },

  // Trip types
  'vacation.type.fly_and_stay': { en: 'Fly & Stay', beanie: 'fly & stay' },
  'vacation.type.fly_and_stay.desc': {
    en: 'Flight + hotel',
    beanie: 'flight + hotel',
  },
  'vacation.type.cruise': { en: 'Cruise', beanie: 'cruise' },
  'vacation.type.cruise.desc': { en: 'Set sail, matey!', beanie: 'set sail, matey!' },
  'vacation.type.road_trip': { en: 'Road Trip', beanie: 'road trip' },
  'vacation.type.road_trip.desc': {
    en: 'Snacks & singalongs',
    beanie: 'snacks & singalongs',
  },
  'vacation.type.combo': { en: 'Combo Trip', beanie: 'combo trip' },
  'vacation.type.combo.desc': { en: 'Mix & match!', beanie: 'mix & match!' },
  'vacation.type.camping': { en: 'Camping', beanie: 'camping' },
  'vacation.type.camping.desc': { en: 'Under the stars', beanie: 'under the stars' },
  'vacation.type.adventure': { en: 'Adventure', beanie: 'adventure' },
  'vacation.type.adventure.desc': {
    en: 'Hiking, ski, explore',
    beanie: 'hiking, ski, explore',
  },

  // Step 2 - Travel
  'vacation.step2.title': {
    en: 'How Are We Getting There?',
    beanie: 'how are we getting there?',
  },
  'vacation.step2.subtitle': {
    en: 'Sorted by date \u2014 expand any card for full details',
    beanie: 'sorted by date \u2014 expand any card for full details',
  },
  'vacation.travel.addFlight': { en: 'Flight', beanie: 'flight' },
  'vacation.travel.addCruise': { en: 'Cruise', beanie: 'cruise' },
  'vacation.travel.addTrain': { en: 'Train', beanie: 'train' },
  'vacation.travel.addFerry': { en: 'Ferry', beanie: 'ferry' },
  'vacation.travel.addCar': { en: 'Car', beanie: 'car' },
  'vacation.field.arrivesNextDay': { en: 'Arrives next day', beanie: 'arrives next day' },
  'vacation.field.arrivesTwoDays': {
    en: 'Arrives two days later',
    beanie: 'arrives two days later',
  },
  'vacation.field.embarkationTime': { en: 'Departure Time', beanie: 'departure time' },
  'vacation.field.carType': { en: 'Car Type', beanie: 'car type' },
  'vacation.field.carLabel': { en: 'Car Name', beanie: 'car name' },
  'vacation.field.leavingTime': { en: 'Leaving Time', beanie: 'leaving time' },
  'vacation.carType.family_car': { en: 'Family Car', beanie: 'family car' },
  'vacation.carType.rental_car': { en: 'Rental Car', beanie: 'rental car' },
  'vacation.carType.other': { en: 'Other', beanie: 'other' },
  'vacation.segment.car': { en: 'Car', beanie: 'car' },
  'vacation.travel.flights': { en: 'Flights', beanie: 'flights' },
  'vacation.travel.outbound': { en: 'Outbound', beanie: 'outbound' },
  'vacation.travel.return': { en: 'Return', beanie: 'return' },
  'vacation.travel.oneWay': { en: 'One-way', beanie: 'one-way' },

  // Travel fields
  'vacation.field.airline': { en: 'Airline', beanie: 'airline' },
  'vacation.field.flightNumber': { en: 'Flight Number', beanie: 'flight number' },
  'vacation.field.departureAirport': { en: 'From', beanie: 'from' },
  'vacation.field.arrivalAirport': { en: 'To', beanie: 'to' },
  'vacation.field.departureDate': { en: 'Departure Date', beanie: 'departure date' },
  'vacation.field.departureTime': { en: 'Departure Time', beanie: 'departure time' },
  'vacation.field.arrivalDate': { en: 'Arrival Date', beanie: 'arrival date' },
  'vacation.field.arrivalTime': { en: 'Arrival Time', beanie: 'arrival time' },
  'vacation.field.bookingReference': { en: 'Booking Reference', beanie: 'booking reference' },
  'vacation.field.cruiseLine': { en: 'Cruise Line', beanie: 'cruise line' },
  'vacation.field.shipName': { en: 'Ship Name', beanie: 'ship name' },
  'vacation.field.departurePort': { en: 'Departure Port', beanie: 'departure port' },
  'vacation.field.cabinNumber': { en: 'Cabin Number', beanie: 'cabin number' },
  'vacation.field.terminal': { en: 'Terminal', beanie: 'terminal' },
  'vacation.field.departureTerminal': { en: 'Departure Terminal', beanie: 'departure terminal' },
  'vacation.field.arrivalTerminal': { en: 'Arrival Terminal', beanie: 'arrival terminal' },
  'vacation.field.terminalPlaceholder': {
    en: 'e.g. Terminal 1',
    beanie: 'e.g. terminal 1',
  },
  'vacation.field.travellers': { en: "Who's Travelling", beanie: "who's travelling" },
  'vacation.field.travelling': { en: 'Travelling', beanie: 'travelling' },
  'vacation.field.embarkationDate': { en: 'Embarkation', beanie: 'embarkation' },
  'vacation.field.disembarkationDate': { en: 'Disembarkation', beanie: 'disembarkation' },
  'vacation.field.operator': { en: 'Operator', beanie: 'operator' },
  'vacation.field.trainCompany': { en: 'Train Company', beanie: 'train company' },
  'vacation.field.route': { en: 'Route', beanie: 'route' },
  'vacation.field.trainNumber': { en: 'Train Number', beanie: 'train number' },
  'vacation.field.departureStation': { en: 'From Station', beanie: 'from station' },
  'vacation.field.arrivalStation': { en: 'To Station', beanie: 'to station' },

  // Step 3 - Accommodation
  'vacation.step3.title': { en: 'Pillow Fort HQ', beanie: 'pillow fort HQ' },
  'vacation.step3.subtitle': {
    en: 'Select what you need \u2014 add details for each',
    beanie: 'select what you need \u2014 add details for each',
  },
  'vacation.accommodation.hotel': { en: 'Hotel', beanie: 'hotel' },
  'vacation.accommodation.airbnb': { en: 'Airbnb / Rental', beanie: 'airbnb / rental' },
  'vacation.accommodation.campground': { en: 'Campground', beanie: 'campground' },
  'vacation.accommodation.family_friends': {
    en: 'Family / Friends',
    beanie: 'family / friends',
  },
  'vacation.field.hotelName': { en: 'Hotel Name', beanie: 'hotel name' },
  'vacation.field.propertyName': { en: 'Property Name', beanie: 'property name' },
  'vacation.field.campgroundName': { en: 'Campground Name', beanie: 'campground name' },
  'vacation.field.hostName': { en: 'Host Name', beanie: 'host name' },
  'vacation.field.breakfastIncluded': { en: 'Breakfast Included', beanie: 'breakfast included' },
  'vacation.field.address': { en: 'Address', beanie: 'address' },
  'vacation.field.checkIn': { en: 'Check-in', beanie: 'check-in' },
  'vacation.field.checkOut': { en: 'Check-out', beanie: 'check-out' },
  'vacation.field.confirmationNumber': {
    en: 'Confirmation Number',
    beanie: 'confirmation number',
  },
  'vacation.field.roomType': { en: 'Room Type', beanie: 'room type' },
  'vacation.field.contactPhone': { en: 'Contact Phone', beanie: 'contact phone' },
  'vacation.addAnotherStay': { en: 'Add Another Stay', beanie: 'add another stay' },

  // Step 4 - Transportation
  'vacation.step4.title': {
    en: 'Bean Transportation Dept.',
    beanie: 'bean transportation dept.',
  },
  'vacation.step4.subtitle': {
    en: 'Select what you need \u2014 skip the rest!',
    beanie: 'select what you need \u2014 skip the rest!',
  },
  'vacation.transport.airport_shuttle': { en: 'Airport Shuttle', beanie: 'airport shuttle' },
  'vacation.transport.rental_car': { en: 'Rental Car', beanie: 'rental car' },
  'vacation.transport.taxi_rideshare': { en: 'Taxi / Rideshare', beanie: 'taxi / rideshare' },
  'vacation.transport.train': { en: 'Train', beanie: 'train' },
  'vacation.transport.bus': { en: 'Bus', beanie: 'bus' },
  'vacation.field.pickupDate': { en: 'Pickup Date', beanie: 'pickup date' },
  'vacation.field.pickupTime': { en: 'Pickup Time', beanie: 'pickup time' },
  'vacation.field.returnDate': { en: 'Return Date', beanie: 'return date' },
  'vacation.field.returnTime': { en: 'Return Time', beanie: 'return time' },
  'vacation.field.agencyName': { en: 'Agency Name', beanie: 'agency name' },
  'vacation.field.agencyAddress': { en: 'Agency Address', beanie: 'agency address' },
  'vacation.addAnotherTransport': { en: 'Add Another Transport', beanie: 'add another transport' },

  // Step 5 - Ideas
  'vacation.step5.title': { en: 'Trip ideas!', beanie: 'beanie trip ideas!' },
  'vacation.step5.subtitle': {
    en: 'What do the beans want to see and do?',
    beanie: 'what do the beans want to see and do?',
  },
  'vacation.ideas.addPlaceholder': {
    en: 'Add an idea... what should we do?',
    beanie: 'add an idea... what should we do?',
  },
  'vacation.ideas.category.beach': { en: 'Beach', beanie: 'beach' },
  'vacation.ideas.category.activity': { en: 'Activity', beanie: 'activity' },
  'vacation.ideas.category.food': { en: 'Food', beanie: 'food' },
  'vacation.ideas.category.sightseeing': { en: 'Sightseeing', beanie: 'sightseeing' },
  'vacation.ideas.category.shopping': { en: 'Shopping', beanie: 'shopping' },
  'vacation.ideas.category.nightlife': { en: 'Nightlife', beanie: 'nightlife' },
  'vacation.ideas.category.other': { en: 'Other', beanie: 'other' },
  'vacation.ideas.estimatedCost': { en: 'Estimated Cost', beanie: 'estimated cost' },
  'vacation.ideas.free': { en: 'Free', beanie: 'free' },
  'vacation.ideas.paid': { en: 'Paid', beanie: 'paid' },
  'vacation.ideas.duration': { en: 'Duration', beanie: 'duration' },
  'vacation.ideas.needsBooking': { en: 'Needs Booking', beanie: 'needs booking' },
  'vacation.ideas.noBookingNeeded': { en: 'No Booking Needed', beanie: 'no booking needed' },
  'vacation.ideas.whosInterested': { en: "Who's Interested", beanie: "who's interested" },
  'vacation.ideas.votes': { en: 'Votes', beanie: 'votes' },
  'vacation.ideas.saveIdea': { en: 'Save Idea', beanie: 'save idea' },
  'vacation.ideas.descriptionPlaceholder': {
    en: "What's this idea about?",
    beanie: "what's this idea about?",
  },
  'vacation.ideas.category': { en: 'Category', beanie: 'category' },
  'vacation.ideas.whichDay': { en: 'Which Day?', beanie: 'which day?' },
  'vacation.ideas.bookingNeeded': { en: 'Booking Needed?', beanie: 'booking needed?' },
  'vacation.ideas.planned': { en: 'Status', beanie: 'status' },
  'vacation.ideas.plannedSection': { en: 'Planned', beanie: 'planned' },
  'vacation.ideas.markPlanned': { en: 'mark as planned', beanie: 'mark as planned' },
  'vacation.ideas.plannedPill': { en: '✓ planned', beanie: '✓ planned' },
  'vacation.ideas.markSkipped': { en: 'skip for this trip', beanie: 'skip for this trip' },
  'vacation.ideas.skippedPill': { en: '✗ skipped', beanie: '✗ skipped' },
  'vacation.ideas.addedBy': { en: 'Added by', beanie: 'added by' },

  // Segment statuses
  'vacation.status.booked': { en: 'Booked', beanie: 'booked' },
  'vacation.status.pending': { en: 'Pending', beanie: 'pending' },
  'vacation.status.not_booked': { en: 'Not Booked', beanie: 'not booked' },
  'vacation.status.researching': { en: 'Researching', beanie: 'researching' },

  // Wizard navigation
  'vacation.next': { en: 'Next', beanie: 'next' },
  'vacation.back': { en: 'Back', beanie: 'back' },
  'vacation.saveVacation': {
    en: 'Save Vacation!',
    beanie: 'save vacation!',
  },

  // Celebration
  'vacation.bonVoyage': { en: 'Bon Voyage, Beans!', beanie: 'bon voyage, beans!' },
  'vacation.savedMessage': {
    en: 'Your vacation is saved and ready to share with the family',
    beanie: 'your vacation is saved and ready to share with the family',
  },
  'vacation.daysUntil': { en: 'Days Until Takeoff', beanie: 'days until takeoff' },
  'vacation.celebration.trip': { en: 'Trip', beanie: 'trip' },
  'vacation.celebration.when': { en: 'When', beanie: 'when' },
  'vacation.celebration.who': { en: 'Who', beanie: 'who' },
  'vacation.celebration.booked': { en: 'Booked', beanie: 'booked' },
  'vacation.celebration.ideas': { en: 'Ideas', beanie: 'ideas' },
  'vacation.celebration.allBeans': { en: 'All Beans!', beanie: 'all beanies!' },
  'vacation.celebration.going': { en: 'going', beanie: 'going' },
  'vacation.celebration.letsGo': { en: "Awesome, Let's Go!", beanie: "awesome, let's go!" },
  'vacation.celebration.daysToTakeoff': {
    en: 'days until takeoff!',
    beanie: 'days until takeoff!',
  },
  'vacation.celebration.todo': { en: 'To-Do', beanie: 'to-do' },
  'vacation.celebration.itemsNeedBooking': {
    en: 'items need booking',
    beanie: 'items need booking',
  },
  'vacation.celebration.onBucketList': {
    en: 'on the bucket list',
    beanie: 'on the bucket list',
  },

  // View modal
  'vacation.viewTitle': { en: 'Vacation Details', beanie: 'vacation details' },
  'vacation.timeline': { en: 'Your Trip Timeline', beanie: 'your trip timeline' },
  'vacation.timelineSortedBy': {
    en: 'Sorted by date \u2014 tap to copy \u2014 click fields to edit inline',
    beanie: 'sorted by date \u2014 tap to copy \u2014 click fields to edit inline',
  },
  'vacation.bucketList': { en: 'Trip Ideas!', beanie: 'breanie trip ideas!' },
  'vacation.editAll': { en: 'Edit Plans', beanie: 'edit plans' },
  'vacation.nightsNoAccommodation': {
    en: 'night(s) without accommodation',
    beanie: 'night(s) without accommodation',
  },
  'vacation.editInWizard': { en: 'Edit Plan', beanie: 'edit plan' },
  'vacation.editIdeas': { en: 'Edit Ideas', beanie: 'edit ideas' },
  'vacation.share': { en: 'Share', beanie: 'share' },
  'vacation.copied': { en: 'Copied!', beanie: 'copied!' },
  'vacation.progress': { en: 'Booked', beanie: 'booked' },
  'vacation.notBookedYet': {
    en: 'Not booked yet \u2014 we\u2019ll remind you later!',
    beanie: 'not booked yet \u2014 we\u2019ll remind you later!',
  },
  'vacation.stillDeciding': { en: 'Still deciding', beanie: 'still deciding' },

  // Sidebar
  'vacation.upcoming': { en: 'Upcoming Vacations', beanie: 'upcoming vacations' },
  'vacation.happeningNow': { en: 'Happening Now', beanie: 'happening now' },
  'vacation.startsToday': { en: 'Starts today!', beanie: 'starts today!' },
  'vacation.dayOfTrip': { en: 'Day {n} of {total}', beanie: 'day {n} of {total}' },
  'vacation.inDays': { en: '{n}d', beanie: '{n}d' },
  'vacation.onNow': { en: 'now', beanie: 'now' },
  'vacation.daysAway': { en: 'Days Away', beanie: 'days away' },
  'vacation.inProgress': { en: 'In Progress', beanie: 'in progress' },
  'vacation.itemsNeedBooking': {
    en: 'Items Need Booking',
    beanie: 'items need booking',
  },

  // Day agenda
  'vacation.dayContext': { en: 'Day', beanie: 'day' },
  'vacation.ofTrip': { en: 'of Trip', beanie: 'of trip' },

  // Duration options
  'vacation.duration.30min': { en: '30 Min', beanie: '30 min' },
  'vacation.duration.1hr': { en: '1 Hour', beanie: '1 hour' },
  'vacation.duration.2hrs': { en: '2 Hours', beanie: '2 hours' },
  'vacation.duration.half_day': { en: 'Half Day', beanie: 'half day' },
  'vacation.duration.full_day': { en: 'Full Day', beanie: 'full day' },

  // Schedule tab bar
  'vacation.scheduleRecurring': { en: 'Recurring', beanie: 'recurring' },
  'vacation.scheduleRecurringDesc': {
    en: 'Repeats weekly or monthly',
    beanie: 'repeats weekly or monthly',
  },
  'vacation.scheduleOneTime': { en: 'One-Time', beanie: 'one-time' },
  'vacation.scheduleOneTimeDesc': { en: 'Happens once', beanie: 'happens once' },

  // Segment type labels
  'vacation.segment.flight': { en: 'Flight', beanie: 'flight' },
  'vacation.segment.cruise': { en: 'Cruise', beanie: 'cruise' },
  'vacation.segment.train': { en: 'Train', beanie: 'train' },
  'vacation.segment.ferry': { en: 'Ferry', beanie: 'ferry' },
  'vacation.segment.activity': { en: 'Activity', beanie: 'activity' },
  'vacation.travel.addActivity': { en: 'Activity', beanie: 'activity' },
  'vacation.activityCategory.show_musical': { en: 'Show / Musical', beanie: 'show / musical' },
  'vacation.activityCategory.theme_park': { en: 'Theme Park', beanie: 'theme park' },
  'vacation.activityCategory.sporting_event': {
    en: 'Sporting Event',
    beanie: 'sporting event',
  },
  'vacation.activityCategory.concert': { en: 'Concert', beanie: 'concert' },
  'vacation.activityCategory.excursion': { en: 'Excursion / Tour', beanie: 'excursion / tour' },
  'vacation.activityCategory.other': { en: 'Other', beanie: 'other' },
  'vacation.field.activityCategory': {
    en: 'Activity Type',
    beanie: 'activity type',
  },
  'vacation.field.startTime': { en: 'Start Time', beanie: 'start time' },
  'vacation.field.duration': { en: 'Duration', beanie: 'duration' },

  // Ideas empty state & collaboration hint
  'vacation.ideas.empty': {
    en: 'No ideas yet \u2014 add your first one above!',
    beanie: 'no ideas yet \u2014 add your first one above!',
  },
  'vacation.ideas.collabHint': {
    en: 'More ideas can be added anytime \u2014 all family members can suggest and vote on ideas together!',
    beanie:
      'more ideas can be added anytime \u2014 all beanies can suggest and vote on ideas together!',
  },

  // Notes placeholder
  'vacation.field.notesPlaceholder': { en: 'Add notes...', beanie: 'add notes...' },

  // Common vacation fields
  'vacation.field.description': { en: 'Description', beanie: 'description' },
  'vacation.field.location': { en: 'Location', beanie: 'location' },
  'vacation.field.link': { en: 'Link', beanie: 'link' },
  'vacation.field.notes': { en: 'Notes', beanie: 'notes' },
  'vacation.field.documents': { en: 'Booking Documents', beanie: 'booking documents' },
  'vacation.documentsCount': { en: '{n} attached', beanie: '{n} attached' },
  'vacation.field.status': { en: 'Status', beanie: 'status' },
  'vacation.field.title': { en: 'Title', beanie: 'title' },
  'vacation.field.titleAutoHintEmpty': {
    en: 'Automatic title: {title}. Type here to use your own.',
    beanie: 'automatic title: {title}. type here to use your own.',
  },
  'vacation.field.titleAutoHintCustom': {
    en: 'Automatic title: {title}',
    beanie: 'automatic title: {title}',
  },
  'vacation.field.titleUseAutomatic': { en: 'Use Automatic Title', beanie: 'use automatic title' },
  'vacation.field.openInMaps': { en: 'Open in Google Maps', beanie: 'open in google maps' },

  // Delete
  'vacation.deleteTitle': { en: 'Delete Vacation?', beanie: 'delete vacation?' },
  'vacation.deleteMessage': {
    en: 'This will permanently remove this vacation and all its details.',
    beanie: 'this will permanently remove this vacation and all its details.',
  },
  'vacation.deleteSegmentTitle': { en: 'Delete This Item?', beanie: 'delete this item?' },
  'vacation.deleteSegmentMessage': {
    en: 'This will remove this item from your vacation plan.',
    beanie: 'this will remove this item from your vacation plan.',
  },
  // Travel Plans page
  'travel.title': { en: 'Travel Plans', beanie: 'travel plans' },
  'travel.subtitle': {
    en: 'Where are the beans headed next?',
    beanie: 'where are the beans headed next?',
  },
  'travel.planATrip': { en: '+ Plan a Trip', beanie: '+ plan a trip' },
  'travel.empty': {
    en: 'No trips planned yet — time to start dreaming!',
    beanie: 'no trips planned yet — time to start dreaming!',
  },
  'travel.emptySubtitle': {
    en: 'Plan your next family adventure together.',
    beanie: 'plan your next family adventure together.',
  },
  'travel.pastTrips': { en: 'Past Trips', beanie: 'past trips' },
  'travel.daysUntil': { en: 'Days Until Takeoff', beanie: 'days until takeoff' },
  'travel.daysAgo': { en: 'Days Ago', beanie: 'days ago' },
  'travel.completed': { en: 'Completed', beanie: 'completed' },
  'travel.allTrips': { en: 'All Trips', beanie: 'all trips' },
  'travel.notFound.title': { en: "We can't find this trip", beanie: "can't find this trip" },
  'travel.notFound.body': {
    en: 'It may have been deleted, or the link is out of date.',
    beanie: 'it may have been deleted, or the link is out of date',
  },
  'travel.bookingProgress': { en: 'Booking Progress', beanie: 'booking progress' },
  'travel.needsBooking': { en: 'Needs Booking', beanie: 'needs booking' },
  'travel.openIdeas': { en: 'open ideas', beanie: 'open ideas' },
  'travel.editDetails': { en: 'Edit Details', beanie: 'edit details' },
  'travel.editTravelPlans': { en: 'Edit Travel Plans', beanie: 'edit travel plans' },
  'travel.addSegment': { en: '+ Add', beanie: '+ add' },
  'travel.countdown.fly_and_stay': { en: 'days until takeoff', beanie: 'days until takeoff' },
  'travel.countdown.cruise': { en: 'days until we set sail', beanie: 'days until we set sail' },
  'travel.countdown.road_trip': {
    en: 'days until we hit the road',
    beanie: 'days until we hit the road',
  },
  'travel.countdown.camping': { en: 'days until we rough it', beanie: 'days until we rough it' },
  'travel.countdown.adventure': {
    en: 'days until the adventure',
    beanie: 'days until the adventure',
  },
  'travel.countdown.combo': { en: 'days to go', beanie: 'days to go' },
  'travel.countdown.business': { en: 'days until your trip', beanie: 'days until your trip' },
  'travel.purpose.vacation': { en: 'Vacation', beanie: 'vacation' },
  'travel.purpose.business': { en: 'Business', beanie: 'business' },
  'travel.accommodationGap': {
    en: 'No accommodation booked for this night',
    beanie: 'no accommodation booked for this night',
  },
  'travel.hint': { en: 'Helpful Hint', beanie: 'helpful hint' },
  'travel.hint.accommodationOverlap': {
    en: 'Overlaps with "{title}" - double-booked nights?',
    beanie: 'overlaps with "{title}" - double-booked nights?',
  },
  'travel.hint.accommodationDuringCruise': {
    en: 'Overlaps with "{title}" - cruise includes accommodation',
    beanie: 'overlaps with "{title}" - cruise includes accommodation',
  },
  'travel.hint.cruiseHasAccommodation': {
    en: '"{title}" booked during cruise - cruise includes accommodation',
    beanie: '"{title}" booked during cruise - cruise includes accommodation',
  },
  'travel.hint.flightDuringCruise': {
    en: 'Scheduled during "{title}" - is this intentional?',
    beanie: 'scheduled during "{title}" - is this intentional?',
  },
  'travel.hint.cruiseHasFlight': {
    en: '"{title}" scheduled during cruise',
    beanie: '"{title}" scheduled during cruise',
  },
  'travel.hint.nightFlightEarly': {
    en: "Departs at {time} - just after midnight. Double-check the date to make sure you're travelling on the right day.",
    beanie:
      "departs at {time} - just after midnight. double-check the date to make sure you're travelling on the right day.",
  },
  'travel.hint.nightFlightLate': {
    en: 'Departs at {time} - just before midnight. Make sure you have the correct departure date and allow extra time.',
    beanie:
      'departs at {time} - just before midnight. make sure you have the correct departure date and allow extra time.',
  },
  'travel.hint.beforeTripStart': {
    en: 'Scheduled before trip start ({date})',
    beanie: 'scheduled before trip start ({date})',
  },
  'travel.hint.afterTripEnd': {
    en: 'Scheduled after trip end ({date})',
    beanie: 'scheduled after trip end ({date})',
  },
  'travel.ideas': { en: 'Trip Ideas', beanie: 'beanie trip ideas' },
  'travel.ideasTeaser': { en: 'Ideas', beanie: 'ideas' },
  'travel.ideasTeaserHint': {
    en: 'View All Your Trip Ideas',
    beanie: 'view all your beanie trip ideas',
  },
  'travel.quickAddIdea': { en: 'Quick-add an idea...', beanie: 'quick-add an idea...' },
  'travel.timeline': { en: 'Timeline', beanie: 'timeline' },
  'travel.editSegment': { en: 'Edit Segment', beanie: 'edit segment' },
  'travel.editAccommodation': { en: 'Edit Accommodation', beanie: 'edit accommodation' },
  'travel.editTransportation': { en: 'Edit Transportation', beanie: 'edit transportation' },

  // Trip dates input (wizard Step 1 + summary-page edit — ADR-023)
  'travel.dates.startLabel': { en: 'Start Date', beanie: 'start date' },
  // The trip's dates as one field, for the "still needed" toast when either date is missing.
  'travel.dates.label': { en: 'Trip Dates', beanie: 'trip dates' },
  'travel.dates.endLabel': { en: 'End Date', beanie: 'end date' },
  'travel.dates.quickAdd': { en: 'Quick set:', beanie: 'quick set:' },
  'travel.dates.chip3days': { en: '+3 days', beanie: '+3 days' },
  'travel.dates.chip1week': { en: '+1 week', beanie: '+1 week' },
  'travel.dates.chip2weeks': { en: '+2 weeks', beanie: '+2 weeks' },
  'travel.dates.dayLabelSingular': { en: 'day', beanie: 'day' },
  'travel.dates.dayLabelPlural': { en: 'days', beanie: 'days' },
  'travel.dates.errorEndBeforeStart': {
    en: 'End date must be on or after start date',
    beanie: 'end date must be on or after start date',
  },
  'travel.dates.errorMissing': {
    en: 'Please set both a start and end date',
    beanie: 'please set both a start and end date',
  },
  'travel.dates.notSet': { en: 'Dates not set', beanie: 'dates not set' },
  'travel.dates.edit': { en: 'Edit dates', beanie: 'edit dates' },
  'travel.outOfRange.beforeStart': {
    en: 'Scheduled before trip start',
    beanie: 'scheduled before trip start',
  },
  'travel.outOfRange.afterEnd': {
    en: 'Scheduled after trip end',
    beanie: 'scheduled after trip end',
  },
  'travel.outOfRange.bannerTitle': {
    en: 'Some items are outside your trip dates',
    beanie: 'some items are outside your trip dates',
  },
  'travel.outOfRange.bannerAction': { en: 'Show me', beanie: 'show me' },
  'vacation.bookingDetails': { en: 'Booking details', beanie: 'booking details' },
  'vacation.tripShape': { en: 'Trip shape', beanie: 'trip shape' },
  'vacation.essentials': { en: 'Essentials', beanie: 'essentials' },
  'action.showMore': { en: 'Show more', beanie: 'show more' },
  'action.showAllN': { en: 'Show all {count}', beanie: 'show all {count}' },
  'action.showLess': { en: 'Show less', beanie: 'show less' },
  'travel.today.label': { en: 'Today', beanie: 'today' },
  'travel.today.dayPrefix': { en: 'Day', beanie: 'day' },
  'travel.today.of': { en: 'of', beanie: 'of' },
  'travel.today.freeDay': { en: 'free and easy', beanie: 'free and easy — go frolic' },
  'travel.today.tripEnded': {
    en: 'This trip has wrapped up',
    beanie: 'this trip has wrapped up — welcome home',
  },
  // timeline phase markers (past "done" tag + ongoing-span "staying now" chip)
  'travel.timeline.done': { en: 'Done', beanie: 'done' },
  'travel.timeline.stayingNow': { en: 'Staying now', beanie: 'staying now' },
  'travel.timeline.until': { en: 'until {date}', beanie: 'until {date}' },
  'travel.timeline.nextDay': { en: '+1 day', beanie: '+1 day' },
  // A flight's "when" band: the place line under each cell ("from SIN" · "Terminal 3").
  'travel.band.from': { en: 'from {code}', beanie: 'from {code}' },
  'travel.band.at': { en: 'at {code}', beanie: 'at {code}' },
  'travel.band.terminalUnknown': {
    en: 'Terminal not known yet',
    beanie: 'terminal not known yet',
  },

  // PWA re-install notice (shown to users bounced in from the pre-cutover PWA shell)
  'pwaReinstall.title': { en: 'Quick Re-install Needed', beanie: 'quick re-install needed' },
  'pwaReinstall.reassuranceTitle': { en: 'Your beans are safe', beanie: 'your beans are safe' },
  'pwaReinstall.reassurance': {
    en: 'Your family file, Google Drive sync, and password are all untouched. Nothing has been lost.',
    beanie:
      'your family file, Google Drive sync, and password are all untouched. nothing has been lost.',
  },
  'pwaReinstall.context': {
    en: 'A one-time backend update means the home-screen icon you installed is pointing to our old address. To get the full app experience back \u2014 offline support, quick launch, native feel \u2014 you\u2019ll want to re-install from our new home at app.beanies.family.',
    beanie:
      'a one-time backend update means the home-screen icon you installed is pointing to our old address. to get the full app experience back \u2014 offline support, quick launch, native feel \u2014 you\u2019ll want to re-install from our new home at app.beanies.family.',
  },
  'pwaReinstall.stepsHeading': { en: 'To re-install', beanie: 'to re-install' },
  'pwaReinstall.iosStep1': {
    en: 'Long-press the old <strong>beanies.family</strong> icon on your home screen and tap <strong>Remove App</strong> \u2192 <strong>Delete from Home Screen</strong>',
    beanie:
      'long-press the old <strong>beanies.family</strong> icon on your home screen and tap <strong>remove app</strong> \u2192 <strong>delete from home screen</strong>',
  },
  'pwaReinstall.iosStep2': {
    en: 'Open <strong>Safari</strong> and visit <strong>app.beanies.family</strong>',
    beanie: 'open <strong>safari</strong> and visit <strong>app.beanies.family</strong>',
  },
  'pwaReinstall.iosStep3': {
    en: 'Tap the <strong>Share</strong> button \u2192 <strong>Add to Home Screen</strong>',
    beanie: 'tap the <strong>share</strong> button \u2192 <strong>add to home screen</strong>',
  },
  'pwaReinstall.iosStep4': {
    en: 'Open the new icon and sign in \u2014 your family data will sync back from the cloud',
    beanie: 'open the new icon and sign in \u2014 your family data will sync back from the cloud',
  },
  'pwaReinstall.androidStep1': {
    en: 'Long-press the old <strong>beanies.family</strong> icon and drag it to <strong>Uninstall</strong> (or tap <strong>Remove</strong>)',
    beanie:
      'long-press the old <strong>beanies.family</strong> icon and drag it to <strong>uninstall</strong> (or tap <strong>remove</strong>)',
  },
  'pwaReinstall.androidStep2': {
    en: 'Open <strong>Chrome</strong> and visit <strong>app.beanies.family</strong>',
    beanie: 'open <strong>chrome</strong> and visit <strong>app.beanies.family</strong>',
  },
  'pwaReinstall.androidStep3': {
    en: 'Tap the three-dot menu \u2192 <strong>Install app</strong> (or <strong>Add to Home screen</strong>)',
    beanie:
      'tap the three-dot menu \u2192 <strong>install app</strong> (or <strong>add to home screen</strong>)',
  },
  'pwaReinstall.androidStep4': {
    en: 'Open the new icon and sign in \u2014 your family data will sync back from the cloud',
    beanie: 'open the new icon and sign in \u2014 your family data will sync back from the cloud',
  },
  'pwaReinstall.desktopStep1': {
    en: 'Remove the old app: in Chrome, visit <strong>chrome://apps</strong>, right-click <strong>beanies.family</strong> \u2192 <strong>Remove from Chrome</strong>',
    beanie:
      'remove the old app: in chrome, visit <strong>chrome://apps</strong>, right-click <strong>beanies.family</strong> \u2192 <strong>remove from chrome</strong>',
  },
  'pwaReinstall.desktopStep2': {
    en: 'Visit <strong>app.beanies.family</strong> in your browser',
    beanie: 'visit <strong>app.beanies.family</strong> in your browser',
  },
  'pwaReinstall.desktopStep3': {
    en: 'Click the install icon in the address bar (or three-dot menu \u2192 <strong>Install</strong>)',
    beanie:
      'click the install icon in the address bar (or three-dot menu \u2192 <strong>install</strong>)',
  },
  'pwaReinstall.desktopStep4': {
    en: 'Sign in \u2014 your family data will sync back from the cloud',
    beanie: 'sign in \u2014 your family data will sync back from the cloud',
  },
  'pwaReinstall.screenshotAlt': {
    en: 'Install instructions screenshot for your platform',
    beanie: 'install instructions screenshot for your platform',
  },
  'pwaReinstall.oneTimeNote': {
    en: 'This is a one-time change \u2014 we won\u2019t do this regularly, promise.',
    beanie: 'this is a one-time change \u2014 we won\u2019t do this regularly, promise.',
  },
  'pwaReinstall.seeFullGuide': {
    en: 'See the full install guide \u2192',
    beanie: 'see the full install guide \u2192',
  },
  'pwaReinstall.dismiss': { en: 'Got It, Thanks', beanie: 'got it, thanks' },

  // Photo attachments — reusable across activities, family members, todos, etc.
  'photos.addPhoto': { en: 'Add Photo', beanie: 'add photo' },
  'photos.takePhoto': { en: 'Take Photo', beanie: 'take photo' },
  'photos.avatar.upload': { en: 'Upload Photo', beanie: 'upload photo' },
  'photos.avatar.replace': { en: 'Change Photo', beanie: 'change photo' },
  'photos.avatar.remove': { en: 'Remove Photo', beanie: 'remove photo' },
  'photos.avatar.viewLarger': { en: 'View larger', beanie: 'view larger' },
  'photos.avatar.uploading': { en: 'Uploading photo\u2026', beanie: 'counting beans\u2026' },
  'photos.avatar.uploadFailed': {
    en: "Couldn't upload photo. Check your connection and try again.",
    beanie: "couldn't upload photo — try again",
  },
  'photos.addPhotos': { en: 'Add Photos', beanie: 'add photos' },
  'photos.attachAfterSave': {
    en: 'Save first, then add photos when editing.',
    beanie: 'save first, then add photos when editing.',
  },
  'photos.noPhotos': { en: 'No photos yet', beanie: 'no photos yet' },
  'photos.uploading': { en: 'Uploading…', beanie: 'counting beans\u2026' },
  'photos.uploadFailed': {
    en: "Couldn't upload that file. Please try again.",
    beanie: "couldn't upload that file. please try again.",
  },
  'photos.queueFailed': {
    en: "Couldn't save your file for later. Please check your device storage and try again.",
    beanie: "couldn't save your file for later. please check your device storage and try again.",
  },
  'photos.queuedOffline': {
    en: "File queued - we'll finish uploading when your connection is ready.",
    beanie: "file queued - we'll finish uploading when your connection is ready.",
  },
  'photos.queueAtCap': {
    en: 'A lot of files are waiting to upload. Reconnect soon.',
    beanie: 'a lot of files are waiting to upload. reconnect soon.',
  },
  'photos.cloudRequired': {
    en: 'Files need cloud sync. Turn on Google Drive in Settings.',
    beanie: 'files need cloud sync. turn on google drive in settings.',
  },
  'photos.heicUnsupported': {
    en: "This browser can't read HEIC photos. Try a JPEG or PNG.",
    beanie: "this browser can't read heic photos. try a jpeg or png.",
  },
  'photos.maxReached': { en: 'Up to 4 photos per item', beanie: 'up to 4 photos per item' },
  'photos.maxReached.one': {
    en: 'One photo or file per item',
    beanie: 'one photo or file per item',
  },
  'photos.maxReached.n': {
    en: 'Up to {n} photos or files per item',
    beanie: 'up to {n} photos or files per item',
  },
  'photos.invalidType': {
    en: "That file type can't be attached. Photos, PDFs and common documents work.",
    beanie: "that file type can't be attached. photos, pdfs and common documents work.",
  },
  'photos.fileTooLarge': {
    en: 'Files can be up to {mb} MB each.',
    beanie: 'files can be up to {mb} mb each.',
  },
  'photos.fileEmpty': {
    en: "That file is empty, so it can't be attached.",
    beanie: "that file is empty, so it can't be attached.",
  },
  'photos.addFile': { en: 'Add File', beanie: 'add file' },
  'photos.dropToAddDoc': {
    en: 'Drop a photo or file to add',
    beanie: 'drop a photo or file to add',
  },
  'photos.pdf.truncated': {
    en: 'Showing the first pages. Open it to see the whole document.',
    beanie: 'showing the first pages. open it to see the whole document.',
  },
  'photos.pdf.previewFailed': {
    en: 'No preview for this file. Download it to open it.',
    beanie: 'no preview for this file. download it to open it.',
  },
  'photos.downloadFailed': {
    en: "Couldn't fetch that file",
    beanie: "couldn't fetch that file",
  },
  'photos.downloadFailedHelp': {
    en: 'It may have been removed from your family drive, or you may not have access to it.',
    beanie: 'it may have been removed from your family drive, or you may not have access to it.',
  },
  'photos.document.tile': { en: '{type} document', beanie: '{type} document' },
  'photos.document.tileNamed': { en: '{type} document: {name}', beanie: '{type} document: {name}' },
  'photos.document.size': { en: 'Size', beanie: 'size' },
  'photos.document.type': { en: 'Type', beanie: 'type' },
  'photos.document.generic': { en: 'File', beanie: 'file' },
  'photos.document.genericNamed': { en: 'File: {name}', beanie: 'file: {name}' },

  // AI document-extraction wedge (#133) — photo/invitation → prefilled activity.
  // Share target (#64) — beanies as a share destination for another app's photo or PDF.
  'shareTarget.busy.title': { en: 'Still Reading', beanie: 'still reading' },
  // ⚠️ Source-NEUTRAL. This used to say "the last thing you shared", which was correct while
  // the busy guard only ever fired on the share path. #84 puts the in-app capture behind the
  // same module-level lock, so that wording would tell someone who never opened a share sheet
  // that they had. `useSharedDocumentIngest.test.ts` asserts on the KEY, so this is safe to
  // reword.
  'shareTarget.busy.message': {
    en: 'beanies is still reading the last thing you gave it. Try again in a moment.',
    beanie: 'beanies is still reading the last thing you gave it. try again in a moment.',
  },
  'shareTarget.signIn.title': { en: 'Sign In First', beanie: 'sign in first' },
  'shareTarget.signIn.message': {
    en: 'Open beanies and sign in, then share it again.',
    beanie: 'open beanies and sign in, then share it again.',
  },
  'shareTarget.notReady.title': { en: 'Almost Ready', beanie: 'almost ready' },
  'shareTarget.notReady.message': {
    en: 'beanies is still counting your beans. Try sharing it again in a moment.',
    beanie: 'beanies is still counting your beans. try sharing it again in a moment.',
  },
  'shareTarget.unsupported.title': { en: "Can't Read That", beanie: "can't read that" },
  'shareTarget.unsupported.message': {
    en: 'beanies can read photos, screenshots, PDFs and links.',
    beanie: 'beanies can read photos, screenshots, pdfs and links.',
  },
  // A `.beanpod` arriving on the share sheet. NOT the generic unsupported copy: telling someone
  // their own family file is an unreadable document is both untrue and a dead end, and this is
  // the most natural thing a person whose join is stuck will try. The message names the two
  // routes that actually work. It is deliberately not a join route itself: the share sheet hands
  // over bytes with no Drive access, so opening them would fork the family's file.
  'shareTarget.beanpod.title': {
    en: "That's Your Family File",
    beanie: "that's your family file",
  },
  'shareTarget.beanpod.message': {
    en: 'To open it, use your invite link, or choose "Load a saved family file" on the welcome screen.',
    beanie:
      'to open it, use your invite link, or choose "load a saved family file" on the welcome screen.',
  },
  'shareTarget.unrecognised.title': {
    en: 'Not Sure What That Is',
    beanie: 'not sure what that is',
  },
  'shareTarget.unrecognised.message': {
    en: "beanies couldn't work out whether that was an activity, a trip, a recipe or a bank statement. You can still add it yourself.",
    beanie:
      "beanies couldn't work out whether that was an activity, a trip, a recipe or a bank statement. you can still add it yourself.",
  },
  'shareTarget.readerOff.title': { en: 'Reader Unavailable', beanie: 'reader unavailable' },
  'shareTarget.readerOff.message': {
    en: "beanies worked out what that was, but that reader isn't switched on for your family, or isn't available to you.",
    beanie:
      "beanies worked out what that was, but that reader isn't switched on for your family, or isn't available to you.",
  },
  'shareTarget.partial.title': { en: 'Some Were Skipped', beanie: 'some were skipped' },
  'shareTarget.partial.message': {
    en: 'beanies could not open everything you shared, so it read what it could.',
    beanie: 'beanies could not open everything you shared, so it read what it could.',
  },
  'shareTarget.firstAttached.title': { en: 'Read Together', beanie: 'read together' },
  'shareTarget.firstAttached.message': {
    en: 'beanies read all of them as one item. The first one is kept as the attachment.',
    beanie: 'beanies read all of them as one item. the first one is kept as the attachment.',
  },
  // Shared TEXT (#83). `shareTarget.noLink.*` used to live here and has been retired: its
  // only reason for existing was the dead end these bands replaced.
  //
  // The copy names what beanies needs, never "the share" — the same strings are reachable
  // from the in-app capture surface, where "you shared" would be wrong.
  'shareTarget.text.tooShort.title': { en: 'Not Enough to Read', beanie: 'not enough to read' },
  'shareTarget.text.tooShort.message': {
    en: 'beanies needs a bit more than that. Include the date, the time and where it is.',
    beanie: 'beanies needs a bit more than that. include the date, the time and where it is.',
  },
  'shareTarget.text.tooLong.title': { en: 'That’s a Lot of Text', beanie: 'that’s a lot of text' },
  'shareTarget.text.tooLong.message': {
    en: 'That is more text than beanies can read at once. Pick out the part with the details and try again. If it is a bank statement, choose Transactions first: statements are read in parts.',
    beanie:
      'that is more text than beanies can read at once. pick out the part with the details and try again. if it is a bank statement, choose transactions first: statements are read in parts.',
  },
  'shareTarget.text.truncated.title': { en: 'Read the First Part', beanie: 'read the first part' },
  'shareTarget.text.truncated.message': {
    en: 'That was long, so beanies read the beginning of it. Check the details before you save.',
    beanie:
      'that was long, so beanies read the beginning of it. check the details before you save.',
  },
  'shareTarget.text.quota.title': { en: 'That’s Plenty for Now', beanie: 'that’s plenty for now' },
  // "on this device", not "for your family": the budget behind this message lives in
  // localStorage, so the other parent's phone still has its own. Saying "your family" would
  // send someone to check with a partner who is not actually blocked.
  'shareTarget.text.quota.message': {
    en: 'beanies has read a lot of text on this device in the last hour. Try again after {resetsAt}.',
    beanie:
      'beanies has read a lot of text on this device in the last hour. try again after {resetsAt}.',
  },
  'shareTarget.failed.title': { en: "Couldn't Open That", beanie: "couldn't open that" },
  'shareTarget.failed.message': {
    en: 'beanies could not read what was shared. Try sharing it again.',
    beanie: 'beanies could not read what was shared. try sharing it again.',
  },
  'shareTarget.failed.action': { en: 'Go to the Nook', beanie: 'go to the nook' },
  // Our proxy refused on purpose — too many extractions in the window (#83). Deliberately
  // vague about WHICH limit tripped: family and IP are implementation detail, and the
  // developer channel for that is the console line in `managedProvider`.
  'ai.error.rateLimited.title': { en: 'Taking a Breather', beanie: 'taking a breather' },
  // No attribution at all. This fires for the per-family limit AND the per-IP one, and the IP
  // limit can trip behind a shared network the family has nothing to do with — telling them
  // "your family has read a lot" would then be simply false.
  'ai.error.rateLimited.message': {
    en: 'beanies has done a lot of reading just now. Give it a few minutes and try again.',
    beanie: 'beanies has done a lot of reading just now. give it a few minutes and try again.',
  },
  'ai.offline.title': { en: "You're Offline", beanie: "you're offline" },
  'ai.offline.message': {
    en: 'Connect to the internet and beanies can read this for you.',
    beanie: 'connect to the internet and beanies can read this for you.',
  },
  'ai.notEvent.title': { en: 'No Event Found', beanie: 'no event found' },
  'ai.notEvent.message': {
    en: "We couldn't spot event details in that photo. You can still fill it in below.",
    beanie: "we couldn't spot event details in that photo. you can still fill it in below.",
  },
  'ai.notTravel.title': { en: 'No Travel Plans Found', beanie: 'no travel plans found' },
  'ai.notTravel.message': {
    en: "We couldn't spot any travel details in that document. You can add the trip manually.",
    beanie: "we couldn't spot any travel details in that document. you can add the trip manually.",
  },
  // Shown when a long PDF is read: only its first pages are sent to the reader. Number-free
  // on purpose (so the copy never drifts from MAX_EXTRACT_PAGES).
  // Page-source-neutral (#64): this now covers a long PDF AND too many shared photos, and
  // says which one is kept — on a multi-file share only the first is attached.
  'ai.pdfTruncated.title': { en: 'Long Document', beanie: 'long document' },
  'ai.pdfTruncated.message': {
    en: 'We read the first few pages. The first document is attached.',
    beanie: 'we read the first few pages. the first document is attached.',
  },
  // ── Recipe capture (#72) — the third magic-beans reader ──
  'recipeExtract.notRecipe.title': { en: 'No Recipe Found', beanie: 'no recipe found' },
  // SHARED-SURFACE COPY — reached from the cookbook, from a pasted link, AND from a shared
  // link (#64 links). It must not assume a photo: someone who shared a URL never took one.
  'recipeExtract.notRecipe.message': {
    en: "beanies couldn't find a recipe in that. Try a clearer photo of the page, or type it in.",
    beanie:
      "beanies couldn't find a recipe in that. try a clearer photo of the page, or type it in.",
  },
  'recipes.photos.willAttach': {
    en: 'beanies found a photo of this dish and will add it when you save.',
    beanie: 'beanies found a photo of this dish and will add it when you save.',
  },
  'recipes.detail.openPhotos': {
    en: 'View all {count} photos',
    beanie: 'view all {count} photos',
  },
  'recipes.detail.source': { en: 'From', beanie: 'from' },
  'recipes.field.sourceUrl': { en: 'Link', beanie: 'link' },
  'recipes.placeholder.sourceUrl': {
    en: 'https://... the page or video this came from',
    beanie: 'https://... the page or video this came from',
  },
  'recipes.photos.addAnother': { en: 'Add Your Own Photo Too', beanie: 'add your own photo too' },
  'recipeExtract.attaching': { en: 'Adding the photo…', beanie: 'adding the photo…' },
  'recipeExtract.attachFailed.title': { en: 'Recipe Saved', beanie: 'recipe saved' },
  'recipeExtract.attachFailed.message': {
    en: "Your recipe is safe, but we couldn't attach the original. You can add it yourself from the recipe.",
    beanie:
      "your recipe is safe, but we couldn't attach the original. you can add it yourself from the recipe.",
  },
  // Shown above the ingredients / steps fields when the reader filled values in itself.
  // Heritage Orange, never Alert Red — this is a routine "worth a look", not an error.
  'recipeExtract.inferred.ingredients': {
    en: 'We filled these in ourselves — worth checking against the original:',
    beanie: 'we filled these in ourselves — worth checking against the original:',
  },
  'recipeExtract.inferred.steps': {
    en: 'We filled these steps in ourselves — worth a look:',
    beanie: 'we filled these steps in ourselves — worth a look:',
  },
  'recipeExtract.badLink.title': { en: "Can't Use That Link", beanie: "can't use that link" },
  'recipeExtract.badLink.message': {
    en: 'That link needs to be a secure (https) web address we can reach. Try copying it again from your browser.',
    beanie:
      'that link needs to be a secure (https) web address we can reach. try copying it again from your browser.',
  },
  'recipeExtract.videoBlocked.title': {
    en: 'YouTube Wouldn’t Share That One',
    beanie: 'youtube wouldn’t share that one',
  },
  // SHARED-SURFACE COPY — see the note on `recipeExtract.noContent.message` (#64 links).
  'recipeExtract.videoBlocked.message': {
    en: 'YouTube blocks apps from reading some videos. Open the video, look in its description for a link to the recipe, and use that instead — it usually works, and gives exact quantities.',
    beanie:
      'youtube blocks apps from reading some videos. open the video, look in its description for a link to the recipe, and use that instead — it usually works, and gives exact quantities.',
  },
  'recipeExtract.unreachable.title': {
    en: "Couldn't Open That Link",
    beanie: "couldn't open that link",
  },
  // SHARED-SURFACE COPY — see the note on `recipeExtract.noContent.message` (#64 links).
  'recipeExtract.unreachable.message': {
    en: 'The page may have moved, or the site may not allow apps to read it. Try opening it yourself and pasting the text.',
    beanie:
      'the page may have moved, or the site may not allow apps to read it. try opening it yourself and pasting the text.',
  },
  'recipeExtract.noContent.title': { en: 'Nothing to Read', beanie: 'nothing to read' },
  // SHARED-SURFACE COPY — reachable from the cookbook AND from a shared link of any kind
  // (#64 links). It must not name recipes: a shared event page that reads as nothing would
  // otherwise be told to try the printable recipe. See `useExtractionErrorToast`'s copy rule.
  'recipeExtract.noContent.message': {
    en: 'beanies reached that page but found nothing it could read. Try the printable version, or open it yourself and paste the text.',
    beanie:
      'beanies reached that page but found nothing it could read. try the printable version, or open it yourself and paste the text.',
  },
  'recipeExtract.noTranscript.title': {
    en: "Can't Read That Video",
    beanie: "can't read that video",
  },
  // SHARED-SURFACE COPY — see the note on `recipeExtract.noContent.message` (#64 links).
  'recipeExtract.noTranscript.message': {
    en: "That video's description has no text and no link to follow, so there's nothing for beanies to read. Check the description yourself for a link, and use that instead.",
    beanie:
      "that video's description has no text and no link to follow, so there's nothing for beanies to read. check the description yourself for a link, and use that instead.",
  },
  // The title-plus-link fallback: the video names a dish but its method is only spoken
  // aloud, so the form arrives mostly empty ON PURPOSE. Say why, or an empty form reads as
  // a failure. SHARED SURFACE — shown from both the pasted-link and shared-link paths.
  'recipeExtract.titleOnly.title': {
    en: 'Started It For You',
    beanie: 'started it for you',
  },
  'recipeExtract.titleOnly.message': {
    en: "That video's recipe is only spoken aloud, so beanies couldn't read the ingredients or steps. The name and the video link are saved — type in the rest while you watch.",
    beanie:
      "that video's recipe is only spoken aloud, so beanies couldn't read the ingredients or steps. the name and the video link are saved — type in the rest while you watch.",
  },
  // ⚠️ The strip opens the MAGIC-BEANS SHEET now, not the link-only modal it used to, so none
  // of this says "link" any more. It did until every door was unified — and a user holding a
  // photographed recipe card read that as "photos are not supported" and typed it out by hand.
  // The whole point of the unified surface is that the user never has to have the right KIND of
  // thing in hand.
  'recipeExtract.strip.title': {
    en: 'Start From Something You Have',
    beanie: 'start from something you have',
  },
  'recipeExtract.strip.subtitle': {
    en: 'A photo, a file, a link, or text you pasted — beanies works out what it is and fills this in for you.',
    beanie:
      'a photo, a file, a link, or text you pasted — beanies works out what it is and fills this in for you.',
  },
  'recipeExtract.strip.action': { en: 'Fill It In', beanie: 'fill it in' },
  'recipeExtract.reader.aria': {
    // Read verbatim by screen readers, so it must describe where focus actually lands. It said
    // "a link field it programmatically focuses" while the control was a link modal; it now
    // opens the magic-beans sheet, whose first control is a free-text box.
    en: 'Read a recipe from a photo, a file, a link or pasted text',
    beanie: 'read a recipe from a photo, a file, a link or pasted text',
  },
  // ── "beanies can do magic" AI entry points — shared magic-reader language ──
  'ai.magic.title': { en: 'Magic beans', beanie: 'magic beans' },
  // Names the four SOURCES, not three types. The whole point of #84 is that the user never
  // declares what the thing is — so the copy must not ask them to either.
  'ai.magic.perform': { en: 'Magic beans', beanie: 'magic beans' },
  'ai.magic.performHint': {
    en: 'Snap an invite, beanies fills it in',
    beanie: 'snap an invite, beanies fills it in',
  },
  'ai.magic.quickStart': { en: 'Quick start', beanie: 'quick start' },
  'ai.magic.travelSubtitle': {
    en: "Snap your travel booking, I'll build the trip",
    beanie: "snap your travel booking, i'll build the trip",
  },
  'ai.magic.orAddYourself': { en: 'or add it yourself', beanie: 'or add it yourself' },
  // ── Travel document extraction (#30) ──
  'travelExtract.reviewTitle': { en: 'Review Travel Plans', beanie: 'review travel plans' },
  'travelExtract.reviewSubtitle': {
    en: 'Here’s what we found. Check it over, then add it to a trip — you can fine-tune any detail afterward.',
    beanie:
      'here’s what we found. check it over, then add it to a trip — you can fine-tune any detail afterward.',
  },
  'travelExtract.tripLabel': { en: 'Trip', beanie: 'trip' },
  'travelExtract.existingTripBadge': { en: 'Existing Trip', beanie: 'existing trip' },
  'travelExtract.newTripBadge': { en: 'New Trip', beanie: 'new trip' },
  'travelExtract.addingTo': { en: 'Adding to', beanie: 'adding to' },
  'travelExtract.chooseTrip': {
    en: 'A few trips overlap these dates — which one?',
    beanie: 'a few trips overlap these dates — which one?',
  },
  'travelExtract.newTrip': {
    en: 'No matching trip — we’ll create a new one:',
    beanie: 'no matching trip — we’ll create a new one:',
  },
  'travelExtract.tripNamePlaceholder': { en: 'Trip name', beanie: 'trip name' },
  'travelExtract.defaultTripName': { en: 'New Trip', beanie: 'new trip' },
  'travelExtract.createTrip': { en: 'Create Trip', beanie: 'create trip' },
  'travelExtract.addToTrip': { en: 'Add to Trip', beanie: 'add to trip' },
  'travelExtract.targetHeading': {
    en: 'Where should these go?',
    beanie: 'where should these go?',
  },
  'travelExtract.newTripNameLabel': { en: 'New trip name', beanie: 'new trip name' },
  'travelExtract.addToTripLabel': { en: 'Add to which trip?', beanie: 'add to which trip?' },
  'travelExtract.selectTripPlaceholder': { en: 'Select a trip', beanie: 'select a trip' },
  'travelExtract.travellersHeading': {
    en: 'Who are these travellers?',
    beanie: 'who are these travellers?',
  },
  'travelExtract.whoIsThis': { en: "who's this?", beanie: "who's this?" },
  'travelExtract.kind.travel': { en: 'Travel', beanie: 'travel' },
  'travelExtract.kind.accommodation': { en: 'Stay', beanie: 'stay' },
  'travelExtract.kind.transportation': { en: 'Transport', beanie: 'transport' },
  'travelExtract.error.title': { en: "Couldn't Add That", beanie: "couldn't add that" },
  'travelExtract.error.noMember': {
    en: 'Set up your family profile first, then try again.',
    beanie: 'set up your family profile first, then try again.',
  },
  'travelExtract.error.saveFailed': {
    en: 'Something went wrong saving the trip. Please try again.',
    beanie: 'something went wrong saving the trip. please try again.',
  },
  'travelExtract.attachFailed.title': { en: 'Trip Saved', beanie: 'trip saved' },
  'travelExtract.attachFailed.message': {
    en: 'Your plans were added, but the document didn’t attach. You can add it from the trip.',
    beanie: 'your plans were added, but the document didn’t attach. you can add it from the trip.',
  },
  'travelExtract.aliasLearnFailed.title': { en: 'Trip Saved', beanie: 'trip saved' },
  'travelExtract.aliasLearnFailed.message': {
    en: 'Your trip was saved, but we couldn’t remember a traveller name for next time.',
    beanie: 'your trip was saved, but we couldn’t remember a traveller name for next time.',
  },
  'travelExtract.added.title': { en: 'Travel Plans Added', beanie: 'travel plans added' },
  'travelExtract.added.message': {
    en: 'We’ve added your plans to the trip.',
    beanie: 'we’ve added your plans to the trip.',
  },
  'ai.unavailable.title': { en: 'Not Available Yet', beanie: 'not available yet' },
  'ai.unavailable.message': {
    en: "Magic beans isn't set up yet. You can still add this yourself.",
    beanie: "magic beans isn't set up yet. you can still add this yourself.",
  },
  'ai.error.title': { en: "Couldn't Read That", beanie: "couldn't read that" },
  'ai.error.timeout': {
    en: 'That took too long. Please try again.',
    beanie: 'that took too long. please try again.',
  },
  'ai.error.unreadable': {
    en: "We couldn't make sense of that one. Try a clearer photo or a sharper scan.",
    beanie: "we couldn't make sense of that one. try a clearer photo or a sharper scan.",
  },
  // Names the TIER, because managed and bring-your-own-key fail for different reasons and only
  // one of them is ours to fix — and a family switched to BYOK with a bad key otherwise sees a
  // message that gives them nothing to act on. The provider's own detail is appended after this
  // when there is one worth showing.
  'ai.error.genericWithTier': {
    en: 'Something went wrong reading that on your {tier} setup.',
    beanie: 'something went wrong reading that on your {tier} setup.',
  },
  'ai.tier.managed': { en: 'beanies AI', beanie: 'beanies ai' },
  'ai.tier.byok': { en: 'own API key', beanie: 'own api key' },
  'ai.error.generic': {
    en: 'Something went wrong reading that. Please try again.',
    beanie: 'something went wrong reading that. please try again.',
  },
  // #49. The document did NOT leave the device, and the copy has to say so plainly: this is an
  // important surface (a security refusal), so the beanie value keeps the real nouns and only
  // drops case — no "beans" standing in for the document.
  'ai.error.attestation.title': {
    en: "beanies Didn't Send It",
    beanie: "beanies didn't send it",
  },
  'ai.error.attestation.message': {
    en: "beanies couldn't confirm the AI service is the sealed one it should be, so your document stayed on your device. Nothing was sent and nothing was charged. Try again in a moment.",
    beanie:
      "beanies couldn't confirm the ai service is the sealed one it should be, so your document stayed on your device. nothing was sent and nothing was charged. try again in a moment.",
  },
  'ai.error.busy.title': { en: 'beanies AI Is Busy', beanie: 'beanies ai is busy' },
  'ai.error.busy.message': {
    en: 'beanies AI is busy right now. Please try again in a moment.',
    beanie: 'beanies ai is busy right now. please try again in a moment.',
  },
  // ── Magic-beans allowance (#95 Phase 4) ───────────────────────────────────
  // The quota prompt (`ai.allowance.*`, an info toast on a 402) and the Settings plan card's
  // usage line (`plan.allowance.*`, an important surface: real nouns only). `{time}` and `{date}`
  // are the LOCAL rendering of the server's UTC reset instant; the usage day itself is UTC.
  'ai.allowance.title': { en: 'Out of Magic Beans', beanie: 'out of magic beans' },
  'ai.allowance.day': {
    en: 'You have 0 of {limit} magic beans left today. More arrive at {time}, and reading with your own AI key is always unlimited.',
    beanie:
      'you have 0 of {limit} magic beans left today. more arrive at {time}, and reading with your own ai key is always unlimited.',
  },
  'ai.allowance.month': {
    en: 'You have 0 of {limit} magic beans left this month. More arrive on {date} at {time}, and reading with your own AI key is always unlimited.',
    beanie:
      'you have 0 of {limit} magic beans left this month. more arrive on {date} at {time}, and reading with your own ai key is always unlimited.',
  },
  // When the refusal carried no usable numbers: still says what happened and the way round it.
  'ai.allowance.generic': {
    en: "You've used all your magic beans for now. Reading with your own AI key is always unlimited.",
    beanie:
      "you've used all your magic beans for now. reading with your own ai key is always unlimited.",
  },
  'ai.allowance.action': { en: 'AI Settings', beanie: 'ai settings' },
  // The pre-flight's other refusal (#95 WP3): a trial family's statement is longer than the trial
  // reads. Shown BEFORE anything is sent, so it says so.
  'ai.statementTooLong.title': {
    en: 'This Statement Is Too Long',
    beanie: 'this statement is too long',
  },
  'ai.statementTooLong.message': {
    en: 'This statement has {pages} pages. During the trial, a statement can have up to {limit} pages. Nothing was sent, and no magic bean was used.',
    beanie:
      'this statement has {pages} pages. during the trial, a statement can have up to {limit} pages. nothing was sent, and no magic bean was used.',
  },
  'plan.allowance.day': {
    en: '{used} of {limit} magic beans used today. Resets {dateTime}.',
    beanie: '{used} of {limit} magic beans used today. resets {dateTime}.',
  },
  'plan.allowance.month': {
    en: '{used} of {limit} magic beans used this month. Resets {dateTime}.',
    beanie: '{used} of {limit} magic beans used this month. resets {dateTime}.',
  },
  // The compact line beside Send in the FAB composer (#119); the reset time stays on Settings/Plan.
  'plan.allowance.briefDay': {
    en: '{used} of {limit} magic beans used today',
    beanie: '{used} of {limit} magic beans used today',
  },
  'plan.allowance.briefMonth': {
    en: '{used} of {limit} magic beans used this month',
    beanie: '{used} of {limit} magic beans used this month',
  },
  'plan.allowance.unavailable': {
    en: "Magic beans usage isn't available right now.",
    beanie: "magic beans usage isn't available right now.",
  },
  // Camera-or-file chooser shown (on touch devices) after consent, before the picker.
  'ai.picker.title': {
    en: 'How do you want to add it?',
    beanie: 'how do you want to add it?',
  },
  // Shared by the magic-beans sheet via `AiSourceButtons` (#84). Replaces
  // a recipe-specific key, which was recipe-flavoured for no reason.
  'ai.picker.orFrom': { en: 'or read from', beanie: 'or read from' },
  'ai.picker.takePhoto': { en: 'Take a photo', beanie: 'take a photo' },
  'ai.picker.chooseFile': { en: 'Choose a file', beanie: 'choose a file' },
  // The file is over AI_PICKER_MAX_BYTES. Deliberately SEPARATE from the "can't read that"
  // type refusal: at the share boundary the user did not choose the file, so one message for
  // both was right; in-app they did choose it, and "too big" is actionable where "can't read
  // that" is not. Names the actual limit — a bound the user cannot see is not actionable.
  'ai.picker.tooLarge.title': { en: 'That File Is Too Big', beanie: 'that file is too big' },
  'ai.picker.tooLarge.message': {
    en: 'beanies can read files up to 25 MB. Try a smaller photo, or a screenshot of the part that matters.',
    beanie:
      'beanies can read files up to 25 mb. try a smaller photo, or a screenshot of the part that matters.',
  },
  // The magic-beans sheet (#84) — one button, four sources, no type question.
  'ai.capture.title': { en: 'Magic beans', beanie: 'magic beans' },
  'ai.capture.action': { en: 'Send', beanie: 'send' },
  'ai.capture.sendShortcut': { en: 'Ctrl+Enter to send', beanie: 'ctrl+enter to send' },
  'ai.capture.sendShortcutMac': { en: '⌘+Enter to send', beanie: '⌘+enter to send' },
  'ai.capture.label': { en: 'Paste anything', beanie: 'paste anything' },
  'ai.capture.placeholder': {
    en: 'Remind me to walk the dog tomorrow at 10am…',
    beanie: 'remind me to walk the dog tomorrow at 10am…',
  },
  // The (i) beside "Paste anything": what the box accepts, and that nothing saves unseen.
  'ai.capture.labelHint': {
    en: "Paste a text message, an email, an activity, a to-do, a reminder for yourself, a recipe link, or anything else you want to keep, and we'll work out what it is. You always review it before anything is saved.",
    beanie:
      "paste a text message, an email, an activity, a to-do, a reminder for yourself, a recipe link, or anything else you want to keep, and we'll work out what it is. you always review it before anything is saved.",
  },
  // The Caveat tagline under the title. A TAGLINE, not help text — by the time this sheet is
  // open the family has already tapped Magic beans, so it is the feature's voice rather than an
  // instruction. Lowercase in BOTH registers, matching the CIG's other Caveat lines ("shhh…",
  // "what are we tackling together? 🌱"), so the dual casing standard holds.
  'ai.capture.tagline': {
    en: "give us something to read and we'll work out the rest",
    beanie: "give us something to read and we'll work out the rest",
  },
  // The FAB composer's header tagline (#119): the short form of the drawer band's tagline.
  'ai.capture.taglineShort': {
    en: 'give us something to read',
    beanie: 'give us something to read',
  },
  // The destination tiles' ACCESSIBLE names — the tiles are visually unlabelled, but an
  // icon-only tile with no name is unusable with a screen reader. Keyed by ShareKind so the
  // label is `t(\`ai.capture.dest.${kind}\`)`, derived rather than looked up in a parallel map.
  'ai.capture.dest.event': { en: 'Activity', beanie: 'activity' },
  'ai.capture.dest.travel': { en: 'Trip', beanie: 'trip' },
  'ai.capture.dest.recipe': { en: 'Recipe', beanie: 'recipe' },
  'ai.capture.dest.transactions': { en: 'Transactions', beanie: 'transactions' },
  'ai.capture.dest.todo': { en: 'To-do', beanie: 'to-do' },
  // The same four kinds as a noun inside a sentence ("reading it again as a bank statement").
  // The tile labels above are nouns on their own and read wrongly there ("as a Transactions").
  'ai.capture.noun.event': { en: 'an activity', beanie: 'an activity' },
  'ai.capture.noun.travel': { en: 'a trip', beanie: 'a trip' },
  'ai.capture.noun.recipe': { en: 'a recipe', beanie: 'a recipe' },
  'ai.capture.noun.transactions': { en: 'a bank statement', beanie: 'a bank statement' },
  'ai.capture.noun.todo': { en: 'a to-do', beanie: 'a to-do' },
  // ── the optional pick (#108) ──────────────────────────────────────────────────────────
  // The tiles are tappable: "tell us what this is" is an invitation to help beanies out in
  // advance, never a question that has to be answered. Nothing selected is the default.
  'ai.capture.pick.title': { en: 'Tell us what this is', beanie: 'tell us what this is' },
  'ai.capture.pick.optional': { en: 'Optional', beanie: 'optional' },
  'ai.capture.pick.idle': {
    en: 'Pick one, or let beanies work it out.',
    beanie: 'pick one, or let beanies work it out.',
  },
  // Keyed per kind so the article is right ("an activity", "a trip"). Item 6 on the checklist
  // in `magicDestinations.ts`; a fourth kind without one fails the build via the template key.
  'ai.capture.pick.as.event': {
    en: "We'll read this as an activity.",
    beanie: "we'll read this as an activity.",
  },
  'ai.capture.pick.as.travel': {
    en: "We'll read this as a trip.",
    beanie: "we'll read this as a trip.",
  },
  'ai.capture.pick.as.recipe': {
    en: "We'll read this as a recipe.",
    beanie: "we'll read this as a recipe.",
  },
  'ai.capture.pick.as.transactions': {
    en: "We'll read this as a bank statement.",
    beanie: "we'll read this as a bank statement.",
  },
  'ai.capture.pick.as.todo': {
    en: "We'll read this as a to-do.",
    beanie: "we'll read this as a to-do.",
  },
  // ── Bank statements (#107) ───────────────────────────────────────────────────────────
  'ai.correct.statementNotFree': {
    en: 'Reading it as a bank statement costs one bean per page.',
    beanie: 'reading it as a bank statement costs one bean per page.',
  },
  'ai.reading.statement': { en: 'Reading your statement…', beanie: 'reading your statement…' },
  'ai.reading.progress': { en: 'Page {done} of {total}', beanie: 'page {done} of {total}' },
  // The overlay's status line once one read found an activity AND to-dos (#113).
  'ai.found.eventWithTodos.one': {
    en: 'Found an activity and 1 to-do',
    beanie: 'found an activity and 1 to-do',
  },
  'ai.found.eventWithTodos.other': {
    en: 'Found an activity and {count} to-dos',
    beanie: 'found an activity and {count} to-dos',
  },
  // ── Magic beans to-dos (#113) ────────────────────────────────────────────────────────
  // The review drawer, the linked-activity chip, and deleting an activity with linked
  // to-dos. The delete and error copy keeps real nouns in beanie mode (it is on the
  // important-surface list in `uiStrings.test.ts`).
  'todo.linkedActivity': { en: 'Linked Activity', beanie: 'linked activity' },
  'todo.linkedActivity.open': { en: 'Open the activity', beanie: 'open the activity' },
  'planner.deleteLinkedTodos.title': {
    en: 'Delete this activity?',
    beanie: 'delete this activity?',
  },
  'planner.deleteLinkedTodos.message': {
    en: 'Some to-dos are linked to it. What should happen to them?',
    beanie: 'some to-dos are linked to it. what should happen to them?',
  },
  'planner.deleteLinkedTodos.message.one': {
    en: '1 to-do is linked to it. What should happen to it?',
    beanie: '1 to-do is linked to it. what should happen to it?',
  },
  'planner.deleteLinkedTodos.keep': { en: 'Keep the to-dos', beanie: 'keep the to-dos' },
  'planner.deleteLinkedTodos.delete': {
    en: 'Delete the {count} to-dos too',
    beanie: 'delete the {count} to-dos too',
  },
  'planner.deleteLinkedTodos.delete.one': {
    en: 'Delete the to-do too',
    beanie: 'delete the to-do too',
  },
  'magicTodos.title': { en: "Here's What We Found", beanie: "here's what we found" },
  'magicTodos.source.link': { en: 'From a shared link.', beanie: 'from a shared link.' },
  'magicTodos.source.photo': { en: 'From a photo.', beanie: 'from a photo.' },
  'magicTodos.source.document': { en: 'From a document.', beanie: 'from a document.' },
  'magicTodos.source.text': { en: 'From a note you shared.', beanie: 'from a note you shared.' },
  'magicTodos.subtitle.shared': {
    en: 'Check the to-dos, then finish the activity.',
    beanie: 'check the to-dos, then finish the activity.',
  },
  'magicTodos.subtitle.todoOnly': {
    en: 'Check the to-dos, then save them.',
    beanie: 'check the to-dos, then save them.',
  },
  'magicTodos.section.activity': { en: 'Activity', beanie: 'activity' },
  'magicTodos.section.todos': { en: 'To-dos', beanie: 'to-dos' },
  'magicTodos.linkedToActivity': {
    en: 'Linked to the activity',
    beanie: 'linked to the activity',
  },
  'magicTodos.next': { en: 'Next', beanie: 'next' },
  'magicTodos.activityHelper': {
    en: "You'll check who's going and the rest in the activity form next.",
    beanie: "you'll check who's going and the rest in the activity form next.",
  },
  'magicTodos.skip': { en: 'Skip', beanie: 'skip' },
  'magicTodos.undoSkip': { en: 'Undo skip', beanie: 'undo skip' },
  'magicTodos.duplicate.open': { en: 'Already on your list', beanie: 'already on your list' },
  'magicTodos.duplicate.done': { en: 'Already done', beanie: 'already done' },
  'magicTodos.duplicate.addAnyway': { en: 'Add anyway', beanie: 'add anyway' },
  'magicTodos.titlePlaceholder': { en: 'What needs doing?', beanie: 'what needs doing?' },
  'magicTodos.save.shared.one': {
    en: 'Save 1 to-do, then add the activity',
    beanie: 'save 1 to-do, then add the activity',
  },
  'magicTodos.save.shared.other': {
    en: 'Save {count} to-dos, then add the activity',
    beanie: 'save {count} to-dos, then add the activity',
  },
  'magicTodos.save.todoOnly.one': { en: 'Save 1 to-do', beanie: 'save 1 to-do' },
  'magicTodos.save.todoOnly.other': { en: 'Save {count} to-dos', beanie: 'save {count} to-dos' },
  'magicTodos.save.activityOnly': { en: 'Add the activity', beanie: 'add the activity' },
  'magicTodos.reason.named': { en: 'named in the note', beanie: 'named in the note' },
  'magicTodos.reason.submitter': { en: 'you shared it', beanie: 'you shared it' },
  'magicTodos.due.eventDay': { en: 'activity day', beanie: 'activity day' },
  'magicTodos.due.dayBefore': { en: 'day before', beanie: 'day before' },
  'magicTodos.error.build': {
    en: "We couldn't read the to-dos from this. The activity is still here.",
    beanie: "we couldn't read the to-dos from this. the activity is still here.",
  },
  'magicTodos.error.save': {
    en: "Your to-dos weren't saved. Please try again.",
    beanie: "your to-dos weren't saved. please try again.",
  },
  'magicTodos.error.buildTodoOnly': {
    en: "We couldn't read the to-dos from this. Please try again.",
    beanie: "we couldn't read the to-dos from this. please try again.",
  },
  'magicTodos.error.noAuthor': {
    en: "We couldn't record who's adding these to-dos.",
    beanie: "we couldn't record who's adding these to-dos.",
  },
  'magicTodos.error.noAuthorHelp': {
    en: 'No signed-in family member was found. Sign in and try again.',
    beanie: 'no signed-in family member was found. sign in and try again.',
  },
  'ai.consent.statement.title': {
    en: 'This Looks Like a Bank Statement',
    beanie: 'this looks like a bank statement',
  },
  'ai.consent.statement.intro': {
    en: 'beanies will read each page with secure, private AI and list the transactions it finds for you to check.',
    beanie:
      'beanies will read each page with secure, private ai and list the transactions it finds for you to check.',
  },
  'ai.consent.statement.whatValue': {
    en: 'The pages of this statement, plus the names of shops and payees your family has filed before and the category each went under, so the suggestions match yours. Never amounts, dates, accounts or people.',
    beanie:
      'the pages of this statement, plus the names of shops and payees your family has filed before and the category each went under, so the suggestions match yours. never amounts, dates, accounts or people.',
  },
  'ai.consent.statement.readsLabel': { en: 'What It Costs', beanie: 'what it costs' },
  // One bean per document (#95 WP3): every page of a statement is covered by the one bean.
  'ai.consent.statement.reads.one': { en: '1 page, one bean.', beanie: '1 page, one bean.' },
  'ai.consent.statement.reads.other': {
    en: '{count} pages, one bean.',
    beanie: '{count} pages, one bean.',
  },
  'ai.consent.statement.afterValue': {
    en: 'Nothing is saved until you confirm the list. The statement itself is not kept, by the AI service or by beanies.',
    beanie:
      'nothing is saved until you confirm the list. the statement itself is not kept, by the ai service or by beanies.',
  },
  'ai.consent.statement.confirm': { en: 'Read My Statement', beanie: 'read my statement' },
  // #116 ✨ Find Duplicates: the one consent line that changes. Consent is an important
  // surface, so the beanie value keeps every real noun.
  'ai.consent.ingredients.whatValue': {
    en: "Only the ingredient lines on this list: no recipe names, dates or who's eating.",
    beanie: "only the ingredient lines on this list: no recipe names, dates or who's eating.",
  },
  // The rest of the variant's copy: a free list tidy, not a document read, so the generic
  // intro ("read this photo, document or selected text"), "attached to this item" and
  // "gimme those beans!" are all wrong for it. Keep "secure, private" (`introLink`) verbatim
  // in the intro so the privacy link still renders.
  'ai.consent.ingredients.intro': {
    en: 'Magic beans will look at the ingredient lines on this list with secure, private AI and spot the ones that are the same item.',
    beanie:
      'magic beans will look at the ingredient lines on this list with secure, private ai and spot the ones that are the same item.',
  },
  'ai.consent.ingredients.afterValue': {
    en: 'Nothing is kept by the AI service. The merged lines only change this list.',
    beanie: 'nothing is kept by the ai service. the merged lines only change this list.',
  },
  'ai.consent.ingredients.confirm': { en: 'Find Duplicates', beanie: 'find duplicates' },
  // Its own "don't ask again": a list is not a document, so it never reuses the generic
  // "process the documents I choose" line (and never sets that family-wide skip).
  'ai.consent.ingredients.remember': {
    en: "Don't ask again before finding duplicates in a shopping list.",
    beanie: "don't ask again before finding duplicates in a shopping list.",
  },
  // Names the setting in the "couldn't save" toast if the one-time acknowledgement fails.
  'ai.consent.ingredients.label': {
    en: 'Shopping List Ingredients Consent',
    beanie: 'shopping list ingredients consent',
  },
  'statementImport.title': { en: 'Your Statement, Read', beanie: 'your statement, read' },
  'statementImport.lines.one': { en: '{count} line', beanie: '{count} line' },
  'statementImport.lines.other': { en: '{count} lines', beanie: '{count} lines' },
  'statementImport.period': { en: '{from} to {to}', beanie: '{from} to {to}' },
  'statementImport.account.label': { en: 'Into', beanie: 'into' },
  'statementImport.account.note': {
    en: 'Changing the account re-checks every line.',
    beanie: 'changing the account re-checks every line.',
  },
  'statementImport.account.none': {
    en: 'Choose the account this statement is for.',
    beanie: 'choose the account this statement is for.',
  },
  'statementImport.totals.add': { en: '{count} to add', beanie: '{count} to add' },
  'statementImport.totals.familiar': {
    en: '{count} look familiar',
    beanie: '{count} look familiar',
  },
  'statementImport.totals.skipped': { en: '{count} skipped', beanie: '{count} skipped' },
  'statementImport.totals.possible.one': {
    en: '1 possible duplicate',
    beanie: '1 possible duplicate',
  },
  'statementImport.totals.possible.other': {
    en: '{count} possible duplicates',
    beanie: '{count} possible duplicates',
  },
  'statementImport.bulk.tickAll': { en: 'Tick All', beanie: 'tick all' },
  'statementImport.bulk.untickAll': { en: 'Untick All', beanie: 'untick all' },
  'statementImport.bulk.familiar': { en: 'Familiar:', beanie: 'familiar:' },
  'statementImport.bulk.mergeAll': { en: 'Merge All', beanie: 'merge all' },
  'statementImport.bulk.keepAll': { en: 'Keep All', beanie: 'keep all' },
  'statementImport.bulk.skipAll': { en: 'Skip All', beanie: 'skip all' },
  'statementImport.day.tick': { en: 'Add every line on {day}', beanie: 'add every line on {day}' },
  'statementImport.row.tick': { en: 'Add {name}', beanie: 'add {name}' },
  'statementImport.row.edit': { en: 'Edit {name}', beanie: 'edit {name}' },
  'statementImport.row.already': { en: 'Already added {date}', beanie: 'already added {date}' },
  'statementImport.row.transferFrom': {
    en: 'Transfer from {account}',
    beanie: 'transfer from {account}',
  },
  'statementImport.row.transferTo': {
    en: 'Transfer to {account}',
    beanie: 'transfer to {account}',
  },
  'statementImport.row.offer': { en: 'Paid from?', beanie: 'paid from?' },
  'statementImport.row.offerNone': { en: 'Not a transfer', beanie: 'not a transfer' },
  'statementImport.pair.statement': { en: 'On Your Statement', beanie: 'on your statement' },
  'statementImport.pair.existing': { en: 'Already in beanies', beanie: 'already in beanies' },
  'statementImport.pair.possible': {
    en: 'Possibly already in beanies',
    beanie: 'possibly already in beanies',
  },
  'statementImport.pair.possibleSkipWhy': {
    en: 'An earlier import already added this. Skipped unless you keep both.',
    beanie: 'an earlier import already added this. skipped unless you keep both.',
  },
  'statementImport.pair.possibleWhy': {
    en: 'Looks close to one you have. Both are kept unless you merge or skip.',
    beanie: 'looks close to one you have. both are kept unless you merge or skip.',
  },
  'statementImport.pair.merge': { en: 'Merge', beanie: 'merge' },
  'statementImport.pair.keepBoth': { en: 'Keep Both', beanie: 'keep both' },
  'statementImport.pair.skip': { en: 'Skip', beanie: 'skip' },
  'statementImport.pair.estimated': { en: 'estimated', beanie: 'estimated' },
  'statementImport.pair.mergeWhy': {
    en: "Keeps your name and links, takes the statement's amount and date.",
    beanie: "keeps your name and links, takes the statement's amount and date.",
  },
  'statementImport.pair.transferWhy': {
    en: 'Records it as one transfer between the two accounts.',
    beanie: 'records it as one transfer between the two accounts.',
  },
  'statementImport.editor.in': { en: 'Money In', beanie: 'money in' },
  'statementImport.editor.out': { en: 'Money Out', beanie: 'money out' },
  'statementImport.editor.transfer': { en: 'Transfer', beanie: 'transfer' },
  'statementImport.editor.transferFrom': { en: 'From Account', beanie: 'from account' },
  'statementImport.editor.transferTo': { en: 'To Account', beanie: 'to account' },
  'statementImport.notice.dropped.one': {
    en: '1 page looked like terms or marketing and was not read.',
    beanie: '1 page looked like terms or marketing and was not read.',
  },
  'statementImport.notice.dropped.other': {
    en: '{count} pages looked like terms or marketing and were not read.',
    beanie: '{count} pages looked like terms or marketing and were not read.',
  },
  'statementImport.notice.readAnyway': {
    en: 'Read page {page} anyway',
    beanie: 'read page {page} anyway',
  },
  'statementImport.notice.beyondCap': {
    en: 'Only the first {count} pages were read. Import the rest separately.',
    beanie: 'only the first {count} pages were read. import the rest separately.',
  },
  'statementImport.notice.failed.one': {
    en: '1 page could not be read. Its lines are missing from this list.',
    beanie: '1 page could not be read. its lines are missing from this list.',
  },
  'statementImport.notice.failed.other': {
    en: '{count} pages could not be read. Their lines are missing from this list.',
    beanie: '{count} pages could not be read. their lines are missing from this list.',
  },
  'statementImport.notice.capped': {
    en: 'A page had more lines than beanies reads at once. Check the end of each page against your statement.',
    beanie:
      'a page had more lines than beanies reads at once. check the end of each page against your statement.',
  },
  'statementImport.notice.overlap.one': {
    en: '1 line is already in beanies and is unticked.',
    beanie: '1 line is already in beanies and is unticked.',
  },
  'statementImport.notice.overlap.other': {
    en: '{count} lines are already in beanies and are unticked.',
    beanie: '{count} lines are already in beanies and are unticked.',
  },
  'statementImport.confirm.add': { en: 'Add {add}', beanie: 'add {add}' },
  'statementImport.confirm.merge': { en: 'Merge {merge}', beanie: 'merge {merge}' },
  'statementImport.confirm.both': {
    en: 'Add {add}, Merge {merge}',
    beanie: 'add {add}, merge {merge}',
  },
  'statementImport.confirm.nothing': { en: 'Nothing to Add', beanie: 'nothing to add' },
  'statementImport.done.title': { en: 'Statement Imported', beanie: 'statement imported' },
  'statementImport.done.body': {
    en: '{added} added and {merged} matched to what you already had.',
    beanie: '{added} added and {merged} matched to what you already had.',
  },
  'statementImport.partial.title': { en: 'Mostly Imported', beanie: 'mostly imported' },
  'statementImport.partial.body': {
    en: '{added} added and {merged} matched, but {failed} could not be updated. Those transactions are unchanged; import the statement again to retry them.',
    beanie:
      '{added} added and {merged} matched, but {failed} could not be updated. those transactions are unchanged; import the statement again to retry them.',
  },
  'statementImport.failed.title': { en: "Couldn't Import That", beanie: "couldn't import that" },
  'statementImport.failed.body': {
    en: 'Nothing was saved. Try again.',
    beanie: 'nothing was saved. try again.',
  },
  'statementImport.unverified.title': {
    en: 'Import Not Confirmed Yet',
    beanie: 'import not confirmed yet',
  },
  'statementImport.unverified.body': {
    en: 'The new transactions were saved but could not be confirmed, and the familiar lines were not updated. Check Transactions before importing this statement again; lines already added will show as already added.',
    beanie:
      'the new transactions were saved but could not be confirmed, and the familiar lines were not updated. check transactions before importing this statement again; lines already added will show as already added.',
  },
  'statementImport.planFailed.title': {
    en: "Couldn't Review That Statement",
    beanie: "couldn't review that statement",
  },
  'statementImport.planFailed.body': {
    en: 'beanies read it but could not build the list. Try again, and tell us if it keeps happening.',
    beanie:
      'beanies read it but could not build the list. try again, and tell us if it keeps happening.',
  },
  'statementImport.readAnywayFailed': {
    en: 'That page could not be read.',
    beanie: 'that page could not be read.',
  },
  'statementImport.rateMissing.title': { en: 'No Exchange Rate', beanie: 'no exchange rate' },
  'statementImport.rateMissing.body': {
    en: 'Moving this line to that account needs an exchange rate between the two currencies. Add one in Settings, then try again.',
    beanie:
      'moving this line to that account needs an exchange rate between the two currencies. add one in settings, then try again.',
  },
  'ai.capture.pick.undo': {
    en: 'Tap again to let beanies decide.',
    beanie: 'tap again to let beanies decide.',
  },
  // A pasted link whose page declares what it is (schema.org) never reaches the model, so a
  // pick was never consulted. Said once, lightly; nothing to correct and nothing was charged.
  'ai.capture.pick.unused': {
    en: "This page says what it is, so your pick wasn't needed.",
    beanie: "this page says what it is, so your pick wasn't needed.",
  },
  // The two hinted OUTCOMES. Important-surface copy (the beanie floor): real nouns, and the
  // person must know what happened and what to do. `{kind}` / `{picked}` / `{actual}` are the
  // QUOTED tile names from `ai.capture.dest.*` — never put "a"/"an" in front of them, the
  // label is Title Case and carries no article ("a Activity").
  'ai.capture.pick.none.title': {
    en: "beanies Couldn't Read It That Way",
    beanie: "beanies couldn't read it that way",
  },
  'ai.capture.pick.none.message': {
    en: 'You picked "{kind}", but beanies couldn\'t find {noun} in this. Hand it over again without a pick, or choose a different tile.',
    beanie:
      'you picked "{kind}", but beanies couldn\'t find {noun} in this. hand it over again without a pick, or choose a different tile.',
  },
  'ai.capture.pick.overruled.title': {
    en: 'beanies Read It Differently',
    beanie: 'beanies read it differently',
  },
  'ai.capture.pick.overruled.message': {
    // No promise of a "not right?" here: on the managed tier the banner only appears when a
    // grant was issued, and a first read can come back without one.
    en: 'You picked "{picked}", but beanies read this as "{actual}". Check the details before you save.',
    beanie:
      'you picked "{picked}", but beanies read this as "{actual}". check the details before you save.',
  },
  // Shown under the field when a single pasted token looks like a link but will not route.
  // NON-BLOCKING: the sheet refuses only emptiness, because deciding what the content is IS
  // the feature.
  'ai.capture.badLinkHint': {
    en: "That looks like a link, but it isn't one beanies can open. Paste it again, or send a photo instead.",
    beanie:
      "that looks like a link, but it isn't one beanies can open. paste it again, or send a photo instead.",
  },
  // ── "not right?" — the free correction ────────────────────────────────────────────────
  // Per the beanie-mode floor these keep the real nouns. A correction is about DATA being
  // wrong, and a reader who does not know the joke must still be able to act on it.
  // Short on purpose. It sits at the FOOT of a review modal, after the user has scanned the
  // details — so it has to be recognisable at a glance, not read.
  'ai.correct.prompt': { en: 'Not right?', beanie: 'not right?' },
  'ai.correct.action': { en: 'Tell us what this is', beanie: 'tell us what this is' },
  /** Shown inside the EXPANDED chooser, only when the re-read is actually free (managed tier,
   *  grant in hand) — the one moment the promise is load-bearing, because it is the moment the
   *  user is deciding whether this costs them something. Never promised when we cannot honour it. */
  'ai.correct.free': { en: "This one's on us.", beanie: "this one's on us." },
  // beanies looked again and still disagrees. Real nouns, per the beanie floor: the user needs
  // to know the document is fine, nothing was charged, and re-photographing it will not help.
  'ai.correct.disagreed.title': {
    en: "Beanies Still Isn't Sure",
    beanie: "beanies still isn't sure",
  },
  'ai.correct.disagreed.message': {
    en: "beanies read it again and still can't see that in this one. Nothing was charged. You can fill it in yourself instead.",
    beanie:
      "beanies read it again and still can't see that in this one. nothing was charged. you can fill it in yourself instead.",
  },
  // The free re-read was refused. Real nouns, per the beanie floor: the user needs to know
  // their work is unaffected and what to do next.
  'ai.correct.refused.title': { en: "Couldn't Read It Again", beanie: "couldn't read it again" },
  'ai.correct.refused.message': {
    en: 'That free re-read has already been used, or it was for a different document. Nothing was charged. Hand the document over again to have another go.',
    beanie:
      'that free re-read has already been used, or it was for a different document. nothing was charged. hand the document over again to have another go.',
  },
  /** `{noun}` is filled from `ai.capture.noun.*` via `fillTemplate`. */
  'ai.correct.picked': {
    en: 'Reading it again as {noun}…',
    beanie: 'reading it again as {noun}…',
  },
  // The consent grant timed out while the picker was open. Real nouns — the user is being
  // told their photo was not read and what to do about it.
  'ai.picker.expired.title': { en: 'That Took a While', beanie: 'that took a while' },
  'ai.picker.expired.message': {
    en: "beanies stopped waiting for that one, so it hasn't been read and nothing left your device. Tap magic beans again to send it.",
    beanie:
      "beanies stopped waiting for that one, so it hasn't been read and nothing left your device. tap magic beans again to send it.",
  },
  'ai.picker.openErrorTitle': {
    en: "Couldn't Open the Picker",
    beanie: "couldn't open the picker",
  },
  'ai.picker.openErrorBody': {
    en: 'Something went wrong opening the camera or file picker. Please try again.',
    beanie: 'something went wrong opening the camera or file picker. please try again.',
  },
  'ai.lowConfidence.hint': {
    en: "We weren't sure about this one. Worth a quick check.",
    beanie: "we weren't sure about this one. worth a quick check.",
  },
  'ai.addFromPhoto': { en: 'Add from a Photo', beanie: 'add from a photo' },
  // Source-neutral: this is shown for a link and for pasted text as well as a photo, at three
  // call sites. "Reading your photo…" was wrong at two of them.
  // ⚠️ "magic beans", not the app-wide "counting beans…" loader — a deliberate exception, and
  // the ONLY one. This key is read by exactly the three magic-beans surfaces (the reading
  // overlay, the recipe form's scoped overlay, the share target); the generic loaders live on
  // `action.loading` / `common.saving` / `auth.loadingFile` and stay as they are.
  'ai.processing': { en: 'Counting magic beans…', beanie: 'counting magic beans…' },
  'ai.sourcePhotoPreview': {
    en: 'Attaches when you save',
    beanie: 'attaches when you save',
  },
  'ai.sourcePhotoPreviewAlt': {
    en: 'The photo this activity was read from',
    beanie: 'the photo this activity was read from',
  },
  'ai.consent.title': {
    en: 'Ready for some magic beans 🫘?',
    beanie: 'ready for some magic beans 🫘?',
  },
  // `intro` is one translatable sentence; the modal locates `introLink`
  // ("secure, private") inside it at render time and turns that phrase into an
  // inline link to the privacy article (gated on PRIVACY_ARTICLE_LIVE — plain
  // text until it ships). Keep `introLink` a verbatim substring of `intro`.
  'ai.consent.intro': {
    en: "beanies will read this photo, document or selected text and magically extract the key details for you (well, it's not actually magic, it's just secure, private AI).",
    beanie:
      "beanies will read this photo, document or selected text and magically extract the key details for you (well, it's not actually magic, it's just secure, private ai).",
  },
  'ai.consent.introLink': { en: 'secure, private', beanie: 'secure, private' },
  'ai.consent.whatLabel': { en: 'What we send', beanie: 'what we send' },
  'ai.consent.whatValue': {
    en: "Only this one photo, document or piece of text, never anything else, and never any of your family's data.",
    beanie:
      "only this one photo, document or piece of text, never anything else, and never any of your family's data.",
  },
  'ai.consent.whereLabel': { en: 'Where it goes', beanie: 'where it goes' },
  // Honesty (ADR-030 binding principle): today the document is encrypted in transit
  // (TLS) on both hops, and it passes through our own server on the way. It is NOT
  // yet end-to-end encrypted to the enclave — that is Gate 3 (Notion #49). No copy
  // here may imply our server cannot see the document. Once Gate 3 ships, this can
  // become "only the AI's secure hardware can read it, not even our own server".
  'ai.consent.whereManaged': {
    en: 'To a private AI service that reads it inside secure hardware its own operator cannot see into, then keeps nothing. It travels encrypted, by way of a beanies server that stores nothing.',
    beanie:
      'to a private ai service that reads it inside secure hardware its own operator cannot see into, then keeps nothing. it travels encrypted, by way of a beanies server that stores nothing.',
  },
  'ai.consent.whereByok': {
    en: "To your own AI provider, using the key you've provided.",
    beanie: "to your own ai provider, using the key you've provided.",
  },
  'ai.consent.afterLabel': { en: 'Afterwards', beanie: 'afterwards' },
  'ai.consent.afterValue': {
    en: "Nothing is kept by the AI service. Anything beanies keeps is saved only with your own family's data, attached to this item.",
    beanie:
      "nothing is kept by the ai service. anything beanies keeps is saved only with your own family's data, attached to this item.",
  },
  'ai.consent.confirm': {
    en: 'I understand - gimme those beans!',
    beanie: 'i understand - gimme those beans!',
  },
  'ai.consent.footnote': {
    en: "We'd never send anything without asking - you choose each time. You can stop the prompt for your family by ticking the box below.",
    beanie:
      "we'd never send anything without asking - you choose each time. you can stop the prompt for your family by ticking the box below.",
  },
  'ai.consent.remember': {
    en: 'I agree to let beanies.family privately and securely process the documents I choose.',
    beanie: 'i agree to let beanies.family privately and securely process the documents i choose.',
  },
  'ai.consent.privacyLink': {
    en: 'How we protect your privacy',
    beanie: 'how we protect your privacy',
  },
  'ai.consent.learnMore': {
    en: 'Learn how your data is kept secure',
    beanie: 'learn how your data is kept secure',
  },
  'settings.ai.title': { en: 'AI & Privacy', beanie: 'ai & privacy' },
  'settings.ai.askBeforePhotos': {
    en: 'Ask before reading photos',
    beanie: 'ask before reading photos',
  },
  'settings.ai.askBeforePhotosHint': {
    en: 'Show a privacy check before sending a photo, document or selected text to beanies AI. A bank statement always asks the first time.',
    beanie:
      'show a privacy check before sending a photo, document or selected text to beanies ai. a bank statement always asks the first time.',
  },
  // #133 Phase 4 — AI tier settings
  'settings.card.ai': { en: 'Magic beans', beanie: 'magic beans' },
  'settings.card.aiDesc': {
    en: 'How AI handles your documents',
    beanie: 'how ai handles your beans',
  },
  // #32 Google Calendar integration
  'settings.card.calendarSync': { en: 'Calendars', beanie: 'calendars' },
  'settings.card.calendarSyncDesc': {
    en: 'Connect a calendar or import events',
    beanie: 'connect a calendar or import events',
  },
  // Calendars area (Settings, 2026-12-03): the provider-neutral home for connected calendars and imports
  'calendars.empty.title': {
    en: 'Bring your calendar along',
    beanie: 'bring your calendar along',
  },
  'calendars.empty.body': {
    en: 'Connect a calendar to keep it in step with your family activities, or import events from a file to move in for good.',
    beanie:
      'connect a calendar to keep it in step with your family activities, or import events from a file to move in for good.',
  },
  'calendars.action.add': {
    en: 'Add a Calendar',
    beanie: 'add a calendar',
  },
  'calendars.action.import': {
    en: 'Import Events',
    beanie: 'import events',
  },
  'calendars.addChooser.title': {
    en: 'Which Calendar Do You Use?',
    beanie: 'which calendar do you use?',
  },
  'calendars.addChooser.fileLine': {
    en: 'Use something else? You can still bring your events in.',
    beanie: 'use something else? you can still bring your events in.',
  },
  'calendars.addChooser.fileLink': {
    en: 'Import from a calendar file',
    beanie: 'import from a calendar file',
  },
  'calendars.provider.google.name': {
    en: 'Google Calendar',
    beanie: 'google calendar',
  },
  'calendars.provider.google.desc': {
    en: 'Send family activities to it, or view it here.',
    beanie: 'send family activities to it, or view it here.',
  },
  'calendars.importChooser.title': {
    en: 'Import Events',
    beanie: 'import events',
  },
  'calendars.importChooser.file.name': {
    en: 'From a calendar file',
    beanie: 'from a calendar file',
  },
  'calendars.importChooser.file.desc': {
    en: 'An .ics file exported from Apple Calendar, Outlook, TimeTree, Cozi or any other app.',
    beanie: 'an .ics file exported from apple calendar, outlook, timetree, cozi or any other app.',
  },
  'calendars.importChooser.google.name': {
    en: 'From Google Calendar: {name}',
    beanie: 'from google calendar: {name}',
  },
  'calendars.importChooser.google.desc': {
    en: 'Copy events from this calendar into beanies.family once.',
    beanie: 'copy events from this calendar into beanies.family once.',
  },
  'calendars.importChooser.connectFirst.name': {
    en: 'Connect Google Calendar first',
    beanie: 'connect google calendar first',
  },
  'calendars.importChooser.connectFirst.desc': {
    en: 'Then you can import its events.',
    beanie: 'then you can import its events.',
  },
  'calendars.accountLine': {
    en: 'Google Calendar, {account}',
    beanie: 'google calendar, {account}',
  },
  'calendars.accountLine.shared': {
    en: 'Google Calendar, shared with {account}',
    beanie: 'google calendar, shared with {account}',
  },
  'calendars.readOnly': {
    en: 'Only family members who manage the pod can add calendars or import events. Ask {names}.',
    beanie:
      'only family members who manage the pod can add calendars or import events. ask {names}.',
  },
  'calendars.readOnly.noNames': {
    en: 'Only family members who manage the pod can add calendars or import events.',
    beanie: 'only family members who manage the pod can add calendars or import events.',
  },
  'calendars.summary.connected.one': {
    en: '{count} connected',
    beanie: '{count} connected',
  },
  'calendars.summary.connected.other': {
    en: '{count} connected',
    beanie: '{count} connected',
  },
  'calendars.summary.imports.one': {
    en: '{count} import',
    beanie: '{count} import',
  },
  'calendars.summary.imports.other': {
    en: '{count} imports',
    beanie: '{count} imports',
  },
  // Calendar file import (.ics, plan 2026-12-03): the import store's messages and the
  // cannot-import reasons. Important surface: beanie values keep the real nouns.
  'calendarFile.error.notCalendar': {
    en: "This doesn't look like a calendar file. If it came from Google, unzip it first and choose the .ics file inside.",
    beanie:
      "this doesn't look like a calendar file. if it came from google, unzip it first and choose the .ics file inside.",
  },
  'calendarFile.error.empty': {
    en: 'This calendar file has no events in it.',
    beanie: 'this calendar file has no events in it.',
  },
  'calendarFile.error.tooLarge': {
    en: 'This calendar file is too large to import. Try exporting a shorter date range.',
    beanie: 'this calendar file is too large to import. try exporting a shorter date range.',
  },
  'calendarFile.error.unreadable': {
    en: "This calendar file couldn't be read. Try exporting it again.",
    beanie: "this calendar file couldn't be read. try exporting it again.",
  },
  'calendarFile.error.picker': {
    en: "The file picker couldn't open. Please try again.",
    beanie: "the file picker couldn't open. please try again.",
  },
  'calendarFile.error.generic': {
    en: 'Something went wrong while getting your events ready. Nothing was saved. Please try again.',
    beanie:
      'something went wrong while getting your events ready. nothing was saved. please try again.',
  },
  'calendarFile.error.tooMany': {
    en: "That's more than {max} events for one import. Choose a shorter look-back or untick some events.",
    beanie:
      "that's more than {max} events for one import. choose a shorter look-back or untick some events.",
  },
  'calendarFile.error.calendarUnreadable': {
    en: "We couldn't check {calendar} (connected by {name}) for events that are already there, so nothing will be imported yet. Try again, reconnect it, or disconnect it.",
    beanie:
      "we couldn't check {calendar} (connected by {name}) for events that are already there, so nothing will be imported yet. try again, reconnect it, or disconnect it.",
  },
  'calendarFile.error.calendarUnreadableNoName': {
    en: "We couldn't check {calendar} for events that are already there, so nothing will be imported yet. Try again, reconnect it, or disconnect it.",
    beanie:
      "we couldn't check {calendar} for events that are already there, so nothing will be imported yet. try again, reconnect it, or disconnect it.",
  },
  'calendarFile.error.partial': {
    en: '{saved} of {total} events saved. Run the same import again to finish.',
    beanie: '{saved} of {total} events saved. run the same import again to finish.',
  },
  'calendarFile.error.unverified': {
    en: "Your events were saved but are taking a moment to show up. It's safe to run the same import again if any are missing.",
    beanie:
      "your events were saved but are taking a moment to show up. it's safe to run the same import again if any are missing.",
  },
  'calendarFile.reason.unsupportedRepeat': {
    en: "Repeats beanies.family Can't Follow",
    beanie: "repeats beanies.family can't follow",
  },
  'calendarFile.reason.canceled': {
    en: 'Was Canceled',
    beanie: 'was canceled',
  },
  'calendarFile.reason.noStart': {
    en: 'No Start Date',
    beanie: 'no start date',
  },
  'calendarFile.reason.unreadableTimes': {
    en: 'Unreadable Dates or Times',
    beanie: 'unreadable dates or times',
  },
  'calendarFile.remove.failed': {
    en: "That import couldn't be removed. Nothing was changed. Please try again.",
    beanie: "that import couldn't be removed. nothing was changed. please try again.",
  },
  // Calendar file import UI (P4, plan 2026-12-03): the modal, the review, the Imported group.
  'calendars.group.imported': {
    en: 'Imported',
    beanie: 'imported',
  },
  'calendars.imported.status': {
    en: 'Imported',
    beanie: 'imported',
  },
  'calendars.imported.account.one': {
    en: '1 event, imported {date} by {name}',
    beanie: '1 event, imported {date} by {name}',
  },
  'calendars.imported.account.other': {
    en: '{count} events, imported {date} by {name}',
    beanie: '{count} events, imported {date} by {name}',
  },
  'calendars.imported.accountNoName.one': {
    en: '1 event, imported {date}',
    beanie: '1 event, imported {date}',
  },
  'calendars.imported.accountNoName.other': {
    en: '{count} events, imported {date}',
    beanie: '{count} events, imported {date}',
  },
  'calendars.imported.body': {
    en: 'These are ordinary beanies.family activities now. Removing the import deletes the ones nobody has changed since.',
    beanie:
      'these are ordinary beanies.family activities now. removing the import deletes the ones nobody has changed since.',
  },
  'calendars.imported.remove': {
    en: 'Remove This Import',
    beanie: 'remove this import',
  },
  'calendarFile.title': {
    en: 'Import from a Calendar File',
    beanie: 'import from a calendar file',
  },
  'calendarFile.drop.title': {
    en: 'Drop your calendar file here',
    beanie: 'drop your calendar file here',
  },
  'calendarFile.drop.body': {
    en: 'The file name ends in .ics. Nothing is saved until you have looked it over.',
    beanie: 'the file name ends in .ics. nothing is saved until you have looked it over.',
  },
  'calendarFile.drop.choose': {
    en: 'Choose a File',
    beanie: 'choose a file',
  },
  'calendarFile.howTo': {
    en: 'How Do I Get This File From...',
    beanie: 'how do i get this file from...',
  },
  'calendarFile.app.apple': {
    en: 'Apple Calendar',
    beanie: 'apple calendar',
  },
  'calendarFile.app.outlook': {
    en: 'Outlook',
    beanie: 'outlook',
  },
  'calendarFile.app.timetree': {
    en: 'TimeTree',
    beanie: 'timetree',
  },
  'calendarFile.app.cozi': {
    en: 'Cozi',
    beanie: 'cozi',
  },
  'calendarFile.reading': {
    en: 'Reading your calendar file',
    beanie: 'reading your calendar file',
  },
  'calendarFile.checking': {
    en: 'Checking your connected calendars so nothing is added twice',
    beanie: 'checking your connected calendars so nothing is added twice',
  },
  'calendarFile.review.title': {
    en: 'Review Your Events',
    beanie: 'review your events',
  },
  'calendarFile.review.lookBack': {
    en: 'Past Events to Bring In',
    beanie: 'past events to bring in',
  },
  'calendarFile.review.months': {
    en: '{count} months',
    beanie: '{count} months',
  },
  'calendarFile.review.who': {
    en: 'Who Are These For?',
    beanie: 'who are these for?',
  },
  'calendarFile.tab.import': {
    en: 'Will Import',
    beanie: 'will import',
  },
  'calendarFile.tab.already': {
    en: 'Already Here',
    beanie: 'already here',
  },
  'calendarFile.tab.cannot': {
    en: "Can't Import",
    beanie: "can't import",
  },
  'calendarFile.review.search': {
    en: 'Search events',
    beanie: 'search events',
  },
  'calendarFile.review.monthCount.one': {
    en: '1 event',
    beanie: '1 event',
  },
  'calendarFile.review.monthCount.other': {
    en: '{count} events',
    beanie: '{count} events',
  },
  'calendarFile.review.noMatches': {
    en: 'No events match your search.',
    beanie: 'no events match your search.',
  },
  'calendarFile.review.noneToImport': {
    en: "Nothing new to import. Every event is already here or can't be imported.",
    beanie: "nothing new to import. every event is already here or can't be imported.",
  },
  'calendarFile.review.noneAlready': {
    en: 'None of these events are in beanies.family yet.',
    beanie: 'none of these events are in beanies.family yet.',
  },
  'calendarFile.review.noneCannot': {
    en: 'Every event in range can be imported.',
    beanie: 'every event in range can be imported.',
  },
  'calendarFile.review.categoryAria': {
    en: 'Change category, now {category}',
    beanie: 'change category, now {category}',
  },
  'calendarFile.review.categoryTitle': {
    en: 'Choose a Category',
    beanie: 'choose a category',
  },
  'calendarFile.review.outOfRange.one': {
    en: '1 event older than {months} months is left out.',
    beanie: '1 event older than {months} months is left out.',
  },
  'calendarFile.review.outOfRange.other': {
    en: '{count} events older than {months} months are left out.',
    beanie: '{count} events older than {months} months are left out.',
  },
  'calendarFile.review.incomplete': {
    en: 'This file seems to stop partway through, so some events may be missing. Try downloading it again.',
    beanie:
      'this file seems to stop partway through, so some events may be missing. try downloading it again.',
  },
  'calendarFile.review.zoneGuessed.one': {
    en: "1 event uses a time zone beanies.family doesn't know, so its time was read as your home time.",
    beanie:
      "1 event uses a time zone beanies.family doesn't know, so its time was read as your home time.",
  },
  'calendarFile.review.zoneGuessed.other': {
    en: "{count} events use a time zone beanies.family doesn't know, so their times were read as your home time.",
    beanie:
      "{count} events use a time zone beanies.family doesn't know, so their times were read as your home time.",
  },
  'calendarFile.review.googleNote': {
    en: 'Events from the last 30 days and later are also added to your connected Google calendar, like any activity. Ones already there are matched, not added twice.',
    beanie:
      'events from the last 30 days and later are also added to your connected google calendar, like any activity. ones already there are matched, not added twice.',
  },
  'calendarFile.review.summary': {
    en: '{selected} of {total} selected. You can change or delete any of them afterwards.',
    beanie: '{selected} of {total} selected. you can change or delete any of them afterwards.',
  },
  'calendarFile.import.one': {
    en: 'Import 1 Event',
    beanie: 'import 1 event',
  },
  'calendarFile.import.other': {
    en: 'Import {count} Events',
    beanie: 'import {count} events',
  },
  'calendarFile.reason.unsupportedRepeat.desc': {
    en: 'For example "the last Friday of every month". They can come in as one-time events on their first date.',
    beanie:
      'for example "the last friday of every month". they can come in as one-time events on their first date.',
  },
  'calendarFile.reason.canceled.desc': {
    en: 'Their calendar marks them as canceled.',
    beanie: 'their calendar marks them as canceled.',
  },
  'calendarFile.reason.noStart.desc': {
    en: "The file doesn't say when they happen.",
    beanie: "the file doesn't say when they happen.",
  },
  'calendarFile.reason.unreadableTimes.desc': {
    en: "Their dates or times couldn't be read.",
    beanie: "their dates or times couldn't be read.",
  },
  'calendarFile.reason.show': {
    en: 'Show',
    beanie: 'show',
  },
  'calendarFile.reason.hide': {
    en: 'Hide',
    beanie: 'hide',
  },
  'calendarFile.oneTime.add.one': {
    en: 'Import 1 as One-Time',
    beanie: 'import 1 as one-time',
  },
  'calendarFile.oneTime.add.other': {
    en: 'Import {count} as One-Time',
    beanie: 'import {count} as one-time',
  },
  'calendarFile.oneTime.included': {
    en: 'Added to Will Import as one-time events.',
    beanie: 'added to will import as one-time events.',
  },
  'calendarFile.oneTime.remove': {
    en: 'Leave Them Out',
    beanie: 'leave them out',
  },
  'calendarFile.importing': {
    en: 'Importing...',
    beanie: 'importing...',
  },
  'calendarFile.importing.progress': {
    en: 'Adding {saved} of {total} events',
    beanie: 'adding {saved} of {total} events',
  },
  'calendarFile.done.title.one': {
    en: '1 Event Imported',
    beanie: '1 event imported',
  },
  'calendarFile.done.title.other': {
    en: '{count} Events Imported',
    beanie: '{count} events imported',
  },
  'calendarFile.done.body': {
    en: "They're on your family calendar now.",
    beanie: "they're on your family calendar now.",
  },
  'calendarFile.done.see': {
    en: 'See the Calendar',
    beanie: 'see the calendar',
  },
  'calendarFile.tally.imported': {
    en: 'Imported',
    beanie: 'imported',
  },
  'calendarFile.tally.already': {
    en: 'Already here',
    beanie: 'already here',
  },
  'calendarFile.tally.leftOut': {
    en: 'Left out by you',
    beanie: 'left out by you',
  },
  'calendarFile.tally.cannot': {
    en: "Couldn't import",
    beanie: "couldn't import",
  },
  'calendarFile.toast.partial': {
    en: 'Some events were saved',
    beanie: 'some events were saved',
  },
  'calendarFile.toast.saved': {
    en: 'Events saved',
    beanie: 'events saved',
  },
  'calendarFile.toast.notImported': {
    en: 'Nothing was imported yet',
    beanie: 'nothing was imported yet',
  },
  'calendarFile.toast.rechecked': {
    en: 'Your connected calendars changed, so they were checked again. Look over the list, then import.',
    beanie:
      'your connected calendars changed, so they were checked again. look over the list, then import.',
  },
  'calendarFile.toast.nothing': {
    en: 'Tick at least one event to import.',
    beanie: 'tick at least one event to import.',
  },
  'calendarFile.remove.title': {
    en: 'Remove This Import?',
    beanie: 'remove this import?',
  },
  'calendarFile.remove.message': {
    en: 'Events from this import that nobody has changed since are deleted. Changed ones stay.',
    beanie: 'events from this import that nobody has changed since are deleted. changed ones stay.',
  },
  'calendarFile.remove.detail.remove.one': {
    en: '1 event will be removed.',
    beanie: '1 event will be removed.',
  },
  'calendarFile.remove.detail.remove.other': {
    en: '{count} events will be removed.',
    beanie: '{count} events will be removed.',
  },
  'calendarFile.remove.detail.kept.one': {
    en: '1 that someone has changed or is using will stay.',
    beanie: '1 that someone has changed or is using will stay.',
  },
  'calendarFile.remove.detail.kept.other': {
    en: '{count} that someone has changed or is using will stay.',
    beanie: '{count} that someone has changed or is using will stay.',
  },
  'calendarFile.remove.confirm': {
    en: 'Remove Events',
    beanie: 'remove events',
  },
  'calendarFile.remove.keep': {
    en: 'Keep Them',
    beanie: 'keep them',
  },
  'calendarFile.remove.done.one': {
    en: '1 event removed',
    beanie: '1 event removed',
  },
  'calendarFile.remove.done.other': {
    en: '{count} events removed',
    beanie: '{count} events removed',
  },
  'calendarFile.remove.doneKept.one': {
    en: '1 changed event was kept.',
    beanie: '1 changed event was kept.',
  },
  'calendarFile.remove.doneKept.other': {
    en: '{count} changed events were kept.',
    beanie: '{count} changed events were kept.',
  },
  'calendarFile.remove.missing': {
    en: 'That import was already removed.',
    beanie: 'that import was already removed.',
  },
  // Apple Calendar import from the calendars on an iPhone or iPad (plan 2026-12-09, #160).
  // Important surface: permission, settings and read failures keep their real nouns
  // (calendar, events, permission, settings, device) in beanie mode and only drop case.
  'calendarDevice.option.name': {
    en: 'From Apple Calendar',
    beanie: 'from apple calendar',
  },
  'calendarDevice.option.desc': {
    en: 'Bring in events from the calendars on this iPhone or iPad.',
    beanie: 'bring in events from the calendars on this iphone or ipad.',
  },
  // The one pointer sentence: the disabled chooser row on web and Android, and the
  // "unavailable" state (an iPhone app running on a Mac). An expectation, never a failure.
  'calendarDevice.pointer': {
    en: 'Open beanies.family on your iPhone or iPad to import from Apple Calendar.',
    beanie: 'open beanies.family on your iphone or ipad to import from apple calendar.',
  },
  'calendarDevice.title': {
    en: 'Import from Apple Calendar',
    beanie: 'import from apple calendar',
  },
  'calendarDevice.explainer': {
    en: 'beanies.family will read the calendars on this device once, so you can choose which events to import. Nothing in your calendar is changed.',
    beanie:
      'beanies.family will read the calendars on this device once, so you can choose which events to import. nothing in your calendar is changed.',
  },
  'calendarDevice.choose.body': {
    en: 'Choose the calendars to import events from.',
    beanie: 'choose the calendars to import events from.',
  },
  'calendarDevice.choose.read': {
    en: 'Read Events',
    beanie: 'read events',
  },
  'calendarDevice.choose.subscribed': {
    en: 'A subscribed calendar, so it starts unticked',
    beanie: 'a subscribed calendar, so it starts unticked',
  },
  'calendarDevice.refused': {
    en: "beanies.family doesn't have permission to read your calendars. You can turn it on in Settings.",
    beanie:
      "beanies.family doesn't have permission to read your calendars. you can turn it on in settings.",
  },
  'calendarDevice.writeOnly': {
    en: 'beanies.family has permission to add events, but not to read them. You can choose Full Access in Settings.',
    beanie:
      'beanies.family has permission to add events, but not to read them. you can choose full access in settings.',
  },
  'calendarDevice.openSettings': {
    en: 'Open Settings',
    beanie: 'open settings',
  },
  'calendarDevice.noCalendars': {
    en: 'There are no calendars on this device to import from.',
    beanie: 'there are no calendars on this device to import from.',
  },
  'calendarDevice.empty': {
    en: 'No events were found in these calendars for this period.',
    beanie: 'no events were found in these calendars for this period.',
  },
  'calendarDevice.reading': {
    en: 'Reading your calendars',
    beanie: 'reading your calendars',
  },
  'calendarDevice.error.unreadable': {
    en: "We couldn't read your calendars. Please try again.",
    beanie: "we couldn't read your calendars. please try again.",
  },
  'calendarDevice.error.tooMany': {
    en: "That's too many events to import at once. Choose fewer calendars and try again.",
    beanie: "that's too many events to import at once. choose fewer calendars and try again.",
  },
  'calendarDevice.error.changed': {
    en: 'The calendars on this device have changed. Check your choices and try again.',
    beanie: 'the calendars on this device have changed. check your choices and try again.',
  },
  'calendarDevice.error.status': {
    en: "We couldn't check calendar access on this device. Please try again.",
    beanie: "we couldn't check calendar access on this device. please try again.",
  },
  'calendarDevice.settingsFailed.title': {
    en: "Settings didn't open",
    beanie: "settings didn't open",
  },
  'calendarDevice.settingsFailed.message': {
    en: 'You can turn on calendar access in Settings › beanies.family › Calendars.',
    beanie: 'you can turn on calendar access in settings › beanies.family › calendars.',
  },
  // The Beanie Lab — per-device opt-in to experimental/in-development features.
  'settings.beanieLab.title': { en: 'The Beanie Lab', beanie: 'the beanie lab' },
  'settings.beanieLab.blurb': {
    en: "Get a sneak peek at some of our latest and greatest, fresh from the lab. Just keep in mind they're still in development, so they might act up, wander off, or not work at all (yet!).",
    beanie:
      "get a sneak peek at some of our latest and greatest beans, fresh from the lab. just keep in mind they're still sprouting, so they might act up, wander off, or not work at all (yet!).",
  },
  'settings.beanieLab.enableLabel': {
    en: 'Enable experimental features',
    beanie: 'enable experimental features',
  },
  'settings.beanieLab.enableHint': {
    en: 'This device only · off by default',
    beanie: 'this device only · off by default',
  },
  'settings.beanieLab.testingTag': { en: 'Testing', beanie: 'testing' },
  'settings.beanieLab.empty': {
    en: "Flip the switch to reveal what's brewing in the lab.",
    beanie: "flip the switch to reveal what's brewing in the lab.",
  },
  // ── One-time Google Calendar import (#94) ──────────────────────────────
  // These tell a parent what will happen to events that already exist in their
  // Google Calendar, so the beanie values keep the real nouns ("Google",
  // "calendar", "events", "changes"). A reader who does not know the joke must
  // not be able to act wrongly here. Enforced by `uiStrings.test.ts`.
  'calendarImport.start': { en: 'Import my events', beanie: 'import my events' },
  'calendarImport.choose.body': {
    en: 'beanies reads the next 12 months of the calendars you tick and shows you what it found. Nothing is imported until you choose it.',
    beanie:
      'beanies reads the next 12 months of the calendars you tick and shows you what it found. nothing is imported until you choose it.',
  },
  'calendarImport.choose.readOnly': {
    en: 'Read-only, so beanies cannot import from it',
    beanie: 'read-only, so beanies cannot import from it',
  },
  'calendarImport.choose.privacy': {
    en: 'beanies reads only the title, time, place and repeat pattern of your events. It never reads your guest lists.',
    beanie:
      'beanies reads only the title, time, place and repeat pattern of your events. it never reads your guest lists.',
  },
  'calendarImport.choose.untitled': { en: 'Untitled calendar', beanie: 'untitled calendar' },
  'calendarImport.choose.scan': {
    en: 'Find events to import',
    beanie: 'find events to import',
  },
  'calendarImport.scanning': {
    en: 'Reading your calendars…',
    beanie: 'reading your calendars…',
  },
  'calendarImport.review.body': {
    en: 'Everything is ticked. Untick anything you do not want imported.',
    beanie: 'everything is ticked. untick anything you do not want imported.',
  },
  'calendarImport.review.empty': {
    en: 'Nothing to import. beanies already has every event on the calendars you picked.',
    beanie: 'nothing to import. beanies already has every event on the calendars you picked.',
  },
  'calendarImport.review.truncated': {
    en: 'Showing the first {count} events, soonest first.',
    beanie: 'showing the first {count} events, soonest first.',
  },
  'calendarImport.review.skipped': {
    en: 'beanies could not read {count} of your calendars, so nothing from them is listed.',
    beanie: 'beanies could not read {count} of your calendars, so nothing from them is listed.',
  },
  'calendarImport.selectAll': { en: 'Select all', beanie: 'select all' },
  'calendarImport.deselectAll': { en: 'Deselect all', beanie: 'deselect all' },
  'calendarImport.ticked': {
    en: '{selected} of {total} ticked',
    beanie: '{selected} of {total} ticked',
  },
  // Pluralized pairs, chosen in-template by count (the app's `t()` takes a key
  // only). "Import 1 events" on the primary button of an irreversible-feeling
  // action is exactly the kind of sloppiness that makes a person hesitate.
  'calendarImport.import.one': { en: 'Import 1 event', beanie: 'import 1 event' },
  'calendarImport.import.other': {
    en: 'Import {count} events',
    beanie: 'import {count} events',
  },
  // The three outcomes, in the fewest words that still say what ONGOING
  // relationship each event will have with Google. That relationship is the only
  // thing that differs between them, and getting it wrong costs a person either a
  // duplicate or an edit that silently never reaches their calendar.
  'calendarImport.chip.adopt': { en: 'kept in sync', beanie: 'kept in sync' },
  'calendarImport.chip.copy': { en: 'copy only', beanie: 'copy only' },
  'calendarImport.chip.once': { en: 'next date only', beanie: 'next date only' },
  'calendarImport.chip.already': { en: 'already imported', beanie: 'already imported' },
  'calendarImport.legend.adopt': {
    en: 'Editing it here updates the original event in Google. There is no second copy.',
    beanie: 'editing it here updates the original event in google. there is no second copy.',
  },
  'calendarImport.legend.copy': {
    en: 'Someone else created it, so beanies cannot change it in Google. Your edits stay here.',
    beanie: 'someone else created it, so beanies cannot change it in google. your edits stay here.',
  },
  'calendarImport.legend.once': {
    en: 'It repeats in a way beanies cannot match, so only its next date is imported.',
    beanie: 'it repeats in a way beanies cannot match, so only its next date is imported.',
  },
  'calendarImport.allDay': { en: 'All day', beanie: 'all day' },
  'calendarImport.noTitle': { en: '(no title)', beanie: '(no title)' },
  // `confirm()` takes translation KEYS for title and message, and only its
  // `detail` is an interpolated plain string, so the counts live there. The two
  // halves are separate keys so a run that is all one kind does not read
  // "0 events are copied into beanies".
  'calendarImport.confirm.title': {
    en: 'Import these events?',
    beanie: 'import these events?',
  },
  'calendarImport.confirm.body': {
    en: 'This import runs once. Nothing in your Google Calendar is deleted, and nothing is duplicated.',
    beanie:
      'this import runs once. nothing in your google calendar is deleted, and nothing is duplicated.',
  },
  'calendarImport.confirm.sync.one': {
    en: '1 event will be kept in sync with Google, so editing it here updates the original.',
    beanie: '1 event will be kept in sync with google, so editing it here updates the original.',
  },
  'calendarImport.confirm.sync.other': {
    en: '{count} events will be kept in sync with Google, so editing one here updates the original.',
    beanie:
      '{count} events will be kept in sync with google, so editing one here updates the original.',
  },
  'calendarImport.confirm.copy.one': {
    en: '1 event is copied into beanies and left untouched in Google.',
    beanie: '1 event is copied into beanies and left untouched in google.',
  },
  'calendarImport.confirm.copy.other': {
    en: '{count} events are copied into beanies and left untouched in Google.',
    beanie: '{count} events are copied into beanies and left untouched in google.',
  },
  'calendarImport.confirm.go': { en: 'Import them', beanie: 'import them' },
  'calendarImport.done.one': {
    en: '1 event is in your planner',
    beanie: '1 event is in your planner',
  },
  'calendarImport.done.other': {
    en: '{count} events are in your planner',
    beanie: '{count} events are in your planner',
  },
  'calendarImport.failed.title': { en: "That didn't work", beanie: "that didn't work" },
  'calendarImport.failed.body': {
    en: 'Nothing was imported, and nothing in your Google Calendar changed. Try again in a moment.',
    beanie:
      'nothing was imported, and nothing in your google calendar changed. try again in a moment.',
  },
  // 🔴 This is the "it worked, but beanies could not see it yet" case. It must
  // NEVER read like a failure: the events ARE saved, and a user who retries would
  // end up with two of everything. The beanie values keep the real nouns.
  'calendarImport.unverified.title': {
    en: 'Your events are in',
    beanie: 'your events are in',
  },
  'calendarImport.unverified.body': {
    en: 'They were saved, but beanies could not show them straight away. Reopen your planner in a moment and they will be there. Do not run the import again, or you will get two of everything.',
    beanie:
      'they were saved, but beanies could not show them straight away. reopen your planner in a moment and they will be there. do not run the import again, or you will get two of everything.',
  },
  'calendarImport.scanFailed.title': {
    en: "beanies couldn't read your calendars",
    beanie: "beanies couldn't read your calendars",
  },
  'calendarImport.scanFailed.body': {
    en: 'Nothing was imported, and nothing in your Google Calendar changed. Check your connection and try again.',
    beanie:
      'nothing was imported, and nothing in your google calendar changed. check your connection and try again.',
  },
  'calendarSync.intro': {
    en: 'Connect a calendar and your family activities are pushed to it automatically. beanies stays your source of truth. Edits always happen here.',
    beanie:
      'connect a calendar and your family beans are pushed to it automatically. beanies stays your source of truth. edits always happen here.',
  },
  'calendarSync.primaryCalendar': { en: 'Primary calendar', beanie: 'primary calendar' },
  // A synced calendar whose name cannot be read right now (never "Primary calendar"
  // unless it is the account's primary).
  'calendarSync.calendarNameUnavailable': {
    en: 'Calendar name unavailable',
    beanie: 'calendar name unavailable',
  },
  // #34 clash nudge — toggle and the activity indicator.
  'calendarSync.clashNudge.title': {
    en: 'Warn me about clashes with my other calendars',
    beanie: 'warn me about clashes with my other calendars',
  },
  'calendarSync.clashNudge.hint': {
    en: 'beanies only reads when your events are, never what they are.',
    beanie: 'beanies only reads when your events are, never what they are.',
  },
  'calendarSync.clashNudge.label': { en: 'Clash warnings', beanie: 'clash warnings' },
  // #34 drawer callout + overlap-mark tooltip. `{calendar}` is the label resolved
  // in `useClash`: `ownCalendarLabel` for a connected calendar, a view-only
  // calendar's own name as stored (plan 2026-11-17 A5).
  'calendarSync.clash.overlaps': { en: 'Overlaps {calendar}', beanie: 'overlaps {calendar}' },
  'calendarSync.clash.ownCalendarLabel': {
    en: 'your {email} calendar',
    beanie: 'your {email} calendar',
  },
  'calendarSync.clash.dismissHint': {
    en: 'Dismiss if you expected it.',
    beanie: 'dismiss if you expected it.',
  },
  'calendarSync.clash.thisIsOk': { en: 'This is OK', beanie: 'this is ok' },
  'calendarSync.clash.reschedule': { en: 'Reschedule…', beanie: 'reschedule…' },
  'calendarSync.clash.whatsThis': { en: "What's this?", beanie: "what's this?" },
  'calendarSync.clash.acknowledgedLine': {
    en: "You're OK with this overlap",
    beanie: "you're ok with this overlap",
  },
  'calendarSync.clash.undo': { en: 'Undo', beanie: 'undo' },
  'calendarSync.connectOnDesktop': {
    en: 'Open beanies in a desktop browser to connect a calendar. Once connected, it syncs on all your devices.',
    beanie:
      'open beanies in a desktop browser to connect a calendar. once connected, it syncs on all your devices.',
  },
  'calendarSync.reconnect.bannerTitle': {
    en: 'Calendar sync paused',
    beanie: 'calendar sync paused',
  },
  'calendarSync.reconnect.bannerSub': {
    en: 'Google needs you to reconnect {account} before your activities can sync again.',
    beanie: 'google needs you to reconnect {account} before your activities can sync again.',
  },
  'calendarSync.reconnect.bannerSubGeneric': {
    en: 'Google needs you to reconnect this calendar before your activities can sync again.',
    beanie: 'google needs you to reconnect this calendar before your activities can sync again.',
  },
  'calendarSync.reconnect.bannerError': {
    en: "That didn't work. Please try again.",
    beanie: "that didn't work. please try again.",
  },
  'calendarSync.reconnect.dismiss': { en: 'Dismiss', beanie: 'dismiss' },
  'calendarSync.strayRemoved.title': {
    en: 'Duplicate Calendar Event Removed',
    beanie: 'duplicate calendar event removed',
  },
  'calendarSync.strayRemoved.message.one': {
    en: 'An out-of-date copy of “{title}” was removed from Google Calendar. Your activity is unchanged.',
    beanie:
      'an out-of-date copy of “{title}” was removed from google calendar. your activity is unchanged.',
  },
  'calendarSync.strayRemoved.message.other': {
    en: '{count} out-of-date copies of beanies.family events were removed from Google Calendar. Your activities are unchanged.',
    beanie:
      '{count} out-of-date copies of beanies.family events were removed from google calendar. your activities are unchanged.',
  },
  'calendarSync.status.ok': { en: 'Synced', beanie: 'synced' },
  'calendarSync.status.needsReconnect': { en: 'Reconnect Needed', beanie: 'reconnect needed' },
  'calendarSync.status.error': { en: 'Sync Error', beanie: 'sync error' },
  'calendar.error.connectRetry': {
    en: 'We couldn’t finish connecting your calendar. Please tap Connect and try again.',
    beanie: 'we couldn’t finish connecting your calendar. please tap connect and try again.',
  },
  'calendar.error.popupBlocked': {
    en: 'Your browser blocked the Google sign-in window. Allow pop-ups and try again.',
    beanie: 'your browser blocked the google sign-in window. allow pop-ups and try again.',
  },
  'calendarSync.status.disconnecting': { en: 'Removing…', beanie: 'removing…' },
  'calendarSync.action.connect': {
    en: 'Connect a Calendar',
    beanie: 'connect a calendar',
  },
  'calendarSync.action.connectAnother': {
    en: 'Connect Another Calendar',
    beanie: 'connect another calendar',
  },
  // The add step (CalendarConnectModal): consent, then pick the calendar.
  'calendarSync.connect.expectation': {
    en: 'When Google asks, pick your account and keep the calendar boxes ticked so beanies.family can add your family activities.',
    beanie:
      'when google asks, pick your account and keep the calendar boxes ticked so beanies.family can add your family activities.',
  },
  'calendarSync.connect.continue': {
    en: 'Continue with Google',
    beanie: 'continue with google',
  },
  'calendarSync.connect.loading': {
    en: 'Looking up your calendars…',
    beanie: 'looking up your calendars…',
  },
  'calendarSync.connect.chooseLabel': { en: 'Which Calendar?', beanie: 'which calendar?' },
  'calendarSync.connect.account': {
    en: 'Calendars in {account}',
    beanie: 'calendars in {account}',
  },
  'calendarSync.connect.reason.alreadyConnected': {
    en: 'Already connected',
    beanie: 'already connected',
  },
  'calendarSync.connect.reason.viewOnly': {
    en: 'You can only view this calendar in Google',
    beanie: 'you can only view this calendar in google',
  },
  'calendarSync.connect.noneEligible': {
    en: 'None of these calendars can take your family activities. Close this and continue with a different Google account.',
    beanie:
      'none of these calendars can take your family activities. close this and continue with a different google account.',
  },
  'calendarSync.connect.confirm': { en: 'Connect Calendar', beanie: 'connect calendar' },
  'calendarSync.connect.connecting': { en: 'Connecting…', beanie: 'connecting…' },
  // View-only calendars (plan 2026-11-17, B): the drawer's two groups and the add
  // step's role choice, account choice and view-only sentences. Consent surface:
  // real nouns in beanie mode.
  'calendarSync.introWithView': {
    en: 'Connect a calendar to send your family activities to it, or to view its events here. beanies.family never changes a calendar you only view.',
    beanie:
      'connect a calendar to send your family activities to it, or to view its events here. beanies.family never changes a calendar you only view.',
  },
  'calendarSync.group.synced': {
    en: 'Synced from beanies.family',
    beanie: 'synced from beanies.family',
  },
  'calendarSync.group.viewOnly': { en: 'View Only', beanie: 'view only' },
  // The group for settings that apply to every connected calendar (the clash toggle).
  'calendarSync.group.all': { en: 'All Calendars', beanie: 'all calendars' },
  // The quiet link after "Synced from beanies.family": opens the sync help article's
  // section on why the sync is one-way. The aria label says where it goes.
  'calendarSync.pushOnly.link': { en: '(push only)', beanie: '(push only)' },
  'calendarSync.pushOnly.ariaLabel': {
    en: 'Why sync is push only (opens help)',
    beanie: 'why sync is push only (opens help)',
  },
  'calendarSync.connect.roleLabel': {
    en: 'How Should beanies.family Use It?',
    beanie: 'how should beanies.family use it?',
  },
  'calendarSync.connect.role.sync.title': {
    en: 'Sync from beanies.family',
    beanie: 'sync from beanies.family',
  },
  'calendarSync.connect.role.sync.body': {
    en: 'Your family activities are added to this calendar.',
    beanie: 'your family activities are added to this calendar.',
  },
  'calendarSync.connect.role.view.title': { en: 'View Only', beanie: 'view only' },
  'calendarSync.connect.role.view.body': {
    en: 'Its events show on the family calendar for information. beanies.family never changes it.',
    beanie:
      'its events show on the family calendar for information. beanies.family never changes it.',
  },
  'calendarSync.connect.accountLabel': {
    en: 'Which Google Account?',
    beanie: 'which google account?',
  },
  'calendarSync.connect.differentAccount': {
    en: 'Use a Different Google Account',
    beanie: 'use a different google account',
  },
  'calendarSync.connect.next': { en: 'Continue', beanie: 'continue' },
  'calendarSync.connect.viewBreadth': {
    en: "Signing in lets your family's devices read this account's calendars. beanies.family only fetches the ones you add.",
    beanie:
      "signing in lets your family's devices read this account's calendars. beanies.family only fetches the ones you add.",
  },
  'calendarSync.connect.viewReminder': {
    en: "Everyone in your pod will see these events, so it's kind to let the calendar's owner know.",
    beanie:
      "everyone in your pod will see these events, so it's kind to let the calendar's owner know.",
  },
  'calendarSync.connect.access.reader': { en: 'You can view it', beanie: 'you can view it' },
  'calendarSync.connect.access.freeBusy': { en: 'Busy times only', beanie: 'busy times only' },
  'calendarSync.connect.access.edit': { en: 'You can edit it', beanie: 'you can edit it' },
  'calendarSync.connect.viewNoneEligible': {
    en: 'All of these calendars are already connected. Close this and use a different Google account.',
    beanie:
      'all of these calendars are already connected. close this and use a different google account.',
  },
  'calendarSync.connect.viewMissingScope': {
    en: "Permission to see the events on your calendars wasn't granted, so no calendar was added. Try again and keep the calendar boxes ticked.",
    beanie:
      "permission to see the events on your calendars wasn't granted, so no calendar was added. try again and keep the calendar boxes ticked.",
  },
  'calendarSync.connect.syncMissingScope': {
    en: "Permission to add events to your calendar wasn't granted, so no calendar was connected. Try again and keep the calendar box ticked.",
    beanie:
      "permission to add events to your calendar wasn't granted, so no calendar was connected. try again and keep the calendar box ticked.",
  },
  'calendarSync.connect.viewNoListScope': {
    en: "Permission to see your list of calendars wasn't granted, so there is nothing to choose from. Try again and keep the calendar boxes ticked.",
    beanie:
      "permission to see your list of calendars wasn't granted, so there is nothing to choose from. try again and keep the calendar boxes ticked.",
  },
  'calendarSync.action.reconnect': { en: 'Reconnect', beanie: 'reconnect' },
  'calendarSync.action.syncNow': { en: 'Sync now', beanie: 'sync now' },
  'calendarSync.action.disconnect': { en: 'Disconnect', beanie: 'disconnect' },
  'calendarSync.disconnect.title': {
    en: 'Disconnect this calendar?',
    beanie: 'disconnect this calendar?',
  },
  'calendarSync.disconnect.message': {
    en: 'beanies will remove the events it added to this calendar. Your activities stay safe in beanies.',
    beanie:
      'beanies will remove the events it added to this calendar. your activities stay safe in beanies.',
  },
  'calendarSync.disconnect.confirm': { en: 'Disconnect', beanie: 'disconnect' },
  'calendarSync.toast.connected.title': { en: 'Calendar connected', beanie: 'calendar connected' },
  'calendarSync.toast.connected.message': {
    en: 'Your activities will sync to this calendar.',
    beanie: 'your activities will sync to this calendar.',
  },
  'calendarSync.toast.reconnected.title': { en: 'Reconnected', beanie: 'reconnected' },
  'calendarSync.toast.reconnected.message': {
    en: 'Syncing resumed for this calendar.',
    beanie: 'syncing resumed for this calendar.',
  },
  'calendarSync.toast.synced.title': { en: 'Synced', beanie: 'synced' },
  'calendarSync.toast.synced.message': {
    en: 'Your activities are up to date.',
    beanie: 'your activities are up to date.',
  },
  'calendarSync.toast.disconnected.title': {
    en: 'Calendar disconnected',
    beanie: 'calendar disconnected',
  },
  'calendarSync.toast.disconnected.message': {
    en: 'beanies stopped syncing to this calendar.',
    beanie: 'beanies stopped syncing to this calendar.',
  },
  'calendarSync.toast.syncFailed.title': { en: "Couldn't sync", beanie: "couldn't sync" },
  'calendarSync.toast.syncFailed.message': {
    en: 'Something went wrong syncing this calendar. beanies will try again automatically.',
    beanie: 'something went wrong syncing this calendar. beanies will try again automatically.',
  },
  'calendarSync.toast.syncReconnect.title': { en: 'Reconnect needed', beanie: 'reconnect needed' },
  'calendarSync.toast.syncReconnect.message': {
    en: 'Google needs you to reconnect this calendar before it can sync again.',
    beanie: 'google needs you to reconnect this calendar before it can sync again.',
  },
  'calendarSync.toast.disconnectPartial.title': {
    en: 'Partly disconnected',
    beanie: 'partly disconnected',
  },
  'calendarSync.toast.disconnectPartial.message': {
    en: "Some events couldn't be removed yet. beanies will finish next time you open this.",
    beanie: "some events couldn't be removed yet. beanies will finish next time you open this.",
  },
  'calendarSync.toast.connectFailed.title': { en: "Couldn't connect", beanie: "couldn't connect" },
  'calendarSync.toast.confirmFailed.message': {
    en: "This calendar wasn't connected, and nothing was sent to it. Please try again.",
    beanie: "this calendar wasn't connected, and nothing was sent to it. please try again.",
  },
  // View-only calendars (plan 2026-11-17): health and action-failure toasts from
  // `calendarViewStore`. Important surface: real nouns in beanie mode.
  'calendarView.toast.openSettings': { en: 'Open Settings', beanie: 'open settings' },
  'calendarView.toast.unavailable.title': {
    en: 'A calendar is no longer shared',
    beanie: 'a calendar is no longer shared',
  },
  'calendarView.toast.unavailable.message': {
    en: 'A view-only calendar is no longer shared with you, so its events are hidden. You can remove it in Settings.',
    beanie:
      'a view-only calendar is no longer shared with you, so its events are hidden. you can remove it in settings.',
  },
  'calendarView.toast.needsReconnect.title': { en: 'Sign in again', beanie: 'sign in again' },
  'calendarView.toast.needsReconnect.message': {
    en: 'Sign in to the Google account again to keep seeing a view-only calendar.',
    beanie: 'sign in to the google account again to keep seeing a view-only calendar.',
  },
  'calendarView.toast.reconnected.title': { en: 'Reconnected', beanie: 'reconnected' },
  'calendarView.toast.reconnected.message': {
    en: 'This calendar will show its events again.',
    beanie: 'this calendar will show its events again.',
  },
  'calendarView.toast.connectFailed.title': { en: "Couldn't connect", beanie: "couldn't connect" },
  'calendarView.toast.connectFailed.message': {
    en: "Signing in to the Google account didn't finish. Please try again.",
    beanie: "signing in to the google account didn't finish. please try again.",
  },
  'calendarView.toast.listFailed.title': {
    en: "Couldn't load calendars",
    beanie: "couldn't load calendars",
  },
  'calendarView.toast.listFailed.message': {
    en: "The calendars on this Google account couldn't be loaded. Please try again.",
    beanie: "the calendars on this google account couldn't be loaded. please try again.",
  },
  'calendarView.toast.saveFailed.title': { en: "Couldn't save", beanie: "couldn't save" },
  'calendarView.toast.addFailed.message': {
    en: "This calendar wasn't added. Please try again.",
    beanie: "this calendar wasn't added. please try again.",
  },
  'calendarView.toast.updateFailed.message': {
    en: "This change to the calendar wasn't saved. Please try again.",
    beanie: "this change to the calendar wasn't saved. please try again.",
  },
  'calendarView.toast.removeFailed.message': {
    en: "This calendar wasn't removed. Please try again.",
    beanie: "this calendar wasn't removed. please try again.",
  },
  'calendarView.toast.calendarGone.message': {
    en: 'This calendar was removed on another device, so nothing was changed.',
    beanie: 'this calendar was removed on another device, so nothing was changed.',
  },
  'calendarView.toast.accountGone.message': {
    en: 'This Google account is no longer connected, so nothing was changed. Please sign in to it again.',
    beanie:
      'this google account is no longer connected, so nothing was changed. please sign in to it again.',
  },
  'calendarView.toast.consentGone.message': {
    en: 'The Google sign-in is no longer waiting, so no calendar was added. Please sign in again.',
    beanie:
      'the google sign-in is no longer waiting, so no calendar was added. please sign in again.',
  },
  'calendarView.toast.added.title': { en: 'Calendar added', beanie: 'calendar added' },
  'calendarView.toast.added.message': {
    en: 'Its events will show on the family calendar.',
    beanie: 'its events will show on the family calendar.',
  },
  'calendarView.toast.disconnected.title': {
    en: 'Calendar disconnected',
    beanie: 'calendar disconnected',
  },
  'calendarView.toast.disconnected.message': {
    en: 'Its events no longer show in beanies.family. Nothing changed in Google.',
    beanie: 'its events no longer show in beanies.family. nothing changed in google.',
  },
  // The view-only calendar's settings card (ViewedCalendarCard) and its disconnect
  // confirm. Connection and loss surface: real nouns in beanie mode.
  'calendarView.card.sharedWith': { en: 'Shared with {email}', beanie: 'shared with {email}' },
  'calendarView.card.connected': { en: 'Connected', beanie: 'connected' },
  // The closed row's status pill for a calendar that needs attention (Heritage Orange).
  'calendarView.card.status.unavailable': { en: 'No Longer Shared', beanie: 'no longer shared' },
  'calendarView.card.status.needsReconnect': { en: 'Sign In Again', beanie: 'sign in again' },
  'calendarView.card.showDetails': { en: 'Show Details', beanie: 'show details' },
  'calendarView.card.busyOnly': { en: 'Show as Busy Only', beanie: 'show as busy only' },
  'calendarView.card.busyLocked': {
    en: 'This calendar only shares busy times with you.',
    beanie: 'this calendar only shares busy times with you.',
  },
  'calendarView.card.colorLabel': { en: 'Color', beanie: 'color' },
  'calendarView.card.inBriefing': {
    en: 'Include in Daily Briefing',
    beanie: 'include in daily briefing',
  },
  'calendarView.card.inWidgets': {
    en: 'Include in Home-Screen Widgets',
    beanie: 'include in home-screen widgets',
  },
  'calendarView.card.inWidgetsHint': {
    en: "Saves this calendar's events on this device for the widget.",
    beanie: "saves this calendar's events on this device for the widget.",
  },
  'calendarView.card.state.unavailable': {
    en: 'No longer shared with you',
    beanie: 'no longer shared with you',
  },
  'calendarView.card.state.needsReconnect': {
    en: 'Sign in again to keep seeing this calendar',
    beanie: 'sign in again to keep seeing this calendar',
  },
  'calendarView.card.state.stale': {
    en: "Couldn't refresh just now. Showing the last update.",
    beanie: "couldn't refresh just now. showing the last update.",
  },
  'calendarView.card.state.truncated': {
    en: 'This calendar is very busy, so some events may be missing.',
    beanie: 'this calendar is very busy, so some events may be missing.',
  },
  'calendarView.disconnect.title': {
    en: 'Disconnect this calendar?',
    beanie: 'disconnect this calendar?',
  },
  'calendarView.disconnect.message': {
    en: 'Its events will disappear from beanies.family for the whole family. Nothing changes in Google.',
    beanie:
      'its events will disappear from beanies.family for the whole family. nothing changes in google.',
  },
  // View-only events on the planner (plan 2026-11-17, C1/C2)
  'calendarView.event.busy': { en: 'Busy', beanie: 'busy' },
  'calendarView.event.viewOnly': { en: 'View Only', beanie: 'view only' },
  'calendarView.event.spoken': {
    en: '{title}, view only, {calendar}',
    beanie: '{title}, view only, {calendar}',
  },
  'calendarView.event.spokenTimed': {
    en: '{title}, {time}, view only, {calendar}',
    beanie: '{title}, {time}, view only, {calendar}',
  },
  'calendarView.event.when': { en: 'When', beanie: 'when' },
  'calendarView.event.where': { en: 'Where', beanie: 'where' },
  'calendarView.event.allDayOn': { en: '{date}, all day', beanie: '{date}, all day' },
  'calendarView.event.timedOn': { en: '{date}, {from} to {to}', beanie: '{date}, {from} to {to}' },
  'calendarView.event.range': { en: '{from} to {to}', beanie: '{from} to {to}' },
  'calendarView.event.note': {
    en: "View only. This event lives in Google Calendar, so it can't be changed in beanies.family.",
    beanie:
      "view only. this event lives in google calendar, so it can't be changed in beanies.family.",
  },
  'calendarView.event.noteBusy': {
    en: 'View only. This calendar shares busy times only, so the title and place stay private.',
    beanie: 'view only. this calendar shares busy times only, so the title and place stay private.',
  },
  'calendarView.event.openInGoogle': {
    en: 'Open in Google Calendar',
    beanie: 'open in google calendar',
  },
  // View-only events in search, the daily briefing and widgets (plan 2026-11-17, C5-C7)
  'calendarView.search.group': { en: 'View-Only Events', beanie: 'view-only events' },
  'calendarView.search.subtitle': {
    en: '{date} · {calendar} · {marker}',
    beanie: '{date} · {calendar} · {marker}',
  },
  'calendarView.briefing.timed': {
    en: '{calendar}: {title}, {from} to {to}',
    beanie: '{calendar}: {title}, {from} to {to}',
  },
  'calendarView.briefing.timedNoEnd': {
    en: '{calendar}: {title}, from {from}',
    beanie: '{calendar}: {title}, from {from}',
  },
  'calendarView.briefing.allDay': {
    en: '{calendar}: {title}, all day',
    beanie: '{calendar}: {title}, all day',
  },
  'calendarView.briefing.busyTimed': {
    en: '{calendar}: busy {from} to {to}',
    beanie: '{calendar}: busy {from} to {to}',
  },
  'calendarView.briefing.busyTimedNoEnd': {
    en: '{calendar}: busy from {from}',
    beanie: '{calendar}: busy from {from}',
  },
  'calendarView.briefing.busyAllDay': {
    en: '{calendar}: busy all day',
    beanie: '{calendar}: busy all day',
  },
  'calendarView.widget.title': { en: '{title} · {calendar}', beanie: '{title} · {calendar}' },
  'settings.ai.tierLabel': {
    en: 'How documents are processed',
    beanie: 'how documents are processed',
  },
  'settings.ai.tier.managed': { en: 'Managed (recommended)', beanie: 'managed (recommended)' },
  'settings.ai.tier.byok': { en: 'Your own key (BYOK)', beanie: 'your own key (byok)' },
  'settings.ai.tier.onDevice': { en: 'On your device', beanie: 'on your device' },
  'settings.ai.comingSoon': { en: ' (coming soon)', beanie: ' (coming soon)' },
  'settings.ai.privacy.managed': {
    en: 'Your document is processed in an attested confidential-compute enclave. It is encrypted in transit, data-minimized, and nothing is retained.',
    beanie:
      'your document is processed in an attested confidential-compute enclave. it is encrypted in transit, data-minimized, and nothing is retained.',
  },
  'settings.ai.privacy.byok': {
    en: 'Your own provider key is used. The document goes straight from your device to your provider, so beanies never sees your key or your document.',
    beanie:
      'your own provider key is used. the document goes straight from your device to your provider, so beanies never sees your key or your document.',
  },
  'settings.ai.privacy.onDevice': {
    en: 'Everything stays on your device and nothing is sent anywhere. Coming soon.',
    beanie: 'everything stays on your device and nothing is sent anywhere. coming soon.',
  },
  'settings.ai.byok.provider': { en: 'Provider', beanie: 'provider' },
  'settings.ai.byok.apiKey': { en: 'API Key', beanie: 'api key' },
  'settings.ai.byok.apiKeyHint': {
    en: 'Stored on this device only. beanies never sees it.',
    beanie: 'stored on this device only. beanies never sees it.',
  },
  'settings.ai.byok.apiKeyPlaceholder': { en: 'sk-...', beanie: 'sk-...' },
  'settings.ai.provider.openai': { en: 'OpenAI', beanie: 'openai' },
  'settings.ai.provider.claude': { en: 'Claude', beanie: 'claude' },
  'settings.ai.provider.gemini': { en: 'Gemini', beanie: 'gemini' },
  'settings.ai.byok.test': { en: 'Test Key', beanie: 'test key' },
  'settings.ai.byok.testing': { en: 'Testing...', beanie: 'counting beans...' },
  'settings.ai.test.ok.title': { en: 'Key works', beanie: 'key works' },
  'settings.ai.test.ok.message': {
    en: 'Your OpenAI key connected successfully.',
    beanie: 'your openai key connected successfully.',
  },
  'settings.ai.test.invalid.title': { en: "Key didn't work", beanie: "key didn't work" },
  'settings.ai.test.invalid.message': {
    en: 'OpenAI rejected this key. Check it was copied correctly and is still active.',
    beanie: 'openai rejected this key. check it was copied correctly and is still active.',
  },
  'settings.ai.test.network.title': {
    en: "Couldn't reach OpenAI",
    beanie: "couldn't reach openai",
  },
  'settings.ai.test.network.message': {
    en: "We couldn't verify the key right now. Check your connection and try again.",
    beanie: "we couldn't verify the key right now. check your connection and try again.",
  },
  'photos.missing.tile': { en: 'File missing', beanie: 'file missing' },
  'photos.missing.title': { en: "We Can't Find This File", beanie: "we can't find this file" },
  'photos.missing.body': {
    en: "It may have been moved, deleted, or you don't have access anymore.",
    beanie: "it may have been moved, deleted, or you don't have access anymore.",
  },
  'photos.replace': { en: 'Replace', beanie: 'replace' },
  'photos.remove': { en: 'Remove', beanie: 'remove' },
  'photos.deleteConfirm.title': { en: 'Remove This File?', beanie: 'remove this file?' },
  'photos.deleteConfirm.body': {
    en: "It'll be cleaned up on everyone's device.",
    beanie: "it'll be cleaned up on everyone's device.",
  },
  'photos.download': { en: 'Download', beanie: 'download' },
  'photos.next': { en: 'Next photo', beanie: 'next photo' },
  'photos.previous': { en: 'Previous photo', beanie: 'previous photo' },
  'photos.close': { en: 'Close', beanie: 'close' },
  'photos.viewer.of': { en: 'of', beanie: 'of' },
  'photos.viewer.open': { en: 'Open photo', beanie: 'open photo' },

  // Photo-attachment shared infrastructure (used by every entity that owns photos).
  // The link-failed pair is surfaced when an upload succeeds but the entity
  // update that pins the photoId rejects — without this the photo silently
  // becomes a Drive orphan that the user can't see.
  'photos.label': { en: 'Photos & Files', beanie: 'photos & files' },
  'photos.indicator.one': { en: '1 file attached', beanie: '1 file attached' },
  'photos.indicator.many': { en: '{n} files attached', beanie: '{n} files attached' },
  'photos.linkFailed.title': {
    en: "Couldn't Save Your File",
    beanie: "couldn't save your file",
  },
  'photos.linkFailed.body': {
    en: "The file uploaded but we couldn't link it to this entry. Try again; we'll clean up the unlinked file automatically if it stays orphaned.",
    beanie:
      "the file uploaded but we couldn't link it to this entry. try again; we'll clean up the unlinked file automatically if it stays orphaned.",
  },

  // Quick-add FAB — chrome
  'quickAdd.fab.label': { en: 'Quick add', beanie: 'quick add' },
  'quickAdd.title': {
    en: 'What would you like to add?',
    beanie: 'what would you like to add?',
  },
  'quickAdd.close': { en: 'Close', beanie: 'close' },

  // Quick-add FAB — group labels
  'quickAdd.groups.everyday.kicker': {
    en: '🫘 Everyday beans',
    beanie: '🫘 everyday beans',
  },
  'quickAdd.groups.everyday.subhint': {
    en: 'what you add most',
    beanie: 'what you add most',
  },
  // Subhint under the FAB composer: contrasts the tiles with typing (#119).
  'quickAdd.groups.everyday.byHand': {
    en: 'or add one by hand',
    beanie: 'or add one by hand',
  },
  'quickAdd.groups.family.title': { en: 'Family', beanie: 'family' },
  'quickAdd.groups.money.title': { en: 'Money', beanie: 'money' },
  'quickAdd.groups.money.setup': { en: 'setup', beanie: 'setup' },
  'quickAdd.groups.care.title': { en: 'Care', beanie: 'care' },

  // Quick-add FAB — entities (18 × label + hint)
  'quickAdd.activity.label': { en: 'Activity', beanie: 'activity' },
  'quickAdd.activity.hint': { en: 'calendar event', beanie: 'calendar event' },
  'quickAdd.todo.label': { en: 'To-do', beanie: 'to-do' },
  'quickAdd.todo.hint': { en: 'task · who · when', beanie: 'task · who · when' },
  'quickAdd.transaction.label': { en: 'Transaction', beanie: 'transaction' },
  'quickAdd.transaction.hint': {
    en: 'income · expense · transfer',
    beanie: 'income · expense · transfer',
  },
  'quickAdd.trip.label': { en: 'Trip', beanie: 'trip' },
  'quickAdd.trip.hint': { en: 'travel plans', beanie: 'travel plans' },
  'quickAdd.cookLog.label': { en: 'Cook log', beanie: 'cook log' },
  'quickAdd.cookLog.hint': { en: '5-star · note · photo', beanie: '5-star · note · photo' },
  'quickAdd.saying.label': { en: 'Saying', beanie: 'saying' },
  'quickAdd.saying.hint': { en: 'Quote a family member', beanie: 'quote a beanie' },
  'quickAdd.favorite.label': { en: 'Favorite', beanie: 'favorite' },
  'quickAdd.favorite.hint': { en: 'food · game · song', beanie: 'food · game · song' },
  'quickAdd.note.label': { en: 'Note', beanie: 'note' },
  'quickAdd.note.hint': { en: 'Per-member journal', beanie: 'per-bean journal' },
  'quickAdd.recipe.label': { en: 'Recipe', beanie: 'recipe' },
  'quickAdd.recipe.hint': { en: 'ingredients · steps', beanie: 'ingredients · steps' },
  'quickAdd.account.label': { en: 'Account', beanie: 'account' },
  'quickAdd.account.hint': {
    en: 'checking · credit · loan',
    beanie: 'checking · credit · loan',
  },
  'quickAdd.budget.label': { en: 'Budget', beanie: 'budget' },
  'quickAdd.budget.hint': {
    en: 'category caps · period',
    beanie: 'category caps · period',
  },
  'quickAdd.asset.label': { en: 'Asset', beanie: 'asset' },
  'quickAdd.asset.hint': {
    en: 'home · vehicle · investment',
    beanie: 'home · vehicle · investment',
  },
  'quickAdd.goal.label': { en: 'Goal', beanie: 'goal' },
  'quickAdd.goal.hint': { en: 'save · payoff · invest', beanie: 'save · payoff · invest' },
  'quickAdd.medication.label': { en: 'Medication', beanie: 'medication' },
  'quickAdd.medication.hint': { en: 'dose · schedule', beanie: 'dose · schedule' },
  'quickAdd.doseLog.label': { en: 'Dose log', beanie: 'dose log' },
  'quickAdd.doseLog.hint': {
    en: 'record a given dose',
    beanie: 'record a given dose',
  },
  'quickAdd.allergy.label': { en: 'Allergy', beanie: 'allergy' },
  'quickAdd.allergy.hint': { en: 'severity · response', beanie: 'severity · response' },
  'quickAdd.emergency.label': { en: 'Emergency contact', beanie: 'emergency contact' },
  'quickAdd.emergency.hint': {
    en: 'sitter · doctor · school',
    beanie: 'sitter · doctor · school',
  },

  // Quick-add FAB — error surfaces
  'quickAdd.error.unknown.title': {
    en: "Can't do that from here",
    beanie: "can't do that from here",
  },
  'quickAdd.error.unknown.message': {
    en: "This add action isn't available any more — the app may need a reload.",
    beanie: "this add action isn't available any more — the app may need a reload.",
  },
  'quickAdd.error.handler.title': {
    en: "Hmm, that didn't work",
    beanie: "hmm, that didn't work",
  },
  'quickAdd.error.handler.message': {
    en: 'Something went wrong opening that form. Check the console for details.',
    beanie: 'something went wrong opening that form. check the console for details.',
  },
  'quickAdd.error.notHere.title': {
    en: 'Open this from another page',
    beanie: 'open this from another page',
  },
  'quickAdd.error.notHere.message': {
    en: "The Quick-add menu is hidden on this page for focus. Tap the bean icon once you're back on the main app.",
    beanie:
      "the quick-add menu is hidden on this page for focus. tap the beanie once you're back on the main app.",
  },

  // Quick-add FAB — parent picker (bean / recipe / medication)
  'quickAdd.picker.back': { en: 'Back', beanie: 'back' },
  'quickAdd.picker.bean.title': { en: 'Pick a member', beanie: 'pick a beanie' },
  'quickAdd.picker.bean.empty': {
    en: "You haven't added any beanies yet — add one from the Pod.",
    beanie: "you haven't added any beanies yet — add one from the pod.",
  },
  'quickAdd.picker.recipe.title': { en: 'Pick a recipe', beanie: 'pick a recipe' },
  'quickAdd.picker.recipe.empty': {
    en: 'No recipes saved yet — add one from the Cookbook first.',
    beanie: 'no recipes saved yet — add one from the cookbook first.',
  },
  'quickAdd.picker.medication.title': {
    en: 'Pick a medication',
    beanie: 'pick a medication',
  },
  'quickAdd.picker.medication.empty': {
    en: "No active medications — add one from a member's Care tab.",
    beanie: 'no active medications — add one from a beanie‘s care tab.',
  },
  'quickAdd.picker.vacation.title': { en: 'Pick a trip', beanie: 'pick a trip' },
  'quickAdd.picker.vacation.empty': {
    en: "You haven't added any trips yet — start one from Travel Plans.",
    beanie: "you haven't added any trips yet — start one from travel plans.",
  },
  // ── OAuth native bridge backstop (OAuthNativeBridgePage) ──
  // A diagnostic surface that should never render — see the page's comment.
  'oauth.nativeBridgeTitle': { en: 'Almost there', beanie: 'almost there' },
  'oauth.nativeBridgeBody': {
    en: "We couldn't hand you back to the app automatically. Tap below to finish signing in.",
    beanie: "we couldn't hand you back to the app automatically. tap below to finish signing in.",
  },
  'oauth.nativeBridgeAction': { en: 'Return to beanies', beanie: 'return to beanies' },
  // ── i18n sweep 2026-06-15: strings migrated out of hardcoded templates ──
  'plausibleExclude.title.justDone': {
    en: "Done — you're excluded",
    beanie: "done — you're excluded",
  },
  'plausibleExclude.title.already': { en: 'Already excluded', beanie: 'already excluded' },
  'plausibleExclude.title.unavailable': {
    en: 'localStorage unavailable',
    beanie: 'localstorage unavailable',
  },
  'plausibleExclude.title.checking': { en: 'Checking...', beanie: 'checking...' },
  'plausibleExclude.body.justDone': {
    en: 'This browser will no longer be tracked by Plausible on app.beanies.family. Repeat on each device/browser you use.',
    beanie:
      'this browser will no longer be tracked by plausible on app.beanies.family. repeat on each device/browser you use.',
  },
  'plausibleExclude.body.already': {
    en: 'This browser is already excluded from Plausible analytics on app.beanies.family. Nothing to do.',
    beanie:
      'this browser is already excluded from plausible analytics on app.beanies.family. nothing to do.',
  },
  'plausibleExclude.body.unavailable': {
    en: 'Your browser blocked localStorage (private mode?). Try from a normal browser window.',
    beanie: 'your browser blocked localstorage (private mode?). try from a normal browser window.',
  },
  'plausibleExclude.backToApp': { en: 'Back to the app', beanie: 'back to the app' },
  'plausibleExclude.status.justDone': {
    en: 'plausible_ignore set to true',
    beanie: 'plausible_ignore set to true',
  },
  'plausibleExclude.status.already': {
    en: 'plausible_ignore = true',
    beanie: 'plausible_ignore = true',
  },
  'plausibleExclude.status.failed': { en: 'Could not set flag', beanie: 'could not set flag' },
  'notFound.illustrationAlt': {
    en: 'A confused beanie character looking lost',
    beanie: 'a confused beanie character looking lost',
  },
  'notFound.code': { en: '404', beanie: '404' },
  'beanTips.muteFailedTitle': { en: "Couldn't mute tips", beanie: "couldn't mute tips" },
  'beanTips.enableFailedTitle': { en: "Couldn't enable tips", beanie: "couldn't enable tips" },
  'noAccess.illustrationAlt': {
    en: 'A beanie character next to a padlock',
    beanie: 'a beanie character next to a padlock',
  },
  'forecast.illustrationAlt': {
    en: 'A beanie character looking through a telescope',
    beanie: 'a beanie character looking through a telescope',
  },
  'settings.preferredSelectedCount': { en: '{count} / 4 selected', beanie: '{count} / 4 selected' },
  'travel.bookedShort': { en: '{booked}/{total} booked', beanie: '{booked}/{total} booked' },
  'travel.bookedOf': { en: '{booked} of {total} booked', beanie: '{booked} of {total} booked' },
  'travel.flight.earlyMorning': { en: 'early morning', beanie: 'early morning' },
  'travel.flight.lateNight': { en: 'late night', beanie: 'late night' },
  'travel.ideasCount': { en: '{count} ideas', beanie: '{count} ideas' },
  'travel.ideasAndWishes': { en: 'Ideas & wishes', beanie: 'ideas & wishes' },
  'assets.perMonth': { en: '/month', beanie: '/month' },
  'assets.fromAccount': { en: 'from {name}', beanie: 'from {name}' },
  'settings.exchangeRates.title': { en: 'Exchange Rates', beanie: 'exchange rates' },
  'settings.exchangeRates.lastUpdated': { en: 'Last updated:', beanie: 'last updated:' },
  'settings.exchangeRates.stale': { en: 'Rates may be outdated', beanie: 'rates may be outdated' },
  'settings.exchangeRates.updating': { en: 'Updating...', beanie: 'updating...' },
  'settings.exchangeRates.refresh': { en: 'Refresh Rates', beanie: 'refresh rates' },
  'settings.exchangeRates.autoUpdate': { en: 'Auto-update rates', beanie: 'auto-update rates' },
  'settings.exchangeRates.autoUpdateHint': {
    en: 'Automatically fetch new rates daily on app start',
    beanie: 'automatically fetch new rates daily on app start',
  },
  'settings.exchangeRates.currentRates': {
    en: 'Current rates (base: {base})',
    beanie: 'current rates (base: {base})',
  },
  'settings.exchangeRates.currency': { en: 'Currency', beanie: 'currency' },
  'settings.exchangeRates.rate': { en: 'Rate', beanie: 'rate' },
  'settings.exchangeRates.empty': {
    en: 'No exchange rates loaded yet',
    beanie: 'no exchange rates loaded yet',
  },
  'settings.exchangeRates.fetch': { en: 'Fetch Rates', beanie: 'fetch rates' },
  'vacation.field.nextDayBadge': { en: '+1', beanie: '+1' },
  // A westbound date-line crossing lands two calendar days after it leaves.
  'vacation.field.twoDayBadge': { en: '+2', beanie: '+2' },
  'vacation.field.flightNumberPlaceholder': { en: 'e.g. 1842', beanie: 'e.g. 1842' },
  'vacation.field.carLabelPlaceholder': { en: 'e.g. Tesla Model Y', beanie: 'e.g. tesla model y' },
  'vacation.field.durationPlaceholder': { en: 'e.g. 2 hours', beanie: 'e.g. 2 hours' },
  'vacation.field.locationPlaceholder': {
    en: 'e.g. Downtown, Beach...',
    beanie: 'e.g. downtown, beach...',
  },
  'vacation.celebration.bookedOfItems': {
    en: '{n} of {total} items',
    beanie: '{n} of {total} items',
  },
  'vacation.itemsNeedBooking.one': {
    en: '{n} item needs booking',
    beanie: '{n} item needs booking',
  },
  'vacation.itemsNeedBooking.other': {
    en: '{n} items need booking',
    beanie: '{n} items need booking',
  },
  'vacation.nightsUnaccommodated.one': {
    en: '{n} night unaccommodated',
    beanie: '{n} night unaccommodated',
  },
  'vacation.nightsUnaccommodated.other': {
    en: '{n} nights unaccommodated',
    beanie: '{n} nights unaccommodated',
  },
  'vacation.bookedCount': { en: '{n}/{total} booked', beanie: '{n}/{total} booked' },
  'vacation.everyone': { en: 'everyone!', beanie: 'everyone!' },
  'travel.schedulingHint': { en: 'Scheduling hint', beanie: 'scheduling hint' },
  'action.visitLink': { en: 'Visit link', beanie: 'visit link' },
  'planner.assignedTo': { en: 'Assigned to', beanie: 'assigned to' },
  'planner.reminderSet': { en: 'Reminder set', beanie: 'reminder set' },
  'planner.fromAccount': { en: 'from {name}', beanie: 'from {name}' },
  'planner.vacationDayOf': { en: 'day {day} of {total}', beanie: 'day {day} of {total}' },
  'planner.fee.sessionsCount': { en: '({count} sessions)', beanie: '({count} sessions)' },
  'planner.unit.perMonthAbbrev': { en: '/mo', beanie: '/mo' },
  'planner.unit.perYearAbbrev': { en: '/yr', beanie: '/yr' },
  'planner.reminder.none': { en: 'None', beanie: 'none' },
  'planner.reminder.15min': { en: '15 min', beanie: '15 min' },
  'planner.reminder.30min': { en: '30 min', beanie: '30 min' },
  'planner.reminder.1hour': { en: '1 hour', beanie: '1 hour' },
  'planner.reminder.1day': { en: '1 day', beanie: '1 day' },
  'header.greetingFallbackName': { en: 'there', beanie: 'there' },
  'header.profileAvatar': { en: 'Profile', beanie: 'profile' },
  'header.profileFallbackName': { en: 'User', beanie: 'user' },
  'search.resultCount': { en: '{count} result', beanie: '{count} bean' },
  'search.resultCountPlural': { en: '{count} results', beanie: '{count} beans' },
  'search.noResultsHint': { en: 'try a different keyword', beanie: 'try a different keyword' },
  'search.emptyHint': { en: 'find your beans...', beanie: 'find your beans...' },
  'search.subtitle.recurring': { en: 'recurring', beanie: 'recurring' },
  'search.subtitle.oneTime': { en: 'one-time', beanie: 'one-time' },
  'search.subtitle.done': { en: '✓ done', beanie: '✓ done' },
  'search.subtitle.achieved': { en: '✓ achieved', beanie: '✓ achieved' },
  'search.subtitle.priority': { en: '{priority} priority', beanie: '{priority} priority' },
  'googleDrive.saveErrorTitle': { en: 'Save error: {error}', beanie: 'save error: {error}' },
  'googleDrive.grantPermissionTitle': {
    en: 'Click to grant file permission and load latest data',
    beanie: 'click to grant file permission and load latest data',
  },
  'googleDrive.dataSavedTitle': { en: 'Data saved to {file}', beanie: 'data saved to {file}' },
  'googleDrive.needsPermission': { en: 'Needs permission', beanie: 'needs permission' },
  'currency.rateUnavailable': {
    en: 'Exchange rate not available',
    beanie: 'exchange rate not available',
  },
  'goals.progressOf': { en: '{current} of {target}', beanie: '{current} of {target}' },
  'dashboard.familyNetWorth': { en: 'Family Net Worth', beanie: 'family net worth' },
  'dashboard.vsLastMonth': { en: 'vs last month', beanie: 'vs last month' },
  'dashboard.period.thisWeek': { en: 'this week', beanie: 'this week' },
  'dashboard.period.thisMonth': { en: 'this month', beanie: 'this month' },
  'dashboard.period.past3Months': { en: 'past 3 months', beanie: 'past 3 months' },
  'dashboard.period.thisYear': { en: 'this year', beanie: 'this year' },
  'dashboard.period.allTime': { en: 'all time', beanie: 'all time' },
  'family.card.age': { en: '· age {age}', beanie: '· age {age}' },
  'family.ageLabel': { en: 'age {age}', beanie: 'age {age}' },
  'inviteWizard.qrAlt': { en: 'QR code', beanie: 'qr code' },
  'inviteShare.familyImageAlt': { en: 'beanies family', beanie: 'beanies family' },
  'emptyState.aria.piggyBank': {
    en: 'A beanie looking at an empty piggy bank',
    beanie: 'a beanie looking at an empty piggy bank',
  },
  'emptyState.aria.freshChecklist': {
    en: 'A cheerful beanie holding a fresh checklist',
    beanie: 'a cheerful beanie holding a fresh checklist',
  },
  'emptyState.aria.emptyPockets': {
    en: 'A beanie shrugging with empty pockets',
    beanie: 'a beanie shrugging with empty pockets',
  },
  'emptyState.aria.blankCalendar': {
    en: 'A beanie scratching its head near a blank calendar',
    beanie: 'a beanie scratching its head near a blank calendar',
  },
  'emptyState.aria.treasureChest': {
    en: 'A beanie dreaming about a treasure chest',
    beanie: 'a beanie dreaming about a treasure chest',
  },
  'emptyState.aria.flagOnHill': {
    en: 'A beanie looking up at a flag on a hill',
    beanie: 'a beanie looking up at a flag on a hill',
  },
  'emptyState.aria.emptyChart': {
    en: 'A beanie with a magnifying glass looking at an empty chart',
    beanie: 'a beanie with a magnifying glass looking at an empty chart',
  },
  'emptyState.aria.wavingHello': { en: 'A beanie waving hello', beanie: 'a beanie waving hello' },
  'emptyState.aria.planningBudget': {
    en: 'A beanie planning a budget',
    beanie: 'a beanie planning a budget',
  },
  'datepicker.prevMonth': { en: 'Previous month', beanie: 'previous month' },
  'datepicker.nextMonth': { en: 'Next month', beanie: 'next month' },
  'combobox.custom': { en: 'Custom', beanie: 'custom' },
  'combobox.removeCustom': { en: 'Remove custom institution', beanie: 'remove custom institution' },
  'combobox.noResults': { en: 'No results found', beanie: 'no results found' },
  'multiSelect.selectAll': { en: 'Select All', beanie: 'select all' },
  'multiSelect.noOptions': { en: 'No options available', beanie: 'no options available' },
  'celebration.letsGo': { en: "Let's go!", beanie: "let's go!" },
  'celebration.madeMistakeUndo': { en: 'made a mistake? undo', beanie: 'made a mistake? undo' },
  'invite.qrAlt': { en: 'Invite QR code', beanie: 'invite qr code' },
  'assets.notesPlaceholder': {
    en: 'Additional details about this asset...',
    beanie: 'additional details about this asset...',
  },
  'medications.forLabel': { en: 'For', beanie: 'for' },
  'medications.startedOn': { en: 'started {date}', beanie: 'started {date}' },
  'medications.endsOn': { en: 'ends {date}', beanie: 'ends {date}' },
  'login.beaniesCelebratingAlt': { en: 'beanies celebrating', beanie: 'beanies celebrating' },
  'login.beaniesFamilyIconAlt': { en: 'beanies family', beanie: 'beanies family' },
  'onboarding.beaniesHuggingAlt': {
    en: 'beanies family hugging',
    beanie: 'beanies family hugging',
  },
  'onboarding.perMonthSuffix': { en: '/mo', beanie: '/mo' },
  'onboarding.perDaySuffix': { en: '/day', beanie: '/day' },
  'onboarding.perYearSuffix': { en: '/yr', beanie: '/yr' },
  'goalLink.allocPreview': {
    en: '{amount} of {remaining} remaining',
    beanie: '{amount} of {remaining} remaining',
  },
  'error.localSaveFailed.help': {
    en: 'Your change could not be saved on this device. Check that storage is available (private mode / low disk can block it) and try again.',
    beanie:
      'your change could not be saved on this device. check that storage is available (private mode / low disk can block it) and try again.',
  },
  'error.unexpectedError': {
    en: 'An unexpected error occurred',
    beanie: 'an unexpected error occurred',
  },
  'toast.actionFailed.title': { en: "Hmm, that didn't work", beanie: "hmm, that didn't work" },
  'toast.actionFailed.help': { en: 'Please try again.', beanie: 'please try again.' },
  // ── i18n sweep follow-up: travel-segment detail-row labels (useVacationTimeline) ──
  'segmentRow.airline': { en: 'Airline', beanie: 'airline' },
  'segmentRow.flightNumber': { en: 'Flight #', beanie: 'flight #' },
  'segmentRow.from': { en: 'From', beanie: 'from' },
  'segmentRow.to': { en: 'To', beanie: 'to' },
  'segmentRow.terminal': { en: 'Terminal', beanie: 'terminal' },
  'segmentRow.date': { en: 'Date', beanie: 'date' },
  'segmentRow.departs': { en: 'Departs', beanie: 'departs' },
  'segmentRow.arrives': { en: 'Arrives', beanie: 'arrives' },
  // Replaces the hardcoded `(+1)` pair: a date-line crossing arrives (+2).
  'segmentRow.arrivesPlusDays': { en: 'Arrives (+{n})', beanie: 'arrives (+{n})' },
  'segmentRow.cruiseLine': { en: 'Cruise line', beanie: 'cruise line' },
  'segmentRow.ship': { en: 'Ship', beanie: 'ship' },
  'segmentRow.port': { en: 'Port', beanie: 'port' },
  'segmentRow.cabin': { en: 'Cabin', beanie: 'cabin' },
  'segmentRow.embark': { en: 'Embark', beanie: 'embark' },
  'segmentRow.departTime': { en: 'Depart time', beanie: 'depart time' },
  'segmentRow.disembark': { en: 'Disembark', beanie: 'disembark' },
  'segmentRow.carType': { en: 'Car type', beanie: 'car type' },
  'segmentRow.car': { en: 'Car', beanie: 'car' },
  'segmentRow.leaving': { en: 'Leaving', beanie: 'leaving' },
  'segmentRow.type': { en: 'Type', beanie: 'type' },
  'segmentRow.details': { en: 'Details', beanie: 'details' },
  'segmentRow.time': { en: 'Time', beanie: 'time' },
  'segmentRow.duration': { en: 'Duration', beanie: 'duration' },
  'segmentRow.location': { en: 'Location', beanie: 'location' },
  'segmentRow.operator': { en: 'Operator', beanie: 'operator' },
  'segmentRow.route': { en: 'Route', beanie: 'route' },
  'segmentRow.bookingRef': { en: 'Booking ref', beanie: 'booking ref' },
  'segmentRow.link': { en: 'Link', beanie: 'link' },
  'segmentRow.notes': { en: 'Notes', beanie: 'notes' },
  'segmentRow.address': { en: 'Address', beanie: 'address' },
  'segmentRow.checkIn': { en: 'Check-in', beanie: 'check-in' },
  'segmentRow.checkOut': { en: 'Check-out', beanie: 'check-out' },
  'segmentRow.room': { en: 'Room', beanie: 'room' },
  'segmentRow.confirmation': { en: 'Confirmation', beanie: 'confirmation' },
  'segmentRow.phone': { en: 'Phone', beanie: 'phone' },
  'segmentRow.breakfast': { en: 'Breakfast', beanie: 'breakfast' },
  'segmentRow.included': { en: 'Included', beanie: 'included' },
  'segmentRow.pickupDate': { en: 'Pickup date', beanie: 'pickup date' },
  'segmentRow.pickupTime': { en: 'Pickup time', beanie: 'pickup time' },
  'segmentRow.returnDate': { en: 'Return date', beanie: 'return date' },
  'segmentRow.returnTime': { en: 'Return time', beanie: 'return time' },
  // when-band cell captions (travel timeline hero band)
  'segmentRow.starts': { en: 'Starts', beanie: 'starts' },
  'segmentRow.pickup': { en: 'Pick-up', beanie: 'pick-up' },
  'segmentRow.return': { en: 'Return', beanie: 'return' },
  // ── i18n: transaction category + group names (constants/categories.ts) ──
  'category.freelance': { en: 'Freelance', beanie: 'freelance' },
  'category.salary': { en: 'Salary', beanie: 'salary' },
  'category.consultancy': { en: 'Consultancy', beanie: 'consultancy' },
  'category.other_employment': { en: 'Other Employment Income', beanie: 'other employment income' },
  'category.dividends': { en: 'Dividends', beanie: 'dividends' },
  'category.interest': { en: 'Interest', beanie: 'interest' },
  'category.investments': { en: 'Investment Returns', beanie: 'investment returns' },
  'category.other_investment': { en: 'Other Investment Income', beanie: 'other investment income' },
  'category.rental': { en: 'Rental Income', beanie: 'rental income' },
  'category.other_property': { en: 'Other Property Income', beanie: 'other property income' },
  'category.gifts': { en: 'Gifts Received', beanie: 'gifts received' },
  'category.refunds': { en: 'Refunds', beanie: 'refunds' },
  'category.other_income': { en: 'Other Income', beanie: 'other income' },
  'category.donations': { en: 'Donations', beanie: 'donations' },
  'category.gifts_given': { en: 'Gifts Given', beanie: 'gifts given' },
  'category.other_charity': { en: 'Other Charity', beanie: 'other charity' },
  'category.tuition': { en: 'Tutor / Tuition', beanie: 'tutor / tuition' },
  'category.school_fees': { en: 'School Fees', beanie: 'school fees' },
  'category.other_education': { en: 'Other Education', beanie: 'other education' },
  'category.music_lessons': { en: 'Music Lessons', beanie: 'music lessons' },
  'category.art_lessons': { en: 'Art Lessons', beanie: 'art lessons' },
  'category.dance_lessons': { en: 'Dance Lessons', beanie: 'dance lessons' },
  'category.other_lessons': { en: 'Other Lessons', beanie: 'other lessons' },
  'category.entertainment': { en: 'Entertainment', beanie: 'entertainment' },
  'category.hobbies': { en: 'Hobbies', beanie: 'hobbies' },
  'category.other_entertainment': { en: 'Other Entertainment', beanie: 'other entertainment' },
  'category.childcare': { en: 'Childcare', beanie: 'childcare' },
  'category.pets': { en: 'Pets', beanie: 'pets' },
  'category.other_family': { en: 'Other Family', beanie: 'other family' },
  'category.debt_payment': { en: 'Debt Payment', beanie: 'debt payment' },
  'category.insurance': { en: 'Insurance', beanie: 'insurance' },
  'category.taxes': { en: 'Taxes', beanie: 'taxes' },
  'category.credit_card_spending': { en: 'Credit Card Spending', beanie: 'credit card spending' },
  'category.other_financial': { en: 'Other Financial', beanie: 'other financial' },
  'category.coffee': { en: 'Coffee / Snacks', beanie: 'coffee / snacks' },
  'category.dining_out': { en: 'Dining Out', beanie: 'dining out' },
  'category.groceries': { en: 'Groceries', beanie: 'groceries' },
  'category.other_food': { en: 'Other Food', beanie: 'other food' },
  'category.home_maintenance': { en: 'Home Maintenance', beanie: 'home maintenance' },
  'category.rent': { en: 'Rent / Mortgage', beanie: 'rent / mortgage' },
  'category.utilities': { en: 'Utilities', beanie: 'utilities' },
  'category.other_housing': { en: 'Other Housing', beanie: 'other housing' },
  'category.healthcare': { en: 'Healthcare', beanie: 'healthcare' },
  'category.dental': { en: 'Dental', beanie: 'dental' },
  'category.other_medical': { en: 'Other Medical Expense', beanie: 'other medical expense' },
  'category.other_expense': { en: 'Other Expense', beanie: 'other expense' },
  'category.clothing': { en: 'Clothing / Shopping', beanie: 'clothing / shopping' },
  'category.personal_care': { en: 'Personal Care', beanie: 'personal care' },
  'category.other_personal': { en: 'Other Personal', beanie: 'other personal' },
  'category.sports_equipment': { en: 'Sports Equipment', beanie: 'sports equipment' },
  'category.sports_team': { en: 'Sports Team / Practice', beanie: 'sports team / practice' },
  'category.golf': { en: 'Golf', beanie: 'golf' },
  'category.gym': { en: 'Gym / Fitness', beanie: 'gym / fitness' },
  'category.yoga': { en: 'Yoga / Pilates', beanie: 'yoga / pilates' },
  'category.other_sports': { en: 'Other Sports', beanie: 'other sports' },
  'category.software': { en: 'Software', beanie: 'software' },
  'category.streaming': { en: 'Streaming', beanie: 'streaming' },
  'category.other_subscriptions': { en: 'Other Subscriptions', beanie: 'other subscriptions' },
  'category.car_maintenance': { en: 'Car / Bike Maintenance', beanie: 'car / bike maintenance' },
  'category.car_payment': { en: 'Car Payment', beanie: 'car payment' },
  'category.gas': { en: 'Gas / Fuel', beanie: 'gas / fuel' },
  'category.public_transit': { en: 'Public Transit', beanie: 'public transit' },
  'category.taxi': { en: 'Taxi / Ride Hailing', beanie: 'taxi / ride hailing' },
  'category.other_transportation': { en: 'Other Transportation', beanie: 'other transportation' },
  'category.flights': { en: 'Flight', beanie: 'flight' },
  'category.hotel': { en: 'Hotel', beanie: 'hotel' },
  'category.other_travel': { en: 'Other Travel', beanie: 'other travel' },
  'categoryGroup.charity': { en: 'Charity', beanie: 'charity' },
  'categoryGroup.education': { en: 'Education', beanie: 'education' },
  'categoryGroup.employment': { en: 'Employment', beanie: 'employment' },
  'categoryGroup.entertainment': { en: 'Entertainment', beanie: 'entertainment' },
  'categoryGroup.family': { en: 'Family', beanie: 'family' },
  'categoryGroup.financial': { en: 'Financial', beanie: 'financial' },
  'categoryGroup.food': { en: 'Food', beanie: 'food' },
  'categoryGroup.housing': { en: 'Housing', beanie: 'housing' },
  'categoryGroup.investments': { en: 'Investments', beanie: 'investments' },
  'categoryGroup.lessons': { en: 'Lessons', beanie: 'lessons' },
  'categoryGroup.medical': { en: 'Medical', beanie: 'medical' },
  'categoryGroup.other': { en: 'Other', beanie: 'other' },
  'categoryGroup.personal': { en: 'Personal', beanie: 'personal' },
  'categoryGroup.property': { en: 'Property', beanie: 'property' },
  'categoryGroup.sports': { en: 'Sports', beanie: 'sports' },
  'categoryGroup.subscriptions': { en: 'Subscriptions', beanie: 'subscriptions' },
  'categoryGroup.transportation': { en: 'Transportation', beanie: 'transportation' },
  'categoryGroup.travel': { en: 'Travel', beanie: 'travel' },

  // ── Recipe course, tags and meal grouping (#87) ──────────────────────────
  // Course labels. The stored value is the id; only the label is translated.
  'recipes.course.starter': { en: 'Starter', beanie: 'starter' },
  'recipes.course.main': { en: 'Main', beanie: 'main' },
  'recipes.course.side': { en: 'Side', beanie: 'side' },
  'recipes.course.dessert': { en: 'Dessert', beanie: 'dessert' },
  'recipes.course.drink': { en: 'Drink', beanie: 'drink' },
  'recipes.course.baking': { en: 'Baking', beanie: 'baking' },
  'recipes.course.sauce': { en: 'Sauce', beanie: 'sauce' },
  'recipes.course.other': { en: 'Other', beanie: 'other' },

  // Recipe form — the new fields.
  'recipes.field.course': { en: 'Course', beanie: 'course' },
  'recipes.field.courseNone': { en: 'Not set', beanie: 'not set' },
  'recipes.field.meals': { en: 'Good for', beanie: 'good for' },
  'recipes.field.tags': { en: 'Tags', beanie: 'tags' },
  'recipes.tags.placeholder': { en: 'Add a tag and press enter', beanie: 'add a tag, press enter' },
  'recipes.tags.hint': {
    en: 'Saved in lowercase, so you only ever get one of each.',
    beanie: 'saved in lowercase, so you only ever get one of each.',
  },
  'recipes.tags.remove': { en: 'Remove tag', beanie: 'remove tag' },
  'recipes.tags.suggestions': { en: 'Used before', beanie: 'used before' },
  'recipes.tags.duplicate': {
    en: 'You already have that tag.',
    beanie: 'you already have that one.',
  },
  'recipes.tags.limit': {
    en: 'That is as many tags as one recipe can hold ({max}).',
    beanie: "that's as many tags as one recipe can hold ({max}).",
  },
  'recipes.tags.truncated': {
    en: 'That tag was shortened to fit ({max} characters).',
    beanie: 'that tag got shortened to fit ({max} characters).',
  },

  // Recipe form sections (#87 follow-up) — the form grew to eleven field groups in one flat
  // scroll. "Finding it again" is deliberately phrased as a PURPOSE, not a category name:
  // course/meals/tags are not self-evident fields, and saying what they are for does more for
  // discoverability than any layout change.
  'recipes.section.dish': { en: 'The dish', beanie: 'the dish' },
  'recipes.section.method': { en: 'How to make it', beanie: 'how to make it' },
  'recipes.section.filing': { en: 'Finding it again', beanie: 'finding it again' },
  'recipes.section.personal': { en: 'Your own touch', beanie: 'your own touch' },

  // Cookbook controls.
  'cookbook.group.none': { en: 'Everything', beanie: 'everything' },
  'cookbook.group.meal': { en: 'By meal', beanie: 'by meal' },
  'cookbook.group.course': { en: 'By course', beanie: 'by course' },
  'cookbook.groupLabel': { en: 'Show', beanie: 'show' },
  'cookbook.filter.all': { en: 'All', beanie: 'all' },
  'cookbook.filterLabel': { en: 'Course', beanie: 'course' },
  'cookbook.sortLabel': { en: 'Sorted by', beanie: 'sorted by' },
  'cookbook.sort.name': { en: 'A\u2013Z', beanie: 'a\u2013z' },
  'cookbook.sort.recent': { en: 'Recently added', beanie: 'recently added' },
  'cookbook.sort.cooked': { en: 'Most cooked', beanie: 'most cooked' },
  'cookbook.shelf.unfiledMeal': {
    en: 'Not filed to a meal yet',
    beanie: 'not filed to a meal yet',
  },
  'cookbook.shelf.unfiledCourse': {
    en: 'No course set yet',
    beanie: 'no course set yet',
  },
  'cookbook.filteredEmpty': {
    en: 'No {course} recipes in the cookbook yet.',
    beanie: 'no {course} recipes in here yet.',
  },
  'cookbook.showAll': { en: 'Show all recipes', beanie: 'show all recipes' },

  // ─── Recipe re-fetch + inferred times (#93) ────────────────────────────────
  // ⚠️ ONE SHORT WORD. The three time fields sit in an `sm:grid-cols-3` row, so a sentence
  // here balloons the row on tablet. The ingredient/step hints above have a full column.
  'recipeExtract.inferred.times': { en: 'Estimated', beanie: 'estimated' },

  'recipes.keep.notAllowed': {
    en: "That recipe couldn't be added to your cookbook",
    beanie: 'that recipe couldn’t be added to your cookbook',
  },
  'recipes.keep.notAllowedHelp': {
    en: 'Ask someone who can add recipes to your family to put it in for you.',
    beanie: 'ask someone who can add recipes to your family to put it in for you.',
  },
  'recipes.refetch.action': { en: 'Read again', beanie: 'read again' },
  'recipes.refetch.title': { en: 'Read the source again', beanie: 'read the source again' },
  'recipes.refetch.subtitle': {
    en: "Here's what the page says now, beside what you have.",
    beanie: 'here’s what the page says now, beside what you have.',
  },
  'recipes.refetch.yours': { en: 'Yours', beanie: 'yours' },
  'recipes.refetch.theirs': { en: 'From the site', beanie: 'from the site' },
  'recipes.refetch.wasEmpty': { en: 'nothing yet', beanie: 'nothing yet' },
  'recipes.refetch.photo': {
    en: 'A dish photo, which this recipe does not have yet',
    beanie: 'a dish photo, which this recipe does not have yet',
  },
  'recipes.refetch.nothingSaved': {
    en: 'Nothing has been saved yet — your recipe is untouched until you take these.',
    beanie: 'nothing has been saved yet — your recipe is untouched until you take these.',
  },
  'recipes.refetch.keepMine': { en: 'Keep Mine', beanie: 'keep mine' },
  'recipes.refetch.take': { en: 'Take These Changes', beanie: 'take these changes' },
  'recipes.refetch.noChange': {
    en: 'Nothing new — this is still what the page says',
    beanie: 'nothing new — this is still what the page says',
  },
  'recipes.refetch.cooldown': {
    en: 'Just read that one. Try again after {resetsAt}.',
    beanie: 'just read that one. try again after {resetsAt}.',
  },

  // ─── Recipe share (#92) ────────────────────────────────────────────────────
  // The message a friend actually reads in WhatsApp. `{value}` / `{count}` are
  // filled with `fillTemplate`, never String#replace (a `$&` in a recipe name
  // garbles a plain replace). Built in `utils/recipeShareText.ts`.
  'recipeShare.text.prep': { en: 'Prep {value}', beanie: 'prep {value}' },
  'recipeShare.text.cook': { en: 'Cook {value}', beanie: 'cook {value}' },
  'recipeShare.text.ingredients': { en: "You'll need", beanie: 'you’ll need' },
  'recipeShare.text.method': { en: 'How', beanie: 'how' },
  'recipeShare.text.andMore': { en: '… and {count} more', beanie: '… and {count} more' },
  'recipeShare.text.restInLink': {
    en: '… the rest of the method is in the link',
    beanie: '… the rest of the method is in the link',
  },
  'recipeShare.text.signoff': {
    en: 'Sent from my beanies cookbook 🌱',
    beanie: 'sent from my beanies cookbook 🌱',
  },
  'recipeShare.text.openIt': {
    en: 'Open it here to keep your own copy:',
    beanie: 'open it here to keep your own copy:',
  },

  // The share sheet on a recipe.
  'recipeShare.action': { en: 'Share', beanie: 'share' },
  'recipeShare.modal.title': { en: 'Share This Recipe', beanie: 'share this recipe' },
  'recipeShare.modal.previewLabel': { en: "They'll get", beanie: 'they’ll get' },
  'recipeShare.modal.privacyNote': {
    en: 'The recipe travels inside the link, not through our servers. Anyone with the link can read it.',
    beanie:
      'the recipe travels inside the link, not through our servers. anyone with the link can read it.',
  },
  'recipeShare.modal.emailSubject': {
    en: 'A recipe from my beanies cookbook: {name}',
    beanie: 'a recipe from my beanies cookbook: {name}',
  },
  'recipeShare.modal.oversizeTitle': {
    en: 'This one is too big for a link',
    beanie: 'this one is too big for a link',
  },
  'recipeShare.modal.oversizeBody': {
    en: 'This recipe is longer than a link can carry, so it goes as text only. Copy it and paste it wherever you like.',
    beanie:
      'this recipe is longer than a link can carry, so it goes as text only. copy it and paste it wherever you like.',
  },
  'recipeShare.modal.longNote': {
    en: 'A little long for Discord — it may arrive as two messages.',
    beanie: 'a little long for discord — it may arrive as two messages.',
  },

  // The page a receiver opens. Recipe first, invitation second.
  'recipeShare.received.title': { en: 'A shared recipe', beanie: 'a shared recipe' },
  'recipeShare.received.eyebrow': {
    en: 'Someone shared a recipe with you',
    beanie: 'someone shared a recipe with you',
  },
  'recipeShare.received.from': {
    en: 'sent from their beanies cookbook',
    beanie: 'sent from their beanies cookbook',
  },
  'recipeShare.received.ingredients': { en: 'Ingredients', beanie: 'ingredients' },
  'recipeShare.received.method': { en: 'Method', beanie: 'method' },
  'recipeShare.received.notes': { en: 'Notes', beanie: 'notes' },
  'recipeShare.received.source': { en: 'Original recipe', beanie: 'original recipe' },
  'recipeShare.received.keep': { en: 'Keep This Recipe', beanie: 'keep this recipe' },
  'recipeShare.received.keepHint': {
    en: 'Free, and your cookbook stays yours.',
    beanie: 'free, and your cookbook stays yours.',
  },
  'recipeShare.received.what': { en: 'What is beanies?', beanie: 'what is beanies?' },
  // Stated BEFORE sign-up, because the iOS Drive hop can clear the stash and
  // nothing left afterwards could detect it. See `utils/recipeKeepStash.ts`.
  'recipeShare.received.keepAcrossSignup': {
    en: "If the recipe isn't waiting for you once you're in, open this link again from your chat and tap Keep.",
    beanie:
      'if the recipe isn’t waiting for you once you’re in, open this link again from your chat and tap keep.',
  },
  'recipeShare.received.keepFailed': {
    en: "We couldn't hold on to that recipe",
    beanie: 'we couldn’t hold on to that recipe',
  },
  'recipeShare.received.keepFailedHelp': {
    en: 'Open the link again from your chat and tap Keep.',
    beanie: 'open the link again from your chat and tap keep.',
  },
  // ONE dead-end for every decode failure. Naming which check refused would be
  // an oracle for anyone probing the format.
  'recipeShare.received.deadEndTitle': {
    en: "This link didn't bring a recipe",
    beanie: 'this link didn’t bring a recipe',
  },
  'recipeShare.received.deadEndBody': {
    en: 'It may have been cut short on its way here. Ask whoever sent it to share it again.',
    beanie: 'it may have been cut short on its way here. ask whoever sent it to share it again.',
  },
  'recipeShare.received.staleTitle': {
    en: 'This link needs a newer beanies',
    beanie: 'this link needs a newer beanies',
  },
  'recipeShare.received.staleBody': {
    en: 'Refresh the page and open the link again.',
    beanie: 'refresh the page and open the link again.',
  },
  'recipeShare.received.explore': { en: 'See what beanies is', beanie: 'see what beanies is' },

  // Neutral share strings (#92). `useShareText` is channel-agnostic, so its copy
  // lives here rather than under one feature's namespace.
  'share.copy': { en: 'Copy', beanie: 'copy' },
  'share.more': { en: 'More', beanie: 'more' },
  'share.copied': { en: 'Copied to your clipboard', beanie: 'copied to your clipboard' },
  'share.copyFailed': { en: "Couldn't copy", beanie: 'couldn’t copy' },
  'share.copyFailedHelp': {
    en: 'Your browser blocked the clipboard. Select the text and copy it by hand instead.',
    beanie: 'your browser blocked the clipboard. select the text and copy it by hand instead.',
  },

  // Who Owns What (#109): store and shared copy. Delete and restore are important
  // surfaces (see uiStrings.test.ts): their beanie values keep the real nouns.
  'whoOwnsWhat.error.readOnly': {
    en: 'Only grown-ups can change the deck',
    beanie: 'only grown-ups can change the deck',
  },
  'whoOwnsWhat.error.readOnlyHelp': {
    en: 'Ask a parent to deal, skip or edit cards.',
    beanie: 'ask a parent to deal, skip or edit cards.',
  },
  'whoOwnsWhat.error.cardGone': {
    en: "That card isn't in your deck anymore",
    beanie: "that card isn't in your deck anymore",
  },
  'whoOwnsWhat.error.cardGoneHelp': {
    en: 'Someone may have changed the deck on another device. Take another look and try again.',
    beanie: 'someone may have changed the deck on another device. take another look and try again.',
  },
  'whoOwnsWhat.error.saveFailed': {
    en: "Couldn't save that change to the deck",
    beanie: "couldn't save that change to the deck",
  },
  'whoOwnsWhat.undo.stale': {
    en: "Couldn't undo that",
    beanie: "couldn't undo that",
  },
  'whoOwnsWhat.undo.staleHelp': {
    en: 'The card was changed on another device, so nothing was undone.',
    beanie: 'the card was changed on another device, so nothing was undone.',
  },
  'whoOwnsWhat.toast.dealt': {
    en: '{card} is now held by {name}',
    beanie: '{card} is now held by {name}',
  },
  'whoOwnsWhat.toast.cleared': {
    en: '{card} has nobody for now',
    beanie: '{card} has nobody for now',
  },
  'whoOwnsWhat.toast.kept': {
    en: '{card} is waiting for a holder',
    beanie: '{card} is waiting for a holder',
  },
  'whoOwnsWhat.toast.skipped.one': { en: 'Skipped {card}', beanie: 'skipped {card}' },
  'whoOwnsWhat.toast.skipped.other': {
    en: 'Skipped {count} cards',
    beanie: 'skipped {count} cards',
  },
  'whoOwnsWhat.toast.broughtBack': {
    en: '{card} is back in your deck',
    beanie: '{card} is back in your deck',
  },
  'whoOwnsWhat.toast.saved': { en: 'Card saved', beanie: 'card saved' },
  'whoOwnsWhat.toast.created': { en: 'Card added to your deck', beanie: 'card added to your deck' },
  'whoOwnsWhat.toast.undone': { en: 'Undone', beanie: 'undone' },
  'whoOwnsWhat.rhythm.label': { en: 'Check-in rhythm', beanie: 'check-in rhythm' },
  'whoOwnsWhat.delete.title': { en: 'Delete this card?', beanie: 'delete this card?' },
  'whoOwnsWhat.delete.message': {
    en: 'This is a card your family made, so deleting it removes it for good, along with its history.',
    beanie:
      'this is a card your family made, so deleting it removes it for good, along with its history.',
  },
  'whoOwnsWhat.delete.done': { en: 'Card deleted', beanie: 'card deleted' },
  'whoOwnsWhat.restore.title': {
    en: 'Restore the default cards and start over?',
    beanie: 'restore the default cards and start over?',
  },
  'whoOwnsWhat.restore.message': {
    en: "Every built-in card comes back, including the ones you skipped. Every holder, split and card history is cleared and the deal starts again. This can't be undone.",
    beanie:
      "every built-in card comes back, including the ones you skipped. every holder, split and card history is cleared and the deal starts again. this can't be undone.",
  },
  'whoOwnsWhat.restore.keepCustom': {
    en: 'Keep our own cards ({count})',
    beanie: 'keep our own cards ({count})',
  },
  'whoOwnsWhat.restore.clearCustom': {
    en: 'Clear our own cards too',
    beanie: 'clear our own cards too',
  },
  'whoOwnsWhat.restore.confirm': { en: 'Restore and start over', beanie: 'restore and start over' },
  'whoOwnsWhat.restore.done': {
    en: "Default cards restored. Let's deal the deck!",
    beanie: "default cards restored. let's deal the deck!",
  },
  'whoOwnsWhat.restore.failed': {
    en: "Couldn't restore the default cards",
    beanie: "couldn't restore the default cards",
  },
  'whoOwnsWhat.restore.failedHelp': {
    en: 'Your cards were not reset. Please try again.',
    beanie: 'your cards were not reset. please try again.',
  },

  // Who Owns What (#109): the page, overview, deck and card drawers.
  'whoOwnsWhat.welcomeSubtitle': {
    en: "Who's holding what this week? 🙋",
    beanie: "who's holding what this week? 🙋",
  },
  'whoOwnsWhat.addCard': { en: 'Add a Card', beanie: 'add a card' },
  'whoOwnsWhat.view.overview': { en: 'Overview', beanie: 'overview' },
  'whoOwnsWhat.view.deal': { en: 'Deal', beanie: 'deal' },
  'whoOwnsWhat.view.deck': { en: 'Deck', beanie: 'deck' },
  'whoOwnsWhat.menu.share': { en: 'Share the Deck', beanie: 'share the deck' },
  'whoOwnsWhat.menu.rhythm': { en: 'Check-in Rhythm', beanie: 'check-in rhythm' },
  'whoOwnsWhat.menu.skipped': { en: 'See Skipped Cards', beanie: 'see skipped cards' },
  'whoOwnsWhat.menu.restore': { en: 'Restore Default Cards', beanie: 'restore default cards' },
  'whoOwnsWhat.rhythm.title': {
    en: 'How often should the family check in?',
    beanie: 'how often should the family check in?',
  },
  'whoOwnsWhat.rhythm.message': {
    en: "A check-in is ten minutes together to look at the deck and swap anything that isn't working. beanies reminds the grown-ups in the daily briefing when one is due.",
    beanie:
      "a check-in is ten minutes together to look at the deck and swap anything that isn't working. beanies reminds the grown-ups in the daily briefing when one is due.",
  },
  'whoOwnsWhat.rhythm.every2': { en: 'Every 2 Weeks', beanie: 'every 2 weeks' },
  'whoOwnsWhat.rhythm.every4': { en: 'Every 4 Weeks', beanie: 'every 4 weeks' },
  'whoOwnsWhat.rhythm.every8': { en: 'Every 8 Weeks', beanie: 'every 8 weeks' },
  'whoOwnsWhat.rhythm.off': { en: 'Off', beanie: 'off' },
  'whoOwnsWhat.rhythm.saved': { en: 'Check-in rhythm saved', beanie: 'check-in rhythm saved' },
  'whoOwnsWhat.deepLink.missing': {
    en: "That card isn't in your deck anymore",
    beanie: "that card isn't in your deck anymore",
  },
  'whoOwnsWhat.deepLink.missingHelp': {
    en: 'It may have been deleted, or the deck was restored on another device.',
    beanie: 'it may have been deleted, or the deck was restored on another device.',
  },

  'whoOwnsWhat.overview.dealt': { en: 'Cards Dealt', beanie: 'cards dealt' },
  'whoOwnsWhat.overview.ringLabel': {
    en: '{held} of {total} cards have a holder',
    beanie: '{held} of {total} cards have a holder',
  },
  'whoOwnsWhat.overview.allHeld': {
    en: 'Every card in your deck has a holder.',
    beanie: 'every card in your deck has a holder.',
  },
  'whoOwnsWhat.overview.waiting.one': {
    en: 'Nearly there. 1 card is waiting for someone to pick it up.',
    beanie: 'nearly there. 1 card is waiting for someone to pick it up.',
  },
  'whoOwnsWhat.overview.waiting.other': {
    en: 'Nearly there. {count} cards are waiting for someone to pick them up.',
    beanie: 'nearly there. {count} cards are waiting for someone to pick them up.',
  },
  'whoOwnsWhat.overview.toSort': {
    en: '{held} of {total} cards have a holder. {count} still to sort.',
    beanie: '{held} of {total} cards have a holder. {count} still to sort.',
  },
  'whoOwnsWhat.overview.empty': {
    en: 'Your deck is empty. Bring back a skipped card or add one of your own.',
    beanie: 'your deck is empty. bring back a skipped card or add one of your own.',
  },
  'whoOwnsWhat.overview.legend.held': { en: 'dealt and held', beanie: 'dealt and held' },
  'whoOwnsWhat.overview.legend.waiting': {
    en: 'waiting for a holder',
    beanie: 'waiting for a holder',
  },
  'whoOwnsWhat.overview.legend.unsorted': { en: 'still to sort', beanie: 'still to sort' },
  'whoOwnsWhat.overview.legend.skipped': {
    en: 'skipped, not for this family',
    beanie: 'skipped, not for this family',
  },
  'whoOwnsWhat.overview.legend.total': {
    en: '{inPlay} in play, out of {total} in the full set',
    beanie: '{inPlay} in play, out of {total} in the full set',
  },
  'whoOwnsWhat.overview.dealRemaining.one': {
    en: 'Deal the Last Card',
    beanie: 'deal the last card',
  },
  'whoOwnsWhat.overview.dealRemaining.other': {
    en: 'Deal the Remaining {count}',
    beanie: 'deal the remaining {count}',
  },
  'whoOwnsWhat.overview.seeSkipped': { en: 'See the Skipped Pile', beanie: 'see the skipped pile' },
  'whoOwnsWhat.overview.byCategory': { en: 'By Category', beanie: 'by category' },
  'whoOwnsWhat.overview.byCategoryHint': {
    en: "Who's in, and what's still open",
    beanie: "who's in, and what's still open",
  },
  'whoOwnsWhat.overview.allDealt': { en: 'All {count} dealt', beanie: 'all {count} dealt' },
  'whoOwnsWhat.overview.catWaiting': { en: '{count} waiting', beanie: '{count} waiting' },
  'whoOwnsWhat.overview.catToSort': { en: '{count} to sort', beanie: '{count} to sort' },
  'whoOwnsWhat.overview.openCategory': {
    en: 'Open {category} in the deck',
    beanie: 'open {category} in the deck',
  },
  'whoOwnsWhat.overview.waitingTitle': {
    en: 'Waiting for a Holder',
    beanie: 'waiting for a holder',
  },
  'whoOwnsWhat.overview.openDeal': { en: 'Open the Deal View', beanie: 'open the deal view' },
  'whoOwnsWhat.overview.deal': { en: 'Deal', beanie: 'deal' },
  'whoOwnsWhat.overview.waitingMore': { en: '{count} more', beanie: '{count} more' },
  'whoOwnsWhat.overview.recentTitle': { en: 'Recent Moves', beanie: 'recent moves' },
  'whoOwnsWhat.overview.recentHint': { en: 'The last month', beanie: 'the last month' },
  'whoOwnsWhat.overview.recentEmpty': {
    en: 'Nothing has moved in the last month.',
    beanie: 'nothing has moved in the last month.',
  },
  'whoOwnsWhat.recent.redeal': {
    en: '{card} went from {from} to {to}',
    beanie: '{card} went from {from} to {to}',
  },
  'whoOwnsWhat.recent.custom': {
    en: 'A card of your own was added: {card}',
    beanie: 'a card of your own was added: {card}',
  },
  'whoOwnsWhat.recent.split': { en: '{card} was split', beanie: '{card} was split' },
  'whoOwnsWhat.recent.skip': { en: '{card} was skipped', beanie: '{card} was skipped' },
  'whoOwnsWhat.recent.checkin': { en: 'Family check-in', beanie: 'family check-in' },
  'whoOwnsWhat.recent.checkinRedealt': {
    en: 'Family check-in, {count} re-dealt',
    beanie: 'family check-in, {count} re-dealt',
  },
  'whoOwnsWhat.facts.title': { en: 'Good to Know', beanie: 'good to know' },
  'whoOwnsWhat.facts.meOk': {
    en: 'Every grown-up holds a just-for-me card',
    beanie: 'every grown-up holds a just-for-me card',
  },
  'whoOwnsWhat.facts.meOkHint': {
    en: 'Time that is only yours counts as a job too',
    beanie: 'time that is only yours counts as a job too',
  },
  'whoOwnsWhat.facts.meNudge': {
    en: 'Not every grown-up has a just-for-me card yet',
    beanie: 'not every grown-up has a just-for-me card yet',
  },
  'whoOwnsWhat.facts.meNudgeHint': {
    en: 'Deal each grown-up a card from Just for Me. Time that is only yours counts too.',
    beanie: 'deal each grown-up a card from just for me. time that is only yours counts too.',
  },
  'whoOwnsWhat.facts.split.one': { en: '1 card is split', beanie: '1 card is split' },
  'whoOwnsWhat.facts.split.other': {
    en: '{count} cards are split',
    beanie: '{count} cards are split',
  },
  'whoOwnsWhat.facts.splitHint': {
    en: 'By child or into custom parts, each with its own holder',
    beanie: 'by child or into custom parts, each with its own holder',
  },
  'whoOwnsWhat.facts.kids': {
    en: 'The kids are in the game',
    beanie: 'little beans are in the game',
  },
  'whoOwnsWhat.facts.kidsHint': {
    en: 'They hold cards of their own',
    beanie: 'they hold cards of their own',
  },

  'whoOwnsWhat.checkin.title': { en: 'Family Check-in', beanie: 'family check-in' },
  'whoOwnsWhat.checkin.every': { en: 'Every {weeks} weeks', beanie: 'every {weeks} weeks' },
  'whoOwnsWhat.checkin.off': { en: 'Check-ins are off.', beanie: 'check-ins are off.' },
  'whoOwnsWhat.checkin.setRhythm': { en: 'Set a Rhythm', beanie: 'set a rhythm' },
  'whoOwnsWhat.checkin.last': {
    en: 'The last one was {date}.',
    beanie: 'the last one was {date}.',
  },
  'whoOwnsWhat.checkin.none': { en: 'No check-in yet.', beanie: 'no check-in yet.' },
  'whoOwnsWhat.checkin.next': {
    en: 'The next one is due {date}.',
    beanie: 'the next one is due {date}.',
  },
  'whoOwnsWhat.checkin.notYet': {
    en: 'Deal the deck first, then beanies suggests a check-in.',
    beanie: 'deal the deck first, then beanies suggests a check-in.',
  },
  'whoOwnsWhat.checkin.due': {
    en: "It's time. Ten minutes together to look at the deck and swap anything that isn't working.",
    beanie:
      "it's time. ten minutes together to look at the deck and swap anything that isn't working.",
  },
  'whoOwnsWhat.checkin.agenda': { en: 'On the Agenda', beanie: 'on the agenda' },
  'whoOwnsWhat.checkin.agendaToDeal.one': { en: '1 card to deal', beanie: '1 card to deal' },
  'whoOwnsWhat.checkin.agendaToDeal.other': {
    en: '{count} cards to deal',
    beanie: '{count} cards to deal',
  },
  'whoOwnsWhat.checkin.agendaSaved': {
    en: '{card}, saved from last time',
    beanie: '{card}, saved from last time',
  },
  'whoOwnsWhat.checkin.agendaMoved': { en: '{card}, moved {date}', beanie: '{card}, moved {date}' },
  'whoOwnsWhat.checkin.agendaUnchanged': {
    en: '{card}, unchanged since {date}',
    beanie: '{card}, unchanged since {date}',
  },
  'whoOwnsWhat.checkin.start': { en: 'Start a Check-in', beanie: 'start a check-in' },
  'whoOwnsWhat.checkin.later': { en: 'Remind Me Later', beanie: 'remind me later' },
  'whoOwnsWhat.checkin.snoozed': {
    en: "We'll remind you again in a week",
    beanie: "we'll remind you again in a week",
  },

  'whoOwnsWhat.first.title': { en: "Let's deal the deck ✨", beanie: "let's deal the deck ✨" },
  'whoOwnsWhat.first.body': {
    en: '{count} cards cover most of what keeps a home running: dinner, school forms, the trash, the big holidays. Pick the ones that are yours, then hand them out. Nobody gets stuck with everything.',
    beanie:
      '{count} cards cover most of what keeps a home running: dinner, school forms, the trash, the big holidays. pick the ones that are yours, then hand them out. nobody gets stuck with everything.',
  },
  'whoOwnsWhat.first.step1': { en: 'Keep or skip each card', beanie: 'keep or skip each card' },
  'whoOwnsWhat.first.step1Hint': {
    en: "Skip the ones that aren't your family. Add your own.",
    beanie: "skip the ones that aren't your family. add your own.",
  },
  'whoOwnsWhat.first.step2': { en: 'Say who owns it', beanie: 'say who owns it' },
  'whoOwnsWhat.first.step2Hint': {
    en: "Keep a card and tap a name. Split the kids' cards by child.",
    beanie: "keep a card and tap a bean. split the kids' cards by child.",
  },
  'whoOwnsWhat.first.step3': { en: 'Let beanies do the rest', beanie: 'let beanies do the rest' },
  'whoOwnsWhat.first.step3Hint': {
    en: 'Cooks, list owners and gift hints fill themselves in.',
    beanie: 'cooks, list owners and gift hints fill themselves in.',
  },
  'whoOwnsWhat.first.start': { en: 'Start Dealing', beanie: 'start dealing' },
  'whoOwnsWhat.first.browse': { en: 'Browse the Deck First', beanie: 'browse the deck first' },
  'whoOwnsWhat.first.anyTime': {
    en: 'You can re-deal any card, any time',
    beanie: 'you can re-deal any card, any time',
  },
  'whoOwnsWhat.first.help': { en: 'How the Deck Works', beanie: 'how the deck works' },
  'whoOwnsWhat.first.childNote': {
    en: 'A grown-up deals the deck. You can browse the cards in the meantime.',
    beanie: 'a grown-up deals the deck. you can browse the cards in the meantime.',
  },
  'whoOwnsWhat.first.imageAlt': {
    en: 'The beanies family hugging',
    beanie: 'the beanies family hugging',
  },

  'whoOwnsWhat.deck.nobody': { en: 'Nobody Yet', beanie: 'nobody yet' },
  'whoOwnsWhat.deck.skippedPill': { en: 'Skipped · {count}', beanie: 'skipped · {count}' },
  'whoOwnsWhat.deck.byBean': { en: 'By Person', beanie: 'by bean' },
  'whoOwnsWhat.deck.skippedBanner.one': { en: '1 card skipped.', beanie: '1 card skipped.' },
  'whoOwnsWhat.deck.skippedBanner.other': {
    en: '{count} cards skipped.',
    beanie: '{count} cards skipped.',
  },
  'whoOwnsWhat.deck.skippedBannerBody': {
    en: 'They stay out of your deck and your numbers. Bring any back whenever it starts to apply.',
    beanie:
      'they stay out of your deck and your numbers. bring any back whenever it starts to apply.',
  },
  'whoOwnsWhat.deck.bringBack': { en: 'Bring Back', beanie: 'bring back' },
  'whoOwnsWhat.deck.emptyFilter': {
    en: 'No cards here right now.',
    beanie: 'no cards here right now.',
  },
  'whoOwnsWhat.deck.noSkipped': {
    en: 'Nothing skipped. Every card is in your deck.',
    beanie: 'nothing skipped. every card is in your deck.',
  },
  'whoOwnsWhat.card.unsorted': { en: 'Not Sorted Yet', beanie: 'not sorted yet' },
  'whoOwnsWhat.card.forChild': { en: 'for {name}', beanie: 'for {name}' },
  'whoOwnsWhat.card.since': { en: 'Since {date}', beanie: 'since {date}' },
  'whoOwnsWhat.card.sinceBefore': {
    en: 'Since {date}, before that {name}',
    beanie: 'since {date}, before that {name}',
  },
  'whoOwnsWhat.card.splitChild': { en: 'Split by child', beanie: 'split by child' },
  'whoOwnsWhat.card.splitLabel': { en: 'Custom split', beanie: 'custom split' },
  'whoOwnsWhat.card.skipped': { en: 'Skipped for Now', beanie: 'skipped for now' },
  'whoOwnsWhat.card.open': { en: 'Open {card}', beanie: 'open {card}' },
  'whoOwnsWhat.byBean.count.one': { en: '1 card', beanie: '1 card' },
  'whoOwnsWhat.byBean.count.other': { en: '{count} cards', beanie: '{count} cards' },
  'whoOwnsWhat.byBean.none': { en: 'No cards yet', beanie: 'no cards yet' },

  'whoOwnsWhat.details.title': { en: 'Card Details', beanie: 'card details' },
  'whoOwnsWhat.details.heldByName': { en: 'Held by {name}', beanie: 'held by {name}' },
  'whoOwnsWhat.history.title': { en: 'History', beanie: 'history' },
  'whoOwnsWhat.history.sorted': {
    en: 'Sorted for the first time',
    beanie: 'sorted for the first time',
  },
  'whoOwnsWhat.history.talked': {
    en: 'Talked about at a family check-in',
    beanie: 'talked about at a pod check-in',
  },
  'whoOwnsWhat.history.dealt': { en: 'Dealt to {to}', beanie: 'dealt to {to}' },
  'whoOwnsWhat.history.moved': {
    en: 'Moved from {from} to {to}',
    beanie: 'moved from {from} to {to}',
  },
  'whoOwnsWhat.history.cleared': {
    en: 'Back to nobody (was {from})',
    beanie: 'back to nobody (was {from})',
  },
  'whoOwnsWhat.history.someone': {
    en: 'someone no longer in the family',
    beanie: 'someone no longer in the pod',
  },
  'whoOwnsWhat.details.position': {
    en: '{list} · {n} of {total}',
    beanie: '{list} · {n} of {total}',
  },
  'whoOwnsWhat.details.usesFor': {
    en: 'beanies Uses This Card For',
    beanie: 'beanies uses this card for',
  },
  'whoOwnsWhat.details.useMeal': {
    en: "New {slot} meals in the meal planner start with this card's holder as the cook. You can change it on any meal.",
    beanie:
      "new {slot} meals in the meal planner start with this card's holder as the cook. you can change it on any meal.",
  },
  'whoOwnsWhat.details.useList': {
    en: "New lists from the {list} template start with this card's holder as the owner.",
    beanie: "new lists from the {list} template start with this card's holder as the owner.",
  },
  'whoOwnsWhat.details.useHint': {
    en: "Helpful hints about this go to this card's holder on the to-do list.",
    beanie: "helpful hints about this go to this card's holder on the to-do list.",
  },
  'whoOwnsWhat.details.builtInDelete': {
    en: "This is a built-in card, so it can't be deleted. You can always skip it to keep it out of your pile.",
    beanie:
      "this is a built-in card, so it can't be deleted. you can always skip it to keep it out of your pile.",
  },

  'whoOwnsWhat.edit.title': { en: 'Edit Card', beanie: 'edit card' },
  'whoOwnsWhat.edit.newTitle': { en: 'New Card', beanie: 'new card' },
  'whoOwnsWhat.edit.name': { en: "What's the Job?", beanie: "what's the job?" },
  'whoOwnsWhat.edit.namePlaceholder': { en: 'Swim gear', beanie: 'swim gear' },
  'whoOwnsWhat.edit.nameNoun': { en: 'Card Name', beanie: 'card name' },
  'whoOwnsWhat.edit.partNames': { en: 'Part Names', beanie: 'part names' },
  'whoOwnsWhat.edit.emoji': { en: 'Pick an Emoji', beanie: 'pick an emoji' },
  'whoOwnsWhat.edit.category': { en: 'Category', beanie: 'category' },
  'whoOwnsWhat.edit.holder': { en: 'Who Holds This Card?', beanie: 'who holds this card?' },
  'whoOwnsWhat.edit.split': { en: 'Split It?', beanie: 'split it?' },
  'whoOwnsWhat.edit.split.single': { en: 'One Holder', beanie: 'one holder' },
  'whoOwnsWhat.edit.split.child': { en: 'By Child', beanie: 'by child' },
  'whoOwnsWhat.edit.split.label': { en: 'Custom', beanie: 'custom' },
  'whoOwnsWhat.edit.parts': { en: 'Who Holds Each Part?', beanie: 'who holds each part?' },
  'whoOwnsWhat.edit.childNote': {
    en: 'A new child gets their own row, with nobody yet.',
    beanie: 'a new little bean gets their own row, with nobody yet.',
  },
  'whoOwnsWhat.edit.noChildren': {
    en: 'Add a child to your family to split this card by child.',
    beanie: 'add a little bean to your family to split this card by child.',
  },
  'whoOwnsWhat.edit.addPart': { en: 'Add a Part', beanie: 'add a part' },
  'whoOwnsWhat.edit.partName': { en: 'Part Name', beanie: 'part name' },
  'whoOwnsWhat.edit.partPlaceholder': {
    en: 'Upstairs, the apartment...',
    beanie: 'upstairs, the apartment...',
  },
  'whoOwnsWhat.edit.removePart': { en: 'Remove This Part', beanie: 'remove this part' },
  'whoOwnsWhat.edit.done': {
    en: 'What Done Looks Like (at a Minimum)',
    beanie: 'what done looks like (at a minimum)',
  },
  'whoOwnsWhat.edit.donePlaceholder': {
    en: 'Dry towel and goggles in the bag by Friday',
    beanie: 'dry towel and goggles in the bag by friday',
  },
  'whoOwnsWhat.edit.doneDefaultHint': {
    en: 'Leave it blank to use the default.',
    beanie: 'leave it blank to use the default.',
  },
  'whoOwnsWhat.edit.skip': { en: 'Skip This Card for Now', beanie: 'skip this card for now' },
  'whoOwnsWhat.edit.skipHint': {
    en: 'Skipped cards stay out of your deck until you bring them back.',
    beanie: 'skipped cards stay out of your deck until you bring them back.',
  },
  'whoOwnsWhat.edit.create': { en: 'Add to Our Deck', beanie: 'add to our deck' },
  'whoOwnsWhat.edit.redealNote': {
    en: '{name} holds this card now and will see the change in their daily briefing.',
    beanie: '{name} holds this card now and will see the change in their daily briefing.',
  },
  'whoOwnsWhat.emoji.cleaning': { en: 'Cleaning', beanie: 'cleaning' },
  'whoOwnsWhat.emoji.cooking': { en: 'Cooking', beanie: 'cooking' },
  'whoOwnsWhat.emoji.laundry': { en: 'Laundry', beanie: 'laundry' },
  'whoOwnsWhat.emoji.shopping': { en: 'Shopping', beanie: 'shopping' },
  'whoOwnsWhat.emoji.driving': { en: 'Driving', beanie: 'driving' },
  'whoOwnsWhat.emoji.kids': { en: 'Kids', beanie: 'kids' },
  'whoOwnsWhat.emoji.pets': { en: 'Pets', beanie: 'pets' },
  'whoOwnsWhat.emoji.garden': { en: 'Garden', beanie: 'garden' },
  'whoOwnsWhat.emoji.fixing': { en: 'Fixing', beanie: 'fixing' },
  'whoOwnsWhat.emoji.paperwork': { en: 'Paperwork', beanie: 'paperwork' },
  'whoOwnsWhat.emoji.party': { en: 'Party', beanie: 'party' },
  'whoOwnsWhat.emoji.sports': { en: 'Sports', beanie: 'sports' },
  'whoOwnsWhat.emoji.health': { en: 'Health', beanie: 'health' },
  'whoOwnsWhat.emoji.travel': { en: 'Travel', beanie: 'travel' },
  'whoOwnsWhat.emoji.people': { en: 'People', beanie: 'people' },
  'whoOwnsWhat.emoji.me': { en: 'Just for Me', beanie: 'just for me' },

  // Who Owns What: the deal pile (#109). The pile question is Outfit, never Caveat.
  'whoOwnsWhat.pile.toGo.one': { en: '{count} card to go', beanie: '{count} card to go' },
  'whoOwnsWhat.pile.toGo.other': { en: '{count} cards to go', beanie: '{count} cards to go' },
  'whoOwnsWhat.pile.question': {
    en: 'Keep this card, or skip it?',
    beanie: 'keep this card, or skip it?',
  },
  'whoOwnsWhat.pile.keep': { en: 'Keep', beanie: 'keep' },
  'whoOwnsWhat.pile.skip': { en: 'Skip', beanie: 'skip' },
  'whoOwnsWhat.pile.kept': { en: 'Kept! Who owns it?', beanie: 'kept! who owns it?' },
  'whoOwnsWhat.pile.whoOwns': { en: 'Who owns it?', beanie: 'who owns it?' },
  'whoOwnsWhat.pile.decideLater': { en: 'Decide Later', beanie: 'decide later' },
  'whoOwnsWhat.pile.split': { en: 'Split It', beanie: 'split it' },
  'whoOwnsWhat.pile.skipped': { en: 'Skipped', beanie: 'skipped' },
  'whoOwnsWhat.pile.noMembers': {
    en: 'Add someone to your family to deal cards to.',
    beanie: 'add someone to your pod to deal cards to.',
  },
  'whoOwnsWhat.pile.group.car': { en: 'No car?', beanie: 'no car?' },
  'whoOwnsWhat.pile.group.yard': { en: 'No yard?', beanie: 'no yard?' },
  'whoOwnsWhat.pile.group.pool': { en: 'No pool?', beanie: 'no pool?' },
  'whoOwnsWhat.pile.group.baby': { en: 'No little ones?', beanie: 'no little ones?' },
  'whoOwnsWhat.pile.group.pet': { en: 'No pets?', beanie: 'no pets?' },
  'whoOwnsWhat.pile.group.school': { en: 'No school kids?', beanie: 'no school kids?' },
  'whoOwnsWhat.pile.groupBody': {
    en: 'Skip all {count} of these cards at once',
    beanie: 'skip all {count} of these cards at once',
  },
  'whoOwnsWhat.pile.groupAction': { en: 'Skip {count}', beanie: 'skip {count}' },
  'whoOwnsWhat.pile.empty': {
    en: 'Nothing left to deal here.',
    beanie: 'nothing left to deal here.',
  },
  'whoOwnsWhat.pile.doneTitle': { en: "That's the deck! ✨", beanie: "that's the deck! ✨" },
  'whoOwnsWhat.pile.doneWaiting.one': {
    en: 'Every card is sorted. 1 card is still waiting for a holder.',
    beanie: 'every card is sorted. 1 card is still waiting for a holder.',
  },
  'whoOwnsWhat.pile.doneWaiting.other': {
    en: 'Every card is sorted. {count} cards are still waiting for a holder.',
    beanie: 'every card is sorted. {count} cards are still waiting for a holder.',
  },
  'whoOwnsWhat.pile.dealWaiting': {
    en: 'Deal the Waiting Cards',
    beanie: 'deal the waiting cards',
  },
  'whoOwnsWhat.pile.seeOverview': { en: 'See the Overview', beanie: 'see the overview' },
  'whoOwnsWhat.pile.celebrateTitle': {
    en: 'Every card has a holder! 🎉',
    beanie: 'every card has a holder! 🎉',
  },
  'whoOwnsWhat.pile.celebrateBody': {
    en: '{count} jobs, each one with a name on it. Nobody has to keep the whole list in their head anymore.',
    beanie:
      '{count} jobs, each one with a name on it. nobody has to keep the whole list in their head anymore.',
  },
  'whoOwnsWhat.pile.pillSplit.one': { en: '1 split card', beanie: '1 split card' },
  'whoOwnsWhat.pile.pillSplit.other': { en: '{count} split cards', beanie: '{count} split cards' },
  'whoOwnsWhat.pile.pillKids.one': { en: '1 kid pitching in', beanie: '1 little bean pitching in' },
  'whoOwnsWhat.pile.pillKids.other': {
    en: '{count} kids pitching in',
    beanie: '{count} little beans pitching in',
  },
  'whoOwnsWhat.pile.pillSkipped': { en: '{count} skipped', beanie: '{count} skipped' },
  'whoOwnsWhat.pile.nextCheckIn': {
    en: 'Next up: a family check-in on {date}',
    beanie: 'next up: a family check-in on {date}',
  },
  // Round 7: the pile's position line, arrows, revisit banner and lists.
  'whoOwnsWhat.pile.position': {
    en: '{category} · card {n} of {total}',
    beanie: '{category} · card {n} of {total}',
  },
  // Phones: the count rides on the card's own category chip instead of the position line.
  'whoOwnsWhat.pile.positionChip': {
    en: '{category} · {n} of {total}',
    beanie: '{category} · {n} of {total}',
  },
  'whoOwnsWhat.pile.swipeHint': {
    en: 'Swipe to see the next card',
    beanie: 'swipe to see the next card',
  },
  'whoOwnsWhat.pile.prev': { en: 'Previous Card', beanie: 'previous card' },
  'whoOwnsWhat.pile.next': { en: 'Next Card', beanie: 'next card' },
  'whoOwnsWhat.pile.withSince': {
    en: 'With {name} since {date}',
    beanie: 'with {name} since {date}',
  },
  'whoOwnsWhat.pile.waitingBanner': { en: 'Waiting for a holder', beanie: 'waiting for a holder' },
  'whoOwnsWhat.pile.giveToSomeoneElse': {
    en: 'Give It to Someone Else',
    beanie: 'give it to someone else',
  },
  'whoOwnsWhat.pile.skipInstead': { en: 'Skip Instead', beanie: 'skip instead' },
  'whoOwnsWhat.pile.backTo': { en: 'Back to {card}', beanie: 'back to {card}' },
  'whoOwnsWhat.pile.boardView': { en: 'Board View', beanie: 'board view' },
  'whoOwnsWhat.pile.listKept': { en: 'Kept', beanie: 'kept' },
  'whoOwnsWhat.board.cardByCard': { en: 'Card by Card', beanie: 'card by card' },
  'whoOwnsWhat.pile.imageAlt': {
    en: 'The beanies celebrating',
    beanie: 'the beanies celebrating',
  },

  // Who Owns What: the desktop deal board (#109).
  'whoOwnsWhat.board.title': { en: 'The Deck', beanie: 'the deck' },
  'whoOwnsWhat.board.toDeal.one': {
    en: '1 card still to deal',
    beanie: '1 card still to deal',
  },
  'whoOwnsWhat.board.toDeal.other': {
    en: '{count} cards still to deal',
    beanie: '{count} cards still to deal',
  },
  'whoOwnsWhat.board.allDealt': { en: 'Every card is dealt', beanie: 'every card is dealt' },
  'whoOwnsWhat.board.search': {
    en: 'Search all {count} cards…',
    beanie: 'search all {count} cards…',
  },
  'whoOwnsWhat.board.filterToDeal': { en: 'To Deal', beanie: 'to deal' },
  'whoOwnsWhat.board.filterAll': { en: 'All', beanie: 'all' },
  'whoOwnsWhat.board.newCard': { en: 'New Card', beanie: 'new card' },
  'whoOwnsWhat.board.tip': {
    en: 'Drag a card onto someone to deal it, or onto Skipped to skip it. Or tap a card to pick.',
    beanie:
      'drag a card onto someone to deal it, or onto skipped to skip it. or tap a card to pick.',
  },
  'whoOwnsWhat.board.noMatch': { en: 'No cards match.', beanie: 'no cards match.' },
  'whoOwnsWhat.board.nothingToDeal': {
    en: 'Nothing left to deal. Switch to All to re-deal a card.',
    beanie: 'nothing left to deal. switch to all to re-deal a card.',
  },
  'whoOwnsWhat.board.skippedRow': { en: 'Skipped', beanie: 'skipped' },
  'whoOwnsWhat.board.dropDeal': { en: 'Drop to deal', beanie: 'drop to deal' },
  'whoOwnsWhat.board.dropSkip': { en: 'Drop to skip', beanie: 'drop to skip' },
  'whoOwnsWhat.board.idleTitle': {
    en: 'Not Holding Any Cards Yet',
    beanie: 'not holding any cards yet',
  },
  'whoOwnsWhat.board.dropTo': {
    en: 'Drop a card here to deal it to {name}',
    beanie: 'drop a card here to deal it to {name}',
  },
  'whoOwnsWhat.board.idleHint': {
    en: 'Drop a card on a bean to deal it',
    beanie: 'drop a card on a bean to deal it',
  },
  'whoOwnsWhat.board.skippedSummary.one': {
    en: '{count} card, not for this family',
    beanie: '{count} card, not for this pod',
  },
  'whoOwnsWhat.board.skippedSummary.other': {
    en: '{count} cards, not for this family',
    beanie: '{count} cards, not for this pod',
  },
  'whoOwnsWhat.board.showSkipped': { en: 'Show', beanie: 'show' },
  'whoOwnsWhat.board.hideSkipped': { en: 'Hide', beanie: 'hide' },
  'whoOwnsWhat.dealMode.label': { en: 'Deal Layout', beanie: 'deal layout' },
  'whoOwnsWhat.board.dealCard': { en: 'Deal {card}', beanie: 'deal {card}' },
  'whoOwnsWhat.board.rowLabel': { en: "{name}'s cards", beanie: "{name}'s cards" },

  // Who Owns What: the family check-in drawer (#109).
  'whoOwnsWhat.checkinDrawer.title': { en: 'Family Check-in', beanie: 'family check-in' },
  'whoOwnsWhat.checkinDrawer.intro': {
    en: 'About ten minutes, together. No scores, just a chance to talk.',
    beanie: 'about ten minutes, together. no scores, just a chance to talk.',
  },
  'whoOwnsWhat.checkinDrawer.finish': { en: 'Finish Check-in', beanie: 'finish check-in' },
  'whoOwnsWhat.checkinDrawer.toDeal': { en: 'Still to Deal', beanie: 'still to deal' },
  'whoOwnsWhat.checkinDrawer.saved': {
    en: 'Saved From Last Time',
    beanie: 'saved from last time',
  },
  'whoOwnsWhat.checkinDrawer.unsorted.one': {
    en: 'And 1 card not sorted yet. You can deal it when you finish.',
    beanie: 'and 1 card not sorted yet. you can deal it when you finish.',
  },
  'whoOwnsWhat.checkinDrawer.unsorted.other': {
    en: 'And {count} cards not sorted yet. You can deal them when you finish.',
    beanie: 'and {count} cards not sorted yet. you can deal them when you finish.',
  },
  'whoOwnsWhat.checkinDrawer.moved': {
    en: 'Moved Since Last Time',
    beanie: 'moved since last time',
  },
  'whoOwnsWhat.checkinDrawer.unchanged': {
    en: "Haven't Moved in a While",
    beanie: "haven't moved in a while",
  },
  'whoOwnsWhat.checkinDrawer.dealNow': { en: 'Deal Now', beanie: 'deal now' },
  'whoOwnsWhat.checkinDrawer.noIssues': { en: 'No Issues', beanie: 'no issues' },
  'whoOwnsWhat.checkinDrawer.talked': { en: "We've Talked", beanie: "we've talked" },
  'whoOwnsWhat.checkinDrawer.saveNext': {
    en: 'Save for Next Time',
    beanie: 'save for next time',
  },
  'whoOwnsWhat.checkinDrawer.redeal': { en: 'Re-deal', beanie: 're-deal' },
  'whoOwnsWhat.checkinDrawer.movedLine': {
    en: '{from} to {to} on {date}',
    beanie: '{from} to {to} on {date}',
  },
  'whoOwnsWhat.checkinDrawer.heldSince': {
    en: '{name} since {date}',
    beanie: '{name} since {date}',
  },
  'whoOwnsWhat.checkinDrawer.dealt': { en: 'Dealt to {name}', beanie: 'dealt to {name}' },
  'whoOwnsWhat.checkinDrawer.empty': {
    en: 'Nothing on the agenda this time. Every card has a holder and nothing has moved.',
    beanie: 'nothing on the agenda this time. every card has a holder and nothing has moved.',
  },
  'whoOwnsWhat.checkinDrawer.doneTitle': { en: 'Deck checked ✨', beanie: 'deck checked ✨' },
  'whoOwnsWhat.checkinDrawer.doneBody': {
    en: 'Thanks for talking it through.',
    beanie: 'thanks for talking it through.',
  },
  'whoOwnsWhat.checkinDrawer.doneSaved': {
    en: 'Saved for next time: {cards}.',
    beanie: 'saved for next time: {cards}.',
  },
  'whoOwnsWhat.checkinDrawer.count.noIssues.one': {
    en: '1 with no issues',
    beanie: '1 with no issues',
  },
  'whoOwnsWhat.checkinDrawer.count.noIssues.other': {
    en: '{count} with no issues',
    beanie: '{count} with no issues',
  },
  'whoOwnsWhat.checkinDrawer.count.talked.one': { en: '1 talked about', beanie: '1 talked about' },
  'whoOwnsWhat.checkinDrawer.count.talked.other': {
    en: '{count} talked about',
    beanie: '{count} talked about',
  },
  'whoOwnsWhat.checkinDrawer.count.saved.one': {
    en: '1 saved for next time',
    beanie: '1 saved for next time',
  },
  'whoOwnsWhat.checkinDrawer.count.saved.other': {
    en: '{count} saved for next time',
    beanie: '{count} saved for next time',
  },
  'whoOwnsWhat.checkinDrawer.doneNext': {
    en: 'Next check-in {date}. It will show in your briefing when it is due.',
    beanie: 'next check-in {date}. it will show in your briefing when it is due.',
  },
  'whoOwnsWhat.checkinDrawer.count.redealt.one': { en: '1 re-dealt', beanie: '1 re-dealt' },
  'whoOwnsWhat.checkinDrawer.count.redealt.other': {
    en: '{count} re-dealt',
    beanie: '{count} re-dealt',
  },
  'whoOwnsWhat.checkinDrawer.count.dealtNow.one': { en: '1 dealt now', beanie: '1 dealt now' },
  'whoOwnsWhat.checkinDrawer.count.dealtNow.other': {
    en: '{count} dealt now',
    beanie: '{count} dealt now',
  },

  // Who Owns What: the fridge sheet (#109). Rendered into the picture / PDF.
  'whoOwnsWhat.export.heading': { en: 'Who Owns What', beanie: 'who owns what' },
  'whoOwnsWhat.export.accent': {
    en: 'every job has a name on it ✨',
    beanie: 'every job has a name on it ✨',
  },
  'whoOwnsWhat.export.dealtAsOf': { en: 'dealt as of', beanie: 'dealt as of' },
  'whoOwnsWhat.export.page': {
    en: 'Who Owns What · page {page} of {total}',
    beanie: 'who owns what · page {page} of {total}',
  },
  'whoOwnsWhat.export.holders': { en: 'Holders', beanie: 'holders' },
  'whoOwnsWhat.export.continued': { en: '(continued)', beanie: '(continued)' },
  'whoOwnsWhat.export.writeIn': {
    en: '- - - still to deal, write a name in',
    beanie: '- - - still to deal, write a name in',
  },
  'whoOwnsWhat.export.shareTitle': { en: 'Who Owns What', beanie: 'who owns what' },
  'whoOwnsWhat.export.failed': {
    en: "Couldn't create the file",
    beanie: "couldn't create the file",
  },
  'whoOwnsWhat.export.failedHelp': {
    en: 'Something went wrong preparing your fridge sheet. Please try again.',
    beanie: 'something went wrong preparing your fridge sheet. please try again.',
  },

  // Who Owns What: creation-time defaults (#109). Derived at render time, never stored.
  'whoOwnsWhat.default.holds': {
    en: '{name} holds {card} in Who Owns What.',
    beanie: '{name} holds {card} in who owns what.',
  },
  'whoOwnsWhat.default.hintAssigned': {
    en: 'Assigned from Who Owns What',
    beanie: 'assigned from who owns what',
  },

  // Who Owns What: Nook briefing rows (#109). Never a count about anyone but the viewer.
  'whoOwnsWhat.briefing.movedAway': {
    en: '{card} moved to {name} on {date}.',
    beanie: '{card} moved to {name} on {date}. one less on your pile.',
  },
  'whoOwnsWhat.briefing.movedToYou': {
    en: 'You now hold {card}, from {name}.',
    beanie: 'you now hold {card}, from {name}.',
  },
  'whoOwnsWhat.briefing.checkIn': {
    en: 'Your family check-in is due',
    beanie: 'your family check-in is due',
  },
  'whoOwnsWhat.briefing.checkInCaption': {
    en: 'Ten minutes together over Who Owns What',
    beanie: 'ten minutes together over who owns what',
  },

  // Who Owns What: card deck (#109). Names are Title Case in `en`; done lines have no
  // trailing period. American English. Ids in `responsibilityCards.ts` never change.
  'cards.cookingDinner.name': { en: 'Cooking Dinner', beanie: 'cooking dinner' },
  'cards.cookingDinner.done': {
    en: 'Everyone fed by seven, most nights',
    beanie: 'everyone fed by seven, most nights',
  },
  'cards.breakfast.name': { en: 'Breakfast', beanie: 'breakfast' },
  'cards.breakfast.done': {
    en: 'Everyone out the door with something in their tummy',
    beanie: 'everyone out the door with something in their tummy',
  },
  'cards.dishes.name': { en: 'Dishes', beanie: 'dishes' },
  'cards.dishes.done': { en: 'Sink empty before bed', beanie: 'sink empty before bed' },
  'cards.laundry.name': { en: 'Laundry', beanie: 'laundry' },
  'cards.laundry.done': {
    en: 'Clean, dry and back in drawers',
    beanie: 'clean, dry and back in drawers',
  },
  'cards.floors.name': { en: 'Floors', beanie: 'floors' },
  'cards.floors.done': {
    en: 'Vacuumed before the crumbs win',
    beanie: 'vacuumed before the crumbs win',
  },
  'cards.sparklingBathrooms.name': { en: 'Sparkling Bathrooms', beanie: 'sparkling bathrooms' },
  'cards.sparklingBathrooms.done': {
    en: 'Clean enough that guests can use them without a warning',
    beanie: 'clean enough that guests can use them without a warning',
  },
  'cards.trashNight.name': { en: 'Trash Night', beanie: 'trash night' },
  'cards.trashNight.done': {
    en: 'Out on trash day, back in by the next morning',
    beanie: 'out on trash day, back in by the next morning',
  },
  'cards.homeSupplies.name': { en: 'Home Supplies', beanie: 'home supplies' },
  'cards.homeSupplies.done': {
    en: 'Never out of toilet paper, soap or dish soap',
    beanie: 'never out of toilet paper, soap or dish soap',
  },
  'cards.fixingThings.name': { en: 'Fixing Things', beanie: 'fixing things' },
  'cards.fixingThings.done': {
    en: 'The wobbly shelf and the drippy faucet sorted',
    beanie: 'the wobbly shelf and the drippy faucet sorted',
  },
  'cards.seasonalSwap.name': { en: 'The Seasonal Swap', beanie: 'the seasonal swap' },
  'cards.seasonalSwap.done': {
    en: 'Winter coats out, summer clothes in, garage and attic tidy',
    beanie: 'winter coats out, summer clothes in, garage and attic tidy',
  },
  'cards.decluttering.name': { en: 'Decluttering', beanie: 'decluttering' },
  'cards.decluttering.done': {
    en: 'Outgrown things donated before they pile up',
    beanie: 'outgrown things donated before they pile up',
  },
  'cards.mailAndPaperwork.name': { en: 'Mail and Paperwork', beanie: 'mail and paperwork' },
  'cards.mailAndPaperwork.done': {
    en: 'Opened, dealt with, filed or recycled each week',
    beanie: 'opened, dealt with, filed or recycled each week',
  },
  'cards.homeRentMortgageInsurance.name': {
    en: 'Home Rent / Mortgage / Insurance',
    beanie: 'home rent / mortgage / insurance',
  },
  'cards.homeRentMortgageInsurance.done': {
    en: 'Paid on time, renewed before it lapses',
    beanie: 'paid on time, renewed before it lapses',
  },
  'cards.familyBudgetCheck.name': {
    en: 'The Family Budget Check',
    beanie: 'the family budget check',
  },
  'cards.familyBudgetCheck.done': {
    en: 'A look at where the money went, once a month',
    beanie: 'a look at where the money went, once a month',
  },
  'cards.payingTheBills.name': { en: 'Paying the Bills', beanie: 'paying the bills' },
  'cards.payingTheBills.done': {
    en: "Every bill paid before it's due",
    beanie: "every bill paid before it's due",
  },
  'cards.familyCalendar.name': { en: 'The Family Calendar', beanie: 'the family calendar' },
  'cards.familyCalendar.done': {
    en: 'Every activity and appointment in beanies, nobody double-booked',
    beanie: 'every activity and appointment in beanies, nobody double-booked',
  },
  'cards.wifiGadgetsPasswords.name': {
    en: 'Wifi, Gadgets and Passwords',
    beanie: 'wifi, gadgets and passwords',
  },
  'cards.wifiGadgetsPasswords.done': {
    en: 'Wifi working, devices updated, passwords somewhere safe',
    beanie: 'wifi working, devices updated, passwords somewhere safe',
  },
  'cards.petCare.name': { en: 'Pet Care', beanie: 'pet care' },
  'cards.petCare.done': {
    en: 'Fed, walked, vet visits on time',
    beanie: 'fed, walked, vet visits on time',
  },
  'cards.plants.name': { en: 'Plants', beanie: 'plants' },
  'cards.plants.done': { en: 'Green, not crispy', beanie: 'green, not crispy' },
  'cards.snowAndIce.name': { en: 'Snow and Ice', beanie: 'snow and ice' },
  'cards.snowAndIce.done': {
    en: 'Sidewalk shoveled and salted, car scraped',
    beanie: 'sidewalk shoveled and salted, car scraped',
  },
  'cards.groceryShopping.name': { en: 'Grocery Shopping', beanie: 'grocery shopping' },
  'cards.groceryShopping.done': {
    en: 'Fridge and pantry full for the week',
    beanie: 'fridge and pantry full for the week',
  },
  'cards.carCare.name': { en: 'Car Care', beanie: 'car care' },
  'cards.carCare.done': {
    en: 'Gas, oil changes and inspection on time',
    beanie: 'gas, oil changes and inspection on time',
  },
  'cards.packagesAndReturns.name': { en: 'Packages and Returns', beanie: 'packages and returns' },
  'cards.packagesAndReturns.done': {
    en: 'Sent back before the return window closes',
    beanie: 'sent back before the return window closes',
  },
  'cards.pointsAndCoupons.name': { en: 'Points and Coupons', beanie: 'points and coupons' },
  'cards.pointsAndCoupons.done': {
    en: 'Points used before they expire',
    beanie: 'points used before they expire',
  },
  'cards.lunchboxes.name': { en: 'Lunchboxes', beanie: 'lunchboxes' },
  'cards.lunchboxes.done': {
    en: 'Packed the night before, eaten (mostly)',
    beanie: 'packed the night before, eaten (mostly)',
  },
  'cards.babysittersAndNannies.name': {
    en: 'Babysitters and Nannies',
    beanie: 'babysitters and nannies',
  },
  'cards.babysittersAndNannies.done': {
    en: 'Someone lined up for date night and sick days',
    beanie: 'someone lined up for date night and sick days',
  },
  'cards.schoolForms.name': { en: 'School Forms', beanie: 'school forms' },
  'cards.schoolForms.done': {
    en: 'Signed and back in the backpack the same day',
    beanie: 'signed and back in the backpack the same day',
  },
  'cards.schoolVacations.name': { en: 'School Vacations', beanie: 'school vacations' },
  'cards.schoolVacations.done': {
    en: 'Camps and care planned before the break starts',
    beanie: 'camps and care planned before the break starts',
  },
  'cards.schoolDropOff.name': { en: 'School Drop-off', beanie: 'school drop-off' },
  'cards.schoolDropOff.done': {
    en: 'There by the bell, home with the backpack',
    beanie: 'there by the bell, home with the backpack',
  },
  'cards.kidsBagsForTheDay.name': {
    en: "Kids' Bags for the Day",
    beanie: "kids' bags for the day",
  },
  'cards.kidsBagsForTheDay.done': {
    en: 'Water bottle, snack and sweater packed',
    beanie: 'water bottle, snack and sweater packed',
  },
  'cards.sportsAndClubs.name': { en: 'Sports and Clubs', beanie: 'sports and clubs' },
  'cards.sportsAndClubs.done': {
    en: 'Signed up, kit ready, rides sorted',
    beanie: 'signed up, kit ready, rides sorted',
  },
  'cards.tutorsAndLessons.name': { en: 'Tutors and Lessons', beanie: 'tutors and lessons' },
  'cards.tutorsAndLessons.done': {
    en: 'Booked, paid and practiced in between',
    beanie: 'booked, paid and practiced in between',
  },
  'cards.morningRoutine.name': { en: 'Morning Routine', beanie: 'morning routine' },
  'cards.morningRoutine.done': {
    en: 'Dressed, fed and out on time without a meltdown',
    beanie: 'dressed, fed and out on time without a meltdown',
  },
  'cards.bedtimeRoutine.name': { en: 'Bedtime Routine', beanie: 'bedtime routine' },
  'cards.bedtimeRoutine.done': {
    en: 'Teeth, story, lights out by eight',
    beanie: 'teeth, story, lights out by eight',
  },
  'cards.bathTimeAndHaircuts.name': {
    en: 'Bath Time and Haircuts',
    beanie: 'bath time and haircuts',
  },
  'cards.bathTimeAndHaircuts.done': {
    en: 'Clean kids, trims before they need a ponytail',
    beanie: 'clean kids, trims before they need a ponytail',
  },
  'cards.clothesThatFit.name': { en: 'Clothes That Fit', beanie: 'clothes that fit' },
  'cards.clothesThatFit.done': {
    en: 'No toes poking through shoes',
    beanie: 'no toes poking through shoes',
  },
  'cards.pottyTrainingAndDiapers.name': {
    en: 'Potty Training and Diapers',
    beanie: 'potty training and diapers',
  },
  'cards.pottyTrainingAndDiapers.done': {
    en: 'Diapers stocked, potty wins cheered',
    beanie: 'diapers stocked, potty wins cheered',
  },
  'cards.homeworkAndSchoolSupplies.name': {
    en: 'Homework and School Supplies',
    beanie: 'homework and school supplies',
  },
  'cards.homeworkAndSchoolSupplies.done': {
    en: 'Homework done, pencils sharp, projects not at midnight',
    beanie: 'homework done, pencils sharp, projects not at midnight',
  },
  'cards.talkingToTeachers.name': { en: 'Talking to Teachers', beanie: 'talking to teachers' },
  'cards.talkingToTeachers.done': {
    en: 'Emails answered, conferences attended',
    beanie: 'emails answered, conferences attended',
  },
  'cards.helpingAtSchool.name': { en: 'Helping at School', beanie: 'helping at school' },
  'cards.helpingAtSchool.done': {
    en: 'Volunteer shifts and bake sales covered',
    beanie: 'volunteer shifts and bake sales covered',
  },
  'cards.newSchoolNewYear.name': { en: 'New School, New Year', beanie: 'new school, new year' },
  'cards.newSchoolNewYear.done': {
    en: 'Supplies bought, forms in, first day ready',
    beanie: 'supplies bought, forms in, first day ready',
  },
  'cards.friendsAndScreens.name': { en: 'Friends and Screens', beanie: 'friends and screens' },
  'cards.friendsAndScreens.done': {
    en: 'Playdates planned, screen time rules kept',
    beanie: 'playdates planned, screen time rules kept',
  },
  'cards.nightWakeUps.name': { en: 'Night Wake-ups', beanie: 'night wake-ups' },
  'cards.nightWakeUps.done': {
    en: 'Someone on duty for bad dreams and sick nights',
    beanie: 'someone on duty for bad dreams and sick nights',
  },
  'cards.learningAtHome.name': { en: 'Learning at Home', beanie: 'learning at home' },
  'cards.learningAtHome.done': {
    en: 'Reading together, curiosity fed',
    beanie: 'reading together, curiosity fed',
  },
  'cards.beingThere.name': { en: 'Being There', beanie: 'being there' },
  'cards.beingThere.done': {
    en: 'Someone in the audience for plays, games and assemblies',
    beanie: 'someone in the audience for plays, games and assemblies',
  },
  'cards.doctorAndDentist.name': { en: 'Doctor and Dentist', beanie: 'doctor and dentist' },
  'cards.doctorAndDentist.done': {
    en: 'Checkups booked before anyone is overdue',
    beanie: 'checkups booked before anyone is overdue',
  },
  'cards.medicineCabinet.name': { en: 'Medicine Cabinet', beanie: 'medicine cabinet' },
  'cards.medicineCabinet.done': {
    en: 'Band-aids in, fever medicine stocked, nothing expired',
    beanie: 'band-aids in, fever medicine stocked, nothing expired',
  },
  'cards.ourEmergencyPlan.name': { en: 'Our Emergency Plan', beanie: 'our emergency plan' },
  'cards.ourEmergencyPlan.done': {
    en: 'Everyone knows who to call and where to meet',
    beanie: 'everyone knows who to call and where to meet',
  },
  'cards.healthInsuranceAndClaims.name': {
    en: 'Health Insurance and Claims',
    beanie: 'health insurance and claims',
  },
  'cards.healthInsuranceAndClaims.done': {
    en: 'Claims filed, coverage renewed',
    beanie: 'claims filed, coverage renewed',
  },
  'cards.willsAndLifeInsurance.name': {
    en: 'Wills and Life Insurance',
    beanie: 'wills and life insurance',
  },
  'cards.willsAndLifeInsurance.done': {
    en: 'Up to date, and someone knows where they are',
    beanie: 'up to date, and someone knows where they are',
  },
  'cards.specialNeedsSupport.name': {
    en: "Kid's Special Needs and Mental Health Support",
    beanie: "kid's special needs and mental health support",
  },
  'cards.specialNeedsSupport.done': {
    en: 'Appointments kept, school in the loop, nobody carrying it alone',
    beanie: 'appointments kept, school in the loop, nobody carrying it alone',
  },
  'cards.theBigHolidays.name': { en: 'The Big Holidays', beanie: 'the big holidays' },
  'cards.theBigHolidays.done': {
    en: 'Decorations, food and who is coming, all planned',
    beanie: 'decorations, food and who is coming, all planned',
  },
  'cards.birthdayParties.name': { en: 'Birthday Parties', beanie: 'birthday parties' },
  'cards.birthdayParties.done': {
    en: 'Invites out, cake in, nobody cries',
    beanie: 'invites out, cake in, nobody cries',
  },
  'cards.giftsForOthers.name': { en: 'Gifts for Others', beanie: 'gifts for others' },
  'cards.giftsForOthers.done': {
    en: 'Bought before the party, not on the way',
    beanie: 'bought before the party, not on the way',
  },
  'cards.cardsAndThankYous.name': { en: 'Cards and Thank-yous', beanie: 'cards and thank-yous' },
  'cards.cardsAndThankYous.done': { en: 'Sent within a week', beanie: 'sent within a week' },
  'cards.toothFairyDuty.name': { en: 'Tooth Fairy Duty', beanie: 'tooth fairy duty' },
  'cards.toothFairyDuty.done': {
    en: 'Coins under the pillow before morning',
    beanie: 'coins under the pillow before morning',
  },
  'cards.havingPeopleOver.name': { en: 'Having People Over', beanie: 'having people over' },
  'cards.havingPeopleOver.done': {
    en: 'Invited, fed and nobody forgot the ice',
    beanie: 'invited, fed and nobody forgot the ice',
  },
  'cards.photosAndMemories.name': { en: 'Photos and Memories', beanie: 'photos and memories' },
  'cards.photosAndMemories.done': {
    en: 'Best photos saved in the scrapbook, not lost on a phone',
    beanie: 'best photos saved in the scrapbook, not lost on a phone',
  },
  'cards.weekendPlans.name': { en: 'Weekend Plans', beanie: 'weekend plans' },
  'cards.weekendPlans.done': {
    en: 'Something fun planned most weekends',
    beanie: 'something fun planned most weekends',
  },
  'cards.givingBack.name': { en: 'Giving Back', beanie: 'giving back' },
  'cards.givingBack.done': {
    en: 'A good deed or donation as a family, now and then',
    beanie: 'a good deed or donation as a family, now and then',
  },
  'cards.faithAndTraditions.name': { en: 'Faith and Traditions', beanie: 'faith and traditions' },
  'cards.faithAndTraditions.done': {
    en: 'The traditions that matter to us, kept going',
    beanie: 'the traditions that matter to us, kept going',
  },
  'cards.dateNights.name': { en: 'Date Nights', beanie: 'date nights' },
  'cards.dateNights.done': {
    en: 'One evening a month that is just the two of us',
    beanie: 'one evening a month that is just the two of us',
  },
  'cards.grandparents.name': { en: 'Grandparents', beanie: 'grandparents' },
  'cards.grandparents.done': {
    en: 'Visits planned, video calls on Sundays',
    beanie: 'visits planned, video calls on sundays',
  },
  'cards.keepingUpWithFamily.name': {
    en: 'Keeping Up with Family',
    beanie: 'keeping up with family',
  },
  'cards.keepingUpWithFamily.done': {
    en: "Cousins' birthdays remembered, news passed on",
    beanie: "cousins' birthdays remembered, news passed on",
  },
  'cards.agingParentCare.name': {
    en: 'Aging Parent or In-law Care',
    beanie: 'aging parent or in-law care',
  },
  'cards.agingParentCare.done': {
    en: 'Appointments covered, nobody carrying it alone',
    beanie: 'appointments covered, nobody carrying it alone',
  },
  'cards.tripPacking.name': { en: 'Trip Packing', beanie: 'trip packing' },
  'cards.tripPacking.done': {
    en: 'One bag each, nothing forgotten',
    beanie: 'one bag each, nothing forgotten',
  },
  'cards.planningTrips.name': { en: 'Planning Trips', beanie: 'planning trips' },
  'cards.planningTrips.done': {
    en: 'Booked, planned and in beanies before we go',
    beanie: 'booked, planned and in beanies before we go',
  },
  'cards.passportsAndDocuments.name': {
    en: 'Passports and Documents',
    beanie: 'passports and documents',
  },
  'cards.passportsAndDocuments.done': {
    en: 'Not expired, packed, and in the same place',
    beanie: 'not expired, packed, and in the same place',
  },
  'cards.outingsAndCulture.name': { en: 'Outings and Culture', beanie: 'outings and culture' },
  'cards.outingsAndCulture.done': {
    en: 'Museums, shows and days out, now and then',
    beanie: 'museums, shows and days out, now and then',
  },
  'cards.theYard.name': { en: 'The Yard', beanie: 'the yard' },
  'cards.theYard.done': {
    en: 'Mowed, watered, not a jungle',
    beanie: 'mowed, watered, not a jungle',
  },
  'cards.furnitureAndDecorations.name': {
    en: 'Furniture and Decorations',
    beanie: 'furniture and decorations',
  },
  'cards.furnitureAndDecorations.done': {
    en: 'The house feels like home, and the broken chair gets replaced',
    beanie: 'the house feels like home, and the broken chair gets replaced',
  },
  'cards.theRenovation.name': { en: 'The Renovation', beanie: 'the renovation' },
  'cards.theRenovation.done': {
    en: 'Quotes in, a decision made',
    beanie: 'quotes in, a decision made',
  },
  'cards.moving.name': { en: 'Moving', beanie: 'moving' },
  'cards.moving.done': {
    en: 'Boxes packed, address changed, nothing left behind',
    beanie: 'boxes packed, address changed, nothing left behind',
  },
  'cards.bikes.name': { en: 'Bikes', beanie: 'bikes' },
  'cards.bikes.done': { en: 'Tires pumped, helmets found', beanie: 'tires pumped, helmets found' },
  'cards.thePool.name': { en: 'The Pool', beanie: 'the pool' },
  'cards.thePool.done': { en: 'Clear water, cover on', beanie: 'clear water, cover on' },
  'cards.campingGear.name': { en: 'Camping Gear', beanie: 'camping gear' },
  'cards.campingGear.done': {
    en: 'Tent dry, nothing moldy in the garage',
    beanie: 'tent dry, nothing moldy in the garage',
  },
  'cards.vegetablePatch.name': { en: 'The Vegetable Patch', beanie: 'the vegetable patch' },
  'cards.vegetablePatch.done': {
    en: 'Rows weeded, beans picked',
    beanie: 'rows weeded, beans picked',
  },
  'cards.theFireplace.name': { en: 'The Fireplace', beanie: 'the fireplace' },
  'cards.theFireplace.done': {
    en: 'Chimney swept once a year, logs in',
    beanie: 'chimney swept once a year, logs in',
  },
  'cards.timeToMyself.name': { en: 'Time to Myself', beanie: 'time to myself' },
  'cards.timeToMyself.done': {
    en: 'A few hours a week that are only mine',
    beanie: 'a few hours a week that are only mine',
  },
  'cards.movingMyBody.name': { en: 'Moving My Body', beanie: 'moving my body' },
  'cards.movingMyBody.done': {
    en: 'Something sweaty, three times a week',
    beanie: 'something sweaty, three times a week',
  },
  'cards.seeingMyFriends.name': { en: 'Seeing My Friends', beanie: 'seeing my friends' },
  'cards.seeingMyFriends.done': {
    en: 'A catch-up with friends at least once a month',
    beanie: 'a catch-up with friends at least once a month',
  },
  // ── Home-screen widgets (#130, ADR-042). Pre-rendered into the widget snapshot by
  //    `utils/widgetSnapshot.ts`; native only paints them. Sentence fragments, so lowercase
  //    `en` as in the mockup. `widget.asOf` and `widget.publishFailed*` are on the
  //    important-surface floor (uiStrings.test.ts): real nouns in beanie mode. ──
  'widget.asOf': { en: 'as of {time}', beanie: 'as of {time}' },
  'widget.later': { en: 'later ›', beanie: 'later ›' },
  'widget.next': { en: 'next', beanie: 'next' },
  'widget.childsDay': { en: "{name}'s day", beanie: "{name}'s day" },
  'widget.nothingOnToday': { en: 'nothing on today,', beanie: 'nothing on today,' },
  'widget.enjoy': { en: 'enjoy', beanie: 'enjoy' },
  'widget.thingsOnToday.none': { en: 'nothing on today', beanie: 'nothing on today' },
  'widget.thingsOnToday.one': { en: '{n} thing on today', beanie: '{n} thing on today' },
  'widget.thingsOnToday.other': { en: '{n} things on today', beanie: '{n} things on today' },
  'widget.dueToday.one': { en: '{n} due today', beanie: '{n} due today' },
  'widget.dueToday.other': { en: '{n} due today', beanie: '{n} due today' },
  'widget.tonight': {
    en: 'tonight: {meal}, {name} cooks',
    beanie: 'tonight: {meal}, {name} cooks',
  },
  'widget.tonightYouCook': { en: 'tonight: {meal}, you cook', beanie: 'tonight: {meal}, you cook' },
  'widget.tonightNoCook': { en: 'tonight: {meal}', beanie: 'tonight: {meal}' },
  'widget.handoff.drives': { en: '{title}, {name} drives', beanie: '{title}, {name} drives' },
  'widget.handoff.dropoffPickup': {
    en: '{dropoff} drops off, {pickup} picks up {time}',
    beanie: '{dropoff} drops off, {pickup} picks up {time}',
  },
  'widget.handoff.dropoffPickupNoTime': {
    en: '{dropoff} drops off, {pickup} picks up',
    beanie: '{dropoff} drops off, {pickup} picks up',
  },
  'widget.handoff.dropoffOnly': { en: '{name} drops off', beanie: '{name} drops off' },
  'widget.handoff.pickupOnly': { en: '{name} picks up {time}', beanie: '{name} picks up {time}' },
  'widget.handoff.pickupOnlyNoTime': { en: '{name} picks up', beanie: '{name} picks up' },
  'widget.pickup': { en: 'pick-up {time}, {name}', beanie: 'pick-up {time}, {name}' },
  'widget.pickupNoName': { en: 'pick-up {time}', beanie: 'pick-up {time}' },
  'widget.dueBy': { en: 'by {time}', beanie: 'by {time}' },
  'widget.tomorrow': { en: 'tomorrow', beanie: 'tomorrow' },
  'widget.more': { en: '{n} more', beanie: '{n} more' },
  'widget.tasks': { en: 'to-dos', beanie: 'to-dos' },
  'widget.tasksAndLists': { en: 'to-dos and lists', beanie: 'to-dos and lists' },
  'widget.taskOverdue': { en: 'overdue', beanie: 'overdue' },
  // To-dos focus (2026-11-11): group headings, the footer link, the empty state, the extras heading.
  'widget.group.today': { en: 'due today', beanie: 'due today' },
  'widget.group.comingUp': { en: 'coming up', beanie: 'coming up' },
  'widget.allTodos': { en: 'all to-dos ›', beanie: 'all to-dos ›' },
  'widget.todosAllClear': { en: 'all clear,', beanie: 'all clear,' },
  'widget.nextUp': { en: 'next up', beanie: 'next up' },
  'widget.taskToday': { en: 'today', beanie: 'today' },
  'widget.listRemaining': { en: '{list}, {n} left', beanie: '{list}, {n} left' },
  'widget.tripRow': { en: '{name} · {status}', beanie: '{name} · {status}' },
  'widget.tripStarts': { en: 'starts', beanie: 'starts' },
  'widget.tripDay': { en: 'day {n} of {total}', beanie: 'day {n} of {total}' },
  'widget.tripOnNow': { en: 'on now', beanie: 'on now' },
  'widget.birthdayTurns': { en: '{name} turns {age}', beanie: '{name} turns {age}' },
  'widget.birthdayOf': { en: "{name}'s birthday", beanie: "{name}'s birthday" },
  // v3 (#134): the weather line and the lock-screen circle's words.
  'widget.weatherAsOf': { en: 'as of {time}', beanie: 'as of {time}' },
  'widget.weatherRange': { en: '{high} / {low}', beanie: '{high} / {low}' },
  'widget.circleLeft': { en: 'left', beanie: 'left' },
  'widget.circleAllDone': { en: 'all done', beanie: 'all done' },
  'widget.circleAllClear': { en: 'all clear', beanie: 'all clear' },
  'widget.circleToDo': { en: 'to do', beanie: 'to do' },
  'widget.publishFailed': {
    en: "Home-screen widget didn't update",
    beanie: "home-screen widget didn't update",
  },
  'widget.publishFailedHelp': {
    en: 'Your widget may show old plans. Open beanies again later, and if it keeps happening, remove and re-add the widget.',
    beanie:
      'your widget may show old plans. open beanies again later, and if it keeps happening, remove and re-add the widget.',
  },
  // ── Weather (#134, ADR-043): the Region & Holidays Weather group, the beanie wall card and
  //    night screen, the Nook caption and desktop pill. `weather.unavailable*` and
  //    `weather.search.failed` are on the important-surface floor (uiStrings.test.ts). Age and
  //    caption lines are whole sentences per case, never spliced from fragments. ──
  'weather.title': { en: 'Weather', beanie: 'weather' },
  'settings.weather.show': { en: 'Show Weather', beanie: 'show weather' },
  'settings.weather.showHintOn': {
    en: 'On the beanie wall, the Nook and phone widgets, for the whole family.',
    beanie: 'on the beanie wall, the nook and phone widgets, for the whole family.',
  },
  'settings.weather.showHintOff': {
    en: 'Off for the whole family. No weather is looked up.',
    beanie: 'off for the whole family. no weather is looked up.',
  },
  'settings.weather.homeTown': { en: 'Home Town', beanie: 'home town' },
  'settings.weather.homeTownPlaceholder': { en: 'City or ZIP code', beanie: 'city or zip code' },
  'settings.weather.homeTownHint': {
    en: "Your home town is only used to look up the weather for the wall, the Nook and your widgets. beanies.family never reads your device's location.",
    beanie:
      "your home town is only used to look up the weather for the wall, the nook and your widgets. beanies.family never reads your device's location.",
  },
  'settings.weather.homeTownHintPlaces': {
    en: "Your home town is used to look up the weather for the wall, the Nook and your widgets, and as a rough hint for address suggestions. beanies.family never reads your device's location.",
    beanie:
      "your home town is used to look up the weather for the wall, the nook and your widgets, and as a rough hint for address suggestions. beanies.family never reads your device's location.",
  },
  'settings.addressSuggestions.title': { en: 'Address Suggestions', beanie: 'address suggestions' },
  'settings.addressSuggestions.hint': {
    en: 'Suggest places from Google Maps as you type a location. What you type in a location field is sent to Google to find matches.',
    beanie:
      'suggest places from google maps as you type a location. what you type in a location field is sent to google to find matches.',
  },
  'settings.weather.notFound': {
    en: 'No town called "{query}". Check the spelling, or try a ZIP code or a bigger town nearby.',
    beanie:
      'no town called "{query}". check the spelling, or try a zip code or a bigger town nearby.',
  },
  'settings.weather.preview': { en: '{condition} right now', beanie: '{condition} right now' },
  'settings.weather.unit': { en: 'Temperature', beanie: 'temperature' },
  'settings.weather.unitHint': {
    en: '°F is the default for the United States, °C everywhere else.',
    beanie: '°F is the default for the united states, °C everywhere else.',
  },
  'weather.search.failed': {
    en: "We couldn't look that up just now. Check your connection and try again.",
    beanie: "we couldn't look that up just now. check your connection and try again.",
  },
  'weather.unavailable': {
    en: "Weather is unavailable right now. We'll keep trying.",
    beanie: "weather is unavailable right now. we'll keep trying.",
  },
  'weather.unavailableShort': { en: 'Weather unavailable', beanie: 'weather unavailable' },
  'wall.weather.size': { en: 'Size on This Wall', beanie: 'size on this wall' },
  'wall.weather.large': { en: 'Large', beanie: 'large' },
  'wall.weather.largeHint': {
    en: 'Now, plus the next 3 days. The default.',
    beanie: 'now, plus the next 3 days. the default.',
  },
  'wall.weather.small': { en: 'Small', beanie: 'small' },
  'wall.weather.smallHint': { en: 'The weather right now.', beanie: 'the weather right now.' },
  'wall.weather.off': { en: 'Off', beanie: 'off' },
  'wall.weather.offHint': {
    en: 'No weather on this wall or its night screen.',
    beanie: 'no weather on this wall or its night screen.',
  },
  'wall.weather.sizeHint': {
    en: 'The night screen always shows the three days unless this is Off. The home town and °F or °C are set for the whole family in Region & Holidays.',
    beanie:
      'the night screen always shows the three days unless this is off. the home town and °F or °C are set for the whole family in region & holidays.',
  },
  'weather.nudge': {
    en: 'Set your home town in Settings to see the weather here',
    beanie: 'set your home town in settings to see the weather here',
  },
  'weather.nudgeShort': {
    en: 'Set your home town in Settings',
    beanie: 'set your home town in settings',
  },
  'weather.nudgeStrip': { en: 'Set your home town', beanie: 'set your home town' },
  'weather.nudgeNook': { en: 'Weather: {link}', beanie: 'weather: {link}' },
  'weather.nudgeNookLink': { en: 'set your home town', beanie: 'set your home town' },
  'weather.highLow': { en: 'H {high} L {low}', beanie: 'h {high} l {low}' },
  'weather.todayHighLow': { en: 'Today H {high} L {low}', beanie: 'today h {high} l {low}' },
  'weather.night.nowLine': {
    en: '{condition}, low {temp} tonight',
    beanie: '{condition}, low {temp} tonight',
  },
  'weather.asOf': { en: 'As of {ago}', beanie: 'as of {ago}' },
  'weather.asOfShort': { en: '{ago}', beanie: '{ago}' },
  'weather.asOfTime': { en: 'As of {time}', beanie: 'as of {time}' },
  'weather.asOfYesterday': { en: 'As of yesterday, {time}', beanie: 'as of yesterday, {time}' },
  'weather.asOfDayTime': { en: 'As of {day}, {time}', beanie: 'as of {day}, {time}' },
  'weather.offlineAsOf': { en: 'Offline, as of {time}', beanie: 'offline, as of {time}' },
  'weather.offlineShort': { en: 'offline', beanie: 'offline' },
  'weather.condition.sunny': { en: 'Sunny', beanie: 'sunny' },
  'weather.condition.partly': { en: 'Partly cloudy', beanie: 'partly cloudy' },
  'weather.condition.cloudy': { en: 'Cloudy', beanie: 'cloudy' },
  'weather.condition.rain': { en: 'Rain', beanie: 'rain' },
  'weather.condition.thunder': { en: 'Thunderstorms', beanie: 'thunderstorms' },
  'weather.condition.snow': { en: 'Snow', beanie: 'snow' },
  'weather.condition.fog': { en: 'Fog', beanie: 'fog' },
  'weather.condition.night': { en: 'Clear', beanie: 'clear' },
  'weather.condition.nightPartly': { en: 'Partly cloudy', beanie: 'partly cloudy' },
  // The Nook phone caption: one whole sentence per glyph (`nook.weatherCaption.<glyph>`), so a
  // translation can place {temp} and {date} in its own order. {date} is `formatUiDate` output
  // and keeps its capitals in beanie mode.
  'nook.weatherCaption.sunny': {
    en: "It's a sunny {temp} {date}",
    beanie: "it's a sunny {temp} {date}",
  },
  'nook.weatherCaption.partly': {
    en: "It's a partly cloudy {temp} {date}",
    beanie: "it's a partly cloudy {temp} {date}",
  },
  'nook.weatherCaption.cloudy': {
    en: "It's a cloudy {temp} {date}",
    beanie: "it's a cloudy {temp} {date}",
  },
  'nook.weatherCaption.rain': {
    en: "It's a rainy {temp} {date}",
    beanie: "it's a rainy {temp} {date}",
  },
  'nook.weatherCaption.thunder': {
    en: "It's a stormy {temp} {date}",
    beanie: "it's a stormy {temp} {date}",
  },
  'nook.weatherCaption.snow': {
    en: "It's a snowy {temp} {date}",
    beanie: "it's a snowy {temp} {date}",
  },
  'nook.weatherCaption.fog': {
    en: "It's a foggy {temp} {date}",
    beanie: "it's a foggy {temp} {date}",
  },
  'nook.weatherCaption.night': {
    en: "It's a clear {temp} night on {date}",
    beanie: "it's a clear {temp} night on {date}",
  },
  'nook.weatherCaption.nightPartly': {
    en: "It's a partly cloudy {temp} night on {date}",
    beanie: "it's a partly cloudy {temp} night on {date}",
  },
  'nook.todayCaptionPlain': { en: "It's {date}", beanie: "it's {date}" },
  // Live flight checks (#143). Changes to a booked plan are an important surface: the beanie
  // values keep the real nouns (flight, plan, airline). Built by utils/flightStatus/copy.ts.
  'flightChecks.terminal': { en: 'Terminal {terminal}', beanie: 'terminal {terminal}' },
  'flightChecks.place': { en: '{code} {terminal}', beanie: '{code} {terminal}' },
  'flightChecks.theAirline': { en: 'the airline', beanie: 'the airline' },
  'flightChecks.change.leaves': {
    en: '{flight} now leaves at {time}.',
    beanie: '{flight} now leaves at {time}.',
  },
  'flightChecks.change.leavesTerminal': {
    en: '{flight} now leaves at {time} from {terminal}.',
    beanie: '{flight} now leaves at {time} from {terminal}.',
  },
  'flightChecks.change.leavesOn': {
    en: '{flight} now leaves on {date} at {time}.',
    beanie: '{flight} now leaves on {date} at {time}.',
  },
  'flightChecks.change.leavesOnTerminal': {
    en: '{flight} now leaves on {date} at {time} from {terminal}.',
    beanie: '{flight} now leaves on {date} at {time} from {terminal}.',
  },
  'flightChecks.change.leavesFrom': {
    en: '{flight} now leaves from {terminal}.',
    beanie: '{flight} now leaves from {terminal}.',
  },
  'flightChecks.change.lands': {
    en: '{flight} now lands at {time}.',
    beanie: '{flight} now lands at {time}.',
  },
  'flightChecks.change.landsOn': {
    en: '{flight} now lands on {date} at {time}.',
    beanie: '{flight} now lands on {date} at {time}.',
  },
  'flightChecks.change.arrivesTerminal': {
    en: '{flight} now arrives at {terminal}.',
    beanie: '{flight} now arrives at {terminal}.',
  },
  'flightChecks.change.arrivalTerminalMoved': {
    en: "{flight}'s arrival terminal changed.",
    beanie: "{flight}'s arrival terminal changed.",
  },
  'flightChecks.change.updated': {
    en: 'Your plan has been updated.',
    beanie: 'your plan has been updated.',
  },
  'flightChecks.cancel.airline': {
    en: '{airline} cancelled {flight} on {date}. This flight is now pending.',
    beanie: '{airline} cancelled {flight} on {date}. this flight is now pending.',
  },
  'flightChecks.cancel.noAirline': {
    en: '{flight} on {date} was cancelled. This flight is now pending.',
    beanie: '{flight} on {date} was cancelled. this flight is now pending.',
  },
  'flightChecks.was.time': { en: 'Was {time}', beanie: 'was {time}' },
  'flightChecks.was.timeTerminal': {
    en: 'Was {time} from {terminal}',
    beanie: 'was {time} from {terminal}',
  },
  'flightChecks.was.terminal': { en: 'Was from {terminal}', beanie: 'was from {terminal}' },
  'flightChecks.was.date': { en: 'Was {date}', beanie: 'was {date}' },
  'flightChecks.was.dateTime': { en: 'Was {date} at {time}', beanie: 'was {date} at {time}' },
  'flightChecks.was.dateTimeTerminal': {
    en: 'Was {date} at {time} from {terminal}',
    beanie: 'was {date} at {time} from {terminal}',
  },
  'flightChecks.was.landing': { en: 'Was landing at {time}', beanie: 'was landing at {time}' },
  'flightChecks.was.landingOn': { en: 'Was landing on {date}', beanie: 'was landing on {date}' },
  'flightChecks.was.arrivalTerminal': {
    en: 'Was arriving at {terminal}',
    beanie: 'was arriving at {terminal}',
  },
  'flightChecks.was.andArrivalTerminal': {
    en: '{was}, arriving at {terminal}',
    beanie: '{was}, arriving at {terminal}',
  },
  'flightChecks.note.was': {
    en: 'Changed on {date}: {was}',
    beanie: 'changed on {date}: {was}',
  },
  'flightChecks.note.filled': {
    en: '{what} added from {airline}, {date}',
    beanie: '{what} added from {airline}, {date}',
  },
  'flightChecks.note.cancelled': {
    en: 'Cancelled by {airline}, {date}',
    beanie: 'cancelled by {airline}, {date}',
  },
  'flightChecks.field.departureDate': {
    en: 'Departure date {value}',
    beanie: 'departure date {value}',
  },
  'flightChecks.field.departureTime': {
    en: 'Departure time {value}',
    beanie: 'departure time {value}',
  },
  'flightChecks.field.arrivalDate': { en: 'Arrival date {value}', beanie: 'arrival date {value}' },
  'flightChecks.field.arrivalTime': { en: 'Arrival time {value}', beanie: 'arrival time {value}' },
  'flightChecks.field.terminal': { en: 'Departure {value}', beanie: 'departure {value}' },
  'flightChecks.field.arrivalTerminal': { en: 'Arrival {value}', beanie: 'arrival {value}' },
  'flightChecks.notice.changedBy': {
    en: '{was}. Changed by {airline} · checked {ago}.',
    beanie: '{was}. changed by {airline} · checked {ago}.',
  },
  'flightChecks.ago.justNow': { en: 'just now', beanie: 'just now' },
  'flightChecks.ago.minutes': { en: '{n} min ago', beanie: '{n} min ago' },
  'flightChecks.ago.hours': { en: '{n} h ago', beanie: '{n} h ago' },
  'flightChecks.ago.days': { en: '{n} d ago', beanie: '{n} d ago' },
  'flightChecks.checked': { en: 'Checked {ago}', beanie: 'checked {ago}' },
  'flightChecks.row.everyoneFlies': {
    en: 'Everyone flies at {time} today',
    beanie: 'everyone flies at {time} today',
  },
  'flightChecks.row.flies.one': {
    en: '{names} flies at {time} today',
    beanie: '{names} flies at {time} today',
  },
  'flightChecks.row.flies.other': {
    en: '{names} fly at {time} today',
    beanie: '{names} fly at {time} today',
  },
  'flightChecks.row.everyoneLeaves': {
    en: 'Everyone leaves at {time} today',
    beanie: 'everyone leaves at {time} today',
  },
  'flightChecks.row.leaves.one': {
    en: '{names} leaves at {time} today',
    beanie: '{names} leaves at {time} today',
  },
  'flightChecks.row.leaves.other': {
    en: '{names} leave at {time} today',
    beanie: '{names} leave at {time} today',
  },
  'flightChecks.row.lands.one': {
    en: '{names} lands at {time}',
    beanie: '{names} lands at {time}',
  },
  'flightChecks.row.lands.other': {
    en: '{names} land at {time}',
    beanie: '{names} land at {time}',
  },
  'flightChecks.row.landsTonight.one': {
    en: '{names} lands tonight at {time}',
    beanie: '{names} lands tonight at {time}',
  },
  'flightChecks.row.landsTonight.other': {
    en: '{names} land tonight at {time}',
    beanie: '{names} land tonight at {time}',
  },
  'flightChecks.row.scheduledToLand.one': {
    en: '{names} is scheduled to land at {time}',
    beanie: '{names} is scheduled to land at {time}',
  },
  'flightChecks.row.scheduledToLand.other': {
    en: '{names} are scheduled to land at {time}',
    beanie: '{names} are scheduled to land at {time}',
  },
  'flightChecks.row.scheduled': { en: 'Scheduled {time}', beanie: 'scheduled {time}' },
  'flightChecks.chip.checksFrom': { en: 'Checks from {date}', beanie: 'checks from {date}' },
  'flightChecks.chip.checking': { en: 'Checking…', beanie: 'checking…' },
  'flightChecks.chip.unavailable': { en: "Couldn't check", beanie: "couldn't check" },
  'flightChecks.chip.noMatch': {
    en: "Couldn't match this flight",
    beanie: "couldn't match this flight",
  },
  'flightChecks.chip.notLive': { en: 'Not checked live', beanie: 'not checked live' },
  'flightChecks.chip.conflict': { en: 'Conflict', beanie: 'conflict' },
  'flightChecks.chip.changed': { en: 'Changed', beanie: 'changed' },
  'flightChecks.chip.cancelled': { en: 'Cancelled', beanie: 'cancelled' },
  'flightChecks.chip.mayBeCancelled': { en: 'May be cancelled', beanie: 'may be cancelled' },
  'flightChecks.chip.diverted': { en: 'Diverted', beanie: 'diverted' },
  'flightChecks.action.putBack': { en: 'Put it back', beanie: 'put it back' },
  'flightChecks.action.useAirline': {
    en: 'Update with airline data',
    beanie: 'update with airline data',
  },
  'flightChecks.action.gotIt': { en: 'Got it', beanie: 'got it' },
  'flightChecks.chip.showNotice': { en: 'Show what changed', beanie: 'show what changed' },
  // Live flight checks on the trip timeline (#143, Commit 3). An important surface like
  // `flightChecks.`: the beanie values keep the real nouns (flight, plan, airline, booking).
  'travel.live.conflictSentence': {
    en: 'Your plan says {mine}. {airline} says {theirs}.',
    beanie: 'your plan says {mine}. {airline} says {theirs}.',
  },
  'travel.live.phrase.fromTerminal': { en: 'from {terminal}', beanie: 'from {terminal}' },
  'travel.live.phrase.arrivingAt': {
    en: 'arriving at {terminal}',
    beanie: 'arriving at {terminal}',
  },
  'travel.live.phrase.onDate': { en: 'on {date}', beanie: 'on {date}' },
  'travel.live.phrase.landingAt': { en: 'landing at {time}', beanie: 'landing at {time}' },
  'travel.live.phrase.landingOn': { en: 'landing on {date}', beanie: 'landing on {date}' },
  'travel.live.phrase.landingOnAt': {
    en: 'landing on {date} at {time}',
    beanie: 'landing on {date} at {time}',
  },
  'travel.live.conflictCancelled': {
    en: '{airline} lists {flight} as cancelled. Your plan still has it booked.',
    beanie: '{airline} lists {flight} as cancelled. your plan still has it booked.',
  },
  'travel.live.notSet': { en: 'not set', beanie: 'not set' },
  'travel.live.bookingStillHere': {
    en: 'Your booking {ref} is still here for when you call.',
    beanie: 'your booking {ref} is still here for when you call.',
  },
  'travel.live.notWrittenYet': {
    en: "Your plan hasn't been updated on this device yet.",
    beanie: "your plan hasn't been updated on this device yet.",
  },
  'travel.live.notLiveFoot.train': {
    en: "Trains are not checked live. You'll still get your reminder before departure.",
    beanie: "trains are not checked live. you'll still get your reminder before departure.",
  },
  'travel.live.notLiveFoot.ferry': {
    en: "Ferries are not checked live. You'll still get your reminder before departure.",
    beanie: "ferries are not checked live. you'll still get your reminder before departure.",
  },
  'travel.live.notLiveFoot.cruise': {
    en: "Cruises are not checked live. You'll still get your reminder before departure.",
    beanie: "cruises are not checked live. you'll still get your reminder before departure.",
  },
  'travel.live.notLiveFoot.bus': {
    en: 'Buses are not checked live.',
    beanie: 'buses are not checked live.',
  },
  'travel.live.pill': { en: 'Live', beanie: 'live' },
  'travel.live.pillConfirmed': {
    en: 'Confirmed with the airline',
    beanie: 'confirmed with the airline',
  },
  'travel.live.pillConflict': {
    en: 'Your plan and the airline disagree',
    beanie: 'your plan and the airline disagree',
  },
  'travel.live.pillChanged': {
    en: 'The airline changed this',
    beanie: 'the airline changed this',
  },
  'travel.live.row.gate': { en: 'Gate', beanie: 'gate' },
  'travel.live.row.desk': { en: 'Check-in', beanie: 'check-in' },
  'travel.live.row.belt': { en: 'Bag Belt', beanie: 'bag belt' },
  'travel.live.row.estDeparts': { en: 'Est. Departs', beanie: 'est. departs' },
  'travel.live.row.estArrives': { en: 'Est. Arrives', beanie: 'est. arrives' },
  'travel.live.railTitle': { en: 'Live Checks', beanie: 'live checks' },
  'travel.live.railLastCheck': { en: 'Last Check', beanie: 'last check' },
  'travel.live.railNote': {
    en: 'Flights are checked when you open beanies and every few hours on the day. Trains, stays and cars are not checked live.',
    beanie:
      'flights are checked when you open beanies and every few hours on the day. trains, stays and cars are not checked live.',
  },
  'travel.flightTrack.ariaLabel': {
    en: 'Track {flight} live on FlightAware (opens in a new tab)',
    beanie: 'track {flight} live on flightaware (opens in a new tab)',
  },
  'travel.live.hint.landsAfterCheckIn': {
    en: 'Now lands after the {title} check-in day.',
    beanie: 'now lands after the {title} check-in day.',
  },
  'travel.live.hint.checkInBeforeLanding': {
    en: '{title} now lands after this check-in day.',
    beanie: '{title} now lands after this check-in day.',
  },
  'travel.live.hint.landsAfterConnection': {
    en: 'Now lands after {title} leaves.',
    beanie: 'now lands after {title} leaves.',
  },
  'travel.live.hint.connectionBeforeLanding': {
    en: '{title} now lands after this leaves.',
    beanie: '{title} now lands after this leaves.',
  },
  'travel.live.toast.notChecked.title': { en: 'Not Checked Yet', beanie: 'not checked yet' },
  'travel.live.toast.notChecked.message': {
    en: "beanies hasn't heard from the airline on this device yet. Try again in a few minutes.",
    beanie: "beanies hasn't heard from the airline on this device yet. try again in a few minutes.",
  },
  'travel.live.toast.updated.title': {
    en: 'Updated With Airline Data',
    beanie: 'updated with airline data',
  },
  'travel.live.toast.updated.message': {
    en: 'Your plan now matches the airline.',
    beanie: 'your plan now matches the airline.',
  },
  'travel.live.checkNow': { en: 'Check Now', beanie: 'check now' },
  'travel.live.checking': { en: 'Checking...', beanie: 'checking...' },
  'travel.live.toast.fresh.title': { en: 'Already Up to Date', beanie: 'already up to date' },
  'travel.live.toast.fresh.message': {
    en: 'These flights were checked in the last few minutes.',
    beanie: 'these flights were checked in the last few minutes.',
  },
  'travel.live.toast.notDue.title': {
    en: 'Nothing to Check Right Now',
    beanie: 'nothing to check right now',
  },
  'travel.live.toast.notDue.message': {
    en: 'Flights are checked from three days before they leave, while this device is online.',
    beanie: 'flights are checked from three days before they leave, while this device is online.',
  },
  // The choreboard (#146): refusals and errors (real nouns in beanie mode), starter sets.
  'choreboard.error.notAdult': {
    en: 'Only grown-ups can change chores',
    beanie: 'only grown-ups can change chores',
  },
  'choreboard.error.notYours': {
    en: 'You can only tick your own chores',
    beanie: 'you can only tick your own chores',
  },
  'choreboard.error.notAssigned': {
    en: "This chore isn't on their list",
    beanie: "this chore isn't on their list",
  },
  'choreboard.error.notToday': {
    en: "This chore isn't on for today",
    beanie: "this chore isn't on for today",
  },
  'choreboard.error.notFound': {
    en: 'This chore was removed',
    beanie: 'this chore was removed',
  },
  'choreboard.error.badHours': {
    en: 'Morning must start before Afternoon, and Afternoon before Evening',
    beanie: 'morning must start before afternoon, and afternoon before evening',
  },
  'choreboard.error.exists': {
    en: 'That chore is already saved',
    beanie: 'that chore is already saved',
  },
  'choreboard.error.invalid': {
    en: 'A chore needs a title and at least one person',
    beanie: 'a chore needs a title and at least one person',
  },
  'choreboard.starterSet.schoolMorning': {
    en: 'School Morning',
    beanie: 'school morning',
  },
  'choreboard.starterSet.bedtime': {
    en: 'Bedtime',
    beanie: 'bedtime',
  },
  'choreboard.starterSet.petCare': {
    en: 'Pet Care',
    beanie: 'pet care',
  },
  'choreboard.starterSet.tidyUp': {
    en: 'Tidy-Up',
    beanie: 'tidy-up',
  },
  'choreboard.starterChore.makeBed': {
    en: 'Make your bed',
    beanie: 'make your bed',
  },
  'choreboard.starterChore.getDressed': {
    en: 'Get dressed',
    beanie: 'get dressed',
  },
  'choreboard.starterChore.brushTeeth': {
    en: 'Brush teeth',
    beanie: 'brush teeth',
  },
  'choreboard.starterChore.eatBreakfast': {
    en: 'Eat breakfast',
    beanie: 'eat breakfast',
  },
  'choreboard.starterChore.packBag': {
    en: 'Pack your school bag',
    beanie: 'pack your school bag',
  },
  'choreboard.starterChore.shoesOn': {
    en: 'Put on shoes',
    beanie: 'put on shoes',
  },
  'choreboard.starterChore.bath': {
    en: 'Bath or shower',
    beanie: 'bath or shower',
  },
  'choreboard.starterChore.pajamas': {
    en: 'Put on pajamas',
    beanie: 'put on pajamas',
  },
  'choreboard.starterChore.clothesTomorrow': {
    en: 'Pick out clothes for tomorrow',
    beanie: 'pick out clothes for tomorrow',
  },
  'choreboard.starterChore.readBook': {
    en: 'Read a book',
    beanie: 'read a book',
  },
  'choreboard.starterChore.feedPetBreakfast': {
    en: 'Feed the pet breakfast',
    beanie: 'feed the pet breakfast',
  },
  'choreboard.starterChore.freshWater': {
    en: 'Fresh water for the pet',
    beanie: 'fresh water for the pet',
  },
  'choreboard.starterChore.walkDog': {
    en: 'Walk the dog',
    beanie: 'walk the dog',
  },
  'choreboard.starterChore.feedPetDinner': {
    en: 'Feed the pet dinner',
    beanie: 'feed the pet dinner',
  },
  'choreboard.starterChore.brushPet': {
    en: 'Brush the pet',
    beanie: 'brush the pet',
  },
  'choreboard.starterChore.toysAway': {
    en: 'Put toys away',
    beanie: 'put toys away',
  },
  'choreboard.starterChore.clothesHamper': {
    en: 'Clothes in the hamper',
    beanie: 'clothes in the hamper',
  },
  'choreboard.starterChore.clearPlate': {
    en: 'Clear your plate',
    beanie: 'clear your plate',
  },
  'choreboard.starterChore.tidyRoom': {
    en: 'Tidy your room',
    beanie: 'tidy your room',
  },
  'choreboard.starterChore.takeOutTrash': {
    en: 'Take out the trash',
    beanie: 'take out the trash',
  },
  // The choreboard (#146), package 2: the page, its components, nav and quick-add.
  'nav.choreboard': {
    en: 'The Choreboard',
    beanie: 'the choreboard',
  },
  'mobileNav.hint.choreboard': {
    en: "kids' chores by time of day",
    beanie: "who's doing what today",
  },
  'quickAdd.chore.label': {
    en: 'Chore',
    beanie: 'chore',
  },
  'quickAdd.chore.hint': {
    en: 'Add a chore to the choreboard',
    beanie: 'add a chore to the choreboard',
  },
  'choreboard.welcomeSubtitle': {
    en: "Who's doing what today?",
    beanie: "who's doing what today? 🌱",
  },
  'choreboard.hours': {
    en: 'Hours',
    beanie: 'hours',
  },
  'choreboard.addChores': {
    en: 'Add Chores',
    beanie: 'add chores',
  },
  'choreboard.add.sets': {
    en: 'Add a Set of Chores',
    beanie: 'add a set of chores',
  },
  'choreboard.add.previewClose': {
    en: 'Close the preview',
    beanie: 'close the preview',
  },
  'choreboard.add.previewDup': {
    en: 'Already in your list',
    beanie: 'already in your list',
  },
  'choreboard.add.previewAdd.one': {
    en: 'Add 1 to List',
    beanie: 'add 1 to list',
  },
  'choreboard.add.previewAdd.other': {
    en: 'Add {count} to List',
    beanie: 'add {count} to list',
  },
  'choreboard.add.previewRemove': {
    en: 'Remove from List',
    beanie: 'remove from list',
  },
  'choreboard.add.list': {
    en: 'Chores to Add',
    beanie: 'chores to add',
  },
  'choreboard.add.clear': {
    en: 'Clear List',
    beanie: 'clear list',
  },
  'choreboard.add.hint': {
    en: 'Pick a set above, or add your own.',
    beanie: 'pick a set above, or add your own.',
  },
  'choreboard.add.timeAria': {
    en: 'Time of day for {chore}: {block}. Change it.',
    beanie: 'time of day for {chore}: {block}. change it.',
  },
  'choreboard.block.morning': {
    en: 'Morning',
    beanie: 'morning',
  },
  'choreboard.block.afternoon': {
    en: 'Afternoon',
    beanie: 'afternoon',
  },
  'choreboard.block.evening': {
    en: 'Evening',
    beanie: 'evening',
  },
  'choreboard.block.anytime': {
    en: 'Anytime',
    beanie: 'anytime',
  },
  'choreboard.now.pill': {
    en: '{block} now',
    beanie: '{block} now',
  },
  'choreboard.now.until': {
    en: 'until {time}',
    beanie: 'until {time}',
  },
  'choreboard.now.tag': {
    en: 'Now',
    beanie: 'now',
  },
  'choreboard.block.from': {
    en: 'from {time}',
    beanie: 'from {time}',
  },
  'choreboard.block.anytimeHint': {
    en: 'whenever you like',
    beanie: 'whenever you like',
  },
  'choreboard.block.count': {
    en: '{done} of {total}',
    beanie: '{done} of {total}',
  },
  'choreboard.block.toGo': {
    en: '{count} to go',
    beanie: '{count} to go',
  },
  'choreboard.block.chores.one': {
    en: '{count} chore',
    beanie: '{count} chore',
  },
  'choreboard.block.chores.other': {
    en: '{count} chores',
    beanie: '{count} chores',
  },
  'choreboard.block.allDone': {
    en: 'All Done',
    beanie: 'all done',
  },
  'choreboard.block.expand': {
    en: 'Show {block} chores',
    beanie: 'show {block} chores',
  },
  'choreboard.block.collapse': {
    en: 'Hide {block} chores',
    beanie: 'hide {block} chores',
  },
  'choreboard.block.showChores': {
    en: 'Show Chores',
    beanie: 'show chores',
  },
  'choreboard.block.hideChores': {
    en: 'Hide Chores',
    beanie: 'hide chores',
  },
  'choreboard.done.title': {
    en: '{block}, all done!',
    beanie: '{block}, all done!',
  },
  'choreboard.done.body.one': {
    en: '{count} star. Nice work, {name}.',
    beanie: '{count} star. nice work, {name}.',
  },
  'choreboard.done.body.other': {
    en: '{count} stars. Nice work, {name}.',
    beanie: '{count} stars. nice work, {name}.',
  },
  'choreboard.done.imageAlt': {
    en: 'The beanies cheering',
    beanie: 'the beanies cheering',
  },
  // The all-done celebration's praise line (#146), one of six, never the same twice in a row.
  // {name} = the bean's first name, {block} = the block's label, {blockWord} = it in a sentence.
  'choreboard.praise.allDone': {
    en: '{block}, all done! Nice work, {name}.',
    beanie: '{block}, all done! nice work, {name}.',
  },
  'choreboard.praise.woohoo': {
    en: 'Woohoo, {name}! Your {blockWord} chores are done.',
    beanie: 'woohoo, {name}! your {blockWord} chores are done.',
  },
  'choreboard.praise.highFive': {
    en: 'High five, {name}! {block} is all done.',
    beanie: 'high five, {name}! {block} is all done.',
  },
  'choreboard.praise.didIt': {
    en: '{name} did it! Every {blockWord} chore, done.',
    beanie: '{name} did it! every {blockWord} chore, done.',
  },
  'choreboard.praise.whatA': {
    en: 'What a great {blockWord}, {name}! All done.',
    beanie: 'what a great {blockWord}, {name}! all done.',
  },
  'choreboard.praise.lookAtYou': {
    en: 'Look at you go, {name}! {block}, all done.',
    beanie: 'look at you go, {name}! {block}, all done.',
  },
  'choreboard.row.with': {
    en: 'with {names}',
    beanie: 'with {names}',
  },
  'choreboard.row.tick': {
    en: 'Tick {chore}',
    beanie: 'tick {chore}',
  },
  'choreboard.row.untick': {
    en: 'Untick {chore}',
    beanie: 'untick {chore}',
  },
  'choreboard.row.edit': {
    en: 'Edit {chore}',
    beanie: 'edit {chore}',
  },
  'choreboard.card.none': {
    en: 'No chores today',
    beanie: 'no chores today',
  },
  'choreboard.noChores.title': {
    en: 'No Chores Yet',
    beanie: 'no chores yet',
  },
  'choreboard.card.openDay': {
    en: "Open {name}'s day",
    beanie: "open {name}'s day",
  },
  'choreboard.card.copyAria': {
    en: "Copy {name}'s chores",
    beanie: "copy {name}'s chores",
  },
  'choreboard.card.addAria': {
    en: 'Add chores for {name}',
    beanie: 'add chores for {name}',
  },
  'choreboard.card.editAria': {
    en: "Edit {name}'s chores",
    beanie: "edit {name}'s chores",
  },
  'choreboard.orphans.title': {
    en: "No One's Chores",
    beanie: "no one's chores",
  },
  'choreboard.orphans.hint': {
    en: 'The person these chores were for has left the family. Remove any you do not need.',
    beanie: 'the person these chores were for has left the family. remove any you do not need.',
  },
  'choreboard.empty.title': {
    en: 'No chores yet',
    beanie: 'no chores yet',
  },
  'choreboard.empty.body': {
    en: 'Start with a set, or add your first chore.',
    beanie: 'start with a set, or add your first chore.',
  },
  'choreboard.empty.child': {
    en: 'No chores yet. Ask a grown-up to add some.',
    beanie: 'no chores yet. ask a grown-up to add some.',
  },
  'choreboard.empty.childToday': {
    en: 'Nothing to do today. Enjoy!',
    beanie: 'nothing to do today. enjoy!',
  },
  'choreboard.empty.forBean': {
    en: 'No chores for {name} yet.',
    beanie: 'no chores for {name} yet.',
  },
  'choreboard.empty.forBeanToday': {
    en: 'Nothing for {name} today. Their chores are on other days.',
    beanie: 'nothing for {name} today. their chores are on other days.',
  },
  'choreboard.day.back': {
    en: 'Back to the Choreboard',
    beanie: 'back to the choreboard',
  },
  'choreboard.day.greeting.morning': {
    en: 'Good morning, {name}!',
    beanie: 'good morning, {name}!',
  },
  'choreboard.day.greeting.afternoon': {
    en: 'Good afternoon, {name}!',
    beanie: 'good afternoon, {name}!',
  },
  'choreboard.day.greeting.evening': {
    en: 'Good evening, {name}!',
    beanie: 'good evening, {name}!',
  },
  'choreboard.day.progressAria': {
    en: '{done} of {total} done today',
    beanie: '{done} of {total} done today',
  },
  'choreboard.day.copy': {
    en: 'Copy Chores',
    beanie: 'copy chores',
  },
  'choreboard.day.edit': {
    en: 'Edit Chores',
    beanie: 'edit chores',
  },
  'choreboard.editor.title': {
    en: "{name}'s Chores",
    beanie: "{name}'s chores",
  },
  'choreboard.editor.hint': {
    en: 'Changes save as you make them.',
    beanie: 'changes save as you make them.',
  },
  'choreboard.editor.list': {
    en: 'Chores',
    beanie: 'chores',
  },
  'choreboard.editor.notifyHintOff': {
    en: 'Off. Grown-ups hear about these chores only when a time of day ends with some still to do.',
    beanie:
      'off. grown-ups hear about these chores only when a time of day ends with some still to do.',
  },
  'choreboard.editor.notifyHintOn': {
    en: 'On. Grown-ups see these chores in their daily briefing, not just the ones left undone.',
    beanie:
      'on. grown-ups see these chores in their daily briefing, not just the ones left undone.',
  },
  'choreboard.editor.sharedWith': {
    en: 'Shared with {names}',
    beanie: 'shared with {names}',
  },
  'choreboard.editor.daysAria': {
    en: 'Days for {chore}: {days}. Change them.',
    beanie: 'days for {chore}: {days}. change them.',
  },
  'choreboard.editor.removeAll': {
    en: 'Remove All',
    beanie: 'remove all',
  },
  'choreboard.editor.removeAll.title': {
    en: 'Remove all of these chores?',
    beanie: 'remove all of these chores?',
  },
  'choreboard.editor.removeAll.message': {
    en: 'A chore shared with others stays on their choreboard.',
    beanie: 'a chore shared with others stays on their choreboard.',
  },
  'choreboard.editor.removeAll.detail.one': {
    en: "{count} chore comes off {name}'s choreboard.",
    beanie: "{count} chore comes off {name}'s choreboard.",
  },
  'choreboard.editor.removeAll.detail.other': {
    en: "{count} chores come off {name}'s choreboard.",
    beanie: "{count} chores come off {name}'s choreboard.",
  },
  'choreboard.week.title': {
    en: 'This Week',
    beanie: 'this week',
  },
  'choreboard.week.totalAria': {
    en: '{done} of {due} chores done this week, {pct} percent',
    beanie: '{done} of {due} chores done this week, {pct} percent',
  },
  'choreboard.week.percent': { en: '{pct}%', beanie: '{pct}%' },
  'choreboard.card.left.one': {
    en: '{count} left today',
    beanie: '{count} left today',
  },
  'choreboard.card.left.other': {
    en: '{count} left today',
    beanie: '{count} left today',
  },
  'choreboard.card.allDone': {
    en: 'All done today',
    beanie: 'all done today',
  },
  'choreboard.summary.title': {
    en: 'Today',
    beanie: 'today',
  },
  'choreboard.summary.hint': {
    en: 'by time of day',
    beanie: 'by time of day',
  },
  'choreboard.summary.left.one': {
    en: '{count} left',
    beanie: '{count} left',
  },
  'choreboard.summary.left.other': {
    en: '{count} left',
    beanie: '{count} left',
  },
  'choreboard.summary.niceWork': {
    en: 'Nice work, {name}.',
    beanie: 'nice work, {name}.',
  },
  'choreboard.summary.done': {
    en: '{done} of {total} done',
    beanie: '{done} of {total} done',
  },
  'choreboard.summary.goTo': {
    en: 'Go to {block}',
    beanie: 'go to {block}',
  },
  'choreboard.week.noneYet': {
    en: 'None yet this week',
    beanie: 'none yet this week',
  },
  'choreboard.week.legend.some': {
    en: 'Some Done',
    beanie: 'some done',
  },
  'choreboard.week.legend.none': {
    en: 'Nothing Done',
    beanie: 'nothing done',
  },
  'choreboard.week.legend.future': {
    en: 'Still to Come',
    beanie: 'still to come',
  },
  'choreboard.cell.of': {
    en: 'of {total}',
    beanie: 'of {total}',
  },
  'choreboard.cell.done': {
    en: '{name}, {day}: {done} of {total} done',
    beanie: '{name}, {day}: {done} of {total} done',
  },
  'choreboard.cell.none': {
    en: '{name}, {day}: nothing done',
    beanie: '{name}, {day}: nothing done',
  },
  'choreboard.cell.noneYet': {
    en: '{name}, {day}: nothing done yet',
    beanie: '{name}, {day}: nothing done yet',
  },
  'choreboard.weekSummary.perfect.one': {
    en: '{count} perfect day',
    beanie: '{count} perfect day',
  },
  'choreboard.weekSummary.perfect.other': {
    en: '{count} perfect days',
    beanie: '{count} perfect days',
  },
  'choreboard.weekSummary.perfectNone': {
    en: 'No perfect days yet',
    beanie: 'no perfect days yet',
  },
  'choreboard.weekSummary.nothingDue': {
    en: 'Nothing due yet',
    beanie: 'nothing due yet',
  },
  'choreboard.weekSummary.rowAria': {
    en: "Open {name}'s day. {done} of {due} done this week",
    beanie: "open {name}'s day. {done} of {due} done this week",
  },
  'choreboard.weekSummary.rowAriaNone': {
    en: "Open {name}'s day. Nothing due yet this week",
    beanie: "open {name}'s day. nothing due yet this week",
  },
  'choreboard.week.legend.free': {
    en: 'No Chores Due',
    beanie: 'no chores due',
  },
  'choreboard.cell.free': {
    en: '{name}, {day}: no chores that day',
    beanie: '{name}, {day}: no chores that day',
  },
  'choreboard.week.totalAriaFor': {
    en: '{name}: {done} of {due} chores done this week, {pct} percent',
    beanie: '{name}: {done} of {due} chores done this week, {pct} percent',
  },
  'choreboard.cell.future': {
    en: '{name}, {day}: still to come',
    beanie: '{name}, {day}: still to come',
  },
  'choreboard.pop.title': {
    en: '{name}, {day}',
    beanie: '{name}, {day}',
  },
  'choreboard.pop.titleToday': {
    en: '{name}, {day} (today)',
    beanie: '{name}, {day} (today)',
  },
  'choreboard.pop.nothing': {
    en: 'Nothing ticked',
    beanie: 'nothing ticked',
  },
  'choreboard.pop.nothingYet': {
    en: 'Nothing ticked yet',
    beanie: 'nothing ticked yet',
  },
  'choreboard.pop.noChores': {
    en: 'No chores that day',
    beanie: 'no chores that day',
  },
  'choreboard.pop.itemDone': {
    en: '{chore}, done',
    beanie: '{chore}, done',
  },
  'choreboard.pop.itemNotDone': {
    en: '{chore}, not done',
    beanie: '{chore}, not done',
  },
  'choreboard.pop.footPast': {
    en: 'What was ticked that day',
    beanie: 'what was ticked that day',
  },
  'choreboard.pop.footToday': {
    en: 'Today so far',
    beanie: 'today so far',
  },
  'choreboard.pop.readOnly': {
    en: 'Read Only',
    beanie: 'read only',
  },
  'choreboard.pop.openDay': {
    en: "Open {name}'s Day",
    beanie: "open {name}'s day",
  },
  'choreboard.week.panelTitle': {
    en: 'Chores Done',
    beanie: 'chores done',
  },
  'choreboard.week.panelHint': {
    en: 'Tap a day to see it',
    beanie: 'tap a day to see it',
  },
  'choreboard.form.who': {
    en: "Who's It For?",
    beanie: "who's it for?",
  },
  'choreboard.form.days.every': {
    en: 'Every Day',
    beanie: 'every day',
  },
  'choreboard.form.days.school': {
    en: 'School Days',
    beanie: 'school days',
  },
  'choreboard.form.days.weekends': {
    en: 'Weekends',
    beanie: 'weekends',
  },
  'choreboard.form.days.pick': {
    en: 'Pick Days',
    beanie: 'pick days',
  },
  'choreboard.emoji.bed': {
    en: 'Bed',
    beanie: 'bed',
  },
  'choreboard.emoji.teeth': {
    en: 'Teeth',
    beanie: 'teeth',
  },
  'choreboard.emoji.clothes': {
    en: 'Clothes',
    beanie: 'clothes',
  },
  'choreboard.emoji.schoolBag': {
    en: 'School Bag',
    beanie: 'school bag',
  },
  'choreboard.emoji.shoes': {
    en: 'Shoes',
    beanie: 'shoes',
  },
  'choreboard.emoji.breakfast': {
    en: 'Breakfast',
    beanie: 'breakfast',
  },
  'choreboard.emoji.table': {
    en: 'Table',
    beanie: 'table',
  },
  'choreboard.emoji.toys': {
    en: 'Toys',
    beanie: 'toys',
  },
  'choreboard.emoji.laundry': {
    en: 'Laundry',
    beanie: 'laundry',
  },
  'choreboard.emoji.tidy': {
    en: 'Tidy Up',
    beanie: 'tidy up',
  },
  'choreboard.emoji.trash': {
    en: 'Trash',
    beanie: 'trash',
  },
  'choreboard.emoji.pet': {
    en: 'Pet',
    beanie: 'pet',
  },
  'choreboard.emoji.plants': {
    en: 'Plants',
    beanie: 'plants',
  },
  'choreboard.emoji.reading': {
    en: 'Reading',
    beanie: 'reading',
  },
  'choreboard.emoji.homework': {
    en: 'Homework',
    beanie: 'homework',
  },
  'choreboard.emoji.bath': {
    en: 'Bath',
    beanie: 'bath',
  },
  'choreboard.picture.emojiCaption': {
    en: 'Emoji',
    beanie: 'emoji',
  },
  'choreboard.picture.artCaption': {
    en: 'Beanie Pictures',
    beanie: 'beanie pictures',
  },
  'choreboard.art.school': {
    en: 'School Morning Picture',
    beanie: 'school morning picture',
  },
  'choreboard.art.bedtime': {
    en: 'Bedtime Picture',
    beanie: 'bedtime picture',
  },
  'choreboard.art.laundry': {
    en: 'Laundry Picture',
    beanie: 'laundry picture',
  },
  'choreboard.art.dinner': {
    en: 'Dinner Picture',
    beanie: 'dinner picture',
  },
  'choreboard.art.trash': {
    en: 'Trash Picture',
    beanie: 'trash picture',
  },
  'choreboard.art.groceries': {
    en: 'Groceries Picture',
    beanie: 'groceries picture',
  },
  'choreboard.starter.carried': {
    en: '{names} came with you from the list sheet.',
    beanie: '{names} came with you from the list sheet.',
  },
  'choreboard.starter.cta.one': {
    en: 'Add {count} Chore for {names}',
    beanie: 'add {count} chore for {names}',
  },
  'choreboard.starter.cta.other': {
    en: 'Add {count} Chores for {names}',
    beanie: 'add {count} chores for {names}',
  },
  'choreboard.starter.ctaEach.one': {
    en: 'Add {count} Chore Each for {names}',
    beanie: 'add {count} chore each for {names}',
  },
  'choreboard.starter.ctaEach.other': {
    en: 'Add {count} Chores Each for {names}',
    beanie: 'add {count} chores each for {names}',
  },
  'choreboard.starter.renameAria': {
    en: 'Rename {chore}',
    beanie: 'rename {chore}',
  },
  'choreboard.starter.pictureAria': {
    en: 'Change the picture for {chore}',
    beanie: 'change the picture for {chore}',
  },
  'choreboard.starter.newPlaceholder': {
    en: 'Name the chore',
    beanie: 'name the chore',
  },
  'choreboard.starter.removeAria': {
    en: 'Remove {chore}',
    beanie: 'remove {chore}',
  },
  'choreboard.starter.addInBlock': {
    en: 'Add to {block}',
    beanie: 'add to {block}',
  },
  'choreboard.starter.ctaNone': {
    en: 'Add Chores',
    beanie: 'add chores',
  },
  'choreboard.starter.added.one': {
    en: 'Added {count} chore',
    beanie: 'added {count} chore',
  },
  'choreboard.starter.added.other': {
    en: 'Added {count} chores',
    beanie: 'added {count} chores',
  },
  'choreboard.batch.skipped.one': {
    en: '{count} was already there, so it was skipped.',
    beanie: '{count} was already there, so it was skipped.',
  },
  'choreboard.batch.skipped.other': {
    en: '{count} were already there, so they were skipped.',
    beanie: '{count} were already there, so they were skipped.',
  },
  'choreboard.batch.nothingNew': {
    en: 'Everyone already has these chores.',
    beanie: 'everyone already has these chores.',
  },
  'choreboard.copy.title': {
    en: "Copy {name}'s Chores",
    beanie: "copy {name}'s chores",
  },
  'choreboard.copy.to': {
    en: 'Copy To',
    beanie: 'copy to',
  },
  'choreboard.copy.which': {
    en: 'Which Chores?',
    beanie: 'which chores?',
  },
  'choreboard.copy.hint': {
    en: 'A chore someone already has by the same name is skipped, so nothing doubles up.',
    beanie: 'a chore someone already has by the same name is skipped, so nothing doubles up.',
  },
  'choreboard.copy.save.one': {
    en: 'Copy {count} Chore to {names}',
    beanie: 'copy {count} chore to {names}',
  },
  'choreboard.copy.save.other': {
    en: 'Copy {count} Chores to {names}',
    beanie: 'copy {count} chores to {names}',
  },
  'choreboard.copy.saveNone': {
    en: 'Copy Chores',
    beanie: 'copy chores',
  },
  'choreboard.copy.done.one': {
    en: 'Copied {count} chore',
    beanie: 'copied {count} chore',
  },
  'choreboard.copy.done.other': {
    en: 'Copied {count} chores',
    beanie: 'copied {count} chores',
  },
  'choreboard.copy.noOthers': {
    en: 'There is no one else to copy to yet.',
    beanie: 'there is no one else to copy to yet.',
  },
  'choreboard.hoursModal.title': {
    en: 'Time of Day Hours',
    beanie: 'time of day hours',
  },
  'choreboard.hoursModal.startsAt': {
    en: 'Starts At',
    beanie: 'starts at',
  },
  'choreboard.hoursModal.allDay': {
    en: 'Shows all day',
    beanie: 'shows all day',
  },
  'choreboard.hoursModal.hint': {
    en: 'The same hours apply to everyone in the family. The four blocks themselves stay fixed.',
    beanie:
      'the same hours apply to everyone in the family. the four blocks themselves stay fixed.',
  },
  'choreboard.hoursModal.save': {
    en: 'Save Hours',
    beanie: 'save hours',
  },
  // The Nook daily briefing's chore line (#146), one per bean; {block} is a word below.
  'choreboard.briefing.self.one': {
    en: 'You have {n} {block} chore left',
    beanie: 'you have {n} {block} chore left',
  },
  'choreboard.briefing.self.other': {
    en: 'You have {n} {block} chores left',
    beanie: 'you have {n} {block} chores left',
  },
  'choreboard.briefing.bean.one': {
    en: '{name} has {n} {block} chore left',
    beanie: '{name} has {n} {block} chore left',
  },
  'choreboard.briefing.bean.other': {
    en: '{name} has {n} {block} chores left',
    beanie: '{name} has {n} {block} chores left',
  },
  // The block as a lowercase word, mid-sentence in the briefing and as the widget row's tag.
  'choreboard.briefing.block.morning': { en: 'morning', beanie: 'morning' },
  'choreboard.briefing.block.afternoon': { en: 'afternoon', beanie: 'afternoon' },
  'choreboard.briefing.block.evening': { en: 'evening', beanie: 'evening' },
  'choreboard.briefing.block.anytime': { en: 'anytime', beanie: 'anytime' },
  // The home-screen widget's chore row, one per bean (lowercase, as every widget string).
  'choreboard.widget.left.one': { en: '{name} · {n} left', beanie: '{name} · {n} left' },
  'choreboard.widget.left.other': { en: '{name} · {n} left', beanie: '{name} · {n} left' },
  'choreboard.widget.done': { en: '{name} · done', beanie: '{name} · done' },

  // ── Stars and rewards for chores (#148) ──
  // The star store's refusals: one each, saying what to do. An important surface (a grown-up's
  // setting or a child's stars), so the beanie values keep every real noun and only drop case.
  'choreStars.error.notAdult': {
    en: 'Only a grown-up can change stars and rewards.',
    beanie: 'only a grown-up can change stars and rewards.',
  },
  'choreStars.error.off': {
    en: 'Turn on Stars and Rewards first.',
    beanie: 'turn on stars and rewards first.',
  },
  'choreStars.error.notEarner': {
    en: 'Only kids earn stars. Pick one of the kids.',
    beanie: 'only kids earn stars. pick one of the kids.',
  },
  'choreStars.error.noteRequired': {
    en: 'Add a short reason for taking stars away.',
    beanie: 'add a short reason for taking stars away.',
  },
  'choreStars.error.overWeek': {
    en: 'That is more than {name} has this week. The most you can take away is {count}.',
    beanie: 'that is more than {name} has this week. the most you can take away is {count}.',
  },
  'choreStars.error.invalid': {
    en: 'Something there is not quite right. Check the name and the numbers, then save again.',
    beanie: 'something there is not quite right. check the name and the numbers, then save again.',
  },
  'choreStars.error.notFound': {
    en: 'That was removed on another device.',
    beanie: 'that was removed on another device.',
  },
  'choreStars.error.notAchieved': {
    en: 'That reward has not been achieved yet.',
    beanie: 'that reward has not been achieved yet.',
  },
  'choreStars.error.weekClosed': {
    en: 'That week is finished and cannot be changed.',
    beanie: 'that week is finished and cannot be changed.',
  },
  // Turning Stars and Rewards off could not record this week's stars first, so it stayed on.
  'choreStars.error.offNotRecorded': {
    en: "Stars and Rewards were not turned off, because this week's stars could not be saved first. Please try again.",
    beanie:
      "stars and rewards were not turned off, because this week's stars could not be saved first. please try again.",
  },
  // A finished week no device recorded in time (the report and a stepped-back week).
  'choreStars.noRecord': { en: 'No record for this week', beanie: 'no record for this week' },
  'choreStars.noRecordHint': {
    en: 'A finished week is recorded when a device opens the family within about four weeks of it ending.',
    beanie:
      'a finished week is recorded when a device opens the family within about four weeks of it ending.',
  },
  // An award's progress line (`awardProgressLabel`), always in stars.
  'choreStars.award.progress.one': { en: '{have} of {need} star', beanie: '{have} of {need} star' },
  'choreStars.award.progress.other': {
    en: '{have} of {need} stars',
    beanie: '{have} of {need} stars',
  },
  // Step 3 (#148): earning and the weekly reward. Cosmetic surfaces (the setup page, the
  // strip, the count, the banner), so lowercase beanie values; no bean euphemism anywhere
  // ("beans" is money in beanie mode; the currency here is stars).
  'choreStars.title': { en: 'Stars and Rewards', beanie: 'stars and rewards' },
  // The Choreboard home's view switch (grown-ups only), Who Owns What's pattern.
  'choreStars.view.chores': { en: 'Chores', beanie: 'chores' },
  // The switch's pill for the setup view (headed "Stars and Rewards" inside).
  'choreStars.view.rewards': { en: 'Rewards', beanie: 'rewards' },
  'choreStars.view.label': { en: 'Choreboard Views', beanie: 'choreboard views' },
  // The one action that gives a child stars or takes some away.
  'choreStars.give': { en: 'Give Stars', beanie: 'give stars' },
  'choreStars.giveFor': { en: 'Give {name} Stars', beanie: 'give {name} stars' },
  'choreStars.turnOn.subtitle': {
    en: 'New, and off until you turn it on',
    beanie: 'new, and off until you turn it on',
  },
  'choreStars.turnOn.body': {
    en: "Each chore a child ticks earns a star. You choose a weekly reward and see how close each child's week is. Kids only tick chores; you set the rest.",
    beanie:
      "each chore a child ticks earns a star. you choose a weekly reward and see how close each child's week is. kids only tick chores; you set the rest.",
  },
  'choreStars.turnOn.action': {
    en: 'Turn On Stars and Rewards',
    beanie: 'turn on stars and rewards',
  },
  'choreStars.turnOn.footnote': {
    en: "Only kids' chores earn stars. Stars have nothing to do with money in beanies.family.",
    beanie: "only kids' chores earn stars. stars have nothing to do with money in beanies.family.",
  },
  'choreStars.turnOn.sampleReward': { en: 'Ice Cream', beanie: 'ice cream' },
  'choreStars.setup.on': { en: 'Enable Rewards', beanie: 'enable rewards' },
  'choreStars.setup.onHint': {
    en: 'On: kids earn stars for their chores. Switching it off pauses stars and rewards and keeps what was earned.',
    beanie:
      'on: kids earn stars for their chores. switching it off pauses stars and rewards and keeps what was earned.',
  },
  'choreStars.weekly.title': { en: 'Weekly Reward', beanie: 'weekly reward' },
  'choreStars.weekly.hint': {
    en: 'One reward for each child who reaches the bar this week',
    beanie: 'one reward for each child who reaches the bar this week',
  },
  'choreStars.weekly.nameLabel': { en: 'Reward Name', beanie: 'reward name' },
  'choreStars.weekly.namePlaceholder': {
    en: 'Ice cream, a movie night...',
    beanie: 'ice cream, a movie night...',
  },
  'choreStars.weekly.emojiLabel': { en: 'Pick an Emoji', beanie: 'pick an emoji' },
  'choreStars.weekly.fallbackName': { en: 'the weekly reward', beanie: 'the weekly reward' },
  'choreStars.weekly.freshMonday': {
    en: 'Starts fresh every Monday. Bonus stars can make up for a missed chore.',
    beanie: 'starts fresh every monday. bonus stars can make up for a missed chore.',
  },
  'choreStars.weekly.freshSunday': {
    en: 'Starts fresh every Sunday. Bonus stars can make up for a missed chore.',
    beanie: 'starts fresh every sunday. bonus stars can make up for a missed chore.',
  },
  'choreStars.bar.title': { en: 'The Bar', beanie: 'the bar' },
  'choreStars.bar.pct': { en: '{pct}%', beanie: '{pct}%' },
  'choreStars.bar.ofFull': { en: "of a full week's stars", beanie: "of a full week's stars" },
  'choreStars.bar.label': {
    en: 'The bar, as a share of a full week',
    beanie: 'the bar, as a share of a full week',
  },
  'choreStars.bar.child.one': { en: '{bar} of {full} star', beanie: '{bar} of {full} star' },
  'choreStars.bar.child.other': { en: '{bar} of {full} stars', beanie: '{bar} of {full} stars' },
  'choreStars.bar.nothingDue': { en: 'No chores this week', beanie: 'no chores this week' },
  // Special rewards: on top of the weekly reward (keys say "award", the data name; never the copy).
  'choreStars.awards.title': { en: 'Extra Special Rewards', beanie: 'extra special rewards' },
  'choreStars.awards.add': { en: 'Add Special Reward', beanie: 'add special reward' },
  'choreStars.awards.empty': {
    en: 'Nothing yet. A special reward is for something bigger, like a trip or a sleepover.',
    beanie: 'nothing yet. a special reward is for something bigger, like a trip or a sleepover.',
  },
  'choreStars.awards.kind.week': { en: 'This Week', beanie: 'this week' },
  'choreStars.awards.kind.saved': { en: 'Saved Up', beanie: 'saved up' },
  'choreStars.awards.oneTime': { en: 'One Time', beanie: 'one time' },
  'choreStars.awards.finished': { en: 'Finished', beanie: 'finished' },
  'choreStars.awards.repeats': { en: 'Repeats', beanie: 'repeats' },
  'choreStars.awards.price.weeks.one': { en: '{count} full week', beanie: '{count} full week' },
  'choreStars.awards.price.weeks.other': { en: '{count} full weeks', beanie: '{count} full weeks' },
  'choreStars.awards.price.stars.one': { en: '{count} star', beanie: '{count} star' },
  'choreStars.awards.price.stars.other': { en: '{count} stars', beanie: '{count} stars' },
  'choreStars.worth.title': { en: 'What Chores Are Worth', beanie: 'what chores are worth' },
  'choreStars.worth.hint': {
    en: 'Every chore starts at 1 star',
    beanie: 'every chore starts at 1 star',
  },
  'choreStars.worth.pickChild': { en: 'Whose Chores', beanie: 'whose chores' },
  'choreStars.worth.stepperLabel': { en: 'Stars for {chore}', beanie: 'stars for {chore}' },
  'choreStars.worth.fullWeek': { en: 'A full week for {name}', beanie: 'a full week for {name}' },
  'choreStars.worth.noChores': {
    en: '{name} has no chores yet.',
    beanie: '{name} has no chores yet.',
  },
  'choreStars.worth.noKids': {
    en: 'Stars are for kids. Add a child in Meet the Beans to use them.',
    beanie: 'stars are for kids. add a child in meet the beans to use them.',
  },
  'choreStars.worth.footnote': {
    en: "A chore shared by two kids has one value. Grown-ups' chores never earn stars.",
    beanie: "a chore shared by two kids has one value. grown-ups' chores never earn stars.",
  },
  'choreStars.worth.preview': { en: "{name}'s Week So Far", beanie: "{name}'s week so far" },
  'choreStars.achieved': { en: 'Achieved', beanie: 'achieved' },
  'choreStars.strip.toReward': { en: '{more} to {reward}', beanie: '{more} to {reward}' },
  'choreStars.strip.more.one': { en: '{count} more star', beanie: '{count} more star' },
  'choreStars.strip.more.other': { en: '{count} more stars', beanie: '{count} more stars' },
  'choreStars.strip.thisWeek.one': {
    en: '{count} star this week',
    beanie: '{count} star this week',
  },
  'choreStars.strip.thisWeek.other': {
    en: '{count} stars this week',
    beanie: '{count} stars this week',
  },
  'choreStars.strip.achievedOn': { en: '{reward}, {day}', beanie: '{reward}, {day}' },
  'choreStars.strip.stepSize': {
    en: 'Each step is {count} stars',
    beanie: 'each step is {count} stars',
  },
  'choreStars.strip.barPct': { en: 'Bar {pct}%', beanie: 'bar {pct}%' },
  'choreStars.strip.saved': { en: '{progress} to {reward}', beanie: '{progress} to {reward}' },
  // The wall's line under "N more stars to X": where the child stands against the bar.
  'choreStars.strip.soFar.one': {
    en: '{total} of {bar} star so far',
    beanie: '{total} of {bar} star so far',
  },
  'choreStars.strip.soFar.other': {
    en: '{total} of {bar} stars so far',
    beanie: '{total} of {bar} stars so far',
  },
  'choreStars.strip.aria.bar': {
    en: '{total} of {bar} stars to {reward} this week',
    beanie: '{total} of {bar} stars to {reward} this week',
  },
  'choreStars.strip.aria.achieved': {
    en: '{reward} achieved this week, with {total} stars',
    beanie: '{reward} achieved this week, with {total} stars',
  },
  'choreStars.strip.aria.plain': {
    en: '{total} stars this week',
    beanie: '{total} stars this week',
  },
  'choreStars.count.one': { en: '{count} star this week', beanie: '{count} star this week' },
  'choreStars.count.other': { en: '{count} stars this week', beanie: '{count} stars this week' },
  'choreStars.count.saved.one': { en: '{count} star saved up', beanie: '{count} star saved up' },
  'choreStars.count.saved.other': {
    en: '{count} stars saved up',
    beanie: '{count} stars saved up',
  },
  'choreStars.value.one': { en: 'Worth {count} star', beanie: 'worth {count} star' },
  'choreStars.value.other': { en: 'Worth {count} stars', beanie: 'worth {count} stars' },
  // {name} is still passed by the caller; the words lead with the reward (#154).
  'choreStars.banner.title': {
    en: '{reward} earned!',
    beanie: '{reward} earned!',
  },
  // The same title when the family has not named the weekly reward (no {reward} to lead with).
  'choreStars.banner.titleFallback': {
    en: 'Weekly reward earned!',
    beanie: 'weekly reward earned!',
  },
  'choreStars.banner.body.one': {
    en: '{count} star. Nice work, {name}.',
    beanie: '{count} star. nice work, {name}.',
  },
  'choreStars.banner.body.other': {
    en: '{count} stars. Nice work, {name}.',
    beanie: '{count} stars. nice work, {name}.',
  },
  'choreStars.emoji.iceCream': { en: 'Ice cream', beanie: 'ice cream' },
  'choreStars.emoji.pizza': { en: 'Pizza', beanie: 'pizza' },
  'choreStars.emoji.movie': { en: 'Movie', beanie: 'movie' },
  'choreStars.emoji.game': { en: 'Video game', beanie: 'video game' },
  'choreStars.emoji.books': { en: 'Books', beanie: 'books' },
  'choreStars.emoji.toy': { en: 'Toy', beanie: 'toy' },
  'choreStars.emoji.art': { en: 'Art', beanie: 'art' },
  'choreStars.emoji.sports': { en: 'Sports', beanie: 'sports' },
  'choreStars.emoji.playground': { en: 'Playground', beanie: 'playground' },
  'choreStars.emoji.swimming': { en: 'Swimming', beanie: 'swimming' },
  'choreStars.emoji.outing': { en: 'Outing', beanie: 'outing' },
  'choreStars.emoji.trip': { en: 'Big trip', beanie: 'big trip' },
  'choreStars.emoji.lateNight': { en: 'Stay up late', beanie: 'stay up late' },
  'choreStars.emoji.popcorn': { en: 'Popcorn', beanie: 'popcorn' },
  'choreStars.emoji.treat': { en: 'Treat', beanie: 'treat' },
  'choreStars.emoji.surprise': { en: 'Surprise', beanie: 'surprise' },
  'choreStars.emoji.money': { en: 'Money', beanie: 'money' },
  'choreStars.emoji.coins': { en: 'Coins', beanie: 'coins' },
  'choreStars.emoji.piggyBank': { en: 'Piggy bank', beanie: 'piggy bank' },
  'choreStars.emoji.screenTime': { en: 'Screen time', beanie: 'screen time' },
  'choreStars.emoji.candy': { en: 'Candy', beanie: 'candy' },
  'choreStars.emoji.cake': { en: 'Cake', beanie: 'cake' },
  'choreStars.emoji.donut': { en: 'Donut', beanie: 'donut' },
  'choreStars.emoji.eatingOut': { en: 'Eating out', beanie: 'eating out' },
  'choreStars.emoji.bike': { en: 'Bike ride', beanie: 'bike ride' },
  'choreStars.emoji.beach': { en: 'Beach', beanie: 'beach' },
  'choreStars.emoji.camping': { en: 'Camping', beanie: 'camping' },
  'choreStars.emoji.zoo': { en: 'Zoo', beanie: 'zoo' },
  'choreStars.emoji.bowling': { en: 'Bowling', beanie: 'bowling' },
  'choreStars.emoji.sleepover': { en: 'Sleepover', beanie: 'sleepover' },
  'choreStars.emoji.trophy': { en: 'Trophy', beanie: 'trophy' },
  'choreStars.emoji.wellDone': { en: 'Well done', beanie: 'well done' },
  // Stars and rewards (#148), step 4: the special reward form, bonus and take-away, the report,
  // looking back.
  'choreStars.view.report': { en: 'Star Report', beanie: 'star report' },
  'choreStars.week.backToThis': { en: 'Back to This Week', beanie: 'back to this week' },
  'choreStars.lookback.notice': {
    en: 'You are looking back at a past week. It cannot be changed.',
    beanie: 'you are looking back at a past week. it cannot be changed.',
  },
  'choreStars.awards.editAria': { en: 'Edit {title}', beanie: 'edit {title}' },
  'choreStars.awardForm.newTitle': { en: 'New Special Reward', beanie: 'new special reward' },
  'choreStars.awardForm.editTitle': { en: 'Edit Special Reward', beanie: 'edit special reward' },
  'choreStars.awardForm.add': { en: 'Add Special Reward', beanie: 'add special reward' },
  'choreStars.awardForm.save': { en: 'Save Special Reward', beanie: 'save special reward' },
  'choreStars.awardForm.award': { en: 'Special Reward', beanie: 'special reward' },
  'choreStars.awardForm.nameLabel': { en: 'Special reward name', beanie: 'special reward name' },
  'choreStars.awardForm.namePlaceholder': {
    en: 'A trip, a sleepover...',
    beanie: 'a trip, a sleepover...',
  },
  'choreStars.awardForm.who': { en: 'Who Is It For', beanie: 'who is it for' },
  'choreStars.awardForm.who.all': { en: 'All Kids', beanie: 'all kids' },
  'choreStars.awardForm.who.some': { en: 'Pick Kids', beanie: 'pick kids' },
  'choreStars.awardForm.whoHint.all': {
    en: 'Every child who earns stars, including any who join later.',
    beanie: 'every child who earns stars, including any who join later.',
  },
  'choreStars.awardForm.whoHint.some': {
    en: 'Only the children you pick can earn it.',
    beanie: 'only the children you pick can earn it.',
  },
  // Editing a special reward whose chosen children no longer earn stars (they left, or grew up).
  'choreStars.awardForm.whoHint.nobody': {
    en: 'Not for any child now: the children it was for no longer earn stars. Pick who it is for, or leave it as it is.',
    beanie:
      'not for any child now: the children it was for no longer earn stars. pick who it is for, or leave it as it is.',
  },
  'choreStars.awardForm.whoRequired': {
    en: 'Pick at least one child.',
    beanie: 'pick at least one child.',
  },
  'choreStars.awards.forKids': { en: 'For {names}', beanie: 'for {names}' },
  'choreStars.awards.forNobody': {
    en: 'Not for any child now',
    beanie: 'not for any child now',
  },
  'choreStars.awardForm.kind': { en: 'Kind', beanie: 'kind' },
  'choreStars.awardForm.kindHint.week': {
    en: "Counts this week's stars only and starts again every week.",
    beanie: "counts this week's stars only and starts again every week.",
  },
  'choreStars.awardForm.kindHint.saved': {
    en: 'Keeps counting across weeks until it is reached. Nothing is spent along the way.',
    beanie: 'keeps counting across weeks until it is reached. nothing is spent along the way.',
  },
  'choreStars.awardForm.repeatsLabel': { en: 'One Time or Repeats', beanie: 'one time or repeats' },
  'choreStars.awardForm.repeatsHint.once': {
    en: 'It can be achieved once. Choose below what happens after that.',
    beanie: 'it can be achieved once. choose below what happens after that.',
  },
  'choreStars.awardForm.afterLabel': { en: "After It's Achieved", beanie: "after it's achieved" },
  'choreStars.awardForm.after.auto': { en: 'Leaves on Its Own', beanie: 'leaves on its own' },
  'choreStars.awardForm.after.given': { en: 'Stays Until Given', beanie: 'stays until given' },
  'choreStars.awardForm.afterHint.auto': {
    en: 'It leaves the board when the week it was achieved in ends. Rewards achieved in an earlier week leave right away.',
    beanie:
      'it leaves the board when the week it was achieved in ends. rewards achieved in an earlier week leave right away.',
  },
  'choreStars.awardForm.afterHint.given': {
    en: 'It stays on the board until a grown-up marks it as given.',
    beanie: 'it stays on the board until a grown-up marks it as given.',
  },
  'choreStars.awardForm.repeatsHint.repeats': {
    en: 'After a child reaches it, the count starts again from zero the next week.',
    beanie: 'after a child reaches it, the count starts again from zero the next week.',
  },
  'choreStars.awardForm.price': { en: 'Price', beanie: 'price' },
  'choreStars.awardForm.weeksLabel': { en: 'Price in full weeks', beanie: 'price in full weeks' },
  'choreStars.awardForm.starsLabel': { en: 'Price in stars', beanie: 'price in stars' },
  'choreStars.awardForm.weeksUnit': { en: 'full weeks', beanie: 'full weeks' },
  'choreStars.awardForm.starsUnit': { en: 'stars', beanie: 'stars' },
  'choreStars.awardForm.span': { en: '{low} to {high}', beanie: '{low} to {high}' },
  'choreStars.awardForm.priceHint': {
    en: 'Type in either box. Full weeks is the fair way: the same effort from each child.',
    beanie: 'type in either box. full weeks is the fair way: the same effort from each child.',
  },
  'choreStars.awardForm.priceInvalidWeeks': {
    en: 'Use a number above 0, like 4 or 1.5.',
    beanie: 'use a number above 0, like 4 or 1.5.',
  },
  'choreStars.awardForm.priceInvalidStars': {
    en: 'Use a whole number above 0.',
    beanie: 'use a whole number above 0.',
  },
  'choreStars.awardForm.priceTooBig': {
    en: 'That is more than {max}. Try a smaller number.',
    beanie: 'that is more than {max}. try a smaller number.',
  },
  'choreStars.awardForm.perChild': {
    en: 'What That Means for Each Child',
    beanie: 'what that means for each child',
  },
  'choreStars.awardForm.fullWeek.one': {
    en: '{count} star in a full week',
    beanie: '{count} star in a full week',
  },
  'choreStars.awardForm.fullWeek.other': {
    en: '{count} stars in a full week',
    beanie: '{count} stars in a full week',
  },
  'choreStars.awardForm.aboutWeeks': {
    en: 'about {count} full weeks',
    beanie: 'about {count} full weeks',
  },
  'choreStars.awardForm.nudge.title': {
    en: 'Same stars, different effort.',
    beanie: 'same stars, different effort.',
  },
  'choreStars.awardForm.nudge.body': {
    en: '{slow} would need {ratio} times as long as {fast}.',
    beanie: '{slow} would need {ratio} times as long as {fast}.',
  },
  'choreStars.awardForm.nudge.action.one': {
    en: 'Price it as {count} full week instead',
    beanie: 'price it as {count} full week instead',
  },
  'choreStars.awardForm.nudge.action.other': {
    en: 'Price it as {count} full weeks instead',
    beanie: 'price it as {count} full weeks instead',
  },
  'choreStars.awardForm.estimate.one': {
    en: 'If each week reaches {pct}% of a full week, about {count} week for everyone.',
    beanie: 'if each week reaches {pct}% of a full week, about {count} week for everyone.',
  },
  'choreStars.awardForm.estimate.other': {
    en: 'If each week reaches {pct}% of a full week, about {count} weeks for everyone.',
    beanie: 'if each week reaches {pct}% of a full week, about {count} weeks for everyone.',
  },
  'choreStars.awardForm.estimate.range': {
    en: 'If each week reaches {pct}% of a full week, about {low} to {high} weeks, depending on the child.',
    beanie:
      'if each week reaches {pct}% of a full week, about {low} to {high} weeks, depending on the child.',
  },
  'choreStars.awardForm.bonusNeeded': {
    en: 'That is more than a full week, so it takes bonus stars.',
    beanie: 'that is more than a full week, so it takes bonus stars.',
  },
  'choreStars.awardForm.delete.title': {
    en: 'Delete Special Reward?',
    beanie: 'delete special reward?',
  },
  'choreStars.awardForm.delete.message': {
    en: 'It comes off the list for every child. Stars already earned stay where they are.',
    beanie: 'it comes off the list for every child. stars already earned stay where they are.',
  },
  'choreStars.gift.who': { en: 'Who', beanie: 'who' },
  'choreStars.gift.kindLabel': { en: 'Give or take away', beanie: 'give or take away' },
  'choreStars.gift.howMany': { en: 'How Many', beanie: 'how many' },
  'choreStars.gift.unit.one': { en: 'star', beanie: 'star' },
  'choreStars.gift.unit.other': { en: 'stars', beanie: 'stars' },
  'choreStars.gift.countInvalid': {
    en: 'Pick between 1 and 20 stars.',
    beanie: 'pick between 1 and 20 stars.',
  },
  'choreStars.gift.willSee': { en: '{name} Will See', beanie: '{name} will see' },
  'choreStars.note.someone': { en: 'A grown-up', beanie: 'a grown-up' },
  'choreStars.bonus.title': { en: 'Give Bonus Stars', beanie: 'give bonus stars' },
  'choreStars.bonus.tab': { en: 'Give Bonus', beanie: 'give bonus' },
  'choreStars.bonus.whatFor': { en: 'What For (Optional)', beanie: 'what for (optional)' },
  'choreStars.bonus.whatForPlaceholder': {
    en: 'Helped with the dishes',
    beanie: 'helped with the dishes',
  },
  'choreStars.bonus.save.one': { en: 'Give {count} Star', beanie: 'give {count} star' },
  'choreStars.bonus.save.other': { en: 'Give {count} Stars', beanie: 'give {count} stars' },
  'choreStars.bonus.note.title.one': {
    en: '{by} gave you {count} bonus star!',
    beanie: '{by} gave you {count} bonus star!',
  },
  'choreStars.bonus.note.title.other': {
    en: '{by} gave you {count} bonus stars!',
    beanie: '{by} gave you {count} bonus stars!',
  },
  'choreStars.bonus.note.quote': { en: '"{note}"', beanie: '"{note}"' },
  'choreStars.takeBack.title': { en: 'Take Away Stars', beanie: 'take away stars' },
  'choreStars.takeBack.tab': { en: 'Take Away', beanie: 'take away' },
  'choreStars.takeBack.reason': { en: 'A Short Reason', beanie: 'a short reason' },
  'choreStars.takeBack.reasonPlaceholder': {
    en: 'Bike left out in the rain',
    beanie: 'bike left out in the rain',
  },
  'choreStars.takeBack.reasonHint': {
    en: '{name} reads this, so say it the way you would say it to them.',
    beanie: '{name} reads this, so say it the way you would say it to them.',
  },
  'choreStars.takeBack.most.one': {
    en: '{name} has {count} star this week, so {count} is the most.',
    beanie: '{name} has {count} star this week, so {count} is the most.',
  },
  'choreStars.takeBack.most.other': {
    en: '{name} has {count} stars this week, so {count} is the most.',
    beanie: '{name} has {count} stars this week, so {count} is the most.',
  },
  'choreStars.takeBack.none': {
    en: '{name} has no stars this week, so there is nothing to take away.',
    beanie: '{name} has no stars this week, so there is nothing to take away.',
  },
  'choreStars.takeBack.save.one': {
    en: 'Take Away {count} Star',
    beanie: 'take away {count} star',
  },
  'choreStars.takeBack.save.other': {
    en: 'Take Away {count} Stars',
    beanie: 'take away {count} stars',
  },
  'choreStars.takeBack.note.title.one': {
    en: '{by} took away {count} star.',
    beanie: '{by} took away {count} star.',
  },
  'choreStars.takeBack.note.title.other': {
    en: '{by} took away {count} stars.',
    beanie: '{by} took away {count} stars.',
  },
  // The reason with no closing punctuation of its own (a reason that has one uses
  // `choreStars.bonus.note.quote`).
  'choreStars.takeBack.note.quotePeriod': { en: '"{note}."', beanie: '"{note}."' },
  'choreStars.takeBack.note.forward.one': {
    en: 'Your next chore wins it right back.',
    beanie: 'your next chore wins it right back.',
  },
  'choreStars.takeBack.note.forward.other': {
    en: 'Your next chores win them right back.',
    beanie: 'your next chores win them right back.',
  },
  // A line in the Star Report's bonus summary (one child's entries, so no child's name).
  'choreStars.takeBack.entry.one': {
    en: '{by} took away {count} star',
    beanie: '{by} took away {count} star',
  },
  'choreStars.takeBack.entry.other': {
    en: '{by} took away {count} stars',
    beanie: '{by} took away {count} stars',
  },
  'choreStars.report.stars': { en: 'Stars', beanie: 'stars' },
  'choreStars.report.bonus': { en: 'Bonus', beanie: 'bonus' },
  // The Bonus column and the summary: a signed net, "+2", "-1" or a plain "0".
  'choreStars.report.bonusPlus': { en: '+{count}', beanie: '+{count}' },
  'choreStars.report.bonusMinus': { en: '-{count}', beanie: '-{count}' },
  'choreStars.report.bonusNone': { en: '0', beanie: '0' },
  'choreStars.report.bonusAria': {
    en: "Show {name}'s bonus stars ({net})",
    beanie: "show {name}'s bonus stars ({net})",
  },
  'choreStars.report.bonusPop.title': {
    en: "{name}'s Bonus Stars",
    beanie: "{name}'s bonus stars",
  },
  'choreStars.report.bonusPop.week': { en: 'Week of {date}', beanie: 'week of {date}' },
  'choreStars.report.bonusPop.footOpen': {
    en: 'Made a mistake? Remove it here.',
    beanie: 'made a mistake? remove it here.',
  },
  'choreStars.report.weeklyOf': { en: '{total} of {bar}', beanie: '{total} of {bar}' },
  'choreStars.report.achievedOn': { en: 'Achieved {day}', beanie: 'achieved {day}' },
  'choreStars.report.markGiven': { en: 'Mark as Given', beanie: 'mark as given' },
  'choreStars.report.markGivenAria': {
    en: 'Mark {reward} as given to {name}',
    beanie: 'mark {reward} as given to {name}',
  },
  'choreStars.report.markGivenDone': {
    en: '{reward} marked as given to {name}',
    beanie: '{reward} marked as given to {name}',
  },
  'choreStars.report.notYet': { en: 'Not started yet', beanie: 'not started yet' },
  'choreStars.report.now': { en: 'Now', beanie: 'now' },
  'choreStars.report.trend.title': { en: 'Stars by Week', beanie: 'stars by week' },
  'choreStars.report.trend.span.0': { en: 'This week', beanie: 'this week' },
  'choreStars.report.trend.span.1': {
    en: 'This week and the one before it',
    beanie: 'this week and the one before it',
  },
  'choreStars.report.trend.span.2': {
    en: 'This week and the two before it',
    beanie: 'this week and the two before it',
  },
  'choreStars.report.trend.span.3': {
    en: 'This week and the three before it',
    beanie: 'this week and the three before it',
  },
  'choreStars.report.trend.span.4': {
    en: 'This week and the four before it',
    beanie: 'this week and the four before it',
  },
  'choreStars.report.trend.total.one': { en: '{count} star', beanie: '{count} star' },
  'choreStars.report.trend.total.other': { en: '{count} stars', beanie: '{count} stars' },
  'choreStars.report.trend.totalAria.one': {
    en: '{name}: {count} star over these weeks',
    beanie: '{name}: {count} star over these weeks',
  },
  'choreStars.report.trend.totalAria.other': {
    en: '{name}: {count} stars over these weeks',
    beanie: '{name}: {count} stars over these weeks',
  },
  'choreStars.report.trend.foot': {
    en: 'Striped is the week still in progress. Each child is shown against their own weeks, never ranked.',
    beanie:
      'striped is the week still in progress. each child is shown against their own weeks, never ranked.',
  },
  'choreStars.report.trend.aria.one': {
    en: '{week}: {count} star',
    beanie: '{week}: {count} star',
  },
  'choreStars.report.trend.aria.other': {
    en: '{week}: {count} stars',
    beanie: '{week}: {count} stars',
  },
  'choreStars.report.trend.noRecordAria': { en: '{week}: no record', beanie: '{week}: no record' },
  'choreStars.report.trend.barAria.one': {
    en: '{name}, week of {week}, {count} star. Show the breakdown',
    beanie: '{name}, week of {week}, {count} star. show the breakdown',
  },
  'choreStars.report.trend.barAria.other': {
    en: '{name}, week of {week}, {count} stars. Show the breakdown',
    beanie: '{name}, week of {week}, {count} stars. show the breakdown',
  },
  'choreStars.report.weekPop.title': { en: "{name}'s Week", beanie: "{name}'s week" },
  'choreStars.report.weekPop.chores.one': {
    en: '{done} of {due} chore',
    beanie: '{done} of {due} chore',
  },
  'choreStars.report.weekPop.chores.other': {
    en: '{done} of {due} chores',
    beanie: '{done} of {due} chores',
  },
  'choreStars.report.weekPop.nothingDue': { en: 'Nothing due', beanie: 'nothing due' },
  'choreStars.report.weekPop.bonusTitle': { en: 'Bonus Stars', beanie: 'bonus stars' },
  'choreStars.report.weekPop.bonusNet': {
    en: 'Bonus stars, given and taken away',
    beanie: 'bonus stars, given and taken away',
  },
  'choreStars.report.weekPop.total': { en: 'Total', beanie: 'total' },
  'choreStars.report.weekPop.floor': {
    en: 'A week never goes below zero stars.',
    beanie: 'a week never goes below zero stars.',
  },
  // The report's lower card: each special reward's progress (the key keeps its old name).
  'choreStars.report.entries.title': {
    en: 'Special Rewards Progress',
    beanie: 'special rewards progress',
  },
  'choreStars.report.rewardsSettings': { en: 'Rewards Settings', beanie: 'rewards settings' },
  'choreStars.report.savedAria': {
    en: '{name}, {reward}: {progress}',
    beanie: '{name}, {reward}: {progress}',
  },
  'choreStars.report.entries.empty': {
    en: 'No special rewards yet.',
    beanie: 'no special rewards yet.',
  },
  'choreStars.report.bonusEntry.one': {
    en: '{by} gave {count} bonus star',
    beanie: '{by} gave {count} bonus star',
  },
  'choreStars.report.bonusEntry.other': {
    en: '{by} gave {count} bonus stars',
    beanie: '{by} gave {count} bonus stars',
  },
  // A bonus entry's second line: the day, then the note (already in quotes).
  'choreStars.report.bonusEntry.sub': { en: '{day}. {note}', beanie: '{day}. {note}' },
  'choreStars.report.remove.label': { en: 'Remove This Entry', beanie: 'remove this entry' },
  'choreStars.report.remove.title': { en: 'Remove This Entry?', beanie: 'remove this entry?' },
  'choreStars.report.remove.message': {
    en: "The child's stars this week go back to how they were without it.",
    beanie: "the child's stars this week go back to how they were without it.",
  },
  // The wall's stars sheet (#154): a tap on a head in the chore lanes opens one bean's stars.
  'choreStars.wall.headAria': { en: "Open {name}'s Stars", beanie: "open {name}'s stars" },
  'choreStars.wall.title': { en: "{name}'s Stars", beanie: "{name}'s stars" },
  'choreStars.wall.bonusTitle': { en: 'Bonus Stars This Week', beanie: 'bonus stars this week' },
  'choreStars.wall.earned': { en: 'Earned!', beanie: 'earned!' },
  'choreStars.wall.reached.one': {
    en: '{name} reached the weekly reward on {day} with {count} star.',
    beanie: '{name} reached the weekly reward on {day} with {count} star.',
  },
  'choreStars.wall.reached.other': {
    en: '{name} reached the weekly reward on {day} with {count} stars.',
    beanie: '{name} reached the weekly reward on {day} with {count} stars.',
  },
  'choreStars.wall.bare.body': {
    en: 'No reward is set up for {name} yet. A grown-up can add a weekly reward or a special reward in the app, under The Choreboard, then Rewards.',
    beanie:
      'no reward is set up for {name} yet. a grown-up can add a weekly reward or a special reward in the app, under the choreboard, then rewards.',
  },
  'choreStars.wall.off.title': {
    en: 'Stars and Rewards Is Not Turned On',
    beanie: 'stars and rewards is not turned on',
  },
  'choreStars.wall.off.body': {
    en: 'When it is on, every chore ticked here earns a star toward a weekly reward. A grown-up can turn it on in the app, under The Choreboard, then Rewards.',
    beanie:
      'when it is on, every chore ticked here earns a star toward a weekly reward. a grown-up can turn it on in the app, under the choreboard, then rewards.',
  },
  'choreStars.wall.adult.title': { en: 'Stars Are for the Kids', beanie: 'stars are for the kids' },
  'choreStars.wall.adult.body': {
    en: 'Grown-ups and pets do their chores for free.',
    beanie: 'grown-ups and pets do their chores for free.',
  },
  'choreStars.wall.adult.pick': {
    en: 'Tap a child to see their stars.',
    beanie: 'tap a child to see their stars.',
  },
  'choreStars.wall.chip': { en: "Show {name}'s Stars", beanie: "show {name}'s stars" },
} satisfies Record<string, StringEntry>;

/**
 * Plain English strings — unchanged shape, all existing imports continue to work.
 * Derived from STRING_DEFS at module load time.
 */
export const UI_STRINGS = Object.fromEntries(
  Object.entries(STRING_DEFS).map(([k, v]) => [k, v.en])
) as { [K in keyof typeof STRING_DEFS]: string };

/**
 * Beanie-themed overrides — only keys that have a beanie value.
 * Applied as a cosmetic overlay when language is English and beanie mode is on.
 * Never used as a source for translation.
 */
export const BEANIE_STRINGS = Object.fromEntries(
  Object.entries(STRING_DEFS)
    .filter(([, v]) => 'beanie' in v)
    .map(([k, v]) => [k, (v as { en: string; beanie: string }).beanie])
) as Partial<typeof UI_STRINGS>;

export type UIStringKey = keyof typeof STRING_DEFS;

/**
 * Get the English text for a UI string key.
 */
export function getSourceText(key: UIStringKey): string {
  return UI_STRINGS[key];
}

/**
 * Get all UI string keys.
 */
export function getAllKeys(): UIStringKey[] {
  return Object.keys(UI_STRINGS) as UIStringKey[];
}
