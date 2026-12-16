/* Pending tasks and notifications for the HR portal. No emails are sent: everything that needs HR's attention is
worked out live from the data and shown in the HR Admin portal (bell, Pending tasks page, dashboard), with overdue
items flagged as reminders. Recent activity comes from the audit log; items newer than the user's last visit are new. */

const EVENTS = ['joiner registered', 'record updated', 'status → Submitted', 'onboarding approved', 'form returned for changes', 'probation completion form submitted',
  'assignment appraisal submitted', 'confirmation approved — letter sent to partner', 'confirmation letter signed — employee confirmed', 'provident fund consent signed',
  'probation review started', 'interview scheduled', 'interview feedback given', 'applied', 'submitted', 'correction requested', 'sent for approval', 'approved', 'marked paid', 'registration step done', 'probation cleared — registration started', 'ICAP joining reported'];

const todayPK = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
const nowTimePK = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const daysSince = ts => ts ? Math.floor((Date.now() - new Date(ts).getTime()) / 864e5) : 0;
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);

module.exports = function register(app, { q, auth, wrap, settings, canApprove }) {
  async function hrManagers() { const r = (await q("SELECT name FROM users WHERE role IN ('hrmanager') AND active ORDER BY name")).rows; return r.length ? r.map(x => x.name).join(', ') : 'HR Manager'; }
  async function compute(u) {
    const t = todayPK(), T = [], mgrOnly = !canApprove(u);
    const HRM = { name: await hrManagers(), kind: 'role', role: 'HR Manager' }, HR = { name: 'HR team', kind: 'role', role: 'HR' };
    const add = (group, item) => T.push({ group, needs_manager: false, overdue: false, ...item });

    // onboarding
    for (const r of (await q(`SELECT id, category, data->'personal'->>'name' name, data->>'submitted_at' sub, updated_at FROM staff WHERE status='Submitted' ORDER BY updated_at`)).rows) {
      const age = daysSince(r.sub || r.updated_at);
      add('Onboarding', { title: `Approve onboarding form — ${r.name}`, detail: `${r.category === 'employee' ? 'Employee' : r.category === 'acca' ? 'ACCA' : 'CA Trainee'} · submitted ${age ? age + ' day(s) ago' : 'today'}`, link: '#review-' + r.id, needs_manager: true, overdue: age > 2, age, owner: HRM });
    }
    for (const r of (await q(`SELECT id, data->'personal'->>'name' name, created_at, updated_at FROM staff WHERE status='Draft' AND updated_at < now() - interval '7 days' AND EXISTS (SELECT 1 FROM users WHERE staff_id=staff.id AND role='joiner' AND active)`)).rows)
      add('Onboarding', { title: `Joiner has not submitted the form — ${r.name}`, detail: `No change for ${daysSince(r.updated_at)} days. Follow up with them.`, link: '#review-' + r.id, overdue: true, age: daysSince(r.updated_at), owner: { name: r.name, kind: 'person', role: 'New joiner' } });

    // probation & confirmation
    const cases = (await q(`SELECT c.id, c.status, c.track, to_char(c.probation_end,'YYYY-MM-DD') pend, c.updated_at, c.form IS NOT NULL has_form, c.registration, s.category, s.data->'personal'->>'name' name,
      c.reviewer_id, c.signer_id, ru.name reviewer, su.name signer, (SELECT count(*)::int FROM appraisals a WHERE a.case_id=c.id) apps
      FROM probation_cases c JOIN staff s ON s.id=c.staff_id LEFT JOIN users ru ON ru.id=c.reviewer_id LEFT JOIN users su ON su.id=c.signer_id WHERE c.status NOT IN ('done','closed')`)).rows;
    for (const c of cases) {
      const late = daysBetween(c.pend, t), age = daysSince(c.updated_at);
      if (c.status === 'hr') add('Probation & confirmation', { title: `Decide probation — ${c.name}`, detail: `Form ${c.track === 'trainee' ? 'and appraisal ' : ''}received from ${c.reviewer || 'reporting head'}. Probation ${late >= 0 ? 'ended ' + c.pend : 'ends ' + c.pend}.`, link: '#case-' + c.id, needs_manager: true, overdue: late > 0, age, owner: HRM });
      if (c.status === 'review') {
        const what = c.track === 'trainee' ? (c.has_form ? 'assignment appraisal' : c.apps ? 'probation form' : 'probation form and assignment appraisal') : 'probation completion form';
        add('Probation & confirmation', { title: `Waiting for ${what} — ${c.name}`, detail: `With ${c.reviewer || 'no reporting head set'} · probation ${late > 0 ? `ended ${late} day(s) ago` : late === 0 ? 'ends today' : `ends in ${-late} day(s)`}`, link: '#case-' + c.id, overdue: late > 0, reminder: true, age, owner: c.reviewer ? { id: c.reviewer_id, name: c.reviewer, kind: 'person', role: 'Reporting head' } : HR });
      }
      if (c.status === 'sign') add('Probation & confirmation', { title: `Confirmation letter not signed yet — ${c.name}`, detail: `Waiting for ${c.signer || 'the partner'} ${age ? `for ${age} day(s)` : 'since today'}`, link: '#case-' + c.id, overdue: age > 3, reminder: true, age, owner: c.signer ? { id: c.signer_id, name: c.signer, kind: 'person', role: 'Partner' } : HRM });
      if (c.status === 'pf') add('Probation & confirmation', { title: `PF consent not signed yet — ${c.name}`, detail: `Confirmed ${age ? age + ' day(s) ago' : 'today'}; PF deductions start once signed.`, link: '#case-' + c.id, overdue: age > 7, reminder: true, age, owner: { name: c.name, kind: 'person', role: 'Employee' } });
      if (c.status === 'registration') {
        const next = (c.registration?.steps || []).find(s => !s.done);
        add('Probation & confirmation', { title: `${c.category === 'acca' ? 'ACCA' : 'ICAP'} registration — ${c.name}`, detail: `Next step: ${next?.title || '—'} · started ${age ? age + ' day(s) ago' : 'today'}`, link: '#case-' + c.id, overdue: age > 30, age, owner: HR });
      }
    }
    for (const r of (await q(`SELECT s.id, s.data->'personal'->>'name' name FROM staff s WHERE s.status IN ('In progress','Completed') AND s.category IN ('employee','ca_trainee','acca')
      AND coalesce(s.data->>'confirmed_on','')='' AND coalesce(s.data->>'probation_cleared_on','')='' AND coalesce(s.data->>'manager_id','')=''
      AND NOT EXISTS (SELECT 1 FROM probation_cases c WHERE c.staff_id=s.id)`)).rows)
      add('Probation & confirmation', { title: `No reporting head set — ${r.name}`, detail: 'Their probation form will have no one to fill it. Set the reporting head on their file.', link: '#edit-' + r.id, overdue: false, owner: HR });

    // leave, claims, attendance corrections — split by whoever has to act (the reporting manager, or HR when there is none)
    const perOwner = async (sql) => (await q(sql)).rows;
    const ownerOf = r => r.mid ? { id: r.mid, name: r.mname, kind: 'person', role: 'Manager' } : HR;
    for (const r of await perOwner(`SELECT NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int mid, mu.name mname, count(*)::int n, max(now()::date - lr.created_at::date)::int oldest
      FROM leave_requests lr JOIN staff s ON s.id=lr.staff_id LEFT JOIN users mu ON mu.id=NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int WHERE lr.status='Pending' GROUP BY 1,2`))
      add('Leave & claims', { title: `${r.n} leave request${r.n > 1 ? 's' : ''} to approve`, detail: r.oldest ? `Oldest ${r.oldest} day(s) old` : 'Sent today', link: '#leave', overdue: r.oldest > 2, reminder: !!r.mid, age: r.oldest, owner: ownerOf(r) });
    for (const r of await perOwner(`SELECT NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int mid, mu.name mname, count(*)::int n, max(now()::date - rb.created_at::date)::int oldest, sum(rb.amount)::float amt
      FROM reimbursements rb JOIN staff s ON s.id=rb.staff_id LEFT JOIN users mu ON mu.id=NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int WHERE rb.status='Submitted' GROUP BY 1,2`))
      add('Leave & claims', { title: `${r.n} reimbursement claim${r.n > 1 ? 's' : ''} for manager approval`, detail: `Rs ${Math.round(r.amt).toLocaleString('en-PK')} · ${r.oldest ? 'oldest ' + r.oldest + ' day(s)' : 'sent today'}${r.oldest > 3 ? ' — HR can approve directly' : ''}`, link: '#claims', overdue: r.oldest > 3, reminder: !!r.mid, age: r.oldest, owner: ownerOf(r) });
    const cl = (await q(`SELECT count(*)::int fin, coalesce(sum(amount),0)::float amt FROM reimbursements WHERE status='Manager approved'`)).rows[0];
    if (cl.fin) add('Leave & claims', { title: `${cl.fin} reimbursement claim${cl.fin > 1 ? 's' : ''} for HR / Finance approval`, detail: `Rs ${Math.round(cl.amt).toLocaleString('en-PK')} in total`, link: '#claims', overdue: false, owner: HR });
    for (const r of await perOwner(`SELECT NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int mid, mu.name mname, count(*)::int n FROM attendance_requests ar JOIN staff s ON s.id=ar.staff_id
      LEFT JOIN users mu ON mu.id=NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int WHERE ar.status='Pending' GROUP BY 1,2`))
      add('Attendance', { title: `${r.n} attendance correction${r.n > 1 ? 's' : ''} to approve`, detail: 'Staff who could not mark attendance', link: '#attendance', overdue: false, owner: ownerOf(r) });
    // exits: acceptance, clearance items by owner, settlement
    for (const e of (await q(`SELECT e.id, e.status, e.type, to_char(e.lwd,'YYYY-MM-DD') lwd, e.clearance, e.settlement, s.category, s.data->'personal'->>'name' name, mu.id mid, mu.name mname, (now()::date - e.updated_at::date)::int age
      FROM exits e JOIN staff s ON s.id=e.staff_id LEFT JOIN users mu ON mu.id = NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int WHERE e.status IN ('requested','clearance','settlement')`)).rows) {
      if (e.status === 'requested') { add('Exits', { title: `Accept ${e.type.toLowerCase()} — ${e.name}`, detail: 'Set the last working day and notice', link: '#exits-' + e.id, needs_manager: true, overdue: e.age > 2, age: e.age, owner: HRM }); continue; }
      if (e.status === 'clearance') {
        const left = Object.entries({ handover: 'head', client_files: 'head', it: 'hr', laptop: 'hr', id_card: 'hr', loans: 'hr', exit_interview: 'hr', ...(e.category !== 'employee' ? { study_pack: 'hr', icap: 'hr' } : {}) }).filter(([k]) => !e.clearance?.[k]?.done);
        const head = left.filter(([, w]) => w === 'head').length, hrn = left.filter(([, w]) => w === 'hr').length, late = e.lwd && e.lwd < t;
        if (hrn) add('Exits', { title: `Clearance: ${hrn} HR item${hrn > 1 ? 's' : ''} — ${e.name}`, detail: `Last working day ${e.lwd}`, link: '#exits-' + e.id, overdue: late, owner: HR });
        if (head) add('Exits', { title: `Clearance: handover by reporting head — ${e.name}`, detail: `${head} item${head > 1 ? 's' : ''} · last day ${e.lwd}`, link: '#exits-' + e.id, overdue: late, reminder: true, owner: e.mid ? { id: e.mid, name: e.mname, kind: 'person', role: 'Reporting head' } : HR });
      } else add('Exits', { title: `${e.settlement ? 'Approve' : 'Prepare'} final settlement — ${e.name}`, detail: `Last working day ${e.lwd}`, link: '#exits-' + e.id, needs_manager: !!e.settlement, overdue: e.age > 5, owner: e.settlement ? HRM : HR });
    }
    // timesheets waiting for the reporting head
    for (const r of await perOwner(`SELECT NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int mid, mu.name mname, count(*)::int n, max(now()::date - w.submitted_at::date)::int oldest FROM timesheet_weeks w JOIN staff s ON s.id=w.staff_id
      LEFT JOIN users mu ON mu.id=NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int WHERE w.status='submitted' GROUP BY 1,2`))
      add('Timesheets', { title: `${r.n} timesheet${r.n > 1 ? 's' : ''} to approve`, detail: r.oldest ? `Oldest ${r.oldest} day(s)` : 'Sent today', link: '#timesheets', overdue: r.oldest > 5, reminder: !!r.mid, owner: ownerOf(r) });
    // July promotion & increment cycle
    const mo = +t.slice(5, 7), upY = mo >= 7 ? +t.slice(0, 4) + 1 : +t.slice(0, 4);
    const cyc = (await q("SELECT id, year, to_char(recommend_by,'YYYY-MM-DD') due, status FROM inc_cycles WHERE year=$1", [upY])).rows[0];
    if (!cyc && mo >= 4 && mo <= 6) add('Increments', { title: `Open the July ${upY} promotion & increment cycle`, detail: 'Partners need time to recommend before 1 July', link: '#increments', needs_manager: true, overdue: mo === 6, owner: HRM });
    if (cyc && cyc.status === 'open') {
      for (const r of (await q(`SELECT pt.signatory_user_id uid, pu.name uname, pt.name pname, count(*)::int n FROM inc_proposals p JOIN staff s ON s.id=p.staff_id
        LEFT JOIN partners pt ON pt.id = NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int LEFT JOIN users pu ON pu.id=pt.signatory_user_id WHERE p.cycle_id=$1 AND p.status='draft' GROUP BY 1,2,3`, [cyc.id])).rows)
        add('Increments', { title: `Increment recommendations: ${r.n} in ${r.pname || 'no partner group'}`, detail: `Due ${cyc.due}`, link: '#increments', overdue: cyc.due < t, reminder: !!r.uid, owner: r.uid ? { id: r.uid, name: r.uname, kind: 'person', role: 'Partner' } : HR });
      const rec = (await q("SELECT count(*)::int n FROM inc_proposals WHERE cycle_id=$1 AND status='recommended'", [cyc.id])).rows[0].n;
      if (rec) add('Increments', { title: `Approve ${rec} increment recommendation${rec > 1 ? 's' : ''}`, detail: `July ${cyc.year} cycle`, link: '#increments', needs_manager: true, owner: HRM });
      const ap = (await q("SELECT count(*)::int n FROM inc_proposals WHERE cycle_id=$1 AND status='approved'", [cyc.id])).rows[0].n;
      if (ap) add('Increments', { title: `Apply ${ap} approved increment${ap > 1 ? 's' : ''} to payroll`, detail: 'Writes the 1 July salaries and issues letters', link: '#increments', needs_manager: true, overdue: mo === 7, owner: HRM });
    }
    // last month's overtime waiting for approval (first 10 days of the month)
    if (+t.slice(8, 10) <= 10) {
      const lm = (await q("SELECT to_char(date_trunc('month', $1::date) - interval '1 month','YYYY-MM-DD') d, to_char(date_trunc('month', $1::date) - interval '1 month','Mon YYYY') l", [t])).rows[0];
      const S2 = await settings(), dh = +(S2.attendance?.day_hours || 9);
      const n = (await q(`SELECT count(DISTINCT a.staff_id)::int n FROM attendance a WHERE date_trunc('month', a.date) = $1::date AND a.out_at IS NOT NULL AND extract(epoch from (a.out_at - a.in_at))/3600 >= $2 + 0.5
        AND NOT EXISTS (SELECT 1 FROM overtime_months o WHERE o.staff_id=a.staff_id AND o.month=$1::date)`, [lm.d, dh])).rows[0].n;
      if (n) add('Payroll', { title: `Approve overtime for ${lm.l}`, detail: `${n} staff worked beyond ${dh} hours`, link: '#overtime', needs_manager: true, owner: HRM });
    }
    // CA trainees who have not yet reported their joining on the ICAP portal (the trainee does it)
    { const lim = +((await settings()).development?.articles?.ICAP?.joining_report_days || 15);
      for (const r of (await q(`SELECT s.id, s.data->'personal'->>'name' name, u.id uid, (current_date - (s.data->>'doj')::date)::int ago FROM staff s LEFT JOIN users u ON u.staff_id=s.id
        WHERE s.category='ca_trainee' AND s.status IN ('In progress','Completed') AND coalesce(s.data->>'doj','')<>'' AND NOT (s.data ? 'icap_joining') ORDER BY s.data->>'doj'`)).rows)
        add('Trainees', { title: `ICAP joining not reported — ${r.name}`, detail: `Joined ${r.ago} day(s) ago. The trainee reports it on the ICAP portal and records it in My articles.`, link: '#trainees-' + r.id, overdue: r.ago > lim, reminder: true, age: r.ago, owner: r.uid ? { id: r.uid, name: r.name, kind: 'person', role: 'CA Trainee' } : HR }); }
    // trainee training contracts ending / ended
    for (const r of (await q(`SELECT a.staff_id, to_char(a.end_date,'YYYY-MM-DD') e, (a.end_date - current_date)::int d, s.data->'personal'->>'name' name FROM articles a JOIN staff s ON s.id=a.staff_id
      WHERE s.status <> 'Left' AND a.end_date <= current_date + 90 ORDER BY a.end_date`)).rows)
      add('Trainees', { title: `Training contract ${r.d < 0 ? 'ended' : 'ending'} — ${r.name}`, detail: r.d < 0 ? `Ended ${-r.d} day(s) ago (${r.e}). Plan completion, extension or exit.` : `Ends ${r.e} (${r.d} days)`, link: '#trainees-' + r.staff_id, overdue: r.d < 0, owner: HR });
    const S = await settings(), wk = (S.weekend || [0, 6]).includes(new Date(t + 'T00:00:00Z').getUTCDay());
    const hol = (await q('SELECT 1 FROM holidays WHERE date=$1', [t])).rows[0];
    if (!wk && !hol && nowTimePK() >= '10:30') {
      const nm = (await q(`SELECT count(*)::int n FROM staff s WHERE s.status IN ('In progress','Completed') AND coalesce(s.data->>'exempt','')<>'true' AND coalesce(s.data->>'doj','')<=$1::text
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.staff_id=s.id AND a.date=$1::date)
        AND NOT EXISTS (SELECT 1 FROM leave_requests l WHERE l.staff_id=s.id AND l.status='Approved' AND $1::date BETWEEN l.from_date AND l.to_date)`, [t])).rows[0].n;
      if (nm) add('Attendance', { title: `${nm} staff have not marked attendance today`, detail: 'Not on approved leave', link: '#attendance', overdue: false, owner: { name: `Staff (${nm})`, kind: 'role', role: 'Staff' } });
    }

    // interviews: today's, feedback still due, outcome to record
    for (const i of (await q(`SELECT i.id, i.candidate, i.position, i.interviewers, i.feedback, i.created_by, i.scheduled_at, i.duration_min,
      to_char(i.scheduled_at AT TIME ZONE 'Asia/Karachi','HH12:MI AM') tm, (i.scheduled_at AT TIME ZONE 'Asia/Karachi')::date::text d,
      (now() > i.scheduled_at + make_interval(mins => i.duration_min)) ended, floor(extract(epoch from now() - (i.scheduled_at + make_interval(mins => i.duration_min)))/86400)::int age
      FROM interviews i WHERE i.status='scheduled' AND i.scheduled_at < now() + interval '1 day' ORDER BY i.scheduled_at`).catch(() => ({ rows: [] }))).rows) {
      const ppl = (await q('SELECT id, name FROM users WHERE id = ANY($1)', [i.interviewers])).rows, names = ppl.map(p => p.name).join(', ');
      if (!i.ended) { if (i.d === t) add('Interviews', { title: `Interview today at ${i.tm} — ${i.candidate}`, detail: `${i.position || 'Candidate'} · with ${names}`, link: '#interview-' + i.id, owner: ppl.length === 1 ? { id: ppl[0].id, name: ppl[0].name, kind: 'person', role: 'Interviewer' } : { name: names, kind: 'role', role: 'Interview panel' } }); continue; }
      const due = ppl.filter(p => !i.feedback?.[p.id]);
      for (const p of due) add('Interviews', { title: `Interview feedback pending — ${i.candidate}`, detail: `From ${p.name} · interview was ${i.age ? i.age + ' day(s) ago' : 'today'}`, link: '#interview-' + i.id, overdue: i.age >= 2, reminder: true, age: i.age, owner: { id: p.id, name: p.name, kind: 'person', role: 'Interviewer' } });
      if (!due.length) add('Interviews', { title: `Decide interview outcome — ${i.candidate}`, detail: `All feedback in · ${i.position || ''}`, link: '#interview-' + i.id, needs_manager: true, overdue: i.age > 3, age: i.age, owner: HRM });
    }

    // the HR user's own to-dos due today or overdue
    for (const t of (await q(`SELECT t.id, t.title, t.priority, to_char(t.due_date,'DD Mon') d, (t.due_date < (now() AT TIME ZONE 'Asia/Karachi')::date) overdue, c.name creator, t.created_by
      FROM todos t LEFT JOIN users c ON c.id=t.created_by WHERE t.assignee_id=$1 AND t.status <> 'done' AND t.due_date <= (now() AT TIME ZONE 'Asia/Karachi')::date ORDER BY t.due_date`, [u.id]).catch(() => ({ rows: [] }))).rows)
      add('To-dos', { title: `To-do: ${t.title}`, detail: `${t.overdue ? 'Was due ' + t.d : 'Due today'}${t.created_by && t.created_by !== u.id ? ' · from ' + t.creator : ''}`, link: '#todo', overdue: t.overdue, owner: { id: u.id, name: u.name, kind: 'person', role: 'You' } });

    // payroll
    for (const r of (await q(`SELECT id, to_char(month,'YYYY-MM') m, status FROM pay_runs WHERE status IN ('pending','approved') ORDER BY month`)).rows)
      add('Payroll', r.status === 'pending' ? { title: `Payroll ${r.m} waiting for approval`, detail: 'An admin (not the preparer) approves it.', link: '#payroll-' + r.id, needs_manager: true, overdue: false, owner: { name: 'Admin (not the preparer)', kind: 'role', role: 'Admin' } }
        : { title: `Payroll ${r.m} approved — mark salaries paid`, detail: 'After the bank transfer', link: '#payroll-' + r.id, overdue: false, owner: HR });
    const day = +t.slice(8), month = t.slice(0, 7);
    if (day >= 20 && !(await q('SELECT 1 FROM pay_runs WHERE month=$1', [month + '-01'])).rows[0])
      add('Payroll', { title: `Prepare payroll for ${month}`, detail: 'Copy absences from attendance first, then work it out.', link: '#payroll', overdue: day >= 26, reminder: true, owner: HR });

    const order = ['To-dos', 'Onboarding', 'Interviews', 'Probation & confirmation', 'Leave & claims', 'Attendance', 'Payroll'];
    T.sort((a, b) => (b.overdue - a.overdue) || (order.indexOf(a.group) - order.indexOf(b.group)) || ((b.age || 0) - (a.age || 0)));
    return T.map(x => ({ ...x, mine: !x.needs_manager || !mgrOnly }));
  }

  async function tasksFor(u) {
    const t = todayPK(), T = [], W = [];
    const add = (arr, x) => arr.push({ overdue: false, ...x });
    for (const c of (await q(`SELECT c.id, c.status, c.track, to_char(c.probation_end,'YYYY-MM-DD') pend, c.form IS NOT NULL has_form, c.updated_at, s.data->'personal'->>'name' name,
      (SELECT count(*)::int FROM appraisals a WHERE a.case_id=c.id) apps FROM probation_cases c JOIN staff s ON s.id=c.staff_id
      WHERE (c.status='review' AND (c.reviewer_id=$1 OR NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int=$1)) OR (c.status='sign' AND c.signer_id=$1)`, [u.id])).rows) {
      const late = daysBetween(c.pend, t);
      if (c.status === 'sign') add(T, { group: 'Probation & confirmation', title: `Sign confirmation letter — ${c.name}`, detail: `Waiting ${daysSince(c.updated_at) ? daysSince(c.updated_at) + ' day(s)' : 'since today'}`, link: '#case-' + c.id, overdue: daysSince(c.updated_at) > 3 });
      else add(T, { group: 'Probation & confirmation', title: `${c.track === 'trainee' ? (c.has_form ? 'Assignment appraisal' : 'Probation form & assignment appraisal') : 'Probation completion form'} — ${c.name}`,
        detail: `Probation ${late > 0 ? `ended ${late} day(s) ago` : late === 0 ? 'ends today' : `ends in ${-late} day(s)`}`, link: '#case-' + c.id, overdue: late > 0 });
    }
    // interviews you are on the panel for
    for (const i of (await q(`SELECT i.id, i.candidate, i.position, i.round, i.mode, i.venue, i.feedback, to_char(i.scheduled_at AT TIME ZONE 'Asia/Karachi','Dy DD Mon, HH12:MI AM') w,
      (now() > i.scheduled_at + make_interval(mins => i.duration_min)) ended, (now() >= i.scheduled_at) started, floor(extract(epoch from now() - i.scheduled_at)/86400)::int age
      FROM interviews i WHERE i.status='scheduled' AND $1 = ANY(i.interviewers) AND i.scheduled_at < now() + interval '14 days' ORDER BY i.scheduled_at`, [u.id]).catch(() => ({ rows: [] }))).rows) {
      if (i.feedback?.[u.id]) continue;
      if (i.started) add(T, { group: 'Interviews', title: `Give interview feedback — ${i.candidate}`, detail: `${i.position || 'Candidate'} · interviewed ${i.w}`, link: '#interview-' + i.id, overdue: i.ended && i.age >= 2 });
      else add(T, { group: 'Interviews', title: `Interview — ${i.candidate} · ${i.w}`, detail: [i.position, i.round, i.mode === 'In person' ? (i.venue || 'In person') : i.mode].filter(Boolean).join(' · '), link: '#interview-' + i.id });
    }
    // personal to-dos due today or overdue
    for (const t of (await q(`SELECT t.id, t.title, t.priority, to_char(t.due_date,'DD Mon') d, (t.due_date < (now() AT TIME ZONE 'Asia/Karachi')::date) overdue, c.name creator, t.created_by
      FROM todos t LEFT JOIN users c ON c.id=t.created_by WHERE t.assignee_id=$1 AND t.status <> 'done' AND t.due_date <= (now() AT TIME ZONE 'Asia/Karachi')::date ORDER BY t.due_date`, [u.id]).catch(() => ({ rows: [] }))).rows)
      add(T, { group: 'To-dos', title: `To-do: ${t.title}`, detail: `${t.overdue ? 'Was due ' + t.d : 'Due today'}${t.created_by && t.created_by !== u.id ? ' · from ' + t.creator : ''}${t.priority === 'high' ? ' · high priority' : ''}`, link: '#todo', overdue: t.overdue });
    const team = (await q("SELECT id FROM staff WHERE NULLIF(NULLIF(data->>'manager_id',''),'null')::int=$1", [u.id])).rows.map(r => r.id);
    if (team.length) {
      const lv = (await q(`SELECT count(*)::int n, coalesce(max(now()::date - created_at::date),0)::int oldest FROM leave_requests WHERE status='Pending' AND staff_id = ANY($1)`, [team])).rows[0];
      if (lv.n) add(T, { group: 'Team approvals', title: `${lv.n} leave request${lv.n > 1 ? 's' : ''} to approve`, detail: lv.oldest ? `Oldest ${lv.oldest} day(s) old` : 'Sent today', link: '#approvals', overdue: lv.oldest > 2 });
      const cl = (await q(`SELECT count(*)::int n, coalesce(sum(amount),0)::float amt, coalesce(max(now()::date - created_at::date),0)::int oldest FROM reimbursements WHERE status='Submitted' AND staff_id = ANY($1)`, [team])).rows[0];
      if (cl.n) add(T, { group: 'Team approvals', title: `${cl.n} claim${cl.n > 1 ? 's' : ''} to approve`, detail: `Rs ${Math.round(cl.amt).toLocaleString('en-PK')}`, link: '#approvals', overdue: cl.oldest > 3 });
      const ar = (await q(`SELECT count(*)::int n FROM attendance_requests WHERE status='Pending' AND staff_id = ANY($1)`, [team])).rows[0].n;
      if (ar) add(T, { group: 'Team approvals', title: `${ar} attendance correction${ar > 1 ? 's' : ''} to approve`, detail: 'Team members who could not mark attendance', link: '#teamatt', overdue: false });
    }
    if (u.staff_id) {
      const me = (await q('SELECT status, category, data FROM staff WHERE id=$1', [u.staff_id])).rows[0];
      const pf = (await q("SELECT id, updated_at FROM probation_cases WHERE staff_id=$1 AND status='pf'", [u.staff_id])).rows[0];
      if (pf) add(T, { group: 'For you', title: 'Sign your provident fund consent form', detail: 'You have been confirmed. PF starts once you sign.', link: '#pfc-' + pf.id, overdue: daysSince(pf.updated_at) > 7 });
      if (me?.status === 'Draft' && me.data.review?.action === 'return') add(T, { group: 'For you', title: 'Your onboarding form was returned for changes', detail: me.data.review.comment, link: '#my', overdue: true });
      else if (me?.status === 'Draft' && u.role === 'joiner') add(T, { group: 'For you', title: 'Complete and submit your onboarding form', detail: 'The HR Manager approves it and issues your GT code.', link: '#my' });
      if (me?.category === 'ca_trainee' && ['In progress', 'Completed'].includes(me.status) && me.data.doj && !me.data.icap_joining) {
        const ago = daysSince(me.data.doj + 'T00:00:00+05:00'), lim = +((await settings()).development?.articles?.ICAP?.joining_report_days || 15);
        add(T, { group: 'For you', title: 'Report your joining on the ICAP portal', detail: `You joined on ${me.data.doj}. Report it on the ICAP student portal, then record the date here.`, link: '#articles', overdue: ago > lim });
      }
      if (['In progress', 'Completed'].includes(me?.status)) {
        const unread = me.data.exempt === 'true' ? 0 : (await q(`SELECT count(*)::int n FROM study_docs d WHERE d.active AND $1 = ANY(d.audience) AND NOT EXISTS (SELECT 1 FROM study_reads r WHERE r.doc_id=d.id AND r.staff_id=$2)`, [me.category, u.staff_id])).rows[0].n;
        if (unread) add(T, { group: 'For you', title: `${unread} study pack item${unread > 1 ? 's' : ''} to read`, detail: 'Guides and policies from HR', link: '#study' });
        const S = await settings(), A = S.attendance || {};
        const wk = (S.weekend || [0, 6]).includes(new Date(t + 'T00:00:00Z').getUTCDay()), hol = (await q('SELECT 1 FROM holidays WHERE date=$1', [t])).rows[0];
        const onLeave = (await q("SELECT 1 FROM leave_requests WHERE staff_id=$1 AND status='Approved' AND $2::date BETWEEN from_date AND to_date", [u.staff_id, t])).rows[0];
        const marked = (await q('SELECT 1 FROM attendance WHERE staff_id=$1 AND date=$2', [u.staff_id, t])).rows[0];
        if (me.data.exempt !== 'true' && !wk && !hol && !onLeave && !marked && nowTimePK() >= (A.start_time || '09:00')) add(T, { group: 'For you', title: 'Mark your attendance for today', detail: 'Check in from the office or your client site', link: '#attend', overdue: nowTimePK() > '10:30' });
      }
      // waiting on others
      for (const r of (await q(`SELECT lr.id, lt.name, to_char(lr.from_date,'YYYY-MM-DD') f, lr.created_at, mu.name mname FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id JOIN staff s ON s.id=lr.staff_id
        LEFT JOIN users mu ON mu.id=NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int WHERE lr.staff_id=$1 AND lr.status='Pending'`, [u.staff_id])).rows)
        add(W, { title: `${r.name} from ${r.f}`, detail: `With ${r.mname || 'HR'} for ${daysSince(r.created_at) ? daysSince(r.created_at) + ' day(s)' : 'less than a day'}`, link: '#myleave', with: r.mname || 'HR' });
      for (const r of (await q(`SELECT rb.category, rb.amount::float amount, rb.status, rb.created_at, mu.name mname FROM reimbursements rb JOIN staff s ON s.id=rb.staff_id
        LEFT JOIN users mu ON mu.id=NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int WHERE rb.staff_id=$1 AND rb.status IN ('Submitted','Manager approved','Approved')`, [u.staff_id])).rows)
        add(W, { title: `Claim: ${r.category} · Rs ${Math.round(r.amount).toLocaleString('en-PK')}`, detail: r.status === 'Approved' ? 'Approved — paid with the next payroll' : `With ${r.status === 'Submitted' ? (r.mname || 'HR') : 'HR / Finance'}`, link: '#myclaims', with: r.status === 'Approved' ? 'Payroll' : r.status === 'Submitted' ? (r.mname || 'HR') : 'HR / Finance' });
      for (const r of (await q(`SELECT to_char(date,'YYYY-MM-DD') d FROM attendance_requests WHERE staff_id=$1 AND status='Pending'`, [u.staff_id])).rows)
        add(W, { title: `Attendance correction for ${r.d}`, detail: 'With your manager / HR', link: '#attend', with: 'Manager / HR' });
      const pc = (await q(`SELECT c.status, ru.name r, su.name sname FROM probation_cases c LEFT JOIN users ru ON ru.id=c.reviewer_id LEFT JOIN users su ON su.id=c.signer_id WHERE c.staff_id=$1 AND c.status IN ('review','hr','sign','registration')`, [u.staff_id])).rows[0];
      if (pc) add(W, { title: 'Your probation review', detail: pc.status === 'review' ? `With ${pc.r || 'your reporting head'}` : pc.status === 'hr' ? 'With the HR Manager' : pc.status === 'sign' ? `Letter with ${pc.sname || 'the partner'} to sign` : 'Registration in progress with HR', link: '#home', with: pc.status === 'review' ? pc.r : pc.status === 'sign' ? pc.sname : 'HR' });
      if (me?.status === 'Submitted') add(W, { title: 'Your onboarding form', detail: 'With the HR Manager for approval', link: '#my', with: 'HR Manager' });
    }
    // exits: clearance items for the reporting head; your own exit
    for (const e of (await q(`SELECT e.id, to_char(e.lwd,'YYYY-MM-DD') lwd, e.clearance, s.data->'personal'->>'name' name FROM exits e JOIN staff s ON s.id=e.staff_id
      WHERE e.status='clearance' AND NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int=$1`, [u.id])).rows) {
      const n = ['handover', 'client_files'].filter(k => !e.clearance?.[k]?.done).length;
      if (n) add(T, { group: 'Team approvals', title: `Exit clearance: confirm handover — ${e.name}`, detail: `${n} item${n > 1 ? 's' : ''} · last day ${e.lwd}`, link: '#exitclear-' + e.id, overdue: e.lwd < t });
    }
    // increment recommendations for a partner's group
    const ic = (await q(`SELECT count(*)::int n, to_char(min(c.recommend_by),'YYYY-MM-DD') due, min(c.year) yr FROM inc_proposals p JOIN inc_cycles c ON c.id=p.cycle_id AND c.status='open' JOIN staff s ON s.id=p.staff_id
      WHERE p.status='draft' AND NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int IN (SELECT id FROM partners WHERE signatory_user_id=$1)`, [u.id])).rows[0];
    if (ic.n) add(T, { group: 'Team approvals', title: `Recommend July ${ic.yr} increments for ${ic.n} people`, detail: `Due ${ic.due}`, link: '#increments', overdue: ic.due < t });
    // timesheets to approve (reporting head or partner)
    const tsn = (await q(`SELECT count(*)::int n FROM timesheet_weeks w JOIN staff s ON s.id=w.staff_id WHERE w.status='submitted' AND (NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int=$1
      OR NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int IN (SELECT id FROM partners WHERE signatory_user_id=$1))`, [u.id])).rows[0].n;
    if (tsn) add(T, { group: 'Team approvals', title: `${tsn} timesheet${tsn > 1 ? 's' : ''} to approve`, detail: 'Weekly hours from your team', link: '#tsapprove', overdue: false });
    if (u.staff_id) {
      const st = (await q("SELECT status, category, data FROM staff WHERE id=$1", [u.staff_id])).rows[0];
      if (st && ['Completed', 'In progress'].includes(st.status) && st.data.exempt !== 'true') {
        const lastMon = (await q("SELECT to_char(date_trunc('week', $1::date - 7),'YYYY-MM-DD') d", [t])).rows[0].d;
        const w = (await q('SELECT status, comment FROM timesheet_weeks WHERE staff_id=$1 AND week_start=$2', [u.staff_id, lastMon])).rows[0];
        if (!w || ['draft', 'returned'].includes(w.status)) add(T, { group: 'For you', title: w?.status === 'returned' ? 'Your timesheet was returned for changes' : 'Submit last week\'s timesheet', detail: w?.comment || `Week starting ${lastMon}`, link: '#timesheet-' + lastMon, overdue: true });
      }
      const ex = (await q("SELECT e.id, e.status, ru.name FROM exits e LEFT JOIN users ru ON false WHERE e.staff_id=$1 AND e.status IN ('requested','clearance','settlement')", [u.staff_id])).rows[0];
      if (ex) add(W, { title: 'Your exit', detail: ex.status === 'requested' ? 'With the HR Manager to accept' : ex.status === 'clearance' ? 'Clearance in progress' : 'Final settlement with HR', link: '#exit', with: ex.status === 'clearance' ? 'HR / reporting head' : 'HR' });
    }
    const an = (await q(`SELECT count(*)::int n FROM announcements a WHERE a.starts_on <= $1::date AND (a.ends_on IS NULL OR a.ends_on >= $1::date)
      AND NOT EXISTS (SELECT 1 FROM ann_reads r WHERE r.ann_id=a.id AND r.user_id=$2) AND a.created_at > now() - interval '30 days'
      AND (cardinality(a.partner_ids)=0 OR (SELECT NULLIF(NULLIF(data->>'partner_id',''),'null')::int FROM staff WHERE id=$3) = ANY(a.partner_ids) OR a.partner_ids && (SELECT coalesce(array_agg(id),'{}') FROM partners WHERE signatory_user_id=$2))
      AND (cardinality(a.categories)=0 OR (SELECT category FROM staff WHERE id=$3) = ANY(a.categories))`, [t, u.id, u.staff_id || 0])).rows[0].n;
    if (an) add(T, { group: 'For you', title: `${an} new announcement${an > 1 ? 's' : ''}`, detail: 'Notices from HR', link: '#news' });
    return { tasks: T.sort((a, b) => b.overdue - a.overdue), waiting: W };
  }
  const notices = async uid => (await q(`SELECT id, title, body, link, created_at, read_at FROM notices WHERE user_id=$1 AND (read_at IS NULL OR created_at > now() - interval '3 days') ORDER BY created_at DESC LIMIT 20`, [uid]).catch(() => ({ rows: [] }))).rows;
  app.get('/api/tasks/mine', auth(), wrap(async (req, res) => res.json({ ...(await tasksFor(req.user)), notices: await notices(req.user.id) })));
  app.get('/api/tasks/user/:id', auth('hr'), wrap(async (req, res) => {
    const u = (await q('SELECT * FROM users WHERE id=$1', [req.params.id])).rows[0];
    if (!u) return res.json({ tasks: [], waiting: [] });
    res.json(await tasksFor(u));
  }));
  app.get('/api/tasks', auth('hr'), wrap(async (req, res) => {
    const tasks = await compute(req.user);
    const seen = (await q('SELECT notif_seen_at FROM users WHERE id=$1', [req.user.id])).rows[0]?.notif_seen_at;
    const activity = (await q(`SELECT a.at, a.user_name, a.entity, a.entity_id, a.action, a.detail FROM audit_log a
      WHERE a.at > now() - interval '30 days' AND a.action = ANY($1) AND (a.user_id IS NULL OR a.user_id<>$2) ORDER BY a.at DESC LIMIT 60`, [EVENTS, req.user.id])).rows
      .filter(a => !(a.action === 'record updated'))
      .map(a => ({ ...a, new: !seen || new Date(a.at) > new Date(seen) }));
    res.json({ tasks, activity, notices: await notices(req.user.id), counts: { tasks: tasks.length, overdue: tasks.filter(x => x.overdue).length, mine: tasks.filter(x => x.mine).length, new_activity: activity.filter(a => a.new).length } });
  }));
  app.get('/api/tasks/count', auth('hr'), wrap(async (req, res) => {
    const tasks = await compute(req.user);
    const seen = (await q('SELECT notif_seen_at FROM users WHERE id=$1', [req.user.id])).rows[0]?.notif_seen_at;
    const fresh = (await q(`SELECT count(*)::int n FROM audit_log WHERE at > coalesce($1, now() - interval '30 days') AND action = ANY($2) AND action<>'record updated' AND (user_id IS NULL OR user_id<>$3)`, [seen, EVENTS, req.user.id])).rows[0].n;
    const nu = (await q('SELECT count(*)::int n FROM notices WHERE user_id=$1 AND read_at IS NULL', [req.user.id]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n;
    res.json({ tasks: tasks.length, overdue: tasks.filter(x => x.overdue).length, new_activity: fresh, notices: nu });
  }));
  app.post('/api/tasks/seen', auth('hr'), wrap(async (req, res) => { await q('UPDATE users SET notif_seen_at=now() WHERE id=$1', [req.user.id]); res.json({ ok: 1 }); }));

  return { compute, tasksFor, async init() { await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS notif_seen_at TIMESTAMPTZ'); } };
};
