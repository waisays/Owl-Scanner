// contact.test.ts - Reading contact details from business card text and writing vCards.
// All people, companies and numbers here are made up.
import { EMPTY_CONTACT, hasContact, parseContact, toVCard } from '../src/services/contact';

it('reads a German card and skips the fax number', () => {
  const text = `Nordlicht Technik GmbH

Dr. Anna Beispiel
Leiterin Vertrieb

Musterstraße 12
10115 Berlin
Tel. +49 30 1234567
Mobil: 0170 / 1234567
Fax +49 30 1234568
anna.beispiel@nordlicht.example
www.nordlicht.example`;
  expect(parseContact(text)).toEqual({
    name: 'Dr. Anna Beispiel',
    jobTitle: 'Leiterin Vertrieb',
    company: 'Nordlicht Technik GmbH',
    phone: '+49 30 1234567',
    phone2: '0170 / 1234567',
    email: 'anna.beispiel@nordlicht.example',
    website: 'www.nordlicht.example',
    address: 'Musterstraße 12, 10115 Berlin',
  });
});

it('finds name and company from the e-mail address when nothing else tells', () => {
  const c = parseContact('Blue Fox Studio\nGood ideas daily\nJane Doe\nT 555 010 2030 F 555 010 2031\njane @ bluefoxstudio.com');
  expect(c).toMatchObject({ name: 'Jane Doe', company: 'Blue Fox Studio', phone: '555 010 2030', phone2: '', email: 'jane@bluefoxstudio.com' });
});

it('reads Urdu, Arabic, Hindi and Chinese cards, digits included', () => {
  const ur = parseContact('احمد علی\nمینیجر\nروشن کمپنی\n۰۳۰۰ ۱۲۳۴۵۶۷');
  expect(ur).toMatchObject({ name: 'احمد علی', jobTitle: 'مینیجر', company: 'روشن کمپنی', phone: '0300 1234567' });
  const ar = parseContact('شركة النور\nليلى حسن\nمهندسة\nهاتف: ٠٥٠١٢٣٤٥٦٧\nفاكس: ٠٥٠١٢٣٤٥٦٨');
  expect(ar).toMatchObject({ name: 'ليلى حسن', company: 'شركة النور', phone: '0501234567', phone2: '' });
  const hi = parseContact('राज कुमार\nनिदेशक\n+91 98765 43210');
  expect(hi).toMatchObject({ name: 'राज कुमार', jobTitle: 'निदेशक', phone: '+91 98765 43210' });
  const zh = parseContact('晨光科技有限公司\n王小明\n经理\n电话：010-12345678');
  expect(zh).toMatchObject({ name: '王小明', jobTitle: '经理', company: '晨光科技有限公司', phone: '010-12345678' });
});

it('does not take dates for phone numbers and copes with empty text', () => {
  expect(parseContact('01.02.2024').phone).toBe('');
  expect(parseContact('')).toEqual(EMPTY_CONTACT);
  expect(hasContact(EMPTY_CONTACT)).toBe(false);
});

it('writes a valid vCard with escaped values', () => {
  const card = toVCard({ ...EMPTY_CONTACT, name: 'Jane Mary Doe', company: 'Fox, Owl; Co', phone: '+1 555 0100', address: 'Main St 1, Town' });
  expect(card.split('\r\n')).toEqual([
    'BEGIN:VCARD', 'VERSION:3.0', 'N:Doe;Jane Mary;;;', 'FN:Jane Mary Doe', 'ORG:Fox\\, Owl\\; Co',
    'TEL;TYPE=WORK,VOICE:+1 555 0100', 'ADR;TYPE=WORK:;;Main St 1\\, Town;;;;', 'END:VCARD', '',
  ]);
  // Without a name the company is what the contact is listed under.
  expect(toVCard({ ...EMPTY_CONTACT, company: 'Fox' })).toContain('FN:Fox');
});
