import { DurableObject } from "cloudflare:workers";
import {
  MAX_QUEUE,
  PLAYER_PROGRESS_INTERVAL_MS,
  clientCommandSchema,
  type ClientCommand,
  type NowPlaying,
  type Participant,
  type QueueItem,
  type Role,
  type RoomState,
  type ServerMessage,
} from "../shared/protocol";

interface Attachment {
  participantId: string;
}

interface ParticipantRow extends Record<string, SqlStorageValue> {
  id: string;
  name: string;
  role: Role;
}

interface QueueRow extends Record<string, SqlStorageValue> {
  id: string;
  video_id: string;
  title: string;
  requested_by: string;
  requested_by_name: string;
}

class CommandError extends Error {}

/** 예상 종료 시각 이후 재생 기기의 ended 신호를 기다려 주는 여유 시간 */
const END_GRACE_MS = 10_000;
/** 곡 길이를 모르는데 재생 기기도 없을 때 가정하는 곡 길이 */
const FALLBACK_DURATION_SEC = 300;
/** 이 시간 동안 위치 보고가 없으면 재생 기기가 멈춘 것으로 봄 (백그라운드 탭의 타이머 지연 감안) */
const PLAYER_STALE_MS = PLAYER_PROGRESS_INTERVAL_MS * 3;
/** 곡 길이를 모르지만 재생 기기가 살아 있을 때 다시 확인하는 간격 */
const RECHECK_MS = 30_000;

function randomToken(bytes = 24): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...buf)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * 방 하나 = Durable Object 인스턴스 하나.
 * 대기열·참여자·재생 상태를 내장 SQLite에 저장하고, 접속한 모든 기기에 WebSocket으로 상태를 보낸다.
 * 모든 커맨드가 이 인스턴스 안에서 순서대로 처리되므로 별도의 락이 필요 없다.
 */
export class RoomDurableObject extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.migrate();
    // 클라이언트의 keep-alive "ping"에 DO를 깨우지 않고 응답
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS participant (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS queue_item (
      id TEXT PRIMARY KEY,
      video_id TEXT NOT NULL,
      title TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      position INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    )`);
  }

  // ---------- meta helpers ----------

  private getMeta(key: string): string | null {
    const row = this.sql.exec<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, key).toArray()[0];
    return row?.value ?? null;
  }

  private setMeta(key: string, value: string | null) {
    if (value === null) this.sql.exec(`DELETE FROM meta WHERE key = ?`, key);
    else this.sql.exec(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value);
  }

  private get exists() {
    return this.getMeta("code") !== null;
  }

  private async addParticipant(name: string, role: Role) {
    const participantId = crypto.randomUUID();
    const token = randomToken();
    this.sql.exec(
      `INSERT INTO participant (id, name, role, token_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
      participantId,
      name,
      role,
      await sha256(token),
      Date.now(),
    );
    return { participantId, token };
  }

  // ---------- RPC (Worker에서 호출) ----------

  async create(code: string, roomName: string, hostName: string) {
    if (this.exists) return null; // 이미 사용 중인 코드
    const recoveryCode = randomToken(12);
    this.setMeta("code", code);
    this.setMeta("name", roomName);
    this.setMeta("recovery_hash", await sha256(recoveryCode));
    const session = await this.addParticipant(hostName, "host");
    return { ...session, recoveryCode };
  }

  async join(name: string) {
    if (!this.exists) return null;
    return this.addParticipant(name, "guest");
  }

  async recover(recoveryCode: string, name: string) {
    if (!this.exists) return null;
    if ((await sha256(recoveryCode)) !== this.getMeta("recovery_hash")) return null;
    return this.addParticipant(name, "host");
  }

  // ---------- WebSocket ----------

  async fetch(request: Request): Promise<Response> {
    const token = new URL(request.url).searchParams.get("token") ?? "";
    const tokenHash = await sha256(token);
    const participant = this.sql
      .exec<ParticipantRow>(`SELECT id, name, role FROM participant WHERE token_hash = ?`, tokenHash)
      .toArray()[0];
    if (!this.exists || !participant) return new Response("unauthorized", { status: 401 });

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    // Hibernation API: 연결이 유지돼도 메시지가 없으면 DO는 메모리에서 내려감
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ participantId: participant.id } satisfies Attachment);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const { participantId } = ws.deserializeAttachment() as Attachment;
    let command: ClientCommand;
    try {
      command = clientCommandSchema.parse(JSON.parse(String(message)));
    } catch {
      return this.send(ws, { type: "error", message: "잘못된 요청이에요." });
    }

    try {
      const changed = this.handle(participantId, command);
      if (changed) this.broadcast();
      await this.syncAlarm();
    } catch (err) {
      if (err instanceof CommandError) this.send(ws, { type: "error", message: err.message });
      else throw err;
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {
      // 이미 닫힌 연결
    }
    this.broadcast(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.broadcast(ws);
  }

  // ---------- 자동 넘김 (재생 기기가 끊기거나 ended 신호를 놓친 경우) ----------

  /** 현재 곡의 자동 넘김 시각. 곡 길이를 모르면 기본 길이로 가정 */
  private dueAt(playing: NowPlaying): number {
    return playing.startedAt + (playing.durationSec ?? FALLBACK_DURATION_SEC) * 1000 + END_GRACE_MS;
  }

  /** 재생 기기가 접속해 있고 최근에 위치를 보고했는지 */
  private playerHealthy(now: number): boolean {
    const playerId = this.getMeta("player_id");
    if (!playerId || !this.onlineIds().has(playerId)) return false;
    return now - Number(this.getMeta("player_report_at") ?? "0") < PLAYER_STALE_MS;
  }

  /** 현재 곡 기준으로 Alarm을 다시 건다. 재생 중인 곡이 없으면 해제 */
  private async syncAlarm() {
    const playing = this.nowPlaying();
    if (playing) await this.ctx.storage.setAlarm(this.dueAt(playing));
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const playing = this.nowPlaying();
    if (!playing) return;
    const now = Date.now();

    // 그 사이 위치 보고로 종료 시각이 뒤로 밀렸다면 다시 예약
    if (now < this.dueAt(playing)) return this.syncAlarm();

    // 곡 길이를 모르는데 재생 기기가 살아 있다면 곧 길이를 보고할 것이므로 조금 더 기다림
    if (playing.durationSec === null && this.playerHealthy(now)) {
      await this.ctx.storage.setAlarm(now + RECHECK_MS);
      return;
    }

    this.advance();
    this.broadcast();
    await this.syncAlarm();
  }

  // ---------- 커맨드 처리 ----------

  /** 커맨드를 적용하고, 모두에게 알려야 할 변경이 있었는지 돌려준다 */
  private handle(actorId: string, command: ClientCommand): boolean {
    const actor = this.sql.exec<ParticipantRow>(`SELECT id, name, role FROM participant WHERE id = ?`, actorId).toArray()[0];
    if (!actor) throw new CommandError("참여자 정보를 찾을 수 없어요.");
    const isHost = actor.role === "host";

    switch (command.type) {
      case "request_song": {
        const { count } = this.sql.exec<{ count: number }>(`SELECT COUNT(*) AS count FROM queue_item`).one();
        if (count >= MAX_QUEUE) throw new CommandError(`대기열은 최대 ${MAX_QUEUE}곡이에요.`);
        const { next } = this.sql.exec<{ next: number }>(`SELECT COALESCE(MAX(position), 0) + 1 AS next FROM queue_item`).one();
        this.sql.exec(
          `INSERT INTO queue_item (id, video_id, title, requested_by, position, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
          crypto.randomUUID(),
          command.videoId,
          command.title,
          actor.id,
          next,
          Date.now(),
        );
        if (!this.nowPlaying()) this.advance();
        return true;
      }
      case "remove_song": {
        const item = this.sql
          .exec<{ requested_by: string }>(`SELECT requested_by FROM queue_item WHERE id = ?`, command.itemId)
          .toArray()[0];
        if (!item) return false;
        if (!isHost && item.requested_by !== actor.id) throw new CommandError("내가 신청한 곡만 지울 수 있어요.");
        this.sql.exec(`DELETE FROM queue_item WHERE id = ?`, command.itemId);
        return true;
      }
      case "skip": {
        if (!isHost) throw new CommandError("방장만 곡을 넘길 수 있어요.");
        this.advance();
        return true;
      }
      case "claim_player": {
        // 방장이 지금 쓰는 기기(PC·모바일)를 재생 기기로 지정. 이전 기기는 자동으로 재생을 멈춤
        if (!isHost) throw new CommandError("방장만 재생 기기를 바꿀 수 있어요.");
        this.setMeta("player_id", actor.id);
        this.setMeta("player_report_at", String(Date.now()));
        return true;
      }
      case "player_ended": {
        // 재생 기기가 보낸, 현재 곡에 대한 종료 신호만 인정 (중복·지연 신호 무시)
        if (this.getMeta("player_id") !== actor.id) return false;
        if (this.nowPlaying()?.id !== command.itemId) return false;
        this.advance();
        return true;
      }
      case "player_progress": {
        if (this.getMeta("player_id") !== actor.id) return false;
        const playing = this.nowPlaying();
        if (playing?.id !== command.itemId) return false;
        // 실제 재생 위치로 시작 시각을 보정 → 일시정지·버퍼링만큼 자동 넘김 시각이 뒤로 밀림
        playing.startedAt = Date.now() - command.position * 1000;
        playing.durationSec = command.duration;
        this.setMeta("now_playing", JSON.stringify(playing));
        this.setMeta("player_report_at", String(Date.now()));
        // 다른 참여자에게 보여줄 변화는 없으므로 브로드캐스트하지 않음 (Alarm만 다시 걸림)
        return false;
      }
    }
  }

  private nowPlaying(): NowPlaying | null {
    const raw = this.getMeta("now_playing");
    return raw ? (JSON.parse(raw) as NowPlaying) : null;
  }

  /** 대기열 맨 앞 곡을 현재 곡으로 올린다 */
  private advance() {
    const next = this.sql
      .exec<QueueRow>(
        `SELECT q.id, q.video_id, q.title, q.requested_by, COALESCE(p.name, '') AS requested_by_name
         FROM queue_item q LEFT JOIN participant p ON p.id = q.requested_by
         ORDER BY q.position LIMIT 1`,
      )
      .toArray()[0];

    if (!next) {
      this.setMeta("now_playing", null);
      return;
    }
    this.sql.exec(`DELETE FROM queue_item WHERE id = ?`, next.id);
    const playing: NowPlaying = { ...toQueueItem(next), startedAt: Date.now(), durationSec: null };
    this.setMeta("now_playing", JSON.stringify(playing));
  }

  // ---------- 상태 브로드캐스트 ----------

  private onlineIds(exclude?: WebSocket): Set<string> {
    const ids = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const attachment = ws.deserializeAttachment() as Attachment | null;
      if (attachment) ids.add(attachment.participantId);
    }
    return ids;
  }

  private buildState(online: Set<string>): RoomState {
    const version = Number(this.getMeta("version") ?? "0") + 1;
    this.setMeta("version", String(version));

    const participants: Participant[] = this.sql
      .exec<ParticipantRow>(`SELECT id, name, role FROM participant ORDER BY created_at`)
      .toArray()
      .map((p) => ({ id: p.id, name: p.name, role: p.role, online: online.has(p.id) }));

    const queue = this.sql
      .exec<QueueRow>(
        `SELECT q.id, q.video_id, q.title, q.requested_by, COALESCE(p.name, '') AS requested_by_name
         FROM queue_item q LEFT JOIN participant p ON p.id = q.requested_by
         ORDER BY q.position`,
      )
      .toArray()
      .map(toQueueItem);

    return {
      code: this.getMeta("code") ?? "",
      name: this.getMeta("name") ?? "",
      version,
      nowPlaying: this.nowPlaying(),
      queue,
      participants,
      playerId: this.getMeta("player_id"),
    };
  }

  /** 접속 중인 모든 기기에 전체 상태를 보낸다. MVP는 스냅샷 방식, 커지면 patch로 전환 */
  private broadcast(exclude?: WebSocket) {
    const state = this.buildState(this.onlineIds(exclude));
    const roles = new Map(state.participants.map((p) => [p.id, p.role]));
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const attachment = ws.deserializeAttachment() as Attachment | null;
      if (!attachment) continue;
      const role = roles.get(attachment.participantId) ?? "guest";
      this.send(ws, { type: "state", state, you: { id: attachment.participantId, role } });
    }
  }

  private send(ws: WebSocket, message: ServerMessage) {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // 끊긴 연결은 webSocketClose에서 정리됨
    }
  }
}

function toQueueItem(row: QueueRow): QueueItem {
  return {
    id: row.id,
    videoId: row.video_id,
    title: row.title,
    requestedBy: row.requested_by,
    requestedByName: row.requested_by_name,
  };
}
