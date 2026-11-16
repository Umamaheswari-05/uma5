/*
# Create chat_messages table (single-tenant, no auth)

1. Purpose
   - Persist AI Chat conversation messages so a user's chat history survives
     page reloads and browser restarts. Replaces the previous localStorage-only
     storage with durable server-side storage in Supabase.

2. New Tables
   - `chat_messages`
     - `id` (uuid, primary key) — unique row id
     - `session_id` (text, not null) — per-browser chat session identifier
       stored in localStorage; groups all messages belonging to one conversation
     - `role` (text, not null) — either 'user' or 'assistant'
     - `content` (text, not null) — the message text
     - `created_at` (timestamptz, default now()) — when the message was stored
   - Indexed on `(session_id, created_at)` for fast ordered retrieval of a
     session's message history.

3. Security
   - Enable RLS on `chat_messages`.
   - This app has NO sign-in screen, so the frontend always talks to Supabase
     as the `anon` role. Policies MUST allow `anon` (TO anon, authenticated)
     or the app would see zero rows.
   - Anyone can read/insert/update/delete rows for any session_id. This is
     acceptable for a single-tenant, no-auth public chat app where the
     conversation history is intentionally shared/public per browser session.
     The session_id itself is a random UUID generated client-side and stored
     in localStorage; it acts as a soft privacy boundary, not a security one.

4. Important Notes
   - No `user_id` / `auth.uid()` because there is no sign-in flow.
   - `USING (true)` / `WITH CHECK (true)` is intentional and documented:
     the data is a single-tenant shared chat log, not multi-user private data.
   - If sign-in is added later, add a `user_id` column and replace these
     policies with owner-scoped checks.
*/

CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_messages_session_created_idx
  ON chat_messages (session_id, created_at);

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_chat_messages" ON chat_messages;
CREATE POLICY "anon_select_chat_messages" ON chat_messages FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_chat_messages" ON chat_messages;
CREATE POLICY "anon_insert_chat_messages" ON chat_messages FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_chat_messages" ON chat_messages;
CREATE POLICY "anon_update_chat_messages" ON chat_messages FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_chat_messages" ON chat_messages;
CREATE POLICY "anon_delete_chat_messages" ON chat_messages FOR DELETE
  TO anon, authenticated USING (true);
