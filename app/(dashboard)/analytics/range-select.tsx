"use client";

import { useRouter } from "next/navigation";

export function RangeSelect({ rangeDays }: { rangeDays: 7 | 30 | 90 }) {
  const router = useRouter();
  return (
    <select
      aria-label="Date range"
      style={{ width: "auto", minHeight: 44 }}
      value={rangeDays}
      onChange={(e) => router.push(`/analytics?range=${e.target.value}`)}
    >
      <option value="7">Last 7 days</option>
      <option value="30">Last 30 days</option>
      <option value="90">Last 90 days</option>
    </select>
  );
}
