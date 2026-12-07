import { useEffect, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import { StaffLayout } from "../components/StaffLayout";
import { DataRefresh } from "../components/DataRefresh";
import { LoadingStatus } from "../components/LoadingStatus";
import { StaffMetricsChart } from "../components/StaffMetricsChart";
import { useManualRefresh } from "../hooks/useManualRefresh";
import { getDossierUserNames } from "../lib/staffUserDossierApi";
import {
  getStaffServerDossier,
  getStaffServerActivity,
  type StaffServerDossier,
  type ServerMessageActivity,
} from "../lib/staffServerDossierApi";

const dates = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
});
const date = (value: string) => dates.format(new Date(value));
const actionLabels: Record<string, string> = {
  SERVER_SUSPENDED: "Servidor suspendido",
  SERVER_REACTIVATED: "Servidor reactivado",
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

function dossierError(error: unknown) {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 404) return "El servidor no existe.";
    if (error.response?.status === 403)
      return "No tenés permiso para consultar este expediente.";
  }
  return "No se pudo cargar el expediente del servidor.";
}

export function StaffServerDossierPage() {
  const { serverId } = useParams<{ serverId: string }>();
  const [dossier, setDossier] = useState<StaffServerDossier | null>(null);
  const [activity, setActivity] = useState<ServerMessageActivity | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activityError, setActivityError] = useState(false);
  const [namesError, setNamesError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  async function loadDossier(signal: AbortSignal, background: boolean) {
    if (!serverId) throw new Error("Falta el servidor");
    const [details, messages] = await Promise.allSettled([
      getStaffServerDossier(serverId, signal),
      getStaffServerActivity(serverId, signal),
    ]);
    if (signal.aborted) return;
    if (details.status === "rejected") {
      setError(dossierError(details.reason));
      if (
        axios.isAxiosError(details.reason) &&
        [403, 404].includes(details.reason.response?.status ?? 0)
      ) {
        setDossier(null);
        setActivity(null);
        setNames({});
      }
      throw details.reason;
    }
    const data = details.value;
    const ids = [
      data.server.ownerId,
      ...data.reports.flatMap((report) => [
        report.reporterId,
        report.targetUserId,
        report.resolvedBy,
      ]),
      ...data.suspensions.flatMap((item) => [
        item.suspendedBy,
        item.reactivatedBy,
      ]),
      ...data.moderationActions.flatMap((item) => [item.actorId, item.userId]),
    ].filter((id): id is string => id !== null);
    let resolvedNames: Record<string, string> = {};
    let failedNames = false;
    try {
      resolvedNames = await getDossierUserNames(ids, signal);
    } catch {
      failedNames = true;
    }
    if (signal.aborted) return;
    setDossier(data);
    setError(null);
    setActivityError(messages.status === "rejected");
    if (messages.status === "fulfilled") setActivity(messages.value);
    else if (!background) setActivity(null);
    if (!failedNames || !background) setNames(resolvedNames);
    setNamesError(failedNames);
    if (messages.status === "rejected" || failedNames)
      throw new Error("Expediente incompleto");
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setDossier(null);
    setActivity(null);
    setNames({});
    setError(null);
    setActivityError(false);
    setNamesError(false);
    void loadDossier(controller.signal, false)
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [serverId, attempt]);

  const updates = useManualRefresh((signal) => loadDossier(signal, true), {
    paused: loading,
    resetKey: serverId ?? "",
  });
  const userName = (id: string | null) =>
    id ? (names[id] ?? "Usuario no disponible") : "No registrado";
  const actions = dossier
    ? [
        ...dossier.suspensions.flatMap((item) => [
          {
            id: `suspend-${item.id}`,
            action: "SERVER_SUSPENDED",
            actorId: item.suspendedBy,
            at: item.suspendedAt,
            reason: item.reason,
            userId: null,
            until: null,
          },
          ...(item.reactivatedAt
            ? [
                {
                  id: `reactivate-${item.id}`,
                  action: "SERVER_REACTIVATED",
                  actorId: item.reactivatedBy,
                  at: item.reactivatedAt,
                  reason: null,
                  userId: null,
                  until: null,
                },
              ]
            : []),
        ]),
        ...dossier.moderationActions.map((item) => ({
          ...item,
          id: `member-${item.id}`,
          at: item.occurredAt,
        })),
      ].sort(
        (a, b) =>
          Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id),
      )
    : [];

  return (
    <StaffLayout wide>
      <div className="staff-dossier">
        <DataRefresh updates={updates} />
        <header className="staff-card-header staff-dossier-header">
          <div>
            <h2>Expediente de servidor</h2>
            <p className="staff-muted">
              Información del servidor y antecedentes de moderación.
            </p>
          </div>
          <Link className="secondary-button" to="/staff/servers">
            Volver a servidores
          </Link>
        </header>
        {loading && <LoadingStatus>Cargando expediente…</LoadingStatus>}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {activityError && (
          <p className="form-error" role="alert">
            No se pudo cargar o actualizar la actividad de mensajería. El
            expediente está incompleto; se conservan los últimos datos
            disponibles, si los había.
          </p>
        )}
        {namesError && (
          <p className="form-error" role="alert">
            No se pudieron cargar los nombres de los usuarios. Reintentá para
            identificar a los responsables.
          </p>
        )}
        {(error || activityError || namesError) && !loading && (
          <div>
            <button
              className="secondary-button"
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Reintentar
            </button>
          </div>
        )}
        {!loading && dossier && (
          <>
            <section
              className="staff-card"
              aria-labelledby="server-dossier-details"
            >
              <div className="staff-card-header">
                <h2 id="server-dossier-details">{dossier.server.name}</h2>
                <span
                  className={`staff-status ${dossier.server.status === "active" ? "staff-status-ok" : "staff-status-fail"}`}
                >
                  <span className="staff-status-dot" aria-hidden="true" />
                  {dossier.server.status === "active" ? "Activo" : "Suspendido"}
                </span>
              </div>
              <dl className="staff-dossier-details">
                <div>
                  <dt>Fecha de creación</dt>
                  <dd>
                    <time dateTime={dossier.server.createdAt}>
                      {date(dossier.server.createdAt)}
                    </time>
                  </dd>
                </div>
                <div>
                  <dt>Cantidad de miembros</dt>
                  <dd>{dossier.server.memberCount}</dd>
                </div>
                <div>
                  <dt>Propietario</dt>
                  <dd>{userName(dossier.server.ownerId)}</dd>
                </div>
                <div>
                  <dt>ID del servidor</dt>
                  <dd className="staff-dossier-id">{dossier.server.id}</dd>
                </div>
              </dl>
            </section>
            <section
              className="staff-card"
              aria-labelledby="server-dossier-activity"
            >
              <h2 id="server-dossier-activity">
                Actividad de mensajería reciente
              </h2>
              <p className="staff-muted">
                Últimos 7 días. Mensajes enviados en canales de texto e hilos;
                incluye el historial de actividad conservado.
              </p>
              {activity ? (
                <>
                  <p className="staff-users-meta">
                    Del{" "}
                    <time dateTime={activity.from}>{date(activity.from)}</time>{" "}
                    al <time dateTime={activity.to}>{date(activity.to)}</time>.
                    Días en UTC; el primero y el último pueden ser parciales.
                  </p>
                  <dl className="staff-metrics-values">
                    <div>
                      <dt>Mensajes enviados</dt>
                      <dd>{activity.messagesSent}</dd>
                    </div>
                    <div>
                      <dt>Participantes en mensajería</dt>
                      <dd>{activity.activeMembers}</dd>
                    </div>
                  </dl>
                  {activity.messagesSent === 0 && (
                    <p className="staff-muted">
                      No hubo mensajes en este período.
                    </p>
                  )}
                  {activity.daily ? (
                    <StaffMetricsChart
                      title="Mensajes enviados"
                      points={activity.daily.map((point) => ({
                        date: point.date,
                        value: point.messagesSent,
                      }))}
                    />
                  ) : (
                    <p className="staff-muted">
                      El desglose diario no está disponible.
                    </p>
                  )}
                </>
              ) : (
                <p className="staff-muted">
                  Actividad de mensajería no disponible.
                </p>
              )}
            </section>
            <section
              className="staff-card"
              aria-labelledby="server-dossier-reports"
            >
              <h2 id="server-dossier-reports">
                Reportes dentro del servidor ({dossier.reports.length})
              </h2>
              {dossier.reports.length === 0 ? (
                <p className="staff-muted">No hay reportes registrados.</p>
              ) : (
                <div className="staff-users-table-scroll">
                  <table className="staff-table staff-dossier-table staff-dossier-records">
                    <thead>
                      <tr>
                        <th scope="col">Fecha</th>
                        <th scope="col">Reporte</th>
                        <th scope="col">Estado</th>
                        <th scope="col">Reportante</th>
                        <th scope="col">Revisión</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dossier.reports.map((report) => (
                        <tr key={report.id}>
                          <td>
                            <time dateTime={report.createdAt}>
                              {date(report.createdAt)}
                            </time>
                          </td>
                          <td>
                            <strong>
                              {report.targetType === "MESSAGE"
                                ? "Reporte de mensaje"
                                : "Reporte de usuario"}
                            </strong>
                            <p className="staff-muted">
                              Usuario reportado:{" "}
                              <Link
                                to={`/staff/users/${encodeURIComponent(report.targetUserId)}/dossier`}
                              >
                                {userName(report.targetUserId)}
                              </Link>
                            </p>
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
                          <td>{userName(report.reporterId)}</td>
                          <td>
                            {report.resolvedAt ? (
                              <>
                                {userName(report.resolvedBy)}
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
            <section
              className="staff-card"
              aria-labelledby="server-dossier-actions"
            >
              <h2 id="server-dossier-actions">
                Acciones de moderación ({actions.length})
              </h2>
              <p className="staff-users-meta">
                Suspensiones y reactivaciones del servidor, y medidas aplicadas
                a sus miembros. Historial conservado desde la incorporación del
                expediente y medidas anteriores recuperables.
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
                        <th scope="col">Aplicada a</th>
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
                          <td>
                            {action.userId
                              ? userName(action.userId)
                              : "Servidor"}
                          </td>
                          <td>{userName(action.actorId)}</td>
                          <td className="staff-dossier-text">
                            {action.reason ?? "Sin motivo registrado"}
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
