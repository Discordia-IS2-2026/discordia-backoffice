import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { StaffLayout } from "../components/StaffLayout";
import { DataRefresh } from "../components/DataRefresh";
import { LoadingStatus } from "../components/LoadingStatus";
import { Spinner } from "../components/Spinner";
import { useManualRefresh } from "../hooks/useManualRefresh";
import {
  deleteStaffServer,
  listStaffServers,
  listStaffServerSuspensions,
  reactivateStaffServer,
  StaffServer,
  StaffServerStatus,
  StaffServerSuspension,
  suspendStaffServer,
} from "../lib/staffServersApi";

const SEARCH_DEBOUNCE_MS = 300;
const PAGE_SIZE = 25;
// Mismo límite que discordia-servers (MAX_SUSPENSION_REASON_LENGTH).
const REASON_MAX_LENGTH = 512;

const dateFormatter = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
});

// Los errores de discordia-servers vienen como Problem Details: el detail ya explica el motivo.
function actionErrorMessage(caught: unknown, fallback: string): string {
  if (axios.isAxiosError(caught)) {
    const status = caught.response?.status;
    if (status === 403) return "No tenés permiso para realizar esta acción.";
    if (status === 404) return "El servidor ya no existe.";
    if (
      status === 400 &&
      caught.response?.data?.detail?.startsWith("confirmationName")
    ) {
      return "El nombre no coincide con el del servidor.";
    }
    if (status === 409) {
      return caught.response?.data?.detail === "server is already suspended"
        ? "El servidor ya estaba suspendido."
        : "El servidor no estaba suspendido.";
    }
  }
  return fallback;
}

function ServerIcon({ server }: { server: StaffServer }) {
  if (server.iconUrl) {
    return <img className="server-icon" src={server.iconUrl} alt="" />;
  }
  return (
    <span className="server-icon server-icon-fallback" aria-hidden="true">
      {server.name.charAt(0).toUpperCase()}
    </span>
  );
}

function ServerStatusBadge({ server }: { server: StaffServer }) {
  const suspended = server.status === "suspended";
  return (
    <span
      className={`staff-status ${suspended ? "staff-status-fail" : "staff-status-ok"}`}
      title={suspended ? server.suspension?.reason : undefined}
    >
      <span className="staff-status-dot" aria-hidden="true" />
      {suspended ? "Suspendido" : "Activo"}
    </span>
  );
}

function SuspensionHistoryModal({
  server,
  onClose,
}: {
  server: StaffServer;
  onClose: () => void;
}) {
  const [history, setHistory] = useState<StaffServerSuspension[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const updates = useManualRefresh(
    async (signal) => {
      const rows = await listStaffServerSuspensions(server.id, signal);
      if (signal.aborted) return;
      setHistory(rows);
      setError(null);
    },
    { paused: history === null && error === null, resetKey: server.id },
  );

  useEffect(() => {
    const controller = new AbortController();
    listStaffServerSuspensions(server.id, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setHistory(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("No se pudo cargar el historial.");
      });
    return () => controller.abort();
  }, [server.id]);

  return (
    <div className="staff-modal-overlay" role="presentation">
      <div
        aria-labelledby="history-modal-title"
        aria-modal="true"
        className="staff-modal staff-modal-wide"
        role="dialog"
      >
        <h2 id="history-modal-title">Historial de suspensiones</h2>
        <p className="staff-modal-subtitle">
          <strong>{server.name}</strong>
        </p>
        <DataRefresh updates={updates} />

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {!error && history === null && (
          <LoadingStatus>Cargando historial…</LoadingStatus>
        )}
        {history?.length === 0 && (
          <p className="staff-muted">Este servidor nunca fue suspendido.</p>
        )}
        {history && history.length > 0 && (
          <ol className="staff-history">
            {history.map((entry) => (
              <li key={entry.id}>
                <p className="staff-history-reason">{entry.reason}</p>
                <p className="staff-history-meta">
                  Suspendido el{" "}
                  <time dateTime={entry.suspendedAt}>
                    {dateTimeFormatter.format(new Date(entry.suspendedAt))}
                  </time>{" "}
                  por{" "}
                  <code title={entry.suspendedBy}>
                    {entry.suspendedBy.slice(0, 8)}
                  </code>
                  {entry.reactivatedAt ? (
                    <>
                      {" · "}Reactivado el{" "}
                      <time dateTime={entry.reactivatedAt}>
                        {dateTimeFormatter.format(
                          new Date(entry.reactivatedAt),
                        )}
                      </time>
                      {entry.reactivatedBy && (
                        <>
                          {" "}
                          por{" "}
                          <code title={entry.reactivatedBy}>
                            {entry.reactivatedBy.slice(0, 8)}
                          </code>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      {" · "}
                      <strong>Vigente</strong>
                    </>
                  )}
                </p>
              </li>
            ))}
          </ol>
        )}

        <div className="staff-modal-actions">
          <button className="secondary-button" onClick={onClose} type="button">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

export function StaffServersPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StaffServerStatus | "">("");
  const [servers, setServers] = useState<StaffServer[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [suspendTarget, setSuspendTarget] = useState<StaffServer | null>(null);
  const [reason, setReason] = useState("");
  const [reactivateTarget, setReactivateTarget] = useState<StaffServer | null>(
    null,
  );
  const [historyTarget, setHistoryTarget] = useState<StaffServer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffServer | null>(null);
  const [confirmationName, setConfirmationName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const loadedPages = useRef(1);

  const updates = useManualRefresh(
    async (signal) => {
      let cursor: string | null = null;
      const rows: StaffServer[] = [];
      for (let pageIndex = 0; pageIndex < loadedPages.current; pageIndex++) {
        const page = await listStaffServers(
          { q: query, status, limit: PAGE_SIZE, cursor },
          signal,
        );
        rows.push(...page.data);
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      if (signal.aborted) return;
      setServers([...new Map(rows.map((row) => [row.id, row])).values()]);
      setNextCursor(cursor);
      setError(null);
    },
    {
      paused:
        loading ||
        loadingMore ||
        submitting ||
        !!suspendTarget ||
        !!reactivateTarget ||
        !!deleteTarget,
      resetKey: JSON.stringify([query, status]),
    },
  );

  // Filtros vigentes: si cambian mientras se carga otra pagina, esa respuesta se descarta.
  const currentFilters = useRef({ query, status });
  currentFilters.current = { query, status };

  useEffect(() => {
    const timeout = setTimeout(
      () => setQuery(search.trim()),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timeout);
  }, [search]);

  // Cada busqueda nueva reinicia el listado. el AbortController descarta respuestas viejas.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    loadedPages.current = 1;
    setError(null);
    listStaffServers({ q: query, status, limit: PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setServers(page.data);
        setNextCursor(page.nextCursor);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setServers([]);
        setNextCursor(null);
        setError("No se pudo cargar el listado de servidores.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query, status]);

  async function loadMore() {
    if (!nextCursor) return;
    const requested = { query, status };
    setLoadingMore(true);
    setError(null);
    try {
      const page = await listStaffServers({
        q: requested.query,
        status: requested.status,
        cursor: nextCursor,
        limit: PAGE_SIZE,
      });
      const current = currentFilters.current;
      if (
        current.query !== requested.query ||
        current.status !== requested.status
      )
        return;
      loadedPages.current += 1;
      setServers((rows) => [...rows, ...page.data]);
      setNextCursor(page.nextCursor);
    } catch {
      if (
        currentFilters.current.query === requested.query &&
        currentFilters.current.status === requested.status
      )
        setError("No se pudieron cargar más servidores.");
    } finally {
      setLoadingMore(false);
    }
  }

  // La fila se reemplaza con lo que devolvió el backend: estado y suspensión vigente reales.
  function replaceServer(updated: StaffServer) {
    setServers((rows) =>
      rows.map((row) => (row.id === updated.id ? updated : row)),
    );
  }

  function openSuspend(server: StaffServer) {
    setSuspendTarget(server);
    setReason("");
    setActionError(null);
    setNotice(null);
  }

  function openReactivate(server: StaffServer) {
    setReactivateTarget(server);
    setActionError(null);
    setNotice(null);
  }

  function openDelete(server: StaffServer) {
    setDeleteTarget(server);
    setReason("");
    setConfirmationName("");
    setActionError(null);
    setNotice(null);
  }

  function closeModals() {
    if (submitting) return;
    setSuspendTarget(null);
    setReactivateTarget(null);
    setDeleteTarget(null);
    setReason("");
    setConfirmationName("");
    setActionError(null);
  }

  function removeServer(serverId: string) {
    setServers((rows) => rows.filter((row) => row.id !== serverId));
  }

  async function submitSuspend(event: FormEvent) {
    event.preventDefault();
    if (!suspendTarget) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setActionError("El motivo es obligatorio.");
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      replaceServer(await suspendStaffServer(suspendTarget.id, trimmed));
      setNotice(`El servidor ${suspendTarget.name} quedó suspendido.`);
      setSuspendTarget(null);
      setReason("");
    } catch (caught) {
      setActionError(
        actionErrorMessage(caught, "No se pudo suspender el servidor."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function submitReactivate(event: FormEvent) {
    event.preventDefault();
    if (!reactivateTarget) return;
    setSubmitting(true);
    setActionError(null);
    try {
      replaceServer(await reactivateStaffServer(reactivateTarget.id));
      setNotice(`El servidor ${reactivateTarget.name} fue reactivado.`);
      setReactivateTarget(null);
    } catch (caught) {
      setActionError(
        actionErrorMessage(caught, "No se pudo reactivar el servidor."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function submitDelete(event: FormEvent) {
    event.preventDefault();
    if (!deleteTarget) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setActionError("El motivo es obligatorio.");
      return;
    }
    // El backend vuelve a comparar el nombre; acá solo se evita el request inútil.
    if (confirmationName !== deleteTarget.name) {
      setActionError("El nombre no coincide con el del servidor.");
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      await deleteStaffServer(deleteTarget.id, trimmed, confirmationName);
      // 204 sin cuerpo: la fila se saca porque el servidor ya no existe.
      removeServer(deleteTarget.id);
      setNotice(
        `El servidor ${deleteTarget.name} fue eliminado permanentemente.`,
      );
      setDeleteTarget(null);
      setReason("");
      setConfirmationName("");
    } catch (caught) {
      if (axios.isAxiosError(caught) && caught.response?.status === 404) {
        removeServer(deleteTarget.id);
      }
      setActionError(
        actionErrorMessage(caught, "No se pudo eliminar el servidor."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <StaffLayout wide>
      <DataRefresh updates={updates} />
      <section className="staff-card">
        <div className="staff-card-header">
          <h2>Servidores de la plataforma</h2>
          <div className="staff-card-filters">
            <select
              className="staff-select"
              aria-label="Filtrar por estado"
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as StaffServerStatus | "")
              }
            >
              <option value="">Todos</option>
              <option value="active">Activos</option>
              <option value="suspended">Suspendidos</option>
            </select>
            <input
              className="staff-search"
              type="search"
              placeholder="Buscar por nombre…"
              aria-label="Buscar servidor por nombre"
              value={search}
              maxLength={100}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {notice && (
          <p aria-live="polite" className="form-success">
            {notice}
          </p>
        )}

        {loading ? (
          <LoadingStatus>Cargando servidores…</LoadingStatus>
        ) : servers.length === 0 && !error ? (
          <p className="staff-muted">
            {query
              ? `Ningún servidor coincide con "${query}".`
              : "Todavía no hay servidores."}
          </p>
        ) : (
          servers.length > 0 && (
            <table className="staff-table">
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col" className="numeric">
                    Miembros
                  </th>
                  <th scope="col">Creado</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {servers.map((server) => (
                  <tr key={server.id}>
                    <td>
                      <span className="server-name">
                        <ServerIcon server={server} />
                        <Link to={`/staff/servers/${encodeURIComponent(server.id)}/dossier`}>{server.name}</Link>
                      </span>
                    </td>
                    <td className="numeric">{server.memberCount}</td>
                    <td>
                      <time dateTime={server.createdAt}>
                        {dateFormatter.format(new Date(server.createdAt))}
                      </time>
                    </td>
                    <td>
                      <ServerStatusBadge server={server} />
                    </td>
                    <td>
                      <span className="staff-actions">
                        {server.status === "active" ? (
                          <button
                            className="secondary-button staff-users-suspend"
                            onClick={() => openSuspend(server)}
                            type="button"
                          >
                            Suspender
                          </button>
                        ) : (
                          <button
                            className="secondary-button staff-users-reactivate"
                            onClick={() => openReactivate(server)}
                            type="button"
                          >
                            Reactivar
                          </button>
                        )}
                        <button
                          className="secondary-button staff-users-suspend"
                          onClick={() => setHistoryTarget(server)}
                          type="button"
                          aria-label={`Historial de ${server.name}`}
                        >
                          Historial
                        </button>
                        <button
                          className="danger-button"
                          onClick={() => openDelete(server)}
                          type="button"
                          aria-label={`Eliminar ${server.name}`}
                        >
                          Eliminar
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}

        {!loading && nextCursor && (
          <div className="staff-load-more">
            <button
              className="secondary-button"
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
            >
              {loadingMore && <Spinner />}
              {loadingMore ? "Cargando…" : "Cargar más"}
            </button>
          </div>
        )}
      </section>

      {suspendTarget && (
        <div className="staff-modal-overlay" role="presentation">
          <div
            aria-labelledby="suspend-server-modal-title"
            aria-modal="true"
            className="staff-modal"
            role="dialog"
          >
            <h2 id="suspend-server-modal-title">Suspender servidor</h2>
            <p className="staff-modal-subtitle">
              Vas a suspender <strong>{suspendTarget.name}</strong> (
              {suspendTarget.memberCount}{" "}
              {suspendTarget.memberCount === 1 ? "miembro" : "miembros"}).
              Mientras dure la suspensión nadie podrá acceder, y se cortarán las
              conexiones abiertas. No se borra ningún contenido ni miembro: al
              reactivarlo todo vuelve a estar como antes.
            </p>

            <form onSubmit={submitSuspend}>
              <label className="staff-modal-field">
                <span>Motivo de la suspensión</span>
                <textarea
                  autoFocus
                  disabled={submitting}
                  maxLength={REASON_MAX_LENGTH}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Describí la denuncia que se está investigando"
                  rows={4}
                  value={reason}
                />
              </label>

              {actionError && (
                <p className="form-error" role="alert">
                  {actionError}
                </p>
              )}

              <div className="staff-modal-actions">
                <button
                  className="secondary-button"
                  disabled={submitting}
                  onClick={closeModals}
                  type="button"
                >
                  Cancelar
                </button>
                <button
                  className="danger-button"
                  disabled={submitting}
                  type="submit"
                >
                  {submitting && <Spinner />}
                  {submitting ? "Suspendiendo…" : "Confirmar suspensión"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reactivateTarget && (
        <div className="staff-modal-overlay" role="presentation">
          <div
            aria-labelledby="reactivate-server-modal-title"
            aria-modal="true"
            className="staff-modal"
            role="dialog"
          >
            <h2 id="reactivate-server-modal-title">Reactivar servidor</h2>
            <p className="staff-modal-subtitle">
              Vas a levantar la suspensión de{" "}
              <strong>{reactivateTarget.name}</strong>. Sus miembros recuperan
              el acceso normal.
              {reactivateTarget.suspension && (
                <>
                  {" "}
                  Motivo de la suspensión:{" "}
                  <em>{reactivateTarget.suspension.reason}</em>
                </>
              )}
            </p>

            <form onSubmit={submitReactivate}>
              {actionError && (
                <p className="form-error" role="alert">
                  {actionError}
                </p>
              )}

              <div className="staff-modal-actions">
                <button
                  className="secondary-button"
                  disabled={submitting}
                  onClick={closeModals}
                  type="button"
                >
                  Cancelar
                </button>
                <button
                  className="primary-button"
                  disabled={submitting}
                  type="submit"
                >
                  {submitting && <Spinner />}
                  {submitting ? "Reactivando…" : "Confirmar reactivación"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="staff-modal-overlay" role="presentation">
          <div
            aria-labelledby="delete-server-modal-title"
            aria-modal="true"
            className="staff-modal"
            role="dialog"
          >
            <h2 id="delete-server-modal-title">Eliminar servidor</h2>
            <p className="staff-modal-subtitle">
              Vas a eliminar <strong>{deleteTarget.name}</strong> (
              {deleteTarget.memberCount}{" "}
              {deleteTarget.memberCount === 1 ? "miembro" : "miembros"}) de
              forma <strong>permanente</strong>: se borran el servidor, sus
              canales, mensajes y roles, y no se puede deshacer. Si solo hay que
              investigarlo, suspendelo.
            </p>

            <form onSubmit={submitDelete}>
              <label className="staff-modal-field">
                <span>Motivo de la eliminación</span>
                <textarea
                  autoFocus
                  disabled={submitting}
                  maxLength={REASON_MAX_LENGTH}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Qué término de la plataforma incumple"
                  rows={3}
                  value={reason}
                />
              </label>
              <label className="staff-modal-field">
                <span>
                  Escribí <strong>{deleteTarget.name}</strong> para confirmar
                </span>
                <input
                  autoComplete="off"
                  disabled={submitting}
                  maxLength={100}
                  onChange={(e) => setConfirmationName(e.target.value)}
                  value={confirmationName}
                />
              </label>

              {actionError && (
                <p className="form-error" role="alert">
                  {actionError}
                </p>
              )}

              <div className="staff-modal-actions">
                <button
                  className="secondary-button"
                  disabled={submitting}
                  onClick={closeModals}
                  type="button"
                >
                  Cancelar
                </button>
                <button
                  className="danger-button"
                  disabled={
                    submitting || confirmationName !== deleteTarget.name
                  }
                  type="submit"
                >
                  {submitting && <Spinner />}
                  {submitting ? "Eliminando…" : "Eliminar para siempre"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyTarget && (
        <SuspensionHistoryModal
          server={historyTarget}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </StaffLayout>
  );
}
