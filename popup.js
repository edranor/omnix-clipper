// Copyright (C) 2026 Robert Scott
// SPDX-License-Identifier: GPL-3.0-or-later

document.addEventListener('DOMContentLoaded', () => {
    const enabledToggle = document.getElementById('enabledToggle');
    const settingsGroup = document.getElementById('settingsGroup');
    const directClipToggle = document.getElementById('directClipToggle');
    const bulkDownloadToggle = document.getElementById('bulkDownloadToggle');
    const skipWithImagesToggle = document.getElementById('skipWithImagesToggle');
    const autoAdvanceToggle = document.getElementById('autoAdvanceToggle');
    const validationMsg = document.getElementById('validationMsg');
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');
    const statusDesc = document.getElementById('statusDesc');
    const queueControls = document.getElementById('queueControls');
    const queueProgress = document.getElementById('queueProgress');
    const prevItemBtn = document.getElementById('prevItemBtn');
    const nextItemBtn = document.getElementById('nextItemBtn');

    let validationTimeout = null;

    function showValidation() {
        validationMsg.style.display = 'block';
        clearTimeout(validationTimeout);
        validationTimeout = setTimeout(() => {
            validationMsg.style.display = 'none';
        }, 3000);
    }

    function updateStatusUi(data) {
        statusDot.className = 'dot connected';
        statusText.textContent = 'Omnix Connected';
        if (data.activeItem) {
            const title = data.activeItem.title || data.activeItem.catalogCode || data.activeItem.id;
            statusDesc.textContent = `Active item: ${title}`;
        } else {
            statusDesc.textContent = 'No item selected in Omnix';
        }
        if (data.queueTotal && data.queueTotal > 1) {
            queueControls.style.display = 'flex';
            const pos = data.queuePosition ? `${data.queuePosition} / ${data.queueTotal}` : `${data.queueTotal} items`;
            queueProgress.textContent = `Queue: ${pos}`;
            prevItemBtn.disabled = !data.hasPrev;
            nextItemBtn.disabled = !data.hasNext;
        } else {
            queueControls.style.display = 'none';
        }
    }

    function refreshStatus() {
        fetch('http://127.0.0.1:8765/api/status')
            .then(res => res.json())
            .then(updateStatusUi)
            .catch(() => {
                statusDot.className = 'dot disconnected';
                statusText.textContent = 'Omnix Offline';
                statusDesc.textContent = 'Desktop app not running or API disabled';
                queueControls.style.display = 'none';
            });
    }

    function applyEnabledUi(enabled) {
        if (settingsGroup) {
            settingsGroup.classList.toggle('is-disabled', !enabled);
        }
        if (!enabled) {
            statusDot.className = 'dot';
            statusText.textContent = 'Omnix Clipper Paused';
            statusDesc.textContent = 'Toggle the switch above to re-enable buttons & menus.';
            queueControls.style.display = 'none';
        } else {
            refreshStatus();
        }
    }

    // Load saved settings
    chrome.storage.sync.get(
        {
            enabled: true,
            enableDirectClip: true,
            enableBulkDownload: true,
            skipWithImages: true,
            autoAdvanceAfterClip: false,
        },
        (items) => {
            const enabled = items.enabled !== false;
            let direct = items.enableDirectClip !== false;
            let bulk = items.enableBulkDownload !== false;

            if (!direct && !bulk) {
                direct = true;
                chrome.storage.sync.set({ enableDirectClip: true });
            }

            enabledToggle.checked = enabled;
            directClipToggle.checked = direct;
            bulkDownloadToggle.checked = bulk;
            skipWithImagesToggle.checked = items.skipWithImages !== false;
            autoAdvanceToggle.checked = items.autoAdvanceAfterClip === true;
            applyEnabledUi(enabled);
        }
    );

    enabledToggle.addEventListener('change', () => {
        const enabled = enabledToggle.checked;
        chrome.storage.sync.set({ enabled });
        applyEnabledUi(enabled);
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

    skipWithImagesToggle.addEventListener('change', () => {
        chrome.storage.sync.set({ skipWithImages: skipWithImagesToggle.checked });
    });

    autoAdvanceToggle.addEventListener('change', () => {
        chrome.storage.sync.set({ autoAdvanceAfterClip: autoAdvanceToggle.checked });
    });

    function triggerStep(direction) {
        prevItemBtn.disabled = true;
        nextItemBtn.disabled = true;
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            const tabId = tabs?.[0]?.id;
            chrome.runtime.sendMessage(
                { action: 'stepQueue', direction, tabId, skipWithImages: skipWithImagesToggle.checked },
                (res) => {
                    if (res && res.endOfQueue) {
                        const skippedSuffix = res.skippedCount > 0 ? ` (skipped ${res.skippedCount})` : '';
                        statusDesc.textContent =
                            direction === 'prev'
                                ? `Already at start of queue${skippedSuffix}`
                                : `Reached end of queue${skippedSuffix}`;
                    }
                    refreshStatus();
                }
            );
        });
    }

    prevItemBtn.addEventListener('click', () => triggerStep('prev'));
    nextItemBtn.addEventListener('click', () => triggerStep('next'));
});
