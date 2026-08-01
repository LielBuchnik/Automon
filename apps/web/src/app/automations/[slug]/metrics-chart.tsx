"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function MetricsChart({
  points,
  metricName,
  unit,
}: {
  points: Array<{ at: string; value: number }>;
  metricName: string;
  unit: string | null;
}) {
  if (points.length === 0) {
    return <p className="text-sm text-ink-500">No points in this range.</p>;
  }

  const data = points.map((p) => ({
    ...p,
    label: new Date(p.at).toLocaleString(),
  }));

  return (
    <div className="h-72 w-full" role="img" aria-label={`${metricName} over time`}>
      <p className="sr-only">
        {metricName}
        {unit ? ` (${unit})` : ""}: {points.length} points from {data[0]!.label} to{" "}
        {data[data.length - 1]!.label}. Latest value {points[points.length - 1]!.value}.
      </p>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis dataKey="label" hide />
          <YAxis width={48} />
          <Tooltip formatter={(value) => [`${value}${unit ? ` ${unit}` : ""}`, metricName]} />
          <Line type="monotone" dataKey="value" stroke="#0f172a" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
