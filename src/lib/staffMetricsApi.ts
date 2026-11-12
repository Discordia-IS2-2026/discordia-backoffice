import { apiClient } from "./apiClient";

export type PlatformMetricsPeriod = "7d" | "30d" | "90d";

export interface PlatformMetrics {
  period: PlatformMetricsPeriod;
  from: string;
  to: string;
  activeUsers: number;
  serversCreated: number;
  messagesSent: number;
  daily?: { date: string; activeUsers: number; serversCreated: number; messagesSent: number }[];
}

export async function getPlatformMetrics(
  period: PlatformMetricsPeriod,
  signal?: AbortSignal
): Promise<PlatformMetrics> {
  const { data } = await apiClient.get<PlatformMetrics>("/staff/metrics", {
    params: { period },
    signal,
  });
  return data;
}
