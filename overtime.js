/* Overtime: office hours 9:30–6:30 (9 hours). Time worked beyond the standard hours on a working day is overtime;
   on a weekend or public holiday every hour worked is overtime. Worked from the app's check-in / check-out times.
   Each month HR sees every employee's overtime; the HR Manager approves and it goes to payroll as a one-off payment
   ("Overtime") for that month. Rates and eligibility are firm settings. */
const DEF = { pay: true, basis: 'gross', multiplier: 1, min_minutes: 30, round_to: 30, weekend_all: true, eligible: ['employee', 'ca_trainee', 'acca'], exclude_roles: ['manager'], monthly_cap_hours: 0 };

module.exports = (app, { q, auth, wrap, bad, log, settings, isHR, canApprove }) => {
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS overtime_months(staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, month DATE NOT NULL, minutes INT NOT NULL, paid_minutes INT NOT NULL,
  rate NUMERIC(12,2) NOT NULL, amount NUMERIC(14,2) NOT NULL, status TEXT NOT NULL DEFAULT 'approved', payment_id INT, notes TEXT DEFAULT '', approved_by TEXT, approved_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY(staff_id, month));`;
  const PID = "NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int", MID = "NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int";
  const r2 = n => Math.round(n * 100) / 100;
  async function cfg() { const S = await settings(), A = S.attendance || {}; return { std: +(A.day_hours || 9), start: A.start_time || '09:30', end: A.end_time || '18:30', weekend: S.weekend || [0, 6], ...DEF, ...(S.overtime || {}) }; }
  const monthOf = m => /^\d{4}-\d{2}$/.test(m || '') ? m : null;
  const lastDay = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10);

  // daily overtime for a set of staff in a month
  async function compute(month, staffIds, C) {
    const from = month + '-01', to = lastDay(month);
    const hol = new Set((await q("SELECT to_char(date,'YYYY-MM-DD') d FROM holidays WHERE date BETWEEN $1 AND $2", [from, to])).rows.map(r => r.d));
    const rows = (await q(`SELECT a.staff_id, to_char(a.date,'YYYY-MM-DD') date, to_char(a.in_at AT TIME ZONE 'Asia/Karachi','HH24:MI') in_time, to_char(a.out_at AT TIME ZONE 'Asia/Karachi','HH24:MI') out_time,
        CASE WHEN a.out_at IS NULL THEN NULL ELSE round(extract(epoch from (a.out_at - a.in_at))/60)::int END worked
      FROM attendance a WHERE a.date BETWEEN $1 AND $2 AND a.staff_id = ANY($3) ORDER BY a.date`, [from, to, staffIds])).rows;
    const by = {};
    for (const r of rows) {
      const dow = new Date(r.date + 'T00:00:00Z').getUTCDay(), off = C.weekend.includes(dow) || hol.has(r.date);
      let ot = r.worked == null ? 0 : off && C.weekend_all ? r.worked : Math.max(0, r.worked - C.std * 60);
      if (C.round_to > 1) ot = Math.floor(ot / C.round_to) * C.round_to;
      if (ot < C.min_minutes) ot = 0;
      (by[r.staff_id] = by[r.staff_id] || []).push({ ...r, off: off ? (hol.has(r.date) ? 'Holiday' : 'Weekend') : null, ot, missing_out: r.worked == null });
    }
    return by;
  }
  async function grossMap(ids, month) {
    const rows = (await q(`SELECT r.staff_id, coalesce(sum(l.amount),0)::float gross, coalesce(sum(l.amount) FILTER (WHERE pi.name ILIKE 'basic%'),0)::float basic
      FROM salary_revisions r JOIN salary_lines l ON l.revision_id=r.id JOIN pay_items pi ON pi.id=l.pay_item_id
      WHERE r.staff_id = ANY($1) AND r.id = (SELECT id FROM salary_revisions x WHERE x.staff_id=r.staff_id AND x.effective_from <= $2::date ORDER BY effective_from DESC LIMIT 1) GROUP BY r.staff_id`, [ids, lastDay(month)])).rows;
    return Object.fromEntries(rows.map(r => [r.staff_id, r]));
  }
  async function sheet(u, month, partner) {
    const C = await cfg();
    let where = "s.status IN ('Completed','In progress','Left')", args = [];
    if (!isHR(u)) { where += ` AND (s.id=$1 OR ${MID}=$2 OR ${PID} IN (SELECT id FROM partners WHERE signatory_user_id=$2))`; args = [u.staff_id || 0, u.id]; }
    if (partner) where += ` AND ${PID} = ${+partner}`;
    const staff = (await q(`SELECT s.id, s.code, s.category, s.data->'personal'->>'name' name, s.data->>'designation' designation, coalesce(nullif(split_part(s.data->>'section',' › ',2),''),'—') sub,
      (SELECT role FROM users WHERE staff_id=s.id LIMIT 1) role FROM staff s WHERE ${where} ORDER BY s.code`, args)).rows;
    const ids = staff.map(s => s.id), days = await compute(month, ids.length ? ids : [0], C), pay = await grossMap(ids.length ? ids : [0], month);
    const done = Object.fromEntries((await q("SELECT staff_id, minutes, paid_minutes, amount::float amount, status, approved_by, notes FROM overtime_months WHERE month=$1", [month + '-01'])).rows.map(r => [r.staff_id, r]));
    const people = staff.map(s => {
      const d = days[s.id] || [], mins = d.reduce((a, x) => a + x.ot, 0), wkend = d.filter(x => x.off).reduce((a, x) => a + x.ot, 0);
      const eligible = C.eligible.includes(s.category) && !C.exclude_roles.includes(s.role);
      const capped = C.monthly_cap_hours ? Math.min(mins, C.monthly_cap_hours * 60) : mins;
      const g = pay[s.id] || {}, base = C.basis === 'basic' ? g.basic || 0 : g.gross || 0;
      const rate = r2(base / 30 / C.std * C.multiplier);
      return { ...s, days: d.filter(x => x.ot > 0).length, minutes: mins, weekend_minutes: wkend, weekday_minutes: mins - wkend, missing_out: d.filter(x => x.missing_out).length,
        eligible, payable_minutes: eligible ? capped : 0, rate, amount: eligible && C.pay ? r2(capped / 60 * rate) : 0, approved: done[s.id] || null };
    });
    return { month, config: C, people };
  }

  app.get('/api/overtime', auth(), wrap(async (req, res) => {
    const m = monthOf(req.query.month) || (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM') m")).rows[0].m;
    if (!isHR(req.user) && req.user.role !== 'manager') { const s = await sheet(req.user, m); return res.json({ ...s, people: s.people.filter(p => p.id === req.user.staff_id) }); }
    res.json(await sheet(req.user, m, req.query.partner));
  }));
  app.get('/api/overtime/:sid', auth(), wrap(async (req, res) => {
    const sid = +req.params.sid, m = monthOf(req.query.month); if (!m) return bad(res, 'Month required');
    const s = await sheet(req.user, m); const p = s.people.find(x => x.id === sid); if (!p) return bad(res, 'Not allowed', 403);
    const days = (await compute(m, [sid], s.config))[sid] || [];
    res.json({ ...p, config: s.config, daily: days });
  }));
  // HR Manager approves a month's overtime for selected people → one-off "Overtime" payment in that month's payroll
  app.post('/api/overtime/approve', auth('hrmanager'), wrap(async (req, res) => {
    const b = req.body || {}, m = monthOf(b.month); if (!m) return bad(res, 'Month required');
    const run = (await q("SELECT status FROM pay_runs WHERE month=$1", [m + '-01'])).rows[0];
    if (run && ['approved', 'paid'].includes(run.status)) return bad(res, `Payroll for ${m} is already ${run.status}. Approve overtime into next month instead.`);
    const s = await sheet(req.user, m), ids = (b.staff_ids || []).map(Number);
    let n = 0, total = 0;
    for (const p of s.people.filter(x => ids.includes(x.id))) {
      const adj = b.adjust?.[p.id] != null ? Math.max(0, Math.round(+b.adjust[p.id] * 60)) : p.payable_minutes;
      const amount = r2(adj / 60 * p.rate);
      const old = (await q('SELECT payment_id FROM overtime_months WHERE staff_id=$1 AND month=$2', [p.id, m + '-01'])).rows[0];
      if (old?.payment_id) await q('DELETE FROM one_off_payments WHERE id=$1', [old.payment_id]);
      let pid = null;
      if (amount > 0 && s.config.pay) pid = (await q(`INSERT INTO one_off_payments(staff_id, month, kind, amount, taxable, approved_by, notes, created_by) VALUES($1,$2,'Overtime',$3,true,$4,$5,$6) RETURNING id`,
        [p.id, m + '-01', amount, req.user.name, `${(adj / 60).toFixed(1)} h × Rs ${p.rate}`, req.user.id])).rows[0].id;
      await q(`INSERT INTO overtime_months(staff_id, month, minutes, paid_minutes, rate, amount, status, payment_id, notes, approved_by) VALUES($1,$2,$3,$4,$5,$6,'approved',$7,$8,$9)
        ON CONFLICT(staff_id, month) DO UPDATE SET minutes=$3, paid_minutes=$4, rate=$5, amount=$6, status='approved', payment_id=$7, notes=$8, approved_by=$9, approved_at=now()`,
        [p.id, m + '-01', p.minutes, adj, p.rate, amount, pid, String(b.note || ''), req.user.name]);
      n++; total += amount;
    }
    await log(req.user, 'overtime', null, 'overtime approved', `${m}: ${n} people, Rs ${Math.round(total)}`);
    res.json({ approved: n, total: r2(total) });
  }));
  app.post('/api/overtime/undo', auth('hrmanager'), wrap(async (req, res) => {
    const b = req.body || {}, m = monthOf(b.month);
    const run = (await q("SELECT status FROM pay_runs WHERE month=$1", [m + '-01'])).rows[0];
    if (run && ['approved', 'paid'].includes(run.status)) return bad(res, 'That payroll is already approved');
    const r = (await q('DELETE FROM overtime_months WHERE staff_id=$1 AND month=$2 RETURNING payment_id', [b.staff_id, m + '-01'])).rows[0];
    if (r?.payment_id) await q('DELETE FROM one_off_payments WHERE id=$1', [r.payment_id]);
    res.json({ ok: 1 });
  }));
  app.get('/api/overtime-settings', auth('hr'), wrap(async (req, res) => res.json(await cfg())));
  app.put('/api/overtime-settings', auth('hrmanager'), wrap(async (req, res) => {
    const b = req.body || {};
    const v = { pay: !!b.pay, basis: b.basis === 'basic' ? 'basic' : 'gross', multiplier: Math.min(5, Math.max(0.5, +b.multiplier || 1)), min_minutes: Math.max(0, +b.min_minutes || 0), round_to: Math.max(1, +b.round_to || 1),
      weekend_all: b.weekend_all !== false, eligible: (b.eligible || []).filter(x => ['employee', 'ca_trainee', 'acca'].includes(x)), exclude_roles: (b.exclude_roles || []).filter(x => ['manager', 'hr', 'hrmanager', 'admin'].includes(x)), monthly_cap_hours: Math.max(0, +b.monthly_cap_hours || 0) };
    await q("INSERT INTO settings(key,value) VALUES('overtime',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(v)]);
    res.json(v);
  }));
  return { SCHEMA, sheet, cfg, async init() {
    await q(SCHEMA);
    // office hours 9:30 to 6:30 = 9 hours (only replaces the old defaults, never a firm's own choice)
    const S = await settings(), A = S.attendance || {};
    if (!S.office_hours_v2) {
      const next = { ...A, start_time: (!A.start_time || A.start_time === '09:00') ? '09:30' : A.start_time, end_time: A.end_time || '18:30', day_hours: (!A.day_hours || +A.day_hours === 8) ? 9 : A.day_hours };
      await q("INSERT INTO settings(key,value) VALUES('attendance',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(next)]);
      await q("INSERT INTO settings(key,value) VALUES('office_hours_v2','true') ON CONFLICT(key) DO NOTHING");
    }
  } };
};
