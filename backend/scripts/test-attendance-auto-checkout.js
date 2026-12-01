/**
 * Manual test script for attendance auto check-out timezone logic.
 * Run: node scripts/test-attendance-auto-checkout.js
 */

const {
  parseLocalTimeString,
  deriveOffsetMsFromStoredTime,
  formatYmdFromOffset,
  shouldAutoCheckoutSession,
  getAutoCheckoutOutTime,
} = require("../utils/attendanceTimezone");

const HOUR_MS = 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

let passed = 0;
let failed = 0;

function assert(condition, label, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
    return;
  }
  failed += 1;
  console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
}

function assertApprox(actual, expected, label, toleranceMs = 1000) {
  const ok = Math.abs(actual - expected) <= toleranceMs;
  assert(ok, label, `expected ~${expected}, got ${actual}`);
}

function utcAtLocalTime(baseInTimeIso, offsetMs, hour, minute, second = 0) {
  const inMs = Date.parse(baseInTimeIso);
  const inLocal = new Date(inMs + offsetMs);
  const y = inLocal.getUTCFullYear();
  const m = inLocal.getUTCMonth();
  const d = inLocal.getUTCDate();
  const targetLocalMs = Date.UTC(y, m, d, hour, minute, second);
  return new Date(targetLocalMs - offsetMs).toISOString();
}

function hoursUntilCheckout(inTimeIso, localInTime, locationTz = "Asia/Kolkata") {
  const ctx = getAutoCheckoutOutTime(inTimeIso, localInTime, locationTz);
  return (Date.parse(ctx.outIso) - Date.parse(inTimeIso)) / HOUR_MS;
}

/** Shared UTC check-in used for multi-country comparisons. */
const GLOBAL_IN_TIME = "2026-07-07T12:00:00.000Z";

/**
 * Country scenarios: local_in_time at check-in implies each country's offset.
 * expectedOffsetHours = UTC offset implied by pairing in_time + local_in_time.
 * expectedHoursToClose = hours from check-in until 11:59:59 PM local same day.
 */
const COUNTRY_SCENARIOS = [
  {
    country: "India",
    code: "IN",
    localInTime: "05:30:00 PM",
    expectedOffsetHours: 5.5,
    expectedHoursToClose: 6.5,
    locationTz: "Asia/Kolkata",
  },
  {
    country: "Japan",
    code: "JP",
    localInTime: "09:00:00 PM",
    expectedOffsetHours: 9,
    expectedHoursToClose: 3,
    locationTz: "Asia/Tokyo",
  },
  {
    country: "UAE",
    code: "AE",
    localInTime: "04:00:00 PM",
    expectedOffsetHours: 4,
    expectedHoursToClose: 8,
    locationTz: "Asia/Dubai",
  },
  {
    country: "United Kingdom",
    code: "GB",
    localInTime: "01:00:00 PM",
    expectedOffsetHours: 1,
    expectedHoursToClose: 11,
    locationTz: "Europe/London",
  },
  {
    country: "Germany",
    code: "DE",
    localInTime: "02:00:00 PM",
    expectedOffsetHours: 2,
    expectedHoursToClose: 10,
    locationTz: "Europe/Berlin",
  },
  {
    country: "Canada (Toronto EST)",
    code: "CA",
    localInTime: "08:00:00 AM",
    expectedOffsetHours: -4,
    expectedHoursToClose: 16,
    locationTz: "America/Toronto",
  },
  {
    country: "USA (New York EDT)",
    code: "US-E",
    localInTime: "08:00:00 AM",
    expectedOffsetHours: -4,
    expectedHoursToClose: 16,
    locationTz: "America/New_York",
  },
  {
    country: "USA (Los Angeles PDT)",
    code: "US-W",
    localInTime: "05:00:00 AM",
    expectedOffsetHours: -7,
    expectedHoursToClose: 19,
    locationTz: "America/Los_Angeles",
  },
  {
    country: "Australia (Sydney)",
    code: "AU",
    localInTime: "10:00:00 PM",
    expectedOffsetHours: 10,
    expectedHoursToClose: 2,
    locationTz: "Australia/Sydney",
  },
  {
    country: "Singapore",
    code: "SG",
    localInTime: "08:00:00 PM",
    expectedOffsetHours: 8,
    expectedHoursToClose: 4,
    locationTz: "Asia/Singapore",
  },
  {
    country: "South Africa",
    code: "ZA",
    localInTime: "02:00:00 PM",
    expectedOffsetHours: 2,
    expectedHoursToClose: 10,
    locationTz: "Africa/Johannesburg",
  },
  {
    country: "Brazil (São Paulo)",
    code: "BR",
    localInTime: "09:00:00 AM",
    expectedOffsetHours: -3,
    expectedHoursToClose: 15,
    locationTz: "America/Sao_Paulo",
  },
];

console.log("\n=== Attendance auto check-out tests ===\n");

console.log("1) parseLocalTimeString");
assert(parseLocalTimeString("08:00:00 PM")?.hour === 20, "parses 08:00:00 PM as 20:00");
assert(parseLocalTimeString("09:30:00 AM")?.minute === 30, "parses 09:30:00 AM minutes");
assert(parseLocalTimeString("12:00:00 AM")?.hour === 0, "parses midnight as 0");
assert(parseLocalTimeString("12:00:00 PM")?.hour === 12, "parses noon as 12");
assert(parseLocalTimeString("invalid") === null, "rejects invalid string");

console.log("\n2) Multi-country offset derivation (same UTC check-in)");
console.log(`   Base in_time: ${GLOBAL_IN_TIME}\n`);
console.log("   Country                 | Local in   | Offset  | Hours to close");
console.log("   ------------------------|------------|---------|---------------");

for (const scenario of COUNTRY_SCENARIOS) {
  const offsetMs = deriveOffsetMsFromStoredTime(GLOBAL_IN_TIME, scenario.localInTime);
  const hoursToClose = hoursUntilCheckout(GLOBAL_IN_TIME, scenario.localInTime, scenario.locationTz);
  const offsetHours = offsetMs / HOUR_MS;

  console.log(
    `   ${scenario.country.padEnd(23)} | ${scenario.localInTime.padEnd(10)} | ${offsetHours >= 0 ? "+" : ""}${offsetHours.toFixed(1).padStart(5)}h | ${hoursToClose.toFixed(2).padStart(6)}h`
  );

  assertApprox(
    offsetMs,
    scenario.expectedOffsetHours * HOUR_MS,
    `${scenario.country}: offset UTC${scenario.expectedOffsetHours >= 0 ? "+" : ""}${scenario.expectedOffsetHours}`
  );
  assertApprox(
    hoursToClose * HOUR_MS,
    scenario.expectedHoursToClose * HOUR_MS,
    `${scenario.country}: closes in ~${scenario.expectedHoursToClose}h`,
    2 * MIN_MS
  );
}

console.log("\n3) Multi-country 11:59 PM checkout trigger");
for (const scenario of COUNTRY_SCENARIOS) {
  const offsetMs = deriveOffsetMsFromStoredTime(GLOBAL_IN_TIME, scenario.localInTime);
  const atCheckIn = GLOBAL_IN_TIME;
  const at1158 = utcAtLocalTime(GLOBAL_IN_TIME, offsetMs, 23, 58, 0);
  const at1159 = utcAtLocalTime(GLOBAL_IN_TIME, offsetMs, 23, 59, 0);

  assert(
    !shouldAutoCheckoutSession(GLOBAL_IN_TIME, atCheckIn, scenario.locationTz, scenario.localInTime),
    `${scenario.country}: at check-in → no checkout`
  );
  assert(
    !shouldAutoCheckoutSession(GLOBAL_IN_TIME, at1158, scenario.locationTz, scenario.localInTime),
    `${scenario.country}: 11:58 PM local → no checkout`
  );
  assert(
    shouldAutoCheckoutSession(GLOBAL_IN_TIME, at1159, scenario.locationTz, scenario.localInTime),
    `${scenario.country}: 11:59 PM local → checkout due`
  );
}

console.log("\n4) Stored local time beats wrong location timezone (cross-country)");
const india330pm = utcAtLocalTime(GLOBAL_IN_TIME, 5.5 * HOUR_MS, 15, 30, 0);
const sydneyScenario = COUNTRY_SCENARIOS.find((s) => s.code === "AU");
const sydneyOffset = deriveOffsetMsFromStoredTime(GLOBAL_IN_TIME, sydneyScenario.localInTime);
const sydney1159 = utcAtLocalTime(GLOBAL_IN_TIME, sydneyOffset, 23, 59, 0);

assert(
  shouldAutoCheckoutSession(GLOBAL_IN_TIME, sydney1159, "Asia/Kolkata", sydneyScenario.localInTime),
  "Sydney employee checked out at Sydney 11:59 PM even if location is Asia/Kolkata"
);
assert(
  !shouldAutoCheckoutSession(GLOBAL_IN_TIME, india330pm, "Australia/Sydney", sydneyScenario.localInTime),
  "Sydney employee NOT checked out at India 3:30 PM (still 8:00 PM same Sydney day)"
);
assert(
  shouldAutoCheckoutSession(GLOBAL_IN_TIME, india1159OnShared(GLOBAL_IN_TIME), "Australia/Sydney", sydneyScenario.localInTime),
  "Sydney employee checked out once India 11:59 PM passes (already next Sydney calendar day)"
);

function india1159OnShared(inTime) {
  return utcAtLocalTime(inTime, 5.5 * HOUR_MS, 23, 59, 0);
}

console.log("\n5) Same UTC instant — countries close in correct relative order");
const closingOrder = COUNTRY_SCENARIOS.map((s) => ({
  country: s.country,
  hours: hoursUntilCheckout(GLOBAL_IN_TIME, s.localInTime, s.locationTz),
}))
  .sort((a, b) => a.hours - b.hours);

assert(
  closingOrder[0].country === "Australia (Sydney)",
  "Sydney (10 PM check-in) closes soonest (~2h)"
);
assert(
  closingOrder[closingOrder.length - 1].country === "USA (Los Angeles PDT)",
  "US West (5 AM check-in) closes latest (~19h)"
);
assert(
  closingOrder[0].hours < closingOrder[closingOrder.length - 1].hours,
  "Earliest-closing country finishes before latest-closing country"
);

console.log("\n6) Fallback when local_in_time is missing (location timezone per country)");
for (const scenario of ["Asia/Kolkata", "America/Toronto", "Europe/London", "Australia/Sydney"]) {
  const inTime = "2026-07-07T10:00:00.000Z";
  const ctx = getAutoCheckoutOutTime(inTime, null, scenario);
  assert(ctx.source === "location_timezone", `Fallback uses location tz for ${scenario}`);
}

console.log("\n7) Cross-midnight UTC edge (late-night local check-in)");
const lateNightInTime = "2026-07-07T20:00:00.000Z";
const lateLocalIn = "01:30:00 AM";
const lateOffset = deriveOffsetMsFromStoredTime(lateNightInTime, lateLocalIn);
assertApprox(lateOffset, 5.5 * HOUR_MS, "1:30 AM IST from 20:00 UTC → +5:30 offset");
const lateYmd = formatYmdFromOffset(lateNightInTime, lateOffset);
assert(lateYmd === "2026-07-08", "Late UTC instant maps to next local calendar day");
const late1159 = utcAtLocalTime(lateNightInTime, lateOffset, 23, 59, 0);
assert(
  !shouldAutoCheckoutSession(lateNightInTime, lateNightInTime, "Asia/Kolkata", lateLocalIn),
  "Just checked in at 1:30 AM local → no checkout yet"
);
assert(
  shouldAutoCheckoutSession(lateNightInTime, late1159, "Asia/Kolkata", lateLocalIn),
  "11:59 PM on check-in local day → checkout"
);

console.log("\n=== Summary ===");
console.log(`Countries tested: ${COUNTRY_SCENARIOS.length}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log(failed === 0 ? "\nAll tests passed.\n" : "\nSome tests failed.\n");
process.exit(failed === 0 ? 0 : 1);
