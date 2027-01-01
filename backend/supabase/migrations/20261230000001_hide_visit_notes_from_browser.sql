-- NOT YET APPLIED. Before running:
--   1. Confirm the mobile app does not read website.appointments.notes, or use select=* on that table,
--      with a signed-in user's token. Either would start failing with "permission denied".
--   2. Also apply 20261224000003_website_access_lockdown.sql, which stops browsers writing visits.
--
-- appointments.notes holds the doctor's private visit notes and the call record next to the booking
-- text, and the row policy let a patient read all of it. The website reads visits only through its own
-- API (service role), so signed-in users keep the other columns, which the access rules on the patient
-- tables also need, and lose the notes.
REVOKE SELECT ON website.appointments FROM authenticated;
GRANT SELECT (id, patient_id, doctor_id, appointment_date, status, type, created_at, updated_at)
  ON website.appointments TO authenticated;
