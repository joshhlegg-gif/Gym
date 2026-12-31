// Calendar date (YYYY-MM-DD) where Josh is. The server clock is UTC, which is still "yesterday" until mid-morning in Melbourne.
export function localDate(at: Date | string = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
}
