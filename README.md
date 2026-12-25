# Family Lists

Installable phone app (Android) for shopping, meds and to-do lists. Works offline; syncs item by item
to a Google Sheet through a small Apps Script (`apps-script/Code.gs`). The lists themselves live only
in the owner's private Google Sheet - nothing personal is stored in this repository.

Live: https://drgnlvrs.github.io/family-lists/

- The plain link is the public one: no Paraiso II choices, only "This device only".
- `?family` at the end adds the admin and owner/Office sign-ins (`FAMILY` in `index.html`). A device that opened it,
  or was already signed in that way, keeps them.

## Files

| File | What it does |
|---|---|
| `index.html` | The app: lists, sections, items, groups, sharing, export, Info guide (English + Spanish). |
| `chat.js`, `chat.css` | List & Item Chat (see below). Uses the app's own helpers (`window.FL`); the app calls it through `window.FLC`. |
| `chat-photo.js` | Chat photos: upright, straightened, cropped and resized on the phone before sending. |
| `sw.js` | Offline copy of the app files. Bump `VERSION` whenever an app file changes. |
| `apps-script/Code.gs` | The sheet script: sign-in, groups, sync. |
| `apps-script/Chat.gs` | The sheet script's chat part (a second file in the same Apps Script project). |

## Shopping mode (Dec 24, 2026)

Switch at the top of every list (`U.shop`, per list, per device, not synced): shows only unchecked items and drops
finished sections. Each section's own Hide setting is left alone, and Undo never flips the switch.

## Deploying the sheet script (automatic since Dec 5, 2026)

Nobody pastes the script by hand any more. After pushing a change to `apps-script/`, run the dashboard repo's
"More deploys" workflow with target `lists`:

    gh api -X POST repos/drgnlvrs/paraiso-code/actions/workflows/more-deploys.yml/dispatches -f ref=main -f 'inputs[target]=lists'

The Paraiso Deployer copies `Code.gs` + `Chat.gs` into the "Family Lists Sync" project, keeps its own settings lines
(ACCESS_KEY, DASHBOARD_URL, DASH_SECRET, DASHBOARD_SHEET_ID - never in GitHub) and moves the web app to a new version
(same link). Nothing changed = no new version.

## List & Item Chat (Dec 5, 2026)

Live for everyone who uses Lists. (`CHAT_ADMIN_ONLY = true` in `apps-script/Chat.gs` would make it admin only again.)

- Every list in a shared group has a **List chat**; every item can have its own **item talk** (tap "+ talk" next to it).
  Personal (unshared) lists have no chat. Everyone in the group can use its chats, hidden lists included.
- Text, emojis (the dashboard chat's emoji list), photos, links with a preview card, voice-to-text (the phone's or
  browser's free speech typing, no recordings), quick replies, a time on every message, "Seen" with its time,
  typing indicator, days that fold up.
- Search updates as you type over the list chat and all its item talks, with filters (All, List chat, Item chats,
  Photos, Links); tap a result to jump to the message.
- No notifications, only unread counts (Lists button in the dashboard and the installed app's icon where the phone
  supports it, each list, the Chat button, the tabs, each item). A message marked **Urgent** sends a push to
  everyone else in the group through the dashboard's notify (the same one group invites use).
- Deleting an item deletes its talk (Undo brings both back).
- Phone: chat opens full screen. Computer/tablet (760 px and wider): the list moves to a narrow left column and the chat
  fills the right while it is open.
- Stored in each group's sheet (tabs `Chat`, `ChatSeen`); photos in Drive "Paraiso Dashboard / Family Lists / Chat photos"
  (private; each device downloads a photo once and keeps it). No cleanup.

## Public copy: https://my-lists.github.io (Dec 24, 2026)

The link for people outside the family. Repo `My-Lists/my-lists.github.io`, generated from this app:

    python3 public/build.py ../my-lists.github.io    # bump VERSION in build.py first, then commit and push both repos

`public/build.py` takes out the owner's sheet, dashboard, groups and chat, and stops if a private word is left.
`public/drive.js` saves lists in each person's own Google Drive and shares them (one list, or all lists).
Google project "My Lists" (`my-lists-518803`, billing off, scope drive.file only). No server and no secret in the code.
