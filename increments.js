/* Promotion & increment cycle — once a year, effective 1 July.
   HR Manager opens the cycle (budget %, recommendation deadline) → everyone eligible gets a draft proposal →
   each partner recommends for their group (rating, increment %, promotion and new designation) and submits →
   HR Manager approves → "Apply" writes a salary revision effective 1 July (every pay item scaled), updates the
   designation and issues a numbered increment / promotion letter that the person sees in their portal. */
const RATINGS = ['Outstanding', 'Exceeds expectations', 'Meets expectations', 'Needs improvement', 'Unsatisfactory'];
const GUIDE = { 'Outstanding': 15, 'Exceeds expectations': 12, 'Meets expectations': 8, 'Needs improvement': 3, 'Unsatisfactory': 0 };

module.exports = (app, { q, pool, auth, wrap, bad, log, settings, isHR, canApprove }) => {
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS inc_cycles(id SERIAL PRIMARY KEY, year INT UNIQUE NOT NULL, effective_date DATE NOT NULL, budget_pct NUMERIC(5,2) DEFAULT 10, recommend_by DATE,
  eligible_before DATE, status TEXT NOT NULL DEFAULT 'open', guide JSONB, opened_by TEXT, created_at TIMESTAMPTZ DEFAULT now(), closed_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS inc_proposals(id SERIAL PRIMARY KEY, cycle_id INT NOT NULL REFERENCES inc_cycles(id) ON DELETE CASCADE, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  current_designation TEXT, new_designation TEXT, promote BOOLEAN DEFAULT false, rating TEXT, inc_pct NUMERIC(6,2), current_gross NUMERIC(14,2) DEFAULT 0, new_gross NUMERIC(14,2) DEFAULT 0,
  comment TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', recommended_by TEXT, recommended_at TIMESTAMPTZ, approved_by TEXT, approved_at TIMESTAMPTZ, applied_at TIMESTAMPTZ,
  letter_no TEXT, revision_id INT, UNIQUE(cycle_id, staff_id));`;
  const PID = "NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int";
  const r0 = n => Math.round(n);
  const today = async () => (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD') d")).rows[0].d;
  async function grossOf(staffId, date) {
    return (await q(`SELECT coalesce(sum(l.amount),0)::float g FROM salary_lines l WHERE l.revision_id = (SELECT id FROM salary_revisions WHERE staff_id=$1 AND effective_from <= $2::date ORDER BY effective_from DESC LIMIT 1)`, [staffId, date])).rows[0].g;
  }
  // which proposals can this user see / edit
  async function scope(u) {
    if (isHR(u)) return { sql: 'true', edit: true };
    const mine = (await q('SELECT id FROM partners WHERE signatory_user_id=$1', [u.id])).rows.map(r => r.id);
    return mine.length ? { sql: `${PID} IN (${mine.join(',')})`, edit: true, partner: true } : null;
  }
  const propQ = `SELECT p.*, p.inc_pct::float inc_pct, p.current_gross::float current_gross, p.new_gross::float new_gross, s.code, s.category, s.status staff_status, s.data->'personal'->>'name' name,
      s.data->>'doj' doj, coalesce(split_part(s.data->>'section',' › ',1),'Unassigned') partner, coalesce(nullif(split_part(s.data->>'section',' › ',2),''),'—') sub, ${PID} partner_id
    FROM inc_proposals p JOIN staff s ON s.id=p.staff_id`;

  app.get('/api/increments', auth(), wrap(async (req, res) => {
    const sc = await scope(req.user); if (!sc) return bad(res, 'Not allowed', 403);
    const t = await today(), y = +t.slice(0, 4), upcoming = +t.slice(5, 7) >= 7 ? y + 1 : y;
    const cycles = (await q("SELECT *, to_char(effective_date,'YYYY-MM-DD') effective_date, to_char(recommend_by,'YYYY-MM-DD') recommend_by, to_char(eligible_before,'YYYY-MM-DD') eligible_before, budget_pct::float budget_pct FROM inc_cycles ORDER BY year DESC")).rows;
    const cyc = req.query.year ? cycles.find(c => c.year === +req.query.year) : cycles.find(c => c.status === 'open') || cycles[0];
    const props = cyc ? (await q(propQ + ` WHERE p.cycle_id=$1 AND ${sc.sql} ORDER BY partner, sub, s.code`, [cyc.id])).rows : [];
    const designations = (await q("SELECT DISTINCT data->>'designation' d FROM staff WHERE coalesce(data->>'designation','')<>'' ORDER BY 1")).rows.map(r => r.d);
    res.json({ cycles, cycle: cyc || null, upcoming_year: upcoming, proposals: props, ratings: RATINGS, guide: cyc?.guide || GUIDE, designations, can_open: canApprove(req.user), is_partner: !!sc.partner, is_hr: isHR(req.user) });
  }));
  // HR Manager opens the July cycle
  app.post('/api/increments/cycles', auth('hrmanager'), wrap(async (req, res) => {
    const b = req.body || {}, year = +b.year; if (!(year >= 2020 && year <= 2100)) return bad(res, 'Choose the year');
    const eff = `${year}-07-01`, cut = /^\d{4}-\d{2}-\d{2}$/.test(b.eligible_before || '') ? b.eligible_before : `${year - 1}-12-31`;
    let c;
    try { c = (await q("INSERT INTO inc_cycles(year, effective_date, budget_pct, recommend_by, eligible_before, guide, opened_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [year, eff, +b.budget_pct || 10, b.recommend_by || `${year}-06-10`, cut, JSON.stringify({ ...GUIDE, ...(b.guide || {}) }), req.user.name])).rows[0]; }
    catch (e) { if (e.code === '23505') return bad(res, `The July ${year} cycle already exists`); throw e; }
    const staff = (await q(`SELECT s.id, s.data->>'designation' d FROM staff s WHERE s.status IN ('Completed','In progress') AND coalesce(s.data->>'doj','9999') <= $1`, [cut])).rows;
    for (const s of staff) { const g = await grossOf(s.id, eff); await q('INSERT INTO inc_proposals(cycle_id, staff_id, current_designation, new_designation, current_gross, new_gross) VALUES($1,$2,$3,$3,$4,$4) ON CONFLICT DO NOTHING', [c.id, s.id, s.d || '', g]); }
    await log(req.user, 'increments', c.id, 'cycle opened', `July ${year}: ${staff.length} eligible, budget ${b.budget_pct || 10}%`);
    res.json({ id: c.id, eligible: staff.length });
  }));
  app.post('/api/increments/cycles/:id/close', auth('hrmanager'), wrap(async (req, res) => {
    await q("UPDATE inc_cycles SET status=$2, closed_at=CASE WHEN $2='closed' THEN now() END WHERE id=$1", [req.params.id, req.body?.reopen ? 'open' : 'closed']); res.json({ ok: 1 });
  }));
  // a partner or HR edits a proposal
  app.put('/api/increments/proposals/:id', auth(), wrap(async (req, res) => {
    const sc = await scope(req.user); if (!sc) return bad(res, 'Not allowed', 403);
    const p = (await q(propQ + ` WHERE p.id=$1 AND ${sc.sql}`, [req.params.id])).rows[0]; if (!p) return bad(res, 'Not found', 404);
    const cyc = (await q('SELECT status FROM inc_cycles WHERE id=$1', [p.cycle_id])).rows[0];
    if (cyc.status !== 'open') return bad(res, 'This cycle is closed');
    if (['approved', 'applied'].includes(p.status) && !canApprove(req.user)) return bad(res, 'Already approved by the HR Manager');
    if (p.status === 'applied') return bad(res, 'Already applied to payroll');
    const b = req.body || {}, pct = b.inc_pct === '' || b.inc_pct == null ? null : Math.max(0, Math.min(200, +b.inc_pct));
    const newG = pct == null ? p.current_gross : r0(p.current_gross * (1 + pct / 100));
    await q(`UPDATE inc_proposals SET rating=$2, inc_pct=$3, new_gross=$4, promote=$5, new_designation=$6, comment=$7, status=CASE WHEN status='approved' THEN 'recommended' ELSE status END WHERE id=$1`,
      [p.id, RATINGS.includes(b.rating) ? b.rating : null, pct, newG, !!b.promote, b.promote ? String(b.new_designation || p.current_designation || '').slice(0, 80) : p.current_designation, String(b.comment || '').slice(0, 500)]);
    res.json((await q(propQ + ' WHERE p.id=$1', [p.id])).rows[0]);
  }));
  // partner submits the group's recommendations
  app.post('/api/increments/submit', auth(), wrap(async (req, res) => {
    const sc = await scope(req.user); if (!sc) return bad(res, 'Not allowed', 403);
    const ids = (req.body?.ids || []).map(Number);
    const rows = (await q(propQ + ` WHERE p.id = ANY($1) AND ${sc.sql} AND p.status='draft'`, [ids])).rows;
    const missing = rows.filter(r => !r.rating || r.inc_pct == null);
    if (missing.length) return bad(res, `Give a rating and increment % for: ${missing.slice(0, 4).map(r => r.name).join(', ')}${missing.length > 4 ? '…' : ''}`);
    await q("UPDATE inc_proposals SET status='recommended', recommended_by=$2, recommended_at=now() WHERE id = ANY($1)", [rows.map(r => r.id), req.user.name]);
    res.json({ submitted: rows.length });
  }));
  app.post('/api/increments/approve', auth('hrmanager'), wrap(async (req, res) => {
    const ids = (req.body?.ids || []).map(Number), reject = !!req.body?.reject;
    const rows = (await q(propQ + " WHERE p.id = ANY($1) AND p.status IN ('draft','recommended','approved')", [ids])).rows;
    const bad1 = rows.filter(r => !reject && (!r.rating || r.inc_pct == null)); if (bad1.length) return bad(res, `Missing rating or % for ${bad1[0].name}`);
    await q(`UPDATE inc_proposals SET status=$2, approved_by=$3, approved_at=now() WHERE id = ANY($1)`, [rows.map(r => r.id), reject ? 'draft' : 'approved', req.user.name]);
    res.json({ done: rows.length });
  }));
  // write salary revisions effective 1 July + designation + letters
  app.post('/api/increments/apply', auth('hrmanager'), wrap(async (req, res) => {
    const cycId = +req.body?.cycle_id;
    const cyc = (await q("SELECT *, to_char(effective_date,'YYYY-MM-DD') eff FROM inc_cycles WHERE id=$1", [cycId])).rows[0]; if (!cyc) return bad(res, 'Cycle not found');
    const rows = (await q(propQ + " WHERE p.cycle_id=$1 AND p.status='approved'" + (req.body?.ids ? ' AND p.id = ANY($2)' : ''), req.body?.ids ? [cycId, req.body.ids.map(Number)] : [cycId])).rows;
    if (!rows.length) return bad(res, 'Nothing approved to apply');
    const cl = await pool.connect(); let n = 0;
    try {
      await cl.query('BEGIN'); await cl.query('SELECT pg_advisory_xact_lock(4545)');
      let seq = (await cl.query("SELECT count(*)::int n FROM inc_proposals WHERE letter_no LIKE $1", [`INC/${cyc.year}/%`])).rows[0].n;
      for (const p of rows) {
        // scale the latest structure to the new gross, keeping each pay item's share
        const lines = (await cl.query(`SELECT l.pay_item_id, l.amount::float amount FROM salary_lines l WHERE l.revision_id = (SELECT id FROM salary_revisions WHERE staff_id=$1 AND effective_from <= $2::date ORDER BY effective_from DESC LIMIT 1)`, [p.staff_id, cyc.eff])).rows;
        let revId = null;
        if (lines.length && p.new_gross > p.current_gross) {
          const k = p.new_gross / lines.reduce((a, l) => a + l.amount, 0);
          const scaled = lines.map(l => ({ ...l, amount: Math.round(l.amount * k) })); scaled[0].amount += p.new_gross - scaled.reduce((a, l) => a + l.amount, 0);
          revId = (await cl.query(`INSERT INTO salary_revisions(staff_id, effective_from, reason, created_by) VALUES($1,$2,$3,$4) ON CONFLICT(staff_id, effective_from) DO UPDATE SET reason=EXCLUDED.reason RETURNING id`,
            [p.staff_id, cyc.eff, `July ${cyc.year} increment ${p.inc_pct}%${p.promote ? ' & promotion' : ''}`, req.user.id])).rows[0].id;
          await cl.query('DELETE FROM salary_lines WHERE revision_id=$1', [revId]);
          for (const l of scaled) await cl.query('INSERT INTO salary_lines(revision_id, pay_item_id, amount) VALUES($1,$2,$3)', [revId, l.pay_item_id, l.amount]);
        }
        if (p.promote && p.new_designation && p.new_designation !== p.current_designation)
          await cl.query(`UPDATE staff SET data = data || jsonb_build_object('designation_next', jsonb_build_object('to', $2::text, 'from', $3::text, 'effective', $4::text)) WHERE id=$1`, [p.staff_id, p.new_designation, p.current_designation || '', cyc.eff]);
        const no = p.letter_no || `INC/${cyc.year}/${String(++seq).padStart(3, '0')}`;
        await cl.query("UPDATE inc_proposals SET status='applied', applied_at=now(), letter_no=$2, revision_id=$3 WHERE id=$1", [p.id, no, revId]);
        n++;
      }
      await cl.query('COMMIT');
    } catch (e) { await cl.query('ROLLBACK'); throw e; } finally { cl.release(); }
    await log(req.user, 'increments', cycId, 'increments applied', `${n} people, effective ${cyc.eff}`);
    res.json({ applied: n });
  }));
  // letters: the person sees their own; HR any; partner their group
  app.get('/api/increments/letter/:id', auth(), wrap(async (req, res) => {
    const p = (await q(propQ + " WHERE p.id=$1 AND p.status='applied'", [req.params.id])).rows[0]; if (!p) return bad(res, 'Not found', 404);
    const sc = await scope(req.user);
    if (!(req.user.staff_id === p.staff_id || isHR(req.user) || (sc && (await q(propQ + ` WHERE p.id=$1 AND ${sc.sql}`, [p.id])).rows[0]))) return bad(res, 'Not allowed', 403);
    const cyc = (await q("SELECT year, to_char(effective_date,'YYYY-MM-DD') eff FROM inc_cycles WHERE id=$1", [p.cycle_id])).rows[0];
    const st = (await q('SELECT data FROM staff WHERE id=$1', [p.staff_id])).rows[0].data, S = await settings();
    res.json({ ...p, year: cyc.year, effective: cyc.eff, gender: st.personal?.gender, firm: S.firmName, firm_address: S.firmAddress || '', signed_by: p.approved_by });
  }));
  app.get('/api/increments/mine', auth(), wrap(async (req, res) => {
    if (!req.user.staff_id) return res.json([]);
    res.json((await q("SELECT p.id, c.year, p.letter_no, p.promote, p.new_designation, p.inc_pct::float inc_pct FROM inc_proposals p JOIN inc_cycles c ON c.id=p.cycle_id WHERE p.staff_id=$1 AND p.status='applied' ORDER BY c.year DESC", [req.user.staff_id])).rows);
  }));
  // promotions take effect on their date (1 July): switch the designation and keep the history
  async function promoteDue() {
    await q(`UPDATE staff SET data = (data - 'designation_next') || jsonb_build_object('designation', data->'designation_next'->>'to',
      'designation_history', coalesce(data->'designation_history','[]'::jsonb) || jsonb_build_array(data->'designation_next'))
      WHERE data ? 'designation_next' AND (data->'designation_next'->>'effective') <= to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD')`);
  }
  setInterval(() => promoteDue().catch(e => console.error('promotions', e.message)), 3 * 3600e3);
  return { SCHEMA, async init() { await q(SCHEMA); await promoteDue(); } };
};
