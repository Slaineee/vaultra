import type {
  ImportStats,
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
      code,
      title: TITLES[index % TITLES.length],
      duration: 2400 + ((index * 137) % 5400),
      cover_portrait: hasPortrait ? demoCover(code, "portrait", index) : null,
      cover_landscape: hasLandscape ? demoCover(code, "landscape", index) : null,
      created_at: created.toISOString(),
      series: index % 4 === 0 ? SERIES[index % SERIES.length] : null,
      studio: index % 3 === 0 ? STUDIOS[index % STUDIOS.length] : null,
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

const DEFAULT_SETTINGS: UiSettings = {
  cover_mode: "portrait",
  cover_columns_portrait: 6,
  cover_columns_landscape: 3,
  view_mode: "grid",
  sort_key: "added",
  motion_mode: "system",
  scrape_source: "javbus",
  scrape_base_javbus: "https://www.javbus.com",
  scrape_base_javlibrary: "https://www.javlibrary.com",
  scrape_cookie_javlibrary: "",
  scrape_cookie_javlibrary_at: 0,
  scrape_proxy: "",
  scrape_cache_days: 7,
  scrape_delay_ms: 1200,
  scrape_timeout_secs: 20,
};

const SETTINGS_KEY = "vaultra.demo.settings";

function readSettings(): UiSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return DEFAULT_SETTINGS;
    }
    const stored = JSON.parse(raw) as Partial<UiSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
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
  const half = Math.ceil(movies.length / 2);
  return libraryId === 1 ? movies.slice(0, half) : movies.slice(half);
}

function libraryRoot(libraryId: number): string {
  return libraryId === 2 ? "G:\\影片归档" : "F:\\媒体\\影片";
}

function filesFor(movie: MovieSummary, libraryId: number): MovieFile[] {
  const root = libraryRoot(libraryId);
  return Array.from({ length: movie.file_count }, (_, index) => ({
    id: movie.id * 10 + index,
    path: `${root}\\${movie.code}${index > 0 ? `-CD${index + 1}` : ""}.mp4`,
    size: 1_200_000_000 + movie.id * 8_000_000 + index * 400_000_000,
    width: index === 0 ? 1920 : 1280,
    height: index === 0 ? 1080 : 720,
    duration: movie.duration,
    is_primary: index === 0,
  }));
}

function detailFor(movie: MovieSummary): MovieDetail {
  return {
    id: movie.id,
    code: movie.code,
    title: movie.title,
    description:
      "这是开发期演示数据，用于在浏览器里检查封面墙与详情面板的排版，不代表任何真实影片信息。",
    duration: movie.duration,
    cover_portrait: movie.cover_portrait,
    cover_landscape: movie.cover_landscape,
    release_date: movie.id % 4 === 0 ? "2024-05-01" : null,
    series: movie.series,
    studio: movie.studio,
    maker: movie.maker,
    category: CATEGORIES[movie.id % CATEGORIES.length],
    director: movie.id % 3 === 0 ? "示例导演" : null,
    source: movie.scraped_at ? "javbus" : null,
    scraped_at: movie.scraped_at,
    scrape_error: movie.scrape_error,
    actors: movie.id % 2 === 0 ? "示例演员甲, 示例演员乙" : null,
  };
}

function importStats(paths: number): ImportStats {
  return {
    matched: paths,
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
    pruned_files: 0,
    prune_skipped: false,
    prune_error: null,
  };
}

type MockArgs = Record<string, unknown> | undefined;

export async function invokeMock<T>(command: string, args: MockArgs): Promise<T> {
  const value = (() => {
    switch (command) {
      case "db_self_test":
        return "sqlite ok, schema_version=2, libraries=2 (demo)";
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
        const scoped = scopedMovies(args?.libraryId as number | null);
        const search = String(args?.search ?? "")
          .trim()
          .toLowerCase();
        if (!search) {
          return scoped;
        }
        // Mirrors the backend filter: code or title, case-insensitive.
        return scoped.filter(
          (movie) =>
            movie.code.toLowerCase().includes(search) ||
            (movie.title ?? "").toLowerCase().includes(search),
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
        return importStats((args?.paths as string[]).length);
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
      case "set_ui_setting": {
        const key = args?.key as keyof UiSettings;
        const raw = args?.value as string;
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
        if (
          key === "cover_columns_portrait" ||
          key === "cover_columns_landscape"
        ) {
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
          [key]: raw,
        };
        writeSettings(settings);
        return null;
      }
      case "open_scrape_verification":
        // The demo runs in a plain browser: there is no window to open.
        throw new Error("演示模式没有人机验证窗口");
      case "reset_scrape_state": {
        const hadCredential = settings.scrape_cookie_javlibrary.length > 0;
        settings = {
          ...settings,
          scrape_cookie_javlibrary: "",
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
        movies = movies.map((entry) =>
          entry.id === movie.id
            ? {
                ...entry,
                scraped_at: new Date().toISOString(),
                scrape_error: null,
                cover_portrait:
                  entry.cover_portrait ?? demoCover(entry.code, "portrait", entry.id),
                cover_landscape:
                  entry.cover_landscape ?? demoCover(entry.code, "landscape", entry.id),
              }
            : entry,
        );
        return {
          movie_id: movie.id,
          source: "javbus",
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
          (movie) => args?.onlyMissing !== true || !movie.scraped_at,
        );
        movies = movies.map((movie) =>
          pending.some((entry) => entry.id === movie.id)
            ? { ...movie, scraped_at: new Date().toISOString(), scrape_error: null }
            : movie,
        );
        return {
          total: pending.length,
          succeeded: pending.length,
          failed: 0,
          stopped: false,
          aborted: false,
          errors: [],
          needs_verification: false,
        } satisfies ScrapeBatchStats;
      }
      case "scrape_movies": {
        const ids = (args?.movieIds as number[]) ?? [];
        const selected = movies.filter((movie) => ids.includes(movie.id));
        movies = movies.map((movie) =>
          ids.includes(movie.id)
            ? {
                ...movie,
                scraped_at: new Date().toISOString(),
                scrape_error: null,
                cover_portrait:
                  movie.cover_portrait ?? demoCover(movie.code, "portrait", movie.id),
                cover_landscape:
                  movie.cover_landscape ?? demoCover(movie.code, "landscape", movie.id),
              }
            : movie,
        );
        return {
          total: selected.length,
          succeeded: selected.length,
          failed: 0,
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

  return value as T;
}

export function demoScanProgress(): ScanProgress[] {
  return [
    { phase: "scanning", current: 0, total: 0, message: "正在扫描" },
    { phase: "importing", current: 12, total: 64, message: "正在导入" },
    { phase: "complete", current: 64, total: 64, message: "扫描完成" },
  ];
}
