-- =============================================================================
-- SRCA (Solomon Rise & Care Association) database schema
-- =============================================================================
-- Recreates the structure of the production database (Amazon RDS for
-- PostgreSQL 17): 44 tables with their columns, primary keys, foreign keys,
-- unique and CHECK constraints, indexes and id sequences, plus the 3 rows of
-- reference data in `pillars` that the app needs. It holds no other data.
--
-- How it was made: production's tables are created only by the Knex migrations
-- in db/migrations/ (all 16 run on every deploy). This file is those
-- migrations applied to an empty database, exported with
--   pg_dump --schema-only --no-owner --no-privileges
-- Production-only database logins and their permissions are left out, so it
-- runs on any PostgreSQL server.
--
-- Requires PostgreSQL 15 or newer (headline_results uses UNIQUE NULLS NOT DISTINCT).
--
-- To run it:
--   createdb srca
--   psql -v ON_ERROR_STOP=1 -d srca -f schema.sql
-- (Or open it in pgAdmin's Query Tool on an empty database and run it all.)
-- Everything runs in one transaction: if any statement fails, nothing is created.
-- =============================================================================

BEGIN;

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: application_scores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.application_scores (
    id integer NOT NULL,
    application_id integer NOT NULL,
    criterion_id integer NOT NULL,
    scorer_id integer,
    points numeric(5,2) NOT NULL,
    comment text,
    scored_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: application_scores_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.application_scores_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: application_scores_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.application_scores_id_seq OWNED BY public.application_scores.id;


--
-- Name: application_team_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.application_team_members (
    id integer NOT NULL,
    application_id integer NOT NULL,
    name character varying(200) NOT NULL,
    email character varying(254),
    role character varying(100),
    major character varying(100)
);


--
-- Name: application_team_members_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.application_team_members_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: application_team_members_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.application_team_members_id_seq OWNED BY public.application_team_members.id;


--
-- Name: board_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.board_members (
    id integer NOT NULL,
    name character varying(200) NOT NULL,
    role_title character varying(100) NOT NULL,
    bio text,
    photo_id integer,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: board_members_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.board_members_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: board_members_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.board_members_id_seq OWNED BY public.board_members.id;


--
-- Name: businesses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.businesses (
    id integer NOT NULL,
    pillar_key character varying(30),
    project_id integer,
    name character varying(200) NOT NULL,
    slug character varying(200) NOT NULL,
    province character varying(50) NOT NULL,
    summary text NOT NULL,
    start_date date NOT NULL,
    self_sustain_target numeric(12,2),
    lat numeric(9,6),
    lng numeric(9,6),
    active boolean DEFAULT true NOT NULL,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT businesses_province_check CHECK (((province)::text = ANY ((ARRAY['Central'::character varying, 'Choiseul'::character varying, 'Guadalcanal'::character varying, 'Isabel'::character varying, 'Makira-Ulawa'::character varying, 'Malaita'::character varying, 'Rennell and Bellona'::character varying, 'Temotu'::character varying, 'Western'::character varying, 'Honiara'::character varying])::text[])))
);


--
-- Name: businesses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.businesses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: businesses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.businesses_id_seq OWNED BY public.businesses.id;


--
-- Name: consent_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consent_audit (
    id integer NOT NULL,
    consent_id integer,
    item_type character varying(10),
    item_id integer,
    action character varying(20) NOT NULL,
    changed_by integer,
    changed_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    before jsonb,
    after jsonb,
    reason text,
    CONSTRAINT consent_audit_action_check CHECK (((action)::text = ANY ((ARRAY['created'::character varying, 'updated'::character varying, 'withdrawn'::character varying, 'reinstated'::character varying, 'deleted'::character varying])::text[]))),
    CONSTRAINT consent_audit_item_type_check CHECK (((item_type)::text = ANY ((ARRAY['photo'::character varying, 'story'::character varying])::text[])))
);


--
-- Name: consent_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.consent_audit_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: consent_audit_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.consent_audit_id_seq OWNED BY public.consent_audit.id;


--
-- Name: consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consents (
    id integer NOT NULL,
    subject_name character varying(200) NOT NULL,
    subject_is_minor boolean DEFAULT false NOT NULL,
    given_by_name character varying(200) NOT NULL,
    relationship character varying(20) NOT NULL,
    method character varying(20) NOT NULL,
    scope character varying(20) NOT NULL,
    given_at timestamp with time zone NOT NULL,
    guardian_name character varying(200),
    guardian_consent_at timestamp with time zone,
    form_file_path character varying(500),
    notes text,
    recorded_by integer,
    withdrawn_at timestamp with time zone,
    withdrawn_by integer,
    withdrawal_reason text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT consents_method_check CHECK (((method)::text = ANY ((ARRAY['written_form'::character varying, 'verbal'::character varying, 'digital'::character varying])::text[]))),
    CONSTRAINT consents_relationship_check CHECK (((relationship)::text = ANY ((ARRAY['self'::character varying, 'parent'::character varying, 'guardian'::character varying, 'other'::character varying])::text[]))),
    CONSTRAINT consents_scope_check CHECK (((scope)::text = ANY ((ARRAY['website'::character varying, 'social'::character varying, 'print'::character varying, 'all'::character varying])::text[])))
);


--
-- Name: consents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.consents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: consents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.consents_id_seq OWNED BY public.consents.id;


--
-- Name: contact_activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_activity (
    id integer NOT NULL,
    contact_id integer NOT NULL,
    actor_id integer,
    activity_type character varying(30) NOT NULL,
    from_value character varying(200),
    to_value character varying(200),
    details jsonb,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT contact_activity_activity_type_check CHECK (((activity_type)::text = ANY ((ARRAY['created'::character varying, 'updated'::character varying, 'status_changed'::character varying, 'owner_assigned'::character varying, 'note_added'::character varying, 'email_sent'::character varying, 'inquiry_received'::character varying, 'merged'::character varying, 'inquiry_responded'::character varying, 'person_added'::character varying, 'person_removed'::character varying, 'donation_recorded'::character varying, 'stale_flagged'::character varying, 'reopened'::character varying, 'note_deleted'::character varying])::text[])))
);


--
-- Name: contact_activity_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.contact_activity_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: contact_activity_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.contact_activity_id_seq OWNED BY public.contact_activity.id;


--
-- Name: contact_donations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_donations (
    id integer NOT NULL,
    contact_id integer NOT NULL,
    kind character varying(10) NOT NULL,
    amount numeric(12,2) NOT NULL,
    currency character(3) DEFAULT 'SBD'::bpchar NOT NULL,
    occurred_on date NOT NULL,
    note text,
    recorded_by integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT contact_donations_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT contact_donations_kind_check CHECK (((kind)::text = ANY ((ARRAY['pledge'::character varying, 'gift'::character varying])::text[])))
);


--
-- Name: contact_donations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.contact_donations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: contact_donations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.contact_donations_id_seq OWNED BY public.contact_donations.id;


--
-- Name: contact_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_notes (
    id integer NOT NULL,
    contact_id integer NOT NULL,
    author_id integer,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: contact_notes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.contact_notes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: contact_notes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.contact_notes_id_seq OWNED BY public.contact_notes.id;


--
-- Name: contact_people; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_people (
    id integer NOT NULL,
    contact_id integer NOT NULL,
    name character varying(200) NOT NULL,
    title character varying(100),
    email character varying(254),
    phone character varying(30),
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: contact_people_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.contact_people_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: contact_people_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.contact_people_id_seq OWNED BY public.contact_people.id;


--
-- Name: contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contacts (
    id integer NOT NULL,
    first_name character varying(100) NOT NULL,
    last_name character varying(100) NOT NULL,
    email character varying(254),
    phone character varying(30),
    organization_name character varying(200),
    type character varying(30) NOT NULL,
    status character varying(30) DEFAULT 'new'::character varying NOT NULL,
    pillar_key character varying(30),
    owner_id integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_contacted_at timestamp with time zone,
    newsletter_opt_in boolean DEFAULT false NOT NULL,
    newsletter_opt_in_at timestamp with time zone,
    CONSTRAINT contacts_email_or_phone CHECK (((email IS NOT NULL) OR (phone IS NOT NULL))),
    CONSTRAINT contacts_status_check CHECK (((status)::text = ANY ((ARRAY['new'::character varying, 'contacted'::character varying, 'in_conversation'::character varying, 'partner'::character varying, 'closed'::character varying])::text[]))),
    CONSTRAINT contacts_type_check CHECK (((type)::text = ANY ((ARRAY['individual'::character varying, 'business'::character varying, 'university'::character varying, 'funder'::character varying, 'organization'::character varying])::text[])))
);


--
-- Name: contacts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.contacts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: contacts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.contacts_id_seq OWNED BY public.contacts.id;


--
-- Name: content_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_items (
    id integer NOT NULL,
    entity_type character varying(30) NOT NULL,
    entity_id integer,
    slug character varying(100),
    status character varying(20) DEFAULT 'draft'::character varying NOT NULL,
    current_version_id integer,
    published_version_id integer,
    created_by integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT content_items_entity_type_check CHECK (((entity_type)::text = ANY ((ARRAY['page'::character varying, 'organization_info'::character varying, 'pillar'::character varying, 'project'::character varying, 'business'::character varying, 'story'::character varying, 'partner'::character varying, 'board_member'::character varying, 'document'::character varying, 'result_text'::character varying])::text[]))),
    CONSTRAINT content_items_status_check CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'ready'::character varying, 'published'::character varying])::text[]))),
    CONSTRAINT content_items_target_check CHECK (((((entity_type)::text = 'page'::text) AND (slug IS NOT NULL)) OR (((entity_type)::text <> 'page'::text) AND (entity_id IS NOT NULL))))
);


--
-- Name: content_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.content_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: content_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.content_items_id_seq OWNED BY public.content_items.id;


--
-- Name: content_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_versions (
    id integer NOT NULL,
    content_item_id integer NOT NULL,
    version_number integer NOT NULL,
    body jsonb NOT NULL,
    author_id integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    published_at timestamp with time zone,
    published_by integer,
    restored_from_version_id integer,
    discarded_at timestamp with time zone,
    discarded_by integer
);


--
-- Name: content_versions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.content_versions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: content_versions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.content_versions_id_seq OWNED BY public.content_versions.id;


--
-- Name: documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.documents (
    id integer NOT NULL,
    title character varying(200) NOT NULL,
    type character varying(20) NOT NULL,
    year integer,
    description text,
    file_path character varying(500) NOT NULL,
    mime_type character varying(100) NOT NULL,
    size_bytes integer NOT NULL,
    uploaded_by integer,
    sort_order integer DEFAULT 0 NOT NULL,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT documents_annual_report_year CHECK ((((type)::text <> 'annual_report'::text) OR (year IS NOT NULL))),
    CONSTRAINT documents_type_check CHECK (((type)::text = ANY ((ARRAY['annual_report'::character varying, 'governance'::character varying, 'financial'::character varying])::text[])))
);


--
-- Name: documents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.documents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: documents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.documents_id_seq OWNED BY public.documents.id;


--
-- Name: entry_conflicts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.entry_conflicts (
    id integer NOT NULL,
    entry_id integer NOT NULL,
    base_version integer NOT NULL,
    version_a jsonb NOT NULL,
    version_b jsonb NOT NULL,
    detected_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    resolved_by integer,
    resolved_at timestamp with time zone,
    resolution character varying(10),
    merged_result jsonb,
    CONSTRAINT entry_conflicts_resolution_check CHECK (((resolution)::text = ANY ((ARRAY['keep_a'::character varying, 'keep_b'::character varying, 'merge'::character varying])::text[])))
);


--
-- Name: entry_conflicts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.entry_conflicts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: entry_conflicts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.entry_conflicts_id_seq OWNED BY public.entry_conflicts.id;


--
-- Name: field_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.field_entries (
    id integer NOT NULL,
    client_uuid uuid NOT NULL,
    entry_type character varying(20) NOT NULL,
    project_id integer,
    business_id integer,
    period_month date,
    people_served integer,
    employees integer,
    hours numeric(8,2),
    monthly_revenue numeric(12,2),
    lat numeric(9,6),
    lng numeric(9,6),
    gps_accuracy_m numeric(8,2),
    gps_source character varying(10),
    note text,
    recorded_by integer,
    recorded_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    status character varying(20) DEFAULT 'pending_review'::character varying NOT NULL,
    reviewed_by integer,
    reviewed_at timestamp with time zone,
    rejection_reason text,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT field_entries_business_metrics_check CHECK ((((entry_type)::text <> 'business_metrics'::text) OR (business_id IS NOT NULL))),
    CONSTRAINT field_entries_employees_check CHECK ((employees >= 0)),
    CONSTRAINT field_entries_entry_type_check CHECK (((entry_type)::text = ANY ((ARRAY['visit'::character varying, 'people_served'::character varying, 'business_metrics'::character varying])::text[]))),
    CONSTRAINT field_entries_gps_source_check CHECK (((gps_source)::text = ANY ((ARRAY['device'::character varying, 'manual'::character varying])::text[]))),
    CONSTRAINT field_entries_people_served_check CHECK ((people_served >= 0)),
    CONSTRAINT field_entries_status_check CHECK (((status)::text = ANY ((ARRAY['pending_review'::character varying, 'approved'::character varying, 'rejected'::character varying, 'conflict'::character varying])::text[]))),
    CONSTRAINT field_entries_target_check CHECK (((project_id IS NOT NULL) OR (business_id IS NOT NULL)))
);


--
-- Name: field_entries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.field_entries_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: field_entries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.field_entries_id_seq OWNED BY public.field_entries.id;


--
-- Name: field_entry_revisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.field_entry_revisions (
    id integer NOT NULL,
    entry_id integer NOT NULL,
    version integer NOT NULL,
    data jsonb NOT NULL,
    source character varying(30) NOT NULL,
    changed_by integer,
    changed_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT field_entry_revisions_source_check CHECK (((source)::text = ANY ((ARRAY['sync'::character varying, 'staff_edit'::character varying, 'conflict_resolution'::character varying])::text[])))
);


--
-- Name: field_entry_revisions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.field_entry_revisions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: field_entry_revisions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.field_entry_revisions_id_seq OWNED BY public.field_entry_revisions.id;


--
-- Name: headline_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.headline_results (
    id integer NOT NULL,
    metric_key character varying(50) NOT NULL,
    label character varying(100) NOT NULL,
    value numeric(14,2) NOT NULL,
    unit character varying(30),
    pillar_key character varying(30),
    business_id integer,
    as_of_date date NOT NULL,
    calculated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    calculated_by integer
);


--
-- Name: headline_results_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.headline_results_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: headline_results_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.headline_results_id_seq OWNED BY public.headline_results.id;


--
-- Name: inquiries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inquiries (
    id integer NOT NULL,
    contact_id integer NOT NULL,
    type character varying(30) NOT NULL,
    interest character varying(30) NOT NULL,
    pillar_key character varying(30),
    message text,
    submitted_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    first_response_at timestamp with time zone,
    stale_flag boolean DEFAULT false NOT NULL,
    responded_by integer,
    stale_flagged_at timestamp with time zone,
    stale_notified_at timestamp with time zone,
    CONSTRAINT inquiries_interest_check CHECK (((interest)::text = ANY ((ARRAY['donate'::character varying, 'volunteer'::character varying, 'partner'::character varying, 'sponsor'::character varying, 'university_project'::character varying, 'other'::character varying])::text[]))),
    CONSTRAINT inquiries_type_check CHECK (((type)::text = ANY ((ARRAY['individual'::character varying, 'business'::character varying, 'university'::character varying, 'funder'::character varying, 'organization'::character varying])::text[])))
);


--
-- Name: inquiries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.inquiries_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: inquiries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.inquiries_id_seq OWNED BY public.inquiries.id;


--
-- Name: inquiry_triage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inquiry_triage (
    id integer NOT NULL,
    inquiry_id integer NOT NULL,
    status character varying(10) NOT NULL,
    error text,
    suggested_type character varying(30),
    suggested_pillar character varying(30),
    likely_value character varying(10),
    is_spam boolean,
    spam_reason text,
    suggested_owner_id integer,
    rationale text,
    model character varying(60),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    decided_type character varying(30),
    decided_pillar character varying(30),
    decided_value character varying(10),
    decided_owner_id integer,
    decided_spam boolean,
    decided_by integer,
    decided_at timestamp with time zone,
    CONSTRAINT inquiry_triage_decided_value_check CHECK (((decided_value)::text = ANY ((ARRAY['low'::character varying, 'medium'::character varying, 'high'::character varying])::text[]))),
    CONSTRAINT inquiry_triage_likely_value_check CHECK (((likely_value)::text = ANY ((ARRAY['low'::character varying, 'medium'::character varying, 'high'::character varying])::text[]))),
    CONSTRAINT inquiry_triage_status_check CHECK (((status)::text = ANY ((ARRAY['done'::character varying, 'failed'::character varying])::text[])))
);


--
-- Name: inquiry_triage_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.inquiry_triage_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: inquiry_triage_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.inquiry_triage_id_seq OWNED BY public.inquiry_triage.id;


--
-- Name: mfa_recovery_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mfa_recovery_codes (
    id integer NOT NULL,
    user_id integer NOT NULL,
    code_hash character varying(100) NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: mfa_recovery_codes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.mfa_recovery_codes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: mfa_recovery_codes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.mfa_recovery_codes_id_seq OWNED BY public.mfa_recovery_codes.id;


--
-- Name: milestones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.milestones (
    id integer NOT NULL,
    application_id integer NOT NULL,
    title character varying(200) NOT NULL,
    description text,
    due_date date,
    funding_amount numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    sort_order integer NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    reviewed_by integer,
    reviewed_at timestamp with time zone,
    review_note text,
    funding_released_at timestamp with time zone,
    funding_released_by integer,
    CONSTRAINT milestones_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'report_submitted'::character varying, 'accepted'::character varying, 'needs_changes'::character varying, 'funded'::character varying])::text[])))
);


--
-- Name: milestones_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.milestones_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: milestones_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.milestones_id_seq OWNED BY public.milestones.id;


--
-- Name: newsletter_drafts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.newsletter_drafts (
    id integer NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    title character varying(200) NOT NULL,
    body text NOT NULL,
    facts jsonb NOT NULL,
    stories jsonb NOT NULL,
    source character varying(10) NOT NULL,
    model character varying(60),
    created_by integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_by integer,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT newsletter_drafts_period_check CHECK ((period_end >= period_start)),
    CONSTRAINT newsletter_drafts_source_check CHECK (((source)::text = ANY ((ARRAY['ai'::character varying, 'template'::character varying])::text[])))
);


--
-- Name: newsletter_drafts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.newsletter_drafts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: newsletter_drafts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.newsletter_drafts_id_seq OWNED BY public.newsletter_drafts.id;


--
-- Name: organization_info; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organization_info (
    id integer NOT NULL,
    mission text NOT NULL,
    history text,
    legal_status character varying(200),
    registration_number character varying(100),
    founded_year integer,
    address text,
    email character varying(254),
    phone character varying(30),
    published_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT organization_info_single_row CHECK ((id = 1))
);


--
-- Name: partners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.partners (
    id integer NOT NULL,
    name character varying(200) NOT NULL,
    description text,
    website_url character varying(500),
    logo_photo_id integer,
    contact_id integer,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: partners_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.partners_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: partners_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.partners_id_seq OWNED BY public.partners.id;


--
-- Name: photo_consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.photo_consents (
    id integer NOT NULL,
    photo_id integer NOT NULL,
    consent_id integer NOT NULL,
    created_by integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: photo_consents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.photo_consents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: photo_consents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.photo_consents_id_seq OWNED BY public.photo_consents.id;


--
-- Name: photos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.photos (
    id integer NOT NULL,
    file_path character varying(500) NOT NULL,
    original_filename character varying(255),
    mime_type character varying(100) NOT NULL,
    size_bytes integer,
    caption text,
    alt_text text,
    shows_people boolean DEFAULT true NOT NULL,
    consent_id integer,
    field_entry_id integer,
    story_id integer,
    business_id integer,
    project_id integer,
    uploaded_by integer,
    upload_id uuid NOT NULL,
    bytes_expected integer,
    bytes_received integer DEFAULT 0 NOT NULL,
    upload_status character varying(20) DEFAULT 'uploading'::character varying NOT NULL,
    taken_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT photos_upload_status_check CHECK (((upload_status)::text = ANY ((ARRAY['uploading'::character varying, 'complete'::character varying, 'failed'::character varying])::text[])))
);


--
-- Name: photos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.photos_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: photos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.photos_id_seq OWNED BY public.photos.id;


--
-- Name: pillar_goals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pillar_goals (
    id integer NOT NULL,
    pillar_key character varying(30) NOT NULL,
    title character varying(200) NOT NULL,
    description text,
    target_value numeric,
    unit character varying(50),
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: pillar_goals_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pillar_goals_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pillar_goals_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pillar_goals_id_seq OWNED BY public.pillar_goals.id;


--
-- Name: pillars; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pillars (
    key character varying(30) NOT NULL,
    label character varying(100) NOT NULL,
    short_label character varying(50) NOT NULL,
    icon character varying(50) NOT NULL,
    body text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: progress_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.progress_reports (
    id integer NOT NULL,
    milestone_id integer NOT NULL,
    recorded_by integer,
    received_at timestamp with time zone,
    body text NOT NULL,
    attachment_path character varying(500),
    status character varying(20) DEFAULT 'submitted'::character varying NOT NULL,
    reviewed_by integer,
    reviewed_at timestamp with time zone,
    review_note text,
    submitted_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT progress_reports_status_check CHECK (((status)::text = ANY ((ARRAY['submitted'::character varying, 'accepted'::character varying, 'needs_changes'::character varying])::text[])))
);


--
-- Name: progress_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.progress_reports_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: progress_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.progress_reports_id_seq OWNED BY public.progress_reports.id;


--
-- Name: projects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.projects (
    id integer NOT NULL,
    pillar_key character varying(30) NOT NULL,
    name character varying(200) NOT NULL,
    slug character varying(200) NOT NULL,
    province character varying(50) NOT NULL,
    summary text NOT NULL,
    lat numeric(9,6),
    lng numeric(9,6),
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    start_date date,
    end_date date,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT projects_province_check CHECK (((province)::text = ANY ((ARRAY['Central'::character varying, 'Choiseul'::character varying, 'Guadalcanal'::character varying, 'Isabel'::character varying, 'Makira-Ulawa'::character varying, 'Malaita'::character varying, 'Rennell and Bellona'::character varying, 'Temotu'::character varying, 'Western'::character varying, 'Honiara'::character varying])::text[]))),
    CONSTRAINT projects_status_check CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'completed'::character varying])::text[])))
);


--
-- Name: projects_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.projects_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: projects_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.projects_id_seq OWNED BY public.projects.id;


--
-- Name: public_holidays; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.public_holidays (
    holiday_date date NOT NULL,
    name character varying(100) NOT NULL
);


--
-- Name: reply_drafts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reply_drafts (
    id integer NOT NULL,
    contact_id integer NOT NULL,
    inquiry_id integer,
    source character varying(10) NOT NULL,
    model character varying(60),
    draft_subject character varying(200) NOT NULL,
    draft_body text NOT NULL,
    created_by integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    sent_to character varying(254),
    sent_subject character varying(200),
    sent_body text,
    sent_by integer,
    sent_at timestamp with time zone,
    discarded_at timestamp with time zone,
    CONSTRAINT reply_drafts_source_check CHECK (((source)::text = ANY ((ARRAY['ai'::character varying, 'template'::character varying])::text[])))
);


--
-- Name: reply_drafts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.reply_drafts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: reply_drafts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.reply_drafts_id_seq OWNED BY public.reply_drafts.id;


--
-- Name: result_sources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result_sources (
    result_id integer NOT NULL,
    field_entry_id integer NOT NULL
);


--
-- Name: rubric_criteria; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rubric_criteria (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    weight numeric(5,2) DEFAULT '1'::numeric NOT NULL,
    max_points integer DEFAULT 5 NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: rubric_criteria_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.rubric_criteria_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: rubric_criteria_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.rubric_criteria_id_seq OWNED BY public.rubric_criteria.id;


--
-- Name: spending_breakdown_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spending_breakdown_lines (
    id integer NOT NULL,
    breakdown_id integer NOT NULL,
    label character varying(100) NOT NULL,
    amount numeric(14,2),
    pct numeric(5,2) NOT NULL,
    sort_order integer NOT NULL,
    CONSTRAINT spending_breakdown_lines_pct_check CHECK (((pct >= (0)::numeric) AND (pct <= (100)::numeric)))
);


--
-- Name: spending_breakdown_lines_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.spending_breakdown_lines_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: spending_breakdown_lines_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.spending_breakdown_lines_id_seq OWNED BY public.spending_breakdown_lines.id;


--
-- Name: spending_breakdowns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spending_breakdowns (
    id integer NOT NULL,
    as_of_date date NOT NULL,
    period_label character varying(100),
    total_amount numeric(14,2),
    source_document_id integer,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: spending_breakdowns_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.spending_breakdowns_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: spending_breakdowns_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.spending_breakdowns_id_seq OWNED BY public.spending_breakdowns.id;


--
-- Name: stories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stories (
    id integer NOT NULL,
    title character varying(200) NOT NULL,
    slug character varying(200) NOT NULL,
    body text NOT NULL,
    pillar_key character varying(30),
    project_id integer,
    person_name character varying(200),
    consent_id integer,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: stories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.stories_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: stories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.stories_id_seq OWNED BY public.stories.id;


--
-- Name: triage_decisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.triage_decisions (
    id integer NOT NULL,
    inquiry_id integer,
    contact_id integer,
    field character varying(10) NOT NULL,
    ai_value character varying(100),
    final_value character varying(100),
    overridden boolean NOT NULL,
    decided_by integer,
    decided_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT triage_decisions_field_check CHECK (((field)::text = ANY ((ARRAY['type'::character varying, 'pillar'::character varying, 'value'::character varying, 'owner'::character varying, 'spam'::character varying])::text[])))
);


--
-- Name: triage_decisions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.triage_decisions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: triage_decisions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.triage_decisions_id_seq OWNED BY public.triage_decisions.id;


--
-- Name: university_applications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.university_applications (
    id integer NOT NULL,
    problem_id integer NOT NULL,
    contact_id integer NOT NULL,
    contact_email character varying(254) NOT NULL,
    university_name character varying(200) NOT NULL,
    team_name character varying(200),
    faculty_advisor_name character varying(200),
    faculty_advisor_email character varying(254),
    proposal text NOT NULL,
    timeline text,
    requested_amount numeric(12,2),
    status character varying(20) DEFAULT 'submitted'::character varying NOT NULL,
    total_score numeric(6,2),
    approved_amount numeric(12,2),
    approved_by integer,
    approved_at timestamp with time zone,
    decision_note text,
    submitted_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT university_applications_status_check CHECK (((status)::text = ANY ((ARRAY['submitted'::character varying, 'under_review'::character varying, 'approved'::character varying, 'rejected'::character varying, 'withdrawn'::character varying, 'completed'::character varying])::text[])))
);


--
-- Name: university_applications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.university_applications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: university_applications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.university_applications_id_seq OWNED BY public.university_applications.id;


--
-- Name: university_problems; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.university_problems (
    id integer NOT NULL,
    title character varying(200) NOT NULL,
    slug character varying(200) NOT NULL,
    summary text NOT NULL,
    description text NOT NULL,
    pillar_key character varying(30),
    project_id integer,
    skills_needed text,
    max_funding numeric(12,2),
    application_deadline date,
    status character varying(20) DEFAULT 'draft'::character varying NOT NULL,
    created_by integer,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT university_problems_status_check CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'open'::character varying, 'closed'::character varying, 'filled'::character varying])::text[])))
);


--
-- Name: university_problems_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.university_problems_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: university_problems_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.university_problems_id_seq OWNED BY public.university_problems.id;


--
-- Name: user_audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_audit_log (
    id integer NOT NULL,
    user_id integer,
    actor_id integer,
    action character varying(30) NOT NULL,
    from_value character varying(50),
    to_value character varying(50),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT user_audit_log_action_check CHECK (((action)::text = ANY ((ARRAY['created'::character varying, 'role_changed'::character varying, 'deactivated'::character varying, 'reactivated'::character varying, 'password_reset'::character varying, 'mfa_reset'::character varying, 'password_changed'::character varying])::text[])))
);


--
-- Name: user_audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.user_audit_log_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: user_audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.user_audit_log_id_seq OWNED BY public.user_audit_log.id;


--
-- Name: user_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_sessions (
    sid character varying(255) NOT NULL,
    sess json NOT NULL,
    expire timestamp(6) with time zone NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    name character varying(200) NOT NULL,
    email character varying(254) NOT NULL,
    password_hash character varying(100) NOT NULL,
    role character varying(20) DEFAULT 'viewer'::character varying NOT NULL,
    active boolean DEFAULT true NOT NULL,
    mfa_enabled boolean DEFAULT false NOT NULL,
    mfa_secret text,
    mfa_enrolled_at timestamp with time zone,
    last_login_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    must_change_password boolean DEFAULT false NOT NULL,
    tutorial_done_at timestamp with time zone,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['admin'::character varying, 'editor'::character varying, 'viewer'::character varying])::text[])))
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: application_scores id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application_scores ALTER COLUMN id SET DEFAULT nextval('public.application_scores_id_seq'::regclass);


--
-- Name: application_team_members id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application_team_members ALTER COLUMN id SET DEFAULT nextval('public.application_team_members_id_seq'::regclass);


--
-- Name: board_members id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_members ALTER COLUMN id SET DEFAULT nextval('public.board_members_id_seq'::regclass);


--
-- Name: businesses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.businesses ALTER COLUMN id SET DEFAULT nextval('public.businesses_id_seq'::regclass);


--
-- Name: consent_audit id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_audit ALTER COLUMN id SET DEFAULT nextval('public.consent_audit_id_seq'::regclass);


--
-- Name: consents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents ALTER COLUMN id SET DEFAULT nextval('public.consents_id_seq'::regclass);


--
-- Name: contact_activity id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_activity ALTER COLUMN id SET DEFAULT nextval('public.contact_activity_id_seq'::regclass);


--
-- Name: contact_donations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_donations ALTER COLUMN id SET DEFAULT nextval('public.contact_donations_id_seq'::regclass);


--
-- Name: contact_notes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_notes ALTER COLUMN id SET DEFAULT nextval('public.contact_notes_id_seq'::regclass);


--
-- Name: contact_people id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_people ALTER COLUMN id SET DEFAULT nextval('public.contact_people_id_seq'::regclass);


--
-- Name: contacts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts ALTER COLUMN id SET DEFAULT nextval('public.contacts_id_seq'::regclass);


--
-- Name: content_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_items ALTER COLUMN id SET DEFAULT nextval('public.content_items_id_seq'::regclass);


--
-- Name: content_versions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_versions ALTER COLUMN id SET DEFAULT nextval('public.content_versions_id_seq'::regclass);


--
-- Name: documents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents ALTER COLUMN id SET DEFAULT nextval('public.documents_id_seq'::regclass);


--
-- Name: entry_conflicts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_conflicts ALTER COLUMN id SET DEFAULT nextval('public.entry_conflicts_id_seq'::regclass);


--
-- Name: field_entries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entries ALTER COLUMN id SET DEFAULT nextval('public.field_entries_id_seq'::regclass);


--
-- Name: field_entry_revisions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entry_revisions ALTER COLUMN id SET DEFAULT nextval('public.field_entry_revisions_id_seq'::regclass);


--
-- Name: headline_results id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.headline_results ALTER COLUMN id SET DEFAULT nextval('public.headline_results_id_seq'::regclass);


--
-- Name: inquiries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiries ALTER COLUMN id SET DEFAULT nextval('public.inquiries_id_seq'::regclass);


--
-- Name: inquiry_triage id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiry_triage ALTER COLUMN id SET DEFAULT nextval('public.inquiry_triage_id_seq'::regclass);


--
-- Name: mfa_recovery_codes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_recovery_codes ALTER COLUMN id SET DEFAULT nextval('public.mfa_recovery_codes_id_seq'::regclass);


--
-- Name: milestones id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.milestones ALTER COLUMN id SET DEFAULT nextval('public.milestones_id_seq'::regclass);


--
-- Name: newsletter_drafts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.newsletter_drafts ALTER COLUMN id SET DEFAULT nextval('public.newsletter_drafts_id_seq'::regclass);


--
-- Name: partners id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partners ALTER COLUMN id SET DEFAULT nextval('public.partners_id_seq'::regclass);


--
-- Name: photo_consents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photo_consents ALTER COLUMN id SET DEFAULT nextval('public.photo_consents_id_seq'::regclass);


--
-- Name: photos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photos ALTER COLUMN id SET DEFAULT nextval('public.photos_id_seq'::regclass);


--
-- Name: pillar_goals id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pillar_goals ALTER COLUMN id SET DEFAULT nextval('public.pillar_goals_id_seq'::regclass);


--
-- Name: progress_reports id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.progress_reports ALTER COLUMN id SET DEFAULT nextval('public.progress_reports_id_seq'::regclass);


--
-- Name: projects id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects ALTER COLUMN id SET DEFAULT nextval('public.projects_id_seq'::regclass);


--
-- Name: reply_drafts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reply_drafts ALTER COLUMN id SET DEFAULT nextval('public.reply_drafts_id_seq'::regclass);


--
-- Name: rubric_criteria id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rubric_criteria ALTER COLUMN id SET DEFAULT nextval('public.rubric_criteria_id_seq'::regclass);


--
-- Name: spending_breakdown_lines id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spending_breakdown_lines ALTER COLUMN id SET DEFAULT nextval('public.spending_breakdown_lines_id_seq'::regclass);


--
-- Name: spending_breakdowns id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spending_breakdowns ALTER COLUMN id SET DEFAULT nextval('public.spending_breakdowns_id_seq'::regclass);


--
-- Name: stories id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stories ALTER COLUMN id SET DEFAULT nextval('public.stories_id_seq'::regclass);


--
-- Name: triage_decisions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.triage_decisions ALTER COLUMN id SET DEFAULT nextval('public.triage_decisions_id_seq'::regclass);


--
-- Name: university_applications id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_applications ALTER COLUMN id SET DEFAULT nextval('public.university_applications_id_seq'::regclass);


--
-- Name: university_problems id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_problems ALTER COLUMN id SET DEFAULT nextval('public.university_problems_id_seq'::regclass);


--
-- Name: user_audit_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_audit_log ALTER COLUMN id SET DEFAULT nextval('public.user_audit_log_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: application_scores application_scores_application_id_criterion_id_scorer_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application_scores
    ADD CONSTRAINT application_scores_application_id_criterion_id_scorer_id_unique UNIQUE (application_id, criterion_id, scorer_id);


--
-- Name: application_scores application_scores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application_scores
    ADD CONSTRAINT application_scores_pkey PRIMARY KEY (id);


--
-- Name: application_team_members application_team_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application_team_members
    ADD CONSTRAINT application_team_members_pkey PRIMARY KEY (id);


--
-- Name: board_members board_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_members
    ADD CONSTRAINT board_members_pkey PRIMARY KEY (id);


--
-- Name: businesses businesses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.businesses
    ADD CONSTRAINT businesses_pkey PRIMARY KEY (id);


--
-- Name: businesses businesses_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.businesses
    ADD CONSTRAINT businesses_slug_unique UNIQUE (slug);


--
-- Name: consent_audit consent_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_audit
    ADD CONSTRAINT consent_audit_pkey PRIMARY KEY (id);


--
-- Name: consents consents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT consents_pkey PRIMARY KEY (id);


--
-- Name: contact_activity contact_activity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_activity
    ADD CONSTRAINT contact_activity_pkey PRIMARY KEY (id);


--
-- Name: contact_donations contact_donations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_donations
    ADD CONSTRAINT contact_donations_pkey PRIMARY KEY (id);


--
-- Name: contact_notes contact_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_notes
    ADD CONSTRAINT contact_notes_pkey PRIMARY KEY (id);


--
-- Name: contact_people contact_people_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_people
    ADD CONSTRAINT contact_people_pkey PRIMARY KEY (id);


--
-- Name: contacts contacts_email_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_email_unique UNIQUE (email);


--
-- Name: contacts contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_pkey PRIMARY KEY (id);


--
-- Name: content_items content_items_entity_type_entity_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_items
    ADD CONSTRAINT content_items_entity_type_entity_id_unique UNIQUE (entity_type, entity_id);


--
-- Name: content_items content_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_items
    ADD CONSTRAINT content_items_pkey PRIMARY KEY (id);


--
-- Name: content_items content_items_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_items
    ADD CONSTRAINT content_items_slug_unique UNIQUE (slug);


--
-- Name: content_versions content_versions_content_item_id_version_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_versions
    ADD CONSTRAINT content_versions_content_item_id_version_number_unique UNIQUE (content_item_id, version_number);


--
-- Name: content_versions content_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_versions
    ADD CONSTRAINT content_versions_pkey PRIMARY KEY (id);


--
-- Name: documents documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_pkey PRIMARY KEY (id);


--
-- Name: entry_conflicts entry_conflicts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_conflicts
    ADD CONSTRAINT entry_conflicts_pkey PRIMARY KEY (id);


--
-- Name: field_entries field_entries_client_uuid_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entries
    ADD CONSTRAINT field_entries_client_uuid_unique UNIQUE (client_uuid);


--
-- Name: field_entries field_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entries
    ADD CONSTRAINT field_entries_pkey PRIMARY KEY (id);


--
-- Name: field_entry_revisions field_entry_revisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entry_revisions
    ADD CONSTRAINT field_entry_revisions_pkey PRIMARY KEY (id);


--
-- Name: headline_results headline_results_metric_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.headline_results
    ADD CONSTRAINT headline_results_metric_unique UNIQUE NULLS NOT DISTINCT (metric_key, pillar_key, business_id);


--
-- Name: headline_results headline_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.headline_results
    ADD CONSTRAINT headline_results_pkey PRIMARY KEY (id);


--
-- Name: inquiries inquiries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiries
    ADD CONSTRAINT inquiries_pkey PRIMARY KEY (id);


--
-- Name: inquiry_triage inquiry_triage_inquiry_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiry_triage
    ADD CONSTRAINT inquiry_triage_inquiry_id_unique UNIQUE (inquiry_id);


--
-- Name: inquiry_triage inquiry_triage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiry_triage
    ADD CONSTRAINT inquiry_triage_pkey PRIMARY KEY (id);


--
-- Name: mfa_recovery_codes mfa_recovery_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_recovery_codes
    ADD CONSTRAINT mfa_recovery_codes_pkey PRIMARY KEY (id);


--
-- Name: milestones milestones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.milestones
    ADD CONSTRAINT milestones_pkey PRIMARY KEY (id);


--
-- Name: newsletter_drafts newsletter_drafts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.newsletter_drafts
    ADD CONSTRAINT newsletter_drafts_pkey PRIMARY KEY (id);


--
-- Name: organization_info organization_info_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_info
    ADD CONSTRAINT organization_info_pkey PRIMARY KEY (id);


--
-- Name: partners partners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partners
    ADD CONSTRAINT partners_pkey PRIMARY KEY (id);


--
-- Name: photo_consents photo_consents_photo_id_consent_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photo_consents
    ADD CONSTRAINT photo_consents_photo_id_consent_id_unique UNIQUE (photo_id, consent_id);


--
-- Name: photo_consents photo_consents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photo_consents
    ADD CONSTRAINT photo_consents_pkey PRIMARY KEY (id);


--
-- Name: photos photos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_pkey PRIMARY KEY (id);


--
-- Name: photos photos_upload_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_upload_id_unique UNIQUE (upload_id);


--
-- Name: pillar_goals pillar_goals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pillar_goals
    ADD CONSTRAINT pillar_goals_pkey PRIMARY KEY (id);


--
-- Name: pillars pillars_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pillars
    ADD CONSTRAINT pillars_pkey PRIMARY KEY (key);


--
-- Name: progress_reports progress_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.progress_reports
    ADD CONSTRAINT progress_reports_pkey PRIMARY KEY (id);


--
-- Name: projects projects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);


--
-- Name: projects projects_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_slug_unique UNIQUE (slug);


--
-- Name: public_holidays public_holidays_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_holidays
    ADD CONSTRAINT public_holidays_pkey PRIMARY KEY (holiday_date);


--
-- Name: reply_drafts reply_drafts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reply_drafts
    ADD CONSTRAINT reply_drafts_pkey PRIMARY KEY (id);


--
-- Name: result_sources result_sources_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_sources
    ADD CONSTRAINT result_sources_pkey PRIMARY KEY (result_id, field_entry_id);


--
-- Name: rubric_criteria rubric_criteria_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rubric_criteria
    ADD CONSTRAINT rubric_criteria_pkey PRIMARY KEY (id);


--
-- Name: spending_breakdown_lines spending_breakdown_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spending_breakdown_lines
    ADD CONSTRAINT spending_breakdown_lines_pkey PRIMARY KEY (id);


--
-- Name: spending_breakdowns spending_breakdowns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spending_breakdowns
    ADD CONSTRAINT spending_breakdowns_pkey PRIMARY KEY (id);


--
-- Name: stories stories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stories
    ADD CONSTRAINT stories_pkey PRIMARY KEY (id);


--
-- Name: stories stories_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stories
    ADD CONSTRAINT stories_slug_unique UNIQUE (slug);


--
-- Name: triage_decisions triage_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.triage_decisions
    ADD CONSTRAINT triage_decisions_pkey PRIMARY KEY (id);


--
-- Name: university_applications university_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_applications
    ADD CONSTRAINT university_applications_pkey PRIMARY KEY (id);


--
-- Name: university_applications university_applications_problem_id_contact_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_applications
    ADD CONSTRAINT university_applications_problem_id_contact_id_unique UNIQUE (problem_id, contact_id);


--
-- Name: university_problems university_problems_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_problems
    ADD CONSTRAINT university_problems_pkey PRIMARY KEY (id);


--
-- Name: university_problems university_problems_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_problems
    ADD CONSTRAINT university_problems_slug_unique UNIQUE (slug);


--
-- Name: user_audit_log user_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_audit_log
    ADD CONSTRAINT user_audit_log_pkey PRIMARY KEY (id);


--
-- Name: user_sessions user_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_pkey PRIMARY KEY (sid);


--
-- Name: users users_email_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_unique UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: IDX_user_sessions_expire; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_user_sessions_expire" ON public.user_sessions USING btree (expire);


--
-- Name: application_team_members_application_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX application_team_members_application_id_index ON public.application_team_members USING btree (application_id);


--
-- Name: consent_audit_consent_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX consent_audit_consent_id_index ON public.consent_audit USING btree (consent_id);


--
-- Name: contact_activity_contact_id_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_activity_contact_id_created_at_index ON public.contact_activity USING btree (contact_id, created_at);


--
-- Name: contact_donations_contact_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_donations_contact_id_index ON public.contact_donations USING btree (contact_id);


--
-- Name: contact_notes_contact_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_notes_contact_id_index ON public.contact_notes USING btree (contact_id);


--
-- Name: contact_people_contact_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_people_contact_id_index ON public.contact_people USING btree (contact_id);


--
-- Name: contacts_lower_email_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX contacts_lower_email_unique ON public.contacts USING btree (lower((email)::text));


--
-- Name: contacts_owner_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_owner_id_index ON public.contacts USING btree (owner_id);


--
-- Name: contacts_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_status_index ON public.contacts USING btree (status);


--
-- Name: contacts_type_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_type_index ON public.contacts USING btree (type);


--
-- Name: entry_conflicts_entry_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX entry_conflicts_entry_id_index ON public.entry_conflicts USING btree (entry_id);


--
-- Name: field_entries_business_id_period_month_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX field_entries_business_id_period_month_index ON public.field_entries USING btree (business_id, period_month);


--
-- Name: field_entries_project_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX field_entries_project_id_index ON public.field_entries USING btree (project_id);


--
-- Name: field_entries_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX field_entries_status_index ON public.field_entries USING btree (status);


--
-- Name: field_entry_revisions_entry_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX field_entry_revisions_entry_id_index ON public.field_entry_revisions USING btree (entry_id);


--
-- Name: inquiries_contact_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inquiries_contact_id_index ON public.inquiries USING btree (contact_id);


--
-- Name: inquiries_submitted_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inquiries_submitted_at_index ON public.inquiries USING btree (submitted_at);


--
-- Name: mfa_recovery_codes_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mfa_recovery_codes_user_id_index ON public.mfa_recovery_codes USING btree (user_id);


--
-- Name: milestones_application_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX milestones_application_id_index ON public.milestones USING btree (application_id);


--
-- Name: photo_consents_consent_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX photo_consents_consent_id_index ON public.photo_consents USING btree (consent_id);


--
-- Name: photos_business_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX photos_business_id_index ON public.photos USING btree (business_id);


--
-- Name: photos_consent_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX photos_consent_id_index ON public.photos USING btree (consent_id);


--
-- Name: photos_field_entry_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX photos_field_entry_id_index ON public.photos USING btree (field_entry_id);


--
-- Name: photos_project_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX photos_project_id_index ON public.photos USING btree (project_id);


--
-- Name: photos_story_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX photos_story_id_index ON public.photos USING btree (story_id);


--
-- Name: pillar_goals_pillar_key_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pillar_goals_pillar_key_index ON public.pillar_goals USING btree (pillar_key);


--
-- Name: progress_reports_milestone_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX progress_reports_milestone_id_index ON public.progress_reports USING btree (milestone_id);


--
-- Name: projects_pillar_key_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX projects_pillar_key_index ON public.projects USING btree (pillar_key);


--
-- Name: reply_drafts_inquiry_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reply_drafts_inquiry_id_index ON public.reply_drafts USING btree (inquiry_id);


--
-- Name: result_sources_field_entry_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX result_sources_field_entry_id_index ON public.result_sources USING btree (field_entry_id);


--
-- Name: spending_breakdown_lines_breakdown_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX spending_breakdown_lines_breakdown_id_index ON public.spending_breakdown_lines USING btree (breakdown_id);


--
-- Name: triage_decisions_decided_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX triage_decisions_decided_at_index ON public.triage_decisions USING btree (decided_at);


--
-- Name: triage_decisions_inquiry_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX triage_decisions_inquiry_id_index ON public.triage_decisions USING btree (inquiry_id);


--
-- Name: university_applications_contact_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX university_applications_contact_id_index ON public.university_applications USING btree (contact_id);


--
-- Name: university_applications_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX university_applications_status_index ON public.university_applications USING btree (status);


--
-- Name: university_problems_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX university_problems_status_index ON public.university_problems USING btree (status);


--
-- Name: user_audit_log_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_audit_log_created_at_index ON public.user_audit_log USING btree (created_at);


--
-- Name: user_audit_log_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_audit_log_user_id_index ON public.user_audit_log USING btree (user_id);


--
-- Name: application_scores application_scores_application_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application_scores
    ADD CONSTRAINT application_scores_application_id_foreign FOREIGN KEY (application_id) REFERENCES public.university_applications(id) ON DELETE CASCADE;


--
-- Name: application_scores application_scores_criterion_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application_scores
    ADD CONSTRAINT application_scores_criterion_id_foreign FOREIGN KEY (criterion_id) REFERENCES public.rubric_criteria(id) ON DELETE RESTRICT;


--
-- Name: application_scores application_scores_scorer_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application_scores
    ADD CONSTRAINT application_scores_scorer_id_foreign FOREIGN KEY (scorer_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: application_team_members application_team_members_application_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.application_team_members
    ADD CONSTRAINT application_team_members_application_id_foreign FOREIGN KEY (application_id) REFERENCES public.university_applications(id) ON DELETE CASCADE;


--
-- Name: board_members board_members_photo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_members
    ADD CONSTRAINT board_members_photo_id_foreign FOREIGN KEY (photo_id) REFERENCES public.photos(id) ON DELETE SET NULL;


--
-- Name: businesses businesses_pillar_key_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.businesses
    ADD CONSTRAINT businesses_pillar_key_foreign FOREIGN KEY (pillar_key) REFERENCES public.pillars(key) ON DELETE SET NULL;


--
-- Name: businesses businesses_project_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.businesses
    ADD CONSTRAINT businesses_project_id_foreign FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;


--
-- Name: consent_audit consent_audit_changed_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_audit
    ADD CONSTRAINT consent_audit_changed_by_foreign FOREIGN KEY (changed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: consent_audit consent_audit_consent_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_audit
    ADD CONSTRAINT consent_audit_consent_id_foreign FOREIGN KEY (consent_id) REFERENCES public.consents(id) ON DELETE SET NULL;


--
-- Name: consents consents_recorded_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT consents_recorded_by_foreign FOREIGN KEY (recorded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: consents consents_withdrawn_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT consents_withdrawn_by_foreign FOREIGN KEY (withdrawn_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: contact_activity contact_activity_actor_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_activity
    ADD CONSTRAINT contact_activity_actor_id_foreign FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: contact_activity contact_activity_contact_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_activity
    ADD CONSTRAINT contact_activity_contact_id_foreign FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: contact_donations contact_donations_contact_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_donations
    ADD CONSTRAINT contact_donations_contact_id_foreign FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: contact_donations contact_donations_recorded_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_donations
    ADD CONSTRAINT contact_donations_recorded_by_foreign FOREIGN KEY (recorded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: contact_notes contact_notes_author_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_notes
    ADD CONSTRAINT contact_notes_author_id_foreign FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: contact_notes contact_notes_contact_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_notes
    ADD CONSTRAINT contact_notes_contact_id_foreign FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: contact_people contact_people_contact_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_people
    ADD CONSTRAINT contact_people_contact_id_foreign FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: contacts contacts_owner_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_owner_id_foreign FOREIGN KEY (owner_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: contacts contacts_pillar_key_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_pillar_key_foreign FOREIGN KEY (pillar_key) REFERENCES public.pillars(key) ON DELETE SET NULL;


--
-- Name: content_items content_items_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_items
    ADD CONSTRAINT content_items_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: content_items content_items_current_version_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_items
    ADD CONSTRAINT content_items_current_version_id_foreign FOREIGN KEY (current_version_id) REFERENCES public.content_versions(id) ON DELETE SET NULL;


--
-- Name: content_items content_items_published_version_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_items
    ADD CONSTRAINT content_items_published_version_id_foreign FOREIGN KEY (published_version_id) REFERENCES public.content_versions(id) ON DELETE SET NULL;


--
-- Name: content_versions content_versions_author_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_versions
    ADD CONSTRAINT content_versions_author_id_foreign FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: content_versions content_versions_content_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_versions
    ADD CONSTRAINT content_versions_content_item_id_foreign FOREIGN KEY (content_item_id) REFERENCES public.content_items(id) ON DELETE CASCADE;


--
-- Name: content_versions content_versions_discarded_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_versions
    ADD CONSTRAINT content_versions_discarded_by_foreign FOREIGN KEY (discarded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: content_versions content_versions_published_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_versions
    ADD CONSTRAINT content_versions_published_by_foreign FOREIGN KEY (published_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: content_versions content_versions_restored_from_version_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_versions
    ADD CONSTRAINT content_versions_restored_from_version_id_foreign FOREIGN KEY (restored_from_version_id) REFERENCES public.content_versions(id) ON DELETE SET NULL;


--
-- Name: documents documents_uploaded_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_uploaded_by_foreign FOREIGN KEY (uploaded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: entry_conflicts entry_conflicts_entry_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_conflicts
    ADD CONSTRAINT entry_conflicts_entry_id_foreign FOREIGN KEY (entry_id) REFERENCES public.field_entries(id) ON DELETE CASCADE;


--
-- Name: entry_conflicts entry_conflicts_resolved_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entry_conflicts
    ADD CONSTRAINT entry_conflicts_resolved_by_foreign FOREIGN KEY (resolved_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: field_entries field_entries_business_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entries
    ADD CONSTRAINT field_entries_business_id_foreign FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE RESTRICT;


--
-- Name: field_entries field_entries_project_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entries
    ADD CONSTRAINT field_entries_project_id_foreign FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE RESTRICT;


--
-- Name: field_entries field_entries_recorded_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entries
    ADD CONSTRAINT field_entries_recorded_by_foreign FOREIGN KEY (recorded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: field_entries field_entries_reviewed_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entries
    ADD CONSTRAINT field_entries_reviewed_by_foreign FOREIGN KEY (reviewed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: field_entry_revisions field_entry_revisions_changed_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entry_revisions
    ADD CONSTRAINT field_entry_revisions_changed_by_foreign FOREIGN KEY (changed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: field_entry_revisions field_entry_revisions_entry_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.field_entry_revisions
    ADD CONSTRAINT field_entry_revisions_entry_id_foreign FOREIGN KEY (entry_id) REFERENCES public.field_entries(id) ON DELETE CASCADE;


--
-- Name: headline_results headline_results_business_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.headline_results
    ADD CONSTRAINT headline_results_business_id_foreign FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE CASCADE;


--
-- Name: headline_results headline_results_calculated_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.headline_results
    ADD CONSTRAINT headline_results_calculated_by_foreign FOREIGN KEY (calculated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: headline_results headline_results_pillar_key_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.headline_results
    ADD CONSTRAINT headline_results_pillar_key_foreign FOREIGN KEY (pillar_key) REFERENCES public.pillars(key) ON DELETE CASCADE;


--
-- Name: inquiries inquiries_contact_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiries
    ADD CONSTRAINT inquiries_contact_id_foreign FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: inquiries inquiries_pillar_key_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiries
    ADD CONSTRAINT inquiries_pillar_key_foreign FOREIGN KEY (pillar_key) REFERENCES public.pillars(key) ON DELETE SET NULL;


--
-- Name: inquiries inquiries_responded_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiries
    ADD CONSTRAINT inquiries_responded_by_foreign FOREIGN KEY (responded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: inquiry_triage inquiry_triage_decided_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiry_triage
    ADD CONSTRAINT inquiry_triage_decided_by_foreign FOREIGN KEY (decided_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: inquiry_triage inquiry_triage_decided_owner_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiry_triage
    ADD CONSTRAINT inquiry_triage_decided_owner_id_foreign FOREIGN KEY (decided_owner_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: inquiry_triage inquiry_triage_inquiry_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiry_triage
    ADD CONSTRAINT inquiry_triage_inquiry_id_foreign FOREIGN KEY (inquiry_id) REFERENCES public.inquiries(id) ON DELETE CASCADE;


--
-- Name: inquiry_triage inquiry_triage_suggested_owner_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inquiry_triage
    ADD CONSTRAINT inquiry_triage_suggested_owner_id_foreign FOREIGN KEY (suggested_owner_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: mfa_recovery_codes mfa_recovery_codes_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_recovery_codes
    ADD CONSTRAINT mfa_recovery_codes_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: milestones milestones_application_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.milestones
    ADD CONSTRAINT milestones_application_id_foreign FOREIGN KEY (application_id) REFERENCES public.university_applications(id) ON DELETE CASCADE;


--
-- Name: milestones milestones_funding_released_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.milestones
    ADD CONSTRAINT milestones_funding_released_by_foreign FOREIGN KEY (funding_released_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: milestones milestones_reviewed_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.milestones
    ADD CONSTRAINT milestones_reviewed_by_foreign FOREIGN KEY (reviewed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: newsletter_drafts newsletter_drafts_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.newsletter_drafts
    ADD CONSTRAINT newsletter_drafts_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: newsletter_drafts newsletter_drafts_updated_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.newsletter_drafts
    ADD CONSTRAINT newsletter_drafts_updated_by_foreign FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: partners partners_contact_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partners
    ADD CONSTRAINT partners_contact_id_foreign FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL;


--
-- Name: partners partners_logo_photo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partners
    ADD CONSTRAINT partners_logo_photo_id_foreign FOREIGN KEY (logo_photo_id) REFERENCES public.photos(id) ON DELETE SET NULL;


--
-- Name: photo_consents photo_consents_consent_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photo_consents
    ADD CONSTRAINT photo_consents_consent_id_foreign FOREIGN KEY (consent_id) REFERENCES public.consents(id) ON DELETE CASCADE;


--
-- Name: photo_consents photo_consents_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photo_consents
    ADD CONSTRAINT photo_consents_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: photo_consents photo_consents_photo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photo_consents
    ADD CONSTRAINT photo_consents_photo_id_foreign FOREIGN KEY (photo_id) REFERENCES public.photos(id) ON DELETE CASCADE;


--
-- Name: photos photos_business_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_business_id_foreign FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE SET NULL;


--
-- Name: photos photos_consent_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_consent_id_foreign FOREIGN KEY (consent_id) REFERENCES public.consents(id) ON DELETE SET NULL;


--
-- Name: photos photos_field_entry_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_field_entry_id_foreign FOREIGN KEY (field_entry_id) REFERENCES public.field_entries(id) ON DELETE SET NULL;


--
-- Name: photos photos_project_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_project_id_foreign FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;


--
-- Name: photos photos_story_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_story_id_foreign FOREIGN KEY (story_id) REFERENCES public.stories(id) ON DELETE SET NULL;


--
-- Name: photos photos_uploaded_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_uploaded_by_foreign FOREIGN KEY (uploaded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: pillar_goals pillar_goals_pillar_key_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pillar_goals
    ADD CONSTRAINT pillar_goals_pillar_key_foreign FOREIGN KEY (pillar_key) REFERENCES public.pillars(key) ON DELETE CASCADE;


--
-- Name: progress_reports progress_reports_milestone_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.progress_reports
    ADD CONSTRAINT progress_reports_milestone_id_foreign FOREIGN KEY (milestone_id) REFERENCES public.milestones(id) ON DELETE CASCADE;


--
-- Name: progress_reports progress_reports_recorded_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.progress_reports
    ADD CONSTRAINT progress_reports_recorded_by_foreign FOREIGN KEY (recorded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: progress_reports progress_reports_reviewed_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.progress_reports
    ADD CONSTRAINT progress_reports_reviewed_by_foreign FOREIGN KEY (reviewed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: projects projects_pillar_key_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pillar_key_foreign FOREIGN KEY (pillar_key) REFERENCES public.pillars(key) ON DELETE RESTRICT;


--
-- Name: reply_drafts reply_drafts_contact_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reply_drafts
    ADD CONSTRAINT reply_drafts_contact_id_foreign FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: reply_drafts reply_drafts_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reply_drafts
    ADD CONSTRAINT reply_drafts_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: reply_drafts reply_drafts_inquiry_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reply_drafts
    ADD CONSTRAINT reply_drafts_inquiry_id_foreign FOREIGN KEY (inquiry_id) REFERENCES public.inquiries(id) ON DELETE SET NULL;


--
-- Name: reply_drafts reply_drafts_sent_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reply_drafts
    ADD CONSTRAINT reply_drafts_sent_by_foreign FOREIGN KEY (sent_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: result_sources result_sources_field_entry_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_sources
    ADD CONSTRAINT result_sources_field_entry_id_foreign FOREIGN KEY (field_entry_id) REFERENCES public.field_entries(id) ON DELETE CASCADE;


--
-- Name: result_sources result_sources_result_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_sources
    ADD CONSTRAINT result_sources_result_id_foreign FOREIGN KEY (result_id) REFERENCES public.headline_results(id) ON DELETE CASCADE;


--
-- Name: spending_breakdown_lines spending_breakdown_lines_breakdown_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spending_breakdown_lines
    ADD CONSTRAINT spending_breakdown_lines_breakdown_id_foreign FOREIGN KEY (breakdown_id) REFERENCES public.spending_breakdowns(id) ON DELETE CASCADE;


--
-- Name: spending_breakdowns spending_breakdowns_source_document_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spending_breakdowns
    ADD CONSTRAINT spending_breakdowns_source_document_id_foreign FOREIGN KEY (source_document_id) REFERENCES public.documents(id) ON DELETE SET NULL;


--
-- Name: stories stories_consent_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stories
    ADD CONSTRAINT stories_consent_id_foreign FOREIGN KEY (consent_id) REFERENCES public.consents(id) ON DELETE SET NULL;


--
-- Name: stories stories_pillar_key_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stories
    ADD CONSTRAINT stories_pillar_key_foreign FOREIGN KEY (pillar_key) REFERENCES public.pillars(key) ON DELETE SET NULL;


--
-- Name: stories stories_project_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stories
    ADD CONSTRAINT stories_project_id_foreign FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;


--
-- Name: triage_decisions triage_decisions_contact_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.triage_decisions
    ADD CONSTRAINT triage_decisions_contact_id_foreign FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL;


--
-- Name: triage_decisions triage_decisions_decided_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.triage_decisions
    ADD CONSTRAINT triage_decisions_decided_by_foreign FOREIGN KEY (decided_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: triage_decisions triage_decisions_inquiry_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.triage_decisions
    ADD CONSTRAINT triage_decisions_inquiry_id_foreign FOREIGN KEY (inquiry_id) REFERENCES public.inquiries(id) ON DELETE SET NULL;


--
-- Name: university_applications university_applications_approved_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_applications
    ADD CONSTRAINT university_applications_approved_by_foreign FOREIGN KEY (approved_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: university_applications university_applications_contact_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_applications
    ADD CONSTRAINT university_applications_contact_id_foreign FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE RESTRICT;


--
-- Name: university_applications university_applications_problem_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_applications
    ADD CONSTRAINT university_applications_problem_id_foreign FOREIGN KEY (problem_id) REFERENCES public.university_problems(id) ON DELETE RESTRICT;


--
-- Name: university_problems university_problems_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_problems
    ADD CONSTRAINT university_problems_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: university_problems university_problems_pillar_key_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_problems
    ADD CONSTRAINT university_problems_pillar_key_foreign FOREIGN KEY (pillar_key) REFERENCES public.pillars(key) ON DELETE SET NULL;


--
-- Name: university_problems university_problems_project_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.university_problems
    ADD CONSTRAINT university_problems_project_id_foreign FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;


--
-- Name: user_audit_log user_audit_log_actor_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_audit_log
    ADD CONSTRAINT user_audit_log_actor_id_foreign FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: user_audit_log user_audit_log_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_audit_log
    ADD CONSTRAINT user_audit_log_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--



--
-- Reference data: the three SRCA pillars (inserted by migration 20261202000000)
--

INSERT INTO public.pillars (key, label, short_label, icon, body, sort_order, published_at, created_at, updated_at) VALUES ('education', 'Education', 'Education', 'graduation-cap', 'Tuition, uniforms, books and mentoring for children and youth from nursery to Form 7.', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
INSERT INTO public.pillars (key, label, short_label, icon, body, sort_order, published_at, created_at, updated_at) VALUES ('basic_needs', 'Basic Human Needs', 'Basic needs', 'heart-handshake', 'Home repairs, water tanks and sanitation, and emergency relief for widows, the elderly and families in need.', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
INSERT INTO public.pillars (key, label, short_label, icon, body, sort_order, published_at, created_at, updated_at) VALUES ('jobs', 'Job Creation', 'Jobs', 'hammer', 'Paid work on SRCA projects and support that helps families build lasting self-reliance.', 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

COMMIT;
