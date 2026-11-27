import {
  Blips,
  cache,
  callAction,
  EntityState,
  notify,
  onStop,
  Points,
  requestModel,
  stateNumber,
  Zones,
} from "@aicore8/lib/client";
import { RecordObjects } from "@aicore8/lib/shared";
import { Locale } from "common";
import {
  AIR_PUMP_MODEL,
  CHARGE_REACH,
  CHARGER_MODEL,
  type Charger,
  EVENTS,
  FUEL_BAG,
  readCharger,
} from "common/fuel";
import { burner } from "./burner";
import { pickTarget } from "./pump";
import { world } from "./world";

/**
 * EV chargers (kora_fuel, GPL-3.0): each panel record gets a blip, a local charger prop while the player is within
 * 75 m (the forecourt air pump it stands over is hidden meanwhile) and a point on foot that charges the nearest
 * electric vehicle within reach. The server times, checks and charges (`server/charge.ts`).
 */
const SHOW_RANGE = 75;
const fuelState = new EntityState(FUEL_BAG, stateNumber);
const blips = new Blips();
const zones = new Zones();
const points = new Points();
const props = new Map<string, number>();
const wanted = new Set<string>();

function hideAirPump(c: Charger, hide: boolean): void {
  const hash = GetHashKey(AIR_PUMP_MODEL);
  if (hide) CreateModelHideExcludingScriptObjects(c.x, c.y, c.z, 1, hash, true);
  else RemoveModelHide(c.x, c.y, c.z, 1, hash, false);
}

async function spawn(c: Charger): Promise<void> {
  wanted.add(c.id);
  const model = await requestModel(CHARGER_MODEL).catch(() => 0);
  // Left or rebuilt while the model loaded.
  if (!model || !wanted.has(c.id) || props.has(c.id)) return;
  const prop = CreateObject(model, c.x, c.y, c.z, false, false, false);
  SetModelAsNoLongerNeeded(model);
  SetEntityHeading(prop, c.heading);
  PlaceObjectOnGroundProperly(prop);
  FreezeEntityPosition(prop, true);
  SetEntityInvincible(prop, true);
  props.set(c.id, prop);
  hideAirPump(c, true);
}

function despawn(c: Charger): void {
  wanted.delete(c.id);
  const prop = props.get(c.id);
  if (prop === undefined) return;
  props.delete(c.id);
  if (DoesEntityExist(prop)) DeleteObject(prop);
  hideAirPump(c, false);
}

/** The nearest electric vehicle within the charger's reach, or 0. */
function electricNear(c: Charger): number {
  let best = 0;
  let bestDistance = CHARGE_REACH;
  for (const vehicle of GetGamePool("CVehicle") as number[]) {
    if (!burner.isElectric(vehicle)) continue;
    const [x = 0, y = 0, z = 0] = GetEntityCoords(vehicle, false);
    const d = Math.hypot(x - c.x, y - c.y, z - c.z);
    if (d < bestDistance) {
      best = vehicle;
      bestDistance = d;
    }
  }
  return best;
}

async function charge(c: Charger): Promise<void> {
  const vehicle = electricNear(c);
  if (!vehicle) return notify(Locale("FUEL_ERR_NO_EV"), "error");
  const current = Math.floor(fuelState.get(vehicle) ?? 100);
  if (100 - current < 1) return notify(Locale("FUEL_ERR_CHARGED"), "info");
  const target = await pickTarget(
    current,
    c.price,
    Locale("FUEL_CHARGE_TITLE"),
  );
  if (target === null) return;
  await callAction(
    EVENTS.charge,
    [c.id, NetworkGetNetworkIdFromEntity(vehicle), target],
    {
      fallback: "FUEL_ERR_FAR",
      timeout:
        (target - current) * burner.settings.chargeSecondsPerPercent * 1000 +
        30_000,
    },
  );
}

const chargers = new RecordObjects(world, "chargers", readCharger, (id, c) => {
  const coords = { x: c.x, y: c.y, z: c.z };
  if (c.blip)
    blips.add(id, {
      coords,
      ...burner.settings.chargerBlip,
      label: c.label,
    });
  zones.add(id, {
    shape: { type: "sphere", center: coords, radius: SHOW_RANGE },
    interval: 1000,
    onEnter: () => void spawn(c),
    onExit: () => despawn(c),
  });
  points.add(id, {
    coords: { ...coords, z: c.z + 1 },
    label: Locale("FUEL_PROMPT_CHARGE"),
    icon: "gas-pump",
    radius: 1.6,
    canShow: () => cache.vehicle === false,
    onPressed: () => charge(c),
  });
  return () => {
    blips.remove(id);
    zones.remove(id);
    points.remove(id);
    despawn(c);
  };
});
// The blip look is a setting every charger reads.
world.onChange("settings", () => chargers.rebuildAll());

onStop(() => {
  for (const [id, prop] of props) {
    if (DoesEntityExist(prop)) DeleteObject(prop);
    const c = chargers.records.get(id);
    if (c) hideAirPump(c, false);
  }
});
