(function (root) {
  const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,6}/;
  const LINKEDIN_RE = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/[^\s)]+/i;
  const GITHUB_RE = /(?:https?:\/\/)?(?:www\.)?github\.com\/[^\s)]+/i;
  const URL_RE =
    /(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)+(?:com|in|dev|io|me|net|org|app|co|ai)(?:\/[^\s)]*)?/gi;

  function clean(text) {
    return String(text || "")
      .replace(/\uFB01/g, "fi")
      .replace(/\uFB02/g, "fl")
      .replace(/ﬁ/g, "fi")
      .replace(/ﬂ/g, "fl")
      .replace(/\r/g, "\n")
      .replace(/[ \t]+/g, " ")
      .replace(/ ffi /g, "ffi")
      .replace(/ ffl /g, "ffl")
      .replace(/ fi /g, "fi")
      .replace(/ fl /g, "fl")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function compactHeading(line) {
    return String(line || "")
      .toLowerCase()
      .replace(/[^a-z]/g, "");
  }

  function firstMatch(text, regex) {
    const match = String(text || "").match(regex);
    return match ? match[0].replace(/[.,;]+$/, "") : "";
  }

  function withProtocol(url) {
    if (!url) return "";
    return /^https?:\/\//i.test(url) ? url : "https://" + url;
  }

  function sectionAfter(text, headings) {
    const lines = text.split("\n").map((line) => line.trim());
    const headingSet = headings.map((heading) => compactHeading(heading));
    const stopHeadings = [
      "experience",
      "work experience",
      "education",
      "skills",
      "projects",
      "profile summary",
      "summary",
      "certifications",
    ].map(compactHeading);
    let start = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (headingSet.includes(compactHeading(lines[i]))) {
        start = i + 1;
        break;
      }
    }
    if (start < 0) return "";
    const collected = [];
    for (let i = start; i < lines.length; i += 1) {
      const line = lines[i];
      const compact = compactHeading(line);
      if (stopHeadings.includes(compact) && !headingSet.includes(compact)) {
        break;
      }
      if (line) collected.push(line);
    }
    return collected.join("\n").trim();
  }

  function guessName(text) {
    const lines = text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    for (const line of lines.slice(0, 6)) {
      if (EMAIL_RE.test(line) || PHONE_RE.test(line) || /https?:/i.test(line)) continue;
      if (line.split(" ").length <= 5 && /^[A-Za-z][A-Za-z .'-]+$/.test(line)) {
        return line.replace(/\s+/g, " ");
      }
    }
    return "";
  }

  function guessLocation(text) {
    const lines = text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 8);

    for (const line of lines) {
      const beforeContact = line.split(PHONE_RE)[0].split(EMAIL_RE)[0].trim();
      const candidate = beforeContact.replace(/\s+,/g, ",").replace(/,([^\s])/g, ", $1");
      if (
        candidate &&
        candidate.length <= 40 &&
        !candidate.includes(":") &&
        /^[A-Za-z .'-]+,\s*[A-Za-z .'-]+$/.test(candidate)
      ) {
        return candidate;
      }
    }
    return "";
  }

  function parseCvText(rawText) {
    const text = clean(rawText);
    const fullName = guessName(text);
    const nameParts = fullName.split(" ").filter(Boolean);
    const email = firstMatch(text, EMAIL_RE);
    const phoneMatch = text.match(PHONE_RE);
    const phone = phoneMatch ? phoneMatch[0].trim() : "";
    const linkedin = withProtocol(firstMatch(text, LINKEDIN_RE));
    const github = withProtocol(firstMatch(text, GITHUB_RE));

    let portfolio = "";
    const urls = text.match(new RegExp(URL_RE, "gi")) || [];
    for (const url of urls) {
      if (/linkedin\.com|github\.com/i.test(url)) continue;
      if (email && email.toLowerCase().includes(url.toLowerCase())) continue;
      portfolio = withProtocol(url.replace(/[.,;]+$/, ""));
      break;
    }

    return {
      firstName: nameParts[0] || "",
      lastName: nameParts.length > 1 ? nameParts[nameParts.length - 1] : "",
      fullName,
      email,
      phone,
      location: guessLocation(text),
      linkedin,
      github,
      portfolio,
      summary: sectionAfter(text, ["profile summary", "summary", "about"]),
      skills: sectionAfter(text, ["skills", "technical skills"]),
      experience: sectionAfter(text, ["work experience", "experience", "employment"]),
      education: sectionAfter(text, ["education"]),
    };
  }

  async function extractPdfText(arrayBuffer) {
    if (!root.pdfjsLib) {
      throw new Error("PDF parser is not loaded.");
    }
    const loadingTask = root.pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const lines = [];
      let current = [];
      let lastY = null;
      for (const item of content.items) {
        const text = item.str || "";
        if (!text) continue;
        const y = item.transform ? item.transform[5] : 0;
        if (lastY !== null && Math.abs(y - lastY) > 2) {
          lines.push(current.join(" ").trim());
          current = [];
        }
        current.push(text);
        lastY = y;
      }
      if (current.length) lines.push(current.join(" ").trim());
      pages.push(lines.filter(Boolean).join("\n"));
    }
    return pages.join("\n");
  }

  root.JobAutofill = root.JobAutofill || {};
  root.JobAutofill.CvParse = {
    parseCvText,
    extractPdfText,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.JobAutofill.CvParse;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
