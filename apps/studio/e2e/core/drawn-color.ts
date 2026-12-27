import { oklchToHex, parseOklch } from '@turboslide/theme/color-space';
import { contrastRatio as srgbRatio, parseColor as parseSrgb } from '@turboslide/theme/contrast';
import type { Rgba } from '@turboslide/theme/contrast';

// A colour as Chromium computes it. The room's tones are declared in oklch (docs/redesign/WASH.md
// 2), and a computed style answers them as `oklch(L C H / A)`, or `oklab(L a b / A)` where the CSS
// mixes two, which the browser paths' own parseColor never meets, so the drivers read through
// this one.

const ALPHA = /\s*\/\s*([\d.]+)(%?)\s*\)$/;

const OKLAB = /^oklab\(\s*([\d.]+)\s+(-?[\d.e-]+)\s+(-?[\d.e-]+)/i;

/** The same colour in oklch, for a value a `color-mix(in oklab, …)` computed. */
function polar(css: string): string {
  const parts = OKLAB.exec(css);
  if (parts === null) return css;
  const [a, b] = [Number(parts[2]), Number(parts[3])];
  const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  const chroma = Math.hypot(a, b);
  return css.replace(OKLAB, `oklch(${parts[1]} ${chroma.toFixed(5)} ${hue.toFixed(2)}`);
}

/** An sRGB colour from a computed style: hex, rgb(), rgba(), oklch() or oklab(), else null. */
export function parseColor(css: string): Rgba | null {
  const text = polar(css.trim());
  if (!/^oklch\(/i.test(text)) return parseSrgb(text);
  const alpha = ALPHA.exec(text);
  const color = parseOklch(alpha ? `${text.slice(0, alpha.index)})` : text);
  const rgb = color ? parseSrgb(oklchToHex(color)) : null;
  if (rgb === null) return null;
  return { ...rgb, a: alpha ? Number(alpha[1]) / (alpha[2] === '%' ? 100 : 1) : 1 };
}

/** The WCAG 2.2 ratio of two colours as a computed style writes them. */
export function contrastRatio(color: string | Rgba, ground: string | Rgba): number {
  const read = (value: string | Rgba): Rgba => {
    if (typeof value !== 'string') return value;
    const parsed = parseColor(value);
    if (parsed === null) throw new RangeError(`not a colour: ${value}`);
    return parsed;
  };
  return srgbRatio(read(color), read(ground));
}
