import {
  aiLog,
  coordsOf,
  entityCoords,
  inventory,
  isNear,
  nearestVehicleTo,
  notify,
  progressFor,
} from "@aicore8/lib/server";
import type { UsedItem } from "@aicore8/shared";
import { Locale } from "common";
import { JERRYCAN_ITEM } from "common/fuel";
import { isElectric, pay, settings } from "./content";
import { stationAt } from "./nozzles";
import { engineRuns } from "./refuel";
import { fuelOf, fuelState, persist } from "./tank";

/**
 * The jerry can (kora_fuel GPL-3.0 / whip_fuel LGPL-3.0): a usable item whose metadata `fuel` is how full it is
 * (0-100; none: full, as a can handed out or bought). Used inside a station it fills up there (paid at the station's
 * price, per percent of a tank it takes); used elsewhere it pours into the nearest vehicle within reach. A full can
 * holds the panel's `jerrycanCapacity` percent of a tank. The server times both, then finds the can again (same slot,
 * same level) before anything changes.
 */
const POUR_MS = 4000;
const REACH = 3;
const POUR_ANIM = { dict: "weapons@misc@jerrycan@", clip: "fire", flag: 49 };
const busy = new Set<number>();

const levelOf = (metadata: Record<string, unknown>): number =>
  typeof metadata.fuel === "number"
    ? Math.min(100, Math.max(0, metadata.fuel))
    : 100;

/** The can at the slot it was used from, still at the level it had then. */
function sameCan(source: number, item: UsedItem): boolean {
  const stack = inventory.itemsBySlot(source)[item.slot];
  return (
    stack?.name === JERRYCAN_ITEM &&
    levelOf(stack.metadata) === levelOf(item.metadata)
  );
}

const setLevel = (source: number, item: UsedItem, level: number) =>
  inventory.setItemMetadata(source, item.slot, {
    ...item.metadata,
    fuel: Math.round(level * 100) / 100,
  });

async function fill(source: number, item: UsedItem): Promise<void> {
  const level = levelOf(item.metadata);
  if (level >= 100) return notify(source, Locale("FUEL_CAN_FULL"), "info");
  const station = stationAt(coordsOf(source));
  if (!station) return;
  const percent = Math.ceil(
    ((100 - level) / 100) * settings.value.jerrycanCapacity,
  );
  const done = await progressFor(source, {
    label: Locale("FUEL_CAN_FILLING"),
    duration: Math.max(
      1000,
      percent * settings.value.refuelSecondsPerLiter * 1000,
    ),
  });
  if (!done) return;
  if (!sameCan(source, item) || stationAt(coordsOf(source))?.id !== station.id)
    return notify(source, Locale("FUEL_ERR_FAR"), "error");
  const price = Math.ceil(percent * station.price);
  if (!pay(source, price, `jerrycan:${station.id}`))
    return notify(source, Locale("FUEL_ERR_MONEY"), "error");
  setLevel(source, item, 100);
  aiLog("refuels", `filled a jerry can for $${price} at ${station.id}`, {
    source,
    metadata: { station: station.id, percent, price },
  });
  notify(source, Locale("FUEL_CAN_FILLED", price), "success");
}

async function pour(source: number, item: UsedItem): Promise<void> {
  const level = levelOf(item.metadata);
  if (level <= 0) return notify(source, Locale("FUEL_CAN_EMPTY"), "error");
  const vehicle = nearestVehicleTo(source, REACH);
  if (!vehicle) return notify(source, Locale("FUEL_ERR_NO_VEHICLE"), "error");
  if (isElectric(vehicle))
    return notify(source, Locale("FUEL_ERR_ELECTRIC"), "error");
  if (engineRuns(vehicle))
    return notify(source, Locale("FUEL_ERR_ENGINE"), "error");
  if ((fuelOf(vehicle) ?? 100) >= 100)
    return notify(source, Locale("FUEL_ERR_FULL"), "info");
  const done = await progressFor(source, {
    label: Locale("FUEL_CAN_POURING"),
    duration: POUR_MS,
    anim: POUR_ANIM,
    face: entityCoords(vehicle),
  });
  if (!done) return;
  if (
    !DoesEntityExist(vehicle) ||
    !isNear(source, entityCoords(vehicle), REACH + 1) ||
    !sameCan(source, item)
  )
    return notify(source, Locale("FUEL_ERR_FAR"), "error");
  if (engineRuns(vehicle))
    return notify(source, Locale("FUEL_ERR_ENGINE"), "error");
  const before = fuelOf(vehicle) ?? 100;
  const capacity = settings.value.jerrycanCapacity;
  const inCan = (level / 100) * capacity;
  const poured = Math.min(inCan, 100 - before);
  if (poured <= 0) return notify(source, Locale("FUEL_ERR_FULL"), "info");
  // The tank first, then the can: a can is never emptied into a vehicle that did not take it.
  const after = Math.min(100, before + poured);
  fuelState.set(vehicle, after);
  persist(vehicle, after, before);
  setLevel(source, item, ((inCan - poured) / capacity) * 100);
  aiLog("refuels", `poured ${Math.round(poured)} from a jerry can`, {
    source,
  });
  notify(source, Locale("FUEL_CAN_POURED", Math.round(poured)), "success");
}

inventory.registerUsableItem(JERRYCAN_ITEM, (source, item) => {
  if (busy.has(source)) return false;
  if (GetVehiclePedIsIn(GetPlayerPed(String(source)), false) !== 0) {
    notify(source, Locale("FUEL_ERR_ON_FOOT"), "error");
    return false;
  }
  busy.add(source);
  const work = stationAt(coordsOf(source))
    ? fill(source, item)
    : pour(source, item);
  void work.finally(() => busy.delete(source));
  // The can stays: it is filled again at a station.
  return false;
});
