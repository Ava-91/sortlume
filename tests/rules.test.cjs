const test = require("node:test");
const assert = require("node:assert/strict");
const {
  findRuleForExtension,
  normalizeExtension,
  validateOrganizingRules,
} = require("../.test-dist/lib/rules.js");

const validRules = [
  { name: "Documents", extensions: ["pdf", ".docx"], priority: 10 },
  { name: "Images", extensions: ["jpg", "png"], priority: 20 },
];

test("normalizes extensions with optional leading dots and mixed case", () => {
  assert.equal(normalizeExtension(".PDF"), "pdf");
  assert.equal(normalizeExtension(" docx "), "docx");
});

test("matches a file extension case-insensitively", () => {
  assert.equal(findRuleForExtension("PDF", validRules)?.name, "Documents");
  assert.equal(findRuleForExtension("unknown", validRules), undefined);
});

test("accepts distinct valid categories", () => {
  assert.deepEqual(validateOrganizingRules(validRules), []);
});

test("rejects duplicate extensions across categories", () => {
  const rules = [
    { name: "Documents", extensions: ["pdf"], priority: 10 },
    { name: "School", extensions: [".PDF"], priority: 20 },
  ];
  assert.match(validateOrganizingRules(rules).join(" "), /assigned to both/);
});

test("rejects duplicate category names regardless of case", () => {
  const rules = [
    { name: "Documents", extensions: ["pdf"], priority: 10 },
    { name: "documents", extensions: ["docx"], priority: 20 },
  ];
  assert.match(validateOrganizingRules(rules).join(" "), /Duplicate category name/);
});

test("rejects unsafe names, reserved Other folder, invalid extensions and priorities", () => {
  assert.ok(validateOrganizingRules([{ name: "../outside", extensions: ["pdf"], priority: 0 }]).length);
  assert.ok(validateOrganizingRules([{ name: "Other", extensions: ["pdf"], priority: 0 }]).length);
  assert.ok(validateOrganizingRules([{ name: "CON", extensions: ["pdf"], priority: 0 }]).length);
  assert.ok(validateOrganizingRules([]).length);
  assert.ok(validateOrganizingRules(Array.from({ length: 41 }, (_, index) => ({ name: "Folder" + index, extensions: ["ext" + index], priority: index }))).length);
  assert.ok(validateOrganizingRules([{ name: "Documents", extensions: ["bad extension"], priority: 0 }]).length);
  assert.ok(validateOrganizingRules([{ name: "Documents", extensions: ["pdf"], priority: 1001 }]).length);
});
