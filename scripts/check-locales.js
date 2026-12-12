// check-locales.js - Usage: node scripts/check-locales.js <lang>. Compares a locale with en.json:
// Compare a locale file with en.json: base keys (plural suffix removed), required plural
// categories for the language, empty strings, and {{placeholders}}.
const fs = require('fs');
const lang = process.argv[2];
const dir = require("path").join(__dirname, "..", "src", "i18n", "locales") + "/";
const en = JSON.parse(fs.readFileSync(dir + 'en.json', 'utf8'));
const loc = JSON.parse(fs.readFileSync(dir + lang + '.json', 'utf8'));
const SUF = /_(zero|one|two|few|many|other)$/;
const flat = (o, p = '', out = {}) => { for (const [k, v] of Object.entries(o)) { const key = p ? `${p}.${k}` : k; if (typeof v === 'string') out[key] = v; else flat(v, key, out); } return out; };
const fe = flat(en), fl = flat(loc);
const base = (f) => { const m = {}; for (const k of Object.keys(f)) { const b = k.replace(SUF, ''); (m[b] ??= []).push(k); } return m; };
const be = base(fe), bl = base(fl);
const cats = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
const errs = [];
for (const b of Object.keys(be)) {
  if (!bl[b]) { errs.push('missing ' + b); continue; }
  const plural = be[b].some((k) => SUF.test(k));
  if (plural) for (const c of cats) if (!(`${b}_${c}` in fl)) errs.push(`missing plural ${b}_${c}`);
}
for (const b of Object.keys(bl)) if (!be[b]) errs.push('extra ' + b);
const ph = (s) => (s.match(/\{\{\w+\}\}/g) || []).sort().join(',');
for (const [k, v] of Object.entries(fl)) {
  if (!v.trim()) errs.push('empty ' + k);
  const ek = fe[k] ?? fe[k.replace(SUF, '_other')];
  if (ek !== undefined) { const a = new Set(ph(v).split(',').filter(Boolean)); for (const p of ph(ek).split(',').filter(Boolean)) if (!a.has(p) && p !== '{{count}}') errs.push(`placeholder ${p} missing in ${k}`); }
}
console.log(lang, errs.length ? errs.join('\n') : 'OK', '| plural categories:', cats.join(','));
process.exit(errs.length ? 1 : 0);
