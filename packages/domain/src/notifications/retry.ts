/** Classify HTTP/network failures for webhook delivery retries. */
export function isRetryableDeliveryFailure(args: {
  responseStatus?: number | null;
  networkError?: boolean;
  timeout?: boolean;
}): boolean {
  if (args.networkError || args.timeout) return true;
  const status = args.responseStatus;
  if (status == null) return true;
  if (status === 408 || status === 425 || status === 429) return true;
  if (status >= 500 && status <= 599) return true;
  return false;
}

/** Exponential backoff in ms: 30s, 2m, 10m, 30m, 2h (capped). */
export function deliveryBackoffMs(attemptCount: number): number {
  const steps = [30_000, 120_000, 600_000, 1_800_000, 7_200_000];
  const index = Math.min(Math.max(attemptCount - 1, 0), steps.length - 1);
  return steps[index]!;
}

export const MAX_DELIVERY_ATTEMPTS = 8;
