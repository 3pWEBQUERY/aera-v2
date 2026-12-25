-- Der Ausschnitt gehört zum Bild. Die vollständige Ansicht bleibt für spätere Änderungen erhalten.
ALTER TABLE media_assets ADD COLUMN avatar_crop jsonb;
ALTER TABLE media_variants DROP CONSTRAINT media_variants_kind_check,
  ADD CONSTRAINT media_variants_kind_check CHECK (kind IN (
    'thumbnail', 'display', 'blur_light', 'blur_medium', 'blur_strong', 'poster', 'og_image', 'preview_clip', 'avatar'
  ));

-- SVG-Logos werden vor dem Upload als transparentes PNG exportiert.
ALTER TABLE themes
  ADD COLUMN logo_is_svg boolean NOT NULL DEFAULT false,
  ADD COLUMN logo_color text,
  ADD CONSTRAINT themes_logo_color_check CHECK (logo_color IS NULL OR (logo_is_svg AND logo_color ~ '^#[0-9a-f]{6}$'));
