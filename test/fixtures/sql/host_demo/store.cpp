#include <sqlite3.h>

int init(sqlite3* db) {
  char* err = nullptr;
  int rc = sqlite3_exec(db, "CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)", nullptr, nullptr, &err);
  sqlite3_exec(db, "INSERT OR REPLACE INTO kv (k, v) VALUES ('mode', 'live')", nullptr, nullptr, &err);
  return rc;
}
