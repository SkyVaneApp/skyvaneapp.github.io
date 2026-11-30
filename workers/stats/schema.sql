-- D1-Datenbank „skyvane-stats“ (Bindung DB im Worker).
CREATE TABLE IF NOT EXISTS events (
  ts INTEGER NOT NULL,          -- Millisekunden seit 1970
  kind TEXT NOT NULL,           -- 'download' | 'start'
  app TEXT NOT NULL,            -- z. B. 'flightcoach-android'
  uid TEXT,                     -- zufällige Kennung je Installation (nur bei 'start')
  version TEXT,                 -- „0.6 (6)“
  channel TEXT                  -- appstore | testflight (iOS), NULL = Android-Test-APK
);
CREATE INDEX IF NOT EXISTS events_app_ts ON events (app, ts);
CREATE INDEX IF NOT EXISTS events_uid ON events (uid);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS asc_daily (d TEXT NOT NULL, app TEXT NOT NULL, metric TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (d, app, metric));
