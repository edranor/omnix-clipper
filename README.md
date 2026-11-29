# Omnix Clipper

Omnix Clipper is a companion Chrome Extension designed to streamline the process of capturing reference images from Colnect, eBay, dealer sites, and websites across the web directly into your local Omnix catalog.

## Features

### 1. In-Page HUD Buttons (Universal + Colnect & eBay)
Floating HUD action buttons appear over images on websites you browse, with specialized item-ID detection and resolution upgrading for Colnect and eBay as well as generic caption/image extraction for dealer and auction sites:
- **Blue Lightning Bolt (⚡)**: **Direct Clip to Omnix** — Instantly streams the photo directly into your matching or active reference item in Omnix Desktop via the local HTTP API. No files saved to disk, no manual importing needed.
- **Green Download Icon (📥)**: **Download for Bulk Import** — Downloads the uncompressed image to your Downloads folder formatted with the source ref (e.g. `colnect-1658-image.jpg` or `ebay-384918239101-s-l1600.jpg`) ready for Omnix's Bulk Image Importer.

### 2. Auto Resolution Upgrading
- **eBay**: Preview and filmstrip thumbnails (such as `s-l300`, `s-l500`, or `s-l640`) are automatically upgraded to the full-size, uncompressed **`s-l1600`** photo uploaded by the seller.
- **Colnect**: Thumbnail URLs (`/t/` and `/s/`) are automatically upgraded to full resolution (`/b/`).
- **Other Websites**: Automatically follows parent image links and `data-zoom-image` / `data-large-img` / `data-full-url` attributes when available.

### 3. Universal Right-Click Menu (Any Website)
On any website (Delcampe, Spink, Heritage Auctions, Wikipedia, dealer sites, etc.):
- Right-click any image → **Clip Image to Omnix (⚡)**: Directly injects the photo into your matching or active Omnix reference item.
- Right-click any image → **Download for Bulk Import (📥)**: Silently downloads the image named for Omnix bulk import (if enabled).

### 4. Extension Settings & Toolbar Popup
Click the Omnix Clipper icon in your Chrome toolbar or go to Extension Options:
- **Connection Status**: Real-time connection status to Omnix Desktop API (`127.0.0.1:8765`) and the current active item title.
- **Direct API Clip (⚡) Toggle**: Turn the direct clip button and context menu item on or off.
- **Bulk Import Download (📥) Toggle**: Turn the bulk download button and context menu item on or off. At least one clipping option must remain enabled.

## Installation

1. Clone or download this repository.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle switch in the top right corner.
4. Click the **Load unpacked** button in the top left.
5. Select the `omnix-clipper` directory (or click the reload icon if already loaded).
6. Navigate to any Colnect, eBay, or dealer page, or right-click any image on the web.

## Acceptable Use

This tool is designed purely as a personal cataloging assistant to automate the "Right Click -> Save As" and import process. It does not automate page navigation or mass-scrape databases. Please use it responsibly and in accordance with acceptable personal use policies.

## License

This project is licensed under the GNU General Public License v3.0 or later — see [LICENSE](LICENSE) for details.
