/**
 * Monthly salary with allotted days off:
 * per-day rate = monthly_salary / (calendar_days_in_month - allotted_days_off)
 * Deduction applies only to absent days beyond allotted_days_off.
 */

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * @param {object} opts
 * @param {number} opts.monthlySalary
 * @param {number} opts.allottedDaysOff - allowed absent days without deduction
 * @param {number} opts.calendarDaysInMonth - e.g. 30, 31, 28
 * @param {number} opts.absentDaysInMonth - count of absent records in period
 */
function computeMonthlySalaryWithAbsences(opts) {
  const monthlySalary = Math.max(0, Number(opts.monthlySalary) || 0);
  const allotted = Math.max(0, parseInt(opts.allottedDaysOff, 10) || 0);
  const calendarDays = Math.max(1, parseInt(opts.calendarDaysInMonth, 10) || 30);
  const absentDays = Math.max(0, parseInt(opts.absentDaysInMonth, 10) || 0);

  const denom = Math.max(1, calendarDays - allotted);
  const perDayRate = monthlySalary / denom;
  const excessAbsent = Math.max(0, absentDays - allotted);
  const deduction = excessAbsent * perDayRate;
  const netSalary = Math.max(0, monthlySalary - deduction);

  return {
    calendar_days_in_month: calendarDays,
    allotted_days_off: allotted,
    absent_days: absentDays,
    excess_absent_days: excessAbsent,
    per_day_rate: round2(perDayRate),
    salary_deduction: round2(deduction),
    gross_monthly_salary: round2(monthlySalary),
    net_salary: round2(netSalary),
    monthly_uses_attendance: true,
  };
}

/** Full monthly pay; attendance does not change net salary. */
function computeFlatMonthlySalary(opts) {
  const monthlySalary = Math.max(0, Number(opts.monthlySalary) || 0);
  const calendarDays = Math.max(1, parseInt(opts.calendarDaysInMonth, 10) || 30);
  const absentDays = Math.max(0, parseInt(opts.absentDaysInMonth, 10) || 0);

  return {
    calendar_days_in_month: calendarDays,
    allotted_days_off: 0,
    absent_days: absentDays,
    excess_absent_days: 0,
    per_day_rate: 0,
    salary_deduction: 0,
    gross_monthly_salary: round2(monthlySalary),
    net_salary: round2(monthlySalary),
    monthly_uses_attendance: false,
    wage_type: "Monthly",
  };
}

function daysInMonth(year, monthIndex0) {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

module.exports = {
  computeMonthlySalaryWithAbsences,
  computeFlatMonthlySalary,
  daysInMonth,
  round2,
};
