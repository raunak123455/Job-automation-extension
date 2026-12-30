const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const puppeteer = require("puppeteer-core");

const EXT_PATH = path.resolve(__dirname, "..");
const CHROME =
  "C:\\Users\\RAUNAK\\AppData\\Local\\ms-playwright\\chromium-1217\\chrome-win64\\chrome.exe";
const SAMPLE_URL = "http://localhost:8765/test/sample-application.html";
const RESUME_PATH =
  "C:\\Users\\RAUNAK\\OneDrive\\Desktop\\portf\\vinodjangid07.github.io\\src\\pdf\\Raunak Rana Resume.pdf";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getExtensionId(browser) {
  const start = Date.now();
  while (Date.now() - start < 15000) {
    const target = browser
      .targets()
      .find((item) => item.type() === "service_worker" && item.url().startsWith("chrome-extension://"));
    if (target) return new URL(target.url()).host;
    await sleep(200);
  }
  const urls = browser.targets().map((item) => `${item.type()} ${item.url()}`);
  throw new Error("Extension service worker did not start. Targets: " + urls.join(" | "));
}

async function withWorker(browser, extensionId, fn) {
  const target = browser
    .targets()
    .find((item) => item.type() === "service_worker" && item.url().includes(extensionId));
  const worker = await target.worker();
  return worker.evaluate(fn);
}

async function launch(userDataDir) {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: false,
    userDataDir,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      "--no-first-run",
      "--no-default-browser-check",
    ],
  });
}

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "job-autofill-"));
  let browser = await launch(userDataDir);
  const extensionId = await getExtensionId(browser);
  console.log("extension", extensionId);

  const options = await browser.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`, { waitUntil: "networkidle0" });
  const fileInput = await options.$("#cv-file");
  await fileInput.uploadFile(RESUME_PATH);
  await options.waitForFunction(
    () => document.getElementById("cv-status").textContent.includes("Review the extracted fields"),
    { timeout: 15000 }
  );
  const extracted = await options.evaluate(() => ({
    firstName: document.querySelector("[name=firstName]").value,
    email: document.querySelector("[name=email]").value,
    phone: document.querySelector("[name=phone]").value,
    location: document.querySelector("[name=location]").value,
    linkedin: document.querySelector("[name=linkedin]").value,
    summary: document.querySelector("[name=summary]").value,
    status: document.getElementById("cv-status").textContent,
  }));
  console.log("cv extract", extracted);
  assert.strictEqual(extracted.firstName, "Raunak");
  assert.ok(extracted.email.includes("@"));
  assert.ok(extracted.phone.includes("9582241936"));
  assert.ok(extracted.location.toLowerCase().includes("noida"));
  assert.ok(extracted.summary.toLowerCase().includes("full stack"));
  await options.click("button[type=submit]");
  await options.waitForFunction(() => document.getElementById("profile-status").textContent.includes("saved"));
  const savedProfile = await withWorker(browser, extensionId, async () => {
    const result = await chrome.storage.local.get("jobAutofillKB");
    return result.jobAutofillKB.profile;
  });
  console.log("saved profile linkedin", savedProfile.linkedin);

  const page = await browser.newPage();
  await page.goto(SAMPLE_URL, { waitUntil: "networkidle0" });
  await page.type("#why-role", "I enjoy building practical products.");
  await page.select("#notice", "30 days");
  await page.click("input[name=relocate][value='yes']");
  await page.type("#password", "should-not-learn");
  await page.type("#otp", "123456");
  await page.$eval("#why-role", (el) => el.blur());
  await sleep(800);

  const saved = await withWorker(browser, extensionId, async () => {
    const [tab] = await chrome.tabs.query({ url: "http://localhost:8765/*" });
    return chrome.tabs.sendMessage(tab.id, { type: "SAVE" });
  });
  console.log("save", saved);
  assert.ok(saved.learned >= 1);

  const kbAfterLearn = await withWorker(browser, extensionId, async () => {
    const result = await chrome.storage.local.get("jobAutofillKB");
    return result.jobAutofillKB;
  });
  const learnedLabels = (kbAfterLearn.learnedFields || []).map((field) => field.normalizedLabel);
  console.log("learned", learnedLabels);
  assert.ok(learnedLabels.some((label) => label.includes("why do you want this role")));
  assert.ok(learnedLabels.includes("notice period"));
  assert.ok(!learnedLabels.some((label) => label.includes("password") || label.includes("otp")));
  assert.ok(!JSON.stringify(kbAfterLearn).includes("should-not-learn"));
  assert.ok(!JSON.stringify(kbAfterLearn).includes("123456"));

  await page.goto(SAMPLE_URL, { waitUntil: "networkidle0" });
  const fillResult = await withWorker(browser, extensionId, async () => {
    const [tab] = await chrome.tabs.query({ url: "http://localhost:8765/*" });
    return chrome.tabs.sendMessage(tab.id, { type: "FILL" });
  });
  console.log("fill", fillResult);
  await sleep(300);

  const values = await page.evaluate(() => ({
    firstName: document.getElementById("first-name").value,
    givenName: document.getElementById("given-name").value,
    lastName: document.getElementById("last-name").value,
    email: document.getElementById("email").value,
    phone: document.getElementById("phone").value,
    linkedin: document.getElementById("linkedin").value,
    location: document.getElementById("location").value,
    why: document.getElementById("why-role").value,
    notice: document.getElementById("notice").value,
    relocate: (document.querySelector("input[name=relocate]:checked") || {}).value || "",
    password: document.getElementById("password").value,
    otp: document.getElementById("otp").value,
  }));
  console.log("values", values);
  assert.strictEqual(values.firstName, "Raunak");
  assert.strictEqual(values.givenName, "Raunak");
  assert.strictEqual(values.lastName, "Rana");
  assert.ok(values.email.includes("@"));
  assert.ok(values.linkedin.includes("linkedin.com/in/raunakrana"));
  assert.strictEqual(values.relocate, "yes");
  assert.strictEqual(values.location, "Already filled city");
  assert.strictEqual(values.why, "I enjoy building practical products.");
  assert.strictEqual(values.notice, "30 days");
  assert.strictEqual(values.password, "");
  assert.strictEqual(values.otp, "");
  assert.ok(fillResult.filled >= 9);
  assert.ok(fillResult.skippedFilled >= 1);
  assert.strictEqual(fillResult.skippedNoMatch, 0);

  await browser.close();

  browser = await launch(userDataDir);
  const extensionId2 = await getExtensionId(browser);
  const persisted = await withWorker(browser, extensionId2, async () => {
    const result = await chrome.storage.local.get("jobAutofillKB");
    return result.jobAutofillKB;
  });
  assert.strictEqual(persisted.profile.firstName, "Raunak");
  assert.ok(
    (persisted.learnedFields || []).some((field) =>
      String(field.normalizedLabel).includes("why do you want this role")
    )
  );
  console.log("persistence ok");
  await browser.close();
  console.log("e2e passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
