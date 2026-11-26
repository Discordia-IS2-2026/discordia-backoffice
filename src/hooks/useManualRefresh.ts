import { useCallback, useEffect, useRef, useState } from "react";

export function useManualRefresh(
  load: (signal: AbortSignal) => Promise<void>,
  {
    paused = false,
    resetKey = "",
  }: { paused?: boolean; resetKey?: string } = {},
) {
  const loader = useRef(load);
  const isPaused = useRef(paused);
  loader.current = load;
  isPaused.current = paused;
  const runRef = useRef<() => void>(() => {});
  const cancelRef = useRef<() => void>(() => {});
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [offline, setOffline] = useState(!navigator.onLine);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;
    setFailed(false);
    setLastUpdated(null);
    setRefreshing(false);

    const run = async () => {
      if (!active || isPaused.current || !navigator.onLine || controller)
        return;
      const request = new AbortController();
      controller = request;
      setRefreshing(true);
      const requestTimeout = window.setTimeout(() => {
        if (active && !request.signal.aborted) {
          setFailed(true);
          request.abort();
        }
      }, 15000);
      try {
        await loader.current(request.signal);
        if (active && !request.signal.aborted) {
          setLastUpdated(new Date());
          setFailed(false);
        }
      } catch {
        if (active && !request.signal.aborted) setFailed(true);
      } finally {
        window.clearTimeout(requestTimeout);
        if (active) {
          controller = null;
          setRefreshing(false);
        }
      }
    };
    runRef.current = () => void run();
    cancelRef.current = () => controller?.abort();
    const connection = () => setOffline(!navigator.onLine);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
    };
  }, [resetKey]);

  useEffect(() => {
    if (paused) cancelRef.current();
  }, [paused]);
  const refresh = useCallback(() => runRef.current(), []);
  return { refreshing, failed, lastUpdated, offline, paused, refresh };
}
