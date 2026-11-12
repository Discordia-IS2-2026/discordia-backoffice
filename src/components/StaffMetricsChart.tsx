import { useId, useState } from "react";

export function StaffMetricsChart({ title, points }: {
  title: string;
  points: { date: string; value: number }[];
}) {
  const titleId = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((point) => point.value));
  const ticks = [...new Set(Array.from({ length: 5 }, (_, index) => Math.round(max * index / 4)))];
  const coordinates = points.map((point, index) => ({
    x: 64 + index / Math.max(1, points.length - 1) * 520,
    y: 168 - point.value / max * 136,
  }));
  const active = selected === null ? null : points[selected];
  const position = selected === null ? null : coordinates[selected];
  const dateLabel = (date: string) => date.split("-").reverse().join("/");

  return (
    <section className="staff-metrics-chart" aria-labelledby={titleId}>
      <h3 id={titleId}>{title}</h3>
      <div className="staff-metrics-plot">
        <svg viewBox="0 0 600 216" role="img" aria-label={`${title} por día`} onMouseLeave={() => setSelected(null)}>
          <text x="64" y="18" className="staff-chart-label">Cantidad</text>
          {ticks.map((value) => {
            const y = 168 - value / max * 136;
            return <g key={value}>
              <line x1="64" y1={y} x2="584" y2={y} className="staff-chart-grid" />
              <text x="56" y={y} textAnchor="end" dominantBaseline="middle" className="staff-chart-label">{value}</text>
            </g>;
          })}
          <path d="M64 32V168H584" className="staff-chart-axis" />
          <polyline points={coordinates.map(({ x, y }) => `${x},${y}`).join(" ")} className="staff-chart-series" />
          {position && <g className="staff-chart-guides" pointerEvents="none">
            <line x1={position.x} y1="32" x2={position.x} y2="168" />
            <line x1="64" y1={position.y} x2="584" y2={position.y} />
          </g>}
          {coordinates.map(({ x, y }, index) => {
            const left = index === 0 ? 64 : (coordinates[index - 1]!.x + x) / 2;
            const right = index === coordinates.length - 1 ? 584 : (x + coordinates[index + 1]!.x) / 2;
            const point = points[index]!;
            return <g key={point.date} tabIndex={0} aria-label={`${dateLabel(point.date)}: ${point.value}`}
              onMouseEnter={() => setSelected(index)} onFocus={() => setSelected(index)} onBlur={() => setSelected(null)}
              onKeyDown={(event) => { if (event.key === "Escape") setSelected(null); }}>
              <rect x={left} y="32" width={right - left} height="136" fill="transparent" />
              <circle cx={x} cy={y} r={selected === index ? 5 : 3} className="staff-chart-point" />
            </g>;
          })}
          <text x="64" y="188" className="staff-chart-label">{points[0] && dateLabel(points[0].date)}</text>
          {points.length > 1 && <text x="584" y="188" textAnchor="end" className="staff-chart-label">{dateLabel(points[points.length - 1]!.date)}</text>}
          <text x="324" y="208" textAnchor="middle" className="staff-chart-label">Fecha</text>
        </svg>
        {active && <div role="tooltip" className="staff-chart-tooltip">
          <strong>{dateLabel(active.date)}</strong><span>{title}: {active.value}</span>
        </div>}
      </div>
    </section>
  );
}
