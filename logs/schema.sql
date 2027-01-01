CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, dev TEXT, build TEXT, started INTEGER, last INTEGER, keep INTEGER, summary TEXT, seq INTEGER, bytes INTEGER);
CREATE TABLE IF NOT EXISTS chunks(session TEXT, seq INTEGER, at INTEGER, data TEXT, bytes INTEGER, PRIMARY KEY(session,seq));
CREATE TABLE IF NOT EXISTS pics(session TEXT, seq INTEGER, at INTEGER, jpg TEXT, bytes INTEGER, PRIMARY KEY(session,seq));
