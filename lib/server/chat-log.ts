/** One ordered log for one chat. Everything in it was encrypted on a member's
 * device; this object can put it in order and deliver it, never read it.
 *
 * Order is what keeps a chat's keys in step: a change of members or keys counts
 * only if it was made at the chat's current stage ("epoch"), and a message is
 * taken only if it was encrypted for that stage. The first one wins, everyone
 * else catches up and tries again. So no device ever needs to keep old keys.
 *
 * Reached only through the Worker, after it has checked the account, the
 * device's signature and the member list. */

export const CHAT_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** Delivery receipt deduplication metadata follows its own explicit 14-day retention policy. */
const CHAT_ACCEPTED_TTL_MS = CHAT_TTL_MS;
const PAGE = 100;
/** Stops one chat from filling its storage; far above normal use in 14 days. */
const MAX_ENTRIES = 20_000;
/** A message that follows another this soon needs no second alert, unless the first was read. */
const ALERT_QUIET_MS = 5 * 60 * 1000;

type SqlValue = string | number | null;
export type ChatLogState = {
  storage: {
    sql: {
      exec<T extends Record<string, SqlValue>>(
        query: string,
        ...values: SqlValue[]
      ): { toArray(): T[] };
    };
    transactionSync<T>(action: () => T): T;
    setAlarm(at: number): Promise<void>;
    getAlarm(): Promise<number | null>;
  };
};

export type ChatLogEntry = {
  seq: number;
  kind: "change" | "message";
  from: string;
  id: string | null;
  body: string;
};
export type ChatLogView = {
  /** Nobody has set up the encryption for this chat yet. */
  open: boolean;
  epoch: number;
  devices: string[];
  /** Whether a device can let itself in with the stored public chat details. */
  enterable: boolean;
  /** This device's place: the entries after this number are still to come. */
  after: number | null;
  entries: ChatLogEntry[];
  welcome: string | null;
  /** This device missed entries that have since been deleted. */
  gap: boolean;
  /** This device had already read further: its storage is an older copy. */
  behind: boolean;
  /** How far each device has read, for "Delivered". */
  received: Record<string, number>;
  more: boolean;
};
export type ChatLogCommand =
  | { action: "read"; device: string; after: number | null }
  | { action: "info"; device: string }
  | {
      action: "message";
      device: string;
      epoch: number;
      id: string;
      body: string;
      /** Everyone else who may be alerted, with their devices. */
      others?: { profile: string; devices: string[] }[];
    }
  | {
      action: "change";
      device: string;
      epoch: number;
      body: string;
      info: string;
      welcome: string | null;
      added: string[];
      removed: string[];
      joining: boolean;
    }
  | { action: "erase" };

const refuse = (code: string, status = 409) => ({ error: code, status });

export class ChatLog {
  private ready = false;
  constructor(private ctx: ChatLogState) {}

  private rows<T extends Record<string, SqlValue>>(query: string, ...values: SqlValue[]) {
    return this.ctx.storage.sql.exec<T>(query, ...values).toArray();
  }

  private setUp() {
    if (this.ready) return;
    this.rows(`CREATE TABLE IF NOT EXISTS chat(
      one INTEGER PRIMARY KEY CHECK(one=1), epoch INTEGER NOT NULL, info TEXT)`);
    this.rows(`CREATE TABLE IF NOT EXISTS places(
      device TEXT PRIMARY KEY, after INTEGER NOT NULL, welcome TEXT, welcome_at INTEGER)`);
    const placeCols = this.rows<{ name: string }>("PRAGMA table_info(places)");
    if (!placeCols.some((col) => col.name === "welcome_at")) {
      this.rows("ALTER TABLE places ADD COLUMN welcome_at INTEGER");
    }
    this.rows(`CREATE TABLE IF NOT EXISTS entries(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, sender TEXT NOT NULL,
      id TEXT, body TEXT NOT NULL, at INTEGER NOT NULL)`);
    this.rows("CREATE INDEX IF NOT EXISTS entries_at ON entries(at)");
    // Remembers what was accepted after it is deleted, so a repeat is not a new message.
    this.rows(`CREATE TABLE IF NOT EXISTS accepted(
      sender TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL,
      PRIMARY KEY(sender,id))`);
    this.rows("CREATE INDEX IF NOT EXISTS accepted_at ON accepted(at)");
    this.ready = true;
  }

  private last() {
    return (
      this.rows<{ seq: number }>("SELECT seq FROM sqlite_sequence WHERE name='entries'")[0]?.seq ??
      0
    );
  }

  private chat() {
    return this.rows<{ epoch: number; info: string | null }>("SELECT epoch,info FROM chat")[0];
  }

  private place(device: string) {
    return this.rows<{ after: number; welcome: string | null }>(
      "SELECT after,welcome FROM places WHERE device=?",
      device,
    )[0];
  }

  /** Deletes what every device has, expired bodies/welcomes, and expired delivery receipts. */
  private tidy(now: number) {
    const slowest = this.rows<{ after: number | null }>("SELECT min(after) AS after FROM places")[0]
      ?.after;
    this.rows("DELETE FROM entries WHERE seq<=? OR at<=?", slowest ?? 0, now - CHAT_TTL_MS);
    this.rows("DELETE FROM accepted WHERE at<=?", now - CHAT_ACCEPTED_TTL_MS);
    this.rows(
      "UPDATE places SET welcome=NULL, welcome_at=NULL WHERE welcome IS NOT NULL AND (welcome_at IS NULL OR welcome_at<=?)",
      now - CHAT_TTL_MS,
    );
  }

  private add(kind: ChatLogEntry["kind"], sender: string, id: string | null, body: string) {
    return this.rows<{ seq: number }>(
      "INSERT INTO entries(kind,sender,id,body,at) VALUES(?,?,?,?,?) RETURNING seq",
      kind,
      sender,
      id,
      body,
      Date.now(),
    )[0].seq;
  }

  handle(command: ChatLogCommand) {
    this.setUp();
    return this.ctx.storage.transactionSync(() => {
      switch (command.action) {
        case "read":
          return this.read(command.device, command.after);
        case "info":
          return this.info();
        case "message":
          return this.message(command);
        case "change":
          return this.change(command);
        case "erase":
          for (const table of ["chat", "places", "entries", "accepted"])
            this.rows("DELETE FROM " + table);
          return { ok: true };
        default:
          return refuse("CHAT_INVALID", 400);
      }
    });
  }

  private info() {
    this.tidy(Date.now());
    const chat = this.chat();
    if (!chat?.info) return refuse("CHAT_NOT_OPEN", 404);
    return { epoch: chat.epoch, info: chat.info };
  }

  private read(device: string, after: number | null): ChatLogView {
    const now = Date.now();
    this.tidy(now);
    const chat = this.chat();
    let place = this.place(device);
    const last = this.last();
    if (place && after !== null && after > place.after && after <= last) {
      // Having read past its invitation, a device has no more use for it.
      this.rows(
        "UPDATE places SET after=?,welcome=NULL,welcome_at=NULL WHERE device=?",
        after,
        device,
      );
      place = { after, welcome: null };
      this.tidy(now);
    }
    const behind = !!place && after !== null && after < place.after;
    const from = place ? Math.max(place.after, after ?? 0) : 0;
    // Size the prefix before loading the encrypted bodies into Worker memory.
    // A single indivisible change may exceed the target and must still advance.
    let take = 0,
      bytes = 0;
    if (place)
      for (const { size } of this.rows<{ size: number }>(
        "SELECT length(CAST(body AS BLOB)) AS size FROM entries WHERE seq>? ORDER BY seq LIMIT ?",
        from,
        PAGE,
      )) {
        if (take && bytes + size > 1_500_000) break;
        take++;
        bytes += size;
      }
    const entries = place
      ? this.rows<ChatLogEntry>(
          'SELECT seq,kind,sender AS "from",id,body FROM entries WHERE seq>? ORDER BY seq LIMIT ?',
          from,
          take,
        )
      : [];
    const places = this.rows<{ device: string; after: number }>("SELECT device,after FROM places");
    // Entries are numbered without holes, so a hole means something was deleted.
    const next = entries[0]?.seq ?? last + 1;
    return {
      open: !!chat,
      epoch: chat?.epoch ?? 0,
      devices: places.map((row) => row.device),
      enterable: !!chat?.info,
      after: place ? from : null,
      entries,
      welcome: place?.welcome ?? null,
      gap: !!place && next !== from + 1,
      behind,
      received: Object.fromEntries(places.map((row) => [row.device, row.after])),
      more:
        entries.length === PAGE || (entries.length > 0 && entries[entries.length - 1].seq < last),
    };
  }

  /** Whether a member's devices should show an alert for the message just added. Nobody was
   * alerted moments ago without having picked that message up since. */
  private alertable(devices: string[], before: number) {
    const marks = devices.map(() => "?").join(",");
    const read = this.rows<{ after: number | null }>(
      `SELECT max(after) AS after FROM places WHERE device IN (${marks})`,
      ...devices,
    )[0].after;
    if (read === null) return false;
    return !this.rows(
      `SELECT 1 AS waiting FROM entries WHERE kind='message' AND seq>? AND seq<? AND at>?
 AND sender NOT IN (${marks}) LIMIT 1`,
      read,
      before,
      Date.now() - ALERT_QUIET_MS,
      ...devices,
    ).length;
  }

  private message(command: Extract<ChatLogCommand, { action: "message" }>) {
    this.tidy(Date.now());
    const chat = this.chat();
    if (!chat || !this.place(command.device)) return refuse("CHAT_NOT_MEMBER", 403);
    const known = this.rows<{ seq: number }>(
      "SELECT seq FROM accepted WHERE sender=? AND id=?",
      command.device,
      command.id,
    )[0];
    if (known) return { seq: known.seq };
    if (command.epoch !== chat.epoch) return refuse("CHAT_MOVED_ON");
    const size = this.rows<{ n: number }>("SELECT count(*) AS n FROM entries")[0].n;
    if (size >= MAX_ENTRIES) return refuse("CHAT_FULL", 429);
    const seq = this.add("message", command.device, command.id, command.body);
    this.rows(
      "INSERT INTO accepted(sender,id,seq,at) VALUES(?,?,?,?)",
      command.device,
      command.id,
      seq,
      Date.now(),
    );
    const alert = (command.others ?? []).flatMap(({ profile, devices }) =>
      this.alertable(devices, seq) ? [profile] : [],
    );
    return { seq, alert };
  }

  private change(command: Extract<ChatLogCommand, { action: "change" }>) {
    const now = Date.now();
    this.tidy(now);
    let chat = this.chat();
    if (!chat && command.epoch === 0 && !command.joining) {
      // The first change sets the chat up, in one step so it can't be half done.
      this.rows("INSERT INTO chat(one,epoch,info) VALUES(1,0,NULL)");
      this.rows(
        "INSERT INTO places(device,after,welcome,welcome_at) VALUES(?,?,NULL,NULL)",
        command.device,
        0,
      );
      chat = { epoch: 0, info: null };
    }
    if (!chat) return refuse("CHAT_NOT_OPEN", 404);
    if (command.epoch !== chat.epoch) return refuse("CHAT_MOVED_ON");
    if (!command.joining && !this.place(command.device)) return refuse("CHAT_NOT_MEMBER", 403);
    const seq = this.add("change", command.device, null, command.body);
    this.rows("UPDATE chat SET epoch=epoch+1,info=?", command.info);
    for (const device of command.removed) this.rows("DELETE FROM places WHERE device=?", device);
    const welcomeAt = command.welcome ? now : null;
    for (const device of command.added)
      this.rows(
        "INSERT OR REPLACE INTO places(device,after,welcome,welcome_at) VALUES(?,?,?,?)",
        device,
        seq,
        command.welcome,
        welcomeAt,
      );
    if (command.joining)
      this.rows(
        "INSERT OR REPLACE INTO places(device,after,welcome,welcome_at) VALUES(?,?,NULL,NULL)",
        command.device,
        seq,
      );
    return { seq, epoch: chat.epoch + 1 };
  }

  async alarm() {
    this.setUp();
    this.tidy(Date.now());
    await this.schedule();
  }

  private async schedule() {
    const entryOldest = this.rows<{ at: number | null }>("SELECT min(at) AS at FROM entries")[0]
      ?.at;
    const acceptedOldest = this.rows<{ at: number | null }>("SELECT min(at) AS at FROM accepted")[0]
      ?.at;
    const welcomeOldest = this.rows<{ at: number | null }>(
      "SELECT min(welcome_at) AS at FROM places WHERE welcome IS NOT NULL AND welcome_at IS NOT NULL",
    )[0]?.at;
    const deadlines: number[] = [];
    if (entryOldest != null) deadlines.push(entryOldest + CHAT_TTL_MS);
    if (acceptedOldest != null) deadlines.push(acceptedOldest + CHAT_ACCEPTED_TTL_MS);
    if (welcomeOldest != null) deadlines.push(welcomeOldest + CHAT_TTL_MS);
    if (!deadlines.length) return;
    const due = Math.min(...deadlines);
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > due) await this.ctx.storage.setAlarm(due);
  }

  async fetch(request: Request): Promise<Response> {
    const headers = { "cache-control": "no-store" };
    try {
      if (request.method !== "POST") return new Response(null, { status: 405, headers });
      const result = this.handle((await request.json()) as ChatLogCommand);
      await this.schedule();
      const status = "error" in result ? result.status : 200;
      return Response.json(result, { status, headers });
    } catch {
      // Never log what came in: it names devices and holds encrypted content.
      return Response.json({ error: "CHAT_UNAVAILABLE", status: 503 }, { status: 503, headers });
    }
  }
}

export type ChatLogNamespace = {
  getByName(name: string): { fetch(request: Request): Promise<Response> };
};
