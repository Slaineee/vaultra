import { DEFAULT_SETTINGS, DEFAULT_RULES, SOURCE_NAMES } from "./preferences";
import type {
  Assignment,
  ImportStats,
  JobItem,
  ScrapeJob,
  PendingFile,
  Snapshot,
  ScanRules,
  Library,
  MovieDetail,
  MovieFile,
  MovieSummary,
  MotionMode,
  ScrapeBatchStats,
  ScrapeOutcome,
  ScanProgress,
  ScanOutcome,
  UiSettings,
} from "./types";

/**
 * Development-only dataset. It exists so the cover wall can be reviewed in a
 * plain browser (`VITE_VAULTRA_DEMO=1 npm run dev`) without the Tauri runtime,
 * and it never runs in a production build.
 */
const SERIES = ["系列 · 星轨", "系列 · 深蓝", "系列 · 旧日", "系列 · 夏日"];
const STUDIOS = ["片商 A", "片商 B", "片商 C"];
const CATEGORIES = ["剧情", "纪录", "剧情, 4K", "剧情, 番外"];
const CODES = [
  "ABP-901",
  "ABP-902",
  "ABP-903",
  "ABP-904",
  "FC2-PPV-4312001",
  "FC2-PPV-4312002",
  "HEYZO-3120",
  "HEYZO-3121",
  "IPX-778",
  "IPX-779",
  "MIDE-812",
  "MIDE-813",
  "SSIS-455",
  "SSIS-456",
  "STARS-771",
  "STARS-772",
  "1PONDO-081524",
  "1PONDO-081525",
  "MIAA-512",
  "MIAA-513",
  "PRED-466",
  "PRED-467",
  "SONE-118",
  "SONE-119",
];

const TITLES = [
  "夏日的最后一天",
  "雨夜记录",
  "冬日手记",
  "旧唱片与午后",
  "海边的第七天",
  "无声的街道",
  "关于时间的短篇",
  "第五个季节",
];

function demoCover(code: string, mode: "portrait" | "landscape", seed: number): string {
  const hue = (seed * 47) % 360;
  const width = mode === "portrait" ? 294 : 800;
  const height = mode === "portrait" ? 400 : 535;
  const label = mode === "portrait" ? "竖版" : "横版";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${hue} 42% 22%)"/>
      <stop offset="100%" stop-color="hsl(${(hue + 38) % 360} 48% 9%)"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#g)"/>
  <circle cx="${width * 0.78}" cy="${height * 0.22}" r="${height * 0.18}" fill="hsl(${hue} 70% 62% / 0.35)"/>
  <text x="${width * 0.07}" y="${height * 0.86}" fill="#ffffff" font-family="Segoe UI, sans-serif" font-size="${Math.round(width * 0.075)}" font-weight="650">${code}</text>
  <text x="${width * 0.07}" y="${height * 0.94}" fill="#ffffff" opacity="0.65" font-family="Segoe UI, sans-serif" font-size="${Math.round(width * 0.04)}">${label}演示封面</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function buildMovies(): MovieSummary[] {
  return Array.from({ length: 64 }, (_, index) => {
    const code = `${CODES[index % CODES.length]}${index >= CODES.length ? `-${Math.floor(index / CODES.length) + 1}` : ""}`;
    const hasPortrait = index % 9 !== 4;
    const hasLandscape = index % 7 !== 3;
    const created = new Date(Date.UTC(2026, 8, 12) - index * 36 * 3600 * 1000);

    return {
      id: index + 1,
      release_date: 2025 - (index % 5) + "-05-01",
      local_only: false,
      missing_portrait: !hasPortrait,
      missing_landscape: !hasLandscape,
      duplicate_code: false,
      director: index % 3 === 0 ? "示例导演" : null,
      category: CATEGORIES[index % CATEGORIES.length],
      needs_scrape: index % 5 !== 0 || index % 17 === 0 || !hasPortrait || !hasLandscape,
      code,
      title: TITLES[index % TITLES.length],
      duration: 2400 + ((index * 137) % 5400),
      cover_portrait: hasPortrait ? demoCover(code, "portrait", index) : null,
      cover_landscape: hasLandscape ? demoCover(code, "landscape", index) : null,
      created_at: created.toISOString(),
      series: index % 4 === 0 ? SERIES[Math.floor(index / 4) % SERIES.length] : null,
      studio: index % 3 === 0 ? STUDIOS[Math.floor(index / 3) % STUDIOS.length] : null,
      maker: index % 4 === 0 ? STUDIOS[(index + 1) % STUDIOS.length] : null,
      actors: index % 2 === 0 ? "示例演员甲, 示例演员乙" : null,
      scraped_at: index % 5 === 0 ? created.toISOString() : null,
      scrape_error: index % 17 === 0 ? "示例：来源暂时不可用" : null,
      file_count: index % 11 === 0 ? 2 : 1,
    };
  });
}

let movies = buildMovies();

let libraries: Library[] = [
  {
    id: 1,
    name: "本机影片库",
    path: "F:\\媒体\\影片",
    enabled: true,
    movie_count: 40,
  },
  {
    id: 2,
    name: "移动硬盘库",
    path: "G:\\影片归档",
    enabled: true,
    movie_count: 24,
  },
];

const SETTINGS_KEY = "vaultra.demo.settings";

function readSettings(): UiSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return DEFAULT_SETTINGS;
    }
    const stored = JSON.parse(raw) as Partial<Omit<UiSettings, "material_mode">> & { material_mode?: string };
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      scrape_source:
        stored.scrape_source &&
        Object.prototype.hasOwnProperty.call(SOURCE_NAMES, stored.scrape_source)
          ? stored.scrape_source
          : DEFAULT_SETTINGS.scrape_source,
      material_mode: stored.material_mode === "frosted" || stored.material_mode === "solid" ? "solid" : "liquid",
      ambient_color: stored.ambient_color !== false,
      remember_sidebar: stored.remember_sidebar !== false,
      sidebar_collapsed: stored.sidebar_collapsed === true,
      motion_mode:
        stored.motion_mode === "full" || stored.motion_mode === "reduced"
          ? stored.motion_mode
          : "system",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function writeSettings(settings: UiSettings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* demo mode only: ignore storage failures */
  }
}

let settings = readSettings();

function scopedMovies(libraryId: number | null | undefined): MovieSummary[] {
  if (!libraryId) {
    return movies;
  }
  return movies.filter((movie) => owners.get(movie.id) === libraryId);
}

function libraryRoot(libraryId: number): string {
  return libraries.find((l) => l.id === libraryId)?.path ?? "";
}

const owners = new Map(movies.map((m) => [m.id, m.id <= 32 ? 1 : 2]));
const versions = new Map<number, MovieFile[]>();
const protectedFields = new Map<number, string[]>();
const rules = new Map<number, ScanRules>();
const presets = new Map<number, unknown>();
const snapshots: Snapshot[] = [];
const pending: PendingFile[] = [
  {
    id: 101,
    path: libraryRoot(1) + "\\未分类\\相机片段.mkv",
    file_name: "相机片段.mkv",
    reason: "no_code",
    ignored: false,
    suggested_code: null,
  },
  {
    id: 102,
    path: libraryRoot(1) + "\\高清版\\ABP-901.mp4",
    file_name: "ABP-901.mp4",
    reason: "same_code",
    ignored: false,
    suggested_code: "ABP-901",
  },
];
const jobRows = new Map<number, JobItem[]>([
  [
    1,
    [
      { movie_id: 1, code: movies[0].code, status: "failed", message: "连接超时", available: true },
      {
        movie_id: 3,
        code: movies[2].code,
        status: "ambiguous",
        message: "有 2 部同番号作品，请单独选择",
        available: true,
      },
      { movie_id: 4, code: movies[3].code, status: "pending", message: "", available: true },
    ],
  ],
]);
const jobs: ScrapeJob[] = [
  {
    id: 1,
    status: "stopped",
    created_at: "2026-09-12 12:24:10",
    total: 3,
    done: 2,
    force: false,
    failed: 2,
    pending: 1,
    warnings: 0,
    source: "javdb",
    error: null,
  },
];
const jobOwner = new Map([[1, 1]]);
function addJob(id: number, batch: MovieSummary[], force: boolean) {
  const job = jobs.length + 1;
  jobOwner.set(job, id);
  jobs.unshift({
    id: job,
    source: settings.scrape_source,
    status: "completed",
    created_at: new Date().toISOString().slice(0, 19),
    force,
    total: batch.length,
    done: batch.length,
    pending: 0,
    failed: 0,
    warnings: 0,
    error: null,
  });
  jobRows.set(
    job,
    batch.map((movie) => ({
      movie_id: movie.id,
      code: movie.code,
      status: "success",
      message: "",
      available: true,
    })),
  );
}

function filesFor(movie: MovieSummary, libraryId: number): MovieFile[] {
  const root = libraryRoot(libraryId);
  const cached = versions.get(movie.id);
  if (cached) return cached;
  const next = Array.from({ length: movie.file_count }, (_, index) => ({
    id: movie.id * 10 + index,
    path: `${root}\\${movie.code}${index > 0 ? `-CD${index + 1}` : ""}.mp4`,
    is_primary: index === 0,
    part: movie.file_count > 1 ? index + 1 : null,
    version_label: "",
  }));
  versions.set(movie.id, next);
  return next;
}

function detailFor(movie: MovieSummary): MovieDetail {
  return {
    id: movie.id,
    total_files: movie.file_count,
    locked_fields: protectedFields.get(movie.id) ?? [],
    local_only: movie.local_only,
    source_url: null,
    code: movie.code,
    title: movie.title,
    description:
      "这是开发期演示数据，用于在浏览器里检查封面墙与详情面板的排版，不代表任何真实影片信息。",
    duration: movie.duration,
    cover_portrait: movie.cover_portrait,
    cover_landscape: movie.cover_landscape,
    release_date: movie.release_date,
    series: movie.series,
    studio: movie.studio,
    maker: movie.maker,
    category: movie.category,
    director: movie.director,
    source: movie.scraped_at ? "javbus" : null,
    scraped_at: movie.scraped_at,
    scrape_error: movie.scrape_error,
    actors: movie.actors,
  };
}

function importStats(paths: number): ImportStats {
  return {
    matched: paths,
    conflicts: 0,
    ignored: 0,
    unmatched: 0,
    movies_created: paths,
    files_inserted: paths,
    identified_movies: paths,
  };
}

function scanOutcome(paths: number): ScanOutcome {
  return {
    ...importStats(paths),
    complete: true,
    skipped_entries: 0,
    excluded: 1,
    unmatched: pending.filter((f) => !f.ignored).length,
  };
}

type MockArgs = Record<string, unknown> | undefined;

export async function invokeMock<T>(command: string, args: MockArgs): Promise<T> {
  const value = (() => {
    const id = Number(args?.libraryId ?? 1);
    const inScope = scopedMovies(id);
    const file = () => inScope.flatMap((m) => filesFor(m, id)).find((f) => f.id === args?.fileId);
    switch (command) {
      case "pending_files":
        return id === 1 ? [...pending] : [];
      case "ignore_pending": {
        const target = pending.find((r) => r.id === args?.fileId);
        if (target) target.ignored = Boolean(args?.ignored);
        return;
      }
      case "find_matches":
        return movies
          .filter((m) => m.code.toLowerCase() === String(args?.code).toLowerCase())
          .map((m) => ({
            ...m,
            libraries: libraries.find((l) => l.id === owners.get(m.id))?.name,
            sample_path: filesFor(m, owners.get(m.id) ?? 1)[0]?.path,
          }));
      case "assign_file": {
        const input = args?.assignment as Assignment;
        let path = "";
        if (input.pending) {
          const row = pending.findIndex((f) => f.id === input.fileId);
          if (row < 0) throw new Error("待处理文件已变更");
          path = pending.splice(row, 1)[0].path;
        } else {
          const old = inScope.find((m) => filesFor(m, id).some((f) => f.id === input.fileId));
          if (!old) throw new Error("找不到文件");
          const items = filesFor(old, id);
          path = items.splice(
            items.findIndex((f) => f.id === input.fileId),
            1,
          )[0].path;
          old.file_count = items.length;
          if (items.length) items[0].is_primary = true;
        }
        if (input.existingId) {
          const existing = movies.find((m) => m.id === input.existingId)!;
          filesFor(existing, id).push({
            id: input.fileId + 10000,
            path,
            version_label: "",
            part: null,
            is_primary: false,
          });
          existing.file_count++;
          return existing.id;
        }
        const code = input.localOnly ? path.split("\\").pop()!.split(".")[0] : input.code;
        const movie: MovieSummary = {
          ...movies[0],
          id: Math.max(64, ...movies.map((m) => m.id)) + 1,
          code,
          title: input.localOnly ? code : null,
          cover_portrait: null,
          cover_landscape: null,
          missing_portrait: true,
          missing_landscape: true,
          series: null,
          actors: null,
          duration: null,
          maker: null,
          studio: null,
          category: null,
          director: null,
          release_date: null,
          file_count: 1,
          needs_scrape: !input.localOnly,
          local_only: input.localOnly,
          scraped_at: null,
          scrape_error: null,
          duplicate_code: movies.some((m) => m.code === code),
          created_at: new Date().toISOString(),
        };
        if (movie.duplicate_code)
          movies.forEach((m) => {
            if (m.code === code) m.duplicate_code = true;
          });
        movies.unshift(movie);
        owners.set(movie.id, id);
        versions.set(movie.id, [
          { id: movie.id * 10, path, part: null, is_primary: true, version_label: "" },
        ]);
        return movie.id;
      }
      case "configure_file": {
        const current = file();
        if (current) {
          current.version_label = String(args?.label);
          if (args?.preferred) {
            const items = inScope
              .map((m) => filesFor(m, id))
              .find((rows) => rows.includes(current))!;
            items.forEach((v) => {
              v.is_primary = v === current;
            });
          }
        }
        return;
      }
      case "set_movie_locks":
        protectedFields.set(Number(args?.movieId), args?.fields as string[]);
        return;
      case "get_scan_rules":
        return rules.get(id) ?? DEFAULT_RULES;
      case "set_scan_rules":
        rules.set(id, args?.rules as ScanRules);
        return;
      case "preview_scan_rule": {
        const sample = String(args?.sample);
        const rule = args?.rules as ScanRules;
        if (rule.excludeKeywords.some((w) => sample.includes(w))) return "按规则排除";
        return sample.match(/[A-Z]+-\d+/i)?.[0] ?? "演示模式只识别常规番号";
      }
      case "get_saved_filters":
        return presets.get(id) ?? [];
      case "set_saved_filters":
        presets.set(id, args?.filters);
        return;
      case "check_library_files":
        return inScope
          .filter((m) => m.id === 6)
          .flatMap((m) =>
            filesFor(m, id)
              .filter((f) => !f.path.includes("重新定位"))
              .map((f) => ({ file_id: f.id, path: f.path, movie_id: m.id })),
          );
      case "relink_file": {
        const target = args?.pending ? pending.find((f) => f.id === args?.fileId) : file();
        if (target) target.path = String(args?.path);
        return;
      }
      case "relocate_library": {
        const library = libraries.find((l) => l.id === id)!;
        if (args?.commit) library.path = String(args?.path);
        return {
          affected: inScope.length,
          external: 0,
          missing: 0,
          destination: String(args?.path),
        };
      }
      case "list_backups":
        return [...snapshots];
      case "open_backup_folder":
        return;
      case "create_backup":
      case "restore_backup": {
        const snapshot = {
          id: "demo-" + Date.now(),
          movies: movies.length,
          covers: movies.length,
          created_at: Math.floor(Date.now() / 1000),
          schema: 7,
          automatic: command === "restore_backup",
          missing: 0,
        };
        snapshots.unshift(snapshot);
        return snapshot;
      }
      case "scrape_history":
        return jobs.filter((job) => jobOwner.get(job.id) === id);
      case "scrape_results":
        return jobRows.get(Number(args?.taskId)) ?? [];
      case "db_self_test":
        return "sqlite ok, schema_version=7, libraries=2 (demo)";
      case "list_libraries":
        return libraries.map((library) => ({
          ...library,
          movie_count: scopedMovies(library.id).length,
        }));
      case "add_library":
        return 1;
      case "rename_library": {
        const libraryId = args?.libraryId as number;
        const name = String(args?.name ?? "").trim();
        libraries = libraries.map((library) =>
          library.id === libraryId ? { ...library, name } : library,
        );
        return null;
      }
      case "reorder_libraries": {
        const ids = (args?.libraryIds as number[]) ?? [];
        libraries = ids
          .map((id) => libraries.find((library) => library.id === id))
          .filter((library): library is Library => Boolean(library));
        return null;
      }
      case "delete_library": {
        const libraryId = args?.libraryId as number;
        const library = libraries.find((entry) => entry.id === libraryId);
        const removedIds = new Set(scopedMovies(libraryId).map((movie) => movie.id));
        libraries = libraries.filter((entry) => entry.id !== libraryId);
        movies = movies.filter((movie) => !removedIds.has(movie.id));
        return {
          name: library?.name ?? "",
          movies_deleted: removedIds.size,
          files_deleted: removedIds.size,
        };
      }
      case "validate_library_folder":
        return String(args?.path ?? "").trim();
      case "list_movies": {
        const scoped = scopedMovies(args?.libraryId as number | null).map((movie) => ({
          ...movie,
          primary_path: id ? filesFor(movie, id).find(f => f.is_primary)?.path ?? null : null,
        }));
        const search = String(args?.search ?? "")
          .trim()
          .toLowerCase();
        if (!search) {
          return scoped;
        }
        // Mirrors the backend filter across metadata and paths.
        return scoped.filter(
          (movie) =>
            movie.code.toLowerCase().includes(search) ||
            [
              movie.title,
              movie.actors,
              movie.series,
              movie.studio,
              movie.maker,
              movie.category,
              movie.director,
              ...filesFor(movie, id).map((f) => f.path),
            ]
              .join(" ")
              .toLowerCase()
              .includes(search),
        );
      }
      case "get_movie": {
        const movie = movies.find((entry) => entry.id === args?.movieId);
        if (!movie) {
          throw new Error("找不到影片");
        }
        return detailFor(movie);
      }
      case "get_movie_files": {
        const movie = movies.find((entry) => entry.id === args?.movieId);
        const libraryId = args?.libraryId as number;
        return movie && scopedMovies(libraryId).some((entry) => entry.id === movie.id)
          ? filesFor(movie, libraryId)
          : [];
      }
      case "open_movie":
        return "已调用系统播放器（演示模式）";
      case "open_movie_file": {
        const libraryId = args?.libraryId as number;
        const fileId = args?.fileId as number;
        const file = scopedMovies(libraryId)
          .flatMap((movie) => filesFor(movie, libraryId))
          .find((entry) => entry.id === fileId);
        if (!file) {
          throw new Error("当前影片库中找不到该文件");
        }
        return `已调用系统播放器（演示模式）：${file.path}`;
      }
      case "open_movie_location": {
        const movie = movies.find((entry) => entry.id === args?.movieId);
        const libraryId = args?.libraryId as number;
        return `${libraryRoot(libraryId)}\\${movie?.code ?? "unknown"}.mp4`;
      }
      case "open_cover_file":
        return "演示模式不会调用系统图片查看器";
      case "delete_movies": {
        const ids = (args?.movieIds as number[]) ?? [];
        const libraryId = args?.libraryId as number;
        if (!libraryId) {
          throw new Error("请先选择影片库");
        }
        const scopedIds = new Set(scopedMovies(libraryId).map((movie) => movie.id));
        const removedIds = new Set(ids.filter((id) => scopedIds.has(id)));
        movies = movies.filter((movie) => !removedIds.has(movie.id));
        return removedIds.size;
      }
      case "scan_library":
        return scanOutcome(12);
      case "add_video_files":
        return scanOutcome((args?.paths as string[]).length);
      case "set_movie_cover": {
        const kind = args?.kind as "portrait" | "landscape";
        const source = args?.sourcePath as string | null;
        movies = movies.map((movie) =>
          movie.id === args?.movieId
            ? {
                ...movie,
                [kind === "portrait" ? "cover_portrait" : "cover_landscape"]: source,
              }
            : movie,
        );
        return source;
      }
      case "update_movie_meta": {
        const input = args as unknown as {
          movieId: number;
          code: string | null;
          title: string | null;
          series: string | null;
          studio: string | null;
          duration: number | null;
          maker: string | null;
          actors: string | null;
        };
        movies = movies.map((movie) =>
          movie.id === input.movieId
            ? {
                ...movie,
                code: input.code?.trim() || movie.code,
                local_only: movie.local_only && input.code === movie.code,
                category: String(args?.category ?? "") || null,
                director: String(args?.director ?? "") || null,
                release_date: String(args?.releaseDate ?? "") || null,
                title: input.title?.trim() || null,
                series: input.series?.trim() || null,
                studio: input.studio?.trim() || null,
                maker: input.maker?.trim() || null,
                actors: input.actors?.trim() || null,
                duration: input.duration,
              }
            : movie,
        );
        return null;
      }
      case "get_ui_settings":
        return settings;
      case "set_ui_settings": {
        const values = args?.values as Record<string, string>;
        const next = { ...settings };
        if ("material_mode" in values && !["liquid", "solid"].includes(values.material_mode)) {
          throw new Error("界面材质无效");
        }
        for (const [key, value] of Object.entries(values)) {
          Object.assign(next, {
            [key]: typeof settings[key as keyof UiSettings] === "number" ? Number(value) :
                typeof settings[key as keyof UiSettings] === "boolean" ? value === "1" : value,
          });
        }
        if (
          next.scrape_base_javlibrary !== settings.scrape_base_javlibrary ||
          next.scrape_proxy !== settings.scrape_proxy
        ) {
          next.scrape_verified_javlibrary = false;
          next.scrape_cookie_javlibrary_at = 0;
        }
        settings = next;
        writeSettings(settings);
        return null;
      }
      case "set_ui_setting": {
        const key = args?.key as keyof UiSettings;
        const raw = args?.value as string;
        if (key === "material_mode" && !["liquid", "solid"].includes(raw)) {
          throw new Error("界面材质无效");
        }
        if (key === "motion_mode") {
          if (!["system", "full", "reduced"].includes(raw)) {
            throw new Error("动效设置无效");
          }
          settings = {
            ...settings,
            motion_mode: raw as MotionMode,
          };
          writeSettings(settings);
          return null;
        }
        if (key === "cover_columns_portrait" || key === "cover_columns_landscape") {
          const parsed = Number(raw);
          if (!Number.isFinite(parsed)) {
            throw new Error("列数必须是数字");
          }
          const columns = Math.min(10, Math.max(2, Math.round(parsed)));
          settings = { ...settings, [key]: columns };
          writeSettings(settings);
          return null;
        }
        settings = {
          ...settings,
          [key]: typeof settings[key] === "boolean" ? raw === "1" : raw,
        };
        writeSettings(settings);
        return null;
      }
      case "open_scrape_verification":
        // The demo runs in a plain browser: there is no window to open.
        throw new Error("演示模式没有人机验证窗口");
      case "reset_scrape_state": {
        const hadCredential = settings.scrape_verified_javlibrary;
        settings = {
          ...settings,
          scrape_verified_javlibrary: false,
          scrape_cookie_javlibrary_at: 0,
        };
        writeSettings(settings);
        return {
          credential_cleared: hadCredential,
          cache_rows: 0,
          browsing_data_cleared: true,
        };
      }
      case "scrape_movie": {
        const movie = movies.find((entry) => entry.id === args?.movieId);
        if (!movie) {
          throw new Error("找不到影片");
        }
        if (movie.id === 3 && !args?.candidateUrl) {
          return {
            candidates: [1, 2].map((i) => ({
              title: "演示候选 " + i,
              code: movie.code,
              release_date: "202" + i + "-04-02",
              url: "https://example.invalid/" + i,
              thumb_url: null,
            })),
          };
        }
        addJob(id, [movie], !!args?.force);
        movies = movies.map((entry) =>
          entry.id === movie.id
            ? {
                ...entry,
                scraped_at: new Date().toISOString(),
                scrape_error: null,
                cover_portrait: entry.cover_portrait ?? demoCover(entry.code, "portrait", entry.id),
                cover_landscape:
                  entry.cover_landscape ?? demoCover(entry.code, "landscape", entry.id),
              }
            : entry,
        );
        return {
          movie_id: movie.id,
          source: settings.scrape_source,
          title: movie.title,
          cover_saved: true,
          from_cache: false,
          filled: ["标题", "发行日期", "类别×3"],
          skipped: [],
          tags: 3,
          actors: 2,
          warnings: [],
          candidates: [],
        } satisfies ScrapeOutcome;
      }
      case "scrape_library": {
        const scoped = args?.libraryId as number | null;
        const pending = scopedMovies(scoped).filter(
          (movie) => !movie.local_only && (args?.onlyMissing !== true || movie.needs_scrape),
        );
        addJob(id, pending, !!args?.force);
        movies = movies.map((movie) =>
          pending.some((entry) => entry.id === movie.id)
            ? { ...movie, scraped_at: new Date().toISOString(), scrape_error: null }
            : movie,
        );
        return {
          total: pending.length,
          succeeded: pending.length,
          failed: 0,
          warnings: 0,
          stopped: false,
          aborted: false,
          errors: [],
          needs_verification: false,
        } satisfies ScrapeBatchStats;
      }
      case "scrape_movies": {
        const ids = (args?.movieIds as number[]) ?? [];
        const selected = movies.filter((movie) => ids.includes(movie.id));
        addJob(id, selected, !!args?.force);
        movies = movies.map((movie) =>
          ids.includes(movie.id)
            ? {
                ...movie,
                scraped_at: new Date().toISOString(),
                scrape_error: null,
                cover_portrait: movie.cover_portrait ?? demoCover(movie.code, "portrait", movie.id),
                cover_landscape:
                  movie.cover_landscape ?? demoCover(movie.code, "landscape", movie.id),
              }
            : movie,
        );
        return {
          total: selected.length,
          succeeded: selected.length,
          failed: 0,
          warnings: 0,
          stopped: false,
          aborted: false,
          errors: [],
          needs_verification: false,
        } satisfies ScrapeBatchStats;
      }
      case "cancel_scrape_batch":
        return null;
      case "log_frontend":
        return null;
      case "read_cover_data_url":
        throw new Error("演示模式使用 data: 封面，无需回退");
      case "log_file_path":
        return "F:\\演示\\data\\logs\\vaultra.log";
      case "open_log_folder":
        return "F:\\演示\\data\\logs";
      default:
        throw new Error(`演示模式未实现命令：${command}`);
    }
  })();

  return structuredClone(value) as T;
}

export function demoScanProgress(): ScanProgress[] {
  return [
    { phase: "scanning", current: 0, total: 0, message: "正在扫描" },
    { phase: "importing", current: 12, total: 64, message: "正在导入" },
    { phase: "complete", current: 64, total: 64, message: "扫描完成" },
  ];
}
