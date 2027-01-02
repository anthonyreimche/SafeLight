# Translations

Safelight comes with English, French, German, Simplified Chinese and Traditional Chinese, and with the languages people send in. To translate, you need no code: write on the [Translate page](https://anthonyreimche.github.io/SafeLight/site/translate.html), or in a file as the [user guide](../user/user-guide.md#adding-or-correcting-a-language) says. This page is for people who change the texts, or look after translations.

## Where the texts are

- **The interface:** `src/i18n/locales/<area>/<code>.ts`, with English as the source.
- **The main process** (crash and permission prompts, the macOS menu): `electron/locales/<code>.json`, listed in `index.cjs`.
- **The languages:** `src/i18n/language-list.ts`, one line each. `community` marks one that was sent in, and `translators` holds the names to credit. Preferences, the welcome screen and the website show them.
- **Extensions** keep their texts in [their own repositories](api/i18n.md).

Keep the locale files to plain strings in straight double quotes: the website and the translations workflow read them as text.

## When you change a text

- **Our own languages are complete.** A new English text needs its French, German and both Chinese in the same change, or a test fails.
- **Languages sent in may lack texts.** A new English text shows in English there, and nothing fails.
- **When the meaning of an English text changes,** remove it from the languages that were sent in, unless you can translate it. Nothing else notices that the old translation no longer fits. A changed name in braces does fail a test.

## A translation that was sent in

The Translate page leads to the [Translation form](https://github.com/anthonyreimche/SafeLight/issues/new?template=translation.yml) or to an email. A few corrections are written out as text, which a person can read; anything larger is a language file. Both are checked in the same way.

### On GitHub

The **Translations** workflow checks the corrections or the file by the rules the app uses, answers on the issue, and opens a pull request into `main` from the branch `translation/<issue>`. A new language needs 80% of Safelight's own texts. Editing the issue replaces the pull request's commit, unless someone else has committed to the branch.

### By email

Save the attached file, paste the mail's text into a text file, and give both to one command:

```
node build-scripts/translation-request.mjs --mail mail.txt safelight-pl.json
```

Corrections are in the mail's text, so there is no second file. The command reads `main` from GitHub, checks the texts as the workflow does, and makes a branch `translation/mail-<code>` with one commit. What you have checked out stays as it is, and nothing is pushed. It then prints what was left out, how to read and push the branch, and a link that opens its pull request with the text filled in.

- **The credit and the licence** come from the mail's text: the line `Name for the credits:`, and the sentence that the texts may be used under the GPL v3. Without that text, give `--credit "Ola Nowak"`, and `--licence` once the sender has agreed to it. Without an agreement the command stops.
- **If it can't go in,** the command says why in words you can send back.
- **Open an emailed file with nothing else.** It is a stranger's, like one from an issue: the command only takes plain texts from it.

### Before merging one

- **Read the pull request's text.** For corrections it has a table of each text in English, as it is now, and as it would be. It points out web addresses, and texts that ask for permission.
- **Look for anything that isn't a translation.** A second speaker's agreement is worth asking for, but isn't required.
- **Wait for the checks.** The workflow starts them itself. A correction can make a test fail that quotes the old wording: put the new one in the test, on the same branch.

It ships with the next release made from `main`. To take a name out, edit its line in `language-list.ts`.

## Changing the rules

The rules are in `src/i18n` (`language-file.ts`, `language-review.ts`, `sent-translation.ts`, `sent-as-text.ts` and `locale-source.ts`). The website and the workflow use them as one bundled file. After a change, run `npm run build:translation-rules` and commit `site/translation-rules.js`; a test says when it is out of date. The form is written by `node build-scripts/translation-request.mjs --write-form`.

The page is `site/translate.html`: `translate-work.js` holds what it works with, `translate.js` what it shows. It reads Safelight's texts from `main` on GitHub, and keeps what someone writes in their browser. A new folder in `src/i18n/locales` needs a name in its `PARTS`; a test says so.
