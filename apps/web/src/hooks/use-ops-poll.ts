"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

const POLL_MS = 20_000;

export function useOpsPoll<T>(key: string[], url: string, enabled = true) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const onVisibility = () => setVisible(document.visibilityState === "visible");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return useQuery({
    queryKey: key,
    queryFn: async () => {
      const response = await fetch(url, { credentials: "same-origin" });
      if (!response.ok) {
        throw new Error(`Request failed (${response.status})`);
      }
      return (await response.json()) as T;
    },
    enabled,
    refetchInterval: visible ? POLL_MS : false,
    refetchIntervalInBackground: false,
  });
}
