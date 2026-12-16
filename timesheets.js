/* Timesheets: weekly hours against client engagements (chargeable) or internal activities (non-chargeable).
   Staff fill a week and submit; the reporting head (or HR) approves. Partners and HR see hours by engagement
   (budget vs actual), by person and chargeability, scoped to their partner group. */
const ACTIVITIES = ['Training / CPD', 'Study / exam leave', 'Internal meeting', 'Firm admin', 'Business development', 'Idle / awaiting work'];
const KINDS = ['Statutory audit', 'Internal audit', 'Tax', 'Advisory', 'Review / limited assurance', 'Other'];

module.exports = (app, { q, auth, wrap, bad, log, isHR }) => {
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS engagements(id SERIAL PRIMARY KEY, client_id INT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, name TEXT NOT NULL, code TEXT DEFAULT '',
  kind TEXT DEFAULT 'Statutory audit', partner_id INT REFERENCES partners(id) ON DELETE SET NULL, budget_hours NUMERIC(8,1) DEFAULT 0, period_from DATE, period_to DATE,
  active BOOLEAN DEFAULT true, demo BOOLEAN DEFAULT false, created_at TIMESTAMPTZ DEFAULT now(), UNIQUE(client_id, name));
CREATE TABLE IF NOT EXISTS timesheet_weeks(staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, week_start DATE NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
  submitted_at TIMESTAMPTZ, approved_by INT, approved_at TIMESTAMPTZ, comment TEXT DEFAULT '', PRIMARY KEY(staff_id, week_start));
CREATE TABLE IF NOT EXISTS timesheet_entries(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, week_start DATE NOT NULL, date DATE NOT NULL,
  engagement_id INT REFERENCES engagements(id) ON DELETE CASCADE, activity TEXT, hours NUMERIC(4,1) NOT NULL CHECK (hours > 0 AND hours <= 24), notes TEXT DEFAULT '',
  CHECK ((engagement_id IS NULL) <> (activity IS NULL)));
CREATE INDEX IF NOT EXISTS ts_staff_date ON timesheet_entries(staff_id, date);`;
  const MID = "NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int", PID = "NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int";
  const monday = d => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const today = async () => (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD') d")).rows[0].d;
  // whose timesheets may this user see? (HR all; partner: own group; manager: team; self)
  async function visibleStaff(u) {
    if (isHR(u)) return null;
    return (await q(`SELECT s.id FROM staff s WHERE s.id=$1 OR ${MID}=$2 OR ${PID} IN (SELECT id FROM partners WHERE signatory_user_id=$2)`, [u.staff_id || 0, u.id])).rows.map(r => r.id);
  }
  async function canApproveFor(u, staffId) {
    if (isHR(u)) return true;
    return !!(await q(`SELECT 1 FROM staff s WHERE s.id=$1 AND (${MID}=$2 OR ${PID} IN (SELECT id FROM partners WHERE signatory_user_id=$2))`, [staffId, u.id])).rows[0];
  }

  // engagements
  app.get('/api/engagements', auth(), wrap(async (req, res) => res.json((await q(`SELECT e.*, to_char(e.period_from,'YYYY-MM-DD') period_from, to_char(e.period_to,'YYYY-MM-DD') period_to,
      c.name client, p.name partner, (SELECT coalesce(sum(t.hours),0)::float FROM timesheet_entries t WHERE t.engagement_id=e.id) actual
    FROM engagements e JOIN clients c ON c.id=e.client_id LEFT JOIN partners p ON p.id=e.partner_id ${req.query.all ? '' : 'WHERE e.active'} ORDER BY c.name, e.name`)).rows.map(r => ({ ...r, budget_hours: +r.budget_hours })))));
  app.post('/api/engagements', auth('hr'), wrap(async (req, res) => {
    const b = req.body || {};
    if (!b.client_id || !String(b.name || '').trim()) return bad(res, 'Choose the client and give the engagement a name');
    const v = [b.client_id, b.name.trim(), b.code || '', KINDS.includes(b.kind) ? b.kind : 'Other', b.partner_id || null, +b.budget_hours || 0, b.period_from || null, b.period_to || null, b.active !== false];
    try {
      const r = b.id ? (await q('UPDATE engagements SET client_id=$1,name=$2,code=$3,kind=$4,partner_id=$5,budget_hours=$6,period_from=$7,period_to=$8,active=$9 WHERE id=$10 RETURNING id', [...v, b.id])).rows[0]
        : (await q('INSERT INTO engagements(client_id,name,code,kind,partner_id,budget_hours,period_from,period_to,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id', v)).rows[0];
      res.json(r);
    } catch (e) { if (e.code === '23505') return bad(res, 'That client already has an engagement with this name'); throw e; }
  }));

  // my week
  app.get('/api/timesheets/week', auth(), wrap(async (req, res) => {
    const u = req.user, sid = req.query.staff ? +req.query.staff : u.staff_id;
    if (!sid) return bad(res, 'Your login is not linked to a staff record');
    if (sid !== u.staff_id) { const vis = await visibleStaff(u); if (vis && !vis.includes(sid)) return bad(res, 'Not allowed', 403); }
    const ws = monday(req.query.week || await today()), we = addDays(ws, 6);
    const head = (await q("SELECT status, comment, to_char(submitted_at,'YYYY-MM-DD HH24:MI') submitted_at, approved_at FROM timesheet_weeks WHERE staff_id=$1 AND week_start=$2", [sid, ws])).rows[0] || { status: 'draft' };
    const entries = (await q("SELECT id, to_char(date,'YYYY-MM-DD') date, engagement_id, activity, hours::float hours, notes FROM timesheet_entries WHERE staff_id=$1 AND week_start=$2 ORDER BY id", [sid, ws])).rows;
    // suggestions from client deployments and attendance (hours on site)
    const deployed = (await q(`SELECT DISTINCT d.client_id, c.name client FROM deployments d JOIN clients c ON c.id=d.client_id WHERE d.staff_id=$1 AND d.from_date <= $3 AND d.to_date >= $2`, [sid, ws, we])).rows;
    const att = (await q(`SELECT to_char(a.date,'YYYY-MM-DD') date, round((extract(epoch from (coalesce(a.out_at, a.in_at) - a.in_at))/3600)::numeric, 1)::float hours, c.id client_id, c.name client
      FROM attendance a LEFT JOIN locations l ON l.id=a.in_loc_id LEFT JOIN clients c ON c.id=l.client_id WHERE a.staff_id=$1 AND a.date BETWEEN $2 AND $3`, [sid, ws, we])).rows;
    const engs = (await q(`SELECT e.id, e.name, e.code, e.kind, c.id client_id, c.name client FROM engagements e JOIN clients c ON c.id=e.client_id WHERE e.active ORDER BY c.name, e.name`)).rows;
    const hol = (await q("SELECT to_char(date,'YYYY-MM-DD') date, name FROM holidays WHERE date BETWEEN $1 AND $2", [ws, we])).rows;
    const lv = (await q(`SELECT to_char(g::date,'YYYY-MM-DD') date, lt.name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id, generate_series(greatest(lr.from_date,$2::date), least(lr.to_date,$3::date), interval '1 day') g
      WHERE lr.staff_id=$1 AND lr.status='Approved' AND lr.to_date >= $2 AND lr.from_date <= $3`, [sid, ws, we])).rows;
    res.json({ staff_id: sid, week_start: ws, days: [...Array(7)].map((_, i) => addDays(ws, i)), ...head, entries, deployed, attendance: att, engagements: engs, activities: ACTIVITIES, holidays: hol, leave: lv });
  }));
  // save the week (replace its entries); submit=true sends it for approval
  app.put('/api/timesheets/week', auth(), wrap(async (req, res) => {
    const u = req.user, b = req.body || {}, sid = u.staff_id;
    if (!sid) return bad(res, 'Your login is not linked to a staff record');
    const ws = monday(b.week_start), we = addDays(ws, 6);
    const cur = (await q('SELECT status FROM timesheet_weeks WHERE staff_id=$1 AND week_start=$2', [sid, ws])).rows[0];
    if (cur && ['submitted', 'approved'].includes(cur.status)) return bad(res, cur.status === 'approved' ? 'This week is approved and locked' : 'This week is waiting for approval. Ask your reporting head to return it to change it.');
    const rows = (Array.isArray(b.entries) ? b.entries : []).filter(e => +e.hours > 0);
    for (const e of rows) {
      if (!(e.date >= ws && e.date <= we)) return bad(res, 'An entry is outside this week');
      if (!e.engagement_id && !ACTIVITIES.includes(e.activity)) return bad(res, 'Choose an engagement or an internal activity for each row');
      if (+e.hours > 24) return bad(res, 'Hours in a day cannot exceed 24');
    }
    const perDay = {}; rows.forEach(e => perDay[e.date] = (perDay[e.date] || 0) + +e.hours);
    if (Object.values(perDay).some(h => h > 24)) return bad(res, 'More than 24 hours on one day');
    if (b.submit && !rows.length) return bad(res, 'Add some hours before submitting');
    await q('DELETE FROM timesheet_entries WHERE staff_id=$1 AND week_start=$2', [sid, ws]);
    for (const e of rows) await q('INSERT INTO timesheet_entries(staff_id, week_start, date, engagement_id, activity, hours, notes) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [sid, ws, e.date, e.engagement_id || null, e.engagement_id ? null : e.activity, Math.round(+e.hours * 2) / 2, String(e.notes || '').slice(0, 300)]);
    await q(`INSERT INTO timesheet_weeks(staff_id, week_start, status, submitted_at) VALUES($1,$2,$3,$4) ON CONFLICT(staff_id, week_start) DO UPDATE SET status=EXCLUDED.status, submitted_at=EXCLUDED.submitted_at, comment=''`,
      [sid, ws, b.submit ? 'submitted' : 'draft', b.submit ? new Date() : null]);
    res.json({ ok: 1, status: b.submit ? 'submitted' : 'draft' });
  }));
  // approvals
  app.get('/api/timesheets/pending', auth(), wrap(async (req, res) => {
    const u = req.user;
    const rows = (await q(`SELECT w.staff_id, to_char(w.week_start,'YYYY-MM-DD') week_start, to_char(w.submitted_at,'YYYY-MM-DD') submitted, s.data->'personal'->>'name' name, s.code,
        (SELECT coalesce(sum(hours),0)::float FROM timesheet_entries t WHERE t.staff_id=w.staff_id AND t.week_start=w.week_start) total,
        (SELECT coalesce(sum(hours),0)::float FROM timesheet_entries t WHERE t.staff_id=w.staff_id AND t.week_start=w.week_start AND t.engagement_id IS NOT NULL) chargeable
      FROM timesheet_weeks w JOIN staff s ON s.id=w.staff_id WHERE w.status='submitted' ${isHR(u) ? '' : `AND (${MID}=$1 OR ${PID} IN (SELECT id FROM partners WHERE signatory_user_id=$1))`} ORDER BY w.week_start, name`, isHR(u) ? [] : [u.id])).rows;
    res.json(rows);
  }));
  app.post('/api/timesheets/review', auth(), wrap(async (req, res) => {
    const b = req.body || {};
    if (!(await canApproveFor(req.user, +b.staff_id))) return bad(res, 'Not allowed', 403);
    const ws = monday(b.week_start), ok = b.action === 'approve';
    const r = await q(`UPDATE timesheet_weeks SET status=$3, approved_by=$4, approved_at=now(), comment=$5 WHERE staff_id=$1 AND week_start=$2 AND status='submitted'`, [b.staff_id, ws, ok ? 'approved' : 'returned', req.user.id, String(b.comment || '').slice(0, 300)]);
    if (!r.rowCount) return bad(res, 'That week is not waiting for approval');
    res.json({ ok: 1 });
  }));
  // report: hours by engagement and by person for a period, scoped
  app.get('/api/timesheets/report', auth(), wrap(async (req, res) => {
    const u = req.user, from = req.query.from || (await today()).slice(0, 8) + '01', to = req.query.to || await today();
    let vis = await visibleStaff(u); if (vis && !vis.length) vis = [0];
    const part = req.query.partner ? +req.query.partner : null;
    const filt = `t.date BETWEEN $1 AND $2 ${vis ? 'AND t.staff_id = ANY($3)' : ''} ${part ? `AND ${PID} = ${part}` : ''}`;
    const args = vis ? [from, to, vis] : [from, to];
    const byEng = (await q(`SELECT e.id, e.name, e.code, e.kind, c.name client, e.budget_hours::float budget, sum(t.hours)::float hours, count(DISTINCT t.staff_id)::int people,
        (SELECT coalesce(sum(x.hours),0)::float FROM timesheet_entries x WHERE x.engagement_id=e.id) to_date
      FROM timesheet_entries t JOIN staff s ON s.id=t.staff_id JOIN engagements e ON e.id=t.engagement_id JOIN clients c ON c.id=e.client_id WHERE ${filt} GROUP BY e.id, c.name ORDER BY hours DESC`, args)).rows;
    const byPerson = (await q(`SELECT s.id, s.code, s.category, s.data->'personal'->>'name' name, coalesce(nullif(split_part(s.data->>'section',' › ',2),''),'—') sub,
        sum(t.hours)::float total, coalesce(sum(t.hours) FILTER (WHERE t.engagement_id IS NOT NULL),0)::float chargeable
      FROM timesheet_entries t JOIN staff s ON s.id=t.staff_id WHERE ${filt} GROUP BY s.id ORDER BY name`, args)).rows.map(r => ({ ...r, pct: r.total ? Math.round(r.chargeable / r.total * 100) : 0 }));
    const byActivity = (await q(`SELECT t.activity, sum(t.hours)::float hours FROM timesheet_entries t JOIN staff s ON s.id=t.staff_id WHERE ${filt} AND t.activity IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`, args)).rows;
    const missing = (await q(`SELECT s.id, s.data->'personal'->>'name' name FROM staff s WHERE $1::date IS NOT NULL AND $2::date IS NOT NULL AND s.status IN ('Completed','In progress') AND coalesce(s.data->>'exempt','')<>'true' ${vis ? 'AND s.id = ANY($3)' : ''} ${part ? `AND ${PID} = ${part}` : ''}
      AND NOT EXISTS (SELECT 1 FROM timesheet_weeks w WHERE w.staff_id=s.id AND w.week_start = date_trunc('week', (now() AT TIME ZONE 'Asia/Karachi')::date - 7)::date AND w.status IN ('submitted','approved')) ORDER BY name`, args)).rows;
    res.json({ from, to, byEng, byPerson, byActivity, missing_last_week: missing });
  }));
  return { SCHEMA, KINDS, ACTIVITIES, monday, async init() { await q(SCHEMA); } };
};
