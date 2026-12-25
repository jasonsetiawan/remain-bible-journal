# Bible Journal

A simple journal for Bible reading, with a tracker for the chapters you've read. It's an installable web app (PWA) for Android and PC. Your journal stays on each device: there is no account or server.

## Run it

Needs [Node.js](https://nodejs.org) LTS.

```
npm install
npm run dev
```

To open it on a phone on the same Wi-Fi, run `npm run build`, then `npm run phone`, and open the "Network" address it prints. Over Wi-Fi it can't be installed or used offline, because browsers require https for that.

## Test it

```
npm test            # numbering, passages, tracker and sync
npm run build
npm run test:e2e    # the built app, in Microsoft Edge
```

## Rules worth knowing

- **Numbers** count entries within a calendar year, in the order they were written. They only change if two devices used the same number, or an entry moves to another year.
- **The next scripture** follows the first passage of the entry written last.
- **The tracker** ticks a chapter once journal entries cover every verse, or when it's ticked by hand.
- **Import** adds to the journal. If an entry was edited on both devices, both versions are kept.
- **Changing the database:** never edit a released version in `src/db.ts`; add a new one.

## Where things are

| Path | Contents |
|---|---|
| `src/screens` | Journal, entry, pickers, tracker, export and import |
| `src/db.ts` | Local database, numbering and saving |
| `src/sync.ts` | Export file and merging |
| `src/lib/passages.ts` | Passage labels, picking and tracker sums |
| `src/data/books.ts` | Books, chapters and verse counts |
