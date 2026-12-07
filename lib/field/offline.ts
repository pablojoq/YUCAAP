"use client";
import { openDB } from "idb";
import type { Command, Workspace } from "./domain";
const database = () =>
  openDB("yucaapp-field-v3", 1, {
    upgrade(db) {
      db.createObjectStore("queue", { keyPath: "clientId" });
    },
  });
export type QueuedCommand = {
  clientId: string;
  actorId: string;
  organizationId: string;
  command: Command;
};
export async function enqueue(workspace: Workspace, command: Command) {
  const db = await database();
  await db.put("queue", {
    clientId: command.clientId,
    actorId: workspace.actorId,
    organizationId: workspace.organizationId,
    command,
  });
}
export async function queued(
  actorId: string,
  organizationId: string,
): Promise<QueuedCommand[]> {
  const db = await database();
  return (await db.getAll("queue")).filter(
    (q) => q.actorId === actorId && q.organizationId === organizationId,
  );
}
export async function dequeue(id: string) {
  const db = await database();
  await db.delete("queue", id);
}
export const cacheKey = (actorId: string, organizationId: string) =>
  `yucaapp-field:${actorId}:${organizationId}`;
export function cacheWorkspace(state: Workspace) {
  localStorage.setItem(
    cacheKey(state.actorId, state.organizationId),
    JSON.stringify(state),
  );
  localStorage.setItem(
    "yucaapp-active",
    JSON.stringify([state.actorId, state.organizationId]),
  );
}
export function readCached(
  actorId?: string,
  organizationId?: string,
): Workspace | null {
  try {
    const active = JSON.parse(localStorage.getItem("yucaapp-active") ?? "null");
    const actor = actorId ?? active?.[0],
      org = organizationId ?? active?.[1];
    if (!actor || !org) return null;
    const state = JSON.parse(
      localStorage.getItem(cacheKey(actor, org)) ?? "null",
    );
    return state?.actorId === actor &&
      state?.organizationId === org &&
      Array.isArray(state.lots)
      ? state
      : null;
  } catch {
    return null;
  }
}
export async function clearFieldCache(preserveQueue = true) {
  sessionStorage.removeItem("yuca-password-user");
  for (const key of Object.keys(localStorage))
    if (key.startsWith("yucaapp-field:") || key === "yucaapp-active")
      localStorage.removeItem(key);
  const db = await database();
  if (!preserveQueue) await db.clear("queue");
  if ("caches" in window)
    for (const name of await caches.keys())
      if (name.startsWith("yucaapp")) await caches.delete(name);
}
