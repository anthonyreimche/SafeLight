# Translations

Safelight comes with English, French, German, Simplified Chinese and Traditional Chinese, and with the languages people send in. To translate, you need no code: the [user guide](../user/user-guide.md#adding-or-correcting-a-language) says how, and the [Translate page](https://anthonyreimche.github.io/SafeLight/site/translate.html) takes the file. This page is for people who change the texts, or look after translations.

## Where the texts are

- **The interface:** `src/i18n/locales/<area>/<code>.ts`, with English as the source.
- **The main process** (crash and permission prompts, the macOS menu): `electron/locales/<code>.json`, listed in `index.cjs`.
- **The languages:** `src/i18n/language-list.ts`, one line each. `community` marks one that was sent in, `needsReader` one that no native speaker has read, and `translators` holds the names to credit. Preferences, the welcome screen and the website show them.
- **Extensions** keep their texts in [their own repositories](api/i18n.md).

Keep the locale files to plain strings in straight double quotes: the website and the translations workflow read them as text.

## When you change a text

- **Our own languages are complete.** A new English text needs its French, German and both Chinese in the same change, or a test fails.
- **Languages sent in may lack texts.** A new English text shows in English there, and nothing fails.
- **When the meaning of an English text changes,** remove it from the languages that were sent in, unless you can translate it. Nothing else notices that the old translation no longer fits. A changed name in braces does fail a test.

## A translation that was sent in

Someone fills in the [Translation form](https://github.com/anthonyreimche/SafeLight/issues/new?template=translation.yml). The **Translations** workflow checks the file by the rules the app uses, answers on the issue, and opens a pull request into `main` from the branch `translation/<issue>`. A new language needs 80% of Safelight's own texts. Editing the issue replaces the pull request's commit, unless someone else has committed to the branch.

Before merging one:

- **Read the pull request's text.** For corrections it has a table of each text in English, as it is now, and as it would be. It points out web addresses, and texts that ask for permission.
- **Look for anything that isn't a translation.** A second speaker's agreement is worth asking for, but isn't required.
- **Wait for the checks.** The workflow starts them itself. A correction can make a test fail that quotes the old wording: put the new one in the test, on the same branch.

It ships with the next release made from `main`. To take a name out or mark a language as read, edit its line in `language-list.ts`.

## Changing the rules

The rules are in `src/i18n` (`language-file.ts`, `language-review.ts`, `sent-translation.ts` and `locale-source.ts`). The website and the workflow use them as one bundled file. After a change, run `npm run build:translation-rules` and commit `site/translation-rules.js`; a test says when it is out of date. The form is written by `node build-scripts/translation-request.mjs --write-form`.
