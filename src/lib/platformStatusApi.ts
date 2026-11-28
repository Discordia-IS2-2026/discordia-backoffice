import { apiClient } from "./apiClient";

export type PlatformStatus = "operational" | "degraded" | "maintenance";

export interface PlatformIncident {
  id: string;
  title: string;
  description: string;
  affectedServices: string[];
  status: Exclude<PlatformStatus, "operational">;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export interface PlatformStatusResponse {
  status: PlatformStatus;
  incidents: PlatformIncident[];
}

export type PublishIncidentInput = Pick<
  PlatformIncident,
  "title" | "description" | "affectedServices" | "status"
>;

export async function getPlatformStatus(signal?: AbortSignal) {
  const { data } = await apiClient.get<PlatformStatusResponse>(
    "/platform/status",
    { signal },
  );
  return data;
}

export async function publishPlatformIncident(input: PublishIncidentInput) {
  const { data } = await apiClient.post<PlatformIncident>(
    "/platform/incidents",
    input,
  );
  return data;
}

export async function listPlatformIncidents(signal?: AbortSignal) {
  const { data } = await apiClient.get<PlatformIncident[]>(
    "/platform/incidents",
    { signal },
  );
  return data;
}

export async function resolvePlatformIncident(id: string) {
  const { data } = await apiClient.post<PlatformIncident>(
    `/platform/incidents/${encodeURIComponent(id)}/resolve`,
  );
  return data;
}

export async function deletePlatformIncident(id: string) {
  await apiClient.delete(`/platform/incidents/${encodeURIComponent(id)}`);
}
