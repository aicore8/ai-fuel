import { AdminPanel, resourceExport } from "@aicore8/lib/server";
import { readCharger, readSettings, readStation } from "common/fuel";
import { fuelSchema } from "./schema";

export const core = resourceExport("ai-core");
export const panel = new AdminPanel(fuelSchema);
export const settings = panel.view("settings", readSettings);
export const stations = panel.records("stations", readStation);
export const chargers = panel.records("chargers", readCharger);

/** Whether a vehicle is one of the panel's electric models (spawn names compared by hash). */
export const isElectric = (vehicle: number): boolean => {
  const model = GetEntityModel(vehicle) >>> 0;
  return settings.value.electricModels.some(
    (name) => GetHashKey(name) >>> 0 === model,
  );
};

/** Takes `price` from the panel's accounts in order; false when none of them holds it. */
export const pay = (source: number, price: number, reason: string): boolean =>
  settings.value.accounts.some((account) =>
    core.RemoveMoney(source, account, price, reason),
  );
