// The one rule for display names, for signing up and for changing it later.

export const NAME_RULE = "Name must have 2 to 30 characters and no < or >";

/** The name without the spaces around it, or null when it breaks the rule. */
export function cleanDisplayName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length < 2 || name.length > 30 || /[\u0000-\u001f<>]/.test(name) ? null : name;
}
