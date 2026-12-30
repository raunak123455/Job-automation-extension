const profileForm = document.getElementById("profile-form");
const profileStatus = document.getElementById("profile-status");
const cvFile = document.getElementById("cv-file");
const cvStatus = document.getElementById("cv-status");
const learnedList = document.getElementById("learned-list");
const exportBtn = document.getElementById("export-btn");
const importFile = document.getElementById("import-file");
const ioStatus = document.getElementById("io-status");

if (globalThis.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("vendor/pdf.worker.min.js");
}

function fillProfileForm(profile) {
  for (const key of JobAutofill.Storage.PROFILE_FIELDS) {
    const input = profileForm.elements[key];
    if (input) input.value = profile[key] || "";
  }
}

function readProfileForm() {
  const profile = {};
  for (const key of JobAutofill.Storage.PROFILE_FIELDS) {
    profile[key] = profileForm.elements[key].value.trim();
  }
  return profile;
}

function renderLearned(fields) {
  learnedList.innerHTML = "";
  if (!fields.length) {
    learnedList.innerHTML = "<p class='hint'>No learned fields yet. Fill a job application and they will appear here.</p>";
    return;
  }

  for (const field of fields) {
    const row = document.createElement("div");
    row.className = "learned-item";
    row.innerHTML = `
      <input data-role="label" value="" />
      <input data-role="value" value="" />
      <button type="button">Delete</button>
    `;
    row.querySelector('[data-role="label"]').value = field.label;
    row.querySelector('[data-role="value"]').value = field.value;
    row.querySelector('[data-role="label"]').addEventListener("change", async (event) => {
      await JobAutofill.Storage.updateLearnedField(field.id, {
        label: event.target.value,
        normalizedLabel: JobAutofill.FieldDetect.normalizeText(event.target.value),
      });
    });
    row.querySelector('[data-role="value"]').addEventListener("change", async (event) => {
      await JobAutofill.Storage.updateLearnedField(field.id, { value: event.target.value });
    });
    row.querySelector("button").addEventListener("click", async () => {
      await JobAutofill.Storage.deleteLearnedField(field.id);
      await refresh();
    });
    learnedList.appendChild(row);
  }
}

async function refresh() {
  const kb = await JobAutofill.Storage.getKB();
  fillProfileForm(kb.profile);
  renderLearned(kb.learnedFields);
}

profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await JobAutofill.Storage.updateProfile(readProfileForm());
  profileStatus.textContent = "Profile saved.";
});

cvFile.addEventListener("change", async () => {
  const file = cvFile.files && cvFile.files[0];
  if (!file) return;
  cvStatus.textContent = "Reading CV…";
  try {
    const buffer = await file.arrayBuffer();
    const text = await JobAutofill.CvParse.extractPdfText(buffer);
    const parsed = JobAutofill.CvParse.parseCvText(text);
    fillProfileForm({ ...readProfileForm(), ...parsed });
    cvStatus.textContent = "Review the extracted fields, then click Save profile.";
  } catch (error) {
    cvStatus.textContent = "Could not read that PDF. You can still type the profile fields yourself.";
  }
});

exportBtn.addEventListener("click", async () => {
  const data = await JobAutofill.Storage.exportKB();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "job-autofill-knowledge-base.json";
  link.click();
  URL.revokeObjectURL(url);
  ioStatus.textContent = "Knowledge base exported.";
});

importFile.addEventListener("change", async () => {
  const file = importFile.files && importFile.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    await JobAutofill.Storage.importKB(data);
    await refresh();
    ioStatus.textContent = "Knowledge base imported.";
  } catch (_error) {
    ioStatus.textContent = "That file is not a valid knowledge base export.";
  }
});

refresh();
