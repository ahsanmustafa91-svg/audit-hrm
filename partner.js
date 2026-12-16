/* Partner dashboard: a partner (the login set as a partner group's partner in Settings › Organisation)
   sees only the trainees and employees of their own partner group, split by sub-section.
   HR can open any partner group's dashboard. Nothing outside the group is returned. */
const STATUS = { review: 'With reporting head', hr: 'HR Manager review', sign: 'Partner to sign letter', pf: 'Employee to sign PF consent', registration: 'Registration in progress', done: 'Completed', closed: 'Not confirmed' };

module.exports = (app, { q, auth, wrap, bad, settings, isHR }) => {
  const partnerOf = async u => (await q('SELECT id, name, head_name FROM partners WHERE signatory_user_id=$1 AND active ORDER BY sort_order, name', [u.id])).rows;
  const todayPK = async () => (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD') d")).rows[0].d;
  const PID = "NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int";

  // which partner groups may this user see (optionally narrowed to one)
  async function scope(u, want) {
    let groups = isHR(u) ? (await q('SELECT id, name, head_name FROM partners WHERE active ORDER BY sort_order, name')).rows : await partnerOf(u);
    if (want) groups = groups.filter(g => g.id === +want);
    return groups;
  }

  app.get('/api/partner/mine', auth(), wrap(async (req, res) => res.json(await partnerOf(req.user))));

  app.get('/api/partner/dashboard', auth(), wrap(async (req, res) => {
    const u = req.user, all = await scope(u);
    if (!all.length) return bad(res, isHR(u) ? 'No partner groups are set up yet' : 'You are not set up as the partner of a group. Ask HR to set it in Settings › Organisation.', 403);
    // HR picks a group; a partner of several groups sees them all unless they pick one
    const groups = req.query.partner ? all.filter(g => g.id === +req.query.partner) : isHR(u) ? all.slice(0, 1) : all;
    if (!groups.length) return bad(res, 'Not allowed', 403);
    const pids = groups.map(g => g.id), t = await todayPK();

    const staff = (await q(`SELECT s.id, s.code, s.category, s.status, s.data->'personal'->>'name' name, s.data->>'designation' designation, s.data->>'doj' doj,
        ${PID} partner_id, coalesce(sb.name, nullif(split_part(s.data->>'section',' › ',2),''), 'Unassigned') sub, mu.name manager,
        (SELECT f.id FROM files f WHERE f.staff_id=s.id AND f.kind='photo' ORDER BY f.id LIMIT 1) photo,
        to_char(a.in_at AT TIME ZONE 'Asia/Karachi','HH24:MI') in_time, to_char(a.out_at AT TIME ZONE 'Asia/Karachi','HH24:MI') out_time, a.late, li.name in_place,
        (SELECT lt.name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id WHERE lr.staff_id=s.id AND lr.status='Approved' AND $2::date BETWEEN lr.from_date AND lr.to_date LIMIT 1) on_leave,
        (SELECT c.name FROM deployments d JOIN clients c ON c.id=d.client_id WHERE d.staff_id=s.id AND $2::date BETWEEN d.from_date AND d.to_date ORDER BY d.id DESC LIMIT 1) client,
        pc.id case_id, pc.status case_status, to_char(pc.probation_end,'YYYY-MM-DD') probation_end
      FROM staff s LEFT JOIN subsections sb ON sb.id = NULLIF(NULLIF(s.data->>'subsection_id',''),'null')::int
      LEFT JOIN users mu ON mu.id = NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int
      LEFT JOIN attendance a ON a.staff_id=s.id AND a.date=$2::date LEFT JOIN locations li ON li.id=a.in_loc_id
      LEFT JOIN LATERAL (SELECT * FROM probation_cases c WHERE c.staff_id=s.id ORDER BY c.status IN ('done','closed'), c.id DESC LIMIT 1) pc ON true
      WHERE ${PID} = ANY($1) AND s.status <> 'Left' AND coalesce(s.data->>'exempt','')<>'true' ORDER BY sub, s.code NULLS LAST, name`, [pids, t])).rows
      .map(r => ({ ...r, case_label: r.case_status ? STATUS[r.case_status] : null, trainee: r.category !== 'employee' }));
    const ids = staff.map(s => s.id);
    const S = await settings(), wkend = (S.weekend || [0, 6]).includes(new Date(t + 'T00:00:00Z').getUTCDay());
    const holiday = (await q('SELECT name FROM holidays WHERE date=$1', [t])).rows[0]?.name || null;

    const attRate = (await q(`WITH m AS (SELECT generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month')::date m)
      SELECT to_char(m.m,'Mon') label, to_char(m.m,'YYYY-MM') AS month,
        (SELECT count(*) FROM attendance a WHERE date_trunc('month', a.date)=m.m AND a.staff_id = ANY($1))::int marked,
        (SELECT count(DISTINCT a.date) FROM attendance a WHERE date_trunc('month', a.date)=m.m)::int days FROM m ORDER BY m.m`, [ids])).rows
      .map(r => ({ ...r, rate: r.days && ids.length ? Math.min(100, Math.round(r.marked / (r.days * ids.length) * 100)) : 0 }));

    const leave = (await q(`SELECT lr.id, s.id staff_id, s.data->'personal'->>'name' name, lt.name type, to_char(lr.from_date,'DD Mon') f, to_char(lr.to_date,'DD Mon') t, lr.days, lr.status,
        coalesce(mu.name,'HR') with_name FROM leave_requests lr JOIN staff s ON s.id=lr.staff_id JOIN leave_types lt ON lt.id=lr.type_id
        LEFT JOIN users mu ON mu.id = NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int
      WHERE lr.staff_id = ANY($1) AND (lr.status='Pending' OR (lr.status='Approved' AND lr.to_date >= $2::date AND lr.from_date <= $2::date + 14)) ORDER BY lr.from_date LIMIT 12`, [ids, t])).rows;
    const claims = (await q(`SELECT count(*)::int n, coalesce(sum(amount),0)::float amt FROM reimbursements WHERE staff_id = ANY($1) AND status IN ('Submitted','Manager approved')`, [ids])).rows[0];
    const toSign = (await q(`SELECT c.id, s.data->'personal'->>'name' name, c.updated_at FROM probation_cases c JOIN staff s ON s.id=c.staff_id WHERE c.status='sign' AND c.signer_id=$1`, [u.id])).rows;
    const clients = (await q(`SELECT c.id, c.name, count(DISTINCT d.staff_id)::int n, string_agg(DISTINCT s.data->'personal'->>'name', ', ') people
      FROM deployments d JOIN clients c ON c.id=d.client_id JOIN staff s ON s.id=d.staff_id WHERE d.staff_id = ANY($1) AND $2::date BETWEEN d.from_date AND d.to_date GROUP BY c.id ORDER BY n DESC`, [ids, t])).rows;
    const subs = (await q('SELECT partner_id, name FROM subsections WHERE partner_id = ANY($1) AND active ORDER BY name', [pids])).rows;

    res.json({ groups, all: all.map(g => ({ id: g.id, name: g.name })), subs, today: t, non_working: holiday || (wkend ? 'Weekend' : null), staff, attRate, leave, claims, toSign, clients });
  }));

  return { partnerOf };
};
