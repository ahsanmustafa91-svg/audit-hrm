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
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

/* ---------------- helpers ---------------- */
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const isHR = u => u && ['admin', 'hrmanager', 'hr'].includes(u.role);
const canApprove = u => u && ['admin', 'hrmanager'].includes(u.role);
const REG_TYPES = {
  ca_trainee: { name: 'CA Trainee', number: 'icap_crn', numberLabel: 'ICAP CRN (registration number)' },
  acca: { name: 'ACCA', number: 'acca_no', numberLabel: 'ACCA registration number' },
  employee: { name: 'Employee', number: null },
};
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
  if (roles.length && !roles.includes(req.user.role) && !(roles.includes('hr') && ['admin', 'hrmanager'].includes(req.user.role)) && !(roles.includes('hrmanager') && req.user.role === 'admin'))
    return bad(res, 'Not allowed', 403);
  next();
});

// who can see a staff record: HR, the person, or their reporting manager
async function canSee(u, staffId) {
  if (!Number.isInteger(+staffId) || !+staffId) return isHR(u) ? true : false;
  if (isHR(u) || u.staff_id === +staffId) return true;
  if (u.role === 'manager') {
    const r = await q(`SELECT 1 FROM staff WHERE id=$1 AND (NULLIF(NULLIF(data->>'manager_id',''),'null')::int=$2
      OR NULLIF(NULLIF(data->>'partner_id',''),'null')::int IN (SELECT id FROM partners WHERE signatory_user_id=$2))`, [staffId, u.id]);
    return !!r.rows[0];
  }
  return false;
}
const teamIds = async u => (await q("SELECT id FROM staff WHERE NULLIF(NULLIF(data->>'manager_id',''),'null')::int=$1", [u.id])).rows.map(r => r.id);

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
app.get('/api/me', auth(), wrap(async (req, res) => {
  const photo = req.user.staff_id ? (await q("SELECT id FROM files WHERE staff_id=$1 AND kind='photo' ORDER BY id DESC LIMIT 1", [req.user.staff_id])).rows[0]?.id || null : null;
  const st = req.user.staff_id ? (await q("SELECT category, data->>'exempt' exempt FROM staff WHERE id=$1", [req.user.staff_id])).rows[0] : null;
  const category = st?.category || null, exempt = st?.exempt === 'true';
  const interviews = (await q('SELECT count(*)::int n FROM interviews WHERE $1 = ANY(interviewers)', [req.user.id]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n;
  res.json({ ...pubUser(req.user), photo, category, interviews, exempt });
}));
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
  const type = REG_TYPES[req.body.category] ? req.body.category : null;
  if (!type) return bad(res, 'Choose how you are joining: CA Trainee, ACCA or Employee');
  const regNo = String(req.body.reg_no || '').trim().toUpperCase();
  if (REG_TYPES[type].number && !/^[A-Z0-9\-\/]{4,20}$/.test(regNo)) return bad(res, `Enter your ${REG_TYPES[type].numberLabel}`);
  if (regNo && (await q("SELECT 1 FROM staff WHERE data->'prof'->>$1 = $2", [REG_TYPES[type].number, regNo])).rows[0]) return bad(res, 'Someone has already registered with this registration number. Please contact HR.');
  const today = new Date().toISOString().slice(0, 10);
  const prof = REG_TYPES[type].number ? { [REG_TYPES[type].number]: regNo } : {};
  const st = await q('INSERT INTO staff(category,status,data) VALUES($1,$2,$3) RETURNING id', [type, 'Draft',
    JSON.stringify({ doj: today, personal: { name, email }, prof, nok: {}, contract: { status: type === 'employee' ? 'Probation' : 'Trainee (articles)', start: today }, forms: {}, policies: {}, it: {} })]);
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
  if (role && !['admin', 'hrmanager', 'hr', 'manager', 'employee', 'joiner'].includes(role)) return bad(res, 'Unknown role');
  if (req.body.name !== undefined || req.body.email !== undefined) {
    if (!canApprove(req.user)) return bad(res, 'Only an admin or HR Manager can change a login name or email', 403);
    const name = String(req.body.name || '').trim(), email = String(req.body.email || '').trim().toLowerCase();
    if (!name) return bad(res, 'Name is required');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad(res, 'Enter a valid email address');
    const tgt = (await q('SELECT role FROM users WHERE id=$1', [req.params.id])).rows[0];
    if (tgt?.role === 'admin' && req.user.role !== 'admin') return bad(res, 'Only an admin can change an admin login', 403);
    if ((await q('SELECT 1 FROM users WHERE lower(email)=$1 AND id<>$2', [email, req.params.id])).rows[0]) return bad(res, 'Another login already uses this email');
    await q('UPDATE users SET name=$1, email=$2 WHERE id=$3', [name, email, req.params.id]);
    await log(req.user, 'user', +req.params.id, 'login details changed', `${name} · ${email}`);
    return res.json({ ok: 1 });
  }
  if (role === 'hrmanager' && !canApprove(req.user)) return bad(res, 'Only an admin or HR Manager can make HR Managers', 403);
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
  else if (req.user.role === 'manager') r = await q(`SELECT * FROM staff WHERE id=$1 OR NULLIF(NULLIF(data->>'manager_id',''),'null')::int=$2
    OR (status<>'Left' AND NULLIF(NULLIF(data->>'partner_id',''),'null')::int IN (SELECT id FROM partners WHERE signatory_user_id=$2)) ORDER BY code`, [req.user.staff_id, req.user.id]);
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
  // self-service: staff (partners included) may update their own personal, contact, next of kin, education,
  // qualification, experience and reference details. Job, pay, bank and status fields stay with HR.
  if (!isHR(u) && own && u.role !== 'joiner' && cur.status !== 'Draft') {
    const SELF = ['personal', 'nok', 'education', 'quals', 'employment', 'references'], b = req.body || {};
    const data = { ...cur.data }; for (const k of SELF) if (b[k] !== undefined) data[k] = b[k];
    if (!String(data.personal?.name || '').trim()) return bad(res, 'Your name cannot be empty');
    if (data.personal?.cnic && !/^\d{5}-\d{7}-\d$/.test(data.personal.cnic)) return bad(res, 'CNIC must look like 42101-1234567-1');
    const changes = SELF.filter(k => JSON.stringify(data[k]) !== JSON.stringify(cur.data[k]));
    if (changes.length) {
      await q('UPDATE staff SET data=$1, updated_at=now() WHERE id=$2', [JSON.stringify(data), id]);
      await log(u, 'staff', id, 'details updated by the staff member', changes.join(', '));
      await q('UPDATE users SET name=$1 WHERE staff_id=$2', [data.personal.name.trim(), id]);
      const day = new Date().toISOString().slice(0, 10);
      for (const h of (await q("SELECT id FROM users WHERE active AND role='hrmanager'")).rows)
        await interviews.notify(h.id, { key: `self:${id}:${day}`, title: `${data.personal.name} updated their details`, body: 'Changed: ' + changes.join(', '), link: '#staff-' + id }).catch(() => {});
    }
    return res.json({ ok: 1, status: cur.status });
  }
  if (!isHR(u) && !(own && u.role === 'joiner' && cur.status === 'Draft')) return bad(res, 'Not allowed', 403);
  const { category, status, code, files, history, login, updated_at, id: _i, ...data } = req.body || {};
  let st = cur.status;
  if (isHR(u) && status) st = status;
  if (!isHR(u) && status === 'Submitted') st = 'Submitted';
  if (!isHR(u)) { data.code = undefined; data.policies = cur.data.policies; data.it = cur.data.it; data.manager_id = cur.data.manager_id; data.review = cur.data.review; data.partner_id = data.partner_id ?? cur.data.partner_id; }
  if (!isHR(u) && st === 'Submitted') data.submitted_at = new Date().toISOString();
  await q('UPDATE staff SET category=$1,status=$2,data=$3,updated_at=now() WHERE id=$4', [(isHR(u) && category) || cur.category, st, JSON.stringify(data), id]);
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
async function allotCode(staffId, manual, user) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN'); await c.query('SELECT pg_advisory_xact_lock(4242)');
    const r = (await c.query('SELECT * FROM staff WHERE id=$1', [staffId])).rows[0];
    if (!r) throw Object.assign(new Error('Not found'), { status: 404 });
    let code = String(manual || '').trim().toUpperCase();
    if (!code && r.code) { await c.query('COMMIT'); return r.code; }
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
    await log(user, 'staff', r.id, 'staff code allotted', code);
    return code;
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
app.post('/api/staff/:id/code', auth('hr'), wrap(async (req, res) => res.json({ code: await allotCode(req.params.id, req.body.code, req.user) })));
app.delete('/api/staff/:id/code', auth('hr'), wrap(async (req, res) => {
  await q('UPDATE staff SET code=NULL WHERE id=$1', [req.params.id]);
  await log(req.user, 'staff', +req.params.id, 'staff code released');
  res.json({ ok: 1 });
}));
app.post('/api/staff/:id/login', auth('hr'), wrap(async (req, res) => {
  const id = +req.params.id, email = String(req.body.email || '').trim().toLowerCase(), role = req.body.role || 'employee';
  if (!/^\S+@\S+\.\S+$/.test(email)) return bad(res, 'Enter a valid email');
  if (!['joiner', 'employee', 'manager', 'hr', 'hrmanager'].includes(role)) return bad(res, 'Unknown role');
  if (role === 'hrmanager' && !canApprove(req.user)) return bad(res, 'Only an admin or HR Manager can make HR Managers', 403);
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
  if (kind === 'photo') await q("UPDATE files SET kind='photo_old' WHERE staff_id=$1 AND kind='photo'", [id]);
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
  const { id, name, days, paid, category, active, trainee_pool } = req.body;
  if (!name) return bad(res, 'Name is required');
  if (id) await q('UPDATE leave_types SET name=$1,days=$2,paid=$3,category=$4,active=$5,trainee_pool=$7 WHERE id=$6', [name, +days || 0, !!paid, category || null, active !== false, id, trainee_pool !== false]);
  else await q('INSERT INTO leave_types(name,days,paid,category,trainee_pool) VALUES($1,$2,$3,$4,$5)', [name, +days || 0, !!paid, category || null, trainee_pool !== false]);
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

// CA trainees: ICAP gives one allowance for the whole training period (default 130 days) covering exam, sick and casual leave.
// Leave types ticked "counts toward the ICAP allowance" draw on that one pool from the start of the training contract.
async function traineePool(st) {
  if (st?.category !== 'ca_trainee') return null;
  const icap = (await settings()).development?.articles?.ICAP || {};
  const a = (await q("SELECT to_char(start_date,'YYYY-MM-DD') s FROM articles WHERE staff_id=$1", [st.id]).catch(() => ({ rows: [] }))).rows[0];
  return { days: +(icap.leave_days ?? 130), from: a?.s || st.data?.doj || '1900-01-01', label: 'ICAP leave allowance (whole training period)' };
}
async function balances(staffId, year) {
  const st = (await q('SELECT id, category, data FROM staff WHERE id=$1', [staffId])).rows[0];
  const types = (await q('SELECT * FROM leave_types WHERE active ORDER BY id')).rows.filter(t => !t.category || t.category.split(',').includes(st?.category));
  const used = (await q(`SELECT type_id, status, sum(days)::float d FROM leave_requests WHERE staff_id=$1 AND status IN ('Pending','Approved')
    AND extract(year from from_date)=$2 GROUP BY type_id,status`, [staffId, year])).rows;
  const pool = await traineePool(st), inPool = t => pool && t.paid && t.trainee_pool !== false;
  const pu = pool ? (await q(`SELECT type_id, status, sum(days)::float d FROM leave_requests WHERE staff_id=$1 AND status IN ('Pending','Approved') AND to_date >= $2 GROUP BY type_id,status`, [staffId, pool.from])).rows : [];
  const pooled = new Set(types.filter(inPool).map(t => t.id));
  const poolUsed = pu.filter(u => pooled.has(u.type_id)).reduce((a, b) => a + b.d, 0);
  return types.map(t => {
    const src = inPool(t) ? pu : used;
    const ap = src.filter(u => u.type_id === t.id && u.status === 'Approved').reduce((a, b) => a + b.d, 0);
    const pe = src.filter(u => u.type_id === t.id && u.status === 'Pending').reduce((a, b) => a + b.d, 0);
    if (inPool(t)) return { type_id: t.id, name: t.name, paid: true, entitlement: pool.days, taken: ap, pending: pe, balance: Math.max(0, pool.days - poolUsed), pool: pool.label, pool_used: poolUsed };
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
  if (b.paid && days > b.balance) return bad(res, b.pool ? `Only ${b.balance} day(s) left of the ICAP leave allowance (${b.entitlement} days for the whole training period)` : `Only ${b.balance} day(s) of ${b.name} remaining`);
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

/* ---------------- payroll (pk-accounting rules, see payroll.js) ---------------- */
const payroll = require('./payroll')(app, { q, pool, auth, wrap, bad, log, settings, isHR });
const attendance = require('./attendance')(app, { q, pool, auth, wrap, bad, log, settings, isHR });
const lifecycle = require('./lifecycle')(app, { q, pool, auth, wrap, bad, log, settings, isHR, canApprove });
const tasks = require('./tasks')(app, { q, auth, wrap, settings, canApprove });
require('./partner')(app, { q, auth, wrap, bad, settings, isHR });
const exitsMod = require('./exit')(app, { q, pool, auth, wrap, bad, log, settings, isHR, canApprove, balances });
const timesheets = require('./timesheets')(app, { q, auth, wrap, bad, log, isHR });
const dev = require('./development')(app, { q, auth, wrap, bad, log, settings, isHR });
const comms = require('./comms')(app, { q, auth, wrap, bad, log, settings, isHR, secret: SECRET, tasks });
const interviews = require('./interviews')(app, { q, auth, wrap, bad, log, upload, sendTo: comms.sendTo });
const todos = require('./todos')(app, { q, auth, wrap, bad, log, notify: interviews.notify });
const inc = require('./increments')(app, { q, pool, auth, wrap, bad, log, settings, isHR, canApprove });
const ot = require('./overtime')(app, { q, auth, wrap, bad, log, settings, isHR, canApprove });
const reports = require('./reports')(app, { q, auth, wrap, bad, log, settings, isHR, canApprove, dev, ot });
const onboarding = require('./onboarding')(app, { q, pool, auth, wrap, bad, log, settings, isHR, canApprove, allotCode, REG_TYPES, upload });
require('./demo')(app, { q, pool, auth, wrap, bad, log, settings, bcrypt, payroll, attendance });
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };

/* ---------------- reimbursements ---------------- */
app.get('/api/reimb', auth(), wrap(async (req, res) => {
  const u = req.user, scope = req.query.scope || 'mine';
  let where = 'r.staff_id=$1', p = [u.staff_id];
  if (scope === 'all' && isHR(u)) { where = 'true'; p = []; }
  else if (scope === 'team') { where = 'r.staff_id = ANY($1)'; p = [await teamIds(u)]; }
  res.json((await q(`SELECT r.*, to_char(expense_date,'YYYY-MM-DD') date, r.amount::float amount, s.code, s.data->'personal'->>'name' staff_name,
    f.name receipt_name, to_char(pr.month,'YYYY-MM') paid_month FROM reimbursements r JOIN staff s ON s.id=r.staff_id LEFT JOIN files f ON f.id=r.receipt_file_id
    LEFT JOIN pay_runs pr ON pr.id=r.run_id WHERE ${where} ORDER BY r.created_at DESC LIMIT 500`, p)).rows);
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
    out.lastRun = (await q("SELECT to_char(month,'YYYY-MM') AS month, status FROM pay_runs ORDER BY month DESC LIMIT 1")).rows[0] || null;
    out.bySection = (await q("SELECT coalesce(split_part(data->>'section',' › ',1),'Unassigned') section, count(*)::int n FROM staff WHERE status<>'Left' GROUP BY 1 ORDER BY 2 DESC")).rows;
    out.byCategory = (await q("SELECT category, count(*)::int n FROM staff WHERE status<>'Left' GROUP BY 1 ORDER BY 2 DESC")).rows;
    out.bySub = (await q(`SELECT coalesce(nullif(split_part(data->>'section',' › ',2),''),'Other') sub, count(*)::int n FROM staff WHERE status<>'Left' GROUP BY 1 ORDER BY 2 DESC`)).rows;
    out.lastMonthTotal = (await q(`SELECT count(*)::int n FROM staff WHERE status<>'Left' AND coalesce(data->>'doj','') < to_char(date_trunc('month', now()),'YYYY-MM-DD')`)).rows[0].n;
    // attendance rate per month (last 6): marked days ÷ (active staff × working days that had any attendance)
    out.attRate = (await q(`WITH m AS (SELECT generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month')::date m)
      SELECT to_char(m.m,'Mon') label, to_char(m.m,'YYYY-MM') AS month,
        (SELECT count(*) FROM attendance a WHERE date_trunc('month', a.date)=m.m)::int marked,
        (SELECT count(DISTINCT a.date) FROM attendance a WHERE date_trunc('month', a.date)=m.m)::int days FROM m ORDER BY m.m`)).rows
      .map(r => ({ ...r, rate: r.days && c.total ? Math.min(100, Math.round(r.marked / (r.days * c.total) * 100)) : 0 }));
    const t = (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD') d")).rows[0].d;
    out.markedToday = (await q('SELECT count(*)::int n FROM attendance WHERE date=$1', [t])).rows[0].n;
    out.birthdays = (await q(`SELECT id, data->'personal'->>'name' name, data->>'designation' designation, data->'personal'->>'dob' dob,
      ((make_date(extract(year from now())::int, substr(data->'personal'->>'dob',6,2)::int, least(substr(data->'personal'->>'dob',9,2)::int, 28)) - current_date + 365) % 365) days_to
      FROM staff WHERE status<>'Left' AND data->'personal'->>'dob' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' ORDER BY days_to LIMIT 4`)).rows;
    out.leaveList = (await q(`SELECT lr.id, s.id staff_id, s.data->'personal'->>'name' name, s.data->>'designation' designation, lt.name type, to_char(lr.from_date,'DD Mon') f, to_char(lr.to_date,'DD Mon') t, lr.days
      FROM leave_requests lr JOIN staff s ON s.id=lr.staff_id JOIN leave_types lt ON lt.id=lr.type_id WHERE lr.status='Pending' ORDER BY lr.created_at LIMIT 4`)).rows;
    out.payRuns = (await q(`SELECT r.id, to_char(r.month,'Mon YYYY') AS month, r.status, coalesce(sum(l.net),0)::float net, count(l.id)::int n FROM pay_runs r LEFT JOIN pay_lines l ON l.run_id=r.id GROUP BY r.id ORDER BY r.month DESC LIMIT 3`)).rows;
  }
  if (u.role === 'manager') {
    const t = await teamIds(u);
    out.teamLeave = (await q("SELECT count(*)::int n FROM leave_requests WHERE status='Pending' AND staff_id = ANY($1)", [t])).rows[0].n;
    out.teamClaims = (await q("SELECT count(*)::int n FROM reimbursements WHERE status='Submitted' AND staff_id = ANY($1)", [t])).rows[0].n;
    out.teamSize = t.length;
  }
  res.json(out);
}));
// interactive HR dashboard: one call, filterable by partner group and period
app.get('/api/dashboard/live', auth('hr'), wrap(async (req, res) => {
  const P = +req.query.partner || null, months = Math.min(12, Math.max(3, +req.query.months || 6));
  const PF = P ? `AND NULLIF(NULLIF(s.data->>'partner_id',''),'null')::int = ${P}` : '';
  const t = (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD') d")).rows[0].d, S = await settings();
  const wk = (S.weekend || [0, 6]).includes(new Date(t + 'T00:00:00Z').getUTCDay()), hol = (await q('SELECT name FROM holidays WHERE date=$1', [t])).rows[0]?.name || null;
  const startT = (S.attendance?.start_time || '09:00');
  // everyone active, with today's status
  const people = (await q(`SELECT s.id, s.code, s.category, s.status, s.data->>'exempt' exempt, s.data->'personal'->>'name' name, s.data->>'designation' designation, s.data->>'doj' doj,
      coalesce(split_part(s.data->>'section',' › ',1),'Unassigned') partner, coalesce(nullif(split_part(s.data->>'section',' › ',2),''),'Other') sub,
      (SELECT f.id FROM files f WHERE f.staff_id=s.id AND f.kind='photo' ORDER BY f.id DESC LIMIT 1) photo,
      to_char(a.in_at AT TIME ZONE 'Asia/Karachi','HH24:MI') in_time, to_char(a.out_at AT TIME ZONE 'Asia/Karachi','HH24:MI') out_time, a.late, li.name place,
      (SELECT lt.name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id WHERE lr.staff_id=s.id AND lr.status='Approved' AND $1::date BETWEEN lr.from_date AND lr.to_date LIMIT 1) on_leave,
      (SELECT c.name FROM deployments d JOIN clients c ON c.id=d.client_id WHERE d.staff_id=s.id AND $1::date BETWEEN d.from_date AND d.to_date ORDER BY d.id DESC LIMIT 1) client
    FROM staff s LEFT JOIN attendance a ON a.staff_id=s.id AND a.date=$1::date LEFT JOIN locations li ON li.id=a.in_loc_id
    WHERE s.status <> 'Left' ${PF} ORDER BY name`, [t])).rows
    .map(p => ({ ...p, today: p.exempt === 'true' ? 'off' : p.on_leave ? 'leave' : p.in_time ? (p.late ? 'late' : 'in') : ['Draft', 'Submitted'].includes(p.status) ? 'joining' : (wk || hol) ? 'off' : 'missing' }));
  const active = people.filter(p => !['Draft', 'Submitted'].includes(p.status));
  const ids = active.map(p => p.id);
  const att = (await q(`WITH m AS (SELECT generate_series(date_trunc('month', now()) - make_interval(months => $2::int - 1), date_trunc('month', now()), interval '1 month')::date m)
    SELECT to_char(m.m,'Mon') label, to_char(m.m,'YYYY-MM') AS month,
      (SELECT count(*) FROM attendance a WHERE date_trunc('month', a.date)=m.m AND a.staff_id = ANY($1))::int marked,
      (SELECT count(*) FROM attendance a WHERE date_trunc('month', a.date)=m.m AND a.staff_id = ANY($1) AND a.late)::int late,
      (SELECT count(DISTINCT a.date) FROM attendance a WHERE date_trunc('month', a.date)=m.m)::int days,
      (SELECT count(*) FROM staff s WHERE (s.data->>'doj') LIKE to_char(m.m,'YYYY-MM')||'%' ${PF})::int joiners,
      (SELECT count(*) FROM staff s WHERE (s.data->>'exit_date') LIKE to_char(m.m,'YYYY-MM')||'%' ${PF})::int leavers FROM m ORDER BY m.m`, [ids, months])).rows
    .map(r => ({ ...r, rate: r.days && ids.length ? Math.min(100, Math.round(r.marked / (r.days * ids.length) * 100)) : 0 }));
  const leave = (await q(`SELECT lr.id, s.id staff_id, s.data->'personal'->>'name' name, s.data->>'designation' designation, lt.name type, to_char(lr.from_date,'DD Mon') f, to_char(lr.to_date,'DD Mon') t, lr.days::float days, lr.reason,
      mu.name with_name FROM leave_requests lr JOIN staff s ON s.id=lr.staff_id JOIN leave_types lt ON lt.id=lr.type_id LEFT JOIN users mu ON mu.id = NULLIF(NULLIF(s.data->>'manager_id',''),'null')::int
    WHERE lr.status='Pending' ${PF} ORDER BY lr.from_date LIMIT 8`)).rows;
  const claims = (await q(`SELECT r.id, s.id staff_id, s.data->'personal'->>'name' name, r.category, r.amount::float amount, r.status, to_char(r.expense_date,'DD Mon') d, r.description, r.receipt_file_id
    FROM reimbursements r JOIN staff s ON s.id=r.staff_id WHERE r.status IN ('Submitted','Manager approved') ${PF} ORDER BY r.created_at LIMIT 8`)).rows;
  const birthdays = (await q(`SELECT s.id, s.data->'personal'->>'name' name, s.data->>'designation' designation, s.data->'personal'->>'dob' dob,
      ((make_date(extract(year from now())::int, substr(s.data->'personal'->>'dob',6,2)::int, least(substr(s.data->'personal'->>'dob',9,2)::int, 28)) - current_date + 365) % 365) days_to
    FROM staff s WHERE s.status<>'Left' ${PF} AND s.data->'personal'->>'dob' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' ORDER BY days_to LIMIT 5`)).rows;
  const payRuns = (await q(`SELECT r.id, to_char(r.month,'Mon YYYY') AS month, r.status, coalesce(sum(l.net),0)::float net, count(l.id)::int n FROM pay_runs r LEFT JOIN pay_lines l ON l.run_id=r.id
    LEFT JOIN staff s ON s.id=l.staff_id WHERE true ${PF.replace('AND', 'AND (l.id IS NULL OR')}${P ? ')' : ''} GROUP BY r.id ORDER BY r.month DESC LIMIT 4`)).rows;
  const lastMonthTotal = active.filter(p => !p.doj || p.doj < t.slice(0, 8) + '01').length;
  res.json({ today: t, non_working: hol || (wk ? 'Weekend' : null), start_time: startT, months, people, attRate: att, leave, claims, birthdays, payRuns, lastMonthTotal,
    groups: (await q('SELECT id, name FROM partners WHERE active ORDER BY sort_order, name')).rows, updated: new Date().toISOString() });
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
init(bcrypt).then(async () => {
  if ((await q("SELECT to_regclass('payroll_runs') t")).rows[0].t) {
    await q('UPDATE reimbursements SET run_id=NULL WHERE run_id IS NOT NULL');
    await q('DROP TABLE IF EXISTS payslips; DROP TABLE IF EXISTS payroll_runs;');
    console.log('Old payroll tables replaced by the new payroll module');
  }
  await payroll.init();
  await attendance.init();
  await q(require('./onboarding').SCHEMA);
  await lifecycle.init();
  await tasks.init();
  await exitsMod.init(); await timesheets.init(); await dev.init(); await comms.init(); await interviews.init(); await todos.init(); await reports.init(); await ot.init(); await inc.init();
  await require('./cleanstart')({ q, settings });
  await require('./seedpartner')({ q, settings, allotCode, DEFAULT_SUBS: attendance.DEFAULT_SUBS });
  await q("UPDATE interviews SET category='ACCA' WHERE category='ACCA Trainee'").catch(() => {});
  const sd = require('./studydocs')(q, settings);
  // build the standard study-pack PDFs after the server is up, so a slow instance never blocks startup
  setTimeout(() => { const t0 = Date.now(); sd.seed().then(n => n && console.log(`Study pack: ${n} standard documents added in ${Date.now() - t0} ms`)).catch(e => console.error('Study pack documents failed:', e.message)); }, 3000);
  app.post('/api/study/standard', auth('hrmanager'), wrap(async (req, res) => res.json({ updated: await sd.seed(true) })));
  // registration types replace the old 'trainee' category
  await q("UPDATE staff SET category='acca' WHERE category='trainee' AND (data->>'designation' ILIKE '%acca%')");
  await q("UPDATE staff SET category='ca_trainee' WHERE category='trainee'");
  await q("UPDATE leave_types SET category='ca_trainee,acca' WHERE category='trainee'");
  // CA trainee rules (Dec 2026): one ICAP leave allowance, no separate annual leave, 2-month probation
  await q('ALTER TABLE leave_types ADD COLUMN IF NOT EXISTS trainee_pool BOOLEAN DEFAULT true');
  if ((await q("INSERT INTO settings(key,value) VALUES('mig_ca_trainee_v1','true') ON CONFLICT(key) DO NOTHING RETURNING key")).rows[0]) {
    await q("UPDATE leave_types SET trainee_pool=false WHERE name ILIKE 'maternity%'");
    await q("UPDATE leave_types SET category='employee,acca' WHERE name ILIKE 'annual%' AND category IS NULL");
    await q(`UPDATE staff SET data = jsonb_set(data, '{contract,probation}', '"2"') WHERE category='ca_trainee' AND coalesce(data->'contract'->>'probation','3') IN ('3','')
      AND coalesce(data->>'probation_cleared_on','')='' AND NOT EXISTS (SELECT 1 FROM probation_cases c WHERE c.staff_id=staff.id) AND data ? 'contract'`);
  }
}).then(() => app.listen(PORT, () => console.log('HRM listening on ' + PORT)))
  .catch(e => { console.error('Startup failed', e); process.exit(1); });
