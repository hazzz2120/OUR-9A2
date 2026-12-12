CREATE TABLE IF NOT EXISTS banned_ips (
    ip TEXT PRIMARY KEY,
    reason TEXT,
    banned_at TEXT NOT NULL,
    expires_at TEXT,
    permanent INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_banned_ips_banned_at
ON banned_ips(banned_at DESC);

CREATE TABLE IF NOT EXISTS security_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    warn_threshold INTEGER NOT NULL DEFAULT 30,
    critical_threshold INTEGER NOT NULL DEFAULT 200,
    auto_ban_threshold INTEGER NOT NULL DEFAULT 1000,
    auto_ban_permanent INTEGER NOT NULL DEFAULT 1
);

INSERT OR IGNORE INTO security_config (
    id,
    warn_threshold,
    critical_threshold,
    auto_ban_threshold,
    auto_ban_permanent
)
VALUES (1, 30, 200, 1000, 1);

CREATE TABLE IF NOT EXISTS security_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip TEXT NOT NULL,
    event_type TEXT NOT NULL,
    request_count INTEGER NOT NULL,
    window_seconds INTEGER NOT NULL,
    detected_at TEXT NOT NULL,
    window_key TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_security_events_dedup
ON security_events(ip, event_type, window_key);
