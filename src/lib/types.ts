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
  needs_scrape: boolean;
  local_only: boolean;
  release_date: string | null;
  category: string | null;
  director: string | null;
  missing_portrait: boolean;
  missing_landscape: boolean;
  duplicate_code: boolean;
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
  /** The default file in this library. Older builds omit the path. */
  primary_path?: string | null;
};

export type MovieDetail = {
  total_files: number;
  local_only: boolean;
  locked_fields: string[];
  source_url: string | null;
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
  is_primary: boolean;
  version_label: string;
  part: number | null;
};

export type ImportStats = {
  matched: number;
  unmatched: number;
  movies_created: number;
  files_inserted: number;
  identified_movies: number;
  conflicts: number;
  ignored: number;
};

export type ScanOutcome = ImportStats & {
  complete: boolean;
  skipped_entries: number;
  excluded: number;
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
export type MaterialMode = "liquid" | "frosted" | "solid";

export type UiSettings = {
  cover_mode: CoverMode;
  cover_columns_portrait: number;
  cover_columns_landscape: number;
  view_mode: ViewMode;
  sort_key: SortKey;
  motion_mode: MotionMode;
  material_mode: MaterialMode;
  ambient_color: boolean;
  remember_sidebar: boolean;
  sidebar_collapsed: boolean;
  scrape_source: ScrapeSource;
  scrape_base_javbus: string;
  scrape_base_javlibrary: string;
  scrape_base_javdb: string;
  scrape_base_jav321: string;
  /** The backend only exposes verification state, never the cookie. */
  scrape_verified_javlibrary: boolean;
  /** Unix seconds of the last capture, 0 when the source was never verified. */
  scrape_cookie_javlibrary_at: number;
  scrape_proxy: string;
  scrape_cache_days: number;
  scrape_delay_ms: number;
  scrape_timeout_secs: number;
};

export type ScrapeSource = "javbus" | "javlibrary" | "javdb" | "jav321";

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
  warnings: number;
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

export type PendingFile = {
  id: number;
  path: string;
  file_name: string;
  reason: string;
  ignored: boolean;
  suggested_code: string | null;
};

export type MatchChoice = {
  id: number;
  code: string;
  title: string | null;
  release_date: string | null;
  libraries: string | null;
  sample_path: string | null;
};

export type Assignment = {
  fileId: number;
  pending: boolean;
  code: string;
  existingId: number | null;
  localOnly: boolean;
};

export type MissingFile = { movie_id: number; file_id: number; path: string };
export type ScanRules = {
  excludeFolders: string[];
  excludeKeywords: string[];
  extensions: string[];
  useParent: boolean;
  pattern: string;
};
export type Relocation = {
  destination: string;
  affected: number;
  external: number;
  missing: number;
};
export type Snapshot = {
  id: string;
  schema: number;
  created_at: number;
  movies: number;
  covers: number;
  missing: number;
  automatic: boolean;
};
export type ScrapeJob = {
  id: number;
  source: ScrapeSource;
  created_at: string;
  status: "running" | "completed" | "interrupted" | "stopped" | "aborted";
  force: boolean;
  total: number;
  done: number;
  failed: number;
  warnings: number;
  pending: number;
  error: string | null;
};
export type JobItem = {
  sample_path?: string | null;
  movie_id: number;
  code: string;
  status: "pending" | "success" | "warning" | "blocked" | "failed" | "ambiguous";
  message: string;
  available: boolean;
};
export type ManagementTab = "pending" | "jobs" | "health" | "rules" | "storage";
