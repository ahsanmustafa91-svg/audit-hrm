/* Demo data: three partner groups (each with External Audit, Internal Audit and Advisory), 18 staff with logins,
six client sites in Karachi with teams deployed, GPS attendance since the start of last month, leave, claims,
salaries and last month's payroll (approved and paid). Every demo row is marked so it can all be removed again.
All people and clients are fictional. */
const DEMO_PASSWORD = 'Demo@12345';
const DOMAIN = 'demo.firm.pk';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPMb/hfDwAEygI2gvaqHQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]/Contents 4 0 R/Resources<</Font<</F1<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>endobj 4 0 obj<</Length 44>>stream\nBT /F1 14 Tf 20 50 Td (Demo document) Tj ET\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

const PARTNERS = [
  { name: 'Kamran Haider', head: 'Kamran Haider, FCA — Audit Partner' },
  { name: 'Nadia Farooq', head: 'Nadia Farooq, FCA — Audit Partner' },
  { name: 'Saad Mirza', head: 'Saad Mirza, ACA — Advisory Partner' },
];
// [name, father, gender, sub, designation, role, category, gross, doj]
const PEOPLE = [
  [['Usman Tariq', 'Tariq Mehmood', 'Male', 'External Audit', 'Audit Manager', 'manager', 'employee', 350000, '2022-03-01'],
   ['Hira Aslam', 'Aslam Pervez', 'Female', 'External Audit', 'Audit Senior', 'employee', 'employee', 220000, '2023-08-01'],
   ['Bilal Khan', 'Javed Khan', 'Male', 'External Audit', 'Audit Associate', 'employee', 'employee', 140000, '2024-09-02'],
   ['Zainab Ali', 'Ali Raza', 'Female', 'External Audit', 'Trainee (CA articles)', 'employee', 'ca_trainee', 45000, '2025-02-03'],
   ['Ahmed Raza', 'Raza Hussain', 'Male', 'Internal Audit', 'Internal Audit Senior', 'employee', 'employee', 210000, '2023-11-01'],
   ['Mariam Siddiqui', 'Anwar Siddiqui', 'Female', 'Advisory', 'Advisory Associate', 'employee', 'employee', 150000, '2024-06-03']],
  [['Fahad Iqbal', 'Iqbal Ahmed', 'Male', 'External Audit', 'Audit Manager', 'manager', 'employee', 360000, '2021-07-01'],
   ['Ayesha Noor', 'Noor Muhammad', 'Female', 'External Audit', 'Audit Senior', 'employee', 'employee', 230000, '2023-01-02'],
   ['Omer Shaikh', 'Shakeel Shaikh', 'Male', 'External Audit', 'Audit Associate', 'employee', 'employee', 135000, '2025-01-06'],
   ['Hamza Javed', 'Javed Akhtar', 'Male', 'External Audit', 'Trainee (ACCA)', 'employee', 'acca', 40000, '2025-08-04'],
   ['Sara Hashmi', 'Kashif Hashmi', 'Female', 'Internal Audit', 'Internal Audit Associate', 'employee', 'employee', 145000, '2024-04-01'],
   ['Danish Malik', 'Sohail Malik', 'Male', 'Advisory', 'Advisory Senior', 'employee', 'employee', 240000, '2022-10-03']],
  [['Rabia Anwar', 'Anwar Ul Haq', 'Female', 'Advisory', 'Advisory Manager', 'manager', 'employee', 380000, '2021-01-04'],
   ['Ali Hassan', 'Hassan Askari', 'Male', 'External Audit', 'Audit Senior', 'employee', 'employee', 215000, '2023-05-02'],
   ['Kiran Baig', 'Mirza Baig', 'Female', 'External Audit', 'Audit Associate', 'employee', 'employee', 130000, '2024-11-04'],
   ['Talha Yousuf', 'Muhammad Yousuf', 'Male', 'Internal Audit', 'Trainee (CA articles)', 'employee', 'ca_trainee', 42000, '2025-03-03'],
   ['Fatima Zahid', 'Zahid Hussain', 'Female', 'Internal Audit', 'Internal Audit Senior', 'employee', 'employee', 205000, '2023-09-04'],
   ['Saad Qureshi', 'Naveed Qureshi', 'Male', 'Advisory', 'Advisory Associate', 'employee', 'employee', 155000, '2024-02-05']],
];
// [name, industry, partner index, site name, address, lat, lng, team: [partnerIdx, personIdx][]]
const CLIENTS = [
  ['Indus Weaving Mills Ltd (demo)', 'Textiles', 0, 'Factory & head office', 'Korangi Industrial Area, Karachi', 24.825718, 67.112484, [[0, 1], [0, 2], [0, 3]], 'Statutory audit FY2026'],
  ['Seaport Foods (Pvt) Ltd (demo)', 'Food processing', 0, 'Plant', 'S.I.T.E. Area, Karachi', 24.910712, 67.012035, [[0, 4]], 'Internal audit — inventory cycle'],
  ['Meridian Commercial Bank Ltd (demo)', 'Banking', 1, 'Head office', 'I.I. Chundrigar Road, Karachi', 24.849761, 67.007629, [[1, 1], [1, 2], [1, 3]], 'Year-end audit 2026'],
  ['Harbourline Logistics (Pvt) Ltd (demo)', 'Logistics', 1, 'Office', 'Service Lane, Karachi', 24.82693, 67.026306, [[1, 4]], 'Internal audit — procurement'],
  ['Healthline Pharma Ltd (demo)', 'Pharmaceuticals', 2, 'Head office', 'Sir Syed Road, Karachi', 24.87806, 67.057419, [[2, 1], [2, 2], [2, 3]], 'Statutory audit FY2026'],
  ['Urban Retail Stores Ltd (demo)', 'Retail', 2, 'Corporate office', 'Tariq Road, Karachi', 24.872701, 67.060559, [[2, 4], [2, 5], [1, 5]], 'Advisory — ERP & controls review'],
];
const EDU = [['BBA (Hons)', 'IBA Karachi'], ['BCom', 'University of Karachi'], ['BSc Accounting & Finance', 'LUMS'], ['MBA (Finance)', 'IoBM Karachi'], ['BS Accounting', 'SZABIST Karachi']];

function rng(seed) { let s = seed; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }

module.exports = function register(app, { q, pool, auth, wrap, bad, log, settings, bcrypt, payroll, attendance }) {
  const admin = auth('admin');
  const isLoaded = async () => !!(await q("SELECT 1 FROM staff WHERE data->>'demo'='true' LIMIT 1")).rows[0];
  app.get('/api/demo/status', admin, wrap(async (req, res) => res.json({ loaded: await isLoaded(), password: DEMO_PASSWORD, domain: DOMAIN })));

  app.post('/api/demo/remove', admin, wrap(async (req, res) => {
    await q("DELETE FROM pay_runs WHERE notes='Demo data'");
    await q("DELETE FROM users WHERE email LIKE $1", ['%@' + DOMAIN]);
    await q("DELETE FROM staff WHERE data->>'demo'='true'");
    await q('DELETE FROM clients WHERE demo');
    await q('DELETE FROM partners WHERE demo');
    await q('DELETE FROM study_docs WHERE demo');
    await q('DELETE FROM announcements WHERE demo').catch(() => {});
    await log(req.user, 'demo', null, 'demo data removed');
    res.json({ ok: 1 });
  }));

  app.post('/api/demo/load', admin, wrap(async (req, res) => {
    if (await isLoaded()) return bad(res, 'Demo data is already loaded. Remove it first to load it again.');
    const R = rng(20261206), pick = a => a[Math.floor(R() * a.length)];
    const A = { start_time: '09:00', grace_min: 15, ...(await settings()).attendance };
    const S = await settings();
    const tz = 'Asia/Karachi', now = attendance.localNow(tz);
    const ymd = d => d.toISOString().slice(0, 10);
    const today = now.date, t0 = new Date(today + 'T00:00:00Z');
    const prevFirst = ymd(new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth() - 1, 1)));
    const prevLast = ymd(new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth(), 0)));
    const nextLast = ymd(new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth() + 2, 0)));
    const hol = new Set((await q("SELECT to_char(date,'YYYY-MM-DD') d FROM holidays")).rows.map(r => r.d));
    const isWork = d => !(S.weekend || [0, 6]).includes(new Date(d + 'T00:00:00Z').getUTCDay()) && !hol.has(d);
    const days = []; for (let d = new Date(prevFirst + 'T00:00:00Z'); ymd(d) <= today; d.setUTCDate(d.getUTCDate() + 1)) if (isWork(ymd(d))) days.push(ymd(d));
    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

    // payroll settings: only fill the split / PF if the firm has not set them yet
    const items = Object.fromEntries((await q('SELECT id, name FROM pay_items')).rows.map(r => [r.name, r.id]));
    const P = { ...payroll.DEFAULT_PAYROLL, ...(S.payroll || {}) };
    if (!P.basic_pct && !P.house_rent_pct) {
      Object.assign(P, { basic_item: items['Basic salary'], basic_pct: 60, house_rent_item: items['House rent allowance'], house_rent_pct: 30, utilities_item: items['Utilities allowance'], utilities_pct: 10,
        pf_employee_pct: P.pf_employee_pct ?? 10, pf_employer_pct: P.pf_employer_pct ?? 10, pf_base: 'basic', pf_source: P.pf_source || 'Demo values — replace with your trust deed' });
      await q("INSERT INTO settings(key,value) VALUES('payroll',$1) ON CONFLICT(key) DO UPDATE SET value=$1", [JSON.stringify(P)]);
    }
    const split = g => [[P.basic_item, P.basic_pct], [P.house_rent_item, P.house_rent_pct], [P.utilities_item, P.utilities_pct]].filter(([i, p]) => i && p).map(([i, p]) => [i, Math.round(g * p) / 100]);

    // organisation
    const partners = [];
    for (const [i, p] of PARTNERS.entries()) {
      const name = (await q('SELECT 1 FROM partners WHERE name=$1', [p.name])).rows[0] ? p.name + ' (demo)' : p.name;
      const id = (await q('INSERT INTO partners(name, head_name, sort_order, demo) VALUES($1,$2,$3,true) RETURNING id', [name, p.head, (i + 1) * 10])).rows[0].id;
      const subs = {};
      for (const s of attendance.DEFAULT_SUBS) subs[s] = (await q('INSERT INTO subsections(partner_id, name) VALUES($1,$2) RETURNING id', [id, s])).rows[0].id;
      partners.push({ id, name, subs });
    }
    // HR officer
    await q("INSERT INTO users(email, pass_hash, role, name) VALUES($1,$2,'hr','Sana Khalid (HR Officer)') ON CONFLICT(email) DO NOTHING", ['hr@' + DOMAIN, hash]);
    await q("INSERT INTO users(email, pass_hash, role, name) VALUES($1,$2,'hrmanager','Asma Javed (HR Manager)') ON CONFLICT(email) DO NOTHING", ['hr.manager@' + DOMAIN, hash]);

    // staff
    // five people are still on probation (joined ~3 months ago) so every confirmation stage can be shown
    const REL = { 'Omer Shaikh': 78, 'Hamza Javed': 84, 'Talha Yousuf': 100, 'Kiran Baig': 95, 'Mariam Siddiqui': 112 };
    const LIST = PEOPLE.map(l => l.map(p => REL[p[0]] ? [...p.slice(0, 8), ymd(new Date(t0.getTime() - REL[p[0]] * 864e5))] : p));
    const people = []; const codeSeq = {};
    for (const [pi, list] of LIST.entries()) {
      let managerUser = null;
      for (const [k, [name, father, gender, sub, desig, role, cat, gross, doj]] of list.entries()) {
        const prefix = `${S.prefix || 'GT'}-${doj.slice(2, 4)}${doj.slice(5, 7)}-`;
        if (codeSeq[prefix] === undefined) codeSeq[prefix] = (await q('SELECT coalesce(max(substring(code from $2)::int),0) m FROM staff WHERE code LIKE $1', [prefix + '%', prefix.length + 1])).rows[0].m;
        const code = prefix + String(++codeSeq[prefix]).padStart(3, '0');
        const first = name.split(' ')[0].toLowerCase(), last = name.split(' ').at(-1).toLowerCase();
        const email = `${first}.${last}@${DOMAIN}`;
        const cnic = `42${String(101 + pi * 10 + k).padStart(3, '0')}-${String(Math.floor(R() * 9e6) + 1e6)}-${1 + Math.floor(R() * 8)}`;
        const [deg, inst] = pick(EDU);
        const data = {
          demo: true, doj, ...(cat === 'ca_trainee' && name !== 'Talha Yousuf' ? { icap_joining: { date: doj, ref: 'ICAP-' + String(Math.floor(1e4 + R() * 8e4)), by: name, at: doj + 'T10:00:00Z' } } : {}), ...(cat !== 'employee' && !REL[name] ? { probation_cleared_on: doj } : {}), ...(cat === 'employee' && !REL[name] ? { confirmed_on: doj } : {}), partner_id: partners[pi].id, subsection_id: partners[pi].subs[sub], section: `${partners[pi].name} › ${sub}`, designation: desig,
          manager_id: managerUser, personal: { name, father, gender, dob: `${1980 + Math.floor(R() * 22)}-0${1 + Math.floor(R() * 9)}-1${Math.floor(R() * 9)}`, cnic, mobile: `03${Math.floor(R() * 5)}${Math.floor(R() * 10)}-${Math.floor(1e6 + R() * 8.99e6)}`, email: `${first}.${last}@example.com`, nationality: 'Pakistani', marital: pick(['Single', 'Married']), address: pick(['Gulshan-e-Iqbal', 'PECHS', 'DHA Phase 5', 'North Nazimabad', 'Clifton Block 2', 'Bahadurabad']) + ', Karachi' },
          nok: { name: father, relation: 'Father', mobile: `0300-${Math.floor(1e6 + R() * 8.99e6)}` },
          education: [{ degree: deg, institute: inst, year: String(+doj.slice(0, 4) - 1 - Math.floor(R() * 4)), grade: (2.8 + R() * 1.1).toFixed(2) + ' CGPA' }],
          quals: cat !== 'employee' ? [{ body: cat === 'acca' ? 'ACCA' : 'ICAP (CA)', status: 'Student — papers in progress', regno: String(Math.floor(1e6 + R() * 8e6)) }] : role === 'manager' || desig.includes('Senior') ? [{ body: pick(['ICAP (CA)', 'ACCA', 'CIA (IIA)']), status: 'Member / qualified', regno: String(Math.floor(1e4 + R() * 8e4)) }] : [],
          employment: [], references: [{ name: 'Mr. Rehan Ahmed', designation: 'Former supervisor', phone: '0321-0000000' }, {}],
          bank: { name: pick(['HBL', 'Meezan Bank', 'MCB Bank', 'UBL', 'Bank Alfalah']), title: name, iban: `PK${10 + Math.floor(R() * 89)}DEMO${String(Math.floor(R() * 1e16)).padStart(16, '0')}` },
          gis: { name: father, relation: 'Father' }, decl: { truth: 1, evc: 1, sign: name, date: doj },
          prof: cat === 'ca_trainee' ? { icap_crn: 'CRN' + String(Math.floor(1e5 + R() * 8e5)) } : cat === 'acca' ? { acca_no: String(Math.floor(2e6 + R() * 7e6)) } : {},
          contract: { status: cat !== 'employee' ? 'Trainee (articles)' : REL[name] ? 'Probation' : 'Permanent', start: doj, probation: cat === 'ca_trainee' ? '2' : '3', notice: role === 'manager' ? '2 months' : '1 month', terms: 'Demo contract terms' },
          forms: { app: { r: 1 }, src: { r: 1 }, evc: { r: 1 }, gis: { r: 1 } },
          policies: { manual: { shared: 1, ack: 1, date: doj }, coc: { shared: 1, ack: 1, date: doj }, ind: { shared: 1, ack: 1, date: doj }, aup: { shared: 1, ack: 1, date: doj }, hr: { shared: 1, ack: 1, date: doj }, har: { shared: 1, ack: 1, date: doj } },
          it: cat === 'employee' ? { email: `${first}.${last}@firm.com.pk`, status: 'Created' } : {},
          pay: { method: 'bank', in_pf: cat === 'employee' && gross >= 200000 && !REL[name], in_eobi: true, in_sessi: false },
        };
        const sid = (await q("INSERT INTO staff(code, status, category, data) VALUES($1,'Completed',$2,$3) RETURNING id", [code, cat, JSON.stringify(data)])).rows[0].id;
        const uid = (await q('INSERT INTO users(email, pass_hash, role, name, staff_id) VALUES($1,$2,$3,$4,$5) RETURNING id', [email, hash, role, name, sid])).rows[0].id;
        if (role === 'manager') managerUser = uid;
        for (const [kind, f, mime] of [['photo', PNG, 'image/png'], ['photo', PNG, 'image/png'], ['cnic_front', PNG, 'image/png'], ['cnic_back', PNG, 'image/png'], ['academic', PDF, 'application/pdf'], ['professional', PDF, 'application/pdf'], ...(cat !== 'employee' ? [['prof_reg', PDF, 'application/pdf']] : [])])
          await q('INSERT INTO files(staff_id, kind, name, mime, size, bytes) VALUES($1,$2,$3,$4,$5,$6)', [sid, kind, `${kind}-demo.${mime === 'image/png' ? 'png' : 'pdf'}`, mime, f.length, f]);
        const rv = (await q("INSERT INTO salary_revisions(staff_id, effective_from, reason) VALUES($1,$2,'On joining (demo)') RETURNING id", [sid, doj.slice(0, 7) + '-01'])).rows[0].id;
        for (const [item, amt] of split(gross)) await q('INSERT INTO salary_lines(revision_id, pay_item_id, amount) VALUES($1,$2,$3)', [rv, item, amt]);
        people.push({ sid, uid, pi, k, name, role, cat, gross, doj });
      }
      // managers report to nobody; everyone else in the group already points at their manager (set above in order)
    }
    const P_ = (pi, k) => people.find(p => p.pi === pi && p.k === k);

    // partners get logins and sign confirmation letters for their group
    const partnerUsers = [];
    for (const [i, p] of PARTNERS.entries()) {
      const [f, ...rest] = p.name.toLowerCase().split(' ');
      const uid = (await q("INSERT INTO users(email, pass_hash, role, name) VALUES($1,$2,'manager',$3) RETURNING id", [`${f}.${rest.at(-1)}@${DOMAIN}`, hash, p.name])).rows[0].id;
      await q('UPDATE partners SET signatory_user_id=$1 WHERE id=$2', [uid, partners[i].id]);
      partnerUsers.push(uid);
    }
    // joiners: one still filling the form (employee), one submitted and waiting for the HR Manager (CA trainee)
    const j1 = (await q("INSERT INTO staff(status, category, data) VALUES('Draft','employee',$1) RETURNING id", [JSON.stringify({ demo: true, doj: today, designation: 'Audit Associate', personal: { name: 'Noman Akhtar', email: 'noman.akhtar@example.com', nationality: 'Pakistani' }, prof: {}, contract: { status: 'Probation', start: today } })])).rows[0].id;
    await q("INSERT INTO users(email, pass_hash, role, name, staff_id) VALUES($1,$2,'joiner','Noman Akhtar',$3)", ['noman.akhtar@' + DOMAIN, hash, j1]);
    const j2 = (await q("INSERT INTO staff(status, category, data) VALUES('Submitted','ca_trainee',$1) RETURNING id", [JSON.stringify({ demo: true, doj: today, designation: 'Trainee (CA articles)', submitted_at: new Date().toISOString(),
      personal: { name: 'Areeba Shah', father: 'Imtiaz Shah', dob: '2003-05-14', cnic: '41304-5566778-2', gender: 'Female', marital: 'Single', mobile: '0312-4455667', email: 'areeba.shah@example.com', address: 'Latifabad, Hyderabad', nationality: 'Pakistani' },
      prof: { icap_crn: 'CRN781245' }, nok: { name: 'Imtiaz Shah', relation: 'Father', mobile: '0300-3344556' },
      education: [{ degree: 'Intermediate (Commerce)', institute: 'Govt. College of Commerce, Hyderabad', year: '2022', grade: 'A grade' }, { degree: 'CA Foundation (CAF)', institute: 'ICAP', year: '2025', grade: 'Passed' }],
      quals: [{ body: 'ICAP (CA)', status: 'Student — papers in progress', regno: 'CRN781245', papers: 'CAF 1–8' }], employment: [],
      references: [{ name: 'Prof. Rashid Memon', designation: 'Lecturer, Govt. College of Commerce', phone: '0333-1112223' }, { name: 'Mr. Faraz Ali', designation: 'Manager, Hyderabad Chamber', phone: '0300-7778889' }],
      bank: { name: 'HBL', title: 'Areeba Shah', iban: 'PK36HABB0000001234567890' }, gis: { name: 'Imtiaz Shah', relation: 'Father' }, decl: { truth: 1, evc: 1, sign: 'Areeba Shah', date: today },
      contract: { status: 'Trainee (articles)', start: today }, forms: {}, policies: {}, it: {} })])).rows[0].id;
    await q("INSERT INTO users(email, pass_hash, role, name, staff_id) VALUES($1,$2,'joiner','Areeba Shah',$3)", ['areeba.shah@' + DOMAIN, hash, j2]);
    for (const [kind, f, mime] of [['photo', PNG, 'image/png'], ['photo', PNG, 'image/png'], ['cnic_front', PNG, 'image/png'], ['cnic_back', PNG, 'image/png'], ['academic', PDF, 'application/pdf'], ['prof_reg', PDF, 'application/pdf']])
      await q('INSERT INTO files(staff_id, kind, name, mime, size, bytes) VALUES($1,$2,$3,$4,$5,$6)', [j2, kind, `${kind}-demo.${mime === 'image/png' ? 'png' : 'pdf'}`, mime, f.length, f]);

    // study pack
    for (const [title, kind, desc, aud] of [
      ['ICAP training regulations — trainee guide', 'Guide', 'How articleship works: training hours, logbook, secondments and transfers.', ['ca_trainee']],
      ['Articleship leave and exam leave policy', 'Policy', 'Leave entitlement for CA trainees, exam leave and how to apply.', ['ca_trainee']],
      ['ACCA exam support policy', 'Policy', 'Study leave, exam fee support and practical experience requirements (PER).', ['acca']],
      ['Audit manual — trainee edition', 'Study material', 'The firm\'s audit approach, working-paper standards and sign-off rules.', ['ca_trainee', 'acca']],
      ['Working-paper templates', 'Form / template', 'Lead schedule, bank confirmation and stock count templates.', ['ca_trainee', 'acca', 'employee']],
      ['Code of conduct & independence', 'Policy', 'Ethics, confidentiality and independence rules for everyone at the firm.', ['ca_trainee', 'acca', 'employee']]])
      await q('INSERT INTO study_docs(title, kind, description, audience, file_name, mime, size, bytes, demo, uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,true,$9)', [title + ' (demo)', kind, desc, aud, title.replace(/[^a-z0-9]+/gi, '-') + '.pdf', 'application/pdf', PDF.length, PDF, req.user.id]);

    // clients, sites, deployments
    const sites = [];
    for (const [name, industry, pi, site, address, lat, lng, team, engagement] of CLIENTS) {
      const cid = (await q('INSERT INTO clients(name, industry, partner_id, contact_name, contact_phone, demo) VALUES($1,$2,$3,$4,$5,true) RETURNING id', [name, industry, partners[pi].id, 'Finance Manager', '021-3' + Math.floor(1e6 + R() * 8e6)])).rows[0].id;
      const lid = (await q("INSERT INTO locations(kind, client_id, name, address, lat, lng, radius_m) VALUES('client',$1,$2,$3,$4,$5,1000) RETURNING id", [cid, site, address, lat, lng])).rows[0].id;
      const from = ymd(new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth() - 1, 6)));
      for (const [tp, tk] of team) await q('INSERT INTO deployments(staff_id, client_id, location_id, engagement, role, from_date, to_date) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [P_(tp, tk).sid, cid, lid, engagement, tk === 1 ? 'Team lead' : 'Team member', from, nextLast]);
      sites.push({ cid, lid, lat, lng, team: team.map(([a, b]) => P_(a, b).sid), from });
    }
    const office = (await q("SELECT id, lat, lng FROM locations WHERE kind='office' AND active ORDER BY id LIMIT 1")).rows[0];

    // probation & confirmation cases at each stage
    const rnd = () => 3 + Math.floor(R() * 3);
    const formOf = (by, rec = 'confirm') => ({ ratings: Object.fromEntries(['Technical knowledge', 'Quality of work', 'Meeting deadlines', 'Attendance & punctuality', 'Communication', 'Teamwork', 'Integrity & professional conduct'].map(k => [k, rnd()])),
      average: 4.1, strengths: 'Quick learner, reliable on field work', improvements: 'Documentation could be more concise', comments: 'Performed well during probation.', recommendation: rec, extend_months: null, by });
    const endOf = doj => { const x = new Date(doj + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + 3); x.setUTCDate(x.getUTCDate() - 1); return ymd(x); };
    const dayAfter = d => ymd(new Date(new Date(d + 'T00:00:00Z').getTime() + 864e5));
    const pp = n => people.find(p => p.name === n);
    const letterOf = (p, signerName, seq) => ({ number: `CONF/${today.slice(0, 4)}/${String(seq).padStart(3, '0')}`, date: today, effective_date: dayAfter(endOf(p.doj)), firm: S.firmName || 'Audit Firm', signer_name: signerName,
      to: { name: p.name, code: null, designation: PEOPLE.flat().find(x => x[0] === p.name)[4], section: `${partners[p.pi].name} › ${PEOPLE[p.pi][p.k][3]}`, doj: p.doj }, pf: { employee_pct: P.pf_employee_pct, employer_pct: P.pf_employer_pct, base: P.pf_base } });
    const mk = async (p, track, status, extra = {}) => {
      const codeRow = (await q('SELECT code FROM staff WHERE id=$1', [p.sid])).rows[0];
      if (extra.letter) extra.letter.to.code = codeRow.code;
      return (await q(`INSERT INTO probation_cases(staff_id, track, probation_end, status, reviewer_id, signer_id, form, form_at, decision, letter, registration, pf)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (staff_id) WHERE status NOT IN ('done','closed') DO UPDATE SET track=EXCLUDED.track, probation_end=EXCLUDED.probation_end, status=EXCLUDED.status, reviewer_id=EXCLUDED.reviewer_id, signer_id=EXCLUDED.signer_id, form=EXCLUDED.form, form_at=EXCLUDED.form_at, decision=EXCLUDED.decision, letter=EXCLUDED.letter, registration=EXCLUDED.registration, pf=EXCLUDED.pf RETURNING id`, [p.sid, track, endOf(p.doj), status, extra.reviewer || null, extra.signer || null, extra.form ? JSON.stringify(extra.form) : null, extra.form ? new Date() : null,
        extra.decision ? JSON.stringify(extra.decision) : null, extra.letter ? JSON.stringify(extra.letter) : null, JSON.stringify(extra.registration || {}), extra.pf ? JSON.stringify(extra.pf) : null])).rows[0].id;
    };
    const mgrOf = p => P_(p.pi, 0).uid;
    await mk(pp('Omer Shaikh'), 'employee', 'review', { reviewer: mgrOf(pp('Omer Shaikh')), signer: partnerUsers[pp('Omer Shaikh').pi] });
    const hc = await mk(pp('Hamza Javed'), 'trainee', 'review', { reviewer: mgrOf(pp('Hamza Javed')) });
    await q(`INSERT INTO appraisals(case_id, staff_id, client_id, client_name, engagement, period_from, period_to, appraiser_id, ratings, overall, strengths, improvements)
      SELECT $1, $2, c.id, c.name, 'Year-end audit 2026', $3, $4, $5, $6, 'Good', 'Thorough with bank confirmations', 'Speed up on vouching' FROM clients c WHERE c.name LIKE 'Meridian%' LIMIT 1`,
      [hc, pp('Hamza Javed').sid, pp('Hamza Javed').doj, today, mgrOf(pp('Hamza Javed')), JSON.stringify(Object.fromEntries(['Audit / technical knowledge', 'Working papers & documentation', "Understanding of the client's business", 'Time management', 'Dealing with the client', 'Professional attitude'].map(k => [k, rnd()])))]);
    const kb = pp('Kiran Baig'), ms = pp('Mariam Siddiqui'), ty = pp('Talha Yousuf');
    await mk(kb, 'employee', 'sign', { reviewer: mgrOf(kb), signer: partnerUsers[kb.pi], form: formOf('Rabia Anwar'), decision: { action: 'confirm', by: 'Asma Javed (HR Manager)', at: new Date().toISOString(), effective_date: dayAfter(endOf(kb.doj)) }, letter: letterOf(kb, PARTNERS[kb.pi].name, 1) });
    const ml = letterOf(ms, PARTNERS[ms.pi].name, 2); Object.assign(ml, { signed_by: PARTNERS[ms.pi].name, signed_by_id: partnerUsers[ms.pi], signed_at: new Date().toISOString() });
    await mk(ms, 'employee', 'pf', { reviewer: mgrOf(ms), signer: partnerUsers[ms.pi], form: formOf('Usman Tariq'), decision: { action: 'confirm', by: 'Asma Javed (HR Manager)', at: new Date().toISOString(), effective_date: dayAfter(endOf(ms.doj)) }, letter: ml, pf: { requested_at: new Date().toISOString() } });
    await q(`UPDATE staff SET data = data || jsonb_build_object('confirmed_on', $2::text, 'contract', (data->'contract') || '{"status":"Permanent"}'::jsonb) WHERE id=$1`, [ms.sid, dayAfter(endOf(ms.doj))]);
    await mk(ty, 'trainee', 'registration', { reviewer: mgrOf(ty), form: formOf('Rabia Anwar'), decision: { action: 'confirm', by: 'Asma Javed (HR Manager)', at: new Date().toISOString(), effective_date: dayAfter(endOf(ty.doj)) },
      registration: { started_on: today, steps: [{ title: 'Documents prepared', done: true, date: today, by: 'Sana Khalid (HR Officer)' }, { title: 'Submitted to ICAP', done: false }, { title: 'Registered with ICAP', done: false }] } });
    await q(`UPDATE staff SET data = data || jsonb_build_object('probation_cleared_on', $2::text) WHERE id=$1`, [ty.sid, dayAfter(endOf(ty.doj))]);

    // leave (approved, one pending, one unpaid) — kept off attendance days
    const lt = Object.fromEntries((await q('SELECT id, name FROM leave_types')).rows.map(r => [r.name, r.id]));
    const leaveDays = {};
    const addLeave = async (p, type, a, b, status) => {
      const n = days.filter(d => d >= a && d <= b).length || 1;
      await q('INSERT INTO leave_requests(staff_id, type_id, from_date, to_date, days, reason, status, decided_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [p.sid, lt[type], a, b, n, 'Demo leave', status, status === 'Approved' ? new Date() : null]);
      if (status === 'Approved') for (const d of days) if (d >= a && d <= b) (leaveDays[p.sid] = leaveDays[p.sid] || new Set()).add(d);
    };
    if (days.length > 12) {
      await addLeave(P_(0, 2), 'Casual leave', days[4], days[4], 'Approved');
      await addLeave(P_(1, 4), 'Annual leave', days[8], days[10], 'Approved');
      await addLeave(P_(2, 5), 'Sick leave', days[12], days[12], 'Approved');
      await addLeave(P_(0, 5), 'Unpaid leave', days[6], days[7], 'Approved');
      await addLeave(P_(1, 2), 'Casual leave', days.at(-2), days.at(-2), 'Approved');
    }
    const fut = ymd(new Date(t0.getTime() + 10 * 864e5));
    await addLeave(P_(2, 2), 'Annual leave', fut, ymd(new Date(t0.getTime() + 12 * 864e5)), 'Pending');
    await addLeave(P_(0, 3), 'Exam / study leave', ymd(new Date(t0.getTime() + 14 * 864e5)), ymd(new Date(t0.getTime() + 18 * 864e5)), 'Pending');

    // attendance
    const absences = {};
    const jitter = (lat, lng, m) => [lat + (R() - 0.5) * 2 * m / 111000, lng + (R() - 0.5) * 2 * m / (111000 * Math.cos(lat * Math.PI / 180))];
    for (const p of people) {
      for (const d of days) {
        if (d < p.doj || leaveDays[p.sid]?.has(d)) continue;
        const isToday = d === today;
        if (!isToday && R() < 0.05) { if (d <= prevLast) absences[p.sid] = (absences[p.sid] || 0) + 1; continue; }
        if (isToday && R() < 0.3) continue;
        const site = sites.find(s => s.team.includes(p.sid) && d >= s.from);
        const place = site && R() < 0.85 ? { id: site.lid, lat: site.lat, lng: site.lng } : office;
        const [la, ln] = jitter(place.lat, place.lng, 250);
        const inMin = 8 * 60 + 35 + Math.floor(Math.min(R(), R(), R()) * 70), outMin = 17 * 60 + 15 + Math.floor(R() * 120);
        const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        const late = inMin > 9 * 60 + 15;
        const dist = attendance.haversine(la, ln, place.lat, place.lng);
        const doOut = !isToday;
        await q(`INSERT INTO attendance(staff_id, date, in_at, in_lat, in_lng, in_acc, in_loc_id, in_dist, out_at, out_lat, out_lng, out_acc, out_loc_id, out_dist, late, source)
          VALUES($1,$2,($3::timestamp AT TIME ZONE 'Asia/Karachi'),$4,$5,$6,$7,$8,($9::timestamp AT TIME ZONE 'Asia/Karachi'),$10,$11,$12,$13,$14,$15,'gps') ON CONFLICT DO NOTHING`,
          [p.sid, d, `${d} ${hm(inMin)}:00`, la, ln, 8 + Math.round(R() * 30), place.id, dist, doOut ? `${d} ${hm(outMin)}:00` : null, doOut ? la : null, doOut ? ln : null, doOut ? 12 : null, doOut ? place.id : null, doOut ? dist : null, late]);
      }
    }
    // one correction request waiting for approval
    const forgot = days.filter(d => d < today).at(-3);
    if (forgot) {
      await q('DELETE FROM attendance WHERE staff_id=$1 AND date=$2', [P_(1, 3).sid, forgot]);
      await q("INSERT INTO attendance_requests(staff_id, date, in_time, out_time, location_id, reason) VALUES($1,$2,'09:05','18:10',$3,'Phone battery died at the client site')", [P_(1, 3).sid, forgot, sites[2].lid]);
    }

    // reimbursement claims
    const claim = async (p, cat, amt, date, client, desc, status) => q('INSERT INTO reimbursements(staff_id, category, amount, expense_date, client, description, status) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id', [p.sid, cat, amt, date, client, desc, status]);
    const d0 = days[2] || today, d1 = days.at(-4) || today;
    const paidClaims = [(await claim(P_(0, 1), 'Travel — local', 3800, d0, CLIENTS[0][0], 'Careem rides to Korangi site, week 1', 'Approved')).rows[0].id,
      (await claim(P_(1, 1), 'Client visit / audit field work', 6500, d0, CLIENTS[2][0], 'Meals for audit team during stock count', 'Approved')).rows[0].id];
    await claim(P_(0, 2), 'Travel — local', 2400, d1, CLIENTS[0][0], 'Fuel for site visits', 'Submitted');
    await claim(P_(2, 1), 'Professional fees / CPD', 15000, d1, '', 'ICAP CPD seminar fee', 'Manager approved');
    await claim(P_(1, 2), 'Meals & refreshments', 1800, d1, CLIENTS[2][0], 'Late sitting dinner', 'Approved');
    await claim(P_(2, 4), 'Travel — out of station', 28500, d1, CLIENTS[5][0], 'Lahore store visits — airfare and hotel', 'Submitted');

    // a salary advance being recovered
    await q("INSERT INTO loans(staff_id, kind, amount, instalment, first_month, approved_by, reference, paid_on) VALUES($1,'advance',60000,20000,$2,'Kamran Haider','Demo advance',$3)", [P_(0, 2).sid, prevFirst, prevFirst]);
    await q("INSERT INTO one_off_payments(staff_id, month, kind, amount, taxable, approved_by, notes) VALUES($1,$2,'performance',50000,true,'Nadia Farooq','Demo bonus')", [P_(1, 1).sid, prevFirst]);

    // last month's payroll: absences from attendance, worked out, approved and paid
    for (const [sid, n] of Object.entries(absences)) await q("INSERT INTO absences(staff_id, month, days, notes) VALUES($1,$2,$3,'From attendance (demo)') ON CONFLICT(staff_id, month) DO UPDATE SET days=$3", [sid, prevFirst, n]);
    let run = (await q('SELECT * FROM pay_runs WHERE month=$1', [prevFirst])).rows[0];
    if (!run) {
      run = (await q("INSERT INTO pay_runs(month, pay_date, notes, prepared_by) VALUES($1,$2,'Demo data',$3) RETURNING *", [prevFirst, prevLast, req.user.id])).rows[0];
      run.month = prevFirst;
      await payroll.calculate(run, req.user);
      await q("UPDATE pay_runs SET status='paid', submitted_at=now(), approved_by=$2, approved_at=now(), paid_at=$3, paid_reference='Demo bank transfer' WHERE id=$1", [run.id, req.user.id, prevLast]);
      await q("UPDATE reimbursements SET status='Paid' WHERE run_id=$1", [run.id]);
    }
    /* ---------- engagements, timesheets, articleship, CPD, announcements, PF, an exit in progress ---------- */
    const addD = (d, n) => ymd(new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5));
    const mon = addD(today, -((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7));
    const engs = [];
    for (const [i, st] of sites.entries()) {
      const c = CLIENTS[i], kind = /internal/i.test(c[8]) ? 'Internal audit' : /tax/i.test(c[8]) ? 'Tax' : /advis|review/i.test(c[8]) ? 'Advisory' : 'Statutory audit';
      const e = (await q("INSERT INTO engagements(client_id, name, code, kind, partner_id, budget_hours, period_from, period_to, demo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,true) RETURNING id",
        [st.cid, c[8] || 'Audit FY2026', 'ENG-' + (101 + i), kind, partners[c[2]].id, 300 + Math.floor(R() * 6) * 100, st.from, nextLast])).rows[0].id;
      engs.push({ id: e, team: st.team });
    }
    for (const p of people) {
      const eng = engs.find(e => e.team.includes(p.sid));
      for (const [w, status] of [[-21, 'approved'], [-14, 'approved'], [-7, 'submitted']]) {
        const ws = addD(mon, w); let any = false;
        for (let d = 0; d < 5; d++) {
          const day = addD(ws, d); if (day < p.doj) continue; any = true;
          if (eng) { await q('INSERT INTO timesheet_entries(staff_id, week_start, date, engagement_id, hours) VALUES($1,$2,$3,$4,$5)', [p.sid, ws, day, eng.id, 7 + Math.floor(R() * 3) * 0.5]); if (R() < 0.3) await q("INSERT INTO timesheet_entries(staff_id, week_start, date, activity, hours) VALUES($1,$2,$3,'Firm admin',1)", [p.sid, ws, day]); }
          else await q('INSERT INTO timesheet_entries(staff_id, week_start, date, activity, hours) VALUES($1,$2,$3,$4,$5)', [p.sid, ws, day, pick(['Firm admin', 'Training / CPD', 'Internal meeting', 'Business development']), 7.5]);
        }
        if (any) await q('INSERT INTO timesheet_weeks(staff_id, week_start, status, submitted_at, approved_at) VALUES($1,$2,$3,now(),$4) ON CONFLICT DO NOTHING', [p.sid, ws, status, status === 'approved' ? new Date() : null]);
      }
    }
    // training contracts, exam attempts, CPD
    const trainees = people.filter(p => p.cat !== 'employee');
    for (const [i, p] of trainees.entries()) {
      const mo = p.cat === 'ca_trainee' ? 42 : 36; // ICAP training period is 3.5 years
      const start = i === 0 ? ymd(new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth() - (mo - 1), 1))) : p.doj;
      const end = ymd(new Date(new Date(start + 'T00:00:00Z').setUTCMonth(new Date(start + 'T00:00:00Z').getUTCMonth() + mo) - 864e5));
      await q("INSERT INTO articles(staff_id, body, contract_no, start_date, end_date, principal) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING", [p.sid, p.cat === 'acca' ? 'ACCA' : 'ICAP', 'TC-' + (4100 + i), start, end, partners[p.pi].name]);
      const body = p.cat === 'acca' ? 'ACCA' : 'ICAP';
      const papers = body === 'ICAP' ? [['CAF', 'CAF-1 Financial Accounting & Reporting I', 'Spring 2025', 'Pass', 64], ['CAF', 'CAF-5 Financial Accounting & Reporting II', 'Autumn 2025', 'Fail', 44], ['CAF', 'CAF-5 Financial Accounting & Reporting II', 'Spring 2026', 'Pass', 58], ['CFAP', 'CFAP-1 Advanced Accounting & Financial Reporting', 'Autumn 2026', 'Awaited', null]]
        : [['Applied Knowledge', 'BT Business & Technology', 'Mar 2025', 'Exempt', null], ['Applied Skills', 'FR Financial Reporting', 'Jun 2025', 'Pass', 61], ['Applied Skills', 'AA Audit & Assurance', 'Sep 2026', 'Awaited', null]];
      for (const [lv, paper, ses, res, mk] of papers) await q('INSERT INTO exam_attempts(staff_id, body, level, paper, session, result, marks, verified_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [p.sid, body, lv, paper, ses, res, mk, res === 'Awaited' ? null : req.user.id]);
      await q("INSERT INTO training_log(staff_id, area, from_date, to_date, hours, client, supervisor, notes, verified_by) VALUES($1,'Audit & assurance',$2,$3,$4,'Various clients',$5,'Hours brought forward from the training register',$6)",
        [p.sid, start, addD(today, -30), i === 0 ? 3900 : 300 + Math.floor(R() * 400), people.find(x => x.pi === p.pi && x.role === 'manager')?.name || '', req.user.id]);
    }
    const yr = today.slice(0, 4);
    for (const p of people.filter(x => x.role === 'manager' || x.k <= 2).slice(0, 6)) {
      const st = (await q('SELECT data FROM staff WHERE id=$1', [p.sid])).rows[0].data, qb = (st.quals || []).find(x => /member|qualified/i.test(x.status || ''));
      if (!qb) continue; const body = /icap/i.test(qb.body) ? 'ICAP' : /acca/i.test(qb.body) ? 'ACCA' : qb.body.slice(0, 20);
      for (const [title, prov, m, h, sd] of [['IFRS 18 — presentation and disclosure', body === 'ACCA' ? 'ACCA Pakistan' : 'ICAP', '03', 8, true], ['Audit quality and ISQM 1 refresher', 'Firm training', '06', 6, true], ['Reading — technical updates', 'Self-study', '09', 4, false]])
        await q('INSERT INTO cpd(staff_id, body, title, provider, date, hours, structured, verified_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [p.sid, body, title, prov, `${yr}-${m}-15`, h, sd, req.user.id]);
    }
    // announcements
    for (const [title, body, cat, pinned, parts] of [
      ['Office closed on 25 December', 'The office will be closed on Thursday 25 December for Quaid-e-Azam Day. Client teams on site should agree working arrangements with their manager.', 'Holiday', true, []],
      ['Updated leave policy', 'Exam / study leave for CA and ACCA trainees must now be applied for at least 14 days before the exam. See the Study pack for the policy document.', 'Policy', false, []],
      [`${partners[0].name} group: year-end planning meeting`, 'All staff in the group: planning meeting on Monday at 10:00 in the 3rd floor meeting room.', 'Event', false, [partners[0].id]],
    ]) await q('INSERT INTO announcements(title, body, category, pinned, partner_ids, starts_on, created_by, created_name, demo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,true)', [title, body, cat, pinned, parts, addD(today, -2), req.user.id, 'Asma Javed (HR Manager)']);
    // provident fund: opening balances and one loan against PF
    const pfm = (await q("SELECT id FROM staff WHERE data->>'demo'='true' AND (data->'pay'->>'in_pf')::boolean")).rows;
    for (const [i, r] of pfm.entries()) await q("INSERT INTO pf_ledger(staff_id, date, kind, amount, notes) VALUES($1,$2,'opening',$3,'Balance brought forward (demo)')", [r.id, `${yr}-07-01`, 150000 + i * 37500]);
    if (pfm[0]) await q("INSERT INTO loans(staff_id, kind, amount, instalment, first_month, approved_by, reference, notes, paid_on) VALUES($1,'pf_loan',80000,10000,$2,'Asma Javed','PF loan (demo)','Loan against provident fund',$3)", [pfm[0].id, ymd(new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth() + 1, 1))), today]);
    // one resignation in clearance
    const leaver = people.filter(p => p.cat === 'employee' && p.role !== 'manager' && !REL[p.name] && p.k > 1)[1];
    if (leaver) await q(`INSERT INTO exits(staff_id, type, status, reason, requested_lwd, notice_days, lwd, clearance, history) VALUES($1,'Resignation','clearance','Moving to industry role',$2,30,$2,$3,$4)`,
      [leaver.sid, addD(today, 24), JSON.stringify({ it: { done: false }, handover: { done: true, by: 'Reporting head (demo)', at: new Date().toISOString() } }), JSON.stringify([{ at: new Date().toISOString(), by: leaver.name, what: 'Resignation submitted (demo)' }, { at: new Date().toISOString(), by: 'Asma Javed (HR Manager)', what: 'Accepted (demo)' }])]);

    await log(req.user, 'demo', null, 'demo data loaded', `${people.length} staff, ${CLIENTS.length} clients, ${days.length} working days of attendance`);
    res.json({ staff: people.length, clients: CLIENTS.length, days: days.length, password: DEMO_PASSWORD,
      logins: people.filter(p => p.k <= 1 || REL[p.name]).map(p => ({ name: p.name, email: `${p.name.split(' ')[0].toLowerCase()}.${p.name.split(' ').at(-1).toLowerCase()}@${DOMAIN}`, role: p.role })).concat([{ name: 'Kamran Haider (partner — signs letters)', email: 'kamran.haider@' + DOMAIN, role: 'manager' }, { name: 'Saad Mirza (partner — Kiran\'s letter to sign)', email: 'saad.mirza@' + DOMAIN, role: 'manager' }, { name: 'Asma Javed (HR Manager — approves forms)', email: 'hr.manager@' + DOMAIN, role: 'hrmanager' }, { name: 'Sana Khalid (HR Officer)', email: 'hr@' + DOMAIN, role: 'hr' }, { name: 'Areeba Shah (CA trainee — form waiting for approval)', email: 'areeba.shah@' + DOMAIN, role: 'joiner' }, { name: 'Noman Akhtar (new joiner — still filling)', email: 'noman.akhtar@' + DOMAIN, role: 'joiner' }]) });
  }));
};
