import { useEffect, useRef, useState } from "react";
import type { ServiceInfo, SystemMetrics } from "@zkshared";
import { api } from "../lib/api";

export interface MetricsHistory {
  cpu: number[];
  memory: number[];
  rx: number[];
  tx: number[];
}

const MAX_SAMPLES = 60;

/** Polling de métricas a cada 2s (alinhado ao coletor do servidor) + histórico p/ sparklines. */
export function useMetrics() {
  const [current, setCurrent] = useState<SystemMetrics | null>(null);
  const [services, setServices] = useState<ServiceInfo[]>([]);
  const [history, setHistory] = useState<MetricsHistory>({ cpu: [], memory: [], rx: [], tx: [] });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    async function load() {
      try {
        const m = await api.metrics();
        const s = await api.services();
        if (!aliveRef.current) return;
        setCurrent(m.current);
        setServices(s.services);
        setError(null);
        setHistory((h) => ({
          cpu: [...h.cpu, m.current.cpu.percent].slice(-MAX_SAMPLES),
          memory: [...h.memory, m.current.memory.percent].slice(-MAX_SAMPLES),
          rx: [...h.rx, m.current.network.rxBytesPerSec].slice(-MAX_SAMPLES),
          tx: [...h.tx, m.current.network.txBytesPerSec].slice(-MAX_SAMPLES),
        }));
      } catch (e) {
        if (aliveRef.current) setError(e instanceof Error ? e.message : "falha de conexão");
      } finally {
        if (aliveRef.current) setLoading(false);
      }
    }
    void load();
    const timer = setInterval(() => void load(), 2000);
    return () => {
      aliveRef.current = false;
      clearInterval(timer);
    };
  }, []);

  return { current, services, history, error, loading };
}
