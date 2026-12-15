# Translation review

Owl Scanner ships 11 languages. All texts except English were written by the AI
assistant during development. **Have a native speaker review every language before the
store release.** This file says what to check and how.

## Files and checks

- One JSON file per language in `src/i18n/locales/` (about 614 texts each, same keys as `en.json`).
- `npm test` runs `__tests__/locales.test.ts`. It fails on missing, extra or empty keys,
  missing plural forms (for example Arabic needs zero/one/two/few/many/other), lost or
  invented `{{placeholders}}`, and languages that are not registered in `src/i18n/index.ts`.
- To check a single language quickly: `node scripts/check-locales.js de`
- Reviewers only change the text on the right side of each line. Keep `{{name}}` style
  placeholders exactly as they are, and keep the keys.

## Status per language

| Code | Language | Direction | Plural forms | Review status |
|------|----------|-----------|--------------|---------------|
| en | English | LTR | one, other | source text |
| de | Deutsch | LTR | one, other | not reviewed |
| ur | اردو | RTL | one, other | not reviewed |
| es | Español | LTR | one, many, other | not reviewed |
| fr | Français | LTR | one, many, other | not reviewed |
| pt | Português (Brazilian wording) | LTR | one, many, other | not reviewed |
| ru | Русский | LTR | one, few, many, other | not reviewed |
| zh | 简体中文 | LTR | other | not reviewed |
| hi | हिन्दी | LTR | one, other | not reviewed |
| ar | العربية | RTL | zero, one, two, few, many, other | not reviewed |
| id | Bahasa Indonesia | LTR | other | not reviewed |

When a language has been reviewed, change its status to "reviewed by <initials>, <date>".

## What reviewers should look at

1. **Tone**: friendly and short, informal "you" where the language allows it (de "du",
   fr "tu", es "tú", pt "você", ru "вы" is fine for system messages).
2. **Product names stay as they are**: "Owl Scanner", "Owl Pro". Do not translate them.
3. **Our own feature names**: the app uses its own words (for example "Vault" for hidden
   documents, "Toolbox", "night-owl mode"). Translate their meaning, do not borrow the
   names of other scanner apps.
4. **Legal and account texts** (`auth`, `account`, `paywall` sections): must be exact. The
   price is inserted automatically (`{{price}}`); never type a price into a translation.
5. **Length**: buttons and chips have little room. Prefer short words; the app wraps long
   labels, but two short lines read better than one cut-off word.
6. **Plural forms**: check the numbers 0, 1, 2, 5, 11 and 21 in Russian and Arabic.
7. **Right to left (ar, ur)**: read the screens on a phone. Numbers, e-mail addresses and
   file names inside Arabic or Urdu sentences should stay readable.

## How to test a language on a phone

Settings > Language > pick the language. The app switches at once. After switching
between a left-to-right and a right-to-left language, Settings shows "Restart now", which
also mirrors the system back gesture.
