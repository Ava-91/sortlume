use rusqlite::{Connection, TransactionBehavior};

const CURRENT_SCHEMA_VERSION: i64 = 1;

pub fn migrate_database(connection: &mut Connection) -> Result<(), String> {
    let version: i64 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|error| format!("Could not read database schema version: {error}"))?;

    if version > CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "This Sortlume database uses a newer schema version ({version}). Update Sortlume before opening this data."
        ));
    }

    if version == CURRENT_SCHEMA_VERSION {
        return Ok(());
    }

    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("Could not begin database migration: {error}"))?;

    transaction.execute_batch(
        "CREATE TABLE IF NOT EXISTS operations (
           id INTEGER PRIMARY KEY AUTOINCREMENT,
           source TEXT NOT NULL,
           destination TEXT NOT NULL,
           file_name TEXT NOT NULL,
           status TEXT NOT NULL DEFAULT 'moved',
           created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
         );
         CREATE INDEX IF NOT EXISTS idx_operations_status_id
           ON operations(status, id);
         CREATE TABLE IF NOT EXISTS organizing_rules (
           id INTEGER PRIMARY KEY AUTOINCREMENT,
           name TEXT NOT NULL UNIQUE,
           extensions TEXT NOT NULL,
           priority INTEGER NOT NULL DEFAULT 0
         );",
    ).map_err(|error| format!("Could not create database schema: {error}"))?;

    transaction
        .pragma_update(None, "user_version", CURRENT_SCHEMA_VERSION)
        .map_err(|error| format!("Could not record database schema version: {error}"))?;

    transaction
        .commit()
        .map_err(|error| format!("Could not finish database migration: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_an_empty_database_and_is_idempotent() {
        let mut db = Connection::open_in_memory().expect("in-memory database");
        migrate_database(&mut db).expect("first migration");
        migrate_database(&mut db).expect("second migration");

        let version: i64 = db
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("schema version");
        assert_eq!(version, CURRENT_SCHEMA_VERSION);

        let count: i64 = db
            .query_row("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('operations','organizing_rules')", [], |row| row.get(0))
            .expect("schema tables");
        assert_eq!(count, 2);
    }

    #[test]
    fn preserves_existing_legacy_tables_and_history() {
        let mut db = Connection::open_in_memory().expect("in-memory database");
        db.execute_batch(
            "CREATE TABLE operations (
               id INTEGER PRIMARY KEY AUTOINCREMENT,
               source TEXT NOT NULL,
               destination TEXT NOT NULL,
               file_name TEXT NOT NULL,
               status TEXT NOT NULL DEFAULT 'moved',
               created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
             );
             CREATE TABLE organizing_rules (
               id INTEGER PRIMARY KEY AUTOINCREMENT,
               name TEXT NOT NULL UNIQUE,
               extensions TEXT NOT NULL,
               priority INTEGER NOT NULL DEFAULT 0
             );
             INSERT INTO operations(source,destination,file_name,status)
             VALUES ('a','b','file.pdf','moved');",
        ).expect("legacy schema");

        migrate_database(&mut db).expect("migration");
        let status: String = db.query_row("SELECT status FROM operations WHERE id=1", [], |row| row.get(0)).expect("preserved row");
        assert_eq!(status, "moved");
    }

    #[test]
    fn refuses_a_database_from_a_newer_version() {
        let mut db = Connection::open_in_memory().expect("in-memory database");
        db.pragma_update(None, "user_version", CURRENT_SCHEMA_VERSION + 1).expect("set future version");
        let error = migrate_database(&mut db).expect_err("future schema must be rejected");
        assert!(error.contains("newer schema version"));
    }
}
