import { apiClient } from "./apiClient";

// Contrato de /staff/servers en discordia-servers (docs/contracts/servers-api.md).
export type StaffServerStatus = "active" | "suspended";

export interface StaffServerSuspension {
  id: string;
  reason: string;
  suspendedBy: string;
  suspendedAt: string;
  reactivatedBy: string | null;
  reactivatedAt: string | null;
}

export interface StaffServer {
  id: string;
  name: string;
  iconUrl: string | null;
  ownerId: string;
  memberCount: number;
  createdAt: string;
  status: StaffServerStatus;
  /** Suspensión vigente; null si el servidor está activo. */
  suspension: StaffServerSuspension | null;
}

export interface StaffServerPage {
  data: StaffServer[];
  nextCursor: string | null;
}

export interface ListStaffServersParams {
  q?: string;
  status?: StaffServerStatus | "";
  cursor?: string | null;
  limit?: number;
}

export async function listStaffServers(
  { q, status, cursor, limit }: ListStaffServersParams = {},
  signal?: AbortSignal
): Promise<StaffServerPage> {
  const params: Record<string, string> = {};
  const search = q?.trim();
  if (search) params.q = search;
  if (status) params.status = status;
  if (cursor) params.cursor = cursor;
  if (limit) params.limit = String(limit);

  const { data } = await apiClient.get<StaffServerPage>("/staff/servers", { params, signal });
  return data;
}

export async function suspendStaffServer(serverId: string, reason: string): Promise<StaffServer> {
  const { data } = await apiClient.post<StaffServer>(
    `/staff/servers/${encodeURIComponent(serverId)}/suspend`,
    { reason }
  );
  return data;
}

export async function reactivateStaffServer(serverId: string): Promise<StaffServer> {
  const { data } = await apiClient.post<StaffServer>(
    `/staff/servers/${encodeURIComponent(serverId)}/reactivate`
  );
  return data;
}

// Borrado permanente: el backend exige el motivo y el nombre exacto, y responde 204.
export async function deleteStaffServer(
  serverId: string,
  reason: string,
  confirmationName: string
): Promise<void> {
  await apiClient.delete(`/staff/servers/${encodeURIComponent(serverId)}`, {
    data: { reason, confirmationName },
  });
}

export async function listStaffServerSuspensions(
  serverId: string,
  signal?: AbortSignal
): Promise<StaffServerSuspension[]> {
  const { data } = await apiClient.get<{ data: StaffServerSuspension[] }>(
    `/staff/servers/${encodeURIComponent(serverId)}/suspensions`,
    { signal }
  );
  return data.data;
}
