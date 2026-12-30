(function (root) {
  const STORAGE_KEY = "jobAutofillKB";

  const PROFILE_FIELDS = [
    "firstName",
    "lastName",
    "fullName",
    "email",
    "phone",
    "location",
    "linkedin",
    "github",
    "portfolio",
    "summary",
    "skills",
    "experience",
    "education",
  ];

  const PROFILE_LABELS = {
    firstName: "First name",
    lastName: "Last name",
    fullName: "Full name",
    email: "Email",
    phone: "Phone",
    location: "Location",
    linkedin: "LinkedIn",
    github: "GitHub",
    portfolio: "Portfolio",
    summary: "Summary",
    skills: "Skills",
    experience: "Experience",
    education: "Education",
  };

  function emptyProfile() {
    const profile = {};
    for (const key of PROFILE_FIELDS) profile[key] = "";
    return profile;
  }

  function defaultKB() {
    return {
      version: 1,
      profile: emptyProfile(),
      learnedFields: [],
    };
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalizeKB(raw) {
    const kb = defaultKB();
    if (!raw || typeof raw !== "object") return kb;
    kb.profile = { ...emptyProfile(), ...(raw.profile || {}) };
    for (const key of PROFILE_FIELDS) {
      kb.profile[key] = String(kb.profile[key] || "");
    }
    kb.learnedFields = Array.isArray(raw.learnedFields)
      ? raw.learnedFields
          .filter((field) => field && field.label && field.value)
          .map((field) => ({
            id: String(field.id || createId()),
            label: String(field.label),
            normalizedLabel: String(field.normalizedLabel || ""),
            aliases: Array.isArray(field.aliases) ? field.aliases.map(String) : [],
            value: String(field.value),
            fieldType: String(field.fieldType || "text"),
            lastUsed: Number(field.lastUsed) || Date.now(),
            useCount: Number(field.useCount) || 1,
            source: ["cv", "learned", "manual"].includes(field.source)
              ? field.source
              : "learned",
          }))
      : [];
    return kb;
  }

  function createId() {
    return "f_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function storageAvailable() {
    return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  }

  async function getKB() {
    if (!storageAvailable()) return defaultKB();
    const result = await chrome.storage.local.get(STORAGE_KEY);
    return normalizeKB(result[STORAGE_KEY]);
  }

  async function saveKB(kb) {
    const normalized = normalizeKB(kb);
    if (storageAvailable()) {
      await chrome.storage.local.set({ [STORAGE_KEY]: normalized });
    }
    return normalized;
  }

  async function ensureDefaults() {
    const kb = await getKB();
    return saveKB(kb);
  }

  async function updateProfile(partial) {
    const kb = await getKB();
    kb.profile = { ...kb.profile, ...partial };
    for (const key of PROFILE_FIELDS) {
      kb.profile[key] = String(kb.profile[key] || "").trim();
    }
    if (!kb.profile.fullName) {
      kb.profile.fullName = [kb.profile.firstName, kb.profile.lastName]
        .filter(Boolean)
        .join(" ");
    }
    return saveKB(kb);
  }

  async function upsertLearnedField(entry) {
    const kb = await getKB();
    const normalizedLabel = String(entry.normalizedLabel || "").trim();
    const value = String(entry.value || "").trim();
    if (!normalizedLabel || !value) return kb;

    const existing = kb.learnedFields.find(
      (field) => field.normalizedLabel === normalizedLabel
    );
    if (existing) {
      existing.value = value;
      existing.label = entry.label || existing.label;
      existing.fieldType = entry.fieldType || existing.fieldType;
      existing.lastUsed = Date.now();
      existing.useCount = (existing.useCount || 1) + 1;
      if (entry.source === "manual") existing.source = "manual";
      if (entry.alias && !existing.aliases.includes(entry.alias)) {
        existing.aliases.push(entry.alias);
      }
    } else {
      kb.learnedFields.push({
        id: createId(),
        label: String(entry.label || normalizedLabel),
        normalizedLabel,
        aliases: entry.alias ? [entry.alias] : [],
        value,
        fieldType: String(entry.fieldType || "text"),
        lastUsed: Date.now(),
        useCount: 1,
        source: entry.source || "learned",
      });
    }
    kb.learnedFields.sort((a, b) => b.lastUsed - a.lastUsed);
    return saveKB(kb);
  }

  async function updateLearnedField(id, patch) {
    const kb = await getKB();
    const field = kb.learnedFields.find((item) => item.id === id);
    if (!field) return kb;
    if (patch.label != null) field.label = String(patch.label);
    if (patch.value != null) field.value = String(patch.value);
    if (patch.normalizedLabel != null) {
      field.normalizedLabel = String(patch.normalizedLabel);
    }
    field.source = "manual";
    field.lastUsed = Date.now();
    return saveKB(kb);
  }

  async function deleteLearnedField(id) {
    const kb = await getKB();
    kb.learnedFields = kb.learnedFields.filter((field) => field.id !== id);
    return saveKB(kb);
  }

  async function exportKB() {
    return clone(await getKB());
  }

  async function importKB(data) {
    return saveKB(normalizeKB(data));
  }

  async function getStats() {
    const kb = await getKB();
    const profileCount = PROFILE_FIELDS.filter((key) => kb.profile[key]).length;
    return {
      profileCount,
      learnedCount: kb.learnedFields.length,
      total: profileCount + kb.learnedFields.length,
    };
  }

  root.JobAutofill = root.JobAutofill || {};
  root.JobAutofill.Storage = {
    STORAGE_KEY,
    PROFILE_FIELDS,
    PROFILE_LABELS,
    emptyProfile,
    defaultKB,
    getKB,
    saveKB,
    ensureDefaults,
    updateProfile,
    upsertLearnedField,
    updateLearnedField,
    deleteLearnedField,
    exportKB,
    importKB,
    getStats,
    createId,
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
