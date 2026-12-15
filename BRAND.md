# Owl Scanner brand guide

How Owl Scanner looks, sounds and is named, and how the next products of the same
company should follow it. Owl Scanner has its own identity: never copy the design, logo,
wording, feature names or assets of another scanner app.

## 1. Architecture

```
<COMPANY NAME>            the legal owner (src/config/brand.ts COMPANY, NEEDS ME)
└── Owl                   product family (BRAND.productLine)
    └── Owl Scanner       this app: "Owl Scanner by <COMPANY NAME>"
        └── Owl Pro       its paid plan (src/config/plans.ts PRO_PLAN_NAME)
```

- Where the company is shown: About screen (with the legal notice / Impressum), the settings
  footer, the paywall footer, the store listing ("Developer" field) and the legal pages in
  `docs/web/`. While `COMPANY.name` is empty the app shows only "Owl Scanner" and the About
  screen says the company details are not complete yet.
- Single sources: company and legal URLs in `src/config/brand.ts`; plan names, price and the
  daily limit in `src/config/plans.ts`; colours, type, spacing in `src/theme/`.

## 2. Naming

- App: **Owl Scanner** (two words, both capitalised). Never "OwlScanner" or "Owl-Scanner"
  in visible text (the package id `com.owlscanner.app` is technical only).
- Plan: **Owl Pro**. The free plan is just "Free".
- Features are named in plain words of our own: Toolbox, Vault (hidden documents behind the
  fingerprint), Trash, Read text, Translate, Join PDFs, Password lock, Shrink size, Save as
  pictures, Long image, night-owl mode (dark theme). Test a new name by asking: would a person say it
  out loud? Does another scanner app already use it? If yes to the second, pick another.
- Product names and "Owl Pro" are never translated; feature names are.

## 3. Voice

- Friendly, calm, short. Like a helpful night-owl friend, not a robot and not a salesman.
- Say what happened and what to do next: "Server not reachable. Your documents are safe on
  this phone. Try again later."
- Informal "you" (de "du", fr "tu", es "tú"). No exclamation marks in errors. No jargon
  ("OCR" only next to "read text"). No dark patterns: "Stay on the free plan" is always offered next to
  the subscribe button.
- Owly moods for illustrations: curious (onboarding), focused (scanning, busy), proud
  (done, success), sleepy (empty states at night), concerned (errors, never scared or angry).

## 4. Logo

- The owl in `src/components/OwlLogo.tsx`: a round night owl with ear tufts, two large
  amber-ringed eyes and a small scan frame on its belly. App icons, adaptive icon, splash
  and notification icon are generated from the same geometry by `npm run icons`
  (`scripts/generate-icons.mjs`); change both together.
- Keep clear space of at least a quarter of the logo size around it. Do not recolour,
  stretch, rotate or add effects other than the soft amber halo.
- The centre tab button is the "owl eye" (`OwlEyeScanButton`): an amber eye whose pupil
  looks around. It is a signature element; do not reuse it for other actions.

## 5. Colour tokens (src/theme/colors.ts)

| Token | Dark (night owl) | Use |
|---|---|---|
| background | `#0E1420` deep navy | screens |
| surface / surfaceRaised | `#162033` / `#1E2A40` | cards, sheets |
| accent | `#FFB020` amber | primary actions, the owl's eyes, active tab |
| secondary | `#2DD4BF` teal | links, secondary actions, info accents |
| text / textMuted / textFaint | `#F4F1EA` / `#A3ADC2` / `#6B7690` | text levels |
| danger / success | `#F87171` / `#4ADE80` | delete, errors / confirmations |

The light theme (default) uses a warm off-white background (`#FAF7F2`) with the same amber
and teal; text accents switch to their higher-contrast variants (`accentText`,
`secondaryText`). Screens never hard-code colours: always `colors.<token>`.

Shape and type: 20 px card radius, pill buttons, soft shadows and an amber glow on hero
elements; the platform system font with heavy weights for titles (`src/theme/typography.ts`).

## 6. Checklist for a future product of the family

- [ ] Name: "Owl <Thing>" in plain words, checked against existing apps and trademarks.
- [ ] Reuse `src/theme` tokens; one new accent colour at most, tested in light and dark.
- [ ] Mascot: the same owl in a new pose or with a prop, never a different owl.
- [ ] `brand.ts` copied: same COMPANY block, own `appName`, legal pages under the product's
      own URL path.
- [ ] Same voice rules and all 11 languages from day one (`__tests__/locales.test.ts`).
- [ ] Same cost rule: free services and on-device processing first; no paid API.
- [ ] Store listing: "<Product> by <COMPANY NAME>", privacy policy and delete-account URL.
