"use client";

import { useEffect, useState } from "react";
import { archRoomsNow, hasInterior, loadArchRooms, type ArchRooms } from "./hospitalArchData";
import type { LevelId } from "./hospital";

/** A level's rooms from the architectural model (null while they load, or for none). */
export function useArchRooms(id: LevelId | null): ArchRooms | null {
  const [rooms, setRooms] = useState<ArchRooms | null>(() => (id ? archRoomsNow(id) : null));
  useEffect(() => {
    if (!id || !hasInterior(id)) return;
    let live = true;
    loadArchRooms(id).then(
      (r) => live && setRooms(r),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [id]);
  return id && rooms?.id === id ? rooms : null;
}
