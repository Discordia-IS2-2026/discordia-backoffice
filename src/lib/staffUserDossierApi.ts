import { apiClient } from "./apiClient";

export interface AccountDossier {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    status: "active" | "suspended";
    created_at: string;
  };
  recent_sessions: { id: string; occurred_at: string }[];
  moderation_actions: {
    id: string;
    action: string;
    actor_id: string | null;
    reason: string | null;
    occurred_at: string;
  }[];
}

interface DossierServer {
  id: string;
  name: string;
  ownerId: string;
  suspendedAt: string | null;
}

export interface ServerDossier {
  memberships: { id: string; joinedAt: string; server: DossierServer }[];
  recentJoins: {
    id: string;
    joinedAt: string;
    leftAt: string | null;
    server: DossierServer;
  }[];
  reports: {
    id: string;
    targetType: "USER" | "MESSAGE";
    reporterId: string;
    messageId: string | null;
    channelId: string | null;
    messageContent: string | null;
    reason: string;
    status: "PENDING" | "RESOLVED" | "DISMISSED";
    createdAt: string;
    resolvedAt: string | null;
    resolvedBy: string | null;
    server: DossierServer;
  }[];
  moderationActions: {
    id: string;
    action: string;
    actorId: string | null;
    reason: string | null;
    occurredAt: string;
    until: string | null;
    serverId: string;
    serverName: string | null;
  }[];
}

export async function getAccountDossier(userId: string, signal: AbortSignal) {
  const { data } = await apiClient.get<AccountDossier>(
    `/admin/users/${encodeURIComponent(userId)}/dossier`,
    { signal },
  );
  return data;
}

export async function getServerDossier(userId: string, signal: AbortSignal) {
  const { data } = await apiClient.get<ServerDossier>(
    `/staff/users/${encodeURIComponent(userId)}/dossier`,
    { signal },
  );
  return data;
}

export async function getDossierUserNames(
  ids: string[],
  signal: AbortSignal,
): Promise<Record<string, string>> {
  const uniqueIds = [...new Set(ids)];
  const requests = [];
  for (let offset = 0; offset < uniqueIds.length; offset += 100) {
    requests.push(
      apiClient.get<{ id: string; name: string }[]>("/admin/users/names", {
        params: { ids: uniqueIds.slice(offset, offset + 100) },
        paramsSerializer: { indexes: null },
        signal,
      }),
    );
  }
  const pages = await Promise.all(requests);
  return Object.fromEntries(
    pages.flatMap(({ data }) => data.map((user) => [user.id, user.name])),
  );
}
