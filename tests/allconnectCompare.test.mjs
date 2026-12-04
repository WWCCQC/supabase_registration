import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildExecutiveInsights, calculateWithoutWorkCoverage, calculateWorkingDays, formatCompletedWorkType, formatNoWorkWeek, formatNoWorkPeriods, weeklyJobBackground, providerSummaryExportRows, formatRegionBarLabel, parseCompareParams, parseCompareJobParams, parseCompareView, parseCompareSummaryParams, parseCompareDepotParams } from '../lib/allconnectCompare.ts';

test('executive insights show month change and aggregate company counts across depots', () => {
  const source = {
    monthly: [
      { month: '2026-08', total: 20, withWork: 8, withoutWork: 12, pending: 0, coverage: 40 },
      { month: '2026-09', total: 20, withWork: 14, withoutWork: 6, pending: 0, coverage: 70 },
    ],
    regions: [
      { rbm: 'R1', withoutWork: 4 }, { rbm: 'R2', withoutWork: 2 },
    ],
    depots: [
      { rbm: 'R1', depotName: 'บริษัท ก', withoutWork: 2 },
      { rbm: 'R1', depotName: 'บริษัท ข', withoutWork: 1 },
      { rbm: 'R1', depotName: '-', withoutWork: 1 },
      { rbm: 'R2', depotName: 'บริษัท ก', withoutWork: 1 },
      { rbm: 'R2', depotName: 'บริษัท ค', withoutWork: 1 },
    ],
  };

  const all = buildExecutiveInsights(source, '');
  assert.deepEqual(all.months.map(item => [item.month, item.withoutWork, item.change]), [
    ['2026-08', 12, null], ['2026-09', 6, -6],
  ]);
  assert.deepEqual(all.regions.map(item => [item.rbm, item.withoutWork]), [['R1', 4], ['R2', 2]]);
  assert.deepEqual(all.companies.map(item => [item.name, item.withoutWork]), [
    ['บริษัท ก', 3], ['บริษัท ข', 1], ['บริษัท ค', 1],
  ]);
  assert.equal(all.unknownCompanyCount, 1);

  const r1 = buildExecutiveInsights(source, 'R1');
  assert.deepEqual(r1.regions.map(item => item.rbm), ['R1']);
  assert.deepEqual(r1.companies.map(item => [item.name, item.withoutWork]), [
    ['บริษัท ก', 2], ['บริษัท ข', 1],
  ]);
});

test('provider export preserves text depot codes, numbers, zero work and percentage values', () => {
  const rows = providerSummaryExportRows([
    { rbm: 'R1', depotCode: '001', depotName: 'A', total: 2, withWork: 1, withoutWork: 1, coverage: 50, installCount: 3, repairCount: 4, jobCount: 7 },
    { rbm: 'R2', depotCode: '002', depotName: 'B', total: 1, withWork: 0, withoutWork: 0, coverage: null, installCount: 0, repairCount: 0, jobCount: 0 },
  ]);
  assert.equal(rows[0].length, 10);
  assert.deepEqual(rows[1], ['R1', '001', 'A', 2, 1, 1, 0.5, 3, 4, 7]);
  assert.deepEqual(rows[2], ['R2', '002', 'B', 1, 0, 0, '', 0, 0, 0]);
  assert.equal(providerSummaryExportRows([]).length, 1);
});

test('large dashboard queries stage only required source columns and parse distinct dates once', () => {
  const sql = readFileSync(new URL('../create-allconnect-jobs-dashboard.sql', import.meta.url), 'utf8');
  const source = sql.split('WITH job_source AS MATERIALIZED (')[1].split('),')[0];
  assert.doesNotMatch(source, /SELECT a\.\*/);
  assert.match(sql, /performance_dates AS MATERIALIZED/);
  assert.match(sql, /SELECT DISTINCT btrim\("PERFORMANCE_DATE"\)/);
});

test('monthly trend counts heads without completed work through each month independent of the month filter', () => {
  const sql = readFileSync(new URL('../create-allconnect-jobs-dashboard.sql', import.meta.url), 'utf8');
  const monthlyCtes = sql.split('monthly_source AS MATERIALIZED (')[1].split('), monthly AS (')[0];
  assert.doesNotMatch(monthlyCtes.replace(/--.*$/gm, ''), /p_month|"Month"/);
  assert.match(monthlyCtes, /btrim\(a\."PERFORMANCE_DATE"\)/);
  assert.match(monthlyCtes, /HAVING sum\(s\.completed_jobs\) > 0/);
  assert.match(sql, /FROM performance_months m/);
  assert.match(sql, /CROSS JOIN \(SELECT tech_id FROM scoped\) s/);
  assert.match(sql, /min\(work_month\) AS first_work_month/);
  assert.match(sql, /j\.first_work_month <= m\.work_month/);
  assert.match(sql, /LEFT JOIN first_completed_month j ON j\.handler_id = s\.tech_id\n/);
  assert.match(sql, /'monthly', coalesce\(/);
});

test('monthly company type breakdown uses the same cumulative no-work population as the monthly total', () => {
  const sql = readFileSync(new URL('../create-allconnect-jobs-dashboard.sql', import.meta.url), 'utf8');
  const breakdown = sql.split('monthly_company_types AS (')[1].split('), filtered AS (')[0];
  assert.match(sql, /coalesce\(t\.company_type, ''\) AS provider/);
  assert.match(breakdown, /FROM performance_months m/);
  assert.match(breakdown, /CROSS JOIN \(SELECT tech_id, provider FROM scoped\) s/);
  assert.match(breakdown, /s\.tech_id IS NOT NULL/);
  assert.match(breakdown, /j\.first_work_month IS NULL OR j\.first_work_month > m\.work_month/);
  assert.match(breakdown, /coalesce\(nullif\(btrim\(s\.provider\), ''\), 'ไม่ระบุประเภท'\)/);
  assert.match(sql, /'monthlyByCompanyType', coalesce\(/);
});

test('weekly job cells are red for zero and progressively greener for positive quantities', () => {
  assert.equal(weeklyJobBackground(0), '#fde2e5');
  assert.equal(weeklyJobBackground(1), 'hsl(148, 45%, 93.5%)');
  assert.notEqual(weeklyJobBackground(10), weeklyJobBackground(1));
  assert.equal(weeklyJobBackground(10000), 'hsl(148, 45%, 78.0%)');
});

test('no-work weeks show Monday-Sunday ranges including month boundaries', () => {
  const period = { month: '2026-09', weekStart: '2026-08-31', weekEnd: '2026-09-06', weekNumber: 36 };
  assert.equal(formatNoWorkWeek(period), 'Week 36 (31/08 - 06/09)');
  assert.equal(formatNoWorkPeriods([period]), '2026-09: Week 36 (31/08 - 06/09)');
  assert.equal(formatNoWorkPeriods([]), '');
});

test('completed jobs use only heads from allconnect_technicians with the new source columns', () => {
  const sql = readFileSync(new URL('../create-allconnect-jobs-dashboard.sql', import.meta.url), 'utf8');
  assert.match(sql, /FROM public\.allconnect_technicians t\s+WHERE btrim\(t\.workgroup_status\) = 'หัวหน้า'/);
  assert.doesNotMatch(sql, /public\.technicians\b/);
  for (const column of ['tech_name', 'tech_surename', 'register_date', 'rbm', 'cbm', 'company_type', 'type_of_work', 'update_at']) {
    assert.ok(sql.includes(`t.${column}`), column);
  }
  assert.doesNotMatch(sql, /t\.type_of_work\s*=/);
});

test('split dashboard SQL adds lookup indexes and limits weekly work to the current page', () => {
  const sql = readFileSync(new URL('../create-allconnect-compare-split.sql', import.meta.url), 'utf8');
  for (const name of ['allconnect_month_btrim_idx', 'allconnect_staff_id_btrim_idx', 'allconnect_technicians_status_btrim_idx']) {
    assert.match(sql, new RegExp(`CREATE INDEX IF NOT EXISTS ${name}`));
  }
  for (const fn of ['allconnect_compare_summary', 'allconnect_compare_rows', 'allconnect_compare_depot_technicians']) {
    assert.match(sql, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(`));
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO service_role`));
  }
  assert.match(sql, /WHERE btrim\(t\.workgroup_status\) = 'หัวหน้า'/);
  assert.match(sql, /a\.handler_id IN \(SELECT tech_id FROM page_rows/);
  const summary = sql.split('FUNCTION public.allconnect_compare_summary(')[1].split('CREATE OR REPLACE FUNCTION')[0];
  assert.doesNotMatch(summary, /withoutWorkTechnicians|'rows'/);
  for (const file of ['../create-allconnect-compare-split.sql', '../create-allconnect-jobs-dashboard.sql']) {
    assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), 'utf8'), /noWorkPeriods|no_work_periods/);
  }
});

test('split view parameters are validated', () => {
  assert.equal(parseCompareView(new URLSearchParams()), 'full');
  assert.equal(parseCompareView(new URLSearchParams({ view: 'rows' })), 'rows');
  assert.throws(() => parseCompareView(new URLSearchParams({ view: 'other' })));
  assert.deepEqual(parseCompareSummaryParams(new URLSearchParams({ rbm: ' R1 ', month: '2026-09', page: '5' })), { p_rbm: 'R1', p_month: '2026-09' });
  assert.deepEqual(parseCompareDepotParams(new URLSearchParams({ rbm: 'R1', depotCode: '001', depotName: '-' })),
    { p_rbm: 'R1', p_depot_code: '001', p_depot_name: '-', p_month: null });
  assert.throws(() => parseCompareDepotParams(new URLSearchParams({ rbm: 'R1', depotCode: '001' })));
});

test('without-work coverage uses only technicians with a comparison result', () => {
  assert.equal(calculateWithoutWorkCoverage(854, 91), 9.6);
  assert.equal(calculateWithoutWorkCoverage(0, 4), 100);
  assert.equal(calculateWithoutWorkCoverage(0, 0), null);
});

test('working days subtract a valid register date from the current calendar date', () => {
  const today = new Date(2026, 8, 15, 12, 0, 0);
  assert.equal(calculateWorkingDays('2026-09-01', today), 14);
  assert.equal(calculateWorkingDays('2026-09-15', today), 0);
  assert.equal(calculateWorkingDays('2024-02-29', new Date(2024, 2, 1, 12, 0, 0)), 1);
  assert.equal(calculateWorkingDays('27/02/2024', new Date(2024, 2, 1, 12, 0, 0)), 3);
});

test('completed work types distinguish installation, repair, both and no completed work', () => {
  assert.equal(formatCompletedWorkType(3, 0), 'ติดตั้ง');
  assert.equal(formatCompletedWorkType(0, 2), 'ซ่อม');
  assert.equal(formatCompletedWorkType(3, 2), 'ติดตั้งและซ่อม');
  assert.equal(formatCompletedWorkType(0, 0), '-');
});

test('job filters accept every month or a valid literal year-month', () => {
  assert.equal(parseCompareJobParams(new URLSearchParams()).p_month, null);
  assert.equal(parseCompareJobParams(new URLSearchParams({ month: '2026-09', q: '00123' })).p_month, '2026-09');
  for (const month of ['2026-13', '2026-00', 'Sep', '2026-9']) {
    assert.throws(() => parseCompareJobParams(new URLSearchParams({ month })));
  }
});

test('working days are blank when the register date cannot be subtracted', () => {
  const today = new Date(2026, 8, 15, 12, 0, 0);
  for (const value of ['', 'not-a-date', '2026-02-30', '2026-09-16']) {
    assert.equal(calculateWorkingDays(value, today), null);
  }
});

test('region bar labels show technician count and share of the RBM total', () => {
  assert.equal(formatRegionBarLabel(127, 408), '127 (31.1%)');
  assert.equal(formatRegionBarLabel(281, 408), '281 (68.9%)');
  assert.equal(formatRegionBarLabel(0, 408), '0 (0.0%)');
  assert.equal(formatRegionBarLabel(0, 0), '0 (-)');
});

test('comparison defaults to the first page of technicians without work', () => {
  assert.deepEqual(parseCompareParams(new URLSearchParams()), {
    p_rbm: null, p_status: 'without_work', p_search: '', p_page: 1, p_page_size: 50,
  });
});

test('filters preserve leading zeroes, text IDs and literal search punctuation', () => {
  const result = parseCompareParams(new URLSearchParams({ rbm: ' R1_BMA-West ', q: ' 001%_ABC ', status: 'with_work', page: '2', pageSize: '500' }));
  assert.equal(result.p_rbm, 'R1_BMA-West');
  assert.equal(result.p_search, '001%_ABC');
  assert.equal(result.p_status, 'with_work');
  assert.equal(result.p_page, 2);
  assert.equal(result.p_page_size, 500);
});

test('invalid or unbounded pagination, status and filters are rejected', () => {
  for (const values of [
    { page: '0' }, { page: '-1' }, { page: '1.5' }, { page: 'NaN' }, { page: '1000001' },
    { pageSize: '501' }, { pageSize: '0' }, { pageSize: '' }, { status: 'anything' },
    { q: 'x'.repeat(201) }, { rbm: 'x'.repeat(201) },
  ]) assert.throws(() => parseCompareParams(new URLSearchParams(values)));
});

test('selected month counts completed jobs cumulatively through that month in every compare function', () => {
  for (const file of ['create-allconnect-compare-split.sql', 'create-allconnect-jobs-dashboard.sql', 'create-allconnect-region-hierarchy.sql']) {
    const sql = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(sql, /btrim\(a\."Month"\) <= p_month/, file);
    assert.doesNotMatch(sql, /btrim\(a\."Month"\) = p_month/, file);
  }
});
