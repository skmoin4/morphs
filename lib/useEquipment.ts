"use client";

import { useEffect, useState } from "react";
import { hasInterior } from "./hospitalArchData";
import { equipUrl, type EquipFile } from "./hospitalEquipment";
import type { LevelId } from "./hospital";

const files = new Map<string, Promise<EquipFile | null>>();
const ready = new Map<string, EquipFile | null>();

/** A level's equipment if it has loaded (undefined: not yet asked for or still loading). */
export const equipmentNow = (id: LevelId): EquipFile | null | undefined => ready.get(id);

export function loadEquipment(id: LevelId): Promise<EquipFile | null> {
  let p = files.get(id);
  if (!p) {
    p = fetch(equipUrl(id))
      .then((r) => (r.ok ? (r.json() as Promise<EquipFile>) : null))
      .catch(() => null)
      .then((f) => {
        ready.set(id, f);
        return f;
      });
    files.set(id, p);
  }
  return p;
}

/** A level's illustrative medical equipment (null while it loads, or for none). */
export function useEquipment(id: LevelId | null): EquipFile | null {
  const [file, setFile] = useState<EquipFile | null>(() => (id ? (ready.get(id) ?? null) : null));
  useEffect(() => {
    if (!id || !hasInterior(id)) return;
    let live = true;
    loadEquipment(id).then((f) => live && setFile(f));
    return () => {
      live = false;
    };
  }, [id]);
  return id && file?.id === id ? file : null;
}
