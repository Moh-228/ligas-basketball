import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dark, sun, type Palette } from '../src/theme/index.ts';

const luminance = (hex: string) => {
  assert.match(hex, /^#[0-9A-F]{6}$/i);
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};

const text: [keyof Palette, keyof Palette][] = [
  ...(['background', 'surface', 'raised'] as const).flatMap((level) =>
    (['text', 'textMuted', 'error', 'success'] as const).map(
      (ink) => [ink, level] as [keyof Palette, keyof Palette],
    ),
  ),
  ['primary', 'background'],
  ['primary', 'surface'],
  ['onPrimary', 'primary'],
  ['onPrimary', 'primaryPressed'],
  ['onAccent', 'accent'],
  ['onError', 'error'],
  ['onWarning', 'warningFill'],
];

for (const [name, palette] of Object.entries({ dark, sun })) {
  test(`${name}: text can be read`, () => {
    for (const [ink, fill] of text) {
      const ratio = contrast(palette[ink], palette[fill]);
      assert.ok(ratio >= 4.5, `${ink} on ${fill}: ${ratio.toFixed(2)}`);
    }
  });

  test(`${name}: controls can be seen`, () => {
    for (const fill of ['background', 'surface', 'raised'] as const) {
      const ratio = contrast(palette.border, palette[fill]);
      assert.ok(ratio >= 3, `border on ${fill}: ${ratio.toFixed(2)}`);
    }
  });
}
