import { EntityState, provideExport, stateNumber } from "@aicore8/lib/client";
import { readFinite } from "@aicore8/lib/shared";
import { EVENTS, FUEL_BAG } from "common/fuel";

/**
 * LegacyFuel, ps-fuel, cdn-fuel and qb-fuel client exports (`provide`d): `GetFuel(vehicle)` reads the `fuel` bag
 * (0-100, 100 for a vehicle without one), `SetFuel(vehicle, level)` asks the server (`server/compat.ts` decides).
 * Idea from Kora's kora_fuel (GPL-3.0).
 */
const fuelState = new EntityState(FUEL_BAG, stateNumber);

const getFuel = (vehicle: unknown): number | undefined =>
  typeof vehicle === "number" && DoesEntityExist(vehicle)
    ? (fuelState.get(vehicle) ?? 100)
    : undefined;

function setFuel(vehicle: unknown, level: unknown): void {
  const value = readFinite(level);
  if (typeof vehicle !== "number" || value === null) return;
  if (!DoesEntityExist(vehicle) || !NetworkGetEntityIsNetworked(vehicle))
    return;
  emitNet(EVENTS.setFuel, NetworkGetNetworkIdFromEntity(vehicle), value);
}

for (const name of ["LegacyFuel", "ps-fuel", "cdn-fuel", "qb-fuel"]) {
  provideExport(name, "GetFuel", getFuel);
  provideExport(name, "SetFuel", setFuel);
}
