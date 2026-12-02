"use client";

import { useSyncExternalStore } from "react";
import { api, isSignedIn } from "./ui";

/** What the signed-in listener follows, shared by every Follow menu on the page (one request). */
type State = { signedIn: boolean; rjIds: Set<string>; programmeIds: Set<string> } | null;

let state: State = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load() {
  loading ??= (async () => {
    try {
      if (!(await isSignedIn())) {
        state = { signedIn: false, rjIds: new Set(), programmeIds: new Set() };
      } else {
        const mine = await api<{ rjIds: string[]; programmeIds: string[] }>("/follows/mine");
        state = { signedIn: true, rjIds: new Set(mine.rjIds), programmeIds: new Set(mine.programmeIds) };
      }
    } catch {
      state = { signedIn: false, rjIds: new Set(), programmeIds: new Set() };
    }
    emit();
  })();
  return loading;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void load();
  return () => listeners.delete(listener);
}

export function useFollows(): State {
  return useSyncExternalStore(subscribe, () => state, () => null);
}

/** Follow or unfollow an RJ or a programme; updates every menu at once. */
export async function setFollow(kind: "rj" | "programme", id: string, follow: boolean) {
  const path = kind === "rj" ? `/follows/${id}` : `/follows/programme/${id}`;
  await api(path, { method: follow ? "POST" : "DELETE" });
  if (!state) return;
  const set = new Set(kind === "rj" ? state.rjIds : state.programmeIds);
  if (follow) set.add(id);
  else set.delete(id);
  state = kind === "rj" ? { ...state, rjIds: set } : { ...state, programmeIds: set };
  emit();
}
