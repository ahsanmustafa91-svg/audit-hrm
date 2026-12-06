# Audit Firm HRM

A full-stack HRM for an audit firm: Node.js (Express) and PostgreSQL, with a plain-JavaScript front end. Every action is recorded in an audit log.

## Portals
| Portal | Address | Who |
|---|---|---|
| **Employee Portal** | `/` | Employees, managers and new joiners: home screen, leave, claims, payslips and profile. Managers also get Approvals and My team. New joiners fill in their onboarding form here. |
| **HR Admin Portal** | `/admin` | HR and administrators only: onboarding, staff, leave, payroll, reimbursements and settings. The server refuses everyone else at sign-in. |

HR staff who also have a staff record can switch to their own Employee Portal from the sidebar.

## Modules
| Module | What it does |
|---|---|
| **Online onboarding form** | HR clicks **Invite joiner** and sends the generated login by email or WhatsApp. The joiner fills in personal and contact details, education and professional qualifications (ICAP/ACCA/ICMAP…), employment history, references, bank account (IBAN) and GIS nominee, uploads documents, and signs a digital declaration with verification consent. This replaces the paper application form, staff record card, verification consent and GIS form. HR then adds contract terms, the staff code and policies. A printable staff record card is generated, and the bank details carry into payroll. |
| **Onboarding (HR)** | New-joiner self sign-up, or HR entry. Category-based forms (Employee: application, staff record card, employment verification consent, GIS; Trainee/Other: staff record card, GIS). Academic and professional documents, CNIC and 2 photos are uploaded and stored in the database. Main database entry, contract terms, staff code `GT-YYMM-NNN` allotted by date of joining, policy and audit-manual sharing with acknowledgement, and the IT email request. |
| **Staff** | Searchable database, profiles with documents, checklist and activity log. Issue or reset logins, set the reporting manager, mark leavers. |
| **Leave** | Configurable leave types (default 14 annual, 10 casual, 8 sick, exam leave for trainees, maternity, unpaid). Working-day calculation that skips weekends and holidays, balances, and manager or HR approval. Unpaid leave flows into payroll. |
| **Payroll** | Salary structure per person (basic, HRA, utilities, medical, conveyance, other). Monthly runs with proration for joiners and leavers, unpaid-leave deduction, income tax on the FY 2026-27 salaried slabs (editable), medical exemption, PF, EOBI, loans and approved reimbursements. Finalize to lock the run. Payslips (print or save as PDF), payroll register CSV and bank transfer CSV. |
| **Reimbursements** | Claims with receipt upload and client/engagement field. Flow: reporting manager → HR/Finance → paid in the next payroll run. |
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
