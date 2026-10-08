/** Resolve calendar-day boundaries, including zones whose daylight-saving change skips midnight. */
export function availabilityWindow(date: string, timezone: string, now = Date.now()) {
 if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw Error("Choose a valid starting date.");
 const [year,month,day] = date.split("-").map(Number);
 const base = Date.UTC(year,month-1,day);
 if (new Date(base).toISOString().slice(0,10) !== date) throw Error("Choose a valid starting date.");
 const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
 const localDay = (instant: number) => {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part => [part.type,part.value]));
  return Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day));
 };
 const dayStart = (target: number) => {
  // The local day can start at 01:00 after a clock jump. Find its first
  // actual instant rather than requiring an impossible wall-clock midnight.
  let lower=target-2*86400000,upper=target+2*86400000;
  while(lower<upper) { const middle=Math.floor((lower+upper)/2);
   if(localDay(middle)<target)lower=middle+1;else upper=middle; }
  if(localDay(lower)!==target)throw Error("That calendar date is unavailable in this time zone. Choose another date.");
  return lower;
 };
 const start = dayStart(base), end = dayStart(base + 7 * 86400000);
 const safeStart = Math.max(start,now + 60000);
 if (safeStart >= end || start > now + 366 * 86400000) throw Error("Choose a date within the next year.");
 return { startUtc: new Date(safeStart).toISOString(), endUtc: new Date(end).toISOString() };
}
export function localCalendarDate(now = new Date()) {
 return [now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
}
