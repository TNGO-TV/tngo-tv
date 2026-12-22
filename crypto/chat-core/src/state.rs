//! What a device has to keep between calls.
//!
//! OpenMLS writes its keys into a map. The host stores that map in two parts:
//! one for the device (its signing key and unused invitations) and one for each
//! chat, so opening one chat never has to load the others.

use crate::Failure;
use openmls::prelude::GroupId;
use openmls_libcrux_crypto::Provider;
use openmls_traits::OpenMlsProvider;
use std::collections::HashMap;
use zeroize::Zeroize;

const MAGIC: &[u8; 8] = b"TNGOCHT1";
/// Our own notes about a chat start with this; they travel with the chat.
pub const CHAT_KEY: &[u8] = b"tngo/chat";
/// The hash of our own change the server hasn't confirmed yet.
pub const PENDING_KEY: &[u8] = b"tngo/chat/pending";
const MAX_ENTRIES: usize = 100_000;

pub type Entries = HashMap<Vec<u8>, Vec<u8>>;

pub fn encode(entries: &Entries) -> Vec<u8> {
    let size = entries
        .iter()
        .map(|(k, v)| 8 + k.len() + v.len())
        .sum::<usize>();
    let mut out = Vec::with_capacity(12 + size);
    out.extend_from_slice(MAGIC);
    out.extend_from_slice(&(entries.len() as u32).to_be_bytes());
    // Sorted, so equal state always gives equal bytes.
    let mut keys: Vec<_> = entries.keys().collect();
    keys.sort();
    for key in keys {
        let value = &entries[key];
        out.extend_from_slice(&(key.len() as u32).to_be_bytes());
        out.extend_from_slice(&(value.len() as u32).to_be_bytes());
        out.extend_from_slice(key);
        out.extend_from_slice(value);
    }
    out
}

pub fn decode(bytes: &[u8]) -> Result<Entries, Failure> {
    let mut entries = Entries::new();
    if bytes.is_empty() {
        return Ok(entries);
    }
    let mut rest = bytes.strip_prefix(MAGIC).ok_or(Failure::State)?;
    let count = number(&mut rest)?;
    if count > MAX_ENTRIES {
        return Err(Failure::State);
    }
    for _ in 0..count {
        let key = number(&mut rest)?;
        let value = number(&mut rest)?;
        let key = take(&mut rest, key)?.to_vec();
        let value = take(&mut rest, value)?.to_vec();
        entries.insert(key, value);
    }
    if rest.is_empty() {
        Ok(entries)
    } else {
        Err(Failure::State)
    }
}

pub fn take<'a>(rest: &mut &'a [u8], length: usize) -> Result<&'a [u8], Failure> {
    if rest.len() < length {
        return Err(Failure::State);
    }
    let (head, tail) = rest.split_at(length);
    *rest = tail;
    Ok(head)
}

pub fn number(rest: &mut &[u8]) -> Result<usize, Failure> {
    let bytes: [u8; 4] = take(rest, 4)?.try_into().map_err(|_| Failure::State)?;
    Ok(u32::from_be_bytes(bytes) as usize)
}

pub fn provider(device: &[u8], chat: &[u8]) -> Result<Provider, Failure> {
    let provider = Provider::new().map_err(|_| Failure::Library)?;
    {
        let mut values = provider
            .storage()
            .values
            .write()
            .map_err(|_| Failure::Library)?;
        values.extend(decode(device)?);
        values.extend(decode(chat)?);
    }
    Ok(provider)
}

/// Splits the map again. Everything OpenMLS stores for a chat has that chat's
/// id in its key; everything else belongs to the device.
pub fn split(provider: &Provider, group: Option<&GroupId>) -> Result<(Vec<u8>, Vec<u8>), Failure> {
    let mut values = provider
        .storage()
        .values
        .write()
        .map_err(|_| Failure::Library)?;
    let marker = match group {
        Some(id) => serde_json::to_vec(id).map_err(|_| Failure::Library)?,
        None => Vec::new(),
    };
    let (mut device, mut chat) = (Entries::new(), Entries::new());
    for (key, value) in values.drain() {
        let own = key.starts_with(CHAT_KEY)
            || (!marker.is_empty() && key.windows(marker.len()).any(|part| part == marker));
        if own { &mut chat } else { &mut device }.insert(key, value);
    }
    let result = (
        encode(&device),
        if chat.is_empty() {
            Vec::new()
        } else {
            encode(&chat)
        },
    );
    device
        .values_mut()
        .chain(chat.values_mut())
        .for_each(|value| value.zeroize());
    Ok(result)
}
