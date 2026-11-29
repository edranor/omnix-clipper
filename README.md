# Omnix Clipper

Omnix Clipper is an optional, unofficial Chrome Extension designed to streamline the process of downloading reference images from Colnect for personal use. It was originally built for use with a local Omnix catalog, but works standalone.

## Why this exists

Colnect employs various UI techniques (such as lazy-loading, invisible click-intercepting overlays, and forceful `Content-Disposition` HTTP headers) that make manually saving images tedious and breaks most standard image downloading extensions. 

This extension injects a Heads-Up Display (HUD) download button directly over the images. When clicked, it intelligently extracts the Colnect Reference ID from the page, bypasses the server's HTTP headers, and silently saves the high-resolution image directly to your Downloads folder perfectly named (e.g., `colnect-1658-image.jpg`).

## Installation

1. Clone or download this repository.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle switch in the top right corner.
4. Click the **Load unpacked** button in the top left.
5. Select the cloned `omnix-clipper` directory.
6. Navigate to any Colnect item or list page, and blue `📥` buttons will automatically appear on the images.

## Fragility & Maintenance

**Disclaimer:** This is a fragile DOM-scraping utility. It relies on the specific HTML structure and URL patterns currently used by Colnect (e.g., looking for `<h2 class="item_header">`). 

If Colnect updates their website design or changes their URL schema, this extension will likely stop working and will require the CSS selectors in `content.js` to be manually updated to match the new layout.

## Acceptable Use

This tool is designed purely as a personal workflow assistant to automate the "Right Click -> Save As" process. It does not automate page navigation or mass-scrape the Colnect database. Please use it responsibly and in accordance with acceptable personal use policies.
