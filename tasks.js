/* Pending tasks and notifications for the HR portal. No emails are sent: everything that needs HR's attention is
worked out live from the data and shown in the HR Admin portal (bell, Pending tasks page, dashboard), with overdue
items flagged as reminders. Recent activity comes from the audit log; items newer than the user's last visit are new. */

const EVENTS = ['joiner registered', 'record updated', 'status → Submitted', 'onboarding approved', 'form returned for changes', 'probation completion form submitted',
  'assignment appraisal submitted', 'confirmation approved — letter sent to partner', 'confirmation letter signed — employee confirmed', 'provident fund consent signed',
  'probation review started', 'applied', 'submitted', 'correction requested', 'sent for approval', 'approved', 'marked paid', 'registration step done', 'probation cleared — registration started'];

const todayPK = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
const nowTimePK = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const daysSince = ts => ts ? Math.floor((Date.now() - new Date(ts).getTime()) / 864e5) : 0;
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);

module.exports = function register(app, { q, auth, wrap, settings, canApprove }) {
  async function compute(u) {
    const t = todayPK(), T = [], mgrOnly = !canApprove(u);
    const add = (group, item) => T.push({ group, needs_manager: false, overdue: false, ...item });

    // onboarding
    for (const r of (await q(`SELECT id, category, data->'personal'->>'name' name, data->>'submitted_at' sub, updated_at FROM staff WHERE status='Submitted' ORDER BY updated_at`)).rows) {
      const age = daysSince(r.sub || r.updated_at);
      add('Onboarding', { title: `Approve onboarding form — ${r.name}`, detail: `${r.category === 'employee' ? 'Employee' : r.category === 'acca' ? 'ACCA Trainee' : 'CA Trainee'} · submitted ${age ? age + ' day(s) ago' : 'today'}`, link: '#review-' + r.id, needs_manager: true, overdue: age > 2, age });
    }
    for (const r of (await q(`SELECT id, data->'personal'->>'name' name, created_at, updated_at FROM staff WHERE status='Draft' AND updated_at < now() - interval '7 days' AND EXISTS (SELECT 1 FROM users WHERE staff_id=staff.id AND role='joiner' AND active)`)).rows)
      add('Onboarding', { title: `Joiner has not submitted the form — ${r.name}`, detail: `No change for ${daysSince(r.updated_at)} days. Follow up with them.`, link: '#review-' + r.id, overdue: true, age: daysSince(r.updated_at) });

    // probation & confirmation
    const cases = (await q(`SELECT c.id, c.status, c.track, to_char(c.probation_end,'YYYY-MM-DD') pend, c.updated_at, c.form IS NOT NULL has_form, c.registration, s.category, s.data->'personal'->>'name' name,
      ru.name reviewer, su.name signer, (SELECT count(*)::int FROM appraisals a WHERE a.case_id=c.id) apps
      FROM probation_cases c JOIN staff s ON s.id=c.staff_id LEFT JOIN users ru ON ru.id=c.reviewer_id LEFT JOIN users su ON su.id=c.signer_id WHERE c.status NOT IN ('done','closed')`)).rows;
    for (const c of cases) {
      const late = daysBetween(c.pend, t), age = daysSince(c.updated_at);
      if (c.status === 'hr') add('Probation & confirmation', { title: `Decide probation — ${c.name}`, detail: `Form ${c.track === 'trainee' ? 'and appraisal ' : ''}received from ${c.reviewer || 'reporting head'}. Probation ${late >= 0 ? 'ended ' + c.pend : 'ends ' + c.pend}.`, link: '#case-' + c.id, needs_manager: true, overdue: late > 0, age });
      if (c.status === 'review') {
        const what = c.track === 'trainee' ? (c.has_form ? 'assignment appraisal' : c.apps ? 'probation form' : 'probation form and assignment appraisal') : 'probation completion form';
        add('Probation & confirmation', { title: `Waiting for ${what} — ${c.name}`, detail: `With ${c.reviewer || 'no reporting head set'} · probation ${late > 0 ? `ended ${late} day(s) ago` : late === 0 ? 'ends today' : `ends in ${-late} day(s)`}`, link: '#case-' + c.id, overdue: late > 0, reminder: true, age });
      }
      if (c.status === 'sign') add('Probation & confirmation', { title: `Confirmation letter not signed yet — ${c.name}`, detail: `Waiting for ${c.signer || 'the partner'} ${age ? `for ${age} day(s)` : 'since today'}`, link: '#case-' + c.id, overdue: age > 3, reminder: true, age });
      if (c.status === 'pf') add('Probation & confirmation', { title: `PF consent not signed yet — ${c.name}`, detail: `Confirmed ${age ? age + ' day(s) ago' : 'today'}; PF deductions start once signed.`, link: '#case-' + c.id, overdue: age > 7, reminder: true, age });
      if (c.status === 'registration') {
        const next = (c.registration?.steps || []).find(s => !s.done);
        add('Probation & confirmation', { title: `${c.category === 'acca' ? 'ACCA' : 'ICAP'} registration — ${c.name}`, detail: `Next step: ${next?.title || '—'} · started ${age ? age + ' day(s) ago' : 'today'}`, link: '#case-' + c.id, overdue: age > 30, age });
      }
    }
    for (const r of (await q(`SELECT s.id, s.data->'personal'->>'name' name FROM staff s WHERE s.status IN ('In progress','Completed') AND s.category IN ('employee','ca_trainee','acca')
      AND coalesce(s.data->>'confirmed_on','')='' AND coalesce(s.data->>'probation_cleared_on','')='' AND coalesce(s.data->>'manager_id','')=''
      AND NOT EXISTS (SELECT 1 FROM probation_cases c WHERE c.staff_id=s.id)`)).rows)
      add('Probation & confirmation', { title: `No reporting head set — ${r.name}`, detail: 'Their probation form will have no one to fill it. Set the reporting head on their file.', link: '#edit-' + r.id, overdue: false });

    // leave, claims, attendance corrections
    const lv = (await q(`SELECT count(*)::int n, coalesce(max(now()::date - created_at::date),0)::int oldest FROM leave_requests WHERE status='Pending'`)).rows[0];
    if (lv.n) add('Leave & claims', { title: `${lv.n} leave request${lv.n > 1 ? 's' : ''} waiting for approval`, detail: lv.oldest ? `Oldest ${lv.oldest} day(s) old` : 'Sent today', link: '#leave', overdue: lv.oldest > 2, age: lv.oldest });
    const cl = (await q(`SELECT count(*) FILTER (WHERE status='Manager approved')::int fin, count(*) FILTER (WHERE status='Submitted' AND created_at < now() - interval '3 days')::int stuck, coalesce(sum(amount) FILTER (WHERE status='Manager approved'),0)::float amt FROM reimbursements`)).rows[0];
    if (cl.fin) add('Leave & claims', { title: `${cl.fin} reimbursement claim${cl.fin > 1 ? 's' : ''} for HR / Finance approval`, detail: `Rs ${Math.round(cl.amt).toLocaleString('en-PK')} in total`, link: '#claims', overdue: false });
    if (cl.stuck) add('Leave & claims', { title: `${cl.stuck} claim${cl.stuck > 1 ? 's' : ''} not approved by managers for over 3 days`, detail: 'HR can approve them directly.', link: '#claims', overdue: true });
    const ar = (await q(`SELECT count(*)::int n FROM attendance_requests WHERE status='Pending'`)).rows[0].n;
    if (ar) add('Attendance', { title: `${ar} attendance correction${ar > 1 ? 's' : ''} waiting`, detail: 'Staff who could not mark attendance', link: '#attendance', overdue: false });
    const S = await settings(), wk = (S.weekend || [0, 6]).includes(new Date(t + 'T00:00:00Z').getUTCDay());
    const hol = (await q('SELECT 1 FROM holidays WHERE date=$1', [t])).rows[0];
    if (!wk && !hol && nowTimePK() >= '10:30') {
      const nm = (await q(`SELECT count(*)::int n FROM staff s WHERE s.status IN ('In progress','Completed') AND coalesce(s.data->>'doj','')<=$1::text
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.staff_id=s.id AND a.date=$1::date)
        AND NOT EXISTS (SELECT 1 FROM leave_requests l WHERE l.staff_id=s.id AND l.status='Approved' AND $1::date BETWEEN l.from_date AND l.to_date)`, [t])).rows[0].n;
      if (nm) add('Attendance', { title: `${nm} staff have not marked attendance today`, detail: 'Not on approved leave', link: '#attendance', overdue: false });
    }

    // payroll
    for (const r of (await q(`SELECT id, to_char(month,'YYYY-MM') m, status FROM pay_runs WHERE status IN ('pending','approved') ORDER BY month`)).rows)
      add('Payroll', r.status === 'pending' ? { title: `Payroll ${r.m} waiting for approval`, detail: 'An admin (not the preparer) approves it.', link: '#payroll-' + r.id, needs_manager: true, overdue: false }
        : { title: `Payroll ${r.m} approved — mark salaries paid`, detail: 'After the bank transfer', link: '#payroll-' + r.id, overdue: false });
    const day = +t.slice(8), month = t.slice(0, 7);
    if (day >= 20 && !(await q('SELECT 1 FROM pay_runs WHERE month=$1', [month + '-01'])).rows[0])
      add('Payroll', { title: `Prepare payroll for ${month}`, detail: 'Copy absences from attendance first, then work it out.', link: '#payroll', overdue: day >= 26, reminder: true });

    const order = ['Onboarding', 'Probation & confirmation', 'Leave & claims', 'Attendance', 'Payroll'];
    T.sort((a, b) => (b.overdue - a.overdue) || (order.indexOf(a.group) - order.indexOf(b.group)) || ((b.age || 0) - (a.age || 0)));
    return T.map(x => ({ ...x, mine: !x.needs_manager || !mgrOnly }));
  }

  app.get('/api/tasks', auth('hr'), wrap(async (req, res) => {
    const tasks = await compute(req.user);
    const seen = (await q('SELECT notif_seen_at FROM users WHERE id=$1', [req.user.id])).rows[0]?.notif_seen_at;
    const activity = (await q(`SELECT a.at, a.user_name, a.entity, a.entity_id, a.action, a.detail FROM audit_log a
      WHERE a.at > now() - interval '30 days' AND a.action = ANY($1) AND (a.user_id IS NULL OR a.user_id<>$2) ORDER BY a.at DESC LIMIT 60`, [EVENTS, req.user.id])).rows
      .filter(a => !(a.action === 'record updated'))
      .map(a => ({ ...a, new: !seen || new Date(a.at) > new Date(seen) }));
    res.json({ tasks, activity, counts: { tasks: tasks.length, overdue: tasks.filter(x => x.overdue).length, mine: tasks.filter(x => x.mine).length, new_activity: activity.filter(a => a.new).length } });
  }));
  app.get('/api/tasks/count', auth('hr'), wrap(async (req, res) => {
    const tasks = await compute(req.user);
    const seen = (await q('SELECT notif_seen_at FROM users WHERE id=$1', [req.user.id])).rows[0]?.notif_seen_at;
    const fresh = (await q(`SELECT count(*)::int n FROM audit_log WHERE at > coalesce($1, now() - interval '30 days') AND action = ANY($2) AND action<>'record updated' AND (user_id IS NULL OR user_id<>$3)`, [seen, EVENTS, req.user.id])).rows[0].n;
    res.json({ tasks: tasks.length, overdue: tasks.filter(x => x.overdue).length, new_activity: fresh });
  }));
  app.post('/api/tasks/seen', auth('hr'), wrap(async (req, res) => { await q('UPDATE users SET notif_seen_at=now() WHERE id=$1', [req.user.id]); res.json({ ok: 1 }); }));

  return { async init() { await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS notif_seen_at TIMESTAMPTZ'); } };
};
