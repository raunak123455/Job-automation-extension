(function () {
  const FieldDetect = globalThis.JobAutofill && globalThis.JobAutofill.FieldDetect;
  const Matcher = globalThis.JobAutofill && globalThis.JobAutofill.Matcher;
  const Storage = globalThis.JobAutofill && globalThis.JobAutofill.Storage;
  if (!FieldDetect || !Matcher || !Storage) return;

  let filling = false;
  let learnTimer = null;
  const pendingLearn = new Map();

  function nativeSetValue(el, value) {
    const tag = el.tagName.toLowerCase();
    const proto =
      tag === "textarea"
        ? HTMLTextAreaElement.prototype
        : tag === "select"
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor && descriptor.set) descriptor.set.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function markFilled(el) {
    el.classList.add("job-autofill-filled");
    setTimeout(() => el.classList.remove("job-autofill-filled"), 1800);
  }

  function fillSelect(el, value) {
    const wanted = Matcher.normalize(value);
    const options = Array.from(el.options);
    const match =
      options.find((option) => Matcher.normalize(option.text) === wanted) ||
      options.find((option) => Matcher.normalize(option.value) === wanted) ||
      options.find((option) => Matcher.normalize(option.text).includes(wanted)) ||
      options.find((option) => wanted.includes(Matcher.normalize(option.text)) && option.value);
    if (!match) return false;
    nativeSetValue(el, match.value);
    markFilled(el);
    return true;
  }

  function fillRadio(elements, value) {
    const wanted = Matcher.normalize(value);
    const match = elements.find((el) => {
      const label = Matcher.normalize(FieldDetect.resolveLabel(el) || el.value);
      return label === wanted || label.includes(wanted) || wanted.includes(label);
    });
    if (!match) return false;
    match.checked = true;
    match.dispatchEvent(new Event("input", { bubbles: true }));
    match.dispatchEvent(new Event("change", { bubbles: true }));
    markFilled(match);
    return true;
  }

  function fillCheckbox(el, value) {
    const wanted = Matcher.normalize(value);
    const shouldCheck = ["yes", "true", "on", "1", "checked"].includes(wanted);
    if (!shouldCheck) return false;
    el.checked = true;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    markFilled(el);
    return true;
  }

  function applyValue(field, value) {
    if (!value) return false;
    if (field.kind === "select") return fillSelect(field.elements[0], value);
    if (field.kind === "radio") return fillRadio(field.elements, value);
    if (field.kind === "checkbox") return fillCheckbox(field.elements[0], value);
    nativeSetValue(field.elements[0], value);
    markFilled(field.elements[0]);
    return true;
  }

  async function fillPage() {
    const kb = await Storage.getKB();
    const fields = FieldDetect.collectFields(document);
    const result = { filled: 0, skippedFilled: 0, skippedNoMatch: 0, skippedSensitive: 0 };

    filling = true;
    try {
      for (const field of fields) {
        if (field.sensitive) {
          result.skippedSensitive += 1;
          continue;
        }
        if (!FieldDetect.isEmpty(field)) {
          result.skippedFilled += 1;
          continue;
        }
        const match = Matcher.matchField(field, kb);
        if (!match || !applyValue(field, match.value)) {
          result.skippedNoMatch += 1;
          continue;
        }
        result.filled += 1;
      }
    } finally {
      setTimeout(() => {
        filling = false;
      }, 400);
    }
    return result;
  }

  async function learnField(field) {
    if (!field || field.sensitive || field.search) return false;
    if (!FieldDetect.isJobApplicationPage()) return false;
    const value = FieldDetect.fieldValue(field);
    if (!value || value.length > 8000) return false;

    const key = Matcher.canonicalKey(field.label);
    if (key) {
      const kb = await Storage.getKB();
      if (!kb.profile[key]) {
        await Storage.updateProfile({ [key]: value });
        return true;
      }
      return false;
    }

    await Storage.upsertLearnedField({
      label: field.label,
      normalizedLabel: field.normalizedLabel || Matcher.normalize(field.label),
      value,
      fieldType: field.kind,
      source: "learned",
    });
    return true;
  }

  async function saveFilledFields() {
    const fields = FieldDetect.collectFields(document);
    let learned = 0;
    for (const field of fields) {
      if (FieldDetect.isEmpty(field)) continue;
      const saved = await learnField(field);
      if (saved) learned += 1;
    }
    return { learned, jobPage: FieldDetect.isJobApplicationPage() };
  }

  function queueLearn(target) {
    if (filling) return;
    const fields = FieldDetect.collectFields(document);
    const field = fields.find((item) => item.elements.includes(target) || item.elements[0] === target);
    if (!field) return;
    pendingLearn.set(field.normalizedLabel, field);
    clearTimeout(learnTimer);
    learnTimer = setTimeout(async () => {
      const batch = Array.from(pendingLearn.values());
      pendingLearn.clear();
      for (const item of batch) {
        await learnField(item);
      }
    }, 350);
  }

  document.addEventListener(
    "change",
    (event) => {
      const target = event.target;
      if (!target || !target.matches || !target.matches("input, textarea, select")) return;
      queueLearn(target);
    },
    true
  );

  document.addEventListener(
    "blur",
    (event) => {
      const target = event.target;
      if (!target || !target.matches || !target.matches("input, textarea, select")) return;
      queueLearn(target);
    },
    true
  );

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return;
    if (message.type === "FILL") {
      fillPage().then(sendResponse);
      return true;
    }
    if (message.type === "SAVE") {
      saveFilledFields().then(sendResponse);
      return true;
    }
    if (message.type === "PAGE_INFO") {
      sendResponse({
        jobPage: FieldDetect.isJobApplicationPage(),
        fieldCount: FieldDetect.collectFields(document).length,
      });
    }
  });
})();
