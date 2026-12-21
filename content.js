// Copyright (C) 2026 Robert Scott
// SPDX-License-Identifier: GPL-3.0-or-later

const LIGHTNING_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="#facc15" style="display:block;pointer-events:none;"><path d="M13 2L3 14h7v8l11-12h-8l3-8z"/></svg>`;

let clipperEnabled = true;
let enableDirectClip = true;
let enableBulkDownload = true;

function applySettings() {
    if (document.body) {
        document.body.classList.toggle('omnix-disabled', !clipperEnabled);
        document.body.classList.toggle('omnix-no-direct-clip', !enableDirectClip);
        document.body.classList.toggle('omnix-no-bulk-download', !enableBulkDownload);
    }
}

if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
    chrome.storage.sync.get({ enabled: true, enableDirectClip: true, enableBulkDownload: true }, (items) => {
        clipperEnabled = items.enabled !== false;
        enableDirectClip = items.enableDirectClip !== false;
        enableBulkDownload = items.enableBulkDownload !== false;
        applySettings();
        if (clipperEnabled) {
            extractImagesAndInjectButtons();
        }
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'sync') {
            let reEnabled = false;
            if (changes.enabled !== undefined) {
                clipperEnabled = changes.enabled.newValue !== false;
                if (clipperEnabled) reEnabled = true;
            }
            if (changes.enableDirectClip !== undefined) {
                enableDirectClip = changes.enableDirectClip.newValue !== false;
            }
            if (changes.enableBulkDownload !== undefined) {
                enableBulkDownload = changes.enableBulkDownload.newValue !== false;
            }
            applySettings();
            if (reEnabled) {
                extractImagesAndInjectButtons();
                refreshQueueHud();
                refreshColnectItemBar();
            }
        }
    });
}

function extractImageSrc(el) {
    let src = null;
    if (el.tagName === 'IMG') {
        const dataSrc = el.getAttribute('data-src') || 
                        el.getAttribute('data-original') || 
                        el.getAttribute('data-lazy-src') ||
                        el.getAttribute('data-zoom-image') ||
                        el.getAttribute('data-large-img');
        const currentSrc = el.currentSrc || el.src;
        if (dataSrc) {
            src = dataSrc;
        } else if (currentSrc && !currentSrc.includes('spacer.gif') && !currentSrc.startsWith('data:image/gif;base64')) {
            src = currentSrc;
        } else {
            const rawSrc = el.getAttribute('src');
            if (rawSrc && !rawSrc.includes('spacer.gif') && !rawSrc.startsWith('data:image/gif;base64')) {
                src = rawSrc;
            }
        }
    } else {
        src = el.getAttribute('data-src') || el.getAttribute('data-original');
        if (!src) {
            const bg = window.getComputedStyle(el).backgroundImage;
            if (bg && bg !== 'none') {
                const matchBg = bg.match(/url\(["']?(.+?)["']?\)/);
                if (matchBg) src = matchBg[1];
            }
        }
    }

    if (!src) return null;
    try {
        return new URL(src, window.location.href).href;
    } catch (e) {
        return src;
    }
}

function extractCaption(el) {
    // 1. Check alt or title on the image itself
    const alt = (el.getAttribute('alt') || el.getAttribute('title') || '').trim();
    if (alt && !/^(image|photo|picture|img|spacer|blank|\d+)$/i.test(alt) && alt.length > 2) {
        return alt;
    }

    // 2. Search container for item / product titles
    const container = el.closest('.product, [class*="product"], .item, [class*="item"], .inner_image, figure, tr, li, article');
    if (container) {
        const titleEl = container.querySelector('.inner_title, [class*="title"], [class*="name"], h1, h2, h3, h4, b');
        if (titleEl) {
            const text = titleEl.textContent.trim();
            if (text && text.length > 2 && text.length < 200) {
                return text;
            }
        }
        if (container.parentElement) {
            const parentTitleEl = container.parentElement.querySelector('.inner_title, [class*="title"], [class*="name"], h1, h2, h3, h4, b');
            if (parentTitleEl) {
                const text = parentTitleEl.textContent.trim();
                if (text && text.length > 2 && text.length < 200) {
                    return text;
                }
            }
        }
    }

    // 3. Fallback to main page h1
    const h1 = document.querySelector('h1');
    if (h1 && h1.textContent.trim().length > 2 && h1.textContent.trim().length < 200) {
        return h1.textContent.trim();
    }

    // 4. Fallback to document title
    if (document.title && document.title.length > 2) {
        return document.title.split(/[-|–—]/)[0].trim();
    }

    return '';
}

function processGenericImage(el, src) {
    if (!src) return null;
    const lowerSrc = src.toLowerCase();

    // Skip tracking pixels, analytics, and placeholders
    if (lowerSrc.includes('facebook.com') ||
        lowerSrc.includes('doubleclick') ||
        lowerSrc.includes('google-analytics') ||
        lowerSrc.includes('spacer.gif') ||
        lowerSrc.includes('pixel') ||
        lowerSrc.includes('blank.gif') ||
        lowerSrc.includes('1x1') ||
        lowerSrc.startsWith('data:image/gif') ||
        lowerSrc.startsWith('data:image/svg')) {
        return null;
    }

    // Skip logos, header banners, and UI icons
    if (lowerSrc.includes('logo') ||
        lowerSrc.includes('/icons/') ||
        lowerSrc.includes('favicon') ||
        lowerSrc.includes('avatar') ||
        lowerSrc.includes('button')) {
        return null;
    }

    // Upgrade resolution if parent is an <a> tag linking to an image file or zoom data is present
    let highResUrl = src;
    const parentLink = el.closest('a');
    if (parentLink && parentLink.href && /\.(jpe?g|png|webp)($|\?)/i.test(parentLink.href)) {
        highResUrl = parentLink.href;
    } else {
        const zoom = el.getAttribute('data-zoom-image') || el.getAttribute('data-large-img') || el.getAttribute('data-full-url');
        if (zoom) {
            try {
                highResUrl = new URL(zoom, window.location.href).href;
            } catch (e) {}
        }
    }

    const caption = extractCaption(el) || 'Web item';

    let domain = 'web';
    try {
        domain = window.location.hostname.replace(/^www\./, '').split('.')[0];
    } catch (e) {}

    const urlParts = highResUrl.split('/');
    let rawFilename = urlParts[urlParts.length - 1].split('?')[0];
    try {
        rawFilename = decodeURIComponent(rawFilename);
    } catch (e) {}

    // Ensure rawFilename has an image extension
    if (!/\.(jpe?g|png|webp|gif)$/i.test(rawFilename)) {
        rawFilename = rawFilename ? `${rawFilename}.jpg` : 'image.jpg';
    }

    // Build filename: domain-[captionSlug-]rawFilename
    let filename = '';
    const cleanCaption = caption.replace(/[^a-zA-Z0-9\s-]/g, '').trim();
    const captionWords = cleanCaption.split(/\s+/).filter(w => w.length > 0);
    const firstWord = captionWords[0] ? captionWords[0].toLowerCase() : '';

    if (firstWord && !rawFilename.toLowerCase().includes(firstWord)) {
        const captionSlug = captionWords.slice(0, 5).join('-');
        filename = `${domain}-${captionSlug}-${rawFilename}`;
    } else {
        filename = `${domain}-${rawFilename}`;
    }

    // Clean whitespace and sanitize filename for filesystem
    filename = filename.replace(/\s+/g, '-').replace(/-+/g, '-');
    filename = filename.replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '').trim();

    return { highResUrl, filename, caption };
}

function extractColnectItemIdFromUrl(url) {
    if (!url) return null;
    // Exclude list/filter URLs like /en/coins/list/country/38-Canada/year/1967
    if (/\/list(?:\/|$|\?|#)/i.test(url)) return null;
    const itemMatch = url.match(
        /\/(?:coin|stamp|banknote|medal|token|postcard|comic|phonecard|bottlecap|beer_coaster|tea_bag|sugar_packet|ticket|trading_card|item)\/(\d+)(?:[-/?#]|$)/i
    );
    if (itemMatch) return itemMatch[1];
    const genericMatch = url.match(
        /\/[a-z]{2}(?:-[a-z]{2})?\/[a-z_]+\/(?!list\b|country\b|countries\b|series\b|year\b|years\b|catalog\b|theme\b|themes\b|currency\b|currencies\b|composition\b|distribution\b)[a-z_]+\/(\d+)(?:[-/?#]|$)/i
    );
    return genericMatch ? genericMatch[1] : null;
}

function extractColnectRefFromElement(el) {
    // 1. Direct enclosing <a> tag around the image (most reliable on Colnect list & gallery pages)
    const directLink = el.closest && el.closest('a[href]');
    if (directLink) {
        const ref = extractColnectItemIdFromUrl(directLink.getAttribute('href'));
        if (ref) return ref;
    }

    // 2. Walk up ancestors within the single item card; stop if we hit a multi-item container
    let current = el.parentElement;
    while (current && current !== document.body) {
        const attrRef =
            current.getAttribute('data-xid') ||
            current.getAttribute('data-iid') ||
            current.getAttribute('data-item-id');
        if (attrRef && /^\d+$/.test(attrRef.trim())) {
            return attrRef.trim();
        }

        const itemRefs = new Set();
        const iboxes = current.querySelectorAll('.ibox[data-xid], [data-xid], [data-iid]');
        iboxes.forEach((box) => {
            const v = (box.getAttribute('data-xid') || box.getAttribute('data-iid') || '').trim();
            if (/^\d+$/.test(v)) itemRefs.add(v);
        });
        if (itemRefs.size === 1) {
            return itemRefs.values().next().value;
        }
        if (itemRefs.size > 1) {
            break;
        }

        const links = current.querySelectorAll('a[href]');
        links.forEach((a) => {
            const ref = extractColnectItemIdFromUrl(a.getAttribute('href'));
            if (ref) itemRefs.add(ref);
        });
        if (itemRefs.size === 1) {
            return itemRefs.values().next().value;
        }
        if (itemRefs.size > 1) {
            break;
        }

        current = current.parentElement;
    }

    // 3. Single-item detail page URL (never matches /list/ URLs)
    const urlRef = extractColnectItemIdFromUrl(window.location.href);
    if (urlRef) return urlRef;

    // 4. Last resort on single-item pages: sole .ibox[data-xid] on the page
    if (!/\/list(?:\/|$|\?|#)/i.test(window.location.href)) {
        const allIboxes = document.querySelectorAll('.ibox[data-xid]');
        if (allIboxes.length === 1) {
            const v = (allIboxes[0].getAttribute('data-xid') || '').trim();
            if (/^\d+$/.test(v)) return v;
        }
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

    const colnectRef = extractColnectRefFromElement(el);

    const urlParts = src.split('/');
    let originalFilename = urlParts[urlParts.length - 1].split('?')[0];
    try {
        originalFilename = decodeURIComponent(originalFilename);
    } catch (e) {}

    if (!/\.(jpe?g|png|webp|gif)$/i.test(originalFilename)) {
        originalFilename = originalFilename ? `${originalFilename}.jpg` : 'image.jpg';
    }

    let filename = originalFilename;
    if (colnectRef) {
        filename = `colnect-${colnectRef}-${originalFilename}`;
    }
    return { highResUrl, fallbackUrl: src, filename, caption: `Colnect item ${colnectRef || ''}`.trim() };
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
    applySettings();
    if (!clipperEnabled) return;
    const hostname = window.location.hostname;
    const isColnect = hostname.includes('colnect');
    const isEbay = hostname.includes('ebay');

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
        } else if (!isColnect && !isEbay) {
            itemData = processGenericImage(el, src);
        }

        if (!itemData) return;

        // Skip tiny images
        const rect = el.getBoundingClientRect();
        const width = el.naturalWidth || el.width || rect.width;
        const height = el.naturalHeight || el.height || rect.height;
        if (width > 0 && width < 50 && height > 0 && height < 50) return;

        el.setAttribute('data-omnix-injected', 'true');
        const { highResUrl, fallbackUrl, filename, caption } = itemData;

        const btnGroup = document.createElement('div');
        btnGroup.className = 'omnix-btn-group';

        // 0. Previous item in Omnix queue (shown only when queue is active)
        const btnPrev = document.createElement('button');
        btnPrev.type = 'button';
        btnPrev.innerHTML = '◀';
        btnPrev.className = 'omnix-action-btn omnix-queue-btn omnix-prev-btn';
        btnPrev.title = 'Previous Omnix item (Alt+P)';
        btnPrev.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (document.body.classList.contains('omnix-no-prev') || document.body.classList.contains('omnix-queue-stepping')) {
                return;
            }
            triggerHudStep('prev');
        };

        // 1. Direct clip to Omnix (Lightning bolt)
        const btnClip = document.createElement('button');
        btnClip.type = 'button';
        btnClip.innerHTML = LIGHTNING_SVG;
        btnClip.className = 'omnix-action-btn omnix-clip-btn';
        btnClip.title = `Clip directly into Omnix`;
        btnClip.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            btnClip.innerHTML = '⏳';

            const resetClipBtn = () => {
                setTimeout(() => {
                    btnClip.innerHTML = LIGHTNING_SVG;
                    btnClip.title = 'Clip directly into Omnix';
                }, 2500);
            };

            try {
                chrome.runtime.sendMessage({
                    action: 'clipToOmnix',
                    url: highResUrl,
                    filename: filename,
                    caption: caption
                }, (response) => {
                    if (chrome.runtime.lastError) {
                        btnClip.innerHTML = '❌';
                        btnClip.title = 'Extension reloaded — please refresh this page';
                        console.error('Omnix Clip error:', chrome.runtime.lastError.message);
                    } else if (response && response.success) {
                        btnClip.innerHTML = '⚡';
                        btnClip.title = `Clipped to ${response.itemTitle || 'Omnix'}!`;
                        onPageImageClipped(response);
                    } else {
                        btnClip.innerHTML = '❌';
                        const errMsg = response?.error || 'Omnix not running or item not found';
                        btnClip.title = errMsg;
                        console.error('Omnix Clip error:', errMsg);
                    }
                    resetClipBtn();
                });
            } catch (err) {
                btnClip.innerHTML = '❌';
                btnClip.title = 'Extension reloaded — please refresh this page';
                console.error('Omnix Clip error:', err);
                resetClipBtn();
            }
        };

        // 2. Download to disk for bulk import (Download arrow)
        const btnDl = document.createElement('button');
        btnDl.type = 'button';
        btnDl.innerHTML = '📥';
        btnDl.className = 'omnix-action-btn omnix-dl-btn';
        btnDl.title = `Download for bulk import (${filename})`;
        btnDl.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            btnDl.innerHTML = '⏳';

            const resetDlBtn = () => {
                setTimeout(() => {
                    btnDl.innerHTML = '📥';
                    btnDl.title = `Download for bulk import (${filename})`;
                }, 2500);
            };

            try {
                chrome.runtime.sendMessage({
                    action: 'downloadImage',
                    url: highResUrl,
                    fallbackUrl: fallbackUrl || src,
                    filename: filename
                }, (response) => {
                    if (chrome.runtime.lastError) {
                        btnDl.innerHTML = '❌';
                        btnDl.title = 'Extension reloaded — please refresh this page';
                        console.error('Omnix download error:', chrome.runtime.lastError.message);
                    } else if (response && response.success) {
                        btnDl.innerHTML = '✅';
                        btnDl.title = `Downloaded: ${filename}`;
                    } else {
                        btnDl.innerHTML = '❌';
                        const errMsg = response?.error || 'Download failed';
                        btnDl.title = errMsg;
                        console.error('Omnix download error:', errMsg);
                    }
                    resetDlBtn();
                });
            } catch (err) {
                btnDl.innerHTML = '❌';
                btnDl.title = 'Extension reloaded — please refresh this page';
                console.error('Omnix download error:', err);
                resetDlBtn();
            }
        };

        // 3. Next item in Omnix queue (shown only when queue is active)
        const btnNext = document.createElement('button');
        btnNext.type = 'button';
        btnNext.innerHTML = '▶';
        btnNext.className = 'omnix-action-btn omnix-queue-btn omnix-next-btn';
        btnNext.title = 'Next Omnix item (Alt+N)';
        btnNext.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (document.body.classList.contains('omnix-no-next') || document.body.classList.contains('omnix-queue-stepping')) {
                return;
            }
            triggerHudStep('next');
        };

        btnGroup.appendChild(btnPrev);
        btnGroup.appendChild(btnClip);
        btnGroup.appendChild(btnDl);
        btnGroup.appendChild(btnNext);
        document.body.appendChild(btnGroup);

        const updatePosition = () => {
            if (!document.body.contains(el)) {
                btnGroup.style.display = 'none';
                return;
            }

            const currentRect = el.getBoundingClientRect();
            if (currentRect.width === 0 || currentRect.height === 0) {
                btnGroup.style.display = 'none';
                return;
            }

            const style = window.getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
                btnGroup.style.display = 'none';
                return;
            }

            btnGroup.style.display = 'flex';
            btnGroup.style.position = 'absolute';
            const groupWidth = (btnGroup.offsetWidth > 0) ? btnGroup.offsetWidth : ((enableDirectClip && enableBulkDownload) ? 74 : 36);

            const scrollX = window.scrollX || window.pageXOffset || document.documentElement.scrollLeft || 0;
            const scrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;

            const bodyStyle = window.getComputedStyle(document.body);
            if (bodyStyle.position !== 'static') {
                const bodyRect = document.body.getBoundingClientRect();
                btnGroup.style.left = Math.max(currentRect.left - bodyRect.left + 4, currentRect.right - bodyRect.left - groupWidth - 4) + 'px';
                btnGroup.style.top = Math.max(currentRect.top - bodyRect.top + 4, currentRect.bottom - bodyRect.top - 36) + 'px';
            } else {
                btnGroup.style.left = Math.max(currentRect.left + scrollX + 4, currentRect.right + scrollX - groupWidth - 4) + 'px';
                btnGroup.style.top = Math.max(currentRect.top + scrollY + 4, currentRect.bottom + scrollY - 36) + 'px';
            }
        };

        updatePosition();
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, { passive: true });
        setInterval(updatePosition, 1000);
    });
}

setInterval(extractImagesAndInjectButtons, 1500);

// --- Floating Queue Navigation HUD (for multi-image & hands-free next-item workflows) ---
let omnixQueueDismissed = false;
let omnixPageClipCount = 0;
let omnixLastQueueState = null;

function isQueueEligiblePage(status) {
    if (!status || status.status !== 'ok') return false;
    if (!status.queueTotal || status.queueTotal <= 1) return false;
    const host = window.location.hostname.toLowerCase();
    const href = window.location.href;
    const pathname = window.location.pathname || '';

    // Colnect: only show queue navigation on single-item pages (not /list/ pages)
    if (host.includes('colnect')) {
        return Boolean(extractColnectItemIdFromUrl(href));
    }
    // eBay: only show on single listing pages (/itm/...)
    if (host.includes('ebay')) {
        return /\/itm\//i.test(pathname);
    }
    // Numista: only show on single item pages (/catalogue/pieces|exonumia|note...)
    if (host.includes('numista')) {
        return /\/catalogue\/(?:pieces|exonumia|note)\d+/i.test(pathname);
    }
    // Other sites: only show when viewing the active item's exact externalUrl page
    const extUrl = status.activeItem?.externalUrl;
    if (extUrl) {
        try {
            const extParsed = new URL(extUrl);
            const curParsed = new URL(href);
            const extHost = extParsed.hostname.toLowerCase().replace(/^www\./, '');
            const curHost = curParsed.hostname.toLowerCase().replace(/^www\./, '');
            if (extHost === curHost && extParsed.pathname === curParsed.pathname) {
                return true;
            }
        } catch (e) {}
    }
    return false;
}

function shouldShowQueueHud(status) {
    if (omnixQueueDismissed) return false;
    return isQueueEligiblePage(status);
}

function syncQueueBodyClasses(status) {
    if (!document.body) return;
    const hasQueue = isQueueEligiblePage(status);
    document.body.classList.toggle('omnix-has-queue', hasQueue);
    document.body.classList.toggle('omnix-no-prev', !hasQueue || !status.hasPrev);
    document.body.classList.toggle('omnix-no-next', !hasQueue || !status.hasNext);
}

function renderQueueHud(status) {
    omnixLastQueueState = status;
    syncQueueBodyClasses(status);
    const existing = document.getElementById('omnix-queue-hud');
    if (!shouldShowQueueHud(status)) {
        if (existing) existing.remove();
        return;
    }

    let hud = existing;
    if (!hud) {
        hud = document.createElement('div');
        hud.id = 'omnix-queue-hud';
        hud.innerHTML = `
            <span class="omnix-hud-clipped" id="omnix-hud-clipped" style="display:none;"></span>
            <span class="omnix-hud-label" id="omnix-hud-label"></span>
            <button type="button" class="omnix-hud-btn" id="omnix-hud-prev" title="Previous item (Alt+P)">◀</button>
            <button type="button" class="omnix-hud-btn primary" id="omnix-hud-next" title="Next item (Alt+N)">Next ▶</button>
            <button type="button" class="omnix-hud-close" id="omnix-hud-close" title="Hide queue bar on this page">×</button>
        `;
        document.body.appendChild(hud);

        hud.querySelector('#omnix-hud-prev').addEventListener('click', () => triggerHudStep('prev'));
        hud.querySelector('#omnix-hud-next').addEventListener('click', () => triggerHudStep('next'));
        hud.querySelector('#omnix-hud-close').addEventListener('click', () => {
            omnixQueueDismissed = true;
            hud.remove();
        });
    }

    const clippedEl = hud.querySelector('#omnix-hud-clipped');
    if (omnixPageClipCount > 0) {
        clippedEl.style.display = 'inline';
        clippedEl.textContent = `✓ ${omnixPageClipCount}`;
    } else {
        clippedEl.style.display = 'none';
    }

    const labelEl = hud.querySelector('#omnix-hud-label');
    const pos = status.queuePosition ? `${status.queuePosition}/${status.queueTotal}` : `${status.queueTotal}`;
    labelEl.textContent = `⚡ ${pos}`;
    labelEl.title = status.activeItem?.title ? `Active in Omnix: ${status.activeItem.title}` : 'Omnix Clip Queue';

    const prevBtn = hud.querySelector('#omnix-hud-prev');
    const nextBtn = hud.querySelector('#omnix-hud-next');
    prevBtn.disabled = !status.hasPrev;
    nextBtn.disabled = !status.hasNext;
}

function triggerHudStep(direction) {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return;
    const prevBtn = document.getElementById('omnix-hud-prev');
    const nextBtn = document.getElementById('omnix-hud-next');
    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = true;
    if (document.body) document.body.classList.add('omnix-queue-stepping');

    chrome.runtime.sendMessage({ action: 'stepQueue', direction }, (res) => {
        if (document.body) document.body.classList.remove('omnix-queue-stepping');
        if (res && res.endOfQueue) {
            const labelEl = document.getElementById('omnix-hud-label');
            if (labelEl) {
                const skippedSuffix = res.skippedCount > 0 ? ` (skipped ${res.skippedCount})` : '';
                labelEl.textContent =
                    direction === 'prev'
                        ? `Start of queue${skippedSuffix}`
                        : `End of queue${skippedSuffix} ✓`;
            }
            if (prevBtn) prevBtn.disabled = !res.hasPrev;
            if (nextBtn) nextBtn.disabled = !res.hasNext;
            if (document.body) {
                document.body.classList.toggle('omnix-no-prev', !res.hasPrev);
                document.body.classList.toggle('omnix-no-next', !res.hasNext);
            }
        } else if (!res || !res.success) {
            refreshQueueHud();
        }
    });
}

function onPageImageClipped(response) {
    omnixPageClipCount += 1;
    if (omnixLastQueueState) {
        renderQueueHud({
            ...omnixLastQueueState,
            queuePosition: response.queuePosition ?? omnixLastQueueState.queuePosition,
            queueTotal: response.queueTotal ?? omnixLastQueueState.queueTotal,
            hasNext: response.hasNext ?? omnixLastQueueState.hasNext,
            hasPrev: response.hasPrev ?? omnixLastQueueState.hasPrev,
        });
    } else {
        refreshQueueHud();
    }
    if (response && response.autoAdvancing) {
        const labelEl = document.getElementById('omnix-hud-label');
        if (labelEl) {
            labelEl.textContent = '⚡ Next…';
        }
    }
}

function refreshQueueHud() {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return;
    chrome.runtime.sendMessage({ action: 'getQueueStatus' }, (status) => {
        if (chrome.runtime.lastError) return;
        renderQueueHud(status);
    });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    refreshQueueHud();
    if (typeof window.addEventListener === 'function') {
        window.addEventListener('focus', refreshQueueHud);
    }
    if (typeof document.addEventListener === 'function') {
        document.addEventListener('keydown', (e) => {
            if (!clipperEnabled) return;
            if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
                return;
            }
            const key = (e.key || '').toLowerCase();
            if (key === 'n' && omnixLastQueueState && omnixLastQueueState.queueTotal > 1) {
                e.preventDefault();
                triggerHudStep('next');
            } else if (key === 'p' && omnixLastQueueState && omnixLastQueueState.queueTotal > 1) {
                e.preventDefault();
                triggerHudStep('prev');
            }
        });
    }
}

// --- Floating Colnect Item Action Bar (Create / Open / Update Missing in Omnix) ---
let omnixColnectBarDismissed = false;
let omnixColnectLastLookup = null;
let omnixColnectBusy = false;

function formatColnectMatchLabel(match) {
    const label = match.title || match.subject || match.sourceRef || match.referenceItemId;
    const codes = Array.isArray(match.catalogCodes) && match.catalogCodes.length > 0
        ? ` (${match.catalogCodes[0]})`
        : '';
    return `${label}${codes}`;
}

function getSelectedColnectTargetId(bar, lookup) {
    const select = bar.querySelector('#omnix-colnect-match-select');
    if (select && select.value) return select.value;
    if (lookup && Array.isArray(lookup.matches) && lookup.matches.length === 1) {
        return lookup.matches[0].referenceItemId;
    }
    return null;
}

function setColnectBarBusy(bar, busy, statusMessage) {
    omnixColnectBusy = busy;
    bar.querySelectorAll('button, select, input').forEach((el) => {
        if (el.id !== 'omnix-colnect-close') {
            el.disabled = busy;
        }
    });
    if (statusMessage) {
        const statusEl = bar.querySelector('#omnix-colnect-status');
        if (statusEl) statusEl.textContent = statusMessage;
    }
}

function triggerColnectClipAction(mode, bar, lookup) {
    if (omnixColnectBusy) return;
    if (typeof scrapeColnectItemPage !== 'function') return;
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return;

    const scraped = scrapeColnectItemPage(document, window.location.href);
    if (!scraped) return;

    const includeImagesInput = bar.querySelector('#omnix-colnect-include-images');
    const includeImages = includeImagesInput ? includeImagesInput.checked : true;
    const targetReferenceItemId =
        mode === 'update_missing' ? getSelectedColnectTargetId(bar, lookup) : null;

    setColnectBarBusy(bar, true, mode === 'update_missing' ? 'Updating Omnix…' : 'Sending to Omnix…');

    chrome.runtime.sendMessage(
        {
            action: 'clipColnectItem',
            payload: {
                ...scraped,
                mode,
                targetReferenceItemId,
                includeImages,
                openInOmnix: true,
                edit: true,
            },
        },
        (res) => {
            omnixColnectBusy = false;
            if (chrome.runtime.lastError || !res || !res.success) {
                const errText = (res && res.error) || chrome.runtime?.lastError?.message || 'Failed';
                setColnectBarBusy(bar, false, `⚠ ${errText}`);
                return;
            }
            const imgSuffix = res.imagesAdded > 0 ? ` (+${res.imagesAdded} img)` : '';
            const doneText = res.action === 'updated' ? `✓ Updated${imgSuffix}` : `✓ Created${imgSuffix}`;
            setColnectBarBusy(bar, false, doneText);
            setTimeout(refreshColnectItemBar, 900);
        }
    );
}

function triggerColnectOpenAction(bar, lookup) {
    if (omnixColnectBusy) return;
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return;
    const targetId = getSelectedColnectTargetId(bar, lookup);
    if (!targetId) return;

    setColnectBarBusy(bar, true, 'Opening in Omnix…');
    chrome.runtime.sendMessage(
        { action: 'openOmnixItem', referenceItemId: targetId, edit: true },
        (res) => {
            omnixColnectBusy = false;
            if (chrome.runtime.lastError || !res || !res.success) {
                setColnectBarBusy(bar, false, `⚠ ${(res && res.error) || 'Failed to open'}`);
            } else {
                renderColnectItemBar(omnixColnectLastLookup);
            }
        }
    );
}

function renderColnectItemBar(lookup) {
    omnixColnectLastLookup = lookup;
    const existing = document.getElementById('omnix-colnect-bar');
    if (omnixColnectBarDismissed || !lookup || !lookup.success) {
        if (existing) existing.remove();
        return;
    }

    const urlInfo = typeof parseColnectItemPageUrl === 'function'
        ? parseColnectItemPageUrl(window.location.href)
        : null;
    if (!urlInfo) {
        if (existing) existing.remove();
        return;
    }

    let bar = existing;
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'omnix-colnect-bar';
        document.body.appendChild(bar);
    }

    const matches = Array.isArray(lookup.matches) ? lookup.matches : [];
    const exists = lookup.exists && matches.length > 0;
    const prevIncludeImages = bar.querySelector('#omnix-colnect-include-images');
    const includeImagesChecked = prevIncludeImages ? prevIncludeImages.checked : true;

    bar.innerHTML = '';

    const statusSpan = document.createElement('span');
    statusSpan.id = 'omnix-colnect-status';
    statusSpan.className = exists ? 'omnix-colnect-status in-omnix' : 'omnix-colnect-status';
    statusSpan.textContent = exists
        ? (matches.length > 1 ? `✓ In Omnix (${matches.length})` : '✓ In Omnix')
        : `Colnect #${urlInfo.colnectId} · New`;
    bar.appendChild(statusSpan);

    if (!urlInfo.isEnglish) {
        const warnSpan = document.createElement('span');
        warnSpan.className = 'omnix-colnect-warn';
        warnSpan.textContent = `⚠ /${urlInfo.lang}/`;
        warnSpan.title = 'Non-English Colnect page: some detail labels may not map automatically.';
        bar.appendChild(warnSpan);
    }

    if (matches.length > 1) {
        const select = document.createElement('select');
        select.id = 'omnix-colnect-match-select';
        select.className = 'omnix-colnect-select';
        for (const m of matches) {
            const opt = document.createElement('option');
            opt.value = m.referenceItemId;
            opt.textContent = formatColnectMatchLabel(m);
            select.appendChild(opt);
        }
        bar.appendChild(select);
    }

    const imgToggleLabel = document.createElement('label');
    imgToggleLabel.className = 'omnix-colnect-toggle';
    imgToggleLabel.title = 'Also attach page images to Omnix';
    const imgCheckbox = document.createElement('input');
    imgCheckbox.type = 'checkbox';
    imgCheckbox.id = 'omnix-colnect-include-images';
    imgCheckbox.checked = includeImagesChecked;
    imgToggleLabel.appendChild(imgCheckbox);
    imgToggleLabel.appendChild(document.createTextNode('Imgs'));
    bar.appendChild(imgToggleLabel);

    if (exists) {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'omnix-colnect-btn';
        openBtn.textContent = 'Open';
        openBtn.title = 'Open and edit this item in Omnix Desktop';
        openBtn.addEventListener('click', () => triggerColnectOpenAction(bar, lookup));
        bar.appendChild(openBtn);

        const updateBtn = document.createElement('button');
        updateBtn.type = 'button';
        updateBtn.className = 'omnix-colnect-btn primary';
        updateBtn.textContent = 'Update Missing';
        updateBtn.title = 'Fill blank fields and missing catalog codes without overwriting manual edits';
        updateBtn.addEventListener('click', () => triggerColnectClipAction('update_missing', bar, lookup));
        bar.appendChild(updateBtn);
    } else {
        const createBtn = document.createElement('button');
        createBtn.type = 'button';
        createBtn.className = 'omnix-colnect-btn primary';
        createBtn.textContent = '+ Create in Omnix';
        createBtn.title = 'Create this Colnect item in Omnix Desktop';
        createBtn.addEventListener('click', () => triggerColnectClipAction('create', bar, lookup));
        bar.appendChild(createBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'omnix-colnect-close';
    closeBtn.className = 'omnix-colnect-close';
    closeBtn.textContent = '×';
    closeBtn.title = 'Hide Omnix Colnect bar on this page';
    closeBtn.addEventListener('click', () => {
        omnixColnectBarDismissed = true;
        bar.remove();
    });
    bar.appendChild(closeBtn);
}

function refreshColnectItemBar() {
    if (omnixColnectBarDismissed || omnixColnectBusy) return;
    if (typeof parseColnectItemPageUrl !== 'function') return;
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return;

    const urlInfo = parseColnectItemPageUrl(window.location.href);
    if (!urlInfo) return;

    chrome.runtime.sendMessage(
        { action: 'lookupColnectItem', url: urlInfo.canonicalUrl, colnectId: urlInfo.colnectId },
        (res) => {
            if (chrome.runtime.lastError) return;
            renderColnectItemBar(res);
        }
    );
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    refreshColnectItemBar();
    if (typeof window.addEventListener === 'function') {
        window.addEventListener('focus', refreshColnectItemBar);
    }
}
