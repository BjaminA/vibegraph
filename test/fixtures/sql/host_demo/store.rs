pub fn save_total(conn: &rusqlite::Connection, id: i64, total: i64) -> rusqlite::Result<usize> {
    conn.execute("UPDATE orders SET total = ?1 WHERE id = ?2", rusqlite::params![total, id])
}

pub async fn load(pool: &sqlx::PgPool, id: i64) {
    let row = sqlx::query!("SELECT id, total FROM orders WHERE id = $1", id).fetch_one(pool).await;
}
