# Audit Firm HRM

A full-stack HRM for an audit firm: Node.js (Express) and PostgreSQL, with a plain-JavaScript front end. Every action is recorded in an audit log.

## Portals
| Portal | Address | Who |
|---|---|---|
| **Employee Portal** | `/` | Employees, managers and new joiners: home screen, leave, claims, payslips and profile. Managers also get Approvals and My team. New joiners fill in their onboarding form here. |
| **HR Admin Portal** | `/admin` | HR and administrators only: onboarding, staff, leave, payroll, reimbursements and settings. The server refuses everyone else at sign-in. |

HR staff who also have a staff record can switch to their own Employee Portal from the sidebar.

## Phone app
Both portals install as apps (PWA): open the site on a phone, then use **Install app** (Android/Chrome) or Safari → Share → **Add to Home Screen** (iPhone). The Employee app (`/`) gets a bottom tab bar with Home, Attendance, Leave, Claims, Payslips and Profile. The HR Admin app (`/admin`) installs separately. To publish in the Play Store / App Store later, the same site can be wrapped with Capacitor or a Trusted Web Activity.

## Modules
| Module | What it does |
|---|---|
| **New registration** | Sign-in page → **New registration** → choose **CA Trainee** (ICAP CRN required), **ACCA Trainee** (ACCA registration number required) or **Employee**. Each type has its own required documents (trainees: ICAP/ACCA registration proof). Leave types can be limited per type (e.g. exam leave for CA + ACCA trainees). |
| **HR Manager approval** | Submitted forms wait in **Onboarding approvals**. The HR Manager (role `hrmanager`, or admin) approves — choosing partner group, sub-section, joining date, designation and reporting manager — and the **GT code is generated automatically**, and the joiner's login becomes an employee login. They can also return the form with a comment, or reject it. HR Officers can view but not approve. |
| **Study pack** | The HR Manager uploads guides, policies, study material and templates (or links) for chosen audiences (CA trainees, ACCA trainees, employees). Staff see their items in the portal, open them and mark them read; HR sees who has read each item. |
| **Pending tasks & notifications** | No emails are sent. The HR portal has a 🔔 **Pending tasks** page (count in the sidebar and browser tab, refreshed every minute) listing everything waiting for HR: onboarding forms to approve, probation decisions, forms still with reporting heads, letters not yet signed by partners, PF consents not signed, ICAP/ACCA registration steps, pending leave, claims, attendance corrections, staff not marked today, and payroll to prepare / approve / mark paid. Overdue items are flagged as reminders; items only the HR Manager can approve are marked. **Recent activity** shows what others did, with new items highlighted. The dashboard shows the top pending tasks. |
| **Probation & confirmation** | Starts automatically 14 days before probation ends (contract months, default 3). **Employees:** probation completion form to the reporting head (ratings, attendance during probation, recommendation) → HR Manager confirms / extends / does not confirm → confirmation letter generated (CONF/YYYY/NNN) and signed digitally by the group's signing partner → employee confirmed (contract Permanent) → employee signs the **provident fund consent & nomination form**, which switches on PF in payroll. **Trainees (CA / ACCA):** form + assignment performance appraisal(s) → HR Manager clears probation → ICAP registration (or ACCA training record) tracked step by step until registered. |
| **Online onboarding form** | HR clicks **Invite joiner** and sends the generated login by email or WhatsApp. The joiner fills in personal and contact details, education and professional qualifications (ICAP/ACCA/ICMAP…), employment history, references, bank account (IBAN) and GIS nominee, uploads documents, and signs a digital declaration with verification consent. This replaces the paper application form, staff record card, verification consent and GIS form. HR then adds contract terms, the staff code and policies. A printable staff record card is generated, and the bank details carry into payroll. |
| **Onboarding (HR)** | New-joiner self sign-up, or HR entry. Category-based forms (Employee: application, staff record card, employment verification consent, GIS; Trainee/Other: staff record card, GIS). Academic and professional documents, CNIC and 2 photos are uploaded and stored in the database. Main database entry, contract terms, staff code `GT-YYMM-NNN` allotted by date of joining, policy and audit-manual sharing with acknowledgement, and the IT email request. |
| **Staff** | Searchable database, profiles with documents, checklist and activity log. Issue or reset logins, set the reporting manager, mark leavers. |
| **Leave** | Configurable leave types (default 14 annual, 10 casual, 8 sick, exam leave for trainees, maternity, unpaid). Working-day calculation that skips weekends and holidays, balances, and manager or HR approval. Unpaid leave flows into payroll. |
| **Payroll** (same rules as pk-accounting) | Pay items you name yourself (Basic salary, House rent, Medical, Conveyance, Utilities), each taxable or tax-free up to a % of basic. Gross can be split automatically into Basic / House rent / Utilities %. Salary revisions by month. Day rate ÷30, ÷ days in month or ÷ working days, for part months, unpaid leave and absence. PF (employee % and company %, on basic or gross), EOBI (wage × %), social security (company %, capped). Income tax projected over the tax year with editable slabs, a previous employer's salary and tax, and advance tax certificates. Loans and salary advances with instalments, bonuses and one-off payments. Runs go Being prepared → Waiting for approval → Approved → Paid, with payslips, a register and a bank file. Approved reimbursement claims are added to net pay (not taxable). |
| **Reimbursements** | Claims with receipt upload and client/engagement field. Flow: reporting manager → HR/Finance → paid in the next payroll run. |
| **Organisation** | Partner groups, each with sub-sections (default External Audit, Internal Audit, Advisory; add more). Every staff file belongs to a partner › sub-section. |
| **Clients & teams** | Clients with one or more sites (address, GPS point, radius, default 1 km). Teams are deployed to a client site for an engagement and date range. |
| **Attendance** | Check-in/out from the phone's GPS, accepted only within the radius of the firm office or a client site the person is deployed to that day. It records position, accuracy, place and distance, and flags late arrivals by the office start time + grace. Forgot or no signal → correction request, approved by the manager or HR. HR gets a daily board with a map, a monthly summary (present, late, leave, absent) and a one-click copy of absent days into that month's payroll. |
| **Interviews** | People › **Interviews**. The HR Manager (or admin) schedules an interview — candidate, position, round, CV, date, time, duration, in person / online / phone, venue or meeting link — with **anyone who has an ID** as interviewer (one or a panel). Each interviewer gets an in-app notification (🔔) and a pending task at once, and **reminders at the times HR chooses** before the interview (15 min, 30 min, 1 hr, 2 hrs, 1 day, 2 days, or a custom number of minutes). Changes and cancellations are notified too. After the interview each interviewer is asked for a rating and recommendation; HR sees what is pending with whom, and once all feedback is in the HR Manager records the outcome (Selected, Next round, On hold, Rejected, No show). Notifications show on My tasks / Pending tasks and on phones where switched on. No emails. |
| **CA trainee rules (ICAP)** | Training period 3.5 years (42 months, set in Trainees › Requirements). Probation is 2 months for CA trainees (3 for others, unless the contract says otherwise); after it the reporting head submits the probation completion form with the assignment performance appraisal. The trainee reports their joining on the ICAP student portal and records the date in **My articles**; until then it shows in their My tasks and in HR's Pending tasks (overdue after 15 days, a firm setting). Leave: one ICAP allowance of **130 days for the whole training period** covering exam, sick and casual leave (leave types ticked "Counts toward ICAP allowance"); annual leave does not apply to CA trainees. The app blocks leave beyond the allowance and shows days left on the trainee's home, leave and articles pages. |
| **Demo data** | Settings → Demo data loads a fictional firm (3 partners, 18 staff with logins, 6 Karachi clients, attendance, leave, claims, payroll) and removes it again. Demo password `Demo@12345`. |
| **Roles** | Admin, HR, Manager (approves for their team), Employee, New joiner. |

## Run locally
```bash
npm install
DATABASE_URL=postgres://user:pass@localhost/hrm ADMIN_EMAIL=you@firm.com ADMIN_PASSWORD='StrongPass1' node server.js
```
The tables are created automatically on first start. Set `PGSCHEMA=hrm` to keep every HRM table in its own schema when sharing a database with another app. The admin must change the password at first sign-in.

## Deploy on Render
`render.yaml` defines a web service and a PostgreSQL database. In Render, go to New → Blueprint, pick this repo, and set `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

> **Free plan limits:** the app sleeps after 15 minutes idle and takes about a minute to wake. The free database expires after 30 days. Upgrade both to Starter before entering real staff data.

## Before going live
- Settings → Payroll & tax: enter the current EOBI amounts and confirm the PF rate and tax slabs.
- Settings → Firm: set the firm name, email domain and IT email.
- Leave → Holidays: add the year's public holidays.
- Tax is calculated as (taxable monthly salary × 12) → annual tax ÷ 12. For mid-year joiners or staff with other income, use the per-person tax override.

## Roadmap
Annual independence and conflict declarations (IESBA/ICAP), CPD tracking, timesheets with chargeable hours, appraisals, exit clearance, email notifications, SSO with Microsoft 365.

## Added modules (December 2026)
| Module | File | What it does |
|---|---|---|
| Exit process | `exit.js` | Resignation / termination → HR Manager sets last working day → clearance checklist (HR items + reporting-head handover) → final settlement (leave encashment, notice shortfall, loans, other items) → approval marks the person Left, prorates payroll, issues EXP/REL letters. Login closes 30 days after the last day. |
| Timesheets | `timesheets.js` | Weekly hours against client engagements (chargeable) or internal activities. Reporting head / partner approves. Hours by engagement vs budget, by person and chargeability. "Fill from attendance" uses check-in/out at client sites. |
| Articleship & CPD | `development.js` | ICAP/ACCA training contracts, practical hours (manual log + approved timesheets), exam attempts and results, alerts before contract end. CPD per body with certificates and shortfall warnings. Requirements are editable (Trainees › Requirements). |
| Comms | `comms.js` | Announcements (audience by partner group / category), team calendar, staff ID card with QR → `/verify/<token>` page, web-push phone notifications (check-in reminder, new tasks, announcements). VAPID keys are generated once and stored in settings. |
| Reports & payroll extras | `reports.js` | Excel (exceljs) and print-to-PDF reports, monthly HR pack per partner group, salary certificate and s.149 tax deduction certificate (self-service), provident fund ledger with loans against PF (recovered through payroll as loan kind `pf_loan`). |

Dark mode follows the device and can be switched from the account menu. New settings: firm NTN, office address, standard daily hours (Settings › Firm).
| Overtime | `overtime.js` | Office 9:30–6:30 (9 h). Time beyond the standard hours, and all time on weekends/holidays, is overtime (from check-in/out). Monthly sheet per employee; HR Manager approves → one-off "Overtime" payment in that month's payroll. Rate = gross (or basic) ÷ 30 ÷ 9 × multiplier; eligibility, rounding and cap are settings. |
| Promotions & increments | `increments.js` | July cycle: HR Manager opens it → partners rate and recommend % / promotion for their group → HR Manager approves → apply writes salary revisions effective 1 July (each pay item scaled), schedules the designation change for 1 July, issues INC/YYYY/NNN letters. |
| Study pack documents | `studydocs.js` | Audit Manual and QMM (firm templates), Code of Conduct, Leave application, Performance appraisal and Email ID request formats — generated as PDFs on first start for all categories. `POST /api/study/standard` regenerates them with the current firm name and hours. |
