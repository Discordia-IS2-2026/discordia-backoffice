import { apiClient } from "./apiClient";

// Contrato de GET /staff/servers en discordia-servers (docs/contracts/servers-api.md).
export interface StaffServer {
  id: string;
  name: string;
  iconUrl: string | null;
  ownerId: string;
  memberCount: number;
  createdAt: string;
  status: "active";
}

export interface StaffServerPage {
  data: StaffServer[];
  nextCursor: string | null;
}

export interface ListStaffServersParams {
  q?: string;
  cursor?: string | null;
  limit?: number;
}

export async function listStaffServers(
  { q, cursor, limit }: ListStaffServersParams = {},
  signal?: AbortSignal
): Promise<StaffServerPage> {
  const params: Record<string, string> = {};
  const search = q?.trim();
  if (search) params.q = search;
  if (cursor) params.cursor = cursor;
  if (limit) params.limit = String(limit);

  const { data } = await apiClient.get<StaffServerPage>("/staff/servers", { params, signal });
  return data;
}
