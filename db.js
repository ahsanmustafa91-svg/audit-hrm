const { Pool } = require('pg');

// Optional: keep all HRM tables in their own schema (e.g. when sharing a database with another app)
const SCHEMA_NAME = /^[a-z_][a-z0-9_]*$/.test(process.env.PGSCHEMA || '') ? process.env.PGSCHEMA : null;
if (!process.env.DATABASE_URL && process.env.NODE_ENV === 'production') {
  console.error('\n*** DATABASE_URL is not set. In Render: open this service > Environment > add DATABASE_URL = your database\'s Internal Database URL. ***\n');
  process.exit(1);
}
const url = process.env.DATABASE_URL || 'postgres://localhost/hrm';
const pool = new Pool({
  connectionString: url,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false,
  max: 5,
  ...(SCHEMA_NAME ? { options: `-c search_path=${SCHEMA_NAME}` } : {}),
});

const q = (text, params) => pool.query(text, params);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'employee', name TEXT NOT NULL, staff_id INT,
  must_change BOOLEAN DEFAULT false, active BOOLEAN DEFAULT true, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS staff(
  id SERIAL PRIMARY KEY, code TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'Draft',
  category TEXT NOT NULL DEFAULT 'employee', data JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS files(
  id SERIAL PRIMARY KEY, staff_id INT REFERENCES staff(id) ON DELETE CASCADE, kind TEXT NOT NULL,
  name TEXT, mime TEXT, size INT, bytes BYTEA, uploaded_by INT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS leave_types(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, days NUMERIC NOT NULL DEFAULT 0, paid BOOLEAN DEFAULT true,
  category TEXT, active BOOLEAN DEFAULT true);
CREATE TABLE IF NOT EXISTS holidays(id SERIAL PRIMARY KEY, date DATE UNIQUE NOT NULL, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS leave_requests(
  id SERIAL PRIMARY KEY, staff_id INT REFERENCES staff(id) ON DELETE CASCADE, type_id INT REFERENCES leave_types(id),
  from_date DATE NOT NULL, to_date DATE NOT NULL, half_day BOOLEAN DEFAULT false, days NUMERIC NOT NULL,
  reason TEXT, status TEXT NOT NULL DEFAULT 'Pending', decided_by INT, decided_at TIMESTAMPTZ, comment TEXT,
  created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS salary(staff_id INT PRIMARY KEY REFERENCES staff(id) ON DELETE CASCADE, data JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS payroll_runs(
  id SERIAL PRIMARY KEY, month TEXT UNIQUE NOT NULL, status TEXT NOT NULL DEFAULT 'Draft',
  created_by INT, created_at TIMESTAMPTZ DEFAULT now(), finalized_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS payslips(
  id SERIAL PRIMARY KEY, run_id INT REFERENCES payroll_runs(id) ON DELETE CASCADE, staff_id INT REFERENCES staff(id) ON DELETE CASCADE,
  data JSONB NOT NULL, net NUMERIC NOT NULL, UNIQUE(run_id, staff_id));
CREATE TABLE IF NOT EXISTS reimbursements(
  id SERIAL PRIMARY KEY, staff_id INT REFERENCES staff(id) ON DELETE CASCADE, category TEXT NOT NULL, amount NUMERIC NOT NULL,
  expense_date DATE NOT NULL, client TEXT, description TEXT, receipt_file_id INT, status TEXT NOT NULL DEFAULT 'Submitted',
  manager_by INT, manager_at TIMESTAMPTZ, finance_by INT, finance_at TIMESTAMPTZ, comment TEXT, run_id INT,
  created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS audit_log(
  id SERIAL PRIMARY KEY, at TIMESTAMPTZ DEFAULT now(), user_id INT, user_name TEXT,
  entity TEXT, entity_id INT, action TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS audit_entity ON audit_log(entity, entity_id);
`;

// FY2026-27 salaried slabs (Finance Act 2026): [from, fixed, rate on excess]
const DEFAULT_SETTINGS = {
  firmName: 'Audit Firm',
  prefix: 'GT',
  domain: 'firm.com.pk',
  itEmail: 'it@firm.com.pk',
  allowSignup: true,
  weekend: [0, 6],
  pfRate: 10,
  eobiEmployee: 0,
  eobiEmployer: 0,
  medicalExemptPct: 10,
  taxYear: '2026-27',
  taxSlabs: [
    [0, 0, 0], [600000, 0, 1], [1200000, 6000, 11], [2200000, 116000, 20],
    [3200000, 316000, 25], [4100000, 541000, 29], [5600000, 976000, 32], [7000000, 1424000, 35],
  ],
};

const DEFAULT_LEAVE = [
  ['Annual leave', 14, true, null], ['Casual leave', 10, true, null], ['Sick leave', 8, true, null],
  ['Exam / study leave', 20, true, 'ca_trainee,acca'], ['Maternity leave', 90, true, null], ['Unpaid leave', 0, false, null],
];

async function init(bcrypt) {
  if (SCHEMA_NAME) await q(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA_NAME}`);
  await q(SCHEMA);
  const s = await q('SELECT key FROM settings');
  const have = new Set(s.rows.map(r => r.key));
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS))
    if (!have.has(k)) await q('INSERT INTO settings(key,value) VALUES($1,$2)', [k, JSON.stringify(v)]);
  const lt = await q('SELECT count(*)::int n FROM leave_types');
  if (!lt.rows[0].n)
    for (const [n, d, p, c] of DEFAULT_LEAVE)
      await q('INSERT INTO leave_types(name,days,paid,category) VALUES($1,$2,$3,$4)', [n, d, p, c]);
  const u = await q("SELECT count(*)::int n FROM users WHERE role='admin'");
  if (!u.rows[0].n) {
    const email = (process.env.ADMIN_EMAIL || 'admin@firm.com.pk').toLowerCase();
    const pass = process.env.ADMIN_PASSWORD || 'ChangeMe!2026';
    await q('INSERT INTO users(email,pass_hash,role,name,must_change) VALUES($1,$2,$3,$4,true) ON CONFLICT (email) DO NOTHING',
      [email, await bcrypt.hash(pass, 10), 'admin', 'HR Administrator']);
    console.log('Admin user created:', email);
  }
}

module.exports = { pool, q, init, DEFAULT_SETTINGS };
