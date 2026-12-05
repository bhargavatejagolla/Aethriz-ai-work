-- =============================================================================
-- Migration: Storage Buckets & RLS Alignment for Doctor Verification & Articles
-- Run in Supabase Dashboard -> SQL Editor on project qdtxawmubszzrsgxlslt
-- =============================================================================

-- 1. Create Supabase Storage Buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'doctor-documents',
  'doctor-documents',
  false,
  10485760,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'article-images',
  'article-images',
  true,
  10485760,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Storage RLS Policies
DROP POLICY IF EXISTS "Doctors upload own verification docs" ON storage.objects;
CREATE POLICY "Doctors upload own verification docs"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'doctor-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Doctors read own verification docs" ON storage.objects;
CREATE POLICY "Doctors read own verification docs"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'doctor-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Public reads article images" ON storage.objects;
CREATE POLICY "Public reads article images"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'article-images');

DROP POLICY IF EXISTS "Authenticated doctors upload article images" ON storage.objects;
CREATE POLICY "Authenticated doctors upload article images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'article-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 3. Align website.articles & website.article_reviews RLS with doctor_profiles.id
DROP POLICY IF EXISTS "Public reads published articles" ON website.articles;
CREATE POLICY "Public reads published articles"
  ON website.articles FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    OR auth.uid() = doctor_id
    OR EXISTS (
      SELECT 1 FROM website.doctor_profiles dp
      WHERE dp.user_id = auth.uid() AND dp.id = articles.doctor_id
    )
  );

DROP POLICY IF EXISTS "Doctors submit articles" ON website.articles;
CREATE POLICY "Doctors submit articles"
  ON website.articles FOR INSERT TO authenticated
  WITH CHECK (
    status = 'pending'
    AND EXISTS (
      SELECT 1 FROM website.doctor_profiles dp
      WHERE dp.user_id = auth.uid()
        AND dp.verification_status = 'verified'
        AND (dp.id = articles.doctor_id OR dp.user_id = articles.doctor_id)
    )
  );

DROP POLICY IF EXISTS "Doctors read reviews for own articles" ON website.article_reviews;
CREATE POLICY "Doctors read reviews for own articles"
  ON website.article_reviews FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM website.articles a
      JOIN website.doctor_profiles dp ON (dp.id = a.doctor_id OR dp.user_id = a.doctor_id)
      WHERE a.id = article_reviews.article_id AND dp.user_id = auth.uid()
    )
  );
