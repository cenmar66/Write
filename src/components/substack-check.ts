"use client";

import { useEffect } from "react";

const KEY = "write.substack-check";
const EVERY = 30 * 60_000;

export type SubstackCheck = { status: "ok"; checked: number; marked: { id: string; title: string }[] } | { status: "not_connected" } | { status: "error"; error: string };

/** Asks the server to mark documents that are live on Substack as published. */
export async function checkSubstack(): Promise<SubstackCheck> {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {}
  try {
    const res = await fetch("/api/substack/sync", { method: "POST" });
    return (await res.json()) as SubstackCheck;
  } catch {
    return { status: "error", error: "Couldn't reach Substack." };
  }
}

/** Quietly checks Substack when a page opens (at most every 30 minutes), and calls back if anything changed. */
export function useSubstackAutoCheck(onMarked: () => void) {
  useEffect(() => {
    let last = 0;
    try {
      last = Number(localStorage.getItem(KEY) ?? 0);
    } catch {}
    if (Date.now() - last < EVERY) return;
    let live = true;
    checkSubstack().then((r) => {
      if (live && r.status === "ok" && r.marked.length) onMarked();
    });
    return () => {
      live = false;
    };
  }, [onMarked]);
}
