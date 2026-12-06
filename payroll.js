/* Payroll — follows the pk-accounting payroll rules (apps/hr/payroll.py).

HR prepares a monthly run; the system works out each person's month from their salary revision, part-month days,
unpaid days (unpaid leave and absence), provident fund, EOBI, social security, income tax, loans and bonuses.
Approved reimbursement claims from the HRM are added to net pay (not taxable). The run goes
Draft → Waiting for approval → Approved → Paid. No rate is built in: pay items, percentages, EOBI wage and the tax
slabs are company data, entered and checked by the company's adviser.

Income tax: the year's taxable salary is projected (earlier payrolls this tax year, this month, the months left);
the slab tax is worked out; tax already settled (earlier payrolls, previous employer) is taken off; the rest is spread
over the months remaining, this month included. Advance tax paid elsewhere is then taken off this month's tax; any
unused part carries forward. Tax on a taxable bonus is the extra tax for the year it causes, deducted that month. */

const STARTER_PAY_ITEMS = ['Basic salary', 'House rent allowance', 'Medical allowance', 'Conveyance allowance', 'Utilities allowance'];
const DEFAULT_PAYROLL = {
  basic_item: null, basic_pct: null, house_rent_item: null, house_rent_pct: null, utilities_item: null, utilities_pct: null,
  day_rate: 'thirty', pf_employee_pct: null, pf_employer_pct: null, pf_base: 'gross', pf_source: '',
  eobi_wage: null, eobi_employee_pct: null, eobi_employer_pct: null, eobi_source: '',
  sessi_pct: null, sessi_cap: null, sessi_source: '', advance_limit_x: null, advance_max_months: null,
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS pay_items(id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, sort_order INT NOT NULL DEFAULT 10,
  active BOOLEAN NOT NULL DEFAULT true, taxable BOOLEAN NOT NULL DEFAULT true, tax_free_pct_basic NUMERIC, notes TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS salary_revisions(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  effective_from DATE NOT NULL CHECK (extract(day from effective_from)=1), reason TEXT DEFAULT '', created_by INT, created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(staff_id, effective_from));
CREATE TABLE IF NOT EXISTS salary_lines(id SERIAL PRIMARY KEY, revision_id INT NOT NULL REFERENCES salary_revisions(id) ON DELETE CASCADE,
  pay_item_id INT NOT NULL REFERENCES pay_items(id), amount NUMERIC(14,2) NOT NULL CHECK (amount>0), UNIQUE(revision_id, pay_item_id));
CREATE TABLE IF NOT EXISTS tax_years(id SERIAL PRIMARY KEY, start_date DATE UNIQUE NOT NULL, end_date DATE NOT NULL, name TEXT NOT NULL,
  legal_reference TEXT DEFAULT '', source_url TEXT DEFAULT '', verified BOOLEAN DEFAULT false, notes TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS tax_slabs(id SERIAL PRIMARY KEY, year_id INT NOT NULL REFERENCES tax_years(id) ON DELETE CASCADE,
  from_amount NUMERIC(14,2) NOT NULL, to_amount NUMERIC(14,2), fixed_tax NUMERIC(14,2) NOT NULL DEFAULT 0, rate_pct NUMERIC(8,4) NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS tax_adjustments(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  year_id INT NOT NULL REFERENCES tax_years(id), kind TEXT NOT NULL CHECK (kind IN ('previous','elsewhere')), category TEXT DEFAULT '',
  adjust_from DATE, transaction_amount NUMERIC(14,2), taxable_income NUMERIC(14,2) NOT NULL DEFAULT 0, tax NUMERIC(14,2) NOT NULL CHECK (tax>=0),
  reference TEXT NOT NULL, certificate_date DATE, notes TEXT DEFAULT '', created_by INT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS loans(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('advance','loan')), amount NUMERIC(14,2) NOT NULL CHECK (amount>0), instalment NUMERIC(14,2) NOT NULL CHECK (instalment>0),
  first_month DATE NOT NULL CHECK (extract(day from first_month)=1), approved_by TEXT NOT NULL, reference TEXT DEFAULT '', notes TEXT DEFAULT '',
  paid_on DATE, is_opening BOOLEAN DEFAULT false, created_by INT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS one_off_payments(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  month DATE NOT NULL CHECK (extract(day from month)=1), kind TEXT NOT NULL, amount NUMERIC(14,2) NOT NULL CHECK (amount>0),
  taxable BOOLEAN DEFAULT true, approved_by TEXT NOT NULL, notes TEXT DEFAULT '', created_by INT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS absences(staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, month DATE NOT NULL, days NUMERIC(6,2) NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '', PRIMARY KEY(staff_id, month));
CREATE TABLE IF NOT EXISTS pay_runs(id SERIAL PRIMARY KEY, month DATE UNIQUE NOT NULL CHECK (extract(day from month)=1),
  status TEXT NOT NULL DEFAULT 'draft', pay_date DATE NOT NULL, day_rate TEXT NOT NULL DEFAULT 'thirty', notes TEXT DEFAULT '',
  prepared_by INT, calculated_at TIMESTAMPTZ, warnings JSONB DEFAULT '[]', submitted_at TIMESTAMPTZ, approved_by INT, approved_at TIMESTAMPTZ,
  paid_at DATE, paid_reference TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS pay_lines(id SERIAL PRIMARY KEY, run_id INT NOT NULL REFERENCES pay_runs(id) ON DELETE CASCADE,
  staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, monthly_gross NUMERIC(14,2) NOT NULL, days_payable NUMERIC(6,2) NOT NULL,
  month_days NUMERIC(6,2) NOT NULL, unpaid_days NUMERIC(6,2) DEFAULT 0, part_month_deduction NUMERIC(14,2) DEFAULT 0, unpaid_deduction NUMERIC(14,2) DEFAULT 0,
  gross NUMERIC(14,2) NOT NULL, pf_employee NUMERIC(14,2) DEFAULT 0, pf_employer NUMERIC(14,2) DEFAULT 0, taxable_income NUMERIC(14,2) DEFAULT 0,
  annual_taxable NUMERIC(14,2) DEFAULT 0, annual_tax NUMERIC(14,2) DEFAULT 0, tax_before NUMERIC(14,2) DEFAULT 0, tax_adjusted NUMERIC(14,2) DEFAULT 0,
  income_tax NUMERIC(14,2) DEFAULT 0, eobi_employee NUMERIC(14,2) DEFAULT 0, eobi_employer NUMERIC(14,2) DEFAULT 0, sessi_employer NUMERIC(14,2) DEFAULT 0,
  bonus NUMERIC(14,2) DEFAULT 0, loan_recovery NUMERIC(14,2) DEFAULT 0, reimbursements NUMERIC(14,2) DEFAULT 0, net NUMERIC(14,2) NOT NULL,
  payment_method TEXT DEFAULT 'bank', bank_name TEXT DEFAULT '', account_title TEXT DEFAULT '', iban TEXT DEFAULT '', snapshot JSONB DEFAULT '{}',
  UNIQUE(run_id, staff_id), CHECK (net >= 0 AND gross >= 0));
CREATE TABLE IF NOT EXISTS pay_line_items(id SERIAL PRIMARY KEY, line_id INT NOT NULL REFERENCES pay_lines(id) ON DELETE CASCADE,
  pay_item_id INT, name TEXT NOT NULL, sort_order INT DEFAULT 10, amount NUMERIC(14,2) NOT NULL);
CREATE TABLE IF NOT EXISTS loan_recoveries(id SERIAL PRIMARY KEY, line_id INT NOT NULL REFERENCES pay_lines(id) ON DELETE CASCADE,
  loan_id INT NOT NULL REFERENCES loans(id), amount NUMERIC(14,2) NOT NULL);
`;

const r2 = x => Math.round((+x + Number.EPSILON) * 100) / 100;
const N = x => (x === null || x === undefined || x === '') ? 0 : +x;
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
const D = s => new Date((typeof s === 'string' ? s.slice(0, 10) : ymd(s)) + 'T00:00:00Z');
const monthBounds = month => { const f = D(month); f.setUTCDate(1); const l = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)); return [ymd(f), ymd(l)]; };
const monthsBetween = (a, b) => { const x = D(a), y = D(b); return Math.max((y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth(), 0); };
const daysBetween = (a, b) => Math.round((D(b) - D(a)) / 864e5) + 1;

function splitGross(gross, parts) { // [(itemId, pct)] → {itemId: amount}; rounding to the largest part when total is 100
  if (!parts.length) return {};
  const amounts = parts.map(([, p]) => r2(gross * p / 100));
  const total = parts.reduce((a, [, p]) => a + +p, 0);
  if (Math.abs(total - 100) < 1e-9) { let big = 0; parts.forEach((p, i) => { if (+p[1] > +parts[big][1]) big = i; }); amounts[big] = r2(amounts[big] + gross - amounts.reduce((a, b) => a + b, 0)); }
  return Object.fromEntries(parts.map(([id], i) => [id, amounts[i]]));
}
function scale(lines, target) { // [{item, amount}] scaled to add up to target, rounding to the largest
  const total = lines.reduce((a, l) => a + l.amount, 0);
  if (!total) return lines.map(l => ({ ...l, amount: 0 }));
  const out = lines.map(l => ({ ...l, amount: r2(l.amount * target / total) }));
  let big = 0; lines.forEach((l, i) => { if (l.amount > lines[big].amount) big = i; });
  out[big].amount = r2(out[big].amount + target - out.reduce((a, l) => a + l.amount, 0));
  return out;
}
function taxablePart(lines, basicItem) {
  const basic = lines.filter(l => basicItem && l.item.id === +basicItem).reduce((a, l) => a + l.amount, 0);
  let t = 0;
  for (const l of lines) {
    if (!l.item.taxable) continue;
    let amt = l.amount;
    if (l.item.tax_free_pct_basic && basicItem) amt = Math.max(amt - r2(basic * l.item.tax_free_pct_basic / 100), 0);
    t += amt;
  }
  return r2(t);
}
function slabTax(slabs, annual) {
  for (const s of [...slabs].sort((a, b) => b.from_amount - a.from_amount))
    if (annual > s.from_amount) return r2(s.fixed_tax + (annual - s.from_amount) * s.rate_pct / 100);
  return 0;
}

module.exports = function register(app, { q, pool, auth, wrap, bad, log, settings, isHR }) {
  async function ps() { const s = await settings(); return { ...DEFAULT_PAYROLL, ...(s.payroll || {}) }; }
  async function items() { return (await q('SELECT * FROM pay_items ORDER BY sort_order, name')).rows.map(i => ({ ...i, tax_free_pct_basic: i.tax_free_pct_basic === null ? null : +i.tax_free_pct_basic })); }
  async function holidaysIn(a, b) { return new Set((await q('SELECT date FROM holidays WHERE date BETWEEN $1 AND $2', [a, b])).rows.map(r => ymd(r.date))); }
  async function workingDays(a, b, hol) {
    const s = await settings(); hol = hol || await holidaysIn(a, b); let n = 0;
    for (let d = D(a); d <= D(b); d.setUTCDate(d.getUTCDate() + 1)) if (!(s.weekend || []).includes(d.getUTCDay()) && !hol.has(ymd(d))) n++;
    return n;
  }
  async function monthDays(month, rate, hol) {
    const [f, l] = monthBounds(month);
    if (rate === 'thirty') return 30; if (rate === 'calendar') return +l.slice(8);
    return workingDays(f, l, hol);
  }
  async function daysEmployed(st, month, rate, hol) {
    const [f, l] = monthBounds(month); const doj = st.data.doj || f; const exit = st.status === 'Left' && st.data.exit_date ? st.data.exit_date : null;
    const start = doj > f ? doj : f, end = exit && exit < l ? exit : l;
    if (start === f && end === l) return null;
    if (rate === 'working') return workingDays(start, end, hol);
    const d = daysBetween(start, end); return rate === 'thirty' ? Math.min(d, 30) : d;
  }
  async function unpaidDays(staffId, month, hol) {
    const [f, l] = monthBounds(month);
    const rows = (await q(`SELECT to_char(lr.from_date,'YYYY-MM-DD') a, to_char(lr.to_date,'YYYY-MM-DD') b, lr.half_day, lr.days FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id
      WHERE lr.staff_id=$1 AND lr.status='Approved' AND NOT lt.paid AND lr.from_date<=$3 AND lr.to_date>=$2`, [staffId, f, l])).rows;
    let t = 0;
    for (const r of rows) t += (f <= r.a && r.b <= l) ? +r.days : await workingDays(r.a < f ? f : r.a, r.b > l ? l : r.b, hol);
    const ab = (await q('SELECT days FROM absences WHERE staff_id=$1 AND month=$2', [staffId, f])).rows[0];
    return t + (ab ? +ab.days : 0);
  }
  async function salaryFor(staffId, month, allItems) {
    const rev = (await q('SELECT * FROM salary_revisions WHERE staff_id=$1 AND effective_from<=$2 ORDER BY effective_from DESC LIMIT 1', [staffId, month])).rows[0];
    if (!rev) return null;
    const lines = (await q('SELECT pay_item_id, amount FROM salary_lines WHERE revision_id=$1', [rev.id])).rows;
    return { rev, lines: lines.map(l => ({ item: allItems.find(i => i.id === l.pay_item_id), amount: +l.amount })).sort((a, b) => a.item.sort_order - b.item.sort_order || a.item.name.localeCompare(b.item.name)) };
  }
  async function taxYearFor(month) {
    const y = (await q('SELECT * FROM tax_years WHERE start_date<=$1 AND end_date>=$1', [month])).rows[0];
    if (!y) return null;
    y.slabs = (await q('SELECT * FROM tax_slabs WHERE year_id=$1 ORDER BY from_amount', [y.id])).rows.map(s => ({ from_amount: +s.from_amount, fixed_tax: +s.fixed_tax, rate_pct: +s.rate_pct }));
    return y;
  }
  async function incomeTax(st, month, scaled, full, P, year, runId, bonusTaxable) {
    const taxableMonth = r2(taxablePart(scaled, P.basic_item) + bonusTaxable);
    const W = { taxable_month: taxableMonth, annual_taxable: 0, annual_tax: 0, before: 0, due: 0, available_advance: 0 };
    if (!year) return W;
    const earlier = (await q(`SELECT pl.* FROM pay_lines pl JOIN pay_runs r ON r.id=pl.run_id WHERE pl.staff_id=$1 AND r.month>=$2 AND r.month<$3 AND r.id<>$4`,
      [st.id, ymd(year.start_date), month, runId])).rows;
    const ytdTaxable = earlier.reduce((a, l) => a + +l.taxable_income, 0);
    const ytdTax = earlier.reduce((a, l) => a + +l.income_tax + +l.tax_adjusted, 0);
    const ytdAdjusted = earlier.reduce((a, l) => a + +l.tax_adjusted, 0);
    const adj = (await q('SELECT * FROM tax_adjustments WHERE staff_id=$1 AND year_id=$2', [st.id, year.id])).rows;
    const prev = adj.filter(a => a.kind === 'previous');
    const prevIncome = prev.reduce((a, x) => a + +x.taxable_income, 0), prevTax = prev.reduce((a, x) => a + +x.tax, 0);
    const advance = adj.filter(a => a.kind === 'elsewhere' && a.adjust_from && ymd(a.adjust_from) <= month).reduce((a, x) => a + +x.tax, 0);
    let last = ymd(year.end_date);
    if (st.status === 'Left' && st.data.exit_date && st.data.exit_date < last) last = st.data.exit_date;
    const after = monthsBetween(month, last);
    W.annual_taxable = r2(prevIncome + ytdTaxable + taxableMonth + taxablePart(full, P.basic_item) * after);
    W.annual_tax = slabTax(year.slabs, W.annual_taxable);
    const without = slabTax(year.slabs, W.annual_taxable - bonusTaxable);
    W.before = r2(ytdTax + prevTax);
    W.due = r2(r2(Math.max(without - W.before, 0) / (after + 1)) + (W.annual_tax - without));
    W.available_advance = r2(Math.max(advance - ytdAdjusted, 0));
    return W;
  }

  async function calculate(run, user) {
    const P = await ps(), S = await settings(), all = await items();
    const [f, l] = monthBounds(run.month), first = f;
    const hol = await holidaysIn(f, l);
    const rate = P.day_rate || 'thirty';
    const dim = await monthDays(first, rate, hol);
    await q("UPDATE reimbursements SET run_id=NULL WHERE run_id=$1 AND status='Approved'", [run.id]);
    await q('DELETE FROM pay_lines WHERE run_id=$1', [run.id]);
    const warnings = [];
    const bonuses = {};
    for (const b of (await q('SELECT * FROM one_off_payments WHERE month=$1', [first])).rows) (bonuses[b.staff_id] = bonuses[b.staff_id] || []).push(b);
    const loans = {};
    for (const ln of (await q('SELECT * FROM loans WHERE (paid_on IS NOT NULL OR is_opening) AND first_month<=$1 ORDER BY first_month, id', [first])).rows) (loans[ln.staff_id] = loans[ln.staff_id] || []).push(ln);
    const recovered = {};
    for (const rc of (await q('SELECT lr.loan_id, lr.amount FROM loan_recoveries lr JOIN pay_lines pl ON pl.id=lr.line_id WHERE pl.run_id<>$1', [run.id])).rows) recovered[rc.loan_id] = (recovered[rc.loan_id] || 0) + +rc.amount;
    const year = await taxYearFor(first);
    if (!year) warnings.push(`No salary tax slabs cover ${first.slice(0, 7)}; no income tax worked out. Enter them under Payroll → Tax.`);
    else if ((await q("SELECT 1 FROM pay_runs WHERE month>=$1 AND month<$2 AND status IN ('draft','pending')", [ymd(year.start_date), first])).rows[0])
      warnings.push('An earlier payroll in this tax year is not approved yet; its tax is counted as it stands.');
    const hasPf = !!(N(P.pf_employee_pct) || N(P.pf_employer_pct));
    const hasEobi = !!(N(P.eobi_wage) && (N(P.eobi_employee_pct) || N(P.eobi_employer_pct)));
    const pfBasic = P.pf_base === 'basic' ? P.basic_item : null;
    if (hasPf && P.pf_base === 'basic' && !P.basic_item) throw Object.assign(new Error('Provident fund is worked out on basic salary, but no basic salary pay item is chosen in payroll settings.'), { status: 400 });
    const staff = (await q(`SELECT * FROM staff WHERE status IN ('In progress','Completed','Left') AND coalesce(nullif(data->>'doj',''),'1900-01-01')<=$2
      AND (status<>'Left' OR coalesce(data->>'exit_date','9999-12-31')>=$1) ORDER BY code NULLS LAST, id`, [f, l])).rows;
    for (const st of staff) {
      const label = `${st.code || ''} ${st.data.personal?.name || ''}`.trim();
      const sal = await salaryFor(st.id, first, all);
      if (!sal) { warnings.push(`${label}: no salary for ${first.slice(0, 7)}; left out.`); continue; }
      const pay = st.data.pay || {}, bank = st.data.bank || {};
      const monthly = r2(sal.lines.reduce((a, x) => a + x.amount, 0));
      const employed = await daysEmployed(st, first, rate, hol);
      const payable = employed === null ? dim : Math.min(employed, dim);
      const full = payable < dim ? r2(monthly * payable / dim) : monthly;
      const partMonth = r2(monthly - full);
      const unpaid = Math.min(await unpaidDays(st.id, first, hol), payable);
      const unpaidDed = Math.min(r2(monthly / dim * unpaid), full);
      const gross = r2(full - unpaidDed);
      const scaled = scale(sal.lines, gross);
      let pfE = 0, pfR = 0;
      if (hasPf && pay.in_pf) {
        const base = pfBasic ? scaled.filter(x => x.item.id === +pfBasic).reduce((a, x) => a + x.amount, 0) : gross;
        pfE = r2(base * N(P.pf_employee_pct) / 100); pfR = r2(base * N(P.pf_employer_pct) / 100);
      }
      let eE = 0, eR = 0, sR = 0;
      if (hasEobi && pay.in_eobi && gross > 0) { eE = r2(N(P.eobi_wage) * N(P.eobi_employee_pct) / 100); eR = r2(N(P.eobi_wage) * N(P.eobi_employer_pct) / 100); }
      if (N(P.sessi_pct) && pay.in_sessi && gross > 0) { const base = N(P.sessi_cap) ? Math.min(gross, N(P.sessi_cap)) : gross; sR = r2(base * N(P.sessi_pct) / 100); }
      if (eE > gross - pfE) eE = Math.max(r2(gross - pfE), 0);
      const extras = bonuses[st.id] || []; delete bonuses[st.id];
      const bonus = r2(extras.reduce((a, x) => a + +x.amount, 0)), bonusTaxable = r2(extras.filter(x => x.taxable).reduce((a, x) => a + +x.amount, 0));
      const tax = await incomeTax(st, first, scaled, sal.lines, P, year, run.id, bonusTaxable);
      const adjusted = Math.min(tax.due, tax.available_advance);
      let deducted = r2(tax.due - adjusted);
      const available = Math.max(r2(gross + bonus - pfE - eE), 0);
      if (deducted > available) { warnings.push(`${label}: income tax of ${deducted.toLocaleString()} is more than the pay left after other deductions; only ${available.toLocaleString()} deducted this month.`); deducted = available; }
      const recs = []; let recTotal = 0; const leftToPay = r2(available - deducted);
      for (const ln of loans[st.id] || []) {
        const balance = r2(+ln.amount - (recovered[ln.id] || 0));
        const amt = r2(Math.min(+ln.instalment, balance, leftToPay - recTotal));
        if (amt < Math.min(+ln.instalment, balance)) warnings.push(`${label}: not enough pay to recover the full instalment of ${ln.kind} #${ln.id}; ${Math.max(amt, 0).toLocaleString()} recovered this month.`);
        if (amt > 0) { recs.push([ln.id, amt]); recTotal = r2(recTotal + amt); }
      }
      const claims = (await q("SELECT id, amount FROM reimbursements WHERE staff_id=$1 AND status='Approved' AND (run_id IS NULL OR run_id=$2)", [st.id, run.id])).rows;
      const reimb = r2(claims.reduce((a, c) => a + +c.amount, 0));
      const net = r2(gross + bonus - pfE - deducted - eE - recTotal + reimb);
      const method = pay.method || 'bank';
      const snap = { code: st.code, name: st.data.personal?.name, designation: st.data.designation, section: st.data.section, cnic: st.data.personal?.cnic, ntn: bank.ntn || pay.ntn || '' };
      const line = (await q(`INSERT INTO pay_lines(run_id,staff_id,monthly_gross,days_payable,month_days,unpaid_days,part_month_deduction,unpaid_deduction,gross,pf_employee,pf_employer,
        taxable_income,annual_taxable,annual_tax,tax_before,tax_adjusted,income_tax,eobi_employee,eobi_employer,sessi_employer,bonus,loan_recovery,reimbursements,net,payment_method,bank_name,account_title,iban,snapshot)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29) RETURNING id`,
      [run.id, st.id, monthly, payable, dim, unpaid, partMonth, unpaidDed, gross, pfE, pfR, tax.taxable_month, tax.annual_taxable, tax.annual_tax, tax.before, adjusted, deducted,
        eE, eR, sR, bonus, recTotal, reimb, net, method, bank.name || '', bank.title || st.data.personal?.name || '', (bank.iban || '').toUpperCase(), JSON.stringify(snap)])).rows[0];
      for (const x of scaled) if (x.amount) await q('INSERT INTO pay_line_items(line_id,pay_item_id,name,sort_order,amount) VALUES($1,$2,$3,$4,$5)', [line.id, x.item.id, x.item.name, x.item.sort_order, x.amount]);
      for (const [loanId, amt] of recs) await q('INSERT INTO loan_recoveries(line_id,loan_id,amount) VALUES($1,$2,$3)', [line.id, loanId, amt]);
      if (claims.length) await q('UPDATE reimbursements SET run_id=$1 WHERE id = ANY($2)', [run.id, claims.map(c => c.id)]);
      if (method === 'bank' && !bank.iban) warnings.push(`${label}: paid by bank transfer but has no bank account (IBAN).`);
    }
    for (const list of Object.values(bonuses)) warnings.push(`Staff #${list[0].staff_id}: has a bonus or one-off payment for ${first.slice(0, 7)} but is not on this payroll; it is not paid.`);
    await q('UPDATE pay_runs SET calculated_at=now(), day_rate=$2, warnings=$3 WHERE id=$1', [run.id, rate, JSON.stringify(warnings)]);
    await log(user, 'payroll', run.id, 'calculated', `${first.slice(0, 7)}: ${staff.length} staff checked, ${warnings.length} warning(s)`);
    return warnings;
  }

  const hr = auth('hr'), admin = auth('admin');
  const runRow = async id => (await q("SELECT *, to_char(month,'YYYY-MM-DD') AS month, to_char(pay_date,'YYYY-MM-DD') pay_date, to_char(paid_at,'YYYY-MM-DD') paid_at FROM pay_runs WHERE id=$1", [id])).rows[0];
  const lineFull = async where => {
    const lines = (await q(`SELECT pl.*, to_char(r.month,'YYYY-MM') AS month, r.status run_status FROM pay_lines pl JOIN pay_runs r ON r.id=pl.run_id WHERE ${where.sql} ORDER BY pl.snapshot->>'code', pl.id`, where.p)).rows;
    if (!lines.length) return [];
    const ids = lines.map(l => l.id);
    const its = (await q('SELECT * FROM pay_line_items WHERE line_id = ANY($1) ORDER BY sort_order, name', [ids])).rows;
    const recs = (await q(`SELECT lr.line_id, lr.amount, ln.kind, ln.id loan_id, ln.amount loan_amount,
      (SELECT coalesce(sum(x.amount),0) FROM loan_recoveries x JOIN pay_lines y ON y.id=x.line_id JOIN pay_runs z ON z.id=y.run_id WHERE x.loan_id=ln.id AND z.month<=r.month) recovered_to_date
      FROM loan_recoveries lr JOIN loans ln ON ln.id=lr.loan_id JOIN pay_lines pl ON pl.id=lr.line_id JOIN pay_runs r ON r.id=pl.run_id WHERE lr.line_id = ANY($1)`, [ids])).rows;
    const num = ['monthly_gross', 'days_payable', 'month_days', 'unpaid_days', 'part_month_deduction', 'unpaid_deduction', 'gross', 'pf_employee', 'pf_employer', 'taxable_income', 'annual_taxable', 'annual_tax', 'tax_before', 'tax_adjusted', 'income_tax', 'eobi_employee', 'eobi_employer', 'sessi_employer', 'bonus', 'loan_recovery', 'reimbursements', 'net'];
    return lines.map(l => {
      for (const k of num) l[k] = +l[k];
      l.items = its.filter(i => i.line_id === l.id).map(i => ({ name: i.name, amount: +i.amount }));
      l.loans = recs.filter(x => x.line_id === l.id).map(x => ({ kind: x.kind, amount: +x.amount, balance_after: r2(+x.loan_amount - +x.recovered_to_date) }));
      return l;
    });
  };

  /* ----- settings & pay items ----- */
  app.get('/api/payroll/settings', hr, wrap(async (req, res) => res.json({ settings: await ps(), items: await items() })));
  app.put('/api/payroll/settings', hr, wrap(async (req, res) => {
    const b = req.body || {}, out = {};
    for (const k of Object.keys(DEFAULT_PAYROLL)) out[k] = b[k] === '' || b[k] === undefined ? null : b[k];
    if (!['thirty', 'calendar', 'working'].includes(out.day_rate)) out.day_rate = 'thirty';
    if (!['gross', 'basic'].includes(out.pf_base)) out.pf_base = 'gross';
    const pcts = [out.basic_pct, out.house_rent_pct, out.utilities_pct].map(N);
    if (pcts.some(p => p < 0 || p > 100) || pcts.reduce((a, b) => a + b, 0) > 100.0001) return bad(res, 'The split percentages must be between 0 and 100 and add up to no more than 100.');
    if (out.pf_base === 'basic' && (N(out.pf_employee_pct) || N(out.pf_employer_pct)) && !out.basic_item) return bad(res, 'Choose the basic salary pay item to work provident fund out on basic.');
    await q("INSERT INTO settings(key,value) VALUES('payroll',$1) ON CONFLICT(key) DO UPDATE SET value=$1", [JSON.stringify(out)]);
    await log(req.user, 'payroll', null, 'settings updated');
    res.json(out);
  }));
  app.post('/api/payroll/items', hr, wrap(async (req, res) => {
    const { id, name, sort_order, active, taxable, tax_free_pct_basic, notes } = req.body || {};
    if (!String(name || '').trim()) return bad(res, 'Name is required');
    const tf = tax_free_pct_basic === '' || tax_free_pct_basic === null || tax_free_pct_basic === undefined ? null : +tax_free_pct_basic;
    try {
      if (id) await q('UPDATE pay_items SET name=$1,sort_order=$2,active=$3,taxable=$4,tax_free_pct_basic=$5,notes=$6 WHERE id=$7', [name.trim(), +sort_order || 10, active !== false, taxable !== false, tf, notes || '', id]);
      else await q('INSERT INTO pay_items(name,sort_order,active,taxable,tax_free_pct_basic,notes) VALUES($1,$2,$3,$4,$5,$6)', [name.trim(), +sort_order || 10, true, taxable !== false, tf, notes || '']);
    } catch (e) { if (e.code === '23505') return bad(res, 'A pay item with that name already exists'); throw e; }
    await log(req.user, 'payroll', null, id ? 'pay item updated' : 'pay item added', name);
    res.json({ ok: 1 });
  }));

  /* ----- employee payroll profiles & salary revisions ----- */
  app.get('/api/payroll/staff', hr, wrap(async (req, res) => {
    const all = await items(), month = new Date().toISOString().slice(0, 7) + '-01';
    const st = (await q("SELECT id, code, status, category, data FROM staff WHERE status NOT IN ('Draft','Submitted') ORDER BY code NULLS LAST, id")).rows;
    const out = [];
    for (const s of st) {
      const sal = await salaryFor(s.id, '9999-12-01', all);
      const cur = await salaryFor(s.id, month, all);
      out.push({ id: s.id, code: s.code, status: s.status, name: s.data.personal?.name, designation: s.data.designation, doj: s.data.doj, exit_date: s.data.exit_date,
        pay: s.data.pay || {}, bank: s.data.bank || {}, current_gross: cur ? r2(cur.lines.reduce((a, x) => a + x.amount, 0)) : null,
        latest: sal ? { effective_from: ymd(sal.rev.effective_from), gross: r2(sal.lines.reduce((a, x) => a + x.amount, 0)) } : null });
    }
    res.json(out);
  }));
  app.get('/api/payroll/staff/:id', hr, wrap(async (req, res) => {
    const s = (await q('SELECT id, code, status, data FROM staff WHERE id=$1', [req.params.id])).rows[0];
    if (!s) return bad(res, 'Not found', 404);
    const revs = (await q("SELECT id, to_char(effective_from,'YYYY-MM') AS month, reason, created_at FROM salary_revisions WHERE staff_id=$1 ORDER BY effective_from DESC", [s.id])).rows;
    for (const r of revs) r.lines = (await q('SELECT sl.pay_item_id, pi.name, sl.amount::float amount FROM salary_lines sl JOIN pay_items pi ON pi.id=sl.pay_item_id WHERE revision_id=$1 ORDER BY pi.sort_order, pi.name', [r.id])).rows;
    res.json({ id: s.id, code: s.code, status: s.status, name: s.data.personal?.name, designation: s.data.designation, doj: s.data.doj, pay: s.data.pay || {}, bank: s.data.bank || {}, revisions: revs });
  }));
  app.put('/api/payroll/staff/:id/profile', hr, wrap(async (req, res) => {
    const b = req.body || {};
    const pay = { method: ['bank', 'cheque', 'cash'].includes(b.method) ? b.method : 'bank', in_pf: !!b.in_pf, in_eobi: !!b.in_eobi, in_sessi: !!b.in_sessi, eobi_no: b.eobi_no || '', sessi_no: b.sessi_no || '' };
    const bank = { name: b.bank_name || '', title: b.account_title || '', branch: b.branch || '', iban: String(b.iban || '').replace(/\s/g, '').toUpperCase(), ntn: b.ntn || '' };
    await q(`UPDATE staff SET data = data || jsonb_build_object('pay',$1::jsonb,'bank',coalesce(data->'bank','{}'::jsonb) || $2::jsonb), updated_at=now() WHERE id=$3`, [JSON.stringify(pay), JSON.stringify(bank), req.params.id]);
    await log(req.user, 'staff', +req.params.id, 'payroll details updated');
    res.json({ ok: 1 });
  }));
  app.post('/api/payroll/staff/:id/revisions', hr, wrap(async (req, res) => {
    const { month, reason, lines } = req.body || {};
    if (!/^\d{4}-\d{2}$/.test(month || '')) return bad(res, 'Choose the month this salary starts');
    const ls = (lines || []).map(l => ({ id: +l.pay_item_id, amount: r2(N(l.amount)) })).filter(l => l.amount > 0);
    if (!ls.length) return bad(res, 'Enter at least one amount');
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const ex = (await c.query('SELECT id FROM salary_revisions WHERE staff_id=$1 AND effective_from=$2', [req.params.id, month + '-01'])).rows[0];
      if (ex) await c.query('DELETE FROM salary_revisions WHERE id=$1', [ex.id]);
      const rv = (await c.query('INSERT INTO salary_revisions(staff_id,effective_from,reason,created_by) VALUES($1,$2,$3,$4) RETURNING id', [req.params.id, month + '-01', reason || '', req.user.id])).rows[0];
      for (const l of ls) await c.query('INSERT INTO salary_lines(revision_id,pay_item_id,amount) VALUES($1,$2,$3)', [rv.id, l.id, l.amount]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    await log(req.user, 'staff', +req.params.id, 'salary revision saved', `${month}: Rs ${ls.reduce((a, l) => a + l.amount, 0).toLocaleString()} (${reason || ''})`);
    res.json({ ok: 1 });
  }));
  app.delete('/api/payroll/revisions/:id', hr, wrap(async (req, res) => {
    const r = (await q('SELECT * FROM salary_revisions WHERE id=$1', [req.params.id])).rows[0];
    if (!r) return bad(res, 'Not found', 404);
    const used = (await q("SELECT 1 FROM pay_lines pl JOIN pay_runs pr ON pr.id=pl.run_id WHERE pl.staff_id=$1 AND pr.month>=$2 AND pr.status<>'draft'", [r.staff_id, r.effective_from])).rows[0];
    if (used) return bad(res, 'An approved payroll already used this salary; add a new revision instead.');
    await q('DELETE FROM salary_revisions WHERE id=$1', [r.id]);
    await log(req.user, 'staff', r.staff_id, 'salary revision deleted');
    res.json({ ok: 1 });
  }));
  app.post('/api/payroll/split', hr, wrap(async (req, res) => {
    const P = await ps(); const parts = [[P.basic_item, P.basic_pct], [P.house_rent_item, P.house_rent_pct], [P.utilities_item, P.utilities_pct]].filter(([i, p]) => i && N(p));
    res.json(splitGross(r2(N(req.body.gross)), parts.map(([i, p]) => [+i, +p])));
  }));

  /* ----- absences ----- */
  app.get('/api/payroll/absences/:month', hr, wrap(async (req, res) => res.json((await q("SELECT staff_id, days::float, notes FROM absences WHERE month=$1", [req.params.month + '-01'])).rows)));
  app.put('/api/payroll/absences/:month', hr, wrap(async (req, res) => {
    const m = req.params.month + '-01';
    const run = (await q('SELECT status FROM pay_runs WHERE month=$1', [m])).rows[0];
    if (run && run.status !== 'draft') return bad(res, 'This month’s payroll is no longer being prepared.');
    for (const a of req.body || []) {
      if (N(a.days) > 0) await q('INSERT INTO absences(staff_id,month,days,notes) VALUES($1,$2,$3,$4) ON CONFLICT(staff_id,month) DO UPDATE SET days=$3, notes=$4', [a.staff_id, m, N(a.days), a.notes || '']);
      else await q('DELETE FROM absences WHERE staff_id=$1 AND month=$2', [a.staff_id, m]);
    }
    await log(req.user, 'payroll', null, 'absences updated', req.params.month);
    res.json({ ok: 1 });
  }));

  /* ----- tax years, slabs, adjustments ----- */
  app.get('/api/payroll/tax-years', hr, wrap(async (req, res) => {
    const ys = (await q("SELECT *, to_char(start_date,'YYYY-MM-DD') start_date, to_char(end_date,'YYYY-MM-DD') end_date FROM tax_years ORDER BY tax_years.start_date DESC")).rows;
    for (const y of ys) y.slabs = (await q('SELECT from_amount::float, to_amount::float, fixed_tax::float, rate_pct::float FROM tax_slabs WHERE year_id=$1 ORDER BY from_amount', [y.id])).rows;
    res.json(ys);
  }));
  app.post('/api/payroll/tax-years', hr, wrap(async (req, res) => {
    const b = req.body || {};
    if (!b.start_date || !b.end_date || !b.name || b.end_date <= b.start_date) return bad(res, 'Name, start and end dates are required');
    const slabs = (b.slabs || []).map(s => [N(s.from_amount), s.to_amount === '' || s.to_amount === null || s.to_amount === undefined ? null : N(s.to_amount), N(s.fixed_tax), N(s.rate_pct)]).sort((a, c) => a[0] - c[0]);
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      let id = b.id;
      if (id) await c.query('UPDATE tax_years SET start_date=$1,end_date=$2,name=$3,legal_reference=$4,source_url=$5,verified=$6,notes=$7 WHERE id=$8', [b.start_date, b.end_date, b.name, b.legal_reference || '', b.source_url || '', !!b.verified, b.notes || '', id]);
      else id = (await c.query('INSERT INTO tax_years(start_date,end_date,name,legal_reference,source_url,verified,notes) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id', [b.start_date, b.end_date, b.name, b.legal_reference || '', b.source_url || '', !!b.verified, b.notes || ''])).rows[0].id;
      await c.query('DELETE FROM tax_slabs WHERE year_id=$1', [id]);
      for (const s of slabs) await c.query('INSERT INTO tax_slabs(year_id,from_amount,to_amount,fixed_tax,rate_pct) VALUES($1,$2,$3,$4,$5)', [id, ...s]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK'); if (e.code === '23505') return bad(res, 'A tax year starting on that date already exists'); throw e; } finally { c.release(); }
    await log(req.user, 'payroll', null, 'tax year saved', b.name);
    res.json({ ok: 1 });
  }));
  app.get('/api/payroll/tax-adjustments', hr, wrap(async (req, res) => {
    res.json((await q(`SELECT a.*, a.tax::float tax, a.taxable_income::float taxable_income, a.transaction_amount::float transaction_amount, to_char(a.adjust_from,'YYYY-MM') adjust_from,
      to_char(a.certificate_date,'YYYY-MM-DD') certificate_date, y.name year_name, s.code, s.data->'personal'->>'name' staff_name FROM tax_adjustments a JOIN tax_years y ON y.id=a.year_id JOIN staff s ON s.id=a.staff_id ORDER BY a.created_at DESC`)).rows);
  }));
  app.post('/api/payroll/tax-adjustments', hr, wrap(async (req, res) => {
    const b = req.body || {};
    if (!b.staff_id || !b.year_id || !['previous', 'elsewhere'].includes(b.kind) || !(N(b.tax) >= 0) || !b.reference) return bad(res, 'Staff, tax year, kind, tax and reference are required');
    if (b.kind === 'elsewhere' && !/^\d{4}-\d{2}$/.test(b.adjust_from || '')) return bad(res, 'Choose the payroll month the advance tax is first taken off');
    await q(`INSERT INTO tax_adjustments(staff_id,year_id,kind,category,adjust_from,transaction_amount,taxable_income,tax,reference,certificate_date,notes,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [b.staff_id, b.year_id, b.kind, b.kind === 'elsewhere' ? b.category || 'other' : '', b.kind === 'elsewhere' ? b.adjust_from + '-01' : null,
      b.transaction_amount ? N(b.transaction_amount) : null, b.kind === 'previous' ? N(b.taxable_income) : 0, N(b.tax), b.reference, b.certificate_date || null, b.notes || '', req.user.id]);
    await log(req.user, 'staff', +b.staff_id, 'tax adjustment recorded', `${b.kind}: Rs ${N(b.tax)}`);
    res.json({ ok: 1 });
  }));
  app.delete('/api/payroll/tax-adjustments/:id', hr, wrap(async (req, res) => { await q('DELETE FROM tax_adjustments WHERE id=$1', [req.params.id]); res.json({ ok: 1 }); }));
  app.get('/api/payroll/tax-statement/:staffId/:yearId', auth(), wrap(async (req, res) => {
    if (!isHR(req.user) && req.user.staff_id !== +req.params.staffId) return bad(res, 'Not allowed', 403);
    const y = (await q("SELECT *, to_char(start_date,'YYYY-MM-DD') start_date, to_char(end_date,'YYYY-MM-DD') end_date FROM tax_years WHERE id=$1", [req.params.yearId])).rows[0];
    if (!y) return bad(res, 'Not found', 404);
    const st = (await q('SELECT code, data FROM staff WHERE id=$1', [req.params.staffId])).rows[0];
    const lines = (await q(`SELECT to_char(r.month,'YYYY-MM') AS month, r.status, pl.gross::float, pl.bonus::float, pl.taxable_income::float, pl.income_tax::float, pl.tax_adjusted::float
      FROM pay_lines pl JOIN pay_runs r ON r.id=pl.run_id WHERE pl.staff_id=$1 AND r.month BETWEEN $2 AND $3 AND (r.status<>'draft' OR $4) ORDER BY r.month`, [req.params.staffId, y.start_date, y.end_date, isHR(req.user)])).rows;
    const adj = (await q("SELECT kind, category, tax::float, taxable_income::float, reference FROM tax_adjustments WHERE staff_id=$1 AND year_id=$2", [req.params.staffId, y.id])).rows;
    res.json({ year: y, code: st?.code, name: st?.data.personal?.name, cnic: st?.data.personal?.cnic, ntn: st?.data.bank?.ntn, lines, adjustments: adj });
  }));

  /* ----- loans & advances ----- */
  app.get('/api/payroll/loans', hr, wrap(async (req, res) => {
    res.json((await q(`SELECT l.*, l.amount::float amount, l.instalment::float instalment, to_char(l.first_month,'YYYY-MM') first_month, to_char(l.paid_on,'YYYY-MM-DD') paid_on,
      s.code, s.data->'personal'->>'name' staff_name, coalesce((SELECT sum(amount) FROM loan_recoveries WHERE loan_id=l.id),0)::float recovered
      FROM loans l JOIN staff s ON s.id=l.staff_id ORDER BY l.first_month DESC, l.id DESC`)).rows);
  }));
  app.post('/api/payroll/loans', hr, wrap(async (req, res) => {
    const b = req.body || {}, P = await ps();
    if (!b.staff_id || !['advance', 'loan'].includes(b.kind) || !(N(b.amount) > 0) || !(N(b.instalment) > 0) || !/^\d{4}-\d{2}$/.test(b.first_month || '') || !b.approved_by) return bad(res, 'Staff, kind, amount, instalment, first month and approver are required');
    if (b.kind === 'advance') {
      const sal = await salaryFor(b.staff_id, b.first_month + '-01', await items());
      const gross = sal ? sal.lines.reduce((a, x) => a + x.amount, 0) : 0;
      if (N(P.advance_limit_x) && N(b.amount) > r2(gross * N(P.advance_limit_x))) return bad(res, `A salary advance can be at most ${P.advance_limit_x} × monthly gross (Rs ${r2(gross * N(P.advance_limit_x)).toLocaleString()}).`);
      if (N(P.advance_max_months) && Math.ceil(N(b.amount) / N(b.instalment)) > N(P.advance_max_months)) return bad(res, `A salary advance must be recovered within ${P.advance_max_months} months; raise the instalment.`);
    }
    await q(`INSERT INTO loans(staff_id,kind,amount,instalment,first_month,approved_by,reference,notes,paid_on,is_opening,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [b.staff_id, b.kind, N(b.amount), N(b.instalment), b.first_month + '-01', b.approved_by, b.reference || '', b.notes || '', b.is_opening ? null : (b.paid_on || null), !!b.is_opening, req.user.id]);
    await log(req.user, 'staff', +b.staff_id, `${b.kind} recorded`, `Rs ${N(b.amount)} at Rs ${N(b.instalment)}/month`);
    res.json({ ok: 1 });
  }));
  app.post('/api/payroll/loans/:id/paid', hr, wrap(async (req, res) => {
    if (!req.body.paid_on) return bad(res, 'Enter the date it was paid out');
    await q('UPDATE loans SET paid_on=$1 WHERE id=$2 AND paid_on IS NULL AND NOT is_opening', [req.body.paid_on, req.params.id]);
    await log(req.user, 'payroll', +req.params.id, 'loan paid out', req.body.paid_on);
    res.json({ ok: 1 });
  }));
  app.delete('/api/payroll/loans/:id', hr, wrap(async (req, res) => {
    if ((await q('SELECT 1 FROM loan_recoveries WHERE loan_id=$1', [req.params.id])).rows[0]) return bad(res, 'Instalments have already been recovered on this loan.');
    await q('DELETE FROM loans WHERE id=$1', [req.params.id]); res.json({ ok: 1 });
  }));

  /* ----- bonuses & one-off payments ----- */
  app.get('/api/payroll/bonuses', hr, wrap(async (req, res) => {
    res.json((await q(`SELECT b.*, b.amount::float amount, to_char(b.month,'YYYY-MM') AS month, s.code, s.data->'personal'->>'name' staff_name FROM one_off_payments b JOIN staff s ON s.id=b.staff_id ORDER BY b.month DESC, s.code`)).rows);
  }));
  app.post('/api/payroll/bonuses', hr, wrap(async (req, res) => {
    const b = req.body || {};
    if (!b.staff_id || !/^\d{4}-\d{2}$/.test(b.month || '') || !(N(b.amount) > 0) || !b.kind || !b.approved_by) return bad(res, 'Staff, month, kind, amount and approver are required');
    const run = (await q('SELECT status FROM pay_runs WHERE month=$1', [b.month + '-01'])).rows[0];
    if (run && run.status !== 'draft') return bad(res, 'That month’s payroll is no longer being prepared.');
    await q('INSERT INTO one_off_payments(staff_id,month,kind,amount,taxable,approved_by,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [b.staff_id, b.month + '-01', b.kind, N(b.amount), b.taxable !== false, b.approved_by, b.notes || '', req.user.id]);
    await log(req.user, 'staff', +b.staff_id, 'one-off payment recorded', `${b.kind} Rs ${N(b.amount)} (${b.month})`);
    res.json({ ok: 1 });
  }));
  app.delete('/api/payroll/bonuses/:id', hr, wrap(async (req, res) => {
    const b = (await q("SELECT to_char(month,'YYYY-MM-DD') m FROM one_off_payments WHERE id=$1", [req.params.id])).rows[0];
    const run = b && (await q('SELECT status FROM pay_runs WHERE month=$1', [b.m])).rows[0];
    if (run && run.status !== 'draft') return bad(res, 'That month’s payroll is no longer being prepared.');
    await q('DELETE FROM one_off_payments WHERE id=$1', [req.params.id]); res.json({ ok: 1 });
  }));

  /* ----- runs ----- */
  app.get('/api/payroll/runs', hr, wrap(async (req, res) => {
    res.json((await q(`SELECT r.id, to_char(r.month,'YYYY-MM') AS month, r.status, to_char(r.pay_date,'YYYY-MM-DD') pay_date, count(pl.id)::int staff,
      coalesce(sum(pl.net),0)::float net, coalesce(sum(pl.gross+pl.bonus+pl.pf_employer+pl.eobi_employer+pl.sessi_employer),0)::float cost
      FROM pay_runs r LEFT JOIN pay_lines pl ON pl.run_id=r.id GROUP BY r.id ORDER BY r.month DESC`)).rows);
  }));
  app.post('/api/payroll/runs', hr, wrap(async (req, res) => {
    const { month, pay_date, notes } = req.body || {};
    if (!/^\d{4}-\d{2}$/.test(month || '') || !pay_date) return bad(res, 'Choose the month and the salary date');
    let run = (await q('SELECT * FROM pay_runs WHERE month=$1', [month + '-01'])).rows[0];
    if (run) return bad(res, `There is already a payroll for ${month}. Open it from the list.`);
    run = (await q('INSERT INTO pay_runs(month,pay_date,notes,prepared_by) VALUES($1,$2,$3,$4) RETURNING *', [month + '-01', pay_date, notes || '', req.user.id])).rows[0];
    run.month = month + '-01';
    await calculate(run, req.user);
    res.json({ id: run.id });
  }));
  app.get('/api/payroll/runs/:id', hr, wrap(async (req, res) => {
    const run = await runRow(req.params.id);
    if (!run) return bad(res, 'Not found', 404);
    const lines = await lineFull({ sql: 'pl.run_id=$1', p: [run.id] });
    const people = (await q('SELECT id, name FROM users WHERE id = ANY($1)', [[run.prepared_by, run.approved_by].filter(Boolean)])).rows;
    const admins = (await q("SELECT count(*)::int n FROM users WHERE role IN ('admin','hr') AND active")).rows[0].n;
    res.json({ ...run, lines, prepared_name: people.find(p => p.id === run.prepared_by)?.name, approved_name: people.find(p => p.id === run.approved_by)?.name, approvers: admins });
  }));
  const step = (from, to, fn) => wrap(async (req, res) => {
    const run = await runRow(req.params.id);
    if (!run) return bad(res, 'Not found', 404);
    if (!from.includes(run.status)) return bad(res, `This payroll is ${run.status}; that step is not possible now.`);
    const err = fn ? await fn(run, req) : null;
    if (err) return bad(res, err, 403);
    res.json({ ok: 1 });
  });
  app.post('/api/payroll/runs/:id/recalculate', hr, step(['draft'], 'draft', async (run, req) => { await q('UPDATE pay_runs SET pay_date=coalesce($2,pay_date) WHERE id=$1', [run.id, req.body.pay_date || null]); await calculate(run, req.user); }));
  app.post('/api/payroll/runs/:id/submit', hr, step(['draft'], 'pending', async (run, req) => {
    if (!(await q('SELECT 1 FROM pay_lines WHERE run_id=$1', [run.id])).rows[0]) return 'Work out the payroll first; it has no employees.';
    await q("UPDATE pay_runs SET status='pending', submitted_at=now() WHERE id=$1", [run.id]);
    await log(req.user, 'payroll', run.id, 'sent for approval', run.month.slice(0, 7));
  }));
  app.post('/api/payroll/runs/:id/approve', admin, step(['pending'], 'approved', async (run, req) => {
    const others = (await q("SELECT count(*)::int n FROM users WHERE role IN ('admin','hr') AND active AND id<>$1", [run.prepared_by])).rows[0].n;
    if (run.prepared_by === req.user.id && others > 0) return 'The person who prepared the payroll cannot approve it. Ask another admin.';
    await q("UPDATE pay_runs SET status='approved', approved_by=$2, approved_at=now() WHERE id=$1", [run.id, req.user.id]);
    await log(req.user, 'payroll', run.id, 'approved', run.month.slice(0, 7));
  }));
  app.post('/api/payroll/runs/:id/return', hr, step(['pending', 'approved'], 'draft', async (run, req) => {
    if (run.status === 'approved' && req.user.role !== 'admin') return 'Only an admin can reopen an approved payroll.';
    await q("UPDATE pay_runs SET status='draft', approved_by=NULL, approved_at=NULL, submitted_at=NULL WHERE id=$1", [run.id]);
    await log(req.user, 'payroll', run.id, 'sent back for changes', req.body.reason || '');
  }));
  app.post('/api/payroll/runs/:id/paid', hr, step(['approved'], 'paid', async (run, req) => {
    if (!req.body.paid_at) return 'Enter the date salaries were paid.';
    await q("UPDATE pay_runs SET status='paid', paid_at=$2, paid_reference=$3 WHERE id=$1", [run.id, req.body.paid_at, req.body.reference || '']);
    await q("UPDATE reimbursements SET status='Paid' WHERE run_id=$1 AND status='Approved'", [run.id]);
    await log(req.user, 'payroll', run.id, 'marked paid', `${req.body.paid_at} ${req.body.reference || ''}`);
  }));
  app.delete('/api/payroll/runs/:id', hr, step(['draft'], null, async (run, req) => {
    await q('UPDATE reimbursements SET run_id=NULL WHERE run_id=$1', [run.id]);
    await q('DELETE FROM pay_runs WHERE id=$1', [run.id]);
    await log(req.user, 'payroll', run.id, 'draft deleted', run.month.slice(0, 7));
  }));
  const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  app.get('/api/payroll/runs/:id/:kind.csv', hr, wrap(async (req, res) => {
    const run = await runRow(req.params.id); if (!run) return bad(res, 'Not found', 404);
    const lines = await lineFull({ sql: 'pl.run_id=$1', p: [run.id] });
    const allNames = [...new Set(lines.flatMap(l => l.items.map(i => i.name)))];
    let rows;
    if (req.params.kind === 'bank') rows = [['Staff code', 'Name', 'Paid by', 'Bank', 'Account title', 'IBAN', 'Net pay'], ...lines.map(l => [l.snapshot.code, l.snapshot.name, l.payment_method, l.bank_name, l.account_title, l.iban, l.net.toFixed(2)])];
    else rows = [['Staff code', 'Name', 'CNIC', 'Days paid', 'Month days', 'Unpaid days', 'Monthly gross', ...allNames, 'Gross for month', 'Bonus', 'PF (employee)', 'Income tax', 'Advance tax adjusted', 'EOBI (employee)', 'Loan recovery', 'Reimbursements', 'Net pay', 'PF (company)', 'EOBI (company)', 'Social security (company)', 'Projected annual taxable', 'Annual tax'],
      ...lines.map(l => [l.snapshot.code, l.snapshot.name, l.snapshot.cnic, l.days_payable, l.month_days, l.unpaid_days, l.monthly_gross, ...allNames.map(n => (l.items.find(i => i.name === n)?.amount ?? 0).toFixed(2)), l.gross, l.bonus, l.pf_employee, l.income_tax, l.tax_adjusted, l.eobi_employee, l.loan_recovery, l.reimbursements, l.net, l.pf_employer, l.eobi_employer, l.sessi_employer, l.annual_taxable, l.annual_tax])];
    res.set({ 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="payroll-${run.month.slice(0, 7)}-${req.params.kind}.csv"` });
    res.send(rows.map(r => r.map(csvCell).join(',')).join('\r\n'));
  }));

  /* ----- payslips ----- */
  app.get('/api/payslips/mine', auth(), wrap(async (req, res) => {
    res.json((await q(`SELECT pl.id, to_char(r.month,'YYYY-MM') AS month, pl.net::float net, r.status FROM pay_lines pl JOIN pay_runs r ON r.id=pl.run_id
      WHERE pl.staff_id=$1 AND r.status IN ('approved','paid') ORDER BY r.month DESC`, [req.user.staff_id])).rows);
  }));
  app.get('/api/payslips/run/:runId', hr, wrap(async (req, res) => res.json({ firm: (await settings()).firmName, lines: await lineFull({ sql: 'pl.run_id=$1', p: [req.params.runId] }) })));
  app.get('/api/payslips/:id', auth(), wrap(async (req, res) => {
    const [l] = await lineFull({ sql: 'pl.id=$1', p: [req.params.id] });
    if (!l) return bad(res, 'Not found', 404);
    if (!isHR(req.user) && !(l.staff_id === req.user.staff_id && ['approved', 'paid'].includes(l.run_status))) return bad(res, 'Not allowed', 403);
    const ytd = (await q(`SELECT coalesce(sum(pl.taxable_income),0)::float taxable, coalesce(sum(pl.income_tax),0)::float tax FROM pay_lines pl JOIN pay_runs r ON r.id=pl.run_id
      JOIN tax_years y ON r.month BETWEEN y.start_date AND y.end_date WHERE pl.staff_id=$1 AND r.month<=($2||'-01')::date AND y.start_date<=($2||'-01')::date AND y.end_date>=($2||'-01')::date`, [l.staff_id, l.month])).rows[0];
    res.json({ ...l, ytd, firm: (await settings()).firmName });
  }));

  return {
    SCHEMA, STARTER_PAY_ITEMS, DEFAULT_PAYROLL, calculate,
    async init() {
      await q(SCHEMA);
      if (!(await q('SELECT 1 FROM pay_items LIMIT 1')).rows[0])
        for (const [i, n] of STARTER_PAY_ITEMS.entries()) await q('INSERT INTO pay_items(name,sort_order) VALUES($1,$2) ON CONFLICT DO NOTHING', [n, (i + 1) * 10]);
      const s = await settings();
      if (!s.payroll) {
        const it = (await q('SELECT id, name FROM pay_items')).rows, id = n => it.find(x => x.name === n)?.id || null;
        await q("INSERT INTO settings(key,value) VALUES('payroll',$1) ON CONFLICT(key) DO NOTHING", [JSON.stringify({ ...DEFAULT_PAYROLL, basic_item: id('Basic salary'), house_rent_item: id('House rent allowance'), utilities_item: id('Utilities allowance') })]);
      }
      if (!(await q('SELECT 1 FROM tax_years LIMIT 1')).rows[0] && Array.isArray(s.taxSlabs)) {
        const y = (await q("INSERT INTO tax_years(start_date,end_date,name,legal_reference) VALUES('2026-07-01','2027-06-30','Tax year 2027 salary slabs','Finance Act 2026, First Schedule Part I Division I (salaried individuals)') RETURNING id")).rows[0];
        const sl = [...s.taxSlabs].sort((a, b) => a[0] - b[0]);
        for (const [i, [from, fixed, rate]] of sl.entries()) await q('INSERT INTO tax_slabs(year_id,from_amount,to_amount,fixed_tax,rate_pct) VALUES($1,$2,$3,$4,$5)', [y.id, from, sl[i + 1] ? sl[i + 1][0] : null, fixed, rate]);
      }
      // move salaries from the earlier HRM salary table into revisions (once)
      const old = (await q("SELECT to_regclass('salary') t")).rows[0].t ? (await q('SELECT s.staff_id, s.data, st.data sd FROM salary s JOIN staff st ON st.id=s.staff_id')).rows : [];
      if (old.length && !(await q('SELECT 1 FROM salary_revisions LIMIT 1')).rows[0]) {
        const it = (await q('SELECT id, name FROM pay_items')).rows, id = n => it.find(x => x.name === n)?.id;
        const map = { basic: 'Basic salary', house_rent: 'House rent allowance', utilities: 'Utilities allowance', medical: 'Medical allowance', conveyance: 'Conveyance allowance' };
        for (const o of old) {
          const m = ((o.sd.doj || '2026-01-01').slice(0, 7)) + '-01';
          const rv = (await q("INSERT INTO salary_revisions(staff_id,effective_from,reason) VALUES($1,$2,'Moved from earlier salary record') ON CONFLICT DO NOTHING RETURNING id", [o.staff_id, m])).rows[0];
          if (!rv) continue;
          for (const [k, n] of Object.entries(map)) if (N(o.data[k]) > 0) await q('INSERT INTO salary_lines(revision_id,pay_item_id,amount) VALUES($1,$2,$3)', [rv.id, id(n), N(o.data[k])]);
          await q(`UPDATE staff SET data = data || jsonb_build_object('pay', $1::jsonb) WHERE id=$2 AND NOT (data ? 'pay')`, [JSON.stringify({ method: 'bank', in_pf: !!o.data.pf, in_eobi: o.data.eobi !== false }), o.staff_id]);
        }
      }
    },
  };
};
module.exports.helpers = { splitGross, scale, taxablePart, slabTax, r2 };
