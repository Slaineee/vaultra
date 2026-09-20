# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user owns and maintains a private local video collection. Other
Windows users with the same need may use the product, but each installation is
for one person and does not introduce accounts, collaboration, or cloud sync.

The user's job is to index, organize, browse, and play a local collection
without having to manage metadata by hand or risk changing the source media.

## Product Purpose

Vaultra makes a local video collection searchable and pleasant to browse while
leaving the media files untouched. It indexes what is already on disk, keeps
application data separate from media folders, and uses optional metadata
scraping only as an enhancement.

Success means the library remains complete and usable offline and when a
scraping source fails. The user can still scan, browse, edit metadata, manage
covers, and play the collection without depending on an account, cloud service,
or an external metadata source.

## Positioning

Vaultra is a local-first, read-only video library manager. Its mechanism is the
combination of an independent SQLite library, a cover-wall and list browsing
experience, system-player playback, and replaceable optional scrapers. The
video files are never moved, renamed, rewritten, or accompanied by files in the
media folders.

## Operating Context

Vaultra is a Windows desktop application built with Tauri 2, a Rust backend,
and a React WebView frontend. It is distributed primarily as a portable
executable for real-machine testing and use.

Application data lives under `data\` next to the executable by default, or in
the directory selected by `VAULTRA_DATA_DIR`. The database, cover files,
thumbnails, logs, and settings belong to the application data area. Media
folders are read-only inputs.

The product works with local folders and files, the system default media
player, and a single SQLite database. Scraping is optional and runs through
configurable sources; a source can require an interactive browser verification
or become unavailable without making the local library unusable.

## Capabilities and Constraints

- Multiple libraries can be created, renamed, reordered, switched, and deleted
  without deleting the underlying video files.
- Libraries are populated by folder scanning, file selection, drag-and-drop,
  or a manually entered file path.
- The application parses common video codes, probes local media metadata, and
  stores movies, files, covers, and metadata in a local SQLite database.
- The main collection supports a virtualized cover wall and list view, search,
  filters, sort controls, portrait and landscape covers, and persistent view
  preferences.
- Movie details expose confirmed metadata fields and editable values in a
  right-side sheet. Empty fields are hidden by the interface.
- Cover images come only from scraping or explicit user-provided files. The
  product does not fabricate covers or derive them from video frames.
- Playback delegates to the system player and does not change library state.
- Scraping is optional, configurable, cached locally, and may be reset. A
  browser verification can be required when a source demands it.
- Deletion removes only library records, associated metadata, and application-
  managed cover files. It never deletes the source video.
- There are no user accounts, collaboration, cloud synchronization, personal
  ratings, favourite state, or watched state.
- The product is Windows-only for the current and planned desktop experience.
- Fluent operation and ease of use are durable requirements: browsing,
  scanning, switching libraries, editing, and playback should stay responsive
  and predictable.
- Media integrity is a hard constraint: video files are never moved, renamed,
  rewritten, or supplemented with files in the media directory.
- Offline local management is a hard constraint: losing network access or a
  scraping source must not block the core library workflow.

## Brand Commitments

The product name is Vaultra. The existing application icon and layered source
assets live in `design/vaultra-icon/` and are the current identity assets.

The repository also records binding UI constraints for Windows desktop use,
including an Operate-first posture, native Windows expectations, and an
accessible keyboard-visible focus state. These constraints are preserved for
later design work rather than restated as a visual-world decision here.

## Evidence on Hand

The repository contains a working Tauri application, Rust backend modules, a
React frontend, automated Rust tests, build commands, design-token source,
application icon assets, and long-form project history in `MEMORY.md`,
`PLAN.md`, and `AGENTS.md`.

There are no customer testimonials, public benchmarks, pricing claims, or
production usage metrics. Future work must not invent them.

## Product Principles

1. Preserve the user's media and data boundaries: indexing is not ownership.
2. Keep the local library complete without accounts, cloud services, or network
   access.
3. Treat scraping as an optional enhancement with a local manual fallback.
4. Optimize for fast, fluent, predictable operation on a personal Windows
   desktop collection.
5. Keep the product single-user and simple, without adding social, rating, or
   cloud features that change its positioning.
