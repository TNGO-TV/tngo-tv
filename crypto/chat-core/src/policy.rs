//! TNGO's own rules on top of MLS: who a device is, who may add or remove whom,
//! and what a chat is. Every member checks them, so the server can't bend them.

use crate::Failure;
use openmls::prelude::*;
use openmls_libcrux_crypto::Provider;
use openmls_traits::{crypto::OpenMlsCrypto, types::HashType, OpenMlsProvider};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub const SUITE: Ciphersuite = Ciphersuite::MLS_128_MLKEM768X25519_CHACHA20POLY1305_SHA384_MLDSA44;
const CONTEXT: u16 = 0xF0C1;
pub const MAX_DEVICES: usize = 200;

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Device {
    pub profile: String,
    pub device: String,
}

/// What a chat is. Signed into the group when it is made and never changed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Chat {
    pub chat: String,
    pub generation: u32,
    pub kind: Kind,
    /// The profile that manages members. Empty for public event rooms.
    pub owner: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Dm,
    Squad,
    Team,
    Public,
}

pub fn is_id(value: &str) -> bool {
    (1..=200).contains(&value.len())
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b':'))
}

impl Chat {
    pub fn check(&self) -> Result<(), Failure> {
        let owner = if self.kind == Kind::Public {
            self.owner.is_empty()
        } else {
            is_id(&self.owner)
        };
        if is_id(&self.chat) && self.generation >= 1 && owner {
            Ok(())
        } else {
            Err(Failure::Policy)
        }
    }

    pub fn group_id(&self) -> GroupId {
        GroupId::from_slice(format!("{}.{}", self.chat, self.generation).as_bytes())
    }

    pub fn extensions(&self) -> Result<Extensions<GroupContext>, Failure> {
        let bytes = serde_json::to_vec(self).map_err(|_| Failure::Library)?;
        Extensions::single(Extension::Unknown(CONTEXT, UnknownExtension(bytes)))
            .map_err(|_| Failure::Library)
    }

    /// Reads the chat a group says it is, and checks that the group carries
    /// nothing else and is known under the matching id.
    pub fn read(context: &GroupContext) -> Result<Self, Failure> {
        if context.ciphersuite() != SUITE {
            return Err(Failure::Suite);
        }
        let extensions = context.extensions();
        let bytes = extensions.unknown(CONTEXT).ok_or(Failure::Policy)?;
        if extensions.iter().count() != 1 {
            return Err(Failure::Policy);
        }
        let chat: Chat = serde_json::from_slice(&bytes.0).map_err(|_| Failure::Policy)?;
        chat.check()?;
        if context.group_id() != &chat.group_id() {
            return Err(Failure::Policy);
        }
        Ok(chat)
    }
}

pub fn capabilities() -> Capabilities {
    Capabilities::new(
        None,
        Some(&[SUITE]),
        Some(&[ExtensionType::Unknown(CONTEXT), ExtensionType::LastResort]),
        None,
        Some(&[CredentialType::Basic]),
    )
}

/// A device's id is the hash of its signing key, so an id can't be reused with
/// another key by anyone, the server included.
pub fn device_id(provider: &Provider, public_key: &[u8]) -> Result<String, Failure> {
    let hash = provider
        .crypto()
        .hash(HashType::Sha2_256, public_key)
        .map_err(|_| Failure::Library)?;
    Ok(hash.iter().map(|byte| format!("{byte:02x}")).collect())
}

pub fn credential(profile: &str, public_key: &[u8]) -> CredentialWithKey {
    CredentialWithKey {
        credential: BasicCredential::new(format!("tngo1:{profile}").into_bytes()).into(),
        signature_key: public_key.into(),
    }
}

/// Who a credential and key belong to.
pub fn identify(
    provider: &Provider,
    credential: &Credential,
    key: &[u8],
) -> Result<Device, Failure> {
    let basic = BasicCredential::try_from(credential.clone()).map_err(|_| Failure::Policy)?;
    let text = std::str::from_utf8(basic.identity()).map_err(|_| Failure::Policy)?;
    let profile = text.strip_prefix("tngo1:").ok_or(Failure::Policy)?;
    if !is_id(profile) {
        return Err(Failure::Policy);
    }
    Ok(Device {
        profile: profile.into(),
        device: device_id(provider, key)?,
    })
}

pub fn identify_leaf(provider: &Provider, leaf: &LeafNode) -> Result<Device, Failure> {
    identify(provider, leaf.credential(), leaf.signature_key().as_slice())
}

pub fn identify_members(
    provider: &Provider,
    members: impl Iterator<Item = Member>,
) -> Result<Vec<Device>, Failure> {
    let mut devices = members
        .map(|member| identify(provider, &member.credential, &member.signature_key))
        .collect::<Result<Vec<_>, _>>()?;
    devices.sort();
    Ok(devices)
}

/// Membership that must hold for any chat, whoever changed it.
pub fn check_members(chat: &Chat, members: &[Device]) -> Result<(), Failure> {
    let profiles: BTreeSet<_> = members.iter().map(|member| &member.profile).collect();
    if members.len() > MAX_DEVICES || (chat.kind == Kind::Dm && profiles.len() > 2) {
        return Err(Failure::Policy);
    }
    Ok(())
}

pub struct Change<'a> {
    pub by: &'a Device,
    /// The committer was not a member before this change.
    pub joining: bool,
    pub added: &'a [Device],
    pub removed: &'a [Device],
    /// Devices the account holder has switched off, or whose member has left.
    pub gone: &'a [Device],
}

pub fn check_change(chat: &Chat, before: &[Device], change: &Change) -> Result<(), Failure> {
    let public = chat.kind == Kind::Public;
    let is_owner = !public && change.by.profile == chat.owner;
    let known = |profile: &str| before.iter().any(|member| member.profile == profile);

    if change.joining {
        // A device may let itself in only where its person already is, or into a
        // public room. It may replace its own earlier place and nobody else's.
        // The owner is named in the chat itself, so they can always return.
        let allowed = (public || is_owner || known(&change.by.profile))
            && change.added.is_empty()
            && change.removed.iter().all(|device| device == change.by);
        return if allowed {
            Ok(())
        } else {
            Err(Failure::Policy)
        };
    }
    // Alone in a chat there is nobody else to protect: this is how a chat that
    // has moved to fresh encryption gets its members back.
    let alone = before.len() == 1 && before[0] == *change.by;
    if !change
        .added
        .iter()
        .all(|device| alone || is_owner || public || known(&device.profile))
    {
        return Err(Failure::Policy);
    }
    let may_remove = |device: &Device| {
        is_owner || device.profile == change.by.profile || change.gone.contains(device)
    };
    if !change.removed.iter().all(may_remove) {
        return Err(Failure::Policy);
    }
    Ok(())
}

/// 60 digits two people can compare in person. They match only if both phones
/// see exactly the same devices for both people.
pub fn safety_code(
    provider: &Provider,
    members: &[Device],
    a: &str,
    b: &str,
) -> Result<String, Failure> {
    let mut halves = [a, b]
        .iter()
        .map(|profile| {
            let mut input = b"tngo-safety-code-v1\0".to_vec();
            input.extend_from_slice(profile.as_bytes());
            let mut any = false;
            for member in members.iter().filter(|member| member.profile == **profile) {
                input.push(0);
                input.extend_from_slice(member.device.as_bytes());
                any = true;
            }
            if !any {
                return Err(Failure::Policy);
            }
            let hash = provider
                .crypto()
                .hash(HashType::Sha2_384, &input)
                .map_err(|_| Failure::Library)?;
            Ok(hash.chunks(5).take(6).map(five_digits).collect::<String>())
        })
        .collect::<Result<Vec<_>, _>>()?;
    halves.sort();
    Ok(halves.concat())
}

fn five_digits(chunk: &[u8]) -> String {
    let value = chunk
        .iter()
        .fold(0u64, |total, byte| (total << 8) | u64::from(*byte));
    format!("{:05}", value % 100_000)
}

/// A group must hold only leaves that follow the rules, whoever invited us.
pub fn check_leaf(leaf: &LeafNode) -> Result<(), Failure> {
    let suites = leaf.capabilities().ciphersuites();
    let only = openmls_traits::types::VerifiableCiphersuite::from(SUITE);
    if suites.len() == 1 && suites[0] == only && leaf.extensions().iter().count() == 0 {
        Ok(())
    } else {
        Err(Failure::Suite)
    }
}
