import {
  AutoMonAuthError,
  AutoMonError,
  AutoMonNetworkError,
  AutoMonValidationError,
} from "./errors.js";
import type {
  AutoMonClientOptions,
  ReportInput,
  ReportResult,
  StatusReportInput,
} from "./types.js";
import { DEFAULT_USER_AGENT } from "./version.js";

const DEFAULT_BASE_URL = "http://localhost:4000";

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || (status >= 500 && status <= 599);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "error" in body) {
    const value = (body as { error?: unknown }).error;
    if (typeof value === "string" && value.trim()) return value;
  }
  if (body && typeof body === "object" && "message" in body) {
    const value = (body as { message?: unknown }).message;
    if (typeof value === "string" && value.trim()) return value;
  }
  return fallback;
}

export class AutoMon {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxAttempts: number;
  private readonly fetchImpl: typeof fetch;
  private readonly userAgent: string;

  constructor(options: AutoMonClientOptions) {
    if (!options.apiKey?.trim()) {
      throw new AutoMonAuthError("apiKey is required");
    }
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 3);
    this.fetchImpl = options.fetch ?? fetch;
    this.userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  }

  async report(input: ReportInput): Promise<ReportResult> {
    if (!input?.status || !input?.message?.trim()) {
      throw new AutoMonValidationError("status and message are required");
    }

    const url = `${this.baseUrl}/api/v1/reports`;
    let lastError: unknown;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.fetchImpl(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
            "User-Agent": this.userAgent,
          },
          body: JSON.stringify({ schemaVersion: 1, ...input }),
          signal: controller.signal,
        });

        const text = await response.text();
        let body: unknown = null;
        if (text) {
          try {
            body = JSON.parse(text) as unknown;
          } catch {
            body = text;
          }
        }

        if (response.status === 401) {
          throw new AutoMonAuthError(extractErrorMessage(body, "Invalid API key"), {
            status: 401,
            body,
          });
        }
        if (response.status === 400 || response.status === 422) {
          throw new AutoMonValidationError(extractErrorMessage(body, "Invalid report payload"), {
            status: response.status,
            body,
          });
        }
        if (!response.ok) {
          if (isRetryableStatus(response.status) && attempt < this.maxAttempts) {
            await sleep(Math.min(1000 * 2 ** (attempt - 1), 8000));
            continue;
          }
          throw new AutoMonError(extractErrorMessage(body, `HTTP ${response.status}`), {
            status: response.status,
            body,
          });
        }

        const payload = body as { data?: ReportResult };
        if (!payload?.data?.runId) {
          throw new AutoMonError("Unexpected report response shape", {
            status: response.status,
            body,
          });
        }
        return payload.data;
      } catch (error) {
        lastError = error;
        if (
          error instanceof AutoMonAuthError ||
          error instanceof AutoMonValidationError ||
          error instanceof AutoMonError
        ) {
          throw error;
        }
        const timeout = error instanceof Error && error.name === "AbortError";
        if (attempt < this.maxAttempts) {
          await sleep(Math.min(1000 * 2 ** (attempt - 1), 8000));
          continue;
        }
        throw new AutoMonNetworkError(timeout ? "Request timed out" : "Network request failed", {
          cause: error,
        });
      } finally {
        clearTimeout(timer);
      }
    }

    throw new AutoMonNetworkError("Request failed after retries", { cause: lastError });
  }

  success(input: StatusReportInput): Promise<ReportResult> {
    return this.report({ ...input, status: "success" });
  }

  warning(input: StatusReportInput): Promise<ReportResult> {
    return this.report({ ...input, status: "warning" });
  }

  failure(input: StatusReportInput): Promise<ReportResult> {
    return this.report({ ...input, status: "failure" });
  }

  /**
   * Run work and report success/failure. Reporting failures never hide the original exception.
   */
  async run<T>(
    options: { externalRunId?: string; message?: string; metadata?: Record<string, unknown> },
    work: () => Promise<T> | T,
  ): Promise<T> {
    const startedAt = new Date().toISOString();
    try {
      const result = await work();
      try {
        await this.success({
          externalRunId: options.externalRunId,
          message: options.message ?? "Completed successfully",
          startedAt,
          finishedAt: new Date().toISOString(),
          metadata: options.metadata,
          payload:
            result && typeof result === "object" ? (result as Record<string, unknown>) : { result },
        });
      } catch (reportError) {
        // Swallow reporting errors so the application result still returns.
        if (typeof process !== "undefined" && process.emitWarning) {
          process.emitWarning(
            reportError instanceof Error ? reportError.message : "AutoMon report failed",
            "AutoMonReportWarning",
          );
        }
      }
      return result;
    } catch (error) {
      try {
        await this.failure({
          externalRunId: options.externalRunId,
          message:
            options.message ?? (error instanceof Error ? error.message : "Automation failed"),
          startedAt,
          finishedAt: new Date().toISOString(),
          severity: "high",
          metadata: options.metadata,
          errors: [
            {
              message: error instanceof Error ? error.message : "Unknown error",
              stackTrace: error instanceof Error ? (error.stack ?? null) : null,
            },
          ],
        });
      } catch {
        // Never hide the original application exception.
      }
      throw error;
    }
  }
}
