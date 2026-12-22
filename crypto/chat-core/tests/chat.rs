//! What TNGO promises about Social chat, checked against the real library.

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::{json, Value};
use tngo_chat_core::run;

#[derive(Clone)]
struct Phone {
    device: Vec<u8>,
    chat: Vec<u8>,
    profile: String,
    id: String,
}

type Outcome = Result<Value, &'static str>;

const ERRORS: [&str; 5] = ["command", "epoch", "invalid", "policy", "removed"];
const NOW: u64 = 1_800_000_000;

impl Phone {
    fn new(profile: &str) -> Self {
        let (device, _, out) = run(
            &[],
            &[],
            json!({"do": "create_device", "profile": profile})
                .to_string()
                .as_bytes(),
        )
        .unwrap();
        let out: Value = serde_json::from_slice(&out).unwrap();
        Phone {
            device,
            chat: vec![],
            profile: profile.into(),
            id: out["device"].as_str().unwrap().into(),
        }
    }

    fn call(&mut self, command: Value) -> Outcome {
        let (device, chat, out) = run(&self.device, &self.chat, command.to_string().as_bytes())
            .map_err(|failure| failure.code())?;
        self.device = device;
        self.chat = chat;
        Ok(serde_json::from_slice(&out).unwrap())
    }

    fn name(&self) -> Value {
        json!({"profile": self.profile, "device": self.id})
    }

    fn invitation(&mut self) -> Value {
        let out = self
            .call(json!({"do": "key_packages", "count": 1, "now": NOW}))
            .unwrap();
        json!({"profile": self.profile, "device": self.id, "key_package": out["one_time"][0]})
    }

    fn create(&mut self, chat: &Value) -> Value {
        self.call(json!({"do": "create_chat", "chat": chat}))
            .unwrap()
    }

    fn change(&mut self, add: Vec<Value>, remove: Vec<Value>) -> Outcome {
        self.call(json!({"do": "change", "add": add, "remove": remove}))
    }

    fn process(&mut self, message: &Value) -> Outcome {
        self.process_knowing(message, json!([]))
    }

    fn process_knowing(&mut self, message: &Value, gone: Value) -> Outcome {
        let out = self.call(json!({"do": "process", "messages": [message], "gone": gone}))?;
        let result = out["results"][0].clone();
        match result["error"].as_str() {
            Some(code) => Err(ERRORS.iter().find(|known| **known == code).unwrap()),
            None => Ok(result),
        }
    }

    fn join(&mut self, welcome: &Value, chat: &Value) -> Outcome {
        self.call(json!({"do": "join_welcome", "welcome": welcome, "chat": chat}))
    }

    fn enter(&mut self, group_info: &Value, chat: &Value) -> Outcome {
        self.call(json!({"do": "join_external", "group_info": group_info, "chat": chat}))
    }

    fn epoch(&mut self) -> u64 {
        self.call(json!({"do": "members"})).unwrap()["epoch"]
            .as_u64()
            .unwrap()
    }

    fn say(&mut self, text: &str) -> Outcome {
        let epoch = self.epoch();
        self.call(json!({"do": "encrypt", "epoch": epoch, "id": "m-1", "text": text}))
            .map(|out| out["message"].clone())
    }

    fn hears(&mut self, message: &Value) -> Result<String, &'static str> {
        self.process(message).map(|out| {
            assert_eq!(out["type"], "message");
            out["text"].as_str().unwrap().into()
        })
    }
}

fn dm() -> Value {
    json!({"chat": "c1", "generation": 1, "kind": "dm", "owner": "ana"})
}

fn squad() -> Value {
    json!({"chat": "s1", "generation": 1, "kind": "squad", "owner": "ana"})
}

fn room() -> Value {
    json!({"chat": "r1", "generation": 1, "kind": "public", "owner": ""})
}

/// Ana starts a chat and adds the others in one change. Returns the group info.
fn start(chat: &Value, ana: &mut Phone, others: &mut [&mut Phone]) -> Value {
    ana.create(chat);
    let invitations = others.iter_mut().map(|phone| phone.invitation()).collect();
    let change = ana.change(invitations, vec![]).unwrap();
    ana.process(&change["commit"]).unwrap();
    for phone in others {
        phone.join(&change["welcome"], chat).unwrap();
    }
    change["group_info"].clone()
}

fn pair() -> (Phone, Phone) {
    let (mut ana, mut ben) = (Phone::new("ana"), Phone::new("ben"));
    start(&dm(), &mut ana, &mut [&mut ben]);
    (ana, ben)
}

fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    haystack.windows(needle.len()).any(|part| part == needle)
}

fn raw(message: &Value) -> Vec<u8> {
    STANDARD.decode(message.as_str().unwrap()).unwrap()
}

#[test]
fn two_people_can_talk_both_ways() {
    let (mut ana, mut ben) = pair();
    for turn in 0..20 {
        let text = format!("hello {turn} 👋");
        let message = ana.say(&text).unwrap();
        assert_eq!(ben.hears(&message).unwrap(), text);
        let reply = ben.say(&text).unwrap();
        assert_eq!(ana.hears(&reply).unwrap(), text);
    }
}

#[test]
fn the_receiver_learns_the_real_sender() {
    let (mut ana, mut ben) = pair();
    let message = ana.say("hi").unwrap();
    let out = ben.process(&message).unwrap();
    assert_eq!(out["from"], ana.name());
    assert_eq!(out["id"], "m-1");
}

#[test]
fn every_part_uses_the_one_quantum_safe_combination() {
    let mut ana = Phone::new("ana");
    let public = ana.call(json!({"do": "device"})).unwrap();
    // FIPS 204: an ML-DSA-44 public key is 1,312 bytes, its signature 2,420.
    assert_eq!(raw(&public["public_key"]).len(), 1312);
    let signed = ana.call(json!({"do": "sign", "text": "x"})).unwrap();
    assert_eq!(raw(&signed["signature"]).len(), 2420);
    // Suite 0x0020 is written into the key package right after its version.
    let invitation = ana.invitation();
    let package = raw(&invitation["key_package"]);
    assert_eq!(&package[..8], &[0, 1, 0, 5, 0, 1, 0x00, 0x20]);
}

#[test]
fn an_ordinary_key_is_refused_without_fallback() {
    use openmls::prelude::*;
    use openmls_basic_credential::SignatureKeyPair;
    use openmls_libcrux_crypto::Provider;
    let suite = Ciphersuite::MLS_128_DHKEMX25519_CHACHA20POLY1305_SHA256_Ed25519;
    let provider = Provider::new().unwrap();
    let keys = SignatureKeyPair::new(suite.signature_algorithm()).unwrap();
    let credential = CredentialWithKey {
        credential: BasicCredential::new(b"tngo1:ben".to_vec()).into(),
        signature_key: keys.to_public_vec().into(),
    };
    let package = KeyPackage::builder()
        .build(suite, &provider, &keys, credential)
        .unwrap();
    let bytes = MlsMessageOut::from(package.key_package().clone())
        .to_bytes()
        .unwrap();
    let mut ana = Phone::new("ana");
    ana.create(&dm());
    let old = json!({"profile": "ben", "device": "x", "key_package": STANDARD.encode(bytes)});
    assert_eq!(ana.change(vec![old], vec![]).unwrap_err(), "suite");
}

#[test]
fn what_the_server_sees_hides_text_and_length() {
    let (mut ana, _) = pair();
    let short = raw(&ana.say("ok").unwrap());
    let long = raw(&ana.say(&"secret ".repeat(50)).unwrap());
    assert!(!contains(&long, b"secret"));
    // Padded to the same size, within the few bytes of a counter.
    assert!(
        short.len().abs_diff(long.len()) <= 4,
        "{} {}",
        short.len(),
        long.len()
    );
}

#[test]
fn a_stolen_phone_cannot_open_messages_it_already_received() {
    let (mut ana, mut ben) = pair();
    let message = ana.say("from yesterday").unwrap();
    ben.hears(&message).unwrap();
    let mut thief = ben.clone();
    assert!(thief.hears(&message).is_err());
}

#[test]
fn a_stolen_copy_goes_blind_once_the_real_phone_renews_its_keys() {
    let (mut ana, mut ben) = pair();
    let mut thief = ben.clone();
    let renewal = ben.change(vec![], vec![]).unwrap();
    ben.process(&renewal["commit"]).unwrap();
    ana.process(&renewal["commit"]).unwrap();
    // The thief can follow along only if it can open the new keys. It holds the
    // old ones, and the renewal isn't encrypted to its own place.
    assert!(thief.process(&renewal["commit"]).is_err() || thief.epoch() < ben.epoch());
    let message = ana.say("after renewal").unwrap();
    assert!(thief.hears(&message).is_err());
    assert_eq!(ben.hears(&message).unwrap(), "after renewal");
}

#[test]
fn repeated_and_altered_messages_are_refused_and_do_no_harm() {
    let (mut ana, mut ben) = pair();
    let message = ana.say("once").unwrap();
    ben.hears(&message).unwrap();
    assert_eq!(ben.process(&message).unwrap_err(), "invalid");

    let next = ana.say("twice").unwrap();
    let bytes = raw(&next);
    for position in (0..bytes.len()).step_by(97) {
        let mut altered = bytes.clone();
        altered[position] ^= 1;
        assert!(ben.process(&json!(STANDARD.encode(altered))).is_err());
    }
    assert_eq!(ben.hears(&next).unwrap(), "twice");
}

#[test]
fn junk_never_blocks_the_next_message() {
    let (mut ana, mut ben) = pair();
    for junk in ["", "AAAA", "not base64!", &STANDARD.encode([7u8; 5000])] {
        assert!(ben.process(&json!(junk)).is_err());
    }
    let message = ana.say("still here").unwrap();
    assert_eq!(ben.hears(&message).unwrap(), "still here");
}

#[test]
fn lost_messages_do_not_stop_later_ones() {
    let (mut ana, mut ben) = pair();
    for _ in 0..300 {
        ana.say("lost").unwrap();
    }
    let message = ana.say("arrived").unwrap();
    assert_eq!(ben.hears(&message).unwrap(), "arrived");
}

#[test]
fn a_new_member_cannot_read_what_came_before() {
    let (mut ana, mut ben, mut cat) = (Phone::new("ana"), Phone::new("ben"), Phone::new("cat"));
    start(&squad(), &mut ana, &mut [&mut ben]);
    let before = ana.say("before cat").unwrap();
    ben.hears(&before).unwrap();
    let change = ana.change(vec![cat.invitation()], vec![]).unwrap();
    ana.process(&change["commit"]).unwrap();
    let seen = ben.process(&change["commit"]).unwrap();
    assert_eq!(seen["added"], json!([cat.name()]));
    assert_eq!(seen["by"], ana.name());
    cat.join(&change["welcome"], &squad()).unwrap();
    assert!(cat.process(&before).is_err());
    let after = ben.say("hi cat").unwrap();
    assert_eq!(cat.hears(&after).unwrap(), "hi cat");
}

#[test]
fn a_removed_member_cannot_read_what_comes_after() {
    let (mut ana, mut ben, mut cat) = (Phone::new("ana"), Phone::new("ben"), Phone::new("cat"));
    start(&squad(), &mut ana, &mut [&mut ben, &mut cat]);
    let spy = cat.clone();
    let change = ana.change(vec![], vec![cat.name()]).unwrap();
    ana.process(&change["commit"]).unwrap();
    assert_eq!(
        ben.process(&change["commit"]).unwrap()["removed"],
        json!([cat.name()])
    );
    assert_eq!(cat.process(&change["commit"]).unwrap()["type"], "removed");
    let after = ana.say("without cat").unwrap();
    assert_eq!(ben.hears(&after).unwrap(), "without cat");
    for mut attempt in [cat, spy] {
        assert!(attempt.process(&after).is_err());
    }
}

#[test]
fn only_the_owner_adds_people_or_removes_others() {
    let (mut ana, mut ben, mut cat, mut dan) = (
        Phone::new("ana"),
        Phone::new("ben"),
        Phone::new("cat"),
        Phone::new("dan"),
    );
    start(&squad(), &mut ana, &mut [&mut ben, &mut cat]);
    assert_eq!(
        ben.change(vec![dan.invitation()], vec![]).unwrap_err(),
        "policy"
    );
    // Ben's app can be altered, so everyone else checks too.
    let kick = ben.change(vec![], vec![cat.name()]).unwrap();
    assert_eq!(ana.process(&kick["commit"]).unwrap_err(), "policy");
    let message = cat.say("still in").unwrap();
    assert_eq!(ana.hears(&message).unwrap(), "still in");
}

#[test]
fn a_switched_off_device_can_be_removed_by_anyone() {
    let (mut ana, mut ben, mut cat) = (Phone::new("ana"), Phone::new("ben"), Phone::new("cat"));
    start(&squad(), &mut ana, &mut [&mut ben, &mut cat]);
    let change = ben.change(vec![], vec![cat.name()]).unwrap();
    let out = ana.process_knowing(&change["commit"], json!([cat.name()]));
    assert_eq!(out.unwrap()["removed"], json!([cat.name()]));
}

#[test]
fn a_person_can_add_their_own_second_device() {
    let (mut ana, mut ben) = pair();
    let mut tablet = Phone::new("ben");
    let change = ben.change(vec![tablet.invitation()], vec![]).unwrap();
    ben.process(&change["commit"]).unwrap();
    assert_eq!(
        ana.process(&change["commit"]).unwrap()["added"],
        json!([tablet.name()])
    );
    tablet.join(&change["welcome"], &dm()).unwrap();
    let message = ana.say("both").unwrap();
    assert_eq!(ben.hears(&message).unwrap(), "both");
    assert_eq!(tablet.hears(&message).unwrap(), "both");
}

#[test]
fn a_direct_chat_never_holds_a_third_person() {
    let (mut ana, _) = pair();
    let mut cat = Phone::new("cat");
    assert_eq!(
        ana.change(vec![cat.invitation()], vec![]).unwrap_err(),
        "policy"
    );
}

#[test]
fn the_server_cannot_swap_in_someone_elses_keys() {
    let mut ana = Phone::new("ana");
    ana.create(&dm());
    let mut impostor = Phone::new("mal").invitation();
    impostor["profile"] = json!("ben");
    assert_eq!(ana.change(vec![impostor], vec![]).unwrap_err(), "policy");
    // Same name, other keys: the device id gives it away.
    let ben = Phone::new("ben");
    let mut fake = Phone::new("ben").invitation();
    fake["device"] = json!(ben.id);
    assert_eq!(ana.change(vec![fake], vec![]).unwrap_err(), "policy");
}

#[test]
fn a_stuck_device_lets_itself_back_in_and_a_stranger_cannot() {
    let (mut ana, mut ben, mut mal) = (Phone::new("ana"), Phone::new("ben"), Phone::new("mal"));
    let info = start(&squad(), &mut ana, &mut [&mut ben]);

    let intruder = mal.enter(&info, &squad()).unwrap();
    assert_eq!(ana.process(&intruder["commit"]).unwrap_err(), "policy");
    assert_eq!(ben.process(&intruder["commit"]).unwrap_err(), "policy");

    ben.chat = vec![];
    let back = ben.enter(&info, &squad()).unwrap();
    assert_eq!(back["from_epoch"], 1);
    let seen = ana.process(&back["commit"]).unwrap();
    assert_eq!(seen["members"].as_array().unwrap().len(), 2);
    let message = ana.say("welcome back").unwrap();
    assert_eq!(ben.hears(&message).unwrap(), "welcome back");
}

#[test]
fn anyone_can_enter_a_public_room_but_not_push_others_out() {
    let (mut ana, mut ben, mut cat) = (Phone::new("ana"), Phone::new("ben"), Phone::new("cat"));
    ana.create(&room());
    let change = ana.change(vec![], vec![]).unwrap();
    ana.process(&change["commit"]).unwrap();
    let first = ben.enter(&change["group_info"], &room()).unwrap();
    ana.process(&first["commit"]).unwrap();
    let second = cat.enter(&first["group_info"], &room()).unwrap();
    ana.process(&second["commit"]).unwrap();
    ben.process(&second["commit"]).unwrap();
    let message = cat.say("hello room").unwrap();
    assert_eq!(ana.hears(&message).unwrap(), "hello room");
    assert_eq!(ben.hears(&message).unwrap(), "hello room");
    let push = cat.change(vec![], vec![ben.name()]).unwrap();
    assert_eq!(ana.process(&push["commit"]).unwrap_err(), "policy");
}

#[test]
fn a_chat_cannot_be_passed_off_as_another() {
    let (mut ana, mut ben) = (Phone::new("ana"), Phone::new("ben"));
    ana.create(&squad());
    let change = ana.change(vec![ben.invitation()], vec![]).unwrap();
    assert_eq!(ben.join(&change["welcome"], &dm()).unwrap_err(), "policy");
    let mut other_owner = squad();
    other_owner["owner"] = json!("mal");
    assert!(ben.join(&change["welcome"], &other_owner).is_err());
    assert!(ben.join(&change["welcome"], &squad()).is_ok());
}

#[test]
fn a_refused_change_can_be_dropped_and_tried_again() {
    let (mut ana, mut ben, mut cat) = (Phone::new("ana"), Phone::new("ben"), Phone::new("cat"));
    start(&squad(), &mut ana, &mut [&mut ben]);
    ana.change(vec![cat.invitation()], vec![]).unwrap();
    assert_eq!(ana.say("too early").unwrap_err(), "pending");
    let renewal = ben.change(vec![], vec![]).unwrap();
    ben.process(&renewal["commit"]).unwrap();
    // Ben's change won, so Ana's falls away by itself.
    ana.process(&renewal["commit"]).unwrap();
    let again = ana.change(vec![cat.invitation()], vec![]).unwrap();
    ana.call(json!({"do": "discard"})).unwrap();
    assert_ne!(again["commit"], Value::Null);
    let last = ana.change(vec![cat.invitation()], vec![]).unwrap();
    ana.process(&last["commit"]).unwrap();
    ben.process(&last["commit"]).unwrap();
    cat.join(&last["welcome"], &squad()).unwrap();
    let message = cat.say("made it").unwrap();
    assert_eq!(ana.hears(&message).unwrap(), "made it");
    assert_eq!(ben.hears(&message).unwrap(), "made it");
}

#[test]
fn an_older_stage_is_told_apart_from_a_bad_message() {
    let (mut ana, mut ben) = pair();
    let late = ana.say("late").unwrap();
    let renewal = ana.change(vec![], vec![]).unwrap();
    ana.process(&renewal["commit"]).unwrap();
    ben.process(&renewal["commit"]).unwrap();
    assert_eq!(ben.process(&late).unwrap_err(), "epoch");
    let old = ana.call(json!({"do": "encrypt", "epoch": 1, "id": "m", "text": "x"}));
    assert_eq!(old.unwrap_err(), "epoch");
}

#[test]
fn an_invitation_works_once_and_the_last_resort_keeps_working() {
    let (mut ana, mut ben) = (Phone::new("ana"), Phone::new("ben"));
    let out = ben
        .call(json!({"do": "key_packages", "count": 1, "now": NOW}))
        .unwrap();
    let invite =
        |package: &Value| json!({"profile": "ben", "device": ben.id, "key_package": package});
    let (once, always) = (invite(&out["one_time"][0]), invite(&out["last_resort"]));
    let mut join = |ben: &mut Phone, package: &Value| {
        ana.chat = vec![];
        ana.create(&dm());
        let change = ana.change(vec![package.clone()], vec![]).unwrap();
        ben.chat = vec![];
        ben.join(&change["welcome"], &dm())
    };
    let mut ben = ben.clone();
    assert!(join(&mut ben, &once).is_ok());
    assert_eq!(join(&mut ben, &once).unwrap_err(), "keys_gone");
    assert!(join(&mut ben, &always).is_ok());
    assert!(join(&mut ben, &always).is_ok());
    // Old invitation keys are wiped, so they can't be stolen later.
    ben.call(json!({"do": "key_packages", "count": 0, "now": NOW + 46 * 86_400}))
        .unwrap();
    assert_eq!(join(&mut ben, &always).unwrap_err(), "keys_gone");
}

#[test]
fn both_people_see_the_same_safety_code_until_a_device_changes() {
    let (mut ana, mut ben) = pair();
    let code = |phone: &mut Phone, a: &str, b: &str| {
        phone
            .call(json!({"do": "safety_code", "profiles": [a, b]}))
            .unwrap()["code"]
            .clone()
    };
    let first = code(&mut ana, "ana", "ben");
    assert_eq!(first.as_str().unwrap().len(), 60);
    assert_eq!(first, code(&mut ben, "ben", "ana"));
    let mut tablet = Phone::new("ben");
    let change = ben.change(vec![tablet.invitation()], vec![]).unwrap();
    ana.process(&change["commit"]).unwrap();
    assert_ne!(first, code(&mut ana, "ana", "ben"));
}

#[test]
fn failures_leave_the_stored_state_as_it_was() {
    let (mut ana, _) = pair();
    let input = |json: &str| {
        let mut out = vec![];
        for part in [&ana.device[..], &ana.chat[..], json.as_bytes()] {
            out.extend_from_slice(&(part.len() as u32).to_be_bytes());
            out.extend_from_slice(part);
        }
        out
    };
    let result = tngo_chat_core::exchange(&input("{\"do\":\"nonsense\"}"));
    assert_eq!(&result[..8], &[0; 8]);
    assert_eq!(&result[12..], b"{\"error\":\"command\"}");
    for junk in [&b""[..], b"x", &[255; 40]] {
        let result = tngo_chat_core::exchange(junk);
        assert!(contains(&result, b"error"));
    }
    ana.say("fine").unwrap();
}

#[test]
fn a_batch_goes_past_a_bad_message() {
    let (mut ana, mut ben) = pair();
    let (one, two) = (ana.say("one").unwrap(), ana.say("two").unwrap());
    let renewal = ana.change(vec![], vec![]).unwrap();
    ana.process(&renewal["commit"]).unwrap();
    let three = ana.say("three").unwrap();
    let out = ben
        .call(json!({"do": "process", "gone": [],
            "messages": [one, "AAAA", two, renewal["commit"], three]}))
        .unwrap();
    let texts: Vec<_> = out["results"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["text"].clone())
        .collect();
    assert_eq!(json!(texts), json!(["one", null, "two", null, "three"]));
    assert_eq!(out["epoch"], 2);
}

#[test]
fn an_owner_who_lost_every_device_can_return() {
    let (mut ana, mut ben) = (Phone::new("ana"), Phone::new("ben"));
    start(&squad(), &mut ana, &mut [&mut ben]);
    let removal = ben.change(vec![], vec![ana.name()]).unwrap();
    ben.process(&removal["commit"]).unwrap();
    let mut new_phone = Phone::new("ana");
    let back = new_phone.enter(&removal["group_info"], &squad()).unwrap();
    ben.process(&back["commit"]).unwrap();
    let message = ben.say("you're back").unwrap();
    assert_eq!(new_phone.hears(&message).unwrap(), "you're back");
}

#[test]
fn a_chat_can_move_to_fresh_encryption_started_by_any_member() {
    let (mut ana, mut ben) = pair();
    let mut next = dm();
    next["generation"] = json!(2);
    ben.chat = vec![];
    ben.create(&next);
    let change = ben.change(vec![ana.invitation()], vec![]).unwrap();
    ben.process(&change["commit"]).unwrap();
    ana.join(&change["welcome"], &next).unwrap();
    let message = ana.say("moved").unwrap();
    assert_eq!(ben.hears(&message).unwrap(), "moved");
}

#[test]
fn a_full_room_stays_usable() {
    // 200 devices is the most a chat may hold. This prints what that costs.
    let mut ana = Phone::new("ana");
    ana.create(&room());
    let mut others: Vec<_> = (0..199).map(|n| Phone::new(&format!("p{n}"))).collect();
    let invitations = others.iter_mut().map(|phone| phone.invitation()).collect();
    let change = ana.change(invitations, vec![]).unwrap();
    ana.process(&change["commit"]).unwrap();
    let last = others.last_mut().unwrap();
    last.join(&change["welcome"], &room()).unwrap();
    let started = std::time::Instant::now();
    let message = ana.say("full house").unwrap();
    let spoke = started.elapsed();
    assert_eq!(last.hears(&message).unwrap(), "full house");
    println!(
        "commit {} info {} welcome {} state {} send {spoke:?}",
        raw(&change["commit"]).len(),
        raw(&change["group_info"]).len(),
        raw(&change["welcome"]).len(),
        ana.chat.len()
    );
    assert!(raw(&change["welcome"]).len() < 1_500_000);
    let one_more = Phone::new("late").invitation();
    assert_eq!(ana.change(vec![one_more], vec![]).unwrap_err(), "policy");
}
