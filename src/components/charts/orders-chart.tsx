"use client";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface OrdersPoint {
  date: string;
  full: number;
  sample: number;
  ma7: number;
}

export function OrdersChart({ data, target }: { data: OrdersPoint[]; target: number }) {
  const rows = data.map((d) => ({ ...d, target, label: d.date.slice(5) }));
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid stroke="#ece5d6" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6f6a61" }} interval="preserveStartEnd" tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#6f6a61" }} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={{ fontSize: 12, borderColor: "#e4dccb" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="full" name="Tam boy" stackId="o" fill="#2f5d62" isAnimationActive={false} />
          <Bar dataKey="sample" name="Numune" stackId="o" fill="#b08d57" radius={[2, 2, 0, 0]} isAnimationActive={false} />
          <Line dataKey="ma7" name="7 gün ort. (tam boy)" stroke="#6e2f3a" strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line dataKey="target" name="Günlük hedef" stroke="#2b2a28" strokeDasharray="4 4" strokeWidth={1} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
