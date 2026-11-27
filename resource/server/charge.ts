import {
  aiLog,
  entityCoords,
  isNear,
  notify,
  onClientCallback,
  progressFor,
  vehicleNearPlayer,
} from "@aicore8/lib/server";
import { distance, fail, readId, readInt, readText } from "@aicore8/lib/shared";
import type { ActionResult } from "@aicore8/shared";
import { Locale } from "common";
import { CHARGE_REACH, EVENTS } from "common/fuel";
import { chargers, isElectric, pay, settings } from "./content";
import { engineRuns } from "./refuel";
import { fuelOf, fuelState, persist } from "./tank";

/**
 * Charging an electric vehicle at a charger (kora_fuel's EV charging, GPL-3.0): the player stands at the charger, the
 * vehicle is within its reach; the server times the charge (lib `progressFor`), checks both again and charges the
 * accounts at the charger's price. The battery is the same `fuel` bag.
 */
const near = (source: number, id: string, netId: number) => {
  const charger = chargers.get(id);
  if (!charger || !isNear(source, charger, 3)) return null;
  const vehicle = vehicleNearPlayer(source, netId, {
    metres: CHARGE_REACH + 2,
  });
  if (!vehicle || distance(entityCoords(vehicle), charger) > CHARGE_REACH + 1)
    return null;
  return { charger, vehicle };
};

onClientCallback(
  EVENTS.charge,
  {
    args: ([id, netId, target]) => {
      const text = readText(id, 64);
      const net = readId(netId);
      const to = readInt(target, 1, 100);
      return text && net !== null && to !== null ? [text, net, to] : null;
    },
    lock: true,
  },
  async (source, id, netId, target): Promise<ActionResult> => {
    const first = near(source, id, netId);
    if (!first) return fail("FUEL_ERR_FAR");
    if (!isElectric(first.vehicle)) return fail("FUEL_ERR_NOT_ELECTRIC");
    if (engineRuns(first.vehicle)) return fail("FUEL_ERR_ENGINE");
    const missing = target - (fuelOf(first.vehicle) ?? 0);
    if (Math.floor(missing) <= 0) return fail("FUEL_ERR_CHARGED");
    const done = await progressFor(source, {
      label: Locale("FUEL_CHARGING"),
      duration: Math.max(
        1000,
        missing * settings.value.chargeSecondsPerPercent * 1000,
      ),
    });
    if (!done) return { ok: true };
    const now = near(source, id, netId);
    if (!now || now.vehicle !== first.vehicle) return fail("FUEL_ERR_FAR");
    const { charger, vehicle } = now;
    if (engineRuns(vehicle)) return fail("FUEL_ERR_ENGINE");
    const before = fuelOf(vehicle) ?? 0;
    const percent = Math.floor(target - before);
    if (percent <= 0) return fail("FUEL_ERR_CHARGED");
    const after = Math.min(100, before + percent);
    const price = Math.ceil(percent * charger.price);
    if (!pay(source, price, `charge:${charger.id}`))
      return fail("FUEL_ERR_MONEY");
    fuelState.set(vehicle, after);
    persist(vehicle, after, null);
    aiLog("refuels", `charged ${percent} for $${price} at ${charger.id}`, {
      source,
      metadata: { charger: charger.id, percent, price },
    });
    notify(source, Locale("FUEL_CHARGED", price, percent), "success");
    return { ok: true };
  },
);
