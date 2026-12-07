/* Exit process: resignation / termination → HR Manager accepts and fixes the last working day →
   clearance checklist (HR items and reporting-head items) → final settlement (salary to the last day is in that
   month's payroll; here: leave encashment, notice shortfall, loans, other items) → HR Manager approves →
   staff marked Left, experience and relieving letters issued. Login stays open 30 days so letters can be downloaded. */
const CLEAR = [
  { k: 'handover', t: 'Work handover note given to reporting head', who: 'head' },
  { k: 'client_files', t: 'Client files and working papers handed over', who: 'head' },
  { k: 'it', t: 'IT: firm email and system access closed', who: 'hr' },
  { k: 'laptop', t: 'Laptop and equipment returned', who: 'hr' },
  { k: 'id_card', t: 'ID card and access card returned', who: 'hr' },
  { k: 'loans', t: 'Loans and advances settled or set off', who: 'hr' },
  { k: 'study_pack', t: 'Study pack and firm material returned', who: 'hr', trainee: true },
  { k: 'icap', t: 'ICAP / ACCA notified (transfer or termination of training)', who: 'hr', trainee: true },
  { k: 'exit_interview', t: 'Exit interview done', who: 'hr' },
];
const TYPES = ['Resignation', 'Termination', 'Contract ended', 'Articles completed', 'Retirement', 'Other'];
const STATUS = { requested: 'Waiting for HR Manager', clearance: 'Clearance in progress', settlement: 'Final settlement', done: 'Completed', withdrawn: 'Withdrawn', rejected: 'Not accepted' };

module.exports = (app, { q, pool, auth, wrap, bad, log, settings, isHR, canApprove, balances }) => {
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS exits(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'requested',
  reason TEXT DEFAULT '', requested_lwd DATE, notice_days INT DEFAULT 30, lwd DATE, notice_waived BOOLEAN DEFAULT false, clearance JSONB DEFAULT '{}', settlement JSONB,
  letters JSONB DEFAULT '{}', history JSONB DEFAULT '[]', created_by INT, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now(), closed_at TIMESTAMPTZ);
CREATE UNIQUE INDEX IF NOT EXISTS exits_open ON exits(staff_id) WHERE status NOT IN ('done','withdrawn','rejected');
ALTER TABLE users ADD COLUMN IF NOT EXISTS close_after DATE;`;
  const r2 = n => Math.round(n * 100) / 100;
  const hist = (c, u, what) => [...(c.history || []), { at: new Date().toISOString(), by: u.name, what }];
  const items = cat => CLEAR.filter(i => !i.trainee || cat !== 'employee');
  async function noticeDays(st) {
    const txt = String(st.data.contract?.notice || '').toLowerCase(), m = txt.match(/(\d+)\s*(day|week|month)/);
    if (m) return +m[1] * (m[2] === 'month' ? 30 : m[2] === 'week' ? 7 : 1);
    const S = (await settings()).exit || {};
    return st.category === 'employee' ? (S.notice_employee ?? 30) : (S.notice_trainee ?? 30);
  }
  async function grossOn(staffId, date) {
    const r = (await q(`SELECT coalesce(sum(l.amount),0)::float g FROM salary_lines l WHERE l.revision_id = (SELECT id FROM salary_revisions WHERE staff_id=$1 AND effective_from <= $2::date ORDER BY effective_from DESC LIMIT 1)`, [staffId, date])).rows[0];
    return r.g;
  }
  async function loansOutstanding(staffId) {
    return (await q(`SELECT l.id, l.kind, l.amount::float amount, (l.amount - coalesce((SELECT sum(x.amount) FROM loan_recoveries x WHERE x.loan_id=l.id),0))::float balance
      FROM loans l WHERE l.staff_id=$1 AND (l.paid_on IS NOT NULL OR l.is_opening)`, [staffId])).rows.filter(l => l.balance > 0.5);
  }
  const caseQ = `SELECT e.*, to_char(e.lwd,'YYYY-MM-DD') lwd, to_char(e.requested_lwd,'YYYY-MM-DD') requested_lwd, s.code, s.category, s.status staff_status,
    s.data->'personal'->>'name' name, s.data->>'designation' designation, s.data->>'section' section, s.data->>'doj' doj, NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int manager_id, mu.name manager
    FROM exits e JOIN staff s ON s.id=e.staff_id LEFT JOIN users mu ON mu.id = NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int`;
  const pub = c => ({ ...c, status_label: STATUS[c.status], items: items(c.category).map(i => ({ ...i, ...(c.clearance?.[i.k] || {}) })) });
  async function load(id) { const c = (await q(caseQ + ' WHERE e.id=$1', [id])).rows[0]; return c && pub(c); }
  const mayAct = (u, c) => isHR(u) || u.id === c.manager_id || u.staff_id === c.staff_id;

  app.get('/api/exits', auth('hr'), wrap(async (req, res) => res.json((await q(caseQ + " ORDER BY e.status IN ('done','withdrawn','rejected'), e.created_at DESC")).rows.map(pub))));
  app.get('/api/exits/mine', auth(), wrap(async (req, res) => {
    const u = req.user;
    const own = u.staff_id ? (await q(caseQ + ' WHERE e.staff_id=$1 ORDER BY e.id DESC LIMIT 1', [u.staff_id])).rows[0] : null;
    const team = (await q(caseQ + " WHERE NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int=$1 AND e.status IN ('clearance','requested') ORDER BY e.lwd", [u.id])).rows;
    const st = u.staff_id ? (await q('SELECT category, data FROM staff WHERE id=$1', [u.staff_id])).rows[0] : null;
    res.json({ own: own ? pub(own) : null, team: team.map(pub), notice_days: st ? await noticeDays(st) : 30, types: TYPES });
  }));
  app.get('/api/exits/:id', auth(), wrap(async (req, res) => {
    const c = await load(req.params.id); if (!c || !mayAct(req.user, c)) return bad(res, 'Not found', 404);
    const out = { ...c };
    if (isHR(req.user)) { out.loans = await loansOutstanding(c.staff_id); out.gross = await grossOn(c.staff_id, c.lwd || c.requested_lwd || new Date().toISOString().slice(0, 10)); out.leave = (await balances(c.staff_id, +(c.lwd || new Date().toISOString()).slice(0, 4))).filter(b => b.paid); }
    res.json(out);
  }));
  // start: the person resigns, or HR records a termination / end of contract
  app.post('/api/exits', auth(), wrap(async (req, res) => {
    const u = req.user, b = req.body || {}, staffId = isHR(u) && b.staff_id ? +b.staff_id : u.staff_id;
    if (!staffId) return bad(res, 'Your login is not linked to a staff record');
    const st = (await q('SELECT * FROM staff WHERE id=$1', [staffId])).rows[0];
    if (!st || st.status === 'Left') return bad(res, 'This person has already left');
    const type = isHR(u) && TYPES.includes(b.type) ? b.type : 'Resignation';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.requested_lwd || '')) return bad(res, 'Give the last working day you are proposing');
    if (type === 'Resignation' && String(b.reason || '').trim().length < 3) return bad(res, 'Please give a short reason');
    const nd = await noticeDays(st);
    try {
      const r = (await q(`INSERT INTO exits(staff_id, type, reason, requested_lwd, notice_days, created_by, history) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [staffId, type, String(b.reason || '').slice(0, 2000), b.requested_lwd, nd, u.id, JSON.stringify([{ at: new Date().toISOString(), by: u.name, what: `${type} submitted; proposed last day ${b.requested_lwd}` }])])).rows[0];
      await log(u, 'staff', staffId, 'exit started', `${type}, proposed LWD ${b.requested_lwd}`);
      res.json(await load(r.id));
    } catch (e) { if (e.code === '23505') return bad(res, 'An exit is already in progress for this person'); throw e; }
  }));
  app.post('/api/exits/:id/withdraw', auth(), wrap(async (req, res) => {
    const c = await load(req.params.id); if (!c || !(isHR(req.user) || req.user.staff_id === c.staff_id)) return bad(res, 'Not allowed', 403);
    if (!['requested', 'clearance'].includes(c.status)) return bad(res, 'It can no longer be withdrawn');
    await q("UPDATE exits SET status='withdrawn', closed_at=now(), updated_at=now(), history=$2 WHERE id=$1", [c.id, JSON.stringify(hist(c, req.user, 'Withdrawn'))]);
    res.json(await load(c.id));
  }));
  // HR Manager accepts and fixes the last working day
  app.post('/api/exits/:id/accept', auth('hrmanager'), wrap(async (req, res) => {
    const c = await load(req.params.id), b = req.body || {}; if (!c || c.status !== 'requested') return bad(res, 'Nothing to accept');
    if (b.reject) { await q("UPDATE exits SET status='rejected', closed_at=now(), updated_at=now(), history=$2 WHERE id=$1", [c.id, JSON.stringify(hist(c, req.user, 'Not accepted: ' + (b.comment || '')))]); return res.json(await load(c.id)); }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.lwd || '')) return bad(res, 'Set the last working day');
    await q("UPDATE exits SET status='clearance', lwd=$2, notice_waived=$3, notice_days=coalesce($4, notice_days), updated_at=now(), history=$5 WHERE id=$1",
      [c.id, b.lwd, !!b.notice_waived, b.notice_days ? +b.notice_days : null, JSON.stringify(hist(c, req.user, `Accepted; last working day ${b.lwd}${b.notice_waived ? ', notice waived' : ''}`))]);
    await log(req.user, 'staff', c.staff_id, 'exit accepted', 'LWD ' + b.lwd);
    res.json(await load(c.id));
  }));
  // tick / untick a clearance item: HR any item, reporting head their items
  app.post('/api/exits/:id/clear', auth(), wrap(async (req, res) => {
    const c = await load(req.params.id), b = req.body || {}, u = req.user; if (!c || c.status !== 'clearance') return bad(res, 'Clearance is not open');
    const it = items(c.category).find(i => i.k === b.key); if (!it) return bad(res, 'Unknown item');
    if (!isHR(u) && !(it.who === 'head' && u.id === c.manager_id)) return bad(res, 'Not allowed', 403);
    const cl = { ...(c.clearance || {}) };
    cl[it.k] = b.done ? { done: true, by: u.name, at: new Date().toISOString(), note: String(b.note || '').slice(0, 300) } : { done: false };
    const all = items(c.category).every(i => cl[i.k]?.done);
    await q('UPDATE exits SET clearance=$2, status=$3, updated_at=now(), history=$4 WHERE id=$1',
      [c.id, JSON.stringify(cl), all ? 'settlement' : 'clearance', JSON.stringify(hist(c, u, `${b.done ? 'Cleared' : 'Re-opened'}: ${it.t}${all ? ' — clearance complete' : ''}`))]);
    res.json(await load(c.id));
  }));
  // HR prepares the final settlement; HR Manager approves → Left + letters
  app.post('/api/exits/:id/settlement', auth('hr'), wrap(async (req, res) => {
    const c = await load(req.params.id), b = req.body || {}; if (!c || !['settlement', 'clearance'].includes(c.status)) return bad(res, 'Settlement is not open');
    const gross = await grossOn(c.staff_id, c.lwd), day = r2(gross / 30);
    const encDays = Math.max(0, +b.encash_days || 0), shortDays = c.notice_waived ? 0 : Math.max(0, +b.short_days || 0);
    const loans = (await loansOutstanding(c.staff_id)).reduce((a, l) => a + l.balance, 0);
    const others = (Array.isArray(b.others) ? b.others : []).filter(o => o.label && +o.amount).map(o => ({ label: String(o.label).slice(0, 80), amount: r2(+o.amount) }));
    const lines = [
      { label: `Leave encashment (${encDays} days × Rs ${day.toLocaleString('en-PK')})`, amount: r2(encDays * day) },
      ...(shortDays ? [{ label: `Notice period not served (${shortDays} days)`, amount: -r2(shortDays * day) }] : []),
      ...(b.deduct_loans !== false && loans ? [{ label: 'Loans and advances outstanding', amount: -r2(loans) }] : []),
      ...others,
    ];
    const total = r2(lines.reduce((a, l) => a + l.amount, 0));
    const settlement = { gross, day_rate: day, encash_days: encDays, short_days: shortDays, lines, total, note: String(b.note || '').slice(0, 1000), prepared_by: req.user.name, prepared_at: new Date().toISOString(),
      salary_note: `Salary up to ${c.lwd} is paid in that month's payroll (prorated automatically once the exit is approved).` };
    await q('UPDATE exits SET settlement=$2, updated_at=now(), history=$3 WHERE id=$1', [c.id, JSON.stringify(settlement), JSON.stringify(hist(c, req.user, `Final settlement prepared: Rs ${total.toLocaleString('en-PK')}`))]);
    res.json(await load(c.id));
  }));
  app.post('/api/exits/:id/approve', auth('hrmanager'), wrap(async (req, res) => {
    const c = await load(req.params.id); if (!c || c.status !== 'settlement' || !c.settlement) return bad(res, 'Clearance and settlement must be complete first');
    const cl = await pool.connect();
    try {
      await cl.query('BEGIN'); await cl.query('SELECT pg_advisory_xact_lock(4343)');
      const yr = c.lwd.slice(0, 4), num = async p => { const n = (await cl.query(`SELECT count(*)::int n FROM exits WHERE letters->'${p}'->>'number' LIKE $1`, [`${p === 'experience' ? 'EXP' : 'REL'}/${yr}/%`])).rows[0].n + 1; return `${p === 'experience' ? 'EXP' : 'REL'}/${yr}/${String(n).padStart(3, '0')}`; };
      const S = await settings(), today = new Date().toISOString().slice(0, 10);
      const letters = { experience: { number: await num('experience'), date: today }, relieving: { number: await num('relieving'), date: today }, firm: S.firmName, signed_by: req.user.name };
      await cl.query("UPDATE exits SET status='done', letters=$2, closed_at=now(), updated_at=now(), history=$3 WHERE id=$1", [c.id, JSON.stringify(letters), JSON.stringify(hist(c, req.user, 'Settlement approved; letters issued'))]);
      await cl.query(`UPDATE staff SET status='Left', data = data || jsonb_build_object('exit_date', $2::text, 'exit_reason', $3::text) WHERE id=$1`, [c.staff_id, c.lwd, c.type]);
      await cl.query("UPDATE users SET close_after = $2::date + 30 WHERE staff_id=$1", [c.staff_id, c.lwd]);
      await cl.query('COMMIT');
    } catch (e) { await cl.query('ROLLBACK'); throw e; } finally { cl.release(); }
    await log(req.user, 'staff', c.staff_id, 'exit completed', c.type + ', LWD ' + c.lwd);
    res.json(await load(c.id));
  }));
  // letters (the person, HR)
  app.get('/api/exits/:id/letter/:kind', auth(), wrap(async (req, res) => {
    const c = await load(req.params.id); if (!c || !(isHR(req.user) || req.user.staff_id === c.staff_id) || c.status !== 'done') return bad(res, 'Not found', 404);
    const st = (await q('SELECT data FROM staff WHERE id=$1', [c.staff_id])).rows[0].data;
    res.json({ kind: req.params.kind === 'relieving' ? 'relieving' : 'experience', ...c, father: st.personal?.father, cnic: st.personal?.cnic, gender: st.personal?.gender });
  }));
  async function closeLogins() { await q("UPDATE users SET active=false WHERE close_after IS NOT NULL AND close_after < current_date AND active"); }
  setInterval(() => closeLogins().catch(() => {}), 6 * 3600e3);
  return { SCHEMA, STATUS, async init() { await q(SCHEMA); await closeLogins(); } };
};
