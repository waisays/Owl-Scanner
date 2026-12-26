// legalPages.test.ts - The public legal drafts in docs/web exist in English and German,
// stay marked as drafts until reviewed, link to each other, and repeat the plan facts
// (price and daily limit) that are defined in src/config/plans.ts.
import { readFileSync } from 'fs';
import { join } from 'path';
import { FREE_DAILY_TASKS, PRO_CURRENCY, PRO_PERIODS, PRO_PLANS } from '../src/config/plans';

const PAGES = ['privacy.html', 'terms.html', 'delete-account.html'] as const;
const read = (name: string) => readFileSync(join(__dirname, '..', 'docs', 'web', name), 'utf8');

describe.each(PAGES)('%s', (page) => {
  const html = read(page);

  it('has an English and a German section', () => {
    expect(html).toContain('<section lang="en">');
    expect(html).toContain('<section lang="de">');
  });

  it('is visibly marked as a draft that must be reviewed', () => {
    expect(html).toContain('must be reviewed before publishing');
  });

  it('uses the shared stylesheet and links to the other pages', () => {
    expect(html).toContain('href="legal.css"');
    for (const other of PAGES.filter((p) => p !== page)) expect(html).toContain(`href="${other}"`);
  });
});

describe('terms.html', () => {
  it('repeats every price and daily limit of src/config/plans.ts', () => {
    const html = read('terms.html');
    for (const period of PRO_PERIODS) {
      const [whole, cents] = PRO_PLANS[period].amount.toFixed(2).split('.');
      expect(html).toContain(`${whole}.${cents} ${PRO_CURRENCY}`); // English
      expect(html).toContain(`${whole},${cents} ${PRO_CURRENCY}`); // German
    }
    expect(html).toContain(`up to ${FREE_DAILY_TASKS} processing tasks`);
    expect(html).toContain(`bis zu ${FREE_DAILY_TASKS} Verarbeitungsaufgaben`);
  });
});
