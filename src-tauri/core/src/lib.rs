//! Karpa's translation engine.
//!
//! Everything that touches a model lives here, independent of any UI: provider
//! wire formats, streaming, chunking, structured documents and output cleanup.

pub mod document;
pub mod engine;
mod error;
pub mod language;
pub mod prompt;
pub mod provider;
mod sse;
pub mod text;

pub use engine::{discover, list_models, translate, DiscoveredEngine, Event, Request, Translation};
pub use error::{Error, ErrorCode, Result};
pub use provider::{EngineConfig, Provider};
pub use tokio_util::sync::CancellationToken;
