/* Reports & exports (Excel and print-to-PDF), monthly HR pack per partner group, self-service salary & tax
   certificates, and the provident fund ledger (contributions from payroll, opening balances, profit,
   withdrawals, loans against PF recovered through payroll). */
const ExcelJS = require('exceljs');

module.exports = (app, { q, auth, wrap, bad, log, settings, isHR, canApprove, dev, ot }) => {
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS pf_ledger(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, date DATE NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('opening','profit','withdrawal','adjustment')), amount NUMERIC(14,2) NOT NULL, notes TEXT DEFAULT '', created_by INT, created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE loans DROP CONSTRAINT IF EXISTS loans_kind_check;
ALTER TABLE loans ADD CONSTRAINT loans_kind_check CHECK (kind IN ('advance','loan','pf_loan'));`;
  const PID = "NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int", MID = "NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int";
  const r2 = n => Math.round(n * 100) / 100;
  const today = async () => (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD') d")).rows[0].d;
  // HR: everyone (or one partner group). Partner: own groups only. Others: refused.
  async function scope(u, partner) {
    if (isHR(u)) return { sql: partner ? `${PID} = ${+partner}` : 'true', label: partner ? (await q('SELECT name FROM partners WHERE id=$1', [partner])).rows[0]?.name : 'Whole firm' };
    const mine = (await q('SELECT id, name FROM partners WHERE signatory_user_id=$1', [u.id])).rows;
    if (!mine.length) return null;
    const ids = partner && mine.some(m => m.id === +partner) ? [+partner] : mine.map(m => m.id);
    return { sql: `${PID} IN (${ids.join(',')})`, label: mine.filter(m => ids.includes(m.id)).map(m => m.name).join(' & ') };
  }
  const monthRange = async m => { const from = (/^\d{4}-\d{2}$/.test(m || '') ? m : (await today()).slice(0, 7)) + '-01'; const to = (await q("SELECT ((date_trunc('month',$1::date) + interval '1 month') - interval '1 day')::date::text d", [from])).rows[0].d; return { from, to, month: from.slice(0, 7) }; };
  async function workingDays(from, to) {
    const S = await settings(), wk = S.weekend || [0, 6], hol = new Set((await q("SELECT to_char(date,'YYYY-MM-DD') d FROM holidays WHERE date BETWEEN $1 AND $2", [from, to])).rows.map(r => r.d));
    const out = []; for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) { const s = d.toISOString().slice(0, 10); if (!wk.includes(d.getUTCDay()) && !hol.has(s)) out.push(s); }
    return out;
  }
  const dayHours = async () => +((await settings()).attendance?.day_hours || 9);

  /* ---------- report builders: { title, columns:[[key,label,type]], rows } ---------- */
  const R = {
    async headcount(u, p) {
      const sc = await scope(u, p.partner); if (!sc) return null;
      const rows = (await q(`SELECT s.code, s.data->'personal'->>'name' name, s.category, coalesce(split_part(s.data->>'section',' › ',1),'') partner, coalesce(split_part(s.data->>'section',' › ',2),'') sub,
        s.data->>'designation' designation, s.data->'contract'->>'status' contract, s.data->>'doj' doj, s.status, mu.name manager FROM staff s LEFT JOIN users mu ON mu.id=${MID}
        WHERE s.status <> 'Left' AND ${sc.sql} ORDER BY partner, sub, s.code NULLS LAST`)).rows.map(r => ({ ...r, category: { ca_trainee: 'CA trainee', acca: 'ACCA', employee: 'Employee' }[r.category] || r.category }));
      return { title: `Headcount — ${sc.label}`, columns: [['code', 'Code'], ['name', 'Name'], ['category', 'Category'], ['partner', 'Partner group'], ['sub', 'Sub-section'], ['designation', 'Designation'], ['contract', 'Contract'], ['doj', 'Joined'], ['manager', 'Reporting to'], ['status', 'File status']], rows };
    },
    async attendance(u, p) {
      const sc = await scope(u, p.partner); if (!sc) return null;
      const { from, to, month } = await monthRange(p.month), t = await today(), end = to > t ? t : to, wd = await workingDays(from, end), dh = await dayHours();
      const staff = (await q(`SELECT s.id, s.code, s.data->'personal'->>'name' name, coalesce(split_part(s.data->>'section',' › ',2),'') sub, s.data->>'doj' doj FROM staff s WHERE coalesce(s.data->>'exempt','')<>'true' AND s.status IN ('Completed','In progress','Left') AND coalesce(s.data->>'exit_date','9999') >= $1 AND ${sc.sql} ORDER BY sub, s.code`, [from])).rows;
      const att = (await q(`SELECT staff_id, count(*)::int days, count(*) FILTER (WHERE late)::int late, coalesce(sum(extract(epoch from (out_at - in_at))/3600) FILTER (WHERE out_at IS NOT NULL),0)::float hours,
        coalesce(sum(greatest(0, extract(epoch from (out_at - in_at))/3600 - $3)) FILTER (WHERE out_at IS NOT NULL),0)::float ot FROM attendance WHERE date BETWEEN $1 AND $2 GROUP BY 1`, [from, end, dh])).rows;
      const lv = (await q(`SELECT lr.staff_id, count(*)::int n FROM leave_requests lr, generate_series(greatest(lr.from_date,$1::date), least(lr.to_date,$2::date), interval '1 day') g
        WHERE lr.status='Approved' AND lr.to_date >= $1 AND lr.from_date <= $2 AND extract(isodow from g) NOT IN (6,7) GROUP BY 1`, [from, end])).rows;
      const rows = staff.map(s => { const a = att.find(x => x.staff_id === s.id) || {}, l = lv.find(x => x.staff_id === s.id)?.n || 0, exp = wd.filter(d => !s.doj || d >= s.doj).length;
        return { code: s.code, name: s.name, sub: s.sub, working: exp, present: a.days || 0, late: a.late || 0, leave: l, absent: Math.max(0, exp - (a.days || 0) - l), hours: r2(a.hours || 0), overtime: r2(a.ot || 0) }; });
      const sh = await ot.sheet(u, month, p.partner), om = Object.fromEntries(sh.people.map(x => [x.code, x]));
      rows.forEach(r => { const o = om[r.code]; r.overtime = o ? r2(o.minutes / 60) : 0; r.ot_amount = o ? o.amount : 0; });
      return { title: `Attendance ${month} — ${sc.label}`, columns: [['code', 'Code'], ['name', 'Name'], ['sub', 'Sub-section'], ['working', 'Working days', 'n'], ['present', 'Present', 'n'], ['late', 'Late', 'n'], ['leave', 'On leave', 'n'], ['absent', 'Absent', 'n'], ['hours', 'Hours', 'n'], ['overtime', `Overtime hours (after ${dh} h; weekends in full)`, 'n'], ['ot_amount', 'Overtime pay', 'm']], rows, totals: true };
    },
    async leave(u, p) {
      const sc = await scope(u, p.partner); if (!sc) return null;
      const y = +(p.year || (await today()).slice(0, 4));
      const types = (await q('SELECT id, name FROM leave_types WHERE active ORDER BY id')).rows;
      const data = (await q(`SELECT s.id, s.code, s.data->'personal'->>'name' name, coalesce(split_part(s.data->>'section',' › ',2),'') sub, lr.type_id, coalesce(sum(lr.days),0)::float d
        FROM staff s LEFT JOIN leave_requests lr ON lr.staff_id=s.id AND lr.status='Approved' AND extract(year from lr.from_date)=$1 WHERE s.status <> 'Left' AND ${sc.sql} GROUP BY 1,2,3,4,5 ORDER BY sub, s.code`, [y])).rows;
      const by = {}; data.forEach(r => { by[r.id] = by[r.id] || { code: r.code, name: r.name, sub: r.sub, total: 0 }; if (r.type_id) { by[r.id]['t' + r.type_id] = r.d; by[r.id].total += r.d; } });
      return { title: `Leave taken ${y} — ${sc.label}`, columns: [['code', 'Code'], ['name', 'Name'], ['sub', 'Sub-section'], ...types.map(t => ['t' + t.id, t.name, 'n']), ['total', 'Total', 'n']], rows: Object.values(by) };
    },
    async payroll(u, p) {
      if (!isHR(u)) return null;
      const { month } = await monthRange(p.month);
      const run = (await q("SELECT id, status FROM pay_runs WHERE month=$1::date", [month + '-01'])).rows[0];
      const rows = run ? (await q(`SELECT s.code, s.data->'personal'->>'name' name, coalesce(split_part(s.data->>'section',' › ',1),'') partner, pl.gross::float gross, pl.bonus::float bonus, pl.pf_employee::float pf,
        pl.income_tax::float tax, pl.eobi_employee::float eobi, pl.loan_recovery::float loans, pl.reimbursements::float claims, pl.net::float net, (pl.pf_employer + pl.eobi_employer + pl.sessi_employer)::float employer
        FROM pay_lines pl JOIN staff s ON s.id=pl.staff_id WHERE pl.run_id=$1 ${p.partner ? `AND ${PID} = ${+p.partner}` : ''} ORDER BY s.code`, [run.id])).rows : [];
      return { title: `Payroll summary ${month}${run ? ' (' + run.status + ')' : ' — not prepared'}`, columns: [['code', 'Code'], ['name', 'Name'], ['partner', 'Partner group'], ['gross', 'Gross', 'm'], ['bonus', 'Bonus', 'm'], ['pf', 'PF (employee)', 'm'], ['tax', 'Income tax', 'm'], ['eobi', 'EOBI', 'm'], ['loans', 'Loans', 'm'], ['claims', 'Claims', 'm'], ['net', 'Net pay', 'm'], ['employer', 'Employer cost', 'm']], rows, totals: true };
    },
    async trainees(u, p) {
      const sc = await scope(u, p.partner); if (!sc) return null;
      const C = await dev.cfg(), t = await today();
      const ids = (await q(`SELECT s.id FROM staff s WHERE s.category IN ('ca_trainee','acca') AND s.status NOT IN ('Left','Draft') AND ${sc.sql} ORDER BY s.code`)).rows;
      const rows = []; for (const r of ids) { const x = await dev.trainee(r.id, C, t); rows.push({ code: x.code, name: x.name, body: x.body, crn: x.crn, start: x.start, end: x.end, elapsed: x.elapsed, hours: x.hours, required: x.required_hours, passed: x.passed.join(', '), alerts: x.alerts.map(a => a.text).join('; ') }); }
      return { title: `Trainee status (ICAP / ACCA) — ${sc.label}`, columns: [['code', 'Code'], ['name', 'Name'], ['body', 'Body'], ['crn', 'CRN / reg. no.'], ['start', 'Contract start'], ['end', 'Contract end'], ['elapsed', '% of period', 'n'], ['hours', 'Practical hours', 'n'], ['required', 'Required hours', 'n'], ['passed', 'Papers passed / exempt'], ['alerts', 'Alerts']], rows };
    },
    async timesheets(u, p) {
      const sc = await scope(u, p.partner); if (!sc) return null;
      const { from, to, month } = await monthRange(p.month);
      const rows = (await q(`SELECT s.code, s.data->'personal'->>'name' name, coalesce(split_part(s.data->>'section',' › ',2),'') sub, sum(t.hours)::float total,
        coalesce(sum(t.hours) FILTER (WHERE t.engagement_id IS NOT NULL),0)::float chargeable FROM timesheet_entries t JOIN staff s ON s.id=t.staff_id WHERE t.date BETWEEN $1 AND $2 AND ${sc.sql} GROUP BY 1,2,3 ORDER BY sub, s.code`, [from, to])).rows
        .map(r => ({ ...r, other: r2(r.total - r.chargeable), pct: r.total ? Math.round(r.chargeable / r.total * 100) : 0 }));
      return { title: `Timesheet hours ${month} — ${sc.label}`, columns: [['code', 'Code'], ['name', 'Name'], ['sub', 'Sub-section'], ['chargeable', 'Chargeable', 'n'], ['other', 'Non-chargeable', 'n'], ['total', 'Total', 'n'], ['pct', 'Chargeability %', 'n']], rows, totals: true };
    },
  };
  async function xlsx(rep) {
    const wb = new ExcelJS.Workbook(); wb.creator = 'Audit Firm HRM';
    const ws = wb.addWorksheet(rep.title.slice(0, 31).replace(/[\\/*?:[\]]/g, ' '));
    ws.addRow([rep.title]).font = { bold: true, size: 14, color: { argb: 'FF4F2D7F' } }; ws.addRow([`Generated ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })}`]).font = { italic: true, color: { argb: 'FF77717F' } }; ws.addRow([]);
    const h = ws.addRow(rep.columns.map(c => c[1])); h.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F2D7F' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
    rep.rows.forEach(r => ws.addRow(rep.columns.map(c => r[c[0]] ?? '')));
    if (rep.totals) { const t = ws.addRow(rep.columns.map((c, i) => i === 0 ? 'Total' : ['m', 'n'].includes(c[2]) ? r2(rep.rows.reduce((a, r) => a + (+r[c[0]] || 0), 0)) : '')); t.font = { bold: true }; }
    rep.columns.forEach((c, i) => { const col = ws.getColumn(i + 1); col.width = Math.min(40, Math.max(10, c[1].length + 2, ...rep.rows.slice(0, 200).map(r => String(r[c[0]] ?? '').length + 2))); if (c[2] === 'm') col.numFmt = '#,##0'; });
    ws.views = [{ state: 'frozen', ySplit: 4 }];
    return wb.xlsx.writeBuffer();
  }
  app.get('/api/reports/list', auth(), wrap(async (req, res) => {
    const sc = await scope(req.user); if (!sc) return res.json([]);
    res.json([['headcount', 'Headcount', 'Who is in each partner group and sub-section'], ['attendance', 'Attendance (month)', 'Present, late, leave, absent, hours and overtime'], ['leave', 'Leave taken (year)', 'Days taken by leave type'],
      ...(isHR(req.user) ? [['payroll', 'Payroll summary (month)', 'Gross, deductions, net and employer cost']] : []), ['trainees', 'Trainee status for ICAP / ACCA', 'Contract period, practical hours, papers passed'], ['timesheets', 'Timesheet hours (month)', 'Chargeable hours and chargeability']]
      .map(([k, t, d]) => ({ key: k, title: t, desc: d })));
  }));
  app.get('/api/reports/:kind', auth(), wrap(async (req, res) => {
    const kind = req.params.kind.replace(/\.xlsx$/, ''), f = R[kind]; if (!f) return bad(res, 'Unknown report', 404);
    const rep = await f(req.user, req.query); if (!rep) return bad(res, 'Not allowed', 403);
    if (req.params.kind.endsWith('.xlsx')) {
      const buf = await xlsx(rep);
      res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${rep.title.replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_').slice(0, 80)}.xlsx"` });
      return res.send(Buffer.from(buf));
    }
    res.json(rep);
  }));

  /* ---------- monthly HR pack per partner group ---------- */
  async function hrPack(u, p) {
    const sc = await scope(u, p.partner); if (!sc) return null;
    const { from, to, month } = await monthRange(p.month), t = await today(), end = to > t ? t : to, wd = await workingDays(from, end), dh = await dayHours();
    const staff = (await q(`SELECT s.id, s.code, s.category, s.status, s.data->'personal'->>'name' name, coalesce(nullif(split_part(s.data->>'section',' › ',2),''),'Unassigned') sub,
      s.data->>'doj' doj, s.data->>'exit_date' exit_date, s.data->>'exit_reason' exit_reason, s.data->>'designation' designation, s.data->>'exempt' exempt FROM staff s WHERE s.status NOT IN ('Draft','Submitted') AND ${sc.sql}`)).rows;
    const inAt = (s, d) => (!s.doj || s.doj <= d) && (!s.exit_date || s.exit_date >= d);
    const att = (await q(`SELECT staff_id, count(*)::int days, count(*) FILTER (WHERE late)::int late, coalesce(sum(greatest(0, extract(epoch from (out_at - in_at))/3600 - $3)) FILTER (WHERE out_at IS NOT NULL),0)::float ot
      FROM attendance WHERE date BETWEEN $1 AND $2 GROUP BY 1`, [from, end, dh])).rows;
    const lv = (await q(`SELECT lr.staff_id, count(*)::int n FROM leave_requests lr, generate_series(greatest(lr.from_date,$1::date), least(lr.to_date,$2::date), interval '1 day') g
      WHERE lr.status='Approved' AND lr.to_date >= $1 AND lr.from_date <= $2 GROUP BY 1`, [from, end])).rows;
    const ts = (await q(`SELECT staff_id, sum(hours)::float total, coalesce(sum(hours) FILTER (WHERE engagement_id IS NOT NULL),0)::float ch FROM timesheet_entries WHERE date BETWEEN $1 AND $2 GROUP BY 1`, [from, to])).rows;
    const sh = await ot.sheet(u, month, p.partner), otm = Object.fromEntries(sh.people.map(x => [x.id, x.minutes / 60]));
    att.forEach(a => a.ot = otm[a.staff_id] || 0);
    const subs = [...new Set(staff.map(s => s.sub))].sort();
    const rows = [...subs, 'Total'].map(sb => {
      const L = sb === 'Total' ? staff : staff.filter(s => s.sub === sb);
      const open = L.filter(s => inAt(s, from) && s.doj < from).length, close = L.filter(s => inAt(s, end)).length;
      const joiners = L.filter(s => s.doj >= from && s.doj <= to), leavers = L.filter(s => s.exit_date && s.exit_date >= from && s.exit_date <= to);
      const active = L.filter(s => inAt(s, end) || (s.exit_date && s.exit_date >= from));
      let exp = 0, pres = 0, leave = 0, late = 0, ot = 0, tot = 0, ch = 0;
      for (const s of active.filter(x => x.exempt !== 'true')) { const days = wd.filter(d => inAt(s, d)).length, a = att.find(x => x.staff_id === s.id) || {}, l = lv.find(x => x.staff_id === s.id)?.n || 0, tt = ts.find(x => x.staff_id === s.id) || {};
        exp += days; pres += a.days || 0; leave += Math.min(l, days); late += a.late || 0; ot += a.ot || 0; tot += tt.total || 0; ch += tt.ch || 0; }
      const absent = Math.max(0, exp - pres - leave), avg = (open + close) / 2 || 1;
      return { sub: sb, opening: open, joiners: joiners.length, leavers: leavers.length, closing: close, trainees: L.filter(s => inAt(s, end) && s.category !== 'employee').length,
        attrition: r2(leavers.length / avg * 100), attrition_annual: r2(leavers.length / avg * 1200), absenteeism: exp ? r2(absent / exp * 100) : 0, late, overtime: r2(ot), leave_days: leave, chargeability: tot ? Math.round(ch / tot * 100) : null };
    });
    const conf = (await q(`SELECT s.data->'personal'->>'name' name, c.status, c.track FROM probation_cases c JOIN staff s ON s.id=c.staff_id WHERE ${sc.sql} AND c.updated_at::date BETWEEN $1 AND $2 AND c.status IN ('pf','registration','done')`, [from, to])).rows;
    const C = await dev.cfg(), ending = [];
    for (const s of staff.filter(x => x.category !== 'employee' && inAt(x, end))) { const tr = await dev.trainee(s.id, C, t); if (tr?.end && tr.end >= t && tr.end <= new Date(Date.parse(t) + 90 * 864e5).toISOString().slice(0, 10)) ending.push({ name: s.name, end: tr.end }); }
    return { title: `Monthly HR pack — ${sc.label}`, group: sc.label, month, from, to, rows,
      joiners: staff.filter(s => s.doj >= from && s.doj <= to).map(s => ({ name: s.name, sub: s.sub, designation: s.designation, doj: s.doj })),
      leavers: staff.filter(s => s.exit_date && s.exit_date >= from && s.exit_date <= to).map(s => ({ name: s.name, sub: s.sub, date: s.exit_date, reason: s.exit_reason })),
      confirmations: conf, contracts_ending: ending, day_hours: dh };
  }
  app.get('/api/hrpack', auth(), wrap(async (req, res) => { const p = await hrPack(req.user, req.query); if (!p) return bad(res, 'Not allowed', 403); res.json(p); }));
  app.get('/api/hrpack.xlsx', auth(), wrap(async (req, res) => {
    const p = await hrPack(req.user, req.query); if (!p) return bad(res, 'Not allowed', 403);
    const buf = await xlsx({ title: `${p.title} ${p.month}`, columns: [['sub', 'Sub-section'], ['opening', 'Opening', 'n'], ['joiners', 'Joiners', 'n'], ['leavers', 'Leavers', 'n'], ['closing', 'Closing', 'n'], ['trainees', 'Trainees', 'n'], ['attrition', 'Attrition % (month)', 'n'], ['attrition_annual', 'Attrition % (annualised)', 'n'], ['absenteeism', 'Absenteeism %', 'n'], ['late', 'Late arrivals', 'n'], ['overtime', 'Overtime hours', 'n'], ['leave_days', 'Leave days', 'n'], ['chargeability', 'Chargeability %', 'n']], rows: p.rows });
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="HR_pack_${p.month}.xlsx"` }).send(Buffer.from(buf));
  }));

  /* ---------- salary certificate (self-service) ---------- */
  app.get('/api/certificates/years', auth(), wrap(async (req, res) => res.json((await q("SELECT id, name, to_char(start_date,'YYYY-MM-DD') start_date, to_char(end_date,'YYYY-MM-DD') end_date FROM tax_years ORDER BY start_date DESC")).rows)));
  app.get('/api/certificates/salary/:sid/:yearId', auth(), wrap(async (req, res) => {
    const sid = +req.params.sid; if (!(isHR(req.user) || req.user.staff_id === sid)) return bad(res, 'Not allowed', 403);
    const y = (await q("SELECT *, to_char(start_date,'YYYY-MM-DD') start_date, to_char(end_date,'YYYY-MM-DD') end_date FROM tax_years WHERE id=$1", [req.params.yearId])).rows[0]; if (!y) return bad(res, 'Not found', 404);
    const st = (await q('SELECT code, data FROM staff WHERE id=$1', [sid])).rows[0];
    const lines = (await q(`SELECT pl.id, to_char(r.month,'Mon YYYY') AS month, pl.gross::float gross, pl.bonus::float bonus, pl.income_tax::float tax, pl.pf_employee::float pf, pl.eobi_employee::float eobi, pl.net::float net
      FROM pay_lines pl JOIN pay_runs r ON r.id=pl.run_id WHERE pl.staff_id=$1 AND r.month BETWEEN $2 AND $3 AND r.status IN ('approved','paid') ORDER BY r.month`, [sid, y.start_date, y.end_date])).rows;
    const items = lines.length ? (await q(`SELECT name, min(sort_order) so, sum(amount)::float amount FROM pay_line_items WHERE line_id = ANY($1) GROUP BY name ORDER BY so, name`, [lines.map(l => l.id)])).rows : [];
    const S = await settings();
    res.json({ year: y, code: st?.code, name: st?.data.personal?.name, father: st?.data.personal?.father, cnic: st?.data.personal?.cnic, ntn: st?.data.bank?.ntn, designation: st?.data.designation, doj: st?.data.doj, exit_date: st?.data.exit_date,
      lines, items, firm: S.firmName, firm_ntn: S.firmNtn || '', firm_address: S.firmAddress || '', issued: await today() });
  }));

  /* ---------- provident fund ledger ---------- */
  async function pfLedger(sid) {
    const contrib = (await q(`SELECT to_char(r.month,'YYYY-MM-DD') date, to_char(r.month,'Mon YYYY') label, pl.pf_employee::float ee, pl.pf_employer::float er FROM pay_lines pl JOIN pay_runs r ON r.id=pl.run_id
      WHERE pl.staff_id=$1 AND r.status IN ('approved','paid') AND (pl.pf_employee > 0 OR pl.pf_employer > 0) ORDER BY r.month`, [sid])).rows;
    const manual = (await q("SELECT id, to_char(date,'YYYY-MM-DD') date, kind, amount::float amount, notes FROM pf_ledger WHERE staff_id=$1 ORDER BY date, id", [sid])).rows;
    const loans = (await q(`SELECT l.id, to_char(coalesce(l.paid_on, l.first_month),'YYYY-MM-DD') date, l.amount::float amount, l.instalment::float instalment, to_char(l.first_month,'YYYY-MM') first_month,
      coalesce((SELECT sum(x.amount) FROM loan_recoveries x WHERE x.loan_id=l.id),0)::float recovered FROM loans l WHERE l.staff_id=$1 AND l.kind='pf_loan' ORDER BY 2`, [sid])).rows;
    const recov = (await q(`SELECT to_char(r.month,'YYYY-MM-DD') date, to_char(r.month,'Mon YYYY') label, sum(x.amount)::float amount FROM loan_recoveries x JOIN loans l ON l.id=x.loan_id AND l.kind='pf_loan'
      JOIN pay_lines pl ON pl.id=x.line_id JOIN pay_runs r ON r.id=pl.run_id WHERE l.staff_id=$1 GROUP BY r.month ORDER BY r.month`, [sid])).rows;
    const ev = [
      ...contrib.map(c => ({ date: c.date, text: `Contribution ${c.label} (employee ${c.ee.toLocaleString('en-PK')} + firm ${c.er.toLocaleString('en-PK')})`, amount: r2(c.ee + c.er), kind: 'contribution' })),
      ...manual.map(m => ({ date: m.date, text: ({ opening: 'Opening balance', profit: 'Profit credited', withdrawal: 'Withdrawal', adjustment: 'Adjustment' })[m.kind] + (m.notes ? ' — ' + m.notes : ''), amount: m.kind === 'withdrawal' ? -Math.abs(m.amount) : m.amount, kind: m.kind, id: m.id })),
      ...loans.map(l => ({ date: l.date, text: `Loan against PF #${l.id} (Rs ${l.instalment.toLocaleString('en-PK')}/month from ${l.first_month})`, amount: -l.amount, kind: 'loan' })),
      ...recov.map(r => ({ date: r.date, text: `PF loan repaid through payroll ${r.label}`, amount: r.amount, kind: 'repayment' })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    let bal = 0; ev.forEach(e => { bal = r2(bal + e.amount); e.balance = bal; });
    const S = (await settings()).pf || {}, pct = +(S.loan_pct ?? 80);
    const own = r2(contrib.reduce((a, c) => a + c.ee, 0)), firm = r2(contrib.reduce((a, c) => a + c.er, 0)), outstanding = r2(loans.reduce((a, l) => a + l.amount - l.recovered, 0));
    const gross = r2(bal + outstanding);
    return { entries: ev, balance: bal, own, firm, outstanding, gross, loan_pct: pct, available: Math.max(0, r2(gross * pct / 100 - outstanding)), loans };
  }
  app.get('/api/pf', auth('hr'), wrap(async (req, res) => {
    const st = (await q(`SELECT s.id, s.code, s.data->'personal'->>'name' name, s.status, coalesce((s.data->'pay'->>'in_pf')::boolean,false) in_pf FROM staff s
      WHERE coalesce((s.data->'pay'->>'in_pf')::boolean,false) OR EXISTS (SELECT 1 FROM pf_ledger p WHERE p.staff_id=s.id) OR EXISTS (SELECT 1 FROM pay_lines pl WHERE pl.staff_id=s.id AND pl.pf_employee>0) ORDER BY s.code`)).rows;
    const out = []; for (const s of st) { const l = await pfLedger(s.id); out.push({ ...s, balance: l.balance, own: l.own, firm: l.firm, outstanding: l.outstanding, available: l.available }); }
    res.json(out);
  }));
  app.get('/api/pf/:sid', auth(), wrap(async (req, res) => {
    const sid = +req.params.sid; if (!(isHR(req.user) || req.user.staff_id === sid)) return bad(res, 'Not allowed', 403);
    const st = (await q("SELECT code, data FROM staff WHERE id=$1", [sid])).rows[0];
    res.json({ staff_id: sid, code: st?.code, name: st?.data.personal?.name, in_pf: !!st?.data.pay?.in_pf, ...(await pfLedger(sid)) });
  }));
  app.post('/api/pf/:sid/entry', auth('hr'), wrap(async (req, res) => {
    const b = req.body || {}, sid = +req.params.sid;
    if (!['opening', 'profit', 'withdrawal', 'adjustment'].includes(b.kind) || !b.date || !(+b.amount) || (b.kind !== 'adjustment' && +b.amount < 0)) return bad(res, 'Choose the kind, date and amount');
    if (b.kind === 'withdrawal') { const l = await pfLedger(sid); if (+b.amount > l.balance) return bad(res, `Withdrawal is more than the balance (Rs ${l.balance.toLocaleString('en-PK')})`); }
    await q('INSERT INTO pf_ledger(staff_id, date, kind, amount, notes, created_by) VALUES($1,$2,$3,$4,$5,$6)', [sid, b.date, b.kind, Math.abs(+b.amount) * (b.kind === 'adjustment' && +b.amount < 0 ? -1 : 1), String(b.notes || '').slice(0, 300), req.user.id]);
    await log(req.user, 'staff', sid, 'PF ledger entry', `${b.kind} ${b.amount}`);
    res.json({ ok: 1 });
  }));
  app.post('/api/pf/:sid/loan', auth('hrmanager'), wrap(async (req, res) => {
    const b = req.body || {}, sid = +req.params.sid, l = await pfLedger(sid);
    if (!(+b.amount > 0) || !(+b.instalment > 0) || !/^\d{4}-\d{2}$/.test(b.first_month || '')) return bad(res, 'Amount, monthly instalment and first recovery month are required');
    if (+b.amount > l.available) return bad(res, `The most that can be lent now is Rs ${l.available.toLocaleString('en-PK')} (${l.loan_pct}% of the fund balance, less loans outstanding)`);
    const r = (await q("INSERT INTO loans(staff_id, kind, amount, instalment, first_month, approved_by, reference, notes, paid_on, created_by) VALUES($1,'pf_loan',$2,$3,$4,$5,$6,$7,current_date,$8) RETURNING id",
      [sid, +b.amount, +b.instalment, b.first_month + '-01', req.user.name, b.reference || '', b.notes || 'Loan against provident fund', req.user.id])).rows[0];
    await log(req.user, 'staff', sid, 'PF loan granted', `Rs ${b.amount}, ${b.instalment}/month from ${b.first_month}`);
    res.json(r);
  }));
  app.delete('/api/pf/entry/:id', auth('hrmanager'), wrap(async (req, res) => { await q('DELETE FROM pf_ledger WHERE id=$1', [req.params.id]); res.json({ ok: 1 }); }));
  return { SCHEMA, pfLedger, async init() { await q(SCHEMA); } };
};
