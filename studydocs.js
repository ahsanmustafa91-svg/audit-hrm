/* Standard study-pack documents, generated as branded PDFs on first start:
   Audit Manual and Quality Management Manual (firm templates to be replaced by the approved versions),
   Code of conduct, and three printable formats: leave application, performance appraisal, email ID request. */
const PDFDocument = require('pdfkit');
const P = '#4F2D7F', INK = '#1E1A24', MUTE = '#77717F', LINE = '#CFC4E6';

function pdf(fn) {
  return new Promise(resolve => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 64, bottom: 60, left: 56, right: 56 }, bufferPages: true, info: { Producer: 'HRM' } });
    const out = []; doc.on('data', c => out.push(c)); doc.on('end', () => resolve(Buffer.concat(out)));
    fn(doc);
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) { doc.switchToPage(i); const mb = doc.page.margins.bottom; doc.page.margins.bottom = 0; doc.fontSize(8).fillColor(MUTE).text(`Page ${i + 1} of ${range.count}`, 56, doc.page.height - 40, { width: doc.page.width - 112, align: 'right', lineBreak: false }); doc.page.margins.bottom = mb; }
    doc.end();
  });
}
const W = d => d.page.width - 112;
function head(d, firm, title, sub) {
  d.rect(0, 0, d.page.width, 6).fill(P);
  d.circle(70, 44, 9).lineWidth(4).stroke(LINE); d.fillColor(P).font('Helvetica-Bold').fontSize(11).text(firm, 86, 38);
  d.moveDown(2.2).fillColor(INK).font('Helvetica-Bold').fontSize(20).text(title, 56);
  if (sub) d.font('Helvetica').fontSize(10).fillColor(MUTE).text(sub);
  d.moveDown(0.6).moveTo(56, d.y).lineTo(56 + W(d), d.y).lineWidth(1).stroke(LINE).moveDown(0.8);
}
const h2 = (d, t) => { if (d.y > d.page.height - 140) d.addPage(); d.moveDown(0.6).font('Helvetica-Bold').fontSize(13).fillColor(P).text(t, 56).moveDown(0.3).fillColor(INK); };
const para = (d, t) => d.font('Helvetica').fontSize(10).fillColor(INK).text(t, 56, d.y, { width: W(d), align: 'justify', lineGap: 2 }).moveDown(0.5);
const bullets = (d, list) => { list.forEach(t => { if (d.y > d.page.height - 90) d.addPage(); d.font('Helvetica').fontSize(10).fillColor(INK).text('•', 62, d.y, { continued: false }); d.moveUp().text(t, 76, d.y, { width: W(d) - 20, lineGap: 2 }); d.moveDown(0.25); }); d.moveDown(0.3); };
const note = (d, t) => { const y = d.y; d.font('Helvetica-Oblique').fontSize(9).fillColor(MUTE); const h = d.heightOfString(t, { width: W(d) - 20 }) + 14; d.rect(56, y, W(d), h).fill('#F0EBF8'); d.fillColor(P).text(t, 66, y + 7, { width: W(d) - 20 }); d.y = y + h + 8; d.fillColor(INK); };
// form helpers
const ensure = (d, h) => { if (d.y + h > d.page.height - 72) d.addPage(); };
function field(d, label, w, x) { x = x ?? 56; const y = d.y; d.font('Helvetica').fontSize(8.5).fillColor(MUTE).text(label, x, y, { width: w }); d.moveTo(x, y + 26).lineTo(x + w - 10, y + 26).lineWidth(0.7).stroke('#B9AFCB'); return y; }
function row(d, labels) { ensure(d, 40); const n = labels.length, w = W(d) / n, y = d.y; labels.forEach((l, i) => { d.y = y; field(d, l, w, 56 + i * w); }); d.y = y + 36; }
function boxes(d, label, opts) { ensure(d, 50); const y = d.y; d.font('Helvetica').fontSize(8.5).fillColor(MUTE).text(label, 56, y); let x = 56, yy = y + 14; d.font('Helvetica').fontSize(9.5);
  opts.forEach(o => { const w = d.widthOfString(o) + 40; if (x > 56 && x + w > 56 + W(d)) { x = 56; yy += 18; } d.rect(x, yy, 10, 10).lineWidth(0.8).stroke('#8E78C2'); d.fillColor(INK).text(o, x + 15, yy + 1, { lineBreak: false }); x += w; }); d.y = yy + 22; d.x = 56; }
function area(d, label, h) { if (d.y + h > d.page.height - 80) d.addPage(); d.font('Helvetica').fontSize(8.5).fillColor(MUTE).text(label, 56); const y = d.y + 3; d.roundedRect(56, y, W(d), h, 6).lineWidth(0.7).stroke('#B9AFCB'); d.y = y + h + 10; }
function sigs(d, list) { ensure(d, 80); d.moveDown(1.2); const w = W(d) / list.length, y = d.y + 24; list.forEach((l, i) => { const x = 56 + i * w; d.moveTo(x, y).lineTo(x + w - 20, y).lineWidth(0.7).stroke(INK); d.font('Helvetica').fontSize(8.5).fillColor(MUTE).text(l, x, y + 4, { width: w - 20 }); }); d.y = y + 34; }
function table(d, cols, rows, widths) {
  const x0 = 56, tw = W(d), ws = widths.map(p => p * tw); let y = d.y;
  const drawRow = (cells, headRow) => { const h = Math.max(...cells.map((c, i) => d.font(headRow ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).heightOfString(String(c), { width: ws[i] - 10 }))) + 12;
    if (y + h > d.page.height - 70) { d.addPage(); y = d.y; }
    let x = x0; cells.forEach((c, i) => { if (headRow) d.rect(x, y, ws[i], h).fill(P); d.rect(x, y, ws[i], h).lineWidth(0.6).stroke(LINE); d.fillColor(headRow ? '#fff' : INK).font(headRow ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).text(String(c), x + 5, y + 6, { width: ws[i] - 10 }); x += ws[i]; });
    y += h; };
  drawRow(cols, true); rows.forEach(r => drawRow(r)); d.y = y + 10; d.x = 56;
}

async function build(S) {
  const firm = S.firmName || 'The Firm', A = S.attendance || {}, start = A.start_time || '09:30', end = A.end_time || '18:30', std = A.day_hours || 9;
  const to12 = t => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
  const docs = [];

  docs.push({ title: 'Audit Manual', kind: 'Manual', sort: 1, file: 'Audit_Manual.pdf', description: 'How the firm plans, performs, documents and reports on audit engagements (ISA-based). Firm template — HR replaces it with the approved manual.',
    bytes: await pdf(d => {
      head(d, firm, 'Audit Manual', 'Methodology for audit engagements · based on the International Standards on Auditing (ISAs)');
      note(d, 'Firm template. This document sets out the structure and minimum requirements of the firm\'s audit methodology. The Head of Audit should replace or extend it with the firm\'s approved manual, working-paper formats and software procedures.');
      h2(d, '1. Purpose and scope'); para(d, 'This manual applies to every audit and review engagement carried out by the firm. It explains what must be done at each stage of an engagement, who is responsible, and what must be on file. Where this manual and a standard differ, the applicable standard and laws prevail.');
      h2(d, '2. Ethics and independence'); bullets(d, ['Every team member confirms independence for each engagement before starting work and records any threats and safeguards.', 'No team member may hold a financial interest in, accept significant gifts or hospitality from, or have a close family relationship with an audit client or its key management.', 'Non-audit services to audit clients are approved in advance by the engagement partner and assessed for self-review and advocacy threats.', 'Client information is confidential and is used only for the engagement.']);
      h2(d, '3. Engagement acceptance and continuance'); bullets(d, ['Assess the integrity of the client and its owners, the firm\'s competence and capacity, and independence before accepting or continuing.', 'Communicate with the predecessor auditor where required.', 'Agree the terms in a signed engagement letter before fieldwork starts (ISA 210).']);
      h2(d, '4. Planning (ISA 300, 315, 320)'); bullets(d, ['Understand the entity, its environment, the applicable financial reporting framework and its system of internal control.', 'Identify and assess risks of material misstatement at the financial statement and assertion levels, including fraud risks (ISA 240) and significant risks.', 'Set overall materiality, performance materiality and the clearly trivial threshold, and document the basis.', 'Prepare the overall audit strategy and the audit plan; hold a team planning meeting and record it.']);
      h2(d, '5. Responding to assessed risks (ISA 330)'); bullets(d, ['Design further procedures — tests of controls and substantive procedures — whose nature, timing and extent respond to each assessed risk.', 'Perform substantive procedures for every material class of transactions, balance and disclosure.', 'Use external confirmations (ISA 505) for bank balances and, where appropriate, receivables and payables.', 'Attend physical inventory counts where inventory is material (ISA 501).']);
      h2(d, '6. Audit evidence and sampling (ISA 500, 530)'); para(d, 'Evidence must be sufficient and appropriate. Record the population, sampling method, sample size and how items were selected; evaluate misstatements and project them to the population. Work of experts and other auditors is evaluated under ISA 620 and ISA 600.');
      h2(d, '7. Documentation (ISA 230)'); bullets(d, ['Each working paper shows the client, period, objective, work done, conclusion, preparer and date, and reviewer and date.', 'Cross-reference to the lead schedules and the financial statements.', 'Significant matters and judgements are recorded in a summary memo for the partner.', 'The final file is assembled within 60 days of the audit report date; nothing is deleted after that.']);
      h2(d, '8. Completion and review'); bullets(d, ['Evaluate uncorrected misstatements and communicate them to management (ISA 450).', 'Perform subsequent events procedures (ISA 560), going-concern assessment (ISA 570) and obtain written representations (ISA 580).', 'Senior, manager and partner review each section; open review points are cleared before signing.', 'An engagement quality review is completed before the report date where required by the firm\'s policies (see the Quality Management Manual).']);
      h2(d, '9. Reporting (ISA 700–720)'); para(d, 'Form the opinion, consider modifications (ISA 705), emphasis of matter and other matter paragraphs (ISA 706), key audit matters for listed entities (ISA 701), and the other information (ISA 720). Communicate with those charged with governance (ISA 260 and 265).');
      h2(d, '10. Roles'); table(d, ['Role', 'Main responsibilities'], [['Engagement partner', 'Overall quality, key judgements, signs the report'], ['Manager', 'Planning, risk assessment, review, client communication'], ['Senior', 'Day-to-day running of fieldwork, first-level review'], ['Trainee / associate', 'Performs procedures and documents them as directed'], ['EQ reviewer', 'Objective evaluation of significant judgements before the report date']], [0.3, 0.7]);
    }) });

  docs.push({ title: 'Quality Management Manual (QMM)', kind: 'Manual', sort: 2, file: 'Quality_Management_Manual.pdf', description: 'The firm\'s system of quality management under ISQM 1 and ISQM 2. Firm template — replace with the approved QMM.',
    bytes: await pdf(d => {
      head(d, firm, 'Quality Management Manual', 'System of quality management · ISQM 1 and ISQM 2');
      note(d, 'Firm template. ISQM 1 requires the firm to design its own quality objectives, risks and responses. Use this structure, complete the firm-specific responses and annual evaluation, and replace this document with the approved QMM.');
      h2(d, '1. Objective'); para(d, 'The firm designs, implements and operates a system of quality management that gives reasonable assurance that the firm and its people meet professional standards and legal requirements, and that the reports issued are appropriate in the circumstances.');
      h2(d, '2. Responsibilities'); table(d, ['Role', 'Responsibility'], [['Managing partner', 'Ultimate responsibility and accountability for the system of quality management'], ['Quality partner', 'Operational responsibility for the system, its monitoring and the annual evaluation'], ['Ethics & independence partner', 'Independence policies, confirmations, breaches'], ['HR Manager', 'Recruitment, training records, appraisals, competence and capacity'], ['Engagement partners', 'Quality on each engagement and compliance with the QMM']], [0.32, 0.68]);
      h2(d, '3. The eight components (ISQM 1)');
      [['Risk assessment process', 'Set quality objectives, identify and assess quality risks, and design responses; update them when conditions change.'],
       ['Governance and leadership', 'A culture where quality is valued: leadership tone, accountability, resources and decisions that put quality first.'],
       ['Relevant ethical requirements', 'Independence policies, annual confirmations, rotation of key audit partners, and handling of breaches.'],
       ['Acceptance and continuance', 'Judgements on whether to accept or continue a client or engagement, considering integrity, competence, capacity and independence.'],
       ['Engagement performance', 'Direction, supervision and review; consultation on difficult matters; resolution of differences of opinion; engagement quality reviews; file assembly.'],
       ['Resources', 'People (hiring, training, CPD, appraisal), technology, intellectual resources such as this manual and the audit methodology, and service providers.'],
       ['Information and communication', 'Information flows within the firm and with clients, regulators and others about quality.'],
       ['Monitoring and remediation', 'Inspection of completed engagements, root-cause analysis of deficiencies, remedial actions and follow-up.']].forEach(([t, x]) => { if (d.y > d.page.height - 110) d.addPage(); d.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(t, 56); para(d, x); });
      h2(d, '4. Engagement quality reviews (ISQM 2)'); bullets(d, ['Required for audits of listed entities, public-interest entities as defined by the firm, and any engagement where the firm judges it to be an appropriate response to a quality risk.', 'The reviewer is appointed by the quality partner, has the competence, time and authority, and is objective (a cooling-off period applies before a former engagement partner can act as reviewer).', 'The report is not dated until the reviewer has notified the engagement partner that the review is complete.']);
      h2(d, '5. Consultation and differences of opinion'); para(d, 'Difficult or contentious matters are consulted on and the conclusions documented and implemented. Differences of opinion between the team, the reviewer or those consulted are resolved under the firm\'s policy before the report is issued.');
      h2(d, '6. Monitoring and annual evaluation'); bullets(d, ['Each engagement partner has at least one completed engagement inspected in each inspection cycle.', 'Findings are evaluated for root causes; deficiencies are remediated and communicated to the firm.', 'The individual with ultimate responsibility evaluates the system at least once a year and concludes whether it provides reasonable assurance that its objectives are being achieved.']);
      h2(d, '7. Documentation and retention'); para(d, 'Quality objectives, risks, responses, monitoring results and the annual evaluation are documented and retained for at least the period required by law and professional regulations.');
    }) });

  docs.push({ title: 'Code of Conduct & Office Guidelines', kind: 'Policy', sort: 3, file: 'Code_of_Conduct.pdf', description: `Office hours (${to12(start)}–${to12(end)}), attendance, overtime, confidentiality, independence, client conduct, IT and email use, dress and behaviour.`,
    bytes: await pdf(d => {
      head(d, firm, 'Code of Conduct & Office Guidelines', 'Applies to all partners, employees and trainees');
      h2(d, '1. Our values'); para(d, 'Integrity, objectivity, professional competence and due care, confidentiality and professional behaviour guide everything we do for our clients and for each other.');
      h2(d, '2. Office hours and attendance'); bullets(d, [`Office hours are ${to12(start)} to ${to12(end)}${JSON.stringify(S.weekend || [0, 6]) === '[0,6]' ? ', Monday to Friday' : ''} — a ${std}-hour working day.`, 'Mark your attendance in the HRM app when you arrive and leave, whether at the office or at a client site. Check-in works within the allowed distance of the office or the client you are deployed to.', 'Arriving after the grace period is recorded as late. Repeated late arrivals are discussed with your reporting head.', 'If you cannot check in, ask for an attendance correction in the app on the same day.']);
      h2(d, '3. Overtime'); bullets(d, [`Time worked beyond ${std} hours in a day, and time worked on weekends or public holidays, is recorded as overtime from your check-in and check-out times.`, 'Always check out — days without a check-out do not count towards overtime.', 'Overtime is approved monthly by the HR Manager and, where the firm\'s policy provides, paid through payroll.']);
      h2(d, '4. Leave'); bullets(d, ['Apply for leave in the app in advance; your reporting head approves it. Emergency or sick leave is applied for as soon as possible.', 'Trainees apply for exam / study leave in the app with their exam details.', `CA trainees: ICAP allows ${S.development?.articles?.ICAP?.leave_days ?? 130} days of leave for the whole training period. Exam, sick and casual leave all come out of this allowance; the app shows how much is left.`, 'CA trainees report their joining on the ICAP student portal and record the date in the app (My articles).', 'Do not leave a client assignment without arranging a handover with your senior or manager.']);
      h2(d, '5. Confidentiality and data'); bullets(d, ['Client information is confidential. Do not discuss clients or share their documents outside the engagement team.', 'Never copy client data to personal devices, personal email or public cloud accounts.', 'Lock your screen when away; keep working papers secure at client premises.']);
      h2(d, '6. Independence and conflicts'); bullets(d, ['Complete your annual independence declaration and tell your partner immediately about any shares, loans, family or business relationships with a client.', 'Do not accept gifts or hospitality from clients beyond token value; record anything offered.']);
      h2(d, '7. Conduct at client premises'); bullets(d, ['You represent the firm: be punctual, courteous and professional with client staff.', 'Follow the client\'s security and IT rules, and dress in business attire unless the engagement team agrees otherwise.', 'Raise concerns or disagreements with your senior or manager, not with client staff.']);
      h2(d, '8. IT, email and social media'); bullets(d, ['Use your firm email for firm and client work. Requests for a firm email ID are made on the Email ID Request Form.', 'Do not install unlicensed software or disable security tools.', 'Do not post about clients, engagements or colleagues on social media.']);
      h2(d, '9. Respect at work'); para(d, 'Harassment, discrimination and bullying are not tolerated. Complaints can be raised with the HR Manager or any partner and are handled confidentially under the firm\'s harassment policy and applicable law.');
      h2(d, '10. Breaches'); para(d, 'Breaches of this code may lead to disciplinary action. Questions about this code go to the HR Manager.');
      d.moveDown(0.8); para(d, 'Acknowledgement: I have read and understood this Code of Conduct and agree to follow it.'); sigs(d, ['Name', 'Staff code', 'Signature & date']);
    }) });

  docs.push({ title: 'Leave Application Form', kind: 'Form / template', sort: 4, file: 'Leave_Application_Form.pdf', description: 'Printable format for leave when the app cannot be used. Leave is normally applied for in the HRM app.',
    bytes: await pdf(d => {
      head(d, firm, 'Leave Application Form', 'Use the HRM app where possible; this printed format is for cases where the app cannot be used');
      row(d, ['Name', 'Staff code']); row(d, ['Designation', 'Partner group / department']); row(d, ['Reporting head', 'Date of application']);
      boxes(d, 'Type of leave', ['Annual', 'Casual', 'Sick', 'Exam / study', 'Maternity / paternity', 'Without pay', 'Other']);
      row(d, ['From (date)', 'To (date)', 'Number of days']); area(d, 'Reason', 60); row(d, ['Contact number while on leave', 'Work handed over to']);
      area(d, 'Client assignments affected and handover arrangements', 50);
      sigs(d, ['Employee signature & date', 'Reporting head: approved / not approved', 'HR: leave balance checked']);
      d.font('Helvetica').fontSize(8.5).fillColor(MUTE).text('For HR use — balance before: ______   days approved: ______   balance after: ______   entered in HRM on: __________', 56);
    }) });

  docs.push({ title: 'Performance Appraisal Form', kind: 'Form / template', sort: 5, file: 'Performance_Appraisal_Form.pdf', description: 'Annual appraisal used for the July promotion & increment cycle, and for probation / engagement reviews.',
    bytes: await pdf(d => {
      head(d, firm, 'Performance Appraisal Form', 'Annual review — feeds the July promotion & increment cycle');
      row(d, ['Name', 'Staff code', 'Designation']); row(d, ['Partner group / department', 'Review period', 'Reviewer']);
      boxes(d, 'Type of review', ['Annual (July cycle)', 'Probation', 'Engagement / assignment', 'Mid-year']);
      d.moveDown(0.3).font('Helvetica-Bold').fontSize(10).fillColor(P).text('Rating scale: 5 Outstanding · 4 Exceeds expectations · 3 Meets expectations · 2 Needs improvement · 1 Unsatisfactory', 56).moveDown(0.4);
      table(d, ['Competency', '1', '2', '3', '4', '5', 'Comments'], [['Technical knowledge (accounting, auditing, tax)', '', '', '', '', '', ''], ['Quality of work and documentation', '', '', '', '', '', ''], ['Planning, time management and meeting deadlines', '', '', '', '', '', ''],
        ['Communication with team and client', '', '', '', '', '', ''], ['Professional behaviour, ethics and confidentiality', '', '', '', '', '', ''], ['Teamwork and supervision of juniors', '', '', '', '', '', ''], ['Initiative and problem solving', '', '', '', '', '', ''], ['Attendance and punctuality', '', '', '', '', '', ''], ['Progress in professional exams / CPD', '', '', '', '', '', '']], [0.38, 0.05, 0.05, 0.05, 0.05, 0.05, 0.37]);
      area(d, 'Key achievements during the period', 50); area(d, 'Areas for development and training needs', 50); area(d, 'Employee\'s comments', 40);
      boxes(d, 'Overall rating', ['Outstanding', 'Exceeds expectations', 'Meets expectations', 'Needs improvement', 'Unsatisfactory']);
      boxes(d, 'Recommendation', ['Increment', 'Promotion', 'Extend probation', 'Confirm', 'No change']); row(d, ['Proposed increment %', 'Proposed designation (if promoted)']);
      sigs(d, ['Employee', 'Reviewer / reporting head', 'Partner', 'HR Manager']);
    }) });

  docs.push({ title: 'Email ID Creation Request Form', kind: 'Form / template', sort: 6, file: 'Email_ID_Request_Form.pdf', description: 'Request to the IT department to create a firm email ID and system access for a new joiner.',
    bytes: await pdf(d => {
      head(d, firm, 'Email ID Creation Request Form', 'To be completed by HR and sent to the IT department for each new employee');
      d.font('Helvetica-Bold').fontSize(11).fillColor(P).text('A. Employee details', 56).moveDown(0.4);
      row(d, ['Full name', 'Staff (GT) code']); row(d, ['Designation', 'Partner group / department']); row(d, ['Date of joining', 'Reporting head', 'Mobile number']);
      boxes(d, 'Category', ['Employee', 'CA trainee', 'ACCA trainee', 'Intern / temporary']);
      d.font('Helvetica-Bold').fontSize(11).fillColor(P).text('B. Access requested', 56).moveDown(0.4);
      row(d, ['Requested email ID (e.g. firstname.lastname@)', 'Display name']);
      boxes(d, 'Systems', ['Email', 'Network / domain login', 'Shared drive', 'Audit software', 'Accounting / tax software', 'VPN', 'Printer']);
      row(d, ['Distribution lists / groups to add', 'Mailbox size / licence']); row(d, ['Laptop / equipment issued (asset tag)', 'Access required from (date)']);
      area(d, 'Special instructions', 40);
      sigs(d, ['Requested by (HR) — name, signature & date', 'Approved by (partner / HR Manager)']);
      d.font('Helvetica-Bold').fontSize(11).fillColor(P).text('C. For IT department use', 56).moveDown(0.4);
      row(d, ['Email ID created', 'Created on (date)', 'Created by']); row(d, ['Temporary password given to employee (yes / no)', 'Policy & IT acceptable-use signed (yes / no)']);
    }) });
  return docs;
}

module.exports = (q, settings) => ({
  async seed(force) {
    const S = await settings();
    if (S.study_seeded_v2 && !force) return 0;
    if (S.study_seeded_v1 && !force) { force = 'conduct'; }
    console.log('Study pack: building documents…');
    const docs = await build(S); let n = 0; console.log('Study pack: built', docs.map(d => d.bytes.length).join(','));
    for (const x of docs) {
      const ex = (await q('SELECT id FROM study_docs WHERE title=$1', [x.title])).rows[0];
      if (ex && !force) continue;
      if (ex && force === 'conduct' && !/Conduct/.test(x.title)) continue;
      if (ex) await q('UPDATE study_docs SET bytes=$1, size=$2, description=$3 WHERE id=$4', [x.bytes, x.bytes.length, x.description, ex.id]);
      else await q("INSERT INTO study_docs(title, kind, description, audience, file_name, mime, size, bytes, sort_order) VALUES($1,$2,$3,'{ca_trainee,acca,employee}',$4,'application/pdf',$5,$6,$7)", [x.title, x.kind, x.description, x.file, x.bytes.length, x.bytes, x.sort]);
      n++;
    }
    await q("INSERT INTO settings(key,value) VALUES('study_seeded_v1','true') ON CONFLICT(key) DO NOTHING");
    await q("INSERT INTO settings(key,value) VALUES('study_seeded_v2','true') ON CONFLICT(key) DO NOTHING");
    return n;
  },
});
