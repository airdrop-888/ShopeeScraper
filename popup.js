document.addEventListener('DOMContentLoaded', () => {
  const startBtn = document.getElementById('startBtn');
  const downloadBtn = document.getElementById('downloadBtn');
  const statusBox = document.getElementById('statusBox');
  const statusText = document.getElementById('statusText');
  const spinner = document.getElementById('spinner');

  const inputs = {
    minPrice: document.getElementById('minPrice'),
    maxPrice: document.getElementById('maxPrice'),
    minCommission: document.getElementById('minCommission'),
    minSold: document.getElementById('minSold'),
    targetCount: document.getElementById('targetCount')
  };

  let scrapedUrls = [];

  function setUIState(state, message = "") {
    if (message) statusText.textContent = message;

    statusBox.dataset.state = state.toLowerCase();

    switch (state) {
      case 'IDLE':
        spinner.classList.add('hidden');
        downloadBtn.classList.add('hidden');
        startBtn.disabled = false;
        Object.values(inputs).forEach(i => i.disabled = false);
        break;
      case 'SCRAPING':
        spinner.classList.remove('hidden');
        downloadBtn.classList.add('hidden');
        startBtn.disabled = true;
        Object.values(inputs).forEach(i => i.disabled = true);
        break;
      case 'SUCCESS':
        spinner.classList.add('hidden');
        downloadBtn.classList.remove('hidden');
        startBtn.disabled = false;
        Object.values(inputs).forEach(i => i.disabled = false);
        break;
      case 'ERROR':
        spinner.classList.add('hidden');
        downloadBtn.classList.add('hidden');
        startBtn.disabled = false;
        Object.values(inputs).forEach(i => i.disabled = false);
        break;
    }
  }

  // Listen for progress messages from the content script
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === "PROGRESS") {
      statusText.textContent = `Scraped: ${message.count}/${message.target} links...`;
    }
  });

  startBtn.addEventListener('click', async () => {
    const filters = {
      minPrice: parseFloat(inputs.minPrice.value) || 0,
      maxPrice: inputs.maxPrice.value ? parseFloat(inputs.maxPrice.value) : 9999999999,
      minCommission: parseFloat(inputs.minCommission.value) || 0,
      minSold: parseFloat(inputs.minSold.value) || 0
    };

    const targetCount = parseInt(inputs.targetCount.value, 10) || 50;

    setUIState('SCRAPING', `Initializing scraper (Target: ${targetCount})...`);
    scrapedUrls = [];

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (!tab || !tab.url.includes("affiliate.shopee.co.id")) {
        setUIState('ERROR', 'Please navigate to Shopee Affiliate Dashboard.');
        return;
      }

      // Try dynamically injecting script just in case it wasn't loaded
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        });
      } catch (e) {
        // Expected to fail if already injected by manifest
      }

      // Send the START_SCRAPE payload to the content script on the active tab
      chrome.tabs.sendMessage(tab.id, { action: "START_SCRAPE", filters, targetCount }, (response) => {
        if (chrome.runtime.lastError) {
          setUIState('ERROR', 'Could not communicate with the page. Please reload the Shopee Dashboard and try again.');
          return;
        }

        if (response && response.success) {
          scrapedUrls = response.urls;
          if (scrapedUrls.length > 0) {
            setUIState('SUCCESS', `Finished! Found ${scrapedUrls.length} valid links.`);
          } else {
            setUIState('IDLE', 'No items matched your filter criteria.');
          }
        } else {
          setUIState('ERROR', response?.error || 'An unknown error occurred.');
        }
      });
    } catch (err) {
      setUIState('ERROR', `Error: ${err.message}`);
    }
  });

  // Handle Download Action
  downloadBtn.addEventListener('click', () => {
    if (!scrapedUrls || scrapedUrls.length === 0) return;

    const urlsText = scrapedUrls.join('\n');
    const blob = new Blob([urlsText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);

    // YYYY-MM-DD
    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `Shopee_Links_${dateStr}.txt`;

    chrome.downloads.download({
      url: url,
      filename: filename,
      saveAs: false // Changes download to skip the 'Save As' prompt and go straight to Downloads folder
    }, (downloadId) => {
      // Small timeout to revoke URL (best practice)
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    });
  });
});
