// rtl.test.ts - Right-to-left and script helpers: per-language text style adjustments
// (theme/scripts.ts) and the pager / restart rules of i18n/direction.ts.
import { directionNeedsRestart, pagerDirectionProps } from '../src/i18n/direction';
import { isRtlLanguage } from '../src/i18n';
import { typography } from '../src/theme';
import { scriptOf, scriptTextStyle } from '../src/theme/scripts';

describe('script text styles', () => {
  it('maps languages to writing systems', () => {
    expect(scriptOf('ur')).toBe('arabic');
    expect(scriptOf('ar')).toBe('arabic');
    expect(scriptOf('hi')).toBe('devanagari');
    expect(scriptOf('ru')).toBe('cyrillic');
    expect(scriptOf('zh')).toBe('cjk');
    expect(scriptOf('de')).toBe('latin');
    expect(scriptOf('xx')).toBe('latin');
  });

  it('keeps Latin and Cyrillic styles untouched (same object)', () => {
    expect(scriptTextStyle(typography.display, 'en')).toBe(typography.display);
    expect(scriptTextStyle(typography.label, 'ru')).toBe(typography.label);
  });

  it('removes letter spacing for joined and CJK scripts', () => {
    for (const lang of ['ar', 'ur', 'hi', 'zh']) {
      expect(scriptTextStyle(typography.display, lang).letterSpacing).toBe(0);
      expect(scriptTextStyle(typography.label, lang).letterSpacing).toBe(0);
    }
  });

  it('gives tall scripts more line height, Urdu the most', () => {
    const base = typography.body.lineHeight;
    const ur = scriptTextStyle(typography.body, 'ur').lineHeight as number;
    const ar = scriptTextStyle(typography.body, 'ar').lineHeight as number;
    const hi = scriptTextStyle(typography.body, 'hi').lineHeight as number;
    expect(ar).toBeGreaterThan(base);
    expect(hi).toBeGreaterThan(base);
    expect(ur).toBeGreaterThan(ar);
    // Font size and weight are never changed.
    expect(scriptTextStyle(typography.body, 'ur').fontSize).toBe(typography.body.fontSize);
  });
});

describe('layout direction', () => {
  it('knows the right-to-left languages', () => {
    expect(isRtlLanguage('ar')).toBe(true);
    expect(isRtlLanguage('ur')).toBe(true);
    expect(isRtlLanguage('de')).toBe(false);
    expect(isRtlLanguage('hi')).toBe(false);
  });

  it('asks for a restart only when language and native direction differ', () => {
    expect(directionNeedsRestart('rtl', 'ltr')).toBe(true);
    expect(directionNeedsRestart('ltr', 'rtl')).toBe(true);
    expect(directionNeedsRestart('rtl', 'rtl')).toBe(false);
    expect(directionNeedsRestart('ltr', 'ltr')).toBe(false);
  });

  it('lays pagers out natively and mirrors them while a restart is pending', () => {
    expect(pagerDirectionProps('ltr', 'ltr')).toEqual({ inverted: false, style: { direction: 'ltr' } });
    expect(pagerDirectionProps('rtl', 'rtl')).toEqual({ inverted: false, style: { direction: 'rtl' } });
    expect(pagerDirectionProps('rtl', 'ltr')).toEqual({ inverted: true, style: { direction: 'ltr' } });
    expect(pagerDirectionProps('ltr', 'rtl')).toEqual({ inverted: true, style: { direction: 'rtl' } });
  });
});
