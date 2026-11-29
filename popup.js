// Copyright (C) 2026 Robert Scott
// SPDX-License-Identifier: GPL-3.0-or-later

document.addEventListener('DOMContentLoaded', () => {
    const directClipToggle = document.getElementById('directClipToggle');
    const bulkDownloadToggle = document.getElementById('bulkDownloadToggle');
    const validationMsg = document.getElementById('validationMsg');
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');
    const statusDesc = document.getElementById('statusDesc');

    let validationTimeout = null;

    function showValidation() {
        validationMsg.style.display = 'block';
        clearTimeout(validationTimeout);
        validationTimeout = setTimeout(() => {
            validationMsg.style.display = 'none';
        }, 3000);
    }

    // Load saved settings (default: both true)
    chrome.storage.sync.get({ enableDirectClip: true, enableBulkDownload: true }, (items) => {
        let direct = items.enableDirectClip !== false;
        let bulk = items.enableBulkDownload !== false;

        if (!direct && !bulk) {
            direct = true;
            chrome.storage.sync.set({ enableDirectClip: true });
        }

        directClipToggle.checked = direct;
        bulkDownloadToggle.checked = bulk;
    });

    // Save on direct clip toggle change with validation
    directClipToggle.addEventListener('change', () => {
        if (!directClipToggle.checked && !bulkDownloadToggle.checked) {
            directClipToggle.checked = true;
            showValidation();
            return;
        }
        validationMsg.style.display = 'none';
        chrome.storage.sync.set({ enableDirectClip: directClipToggle.checked });
    });

    // Save on bulk download toggle change with validation
    bulkDownloadToggle.addEventListener('change', () => {
        if (!bulkDownloadToggle.checked && !directClipToggle.checked) {
            bulkDownloadToggle.checked = true;
            showValidation();
            return;
        }
        validationMsg.style.display = 'none';
        chrome.storage.sync.set({ enableBulkDownload: bulkDownloadToggle.checked });
    });

    // Check Omnix API connection status
    fetch('http://127.0.0.1:8765/api/status')
        .then(res => res.json())
        .then(data => {
            statusDot.className = 'dot connected';
            statusText.textContent = 'Omnix Connected';
            if (data.activeItem) {
                const title = data.activeItem.title || data.activeItem.catalogCode || data.activeItem.id;
                statusDesc.textContent = `Active item: ${title}`;
            } else {
                statusDesc.textContent = 'No item selected in Omnix';
            }
        })
        .catch(() => {
            statusDot.className = 'dot disconnected';
            statusText.textContent = 'Omnix Offline';
            statusDesc.textContent = 'Desktop app not running or API disabled';
        });
});
