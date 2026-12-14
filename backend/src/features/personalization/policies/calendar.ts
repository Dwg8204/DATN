// DateTimeFormat construction is costly inside per-attempt chart and streak loops.
const formatters = new Map<string, Intl.DateTimeFormat>();
export function localDay(date: Date, timezone: string): string {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    });
    if (formatters.size >= 32) formatters.delete(formatters.keys().next().value!);
    formatters.set(timezone, formatter);
  }
  const parts = Object.fromEntries(
    formatter.formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export const dayNumber = (day: string) =>
  Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000);
export const addDays = (day: string, days: number) =>
  new Date((dayNumber(day) + days) * 86400000).toISOString().slice(0, 10);
