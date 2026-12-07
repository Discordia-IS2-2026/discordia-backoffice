import { useEffect, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import { StaffLayout } from "../components/StaffLayout";
import { DataRefresh } from "../components/DataRefresh";
import { LoadingStatus } from "../components/LoadingStatus";
import { useManualRefresh } from "../hooks/useManualRefresh";
import {
  getAccountDossier,
  getServerDossier,
  getDossierUserNames,
  type AccountDossier,
  type ServerDossier,
} from "../lib/staffUserDossierApi";

const dates = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
});
const date = (value: string) => dates.format(new Date(value));
const actionLabels: Record<string, string> = {
  ACCOUNT_SUSPENDED: "Cuenta suspendida",
  ACCOUNT_REACTIVATED: "Cuenta reactivada",
  SERVER_BANNED: "Baneo de servidor",
  SERVER_UNBANNED: "Baneo levantado",
  SERVER_KICKED: "Expulsión de servidor",
  TIMEOUT_APPLIED: "Aislamiento aplicado",
  TIMEOUT_REMOVED: "Aislamiento levantado",
};
const reportLabels = {
  PENDING: "Pendiente",
  RESOLVED: "Resuelto",
  DISMISSED: "Descartado",
};

function accountError(error: unknown) {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 404) return "El usuario no existe.";
    if (error.response?.status === 403)
      return "No tenés permiso para consultar este expediente.";
  }
  return "No se pudo cargar el expediente del usuario.";
}

export function StaffUserDossierPage() {
  const { userId } = useParams<{ userId: string }>();
  const [account, setAccount] = useState<AccountDossier | null>(null);
  const [context, setContext] = useState<ServerDossier | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [namesError, setNamesError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contextError, setContextError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  async function loadDossier(signal: AbortSignal, background: boolean) {
    if (!userId) {
      setError("El usuario no existe.");
      return;
    }
    const [accountResult, serverResult] = await Promise.allSettled([
      getAccountDossier(userId, signal),
      getServerDossier(userId, signal),
    ]);
    if (signal.aborted) return;
    if (accountResult.status === "rejected") {
      setError(accountError(accountResult.reason));
      const status = axios.isAxiosError(accountResult.reason)
        ? accountResult.reason.response?.status
        : null;
      if (status === 403 || status === 404) {
        setAccount(null);
        setContext(null);
        setNames({});
      }
      throw accountResult.reason;
    }
    const accountData = accountResult.value;
    const serverData =
      serverResult.status === "fulfilled" ? serverResult.value : null;
    const ids = [
      ...accountData.moderation_actions.map((action) => action.actor_id),
      ...(serverData?.moderationActions ?? []).map((action) => action.actorId),
      ...(serverData?.reports ?? []).flatMap((report) => [
        report.reporterId,
        report.resolvedBy,
      ]),
    ].filter((id): id is string => id !== null);
    let resolvedNames: Record<string, string> = {};
    let failedNames = false;
    try {
      resolvedNames = await getDossierUserNames(ids, signal);
    } catch {
      failedNames = true;
    }
    if (signal.aborted) return;
    setAccount(accountData);
    if (serverData || !background) setContext(serverData);
    setContextError(serverData === null);
    if (!failedNames || !background)
      setNames({
        ...resolvedNames,
        [accountData.user.id]: accountData.user.name,
      });
    setNamesError(failedNames);
    setError(null);
    if (serverResult.status === "rejected" || failedNames)
      throw new Error("Expediente incompleto");
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setAccount(null);
    setContext(null);
    setNames({});
    setNamesError(false);
    setError(null);
    setContextError(false);
    void loadDossier(controller.signal, false)
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [userId, attempt]);

  const updates = useManualRefresh((signal) => loadDossier(signal, true), {
    paused: loading,
    resetKey: userId ?? "",
  });

  const userName = (id: string | null) =>
    id ? (names[id] ?? "Usuario no disponible") : "No registrado";
  const activity = account
    ? [
        ...account.recent_sessions.map((session) => ({
          id: `session-${session.id}`,
          at: session.occurred_at,
          label: "Sesión emitida o renovada",
        })),
        ...(context?.recentJoins ?? []).map((join) => ({
          id: `join-${join.id}`,
          at: join.joinedAt,
          label: `Ingreso a ${join.server.name}`,
        })),
      ]
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .slice(0, 20)
    : [];
  const actions = account
    ? [
        ...account.moderation_actions.map((action) => ({
          id: `account-${action.id}`,
          action: action.action,
          at: action.occurred_at,
          actor: action.actor_id,
          reason: action.reason,
          scope: "Plataforma",
          until: null,
        })),
        ...(context?.moderationActions ?? []).map((action) => ({
          id: `server-${action.id}`,
          action: action.action,
          at: action.occurredAt,
          actor: action.actorId,
          reason: action.reason,
          scope: action.serverName ?? "Servidor eliminado",
          until: action.until,
        })),
      ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    : [];

  return (
    <StaffLayout wide>
      <div className="staff-dossier">
        <DataRefresh updates={updates} />
        <header className="staff-card-header staff-dossier-header">
          <div>
            <h2>Expediente de usuario</h2>
            <p className="staff-muted">
              Información de la cuenta y antecedentes de moderación.
            </p>
          </div>
          <Link className="secondary-button" to="/staff/users">
            Volver a usuarios
          </Link>
        </header>
        {loading && (
          <LoadingStatus>Cargando expediente…</LoadingStatus>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {contextError && (
          <p className="form-error" role="alert">
            No se pudieron cargar los servidores, reportes ni medidas de
            servidor. El expediente está incompleto.
          </p>
        )}
        {namesError && (
          <p className="form-error" role="alert">
            No se pudieron cargar los nombres de los usuarios. Reintentá para
            identificar a los responsables.
          </p>
        )}
        {(error || contextError || namesError) && !loading && (
          <div>
            <button
              className="secondary-button"
              onClick={() => setAttempt((value) => value + 1)}
              type="button"
            >
              Reintentar
            </button>
          </div>
        )}
        {!loading && account && (
          <>
            <section className="staff-card" aria-labelledby="dossier-account">
              <div className="staff-card-header">
                <h2 id="dossier-account">Estado de cuenta</h2>
                <span
                  className={`staff-status ${account.user.status === "active" ? "staff-status-ok" : "staff-status-fail"}`}
                >
                  <span className="staff-status-dot" aria-hidden="true" />
                  {account.user.status === "active" ? "Activo" : "Suspendido"}
                </span>
              </div>
              <dl className="staff-dossier-details">
                <div>
                  <dt>Nombre de usuario</dt>
                  <dd>{account.user.name}</dd>
                </div>
                <div>
                  <dt>Correo electrónico</dt>
                  <dd>{account.user.email}</dd>
                </div>
                <div>
                  <dt>Fecha de registro</dt>
                  <dd>{date(account.user.created_at)}</dd>
                </div>
                <div>
                  <dt>Rol</dt>
                  <dd>
                    <span
                      className={`staff-role ${account.user.role === "staff" ? "staff-role-staff" : "staff-role-user"}`}
                    >
                      {account.user.role === "staff" ? "Moderador" : "Usuario"}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>ID del usuario</dt>
                  <dd className="staff-dossier-id">{account.user.id}</dd>
                </div>
              </dl>
            </section>
            <div className="staff-dossier-grid">
              {context && (
                <section
                  className="staff-card"
                  aria-labelledby="dossier-servers"
                >
                  <div className="staff-card-header">
                    <h2 id="dossier-servers">
                      Servidores a los que pertenece (
                      {context.memberships.length})
                    </h2>
                  </div>
                  {context.memberships.length === 0 ? (
                    <p className="staff-muted">
                      No pertenece a ningún servidor.
                    </p>
                  ) : (
                    <div className="staff-users-table-scroll">
                      <table className="staff-table staff-dossier-table">
                        <thead>
                          <tr>
                            <th scope="col">Servidor</th>
                            <th scope="col">Ingreso</th>
                          </tr>
                        </thead>
                        <tbody>
                          {context.memberships.map((membership) => (
                            <tr key={membership.id}>
                              <td>
                                <div className="server-name">
                                  <span
                                    className="server-icon server-icon-fallback"
                                    aria-hidden="true"
                                  >
                                    {membership.server.name
                                      .charAt(0)
                                      .toUpperCase()}
                                  </span>
                                  <strong>{membership.server.name}</strong>
                                </div>
                                <p className="staff-muted">
                                  {membership.server.suspendedAt
                                    ? "Servidor suspendido"
                                    : "Servidor activo"}{" "}
                                  ·{" "}
                                  {membership.server.ownerId === account.user.id
                                    ? "Propietario"
                                    : "Miembro"}
                                </p>
                              </td>
                              <td>
                                <time dateTime={membership.joinedAt}>
                                  {date(membership.joinedAt)}
                                </time>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
              <section
                className="staff-card"
                aria-labelledby="dossier-activity"
              >
                <div className="staff-card-header">
                  <h2 id="dossier-activity">Actividad reciente</h2>
                </div>
                <p className="staff-users-meta">
                  Últimos 20 eventos de sesiones e ingresos. Incluye
                  renovaciones de sesión.
                </p>
                {activity.length === 0 ? (
                  <p className="staff-muted">
                    No hay actividad reciente registrada.
                  </p>
                ) : (
                  <div className="staff-users-table-scroll staff-dossier-activity">
                    <table className="staff-table staff-dossier-table">
                      <thead>
                        <tr>
                          <th scope="col">Actividad</th>
                          <th scope="col">Fecha</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activity.map((item) => (
                          <tr key={item.id}>
                            <td>{item.label}</td>
                            <td>
                              <time dateTime={item.at}>{date(item.at)}</time>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
            {context && (
              <section className="staff-card" aria-labelledby="dossier-reports">
                <div className="staff-card-header">
                  <h2 id="dossier-reports">
                    Reportes recibidos ({context.reports.length})
                  </h2>
                </div>
                {context.reports.length === 0 ? (
                  <p className="staff-muted">No hay reportes recibidos.</p>
                ) : (
                  <div className="staff-users-table-scroll">
                    <table className="staff-table staff-dossier-table staff-dossier-records">
                      <thead>
                        <tr>
                          <th scope="col">Fecha / servidor</th>
                          <th scope="col">Reporte</th>
                          <th scope="col">Estado</th>
                          <th scope="col">Reportante</th>
                          <th scope="col">Revisión</th>
                        </tr>
                      </thead>
                      <tbody>
                        {context.reports.map((report) => (
                          <tr key={report.id}>
                            <td>
                              <time dateTime={report.createdAt}>
                                {date(report.createdAt)}
                              </time>
                              <p className="staff-muted">
                                {report.server.name}
                              </p>
                            </td>
                            <td>
                              <strong>
                                {report.targetType === "USER"
                                  ? "Reporte de usuario"
                                  : "Reporte de mensaje"}
                              </strong>
                              <p className="staff-dossier-text">
                                {report.reason}
                              </p>
                              {report.messageContent !== null && (
                                <blockquote className="staff-dossier-text">
                                  {report.messageContent}
                                </blockquote>
                              )}
                            </td>
                            <td>
                              <span
                                className={`staff-status ${report.status === "RESOLVED" ? "staff-status-ok" : "staff-status-pending"}`}
                              >
                                <span
                                  className="staff-status-dot"
                                  aria-hidden="true"
                                />
                                {reportLabels[report.status]}
                              </span>
                            </td>
                            <td>
                              <span title={report.reporterId}>
                                {userName(report.reporterId)}
                              </span>
                            </td>
                            <td>
                              {report.resolvedAt ? (
                                <>
                                  <span title={report.resolvedBy ?? undefined}>
                                    {userName(report.resolvedBy)}
                                  </span>
                                  <p className="staff-muted">
                                    {date(report.resolvedAt)}
                                  </p>
                                </>
                              ) : (
                                <span className="staff-muted">Sin revisar</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
            <section className="staff-card" aria-labelledby="dossier-actions">
              <div className="staff-card-header">
                <h2 id="dossier-actions">
                  Acciones de moderación aplicadas ({actions.length})
                </h2>
              </div>
              {contextError && (
                <p className="staff-muted">
                  Solo se muestran las medidas de plataforma; faltan las de los
                  servidores.
                </p>
              )}
              <p className="staff-users-meta">
                Historial conservado desde la incorporación del expediente y
                medidas anteriores recuperables.
              </p>
              {actions.length === 0 ? (
                <p className="staff-muted">
                  No hay acciones de moderación registradas.
                </p>
              ) : (
                <div className="staff-users-table-scroll">
                  <table className="staff-table staff-dossier-table staff-dossier-records">
                    <thead>
                      <tr>
                        <th scope="col">Fecha</th>
                        <th scope="col">Medida</th>
                        <th scope="col">Ámbito</th>
                        <th scope="col">Responsable</th>
                        <th scope="col">Motivo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {actions.map((action) => (
                        <tr key={action.id}>
                          <td>
                            <time dateTime={action.at}>{date(action.at)}</time>
                          </td>
                          <td>
                            <strong>
                              {actionLabels[action.action] ?? action.action}
                            </strong>
                            {action.until && (
                              <p className="staff-muted">
                                Vence: {date(action.until)}
                              </p>
                            )}
                          </td>
                          <td>{action.scope}</td>
                          <td>
                            <span title={action.actor ?? undefined}>
                              {userName(action.actor)}
                            </span>
                          </td>
                          <td className="staff-dossier-text">
                            {action.reason ?? (
                              <span className="staff-muted">
                                Sin motivo registrado
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </StaffLayout>
  );
}
