-- NOT YET APPLIED. Before running:
--   1. Deploy the website code that serves the clinician directory from /api/doctors.
--   2. Confirm the mobile app does not read website.doctor_profiles or write website.appointments
--      directly. If it does, move it to the website API first, or this migration will break it.

-- Clinician rows hold phone numbers and licence file paths: only the clinician may read their own row.
-- Public listings are served by the website API with the service role.
REVOKE SELECT ON website.doctor_profiles FROM anon;
DROP POLICY IF EXISTS "Public views verified doctors" ON website.doctor_profiles;
DROP POLICY IF EXISTS "Doctors read own profile" ON website.doctor_profiles;
CREATE POLICY "Doctors read own profile"
  ON website.doctor_profiles FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Appointments are created and changed only by the website API, which enforces clinic hours,
-- overlaps, approval and call records.
DROP POLICY IF EXISTS "Patients book appointments" ON website.appointments;
DROP POLICY IF EXISTS "Participants update own appointments" ON website.appointments;
REVOKE INSERT, UPDATE, DELETE ON website.appointments FROM authenticated;

-- A suspended account must not be able to switch itself back on through the database API.
DROP POLICY IF EXISTS "Users update own website user row" ON website.users;
CREATE POLICY "Users update own website user row"
  ON website.users FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT u.role FROM website.users u WHERE u.id = auth.uid())
    AND status IS NOT DISTINCT FROM (SELECT u.status FROM website.users u WHERE u.id = auth.uid())
  );
