export function SafeJson({ value }: { value: unknown }) {
  const text = JSON.stringify(value, null, 2) ?? "null";
  return (
    <pre className="overflow-x-auto rounded-lg bg-ink-50 p-3 text-xs text-ink-800 whitespace-pre-wrap break-all">
      {text}
    </pre>
  );
}
