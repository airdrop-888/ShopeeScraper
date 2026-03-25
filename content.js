// Check to avoid "Identifier already defined" errors if the script is injected multiple times
if (typeof window.ShopeeAffiliateScraper === 'undefined') {
    window.ShopeeAffiliateScraper = true;

    // Sleep utility to prevent JS from completely freezing the tab and wait for DOM elements
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    async function scrapeProducts(filters, targetCount, sendProgress) {
        const validUrls = [];
        const processedCards = new Set(); // To prevent duplicates across pagination
        let processedCount = 0;

        // The Master Auto-Pagination Loop
        while (validUrls.length < targetCount) {

            // Re-query the DOM because AJAX updates replace all nodes
            const allClickables = Array.from(document.querySelectorAll('button, a, [role="button"]'));
            const buatLinkBtns = allClickables.filter(btn => btn.innerText && btn.innerText.trim() === 'Buat Link');

            let foundNewOnThisPage = false;

            for (const btn of buatLinkBtns) {
                // Enforce boundary strictly inside the loop
                if (validUrls.length >= targetCount) break;

                try {
                    // Navigate up the DOM tree from the button to find the product card container
                    let card = btn.parentElement;
                    while (card && card.tagName !== 'BODY' && (!card.innerText || !card.innerText.includes('Rp'))) {
                        card = card.parentElement;
                    }

                    if (!card || card.tagName === 'BODY') {
                        continue; // Skip if we couldn't properly boundary the card
                    }

                    // Prevent duplicate processing if a card has multiple 'Buat Link' triggers
                    if (processedCards.has(card)) continue;
                    processedCards.add(card);

                    // Clean up the text by removing newlines which can break regex
                    const text = card.innerText.replace(/\n/g, ' ');

                    // --- 1. Parsing Logic (highly fault-tolerant) ---

                    // Price
                    const priceMatches = [...text.matchAll(/Rp\s*([\d.]+)/g)];
                    const priceText = priceMatches.length > 0 ? priceMatches[priceMatches.length - 1][1] : '0';
                    const price = parseInt(priceText.replace(/\./g, ''), 10);

                    // Commission
                    const compMatches = [...text.matchAll(/Komisi[\s\S]*?(\d+(?:,\d+)?)\s*%/gi)];
                    const compText = compMatches.length > 0 ? compMatches[compMatches.length - 1][1] : '0';
                    const commission = parseFloat(compText.replace(',', '.'));

                    // Sold Count
                    const soldMatches = [...text.matchAll(/([\d.,]+(?:(?:\s*RB|\s*JT)?\+?))\s*terjual/gi)];
                    let sold = 0;
                    if (soldMatches.length > 0) {
                        let s = soldMatches[soldMatches.length - 1][1].toUpperCase().replace('+', '');
                        let multi = 1;
                        if (s.includes('RB')) { multi = 1000; s = s.replace('RB', '').trim(); }
                        if (s.includes('JT')) { multi = 1000000; s = s.replace('JT', '').trim(); }
                        sold = parseFloat(s.replace(',', '.')) * multi;
                    }

                    console.log(`[Scraper Analyzer] Card: Price=${price}, Comm=${commission}%, Sold=${sold}. Text: ${text.slice(0, 60)}...`);

                    // --- 2. Filter Comparison ---
                    if (
                        price >= filters.minPrice &&
                        price <= filters.maxPrice &&
                        commission >= filters.minCommission &&
                        sold >= filters.minSold
                    ) {
                        console.log(`[Scraper Status] -> MATCHED! Initiating modal pop-up...`);

                        // --- 3. UI Interaction ---
                        btn.click(); // Opens the Link Penawaran Produk modal

                        let foundLink = null;
                        // Poll for the modal input field to appear (wait up to 5 seconds)
                        for (let i = 0; i < 50; i++) {
                            await sleep(100);

                            // Check inside inputs first
                            const inputs = Array.from(document.querySelectorAll('input, textarea'));
                            const linkInput = inputs.find(inp => inp.value && inp.value.includes('s.shopee.co.id'));

                            if (linkInput && !validUrls.includes(linkInput.value)) {
                                foundLink = linkInput.value;
                                break;
                            } else {
                                // Fallback extraction
                                const els = Array.from(document.querySelectorAll('div, span, p'));
                                const linkEl = els.find(el => el.innerText && el.innerText.includes('https://s.shopee.co.id/'));
                                if (linkEl) {
                                    const match = linkEl.innerText.match(/(https:\/\/s\.shopee\.co\.id\/[\w-]+)/);
                                    if (match && !validUrls.includes(match[1])) {
                                        foundLink = match[1];
                                        break;
                                    }
                                }
                            }
                        }

                        if (foundLink) {
                            console.log(`[Scraper Status] -> Success! Got Link: ${foundLink}`);
                            validUrls.push(foundLink);
                            foundNewOnThisPage = true;
                        } else {
                            console.log(`[Scraper Status] -> Error: Modal opened, but couldn't locate string!`);
                        }

                        // --- 4. Close the Modal ---
                        // Try explicitly clicking the Ant Design close button or any close-labeled button
                        const specificCloseBtns = Array.from(document.querySelectorAll('button.ant-modal-close, button[aria-label="Close"]'));
                        if (specificCloseBtns.length > 0) {
                            specificCloseBtns.forEach(btn => btn.click());
                        }

                        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
                        await sleep(100);

                        // Fallback manual close
                        const dialogs = document.querySelectorAll('[role="dialog"], .shopee-modal, .ant-modal');
                        if (dialogs.length > 0) {
                            const bgOverlay = dialogs[0].parentElement;
                            if (bgOverlay) bgOverlay.click();

                            const svgs = dialogs[0].querySelectorAll('svg');
                            for (let svg of svgs) {
                                const parentBtn = svg.closest('button');
                                if (parentBtn && !parentBtn.innerText.includes('Salin')) {
                                    parentBtn.click();
                                }
                            }
                        }

                        await sleep(400);
                    } else {
                        console.log(`[Scraper Status] -> FILTERS FAILED on this item.`);
                    }
                } catch (err) {
                    console.warn("Failed parsing a product card:", err);
                }

                processedCount++;
                // Send actual matched URLs length for the "12/50" progress tracking
                sendProgress(validUrls.length, targetCount);
                await sleep(15);
            }

            // Check exit condition before paginating
            if (validUrls.length >= targetCount) {
                console.log(`[Scraper Status] -> Target of ${targetCount} reached! Stopping pagination.`);
                break;
            }

            // --- Auto-Pagination Logic ---
            console.log(`[Scraper Status] -> Searching for 'Next Page' button...`);
            let nextBtn = document.querySelector('.page-next, .shopee-icon-button--right');

            const isBtnDisabled = (btn) => {
                if (!btn) return true;
                if (btn.disabled) return true;
                if (btn.classList && btn.classList.contains('disabled')) return true;
                if (btn.getAttribute('aria-disabled') === 'true') return true;
                if (btn.style && (btn.style.opacity === '0.5' || btn.style.cursor === 'not-allowed')) return true;
                return false;
            };

            if (isBtnDisabled(nextBtn)) {
                // Dynamic fallback finding container by number sequence
                const pageItems = Array.from(document.querySelectorAll('button, span.page-item, a.page-item, li.page-item'));
                const numBtns = pageItems.filter(b => /^\d+$/.test(b.innerText.trim()));
                if (numBtns.length >= 2) {
                    const parent = numBtns[0].parentElement;
                    const btnsInParent = Array.from(parent.children);
                    const lastBtn = btnsInParent[btnsInParent.length - 1]; // Assume rightmost child is 'Next'

                    if (lastBtn && !/^\d+$/.test(lastBtn.innerText.trim()) && !isBtnDisabled(lastBtn)) {
                        nextBtn = lastBtn;
                    }
                }
            }

            if (nextBtn && !isBtnDisabled(nextBtn)) {
                console.log("[Scraper Status] -> Clicking 'Next Page' button...", nextBtn);
                nextBtn.click();

                // Random delay between 2 and 4 seconds
                const randomDelay = Math.floor(Math.random() * 2000) + 2000;
                console.log(`[Scraper Status] -> Waiting ${randomDelay}ms for next page to load...`);
                await sleep(randomDelay);

                await sleep(1000); // UI repaint buffer
            } else {
                console.log("[Scraper Status] -> End of pagination reached or 'Next' button disabled.");
                break;
            }
        }

        return validUrls;
    }

    // --- Listener configuration ---
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === "START_SCRAPE") {
            const sendProgress = (count, target) => chrome.runtime.sendMessage({ action: "PROGRESS", count, target });

            scrapeProducts(message.filters, message.targetCount, sendProgress)
                .then(urls => {
                    sendResponse({ success: true, urls });
                })
                .catch(err => {
                    sendResponse({ success: false, error: err.message });
                });

            // Returning true indicates asynchronous response
            return true;
        }
    });
}
