import { useEffect, useRef, useState } from "react";
import { StaffLayout } from "../components/StaffLayout";
import { listStaffServers, StaffServer } from "../lib/staffServersApi";

const SEARCH_DEBOUNCE_MS = 300;
const PAGE_SIZE = 25;

const dateFormatter = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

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

export function StaffServersPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [servers, setServers] = useState<StaffServer[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Query vigente: si cambia mientras se carga otra página, esa respuesta se descarta.
  const currentQuery = useRef(query);
  currentQuery.current = query;

  useEffect(() => {
    const timeout = setTimeout(() => setQuery(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [search]);

  // Cada busqueda nueva reinicia el listado; el AbortController descarta respuestas viejas.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    listStaffServers({ q: query, limit: PAGE_SIZE }, controller.signal)
      .then((page) => {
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
  }, [query]);

  async function loadMore() {
    if (!nextCursor) return;
    const requestedQuery = query;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await listStaffServers({ q: requestedQuery, cursor: nextCursor, limit: PAGE_SIZE });
      if (currentQuery.current !== requestedQuery) return;
      setServers((current) => [...current, ...page.data]);
      setNextCursor(page.nextCursor);
    } catch {
      setError("No se pudieron cargar más servidores.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <StaffLayout wide>
      <section className="staff-card">
        <div className="staff-card-header">
          <h2>Servidores de la plataforma</h2>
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

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <p className="staff-muted">Cargando servidores…</p>
        ) : servers.length === 0 && !error ? (
          <p className="staff-muted">
            {query ? `Ningún servidor coincide con "${query}".` : "Todavía no hay servidores."}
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
                </tr>
              </thead>
              <tbody>
                {servers.map((server) => (
                  <tr key={server.id}>
                    <td>
                      <span className="server-name">
                        <ServerIcon server={server} />
                        {server.name}
                      </span>
                    </td>
                    <td className="numeric">{server.memberCount}</td>
                    <td>
                      <time dateTime={server.createdAt}>
                        {dateFormatter.format(new Date(server.createdAt))}
                      </time>
                    </td>
                    <td>
                      <span className="staff-status staff-status-ok">
                        <span className="staff-status-dot" aria-hidden="true" />
                        Activo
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
              {loadingMore ? "Cargando…" : "Cargar más"}
            </button>
          </div>
        )}
      </section>
    </StaffLayout>
  );
}
