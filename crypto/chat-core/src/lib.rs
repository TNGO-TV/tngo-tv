//! TNGO Social chat encryption, shared by the website and the phone app.
//!
//! Every chat is an MLS group (RFC 9420) using one ciphersuite only:
//! ML-KEM-768 combined with X25519 for secrecy, ML-DSA-44 for proof of sender.
//! There is no fallback. A key, chat or message using anything else is refused.
//!
//! The library is a pure function: state and a command go in, new state and a
//! result come out. The host must store the new state before it sends anything
//! from the result.

mod commands;
mod policy;
mod state;

#[cfg(target_os = "android")]
mod android;
#[cfg(not(target_arch = "wasm32"))]
mod native;

pub use commands::run;

/// Why a call was refused. Codes are part of the host interface; they never
/// carry message text or key material.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Failure {
    /// The command was not understood.
    Command,
    /// Stored state is missing or unreadable.
    State,
    /// The message belongs to an earlier or later stage of the chat.
    Epoch,
    /// The message is not valid MLS, or its signature or keys do not check out.
    Invalid,
    /// Valid MLS that TNGO's own membership rules do not allow.
    Policy,
    /// Not the one quantum-safe combination this library accepts.
    Suite,
    /// This device is waiting for the server's answer to its own change.
    Pending,
    /// This device is no longer in the chat.
    Removed,
    /// The invitation was made for keys this device no longer holds.
    KeysGone,
    /// Unexpected failure inside the encryption library.
    Library,
}

impl Failure {
    pub fn code(self) -> &'static str {
        match self {
            Failure::Command => "command",
            Failure::State => "state",
            Failure::Epoch => "epoch",
            Failure::Invalid => "invalid",
            Failure::Policy => "policy",
            Failure::Suite => "suite",
            Failure::Pending => "pending",
            Failure::Removed => "removed",
            Failure::KeysGone => "keys_gone",
            Failure::Library => "library",
        }
    }
}

/// One call. Input and output are three length-prefixed parts:
/// device state, chat state, JSON.
///
/// On failure the JSON is `{"error": code}` and both states come back empty,
/// which means "keep what you have".
pub fn exchange(input: &[u8]) -> Vec<u8> {
    let outcome = parts(input).and_then(|(device, chat, json)| run(device, chat, json));
    match outcome {
        Ok((device, chat, json)) => join(&device, &chat, &json),
        Err(failure) => {
            let json = format!("{{\"error\":\"{}\"}}", failure.code());
            join(&[], &[], json.as_bytes())
        }
    }
}

fn parts(input: &[u8]) -> Result<(&[u8], &[u8], &[u8]), Failure> {
    let mut rest = input;
    let mut next = || -> Result<&[u8], Failure> {
        let length = state::number(&mut rest)?;
        state::take(&mut rest, length)
    };
    let result = (next()?, next()?, next()?);
    if rest.is_empty() {
        Ok(result)
    } else {
        Err(Failure::Command)
    }
}

fn join(device: &[u8], chat: &[u8], json: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(12 + device.len() + chat.len() + json.len());
    for part in [device, chat, json] {
        out.extend_from_slice(&(part.len() as u32).to_be_bytes());
        out.extend_from_slice(part);
    }
    out
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = exchange)]
pub fn exchange_web(input: &[u8]) -> Vec<u8> {
    exchange(input)
}
