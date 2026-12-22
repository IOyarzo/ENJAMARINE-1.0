export function sanitizeRutInput(value: string) {
  const cleaned = value.toUpperCase().replace(/[^0-9K.\-]/g, "");
  const significant = cleaned.replace(/[.\-]/g, "");
  const withoutK = cleaned.replace(/K/g, "");
  return significant.endsWith("K") ? `${withoutK}K` : withoutK;
}

export function isRutField(name: string) {
  return name === "rut" || name.endsWith("_rut");
}
