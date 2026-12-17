{
/* ================= constants ================= */
const CATS = {
  ca_trainee: { t: 'CA Trainee', d: 'ICAP articleship. Needs your ICAP CRN (registration number).', reg: 'icap_crn', regLabel: 'ICAP CRN (registration number)', crit: ['ICAP registration (CRN) and articleship registration letter', 'Intermediate / graduation certificates', 'CNIC and 2 photos'] },
  acca: { t: 'ACCA', d: 'ACCA student or affiliate. Needs your ACCA registration number.', reg: 'acca_no', regLabel: 'ACCA registration number', crit: ['ACCA registration number and latest status report', 'Academic certificates', 'CNIC and 2 photos'] },
  employee: { t: 'Employee', d: 'Qualified or experienced staff joining on a contract or permanent basis.', reg: null, crit: ['Degrees and professional membership (if any)', 'Experience letters and references', 'CNIC and 2 photos'] },
};
const catName = c => CATS[c]?.t || (c ? c.charAt(0).toUpperCase() + c.slice(1) : '—');
const FORMS = { app: 'Employee application form', src: 'Staff record card', evc: 'Consent for employment verification', gis: 'GIS (group insurance) form' };
const formsFor = c => c === 'employee' ? ['app', 'src', 'evc', 'gis'] : ['src', 'gis'];
const docsFor = c => CATS[c]?.reg ? { prof_reg: c === 'acca' ? 'ACCA registration / status report' : 'ICAP registration (CRN) & articleship letter', ...DOCS } : DOCS;
const STATUSES = ['Permanent', 'Contract', 'Probation', 'Trainee (articles)', 'Internship', 'Consultant'];
const POL = { manual: 'Audit manual', coc: 'Code of conduct & ethics', ind: 'Independence & confidentiality declaration', aup: 'IT acceptable use policy', hr: 'HR policies (leave, attendance, conduct)', har: 'Anti-harassment policy' };
const DOCS = { academic: 'Academic documents', professional: 'Professional documents', cnic_front: 'CNIC — front', cnic_back: 'CNIC — back', photo: 'Passport-size photos (2)' };
const CLAIM_CATS = ['Travel — local', 'Travel — out of station', 'Client visit / audit field work', 'Meals & refreshments', 'Mobile / internet', 'Medical', 'Professional fees / CPD', 'Stationery & printing', 'Other'];
const ROLES = { admin: 'Admin', hrmanager: 'HR Manager', hr: 'HR Officer', manager: 'Manager / Partner', employee: 'Employee', joiner: 'New joiner' };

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

let ME = null, S = {}, PUB = {}, W = null, loginTab = 'in', ORG = [], REG = null, STUDY = 0, PARTNER = [];
const PORTAL = location.pathname.replace(/\/+$/, '') === '/admin' ? 'admin' : 'emp';
document.body.classList.add(PORTAL === 'admin' ? 'p-admin' : 'p-emp');
const isHR = () => ME && ['admin', 'hrmanager', 'hr'].includes(ME.role);
const canApprove = () => ME && ['admin', 'hrmanager'].includes(ME.role);
const adminUI = () => PORTAL === 'admin' && isHR();

/* ================= checklist ================= */
function checklist(r) {
  const it = [], f = k => (r.files || []).filter(x => x.kind === k).length;
  formsFor(r.category).forEach(k => it.push([FORMS[k] + ' received', !!(get(r, 'forms.' + k + '.r') || f('form_' + k) || formOnline(r, k))]));
  it.push(['Education details', (r.education || []).some(x => x.degree && x.institute)]);
  it.push(['Salary bank account (can be added after joining)', /^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(r.bank?.iban || '')]);
  it.push(['Academic documents', f('academic') > 0]);
  it.push(['Professional documents', f('professional') > 0 || r.category !== 'employee']);
  if (CATS[r.category]?.reg) it.push([CATS[r.category].regLabel + ' & proof', !!(r.prof?.[CATS[r.category].reg]) && f('prof_reg') > 0]);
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
  <div class="form">${PUB.allowSignup && PORTAL === 'emp' ? `<div class="tabs"><button class="${loginTab === 'in' ? 'on' : ''}" data-tab="in">Sign in</button><button class="${loginTab === 'up' ? 'on' : ''}" data-tab="up">New registration</button></div>` : ''}
  ${loginTab === 'in' || !PUB.allowSignup || PORTAL === 'admin' ? `<h2>${PORTAL === 'admin' ? 'HR sign in' : 'Sign in'}</h2><form id="lf" class="grid">
    <label class="f">Email<input name="email" type="email" required autocomplete="username"></label>
    <label class="f">Password<input name="password" type="password" required autocomplete="current-password"></label>
    <p class="err" id="le"></p><button class="btn">Sign in</button></form>`
    : !REG ? `<h2>New registration</h2><p class="muted small">How are you joining the firm? Each type has its own requirements.</p>
    <div class="regtypes">${Object.entries(CATS).map(([k, v]) => `<button type="button" class="regtype" data-reg="${k}"><b>${v.t}</b><span class="small muted">${v.d}</span><ul>${v.crit.map(c => `<li>${esc(c)}</li>`).join('')}</ul></button>`).join('')}</div>`
    : `<p class="small"><a href="#" id="regback">‹ Change type</a></p><h2>Register as ${esc(CATS[REG].t)}</h2><p class="muted small">Create your account, then fill the full form and upload your documents. The HR Manager reviews it; your GT staff code is issued when it is approved.</p>
    <form id="rf" class="grid"><label class="f">Full name (as on CNIC)<input name="name" required></label><label class="f">Personal email<input name="email" type="email" required></label>
    ${CATS[REG].reg ? `<label class="f">${esc(CATS[REG].regLabel)}<input name="reg_no" required minlength="4" maxlength="20" autocomplete="off"></label>` : ''}
    <label class="f">Create password (8+ characters)<input name="password" type="password" minlength="8" required autocomplete="new-password"></label>
    <p class="err" id="le"></p><button class="btn">Create account & start my form</button></form>`}</div></div>`;
  $$('[data-reg]').forEach(b => b.onclick = () => { REG = b.dataset.reg; vLogin(); });
  if ($('#regback')) $('#regback').onclick = e => { e.preventDefault(); REG = null; vLogin(); };
  $$('[data-tab]').forEach(b => b.onclick = () => { loginTab = b.dataset.tab; vLogin(); });
  const form = $('#lf') || $('#rf');
  if (!form) return;
  form.onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(form)); d.portal = PORTAL; if (form.id === 'rf') d.category = REG;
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
// line icons (stroke = currentColor)
const IC = {
  dash: '<rect x="3" y="3" width="7" height="8" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="15" width="7" height="6" rx="2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>',
  check: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="m8 12 3 3 5-6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  plus: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 12.5-4.3"/><path d="M19 14v6M16 17h6"/>',
  clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="m9 13 2 2 4-4"/>',
  badge: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 7 5-3 5 3-1.5-7"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M8 7h7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  brief: '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/>',
  cal: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 3v3M16 3v3M3 10h18"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h12v4"/><rect x="3" y="7" width="18" height="13" rx="3"/><path d="M16 14h2"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  team: '<circle cx="12" cy="7" r="3"/><circle cx="5" cy="10" r="2.3"/><circle cx="19" cy="10" r="2.3"/><path d="M7 20a5 5 0 0 1 10 0"/><path d="M1.5 19a4 4 0 0 1 4.5-4M22.5 19a4 4 0 0 0-4.5-4"/>',
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v12h14V9"/><path d="M10 21v-6h4v6"/>',
  grid: '<circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  arrow: '<path d="M7 17 17 7M9 7h8v8"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  form: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  dl: '<path d="M12 4v11m-4-4 4 4 4-4"/><path d="M5 20h14"/>',
};
const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k] || IC.grid}</svg>`;
const NAVICON = { dash: 'dash', tasks: 'bell', mytasks: 'check', staff: 'users', team: 'team', new: 'plus', onboard: 'clip', confirm: 'badge', reviews: 'pen', studypack: 'book', study: 'book',
  attendance: 'clock', attend: 'clock', teamatt: 'clock', clients: 'brief', leave: 'cal', myleave: 'cal', payroll: 'wallet', payslips: 'wallet', claims: 'receipt', myclaims: 'receipt',
  settings: 'cog', approvals: 'check', home: 'home', me: 'user', my: 'form', partner: 'dash', partners: 'dash', increments: 'badge', exits: 'arrow', exit: 'arrow', overtime: 'clock', teamot: 'clock', myot: 'clock', timesheet: 'clock', timesheets: 'clock', tsapprove: 'check', tsreport: 'brief', trainees: 'book', articles: 'book', cpd: 'badge', mycpd: 'badge', calendar: 'cal', news: 'bell', idcard: 'badge', reports: 'form', hrpack: 'form', certs: 'form', pf: 'wallet', mypf: 'wallet', interviews: 'cal', todo: 'check' };
// initials avatar, tinted from the firm purples
const AVT = ['#E4DAF2', '#EADCF0', '#DDE0F6', '#EFE3F7', '#E1D6EE'];
function avatar(name, cls = '', photo) {
  const n = (name || '?').trim(), ini = n.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
  const bg = AVT[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % AVT.length];
  return `<span class="av ${cls}" style="background:${bg}">${photo ? `<img src="${photo}" alt="">` : esc(ini)}</span>`;
}
function navItems() {
  const r = ME.role;
  if (PORTAL === 'admin') return [['dash', 'Dashboard'], ['tasks', 'Pending tasks'], ['todo', 'To-dos'],
    { k: 'people', t: 'People', i: 'users', items: [['staff', 'Staff'], ['partners', 'Partner dashboards'], ['new', 'New entrant'], ['interviews', 'Interviews'], ['onboard', 'Onboarding approvals'], ['confirm', 'Probation & confirmation'], ['increments', 'Promotions & increments'], ['exits', 'Exits & clearance'], ['trainees', 'Trainees & articles'], ['cpd', 'CPD'], ['studypack', 'Study pack'], ['news', 'Announcements']] },
    { k: 'time', t: 'Time & leave', i: 'cal', items: [['attendance', 'Attendance'], ['overtime', 'Overtime'], ['timesheets', 'Timesheets'], ['calendar', 'Team calendar'], ['clients', 'Clients & teams'], ['leave', 'Leave']] },
    { k: 'pay', t: 'Payroll', i: 'wallet', items: [['payroll', 'Payroll'], ['pf', 'Provident fund'], ['claims', 'Reimbursements']] },
    { k: 'rep', t: 'Reports', i: 'form', items: [['reports', 'Reports & exports'], ['hrpack', 'Monthly HR pack']] },
    ['settings', 'Settings']];
  if (r === 'joiner') return [['my', 'My onboarding']];
  const pd = PARTNER.length ? [['partner', 'Partner dashboard']] : [];
  const lead = r === 'manager' ? [['approvals', 'Approvals'], ['tsapprove', 'Timesheet approvals'], ['teamatt', 'Team attendance'], ['teamot', 'Team overtime'], ['team', PARTNER.length ? 'My people' : 'My team'], ['trainees', 'Trainees']] : [];
  const rpt = PARTNER.length ? [['increments', 'Promotions & increments'], ['hrpack', 'Monthly HR pack'], ['reports', 'Reports & exports'], ['tsreport', 'Hours by client']] : [];
  if (!ME.staff_id) return [...pd, ['mytasks', 'My tasks'], ['todo', 'To-dos'], ['reviews', 'Reviews & signing'], ...lead.slice(0, 2), { k: 'team', t: 'Team', i: 'team', items: [...lead.slice(2), ['calendar', 'Team calendar'], ...(ME.interviews ? [['interviews', 'My interviews']] : []), ...rpt, ['news', 'Announcements']] }];
  // partners (ME.exempt) do not mark attendance, fill timesheets or read the study pack
  const main = [...pd, ['home', 'Home'], ['mytasks', 'My tasks'], ['todo', 'To-dos'], ...(ME.exempt ? [] : [['attend', 'Attendance'], ['timesheet', 'Timesheet']]), ['myleave', 'Leave'], ['myclaims', 'Claims']];
  const mine = [...(ME.exempt ? [] : [['myot', 'My overtime']]), ['payslips', 'Payslips'], ['certs', 'Salary & tax certificates'], ['mypf', 'Provident fund'], ...(['ca_trainee', 'acca'].includes(ME.category) ? [['articles', 'My articles & exams']] : [['mycpd', 'My CPD']]), ...(ME.interviews ? [['interviews', 'My interviews']] : []), ['idcard', 'My ID card'], ...(STUDY ? [['study', 'Study pack']] : []), ['news', 'Announcements'], ['calendar', 'Team calendar'], ['me', 'My profile'], ['exit', 'Resign / my exit']];
  const team = [...lead, ...(LIFE.tasks.length || r === 'manager' ? [['reviews', 'Reviews & signing']] : []), ...rpt];
  return [...main, ...(team.length ? [{ k: 'team', t: 'Team', i: 'team', items: team }] : []), { k: 'more', t: 'More', i: 'grid', items: mine }];
}
const flatNav = () => navItems().flatMap(x => Array.isArray(x) ? [x] : x.items);
// keep routes that live "inside" a section highlighted on that section
const NAVALIAS = { interview: 'interviews', incletter: PORTAL === 'admin' ? 'increments' : 'me', exitletter: PORTAL === 'admin' ? 'exits' : 'exit', exitclear: 'exit', salcert: 'certs', taxcert: 'certs', edit: 'staff', review: 'onboard', case: PORTAL === 'admin' ? 'confirm' : 'reviews', letter: PORTAL === 'admin' ? 'confirm' : 'me', slip: PORTAL === 'admin' ? 'payroll' : 'payslips', slips: 'payroll', pstaff: 'payroll', taxst: 'payroll', attstaff: 'attendance', card: PORTAL === 'admin' ? 'staff' : 'me', pfc: 'mytasks' };
const ADMIN_ROUTES = ['dash', 'new', 'staff', 'edit', 'leave', 'payroll', 'claims', 'settings', 'slip', 'card', 'slips', 'pstaff', 'taxst', 'attendance', 'clients', 'attstaff', 'onboard', 'review', 'studypack', 'confirm', 'case', 'letter', 'tasks', 'partners'];
const EMP_ROUTES = ['partner', 'mytasks', 'reviews', 'case', 'letter', 'pfc', 'study', 'attend', 'teamatt', 'attstaff', 'card', 'home', 'myleave', 'myclaims', 'payslips', 'me', 'slip', 'my', 'approvals', 'team', 'staff'];
function shell(inner, cur) {
  cur = NAVALIAS[cur] && !flatNav().some(([k]) => k === cur) ? NAVALIAS[cur] : cur;
  const nav = navItems(), countKey = PORTAL === 'admin' ? 'tasks' : 'mytasks', cnt = PORTAL === 'admin' ? 'tcount' : 'tcount mcount';
  const link = ([k, t]) => `<a href="#${k}" class="${cur === k ? 'on' : ''}">${icon(NAVICON[k])}<span class="lbl">${t}</span>${k === countKey ? `<b class="${cnt}" hidden></b>` : ''}</a>`;
  const side = false; // top-bar navigation: no sidebar sections kept open
  const pills = nav.map(x => Array.isArray(x) ? link(x) : `<details class="dd ${x.items.some(([k]) => k === cur) ? 'on' : ''}"${side && x.items.some(([k]) => k === cur) ? ' open' : ''}><summary>${icon(x.i)}<span class="lbl">${x.t}</span></summary><div class="menu">${x.items.map(([k, t]) => `<a href="#${k}" class="${cur === k ? 'on' : ''}">${icon(NAVICON[k])}${t}</a>`).join('')}</div></details>`).join('');
  const tabKeys = PORTAL === 'admin' ? [['dash', 'Home'], ['tasks', 'Tasks'], ['staff', 'Staff'], ['attendance', 'Attendance']]
    : ME.role === 'joiner' ? [] : PARTNER.length ? [['partner', 'Section'], ['mytasks', 'Tasks'], ['tsapprove', 'Approve'], ['calendar', 'Calendar']] : ME.staff_id ? [['home', 'Home'], ['attend', 'Attendance'], ['myleave', 'Leave'], ['mytasks', 'Tasks']] : [['mytasks', 'Tasks'], ['reviews', 'Reviews']];
  const tabbar = tabKeys.length ? `<nav class="tabbar" aria-label="Main">${tabKeys.map(([k, t]) => `<a href="#${k}" class="${cur === k ? 'on' : ''}">${icon(NAVICON[k])}${t}${k === countKey ? `<b class="${cnt}" hidden></b>` : ''}</a>`).join('')}<button id="msheet" type="button">${icon('grid')}Menu</button></nav>` : '';
  root.innerHTML = `<div class="shell"><header class="top"><a class="mark" href="#" style="text-decoration:none"><i></i><span>${esc(S.firmName || 'Audit Firm')}<small>${PORTAL === 'admin' ? 'HR Admin' : 'Employee Portal'}</small></span></a>
   <nav class="pills" aria-label="Main">${pills}</nav>
   <div class="tright">${ME.role === 'joiner' ? '' : `<a class="icbtn" href="#${countKey}" title="${PORTAL === 'admin' ? 'Pending tasks' : 'My tasks'}">${icon('bell')}<b class="${cnt}" hidden></b></a>`}
    <details class="acct dd"><summary aria-label="Account">${avatar(ME.name)}</summary><div class="menu"><div class="who-h"><b>${esc(ME.name)}</b>${ROLES[ME.role]}</div><hr>
     ${PORTAL === 'emp' && ME.staff_id ? `<a href="#me">${icon('user')}My profile</a>` : ''}
     ${PORTAL === 'admin' && ME.staff_id ? `<a href="/">${icon('home')}My employee portal</a>` : ''}${PORTAL === 'emp' && isHR() ? `<a href="/admin">${icon('dash')}HR Admin Portal</a>` : ''}
     <button class="inst-btn" type="button" ${installable() ? '' : 'hidden'}>${icon('dl')}Install app</button><button id="chpw" type="button">${icon('cog')}Change password</button><hr><button id="out" type="button">${icon('arrow')}Sign out</button></div></details></div></header>
   <main>${inner}</main>${tabbar}</div>`;
  // one dropdown open at a time; close on outside click
  // sidebar sections (desktop) stay open; dropdowns elsewhere close each other
  const inSide = () => false;
  $$('details.dd').forEach(d => d.addEventListener('toggle', () => { if (d.open && !inSide(d)) $$('details.dd').forEach(o => o !== d && !inSide(o) && (o.open = false)); }));
  $$('.inst-btn').forEach(b => b.onclick = installApp);
  if (PORTAL === 'admin' && isHR()) { const n = TASKN.tasks + TASKN.new_activity + (TASKN.notices || 0); $$('.tcount').forEach(b => { b.textContent = n || ''; b.hidden = !n; b.classList.toggle('hot', TASKN.overdue > 0); }); startTaskPolling(); }
  if (PORTAL !== 'admin') { paintMyCount(); startMyPolling(); }
  $('#out').onclick = async () => { await api('POST', '/api/logout'); ME = null; history.replaceState(null, '', location.pathname); render(); };
  $('#chpw').onclick = forceChange;
  if ($('#msheet')) $('#msheet').onclick = () => {
    const el = document.createElement('div'); el.className = 'sheet';
    const groups = nav.reduce((g, x) => { if (Array.isArray(x)) g[0].items.push(x); else g.push({ t: x.t, items: x.items }); return g; }, [{ t: PORTAL === 'admin' ? 'HR' : 'Main', items: [] }]);
    el.innerHTML = `<div class="in"><div class="grab"></div>${groups.map(g => `<div class="gt">${esc(g.t)}</div><div class="grid3">${g.items.map(([k, t]) => `<a href="#${k}" class="${cur === k ? 'on' : ''}">${icon(NAVICON[k])}${t}</a>`).join('')}</div>`).join('')}
     <div class="acts">${PORTAL === 'admin' && ME.staff_id ? '<a class="btn ghost sm" href="/">My employee portal</a>' : ''}${PORTAL === 'emp' && isHR() ? '<a class="btn ghost sm" href="/admin">HR Admin Portal</a>' : ''}${installable() ? '<button class="btn sm" data-x="inst">Install app</button>' : ''}<button class="btn ghost sm" data-x="pw">Change password</button><button class="btn ghost sm" data-x="out">Sign out</button></div></div>`;
    document.body.append(el);
    el.onclick = e => { if (e.target === el || e.target.closest('a')) el.remove(); const x = e.target.closest('[data-x]')?.dataset.x; if (x) { el.remove(); if (x === 'inst') installApp(); else $(x === 'pw' ? '#chpw' : '#out').click(); } };
  };
}
const loading = cur => shell('<p class="muted">Loading…</p>', cur);
async function render() {
  if (!ME) return vLogin();
  if (PORTAL === 'admin' && !isHR()) { root.innerHTML = `<div class="login"><div class="side"><div class="mark"><i></i>HR Admin Portal</div></div><div class="form"><h2>This portal is for HR staff</h2><p class="muted">Your account uses the Employee Portal.</p><a class="btn" href="/">Go to the Employee Portal</a></div></div>`; return; }
  if (PORTAL === 'emp' && isHR() && !ME.staff_id) { root.innerHTML = `<div class="login"><div class="side"><div class="mark"><i></i>Employee Portal</div></div><div class="form"><h2>Your account is an HR administrator account</h2><p class="muted">It isn't linked to a staff record, so there's nothing to show here.</p><a class="btn" href="/admin">Go to the HR Admin Portal</a></div></div>`; return; }
  const h = location.hash.slice(1) || (PORTAL === 'admin' ? 'dash' : ME.role === 'joiner' ? 'my' : PARTNER.length ? 'partner' : !ME.staff_id ? 'mytasks' : 'home');
  let [k, ...rest] = h.split('-'), id = rest.join('-');
  if (![...(PORTAL === 'admin' ? ADMIN_ROUTES : EMP_ROUTES), ...(PORTAL === 'admin' ? X_ADMIN : X_EMP)].includes(k)) k = PORTAL === 'admin' ? 'dash' : ME.role === 'joiner' ? 'my' : PARTNER.length ? 'partner' : !ME.staff_id ? 'mytasks' : 'home';
  if (ME.role === 'joiner' && k !== 'my' && k !== 'card') k = 'my';
  const routes = { dash: vDash, new: () => startWiz(null), staff: id ? () => vProfile(+id) : vStaff, edit: () => startWiz(+id), leave: vLeaveHR, payroll: id ? () => vRun(+id) : vPayroll,
    claims: vClaimsHR, settings: vSettings, slips: () => vSlips(+id), attendance: vAttendHR, teamatt: vAttendHR, attstaff: () => vAttStaff(id), clients: vClients, attend: vMyAttend, onboard: vOnboardQueue, review: () => vReview(+id), studypack: vStudyAdmin, study: vStudy, tasks: vTasks, mytasks: vMyTasks, partner: () => vPartner(+id || null), partners: () => vPartner(+id || null), confirm: vConfirm, reviews: vReviews, case: () => vCase(+id), letter: () => vLetter(+id), pfc: () => vPfConsent(+id), pstaff: () => vPStaff(+id), taxst: () => vTaxStatement(id), approvals: vApprovals, home: vHome, team: vStaff, card: () => vCard(+id || ME.staff_id), me: () => vProfile(ME.staff_id, true), myleave: vMyLeave, myclaims: vMyClaims, payslips: vMyPayslips, slip: () => vSlip(+id), my: vMy };
  try { await (routes[k] || (() => X_ROUTES[k](id)))(); } catch (e) { shell(`<div class="errs">${esc(e.message)}</div>`, k); }
  if (ME?.must_change && !$('.modal')) forceChange();
}
document.addEventListener('click', e => { if (!e.target.closest('details.dd')) $$('details.dd[open]').forEach(d => { d.open = false; }); });
window.addEventListener('hashchange', () => { $$('.modal,.sheet').forEach(m => m.remove()); if (W && !location.hash.startsWith('#new') && !location.hash.startsWith('#edit') && !location.hash.startsWith('#my')) W = null; render(); window.scrollTo(0, 0); });
async function boot() {
  try { ME = await api('GET', '/api/me'); S = await api('GET', '/api/settings'); await loadOrg(); await loadLife(); STUDY = PORTAL === 'emp' && ME.staff_id && ME.role !== 'joiner' && !ME.exempt ? (await api('GET', '/api/study').catch(() => [])).length : 0; PARTNER = PORTAL === 'emp' && ME.role !== 'joiner' ? await api('GET', '/api/partner/mine').catch(() => []) : []; } catch { ME = null; }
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
  return vDashLive();
}
let dashF = { partner: '', months: 6, metric: 'rate', who: 'missing', work: 'sub', appr: 'leave' }, dashTimer = null, DASH = null;
const TODAY_T = { in: ['In office / on site', 'var(--ok)'], late: ['Late', 'var(--warn)'], missing: ['Not marked', 'var(--bad)'], leave: ['On leave', 'var(--c6)'], client: ['At clients', 'var(--p)'] };
async function vDashLive(silent) {
  if (!silent) loading('dash');
  const [d, tk] = await Promise.all([api('GET', `/api/dashboard/live?months=${dashF.months}${dashF.partner ? '&partner=' + dashF.partner : ''}`), api('GET', '/api/tasks')]);
  DASH = d; if (location.hash.replace('#', '') && !location.hash.startsWith('#dash')) return;
  const act = d.people.filter(p => p.today !== 'joining'), present = act.filter(p => ['in', 'late'].includes(p.today)), expected = act.filter(p => p.today !== 'leave').length;
  const by = k => act.filter(p => k === 'client' ? p.client && p.today !== 'leave' : p.today === k);
  const joining = d.people.filter(p => p.today === 'joining'), diff = act.length - d.lastMonthTotal;
  const cats = ['employee', 'ca_trainee', 'acca'].map(c => [c, act.filter(p => p.category === c).length]);
  const hour = new Date().getHours(), curM = d.today.slice(0, 7);
  const tasks = tk.tasks.filter(t => !dashF.partner || true), over = tk.counts.overdue;
  const metric = { rate: ['Attendance rate', x => x.rate, x => x.rate + '%', 100, ['100%', '75%', '50%', '25%', '0%'], x => `${x.marked} check-ins · ${x.late} late`],
    late: ['Late arrivals', x => x.late, x => x.late + ' late', null, null, x => `${x.marked} check-ins`],
    moves: ['Joiners', x => x.joiners, x => `${x.joiners} joined`, null, null, x => `${x.leavers} left`] }[dashF.metric];
  const mvals = d.attRate.map(metric[1]), mmax = metric[3] || Math.max(4, ...mvals), ylab = metric[4] || [mmax, Math.round(mmax * .75), Math.round(mmax / 2), Math.round(mmax / 4), 0];
  const wkey = { sub: p => p.sub, cat: p => catName(p.category), partner: p => p.partner }[dashF.work];
  const buckets = [...new Set(act.map(wkey))].map(k => ({ k, list: act.filter(p => wkey(p) === k) })).sort((a, b) => b.list.length - a.list.length);
  const bmax = Math.max(1, ...buckets.map(b => b.list.length));
  const grp = d.groups.find(g => String(g.id) === String(dashF.partner));
  const apprList = dashF.appr === 'leave' ? d.leave : d.claims;
  shell(`<div class="head"><div><h1>Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${esc(ME.name.split(' ')[0])}!</h1><p class="muted">${grp ? `Showing <b>${esc(grp.name)}</b>` : 'Whole firm'} · <span class="live"><i></i>Live</span> <span id="upd">updated just now</span></p></div>
   <div class="acts"><button class="btn ghost" id="refr" title="Refresh now">${icon('refresh')}Refresh</button><button class="btn ghost" id="invite">Invite joiner</button><a class="btn" href="#new">+ New entrant</a></div></div>
  <div class="tabs sx" style="margin-bottom:16px;max-width:100%">${[['', 'All groups'], ...d.groups.map(g => [String(g.id), g.name])].map(([k, t]) => `<button class="${String(dashF.partner) === k ? 'on' : ''}" data-dp="${k}">${esc(t)}</button>`).join('')}</div>
  <div class="grid g4">
   <button class="card ktile tbtn" data-k="head"><div class="cardhd"><h3>Headcount</h3><span class="arrow">${icon('arrow')}</span></div>
    <div class="row2"><div><div class="num" data-count="${act.length}">${act.length}</div><div class="sub">Last month ${d.lastMonthTotal} ${diff ? `<span class="${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '↑ +' : '↓ '}${diff}</span>` : ''}${joining.length ? ` · ${joining.length} joining` : ''}</div></div>
    <div class="blocks" title="${cats.map(([c, n]) => `${catName(c)}: ${n}`).join(' · ')}">${cats.map(([c, n], i) => `<i style="height:${Math.max(10, n / Math.max(1, ...cats.map(x => x[1])) * 48)}px;background:${['var(--c2)', 'var(--p)', 'var(--c3)'][i]}"></i>`).join('')}</div></div></button>
   <button class="card ktile tbtn" data-k="present"><div class="cardhd"><h3>Present today</h3><span class="arrow">${icon('arrow')}</span></div>
    <div class="row2"><div><div class="num"><span data-count="${present.length}">${present.length}</span><span style="font-size:20px;color:var(--mute)">/${expected}</span></div><div class="sub">${d.non_working ? esc(d.non_working) : `${by('late').length} late · <span class="${by('missing').length ? 'down' : ''}">${by('missing').length} not marked</span>`}</div></div>${gauge(expected ? present.length / expected : 0, expected ? Math.round(present.length / expected * 100) + '%' : '—')}</div></button>
   <button class="card ktile tbtn" data-k="appr"><div class="cardhd"><h3>Waiting for approval</h3><span class="arrow">${icon('arrow')}</span></div>
    <div class="row2"><div><div class="num" data-count="${d.leave.length + d.claims.length}">${d.leave.length + d.claims.length}</div><div class="sub">${d.leave.length} leave · ${d.claims.length} claims · ${rs(d.claims.reduce((a, c) => a + c.amount, 0))}</div></div>
    <div class="minibars">${d.attRate.map(x => `<i class="${x.month === curM ? 'hi' : ''}" style="height:${Math.max(6, x.rate / 100 * 48)}px"></i>`).join('')}</div></div></button>
   <button class="card ktile tbtn" data-k="tasks"><div class="cardhd"><h3>Pending tasks</h3><span class="arrow">${icon('arrow')}</span></div>
    <div class="row2"><div><div class="num" data-count="${tk.counts.tasks}">${tk.counts.tasks}</div><div class="sub">${over ? `<span class="down">${over} overdue</span>` : 'Nothing overdue'} · ${tk.counts.mine} for you</div></div>${gauge(tk.counts.tasks ? 1 - over / tk.counts.tasks : 1, over ? 'overdue' : 'on time', over ? 'var(--bad)' : 'var(--p)')}</div></button></div>

  <div class="grid g21" style="margin-top:14px">
   <div class="card"><div class="cardhd"><div><h2>${metric[0]}</h2><p class="small muted" style="margin:2px 0 0">Hover a bar for details · click it to see that month</p></div>
     <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end"><div class="tabs mini">${[['rate', 'Rate'], ['late', 'Late'], ['moves', 'Joiners']].map(([k, t]) => `<button class="${dashF.metric === k ? 'on' : ''}" data-dm="${k}">${t}</button>`).join('')}</div><div class="tabs mini">${[6, 12].map(n => `<button class="${dashF.months === n ? 'on' : ''}" data-dmo="${n}">${n}m</button>`).join('')}</div></div></div>
    ${colChart(d.attRate.map(x => ({ label: x.label, value: metric[1](x), tip: metric[2](x), sub: metric[5](x), hi: x.month === curM })), mmax, ylab, { click: true, id: 'attc' })}</div>
   <div class="card"><div class="cardhd"><div><h2>Today</h2><p class="small muted" style="margin:2px 0 0">${d.non_working ? esc(d.non_working) : `Office starts ${esc(d.start_time)}`} · tap a person to open their file</p></div><a class="arrow" href="#attendance">${icon('arrow')}</a></div>
    <div class="tabs mini sx" style="margin:8px 0 10px">${Object.entries(TODAY_T).map(([k, [t, c]]) => `<button class="${dashF.who === k ? 'on' : ''}" data-dw="${k}"><i class="dot" style="background:${c}"></i>${t} ${by(k).length}</button>`).join('')}</div>
    <div class="faces">${by(dashF.who).map(p => `<a class="face" href="#staff-${p.id}" title="${esc(p.name)}">${avatar(p.name, '', p.photo ? '/api/files/' + p.photo : '')}<b>${esc(p.name.split(' ')[0])}</b><span>${esc(dashF.who === 'leave' ? p.on_leave : dashF.who === 'client' ? (p.client || '').split(' ')[0] : p.in_time ? p.in_time + (p.out_time ? '–' + p.out_time : '') : p.sub)}</span></a>`).join('') || '<p class="muted">No one here.</p>'}</div></div></div>

  <div class="grid g21" style="margin-top:14px">
   <div class="card"><div class="cardhd"><div><h2>Workforce</h2><p class="small muted" style="margin:2px 0 0">Click a bar to see who</p></div><div class="tabs mini">${[['sub', 'Department'], ['cat', 'Category'], ['partner', 'Partner']].map(([k, t]) => `<button class="${dashF.work === k ? 'on' : ''}" data-dwk="${k}">${t}</button>`).join('')}</div></div>
    ${colChart(buckets.slice(0, 8).map((b, i) => ({ label: b.k, value: b.list.length, tip: b.list.length + ' people', sub: `${b.list.filter(p => p.category !== 'employee').length} trainees`, hi: i === 0 })), bmax, [bmax, '', Math.round(bmax / 2), '', 0], { click: true, id: 'wkc' })}</div>
   <div class="card" id="apprcard"><div class="cardhd"><h2>Approve now</h2><div class="tabs mini">${[['leave', `Leave ${d.leave.length}`], ['claims', `Claims ${d.claims.length}`]].map(([k, t]) => `<button class="${dashF.appr === k ? 'on' : ''}" data-da="${k}">${t}</button>`).join('')}</div></div>
    <div id="apprl">${apprList.map(x => dashF.appr === 'leave'
      ? `<div class="prow" data-row="l${x.id}">${avatar(x.name, 'sm')}<div class="t"><b>${esc(x.name)}</b><span>${esc(x.type)} · ${esc(x.f)}${x.t !== x.f ? '–' + esc(x.t) : ''} · ${x.days} d${x.with_name ? ' · head: ' + esc(x.with_name) : ''}</span></div><span class="qa"><button class="ok" data-ok="l${x.id}" title="Approve" aria-label="Approve">✓</button><button class="no" data-no="l${x.id}" title="Reject" aria-label="Reject">✕</button></span></div>`
      : `<div class="prow" data-row="c${x.id}">${avatar(x.name, 'sm')}<div class="t"><b>${esc(x.name)} · ${rs(x.amount)}</b><span>${esc(x.category)} · ${esc(x.d)}${x.status === 'Manager approved' ? ' · manager approved' : ''}${x.receipt_file_id ? ` · <a href="/api/files/${x.receipt_file_id}" target="_blank" rel="noopener">receipt</a>` : ''}</span></div><span class="qa"><button class="ok" data-ok="c${x.id}" title="Approve" aria-label="Approve">✓</button><button class="no" data-no="c${x.id}" title="Reject" aria-label="Reject">✕</button></span></div>`).join('') || '<p class="muted">Nothing waiting. 🎉</p>'}</div></div></div>

  <div class="grid g3" style="margin-top:14px">
   <div class="card"><div class="cardhd"><h2>Upcoming birthdays</h2></div>${d.birthdays.map(b => `<a class="prow" href="#staff-${b.id}" style="color:inherit;text-decoration:none">${avatar(b.name, 'sm')}<div class="t"><b>${esc(b.name)}</b><span>${esc(b.designation || '')}</span></div><span class="datepill">${b.days_to === 0 ? 'Today 🎉' : b.days_to <= 7 ? `in ${b.days_to} d` : new Date('2000' + b.dob.slice(4) + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></a>`).join('') || '<p class="muted">No dates of birth on file.</p>'}</div>
   <div class="card"><div class="cardhd"><h2>Payroll</h2><a class="arrow" href="#payroll">${icon('arrow')}</a></div>${d.payRuns.map((r, k) => `<a class="prow" href="#payroll-${r.id}" style="color:inherit;text-decoration:none"><span class="av sm" style="background:${k ? 'var(--p3)' : 'var(--p)'};color:${k ? 'var(--p)' : '#fff'}">${icon('wallet')}</span><div class="t"><b>${esc(r.month)}</b><span>${r.n} staff</span></div><div style="text-align:right"><div class="small"><b>${rs(r.net)}</b></div>${runPill(r.status)}</div></a>`).join('') || '<p class="muted">No payroll yet.</p>'}</div>
   <div class="card"><div class="cardhd"><h2>Your tasks ${over ? `<span class="pill bad">${over} overdue</span>` : ''}</h2><a class="arrow" href="#tasks">${icon('arrow')}</a></div>
    <div class="tasklist">${tk.tasks.filter(t => t.mine).slice(0, 5).map(t => `<a class="task ${t.overdue ? 'over' : ''}" href="${t.link}"><div><b>${esc(t.title)}</b><div class="small muted">${t.owner ? 'With ' + esc(t.owner.name) : esc(t.detail || '')}</div></div><span class="go">›</span></a>`).join('') || '<p class="muted">All caught up.</p>'}</div></div></div>`, 'dash');
  countUp($('main'));
  // interactions
  $('#invite').onclick = inviteJoiner;
  $('#refr').onclick = () => vDashLive(true).then(() => toast('Updated'));
  $$('[data-dp]').forEach(b => b.onclick = () => { dashF.partner = b.dataset.dp; vDashLive(true); });
  $$('[data-dm]').forEach(b => b.onclick = () => { dashF.metric = b.dataset.dm; vDashLive(true); });
  $$('[data-dmo]').forEach(b => b.onclick = () => { dashF.months = +b.dataset.dmo; vDashLive(true); });
  $$('[data-dw]').forEach(b => b.onclick = () => { dashF.who = b.dataset.dw; vDashLive(true); });
  $$('[data-dwk]').forEach(b => b.onclick = () => { dashF.work = b.dataset.dwk; vDashLive(true); });
  $$('[data-da]').forEach(b => b.onclick = () => { dashF.appr = b.dataset.da; vDashLive(true); });
  onBars('#attc', i => dashMonth(d.attRate[i]));
  onBars('#wkc', i => { const b = buckets[i]; drawer(`${esc(b.k)} · ${b.list.length} people`, `<input class="dsearch" placeholder="Search…">${b.list.map(p => personRow({ ...p, extra: `<span class="pill" style="${CATPILL[p.category] || ''}">${esc(catName(p.category))}</span>` })).join('')}`, dsearch); });
  $$('[data-k]').forEach(b => b.onclick = () => dashTile(b.dataset.k, { d, tk, act, by, cats, joining }));
  const decide = async (key, action, comment) => {
    const row = $(`[data-row="${key}"]`); row?.classList.add('going');
    try { await api('POST', key[0] === 'l' ? `/api/leave/requests/${key.slice(1)}/decide` : `/api/reimb/${key.slice(1)}/decide`, { action, comment }); toast(action === 'approve' ? 'Approved' : 'Rejected'); setTimeout(() => vDashLive(true), 250); }
    catch (e) { row?.classList.remove('going'); toast(e.message); }
  };
  $$('[data-ok]').forEach(b => b.onclick = () => decide(b.dataset.ok, 'approve'));
  $$('[data-no]').forEach(b => b.onclick = () => modal(`<h2>Reject</h2><label class="f">Reason (shown to the person)<input id="rr" required></label><div class="actions"><button class="btn ghost" data-close>Cancel</button><button class="btn danger" id="ry">Reject</button></div>`,
    (m, close) => m.querySelector('#ry').onclick = () => { const v = m.querySelector('#rr').value.trim(); if (!v) return toast('Give a short reason'); close(); decide(b.dataset.no, 'reject', v); }));
  // live: refresh every minute while the dashboard is open and nothing is being edited
  const born = Date.now(); clearInterval(dashTimer);
  dashTimer = setInterval(() => {
    if (!(location.hash === '' || location.hash.startsWith('#dash')) || PORTAL !== 'admin') { clearInterval(dashTimer); return; }
    const s = Math.round((Date.now() - born) / 1000); if ($('#upd')) $('#upd').textContent = s < 60 ? `updated ${s}s ago` : `updated ${Math.floor(s / 60)} min ago`;
    if (s >= 60 && document.visibilityState === 'visible' && !$('.modal,.drawer') && !document.activeElement?.matches('input,select,textarea')) vDashLive(true);
  }, 5000);
}
function dsearch(body) { const i = body.querySelector('.dsearch'); if (i) i.oninput = () => body.querySelectorAll('.prow').forEach(r => r.hidden = !r.textContent.toLowerCase().includes(i.value.toLowerCase())); }
async function dashMonth(m) {
  const r = await api('GET', `/api/reports/attendance?month=${m.month}${dashF.partner ? '&partner=' + dashF.partner : ''}`);
  const rows = r.rows.slice().sort((a, b) => b.absent - a.absent || b.late - a.late);
  drawer(`${new Date(m.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`, `<div class="grid g3" style="margin-bottom:12px"><div class="mini-k"><b>${m.rate}%</b><span>attendance</span></div><div class="mini-k"><b>${m.late}</b><span>late arrivals</span></div><div class="mini-k"><b>${m.joiners}/${m.leavers}</b><span>joined / left</span></div></div>
   <input class="dsearch" placeholder="Search…">${rows.map(x => `<div class="prow">${avatar(x.name, 'sm')}<div class="t"><b>${esc(x.name)}</b><span>${x.present}/${x.working} days · ${x.late} late · ${x.leave} leave · ${x.hours} h</span></div>${x.absent ? `<span class="pill bad">${x.absent} absent</span>` : '<span class="pill ok">Full</span>'}</div>`).join('')}
   <a class="btn ghost" style="margin-top:12px;width:100%" href="#reports">Open the full attendance report</a>`, dsearch);
}
function dashTile(k, { d, tk, act, by, cats, joining }) {
  if (k === 'head') drawer(`Headcount · ${act.length}`, `<div class="grid g3" style="margin-bottom:12px">${cats.map(([c, n]) => `<div class="mini-k"><b>${n}</b><span>${esc(catName(c))}</span></div>`).join('')}</div><input class="dsearch" placeholder="Search name, department…">
    ${joining.length ? `<div class="sec">Joining (${joining.length})</div>${joining.map(p => personRow({ ...p, extra: '<span class="pill warn">Joining</span>' })).join('')}<div class="sec">On file</div>` : ''}${act.map(p => personRow({ ...p, extra: `<span class="pill" style="${CATPILL[p.category] || ''}">${esc(catName(p.category))}</span>` })).join('')}`, dsearch);
  if (k === 'present') drawer('Today', Object.keys(TODAY_T).filter(t => t !== 'client').map(t => `<div class="sec">${TODAY_T[t][0]} (${by(t).length})</div>${by(t).map(p => personRow({ ...p, extra: `<span class="small muted nowrap">${esc(p.in_time ? p.in_time + (p.place ? ' · ' + p.place : '') : p.on_leave || '')}</span>` })).join('') || '<p class="muted small">None</p>'}`).join(''));
  if (k === 'appr') { $('#apprcard').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#apprcard').classList.add('flash'); setTimeout(() => $('#apprcard')?.classList.remove('flash'), 1200); }
  if (k === 'tasks') { const draw = (body, mine) => { body.innerHTML = `<div class="tabs mini" style="margin-bottom:10px"><button class="${mine ? 'on' : ''}" data-tm="1">For you ${tk.counts.mine}</button><button class="${mine ? '' : 'on'}" data-tm="0">Everything ${tk.counts.tasks}</button></div><div class="tasklist">${tk.tasks.filter(t => !mine || t.mine).map(t => `<a class="task ${t.overdue ? 'over' : ''}" href="${t.link}"><div><b>${esc(t.title)}</b><div class="small muted">${esc(t.detail || '')}${t.owner ? ' · with ' + esc(t.owner.name) : ''}</div></div><span class="go">›</span></a>`).join('') || '<p class="muted">Nothing.</p>'}</div><a class="btn ghost" style="width:100%;margin-top:12px" href="#tasks">Open Pending tasks</a>`;
      body.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => draw(body, b.dataset.tm === '1')); };
    drawer('Pending tasks', '', body => draw(body, true)); }
}
// column chart: [{label, value, tip, hi, vlab}] with y labels top→bottom
function colChart(rows, max, ylab, opts = {}) {
  return `<div class="cols ${opts.click ? 'clickable' : ''}" ${opts.id ? `id="${opts.id}"` : ''}><div class="yax">${ylab.map(y => `<span>${y}</span>`).join('')}</div><div class="plot">${rows.map((r, i) => `<div class="col ${r.hi ? 'hi' : ''}" data-ci="${i}" tabindex="${opts.click ? 0 : -1}" aria-label="${esc(r.label)}: ${esc(r.tip ?? r.value)}"><div class="bk"></div>${r.vlab ? `<span class="vlab">${esc(r.vlab)}</span>` : `<div class="fg grow" style="--h:${Math.max(2, (r.value || 0) / (max || 1) * 100)}%"></div>`}${!r.vlab ? `<span class="tip">${esc(r.tip ?? r.value)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>` : ''}</div>`).join('')}</div>
   <div class="xax">${rows.map(r => `<span title="${esc(r.label)}">${esc(r.label.length > 10 ? r.label.slice(0, 9) + '…' : r.label)}</span>`).join('')}</div></div>`;
}
// click / Enter on a bar → fn(index)
function onBars(sel, fn) { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) return; el.querySelectorAll('[data-ci]').forEach(c => { c.onclick = () => fn(+c.dataset.ci); c.onkeydown = e => { if (e.key === 'Enter') fn(+c.dataset.ci); }; }); }
// side panel (a bottom sheet on phones)
function drawer(title, html, onMount) {
  $$('.drawer').forEach(d => d.remove());
  const d = document.createElement('div'); d.className = 'drawer';
  d.innerHTML = `<div class="dpanel" role="dialog" aria-label="${esc(title)}"><div class="dhead"><h2>${title}</h2><button class="arrow" data-dx aria-label="Close">✕</button></div><div class="dbody">${html}</div></div>`;
  document.body.append(d); requestAnimationFrame(() => d.classList.add('open'));
  const close = () => { d.classList.remove('open'); setTimeout(() => d.remove(), 220); document.removeEventListener('keydown', esc_); };
  const esc_ = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-dx]') || e.target.closest('a[href^="#"]')) close(); });
  onMount && onMount(d.querySelector('.dbody'), close); return d;
}
// numbers count up when a dashboard renders
function countUp(root = document) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('[data-count]').forEach(el => { const to = +el.dataset.count, t0 = performance.now(), dur = 650, fmt = el.dataset.fmt;
    const step = now => { const k = Math.min(1, (now - t0) / dur), v = to * (1 - Math.pow(1 - k, 3)); el.textContent = fmt === 'rs' ? rs(v) : fmt === 'pct' ? Math.round(v) + '%' : Math.round(v).toLocaleString(); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step); });
}
const personRow = p => `<a class="prow" href="#staff-${p.id}" style="color:inherit;text-decoration:none">${avatar(p.name, 'sm', p.photo ? '/api/files/' + p.photo : '')}<div class="t"><b>${esc(p.name)}</b><span>${esc(p.designation || catName(p.category))} · ${esc(p.sub)}</span></div>${p.extra || ''}</a>`;
// half-ring gauge (0..1)
function gauge(f, label, color = 'var(--p)') {
  f = Math.max(0, Math.min(1, f || 0)); const L = Math.PI * 40;
  return `<svg class="gauge" viewBox="0 0 100 56" role="img" aria-label="${esc(label)}"><path d="M10 50a40 40 0 0 1 80 0" fill="none" stroke="var(--p3)" stroke-width="12" stroke-linecap="round"/><path d="M10 50a40 40 0 0 1 80 0" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${f * L} ${L}"/><text x="50" y="52" text-anchor="middle" font-size="11" font-weight="700" fill="var(--mute)">${esc(label)}</text></svg>`;
}

/* ================= staff record card ================= */
function cardHtml(r) {
  const p = r.personal || {}, row = (l, v) => `<tr><th style="width:38%">${l}</th><td>${esc(v || '—')}</td></tr>`;
  const tbl = (cols, rows) => rows.length ? `<div class="scroll"><table><thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${rows.map(x => `<tr>${cols.map(c => `<td>${esc(x[c[0]] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="muted small">None given.</p>';
  const photo = (r.files || []).find(f => f.kind === 'photo');
  return `<div class="slip rcard"><header><div><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(S.firmName || PUB.firmName || 'Audit Firm')}</div><h2 style="margin-top:8px">Staff record card</h2><p class="muted small" style="margin:4px 0 0">${esc(catName(r.category))} · ${esc(r.section || '')} ${r.designation ? '· ' + esc(r.designation) : ''}<br>Staff code: <b>${esc(r.code || 'not yet allotted')}</b> · Joining: ${esc(r.doj || '')}</p></div>
  ${photo ? `<img src="/api/files/${photo.id}" alt="" style="width:96px;height:116px;object-fit:cover;border-radius:6px;border:1px solid var(--line)">` : ''}</header>
  <h3>Personal</h3><table>${row('Name', p.name)}${row("Father's / husband's name", p.father)}${row('Date of birth', p.dob)}${row('Place of birth', p.birth_place)}${row('CNIC', (p.cnic || '') + (p.cnic_expiry ? ' (expires ' + p.cnic_expiry + ')' : ''))}${row('Gender / marital status', [p.gender, p.marital].filter(Boolean).join(' · '))}${row('Nationality', p.nationality)}${r.prof?.icap_crn ? row('ICAP CRN', r.prof.icap_crn) : ''}${r.prof?.acca_no ? row('ACCA registration no.', r.prof.acca_no) : ''}</table>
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

/* ================= org helpers ================= */
const orgOptions = (selPid, selSid, onlyActive = true) => ORG.filter(p => p.active || !onlyActive).map(p => `<optgroup label="${esc(p.name)}">${p.subs.filter(s => s.active || !onlyActive).map(s => `<option value="${p.id}:${s.id}" ${+selPid === p.id && +selSid === s.id ? 'selected' : ''}>${esc(p.name)} › ${esc(s.name)}</option>`).join('')}</optgroup>`).join('');
const orgLabel = (pid, sid) => { const p = ORG.find(x => x.id === +pid), s = p?.subs.find(x => x.id === +sid); return p && s ? `${p.name} › ${s.name}` : ''; };
async function loadOrg() { try { ORG = await api('GET', '/api/org'); } catch { ORG = []; } }

/* ================= maps (Leaflet, loaded on demand) ================= */
let leafletP = null;
function leaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletP) leafletP = new Promise((ok, no) => {
    const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.append(c);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = () => ok(window.L); s.onerror = no; document.head.append(s);
    setTimeout(() => no(new Error('map timeout')), 8000);
  });
  return leafletP;
}
async function drawMap(el, places, me, extra = []) {
  if (!el) return null;
  try {
    const L = await leaflet();
    el.innerHTML = '';
    const m = L.map(el, { scrollWheelZoom: false });
    addTiles(L, m);
    const pts = [];
    for (const p of places) { L.circle([p.lat, p.lng], { radius: p.radius_m, color: p.kind === 'office' ? '#4F2D7F' : '#7B5DA8', weight: 2, fillOpacity: .12 }).addTo(m).bindTooltip(p.name); L.circleMarker([p.lat, p.lng], { radius: 5, color: '#4F2D7F', fillOpacity: 1 }).addTo(m); pts.push([p.lat, p.lng]); }
    for (const x of extra) { L.circleMarker([x.lat, x.lng], { radius: 6, color: x.late ? '#a15c00' : '#1f7a4d', fillOpacity: .9 }).addTo(m).bindTooltip(x.label); pts.push([x.lat, x.lng]); }
    if (me) { L.circleMarker([me.lat, me.lng], { radius: 8, color: '#b42318', fillColor: '#ff6b5b', fillOpacity: 1 }).addTo(m).bindTooltip('You are here', { permanent: true, direction: 'top' }); pts.push([me.lat, me.lng]); }
    if (pts.length) m.fitBounds(pts, { padding: [30, 30], maxZoom: 15 }); else m.setView([24.8607, 67.0011], 11);
    return m;
  } catch { el.innerHTML = '<p class="muted small" style="padding:12px">Map could not load (no internet for map tiles). Attendance still works.</p>'; return null; }
}
const distM = (a, b, c, d) => { const R = 6371000, t = x => x * Math.PI / 180, h = Math.sin(t(c - a) / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(t(d - b) / 2) ** 2; return Math.round(2 * R * Math.asin(Math.sqrt(h))); };
const km = d => d >= 1000 ? (d / 1000).toFixed(1) + ' km' : d + ' m';
function locate() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('This device cannot share its location.'));
    navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      e => no(new Error(e.code === 1 ? 'Location permission was refused. Allow location for this app in your phone settings, then try again.' : e.code === 3 ? 'Finding your location took too long. Move near a window or outdoors and try again.' : 'Your location could not be found. Turn on GPS and try again.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}
function parseMapLink(s) {
  s = decodeURIComponent(String(s || ''));
  const m = s.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/[?&](?:q|query|ll|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/);
  return m ? { lat: +m[1], lng: +m[2] } : null;
}

/* ================= my attendance (employee app) ================= */
// Map tiles: OpenStreetMap (needs the site's origin as Referer, per its usage policy); if its tiles are refused, switch to CARTO's light map.
function addTiles(L, map) {
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin', attribution: '© OpenStreetMap contributors' }).addTo(map);
  let bad = 0, swapped = false;
  osm.on('tileerror', () => { if (++bad < 3 || swapped) return; swapped = true; map.removeLayer(osm);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxZoom: 20, subdomains: 'abcd', attribution: '© OpenStreetMap contributors © CARTO' }).addTo(map); });
}
async function vMyAttend() {
  loading('attend');
  const me = await api('GET', '/api/attendance/me');
  const t = me.today;
  const state = me.on_leave && !t ? 'leave' : !t ? 'in' : !t.out_time ? 'out' : 'done';
  shell(`<div class="head"><div><h1>Attendance</h1><p class="muted">${new Date(me.now.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} · office starts ${esc(me.rules.start_time)} (grace ${me.rules.grace_min} min)</p></div></div>
  <div class="grid g2"><div class="card att-card">
    ${state === 'leave' ? `<p class="pill ok">On ${esc(me.on_leave)} today</p><p class="muted">No need to mark attendance.</p>` : ''}
    ${t ? `<div class="att-times"><div><span class="muted small">Checked in</span><b>${esc(t.in_time || '—')}</b><span class="small">${esc(t.in_place || '')}${t.in_dist != null ? ' · ' + km(t.in_dist) : ''}</span>${t.late ? '<span class="pill warn">Late</span>' : ''}</div>
      <div><span class="muted small">Checked out</span><b>${esc(t.out_time || '—')}</b><span class="small">${esc(t.out_place || '')}${t.out_dist != null ? ' · ' + km(t.out_dist) : ''}</span></div></div>` : ''}
    ${state === 'in' || state === 'out' ? `<button class="btn att-btn" id="mark">${state === 'in' ? 'Check in' : 'Check out'}</button><p class="small muted" id="locmsg" style="text-align:center">Uses your phone's GPS. You must be within ${km(me.allowed[0]?.radius_m || 1000)} of the office or a client you are deployed to.</p>` : ''}
    ${state === 'done' ? '<p class="pill ok" style="margin-top:12px">Done for today</p>' : ''}
    <div class="sec">Where you can mark today</div>${me.allowed.map(a => `<div class="row" data-place="${a.id}"><div><b>${esc(a.name)}</b><div class="files">${esc(a.why)} · ${esc(a.address || '')}</div></div><span class="pill grey dist">${km(a.radius_m)} radius</span></div>`).join('') || '<p class="muted">No place is set up yet. Tell HR.</p>'}
  </div><div class="card" style="padding:0;overflow:hidden"><div id="map" class="map"></div></div></div>
  <div class="card"><div class="head" style="margin:0 0 8px"><h2>This month</h2><button class="btn sm ghost" id="corr">Forgot to mark? Ask for a correction</button></div><div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>In</th><th>Out</th><th>Place</th><th></th></tr></thead><tbody>
  ${me.history.map(h => `<tr><td class="nowrap">${new Date(h.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</td><td>${esc(h.in_time || '—')}</td><td>${esc(h.out_time || '—')}</td><td class="small">${esc(h.in_place || '')}</td><td>${h.late ? '<span class="pill warn">Late</span>' : ''}${h.source === 'manual' ? ' <span class="pill grey">Corrected</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nothing yet this month.</td></tr>'}</tbody></table></div>
  ${me.requests.length ? `<div class="sec">Correction requests</div>${me.requests.map(r => `<div class="row"><span>${esc(r.date)} · ${esc(r.in_time)}–${esc(r.out_time || '')} · ${esc(r.reason)}</span>${pill(r.status)}</div>`).join('')}` : ''}</div>`, 'attend');
  drawMap($('#map'), me.allowed, null);
  if ($('#mark')) $('#mark').onclick = async () => {
    const b = $('#mark'), msg = $('#locmsg'); b.disabled = true; b.textContent = 'Finding your location…';
    try {
      const pos = await locate();
      $$('[data-place]').forEach(row => { const a = me.allowed.find(x => x.id === +row.dataset.place); const d = distM(pos.lat, pos.lng, a.lat, a.lng); const s = row.querySelector('.dist'); s.textContent = `${km(d)} away`; s.className = 'pill dist ' + (d <= a.radius_m ? 'ok' : 'bad'); });
      drawMap($('#map'), me.allowed, pos);
      b.textContent = 'Saving…';
      const j = await api('POST', '/api/attendance/mark', { type: state, ...pos });
      toast(`${state === 'in' ? 'Checked in' : 'Checked out'} at ${j.time} — ${j.place} (${km(j.distance)})${j.late ? ' · marked late' : ''}`);
      vMyAttend();
    } catch (e) { msg.textContent = e.message; msg.className = 'err'; msg.style.textAlign = 'center'; b.disabled = false; b.textContent = state === 'in' ? 'Try check in again' : 'Try check out again'; }
  };
  $('#corr').onclick = () => modal(`<h2>Attendance correction</h2><p class="small muted">For a day you were working but could not mark (no signal, phone off, forgot). Your manager or HR approves it.</p>
    <form id="cf" class="grid"><label class="f">Date<input type="date" name="date" max="${me.now.date}" value="${me.now.date}" required></label>
    <div class="grid g2"><label class="f">Arrived at<input type="time" name="in_time" value="09:00" required></label><label class="f">Left at<input type="time" name="out_time"></label></div>
    <label class="f">Where were you?<select name="location_id">${me.allowed.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}<option value="">Somewhere else</option></select></label>
    <label class="f">Reason<textarea name="reason" rows="2" required></textarea></label><p class="err" id="ce"></p>
    <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Send request</button></div></form>`,
    (m, close) => m.querySelector('#cf').onsubmit = async e => { e.preventDefault(); try { await api('POST', '/api/attendance/requests', Object.fromEntries(new FormData(e.target))); close(); toast('Correction sent'); vMyAttend(); } catch (er) { m.querySelector('#ce').textContent = er.message; } });
}

/* ================= attendance (HR and managers) ================= */
let attTab = 'day', attDate = null, attMonth = null;
async function vAttendHR() {
  const navKey = PORTAL === 'admin' ? 'attendance' : 'teamatt';
  loading(navKey);
  attDate = attDate || today(); attMonth = attMonth || today().slice(0, 7);
  const tabs = [['day', 'Daily'], ['month', 'Monthly summary'], ['corr', 'Corrections']];
  let body = '', after = () => {};
  if (attTab === 'day') {
    const [d, locs] = await Promise.all([api('GET', '/api/attendance/day?date=' + attDate), api('GET', '/api/locations')]);
    const S2 = d.summary;
    body = `<div class="card" style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;padding:14px"><label class="f">Date<input type="date" id="ad" value="${attDate}" max="${today()}"></label>${!d.working ? '<span class="pill grey">Weekend or holiday</span>' : ''}</div>
     <div class="grid g4"><div class="card kpi"><b>${S2.present}</b><span class="muted small">Present of ${S2.total}</span></div><div class="card kpi"><b>${S2.late}</b><span class="muted small">Late</span></div><div class="card kpi"><b>${S2.leave}</b><span class="muted small">On leave</span></div><div class="card kpi"><b>${S2.not_marked}</b><span class="muted small">Not marked</span></div></div>
     <div class="grid g2" style="margin-top:14px"><div class="card scroll"><table class="stack"><thead><tr><th>Staff</th><th>Status</th><th>In</th><th>Out</th><th>Place</th></tr></thead><tbody>
     ${d.rows.map(r => `<tr class="click" data-go="#attstaff-${r.staff_id}_${attDate.slice(0, 7)}"><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.section || '')}${r.deployed ? ' · at ' + esc(r.deployed) : ''}</div></td><td>${pill(r.status === 'Present' ? 'Approved' : r.status === 'Late' ? 'Pending' : r.status === 'Not marked' ? 'Rejected' : 'Cancelled').replace(/>[^<]+</, '>' + esc(r.status) + '<')}${r.leave ? `<div class="small muted">${esc(r.leave)}</div>` : ''}</td>
     <td>${esc(r.in_time || '—')}</td><td>${esc(r.out_time || '—')}</td><td class="small">${esc(r.in_place || '')}${r.in_dist != null ? ` <span class="muted">${km(r.in_dist)}</span>` : ''}${r.source === 'manual' ? ' <span class="pill grey">Corrected</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No staff.</td></tr>'}</tbody></table></div>
     <div class="card" style="padding:0;overflow:hidden"><div id="map" class="map tall"></div></div></div>`;
    after = () => {
      $('#ad').onchange = e => { attDate = e.target.value; vAttendHR(); };
      drawMap($('#map'), locs.filter(l => l.active).map(l => ({ ...l, name: l.client_name ? `${l.client_name} — ${l.name}` : l.name })), null, d.rows.filter(r => r.in_lat).map(r => ({ lat: r.in_lat, lng: r.in_lng, late: r.late, label: `${r.name} ${r.in_time}` })));
    };
  } else if (attTab === 'month') {
    const m = await api('GET', '/api/attendance/month?month=' + attMonth);
    body = `<div class="card" style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;padding:14px"><label class="f">Month<input type="month" id="am" value="${attMonth}"></label><span style="flex:1"></span>${adminUI() ? `<button class="btn" id="topay">Use absences in ${esc(attMonth)} payroll</button>` : ''}</div>
     <div class="card scroll"><table class="stack"><thead><tr><th>Staff</th><th class="num">Working days</th><th class="num">Present</th><th class="num">Late</th><th class="num">On leave</th><th class="num">Absent</th><th class="num">Corrected</th></tr></thead><tbody>
     ${m.rows.map(r => `<tr class="click" data-go="#attstaff-${r.staff_id}_${attMonth}"><td><b>${esc(r.name)}</b> <span class="small muted code">${esc(r.code || '')}</span><div class="small muted">${esc(r.section || '')}</div></td><td class="num">${r.working_days}</td><td class="num">${r.present}</td><td class="num">${r.late || '—'}</td><td class="num">${r.leave || '—'}</td>
     <td class="num">${r.absent ? `<b style="color:var(--bad)">${r.absent}</b><div class="small muted">${r.absent_dates.map(x => x.slice(8)).join(', ')}</div>` : '—'}</td><td class="num">${r.manual || '—'}</td></tr>`).join('')}</tbody></table>
     <p class="small muted">Counts working days up to today. Absent = a working day with no attendance and no approved leave. ${adminUI() ? 'The button copies each person\'s absent days into that month\'s payroll (days without pay).' : ''}</p></div>`;
    after = () => {
      $('#am').onchange = e => { attMonth = e.target.value; vAttendHR(); };
      if ($('#topay')) $('#topay').onclick = () => ask(`Copy absent days for ${attMonth} into payroll? They are deducted as days without pay when the payroll is worked out.`, async () => { const j = await api('POST', `/api/attendance/month/${attMonth}/to-payroll`); toast(`${j.staff_with_absence} staff with absences sent to payroll`); }, 'Copy to payroll');
    };
  } else {
    const rows = await api('GET', '/api/attendance/requests');
    body = `<div class="card scroll"><table class="stack"><thead><tr><th>Staff</th><th>Date</th><th>Times</th><th>Place</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>
     ${rows.map(r => `<tr><td><b>${esc(r.staff_name)}</b></td><td class="nowrap">${esc(r.date)}</td><td>${esc(r.in_time)}–${esc(r.out_time || '')}</td><td class="small">${esc(r.place || 'Elsewhere')}</td><td class="small">${esc(r.reason)}</td><td>${pill(r.status)}</td>
     <td class="nowrap">${r.status === 'Pending' && r.staff_id !== ME.staff_id ? `<button class="btn sm okb" data-ok="${r.id}">Approve</button> <button class="btn sm ghost" data-no="${r.id}">Reject</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No correction requests.</td></tr>'}</tbody></table></div>`;
    after = () => bindDecide('/api/attendance/requests', vAttendHR);
  }
  shell(`<div class="head"><h1>${PORTAL === 'admin' ? 'Attendance' : 'Team attendance'}</h1></div><div class="tabs" style="margin-bottom:14px;max-width:560px">${tabs.map(([k, t]) => `<button class="${attTab === k ? 'on' : ''}" data-at="${k}">${t}</button>`).join('')}</div>${body}`, navKey);
  $$('[data-at]').forEach(b => b.onclick = () => { attTab = b.dataset.at; vAttendHR(); });
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  after();
}
async function vAttStaff(arg) {
  const [sid, month] = String(arg).split('_');
  loading(PORTAL === 'admin' ? 'attendance' : 'teamatt');
  const [rows, st] = await Promise.all([api('GET', `/api/attendance/staff/${sid}?month=${month}`), api('GET', '/api/staff/' + sid)]);
  shell(`<div class="head"><div><p class="muted small"><a href="#${PORTAL === 'admin' ? 'attendance' : 'teamatt'}">Attendance</a> › ${esc(month)}</p><h1>${esc(st.personal?.name)}</h1><p class="small muted" style="margin:4px 0 0">${esc(st.section || '')}</p></div></div>
  <div class="grid g2"><div class="card scroll"><table class="stack"><thead><tr><th>Date</th><th>In</th><th>Out</th><th>Place (distance, GPS accuracy)</th></tr></thead><tbody>
  ${rows.map(h => `<tr><td class="nowrap">${new Date(h.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</td><td>${esc(h.in_time || '—')} ${h.late ? '<span class="pill warn">Late</span>' : ''}</td><td>${esc(h.out_time || '—')}</td><td class="small">${esc(h.in_place || '—')}${h.in_dist != null ? ` · ${km(h.in_dist)}` : ''}${h.in_acc ? ` · ±${Math.round(h.in_acc)} m` : ''}${h.source === 'manual' ? ' <span class="pill grey">Corrected</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No attendance this month.</td></tr>'}</tbody></table></div>
  <div class="card" style="padding:0;overflow:hidden"><div id="map" class="map tall"></div></div></div>`, PORTAL === 'admin' ? 'attendance' : 'teamatt');
  drawMap($('#map'), [], null, rows.filter(r => r.in_lat).map(r => ({ lat: r.in_lat, lng: r.in_lng, late: r.late, label: `${r.date} ${r.in_time}` })));
}

/* ================= clients, sites & deployments ================= */
let depFilter = 'current';
// location fields shared by the site form and the new-client form: address search, Google Maps link, current location or map click
function siteFieldsHtml(s) {
  return `<label class="f">Address<span style="display:flex;gap:6px"><input name="address" value="${esc(s.address || '')}" placeholder="Street, area, city" style="flex:1"><button type="button" class="btn ghost sm" data-geo>Find on map</button></span></label>
   <label class="f">Or paste a Google Maps link / "lat, lng"<input data-ml placeholder="https://www.google.com/maps/place/…/@24.84,67.02,17z"></label>
   <div class="grid g3"><label class="f">Latitude<input name="lat" value="${s.lat ?? ''}" inputmode="decimal"></label><label class="f">Longitude<input name="lng" value="${s.lng ?? ''}" inputmode="decimal"></label><label class="f">Check-in radius (m)<input type="number" name="radius_m" min="50" max="20000" value="${s.radius_m || S.attendance?.default_radius || 1000}"></label></div>
   <div><button type="button" class="btn ghost sm" data-here>Use my current location</button> <span class="small muted" data-hm>Standing at the place? Press this for the most exact point.</span></div>
   <div data-pm class="map" style="height:220px"></div><p class="small muted" style="margin:0">Click the map to move the point. Staff deployed here can check in within the radius.</p>`;
}
function wireSiteFields(m, f) {
  let map = null, mk = null, circ = null; const hm = m.querySelector('[data-hm]');
  const show = async () => { const lat = +f.lat.value, lng = +f.lng.value; if (!lat || !lng) return; try { const L = await leaflet(); if (!map) { map = L.map(m.querySelector('[data-pm]')); addTiles(L, map); map.on('click', e => { f.lat.value = e.latlng.lat.toFixed(6); f.lng.value = e.latlng.lng.toFixed(6); show(); }); }
    if (mk) mk.remove(); if (circ) circ.remove(); mk = L.marker([lat, lng]).addTo(map); circ = L.circle([lat, lng], { radius: +f.radius_m.value || 1000, color: '#4F2D7F', fillOpacity: .1 }).addTo(map); map.fitBounds(circ.getBounds()); } catch { m.querySelector('[data-pm]').innerHTML = '<p class="muted small" style="padding:10px">Map unavailable; enter the coordinates.</p>'; } };
  const geocode = async () => { const a = f.address.value.trim(); if (!a) return false; hm.textContent = 'Searching the address…';
    try { const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(a)).then(x => x.json());
      if (!r[0]) { hm.textContent = 'Address not found on the map. Paste a Google Maps link or click the map instead.'; return false; }
      f.lat.value = (+r[0].lat).toFixed(6); f.lng.value = (+r[0].lon).toFixed(6); hm.textContent = 'Found. Check the pin and drag the map point if needed.'; show(); return true; } catch { hm.textContent = 'Address search unavailable. Paste a Google Maps link instead.'; return false; } };
  show(); f.lat.onchange = f.lng.onchange = f.radius_m.onchange = show;
  m.querySelector('[data-geo]').onclick = geocode;
  let mlT = null;
  m.querySelector('[data-ml]').oninput = e => { const v = e.target.value.trim(), p = parseMapLink(v); clearTimeout(mlT);
    if (p) { f.lat.value = p.lat; f.lng.value = p.lng; hm.textContent = 'Point taken from the link.'; show(); return; }
    if (/^https?:\/\//.test(v)) mlT = setTimeout(async () => { hm.textContent = 'Reading the link…';
      try { const r = await api('GET', '/api/geo/resolve?url=' + encodeURIComponent(v)); f.lat.value = r.lat; f.lng.value = r.lng; hm.textContent = 'Found the point from the link. Check the pin.'; show(); } catch (er) { hm.textContent = er.message; } }, 500); };
  m.querySelector('[data-here]').onclick = async () => { hm.textContent = 'Locating…'; try { const p = await locate(); f.lat.value = p.lat.toFixed(6); f.lng.value = p.lng.toFixed(6); hm.textContent = `Got it (accurate to ±${Math.round(p.accuracy)} m).`; show(); } catch (e) { hm.textContent = e.message; } };
  return { geocode };
}
function siteForm(site, clients, after) {
  const s = site || { kind: clients ? 'client' : 'office', radius_m: S.attendance?.default_radius || 1000 };
  modal(`<h2>${s.id ? 'Edit' : 'New'} ${s.kind === 'office' ? 'office location' : 'client site'}</h2><form id="sf" class="grid">
   ${s.kind === 'client' ? `<label class="f">Client<select name="client_id" required>${clients.map(c => `<option value="${c.id}" ${+s.client_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
   <label class="f">Name<input name="name" required value="${esc(s.name || '')}" placeholder="${s.kind === 'office' ? 'Head Office' : 'Factory, head office…'}"></label>
   ${siteFieldsHtml(s)}
   ${s.id ? `<label class="chk"><input type="checkbox" name="active" ${s.active !== false ? 'checked' : ''}>In use</label>` : ''}<p class="err" id="se"></p>
   <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`, async (m, close) => {
    const f = m.querySelector('#sf'), w = wireSiteFields(m, f);
    f.onsubmit = async e => { e.preventDefault(); if (!(+f.lat.value && +f.lng.value) && !(await w.geocode())) { m.querySelector('#se').textContent = 'Set the location: find the address, paste a Google Maps link, use your current location or click the map.'; return; }
      const d = Object.fromEntries(new FormData(f)); d.kind = s.kind; d.id = s.id; if (s.id) d.active = !!f.active?.checked;
      try { await api('POST', '/api/locations', d); close(); toast('Saved'); after(); } catch (er) { m.querySelector('#se').textContent = er.message; } };
  });
}
async function vClients() {
  loading('clients');
  const [clients, deps, staff] = await Promise.all([api('GET', '/api/clients'), api('GET', '/api/deployments'), api('GET', '/api/staff')]);
  const now = today(), list = deps.filter(d => depFilter === 'all' || d.to_date >= now);
  const active = staff.filter(s => ['In progress', 'Completed'].includes(s.status));
  shell(`<div class="head"><div><h1>Clients & teams</h1><p class="muted">Client sites are where deployed staff can mark attendance (within each site's radius).</p></div><div class="acts"><button class="btn ghost" id="nc">+ Client</button><button class="btn" id="dep">Deploy a team</button></div></div>
  <div class="grid g3">${clients.map(c => `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><h3>${esc(c.name)}</h3><button class="btn sm ghost" data-ce="${c.id}">Edit</button></div>
   <p class="small muted" style="margin:4px 0 8px">${esc(c.industry || '')}${c.partner_name ? ' · Partner: ' + esc(c.partner_name) : ''}${c.active ? '' : ' · inactive'}</p>
   ${c.sites.map(s => `<div class="row" style="padding:8px 0"><div><b class="small">${esc(s.name)}</b><div class="files">${esc(s.address || '')} · ${km(s.radius_m)} radius · <a href="https://www.google.com/maps?q=${s.lat},${s.lng}" target="_blank" rel="noopener">map</a></div></div><button class="btn sm ghost" data-se="${s.id}">Edit</button></div>`).join('') || '<p class="small" style="color:var(--warn)">No site yet: staff cannot mark attendance here.</p>'}
   <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><span class="pill">${c.deployed_today} deployed today</span><button class="btn sm ghost" data-sa="${c.id}">+ Site</button></div></div>`).join('') || '<div class="card muted">No clients yet. Add one to deploy teams.</div>'}</div>
  <div class="card scroll" style="margin-top:14px"><div class="head" style="margin:0 0 8px"><h2>Deployments</h2><div class="tabs"><button class="${depFilter === 'current' ? 'on' : ''}" data-df="current">Current & upcoming</button><button class="${depFilter === 'all' ? 'on' : ''}" data-df="all">All</button></div></div>
  <table class="stack"><thead><tr><th>Client</th><th>Staff</th><th>Engagement</th><th>Role</th><th>From</th><th>To</th><th></th></tr></thead><tbody>
  ${list.map(d => `<tr><td><b>${esc(d.client_name)}</b><div class="small muted">${esc(d.site_name || '')}</div></td><td>${esc(d.staff_name)} <span class="small muted code">${esc(d.code || '')}</span></td><td class="small">${esc(d.engagement || '')}</td><td class="small">${esc(d.role || '')}</td><td class="nowrap">${esc(d.from_date)}</td><td class="nowrap">${esc(d.to_date)}</td><td><button class="btn sm ghost" data-dd="${d.id}">Remove</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">No deployments.</td></tr>'}</tbody></table></div>`, 'clients');
  const clientForm = c => modal(`<h2>${c ? 'Edit' : 'New'} client</h2><form id="cf" class="grid"><label class="f">Client name<input name="name" required value="${esc(c?.name || '')}"></label>
   <div class="grid g2"><label class="f">Industry<input name="industry" value="${esc(c?.industry || '')}"></label><label class="f">Engagement partner<select name="partner_id"><option value="">—</option>${ORG.map(p => `<option value="${p.id}" ${c?.partner_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
   <label class="f">Client contact<input name="contact_name" value="${esc(c?.contact_name || '')}"></label><label class="f">Contact phone<input name="contact_phone" value="${esc(c?.contact_phone || '')}"></label></div>
   ${c ? `<label class="chk"><input type="checkbox" name="active" ${c.active ? 'checked' : ''}>Active client</label><p class="small muted" style="margin:0">Add or change locations with “+ Site” / “Edit” on the client card.</p>`
     : `<div class="sec">Location for attendance <span class="muted">— where staff deployed to this client check in</span></div><label class="f">Site name<input name="site_name" value="Client office" placeholder="Head office, factory…"></label>${siteFieldsHtml({})}`}
   <p class="err" id="ce"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
    (m, close) => { const f = m.querySelector('#cf'), w = c ? null : wireSiteFields(m, f);
      f.onsubmit = async e => { e.preventDefault(); const err = m.querySelector('#ce');
        if (!c && !(+f.lat.value && +f.lng.value) && !(await w.geocode())) { err.textContent = 'Set the client location: find the address, paste a Google Maps link, use your current location or click the map.'; return; }
        const d = { name: f.name.value, industry: f.industry.value, partner_id: f.partner_id.value, contact_name: f.contact_name.value, contact_phone: f.contact_phone.value, id: c?.id }; if (c) d.active = !!f.active.checked;
        try { const j = await api('POST', '/api/clients', d);
          if (!c) await api('POST', '/api/locations', { kind: 'client', client_id: j.id, name: f.site_name.value.trim() || 'Client office', address: f.address.value, lat: f.lat.value, lng: f.lng.value, radius_m: f.radius_m.value });
          close(); toast(c ? 'Saved' : 'Client and location saved'); vClients(); } catch (er) { err.textContent = er.message; } }; });
  $('#nc').onclick = () => clientForm(null);
  $$('[data-ce]').forEach(b => b.onclick = () => clientForm(clients.find(c => c.id === +b.dataset.ce)));
  $$('[data-se]').forEach(b => b.onclick = () => siteForm(clients.flatMap(c => c.sites).find(s => s.id === +b.dataset.se), clients, vClients));
  $$('[data-sa]').forEach(b => b.onclick = () => siteForm({ kind: 'client', client_id: +b.dataset.sa, radius_m: S.attendance?.default_radius || 1000 }, clients, vClients));
  $$('[data-df]').forEach(b => b.onclick = () => { depFilter = b.dataset.df; vClients(); });
  $$('[data-dd]').forEach(b => b.onclick = () => ask('Remove this deployment?', async () => { await api('DELETE', '/api/deployments/' + b.dataset.dd); vClients(); }, 'Remove'));
  $('#dep').onclick = () => modal(`<h2>Deploy a team</h2><form id="df" class="grid"><label class="f">Client<select name="client_id" id="dc" required><option value="">Select…</option>${clients.filter(c => c.active).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
   <label class="f">Site<select name="location_id" id="dl"></select></label><label class="f">Engagement<input name="engagement" placeholder="Statutory audit FY2026"></label>
   <div class="grid g3"><label class="f">From<input type="date" name="from_date" value="${now}" required></label><label class="f">To<input type="date" name="to_date" required></label><label class="f">Role<select name="role"><option>Team member</option><option>Team lead</option><option>Manager</option></select></label></div>
   <div class="sec" style="margin:4px 0 0">Team</div><div class="team-pick">${ORG.map(p => { const ppl = active.filter(s => +s.partner_id === p.id); return ppl.length ? `<div class="small muted" style="margin-top:6px">${esc(p.name)}</div>${ppl.map(s => `<label class="chk"><input type="checkbox" name="staff" value="${s.id}">${esc(s.personal?.name)} <span class="muted small">${esc((s.section || '').split('› ')[1] || '')} · ${esc(s.designation || '')}</span></label>`).join('')}` : ''; }).join('')}
   ${active.filter(s => !ORG.some(p => p.id === +s.partner_id)).map(s => `<label class="chk"><input type="checkbox" name="staff" value="${s.id}">${esc(s.personal?.name)}</label>`).join('')}</div>
   <p class="err" id="de"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Deploy</button></div></form>`, (m, close) => {
    const dc = m.querySelector('#dc'), dl = m.querySelector('#dl');
    dc.onchange = () => { const c = clients.find(x => x.id === +dc.value); dl.innerHTML = (c?.sites || []).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('') || '<option value="">No site — add one first</option>'; };
    m.querySelector('#df').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target), d = Object.fromEntries(f); d.staff_ids = f.getAll('staff');
      if (!d.staff_ids.length) { m.querySelector('#de').textContent = 'Tick at least one person.'; return; }
      try { await api('POST', '/api/deployments', d); close(); toast('Team deployed'); vClients(); } catch (er) { m.querySelector('#de').textContent = er.message; } };
  });
}

/* ================= onboarding approvals (HR Manager) ================= */
let onbTab = 'Submitted';
async function vOnboardQueue() {
  loading('onboard');
  const rows = await api('GET', '/api/onboarding/queue');
  const tabs = [['Submitted', 'Waiting for approval'], ['Draft', 'Still filling in'], ['Rejected', 'Rejected']];
  const list = rows.filter(r => r.status === onbTab);
  shell(`<div class="head"><div><h1>Onboarding approvals</h1><p class="muted">New joiners register themselves, fill the full form and submit it. ${canApprove() ? 'Approving issues the GT staff code.' : 'Only the HR Manager can approve.'}</p></div><div class="acts"><button class="btn ghost" id="invite">Invite joiner</button></div></div>
  <div class="tabs" style="margin-bottom:14px;max-width:620px">${tabs.map(([k, t]) => `<button class="${onbTab === k ? 'on' : ''}" data-ot="${k}">${t} (${rows.filter(r => r.status === k).length})</button>`).join('')}</div>
  <div class="card scroll"><table class="stack"><thead><tr><th>Joiner</th><th>Type</th><th>Registration no.</th><th>${onbTab === 'Submitted' ? 'Submitted' : 'Last update'}</th><th class="num">Documents</th><th></th></tr></thead><tbody>
  ${list.map(r => `<tr class="click" data-go="#review-${r.id}"><td><b>${esc(r.name || 'Unnamed')}</b><div class="small muted">${esc(r.email || '')}</div>${r.review?.action === 'return' && r.status === 'Draft' ? `<div class="small" style="color:var(--warn)">Returned: ${esc(r.review.comment)}</div>` : ''}</td>
  <td><span class="pill">${esc(catName(r.category))}</span></td><td class="small">${esc(r.prof.icap_crn || r.prof.acca_no || '—')}</td><td class="nowrap small">${fmtT(r.submitted_at || r.updated_at)}</td><td class="num">${r.files}</td><td class="right"><span class="small muted">${onbTab === 'Submitted' ? 'Review ›' : 'Open ›'}</span></td></tr>`).join('') || `<tr><td colspan="6" class="muted">Nothing here.</td></tr>`}</tbody></table></div>`, 'onboard');
  $$('[data-ot]').forEach(b => b.onclick = () => { onbTab = b.dataset.ot; vOnboardQueue(); });
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  $('#invite').onclick = inviteJoiner;
}
async function vReview(id) {
  loading('onboard');
  const [r, users] = await Promise.all([api('GET', '/api/staff/' + id), api('GET', '/api/users')]);
  fillDefaults(r);
  const pp = r.personal || {}; const cl = checklist(r).filter(([t]) => !/Staff code|Policies|Official email|Contract terms|Main database entry/.test(t))
    .concat([['Personal, contact & next of kin details', !!(pp.name && pp.father && pp.dob && /^\d{5}-\d{7}-\d$/.test(pp.cnic || '') && pp.mobile && pp.address && r.nok?.name && r.nok?.mobile)], ['References given', (r.references || []).some(x => x.name)], ['Declaration signed', !!(r.decl?.truth && r.decl?.evc && r.decl?.sign)]]);
  const docs = docsFor(r.category), fileLinks = k => r.files.filter(f => f.kind === k).map(f => `<a href="/api/files/${f.id}" target="_blank" rel="noopener">${esc(f.name)}</a>`).join(', ');
  const t = CATS[r.category];
  shell(`<div class="head"><div><p class="muted small"><a href="#onboard">Onboarding approvals</a> › Review</p><h1>${esc(r.personal?.name || 'Unnamed')}</h1><p class="muted small" style="margin:4px 0 0">${esc(catName(r.category))}${t?.reg ? ' · ' + esc(t.regLabel) + ': <b>' + esc(r.prof?.[t.reg] || 'missing') + '</b>' : ''} · ${pill(r.status)}</p></div>
  <div class="acts"><a class="btn ghost" href="#card-${r.id}">Full record card</a>${r.status !== 'Submitted' ? `<a class="btn ghost" href="#edit-${r.id}">Open file</a>` : ''}</div></div>
  ${r.review ? `<div class="note" style="margin-bottom:14px">${r.review.action === 'approve' ? 'Approved' : r.review.action === 'return' ? 'Returned for changes' : 'Rejected'} by ${esc(r.review.by)} on ${fmtT(r.review.at)}${r.review.comment ? ': ' + esc(r.review.comment) : ''}</div>` : ''}
  <div class="grid g2"><div>
   <div class="card"><h2>Form check</h2>${cl.map(([x, d]) => `<div class="small" style="padding:4px 0">${d ? '✓' : '<b style="color:var(--bad)">✗</b>'} <span class="${d ? '' : 'muted'}">${esc(x)}</span></div>`).join('')}</div>
   <div class="card"><h2>Documents</h2><dl>${Object.entries(docs).map(([k, x]) => `<dt>${esc(x)}</dt><dd class="small">${fileLinks(k) || '<span style="color:var(--bad)">not uploaded</span>'}</dd>`).join('')}</dl></div>
   <div class="card" style="max-height:640px;overflow:auto">${cardHtml(r).replace('class="slip rcard"', 'class="rcard"')}</div></div>
  <div>${r.status === 'Submitted' && canApprove() ? `<form id="apf" class="card grid"><h2>Approve</h2><p class="small muted" style="margin:0">On approval the GT code is generated from the joining date and ${esc((r.personal?.name || '').split(' ')[0])}'s login becomes an employee login.</p>
    <label class="f">Partner group › sub-section *<select name="org" required><option value="">Select…</option>${orgOptions(r.partner_id, r.subsection_id)}</select></label>
    <div class="grid g2"><label class="f">Joining date *<input type="date" name="doj" required value="${esc(r.doj || today())}"></label><label class="f">Designation<input name="designation" value="${esc(r.designation || (r.category === 'employee' ? '' : catName(r.category)))}"></label></div>
    <label class="f">Reporting manager<select name="manager_id"><option value="">—</option>${users.filter(u => ['manager', 'hrmanager', 'hr', 'admin'].includes(u.role) && u.active).map(u => `<option value="${u.id}" ${+r.manager_id === u.id ? 'selected' : ''}>${esc(u.name)} · ${ROLES[u.role]}</option>`).join('')}</select></label>
    <label class="f">Note (optional)<input name="comment"></label><p class="err" id="ape"></p>
    <div class="actions"><span class="small muted">Next code: ${esc(S.prefix)}-YYMM-NNN</span><button class="btn okb">Approve & issue GT code</button></div></form>
   <form id="rtf" class="card grid"><h2>Return or reject</h2><label class="f">Comment to the joiner *<textarea name="comment" rows="3" placeholder="e.g. Please upload your Intermediate certificate and fix your CNIC expiry date."></textarea></label><p class="err" id="rte"></p>
    <div class="actions"><button type="button" class="btn danger" id="rej">Reject</button><button class="btn">Return for changes</button></div></form>`
    : r.status === 'Submitted' ? '<div class="card"><p>Waiting for the HR Manager to approve.</p></div>' : `<div class="card"><p>This form is <b>${esc(r.status)}</b>. ${r.status === 'Draft' ? 'The joiner is still filling it in.' : ''}</p></div>`}</div></div>`, 'onboard');
  if ($('#apf')) $('#apf').onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); const [pid, sid] = (d.org || '').split(':').map(Number);
    try { const j = await api('POST', `/api/onboarding/${id}/review`, { action: 'approve', partner_id: pid, subsection_id: sid, doj: d.doj, designation: d.designation, manager_id: d.manager_id, comment: d.comment });
      modal(`<h2>Approved</h2><div class="stamp"><div class="muted small">GT staff code</div><div class="code">${esc(j.code)}</div></div><p>${esc(r.personal?.name)} · ${esc(j.section)}</p><p class="small muted">Their login now opens the Employee Portal. Continue the file to share policies, the audit manual and request their official email.</p><div class="actions"><a class="btn ghost" href="#edit-${id}" data-close>Continue file</a><button class="btn" data-close>Done</button></div>`);
      vReview(id);
    } catch (er) { $('#ape').textContent = er.message; } };
  const send = action => async () => { const c = $('#rtf').comment.value; try { await api('POST', `/api/onboarding/${id}/review`, { action, comment: c }); toast(action === 'return' ? 'Returned to the joiner' : 'Rejected'); location.hash = '#onboard'; } catch (er) { $('#rte').textContent = er.message; } };
  if ($('#rtf')) { $('#rtf').onsubmit = e => { e.preventDefault(); send('return')(); }; $('#rej').onclick = () => ask('Reject this application? The joiner\'s login is switched off.', send('reject'), 'Reject'); }
}

/* ================= study pack ================= */
const STUDY_KINDS = ['Manual', 'Guide', 'Policy', 'Study material', 'Form / template', 'Exam support'];
async function vStudyAdmin() {
  loading('studypack');
  const rows = await api('GET', '/api/study?scope=all');
  shell(`<div class="head"><div><h1>Study pack</h1><p class="muted">Guides, policies and study material for trainees and staff. Each item is shown only to the audiences you tick.</p></div>${canApprove() ? '<div class="acts"><button class="btn" id="ns">+ Add item</button></div>' : ''}</div>
  <div class="card scroll"><table class="stack"><thead><tr><th>Title</th><th>Type</th><th>For</th><th>File / link</th><th class="num">Read by</th><th></th></tr></thead><tbody>
  ${rows.map(d => `<tr><td><b>${esc(d.title)}</b>${d.active ? '' : ' <span class="pill grey">hidden</span>'}<div class="small muted">${esc(d.description || '')}</div></td><td>${esc(d.kind)}</td><td class="small">${d.audience.map(catName).join(', ')}</td>
  <td class="small">${d.file_name ? `<a href="/api/study/${d.id}/file" target="_blank" rel="noopener">${esc(d.file_name)}</a>` : ''}${d.link ? ` <a href="${esc(d.link)}" target="_blank" rel="noopener">link</a>` : ''}</td><td class="num"><a href="#" data-rd="${d.id}">${d.reads} / ${d.audience_size}</a></td>
  <td class="nowrap">${canApprove() ? `<button class="btn sm ghost" data-se="${d.id}">Edit</button> <button class="btn sm ghost" data-sd="${d.id}">Delete</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing uploaded yet.</td></tr>'}</tbody></table></div>`, 'studypack');
  const form = d => modal(`<h2>${d ? 'Edit' : 'Add'} study pack item</h2><form id="sf" class="grid"><label class="f">Title<input name="title" required value="${esc(d?.title || '')}"></label>
   <div class="grid g2"><label class="f">Type<select name="kind">${STUDY_KINDS.map(k => `<option ${d?.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label class="f">Order<input type="number" name="sort_order" value="${d?.sort_order || 10}"></label></div>
   <label class="f">Short description<input name="description" value="${esc(d?.description || '')}"></label>
   <div><span class="small muted">Show to</span><div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:6px">${Object.entries(CATS).map(([k, v]) => `<label class="chk"><input type="checkbox" name="aud" value="${k}" ${(d ? d.audience.includes(k) : k === 'ca_trainee') ? 'checked' : ''}>${v.t}</label>`).join('')}</div></div>
   <label class="f">File (PDF, Word, Excel, PowerPoint or image, up to 5 MB)${d?.file_name ? ` — current: ${esc(d.file_name)}` : ''}<input type="file" name="file"></label>
   <label class="f">Or a link (e.g. ICAP website)<input name="link" type="url" value="${esc(d?.link || '')}"></label>
   ${d ? `<label class="chk"><input type="checkbox" name="active" ${d.active ? 'checked' : ''}>Visible to staff</label>` : ''}<p class="err" id="se"></p>
   <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`, (m, close) => m.querySelector('#sf').onsubmit = async e => {
    e.preventDefault(); const f = e.target, fd = new FormData(f); fd.set('audience', fd.getAll('aud').join(',')); fd.delete('aud'); if (!fd.get('file')?.size) fd.delete('file'); if (d) { fd.set('id', d.id); fd.set('active', f.active.checked ? 'true' : 'false'); }
    try { await api('POST', '/api/study', fd, true); close(); toast('Saved'); vStudyAdmin(); } catch (er) { m.querySelector('#se').textContent = er.message; } });
  if ($('#ns')) $('#ns').onclick = () => form(null);
  $$('[data-se]').forEach(b => b.onclick = () => form(rows.find(d => d.id === +b.dataset.se)));
  $$('[data-sd]').forEach(b => b.onclick = () => ask('Delete this item from the study pack?', async () => { await api('DELETE', '/api/study/' + b.dataset.sd); vStudyAdmin(); }, 'Delete'));
  $$('[data-rd]').forEach(b => b.onclick = async e => { e.preventDefault(); const r = await api('GET', `/api/study/${b.dataset.rd}/readers`);
    modal(`<h2>Who has read it</h2><table><tbody>${r.map(x => `<tr><td>${esc(x.name)} <span class="small muted">${esc(x.code || '')}</span></td><td class="small">${esc(catName(x.category))}</td><td>${x.read_at ? '<span class="pill ok">Read ' + fmtT(x.read_at).slice(0, 11) + '</span>' : '<span class="pill warn">Not yet</span>'}</td></tr>`).join('') || '<tr><td class="muted">No one in this audience yet.</td></tr>'}</tbody></table><div class="actions"><span></span><button class="btn" data-close>Close</button></div>`); });
}
async function vStudy() {
  loading('study');
  const rows = await api('GET', '/api/study');
  const kinds = [...new Set(rows.map(r => r.kind))];
  const done = rows.filter(r => r.my_read).length;
  shell(`<div class="head"><div><h1>Study pack</h1><p class="muted">Guides, policies and study material from HR. ${rows.length ? `You have read ${done} of ${rows.length}.` : ''}</p></div></div>
  ${rows.length ? `<div class="bar" style="max-width:420px;margin-bottom:16px"><i style="width:${Math.round(done / rows.length * 100)}%"></i></div>` : ''}
  ${kinds.map(k => `<h2 style="margin:18px 0 10px">${esc(k)}</h2><div class="grid g3">${rows.filter(r => r.kind === k).map(d => `<div class="card study"><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(d.title)}</b>${d.my_read ? '<span class="pill ok">Read</span>' : '<span class="pill warn">New</span>'}</div>
   <p class="small muted" style="margin:6px 0 10px">${esc(d.description || '')}</p><div style="display:flex;gap:8px;flex-wrap:wrap">${d.file_name ? `<a class="btn sm" href="/api/study/${d.id}/file" target="_blank" rel="noopener" data-open="${d.id}">Open</a>` : ''}${d.link ? `<a class="btn sm ghost" href="${esc(d.link)}" target="_blank" rel="noopener" data-open="${d.id}">Open link</a>` : ''}${!d.my_read ? `<button class="btn sm ghost" data-mr="${d.id}">Mark as read</button>` : ''}</div></div>`).join('')}</div>`).join('') || '<div class="card muted">Nothing here yet. HR will add guides and policies for you.</div>'}`, 'study');
  $$('[data-mr]').forEach(b => b.onclick = guard(async () => { await api('POST', `/api/study/${b.dataset.mr}/read`); vStudy(); }));
  $$('[data-open]').forEach(a => a.addEventListener('click', () => setTimeout(() => api('POST', `/api/study/${a.dataset.open}/read`).catch(() => {}), 300)));
}

/* ================= probation & confirmation ================= */
const FORM_CRITERIA = ['Technical knowledge', 'Quality of work', 'Meeting deadlines', 'Attendance & punctuality', 'Communication', 'Teamwork', 'Integrity & professional conduct'];
const APPRAISAL_CRITERIA = ['Audit / technical knowledge', 'Working papers & documentation', "Understanding of the client's business", 'Time management', 'Dealing with the client', 'Professional attitude'];
const RATE = { 5: 'Excellent', 4: 'Good', 3: 'Satisfactory', 2: 'Needs improvement', 1: 'Unsatisfactory' };
const REC = { confirm: 'Confirm', extend: 'Extend probation', not_confirm: 'Do not confirm' };
const stagePill = c => `<span class="pill ${c.status === 'done' ? 'ok' : c.status === 'closed' ? 'bad' : 'warn'}">${esc(c.status_label)}</span>`;
const rateInputs = (name, criteria) => `<table class="rate"><thead><tr><th></th>${[5, 4, 3, 2, 1].map(v => `<th title="${RATE[v]}">${v}<div class="small muted">${RATE[v].split(' ')[0]}</div></th>`).join('')}</tr></thead><tbody>
  ${criteria.map((k, i) => `<tr><td>${esc(k)}</td>${[5, 4, 3, 2, 1].map(v => `<td><input type="radio" name="${name}${i}" value="${v}" required aria-label="${esc(k)}: ${RATE[v]}"></td>`).join('')}</tr>`).join('')}</tbody></table>`;
const rateView = r => `<table><tbody>${Object.entries(r).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num"><b>${v}</b>/5 <span class="small muted">${RATE[v] || ''}</span></td></tr>`).join('')}</tbody></table>`;
let LIFE = { tasks: [], mine: null };
async function loadLife() { try { LIFE = await api('GET', '/api/lifecycle/my'); } catch { LIFE = { tasks: [], mine: null }; } await loadMyTasks(); }
let MYT = { tasks: [], waiting: [], notices: [] }, myTimer = null;
async function loadMyTasks() { try { MYT = await api('GET', '/api/tasks/mine'); } catch { MYT = { tasks: [], waiting: [] }; } paintMyCount(); }
function paintMyCount() {
  if (PORTAL === 'admin') return;
  const n = MYT.tasks.length + (MYT.notices || []).filter(x => !x.read_at).length, over = MYT.tasks.some(t => t.overdue);
  $$('.mcount').forEach(b => { b.textContent = n || ''; b.hidden = !n; b.classList.toggle('hot', over); });
  document.title = (n ? `(${n}) ` : '') + 'Employee Portal';
}
function startMyPolling() { if (myTimer || PORTAL === 'admin' || !ME) return; myTimer = setInterval(loadMyTasks, 60000); }
// one list renderer shared by My tasks, the profile cards and HR's view of a person
function myTaskHtml(d, opts = {}) {
  const groups = [...new Set(d.tasks.map(t => t.group))];
  const tasks = groups.map(g => `${opts.compact ? `<div class="sec">${esc(g)}</div>` : `<h2 style="margin:18px 0 8px">${esc(g)}</h2>`}<div class="${opts.compact ? '' : 'card '}tasklist">${d.tasks.filter(t => t.group === g).map(t => `<a class="task ${t.overdue ? 'over' : ''}" href="${opts.nolink ? '#' : t.link}"${opts.nolink ? ' data-nolink' : ''}><div><b>${esc(t.title)}</b><div class="small muted">${esc(t.detail || '')}</div></div><div class="tags">${t.overdue ? '<span class="pill bad">Overdue</span>' : ''}${opts.nolink ? '' : '<span class="go">›</span>'}</div></a>`).join('')}</div>`).join('')
    || `<p class="muted">${opts.who ? esc(opts.who) + ' has nothing pending.' : 'Nothing pending. All caught up.'}</p>`;
  const wait = d.waiting.length ? `${opts.compact ? '<div class="sec">Waiting on others</div>' : '<h2 style="margin:22px 0 8px">Waiting on others</h2>'}<div class="${opts.compact ? '' : 'card '}tasklist">${d.waiting.map(w => `<a class="task" href="${opts.nolink ? '#' : w.link}"${opts.nolink ? ' data-nolink' : ''}><div><b>${esc(w.title)}</b><div class="small muted">${esc(w.detail || '')}</div></div><div class="tags">${w.with ? `<span class="pill soft">With: ${esc(w.with)}</span>` : ''}</div></a>`).join('')}</div>` : '';
  return tasks + wait;
}
async function vMyTasks() {
  loading('mytasks');
  await loadLife();
  shell(`<div class="head"><div><h1>My tasks</h1><p class="muted">Everything waiting for you to act on, and where your own requests are. Shown here only, no emails are sent.</p></div></div>${noticeHtml(MYT.notices)}${myTaskHtml(MYT)}`, 'mytasks');
  paintMyCount(); wireNotices(vMyTasks);
}

function letterHtml(c) {
  const L = c.letter, t = L.to, pf = L.pf || {};
  const d = x => x ? new Date(x + (x.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return `<div class="slip letter"><header><div><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(L.firm || S.firmName)}</div></div><div class="small right">Ref: <b>${esc(L.number)}</b><br>Date: ${d(L.date)}</div></header>
  <p>${esc(t.name)}<br>${esc(t.designation || '')}${t.section ? ', ' + esc(t.section) : ''}<br>Staff code: ${esc(t.code || '')}${t.address ? '<br>' + esc(t.address) : ''}</p>
  <p><b>Subject: Confirmation of services</b></p>
  <p>Dear ${esc((t.name || '').split(' ')[0])},</p>
  <p>We are pleased to inform you that, on the successful completion of your probationary period, your services with ${esc(L.firm || S.firmName)} are confirmed as <b>${esc(t.designation || 'a member of staff')}</b> with effect from <b>${d(L.effective_date)}</b>.</p>
  <p>All other terms and conditions of your appointment dated ${d(t.doj)} remain unchanged.</p>
  <p>On confirmation you are eligible to join the firm's Employees' Provident Fund${pf.employee_pct ? `, with your contribution of ${+pf.employee_pct}% of your ${pf.base === 'basic' ? 'basic' : 'gross'} salary${pf.employer_pct ? ` and a matching contribution of ${+pf.employer_pct}% by the firm` : ''}` : ''}. Please read and sign the provident fund consent form in the HRM portal.</p>
  <p>We appreciate your contribution so far and look forward to a long and rewarding association.</p>
  <p style="margin-top:28px">For and on behalf of<br><b>${esc(L.firm || S.firmName)}</b></p>
  <div class="sigbox">${L.signed_at ? `<div class="sig">${esc(L.signed_by)}</div><div class="small muted">Digitally signed in the HRM on ${fmtT(L.signed_at)}</div>` : '<div class="muted">Awaiting the partner\'s signature</div>'}</div>
  <p><b>${esc(L.signed_by || L.signer_name || '')}</b><br>Partner</p></div>`;
}

async function vConfirm() {
  loading('confirm');
  const [cases, up] = await Promise.all([api('GET', '/api/lifecycle/cases'), api('GET', '/api/lifecycle/upcoming')]);
  const open = cases.filter(c => !['done', 'closed'].includes(c.status)), closed = cases.filter(c => ['done', 'closed'].includes(c.status));
  const row = c => `<tr class="click" data-go="#case-${c.id}"><td><b>${esc(c.name)}</b> <span class="small muted code">${esc(c.code || '')}</span><div class="small muted">${esc(c.section || '')}</div></td><td>${esc(catName(c.category))}</td><td class="nowrap">${esc(c.probation_end)}</td><td>${stagePill(c)}</td><td class="small">${esc(c.reviewer_name || '—')}</td><td class="small">${c.track === 'employee' ? esc(c.signer_name || '—') : '—'}</td></tr>`;
  const head = '<thead><tr><th>Staff</th><th>Type</th><th>Probation ends</th><th>Stage</th><th>Reporting head</th><th>Signing partner</th></tr></thead>';
  shell(`<div class="head"><div><h1>Probation & confirmation</h1><p class="muted">Reviews start by themselves 14 days before probation ends. Employees: reporting head form → HR Manager → partner signs the confirmation letter → PF consent. Trainees: form + assignment appraisal → HR Manager → ICAP / ACCA registration.</p></div></div>
  <div class="card scroll"><h2>In progress (${open.length})</h2><table class="stack">${head}<tbody>${open.map(row).join('') || '<tr><td colspan="6" class="muted">None in progress.</td></tr>'}</tbody></table></div>
  <div class="card scroll"><h2>Probation ending — review not started (${up.length})</h2><table class="stack"><thead><tr><th>Staff</th><th>Type</th><th>Joined</th><th>Probation ends</th><th></th></tr></thead><tbody>
  ${up.map(u => `<tr><td><b>${esc(u.name)}</b> <span class="small muted code">${esc(u.code || '')}</span>${u.reviewer ? '' : '<div class="small" style="color:var(--warn)">No reporting head set — the form will go to the partner</div>'}</td><td>${esc(catName(u.category))}</td><td>${esc(u.doj)}</td><td class="nowrap">${esc(u.probation_end)}</td><td><button class="btn sm ghost" data-start="${u.staff_id}">Start review now</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No one else is on probation.</td></tr>'}</tbody></table></div>
  <div class="card scroll"><h2>Completed (${closed.length})</h2><table class="stack">${head}<tbody>${closed.map(row).join('') || '<tr><td colspan="6" class="muted">None yet.</td></tr>'}</tbody></table></div>`, 'confirm');
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  $$('[data-start]').forEach(b => b.onclick = guard(async () => { const j = await api('POST', '/api/lifecycle/cases', { staff_id: +b.dataset.start }); toast('Review started — form sent to the reporting head'); location.hash = '#case-' + j.id; }));
}
async function vReviews() {
  loading('reviews');
  await loadLife();
  shell(`<div class="head"><div><h1>Reviews & signing</h1><p class="muted">Probation forms, assignment appraisals and confirmation letters waiting for you.</p></div></div>
  <div class="card scroll"><table class="stack"><thead><tr><th>Staff</th><th>Type</th><th>Probation ends</th><th>What to do</th><th></th></tr></thead><tbody>
  ${LIFE.tasks.map(t => `<tr class="click" data-go="#case-${t.id}"><td><b>${esc(t.name)}</b><div class="small muted">${esc(t.designation || '')} · ${esc(t.section || '')}</div></td><td>${esc(catName(t.category))}</td><td class="nowrap">${esc(t.probation_end)}</td><td><span class="pill warn">${esc(t.task)}</span></td><td class="right"><span class="small muted">Open ›</span></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nothing waiting for you.</td></tr>'}</tbody></table></div>`, 'reviews');
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
}
async function vCase(id) {
  const nav = PORTAL === 'admin' ? 'confirm' : 'reviews';
  loading(nav);
  const c = await api('GET', '/api/lifecycle/cases/' + id);
  if (!isHR() && ME.staff_id === c.staff_id && ME.id !== c.reviewer_id) { location.hash = c.status === 'pf' ? '#pfc-' + id : c.letter ? '#letter-' + id : '#home'; return; }
  const emp = c.track === 'employee';
  const steps = emp ? [['review', 'Reporting head form'], ['hr', 'HR Manager'], ['sign', 'Partner signs letter'], ['pf', 'PF consent'], ['done', 'Confirmed']]
    : [['review', 'Form + assignment appraisal'], ['hr', 'HR Manager'], ['registration', c.category === 'acca' ? 'ACCA registration' : 'ICAP registration'], ['done', 'Registered']];
  const at = steps.findIndex(s => s[0] === c.status);
  let users = [], clients = [];
  if (c.can.decide) users = await api('GET', '/api/users');
  if (c.can.form || (!emp && ['review', 'hr'].includes(c.status) && (isHR() || ME.role === 'manager'))) clients = await api('GET', '/api/clients').catch(() => []);
  const canAppraise = !emp && ['review', 'hr'].includes(c.status) && (c.can.form || ME.role === 'manager' || isHR()) && ME.staff_id !== c.staff_id;
  const A = c.attendance;
  shell(`<div class="head"><div><p class="muted small"><a href="#${nav}">${PORTAL === 'admin' ? 'Probation & confirmation' : 'Reviews & signing'}</a></p><h1>${esc(c.staff.name)} ${stagePill(c)}</h1>
  <p class="muted small" style="margin:4px 0 0">${esc(catName(c.category))} · ${esc(c.staff.designation || '')} · ${esc(c.staff.section || '')} · code ${esc(c.staff.code || '—')} · joined ${esc(c.staff.doj)} · probation ends <b>${esc(c.probation_end)}</b>${c.extensions ? ` (extended ${c.extensions}×)` : ''}</p></div>
  ${c.letter ? `<div class="acts"><a class="btn ghost" href="#letter-${c.id}">Confirmation letter</a></div>` : ''}</div>
  ${c.status !== 'closed' ? `<ol class="track">${steps.map(([k, t], i) => `<li class="${i < at || c.status === 'done' ? 'done' : i === at ? 'on' : ''}"><span>${i < at || c.status === 'done' ? '✓' : i + 1}</span>${t}</li>`).join('')}</ol>` : ''}
  <div class="grid g2"><div>
   <div class="card"><h2>During probation</h2><div class="grid g4" style="margin-top:10px"><div class="kpi"><b>${A.present}</b><span class="small muted">Days present</span></div><div class="kpi"><b>${A.late}</b><span class="small muted">Late</span></div><div class="kpi"><b>${A.leave_days}</b><span class="small muted">Leave days</span></div><div class="kpi"><b>${A.unpaid_leave}</b><span class="small muted">Unpaid leave</span></div></div>
   <p class="small muted">Reporting head: ${esc(c.reviewer_name || 'not set — HR fills the form')}${emp ? ` · Signing partner: ${esc(c.signer_name || 'chosen by the HR Manager')}` : ''}</p></div>
   <div class="card"><h2>Probation completion form</h2>${c.form ? `<p class="small muted">By ${esc(c.form.by)} · average <b>${c.form.average}/5</b> · recommendation <b>${REC[c.form.recommendation]}${c.form.extend_months ? ` by ${c.form.extend_months} month(s)` : ''}</b></p>${rateView(c.form.ratings)}
     ${c.form.strengths ? `<p><b>Strengths:</b> ${esc(c.form.strengths)}</p>` : ''}${c.form.improvements ? `<p><b>To improve:</b> ${esc(c.form.improvements)}</p>` : ''}<p><b>Comments:</b> ${esc(c.form.comments)}</p>`
     : c.can.form ? `<form id="pfm" class="grid"><p class="small muted" style="margin:0">Rate ${esc(c.staff.name.split(' ')[0])} on each point (5 = excellent).</p>${rateInputs('r', FORM_CRITERIA)}
       <label class="f">Strengths<textarea name="strengths" rows="2"></textarea></label><label class="f">Areas to improve<textarea name="improvements" rows="2"></textarea></label><label class="f">Comments *<textarea name="comments" rows="3" required></textarea></label>
       <div><span class="small muted">Recommendation *</span><div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:6px">${Object.entries(REC).map(([k, v]) => `<label class="chk"><input type="radio" name="recommendation" value="${k}" required>${v}</label>`).join('')}</div></div>
       <label class="f" id="xm" hidden>Extend by (months)<select name="extend_months"><option>1</option><option>2</option><option selected>3</option><option>6</option></select></label><p class="err" id="pfe"></p>
       <div class="actions"><span></span><button class="btn">Submit form</button></div></form>` : '<p class="muted">Waiting for the reporting head.</p>'}</div>
   ${!emp ? `<div class="card"><h2>Assignment performance appraisal</h2>${c.appraisals.map(a => `<div class="appr"><b>${esc(a.client_name)}</b> ${a.engagement ? '· ' + esc(a.engagement) : ''}<div class="small muted">${esc(a.period_from)} to ${esc(a.period_to)} · by ${esc(a.appraiser_name || '')}</div>${rateView(a.ratings)}${a.overall ? `<p class="small"><b>Overall:</b> ${esc(a.overall)}</p>` : ''}${a.strengths ? `<p class="small"><b>Strengths:</b> ${esc(a.strengths)}</p>` : ''}${a.improvements ? `<p class="small"><b>To improve:</b> ${esc(a.improvements)}</p>` : ''}</div>`).join('') || '<p class="muted">No appraisal yet. At least one is needed before the HR Manager can clear the trainee.</p>'}
     ${canAppraise ? `<details ${c.appraisals.length ? '' : 'open'}><summary class="btn ghost sm" style="margin-top:8px">+ Add appraisal</summary><form id="apr" class="grid" style="margin-top:10px">
      <div class="grid g2"><label class="f">Client / assignment *<select name="client_id"><option value="">Other (type below)</option>${clients.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label><label class="f">Other client name<input name="client_name"></label></div>
      <label class="f">Engagement<input name="engagement" placeholder="Statutory audit FY2026"></label><div class="grid g2"><label class="f">From *<input type="date" name="period_from" required></label><label class="f">To *<input type="date" name="period_to" required></label></div>
      ${rateInputs('a', APPRAISAL_CRITERIA)}<label class="f">Overall assessment<input name="overall"></label><label class="f">Strengths<textarea name="strengths" rows="2"></textarea></label><label class="f">Areas to improve<textarea name="improvements" rows="2"></textarea></label>
      <p class="err" id="are"></p><div class="actions"><span></span><button class="btn">Submit appraisal</button></div></form></details>` : ''}</div>` : ''}
  </div><div>
   ${c.can.decide ? `<form id="dec" class="card grid"><h2>HR Manager decision</h2><div style="display:flex;gap:16px;flex-wrap:wrap">${Object.entries({ confirm: emp ? 'Confirm' : 'Clear probation & start registration', extend: 'Extend probation', not_confirm: 'Do not confirm' }).map(([k, v]) => `<label class="chk"><input type="radio" name="action" value="${k}" ${c.form?.recommendation === k ? 'checked' : ''} required>${v}</label>`).join('')}</div>
     <div id="dconf" class="grid"><label class="f">Effective date<input type="date" name="effective_date" value="${(() => { const x = new Date(c.probation_end + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); })()}"></label>
     ${emp ? `<label class="f">Partner who signs the letter *<select name="signer_id">${users.filter(u => u.active && ['manager', 'hrmanager', 'admin'].includes(u.role)).map(u => `<option value="${u.id}" ${c.signer_id === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>` : ''}</div>
     <label class="f" id="dext" hidden>Extend by (months)<select name="extend_months"><option>1</option><option>2</option><option selected>3</option><option>6</option></select></label>
     <label class="f">Comment<textarea name="comment" rows="2"></textarea></label><p class="err" id="dee"></p><div class="actions"><span></span><button class="btn">Save decision</button></div></form>` : c.decision ? `<div class="card"><h2>HR Manager decision</h2><p>${esc({ confirm: emp ? 'Confirmed' : 'Probation cleared', extend: 'Extended', not_confirm: 'Not confirmed' }[c.decision.action] || '')} by ${esc(c.decision.by)} on ${fmtT(c.decision.at)}${c.decision.effective_date ? ', effective ' + esc(c.decision.effective_date) : ''}.</p>${c.decision.comment ? `<p class="small">${esc(c.decision.comment)}</p>` : ''}</div>` : ''}
   ${emp && c.letter ? `<div class="card"><div class="head" style="margin:0 0 6px"><h2>Confirmation letter</h2><a class="btn sm ghost" href="#letter-${c.id}">Open / print</a></div><div style="max-height:420px;overflow:auto">${letterHtml(c).replace('class="slip letter"', 'class="letter"')}</div>
     ${c.can.sign ? `<form id="sg" class="grid" style="margin-top:12px"><label class="f">Type your name to sign: <b>${esc(ME.name)}</b><input name="signature" required autocomplete="off"></label><p class="err" id="sge"></p><div class="actions"><span class="small muted">Signing confirms the employee and sends them the PF consent form.</span><button class="btn okb">Sign letter</button></div></form>` : ''}</div>` : ''}
   ${emp && ['pf', 'done'].includes(c.status) && c.letter ? `<div class="card"><h2>Provident fund consent</h2>${c.pf?.signed_at ? `<p><span class="pill ok">Signed</span> by ${esc(c.pf.signature)} on ${fmtT(c.pf.signed_at)}. PF deductions start in payroll.</p><table><thead><tr><th>Nominee</th><th>Relation</th><th>CNIC</th><th class="num">Share</th></tr></thead><tbody>${c.pf.nominees.map(n => `<tr><td>${esc(n.name)}</td><td>${esc(n.relation)}</td><td>${esc(n.cnic)}</td><td class="num">${n.share}%</td></tr>`).join('')}</tbody></table><p><a href="#pfc-${c.id}">View the signed form</a></p>` : '<p class="muted">Sent to the employee to sign in their portal.</p>'}</div>` : ''}
   ${!emp && c.registration?.steps?.length ? `<div class="card"><h2>${c.category === 'acca' ? 'ACCA training registration' : 'ICAP registration'}</h2>${c.registration.steps.map((s, i) => `<div class="row"><div>${s.done ? '✓' : i + 1 + '.'} <b>${esc(s.title)}</b>${s.done ? `<div class="files">${esc(s.date)}${s.reference ? ' · ' + esc(s.reference) : ''} · ${esc(s.by || '')}</div>` : ''}</div>
     ${!s.done && c.can.register && (i === 0 || c.registration.steps[i - 1].done) ? `<form class="regf" data-i="${i}" style="display:flex;gap:6px;flex-wrap:wrap;align-items:end"><input type="date" name="date" value="${today()}" style="width:150px"><input name="reference" placeholder="${i === c.registration.steps.length - 1 ? (c.category === 'acca' ? 'ACCA reference' : 'Training contract no.') : 'Reference (optional)'}" style="width:170px"><button class="btn sm">Done</button></form>` : ''}</div>`).join('')}
     ${c.registration.completed_on ? `<p><span class="pill ok">Registered ${esc(c.registration.completed_on)}</span> ${esc(c.registration.registration_no || '')}</p>` : ''}</div>` : ''}
   ${(c.history || []).length ? `<div class="card"><h2>Earlier rounds</h2>${c.history.map(h => `<p class="small">${fmtT(h.at)} · ${esc(h.by)} · ${esc(h.action)}${h.comment ? ' — ' + esc(h.comment) : ''}</p>`).join('')}</div>` : ''}
  </div></div>`, nav);
  const ratingsFrom = (f, pre, crit) => Object.fromEntries(crit.map((k, i) => [k, +(f.querySelector(`[name=${pre}${i}]:checked`)?.value || 0)]));
  if ($('#pfm')) { const f = $('#pfm'); f.querySelectorAll('[name=recommendation]').forEach(r => r.onchange = () => $('#xm').hidden = f.recommendation.value !== 'extend');
    f.onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(f)); try { await api('POST', `/api/lifecycle/cases/${id}/form`, { ...d, ratings: ratingsFrom(f, 'r', FORM_CRITERIA) }); toast('Form submitted'); await loadLife(); vCase(id); } catch (er) { $('#pfe').textContent = er.message; } }; }
  if ($('#apr')) $('#apr').onsubmit = async e => { e.preventDefault(); const f = e.target, d = Object.fromEntries(new FormData(f)); try { await api('POST', `/api/lifecycle/cases/${id}/appraisals`, { ...d, ratings: ratingsFrom(f, 'a', APPRAISAL_CRITERIA) }); toast('Appraisal submitted'); await loadLife(); vCase(id); } catch (er) { $('#are').textContent = er.message; } };
  if ($('#dec')) { const f = $('#dec'), upd = () => { const a = f.action.value; $('#dconf').hidden = a !== 'confirm'; $('#dext').hidden = a !== 'extend'; }; f.querySelectorAll('[name=action]').forEach(r => r.onchange = upd); upd();
    f.onsubmit = async e => { e.preventDefault(); try { const j = await api('POST', `/api/lifecycle/cases/${id}/decision`, Object.fromEntries(new FormData(f))); toast(j.number ? `Letter ${j.number} sent to the partner to sign` : 'Decision saved'); vCase(id); } catch (er) { $('#dee').textContent = er.message; } }; }
  if ($('#sg')) $('#sg').onsubmit = async e => { e.preventDefault(); try { await api('POST', `/api/lifecycle/cases/${id}/sign`, Object.fromEntries(new FormData(e.target))); toast('Letter signed — employee confirmed'); await loadLife(); vCase(id); } catch (er) { $('#sge').textContent = er.message; } };
  $$('.regf').forEach(f => f.onsubmit = guard(async e => { e.preventDefault(); await api('POST', `/api/lifecycle/cases/${id}/registration`, { step: +f.dataset.i, ...Object.fromEntries(new FormData(f)) }); toast('Step recorded'); vCase(id); }));
}
async function vLetter(id) {
  loading(PORTAL === 'admin' ? 'confirm' : 'me');
  const c = await api('GET', '/api/lifecycle/cases/' + id);
  if (!c.letter) { shell('<div class="errs">No confirmation letter yet.</div>', 'me'); return; }
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print / save as PDF</button></div>${letterHtml(c)}`, PORTAL === 'admin' ? 'confirm' : 'me');
}
async function vPfConsent(id) {
  loading('home');
  const c = await api('GET', '/api/lifecycle/cases/' + id);
  const pf = c.letter?.pf || {}, signed = c.pf?.signed_at, firm = c.letter?.firm || S.firmName;
  const eff = c.decision?.effective_date || c.letter?.effective_date || '';
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button>${signed ? '<button class="btn" onclick="window.print()">Print / save as PDF</button>' : ''}</div>
  <form id="pff" class="slip letter grid"><header><div><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(firm)}</div><h2 style="margin-top:8px">Employees' Provident Fund — consent & nomination form</h2></div></header>
  <p>I, <b>${esc(c.staff.name)}</b>, CNIC ${esc(c.staff.cnic || '—')}, staff code ${esc(c.staff.code || '—')}, ${esc(c.staff.designation || '')}, hereby consent to become a member of the ${esc(firm)} Employees' Provident Fund${eff ? ` with effect from ${esc(eff)}` : ''}.</p>
  <p>I authorise the firm to deduct my contribution${pf.employee_pct ? ` of <b>${+pf.employee_pct}%</b> of my ${pf.base === 'basic' ? 'basic' : 'gross'} salary` : ''} from my salary every month and to deposit it in the Fund${pf.employer_pct ? `, together with the firm's contribution of ${+pf.employer_pct}%` : ''}. I agree to be bound by the rules of the Fund as amended from time to time.</p>
  <p>In the event of my death, the amount standing to my credit in the Fund is to be paid to the following nominee(s):</p>
  <table><thead><tr><th>Name</th><th>Relation</th><th>CNIC</th><th class="num">Share %</th>${signed ? '' : '<th></th>'}</tr></thead><tbody id="nom">
  ${(signed ? c.pf.nominees : [{ name: '', relation: '', cnic: '', share: 100 }]).map(n => signed ? `<tr><td>${esc(n.name)}</td><td>${esc(n.relation)}</td><td>${esc(n.cnic)}</td><td class="num">${n.share}%</td></tr>` : nomRow(n)).join('')}</tbody></table>
  ${signed ? `<div class="sigbox"><div class="sig">${esc(c.pf.signature)}</div><div class="small muted">Signed in the HRM on ${fmtT(c.pf.signed_at)}</div></div>`
    : `<div><button type="button" class="btn sm ghost" id="addn">+ Nominee</button> <span class="small muted" id="tot"></span></div>
    <label class="chk" style="white-space:normal;align-items:flex-start"><input type="checkbox" name="consent" required>I have read the above and give my consent.</label>
    <label class="f">Type your full name to sign: <b>${esc(c.staff.name)}</b><input name="signature" required autocomplete="off"></label><p class="err" id="pe"></p><div class="actions"><span></span><button class="btn okb">Sign consent form</button></div>`}</form>`, 'home');
  if (signed || c.status !== 'pf') return;
  const tot = () => { const t = [...$$('#nom [name=share]')].reduce((a, i) => a + (+i.value || 0), 0); $('#tot').textContent = `Total share: ${t}%`; $('#tot').style.color = Math.abs(t - 100) < .001 ? '' : 'var(--bad)'; };
  $('#nom').oninput = tot; tot();
  $('#nom').onclick = e => { if (e.target.matches('[data-rmn]')) { e.target.closest('tr').remove(); tot(); } };
  $('#addn').onclick = () => { $('#nom').insertAdjacentHTML('beforeend', nomRow({ share: 0 })); tot(); };
  $('#pff').onsubmit = async e => { e.preventDefault(); const nominees = $$('#nom tr').map(tr => Object.fromEntries([...tr.querySelectorAll('input')].map(i => [i.name, i.value])));
    try { await api('POST', `/api/lifecycle/cases/${id}/pf`, { nominees, consent: e.target.consent.checked, signature: e.target.signature.value }); toast('Consent signed — thank you'); await loadLife(); vPfConsent(id); } catch (er) { $('#pe').textContent = er.message; } };
}
const nomRow = n => `<tr><td><input name="name" value="${esc(n.name || '')}" required></td><td><input name="relation" value="${esc(n.relation || '')}" placeholder="Spouse, father…"></td><td><input name="cnic" value="${esc(n.cnic || '')}" placeholder="12345-1234567-1"></td><td><input type="number" name="share" min="0" max="100" value="${n.share ?? ''}" style="max-width:90px"></td><td><button type="button" class="btn sm ghost" data-rmn>×</button></td></tr>`;

/* ================= pending tasks & notifications (HR portal) ================= */
let TASKN = { tasks: 0, overdue: 0, new_activity: 0 }, taskTab = 'tasks', taskTimer = null;
async function refreshTaskCount() {
  if (PORTAL !== 'admin' || !isHR()) return;
  try { TASKN = await api('GET', '/api/tasks/count'); } catch { return; }
  const n = TASKN.tasks + TASKN.new_activity + (TASKN.notices || 0);
  $$('.tcount').forEach(b => { b.textContent = n || ''; b.hidden = !n; b.classList.toggle('hot', TASKN.overdue > 0); });
  document.title = (n ? `(${n}) ` : '') + 'HR Admin';
}
function startTaskPolling() { if (taskTimer || PORTAL !== 'admin' || !isHR()) return; refreshTaskCount(); taskTimer = setInterval(refreshTaskCount, 60000); }
const actLink = a => a.entity === 'interview' ? `#interview-${a.entity_id}` : a.entity === 'staff' ? `#staff-${a.entity_id}` : a.entity === 'leave' ? '#leave' : a.entity === 'reimbursement' ? '#claims' : a.entity === 'payroll' && a.entity_id ? `#payroll-${a.entity_id}` : a.entity === 'attendance' ? '#attendance' : '#dash';
async function vTasks() {
  loading('tasks');
  const d = await api('GET', '/api/tasks');
  const groups = [...new Set(d.tasks.map(t => t.group))];
  const withChip = t => t.owner ? `<span class="pill soft" title="${esc(t.owner.role || '')}">With: ${esc(t.owner.name)}</span>` : '';
  const owners = [...new Map(d.tasks.filter(t => t.owner).map(t => [t.owner.name, t.owner])).values()]
    .map(o => ({ ...o, list: d.tasks.filter(t => t.owner?.name === o.name) })).sort((a, b) => (b.kind === 'person') - (a.kind === 'person') || b.list.filter(t => t.overdue).length - a.list.filter(t => t.overdue).length || b.list.length - a.list.length);
  const body = taskTab === 'who'
    ? (owners.length ? `<div class="card"><table class="t"><thead><tr><th>With</th><th>Role</th><th class="right">Pending</th><th class="right">Overdue</th></tr></thead><tbody>${owners.map((o, i) => `<tr class="click" data-own="${i}"><td><b>${esc(o.name)}</b></td><td class="muted">${esc(o.role || '')}</td><td class="right">${o.list.length}</td><td class="right">${o.list.filter(t => t.overdue).length ? `<span class="pill bad">${o.list.filter(t => t.overdue).length}</span>` : '<span class="muted">0</span>'}</td></tr>`).join('')}</tbody></table></div>
      ${owners.map(o => `<h2 style="margin:18px 0 8px">${esc(o.name)} <span class="small muted">· ${esc(o.role || '')}</span></h2><div class="card tasklist">${o.list.map(t => `<a class="task ${t.overdue ? 'over' : ''}" href="${t.link}"><div><b>${esc(t.title)}</b><div class="small muted">${esc(t.group)} · ${esc(t.detail || '')}</div></div><div class="tags">${t.overdue ? '<span class="pill bad">Overdue</span>' : ''}<span class="go">›</span></div></a>`).join('')}</div>`).join('')}`
      : '<div class="card"><p class="muted">Nothing pending with anyone.</p></div>')
    : taskTab === 'tasks'
    ? (groups.map(g => `<h2 style="margin:18px 0 8px">${esc(g)}</h2><div class="card tasklist">${d.tasks.filter(t => t.group === g).map(t => `<a class="task ${t.overdue ? 'over' : ''}" href="${t.link}"><div><b>${esc(t.title)}</b><div class="small muted">${esc(t.detail || '')}</div></div>
       <div class="tags">${t.overdue ? `<span class="pill bad">${t.reminder ? 'Reminder · overdue' : 'Overdue'}</span>` : t.reminder ? '<span class="pill warn">Follow up</span>' : ''}${withChip(t)}${t.needs_manager ? `<span class="pill">${canApprove() ? 'Your approval' : 'Needs HR Manager'}</span>` : ''}<span class="go">›</span></div></a>`).join('')}</div>`).join('')
       || '<div class="card"><p class="muted">Nothing pending. All caught up.</p></div>')
    : `<div class="card tasklist">${d.activity.map(a => `<a class="task ${a.new ? 'new' : ''}" href="${actLink(a)}"><div><b>${esc(a.user_name || 'System')}</b> — ${esc(a.action)}${a.detail ? `<div class="small muted">${esc(a.detail)}</div>` : ''}</div><div class="tags"><span class="small muted nowrap">${fmtT(a.at)}</span>${a.new ? '<span class="pill">New</span>' : ''}</div></a>`).join('') || '<p class="muted">No activity in the last 30 days.</p>'}</div>`;
  shell(`<div class="head"><div><h1>Pending tasks</h1><p class="muted">Everything pending across the firm and who it is with. Shown here only, no emails are sent. ${d.counts.overdue ? `<b style="color:var(--bad)">${d.counts.overdue} overdue.</b>` : ''}</p></div></div>
  <div class="tabs" style="margin-bottom:6px;max-width:620px"><button class="${taskTab === 'tasks' ? 'on' : ''}" data-tt="tasks">Pending tasks (${d.counts.tasks})</button><button class="${taskTab === 'who' ? 'on' : ''}" data-tt="who">By person</button><button class="${taskTab === 'act' ? 'on' : ''}" data-tt="act">Recent activity${d.counts.new_activity ? ` (${d.counts.new_activity} new)` : ''}</button></div>${taskTab === 'tasks' ? noticeHtml(d.notices) : ''}${body}`, 'tasks');
  wireNotices(() => { refreshTaskCount(); vTasks(); });
  $$('[data-tt]').forEach(b => b.onclick = () => { taskTab = b.dataset.tt; vTasks(); });
  $$('[data-own]').forEach(tr => tr.onclick = () => $$('main h2')[+tr.dataset.own]?.scrollIntoView({ behavior: 'smooth' }));
  if (taskTab === 'act' && d.counts.new_activity) { await api('POST', '/api/tasks/seen'); refreshTaskCount(); }
}

/* ================= employee home ================= */
const LCOL = ['var(--c2)', 'var(--c6)', 'var(--c5)', 'var(--p)', 'var(--c3)'];
const hm = t => t ? (+t.slice(0, 2)) * 60 + (+t.slice(3, 5)) : null;
const dur = m => m == null ? '--:--' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
async function vHome() {
  loading('home');
  await loadLife();
  const ME_CAT = LIFE.mine ? (await api('GET', '/api/staff/' + ME.staff_id).catch(() => ({}))).category : null;
  const now = new Date(), prevM = new Date(now.getFullYear(), now.getMonth() - 1, 15).toISOString().slice(0, 7);
  const [bal, lv, cl, ps, at, atPrev] = await Promise.all([api('GET', '/api/leave/balance/' + ME.staff_id), api('GET', '/api/leave/requests?scope=mine'), api('GET', '/api/reimb?scope=mine'), api('GET', '/api/payslips/mine'),
    api('GET', '/api/attendance/me').catch(() => null), now.getDate() < 7 ? api('GET', '/api/attendance/me?month=' + prevM).catch(() => null) : null]);
  const d = ME.role === 'manager' ? await api('GET', '/api/dashboard') : null;
  const hour = now.getHours();
  const upcoming = lv.filter(l => l.status === 'Approved' && l.to >= today()).slice(0, 3);
  const openClaims = cl.filter(c => ['Submitted', 'Manager approved', 'Approved'].includes(c.status));
  const paid = balView(bal), left = paid.filter(b => b.pool || +b.entitlement <= 30).reduce((a, b) => a + (+b.balance || 0), 0);
  // today's attendance
  const t = at?.today, inM = hm(t?.in_time), outM = hm(t?.out_time);
  const nowM = now.getHours() * 60 + now.getMinutes(), work = inM == null ? null : (outM ?? nowM) - inM;
  const state = !at ? null : at.on_leave && !t ? 'leave' : !t ? 'in' : !t.out_time ? 'out' : 'done';
  // this week's hours (Mon–Sun), today highlighted
  const hist = [...(at?.history || []), ...(atPrev?.history || [])], byDate = Object.fromEntries(hist.map(h => [h.date, h]));
  const mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const week = [...Array(7)].map((_, k) => { const x = new Date(mon); x.setDate(mon.getDate() + k); const ds = x.toLocaleDateString('en-CA'); const h = byDate[ds];
    const mins = h ? (hm(h.out_time) ?? (ds === today() ? nowM : null)) - hm(h.in_time) : 0;
    const wkend = (S.weekend || [0, 6]).includes(x.getDay());
    return { label: x.toLocaleDateString('en-GB', { weekday: 'short' }), value: Math.max(0, mins || 0) / 60, tip: dur(Math.max(0, mins || 0)) + 'h', hi: ds === today(), vlab: !h && wkend ? 'WEEKEND' : !h && ds < today() && !wkend ? 'ABSENT' : '' }; });
  const wkMins = week.reduce((a, w) => a + w.value * 60, 0);
  shell(`<div class="head"><div><h1>Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${esc(ME.name.split(' ')[0])}!</h1><p class="muted">${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
  <div class="acts"><a class="btn ghost" href="#myclaims" id="qc">+ New claim</a><a class="btn" href="#myleave" id="ql">Apply for leave</a></div></div>
  ${LIFE.mine?.status === 'pf' ? `<a class="card banner" href="#pfc-${LIFE.mine.id}"><b>Congratulations — you are confirmed.</b> Please sign your provident fund consent form ›</a>` : ''}
  ${LIFE.mine && ['review', 'hr', 'sign'].includes(LIFE.mine.status) ? `<div class="card banner soft">Your probation review is in progress (${esc(LIFE.mine.status_label)}).</div>` : ''}
  ${LIFE.mine?.status === 'registration' ? `<div class="card banner soft">Probation cleared — your ${esc(catName(ME_CAT))} registration is in progress.</div>` : ''}
  ${LIFE.mine?.track === 'employee' && ['pf', 'done'].includes(LIFE.mine.status) ? `<p><a href="#letter-${LIFE.mine.id}">View my confirmation letter</a></p>` : ''}
  ${MYT.tasks.length ? `<a class="card banner" href="#mytasks"><b>${MYT.tasks.length} task${MYT.tasks.length > 1 ? 's' : ''} waiting for you</b>${MYT.tasks.some(t => t.overdue) ? ' — some are overdue' : ''}: ${esc(MYT.tasks.slice(0, 2).map(t => t.title).join('; '))}${MYT.tasks.length > 2 ? '…' : ''} ›</a>` : ''}
  <div class="grid ${ME.exempt ? '' : 'g21'}">
   ${ME.exempt ? '' : `   <div class="card"><div class="cardhd"><div><h2>Today's attendance</h2><p class="small muted" style="margin:2px 0 0">Office starts ${esc(at?.rules.start_time || '09:00')}${t?.in_place ? ' · ' + esc(t.in_place) : ''}</p></div><a class="arrow" href="#attend">${icon('arrow')}</a></div>
    <div class="today3"><div><b>${esc(t?.in_time || '--:--')}</b><span>Check in${t?.late ? ' · <span class="down">late</span>' : ''}</span></div><div><b>${esc(t?.out_time || '--:--')}</b><span>Check out</span></div><div><b>${dur(work)}</b><span>Working hrs</span></div></div>
    ${state === 'in' || state === 'out' ? `<a class="btn soft chk-btn" style="width:100%" href="#attend">${state === 'in' ? 'Check in' : 'Check out'} ${icon('clock')}</a>` : state === 'leave' ? `<p class="pill ok" style="display:block;text-align:center">On ${esc(at.on_leave)} today</p>` : state === 'done' ? '<p class="pill ok" style="display:block;text-align:center">Done for today</p>' : ''}</div>`}
   <div class="grid ${ME.exempt ? 'g4' : 'g2'} keep2">
    <a class="card qt" href="#myleave"><span class="ic" style="background:#EFE7FA;color:var(--p)">${icon('cal')}</span><div><b>${left}</b><span>Leave days left</span></div></a>
    <a class="card qt" href="#mytasks"><span class="ic" style="background:#FCEFD9;color:var(--warn)">${icon('check')}</span><div><b>${MYT.tasks.length}</b><span>Tasks pending</span></div></a>
    <a class="card qt" href="#myclaims"><span class="ic" style="background:#E5E8FA;color:#4B57B8">${icon('receipt')}</span><div><b>${openClaims.length}</b><span>Open claims</span></div></a>
    <a class="card qt" href="${ps[0] ? '#slip-' + ps[0].id : '#payslips'}"><span class="ic" style="background:#E3F3E8;color:var(--ok)">${icon('wallet')}</span><div><b style="font-size:19px">${ps[0] ? rs(ps[0].net) : '—'}</b><span>${ps[0] ? 'Net pay · ' + esc(ps[0].month) : 'No payslip yet'}</span></div></a></div></div>
  ${d ? `<a class="card banner" href="#approvals" style="margin-top:14px"><b>${d.teamLeave + d.teamClaims} request${d.teamLeave + d.teamClaims === 1 ? '' : 's'} waiting for your approval</b> · ${d.teamLeave} leave, ${d.teamClaims} claims ›</a>` : ''}
  <div class="grid ${ME.exempt ? '' : 'g21'}" style="margin-top:14px">
   ${ME.exempt ? '' : `   <div class="card"><div class="cardhd"><div><h2>Attendance this week</h2><p class="small muted" style="margin:2px 0 0">Total hours</p><div class="bigamt">${dur(Math.round(wkMins))} hrs</div></div><a class="arrow" href="#attend">${icon('arrow')}</a></div>
    ${colChart(week, 10, ['10h', '7.5h', '5h', '2.5h', '0h'])}</div>`}
   <div class="card"><div class="cardhd"><h2>Leave balance</h2><a class="arrow" href="#myleave">${icon('arrow')}</a></div>
    <div class="bal" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr))">${paid.map((b, k) => { const used = (+b.taken || 0) + (+b.pending || 0), tot = +b.entitlement || 0;
      return `<div><span class="small">${esc(b.name)}</span><b>${String(b.balance).padStart(2, '0')}</b><span class="small muted">Available</span><div class="lb"><i style="width:${tot ? Math.max(8, (b.balance / tot) * 100) : 0}%;background:${LCOL[k % LCOL.length]}"></i></div><span class="small muted">${used} used | ${tot} ${b.pool ? 'for training' : 'total'}</span></div>`; }).join('')}</div>
    <a class="btn soft" style="width:100%;margin-top:12px" href="#myleave" id="ql2">Apply for leave ${icon('cal')}</a></div></div>
  <div id="homeinc"></div>
  <div id="homeann"></div>
  <div class="grid g2" style="margin-top:14px">
   <div class="card"><div class="cardhd"><h2>My leave</h2><a class="arrow" href="#myleave">${icon('arrow')}</a></div>${lv.filter(l => l.status === 'Pending').map(l => `<div class="row"><span>${esc(l.type)} · ${esc(l.from)}</span>${pill(l.status)}</div>`).join('')}${upcoming.map(l => `<div class="row"><span>${esc(l.type)} · ${esc(l.from)}${l.to !== l.from ? ' → ' + esc(l.to) : ''}</span>${pill(l.status)}</div>`).join('') || (lv.some(l => l.status === 'Pending') ? '' : '<p class="muted">No pending or upcoming leave.</p>')}</div>
   <div class="card"><div class="cardhd"><h2>Open claims</h2><a class="arrow" href="#myclaims">${icon('arrow')}</a></div>${openClaims.slice(0, 4).map(c => `<div class="row"><span>${esc(c.category)} · ${rs(c.amount)}</span>${pill(c.status)}</div>`).join('') || '<p class="muted">No open claims.</p>'}</div></div>`, 'home');
  $('#ql').onclick = e => { e.preventDefault(); leaveForm(null); };
  $('#ql2').onclick = e => { e.preventDefault(); leaveForm(null); };
  api('GET', '/api/increments/mine').then(l => { const x = l.find(y => y.year >= new Date().getFullYear()); if (x && $('#homeinc')) $('#homeinc').innerHTML = `<a class="card banner" style="margin-top:14px" href="#incletter-${x.id}"><b>${x.promote ? 'Congratulations on your promotion to ' + esc(x.new_designation) + '!' : 'Your July ' + x.year + ' increment letter is ready.'}</b> View your letter ›</a>`; }).catch(() => {});
  api('GET', '/api/announcements').then(list => { const el = $('#homeann'); if (!el || !list.length) return; el.innerHTML = `<div class="cardhd" style="margin:14px 0 8px"><h2>Announcements</h2><a class="arrow" href="#news">${icon('arrow')}</a></div><div class="grid g2">${list.slice(0, 2).map(annCard).join('')}</div>`; }).catch(() => {});
}

/* ================= partner dashboard ================= */
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
let pFlt = { sub: '', cat: '', q: '' };
const CATPILL = { ca_trainee: 'background:var(--p);color:#fff', acca: 'background:var(--p5);color:var(--p)', employee: 'background:#EEF0F6;color:#4B4F66' };
async function vPartner(gid) {
  const nav = PORTAL === 'admin' ? 'partners' : 'partner';
  loading(nav);
  let d;
  try { d = await api('GET', '/api/partner/dashboard' + (gid ? '?partner=' + gid : '')); }
  catch (e) { return shell(`<div class="head"><h1>Partner dashboard</h1></div><div class="card"><p>${esc(e.message)}</p></div>`, nav); }
  const hour = new Date().getHours(), names = d.groups.map(g => g.name).join(' & ');
  const subsAll = [...new Set([...d.subs.map(x => x.name), ...d.staff.map(x => x.sub)])];
  const base = d.staff.filter(x => (!pFlt.sub || x.sub === pFlt.sub) && (!pFlt.cat || (pFlt.cat === 'trainee' ? x.trainee : x.category === pFlt.cat)));
  const rows = base.filter(x => !pFlt.q || [x.name, x.code, x.designation, x.client].join(' ').toLowerCase().includes(pFlt.q.toLowerCase()));
  const cnt = c => d.staff.filter(x => (!pFlt.sub || x.sub === pFlt.sub) && (c === 'trainee' ? x.trainee : !c || x.category === c)).length;
  const onLeave = base.filter(x => x.on_leave), present = base.filter(x => x.in_time), expected = base.length - onLeave.length;
  const ca = base.filter(x => x.category === 'ca_trainee').length, acca = base.filter(x => x.category === 'acca').length, emp = base.filter(x => x.category === 'employee').length;
  const inProb = base.filter(x => x.case_status && !['done', 'closed'].includes(x.case_status));
  const curM = new Date().toISOString().slice(0, 7);
  const bySub = subsAll.map(sb => ({ sb, list: d.staff.filter(x => x.sub === sb && (!pFlt.cat || (pFlt.cat === 'trainee' ? x.trainee : x.category === pFlt.cat))) }));
  const smax = Math.max(1, ...bySub.map(x => x.list.length));
  const today = x => x.on_leave ? `<span class="pill ok">On ${esc(x.on_leave)}</span>` : x.in_time ? `<span class="pill ${x.late ? 'warn' : ''}">${x.late ? 'Late' : 'In'} ${esc(x.in_time)}${x.out_time ? '–' + esc(x.out_time) : ''}</span>${x.in_place ? `<div class="small muted">${esc(x.in_place)}</div>` : ''}` : d.non_working ? `<span class="pill grey">${esc(d.non_working)}</span>` : '<span class="pill bad">Not marked</span>';
  const lv = d.leave.filter(l => d.staff.some(x => x.id === l.staff_id && base.includes(x)));
  shell(`<div class="head"><div><p class="muted small" style="margin:0 0 4px">${PORTAL === 'admin' ? 'People › Partner dashboards' : 'Partner dashboard'}</p><h1>${PORTAL === 'admin' ? esc(names) : `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${esc(ME.name.split(' ')[0])}!`}</h1>
   <p class="muted">${PORTAL === 'admin' ? 'What the partner sees — only this partner group' : `Your partner group: <b>${esc(names)}</b>`} · ${d.staff.length} people · ${plural(d.staff.filter(x => x.trainee).length, 'trainee')}, ${plural(d.staff.filter(x => !x.trainee).length, 'employee')}</p></div>
   <div class="acts">${d.all.length > 1 ? `<select id="pg" style="width:auto;border-radius:999px">${PORTAL === 'emp' ? `<option value="">All my groups</option>` : ''}${d.all.map(g => `<option value="${g.id}" ${d.groups.length === 1 && d.groups[0].id === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : ''}
   <span class="chip">${icon('cal')}${new Date(d.today + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span><a class="btn ghost" href="#hrpack">Monthly HR pack</a><a class="btn ghost" href="#tsreport">Hours by client</a></div></div>
  <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px">
   <div class="tabs sx" style="flex:none">${[['', 'All sections'], ...subsAll.map(x => [x, x])].map(([k, t]) => `<button class="${pFlt.sub === k ? 'on' : ''}" data-ps="${esc(k)}">${esc(t)} <span style="opacity:.7">${k ? d.staff.filter(x => x.sub === k).length : d.staff.length}</span></button>`).join('')}</div>
   <div class="tabs sx" style="flex:none">${[['', 'Everyone'], ['trainee', 'All trainees'], ['ca_trainee', 'CA'], ['acca', 'ACCA'], ['employee', 'Employees']].map(([k, t]) => `<button class="${pFlt.cat === k ? 'on' : ''}" data-pc="${k}">${t} <span style="opacity:.7">${cnt(k)}</span></button>`).join('')}</div></div>
  <div class="grid g4">
   <div class="card ktile"><div class="cardhd"><h3>${pFlt.sub ? esc(pFlt.sub) : 'Section'} headcount</h3><a class="arrow" href="#ptable">${icon('arrow')}</a></div>
    <div class="row2"><div><div class="num">${base.length}</div><div class="sub">${ca} CA · ${acca} ACCA · ${emp} employees</div></div>
    <div class="blocks">${[[ca, 'var(--p)'], [acca, 'var(--c3)'], [emp, 'var(--c2)']].map(([n, c]) => `<i style="height:${Math.max(8, n / Math.max(1, ca, acca, emp) * 48)}px;background:${c}"></i>`).join('')}</div></div></div>
   <div class="card ktile"><div class="cardhd"><h3>Present today</h3><a class="arrow" href="#ptable">${icon('arrow')}</a></div>
    <div class="row2"><div><div class="num">${present.length}<span style="font-size:20px;color:var(--mute)">/${expected}</span></div><div class="sub">${d.non_working ? esc(d.non_working) : `${present.filter(x => x.late).length} late · ${Math.max(0, expected - present.length)} not marked`}</div></div>${gauge(expected ? present.length / expected : 0, expected ? Math.round(present.length / expected * 100) + '%' : '—')}</div></div>
   <div class="card ktile"><div class="cardhd"><h3>On leave today</h3><a class="arrow" href="#pleave">${icon('arrow')}</a></div>
    <div class="row2"><div><div class="num">${String(onLeave.length).padStart(2, '0')}</div><div class="sub">${lv.filter(l => l.status === 'Pending').length} request${lv.filter(l => l.status === 'Pending').length === 1 ? '' : 's'} pending · ${d.claims.n} claim${d.claims.n === 1 ? '' : 's'}</div></div>
    <div class="minibars">${d.attRate.map(x => `<i class="${x.month === curM ? 'hi' : ''}" style="height:${Math.max(6, x.rate / 100 * 48)}px"></i>`).join('')}</div></div></div>
   <div class="card ktile"><div class="cardhd"><h3>Probation & confirmation</h3><a class="arrow" href="#pprob">${icon('arrow')}</a></div>
    <div class="row2"><div><div class="num">${inProb.length}</div><div class="sub">${d.toSign.length ? `<span class="down">${d.toSign.length} letter${d.toSign.length > 1 ? 's' : ''} for you to sign</span>` : 'Nothing for you to sign'}</div></div>${gauge(inProb.length ? inProb.filter(x => ['pf', 'registration'].includes(x.case_status)).length / inProb.length : 1, 'progress')}</div></div></div>
  ${d.toSign.length && PORTAL === 'emp' ? `<a class="card banner" style="margin-top:14px" href="#case-${d.toSign[0].id}"><b>${d.toSign.length} confirmation letter${d.toSign.length > 1 ? 's' : ''} waiting for your signature</b> — ${esc(d.toSign.map(x => x.name).join(', '))} ›</a>` : ''}
  <div class="grid g21" style="margin-top:14px">
   <div class="card"><div class="cardhd"><div><h2>Attendance rate</h2><p class="small muted" style="margin:2px 0 0">Your section, share of working days marked</p></div></div>${colChart(d.attRate.map(x => ({ label: x.label, value: x.rate, tip: x.rate + '%', hi: x.month === curM })), 100, ['100%', '75%', '50%', '25%', '0%'])}</div>
   <div class="card"><div class="cardhd"><div><h2>People by sub-section</h2><p class="small muted" style="margin:2px 0 0">${pFlt.cat ? esc(pFlt.cat === 'trainee' ? 'Trainees' : catName(pFlt.cat)) : 'Trainees and employees'}</p></div></div>
    ${colChart(bySub.map(x => ({ label: x.sb, value: x.list.length, tip: x.list.length + ' people', sub: 'click to filter', hi: pFlt.sub ? x.sb === pFlt.sub : false })), smax, [smax, '', Math.round(smax / 2), '', 0], { click: true, id: 'psubc' })}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${bySub.map(x => `<span class="pill soft">${esc(x.sb)}: ${plural(x.list.filter(y => y.trainee).length, 'trainee')} · ${x.list.filter(y => !y.trainee).length} staff</span>`).join('')}</div></div></div>
  <div class="grid g3" style="margin-top:14px">
   <div class="card" id="pprob"><div class="cardhd"><h2>Probation & confirmation</h2>${PORTAL === 'emp' ? `<a class="arrow" href="#reviews">${icon('arrow')}</a>` : `<a class="arrow" href="#confirm">${icon('arrow')}</a>`}</div>
    ${inProb.map(x => `<a class="prow" href="#case-${x.case_id}" style="color:inherit;text-decoration:none">${avatar(x.name, 'sm')}<div class="t"><b>${esc(x.name)}</b><span>${esc(catName(x.category))} · ends ${esc(x.probation_end || '')}</span></div><span class="pill ${x.case_status === 'sign' ? 'bad' : x.case_status === 'review' ? 'warn' : ''}">${esc(x.case_label)}</span></a>`).join('') || '<p class="muted">No one on probation review.</p>'}</div>
   <div class="card"><div class="cardhd"><h2>At clients today</h2></div>
    ${d.clients.filter(c => base.some(x => x.client === c.name)).map(c => { const ppl = base.filter(x => x.client === c.name); return `<div class="prow"><span class="av sm" style="background:var(--p3);color:var(--p)">${icon('brief')}</span><div class="t"><b>${esc(c.name)}</b><span>${esc(ppl.map(x => x.name).join(', '))}</span></div><span class="datepill">${ppl.length}</span></div>`; }).join('') || '<p class="muted">No one deployed at a client today.</p>'}
    ${base.filter(x => !x.client && !x.on_leave).length ? `<div class="prow"><span class="av sm">${icon('home')}</span><div class="t"><b>Office / not deployed</b><span>${base.filter(x => !x.client && !x.on_leave).length} people</span></div></div>` : ''}</div>
   <div class="card" id="pleave"><div class="cardhd"><h2>Leave in your section</h2></div>
    ${lv.map(l => `<div class="prow">${avatar(l.name, 'sm')}<div class="t"><b>${esc(l.name)}</b><span>${esc(l.type)} · ${l.days} day${+l.days === 1 ? '' : 's'}${l.status === 'Pending' ? ' · with ' + esc(l.with_name) : ''}</span></div><div style="text-align:right"><span class="datepill">${esc(l.f)}${l.t !== l.f ? ' – ' + esc(l.t) : ''}</span><div style="margin-top:4px">${pill(l.status)}</div></div></div>`).join('') || '<p class="muted">No pending or upcoming leave.</p>'}</div></div>
  <div class="card" id="ptable" style="margin-top:14px"><div class="cardhd" style="align-items:center"><div><h2>People</h2><p class="small muted" style="margin:2px 0 0">${rows.length} shown${pFlt.sub ? ' · ' + esc(pFlt.sub) : ''}</p></div><input id="pq" placeholder="Search name, code, client" value="${esc(pFlt.q)}" style="max-width:280px;border-radius:999px"></div>
   <div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Code</th><th>Category</th><th>Sub-section</th><th>Reporting to</th><th>Today</th><th>Client</th><th>Probation</th></tr></thead><tbody>
   ${rows.map(x => `<tr class="click" data-go="#staff-${x.id}"><td data-l="Name"><div style="display:flex;gap:10px;align-items:center">${avatar(x.name, 'sm', x.photo ? '/api/files/' + x.photo : '')}<div><b>${esc(x.name || 'Unnamed')}</b><div class="small muted">${esc(x.designation || '')}</div></div></div></td>
    <td data-l="Code" class="code">${esc(x.code || '—')}</td><td data-l="Category"><span class="pill" style="${CATPILL[x.category] || ''}">${esc(catName(x.category))}</span></td><td data-l="Sub-section">${esc(x.sub)}</td><td data-l="Reporting to" class="small">${esc(x.manager || '—')}</td>
    <td data-l="Today">${today(x)}</td><td data-l="Client" class="small">${esc(x.client || '—')}</td><td data-l="Probation">${x.case_status && !['done', 'closed'].includes(x.case_status) ? `<span class="pill warn">${esc(x.case_label)}</span>` : x.status !== 'Completed' ? pill(x.status) : '<span class="small muted">Confirmed / cleared</span>'}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">No one matches.</td></tr>'}</tbody></table></div></div>`, nav);
  $$('[data-ps]').forEach(b => b.onclick = () => { pFlt.sub = b.dataset.ps; vPartner(gid); });
  onBars('#psubc', i => { pFlt.sub = pFlt.sub === bySub[i].sb ? '' : bySub[i].sb; vPartner(gid); });
  $$('main .ktile .num').forEach(n => { const v = parseInt(n.firstChild?.textContent); if (n.childNodes.length === 1 && !isNaN(v) && String(v) === n.textContent.trim().replace(/^0+(?=\d)/, '')) { n.dataset.count = v; } }); countUp($('main'));
  $$('[data-pc]').forEach(b => b.onclick = () => { pFlt.cat = b.dataset.pc; vPartner(gid); });
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  if ($('#pg')) $('#pg').onchange = e => { pFlt.sub = ''; location.hash = '#' + nav + (e.target.value ? '-' + e.target.value : ''); };
  let tmr; $('#pq').oninput = e => { clearTimeout(tmr); tmr = setTimeout(() => { pFlt.q = e.target.value; vPartner(gid).then(() => { const i = $('#pq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 350); };
  $$('a.arrow[href^="#p"]').forEach(a => a.onclick = e => { const el = document.getElementById(a.getAttribute('href').slice(1)); if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth' }); } });
}

/* ================= invite joiner ================= */
function inviteJoiner() {
  modal(`<h2>Invite a new joiner</h2><p class="muted small">Creates their file and a login. They fill in the full onboarding form themselves in the Employee Portal; you review and complete it afterwards.</p>
  <form id="inv" class="grid"><label class="f">Full name<input name="name" required></label><label class="f">Personal email (their login)<input type="email" name="email" required></label>
  <div class="grid g2"><label class="f">Category<select name="category">${Object.entries(CATS).map(([k, v]) => `<option value="${k}">${v.t}</option>`).join('')}</select></label><label class="f">Date of joining<input type="date" name="doj" required value="${today()}"></label>
  <label class="f">Partner group › sub-section<select name="org" required><option value="">Select…</option>${orgOptions()}</select></label><label class="f">Designation<input name="designation"></label></div>
  <p class="err" id="ie"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Create invite</button></div></form>`,
  m => m.querySelector('#inv').onsubmit = async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try {
      const [pid, sid] = (f.org || '').split(':').map(Number);
      const { id } = await api('POST', '/api/staff', { category: f.category, status: 'Draft', doj: f.doj, partner_id: pid || null, subsection_id: sid || null, section: orgLabel(pid, sid), designation: f.designation, personal: { name: f.name, email: f.email }, contract: { status: f.category !== 'employee' ? 'Trainee (articles)' : 'Probation', start: f.doj } });
      const j = await api('POST', `/api/staff/${id}/login`, { email: f.email, role: 'joiner' });
      const msg = `Dear ${f.name},\n\nWelcome to ${S.firmName}! Please complete your onboarding form before you join:\n\nEmployee Portal: ${location.origin}/\nEmail: ${j.email}\nTemporary password: ${j.temp}\n\nYou'll need your CNIC, 2 passport-size photos, copies of your academic and professional certificates, and your bank IBAN if you already have a salary account.\n\nRegards,\nHR Department`;
      m.querySelector('.card').innerHTML = `<h2>Invite ready</h2><p>Copy this and give it to ${esc(f.name)} (for example on WhatsApp):</p><pre class="note" style="white-space:pre-wrap;font:13px/1.5 Inter">${esc(msg)}</pre>
      <div class="actions"><span></span><div style="display:flex;gap:8px"><button class="btn ghost" id="cpi">Copy</button><button class="btn" data-close>Done</button></div></div>`;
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
    const rows = all.filter(s => (!q || [s.personal?.name, s.code, s.personal?.cnic, s.personal?.father].join(' ').toLowerCase().includes(q)) && (!flt.st || s.status === flt.st) && (!flt.sec || +s.partner_id === +flt.sec) && (!flt.cat || s.category === flt.cat));
    $('#tb').innerHTML = rows.map(s => `<tr class="click" data-go="#staff-${s.id}"><td class="code">${esc(s.code || '—')}</td><td><b>${esc(s.personal?.name || 'Unnamed')}</b><br><span class="muted small">${esc(s.designation || catName(s.category))}</span></td><td>${esc(s.section || '—')}</td><td>${esc(s.contract?.status || '—')}</td><td class="nowrap">${esc(s.doj || '')}</td><td>${pill(s.status)} <span class="small muted">${pct(s)}%</span></td></tr>`).join('') || '<tr><td colspan="6" class="muted">No records match.</td></tr>';
    $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  };
  shell(`<div class="head"><div><h1>${adminUI() ? 'Staff database' : 'My team'}</h1><p class="muted">${all.length} records</p></div>${adminUI() ? '<div class="acts"><button class="btn ghost" id="invite">Invite joiner</button><a class="btn" href="#new">+ New entrant</a></div>' : ''}</div>
  <div class="card"><div class="grid g4" style="margin-bottom:12px"><input id="q" placeholder="Search name, code, CNIC" value="${esc(flt.q)}">
  <select id="fcat"><option value="">All categories</option>${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${flt.cat === k ? 'selected' : ''}>${v.t}</option>`).join('')}</select>
  <select id="fsec"><option value="">All partner groups</option>${ORG.map(p => `<option value="${p.id}" ${+flt.sec === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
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
  let pend = null;
  if (self) { await loadMyTasks(); pend = MYT; } else if (adminUI() && r.login) pend = await api('GET', '/api/tasks/user/' + r.login.id).catch(() => null);
  const pendCard = pend ? `<div class="card"><h2>${self ? 'My pending tasks' : `Pending with ${esc((p.name || 'this person').split(' ')[0])}`} ${pend.tasks.length ? `<span class="pill ${pend.tasks.some(t => t.overdue) ? 'bad' : 'warn'}">${pend.tasks.length}</span>` : ''}</h2>${myTaskHtml(pend, { compact: true, nolink: !self, who: p.name })}</div>` : '';
  const fileLinks = k => r.files.filter(f => f.kind === k).map(f => `<a href="/api/files/${f.id}" target="_blank" rel="noopener">${esc(f.name)}</a>`).join(' ') || '<span class="muted">—</span>';
  shell(`<div class="head"><div><p class="muted small">${self ? 'My profile' : 'Staff › Profile'}</p><h1>${esc(p.name || 'Unnamed joiner')}</h1></div>
  ${adminUI() ? `<div class="acts">${ME.role === 'admin' ? '<button class="btn ghost" id="del">Delete</button>' : ''}<button class="btn ghost" id="left">${r.status === 'Left' ? 'Re-activate' : 'Mark as left'}</button><button class="btn ghost" id="login">${r.login ? 'Reset login' : 'Issue login'}</button><a class="btn ghost" href="#card-${r.id}">Record card</a><details class="dd" style="display:inline-block"><summary class="btn ghost">More</summary><div class="menu" style="right:0;left:auto"><a href="#idcard-${r.id}">ID card</a><a href="#certs-${r.id}">Salary & tax certificates</a><a href="#pf-${r.id}">Provident fund</a>${['ca_trainee', 'acca'].includes(r.category) ? `<a href="#trainees-${r.id}">Articles & exams</a>` : `<a href="#cpd-${r.id}">CPD</a>`}<a href="#exits">Exits</a></div></details><a class="btn" href="#edit-${r.id}">${r.status === 'Completed' ? 'Edit file' : r.status === 'Submitted' ? 'Review & complete' : 'Continue onboarding'}</a></div>` : `<div class="acts"><a class="btn ghost" href="#card-${r.id}">My staff record card</a>${r.id === ME.staff_id && ME.role !== 'joiner' && r.status !== 'Draft' ? '<button class="btn" id="selfedit">Edit my details</button>' : ''}</div>`}</div>
  <div class="prof"><div class="card">${photo ? `<img class="photo" src="/api/files/${photo.id}" alt="">` : `<div class="photo">${esc(ini)}</div>`}
   ${self || adminUI() ? `<p style="margin:8px 0 0"><button class="btn sm ghost" id="chph">${photo ? 'Change photo' : 'Add photo'}</button></p>` : ''}
   <p style="margin:14px 0 2px" class="code">${esc(r.code || 'Code not allotted')}</p><p class="muted small" style="margin:0">${esc(r.designation || '')}${r.section ? ' · ' + esc(r.section) : ''}</p>
   <p>${pill(r.status)}</p><div class="bar"><i style="width:${pct(r)}%"></i></div><p class="small muted">${pct(r)}% of onboarding checklist</p>
   <p class="small">Login: ${r.login ? `${esc(r.login.email)} · ${ROLES[r.login.role]}` : '<span class="muted">none</span>'}</p>
   ${adminUI() ? `<p class="small">Reporting manager: ${mgr ? esc(mgr.name) : '<span class="muted">not set</span>'}</p>` : ''}
   <h3 style="margin-top:16px">Checklist</h3>${cl.map(([t, d]) => `<div class="small" style="padding:4px 0">${d ? '✓' : '○'} <span class="${d ? '' : 'muted'}">${esc(t)}</span></div>`).join('')}</div>
  <div>${pendCard}<div class="card"><h2>Personal & contact</h2><dl>
   <dt>Father's name</dt><dd>${esc(p.father || '—')}</dd><dt>Date of birth</dt><dd>${esc(p.dob || '—')}</dd>${self || adminUI() ? `<dt>CNIC</dt><dd>${esc(p.cnic || '—')}</dd>` : ''}<dt>Gender</dt><dd>${esc(p.gender || '—')}</dd>
   <dt>Mobile</dt><dd>${esc(p.mobile || '—')}</dd><dt>Personal email</dt><dd>${esc(p.email || '—')}</dd><dt>Address</dt><dd>${esc(p.address || '—')}</dd>
   <dt>Next of kin</dt><dd>${esc(r.nok?.name || '—')} ${r.nok?.relation ? '(' + esc(r.nok.relation) + ')' : ''} ${esc(r.nok?.mobile || '')}</dd></dl></div>
  <div class="card"><h2>Education & qualifications</h2><dl>${(r.education || []).filter(x => x.degree).map(x => `<dt>${esc(x.year || '')}</dt><dd>${esc(x.degree)} — ${esc(x.institute || '')}${x.grade ? ' (' + esc(x.grade) + ')' : ''}</dd>`).join('')}${(r.quals || []).filter(x => x.body).map(x => `<dt>${esc(x.body)}</dt><dd>${esc(x.status || '')}${x.papers ? ' · ' + esc(x.papers) : ''}${x.regno ? ' · Reg ' + esc(x.regno) : ''}</dd>`).join('')}${!(r.education || []).some(x => x.degree) ? '<dt>—</dt><dd class="muted">Not provided yet</dd>' : ''}</dl>
   ${(r.employment || []).some(x => x.employer) ? `<div class="sec">Previous employment</div><dl style="margin-top:0">${r.employment.filter(x => x.employer).map(x => `<dt>${esc(x.from || '')} – ${esc(x.to || '')}</dt><dd>${esc(x.designation || '')}, ${esc(x.employer)}</dd>`).join('')}</dl>` : ''}</div>
  ${self || adminUI() ? '' : '<!--'}<div class="card"><h2>Bank & insurance</h2><dl><dt>Salary account</dt><dd>${esc(r.bank?.name || '—')} ${r.bank?.iban ? '· ' + esc(r.bank.iban) : ''}</dd><dt>Account title</dt><dd>${esc(r.bank?.title || '—')}</dd><dt>GIS nominee</dt><dd>${esc([r.gis?.name, r.gis?.relation].filter(Boolean).join(' · ') || '—')}</dd></dl></div>${self || adminUI() ? '' : '-->'}
  <div class="card"><h2>Contract</h2><dl><dt>Category</dt><dd>${esc(catName(r.category))}</dd>${r.prof?.icap_crn ? `<dt>ICAP CRN</dt><dd>${esc(r.prof.icap_crn)}</dd>` : ''}${r.prof?.acca_no ? `<dt>ACCA reg. no.</dt><dd>${esc(r.prof.acca_no)}</dd>` : ''}<dt>Contractual status</dt><dd>${esc(c.status || '—')}</dd><dt>Date of joining</dt><dd>${esc(r.doj || '—')}</dd>
   <dt>Contract period</dt><dd>${esc(c.start || '—')} → ${esc(c.end || 'open-ended')}</dd><dt>Probation</dt><dd>${c.probation ? esc(c.probation) + ' months' : '—'}</dd><dt>Notice period</dt><dd>${esc(c.notice || '—')}</dd><dt>Terms</dt><dd>${esc(c.terms || '—')}</dd>
   <dt>Official email</dt><dd>${esc(r.it?.email || '—')} ${r.it?.status ? pill(r.it.status) : ''}</dd>${r.exit_date ? `<dt>Exit date</dt><dd>${esc(r.exit_date)}</dd>` : ''}</dl></div>
  <div class="card"><h2>Leave balance ${bal.some(b => b.pool) ? '' : new Date().getFullYear()}</h2><div class="bal" style="margin-top:12px">${balView(bal).map(b => `<div><b>${b.balance}</b><span class="small">${esc(b.name)}${b.pool ? ' (training period)' : ''}</span><div class="small muted">${b.taken} taken · ${b.pending} pending of ${b.entitlement}${b.breakdown ? '<br>' + esc(b.breakdown) : ''}</div></div>`).join('')}</div></div>
  <div class="card"><h2>Documents on file</h2><dl>${formsFor(r.category).map(k => `<dt>${FORMS[k]}</dt><dd>${r.files.some(f => f.kind === 'form_' + k) ? fileLinks('form_' + k) : get(r, 'forms.' + k + '.r') ? 'Received (paper)' : '<span class="muted">Pending</span>'}</dd>`).join('')}
   ${Object.entries(DOCS).map(([k, t]) => `<dt>${t}</dt><dd>${fileLinks(k)}</dd>`).join('')}</dl></div>
  ${adminUI() ? `<div class="card"><h2>Activity log</h2><ul class="tl">${r.history.map(h => `<li><b>${fmtT(h.at)}</b> · ${esc(h.user_name)} — ${esc(h.action)}${h.detail ? ': <span class="muted">' + esc(h.detail) + '</span>' : ''}</li>`).join('')}</ul></div>` : ''}</div></div>`, self ? 'me' : 'staff');
  $$('[data-nolink]').forEach(a => a.onclick = e => e.preventDefault());
  if ($('#chph')) $('#chph').onclick = () => photoCrop(r.id, () => vProfile(id, self));
  if ($('#selfedit')) $('#selfedit').onclick = () => startSelf();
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
   <label class="f">Role<select name="role">${['joiner', 'employee', 'manager', 'hr', ...(canApprove() ? ['hrmanager'] : [])].map(x => `<option value="${x}" ${(r.login?.role || (r.status === 'Completed' ? 'employee' : 'joiner')) === x ? 'selected' : ''}>${x === 'joiner' ? 'New joiner — fills the onboarding form' : ROLES[x]}</option>`).join('')}</select></label>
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
const steps = () => W?.self ? [...STEPS.filter(s => ['info', 'edu', 'work', 'docs'].includes(s.k)), { k: 'selfdone', t: 'Save' }] : STEPS.filter(s => isHR() || !s.hr);
// staff update their own details (personal, contact, next of kin, education, experience, documents)
async function startSelf() { loading('me'); const r = await api('GET', '/api/staff/' + ME.staff_id); fillDefaults(r); W = { r, step: 0, errs: [], users: [], self: true }; vWiz(); }
async function startWiz(id) {
  loading('new');
  let r;
  if (id) r = await api('GET', '/api/staff/' + id);
  else r = { category: 'employee', status: 'Draft', doj: today(), personal: {}, nok: {}, contract: { status: 'Probation', start: today(), probation: '', notice: '1 month' }, forms: {}, policies: {}, it: {}, files: [], education: [{}], quals: [], employment: [], references: [{}, {}], bank: {}, gis: {}, decl: {} };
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
  ${r.status === 'Rejected' ? `<p class="errs">Your application was not approved. ${esc(r.review?.comment || '')}</p>` : '<p>Thank you — your form has been submitted. The HR Manager will review it. When it is approved your GT staff code is issued and this login opens the Employee Portal.</p>'}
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
  if (k === 'selfdone') return `<h2>Save your details</h2><p>Press <b>Save my details</b> to update your staff file. HR is notified of what you changed.</p>
   <p class="small muted">Your designation, partner group, joining date, contract, salary and bank account are kept by HR. Ask HR to change those.</p>`;
  if (k === 'cat') return `<h2>${hr ? 'Who is joining?' : 'Welcome! Let\'s set up your staff file'}</h2><p class="muted small">${hr ? 'The category decides which forms are required.' : 'This form replaces the paper application form, staff record card, employment verification consent and GIS form. It takes about 15 minutes. Your answers are saved each time you press Next, so you can stop and come back.'}</p>
   ${hr ? `<div class="opt" style="margin:14px 0">${Object.entries(CATS).map(([c, v]) => `<label class="${r.category === c ? 'on' : ''}"><input type="radio" name="cat" value="${c}" ${r.category === c ? 'checked' : ''}><b>${v.t}</b><div class="small muted">${v.d}</div></label>`).join('')}</div>`
     : `<div class="note" style="margin:14px 0"><b>Registering as: ${esc(catName(r.category))}</b><br>${esc(CATS[r.category]?.d || '')}<br><span class="small">You will need: ${esc((CATS[r.category]?.crit || []).join(' · '))}</span></div>`}
   ${CATS[r.category]?.reg ? `<div style="max-width:420px;margin-bottom:14px">${fld(esc(CATS[r.category].regLabel) + ' *', 'prof.' + CATS[r.category].reg)}</div>` : ''}
   <div class="grid g3">${fld(hr ? 'Date of joining *' : 'Expected joining date *', 'doj', 'date')}${!hr ? '' : ORG.length ? `<label class="f">Partner group › sub-section *<select id="orgsel"><option value="">Select…</option>${orgOptions(r.partner_id, r.subsection_id)}</select></label>` : fld('Section *', 'section')}${fld(hr ? 'Designation' : 'Position applied for', 'designation')}</div>
   ${!hr ? '<p class="small muted">The HR Manager assigns your partner group and sub-section when approving your form.</p>' : ''}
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
  if (k === 'bank') return `<h2>Bank account & insurance nominee</h2><div class="sec">Salary account <span class="muted">(optional — leave blank if the salary account will be opened after joining; HR adds it later in Payroll)</span></div><div class="grid g3">
   ${fld('Bank name', 'bank.name')}${fld('Account title', 'bank.title')}${fld('Branch', 'bank.branch')}</div>
   <div class="grid g2" style="margin-top:14px">${fld('IBAN (24 characters)', 'bank.iban', 'text', 'placeholder="PK36SCBL0000001123456702" maxlength="29"')}${fld('NTN (if any)', 'bank.ntn')}</div>
   <div class="sec">Group insurance (GIS) nominee</div><p class="small muted" style="margin-top:0">The person who receives the insurance benefit.</p><div class="grid g3">
   ${fld('Nominee name *', 'gis.name')}${fld('Relation *', 'gis.relation')}${fld('Nominee CNIC', 'gis.cnic', 'text', 'inputmode="numeric" maxlength="15"')}${fld('Nominee mobile', 'gis.mobile', 'tel')}${fld('Share (%)', 'gis.share', 'number', 'min="0" max="100"')}</div>`;
  if (k === 'contract') return `<h2>Contract terms</h2><div class="grid g3">
   ${sel('Contractual status *', 'contract.status', STATUSES)}${fld('Contract start', 'contract.start', 'date')}${fld('Contract end (if fixed term)', 'contract.end', 'date')}
   ${fld('Probation (months)', 'contract.probation', 'number', 'min="0" placeholder="Blank = 3 (2 for CA trainees)"')}${fld('Notice period', 'contract.notice')}</div>
   <label class="f" style="margin-top:14px">Other contract terms<textarea rows="3" data-f="contract.terms">${esc(r.contract?.terms || '')}</textarea></label>`;
  if (k === 'forms') return `<h2>Paper forms</h2><p class="muted small">Forms the joiner completed online count automatically. Upload a scan or tick only for forms received on paper.</p>
   ${formsFor(r.category).map(f => `<div class="row"><div><b>${FORMS[f]}</b><input type="file" data-up="form_${f}" accept=".pdf,image/*">${fileList('form_' + f)}</div>
   ${formOnline(r, f) ? '<span class="pill ok">Completed online</span>' : `<label class="chk"><input type="checkbox" data-c="forms.${f}.r" ${get(r, 'forms.' + f + '.r') || cnt('form_' + f) ? 'checked' : ''}>Received</label>`}</div>`).join('')}`;
  if (k === 'docs') return `<h2>Documents</h2><p class="muted small">All academic and professional documents, CNIC (both sides) and 2 passport-size photographs. PDF or image, up to 5 MB each.</p>
   ${Object.entries(docsFor(r.category)).map(([d, t]) => `<div class="row"><div><b>${t}</b><input type="file" data-up="${d}" accept="${d === 'photo' ? 'image/*' : '.pdf,image/*'}" ${['academic', 'professional', 'photo'].includes(d) ? 'multiple' : ''}>${fileList(d)}</div><span class="pill ${cnt(d) >= (d === 'photo' ? 2 : 1) ? 'ok' : ''}">${d === 'photo' ? cnt(d) + '/2' : cnt(d)}</span></div>`).join('')}`;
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
    <div class="note" style="margin-top:12px"><b>Request for IT (${esc(S.itEmail)})</b><pre id="itmsg" style="white-space:pre-wrap;margin:8px 0;font:13px/1.5 Inter">${esc(itText(r))}</pre><button class="btn sm" id="copyit">Copy request</button></div>`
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
  if (CATS[r.category]?.reg && !c('prof_reg')) e.push(`Upload your ${CATS[r.category].reg === 'acca_no' ? 'ACCA registration / status report' : 'ICAP registration (CRN) & articleship letter'} (Documents step).`);
  if (!r.decl.truth || !r.decl.evc) e.push('Tick both declarations.');
  if ((r.decl.sign || '').trim().toLowerCase() !== (r.personal.name || '').trim().toLowerCase()) e.push('Type your full name exactly as entered in Personal details to sign.');
  return e;
}
function validate(k) {
  const r = W.r, p = r.personal || {}, e = [];
  if (k === 'cat') { if (!r.doj) e.push('Date of joining is required.'); if (isHR() && !r.section) e.push('Select the partner group and sub-section.'); const t = CATS[r.category]; if (t?.reg && !/^[A-Za-z0-9\-\/]{4,20}$/.test(r.prof?.[t.reg] || '')) e.push(`Enter your ${t.regLabel}.`); }
  if (k === 'info') {
    [['name', 'Full name'], ['father', "Father's name"], ['dob', 'Date of birth'], ['mobile', 'Mobile'], ['address', 'Address']].forEach(([f, t]) => { if (!p[f]) e.push(t + ' is required.'); });
    if (!/^\d{5}-\d{7}-\d$/.test(p.cnic || '')) e.push('CNIC must be in the format 12345-1234567-1.');
    if (!r.nok?.name || !r.nok?.mobile) e.push('Next of kin name and mobile are required.');
  }
  if (k === 'contract' && !r.contract?.status) e.push('Select a contractual status.');
  if (k === 'edu' && !(r.education || []).some(x => x.degree && x.institute)) e.push('Add at least one education record (degree and institution).');
  if (k === 'bank') {
    if (r.bank?.iban && !/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(r.bank.iban)) e.push('IBAN must be 24 characters, starting with PK (e.g. PK36SCBL0000001123456702), or leave it blank.');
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
  shell(`<div class="head"><div><p class="muted small">${W.self ? 'Update my details' : hr ? (r.id ? 'Onboarding file' : 'New entrant') : 'My onboarding'}</p><h1>${esc(r.personal?.name || 'New joiner')}</h1></div><span class="pill">${pct(r)}% complete</span></div>
  <div class="wiz"><ol class="steps">${st.map((s, i) => `<li data-s="${i}" class="${i === W.step ? 'on' : i < W.step ? 'done' : ''}"><span>${i + 1}</span><b>${s.t}</b></li>`).join('')}</ol>
  <div class="card">${r.review?.action === 'return' && r.status === 'Draft' ? `<div class="errs" style="background:#fdf0dc;color:var(--warn)"><b>Returned by ${esc(r.review.by)} for changes:</b> ${esc(r.review.comment)}<br><span class="small">Please fix this and submit again.</span></div>` : ''}${W.errs.length ? `<div class="errs">${W.errs.map(esc).join('<br>')}</div>` : ''}${stepHtml(cur.k)}
  <div class="actions"><div style="display:flex;gap:8px">${W.step ? '<button class="btn ghost" id="back">Back</button>' : ''}<button class="btn ghost" id="draft">Save</button></div>
  ${W.step < st.length - 1 ? '<button class="btn" id="next">Next</button>' : `<button class="btn" id="done">${W.self ? 'Save my details' : hr ? 'Save record' : 'Submit to HR'}</button>`}</div></div></div>`, W.self ? 'me' : hr ? (r.id ? 'staff' : 'new') : 'my');
  bindWiz();
}
async function go(i) {
  const st = steps();
  if (i > W.step && !W.self) { const e = st.slice(W.step, i).flatMap(s => validate(s.k)); if (e.length) { W.errs = e; return vWiz(); } }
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
  if ($('#orgsel')) $('#orgsel').onchange = e => { const [pid, sid] = e.target.value.split(':').map(Number); r.partner_id = pid || null; r.subsection_id = sid || null; r.section = orgLabel(pid, sid); };
  $$('[data-add]').forEach(b => b.onclick = () => { r[b.dataset.add].push({}); vWiz(); });
  $$('[data-del]').forEach(b => b.onclick = () => { const [k2, i] = b.dataset.del.split('.'); r[k2].splice(+i, 1); vWiz(); });
  if ($('#prev')) $('#prev').onclick = e => { e.preventDefault(); modal(`<div style="max-height:75vh;overflow:auto">${cardHtml(r)}</div><div class="actions"><span></span><button class="btn" data-close>Close</button></div>`); };
  $$('input[name=cat]').forEach(i => i.onchange = () => { r.category = i.value; if (i.value !== 'employee') r.contract.status = 'Trainee (articles)'; vWiz(); });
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
    if (W.self) { await persist(); W = null; toast('Your details are saved'); if (location.hash === '#me') render(); else location.hash = '#me'; window.scrollTo(0, 0); return; }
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
     ${b.map(s => `<tr><td><b>${esc(s.name || 'Unnamed')}</b> <span class="muted small code">${esc(s.code || '')}</span></td>${allT.map(([id]) => { const x = s.balances.find(y => y.type_id === id); return `<td class="num">${x ? `${x.balance} <span class="muted small">/ ${x.entitlement}${x.pool ? '*' : ''}</span>` : '—'}</td>`; }).join('')}</tr>`).join('')}</tbody></table><p class="small muted">Remaining / yearly entitlement for ${new Date().getFullYear()}. Pending requests are already deducted. * CA trainees: one ICAP allowance for the whole training period, shared by exam, sick and casual leave, so the same remaining figure shows under each.</p></div>`;
  } else if (leaveTab === 'hol') {
    const h = await api('GET', '/api/holidays');
    body = `<div class="card" style="max-width:720px"><form id="hf" class="grid g3" style="align-items:end"><label class="f">Date<input type="date" name="date" required></label><label class="f">Holiday<input name="name" required placeholder="Quaid-e-Azam Day"></label><button class="btn">Add holiday</button></form>
     <table style="margin-top:14px"><tbody>${h.map(x => `<tr><td class="nowrap">${esc(x.date)}</td><td>${esc(x.name)}</td><td class="right"><button class="btn sm ghost" data-hd="${x.id}">Remove</button></td></tr>`).join('') || '<tr><td class="muted">No holidays added. Public holidays are not counted as leave days.</td></tr>'}</tbody></table></div>`;
  } else {
    const t = await api('GET', '/api/leave/types');
    body = `<div class="card scroll"><table><thead><tr><th>Leave type</th><th class="num">Days / year</th><th>Paid</th><th>Only for</th><th title="For CA trainees these types all come out of the one ICAP allowance">Counts toward ICAP allowance</th><th>Active</th><th></th></tr></thead><tbody>
     ${t.map(x => `<tr data-lt="${x.id}"><td><input name="name" value="${esc(x.name)}"></td><td><input name="days" type="number" min="0" value="${+x.days}" style="max-width:100px"></td><td><input type="checkbox" name="paid" ${x.paid ? 'checked' : ''}></td>
     <td><select name="category"><option value="">All staff</option>${[...Object.entries(CATS).map(([k, v]) => [k, v.t + ' only']), ['ca_trainee,acca', 'CA trainees + ACCA'], ['employee,acca', 'Employees + ACCA']].map(([k, v]) => `<option value="${k}" ${x.category === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td><td><input type="checkbox" name="trainee_pool" ${x.trainee_pool !== false ? 'checked' : ''}></td><td><input type="checkbox" name="active" ${x.active ? 'checked' : ''}></td><td><button class="btn sm" data-lsave>Save</button></td></tr>`).join('')}
     <tr data-lt=""><td><input name="name" placeholder="New leave type"></td><td><input name="days" type="number" min="0" value="0" style="max-width:100px"></td><td><input type="checkbox" name="paid" checked></td><td><select name="category"><option value="">All staff</option>${[...Object.entries(CATS).map(([k, v]) => [k, v.t + ' only']), ['ca_trainee,acca', 'CA trainees + ACCA'], ['employee,acca', 'Employees + ACCA']].map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></td><td><input type="checkbox" name="trainee_pool" checked></td><td></td><td><button class="btn sm" data-lsave>Add</button></td></tr></tbody></table>
     <p class="small muted">Defaults follow common Pakistani practice (14 annual, 10 casual, 8 sick). Adjust to your firm's policy. Unpaid leave is deducted in payroll. CA trainees do not get these yearly figures: every paid type ticked "Counts toward ICAP allowance" comes out of one allowance for the whole training period (set in Trainees › Requirements, default 130 days).</p></div>`;
  }
  shell(`<div class="head"><h1>Leave management</h1><div class="acts"><button class="btn" id="onb">Record leave for staff</button></div></div>
  <div class="tabs" style="margin-bottom:14px;max-width:760px">${tabs.map(([k, t]) => `<button class="${leaveTab === k ? 'on' : ''}" data-lt-tab="${k}">${t}</button>`).join('')}</div>${body}`, 'leave');
  $$('[data-lt-tab]').forEach(b => b.onclick = () => { leaveTab = b.dataset.ltTab; vLeaveHR(); });
  bindDecide('/api/leave/requests', vLeaveHR);
  if ($('#hf')) $('#hf').onsubmit = guard(async e => { e.preventDefault(); await api('POST', '/api/holidays', Object.fromEntries(new FormData(e.target))); vLeaveHR(); });
  $$('[data-hd]').forEach(b => b.onclick = guard(async () => { await api('DELETE', '/api/holidays/' + b.dataset.hd); vLeaveHR(); }));
  $$('[data-lsave]').forEach(b => b.onclick = guard(async () => { const tr = b.closest('tr'), g = n => tr.querySelector(`[name=${n}]`);
    await api('POST', '/api/leave/types', { id: tr.dataset.lt ? +tr.dataset.lt : null, name: g('name').value, days: g('days').value, paid: g('paid').checked, category: g('category').value, trainee_pool: g('trainee_pool').checked, active: g('active') ? g('active').checked : true }); toast('Saved'); vLeaveHR(); }));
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
/* CA trainees: pooled leave types (ICAP allowance for the whole training period) are shown as one balance */
function balView(bal) {
  const paid = bal.filter(b => b.paid), pool = paid.filter(b => b.pool);
  if (!pool.length) return paid;
  const sum = k => pool.reduce((a, b) => a + (+b[k] || 0), 0);
  return [{ name: 'ICAP leave allowance', pool: true, balance: pool[0].balance, taken: sum('taken'), pending: sum('pending'), entitlement: pool[0].entitlement,
    breakdown: pool.filter(b => b.taken + b.pending).map(b => `${b.name.replace(/ leave$/i, '')} ${b.taken + b.pending}`).join(' · ') }, ...paid.filter(b => !b.pool)];
}
async function vMyLeave() {
  loading('myleave');
  const [bal, rows] = await Promise.all([api('GET', '/api/leave/balance/' + ME.staff_id), api('GET', '/api/leave/requests?scope=mine')]);
  const pooled = bal.some(b => b.pool);
  shell(`<div class="head"><div><h1>My leave</h1><p class="muted">${pooled ? 'As a CA trainee, ICAP allows one leave allowance for your whole training period. Exam, sick and casual leave all come out of it.' : new Date().getFullYear() + ' balances'}</p></div><div class="acts"><button class="btn" id="apply">Apply for leave</button></div></div>
  <div class="bal">${balView(bal).map(b => `<div><b>${b.balance}</b><span class="small">${esc(b.name)}${b.pool ? ' <span class="muted">(whole training period)</span>' : ''}</span><div class="small muted">${b.taken} taken · ${b.pending} pending of ${b.entitlement}${b.breakdown ? '<br>' + esc(b.breakdown) : ''}</div></div>`).join('')}</div>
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

/* ================= payroll (pk-accounting rules) ================= */
let payTab = 'runs';
const RUN_ST = { draft: 'Being prepared', pending: 'Waiting for approval', approved: 'Approved', paid: 'Paid' };
const runPill = s => `<span class="pill ${s === 'paid' || s === 'approved' ? 'ok' : 'warn'}">${RUN_ST[s] || esc(s)}</span>`;
const DAY_RATES = { thirty: 'Gross ÷ 30', calendar: 'Gross ÷ days in the month', working: 'Gross ÷ working days in the month' };
const METHODS = { bank: 'Bank transfer', cheque: 'Cheque', cash: 'Cash' };
const BONUS_KINDS = { performance: 'Performance bonus', project: 'Project completion bonus', festival: 'Festival bonus', other: 'Other one-off payment' };
const ADV_CATS = { vehicle: 'Motor vehicle purchase or registration', token: 'Motor vehicle token tax', electricity: 'Electricity bill', telephone: 'Telephone or mobile', internet: 'Internet', property: 'Property purchase or transfer', other: 'Other' };
const r2 = x => Math.round((+x + Number.EPSILON) * 100) / 100;
const mny = n => (+n || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const thisMonth = () => today().slice(0, 7);
const staffOpts = (list, sel) => list.map(s => `<option value="${s.id}" ${+sel === s.id ? 'selected' : ''}>${esc(s.code || '—')} · ${esc(s.name || '')}</option>`).join('');

async function vPayroll() {
  loading('payroll');
  const tabs = [['runs', 'Payroll runs'], ['sal', 'Salaries'], ['loans', 'Loans & advances'], ['bonus', 'Bonuses'], ['tax', 'Income tax'], ['setup', 'Pay items & settings']];
  let body = '', after = () => {};
  if (payTab === 'runs') {
    const runs = await api('GET', '/api/payroll/runs');
    const d = new Date(), last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    body = `<div class="card" style="max-width:640px"><h2>Prepare a payroll</h2><form id="nr" class="grid g3" style="align-items:end;margin-top:12px">
      <label class="f">Month<input type="month" name="month" value="${thisMonth()}" required></label><label class="f">Salary date<input type="date" name="pay_date" value="${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(last.getDate())}" required></label><button class="btn">Work out payroll</button></form>
      <p class="small muted">Works out everyone employed in the month from their salary, part-month days, unpaid leave and absence, provident fund, EOBI, social security, income tax, loans, bonuses and approved reimbursement claims. It goes HR → approval → paid.</p></div>
      <div class="card scroll"><h2>Payroll runs</h2><table class="stack"><thead><tr><th>Month</th><th>Status</th><th class="num">Employees</th><th class="num">Net pay</th><th class="num">Cost to firm</th><th>Salary date</th></tr></thead><tbody>
      ${runs.map(r => `<tr class="click" data-go="#payroll-${r.id}"><td><b>${esc(r.month)}</b></td><td>${runPill(r.status)}</td><td class="num">${r.staff}</td><td class="num">${rs(r.net)}</td><td class="num">${rs(r.cost)}</td><td class="nowrap">${esc(r.pay_date)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No payroll yet.</td></tr>'}</tbody></table></div>`;
    after = () => { $('#nr').onsubmit = guard(async e => { e.preventDefault(); const j = await api('POST', '/api/payroll/runs', Object.fromEntries(new FormData(e.target))); location.hash = '#payroll-' + j.id; }); };
  } else if (payTab === 'sal') {
    const st = await api('GET', '/api/payroll/staff');
    body = `<div class="card scroll"><table class="stack"><thead><tr><th>Code</th><th>Name</th><th class="num">Monthly gross now</th><th>Latest salary from</th><th>Paid by</th><th>PF · EOBI · SS</th><th></th></tr></thead><tbody>
      ${st.map(s => `<tr class="click" data-go="#pstaff-${s.id}"><td class="code">${esc(s.code || '—')}</td><td><b>${esc(s.name || '')}</b><br><span class="small muted">${esc(s.designation || '')}${s.status === 'Left' ? ' · left ' + esc(s.exit_date || '') : ''}</span></td>
      <td class="num">${s.current_gross ? rs(s.current_gross) : '<span class="muted">—</span>'}</td><td>${s.latest ? esc(s.latest.effective_from.slice(0, 7)) + ' · ' + rs(s.latest.gross) : '<span class="pill warn">No salary</span>'}</td>
      <td>${METHODS[s.pay.method || 'bank']}${(s.pay.method || 'bank') === 'bank' && !s.bank.iban ? ' <span class="pill warn">no IBAN</span>' : ''}</td><td class="small">${[s.pay.in_pf && 'PF', s.pay.in_eobi && 'EOBI', s.pay.in_sessi && 'SS'].filter(Boolean).join(' · ') || '—'}</td><td class="right"><span class="small muted">Open ›</span></td></tr>`).join('') || '<tr><td colspan="7" class="muted">No staff yet. Complete an onboarding file first.</td></tr>'}</tbody></table></div>`;
  } else if (payTab === 'loans') {
    const [loans, st] = await Promise.all([api('GET', '/api/payroll/loans'), api('GET', '/api/payroll/staff')]);
    body = `<div class="head" style="margin-bottom:10px"><p class="muted" style="margin:0">Recovered from salary in monthly instalments, from the month chosen, once paid out.</p><button class="btn" id="nl">+ Loan or advance</button></div>
      <div class="card scroll"><table class="stack"><thead><tr><th>Staff</th><th>Kind</th><th class="num">Amount</th><th class="num">Instalment</th><th>From</th><th class="num">Recovered</th><th class="num">Balance</th><th>Paid out</th><th></th></tr></thead><tbody>
      ${loans.map(l => `<tr><td><b>${esc(l.staff_name)}</b> <span class="small muted code">${esc(l.code || '')}</span></td><td>${l.kind === 'advance' ? 'Salary advance' : 'Loan'}</td><td class="num">${rs(l.amount)}</td><td class="num">${rs(l.instalment)}</td><td>${esc(l.first_month)}</td><td class="num">${rs(l.recovered)}</td><td class="num"><b>${rs(l.amount - l.recovered)}</b></td>
      <td>${l.is_opening ? '<span class="pill grey">Opening balance</span>' : l.paid_on ? esc(l.paid_on) : '<span class="pill warn">Not paid out</span>'}</td><td class="nowrap">${!l.paid_on && !l.is_opening ? `<button class="btn sm ghost" data-lp="${l.id}">Paid out</button>` : ''} ${!l.recovered ? `<button class="btn sm ghost" data-ld="${l.id}">Delete</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">No loans or advances.</td></tr>'}</tbody></table>
      <p class="small muted">Not recovered until it is marked paid out (or entered as an opening balance).</p></div>`;
    after = () => {
      $('#nl').onclick = () => modal(`<h2>Loan or salary advance</h2><form id="lf" class="grid"><label class="f">Staff<select name="staff_id" required><option value="">Select…</option>${staffOpts(st)}</select></label>
        <div class="grid g2"><label class="f">Kind<select name="kind"><option value="advance">Salary advance</option><option value="loan">Loan</option></select></label><label class="f">Recover from (month)<input type="month" name="first_month" value="${thisMonth()}" required></label>
        <label class="f">Amount (Rs)<input type="number" name="amount" min="1" step="0.01" required></label><label class="f">Monthly instalment (Rs)<input type="number" name="instalment" min="1" step="0.01" required></label>
        <label class="f">Approved by<input name="approved_by" required></label><label class="f">Reference<input name="reference"></label><label class="f">Paid out on<input type="date" name="paid_on"></label></div>
        <label class="chk"><input type="checkbox" name="is_opening">Opening balance (paid out before this system started)</label><p class="err" id="le"></p>
        <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
        (m, close) => m.querySelector('#lf').onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.is_opening = !!d.is_opening;
          try { await api('POST', '/api/payroll/loans', d); close(); toast('Saved'); vPayroll(); } catch (er) { m.querySelector('#le').textContent = er.message; } });
      $$('[data-lp]').forEach(b => b.onclick = () => modal(`<h2>Paid out</h2><form id="pf" class="grid"><label class="f">Date paid<input type="date" name="paid_on" value="${today()}" required></label><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
        (m, close) => m.querySelector('#pf').onsubmit = guard(async e => { e.preventDefault(); await api('POST', `/api/payroll/loans/${b.dataset.lp}/paid`, Object.fromEntries(new FormData(e.target))); close(); vPayroll(); })));
      $$('[data-ld]').forEach(b => b.onclick = () => ask('Delete this loan?', async () => { await api('DELETE', '/api/payroll/loans/' + b.dataset.ld); vPayroll(); }, 'Delete'));
    };
  } else if (payTab === 'bonus') {
    const [rows, st] = await Promise.all([api('GET', '/api/payroll/bonuses'), api('GET', '/api/payroll/staff')]);
    body = `<div class="head" style="margin-bottom:10px"><p class="muted" style="margin:0">Bonuses and other one-off payments are paid with the chosen month's payroll.</p><button class="btn" id="nb">+ Bonus / one-off payment</button></div>
      <div class="card scroll"><table class="stack"><thead><tr><th>Month</th><th>Staff</th><th>Kind</th><th class="num">Amount</th><th>Taxable</th><th>Approved by</th><th></th></tr></thead><tbody>
      ${rows.map(b => `<tr><td>${esc(b.month)}</td><td><b>${esc(b.staff_name)}</b> <span class="small muted code">${esc(b.code || '')}</span></td><td>${BONUS_KINDS[b.kind] || esc(b.kind)}<div class="small muted">${esc(b.notes || '')}</div></td><td class="num">${rs(b.amount)}</td><td>${b.taxable ? 'Yes' : 'No'}</td><td>${esc(b.approved_by)}</td><td><button class="btn sm ghost" data-bd="${b.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">None yet.</td></tr>'}</tbody></table></div>`;
    after = () => {
      $('#nb').onclick = () => modal(`<h2>Bonus or one-off payment</h2><form id="bf" class="grid"><label class="f">Staff<select name="staff_id" required><option value="">Select…</option>${staffOpts(st)}</select></label>
        <div class="grid g2"><label class="f">Paid with the payroll of<input type="month" name="month" value="${thisMonth()}" required></label><label class="f">Kind<select name="kind">${Object.entries(BONUS_KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="f">Amount (Rs)<input type="number" name="amount" min="1" step="0.01" required></label><label class="f">Approved by<input name="approved_by" required></label></div>
        <label class="chk"><input type="checkbox" name="taxable" checked>Taxable</label><label class="f">Notes<input name="notes"></label><p class="err" id="be"></p>
        <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
        (m, close) => m.querySelector('#bf').onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.taxable = !!d.taxable;
          try { await api('POST', '/api/payroll/bonuses', d); close(); toast('Saved'); vPayroll(); } catch (er) { m.querySelector('#be').textContent = er.message; } });
      $$('[data-bd]').forEach(b => b.onclick = () => ask('Delete this payment?', async () => { await api('DELETE', '/api/payroll/bonuses/' + b.dataset.bd); vPayroll(); }, 'Delete'));
    };
  } else if (payTab === 'tax') {
    const [years, adj, st] = await Promise.all([api('GET', '/api/payroll/tax-years'), api('GET', '/api/payroll/tax-adjustments'), api('GET', '/api/payroll/staff')]);
    body = `<div class="head" style="margin-bottom:10px"><h2>Salary tax slabs</h2><button class="btn ghost" id="ny">+ Tax year</button></div>
      ${years.map(y => `<div class="card"><div class="head" style="margin:0 0 8px"><div><h3>${esc(y.name)} ${y.verified ? '<span class="pill ok">Checked by a tax adviser</span>' : '<span class="pill warn">Not yet checked by an adviser</span>'}</h3><p class="small muted" style="margin:4px 0 0">${esc(y.start_date)} to ${esc(y.end_date)} · ${esc(y.legal_reference || '')} ${y.source_url ? `· <a href="${esc(y.source_url)}" target="_blank" rel="noopener">source</a>` : ''}</p></div><button class="btn sm ghost" data-ye="${y.id}">Edit</button></div>
      <div class="scroll"><table><thead><tr><th class="num">Annual taxable salary above</th><th class="num">Up to</th><th class="num">Fixed tax</th><th class="num">Plus % of amount above</th></tr></thead><tbody>${y.slabs.map(s => `<tr><td class="num">${mny(s.from_amount)}</td><td class="num">${s.to_amount === null ? '—' : mny(s.to_amount)}</td><td class="num">${mny(s.fixed_tax)}</td><td class="num">${+s.rate_pct}%</td></tr>`).join('')}</tbody></table></div></div>`).join('') || '<div class="card muted">No tax years yet.</div>'}
      <div class="head" style="margin:22px 0 10px"><div><h2>Tax already paid</h2><p class="small muted" style="margin:4px 0 0">Salary and tax from a previous employer this tax year, and advance tax paid elsewhere (certificates) that is taken off salary tax.</p></div><button class="btn ghost" id="na">+ Record</button></div>
      <div class="card scroll"><table class="stack"><thead><tr><th>Staff</th><th>Tax year</th><th>Kind</th><th class="num">Taxable salary</th><th class="num">Tax</th><th>From month</th><th>Reference</th><th></th></tr></thead><tbody>
      ${adj.map(a => `<tr><td><b>${esc(a.staff_name)}</b></td><td class="small">${esc(a.year_name)}</td><td>${a.kind === 'previous' ? 'Previous employer' : 'Advance tax: ' + (ADV_CATS[a.category] || esc(a.category))}</td><td class="num">${a.kind === 'previous' ? rs(a.taxable_income) : '—'}</td><td class="num">${rs(a.tax)}</td><td>${esc(a.adjust_from || '—')}</td><td class="small">${esc(a.reference)}</td><td><button class="btn sm ghost" data-ad="${a.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">None recorded.</td></tr>'}</tbody></table></div>`;
    after = () => {
      const yearForm = y => modal(`<h2>${y ? 'Edit' : 'New'} tax year</h2><form id="yf" class="grid"><label class="f">Name<input name="name" required value="${esc(y?.name || '')}" placeholder="Tax year 2028 salary slabs"></label>
        <div class="grid g2"><label class="f">Starts<input type="date" name="start_date" required value="${esc(y?.start_date || '')}"></label><label class="f">Ends<input type="date" name="end_date" required value="${esc(y?.end_date || '')}"></label></div>
        <label class="f">Legal reference<input name="legal_reference" value="${esc(y?.legal_reference || '')}"></label><label class="f">Link to the official source<input name="source_url" type="url" value="${esc(y?.source_url || '')}"></label>
        <label class="chk"><input type="checkbox" name="verified" ${y?.verified ? 'checked' : ''}>Checked by a tax adviser</label>
        <table><thead><tr><th>Above</th><th>Up to</th><th>Fixed tax</th><th>%</th><th></th></tr></thead><tbody id="sl">${(y?.slabs || [{ from_amount: 0, to_amount: null, fixed_tax: 0, rate_pct: 0 }]).map(s => `<tr><td><input type="number" value="${s.from_amount}"></td><td><input type="number" value="${s.to_amount ?? ''}"></td><td><input type="number" value="${s.fixed_tax}"></td><td><input type="number" step="0.0001" value="${s.rate_pct}"></td><td><button type="button" class="btn sm ghost" data-rs>×</button></td></tr>`).join('')}</tbody></table>
        <div><button type="button" class="btn sm ghost" id="as">+ Slab</button></div><p class="err" id="ye"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
        (m, close) => { const sl = m.querySelector('#sl');
          m.querySelector('#as').onclick = () => sl.insertAdjacentHTML('beforeend', '<tr><td><input type="number"></td><td><input type="number"></td><td><input type="number" value="0"></td><td><input type="number" step="0.0001" value="0"></td><td><button type="button" class="btn sm ghost" data-rs>×</button></td></tr>');
          sl.onclick = e => { if (e.target.matches('[data-rs]')) e.target.closest('tr').remove(); };
          m.querySelector('#yf').onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.verified = !!d.verified; d.id = y?.id;
            d.slabs = [...sl.rows].map(r => { const v = [...r.querySelectorAll('input')].map(i => i.value); return { from_amount: v[0], to_amount: v[1], fixed_tax: v[2], rate_pct: v[3] }; }).filter(s => s.from_amount !== '');
            try { await api('POST', '/api/payroll/tax-years', d); close(); toast('Saved'); vPayroll(); } catch (er) { m.querySelector('#ye').textContent = er.message; } }; });
      $('#ny').onclick = () => yearForm(null);
      $$('[data-ye]').forEach(b => b.onclick = () => yearForm(years.find(y => y.id === +b.dataset.ye)));
      $('#na').onclick = () => modal(`<h2>Tax already paid</h2><form id="af" class="grid"><label class="f">Staff<select name="staff_id" required><option value="">Select…</option>${staffOpts(st)}</select></label>
        <div class="grid g2"><label class="f">Tax year<select name="year_id">${years.map(y => `<option value="${y.id}">${esc(y.name)}</option>`).join('')}</select></label><label class="f">Kind<select name="kind" id="ak"><option value="elsewhere">Advance tax paid elsewhere (certificate)</option><option value="previous">Salary and tax from a previous employer</option></select></label></div>
        <div class="grid g2" id="adv"><label class="f">What the tax was paid on<select name="category">${Object.entries(ADV_CATS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label><label class="f">Adjust from (payroll month)<input type="month" name="adjust_from" value="${thisMonth()}"></label><label class="f">Amount of the transaction (record only)<input type="number" name="transaction_amount"></label></div>
        <div id="prv" hidden><label class="f">Taxable salary paid by the previous employer<input type="number" name="taxable_income"></label></div>
        <div class="grid g2"><label class="f">Tax paid (Rs)<input type="number" name="tax" min="0" step="0.01" required></label><label class="f">Certificate date<input type="date" name="certificate_date"></label></div>
        <label class="f">Certificate / receipt number and who collected it<input name="reference" required></label><p class="err" id="ae"></p>
        <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
        (m, close) => { const k = m.querySelector('#ak'); k.onchange = () => { m.querySelector('#adv').hidden = k.value !== 'elsewhere'; m.querySelector('#prv').hidden = k.value !== 'previous'; };
          m.querySelector('#af').onsubmit = async e => { e.preventDefault(); try { await api('POST', '/api/payroll/tax-adjustments', Object.fromEntries(new FormData(e.target))); close(); toast('Saved'); vPayroll(); } catch (er) { m.querySelector('#ae').textContent = er.message; } }; });
      $$('[data-ad]').forEach(b => b.onclick = () => ask('Delete this record?', async () => { await api('DELETE', '/api/payroll/tax-adjustments/' + b.dataset.ad); vPayroll(); }, 'Delete'));
    };
  } else {
    const { settings: P, items } = await api('GET', '/api/payroll/settings');
    const itemSel = (name, v) => `<select name="${name}"><option value="">—</option>${items.map(i => `<option value="${i.id}" ${+v === i.id ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select>`;
    const num = (name, label, step = '0.001') => `<label class="f">${label}<input type="number" step="${step}" name="${name}" value="${P[name] ?? ''}"></label>`;
    body = `<div class="card"><h2>Pay items</h2><p class="small muted">The parts of a monthly salary. Each firm names its own; how each is taxed is for your adviser to confirm.</p><div class="scroll"><table><thead><tr><th>Name</th><th>Order on payslip</th><th>Taxable</th><th>Tax-free up to (% of basic)</th><th>In use</th><th></th></tr></thead><tbody>
      ${items.map(i => `<tr data-pi="${i.id}"><td><input name="name" value="${esc(i.name)}"></td><td><input type="number" name="sort_order" value="${i.sort_order}" style="max-width:90px"></td><td><input type="checkbox" name="taxable" ${i.taxable ? 'checked' : ''}></td><td><input type="number" step="0.001" name="tax_free_pct_basic" value="${i.tax_free_pct_basic ?? ''}" style="max-width:120px"></td><td><input type="checkbox" name="active" ${i.active ? 'checked' : ''}></td><td><button class="btn sm" data-ps>Save</button></td></tr>`).join('')}
      <tr data-pi=""><td><input name="name" placeholder="New pay item"></td><td><input type="number" name="sort_order" value="${(items.length + 1) * 10}" style="max-width:90px"></td><td><input type="checkbox" name="taxable" checked></td><td><input type="number" step="0.001" name="tax_free_pct_basic" style="max-width:120px"></td><td></td><td><button class="btn sm" data-ps>Add</button></td></tr></tbody></table></div>
      <p class="small muted">Example: medical allowance tax-free up to 10% of basic. Needs the basic salary pay item chosen below.</p></div>
      <form id="psf" class="card grid"><h2>Payroll settings</h2>
      <div class="sec" style="margin:4px 0 0">Automatic salary split (optional) — enter a gross and it is split by these %</div>
      <div class="grid g3"><label class="f">Basic salary pay item${itemSel('basic_item', P.basic_item)}</label>${num('basic_pct', 'Basic % of gross')}<span></span>
      <label class="f">House rent pay item${itemSel('house_rent_item', P.house_rent_item)}</label>${num('house_rent_pct', 'House rent % of gross')}<span></span>
      <label class="f">Utilities pay item${itemSel('utilities_item', P.utilities_item)}</label>${num('utilities_pct', 'Utilities % of gross')}</div>
      <div class="sec" style="margin:8px 0 0">One day's pay</div><label class="f" style="max-width:420px">Used for unpaid leave, absence, and part months when joining or leaving<select name="day_rate">${Object.entries(DAY_RATES).map(([k, v]) => `<option value="${k}" ${P.day_rate === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="sec" style="margin:8px 0 0">Provident fund (blank: none)</div><div class="grid g3">${num('pf_employee_pct', 'Employee %')}${num('pf_employer_pct', 'Company %')}<label class="f">Worked out on<select name="pf_base"><option value="gross" ${P.pf_base === 'gross' ? 'selected' : ''}>Gross salary</option><option value="basic" ${P.pf_base === 'basic' ? 'selected' : ''}>Basic salary</option></select></label></div>
      <label class="f">Provident fund reference (e.g. trust deed and clause)<input name="pf_source" value="${esc(P.pf_source || '')}"></label>
      <div class="sec" style="margin:8px 0 0">EOBI (blank: none)</div><div class="grid g3">${num('eobi_wage', 'Wage contributions are worked out on (Rs)', '1')}${num('eobi_employee_pct', 'Employee %')}${num('eobi_employer_pct', 'Company %')}</div>
      <label class="f">EOBI reference (law and notification)<input name="eobi_source" value="${esc(P.eobi_source || '')}"></label>
      <div class="sec" style="margin:8px 0 0">Social security, e.g. SESSI (blank: none)</div><div class="grid g3">${num('sessi_pct', 'Company % of gross')}${num('sessi_cap', 'Worked out on at most (Rs)', '1')}<label class="f">Reference<input name="sessi_source" value="${esc(P.sessi_source || '')}"></label></div>
      <div class="sec" style="margin:8px 0 0">Salary advances</div><div class="grid g3">${num('advance_limit_x', 'At most (× monthly gross)', '0.01')}${num('advance_max_months', 'Recovered within (months)', '1')}</div>
      <p class="small muted">No rate is built into the software: enter the current figures from the law, notification or your policies and keep the reference.</p>
      <div class="actions"><span></span><button class="btn">Save settings</button></div></form>`;
    after = () => {
      $$('[data-ps]').forEach(b => b.onclick = guard(async () => { const tr = b.closest('tr'), g = n => tr.querySelector(`[name=${n}]`);
        await api('POST', '/api/payroll/items', { id: tr.dataset.pi ? +tr.dataset.pi : null, name: g('name').value, sort_order: g('sort_order').value, taxable: g('taxable').checked, tax_free_pct_basic: g('tax_free_pct_basic').value, active: g('active') ? g('active').checked : true }); toast('Saved'); vPayroll(); }));
      $('#psf').onsubmit = guard(async e => { e.preventDefault(); await api('PUT', '/api/payroll/settings', Object.fromEntries(new FormData(e.target))); toast('Payroll settings saved'); vPayroll(); });
    };
  }
  shell(`<div class="head"><h1>Payroll</h1></div><div class="tabs" style="margin-bottom:14px">${tabs.map(([k, t]) => `<button class="${payTab === k ? 'on' : ''}" data-pt="${k}">${t}</button>`).join('')}</div>${body}`, 'payroll');
  $$('[data-pt]').forEach(b => b.onclick = () => { payTab = b.dataset.pt; vPayroll(); });
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  after();
}

async function vPStaff(id) {
  loading('payroll');
  const [s, { settings: P, items }, years] = await Promise.all([api('GET', '/api/payroll/staff/' + id), api('GET', '/api/payroll/settings'), api('GET', '/api/payroll/tax-years')]);
  const active = items.filter(i => i.active), latest = s.revisions[0];
  const canSplit = P.basic_item && (P.basic_pct || P.house_rent_pct || P.utilities_pct);
  shell(`<div class="head"><div><p class="muted small"><a href="#payroll">Payroll</a> › Salaries</p><h1>${esc(s.name)} <span class="code small muted">${esc(s.code || '')}</span></h1><p class="muted small" style="margin:4px 0 0">${esc(s.designation || '')} · joined ${esc(s.doj || '—')}</p></div>
  <div class="acts">${years.map(y => `<a class="btn ghost sm" href="#taxst-${s.id}_${y.id}">Tax statement ${esc(y.name.replace(/ salary slabs/i, ''))}</a>`).join('')}</div></div>
  <div class="grid g2"><form id="pp" class="card grid"><h2>Pay details</h2>
   <label class="f">Salary paid by<select name="method">${Object.entries(METHODS).map(([k, v]) => `<option value="${k}" ${(s.pay.method || 'bank') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
   <div class="grid g2"><label class="f">Bank<input name="bank_name" value="${esc(s.bank.name || '')}"></label><label class="f">Account title<input name="account_title" value="${esc(s.bank.title || s.name || '')}"></label></div>
   <label class="f">IBAN or account number<input name="iban" value="${esc(s.bank.iban || '')}"></label><div class="grid g2"><label class="f">Branch<input name="branch" value="${esc(s.bank.branch || '')}"></label><label class="f">NTN<input name="ntn" value="${esc(s.bank.ntn || '')}"></label></div>
   <label class="chk"><input type="checkbox" name="in_pf" ${s.pay.in_pf ? 'checked' : ''}>Member of the provident fund</label>
   <label class="chk"><input type="checkbox" name="in_eobi" ${s.pay.in_eobi ? 'checked' : ''}>Registered with EOBI</label><label class="f">EOBI registration number<input name="eobi_no" value="${esc(s.pay.eobi_no || '')}"></label>
   <label class="chk"><input type="checkbox" name="in_sessi" ${s.pay.in_sessi ? 'checked' : ''}>Covered by social security (e.g. SESSI)</label><label class="f">Social security number<input name="sessi_no" value="${esc(s.pay.sessi_no || '')}"></label>
   <div class="actions"><span></span><button class="btn">Save pay details</button></div></form>
  <form id="rv" class="card grid"><h2>${latest ? 'New salary revision' : 'Salary on joining'}</h2>
   <div class="grid g2"><label class="f">Starts from (month)<input type="month" name="month" required value="${latest ? thisMonth() : esc((s.doj || today()).slice(0, 7))}"></label><label class="f">Reason<input name="reason" value="${latest ? 'Annual increment' : 'On joining'}"></label></div>
   ${canSplit ? `<div class="note"><div class="grid g2" style="align-items:end"><label class="f">Monthly gross (Rs)<input type="number" id="gr" min="0" step="1"></label><button type="button" class="btn ghost" id="split">Split automatically</button></div><p class="small muted" style="margin:6px 0 0">Other items (e.g. medical, conveyance) are kept as entered. Splits into ${[[P.basic_item, P.basic_pct], [P.house_rent_item, P.house_rent_pct], [P.utilities_item, P.utilities_pct]].filter(([i, p]) => i && p).map(([i, p]) => `${esc(items.find(x => x.id === +i)?.name)} ${+p}%`).join(', ')}.</p></div>` : '<p class="small muted">Tip: set the Basic / House rent / Utilities % in Pay items & settings to split a gross automatically.</p>'}
   ${active.map(i => `<label class="f">${esc(i.name)} ${i.taxable ? '' : '<span class="muted">(not taxable)</span>'}${i.tax_free_pct_basic ? `<span class="muted">(tax-free up to ${+i.tax_free_pct_basic}% of basic)</span>` : ''}<input type="number" min="0" step="0.01" data-item="${i.id}" value="${latest?.lines.find(l => l.pay_item_id === i.id)?.amount ?? ''}"></label>`).join('')}
   <p><b>Monthly gross: <span id="tot">—</span></b></p><p class="err" id="re"></p><div class="actions"><span></span><button class="btn">Save salary</button></div></form></div>
  <div class="card"><h2>Salary history</h2>${s.revisions.map(r => `<div class="row"><div><b>${esc(r.month)}</b> · ${esc(r.reason || '')}<div class="small muted">${r.lines.map(l => `${esc(l.name)} ${rs(l.amount)}`).join(' · ')}</div></div><div class="nowrap"><b>${rs(r.lines.reduce((a, l) => a + l.amount, 0))}</b> <button class="btn sm ghost" data-rd="${r.id}">Delete</button></div></div>`).join('') || '<p class="muted">No salary yet. Payroll leaves people without a salary out.</p>'}</div>`, 'payroll');
  const tot = () => { const t = $$('[data-item]').reduce((a, i) => a + (+i.value || 0), 0); $('#tot').textContent = rs(t); };
  $$('[data-item]').forEach(i => i.oninput = tot); tot();
  if ($('#split')) $('#split').onclick = guard(async () => { const parts = await api('POST', '/api/payroll/split', { gross: $('#gr').value }); $$('[data-item]').forEach(i => { if (parts[i.dataset.item] !== undefined) i.value = parts[i.dataset.item]; }); tot(); });
  $('#pp').onsubmit = guard(async e => { e.preventDefault(); const f = e.target, d = Object.fromEntries(new FormData(f)); ['in_pf', 'in_eobi', 'in_sessi'].forEach(k => d[k] = f[k].checked); await api('PUT', `/api/payroll/staff/${id}/profile`, d); toast('Pay details saved'); });
  $('#rv').onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.lines = $$('[data-item]').map(i => ({ pay_item_id: +i.dataset.item, amount: i.value }));
    try { await api('POST', `/api/payroll/staff/${id}/revisions`, d); toast('Salary saved'); vPStaff(id); } catch (er) { $('#re').textContent = er.message; } };
  $$('[data-rd]').forEach(b => b.onclick = () => ask('Delete this salary revision?', async () => { await api('DELETE', '/api/payroll/revisions/' + b.dataset.rd); vPStaff(id); }, 'Delete'));
}

async function vRun(id) {
  loading('payroll');
  const run = await api('GET', '/api/payroll/runs/' + id);
  const L = run.lines, T = k => r2(L.reduce((a, l) => a + (+l[k] || 0), 0));
  const st = run.status, admin = ME.role === 'admin';
  const ded = l => r2(l.pf_employee + l.income_tax + l.eobi_employee + l.loan_recovery);
  shell(`<div class="head"><div><p class="muted small"><a href="#payroll">Payroll</a> › ${esc(run.month.slice(0, 7))}</p><h1>Payroll ${new Date(run.month + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} ${runPill(st)}</h1>
  <p class="muted small" style="margin:6px 0 0">Salary date ${esc(run.pay_date)} · one day's pay: ${DAY_RATES[run.day_rate]} · prepared by ${esc(run.prepared_name || '—')}${run.approved_name ? ' · approved by ' + esc(run.approved_name) : ''}${run.paid_at ? ' · paid ' + esc(run.paid_at) + (run.paid_reference ? ' (' + esc(run.paid_reference) + ')' : '') : ''}</p></div>
  <div class="acts"><a class="btn ghost" href="#slips-${run.id}">Payslips</a><a class="btn ghost" href="/api/payroll/runs/${run.id}/register.csv">Register (CSV)</a><a class="btn ghost" href="/api/payroll/runs/${run.id}/bank.csv">Bank file (CSV)</a></div></div>
  <div class="card" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:14px">${st === 'draft' ? `<button class="btn ghost" id="abs">Absences</button><button class="btn ghost" id="rc">Work out again</button><button class="btn ghost" id="dl">Delete</button><span style="flex:1"></span><button class="btn" id="sub">Send for approval</button>`
    : st === 'pending' ? `<button class="btn ghost" id="ret">Send back for changes</button><span style="flex:1"></span>${admin ? '<button class="btn okb" id="apr">Approve</button>' : '<span class="muted small">Waiting for an admin to approve.</span>'}`
    : st === 'approved' ? `${admin ? '<button class="btn ghost" id="ret">Reopen</button>' : ''}<span style="flex:1"></span><span class="small muted">Payslips are now visible to staff.</span><button class="btn" id="pd">Mark salaries paid</button>` : '<span class="muted">Paid. This payroll is closed.</span>'}</div>
  ${(run.warnings || []).length ? `<div class="errs" style="background:#fdf0dc;color:var(--warn)"><b>Check before approving:</b><br>${run.warnings.map(esc).join('<br>')}</div>` : ''}
  <div class="grid g4"><div class="card kpi"><b>${L.length}</b><span class="muted small">Employees</span></div><div class="card kpi"><b>${rs(T('gross') + T('bonus'))}</b><span class="muted small">Earnings (gross + bonuses)</span></div>
  <div class="card kpi"><b>${rs(T('net'))}</b><span class="muted small">Net pay${T('reimbursements') ? ', incl. ' + rs(T('reimbursements')) + ' claims' : ''}</span></div><div class="card kpi"><b>${rs(T('gross') + T('bonus') + T('pf_employer') + T('eobi_employer') + T('sessi_employer'))}</b><span class="muted small">Cost to the firm</span></div></div>
  <div class="card scroll" style="margin-top:14px"><table class="stack"><thead><tr><th>Employee</th><th class="num">Days paid</th><th class="num">Gross</th><th class="num">Bonus</th><th class="num">PF</th><th class="num">Income tax</th><th class="num">EOBI</th><th class="num">Loans</th><th class="num">Claims</th><th class="num">Net pay</th><th></th></tr></thead><tbody>
  ${L.map(l => `<tr><td><b>${esc(l.snapshot.name)}</b><br><span class="small muted code">${esc(l.snapshot.code || '')}</span>${l.payment_method !== 'bank' ? ` <span class="pill grey">${METHODS[l.payment_method]}</span>` : ''}</td><td class="num">${+(l.days_payable - l.unpaid_days).toFixed(2)} / ${+l.month_days}</td><td class="num">${mny(l.gross)}</td><td class="num">${l.bonus ? mny(l.bonus) : '—'}</td><td class="num">${l.pf_employee ? mny(l.pf_employee) : '—'}</td>
  <td class="num">${mny(l.income_tax)}${l.tax_adjusted ? `<div class="small muted">less adv. ${mny(l.tax_adjusted)}</div>` : ''}</td><td class="num">${l.eobi_employee ? mny(l.eobi_employee) : '—'}</td><td class="num">${l.loan_recovery ? mny(l.loan_recovery) : '—'}</td><td class="num">${l.reimbursements ? mny(l.reimbursements) : '—'}</td><td class="num"><b>${mny(l.net)}</b></td><td><a class="btn sm ghost" href="#slip-${l.id}">Payslip</a></td></tr>`).join('') || '<tr><td colspan="11" class="muted">No one on this payroll. Add salaries under Payroll → Salaries.</td></tr>'}
  ${L.length ? `<tr><td><b>Total</b></td><td></td><td class="num"><b>${mny(T('gross'))}</b></td><td class="num"><b>${mny(T('bonus'))}</b></td><td class="num"><b>${mny(T('pf_employee'))}</b></td><td class="num"><b>${mny(T('income_tax'))}</b></td><td class="num"><b>${mny(T('eobi_employee'))}</b></td><td class="num"><b>${mny(T('loan_recovery'))}</b></td><td class="num"><b>${mny(T('reimbursements'))}</b></td><td class="num"><b>${mny(T('net'))}</b></td><td></td></tr>` : ''}</tbody></table></div>
  <div class="grid g2" style="margin-top:14px"><div class="card"><h3>Paid by the firm on top of gross</h3><dl><dt>Provident fund (company)</dt><dd>${rs(T('pf_employer'))}</dd><dt>EOBI (company)</dt><dd>${rs(T('eobi_employer'))}</dd><dt>Social security</dt><dd>${rs(T('sessi_employer'))}</dd></dl></div>
  <div class="card"><h3>To deposit</h3><dl><dt>Income tax deducted</dt><dd>${rs(T('income_tax'))}</dd><dt>Provident fund (both shares)</dt><dd>${rs(T('pf_employee') + T('pf_employer'))}</dd><dt>EOBI (both shares)</dt><dd>${rs(T('eobi_employee') + T('eobi_employer'))}</dd><dt>Part-month & unpaid deductions</dt><dd>${rs(T('part_month_deduction') + T('unpaid_deduction'))}</dd></dl></div></div>`, 'payroll');
  const act = (url, msg, body) => guard(async () => { await api('POST', `/api/payroll/runs/${id}/${url}`, body || {}); toast(msg); vRun(id); });
  if ($('#rc')) $('#rc').onclick = act('recalculate', 'Worked out again');
  if ($('#sub')) $('#sub').onclick = () => ask(`Send the ${run.month.slice(0, 7)} payroll for approval? It can no longer be changed unless it is sent back.`, async () => { await api('POST', `/api/payroll/runs/${id}/submit`); toast('Sent for approval'); vRun(id); }, 'Send');
  if ($('#apr')) $('#apr').onclick = () => ask(`Approve the ${run.month.slice(0, 7)} payroll? Net pay ${rs(T('net'))}. Payslips become visible to staff.`, async () => { await api('POST', `/api/payroll/runs/${id}/approve`); toast('Approved'); vRun(id); }, 'Approve');
  if ($('#ret')) $('#ret').onclick = () => modal(`<h2>${st === 'approved' ? 'Reopen payroll' : 'Send back for changes'}</h2><form id="rt" class="grid"><label class="f">Reason<input name="reason" required></label><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Send back</button></div></form>`,
    (m, close) => m.querySelector('#rt').onsubmit = guard(async e => { e.preventDefault(); await api('POST', `/api/payroll/runs/${id}/return`, Object.fromEntries(new FormData(e.target))); close(); vRun(id); }));
  if ($('#pd')) $('#pd').onclick = () => modal(`<h2>Salaries paid</h2><form id="pf" class="grid"><label class="f">Date paid<input type="date" name="paid_at" value="${esc(run.pay_date)}" required></label><label class="f">Bank / cheque reference<input name="reference"></label><p class="small muted">Approved reimbursement claims in this payroll are marked paid.</p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Mark paid</button></div></form>`,
    (m, close) => m.querySelector('#pf').onsubmit = guard(async e => { e.preventDefault(); await api('POST', `/api/payroll/runs/${id}/paid`, Object.fromEntries(new FormData(e.target))); close(); toast('Marked paid'); vRun(id); }));
  if ($('#dl')) $('#dl').onclick = () => ask('Delete this payroll being prepared?', async () => { await api('DELETE', '/api/payroll/runs/' + id); location.hash = '#payroll'; }, 'Delete');
  if ($('#abs')) $('#abs').onclick = guard(async () => {
    const [st2, ab] = await Promise.all([api('GET', '/api/payroll/staff'), api('GET', '/api/payroll/absences/' + run.month.slice(0, 7))]);
    modal(`<h2>Absent without approval — ${esc(run.month.slice(0, 7))}</h2><p class="small muted">Days without pay on top of unpaid leave. Approved unpaid leave is counted automatically.</p><form id="af"><table><tbody>${st2.filter(s => s.status !== 'Left' || (s.exit_date || '') >= run.month).map(s => { const a = ab.find(x => x.staff_id === s.id); return `<tr><td>${esc(s.name)} <span class="small muted">${esc(s.code || '')}</span></td><td style="width:110px"><input type="number" min="0" step="0.5" data-ab="${s.id}" value="${a ? a.days : ''}"></td></tr>`; }).join('')}</tbody></table>
    <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save & work out again</button></div></form>`,
      (m, close) => m.querySelector('#af').onsubmit = guard(async e => { e.preventDefault(); await api('PUT', '/api/payroll/absences/' + run.month.slice(0, 7), [...m.querySelectorAll('[data-ab]')].map(i => ({ staff_id: +i.dataset.ab, days: i.value }))); await api('POST', `/api/payroll/runs/${id}/recalculate`); close(); toast('Saved'); vRun(id); }));
  });
}

function slipHtml(l, firm) {
  const final = ['approved', 'paid'].includes(l.run_status), s = l.snapshot;
  const earnings = r2(l.gross + l.bonus), deductions = r2(l.pf_employee + l.income_tax + l.eobi_employee + l.loan_recovery);
  return `<div class="slip payslip"><header><div><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(firm)}</div><p class="muted small" style="margin:6px 0 0">Payslip for ${new Date(l.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}${final ? '' : ' (DRAFT)'}</p></div>
  <dl style="margin:0;grid-template-columns:auto auto"><dt>Employee</dt><dd><b>${esc(s.name)}</b> (${esc(s.code || '—')})</dd><dt>CNIC</dt><dd>${esc(s.cnic || '—')}</dd><dt>Designation</dt><dd>${esc(s.designation || '—')}</dd><dt>Section</dt><dd>${esc(s.section || '—')}</dd></dl></header>
  <p class="small">Days paid: <b>${+l.days_payable}</b> of ${+l.month_days}${l.unpaid_days ? `; ${+l.unpaid_days} without pay` : ''} · Paid by ${METHODS[l.payment_method]}${l.iban ? ': ' + esc(l.bank_name) + ' ' + esc(l.iban) : ''}</p>
  <div class="grid g2"><div><table><thead><tr><th>Earnings</th><th class="num">Amount</th></tr></thead><tbody>${l.items.map(i => `<tr><td>${esc(i.name)}</td><td class="num">${mny(i.amount)}</td></tr>`).join('')}${l.bonus ? `<tr><td>Bonuses and one-off payments</td><td class="num">${mny(l.bonus)}</td></tr>` : ''}</tbody><tfoot><tr><th>Total earnings</th><th class="num">${mny(earnings)}</th></tr></tfoot></table></div>
  <div><table><thead><tr><th>Deductions</th><th class="num">Amount</th></tr></thead><tbody>${l.pf_employee ? `<tr><td>Provident fund</td><td class="num">${mny(l.pf_employee)}</td></tr>` : ''}
  ${l.income_tax || l.tax_adjusted ? `<tr><td>Income tax${l.tax_adjusted ? ` <span class="muted small">(month's tax ${mny(l.income_tax + l.tax_adjusted)}, less advance tax ${mny(l.tax_adjusted)})</span>` : ''}</td><td class="num">${mny(l.income_tax)}</td></tr>` : ''}${l.eobi_employee ? `<tr><td>EOBI</td><td class="num">${mny(l.eobi_employee)}</td></tr>` : ''}
  ${l.loans.map(x => `<tr><td>${x.kind === 'advance' ? 'Salary advance' : 'Loan'} recovery <span class="muted small">(balance after: ${mny(x.balance_after)})</span></td><td class="num">${mny(x.amount)}</td></tr>`).join('')}${deductions ? '' : '<tr><td class="muted">None</td><td></td></tr>'}</tbody><tfoot><tr><th>Total deductions</th><th class="num">${mny(deductions)}</th></tr></tfoot></table>
  ${l.reimbursements ? `<table style="margin-top:10px"><tbody><tr><td>Reimbursements (approved claims, not taxable)</td><td class="num">${mny(l.reimbursements)}</td></tr></tbody></table>` : ''}</div></div>
  <div class="net"><span>Net pay</span><span>Rs ${mny(l.net)}</span></div>
  <p class="small muted" style="margin-top:12px">${l.pf_employer || l.eobi_employer ? `Paid by the firm on your behalf:${l.pf_employer ? ' provident fund ' + mny(l.pf_employer) : ''}${l.eobi_employer ? (l.pf_employer ? ',' : '') + ' EOBI ' + mny(l.eobi_employer) : ''}. ` : ''}${l.ytd ? `Tax year to date: taxable salary ${mny(l.ytd.taxable)}, income tax deducted ${mny(l.ytd.tax)}. ` : ''}Projected taxable salary for the tax year ${mny(l.annual_taxable)}; tax on the slabs ${mny(l.annual_tax)}.</p>
  <p class="small muted">This is a computer-generated payslip.</p></div>`;
}
async function vMyPayslips() {
  loading('payslips');
  const rows = await api('GET', '/api/payslips/mine');
  shell(`<div class="head"><h1>My payslips</h1></div><div class="card" style="max-width:640px"><table><thead><tr><th>Month</th><th class="num">Net pay</th><th></th></tr></thead><tbody>
  ${rows.map(r => `<tr><td><b>${esc(r.month)}</b> ${r.status === 'paid' ? '<span class="pill ok">Paid</span>' : ''}</td><td class="num">${rs(r.net)}</td><td class="right"><a class="btn sm ghost" href="#slip-${r.id}">View</a></td></tr>`).join('') || '<tr><td colspan="3" class="muted">No payslips yet. They appear here once payroll is approved.</td></tr>'}</tbody></table></div>`, 'payslips');
}
async function vSlip(id) {
  loading(PORTAL === 'admin' ? 'payroll' : 'payslips');
  const l = await api('GET', '/api/payslips/' + id);
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print / save as PDF</button></div>${slipHtml(l, l.firm)}`, PORTAL === 'admin' ? 'payroll' : 'payslips');
}
async function vSlips(runId) {
  loading('payroll');
  const { firm, lines } = await api('GET', '/api/payslips/run/' + runId);
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><a class="btn ghost" href="#payroll-${runId}">‹ Back to payroll</a><button class="btn" onclick="window.print()">Print all</button></div>${lines.map(l => slipHtml(l, firm)).join('') || '<p class="muted">No payslips.</p>'}`, 'payroll');
}
async function vTaxStatement(arg) {
  const [sid, yid] = String(arg).split('_');
  loading('payroll');
  const t = await api('GET', `/api/payroll/tax-statement/${sid}/${yid}`);
  const tot = k => r2(t.lines.reduce((a, l) => a + l[k], 0));
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print / save as PDF</button></div>
  <div class="slip"><header><div><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(S.firmName)}</div><h2 style="margin-top:8px">Salary tax statement — ${esc(t.year.name)}</h2><p class="small muted" style="margin:4px 0 0">${esc(t.year.start_date)} to ${esc(t.year.end_date)}</p></div>
  <dl style="margin:0;grid-template-columns:auto auto"><dt>Employee</dt><dd><b>${esc(t.name)}</b> (${esc(t.code || '—')})</dd><dt>CNIC</dt><dd>${esc(t.cnic || '—')}</dd><dt>NTN</dt><dd>${esc(t.ntn || '—')}</dd></dl></header>
  <table><thead><tr><th>Month</th><th class="num">Gross</th><th class="num">Bonus</th><th class="num">Taxable salary</th><th class="num">Tax deducted</th><th class="num">Advance tax adjusted</th></tr></thead><tbody>
  ${t.lines.map(l => `<tr><td>${esc(l.month)} ${l.status === 'draft' || l.status === 'pending' ? '<span class="pill warn">not approved</span>' : ''}</td><td class="num">${mny(l.gross)}</td><td class="num">${mny(l.bonus)}</td><td class="num">${mny(l.taxable_income)}</td><td class="num">${mny(l.income_tax)}</td><td class="num">${mny(l.tax_adjusted)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No payroll in this tax year.</td></tr>'}</tbody>
  <tfoot><tr><th>Total</th><th class="num">${mny(tot('gross'))}</th><th class="num">${mny(tot('bonus'))}</th><th class="num">${mny(tot('taxable_income'))}</th><th class="num">${mny(tot('income_tax'))}</th><th class="num">${mny(tot('tax_adjusted'))}</th></tr></tfoot></table>
  ${t.adjustments.length ? `<h3 style="margin-top:16px">Tax paid elsewhere / previous employer</h3><table><tbody>${t.adjustments.map(a => `<tr><td>${a.kind === 'previous' ? 'Previous employer (taxable salary ' + mny(a.taxable_income) + ')' : 'Advance tax: ' + (ADV_CATS[a.category] || a.category)}</td><td class="small">${esc(a.reference)}</td><td class="num">${mny(a.tax)}</td></tr>`).join('')}</tbody></table>` : ''}
  <p class="small muted" style="margin-top:12px">Computer-generated statement of salary and tax deducted by the firm.</p></div>`, 'payroll');
}

/* ================= settings ================= */
let setTab = 'firm';
async function vSettings() {
  loading('settings');
  S = await api('GET', '/api/settings');
  let body = '';
  if (setTab === 'firm') body = `<form id="sf" class="card grid" style="max-width:720px">
   <div class="grid g2"><label class="f">Firm name<input name="firmName" value="${esc(S.firmName)}"></label><label class="f">Staff code prefix<input name="prefix" value="${esc(S.prefix)}"></label>
   <label class="f">Firm email domain<input name="domain" value="${esc(S.domain)}"></label><label class="f">IT department email<input name="itEmail" value="${esc(S.itEmail)}"></label>
   <label class="f">Firm NTN (on tax certificates)<input name="firmNtn" value="${esc(S.firmNtn || '')}"></label><span></span></div>
   <label class="f">Office address (letters and ID cards)<input name="firmAddress" value="${esc(S.firmAddress || '')}"></label>
   <p class="small muted" style="margin:0">Codes are allotted as PREFIX-YYMM-NNN from the date of joining, e.g. ${esc(S.prefix)}-2612-001.</p>
   <label class="chk"><input type="checkbox" name="allowSignup" ${S.allowSignup ? 'checked' : ''}>Allow new joiners to create their own onboarding account</label>
   <div><span class="small muted">Weekly off days (not counted as leave)</span><div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:6px">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => `<label class="chk"><input type="checkbox" name="wk" value="${i}" ${S.weekend.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
   <div class="actions"><span></span><button class="btn">Save</button></div></form>`;
  if (setTab === 'users') {
    const users = await api('GET', '/api/users');
    body = `<div class="card scroll"><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th></th></tr></thead><tbody>
    ${users.map(u => `<tr data-u="${u.id}"><td><b>${esc(u.name)}</b>${u.staff_id ? ` <a class="small" href="#staff-${u.staff_id}">profile</a>` : ''}</td><td>${esc(u.email)}</td><td><select name="role" ${u.id === ME.id ? 'disabled' : ''}>${Object.entries(ROLES).filter(([k]) => k !== 'admin' || ME.role === 'admin').map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
    <td><input type="checkbox" name="active" ${u.active ? 'checked' : ''} ${u.id === ME.id ? 'disabled' : ''}></td><td class="nowrap">${canApprove() && (u.role !== 'admin' || ME.role === 'admin') ? `<button class="btn sm ghost" data-uedit data-n="${esc(u.name)}" data-e="${esc(u.email)}">Edit</button> ` : ''}<button class="btn sm ghost" data-reset>Reset password</button></td></tr>`).join('')}</tbody></table>
    <p class="small muted">Staff logins are issued from each person's profile. Managers approve leave and claims for staff who list them as reporting manager.</p></div>`;
  }
  if (setTab === 'audit') {
    const a = await api('GET', '/api/audit');
    body = `<div class="card scroll"><table class="stack"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead><tbody>${a.map(x => `<tr><td class="nowrap small">${fmtT(x.at)}</td><td>${esc(x.user_name)}</td><td>${esc(x.entity)}${x.entity_id ? ' #' + x.entity_id : ''} — ${esc(x.action)}</td><td class="small muted">${esc(x.detail || '')}</td></tr>`).join('')}</tbody></table></div>`;
  }
  let extra = () => {};
  if (setTab === 'org') {
    await loadOrg();
    const ousers = await api('GET', '/api/users');
    body = `<div class="head" style="margin-bottom:10px"><p class="muted" style="margin:0">Each partner group has its own sub-sections. New partner groups start with External Audit, Internal Audit and Advisory.</p><button class="btn" id="np">+ Partner group</button></div>
    <div class="grid g3">${ORG.map(p => `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><div><h3>${esc(p.name)}</h3><p class="small muted" style="margin:4px 0 0">${esc(p.head_name || '')}${p.active ? '' : ' · inactive'}<br>Partner login (dashboard &amp; signs letters): ${esc(ousers.find(u => u.id === p.signatory_user_id)?.name || 'not set')}</p></div><button class="btn sm ghost" data-pe="${p.id}">Edit</button></div>
    ${p.subs.map(x => `<div class="row" style="padding:8px 0"><span class="${x.active ? '' : 'muted'}">${esc(x.name)}${x.active ? '' : ' (not in use)'}</span><button class="btn sm ghost" data-xe="${x.id}" data-xp="${p.id}">Edit</button></div>`).join('')}
    <button class="btn sm ghost" style="margin-top:8px" data-xa="${p.id}">+ Sub-section</button></div>`).join('') || '<div class="card muted">No partner groups yet.</div>'}</div>`;
    extra = () => {
      const pForm = p => modal(`<h2>${p ? 'Edit' : 'New'} partner group</h2><form id="pf" class="grid"><label class="f">Name (shown everywhere)<input name="name" required value="${esc(p?.name || '')}" placeholder="e.g. the partner's name"></label><label class="f">Partner / head<input name="head_name" value="${esc(p?.head_name || '')}"></label><label class="f">Partner login — sees this group on the Partner dashboard and signs confirmation letters<select name="signatory_user_id"><option value="">—</option>${ousers.filter(u => u.active && ['manager', 'hrmanager', 'admin'].includes(u.role)).map(u => `<option value="${u.id}" ${p?.signatory_user_id === u.id ? 'selected' : ''}>${esc(u.name)} · ${ROLES[u.role]}</option>`).join('')}</select></label><label class="f">Order<input type="number" name="sort_order" value="${p?.sort_order || (ORG.length + 1) * 10}"></label>${p ? `<label class="chk"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}>Active</label>` : ''}<p class="err" id="pe"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
        (m, close) => m.querySelector('#pf').onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.id = p?.id; if (p) d.active = !!e.target.active.checked; try { await api('POST', '/api/org/partners', d); close(); vSettings(); } catch (er) { m.querySelector('#pe').textContent = er.message; } });
      const xForm = (pid, x) => modal(`<h2>${x ? 'Edit' : 'New'} sub-section</h2><form id="xf" class="grid"><label class="f">Name<input name="name" required value="${esc(x?.name || '')}" placeholder="e.g. Tax, Corporate & Secretarial"></label>${x ? `<label class="chk"><input type="checkbox" name="active" ${x.active ? 'checked' : ''}>In use</label>` : ''}<p class="err" id="xe"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
        (m, close) => m.querySelector('#xf').onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.id = x?.id; d.partner_id = pid; if (x) d.active = !!e.target.active.checked; try { await api('POST', '/api/org/subsections', d); close(); vSettings(); } catch (er) { m.querySelector('#xe').textContent = er.message; } });
      $('#np').onclick = () => pForm(null);
      $$('[data-pe]').forEach(b => b.onclick = () => pForm(ORG.find(p => p.id === +b.dataset.pe)));
      $$('[data-xa]').forEach(b => b.onclick = () => xForm(+b.dataset.xa, null));
      $$('[data-xe]').forEach(b => b.onclick = () => xForm(+b.dataset.xp, ORG.find(p => p.id === +b.dataset.xp).subs.find(x => x.id === +b.dataset.xe)));
    };
  }
  if (setTab === 'att') {
    const [A, locs] = await Promise.all([api('GET', '/api/attendance/settings'), api('GET', '/api/locations')]);
    const offices = locs.filter(l => l.kind === 'office');
    body = `<form id="atf" class="card grid" style="max-width:720px"><h2>Attendance rules</h2><div class="grid g2">
      <label class="f">Office starts at<input type="time" name="start_time" value="${esc(A.start_time)}" required></label><label class="f">Grace before "late" (minutes)<input type="number" name="grace_min" min="0" value="${A.grace_min}"></label>
      <label class="f">Office ends at<input type="time" name="end_time" value="${esc(A.end_time || '18:30')}"></label><label class="f">Standard hours a day (overtime after this)<input type="number" step="0.5" min="4" max="14" name="day_hours" value="${esc(A.day_hours || 9)}"></label>
      <label class="f">Default radius for new places (metres)<input type="number" name="default_radius" min="50" max="20000" value="${A.default_radius}"></label><label class="f">Refuse a mark if GPS accuracy is worse than (metres)<input type="number" name="max_accuracy" min="20" max="5000" value="${A.max_accuracy}"></label></div>
      <p class="small muted">Staff can mark attendance within each place's radius of the firm office or of a client site they are deployed to that day. Times use Pakistan time.</p><div class="actions"><span></span><button class="btn">Save rules</button></div></form>
      <div class="card" style="max-width:720px"><div class="head" style="margin:0 0 8px"><h2>Firm office locations</h2><button class="btn sm ghost" id="no">+ Office</button></div>
      ${offices.map(o => `<div class="row"><div><b>${esc(o.name)}</b>${o.active ? '' : ' <span class="pill grey">not in use</span>'}<div class="files">${esc(o.address)} · ${o.lat.toFixed(6)}, ${o.lng.toFixed(6)} · ${km(o.radius_m)} radius · <a href="https://www.google.com/maps?q=${o.lat},${o.lng}" target="_blank" rel="noopener">check on map</a></div></div><button class="btn sm ghost" data-oe="${o.id}">Edit</button></div>`).join('')}
      <p class="small muted">The head office point was set from Beaumont Road's coordinates. For the most exact point, open Edit while standing in the office and press "Use my current location".</p></div>`;
    extra = () => {
      $('#atf').onsubmit = guard(async e => { e.preventDefault(); await api('PUT', '/api/attendance/settings', Object.fromEntries(new FormData(e.target))); toast('Attendance rules saved'); S = await api('GET', '/api/settings'); });
      $('#no').onclick = () => siteForm({ kind: 'office', radius_m: A.default_radius }, null, vSettings);
      $$('[data-oe]').forEach(b => b.onclick = () => siteForm(offices.find(o => o.id === +b.dataset.oe), null, vSettings));
    };
  }
  if (setTab === 'demo') {
    const st = await api('GET', '/api/demo/status');
    body = `<div class="card" style="max-width:760px"><h2>Demo data</h2><p>Loads a realistic firm to try everything: 3 partner groups (each with External Audit, Internal Audit and Advisory), 18 staff with logins, 6 client sites in Karachi with teams deployed, GPS attendance since the start of last month, leave, claims, salaries and last month's payroll (approved and paid). All people and clients are fictional.</p>
    <p class="note">All demo logins use the password <b>${esc(st.password)}</b> and end in <b>@${esc(st.domain)}</b>. Removing demo data deletes exactly these records and leaves your own data alone. If your payroll settings were empty, demo split and PF percentages are filled in; change them in Payroll → Pay items & settings.</p>
    <div class="actions"><span>${st.loaded ? pill('Approved').replace('Approved', 'Demo data is loaded') : ''}</span>${st.loaded ? '<button class="btn danger" id="dr">Remove demo data</button>' : '<button class="btn" id="dl">Load demo data</button>'}</div><div id="dout"></div></div>`;
    extra = () => {
      if ($('#dl')) $('#dl').onclick = guard(async () => { $('#dl').disabled = true; $('#dl').textContent = 'Loading…'; const j = await api('POST', '/api/demo/load'); await loadOrg(); toast('Demo data loaded');
        $('#dout').innerHTML = `<div class="sec">Try these logins (password ${esc(j.password)})</div><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Portal</th></tr></thead><tbody>${j.logins.map(l => `<tr><td>${esc(l.name)}</td><td class="small">${esc(l.email)}</td><td>${ROLES[l.role]}</td><td class="small">${['hr', 'hrmanager'].includes(l.role) ? location.origin + '/admin' : location.origin + '/'}</td></tr>`).join('')}</tbody></table>`;
        $('#dl').textContent = 'Loaded'; });
      if ($('#dr')) $('#dr').onclick = () => ask('Remove all demo data (staff, logins, clients, attendance, payroll)? Your own records stay.', async () => { await api('POST', '/api/demo/remove'); await loadOrg(); toast('Demo data removed'); vSettings(); }, 'Remove');
    };
  }
  const tabs = [['firm', 'Firm & onboarding'], ['org', 'Partners & sub-sections'], ['att', 'Attendance & offices'], ['users', 'Users & roles']]; if (ME.role === 'admin') tabs.push(['audit', 'Audit log'], ['demo', 'Demo data']);
  shell(`<div class="head"><h1>Settings</h1></div><div class="tabs" style="margin-bottom:14px;max-width:640px">${tabs.map(([k, t]) => `<button class="${setTab === k ? 'on' : ''}" data-st="${k}">${t}</button>`).join('')}</div>${body}`, 'settings');
  $$('[data-st]').forEach(b => b.onclick = () => { setTab = b.dataset.st; vSettings(); });
  extra();
  if ($('#sf')) $('#sf').onsubmit = guard(async e => { e.preventDefault(); const f = e.target;
    S = await api('PUT', '/api/settings', { firmName: f.firmName.value.trim(), prefix: f.prefix.value.trim().toUpperCase() || 'GT', domain: f.domain.value.trim(), itEmail: f.itEmail.value.trim(), allowSignup: f.allowSignup.checked, weekend: $$('[name=wk]:checked').map(x => +x.value), firmNtn: f.firmNtn.value.trim(), firmAddress: f.firmAddress.value.trim() }); toast('Settings saved'); vSettings(); });
  $$('[data-u]').forEach(tr => {
    const id = tr.dataset.u;
    tr.querySelector('[name=role]').onchange = guard(async e => { await api('PUT', '/api/users/' + id, { role: e.target.value }); toast('Role updated'); });
    tr.querySelector('[name=active]').onchange = guard(async e => { await api('PUT', '/api/users/' + id, { active: e.target.checked }); toast(e.target.checked ? 'Activated' : 'Deactivated'); });
    const ue = tr.querySelector('[data-uedit]');
    if (ue) ue.onclick = () => modal(`<h2>Edit login</h2><form id="uef" class="grid"><label class="f">Name<input name="name" required value="${ue.dataset.n}"></label><label class="f">Email (used to sign in)<input name="email" type="email" required value="${ue.dataset.e}"></label><p class="err" id="uee"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
      (m, close) => m.querySelector('#uef').onsubmit = async e => { e.preventDefault(); try { await api('PUT', '/api/users/' + id, { name: e.target.name.value, email: e.target.email.value }); close(); toast('Login updated'); vSettings(); } catch (er) { m.querySelector('#uee').textContent = er.message; } });
    tr.querySelector('[data-reset]').onclick = () => ask('Reset this user\'s password? A temporary password will be shown.', async () => { const j = await api('POST', `/api/users/${id}/reset`); modal(`<h2>Temporary password</h2><div class="note"><span class="code">${esc(j.temp)}</span></div><p class="small muted">Share it privately. They must change it on next sign-in.</p><div class="actions"><span></span><button class="btn" data-close>Done</button></div>`); }, 'Reset');
  });
}

/* ================= installable app ================= */
let installEvt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function installable() { return !standalone(); }
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $$('.inst-btn').forEach(b => b.hidden = false); });
window.addEventListener('appinstalled', () => { installEvt = null; $$('.inst-btn').forEach(b => b.hidden = true); toast('App installed'); });
async function installApp() {
  if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  modal(`<h2>Install the ${PORTAL === 'admin' ? 'HR Admin' : 'HRM'} app</h2>${ios
    ? '<ol><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (square with an arrow).</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>'
    : '<ol><li>Open this page in <b>Chrome</b> (Android) or Chrome / Edge (computer).</li><li>Open the browser menu <b>⋮</b>.</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>'}
    <p class="small muted">The app opens full screen from your home screen. Allow <b>location</b> when asked, so you can mark attendance.</p><div class="actions"><span></span><button class="btn" data-close>OK</button></div>`);
}
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

boot();

/* ===================================================================== module 2 */
/* Audit Firm HRM — second module of screens: exits, timesheets, articleship & CPD, team calendar,
   announcements, ID card & photo, dark mode, phone notifications, reports, HR pack, certificates, PF ledger.
   Uses the helpers and globals from app.js (api, shell, esc, icon, avatar, modal, …). */

const sid0 = () => ME?.staff_id;
const back = (href, label = 'Back') => `<a class="btn ghost sm noprint" href="${href}" style="margin-bottom:12px">‹ ${label}</a>`;
const fdate = d => d ? new Date(d + (String(d).length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const longDate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const monthNow = () => today().slice(0, 7);
const tabsHtml = (list, cur, attr) => `<div class="tabs sx" style="margin-bottom:14px;max-width:max-content">${list.map(([k, t]) => `<button class="${cur === k ? 'on' : ''}" data-${attr}="${k}">${t}</button>`).join('')}</div>`;
const groupPicker = (id, cur, all = true) => ORG.length > 1 && (isHR() || PARTNER.length > 1) ? `<select id="${id}" style="width:auto;border-radius:999px">${all ? `<option value="">${isHR() ? 'All partner groups' : 'All my groups'}</option>` : ''}${(isHR() ? ORG : ORG.filter(o => PARTNER.some(p => p.id === o.id))).map(o => `<option value="${o.id}" ${+cur === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>` : '';
const isTrainee = () => ['ca_trainee', 'acca'].includes(ME?.category);

/* ======================= EXIT PROCESS ======================= */
const EXIT_STEPS = [['requested', 'Requested'], ['clearance', 'Clearance'], ['settlement', 'Final settlement'], ['done', 'Completed']];
const exitTrack = s => `<ol class="track">${EXIT_STEPS.map(([k, t], i) => { const cur = EXIT_STEPS.findIndex(x => x[0] === s); return `<li class="${k === s ? 'on' : i < cur || s === 'done' ? 'done' : ''}"><span>${i < cur || s === 'done' ? '✓' : i + 1}</span>${t}</li>`; }).join('')}</ol>`;
const exitPill = c => `<span class="pill ${c.status === 'done' ? 'ok' : ['withdrawn', 'rejected'].includes(c.status) ? 'grey' : 'warn'}">${esc(c.status_label)}</span>`;
async function vExits(id) {
  if (id) return vExit(id);
  loading('exits');
  const [rows, staff] = await Promise.all([api('GET', '/api/exits'), api('GET', '/api/staff')]);
  const open = rows.filter(r => !['done', 'withdrawn', 'rejected'].includes(r.status)), closed = rows.filter(r => !open.includes(r));
  const tbl = list => list.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Type</th><th>Last working day</th><th>Clearance</th><th>Status</th></tr></thead><tbody>${list.map(r => { const done = r.items.filter(i => i.done).length;
    return `<tr class="click" data-go="#exits-${r.id}"><td><div style="display:flex;gap:10px;align-items:center">${avatar(r.name, 'sm')}<div><b>${esc(r.name)}</b><div class="small muted">${esc(r.code || '')} · ${esc(r.designation || catName(r.category))}</div></div></div></td><td>${esc(r.type)}</td><td class="nowrap">${fdate(r.lwd || r.requested_lwd)}${r.lwd ? '' : ' <span class="small muted">(proposed)</span>'}</td><td style="min-width:120px"><div class="bar"><i style="width:${done / r.items.length * 100}%"></i></div><span class="small muted">${done}/${r.items.length}</span></td><td>${exitPill(r)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">None.</p>';
  shell(`<div class="head"><div><h1>Exits & clearance</h1><p class="muted">Resignations and other exits: acceptance, clearance, final settlement and letters.</p></div><div class="acts"><button class="btn" id="newexit">Record an exit</button></div></div>
   <div class="card"><h2>In progress (${open.length})</h2>${tbl(open)}</div><div class="card"><h2>Completed and closed</h2>${tbl(closed)}</div>`, 'exits');
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  $('#newexit').onclick = () => modal(`<h2>Record an exit</h2><form class="grid" id="ef"><label class="f">Staff member<select name="staff_id" required><option value="">Select…</option>${staff.filter(s => s.status !== 'Left' && s.code).map(s => `<option value="${s.id}">${esc(s.personal?.name)} · ${esc(s.code)}</option>`).join('')}</select></label>
   <div class="grid g2"><label class="f">Type<select name="type">${['Resignation', 'Termination', 'Contract ended', 'Articles completed', 'Retirement', 'Other'].map(t => `<option>${t}</option>`).join('')}</select></label><label class="f">Proposed last working day<input type="date" name="requested_lwd" required value="${today()}"></label></div>
   <label class="f">Reason / notes<textarea name="reason" rows="3"></textarea></label><p class="err" id="ee"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Start exit</button></div></form>`,
    (m, close) => m.querySelector('#ef').onsubmit = async e => { e.preventDefault(); try { const r = await api('POST', '/api/exits', Object.fromEntries(new FormData(e.target))); close(); location.hash = '#exits-' + r.id; } catch (er) { m.querySelector('#ee').textContent = er.message; } });
}
async function vExit(id) {
  loading('exits');
  const [c, pf] = await Promise.all([api('GET', '/api/exits/' + id), null]);
  const pfl = await api('GET', '/api/pf/' + c.staff_id).catch(() => null);
  const annual = (c.leave || []).find(b => /annual/i.test(b.name));
  const served = c.lwd ? Math.round((new Date(c.lwd) - new Date(c.created_at)) / 864e5) : null;
  const shortDefault = c.notice_waived || served == null ? 0 : Math.max(0, c.notice_days - served);
  const st = c.settlement;
  shell(`${back('#exits', 'All exits')}<div class="head"><div><p class="muted small" style="margin:0">${esc(c.code || '')} · ${esc(c.section || '')}</p><h1>${esc(c.name)} — ${esc(c.type)}</h1><p class="muted">${esc(c.designation || catName(c.category))} · joined ${fdate(c.doj)} · reporting head ${esc(c.manager || '—')}</p></div><div class="acts">${exitPill(c)}${['requested', 'clearance'].includes(c.status) ? '<button class="btn ghost sm" id="wd">Withdraw</button>' : ''}</div></div>
  ${exitTrack(c.status)}
  <div class="grid g2">
   <div class="card"><h2>Notice</h2><dl><dt>Submitted</dt><dd>${fmtT(c.created_at)}</dd><dt>Reason</dt><dd>${esc(c.reason || '—')}</dd><dt>Notice period</dt><dd>${c.notice_days} days${c.notice_waived ? ' <span class="pill ok">waived</span>' : ''}</dd><dt>Proposed last day</dt><dd>${fdate(c.requested_lwd)}</dd><dt>Last working day</dt><dd><b>${c.lwd ? fdate(c.lwd) : 'Not set yet'}</b>${served != null && !c.notice_waived && served < c.notice_days ? ` <span class="pill warn">${c.notice_days - served} days short</span>` : ''}</dd></dl>
    ${c.status === 'requested' && canApprove() ? `<form id="acc" class="grid" style="margin-top:14px"><div class="grid g2"><label class="f">Last working day<input type="date" name="lwd" required value="${esc(c.requested_lwd || '')}"></label><label class="f">Notice period (days)<input type="number" name="notice_days" value="${c.notice_days}"></label></div><label class="chk"><input type="checkbox" name="notice_waived">Waive the notice period (no deduction for days not served)</label>
     <div class="actions"><button type="button" class="btn ghost" id="rej">Don't accept</button><button class="btn">Accept & start clearance</button></div></form>` : c.status === 'requested' ? '<p class="note">Waiting for the HR Manager to accept and set the last working day.</p>' : ''}</div>
   <div class="card"><h2>Clearance checklist</h2>${c.items.map(i => `<label class="row" style="cursor:${c.status === 'clearance' ? 'pointer' : 'default'}"><span style="display:flex;gap:10px;align-items:flex-start"><input type="checkbox" data-cl="${i.k}" ${i.done ? 'checked' : ''} ${c.status === 'clearance' ? '' : 'disabled'}><span>${esc(i.t)}<div class="small muted">${i.who === 'head' ? 'Reporting head' : 'HR'}${i.done ? ` · ✓ ${esc(i.by)}, ${fmtT(i.at)}${i.note ? ' — ' + esc(i.note) : ''}` : ''}</div></span></span></label>`).join('')}
    ${(c.loans || []).length ? `<p class="note" style="margin-top:10px">Outstanding: ${c.loans.map(l => `${esc(l.kind.replace('pf_loan', 'PF loan'))} #${l.id} ${rs(l.balance)}`).join(', ')}</p>` : ''}</div></div>
  ${['clearance', 'settlement', 'done'].includes(c.status) ? `<div class="card" style="margin-top:14px"><h2>Final settlement</h2>
   ${st ? `<table style="margin-top:8px"><tbody><tr><td class="muted">Salary up to ${fdate(c.lwd)}</td><td class="num muted">In that month's payroll</td></tr>${st.lines.map(l => `<tr><td>${esc(l.label)}</td><td class="num" style="color:${l.amount < 0 ? 'var(--bad)' : 'inherit'}">${rs(l.amount)}</td></tr>`).join('')}<tr><td><b>Net settlement</b></td><td class="num"><b>${rs(st.total)}</b></td></tr></tbody></table><p class="small muted">Prepared by ${esc(st.prepared_by)} · gross Rs ${Math.round(st.gross).toLocaleString('en-PK')} / month · day rate ${rs(st.day_rate)}${st.note ? ' · ' + esc(st.note) : ''}</p>` : '<p class="muted">Not prepared yet.</p>'}
   ${pfl && pfl.balance ? `<p class="note">Provident fund balance payable separately under the PF rules: <b>${rs(pfl.balance)}</b>${pfl.outstanding ? ` (PF loan outstanding ${rs(pfl.outstanding)})` : ''}.</p>` : ''}
   ${isHR() && c.status !== 'done' ? `<form id="setf" class="grid" style="margin-top:12px"><div class="grid g3"><label class="f">Leave days to encash${annual ? ` <span class="small muted">(annual balance ${annual.balance})</span>` : ''}<input type="number" step="0.5" name="encash_days" value="${st?.encash_days ?? annual?.balance ?? 0}"></label>
     <label class="f">Notice days not served<input type="number" name="short_days" value="${st?.short_days ?? shortDefault}" ${c.notice_waived ? 'disabled' : ''}></label><label class="chk" style="align-self:end"><input type="checkbox" name="deduct_loans" checked>Deduct outstanding loans</label></div>
     <div class="grid g2"><label class="f">Other item<input name="o1l" placeholder="e.g. Laptop not returned" value="${esc(st?.lines?.[3]?.label || '')}"></label><label class="f">Amount (minus to deduct)<input type="number" name="o1a"></label></div>
     <label class="f">Note<input name="note" value="${esc(st?.note || '')}"></label><div class="actions"><span></span><button class="btn ghost">${st ? 'Recalculate' : 'Work out settlement'}</button></div></form>` : ''}
   ${c.status === 'settlement' && st && canApprove() ? '<div class="actions"><span class="small muted">Approving marks the person as Left, prorates the exit month in payroll and issues the letters.</span><button class="btn" id="appr">Approve & issue letters</button></div>' : ''}
   ${c.status === 'done' ? `<div class="actions"><span>Letters issued: ${esc(c.letters.experience.number)}, ${esc(c.letters.relieving.number)}</span><span style="display:flex;gap:8px"><a class="btn ghost" href="#exitletter-${c.id}_experience">Experience letter</a><a class="btn ghost" href="#exitletter-${c.id}_relieving">Relieving letter</a></span></div>` : ''}</div>` : ''}
  <div class="card" style="margin-top:14px"><h2>History</h2><ul class="tl">${(c.history || []).slice().reverse().map(h => `<li><b>${fmtT(h.at)}</b> · ${esc(h.by)} — ${esc(h.what)}</li>`).join('')}</ul></div>`, 'exits');
  if ($('#acc')) { $('#acc').onsubmit = guard(async e => { e.preventDefault(); const f = e.target; await api('POST', `/api/exits/${id}/accept`, { lwd: f.lwd.value, notice_days: f.notice_days.value, notice_waived: f.notice_waived.checked }); toast('Accepted — clearance started'); vExit(id); });
    $('#rej').onclick = () => modal(`<h2>Don't accept</h2><label class="f">Reason<textarea id="rc" rows="3"></textarea></label><div class="actions"><button class="btn ghost" data-close>Cancel</button><button class="btn danger" id="ry">Record</button></div>`, (m, close) => m.querySelector('#ry').onclick = guard(async () => { await api('POST', `/api/exits/${id}/accept`, { reject: true, comment: m.querySelector('#rc').value }); close(); vExit(id); })); }
  $$('[data-cl]').forEach(b => b.onchange = guard(async () => { await api('POST', `/api/exits/${id}/clear`, { key: b.dataset.cl, done: b.checked }); vExit(id); }));
  if ($('#setf')) $('#setf').onsubmit = guard(async e => { e.preventDefault(); const f = e.target; await api('POST', `/api/exits/${id}/settlement`, { encash_days: f.encash_days.value, short_days: f.short_days.value, deduct_loans: f.deduct_loans.checked, others: [{ label: f.o1l.value, amount: f.o1a.value }], note: f.note.value }); toast('Settlement worked out'); vExit(id); });
  if ($('#appr')) $('#appr').onclick = () => ask(`Approve the final settlement for ${c.name}? They will be marked as Left from ${fdate(c.lwd)}.`, async () => { await api('POST', `/api/exits/${id}/approve`); toast('Exit completed — letters issued'); vExit(id); }, 'Approve');
  if ($('#wd')) $('#wd').onclick = () => ask('Withdraw this exit? The person stays on as normal.', async () => { await api('POST', `/api/exits/${id}/withdraw`); vExit(id); }, 'Withdraw');
}
async function vMyExit() {
  loading('exit');
  const d = await api('GET', '/api/exits/mine'), c = d.own;
  const live = c && !['withdrawn', 'rejected'].includes(c.status);
  const suggested = new Date(Date.now() + d.notice_days * 864e5).toISOString().slice(0, 10);
  shell(`<div class="head"><div><h1>${live ? 'My exit' : 'Resign'}</h1><p class="muted">${live ? 'Where your exit stands' : `Your notice period is ${d.notice_days} days. HR and your reporting head will be told in the app.`}</p></div></div>
  ${live ? `${exitTrack(c.status)}<div class="grid g2"><div class="card"><h2>${esc(c.type)}</h2><dl><dt>Submitted</dt><dd>${fmtT(c.created_at)}</dd><dt>Proposed last day</dt><dd>${fdate(c.requested_lwd)}</dd><dt>Last working day</dt><dd><b>${c.lwd ? fdate(c.lwd) : 'Waiting for HR'}</b></dd><dt>Status</dt><dd>${exitPill(c)}</dd></dl>
    ${['requested', 'clearance'].includes(c.status) ? '<button class="btn ghost sm" id="wd" style="margin-top:12px">Withdraw my resignation</button>' : ''}</div>
   <div class="card"><h2>Clearance</h2>${c.items.map(i => `<div class="row"><span>${esc(i.t)}</span>${i.done ? '<span class="pill ok">Done</span>' : '<span class="pill grey">Pending</span>'}</div>`).join('')}</div></div>
   ${c.status === 'done' ? `<div class="card banner" style="margin-top:14px"><b>Your letters are ready.</b> <a href="#exitletter-${c.id}_experience">Experience letter</a> · <a href="#exitletter-${c.id}_relieving">Relieving letter</a>. Your login stays open for 30 days after your last day.</div>` : ''}`
  : `<div class="card" style="max-width:640px"><form id="rf" class="grid"><label class="f">Proposed last working day<input type="date" name="requested_lwd" required value="${suggested}" min="${today()}"></label><label class="f">Reason<textarea name="reason" rows="4" required placeholder="A short reason for HR"></textarea></label>
    <p class="small muted">Leaving before ${fdate(suggested)} means the days short of your ${d.notice_days}-day notice may be deducted in your final settlement, unless HR waives them.</p><p class="err" id="re"></p><div class="actions"><span></span><button class="btn danger">Submit resignation</button></div></form></div>
    ${c ? `<p class="muted small" style="margin-top:10px">Your previous request was ${esc(c.status_label.toLowerCase())}.</p>` : ''}`}
  ${d.team.length ? `<div class="card" style="margin-top:14px"><h2>Your team: exit handovers</h2>${d.team.map(t => `<a class="prow" href="#exitclear-${t.id}" style="color:inherit;text-decoration:none">${avatar(t.name, 'sm')}<div class="t"><b>${esc(t.name)}</b><span>Last day ${fdate(t.lwd || t.requested_lwd)}</span></div>${exitPill(t)}</a>`).join('')}</div>` : ''}`, 'exit');
  if ($('#rf')) $('#rf').onsubmit = e => { e.preventDefault(); const b = Object.fromEntries(new FormData(e.target)); ask('Submit your resignation? HR will be notified in the app.', async () => { await api('POST', '/api/exits', b); toast('Resignation submitted'); vMyExit(); }, 'Submit'); };
  if ($('#wd')) $('#wd').onclick = () => ask('Withdraw your resignation?', async () => { await api('POST', `/api/exits/${c.id}/withdraw`); vMyExit(); }, 'Withdraw');
}
async function vExitClear(id) {
  loading('exit');
  const c = await api('GET', '/api/exits/' + id);
  shell(`${back('#exit')}<div class="head"><div><h1>Handover — ${esc(c.name)}</h1><p class="muted">Last working day ${fdate(c.lwd)}. Tick each item when it is done.</p></div></div>
  <div class="card" style="max-width:720px">${c.items.filter(i => i.who === 'head').map(i => `<label class="row" style="cursor:pointer"><span style="display:flex;gap:10px"><input type="checkbox" data-cl="${i.k}" ${i.done ? 'checked' : ''} ${c.status === 'clearance' ? '' : 'disabled'}><span>${esc(i.t)}${i.done ? `<div class="small muted">✓ ${esc(i.by)}, ${fmtT(i.at)}</div>` : ''}</span></span></label>`).join('')}
   <div class="sec">HR items</div>${c.items.filter(i => i.who === 'hr').map(i => `<div class="row"><span>${esc(i.t)}</span>${i.done ? '<span class="pill ok">Done</span>' : '<span class="pill grey">With HR</span>'}</div>`).join('')}</div>`, 'exit');
  $$('[data-cl]').forEach(b => b.onchange = guard(async () => { await api('POST', `/api/exits/${id}/clear`, { key: b.dataset.cl, done: b.checked }); toast('Saved'); vExitClear(id); }));
}
async function vExitLetter(arg) {
  const [id, kind] = String(arg).split('_');
  loading(PORTAL === 'admin' ? 'exits' : 'exit');
  const c = await api('GET', `/api/exits/${id}/letter/${kind}`), L = c.letters[kind], he = /female/i.test(c.gender || '') ? ['she', 'her', 'Ms.'] : ['he', 'his', 'Mr.'];
  const body = kind === 'experience'
    ? `<p>This is to certify that <b>${he[2]} ${esc(c.name)}</b>${c.father ? `, ${/female/i.test(c.gender || '') ? 'daughter' : 'son'} of ${esc(c.father)}` : ''}${c.cnic ? `, CNIC ${esc(c.cnic)}` : ''}, worked with ${esc(c.letters.firm || S.firmName)} as <b>${esc(c.designation || catName(c.category))}</b> in ${esc(c.section || 'the firm')} from <b>${longDate(c.doj)}</b> to <b>${longDate(c.lwd)}</b>.</p>
       <p>During this period ${he[0]} worked on audit and related engagements for our clients. We found ${he[1]} conduct and performance satisfactory.</p><p>We wish ${he[1] === 'her' ? 'her' : 'him'} every success in the future.</p>`
    : `<p>This is to confirm that <b>${he[2]} ${esc(c.name)}</b> (staff code ${esc(c.code || '')}), ${esc(c.designation || catName(c.category))}, has been relieved of ${he[1]} duties with effect from the close of business on <b>${longDate(c.lwd)}</b>, following ${esc(c.type.toLowerCase())}.</p>
       <p>${he[0].charAt(0).toUpperCase() + he[0].slice(1)} has completed the firm's clearance formalities and has no outstanding dues or firm property, other than as settled in the final settlement.</p>`;
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print / save as PDF</button></div>
  <div class="slip letter"><header><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(c.letters.firm || S.firmName)}</div><div class="small right">Ref: <b>${esc(L.number)}</b><br>Date: ${longDate(L.date)}</div></header>
  <h2 style="text-align:center;margin:10px 0 20px">${kind === 'experience' ? 'EXPERIENCE CERTIFICATE' : 'RELIEVING LETTER'}</h2><p>${kind === 'experience' ? 'To whom it may concern' : esc(c.name)}</p>${body}
  <div class="sigbox"><p class="small muted" style="margin:0">For and on behalf of ${esc(c.letters.firm || S.firmName)}</p><p style="margin:26px 0 0"><b>${esc(c.letters.signed_by)}</b><br><span class="small">Human Resources</span></p></div></div>`, PORTAL === 'admin' ? 'exits' : 'exit');
}

/* ======================= TIMESHEETS ======================= */
const wkAdd = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dname = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
async function vTimesheet(week) {
  loading('timesheet');
  const w = await api('GET', '/api/timesheets/week' + (week ? '?week=' + week : ''));
  const lock = ['submitted', 'approved'].includes(w.status);
  // rows keyed by engagement or activity
  let rows = [];
  for (const e of w.entries) { const key = e.engagement_id ? 'e' + e.engagement_id : 'a:' + e.activity; let r = rows.find(x => x.key === key); if (!r) rows.push(r = { key, engagement_id: e.engagement_id, activity: e.activity, h: {} }); r.h[e.date] = (r.h[e.date] || 0) + e.hours; }
  const label = r => { if (r.engagement_id) { const e = w.engagements.find(x => x.id === r.engagement_id); return e ? `<b>${esc(e.client)}</b><div class="small muted">${esc(e.name)}${e.code ? ' · ' + esc(e.code) : ''}</div>` : 'Engagement'; } return `<b>${esc(r.activity)}</b><div class="small muted">Non-chargeable</div>`; };
  const tag = d => { const h = w.holidays.find(x => x.date === d), l = w.leave.find(x => x.date === d), we = [0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay()); return h ? `<div class="small" style="color:var(--bad)">${esc(h.name)}</div>` : l ? `<div class="small" style="color:var(--ok)">${esc(l.name)}</div>` : we ? '<div class="small muted">Weekend</div>' : ''; };
  const draw = () => {
    const tot = d => rows.reduce((a, r) => a + (+r.h[d] || 0), 0), all = w.days.reduce((a, d) => a + tot(d), 0), ch = rows.filter(r => r.engagement_id).reduce((a, r) => a + w.days.reduce((b, d) => b + (+r.h[d] || 0), 0), 0);
    $('#tsg').innerHTML = `<table class="tsgrid"><thead><tr><th style="min-width:200px">Engagement / activity</th>${w.days.map(d => `<th class="num">${dname(d)}${tag(d)}</th>`).join('')}<th class="num">Total</th>${lock ? '' : '<th></th>'}</tr></thead><tbody>
     ${rows.map((r, i) => `<tr><td>${label(r)}</td>${w.days.map(d => `<td class="num">${lock ? (r.h[d] || '') : `<input type="number" min="0" max="24" step="0.5" data-r="${i}" data-d="${d}" value="${r.h[d] || ''}" class="hin">`}</td>`).join('')}<td class="num"><b>${w.days.reduce((a, d) => a + (+r.h[d] || 0), 0)}</b></td>${lock ? '' : `<td><button class="btn sm ghost" data-del="${i}" aria-label="Remove row">×</button></td>`}</tr>`).join('') || `<tr><td colspan="10" class="muted">No rows yet. Add an engagement or activity below${w.deployed.length ? ', or fill from your attendance' : ''}.</td></tr>`}
     <tr><td><b>Day total</b></td>${w.days.map(d => `<td class="num"><b style="color:${tot(d) > 12 ? 'var(--bad)' : 'inherit'}">${tot(d) || ''}</b></td>`).join('')}<td class="num"><b>${all}</b></td>${lock ? '' : '<td></td>'}</tr></tbody></table>`;
    $('#tsum').innerHTML = `<b>${all}</b> hours · <b>${ch}</b> chargeable (${all ? Math.round(ch / all * 100) : 0}%)`;
    $$('.hin').forEach(inp => inp.oninput = () => { rows[+inp.dataset.r].h[inp.dataset.d] = +inp.value || 0; const tt = rows.reduce((a, r) => a + (+r.h[inp.dataset.d] || 0), 0); $('#tsum').innerHTML = `Unsaved changes · day total ${tt}h`; });
    $$('[data-del]').forEach(b => b.onclick = () => { rows.splice(+b.dataset.del, 1); draw(); });
  };
  const opts = `<optgroup label="Client engagements">${w.engagements.sort((a, b) => (w.deployed.some(d => d.client_id === b.client_id) - w.deployed.some(d => d.client_id === a.client_id)) || a.client.localeCompare(b.client)).map(e => `<option value="e${e.id}">${esc(e.client)} — ${esc(e.name)}${w.deployed.some(d => d.client_id === e.client_id) ? ' ★' : ''}</option>`).join('')}</optgroup><optgroup label="Internal (non-chargeable)">${w.activities.map(a => `<option value="a:${esc(a)}">${esc(a)}</option>`).join('')}</optgroup>`;
  shell(`<div class="head"><div><h1>Timesheet</h1><p class="muted">Week of ${fdate(w.week_start)} · <span id="tsum"></span></p></div>
   <div class="acts"><a class="btn ghost sm" href="#timesheet-${wkAdd(w.week_start, -7)}">‹ Previous</a><a class="btn ghost sm" href="#timesheet">This week</a><a class="btn ghost sm" href="#timesheet-${wkAdd(w.week_start, 7)}">Next ›</a></div></div>
  ${w.status === 'returned' ? `<div class="errs">Returned by your reporting head${w.comment ? ': ' + esc(w.comment) : ''}. Fix it and submit again.</div>` : ''}
  <div class="card"><div class="cardhd"><h2>Hours ${pill({ draft: 'Draft', submitted: 'Submitted', approved: 'Approved', returned: 'Returned' }[w.status] || 'Draft')}</h2>${!lock && w.deployed.length && w.attendance.length ? '<button class="btn soft sm" id="fill">Fill from attendance</button>' : ''}</div>
   <div class="scroll" id="tsg"></div>
   ${lock ? `<p class="muted small" style="margin-top:12px">${w.status === 'approved' ? 'Approved and locked.' : 'Waiting for your reporting head to approve.'}</p>` : `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><select id="addsel" style="max-width:420px"><option value="">+ Add engagement or activity…</option>${opts}</select></div>
   <div class="actions"><span class="small muted">★ = clients you are deployed to this week. Hours in half-hour steps.</span><span style="display:flex;gap:8px"><button class="btn ghost" id="save">Save draft</button><button class="btn" id="sub">Submit for approval</button></span></div>`}</div>`, 'timesheet');
  draw();
  if (lock) return;
  $('#addsel').onchange = e => { const v = e.target.value; if (!v || rows.some(r => r.key === v)) { e.target.value = ''; return; } rows.push(v.startsWith('e') ? { key: v, engagement_id: +v.slice(1), h: {} } : { key: v, activity: v.slice(2), h: {} }); e.target.value = ''; draw(); };
  if ($('#fill')) $('#fill').onclick = () => {
    for (const a of w.attendance) { if (!a.hours) continue; const e = w.engagements.find(x => x.client_id === a.client_id) || (a.client_id ? null : null); const key = e ? 'e' + e.id : 'a:Firm admin';
      let r = rows.find(x => x.key === key); if (!r) rows.push(r = e ? { key, engagement_id: e.id, h: {} } : { key, activity: 'Firm admin', h: {} }); if (!r.h[a.date]) r.h[a.date] = Math.round(a.hours * 2) / 2; }
    draw(); toast('Filled from your check-in and check-out times — adjust as needed');
  };
  const payload = () => ({ week_start: w.week_start, entries: rows.flatMap(r => w.days.filter(d => +r.h[d] > 0).map(d => ({ date: d, engagement_id: r.engagement_id || null, activity: r.engagement_id ? null : r.activity, hours: +r.h[d] }))) });
  $('#save').onclick = guard(async () => { await api('PUT', '/api/timesheets/week', payload()); toast('Saved'); vTimesheet(w.week_start); });
  $('#sub').onclick = guard(async () => { await api('PUT', '/api/timesheets/week', { ...payload(), submit: true }); toast('Submitted for approval'); vTimesheet(w.week_start); });
}
async function tsReviewModal(staffId, week, after) {
  const w = await api('GET', `/api/timesheets/week?staff=${staffId}&week=${week}`);
  const by = {}; w.entries.forEach(e => { const k = e.engagement_id ? (w.engagements.find(x => x.id === e.engagement_id)?.client + ' — ' + w.engagements.find(x => x.id === e.engagement_id)?.name) : e.activity + ' (internal)'; by[k] = by[k] || {}; by[k][e.date] = (by[k][e.date] || 0) + e.hours; });
  modal(`<h2>Timesheet — week of ${fdate(week)}</h2><div class="scroll"><table><thead><tr><th>Engagement / activity</th>${w.days.map(d => `<th class="num">${dname(d)}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${Object.entries(by).map(([k, h]) => `<tr><td>${esc(k)}</td>${w.days.map(d => `<td class="num">${h[d] || ''}</td>`).join('')}<td class="num"><b>${Object.values(h).reduce((a, b) => a + b, 0)}</b></td></tr>`).join('')}</tbody></table></div>
   ${w.status === 'submitted' ? `<label class="f" style="margin-top:12px">Comment (needed if you return it)<input id="tc"></label><div class="actions"><button class="btn ghost" id="tr">Return for changes</button><button class="btn" id="ta">Approve</button></div>` : `<p class="muted">Status: ${esc(w.status)}</p><div class="actions"><span></span><button class="btn" data-close>Close</button></div>`}`,
    (m, close) => { const go = async action => { await api('POST', '/api/timesheets/review', { staff_id: staffId, week_start: week, action, comment: m.querySelector('#tc').value }); close(); toast(action === 'approve' ? 'Approved' : 'Returned'); after(); };
      if (m.querySelector('#ta')) { m.querySelector('#ta').onclick = guard(() => go('approve')); m.querySelector('#tr').onclick = guard(async () => { if (!m.querySelector('#tc').value.trim()) return toast('Add a comment saying what to change'); await go('return'); }); } });
}
let tsTab = 'approve', tsF = { month: '', partner: '' };
async function vTimesheets(tab) {
  const nav = PORTAL === 'admin' ? 'timesheets' : tab === 'report' ? 'tsreport' : 'tsapprove';
  if (tab) tsTab = tab;
  loading(nav);
  const tabs = [['approve', 'Approvals'], ['report', 'Hours & chargeability'], ...(adminUI() ? [['eng', 'Engagements']] : [])];
  let body = '';
  if (tsTab === 'approve') {
    const p = await api('GET', '/api/timesheets/pending');
    body = `<div class="card"><h2>Waiting for approval (${p.length})</h2>${p.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Week</th><th class="num">Hours</th><th class="num">Chargeable</th><th>Submitted</th><th></th></tr></thead><tbody>${p.map(r => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.code || '')}</div></td><td>${fdate(r.week_start)}</td><td class="num">${r.total}</td><td class="num">${r.chargeable} (${r.total ? Math.round(r.chargeable / r.total * 100) : 0}%)</td><td>${fdate(r.submitted)}</td><td class="right"><button class="btn sm" data-rv="${r.staff_id}_${r.week_start}">Review</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nothing waiting.</p>'}</div>`;
  } else if (tsTab === 'report') {
    const m = tsF.month || monthNow(), last = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
    const r = await api('GET', `/api/timesheets/report?from=${m}-01&to=${m}-${last}${tsF.partner ? '&partner=' + tsF.partner : ''}`);
    const tot = r.byPerson.reduce((a, x) => a + x.total, 0), ch = r.byPerson.reduce((a, x) => a + x.chargeable, 0);
    body = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px"><input type="month" id="tsm" value="${m}" style="width:auto;border-radius:999px">${groupPicker('tsp', tsF.partner)}</div>
     <div class="grid g4"><div class="card ktile"><h3>Hours logged</h3><div class="num">${Math.round(tot)}</div></div><div class="card ktile"><h3>Chargeable</h3><div class="num">${Math.round(ch)}</div></div><div class="card ktile"><h3>Chargeability</h3><div class="row2"><div class="num">${tot ? Math.round(ch / tot * 100) : 0}%</div>${gauge(tot ? ch / tot : 0, 'billed')}</div></div><div class="card ktile"><h3>Missing last week</h3><div class="num">${r.missing_last_week.length}</div><div class="sub">${esc(r.missing_last_week.slice(0, 3).map(x => x.name).join(', '))}${r.missing_last_week.length > 3 ? '…' : ''}</div></div></div>
     <div class="card" style="margin-top:14px"><h2>By engagement</h2><div class="scroll"><table class="stack"><thead><tr><th>Client / engagement</th><th>Type</th><th class="num">Hours this month</th><th class="num">People</th><th style="min-width:180px">Budget used (to date)</th></tr></thead><tbody>${r.byEng.map(e => `<tr><td><b>${esc(e.client)}</b><div class="small muted">${esc(e.name)} ${e.code ? '· ' + esc(e.code) : ''}</div></td><td>${esc(e.kind)}</td><td class="num">${e.hours}</td><td class="num">${e.people}</td><td>${e.budget ? `<div class="bar"><i style="width:${Math.min(100, e.to_date / e.budget * 100)}%;background:${e.to_date > e.budget ? 'var(--bad)' : 'var(--p2)'}"></i></div><span class="small muted">${Math.round(e.to_date)} of ${e.budget} h (${Math.round(e.to_date / e.budget * 100)}%)</span>` : '<span class="muted small">No budget</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No chargeable hours.</td></tr>'}</tbody></table></div></div>
     <div class="grid g21" style="margin-top:14px"><div class="card"><h2>By person</h2><div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Sub-section</th><th class="num">Total</th><th class="num">Chargeable</th><th style="min-width:140px">Chargeability</th></tr></thead><tbody>${r.byPerson.map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.sub)}</td><td class="num">${p.total}</td><td class="num">${p.chargeable}</td><td><div class="bar"><i style="width:${p.pct}%"></i></div><span class="small muted">${p.pct}%</span></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No hours.</td></tr>'}</tbody></table></div></div>
      <div class="card"><h2>Non-chargeable time</h2>${r.byActivity.map(a => `<div class="row"><span>${esc(a.activity)}</span><b>${a.hours} h</b></div>`).join('') || '<p class="muted">None.</p>'}</div></div>`;
  } else {
    const [engs, clients] = await Promise.all([api('GET', '/api/engagements?all=1'), api('GET', '/api/clients')]);
    body = `<div class="card"><div class="cardhd"><h2>Engagements (${engs.length})</h2><button class="btn sm" id="neweng">+ New engagement</button></div><div class="scroll"><table class="stack"><thead><tr><th>Client / engagement</th><th>Type</th><th>Partner group</th><th>Period</th><th style="min-width:160px">Hours vs budget</th><th></th></tr></thead><tbody>
     ${engs.map(e => `<tr><td><b>${esc(e.client)}</b><div class="small muted">${esc(e.name)} ${e.code ? '· ' + esc(e.code) : ''}${e.active ? '' : ' · inactive'}</div></td><td>${esc(e.kind)}</td><td>${esc(e.partner || '—')}</td><td class="small">${fdate(e.period_from)} – ${fdate(e.period_to)}</td><td>${e.budget_hours ? `<div class="bar"><i style="width:${Math.min(100, e.actual / e.budget_hours * 100)}%;background:${e.actual > e.budget_hours ? 'var(--bad)' : 'var(--p2)'}"></i></div><span class="small muted">${Math.round(e.actual)} / ${e.budget_hours} h</span>` : `<span class="small muted">${Math.round(e.actual)} h</span>`}</td><td class="right"><button class="btn sm ghost" data-ee="${e.id}">Edit</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">No engagements yet.</td></tr>'}</tbody></table></div></div>`;
    setTimeout(() => { const form = e => modal(`<h2>${e ? 'Edit' : 'New'} engagement</h2><form class="grid" id="enf"><label class="f">Client<select name="client_id" required><option value="">Select…</option>${clients.map(c => `<option value="${c.id}" ${e?.client_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <div class="grid g2"><label class="f">Engagement name<input name="name" required value="${esc(e?.name || '')}" placeholder="e.g. Statutory audit FY2026"></label><label class="f">Code<input name="code" value="${esc(e?.code || '')}"></label>
      <label class="f">Type<select name="kind">${['Statutory audit', 'Internal audit', 'Tax', 'Advisory', 'Review / limited assurance', 'Other'].map(k => `<option ${e?.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label class="f">Partner group<select name="partner_id"><option value="">—</option>${ORG.map(o => `<option value="${o.id}" ${e?.partner_id === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>
      <label class="f">Budget hours<input type="number" name="budget_hours" value="${e?.budget_hours || ''}"></label><span></span><label class="f">From<input type="date" name="period_from" value="${esc(e?.period_from || '')}"></label><label class="f">To<input type="date" name="period_to" value="${esc(e?.period_to || '')}"></label></div>
      ${e ? `<label class="chk"><input type="checkbox" name="active" ${e.active ? 'checked' : ''}>Active (staff can log time to it)</label>` : ''}<p class="err" id="ene"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
      (m, close) => m.querySelector('#enf').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); try { await api('POST', '/api/engagements', { ...f, id: e?.id, active: e ? !!f.active : true }); close(); vTimesheets(); } catch (er) { m.querySelector('#ene').textContent = er.message; } });
      $('#neweng').onclick = () => form(null); $$('[data-ee]').forEach(b => b.onclick = () => form(engs.find(x => x.id === +b.dataset.ee))); });
  }
  shell(`<div class="head"><div><h1>Timesheets</h1><p class="muted">Weekly hours against client engagements. ${PORTAL === 'admin' ? 'Reporting heads approve their team; HR can approve anyone.' : 'Approve your team\'s weeks and see hours by client.'}</p></div>${PORTAL === 'emp' && ME.staff_id ? '<div class="acts"><a class="btn ghost" href="#timesheet">My timesheet</a></div>' : ''}</div>${tabsHtml(tabs, tsTab, 'tt2')}${body}`, nav);
  $$('[data-tt2]').forEach(b => b.onclick = () => { tsTab = b.dataset.tt2; vTimesheets(); });
  $$('[data-rv]').forEach(b => b.onclick = guard(() => { const [s, w] = b.dataset.rv.split('_'); return tsReviewModal(+s, w, () => vTimesheets()); }));
  if ($('#tsm')) $('#tsm').onchange = e => { tsF.month = e.target.value; vTimesheets(); };
  if ($('#tsp')) $('#tsp').onchange = e => { tsF.partner = e.target.value; vTimesheets(); };
}

/* ======================= ARTICLESHIP & CPD ======================= */
let DEVC = null;
const devCfg = async () => DEVC || (DEVC = await api('GET', '/api/dev/config'));
async function vTrainees(id) {
  if (id) return vTrainee(id);
  const nav = 'trainees'; loading(nav);
  const rows = await api('GET', '/api/articles');
  const alerts = rows.filter(r => r.alerts.some(a => a.level));
  shell(`<div class="head"><div><h1>Trainees & articles</h1><p class="muted">Training contracts, practical hours and exam progress for CA trainees and ACCA.</p></div>${canApprove() ? '<div class="acts"><button class="btn ghost" id="req">Requirements</button></div>' : ''}</div>
  <div class="grid g4"><div class="card ktile"><h3>Trainees</h3><div class="num">${rows.length}</div><div class="sub">${rows.filter(r => r.body === 'ICAP').length} ICAP · ${rows.filter(r => r.body === 'ACCA').length} ACCA</div></div>
   <div class="card ktile"><h3>Needing attention</h3><div class="num" style="color:${alerts.length ? 'var(--bad)' : 'inherit'}">${alerts.length}</div><div class="sub">Contract ending, hours behind or details missing</div></div>
   <div class="card ktile"><h3>Papers passed</h3><div class="num">${rows.reduce((a, r) => a + r.passed.length, 0)}</div><div class="sub">Across all trainees</div></div>
   <div class="card ktile"><h3>Average progress</h3><div class="row2"><div class="num">${rows.length ? Math.round(rows.reduce((a, r) => a + r.elapsed, 0) / rows.length) : 0}%</div>${gauge(rows.length ? rows.reduce((a, r) => a + r.elapsed, 0) / rows.length / 100 : 0, 'of period')}</div></div></div>
  <div class="card" style="margin-top:14px"><div class="scroll"><table class="stack"><thead><tr><th>Trainee</th><th>Body</th><th style="min-width:150px">Contract period</th><th style="min-width:150px">Practical hours</th><th class="num">Papers</th><th>Alerts</th></tr></thead><tbody>
   ${rows.map(r => `<tr class="click" data-go="#trainees-${r.id}"><td><div style="display:flex;gap:10px;align-items:center">${avatar(r.name, 'sm')}<div><b>${esc(r.name)}</b><div class="small muted">${esc(r.code || '')} · ${esc(r.crn || 'no reg. no.')}</div></div></div></td><td><span class="pill" style="${CATPILL[r.category] || ''}">${r.body}</span></td>
    <td><div class="bar"><i style="width:${r.elapsed}%"></i></div><span class="small muted">${fdate(r.start)} → ${fdate(r.end)}</span></td><td><div class="bar"><i style="width:${Math.min(100, r.hours / (r.required_hours || 1) * 100)}%;background:var(--c6)"></i></div><span class="small muted">${r.hours.toLocaleString()} of ${(r.required_hours || 0).toLocaleString()}</span></td>
    <td class="num">${r.passed.length}</td><td>${r.alerts.map(a => `<span class="pill ${a.level}" style="margin:2px 2px 0 0">${esc(a.text)}</span>`).join('') || '<span class="pill ok">On track</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No trainees.</td></tr>'}</tbody></table></div></div>`, nav);
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  if ($('#req')) $('#req').onclick = guard(async () => { const c = await devCfg();
    modal(`<h2>Training & CPD requirements</h2><p class="small muted">Firm settings. Set these to the institutes' current rules.</p><form id="rqf" class="grid">
     ${['ICAP', 'ACCA'].map(b => `<div class="sec">${b} training contract</div><div class="grid g2"><label class="f">Months<input type="number" name="a_${b}_months" value="${c.articles[b]?.months || (b === 'ICAP' ? 42 : 36)}"></label><label class="f">Practical hours required<input type="number" name="a_${b}_hours" value="${c.articles[b]?.hours || 0}"></label>${b === 'ICAP' ? `<label class="f">Leave allowance for the whole period (days)<input type="number" name="a_ICAP_leave" value="${c.articles.ICAP?.leave_days ?? 130}"></label><label class="f">Joining to be reported on the ICAP portal within (days)<input type="number" name="a_ICAP_report" value="${c.articles.ICAP?.joining_report_days ?? 15}"></label>` : ''}</div>`).join('')}
     <label class="f">Warn this many days before a contract ends<input type="number" name="alert_days" value="${c.articles.alert_days || 90}"></label>
     ${['ICAP', 'ACCA', 'OTHER'].map(b => `<div class="sec">${b === 'OTHER' ? 'Other bodies' : b} CPD per year</div><div class="grid g2"><label class="f">Hours / units<input type="number" name="c_${b}_hours" value="${c.cpd[b]?.hours || 40}"></label><label class="f">Of which structured / verifiable<input type="number" name="c_${b}_structured" value="${c.cpd[b]?.structured || 0}"></label></div>`).join('')}
     <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`, (m, close) => m.querySelector('#rqf').onsubmit = guard(async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
      await api('PUT', '/api/dev/config', { articles: { ICAP: { months: +f.a_ICAP_months, hours: +f.a_ICAP_hours, leave_days: +f.a_ICAP_leave, joining_report_days: +f.a_ICAP_report }, ACCA: { months: +f.a_ACCA_months, hours: +f.a_ACCA_hours }, alert_days: +f.alert_days }, cpd: Object.fromEntries(['ICAP', 'ACCA', 'OTHER'].map(b => [b, { hours: +f[`c_${b}_hours`], structured: +f[`c_${b}_structured`] }])) });
      DEVC = null; close(); toast('Saved'); vTrainees(); })); });
}
async function vTrainee(id) {
  const nav = PORTAL === 'admin' ? 'trainees' : +id === sid0() ? 'articles' : 'trainees';
  loading(nav);
  const [t, C] = await Promise.all([api('GET', '/api/articles/' + id), devCfg()]);
  const ver = (kind, r) => r.verified_by ? '<span class="pill ok">Verified</span>' : t.is_hr ? `<button class="btn sm ghost" data-ver="${kind}_${r.id}">Verify</button>` : '<span class="pill grey">Not verified</span>';
  const del = (kind, r) => t.is_hr || (t.can_edit && !r.verified_by) ? `<button class="btn sm ghost" data-del2="${kind}_${r.id}" aria-label="Remove">×</button>` : '';
  shell(`${PORTAL === 'admin' || +id !== sid0() ? back('#trainees', 'All trainees') : ''}<div class="head"><div><p class="muted small" style="margin:0">${esc(t.code || '')} · ${esc(t.section || '')}</p><h1>${+id === sid0() ? 'My articles' : esc(t.name)}</h1><p class="muted">${t.body} trainee · ${esc(t.crn || 'registration number not on file')}</p></div>${t.is_hr ? '<div class="acts"><button class="btn ghost" id="ec">Edit training contract</button></div>' : ''}</div>
  ${t.alerts.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">${t.alerts.map(a => `<span class="pill ${a.level}">${esc(a.text)}</span>`).join('')}</div>` : ''}
  <div class="grid g4"><div class="card ktile"><h3>Training period</h3><div class="row2"><div><div class="num">${t.elapsed}%</div><div class="sub">${fdate(t.start)} → ${fdate(t.end)}</div></div>${gauge(t.elapsed / 100, 'elapsed')}</div></div>
   <div class="card ktile"><h3>Practical hours</h3><div class="row2"><div><div class="num">${t.hours.toLocaleString()}</div><div class="sub">of ${(t.required_hours || 0).toLocaleString()} · ${Math.round(t.hours_timesheets)} from timesheets</div></div>${gauge(t.required_hours ? t.hours / t.required_hours : 0, 'logged', 'var(--c6)')}</div></div>
   <div class="card ktile"><h3>Papers passed / exempt</h3><div class="num">${t.passed.length}</div><div class="sub">${t.exams.length} attempts recorded</div></div>
   <div class="card ktile"><h3>Contract</h3><div class="num" style="font-size:24px">${esc(t.contract?.contract_no || '—')}</div><div class="sub">Principal: ${esc(t.contract?.principal || '—')}</div></div></div>
  ${t.category === 'ca_trainee' ? `<div class="grid g2" style="margin-top:14px">
   <div class="card"><h2>Joining reported to ICAP</h2>${t.icap_joining ? `<p><span class="pill ok">Reported</span> on <b>${fdate(t.icap_joining.date)}</b>${t.icap_joining.ref ? ` · reference ${esc(t.icap_joining.ref)}` : ''}</p><p class="small muted">Recorded by ${esc(t.icap_joining.by)} · ${fmtT(t.icap_joining.at)}</p>`
     : `<p class="small muted" style="margin-top:0">${+id === sid0() ? 'Report your joining on the ICAP student portal, then record the date here so HR can see it.' : 'The trainee reports their joining on the ICAP student portal and records it here.'}</p>${t.can_edit ? `<form id="ijf" class="grid g3" style="align-items:end"><label class="f">Date reported<input type="date" name="date" required max="${today()}"></label><label class="f">ICAP reference (optional)<input name="ref"></label><button class="btn">Record</button></form>` : '<span class="pill warn">Not reported yet</span>'}`}</div>
   <div class="card"><h2>ICAP leave allowance</h2><div class="row2"><div><div class="num" style="font-size:30px">${t.leave.left}</div><div class="sub">days left of ${t.leave.allowed} for the whole training period · ${t.leave.taken} taken${t.leave.pending ? ', ' + t.leave.pending + ' pending' : ''}</div></div>${gauge(t.leave.allowed ? t.leave.left / t.leave.allowed : 0, 'left', 'var(--ok)')}</div><p class="small muted">Exam, sick and casual leave all come out of this allowance.</p></div></div>` : ''}
  <div class="grid g2" style="margin-top:14px">
   <div class="card"><div class="cardhd"><h2>Exam attempts</h2>${t.can_edit ? '<button class="btn sm" id="addex">+ Add attempt</button>' : ''}</div>
    <div class="scroll"><table class="stack"><thead><tr><th>Paper</th><th>Session</th><th>Result</th><th></th></tr></thead><tbody>${t.exams.map(e => `<tr><td><b>${esc(e.paper)}</b><div class="small muted">${esc(e.level)}</div></td><td>${esc(e.session)}</td><td>${pill(e.result === 'Pass' || e.result === 'Exempt' ? 'Approved' : e.result === 'Awaited' ? 'Pending' : 'Rejected').replace(/>[^<]+</, `>${esc(e.result)}${e.marks ? ' · ' + e.marks : ''}<`)}${e.result === 'Awaited' && t.can_edit ? ` <button class="btn sm ghost" data-res="${e.id}">Enter result</button>` : ''}</td><td class="right nowrap">${ver('exam', e)}${del('exam', e)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">None recorded.</td></tr>'}</tbody></table></div></div>
   <div class="card"><div class="cardhd"><h2>Practical training log</h2>${t.can_edit ? '<button class="btn sm" id="addlog">+ Add hours</button>' : ''}</div>
    ${t.log.map(l => `<div class="prow"><div class="t"><b>${esc(l.area)} · ${l.hours} h</b><span>${fdate(l.from_date)} – ${fdate(l.to_date)}${l.client ? ' · ' + esc(l.client) : ''}${l.supervisor ? ' · supervised by ' + esc(l.supervisor) : ''}</span></div>${ver('log', l)}${del('log', l)}</div>`).join('') || '<p class="muted">Nothing added by hand.</p>'}
    ${t.from_timesheets.length ? `<div class="sec">From approved timesheets</div>${t.from_timesheets.map(x => `<div class="row"><span>${esc(x.client)} · ${esc(x.area)}</span><b>${x.hours} h</b></div>`).join('')}` : ''}</div></div>`, nav);
  $$('[data-ver]').forEach(b => b.onclick = guard(async () => { const [k, i] = b.dataset.ver.split('_'); await api('POST', `/api/training/${k}/${i}/verify`); vTrainee(id); }));
  if ($('#ijf')) $('#ijf').onsubmit = guard(async e => { e.preventDefault(); await api('POST', `/api/articles/${id}/icap-joining`, Object.fromEntries(new FormData(e.target))); toast('Joining report recorded'); loadMyTasks(); vTrainee(id); });
  $$('[data-del2]').forEach(b => b.onclick = () => ask('Remove this entry?', async () => { const [k, i] = b.dataset.del2.split('_'); await api('DELETE', `/api/training/${k}/${i}`); vTrainee(id); }, 'Remove'));
  $$('[data-res]').forEach(b => b.onclick = () => modal(`<h2>Enter result</h2><form id="rsf" class="grid"><label class="f">Result<select name="result">${C.results.filter(r => r !== 'Awaited').map(r => `<option>${r}</option>`).join('')}</select></label><label class="f">Marks (optional)<input type="number" name="marks"></label><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
    (m, close) => m.querySelector('#rsf').onsubmit = guard(async e => { e.preventDefault(); await api('PUT', '/api/exams/' + b.dataset.res, Object.fromEntries(new FormData(e.target))); close(); vTrainee(id); })));
  if ($('#addex')) $('#addex').onclick = () => modal(`<h2>Add exam attempt</h2><form id="exf" class="grid"><div class="grid g2"><label class="f">Level<select name="level">${(C.levels[t.body] || []).map(l => `<option>${l}</option>`).join('')}</select></label><label class="f">Session<input name="session" required placeholder="${t.body === 'ICAP' ? 'Spring 2027' : 'Mar 2027'}"></label></div>
    <label class="f">Paper<input name="paper" required placeholder="${t.body === 'ICAP' ? 'e.g. CAF-6 Management Accounting' : 'e.g. FM Financial Management'}"></label><div class="grid g2"><label class="f">Result<select name="result">${C.results.map(r => `<option>${r}</option>`).join('')}</select></label><label class="f">Marks<input type="number" name="marks"></label></div>
    <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Add</button></div></form>`, (m, close) => m.querySelector('#exf').onsubmit = guard(async e => { e.preventDefault(); await api('POST', `/api/articles/${id}/exams`, { ...Object.fromEntries(new FormData(e.target)), body: t.body }); close(); vTrainee(id); }));
  if ($('#addlog')) $('#addlog').onclick = () => modal(`<h2>Add practical training hours</h2><form id="lgf" class="grid"><label class="f">Area<select name="area">${C.areas.map(a => `<option>${a}</option>`).join('')}</select></label><div class="grid g2"><label class="f">From<input type="date" name="from_date" required></label><label class="f">To<input type="date" name="to_date" required></label>
    <label class="f">Hours<input type="number" step="0.5" name="hours" required></label><label class="f">Client<input name="client"></label></div><label class="f">Supervisor<input name="supervisor"></label><label class="f">Notes<input name="notes"></label>
    <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Add</button></div></form>`, (m, close) => m.querySelector('#lgf').onsubmit = guard(async e => { e.preventDefault(); await api('POST', `/api/articles/${id}/log`, Object.fromEntries(new FormData(e.target))); close(); vTrainee(id); }));
  if ($('#ec')) $('#ec').onclick = () => modal(`<h2>Training contract</h2><form id="tcf" class="grid"><div class="grid g2"><label class="f">Body<select name="body"><option ${t.body === 'ICAP' ? 'selected' : ''}>ICAP</option><option ${t.body === 'ACCA' ? 'selected' : ''}>ACCA</option></select></label><label class="f">Contract number<input name="contract_no" value="${esc(t.contract?.contract_no || '')}"></label>
    <label class="f">Start<input type="date" name="start_date" value="${esc(t.contract?.start_date || t.start || '')}"></label><label class="f">End<input type="date" name="end_date" value="${esc(t.contract?.end_date || t.end || '')}"></label>
    <label class="f">Required practical hours<input type="number" name="required_hours" value="${t.contract?.required_hours || ''}" placeholder="${t.required_hours}"></label><label class="f">Principal (partner)<input name="principal" value="${esc(t.contract?.principal || '')}"></label></div>
    <label class="f">Notes<input name="notes" value="${esc(t.contract?.notes || '')}"></label><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`, (m, close) => m.querySelector('#tcf').onsubmit = guard(async e => { e.preventDefault(); await api('PUT', '/api/articles/' + id, Object.fromEntries(new FormData(e.target))); close(); vTrainee(id); }));
}
let cpdYear = null;
async function vCpdAdmin(id) {
  if (id) return vCpd(id);
  loading('cpd');
  const y = cpdYear || +today().slice(0, 4), d = await api('GET', '/api/cpd?year=' + y);
  const flat = d.people.flatMap(p => p.status.map(s => ({ ...s, p })));
  shell(`<div class="head"><div><h1>CPD</h1><p class="muted">Continuing professional development for qualified staff, against each body's yearly requirement.</p></div><div class="acts"><select id="cy" style="width:auto;border-radius:999px">${[0, 1, 2].map(i => `<option ${y === +today().slice(0, 4) - i ? 'selected' : ''}>${+today().slice(0, 4) - i}</option>`).join('')}</select></div></div>
  <div class="grid g3"><div class="card ktile"><h3>Members tracked</h3><div class="num">${d.people.length}</div></div><div class="card ktile"><h3>Behind schedule</h3><div class="num" style="color:${flat.some(f => f.warn) ? 'var(--bad)' : 'inherit'}">${flat.filter(f => f.warn).length}</div><div class="sub">Below the pro-rata hours for this point of the year</div></div><div class="card ktile"><h3>Hours logged</h3><div class="num">${Math.round(flat.reduce((a, f) => a + f.hours, 0))}</div></div></div>
  <div class="card" style="margin-top:14px"><div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Body</th><th style="min-width:200px">Hours ${y}</th><th>Structured</th><th></th></tr></thead><tbody>${flat.map(f => `<tr class="click" data-go="#cpd-${f.p.staff_id}"><td><b>${esc(f.p.name)}</b><div class="small muted">${esc(f.p.code || '')}</div></td><td>${esc(f.body)}</td><td><div class="bar"><i style="width:${f.pct}%;background:${f.warn ? 'var(--bad)' : 'var(--ok)'}"></i></div><span class="small muted">${f.hours} of ${f.required}</span></td><td>${f.structured} of ${f.structured_required}</td><td>${f.short ? `<span class="pill ${f.warn ? 'bad' : 'warn'}">${f.short} h short</span>` : '<span class="pill ok">Met</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No qualified members on file. Members are picked up from professional qualifications marked as member / qualified.</td></tr>'}</tbody></table></div></div>`, 'cpd');
  $('#cy').onchange = e => { cpdYear = +e.target.value; vCpdAdmin(); };
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
}
async function vCpd(id) {
  const self = !id || +id === sid0(), nav = PORTAL === 'admin' ? 'cpd' : 'mycpd'; loading(nav);
  const y = cpdYear || +today().slice(0, 4), d = await api('GET', `/api/cpd?year=${y}${self ? '' : '&staff=' + id}`);
  if (!d) return shell('<div class="card"><p>Your login is not linked to a staff record.</p></div>', nav);
  shell(`${PORTAL === 'admin' ? back('#cpd', 'All members') : ''}<div class="head"><div><h1>${self ? 'My CPD' : 'CPD — ' + esc(d.name)}</h1><p class="muted">${d.bodies.length ? 'Requirement for ' + esc(d.bodies.join(', ')) : 'No professional membership on file yet — you can still log CPD.'} · ${y}</p></div>${d.can_edit ? '<div class="acts"><button class="btn" id="addc">+ Add CPD</button></div>' : ''}</div>
  <div class="grid g3">${d.status.map(s => `<div class="card ktile"><h3>${esc(s.body)}</h3><div class="row2"><div><div class="num">${s.hours}<span style="font-size:18px;color:var(--mute)">/${s.required}</span></div><div class="sub">${s.structured} structured of ${s.structured_required} · ${s.short ? `<span class="${s.warn ? 'down' : ''}">${s.short} h to go</span>` : '<span class="up">requirement met</span>'}</div></div>${gauge(s.pct / 100, s.pct + '%', s.warn ? 'var(--bad)' : 'var(--ok)')}</div></div>`).join('') || '<div class="card"><p class="muted">No requirement set.</p></div>'}</div>
  <div class="card" style="margin-top:14px"><h2>Activities ${y}</h2><div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Activity</th><th>Body</th><th class="num">Hours</th><th>Type</th><th></th></tr></thead><tbody>${d.rows.map(r => `<tr><td class="nowrap">${fdate(r.date)}</td><td><b>${esc(r.title)}</b><div class="small muted">${esc(r.provider || '')}${r.file_id ? ` · <a href="/api/files/${r.file_id}" target="_blank" rel="noopener">certificate</a>` : ''}</div></td><td>${esc(r.body)}</td><td class="num">${r.hours}</td><td>${r.structured ? 'Structured' : 'Unstructured'}</td><td class="right nowrap">${r.verified_by ? '<span class="pill ok">Verified</span>' : isHR() ? `<button class="btn sm ghost" data-ver="cpd_${r.id}">Verify</button>` : ''}${isHR() || (d.can_edit && !r.verified_by) ? `<button class="btn sm ghost" data-del2="cpd_${r.id}">×</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing logged this year.</td></tr>'}</tbody></table></div></div>`, nav);
  $$('[data-ver]').forEach(b => b.onclick = guard(async () => { await api('POST', `/api/training/cpd/${b.dataset.ver.split('_')[1]}/verify`); vCpd(id); }));
  $$('[data-del2]').forEach(b => b.onclick = () => ask('Remove this CPD entry?', async () => { await api('DELETE', `/api/training/cpd/${b.dataset.del2.split('_')[1]}`); vCpd(id); }, 'Remove'));
  if ($('#addc')) $('#addc').onclick = () => modal(`<h2>Add CPD</h2><form id="cf" class="grid"><div class="grid g2"><label class="f">Body<select name="body">${[...new Set([...d.bodies, 'ICAP', 'ACCA'])].map(b => `<option>${esc(b)}</option>`).join('')}</select></label><label class="f">Date<input type="date" name="date" required value="${today()}"></label></div>
   <label class="f">Activity / course<input name="title" required></label><div class="grid g2"><label class="f">Provider<input name="provider"></label><label class="f">Hours / units<input type="number" step="0.5" name="hours" required></label></div>
   <label class="chk"><input type="checkbox" name="structured" checked>Structured / verifiable</label><label class="f">Certificate (PDF or image, optional)<input type="file" name="file" accept=".pdf,image/*"></label><p class="err" id="ce"></p>
   <div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Add</button></div></form>`, (m, close) => m.querySelector('#cf').onsubmit = async e => { e.preventDefault(); const f = e.target;
    try { let file_id = null; const sidT = self ? sid0() : +id; if (f.file.files[0]) { const fd = new FormData(); fd.append('file', f.file.files[0]); fd.append('kind', 'cpd_cert'); file_id = (await api('POST', `/api/staff/${sidT}/files`, fd, true)).id; }
      await api('POST', '/api/cpd', { staff_id: self ? undefined : +id, body: f.body.value, date: f.date.value, title: f.title.value, provider: f.provider.value, hours: f.hours.value, structured: f.structured.checked, file_id }); close(); vCpd(id); } catch (er) { m.querySelector('#ce').textContent = er.message; } });
}

/* ======================= TEAM CALENDAR ======================= */
const CALT = { leave: ['Leave', '#2E8B57', '#E3F3E8'], client: ['At client', '#4F2D7F', '#EFE7FA'], holiday: ['Holiday', '#C0392B', '#FCE7E4'], probation: ['Probation ends', '#A86200', '#FCEFD9'], articles: ['Contract ends', '#4B57B8', '#E5E8FA'], birthday: ['Birthday', '#B0458B', '#F7E4F0'] };
let calF = { month: '', partner: '', off: ['client'] };
async function vCalendar() {
  loading('calendar');
  const m = calF.month || monthNow(), d = await api('GET', `/api/calendar?month=${m}${calF.partner ? '&partner=' + calF.partner : ''}`);
  const ev = d.events.filter(e => !calF.off.includes(e.type));
  const first = new Date(m + '-01T00:00:00Z'), lead = (first.getUTCDay() + 6) % 7, days = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  const on = ds => ev.filter(e => e.from <= ds && e.to >= ds).sort((a, b) => Object.keys(CALT).indexOf(a.type) - Object.keys(CALT).indexOf(b.type));
  const chip = e => `<span class="evc" style="color:${CALT[e.type][1]};background:${CALT[e.type][2]}" title="${esc(e.title)}">${e.type === 'holiday' ? esc(e.title) : esc((e.person || e.title).split(' ')[0])}${e.type === 'client' ? ' @ ' + esc(e.client.split(' ')[0]) : e.type === 'leave' && e.status === 'Pending' ? ' (req.)' : ''}</span>`;
  const shift = n => { const x = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)); return x.toISOString().slice(0, 7); };
  shell(`<div class="head"><div><h1>Team calendar</h1><p class="muted">${isHR() ? 'Everyone' : PARTNER.length ? 'Your partner group' : 'Your team and sub-section'}: leave, client deployments, holidays and key dates.</p></div>
   <div class="acts"><button class="btn ghost sm" data-mv="-1">‹</button><span class="chip">${icon('cal')}${new Date(m + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span><button class="btn ghost sm" data-mv="1">›</button>${groupPicker('calp', calF.partner)}</div></div>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${Object.entries(CALT).map(([k, [t, c, bg]]) => `<button class="evc tg ${calF.off.includes(k) ? 'off' : ''}" data-tg="${k}" style="color:${c};background:${bg}">${t} · ${d.events.filter(e => e.type === k).length}</button>`).join('')}</div>
  <div class="card cal" style="padding:10px"><div class="calg">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => `<div class="calh">${x}</div>`).join('')}
   ${cells.map(ds => { if (!ds) return '<div class="calc empty"></div>'; const list = on(ds), wk = d.weekend.includes(new Date(ds + 'T00:00:00Z').getUTCDay());
     return `<div class="calc ${wk ? 'wk' : ''} ${ds === today() ? 'today' : ''}" data-day="${ds}"><div class="cdn">${+ds.slice(8)}</div><div class="evs">${list.slice(0, 3).map(chip).join('')}${list.length > 3 ? `<span class="more">+${list.length - 3} more</span>` : ''}</div><div class="dots">${[...new Set(list.map(e => e.type))].map(t => `<i style="background:${CALT[t][1]}"></i>`).join('')}</div></div>`; }).join('')}</div></div>`, 'calendar');
  $$('[data-mv]').forEach(b => b.onclick = () => { calF.month = shift(+b.dataset.mv); vCalendar(); });
  $$('[data-tg]').forEach(b => b.onclick = () => { const k = b.dataset.tg; calF.off = calF.off.includes(k) ? calF.off.filter(x => x !== k) : [...calF.off, k]; vCalendar(); });
  if ($('#calp')) $('#calp').onchange = e => { calF.partner = e.target.value; vCalendar(); };
  $$('[data-day]').forEach(c => c.onclick = () => { const list = on(c.dataset.day); if (!list.length) return; modal(`<h2>${longDate(c.dataset.day)}</h2>${list.map(e => `<div class="prow"><span class="evc" style="color:${CALT[e.type][1]};background:${CALT[e.type][2]}">${CALT[e.type][0]}</span><div class="t"><b>${esc(e.title)}</b><span>${e.from !== e.to ? fdate(e.from) + ' – ' + fdate(e.to) : ''}${e.status === 'Pending' ? ' · waiting for approval' : ''}</span></div></div>`).join('')}<div class="actions"><span></span><button class="btn" data-close>Close</button></div>`); });
}

/* ======================= ANNOUNCEMENTS ======================= */
const ANNC = { Notice: ['#4F2D7F', '#EFE7FA'], Holiday: ['#2E8B57', '#E3F3E8'], Policy: ['#4B57B8', '#E5E8FA'], Event: ['#A86200', '#FCEFD9'], Urgent: ['#C0392B', '#FCE7E4'] };
const annCard = a => `<div class="card ann ${a.read === false ? 'unread' : ''}"><div class="cardhd"><div><span class="evc" style="color:${ANNC[a.category]?.[0]};background:${ANNC[a.category]?.[1]}">${a.pinned ? '📌 ' : ''}${esc(a.category)}</span><h2 style="margin-top:8px">${esc(a.title)}</h2></div><span class="small muted nowrap">${fdate(a.starts_on)}</span></div><p style="white-space:pre-line;margin:6px 0 0">${esc(a.body)}</p><p class="small muted" style="margin:10px 0 0">${esc(a.created_name || 'HR')}</p></div>`;
async function vNews() {
  const nav = 'news'; loading(nav);
  if (adminUI()) {
    const rows = await api('GET', '/api/announcements?all=1');
    shell(`<div class="head"><div><h1>Announcements</h1><p class="muted">Notices shown on everyone's home page and in My tasks. With phone notifications on, they arrive on phones too. No emails.</p></div><div class="acts"><button class="btn" id="na">+ New announcement</button></div></div>
     <div class="card"><div class="scroll"><table class="stack"><thead><tr><th>Announcement</th><th>Audience</th><th>Showing</th><th class="num">Read by</th><th></th></tr></thead><tbody>${rows.map(a => `<tr><td><span class="evc" style="color:${ANNC[a.category]?.[0]};background:${ANNC[a.category]?.[1]}">${a.pinned ? '📌 ' : ''}${esc(a.category)}</span> <b>${esc(a.title)}</b><div class="small muted">${esc(a.body.slice(0, 90))}${a.body.length > 90 ? '…' : ''}</div></td>
      <td class="small">${a.partner_ids.length ? esc(ORG.filter(o => a.partner_ids.includes(o.id)).map(o => o.name).join(', ')) : 'Everyone'}${a.categories.length ? ' · ' + esc(a.categories.map(catName).join(', ')) : ''}</td><td class="small nowrap">${fdate(a.starts_on)} → ${a.ends_on ? fdate(a.ends_on) : 'no end'}</td><td class="num">${a.reads}</td><td class="right nowrap"><button class="btn sm ghost" data-ea="${a.id}">Edit</button><button class="btn sm ghost" data-da="${a.id}">×</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No announcements yet.</td></tr>'}</tbody></table></div></div>`, nav);
    const form = a => modal(`<h2>${a ? 'Edit' : 'New'} announcement</h2><form id="anf" class="grid"><label class="f">Title<input name="title" required value="${esc(a?.title || '')}"></label><label class="f">Message<textarea name="body" rows="5" required>${esc(a?.body || '')}</textarea></label>
      <div class="grid g2"><label class="f">Category<select name="category">${Object.keys(ANNC).map(c => `<option ${a?.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="chk" style="align-self:end"><input type="checkbox" name="pinned" ${a?.pinned ? 'checked' : ''}>Pin to the top</label>
      <label class="f">Show from<input type="date" name="starts_on" value="${esc(a?.starts_on || today())}"></label><label class="f">Until (optional)<input type="date" name="ends_on" value="${esc(a?.ends_on || '')}"></label></div>
      <div class="sec">Audience (leave all unticked for everyone)</div><div style="display:flex;flex-wrap:wrap;gap:4px 14px">${ORG.map(o => `<label class="chk"><input type="checkbox" name="p" value="${o.id}" ${a?.partner_ids?.includes(o.id) ? 'checked' : ''}>${esc(o.name)}</label>`).join('')}</div>
      <div style="display:flex;flex-wrap:wrap;gap:4px 14px">${Object.keys(CATS).map(c => `<label class="chk"><input type="checkbox" name="c" value="${c}" ${a?.categories?.includes(c) ? 'checked' : ''}>${catName(c)}</label>`).join('')}</div>
      ${a ? '' : '<label class="chk"><input type="checkbox" name="notify" checked>Send a phone notification to people who turned them on</label>'}<p class="err" id="ane"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">${a ? 'Save' : 'Post'}</button></div></form>`,
      (m, close) => m.querySelector('#anf').onsubmit = async e => { e.preventDefault(); const f = e.target;
        try { await api('POST', '/api/announcements', { id: a?.id, title: f.title.value, body: f.body.value, category: f.category.value, pinned: f.pinned.checked, starts_on: f.starts_on.value, ends_on: f.ends_on.value, partner_ids: [...f.querySelectorAll('[name=p]:checked')].map(x => +x.value), categories: [...f.querySelectorAll('[name=c]:checked')].map(x => x.value), notify: f.notify ? f.notify.checked : false }); close(); toast(a ? 'Saved' : 'Posted'); vNews(); } catch (er) { m.querySelector('#ane').textContent = er.message; } });
    $('#na').onclick = () => form(null); $$('[data-ea]').forEach(b => b.onclick = () => form(rows.find(x => x.id === +b.dataset.ea)));
    $$('[data-da]').forEach(b => b.onclick = () => ask('Delete this announcement?', async () => { await api('DELETE', '/api/announcements/' + b.dataset.da); vNews(); }, 'Delete'));
    return;
  }
  const rows = await api('GET', '/api/announcements');
  shell(`<div class="head"><div><h1>Announcements</h1><p class="muted">Notices from HR.</p></div></div><div class="grid" style="max-width:820px">${rows.map(annCard).join('') || '<div class="card"><p class="muted">No announcements right now.</p></div>'}</div>`, nav);
  for (const a of rows.filter(x => !x.read)) api('POST', `/api/announcements/${a.id}/read`).catch(() => {});
  setTimeout(() => loadMyTasks(), 800);
}

/* ======================= ID CARD & PHOTO ======================= */
async function vIdCard(id) {
  const sid = +id || sid0(), nav = PORTAL === 'admin' ? 'staff' : 'idcard'; loading(nav);
  const c = await api('GET', '/api/idcard/' + sid);
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print card</button>${c.photo ? '' : `<button class="btn soft" id="ph">Add a photo first</button>`}</div>
  <div class="idwrap"><div class="idcard"><div class="idtop"><div class="mark"><i></i>${esc(c.firm || S.firmName)}</div><span>STAFF ID</span></div>
   <div class="idph">${c.photo ? `<img src="/api/files/${c.photo}" alt="">` : `<span>${esc((c.name || '?').split(' ').map(x => x[0]).slice(0, 2).join(''))}</span>`}</div>
   <div class="idname">${esc(c.name)}</div><div class="iddes">${esc(c.designation || catName(c.category))}</div>
   <div class="idrow"><div><small>Staff code</small><b>${esc(c.code || '—')}</b></div><div class="idqr">${c.qr}</div></div>
   <div class="idsec">${esc(c.section || '')}</div><div class="idfoot">${c.status === 'Left' ? 'NOT VALID — left the firm' : 'Scan the code to verify'}</div></div>
  <div class="idcard back"><div class="idtop"><div class="mark"><i></i>${esc(c.firm || S.firmName)}</div></div><dl style="grid-template-columns:auto 1fr;margin-top:18px"><dt>Joined</dt><dd>${fdate(c.doj)}</dd><dt>CNIC</dt><dd>${esc(c.cnic || '—')}</dd><dt>Emergency</dt><dd>${esc(c.emergency || '—')}</dd></dl>
   <p class="small" style="margin-top:auto">This card remains the property of ${esc(c.firm || S.firmName)} and must be returned on leaving. If found, please return it to the firm's office.</p></div></div>
  <p class="muted small noprint" style="text-align:center">The QR code opens a verification page showing the name, code and whether the person is current staff. No other details are shown.</p>`, nav);
  if ($('#ph')) $('#ph').onclick = () => photoCrop(sid, () => vIdCard(id));
}
function photoCrop(staffId, after) {
  modal(`<h2>Profile photo</h2><p class="small muted">Choose a clear, front-facing photo. Drag to position it and use the slider to zoom.</p><input type="file" id="pf" accept="image/*"><div class="cropbox"><canvas id="pc" width="320" height="320"></canvas></div>
   <label class="f">Zoom<input type="range" id="pz" min="1" max="3" step="0.01" value="1"></label><p class="err" id="pe"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" id="ps" disabled>Save photo</button></div>`, (m, close) => {
    const cv = m.querySelector('#pc'), ctx = cv.getContext('2d'); let img = null, z = 1, ox = 0, oy = 0, drag = null;
    const draw = () => { ctx.clearRect(0, 0, 320, 320); if (!img) { ctx.fillStyle = '#EFE7FA'; ctx.fillRect(0, 0, 320, 320); return; } const s = Math.max(320 / img.width, 320 / img.height) * z; ctx.drawImage(img, 160 - img.width * s / 2 + ox, 160 - img.height * s / 2 + oy, img.width * s, img.height * s); };
    draw();
    m.querySelector('#pf').onchange = e => { const f = e.target.files[0]; if (!f) return; const u = URL.createObjectURL(f); const im = new Image(); im.onload = () => { img = im; z = 1; ox = oy = 0; m.querySelector('#pz').value = 1; draw(); m.querySelector('#ps').disabled = false; }; im.src = u; };
    m.querySelector('#pz').oninput = e => { z = +e.target.value; draw(); };
    cv.onpointerdown = e => { drag = [e.clientX - ox, e.clientY - oy]; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = e => { if (!drag) return; ox = e.clientX - drag[0]; oy = e.clientY - drag[1]; draw(); };
    cv.onpointerup = () => drag = null;
    m.querySelector('#ps').onclick = () => {
      const out = document.createElement('canvas'); out.width = out.height = 512; const o = out.getContext('2d'); o.drawImage(cv, 0, 0, 320, 320, 0, 0, 512, 512);
      out.toBlob(async b => { try { const fd = new FormData(); fd.append('file', b, 'photo.jpg'); fd.append('kind', 'photo'); await api('POST', `/api/staff/${staffId}/files`, fd, true); if (staffId === sid0()) ME = await api('GET', '/api/me'); close(); toast('Photo saved'); after && after(); } catch (er) { m.querySelector('#pe').textContent = er.message; } }, 'image/jpeg', 0.88);
    };
  });
}

/* ======================= DARK MODE & PHONE NOTIFICATIONS ======================= */
const themeNow = () => { try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; } };
function applyTheme() {
  const t = themeNow(), dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#17141C' : '#F5F3EE');
}
applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
function cycleTheme() { const n = { auto: 'dark', dark: 'light', light: 'auto' }[themeNow()]; try { localStorage.setItem('theme', n); } catch {} applyTheme(); toast(n === 'auto' ? 'Theme: follows your device' : n === 'dark' ? 'Dark mode on' : 'Light mode on'); render(); }
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
async function pushState() { if (!pushOK()) return 'unsupported'; const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription(); return sub ? 'on' : 'off'; }
async function togglePush() {
  if (!pushOK()) return modal(`<h2>Phone notifications</h2><p>${/iphone|ipad/i.test(navigator.userAgent) ? 'On iPhone, notifications work once the app is installed: open this site in Safari, tap Share → Add to Home Screen, then open the app from your home screen and turn notifications on from there.' : 'This browser does not support notifications. Use Chrome or Edge, or the installed app.'}</p><div class="actions"><span></span><button class="btn" data-close>OK</button></div>`);
  const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
  if (sub) { await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }); await sub.unsubscribe(); toast('Notifications turned off on this device'); return render(); }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return toast('Notifications were blocked. Allow them in your browser or phone settings for this app.');
  const { key } = await api('GET', '/api/push/key');
  const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
  await api('POST', '/api/push/subscribe', s.toJSON()); await api('POST', '/api/push/baseline'); await api('POST', '/api/push/test');
  toast('Notifications on — a test message is on its way'); render();
}
// extra items in the account menu and on the phone Menu sheet
let PUSHST = 'off';
async function decorateMenus() {
  PUSHST = await pushState().catch(() => 'unsupported');
  const t = themeNow(), lbl = t === 'auto' ? 'Theme: device' : t === 'dark' ? 'Theme: dark' : 'Theme: light';
  const extra = `<button type="button" data-x2="theme">${icon('cog')}${lbl}</button><button type="button" data-x2="push">${icon('bell')}Phone notifications: ${PUSHST === 'on' ? 'on' : PUSHST === 'unsupported' ? 'how to' : 'off'}</button>${PORTAL === 'emp' && sid0() ? `<a href="#idcard">${icon('badge')}My ID card</a>` : ''}`;
  const menu = document.querySelector('details.acct .menu'); if (menu && !menu.querySelector('[data-x2]')) menu.querySelector('hr')?.insertAdjacentHTML('afterend', extra);
  $$('[data-x2]').forEach(b => b.onclick = guard(async e => { e.preventDefault(); b.closest('details')?.removeAttribute('open'); b.dataset.x2 === 'theme' ? cycleTheme() : await togglePush(); }));
  const av = document.querySelector('details.acct summary .av'); if (av && ME?.photo && !av.querySelector('img')) av.innerHTML = `<img src="/api/files/${ME.photo}" alt="">`;
}
new MutationObserver(() => { if (document.querySelector('details.acct .menu') && !document.querySelector('[data-x2]')) decorateMenus(); }).observe(document.getElementById('root'), { childList: true });

/* ======================= REPORTS & HR PACK ======================= */
let repF = { kind: '', month: '', year: '', partner: '' };
async function vReports() {
  loading('reports');
  const list = await api('GET', '/api/reports/list');
  if (!repF.kind) repF.kind = list[0]?.key;
  const r = list.length ? await api('GET', `/api/reports/${repF.kind}?${new URLSearchParams({ month: repF.month || monthNow(), year: repF.year || today().slice(0, 4), partner: repF.partner })}`) : null;
  const qs = new URLSearchParams({ month: repF.month || monthNow(), year: repF.year || today().slice(0, 4), partner: repF.partner }).toString();
  const fmt = (v, t) => t === 'm' ? (+v || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 }) : v ?? '';
  shell(`<div class="head noprint"><div><h1>Reports & exports</h1><p class="muted">Preview, then download to Excel or print / save as PDF.</p></div><div class="acts"><a class="btn ghost" href="#hrpack">Monthly HR pack</a></div></div>
  <div class="grid g3 noprint" style="margin-bottom:14px">${list.map(x => `<button class="card qt rep ${x.key === repF.kind ? 'on' : ''}" data-rk="${x.key}" style="text-align:left;cursor:pointer;font:inherit"><span class="ic" style="background:var(--p3);color:var(--p)">${icon(x.key === 'payroll' ? 'wallet' : x.key === 'attendance' ? 'clock' : x.key === 'leave' ? 'cal' : x.key === 'trainees' ? 'book' : x.key === 'timesheets' ? 'brief' : 'users')}</span><div><b style="font-size:16px">${esc(x.title)}</b><span>${esc(x.desc)}</span></div></button>`).join('')}</div>
  ${r ? `<div class="card"><div class="cardhd noprint" style="align-items:center;flex-wrap:wrap"><div style="display:flex;gap:8px;flex-wrap:wrap">${['attendance', 'payroll', 'timesheets'].includes(repF.kind) ? `<input type="month" id="rm" value="${repF.month || monthNow()}" style="width:auto;border-radius:999px">` : ''}${repF.kind === 'leave' ? `<select id="ry" style="width:auto;border-radius:999px">${[0, 1, 2].map(i => `<option ${+(repF.year || today().slice(0, 4)) === +today().slice(0, 4) - i ? 'selected' : ''}>${+today().slice(0, 4) - i}</option>`).join('')}</select>` : ''}${groupPicker('rp', repF.partner)}</div>
   <div style="display:flex;gap:8px"><a class="btn ghost" href="/api/reports/${repF.kind}.xlsx?${qs}">${icon('dl')}Excel</a><button class="btn" onclick="window.print()">Print / PDF</button></div></div>
   <h2 style="margin:6px 0 2px">${esc(r.title)}</h2><p class="small muted">${r.rows.length} rows · ${new Date().toLocaleString('en-GB')}</p>
   <div class="scroll"><table class="rept"><thead><tr>${r.columns.map(c => `<th class="${['m', 'n'].includes(c[2]) ? 'num' : ''}">${esc(c[1])}</th>`).join('')}</tr></thead><tbody>${r.rows.map(x => `<tr>${r.columns.map(c => `<td class="${['m', 'n'].includes(c[2]) ? 'num' : ''}">${esc(fmt(x[c[0]], c[2]))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${r.columns.length}" class="muted">No data.</td></tr>`}
   ${r.totals && r.rows.length ? `<tr><td><b>Total</b></td>${r.columns.slice(1).map(c => `<td class="num"><b>${['m', 'n'].includes(c[2]) ? fmt(r.rows.reduce((a, x) => a + (+x[c[0]] || 0), 0), 'm') : ''}</b></td>`).join('')}</tr>` : ''}</tbody></table></div></div>` : '<div class="card"><p class="muted">No reports available for your login.</p></div>'}`, 'reports');
  $$('[data-rk]').forEach(b => b.onclick = () => { repF.kind = b.dataset.rk; vReports(); });
  if ($('#rm')) $('#rm').onchange = e => { repF.month = e.target.value; vReports(); };
  if ($('#ry')) $('#ry').onchange = e => { repF.year = e.target.value; vReports(); };
  if ($('#rp')) $('#rp').onchange = e => { repF.partner = e.target.value; vReports(); };
}
let packF = { month: '', partner: '' };
async function vHrPack() {
  loading('hrpack');
  if (!packF.month) { const d = new Date(); d.setDate(0); packF.month = d.toISOString().slice(0, 7); }
  if (!packF.partner && !isHR() && PARTNER.length === 1) packF.partner = String(PARTNER[0].id);
  if (!packF.partner && isHR() && ORG[0]) packF.partner = String(ORG[0].id);
  const p = await api('GET', `/api/hrpack?month=${packF.month}&partner=${packF.partner}`), T = p.rows.find(r => r.sub === 'Total') || {};
  const k = (t, v, s, c) => `<div class="card ktile"><h3>${t}</h3><div class="num" style="${c ? 'color:' + c : ''}">${v}</div><div class="sub">${s || ''}</div></div>`;
  shell(`<div class="head"><div><p class="muted small" style="margin:0">Monthly HR pack</p><h1>${esc(p.group)}</h1><p class="muted">${new Date(p.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} · by sub-section</p></div>
   <div class="acts noprint"><input type="month" id="pm" value="${packF.month}" style="width:auto;border-radius:999px">${groupPicker('pp', packF.partner, false)}<a class="btn ghost" href="/api/hrpack.xlsx?month=${packF.month}&partner=${packF.partner}">${icon('dl')}Excel</a><button class="btn" onclick="window.print()">Print / PDF</button></div></div>
  <div class="grid g4">${k('Headcount', T.closing ?? 0, `Opening ${T.opening ?? 0} · ${T.trainees ?? 0} trainees`)}${k('Joiners / leavers', `${T.joiners ?? 0} / ${T.leavers ?? 0}`, `Attrition ${T.attrition ?? 0}% (${T.attrition_annual ?? 0}% a year)`)}${k('Absenteeism', (T.absenteeism ?? 0) + '%', `${T.late ?? 0} late arrivals · ${T.leave_days ?? 0} leave days`, T.absenteeism > 5 ? 'var(--bad)' : '')}${k('Chargeability', T.chargeability == null ? '—' : T.chargeability + '%', `${T.overtime ?? 0} overtime hours (over ${p.day_hours} h/day)`)}</div>
  <div class="card" style="margin-top:14px"><h2>By sub-section</h2><div class="scroll"><table class="rept"><thead><tr><th>Sub-section</th><th class="num">Opening</th><th class="num">Joiners</th><th class="num">Leavers</th><th class="num">Closing</th><th class="num">Trainees</th><th class="num">Attrition %</th><th class="num">Absenteeism %</th><th class="num">Late</th><th class="num">Overtime h</th><th class="num">Leave days</th><th class="num">Chargeability %</th></tr></thead><tbody>
   ${p.rows.map(r => `<tr style="${r.sub === 'Total' ? 'font-weight:700' : ''}"><td>${esc(r.sub)}</td><td class="num">${r.opening}</td><td class="num">${r.joiners}</td><td class="num">${r.leavers}</td><td class="num">${r.closing}</td><td class="num">${r.trainees}</td><td class="num">${r.attrition}</td><td class="num">${r.absenteeism}</td><td class="num">${r.late}</td><td class="num">${r.overtime}</td><td class="num">${r.leave_days}</td><td class="num">${r.chargeability ?? '—'}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="grid g2" style="margin-top:14px"><div class="card"><h2>Joiners</h2>${p.joiners.map(j => `<div class="row"><span><b>${esc(j.name)}</b> · ${esc(j.designation || '')} · ${esc(j.sub)}</span><span class="small muted">${fdate(j.doj)}</span></div>`).join('') || '<p class="muted">None this month.</p>'}</div>
   <div class="card"><h2>Leavers</h2>${p.leavers.map(j => `<div class="row"><span><b>${esc(j.name)}</b> · ${esc(j.sub)} · ${esc(j.reason || '')}</span><span class="small muted">${fdate(j.date)}</span></div>`).join('') || '<p class="muted">None this month.</p>'}</div>
   <div class="card"><h2>Confirmations & probation</h2>${p.confirmations.map(c => `<div class="row"><span>${esc(c.name)}</span><span class="pill ok">${esc(c.status === 'registration' ? 'Probation cleared' : 'Confirmed')}</span></div>`).join('') || '<p class="muted">None this month.</p>'}</div>
   <div class="card"><h2>Training contracts ending (90 days)</h2>${p.contracts_ending.map(c => `<div class="row"><span>${esc(c.name)}</span><span class="small muted">${fdate(c.end)}</span></div>`).join('') || '<p class="muted">None.</p>'}</div></div>
  <p class="small muted" style="margin-top:12px">Attrition = leavers ÷ average headcount. Absenteeism = working days not marked and not on approved leave ÷ expected working days. Chargeability from timesheets.</p>`, 'hrpack');
  $('#pm').onchange = e => { packF.month = e.target.value; vHrPack(); };
  if ($('#pp')) $('#pp').onchange = e => { packF.partner = e.target.value; vHrPack(); };
}

/* ======================= CERTIFICATES ======================= */
async function vCerts(id) {
  const sid = +id || sid0(), nav = PORTAL === 'admin' ? 'staff' : 'certs'; loading(nav);
  const years = await api('GET', '/api/certificates/years');
  shell(`${PORTAL === 'admin' ? back('#staff-' + sid, 'Profile') : ''}<div class="head"><div><h1>Certificates</h1><p class="muted">Salary and tax deduction certificates for each tax year, from approved payroll. Print or save as PDF.</p></div></div>
  <div class="grid g2">${years.map(y => `<div class="card"><h2>${esc(y.name.replace(/ salary slabs/i, ''))}</h2><p class="muted small">${fdate(y.start_date)} – ${fdate(y.end_date)}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="#salcert-${sid}_${y.id}">Salary certificate</a><a class="btn ghost" href="#taxcert-${sid}_${y.id}">Tax deduction certificate</a></div></div>`).join('') || '<div class="card"><p class="muted">No tax years set up yet.</p></div>'}</div>`, nav);
}
async function vSalCert(arg) {
  const [sid, yid] = String(arg).split('_'), nav = PORTAL === 'admin' ? 'staff' : 'certs'; loading(nav);
  const c = await api('GET', `/api/certificates/salary/${sid}/${yid}`), t = k => c.lines.reduce((a, l) => a + l[k], 0);
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print / save as PDF</button></div>
  <div class="slip letter"><header><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(c.firm)}</div><div class="small right">Date: ${longDate(c.issued)}${c.firm_ntn ? '<br>NTN: ' + esc(c.firm_ntn) : ''}</div></header>
  <h2 style="text-align:center;margin:6px 0 18px">SALARY CERTIFICATE</h2><p>This is to certify that <b>${esc(c.name)}</b>${c.father ? ', son / daughter of ' + esc(c.father) : ''}${c.cnic ? ', CNIC ' + esc(c.cnic) : ''}, staff code ${esc(c.code || '')}, ${c.exit_date ? 'was' : 'is'} employed with us as <b>${esc(c.designation || '')}</b> since ${longDate(c.doj)}${c.exit_date ? ' until ' + longDate(c.exit_date) : ''}.</p>
  <p>The salary paid for ${esc(c.year.name.replace(/ salary slabs/i, ''))} (${fdate(c.year.start_date)} – ${fdate(c.year.end_date)}) was:</p>
  <table><thead><tr><th>Month</th><th class="num">Gross</th><th class="num">Bonus</th><th class="num">Income tax</th><th class="num">PF</th><th class="num">EOBI</th><th class="num">Net paid</th></tr></thead><tbody>${c.lines.map(l => `<tr><td>${esc(l.month)}</td><td class="num">${rs(l.gross)}</td><td class="num">${l.bonus ? rs(l.bonus) : '—'}</td><td class="num">${rs(l.tax)}</td><td class="num">${rs(l.pf)}</td><td class="num">${rs(l.eobi)}</td><td class="num">${rs(l.net)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No approved payroll in this tax year.</td></tr>'}
  <tr><td><b>Total</b></td>${['gross', 'bonus', 'tax', 'pf', 'eobi', 'net'].map(k => `<td class="num"><b>${rs(t(k))}</b></td>`).join('')}</tr></tbody></table>
  ${c.items.length ? `<p class="small" style="margin-top:12px"><b>Gross pay made up of:</b> ${c.items.map(i => `${esc(i.name)} ${rs(i.amount)}`).join(' · ')}</p>` : ''}
  <p>This certificate is issued at the request of the employee without any liability on the part of the firm.</p><div class="sigbox"><p class="small muted" style="margin:0">For ${esc(c.firm)}</p><p style="margin:26px 0 0"><b>Human Resources</b></p></div></div>`, nav);
}
async function vTaxCert(arg) {
  const [sid, yid] = String(arg).split('_'), nav = PORTAL === 'admin' ? 'staff' : 'certs'; loading(nav);
  const [t, c] = await Promise.all([api('GET', `/api/payroll/tax-statement/${sid}/${yid}`), api('GET', `/api/certificates/salary/${sid}/${yid}`)]);
  const lines = t.lines.filter(l => l.status !== 'draft'), sum = k => lines.reduce((a, l) => a + (+l[k] || 0), 0);
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print / save as PDF</button></div>
  <div class="slip letter"><header><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(c.firm)}</div><div class="small right">Date: ${longDate(c.issued)}${c.firm_ntn ? '<br>NTN: ' + esc(c.firm_ntn) : ''}</div></header>
  <h2 style="text-align:center;margin:6px 0 4px">CERTIFICATE OF DEDUCTION OF INCOME TAX ON SALARY</h2><p class="small muted" style="text-align:center;margin:0 0 16px">Under section 149 of the Income Tax Ordinance, 2001 · ${esc(t.year.name.replace(/ salary slabs/i, ''))}</p>
  <dl style="grid-template-columns:auto 1fr"><dt>Employee</dt><dd><b>${esc(t.name)}</b> (${esc(t.code || '')})</dd><dt>CNIC</dt><dd>${esc(t.cnic || '—')}</dd><dt>NTN</dt><dd>${esc(t.ntn || '—')}</dd><dt>Period</dt><dd>${fdate(t.year.start_date)} – ${fdate(t.year.end_date)}</dd></dl>
  <table style="margin-top:14px"><thead><tr><th>Month</th><th class="num">Gross salary</th><th class="num">Taxable income</th><th class="num">Tax deducted</th></tr></thead><tbody>${lines.map(l => `<tr><td>${esc(l.month)}</td><td class="num">${rs(l.gross + (l.bonus || 0))}</td><td class="num">${rs(l.taxable_income)}</td><td class="num">${rs(l.income_tax)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No approved payroll in this tax year.</td></tr>'}
  <tr><td><b>Total</b></td><td class="num"><b>${rs(sum('gross') + sum('bonus'))}</b></td><td class="num"><b>${rs(sum('taxable_income'))}</b></td><td class="num"><b>${rs(sum('income_tax'))}</b></td></tr></tbody></table>
  <p style="margin-top:14px">Certified that the sum of <b>${rs(sum('income_tax'))}</b> has been deducted as income tax from the salary paid to the above employee during the period stated and deposited in the Government treasury.</p>
  <div class="sigbox"><p class="small muted" style="margin:0">For ${esc(c.firm)} (withholding agent)</p><p style="margin:26px 0 0"><b>Authorised signatory</b></p></div></div>`, nav);
}

/* ======================= PROVIDENT FUND ======================= */
async function vPF(id) {
  if (id) return vPFLedger(id);
  loading('pf');
  const rows = await api('GET', '/api/pf');
  const tot = k => rows.reduce((a, r) => a + r[k], 0);
  shell(`<div class="head"><div><h1>Provident fund</h1><p class="muted">Members' balances from payroll contributions, opening balances, profit, withdrawals and loans against PF.</p></div></div>
  <div class="grid g4"><div class="card ktile"><h3>Members</h3><div class="num">${rows.length}</div></div><div class="card ktile"><h3>Fund balance</h3><div class="num" style="font-size:30px">${rs(tot('balance'))}</div></div><div class="card ktile"><h3>Loans outstanding</h3><div class="num" style="font-size:30px">${rs(tot('outstanding'))}</div></div><div class="card ktile"><h3>Contributions</h3><div class="num" style="font-size:30px">${rs(tot('own') + tot('firm'))}</div><div class="sub">Employee ${rs(tot('own'))} · firm ${rs(tot('firm'))}</div></div></div>
  <div class="card" style="margin-top:14px"><div class="scroll"><table class="stack"><thead><tr><th>Member</th><th class="num">Employee</th><th class="num">Firm</th><th class="num">Loan outstanding</th><th class="num">Balance</th><th class="num">Can borrow</th></tr></thead><tbody>${rows.map(r => `<tr class="click" data-go="#pf-${r.id}"><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.code || '')}${r.status === 'Left' ? ' · left' : ''}${r.in_pf ? '' : ' · not contributing'}</div></td><td class="num">${rs(r.own)}</td><td class="num">${rs(r.firm)}</td><td class="num">${r.outstanding ? rs(r.outstanding) : '—'}</td><td class="num"><b>${rs(r.balance)}</b></td><td class="num">${rs(r.available)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No members yet. Members join when "in PF" is ticked in Payroll › Salaries, or after signing the PF consent.</td></tr>'}</tbody></table></div></div>`, 'pf');
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
}
async function vPFLedger(id) {
  const sid = +id || sid0(), nav = PORTAL === 'admin' ? 'pf' : 'mypf'; loading(nav);
  const l = await api('GET', '/api/pf/' + sid);
  shell(`${PORTAL === 'admin' ? back('#pf', 'All members') : ''}<div class="head"><div><h1>${PORTAL === 'admin' ? 'PF — ' + esc(l.name) : 'My provident fund'}</h1><p class="muted">${esc(l.code || '')}${l.in_pf ? ' · contributing through payroll' : ' · not currently contributing'}</p></div>
   ${adminUI() ? `<div class="acts"><button class="btn ghost" id="pfe">+ Ledger entry</button>${canApprove() ? '<button class="btn" id="pfl">Grant loan against PF</button>' : ''}</div>` : ''}</div>
  <div class="grid g4"><div class="card ktile"><h3>Balance</h3><div class="num" style="font-size:30px">${rs(l.balance)}</div></div><div class="card ktile"><h3>${PORTAL === 'admin' ? 'Employee' : 'Your'} contributions</h3><div class="num" style="font-size:30px">${rs(l.own)}</div></div><div class="card ktile"><h3>Firm contributions</h3><div class="num" style="font-size:30px">${rs(l.firm)}</div></div>
   <div class="card ktile"><h3>Loan</h3><div class="num" style="font-size:30px">${l.outstanding ? rs(l.outstanding) : '—'}</div><div class="sub">${l.outstanding ? 'outstanding, recovered through payroll' : `Up to ${rs(l.available)} available (${l.loan_pct}% of the fund)`}</div></div></div>
  <div class="card" style="margin-top:14px"><h2>Ledger</h2><div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Details</th><th class="num">Amount</th><th class="num">Balance</th>${adminUI() ? '<th></th>' : ''}</tr></thead><tbody>${l.entries.slice().reverse().map(e => `<tr><td class="nowrap">${fdate(e.date)}</td><td>${esc(e.text)}</td><td class="num" style="color:${e.amount < 0 ? 'var(--bad)' : 'var(--ok)'}">${e.amount < 0 ? '−' : '+'}${rs(Math.abs(e.amount))}</td><td class="num"><b>${rs(e.balance)}</b></td>${adminUI() ? `<td>${e.id && canApprove() ? `<button class="btn sm ghost" data-dpf="${e.id}">×</button>` : ''}</td>` : ''}</tr>`).join('') || '<tr><td colspan="5" class="muted">No entries yet.</td></tr>'}</tbody></table></div></div>`, nav);
  if ($('#pfe')) $('#pfe').onclick = () => modal(`<h2>Ledger entry</h2><form id="pef" class="grid"><div class="grid g2"><label class="f">Kind<select name="kind"><option value="opening">Opening balance</option><option value="profit">Profit credited</option><option value="withdrawal">Withdrawal</option><option value="adjustment">Adjustment (+/−)</option></select></label><label class="f">Date<input type="date" name="date" required value="${today()}"></label></div>
   <label class="f">Amount<input type="number" step="0.01" name="amount" required></label><label class="f">Notes<input name="notes"></label><p class="err" id="pee"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Add</button></div></form>`,
    (m, close) => m.querySelector('#pef').onsubmit = async e => { e.preventDefault(); try { await api('POST', `/api/pf/${sid}/entry`, Object.fromEntries(new FormData(e.target))); close(); vPFLedger(id); } catch (er) { m.querySelector('#pee').textContent = er.message; } });
  if ($('#pfl')) $('#pfl').onclick = () => modal(`<h2>Loan against PF</h2><p class="small muted">Up to ${rs(l.available)} can be lent now (${l.loan_pct}% of the fund less loans outstanding). It is recovered automatically in payroll.</p><form id="plf" class="grid"><div class="grid g2"><label class="f">Amount<input type="number" name="amount" required max="${l.available}"></label><label class="f">Monthly instalment<input type="number" name="instalment" required></label>
   <label class="f">First recovery month<input type="month" name="first_month" required value="${new Date(new Date().getFullYear(), new Date().getMonth() + 1, 15).toISOString().slice(0, 7)}"></label><label class="f">Reference<input name="reference"></label></div><p class="err" id="ple"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Grant loan</button></div></form>`,
    (m, close) => m.querySelector('#plf').onsubmit = async e => { e.preventDefault(); try { await api('POST', `/api/pf/${sid}/loan`, Object.fromEntries(new FormData(e.target))); close(); toast('Loan recorded — recovery starts in payroll'); vPFLedger(id); } catch (er) { m.querySelector('#ple').textContent = er.message; } });
  $$('[data-dpf]').forEach(b => b.onclick = () => ask('Delete this ledger entry?', async () => { await api('DELETE', '/api/pf/entry/' + b.dataset.dpf); vPFLedger(id); }, 'Delete'));
}

/* ======================= OVERTIME ======================= */
const hrs = m => (m / 60).toFixed(1).replace(/\.0$/, '');
let otF = { month: '', partner: '' };
async function vOvertime() {
  const nav = PORTAL === 'admin' ? 'overtime' : 'teamot'; loading(nav);
  if (!otF.month) otF.month = monthNow();
  const d = await api('GET', `/api/overtime?month=${otF.month}${otF.partner ? '&partner=' + otF.partner : ''}`), C = d.config;
  const list = d.people.filter(p => p.minutes > 0 || p.approved), tot = k => list.reduce((a, p) => a + (p[k] || 0), 0);
  const pend = list.filter(p => p.eligible && p.payable_minutes && !p.approved);
  shell(`<div class="head"><div><h1>Overtime</h1><p class="muted">Office ${esc(C.start)}–${esc(C.end)} · overtime after ${C.std} hours a day${C.weekend_all ? '; weekends and holidays count in full' : ''} · from check-in and check-out times</p></div>
   <div class="acts"><input type="month" id="otm" value="${otF.month}" style="width:auto;border-radius:999px">${groupPicker('otp', otF.partner)}${canApprove() && adminUI() ? '<button class="btn ghost" id="ots">Rules & rate</button>' : ''}</div></div>
  <div class="grid g4"><div class="card ktile"><h3>Staff with overtime</h3><div class="num" data-count="${list.length}">${list.length}</div></div><div class="card ktile"><h3>Overtime hours</h3><div class="num">${hrs(tot('minutes'))}</div><div class="sub">${hrs(tot('weekend_minutes'))} h on weekends / holidays</div></div>
   <div class="card ktile"><h3>Overtime pay</h3><div class="num" style="font-size:30px">${C.pay ? rs(tot('amount')) : '—'}</div><div class="sub">${C.pay ? `${C.basis === 'basic' ? 'Basic' : 'Gross'} ÷ 30 ÷ ${C.std} h × ${C.multiplier}` : 'Overtime is tracked, not paid'}</div></div>
   <div class="card ktile"><h3>To approve</h3><div class="num" style="color:${pend.length ? 'var(--warn)' : 'inherit'}">${pend.length}</div><div class="sub">${list.filter(p => p.approved).length} approved for payroll</div></div></div>
  <div class="card" style="margin-top:14px"><div class="cardhd" style="align-items:center"><h2>Each employee · ${new Date(otF.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>${canApprove() && adminUI() && pend.length ? `<button class="btn" id="otapp">Approve selected → payroll</button>` : ''}</div>
   <div class="scroll"><table class="stack"><thead><tr>${canApprove() && adminUI() ? '<th><input type="checkbox" id="otall" checked aria-label="Select all"></th>' : ''}<th>Name</th><th class="num">Days</th><th class="num">Weekday h</th><th class="num">Weekend / holiday h</th><th class="num">Total h</th><th class="num">Rate / h</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>
   ${list.map(p => `<tr class="click" data-otp="${p.id}">${canApprove() && adminUI() ? `<td data-l="">${p.eligible && p.payable_minutes && !p.approved ? `<input type="checkbox" class="otc" value="${p.id}" checked onclick="event.stopPropagation()">` : ''}</td>` : ''}<td data-l="Name"><b>${esc(p.name)}</b><div class="small muted">${esc(p.code || '')} · ${esc(p.designation || catName(p.category))}${p.missing_out ? ` · <span class="down">${p.missing_out} day(s) without check-out</span>` : ''}</div></td>
    <td data-l="Days" class="num">${p.days}</td><td data-l="Weekday h" class="num">${hrs(p.weekday_minutes)}</td><td data-l="Weekend h" class="num">${hrs(p.weekend_minutes)}</td><td data-l="Total h" class="num"><b>${hrs(p.minutes)}</b></td><td data-l="Rate" class="num">${p.eligible && C.pay ? rs(p.rate) : '—'}</td>
    <td data-l="Amount" class="num">${p.approved ? `<b>${rs(p.approved.amount)}</b>` : p.eligible && C.pay ? rs(p.amount) : '—'}</td><td data-l="Status">${p.approved ? `<span class="pill ok">Approved${p.approved.paid_minutes !== p.minutes ? ' · ' + hrs(p.approved.paid_minutes) + ' h' : ''}</span>` : !p.eligible ? '<span class="pill grey">Not eligible</span>' : '<span class="pill warn">Pending</span>'}</td></tr>`).join('') || `<tr><td colspan="9" class="muted">No overtime recorded this month.</td></tr>`}
   ${list.length ? `<tr>${canApprove() && adminUI() ? '<td></td>' : ''}<td><b>Total</b></td><td></td><td class="num"><b>${hrs(tot('weekday_minutes'))}</b></td><td class="num"><b>${hrs(tot('weekend_minutes'))}</b></td><td class="num"><b>${hrs(tot('minutes'))}</b></td><td></td><td class="num"><b>${rs(tot('amount'))}</b></td><td></td></tr>` : ''}</tbody></table></div>
   <p class="small muted" style="margin-top:10px">Click a row for the day-by-day breakdown. Approved overtime is added to that month's payroll as "Overtime" (taxable). Days without a check-out give no overtime.</p></div>`, nav);
  countUp($('main'));
  $('#otm').onchange = e => { otF.month = e.target.value; vOvertime(); };
  if ($('#otp')) $('#otp').onchange = e => { otF.partner = e.target.value; vOvertime(); };
  if ($('#otall')) $('#otall').onchange = e => $$('.otc').forEach(c => c.checked = e.target.checked);
  $$('[data-otp]').forEach(r => r.onclick = () => otDays(+r.dataset.otp));
  if ($('#otapp')) $('#otapp').onclick = () => { const ids = $$('.otc:checked').map(c => +c.value); if (!ids.length) return toast('Select at least one person');
    const amt = list.filter(p => ids.includes(p.id)).reduce((a, p) => a + p.amount, 0);
    ask(`Approve overtime for ${ids.length} people (${rs(amt)}) into the ${otF.month} payroll?`, async () => { const r = await api('POST', '/api/overtime/approve', { month: otF.month, staff_ids: ids }); toast(`Approved for ${r.approved} people`); vOvertime(); }, 'Approve'); };
  if ($('#ots')) $('#ots').onclick = guard(async () => { const c = await api('GET', '/api/overtime-settings');
    modal(`<h2>Overtime rules & rate</h2><p class="small muted">Office hours and the 9-hour day are set in Attendance › Rules.</p><form id="osf" class="grid"><label class="chk"><input type="checkbox" name="pay" ${c.pay ? 'checked' : ''}>Pay overtime through payroll</label>
     <div class="grid g2"><label class="f">Hourly rate based on<select name="basis"><option value="gross" ${c.basis === 'gross' ? 'selected' : ''}>Gross salary</option><option value="basic" ${c.basis === 'basic' ? 'selected' : ''}>Basic salary</option></select></label><label class="f">Multiplier (1 = normal rate, 2 = double)<input type="number" step="0.25" name="multiplier" value="${c.multiplier}"></label>
     <label class="f">Count overtime only if at least (minutes)<input type="number" name="min_minutes" value="${c.min_minutes}"></label><label class="f">Round down to blocks of (minutes)<input type="number" name="round_to" value="${c.round_to}"></label>
     <label class="f">Monthly cap (hours, 0 = no cap)<input type="number" name="monthly_cap_hours" value="${c.monthly_cap_hours}"></label><label class="chk" style="align-self:end"><input type="checkbox" name="weekend_all" ${c.weekend_all ? 'checked' : ''}>Weekends & holidays count in full</label></div>
     <div class="sec">Who gets overtime</div><div style="display:flex;gap:4px 16px;flex-wrap:wrap">${['employee', 'ca_trainee', 'acca'].map(k => `<label class="chk"><input type="checkbox" name="el" value="${k}" ${c.eligible.includes(k) ? 'checked' : ''}>${catName(k)}</label>`).join('')}<label class="chk"><input type="checkbox" name="exm" ${c.exclude_roles.includes('manager') ? 'checked' : ''}>Exclude managers / reporting heads</label></div>
     <p class="small muted">Hourly rate = ${'monthly salary ÷ 30 days ÷ ' + c.std + ' hours'} × multiplier.</p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`,
     (m, close) => m.querySelector('#osf').onsubmit = guard(async e => { e.preventDefault(); const f = e.target;
       await api('PUT', '/api/overtime-settings', { pay: f.pay.checked, basis: f.basis.value, multiplier: f.multiplier.value, min_minutes: f.min_minutes.value, round_to: f.round_to.value, monthly_cap_hours: f.monthly_cap_hours.value, weekend_all: f.weekend_all.checked, eligible: [...f.querySelectorAll('[name=el]:checked')].map(x => x.value), exclude_roles: f.exm.checked ? ['manager'] : [] });
       close(); toast('Saved'); vOvertime(); })); });
}
async function otDays(sid, month) {
  const d = await api('GET', `/api/overtime/${sid}?month=${month || otF.month || monthNow()}`);
  drawer(`${esc(d.name)} · overtime`, `<div class="grid g3" style="margin-bottom:12px"><div class="mini-k"><b>${hrs(d.minutes)} h</b><span>overtime</span></div><div class="mini-k"><b>${d.days}</b><span>days</span></div><div class="mini-k"><b>${d.eligible && d.config.pay ? rs(d.approved ? d.approved.amount : d.amount) : '—'}</b><span>${d.approved ? 'approved' : 'estimated'}</span></div></div>
   <table><thead><tr><th>Date</th><th>In</th><th>Out</th><th class="num">Worked</th><th class="num">Overtime</th></tr></thead><tbody>${d.daily.map(x => `<tr style="${x.ot ? '' : 'opacity:.55'}"><td class="nowrap">${new Date(x.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}${x.off ? ` <span class="pill grey">${x.off}</span>` : ''}</td><td>${esc(x.in_time)}</td><td>${x.out_time ? esc(x.out_time) : '<span class="down">—</span>'}</td><td class="num">${x.worked == null ? '—' : hrs(x.worked)}</td><td class="num"><b>${x.ot ? hrs(x.ot) + ' h' : ''}</b></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No attendance this month.</td></tr>'}</tbody></table>
   <p class="small muted" style="margin-top:10px">Standard day ${d.config.std} h (${esc(d.config.start)}–${esc(d.config.end)}). Overtime is counted in ${d.config.round_to}-minute blocks, from ${d.config.min_minutes} minutes.</p>`);
}
async function vMyOt() {
  loading('myot'); if (!otF.month) otF.month = monthNow();
  const d = await api('GET', `/api/overtime?month=${otF.month}`), p = d.people[0], C = d.config;
  shell(`<div class="head"><div><h1>My overtime</h1><p class="muted">Office ${esc(C.start)}–${esc(C.end)}. Time after ${C.std} hours a day${C.weekend_all ? ', and all time on weekends and holidays,' : ''} counts as overtime.</p></div><div class="acts"><input type="month" id="otm" value="${otF.month}" style="width:auto;border-radius:999px"></div></div>
  ${p ? `<div class="grid g4"><div class="card ktile"><h3>Overtime</h3><div class="num">${hrs(p.minutes)} h</div><div class="sub">${p.days} days</div></div><div class="card ktile"><h3>Weekend / holiday</h3><div class="num">${hrs(p.weekend_minutes)} h</div></div>
   <div class="card ktile"><h3>${p.approved ? 'Approved pay' : 'Estimated pay'}</h3><div class="num" style="font-size:30px">${p.eligible && C.pay ? rs(p.approved ? p.approved.amount : p.amount) : '—'}</div><div class="sub">${!p.eligible ? 'Your role is not paid overtime' : p.approved ? 'In this month\'s payroll' : 'Waiting for HR approval'}</div></div>
   <div class="card ktile"><h3>Days without check-out</h3><div class="num" style="color:${p.missing_out ? 'var(--bad)' : 'inherit'}">${p.missing_out}</div><div class="sub">Check out each day so your hours count</div></div></div>
   <button class="btn ghost" id="otd" style="margin-top:14px">Day-by-day breakdown</button>` : '<div class="card"><p class="muted">No attendance this month.</p></div>'}`, 'myot');
  $('#otm').onchange = e => { otF.month = e.target.value; vMyOt(); };
  if ($('#otd')) $('#otd').onclick = () => otDays(p.id);
}

/* ======================= PROMOTIONS & INCREMENTS (July cycle) ======================= */
let incF = { year: '', partner: '', status: '', fresh: false };
const INCST = { draft: ['To recommend', 'grey'], recommended: ['Recommended', 'warn'], approved: ['Approved', ''], applied: ['Applied', 'ok'] };
async function vIncrements() {
  const nav = 'increments'; loading(nav);
  const d = await api('GET', '/api/increments' + (incF.year ? '?year=' + incF.year : '')), c = incF.fresh ? null : d.cycle; incF.fresh = false;
  if (!c) {
    shell(`<div class="head"><div><h1>Promotions & increments</h1><p class="muted">Yearly cycle effective 1 July.</p></div></div>
     ${d.can_open ? `<div class="card" style="max-width:640px"><h2>Open the July ${d.upcoming_year} cycle</h2><p class="muted">Everyone eligible gets a draft proposal. Each partner recommends a rating, increment and any promotion for their group; you approve; applying writes the 1 July salaries and issues letters.</p>
      <form id="ocf" class="grid"><div class="grid g2"><label class="f">Cycle (effective 1 July)<input type="number" name="year" value="${d.upcoming_year}"></label><label class="f">Increment budget (% of payroll)<input type="number" step="0.5" name="budget_pct" value="10"></label>
      <label class="f">Partners recommend by<input type="date" name="recommend_by" value="${d.upcoming_year}-06-10"></label><label class="f">Eligible if joined on or before<input type="date" name="eligible_before" value="${d.upcoming_year - 1}-12-31"></label></div>
      <div class="sec">Guide % by rating (partners can change it per person)</div><div class="grid g3">${d.ratings.map(r => `<label class="f">${r}<input type="number" step="0.5" name="g_${r}" value="${d.guide[r]}"></label>`).join('')}</div>
      <div class="actions"><span></span><button class="btn">Open cycle</button></div></form></div>` : '<div class="card"><p class="muted">No cycle is open yet. HR opens it before July.</p></div>'}`, nav);
    if ($('#ocf')) $('#ocf').onsubmit = guard(async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
      const r = await api('POST', '/api/increments/cycles', { year: f.year, budget_pct: f.budget_pct, recommend_by: f.recommend_by, eligible_before: f.eligible_before, guide: Object.fromEntries(d.ratings.map(x => [x, +f['g_' + x]])) });
      toast(`Cycle opened — ${r.eligible} people eligible`); incF.year = f.year; incF.fresh = false; vIncrements(); });
    return;
  }
  const all = d.proposals, groups = [...new Set(all.map(p => p.partner))];
  const list = all.filter(p => (!incF.partner || p.partner === incF.partner) && (!incF.status || p.status === incF.status));
  const cur = all.reduce((a, p) => a + p.current_gross, 0), nw = all.reduce((a, p) => a + p.new_gross, 0), pct = cur ? (nw - cur) / cur * 100 : 0;
  const cnt = k => all.filter(p => p.status === k).length, open = c.status === 'open';
  const row = p => { const lock = !open || p.status === 'applied' || (p.status === 'approved' && !d.can_open);
    return `<tr data-pid="${p.id}"><td data-l="Name"><div style="display:flex;gap:10px;align-items:center">${avatar(p.name, 'sm')}<div><b>${esc(p.name)}</b><div class="small muted">${esc(p.code || '')} · ${esc(p.sub)} · joined ${fdate(p.doj)}</div></div></div></td>
    <td data-l="Designation">${esc(p.current_designation || '—')}${p.promote ? `<div class="small" style="color:var(--p)">→ ${esc(p.new_designation)}</div>` : ''}</td>
    <td data-l="Rating">${lock ? esc(p.rating || '—') : `<select data-f="rating" style="min-width:150px"><option value="">Rate…</option>${d.ratings.map(r => `<option ${p.rating === r ? 'selected' : ''}>${r}</option>`).join('')}</select>`}</td>
    <td data-l="Increment %" class="num">${lock ? (p.inc_pct ?? '—') : `<input type="number" step="0.5" min="0" data-f="inc_pct" value="${p.inc_pct ?? ''}" style="width:78px;text-align:right">`}</td>
    <td data-l="Gross now" class="num">${rs(p.current_gross)}</td><td data-l="New gross" class="num"><b>${rs(p.new_gross)}</b>${p.new_gross > p.current_gross ? `<div class="small up">+${rs(p.new_gross - p.current_gross)}</div>` : ''}</td>
    <td data-l="Promotion">${lock ? (p.promote ? '✓' : '') : `<label class="chk"><input type="checkbox" data-f="promote" ${p.promote ? 'checked' : ''}>Promote</label><input data-f="new_designation" list="desigs" placeholder="New designation" value="${esc(p.promote ? p.new_designation : '')}" style="${p.promote ? '' : 'display:none;'}margin-top:4px;min-width:150px">`}</td>
    <td data-l="Status"><span class="pill ${INCST[p.status][1]}">${INCST[p.status][0]}</span>${p.status === 'applied' ? `<div><a class="small" href="#incletter-${p.id}">Letter ${esc(p.letter_no)}</a></div>` : p.recommended_by ? `<div class="small muted">by ${esc(p.recommended_by)}</div>` : ''}</td>
    ${d.can_open ? `<td>${['recommended', 'draft'].includes(p.status) && open ? `<input type="checkbox" class="isel" value="${p.id}" aria-label="Select">` : ''}</td>` : ''}</tr>`; };
  shell(`<div class="head"><div><h1>Promotions & increments</h1><p class="muted">July ${c.year} cycle · effective ${fdate(c.effective_date)} · partners recommend by ${fdate(c.recommend_by)} · ${open ? '<span class="pill ok">Open</span>' : '<span class="pill grey">Closed</span>'}</p></div>
   <div class="acts">${d.cycles.length > 1 ? `<select id="icy" style="width:auto;border-radius:999px">${d.cycles.map(x => `<option value="${x.year}" ${x.id === c.id ? 'selected' : ''}>July ${x.year}</option>`).join('')}</select>` : ''}${d.can_open && !d.cycles.some(x => x.year === d.upcoming_year) ? `<button class="btn ghost" id="newcy">Open July ${d.upcoming_year}</button>` : ''}${d.can_open ? `<button class="btn ghost" id="clcy">${open ? 'Close cycle' : 'Re-open'}</button>` : ''}</div></div>
  <div class="grid g4"><div class="card ktile"><h3>Eligible</h3><div class="num" data-count="${all.length}">${all.length}</div><div class="sub">${cnt('draft')} to recommend · ${cnt('recommended')} recommended</div></div>
   <div class="card ktile"><h3>Approved / applied</h3><div class="num">${cnt('approved')} / ${cnt('applied')}</div><div class="sub">${all.filter(p => p.promote).length} promotions proposed</div></div>
   <div class="card ktile"><h3>Average increase</h3><div class="row2"><div><div class="num" style="color:${pct > c.budget_pct ? 'var(--bad)' : 'inherit'}">${pct.toFixed(1)}%</div><div class="sub">Budget ${c.budget_pct}%${pct > c.budget_pct ? ' — over budget' : ''}</div></div>${gauge(Math.min(1, pct / (c.budget_pct || 1)), 'of budget', pct > c.budget_pct ? 'var(--bad)' : 'var(--p)')}</div></div>
   <div class="card ktile"><h3>Extra cost</h3><div class="num" style="font-size:28px">${rs(nw - cur)}</div><div class="sub">a month · ${rs((nw - cur) * 12)} a year</div></div></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0"><div class="tabs sx">${[['', 'All groups'], ...groups.map(g => [g, g])].map(([k, t]) => `<button class="${incF.partner === k ? 'on' : ''}" data-ig="${esc(k)}">${esc(t)}</button>`).join('')}</div>
   <div class="tabs sx">${[['', 'Any status'], ...Object.entries(INCST).map(([k, v]) => [k, v[0]])].map(([k, t]) => `<button class="${incF.status === k ? 'on' : ''}" data-is="${k}">${t} ${k ? cnt(k) : all.length}</button>`).join('')}</div></div>
  <div class="card"><div class="cardhd" style="align-items:center;flex-wrap:wrap"><p class="small muted" style="margin:0">Guide: ${d.ratings.map(r => `${r} ${d.guide[r]}%`).join(' · ')}. Changes save as you go.</p>
   <div style="display:flex;gap:8px;flex-wrap:wrap">${open ? `<button class="btn ghost sm" id="isub">Submit ${d.is_hr ? 'drafts as recommended' : 'my recommendations'}</button>` : ''}${d.can_open && open ? '<button class="btn sm ghost" id="iapp">Approve selected</button><button class="btn sm" id="iapply">Apply approved → 1 July payroll</button>' : ''}</div></div>
   <datalist id="desigs">${d.designations.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
   <div class="scroll"><table class="stack inct"><thead><tr><th>Name</th><th>Designation</th><th>Rating</th><th class="num">Increment %</th><th class="num">Gross now</th><th class="num">New gross</th><th>Promotion</th><th>Status</th>${d.can_open ? '<th><input type="checkbox" id="iall" aria-label="Select all"></th>' : ''}</tr></thead><tbody>${list.map(row).join('') || '<tr><td colspan="9" class="muted">No one here.</td></tr>'}</tbody></table></div></div>`, nav);
  countUp($('main'));
  $$('[data-ig]').forEach(b => b.onclick = () => { incF.partner = b.dataset.ig; vIncrements(); });
  $$('[data-is]').forEach(b => b.onclick = () => { incF.status = b.dataset.is; vIncrements(); });
  if ($('#icy')) $('#icy').onchange = e => { incF.year = e.target.value; vIncrements(); };
  if ($('#iall')) $('#iall').onchange = e => $$('.isel').forEach(x => x.checked = e.target.checked);
  if ($('#newcy')) $('#newcy').onclick = () => { incF.fresh = true; vIncrements(); };
  if ($('#clcy')) $('#clcy').onclick = () => ask(open ? 'Close this cycle? Recommendations can no longer be changed.' : 'Re-open this cycle?', async () => { await api('POST', `/api/increments/cycles/${c.id}/close`, { reopen: !open }); vIncrements(); }, open ? 'Close' : 'Re-open');
  // save a row when anything in it changes
  const bindRows = () => $$('tr[data-pid]:not([data-b])').forEach(tr => { tr.dataset.b = 1;
    const save = async () => { const g = f => tr.querySelector(`[data-f="${f}"]`); if (!g('rating')) return;
      const r = g('rating').value, pc = g('inc_pct');
      if (r && pc.value === '' && d.guide[r] != null) pc.value = d.guide[r];
      try { const p = await api('PUT', '/api/increments/proposals/' + tr.dataset.pid, { rating: r, inc_pct: pc.value, promote: g('promote').checked, new_designation: g('new_designation').value });
        Object.assign(all.find(x => x.id === p.id), p); tr.outerHTML = row(all.find(x => x.id === p.id)); bindRows(); toast('Saved'); } catch (e) { toast(e.message); } };
    tr.querySelectorAll('[data-f]').forEach(el => el.onchange = () => { if (el.dataset.f === 'promote') tr.querySelector('[data-f="new_designation"]').style.display = el.checked ? '' : 'none'; if (el.dataset.f !== 'promote' || !el.checked) save(); });
  });
  bindRows();
  if ($('#isub')) $('#isub').onclick = () => { const ids = list.filter(p => p.status === 'draft').map(p => p.id); if (!ids.length) return toast('Nothing in draft');
    ask(`Submit ${ids.length} recommendation${ids.length > 1 ? 's' : ''} to the HR Manager?`, async () => { const r = await api('POST', '/api/increments/submit', { ids }); toast(`${r.submitted} submitted`); vIncrements(); }, 'Submit'); };
  if ($('#iapp')) $('#iapp').onclick = () => { const ids = $$('.isel:checked').map(x => +x.value); if (!ids.length) return toast('Tick the people to approve');
    ask(`Approve ${ids.length} increment${ids.length > 1 ? 's' : ''}?`, async () => { await api('POST', '/api/increments/approve', { ids }); toast('Approved'); vIncrements(); }, 'Approve'); };
  if ($('#iapply')) $('#iapply').onclick = () => { const n = cnt('approved'); if (!n) return toast('Approve some increments first');
    ask(`Apply ${n} approved increment${n > 1 ? 's' : ''}? This writes new salaries effective ${fdate(c.effective_date)}, updates designations for promotions and issues letters.`, async () => { const r = await api('POST', '/api/increments/apply', { cycle_id: c.id }); toast(`Applied for ${r.applied} people`); vIncrements(); }, 'Apply'); };
}
async function vIncLetter(id) {
  loading(PORTAL === 'admin' ? 'increments' : 'me');
  const L = await api('GET', '/api/increments/letter/' + id), she = /female/i.test(L.gender || '');
  shell(`<div class="noprint" style="margin-bottom:14px;display:flex;gap:8px"><button class="btn ghost" onclick="history.back()">‹ Back</button><button class="btn" onclick="window.print()">Print / save as PDF</button></div>
  <div class="slip letter"><header><div class="mark" style="color:var(--p)"><i style="border-color:var(--p4);border-right-color:var(--p)"></i>${esc(L.firm)}</div><div class="small right">Ref: <b>${esc(L.letter_no)}</b><br>Date: ${longDate(L.applied_at.slice(0, 10))}</div></header>
  <p><b>${esc(L.name)}</b><br>${esc(L.code || '')} · ${esc(L.current_designation || '')}</p><h2 style="margin:16px 0">${L.promote ? 'Promotion and salary increment' : 'Annual salary increment'} — July ${L.year}</h2>
  <p>Dear ${she ? 'Ms.' : 'Mr.'} ${esc(L.name.split(' ').slice(-1)[0])},</p>
  <p>Following the firm's annual performance review, we are pleased to inform you that ${L.promote ? `you have been promoted to <b>${esc(L.new_designation)}</b>, and ` : ''}your monthly gross salary has been revised from <b>${rs(L.current_gross)}</b> to <b>${rs(L.new_gross)}</b> (an increase of ${L.inc_pct}%), with effect from <b>${longDate(L.effective)}</b>.</p>
  ${L.rating ? `<p>Your performance for the year was rated <b>${esc(L.rating)}</b>.</p>` : ''}<p>All other terms and conditions of your ${/trainee/i.test(L.category) ? 'training contract' : 'employment'} remain unchanged. The revised salary will be reflected in your payslip for July ${L.year}.</p>
  <p>We appreciate your contribution and look forward to your continued commitment.</p>
  <div class="sigbox"><p class="small muted" style="margin:0">For and on behalf of ${esc(L.firm)}</p><p style="margin:26px 0 0"><b>${esc(L.signed_by || 'HR Manager')}</b><br><span class="small">Human Resources</span></p></div></div>`, PORTAL === 'admin' ? 'increments' : 'me');
}

/* ======================= INTERVIEWS & NOTIFICATIONS ======================= */
const IV_MODES = ['In person', 'Online', 'Phone'], IV_CATS = ['CA Trainee', 'ACCA', 'Employee', 'Other'], IV_RECS = ['Hire', 'Next round', 'Hold', 'Reject'], IV_OUT = ['Selected', 'Next round', 'On hold', 'Rejected', 'No show'];
const IV_REM = [[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [1440, '1 day'], [2880, '2 days']];
const remText = m => (IV_REM.find(r => r[0] === m) || [0, m % 1440 === 0 ? m / 1440 + ' days' : m % 60 === 0 ? m / 60 + ' hours' : m + ' minutes'])[1];
const pkParts = ts => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ts)).map(x => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; };
const ivState = i => i.status === 'cancelled' ? '<span class="pill grey">Cancelled</span>' : i.status === 'done' ? `<span class="pill ${i.outcome === 'Selected' ? 'ok' : i.outcome === 'Rejected' || i.outcome === 'No show' ? 'bad' : ''}">${esc(i.outcome)}</span>`
  : new Date(i.scheduled_at) > Date.now() ? '<span class="pill">Upcoming</span>' : i.panel.every(p => p.feedback) ? '<span class="pill warn">Outcome due</span>' : '<span class="pill warn">Feedback due</span>';
const ivWhere = i => i.mode === 'In person' ? (i.venue || 'In person') : i.mode + (i.venue ? ' · ' + i.venue : '');

function noticeHtml(list) {
  if (!list?.length) return '';
  const un = list.filter(n => !n.read_at).length;
  return `<div class="card tasklist notices" style="margin-bottom:6px"><div style="display:flex;justify-content:space-between;align-items:center;padding:2px 4px 6px"><h2 style="margin:0">Notifications${un ? ` <span class="pill">${un} new</span>` : ''}</h2>${un ? '<button class="btn sm ghost" data-nall>Mark all read</button>' : ''}</div>
  ${list.map(n => `<a class="task ${n.read_at ? '' : 'new'}" href="${n.link || '#'}" data-nid="${n.id}"><div><b>${esc(n.title)}</b><div class="small muted">${esc(n.body || '')}</div></div><div class="tags"><span class="small muted nowrap">${fmtT(n.created_at)}</span>${n.read_at ? '' : '<span class="pill">New</span>'}</div></a>`).join('')}</div>`;
}
function wireNotices(after) {
  $$('[data-nid]').forEach(a => a.addEventListener('click', () => api('POST', '/api/notices/read', { id: +a.dataset.nid }).then(after).catch(() => {})));
  const all = $('[data-nall]'); if (all) all.onclick = guard(async () => { await api('POST', '/api/notices/read', {}); after(); });
}

async function ivForm(i, done) {
  const ppl = await api('GET', '/api/interviews/people'), on = new Set(i?.interviewers || []), pk = i ? pkParts(i.scheduled_at) : { date: today(), time: '11:00' };
  const rem = new Set(i?.remind_before || [1440, 60]), custom = [...rem].filter(m => !IV_REM.some(r => r[0] === m));
  modal(`<h2>${i ? 'Edit / reschedule interview' : 'Schedule an interview'}</h2><form id="ivf" class="grid">
   <div class="sec">Candidate</div>
   <div class="grid g2"><label class="f">Name<input name="candidate" required value="${esc(i?.candidate || '')}"></label><label class="f">Position applied for<input name="position" value="${esc(i?.position || '')}" placeholder="e.g. Audit Senior"></label>
   <label class="f">Phone<input name="phone" value="${esc(i?.phone || '')}"></label><label class="f">Email<input name="email" type="email" value="${esc(i?.email || '')}"></label>
   <label class="f">Type<select name="category">${IV_CATS.map(c => `<option ${(i?.category || 'Employee') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="f">Round<input name="round" value="${esc(i?.round || '1st interview')}" list="ivrounds"><datalist id="ivrounds"><option>1st interview</option><option>2nd interview</option><option>Technical test</option><option>Partner interview</option><option>Final interview</option></datalist></label></div>
   <label class="f">CV (optional, PDF or Word, up to 5 MB)${i?.has_cv ? ` <span class="small muted">— ${esc(i.cv_name)} attached; choose a file to replace it</span>` : ''}<input type="file" name="cv" accept=".pdf,.doc,.docx,image/*"></label>
   <div class="sec">When and where</div>
   <div class="grid g3"><label class="f">Date<input type="date" name="date" required value="${pk.date}"></label><label class="f">Time<input type="time" name="time" required value="${pk.time}"></label><label class="f">Duration<select name="duration_min">${[15, 30, 45, 60, 90, 120].map(m => `<option value="${m}" ${(i?.duration_min || 30) === m ? 'selected' : ''}>${m < 60 ? m + ' min' : m / 60 + ' hr' + (m > 60 ? 's' : '')}</option>`).join('')}</select></label></div>
   <div class="grid g2"><label class="f">How<select name="mode">${IV_MODES.map(c => `<option ${(i?.mode || 'In person') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="f">Venue or meeting link<input name="venue" value="${esc(i?.venue || '')}" placeholder="e.g. Conference room 2 / Teams link"></label></div>
   <div class="sec">Interviewers <span class="small muted">— anyone with an ID; each gets a notification and a pending task</span></div>
   <input type="search" id="ivq" placeholder="Search by name, designation or section" style="margin-bottom:6px">
   <div id="ivp" style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:12px;padding:6px 10px">${ppl.map(p => `<label class="chk" style="display:flex;gap:8px;padding:4px 0" data-s="${esc((p.name + ' ' + (p.designation || '') + ' ' + (p.section || '') + ' ' + (p.code || '')).toLowerCase())}"><input type="checkbox" name="iv" value="${p.id}" ${on.has(p.id) ? 'checked' : ''}><span><b>${esc(p.name)}</b> <span class="small muted">${esc([p.designation || ROLES[p.role], p.section].filter(Boolean).join(' · '))}</span></span></label>`).join('')}</div>
   <div class="sec">Reminder to the interviewers <span class="small muted">— sent before the interview time, in the app and to phones</span></div>
   <div style="display:flex;flex-wrap:wrap;gap:4px 14px">${IV_REM.map(([m, t]) => `<label class="chk"><input type="checkbox" name="rem" value="${m}" ${rem.has(m) ? 'checked' : ''}>${t} before</label>`).join('')}</div>
   <label class="f" style="max-width:300px">Or a custom time before (minutes)<input type="number" name="remc" min="5" max="10080" step="5" value="${custom[0] || ''}" placeholder="e.g. 45"></label>
   <label class="f">Notes for the interviewers<textarea name="notes" rows="3" placeholder="What to assess, documents to bring…">${esc(i?.notes || '')}</textarea></label>
   <p class="err" id="ive"></p><div class="actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">${i ? 'Save and notify' : 'Schedule and notify'}</button></div></form>`, (m, close) => {
    m.querySelector('#ivq').oninput = e => { const v = e.target.value.toLowerCase().trim(); m.querySelectorAll('#ivp [data-s]').forEach(l => l.style.display = !v || l.dataset.s.includes(v) ? '' : 'none'); };
    m.querySelector('#ivf').onsubmit = async e => {
      e.preventDefault(); const f = e.target, fd = new FormData();
      const rems = [...f.querySelectorAll('[name=rem]:checked')].map(x => +x.value); if (+f.remc.value) rems.push(+f.remc.value);
      if (i) fd.append('id', i.id);
      for (const k of ['candidate', 'position', 'phone', 'email', 'category', 'round', 'date', 'time', 'duration_min', 'mode', 'venue', 'notes']) fd.append(k, f[k].value);
      fd.append('interviewers', JSON.stringify([...f.querySelectorAll('[name=iv]:checked')].map(x => +x.value))); fd.append('remind_before', JSON.stringify(rems));
      if (f.cv.files[0]) fd.append('cv', f.cv.files[0]);
      try { const r = await api('POST', '/api/interviews', fd, true); close(); toast(i ? 'Saved — interviewers notified of any change' : 'Interview scheduled — interviewers notified'); done(r.id); } catch (er) { m.querySelector('#ive').textContent = er.message; }
    };
  });
}

let ivTab = 'up';
async function vInterviews() {
  const nav = 'interviews'; loading(nav);
  const admin = adminUI(), rows = await api('GET', admin ? '/api/interviews' : '/api/interviews/mine'), now = Date.now();
  const up = rows.filter(i => i.status === 'scheduled' && new Date(i.scheduled_at) > now), due = rows.filter(i => i.status === 'scheduled' && new Date(i.scheduled_at) <= now), closed = rows.filter(i => i.status !== 'scheduled');
  const list = { up, due, closed }[ivTab];
  const row = i => `<tr class="click" data-go="#interview-${i.id}"><td><b>${esc(i.candidate)}</b><div class="small muted">${esc([i.position, i.category].filter(Boolean).join(' · '))}</div></td><td class="nowrap">${esc(i.when_text)}<div class="small muted">${esc(i.round || '')}</div></td><td class="small">${esc(ivWhere(i))}</td>
   <td class="small">${i.panel.map(p => `${esc(p.name)}${p.feedback ? ' ✓' : ''}`).join(', ')}</td><td>${ivState(i)}</td></tr>`;
  shell(`<div class="head"><div><h1>${admin ? 'Interviews' : 'My interviews'}</h1><p class="muted">${admin ? 'Schedule interviews with anyone in the firm. Interviewers get a notification and a pending task now, and reminders at the times you choose. After the interview they give feedback and the HR Manager records the outcome.' : 'Interviews you are on the panel for. You will get a reminder before each one, and a request for feedback after it.'}</p></div>
   ${admin && canApprove() ? '<div class="acts"><button class="btn" id="ivn">+ Schedule interview</button></div>' : ''}</div>
   <div class="tabs" style="margin-bottom:10px;max-width:560px"><button class="${ivTab === 'up' ? 'on' : ''}" data-it="up">Upcoming (${up.length})</button><button class="${ivTab === 'due' ? 'on' : ''}" data-it="due">${admin ? 'Feedback / outcome due' : 'Feedback due'} (${due.length})</button><button class="${ivTab === 'closed' ? 'on' : ''}" data-it="closed">Closed (${closed.length})</button></div>
   <div class="card scroll"><table class="stack"><thead><tr><th>Candidate</th><th>When</th><th>Where</th><th>Interviewers</th><th>Status</th></tr></thead><tbody>${list.map(row).join('') || '<tr><td colspan="5" class="muted">Nothing here.</td></tr>'}</tbody></table></div>`, nav);
  $$('[data-it]').forEach(b => b.onclick = () => { ivTab = b.dataset.it; vInterviews(); });
  $$('[data-go]').forEach(e => e.onclick = () => location.hash = e.dataset.go);
  if ($('#ivn')) $('#ivn').onclick = () => ivForm(null, id => location.hash = '#interview-' + id);
}

async function vInterview(id) {
  const nav = 'interviews'; loading(nav);
  const i = await api('GET', '/api/interviews/' + id), started = new Date(i.scheduled_at) <= Date.now(), open = i.status === 'scheduled';
  const me = i.panel.find(p => p.id === ME.id), mgr = i.can_schedule && adminUI();
  const fbView = p => p.feedback?.rating ? `<div><b>${'★'.repeat(p.feedback.rating)}${'☆'.repeat(5 - p.feedback.rating)}</b> <span class="pill ${p.feedback.recommendation === 'Hire' ? 'ok' : p.feedback.recommendation === 'Reject' ? 'bad' : 'warn'}">${esc(p.feedback.recommendation)}</span> <span class="small muted">${fmtT(p.feedback.at)}</span>
    ${p.feedback.strengths ? `<div class="small"><b>Strengths:</b> ${esc(p.feedback.strengths)}</div>` : ''}${p.feedback.concerns ? `<div class="small"><b>Concerns:</b> ${esc(p.feedback.concerns)}</div>` : ''}</div>` : p.feedback?.given ? '<span class="pill ok">Feedback given</span>' : `<span class="pill ${started && open ? 'warn' : 'grey'}">${started && open ? 'Feedback pending' : 'Not yet'}</span>`;
  const canFb = i.am_interviewer && open && started;
  shell(`<div class="noprint" style="margin-bottom:12px;display:flex;gap:8px;flex-wrap:wrap"><a class="btn ghost" href="#interviews">‹ Interviews</a>${mgr && open ? '<button class="btn soft" id="ive2">Edit / reschedule</button><button class="btn ghost" id="ivc">Cancel interview</button>' : ''}</div>
  <div class="head"><div><h1>${esc(i.candidate)}</h1><p class="muted">${esc([i.position, i.category, i.round].filter(Boolean).join(' · '))}</p></div><div>${ivState(i)}</div></div>
  <div class="grid g2">
   <div class="card"><h2>Details</h2><dl><dt>When</dt><dd><b>${esc(i.when_text)}</b> · ${i.duration_min} min</dd><dt>Where</dt><dd>${/^https?:\/\//.test(i.venue) ? `${esc(i.mode)} · <a href="${esc(i.venue)}" target="_blank" rel="noopener">Join link</a>` : esc(ivWhere(i))}</dd>
    ${i.phone || i.email ? `<dt>Contact</dt><dd>${esc([i.phone, i.email].filter(Boolean).join(' · '))}</dd>` : ''}<dt>CV</dt><dd>${i.has_cv ? `<a href="/api/interviews/${i.id}/cv" target="_blank" rel="noopener">${esc(i.cv_name)}</a>` : '<span class="muted">Not attached</span>'}</dd>
    <dt>Reminders</dt><dd>${i.remind_before.length ? i.remind_before.map(m => remText(m) + ' before').join(', ') : '<span class="muted">None</span>'}</dd><dt>Scheduled by</dt><dd>${esc(i.created_name || '—')} · ${fmtT(i.created_at)}</dd></dl>
    ${i.notes ? `<div class="sec">Notes for interviewers</div><p style="white-space:pre-wrap;margin:4px 0">${esc(i.notes)}</p>` : ''}
    ${i.status === 'cancelled' ? `<p class="errs">Cancelled${i.cancel_reason ? ': ' + esc(i.cancel_reason) : ''}</p>` : ''}${i.status === 'done' ? `<div class="sec">Outcome</div><p><b>${esc(i.outcome)}</b>${i.outcome_note ? ' — ' + esc(i.outcome_note) : ''}</p>` : ''}</div>
   <div class="card"><h2>Interview panel</h2><div class="tasklist">${i.panel.map(p => `<div class="task" style="cursor:default"><div style="display:flex;gap:10px;align-items:flex-start">${avatar(p.name)}<div><b>${esc(p.name)}</b>${p.id === ME.id ? ' <span class="small muted">(you)</span>' : ''}<div class="small muted">${esc(p.designation || ROLES[p.role] || '')}</div>${fbView(p)}</div></div></div>`).join('')}</div></div>
  </div>
  ${canFb ? `<div class="card" style="max-width:760px"><h2>${me?.feedback ? 'Update your feedback' : 'Your feedback'}</h2><form id="fbf" class="grid">
    <div class="f">Overall rating<div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:4px">${[5, 4, 3, 2, 1].map(v => `<label class="chk"><input type="radio" name="rating" value="${v}" required ${me?.feedback?.rating === v ? 'checked' : ''}>${v} — ${RATE[v]}</label>`).join('')}</div></div>
    <label class="f">Recommendation<select name="recommendation" required><option value="">Choose…</option>${IV_RECS.map(r => `<option ${me?.feedback?.recommendation === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <label class="f">Strengths<textarea name="strengths" rows="3">${esc(me?.feedback?.strengths || '')}</textarea></label><label class="f">Concerns<textarea name="concerns" rows="3">${esc(me?.feedback?.concerns || '')}</textarea></label>
    <p class="err" id="fbe"></p><div class="actions"><span></span><button class="btn">Submit feedback</button></div></form></div>` : i.am_interviewer && open && !started ? '<div class="card muted">You can give your feedback here once the interview starts.</div>' : ''}
  ${mgr && open && started ? `<div class="card" style="max-width:760px"><h2>Record the outcome</h2>${i.panel.every(p => p.feedback) ? '' : '<p class="small" style="color:var(--warn)">Some interviewers have not given feedback yet.</p>'}<form id="ocf" class="grid g2">
    <label class="f">Outcome<select name="outcome" required><option value="">Choose…</option>${IV_OUT.map(o => `<option>${o}</option>`).join('')}</select></label><label class="f">Note (optional)<input name="note" placeholder="e.g. Offer at Rs …, joining 1 Feb"></label>
    <p class="err" id="oce"></p><div class="actions"><span></span><button class="btn">Close interview</button></div></form>${'<p class="small muted">For a selected candidate, add them as a new entrant (People › New entrant) or send them the self-registration link.</p>'}</div>` : ''}`, nav);
  if ($('#ive2')) $('#ive2').onclick = () => ivForm(i, () => vInterview(id));
  if ($('#ivc')) $('#ivc').onclick = () => modal(`<h2>Cancel interview</h2><p>The interviewers will be notified.</p><label class="f">Reason (optional)<input id="ivr"></label><div class="actions"><button class="btn ghost" data-close>Back</button><button class="btn danger" id="ivy">Cancel interview</button></div>`,
    (m, close) => m.querySelector('#ivy').onclick = guard(async () => { await api('POST', `/api/interviews/${i.id}/cancel`, { reason: m.querySelector('#ivr').value }); close(); toast('Cancelled — interviewers notified'); vInterview(id); }));
  if ($('#fbf')) $('#fbf').onsubmit = async e => { e.preventDefault(); const f = e.target;
    try { await api('POST', `/api/interviews/${i.id}/feedback`, { rating: +f.querySelector('[name=rating]:checked')?.value, recommendation: f.recommendation.value, strengths: f.strengths.value, concerns: f.concerns.value }); toast('Feedback saved'); loadMyTasks(); vInterview(id); } catch (er) { $('#fbe').textContent = er.message; } };
  if ($('#ocf')) $('#ocf').onsubmit = async e => { e.preventDefault(); const f = e.target;
    try { await api('POST', `/api/interviews/${i.id}/outcome`, { outcome: f.outcome.value, note: f.note.value }); toast('Outcome recorded'); vInterview(id); } catch (er) { $('#oce').textContent = er.message; } };
}

/* ======================= TO-DOS (task manager for every login) ======================= */
let todoTab = 'mine', TODO_PPL = null;
const TD_COLS = [['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done']];
const tdDue = t => { if (!t.due_date) return ''; const d = t.due_date, td = today(), over = d < td && t.status !== 'done';
  return `<span class="pill ${over ? 'bad' : d === td && t.status !== 'done' ? 'warn' : 'soft'}">${over ? 'Overdue · ' : d === td ? 'Today · ' : ''}${fdate(d)}</span>`; };
async function todoForm(t, after) {
  TODO_PPL = TODO_PPL || await api('GET', '/api/todos/people');
  const canReassign = !t || t.created_by === ME.id;
  modal(`<h2>${t ? 'Edit task' : 'New task'}</h2><form id="tdf" class="grid">
   <label class="f">Task<input name="title" required maxlength="200" value="${esc(t?.title || '')}" placeholder="e.g. Send engagement letter to Lucky Cement"></label>
   <div class="grid g3"><label class="f">Assign to<select name="assignee_id" ${canReassign ? '' : 'disabled'}>${TODO_PPL.map(p => `<option value="${p.id}" ${(t ? t.assignee_id : ME.id) === p.id ? 'selected' : ''}>${p.id === ME.id ? 'Me' : esc(p.name)}${p.designation && p.id !== ME.id ? ' · ' + esc(p.designation) : ''}</option>`).join('')}</select></label>
   <label class="f">Due date<input type="date" name="due_date" value="${esc(t?.due_date || '')}"></label>
   <label class="f">Priority<select name="priority">${[['low', 'Low'], ['normal', 'Normal'], ['high', 'High']].map(([k, v]) => `<option value="${k}" ${(t?.priority || 'normal') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
   <label class="f">Notes<textarea name="notes" rows="4" placeholder="Details, links, what done looks like…">${esc(t?.notes || '')}</textarea></label>
   ${t ? `<p class="small muted" style="margin:0">Created by ${esc(t.creator_name || '—')} · ${fmtT(t.created_at)}</p>` : '<p class="small muted" style="margin:0">If you assign it to someone else, they get a notification and see it in their To-dos.</p>'}
   <p class="err" id="tde"></p><div class="actions">${t && t.created_by === ME.id ? '<button type="button" class="btn ghost" id="tdd">Delete</button>' : '<span></span>'}<span style="display:flex;gap:8px"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">${t ? 'Save' : 'Add task'}</button></span></div></form>`, (m, close) => {
    const f = m.querySelector('#tdf');
    f.onsubmit = async e => { e.preventDefault(); try { await api('POST', '/api/todos', { id: t?.id, title: f.title.value, notes: f.notes.value, due_date: f.due_date.value, priority: f.priority.value, assignee_id: +f.assignee_id.value }); close(); toast(t ? 'Saved' : 'Task added'); after(); } catch (er) { m.querySelector('#tde').textContent = er.message; } };
    const del = m.querySelector('#tdd'); if (del) del.onclick = () => { close(); ask('Delete this task?', async () => { await api('DELETE', '/api/todos/' + t.id); toast('Deleted'); after(); }, 'Delete'); };
  });
}
async function vTodo() {
  const nav = 'todo'; loading(nav);
  const all = await api('GET', '/api/todos');
  const list = todoTab === 'mine' ? all.filter(t => t.assignee_id === ME.id) : all.filter(t => t.created_by === ME.id && t.assignee_id !== ME.id);
  const openMine = all.filter(t => t.assignee_id === ME.id && t.status !== 'done'), byMe = all.filter(t => t.created_by === ME.id && t.assignee_id !== ME.id && t.status !== 'done');
  const card = t => `<div class="card td-card ${t.priority === 'high' ? 'hi' : ''}" data-td="${t.id}">
    <div class="td-top"><b>${esc(t.title)}</b>${t.priority === 'high' ? '<span class="pill bad">High</span>' : t.priority === 'low' ? '<span class="pill grey">Low</span>' : ''}</div>
    ${t.notes ? `<p class="small muted td-notes">${esc(t.notes.slice(0, 140))}${t.notes.length > 140 ? '…' : ''}</p>` : ''}
    <div class="td-meta">${tdDue(t)}<span class="small muted">${todoTab === 'mine' ? (t.created_by && t.created_by !== ME.id ? 'From ' + esc(t.creator_name) : 'My task') : 'To ' + esc(t.assignee_name)}</span></div>
    <div class="td-acts">${t.status === 'todo' ? `<button class="btn sm ghost" data-ts="doing">Start</button><button class="btn sm" data-ts="done">Done</button>` : t.status === 'doing' ? `<button class="btn sm ghost" data-ts="todo">Back</button><button class="btn sm" data-ts="done">Done</button>` : `<button class="btn sm ghost" data-ts="todo">Reopen</button>`}<button class="btn sm ghost" data-te>Edit</button></div></div>`;
  shell(`<div class="head"><div><h1>To-dos</h1><p class="muted">Your own task list. Add tasks for yourself or assign them to anyone in the firm. Tasks due today or overdue also appear in ${PORTAL === 'admin' ? 'Pending tasks' : 'My tasks'}.</p></div><div class="acts"><button class="btn" id="tdn">+ New task</button></div></div>
  <div class="tabs" style="margin-bottom:14px"><button class="${todoTab === 'mine' ? 'on' : ''}" data-tt3="mine">Assigned to me (${openMine.length})</button><button class="${todoTab === 'byme' ? 'on' : ''}" data-tt3="byme">Assigned by me (${byMe.length})</button></div>
  <form id="tdq" class="card td-quick"><input name="title" placeholder="${todoTab === 'mine' ? 'Quick add: type a task and press Enter' : 'Quick add for someone: use + New task to choose who'}" maxlength="200" ${todoTab === 'mine' ? '' : 'disabled'}><input type="date" name="due_date" aria-label="Due date" ${todoTab === 'mine' ? '' : 'disabled'}><button class="btn" ${todoTab === 'mine' ? '' : 'disabled'}>Add</button></form>
  <div class="td-board">${TD_COLS.map(([k, n]) => { const items = list.filter(t => t.status === k); return `<section class="td-col"><div class="td-colh"><b>${n}</b><span class="pill soft">${items.length}</span></div>${items.map(card).join('') || `<p class="small muted td-empty">${k === 'done' ? 'Finished tasks show here for 30 days.' : 'Nothing here.'}</p>`}</section>`; }).join('')}</div>`, nav);
  $$('[data-tt3]').forEach(b => b.onclick = () => { todoTab = b.dataset.tt3; vTodo(); });
  $('#tdn').onclick = () => todoForm(null, vTodo);
  $('#tdq').onsubmit = guard(async e => { e.preventDefault(); const f = e.target; if (!f.title.value.trim()) return; await api('POST', '/api/todos', { title: f.title.value, due_date: f.due_date.value }); vTodo(); loadMyTasks(); });
  $$('[data-td]').forEach(c => { const t = all.find(x => x.id === +c.dataset.td);
    c.querySelectorAll('[data-ts]').forEach(b => b.onclick = guard(async () => { await api('POST', `/api/todos/${t.id}/status`, { status: b.dataset.ts }); if (b.dataset.ts === 'done') toast('Done'); vTodo(); loadMyTasks(); }));
    c.querySelector('[data-te]').onclick = () => todoForm(t, vTodo); });
}

/* ======================= ROUTES ======================= */
const X_ROUTES = {
  exits: id => vExits(id ? +id : null), exit: () => vMyExit(), exitclear: id => vExitClear(+id), exitletter: id => vExitLetter(id),
  timesheet: id => vTimesheet(id ? id.replace(/_/g, '-') : null), timesheets: () => vTimesheets(), tsapprove: () => vTimesheets('approve'), tsreport: () => vTimesheets('report'),
  trainees: id => vTrainees(id ? +id : null), articles: () => vTrainee(sid0()), cpd: id => vCpdAdmin(id ? +id : null), mycpd: () => vCpd(null),
  increments: () => vIncrements(), incletter: id => vIncLetter(+id),
  overtime: () => vOvertime(), teamot: () => vOvertime(), myot: () => vMyOt(),
  calendar: () => vCalendar(), news: () => vNews(), idcard: id => vIdCard(id), reports: () => vReports(), hrpack: () => vHrPack(),
  todo: () => vTodo(), interviews: () => vInterviews(), interview: id => vInterview(+id), certs: id => vCerts(id), salcert: id => vSalCert(id), taxcert: id => vTaxCert(id), pf: id => vPF(id ? +id : null), mypf: () => vPFLedger(null),
};
const X_ADMIN = ['todo', 'interviews', 'interview', 'increments', 'incletter', 'overtime', 'exits', 'exitletter', 'timesheets', 'trainees', 'cpd', 'calendar', 'news', 'idcard', 'reports', 'hrpack', 'certs', 'salcert', 'taxcert', 'pf'];
const X_EMP = ['todo', 'interviews', 'interview', 'increments', 'incletter', 'teamot', 'myot', 'exit', 'exitclear', 'exitletter', 'timesheet', 'tsapprove', 'tsreport', 'trainees', 'articles', 'mycpd', 'calendar', 'news', 'idcard', 'reports', 'hrpack', 'certs', 'salcert', 'taxcert', 'mypf'];

}
