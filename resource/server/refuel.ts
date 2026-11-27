import {
  aiLog,
  aiLogChannels,
  notify,
  onClientCallback,
  progressFor,
} from "@aicore8/lib/server";
import { fail, oneArg, readInt } from "@aicore8/lib/shared";
import type { ActionResult } from "@aicore8/shared";
import { Locale } from "common";
import { EVENTS } from "common/fuel";
import { core, settings } from "./content";
import { plugged } from "./nozzles";
import { fuelOf, fuelState, persist } from "./tank";

aiLogChannels({ refuels: {} });

/** Whether the panel's engine rule refuses this vehicle (idea from Kora's kora_fuel, GPL-3.0). */
const engineRuns = (vehicle: number) =>
  settings.value.engineOff && GetIsVehicleEngineRunning(vehicle);

onClientCallback(
  EVENTS.refuel,
  { args: oneArg((v) => readInt(v, 1, 100)), lock: true },
  async (source, target): Promise<ActionResult> => {
    const first = plugged(source);
    if (!first) return fail("FUEL_ERR_FAR");
    if (engineRuns(first.vehicle)) return fail("FUEL_ERR_ENGINE");
    // A partial fill stops at `target` percent (25 / 50 / 75 more, or full; idea from kora_fuel and whip_fuel).
    const missing = target - (fuelOf(first.vehicle) ?? 0);
    if (Math.floor(missing) <= 0) return fail("FUEL_ERR_FULL");
    const done = await progressFor(source, {
      label: Locale("FUEL_REFUELING"),
      duration: Math.max(
        1000,
        missing * settings.value.refuelSecondsPerLiter * 1000,
      ),
    });
    // A cancelled bar ends quietly.
    if (!done) return { ok: true };
    const now = plugged(source);
    if (!now || now.vehicle !== first.vehicle) return fail("FUEL_ERR_FAR");
    const { vehicle, station } = now;
    if (engineRuns(vehicle)) return fail("FUEL_ERR_ENGINE");
    const before = fuelOf(vehicle) ?? 0;
    const liters = Math.floor(target - before);
    if (liters <= 0) return fail("FUEL_ERR_FULL");
    const after = Math.min(100, before + liters);
    const price = Math.ceil(liters * station.price);
    if (
      !settings.value.accounts.some((account) =>
        core.RemoveMoney(source, account, price, `fuel:${station.id}`),
      )
    )
      return fail("FUEL_ERR_MONEY");
    fuelState.set(vehicle, after);
    persist(vehicle, after, null);
    aiLog("refuels", `refuelled ${liters} for $${price} at ${station.id}`, {
      source,
      metadata: { station: station.id, liters, price },
    });
    notify(
      source,
      after >= 100
        ? Locale("FUEL_PAID", price)
        : Locale("FUEL_PAID_PART", price, liters),
      "success",
    );
    return { ok: true };
  },
);
