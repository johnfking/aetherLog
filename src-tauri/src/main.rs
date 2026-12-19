#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod radio;
use aetherlog::{adif, error, open_db, validate, Qso, INSERT};
use serde::Serialize;
use sqlx::SqlitePool;
use tauri::{Manager, State};
use tokio::sync::Mutex;
use tokio::task::JoinHandle;
struct AppState {
    db: SqlitePool,
    radio: Mutex<Option<JoinHandle<()>>>,
}
#[tauri::command]
async fn list_qsos(state: State<'_, AppState>) -> Result<Vec<Qso>, String> {
    sqlx::query_as::<_, Qso>("SELECT * FROM qsos ORDER BY utc DESC,id DESC")
        .fetch_all(&state.db)
        .await
        .map_err(error)
}
#[tauri::command]
async fn save_qso(state: State<'_, AppState>, qso: Qso) -> Result<i64, String> {
    let q = validate(qso)?;
    if let Some(id) = q.id {
        let result=sqlx::query("UPDATE qsos SET call=?,utc=?,freq_hz=?,band=?,mode=?,rst_sent=?,rst_received=?,name=?,grid=?,notes=? WHERE id=?")
        .bind(q.call).bind(q.utc).bind(q.freq_hz).bind(q.band).bind(q.mode).bind(q.rst_sent).bind(q.rst_received).bind(q.name).bind(q.grid).bind(q.notes).bind(id).execute(&state.db).await.map_err(error)?;
        if result.rows_affected() == 0 {
            return Err("Contact no longer exists.".into());
        }
        Ok(id)
    } else {
        let result = sqlx::query(INSERT)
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
            .execute(&state.db)
            .await
            .map_err(error)?;
        Ok(result.last_insert_rowid())
    }
}
#[tauri::command]
async fn delete_qso(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    sqlx::query("DELETE FROM qsos WHERE id=?")
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(error)?;
    Ok(())
}
#[derive(Serialize)]
struct ImportResult {
    imported: usize,
    duplicates: usize,
}
#[tauri::command]
async fn import_adif(state: State<'_, AppState>, text: String) -> Result<ImportResult, String> {
    let records = adif::parse(&text)?;
    let mut result = ImportResult {
        imported: 0,
        duplicates: 0,
    };
    let mut tx = state.db.begin().await.map_err(error)?;
    for q in records {
        let q = validate(q)?;
        let exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM qsos WHERE call=? AND utc=? AND freq_hz=? AND mode=?",
        )
        .bind(&q.call)
        .bind(&q.utc)
        .bind(q.freq_hz)
        .bind(&q.mode)
        .fetch_one(&mut *tx)
        .await
        .map_err(error)?;
        if exists > 0 {
            result.duplicates += 1;
            continue;
        }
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
            .execute(&mut *tx)
            .await
            .map_err(error)?;
        result.imported += 1;
    }
    tx.commit().await.map_err(error)?;
    Ok(result)
}
#[tauri::command]
async fn export_adif(state: State<'_, AppState>, path: String) -> Result<(), String> {
    if !path.to_ascii_lowercase().ends_with(".adi") && !path.to_ascii_lowercase().ends_with(".adif")
    {
        return Err("Choose a .adi or .adif file.".into());
    }
    let qsos = list_qsos(state).await?;
    std::fs::write(path, adif::encode(&qsos)).map_err(error)
}
#[tauri::command]
async fn connect_radio(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    host: String,
    port: u16,
) -> Result<(), String> {
    let host = host.trim();
    if host.is_empty()
        || port == 0
        || !host.bytes().all(|b| {
            b.is_ascii_alphanumeric()
                || b == b'.'
                || b == b'-'
                || b == b':'
                || b == b'['
                || b == b']'
        })
    {
        return Err("Enter a valid host and port.".into());
    }
    let host = if host.contains(':') && !host.starts_with('[') {
        format!("[{host}]")
    } else {
        host.to_string()
    };
    let url = format!("ws://{host}:{port}");
    let mut task = state.radio.lock().await;
    if let Some(old) = task.take() {
        old.abort();
        let _ = old.await;
    }
    *task = Some(tokio::spawn(radio::run(app, url)));
    Ok(())
}
#[tauri::command]
async fn disconnect_radio(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let mut task = state.radio.lock().await;
    if let Some(old) = task.take() {
        old.abort();
        let _ = old.await;
    }
    radio::publish(&app, &radio::RadioState::default());
    Ok(())
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = tauri::async_runtime::block_on(open_db(&dir.join("logbook.sqlite")))
                .map_err(std::io::Error::other)?;
            app.manage(AppState {
                db,
                radio: Mutex::new(None),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_qsos,
            save_qso,
            delete_qso,
            import_adif,
            export_adif,
            connect_radio,
            disconnect_radio
        ])
        .run(tauri::generate_context!())
        .expect("AetherLog failed to launch");
}
