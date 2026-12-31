# Deployment

Remain is a static web app plus one small Cloudflare Pages Function. To run your own copy, connect the repository to a Cloudflare Pages project with the build command `npm run build` and the output folder `dist`. Without the settings below, the app still works on each device; only Google sync and Background are off.

## Google sign-in

The only server code is the helper in `functions/api`, a Cloudflare Pages Function. It keeps people signed in with an encrypted cookie and never sees a journal: the app talks to Google Drive itself.

It needs two settings in the Cloudflare Pages project, under **Settings > Variables and Secrets**, then a new deployment. Never put them in this repository.

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | From Google Cloud, an OAuth client of type "Web application" |
| `GOOGLE_CLIENT_SECRET` | The same client's secret, saved as an encrypted secret |

In Google Cloud: turn on the Google Drive API, use the scope `drive.appdata`, add the redirect address `https://<your site>/api/callback` (for this one, `https://remain-journal.pages.dev/api/callback`), and set the app to **External** and **In production**. In "Testing", Google ends every sign-in after 7 days. Changing the secret signs everyone out.

## Background from Gemini

**Background** in an entry asks Gemini about the scripture. The helper asks with one free key, saves the answer, and gives everyone the saved one. Each person can also ask 2 questions about each scripture; those answers stay on their device. Only signed-in people can ask, each for up to 30 new answers a day in all. Until it's set up, the app says Background isn't ready yet.

It needs two more things in the Cloudflare Pages project, then a new deployment:

| Where | Name | Value |
|---|---|---|
| **Variables and Secrets** | `GEMINI_API_KEY` | A key from Google AI Studio, saved as an encrypted secret |
| **Bindings** | `BACKGROUNDS` | A KV namespace, where the answers are kept |

Leave billing off in the key's Google project, so it can't cost anything. To replace one wrong answer, delete its `background:1:…` key (`background:1:id:…` for Indonesian) in the KV namespace. Devices that already opened it keep their copy.

Google's terms for Gemini say 18 or older, not for consumer use, and the paid version for apps offered in the EU, UK or Switzerland. Check them before inviting many people.

## Releases

The version in `package.json` is the one shown in Settings and on the privacy pages. To release: add it to `CHANGELOG.md`, update the badge in `README.md`, run `npm version 1.1.0 --no-git-tag-version`, commit, tag the commit `v1.1.0`, then push both. Cloudflare deploys every push to `main`. The version of the export file (`src/sync.ts`) is separate.
