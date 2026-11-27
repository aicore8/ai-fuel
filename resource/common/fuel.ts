import {
  bool,
  num,
  readBlipStyle,
  readFinite,
  readId,
  record,
  str,
} from "@aicore8/lib/shared";
import { VEHICLE_BAGS } from "@aicore8/shared";

/** ai-fuel's contracts and panel content. No natives. */

export const EVENTS = {
  /** Client -> server: (netId, fuel) the driver's vehicle burned fuel (only lower values are taken). */
  consume: "ai-fuel:consume",
  /** Client -> server: (netId, fuel) a script's client `SetFuel` (LegacyFuel and the other provided names). */
  setFuel: "ai-fuel:setFuel",
  /** Callback: (pumpX, pumpY, pumpZ) -> { ok } take the nozzle of the pump the player stands at. */
  takeNozzle: "ai-fuel:takeNozzle",
  /** Callback: (netId | null) -> { ok } put the held nozzle into a vehicle (null: back into the hand). */
  plug: "ai-fuel:plug",
  /** Client -> server: () hang the nozzle back on its pump. */
  returnNozzle: "ai-fuel:returnNozzle",
  /** Callback: (target 1-100) -> { ok } fill the tank the held nozzle is in up to `target` percent (server progress). */
  refuel: "ai-fuel:refuel",
  /** Callback: (chargerId, netId, target 1-100) -> { ok } charge an electric vehicle up to `target` (server progress). */
  charge: "ai-fuel:charge",
} as const;

/** The fuel can item (kora_fuel / whip_fuel): metadata `fuel` is how full the can is, 0-100 (none: full). */
export const JERRYCAN_ITEM = "jerrycan";
/** GTA has no EV charger: the pay-and-display machine stands in (kora_fuel's default), over the forecourt air pump. */
export const CHARGER_MODEL = "prop_parkingpay";
export const AIR_PUMP_MODEL = "prop_gas_airunit01";
/** How far from its charger a vehicle can be charged, in metres. */
export const CHARGE_REACH = 6;

/** Player state: the nozzle a player holds, `{ x, y, z, netId }` (its pump, the vehicle it is in or null). */
export const NOZZLE_BAG = "aiFuelNozzle";
export interface Nozzle {
  x: number;
  y: number;
  z: number;
  netId: number | null;
}
export function toNozzle(v: unknown): Nozzle | undefined {
  const r = record(v);
  const x = readFinite(r.x);
  const y = readFinite(r.y);
  const z = readFinite(r.z);
  return x === null || y === null || z === null
    ? undefined
    : { x, y, z, netId: readId(r.netId) };
}

/** Map pump models: the nozzle is taken from these. */
export const PUMP_MODELS = [
  "prop_gas_pump_1a",
  "prop_gas_pump_1b",
  "prop_gas_pump_1c",
  "prop_gas_pump_1d",
  "prop_gas_pump_old2",
  "prop_gas_pump_old3",
  "prop_vintage_pump",
] as const;
/** How far the hose reaches from its pump, in metres. */
export const HOSE_LENGTH = 8;

/** The vehicle state bag holding fuel 0-100 (ai-vehicles seeds it on spawn, ai-hud shows it). */
export const FUEL_BAG = VEHICLE_BAGS.fuel;

export interface BlipStyle {
  sprite: number;
  color: number;
  scale: number;
}

export interface Settings {
  /** Multiplier on the burn rate (1 = a full tank lasts about 25 minutes at mixed driving). */
  consumption: number;
  accounts: string[];
  refuelSecondsPerLiter: number;
  /** Refuelling is refused while the vehicle's engine runs. */
  engineOff: boolean;
  /** Electric models (spawn names, lower case): never at a pump; they charge at chargers. */
  electricModels: string[];
  /** Electric models use up their battery as petrol cars burn fuel (off: they never run down). */
  electricBurn: boolean;
  /** Percent of a tank a full jerry can holds. */
  jerrycanCapacity: number;
  /** Seconds a percent of battery takes at a charger. */
  chargeSecondsPerPercent: number;
  /** Look of every station's map blip. */
  blip: BlipStyle;
  /** Look of every charger's map blip. */
  chargerBlip: BlipStyle;
}

export interface Charger {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Dollars per percent of a battery. */
  price: number;
  blip: boolean;
}

export interface Station {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Dollars per percent of a tank. */
  price: number;
  blip: boolean;
}

export function readSettings(raw: unknown): Settings {
  const s = record(raw);
  const accounts = Array.isArray(s.accounts)
    ? s.accounts.filter((a): a is string => typeof a === "string")
    : [];
  const blip = record(s.blip);
  return {
    consumption: num(s.consumption, 1, 0, 10),
    accounts: accounts.length ? accounts : ["cash", "bank"],
    refuelSecondsPerLiter: num(s.refuelSecondsPerLiter, 0.15, 0, 5),
    engineOff: bool(s.engineOff, false),
    electricModels: Array.isArray(s.electricModels)
      ? s.electricModels
          .filter((m): m is string => typeof m === "string")
          .map((m) => m.toLowerCase())
      : [...ELECTRIC_MODELS],
    electricBurn: bool(s.electricBurn, true),
    jerrycanCapacity: num(s.jerrycanCapacity, 25, 1, 100),
    chargeSecondsPerPercent: num(s.chargeSecondsPerPercent, 0.25, 0, 5),
    blip: readBlipStyle(blip, {
      sprite: DEFAULT_BLIP.sprite,
      color: DEFAULT_BLIP.color,
      scale: DEFAULT_BLIP.scale,
    }),
    chargerBlip: readBlipStyle(record(s.chargerBlip), DEFAULT_CHARGER_BLIP),
  };
}

/** One station record (`panel.records` / `world.records`). */
export function readStation(id: string, v: Record<string, unknown>): Station {
  const c = record(v.coords);
  return {
    id,
    label: str(v.label, id, 48),
    x: num(c.x, 0),
    y: num(c.y, 0),
    z: num(c.z, 0),
    radius: num(v.radius, 12, 2, 40),
    price: num(v.price, 3, 0, 1000),
    blip: bool(v.blip, true),
  };
}

/** One charger record (`panel.records` / `world.records`). */
export function readCharger(id: string, v: Record<string, unknown>): Charger {
  const c = record(v.coords);
  return {
    id,
    label: str(v.label, id, 48),
    x: num(c.x, 0),
    y: num(c.y, 0),
    z: num(c.z, 0),
    heading: num(v.heading, 0, 0, 360),
    price: num(v.price, 2, 0, 1000),
    blip: bool(v.blip, true),
  };
}

/** Default electric models (panel `electricModels`): charged at chargers, refused at pumps. */
export const ELECTRIC_MODELS = [
  "voltic",
  "voltic2",
  "raiden",
  "cyclone",
  "tezeract",
  "neon",
  "surge",
  "dilettante",
  "dilettante2",
  "imorgon",
  "khamelion",
  "iwagen",
  "omnisegt",
  "virtue",
  "caddy",
  "caddy2",
  "caddy3",
  "airtug",
  "rcbandito",
];

export const DEFAULT_BLIP: BlipStyle = { sprite: 361, color: 0, scale: 0.7 };
export const DEFAULT_CHARGER_BLIP: BlipStyle = {
  sprite: 354,
  color: 46,
  scale: 0.7,
};
