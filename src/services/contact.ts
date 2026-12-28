// contact.ts - Finds contact details in the text of a business card and writes them as a
// contact file (vCard 3.0). Pure functions; saving and sharing is in contactShare.ts.
// Reading a card is guesswork, so the user always checks the fields before saving.

export type Contact = {
  name: string;
  jobTitle: string;
  company: string;
  phone: string;
  phone2: string;
  email: string;
  website: string;
  address: string;
};

export const EMPTY_CONTACT: Contact = {
  name: '', jobTitle: '', company: '', phone: '', phone2: '', email: '', website: '', address: '',
};

// Text reading sometimes puts a space next to the @ sign.
const EMAIL = /[\p{L}\d._%+-]+ ?@ ?[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/u;
const WEBSITE = /(?:https?:\/\/|www\.)[^\s,;]+|(?<![@\p{L}\d.-])[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.(?:com|net|org|info|biz|io|app|eu|de|at|ch|uk|fr|es|pt|br|mx|ru|cn|in|pk|id|sa|ae|eg)(?![\p{L}\d])(?:\/[^\s,;]*)?/iu;
const PHONE = /\+?\(?\d[\d\s()./-]{5,}\d/g;
const FAX = /(?:fax|факс|传真|फ़ैक्स|फैक्स|فاكس|فیکس|(?:^|[\s|])f)\s*[.:]?\s*$/iu;

const COMPANY =
  /(?<!\p{L})(?:gmbh|mbh|ag|ug|kg|ohg|gbr|e\.? ?k\.|e\.? ?v\.|ltd|limited|llc|llp|inc|corp|corporation|company|co\.|plc|s\.?a\.?r\.?l|s\.a\.|sas|s\.l\.|ltda|pvt|pt|cv|ооо|ао|зао|ип)(?!\p{L})|公司|集团|شركة|مؤسسة|کمپنی|لمیٹڈ|कंपनी|लिमिटेड/iu;
const JOB =
  /(?:manager|director|engineer|developer|designer|consultant|assistant|officer|president|founder|owner|head of|sales|marketing|lawyer|attorney|architect|accountant|editor|professor|geschäftsführ|leiter|berater|inhaber|entwickler|ingenieur|vertrieb|anwalt|architekt|gerente|directora?|ingenier|abogad|consultora?|directeur|directrice|ingénieur|responsable|avocat|conseiller|diretora?|engenheir|advogad|директор|менеджер|инженер|руководитель|юрист|经理|总监|工程师|主任|总裁|律师|प्रबंधक|निदेशक|इंजीनियर|مدير|مهندس|محام|رئيس|مینیجر|ڈائریکٹر|انجینئر|وکیل|manajer|direktur|insinyur|pengacara|(?<!\p{L})(?:ceo|cto|cfo|coo)(?!\p{L}))/iu;
const STREET =
  /(?:stra(?:ß|ss)e|str\.|weg \d|platz|allee|street|avenue|boulevard|(?<!\p{L})(?:road|rd|st|ave|lane|blvd|suite|floor|rue|calle|avenida|av\.|rua|jalan|jl\.|plaza|ул\.|улица|проспект|пр-т)(?!\p{L})|路|街|大厦|شارع|طريق|سڑک|روڈ|मार्ग|रोड|सड़क|नगर)/iu;
/** A postcode next to a place name, e.g. "10115 Berlin", "SW1A 1AA", "NY 10001". */
const POSTCODE = /(?<!\d)\d{4,6}(?:-\d{3,4})?,?\s+\p{L}{2,}|\p{L}{2,},?\s+\d{5,6}(?!\d)|\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/u;

/** Mail services say nothing about the company of the card's owner. */
const FREE_MAIL = /^(?:gmail|googlemail|yahoo|hotmail|outlook|live|icloud|gmx|web|t-online|aol|mail|proton|protonmail|yandex|qq|163)\./i;

/** Arabic and Persian digits -> 0-9, so numbers can be dialled. */
const plainDigits = (text: string): string =>
  text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));

const letters = (text: string): string => text.toLocaleLowerCase('en').replace(/[^\p{L}\d]/gu, '');

/** How much a line looks like a person's name; 0 = not a name. */
function nameScore(line: string, mailbox: string): number {
  if (/[\d@:/|&]/.test(line)) return 0;
  const words = line.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const cjk = /^[\p{Script=Han}·\s]{2,8}$/u.test(line);
  if (!cjk && (words.length < 1 || words.length > 5)) return 0;
  let score = cjk || (words.length >= 2 && words.length <= 4) ? 2 : 1;
  // Scripts with capital letters: names start with them.
  if (/\p{Lu}/u.test(line) && words.every((w) => /^\p{Lu}/u.test(w) || w.length <= 3)) score += 1;
  if (/^(?:dr|prof|mr|mrs|ms|herr|frau|dipl)\b/i.test(line)) score += 2;
  // "jane.doe@..." confirms the name "Jane Doe".
  if (mailbox && words.some((w) => letters(w).length > 2 && mailbox.includes(letters(w)))) score += 4;
  return score;
}

/** Best guess of the contact on a card from its recognised text. */
export function parseContact(text: string): Contact {
  const contact: Contact = { ...EMPTY_CONTACT };
  const lines = plainDigits(text)
    .split(/\r?\n/)
    .map((line) => line.replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const phones: string[] = [];
  const rest: string[] = [];

  for (const line of lines) {
    let left = line;
    let used = false;
    const email = left.match(EMAIL);
    if (email) {
      contact.email ||= email[0].replace(/ /g, '');
      left = left.replace(email[0], ' ');
      used = true;
    }
    const website = left.match(WEBSITE);
    if (website) {
      contact.website ||= website[0].replace(/[.,]+$/, '');
      left = left.replace(website[0], ' ');
      used = true;
    }
    let end = 0;
    for (const match of left.matchAll(PHONE)) {
      const digits = match[0].replace(/\D/g, '').length;
      // 7 to 15 digits; dates such as 01.02.2024 are not numbers to call.
      if (digits < 7 || digits > 15 || /^\d{1,2}[./]\d{1,2}[./]\d{4}$/.test(match[0])) continue;
      if (!FAX.test(left.slice(end, match.index))) phones.push(match[0].replace(/\s+/g, ' ').trim());
      end = match.index + match[0].length;
      used = true;
    }
    if (!used) rest.push(line);
  }
  [contact.phone = '', contact.phone2 = ''] = [...new Set(phones)];

  const address: string[] = [];
  const open: string[] = [];
  for (const line of rest) {
    if (!contact.company && COMPANY.test(line)) contact.company = line;
    else if (!contact.jobTitle && JOB.test(line)) contact.jobTitle = line;
    else if ((STREET.test(line) && (/\d/.test(line) || address.length === 0)) || POSTCODE.test(line)) address.push(line);
    else open.push(line);
  }
  contact.address = address.slice(0, 3).join(', ');

  const [box = '', domain = ''] = contact.email.split('@');
  const mailbox = letters(box);
  let best = -1;
  let bestScore = 0;
  open.forEach((line, i) => {
    const score = nameScore(line, mailbox);
    if (score > bestScore) [best, bestScore] = [i, score];
  });
  if (best >= 0) contact.name = open.splice(best, 1)[0];

  if (!contact.company) {
    // A line that matches the web address is the company ("Blue Fox" and bluefox.com).
    const site = contact.website.replace(/^https?:\/\//i, '').replace(/^www\./i, '') || (FREE_MAIL.test(domain) ? '' : domain);
    const key = letters(site.split('.')[0]);
    if (key.length > 2) contact.company = open.find((line) => letters(line).length > 2 && (letters(line).includes(key) || key.includes(letters(line)))) ?? '';
  }
  return contact;
}

/** Something to save: a contact needs at least one way to recognise or reach it. */
export const hasContact = (c: Contact): boolean => [c.name, c.company, c.phone, c.phone2, c.email].some((v) => v.trim() !== '');

/** The name a contact is listed under. */
export const contactLabel = (c: Contact): string =>
  [c.name, c.company, c.email, c.phone, c.phone2].map((v) => v.trim()).find(Boolean) ?? '';

const escapeValue = (value: string): string =>
  value.trim().replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** The contact as a vCard 3.0 file, which phones, mail programs and computers can import. */
export function toVCard(contact: Contact): string {
  const words = contact.name.trim().split(/\s+/).filter(Boolean);
  // Last word = family name, unless there is only one word.
  const family = words.length > 1 ? words[words.length - 1] : '';
  const given = words.length > 1 ? words.slice(0, -1).join(' ') : (words[0] ?? '');
  const line = (key: string, value: string) => (value.trim() ? [`${key}:${escapeValue(value)}`] : []);
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeValue(family)};${escapeValue(given)};;;`,
    `FN:${escapeValue(contactLabel(contact))}`,
    ...line('ORG', contact.company),
    ...line('TITLE', contact.jobTitle),
    ...line('TEL;TYPE=WORK,VOICE', contact.phone),
    ...line('TEL;TYPE=VOICE', contact.phone2),
    ...line('EMAIL;TYPE=INTERNET', contact.email),
    ...line('URL', contact.website),
    ...(contact.address.trim() ? [`ADR;TYPE=WORK:;;${escapeValue(contact.address)};;;;`] : []),
    'END:VCARD',
    '',
  ].join('\r\n');
}
