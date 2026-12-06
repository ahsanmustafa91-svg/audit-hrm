{
/* ================= constants ================= */
const SECTIONS = ['Audit & Assurance', 'Tax', 'Advisory', 'Corporate & Secretarial', 'IT Audit', 'Finance & Admin', 'HR', 'IT'];
const CATS = { employee: { t: 'Employee', d: 'Permanent or contract staff' }, trainee: { t: 'Trainee', d: 'CA / ACCA articles' }, other: { t: 'Other', d: 'Intern, consultant, short term' } };
const FORMS = { app: 'Employee application form', src: 'Staff record card', evc: 'Consent for employment verification', gis: 'GIS (group insurance) form' };
const formsFor = c => c === 'employee' ? ['app', 'src', 'evc', 'gis'] : ['src', 'gis'];
const STATUSES = ['Permanent', 'Contract', 'Probation', 'Trainee (articles)', 'Internship', 'Consultant'];
const POL = { manual: 'Audit manual', coc: 'Code of conduct & ethics', ind: 'Independence & confidentiality declaration', aup: 'IT acceptable use policy', hr: 'HR policies (leave, attendance, conduct)', har: 'Anti-harassment policy' };
const DOCS = { academic: 'Academic documents', professional: 'Professional documents', cnic_front: 'CNIC — front', cnic_back: 'CNIC — back', photo: 'Passport-size photos (2)' };
const CLAIM_CATS = ['Travel — local', 'Travel — out of station', 'Client visit / audit field work', 'Meals & refreshments', 'Mobile / internet', 'Medical', 'Professional fees / CPD', 'Stationery & printing', 'Other'];
const ROLES = { admin: 'Admin', hr: 'HR', manager: 'Manager', employee: 'Employee', joiner: 'New joiner' };

/* ================= helpers ================= */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], root = $('#root');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const rs = n => 'Rs ' + Math.round(+n || 0).toLocaleString('en-PK');
const fmtT = t => { const d = new Date(t); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
const get = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
const set = (o, p, v) => { const k = p.split('.'); let a = o; k.slice(0, -1).forEach(x => { a[x] = a[x] ?? {}; a = a[x]; }); a[k.at(-1)] = v; };
const pill = s => `<span class="pill ${/Approved|Completed|Paid|Finalized|Created/.test(s) ? 'ok' : /Pending|Submitted|Manager approved|Draft|Requested/.test(s) ? 'warn' : /Rejected|Left/.test(s) ? 'bad' : /Cancelled/.test(s) ? 'grey' : ''}">${esc(s)}</span>`;

async function api(method, url, body, isForm) {
  const o = { method, headers: {} };
  if (body !== undefined) { if (isForm) o.body = body; else { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); } }
  const r = await fetch(url, o);
  let j = null; try { j = await r.json(); } catch {}
  if (r.status === 401 && url !== '/api/login') { ME = null; render(); throw new Error('Please sign in'); }
  if (!r.ok) throw new Error(j?.error || 'Request failed');
  return j;
}
function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), 3200); }
function modal(html, onMount) {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="card">${html}</div>`; document.body.append(m);
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) m.remove(); });
  onMount && onMount(m, () => m.remove()); return m;
}
function ask(msg, ok, label = 'Confirm') {
  modal(`<p>${esc(msg)}</p><div class="actions"><button class="btn ghost" data-close>Cancel</button><button class="btn danger" data-y>${label}</button></div>`,
    (m, close) => m.querySelector('[data-y]').onclick = async () => { close(); try { await ok(); } catch (e) { toast(e.message); } });
}
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };
new MutationObserver(() => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, p = c; while (p = p.previousElementSibling) i += p.colSpan; c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || ''; } }).observe(document.body, { childList: true, subtree: true });

let ME = null, S = {}, PUB = {}, W = null, loginTab = 'in';
const PORTAL = location.pathname.replace(/\/+$/, '') === '/admin' ? 'admin' : 'emp';
document.body.classList.add(PORTAL === 'admin' ? 'p-admin' : 'p-emp');
const isHR = () => ME && (ME.role === 'admin' || ME.role === 'hr');
const adminUI = () => PORTAL === 'admin' && isHR();

/* ================= checklist ================= */
function checklist(r) {
  const it = [], f = k => (r.files || []).filter(x => x.kind === k).length;
  formsFor(r.category).forEach(k => it.push([FORMS[k] + ' received', !!(get(r, 'forms.' + k + '.r') || f('form_' + k) || formOnline(r, k))]));
  it.push(['Education details', (r.education || []).some(x => x.degree && x.institute)]);
  it.push(['Bank details (IBAN)', /^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(r.bank?.iban || '')]);
  it.push(['Academic documents', f('academic') > 0]);
  it.push(['Professional documents', f('professional') > 0 || r.category !== 'employee']);
  it.push(['CNIC copy (front & back)', f('cnic_front') > 0 && f('cnic_back') > 0]);
  it.push(['2 passport photos', f('photo') >= 2]);
  const p = r.personal || {}, n = r.nok || {}, c = r.contract || {};
  it.push(['Main database entry', !!(p.name && p.father && p.dob && /^\d{5}-\d{7}-\d$/.test(p.cnic || '') && p.mobile && p.address && n.name && n.mobile && r.section && c.status)]);
  it.push(['Contract terms recorded', !!(c.start && (c.terms || c.probation || c.end))]);
  it.push(['Staff code allotted', !!r.code]);
  it.push(['Policies & audit manual shared', Object.keys(POL).every(k => get(r, 'policies.' + k + '.shared'))]);
  if (r.category === 'employee') it.push(['Official email created by IT', get(r, 'it.status') === 'Created']);
  return it;
}
function formOnline(r, k) {
  const d = r.decl || {}, p = r.personal || {};
  if (k === 'app') return !!((r.education || []).some(x => x.degree) && d.truth && d.sign);
  if (k === 'src') return !!(p.name && p.father && p.dob && p.cnic && p.address && r.nok?.name && d.truth);
  if (k === 'evc') return !!(d.evc && d.sign);
  if (k === 'gis') return !!(r.gis?.name && r.gis?.relation);
  return false;
}
const pct = r => { const c = checklist(r); return Math.round(c.filter(x => x[1]).length / c.length * 100); };
const pending = r => checklist(r).filter(x => !x[1]).map(x => x[0]);
const mkEmail = r => { const n = (r.personal?.name || '').toLowerCase().replace(/[^a-z ]/g, '').trim().split(/\s+/); return n[0] ? (n.length > 1 ? n[0] + '.' + n.at(-1) : n[0]) + '@' + S.domain : ''; };

/* ================= login ================= */
async function vLogin() {
  try { PUB = await api('GET', '/api/public-settings'); } catch {}
  root.innerHTML = `<div class="login"><div class="side"><div class="mark"><i></i>${esc(PUB.firmName || 'Audit Firm')} · ${PORTAL === 'admin' ? 'HR Admin Portal' : 'Employee Portal'}</div>
  ${PORTAL === 'admin' ? `<div><h1>HR administration</h1><ul><li>Onboarding, staff database and staff codes</li><li>Leave approvals, balances and holidays</li><li>Monthly payroll, payslips and bank file</li><li>Reimbursement approvals and firm settings</li></ul></div>
  <p class="small" style="color:#D8CDEB">For HR and administrators only · <a href="/" style="color:#fff">Go to the Employee Portal</a></p>`
  : `<div><h1>Your HR, in one place.</h1><ul><li>Apply for leave and see your balances</li><li>Submit reimbursement claims with receipts</li><li>Download your monthly payslips</li><li>New joiners: complete your onboarding form</li></ul></div>
  <p class="small" style="color:#D8CDEB">Staff self-service · HR team? <a href="/admin" style="color:#fff">HR Admin Portal</a></p>`}</div>
  <div class="form">${PUB.allowSignup && PORTAL === 'emp' ? `<div class="tabs"><button class="${loginTab === 'in' ? 'on' : ''}" data-tab="in">Sign in</button><button class="${loginTab === 'up' ? 'on' : ''}" data-tab="up">New joiner</button></div>` : ''}
  ${loginTab === 'in' || !PUB.allowSignup || PORTAL === 'admin' ? `<h2>${PORTAL === 'admin' ? 'HR sign in' : 'Sign in'}</h2><form id="lf" class="grid">
    <label class="f">Email<input name="email" type="email" required autocomplete="username"></label>
    <label class="f">Password<input name="password" type="password" required autocomplete="current-password"></label>
    <p class="err" id="le"></p><button class="btn">Sign in</button></form>`
    : `<h2>Start your onboarding</h2><p class="muted small">Create an account to fill your onboarding form and upload your documents. HR will review and complete your file.</p>
    <form id="rf" class="grid"><label class="f">Full name (as on CNIC)<input name="name" required></label><label class="f">Personal email<input name="email" type="email" required></label>
    <label class="f">Create password (8+ characters)<input name="password" type="password" minlength="8" required autocomplete="new-password"></label>
    <p class="err" id="le"></p><button class="btn">Create account & start</button></form>`}</div></div>`;
  $$('[data-tab]').forEach(b => b.onclick = () => { loginTab = b.dataset.tab; vLogin(); });
  const form = $('#lf') || $('#rf');
  form.onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(form)); d.portal = PORTAL;
    try { ME = await api('POST', form.id === 'lf' ? '/api/login' : '/api/register', d); location.hash = ''; boot(); }
    catch (er) { $('#le').textContent = er.message; }
  };
}
function forceChange() {
  modal(`<h2>Set a new password</h2><p class="muted small">You are using a temporary password. Choose your own to continue.</p>
  <form class="grid" id="pw"><label class="f">Current (temporary) password<input name="current" type="password" required></label>
  <label class="f">New password (8+ characters)<input name="next" type="password" minlength="8" required autocomplete="new-password"></label><p class="err" id="pe"></p><button class="btn">Save password</button></form>`,
    (m, close) => m.querySelector('#pw').onsubmit = async e => {
      e.preventDefault();
      try { await api('POST', '/api/password', Object.fromEntries(new FormData(e.target))); ME.must_change = false; close(); toast('Password updated'); }
      catch (er) { m.querySelector('#pe').textContent = er.message; }
    });
}

/* ================= shell & routing ================= */
function navItems() {
  const r = ME.role;
  if (PORTAL === 'admin') return [['HR', [['dash', 'Dashboard'], ['new', 'New entrant'], ['staff', 'Staff'], ['leave', 'Leave'], ['payroll', 'Payroll'], ['claims', 'Reimbursements'], ['settings', 'Settings']]]];
  if (r === 'joiner') return [['', [['my', 'My onboarding']]]];
  const n = [['', [['home', 'Home'], ['myleave', 'Leave'], ['myclaims', 'Claims'], ['payslips', 'Payslips'], ['me', 'Profile']]]];
  if (r === 'manager') n[0][1].splice(1, 0, ['approvals', 'Approvals'], ['team', 'My team']);
  return n;
}
const ADMIN_ROUTES = ['dash', 'new', 'staff', 'edit', 'leave', 'payroll', 'claims', 'settings', 'slip', 'card'];
const EMP_ROUTES = ['card', 'home', 'myleave', 'myclaims', 'payslips', 'me', 'slip', 'my', 'approvals', 'team', 'staff'];
function shell(inner, cur) {
  const groups = navItems();
  root.innerHTML = `<div class="shell"><nav class="rail"><div class="mark"><i></i>${esc(S.firmName || 'Audit Firm')}<small>${PORTAL === 'admin' ? 'HR Admin' : 'Employee Portal'}</small></div>
  ${groups.map(([g, items]) => `${g ? `<div class="grp">${g}</div>` : ''}${items.map(([k, t]) => `<a href="#${k}" class="${cur === k ? 'on' : ''}">${t}</a>`).join('')}`).join('')}
  <div class="who"><span>${esc(ME.name)} · ${ROLES[ME.role]}</span><br>${PORTAL === 'admin' && ME.staff_id ? '<a class="sw" href="/">My employee portal</a>' : ''}${PORTAL === 'emp' && isHR() ? '<a class="sw" href="/admin">HR Admin Portal</a>' : ''}<button id="chpw">Change password</button><button id="out">Sign out</button></div></nav><main>${inner}</main></div>`;
  $('#out').onclick = async () => { await api('POST', '/api/logout'); ME = null; history.replaceState(null, '', location.pathname); render(); };
  $('#chpw').onclick = forceChange;
}
const loading = cur => shell('<p class="muted">Loading…</p>', cur);
async function render() {
  if (!ME) return vLogin();
  if (PORTAL === 'admin' && !isHR()) { root.innerHTML = `<div class="login"><div class="side"><div class="mark"><i></i>HR Admin Portal</div></div><div class="form"><h2>This portal is for HR staff</h2><p class="muted">Your account uses the Employee Portal.</p><a class="btn" href="/">Go to the Employee Portal</a></div></div>`; return; }
  if (PORTAL === 'emp' && isHR() && !ME.staff_id) { root.innerHTML = `<div class="login"><div class="side"><div class="mark"><i></i>Employee Portal</div></div><div class="form"><h2>Your account is an HR administrator account</h2><p class="muted">It isn't linked to a staff record, so there's nothing to show here.</p><a class="btn" href="/admin">Go to the HR Admin Portal</a></div></div>`; return; }
  const h = location.hash.slice(1) || (PORTAL === 'admin' ? 'dash' : ME.role === 'joiner' ? 'my' : 'home');
  let [k, id] = h.split('-');
  if (!(PORTAL === 'admin' ? ADMIN_ROUTES : EMP_ROUTES).includes(k)) k = PORTAL === 'admin' ? 'dash' : ME.role === 'joiner' ? 'my' : 'home';
  if (ME.role === 'joiner' && k !== 'my' && k !== 'card') k = 'my';
  const routes = { dash: vDash, new: () => startWiz(null), staff: id ? () => vProfile(+id) : vStaff, edit: () => startWiz(+id), leave: vLeaveHR, payroll: id ? () => vRun(+id) : vPayroll,
    claims: vClaimsHR, settings: vSettings, approvals: vApprovals, home: vHome, team: vStaff, card: () => vCard(+id || ME.staff_id), me: () => vProfile(ME.staff_id, true), myleave: vMyLeave, myclaims: vMyClaims, payslips: vMyPayslips, slip: () => vSlip(+id), my: vMy };
  try { await routes[k](); } catch (e) { shell(`<div class="errs">${esc(e.message)}</div>`, k); }
  if (ME?.must_change && !$('.modal')) forceChange();
}
window.addEventListener('hashchange', () => { if (W && !location.hash.startsWith('#new') && !location.hash.startsWith('#edit') && !location.hash.startsWith('#my')) W = null; render(); window.scrollTo(0, 0); });
async function boot() {
  try { ME = await api('GET', '/api/me'); S = await api('GET', '/api/settings'); } catch { ME = null; }
  render();
}

/* ================= dashboard ================= */
async function vDash() {
  loading('dash');
  const d = await api('GET', '/api/dashboard');
  if (!isHR()) {
    return shell(`<div class="head"><h1>Team dashboard</h1></div><div class="grid g3">
    <a class="card kpi" href="#approvals"><b>${d.teamLeave}</b><span class="muted small">Leave requests to approve</span></a>
    <a class="card kpi" href="#approvals"><b>${d.teamClaims}</b><span class="muted small">Claims to approve</span></a>
    <a class="card kpi" href="#staff"><b>${d.teamSize}</b><span class="muted small">People reporting to you</span></a></div>`, 'dash');
  }
  const staff = await api('GET', '/api/staff');
  const open = staff.filter(s => ['Draft', 'Submitted', 'In progress'].includes(s.status)).sort((a, b) => (a.doj || '').localeCompare(b.doj || ''));
  const max = Math.max(1, ...d.bySection.map(x => x.n));
  shell(`<div class="head"><div><h1>HR dashboard</h1><p class="muted">${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div><div class="acts"><button class="btn ghost" id="invite">Invite joiner to fill form</button><a class="btn" href="#new">+ New entrant (HR fills)</a></div></div>
  <div class="grid g4">
   <a class="card kpi" href="#staff"><b>${d.total}</b><span class="muted small">Staff on file</span></a>
   <a class="card kpi" href="#staff"><b>${d.onboarding}</b><span class="muted small">Onboarding open · ${d.submitted} awaiting review</span></a>
   <a class="card kpi" href="#leave"><b>${d.leavePending}</b><span class="muted small">Leave requests pending</span></a>
   <a class="card kpi" href="#claims"><b>${d.claimsPending}</b><span class="muted small">Claims pending approval</span></a></div>
  <div class="grid g2" style="margin-top:14px"><div class="card"><h2>Open onboarding files</h2>
   ${open.length ? `<table class="stack"><thead><tr><th>Joiner</th><th>Joining</th><th>Progress</th><th>Next pending item</th></tr></thead><tbody>
   ${open.map(s => `<tr class="click" data-go="#staff-${s.id}"><td><b>${esc(s.personal?.name || 'Unnamed')}</b><br><span class="muted small">${esc(CATS[s.category]?.t)} · ${esc(s.status)}</span></td><td class="nowrap">${esc(s.doj || '')}</td><td><div class="bar"><i style="width:${pct(s)}%"></i></div><span class="small muted">${pct(s)}%</span></td><td class="small">${esc(pending(s)[0] || '—')}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No open files.</p>'}</div>
  <div><div class="card"><h2>On leave today</h2>${d.onLeaveToday.length ? d.onLeaveToday.map(x => `<div class="row"><b>${esc(x.name)}</b><span class="muted small">${esc(x.type)}</span></div>`).join('') : '<p class="muted">Everyone is in today.</p>'}</div>
  <div class="card"><h2>Payroll</h2><p>${d.lastRun ? `Last run: <b>${esc(d.lastRun.month)}</b> ${pill(d.lastRun.status)}` : 'No payroll run yet.'}</p><a class="btn ghost sm" href="#payroll">Open payroll</a></div>
  <div class="card"><h2>Headcount by section</h2>${d.bySection.map(x => `<div style="display:grid;grid-template-columns:minmax(0,1fr) 2fr 30px;gap:10px;align-items:center;padding:4px 0"><span class="small">${esc(x.section)}</span><div class="bar"><i style="width:${x.n / max * 100}%"></i></div><span class="small right">${x.n}</span></div>`).join('') || '<p class="muted">No staff yet.</p>'}</div></div></div>`, 'dash');
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  $('#invite').onclick = inviteJoiner;
}

/* ================= staff record card ================= */
function cardHtml(r) {
  const p = r.personal || {}, row = (l, v) => `<tr><th style="width:38%">${l}</th><td>${esc(v || '—')}</td></tr>`;
  const tbl = (cols, rows) => rows.length ? `<div class="scroll"><table><thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${rows.map(x => `<tr>${cols.map(c => `<td>${esc(x[c[0]] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="muted small">None given.</p>';
  const photo = (r.files || []).find(f => f.kind === 'photo');
  return `<div class="slip rcard"><header><div><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(S.firmName || PUB.firmName || 'Audit Firm')}</div><h2 style="margin-top:8px">Staff record card</h2><p class="muted small" style="margin:4px 0 0">${esc(CATS[r.category]?.t)} · ${esc(r.section || '')} ${r.designation ? '· ' + esc(r.designation) : ''}<br>Staff code: <b>${esc(r.code || 'not yet allotted')}</b> · Joining: ${esc(r.doj || '')}</p></div>
  ${photo ? `<img src="/api/files/${photo.id}" alt="" style="width:96px;height:116px;object-fit:cover;border-radius:6px;border:1px solid var(--line)">` : ''}</header>
  <h3>Personal</h3><table>${row('Name', p.name)}${row("Father's / husband's name", p.father)}${row('Date of birth', p.dob)}${row('Place of birth', p.birth_place)}${row('CNIC', (p.cnic || '') + (p.cnic_expiry ? ' (expires ' + p.cnic_expiry + ')' : ''))}${row('Gender / marital status', [p.gender, p.marital].filter(Boolean).join(' · '))}${row('Nationality', p.nationality)}</table>
  <h3 style="margin-top:16px">Contact</h3><table>${row('Mobile', [p.mobile, p.alt_mobile].filter(Boolean).join(' / '))}${row('Email', p.email)}${row('Current address', p.address)}${row('Permanent address', p.perm_address)}${row('Next of kin', [r.nok?.name, r.nok?.relation, r.nok?.mobile].filter(Boolean).join(' · '))}</table>
  <h3 style="margin-top:16px">Education</h3>${tbl([['degree', 'Degree'], ['institute', 'Institution'], ['major', 'Major'], ['year', 'Year'], ['grade', 'Grade']], (r.education || []).filter(x => x.degree))}
  <h3 style="margin-top:16px">Professional qualifications</h3>${tbl([['body', 'Body'], ['status', 'Status'], ['regno', 'Reg. no.'], ['papers', 'Papers passed'], ['year', 'Year']], (r.quals || []).filter(x => x.body))}
  <h3 style="margin-top:16px">Employment history</h3>${tbl([['employer', 'Organisation'], ['designation', 'Designation'], ['from', 'From'], ['to', 'To'], ['reason', 'Reason for leaving']], (r.employment || []).filter(x => x.employer))}
  <h3 style="margin-top:16px">References</h3>${tbl([['name', 'Name'], ['designation', 'Designation'], ['phone', 'Phone'], ['email', 'Email'], ['relation', 'Relation']], (r.references || []).filter(x => x.name))}
  <h3 style="margin-top:16px">Bank & insurance</h3><table>${row('Salary account', [r.bank?.name, r.bank?.branch].filter(Boolean).join(', '))}${row('Account title', r.bank?.title)}${row('IBAN', r.bank?.iban)}${row('NTN', r.bank?.ntn)}${row('GIS nominee', [r.gis?.name, r.gis?.relation, r.gis?.cnic, r.gis?.share ? r.gis.share + '%' : ''].filter(Boolean).join(' · '))}</table>
  <h3 style="margin-top:16px">Declaration</h3><p class="small">${r.decl?.truth ? '✓ Information confirmed true and complete' : '○ Not confirmed'}<br>${r.decl?.evc ? '✓ Consent given for employment, education and reference verification' : '○ Verification consent not given'}<br>Signed: <b>${esc(r.decl?.sign || '—')}</b> ${r.decl?.date ? 'on ' + esc(r.decl.date) : ''}</p></div>`;
}
async function vCard(id) {
  loading(PORTAL === 'admin' ? 'staff' : 'me');
  const r = await api('GET', '/api/staff/' + id);
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print / save as PDF</button></div>${cardHtml(r)}`, PORTAL === 'admin' ? 'staff' : 'me');
}

/* ================= employee home ================= */
async function vHome() {
  loading('home');
  const [bal, lv, cl, ps] = await Promise.all([api('GET', '/api/leave/balance/' + ME.staff_id), api('GET', '/api/leave/requests?scope=mine'), api('GET', '/api/reimb?scope=mine'), api('GET', '/api/payslips/mine')]);
  const d = ME.role === 'manager' ? await api('GET', '/api/dashboard') : null;
  const hour = new Date().getHours();
  const upcoming = lv.filter(l => l.status === 'Approved' && l.to >= today()).slice(0, 3);
  const openClaims = cl.filter(c => ['Submitted', 'Manager approved', 'Approved'].includes(c.status));
  shell(`<div class="head"><div><h1>Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${esc(ME.name.split(' ')[0])}</h1><p class="muted">${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
  <div class="acts"><a class="btn ghost" href="#myclaims" id="qc">+ New claim</a><a class="btn" href="#myleave" id="ql">Apply for leave</a></div></div>
  ${d ? `<a class="card kpi" href="#approvals" style="display:block;margin-bottom:14px;border-color:var(--p2)"><b>${d.teamLeave + d.teamClaims}</b><span class="muted small">Requests waiting for your approval · ${d.teamLeave} leave, ${d.teamClaims} claims</span></a>` : ''}
  <h2 style="margin-bottom:10px">Leave balance</h2><div class="bal">${bal.filter(b => b.paid).map(b => `<div><b>${b.balance}</b><span class="small">${esc(b.name)}</span><div class="small muted">of ${b.entitlement} days</div></div>`).join('')}</div>
  <div class="grid g3" style="margin-top:14px">
   <div class="card"><h2>Latest payslip</h2>${ps[0] ? `<p style="margin:10px 0 4px" class="muted small">${esc(ps[0].month)}</p><b style="font-family:'Inter Tight';font-size:26px;color:var(--p)">${rs(ps[0].net)}</b><p><a href="#slip-${ps[0].id}">View payslip ›</a></p>` : '<p class="muted">No payslips yet.</p>'}</div>
   <div class="card"><h2>My leave</h2>${lv.filter(l => l.status === 'Pending').map(l => `<div class="row"><span>${esc(l.type)} · ${esc(l.from)}</span>${pill(l.status)}</div>`).join('')}${upcoming.map(l => `<div class="row"><span>${esc(l.type)} · ${esc(l.from)}${l.to !== l.from ? ' → ' + esc(l.to) : ''}</span>${pill(l.status)}</div>`).join('') || (lv.some(l => l.status === 'Pending') ? '' : '<p class="muted">No pending or upcoming leave.</p>')}</div>
   <div class="card"><h2>Open claims</h2>${openClaims.slice(0, 4).map(c => `<div class="row"><span>${esc(c.category)} · ${rs(c.amount)}</span>${pill(c.status)}</div>`).join('') || '<p class="muted">No open claims.</p>'}</div></div>`, 'home');
  $('#ql').onclick = e => { e.preventDefault(); leaveForm(null); };
}

/* ================= invite joiner ================= */
function inviteJoiner() {
  modal(`<h2>Invite a new joiner</h2><p class="muted small">Creates their file and a login. They fill in the full onboarding form themselves in the Employee Portal; you review and complete it afterwards.</p>
  <form id="inv" class="grid"><label class="f">Full name<input name="name" required></label><label class="f">Personal email (their login)<input type="email" name="email" required></label>
  <div class="grid g2"><label class="f">Category<select name="category">${Object.entries(CATS).map(([k, v]) => `<option value="${k}">${v.t}</option>`).join('')}</select></label><label class="f">Date of joining<input type="date" name="doj" required value="${today()}"></label>
  <label class="f">Section<select name="section" required><option value="">Select…</option>${SECTIONS.map(x => `<option>${esc(x)}</option>`).join('')}</select></label><label class="f">Designation<input name="designation"></label></div>
  <p class="err" id="ie"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Create invite</button></div></form>`,
  m => m.querySelector('#inv').onsubmit = async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try {
      const { id } = await api('POST', '/api/staff', { category: f.category, status: 'Draft', doj: f.doj, section: f.section, designation: f.designation, personal: { name: f.name, email: f.email }, contract: { status: f.category === 'trainee' ? 'Trainee (articles)' : 'Probation', start: f.doj } });
      const j = await api('POST', `/api/staff/${id}/login`, { email: f.email, role: 'joiner' });
      const msg = `Dear ${f.name},\n\nWelcome to ${S.firmName}! Please complete your onboarding form before you join:\n\nEmployee Portal: ${location.origin}/\nEmail: ${j.email}\nTemporary password: ${j.temp}\n\nYou'll need your CNIC, 2 passport-size photos, copies of your academic and professional certificates, and your bank IBAN.\n\nRegards,\nHR Department`;
      m.querySelector('.card').innerHTML = `<h2>Invite ready</h2><p>Send this to ${esc(f.name)} by email or WhatsApp:</p><pre class="note" style="white-space:pre-wrap;font:13px/1.5 Inter">${esc(msg)}</pre>
      <div class="actions"><a class="btn ghost" href="mailto:${esc(f.email)}?subject=${encodeURIComponent('Your onboarding form — ' + S.firmName)}&body=${encodeURIComponent(msg)}">Open in email</a><div style="display:flex;gap:8px"><button class="btn ghost" id="cpi">Copy</button><button class="btn" data-close>Done</button></div></div>`;
      m.querySelector('#cpi').onclick = () => navigator.clipboard.writeText(msg).then(() => toast('Copied'));
      m.addEventListener('click', ev => { if (ev.target.closest('[data-close]')) render(); });
    } catch (er) { m.querySelector('#ie').textContent = er.message; } });
}

/* ================= staff list ================= */
let flt = { q: '', st: '', sec: '', cat: '' };
async function vStaff() {
  loading('staff');
  const all = await api('GET', '/api/staff');
  const draw = () => {
    const q = flt.q.toLowerCase();
    const rows = all.filter(s => (!q || [s.personal?.name, s.code, s.personal?.cnic, s.personal?.father].join(' ').toLowerCase().includes(q)) && (!flt.st || s.status === flt.st) && (!flt.sec || s.section === flt.sec) && (!flt.cat || s.category === flt.cat));
    $('#tb').innerHTML = rows.map(s => `<tr class="click" data-go="#staff-${s.id}"><td class="code">${esc(s.code || '—')}</td><td><b>${esc(s.personal?.name || 'Unnamed')}</b><br><span class="muted small">${esc(s.designation || CATS[s.category]?.t)}</span></td><td>${esc(s.section || '—')}</td><td>${esc(s.contract?.status || '—')}</td><td class="nowrap">${esc(s.doj || '')}</td><td>${pill(s.status)} <span class="small muted">${pct(s)}%</span></td></tr>`).join('') || '<tr><td colspan="6" class="muted">No records match.</td></tr>';
    $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  };
  shell(`<div class="head"><div><h1>${adminUI() ? 'Staff database' : 'My team'}</h1><p class="muted">${all.length} records</p></div>${adminUI() ? '<div class="acts"><button class="btn ghost" id="invite">Invite joiner</button><a class="btn" href="#new">+ New entrant</a></div>' : ''}</div>
  <div class="card"><div class="grid g4" style="margin-bottom:12px"><input id="q" placeholder="Search name, code, CNIC" value="${esc(flt.q)}">
  <select id="fcat"><option value="">All categories</option>${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${flt.cat === k ? 'selected' : ''}>${v.t}</option>`).join('')}</select>
  <select id="fsec"><option value="">All sections</option>${SECTIONS.map(s => `<option ${flt.sec === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
  <select id="fst"><option value="">All file statuses</option>${['Draft', 'Submitted', 'In progress', 'Completed', 'Left'].map(s => `<option ${flt.st === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
  <table class="stack"><thead><tr><th>Staff code</th><th>Name</th><th>Section</th><th>Contract</th><th>Joined</th><th>File</th></tr></thead><tbody id="tb"></tbody></table></div>`, PORTAL === 'admin' ? 'staff' : 'team');
  if ($('#invite')) $('#invite').onclick = inviteJoiner;
  $('#q').oninput = e => { flt.q = e.target.value; draw(); };
  [['#fcat', 'cat'], ['#fsec', 'sec'], ['#fst', 'st']].forEach(([i, k]) => $(i).onchange = e => { flt[k] = e.target.value; draw(); });
  draw();
}

/* ================= profile ================= */
async function vProfile(id, self) {
  if (!id) return shell('<div class="errs">Your login is not linked to a staff record. Ask HR to link it.</div>', 'me');
  loading(self ? 'me' : 'staff');
  const r = await api('GET', '/api/staff/' + id);
  const p = r.personal || {}, c = r.contract || {}, cl = checklist(r);
  const photo = r.files.find(f => f.kind === 'photo');
  const ini = (p.name || '?').split(' ').map(x => x[0]).slice(0, 2).join('');
  const bal = await api('GET', '/api/leave/balance/' + id).catch(() => []);
  let users = [];
  if (adminUI()) users = await api('GET', '/api/users');
  const mgr = users.find(u => u.id === +r.manager_id);
  const fileLinks = k => r.files.filter(f => f.kind === k).map(f => `<a href="/api/files/${f.id}" target="_blank" rel="noopener">${esc(f.name)}</a>`).join(' ') || '<span class="muted">—</span>';
  shell(`<div class="head"><div><p class="muted small">${self ? 'My profile' : 'Staff › Profile'}</p><h1>${esc(p.name || 'Unnamed joiner')}</h1></div>
  ${adminUI() ? `<div class="acts">${ME.role === 'admin' ? '<button class="btn ghost" id="del">Delete</button>' : ''}<button class="btn ghost" id="left">${r.status === 'Left' ? 'Re-activate' : 'Mark as left'}</button><button class="btn ghost" id="login">${r.login ? 'Reset login' : 'Issue login'}</button><a class="btn ghost" href="#card-${r.id}">Record card</a><a class="btn" href="#edit-${r.id}">${r.status === 'Completed' ? 'Edit file' : r.status === 'Submitted' ? 'Review & complete' : 'Continue onboarding'}</a></div>` : `<div class="acts"><a class="btn ghost" href="#card-${r.id}">My staff record card</a></div>`}</div>
  <div class="prof"><div class="card">${photo ? `<img class="photo" src="/api/files/${photo.id}" alt="">` : `<div class="photo">${esc(ini)}</div>`}
   <p style="margin:14px 0 2px" class="code">${esc(r.code || 'Code not allotted')}</p><p class="muted small" style="margin:0">${esc(r.designation || '')}${r.section ? ' · ' + esc(r.section) : ''}</p>
   <p>${pill(r.status)}</p><div class="bar"><i style="width:${pct(r)}%"></i></div><p class="small muted">${pct(r)}% of onboarding checklist</p>
   <p class="small">Login: ${r.login ? `${esc(r.login.email)} · ${ROLES[r.login.role]}` : '<span class="muted">none</span>'}</p>
   ${adminUI() ? `<p class="small">Reporting manager: ${mgr ? esc(mgr.name) : '<span class="muted">not set</span>'}</p>` : ''}
   <h3 style="margin-top:16px">Checklist</h3>${cl.map(([t, d]) => `<div class="small" style="padding:4px 0">${d ? '✓' : '○'} <span class="${d ? '' : 'muted'}">${esc(t)}</span></div>`).join('')}</div>
  <div><div class="card"><h2>Personal & contact</h2><dl>
   <dt>Father's name</dt><dd>${esc(p.father || '—')}</dd><dt>Date of birth</dt><dd>${esc(p.dob || '—')}</dd><dt>CNIC</dt><dd>${esc(p.cnic || '—')}</dd><dt>Gender</dt><dd>${esc(p.gender || '—')}</dd>
   <dt>Mobile</dt><dd>${esc(p.mobile || '—')}</dd><dt>Personal email</dt><dd>${esc(p.email || '—')}</dd><dt>Address</dt><dd>${esc(p.address || '—')}</dd>
   <dt>Next of kin</dt><dd>${esc(r.nok?.name || '—')} ${r.nok?.relation ? '(' + esc(r.nok.relation) + ')' : ''} ${esc(r.nok?.mobile || '')}</dd></dl></div>
  <div class="card"><h2>Education & qualifications</h2><dl>${(r.education || []).filter(x => x.degree).map(x => `<dt>${esc(x.year || '')}</dt><dd>${esc(x.degree)} — ${esc(x.institute || '')}${x.grade ? ' (' + esc(x.grade) + ')' : ''}</dd>`).join('')}${(r.quals || []).filter(x => x.body).map(x => `<dt>${esc(x.body)}</dt><dd>${esc(x.status || '')}${x.papers ? ' · ' + esc(x.papers) : ''}${x.regno ? ' · Reg ' + esc(x.regno) : ''}</dd>`).join('')}${!(r.education || []).some(x => x.degree) ? '<dt>—</dt><dd class="muted">Not provided yet</dd>' : ''}</dl>
   ${(r.employment || []).some(x => x.employer) ? `<div class="sec">Previous employment</div><dl style="margin-top:0">${r.employment.filter(x => x.employer).map(x => `<dt>${esc(x.from || '')} – ${esc(x.to || '')}</dt><dd>${esc(x.designation || '')}, ${esc(x.employer)}</dd>`).join('')}</dl>` : ''}</div>
  <div class="card"><h2>Bank & insurance</h2><dl><dt>Salary account</dt><dd>${esc(r.bank?.name || '—')} ${r.bank?.iban ? '· ' + esc(r.bank.iban) : ''}</dd><dt>Account title</dt><dd>${esc(r.bank?.title || '—')}</dd><dt>GIS nominee</dt><dd>${esc([r.gis?.name, r.gis?.relation].filter(Boolean).join(' · ') || '—')}</dd></dl></div>
  <div class="card"><h2>Contract</h2><dl><dt>Category</dt><dd>${esc(CATS[r.category]?.t)}</dd><dt>Contractual status</dt><dd>${esc(c.status || '—')}</dd><dt>Date of joining</dt><dd>${esc(r.doj || '—')}</dd>
   <dt>Contract period</dt><dd>${esc(c.start || '—')} → ${esc(c.end || 'open-ended')}</dd><dt>Probation</dt><dd>${c.probation ? esc(c.probation) + ' months' : '—'}</dd><dt>Notice period</dt><dd>${esc(c.notice || '—')}</dd><dt>Terms</dt><dd>${esc(c.terms || '—')}</dd>
   <dt>Official email</dt><dd>${esc(r.it?.email || '—')} ${r.it?.status ? pill(r.it.status) : ''}</dd>${r.exit_date ? `<dt>Exit date</dt><dd>${esc(r.exit_date)}</dd>` : ''}</dl></div>
  <div class="card"><h2>Leave balance ${new Date().getFullYear()}</h2><div class="bal" style="margin-top:12px">${bal.filter(b => b.paid).map(b => `<div><b>${b.balance}</b><span class="small">${esc(b.name)}</span><div class="small muted">${b.taken} taken · ${b.pending} pending of ${b.entitlement}</div></div>`).join('')}</div></div>
  <div class="card"><h2>Documents on file</h2><dl>${formsFor(r.category).map(k => `<dt>${FORMS[k]}</dt><dd>${r.files.some(f => f.kind === 'form_' + k) ? fileLinks('form_' + k) : get(r, 'forms.' + k + '.r') ? 'Received (paper)' : '<span class="muted">Pending</span>'}</dd>`).join('')}
   ${Object.entries(DOCS).map(([k, t]) => `<dt>${t}</dt><dd>${fileLinks(k)}</dd>`).join('')}</dl></div>
  ${adminUI() ? `<div class="card"><h2>Activity log</h2><ul class="tl">${r.history.map(h => `<li><b>${fmtT(h.at)}</b> · ${esc(h.user_name)} — ${esc(h.action)}${h.detail ? ': <span class="muted">' + esc(h.detail) + '</span>' : ''}</li>`).join('')}</ul></div>` : ''}</div></div>`, self ? 'me' : 'staff');
  if (!adminUI()) return;
  if ($('#del')) $('#del').onclick = () => ask(`Delete the entire file of ${p.name || 'this person'}, including documents, leave, claims and payslips? This cannot be undone.`, async () => { await api('DELETE', '/api/staff/' + r.id); toast('Record deleted'); location.hash = '#staff'; }, 'Delete');
  $('#left').onclick = () => {
    if (r.status === 'Left') return ask('Re-activate this staff member?', async () => { const { files, history, login, ...d } = r; await api('PUT', '/api/staff/' + r.id, { ...d, status: 'Completed', exit_date: '' }); render(); }, 'Re-activate');
    modal(`<h2>Mark as left</h2><form class="grid" id="lf"><label class="f">Last working day<input type="date" name="exit" required value="${today()}"></label><label class="f">Reason<select name="why"><option>Resignation</option><option>Contract ended</option><option>Articles completed</option><option>Termination</option><option>Other</option></select></label>
     <p class="small muted">Payroll for the exit month is prorated to this date. Their login will be deactivated.</p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn danger">Mark as left</button></div></form>`,
      (m, close) => m.querySelector('#lf').onsubmit = guard(async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const { files, history, login, ...d } = r;
        await api('PUT', '/api/staff/' + r.id, { ...d, status: 'Left', exit_date: f.exit, exit_reason: f.why }); if (r.login) await api('PUT', '/api/users/' + r.login.id, { active: false }); close(); toast('Marked as left'); render(); }));
  };
  $('#login').onclick = () => modal(`<h2>${r.login ? 'Reset login' : 'Issue login'}</h2><form class="grid" id="lg"><label class="f">Login email<input type="email" name="email" required value="${esc(r.login?.email || r.it?.email || p.email || '')}"></label>
   <label class="f">Role<select name="role">${['joiner', 'employee', 'manager', 'hr'].map(x => `<option value="${x}" ${(r.login?.role || (r.status === 'Completed' ? 'employee' : 'joiner')) === x ? 'selected' : ''}>${x === 'joiner' ? 'New joiner — fills the onboarding form' : ROLES[x]}</option>`).join('')}</select></label>
   <p class="small muted">A temporary password is generated. The person must change it on first sign-in.</p><p class="err" id="lge"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Generate</button></div></form>`,
    (m) => m.querySelector('#lg').onsubmit = async e => { e.preventDefault(); try { const j = await api('POST', `/api/staff/${r.id}/login`, Object.fromEntries(new FormData(e.target)));
      m.querySelector('.card').innerHTML = `<h2>Login ready</h2><p>Share these details privately with ${esc(p.name || 'the staff member')}:</p><div class="note"><b>Employee Portal:</b> ${esc(location.origin)}/<br><b>Email:</b> ${esc(j.email)}<br><b>Temporary password:</b> <span class="code">${esc(j.temp)}</span></div><div class="actions"><button class="btn ghost" id="cp">Copy</button><button class="btn" data-close>Done</button></div>`;
      m.querySelector('#cp').onclick = () => navigator.clipboard.writeText(`Employee Portal: ${location.origin}/\nEmail: ${j.email}\nTemporary password: ${j.temp}\n\nPlease sign in and set your own password.`).then(() => toast('Copied')); } catch (er) { m.querySelector('#lge').textContent = er.message; } });
}

/* ================= onboarding wizard ================= */
const STEPS = [{ k: 'cat', t: 'Joining details' }, { k: 'info', t: 'Personal & contact' }, { k: 'edu', t: 'Education & qualifications' }, { k: 'work', t: 'Experience & references' }, { k: 'bank', t: 'Bank & insurance nominee' }, { k: 'docs', t: 'Documents' },
  { k: 'contract', t: 'Contract terms', hr: 1 }, { k: 'forms', t: 'Paper forms', hr: 1 }, { k: 'code', t: 'Staff code', hr: 1 }, { k: 'pol', t: 'Policies & IT', hr: 1 }, { k: 'rev', t: 'Declaration & submit' }];
const QUAL_BODIES = ['ICAP (CA)', 'ACCA', 'ICMAP (CMA)', 'CIA (IIA)', 'CFA', 'CISA', 'PIPFA', 'Other'];
const QUAL_STATUS = ['Member / qualified', 'Affiliate / finalist', 'Student — papers in progress', 'Registered, not started'];
const steps = () => STEPS.filter(s => isHR() || !s.hr);
async function startWiz(id) {
  loading('new');
  let r;
  if (id) r = await api('GET', '/api/staff/' + id);
  else r = { category: 'employee', status: 'Draft', doj: today(), personal: {}, nok: {}, contract: { status: 'Probation', start: today(), probation: '3', notice: '1 month' }, forms: {}, policies: {}, it: {}, files: [], education: [{}], quals: [], employment: [], references: [{}, {}], bank: {}, gis: {}, decl: {} };
  fillDefaults(r);
  W = { r, step: 0, errs: [], users: isHR() ? await api('GET', '/api/users') : [] };
  vWiz();
}
async function vMy() {
  loading('my');
  const r = await api('GET', '/api/staff/' + ME.staff_id);
  fillDefaults(r);
  if (r.status === 'Draft') { W = { r, step: W?.r?.id === r.id ? W.step : 0, errs: [], users: [] }; return vWiz(); }
  shell(`<div class="head"><div><h1>Welcome, ${esc((r.personal?.name || '').split(' ')[0])}</h1><p class="muted">Your onboarding file · ${esc(r.status)}</p></div></div>
  <div class="card" style="max-width:720px"><div class="bar"><i style="width:${pct(r)}%"></i></div><p class="small muted">${pct(r)}% complete</p>
  <p>Thank you — your form has been submitted. HR will verify your documents, allot your staff code and share the audit manual and firm policies with you. You'll receive your employee login from HR.</p>
  <h3 style="margin-top:16px">Still pending</h3>${pending(r).map(x => `<div class="small" style="padding:3px 0">○ ${esc(x)}</div>`).join('') || '<p class="muted">Nothing pending.</p>'}</div>`, 'my');
}
function fillDefaults(r) {
  r.personal = r.personal || {}; r.nok = r.nok || {}; r.contract = r.contract || {}; r.forms = r.forms || {}; r.policies = r.policies || {}; r.it = r.it || {};
  r.education = r.education?.length ? r.education : [{}]; r.quals = r.quals || []; r.employment = r.employment || [];
  r.references = r.references?.length ? r.references : [{}, {}]; r.bank = r.bank || {}; r.gis = r.gis || {}; r.decl = r.decl || {};
  if (!r.personal.nationality) r.personal.nationality = 'Pakistani';
}
const rowsTable = (key, cols, addLabel, min = 0) => `${W.r[key].map((row, i) => `<div class="rep"><div class="grid g${Math.min(cols.length, 3)}">${cols.map(([f, label, type, opts]) => opts ? sel(label, `${key}.${i}.${f}`, opts) : fld(label, `${key}.${i}.${f}`, type || 'text')).join('')}</div>${W.r[key].length > min ? `<button type="button" class="btn sm ghost" data-del="${key}.${i}">Remove</button>` : ''}</div>`).join('')}
  <button type="button" class="btn sm ghost" data-add="${key}">+ ${addLabel}</button>`;
function fld(label, path, type = 'text', extra = '') { const v = get(W.r, path) ?? ''; return `<label class="f">${label}<input type="${type}" data-f="${path}" value="${esc(v)}" ${extra}></label>`; }
function sel(label, path, opts) { const v = String(get(W.r, path) ?? ''); return `<label class="f">${label}<select data-f="${path}"><option value="">Select…</option>${opts.map(o => { const [val, txt] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === v ? 'selected' : ''}>${esc(txt)}</option>`; }).join('')}</select></label>`; }
const fileList = k => { const fs = W.r.files.filter(f => f.kind === k); return fs.length ? `<div class="files">${fs.map(f => `<a href="/api/files/${f.id}" target="_blank" rel="noopener">📎 ${esc(f.name)}</a><button data-rm="${f.id}" title="Remove">remove</button>`).join('<br>')}</div>` : ''; };
const cnt = k => W.r.files.filter(f => f.kind === k).length;
function itText(r) { return `Subject: New email ID — ${r.personal?.name || ''} (${r.code || 'code pending'})\n\nDear IT team,\nPlease create an official email ID for our new employee:\nName: ${r.personal?.name || ''}\nStaff code: ${r.code || 'pending'}\nSection: ${r.section || ''}\nDesignation: ${r.designation || ''}\nDate of joining: ${r.doj || ''}\nRequested ID: ${r.it?.email || ''}\n\nRegards,\nHR Department`; }

function stepHtml(k) {
  const r = W.r, hr = isHR();
  if (k === 'cat') return `<h2>${hr ? 'Who is joining?' : 'Welcome! Let\'s set up your staff file'}</h2><p class="muted small">${hr ? 'The category decides which forms are required.' : 'This form replaces the paper application form, staff record card, employment verification consent and GIS form. It takes about 15 minutes. Your answers are saved each time you press Next, so you can stop and come back.'}</p>
   <div class="opt" style="margin:14px 0">${Object.entries(CATS).map(([c, v]) => `<label class="${r.category === c ? 'on' : ''}"><input type="radio" name="cat" value="${c}" ${r.category === c ? 'checked' : ''}><b>${v.t}</b><div class="small muted">${v.d}</div><div class="small" style="margin-top:6px">${formsFor(c).length} forms + documents</div></label>`).join('')}</div>
   <div class="grid g3">${fld('Date of joining *', 'doj', 'date')}${sel('Section *', 'section', SECTIONS)}${fld('Designation', 'designation')}</div>
   ${hr ? `<div style="margin-top:14px;max-width:420px">${sel('Reporting manager (approves leave & claims)', 'manager_id', W.users.filter(u => ['manager', 'hr', 'admin'].includes(u.role) && u.active).map(u => [u.id, u.name + ' · ' + ROLES[u.role]]))}</div>` : ''}`;
  if (k === 'info') return `<h2>Personal & contact details</h2><div class="sec">As on your CNIC</div><div class="grid g3">
   ${fld('Full name *', 'personal.name')}${fld("Father's / husband's name *", 'personal.father')}${fld('Date of birth *', 'personal.dob', 'date')}
   ${fld('CNIC number *', 'personal.cnic', 'text', 'placeholder="42101-1234567-1" inputmode="numeric" maxlength="15"')}${fld('CNIC expiry date', 'personal.cnic_expiry', 'date')}${fld('Place of birth', 'personal.birth_place')}
   ${sel('Gender', 'personal.gender', ['Female', 'Male', 'Prefer not to say'])}${sel('Marital status', 'personal.marital', ['Single', 'Married', 'Divorced', 'Widowed'])}${fld('Nationality', 'personal.nationality')}</div>
   <div class="sec">Contact</div><div class="grid g3">${fld('Mobile *', 'personal.mobile', 'tel', 'placeholder="0300-1234567"')}${fld('Alternate phone', 'personal.alt_mobile', 'tel')}${fld('Personal email', 'personal.email', 'email')}</div>
   <div class="grid g2" style="margin-top:14px">${fld('Current address *', 'personal.address')}${fld('Permanent address (if different)', 'personal.perm_address')}</div>
   <div class="sec">Next of kin / emergency contact</div><div class="grid g3">${fld('Name *', 'nok.name')}${fld('Relation', 'nok.relation')}${fld('Mobile *', 'nok.mobile', 'tel')}</div>`;
  if (k === 'edu') return `<h2>Education & professional qualifications</h2><div class="sec">Academic education <span class="muted">(latest first)</span></div>
   ${rowsTable('education', [['degree', 'Degree / certificate *', 'text'], ['institute', 'Institution / board *'], ['major', 'Major / subjects'], ['year', 'Year of passing', 'number'], ['grade', 'Grade / CGPA / %']], 'Add another qualification', 1)}
   <div class="sec">Professional qualifications <span class="muted">(ICAP, ACCA, ICMAP, CIA…)</span></div>
   ${rowsTable('quals', [['body', 'Professional body', null, QUAL_BODIES], ['status', 'Status', null, QUAL_STATUS], ['regno', 'Registration / member no.'], ['papers', 'Papers / levels passed'], ['year', 'Year', 'number']], 'Add professional qualification')}
   <p class="small muted">You'll upload copies of these certificates in the Documents step.</p>`;
  if (k === 'work') return `<h2>Experience & references</h2><div class="sec">Previous employment / training <span class="muted">(latest first — leave empty if this is your first job)</span></div>
   ${rowsTable('employment', [['employer', 'Organisation'], ['designation', 'Designation'], ['from', 'From', 'month'], ['to', 'To', 'month'], ['salary', 'Last drawn salary (Rs)', 'number'], ['reason', 'Reason for leaving']], 'Add employment')}
   <div class="sec">References <span class="muted">(two people who are not relatives)</span></div>
   ${rowsTable('references', [['name', 'Name'], ['designation', 'Designation & organisation'], ['phone', 'Phone', 'tel'], ['email', 'Email', 'email'], ['relation', 'How do they know you?']], 'Add reference', 2)}`;
  if (k === 'bank') return `<h2>Bank account & insurance nominee</h2><div class="sec">Salary account</div><div class="grid g3">
   ${fld('Bank name *', 'bank.name')}${fld('Account title *', 'bank.title')}${fld('Branch', 'bank.branch')}</div>
   <div class="grid g2" style="margin-top:14px">${fld('IBAN (24 characters) *', 'bank.iban', 'text', 'placeholder="PK36SCBL0000001123456702" maxlength="29"')}${fld('NTN (if any)', 'bank.ntn')}</div>
   <div class="sec">Group insurance (GIS) nominee</div><p class="small muted" style="margin-top:0">The person who receives the insurance benefit.</p><div class="grid g3">
   ${fld('Nominee name *', 'gis.name')}${fld('Relation *', 'gis.relation')}${fld('Nominee CNIC', 'gis.cnic', 'text', 'inputmode="numeric" maxlength="15"')}${fld('Nominee mobile', 'gis.mobile', 'tel')}${fld('Share (%)', 'gis.share', 'number', 'min="0" max="100"')}</div>`;
  if (k === 'contract') return `<h2>Contract terms</h2><div class="grid g3">
   ${sel('Contractual status *', 'contract.status', STATUSES)}${fld('Contract start', 'contract.start', 'date')}${fld('Contract end (if fixed term)', 'contract.end', 'date')}
   ${fld('Probation (months)', 'contract.probation', 'number', 'min="0"')}${fld('Notice period', 'contract.notice')}</div>
   <label class="f" style="margin-top:14px">Other contract terms<textarea rows="3" data-f="contract.terms">${esc(r.contract?.terms || '')}</textarea></label>`;
  if (k === 'forms') return `<h2>Paper forms</h2><p class="muted small">Forms the joiner completed online count automatically. Upload a scan or tick only for forms received on paper.</p>
   ${formsFor(r.category).map(f => `<div class="row"><div><b>${FORMS[f]}</b><input type="file" data-up="form_${f}" accept=".pdf,image/*">${fileList('form_' + f)}</div>
   ${formOnline(r, f) ? '<span class="pill ok">Completed online</span>' : `<label class="chk"><input type="checkbox" data-c="forms.${f}.r" ${get(r, 'forms.' + f + '.r') || cnt('form_' + f) ? 'checked' : ''}>Received</label>`}</div>`).join('')}`;
  if (k === 'docs') return `<h2>Documents</h2><p class="muted small">All academic and professional documents, CNIC (both sides) and 2 passport-size photographs. PDF or image, up to 5 MB each.</p>
   ${Object.entries(DOCS).map(([d, t]) => `<div class="row"><div><b>${t}</b><input type="file" data-up="${d}" accept="${d === 'photo' ? 'image/*' : '.pdf,image/*'}" ${['academic', 'professional', 'photo'].includes(d) ? 'multiple' : ''}>${fileList(d)}</div><span class="pill ${cnt(d) >= (d === 'photo' ? 2 : 1) ? 'ok' : ''}">${d === 'photo' ? cnt(d) + '/2' : cnt(d)}</span></div>`).join('')}`;
  if (k === 'code') return `<h2>Staff code allotment</h2><p class="muted small">Allotted from the date of joining (${esc(r.doj)}) as ${esc(S.prefix)}-YYMM-NNN, numbered in joining order within the month.</p>
   <div class="stamp" style="margin:16px 0"><div class="muted small">${r.code ? 'Allotted code' : 'No code yet'}</div><div class="code">${esc(r.code || S.prefix + '-' + (r.doj || '').slice(2, 4) + (r.doj || '').slice(5, 7) + '-###')}</div></div>
   <div style="display:flex;gap:10px;flex-wrap:wrap">${r.code ? '<button class="btn ghost" id="unc">Release code</button>' : '<button class="btn" id="allot">Allot next code</button>'}</div>
   ${r.code ? '' : `<div style="margin-top:16px;max-width:360px;display:flex;gap:8px;align-items:flex-end"><label class="f" style="flex:1">Or enter a code manually<input id="mcode" placeholder="${esc(S.prefix)}-2612-005"></label><button class="btn ghost" id="mset">Use</button></div>`}`;
  if (k === 'pol') {
    const emp = r.category === 'employee'; if (emp && !r.it.email) r.it.email = mkEmail(r);
    return `<h2>Share firm policies</h2><p class="muted small">Record when the audit manual and each policy was shared, and the joiner's acknowledgement.</p>
    <div style="margin:8px 0"><button class="btn sm ghost" id="allpol">Mark all shared today</button></div>
    ${Object.entries(POL).map(([k2, t]) => `<div class="row"><div><b>${t}</b>${get(r, 'policies.' + k2 + '.date') ? `<div class="files">Shared ${esc(get(r, 'policies.' + k2 + '.date'))}</div>` : ''}</div>
    <div style="display:flex;gap:14px;flex-wrap:wrap"><label class="chk"><input type="checkbox" data-c="policies.${k2}.shared" ${get(r, 'policies.' + k2 + '.shared') ? 'checked' : ''}>Shared</label><label class="chk"><input type="checkbox" data-c="policies.${k2}.ack" ${get(r, 'policies.' + k2 + '.ack') ? 'checked' : ''}>Acknowledged</label></div></div>`).join('')}
    ${emp ? `<div class="sec">Official email (employees only)</div><div class="grid g2">${fld('Requested email ID', 'it.email', 'email')}${sel('Status', 'it.status', ['Requested', 'Created'])}</div>
    <div class="note" style="margin-top:12px"><b>Request for IT (${esc(S.itEmail)})</b><pre id="itmsg" style="white-space:pre-wrap;margin:8px 0;font:13px/1.5 Inter">${esc(itText(r))}</pre><button class="btn sm" id="copyit">Copy request</button> <a class="btn sm ghost" href="mailto:${esc(S.itEmail)}?subject=${encodeURIComponent('New email ID — ' + (r.personal?.name || ''))}&body=${encodeURIComponent(itText(r))}">Open in email</a></div>`
      : '<p class="note" style="margin-top:14px">Trainees and others do not get an official email in the current process.</p>'}`;
  }
  if (k === 'rev') {
    const cl = checklist(r);
    const p = r.personal;
    return `<h2>${hr ? 'Review & save' : 'Declaration & submit'}</h2>
    ${hr ? '' : `<div class="note" style="margin:12px 0"><b>Your summary</b><br>${esc(p.name)} · CNIC ${esc(p.cnic)} · ${esc(p.mobile)}<br>${(r.education || []).filter(x => x.degree).length} education record(s), ${(r.quals || []).filter(x => x.body).length} professional qualification(s), ${(r.employment || []).filter(x => x.employer).length} previous job(s)<br>Salary account: ${esc(r.bank.name || '—')} ${esc(r.bank.iban || '')} · GIS nominee: ${esc(r.gis.name || '—')}<br><a href="#" id="prev">Preview my staff record card</a></div>`}
    <div class="sec">Declaration</div>
    <label class="chk" style="white-space:normal;align-items:flex-start;padding:6px 0"><input type="checkbox" data-c="decl.truth" ${r.decl.truth ? 'checked' : ''}>I confirm that the information I have given is true and complete. I understand that false information may lead to my employment being withdrawn or ended.</label>
    <label class="chk" style="white-space:normal;align-items:flex-start;padding:6px 0"><input type="checkbox" data-c="decl.evc" ${r.decl.evc ? 'checked' : ''}>I consent to the firm verifying my education, professional qualifications, previous employment and references, including by contacting the institutions, employers and people I have named.</label>
    <div class="grid g2" style="margin-top:8px">${fld('Type your full name as your signature *', 'decl.sign')}<label class="f">Date<input value="${esc(r.decl.date || today())}" disabled></label></div>
    <div class="sec">File checklist</div>
    ${cl.map(([t, d]) => `<div style="padding:4px 0" class="small">${d ? '✓' : '○'} <span class="${d ? '' : 'muted'}">${esc(t)}</span></div>`).join('')}
    ${hr ? `<label class="chk" style="margin-top:14px"><input type="checkbox" id="fin" ${r.status === 'Completed' ? 'checked' : ''} ${pct(r) < 100 ? 'disabled' : ''}>Mark onboarding as completed ${pct(r) < 100 ? '<span class="muted">(available at 100%)</span>' : ''}</label>` : '<p class="note">After you submit, HR will verify your file, allot your staff code and send you your employee login. You can sign in again to check its status.</p>'}`;
  }
}
function submitCheck() {
  const r = W.r, e = ['cat', 'info', 'edu', 'bank'].flatMap(validate), c = k => r.files.filter(f => f.kind === k).length;
  if (!c('cnic_front') || !c('cnic_back')) e.push('Upload both sides of your CNIC (Documents step).');
  if (c('photo') < 2) e.push('Upload 2 passport-size photos (Documents step).');
  if (!c('academic')) e.push('Upload at least one academic document (Documents step).');
  if (!r.decl.truth || !r.decl.evc) e.push('Tick both declarations.');
  if ((r.decl.sign || '').trim().toLowerCase() !== (r.personal.name || '').trim().toLowerCase()) e.push('Type your full name exactly as entered in Personal details to sign.');
  return e;
}
function validate(k) {
  const r = W.r, p = r.personal || {}, e = [];
  if (k === 'cat') { if (!r.doj) e.push('Date of joining is required.'); if (!r.section) e.push('Select a section.'); }
  if (k === 'info') {
    [['name', 'Full name'], ['father', "Father's name"], ['dob', 'Date of birth'], ['mobile', 'Mobile'], ['address', 'Address']].forEach(([f, t]) => { if (!p[f]) e.push(t + ' is required.'); });
    if (!/^\d{5}-\d{7}-\d$/.test(p.cnic || '')) e.push('CNIC must be in the format 12345-1234567-1.');
    if (!r.nok?.name || !r.nok?.mobile) e.push('Next of kin name and mobile are required.');
  }
  if (k === 'contract' && !r.contract?.status) e.push('Select a contractual status.');
  if (k === 'edu' && !(r.education || []).some(x => x.degree && x.institute)) e.push('Add at least one education record (degree and institution).');
  if (k === 'bank') {
    if (!r.bank?.name || !r.bank?.title) e.push('Bank name and account title are required.');
    if (!/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(r.bank?.iban || '')) e.push('IBAN must be 24 characters, starting with PK (e.g. PK36SCBL0000001123456702).');
    if (!r.gis?.name || !r.gis?.relation) e.push('GIS nominee name and relation are required.');
  }
  return e;
}
async function persist(status) {
  const r = W.r, { files, history, login, ...body } = r;
  if (status) body.status = status;
  if (!r.id) { const j = await api('POST', '/api/staff', body); r.id = j.id; window.history.replaceState(null, '', '#edit-' + j.id); }
  else { const j = await api('PUT', '/api/staff/' + r.id, body); r.status = j.status; }
}
function vWiz() {
  const st = steps(), cur = st[W.step], r = W.r, hr = isHR();
  shell(`<div class="head"><div><p class="muted small">${hr ? (r.id ? 'Onboarding file' : 'New entrant') : 'My onboarding'}</p><h1>${esc(r.personal?.name || 'New joiner')}</h1></div><span class="pill">${pct(r)}% complete</span></div>
  <div class="wiz"><ol class="steps">${st.map((s, i) => `<li data-s="${i}" class="${i === W.step ? 'on' : i < W.step ? 'done' : ''}"><span>${i + 1}</span><b>${s.t}</b></li>`).join('')}</ol>
  <div class="card">${W.errs.length ? `<div class="errs">${W.errs.map(esc).join('<br>')}</div>` : ''}${stepHtml(cur.k)}
  <div class="actions"><div style="display:flex;gap:8px">${W.step ? '<button class="btn ghost" id="back">Back</button>' : ''}<button class="btn ghost" id="draft">Save</button></div>
  ${W.step < st.length - 1 ? '<button class="btn" id="next">Next</button>' : `<button class="btn" id="done">${hr ? 'Save record' : 'Submit to HR'}</button>`}</div></div></div>`, hr ? (r.id ? 'staff' : 'new') : 'my');
  bindWiz();
}
async function go(i) {
  const st = steps();
  if (i > W.step) { const e = st.slice(W.step, i).flatMap(s => validate(s.k)); if (e.length) { W.errs = e; return vWiz(); } }
  W.errs = [];
  try { await persist(); } catch (e) { W.errs = [e.message]; return vWiz(); }
  W.step = i; vWiz(); window.scrollTo(0, 0);
}
function bindWiz() {
  const r = W.r;
  $$('[data-f]').forEach(i => i.addEventListener(i.tagName === 'SELECT' ? 'change' : 'input', () => {
    let v = i.value;
    if (i.dataset.f === 'personal.cnic') { const d = v.replace(/\D/g, '').slice(0, 13); v = d.length > 12 ? d.slice(0, 5) + '-' + d.slice(5, 12) + '-' + d.slice(12) : d.length > 5 ? d.slice(0, 5) + '-' + d.slice(5) : d; i.value = v; }
    if (i.dataset.f === 'gis.cnic') { const d = v.replace(/\D/g, '').slice(0, 13); v = d.length > 12 ? d.slice(0, 5) + '-' + d.slice(5, 12) + '-' + d.slice(12) : d.length > 5 ? d.slice(0, 5) + '-' + d.slice(5) : d; i.value = v; }
    if (i.dataset.f === 'bank.iban') { v = v.replace(/\s/g, '').toUpperCase(); i.value = v; }
    set(r, i.dataset.f, v); const m = $('#itmsg'); if (m) m.textContent = itText(r);
  }));
  $$('[data-c]').forEach(i => i.onchange = () => { set(r, i.dataset.c, i.checked ? 1 : 0); if (i.dataset.c.endsWith('.shared') && i.checked) set(r, i.dataset.c.replace('shared', 'date'), today()); if (i.dataset.c.endsWith('.shared') || i.dataset.c.startsWith('decl.')) vWiz(); });
  $$('[data-add]').forEach(b => b.onclick = () => { r[b.dataset.add].push({}); vWiz(); });
  $$('[data-del]').forEach(b => b.onclick = () => { const [k2, i] = b.dataset.del.split('.'); r[k2].splice(+i, 1); vWiz(); });
  if ($('#prev')) $('#prev').onclick = e => { e.preventDefault(); modal(`<div style="max-height:75vh;overflow:auto">${cardHtml(r)}</div><div class="actions"><span></span><button class="btn" data-close>Close</button></div>`); };
  $$('input[name=cat]').forEach(i => i.onchange = () => { r.category = i.value; if (i.value === 'trainee') r.contract.status = 'Trainee (articles)'; vWiz(); });
  $$('[data-up]').forEach(i => i.onchange = guard(async () => {
    if (!r.id) await persist();
    for (const f of i.files) {
      const fd = new FormData(); fd.append('kind', i.dataset.up); fd.append('file', f);
      toast('Uploading ' + f.name + '…');
      r.files.push(await api('POST', `/api/staff/${r.id}/files`, fd, true));
      if (i.dataset.up.startsWith('form_')) set(r, 'forms.' + i.dataset.up.slice(5) + '.r', 1);
    }
    vWiz();
  }));
  $$('[data-rm]').forEach(b => b.onclick = guard(async () => { await api('DELETE', '/api/files/' + b.dataset.rm); r.files = r.files.filter(f => f.id !== +b.dataset.rm); vWiz(); }));
  $$('[data-s]').forEach(li => li.onclick = () => go(+li.dataset.s));
  if ($('#next')) $('#next').onclick = () => go(W.step + 1);
  if ($('#back')) $('#back').onclick = () => go(W.step - 1);
  $('#draft').onclick = guard(async () => { await persist(); toast('Saved'); vWiz(); });
  if ($('#allot')) $('#allot').onclick = guard(async () => { await persist(); r.code = (await api('POST', `/api/staff/${r.id}/code`, {})).code; toast('Code ' + r.code + ' allotted'); vWiz(); });
  if ($('#mset')) $('#mset').onclick = guard(async () => { await persist(); r.code = (await api('POST', `/api/staff/${r.id}/code`, { code: $('#mcode').value })).code; vWiz(); });
  if ($('#unc')) $('#unc').onclick = guard(async () => { await api('DELETE', `/api/staff/${r.id}/code`); r.code = null; vWiz(); });
  if ($('#allpol')) $('#allpol').onclick = () => { Object.keys(POL).forEach(k => set(r, 'policies.' + k, { ...(r.policies[k] || {}), shared: 1, date: today() })); vWiz(); };
  if ($('#copyit')) $('#copyit').onclick = () => { if (!r.it.status) { r.it.status = 'Requested'; } navigator.clipboard.writeText(itText(r)).then(() => toast('Request copied — paste it into an email to IT')).catch(() => toast('Copy was blocked by the browser')); vWiz(); };
  if ($('#done')) $('#done').onclick = guard(async () => {
    const bad = ['cat', 'info'].flatMap(validate); if (bad.length) { W.errs = bad; return vWiz(); }
    if (isHR()) { const fin = $('#fin'); await persist(fin && fin.checked ? 'Completed' : 'In progress'); toast('Record saved'); const id = r.id; W = null; location.hash = '#staff-' + id; }
    else { const e = submitCheck(); if (e.length) { W.errs = e; vWiz(); window.scrollTo(0, 0); return; } r.decl.date = today(); await persist('Submitted'); W = null; toast('Submitted to HR — thank you!'); vMy(); }
  });
}

/* ================= leave ================= */
let leaveTab = 'pending';
const leaveRows = (rows, actions) => `<table class="stack"><thead><tr><th>Staff</th><th>Type</th><th>Dates</th><th class="num">Days</th><th>Reason</th><th>Status</th>${actions ? '<th></th>' : ''}</tr></thead><tbody>
 ${rows.map(l => `<tr><td><b>${esc(l.staff_name)}</b><br><span class="muted small code">${esc(l.code || '')}</span></td><td>${esc(l.type)}${l.paid ? '' : ' <span class="pill grey">unpaid</span>'}</td><td class="nowrap">${esc(l.from)}${l.to !== l.from ? ' → ' + esc(l.to) : ''}${l.half_day ? ' (½)' : ''}</td><td class="num">${+l.days}</td><td class="small">${esc(l.reason || '')}${l.comment ? `<br><span class="muted">${esc(l.decided_name || '')}: ${esc(l.comment)}</span>` : ''}</td><td>${pill(l.status)}</td>
 ${actions ? `<td class="nowrap">${l.status === 'Pending' && l.staff_id !== ME.staff_id ? `<button class="btn sm okb" data-ok="${l.id}">Approve</button> <button class="btn sm ghost" data-no="${l.id}">Reject</button>` : l.status === 'Approved' && isHR() ? `<button class="btn sm ghost" data-cx="${l.id}">Cancel</button>` : ''}</td>` : ''}</tr>`).join('') || `<tr><td colspan="7" class="muted">No leave requests.</td></tr>`}</tbody></table>`;
function bindDecide(base, after) {
  $$('[data-ok]').forEach(b => b.onclick = guard(async () => { await api('POST', `${base}/${b.dataset.ok}/decide`, { action: 'approve' }); toast('Approved'); after(); }));
  $$('[data-no]').forEach(b => b.onclick = () => modal(`<h2>Reject</h2><form id="rj" class="grid"><label class="f">Reason (shared with the employee)<textarea name="comment" rows="3" required></textarea></label><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn danger">Reject</button></div></form>`,
    (m, close) => m.querySelector('#rj').onsubmit = guard(async e => { e.preventDefault(); await api('POST', `${base}/${b.dataset.no}/decide`, { action: 'reject', comment: new FormData(e.target).get('comment') }); close(); toast('Rejected'); after(); })));
  $$('[data-cx]').forEach(b => b.onclick = () => ask('Cancel this approved leave? The days return to the balance.', async () => { await api('POST', `/api/leave/requests/${b.dataset.cx}/cancel`); after(); }, 'Cancel leave'));
}
async function vLeaveHR() {
  loading('leave');
  const tabs = [['pending', 'Pending approval'], ['all', 'All requests'], ['bal', 'Balances'], ['hol', 'Holidays'], ['types', 'Leave types']];
  let body = '';
  if (leaveTab === 'pending' || leaveTab === 'all') {
    const rows = await api('GET', '/api/leave/requests?scope=all');
    body = `<div class="card scroll">${leaveRows(leaveTab === 'pending' ? rows.filter(l => l.status === 'Pending') : rows, true)}</div>`;
  } else if (leaveTab === 'bal') {
    const b = await api('GET', '/api/leave/balances'); const types = b[0]?.balances.filter(x => x.paid) || [];
    const allT = [...new Map(b.flatMap(s => s.balances.filter(x => x.paid)).map(x => [x.type_id, x.name])).entries()];
    body = `<div class="card scroll"><table><thead><tr><th>Staff</th>${allT.map(([, n]) => `<th class="num">${esc(n)}</th>`).join('')}</tr></thead><tbody>
     ${b.map(s => `<tr><td><b>${esc(s.name || 'Unnamed')}</b> <span class="muted small code">${esc(s.code || '')}</span></td>${allT.map(([id]) => { const x = s.balances.find(y => y.type_id === id); return `<td class="num">${x ? `${x.balance} <span class="muted small">/ ${x.entitlement}</span>` : '—'}</td>`; }).join('')}</tr>`).join('')}</tbody></table><p class="small muted">Remaining / yearly entitlement for ${new Date().getFullYear()}. Pending requests are already deducted.</p></div>`;
  } else if (leaveTab === 'hol') {
    const h = await api('GET', '/api/holidays');
    body = `<div class="card" style="max-width:720px"><form id="hf" class="grid g3" style="align-items:end"><label class="f">Date<input type="date" name="date" required></label><label class="f">Holiday<input name="name" required placeholder="Quaid-e-Azam Day"></label><button class="btn">Add holiday</button></form>
     <table style="margin-top:14px"><tbody>${h.map(x => `<tr><td class="nowrap">${esc(x.date)}</td><td>${esc(x.name)}</td><td class="right"><button class="btn sm ghost" data-hd="${x.id}">Remove</button></td></tr>`).join('') || '<tr><td class="muted">No holidays added. Public holidays are not counted as leave days.</td></tr>'}</tbody></table></div>`;
  } else {
    const t = await api('GET', '/api/leave/types');
    body = `<div class="card scroll"><table><thead><tr><th>Leave type</th><th class="num">Days / year</th><th>Paid</th><th>Only for</th><th>Active</th><th></th></tr></thead><tbody>
     ${t.map(x => `<tr data-lt="${x.id}"><td><input name="name" value="${esc(x.name)}"></td><td><input name="days" type="number" min="0" value="${+x.days}" style="max-width:100px"></td><td><input type="checkbox" name="paid" ${x.paid ? 'checked' : ''}></td>
     <td><select name="category"><option value="">All staff</option>${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${x.category === k ? 'selected' : ''}>${v.t}</option>`).join('')}</select></td><td><input type="checkbox" name="active" ${x.active ? 'checked' : ''}></td><td><button class="btn sm" data-lsave>Save</button></td></tr>`).join('')}
     <tr data-lt=""><td><input name="name" placeholder="New leave type"></td><td><input name="days" type="number" min="0" value="0" style="max-width:100px"></td><td><input type="checkbox" name="paid" checked></td><td><select name="category"><option value="">All staff</option>${Object.entries(CATS).map(([k, v]) => `<option value="${k}">${v.t}</option>`).join('')}</select></td><td></td><td><button class="btn sm" data-lsave>Add</button></td></tr></tbody></table>
     <p class="small muted">Defaults follow common Pakistani practice (14 annual, 10 casual, 8 sick). Adjust to your firm's policy. Unpaid leave is deducted in payroll.</p></div>`;
  }
  shell(`<div class="head"><h1>Leave management</h1><div class="acts"><button class="btn" id="onb">Record leave for staff</button></div></div>
  <div class="tabs" style="margin-bottom:14px;max-width:760px">${tabs.map(([k, t]) => `<button class="${leaveTab === k ? 'on' : ''}" data-lt-tab="${k}">${t}</button>`).join('')}</div>${body}`, 'leave');
  $$('[data-lt-tab]').forEach(b => b.onclick = () => { leaveTab = b.dataset.ltTab; vLeaveHR(); });
  bindDecide('/api/leave/requests', vLeaveHR);
  if ($('#hf')) $('#hf').onsubmit = guard(async e => { e.preventDefault(); await api('POST', '/api/holidays', Object.fromEntries(new FormData(e.target))); vLeaveHR(); });
  $$('[data-hd]').forEach(b => b.onclick = guard(async () => { await api('DELETE', '/api/holidays/' + b.dataset.hd); vLeaveHR(); }));
  $$('[data-lsave]').forEach(b => b.onclick = guard(async () => { const tr = b.closest('tr'), g = n => tr.querySelector(`[name=${n}]`);
    await api('POST', '/api/leave/types', { id: tr.dataset.lt ? +tr.dataset.lt : null, name: g('name').value, days: g('days').value, paid: g('paid').checked, category: g('category').value, active: g('active') ? g('active').checked : true }); toast('Saved'); vLeaveHR(); }));
  $('#onb').onclick = guard(async () => { const st = (await api('GET', '/api/staff')).filter(s => !['Draft', 'Left'].includes(s.status)); leaveForm(st); });
}
async function leaveForm(staffList, staffId) {
  let types = (await api('GET', '/api/leave/types')).filter(t => t.active);
  if (!staffList) { const ok = (await api('GET', '/api/leave/balance/' + ME.staff_id)).map(b => b.type_id); types = types.filter(t => ok.includes(t.id)); }
  modal(`<h2>${staffList ? 'Record leave' : 'Apply for leave'}</h2><form id="lvf" class="grid">
   ${staffList ? `<label class="f">Staff member<select name="staff_id" required><option value="">Select…</option>${staffList.map(s => `<option value="${s.id}">${esc(s.personal?.name)} ${s.code ? '· ' + esc(s.code) : ''}</option>`).join('')}</select></label>` : ''}
   <label class="f">Leave type<select name="type_id" required>${types.map(t => `<option value="${t.id}">${esc(t.name)}${t.paid ? '' : ' (unpaid)'}</option>`).join('')}</select></label>
   <div class="grid g2"><label class="f">From<input type="date" name="from" required value="${today()}"></label><label class="f">To<input type="date" name="to" required value="${today()}"></label></div>
   <label class="chk"><input type="checkbox" name="half_day">Half day (single date only)</label>
   <label class="f">Reason<textarea name="reason" rows="2"></textarea></label><p class="err" id="lve"></p>
   <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Submit request</button></div></form>`,
    (m, close) => m.querySelector('#lvf').onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.half_day = !!d.half_day;
      try { const j = await api('POST', '/api/leave/requests', d); close(); toast(`Leave request for ${j.days} working day(s) submitted`); render(); } catch (er) { m.querySelector('#lve').textContent = er.message; } });
}
async function vMyLeave() {
  loading('myleave');
  const [bal, rows] = await Promise.all([api('GET', '/api/leave/balance/' + ME.staff_id), api('GET', '/api/leave/requests?scope=mine')]);
  shell(`<div class="head"><div><h1>My leave</h1><p class="muted">${new Date().getFullYear()} balances</p></div><div class="acts"><button class="btn" id="apply">Apply for leave</button></div></div>
  <div class="bal">${bal.filter(b => b.paid).map(b => `<div><b>${b.balance}</b><span class="small">${esc(b.name)}</span><div class="small muted">${b.taken} taken · ${b.pending} pending of ${b.entitlement}</div></div>`).join('')}</div>
  <div class="card" style="margin-top:14px"><h2>My requests</h2><div class="scroll"><table class="stack"><thead><tr><th>Type</th><th>Dates</th><th class="num">Days</th><th>Status</th><th></th></tr></thead><tbody>
  ${rows.map(l => `<tr><td>${esc(l.type)}</td><td class="nowrap">${esc(l.from)}${l.to !== l.from ? ' → ' + esc(l.to) : ''}</td><td class="num">${+l.days}</td><td>${pill(l.status)}${l.comment ? `<div class="small muted">${esc(l.comment)}</div>` : ''}</td><td>${l.status === 'Pending' ? `<button class="btn sm ghost" data-cancel="${l.id}">Cancel</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No requests yet.</td></tr>'}</tbody></table></div></div>`, 'myleave');
  $('#apply').onclick = () => leaveForm(null);
  $$('[data-cancel]').forEach(b => b.onclick = guard(async () => { await api('POST', `/api/leave/requests/${b.dataset.cancel}/cancel`); vMyLeave(); }));
}

/* ================= reimbursements ================= */
const claimRows = (rows, mode) => `<table class="stack"><thead><tr>${mode !== 'mine' ? '<th>Staff</th>' : ''}<th>Date</th><th>Category</th><th>Client / engagement</th><th class="num">Amount</th><th>Receipt</th><th>Status</th>${mode === 'approve' ? '<th></th>' : ''}</tr></thead><tbody>
 ${rows.map(c => `<tr>${mode !== 'mine' ? `<td><b>${esc(c.staff_name)}</b><br><span class="muted small code">${esc(c.code || '')}</span></td>` : ''}<td class="nowrap">${esc(c.date)}</td><td>${esc(c.category)}<div class="small muted">${esc(c.description || '')}</div></td><td>${esc(c.client || '—')}</td><td class="num">${rs(c.amount)}</td>
 <td>${c.receipt_file_id ? `<a href="/api/receipt/${c.id}" target="_blank" rel="noopener">View</a>` : '<span class="muted small">none</span>'}</td><td>${pill(c.status)}${c.paid_month ? `<div class="small muted">via payroll ${esc(c.paid_month)}</div>` : ''}${c.comment ? `<div class="small muted">${esc(c.comment)}</div>` : ''}</td>
 ${mode === 'approve' ? `<td class="nowrap">${(c.status === 'Submitted' || (c.status === 'Manager approved' && isHR())) && c.staff_id !== ME.staff_id ? `<button class="btn sm okb" data-ok="${c.id}">Approve</button> <button class="btn sm ghost" data-no="${c.id}">Reject</button>` : ''}</td>` : ''}</tr>`).join('') || `<tr><td colspan="8" class="muted">No claims.</td></tr>`}</tbody></table>`;
let claimTab = 'pending';
async function vClaimsHR() {
  loading('claims');
  const rows = await api('GET', '/api/reimb?scope=all');
  const pend = rows.filter(c => ['Submitted', 'Manager approved'].includes(c.status));
  const tot = s => rows.filter(c => c.status === s).reduce((a, b) => a + b.amount, 0);
  shell(`<div class="head"><h1>Reimbursements</h1></div>
  <div class="grid g3" style="margin-bottom:14px"><div class="card kpi"><b>${pend.length}</b><span class="muted small">Awaiting approval</span></div><div class="card kpi"><b>${rs(tot('Approved'))}</b><span class="muted small">Approved, to be paid in next payroll</span></div><div class="card kpi"><b>${rs(tot('Paid'))}</b><span class="muted small">Paid to date</span></div></div>
  <div class="tabs" style="margin-bottom:14px;max-width:420px"><button class="${claimTab === 'pending' ? 'on' : ''}" data-ct="pending">Pending</button><button class="${claimTab === 'all' ? 'on' : ''}" data-ct="all">All claims</button></div>
  <div class="card scroll">${claimRows(claimTab === 'pending' ? pend : rows, 'approve')}</div>
  <p class="small muted">Flow: employee submits → reporting manager approves → HR / Finance gives final approval → paid with the next payroll run. Claims from staff without a manager go straight to HR / Finance.</p>`, 'claims');
  $$('[data-ct]').forEach(b => b.onclick = () => { claimTab = b.dataset.ct; vClaimsHR(); });
  bindDecide('/api/reimb', vClaimsHR);
}
async function vMyClaims() {
  loading('myclaims');
  const rows = await api('GET', '/api/reimb?scope=mine');
  shell(`<div class="head"><h1>My reimbursement claims</h1><div class="acts"><button class="btn" id="nc">+ New claim</button></div></div><div class="card scroll">${claimRows(rows, 'mine')}</div>`, 'myclaims');
  $('#nc').onclick = () => modal(`<h2>New reimbursement claim</h2><form id="cf" class="grid">
   <label class="f">Category<select name="category" required>${CLAIM_CATS.map(c => `<option>${c}</option>`).join('')}</select></label>
   <div class="grid g2"><label class="f">Expense date<input type="date" name="date" required value="${today()}" max="${today()}"></label><label class="f">Amount (Rs)<input type="number" name="amount" min="1" step="1" required></label></div>
   <label class="f">Client / engagement (if chargeable)<input name="client" placeholder="e.g. ABC Ltd — statutory audit FY26"></label>
   <label class="f">Description<textarea name="description" rows="2" required></textarea></label>
   <label class="f">Receipt (PDF or photo, up to 5 MB)<input type="file" name="receipt" accept=".pdf,image/*"></label><p class="err" id="ce"></p>
   <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Submit claim</button></div></form>`,
    (m, close) => m.querySelector('#cf').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target); if (!fd.get('receipt')?.size) fd.delete('receipt');
      try { await api('POST', '/api/reimb', fd, true); close(); toast('Claim submitted'); vMyClaims(); } catch (er) { m.querySelector('#ce').textContent = er.message; } });
}
async function vApprovals() {
  loading('approvals');
  const [lv, cl] = await Promise.all([api('GET', '/api/leave/requests?scope=team'), api('GET', '/api/reimb?scope=team')]);
  shell(`<div class="head"><h1>Approvals</h1></div><div class="card scroll"><h2>Leave requests</h2>${leaveRows(lv.filter(l => l.status === 'Pending'), true)}</div>
  <div class="card scroll"><h2>Reimbursement claims</h2>${claimRows(cl.filter(c => c.status === 'Submitted'), 'approve')}</div>
  <div class="card scroll"><h2>Recent team leave</h2>${leaveRows(lv.filter(l => l.status !== 'Pending').slice(0, 20), false)}</div>`, 'approvals');
  $$('[data-ok],[data-no]').forEach(b => { const isClaim = b.closest('.card').querySelector('h2').textContent.startsWith('Reimb'); b.dataset.base = isClaim ? '/api/reimb' : '/api/leave/requests'; });
  $$('[data-ok]').forEach(b => b.onclick = guard(async () => { await api('POST', `${b.dataset.base}/${b.dataset.ok}/decide`, { action: 'approve' }); toast('Approved'); vApprovals(); }));
  $$('[data-no]').forEach(b => b.onclick = () => modal(`<h2>Reject</h2><form id="rj" class="grid"><label class="f">Reason<textarea name="comment" rows="3" required></textarea></label><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn danger">Reject</button></div></form>`,
    (m, close) => m.querySelector('#rj').onsubmit = guard(async e => { e.preventDefault(); await api('POST', `${b.dataset.base}/${b.dataset.no}/decide`, { action: 'reject', comment: new FormData(e.target).get('comment') }); close(); vApprovals(); })));
}

/* ================= payroll ================= */
let payTab = 'runs';
const SAL = [['basic', 'Basic salary'], ['house_rent', 'House rent allowance'], ['utilities', 'Utilities allowance'], ['medical', 'Medical allowance'], ['conveyance', 'Conveyance / fuel'], ['other_allowance', 'Other allowance']];
async function vPayroll() {
  loading('payroll');
  let body;
  if (payTab === 'runs') {
    const runs = await api('GET', '/api/payroll/runs');
    const d = new Date(), m = d.getFullYear() + '-' + pad(d.getMonth() + 1);
    body = `<div class="card" style="max-width:560px"><h2>Run payroll</h2><form id="rf" class="grid g2" style="align-items:end;margin-top:12px"><label class="f">Month<input type="month" name="month" value="${m}" required></label><button class="btn">Calculate payroll</button></form>
     <p class="small muted">Calculates every active staff member with a salary structure: proration for joiners and leavers, unpaid leave, income tax (FY ${esc(S.taxYear)} slabs), PF, EOBI, loans and approved reimbursements. You can recalculate until you finalize.</p></div>
     <div class="card scroll"><h2>Payroll runs</h2><table class="stack"><thead><tr><th>Month</th><th>Status</th><th class="num">Staff</th><th class="num">Net payable</th><th></th></tr></thead><tbody>
     ${runs.map(r => `<tr class="click" data-go="#payroll-${r.id}"><td><b>${esc(r.month)}</b></td><td>${pill(r.status)}</td><td class="num">${r.staff}</td><td class="num">${rs(r.total)}</td><td class="right"><span class="small muted">Open ›</span></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No runs yet.</td></tr>'}</tbody></table></div>`;
  } else {
    const rows = await api('GET', '/api/salary');
    body = `<div class="card scroll"><table class="stack"><thead><tr><th>Staff code</th><th>Name</th><th class="num">Gross / month</th><th>PF</th><th>Bank</th><th></th></tr></thead><tbody>
     ${rows.map(r => { const g = SAL.reduce((a, [k]) => a + (+r.data?.[k] || 0), 0); return `<tr><td class="code">${esc(r.code || '—')}</td><td><b>${esc(r.name || 'Unnamed')}</b><br><span class="small muted">${esc(r.designation || '')} ${r.status === 'Left' ? '· left' : ''}</span></td><td class="num">${g ? rs(g) : '<span class="muted">not set</span>'}</td><td>${r.data?.pf ? 'Yes' : '—'}</td><td class="small">${esc(r.data?.bank || '—')}</td><td><button class="btn sm ghost" data-sal="${r.staff_id}">Edit</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">No staff yet.</td></tr>'}</tbody></table></div>`;
    window._sal = rows;
  }
  shell(`<div class="head"><h1>Payroll</h1></div><div class="tabs" style="margin-bottom:14px;max-width:420px"><button class="${payTab === 'runs' ? 'on' : ''}" data-pt="runs">Payroll runs</button><button class="${payTab === 'sal' ? 'on' : ''}" data-pt="sal">Salary structures</button></div>${body}`, 'payroll');
  $$('[data-pt]').forEach(b => b.onclick = () => { payTab = b.dataset.pt; vPayroll(); });
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  if ($('#rf')) $('#rf').onsubmit = guard(async e => { e.preventDefault(); const j = await api('POST', '/api/payroll/runs', Object.fromEntries(new FormData(e.target))); location.hash = '#payroll-' + j.id; });
  $$('[data-sal]').forEach(b => b.onclick = () => salaryForm(window._sal.find(r => r.staff_id === +b.dataset.sal)));
}
function salaryForm(r) {
  const d = r.data || { pf: false, eobi: true }, bi = r.bank_info || {};
  if (!d.bank && bi.name) d.bank = bi.name; if (!d.iban && bi.iban) d.iban = bi.iban; if (!d.account_title && bi.title) d.account_title = bi.title; if (!d.ntn && bi.ntn) d.ntn = bi.ntn;
  modal(`<h2>Salary — ${esc(r.name)}</h2><form id="sf" class="grid"><div class="sec" style="margin:8px 0 0">Monthly earnings (Rs)</div><div class="grid g2">${SAL.map(([k, t]) => `<label class="f">${t}<input type="number" min="0" name="${k}" value="${esc(d[k] ?? '')}"></label>`).join('')}</div>
   <p class="small muted" id="gross"></p><div class="sec" style="margin:8px 0 0">Deductions</div><div class="grid g2">
   <label class="chk"><input type="checkbox" name="pf" ${d.pf ? 'checked' : ''}>Provident fund (${S.pfRate}% of basic)</label><label class="chk"><input type="checkbox" name="eobi" ${d.eobi !== false ? 'checked' : ''}>EOBI</label>
   <label class="f">Loan / advance recovery per month<input type="number" min="0" name="loan" value="${esc(d.loan ?? '')}"></label><label class="f">Other monthly deduction<input type="number" min="0" name="other_deduction" value="${esc(d.other_deduction ?? '')}"></label>
   <label class="f">Income tax override per month (blank = calculate)<input type="number" min="0" name="tax_override" value="${esc(d.tax_override ?? '')}"></label><label class="f">NTN (if any)<input name="ntn" value="${esc(d.ntn || '')}"></label></div>
   <div class="sec" style="margin:8px 0 0">Bank details</div><div class="grid g2"><label class="f">Bank<input name="bank" value="${esc(d.bank || '')}"></label><label class="f">Account title<input name="account_title" value="${esc(d.account_title || r.name || '')}"></label></div>
   <label class="f">IBAN<input name="iban" value="${esc(d.iban || '')}" placeholder="PK36SCBL0000001123456702" maxlength="24"></label>
   <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save salary</button></div></form>`, (m, close) => {
    const f = m.querySelector('#sf'), upd = () => { const g = SAL.reduce((a, [k]) => a + (+f[k].value || 0), 0); m.querySelector('#gross').textContent = 'Gross: ' + rs(g) + ' per month · ' + rs(g * 12) + ' per year'; };
    f.oninput = upd; upd();
    f.onsubmit = guard(async e => { e.preventDefault(); const o = Object.fromEntries(new FormData(f)); o.pf = f.pf.checked; o.eobi = f.eobi.checked; o.iban = (o.iban || '').replace(/\s/g, '').toUpperCase();
      await api('PUT', '/api/salary/' + r.staff_id, o); close(); toast('Salary saved'); vPayroll(); });
  });
}
async function vRun(id) {
  loading('payroll');
  const run = await api('GET', '/api/payroll/runs/' + id);
  const T = k => run.slips.reduce((a, s) => a + (+get(s.data, k) || 0), 0);
  const draft = run.status === 'Draft';
  shell(`<div class="head"><div><p class="muted small"><a href="#payroll">Payroll</a> › ${esc(run.month)}</p><h1>Payroll ${esc(run.month)} ${pill(run.status)}</h1></div>
  <div class="acts"><a class="btn ghost" href="/api/payroll/runs/${run.id}/register.csv">Payroll register (CSV)</a><a class="btn ghost" href="/api/payroll/runs/${run.id}/bank.csv">Bank transfer file (CSV)</a>
  ${draft ? `<button class="btn ghost" id="del">Delete draft</button><button class="btn ghost" id="recalc">Recalculate</button><button class="btn" id="fin">Finalize</button>` : ''}</div></div>
  <div class="grid g4"><div class="card kpi"><b>${run.slips.length}</b><span class="muted small">Staff paid</span></div><div class="card kpi"><b>${rs(T('gross'))}</b><span class="muted small">Gross salary</span></div>
  <div class="card kpi"><b>${rs(T('deductions.income_tax'))}</b><span class="muted small">Income tax withheld</span></div><div class="card kpi"><b>${rs(T('net'))}</b><span class="muted small">Net payable</span></div></div>
  <div class="card scroll" style="margin-top:14px"><table class="stack"><thead><tr><th>Staff</th><th class="num">Paid days</th><th class="num">Gross</th><th class="num">Tax</th><th class="num">PF</th><th class="num">EOBI</th><th class="num">Loan + other</th><th class="num">Claims</th><th class="num">Net pay</th><th></th></tr></thead><tbody>
  ${run.slips.map(s => { const d = s.data; return `<tr><td><b>${esc(d.name)}</b><br><span class="small muted code">${esc(d.code || '')}</span>${!d.iban ? ' <span class="pill warn">no IBAN</span>' : ''}</td><td class="num">${d.paid_days - d.unpaid_leave_days}/${d.days_in_month}</td><td class="num">${rs(d.gross)}</td><td class="num">${rs(d.deductions.income_tax)}</td><td class="num">${rs(d.deductions.provident_fund)}</td><td class="num">${rs(d.deductions.eobi)}</td><td class="num">${rs(d.deductions.loan + d.deductions.other)}</td><td class="num">${rs(d.reimbursements)}</td><td class="num"><b>${rs(d.net)}</b></td><td><a class="btn sm ghost" href="#slip-${s.id}">Payslip</a></td></tr>`; }).join('') || '<tr><td colspan="10" class="muted">No one to pay. Add salary structures for active staff first.</td></tr>'}
  ${run.slips.length ? `<tr><td><b>Total</b></td><td></td><td class="num"><b>${rs(T('gross'))}</b></td><td class="num"><b>${rs(T('deductions.income_tax'))}</b></td><td class="num"><b>${rs(T('deductions.provident_fund'))}</b></td><td class="num"><b>${rs(T('deductions.eobi'))}</b></td><td class="num"><b>${rs(T('deductions.loan') + T('deductions.other'))}</b></td><td class="num"><b>${rs(T('reimbursements'))}</b></td><td class="num"><b>${rs(T('net'))}</b></td><td></td></tr>` : ''}</tbody></table></div>
  <p class="small muted">Employer cost on top of gross: PF ${rs(T('employer.provident_fund'))}, EOBI ${rs(T('employer.eobi'))}. ${draft ? 'Finalizing locks the run, publishes payslips to staff and marks included claims as paid.' : 'Finalized ' + (run.finalized_at ? fmtT(run.finalized_at) : '') + '.'}</p>`, 'payroll');
  if (!draft) return;
  $('#recalc').onclick = guard(async () => { await api('POST', '/api/payroll/runs', { month: run.month }); toast('Recalculated'); vRun(id); });
  $('#fin').onclick = () => ask(`Finalize payroll for ${run.month}? Payslips will be visible to staff and the run can no longer change.`, async () => { await api('POST', `/api/payroll/runs/${id}/finalize`); toast('Payroll finalized'); vRun(id); }, 'Finalize');
  $('#del').onclick = () => ask('Delete this draft run?', async () => { await api('DELETE', '/api/payroll/runs/' + id); location.hash = '#payroll'; }, 'Delete');
}
async function vMyPayslips() {
  loading('payslips');
  const rows = await api('GET', '/api/payslips/mine');
  shell(`<div class="head"><h1>My payslips</h1></div><div class="card" style="max-width:640px"><table><thead><tr><th>Month</th><th class="num">Net pay</th><th></th></tr></thead><tbody>
  ${rows.map(r => `<tr><td><b>${esc(r.month)}</b></td><td class="num">${rs(r.net)}</td><td class="right"><a class="btn sm ghost" href="#slip-${r.id}">View</a></td></tr>`).join('') || '<tr><td colspan="3" class="muted">No payslips yet. They appear here once HR finalizes payroll.</td></tr>'}</tbody></table></div>`, 'payslips');
}
async function vSlip(id) {
  loading(PORTAL === 'admin' ? 'payroll' : 'payslips');
  const d = await api('GET', '/api/payslips/' + id);
  const mName = new Date(d.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const lines = (o, labels) => Object.keys(labels).map(k => [k, o[k]]).filter(([, v]) => v).map(([k, v]) => `<tr><td>${labels[k] || k}</td><td class="num">${rs(v)}</td></tr>`).join('');
  const EL = Object.fromEntries(SAL), DL = { income_tax: 'Income tax', provident_fund: 'Provident fund', eobi: 'EOBI', loan: 'Loan / advance', other: 'Other deduction' };
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print / save as PDF</button></div>
  <div class="slip"><header><div><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(d.firm)}</div><p class="muted small" style="margin:6px 0 0">Payslip for ${esc(mName)}${d.status !== 'Finalized' ? ' · DRAFT' : ''}</p></div>
  <dl style="margin:0;grid-template-columns:auto auto"><dt>Name</dt><dd><b>${esc(d.name)}</b></dd><dt>Staff code</dt><dd>${esc(d.code || '—')}</dd><dt>Designation</dt><dd>${esc(d.designation || '—')}</dd><dt>CNIC</dt><dd>${esc(d.cnic || '—')}</dd></dl></header>
  <p class="small">Paid days: <b>${d.paid_days - d.unpaid_leave_days}</b> of ${d.days_in_month}${d.unpaid_leave_days ? ` (${d.unpaid_leave_days} unpaid leave day(s) deducted)` : ''}</p>
  <div class="grid g2"><div><h3>Earnings</h3><table><tbody>${lines(d.earnings, EL)}<tr><td><b>Gross salary</b></td><td class="num"><b>${rs(d.gross)}</b></td></tr></tbody></table></div>
  <div><h3>Deductions</h3><table><tbody>${lines(d.deductions, DL) || '<tr><td class="muted">None</td><td></td></tr>'}<tr><td><b>Total deductions</b></td><td class="num"><b>${rs(d.deductions_total)}</b></td></tr></tbody></table>
  ${d.reimbursements ? `<h3 style="margin-top:14px">Reimbursements</h3><table><tbody><tr><td>Approved claims</td><td class="num">${rs(d.reimbursements)}</td></tr></tbody></table>` : ''}</div></div>
  <div class="net"><span>Net pay</span><span>${rs(d.net)}</span></div>
  <p class="small muted" style="margin-top:14px">Paid to ${esc(d.bank || '—')} ${d.iban ? '· ' + esc(d.iban) : ''}. Annualised taxable income ${rs(d.taxable_annualised)} (medical exemption ${rs(d.medical_exempt)}/month). This is a computer-generated payslip.</p></div>`, PORTAL === 'admin' ? 'payroll' : 'payslips');
}

/* ================= settings ================= */
let setTab = 'firm';
async function vSettings() {
  loading('settings');
  S = await api('GET', '/api/settings');
  let body = '';
  if (setTab === 'firm') body = `<form id="sf" class="card grid" style="max-width:720px">
   <div class="grid g2"><label class="f">Firm name<input name="firmName" value="${esc(S.firmName)}"></label><label class="f">Staff code prefix<input name="prefix" value="${esc(S.prefix)}"></label>
   <label class="f">Firm email domain<input name="domain" value="${esc(S.domain)}"></label><label class="f">IT department email<input name="itEmail" value="${esc(S.itEmail)}"></label></div>
   <p class="small muted" style="margin:0">Codes are allotted as PREFIX-YYMM-NNN from the date of joining, e.g. ${esc(S.prefix)}-2612-001.</p>
   <label class="chk"><input type="checkbox" name="allowSignup" ${S.allowSignup ? 'checked' : ''}>Allow new joiners to create their own onboarding account</label>
   <div><span class="small muted">Weekly off days (not counted as leave)</span><div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:6px">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => `<label class="chk"><input type="checkbox" name="wk" value="${i}" ${S.weekend.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
   <div class="actions"><span></span><button class="btn">Save</button></div></form>`;
  if (setTab === 'pay') body = `<form id="pf" class="card grid" style="max-width:720px"><div class="grid g3">
   <label class="f">Provident fund rate (% of basic)<input type="number" step="0.01" name="pfRate" value="${S.pfRate}"></label>
   <label class="f">EOBI — employee share per month (Rs)<input type="number" name="eobiEmployee" value="${S.eobiEmployee}"></label>
   <label class="f">EOBI — employer share per month (Rs)<input type="number" name="eobiEmployer" value="${S.eobiEmployer}"></label>
   <label class="f">Medical allowance exempt up to (% of basic)<input type="number" name="medicalExemptPct" value="${S.medicalExemptPct}"></label><label class="f">Tax year<input name="taxYear" value="${esc(S.taxYear)}"></label></div>
   ${!S.eobiEmployee ? '<p class="note">Enter the current EOBI contribution amounts (they are based on the notified minimum wage).</p>' : ''}
   <div class="sec">Salaried income tax slabs (annual)</div><table><thead><tr><th>Income above (Rs)</th><th>Fixed tax (Rs)</th><th>Rate on excess (%)</th><th></th></tr></thead><tbody id="slabs">
   ${S.taxSlabs.map(s => `<tr><td><input type="number" value="${s[0]}"></td><td><input type="number" value="${s[1]}"></td><td><input type="number" step="0.01" value="${s[2]}"></td><td><button type="button" class="btn sm ghost" data-rmslab>×</button></td></tr>`).join('')}</tbody></table>
   <div><button type="button" class="btn sm ghost" id="addslab">+ Add slab</button></div>
   <p class="small muted">Pre-filled with the FY 2026-27 salaried slabs (Finance Act 2026). Monthly tax = annual tax on (taxable monthly salary × 12) ÷ 12. Use the per-person override for mid-year joiners or other income.</p>
   <div class="actions"><span></span><button class="btn">Save</button></div></form>`;
  if (setTab === 'users') {
    const users = await api('GET', '/api/users');
    body = `<div class="card scroll"><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th></th></tr></thead><tbody>
    ${users.map(u => `<tr data-u="${u.id}"><td><b>${esc(u.name)}</b>${u.staff_id ? ` <a class="small" href="#staff-${u.staff_id}">profile</a>` : ''}</td><td>${esc(u.email)}</td><td><select name="role" ${u.id === ME.id ? 'disabled' : ''}>${Object.entries(ROLES).filter(([k]) => k !== 'admin' || ME.role === 'admin').map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
    <td><input type="checkbox" name="active" ${u.active ? 'checked' : ''} ${u.id === ME.id ? 'disabled' : ''}></td><td class="nowrap"><button class="btn sm ghost" data-reset>Reset password</button></td></tr>`).join('')}</tbody></table>
    <p class="small muted">Staff logins are issued from each person's profile. Managers approve leave and claims for staff who list them as reporting manager.</p></div>`;
  }
  if (setTab === 'audit') {
    const a = await api('GET', '/api/audit');
    body = `<div class="card scroll"><table class="stack"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead><tbody>${a.map(x => `<tr><td class="nowrap small">${fmtT(x.at)}</td><td>${esc(x.user_name)}</td><td>${esc(x.entity)}${x.entity_id ? ' #' + x.entity_id : ''} — ${esc(x.action)}</td><td class="small muted">${esc(x.detail || '')}</td></tr>`).join('')}</tbody></table></div>`;
  }
  const tabs = [['firm', 'Firm & onboarding'], ['pay', 'Payroll & tax'], ['users', 'Users & roles']]; if (ME.role === 'admin') tabs.push(['audit', 'Audit log']);
  shell(`<div class="head"><h1>Settings</h1></div><div class="tabs" style="margin-bottom:14px;max-width:640px">${tabs.map(([k, t]) => `<button class="${setTab === k ? 'on' : ''}" data-st="${k}">${t}</button>`).join('')}</div>${body}`, 'settings');
  $$('[data-st]').forEach(b => b.onclick = () => { setTab = b.dataset.st; vSettings(); });
  if ($('#sf')) $('#sf').onsubmit = guard(async e => { e.preventDefault(); const f = e.target;
    S = await api('PUT', '/api/settings', { firmName: f.firmName.value.trim(), prefix: f.prefix.value.trim().toUpperCase() || 'GT', domain: f.domain.value.trim(), itEmail: f.itEmail.value.trim(), allowSignup: f.allowSignup.checked, weekend: $$('[name=wk]:checked').map(x => +x.value) }); toast('Settings saved'); vSettings(); });
  if ($('#pf')) {
    $('#addslab').onclick = () => { $('#slabs').insertAdjacentHTML('beforeend', '<tr><td><input type="number"></td><td><input type="number" value="0"></td><td><input type="number" step="0.01"></td><td><button type="button" class="btn sm ghost" data-rmslab>×</button></td></tr>'); };
    $('#slabs').onclick = e => { if (e.target.matches('[data-rmslab]')) e.target.closest('tr').remove(); };
    $('#pf').onsubmit = guard(async e => { e.preventDefault(); const f = e.target;
      const slabs = [...$('#slabs').rows].map(r => [...r.querySelectorAll('input')].map(i => +i.value || 0)).sort((a, b) => a[0] - b[0]);
      S = await api('PUT', '/api/settings', { pfRate: +f.pfRate.value, eobiEmployee: +f.eobiEmployee.value, eobiEmployer: +f.eobiEmployer.value, medicalExemptPct: +f.medicalExemptPct.value, taxYear: f.taxYear.value, taxSlabs: slabs }); toast('Payroll settings saved'); vSettings(); });
  }
  $$('[data-u]').forEach(tr => {
    const id = tr.dataset.u;
    tr.querySelector('[name=role]').onchange = guard(async e => { await api('PUT', '/api/users/' + id, { role: e.target.value }); toast('Role updated'); });
    tr.querySelector('[name=active]').onchange = guard(async e => { await api('PUT', '/api/users/' + id, { active: e.target.checked }); toast(e.target.checked ? 'Activated' : 'Deactivated'); });
    tr.querySelector('[data-reset]').onclick = () => ask('Reset this user\'s password? A temporary password will be shown.', async () => { const j = await api('POST', `/api/users/${id}/reset`); modal(`<h2>Temporary password</h2><div class="note"><span class="code">${esc(j.temp)}</span></div><p class="small muted">Share it privately. They must change it on next sign-in.</p><div class="actions"><span></span><button class="btn" data-close>Done</button></div>`); }, 'Reset');
  });
}

boot();
}
