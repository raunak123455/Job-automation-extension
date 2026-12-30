const fillBtn = document.getElementById("fill-btn");
const saveBtn = document.getElementById("save-btn");
const optionsBtn = document.getElementById("options-btn");
const kbCount = document.getElementById("kb-count");
const pageStatus = document.getElementById("page-status");
const resultEl = document.getElementById("result");

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0];
}

async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "PAGE_INFO" });
    return true;
  } catch (_error) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["lib/storage.js", "lib/field-detect.js", "lib/matcher.js", "content.js"],
    });
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ["content.css"],
    });
    return true;
  }
}

function showResult(text) {
  resultEl.hidden = false;
  resultEl.textContent = text;
}

async function refreshStats() {
  const stats = await JobAutofill.Storage.getStats();
  kbCount.textContent = `${stats.total} saved items · ${stats.profileCount} profile · ${stats.learnedCount} learned`;
}

async function refreshPageStatus() {
  const tab = await getActiveTab();
  if (!tab || !tab.id || !/^https?:|^file:/.test(tab.url || "")) {
    pageStatus.textContent = "Open a job application page to fill or save fields.";
    fillBtn.disabled = true;
    saveBtn.disabled = true;
    return;
  }
  try {
    await ensureContentScript(tab.id);
    const info = await chrome.tabs.sendMessage(tab.id, { type: "PAGE_INFO" });
    pageStatus.textContent = info.jobPage
      ? `Job application detected · ${info.fieldCount} fields found.`
      : `${info.fieldCount} fields found. Learning stays on for application-like pages.`;
    fillBtn.disabled = false;
    saveBtn.disabled = false;
  } catch (_error) {
    pageStatus.textContent = "This page cannot be filled. Try a regular job application form.";
    fillBtn.disabled = true;
    saveBtn.disabled = true;
  }
}

fillBtn.addEventListener("click", async () => {
  fillBtn.disabled = true;
  try {
    const tab = await getActiveTab();
    await ensureContentScript(tab.id);
    const result = await chrome.tabs.sendMessage(tab.id, { type: "FILL" });
    showResult(
      `Filled ${result.filled}. Skipped ${result.skippedFilled} already filled, ${result.skippedNoMatch} with no match, ${result.skippedSensitive} sensitive.`
    );
  } catch (error) {
    showResult("Could not fill this page.");
  } finally {
    fillBtn.disabled = false;
  }
});

saveBtn.addEventListener("click", async () => {
  saveBtn.disabled = true;
  try {
    const tab = await getActiveTab();
    await ensureContentScript(tab.id);
    const result = await chrome.tabs.sendMessage(tab.id, { type: "SAVE" });
    if (!result.jobPage) {
      showResult("Saved nothing. This page does not look like a job application.");
    } else {
      showResult(`Learned ${result.learned} field${result.learned === 1 ? "" : "s"} from this page.`);
    }
    await refreshStats();
  } catch (_error) {
    showResult("Could not save fields from this page.");
  } finally {
    saveBtn.disabled = false;
  }
});

optionsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

refreshStats();
refreshPageStatus();
