/**
 * Healthcare Contract V2 / Schema 2.1.0 Canonical JSON serialization & validation.
 * Handover rules:
 * 1. Object keys in ascending ASCII order at every depth.
 * 2. Arrays in the order given.
 * 3. No extraneous whitespace.
 * 4. Strings & numbers matching ECMAScript JSON.stringify standard.
 * 5. UTF-8 bytes.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalStringify).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify(obj[k])).join(',') + '}';
}

/** Returns true if raw JSON string is formatted canonically (canonical key ordering and compact format). */
export function isCanonicalJson(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw);
    return canonicalStringify(parsed) === raw;
  } catch {
    return false;
  }
}