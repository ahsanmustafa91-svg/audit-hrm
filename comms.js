/* Announcements board, team calendar, staff ID card (QR → public verification page) and phone (web push)
   notifications for the installed app: check-in reminders and new pending tasks. Still no emails. */
const webpush = require('web-push');
const QR = require('qrcode');
const crypto = require('crypto');
const CATS = ['Notice', 'Holiday', 'Policy', 'Event', 'Urgent'];

module.exports = (app, { q, auth, wrap, bad, log, settings, isHR, secret, tasks }) => {
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS announcements(id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, category TEXT DEFAULT 'Notice', partner_ids INT[] DEFAULT '{}',
  categories TEXT[] DEFAULT '{}', pinned BOOLEAN DEFAULT false, starts_on DATE DEFAULT current_date, ends_on DATE, created_by INT, created_name TEXT, created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS demo BOOLEAN DEFAULT false;
CREATE TABLE IF NOT EXISTS ann_reads(ann_id INT REFERENCES announcements(id) ON DELETE CASCADE, user_id INT, read_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(ann_id, user_id));
CREATE TABLE IF NOT EXISTS push_subs(id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, endpoint TEXT UNIQUE NOT NULL, keys JSONB NOT NULL, ua TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS push_log(user_id INT NOT NULL, key TEXT NOT NULL, sent_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(user_id, key));`;
  const today = async () => (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD') d")).rows[0].d;
  const nowPK = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hour12: false });
  const PID = "NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int", MID = "NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int";

  /* ---------- announcements ---------- */
  async function audienceOf(u) {
    if (!u.staff_id) return { partner: null, category: null };
    const s = (await q(`SELECT category, ${PID.replace(/s\./g, '')} partner_id FROM staff WHERE id=$1`, [u.staff_id])).rows[0] || {};
    return { partner: s.partner_id || null, category: s.category || null };
  }
  const visibleQ = `SELECT a.*, to_char(a.starts_on,'YYYY-MM-DD') starts_on, to_char(a.ends_on,'YYYY-MM-DD') ends_on, (r.user_id IS NOT NULL) read FROM announcements a
    LEFT JOIN ann_reads r ON r.ann_id=a.id AND r.user_id=$1 WHERE a.starts_on <= $2::date AND (a.ends_on IS NULL OR a.ends_on >= $2::date)
    AND ($5 OR ((cardinality(a.partner_ids)=0 OR $3::int = ANY(a.partner_ids) OR a.partner_ids && (SELECT coalesce(array_agg(id),'{}') FROM partners WHERE signatory_user_id=$1))
      AND (cardinality(a.categories)=0 OR $4::text = ANY(a.categories))))
    ORDER BY a.pinned DESC, a.starts_on DESC, a.id DESC`;
  async function visible(u) { const A = await audienceOf(u); return (await q(visibleQ, [u.id, await today(), A.partner, A.category, isHR(u)])).rows; }
  app.get('/api/announcements', auth(), wrap(async (req, res) => {
    if (req.query.all && isHR(req.user)) return res.json((await q(`SELECT a.*, to_char(a.starts_on,'YYYY-MM-DD') starts_on, to_char(a.ends_on,'YYYY-MM-DD') ends_on,
      (SELECT count(*)::int FROM ann_reads r WHERE r.ann_id=a.id) reads FROM announcements a ORDER BY a.created_at DESC LIMIT 200`)).rows);
    res.json(await visible(req.user));
  }));
  app.post('/api/announcements', auth('hr'), wrap(async (req, res) => {
    const b = req.body || {};
    if (!String(b.title || '').trim() || !String(b.body || '').trim()) return bad(res, 'Give a title and the message');
    const v = [b.title.trim().slice(0, 140), b.body.trim().slice(0, 5000), CATS.includes(b.category) ? b.category : 'Notice', (b.partner_ids || []).map(Number).filter(Boolean),
      (b.categories || []).filter(c => ['employee', 'ca_trainee', 'acca'].includes(c)), !!b.pinned, b.starts_on || await today(), b.ends_on || null];
    const r = b.id ? (await q('UPDATE announcements SET title=$1, body=$2, category=$3, partner_ids=$4, categories=$5, pinned=$6, starts_on=$7, ends_on=$8 WHERE id=$9 RETURNING id', [...v, b.id])).rows[0]
      : (await q('INSERT INTO announcements(title, body, category, partner_ids, categories, pinned, starts_on, ends_on, created_by, created_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id', [...v, req.user.id, req.user.name])).rows[0];
    await log(req.user, 'announcement', r.id, b.id ? 'announcement edited' : 'announcement posted', v[0]);
    if (!b.id && b.notify !== false && v[6] <= await today()) notifyAnnouncement(r.id).catch(e => console.error('push', e.message));
    res.json(r);
  }));
  app.delete('/api/announcements/:id', auth('hr'), wrap(async (req, res) => { await q('DELETE FROM announcements WHERE id=$1', [req.params.id]); res.json({ ok: 1 }); }));
  app.post('/api/announcements/:id/read', auth(), wrap(async (req, res) => { await q('INSERT INTO ann_reads(ann_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [req.params.id, req.user.id]); res.json({ ok: 1 }); }));

  /* ---------- team calendar ---------- */
  app.get('/api/calendar', auth(), wrap(async (req, res) => {
    const u = req.user, m = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : (await today()).slice(0, 7);
    const from = m + '-01', to = (await q("SELECT (($1::date + interval '1 month') - interval '1 day')::date::text d", [from])).rows[0].d;
    // scope: HR everyone (optionally one partner group); partner: own groups; others: their own sub-section and team
    let scope, args = [from, to];
    const part = req.query.partner ? +req.query.partner : null;
    if (isHR(u)) scope = part ? `${PID} = ${part}` : 'true';
    else {
      const me = u.staff_id ? (await q("SELECT data->>'section' sec FROM staff WHERE id=$1", [u.staff_id])).rows[0] : null;
      args.push(u.id, u.staff_id || 0, me?.sec || '-');
      scope = `(s.id=$4 OR ${MID}=$3 OR ${PID} IN (SELECT id FROM partners WHERE signatory_user_id=$3) OR s.data->>'section' = $5)${part ? ` AND ${PID} = ${part}` : ''}`;
    }
    const ev = [];
    for (const h of (await q("SELECT to_char(date,'YYYY-MM-DD') d, name FROM holidays WHERE date BETWEEN $1 AND $2", [from, to])).rows) ev.push({ type: 'holiday', from: h.d, to: h.d, title: h.name });
    for (const r of (await q(`SELECT s.id sid, s.data->'personal'->>'name' name, lt.name type, lr.status, to_char(greatest(lr.from_date,$1::date),'YYYY-MM-DD') f, to_char(least(lr.to_date,$2::date),'YYYY-MM-DD') t
      FROM leave_requests lr JOIN staff s ON s.id=lr.staff_id JOIN leave_types lt ON lt.id=lr.type_id WHERE lr.status IN ('Approved','Pending') AND lr.to_date >= $1 AND lr.from_date <= $2 AND ${scope}`, args)).rows)
      ev.push({ type: 'leave', from: r.f, to: r.t, title: `${r.name} — ${r.type}`, person: r.name, staff_id: r.sid, status: r.status });
    for (const r of (await q(`SELECT s.id sid, s.data->'personal'->>'name' name, c.name client, to_char(greatest(d.from_date,$1::date),'YYYY-MM-DD') f, to_char(least(d.to_date,$2::date),'YYYY-MM-DD') t
      FROM deployments d JOIN staff s ON s.id=d.staff_id JOIN clients c ON c.id=d.client_id WHERE d.to_date >= $1 AND d.from_date <= $2 AND s.status<>'Left' AND ${scope}`, args)).rows)
      ev.push({ type: 'client', from: r.f, to: r.t, title: `${r.name} @ ${r.client}`, person: r.name, staff_id: r.sid, client: r.client });
    for (const r of (await q(`SELECT s.id sid, s.data->'personal'->>'name' name, to_char(c.probation_end,'YYYY-MM-DD') d FROM probation_cases c JOIN staff s ON s.id=c.staff_id
      WHERE c.probation_end BETWEEN $1 AND $2 AND c.status NOT IN ('done','closed') AND ${scope}`, args)).rows) ev.push({ type: 'probation', from: r.d, to: r.d, title: `${r.name} — probation ends`, person: r.name, staff_id: r.sid });
    for (const r of (await q(`SELECT s.id sid, s.data->'personal'->>'name' name, to_char(a.end_date,'YYYY-MM-DD') d FROM articles a JOIN staff s ON s.id=a.staff_id WHERE a.end_date BETWEEN $1 AND $2 AND ${scope}`, args)).rows)
      ev.push({ type: 'articles', from: r.d, to: r.d, title: `${r.name} — training contract ends`, person: r.name, staff_id: r.sid });
    for (const r of (await q(`SELECT s.id sid, s.data->'personal'->>'name' name, substr(s.data->'personal'->>'dob',6,5) md FROM staff s WHERE s.status<>'Left' AND s.data->'personal'->>'dob' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      AND $1::date <= $2::date AND substr(s.data->'personal'->>'dob',6,2) = $${args.length + 1} AND ${scope}`, [...args, m.slice(5)])).rows)
      ev.push({ type: 'birthday', from: `${m.slice(0, 4)}-${r.md}`, to: `${m.slice(0, 4)}-${r.md}`, title: `${r.name} — birthday`, person: r.name, staff_id: r.sid });
    res.json({ month: m, from, to, events: ev, weekend: (await settings()).weekend || [0, 6] });
  }));

  /* ---------- ID card + public verification ---------- */
  const sign = id => crypto.createHmac('sha256', secret).update('idcard:' + id).digest('base64url').slice(0, 16);
  const token = id => `${id}.${sign(id)}`;
  app.get('/api/idcard/:sid', auth(), wrap(async (req, res) => {
    const sid = +req.params.sid, u = req.user;
    if (!(isHR(u) || u.staff_id === sid)) return bad(res, 'Not allowed', 403);
    const s = (await q(`SELECT s.id, s.code, s.category, s.status, s.data FROM staff s WHERE s.id=$1`, [sid])).rows[0]; if (!s) return bad(res, 'Not found', 404);
    const photo = (await q("SELECT id FROM files WHERE staff_id=$1 AND kind='photo' ORDER BY id DESC LIMIT 1", [sid])).rows[0]?.id || null;
    const url = `${req.protocol}://${req.get('host')}/verify/${token(sid)}`;
    const qr = await QR.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#1E1A24', light: '#0000' } });
    const S = await settings();
    res.json({ id: s.id, code: s.code, category: s.category, status: s.status, name: s.data.personal?.name, designation: s.data.designation, section: s.data.section, doj: s.data.doj,
      cnic: s.data.personal?.cnic, emergency: s.data.nok?.mobile, photo, qr, url, firm: S.firmName, address: S.firmAddress || '' });
  }));
  app.get('/verify/:token', wrap(async (req, res) => {
    const [id, sig] = String(req.params.token).split('.');
    const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const valid = /^\d+$/.test(id) && sig && crypto.timingSafeEqual(Buffer.from(sign(+id)), Buffer.from(sig.padEnd(16).slice(0, 16)));
    const s = valid ? (await q('SELECT code, status, data FROM staff WHERE id=$1', [id])).rows[0] : null;
    const S = await settings(), active = s && s.status !== 'Left';
    res.set('Content-Type', 'text/html; charset=utf-8').send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Staff verification</title>
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#F5F3EE;display:grid;place-items:center;min-height:100vh;color:#1E1A24}.c{background:#fff;border-radius:22px;padding:28px;max-width:360px;width:90%;box-shadow:0 10px 30px -12px #0003;text-align:center}
.b{display:inline-block;padding:4px 12px;border-radius:99px;font-weight:700;font-size:13px}.ok{background:#E3F3E8;color:#2E8B57}.no{background:#FCE7E4;color:#C0392B}h1{font-size:22px;margin:12px 0 2px}p{margin:4px 0;color:#77717F}</style></head>
<body><div class="c"><b style="color:#4F2D7F">${esc(S.firmName || 'Audit Firm')}</b>${s ? `<h1>${esc(s.data.personal?.name)}</h1><p>${esc(s.data.designation || '')}</p><p><b>${esc(s.code || '')}</b> · ${esc(s.data.section || '')}</p>
<p style="margin-top:14px"><span class="b ${active ? 'ok' : 'no'}">${active ? '✓ Current staff member' : 'No longer with the firm'}</span></p>` : '<h1>Card not recognised</h1><p><span class="b no">Not valid</span></p>'}
<p style="font-size:12px;margin-top:16px">Checked ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })}</p></div></body></html>`);
  }));

  /* ---------- phone notifications (web push) ---------- */
  let ready = false;
  async function vapid() {
    const s = await settings();
    let v = s.vapid;
    if (!v) { v = webpush.generateVAPIDKeys(); await q("INSERT INTO settings(key,value) VALUES('vapid',$1) ON CONFLICT(key) DO NOTHING", [JSON.stringify(v)]); v = (await settings()).vapid; }
    webpush.setVapidDetails('mailto:' + (process.env.ADMIN_EMAIL || 'hr@example.com'), v.publicKey, v.privateKey); ready = true; return v;
  }
  async function sendTo(userId, payload) {
    if (!ready) await vapid();
    const subs = (await q('SELECT * FROM push_subs WHERE user_id=$1', [userId])).rows;
    for (const s of subs) {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload), { TTL: 3600 }); }
      catch (e) { if ([404, 410].includes(e.statusCode)) await q('DELETE FROM push_subs WHERE id=$1', [s.id]); }
    }
    return subs.length;
  }
  const once = async (userId, key) => !!(await q('INSERT INTO push_log(user_id,key) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING 1', [userId, key])).rows[0];
  async function notifyAnnouncement(id) {
    const a = (await q('SELECT * FROM announcements WHERE id=$1', [id])).rows[0]; if (!a) return;
    for (const u of (await q('SELECT DISTINCT u.* FROM users u JOIN push_subs p ON p.user_id=u.id WHERE u.active')).rows) {
      const vis = await visible(u); if (!vis.some(x => x.id === id)) continue;
      if (await once(u.id, 'ann:' + id)) await sendTo(u.id, { title: (a.category === 'Urgent' ? '⚠ ' : '📢 ') + a.title, body: a.body.slice(0, 140), url: '/#home', tag: 'ann' + id });
    }
  }
  app.get('/api/push/key', auth(), wrap(async (req, res) => res.json({ key: (await vapid()).publicKey, subscribed: !!(await q('SELECT 1 FROM push_subs WHERE user_id=$1 LIMIT 1', [req.user.id])).rows[0] })));
  app.post('/api/push/subscribe', auth(), wrap(async (req, res) => {
    const s = req.body || {}; if (!s.endpoint || !s.keys?.p256dh || !s.keys?.auth) return bad(res, 'Bad subscription');
    await q('INSERT INTO push_subs(user_id, endpoint, keys, ua) VALUES($1,$2,$3,$4) ON CONFLICT(endpoint) DO UPDATE SET user_id=$1, keys=$3', [req.user.id, s.endpoint, JSON.stringify(s.keys), String(req.get('user-agent') || '').slice(0, 200)]);
    res.json({ ok: 1 });
  }));
  app.post('/api/push/unsubscribe', auth(), wrap(async (req, res) => { await q('DELETE FROM push_subs WHERE user_id=$1 AND ($2::text IS NULL OR endpoint=$2)', [req.user.id, req.body?.endpoint || null]); res.json({ ok: 1 }); }));
  app.post('/api/push/test', auth(), wrap(async (req, res) => { const n = await sendTo(req.user.id, { title: 'Notifications are on', body: 'You will get check-in reminders and new tasks here.', url: '/' }); res.json({ sent: n }); }));

  // every 5 minutes: check-in reminders and new tasks, once each
  async function sweep() {
    const users = (await q('SELECT DISTINCT u.* FROM users u JOIN push_subs p ON p.user_id=u.id WHERE u.active')).rows; if (!users.length) return;
    const S = await settings(), A = S.attendance || {}, t = await today(), hm = nowPK();
    const wk = (S.weekend || [0, 6]).includes(new Date(t + 'T00:00:00Z').getUTCDay()), hol = (await q('SELECT 1 FROM holidays WHERE date=$1', [t])).rows[0];
    const [h0, m0] = String(A.start_time || '09:00').split(':').map(Number), due = `${String(h0).padStart(2, '0')}:${String(m0 + 5).padStart(2, '0')}`.replace(/:(\d{2})$/, (x, mm) => +mm >= 60 ? `:${String(+mm - 60).padStart(2, '0')}` : x);
    for (const u of users) {
      try {
        if (u.staff_id && !wk && !hol && hm >= due && hm < '11:00') {
          const st = (await q("SELECT status FROM staff WHERE id=$1", [u.staff_id])).rows[0];
          const marked = (await q('SELECT 1 FROM attendance WHERE staff_id=$1 AND date=$2', [u.staff_id, t])).rows[0];
          const onLeave = (await q("SELECT 1 FROM leave_requests WHERE staff_id=$1 AND status='Approved' AND $2::date BETWEEN from_date AND to_date", [u.staff_id, t])).rows[0];
          if (st && ['Completed', 'In progress'].includes(st.status) && !marked && !onLeave && await once(u.id, 'checkin:' + t))
            await sendTo(u.id, { title: 'Check-in reminder', body: `Office started at ${A.start_time || '09:00'}. Mark your attendance from the office or your client site.`, url: '/#attend', tag: 'checkin' });
        }
        const list = isHR(u) ? (await tasks.compute(u)).filter(x => x.mine) : (await tasks.tasksFor(u)).tasks;
        for (const tk of list) {
          if (/Mark your attendance|have not marked attendance|^Interview|^Give interview feedback|^Decide interview outcome/.test(tk.title)) continue;
          const key = 'task:' + crypto.createHash('sha1').update(tk.title).digest('hex').slice(0, 20);
          if (await once(u.id, key)) await sendTo(u.id, { title: tk.overdue ? 'Overdue: ' + tk.title : tk.title, body: tk.detail || 'Open the app to act on it.', url: (isHR(u) ? '/admin' : '/') + (tk.link || ''), tag: key });
        }
      } catch (e) { console.error('push sweep', u.id, e.message); }
    }
    await q("DELETE FROM push_log WHERE sent_at < now() - interval '21 days'");
  }
  // don't send a burst of old tasks the moment someone subscribes: mark what exists now as already notified
  app.post('/api/push/baseline', auth(), wrap(async (req, res) => {
    const u = req.user, list = isHR(u) ? (await tasks.compute(u)).filter(x => x.mine) : (await tasks.tasksFor(u)).tasks;
    for (const tk of list) await once(u.id, 'task:' + crypto.createHash('sha1').update(tk.title).digest('hex').slice(0, 20));
    res.json({ ok: 1 });
  }));
  return { SCHEMA, visible, sendTo, async init() { await q(SCHEMA); await vapid().catch(e => console.error('vapid', e.message)); setInterval(() => sweep().catch(e => console.error('push sweep', e.message)), 5 * 60e3); } };
};
