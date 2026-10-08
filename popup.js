document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('bulkDownloadToggle');
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');
    const statusDesc = document.getElementById('statusDesc');

    // Load saved settings (default: true)
    chrome.storage.sync.get({ enableBulkDownload: true }, (items) => {
        toggle.checked = items.enableBulkDownload;
    });

    // Save on toggle change
    toggle.addEventListener('change', () => {
        chrome.storage.sync.set({ enableBulkDownload: toggle.checked });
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
