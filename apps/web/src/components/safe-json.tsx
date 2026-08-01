"use client";

import { useMemo, useState } from "react";
import { redactSensitiveData } from "@automon/domain/ops";
import { Button } from "@/components/ui/button";

export function SafeJson({
  value,
  downloadName = "payload.json",
}: {
  value: unknown;
  downloadName?: string;
}) {
  const [raw, setRaw] = useState(false);
  const [query, setQuery] = useState("");
  const redacted = useMemo(() => redactSensitiveData(value), [value]);
  const text = useMemo(() => JSON.stringify(redacted, null, 2) ?? "null", [redacted]);
  const filtered = useMemo(() => {
    if (!query.trim()) return text;
    return text
      .split("\n")
      .filter((line) => line.toLowerCase().includes(query.toLowerCase()))
      .join("\n");
  }, [text, query]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setRaw((v) => !v)}
          aria-label={raw ? "Show formatted JSON" : "Show raw JSON"}
        >
          {raw ? "Formatted" : "Raw"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void navigator.clipboard.writeText(text)}
          aria-label="Copy JSON"
        >
          Copy JSON
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const blob = new Blob([text], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = downloadName;
            anchor.click();
            URL.revokeObjectURL(url);
          }}
          aria-label="Download JSON"
        >
          Download JSON
        </Button>
        <label className="sr-only" htmlFor="json-key-search">
          Search JSON keys
        </label>
        <input
          id="json-key-search"
          className="h-9 rounded-lg border border-[var(--border)] px-3 text-sm"
          placeholder="Search keys…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <pre
        className="overflow-x-auto rounded-lg bg-ink-50 p-3 text-xs text-ink-800 whitespace-pre-wrap break-all"
        data-testid="safe-json"
      >
        {raw ? text : filtered}
      </pre>
    </div>
  );
}
