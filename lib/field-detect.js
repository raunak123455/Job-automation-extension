(function (root) {
  const ATS_HOST_PARTS = [
    "greenhouse.io",
    "lever.co",
    "myworkdayjobs.com",
    "workday.com",
    "linkedin.com",
    "indeed.com",
    "naukri.com",
    "ashbyhq.com",
    "smartrecruiters.com",
    "icims.com",
    "taleo.net",
    "jobvite.com",
    "wellfound.com",
    "angel.co",
    "internshala.com",
    "glassdoor.com",
    "foundit.in",
    "monster.com",
    "ziprecruiter.com",
    "workable.com",
    "recruitee.com",
    "bamboohr.com",
  ];

  const JOB_KEYWORDS = [
    "job application",
    "apply now",
    "application form",
    "cover letter",
    "resume",
    "curriculum vitae",
    "work experience",
    "notice period",
    "why do you want",
  ];

  const SENSITIVE_PATTERNS = [
    /\bpassword\b/,
    /\bpasswd\b/,
    /\botp\b/,
    /\bone time\b/,
    /\bcvv\b/,
    /\bcvc\b/,
    /\bcredit card\b/,
    /\bcard number\b/,
    /\bssn\b/,
    /\bsocial security\b/,
    /\baadhaar\b/,
    /\baadhar\b/,
    /\bpan number\b/,
    /\bpin\b/,
    /\bsecret\b/,
    /\bcaptcha\b/,
  ];

  const SKIP_INPUT_TYPES = new Set([
    "hidden",
    "submit",
    "button",
    "reset",
    "image",
    "file",
    "password",
    "search",
  ]);

  function normalizeText(text) {
    return String(text || "")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/[^a-z0-9+.# ]+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/\blinked in\b/g, "linkedin")
      .replace(/\bgit hub\b/g, "github")
      .trim();
  }

  function isVisible(el) {
    if (!el || el.disabled) return false;
    if (el.type && SKIP_INPUT_TYPES.has(String(el.type).toLowerCase())) return false;
    const style = el.ownerDocument.defaultView.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    return true;
  }

  function textOf(el) {
    return (el && (el.innerText || el.textContent) || "").replace(/\s+/g, " ").trim();
  }

  function labelText(el) {
    if (!el) return "";
    const clone = el.cloneNode(true);
    clone.querySelectorAll("input, textarea, select, button, script, style").forEach((node) => {
      node.remove();
    });
    return textOf(clone);
  }

  function labelFromLabelElement(doc, el) {
    if (el.id) {
      const byFor = doc.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (byFor) return labelText(byFor);
    }
    const wrapping = el.closest("label");
    if (wrapping) return labelText(wrapping);
    return "";
  }

  function nearbyText(el) {
    const parent = el.parentElement;
    if (!parent) return "";
    const clone = parent.cloneNode(true);
    clone.querySelectorAll("input, textarea, select, button, script, style").forEach((node) => {
      node.remove();
    });
    const text = textOf(clone);
    return text.length <= 80 ? text : "";
  }

  function resolveLabel(el) {
    const doc = el.ownerDocument;
    const candidates = [
      labelFromLabelElement(doc, el),
      el.getAttribute("aria-label"),
      el.getAttribute("placeholder"),
      el.getAttribute("name"),
      el.id,
      nearbyText(el),
    ];
    for (const candidate of candidates) {
      const cleaned = String(candidate || "").replace(/\s+/g, " ").trim();
      if (cleaned) return cleaned;
    }
    return "";
  }

  function groupLabel(elements) {
    const first = elements[0];
    const fieldset = first.closest("fieldset");
    if (fieldset) {
      const legend = fieldset.querySelector("legend");
      if (legend && textOf(legend)) return textOf(legend);
    }
    const labelledBy = first.getAttribute("aria-labelledby");
    if (labelledBy) {
      const labelEl = first.ownerDocument.getElementById(labelledBy);
      if (labelEl) return textOf(labelEl);
    }
    return resolveLabel(first) || first.name || "";
  }

  function isSensitiveField(el, label) {
    const type = String(el.type || "").toLowerCase();
    if (type === "password") return true;
    const autocomplete = String(el.getAttribute("autocomplete") || "").toLowerCase();
    if (autocomplete.includes("password") || autocomplete.startsWith("cc-")) return true;
    const haystack = normalizeText(
      [label, el.name, el.id, el.getAttribute("placeholder"), autocomplete].join(" ")
    );
    return SENSITIVE_PATTERNS.some((pattern) => pattern.test(haystack));
  }

  function isSearchField(el, label) {
    const type = String(el.type || "").toLowerCase();
    if (type === "search") return true;
    if (el.getAttribute("role") === "searchbox") return true;
    const haystack = normalizeText([label, el.name, el.id].join(" "));
    return haystack === "q" || haystack === "search" || haystack === "query";
  }

  function fieldValue(field) {
    if (field.kind === "radio") {
      const checked = field.elements.find((el) => el.checked);
      if (!checked) return "";
      return resolveLabel(checked) || checked.value || "";
    }
    if (field.kind === "checkbox") {
      return field.elements[0].checked ? "yes" : "";
    }
    if (field.kind === "select") {
      const el = field.elements[0];
      const option = el.options[el.selectedIndex];
      if (!option || !el.value) return "";
      return (option.text || option.value || "").trim();
    }
    return String(field.elements[0].value || "").trim();
  }

  function isEmpty(field) {
    return !fieldValue(field);
  }

  function collectFields(doc) {
    const documentRef = doc || document;
    const fields = [];
    const seenRadios = new Set();
    const nodes = documentRef.querySelectorAll("input, textarea, select");

    nodes.forEach((el) => {
      const tag = el.tagName.toLowerCase();
      const type = String(el.type || (tag === "textarea" ? "textarea" : tag)).toLowerCase();

      if (tag === "input" && type === "radio") {
        const name = el.name || el.id;
        if (!name || seenRadios.has(name) || !isVisible(el)) return;
        seenRadios.add(name);
        const elements = Array.from(
          documentRef.querySelectorAll(`input[type="radio"][name="${CSS.escape(el.name)}"]`)
        ).filter(isVisible);
        if (!elements.length) return;
        const label = groupLabel(elements);
        fields.push({
          kind: "radio",
          type: "radio",
          label,
          normalizedLabel: normalizeText(label),
          elements,
          sensitive: elements.some((item) => isSensitiveField(item, label)),
          search: false,
        });
        return;
      }

      if (!isVisible(el)) return;

      if (tag === "input" && type === "checkbox") {
        const label = resolveLabel(el);
        fields.push({
          kind: "checkbox",
          type: "checkbox",
          label,
          normalizedLabel: normalizeText(label),
          elements: [el],
          sensitive: isSensitiveField(el, label),
          search: isSearchField(el, label),
        });
        return;
      }

      const label = resolveLabel(el);
      const kind = tag === "select" ? "select" : tag === "textarea" ? "textarea" : "text";
      fields.push({
        kind,
        type,
        label,
        normalizedLabel: normalizeText(label),
        elements: [el],
        sensitive: isSensitiveField(el, label),
        search: isSearchField(el, label),
      });
    });

    return fields.filter((field) => field.label && !field.search);
  }

  function isJobApplicationPage(doc, loc) {
    const documentRef = doc || document;
    const locationRef = loc || documentRef.location;
    const host = String(locationRef.hostname || "").toLowerCase();
    if (ATS_HOST_PARTS.some((part) => host.includes(part))) return true;

    const haystack = normalizeText(
      [
        locationRef.href,
        documentRef.title,
        documentRef.querySelector("h1") && textOf(documentRef.querySelector("h1")),
        documentRef.body && textOf(documentRef.body).slice(0, 2500),
      ].join(" ")
    );
    return JOB_KEYWORDS.some((keyword) => haystack.includes(keyword));
  }

  root.JobAutofill = root.JobAutofill || {};
  root.JobAutofill.FieldDetect = {
    ATS_HOST_PARTS,
    JOB_KEYWORDS,
    normalizeText,
    resolveLabel,
    collectFields,
    fieldValue,
    isEmpty,
    isSensitiveField,
    isJobApplicationPage,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.JobAutofill.FieldDetect;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
