const SENSITIVE_KEY =
  /^(password|passwd|secret|token|api[_-]?key|authorization|auth|private[_-]?key|access[_-]?key|refresh[_-]?token|client[_-]?secret|bearer)$/i;

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

/** Deep-clone and redact sensitive keys for display. Never mutates the original. */
export function redactSensitiveData(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item));
  }
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      result[key] = isSensitiveKey(key) ? "[REDACTED]" : redactSensitiveData(child);
    }
    return result;
  }
  return value;
}
