/* Probation & confirmation.

Employees: near the end of probation (contract months, default 3) a probation completion form goes to the reporting
head → HR Manager decides (confirm / extend / not confirm) → a confirmation letter is signed by the partner of the
person's group → the employee is confirmed (contract: Permanent) and signs the provident fund consent form with
nominees, which starts PF deductions in payroll.

Trainees (CA and ACCA): the reporting head submits the probation completion form and at least one assignment
performance appraisal → HR Manager clears them → ICAP registration (CA) or ACCA training record registration starts,
tracked step by step until registered. */

const SCHEMA = `
ALTER TABLE partners ADD COLUMN IF NOT EXISTS signatory_user_id INT;
CREATE TABLE IF NOT EXISTS probation_cases(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  track TEXT NOT NULL CHECK (track IN ('employee','trainee')), probation_end DATE NOT NULL, status TEXT NOT NULL DEFAULT 'review',
  reviewer_id INT, signer_id INT, form JSONB, form_by INT, form_at TIMESTAMPTZ, decision JSONB, history JSONB DEFAULT '[]',
  letter JSONB, registration JSONB DEFAULT '{}', pf JSONB, extensions INT DEFAULT 0, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now(), closed_at TIMESTAMPTZ);
CREATE UNIQUE INDEX IF NOT EXISTS probation_open ON probation_cases(staff_id) WHERE status NOT IN ('done','closed');
CREATE TABLE IF NOT EXISTS appraisals(id SERIAL PRIMARY KEY, case_id INT REFERENCES probation_cases(id) ON DELETE CASCADE, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  client_id INT REFERENCES clients(id) ON DELETE SET NULL, client_name TEXT DEFAULT '', engagement TEXT DEFAULT '', period_from DATE, period_to DATE,
  appraiser_id INT, ratings JSONB NOT NULL, overall TEXT, strengths TEXT DEFAULT '', improvements TEXT DEFAULT '', submitted_at TIMESTAMPTZ DEFAULT now());
`;
const STATUS = { review: 'With reporting head', hr: 'HR Manager review', sign: 'Partner to sign letter', pf: 'Employee to sign PF consent', registration: 'Registration in progress', done: 'Completed', closed: 'Not confirmed' };
const FORM_CRITERIA = ['Technical knowledge', 'Quality of work', 'Meeting deadlines', 'Attendance & punctuality', 'Communication', 'Teamwork', 'Integrity & professional conduct'];
const APPRAISAL_CRITERIA = ['Audit / technical knowledge', 'Working papers & documentation', 'Understanding of the client\'s business', 'Time management', 'Dealing with the client', 'Professional attitude'];
const REG_STEPS = { ca_trainee: ['Documents prepared', 'Submitted to ICAP', 'Registered with ICAP'], acca: ['Documents prepared', 'Training record set up with ACCA (PER supervisor)', 'Registered with ACCA'] };

const addMonths = (d, m) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + m); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
// probation length: the contract's figure, otherwise 2 months for CA trainees (ICAP) and 3 for everyone else
const probMonths = st => +(st.data?.contract?.probation) || (st.category === 'ca_trainee' ? 2 : 3);
const todayPK = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());

module.exports = function register(app, { q, pool, auth, wrap, bad, log, settings, isHR, canApprove }) {
  const staffOf = async id => (await q('SELECT * FROM staff WHERE id=$1', [id])).rows[0];
  async function signatoryFor(st) {
    if (!st.data.partner_id) return null;
    return (await q('SELECT signatory_user_id FROM partners WHERE id=$1', [st.data.partner_id])).rows[0]?.signatory_user_id || null;
  }
  async function openCase(st, user) {
    const track = st.category === 'employee' ? 'employee' : 'trainee';
    const months = probMonths(st);
    const end = addMonths(st.data.doj, months);
    const reviewer = st.data.manager_id || await signatoryFor(st);
    const r = (await q('INSERT INTO probation_cases(staff_id, track, probation_end, reviewer_id, signer_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id',
      [st.id, track, end, reviewer, await signatoryFor(st)])).rows[0];
    if (r) await log(user, 'staff', st.id, 'probation review started', `ends ${end}; form sent to ${reviewer ? 'reporting head #' + reviewer : 'HR (no reporting head set)'}`);
    return r?.id;
  }
  // start reviews automatically 14 days before probation ends
  async function autoStart() {
    const t = todayPK();
    const due = (await q(`SELECT s.* FROM staff s WHERE s.status IN ('In progress','Completed') AND s.category IN ('employee','ca_trainee','acca')
      AND coalesce(s.data->>'confirmed_on','')='' AND coalesce(s.data->>'probation_cleared_on','')='' AND coalesce(s.data->>'doj','')<>''
      AND (s.category<>'employee' OR coalesce(s.data->'contract'->>'status','Probation')='Probation')
      AND NOT EXISTS (SELECT 1 FROM probation_cases c WHERE c.staff_id=s.id AND c.status<>'closed')`)).rows;
    let n = 0;
    for (const st of due) {
      const end = addMonths(st.data.doj, probMonths(st));
      const start = new Date(end + 'T00:00:00Z'); start.setUTCDate(start.getUTCDate() - 14);
      if (start.toISOString().slice(0, 10) <= t && await openCase(st, null)) n++;
    }
    return n;
  }
  setTimeout(() => autoStart().catch(e => console.error('probation auto-start', e.message)), 5000);
  setInterval(() => autoStart().catch(e => console.error('probation auto-start', e.message)), 6 * 3600e3);

  async function caseFull(id) {
    const c = (await q(`SELECT c.*, to_char(c.probation_end,'YYYY-MM-DD') probation_end, s.code, s.category, s.data sdata, ru.name reviewer_name, su.name signer_name
      FROM probation_cases c JOIN staff s ON s.id=c.staff_id LEFT JOIN users ru ON ru.id=c.reviewer_id LEFT JOIN users su ON su.id=c.signer_id WHERE c.id=$1`, [id])).rows[0];
    if (!c) return null;
    const d = c.sdata; delete c.sdata;
    c.staff = { id: c.staff_id, code: c.code, name: d.personal?.name, designation: d.designation, section: d.section, doj: d.doj, category: c.category, cnic: d.personal?.cnic,
      contract: d.contract, confirmed_on: d.confirmed_on, prof: d.prof || {}, manager_id: d.manager_id };
    c.appraisals = (await q(`SELECT a.*, to_char(a.period_from,'YYYY-MM-DD') period_from, to_char(a.period_to,'YYYY-MM-DD') period_to, u.name appraiser_name FROM appraisals a
      LEFT JOIN users u ON u.id=a.appraiser_id WHERE a.case_id=$1 ORDER BY a.submitted_at`, [id])).rows;
    const att = (await q(`SELECT count(*)::int present, count(*) FILTER (WHERE late)::int late FROM attendance WHERE staff_id=$1 AND date BETWEEN $2 AND $3`, [c.staff_id, d.doj, c.probation_end])).rows[0];
    const lv = (await q(`SELECT coalesce(sum(lr.days),0)::float days, coalesce(sum(lr.days) FILTER (WHERE NOT lt.paid),0)::float unpaid FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id
      WHERE lr.staff_id=$1 AND lr.status='Approved' AND lr.from_date <= $3 AND lr.to_date >= $2`, [c.staff_id, d.doj, c.probation_end])).rows[0];
    c.attendance = { ...att, leave_days: lv.days, unpaid_leave: lv.unpaid };
    c.status_label = STATUS[c.status];
    c.reg_steps = REG_STEPS[c.category] || [];
    return c;
  }
  const may = (u, c, what) => {
    if (what === 'view') return isHR(u) || u.id === c.reviewer_id || u.id === c.signer_id || u.staff_id === c.staff_id || u.id === c.staff.manager_id;
    if (what === 'form') return isHR(u) || u.id === c.reviewer_id || u.id === c.staff.manager_id;
    if (what === 'sign') return u.id === c.signer_id || (u.role === 'admin' && !c.signer_id);
    return false;
  };
  const listQ = `SELECT c.id, c.staff_id, c.track, c.status, to_char(c.probation_end,'YYYY-MM-DD') probation_end, c.reviewer_id, c.signer_id, c.form IS NOT NULL has_form, c.updated_at,
    s.code, s.category, s.data->'personal'->>'name' name, s.data->>'section' section, s.data->>'designation' designation, ru.name reviewer_name, su.name signer_name,
    (SELECT count(*)::int FROM appraisals a WHERE a.case_id=c.id) appraisals
    FROM probation_cases c JOIN staff s ON s.id=c.staff_id LEFT JOIN users ru ON ru.id=c.reviewer_id LEFT JOIN users su ON su.id=c.signer_id`;

  app.get('/api/lifecycle/cases', auth('hr'), wrap(async (req, res) => {
    await autoStart();
    res.json((await q(listQ + ' ORDER BY c.status IN (\'done\',\'closed\'), c.probation_end')).rows.map(r => ({ ...r, status_label: STATUS[r.status] })));
  }));
  app.get('/api/lifecycle/upcoming', auth('hr'), wrap(async (req, res) => {
    const rows = (await q(`SELECT s.id, s.code, s.category, s.data FROM staff s WHERE s.status IN ('In progress','Completed') AND s.category IN ('employee','ca_trainee','acca')
      AND coalesce(s.data->>'confirmed_on','')='' AND coalesce(s.data->>'probation_cleared_on','')='' AND coalesce(s.data->>'doj','')<>''
      AND (s.category<>'employee' OR coalesce(s.data->'contract'->>'status','Probation')='Probation')
      AND NOT EXISTS (SELECT 1 FROM probation_cases c WHERE c.staff_id=s.id AND c.status<>'closed')`)).rows;
    res.json(rows.map(s => ({ staff_id: s.id, code: s.code, category: s.category, name: s.data.personal?.name, section: s.data.section, doj: s.data.doj,
      probation_end: addMonths(s.data.doj, probMonths(s)), reviewer: !!s.data.manager_id })).sort((a, b) => a.probation_end.localeCompare(b.probation_end)));
  }));
  app.post('/api/lifecycle/cases', auth('hr'), wrap(async (req, res) => {
    const st = await staffOf(req.body.staff_id);
    if (!st) return bad(res, 'Not found', 404);
    if (!st.data.doj) return bad(res, 'Set the joining date first');
    const id = await openCase(st, req.user);
    if (!id) return bad(res, 'A probation review is already open for this person');
    res.json({ id });
  }));
  app.get('/api/lifecycle/my', auth(), wrap(async (req, res) => {
    const u = req.user;
    const tasks = (await q(listQ + ` WHERE (c.status='review' AND (c.reviewer_id=$1 OR NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int=$1)) OR (c.status='sign' AND c.signer_id=$1) ORDER BY c.probation_end`, [u.id])).rows
      .map(r => ({ ...r, status_label: STATUS[r.status], task: r.status === 'sign' ? 'Sign confirmation letter' : r.track === 'trainee' ? (r.has_form ? 'Add assignment appraisal' : 'Probation form & assignment appraisal') : 'Probation completion form' }));
    const mine = u.staff_id ? (await q(listQ + ' WHERE c.staff_id=$1 ORDER BY c.created_at DESC LIMIT 1', [u.staff_id])).rows[0] : null;
    res.json({ tasks, mine: mine ? { id: mine.id, status: mine.status, status_label: STATUS[mine.status], track: mine.track, probation_end: mine.probation_end } : null });
  }));
  app.get('/api/lifecycle/cases/:id', auth(), wrap(async (req, res) => {
    const c = await caseFull(req.params.id);
    if (!c || !may(req.user, c, 'view')) return bad(res, 'Not found', 404);
    if (!isHR(req.user) && req.user.staff_id === c.staff_id && req.user.id !== c.reviewer_id) { delete c.form; c.appraisals = []; delete c.decision; c.history = []; }
    res.json({ ...c, can: { form: may(req.user, c, 'form') && c.status === 'review', decide: canApprove(req.user) && c.status === 'hr', sign: may(req.user, c, 'sign') && c.status === 'sign',
      pf: req.user.staff_id === c.staff_id && c.status === 'pf', register: isHR(req.user) && c.status === 'registration' } });
  }));

  // reporting head: probation completion form
  app.post('/api/lifecycle/cases/:id/form', auth(), wrap(async (req, res) => {
    const c = await caseFull(req.params.id);
    if (!c) return bad(res, 'Not found', 404);
    if (!may(req.user, c, 'form')) return bad(res, 'Only the reporting head or HR can fill this form', 403);
    if (c.status !== 'review') return bad(res, 'This form has already been completed');
    if (req.user.staff_id === c.staff_id) return bad(res, 'You cannot review yourself', 403);
    const b = req.body || {};
    const ratings = Object.fromEntries(FORM_CRITERIA.map(k => [k, +b.ratings?.[k]]));
    if (Object.values(ratings).some(v => !(v >= 1 && v <= 5))) return bad(res, 'Rate every point from 1 to 5');
    if (!['confirm', 'extend', 'not_confirm'].includes(b.recommendation)) return bad(res, 'Choose a recommendation');
    if (b.recommendation === 'extend' && !(+b.extend_months >= 1 && +b.extend_months <= 6)) return bad(res, 'Extend by 1 to 6 months');
    if (!String(b.comments || '').trim()) return bad(res, 'Add your comments');
    const avg = Math.round(Object.values(ratings).reduce((a, x) => a + x, 0) / FORM_CRITERIA.length * 10) / 10;
    const form = { ratings, average: avg, strengths: b.strengths || '', improvements: b.improvements || '', comments: b.comments.trim(), recommendation: b.recommendation, extend_months: b.recommendation === 'extend' ? +b.extend_months : null, by: req.user.name };
    const next = c.track === 'employee' || c.appraisals.length ? 'hr' : 'review';
    await q('UPDATE probation_cases SET form=$1, form_by=$2, form_at=now(), status=$3, updated_at=now() WHERE id=$4', [JSON.stringify(form), req.user.id, next, c.id]);
    await log(req.user, 'staff', c.staff_id, 'probation completion form submitted', `${form.recommendation}, average ${avg}/5`);
    res.json({ status: next });
  }));
  // trainees: assignment performance appraisal
  app.post('/api/lifecycle/cases/:id/appraisals', auth(), wrap(async (req, res) => {
    const c = await caseFull(req.params.id);
    if (!c) return bad(res, 'Not found', 404);
    if (c.track !== 'trainee') return bad(res, 'Assignment appraisals are for trainees');
    if (!(may(req.user, c, 'form') || req.user.role === 'manager')) return bad(res, 'Not allowed', 403);
    if (!['review', 'hr'].includes(c.status)) return bad(res, 'This review is past the appraisal stage');
    if (req.user.staff_id === c.staff_id) return bad(res, 'You cannot appraise yourself', 403);
    const b = req.body || {};
    const ratings = Object.fromEntries(APPRAISAL_CRITERIA.map(k => [k, +b.ratings?.[k]]));
    if (Object.values(ratings).some(v => !(v >= 1 && v <= 5))) return bad(res, 'Rate every point from 1 to 5');
    if (!b.client_id && !String(b.client_name || '').trim()) return bad(res, 'Choose the client / assignment');
    if (!b.period_from || !b.period_to || b.period_to < b.period_from) return bad(res, 'Enter the assignment period');
    const client = b.client_id ? (await q('SELECT name FROM clients WHERE id=$1', [b.client_id])).rows[0]?.name : b.client_name;
    await q(`INSERT INTO appraisals(case_id, staff_id, client_id, client_name, engagement, period_from, period_to, appraiser_id, ratings, overall, strengths, improvements)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [c.id, c.staff_id, b.client_id || null, client || '', b.engagement || '', b.period_from, b.period_to, req.user.id, JSON.stringify(ratings), b.overall || '', b.strengths || '', b.improvements || '']);
    if (c.status === 'review' && c.form) await q("UPDATE probation_cases SET status='hr', updated_at=now() WHERE id=$1", [c.id]);
    await log(req.user, 'staff', c.staff_id, 'assignment appraisal submitted', `${client} ${b.engagement || ''}`);
    res.json({ ok: 1 });
  }));
  // HR Manager decision
  app.post('/api/lifecycle/cases/:id/decision', auth('hrmanager'), wrap(async (req, res) => {
    const c = await caseFull(req.params.id);
    if (!c) return bad(res, 'Not found', 404);
    if (c.status !== 'hr') return bad(res, 'This review is not waiting for an HR decision');
    const b = req.body || {}, S = await settings(), st = await staffOf(c.staff_id);
    const hist = [...(c.history || []), { at: new Date().toISOString(), by: req.user.name, action: b.action, comment: b.comment || '', form: c.form }];
    const decision = { action: b.action, comment: b.comment || '', by: req.user.name, at: new Date().toISOString() };
    if (b.action === 'extend') {
      const m = +b.extend_months; if (!(m >= 1 && m <= 6)) return bad(res, 'Extend by 1 to 6 months');
      const end = addMonths(c.probation_end, m + 0) ; // new end: m months after the old end
      st.data.contract = { ...(st.data.contract || {}), probation: String((probMonths(st)) + m) };
      await q('UPDATE staff SET data=$1, updated_at=now() WHERE id=$2', [JSON.stringify(st.data), st.id]);
      await q("UPDATE probation_cases SET status='review', probation_end=$1, form=NULL, form_at=NULL, decision=$2, history=$3, extensions=extensions+1, updated_at=now() WHERE id=$4",
        [new Date(new Date(end + 'T00:00:00Z').getTime() + 864e5).toISOString().slice(0, 10), JSON.stringify(decision), JSON.stringify(hist), c.id]);
      await log(req.user, 'staff', c.staff_id, 'probation extended', `${m} month(s)`);
      return res.json({ status: 'review' });
    }
    if (b.action === 'not_confirm') {
      if (!String(b.comment || '').trim()) return bad(res, 'Give the reason');
      await q("UPDATE probation_cases SET status='closed', decision=$1, history=$2, closed_at=now(), updated_at=now() WHERE id=$3", [JSON.stringify(decision), JSON.stringify(hist), c.id]);
      await log(req.user, 'staff', c.staff_id, 'not confirmed after probation', b.comment);
      return res.json({ status: 'closed' });
    }
    if (b.action !== 'confirm') return bad(res, 'Unknown decision');
    const date = b.effective_date || new Date(new Date(c.probation_end + 'T00:00:00Z').getTime() + 864e5).toISOString().slice(0, 10);
    if (c.track === 'trainee') {
      st.data.probation_cleared_on = date;
      await q('UPDATE staff SET data=$1, updated_at=now() WHERE id=$2', [JSON.stringify(st.data), st.id]);
      const reg = { steps: (REG_STEPS[c.category] || REG_STEPS.ca_trainee).map(t => ({ title: t, done: false })), started_on: todayPK() };
      await q("UPDATE probation_cases SET status='registration', decision=$1, history=$2, registration=$3, updated_at=now() WHERE id=$4", [JSON.stringify({ ...decision, effective_date: date }), JSON.stringify(hist), JSON.stringify(reg), c.id]);
      await log(req.user, 'staff', c.staff_id, 'probation cleared — registration started', c.category === 'acca' ? 'ACCA' : 'ICAP');
      return res.json({ status: 'registration' });
    }
    const signer = +b.signer_id || c.signer_id;
    if (!signer) return bad(res, 'Choose the partner who signs the confirmation letter');
    const year = date.slice(0, 4);
    const seq = (await q("SELECT count(*)::int n FROM probation_cases WHERE letter->>'number' LIKE $1", [`CONF/${year}/%`])).rows[0].n + 1;
    const signerName = (await q('SELECT name FROM users WHERE id=$1', [signer])).rows[0]?.name;
    const pS = { ...(S.payroll || {}) };
    const letter = { number: `CONF/${year}/${String(seq).padStart(3, '0')}`, date: todayPK(), effective_date: date, firm: S.firmName, signer_name: signerName,
      to: { name: st.data.personal?.name, code: st.code, designation: st.data.designation, section: st.data.section, address: st.data.personal?.address, doj: st.data.doj },
      pf: { employee_pct: pS.pf_employee_pct, employer_pct: pS.pf_employer_pct, base: pS.pf_base } };
    await q("UPDATE probation_cases SET status='sign', signer_id=$1, decision=$2, history=$3, letter=$4, updated_at=now() WHERE id=$5", [signer, JSON.stringify({ ...decision, effective_date: date }), JSON.stringify(hist), JSON.stringify(letter), c.id]);
    await log(req.user, 'staff', c.staff_id, 'confirmation approved — letter sent to partner', `${letter.number} to ${signerName}`);
    res.json({ status: 'sign', number: letter.number });
  }));
  // partner signs the confirmation letter
  app.post('/api/lifecycle/cases/:id/sign', auth(), wrap(async (req, res) => {
    const c = await caseFull(req.params.id);
    if (!c) return bad(res, 'Not found', 404);
    if (c.status !== 'sign' || !may(req.user, c, 'sign')) return bad(res, 'This letter is not waiting for your signature', 403);
    if (String(req.body.signature || '').trim().toLowerCase() !== String(req.user.name || '').trim().toLowerCase()) return bad(res, `Type your name exactly as "${req.user.name}" to sign`);
    const letter = { ...c.letter, signed_by: req.user.name, signed_by_id: req.user.id, signed_at: new Date().toISOString() };
    const st = await staffOf(c.staff_id);
    st.data.confirmed_on = c.decision?.effective_date || letter.effective_date;
    st.data.contract = { ...(st.data.contract || {}), status: 'Permanent' };
    await q('UPDATE staff SET data=$1, updated_at=now() WHERE id=$2', [JSON.stringify(st.data), st.id]);
    await q("UPDATE probation_cases SET status='pf', letter=$1, pf=$2, updated_at=now() WHERE id=$3", [JSON.stringify(letter), JSON.stringify({ requested_at: new Date().toISOString() }), c.id]);
    await log(req.user, 'staff', c.staff_id, 'confirmation letter signed — employee confirmed', `${letter.number}, effective ${st.data.confirmed_on}`);
    res.json({ ok: 1 });
  }));
  // employee signs the provident fund consent form
  app.post('/api/lifecycle/cases/:id/pf', auth(), wrap(async (req, res) => {
    const c = await caseFull(req.params.id);
    if (!c) return bad(res, 'Not found', 404);
    if (req.user.staff_id !== c.staff_id || c.status !== 'pf') return bad(res, 'Not allowed', 403);
    const b = req.body || {};
    const nominees = (b.nominees || []).filter(n => String(n.name || '').trim()).map(n => ({ name: n.name.trim(), relation: n.relation || '', cnic: n.cnic || '', share: +n.share || 0 }));
    if (!nominees.length) return bad(res, 'Add at least one nominee');
    if (Math.abs(nominees.reduce((a, n) => a + n.share, 0) - 100) > 0.001) return bad(res, 'Nominee shares must add up to 100%');
    if (!b.consent) return bad(res, 'Tick the consent');
    if (String(b.signature || '').trim().toLowerCase() !== String(c.staff.name || '').trim().toLowerCase()) return bad(res, `Type your full name exactly as "${c.staff.name}" to sign`);
    const pf = { ...(c.pf || {}), nominees, consent: true, signature: b.signature.trim(), signed_at: new Date().toISOString(), employee_pct: c.letter?.pf?.employee_pct, base: c.letter?.pf?.base };
    const st = await staffOf(c.staff_id);
    st.data.pay = { ...(st.data.pay || {}), in_pf: true, pf_from: (c.decision?.effective_date || todayPK()).slice(0, 7) };
    st.data.pf_nominees = nominees;
    await q('UPDATE staff SET data=$1, updated_at=now() WHERE id=$2', [JSON.stringify(st.data), st.id]);
    await q("UPDATE probation_cases SET status='done', pf=$1, closed_at=now(), updated_at=now() WHERE id=$2", [JSON.stringify(pf), c.id]);
    await log(req.user, 'staff', c.staff_id, 'provident fund consent signed', nominees.map(n => `${n.name} ${n.share}%`).join(', '));
    res.json({ ok: 1 });
  }));
  // HR: registration steps (ICAP / ACCA)
  app.post('/api/lifecycle/cases/:id/registration', auth('hr'), wrap(async (req, res) => {
    const c = await caseFull(req.params.id);
    if (!c || c.status !== 'registration') return bad(res, 'Registration is not in progress for this person');
    const reg = c.registration || { steps: [] }, i = +req.body.step;
    if (!reg.steps[i]) return bad(res, 'Unknown step');
    if (i > 0 && !reg.steps[i - 1].done) return bad(res, 'Complete the earlier step first');
    reg.steps[i] = { ...reg.steps[i], done: true, date: req.body.date || todayPK(), reference: req.body.reference || '', by: req.user.name };
    const finished = reg.steps.every(s => s.done);
    if (finished) {
      reg.registration_no = req.body.reference || ''; reg.completed_on = reg.steps.at(-1).date;
      const st = await staffOf(c.staff_id);
      st.data.prof = { ...(st.data.prof || {}), [c.category === 'acca' ? 'acca_training_registered_on' : 'icap_registered_on']: reg.completed_on, [c.category === 'acca' ? 'acca_training_ref' : 'icap_training_contract']: reg.registration_no };
      await q('UPDATE staff SET data=$1, updated_at=now() WHERE id=$2', [JSON.stringify(st.data), st.id]);
    }
    await q('UPDATE probation_cases SET registration=$1, status=$2, closed_at=CASE WHEN $3 THEN now() ELSE closed_at END, updated_at=now() WHERE id=$4', [JSON.stringify(reg), finished ? 'done' : 'registration', finished, c.id]);
    await log(req.user, 'staff', c.staff_id, 'registration step done', `${reg.steps[i].title} ${req.body.reference || ''}`);
    res.json({ status: finished ? 'done' : 'registration' });
  }));

  return {
    async init() { await q(SCHEMA); },
    autoStart, FORM_CRITERIA, APPRAISAL_CRITERIA,
  };
};
module.exports.constants = { FORM_CRITERIA, APPRAISAL_CRITERIA, STATUS };
