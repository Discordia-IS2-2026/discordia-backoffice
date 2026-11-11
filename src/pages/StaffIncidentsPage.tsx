import { FormEvent, useEffect, useState } from "react";
import { StaffLayout } from "../components/StaffLayout";
import {
  getPlatformStatus,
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
  const [status, setStatus] = useState<Exclude<PlatformStatus, "operational">>("degraded");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    getPlatformStatus()
      .then((result) => setIncidents(result.incidents))
      .catch(() => setError("No se pudieron cargar los incidentes activos."))
      .finally(() => setLoading(false));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const affectedServices = services.split(",").map((service) => service.trim()).filter(Boolean);
    if (!title.trim() || !description.trim() || affectedServices.length === 0) {
      setError("Completá título, descripción y al menos un servicio afectado.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const incident = await publishPlatformIncident({ title: title.trim(), description: description.trim(), affectedServices, status });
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
    setError(null);
    setNotice(null);
    try {
      await resolvePlatformIncident(incident.id);
      setIncidents((current) => current.filter((currentIncident) => currentIncident.id !== incident.id));
      setNotice(`El incidente "${incident.title}" fue resuelto.`);
    } catch {
      setError("No se pudo resolver el incidente.");
    } finally {
      setResolvingId(null);
    }
  }

  return (
    <StaffLayout wide>
      <section className="staff-card">
        <h2>Publicar incidente</h2>
        <form className="stack" onSubmit={handleSubmit}>
          <label>Título<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required /></label>
          <label>Descripción<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} rows={4} required /></label>
          <label>Servicios afectados<input value={services} onChange={(event) => setServices(event.target.value)} placeholder="mensajería, voz" required /></label>
          <label>Estado<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}><option value="degraded">Degradado</option><option value="maintenance">Mantenimiento</option></select></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          {notice && <p className="form-success" role="status">{notice}</p>}
          <button className="primary-button" disabled={submitting || resolvingId !== null} type="submit">{submitting ? "Publicando..." : "Publicar incidente"}</button>
        </form>
      </section>
      <section className="staff-card">
        <h2>Incidentes activos</h2>
        {loading && <p role="status">Cargando incidentes...</p>}
        {!loading && incidents.length === 0 && <p className="staff-muted">No hay incidentes activos.</p>}
        {incidents.map((incident) => (
          <article key={incident.id} className="staff-history">
            <strong>{incident.title}</strong>
            <p>{incident.description}</p>
            <small>{incident.affectedServices.join(", ")} · {incident.status === "maintenance" ? "Mantenimiento" : "Degradado"}</small>
            <button className="primary-button" disabled={resolvingId !== null} onClick={() => handleResolve(incident)} type="button">
              {resolvingId === incident.id ? "Resolviendo..." : "Marcar como resuelto"}
            </button>
          </article>
        ))}
      </section>
    </StaffLayout>
  );
}
