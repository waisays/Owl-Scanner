// ads.test.ts - The ads switch: free plan only, allowed browsing screens only, master
// switch, no test ads in release builds, and a source check that no scan-flow screen
// (or the paywall / editor) renders an ad.
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { AD_PLACEMENTS, adsAllowed, adsSwitchOn, bannerUnitId, SCAN_FLOW_SCREENS } from '../src/config/ads';

const ROOT = join(__dirname, '..');
const base = { switchOn: true, isPro: false, nativeAvailable: true, placement: 'home' };

describe('ads switch rules', () => {
  it('shows ads to free users on allowed screens only', () => {
    expect(adsAllowed(base)).toBe(true);
    for (const placement of AD_PLACEMENTS) expect(adsAllowed({ ...base, placement })).toBe(true);
    expect(adsAllowed({ ...base, placement: 'scan' })).toBe(false);
    expect(adsAllowed({ ...base, placement: 'scanReview' })).toBe(false);
  });

  it('never shows ads to Owl Pro, with the switch off, or without the ads module', () => {
    expect(adsAllowed({ ...base, isPro: true })).toBe(false);
    expect(adsAllowed({ ...base, switchOn: false })).toBe(false);
    expect(adsAllowed({ ...base, nativeAvailable: false })).toBe(false);
  });

  it('reads the master switch', () => {
    expect(adsSwitchOn('')).toBe(true);
    expect(adsSwitchOn('1')).toBe(true);
    for (const off of ['0', 'false', 'OFF', ' no ']) expect(adsSwitchOn(off)).toBe(false);
  });

  it('uses the real unit id, test ads only in development, none in release without an id', () => {
    expect(bannerUnitId('ca-app-pub-1/2', false, 'test')).toBe('ca-app-pub-1/2');
    expect(bannerUnitId('', true, 'test')).toBe('test');
    expect(bannerUnitId('  ', false, 'test')).toBeNull();
  });
});

describe('ad placement in the source', () => {
  const screensDir = join(ROOT, 'src/screens');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (p.endsWith('.tsx')) files.push(p);
    }
  };
  walk(screensDir);

  it('no scan-flow screen renders an ad', () => {
    for (const rel of SCAN_FLOW_SCREENS) {
      expect(readFileSync(join(ROOT, rel), 'utf8')).not.toMatch(/AdBanner|google-mobile-ads|native\/ads/);
    }
  });

  it('only the home, library and toolbox screens use AdBanner', () => {
    const users = files
      .filter((f) => /AdBanner/.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(ROOT.length + 1).replace(/\\/g, '/'))
      .sort();
    expect(users).toEqual([
      'src/screens/home/HomeScreen.tsx',
      'src/screens/library/LibraryScreen.tsx',
      'src/screens/toolbox/ToolboxScreen.tsx',
    ]);
  });
});
