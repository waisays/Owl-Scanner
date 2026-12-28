// evenLight.test.ts - The background map behind the receipt and whiteboard looks.
import { EVEN_MATRICES, paperMap } from '../src/services/evenLight';

/** 320 x 320 grey picture from a brightness function. */
function picture(value: (x: number, y: number) => number): Uint8Array {
  const data = new Uint8Array(320 * 320 * 4).fill(255);
  for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) data.fill(value(x, y), (y * 320 + x) * 4, (y * 320 + x) * 4 + 3);
  return data;
}
const at = (map: ReturnType<typeof paperMap>, x: number, y: number) => map.data[(y * map.width + x) * 4];

it('ignores text and follows a shadow', () => {
  // Thin dark lines on paper that gets darker to the right.
  const map = paperMap(picture((x, y) => (y % 10 < 2 && x % 7 < 5 ? 40 : 230 - x * 0.3)), 320, 320);
  expect([map.width, map.height]).toEqual([48, 48]);
  expect(Math.abs(at(map, 3, 24) - 223)).toBeLessThan(8);
  expect(Math.abs(at(map, 43, 24) - 142)).toBeLessThan(8);
});

it('closes small filled areas such as a logo', () => {
  const map = paperMap(picture((x, y) => (x >= 150 && x < 172 && y >= 150 && y < 172 ? 20 : 220)), 320, 320);
  expect(at(map, 23, 23)).toBeGreaterThan(210);
});

it('keeps a dark table dark instead of brightening it to white', () => {
  const map = paperMap(picture((x) => (x < 160 ? 230 : 25)), 320, 320);
  expect(at(map, 42, 24)).toBe(92); // 40 % of the brightest area
});

it('leaves white white in both looks', () => {
  for (const m of Object.values(EVEN_MATRICES)) {
    for (const row of [0, 5, 10]) expect(m[row] + m[row + 1] + m[row + 2] + m[row + 4]).toBeGreaterThanOrEqual(1);
  }
});
