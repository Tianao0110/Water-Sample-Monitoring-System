# Water Sample Monitoring System

A laboratory information management system (LIMS) for a water-quality lab.
It tracks each sample from chain of custody to the final report.

**Live demo:** https://water-sample-monitoring.vercel.app
(synthetic data, reset every night; demo accounts are on the login screen)

**Stack:** React 19, TypeScript, Vite, Tailwind, Supabase (Postgres, Auth,
Row Level Security, Realtime, pg_cron)

**If you are reviewing the code, start here:**

- Access rules are enforced in Postgres with RLS policies and triggers, not
  only in the UI. See `db/10_harden_auth.sql` and the Phase 3.6 entry in
  `CHANGELOG.md`.
- Two layers of concurrency control: an input claim lock with a heartbeat
  (`db/04_claim_lock.sql`), and optimistic version checks plus a trigger that
  locks finalized COCs (`db/05_optimistic_concurrency.sql`).
- Scientific data is append-only. Corrections are stored as amendments, and
  methods are versioned so old results keep the guideline they were tested
  against. See `DATA_INTEGRITY.md`.

The rest of this file is the user manual.

---

## User Manual

For project-level navigation: `CHANGELOG.md` (shipped phases),
`ROADMAP.md` (planned + out-of-scope), `SETUP.md` (install steps),
`DATA_INTEGRITY.md` (compliance + design rationale), `db/README.md`
(SQL files).

---

## Table of Contents

1. [Overview](#overview)
2. [Login & Accounts](#login--accounts)
3. [Roles & Permissions](#roles--permissions)
4. [Dashboard](#dashboard)
5. [COC Management](#coc-management)
6. [Test Results](#test-results)
7. [Reports & Export](#reports--export)
8. [Methods Management](#methods-management)
9. [User Management](#user-management)
10. [Audit Trail](#audit-trail)
11. [Notifications](#notifications)
12. [Theme Toggle](#theme-toggle)
13. [FAQ](#faq)

---

## Overview

LIMS is an information management system for water quality analysis laboratories. It tracks the complete workflow from sample reception through to report generation, including:

- Chain of Custody (COC) management
- 8 seeded analytical methods (ICP, IC, Alkalinity, pH-Conductivity, TICTOC, and more — add or version your own from the Methods tab)
- Test result entry with automatic pass/fail evaluation against Canadian water quality guidelines
- Pessimistic input claim lock with heartbeat so two technicians can't double-enter the same test
- Optimistic concurrency + finalized-COC immutability enforced at the database layer
- Report generation with multi-format export (CSV / Excel / PDF)
- Amendment tracking — original values are never overwritten
- Versioned method management — changes never affect historical data
- Append-only audit trail of the changes made through the app

---

## Login & Accounts

### Accounts

Login is backed by Supabase Auth. A fresh install has no login accounts: the first one is created in the Supabase Dashboard and promoted to SUPER_ADMIN with one SQL statement (see `SETUP.md`). Everyone else is added through the in-app **Users → + Invite** flow (admin-only).

### Public demo

A demo deployment (`VITE_DEMO_MODE=true` + `db/12_demo_data.sql`) shows two click-to-fill accounts on the login screen:

| Email | Role |
|-------|------|
| demo.admin@example.com | ADMIN (Lab Manager) |
| demo.staff@example.com | STAFF (Lab Technician) |

The shared password is shown on the login screen. All demo data is synthetic, and a nightly job restores the dataset, the demo accounts' roles and password, and removes any accounts visitors created.

> **New sign-ups require approval.** The invite flow uses Supabase's anon `auth.signUp` endpoint, so the project needs "Allow new users to sign up" turned ON in the Supabase Dashboard — which means anyone with the deployed URL could open DevTools and self-register. That is now contained: **every new sign-up starts as a *pending* account that cannot log in until a SUPER_ADMIN approves it** on the **Pending Reviews** tab. A rogue sign-up just lands in that queue (and the sign-up path can only ever create a STAFF account — it cannot grant itself admin), where one click rejects it. This is enforced in the database, not just the UI (`db/10_harden_auth.sql`): a pending account's session can read nothing but its own profile, and no account can change its own role or status, even by calling the API directly. For a hardened production deployment you would still move the invite path to a Supabase Edge Function using the service-role key and turn sign-up OFF entirely.

### How to Log In

1. Open the application to see the login screen
2. Enter your email and password
3. Click **Sign In**
4. Your name and role appear in the top-right corner of the navigation bar

### Signing Out

Click **Sign Out** in the top-right corner. This calls `supabase.auth.signOut()` and clears the session everywhere — closing the browser without signing out keeps you logged in until the refresh token expires.

### Forgot / Reset Password

Two paths, both backed by `supabase.auth.resetPasswordForEmail`:

- **User self-service.** Click **Forgot password?** on the login screen and enter the email. A reset link arrives in the inbox; clicking it opens the app in *recovery mode* with a "Set new password" form.
- **Admin-triggered.** On the Users tab, the **Reset** button beside any user row sends the same reset email — useful when a tech forgets their password or the temp password from an invite needs rotating.

> **Supabase setup required (one-time).** In Dashboard → Authentication → URL Configuration, set **Site URL** to the deployed origin (e.g. `https://your-app.vercel.app`) and add `http://localhost:5173` to **Additional Redirect URLs** for local development. If the site URL is wrong, the email link redirects somewhere other than the app and the recovery flow never completes.

---

## Roles & Permissions

The system has three roles with increasing levels of access.

### STAFF (Lab Technician)

| Action | Allowed |
|--------|---------|
| View all COCs, samples, and tests | Yes |
| Enter and supplement test results | Yes |
| Amend (correct) existing result values | Yes |
| View and export reports | Yes |
| View own audit trail entries | Yes |
| View other users' audit entries | No |
| Manage users | No |
| Edit analytical methods | No |
| Remove empty tests from samples | No |
| Add methods to existing samples | No |
| Send notifications | No |

### ADMIN (Lab Manager)

Everything STAFF can do, plus:

| Action | Allowed |
|--------|---------|
| Create user accounts | Yes |
| Change roles between STAFF and ADMIN | Yes |
| Edit method parameters (names, guidelines, units) | Yes |
| Remove empty tests (no result data) from samples | Yes |
| Add methods to existing samples | Yes |
| View all audit trail entries | Yes |
| Send notifications to all users or specific users | Yes |
| Edit COC details and add samples | Yes |
| Create or archive analytical methods | No |
| View or modify SUPER_ADMIN accounts | No |
| Promote users to SUPER_ADMIN | No |

### SUPER_ADMIN (System Administrator)

Everything ADMIN can do, plus:

| Action | Allowed |
|--------|---------|
| Create new analytical methods | Yes |
| Archive and restore analytical methods | Yes |
| Promote users to SUPER_ADMIN role | Yes |
| View and manage all user accounts | Yes |

Note: ADMIN users cannot see SUPER_ADMIN accounts in the user list.

---

## Dashboard

The default landing page after login. Provides an operational overview of the entire system.

### Stat Cards

Five key metrics displayed at the top:

- **COCs** — Total number of Chain of Custody records
- **Samples** — Total number of samples across all COCs
- **Pending** — Tests still awaiting results
- **Completed** — Tests with results entered
- **Exceedances** — Number of parameters currently exceeding guidelines

### Overall Testing Progress

A table showing every COC with its completion status:

- **Status dot** — Color-coded: green for 80% or above, amber for 50-80%, red for below 50%
- **Columns** — COC number, project name, sample count, test completion ratio, exceedance count, progress bar with percentage
- **Click** any row to jump to the COC tab
- **Pagination** — Use the 10 / 20 / 30 / 50 buttons (top-right) to change page size. When there are multiple pages, Prev/Next controls appear at the bottom.

### Notification Preview

Shows the 3 most recent unread notifications. Click "View all" to open the full notification panel.

### Recent Activity

Shows the last 10 system actions (COC created, results entered, amendments, etc.) with user avatars and timestamps.

### Exceedance Summary

A table listing all parameters currently exceeding their guidelines, grouped by COC and sample. Click **View** to jump directly to that result.

### My Pending Tasks (STAFF only)

When logged in as STAFF, a task list appears showing tests that need results. Click **Input** to go directly to that test.

---

## COC Management

### Viewing COCs

- COCs are sorted newest first
- Use the **search box** at the top to filter by COC number, project name, or date
- Each COC card shows: number, project, date, creator, test progress
- The sample table shows: Sample ID (clickable), sampling point, sampled date/time, matrix, assigned methods with completion badges
- Special instructions appear as a note at the bottom of each card

### Creating a New COC

1. Click **+ New COC**
2. Fill in the form:
   - **COC Number** — Leave blank for automatic numbering (COC-{year}-{sequence}), or type a custom number
   - **COC Date** — The date on the COC form
   - **Project** — Project name (required)
   - **Report to / Email** — Report recipient details
   - **Instructions** — Any special instructions or notes
3. Add samples:
   - Enter Sample ID, Sampling Point, Matrix (Water/Soil/Air), and Sampled time (date and time the sample was collected)
   - Click **+ Add** to add more sample rows
4. Select **Methods** — Check the analytical methods to run on each sample
5. Click **Create**

### Editing an Existing COC

1. Click the **Edit** button on the top-right of any COC card
2. You can modify: project name, COC date, report recipient, email, and instructions/notes
3. The dialog shows existing samples (read-only reference)
4. To add new samples: click **+ Add** in the "Add New Samples" section, fill in the details, and select methods
5. Click **Save Changes**

---

## Test Results

### Viewing Results

- Results are grouped by COC, then by sample
- Use the **COC filter** dropdown (top-right) to view a specific COC
- Each test card shows: status badge (PENDING/COMPLETED), method name, version, exceedance count
- The results table shows: parameter name, measured value, unit, guideline, pass/fail status

### Entering Results

1. Find a PENDING test and click the green **Input** button
2. The input dialog shows all parameters defined for that method:
   - **Parameter** — Name (read-only, defined by the method)
   - **Value** — Enter the measured value here
   - **Unit** — Display only
   - **Guideline** — Reference standard (e.g., <= 300)
3. Leave any parameter blank to skip it — only filled values are submitted
4. Click **Submit**

The test status changes to COMPLETED after submitting. If any value is over its guideline, an **exceedance review** opens on that test and every ADMIN and SUPER_ADMIN is notified (not the whole lab).

### Supplementing Missing Parameters

If a COMPLETED test has parameters that were not entered:

- A **+ Add (N)** button appears on the test card, where N is the number of missing parameters
- Click it to open the input dialog showing only the un-entered parameters
- Submit to add the missing results without affecting existing data

### Reviewing an Exceedance (ADMIN / SUPER_ADMIN)

A test with values over guideline shows a **Review pending** badge, and reviewers get an *Exceedance needs review* notification that opens the sample.

1. Re-check the raw data. If a value was entered wrong, correct it with **edit** on the result row (the original is kept).
2. Click **Review** on the test card, optionally add a note, and complete the review. The outcome follows the values as they stand:
   - **Still over guideline** (confirmed as-is, or corrected but still high/low) → the SUPER_ADMIN is notified once. The card shows *Exceedance confirmed*.
   - **Back within guideline** → the technician who entered the data is notified. The card shows *Exceedance cleared*.

A completed review cannot be edited; only one review per test can be open at a time.

### Amending a Result

If a value needs correction:

1. Find the result row and click **edit** on the right side
2. Review the current value and guideline
3. Enter the new (corrected) value
4. Click **Amend**

Important: The original value is permanently preserved. Reports show both the original and amended values. The amendment is recorded in the audit trail with who changed it and when.

### Removing an Incorrect Test (ADMIN / SUPER_ADMIN only)

If the wrong method was assigned to a sample and no results have been entered yet:

1. Find the empty PENDING test card
2. Click the red **Remove** button
3. A security confirmation dialog appears:
   - A random 4-digit code is displayed
   - Type the exact code into the input field
   - Click **Confirm Delete** (the button stays disabled until the code matches)
4. The test is permanently removed and logged in the audit trail

Tests with existing result data cannot be removed. This preserves data integrity.

### Adding a Method to an Existing Sample (ADMIN / SUPER_ADMIN only)

1. In the Results tab, find the sample you want to modify
2. Click **+ Add Method** on the right side of the sample header
3. A dialog shows all available methods not yet assigned to this sample
4. Check the methods you want to add
5. Click **Add Methods** — new PENDING tests are created

---

## Reports & Export

### Viewing Reports

- Reports display all COC data with full result details
- Use the **COC filter** to view a single COC or all COCs
- Use the **date range** filters to narrow by COC date
- Each COC section shows: header info, sample cards with results
- Amended values appear as two rows: the original (struck through) and the corrected value with amendment details
- Sample cards include the sampled date/time

### Exporting

Three export formats are available via buttons in the top-right:

- **CSV** — Comma-separated values, opens in any spreadsheet application
- **Excel** — Native .xlsx format with auto-sized columns
- **PDF** — Landscape A4 document with formatted table, header, and generation timestamp

All exports include: COC number, date, project, sample ID, sampling point, sampled time, test type, parameter, value, unit, guideline, pass/fail status, original value (if amended), and amendment details.

Exports only include data matching the current filter selection.

---

## Methods Management

The Methods tab is visible to ADMIN and SUPER_ADMIN.

### Viewing Methods

Each method card shows:
- Method name and current version number
- Archived status (if applicable)
- Parameter count and last updated date
- Preview of the first 8 parameters with their guidelines

### Editing a Method (ADMIN / SUPER_ADMIN)

1. Click **Edit** on a method card
2. Modify the method name, description, or parameters:
   - Change parameter names, units, guideline values, or guideline operators
   - Click **+ Add** to add new parameters
   - Click the X button to remove a parameter
3. Click **Save (New Version)**

Important: Every save creates a new version (e.g., v1 to v2). Tests created before the change continue using the old version's parameters. This is the core data immutability rule — old data is never affected by method changes.

### Creating a New Method (SUPER_ADMIN only)

Click **+ New Method** to create a blank method, then edit it to add parameters.

### Archiving a Method (SUPER_ADMIN only)

1. Click **Archive** on a method card
2. A security confirmation dialog appears with a random 4-digit code
3. Enter the code and confirm

Archived methods:
- No longer appear as options when creating new COCs
- All existing tests and results using this method remain fully visible and intact
- Can be restored by clicking **Restore** (no confirmation code needed for restore)

---

## User Management

The Users tab is visible to ADMIN and SUPER_ADMIN.

### Viewing Users

A table showing all users with: name, email, role, and role change controls.

ADMIN users cannot see SUPER_ADMIN accounts in this list.

### Inviting a User

1. Click **+ Invite**
2. Fill in: first name, last name, email, role, and a temporary password (click **Generate** for a strong random one)
3. Click **Create Account**
4. On the success panel, copy the email + password and share with the invitee — they can sign in immediately and reset their own password from the login screen later.

### Changing Roles

- Use the dropdown in the "Change" column to modify a user's role
- ADMIN can change roles between STAFF and ADMIN
- SUPER_ADMIN can change any role, including promoting to SUPER_ADMIN
- You cannot change your own role (shows "You" label)
- ADMIN cannot modify SUPER_ADMIN users (shows "No permission")

---

## Audit Trail

The Audit tab shows a chronological log of every data change in the system.

### What Gets Logged

- COC creation and updates
- Sample additions
- Test result entries and amendments
- User creation and role changes
- Method updates
- Notification sends
- Test removals

### Filtering

Use the filter buttons at the top to show entries for a specific table (coc, result, user, method, etc.) or click **all** to see everything.

### STAFF Visibility

STAFF users only see their own audit entries. ADMIN and SUPER_ADMIN see all entries.

### Entry Details

Each row shows: timestamp, user name, action type (INSERT / UPDATE / DELETE), table affected, old value, and new value.

---

## Notifications

### Viewing Notifications

- Click the **bell icon** in the navigation bar
- A red badge shows the number of unread notifications (capped at 9+)
- The dropdown shows the last 50 notifications, newest first
- Each notification has: type icon, title, message, sender, relative timestamp, and read/unread dot

### Notification Types

| Type | Triggered By |
|------|--------------|
| Exceedance — needs review | Results over guideline were submitted (or an amendment pushed a value over). Sent to every ADMIN and SUPER_ADMIN. |
| Exceedance — confirmed | A reviewer completed the review and values are still over guideline. Sent once to the SUPER_ADMIN(s). |
| Completed | A review closed with values corrected back into range (sent to the technician who entered them), or a completed test was voided and re-created |
| Announcement | Manually sent by ADMIN or SUPER_ADMIN |
| Role change | A user's role has been modified |
| Framework | An analytical method has been updated |

### Reading Notifications

- Click any notification to mark it as read
- If the notification has a linked page (e.g., test results), clicking it navigates there
- Click **Mark all read** to clear all unread indicators

### Sending Notifications (ADMIN / SUPER_ADMIN only)

1. Open the notification dropdown
2. Click **Send**
3. Choose recipient: All Users or a specific person
4. Enter a title and message
5. Click **Send**

---

## Theme Toggle

Click the sun/moon icon in the navigation bar to switch between light and dark mode. The setting applies immediately across the entire interface.

---

## FAQ

### Can I delete a result after it has been entered?

No. Results are permanent records. If a value is wrong, use the **Amend** feature to correct it. The original value is preserved alongside the correction.

### What happens when a method is updated?

Only new tests use the updated method. All existing tests retain the parameter names, units, and guidelines that were in effect when the test was created. Reports always show the version used at the time of testing.

### Can I add more samples to an existing COC?

Yes. Click **Edit** on the COC card, then use the "Add New Samples" section at the bottom of the dialog.

### What does the random 4-digit code mean when deleting?

This is a safety feature. All destructive operations (removing tests, archiving methods) require you to type a randomly generated 4-digit code. This prevents accidental deletions.

### Why can I not see the Users or Methods tab?

These tabs are only visible to ADMIN and SUPER_ADMIN roles. STAFF users do not have access to user management or method configuration.

### A test is COMPLETED but I forgot to enter some parameters. Can I still add them?

Yes. If a COMPLETED test has missing parameters, a **+ Add (N)** button appears. Click it to enter the remaining values without affecting existing results.

### How do I know which guideline version was used for a result?

Each result stores a snapshot of the guideline value at the time of entry. This is shown in the Guideline column of both the results view and reports. Even if the guideline changes later, old results retain their original evaluation.

### Will I lose my data if I refresh the page or close the browser?

No. All data is persisted to Supabase the moment it's saved, so anything you've submitted survives across browsers, devices, and machines. The browser also keeps a localStorage copy as a resilience layer — useful if Supabase is briefly unreachable.

### How do I reset the system back to the demo seed data?

Re-run `db/06_seed_data.sql` in Supabase SQL Editor (it uses `ON CONFLICT DO NOTHING`, so it won't duplicate rows). To wipe operational data first, delete rows from `coc` → `sample` → `test` → `result` → `audit_log` → `notification` in that order (foreign-key dependency order), then re-seed.

---

## Data Integrity

LIMS is designed to protect laboratory data integrity at every level. For the complete technical documentation, see **[DATA_INTEGRITY.md](DATA_INTEGRITY.md)**.

Key principles:
- Scientific data is append-only — results can never be deleted or overwritten
- Amendments preserve the original value and record who changed it and when
- Method changes create new versions; old data always uses the version it was created with
- Guideline evaluations (pass/fail) are frozen at the time of testing
- Changes made through the app are logged in an append-only audit trail (entries cannot be edited or deleted; moving the logging into database triggers is planned, see `ROADMAP.md` Phase 5.0)
- Destructive operations require 4-digit verification codes
- Role-based access prevents unauthorized modifications
