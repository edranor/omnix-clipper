const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const contentCode = fs.readFileSync(__dirname + '/content.js', 'utf8');

function createSandbox(locationHref, bodyNode) {
    const sandbox = {
        window: {
            location: { href: locationHref, hostname: 'colnect.com' },
            getComputedStyle: () => ({}),
            addEventListener: () => {},
        },
        document: {
            body: bodyNode,
            title: 'Colnect',
            querySelector: () => null,
            querySelectorAll: () => [],
        },
        MutationObserver: class { observe() {} },
        setInterval: () => {},
        setTimeout: () => {},
        URL,
        console,
    };
    vm.createContext(sandbox);
    vm.runInContext(contentCode, sandbox);
    return sandbox;
}

function makeEl({ attrs = {}, children = [], parent = null } = {}) {
    const el = {
        _attrs: attrs,
        parentElement: parent,
        children,
        getAttribute(name) {
            return Object.prototype.hasOwnProperty.call(this._attrs, name) ? this._attrs[name] : null;
        },
        closest(selector) {
            let cur = this;
            while (cur) {
                if (selector === 'a[href]' && cur._attrs && cur._attrs.href) return cur;
                cur = cur.parentElement;
            }
            return null;
        },
        querySelectorAll(selector) {
            const results = [];
            const walk = (node) => {
                for (const ch of node.children || []) {
                    if (selector === 'a[href]' && ch._attrs && ch._attrs.href) {
                        results.push(ch);
                    } else if (selector.includes('data-xid') && ch._attrs && (ch._attrs['data-xid'] || ch._attrs['data-iid'])) {
                        results.push(ch);
                    }
                    walk(ch);
                }
            };
            walk(this);
            return results;
        },
    };
    for (const ch of children) {
        ch.parentElement = el;
    }
    return el;
}

// 1. URL extraction tests
{
    const body = makeEl();
    const sb = createSandbox('https://colnect.com/en/coins/list/country/38-Canada/year/1967', body);
    assert.strictEqual(
        sb.extractColnectItemIdFromUrl('https://colnect.com/en/coins/coin/21245-1_Sovereign_Elizabeth_II-1952~1970'),
        '21245'
    );
    assert.strictEqual(
        sb.extractColnectItemIdFromUrl('/en/coins/coin/12345-25_Cents_Canadian_Centennial_Bobcat?ref=list'),
        '12345'
    );
    assert.strictEqual(
        sb.extractColnectItemIdFromUrl('/en/stamps/stamp/1061974-King_George_VI'),
        '1061974'
    );
    // Must NOT extract country ID 38 from list URL
    assert.strictEqual(
        sb.extractColnectItemIdFromUrl('https://colnect.com/en/coins/list/country/38-Canada/year/1967'),
        null
    );
}

// 2. List page: image wrapped in <a href="/en/coins/coin/12345-...">
{
    const img = makeEl();
    const link = makeEl({ attrs: { href: '/en/coins/coin/12345-25_Cents_Canadian_Centennial_Bobcat' }, children: [img] });
    const card = makeEl({ children: [link] });
    const body = makeEl({ children: [card] });
    const sb = createSandbox('https://colnect.com/en/coins/list/country/38-Canada/year/1967', body);
    const res = sb.processColnectImage(img, 'https://i.colnect.net/t/1234/567/25-Cents-Canadian-Centennial-Bobcat---50--silver-back.jpg');
    assert.strictEqual(res.filename, 'colnect-12345-25-Cents-Canadian-Centennial-Bobcat---50--silver-back.jpg');
    assert.strictEqual(res.highResUrl, 'https://i.colnect.net/b/1234/567/25-Cents-Canadian-Centennial-Bobcat---50--silver-back.jpg');
}

// 3. List page: two sibling cards — each image gets its own coin ID, never steals the other's
{
    const img1 = makeEl();
    const link1 = makeEl({ attrs: { href: '/en/coins/coin/11111-10_Cents' } });
    const card1 = makeEl({ children: [img1, link1] });

    const img2 = makeEl();
    const link2 = makeEl({ attrs: { href: '/en/coins/coin/22222-25_Cents' } });
    const card2 = makeEl({ children: [img2, link2] });

    const listContainer = makeEl({ children: [card1, card2] });
    const body = makeEl({ children: [listContainer] });
    const sb = createSandbox('https://colnect.com/en/coins/list/country/38-Canada/year/1967', body);

    assert.strictEqual(
        sb.processColnectImage(img1, 'https://i.colnect.net/t/1/2/10-Cents.jpg').filename,
        'colnect-11111-10-Cents.jpg'
    );
    assert.strictEqual(
        sb.processColnectImage(img2, 'https://i.colnect.net/t/1/2/25-Cents.jpg').filename,
        'colnect-22222-25-Cents.jpg'
    );
}

// 4. Single-item page fallback via URL with query string + extensionless image URL
{
    const img = makeEl();
    const body = makeEl({ children: [img] });
    const sb = createSandbox('https://colnect.com/en/coins/coin/21245-1_Sovereign_Elizabeth_II?tab=details', body);
    const res = sb.processColnectImage(img, 'https://i.colnect.net/b/1/2/1-Sovereign');
    assert.strictEqual(res.filename, 'colnect-21245-1-Sovereign.jpg');
    assert.strictEqual(res.fallbackUrl, 'https://i.colnect.net/b/1/2/1-Sovereign');
}

// 5. background.js fallbackDownload: fetches image with fallbackUrl and downloads data URI with .jpg extension
(async () => {
    const bgCode = fs.readFileSync(__dirname + '/background.js', 'utf8');
    let downloadedOpts = null;
    const bgSandbox = {
        chrome: {
            runtime: {
                id: 'ext-1',
                lastError: null,
                onInstalled: { addListener: () => {} },
                onStartup: { addListener: () => {} },
                onMessage: { addListener: () => {} },
            },
            storage: {
                sync: { get: () => {} },
                onChanged: { addListener: () => {} },
            },
            contextMenus: {
                removeAll: () => {},
                create: () => {},
                onClicked: { addListener: () => {} },
            },
            downloads: {
                onDeterminingFilename: { addListener: () => {} },
                download: (opts, cb) => {
                    downloadedOpts = opts;
                    cb(42);
                },
            },
        },
        fetch: async (url) => {
            if (url.includes('/b/')) {
                return { ok: false, status: 404 };
            }
            return {
                ok: true,
                status: 200,
                blob: async () => ({
                    type: 'image/jpeg',
                    size: 3,
                    arrayBuffer: async () => Uint8Array.from([1, 2, 3]).buffer,
                }),
            };
        },
        btoa: (str) => Buffer.from(str, 'binary').toString('base64'),
        Uint8Array,
        URL,
        Map,
        console,
        setTimeout,
        clearTimeout,
        AbortController,
    };
    vm.createContext(bgSandbox);
    vm.runInContext(bgCode, bgSandbox);

    let response = null;
    await bgSandbox.fallbackDownload(
        {
            url: 'https://i.colnect.net/b/1/2/10-Cents',
            fallbackUrl: 'https://i.colnect.net/t/1/2/10-Cents',
            filename: 'colnect-11111-10-Cents',
        },
        (res) => { response = res; }
    );

    assert.strictEqual(response.success, true);
    assert.strictEqual(downloadedOpts.filename, 'colnect-11111-10-Cents.jpg');
    assert.strictEqual(downloadedOpts.url, 'https://i.colnect.net/t/1/2/10-Cents');

    // 6. colnect_page.js: URL parsing & DOM scraping tests
    const pageCode = fs.readFileSync(__dirname + '/colnect_page.js', 'utf8');
    const pageSandbox = { URL, Set, Array, Object, String, console };
    vm.createContext(pageSandbox);
    vm.runInContext(pageCode, pageSandbox);

    const parsedStamp = pageSandbox.parseColnectItemPageUrl(
        'https://colnect.com/en/stamps/stamp/12345-Penny_Black-Great_Britain?tab=details'
    );
    assert.deepStrictEqual({ ...parsedStamp }, {
        colnectId: '12345',
        category: 'Stamps',
        lang: 'en',
        isEnglish: true,
        canonicalUrl: 'https://colnect.com/en/stamps/stamp/12345-Penny_Black-Great_Britain',
    });

    const parsedFrenchCoin = pageSandbox.parseColnectItemPageUrl(
        'https://colnect.com/fr/coins/coin/5555-1_Penny'
    );
    assert.strictEqual(parsedFrenchCoin.colnectId, '5555');
    assert.strictEqual(parsedFrenchCoin.category, 'Coins');
    assert.strictEqual(parsedFrenchCoin.isEnglish, false);
    assert.strictEqual(parsedFrenchCoin.lang, 'fr');

    assert.strictEqual(
        pageSandbox.parseColnectItemPageUrl('https://colnect.com/en/coins/list/country/38-Canada/year/1967'),
        null
    );
    assert.strictEqual(
        pageSandbox.parseColnectItemPageUrl('https://example.com/en/stamps/stamp/12345-Test'),
        null
    );

    const mockDl = {
        children: [
            { tagName: 'DT', textContent: 'Country:' },
            { tagName: 'DD', textContent: 'Great Britain' },
            { tagName: 'DT', textContent: 'Issued on:' },
            { tagName: 'DD', textContent: '1840-05-06' },
            { tagName: 'DT', textContent: 'Face value:' },
            { tagName: 'DD', textContent: '1 d - British penny' },
            { tagName: 'DT', textContent: 'Variants:' },
            { tagName: 'DD', textContent: 'Click to see variants' },
        ],
    };
    const mockImg1 = {
        tagName: 'IMG',
        getAttribute: (name) => (name === 'src' ? 'https://i.colnect.net/t/10/20/Penny-Black.jpg' : (name === 'alt' ? 'Penny Black' : null)),
    };
    const mockImgDup = {
        tagName: 'IMG',
        getAttribute: (name) => (name === 'src' ? 'https://i.colnect.net/b/10/20/Penny-Black.jpg' : null),
    };
    const mockDoc = {
        title: 'Penny Black : Colnect',
        querySelector: (sel) => (sel.includes('h1') ? { textContent: '  Penny Black  ' } : null),
        querySelectorAll: (sel) => {
            if (sel.includes('dl')) return [mockDl];
            if (sel.includes('img')) return [mockImg1, mockImgDup];
            return [];
        },
    };

    const scraped = pageSandbox.scrapeColnectItemPage(
        mockDoc,
        'https://colnect.com/en/stamps/stamp/12345-Penny_Black-Great_Britain'
    );
    assert.strictEqual(scraped.title, 'Penny Black');
    assert.strictEqual(scraped.category, 'Stamps');
    assert.strictEqual(scraped.fields['Country'], 'Great Britain');
    assert.strictEqual(scraped.fields['Issued on'], '1840-05-06');
    assert.strictEqual(scraped.fields['Face value'], '1 d - British penny');
    assert.strictEqual(scraped.fields['Variants'], undefined);
    assert.strictEqual(scraped.imageCandidates.length, 1);
    assert.strictEqual(scraped.imageCandidates[0].highResUrl, 'https://i.colnect.net/b/10/20/Penny-Black.jpg');
    assert.strictEqual(scraped.imageCandidates[0].filename, 'colnect-12345-Penny-Black.jpg');

    // 7. background.js: lookupColnectItemInOmnix & clipColnectItemToOmnix
    let lastClipRequestBody = null;
    let lastLookupUrl = null;
    const colnectBgSandbox = {
        ...bgSandbox,
        URLSearchParams,
        fetch: async (url, opts) => {
            if (url.includes('/api/colnect/lookup')) {
                lastLookupUrl = url;
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ success: true, colnectId: '12345', exists: false, matches: [] }),
                };
            }
            if (url.includes('/api/colnect/clip-item')) {
                lastClipRequestBody = JSON.parse(opts.body);
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        success: true,
                        action: 'created',
                        referenceItemId: 'ref-12345',
                        title: 'Penny Black',
                        imagesAdded: 1,
                    }),
                };
            }
            return {
                ok: true,
                status: 200,
                blob: async () => ({
                    type: 'image/jpeg',
                    size: 4,
                    arrayBuffer: async () => Uint8Array.from([9, 8, 7, 6]).buffer,
                }),
            };
        },
    };
    vm.createContext(colnectBgSandbox);
    vm.runInContext(bgCode, colnectBgSandbox);

    const lookupRes = await colnectBgSandbox.lookupColnectItemInOmnix(scraped.pageUrl, scraped.colnectId);
    assert.strictEqual(lookupRes.success, true);
    assert.strictEqual(lookupRes.exists, false);
    assert.ok(lastLookupUrl.includes('/api/colnect/lookup?url='));

    const clipRes = await colnectBgSandbox.clipColnectItemToOmnix({
        ...scraped,
        mode: 'create',
        includeImages: true,
    });
    assert.strictEqual(clipRes.success, true);
    assert.strictEqual(clipRes.action, 'created');
    assert.strictEqual(lastClipRequestBody.pageUrl, scraped.pageUrl);
    assert.strictEqual(lastClipRequestBody.fields['Country'], 'Great Britain');
    assert.strictEqual(lastClipRequestBody.images.length, 1);
    assert.ok(lastClipRequestBody.images[0].imageBase64.startsWith('data:image/jpeg;base64,'));

    console.log('All Colnect extraction, page scraping & API bridge tests passed!');
})();
