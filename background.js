// Copyright (C) 2026 Robert Scott
// SPDX-License-Identifier: GPL-3.0-or-later

const pendingDownloads = new Map();

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
    // Only intercept downloads initiated by our extension
    if (item.byExtensionId === chrome.runtime.id) {
        
        // Try to match the download by checking if the item URL contains the original filename
        for (const [originalName, forcedFilename] of pendingDownloads.entries()) {
            if (item.url.includes(originalName)) {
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

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'downloadImage') {
        let filename = request.filename.replace(/[^a-zA-Z0-9_.-]/g, '');
        
        // Extract the raw filename from the request URL to use as our matching key
        const urlParts = request.url.split('/');
        let originalName = urlParts[urlParts.length - 1].split('?')[0];
        
        pendingDownloads.set(originalName, filename);
        
        chrome.downloads.download({
            url: request.url,
            saveAs: false
        }, (downloadId) => {
            if (chrome.runtime.lastError) {
                console.error("Download failed:", chrome.runtime.lastError);
                sendResponse({success: false, error: chrome.runtime.lastError.message});
            } else {
                sendResponse({success: true, downloadId: downloadId});
            }
        });
        return true; 
    }
});
