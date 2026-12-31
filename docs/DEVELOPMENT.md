# Development

## Run it

Needs [Node.js](https://nodejs.org) LTS.

```
npm install
npm run dev
```

To open it on a phone on the same Wi-Fi, run `npm run build`, then `npm run phone`, and open the "Network" address it prints. Over Wi-Fi it can't be installed or used offline, because browsers require https for that.

## Test it

```
npm test            # numbering, passages, tracker, sync and sign-in
npm run build
npm run test:e2e    # the built app, in Microsoft Edge
```

## Rules worth knowing

- **Languages:** the app is in English and Indonesian, and Background has its own setting. Both stay on the device; until someone chooses, the app follows the device's language. Writing is never translated. The words are in `src/text.ts`, where a missing translation doesn't compile.
- **Verse numbers:** Terjemahan Baru (TB and TB2) numbers 94 chapters differently from the KJV, mostly psalms whose heading counts as verse 1. Verses up to the higher count can be picked, and a chapter is read once as many verses as the lower count are covered.
- **Syncing:** each device writes only its own `journal-<device>.json` in Drive, reads everyone's, and merges them like an import. Photos are separate files, sent before the entries that show them.
- **Signing out** removes the journal from that device, but only once every change is in Google or in an exported file.
- **Numbers** count entries within a calendar year, in the order they were written. They only change if two devices used the same number, or an entry moves to another year.
- **A note** is an entry without a scripture. It has no number (0 in the data) and doesn't tick chapters or move your place, but its day counts for the streak. Adding a scripture gives it the next number; removing the last one takes the number away.
- **The streak** counts days in a row with an entry or a note, by the entry's date, so a late entry repairs it. Reading without writing doesn't count.
- **Writing** is saved as Markdown. Entries without `format: 'md'` are older plain text.
- **Photos** are shrunk to about 300 KB and kept apart from the text, which refers to them as `![](photo:<id>)`. Ones no entry or draft uses are deleted.
- **The backup reminder** appears after 10 entries written on a device since its last export. "Later" hides it for a week. It stays away while syncing works.
- **Search** finds entries containing every word typed (from the start of a word), or that include the scripture typed. It ignores capitals and accents.
- **The next scripture** is the plan's next reading. Without a plan, it follows the first passage of the entry written last.
- **Reading plans** (`src/lib/plans.ts`) are premade and followed one at a time. Switching keeps the old plan's place. A day is done once its whole reading has been written about since the plan was chosen, or with "Mark as read", which also ticks its chapters. A missed day waits. Never change the days or books of a plan people follow, since their place is a day number.
- **The tracker** ticks a chapter once journal entries cover every verse, or when it's ticked by hand.
- **Import** adds to the journal, and so does syncing. If an entry was edited on both devices, both versions are kept.
- **Updates** install by themselves when the app is reopened or returned to, but only on the Journal or Tracker screen (`src/update.ts`).
- **Changing the database:** never edit a released version in `src/db.ts`; add a new one.

## Where things are

| Path | Contents |
|---|---|
| `about.html`, `tentang.html` | About and privacy in English and Indonesian, which Google's sign-in setup links to. Keep it true when the use of Google data changes |
| `src/screens` | Journal, entry, search, pickers, tracker, plans and settings, with sync and backup |
| `src/text.ts` | The app's words in both languages |
| `src/lib/language.ts` | The two language settings |
| `src/db.ts` | Local database, numbering and saving |
| `src/sync.ts` | Export file and merging |
| `src/cloud.ts` | Syncing with Google, signing in and out |
| `src/lib/drive.ts` | Requests to Google Drive and the sign-in helper |
| `functions/api` | The helper for sign-in and backgrounds, which runs on Cloudflare |
| `server/background.ts` | What Gemini is asked, the limits and saved answers |
| `src/background.ts` | Backgrounds and answers on the device |
| `src/lib/passages.ts` | Passage labels, picking and tracker sums |
| `src/lib/plans.ts` | The reading plans and each day's reading |
| `src/lib/richText.ts` | Formatted text to Markdown and back |
| `src/lib/streak.ts` | Current and longest streak |
| `src/lib/search.ts` | Finding entries by word or scripture |
| `src/lib/photos.ts` | Shrinking and saving a photo |
| `src/lib/backup.ts` | When to show the backup reminder |
| `src/data/books.ts` | Books, chapters and verse counts |
