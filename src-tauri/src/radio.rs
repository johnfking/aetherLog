pub use aetherlog::radio_state::RadioState;
use tauri::{AppHandle, Emitter};
pub fn publish(app: &AppHandle, state: &RadioState) {
    let _ = app.emit("radio-state", state);
}
pub async fn run(app: AppHandle, url: String) {
    aetherlog::radio_client::run(url, |state| publish(&app, state)).await;
}
