/* Interviews: the HR Manager (or Admin) schedules an interview with any user as interviewer. Each interviewer gets an
   in-app notification and a pending task straight away, and reminder notifications at the times HR chose before the
   interview (e.g. 1 day and 1 hour before). After the interview each interviewer is asked for feedback; once it is in,
   the HR Manager records the outcome. No emails: in-app notifications (bell) plus phone notifications when switched on. */
const TZ = 'Asia/Karachi';
const MODES = ['In person', 'Online', 'Phone'];
const CATS = ['CA Trainee', 'ACCA Trainee', 'Employee', 'Other'];
const RECS = ['Hire', 'Next round', 'Hold', 'Reject'];
const OUTCOMES = ['Selected', 'Next round', 'On hold', 'Rejected', 'No show'];
const REMIND_MAX = 7 * 24 * 60;

const when = ts => new Date(ts).toLocaleString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
const leadText = m => m % 1440 === 0 ? `${m / 1440} day${m > 1440 ? 's' : ''}` : m % 60 === 0 ? `${m / 60} hour${m > 60 ? 's' : ''}` : `${m} minutes`;

module.exports = (app, { q, auth, wrap, bad, log, upload, sendTo }) => {
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS interviews(id SERIAL PRIMARY KEY, candidate TEXT NOT NULL, phone TEXT DEFAULT '', email TEXT DEFAULT '', position TEXT DEFAULT '', category TEXT DEFAULT 'Employee',
  round TEXT DEFAULT '1st interview', scheduled_at TIMESTAMPTZ NOT NULL, duration_min INT DEFAULT 30, mode TEXT DEFAULT 'In person', venue TEXT DEFAULT '', notes TEXT DEFAULT '',
  interviewers INT[] NOT NULL DEFAULT '{}', remind_before INT[] NOT NULL DEFAULT '{60}', status TEXT DEFAULT 'scheduled', outcome TEXT, outcome_note TEXT, cancel_reason TEXT,
  feedback JSONB DEFAULT '{}', cv_name TEXT, cv_type TEXT, cv BYTEA, created_by INT, created_name TEXT, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS interviews_when ON interviews(scheduled_at);
CREATE TABLE IF NOT EXISTS notices(id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, title TEXT NOT NULL, body TEXT DEFAULT '',
  link TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT now(), read_at TIMESTAMPTZ, UNIQUE(user_id, key));`;

  /* ---------- notifications: in-app (bell) + phone, once per key ---------- */
  async function notify(userId, { key, title, body = '', link = '' }) {
    const r = (await q('INSERT INTO notices(user_id, key, title, body, link) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id, key) DO NOTHING RETURNING id', [userId, key, title, body, link])).rows[0];
    if (!r) return false;
    const u = (await q('SELECT role, staff_id FROM users WHERE id=$1', [userId])).rows[0];
    const portal = u && !u.staff_id && ['admin', 'hrmanager', 'hr'].includes(u.role) ? '/admin' : '/';
    sendTo(userId, { title, body: body.slice(0, 160), url: portal + link, tag: key }).catch(e => console.error('push', e.message));
    return true;
  }
  app.get('/api/notices', auth(), wrap(async (req, res) => {
    res.json((await q(`SELECT id, title, body, link, created_at, read_at FROM notices WHERE user_id=$1 AND (read_at IS NULL OR created_at > now() - interval '14 days') ORDER BY created_at DESC LIMIT 40`, [req.user.id])).rows);
  }));
  app.post('/api/notices/read', auth(), wrap(async (req, res) => {
    await q('UPDATE notices SET read_at=now() WHERE user_id=$1 AND read_at IS NULL AND ($2::int IS NULL OR id=$2)', [req.user.id, req.body?.id || null]);
    res.json({ ok: 1 });
  }));
  const unread = async uid => (await q('SELECT count(*)::int n FROM notices WHERE user_id=$1 AND read_at IS NULL', [uid])).rows[0].n;

  /* ---------- helpers ---------- */
  const isHRu = u => ['admin', 'hrmanager', 'hr'].includes(u.role);
  const canSchedule = u => ['admin', 'hrmanager'].includes(u.role);
  async function load(id) { return (await q(`SELECT i.*, (i.cv IS NOT NULL) has_cv FROM interviews i WHERE id=$1`, [id])).rows[0]; }
  async function people(ids) {
    if (!ids?.length) return [];
    return (await q(`SELECT u.id, u.name, u.role, s.data->>'designation' designation FROM users u LEFT JOIN staff s ON s.id=u.staff_id WHERE u.id = ANY($1)`, [ids])).rows;
  }
  async function shape(i, u) {
    const ppl = await people(i.interviewers), fb = i.feedback || {};
    const mine = !isHRu(u);
    const out = { ...i, cv: undefined, when_text: when(i.scheduled_at), ends_at: new Date(new Date(i.scheduled_at).getTime() + i.duration_min * 60e3),
      panel: ppl.map(p => ({ ...p, feedback: mine && p.id !== u.id ? (fb[p.id] ? { given: true } : null) : fb[p.id] || null })) };
    delete out.feedback;
    return out;
  }
  const blurb = i => [i.position, i.round, i.mode === 'In person' ? i.venue || 'In person' : i.mode + (i.venue ? ' · ' + i.venue : '')].filter(Boolean).join(' · ');
  const stamp = i => Math.floor(new Date(i.scheduled_at).getTime() / 60e3);

  /* ---------- who can be an interviewer: anyone with an active ID ---------- */
  app.get('/api/interviews/people', auth('hrmanager'), wrap(async (req, res) => {
    res.json((await q(`SELECT u.id, u.name, u.role, s.code, s.data->>'designation' designation, s.data->>'section' section FROM users u LEFT JOIN staff s ON s.id=u.staff_id
      WHERE u.active AND u.role <> 'joiner' AND (s.id IS NULL OR s.status <> 'Left') ORDER BY u.name`)).rows);
  }));

  /* ---------- lists ---------- */
  app.get('/api/interviews', auth('hr'), wrap(async (req, res) => {
    const rows = (await q(`SELECT i.*, (i.cv IS NOT NULL) has_cv FROM interviews i ORDER BY (i.status='scheduled') DESC, CASE WHEN i.status='scheduled' THEN i.scheduled_at END ASC, i.scheduled_at DESC LIMIT 300`)).rows;
    res.json(await Promise.all(rows.map(i => shape(i, req.user))));
  }));
  app.get('/api/interviews/mine', auth(), wrap(async (req, res) => {
    const rows = (await q(`SELECT i.*, (i.cv IS NOT NULL) has_cv FROM interviews i WHERE $1 = ANY(i.interviewers) ORDER BY (i.status='scheduled') DESC, i.scheduled_at DESC LIMIT 100`, [req.user.id])).rows;
    res.json(await Promise.all(rows.map(i => shape(i, { ...req.user, role: 'employee' }))));
  }));
  app.get('/api/interviews/:id', auth(), wrap(async (req, res) => {
    const i = await load(+req.params.id);
    if (!i || (!isHRu(req.user) && !i.interviewers.includes(req.user.id))) return bad(res, 'Interview not found', 404);
    res.json({ ...(await shape(i, req.user)), am_interviewer: i.interviewers.includes(req.user.id), can_schedule: canSchedule(req.user) });
  }));
  app.get('/api/interviews/:id/cv', auth(), wrap(async (req, res) => {
    const i = await load(+req.params.id);
    if (!i || !i.cv || (!isHRu(req.user) && !i.interviewers.includes(req.user.id))) return bad(res, 'No CV attached', 404);
    res.set('Content-Type', i.cv_type || 'application/octet-stream').set('Content-Disposition', `inline; filename="${String(i.cv_name || 'cv').replace(/[^\w.\- ]/g, '_')}"`).send(i.cv);
  }));

  /* ---------- schedule / reschedule (HR Manager, Admin) ---------- */
  app.post('/api/interviews', auth('hrmanager'), upload.single('cv'), wrap(async (req, res) => {
    const b = req.body || {}, parse = v => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; } };
    const ivs = [...new Set((parse(b.interviewers) || []).map(Number).filter(Boolean))];
    const rem = [...new Set((parse(b.remind_before) || []).map(Number).filter(m => m >= 5 && m <= REMIND_MAX))].sort((a, b) => b - a);
    const dur = Math.round(+b.duration_min || 30);
    if (!String(b.candidate || '').trim()) return bad(res, "Candidate's name is required");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || !/^\d{2}:\d{2}$/.test(b.time || '')) return bad(res, 'Choose the interview date and time');
    if (!ivs.length) return bad(res, 'Choose at least one interviewer');
    if (dur < 10 || dur > 480) return bad(res, 'Duration must be between 10 minutes and 8 hours');
    if (!MODES.includes(b.mode)) return bad(res, 'Choose how the interview will take place');
    const valid = (await q("SELECT id FROM users WHERE id = ANY($1) AND active AND role <> 'joiner'", [ivs])).rows.map(r => r.id);
    if (valid.length !== ivs.length) return bad(res, 'One of the interviewers is not an active user');
    const at = (await q(`SELECT ($1 || ' ' || $2)::timestamp AT TIME ZONE '${TZ}' t`, [b.date, b.time])).rows[0].t;
    const old = b.id ? await load(+b.id) : null;
    if (b.id && !old) return bad(res, 'Interview not found', 404);
    if (old && old.status !== 'scheduled') return bad(res, 'This interview is closed and cannot be changed');
    if (new Date(at) < Date.now() - 5 * 60e3 && (!old || +new Date(old.scheduled_at) !== +new Date(at))) return bad(res, 'The interview time has already passed');
    const v = [b.candidate.trim(), b.phone || '', b.email || '', b.position || '', CATS.includes(b.category) ? b.category : 'Other', b.round || '1st interview', at, dur, b.mode, b.venue || '', b.notes || '', ivs, rem];
    const cv = req.file ? [req.file.originalname, req.file.mimetype, req.file.buffer] : null;
    let id;
    if (old) {
      id = old.id;
      await q(`UPDATE interviews SET candidate=$1, phone=$2, email=$3, position=$4, category=$5, round=$6, scheduled_at=$7, duration_min=$8, mode=$9, venue=$10, notes=$11, interviewers=$12, remind_before=$13, updated_at=now() WHERE id=$14`, [...v, id]);
    } else {
      id = (await q(`INSERT INTO interviews(candidate, phone, email, position, category, round, scheduled_at, duration_min, mode, venue, notes, interviewers, remind_before, created_by, created_name)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`, [...v, req.user.id, req.user.name])).rows[0].id;
    }
    if (cv) await q('UPDATE interviews SET cv_name=$1, cv_type=$2, cv=$3 WHERE id=$4', [...cv, id]);
    const i = await load(id), link = '#interview-' + id, t = stamp(i);
    const moved = old && (+new Date(old.scheduled_at) !== +new Date(i.scheduled_at) || old.venue !== i.venue || old.mode !== i.mode);
    for (const uid of ivs) {
      if (!old || !old.interviewers.includes(uid)) await notify(uid, { key: `int:${id}:new:${t}`, title: `Interview scheduled: ${i.candidate} — ${when(i.scheduled_at)}`, body: `${blurb(i)}. Scheduled by ${req.user.name}.`, link });
      else if (moved) await notify(uid, { key: `int:${id}:moved:${t}:${Date.now()}`, title: `Interview changed: ${i.candidate} — now ${when(i.scheduled_at)}`, body: blurb(i), link });
    }
    for (const uid of (old?.interviewers || []).filter(x => !ivs.includes(x)))
      await notify(uid, { key: `int:${id}:off:${Date.now()}`, title: `You are no longer on the panel: ${i.candidate}`, body: `Interview on ${when(i.scheduled_at)}`, link: '' });
    await log(req.user, 'interview', id, old ? 'interview updated' : 'interview scheduled', `${i.candidate} · ${when(i.scheduled_at)} · ${valid.length} interviewer(s)`);
    res.json({ id });
  }));

  app.post('/api/interviews/:id/cancel', auth('hrmanager'), wrap(async (req, res) => {
    const i = await load(+req.params.id);
    if (!i || i.status !== 'scheduled') return bad(res, 'Only a scheduled interview can be cancelled');
    await q("UPDATE interviews SET status='cancelled', cancel_reason=$1, updated_at=now() WHERE id=$2", [req.body?.reason || '', i.id]);
    for (const uid of i.interviewers) await notify(uid, { key: `int:${i.id}:cancel`, title: `Interview cancelled: ${i.candidate}`, body: `It was on ${when(i.scheduled_at)}.${req.body?.reason ? ' Reason: ' + req.body.reason : ''}`, link: '#interview-' + i.id });
    await log(req.user, 'interview', i.id, 'interview cancelled', i.candidate);
    res.json({ ok: 1 });
  }));

  /* ---------- interviewer feedback ---------- */
  app.post('/api/interviews/:id/feedback', auth(), wrap(async (req, res) => {
    const i = await load(+req.params.id), b = req.body || {};
    if (!i || !i.interviewers.includes(req.user.id)) return bad(res, 'You are not on this interview panel', 403);
    if (i.status === 'cancelled') return bad(res, 'This interview was cancelled');
    if (new Date(i.scheduled_at) > Date.now()) return bad(res, 'You can give feedback once the interview has started');
    const rating = Math.round(+b.rating);
    if (!(rating >= 1 && rating <= 5)) return bad(res, 'Give an overall rating from 1 to 5');
    if (!RECS.includes(b.recommendation)) return bad(res, 'Choose your recommendation');
    const fb = { rating, recommendation: b.recommendation, strengths: String(b.strengths || '').slice(0, 2000), concerns: String(b.concerns || '').slice(0, 2000), name: req.user.name, at: new Date().toISOString() };
    await q("UPDATE interviews SET feedback = coalesce(feedback,'{}') || jsonb_build_object($1::text, $2::jsonb), updated_at=now() WHERE id=$3", [String(req.user.id), JSON.stringify(fb), i.id]);
    await log(req.user, 'interview', i.id, 'interview feedback given', `${i.candidate} · ${b.recommendation} (${rating}/5)`);
    const after = await load(i.id);
    if (after.status === 'scheduled' && after.interviewers.every(x => after.feedback?.[x])) {
      const hrm = (await q("SELECT id FROM users WHERE active AND (role='hrmanager' OR id=$1)", [i.created_by || 0])).rows;
      for (const h of hrm) await notify(h.id, { key: `int:${i.id}:allfb`, title: `Feedback complete: ${i.candidate}`, body: 'All interviewers have given feedback. Record the outcome.', link: '#interview-' + i.id });
    }
    res.json({ ok: 1 });
  }));

  /* ---------- outcome (HR Manager) ---------- */
  app.post('/api/interviews/:id/outcome', auth('hrmanager'), wrap(async (req, res) => {
    const i = await load(+req.params.id), b = req.body || {};
    if (!i || i.status !== 'scheduled') return bad(res, 'Only an open interview can be closed');
    if (!OUTCOMES.includes(b.outcome)) return bad(res, 'Choose the outcome');
    if (new Date(i.scheduled_at) > Date.now()) return bad(res, 'Record the outcome after the interview');
    await q("UPDATE interviews SET status='done', outcome=$1, outcome_note=$2, updated_at=now() WHERE id=$3", [b.outcome, b.note || '', i.id]);
    await log(req.user, 'interview', i.id, 'interview outcome recorded', `${i.candidate} · ${b.outcome}`);
    res.json({ ok: 1 });
  }));

  /* ---------- reminders, every minute ---------- */
  async function sweep() {
    const rows = (await q(`SELECT * FROM interviews WHERE status='scheduled' AND scheduled_at > now() - interval '2 days' AND scheduled_at < now() + interval '8 days'`)).rows;
    const now = Date.now();
    for (const i of rows) {
      const start = new Date(i.scheduled_at).getTime(), end = start + i.duration_min * 60e3, t = stamp(i), link = '#interview-' + i.id;
      for (const m of i.remind_before || []) {
        const fire = start - m * 60e3;
        // skip a reminder whose time had already passed when the interview was booked or moved
        if (now >= fire && now < start && fire >= new Date(i.updated_at).getTime() - 60e3)
          for (const uid of i.interviewers) await notify(uid, { key: `int:${i.id}:rem:${t}:${m}`, title: `Reminder: interview in ${leadText(m)} — ${i.candidate}`, body: `${when(i.scheduled_at)} · ${blurb(i)}`, link });
      }
      if (now >= end) for (const uid of i.interviewers.filter(x => !i.feedback?.[x]))
        await notify(uid, { key: `int:${i.id}:fb:${t}`, title: `Give your interview feedback — ${i.candidate}`, body: 'Rate the candidate and give your recommendation.', link });
    }
    await q("DELETE FROM notices WHERE read_at IS NOT NULL AND created_at < now() - interval '60 days'");
  }

  return {
    notify, unread, OUTCOMES,
    async init() { await q(SCHEMA); setInterval(() => sweep().catch(e => console.error('interview sweep', e.message)), 60e3); },
    sweep,
  };
};
