import type { useManualRefresh } from "../hooks/useManualRefresh";
import { Spinner } from "./Spinner";

const time = new Intl.DateTimeFormat("es-AR", { timeStyle: "medium" });

export function DataRefresh({
  updates,
}: {
  updates: ReturnType<typeof useManualRefresh>;
}) {
  return (
    <section className="staff-live-updates" aria-label="Actualización de datos">
      <div>
        <span className="staff-live-label">Actualización de datos</span>
        <p
          role={updates.refreshing ? "status" : undefined}
          className={
            updates.failed || updates.offline ? "form-error" : "staff-muted"
          }
        >
          {updates.offline ? (
            "Sin conexión. Reconectate para actualizar."
          ) : updates.paused ? (
            "Esperando a que termine la operación en curso."
          ) : updates.refreshing ? (
            "Actualizando datos…"
          ) : updates.failed ? (
            "No se pudo actualizar. Conservamos los datos; volvé a intentar."
          ) : updates.lastUpdated ? (
            <>
              Última actualización:{" "}
              <time dateTime={updates.lastUpdated.toISOString()}>
                {time.format(updates.lastUpdated)}
              </time>
            </>
          ) : (
            "Consultá los últimos cambios con Actualizar ahora."
          )}
        </p>
      </div>
      <button
        className="secondary-button"
        type="button"
        onClick={updates.refresh}
        disabled={updates.refreshing || updates.paused || updates.offline}
        aria-busy={updates.refreshing}
      >
        {updates.refreshing && <Spinner />}
        Actualizar ahora
      </button>
    </section>
  );
}
