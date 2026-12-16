/* Organisation (partners → sub-sections), clients and their sites, team deployments, and GPS attendance.

Attendance is marked from the phone's GPS. It is accepted only within the radius (default 1 km) of the firm's office or
of a client site the person is deployed to that day. Every mark keeps the position, the GPS accuracy, the place matched
and the distance, so HR can check it. People who could not mark (no signal, forgot) ask for a correction, which their
manager or HR approves. */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS partners(id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, head_name TEXT DEFAULT '', sort_order INT DEFAULT 10,
  active BOOLEAN DEFAULT true, demo BOOLEAN DEFAULT false);
CREATE TABLE IF NOT EXISTS subsections(id SERIAL PRIMARY KEY, partner_id INT NOT NULL REFERENCES partners(id) ON DELETE CASCADE, name TEXT NOT NULL,
  active BOOLEAN DEFAULT true, UNIQUE(partner_id, name));
CREATE TABLE IF NOT EXISTS clients(id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, industry TEXT DEFAULT '', partner_id INT REFERENCES partners(id) ON DELETE SET NULL,
  contact_name TEXT DEFAULT '', contact_phone TEXT DEFAULT '', active BOOLEAN DEFAULT true, demo BOOLEAN DEFAULT false, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS locations(id SERIAL PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('office','client')), client_id INT REFERENCES clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL, address TEXT DEFAULT '', lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL, radius_m INT NOT NULL DEFAULT 1000,
  map_url TEXT DEFAULT '', active BOOLEAN DEFAULT true);
CREATE TABLE IF NOT EXISTS deployments(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  client_id INT NOT NULL REFERENCES clients(id) ON DELETE CASCADE, location_id INT REFERENCES locations(id) ON DELETE SET NULL,
  engagement TEXT DEFAULT '', role TEXT DEFAULT 'Team member', from_date DATE NOT NULL, to_date DATE NOT NULL, notes TEXT DEFAULT '',
  created_by INT, created_at TIMESTAMPTZ DEFAULT now(), CHECK (to_date >= from_date));
CREATE TABLE IF NOT EXISTS attendance(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, date DATE NOT NULL,
  in_at TIMESTAMPTZ, in_lat DOUBLE PRECISION, in_lng DOUBLE PRECISION, in_acc DOUBLE PRECISION, in_loc_id INT REFERENCES locations(id) ON DELETE SET NULL, in_dist INT,
  out_at TIMESTAMPTZ, out_lat DOUBLE PRECISION, out_lng DOUBLE PRECISION, out_acc DOUBLE PRECISION, out_loc_id INT REFERENCES locations(id) ON DELETE SET NULL, out_dist INT,
  late BOOLEAN DEFAULT false, source TEXT DEFAULT 'gps', notes TEXT DEFAULT '', UNIQUE(staff_id, date));
CREATE TABLE IF NOT EXISTS attendance_requests(id SERIAL PRIMARY KEY, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE, date DATE NOT NULL,
  in_time TEXT NOT NULL, out_time TEXT, location_id INT REFERENCES locations(id) ON DELETE SET NULL, reason TEXT NOT NULL, status TEXT DEFAULT 'Pending',
  decided_by INT, decided_at TIMESTAMPTZ, comment TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS attendance_date ON attendance(date);
CREATE INDEX IF NOT EXISTS deployments_dates ON deployments(from_date, to_date);
`;
const DEFAULT_ATT = { start_time: '09:30', end_time: '18:30', day_hours: 9, grace_min: 15, default_radius: 1000, max_accuracy: 1000, timezone: 'Asia/Karachi' };
const DEFAULT_SUBS = ['External Audit', 'Internal Audit', 'Advisory'];
const OFFICE = { name: 'Head Office', address: '1st & 3rd Floor, Modern Motors House, Beaumont Road, Civil Lines, Karachi', lat: 24.845856, lng: 67.023893, map_url: 'https://share.google/CAAOpdnSb38jqXKaR' };

function haversine(a, b, c, d) {
  const R = 6371000, t = x => x * Math.PI / 180;
  const dl = t(c - a), dg = t(d - b);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(dg / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
function localNow(tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const localTime = (ts, tz) => ts ? new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts)) : null;
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };

module.exports = function register(app, { q, pool, auth, wrap, bad, log, settings, isHR }) {
  const hr = auth('hr'), mgr = auth('hr', 'manager');
  async function AS() { const s = await settings(); return { ...DEFAULT_ATT, ...(s.attendance || {}) }; }
  const teamIds = async u => (await q("SELECT id FROM staff WHERE NULLIF(NULLIF(data->>'manager_id',''),'null')::int=$1", [u.id])).rows.map(r => r.id);
  const scopeIds = async u => isHR(u) ? null : [...await teamIds(u), u.staff_id].filter(Boolean);

  /* ---------- organisation ---------- */
  app.get('/api/org', auth(), wrap(async (req, res) => {
    const ps = (await q('SELECT * FROM partners ORDER BY sort_order, name')).rows;
    const ss = (await q('SELECT * FROM subsections ORDER BY id')).rows;
    res.json(ps.map(p => ({ ...p, subs: ss.filter(s => s.partner_id === p.id) })));
  }));
  // partners do not mark attendance, fill timesheets or read the study pack: flag their staff files as exempt
  async function syncExempt() {
    await q(`UPDATE staff SET data = data || '{"exempt":"true"}' WHERE id IN (SELECT u.staff_id FROM partners p JOIN users u ON u.id=p.signatory_user_id WHERE p.active AND u.staff_id IS NOT NULL) AND coalesce(data->>'exempt','')<>'true'`);
    await q(`UPDATE staff SET data = data - 'exempt' WHERE data->>'exempt'='true' AND id NOT IN (SELECT u.staff_id FROM partners p JOIN users u ON u.id=p.signatory_user_id WHERE p.active AND u.staff_id IS NOT NULL)`);
  }
  setTimeout(() => syncExempt().catch(e => console.error('exempt sync', e.message)), 2500);
  app.post('/api/org/partners', hr, wrap(async (req, res) => {
    const { id, name, head_name, sort_order, active, signatory_user_id } = req.body || {};
    if (!String(name || '').trim()) return bad(res, 'Name is required');
    try {
      if (id) await q('UPDATE partners SET name=$1, head_name=$2, sort_order=$3, active=$4, signatory_user_id=$6 WHERE id=$5', [name.trim(), head_name || '', +sort_order || 10, active !== false, id, signatory_user_id || null]);
      else {
        const p = (await q('INSERT INTO partners(name, head_name, sort_order, signatory_user_id) VALUES($1,$2,$3,$4) RETURNING id', [name.trim(), head_name || '', +sort_order || 10, signatory_user_id || null])).rows[0];
        for (const s of DEFAULT_SUBS) await q('INSERT INTO subsections(partner_id, name) VALUES($1,$2)', [p.id, s]);
      }
    } catch (e) { if (e.code === '23505') return bad(res, 'That name is already used'); throw e; }
    await log(req.user, 'org', id || null, id ? 'partner updated' : 'partner added', name);
    await syncExempt();
    res.json({ ok: 1 });
  }));
  app.post('/api/org/subsections', hr, wrap(async (req, res) => {
    const { id, partner_id, name, active } = req.body || {};
    if (!String(name || '').trim() || (!id && !partner_id)) return bad(res, 'Name is required');
    try {
      if (id) await q('UPDATE subsections SET name=$1, active=$2 WHERE id=$3', [name.trim(), active !== false, id]);
      else await q('INSERT INTO subsections(partner_id, name) VALUES($1,$2)', [partner_id, name.trim()]);
    } catch (e) { if (e.code === '23505') return bad(res, 'That sub-section already exists for this partner'); throw e; }
    await log(req.user, 'org', id || null, id ? 'sub-section updated' : 'sub-section added', name);
    res.json({ ok: 1 });
  }));

  /* ---------- clients & sites ---------- */
  app.get('/api/clients', mgr, wrap(async (req, res) => {
    const cs = (await q(`SELECT c.*, p.name partner_name FROM clients c LEFT JOIN partners p ON p.id=c.partner_id ORDER BY c.active DESC, c.name`)).rows;
    const ls = (await q('SELECT * FROM locations WHERE kind=$1 ORDER BY id', ['client'])).rows;
    const today = localNow((await AS()).timezone).date;
    const dep = (await q('SELECT client_id, count(DISTINCT staff_id)::int n FROM deployments WHERE $1 BETWEEN from_date AND to_date GROUP BY client_id', [today])).rows;
    res.json(cs.map(c => ({ ...c, sites: ls.filter(l => l.client_id === c.id), deployed_today: dep.find(d => d.client_id === c.id)?.n || 0 })));
  }));
  app.post('/api/clients', hr, wrap(async (req, res) => {
    const b = req.body || {};
    if (!String(b.name || '').trim()) return bad(res, 'Client name is required');
    let id = b.id;
    try {
      if (id) await q('UPDATE clients SET name=$1, industry=$2, partner_id=$3, contact_name=$4, contact_phone=$5, active=$6 WHERE id=$7', [b.name.trim(), b.industry || '', b.partner_id || null, b.contact_name || '', b.contact_phone || '', b.active !== false, id]);
      else id = (await q('INSERT INTO clients(name, industry, partner_id, contact_name, contact_phone) VALUES($1,$2,$3,$4,$5) RETURNING id', [b.name.trim(), b.industry || '', b.partner_id || null, b.contact_name || '', b.contact_phone || ''])).rows[0].id;
    } catch (e) { if (e.code === '23505') return bad(res, 'A client with that name already exists'); throw e; }
    await log(req.user, 'client', id, b.id ? 'updated' : 'added', b.name);
    res.json({ id });
  }));
  // read coordinates from a Google Maps link, including short share links (share.google, maps.app.goo.gl, goo.gl)
  // that carry no coordinates themselves: follow their redirects on the server and look in the final address or page
  const GEO_HOSTS = /(^|\.)(share\.google|goo\.gl|g\.co|google\.[a-z.]+)$/i;
  const coordsIn = t => { t = String(t || '').replace(/%2C/gi, ','); try { t = decodeURIComponent(t); } catch {}
    const m = t.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) || t.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/) || t.match(/[?&](?:q|query|ll|center|destination)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/) || t.match(/\[null,null,(-?\d{1,2}\.\d{4,}),(-?\d{1,3}\.\d{4,})\]/);
    return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 ? { lat: +(+m[1]).toFixed(6), lng: +(+m[2]).toFixed(6) } : null; };
  app.get('/api/geo/resolve', hr, wrap(async (req, res) => {
    let url = String(req.query.url || '').trim(), hops = 0, html = '';
    const ok = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && GEO_HOSTS.test(x.hostname); } catch { return false; } };
    if (!ok(url)) return bad(res, 'Paste a Google Maps link');
    const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'en' };
    try {
      while (hops++ < 8) {
        const found = coordsIn(url); if (found) return res.json({ ...found, url });
        const r = await fetch(url, { redirect: 'manual', headers, signal: AbortSignal.timeout(8000) });
        const next = r.headers.get('location');
        if (r.status >= 300 && r.status < 400 && next) { const u = new URL(next, url).toString(); if (!ok(u)) break; url = u; continue; }
        if (r.ok) html = (await r.text()).slice(0, 800000);
        break;
      }
    } catch (e) { return bad(res, 'Could not open the link from the server. Paste the coordinates or use your current location instead.'); }
    const found = coordsIn(url) || coordsIn(html);
    let place = ''; try { const u = new URL(url); if (/google\./.test(u.hostname) && u.pathname === '/search') place = u.searchParams.get('q') || ''; } catch {}
    if (!found && place) return bad(res, `This link opens Google's listing for "${place}", which has no exact point. In Google Maps, press and hold the building's pin and paste the coordinates shown (e.g. 24.84586, 67.02389), or press "Use my current location" while at the office.`);
    if (!found) return bad(res, 'That link does not give an exact point. Open it in Google Maps, press and hold the pin, and paste the coordinates shown (e.g. 24.84586, 67.02389).');
    res.json({ ...found, url });
  }));
  app.get('/api/locations', auth(), wrap(async (req, res) => {
    res.json((await q('SELECT l.*, c.name client_name FROM locations l LEFT JOIN clients c ON c.id=l.client_id ORDER BY l.kind DESC, c.name NULLS FIRST, l.name')).rows);
  }));
  app.post('/api/locations', hr, wrap(async (req, res) => {
    const b = req.body || {}, A = await AS();
    const lat = +b.lat, lng = +b.lng, radius = Math.round(+b.radius_m || A.default_radius);
    if (!String(b.name || '').trim() || !(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180) || !b.lat || !b.lng) return bad(res, 'Name, latitude and longitude are required');
    if (radius < 50 || radius > 20000) return bad(res, 'Radius must be between 50 m and 20 km');
    if (!['office', 'client'].includes(b.kind)) return bad(res, 'Unknown location type');
    if (b.kind === 'client' && !b.client_id) return bad(res, 'Choose the client');
    if (b.id) await q('UPDATE locations SET kind=$1, client_id=$2, name=$3, address=$4, lat=$5, lng=$6, radius_m=$7, map_url=$8, active=$9 WHERE id=$10',
      [b.kind, b.kind === 'client' ? b.client_id : null, b.name.trim(), b.address || '', lat, lng, radius, b.map_url || '', b.active !== false, b.id]);
    else await q('INSERT INTO locations(kind, client_id, name, address, lat, lng, radius_m, map_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [b.kind, b.kind === 'client' ? b.client_id : null, b.name.trim(), b.address || '', lat, lng, radius, b.map_url || '']);
    await log(req.user, 'location', b.id || null, b.id ? 'updated' : 'added', `${b.name} (${lat.toFixed(5)}, ${lng.toFixed(5)}, ${radius} m)`);
    res.json({ ok: 1 });
  }));

  /* ---------- deployments ---------- */
  app.get('/api/deployments', mgr, wrap(async (req, res) => {
    const ids = await scopeIds(req.user);
    const when = req.query.date || null;
    res.json((await q(`SELECT d.*, to_char(d.from_date,'YYYY-MM-DD') from_date, to_char(d.to_date,'YYYY-MM-DD') to_date, c.name client_name, l.name site_name,
      s.code, s.data->'personal'->>'name' staff_name, s.data->>'section' section FROM deployments d JOIN clients c ON c.id=d.client_id
      LEFT JOIN locations l ON l.id=d.location_id JOIN staff s ON s.id=d.staff_id
      WHERE ($1::int[] IS NULL OR d.staff_id = ANY($1)) AND ($2::date IS NULL OR $2::date BETWEEN d.from_date AND d.to_date) AND ($3::int IS NULL OR d.client_id=$3)
      ORDER BY d.to_date >= current_date DESC, d.from_date DESC, c.name, s.code`, [ids, when, req.query.client || null])).rows);
  }));
  app.post('/api/deployments', mgr, wrap(async (req, res) => {
    const b = req.body || {};
    const staff = Array.isArray(b.staff_ids) ? b.staff_ids.map(Number) : [Number(b.staff_id)];
    if (!staff.length || staff.some(x => !x) || !b.client_id || !b.from_date || !b.to_date || b.to_date < b.from_date) return bad(res, 'Choose the team, the client and valid dates');
    if (!isHR(req.user)) { const t = await teamIds(req.user); if (staff.some(s => !t.includes(s))) return bad(res, 'You can only deploy people in your team', 403); }
    const site = b.location_id || (await q("SELECT id FROM locations WHERE client_id=$1 AND active ORDER BY id LIMIT 1", [b.client_id])).rows[0]?.id || null;
    if (!site) return bad(res, 'Add a site (address and GPS point) for this client first');
    for (const s of staff) await q('INSERT INTO deployments(staff_id, client_id, location_id, engagement, role, from_date, to_date, notes, created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [s, b.client_id, site, b.engagement || '', b.role || 'Team member', b.from_date, b.to_date, b.notes || '', req.user.id]);
    await log(req.user, 'deployment', +b.client_id, 'team deployed', `${staff.length} staff, ${b.from_date} → ${b.to_date} ${b.engagement || ''}`);
    res.json({ ok: 1 });
  }));
  app.delete('/api/deployments/:id', mgr, wrap(async (req, res) => {
    const d = (await q('SELECT * FROM deployments WHERE id=$1', [req.params.id])).rows[0];
    if (!d) return bad(res, 'Not found', 404);
    if (!isHR(req.user) && !(await teamIds(req.user)).includes(d.staff_id)) return bad(res, 'Not allowed', 403);
    await q('DELETE FROM deployments WHERE id=$1', [d.id]);
    await log(req.user, 'deployment', d.client_id, 'deployment removed', `staff #${d.staff_id}`);
    res.json({ ok: 1 });
  }));

  /* ---------- marking attendance ---------- */
  async function allowedFor(staffId, date) {
    const office = (await q("SELECT * FROM locations WHERE kind='office' AND active")).rows.map(l => ({ ...l, why: 'Firm office' }));
    const deps = (await q(`SELECT l.*, c.name client_name, d.engagement FROM deployments d JOIN locations l ON l.id=d.location_id JOIN clients c ON c.id=d.client_id
      WHERE d.staff_id=$1 AND $2 BETWEEN d.from_date AND d.to_date AND l.active`, [staffId, date])).rows.map(l => ({ ...l, why: `Deployed: ${l.client_name}${l.engagement ? ' — ' + l.engagement : ''}` }));
    const seen = new Set(); return [...office, ...deps].filter(l => !seen.has(l.id) && seen.add(l.id));
  }
  const pub = l => ({ id: l.id, kind: l.kind, name: l.client_name && l.kind === 'client' ? `${l.client_name} — ${l.name}` : l.name, address: l.address, lat: l.lat, lng: l.lng, radius_m: l.radius_m, why: l.why });
  const recOut = (r, tz) => r && ({ date: typeof r.date === 'string' ? r.date : r.date.toISOString().slice(0, 10), in_time: localTime(r.in_at, tz), out_time: localTime(r.out_at, tz), late: r.late, source: r.source,
    in_place: r.in_place, out_place: r.out_place, in_dist: r.in_dist, out_dist: r.out_dist, in_acc: r.in_acc, notes: r.notes });
  const recQ = `SELECT a.*, to_char(a.date,'YYYY-MM-DD') date, li.name in_place, lo.name out_place FROM attendance a LEFT JOIN locations li ON li.id=a.in_loc_id LEFT JOIN locations lo ON lo.id=a.out_loc_id`;

  app.get('/api/attendance/me', auth(), wrap(async (req, res) => {
    const A = await AS(); const now = localNow(A.timezone);
    if (!req.user.staff_id) return bad(res, 'Your login is not linked to a staff record');
    const today = (await q(recQ + ' WHERE a.staff_id=$1 AND a.date=$2', [req.user.staff_id, now.date])).rows[0];
    const month = req.query.month || now.date.slice(0, 7);
    const hist = (await q(recQ + " WHERE a.staff_id=$1 AND to_char(a.date,'YYYY-MM')=$2 ORDER BY a.date DESC", [req.user.staff_id, month])).rows;
    const reqs = (await q("SELECT id, to_char(date,'YYYY-MM-DD') date, in_time, out_time, reason, status, comment FROM attendance_requests WHERE staff_id=$1 ORDER BY created_at DESC LIMIT 20", [req.user.staff_id])).rows;
    const leave = (await q(`SELECT lt.name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id WHERE lr.staff_id=$1 AND lr.status='Approved' AND $2 BETWEEN lr.from_date AND lr.to_date`, [req.user.staff_id, now.date])).rows[0];
    res.json({ now, rules: { start_time: A.start_time, grace_min: A.grace_min, max_accuracy: A.max_accuracy }, today: recOut(today, A.timezone), on_leave: leave?.name || null,
      allowed: (await allowedFor(req.user.staff_id, now.date)).map(pub), history: hist.map(r => recOut(r, A.timezone)), requests: reqs });
  }));
  app.post('/api/attendance/mark', auth(), wrap(async (req, res) => {
    const A = await AS(), u = req.user, now = localNow(A.timezone);
    if (!u.staff_id) return bad(res, 'Your login is not linked to a staff record');
    const { type, lat, lng, accuracy } = req.body || {};
    if (!['in', 'out'].includes(type)) return bad(res, 'Unknown action');
    if (!(Math.abs(+lat) <= 90 && Math.abs(+lng) <= 180) || lat === undefined || lng === undefined) return bad(res, 'Your location could not be read. Turn on location (GPS) and allow it for this app.');
    if (+accuracy > A.max_accuracy) return bad(res, `Your GPS signal is too weak (accurate to ${Math.round(accuracy)} m). Move near a window or outdoors and try again.`);
    const allowed = await allowedFor(u.staff_id, now.date);
    if (!allowed.length) return bad(res, 'No office or client site is set up for attendance. Please tell HR.');
    const ranked = allowed.map(l => ({ l, d: haversine(+lat, +lng, l.lat, l.lng) })).sort((a, b) => (a.d - a.l.radius_m) - (b.d - b.l.radius_m));
    const best = ranked[0];
    await log(u, 'attendance', u.staff_id, `mark ${type} attempt`, `${(+lat).toFixed(5)},${(+lng).toFixed(5)} ±${Math.round(accuracy || 0)}m → ${pub(best.l).name} ${best.d} m`);
    if (best.d > best.l.radius_m) {
      const km = d => d >= 1000 ? (d / 1000).toFixed(1) + ' km' : d + ' m';
      return bad(res, `You are ${km(best.d)} from ${pub(best.l).name}. Attendance can be marked within ${km(best.l.radius_m)} of the firm office or a client you are deployed to today.`);
    }
    const ex = (await q('SELECT * FROM attendance WHERE staff_id=$1 AND date=$2', [u.staff_id, now.date])).rows[0];
    if (type === 'in') {
      if (ex?.in_at) return bad(res, `You already checked in today at ${localTime(ex.in_at, A.timezone)}.`);
      const late = toMin(now.time) > toMin(A.start_time) + (+A.grace_min || 0);
      await q(`INSERT INTO attendance(staff_id, date, in_at, in_lat, in_lng, in_acc, in_loc_id, in_dist, late, source) VALUES($1,$2,now(),$3,$4,$5,$6,$7,$8,'gps')
        ON CONFLICT(staff_id, date) DO UPDATE SET in_at=now(), in_lat=$3, in_lng=$4, in_acc=$5, in_loc_id=$6, in_dist=$7, late=$8`, [u.staff_id, now.date, +lat, +lng, accuracy ? +accuracy : null, best.l.id, best.d, late]);
      return res.json({ ok: 1, time: now.time, place: pub(best.l).name, distance: best.d, late });
    }
    if (!ex?.in_at) return bad(res, 'Check in first. If you forgot, ask for a correction.');
    await q('UPDATE attendance SET out_at=now(), out_lat=$2, out_lng=$3, out_acc=$4, out_loc_id=$5, out_dist=$6 WHERE id=$1', [ex.id, +lat, +lng, accuracy ? +accuracy : null, best.l.id, best.d]);
    res.json({ ok: 1, time: now.time, place: pub(best.l).name, distance: best.d });
  }));

  /* ---------- corrections ---------- */
  app.post('/api/attendance/requests', auth(), wrap(async (req, res) => {
    const b = req.body || {}, A = await AS();
    if (!req.user.staff_id) return bad(res, 'Your login is not linked to a staff record');
    if (!b.date || !/^\d{2}:\d{2}$/.test(b.in_time || '') || !String(b.reason || '').trim()) return bad(res, 'Date, check-in time and reason are required');
    if (b.date > localNow(A.timezone).date) return bad(res, 'You cannot ask for a correction for a future date');
    const r = await q('INSERT INTO attendance_requests(staff_id, date, in_time, out_time, location_id, reason) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', [req.user.staff_id, b.date, b.in_time, b.out_time || null, b.location_id || null, b.reason.trim()]);
    await log(req.user, 'attendance', req.user.staff_id, 'correction requested', `${b.date} ${b.in_time}-${b.out_time || ''}: ${b.reason}`);
    res.json({ id: r.rows[0].id });
  }));
  app.get('/api/attendance/requests', mgr, wrap(async (req, res) => {
    const ids = await scopeIds(req.user);
    res.json((await q(`SELECT r.*, to_char(r.date,'YYYY-MM-DD') date, s.code, s.data->'personal'->>'name' staff_name, l.name place FROM attendance_requests r JOIN staff s ON s.id=r.staff_id
      LEFT JOIN locations l ON l.id=r.location_id WHERE ($1::int[] IS NULL OR r.staff_id = ANY($1)) ORDER BY r.status='Pending' DESC, r.created_at DESC LIMIT 200`, [ids])).rows);
  }));
  app.post('/api/attendance/requests/:id/decide', mgr, wrap(async (req, res) => {
    const A = await AS();
    const r = (await q("SELECT *, to_char(date,'YYYY-MM-DD') d FROM attendance_requests WHERE id=$1", [req.params.id])).rows[0];
    if (!r || r.status !== 'Pending') return bad(res, 'Request is not pending');
    if (r.staff_id === req.user.staff_id) return bad(res, 'You cannot approve your own correction', 403);
    if (!isHR(req.user) && !(await teamIds(req.user)).includes(r.staff_id)) return bad(res, 'Not your team member', 403);
    const ok = req.body.action === 'approve';
    await q('UPDATE attendance_requests SET status=$1, decided_by=$2, decided_at=now(), comment=$3 WHERE id=$4', [ok ? 'Approved' : 'Rejected', req.user.id, req.body.comment || null, r.id]);
    if (ok) {
      const ts = t => t ? `${r.d} ${t}:00` : null;
      const late = toMin(r.in_time) > toMin(A.start_time) + (+A.grace_min || 0);
      await q(`INSERT INTO attendance(staff_id, date, in_at, out_at, in_loc_id, late, source, notes) VALUES($1,$2,($3::timestamp AT TIME ZONE $6),($4::timestamp AT TIME ZONE $6),$5,$7,'manual',$8)
        ON CONFLICT(staff_id, date) DO UPDATE SET in_at=coalesce(attendance.in_at, EXCLUDED.in_at), out_at=coalesce(EXCLUDED.out_at, attendance.out_at), source='manual', late=EXCLUDED.late, notes=EXCLUDED.notes`,
        [r.staff_id, r.d, ts(r.in_time), ts(r.out_time), r.location_id, A.timezone, late, 'Correction: ' + r.reason]);
    }
    await log(req.user, 'attendance', r.staff_id, ok ? 'correction approved' : 'correction rejected', r.d);
    res.json({ ok: 1 });
  }));

  /* ---------- HR / manager views ---------- */
  async function workingDays(a, b) {
    const s = await settings();
    const hol = new Set((await q("SELECT to_char(date,'YYYY-MM-DD') d FROM holidays WHERE date BETWEEN $1 AND $2", [a, b])).rows.map(r => r.d));
    const out = [];
    for (let d = new Date(a + 'T00:00:00Z'); d <= new Date(b + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
      const k = d.toISOString().slice(0, 10);
      if (!(s.weekend || []).includes(d.getUTCDay()) && !hol.has(k)) out.push(k);
    }
    return out;
  }
  const activeStaff = async (ids, a, b) => (await q(`SELECT id, code, status, data FROM staff WHERE status IN ('In progress','Completed','Left') AND coalesce(data->>'exempt','')<>'true'
    AND coalesce(nullif(data->>'doj',''),'1900-01-01') <= $2 AND (status<>'Left' OR coalesce(data->>'exit_date','9999-12-31') >= $1)
    AND ($3::int[] IS NULL OR id = ANY($3)) ORDER BY code NULLS LAST, id`, [a, b, ids])).rows;

  app.get('/api/attendance/day', mgr, wrap(async (req, res) => {
    const A = await AS(), date = req.query.date || localNow(A.timezone).date, ids = await scopeIds(req.user);
    const st = await activeStaff(ids, date, date);
    const recs = (await q(recQ + ' WHERE a.date=$1', [date])).rows;
    const lv = (await q(`SELECT lr.staff_id, lt.name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id WHERE lr.status='Approved' AND $1 BETWEEN lr.from_date AND lr.to_date`, [date])).rows;
    const dp = (await q(`SELECT d.staff_id, c.name client, d.engagement FROM deployments d JOIN clients c ON c.id=d.client_id WHERE $1 BETWEEN d.from_date AND d.to_date`, [date])).rows;
    const working = (await workingDays(date, date)).length > 0;
    const rows = st.map(s => {
      const r = recs.find(x => x.staff_id === s.id), l = lv.find(x => x.staff_id === s.id), d = dp.find(x => x.staff_id === s.id);
      const status = r ? (r.late ? 'Late' : 'Present') : l ? 'On leave' : !working ? 'Off day' : 'Not marked';
      return { staff_id: s.id, code: s.code, name: s.data.personal?.name, section: s.data.section, status, leave: l?.name, deployed: d ? `${d.client}${d.engagement ? ' — ' + d.engagement : ''}` : null, ...(recOut(r, A.timezone) || {}),
        in_lat: r?.in_lat, in_lng: r?.in_lng };
    });
    const count = k => rows.filter(r => r.status === k).length;
    res.json({ date, working, rows, summary: { total: rows.length, present: count('Present') + count('Late'), late: count('Late'), leave: count('On leave'), not_marked: count('Not marked') } });
  }));
  async function monthSummary(month, ids, A) {
    const [y, m] = month.split('-').map(Number);
    const first = `${month}-01`, lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const today = localNow(A.timezone).date;
    const upTo = lastDay < today ? lastDay : today;
    const wd = upTo >= first ? await workingDays(first, upTo) : [];
    const st = await activeStaff(ids, first, lastDay);
    const recs = (await q("SELECT staff_id, to_char(date,'YYYY-MM-DD') d, late, source FROM attendance WHERE date BETWEEN $1 AND $2", [first, lastDay])).rows;
    const lv = (await q(`SELECT lr.staff_id, to_char(lr.from_date,'YYYY-MM-DD') a, to_char(lr.to_date,'YYYY-MM-DD') b, lt.paid FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.type_id
      WHERE lr.status='Approved' AND lr.from_date<=$2 AND lr.to_date>=$1`, [first, lastDay])).rows;
    return st.map(s => {
      const doj = s.data.doj || first, exit = s.status === 'Left' ? s.data.exit_date : null;
      const days = wd.filter(d => d >= doj && (!exit || d <= exit));
      const mine = recs.filter(r => r.staff_id === s.id);
      const present = new Set(mine.map(r => r.d));
      const onLeave = new Set(days.filter(d => lv.some(l => l.staff_id === s.id && d >= l.a && d <= l.b)));
      const absent = days.filter(d => !present.has(d) && !onLeave.has(d));
      return { staff_id: s.id, code: s.code, name: s.data.personal?.name, section: s.data.section, working_days: days.length, present: days.filter(d => present.has(d)).length,
        late: mine.filter(r => r.late).length, manual: mine.filter(r => r.source === 'manual').length, leave: onLeave.size, absent: absent.length, absent_dates: absent };
    });
  }
  app.get('/api/attendance/month', mgr, wrap(async (req, res) => {
    const A = await AS(), month = req.query.month || localNow(A.timezone).date.slice(0, 7);
    res.json({ month, rows: await monthSummary(month, await scopeIds(req.user), A) });
  }));
  app.post('/api/attendance/month/:month/to-payroll', hr, wrap(async (req, res) => {
    const A = await AS(), month = req.params.month;
    const run = (await q('SELECT status FROM pay_runs WHERE month=$1', [month + '-01'])).rows[0];
    if (run && run.status !== 'draft') return bad(res, 'That month’s payroll is no longer being prepared.');
    const rows = await monthSummary(month, null, A);
    let n = 0;
    for (const r of rows) {
      if (r.absent > 0) { n++; await q('INSERT INTO absences(staff_id, month, days, notes) VALUES($1,$2,$3,$4) ON CONFLICT(staff_id, month) DO UPDATE SET days=$3, notes=$4', [r.staff_id, month + '-01', r.absent, 'From attendance: ' + r.absent_dates.join(', ')]); }
      else await q('DELETE FROM absences WHERE staff_id=$1 AND month=$2', [r.staff_id, month + '-01']);
    }
    await log(req.user, 'payroll', null, 'absences taken from attendance', `${month}: ${n} staff with absences`);
    res.json({ staff_with_absence: n });
  }));
  app.get('/api/attendance/staff/:id', auth(), wrap(async (req, res) => {
    const A = await AS(), id = +req.params.id;
    if (!isHR(req.user) && req.user.staff_id !== id && !(await teamIds(req.user)).includes(id)) return bad(res, 'Not allowed', 403);
    const month = req.query.month || localNow(A.timezone).date.slice(0, 7);
    const rows = (await q(recQ + " WHERE a.staff_id=$1 AND to_char(a.date,'YYYY-MM')=$2 ORDER BY a.date", [id, month])).rows;
    res.json(rows.map(r => ({ ...recOut(r, A.timezone), in_lat: r.in_lat, in_lng: r.in_lng })));
  }));
  app.get('/api/attendance/settings', auth(), wrap(async (req, res) => res.json(await AS())));
  app.put('/api/attendance/settings', hr, wrap(async (req, res) => {
    const b = req.body || {};
    if (!/^\d{2}:\d{2}$/.test(b.start_time || '')) return bad(res, 'Office start time is required');
    const prev = (await settings()).attendance || {};
    const v = { ...prev, end_time: /^\d{2}:\d{2}$/.test(b.end_time || '') ? b.end_time : (prev.end_time || '18:30'), day_hours: Math.min(14, Math.max(4, +b.day_hours || prev.day_hours || 9)), start_time: b.start_time, grace_min: Math.max(0, +b.grace_min || 0), default_radius: Math.min(20000, Math.max(50, +b.default_radius || 1000)), max_accuracy: Math.min(5000, Math.max(20, +b.max_accuracy || 1000)), timezone: 'Asia/Karachi' };
    await q("INSERT INTO settings(key,value) VALUES('attendance',$1) ON CONFLICT(key) DO UPDATE SET value=$1", [JSON.stringify(v)]);
    await log(req.user, 'settings', null, 'attendance rules updated', JSON.stringify(v));
    res.json(v);
  }));

  return {
    async init() {
      await q(SCHEMA);
      if (!(await q("SELECT 1 FROM locations WHERE kind='office'")).rows[0])
        await q("INSERT INTO locations(kind, name, address, lat, lng, radius_m, map_url) VALUES('office',$1,$2,$3,$4,1000,$5)", [OFFICE.name, OFFICE.address, OFFICE.lat, OFFICE.lng, OFFICE.map_url]);
    },
    haversine, localNow, DEFAULT_SUBS, OFFICE,
  };
};
