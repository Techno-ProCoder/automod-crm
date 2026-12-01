export const VEHICLE_TYPE_OPTIONS = [
  "Sedan",
  "Hatchback",
  "SUV",
  "Coupe",
  "Extended SUV",
];

export function isValidVehicleType(value) {
  return VEHICLE_TYPE_OPTIONS.includes(String(value || "").trim());
}
