# Changelog

All notable changes to Omnix Clipper from v1.5 onward are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.6.0] - 2026-12-21

### Added
- **Master enable/disable toggle**: Pause all extension overlays, context menus, and queue keyboard shortcuts from the toolbar popup, with an `OFF` badge shown on the toolbar icon while disabled.
- **Colnect item action bar**: Look up the current Colnect item in Omnix, create a new Omnix item from the page metadata, or update missing fields on an existing item directly from Colnect item pages (`colnect_page.js`).
- **Inline queue navigation on single-item pages**: Added inline previous/next queue buttons directly on single-item pages.

### Fixed
- **Structured bulk download filenames**: Probe high-resolution and fallback image URLs (with a 10-second timeout) and download via the verified HTTP(S) URL so Chrome preserves structured filenames instead of falling back to `download.jpeg` on `data:` URIs.
- **Extension reload resilience**: Guard content script messaging against invalidated extension contexts after an extension reload, surfacing a clear refresh prompt instead of leaving action buttons stuck.

## [1.5.0] - 2026-12-14

### Added
- **Same-tab queue navigation**: Step forward and backward through Omnix items in the current tab via the popup or keyboard shortcuts (`Alt+N` for next, `Alt+P` for previous).
- **Floating queue HUD**: In-page floating HUD for navigating the active Omnix item queue.
- **Queue workflow options**: Added toggles to skip items that already have images and to optionally auto-advance to the next item after clipping.
