import { invoke } from "@tauri-apps/api/core";
import { invokeMock } from "./mock";
import type {
  CoverKind,
  ImportStats,
  Library,
  LibraryDeleteSummary,
  MovieDetail,
  MovieFile,
  MovieMetaInput,
  MovieSummary,
  ScrapeBatchStats,
  ScrapeFailure,
  ScrapeOutcome,
  ScrapeResetSummary,
  ScrapeSource,
  ScanOutcome,
  UiSettings,
} from "./types";

export const isDemoMode =
  import.meta.env.DEV && import.meta.env.VITE_VAULTRA_DEMO === "1";

function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (isDemoMode) {
    return invokeMock<T>(command, args);
  }
  return invoke<T>(command, args).catch((error) => {
    // Argument-name and permission failures happen before the Rust command
    // body runs, so the Rust logger never sees them. Record them here.
    if (command !== "log_frontend") {
      void invoke("log_frontend", {
        level: "error",
        message: `invoke ${command} failed: ${String(error)}`,
      }).catch(() => {});
    }
    throw error;
  });
}

/**
 * Normalise a scrape rejection. A source that answers with a bot challenge
 * rejects with `{ message, needs_verification }`; demo mode and IPC-level
 * failures reject with a plain string.
 */
export function scrapeFailure(error: unknown): ScrapeFailure {
  if (error && typeof error === "object" && "message" in error) {
    const value = error as Partial<ScrapeFailure>;
    return {
      message: String(value.message ?? "刮削失败"),
      needs_verification: Boolean(value.needs_verification),
    };
  }
  return { message: String(error), needs_verification: false };
}

// Tauri v2 converts Rust parameter names to camelCase for the JS side
// (ArgumentCase::Camel is the macro default), so every argument below is
// camelCase even though the Rust parameters stay snake_case.
export const api = {
  showMainWindow: () => call<void>("show_main_window"),
  dbSelfTest: () => call<string>("db_self_test"),

  listLibraries: () => call<Library[]>("list_libraries"),
  addLibrary: (name: string, path: string) =>
    call<number>("add_library", { name, path }),
  renameLibrary: (libraryId: number, name: string) =>
    call<void>("rename_library", { libraryId, name }),
  reorderLibraries: (libraryIds: number[]) =>
    call<void>("reorder_libraries", { libraryIds }),
  deleteLibrary: (libraryId: number) =>
    call<LibraryDeleteSummary>("delete_library", { libraryId }),
  validateLibraryFolder: (path: string) =>
    call<string>("validate_library_folder", { path }),

  /** \`search\` filters in SQLite; null means "the whole library". */
  listMovies: (libraryId: number | null, search?: string) =>
    call<MovieSummary[]>("list_movies", { libraryId, search: search ?? null }),
  getMovie: (movieId: number) => call<MovieDetail>("get_movie", { movieId }),
  getMovieFiles: (movieId: number, libraryId: number) =>
    call<MovieFile[]>("get_movie_files", { movieId, libraryId }),
  updateMovieMeta: (input: MovieMetaInput) =>
    call<void>("update_movie_meta", {
      movieId: input.movie_id,
      title: input.title,
      code: input.code,
      description: input.description,
      category: input.category,
      series: input.series,
      studio: input.studio,
      releaseDate: input.release_date,
      duration: input.duration,
      director: input.director,
      maker: input.maker,
      actors: input.actors,
    }),

  openMovie: (movieId: number, libraryId: number) =>
    call<string>("open_movie", { movieId, libraryId }),
  openMovieFile: (fileId: number, libraryId: number) =>
    call<string>("open_movie_file", { fileId, libraryId }),
  openMovieLocation: (movieId: number, libraryId: number) =>
    call<string>("open_movie_location", { movieId, libraryId }),
  openCoverFile: (movieId: number, kind: CoverKind) =>
    call<string>("open_cover_file", { movieId, kind }),
  deleteMovies: (movieIds: number[], libraryId: number) =>
    call<number>("delete_movies", { movieIds, libraryId }),

  scanLibrary: (libraryId: number) =>
    call<ScanOutcome>("scan_library", { libraryId }),
  addVideoFiles: (libraryId: number, paths: string[]) =>
    call<ImportStats>("add_video_files", { libraryId, paths }),

  setMovieCover: (movieId: number, kind: CoverKind, sourcePath: string | null) =>
    call<string | null>("set_movie_cover", {
      movieId,
      kind,
      sourcePath,
    }),
  /** Fallback transport when the asset protocol cannot serve a cover. */
  coverDataUrl: (path: string) => call<string>("read_cover_data_url", { path }),

  scrapeMovie: (movieId: number, force: boolean, candidateUrl?: string | null) =>
    call<ScrapeOutcome>("scrape_movie", {
      movieId,
      force,
      candidateUrl: candidateUrl ?? null,
    }),
  scrapeLibrary: (libraryId: number | null, onlyMissing: boolean, force: boolean) =>
    call<ScrapeBatchStats>("scrape_library", {
      libraryId,
      onlyMissing,
      force,
    }),
  scrapeMovies: (movieIds: number[], force: boolean) =>
    call<ScrapeBatchStats>("scrape_movies", { movieIds, force }),
  /** Ask the running batch to stop after the movie it is working on. */
  cancelScrapeBatch: () => call<void>("cancel_scrape_batch"),

  /** Open the browser-check window for a source that uses Cloudflare. */
  openScrapeVerification: (source: ScrapeSource) =>
    call<void>("open_scrape_verification", { source }),

  /** Clear the stored credential, the metadata cache and the webview data. */
  resetScrapeState: () => call<ScrapeResetSummary>("reset_scrape_state"),

  getUiSettings: () => call<UiSettings>("get_ui_settings"),
  setUiSetting: (key: keyof UiSettings, value: string) =>
    call<void>("set_ui_setting", { key, value }),

  logFrontend: (level: "info" | "warn" | "error", message: string) =>
    call<void>("log_frontend", { level, message }),
  logFilePath: () => call<string | null>("log_file_path"),
  openLogFolder: () => call<string>("open_log_folder"),
};
