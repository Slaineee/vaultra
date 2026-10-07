export type Library = {
  id: number;
  name: string;
  path: string;
  enabled: boolean;
  movie_count: number;
};

export type LibraryDeleteSummary = {
  name: string;
  movies_deleted: number;
  files_deleted: number;
};

export type MovieSummary = {
  id: number;
  code: string;
  title: string | null;
  duration: number | null;
  cover_portrait: string | null;
  cover_landscape: string | null;
  created_at: string;
  series: string | null;
  studio: string | null;
  maker: string | null;
  actors: string | null;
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
  cover_portrait: string | null;
  cover_landscape: string | null;
  series: string | null;
  studio: string | null;
  maker: string | null;
  release_date: string | null;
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

export type ImportStats = {
  matched: number;
  unmatched: number;
  movies_created: number;
  files_inserted: number;
  identified_movies: number;
};

export type ScanOutcome = ImportStats & {
  complete: boolean;
  skipped_entries: number;
  pruned_files: number;
  prune_skipped: boolean;
  prune_error: string | null;
};

export type ScanProgress = {
  phase: string;
  current: number;
  total: number;
  message: string;
};

/** A movie keeps one cover per aspect ratio; the wall switches between them. */
export type CoverKind = "portrait" | "landscape";
export type CoverMode = CoverKind;
export type ViewMode = "grid" | "list";
export type SortKey = "added" | "code" | "title";
export type MotionMode = "system" | "full" | "reduced";

export type UiSettings = {
  cover_mode: CoverMode;
  cover_columns_portrait: number;
  cover_columns_landscape: number;
  view_mode: ViewMode;
  sort_key: SortKey;
  motion_mode: MotionMode;
  scrape_source: ScrapeSource;
  scrape_base_javbus: string;
  scrape_base_javlibrary: string;
  /** Cloudflare clearance cookie captured by the verification window. */
  scrape_cookie_javlibrary: string;
  /** Unix seconds of the last capture, 0 when the source was never verified. */
  scrape_cookie_javlibrary_at: number;
  scrape_proxy: string;
  scrape_cache_days: number;
  scrape_delay_ms: number;
  scrape_timeout_secs: number;
};

export type ScrapeSource = "javbus" | "javlibrary";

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
  /** Non-empty when several works share the code: the user picks one. */
  candidates: ScrapeCandidate[];
};

export type ScrapeCandidate = {
  code: string;
  url: string;
  title: string | null;
  release_date: string | null;
  thumb_url: string | null;
};

export type ScrapeBatchStats = {
  total: number;
  succeeded: number;
  failed: number;
  stopped: boolean;
  /** A source-level failure stopped the batch after the first failed movie. */
  aborted: boolean;
  errors: string[];
  /** True when a failure was a source asking for a browser check. */
  needs_verification: boolean;
};

/** Rejection shape of `scrape_movie`: a bot check is not a missing movie. */
export type ScrapeFailure = {
  message: string;
  needs_verification: boolean;
};

/** Payload of the `scrape-verification` event. */
export type ScrapeVerificationEvent = {
  status: "opened" | "ok" | "failed" | "timeout";
  message: string;
};

/** What a scrape-state reset removed. */
export type ScrapeResetSummary = {
  credential_cleared: boolean;
  cache_rows: number;
  browsing_data_cleared: boolean;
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
  director: string | null;
  maker: string | null;
  actors: string | null;
};

/** Everything the wall and the list offer for a single movie. */
export type MovieActions = {
  open: (movie: MovieSummary) => void;
  /** Open the detail sheet directly in edit mode. */
  edit: (movie: MovieSummary) => void;
  play: (movie: MovieSummary) => void;
  scrape: (movie: MovieSummary) => void;
  revealLocation: (movie: MovieSummary) => void;
  openCover: (movie: MovieSummary, kind: CoverKind) => void;
  remove: (movie: MovieSummary) => void;
};
