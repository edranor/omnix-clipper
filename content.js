function extractImagesAndInjectButtons() {
    const elements = document.querySelectorAll('img, [data-src], [data-original]');
    
    elements.forEach(el => {
        if (el.hasAttribute('data-omnix-injected')) return;
        
        let src = null;
        if (el.tagName === 'IMG') {
            src = el.getAttribute('data-src') || el.getAttribute('data-original') || el.src;
        } else {
            src = el.getAttribute('data-src') || el.getAttribute('data-original');
            if (!src) {
                const bg = window.getComputedStyle(el).backgroundImage;
                if (bg && bg !== 'none') {
                    const matchBg = bg.match(/url\("?(.+?)"?\)/);
                    if (matchBg) src = matchBg[1];
                }
            }
        }

        if (!src) return;
        
        // We want to match ANY image that comes from colnect.net or colnect.com
        // ignoring UI icons (which are usually small or in /ui/ folders)
        if (src.includes('colnect.net') || src.includes('colnect.com')) {
            // Ignore small UI icons
            if (src.includes('/ui/') || src.includes('icon')) return;
            
            el.setAttribute('data-omnix-injected', 'true');
            console.log("Omnix Clipper found image:", src);
            
            let highResUrl = src;
            if (highResUrl.includes('/t/')) {
                highResUrl = highResUrl.replace('/t/', '/b/');
            } else if (highResUrl.includes('/s/')) {
                highResUrl = highResUrl.replace('/s/', '/b/');
            }
            if (highResUrl.startsWith('//')) {
                highResUrl = 'https:' + highResUrl;
            }
            
            // Extract Colnect internal ID from URL (e.g. "403563")
            let internalId = 'unknown';
            const matchColnect = src.match(/\/([a-zA-Z0-9_-]+)(_n)?\.jpg/i) || src.match(/colnect_([a-zA-Z0-9_-]+)/i);
            if (matchColnect) {
                internalId = matchColnect[1].replace(/_1$/, '');
            }

            // Attempt to find the colnect-ref from the item header link (List Page)
            let colnectRef = null;
            let current = el.parentElement;
            
            // Walk up the DOM tree until we find a container that holds the item_header
            while (current && current !== document.body) {
                // Best case: find the data-xid attribute on the .ibox element
                const ibox = current.querySelector('.ibox');
                if (ibox && ibox.getAttribute('data-xid')) {
                    colnectRef = ibox.getAttribute('data-xid');
                    break;
                }
                
                // Fallback: Check the header link
                const headerLink = current.querySelector('h2.item_header a');
                if (headerLink) {
                    // Match any category: /en/<category>/<type>/([0-9]+)-
                    const matchHref = headerLink.getAttribute('href').match(/\/([0-9]+)-/);
                    if (matchHref) {
                        colnectRef = matchHref[1];
                        break;
                    }
                }
                current = current.parentElement;
            }

            // If not found in a container, check if we are on a single item page
            if (!colnectRef) {
                const ibox = document.querySelector('.ibox');
                if (ibox && ibox.getAttribute('data-xid')) {
                    colnectRef = ibox.getAttribute('data-xid');
                } else {
                    const matchUrl = window.location.href.match(/\/([0-9]+)-[^/]+$/);
                    if (matchUrl) {
                        colnectRef = matchUrl[1];
                    }
                }
            }

            // Decide on filename
            // Extract the original filename from the URL
            const urlParts = src.split('/');
            let originalFilename = urlParts[urlParts.length - 1].split('?')[0];
            
            // Re-append colnect ref prefix
            let filename = originalFilename;
            if (colnectRef) {
                filename = `colnect-${colnectRef}-${originalFilename}`;
            }
            
            // If the element is an IMG but it's not visible or too small, skip
            if (el.tagName === 'IMG' && el.width < 50 && el.height < 50 && el.width > 0) return;

            const btn = document.createElement('button');
            btn.innerHTML = '📥';
            btn.className = 'omnix-dl-btn';
            btn.title = `Download as ${filename}`;
            btn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation(); 
                
                btn.innerHTML = '⏳';
                
                chrome.runtime.sendMessage({
                    action: 'downloadImage',
                    url: highResUrl,
                    filename: filename
                }, (response) => {
                    if (response && response.success) {
                        btn.innerHTML = '✅';
                    } else {
                        btn.innerHTML = '❌';
                        console.error('Omnix Clipper error:', response?.error);
                    }
                    setTimeout(() => { btn.innerHTML = '📥'; }, 2000);
                });
            };
            
            document.body.appendChild(btn);
            
            // Continuously pin the button to the bottom-right corner of the image
            // This makes it completely immune to Colnect's CSS, Opacity, and z-index overlays!
            const updatePosition = () => {
                // If image was removed or hidden by Colnect, hide our button
                if (!document.body.contains(el) || el.width === 0 || el.height === 0) {
                    btn.style.display = 'none';
                    return;
                }
                
                const rect = el.getBoundingClientRect();
                
                // If the image is not currently visible in the viewport, we can still position it, 
                // but absolute positioning relative to document body ensures it scrolls with the page
                btn.style.display = 'flex';
                btn.style.position = 'absolute';
                btn.style.left = (rect.right + window.scrollX - 42) + 'px';
                btn.style.top = (rect.bottom + window.scrollY - 42) + 'px';
            };
            
            updatePosition();
            
            // Keep it perfectly aligned if the page layout shifts
            window.addEventListener('resize', updatePosition);
            setInterval(updatePosition, 1000);
        }
    });
}

setInterval(extractImagesAndInjectButtons, 1500);
