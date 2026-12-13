import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

export type AnalyticsRange = "24h" | "7d" | "30d";

export type AnalyticsReportStatus = "good" | "watch" | "risk";

export type AnalyticsTrendPoint = {
  label: string;
  opened: number;
  resolved: number;
  sla: number;
};

export type AnalyticsTeamPoint = {
  team: string;
  closed: number;
  breached: number;
};

export type AnalyticsReportRow = {
  metric: string;
  current: string;
  previous: string;
  delta: number;
  status: AnalyticsReportStatus;
  action: string;
};

export type AnalyticsDashboardData = {
  range: AnalyticsRange;
  generatedAt: string;
  trend: AnalyticsTrendPoint[];
  teams: AnalyticsTeamPoint[];
  reports: {
    operations: AnalyticsReportRow[];
    service: AnalyticsReportRow[];
    efficiency: AnalyticsReportRow[];
  };
  summary: {
    opened: number;
    resolved: number;
    sla: number;
    backlog: number;
    firstResponse: number;
  };
  source: "api" | "mock";
};

export type AnalyticsFilters = {
  team?: string;
  board?: string;
  customer?: string;
  channel?: string;
};

export type AnalyticsFilterOptions = {
  teams: string[];
  boards: string[];
  customers: string[];
  channels: string[];
};

export type AnalyticsDashboardQuery = {
  range?: AnalyticsRange;
  seed?: number;
  filters?: AnalyticsFilters;
};

function generateAnalyticsTrend(range: AnalyticsRange, tick: number): AnalyticsTrendPoint[] {
  const count = range === "24h" ? 24 : range === "7d" ? 7 : 14;
  return Array.from({ length: count }, (_, i) => {
    const base = range === "24h" ? 26 : range === "7d" ? 88 : 74;
    const opened = Math.round(base + Math.sin((i + tick) / 2.2) * 14 + Math.cos((i + tick) / 3) * 7);
    const resolved = Math.round(opened - 5 + Math.cos((i + tick) / 1.8) * 8);
    const sla = Math.max(76, Math.min(99, Math.round(89 + Math.sin((i + tick) / 4) * 5)));
    const label =
      range === "24h"
        ? `${String(i).padStart(2, "0")}:00`
        : range === "7d"
          ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]
          : `W${i + 1}`;
    return { label, opened: Math.max(8, opened), resolved: Math.max(6, resolved), sla };
  });
}

function generateAnalyticsTeams(tick: number): AnalyticsTeamPoint[] {
  return [
    { team: "Tier 1", closed: 132 + (tick % 8), breached: 6 + (tick % 3) },
    { team: "Tier 2", closed: 96 + ((tick + 2) % 7), breached: 4 + ((tick + 1) % 2) },
    { team: "Ops", closed: 78 + ((tick + 4) % 9), breached: 3 + (tick % 2) },
    { team: "Esc", closed: 64 + ((tick + 1) % 6), breached: 8 + ((tick + 3) % 4) },
  ];
}

function buildMockAnalyticsDashboard(range: AnalyticsRange, seed = Date.now()): AnalyticsDashboardData {
  const tick = Math.max(1, Math.floor(seed / 1000) % 1000);
  const trend = generateAnalyticsTrend(range, tick);
  const teams = generateAnalyticsTeams(tick);
  const opened = trend.reduce((s, p) => s + p.opened, 0);
  const resolved = trend.reduce((s, p) => s + p.resolved, 0);
  const sla = Math.round(trend.reduce((s, p) => s + p.sla, 0) / Math.max(1, trend.length));
  const summary = {
    opened,
    resolved,
    sla,
    backlog: 185 + (opened - resolved),
    firstResponse: Math.max(6, Math.round(34 - (sla - 84) * 0.8)),
  };

  const reports = {
    operations: [
      {
        metric: "Intake vs Resolution",
        current: `${summary.opened} / ${summary.resolved}`,
        previous: `${Math.max(0, summary.opened - 22)} / ${Math.max(0, summary.resolved - 14)}`,
        delta: Math.round(((summary.resolved - summary.opened) / Math.max(1, summary.opened)) * 100),
        status: summary.opened - summary.resolved > 25 ? "risk" : summary.opened - summary.resolved > 8 ? "watch" : "good",
        action: "Rebalance Tier 1 queue during peak windows.",
      },
      {
        metric: "Backlog Aging",
        current: `${Math.max(10, 18 + (summary.opened - summary.resolved) * 0.3).toFixed(0)}h`,
        previous: "21h",
        delta: -8,
        status: "watch",
        action: "Auto-escalate cards older than SLA target.",
      },
    ] satisfies AnalyticsReportRow[],
    service: [
      {
        metric: "SLA Compliance",
        current: `${summary.sla}%`,
        previous: `${Math.max(70, summary.sla - 2)}%`,
        delta: summary.sla - 90,
        status: summary.sla < 85 ? "risk" : summary.sla < 90 ? "watch" : "good",
        action: "Tune routing by channel and VIP priority.",
      },
      {
        metric: "Avg First Response",
        current: `${summary.firstResponse} min`,
        previous: `${summary.firstResponse + 4} min`,
        delta: 20 - summary.firstResponse,
        status: summary.firstResponse > 30 ? "risk" : summary.firstResponse > 20 ? "watch" : "good",
        action: "Introduce triage macros for email queue.",
      },
    ] satisfies AnalyticsReportRow[],
    efficiency: teams.map((t) => ({
      metric: `${t.team} Team`,
      current: `${t.closed} closed / ${t.breached} breached`,
      previous: `${Math.max(0, t.closed - 6)} / ${Math.max(0, t.breached - 1)}`,
      delta: Math.round(((t.closed - t.breached * 4) / 10) - 10),
      status: (t.breached > 7 ? "watch" : "good") as AnalyticsReportStatus,
      action: "Review staffing and handoff delays.",
    })),
  };

  return {
    range,
    generatedAt: new Date().toISOString(),
    trend,
    teams,
    reports,
    summary,
    source: "mock",
  };
}

function normalizeAnalyticsDashboard(input: any, range: AnalyticsRange): AnalyticsDashboardData {
  const fallback = buildMockAnalyticsDashboard(range);
  const trend = Array.isArray(input?.trend) ? input.trend : fallback.trend;
  const teams = Array.isArray(input?.teams) ? input.teams : fallback.teams;
  const reports = {
    operations: Array.isArray(input?.reports?.operations) ? input.reports.operations : fallback.reports.operations,
    service: Array.isArray(input?.reports?.service) ? input.reports.service : fallback.reports.service,
    efficiency: Array.isArray(input?.reports?.efficiency) ? input.reports.efficiency : fallback.reports.efficiency,
  };
  const summary =
    input?.summary &&
    typeof input.summary.opened === "number" &&
    typeof input.summary.resolved === "number" &&
    typeof input.summary.sla === "number" &&
    typeof input.summary.backlog === "number" &&
    typeof input.summary.firstResponse === "number"
      ? input.summary
      : fallback.summary;

  return {
    range: (input?.range || range) as AnalyticsRange,
    generatedAt: typeof input?.generatedAt === "string" ? input.generatedAt : fallback.generatedAt,
    trend,
    teams,
    reports,
    summary,
    source: "api",
  };
}

function normalizeAnalyticsSummary(
  input: any,
  fallback: AnalyticsDashboardData["summary"]
): AnalyticsDashboardData["summary"] {
  if (
    input &&
    typeof input.opened === "number" &&
    typeof input.resolved === "number" &&
    typeof input.sla === "number" &&
    typeof input.backlog === "number" &&
    typeof input.firstResponse === "number"
  ) {
    return input;
  }
  if (
    input?.summary &&
    typeof input.summary.opened === "number" &&
    typeof input.summary.resolved === "number" &&
    typeof input.summary.sla === "number" &&
    typeof input.summary.backlog === "number" &&
    typeof input.summary.firstResponse === "number"
  ) {
    return input.summary;
  }
  return fallback;
}

function normalizeAnalyticsTrend(
  input: any,
  fallback: AnalyticsTrendPoint[]
): AnalyticsTrendPoint[] {
  if (Array.isArray(input)) return input;
  if (Array.isArray(input?.trend)) return input.trend;
  return fallback;
}

function normalizeAnalyticsTeams(
  input: any,
  fallback: AnalyticsTeamPoint[]
): AnalyticsTeamPoint[] {
  if (Array.isArray(input)) return input;
  if (Array.isArray(input?.teams)) return input.teams;
  return fallback;
}

function normalizeAnalyticsReports(
  input: any,
  fallback: AnalyticsDashboardData["reports"]
): AnalyticsDashboardData["reports"] {
  const target = input?.reports ?? input;
  return {
    operations: Array.isArray(target?.operations) ? target.operations : fallback.operations,
    service: Array.isArray(target?.service) ? target.service : fallback.service,
    efficiency: Array.isArray(target?.efficiency) ? target.efficiency : fallback.efficiency,
  };
}

function normalizeAnalyticsFilterOptions(
  input: any,
  fallback: AnalyticsFilterOptions
): AnalyticsFilterOptions {
  const unique = (arr: unknown[]) =>
    Array.from(new Set(arr.map((item) => String(item || "").trim()).filter(Boolean)));
  return {
    teams: Array.isArray(input?.teams) ? unique(input.teams) : fallback.teams,
    boards: Array.isArray(input?.boards) ? unique(input.boards) : fallback.boards,
    customers: Array.isArray(input?.customers) ? unique(input.customers) : fallback.customers,
    channels: Array.isArray(input?.channels) ? unique(input.channels) : fallback.channels,
  };
}

function cleanAnalyticsFilters(filters?: AnalyticsFilters): AnalyticsFilters {
  const clean = (value?: string) => {
    const next = String(value || "").trim();
    if (!next || next.toLowerCase() === "all") return undefined;
    return next;
  };
  return {
    team: clean(filters?.team),
    board: clean(filters?.board),
    customer: clean(filters?.customer),
    channel: clean(filters?.channel),
  };
}

function buildAnalyticsQueryParams(range: AnalyticsRange, filters?: AnalyticsFilters) {
  const query = new URLSearchParams();
  query.set("range", range);
  const next = cleanAnalyticsFilters(filters);
  if (next.team) query.set("team", next.team);
  if (next.board) query.set("board", next.board);
  if (next.customer) query.set("customer", next.customer);
  if (next.channel) query.set("channel", next.channel);
  return query.toString();
}

async function requestAnalyticsJson(path: string, range: AnalyticsRange, filters?: AnalyticsFilters) {
  const query = buildAnalyticsQueryParams(range, filters);
  const response = await fetch(`${API_URL}/api/analytics/${path}${query ? `?${query}` : ""}`, {
    headers: getAuthHeaders(),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({ message: "Request failed" }));
    const error: any = new Error(errorBody?.message || "Request failed");
    error.status = response.status;
    error.code =
      response.status === 404 || response.status === 501
        ? "analytics_endpoint_missing"
        : "analytics_request_failed";
    throw error;
  }

  return response.json();
}

function isAnalyticsNetworkLikeError(error: any) {
  const message = String(error?.message || "");
  return (
    message.includes("Failed to fetch") ||
    message.includes("NetworkError") ||
    message.includes("fetch")
  );
}

async function tryAnalyticsValue<T>(
  request: () => Promise<T>,
  fallback: () => T | Promise<T>,
  options?: { allowProdMissingEndpointFallback?: boolean }
) {
  try {
    return await request();
  } catch (error: any) {
    const missingEndpoint = error?.code === "analytics_endpoint_missing";
    const shouldFallback =
      (!IS_PROD && (isAnalyticsNetworkLikeError(error) || !API_URL || missingEndpoint)) ||
      (Boolean(options?.allowProdMissingEndpointFallback) && missingEndpoint);
    if (shouldFallback) return await fallback();
    throw error;
  }
}

export const analyticsApi = {
  getDashboard: async (params?: AnalyticsDashboardQuery) => {
    const range = params?.range || "7d";
    const seed = params?.seed ?? Date.now();
    return tryAnalyticsValue(
      async () => {
        const raw = await requestAnalyticsJson("dashboard", range, params?.filters);
        return normalizeAnalyticsDashboard(raw, range);
      },
      () => buildMockAnalyticsDashboard(range, seed),
      { allowProdMissingEndpointFallback: false }
    );
  },

  getFilterOptions: async (params?: AnalyticsDashboardQuery) => {
    const range = params?.range || "7d";
    const dashboard = await analyticsApi.getDashboard(params);
    const fallback: AnalyticsFilterOptions = {
      teams: Array.from(new Set(dashboard.teams.map((item) => item.team).filter(Boolean))),
      boards: [],
      customers: [],
      channels: ["Email", "WhatsApp", "Portal", "Chat", "Phone", "API"],
    };

    return tryAnalyticsValue(
      async () => {
        const raw = await requestAnalyticsJson("filters", range, params?.filters);
        return normalizeAnalyticsFilterOptions(raw, fallback);
      },
      () => fallback,
      { allowProdMissingEndpointFallback: true }
    );
  },

  getDashboardWidgets: async (params?: AnalyticsDashboardQuery) => {
    const range = params?.range || "7d";
    const dashboard = await analyticsApi.getDashboard(params);

    const [summary, trend, teams, reports] = await Promise.all([
      tryAnalyticsValue(
        async () => {
          const raw = await requestAnalyticsJson("summary", range, params?.filters);
          return normalizeAnalyticsSummary(raw, dashboard.summary);
        },
        () => dashboard.summary,
        { allowProdMissingEndpointFallback: true }
      ),
      tryAnalyticsValue(
        async () => {
          const raw = await requestAnalyticsJson("trend", range, params?.filters);
          return normalizeAnalyticsTrend(raw, dashboard.trend);
        },
        () => dashboard.trend,
        { allowProdMissingEndpointFallback: true }
      ),
      tryAnalyticsValue(
        async () => {
          const raw = await requestAnalyticsJson("teams", range, params?.filters);
          return normalizeAnalyticsTeams(raw, dashboard.teams);
        },
        () => dashboard.teams,
        { allowProdMissingEndpointFallback: true }
      ),
      tryAnalyticsValue(
        async () => {
          const raw = await requestAnalyticsJson("reports", range, params?.filters);
          return normalizeAnalyticsReports(raw, dashboard.reports);
        },
        () => dashboard.reports,
        { allowProdMissingEndpointFallback: true }
      ),
    ]);

    return {
      ...dashboard,
      summary,
      trend,
      teams,
      reports,
      source: dashboard.source,
    } satisfies AnalyticsDashboardData;
  },
};

