import { describe, expect, it } from "vitest";
import { ambientFromPixels } from "./ambient";

describe("ambientFromPixels", () => {
  it("ignores transparent pixels, letterboxing, white text and neutral covers", () => {
    expect(ambientFromPixels(new Uint8ClampedArray([]))).toBeNull();
    expect(
      ambientFromPixels(
        new Uint8ClampedArray([255, 0, 0, 0, 0, 0, 0, 255, 244, 248, 252, 255, 135, 135, 135, 255]),
      ),
    ).toBeNull();
  });

  it("prefers a representative hue to a single highlight and caps its brightness", () => {
    const pixels = new Uint8ClampedArray([
      0, 0, 255, 255, 255, 55, 35, 255, 252, 53, 40, 255, 235, 50, 33, 255,
    ]);
    const rgb = ambientFromPixels(pixels)?.match(/\d+/g)?.map(Number) ?? [];
    expect(rgb).toHaveLength(3);
    expect(rgb[0]).toBeGreaterThan(rgb[1]);
    expect(rgb[0]).toBeGreaterThan(rgb[2]);
    expect(Math.max(...rgb)).toBeLessThanOrEqual(116);
    expect(Math.min(...rgb)).toBeGreaterThanOrEqual(22);
  });
});
