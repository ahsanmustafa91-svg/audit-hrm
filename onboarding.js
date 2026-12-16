/* Onboarding approval by the HR Manager, and the Study Pack.

A new joiner registers as a CA Trainee (ICAP CRN), ACCA Trainee (ACCA registration number) or Employee, fills the whole
form and submits it. The HR Manager reviews it and either approves it — choosing the partner group, sub-section,
designation, joining date and reporting manager; the GT code is then generated from the joining date and the joiner's
login becomes an employee login — or returns it with comments for the joiner to fix, or rejects it.

The Study Pack holds guides, policies and study material uploaded by the HR Manager for chosen audiences
(CA trainees, ACCA trainees, employees). Staff see the items meant for them and mark them as read. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS study_docs(id SERIAL PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'Guide', description TEXT DEFAULT '',
  audience TEXT[] NOT NULL DEFAULT '{ca_trainee}', file_name TEXT, mime TEXT, size INT, bytes BYTEA, link TEXT DEFAULT '', sort_order INT DEFAULT 10,
  active BOOLEAN DEFAULT true, demo BOOLEAN DEFAULT false, uploaded_by INT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS study_reads(doc_id INT NOT NULL REFERENCES study_docs(id) ON DELETE CASCADE, staff_id INT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(doc_id, staff_id));
`;
const KINDS = ['Manual', 'Guide', 'Policy', 'Study material', 'Form / template', 'Exam support'];

module.exports = function register(app, { q, auth, wrap, bad, log, isHR, canApprove, allotCode, REG_TYPES, upload }) {
  const approver = auth('hrmanager');

  /* ---------- review queue ---------- */
  app.get('/api/onboarding/queue', auth('hr'), wrap(async (req, res) => {
    const rows = (await q(`SELECT s.id, s.status, s.category, s.data, s.updated_at, (SELECT count(*)::int FROM files f WHERE f.staff_id=s.id) files
      FROM staff s WHERE s.status IN ('Submitted','Draft','Rejected') ORDER BY s.status='Submitted' DESC, s.updated_at DESC`)).rows;
    res.json(rows.map(r => ({ id: r.id, status: r.status, category: r.category, name: r.data.personal?.name, email: r.data.personal?.email, prof: r.data.prof || {},
      submitted_at: r.data.submitted_at, review: r.data.review, files: r.files, updated_at: r.updated_at, demo: !!r.data.demo })));
  }));
  app.post('/api/onboarding/:id/review', approver, wrap(async (req, res) => {
    const st = (await q('SELECT * FROM staff WHERE id=$1', [req.params.id])).rows[0];
    if (!st) return bad(res, 'Not found', 404);
    const b = req.body || {}, d = st.data;
    if (!['approve', 'return', 'reject'].includes(b.action)) return bad(res, 'Unknown action');
    if (st.status !== 'Submitted') return bad(res, `This form is ${st.status.toLowerCase()}, not waiting for approval.`);
    const user = (await q('SELECT * FROM users WHERE staff_id=$1', [st.id])).rows[0];
    if (b.action === 'return' || b.action === 'reject') {
      if (!String(b.comment || '').trim()) return bad(res, 'Write a comment so the joiner knows what to do');
      d.review = { action: b.action, comment: b.comment.trim(), by: req.user.name, at: new Date().toISOString() };
      await q('UPDATE staff SET status=$1, data=$2, updated_at=now() WHERE id=$3', [b.action === 'return' ? 'Draft' : 'Rejected', JSON.stringify(d), st.id]);
      if (b.action === 'reject' && user) await q('UPDATE users SET active=false WHERE id=$1', [user.id]);
      await log(req.user, 'staff', st.id, b.action === 'return' ? 'form returned for changes' : 'form rejected', b.comment);
      return res.json({ ok: 1 });
    }
    // approve
    const t = REG_TYPES[st.category];
    if (t?.number && !d.prof?.[t.number]) return bad(res, `The ${t.numberLabel} is missing.`);
    if (!b.partner_id || !b.subsection_id || !b.doj) return bad(res, 'Choose the partner group, sub-section and joining date');
    const ps = (await q('SELECT p.name pn, s.name sn FROM subsections s JOIN partners p ON p.id=s.partner_id WHERE s.id=$1 AND p.id=$2', [b.subsection_id, b.partner_id])).rows[0];
    if (!ps) return bad(res, 'That sub-section does not belong to that partner group');
    Object.assign(d, { partner_id: +b.partner_id, subsection_id: +b.subsection_id, section: `${ps.pn} › ${ps.sn}`, doj: b.doj, designation: b.designation || d.designation || '',
      manager_id: b.manager_id ? +b.manager_id : d.manager_id || null, review: { action: 'approve', comment: b.comment || '', by: req.user.name, at: new Date().toISOString() } });
    d.contract = { ...(d.contract || {}), start: d.contract?.start && d.contract.start >= b.doj ? d.contract.start : b.doj };
    if (!d.contract.probation) d.contract.probation = st.category === 'ca_trainee' ? '2' : '3';
    await q("UPDATE staff SET status='In progress', data=$1, updated_at=now() WHERE id=$2", [JSON.stringify(d), st.id]);
    const code = await allotCode(st.id, null, req.user);
    if (user) await q("UPDATE users SET role=CASE WHEN role='joiner' THEN 'employee' ELSE role END, name=$2 WHERE id=$1", [user.id, d.personal?.name || user.name]);
    await log(req.user, 'staff', st.id, 'onboarding approved', `${code} · ${d.section}`);
    res.json({ code, section: d.section });
  }));

  /* ---------- study pack ---------- */
  const myCategory = async u => u.staff_id ? (await q('SELECT category FROM staff WHERE id=$1', [u.staff_id])).rows[0]?.category : null;
  app.get('/api/study', auth(), wrap(async (req, res) => {
    const hr = isHR(req.user) && req.query.scope === 'all';
    const cat = await myCategory(req.user);
    const rows = (await q(`SELECT d.id, d.title, d.kind, d.description, d.audience, d.file_name, d.mime, d.size, d.link, d.sort_order, d.active, d.created_at,
      (SELECT count(*)::int FROM study_reads r WHERE r.doc_id=d.id) reads, (SELECT read_at FROM study_reads r WHERE r.doc_id=d.id AND r.staff_id=$2) my_read
      FROM study_docs d WHERE ($1 OR (d.active AND $3 = ANY(d.audience))) ORDER BY d.kind, d.sort_order, d.title`, [hr, req.user.staff_id || 0, cat || '-'])).rows;
    if (hr) for (const r of rows) r.audience_size = (await q("SELECT count(*)::int n FROM staff WHERE category = ANY($1) AND status IN ('In progress','Completed')", [r.audience])).rows[0].n;
    res.json(rows);
  }));
  app.post('/api/study', approver, upload.single('file'), wrap(async (req, res) => {
    const b = req.body || {};
    const audience = String(b.audience || '').split(',').filter(a => REG_TYPES[a]);
    if (!String(b.title || '').trim() || !audience.length) return bad(res, 'Title and at least one audience are required');
    if (!req.file && !b.link && !b.id) return bad(res, 'Upload a file or give a link');
    if (req.file && !/^(application\/pdf|image\/|application\/vnd\.openxmlformats|application\/msword|application\/vnd\.ms-)/.test(req.file.mimetype)) return bad(res, 'Upload a PDF, Word, Excel, PowerPoint or image file');
    const kind = KINDS.includes(b.kind) ? b.kind : 'Guide';
    if (b.id) {
      await q('UPDATE study_docs SET title=$1, kind=$2, description=$3, audience=$4, link=$5, sort_order=$6, active=$7 WHERE id=$8', [b.title.trim(), kind, b.description || '', audience, b.link || '', +b.sort_order || 10, b.active !== 'false', b.id]);
      if (req.file) await q('UPDATE study_docs SET file_name=$1, mime=$2, size=$3, bytes=$4 WHERE id=$5', [req.file.originalname, req.file.mimetype, req.file.size, req.file.buffer, b.id]);
    } else await q('INSERT INTO study_docs(title, kind, description, audience, file_name, mime, size, bytes, link, sort_order, uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [b.title.trim(), kind, b.description || '', audience, req.file?.originalname || null, req.file?.mimetype || null, req.file?.size || null, req.file?.buffer || null, b.link || '', +b.sort_order || 10, req.user.id]);
    await log(req.user, 'study', b.id || null, b.id ? 'study pack item updated' : 'study pack item added', `${b.title} → ${audience.join(', ')}`);
    res.json({ ok: 1 });
  }));
  app.delete('/api/study/:id', approver, wrap(async (req, res) => { await q('DELETE FROM study_docs WHERE id=$1', [req.params.id]); await log(req.user, 'study', +req.params.id, 'study pack item deleted'); res.json({ ok: 1 }); }));
  app.get('/api/study/:id/file', auth(), wrap(async (req, res) => {
    const d = (await q('SELECT * FROM study_docs WHERE id=$1', [req.params.id])).rows[0];
    if (!d || !d.bytes) return bad(res, 'Not found', 404);
    if (!isHR(req.user) && !(d.active && d.audience.includes(await myCategory(req.user)))) return bad(res, 'Not found', 404);
    if (req.user.staff_id && !isHR(req.user)) await q('INSERT INTO study_reads(doc_id, staff_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [d.id, req.user.staff_id]);
    res.set({ 'Content-Type': d.mime, 'Content-Disposition': `inline; filename="${encodeURIComponent(d.file_name)}"`, 'Cache-Control': 'private, max-age=600' });
    res.send(d.bytes);
  }));
  app.post('/api/study/:id/read', auth(), wrap(async (req, res) => {
    if (!req.user.staff_id) return bad(res, 'Your login is not linked to a staff record');
    await q('INSERT INTO study_reads(doc_id, staff_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [req.params.id, req.user.staff_id]);
    res.json({ ok: 1 });
  }));
  app.get('/api/study/:id/readers', auth('hr'), wrap(async (req, res) => {
    const d = (await q('SELECT audience FROM study_docs WHERE id=$1', [req.params.id])).rows[0];
    if (!d) return bad(res, 'Not found', 404);
    res.json((await q(`SELECT s.id, s.code, s.data->'personal'->>'name' name, s.category, r.read_at FROM staff s LEFT JOIN study_reads r ON r.staff_id=s.id AND r.doc_id=$1
      WHERE s.category = ANY($2) AND s.status IN ('In progress','Completed') AND coalesce(s.data->>'exempt','')<>'true' ORDER BY r.read_at IS NULL DESC, s.code`, [req.params.id, d.audience])).rows);
  }));

  return { SCHEMA, KINDS };
};
module.exports.SCHEMA = SCHEMA;
