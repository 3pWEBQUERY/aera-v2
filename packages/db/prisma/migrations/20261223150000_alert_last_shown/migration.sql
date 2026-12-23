-- Wann eine Alert-Quelle zuletzt etwas gezeigt hat, damit das Studio den Zustand nennen kann. [SW-1]
alter table alert_widgets add column last_shown_at timestamptz;
