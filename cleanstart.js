/* One-time clean start for the live system (Dec 2026): removes the demo firm and every record entered while testing,
   keeps the Admin and the firm's configuration (settings, leave types, tax tables, holidays, office location, study pack),
   and adds a "Senior Manager HR" login with HR Manager rights. Runs once, and only on a database that holds demo data,
   so a new installation is never touched. */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

module.exports = async ({ q, settings }) => {
  const first = (await q("INSERT INTO settings(key,value) VALUES('clean_start_v1','true') ON CONFLICT(key) DO NOTHING RETURNING key")).rows[0];
  if (!first) return;
  const demo = (await q("SELECT count(*)::int n FROM users WHERE email LIKE '%@demo.firm.pk'")).rows[0].n;
  if (!demo) return;
  const del = async sql => q(sql).catch(e => console.error('clean start:', sql.slice(0, 60), e.message));
  // everything that belongs to people, clients or past activity
  for (const t of ['interviews', 'notices', 'announcements', 'inc_cycles', 'pay_runs', 'reimbursements', 'leave_requests', 'files', 'push_log', 'audit_log'])
    await del(`DELETE FROM ${t}`);
  await del("DELETE FROM users WHERE role <> 'admin' OR email LIKE '%@demo.firm.pk'");
  await del('DELETE FROM staff');                     // cascades to attendance, salaries, timesheets, probation, exits, PF, loans…
  await del('DELETE FROM clients');                   // cascades to client sites, deployments, engagements
  await del('DELETE FROM partners');                  // cascades to sub-sections
  await del("DELETE FROM locations WHERE kind='client'");
  await del('DELETE FROM study_docs WHERE demo');
  // second login: Senior Manager HR, same rights as HR Manager. Its password is set by the Admin (Settings › Users › Reset password).
  const domain = (await settings()).domain || 'firm.com.pk';
  const email = `seniormanager.hr@${domain}`;
  await q(`INSERT INTO users(email, pass_hash, role, name, must_change) VALUES($1,$2,'hrmanager','Senior Manager HR',true)
    ON CONFLICT(email) DO UPDATE SET role='hrmanager', active=true`, [email, await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10)]);
  const admin = (await q("SELECT id, name FROM users WHERE role='admin' ORDER BY id LIMIT 1")).rows[0];
  await q("INSERT INTO audit_log(user_id, user_name, entity, action, detail) VALUES($1,$2,'system','clean start','Demo and test data removed; Senior Manager HR login added')", [admin?.id || null, admin?.name || 'System']).catch(() => {});
  console.log('Clean start done: demo and test data removed; logins left: Admin and', email);
};
