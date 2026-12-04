# SRCA Database ERD

This is the **blueprint for the final database**. Every table the site needs is shown in its finished form, so it's the design to write migrations against (`db/migrations/`). Where today's code differs from this design, see the [appendix](#appendix-where-current-code-must-change-to-match-this-erd).

**Database:** Amazon RDS for PostgreSQL (15 or newer; production runs 17) through Knex. It **already exists** (connected in PR #10). To check or change its AWS settings, use the [AWS database brief](#aws-database-brief-paste-into-claude). Never create a new one.

**Who can log in:** only SRCA staff, as **admin**, **editor** or **viewer**, and every login needs a password plus a 6-digit code from an authenticator app (MFA). The public, including donors and university teams, never logs in. They use the public forms, and staff handle everything else in the CRM.

**38 tables** in 6 groups:

| Group | Tables | Pages |
|---|---|---|
| Accounts | users, mfa_recovery_codes, user_sessions, user_audit_log | 1, Team access |
| Reference data | pillars, pillar_goals, public_holidays | all |
| CRM | contacts, inquiries, contact_people, contact_notes, contact_activity, contact_donations | 4, 5 |
| University board | university_problems, university_applications, application_team_members, rubric_criteria, application_scores, milestones, progress_reports | 4, 5 |
| Site content & CMS | organization_info, board_members, partners, projects, businesses, stories, content_items, content_versions, documents, spending_breakdowns, spending_breakdown_lines | 2, 3, 6 |
| Consent & media | consents, consent_audit, photos | 2, 3, 6, 7, 8, 9 |
| Field data & results | field_entries, field_entry_revisions, entry_conflicts, headline_results, result_sources | 8, 9, 10, 2, 3 |

## Conventions

- **Primary keys:** `id serial` (Knex `t.increments('id')`). The exceptions are `pillars.key`, `public_holidays.holiday_date`, `user_sessions.sid` and `result_sources` (composite).
- **Timestamps:** always `timestamptz`. Editable tables get `created_at` / `updated_at` (Knex `t.timestamps(true, true)`).
- **Fixed option lists:** `varchar` + a `CHECK (col IN (...))` constraint, the same style as `users_role_check`. The values match `config/constants.js`.
- **Money:** `numeric(12,2)` in Solomon Islands dollars (SBD). **GPS:** `numeric(9,6)` for lat/lng.
- **Emails:** stored trimmed and lowercased.
- **Who-did-it columns** (`*_by`, `author_id`, `owner_id`, `actor_id`, `scorer_id`) → `users.id` with `ON DELETE SET NULL`, so history survives a deleted account. To keep the diagrams readable they are mostly left off them.
- **Pillars** are referenced by their text key (`pillar_key` → `pillars.key`, e.g. `'education'`), not a numeric id.
- **Files** (photos, documents, consent forms, report attachments) are stored outside the database. Each table keeps a `file_path` (or `*_path`) that points at the file.

---

## Diagrams

### 1. Accounts, reference data & CRM

```mermaid
erDiagram
    users ||--o{ mfa_recovery_codes : "has backup codes"
    users |o--o{ user_audit_log : "account changed / changed by"
    users |o--o{ contacts : "owns (CRM owner)"
    users |o--o{ contact_notes : writes
    pillars ||--o{ pillar_goals : "has goals"
    pillars |o--o{ contacts : "interested in"
    pillars |o--o{ inquiries : "about"
    contacts ||--o{ inquiries : submits
    contacts ||--o{ contact_people : "has extra people"
    contacts ||--o{ contact_notes : "has notes"
    contacts ||--o{ contact_activity : "has timeline"
    contacts ||--o{ contact_donations : "gives / pledges"

    users {
        int id PK
        varchar name
        varchar email UK "lowercased"
        varchar password_hash "bcrypt"
        varchar role "admin | editor | viewer"
        boolean active
        boolean mfa_enabled
        text mfa_secret "AES-GCM encrypted"
        timestamptz mfa_enrolled_at
        boolean must_change_password
        timestamptz last_login_at
        timestamptz created_at
        timestamptz updated_at
    }
    user_audit_log {
        int id PK
        int user_id FK "account changed"
        int actor_id FK "who changed it"
        varchar action
        varchar from_value
        varchar to_value
        timestamptz created_at
    }
    mfa_recovery_codes {
        int id PK
        int user_id FK
        varchar code_hash "bcrypt"
        timestamptz used_at
        timestamptz created_at
    }
    user_sessions {
        varchar sid PK
        json sess "session data"
        timestamp expire
    }
    pillars {
        varchar key PK "education | basic_needs | jobs"
        varchar label
        varchar short_label
        varchar icon
        text body
        int sort_order
    }
    pillar_goals {
        int id PK
        varchar pillar_key FK
        varchar title
        text description
        numeric target_value
        varchar unit
        int sort_order
    }
    public_holidays {
        date holiday_date PK
        varchar name
    }
    contacts {
        int id PK
        varchar first_name
        varchar last_name
        varchar email UK "match key"
        varchar phone
        varchar organization_name
        varchar type "CONTACT_TYPES"
        varchar status "new ... closed"
        varchar pillar_key FK
        int owner_id FK
        boolean newsletter_opt_in
        timestamptz newsletter_opt_in_at
        timestamptz last_contacted_at
        timestamptz created_at
        timestamptz updated_at
    }
    inquiries {
        int id PK
        int contact_id FK
        varchar type "type when submitted"
        varchar interest "INTERESTS"
        varchar pillar_key FK
        text message
        timestamptz submitted_at
        timestamptz first_response_at
        int responded_by FK
        boolean stale_flag
        timestamptz stale_flagged_at
        timestamptz stale_notified_at
    }
    contact_people {
        int id PK
        int contact_id FK
        varchar name
        varchar title
        varchar email
        varchar phone
        boolean is_primary
    }
    contact_notes {
        int id PK
        int contact_id FK
        int author_id FK
        text body
        timestamptz created_at
    }
    contact_activity {
        int id PK
        int contact_id FK
        int actor_id FK "null = system"
        varchar activity_type
        varchar from_value
        varchar to_value
        jsonb details
        timestamptz created_at
    }
    contact_donations {
        int id PK
        int contact_id FK
        varchar kind "pledge | gift"
        numeric amount
        varchar currency
        date occurred_on
        int recorded_by FK
    }
```

### 2. University project board

```mermaid
erDiagram
    pillars |o--o{ university_problems : "falls under"
    projects |o--o{ university_problems : "tied to"
    university_problems ||--o{ university_applications : receives
    contacts ||--o{ university_applications : "applies (team's CRM record)"
    university_applications ||--o{ application_team_members : "has members"
    university_applications ||--o{ application_scores : "is scored"
    rubric_criteria ||--o{ application_scores : "scored on"
    users |o--o{ application_scores : scores
    university_applications ||--o{ milestones : "funded in"
    milestones ||--o{ progress_reports : "reported by"

    university_problems {
        int id PK
        varchar title
        varchar slug UK
        text summary
        text description
        varchar pillar_key FK
        int project_id FK
        text skills_needed
        numeric max_funding
        date application_deadline
        varchar status "draft | open | closed | filled"
        int created_by FK
    }
    university_applications {
        int id PK
        int problem_id FK
        int contact_id FK "the applying team"
        varchar contact_email "status updates go here"
        varchar university_name
        varchar team_name
        varchar faculty_advisor_name
        varchar faculty_advisor_email
        text proposal
        text timeline
        numeric requested_amount
        varchar status "submitted ... completed"
        numeric total_score "cached"
        numeric approved_amount
        int approved_by FK
        timestamptz approved_at
        text decision_note
        timestamptz submitted_at
    }
    application_team_members {
        int id PK
        int application_id FK
        varchar name
        varchar email
        varchar role
        varchar major
    }
    rubric_criteria {
        int id PK
        varchar name
        text description
        numeric weight
        int max_points
        int sort_order
        boolean active
    }
    application_scores {
        int id PK
        int application_id FK
        int criterion_id FK
        int scorer_id FK
        numeric points
        text comment
        timestamptz scored_at
    }
    milestones {
        int id PK
        int application_id FK
        varchar title
        text description
        date due_date
        numeric funding_amount
        int sort_order
        varchar status "pending ... funded"
        int reviewed_by FK
        timestamptz reviewed_at
        text review_note
        timestamptz funding_released_at
        int funding_released_by FK
    }
    progress_reports {
        int id PK
        int milestone_id FK
        int recorded_by FK "staff who entered it"
        timestamptz received_at "when the team emailed it"
        text body
        varchar attachment_path
        varchar status "submitted | accepted | needs_changes"
        int reviewed_by FK
        timestamptz reviewed_at
        text review_note
        timestamptz submitted_at
    }
    users {
        int id PK
    }
    contacts {
        int id PK
    }
    pillars {
        varchar key PK
    }
    projects {
        int id PK
    }
```

### 3. Site content & CMS

```mermaid
erDiagram
    pillars ||--o{ projects : "groups"
    pillars |o--o{ businesses : "groups"
    pillars |o--o{ stories : "groups"
    projects |o--o{ businesses : "started from"
    projects |o--o{ stories : "about"
    consents |o--o{ stories : "covers"
    photos |o--o{ board_members : "portrait"
    photos |o--o{ partners : "logo"
    contacts |o--o{ partners : "CRM record"
    content_items ||--o{ content_versions : "has versions"
    content_items |o--o| content_versions : "current / published version"
    users |o--o{ content_versions : "authors / publishes"
    documents |o--o{ spending_breakdowns : "source for"
    spending_breakdowns ||--o{ spending_breakdown_lines : "has lines"

    organization_info {
        int id PK "always 1"
        text mission
        text history
        varchar legal_status
        varchar registration_number
        int founded_year
        text address
        varchar email
        varchar phone
        timestamptz published_at
    }
    board_members {
        int id PK
        varchar name
        varchar role_title
        text bio
        int photo_id FK
        int sort_order
        boolean active
        timestamptz published_at
    }
    partners {
        int id PK
        varchar name
        text description
        varchar website_url
        int logo_photo_id FK
        int contact_id FK
        int sort_order
        boolean active
        timestamptz published_at
    }
    projects {
        int id PK
        varchar pillar_key FK
        varchar name
        varchar slug UK
        varchar province
        text summary
        numeric lat
        numeric lng
        varchar status "active | completed"
        date start_date
        date end_date
        timestamptz published_at
    }
    businesses {
        int id PK
        varchar pillar_key FK
        int project_id FK
        varchar name
        varchar slug UK
        varchar province
        text summary
        date start_date
        numeric self_sustain_target "monthly revenue goal"
        numeric lat
        numeric lng
        boolean active
        timestamptz published_at
    }
    stories {
        int id PK
        varchar title
        varchar slug UK
        text body
        varchar pillar_key FK
        int project_id FK
        varchar person_name
        int consent_id FK
        timestamptz published_at
    }
    content_items {
        int id PK
        varchar entity_type "page | business | story ..."
        int entity_id "row in that table; null for pages"
        varchar slug UK "pages only"
        varchar status "draft | ready | published"
        int current_version_id FK
        int published_version_id FK
        int created_by FK
    }
    content_versions {
        int id PK
        int content_item_id FK
        int version_number
        jsonb body
        int author_id FK
        timestamptz created_at
        timestamptz published_at
        int published_by FK
        int restored_from_version_id FK
    }
    documents {
        int id PK
        varchar title
        varchar type "annual_report | governance | financial"
        int year
        text description
        varchar file_path
        varchar mime_type
        int size_bytes
        int uploaded_by FK
        int sort_order
        timestamptz published_at
    }
    spending_breakdowns {
        int id PK
        date as_of_date
        varchar period_label
        numeric total_amount
        int source_document_id FK
        timestamptz published_at
    }
    spending_breakdown_lines {
        int id PK
        int breakdown_id FK
        varchar label
        numeric amount
        numeric pct
        int sort_order
    }
    pillars {
        varchar key PK
    }
    consents {
        int id PK
    }
    photos {
        int id PK
    }
    contacts {
        int id PK
    }
    users {
        int id PK
    }
```

### 4. Consent & media

```mermaid
erDiagram
    consents |o--o{ photo_consents : "one person in"
    photos |o--o{ photo_consents : "shows"
    consents |o--o{ photos : "first person (kept in step)"
    consents |o--o{ stories : "covers"
    consents |o--o{ consent_audit : "change log"
    users |o--o{ consents : "records / withdraws"
    field_entries |o--o{ photos : "taken during"
    stories |o--o{ photos : "illustrates"
    businesses |o--o{ photos : "shows"
    projects |o--o{ photos : "shows"
    users |o--o{ photos : uploads

    consents {
        int id PK
        varchar subject_name "person pictured / featured"
        boolean subject_is_minor
        varchar given_by_name
        varchar relationship "self | parent | guardian | other"
        varchar method "written_form | verbal | digital"
        varchar scope "website | social | print | all"
        timestamptz given_at
        varchar guardian_name
        timestamptz guardian_consent_at
        varchar form_file_path "signed form"
        text notes
        int recorded_by FK
        timestamptz withdrawn_at
        int withdrawn_by FK
        text withdrawal_reason
    }
    consent_audit {
        int id PK
        int consent_id FK
        varchar item_type "photo | story"
        int item_id
        varchar action "created ... deleted"
        int changed_by FK
        timestamptz changed_at
        jsonb before
        jsonb after
        text reason
    }
    photo_consents {
        int id PK
        int photo_id FK
        int consent_id FK
        int created_by FK
        timestamptz created_at
    }
    photos {
        int id PK
        varchar file_path
        varchar original_filename
        varchar mime_type
        int size_bytes
        text caption
        text alt_text
        boolean shows_people
        int consent_id FK
        int field_entry_id FK
        int story_id FK
        int business_id FK
        int project_id FK
        int uploaded_by FK
        uuid upload_id UK "resumable upload key"
        int bytes_expected
        int bytes_received
        varchar upload_status "uploading | complete | failed"
        timestamptz taken_at
    }
    users {
        int id PK
    }
    stories {
        int id PK
    }
    field_entries {
        int id PK
    }
    businesses {
        int id PK
    }
    projects {
        int id PK
    }
```

### 5. Field data & results

```mermaid
erDiagram
    projects |o--o{ field_entries : "visited in"
    businesses |o--o{ field_entries : "measured in"
    users |o--o{ field_entries : "records / reviews"
    field_entries ||--o{ field_entry_revisions : "history"
    field_entries ||--o{ entry_conflicts : "conflicts"
    pillars |o--o{ headline_results : "scoped to"
    businesses |o--o{ headline_results : "scoped to"
    headline_results ||--o{ result_sources : "built from"
    field_entries ||--o{ result_sources : "counted in"

    field_entries {
        int id PK
        uuid client_uuid UK "made on the phone"
        varchar entry_type "visit | people_served | business_metrics"
        int project_id FK
        int business_id FK
        date period_month
        int people_served
        int employees
        numeric hours
        numeric monthly_revenue
        numeric lat
        numeric lng
        numeric gps_accuracy_m
        varchar gps_source "device | manual"
        text note
        int recorded_by FK
        timestamptz recorded_at "time on the phone"
        timestamptz received_at
        int version
        varchar status "pending_review | approved | rejected | conflict"
        int reviewed_by FK
        timestamptz reviewed_at
        text rejection_reason
    }
    field_entry_revisions {
        int id PK
        int entry_id FK
        int version
        jsonb data
        varchar source "sync | staff_edit | conflict_resolution"
        int changed_by FK
        timestamptz changed_at
    }
    entry_conflicts {
        int id PK
        int entry_id FK
        int base_version
        jsonb version_a "server copy"
        jsonb version_b "incoming copy"
        timestamptz detected_at
        int resolved_by FK
        timestamptz resolved_at
        varchar resolution "keep_a | keep_b | merge"
        jsonb merged_result
    }
    headline_results {
        int id PK
        varchar metric_key
        varchar label
        numeric value
        varchar unit
        varchar pillar_key FK "null = whole org"
        int business_id FK "null = not per-business"
        date as_of_date
        timestamptz calculated_at
        int calculated_by FK "null = automatic"
    }
    result_sources {
        int result_id PK, FK
        int field_entry_id PK, FK
    }
    projects {
        int id PK
    }
    businesses {
        int id PK
    }
    pillars {
        varchar key PK
    }
    users {
        int id PK
    }
```

---

## Table notes

Column lists below give type, whether `NULL` is allowed, and defaults. `→` marks a foreign key and its delete behavior.

### Accounts (Page 1)

#### `users`
Login accounts for **staff and admins only**. There are no public accounts: donors, partners and university teams are `contacts`, not `users`. Staff and admins are also the CRM "owners". Used by Page 1 login + MFA, CRM owner assignment, and `middleware/auth.js`. New accounts are created by an admin on the Team access page (`/admin/team`; the very first admin by `db/seeds/01_admin_user.js`), so there is no public sign-up. Accounts are never deleted, only deactivated.

| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| name | varchar(200) | no | |
| email | varchar(254) | no | **unique**, lowercased |
| password_hash | varchar(100) | no | bcrypt |
| role | varchar(20) | no | default `'viewer'`; CHECK `admin`, `editor`, `viewer` (migration 20261202000007) |
| active | boolean | no | default true. Inactive accounts can't log in |
| mfa_enabled | boolean | no | default false. Flips to true only after the first valid code. MFA is **required**: while it is false, the next login goes straight to MFA setup, and no session is created until a code passes |
| mfa_secret | text | yes | TOTP (authenticator app) secret encrypted with AES-GCM by `services/secretBox.service.js`, using `MFA_ENCRYPTION_KEY` from AWS Secrets Manager. Never stored as plain text |
| mfa_enrolled_at | timestamptz | yes | |
| must_change_password | boolean | no | default false (migration 20261202000008). True after an admin creates the account or resets its password: once signed in (password + MFA), the person is sent to `/account/password` until they choose their own |
| last_login_at | timestamptz | yes | |
| tutorial_done_at | timestamptz | yes | migration 20261203000000. When the person finished or dismissed the staff tutorial (`/staff/guide`). While null, staff pages show a "New here?" banner |
| created_at / updated_at | timestamptz | no | |

#### `mfa_recovery_codes`
One-time backup codes (about 10 per user), bcrypt-hashed.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| user_id | int | no | → users, **CASCADE**. Indexed |
| code_hash | varchar(100) | no | |
| used_at | timestamptz | yes | set when the code is used; never reused |
| created_at | timestamptz | no | |

#### `user_audit_log`
Who changed which staff account, and how (Team access, `/account/password`). Append-only. Migration 20261202000008.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| user_id | int | yes | → users (the account changed), SET NULL. Indexed |
| actor_id | int | yes | → users (who did it), SET NULL |
| action | varchar(30) | no | CHECK `created`, `role_changed`, `deactivated`, `reactivated`, `password_reset`, `mfa_reset`, `password_changed` |
| from_value / to_value | varchar(50) | yes | e.g. the old and new role. Never a password |
| created_at | timestamptz | no | indexed |

#### `user_sessions`
The express-session store (`config/session.js`). Its shape is set by `connect-pg-simple`, so don't add columns. It has no FK to users because the user lives inside the `sess` JSON.
| Column | Type | Null | Notes |
|---|---|---|---|
| sid | varchar PK | | |
| sess | json | no | `{ user, mfaPending, returnTo }` |
| expire | timestamp(6) | no | index `IDX_user_sessions_expire` |

### Reference data

#### `pillars`
The three pillars of focus. Seeded from `config/constants.js` `PILLARS`, and editable in the CMS (entity_type `pillar`).
| Column | Type | Null | Notes |
|---|---|---|---|
| key | varchar(30) PK | | `education`, `basic_needs`, `jobs`. Used in URLs (`/pillars/:slug`) and CSS classes |
| label | varchar(100) | no | "Basic Human Needs" |
| short_label | varchar(50) | no | "Basic needs" |
| icon | varchar(50) | no | icon name for `partials/icon.ejs` |
| body | text | no | card description |
| sort_order | int | no | default 0 |
| published_at, created_at, updated_at | timestamptz | | |

#### `pillar_goals`
The goals shown on each pillar page.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| pillar_key | varchar(30) | no | → pillars, **CASCADE** |
| title | varchar(200) | no | |
| description | text | yes | |
| target_value | numeric | yes | e.g. 200 |
| unit | varchar(50) | yes | e.g. "students sponsored" |
| sort_order | int | no | default 0 |

#### `public_holidays` (optional)
Lets `services/staleInquiry.job.js` skip Solomon Islands public holidays when it counts 5 business days.
| Column | Type | Null | Notes |
|---|---|---|---|
| holiday_date | date PK | | |
| name | varchar(100) | no | |

### CRM (Pages 4 → 5)

#### `contacts`
One CRM record per person or organization. A contact is created by the Page 4 inquiry form, a university application, or staff by hand. Repeat submitters are matched by email (`services/contactMatcher.service.js`).
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| first_name | varchar(100) | no | |
| last_name | varchar(100) | no | |
| email | varchar(254) | yes | **unique**, lowercased. Also a unique index on `lower(email)` so manual CRM entry can't create a case-variant duplicate |
| phone | varchar(30) | yes | |
| organization_name | varchar(200) | yes | required by the form when type ≠ individual; the form hides it for individuals and saves NULL |
| type | varchar(30) | no | CHECK `individual`, `business`, `university`, `funder`, `organization` |
| status | varchar(30) | no | default `'new'`; CHECK `new`, `contacted`, `in_conversation`, `partner` (shown as "Partner/Donor"), `closed` |
| pillar_key | varchar(30) | yes | → pillars, SET NULL |
| owner_id | int | yes | → users, SET NULL. The assigned staff member |
| newsletter_opt_in | boolean | no | default `false`. Set by the form's optional newsletter box. An unticked box on a later inquiry doesn't unsubscribe; staff handle opt-outs |
| newsletter_opt_in_at | timestamptz | yes | when they first opted in (the consent record) |
| last_contacted_at | timestamptz | yes | |
| created_at / updated_at | timestamptz | no | |

Constraints: `CHECK (email IS NOT NULL OR phone IS NOT NULL)`. Indexes: `status`, `type`, `owner_id` (the CRM list filters).

#### `inquiries`
Every Get Involved form submission, attached to a contact.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| contact_id | int | no | → contacts, **CASCADE**. Indexed |
| type | varchar(30) | no | submitter type at the time of the inquiry (same CHECK as `contacts.type`) |
| interest | varchar(30) | no | CHECK `donate`, `volunteer`, `partner`, `sponsor`, `university_project`, `other` |
| pillar_key | varchar(30) | yes | → pillars, SET NULL. Null means no preference |
| message | text | yes | up to 2,000 characters (enforced by the app) |
| submitted_at | timestamptz | no | default now(). Indexed |
| first_response_at | timestamptz | yes | set by the first staff note, status change or email after submission |
| responded_by | int | yes | → users, SET NULL |
| stale_flag | boolean | no | default false |
| stale_flagged_at | timestamptz | yes | when the job flagged it |
| stale_notified_at | timestamptz | yes | when the reminder email went out, so it isn't sent twice |

#### `contact_people`
"Additional contacts" at an organization.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| contact_id | int | no | → contacts, **CASCADE** |
| name | varchar(200) | no | |
| title | varchar(100) | yes | |
| email | varchar(254) | yes | |
| phone | varchar(30) | yes | |
| is_primary | boolean | no | default false |
| created_at | timestamptz | no | |

#### `contact_notes`
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| contact_id | int | no | → contacts, **CASCADE** |
| author_id | int | yes | → users, SET NULL |
| body | text | no | |
| created_at / updated_at | timestamptz | no | |

#### `contact_activity`
An append-only timeline for each contact: status changes, owner assignments, notes, emails sent, new inquiries and merges.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| contact_id | int | no | → contacts, **CASCADE** |
| actor_id | int | yes | → users, SET NULL. Null means the system (e.g. the form or the stale job) |
| activity_type | varchar(30) | no | CHECK `created`, `updated`, `status_changed`, `owner_assigned`, `note_added`, `email_sent`, `inquiry_received`, `merged` |
| from_value / to_value | varchar(200) | yes | e.g. `new` → `contacted` |
| details | jsonb | yes | e.g. the merged contact's id, the email subject |
| created_at | timestamptz | no | indexed with contact_id |

#### `contact_donations`
Donation and pledge amounts on donor records.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| contact_id | int | no | → contacts, **CASCADE** |
| kind | varchar(10) | no | CHECK `pledge`, `gift` |
| amount | numeric(12,2) | no | CHECK > 0 |
| currency | char(3) | no | default `'SBD'` |
| occurred_on | date | no | |
| note | text | yes | |
| recorded_by | int | yes | → users, SET NULL |
| created_at | timestamptz | no | |

### University project board (Pages 4, 5)

Teams never log in. They apply through the public form on Page 4, and everything after that happens by email, with staff recording it in the CRM (Page 5).

#### `university_problems`
Open problems posted for university student teams.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| title | varchar(200) | no | |
| slug | varchar(200) | no | **unique** |
| summary | text | no | shown on the board |
| description | text | no | shown on the detail page |
| pillar_key | varchar(30) | yes | → pillars, SET NULL |
| project_id | int | yes | → projects, SET NULL |
| skills_needed | text | yes | |
| max_funding | numeric(12,2) | yes | |
| application_deadline | date | yes | |
| status | varchar(20) | no | default `'draft'`; CHECK `draft`, `open`, `closed`, `filled`. Only `open` problems show on the public board |
| created_by | int | yes | → users, SET NULL |
| created_at / updated_at | timestamptz | no | |

#### `university_applications`
A team's application to a problem, sent from the public form. The team is identified by its CRM contact, not a login.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| problem_id | int | no | → university_problems, RESTRICT |
| contact_id | int | no | → contacts, RESTRICT. The applying team, matched or created by email with `contactMatcher` so it shows up in the CRM |
| contact_email | varchar(254) | no | lowercased. The address the form was sent from; status updates and milestone requests go here |
| university_name | varchar(200) | no | |
| team_name | varchar(200) | yes | |
| faculty_advisor_name | varchar(200) | yes | |
| faculty_advisor_email | varchar(254) | yes | |
| proposal | text | no | |
| timeline | text | yes | |
| requested_amount | numeric(12,2) | yes | |
| status | varchar(20) | no | default `'submitted'`; CHECK `submitted`, `under_review`, `approved`, `rejected`, `withdrawn`, `completed` |
| total_score | numeric(6,2) | yes | cached weighted total from `application_scores`, so the list can sort by it |
| approved_amount | numeric(12,2) | yes | |
| approved_by | int | yes | → users, SET NULL (admin only) |
| approved_at | timestamptz | yes | |
| decision_note | text | yes | |
| submitted_at / updated_at | timestamptz | no | |

Unique: `(problem_id, contact_id)`, so a team applies once per problem.

#### `application_team_members`
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| application_id | int | no | → university_applications, **CASCADE** |
| name | varchar(200) | no | |
| email | varchar(254) | yes | |
| role | varchar(100) | yes | e.g. "Team lead" |
| major | varchar(100) | yes | |

#### `rubric_criteria`
Managed by admins (`/admin/crm/rubric`). Deactivate a criterion instead of deleting it, because existing scores point at it.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| name | varchar(100) | no | |
| description | text | yes | |
| weight | numeric(5,2) | no | default 1 |
| max_points | int | no | default 5 |
| sort_order | int | no | default 0 |
| active | boolean | no | default true |

#### `application_scores`
One row per application × criterion × scorer.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| application_id | int | no | → university_applications, **CASCADE** |
| criterion_id | int | no | → rubric_criteria, **RESTRICT** |
| scorer_id | int | yes | → users, SET NULL |
| points | numeric(5,2) | no | 0 to `max_points` (checked by the app) |
| comment | text | yes | |
| scored_at | timestamptz | no | |

Unique: `(application_id, criterion_id, scorer_id)`.

#### `milestones`
Set when an admin approves an application. Funding is released one milestone at a time.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| application_id | int | no | → university_applications, **CASCADE** |
| title | varchar(200) | no | |
| description | text | yes | |
| due_date | date | yes | |
| funding_amount | numeric(12,2) | no | default 0 |
| sort_order | int | no | |
| status | varchar(20) | no | default `'pending'`; CHECK `pending`, `report_submitted`, `accepted`, `needs_changes`, `funded` |
| reviewed_by / reviewed_at / review_note | | yes | the staff review of the latest report |
| funding_released_at | timestamptz | yes | |
| funding_released_by | int | yes | → users, SET NULL (admin only) |

#### `progress_reports`
The team emails its report, and a staff member enters it in the CRM. A milestone can have several if staff ask for changes.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| milestone_id | int | no | → milestones, **CASCADE** |
| recorded_by | int | yes | → users, SET NULL. The staff member who entered it |
| received_at | timestamptz | yes | when the team's email arrived |
| body | text | no | |
| attachment_path | varchar(500) | yes | file from the team's email, uploaded by staff |
| status | varchar(20) | no | default `'submitted'`; CHECK `submitted`, `accepted`, `needs_changes` |
| reviewed_by / reviewed_at / review_note | | yes | |
| submitted_at | timestamptz | no | |

### Site content (Pages 2, 3, edited on Page 6)

**How CMS editing works (hybrid model).** Each table in this section holds the **live, published** values that public pages query, plus `published_at`. Edits never touch the live row directly:

1. A save writes a new `content_versions` row (JSON of the whole record) under the record's `content_items` row. A new record also creates its live row with `published_at = NULL`, so it stays hidden but photos and consent can attach to it.
2. "Submit for review" sets `content_items.status = 'ready'`.
3. "Publish" (editors and admins) checks consent on attached photos and stories, copies the version's JSON into the live row, sets `published_at`, and points `published_version_id` at that version.
4. "Restore" creates a new version copied from an old one (`restored_from_version_id`), so history is never rewritten.

Public queries always filter `published_at IS NOT NULL`.

#### `organization_info`
A single row (`CHECK (id = 1)`) holding the home page "about" content.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | int PK | | always 1 |
| mission | text | no | |
| history | text | yes | |
| legal_status | varchar(200) | yes | e.g. "Registered charitable trust" |
| registration_number | varchar(100) | yes | |
| founded_year | int | yes | |
| address, email, phone | | yes | footer contact details |
| published_at / updated_at | timestamptz | | |

#### `board_members`
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| name | varchar(200) | no | |
| role_title | varchar(100) | no | e.g. "Chair" |
| bio | text | yes | |
| photo_id | int | yes | → photos, SET NULL |
| sort_order | int | no | default 0 |
| active | boolean | no | default true |
| published_at, created_at, updated_at | timestamptz | | |

#### `partners`
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| name | varchar(200) | no | |
| description | text | yes | |
| website_url | varchar(500) | yes | |
| logo_photo_id | int | yes | → photos, SET NULL |
| contact_id | int | yes | → contacts, SET NULL. Links the public partner to its CRM record |
| sort_order | int | no | default 0 |
| active | boolean | no | default true |
| published_at, created_at, updated_at | timestamptz | | |

#### `projects`
SRCA projects under each pillar. These are the pins on the impact map and the options in the field app's dropdown.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| pillar_key | varchar(30) | no | → pillars, RESTRICT |
| name | varchar(200) | no | |
| slug | varchar(200) | no | **unique** |
| province | varchar(50) | no | CHECK on the Solomon Islands provinces (Central, Choiseul, Guadalcanal, Isabel, Makira-Ulawa, Malaita, Rennell and Bellona, Temotu, Western) plus Honiara |
| summary | text | no | |
| lat / lng | numeric(9,6) | yes | map pin |
| status | varchar(20) | no | default `'active'`; CHECK `active`, `completed` |
| start_date / end_date | date | yes | |
| published_at, created_at, updated_at | timestamptz | | |

#### `businesses`
SRCA business profiles (Page 3). Employee, hours and revenue figures shown publicly come from approved `field_entries` through `headline_results`. They are not typed in here.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| pillar_key | varchar(30) | yes | → pillars, SET NULL |
| project_id | int | yes | → projects, SET NULL. The project it grew out of |
| name | varchar(200) | no | |
| slug | varchar(200) | no | **unique** |
| province | varchar(50) | no | same CHECK as projects |
| summary | text | no | |
| start_date | date | no | shown as "Started March 2022" |
| self_sustain_target | numeric(12,2) | yes | monthly revenue at which the business covers its own costs. Progress % = latest approved monthly revenue ÷ this target |
| lat / lng | numeric(9,6) | yes | map pin |
| active | boolean | no | default true |
| published_at, created_at, updated_at | timestamptz | | |

#### `stories`
Success stories. Shown publicly only when published **and** their consent is valid.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| title | varchar(200) | no | |
| slug | varchar(200) | no | **unique** |
| body | text | no | |
| pillar_key | varchar(30) | yes | → pillars, SET NULL |
| project_id | int | yes | → projects, SET NULL |
| person_name | varchar(200) | yes | |
| consent_id | int | yes | → consents, SET NULL |
| published_at, created_at, updated_at | timestamptz | | |

### CMS versioning (Page 6, `services/versioning.service.js`)

#### `content_items`
One row per editable thing. For records in the live tables above, `(entity_type, entity_id)` points at the row. For free-standing page copy that has no table (home hero text, the "needs" cards on Get Involved), `entity_id` is null and `slug` names the block, and public pages read the published version's JSON directly.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| entity_type | varchar(30) | no | CHECK `page`, `organization_info`, `pillar`, `project`, `business`, `story`, `partner`, `board_member`, `document`, `result_text` |
| entity_id | int | yes | id in the matching table. This is a polymorphic link with **no database FK**, so `versioning.service.js` must check that the row exists |
| slug | varchar(100) | yes | **unique**. Pages only, e.g. `home.hero`, `involved.needs` |
| status | varchar(20) | no | default `'draft'`; CHECK `draft`, `ready`, `published` |
| current_version_id | int | yes | → content_versions. The latest saved version |
| published_version_id | int | yes | → content_versions. The version that is live |
| created_by | int | yes | → users, SET NULL |
| created_at / updated_at | timestamptz | no | |

Unique: `(entity_type, entity_id)`. CHECK: `entity_type = 'page'` requires `slug`; any other type requires `entity_id`.

#### `content_versions`
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| content_item_id | int | no | → content_items, **CASCADE** |
| version_number | int | no | 1, 2, 3 … per item |
| body | jsonb | no | the full record as edited |
| author_id | int | yes | → users, SET NULL |
| created_at | timestamptz | no | |
| published_at | timestamptz | yes | set if this version was ever published |
| published_by | int | yes | → users, SET NULL |
| restored_from_version_id | int | yes | → content_versions |
| discarded_at | timestamptz | yes | set when "Discard changes" dropped this unpublished draft; the item went back to its live version. The row is kept |
| discarded_by | int | yes | → users, SET NULL |

Unique: `(content_item_id, version_number)`.

### Accountability (Page 3)

#### `documents`
Annual reports, governance documents and financial statements, downloadable from `/transparency/documents/:id` (published rows only). Staff add and edit them in Site content → Documents (Page 6) with the same draft/publish history as business profiles (content_items entity_type `document`); each version body names its own PDF, so restoring a version brings its file back. No page shows `financial` yet.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| title | varchar(200) | no | |
| type | varchar(20) | no | CHECK `annual_report`, `governance`, `financial` |
| year | int | yes | required for annual reports |
| description | text | yes | |
| file_path | varchar(500) | no | storage key `documents/<uuid>.pdf` (S3 in production, see "Uploaded files"). PDFs are checked by their bytes, never overwritten or deleted |
| mime_type | varchar(100) | no | `application/pdf` |
| size_bytes | int | no | |
| uploaded_by | int | yes | → users, SET NULL |
| sort_order | int | no | default 0 |
| published_at, created_at, updated_at | timestamptz | | |

#### `spending_breakdowns`
One row per reporting period of "where the money goes". Past periods are kept.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| as_of_date | date | no | "as of June 30, 2026" |
| period_label | varchar(100) | yes | e.g. "FY 2025–26" |
| total_amount | numeric(14,2) | yes | |
| source_document_id | int | yes | → documents, SET NULL. The audited statement |
| published_at, created_at | timestamptz | | |

#### `spending_breakdown_lines`
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| breakdown_id | int | no | → spending_breakdowns, **CASCADE** |
| label | varchar(100) | no | "Programs and projects" |
| amount | numeric(14,2) | yes | |
| pct | numeric(5,2) | no | 0–100 |
| sort_order | int | no | |

### Consent & media (Page 7)

#### `consents`
Who gave consent, when, how, and for what. One consent can cover a story and its photos. Withdrawing it hides everything linked to it right away.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| subject_name | varchar(200) | no | the person featured |
| subject_is_minor | boolean | no | default false |
| given_by_name | varchar(200) | no | |
| relationship | varchar(20) | no | CHECK `self`, `parent`, `guardian`, `other` |
| method | varchar(20) | no | CHECK `written_form`, `verbal`, `digital` |
| scope | varchar(20) | no | CHECK `website`, `social`, `print`, `all` |
| given_at | timestamptz | no | |
| guardian_name | varchar(200) | yes | required for a minor to be public |
| guardian_consent_at | timestamptz | yes | required for a minor to be public |
| form_file_path | varchar(500) | yes | signed form upload |
| notes | text | yes | |
| recorded_by | int | yes | → users, SET NULL |
| withdrawn_at | timestamptz | yes | non-null = withdrawn |
| withdrawn_by | int | yes | → users, SET NULL |
| withdrawal_reason | text | yes | |
| created_at / updated_at | timestamptz | no | |

#### `consent_audit`
An append-only log of every consent change. `consent_id` is SET NULL on delete, and `item_type`/`item_id` are copied in, so the log survives an admin deleting the consent.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| consent_id | int | yes | → consents, SET NULL |
| item_type | varchar(10) | yes | `photo`, `story` |
| item_id | int | yes | |
| action | varchar(20) | no | CHECK `created`, `updated`, `withdrawn`, `reinstated`, `deleted` |
| changed_by | int | yes | → users, SET NULL |
| changed_at | timestamptz | no | |
| before / after | jsonb | yes | snapshots of the consent row |
| reason | text | yes | |

#### `photos`
Photos from CMS uploads and the field app. Each photo can belong to one field entry, story, business or project. Photos staff put on a page (Home, About; Page 6) are stored under `site/` and linked from the page's content version body (`{ photo_id, alt }`, config/contentSections.js image fields), not by a column. Every stored photo is a cleaned copy (services/image.service.js): metadata such as GPS location removed, resized, and page photos cropped to their place's fixed shape. Board portraits and partner logos are referenced the other way (`board_members.photo_id`, `partners.logo_photo_id`).
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| file_path | varchar(500) | no | storage key, e.g. `field/2026/12/<uuid>.jpg`, `projects/3/<uuid>.jpg`, `site/<uuid>.jpg` |
| original_filename | varchar(255) | yes | |
| mime_type | varchar(100) | no | |
| size_bytes | int | yes | known once the upload completes |
| caption | text | yes | |
| alt_text | text | yes | accessibility |
| shows_people | boolean | no | default true. False for logos and buildings, which need no consent |
| consent_id | int | yes | → consents, SET NULL. Kept in step with `photo_consents` (the first person linked, null when none) for code that still reads it; `photo_consents` is the source of truth |
| field_entry_id | int | yes | → field_entries, SET NULL |
| story_id | int | yes | → stories, SET NULL |
| business_id | int | yes | → businesses, SET NULL |
| project_id | int | yes | → projects, SET NULL |
| uploaded_by | int | yes | → users, SET NULL |
| upload_id | uuid | no | **unique**. The key for resumable uploads (`HEAD /api/sync/photos/:uploadId`) |
| bytes_expected | int | yes | |
| bytes_received | int | no | default 0. Where a resumed upload continues from |
| upload_status | varchar(20) | no | default `'uploading'`; CHECK `uploading`, `complete`, `failed` |
| taken_at | timestamptz | yes | |
| created_at | timestamptz | no | |

#### `photo_consents`
One row per person in a photo: a photo of several people has one consent per person. A consent can cover several photos of the same person. Added in `20261205000001_photo_consents.js`, which copied in every existing `photos.consent_id`.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| photo_id | int | no | → photos, CASCADE |
| consent_id | int | no | → consents, CASCADE. Indexed |
| created_by | int | yes | → users, SET NULL. Who linked the person to the photo |
| created_at | timestamptz | no | default now() |
| | | | **unique** (photo_id, consent_id) |

### Field data & results (Pages 8 → 9 → 10)

#### `field_entries`
Records sent from the offline field app. Only `approved` entries feed results, pillar pages and the map.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| client_uuid | uuid | no | **unique**. Created on the phone, so resending the same entry is harmless |
| entry_type | varchar(20) | no | CHECK `visit`, `people_served`, `business_metrics` |
| project_id | int | yes | → projects, RESTRICT |
| business_id | int | yes | → businesses, RESTRICT |
| period_month | date | yes | the month the metrics cover (first of the month). Used for business metrics |
| people_served | int | yes | CHECK ≥ 0 |
| employees | int | yes | CHECK ≥ 0 |
| hours | numeric(8,2) | yes | |
| monthly_revenue | numeric(12,2) | yes | |
| lat / lng | numeric(9,6) | yes | |
| gps_accuracy_m | numeric(8,2) | yes | |
| gps_source | varchar(10) | yes | CHECK `device`, `manual` |
| note | text | yes | |
| recorded_by | int | yes | → users, SET NULL |
| recorded_at | timestamptz | no | the time on the phone |
| received_at | timestamptz | no | default now() |
| version | int | no | default 1. Goes up on every accepted change and is used to detect conflicts |
| status | varchar(20) | no | default `'pending_review'`; CHECK `pending_review`, `approved`, `rejected`, `conflict` |
| reviewed_by | int | yes | → users, SET NULL |
| reviewed_at | timestamptz | yes | |
| rejection_reason | text | yes | |
| updated_at | timestamptz | no | |

Constraints: `CHECK (project_id IS NOT NULL OR business_id IS NOT NULL)`; `CHECK (entry_type <> 'business_metrics' OR business_id IS NOT NULL)`. Indexes: `status`, `(business_id, period_month)`, `project_id`.

#### `field_entry_revisions`
A copy of each prior version of an entry: superseded synced edits, staff corrections, and losing conflict versions. Nothing is deleted.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| entry_id | int | no | → field_entries, **CASCADE** |
| version | int | no | |
| data | jsonb | no | snapshot of the entry |
| source | varchar(30) | no | CHECK `sync`, `staff_edit`, `conflict_resolution` |
| changed_by | int | yes | → users, SET NULL |
| changed_at | timestamptz | no | |

#### `entry_conflicts`
Created when an incoming edit's base version doesn't match the server version. Both copies are kept and the entry's status becomes `conflict`.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| entry_id | int | no | → field_entries, **CASCADE** |
| base_version | int | no | the version the phone started from |
| version_a | jsonb | no | the server's copy, in the shape of `snapshot()` in `services/conflict.service.js` (the report fields only), so the review queue can compare it |
| version_b | jsonb | no | the incoming copy, same shape |
| detected_at | timestamptz | no | |
| resolved_by | int | yes | → users, SET NULL |
| resolved_at | timestamptz | yes | null = still open (shown in the review queue) |
| resolution | varchar(10) | yes | CHECK `keep_a`, `keep_b`, `merge` |
| merged_result | jsonb | yes | the final values |

#### `headline_results`
Calculated numbers (people served, businesses supported, jobs created, revenue generated…), recalculated by `services/resultsCalculator.service.js` from approved entries only.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| metric_key | varchar(50) | no | e.g. `people_served`, `jobs_created`, `revenue_generated`, `businesses_supported` |
| label | varchar(100) | no | |
| value | numeric(14,2) | no | |
| unit | varchar(30) | yes | e.g. `people`, `SBD` |
| pillar_key | varchar(30) | yes | → pillars, CASCADE. Null = organization-wide |
| business_id | int | yes | → businesses, CASCADE. Set for Page 3 per-business metrics (employees, latest revenue, self-sustaining %) |
| as_of_date | date | no | date of the latest approved entry included |
| calculated_at | timestamptz | no | |
| calculated_by | int | yes | → users, SET NULL. Null = automatic recalculation |

Unique: one row per `(metric_key, pillar_key, business_id)`. Because the last two can be null, use `UNIQUE NULLS NOT DISTINCT` on Postgres 15+, or otherwise a unique index on `(metric_key, COALESCE(pillar_key, ''), COALESCE(business_id, 0))`. The public description text for each metric is CMS content (`content_items.entity_type = 'result_text'`).

#### `result_sources`
Which approved entries make up each number. Powers the Page 10 drill-down.
| Column | Type | Null | Notes |
|---|---|---|---|
| result_id | int | PK | → headline_results, **CASCADE** |
| field_entry_id | int | PK | → field_entries, **CASCADE** |

### AI assist (migration 20261203000001, `services/ai.service.js`)
Suggestions and drafts only: staff accept, change or send every one. Staff start triage from the CRM board ("Triage N new contacts": every inquiry from a New contact with no `done` row); it doesn't run when the form is submitted. With no `ANTHROPIC_API_KEY`, triage doesn't run and drafts start from templates (`source = 'template'`).

#### `inquiry_triage`
One row per inquiry: what the AI suggested, and what staff decided when they reviewed it. A re-run replaces the suggestions and clears the review.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| inquiry_id | int | no | **unique** → inquiries, **CASCADE** |
| status | varchar(10) | no | CHECK `done`, `failed` |
| error | text | yes | plain message when `failed` |
| suggested_type / suggested_pillar | varchar(30) | yes | a `CONTACT_TYPES` value / a pillar key (null = no clear pillar) |
| likely_value | varchar(10) | yes | CHECK `low`, `medium`, `high` (`LIKELY_VALUES`) |
| is_spam / spam_reason | boolean / text | yes | |
| suggested_owner_id | int | yes | → users, SET NULL |
| rationale | text | yes | two or three sentences for staff |
| model | varchar(60) | yes | the model that answered |
| created_at | timestamptz | no | |
| decided_type / decided_pillar / decided_value / decided_owner_id / decided_spam | | yes | what staff chose (same lists; owner → users SET NULL) |
| decided_by / decided_at | int / timestamptz | yes | → users, SET NULL. Null = not reviewed yet |

#### `triage_decisions`
The override log: one row per field (`type`, `pillar`, `value`, `owner`, `spam`) per review. Survives a deleted inquiry.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| inquiry_id | int | yes | → inquiries, SET NULL |
| contact_id | int | yes | → contacts, SET NULL |
| field | varchar(10) | no | CHECK `type`, `pillar`, `value`, `owner`, `spam` |
| ai_value / final_value | varchar(100) | yes | as text |
| overridden | boolean | no | true when staff chose something other than the AI's value |
| decided_by | int | yes | → users, SET NULL |
| decided_at | timestamptz | no | |

#### `reply_drafts`
First replies to inquiries. The draft text is kept as written, and what staff actually sent is stored beside it.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| contact_id | int | no | → contacts, **CASCADE** |
| inquiry_id | int | yes | → inquiries, SET NULL |
| source | varchar(10) | no | CHECK `ai`, `template` |
| model | varchar(60) | yes | |
| draft_subject / draft_body | varchar(200) / text | no | as drafted |
| created_by / created_at | | | → users, SET NULL |
| sent_to / sent_subject / sent_body | | yes | what went out (email, Reply-To: the sender) |
| sent_by / sent_at | | yes | → users, SET NULL. Sending marks the inquiry responded |
| discarded_at | timestamptz | yes | |

#### `newsletter_drafts`
Donor updates for a period. The body refers to figures as `{{F1}}` and stories as `{{S1}}`; the page fills in values and links each figure to its source reports, so no figure is typed by the AI.
| Column | Type | Null | Notes |
|---|---|---|---|
| id | serial PK | | |
| period_start / period_end | date | no | CHECK `period_end >= period_start` |
| title | varchar(200) | no | |
| body | text | no | with placeholders |
| facts | jsonb | no | `[{ id, label, value, unit, display, entry_ids }]` from approved field entries recorded in the period |
| stories | jsonb | no | `[{ id, story_id, title, slug, person_name, text }]`: stories published in the period with valid consent |
| source | varchar(10) | no | CHECK `ai`, `template` |
| model | varchar(60) | yes | |
| created_by / updated_by | int | yes | → users, SET NULL |
| created_at / updated_at | timestamptz | no | |

---

## Rules enforced in queries, not in the schema

- **Publicly visible content:** `published_at IS NOT NULL`.
- **Publicly visible photo or story:** published, and either `shows_people = false` (photos only), or it has a usable consent: `withdrawn_at IS NULL`, `scope` of `website` or `all`, and (`subject_is_minor = false` OR `relationship` is `parent`/`guardian` OR both `guardian_name` and `guardian_consent_at` set). A photo needs at least one consent in `photo_consents` and **every** one of them must be usable (one per person shown); a story has the single `stories.consent_id`. Built as `whereUsableOnWebsite()` (query filter) and `statusOf()` (staff pages) in `models/consent.model.js`; use the filter on Pages 2 and 3.
- **Publishing (Page 6):** blocked if any attached photo or story fails the consent rule above.
- **Approving a field entry (Page 9):** blocked if any of its photos with `shows_people` lack valid consent. Approval triggers a recalculation.
- **Results:** only `field_entries.status = 'approved'`. `as_of_date` = latest `recorded_at` among the contributing entries.
- **Stale inquiry:** `first_response_at IS NULL` and 5 business days (skipping weekends and `public_holidays`) since `submitted_at` → set `stale_flag` and `stale_flagged_at`, email once, then set `stale_notified_at`.
- **Contact matching:** lowercase and trim the email, then find or create the contact. Without an email, always create a new contact.
- **Who can log in:** `users.active = true` and the password and MFA code both pass. Only `staff` and `admin` exist (CHECK), so a public account can't be created even by mistake.
- **Role-limited actions** (delete, CSV export, publish, approve, release funding, rubric) are enforced by `middleware/auth.js`, not the database.

## Not stored in the database

- **Rate limits:** express-rate-limit's in-memory store. Each AWS instance counts separately, so a shared store would be needed if that becomes a problem.
- **Unsynced field entries:** stay in the phone's IndexedDB (`public/js/field/offline-db.js`) until they reach `/api/sync`.
- **Uploaded files** live outside the database, in the private S3 bucket named by `PHOTO_BUCKET` (services/storage.service.js), so they survive deploys and are shared by every server. `file_path` columns hold the S3 key (e.g. `field/2026/12/<uuid>.jpg`). Without `PHOTO_BUCKET` (a laptop) the same keys are files under `uploads/`. Photos are never stored as uploaded: services/image.service.js strips metadata (EXIF, GPS) and resizes them first; uploads only touch the server's disk as temp files in `uploads/tmp/`, deleted straight after.

---

## AWS database brief (paste into Claude)

**The production database already exists. Don't create a new one.** It is Amazon RDS for PostgreSQL 17 in Sydney (`ap-southeast-2`). PR #10 connected it, the Elastic Beanstalk environment `srca-prod` uses it, and every deploy since then has run the migrations on it, so it holds the live tables and data.

Hand the block below to a Claude session that has access to the SRCA AWS account. It **checks** that database against what this app needs and **changes only what differs, after you approve**. It never creates a second database, replaces this one, or touches the tables (the app's migrations own the tables).

**Why these choices, in short:**

- **RDS for PostgreSQL, not Aurora.** The app is small. RDS costs a few dollars a month, while Aurora costs more even when the site is idle, and the code is identical either way.
- **MFA lives in the app, not Cognito.** Staff use an authenticator app (Google Authenticator, Authy). The app checks the code, and the secret is stored encrypted in `users.mfa_secret`. The encryption key sits in AWS Secrets Manager. This keeps logins, roles and sessions in one place (this database), and there's no extra AWS service to pay for or configure.
- **No public logins.** Only staff and admins have accounts, so there is no sign-up flow and the `users` table stays tiny.

````text
Audit and, where I approve, adjust the EXISTING production database for the SRCA web app.
Region ap-southeast-2 (Sydney). The database already exists and holds live data: do NOT create a new
database, replace this one, or restore anything over it.

CONTEXT
- The app is a Node.js/Express site on Elastic Beanstalk: application "srca", environment "srca-prod"
  (Application Load Balancer, 1-2 EC2 instances, Node.js 22 on Amazon Linux 2023). It deploys from
  GitHub Actions on every push to main.
- Its database is Amazon RDS for PostgreSQL 17. The app connects as the database user "srca_app", reads
  DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME from its environment, and in production ALWAYS uses TLS,
  verifying the server certificate against Amazon's RDS global CA bundle.
- Every deploy runs `npx knex migrate:latest --env production` on one instance (leader_only), logged in as
  "srca_migrator" (db/scripts/migrate-as-migrator.sh), which owns every table. "srca_app" can only
  SELECT/INSERT/UPDATE/DELETE rows, so app code must never create or alter tables. Migrations own the schema. Do NOT run SQL, create or alter tables, or create database users yourself.
- Only SRCA staff and admins log in (password + authenticator-app MFA checked by the app). Do NOT set up
  Cognito. Sessions are stored in the database too (table user_sessions).

1. FIND (read only)
   - The RDS instance that srca-prod's DB_HOST points to (look in the Beanstalk environment properties and
     environment secrets), plus its parameter group, option group, subnet group and security groups.
   - The Secrets Manager secret(s) srca-prod reads, and the Beanstalk instance profile role.
   If you can't find exactly one matching instance, STOP and tell me. Don't create anything.

2. SAFETY FIRST
   Before changing anything, take a manual snapshot named srca-pre-audit-YYYYMMDD and wait until it's available.

3. CHECK AND REPORT: show me a table of current value vs target for each item, and propose changes:
   - Publicly accessible = No, and the subnet group uses private subnets in at least 2 AZs.
   - Security group: inbound TCP 5432 ONLY from srca-prod's instance security group. No 0.0.0.0/0, no
     other sources.
   - Parameter group: rds.force_ssl = 1. (It's a custom group for the postgres17 family; if the instance
     uses the default group, propose a custom one. Switching groups needs a reboot, so see step 5.)
   - Automated backups: at least 7 days. Deletion protection: on. Copy tags to snapshots: on.
   - Auto minor version upgrade: on. Storage autoscaling: on (max about 100 GB).
   - Performance Insights: free tier (7 days) is fine. Multi-AZ: optional; report the extra cost only.
   - Encryption at rest: report whether it is on. If it is OFF, do NOT try to fix it. It can't be turned
     on in place (it needs an encrypted snapshot copy, a restore and an endpoint switch), so it needs
     its own plan and my explicit approval.

4. SECRETS: what srca-prod must receive (as Beanstalk environment secrets from Secrets Manager, namespace
   aws:elasticbeanstalk:application:environmentsecrets, or as they are wired today if that already works):
   - DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME: already working (deploys connect). Report only.
   - SESSION_SECRET: 96 random hex characters. Add it if missing.
   - MFA_ENCRYPTION_KEY: exactly 64 random hex characters. Add it if missing. If it already exists, NEVER
     change or regenerate it, because every staff member's MFA would stop working.
   - ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD: ask me for the values; don't invent them.
   - NODE_ENV=production as a plain environment property.
   - The instance profile may call secretsmanager:GetSecretValue on these secrets only.

5. APPLY: only the changes I approve.
   - Settings that don't restart the database (backups, deletion protection, security group rules, storage
     autoscaling, new secrets): apply immediately.
   - Anything that needs a reboot or brief outage (changing the parameter group, Multi-AZ, instance class):
     tell me first, and schedule it for the maintenance window unless I say "now".
   - Adding secrets to Beanstalk restarts the app servers; tell me before doing it.

6. TABLES: verify only.
   After the next successful deploy, check the deploy output or Beanstalk events / CloudWatch logs and confirm
   that migration 20261202000000_align_accounts_and_crm_with_erd.js ran. If it stopped with "account(s)
   still have role 'user'", tell me; don't fix the data yourself.

7. FIRST ADMIN: nothing to run by hand. Every deploy runs the admin seed (02_seed_admin in
   .ebextensions/01-migrate.config). It creates the account from ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD
   when they are set, and does nothing if they aren't or the email already exists. After the first admin
   has signed in: remove the ADMIN_PASSWORD property FIRST, then delete its secret (deleting a secret that
   a property still points to makes every deploy fail).

8. REPORT: what you changed, what you left for me to decide, the snapshot name, and the monthly cost.

NEVER: delete, rename, replace or stop the instance; restore a snapshot over it; change the master or
srca_app password without updating the secret the app reads in the same step; change DB_NAME or the app
user; make the database publicly accessible; create a second database.
````

---

## Appendix: where current code must change to match this ERD

**Done (2026-12-02):**

- **The tables match this design.** The first two migrations already ran in production, so they stay as they are, and `20261202000000_align_accounts_and_crm_with_erd.js` updates the live tables:
  - creates and seeds `pillars`
  - renames `pillar` to `pillar_key` with FKs
  - adds the CHECKs (built from `config/constants.js`), the indexes and the `lower(email)` index
  - adds the new `contacts`/`inquiries` columns
  - limits `users.role` to `staff | admin` (later replaced by `admin | editor | viewer` in `20261202000007_three_staff_roles_and_crm_activity.js`)
  
  `controllers/involved.controller.js` and `services/contactMatcher.service.js` write `pillar_key`.
- **The `type=donor` comment is gone** from `routes/involved.routes.js`, and so are the empty donor/university/business/inquiry stub views.
- **The public `user` role and `/my-applications` are removed from code and comments.** Login is documented as staff/admin only, with MFA required.

**Production database:** RDS for PostgreSQL 17 in Sydney, live since PR #10. Change the schema only by adding migrations, and change AWS settings only through the [AWS database brief](#aws-database-brief-paste-into-claude).

**Still to do:**

1. **Model header comments** that differ from this design:
   - `photo.model.js`: `subject_is_minor` moves to `consents`
   - `document.model.js`: `spending_breakdown` splits into `spending_breakdowns` + `spending_breakdown_lines`
   - `fieldEntry.model.js`: adds `field_entry_revisions`
   - `pillar.model.js`: pillars keyed by `key`
2. **Sample data to replace with queries.** Field names already match the columns, so only the controllers change:
   - From the info controller:
     - `SAMPLE_BUSINESSES` → `businesses` + `headline_results`
     - `SPENDING` → `spending_breakdowns`
     - `SAMPLE_REPORTS` and `SAMPLE_GOVERNANCE_DOCS` → `documents`
   - `NEEDS` (involved controller) → `content_items` page `involved.needs`
   - `PILLARS` → `pillars`. The table is already seeded from it.
   - `CONTACT_TYPES`, `CONTACT_STATUSES` and `INTERESTS` stay in `config/constants.js`, because the CHECK constraints are built from them.
3. **University application form (Page 4):** no login. Match or create the contact with `contactMatcher`, then save `contact_id` + `contact_email`.
4. **Once a migration has run in production, never edit it again.** Every later change to the schema goes in a new migration file.
