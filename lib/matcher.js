(function (root) {
  const SYNONYMS = [
    { key: "firstName", phrases: ["first name", "given name", "fname", "forename", "firstname"] },
    { key: "lastName", phrases: ["last name", "surname", "family name", "lname", "lastname"] },
    {
      key: "fullName",
      phrases: ["full name", "your name", "candidate name", "applicant name", "legal name", "name"],
    },
    { key: "email", phrases: ["email address", "e mail", "email", "mail id"] },
    {
      key: "phone",
      phrases: [
        "phone number",
        "mobile number",
        "contact number",
        "telephone",
        "mobile",
        "phone",
        "cell",
      ],
    },
    {
      key: "location",
      phrases: [
        "current location",
        "city state",
        "location",
        "city",
        "address",
        "current city",
      ],
    },
    {
      key: "linkedin",
      phrases: ["linkedin url", "linkedin profile", "linked in profile", "linkedin", "linked in"],
    },
    {
      key: "github",
      phrases: ["github url", "github profile", "git hub profile", "github", "git hub"],
    },
    {
      key: "portfolio",
      phrases: ["portfolio url", "personal website", "portfolio", "website", "personal site"],
    },
    {
      key: "summary",
      phrases: [
        "professional summary",
        "profile summary",
        "cover letter",
        "about me",
        "about yourself",
        "summary",
      ],
    },
    { key: "skills", phrases: ["technical skills", "key skills", "skill set", "skills"] },
    {
      key: "experience",
      phrases: ["work experience", "professional experience", "employment history", "experience"],
    },
    { key: "education", phrases: ["education", "university", "college", "degree", "qualification"] },
  ];

  const STOP_WORDS = new Set(["the", "a", "an", "your", "please", "enter", "of", "to", "for"]);

  function normalize(text) {
    if (root.JobAutofill && root.JobAutofill.FieldDetect) {
      return root.JobAutofill.FieldDetect.normalizeText(text);
    }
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

  function tokens(text) {
    return normalize(text)
      .split(" ")
      .filter((token) => token && !STOP_WORDS.has(token));
  }

  function phraseMatches(label, phrase) {
    if (!label || !phrase) return false;
    if (label === phrase) return true;
    if (phrase.length <= 4) return false;
    return (
      label.startsWith(phrase + " ") ||
      label.endsWith(" " + phrase) ||
      label.includes(" " + phrase + " ")
    );
  }

  function canonicalKey(label) {
    const normalized = normalize(label);
    let best = null;
    for (const entry of SYNONYMS) {
      for (const phrase of entry.phrases) {
        if (phraseMatches(normalized, phrase)) {
          if (!best || phrase.length > best.phrase.length) {
            best = { key: entry.key, phrase };
          }
        }
      }
    }
    return best ? best.key : null;
  }

  function profileValue(profile, key) {
    if (!profile || !key) return "";
    if (profile[key]) return String(profile[key]).trim();
    if (key === "fullName") {
      return [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim();
    }
    if (key === "firstName" && profile.fullName) {
      return String(profile.fullName).trim().split(/\s+/)[0] || "";
    }
    if (key === "lastName" && profile.fullName) {
      const parts = String(profile.fullName).trim().split(/\s+/);
      return parts.length > 1 ? parts[parts.length - 1] : "";
    }
    return "";
  }

  function overlapScore(a, b) {
    const left = tokens(a);
    const right = tokens(b);
    if (!left.length || !right.length) return 0;
    const rightSet = new Set(right);
    const intersection = left.filter((token) => rightSet.has(token)).length;
    return intersection / Math.max(left.length, right.length);
  }

  function findLearnedMatch(label, learnedFields) {
    const normalized = normalize(label);
    if (!normalized || !Array.isArray(learnedFields)) return null;

    let exact = learnedFields.find((field) => field.normalizedLabel === normalized);
    if (exact) return { field: exact, score: 1 };

    exact = learnedFields.find((field) =>
      (field.aliases || []).some((alias) => normalize(alias) === normalized)
    );
    if (exact) return { field: exact, score: 0.98 };

    let best = null;
    for (const field of learnedFields) {
      const score = Math.max(
        overlapScore(normalized, field.normalizedLabel || field.label),
        ...(field.aliases || []).map((alias) => overlapScore(normalized, alias))
      );
      if (score >= 0.6 && (!best || score > best.score)) {
        best = { field, score };
      }
    }
    return best;
  }

  function matchField(field, kb) {
    if (!field || field.sensitive || field.search) return null;
    const label = field.label || field.normalizedLabel;
    const key = canonicalKey(label);
    if (key) {
      const value = profileValue(kb.profile, key);
      if (value) {
        return { value, source: "profile", key, score: 1 };
      }
    }

    const learned = findLearnedMatch(label, kb.learnedFields || []);
    if (learned) {
      return {
        value: learned.field.value,
        source: "learned",
        key: learned.field.id,
        score: learned.score,
      };
    }
    return null;
  }

  root.JobAutofill = root.JobAutofill || {};
  root.JobAutofill.Matcher = {
    SYNONYMS,
    normalize,
    canonicalKey,
    profileValue,
    overlapScore,
    findLearnedMatch,
    matchField,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.JobAutofill.Matcher;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
