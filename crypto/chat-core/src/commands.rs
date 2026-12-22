//! The commands a host can give, one per call.

use crate::{
    policy::{self, *},
    state::{self, CHAT_KEY, PENDING_KEY},
    Failure,
};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use openmls::prelude::{tls_codec::Deserialize as _, *};
use openmls_basic_credential::SignatureKeyPair;
use openmls_libcrux_crypto::Provider;
use openmls_traits::{
    crypto::OpenMlsCrypto, signatures::Signer, storage::StorageProvider as _, types::HashType,
    OpenMlsProvider,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const DAY: u64 = 24 * 60 * 60;
const KEY_PACKAGE_LIFETIME: u64 = 84 * DAY;
/// Unused invitation keys are wiped once nobody can still use them.
const KEEP_ONE_TIME: u64 = 90 * DAY;
const KEEP_LAST_RESORT: u64 = 45 * DAY;
const MAX_KEY_PACKAGES: usize = 100;
/// Messages are padded to a multiple of this, so length says little.
const PADDING: usize = 1024;
const MAX_TEXT: usize = 32 * 1024;
const COMMAND_DOMAIN: &[u8] = b"tngo-chat-command-v2\0";
const DEVICE_KEY: &[u8] = b"tngo/device";

#[derive(Deserialize)]
#[serde(tag = "do", rename_all = "snake_case", deny_unknown_fields)]
enum Command {
    CreateDevice {
        profile: String,
    },
    Device {},
    /// Signs a request to TNGO's server with this device's key.
    Sign {
        text: String,
    },
    /// Makes invitations others can use to add this device while it is offline.
    KeyPackages {
        count: usize,
        now: u64,
    },
    CreateChat {
        chat: Chat,
    },
    /// Adds and removes devices, and renews this device's own keys.
    Change {
        add: Vec<Invitation>,
        remove: Vec<policy::Device>,
    },
    /// Drops our own change after the server refused it.
    Discard {},
    Process {
        messages: Vec<String>,
        gone: Vec<policy::Device>,
    },
    JoinWelcome {
        welcome: String,
        chat: Chat,
    },
    JoinExternal {
        group_info: String,
        chat: Chat,
    },
    Encrypt {
        epoch: u64,
        id: String,
        text: String,
    },
    Members {},
    SafetyCode {
        profiles: [String; 2],
    },
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Invitation {
    profile: String,
    device: String,
    key_package: String,
}

#[derive(Serialize, Deserialize)]
struct Identity {
    profile: String,
    public_key: Vec<u8>,
    packages: Vec<StoredPackage>,
}

#[derive(Serialize, Deserialize)]
struct StoredPackage {
    reference: KeyPackageRef,
    made: u64,
    last_resort: bool,
}

type Output = (Vec<u8>, Vec<u8>, Vec<u8>);

pub fn run(device: &[u8], chat: &[u8], json: &[u8]) -> Result<Output, Failure> {
    let command: Command = serde_json::from_slice(json).map_err(|_| Failure::Command)?;
    let mut session = Session {
        provider: state::provider(device, chat)?,
        group: None,
    };
    let result = session.run(command)?;
    let (device, chat) = state::split(&session.provider, session.group.as_ref())?;
    let json = serde_json::to_vec(&result).map_err(|_| Failure::Library)?;
    Ok((device, chat, json))
}

struct Session {
    provider: Provider,
    /// The chat this call worked on, once known.
    group: Option<GroupId>,
}

/// Any library error that has no more useful meaning to the host.
fn library<E>(_: E) -> Failure {
    Failure::Library
}

fn invalid<E>(_: E) -> Failure {
    Failure::Invalid
}

fn decode(text: &str) -> Result<Vec<u8>, Failure> {
    STANDARD.decode(text).map_err(|_| Failure::Command)
}

fn message(text: &str) -> Result<MlsMessageBodyIn, Failure> {
    let bytes = decode(text)?;
    Ok(MlsMessageIn::tls_deserialize_exact(bytes)
        .map_err(invalid)?
        .extract())
}

fn encode(message: &MlsMessageOut) -> Result<String, Failure> {
    message
        .to_bytes()
        .map(|bytes| STANDARD.encode(bytes))
        .map_err(library)
}

fn join_config() -> MlsGroupJoinConfig {
    MlsGroupJoinConfig::builder()
        .wire_format_policy(MIXED_CIPHERTEXT_WIRE_FORMAT_POLICY)
        .padding_size(PADDING)
        // The server keeps one order for everything in a chat and refuses
        // messages for an earlier stage, so no old keys need to be kept.
        .max_past_epochs(0)
        .use_ratchet_tree_extension(true)
        .sender_ratchet_configuration(SenderRatchetConfiguration::new(10, 10_000))
        .build()
}

impl Session {
    fn run(&mut self, command: Command) -> Result<Value, Failure> {
        match command {
            Command::CreateDevice { profile } => self.create_device(profile),
            Command::Device {} => self.describe_device(),
            Command::Sign { text } => self.sign(&text),
            Command::KeyPackages { count, now } => self.key_packages(count, now),
            Command::CreateChat { chat } => self.create_chat(chat),
            Command::Change { add, remove } => self.change(add, remove),
            Command::Discard {} => self.discard(),
            Command::Process { messages, gone } => self.process_all(&messages, &gone),
            Command::JoinWelcome { welcome, chat } => self.join_welcome(&welcome, chat),
            Command::JoinExternal { group_info, chat } => self.join_external(&group_info, chat),
            Command::Encrypt { epoch, id, text } => self.encrypt(epoch, id, &text),
            Command::Members {} => self.members(),
            Command::SafetyCode { profiles } => self.safety_code(&profiles),
        }
    }

    // ---- The device ----

    fn put(&self, key: &[u8], value: Vec<u8>) -> Result<(), Failure> {
        self.provider
            .storage()
            .values
            .write()
            .map_err(library)?
            .insert(key.into(), value);
        Ok(())
    }

    fn get(&self, key: &[u8]) -> Result<Option<Vec<u8>>, Failure> {
        Ok(self
            .provider
            .storage()
            .values
            .read()
            .map_err(library)?
            .get(key)
            .cloned())
    }

    fn identity(&self) -> Result<Identity, Failure> {
        let bytes = self.get(DEVICE_KEY)?.ok_or(Failure::State)?;
        serde_json::from_slice(&bytes).map_err(|_| Failure::State)
    }

    fn signer(&self, identity: &Identity) -> Result<SignatureKeyPair, Failure> {
        SignatureKeyPair::read(
            self.provider.storage(),
            &identity.public_key,
            SUITE.signature_algorithm(),
        )
        .ok_or(Failure::State)
    }

    fn me(&self, identity: &Identity) -> Result<policy::Device, Failure> {
        Ok(policy::Device {
            profile: identity.profile.clone(),
            device: device_id(&self.provider, &identity.public_key)?,
        })
    }

    fn create_device(&mut self, profile: String) -> Result<Value, Failure> {
        if !is_id(&profile) || self.get(DEVICE_KEY)?.is_some() {
            return Err(Failure::Command);
        }
        let keys = SignatureKeyPair::generate(self.provider.crypto(), SUITE.signature_algorithm())
            .map_err(library)?;
        keys.store(self.provider.storage()).map_err(library)?;
        let identity = Identity {
            profile,
            public_key: keys.to_public_vec(),
            packages: vec![],
        };
        self.put(DEVICE_KEY, serde_json::to_vec(&identity).map_err(library)?)?;
        self.describe_device()
    }

    fn describe_device(&self) -> Result<Value, Failure> {
        let identity = self.identity()?;
        let me = self.me(&identity)?;
        Ok(json!({
            "profile": me.profile,
            "device": me.device,
            "public_key": STANDARD.encode(&identity.public_key),
        }))
    }

    fn sign(&self, text: &str) -> Result<Value, Failure> {
        let signer = self.signer(&self.identity()?)?;
        let payload = [COMMAND_DOMAIN, text.as_bytes()].concat();
        let signature = signer.sign(&payload).map_err(library)?;
        Ok(json!({ "signature": STANDARD.encode(signature) }))
    }

    fn key_packages(&self, count: usize, now: u64) -> Result<Value, Failure> {
        if count > MAX_KEY_PACKAGES {
            return Err(Failure::Command);
        }
        let mut identity = self.identity()?;
        let signer = self.signer(&identity)?;
        self.forget_old_packages(&mut identity, now)?;

        let mut one_time = Vec::with_capacity(count);
        let mut last_resort = String::new();
        for index in 0..=count {
            let last = index == count;
            let mut builder = KeyPackage::builder()
                .leaf_node_capabilities(capabilities())
                .key_package_lifetime(Lifetime::new(KEY_PACKAGE_LIFETIME));
            if last {
                builder = builder.mark_as_last_resort();
            }
            let bundle = builder
                .build(
                    SUITE,
                    &self.provider,
                    &signer,
                    credential(&identity.profile, &identity.public_key),
                )
                .map_err(library)?;
            let package = bundle.key_package();
            identity.packages.push(StoredPackage {
                reference: package.hash_ref(self.provider.crypto()).map_err(library)?,
                made: now,
                last_resort: last,
            });
            let text = encode(&MlsMessageOut::from(package.clone()))?;
            if last {
                last_resort = text;
            } else {
                one_time.push(text);
            }
        }
        self.put(DEVICE_KEY, serde_json::to_vec(&identity).map_err(library)?)?;
        Ok(json!({ "one_time": one_time, "last_resort": last_resort }))
    }

    fn forget_old_packages(&self, identity: &mut Identity, now: u64) -> Result<(), Failure> {
        let (keep, old): (Vec<_>, Vec<_>) = identity.packages.drain(..).partition(|package| {
            let limit = if package.last_resort {
                KEEP_LAST_RESORT
            } else {
                KEEP_ONE_TIME
            };
            now.saturating_sub(package.made) < limit
        });
        identity.packages = keep;
        for package in old {
            self.provider
                .storage()
                .delete_key_package(&package.reference)
                .map_err(library)?;
        }
        Ok(())
    }

    // ---- The chat ----

    fn load(&mut self) -> Result<(MlsGroup, Chat), Failure> {
        // A call carries one chat, so its id is read from the stored chat.
        let bytes = self.get(CHAT_KEY)?.ok_or(Failure::State)?;
        let chat: Chat = serde_json::from_slice(&bytes).map_err(|_| Failure::State)?;
        let id = chat.group_id();
        let group = MlsGroup::load(self.provider.storage(), &id)
            .map_err(|_| Failure::State)?
            .ok_or(Failure::State)?;
        self.group = Some(id);
        Ok((group, chat))
    }

    fn devices(&self, group: &MlsGroup) -> Result<Vec<policy::Device>, Failure> {
        identify_members(&self.provider, group.members())
    }

    fn describe(&self, group: &MlsGroup, chat: &Chat) -> Result<Value, Failure> {
        Ok(json!({
            "chat": chat,
            "epoch": group.epoch().as_u64(),
            "active": group.is_active(),
            "waiting": group.pending_commit().is_some(),
            "members": self.devices(group)?,
        }))
    }

    fn create_chat(&mut self, chat: Chat) -> Result<Value, Failure> {
        chat.check()?;
        let identity = self.identity()?;
        if chat.kind != Kind::Public && chat.owner != identity.profile && chat.generation == 1 {
            return Err(Failure::Policy);
        }
        let group = MlsGroup::builder()
            .with_group_id(chat.group_id())
            .ciphersuite(SUITE)
            .with_wire_format_policy(MIXED_CIPHERTEXT_WIRE_FORMAT_POLICY)
            .padding_size(PADDING)
            .max_past_epochs(0)
            .use_ratchet_tree_extension(true)
            .sender_ratchet_configuration(SenderRatchetConfiguration::new(10, 10_000))
            .with_capabilities(capabilities())
            .with_group_context_extensions(chat.extensions()?)
            .build(
                &self.provider,
                &self.signer(&identity)?,
                credential(&identity.profile, &identity.public_key),
            )
            .map_err(library)?;
        self.remember(&chat)?;
        self.describe(&group, &chat)
    }

    /// Notes which chat the stored group is, once it has passed every check.
    fn remember(&mut self, chat: &Chat) -> Result<(), Failure> {
        self.group = Some(chat.group_id());
        self.put(CHAT_KEY, serde_json::to_vec(chat).map_err(library)?)
    }

    fn hash(&self, bytes: &[u8]) -> Result<Vec<u8>, Failure> {
        self.provider
            .crypto()
            .hash(HashType::Sha2_256, bytes)
            .map_err(library)
    }

    fn change(
        &mut self,
        add: Vec<Invitation>,
        remove: Vec<policy::Device>,
    ) -> Result<Value, Failure> {
        let (mut group, chat) = self.load()?;
        ready(&group)?;
        let identity = self.identity()?;
        let me = self.me(&identity)?;
        let before = self.devices(&group)?;

        let mut packages = Vec::with_capacity(add.len());
        let mut added = Vec::with_capacity(add.len());
        for invitation in &add {
            let package = self.key_package(invitation)?;
            let device = identify_leaf(&self.provider, package.leaf_node())?;
            if before.contains(&device) || added.contains(&device) {
                return Err(Failure::Policy);
            }
            packages.push(package);
            added.push(device);
        }
        let mut leaves = Vec::with_capacity(remove.len());
        for member in group.members() {
            let device = identify(&self.provider, &member.credential, &member.signature_key)?;
            if remove.contains(&device) {
                if device == me {
                    return Err(Failure::Policy);
                }
                leaves.push(member.index);
            }
        }
        // `gone` is the caller's own list here: the other members check it
        // against what the server tells them.
        check_change(
            &chat,
            &before,
            &policy::Change {
                by: &me,
                joining: false,
                added: &added,
                removed: &remove,
                gone: &remove,
            },
        )?;
        let mut after: Vec<_> = before.into_iter().filter(|d| !remove.contains(d)).collect();
        after.extend(added);
        check_members(&chat, &after)?;

        let signer = self.signer(&identity)?;
        let bundle = group
            .commit_builder()
            .consume_proposal_store(false)
            .force_self_update(true)
            .propose_adds(packages)
            .propose_removals(leaves)
            .load_psks(self.provider.storage())
            .map_err(library)?
            .create_group_info(true)
            .use_ratchet_tree_extension(true)
            .build(
                self.provider.rand(),
                self.provider.crypto(),
                &signer,
                |_| true,
            )
            .map_err(library)?
            .stage_commit(&self.provider)
            .map_err(library)?;
        let (commit, welcome, group_info) = bundle.into_messages();
        let bytes = commit.to_bytes().map_err(library)?;
        self.put(PENDING_KEY, self.hash(&bytes)?)?;
        Ok(json!({
            "commit": STANDARD.encode(bytes),
            "welcome": welcome.as_ref().map(encode).transpose()?,
            "group_info": encode(&group_info.ok_or(Failure::Library)?)?,
            "epoch": group.epoch().as_u64(),
        }))
    }

    fn key_package(&self, invitation: &Invitation) -> Result<KeyPackage, Failure> {
        let MlsMessageBodyIn::KeyPackage(package) = message(&invitation.key_package)? else {
            return Err(Failure::Invalid);
        };
        let package = package
            .validate(self.provider.crypto(), ProtocolVersion::Mls10)
            .map_err(invalid)?;
        if package.ciphersuite() != SUITE {
            return Err(Failure::Suite);
        }
        check_leaf(package.leaf_node())?;
        let device = identify_leaf(&self.provider, package.leaf_node())?;
        // The server hands these out, so check it gave us who we asked for.
        if device.profile != invitation.profile || device.device != invitation.device {
            return Err(Failure::Policy);
        }
        Ok(package)
    }

    fn discard(&mut self) -> Result<Value, Failure> {
        let (mut group, chat) = self.load()?;
        group
            .clear_pending_commit(self.provider.storage())
            .map_err(library)?;
        self.provider
            .storage()
            .values
            .write()
            .map_err(library)?
            .remove(PENDING_KEY);
        self.describe(&group, &chat)
    }

    /// Works through messages in the server's order. One that can't be used gets
    /// an error of its own and never holds up the next.
    fn process_all(
        &mut self,
        messages: &[String],
        gone: &[policy::Device],
    ) -> Result<Value, Failure> {
        let (mut group, chat) = self.load()?;
        let mut results = Vec::with_capacity(messages.len());
        for text in messages {
            results.push(match self.process(&mut group, &chat, text, gone) {
                Ok(result) => result,
                Err(Failure::Library) => return Err(Failure::Library),
                Err(failure) => json!({ "type": "error", "error": failure.code() }),
            });
        }
        let mut result = self.describe(&group, &chat)?;
        result["results"] = json!(results);
        Ok(result)
    }

    fn process(
        &mut self,
        group: &mut MlsGroup,
        chat: &Chat,
        text: &str,
        gone: &[policy::Device],
    ) -> Result<Value, Failure> {
        if !group.is_active() {
            return Err(Failure::Removed);
        }
        let bytes = decode(text)?;
        let before = self.devices(group)?;

        // Our own change, back from the server: it now counts.
        if self
            .get(PENDING_KEY)?
            .is_some_and(|hash| Ok(hash) == self.hash(&bytes))
        {
            group
                .merge_pending_commit(&self.provider)
                .map_err(library)?;
            self.provider
                .storage()
                .values
                .write()
                .map_err(library)?
                .remove(PENDING_KEY);
            let identity = self.identity()?;
            return self.changed(group, chat, &before, self.me(&identity)?);
        }

        let incoming = MlsMessageIn::tls_deserialize_exact(bytes).map_err(invalid)?;
        let incoming = incoming.try_into_protocol_message().map_err(invalid)?;
        if incoming.group_id() != &chat.group_id() {
            return Err(Failure::Invalid);
        }
        if incoming.epoch() != group.epoch() {
            return Err(Failure::Epoch);
        }
        let processed =
            group
                .process_message(&self.provider, incoming)
                .map_err(|error| match error {
                    ProcessMessageError::ValidationError(ValidationError::WrongEpoch) => {
                        Failure::Epoch
                    }
                    _ => Failure::Invalid,
                })?;
        let sender = processed.sender().clone();
        let aad = processed.aad().to_vec();
        let by = match &sender {
            Sender::Member(index) => {
                let member = group.member_at(*index).ok_or(Failure::Invalid)?;
                Some(identify(
                    &self.provider,
                    &member.credential,
                    &member.signature_key,
                )?)
            }
            Sender::NewMemberCommit => None,
            // Nobody outside a chat may propose anything to it.
            _ => return Err(Failure::Policy),
        };
        match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(content) => {
                let by = by.ok_or(Failure::Policy)?;
                let text = String::from_utf8(content.into_bytes()).map_err(invalid)?;
                let id = String::from_utf8(aad).map_err(invalid)?;
                if !is_id(&id) {
                    return Err(Failure::Invalid);
                }
                Ok(json!({ "type": "message", "from": by, "id": id, "text": text }))
            }
            ProcessedMessageContent::StagedCommitMessage(commit) => {
                let by = self.check_commit(group, chat, &before, by, &commit, gone)?;
                let removed = commit.self_removed();
                group
                    .merge_staged_commit(&self.provider, *commit)
                    .map_err(library)?;
                // Whatever we were about to change no longer fits this stage.
                self.provider
                    .storage()
                    .values
                    .write()
                    .map_err(library)?
                    .remove(PENDING_KEY);
                if removed {
                    return Ok(json!({ "type": "removed", "by": by }));
                }
                self.changed(group, chat, &before, by)
            }
            // The server returned something this device sent. Nothing to learn.
            ProcessedMessageContent::OwnPrivateMessage => Ok(json!({ "type": "own" })),
            _ => Err(Failure::Policy),
        }
    }

    /// Decides whether a change by someone else follows TNGO's rules.
    fn check_commit(
        &self,
        group: &MlsGroup,
        chat: &Chat,
        before: &[policy::Device],
        by: Option<policy::Device>,
        commit: &StagedCommit,
        gone: &[policy::Device],
    ) -> Result<policy::Device, Failure> {
        let joining = by.is_none();
        let (mut added, mut removed) = (vec![], vec![]);
        for proposal in commit.queued_proposals() {
            match proposal.proposal() {
                Proposal::Add(add) => {
                    let leaf = add.key_package().leaf_node();
                    check_leaf(leaf)?;
                    added.push(identify_leaf(&self.provider, leaf)?);
                }
                Proposal::Remove(remove) => {
                    let member = group.member_at(remove.removed()).ok_or(Failure::Invalid)?;
                    removed.push(identify(
                        &self.provider,
                        &member.credential,
                        &member.signature_key,
                    )?);
                }
                Proposal::ExternalInit(_) if joining => {}
                // Updates come inside a member's own change. Everything else
                // (new settings, outside keys, moving the group) is not ours.
                _ => return Err(Failure::Policy),
            }
        }
        let leaf = commit.update_path_leaf_node().ok_or(Failure::Policy)?;
        check_leaf(leaf)?;
        let named = identify_leaf(&self.provider, leaf)?;
        let by = by.unwrap_or_else(|| named.clone());
        // Renewing keys must not change who a member is.
        if named != by || Chat::read(commit.group_context())? != *chat {
            return Err(Failure::Policy);
        }
        check_change(
            chat,
            before,
            &policy::Change {
                by: &by,
                joining,
                added: &added,
                removed: &removed,
                gone,
            },
        )?;
        let mut after: Vec<_> = before
            .iter()
            .filter(|device| !removed.contains(device))
            .cloned()
            .collect();
        after.extend(added);
        if joining {
            after.push(by.clone());
        }
        check_members(chat, &after)?;
        Ok(by)
    }

    fn changed(
        &self,
        group: &MlsGroup,
        chat: &Chat,
        before: &[policy::Device],
        by: policy::Device,
    ) -> Result<Value, Failure> {
        let mut result = self.describe(group, chat)?;
        let after = self.devices(group)?;
        let missing = |from: &[policy::Device], of: &[policy::Device]| -> Vec<policy::Device> {
            from.iter()
                .filter(|device| !of.contains(device))
                .cloned()
                .collect()
        };
        result["type"] = json!("change");
        result["by"] = json!(by);
        result["added"] = json!(missing(&after, before));
        result["removed"] = json!(missing(before, &after));
        Ok(result)
    }

    /// Checks everything about a group we are about to enter.
    fn check_entry<'a>(
        &self,
        context: &GroupContext,
        leaves: impl Iterator<Item = &'a LeafNode>,
        chat: &Chat,
    ) -> Result<(), Failure> {
        if Chat::read(context)? != *chat {
            return Err(Failure::Policy);
        }
        let mut members = vec![];
        for leaf in leaves {
            check_leaf(leaf)?;
            members.push(identify_leaf(&self.provider, leaf)?);
        }
        check_members(chat, &members)
    }

    fn join_welcome(&mut self, text: &str, chat: Chat) -> Result<Value, Failure> {
        let MlsMessageBodyIn::Welcome(welcome) = message(text)? else {
            return Err(Failure::Invalid);
        };
        if welcome.ciphersuite() != SUITE {
            return Err(Failure::Suite);
        }
        let staged = StagedWelcome::build_from_welcome(&self.provider, &join_config(), welcome)
            .map_err(|error| match error {
                WelcomeError::NoMatchingKeyPackage => Failure::KeysGone,
                _ => Failure::Invalid,
            })?
            // Members keep their place while they are away; the server's list
            // of active devices decides who is removed, not a clock.
            .skip_lifetime_validation()
            .replace_old_group()
            .build()
            .map_err(invalid)?;
        let inviter = staged.welcome_sender().map_err(invalid)?;
        let inviter = identify_leaf(&self.provider, inviter)?;
        let context = staged.group_context().clone();
        let group = staged.into_group(&self.provider).map_err(library)?;
        let leaves = group
            .members()
            .filter_map(|member| group.public_group().leaf(member.index));
        self.check_entry(&context, leaves, &chat)?;
        self.remember(&chat)?;
        let mut result = self.describe(&group, &chat)?;
        result["by"] = json!(inviter);
        Ok(result)
    }

    fn join_external(&mut self, text: &str, chat: Chat) -> Result<Value, Failure> {
        let MlsMessageBodyIn::GroupInfo(info) = message(text)? else {
            return Err(Failure::Invalid);
        };
        if info.ciphersuite() != SUITE {
            return Err(Failure::Suite);
        }
        let identity = self.identity()?;
        let signer = self.signer(&identity)?;
        let verified = MlsGroup::external_commit_builder()
            .with_config(join_config())
            .skip_lifetime_validation()
            .verify_group(&self.provider, info)
            .map_err(invalid)?;
        let context = verified.group_context().clone();
        let (group, bundle) = verified
            .build_group(
                &self.provider,
                credential(&identity.profile, &identity.public_key),
            )
            .map_err(invalid)?
            .leaf_node_parameters(
                LeafNodeParameters::builder()
                    .with_capabilities(capabilities())
                    .build(),
            )
            .load_psks(self.provider.storage())
            .map_err(library)?
            .create_group_info(true)
            .use_ratchet_tree_extension(true)
            .build(
                self.provider.rand(),
                self.provider.crypto(),
                &signer,
                |_| true,
            )
            .map_err(library)?
            .finalize(&self.provider)
            .map_err(library)?;
        let leaves = group
            .members()
            .filter_map(|member| group.public_group().leaf(member.index));
        self.check_entry(&context, leaves, &chat)?;
        self.remember(&chat)?;
        let (commit, _, group_info) = bundle.into_messages();
        let mut result = self.describe(&group, &chat)?;
        result["commit"] = json!(encode(&commit)?);
        result["group_info"] = json!(encode(&group_info.ok_or(Failure::Library)?)?);
        // The stage the server must still be at for this to count.
        result["from_epoch"] = json!(group.epoch().as_u64() - 1);
        Ok(result)
    }

    fn encrypt(&mut self, epoch: u64, id: String, text: &str) -> Result<Value, Failure> {
        let (mut group, _) = self.load()?;
        ready(&group)?;
        // The host decided to send while looking at one set of members. If that
        // set has changed since, it has to look again.
        if group.epoch().as_u64() != epoch {
            return Err(Failure::Epoch);
        }
        if !is_id(&id) || text.is_empty() || text.len() > MAX_TEXT {
            return Err(Failure::Command);
        }
        let signer = self.signer(&self.identity()?)?;
        group.set_aad(id.into_bytes());
        let message = group
            .create_message(&self.provider, &signer, text.as_bytes())
            .map_err(library)?;
        Ok(json!({ "message": encode(&message)?, "epoch": epoch }))
    }

    fn members(&mut self) -> Result<Value, Failure> {
        let (group, chat) = self.load()?;
        self.describe(&group, &chat)
    }

    fn safety_code(&mut self, profiles: &[String; 2]) -> Result<Value, Failure> {
        let (group, _) = self.load()?;
        let members = self.devices(&group)?;
        let code = safety_code(&self.provider, &members, &profiles[0], &profiles[1])?;
        Ok(json!({ "code": code }))
    }
}

fn ready(group: &MlsGroup) -> Result<(), Failure> {
    if !group.is_active() {
        return Err(Failure::Removed);
    }
    if group.pending_commit().is_some() {
        return Err(Failure::Pending);
    }
    Ok(())
}
