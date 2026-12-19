use crate::radio_state::{apply, RadioState};
use futures_util::{SinkExt, StreamExt};
use tokio_tungstenite::tungstenite::Message;
pub async fn run(url: String, mut publish: impl FnMut(&RadioState)) {
    let mut state = RadioState {
        status: "connecting".into(),
        endpoint: url.clone(),
        ..Default::default()
    };
    publish(&state);
    let socket = tokio::time::timeout(
        std::time::Duration::from_secs(8),
        tokio_tungstenite::connect_async(&url),
    )
    .await;
    match socket {
        Ok(Ok((mut ws, _))) => {
            state.status = "connected".into();
            publish(&state);
            while let Some(frame) = ws.next().await {
                match frame {
                    Ok(Message::Text(data)) => {
                        apply(&mut state, &data);
                        publish(&state);
                    }
                    Ok(Message::Ping(_)) => {
                        if let Err(e) = ws.flush().await {
                            state.message = e.to_string();
                            break;
                        }
                    }
                    Ok(Message::Close(_)) => break,
                    Err(e) => {
                        state.message = e.to_string();
                        break;
                    }
                    _ => {}
                }
            }
            state.status = "disconnected".into();
            if state.message.is_empty() {
                state.message = "TCI connection closed.".into();
            }
        }
        Ok(Err(e)) => {
            state.status = "error".into();
            state.message = e.to_string();
        }
        Err(_) => {
            state.status = "error".into();
            state.message = "Connection timed out.".into();
        }
    }
    state.slices.clear();
    publish(&state);
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mocked_tci_connection() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        runtime.block_on(async {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let address = listener.local_addr().unwrap();
            let server = tokio::spawn(async move {
                let (stream, _) = listener.accept().await.unwrap();
                let mut ws = tokio_tungstenite::accept_async(stream).await.unwrap();
                ws.send(Message::Text(
                    "vfo:0,0,14250000;modulation:0,USB;vfo:1,0,7074000;modulation:1,DIGU;".into(),
                ))
                .await
                .unwrap();
                ws.close(None).await.unwrap();
            });
            let mut snapshots = Vec::new();
            tokio::time::timeout(
                std::time::Duration::from_secs(5),
                run(format!("ws://{address}"), |state| {
                    snapshots.push(state.clone())
                }),
            )
            .await
            .unwrap();
            server.await.unwrap();
            assert!(snapshots.iter().any(|s| s.status == "connected"
                && s.slices.get(&0).and_then(|x| x.freq_hz) == Some(14_250_000)
                && s.slices.get(&1).and_then(|x| x.mode.as_deref()) == Some("DIGU")));
            assert_eq!(snapshots.last().unwrap().status, "disconnected");
            assert!(snapshots.last().unwrap().slices.is_empty());
        });
    }
}
