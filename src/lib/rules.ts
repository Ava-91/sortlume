import type { OrganizingRule } from "../types";

export function normalizeExtension(extension: string): string {
  return extension.trim().replace(/^\.+/, "").toLowerCase();
}

export function findRuleForExtension(extension: string, rules: OrganizingRule[]): OrganizingRule | undefined {
  const normalized = normalizeExtension(extension);
  return rules.find(rule => rule.extensions.some(value => normalizeExtension(value) === normalized));
}

export function validateOrganizingRules(rules: OrganizingRule[]): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  const extensions = new Map<string, string>();
  const reservedNames = new Set([
    "CON", "PRN", "AUX", "NUL",
    "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
    "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
  ]);

  if (rules.length === 0) errors.push("Keep at least one organizing category.");
  if (rules.length > 40) errors.push("You can create up to 40 organizing categories.");

  for (const rule of rules) {
    const name = rule.name.trim();
    if (!name || name !== rule.name || name.length > 32 || !/^[a-zA-Z0-9 _-]+$/.test(name) || name.toLowerCase() === "other" || reservedNames.has(name.toUpperCase())) {
      errors.push("Invalid folder name: " + (rule.name || "Untitled"));
    }
    if (names.has(name.toLowerCase())) errors.push("Duplicate category name: " + name);
    names.add(name.toLowerCase());

    if (!Number.isInteger(rule.priority) || rule.priority < 0 || rule.priority > 1000) {
      errors.push("Priority for " + name + " must be 0–1000.");
    }
    if (!rule.extensions.length || rule.extensions.length > 80) errors.push(name + " needs between 1 and 80 extensions.");

    for (const raw of rule.extensions) {
      const extension = normalizeExtension(raw);
      if (!/^[a-z0-9]{1,12}$/.test(extension)) errors.push("Invalid extension in " + name + ": " + raw);
      if (extensions.has(extension)) {
        errors.push("." + extension + " is assigned to both " + extensions.get(extension) + " and " + name + ".");
      } else {
        extensions.set(extension, name);
      }
    }
  }

  return [...new Set(errors)];
}
