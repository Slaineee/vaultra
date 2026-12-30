// At most 576 samples from an already decoded cover. Favor chromatic midtones
// over letterboxing, white typography and single bright pixels.
export function ambientFromPixels(pixels: Uint8ClampedArray): string | null {
  const buckets = new Map<number, { weight: number; rgb: number[] }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const hi = Math.max(r, g, b);
    const lo = Math.min(r, g, b);
    if (hi < 35 || lo > 222) continue;
    const weight = 1 + (hi - lo) / 28;
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const bucket = buckets.get(key) ?? { weight: 0, rgb: [0, 0, 0] };
    bucket.weight += weight;
    bucket.rgb[0] += r * weight;
    bucket.rgb[1] += g * weight;
    bucket.rgb[2] += b * weight;
    buckets.set(key, bucket);
  }
  const main = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0];
  if (!main) return null;
  const channels = main.rgb.map((sum) => sum / main.weight);
  const mean = (channels[0] + channels[1] + channels[2]) / 3;
  if (Math.max(...channels) - Math.min(...channels) < 8) return null;
  // Limit luminance even on a completely white or saturated cover.
  const color = channels.map((c) => Math.round(Math.min(116, 22 + c * 0.36 + mean * 0.12)));
  return "rgb(" + color.join(" ") + ")";
}

const palette = new Map<string, string | null>();

export function sampleAmbient(image: HTMLImageElement, key: string) {
  if (palette.has(key)) return palette.get(key) ?? null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 24;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context || !image.naturalWidth) return null;
    context.drawImage(image, 0, 0, 24, 24);
    const color = ambientFromPixels(context.getImageData(0, 0, 24, 24).data);
    if (palette.size >= 96) palette.delete(palette.keys().next().value!);
    palette.set(key, color);
    return color;
  } catch {
    // An unavailable bitmap or a tainted canvas keeps the neutral surface.
    return null;
  }
}
