const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const { pool, q, init } = require('./db');

const app = express();
const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const PROD = process.env.NODE_ENV === 'production';
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

/* ---------------- helpers ---------------- */
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const isHR = u => u && (u.role === 'admin' || u.role === 'hr');
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
async function settings() {
  const r = await q('SELECT key,value FROM settings');
  return Object.fromEntries(r.rows.map(x => [x.key, x.value]));
}
async function log(u, entity, id, action, detail = '') {
  await q('INSERT INTO audit_log(user_id,user_name,entity,entity_id,action,detail) VALUES($1,$2,$3,$4,$5,$6)',
    [u?.id || null, u?.name || 'system', entity, id, action, String(detail).slice(0, 1000)]);
}
function issue(res, user) {
  const t = jwt.sign({ uid: user.id }, SECRET, { expiresIn: '12h' });
  res.cookie('hrm', t, { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 12 * 3600e3 });
}
const pubUser = u => ({ id: u.id, email: u.email, role: u.role, name: u.name, staff_id: u.staff_id, must_change: u.must_change });

const auth = (...roles) => wrap(async (req, res, next) => {
  let uid;
  try { uid = jwt.verify(req.cookies.hrm || '', SECRET).uid; } catch { return bad(res, 'Please sign in', 401); }
  const r = await q('SELECT * FROM users WHERE id=$1 AND active', [uid]);
  if (!r.rows[0]) return bad(res, 'Please sign in', 401);
  req.user = r.rows[0];
  if (roles.length && !roles.includes(req.user.role) && !(roles.includes('hr') && req.user.role === 'admin'))
    return bad(res, 'Not allowed', 403);
  next();
});

// who can see a staff record: HR, the person, or their reporting manager
async function canSee(u, staffId) {
  if (isHR(u) || u.staff_id === +staffId) return true;
  if (u.role === 'manager') {
    const r = await q("SELECT 1 FROM staff WHERE id=$1 AND (data->>'manager_id')::int=$2", [staffId, u.id]);
    return !!r.rows[0];
  }
  return false;
}
const teamIds = async u => (await q("SELECT id FROM staff WHERE (data->>'manager_id')::int=$1", [u.id])).rows.map(r => r.id);

const ymd = d => { const x = new Date(d); return x.getUTCFullYear() + '-' + String(x.getUTCMonth() + 1).padStart(2, '0') + '-' + String(x.getUTCDate()).padStart(2, '0'); };
async function workDays(from, to, half) {
  const s = await settings();
  const hol = new Set((await q('SELECT date FROM holidays WHERE date BETWEEN $1 AND $2', [from, to])).rows.map(r => ymd(r.date)));
  let n = 0;
  for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1))
    if (!(s.weekend || []).includes(d.getUTCDay()) && !hol.has(ymd(d))) n++;
  return half && n ? n - 0.5 : n;
}

/* ---------------- auth ---------------- */
app.post('/api/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const r = await q('SELECT * FROM users WHERE lower(email)=lower($1) AND active', [String(email || '').trim()]);
  const u = r.rows[0];
  if (!u || !(await bcrypt.compare(String(password || ''), u.pass_hash))) return bad(res, 'Email or password is incorrect', 401);
  if (req.body.portal === 'admin' && !isHR(u)) return bad(res, 'This portal is for HR staff only. Please sign in at the Employee Portal.', 403);
  issue(res, u); await log(u, 'user', u.id, 'login');
  res.json(pubUser(u));
}));
app.post('/api/logout', (req, res) => { res.clearCookie('hrm'); res.json({ ok: 1 }); });
app.get('/api/me', auth(), (req, res) => res.json(pubUser(req.user)));
app.post('/api/password', auth(), wrap(async (req, res) => {
  const { current, next } = req.body || {};
  if (!(await bcrypt.compare(String(current || ''), req.user.pass_hash))) return bad(res, 'Current password is incorrect');
  if (String(next || '').length < 8) return bad(res, 'New password must be at least 8 characters');
  await q('UPDATE users SET pass_hash=$1, must_change=false WHERE id=$2', [await bcrypt.hash(next, 10), req.user.id]);
  await log(req.user, 'user', req.user.id, 'password changed');
  res.json({ ok: 1 });
}));
app.post('/api/register', wrap(async (req, res) => {
  const s = await settings();
  if (!s.allowSignup) return bad(res, 'Self-registration is turned off. Please contact HR.');
  const name = String(req.body.name || '').trim(), email = String(req.body.email || '').trim().toLowerCase(), pass = String(req.body.password || '');
  if (!name || !/^\S+@\S+\.\S+$/.test(email) || pass.length < 8) return bad(res, 'Enter your name, a valid email and a password of at least 8 characters');
  if ((await q('SELECT 1 FROM users WHERE lower(email)=$1', [email])).rows[0]) return bad(res, 'An account with this email already exists');
  const today = new Date().toISOString().slice(0, 10);
  const st = await q('INSERT INTO staff(category,status,data) VALUES($1,$2,$3) RETURNING id', ['employee', 'Draft',
    JSON.stringify({ doj: today, personal: { name, email }, nok: {}, contract: { status: 'Probation', start: today }, forms: {}, policies: {}, it: {} })]);
  const u = (await q('INSERT INTO users(email,pass_hash,role,name,staff_id) VALUES($1,$2,$3,$4,$5) RETURNING *',
    [email, await bcrypt.hash(pass, 10), 'joiner', name, st.rows[0].id])).rows[0];
  await log(u, 'staff', st.rows[0].id, 'joiner registered');
  issue(res, u); res.json(pubUser(u));
}));

/* ---------------- settings & users ---------------- */
app.get('/api/settings', auth(), wrap(async (req, res) => res.json(await settings())));
app.get('/api/public-settings', wrap(async (req, res) => { const s = await settings(); res.json({ firmName: s.firmName, allowSignup: s.allowSignup }); }));
app.put('/api/settings', auth('hr'), wrap(async (req, res) => {
  for (const [k, v] of Object.entries(req.body || {}))
    await q('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2', [k, JSON.stringify(v)]);
  await log(req.user, 'settings', null, 'updated', Object.keys(req.body || {}).join(', '));
  res.json(await settings());
}));
app.get('/api/users', auth('hr', 'manager'), wrap(async (req, res) => {
  res.json((await q('SELECT id,email,role,name,staff_id,active FROM users ORDER BY name')).rows);
}));
app.put('/api/users/:id', auth('hr'), wrap(async (req, res) => {
  const { role, active } = req.body;
  if (role && !['admin', 'hr', 'manager', 'employee', 'joiner'].includes(role)) return bad(res, 'Unknown role');
  if (role === 'admin' && req.user.role !== 'admin') return bad(res, 'Only an admin can create admins', 403);
  await q('UPDATE users SET role=COALESCE($1,role), active=COALESCE($2,active) WHERE id=$3', [role || null, active ?? null, req.params.id]);
  await log(req.user, 'user', +req.params.id, 'updated', JSON.stringify(req.body));
  res.json({ ok: 1 });
}));
app.post('/api/users/:id/reset', auth('hr'), wrap(async (req, res) => {
  const temp = crypto.randomBytes(5).toString('base64url') + '9!';
  await q('UPDATE users SET pass_hash=$1, must_change=true WHERE id=$2', [await bcrypt.hash(temp, 10), req.params.id]);
  await log(req.user, 'user', +req.params.id, 'password reset');
  res.json({ temp });
}));

/* ---------------- staff / onboarding ---------------- */
const staffRow = r => ({ id: r.id, code: r.code, status: r.status, category: r.category, ...r.data, updated_at: r.updated_at });
app.get('/api/staff', auth(), wrap(async (req, res) => {
  let r;
  if (isHR(req.user)) r = await q('SELECT * FROM staff ORDER BY code NULLS LAST, id');
  else if (req.user.role === 'manager') r = await q("SELECT * FROM staff WHERE id=$1 OR (data->>'manager_id')::int=$2 ORDER BY code", [req.user.staff_id, req.user.id]);
  else r = await q('SELECT * FROM staff WHERE id=$1', [req.user.staff_id]);
  const f = await q('SELECT id,staff_id,kind,name,size FROM files WHERE staff_id = ANY($1)', [r.rows.map(x => x.id)]);
  const u = await q('SELECT id,staff_id,email,role,active FROM users WHERE staff_id = ANY($1)', [r.rows.map(x => x.id)]);
  res.json(r.rows.map(x => ({ ...staffRow(x), files: f.rows.filter(y => y.staff_id === x.id), login: u.rows.find(y => y.staff_id === x.id) || null })));
}));
app.get('/api/staff/:id', auth(), wrap(async (req, res) => {
  if (!(await canSee(req.user, req.params.id))) return bad(res, 'Not allowed', 403);
  const r = (await q('SELECT * FROM staff WHERE id=$1', [req.params.id])).rows[0];
  if (!r) return bad(res, 'Not found', 404);
  const files = (await q('SELECT id,kind,name,size,created_at FROM files WHERE staff_id=$1 ORDER BY id', [r.id])).rows;
  const history = (await q("SELECT at,user_name,action,detail FROM audit_log WHERE entity='staff' AND entity_id=$1 ORDER BY at DESC LIMIT 100", [r.id])).rows;
  const login = (await q('SELECT id,email,role,active FROM users WHERE staff_id=$1', [r.id])).rows[0] || null;
  res.json({ ...staffRow(r), files, history, login });
}));
app.post('/api/staff', auth('hr'), wrap(async (req, res) => {
  const { category = 'employee', status = 'Draft', code, id, files, history, login, updated_at, ...data } = req.body || {};
  const r = await q('INSERT INTO staff(category,status,data) VALUES($1,$2,$3) RETURNING id', [category, status, JSON.stringify(data)]);
  await log(req.user, 'staff', r.rows[0].id, 'record created');
  res.json({ id: r.rows[0].id });
}));
app.put('/api/staff/:id', auth(), wrap(async (req, res) => {
  const id = +req.params.id, u = req.user;
  const cur = (await q('SELECT * FROM staff WHERE id=$1', [id])).rows[0];
  if (!cur) return bad(res, 'Not found', 404);
  const own = u.staff_id === id;
  if (!isHR(u) && !(own && u.role === 'joiner' && cur.status === 'Draft')) return bad(res, 'Not allowed', 403);
  const { category, status, code, files, history, login, updated_at, id: _i, ...data } = req.body || {};
  let st = cur.status;
  if (isHR(u) && status) st = status;
  if (!isHR(u) && status === 'Submitted') st = 'Submitted';
  if (!isHR(u)) { data.code = undefined; data.policies = cur.data.policies; data.it = cur.data.it; data.manager_id = cur.data.manager_id; }
  await q('UPDATE staff SET category=$1,status=$2,data=$3,updated_at=now() WHERE id=$4', [category || cur.category, st, JSON.stringify(data), id]);
  const changes = Object.keys(data).filter(k => JSON.stringify(data[k]) !== JSON.stringify(cur.data[k]));
  if (st !== cur.status || changes.length || category !== cur.category) await log(u, 'staff', id, st !== cur.status ? 'status → ' + st : 'record updated', changes.join(', '));
  if (data.personal?.name) await q('UPDATE users SET name=$1 WHERE staff_id=$2', [data.personal.name, id]);
  res.json({ ok: 1, status: st });
}));
app.delete('/api/staff/:id', auth('admin'), wrap(async (req, res) => {
  await q('DELETE FROM users WHERE staff_id=$1 AND role<>$2', [req.params.id, 'admin']);
  await q('DELETE FROM staff WHERE id=$1', [req.params.id]);
  await log(req.user, 'staff', +req.params.id, 'record deleted');
  res.json({ ok: 1 });
}));
app.post('/api/staff/:id/code', auth('hr'), wrap(async (req, res) => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN'); await c.query('SELECT pg_advisory_xact_lock(4242)');
    const r = (await c.query('SELECT * FROM staff WHERE id=$1', [req.params.id])).rows[0];
    if (!r) throw Object.assign(new Error('Not found'), { status: 404 });
    let code = String(req.body.code || '').trim().toUpperCase();
    if (!code) {
      const s = Object.fromEntries((await c.query('SELECT key,value FROM settings')).rows.map(x => [x.key, x.value]));
      const doj = r.data.doj || new Date().toISOString().slice(0, 10);
      const pre = `${s.prefix}-${doj.slice(2, 4)}${doj.slice(5, 7)}-`;
      const m = await c.query("SELECT max(substring(code from $2)::int) m FROM staff WHERE code LIKE $1 AND id<>$3", [pre + '%', pre.length + 1, r.id]);
      code = pre + String((m.rows[0].m || 0) + 1).padStart(3, '0');
    }
    if ((await c.query('SELECT 1 FROM staff WHERE code=$1 AND id<>$2', [code, r.id])).rows[0]) throw Object.assign(new Error('Code ' + code + ' is already used'), { status: 400 });
    await c.query('UPDATE staff SET code=$1, updated_at=now() WHERE id=$2', [code, r.id]);
    await c.query('COMMIT');
    await log(req.user, 'staff', r.id, 'staff code allotted', code);
    res.json({ code });
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}));
app.delete('/api/staff/:id/code', auth('hr'), wrap(async (req, res) => {
  await q('UPDATE staff SET code=NULL WHERE id=$1', [req.params.id]);
  await log(req.user, 'staff', +req.params.id, 'staff code released');
  res.json({ ok: 1 });
}));
app.post('/api/staff/:id/login', auth('hr'), wrap(async (req, res) => {
  const id = +req.params.id, email = String(req.body.email || '').trim().toLowerCase(), role = req.body.role || 'employee';
  if (!/^\S+@\S+\.\S+$/.test(email)) return bad(res, 'Enter a valid email');
  if (!['joiner', 'employee', 'manager', 'hr'].includes(role)) return bad(res, 'Unknown role');
  const s = (await q('SELECT data FROM staff WHERE id=$1', [id])).rows[0];
  if (!s) return bad(res, 'Not found', 404);
  const temp = crypto.randomBytes(5).toString('base64url') + '9!';
  const ex = (await q('SELECT id FROM users WHERE staff_id=$1', [id])).rows[0];
  if (ex) await q('UPDATE users SET email=$1, role=$2, pass_hash=$3, must_change=true, active=true WHERE id=$4', [email, role, await bcrypt.hash(temp, 10), ex.id]);
  else {
    if ((await q('SELECT 1 FROM users WHERE lower(email)=$1', [email])).rows[0]) return bad(res, 'That email is already used by another login');
    await q('INSERT INTO users(email,pass_hash,role,name,staff_id,must_change) VALUES($1,$2,$3,$4,$5,true)', [email, await bcrypt.hash(temp, 10), role, s.data.personal?.name || email, id]);
  }
  await log(req.user, 'staff', id, 'login issued', email + ' as ' + role);
  res.json({ email, temp });
}));

/* ---------------- files ---------------- */
app.post('/api/staff/:id/files', auth(), upload.single('file'), wrap(async (req, res) => {
  const id = +req.params.id;
  if (!isHR(req.user) && req.user.staff_id !== id) return bad(res, 'Not allowed', 403);
  if (!req.file) return bad(res, 'No file received');
  const ok = /^(application\/pdf|image\/(png|jpe?g|webp|gif))$/.test(req.file.mimetype);
  if (!ok) return bad(res, 'Only PDF or image files are accepted');
  const kind = String(req.body.kind || 'other').slice(0, 40);
  const r = await q('INSERT INTO files(staff_id,kind,name,mime,size,bytes,uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,kind,name,size',
    [id, kind, req.file.originalname.slice(0, 200), req.file.mimetype, req.file.size, req.file.buffer, req.user.id]);
  await log(req.user, 'staff', id, 'file uploaded', kind + ': ' + req.file.originalname);
  res.json(r.rows[0]);
}));
app.get('/api/files/:id', auth(), wrap(async (req, res) => {
  const f = (await q('SELECT * FROM files WHERE id=$1', [req.params.id])).rows[0];
  if (!f || !(await canSee(req.user, f.staff_id))) return bad(res, 'Not found', 404);
  res.set({ 'Content-Type': f.mime, 'Content-Disposition': `inline; filename="${encodeURIComponent(f.name)}"`, 'Cache-Control': 'private, max-age=600' });
  res.send(f.bytes);
}));
app.delete('/api/files/:id', auth(), wrap(async (req, res) => {
  const f = (await q('SELECT staff_id,name,kind FROM files WHERE id=$1', [req.params.id])).rows[0];
  if (!f) return bad(res, 'Not found', 404);
  if (!isHR(req.user) && req.user.staff_id !== f.staff_id) return bad(res, 'Not allowed', 403);
  await q('DELETE FROM files WHERE id=$1', [req.params.id]);
  await log(req.user, 'staff', f.staff_id, 'file removed', f.kind + ': ' + f.name);
  res.json({ ok: 1 });
}));

/* ---------------- leave ---------------- */
app.get('/api/leave/types', auth(), wrap(async (req, res) => res.json((await q('SELECT * FROM leave_types ORDER BY id')).rows)));
app.post('/api/leave/types', auth('hr'), wrap(async (req, res) => {
  const { id, name, days, paid, category, active } = req.body;
  if (!name) return bad(res, 'Name is required');
  if (id) await q('UPDATE leave_types SET name=$1,days=$2,paid=$3,category=$4,active=$5 WHERE id=$6', [name, +days || 0, !!paid, category || null, active !== false, id]);
  else await q('INSERT INTO leave_types(name,days,paid,category) VALUES($1,$2,$3,$4)', [name, +days || 0, !!paid, category || null]);
  await log(req.user, 'leave_type', id || null, id ? 'updated' : 'created', name);
  res.json({ ok: 1 });
}));
app.get('/api/holidays', auth(), wrap(async (req, res) => res.json((await q("SELECT id,to_char(date,'YYYY-MM-DD') date,name FROM holidays ORDER BY date")).rows)));
app.post('/api/holidays', auth('hr'), wrap(async (req, res) => {
  if (!req.body.date || !req.body.name) return bad(res, 'Date and name are required');
  await q('INSERT INTO holidays(date,name) VALUES($1,$2) ON CONFLICT(date) DO UPDATE SET name=$2', [req.body.date, req.body.name]);
  res.json({ ok: 1 });
}));
app.delete('/api/holidays/:id', auth('hr'), wrap(async (req, res) => { await q('DELETE FROM holidays WHERE id=$1', [req.params.id]); res.json({ ok: 1 }); }));

async function balances(staffId, year) {
  const st = (await q('SELECT category FROM staff WHERE id=$1', [staffId])).rows[0];
  const types = (await q('SELECT * FROM leave_types WHERE active ORDER BY id')).rows.filter(t => !t.category || t.category === st?.category);
  const used = (await q(`SELECT type_id, status, sum(days)::float d FROM leave_requests WHERE staff_id=$1 AND status IN ('Pending','Approved')
    AND extract(year from from_date)=$2 GROUP BY type_id,status`, [staffId, year])).rows;
  return types.map(t => {
    const ap = used.filter(u => u.type_id === t.id && u.status === 'Approved').reduce((a, b) => a + b.d, 0);
    const pe = used.filter(u => u.type_id === t.id && u.status === 'Pending').reduce((a, b) => a + b.d, 0);
    return { type_id: t.id, name: t.name, paid: t.paid, entitlement: +t.days, taken: ap, pending: pe, balance: t.paid ? +t.days - ap - pe : null };
  });
}
app.get('/api/leave/balance/:staffId', auth(), wrap(async (req, res) => {
  if (!(await canSee(req.user, req.params.staffId))) return bad(res, 'Not allowed', 403);
  res.json(await balances(+req.params.staffId, +(req.query.year || new Date().getFullYear())));
}));
app.get('/api/leave/balances', auth('hr'), wrap(async (req, res) => {
  const y = +(req.query.year || new Date().getFullYear());
  const st = (await q("SELECT id,code,data->'personal'->>'name' name FROM staff WHERE status<>'Left' ORDER BY code NULLS LAST")).rows;
  const out = [];
  for (const s of st) out.push({ ...s, balances: await balances(s.id, y) });
  res.json(out);
}));
app.get('/api/leave/requests', auth(), wrap(async (req, res) => {
  const u = req.user, scope = req.query.scope || 'mine';
  let where = 'lr.staff_id=$1', p = [u.staff_id];
  if (scope === 'all' && isHR(u)) { where = 'true'; p = []; }
  else if (scope === 'team') { where = 'lr.staff_id = ANY($1)'; p = [isHR(u) ? (await q('SELECT id FROM staff')).rows.map(r => r.id) : await teamIds(u)]; }
  const r = await q(`SELECT lr.*, to_char(from_date,'YYYY-MM-DD') "from", to_char(to_date,'YYYY-MM-DD') "to", lt.name type, lt.paid,
    s.code, s.data->'personal'->>'name' staff_name, du.name decided_name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id
    JOIN staff s ON s.id=lr.staff_id LEFT JOIN users du ON du.id=lr.decided_by WHERE ${where} ORDER BY lr.created_at DESC LIMIT 500`, p);
  res.json(r.rows);
}));
app.post('/api/leave/requests', auth(), wrap(async (req, res) => {
  const u = req.user;
  const staffId = isHR(u) && req.body.staff_id ? +req.body.staff_id : u.staff_id;
  if (!staffId) return bad(res, 'Your login is not linked to a staff record');
  const { type_id, from, to, half_day, reason } = req.body;
  if (!type_id || !from || !to || to < from) return bad(res, 'Choose a leave type and valid dates');
  const days = await workDays(from, to, !!half_day && from === to);
  if (!days) return bad(res, 'The selected dates contain no working days');
  const ov = await q("SELECT 1 FROM leave_requests WHERE staff_id=$1 AND status IN ('Pending','Approved') AND from_date<=$3 AND to_date>=$2", [staffId, from, to]);
  if (ov.rows[0]) return bad(res, 'You already have leave on some of these dates');
  const b = (await balances(staffId, +from.slice(0, 4))).find(x => x.type_id === +type_id);
  if (!b) return bad(res, 'This leave type is not available for this staff category');
  if (b.paid && days > b.balance) return bad(res, `Only ${b.balance} day(s) of ${b.name} remaining`);
  const r = await q('INSERT INTO leave_requests(staff_id,type_id,from_date,to_date,half_day,days,reason) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [staffId, type_id, from, to, !!half_day && from === to, days, String(reason || '').slice(0, 500)]);
  await log(u, 'leave', r.rows[0].id, 'applied', `${b.name} ${from}→${to} (${days}d)`);
  res.json({ id: r.rows[0].id, days });
}));
app.post('/api/leave/requests/:id/decide', auth('hr', 'manager'), wrap(async (req, res) => {
  const lr = (await q('SELECT * FROM leave_requests WHERE id=$1', [req.params.id])).rows[0];
  if (!lr || lr.status !== 'Pending') return bad(res, 'Request is not pending');
  if (!isHR(req.user) && !(await teamIds(req.user)).includes(lr.staff_id)) return bad(res, 'Not your team member', 403);
  if (lr.staff_id === req.user.staff_id) return bad(res, 'You cannot approve your own leave', 403);
  const st = req.body.action === 'approve' ? 'Approved' : 'Rejected';
  await q('UPDATE leave_requests SET status=$1, decided_by=$2, decided_at=now(), comment=$3 WHERE id=$4', [st, req.user.id, req.body.comment || null, lr.id]);
  await log(req.user, 'leave', lr.id, st.toLowerCase(), req.body.comment || '');
  res.json({ ok: 1 });
}));
app.post('/api/leave/requests/:id/cancel', auth(), wrap(async (req, res) => {
  const lr = (await q('SELECT * FROM leave_requests WHERE id=$1', [req.params.id])).rows[0];
  if (!lr || (lr.staff_id !== req.user.staff_id && !isHR(req.user))) return bad(res, 'Not allowed', 403);
  if (lr.status !== 'Pending' && !isHR(req.user)) return bad(res, 'Only pending requests can be cancelled');
  await q("UPDATE leave_requests SET status='Cancelled' WHERE id=$1", [lr.id]);
  await log(req.user, 'leave', lr.id, 'cancelled');
  res.json({ ok: 1 });
}));

/* ---------------- payroll ---------------- */
const num = v => +v || 0;
function incomeTax(annual, slabs) {
  let t = 0;
  for (const [from, fixed, rate] of slabs) if (annual > from) t = fixed + (annual - from) * rate / 100;
  return Math.max(0, t);
}
async function computeRun(runId, month) {
  const s = await settings();
  const [Y, M] = month.split('-').map(Number);
  const dim = new Date(Y, M, 0).getDate(), first = `${month}-01`, last = `${month}-${String(dim).padStart(2, '0')}`;
  const rows = (await q(`SELECT s.*, sal.data sal FROM staff s JOIN salary sal ON sal.staff_id=s.id
    WHERE (s.status NOT IN ('Draft','Left') OR (s.status='Left' AND coalesce(s.data->>'exit_date','') >= $2))
    AND coalesce(nullif(s.data->>'doj',''),'1900-01-01') <= $1`, [last, first])).rows;
  await q('DELETE FROM payslips WHERE run_id=$1', [runId]);
  await q("UPDATE reimbursements SET run_id=NULL WHERE run_id=$1 AND status='Approved'", [runId]);
  for (const r of rows) {
    const sal = r.sal, d = r.data;
    const comp = { basic: num(sal.basic), house_rent: num(sal.house_rent), utilities: num(sal.utilities), medical: num(sal.medical), conveyance: num(sal.conveyance), other_allowance: num(sal.other_allowance) };
    const full = Object.values(comp).reduce((a, b) => a + b, 0);
    if (!full) continue;
    const startDay = d.doj && d.doj > first ? +d.doj.slice(8, 10) : 1;
    const endDay = d.exit_date && d.exit_date >= first && d.exit_date < last ? +d.exit_date.slice(8, 10) : dim;
    const paidDays = Math.max(0, endDay - startDay + 1);
    const ul = (await q(`SELECT lr.from_date, lr.to_date, lr.half_day FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id
      WHERE lr.staff_id=$1 AND lr.status='Approved' AND NOT lt.paid AND lr.from_date<=$3 AND lr.to_date>=$2`, [r.id, first, last])).rows;
    let unpaid = 0;
    for (const l of ul) unpaid += await workDays(ymd(l.from_date) < first ? first : ymd(l.from_date), ymd(l.to_date) > last ? last : ymd(l.to_date), l.half_day);
    const ratio = Math.max(0, paidDays - unpaid) / dim;
    const earn = Object.fromEntries(Object.entries(comp).map(([k, v]) => [k, Math.round(v * ratio)]));
    const gross = Object.values(earn).reduce((a, b) => a + b, 0);
    const medExempt = Math.min(earn.medical, earn.basic * num(s.medicalExemptPct) / 100);
    const taxableMonthly = gross - medExempt;
    const tax = sal.tax_override !== undefined && sal.tax_override !== '' && sal.tax_override !== null
      ? num(sal.tax_override) : Math.round(incomeTax(taxableMonthly * 12, s.taxSlabs) / 12);
    const pf = sal.pf ? Math.round(earn.basic * num(s.pfRate) / 100) : 0;
    const eobi = sal.eobi === false ? 0 : num(s.eobiEmployee);
    const reimb = (await q("SELECT id, amount FROM reimbursements WHERE staff_id=$1 AND status='Approved' AND (run_id IS NULL OR run_id=$2)", [r.id, runId])).rows;
    const reimbTotal = reimb.reduce((a, b) => a + num(b.amount), 0);
    if (reimb.length) await q('UPDATE reimbursements SET run_id=$1 WHERE id = ANY($2)', [runId, reimb.map(x => x.id)]);
    const deductions = { income_tax: tax, provident_fund: pf, eobi, loan: num(sal.loan), other: num(sal.other_deduction) };
    const dedTotal = Object.values(deductions).reduce((a, b) => a + b, 0);
    const net = gross - dedTotal + reimbTotal;
    const data = {
      month, code: r.code, name: d.personal?.name, designation: d.designation, section: d.section, cnic: d.personal?.cnic,
      bank: sal.bank, account_title: sal.account_title, iban: sal.iban, ntn: sal.ntn,
      days_in_month: dim, paid_days: paidDays, unpaid_leave_days: unpaid, full_gross: full,
      earnings: earn, gross, medical_exempt: Math.round(medExempt), taxable_annualised: Math.round(taxableMonthly * 12),
      deductions, deductions_total: dedTotal, reimbursements: reimbTotal, net,
      employer: { provident_fund: pf, eobi: sal.eobi === false ? 0 : num(s.eobiEmployer) },
    };
    await q('INSERT INTO payslips(run_id,staff_id,data,net) VALUES($1,$2,$3,$4)', [runId, r.id, JSON.stringify(data), net]);
  }
}
app.get('/api/salary', auth('hr'), wrap(async (req, res) => {
  res.json((await q(`SELECT s.id staff_id, s.code, s.status, s.data->'personal'->>'name' name, s.data->>'designation' designation, s.data->'bank' bank_info, sal.data
    FROM staff s LEFT JOIN salary sal ON sal.staff_id=s.id WHERE s.status<>'Draft' ORDER BY s.code NULLS LAST`)).rows);
}));
app.put('/api/salary/:staffId', auth('hr'), wrap(async (req, res) => {
  await q('INSERT INTO salary(staff_id,data) VALUES($1,$2) ON CONFLICT(staff_id) DO UPDATE SET data=$2, updated_at=now()', [req.params.staffId, JSON.stringify(req.body || {})]);
  await log(req.user, 'staff', +req.params.staffId, 'salary structure updated');
  res.json({ ok: 1 });
}));
app.get('/api/payroll/runs', auth('hr'), wrap(async (req, res) => {
  res.json((await q(`SELECT r.*, count(p.id)::int staff, coalesce(sum(p.net),0)::float total FROM payroll_runs r LEFT JOIN payslips p ON p.run_id=r.id
    GROUP BY r.id ORDER BY r.month DESC`)).rows);
}));
app.post('/api/payroll/runs', auth('hr'), wrap(async (req, res) => {
  const month = String(req.body.month || '');
  if (!/^\d{4}-\d{2}$/.test(month)) return bad(res, 'Choose a month');
  let run = (await q('SELECT * FROM payroll_runs WHERE month=$1', [month])).rows[0];
  if (run && run.status === 'Finalized') return bad(res, 'Payroll for ' + month + ' is already finalized');
  if (!run) run = (await q('INSERT INTO payroll_runs(month,created_by) VALUES($1,$2) RETURNING *', [month, req.user.id])).rows[0];
  await computeRun(run.id, month);
  await log(req.user, 'payroll', run.id, 'calculated', month);
  res.json({ id: run.id });
}));
app.get('/api/payroll/runs/:id', auth('hr'), wrap(async (req, res) => {
  const run = (await q('SELECT * FROM payroll_runs WHERE id=$1', [req.params.id])).rows[0];
  if (!run) return bad(res, 'Not found', 404);
  const slips = (await q('SELECT id, staff_id, data, net::float FROM payslips WHERE run_id=$1 ORDER BY data->>\'code\'', [run.id])).rows;
  res.json({ ...run, slips });
}));
app.post('/api/payroll/runs/:id/finalize', auth('hr'), wrap(async (req, res) => {
  const run = (await q('SELECT * FROM payroll_runs WHERE id=$1', [req.params.id])).rows[0];
  if (!run || run.status !== 'Draft') return bad(res, 'Only a draft run can be finalized');
  await q("UPDATE payroll_runs SET status='Finalized', finalized_at=now() WHERE id=$1", [run.id]);
  await q("UPDATE reimbursements SET status='Paid' WHERE run_id=$1 AND status='Approved'", [run.id]);
  await log(req.user, 'payroll', run.id, 'finalized', run.month);
  res.json({ ok: 1 });
}));
app.delete('/api/payroll/runs/:id', auth('hr'), wrap(async (req, res) => {
  const run = (await q('SELECT * FROM payroll_runs WHERE id=$1', [req.params.id])).rows[0];
  if (!run || run.status !== 'Draft') return bad(res, 'Only a draft run can be deleted');
  await q('UPDATE reimbursements SET run_id=NULL WHERE run_id=$1', [run.id]);
  await q('DELETE FROM payroll_runs WHERE id=$1', [run.id]);
  await log(req.user, 'payroll', run.id, 'draft deleted', run.month);
  res.json({ ok: 1 });
}));
const EARN_KEYS = ['basic', 'house_rent', 'utilities', 'medical', 'conveyance', 'other_allowance'], DED_KEYS = ['income_tax', 'provident_fund', 'eobi', 'loan', 'other'];
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
app.get('/api/payroll/runs/:id/:kind.csv', auth('hr'), wrap(async (req, res) => {
  const run = (await q('SELECT * FROM payroll_runs WHERE id=$1', [req.params.id])).rows[0];
  if (!run) return bad(res, 'Not found', 404);
  const slips = (await q("SELECT data, net FROM payslips WHERE run_id=$1 ORDER BY data->>'code'", [run.id])).rows.map(r => r.data);
  let rows;
  if (req.params.kind === 'bank') rows = [['Staff code', 'Name', 'Bank', 'Account title', 'IBAN', 'Net pay'], ...slips.map(d => [d.code, d.name, d.bank, d.account_title, d.iban, d.net])];
  else rows = [['Staff code', 'Name', 'Section', 'Paid days', 'Unpaid leave', 'Basic', 'House rent', 'Utilities', 'Medical', 'Conveyance', 'Other allow.', 'Gross', 'Income tax', 'PF', 'EOBI', 'Loan', 'Other ded.', 'Reimbursements', 'Net pay', 'Employer PF', 'Employer EOBI'],
    ...slips.map(d => [d.code, d.name, d.section, d.paid_days, d.unpaid_leave_days, ...EARN_KEYS.map(k => d.earnings[k]), d.gross, ...DED_KEYS.map(k => d.deductions[k]), d.reimbursements, d.net, d.employer.provident_fund, d.employer.eobi])];
  res.set({ 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="payroll-${run.month}-${req.params.kind}.csv"` });
  res.send(rows.map(r => r.map(csvCell).join(',')).join('\r\n'));
}));
app.get('/api/payslips/mine', auth(), wrap(async (req, res) => {
  res.json((await q(`SELECT p.id, r.month, p.net::float FROM payslips p JOIN payroll_runs r ON r.id=p.run_id
    WHERE p.staff_id=$1 AND r.status='Finalized' ORDER BY r.month DESC`, [req.user.staff_id])).rows);
}));
app.get('/api/payslips/:id', auth(), wrap(async (req, res) => {
  const p = (await q('SELECT p.*, r.status run_status FROM payslips p JOIN payroll_runs r ON r.id=p.run_id WHERE p.id=$1', [req.params.id])).rows[0];
  if (!p) return bad(res, 'Not found', 404);
  if (!isHR(req.user) && !(p.staff_id === req.user.staff_id && p.run_status === 'Finalized')) return bad(res, 'Not allowed', 403);
  res.json({ id: p.id, status: p.run_status, ...p.data, firm: (await settings()).firmName });
}));

/* ---------------- reimbursements ---------------- */
app.get('/api/reimb', auth(), wrap(async (req, res) => {
  const u = req.user, scope = req.query.scope || 'mine';
  let where = 'r.staff_id=$1', p = [u.staff_id];
  if (scope === 'all' && isHR(u)) { where = 'true'; p = []; }
  else if (scope === 'team') { where = 'r.staff_id = ANY($1)'; p = [await teamIds(u)]; }
  res.json((await q(`SELECT r.*, to_char(expense_date,'YYYY-MM-DD') date, r.amount::float amount, s.code, s.data->'personal'->>'name' staff_name,
    f.name receipt_name, pr.month paid_month FROM reimbursements r JOIN staff s ON s.id=r.staff_id LEFT JOIN files f ON f.id=r.receipt_file_id
    LEFT JOIN payroll_runs pr ON pr.id=r.run_id WHERE ${where} ORDER BY r.created_at DESC LIMIT 500`, p)).rows);
}));
app.post('/api/reimb', auth(), upload.single('receipt'), wrap(async (req, res) => {
  const u = req.user; if (!u.staff_id) return bad(res, 'Your login is not linked to a staff record');
  const { category, amount, date, client, description } = req.body;
  if (!category || !(+amount > 0) || !date) return bad(res, 'Category, date and a positive amount are required');
  let fid = null;
  if (req.file) {
    if (!/^(application\/pdf|image\/)/.test(req.file.mimetype)) return bad(res, 'Receipt must be a PDF or image');
    fid = (await q('INSERT INTO files(staff_id,kind,name,mime,size,bytes,uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
      [u.staff_id, 'receipt', req.file.originalname, req.file.mimetype, req.file.size, req.file.buffer, u.id])).rows[0].id;
  }
  const s = (await q('SELECT data FROM staff WHERE id=$1', [u.staff_id])).rows[0];
  const status = s?.data?.manager_id ? 'Submitted' : 'Manager approved';
  const r = await q('INSERT INTO reimbursements(staff_id,category,amount,expense_date,client,description,receipt_file_id,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
    [u.staff_id, category, +amount, date, client || null, String(description || '').slice(0, 1000), fid, status]);
  await log(u, 'reimbursement', r.rows[0].id, 'submitted', `${category} Rs ${amount}`);
  res.json({ id: r.rows[0].id });
}));
app.post('/api/reimb/:id/decide', auth('hr', 'manager'), wrap(async (req, res) => {
  const r = (await q('SELECT * FROM reimbursements WHERE id=$1', [req.params.id])).rows[0];
  if (!r) return bad(res, 'Not found', 404);
  if (r.staff_id === req.user.staff_id) return bad(res, 'You cannot approve your own claim', 403);
  const approve = req.body.action === 'approve';
  if (r.status === 'Submitted' && isHR(req.user)) {
    await q('UPDATE reimbursements SET status=$1, manager_by=$2, manager_at=now(), finance_by=$2, finance_at=now(), comment=$3 WHERE id=$4', [approve ? 'Approved' : 'Rejected', req.user.id, req.body.comment || null, r.id]);
  } else if (r.status === 'Submitted') {
    if (!isHR(req.user) && !(await teamIds(req.user)).includes(r.staff_id)) return bad(res, 'Not your team member', 403);
    await q('UPDATE reimbursements SET status=$1, manager_by=$2, manager_at=now(), comment=$3 WHERE id=$4', [approve ? 'Manager approved' : 'Rejected', req.user.id, req.body.comment || null, r.id]);
  } else if (r.status === 'Manager approved') {
    if (!isHR(req.user)) return bad(res, 'Final approval is by HR / Finance', 403);
    await q('UPDATE reimbursements SET status=$1, finance_by=$2, finance_at=now(), comment=coalesce($3,comment) WHERE id=$4', [approve ? 'Approved' : 'Rejected', req.user.id, req.body.comment || null, r.id]);
  } else return bad(res, 'This claim is already ' + r.status.toLowerCase());
  await log(req.user, 'reimbursement', r.id, approve ? 'approved' : 'rejected', req.body.comment || '');
  res.json({ ok: 1 });
}));
app.get('/api/receipt/:rid', auth(), wrap(async (req, res) => {
  const r = (await q('SELECT staff_id, receipt_file_id FROM reimbursements WHERE id=$1', [req.params.rid])).rows[0];
  if (!r || !r.receipt_file_id || !(await canSee(req.user, r.staff_id))) return bad(res, 'Not found', 404);
  res.redirect('/api/files/' + r.receipt_file_id);
}));

/* ---------------- dashboard & audit ---------------- */
app.get('/api/dashboard', auth(), wrap(async (req, res) => {
  const u = req.user, out = {};
  if (isHR(u)) {
    const c = (await q(`SELECT count(*) FILTER (WHERE status<>'Left')::int total, count(*) FILTER (WHERE status IN ('Draft','Submitted','In progress'))::int onboarding,
      count(*) FILTER (WHERE status='Submitted')::int submitted, count(*) FILTER (WHERE data->>'doj' LIKE to_char(now(),'YYYY-MM')||'%')::int joining FROM staff`)).rows[0];
    Object.assign(out, c);
    out.leavePending = (await q("SELECT count(*)::int n FROM leave_requests WHERE status='Pending'")).rows[0].n;
    out.claimsPending = (await q("SELECT count(*)::int n FROM reimbursements WHERE status IN ('Submitted','Manager approved')")).rows[0].n;
    out.onLeaveToday = (await q(`SELECT s.data->'personal'->>'name' name, lt.name type FROM leave_requests lr JOIN staff s ON s.id=lr.staff_id JOIN leave_types lt ON lt.id=lr.type_id
      WHERE lr.status='Approved' AND current_date BETWEEN from_date AND to_date`)).rows;
    out.lastRun = (await q('SELECT month,status FROM payroll_runs ORDER BY month DESC LIMIT 1')).rows[0] || null;
    out.bySection = (await q("SELECT coalesce(data->>'section','Unassigned') section, count(*)::int n FROM staff WHERE status<>'Left' GROUP BY 1 ORDER BY 2 DESC")).rows;
  }
  if (u.role === 'manager') {
    const t = await teamIds(u);
    out.teamLeave = (await q("SELECT count(*)::int n FROM leave_requests WHERE status='Pending' AND staff_id = ANY($1)", [t])).rows[0].n;
    out.teamClaims = (await q("SELECT count(*)::int n FROM reimbursements WHERE status='Submitted' AND staff_id = ANY($1)", [t])).rows[0].n;
    out.teamSize = t.length;
  }
  res.json(out);
}));
app.get('/api/audit', auth('admin'), wrap(async (req, res) => res.json((await q('SELECT * FROM audit_log ORDER BY at DESC LIMIT 300')).rows)));

app.get('/healthz', (req, res) => res.send('ok'));
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') return bad(res, 'File is larger than 5 MB');
  if (err.status) return bad(res, err.message, err.status);
  console.error(err);
  bad(res, 'Something went wrong on the server', 500);
});

const PORT = process.env.PORT || 3000;
init(bcrypt).then(() => app.listen(PORT, () => console.log('HRM listening on ' + PORT)))
  .catch(e => { console.error('Startup failed', e); process.exit(1); });
