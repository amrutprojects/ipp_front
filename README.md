# 3 Month Internship Placement Program portal (ipp.sumago.ai)

Student registration portal of the program by Sumago Infotech Pvt. Ltd., plus its tracking panel. It talks only to the
`/api/v1/edp` endpoints of **sarthi-api** (module `src/modules/students/edp`); it never calls the Amrut admin API.

| Path | Who | What |
| --- | --- | --- |
| `/register` | Student | Create account (first / middle / last name, email, mobile, password ×2). An OTP is emailed. |
| `/verify` | Student | Enter the OTP (valid 5 minutes). Wrong code → "Incorrect OTP"; after 5 minutes → "OTP has expired". **Resend OTP** is offered once the OTP has expired and sends a new one, which replaces it. The countdowns follow the server (also after a reload or a login). The password chosen at sign-up goes with the OTP (kept in memory from the sign-up or login; asked for after a reload), so a sign-up made by someone else with the student's email cannot take the account over. |
| `/login` | Student | Email + password, and **Forgot password?** |
| `/forgot-password` | Student | Emails a link to set a new password (valid 30 minutes, usable once) to a registered email ID; any other gets "This email ID is not registered. Kindly check your email ID." |
| `/reset-password?token=…` | Student | The emailed link: new password ×2, then back to the login. Every other session of the account is signed out. |
| `/application` | Student | Step 1 of 3 – Basic Details, Step 2 of 3 – Main Form, Step 3 of 3 – Upload Documents. Fields, labels (Marathi / English), choices and documents come from the masters (`GET /edp/options`). Saved as typed, so the student resumes where they stopped. After submission (final: no edit or resubmission): the submitted registration, read-only. |
| `/manage/login`, `/manage` | Program team (Auditor) | Tracking panel: every account with its stage (OTP pending, verified, step 1, step 2, submitted) and approval stage, filtered by name, district, category, stage of application, documents, mobile number, centre and final verification, with follow-ups (status + note) per student. The Auditor verifies each uploaded document and approves the form, which then waits for a batch. `/manage/applicants/:id` shows one student's full form, documents (verified there), approval history and changes; `/manage/applicants/:id/edit` changes the form until the final approval. |
| `/manage/batches` | Program team (Auditor) | Batches: at most the centre's batch size (`/manage/settings`) of approved students of one district and centre, created from the list. A new batch goes to the first officer level that is on (Approvals) and through the later ones; a rejected student goes back one level and stays in the batch. |
| `/manage/masters` | Program team (Auditor) | Masters: dropdown lists, technologies (and which of them each district offers), documents, form fields (names in both languages, required, on / off, order, own fields), districts and the Center Master (`/manage/centres`). An admin changes them, a viewer sees them; they apply to every login. |
| `/manage/settings` | Program team | The **batch size**, and what the portal says, edited without a release: the **support contact** line shown after a submission, the **welcome message** (the congratulations popup) and the **Help button** (a heading and up to four name / value lines). An admin saves them, a viewer reads them. |

A submitted form stays in the program's records (registration ID `IPP-000001`, …); the program team sees it in the tracking
panel (`/manage`, View on a student). Dropdowns list only active master values. After submitting, the student sees whom to
contact with a query (email ID and mobile number from the API settings below).

Students are congratulated as soon as the OTP is verified and the account exists, and every student screen has a **Help**
button in its bottom-right corner. Both are written on `/manage/settings` (sent to the portal with `GET /edp/options`), so
the wording and the contact details change without a build; until an admin saves them the portal uses its own text and
`EDP_SUPPORT_EMAIL` / `EDP_SUPPORT_MOBILE`.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5175, /api proxied to http://localhost:5001
```

API side (sarthi-api): `npm run migration:run`, then `npm run edp:admin` to create a tracking-panel sign-in
(credentials written to `.edp-admin-credentials`, git-ignored). Without SMTP settings the OTP is written to the API log
(development only).

## Configuration

Frontend (`.env`, see `.env.example`): `VITE_API_BASE_URL` (default `/api/v1`), `VITE_SITE_URL` (the website's own
address, e.g. https://ipp.sumago.ai: the picture of a shared link, see below), `VITE_CMS_ENABLED` (the CMS and the public
website, see "Switching the CMS off" below), `VITE_DISSOLVE_APPROVED_BATCH` (see "Dissolve approved batch" below),
`VITE_API_PROXY_TARGET` (dev server only).

API (`.env` of sarthi-api, see its `.env.example`):

- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`: the OTP and password reset emails. Gmail:
  `smtp.gmail.com`, `465`, `SMTP_SECURE=true`, an app password.
- `EDP_OTP_TTL_SECONDS` (default 300 = 5 minutes), `EDP_OTP_RESEND_SECONDS` (default: the OTP lifetime, i.e. a new OTP
  once the current one has expired), `EDP_RATE_LIMIT_MAX`, `EDP_SESSION_HOURS`, optional `EDP_JWT_SECRET`.
- `EDP_SUPPORT_EMAIL`, `EDP_SUPPORT_MOBILE`: the contact shown after submitting and in the Help button, until an admin
  sets them on `/manage/settings`; change them and restart the API (no portal build needed).
- `EDP_PORTAL_URL`: the portal address used in the password reset link (set it to `https://ipp.sumago.ai` in production;
  `http://localhost:5175` by default in development).
- `EDP_ADMIN_EMAIL`, `EDP_ADMIN_PASSWORD`: tracking-panel sign-in created by `npm run seed` (production).
- Add `https://ipp.sumago.ai` to `FRONTEND_URL` when the portal calls the API on another origin.

### Switching the CMS off

`VITE_CMS_ENABLED=false` (any case) builds the portal without the CMS and without the public website. Not set, empty or any
other value = on.

- The CMS menu item, its pages (`/manage/cms`) and its row in the permissions of Roles and Users are hidden from everyone, the
  Super Admin included. A user whose only permission is the CMS sees "No access".
- The domain (`/`), `/landing.html`, the old student addresses and any unknown address open `/manage/login`. Nobody sees the
  website: courses, FAQ, Apply Now.
- Only the display changes. The content saved in the CMS and the CMS permissions of roles and users stay stored and are back
  when the CMS is on again. The header's title, logos and favicon set in the CMS still show.

It is read at **build time**: after a change the portal must be built and published again, a restart is not enough. On the
server it goes in the file the build loads (`/etc/apps/ipp_front.env`, see `deployment/README.md`, steps 5 and 6). To switch
the CMS on again set `VITE_CMS_ENABLED=true`: a deleted line can still be set in the shell that loaded it before.

### Dissolve approved batch

`VITE_DISSOLVE_APPROVED_BATCH=true` (or `1`) shows the "Dissolve approved batch" button on the batch page, for the centre logins
that may use it. Not set, empty or any other value = off: no button for anyone. It is read at **build time**: build and publish
the portal again after a change. The API has its own switch, `DISSOLVE_APPROVED_BATCH` (restart the API after a change); while
that one is off nothing is deleted, whatever the portal shows. Set both the same (`docs/DISSOLVE_APPROVED_BATCH.md` of the API).

## Build

```bash
npm run build      # dist/, a static single-page app: serve index.html for every path (/application, /manage, …)
                   # dist/landing.html (the home page) reads VITE_API_BASE_URL + /ipp; its og:image (the picture WhatsApp
                   # shows for a shared link) is the Manage → CMS favicon: VITE_SITE_URL + VITE_API_BASE_URL +
                   # /ipp/cms/logos/favicon (VITE_API_BASE_URL alone when it is a full address; neither = no picture)
npm test
```
