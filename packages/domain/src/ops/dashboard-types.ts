export type DashboardSummary = {
  counts: {
    total: number;
    healthy: number;
    warning: number;
    failing: number;
    delayed: number;
    missing: number;
    disabled: number;
    maintenance: number;
    unknown: number;
  };
  reportsLast24h: number;
  incidentsOpenedLast24h: number;
  recoveriesLast24h: number;
  requiresAttention: Array<{
    automationEnvironmentId: string;
    name: string;
    slug: string;
    environment: string;
    health: string;
    lastReportAt: string | null;
    nextExpectedAt: string | null;
    overdueSeconds: number | null;
    ownerName: string;
    tags: string[];
    activeIncident: { id: string; status: string; incidentType: string } | null;
  }>;
  recentActivity: Array<{
    id: string;
    eventType: string;
    createdAt: string;
    title: string;
    automationSlug: string | null;
  }>;
  recentRecoveries: Array<{
    id: string;
    automationName: string;
    automationSlug: string;
    environmentName: string;
    recoveredAt: string;
    durationSeconds: number | null;
    resolutionRunId: string | null;
    resultingHealth: string | null;
  }>;
  trends: {
    reportsByHour: Array<{ hour: string; count: number }>;
    resultDistribution: Array<{ status: string; count: number }>;
    incidentsByDay: Array<{ day: string; count: number }>;
  };
};
