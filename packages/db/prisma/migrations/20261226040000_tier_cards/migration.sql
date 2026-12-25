-- Der Ausschnitt gehört zur Stufe, auch wenn mehrere Karten dasselbe Bild verwenden.
ALTER TABLE tiers
  ADD COLUMN trial_text text CHECK (char_length(trial_text) BETWEEN 1 AND 180),
  ADD COLUMN image_media_id uuid,
  ADD COLUMN image_placement text NOT NULL DEFAULT 'top' CHECK (image_placement IN ('top', 'background')),
  ADD COLUMN image_x double precision NOT NULL DEFAULT 50 CHECK (image_x BETWEEN 0 AND 100),
  ADD COLUMN image_y double precision NOT NULL DEFAULT 50 CHECK (image_y BETWEEN 0 AND 100),
  ADD COLUMN image_zoom smallint NOT NULL DEFAULT 100 CHECK (image_zoom BETWEEN 100 AND 400),
  ADD FOREIGN KEY (creator_id, image_media_id) REFERENCES media_assets (creator_id, id);
