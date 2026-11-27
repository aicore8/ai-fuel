import { onClientEvent, vehicleNearPlayer } from "@aicore8/lib/server";
import { readFinite, readId } from "@aicore8/lib/shared";
import { EVENTS } from "common/fuel";
import { fuelOf, fuelState, persist } from "./tank";

/**
 * Client `SetFuel` of LegacyFuel, ps-fuel, cdn-fuel and qb-fuel (`client/compat.ts`) asks here. Lowering the fuel of
 * a vehicle within 10 m is always taken; raising it only for a vehicle that has no fuel yet or was created in the
 * last 15 s (a garage or job script setting up the car it just spawned), never a free refill later. Exports from
 * Kora's kora_fuel compat (GPL-3.0); the raise rule is ours.
 */

const SETUP_WINDOW_MS = 15_000;
const created = new Map<number, number>();
on("entityCreated", (entity: number) => {
  if (DoesEntityExist(entity) && GetEntityType(entity) === 2)
    created.set(entity, GetGameTimer());
});
on("entityRemoved", (entity: number) => created.delete(entity));

onClientEvent(
  EVENTS.setFuel,
  {
    args: ([netId, fuel]) => {
      const id = readId(netId);
      const level = readFinite(fuel);
      return id !== null && level !== null
        ? [id, Math.min(100, Math.max(0, level))]
        : null;
    },
    rate: { count: 4, windowMs: 1000 },
  },
  (source, netId, fuel) => {
    const vehicle = vehicleNearPlayer(source, netId, { metres: 10 });
    if (!vehicle) return;
    const before = fuelOf(vehicle);
    const fresh =
      GetGameTimer() - (created.get(vehicle) ?? -SETUP_WINDOW_MS) <
      SETUP_WINDOW_MS;
    if (before !== null && fuel > before && !fresh) return;
    if (before === fuel) return;
    fuelState.set(vehicle, fuel);
    persist(vehicle, fuel, before);
  },
);
