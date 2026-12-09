// A CRON IN WORDS (2026-12-08, PLAN-M-EXPLAIN E1). A schedule was shown only
// as its expression ("12,27,42,57 * * * *"); a person reading an overview
// wants "every 15 minutes, at :12, :27, :42 and :57". Pure and webview-safe.
//
// The rule: say only what the five fields say. An expression this does not
// read (ranges with steps inside lists, `L`, `W`, `#`, names it does not know)
// returns null, and the caller shows the expression itself: a wrong sentence
// about when something runs is worse than the raw line.

const DAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_NAMES: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const MONTH_NAMES: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const MACROS: Record<string, string> = {
  "@hourly": "every hour, on the hour",
  "@daily": "daily at 00:00",
  "@midnight": "daily at 00:00",
  "@weekly": "Sundays at 00:00",
  "@monthly": "on day 1 of each month at 00:00",
  "@yearly": "on 1 January at 00:00",
  "@annually": "on 1 January at 00:00",
  "@reboot": "once, when the machine starts",
};

/** One field as the sorted values it allows, or "*" for every value, or null
 *  when it is not read. `lo..hi` is the field's range. */
function field(text: string, lo: number, hi: number, names: Record<string, number> = {}): number[] | "*" | null {
  if (text === "*" || text === "?") return "*";
  const num = (s: string): number | null => {
    const k = s.toLowerCase();
    if (k in names) return names[k];
    if (!/^\d{1,2}$/.test(s)) return null;
    return Number(s);
  };
  const out = new Set<number>();
  for (const part of text.split(",")) {
    const m = /^(\*|[\w]+(?:-[\w]+)?)(?:\/(\d{1,2}))?$/.exec(part);
    if (!m) return null;
    const step = m[2] ? Number(m[2]) : 1;
    if (step < 1) return null;
    let a: number, b: number;
    if (m[1] === "*") { a = lo; b = hi; }
    else if (m[1].includes("-")) {
      const [x, y] = m[1].split("-").map(num);
      if (x === null || y === null || x > y) return null;
      a = x; b = y;
    } else {
      const x = num(m[1]);
      if (x === null) return null;
      a = x; b = m[2] ? hi : x;
    }
    if (a < lo || b > hi) return null;
    for (let v = a; v <= b; v += step) out.add(v);
  }
  const vals = [...out].sort((x, y) => x - y);
  return vals.length === hi - lo + 1 ? "*" : vals;
}

const pad = (n: number) => String(n).padStart(2, "0");
function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Evenly spaced values that cover the whole range with one step, or null. */
function evenStep(vals: number[], span: number): number | null {
  if (vals.length < 2) return null;
  const step = vals[1] - vals[0];
  if (span % step !== 0 || vals.length !== span / step) return null;
  for (let i = 1; i < vals.length; i++) if (vals[i] - vals[i - 1] !== step) return null;
  return step;
}

function days(dom: number[] | "*", mon: number[] | "*", dow: number[] | "*"): string | null {
  let d: string;
  if (dom === "*" && dow === "*") d = "daily";
  else if (dom === "*" && dow !== "*") {
    const v = dow.map((x) => (x === 7 ? 0 : x));
    const uniq = [...new Set(v)].sort((a, b) => a - b);
    d = uniq.join(",") === "1,2,3,4,5" ? "Mondays to Fridays" : uniq.join(",") === "0,6" ? "Saturdays and Sundays" : list(uniq.map((x) => DAYS[x]));
  } else if (dom !== "*" && dow === "*") {
    d = `on day ${list(dom.map(String))} of ${mon === "*" ? "each month" : "the month"}`;
  } else return null; // cron ORs dom and dow: too easy to say wrongly
  if (mon !== "*") d += ` in ${list(mon.map((m) => MONTHS[m - 1]))}`;
  return d;
}

/** The cron expression in words, or null when it is not read. `utc` adds
 *  "(UTC)" for a runner whose clock is UTC (GitHub Actions). */
export function cronWords(expr: string, opts: { utc?: boolean } = {}): string | null {
  const t = expr.trim().replace(/\s+/g, " ");
  const tz = opts.utc ? " (UTC)" : "";
  if (t.toLowerCase() in MACROS) return MACROS[t.toLowerCase()] + (t === "@reboot" ? "" : tz);
  const f = t.split(" ");
  if (f.length !== 5) return null;
  const min = field(f[0], 0, 59), hr = field(f[1], 0, 23), dom = field(f[2], 1, 31);
  const mon = field(f[3], 1, 12, MONTH_NAMES), dow = field(f[4], 0, 7, DAY_NAMES);
  if (min === null || hr === null || dom === null || mon === null || dow === null) return null;
  const when = days(dom, mon, dow);
  if (when === null) return null;
  const daily = when === "daily";
  const dayPart = daily ? "" : `, ${when}`;

  if (min === "*") {
    if (hr === "*") return `every minute${dayPart}${tz}`;
    return `every minute during ${list(hr.map((h) => `${pad(h)}:00–${pad(h)}:59`))}${dayPart}${tz}`;
  }
  if (hr === "*") {
    const step = evenStep(min, 60);
    const at = list(min.map((m) => `:${pad(m)}`));
    if (min.length === 1) return `every hour at :${pad(min[0])}${dayPart}${tz}`;
    if (step) return `every ${step} minutes${min[0] === 0 ? "" : `, at ${at}`}${dayPart}${tz}`;
    return `every hour at ${at}${dayPart}${tz}`;
  }
  const hstep = evenStep(hr, 24);
  if (hstep && min.length === 1 && hr.length > 2) {
    return `every ${hstep} hours at :${pad(min[0])}${hr[0] === 0 ? "" : ` from ${pad(hr[0])}:${pad(min[0])}`}${dayPart}${tz}`;
  }
  const times = hr.flatMap((h) => min.map((m) => `${pad(h)}:${pad(m)}`));
  if (times.length > 6) return null;
  return `${daily ? "daily" : when} at ${list(times)}${tz}`;
}

/** How often, as a `cadence` term of describe-vocabulary.json: how many times
 *  it runs on a day it runs, then which days. The words above say the exact
 *  time; this is what two systems compare. Read only where the words are:
 *  an expression `cronWords` does not read is `unread`. */
export type Cadence = "every-minute" | "every-few-minutes" | "hourly" | "several-times-a-day" | "daily" | "weekly" | "monthly" | "yearly" | "at-boot" | "unread";
const MACRO_CADENCE: Record<string, Cadence> = {
  "@hourly": "hourly", "@daily": "daily", "@midnight": "daily", "@weekly": "weekly", "@monthly": "monthly", "@yearly": "yearly", "@annually": "yearly", "@reboot": "at-boot",
};
export function cadenceOf(expr: string | null | undefined): Cadence {
  if (!expr || cronWords(expr) === null) return "unread";
  const t = expr.trim().replace(/\s+/g, " ").toLowerCase();
  if (t in MACRO_CADENCE) return MACRO_CADENCE[t];
  const f = t.split(" ");
  const min = field(f[0], 0, 59), hr = field(f[1], 0, 23), dom = field(f[2], 1, 31);
  const mon = field(f[3], 1, 12, MONTH_NAMES), dow = field(f[4], 0, 7, DAY_NAMES);
  if (min === null || hr === null || dom === null || mon === null || dow === null) return "unread";
  if (min === "*") return "every-minute";
  if (hr === "*") return min.length > 1 ? "every-few-minutes" : "hourly";
  if (hr.length * min.length > 1) return "several-times-a-day";
  if (dom === "*" && dow === "*") return mon === "*" ? "daily" : "yearly";
  if (dom === "*") return "weekly";
  return mon === "*" ? "monthly" : "yearly";
}
