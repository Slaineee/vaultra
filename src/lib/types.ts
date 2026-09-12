export type Library = {
  id: number;
  name: string;
  path: string;
  enabled: boolean;
  movie_count: number;
};

export type MovieSummary = {
  id: number;
  code: string;
  title: string | null;
  duration: number | null;
  favorite: boolean;
  watched_at: string | null;
  cover_portrait: string | null;
  cover_landscape: string | null;
  created_at: string;
  my_rating: number | null;
  series: string | null;
  studio: string | null;
  scraped_at: string | null;
  scrape_error: string | null;
  file_count: number;
};

export type MovieDetail = {
  id: number;
  code: string;
  title: string | null;
  description: string | null;
  duration: number | null;
  favorite: boolean;
  my_rating: number | null;
  watched_at: string | null;
  cover_portrait: string | null;
  cover_landscape: string | null;
  release_date: string | null;
  series: string | null;
  studio: string | null;
  category: string | null;
  director: string | null;
  source: string | null;
  scraped_at: string | null;
  scrape_error: string | null;
  actors: string | null;
};

export type MovieFile = {
  id: number;
  path: string;
  size: number | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  is_primary: boolean;
};

export type LibraryStats = {
  total_movies: number;
  favorite_movies: number;
  watched_movies: number;
  with_cover: number;
  without_cover: number;
  total_files: number;
  total_duration: number;
};

export type ImportStats = {
  matched: number;
  unmatched: number;
  movies_created: number;
  files_inserted: number;
};

export type CoverGenerationStats = {
  generated: number;
  thumbs_generated: number;
  failed: number;
  errors: string[];
};

export type ScanProgress = {
  phase: string;
  current: number;
  total: number;
};

/** A movie keeps one cover per aspect ratio; the wall switches between them. */
export type CoverKind = "portrait" | "landscape";
export type CoverMode = CoverKind;
export type ViewMode = "grid" | "list";
export type SortKey = "added" | "code" | "title";

export type UiSettings = {
  cover_mode: CoverMode;
  cover_size_portrait: number;
  cover_size_landscape: number;
  view_mode: ViewMode;
  sort_key: SortKey;
  scrape_source: ScrapeSource;
  scrape_fallback: boolean;
  scrape_base_javbus: string;
  scrape_base_javlibrary: string;
  scrape_proxy: string;
  scrape_cache_days: number;
  scrape_delay_ms: number;
  scrape_timeout_secs: number;
};

export type ScrapeSource = "javbus" | "javlibrary" | "auto";

export type ScrapeProgress = {
  phase: string;
  current: number;
  total: number;
  code: string;
  message: string;
};

export type ScrapeOutcome = {
  movie_id: number;
  source: string;
  title: string | null;
  cover_saved: boolean;
  from_cache: boolean;
  filled: string[];
  skipped: string[];
  tags: number;
  actors: number;
  warnings: string[];
};

export type ScrapeBatchStats = {
  total: number;
  succeeded: number;
  failed: number;
  stopped: boolean;
  errors: string[];
};

export type MovieMetaInput = {
  movie_id: number;
  title: string | null;
  code: string | null;
  description: string | null;
  category: string | null;
  series: string | null;
  studio: string | null;
  release_date: string | null;
  duration: number | null;
  my_rating: number | null;
};
