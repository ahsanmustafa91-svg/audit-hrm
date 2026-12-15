/* One-time (Dec 2026): create the Audit Partner profile for Muhammad Shaukat Naseeb on the live system — a staff file,
   a partner login (role manager, must change password at first sign-in) and his own partner group with the standard
   sub-sections, with him as signing partner. Runs once, only on the hosted server, and never replaces an existing login. */
const HASH = '$2a$10$.RgK2AyF2K4Jq38Fxk7aRuFOId2/IrkHV2IWS2rSOIw57z/8EN3iG';

module.exports = async ({ q, settings, allotCode, DEFAULT_SUBS }) => {
  if (!process.env.RENDER) return;
  if (!(await q("INSERT INTO settings(key,value) VALUES('seed_partner_msn_v1','true') ON CONFLICT(key) DO NOTHING RETURNING key")).rows[0]) return;
  const S = await settings(), name = 'Muhammad Shaukat Naseeb', email = `shaukat.naseeb@${S.domain || 'firm.com.pk'}`;
  if ((await q('SELECT 1 FROM users WHERE lower(email)=$1', [email])).rows[0]) return;
  const today = (await q("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi','YYYY-MM-DD') d")).rows[0].d;
  let p = (await q('SELECT id FROM partners WHERE name=$1', [name])).rows[0];
  if (!p) { p = (await q('INSERT INTO partners(name, head_name, sort_order) VALUES($1,$1,10) RETURNING id', [name])).rows[0]; for (const s of DEFAULT_SUBS) await q('INSERT INTO subsections(partner_id, name) VALUES($1,$2) ON CONFLICT DO NOTHING', [p.id, s]); }
  const sub = (await q('SELECT id, name FROM subsections WHERE partner_id=$1 ORDER BY id LIMIT 1', [p.id])).rows[0];
  const data = { doj: today, designation: 'Audit Partner', personal: { name, email }, partner_id: p.id, subsection_id: sub?.id || null, section: `${name} › ${sub?.name || ''}`,
    contract: { status: 'Permanent', start: today }, confirmed_on: today, nok: {}, prof: {}, forms: {}, policies: {}, it: {}, education: [], quals: [], employment: [], references: [], bank: {}, gis: {} };
  const st = (await q("INSERT INTO staff(category, status, data) VALUES('employee','Completed',$1) RETURNING id", [JSON.stringify(data)])).rows[0];
  await allotCode(st.id, null, null).catch(e => console.error('partner code', e.message));
  const u = (await q("INSERT INTO users(email, pass_hash, role, name, staff_id, must_change) VALUES($1,$2,'manager',$3,$4,true) RETURNING id", [email, HASH, name, st.id])).rows[0];
  await q('UPDATE partners SET signatory_user_id=$1 WHERE id=$2', [u.id, p.id]);
  await q("INSERT INTO audit_log(user_name, entity, entity_id, action, detail) VALUES('System','staff',$1,'partner profile created',$2)", [st.id, `${name} · ${email}`]).catch(() => {});
  console.log('Partner profile created:', name, email);
};
