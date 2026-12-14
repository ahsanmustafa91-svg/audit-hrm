/* Trainee articleship (ICAP / ACCA training contract, practical training log, exam attempts, alerts)
   and CPD for qualified staff (hours by year against the body's requirement, certificates, shortfall warning).
   Requirement figures are firm settings (Settings › Training & CPD) so they can follow the institutes' current rules. */
const DEFAULTS = {
  articles: { ICAP: { months: 42, hours: 4800, leave_days: 130, joining_report_days: 15 }, ACCA: { months: 36, hours: 4800 }, alert_days: 90 },
  cpd: { ICAP: { hours: 40, structured: 20 }, ACCA: { hours: 40, structured: 21 }, OTHER: { hours: 40, structured: 20 } },
};
const AREAS = ['Audit & assurance', 'Tax', 'Accounting', 'Advisory', 'Internal audit', 'Other'];
const KIND_AREA = { 'Statutory audit': 'Audit & assurance', 'Review / limited assurance': 'Audit & assurance', 'Internal audit': 'Internal audit', Tax: 'Tax', Advisory: 'Advisory', Other: 'Other' };
const LEVELS = { ICAP: ['PRC', 'CAF', 'CFAP', 'MSA'], ACCA: ['Applied Knowledge', 'Applied Skills', 'Strategic Professional', 'Ethics module'] };
const RESULTS = ['Awaited', 'Pass', 'Fail', 'Absent', 'Exempt'];

module.exports = (app, { q, auth, wrap, bad, log, settings, isHR }) => {
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS articles(staff_id INT PRIMARY KEY REFERENCES staff(id) ON DELETE CASCADE, body TEXT NOT NULL, contract_no TEXT DEFAULT '', start_date DATE, end_date DATE,
  required_hours INT, principal TEXT DEFAULT '', notes TEXT DEFAULT '', updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS training_log(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, area TEXT NOT NULL, from_date DATE NOT NULL, to_date DATE NOT NULL,
  hours NUMERIC(7,1) NOT NULL CHECK (hours > 0), client TEXT DEFAULT '', supervisor TEXT DEFAULT '', notes TEXT DEFAULT '', added_by INT, verified_by INT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS exam_attempts(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, body TEXT NOT NULL, level TEXT NOT NULL, paper TEXT NOT NULL,
  session TEXT NOT NULL, result TEXT NOT NULL DEFAULT 'Awaited', marks INT, file_id INT, added_by INT, verified_by INT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS cpd(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, body TEXT NOT NULL, title TEXT NOT NULL, provider TEXT DEFAULT '',
  date DATE NOT NULL, hours NUMERIC(5,1) NOT NULL CHECK (hours > 0), structured BOOLEAN DEFAULT true, file_id INT, added_by INT, verified_by INT, created_at TIMESTAMPTZ DEFAULT now());`;
  const cfg = async () => { const s = (await settings()).development || {}, a = s.articles || {};
    return { articles: { ...DEFAULTS.articles, ...a, ICAP: { ...DEFAULTS.articles.ICAP, ...(a.ICAP || {}) }, ACCA: { ...DEFAULTS.articles.ACCA, ...(a.ACCA || {}) } }, cpd: { ...DEFAULTS.cpd, ...(s.cpd || {}) } }; };
  const today = async () => (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD') d")).rows[0].d;
  const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
  async function mayView(u, sid) {
    if (isHR(u) || u.staff_id === +sid) return true;
    return !!(await q(`SELECT 1 FROM staff s WHERE s.id=$1 AND (NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int=$2 OR NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int IN (SELECT id FROM partners WHERE signatory_user_id=$2))`, [sid, u.id])).rows[0];
  }
  const mayEdit = (u, sid) => isHR(u) || u.staff_id === +sid;

  async function trainee(sid, C, t) {
    const st = (await q(`SELECT s.id, s.code, s.category, s.status, s.data->'personal'->>'name' name, s.data->>'doj' doj, s.data->>'section' section, s.data->'prof' prof, s.data->'icap_joining' icap_joining FROM staff s WHERE s.id=$1`, [sid])).rows[0];
    if (!st) return null;
    const body = st.category === 'acca' ? 'ACCA' : 'ICAP';
    const a = (await q("SELECT *, to_char(start_date,'YYYY-MM-DD') start_date, to_char(end_date,'YYYY-MM-DD') end_date FROM articles WHERE staff_id=$1", [sid])).rows[0] || null;
    const rule = C.articles[body] || { months: 36, hours: 4800 };
    const start = a?.start_date || st.doj, end = a?.end_date || (start ? new Date(new Date(start).setMonth(new Date(start).getMonth() + rule.months)).toISOString().slice(0, 10) : null);
    const req = a?.required_hours || rule.hours;
    const logged = (await q('SELECT coalesce(sum(hours),0)::float h FROM training_log WHERE staff_id=$1', [sid])).rows[0].h;
    const ts = (await q("SELECT coalesce(sum(hours),0)::float h FROM timesheet_entries t JOIN timesheet_weeks w ON w.staff_id=t.staff_id AND w.week_start=t.week_start AND w.status='approved' WHERE t.staff_id=$1 AND t.engagement_id IS NOT NULL", [sid])).rows[0].h;
    const hours = logged + ts;
    const elapsed = start && end ? Math.min(1, Math.max(0, days(start, t) / Math.max(1, days(start, end)))) : 0;
    const exams = (await q("SELECT * FROM exam_attempts WHERE staff_id=$1 ORDER BY created_at DESC", [sid])).rows;
    const passed = [...new Set(exams.filter(e => ['Pass', 'Exempt'].includes(e.result)).map(e => e.level + ' · ' + e.paper))];
    const alerts = [];
    if (end) { const left = days(t, end); if (left < 0) alerts.push({ level: 'bad', text: `Training contract ended ${-left} day(s) ago` }); else if (left <= C.articles.alert_days) alerts.push({ level: 'warn', text: `Contract ends in ${left} day(s) (${end})` }); }
    if (!a) alerts.push({ level: 'warn', text: 'Training contract details not recorded' });
    if (req && elapsed > 0.1 && hours < req * elapsed * 0.8) alerts.push({ level: 'warn', text: `Practical hours behind: ${Math.round(hours)} of about ${Math.round(req * elapsed)} expected by now` });
    if (exams.some(e => e.result === 'Awaited')) alerts.push({ level: '', text: 'Exam result awaited' });
    // CA trainees: one ICAP leave allowance for the whole period, and joining reported on the ICAP portal
    let leave = null;
    if (st.category === 'ca_trainee') {
      const allowed = +(rule.leave_days ?? 130);
      const u = (await q(`SELECT coalesce(sum(lr.days) FILTER (WHERE lr.status='Approved'),0)::float a, coalesce(sum(lr.days) FILTER (WHERE lr.status='Pending'),0)::float p FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id
        WHERE lr.staff_id=$1 AND lr.status IN ('Approved','Pending') AND lt.paid AND lt.trainee_pool IS NOT FALSE AND lr.to_date >= $2`, [sid, start || '1900-01-01'])).rows[0];
      leave = { allowed, taken: u.a, pending: u.p, left: Math.max(0, allowed - u.a - u.p) };
      if (leave.left <= 10) alerts.push({ level: leave.left ? 'warn' : 'bad', text: `ICAP leave: ${leave.left} of ${allowed} days left` });
      if (!st.icap_joining && st.doj) { const ago = days(st.doj, t); alerts.push({ level: ago > (rule.joining_report_days || 15) ? 'bad' : 'warn', text: 'Joining not yet reported on the ICAP portal' }); }
    }
    return { ...st, leave, body, crn: body === 'ICAP' ? st.prof?.icap_crn : st.prof?.acca_no, contract: a, start, end, required_hours: req, hours: Math.round(hours), hours_logged: logged, hours_timesheets: ts, elapsed: Math.round(elapsed * 100), exams_count: exams.length, passed, alerts };
  }
  function cpdBodies(st) {
    const q2 = (st.data.quals || []).filter(x => /member|qualified|fellow|associate|chartered/i.test(x.status || '') && x.body);
    const b = q2.map(x => /icap|chartered accountants of pakistan/i.test(x.body) ? 'ICAP' : /acca/i.test(x.body) ? 'ACCA' : String(x.body).slice(0, 20));
    if (st.data.cpd_body) b.unshift(st.data.cpd_body);
    return [...new Set(b)];
  }
  async function cpdFor(sid, C, year) {
    const st = (await q("SELECT id, code, category, data FROM staff WHERE id=$1", [sid])).rows[0]; if (!st) return null;
    const bodies = cpdBodies(st);
    const rows = (await q("SELECT id, body, title, provider, to_char(date,'YYYY-MM-DD') date, hours::float hours, structured, file_id, verified_by FROM cpd WHERE staff_id=$1 AND extract(year from date)=$2 ORDER BY date DESC", [sid, year])).rows;
    const t = await today(), frac = +t.slice(0, 4) > year ? 1 : (days(`${year}-01-01`, t) + 1) / 365;
    const status = bodies.map(b => { const r = C.cpd[b] || C.cpd.OTHER, mine = rows.filter(x => x.body === b), h = mine.reduce((a, x) => a + x.hours, 0), s = mine.filter(x => x.structured).reduce((a, x) => a + x.hours, 0);
      const short = Math.max(0, r.hours - h), behind = h < r.hours * frac * 0.9;
      return { body: b, required: r.hours, structured_required: r.structured, hours: h, structured: s, short, warn: short > 0 && behind, pct: Math.min(100, Math.round(h / r.hours * 100)) }; });
    return { staff_id: st.id, code: st.code, name: st.data.personal?.name, section: st.data.section, bodies, year, rows, status };
  }

  app.get('/api/dev/config', auth(), wrap(async (req, res) => res.json({ ...(await cfg()), areas: AREAS, levels: LEVELS, results: RESULTS })));
  // HR / partner list of trainees with progress and alerts
  app.get('/api/articles', auth(), wrap(async (req, res) => {
    const u = req.user, C = await cfg(), t = await today();
    const ids = (await q(`SELECT s.id FROM staff s WHERE s.category IN ('ca_trainee','acca') AND s.status <> 'Left' AND s.status <> 'Draft'
      ${isHR(u) ? '' : "AND (NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int=$1 OR NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int IN (SELECT id FROM partners WHERE signatory_user_id=$1))"} ORDER BY s.code`, isHR(u) ? [] : [u.id])).rows;
    const out = []; for (const r of ids) out.push(await trainee(r.id, C, t));
    res.json(out);
  }));
  app.get('/api/articles/:sid', auth(), wrap(async (req, res) => {
    if (!(await mayView(req.user, req.params.sid))) return bad(res, 'Not allowed', 403);
    const C = await cfg(), tr = await trainee(+req.params.sid, C, await today()); if (!tr) return bad(res, 'Not found', 404);
    const logRows = (await q("SELECT id, area, to_char(from_date,'YYYY-MM-DD') from_date, to_char(to_date,'YYYY-MM-DD') to_date, hours::float hours, client, supervisor, notes, verified_by FROM training_log WHERE staff_id=$1 ORDER BY from_date DESC", [tr.id])).rows;
    const tsAreas = (await q(`SELECT e.kind, c.name client, sum(t.hours)::float hours, min(t.date) f, max(t.date) l FROM timesheet_entries t JOIN timesheet_weeks w ON w.staff_id=t.staff_id AND w.week_start=t.week_start AND w.status='approved'
      JOIN engagements e ON e.id=t.engagement_id JOIN clients c ON c.id=e.client_id WHERE t.staff_id=$1 GROUP BY 1,2 ORDER BY 3 DESC`, [tr.id])).rows.map(r => ({ ...r, area: KIND_AREA[r.kind] || 'Other' }));
    const exams = (await q("SELECT * FROM exam_attempts WHERE staff_id=$1 ORDER BY created_at DESC", [tr.id])).rows;
    res.json({ ...tr, log: logRows, from_timesheets: tsAreas, exams, can_edit: mayEdit(req.user, tr.id), is_hr: isHR(req.user) });
  }));
  // the CA trainee reports their joining on the ICAP portal, then records it here (HR can record it for them)
  app.post('/api/articles/:sid/icap-joining', auth(), wrap(async (req, res) => {
    const sid = +req.params.sid, b = req.body || {};
    if (!mayEdit(req.user, sid)) return bad(res, 'Not allowed', 403);
    const st = (await q('SELECT category FROM staff WHERE id=$1', [sid])).rows[0];
    if (st?.category !== 'ca_trainee') return bad(res, 'Only CA trainees report joining on the ICAP portal');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || b.date > await today()) return bad(res, 'Enter the date you reported your joining on the ICAP portal');
    const v = { date: b.date, ref: String(b.ref || '').slice(0, 80), by: req.user.name, at: new Date().toISOString() };
    await q("UPDATE staff SET data = data || jsonb_build_object('icap_joining', $2::jsonb), updated_at=now() WHERE id=$1", [sid, JSON.stringify(v)]);
    await log(req.user, 'staff', sid, 'ICAP joining reported', `${b.date}${v.ref ? ' · ref ' + v.ref : ''}`);
    res.json({ ok: 1 });
  }));
  app.put('/api/articles/:sid', auth('hr'), wrap(async (req, res) => {
    const b = req.body || {}, sid = +req.params.sid;
    await q(`INSERT INTO articles(staff_id, body, contract_no, start_date, end_date, required_hours, principal, notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT(staff_id) DO UPDATE SET body=$2, contract_no=$3, start_date=$4, end_date=$5, required_hours=$6, principal=$7, notes=$8, updated_at=now()`,
      [sid, b.body === 'ACCA' ? 'ACCA' : 'ICAP', b.contract_no || '', b.start_date || null, b.end_date || null, +b.required_hours || null, b.principal || '', b.notes || '']);
    await log(req.user, 'staff', sid, 'training contract updated', `${b.start_date || ''} → ${b.end_date || ''}`);
    res.json({ ok: 1 });
  }));
  app.post('/api/articles/:sid/log', auth(), wrap(async (req, res) => {
    const b = req.body || {}, sid = +req.params.sid; if (!mayEdit(req.user, sid)) return bad(res, 'Not allowed', 403);
    if (!AREAS.includes(b.area) || !b.from_date || !b.to_date || !(+b.hours > 0)) return bad(res, 'Fill in the area, dates and hours');
    await q('INSERT INTO training_log(staff_id, area, from_date, to_date, hours, client, supervisor, notes, added_by, verified_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [sid, b.area, b.from_date, b.to_date, +b.hours, b.client || '', b.supervisor || '', b.notes || '', req.user.id, isHR(req.user) ? req.user.id : null]);
    res.json({ ok: 1 });
  }));
  app.post('/api/articles/:sid/exams', auth(), wrap(async (req, res) => {
    const b = req.body || {}, sid = +req.params.sid; if (!mayEdit(req.user, sid)) return bad(res, 'Not allowed', 403);
    if (!b.level || !String(b.paper || '').trim() || !String(b.session || '').trim()) return bad(res, 'Fill in the level, paper and session');
    await q('INSERT INTO exam_attempts(staff_id, body, level, paper, session, result, marks, file_id, added_by, verified_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [sid, b.body === 'ACCA' ? 'ACCA' : 'ICAP', b.level, b.paper.trim(), b.session.trim(), RESULTS.includes(b.result) ? b.result : 'Awaited', b.marks ? +b.marks : null, b.file_id || null, req.user.id, isHR(req.user) ? req.user.id : null]);
    await log(req.user, 'staff', sid, 'exam attempt added', `${b.level} ${b.paper} ${b.session}: ${b.result}`);
    res.json({ ok: 1 });
  }));
  app.put('/api/exams/:id', auth(), wrap(async (req, res) => {
    const e = (await q('SELECT * FROM exam_attempts WHERE id=$1', [req.params.id])).rows[0]; if (!e || !mayEdit(req.user, e.staff_id)) return bad(res, 'Not allowed', 403);
    const b = req.body || {};
    await q('UPDATE exam_attempts SET result=$2, marks=$3, file_id=coalesce($4,file_id), verified_by=$5 WHERE id=$1', [e.id, RESULTS.includes(b.result) ? b.result : e.result, b.marks ? +b.marks : e.marks, b.file_id || null, isHR(req.user) ? req.user.id : null]);
    res.json({ ok: 1 });
  }));
  app.delete('/api/training/:kind/:id', auth(), wrap(async (req, res) => {
    const t = { log: 'training_log', exam: 'exam_attempts', cpd: 'cpd' }[req.params.kind]; if (!t) return bad(res, 'Unknown');
    const r = (await q(`SELECT staff_id, verified_by FROM ${t} WHERE id=$1`, [req.params.id])).rows[0];
    if (!r || !(isHR(req.user) || (req.user.staff_id === r.staff_id && !r.verified_by))) return bad(res, 'Not allowed — verified entries can only be removed by HR', 403);
    await q(`DELETE FROM ${t} WHERE id=$1`, [req.params.id]); res.json({ ok: 1 });
  }));
  app.post('/api/training/:kind/:id/verify', auth('hr'), wrap(async (req, res) => {
    const t = { log: 'training_log', exam: 'exam_attempts', cpd: 'cpd' }[req.params.kind]; if (!t) return bad(res, 'Unknown');
    await q(`UPDATE ${t} SET verified_by=$2 WHERE id=$1`, [req.params.id, req.user.id]); res.json({ ok: 1 });
  }));

  // CPD
  app.get('/api/cpd', auth(), wrap(async (req, res) => {
    const u = req.user, C = await cfg(), year = +(req.query.year || (await today()).slice(0, 4));
    if (req.query.staff) { if (!(await mayView(u, req.query.staff))) return bad(res, 'Not allowed', 403); return res.json({ ...(await cpdFor(+req.query.staff, C, year)), can_edit: mayEdit(u, +req.query.staff), is_hr: isHR(u) }); }
    if (!isHR(u)) return res.json(u.staff_id ? { ...(await cpdFor(u.staff_id, C, year)), can_edit: true } : null);
    const st = (await q("SELECT id, data FROM staff WHERE status <> 'Left' AND status <> 'Draft'")).rows.filter(s => cpdBodies(s).length);
    const out = []; for (const s of st) out.push(await cpdFor(s.id, C, year));
    res.json({ year, people: out });
  }));
  app.post('/api/cpd', auth(), wrap(async (req, res) => {
    const b = req.body || {}, sid = isHR(req.user) && b.staff_id ? +b.staff_id : req.user.staff_id;
    if (!sid) return bad(res, 'Not linked to a staff record');
    if (!String(b.title || '').trim() || !b.date || !(+b.hours > 0) || !b.body) return bad(res, 'Fill in the body, title, date and hours');
    await q('INSERT INTO cpd(staff_id, body, title, provider, date, hours, structured, file_id, added_by, verified_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [sid, String(b.body).slice(0, 20), b.title.trim(), b.provider || '', b.date, +b.hours, b.structured !== false, b.file_id || null, req.user.id, isHR(req.user) ? req.user.id : null]);
    res.json({ ok: 1 });
  }));
  app.put('/api/dev/config', auth('hrmanager'), wrap(async (req, res) => {
    const b = req.body || {};
    await q("INSERT INTO settings(key,value) VALUES('development',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify({ articles: b.articles || DEFAULTS.articles, cpd: b.cpd || DEFAULTS.cpd })]);
    res.json({ ok: 1 });
  }));
  return { SCHEMA, trainee, cpdFor, cfg, async init() {
    await q(SCHEMA);
    // ICAP training period is 3.5 years: move a saved 36-month setting (the old default) to 42 once
    if ((await q("INSERT INTO settings(key,value) VALUES('mig_icap_42m','true') ON CONFLICT(key) DO NOTHING RETURNING key")).rows[0]) {
      const s = (await settings()).development;
      if (s?.articles?.ICAP && +s.articles.ICAP.months === 36) { s.articles.ICAP = { ...s.articles.ICAP, months: 42 }; await q("UPDATE settings SET value=$1 WHERE key='development'", [JSON.stringify(s)]); }
    }
  } };
};
