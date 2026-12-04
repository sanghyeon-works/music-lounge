// 프론트엔드와 Worker가 함께 쓰는 타입·검증 스키마
import { z } from "zod";

export const MAX_QUEUE = 200;
/** 방당 최대 참여자 수 (나간 사람은 빠짐) */
export const MAX_PARTICIPANTS = 50;

/**
 * WebSocket 서브프로토콜. 토큰을 URL에 넣으면 로그에 남을 수 있어서
 * `new WebSocket(url, [WS_PROTOCOL, WS_TOKEN_PREFIX + token])` 형태로 헤더에 담아 보낸다.
 */
export const WS_PROTOCOL = "music-lounge";
export const WS_TOKEN_PREFIX = "token.";

/** 서버가 연결을 끊으며 보내는 코드. 이 코드로 닫히면 클라이언트는 재연결하지 않음 */
export const WS_CLOSE_LEFT = 4001;
export const WS_CLOSE_REVOKED = 4003;
export const ROOM_CODE_RE = /^[A-Z0-9]{6}$/;
export const VIDEO_ID_RE = /^[\w-]{11}$/;

export type Role = "host" | "guest";

export interface Participant {
  id: string;
  name: string;
  role: Role;
  online: boolean;
}

export interface QueueItem {
  id: string;
  videoId: string;
  title: string;
  requestedBy: string;
  requestedByName: string;
}

export interface NowPlaying extends QueueItem {
  /** 곡이 0초부터 재생됐다면 시작했을 시각. 재생 기기의 위치 보고로 계속 보정됨 */
  startedAt: number;
  /** 재생 기기가 알려준 곡 길이(초). 아직 모르면 null */
  durationSec: number | null;
}

export interface RoomState {
  code: string;
  name: string;
  version: number;
  nowPlaying: NowPlaying | null;
  queue: QueueItem[];
  participants: Participant[];
  /** 지금 소리를 내는 기기(참여자 ID). PC든 모바일이든 상관없음 */
  playerId: string | null;
}

export const nicknameSchema = z.string().trim().min(1).max(20);

export const createRoomSchema = z.object({
  roomName: z.string().trim().min(1).max(30),
  nickname: nicknameSchema,
});

export const joinRoomSchema = z.object({ nickname: nicknameSchema });

export const recoverRoomSchema = z.object({
  recoveryCode: z.string().trim().min(1),
  nickname: nicknameSchema,
});

export const clientCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("request_song"),
    videoId: z.string().regex(VIDEO_ID_RE),
    title: z.string().trim().min(1).max(200),
  }),
  z.object({ type: z.literal("remove_song"), itemId: z.string() }),
  z.object({ type: z.literal("skip") }),
  z.object({ type: z.literal("claim_player") }),
  z.object({ type: z.literal("leave") }),
  z.object({ type: z.literal("player_ended"), itemId: z.string() }),
  // 재생 기기가 주기적으로 보내는 재생 위치·곡 길이(초). 연결이 끊겨도 서버가 곡을 넘길 수 있게 함
  z.object({
    type: z.literal("player_progress"),
    itemId: z.string(),
    position: z.number().nonnegative().max(86_400),
    duration: z.number().positive().max(86_400),
  }),
]);

/** 재생 기기가 재생 위치를 보고하는 간격 */
export const PLAYER_PROGRESS_INTERVAL_MS = 15_000;
export type ClientCommand = z.infer<typeof clientCommandSchema>;

export type ServerMessage =
  | { type: "state"; state: RoomState; you: { id: string; role: Role } }
  | { type: "error"; message: string };

/** 방 생성·참여·복구 API 공통 응답 */
export interface SessionResponse {
  code: string;
  participantId: string;
  token: string;
  recoveryCode?: string;
}
