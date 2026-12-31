-- NOT YET APPLIED.
--
-- Any signed-in user could insert their own "pending" doctor profile straight from the browser, which
-- opened the doctor workspace and put them in the admin approval queue. Only accounts registered as
-- doctors may now. website.users.role cannot be changed by its owner, so it can be trusted here.
DROP POLICY IF EXISTS "Doctors insert own unverified profile" ON website.doctor_profiles;
CREATE POLICY "Doctors insert own unverified profile"
  ON website.doctor_profiles FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND verification_status = 'pending'
    AND EXISTS (SELECT 1 FROM website.users u WHERE u.id = auth.uid() AND u.role = 'doctor')
  );
