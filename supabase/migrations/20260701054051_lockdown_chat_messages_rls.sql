/*
# Lock down chat_messages RLS policies

1. Purpose
   - Remove the permissive `USING (true)` / `WITH CHECK (true)` policies on
     `chat_messages` that were flagged by the security scanner. Those policies
     allowed any client (anon, authenticated) to insert, update, and delete
     any row in the table, effectively bypassing row-level security.

2. Security changes
   - DROP the four existing policies on `chat_messages`:
     - anon_select_chat_messages
     - anon_insert_chat_messages
     - anon_update_chat_messages
     - anon_delete_chat_messages
   - Leave RLS ENABLED on the table. With no policies, the anon and
     authenticated roles have NO direct access to the table — all reads and
     writes are performed by the `ai-chat` edge function using the service
     role key, which bypasses RLS. The edge function validates every input
     (session_id format, role, content length) before touching the table.
   - Do NOT add any new policies. The frontend no longer talks to the table
     directly; it routes all DB operations (load / insert / clear) through
     the edge function.

3. Important Notes
   - This is a breaking change for any client code that read/wrote the table
     directly via the anon key. The frontend (AIChat.tsx) has been updated to
     call the edge function instead, so no app functionality is lost.
   - The table and its data are preserved — only the policies are dropped.
   - If direct anon read access to history is ever needed again, add a
     scoped SELECT policy (e.g. `USING (session_id = current_setting(...))`)
     rather than `USING (true)`.
*/

DROP POLICY IF EXISTS "anon_select_chat_messages" ON chat_messages;
DROP POLICY IF EXISTS "anon_insert_chat_messages" ON chat_messages;
DROP POLICY IF EXISTS "anon_update_chat_messages" ON chat_messages;
DROP POLICY IF EXISTS "anon_delete_chat_messages" ON chat_messages;
