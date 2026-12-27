# Remain //

A simple Bible journal, with a tracker for the chapters you've read. It's an installable web app (PWA) for Android and PC. Your journal stays on your device. If you sign in with Google, it's also kept in a hidden folder in your own Google Drive, so all your devices match.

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

## Google sign-in

The only server code is the sign-in helper in `functions/api`, a Cloudflare Pages Function. It keeps people signed in with an encrypted cookie and never sees a journal: the app talks to Google Drive itself.

It needs two settings in the Cloudflare Pages project, under **Settings > Variables and Secrets**, then a new deployment. Never put them in this repository.

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | From Google Cloud, an OAuth client of type "Web application" |
| `GOOGLE_CLIENT_SECRET` | The same client's secret, saved as an encrypted secret |

In Google Cloud: turn on the Google Drive API, use the scope `drive.appdata`, add the redirect address `https://remain-journal.pages.dev/api/callback`, and set the app to **External** and **In production**. In "Testing", Google ends every sign-in after 7 days. Changing the secret signs everyone out.

## Rules worth knowing

- **Syncing:** each device writes only its own `journal-<device>.json` in Drive, reads everyone's, and merges them like an import. Photos are separate files, sent before the entries that show them.
- **Signing out** removes the journal from that device, but only once every change is in Google or in an exported file.
- **Numbers** count entries within a calendar year, in the order they were written. They only change if two devices used the same number, or an entry moves to another year.
- **The streak** counts days in a row with an entry, by the entry's date, so a late entry repairs it. Reading without writing doesn't count.
- **Writing** is saved as Markdown. Entries without `format: 'md'` are older plain text.
- **Photos** are shrunk to about 300 KB and kept apart from the text, which refers to them as `![](photo:<id>)`. Ones no entry or draft uses are deleted.
- **The backup reminder** appears after 10 entries written on a device since its last export. "Later" hides it for a week. It stays away while syncing works.
- **Search** finds entries containing every word typed (from the start of a word), or that include the scripture typed. It ignores capitals and accents.
- **The next scripture** follows the first passage of the entry written last.
- **The tracker** ticks a chapter once journal entries cover every verse, or when it's ticked by hand.
- **Import** adds to the journal, and so does syncing. If an entry was edited on both devices, both versions are kept.
- **Changing the database:** never edit a released version in `src/db.ts`; add a new one.

## Where things are

| Path | Contents |
|---|---|
| `about.html` | About and privacy, which Google's sign-in setup links to. Keep it true when the use of Google data changes |
| `src/screens` | Journal, entry, search, pickers, tracker, sync and backup |
| `src/db.ts` | Local database, numbering and saving |
| `src/sync.ts` | Export file and merging |
| `src/cloud.ts` | Syncing with Google, signing in and out |
| `src/lib/drive.ts` | Requests to Google Drive and the sign-in helper |
| `functions/api` | The sign-in helper, which runs on Cloudflare |
| `src/lib/passages.ts` | Passage labels, picking and tracker sums |
| `src/lib/richText.ts` | Formatted text to Markdown and back |
| `src/lib/streak.ts` | Current and longest streak |
| `src/lib/search.ts` | Finding entries by word or scripture |
| `src/lib/photos.ts` | Shrinking and saving a photo |
| `src/lib/backup.ts` | When to show the backup reminder |
| `src/data/books.ts` | Books, chapters and verse counts |
