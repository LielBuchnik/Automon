import { formatInterval as domainFormatInterval } from "@automon/domain/validation";

export function formatInterval(seconds: number): string {
  return domainFormatInterval(seconds);
}

export function formatSchedule(intervalSeconds: number, gracePeriodSeconds: number): string {
  return `Every ${formatInterval(intervalSeconds)}, ${formatInterval(gracePeriodSeconds)} grace`;
}

export function formatCategory(category: string): string {
  return category
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
