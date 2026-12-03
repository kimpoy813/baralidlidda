BEGIN;
CREATE TABLE IF NOT EXISTS barangays (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL UNIQUE, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS users (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL,
 password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('SUPER_ADMIN','BARANGAY_ADMIN','RESIDENT')),
 barangay_id bigint REFERENCES barangays(id), active boolean NOT NULL DEFAULT true,
 contact text NOT NULL DEFAULT '', address text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((role='SUPER_ADMIN' AND barangay_id IS NULL) OR (role<>'SUPER_ADMIN' AND barangay_id IS NOT NULL)),
 UNIQUE(id,barangay_id)
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash text PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_attempts (
 key text PRIMARY KEY, attempts integer NOT NULL, window_start timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS categories (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL UNIQUE, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS personnel (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, barangay_id bigint NOT NULL REFERENCES barangays(id),
 name text NOT NULL, designation text NOT NULL, active boolean NOT NULL DEFAULT true,
 UNIQUE(id,barangay_id)
);
CREATE TABLE IF NOT EXISTS complaints (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tracking text NOT NULL UNIQUE,
 barangay_id bigint NOT NULL REFERENCES barangays(id), resident_id bigint,
 recorded_by bigint NOT NULL REFERENCES users(id), category_id bigint NOT NULL REFERENCES categories(id),
 channel text NOT NULL CHECK(channel IN ('ONLINE','WALK_IN')), title text NOT NULL, description text NOT NULL,
 complainant text NOT NULL, contact text NOT NULL DEFAULT '', location text NOT NULL DEFAULT '', incident_date date,
 status text NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN ('SUBMITTED','UNDER_REVIEW','ASSIGNED','IN_PROGRESS','AWAITING_INFO','REFERRED','REJECTED','WITHDRAWN','RESOLVED','CLOSED','REOPENED')),
 assigned_id bigint, filed_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz, closed_at timestamptz, UNIQUE(id,barangay_id),
 FOREIGN KEY(resident_id,barangay_id) REFERENCES users(id,barangay_id),
 FOREIGN KEY(assigned_id,barangay_id) REFERENCES personnel(id,barangay_id),
 CHECK(channel<>'ONLINE' OR resident_id IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS complaint_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, complaint_id bigint NOT NULL,
 barangay_id bigint NOT NULL, actor_id bigint NOT NULL REFERENCES users(id),
 kind text NOT NULL, previous_status text, new_status text, personnel_id bigint,
 public_note text NOT NULL DEFAULT '', private_note text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(complaint_id,barangay_id) REFERENCES complaints(id,barangay_id),
 FOREIGN KEY(personnel_id,barangay_id) REFERENCES personnel(id,barangay_id)
);
CREATE TABLE IF NOT EXISTS attachments (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, complaint_id bigint NOT NULL, barangay_id bigint NOT NULL,
 uploaded_by bigint NOT NULL REFERENCES users(id), name text NOT NULL, mime text NOT NULL,
 data bytea NOT NULL CHECK(octet_length(data)<=3145728), created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(complaint_id,barangay_id) REFERENCES complaints(id,barangay_id)
);
CREATE TABLE IF NOT EXISTS notifications (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, recipient_id bigint NOT NULL REFERENCES users(id),
 complaint_id bigint REFERENCES complaints(id), message text NOT NULL, read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id bigint REFERENCES users(id),
 barangay_id bigint REFERENCES barangays(id), action text NOT NULL, entity_id bigint,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS oversight_permissions (
 barangay_id bigint PRIMARY KEY REFERENCES barangays(id), allow_status_details boolean NOT NULL DEFAULT false
);
ALTER TABLE complaints ADD COLUMN IF NOT EXISTS request_key text;
CREATE UNIQUE INDEX IF NOT EXISTS complaints_submission_key ON complaints(recorded_by,request_key);
CREATE INDEX IF NOT EXISTS complaints_barangay_date ON complaints(barangay_id,filed_at DESC);
CREATE INDEX IF NOT EXISTS complaints_resident ON complaints(resident_id,filed_at DESC);
CREATE INDEX IF NOT EXISTS events_complaint ON complaint_events(complaint_id,created_at);
CREATE INDEX IF NOT EXISTS notifications_recipient ON notifications(recipient_id,created_at DESC);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS audit_barangay ON audit_logs(barangay_id,created_at DESC);
INSERT INTO categories(name) VALUES ('Road and infrastructure'),('Waste management and sanitation'),('Water and drainage'),('Public facilities'),('Environmental concerns'),('Peace and order'),('Neighborhood concerns'),('Other concerns') ON CONFLICT DO NOTHING;
COMMIT;
