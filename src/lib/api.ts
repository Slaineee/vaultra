import { invoke } from "@tauri-apps/api/core";
import { invokeMock } from "./mock";
import type {
  CoverGenerationStats,
  CoverKind,
  ImportStats,
  Library,
  LibraryStats,
  MovieDetail,
  MovieFile,
  MovieMetaInput,
  MovieSummary,
  UiSettings,
} from "./types";

export const isDemoMode =
  import.meta.env.DEV && import.meta.env.VITE_VAULTRA_DEMO === "1";

function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (isDemoMode) {
    return invokeMock<T>(command, args);
  }
  return invoke<T>(command, args);
}

export const api = {
  dbSelfTest: () => call<string>("db_self_test"),

  listLibraries: () => call<Library[]>("list_libraries"),
  addLibrary: (name: string, path: string) =>
    call<number>("add_library", { name, path }),

  listMovies: (libraryId: number | null) =>
    call<MovieSummary[]>("list_movies", { library_id: libraryId }),
  getMovie: (movieId: number) => call<MovieDetail>("get_movie", { movie_id: movieId }),
  getMovieFiles: (movieId: number) =>
    call<MovieFile[]>("get_movie_files", { movie_id: movieId }),
  updateMovieMeta: (input: MovieMetaInput) =>
    call<void>("update_movie_meta", { ...input }),

  openMovie: (movieId: number) => call<string>("open_movie", { movie_id: movieId }),
  setFavorite: (movieId: number, favorite: boolean) =>
    call<void>("set_favorite", { movie_id: movieId, favorite }),

  scanLibrary: (libraryId: number) =>
    call<ImportStats>("scan_library", { library_id: libraryId }),
  addVideoFiles: (libraryId: number, paths: string[]) =>
    call<ImportStats>("add_video_files", { library_id: libraryId, paths }),

  extractMovieCover: (movieId: number) =>
    call<string>("extract_movie_cover", { movie_id: movieId }),
  setMovieCover: (movieId: number, kind: CoverKind, sourcePath: string | null) =>
    call<string | null>("set_movie_cover", {
      movie_id: movieId,
      kind,
      source_path: sourcePath,
    }),
  generateMissingCovers: (libraryId: number | null) =>
    call<CoverGenerationStats>("generate_missing_covers", { library_id: libraryId }),

  getLibraryStats: (libraryId: number | null) =>
    call<LibraryStats>("get_library_stats", { library_id: libraryId }),

  getUiSettings: () => call<UiSettings>("get_ui_settings"),
  setUiSetting: (key: keyof UiSettings, value: string) =>
    call<void>("set_ui_setting", { key, value }),

  enableWindowBackdrop: () => call<boolean>("enable_window_backdrop"),
};
