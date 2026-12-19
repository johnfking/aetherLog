pub mod adif;
pub mod radio_client;
pub mod radio_state;
use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};
use sqlx::{
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
    SqlitePool,
};
use std::path::Path;
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Qso {
    pub id: Option<i64>,
    pub call: String,
    pub utc: String,
    pub freq_hz: i64,
    pub band: String,
    pub mode: String,
    pub rst_sent: String,
    pub rst_received: String,
    pub name: String,
    pub grid: String,
    pub notes: String,
}
pub fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub fn validate(mut q: Qso) -> Result<Qso, String> {
    q.call = q.call.trim().to_ascii_uppercase();
    if q.call.is_empty()
        || q.call.len() > 20
        || !q
            .call
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'/')
    {
        return Err("Enter a valid callsign.".into());
    }
    if q.freq_hz <= 0 || q.freq_hz > 300_000_000_000 {
        return Err("Enter a valid frequency.".into());
    }
    NaiveDateTime::parse_from_str(&q.utc, "%Y-%m-%dT%H:%M:%S")
        .map_err(|_| "UTC date/time must include seconds".to_string())?;
    q.band = radio_state::band(q.freq_hz).into();
    q.mode = q.mode.trim().to_ascii_uppercase();
    if q.mode.is_empty() || q.mode.len() > 20 {
        return Err("Enter a mode.".into());
    }
    q.grid = q.grid.trim().to_ascii_uppercase();
    if q.notes.len() > 4000 {
        return Err("Notes are limited to 4000 bytes.".into());
    }
    Ok(q)
}
pub const INSERT: &str="INSERT INTO qsos (call,utc,freq_hz,band,mode,rst_sent,rst_received,name,grid,notes) VALUES (?,?,?,?,?,?,?,?,?,?)";
pub async fn open_db(path: &Path) -> Result<SqlitePool, String> {
    let db = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(if path == Path::new(":memory:") {
            SqliteConnectOptions::new().in_memory(true)
        } else {
            SqliteConnectOptions::new()
                .filename(path)
                .create_if_missing(true)
        })
        .await
        .map_err(error)?;
    sqlx::query("CREATE TABLE IF NOT EXISTS qsos (id INTEGER PRIMARY KEY, call TEXT NOT NULL, utc TEXT NOT NULL, freq_hz INTEGER NOT NULL, band TEXT NOT NULL, mode TEXT NOT NULL, rst_sent TEXT NOT NULL, rst_received TEXT NOT NULL, name TEXT NOT NULL, grid TEXT NOT NULL, notes TEXT NOT NULL)").execute(&db).await.map_err(error)?;
    sqlx::query("CREATE INDEX IF NOT EXISTS qso_utc ON qsos(utc DESC)")
        .execute(&db)
        .await
        .map_err(error)?;
    Ok(db)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validate_and_insert() {
        let r = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        r.block_on(async {
            let db = open_db(Path::new(":memory:")).await.unwrap();
            let q = validate(Qso {
                id: None,
                call: " w1abc ".into(),
                utc: "2026-12-18T13:12:00".into(),
                freq_hz: 14_250_000,
                band: "".into(),
                mode: "usb".into(),
                rst_sent: "59".into(),
                rst_received: "59".into(),
                name: "".into(),
                grid: "fm19".into(),
                notes: "".into(),
            })
            .unwrap();
            assert_eq!(q.band, "20m");
            assert_eq!(q.call, "W1ABC");
            sqlx::query(INSERT)
                .bind(q.call)
                .bind(q.utc)
                .bind(q.freq_hz)
                .bind(q.band)
                .bind(q.mode)
                .bind(q.rst_sent)
                .bind(q.rst_received)
                .bind(q.name)
                .bind(q.grid)
                .bind(q.notes)
                .execute(&db)
                .await
                .unwrap();
            let rows = sqlx::query_as::<_, Qso>("SELECT * FROM qsos")
                .fetch_all(&db)
                .await
                .unwrap();
            assert_eq!(rows[0].grid, "FM19");
        })
    }
}
