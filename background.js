importScripts("lib/storage.js");

chrome.runtime.onInstalled.addListener(() => {
  JobAutofill.Storage.ensureDefaults();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return;

  if (message.type === "GET_STATS") {
    JobAutofill.Storage.getStats().then(sendResponse);
    return true;
  }
  if (message.type === "GET_KB") {
    JobAutofill.Storage.getKB().then(sendResponse);
    return true;
  }
});
