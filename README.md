<div align="center">

<img src="public/icon.svg" width="88" alt="Remain icon">

# Remain //

**A quiet journal for your Bible reading.**

Write what you read, follow a plan, and see how far you've come.<br>
Private by design, and works offline on your phone and computer.

[![Version](https://img.shields.io/badge/version-1.0.0-050505)](CHANGELOG.md)
[![License: GPL v3](https://img.shields.io/badge/license-GPL%20v3-050505)](LICENSE)
![Installable web app](https://img.shields.io/badge/PWA-installable-050505)
![Languages](https://img.shields.io/badge/languages-English%20%7C%20Indonesia-050505)

### [Open Remain](https://remain-journal.pages.dev)

</div>

<br>

<table align="center">
  <tr>
    <td align="center"><img src="docs/screenshots/journal.png" width="260" alt="Journal screen with a six day streak, the next reading and recent entries"><br><sub><b>Journal</b></sub></td>
    <td align="center"><img src="docs/screenshots/entry.png" width="260" alt="Writing an entry about John 15"><br><sub><b>Write</b></sub></td>
    <td align="center"><img src="docs/screenshots/background.png" width="260" alt="Background on John 15, with short notes on when, who and where"><br><sub><b>Background</b></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/tracker.png" width="260" alt="Tracker with a reading plan and the share of the Bible read"><br><sub><b>Tracker</b></sub></td>
    <td align="center"><img src="docs/screenshots/plans.png" width="260" alt="List of five reading plans"><br><sub><b>Reading plans</b></sub></td>
    <td align="center"><img src="docs/screenshots/indonesian-light.png" width="260" alt="Journal screen in Indonesian and light mode"><br><sub><b>Indonesian, light mode</b></sub></td>
  </tr>
</table>

<p align="center"><sub>Screenshots use sample entries and a sample background.</sub></p>

## Features

- **Journal.** Numbered entries with a title, formatting, photos and any number of scriptures. Quiet day? Write a note without one.
- **Streak and calendar.** See the days you wrote, and open or fill in any of them.
- **Tracker.** Chapters you write about are ticked for you. Add others by hand and watch your progress through the whole Bible.
- **Reading plans.** Five plans, from 30 days to a year. Miss a day and the plan waits. Switch plans without losing your place.
- **Background.** One tap gives short, factual context for a scripture, written by Google's Gemini, with room for two questions of your own.
- **Search.** Find entries by word, title or scripture, such as `John 15` or `Yohanes 15`.
- **Sync, if you want it.** Sign in with Google to keep your devices the same, or move your journal by file.
- **English and Indonesian.** The app and Background each have their own language, with verse numbers for English Bibles and Terjemahan Baru.

Remain doesn't include the Bible text. It's made to sit beside the Bible you already read.

## Install

Open **[remain-journal.pages.dev](https://remain-journal.pages.dev)**, then:

| Device | How |
|---|---|
| **Android** (Chrome) | Menu **⋮**, then **Add to Home screen** or **Install app** |
| **Windows, Mac, Linux** (Chrome or Edge) | The install icon in the address bar |

No account is needed to start writing.

## Privacy

- Your journal is stored **on your device**. There are no ads and no tracking.
- If you sign in, it's also saved in a hidden folder in **your own Google Drive**. Remain can't see your other files.
- Remain's server never receives your journal.
- Background sends Google the scripture's name, your chosen language and any question you ask, **never your entries**. Its answers are written by AI and can be wrong.

Read the full [privacy page](https://remain-journal.pages.dev/about.html).

## Built with

React, TypeScript and Vite, with Dexie for local storage, Tiptap for writing and Zod for checking files. Google sign-in and Background use one small Cloudflare Pages Function. Tested with Vitest and Playwright.

## Development

You need [Node.js](https://nodejs.org) LTS.

```bash
git clone https://github.com/jasonsetiawan/remain-bible-journal.git
cd remain-bible-journal
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app for development |
| `npm run build` | Checks types and builds to `dist` |
| `npm test` | Runs the logic tests |
| `npm run test:e2e` | Tests the built app in Microsoft Edge |

**More detail:** [Development](docs/DEVELOPMENT.md) covers the rules and code layout, [Deployment](docs/DEPLOYMENT.md) covers hosting, Google and Gemini, and the [Changelog](CHANGELOG.md) lists each release.

## License

Copyright (C) 2026 jasonsetiawan

Remain is free software under the [GNU General Public License](LICENSE), version 3 or later. You can use, change and share it. If you share a changed version, you must share its source code under the same license. It comes without any warranty.

The libraries it uses and the Inter font keep their own licenses.
