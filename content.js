const LIGHTNING_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="#facc15" style="display:block;pointer-events:none;"><path d="M13 2L3 14h7v8l11-12h-8l3-8z"/></svg>`;

let enableDirectClip = true;
let enableBulkDownload = true;

function applySettings() {
    if (document.body) {
        document.body.classList.toggle('omnix-no-direct-clip', !enableDirectClip);
        document.body.classList.toggle('omnix-no-bulk-download', !enableBulkDownload);
    }
}

if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
    chrome.storage.sync.get({ enableDirectClip: true, enableBulkDownload: true }, (items) => {
        enableDirectClip = items.enableDirectClip !== false;
        enableBulkDownload = items.enableBulkDownload !== false;
        applySettings();
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'sync') {
            if (changes.enableDirectClip !== undefined) {
                enableDirectClip = changes.enableDirectClip.newValue !== false;
            }
            if (changes.enableBulkDownload !== undefined) {
                enableBulkDownload = changes.enableBulkDownload.newValue !== false;
            }
            applySettings();
        }
    });
}

function extractImageSrc(el) {
    if (el.tagName === 'IMG') {
        return el.getAttribute('data-src') || el.getAttribute('data-original') || el.currentSrc || el.src;
    }
    const dataSrc = el.getAttribute('data-src') || el.getAttribute('data-original');
    if (dataSrc) return dataSrc;
    const bg = window.getComputedStyle(el).backgroundImage;
    if (bg && bg !== 'none') {
        const matchBg = bg.match(/url\("?(.+?)"?\)/);
        if (matchBg) return matchBg[1];
    }
    return null;
}

function processColnectImage(el, src) {
    if (src.includes('/ui/') || src.includes('icon')) return null;

    let highResUrl = src;
    if (highResUrl.includes('/t/')) {
        highResUrl = highResUrl.replace('/t/', '/b/');
    } else if (highResUrl.includes('/s/')) {
        highResUrl = highResUrl.replace('/s/', '/b/');
    }
    if (highResUrl.startsWith('//')) {
        highResUrl = 'https:' + highResUrl;
    }

    // Attempt to find colnectRef
    let colnectRef = null;
    let current = el.parentElement;
    while (current && current !== document.body) {
        const ibox = current.querySelector('.ibox');
        if (ibox && ibox.getAttribute('data-xid')) {
            colnectRef = ibox.getAttribute('data-xid');
            break;
        }
        const headerLink = current.querySelector('h2.item_header a');
        if (headerLink) {
            const matchHref = headerLink.getAttribute('href')?.match(/\/([0-9]+)-/);
            if (matchHref) {
                colnectRef = matchHref[1];
                break;
            }
        }
        current = current.parentElement;
    }

    if (!colnectRef) {
        const ibox = document.querySelector('.ibox');
        if (ibox && ibox.getAttribute('data-xid')) {
            colnectRef = ibox.getAttribute('data-xid');
        } else {
            const matchUrl = window.location.href.match(/\/([0-9]+)-[^/]+$/);
            if (matchUrl) colnectRef = matchUrl[1];
        }
    }

    const urlParts = src.split('/');
    let originalFilename = urlParts[urlParts.length - 1].split('?')[0];
    try {
        originalFilename = decodeURIComponent(originalFilename);
    } catch (e) {}

    let filename = originalFilename;
    if (colnectRef) {
        filename = `colnect-${colnectRef}-${originalFilename}`;
    }
    return { highResUrl, filename, caption: `Colnect item ${colnectRef || ''}`.trim() };
}

function processEbayImage(el, src) {
    // Only target eBay listing images (hosted on ebayimg.com/images/g/ or ebayimg.com/thumbs/)
    if (!src.includes('ebayimg.com/images/g/') && !src.includes('ebayimg.com/thumbs/')) {
        return null;
    }

    // Upgrade to 1600px maximum resolution
    let highResUrl = src.replace(/\/s-l\d+\.(jpg|webp|png|jpeg)/i, '/s-l1600.jpg');
    if (highResUrl.startsWith('//')) {
        highResUrl = 'https:' + highResUrl;
    }

    // Extract eBay Item ID
    let ebayItemId = null;
    const urlMatch = window.location.href.match(/\/itm\/(?:[^\/]+\/)?(\d{9,14})/);
    if (urlMatch) {
        ebayItemId = urlMatch[1];
    }

    // Fallback: check search result card link
    if (!ebayItemId) {
        let current = el.parentElement;
        while (current && current !== document.body) {
            const link = current.querySelector('a[href*="/itm/"]');
            if (link) {
                const m = link.href.match(/\/itm\/(?:[^\/]+\/)?(\d{9,14})/);
                if (m) {
                    ebayItemId = m[1];
                    break;
                }
            }
            current = current.parentElement;
        }
    }

    // Fallback: data-item-id
    if (!ebayItemId) {
        const itemEl = document.querySelector('[data-item-id]');
        if (itemEl) ebayItemId = itemEl.getAttribute('data-item-id');
    }

    const urlParts = highResUrl.split('/');
    let originalFilename = urlParts[urlParts.length - 1].split('?')[0];
    try {
        originalFilename = decodeURIComponent(originalFilename);
    } catch (e) {}

    let filename = originalFilename;
    if (ebayItemId) {
        filename = `ebay-${ebayItemId}-${originalFilename}`;
    } else {
        filename = `ebay-${originalFilename}`;
    }

    return { highResUrl, filename, caption: `eBay item ${ebayItemId || ''}`.trim() };
}

function extractImagesAndInjectButtons() {
    applyBulkDownloadSetting();
    const isColnect = window.location.hostname.includes('colnect');
    const isEbay = window.location.hostname.includes('ebay');
    if (!isColnect && !isEbay) return;

    const elements = document.querySelectorAll('img, [data-src], [data-original]');

    elements.forEach(el => {
        if (el.hasAttribute('data-omnix-injected')) return;

        const src = extractImageSrc(el);
        if (!src) return;

        let itemData = null;
        if (isColnect && (src.includes('colnect.net') || src.includes('colnect.com'))) {
            itemData = processColnectImage(el, src);
        } else if (isEbay && src.includes('ebayimg.com')) {
            itemData = processEbayImage(el, src);
        }

        if (!itemData) return;

        // Skip tiny images
        if (el.tagName === 'IMG' && el.width < 50 && el.height < 50 && el.width > 0) return;

        el.setAttribute('data-omnix-injected', 'true');
        const { highResUrl, filename, caption } = itemData;

        const btnGroup = document.createElement('div');
        btnGroup.className = 'omnix-btn-group';

        // 1. Direct clip to active item in Omnix (Lightning bolt)
        const btnClip = document.createElement('button');
        btnClip.innerHTML = LIGHTNING_SVG;
        btnClip.className = 'omnix-action-btn omnix-clip-btn';
        btnClip.title = `Clip directly to active item in Omnix`;
        btnClip.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            btnClip.innerHTML = '⏳';

            chrome.runtime.sendMessage({
                action: 'clipToOmnix',
                url: highResUrl,
                filename: filename,
                caption: caption
            }, (response) => {
                if (response && response.success) {
                    btnClip.innerHTML = '⚡';
                    btnClip.title = `Clipped to ${response.itemTitle || 'Omnix'}!`;
                } else {
                    btnClip.innerHTML = '❌';
                    const errMsg = response?.error || 'Omnix not running or no active item';
                    btnClip.title = errMsg;
                    console.error('Omnix Clip error:', errMsg);
                }
                setTimeout(() => {
                    btnClip.innerHTML = LIGHTNING_SVG;
                    btnClip.title = 'Clip directly to active item in Omnix';
                }, 2500);
            });
        };

        // 2. Download to disk for bulk import (Download arrow)
        const btnDl = document.createElement('button');
        btnDl.innerHTML = '📥';
        btnDl.className = 'omnix-action-btn omnix-dl-btn';
        btnDl.title = `Download for bulk import (${filename})`;
        btnDl.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            btnDl.innerHTML = '⏳';

            chrome.runtime.sendMessage({
                action: 'downloadImage',
                url: highResUrl,
                filename: filename
            }, (response) => {
                if (response && response.success) {
                    btnDl.innerHTML = '✅';
                    btnDl.title = `Downloaded: ${filename}`;
                } else {
                    btnDl.innerHTML = '❌';
                    const errMsg = response?.error || 'Download failed';
                    btnDl.title = errMsg;
                    console.error('Omnix download error:', errMsg);
                }
                setTimeout(() => {
                    btnDl.innerHTML = '📥';
                    btnDl.title = `Download for bulk import (${filename})`;
                }, 2500);
            });
        };

        btnGroup.appendChild(btnClip);
        btnGroup.appendChild(btnDl);
        document.body.appendChild(btnGroup);

        const updatePosition = () => {
            if (!document.body.contains(el) || el.width === 0 || el.height === 0) {
                btnGroup.style.display = 'none';
                return;
            }

            const rect = el.getBoundingClientRect();
            btnGroup.style.display = 'flex';
            btnGroup.style.position = 'absolute';
            const groupWidth = (btnGroup.offsetWidth > 0) ? btnGroup.offsetWidth : (enableBulkDownload ? 74 : 36);
            btnGroup.style.left = (rect.right + window.scrollX - groupWidth) + 'px';
            btnGroup.style.top = (rect.bottom + window.scrollY - 36) + 'px';
        };

        updatePosition();
        window.addEventListener('resize', updatePosition);
        setInterval(updatePosition, 1000);
    });
}

setInterval(extractImagesAndInjectButtons, 1500);
