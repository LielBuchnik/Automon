import {
  listAutomationsQuerySchema,
  listIncidentsQuerySchema,
  listMissingQuerySchema,
  listRunsQuerySchema,
  type ListAutomationsQuery,
  type ListIncidentsQuery,
  type ListMissingQuery,
  type ListRunsQuery,
} from "./ops.js";

function setIfPresent(params: URLSearchParams, key: string, value: unknown) {
  if (value === undefined || value === null || value === "") return;
  params.set(key, String(value));
}

export function serializeAutomationsQuery(query: Partial<ListAutomationsQuery>): URLSearchParams {
  const params = new URLSearchParams();
  setIfPresent(params, "q", query.q);
  setIfPresent(params, "environmentId", query.environmentId);
  setIfPresent(params, "category", query.category);
  setIfPresent(params, "tag", query.tag);
  setIfPresent(params, "ownerId", query.ownerId);
  setIfPresent(params, "teamId", query.teamId);
  if (query.enabled !== undefined) params.set("enabled", String(query.enabled));
  setIfPresent(params, "health", query.health);
  setIfPresent(params, "latestStatus", query.latestStatus);
  if (query.activeIncident !== undefined) {
    params.set("activeIncident", String(query.activeIncident));
  }
  setIfPresent(params, "quick", query.quick);
  setIfPresent(params, "reportAgeHours", query.reportAgeHours);
  setIfPresent(params, "sort", query.sort);
  setIfPresent(params, "page", query.page);
  setIfPresent(params, "pageSize", query.pageSize);
  return params;
}

export function parseAutomationsQuery(
  input: URLSearchParams | Record<string, string | undefined>,
): ListAutomationsQuery {
  const raw =
    input instanceof URLSearchParams
      ? Object.fromEntries(input.entries())
      : Object.fromEntries(
          Object.entries(input).filter(([, value]) => value !== undefined) as [string, string][],
        );
  return listAutomationsQuerySchema.parse(raw);
}

export function serializeRunsQuery(query: Partial<ListRunsQuery>): URLSearchParams {
  const params = new URLSearchParams();
  setIfPresent(params, "status", query.status);
  setIfPresent(params, "severity", query.severity);
  setIfPresent(params, "from", query.from);
  setIfPresent(params, "to", query.to);
  setIfPresent(params, "sourceType", query.sourceType);
  if (query.hasErrors !== undefined) params.set("hasErrors", String(query.hasErrors));
  if (query.hasWarnings !== undefined) params.set("hasWarnings", String(query.hasWarnings));
  setIfPresent(params, "externalRunId", query.externalRunId);
  setIfPresent(params, "sort", query.sort);
  setIfPresent(params, "page", query.page);
  setIfPresent(params, "pageSize", query.pageSize);
  return params;
}

export function parseRunsQuery(
  input: URLSearchParams | Record<string, string | undefined>,
): ListRunsQuery {
  const raw =
    input instanceof URLSearchParams
      ? Object.fromEntries(input.entries())
      : Object.fromEntries(
          Object.entries(input).filter(([, value]) => value !== undefined) as [string, string][],
        );
  return listRunsQuerySchema.parse(raw);
}

export function serializeIncidentsQuery(query: Partial<ListIncidentsQuery>): URLSearchParams {
  const params = new URLSearchParams();
  setIfPresent(params, "scope", query.scope);
  setIfPresent(params, "incidentType", query.incidentType);
  setIfPresent(params, "status", query.status);
  setIfPresent(params, "severity", query.severity);
  setIfPresent(params, "environmentId", query.environmentId);
  setIfPresent(params, "ownerId", query.ownerId);
  setIfPresent(params, "automationSlug", query.automationSlug);
  setIfPresent(params, "sort", query.sort);
  setIfPresent(params, "page", query.page);
  setIfPresent(params, "pageSize", query.pageSize);
  return params;
}

export function parseIncidentsQuery(
  input: URLSearchParams | Record<string, string | undefined>,
): ListIncidentsQuery {
  const raw =
    input instanceof URLSearchParams
      ? Object.fromEntries(input.entries())
      : Object.fromEntries(
          Object.entries(input).filter(([, value]) => value !== undefined) as [string, string][],
        );
  return listIncidentsQuerySchema.parse(raw);
}

export function serializeMissingQuery(query: Partial<ListMissingQuery>): URLSearchParams {
  const params = new URLSearchParams();
  setIfPresent(params, "q", query.q);
  setIfPresent(params, "ownerId", query.ownerId);
  setIfPresent(params, "environmentId", query.environmentId);
  setIfPresent(params, "tag", query.tag);
  setIfPresent(params, "sort", query.sort);
  setIfPresent(params, "page", query.page);
  setIfPresent(params, "pageSize", query.pageSize);
  return params;
}

export function parseMissingQuery(
  input: URLSearchParams | Record<string, string | undefined>,
): ListMissingQuery {
  const raw =
    input instanceof URLSearchParams
      ? Object.fromEntries(input.entries())
      : Object.fromEntries(
          Object.entries(input).filter(([, value]) => value !== undefined) as [string, string][],
        );
  return listMissingQuerySchema.parse(raw);
}
