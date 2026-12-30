import type { MovieSummary, SortKey } from "./types";

export const GROUP_LABELS = {
  actor: "演员",
  series: "系列",
  maker: "制作商",
  studio: "发行商",
  category: "类别",
} as const;
export type GroupKey = keyof typeof GROUP_LABELS;
export type GroupFilter = { kind: GroupKey | "all"; value: string | null };
export type Entity = { kind: GroupKey; value: string };
export const ALL: GroupFilter = { kind: "all", value: null };
export const FACETS = Object.keys(GROUP_LABELS) as GroupKey[];

export const COVER_OPTIONS = {
  any: "全部",
  incomplete: "缺任一封面",
  portrait: "缺竖版",
  landscape: "缺横版",
  empty: "无封面",
  complete: "封面齐全",
};
export const DATA_OPTIONS = {
  any: "全部",
  missing: "待补全",
  failed: "刮削失败",
  never: "未刮削",
  scraped: "已刮削",
  local: "仅本地",
  untitled: "无标题",
};
export const FILE_OPTIONS = {
  any: "全部",
  multiple: "多个文件",
  single: "单个文件",
  duplicate: "同番号作品",
  missing: "文件失联",
};

export type AdvancedFilter = {
  include: Record<GroupKey, string[]>;
  exclude: Record<GroupKey, string[]>;
  match: "all" | "any";
  yearMin: string;
  yearMax: string;
  minutesMin: string;
  minutesMax: string;
  cover: keyof typeof COVER_OPTIONS;
  data: keyof typeof DATA_OPTIONS;
  files: keyof typeof FILE_OPTIONS;
};
export type Preset = { name: string; filter: AdvancedFilter; query: string; group: GroupFilter };
export type FacetIndex = Record<GroupKey, Map<string, number>>;

const blank = (): Record<GroupKey, string[]> => ({
  actor: [],
  series: [],
  maker: [],
  studio: [],
  category: [],
});
export function emptyFilter(): AdvancedFilter {
  return {
    include: blank(),
    exclude: blank(),
    match: "all",
    yearMin: "",
    yearMax: "",
    minutesMin: "",
    minutesMax: "",
    cover: "any",
    data: "any",
    files: "any",
  };
}
export function filterSize(f: AdvancedFilter) {
  return (
    FACETS.reduce((sum, k) => sum + f.include[k].length + f.exclude[k].length, 0) +
    [f.cover, f.data, f.files].filter((v) => v !== "any").length +
    Number(Boolean(f.yearMin || f.yearMax)) +
    Number(Boolean(f.minutesMin || f.minutesMax))
  );
}

export function validateFilter(filter: AdvancedFilter): string | null {
  for (const [min, max, name, limit] of [
    [filter.yearMin, filter.yearMax, "年份", 9999],
    [filter.minutesMin, filter.minutesMax, "时长", 99999],
  ] as const) {
    if (
      [min, max].some(
        (v) =>
          v !== "" &&
          (!/^\d+$/.test(v) || Number(v) > limit || (name === "年份" && Number(v) < 1000)),
      )
    )
      return name + "范围无效，请输入有效整数";
    if (min && max && Number(min) > Number(max)) return name + "下限不能超过上限";
  }
  return null;
}

/** A backup can contain presets from an older UI. Discard malformed entries
 * before rendering, without evaluating arbitrary fields from the saved JSON. */
export function parsePresets(raw: unknown): Preset[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): Preset[] => {
    const f = item?.filter;
    if (
      typeof item?.name !== "string" ||
      !item.name.trim() ||
      !f ||
      !["all", "any"].includes(f.match)
    )
      return [];
    if (![f.yearMin, f.yearMax, f.minutesMin, f.minutesMax].every((v) => typeof v === "string"))
      return [];
    if (
      !Object.prototype.hasOwnProperty.call(COVER_OPTIONS, f.cover) ||
      !Object.prototype.hasOwnProperty.call(DATA_OPTIONS, f.data) ||
      !Object.prototype.hasOwnProperty.call(FILE_OPTIONS, f.files) ||
      validateFilter(f)
    )
      return [];
    for (const field of [f.include, f.exclude]) {
      if (
        !FACETS.every(
          (k) => Array.isArray(field?.[k]) && field[k].every((v: unknown) => typeof v === "string"),
        )
      )
        return [];
    }
    const group =
      FACETS.includes(item.group?.kind) && typeof item.group?.value === "string" ? item.group : ALL;
    return [
      {
        name: item.name,
        filter: f,
        group,
        query: typeof item.query === "string" ? item.query : "",
      },
    ];
  });
}

export function valuesOf(movie: MovieSummary, kind: GroupKey): string[] {
  if (kind === "actor" || kind === "category") {
    const raw = kind === "actor" ? movie.actors : movie.category;
    return Array.from(
      new Set(
        (raw ?? "")
          .split(/[,，、]/)
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    );
  }
  const raw = movie[kind]?.trim();
  return raw ? [raw] : [];
}
const collator = new Intl.Collator("zh-Hans-CN", { numeric: true });
export function indexFacets(movies: MovieSummary[]): FacetIndex {
  const result: FacetIndex = {
    actor: new Map(),
    series: new Map(),
    maker: new Map(),
    studio: new Map(),
    category: new Map(),
  };
  for (const movie of movies)
    for (const kind of FACETS)
      for (const value of valuesOf(movie, kind)) {
        const map = result[kind];
        map.set(value, (map.get(value) ?? 0) + 1);
      }
  for (const kind of FACETS) {
    result[kind] = new Map([...result[kind]].sort(([a], [b]) => collator.compare(a, b)));
  }
  return result;
}
export function matchesGroup(movie: MovieSummary, group: GroupFilter) {
  return group.kind === "all" || valuesOf(movie, group.kind).includes(group.value ?? "");
}

function inRange(value: number | null, min: string, max: string) {
  if (!min && !max) return true;
  return (
    value !== null &&
    Number.isFinite(value) &&
    (!min || value >= Number(min)) &&
    (!max || value <= Number(max))
  );
}
export function matchesAdvanced(m: MovieSummary, f: AdvancedFilter, missing: ReadonlySet<number>) {
  if (
    !inRange(m.release_date ? Number(m.release_date.slice(0, 4)) : null, f.yearMin, f.yearMax) ||
    !inRange(m.duration == null ? null : m.duration / 60, f.minutesMin, f.minutesMax)
  )
    return false;
  const p = m.missing_portrait,
    l = m.missing_landscape;
  switch (f.cover) {
    case "empty":
      if (!p || !l) return false;
      break;
    case "complete":
      if (p || l) return false;
      break;
    case "portrait":
      if (!p) return false;
      break;
    case "landscape":
      if (!l) return false;
      break;
    case "incomplete":
      if (!p && !l) return false;
      break;
  }
  switch (f.data) {
    case "local":
      if (!m.local_only) return false;
      break;
    case "never":
      if (m.local_only || m.scraped_at) return false;
      break;
    case "scraped":
      if (!m.scraped_at || m.scrape_error) return false;
      break;
    case "failed":
      if (!m.scrape_error) return false;
      break;
    case "missing":
      if (!m.needs_scrape) return false;
      break;
    case "untitled":
      if (m.title?.trim()) return false;
      break;
  }
  switch (f.files) {
    case "multiple":
      if (m.file_count <= 1) return false;
      break;
    case "single":
      if (m.file_count !== 1) return false;
      break;
    case "duplicate":
      if (!m.duplicate_code) return false;
      break;
    case "missing":
      if (!missing.has(m.id)) return false;
      break;
  }
  for (const kind of FACETS) {
    const include = f.include[kind],
      exclude = f.exclude[kind];
    if (!include.length && !exclude.length) continue;
    const values = valuesOf(m, kind);
    const present = (v: string) => values.includes(v);
    if (exclude.some(present)) return false;
    if (
      include.length &&
      (f.match === "all" && (kind === "actor" || kind === "category")
        ? !include.every(present)
        : !include.some(present))
    )
      return false;
  }
  return true;
}
export function filterMovies(
  movies: MovieSummary[],
  group: GroupFilter,
  filter: AdvancedFilter,
  missing: ReadonlySet<number>,
  sort: SortKey,
) {
  const active = filterSize(filter) > 0;
  const filtered = movies.filter(
    (m) => matchesGroup(m, group) && (!active || matchesAdvanced(m, filter, missing)),
  );
  if (sort === "code") return filtered.sort((a, b) => collator.compare(a.code, b.code));
  if (sort === "title")
    return filtered.sort((a, b) =>
      collator.compare(a.title?.trim() || a.code, b.title?.trim() || b.code),
    );
  // SQLite returns newest first, including an id tie-breaker.
  return filtered;
}

export function selectionInView(movies: MovieSummary[], selected: ReadonlySet<number>) {
  return movies.filter((movie) => selected.has(movie.id));
}

export function toggleFacet(
  filter: AdvancedFilter,
  mode: "include" | "exclude",
  kind: GroupKey,
  value: string,
): AdvancedFilter {
  const other = mode === "include" ? "exclude" : "include";
  const chosen = filter[mode][kind];
  const without = (v: string) => v !== value;
  return {
    ...filter,
    [mode]: {
      ...filter[mode],
      [kind]: chosen.includes(value) ? chosen.filter(without) : [...chosen, value],
    },
    [other]: { ...filter[other], [kind]: filter[other][kind].filter(without) },
  };
}

export const HEALTH_CHECKS = [
  { label: "文件失联", filter: { files: "missing" } },
  { label: "同番号作品", filter: { files: "duplicate" } },
  { label: "多个文件", filter: { files: "multiple" } },
  { label: "刮削失败", filter: { data: "failed" } },
  { label: "缺少标题", filter: { data: "untitled" } },
  { label: "缺少竖版封面", filter: { cover: "portrait" } },
  { label: "缺少横版封面", filter: { cover: "landscape" } },
  { label: "仅本地管理", filter: { data: "local" } },
] as const;
