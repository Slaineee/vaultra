import { describe, expect, it } from "vitest";
import {
  ALL,
  emptyFilter,
  filterMovies,
  filterSize,
  indexFacets,
  matchesAdvanced,
  matchesGroup,
  parsePresets,
  selectionInView,
  toggleFacet,
  validateFilter,
} from "./filters";
import type { MovieSummary } from "./types";

function sample(id: number, overrides: Partial<MovieSummary> = {}): MovieSummary {
  return {
    id,
    code: "TEST-" + id,
    title: "Demo",
    created_at: "2025-02-01",
    release_date: "2023-06-02",
    actors: "乙, 甲、乙",
    category: "示例，原声",
    director: null,
    maker: "A",
    studio: "Label",
    series: "Set 1",
    file_count: 1,
    duration: 3600,
    cover_portrait: null,
    cover_landscape: "covers/ex.jpg",
    missing_landscape: false,
    missing_portrait: true,
    local_only: false,
    duplicate_code: false,
    scraped_at: null,
    scrape_error: null,
    needs_scrape: true,
    ...overrides,
  };
}
const library = [
  sample(23),
  sample(2, {
    category: "原声",
    actors: "甲乙",
    series: null,
    duration: null,
    file_count: 2,
    duplicate_code: true,
  }),
  sample(1, {
    actors: "甲",
    maker: "B",
    release_date: null,
    missing_portrait: false,
    scrape_error: "failed",
  }),
];
const missing = new Set([2]);
describe("collection search and selection", () => {
  it("counts exact actor and category names once per movie", () => {
    expect(indexFacets(library).actor.get("乙")).toBe(1);
    expect(indexFacets(library).category.get("原声")).toBe(3);
    expect(matchesGroup(library[1], { kind: "actor", value: "甲" })).toBe(false);
    expect(matchesGroup(library[0], { kind: "category", value: "示例" })).toBe(true);
    expect(matchesGroup(library[0], { kind: "maker", value: "Label" })).toBe(false);
  });
  it("combines facets, negation, inclusive ranges and any/all", () => {
    let f = toggleFacet(emptyFilter(), "include", "category", "原声");
    f = toggleFacet(f, "include", "category", "示例");
    f = toggleFacet(f, "exclude", "maker", "B");
    expect(filterMovies(library, ALL, f, missing, "added").map((m) => m.id)).toEqual([23]);
    f = { ...f, match: "any" };
    expect(filterMovies(library, ALL, f, missing, "code").map((m) => m.id)).toEqual([2, 23]);
    f = { ...f, yearMin: "2023", yearMax: "2023", minutesMin: "60", minutesMax: "60" };
    expect(filterMovies(library, ALL, f, missing, "code").map((m) => m.id)).toEqual([23]);
    f = toggleFacet(f, "exclude", "category", "原声");
    expect(f.include.category).toEqual(["示例"]);
    expect(filterMovies(library, ALL, f, missing, "added")).toHaveLength(0);
    expect(filterSize(f)).toBe(5);
  });
  it("protects hidden selections across filters and library changes", () => {
    const selected = new Set([2, 1, 999]);
    const visible = filterMovies(
      library,
      ALL,
      { ...emptyFilter(), files: "missing" },
      missing,
      "added",
    );
    expect(selectionInView(visible, selected).map((m) => m.id)).toEqual([2]);
    expect(selectionInView([], selected)).toEqual([]);
  });
  it.each([
    [{ cover: "complete" }, [1]],
    [{ cover: "empty" }, []],
    [{ cover: "incomplete" }, [23, 2]],
    [{ data: "failed" }, [1]],
    [{ files: "multiple" }, [2]],
    [{ files: "duplicate" }, [2]],
    [{ files: "single" }, [23, 1]],
    [{ data: "untitled" }, []],
  ] as const)("uses the same predicate for checks and filters %o", (fields, expected) => {
    expect(
      library
        .filter((m) => matchesAdvanced(m, { ...emptyFilter(), ...fields }, missing))
        .map((m) => m.id),
    ).toEqual(expected);
  });
  it("does not include offline records in never-scraped batches", () => {
    const local = sample(4, { local_only: true, needs_scrape: false });
    expect(matchesAdvanced(local, { ...emptyFilter(), data: "never" }, missing)).toBe(false);
    expect(matchesAdvanced(local, { ...emptyFilter(), data: "local" }, missing)).toBe(true);
  });
  it("rejects invalid input or stale presets", () => {
    const f = emptyFilter();
    expect(validateFilter({ ...f, yearMin: "2001", yearMax: "1990" })).toBeTruthy();
    expect(validateFilter({ ...f, minutesMin: "-1" })).toBeTruthy();
    const preset = { name: "saved", query: "abc", group: ALL, filter: f };
    expect(
      parsePresets([
        null,
        {},
        preset,
        { ...preset, filter: { ...f, files: "__proto__" } },
        { ...preset, filter: { ...f, include: null } },
      ]),
    ).toEqual([preset]);
    expect(parsePresets("malformed")).toEqual([]);
  });
});
