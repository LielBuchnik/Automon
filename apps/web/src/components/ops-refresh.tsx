"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LastUpdated } from "@/components/last-updated";

const POLL_MS = 20_000;

/** Soft-refresh operational RSC pages without full reload; pauses when tab is hidden. */
export function OpsRefresh() {
  const router = useRouter();
  const [updatedAt, setUpdatedAt] = useState<Date | null>(() => new Date());
  const [isFetching, setIsFetching] = useState(false);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      setIsFetching(true);
      router.refresh();
      setUpdatedAt(new Date());
      setIsFetching(false);
    };
    const id = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(id);
  }, [router]);

  return (
    <LastUpdated
      updatedAt={updatedAt}
      isFetching={isFetching}
      onRefresh={() => {
        setIsFetching(true);
        router.refresh();
        setUpdatedAt(new Date());
        setIsFetching(false);
      }}
    />
  );
}
