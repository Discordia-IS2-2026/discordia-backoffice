import { FormEvent, useEffect, useState } from "react";
import { StaffLayout } from "../components/StaffLayout";
import { DataRefresh } from "../components/DataRefresh";
import { LoadingStatus } from "../components/LoadingStatus";
import { Spinner } from "../components/Spinner";
import { useManualRefresh } from "../hooks/useManualRefresh";
import {
  listPlatformIncidents,
  deletePlatformIncident,
  publishPlatformIncident,
  resolvePlatformIncident,
  type PlatformIncident,
  type PlatformStatus,
} from "../lib/platformStatusApi";

export function StaffIncidentsPage() {
  const [incidents, setIncidents] = useState<PlatformIncident[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [services, setServices] = useState("");
  const [status, setStatus] =
    useState<Exclude<PlatformStatus, "operational">>("degraded");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolveTarget, setResolveTarget] = useState<PlatformIncident | null>(
    null,
  );
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PlatformIncident | null>(
    null,
  );
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const busy = submitting || resolvingId !== null || deletingId !== null;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const updates = useManualRefresh(
    async (signal) => {
      const rows = await listPlatformIncidents(signal);
      if (signal.aborted) return;
      setIncidents(rows);
      setError(null);
    },
    { paused: loading || busy || !!resolveTarget || !!deleteTarget },
  );

  useEffect(() => {
    listPlatformIncidents()
      .then(setIncidents)
      .catch(() => setError("No se pudieron cargar los incidentes."))
      .finally(() => setLoading(false));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const affectedServices = services
      .split(",")
      .map((service) => service.trim())
      .filter(Boolean);
    if (!title.trim() || !description.trim() || affectedServices.length === 0) {
      setError("Completá título, descripción y al menos un servicio afectado.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const incident = await publishPlatformIncident({
        title: title.trim(),
        description: description.trim(),
        affectedServices,
        status,
      });
      setIncidents((current) => [incident, ...current]);
      setTitle("");
      setDescription("");
      setServices("");
      setNotice("El incidente fue publicado.");
    } catch {
      setError("No se pudo publicar el incidente.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResolve(incident: PlatformIncident) {
    setResolvingId(incident.id);
    setResolveError(null);
    setError(null);
    setNotice(null);
    try {
      const resolved = await resolvePlatformIncident(incident.id);
      setIncidents((current) =>
        current.map((item) => (item.id === resolved.id ? resolved : item)),
      );
      setNotice(`El incidente "${incident.title}" fue resuelto.`);
      setResolveTarget(null);
    } catch {
      setResolveError("No se pudo resolver el incidente.");
    } finally {
      setResolvingId(null);
    }
  }

  async function handleDelete(incident: PlatformIncident) {
    setDeletingId(incident.id);
    setDeleteError(null);
    setError(null);
    setNotice(null);
    try {
      await deletePlatformIncident(incident.id);
      setIncidents((current) =>
        current.filter((item) => item.id !== incident.id),
      );
      setNotice(`El incidente "${incident.title}" fue eliminado.`);
      setDeleteTarget(null);
    } catch {
      setDeleteError("No se pudo eliminar el incidente.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <StaffLayout wide>
      <DataRefresh updates={updates} />
      <section className="staff-card">
        <div className="staff-card-header">
          <div>
            <h2>Publicar incidente</h2>
            <p className="staff-muted">
              Informá qué está pasando y qué servicios están afectados.
            </p>
          </div>
        </div>
        <form className="stack staff-incident-form" onSubmit={handleSubmit}>
          <label>
            Título
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              required
            />
          </label>
          <label>
            Descripción
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={1000}
              rows={4}
              required
            />
          </label>
          <label>
            Servicios afectados
            <input
              value={services}
              onChange={(event) => setServices(event.target.value)}
              placeholder="mensajería, voz"
              required
            />
            <small className="staff-muted">
              Separá los servicios con comas.
            </small>
          </label>
          <fieldset className="staff-incident-status">
            <legend>Estado</legend>
            <div className="staff-actions">
              <button
                className="secondary-button"
                aria-pressed={status === "degraded"}
                onClick={() => setStatus("degraded")}
                type="button"
              >
                Degradado
              </button>
              <button
                className="secondary-button"
                aria-pressed={status === "maintenance"}
                onClick={() => setStatus("maintenance")}
                type="button"
              >
                Mantenimiento
              </button>
            </div>
          </fieldset>
          <div className="staff-incident-form-footer">
            <button className="primary-button" disabled={busy} type="submit">
              {submitting && <Spinner />}
              {submitting ? "Publicando…" : "Publicar incidente"}
            </button>
          </div>
        </form>
      </section>
      <section className="staff-card">
        <div className="staff-card-header">
          <h2>Incidentes</h2>
          {!loading && (
            <span className="staff-muted">
              {incidents.filter((incident) => !incident.resolvedAt).length}{" "}
              activos ·{" "}
              {incidents.filter((incident) => incident.resolvedAt).length}{" "}
              resueltos
            </span>
          )}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="form-success" role="status">
            {notice}
          </p>
        )}
        {loading && <LoadingStatus>Cargando incidentes…</LoadingStatus>}
        {!loading && incidents.length === 0 && (
          <p className="staff-muted">No hay incidentes publicados.</p>
        )}
        {incidents.length > 0 && (
          <div className="staff-users-table-scroll">
            <table
              className="staff-table staff-incidents-table"
              aria-label="Incidentes"
            >
              <thead>
                <tr>
                  <th scope="col">Incidente</th>
                  <th scope="col">Descripción</th>
                  <th scope="col">Servicios afectados</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Publicado</th>
                  <th scope="col">Resuelto el</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {incidents.map((incident) => (
                  <tr key={incident.id}>
                    <td className="staff-incident-detail">
                      <strong>{incident.title}</strong>
                    </td>
                    <td className="staff-incident-description">
                      {incident.description}
                    </td>
                    <td>
                      <div className="staff-incident-services">
                        {incident.affectedServices.map((service, index) => (
                          <span
                            className="staff-role staff-role-user"
                            key={`${service}-${index}`}
                          >
                            {service}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`staff-status ${incident.resolvedAt ? "staff-status-ok" : incident.status === "maintenance" ? "staff-status-pending" : "staff-status-fail"}`}
                      >
                        <span className="staff-status-dot" aria-hidden="true" />
                        {incident.resolvedAt
                          ? "Resuelto"
                          : incident.status === "maintenance"
                            ? "Mantenimiento"
                            : "Degradado"}
                      </span>
                    </td>
                    <td>
                      <time dateTime={incident.createdAt}>
                        {new Date(incident.createdAt).toLocaleString("es-AR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </time>
                    </td>
                    <td>
                      {incident.resolvedAt ? (
                        <time dateTime={incident.resolvedAt}>
                          {new Date(incident.resolvedAt).toLocaleString(
                            "es-AR",
                            { dateStyle: "short", timeStyle: "short" },
                          )}
                        </time>
                      ) : (
                        <span className="staff-history-meta">—</span>
                      )}
                    </td>
                    <td>
                      <div className="staff-actions">
                        {!incident.resolvedAt && (
                          <button
                            className="secondary-button staff-users-reactivate"
                            aria-label={`Resolver incidente: ${incident.title}`}
                            disabled={busy}
                            onClick={() => {
                              setResolveTarget(incident);
                              setResolveError(null);
                            }}
                            type="button"
                          >
                            Resolver
                          </button>
                        )}
                        <button
                          className="danger-button"
                          aria-label={`Eliminar incidente: ${incident.title}`}
                          disabled={busy}
                          onClick={() => {
                            setDeleteTarget(incident);
                            setDeleteError(null);
                          }}
                          type="button"
                        >
                          Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {resolveTarget && (
        <div className="staff-modal-overlay" role="presentation">
          <div
            className="staff-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="resolve-incident-title"
            aria-describedby="resolve-incident-description"
          >
            <h2 id="resolve-incident-title">Resolver incidente</h2>
            <p
              className="staff-modal-subtitle"
              id="resolve-incident-description"
            >
              Vas a marcar <strong>{resolveTarget.title}</strong> como resuelto.
              Dejará de aparecer en los avisos de la web y se conservará en el
              historial.
            </p>
            {resolveError && (
              <p className="form-error" role="alert">
                {resolveError}
              </p>
            )}
            <div className="staff-modal-actions">
              <button
                className="secondary-button"
                disabled={busy}
                onClick={() => setResolveTarget(null)}
                type="button"
              >
                Cancelar
              </button>
              <button
                className="primary-button"
                disabled={busy}
                onClick={() => handleResolve(resolveTarget)}
                type="button"
              >
                {resolvingId && <Spinner />}
                {resolvingId ? "Resolviendo…" : "Confirmar resolución"}
              </button>
            </div>
          </div>
        </div>
      )}
      {deleteTarget && (
        <div className="staff-modal-overlay" role="presentation">
          <div
            className="staff-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-incident-title"
            aria-describedby="delete-incident-description"
          >
            <h2 id="delete-incident-title">Eliminar incidente</h2>
            <p
              className="staff-modal-subtitle"
              id="delete-incident-description"
            >
              Vas a eliminar <strong>{deleteTarget.title}</strong> de forma
              permanente. Esta acción no se puede deshacer.
            </p>
            {deleteError && (
              <p className="form-error" role="alert">
                {deleteError}
              </p>
            )}
            <div className="staff-modal-actions">
              <button
                className="secondary-button"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
                type="button"
              >
                Cancelar
              </button>
              <button
                className="danger-button"
                disabled={busy}
                onClick={() => handleDelete(deleteTarget)}
                type="button"
              >
                {deletingId && <Spinner />}
                {deletingId ? "Eliminando…" : "Confirmar eliminación"}
              </button>
            </div>
          </div>
        </div>
      )}
    </StaffLayout>
  );
}
