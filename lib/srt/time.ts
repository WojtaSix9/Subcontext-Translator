/** Tylko do odczytu (np. prędkość czytania). Timecodów nigdy nie nadpisujemy. */
export function timecodeToMs(tc: string): number {
  const m = /^(\d+):(\d{2}):(\d{2})[,.](\d{1,3})$/.exec(tc);
  if (!m) return NaN;
  const ms = Number(m[4]!.padEnd(3, "0"));
  return ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + ms;
}
