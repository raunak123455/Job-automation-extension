const assert = require("assert");
const Matcher = require("../lib/matcher.js");
const CvParse = require("../lib/cv-parse.js");

function test(name, fn) {
  try {
    fn();
    console.log("ok  " + name);
  } catch (error) {
    console.error("fail  " + name);
    throw error;
  }
}

test("maps given name to firstName", () => {
  assert.strictEqual(Matcher.canonicalKey("Given name"), "firstName");
});

test("maps first name without treating it as full name", () => {
  assert.strictEqual(Matcher.canonicalKey("First name"), "firstName");
});

test("maps email address", () => {
  assert.strictEqual(Matcher.canonicalKey("Email address"), "email");
});

test("maps mobile number to phone", () => {
  assert.strictEqual(Matcher.canonicalKey("Mobile number"), "phone");
});

test("maps LinkedIn profile after camelCase splitting", () => {
  assert.strictEqual(Matcher.canonicalKey("LinkedIn profile"), "linkedin");
});

test("fills profile values for synonym labels", () => {
  const match = Matcher.matchField(
    { label: "Given name", sensitive: false, search: false },
    {
      profile: { firstName: "Ada", lastName: "Lovelace", fullName: "Ada Lovelace" },
      learnedFields: [],
    }
  );
  assert.strictEqual(match.value, "Ada");
  assert.strictEqual(match.source, "profile");
});

test("reuses learned answers for similar questions", () => {
  const match = Matcher.matchField(
    { label: "Why do you want this role?", sensitive: false, search: false },
    {
      profile: {},
      learnedFields: [
        {
          id: "1",
          label: "Why do you want this role?",
          normalizedLabel: "why do you want this role",
          aliases: [],
          value: "I like building useful tools.",
        },
      ],
    }
  );
  assert.strictEqual(match.value, "I like building useful tools.");
});

test("does not match sensitive fields", () => {
  const match = Matcher.matchField(
    { label: "Password", sensitive: true, search: false },
    { profile: { firstName: "Ada" }, learnedFields: [] }
  );
  assert.strictEqual(match, null);
});

test("parses basic CV text", () => {
  const parsed = CvParse.parseCvText(`Ada Lovelace
London, UK  ada@example.com  5551234567
linkedin.com/in/ada
github.com/ada

Profile summary
Mathematician and writer.

Skills
Analytical engines, notes

Work Experience
Built early programs.

Education
Home study
`);
  assert.strictEqual(parsed.firstName, "Ada");
  assert.strictEqual(parsed.lastName, "Lovelace");
  assert.strictEqual(parsed.email, "ada@example.com");
  assert.ok(parsed.linkedin.includes("linkedin.com/in/ada"));
  assert.ok(parsed.github.includes("github.com/ada"));
  assert.strictEqual(parsed.location, "London, UK");
  assert.ok(parsed.summary.includes("Mathematician"));
  assert.strictEqual(parsed.portfolio, "");
});

test("does not treat React.js as a portfolio URL", () => {
  const parsed = CvParse.parseCvText(`Ada Lovelace
Noida , UP  5551234567 ada@example.com
Profile summary
Built a React.js frontend.
Skills
Languages: JavaScript, TypeScript
`);
  assert.strictEqual(parsed.portfolio, "");
  assert.strictEqual(parsed.location, "Noida, UP");
  assert.ok(parsed.summary.includes("React.js"));
});

test("repairs PDF ligature splits in CV headings", () => {
  const parsed = CvParse.parseCvText(`Ada Lovelace
London, UK ada@example.com
Pro fi le summary
Built useful tools.
Skills
Math
`);
  assert.ok(parsed.summary.includes("Built useful tools"));
});

console.log("all tests passed");
