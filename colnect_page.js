// Copyright (C) 2026 Robert Scott
// SPDX-License-Identifier: GPL-3.0-or-later

const COLNECT_NON_ITEM_SEGMENTS = new Set([
    'list',
    'country',
    'countries',
    'series',
    'year',
    'years',
    'catalog',
    'catalogs',
    'theme',
    'themes',
    'currency',
    'currencies',
    'composition',
    'distribution',
    'collectors',
    'swap',
    'market',
]);

const COLNECT_NOISE_VALUES = [
    /^click\s+to\s+see\s+variants$/i,
    /^see\s+variants$/i,
    /^buy\s+now$/i,
    /^add\s+to\b/i,
];

function parseColnectItemPageUrl(url) {
    if (!url) return null;
    let parsed;
    try {
        parsed = new URL(url);
    } catch (e) {
        return null;
    }

    const host = (parsed.hostname || '').toLowerCase();
    if (!host.includes('colnect.')) return null;

    const segments = parsed.pathname.split('/').filter(Boolean);
    // Expected: /<lang>/<category>/<itemType>/<id>-<slug>
    if (segments.length < 4) return null;

    const lang = segments[0].toLowerCase();
    const categorySegment = segments[1].toLowerCase();
    const itemTypeSegment = segments[2].toLowerCase();
    const idSegment = segments[3];

    if (!/^[a-z]{2}(?:-[a-z]{2})?$/.test(lang)) return null;
    if (COLNECT_NON_ITEM_SEGMENTS.has(itemTypeSegment)) return null;
    if (segments.some((s) => s.toLowerCase() === 'list')) return null;

    const idMatch = idSegment.match(/^(\d+)(?:[-]|$)/);
    if (!idMatch) return null;

    const category = categorySegment
        .replace(/[_-]+/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');

    return {
        colnectId: idMatch[1],
        category,
        lang,
        isEnglish: lang === 'en',
        canonicalUrl: `${parsed.origin}${parsed.pathname}`,
    };
}

function cleanColnectText(text) {
    return String(text || '')
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function isColnectNoiseValue(value) {
    if (!value) return true;
    return COLNECT_NOISE_VALUES.some((pattern) => pattern.test(value));
}

function extractColnectPageTitle(doc) {
    const selectors = ['.item_header h1', '.i_d h1', '#main_content h1', 'h1'];
    for (const sel of selectors) {
        const el = doc.querySelector && doc.querySelector(sel);
        const text = cleanColnectText(el && el.textContent);
        if (text && text.length > 1) return text;
    }
    const docTitle = cleanColnectText(doc.title || '');
    if (docTitle) {
        return docTitle.split(/\s*[:|–—-]\s*Colnect/i)[0].trim();
    }
    return '';
}

function extractColnectDetailFields(doc) {
    const fields = {};
    const dlSelectors = ['.item_details dl', '.i_d dl', '#main_content dl', 'dl'];
    let dlNodes = [];

    for (const sel of dlSelectors) {
        const found = doc.querySelectorAll ? Array.from(doc.querySelectorAll(sel)) : [];
        if (found.length > 0) {
            dlNodes = found;
            break;
        }
    }

    for (const dl of dlNodes) {
        const children = Array.from(dl.children || []);
        let currentLabel = null;
        for (const child of children) {
            const tag = (child.tagName || '').toUpperCase();
            if (tag === 'DT') {
                const rawLabel = cleanColnectText(child.textContent).replace(/:$/, '').trim();
                currentLabel = rawLabel || null;
            } else if (tag === 'DD' && currentLabel) {
                const value = cleanColnectText(child.textContent);
                if (value && !isColnectNoiseValue(value) && !Object.prototype.hasOwnProperty.call(fields, currentLabel)) {
                    fields[currentLabel] = value;
                }
                currentLabel = null;
            }
        }
    }

    return fields;
}

function extractColnectItemImages(doc, colnectId, locationHref) {
    const selectors = [
        '.item_pics img',
        '.i_d img',
        '.item_details img',
        '#main_content img',
        'img',
    ];
    let imgNodes = [];
    for (const sel of selectors) {
        const found = doc.querySelectorAll ? Array.from(doc.querySelectorAll(sel)) : [];
        const colnectImgs = found.filter((img) => {
            const src = (img.getAttribute && (img.getAttribute('data-src') || img.getAttribute('src'))) || img.src || '';
            return /i\.colnect\.net\/[btsp]\//i.test(src);
        });
        if (colnectImgs.length > 0) {
            imgNodes = colnectImgs;
            break;
        }
    }

    const seen = new Set();
    const results = [];
    for (const img of imgNodes) {
        const rawSrc =
            (img.getAttribute && (img.getAttribute('data-src') || img.getAttribute('src'))) ||
            img.currentSrc ||
            img.src ||
            '';
        if (!rawSrc || !/i\.colnect\.net\/[btsp]\//i.test(rawSrc)) continue;

        let resolvedSrc = rawSrc;
        try {
            resolvedSrc = new URL(rawSrc, locationHref).href;
        } catch (e) {}

        const highResUrl = resolvedSrc
            .replace(/\/t\//i, '/b/')
            .replace(/\/s\//i, '/b/')
            .replace(/\/p\//i, '/b/');

        if (seen.has(highResUrl)) continue;
        seen.add(highResUrl);

        const rawName = (highResUrl.split('/').pop() || 'image.jpg').split('?')[0];
        const safeName = /\.(jpe?g|png|webp|gif)$/i.test(rawName) ? rawName : `${rawName}.jpg`;
        const filename = colnectId ? `colnect-${colnectId}-${safeName}` : `colnect-${safeName}`;
        const caption = cleanColnectText(img.getAttribute && (img.getAttribute('alt') || img.getAttribute('title'))) || null;

        results.push({
            highResUrl,
            fallbackUrl: resolvedSrc,
            filename: filename.replace(/\s+/g, '-').replace(/-+/g, '-'),
            caption,
        });
    }

    return results;
}

function scrapeColnectItemPage(doc, locationHref) {
    const urlInfo = parseColnectItemPageUrl(locationHref);
    if (!urlInfo || !doc) return null;

    const title = extractColnectPageTitle(doc);
    const fields = extractColnectDetailFields(doc);
    const imageCandidates = extractColnectItemImages(doc, urlInfo.colnectId, locationHref);

    return {
        pageUrl: urlInfo.canonicalUrl,
        colnectId: urlInfo.colnectId,
        category: urlInfo.category,
        lang: urlInfo.lang,
        isEnglish: urlInfo.isEnglish,
        title,
        fields,
        imageCandidates,
    };
}
