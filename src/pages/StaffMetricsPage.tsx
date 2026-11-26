import { useEffect, useState } from "react";
import { StaffLayout } from "../components/StaffLayout";
import { DataRefresh } from "../components/DataRefresh";
import { LoadingStatus } from "../components/LoadingStatus";
import { useManualRefresh } from "../hooks/useManualRefresh";
import { StaffMetricsChart } from "../components/StaffMetricsChart";
import { getPlatformMetrics } from "../lib/staffMetricsApi";
import type {
  PlatformMetrics,
  PlatformMetricsPeriod,
} from "../lib/staffMetricsApi";

const periods: { value: PlatformMetricsPeriod; label: string }[] = [
  { value: "7d", label: "7 días" },
  { value: "30d", label: "30 días" },
  { value: "90d", label: "90 días" },
];

export function StaffMetricsPage() {
  const [period, setPeriod] = useState<PlatformMetricsPeriod>("7d");
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const updates = useManualRefresh(
    async (signal) => {
      const result = await getPlatformMetrics(period, signal);
      if (signal.aborted) return;
      setMetrics(result);
      setError(false);
    },
    { paused: loading, resetKey: period },
  );

  useEffect(() => {
    const controller = new AbortController();
    setMetrics(null);
    setError(false);
    setLoading(true);
    void (async () => {
      try {
        const result = await getPlatformMetrics(period, controller.signal);
        if (!controller.signal.aborted) setMetrics(result);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [period]);

  return (
    <StaffLayout>
      <DataRefresh updates={updates} />
      <section className="staff-card" aria-labelledby="platform-metrics-title">
        <h2 id="platform-metrics-title">Métricas de la plataforma</h2>
        <div
          className="staff-metrics-periods"
          role="group"
          aria-label="Período de actividad"
        >
          {periods.map(({ value, label }) => (
            <button
              key={value}
              className="secondary-button"
              type="button"
              aria-pressed={period === value}
              onClick={() => setPeriod(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {loading && <LoadingStatus>Cargando métricas…</LoadingStatus>}
        {error && (
          <p role="alert">No pudimos cargar las métricas de la plataforma.</p>
        )}
        {metrics && !loading && (
          <>
            <dl className="staff-metrics-values">
              <div>
                <dt>Usuarios activos</dt>
                <dd>{metrics.activeUsers}</dd>
              </div>
              <div>
                <dt>Servidores creados</dt>
                <dd>{metrics.serversCreated}</dd>
              </div>
              <div>
                <dt>Mensajes enviados</dt>
                <dd>{metrics.messagesSent}</dd>
              </div>
            </dl>
            {metrics.daily ? (
              <div className="staff-metrics-charts">
                {(
                  [
                    ["Usuarios activos", "activeUsers"],
                    ["Servidores creados", "serversCreated"],
                    ["Mensajes enviados", "messagesSent"],
                  ] as const
                ).map(([title, field]) => (
                  <StaffMetricsChart
                    key={`${period}-${field}`}
                    title={title}
                    points={metrics.daily!.map((point) => ({
                      date: point.date,
                      value: point[field],
                    }))}
                  />
                ))}
                <p className="staff-metrics-note">
                  Actividad por día. El primer y último día pueden ser
                  parciales.
                </p>
              </div>
            ) : (
              <p role="status">El desglose diario no está disponible.</p>
            )}
          </>
        )}
      </section>
    </StaffLayout>
  );
}
