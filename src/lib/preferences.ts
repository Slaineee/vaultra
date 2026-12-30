import type { UiSettings, ScrapeSource, ScanRules } from "./types";

export const SOURCE_NAMES: Record<ScrapeSource, string> = {
  javbus: "JavBus",
  javdb: "JavDB",
  jav321: "Jav321",
  javlibrary: "JavLibrary",
};
export const DEFAULT_RULES: ScanRules = {
  excludeFolders: [],
  excludeKeywords: [],
  extensions: [],
  pattern: "",
  useParent: false,
};

export const DEFAULT_SETTINGS: UiSettings = {
  cover_mode: "portrait",
  cover_columns_portrait: 6,
  cover_columns_landscape: 3,
  view_mode: "grid",
  sort_key: "added",
  motion_mode: "system",
  material_mode: "liquid",
  ambient_color: true,
  remember_sidebar: true,
  sidebar_collapsed: false,
  scrape_source: "javbus",
  scrape_base_javdb: "https://javdb.com",
  scrape_base_jav321: "https://www.jav321.com",
  scrape_base_javbus: "https://www.javbus.com",
  scrape_base_javlibrary: "https://www.javlibrary.com",
  scrape_verified_javlibrary: false,
  scrape_cookie_javlibrary_at: 0,
  scrape_proxy: "",
  scrape_cache_days: 7,
  scrape_delay_ms: 1200,
  scrape_timeout_secs: 20,
};
