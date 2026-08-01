export type ReportStatus = "success" | "warning" | "failure";
export type ReportSeverity = "low" | "medium" | "high" | "critical";

export type ReportError = {
  code?: string | null;
  message: string;
  count?: number | null;
  stackTrace?: string | null;
  details?: Record<string, unknown>;
};

export type ReportWarning = {
  code?: string | null;
  message: string;
  count?: number | null;
  details?: Record<string, unknown>;
};

export type ReportArtifact = {
  name: string;
  type: string;
  url: string;
  metadata?: Record<string, unknown>;
};

export type ReportInput = {
  status: ReportStatus;
  message: string;
  schemaVersion?: 1;
  externalRunId?: string;
  idempotencyKey?: string;
  severity?: ReportSeverity;
  summary?: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number | null;
  metrics?:
    | Record<string, number | string | boolean | null>
    | Array<{
        name: string;
        numericValue?: number | null;
        textValue?: string | null;
        unit?: string | null;
      }>;
  errors?: ReportError[];
  warnings?: ReportWarning[];
  artifacts?: ReportArtifact[];
  payload?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  source?: Record<string, unknown> | null;
  git?: Record<string, unknown> | null;
};

export type StatusReportInput = Omit<ReportInput, "status">;

export type ReportResult = {
  runId: string;
  duplicate: boolean;
  status?: ReportStatus;
  receivedAt?: string;
  automation?: string;
  environment?: string;
  health?: string;
  nextExpectedAt?: string | null;
  missingAt?: string | null;
};

export type AutoMonClientOptions = {
  apiKey: string;
  /** Defaults to https://api.automon.local or http://localhost:4000 in examples. */
  baseUrl?: string;
  /** Request timeout in milliseconds. Default 30_000. */
  timeoutMs?: number;
  /** Max attempts including the first try. Default 3. */
  maxAttempts?: number;
  /** Optional fetch implementation for tests. */
  fetch?: typeof fetch;
  /** Override User-Agent. */
  userAgent?: string;
};
