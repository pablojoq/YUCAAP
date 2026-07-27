"use client";

import { useEffect } from "react";
import { queuedExecutions, removeQueuedExecution } from "@/lib/offline-queue";

export function QueueSync() {
  useEffect(() => {
    async function flush() {
      if (!navigator.onLine) return;
      for (const item of await queuedExecutions()) {
        const response = await fetch("/api/executions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(item),
        }).catch(() => null);
        if (response?.ok) await removeQueuedExecution(item.clientId);
      }
    }
    void flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);
  return null;
}
