"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NativeSelect } from "@/components/ui/native-select";

/** Whose schedule to show. Changing it keeps the current view and date. */
export function TechFilter({ value, people }: { value: string; people: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <NativeSelect
      aria-label="Show schedule for"
      className="w-auto min-w-44"
      value={value}
      onChange={(e) => {
        const params = new URLSearchParams(searchParams);
        params.set("tech", e.target.value);
        router.push(`${pathname}?${params}`);
      }}
    >
      <option value="all">Everyone</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </NativeSelect>
  );
}
