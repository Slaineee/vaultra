---
name: Vaultra
description: "A private, local-first screening room for a read-only video library."
colors:
  primary: "#5fc0dd"
  primary-strong: "#86d8ef"
  background: "#0c0f14"
  foreground: "#eef4fb"
  card: "#121821"
  popover: "#151c26"
  secondary: "#1a222d"
  muted: "#19212b"
  muted-foreground: "#a8b6c8"
  accent: "#202a36"
  destructive: "#ef7d90"
  border: "#293442"
  input: "#303c4c"
  ring: "#5fc0dd"
  success: "#6fd7b0"
  surface-content: "#10161e"
  surface-panel: "#141b25"
  surface-raised: "#18212d"
  primary-soft: "color-mix(in srgb, #5fc0dd 12%, transparent)"
  input-surface: "color-mix(in srgb, #303c4c 20%, transparent)"
  glass-border: "color-mix(in srgb, #ffffff 11%, transparent)"
  glass-rim: "color-mix(in srgb, #ffffff 14%, transparent)"
  glass-tint: "color-mix(in srgb, #101720 82%, transparent)"
  glass-tint-strong: "color-mix(in srgb, #111821 91%, transparent)"
typography:
  display:
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0"
  headline:
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "0"
  title:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.35
rounded:
  compact: "4px"
  control: "8px"
  panel: "12px"
  overlay: "16px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.foreground}"
    typography: "{typography.title}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.primary-strong}"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.foreground}"
    typography: "{typography.title}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "32px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.title}"
    rounded: "{rounded.control}"
    padding: "0 6px"
    height: "24px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.foreground}"
    typography: "{typography.title}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "32px"
  input:
    backgroundColor: "{colors.input-surface}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    height: "32px"
    width: "260px"
  input-focus:
    backgroundColor: "color-mix(in srgb, #0c0f14 45%, transparent)"
  navigation-item:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.panel}"
    padding: "10px"
  navigation-item-active:
    backgroundColor: "{colors.primary-soft}"
  toolbar:
    backgroundColor: "{colors.glass-tint-strong}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    padding: "16px 24px 10px"
  cover-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.panel}"
  list-row:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.panel}"
    padding: "8px 8px 8px 12px"
  panel:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.panel}"
    padding: "16px"
  dialog:
    backgroundColor: "{colors.popover}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.overlay}"
    padding: "24px"
---

# Design System: Vaultra

## Overview

**Creative North Star: "The Private Screening Room"**

Vaultra is a quiet archival workstation that opens into a private screening
room. The shell is dark, cool, and cinematic, but the work remains operational:
scanning, sorting, reading, editing, and playing. Expression comes from
precision, layered surfaces, and stable geometry rather than ornament.

Depth is selective. Navigation, the library toolbar, dialogs, sheets, and
transient menus may use translucent glass; content walls, metadata sheets, and
dense reading surfaces remain solid. Glacier Cyan behaves like a signal light
rather than a wash of color, so the interface keeps its calm while the user's
cover art carries most of the visual energy.

**Key Characteristics:**

- Dark-only cool neutrals with one restrained Glacier Cyan accent.
- Glass used as a shell, not as the default material for every surface.
- Dense, scan-first layouts with generous separation between major regions.
- Solid content surfaces and stable card geometry while browsing.
- Windows-native typography, controls, shortcuts, and window behavior.
- Motion limited to state, hierarchy, and feedback.

## Colors

The palette is a blue-black room with a single cyan signal. Most of the screen
is neutral; Glacier Cyan marks action, selection, focus, and progress. Coral and
mint are status colors only.

### Primary

- **Glacier Cyan:** Primary actions, focus rings, selected navigation, active
  filters, progress, and other state signals.
- **Ice Highlight:** Hover and emphasis for primary controls. It is a lighter
  expression of the same accent, not a second brand color.

### Tertiary

- **Signal Coral:** Destructive actions and error states only.
- **Status Mint:** Healthy database and successful status only.

### Neutral

- **Midnight Slate:** The application foundation and darkest neutral.
- **Screening Charcoal:** Solid content surfaces and cover-wall backplates.
- **Cabinet Navy:** Panels, settings sections, and raised containers.
- **Raised Slate:** Controls and small raised surfaces.
- **Reel Surface:** Movie cards and list rows.
- **Popover Navy:** Dialogs, sheets, menus, and overlays.
- **Archive Ink:** Muted backgrounds and inactive control surfaces.
- **Type Mist:** Secondary text, paths, timestamps, and metadata labels.
- **Divider Steel:** Borders, separators, and structural edges.
- **Field Steel:** Input outlines and field affordances.

### Named Rules

**The One Accent Rule.** Glacier Cyan is the only brand accent. Keep it rare:
controls and state signals should occupy a small fraction of any screen.

**The Status-Only Color Rule.** Signal Coral and Status Mint never become
decorative accents. They communicate destructive or successful state only.

## Typography

**Display Font:** Segoe UI Variable Display (with Windows native fallbacks)
**Body Font:** Segoe UI Variable Text (with Windows native fallbacks)
**Code Font:** Platform monospace, reserved for movie codes, paths, and
version-like data.

**Character:** Native, compact, and calm. The interface should feel at home
inside Windows while the weight contrast gives the cover wall and detail sheet
a cinematic hierarchy.

### Hierarchy

- **Display** (600, 22px, 1.35): Movie detail titles and other focused overlay
  headings.
- **Headline** (600, 20px, 1.25): Library titles and primary application
  headings.
- **Title** (600, 14px, 1.35): Component labels, card titles, panel headings.
- **Body** (400, 14px, 1.5): Main reading text, descriptions, and controls.
- **Label** (500, 11px, 1.35): Paths, counts, metadata, and dense secondary
  information.

### Named Rules

**The Native Windows Rule.** Use the Segoe UI Variable family and native
fallbacks. Do not introduce a separate display face unless Vaultra's brand
identity is deliberately changed.

**The Stable Tracking Rule.** New type roles use zero letter spacing. The
existing small tightening in display headings is an implementation artifact,
not a new system-wide permission.

## Layout

Vaultra is a landscape Windows desktop surface with a 1440 x 900 default
window and a 960 x 540 minimum. The application uses a fixed 40px custom title
bar, a 264px library sidebar, and a flexible main collection area.

The library toolbar spans the top of the main surface and may wrap into two
rows: title and primary actions first, display controls and filters second.
Content begins at least 12px below the toolbar. Collection gutters are 24px,
the top/bottom content rhythm is 16px/32px, and cover-wall rows use 16px gaps.
List rows use 8px separation and grow with the selected thumbnail size.

The wall is virtualized. Portrait and landscape modes each persist a target
number of covers per row; the effective range is clamped by the available
width, and each card width is derived from the content width so the row fills
the collection area. The sidebar is fixed and independently scrollable; the
main collection remains the dominant surface. The layout must remain coherent
at the minimum window size without falling back to a mobile composition.

## Elevation & Depth

Vaultra uses a hybrid system: translucent glass for the shell and overlays,
tonal layering for solid content, and restrained shadows for state. Cards at
rest rely on border and surface contrast; shadows strengthen on hover,
selection, drag, or overlay.

### Shadow Vocabulary

- **Panel shadow** (`0 28px 80px rgb(0 0 0 / 52%)`): Large dialogs and sheets.
- **Raised shadow** (`0 12px 34px rgb(0 0 0 / 28%)`): Panels and raised
  containers.
- **Control shadow** (`0 8px 24px rgb(3 10 16 / 24%)`): Interactive controls
  when lifted by state.
- **Brand shadow** (`0 10px 28px rgb(95 192 221 / 18%)`): Primary action and
  navigation emphasis.
- **Glass shadow** (`0 18px 44px rgb(0 0 0 / 34%)`): Translucent shells and
  transient surfaces.

### Named Rules

**The Glass Is a Shell Rule.** Glass belongs to navigation, toolbar, menus,
dialogs, sheets, and transient overlays. Do not turn every panel into glass.

**The Solid Reading Surface Rule.** Dense content, metadata, settings cards,
and repeated library items stay solid or nearly opaque. Readability outranks
translucency.

**The State-Only Shadow Rule.** Shadows explain hover, selection, layering, or
motion. They are not static decoration for every card.

## Shapes

The geometry is calm and consistent: compact accents use 4px corners, controls
use 8px, panels and navigation rows use 12px, and dialogs or sheets use 16px.
The full-width toolbar is externally square and separates itself with a bottom
edge, while its internal controls keep the normal control radius.

Borders are thin, cool, and structural. Depth is communicated through surface
steps rather than heavy outlines. Circular geometry is reserved for status
dots, checkboxes, and compact indicators; pills are not the default container
shape.

**The Geometry Stability Rule.** Hover, selection, and drag may change color,
shadow, or position by a small amount, but never rewrite the component's corner
radius or produce an incompatible silhouette.

## Components

### Buttons

- **Shape:** Restrained 8px corners with one-line labels.
- **Primary:** Glacier Cyan with dark primary text, 32px default toolbar
  height, icon and label separated by 8px.
- **Hover / Focus:** Primary buttons brighten to Ice Highlight; focus uses a
  3px translucent cyan ring; active state presses down by 1px and scales
  slightly inward.
- **Secondary:** Dark raised surface with a subtle border, used for adjacent
  actions such as adding video or scraping.
- **Ghost:** Transparent by default, gaining Archive Ink and foreground text on
  hover; suitable for low-priority toolbar and dialog actions.
- **Destructive:** Signal Coral with dark destructive text, reserved for
  confirmed delete or reset actions.
- **Icon buttons:** Square 24px, 32px, or 40px controls using Lucide icons at
  1.5 stroke width.

### Inputs / Fields

- **Style:** 8px radius, 32px compact toolbar height, Field Steel outline,
  translucent raised fill, and a quiet inset highlight.
- **Focus:** Glacier Cyan border, translucent cyan ring, and a restrained
  shadow.
- **Placeholder / Disabled:** Type Mist for placeholders; reduced opacity and
  no pointer interaction for disabled fields.
- **Error:** Signal Coral border and ring.
- **Search:** Leading search icon and optional trailing clear control remain
  inside the field bounds.

### Navigation

- **Sidebar:** 264px glass-navigation rail with a narrow right border and a
  single-column library list.
- **Item:** 12px radius, icon tile, library name, path, movie count, and a
  drag/loading slot. Default rows are transparent; hover uses Archive Ink.
- **Active:** Glacier Cyan soft fill, cyan icon tile, brighter title, and a
  subtle inset highlight.
- **Drag:** The lifted row stays opaque, keeps the same 12px radius, and uses
  an inset cyan edge. Do not scale it or add a black outer shadow.
- **Titlebar:** 40px draggable surface with the Vaultra wordmark, version badge,
  and standard minimize / maximize / close controls.

### Library Toolbar

- **Character:** The signature control surface of the collection.
- **Surface:** A stronger glass tint than navigation so cover art scrolling
  underneath never reads as if it overlaps the controls.
- **Row 1:** Library title and path, search, scan, add-video menu, scrape menu,
  and optional stop control.
- **Row 2:** Cover ratio, size slider, grid/list view, sorting, filters, count,
  and batch-select entry.
- **Selection Bar:** Appears only after the user enters batch mode and uses the
  primary-soft tint plus a top border.

### Cover Cards / Containers

- **Shape:** 12px corners, 1px border, solid Reel Surface behind the image.
- **Sizing:** The width is computed from the current row count and content
  width; portrait and landscape keep separate remembered column preferences.
- **Default:** No heavy shadow. The image area owns the visual weight; a 34px
  caption stack sits below with a 13px title and 11px metadata.
- **Hover:** The whole card lifts by 1px, border shifts toward Glacier Cyan,
  and a restrained shadow appears.
- **Selected / Checked:** Cyan border and ring; selected cards remain stable in
  size.
- **Overlay:** A bottom gradient may expose duration and playback only on
  hover or focus.
- **Cover Integrity:** A missing portrait or landscape cover uses the shared
  placeholder. Never substitute the other ratio.

### List Rows

- **Shape:** 12px corners with an 8px separation rhythm.
- **Structure:** Thumbnail, title and compact metadata, optional maker/studio,
  and a trailing play action.
- **Default / Hover:** Solid card surface by default, lighter Archive Ink and a
  cyan-tinted border on hover.
- **Selected / Checked:** Cyan ring and stronger shadow without changing row
  height.
- **Virtualization:** Row height is calculated from the selected thumbnail
  height; larger thumbnails increase row height instead of overlapping.

### Dialogs and Sheets

- **Dialog:** 16px radius, Popover Navy surface, 24px padding, 58% black
  shadow, and a blurred background overlay.
- **Sheet:** Right-side detail surface with a solid header, scrollable body,
  and 560px maximum width. Metadata fields and files use quiet separated
  sections rather than nested cards.
- **Settings Dialog:** Full-width sections for scrape sources, network,
  scraping rhythm, reset, and logs; source cards share the same vertical
  baseline.
- **Close / Cancel:** Always available, visually secondary, and keyboard
  reachable.

### Status and Chips

- **Badge:** Compact 20px outline or secondary chip with tabular numerals for
  counts.
- **Status:** Dot or icon plus text. Status Mint means healthy; Signal Coral
  means destructive or failed.
- **Selection:** Cyan fill or ring; no additional accent family.

## Do's and Don'ts

### Do:

- **Do** keep Glacier Cyan rare and let neutral surfaces carry most of the
  screen.
- **Do** use glass only for navigation, toolbar, overlays, and transient
  surfaces.
- **Do** keep dense content, metadata, and repeated library items solid or
  nearly opaque.
- **Do** keep controls at 8px, panels at 12px, and overlays at 16px radius.
- **Do** preserve stable card and row geometry through hover, selection, and
  drag.
- **Do** use Lucide icons with a consistent 1.5 stroke width.
- **Do** expose visible keyboard focus and respect reduced-motion and
  reduced-transparency preferences.
- **Do** let real cover art carry visual energy; the interface should recede.

### Don't:

- **Don't** use AI-purple gradients, neon glow buttons, gradient text, or
  scattered accent colors.
- **Don't** apply glass to every surface or trade text contrast for
  translucency.
- **Don't** place cards inside cards or turn page sections into floating card
  compositions.
- **Don't** add decorative light orbs, bokeh blobs, or similar ornamental
  geometry.
- **Don't** use entrance fades for library content or library switches.
- **Don't** scale dragged library rows or give them a black outer shadow.
- **Don't** fabricate covers, generate covers from video frames, or render a
  missing cover in the wrong aspect ratio.
- **Don't** use continuous or decorative animation where a state transition
  would communicate the change.
- **Don't** apply negative letter spacing to new type roles; the existing
  display tightening is legacy behavior only.
