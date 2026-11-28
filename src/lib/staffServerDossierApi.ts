import { apiClient } from "./apiClient";
import type { StaffServer, StaffServerSuspension } from "./staffServersApi";
import type { ServerDossier as UserServerContext } from "./staffUserDossierApi";

export interface StaffServerDossier {
  server: StaffServer;
  reports: (Omit<UserServerContext["reports"][number], "server"> & {
    targetUserId: string;
  })[];
  suspensions: StaffServerSuspension[];
  moderationActions: (Omit<
    UserServerContext["moderationActions"][number],
    "serverId" | "serverName"
  > & { userId: string })[];
}

export interface ServerMessageActivity {
  serverId: string;
  period: "7d";
  from: string;
  to: string;
  messagesSent: number;
  activeMembers: number;
  daily?: { date: string; messagesSent: number }[];
}

export async function getStaffServerDossier(
  serverId: string,
  signal: AbortSignal,
) {
  const { data } = await apiClient.get<StaffServerDossier>(
    `/staff/servers/${encodeURIComponent(serverId)}/dossier`,
    { signal },
  );
  return data;
}

export async function getStaffServerActivity(
  serverId: string,
  signal: AbortSignal,
) {
  const { data } = await apiClient.get<ServerMessageActivity>(
    `/staff/servers/${encodeURIComponent(serverId)}/activity-metrics`,
    { params: { period: "7d" }, signal },
  );
  return data;
}
