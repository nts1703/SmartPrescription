"use client";
import { useCallback, useEffect, useState } from "react";
import { live, message } from "./live-api";

// Keep results tied to their request so a navigation or retry immediately hides stale data.
export function useResource<T>(request: () => Promise<T>) {
  const [generation, setGeneration] = useState(0);
  const [result, setResult] = useState<{
    request: typeof request;
    generation: number;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    let active = true;
    request().then(
      (data) => {
        if (active) setResult({ request, generation, data });
      },
      (cause) => {
        if (active) setResult({ request, generation, error: message(cause) });
      },
    );
    return () => {
      active = false;
    };
  }, [request, generation]);
  const current =
    result?.request === request && result.generation === generation
      ? result
      : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: !current,
    reload: () => setGeneration((n) => n + 1),
  };
}

export function useEndpoint<T>(url: string) {
  return useResource(useCallback(() => live<T>(url), [url]));
}
