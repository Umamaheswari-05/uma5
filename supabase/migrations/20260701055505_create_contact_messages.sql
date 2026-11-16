/*
# Create contact_messages table (single-tenant, no auth)

1. Purpose
   - Store contact form submissions from the Contact page so messages
     persist in the database instead of being simulated with a timeout.

2. New Tables
   - `contact_messages`
     - `id` (uuid, primary key) — unique row id
     - `name` (text, not null) — sender's name
     - `email` (text, not null) — sender's email address
     - `subject` (text, not null) — topic category (feedback, bug, etc.)
     - `message` (text, not null) — the message body
     - `created_at` (timestamptz, default now()) — submission timestamp

3. Security
   - Enable RLS on `contact_messages`.
   - This app has NO sign-in screen, so the frontend always talks to
     Supabase as the `anon` role. An INSERT policy scoped to
     `TO anon, authenticated` is required so the anon-key client can
     submit the form.
   - Only INSERT is allowed from the client — no SELECT, UPDATE, or
     DELETE. Contact submissions are write-only from the public frontend;
     reading and managing them would be done through the Supabase
     dashboard or a future admin panel with a higher-privilege key.
   - `WITH CHECK (true)` on the INSERT policy is acceptable here because
     the table is a public submission inbox — any visitor may submit a
     contact message. There is no ownership concept to enforce.

4. Important Notes
   - No `user_id` / `auth.uid()` because there is no sign-in flow.
   - If an admin panel is added later, add SELECT policies scoped to
     `authenticated` or a service role, not to `anon`.
*/

CREATE TABLE IF NOT EXISTS contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_insert_contact_messages" ON contact_messages;
CREATE POLICY "anon_insert_contact_messages" ON contact_messages FOR INSERT
  TO anon, authenticated WITH CHECK (true);
