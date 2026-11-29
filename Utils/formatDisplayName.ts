/** Normalize a user-facing name without changing the API's stored value. */
export function formatDisplayName(value?: string | null): string {
  return (value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map(word => word.charAt(0).toLocaleUpperCase() + word.slice(1))
    .join(' ');
}

export function formatUserDisplayName(
  firstName?: string | null,
  lastName?: string | null,
): string {
  return formatDisplayName([firstName, lastName].filter(Boolean).join(' '));
}
