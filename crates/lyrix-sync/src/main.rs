//! Standalone Lyrix sync server.
//!
//! Environment: PORT (8787), HOST (0.0.0.0), LYRIX_DATA_DIR (./data),
//! LYRIX_JWT_SECRET (generated if unset), LYRIX_CORS_ORIGIN (*), LYRIX_TRUST_PROXY (0).

use lyrix_sync::{load_or_create_secret, start_with_options, ServerConfig, ServerOptions, SERVER_NAME, SERVER_VERSION};
use std::net::SocketAddr;
use std::path::PathBuf;

fn timestamp() -> String {
    let ms = lyrix_sync::auth::now_millis();
    format!("{}.{:03}", ms / 1000, ms % 1000)
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let env = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
    let in_memory = env("LYRIX_IN_MEMORY").as_deref() == Some("1");
    let data_dir = PathBuf::from(env("LYRIX_DATA_DIR").unwrap_or_else(|| "./data".into()));
    if !in_memory {
        std::fs::create_dir_all(&data_dir)?;
    }
    let data_dir = data_dir.canonicalize().unwrap_or(data_dir);

    let secret = match env("LYRIX_JWT_SECRET") {
        Some(s) if s.len() >= 32 => s,
        _ if in_memory => lyrix_sync::auth::random_secret(),
        Some(_) => {
            eprintln!("LYRIX_JWT_SECRET is shorter than 32 characters; using a generated secret instead.");
            load_or_create_secret(&data_dir)?
        }
        None => load_or_create_secret(&data_dir)?,
    };

    let port: u16 = env("PORT").and_then(|p| p.parse().ok()).unwrap_or(8787);
    let host = env("HOST").unwrap_or_else(|| "0.0.0.0".into());
    let bind: SocketAddr = format!("{host}:{port}").parse()?;

    let mut server = start_with_options(
        ServerConfig {
            db_path: data_dir.join("lyrix.db"),
            jwt_secret: secret,
            bind,
            cors_origin: env("LYRIX_CORS_ORIGIN").unwrap_or_else(|| "*".into()),
        },
        ServerOptions {
            trust_proxy: env("LYRIX_TRUST_PROXY").as_deref() == Some("1"),
            auth_rate_limit: env("LYRIX_AUTH_RATE_LIMIT").and_then(|v| v.parse().ok()).unwrap_or(30),
            log: Box::new(|line| println!("{} {line}", timestamp())),
            in_memory,
        },
    )
    .await?;

    println!(
        "{SERVER_NAME} {SERVER_VERSION} listening on http://{} (data: {})",
        server.addr,
        if in_memory { "memory".to_string() } else { data_dir.display().to_string() }
    );
    for ip in lyrix_sync::lan_addresses() {
        println!("  reachable on your network at http://{ip}:{}", server.addr.port());
    }

    let shutdown = server.shutdown_handle();
    tokio::spawn(async move {
        wait_for_signal().await;
        println!("shutting down");
        if let Some(tx) = shutdown {
            let _ = tx.send(());
        }
    });
    server.wait().await;
    Ok(())
}

async fn wait_for_signal() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        let mut term = signal(SignalKind::terminate()).expect("signal handler");
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {},
            _ = term.recv() => {},
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
