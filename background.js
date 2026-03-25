// background.js is currently minimal as logic is handled by popup and content scripts.
// The chrome.downloads API executes properly from popup context.

// However, having a service worker loaded helps with debugging and keeps Manifest V3 happy
// for certain permissions.

chrome.runtime.onInstalled.addListener(() => {
    console.log("Shopee Affiliate Scraper successfully installed.");
});

// If you desire downloading to happen entirely in the background, you can add messaging logic here.
