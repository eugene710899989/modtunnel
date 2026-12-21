"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError, api } from "@/lib/api";

export function useApi<T>(path: string | null, options?: { pollMs?: number }) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState<ApiClientError | null>(null);
  const [tick, setTick] = useState(0);
  const dataRef = useRef<T | null>(null);
  dataRef.current = data;

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    if (dataRef.current === null) setLoading(true);
    setError(null);
    api<T>(path, { signal: controller.signal })
      .then((result) => {
        setData(result);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof ApiClientError
            ? err
            : new ApiClientError("UNKNOWN_ERROR", err instanceof Error ? err.message : "未知错误", 0),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, tick]);

  useEffect(() => {
    if (!path || !options?.pollMs) return;
    const timer = window.setInterval(() => setTick((t) => t + 1), options.pollMs);
    return () => window.clearInterval(timer);
  }, [path, options?.pollMs]);

  const refetch = useCallback(() => {
    setTick((t) => t + 1);
  }, []);

  return { data, loading, error, refetch, setData };
}
