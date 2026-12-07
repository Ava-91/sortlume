import type { OrganizingRule } from "../types";

export function normalizeExtension(extension: string): string {
  return extension.trim().replace(/^\\./, "").toLowerCase();
}

export function findRuleForExtension(extension: string, rules: OrganizingRule[]): OrganizingRule | undefined {
  const normalized = normalizeExtension(extension);
  return rules.find(rule => rule.extensions.some(value => normalizeExtension(value) === normalized));
}

export function validateOrganizingRules(rules: OrganizingRule[]): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  const extensions = new Map<string, string>();

  for (const rule of rules) {
    const name = rule.name.trim();
    if (!name || name !== rule.name || name.length > 32 || !/^[a-zA-Z0-9 _-]+$/.test(name) || name.toLowerCase() === "other") {
      errors.push("Invalid folder name: " + (rule.name || "Untitled"));
    }
    if (names.has(name.toLowerCase())) errors.push("Duplicate category name: " + name);
    names.add(name.toLowerCase());

    if (!Number.isInteger(rule.priority) || rule.priority < 0 || rule.priority > 1000) {
      errors.push("Priority for " + name + " must be 0–1000.");
    }
    if (!rule.extensions.length) errors.push(name + " needs at least one extension.");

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
