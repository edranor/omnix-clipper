// Copyright (C) 2026 Robert Scott
// SPDX-License-Identifier: GPL-3.0-or-later

const OMNIX_API_BASE = 'http://127.0.0.1:8765';
const OMNIX_API_URL = `${OMNIX_API_BASE}/api/clip-image`;
const pendingDownloads = new Map();
const pendingDataDownloads = new Map();

function getClipperSettings() {
    return new Promise((resolve) => {
        chrome.storage.sync.get(
            {
                enabled: true,
                enableDirectClip: true,
                enableBulkDownload: true,
                skipWithImages: true,
                autoAdvanceAfterClip: false,
            },
            (items) => {
                resolve({
                    enabled: items.enabled !== false,
                    enableDirectClip: items.enableDirectClip !== false,
                    enableBulkDownload: items.enableBulkDownload !== false,
                    skipWithImages: items.skipWithImages !== false,
                    autoAdvanceAfterClip: items.autoAdvanceAfterClip === true,
                });
            }
        );
    });
}

function updateExtensionBadge(enabled) {
    if (!chrome.action) return;
    chrome.action.setBadgeText({ text: enabled ? '' : 'OFF' });
    if (!enabled) {
        chrome.action.setBadgeBackgroundColor({ color: '#64748b' });
    }
}

function extractColnectItemIdFromUrl(url) {
    if (!url) return null;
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

function updateContextMenus() {
    chrome.storage.sync.get({ enabled: true, enableDirectClip: true, enableBulkDownload: true }, (items) => {
        const enabled = items.enabled !== false;
        const direct = items.enableDirectClip !== false;
        const bulk = items.enableBulkDownload !== false;

        updateExtensionBadge(enabled);

        chrome.contextMenus.removeAll(() => {
            if (!enabled) return;
            if (direct) {
                chrome.contextMenus.create({
                    id: "omnix-clip-direct",
                    title: "Clip Image to Omnix (⚡)",
                    contexts: ["image"]
                });
            }
            if (bulk) {
                chrome.contextMenus.create({
                    id: "omnix-download-bulk",
                    title: "Download for Bulk Import (📥)",
                    contexts: ["image"]
                });
            }
        });
    });
}

chrome.runtime.onInstalled.addListener(() => {
    updateContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
    updateContextMenus();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
    if (
        areaName === 'sync' &&
        (changes.enabled !== undefined ||
            changes.enableBulkDownload !== undefined ||
            changes.enableDirectClip !== undefined)
    ) {
        updateContextMenus();
    }
});

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
    // Only intercept downloads initiated by our extension
    if (item.byExtensionId === chrome.runtime.id) {
        // Match data: URI downloads (which Chrome otherwise names "download.jpeg")
        if (item.url && item.url.startsWith('data:')) {
            if (pendingDataDownloads.has(item.url)) {
                const forcedFilename = pendingDataDownloads.get(item.url);
                pendingDataDownloads.delete(item.url);
                suggest({ filename: forcedFilename, conflictAction: 'uniquify' });
                return;
            }
            if (pendingDataDownloads.size > 0) {
                const firstKey = pendingDataDownloads.keys().next().value;
                const forcedFilename = pendingDataDownloads.get(firstKey);
                pendingDataDownloads.delete(firstKey);
                suggest({ filename: forcedFilename, conflictAction: 'uniquify' });
                return;
            }
        }

        // Try to match the download by checking if the item URL contains the original filename
        for (const [originalName, forcedFilename] of pendingDownloads.entries()) {
            let matched = item.url.includes(originalName);
            if (!matched) {
                try {
                    matched = decodeURIComponent(item.url).includes(decodeURIComponent(originalName));
                } catch (e) {}
            }
            if (!matched) {
                try {
                    matched = item.url.includes(encodeURIComponent(originalName));
                } catch (e) {}
            }
            if (matched) {
                suggest({ filename: forcedFilename, conflictAction: 'uniquify' });
                pendingDownloads.delete(originalName);
                return;
            }
        }
        
        // Fallback: if redirects mangled the URL entirely, just grab the first pending filename in the queue
        if (pendingDownloads.size > 0) {
            const firstKey = pendingDownloads.keys().next().value;
            const forcedFilename = pendingDownloads.get(firstKey);
            suggest({ filename: forcedFilename, conflictAction: 'uniquify' });
            pendingDownloads.delete(firstKey);
            return;
        }
    }
    suggest();
});

async function blobToBase64(blob) {
    const buffer = await blob.arrayBuffer();
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

async function tryClipToOmnix(imageUrl, filename, caption) {
    if (!imageUrl) throw new Error("No image URL provided");
    let resolvedUrl = imageUrl;
    if (resolvedUrl.startsWith('//')) {
        resolvedUrl = 'https:' + resolvedUrl;
    }

    // 1. Fetch image bytes directly in browser context (preserves session & cookies)
    const imgRes = await fetch(resolvedUrl);
    if (!imgRes.ok) {
        throw new Error(`Failed to fetch image: ${imgRes.statusText}`);
    }
    const blob = await imgRes.blob();
    const mimeType = blob.type || 'image/jpeg';
    const base64Data = await blobToBase64(blob);
    const dataUri = `data:${mimeType};base64,${base64Data}`;

    // 2. Post to Omnix local API with a 3-second timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    try {
        const apiRes = await fetch(OMNIX_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                imageBase64: dataUri,
                imageUrl: resolvedUrl,
                filename: filename,
                caption: caption || 'Web clip'
            }),
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        const json = await apiRes.json();
        return { ok: apiRes.ok && json.success, data: json };
    } catch (e) {
        clearTimeout(timeoutId);
        throw e;
    }
}

function sanitizeDownloadFilename(rawName, mimeType) {
    let filename = rawName || '';
    try {
        filename = decodeURIComponent(filename);
    } catch (e) {}
    filename = filename.replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '').replace(/^\.+/, '').trim();
    if (!filename) {
        filename = 'download';
    }
    if (!/\.(jpe?g|png|webp|gif)$/i.test(filename)) {
        let ext = '.jpg';
        if (mimeType && mimeType.includes('png')) ext = '.png';
        else if (mimeType && mimeType.includes('webp')) ext = '.webp';
        else if (mimeType && mimeType.includes('gif')) ext = '.gif';
        filename = `${filename}${ext}`;
    }
    return filename;
}

async function fetchImageBlobWithFallback(primaryUrl, fallbackUrl) {
    const candidates = [primaryUrl, fallbackUrl]
        .filter(Boolean)
        .map((u) => (u.startsWith('//') ? 'https:' + u : u));

    let lastErr = null;
    for (const url of candidates) {
        try {
            const res = await fetch(url, { credentials: 'include' });
            if (res.ok) {
                const blob = await res.blob();
                if (blob && blob.size > 0) {
                    return { blob, resolvedUrl: url };
                }
            }
            lastErr = new Error(`HTTP ${res.status} for ${url}`);
        } catch (e) {
            lastErr = e;
        }
    }
    throw lastErr || new Error('Failed to fetch image');
}

async function fallbackDownload(request, sendResponse) {
    let downloadUrl = request.url;
    if (downloadUrl && downloadUrl.startsWith('//')) {
        downloadUrl = 'https:' + downloadUrl;
    }

    let filename = sanitizeDownloadFilename(request.filename, null);
    let dataUri = null;

    try {
        const { blob } = await fetchImageBlobWithFallback(downloadUrl, request.fallbackUrl);
        const mimeType = blob.type || 'image/jpeg';
        filename = sanitizeDownloadFilename(request.filename, mimeType);
        const base64Data = await blobToBase64(blob);
        dataUri = `data:${mimeType};base64,${base64Data}`;
    } catch (e) {
        console.warn('Omnix Clipper fetch-before-download failed, falling back to direct URL:', e?.message || e);
    }

    const finalUrl = dataUri || downloadUrl;
    if (dataUri) {
        pendingDataDownloads.set(dataUri, filename);
    } else if (downloadUrl) {
        const urlParts = downloadUrl.split('/');
        const originalName = urlParts[urlParts.length - 1].split('?')[0];
        if (originalName) {
            pendingDownloads.set(originalName, filename);
        }
    }

    chrome.downloads.download({
        url: finalUrl,
        filename: filename,
        conflictAction: 'uniquify',
        saveAs: false
    }, (downloadId) => {
        if (chrome.runtime.lastError) {
            if (dataUri) pendingDataDownloads.delete(dataUri);
            console.error("Download failed:", chrome.runtime.lastError);
            if (sendResponse) sendResponse({ success: false, error: chrome.runtime.lastError.message });
        } else {
            if (sendResponse) sendResponse({ success: true, mode: 'download', downloadId: downloadId, filename: filename });
        }
    });
}

async function getOmnixStatus() {
    try {
        const res = await fetch(`${OMNIX_API_BASE}/api/status`);
        if (res.ok) {
            return await res.json();
        }
    } catch (e) {}
    return null;
}

async function getOmnixActiveItem() {
    const status = await getOmnixStatus();
    return status ? status.activeItem : null;
}

async function lookupColnectItemInOmnix(url, colnectId) {
    const params = new URLSearchParams();
    if (url) params.set('url', url);
    else if (colnectId) params.set('colnectId', colnectId);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    try {
        const res = await fetch(`${OMNIX_API_BASE}/api/colnect/lookup?${params.toString()}`, {
            method: 'GET',
            signal: controller.signal,
        });
        clearTimeout(timeoutId);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            return { success: false, error: data.error || `Omnix returned HTTP ${res.status}` };
        }
        return data;
    } catch (err) {
        clearTimeout(timeoutId);
        return { success: false, offline: true, error: 'Omnix is not running or API is disabled' };
    }
}

async function openItemInOmnix(referenceItemId, edit = true) {
    if (!referenceItemId) {
        return { success: false, error: 'Missing referenceItemId' };
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    try {
        const res = await fetch(`${OMNIX_API_BASE}/api/open-item`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ referenceItemId, edit: edit !== false }),
            signal: controller.signal,
        });
        clearTimeout(timeoutId);
        const data = await res.json().catch(() => ({}));
        return { success: res.ok && Boolean(data.success), ...data };
    } catch (err) {
        clearTimeout(timeoutId);
        return { success: false, error: 'Omnix is not running or API is disabled' };
    }
}

async function prepareColnectClipImages(imageCandidates) {
    if (!Array.isArray(imageCandidates) || imageCandidates.length === 0) return [];
    const prepared = [];
    for (const candidate of imageCandidates) {
        if (!candidate || (!candidate.highResUrl && !candidate.fallbackUrl)) continue;
        try {
            const { blob } = await fetchImageBlobWithFallback(candidate.highResUrl, candidate.fallbackUrl);
            const mimeType = blob.type || 'image/jpeg';
            const base64Data = await blobToBase64(blob);
            prepared.push({
                imageBase64: `data:${mimeType};base64,${base64Data}`,
                filename: sanitizeDownloadFilename(candidate.filename, mimeType),
                caption: candidate.caption || null,
            });
        } catch (e) {
            console.warn('Omnix Clipper skipped Colnect item image:', e?.message || e);
        }
    }
    return prepared;
}

async function clipColnectItemToOmnix(payload) {
    if (!payload || typeof payload !== 'object') {
        return { success: false, error: 'Missing Colnect item payload' };
    }

    const images =
        payload.includeImages !== false
            ? await prepareColnectClipImages(payload.imageCandidates || [])
            : [];

    const requestBody = {
        pageUrl: payload.pageUrl || '',
        category: payload.category || null,
        title: payload.title || null,
        fields: payload.fields || {},
        images,
        mode: payload.mode || 'create',
        targetReferenceItemId: payload.targetReferenceItemId || null,
        openInOmnix: payload.openInOmnix !== false,
        edit: payload.edit !== false,
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
        const res = await fetch(`${OMNIX_API_BASE}/api/colnect/clip-item`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody),
            signal: controller.signal,
        });
        clearTimeout(timeoutId);
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
            if (chrome.notifications) {
                const verb = data.action === 'updated' ? 'Updated in Omnix' : 'Created in Omnix';
                const label = data.title || payload.title || `Colnect #${payload.colnectId || ''}`;
                chrome.notifications.create({
                    type: 'basic',
                    iconUrl: 'icons/icon128.png',
                    title: 'Omnix Clipper',
                    message: `${verb}: ${label}`,
                }, () => {});
            }
            return { ...data, success: true };
        }
        return {
            success: false,
            status: res.status,
            error: data.error || `Omnix returned HTTP ${res.status}`,
        };
    } catch (err) {
        clearTimeout(timeoutId);
        return { success: false, error: 'Omnix is not running or API is disabled' };
    }
}

let stepQueueInFlight = false;
let lastStepTimestamp = 0;

async function stepOmnixQueue(direction, tabId, overrideSkipWithImages) {
    const now = Date.now();
    if (stepQueueInFlight || (now - lastStepTimestamp) < 400) {
        return { success: true, debounced: true };
    }
    stepQueueInFlight = true;
    lastStepTimestamp = now;

    const settings = await getClipperSettings();
    const skipWithImages =
        typeof overrideSkipWithImages === 'boolean' ? overrideSkipWithImages : settings.skipWithImages;
    const endpoint = direction === 'prev' ? '/api/active-item/prev' : '/api/active-item/next';

    try {
        const res = await fetch(`${OMNIX_API_BASE}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                skipWithImages,
                requireExternalUrl: true,
            }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
            return {
                success: false,
                error: data.error || `Omnix returned HTTP ${res.status}`,
            };
        }
        if (data.endOfQueue || !data.item || !data.item.externalUrl) {
            const skippedSuffix = data.skippedCount > 0 ? ` (skipped ${data.skippedCount})` : '';
            if (chrome.notifications) {
                chrome.notifications.create({
                    type: 'basic',
                    iconUrl: 'icons/icon128.png',
                    title: 'Omnix Clipper',
                    message:
                        direction === 'prev'
                            ? `Already at the start of the queue${skippedSuffix}.`
                            : `Reached the end of the queue${skippedSuffix}!`,
                }, () => {});
            }
            return { ...data, success: true, endOfQueue: true };
        }
        if (tabId) {
            chrome.tabs.update(tabId, { url: data.item.externalUrl });
        }
        return { ...data, success: true };
    } catch (err) {
        return {
            success: false,
            error: 'Omnix is not running or API is disabled',
        };
    } finally {
        stepQueueInFlight = false;
    }
}

if (chrome.commands && chrome.commands.onCommand) {
    chrome.commands.onCommand.addListener(async (command) => {
        if (command !== 'next-queue-item' && command !== 'prev-queue-item') return;
        const settings = await getClipperSettings();
        if (!settings.enabled) return;
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) return;
        const direction = command === 'prev-queue-item' ? 'prev' : 'next';
        await stepOmnixQueue(direction, tab.id);
    });
}

// In-page messages from content scripts (Colnect and eBay HUD buttons)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'getQueueStatus') {
        getOmnixStatus().then((status) => sendResponse(status || { status: 'offline' }));
        return true;
    }

    if (request.action === 'stepQueue') {
        const targetTabId = request.tabId || sender?.tab?.id;
        stepOmnixQueue(request.direction || 'next', targetTabId, request.skipWithImages).then(sendResponse);
        return true;
    }

    if (request.action === 'lookupColnectItem') {
        lookupColnectItemInOmnix(request.url, request.colnectId).then(sendResponse);
        return true;
    }

    if (request.action === 'clipColnectItem') {
        clipColnectItemToOmnix(request.payload).then(sendResponse);
        return true;
    }

    if (request.action === 'openOmnixItem') {
        openItemInOmnix(request.referenceItemId, request.edit).then(sendResponse);
        return true;
    }

    let filename = request.filename;
    try {
        filename = decodeURIComponent(filename);
    } catch (e) {}
    filename = (filename || '').replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '').trim();
    if (!filename) {
        filename = 'download.jpg';
    }

    if (request.action === 'clipToOmnix') {
        tryClipToOmnix(request.url, filename, request.caption)
            .then(async ({ ok, data }) => {
                if (ok) {
                    const title = data.itemTitle ? `Clipped to ${data.itemTitle}` : 'Clipped to Omnix';
                    if (chrome.notifications) {
                        chrome.notifications.create({
                            type: 'basic',
                            iconUrl: 'icons/icon128.png',
                            title: 'Omnix Clipper',
                            message: title
                        }, () => {});
                    }
                    const settings = await getClipperSettings();
                    const willAutoAdvance = settings.autoAdvanceAfterClip && data.hasNext && Boolean(sender?.tab?.id);
                    sendResponse({
                        success: true,
                        itemTitle: data.itemTitle,
                        itemId: data.itemId,
                        queuePosition: data.queuePosition,
                        queueTotal: data.queueTotal,
                        hasNext: data.hasNext,
                        hasPrev: data.hasPrev,
                        autoAdvancing: willAutoAdvance,
                    });
                    if (willAutoAdvance) {
                        setTimeout(() => {
                            stepOmnixQueue('next', sender.tab.id);
                        }, 350);
                    }
                } else {
                    const errorMsg = data?.error || 'No matching or selected item in Omnix';
                    console.error('Omnix clip rejected:', errorMsg);
                    sendResponse({
                        success: false,
                        error: errorMsg
                    });
                }
            })
            .catch(err => {
                console.error('Omnix API unreachable:', err.message);
                sendResponse({
                    success: false,
                    error: 'Omnix is not running or API is disabled'
                });
            });

        return true;
    } else if (request.action === 'downloadImage') {
        fallbackDownload(request, sendResponse);
        return true;
    }
});

// Universal Right-Click Context Menu handler (works on any website)
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    let imageUrl = info.srcUrl;
    if (!imageUrl) return;

    // Auto-upgrade eBay and Colnect resolution if right-clicked
    if (imageUrl.includes('ebayimg.com')) {
        imageUrl = imageUrl.replace(/\/s-l\d+\.(jpg|webp|png|jpeg)/i, '/s-l1600.jpg');
    } else if (imageUrl.includes('colnect.')) {
        imageUrl = imageUrl.replace(/\/t\//, '/b/').replace(/\/s\//, '/b/');
    }

    const activeItem = await getOmnixActiveItem();
    let filename = '';

    if (imageUrl.includes('ebayimg.com') || tab?.url?.includes('ebay.')) {
        const m = tab?.url?.match(/\/itm\/(?:[^\/]+\/)?(\d{9,14})/);
        const itemId = m ? m[1] : '';
        const urlParts = imageUrl.split('/');
        const rawName = urlParts[urlParts.length - 1].split('?')[0];
        filename = itemId ? `ebay-${itemId}-${rawName}` : `ebay-${rawName}`;
    } else if (imageUrl.includes('colnect.') || tab?.url?.includes('colnect.')) {
        const ref = extractColnectItemIdFromUrl(info.linkUrl) || extractColnectItemIdFromUrl(tab?.url) || '';
        const urlParts = imageUrl.split('/');
        const rawName = urlParts[urlParts.length - 1].split('?')[0];
        filename = ref ? `colnect-${ref}-${rawName}` : `colnect-${rawName}`;
    } else if (activeItem) {
        const code = activeItem.catalogCode || activeItem.id;
        const urlParts = imageUrl.split('/');
        const rawName = urlParts[urlParts.length - 1].split('?')[0] || 'image.jpg';
        filename = `omnix-${code}-${rawName}`;
    } else {
        let domain = 'web';
        try {
            domain = new URL(tab?.url || imageUrl).hostname.replace('www.', '').split('.')[0];
        } catch (e) {}
        const urlParts = imageUrl.split('/');
        const rawName = urlParts[urlParts.length - 1].split('?')[0] || 'image.jpg';
        filename = `${domain}-${rawName}`;
    }
    filename = filename.replace(/\s+/g, '-').replace(/-+/g, '-');

    if (info.menuItemId === 'omnix-clip-direct') {
        try {
            const { ok, data } = await tryClipToOmnix(imageUrl, filename, tab?.title);
            if (ok) {
                const title = data.itemTitle ? `Clipped to ${data.itemTitle}` : 'Clipped to Omnix';
                if (chrome.notifications) {
                    chrome.notifications.create({
                        type: 'basic',
                        iconUrl: 'icons/icon128.png',
                        title: 'Omnix Clipper',
                        message: title
                    }, () => {});
                }
                const settings = await getClipperSettings();
                if (settings.autoAdvanceAfterClip && data.hasNext && tab?.id) {
                    setTimeout(() => {
                        stepOmnixQueue('next', tab.id);
                    }, 350);
                }
            } else {
                const errorMsg = data?.error || 'No matching or selected item in Omnix';
                if (chrome.notifications) {
                    chrome.notifications.create({
                        type: 'basic',
                        iconUrl: 'icons/icon128.png',
                        title: 'Omnix Clip Failed',
                        message: errorMsg
                    }, () => {});
                }
            }
        } catch (err) {
            if (chrome.notifications) {
                chrome.notifications.create({
                    type: 'basic',
                    iconUrl: 'icons/icon128.png',
                    title: 'Omnix Clip Failed',
                    message: 'Omnix is not running or API is disabled'
                }, () => {});
            }
        }
    } else if (info.menuItemId === 'omnix-download-bulk') {
        fallbackDownload({ url: imageUrl, filename: filename }, (res) => {
            if (res && res.success && chrome.notifications) {
                chrome.notifications.create({
                    type: 'basic',
                    iconUrl: 'icons/icon128.png',
                    title: 'Omnix Clipper',
                    message: `Downloaded: ${filename}`
                }, () => {});
            }
        });
    }
});
