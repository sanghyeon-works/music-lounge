import { Hono } from "hono";
import {
  MAX_PARTICIPANTS,
  ROOM_CODE_RE,
  VIDEO_ID_RE,
  createRoomSchema,
  joinRoomSchema,
  recoverRoomSchema,
  type SessionResponse,
} from "../shared/protocol";
import { RoomDurableObject } from "./room";

export { RoomDurableObject };

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const OEMBED_TIMEOUT_MS = 5_000;

function randomRoomCode(length = 6): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

function roomStub(env: Env, code: string) {
  return env.ROOM.get(env.ROOM.idFromName(code));
}

const app = new Hono<{ Bindings: Env }>().basePath("/api");

// 방 생성: 겹치지 않는 코드를 찾을 때까지 몇 번 시도
app.post("/rooms", async (c) => {
  const parsed = createRoomSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "방 이름과 닉네임을 확인해 주세요." }, 400);

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomRoomCode();
    const session = await roomStub(c.env, code).create(code, parsed.data.roomName, parsed.data.nickname);
    if (session) return c.json<SessionResponse>({ code, ...session });
  }
  return c.json({ error: "방을 만들지 못했어요. 다시 시도해 주세요." }, 503);
});

app.post("/rooms/:code/join", async (c) => {
  const code = c.req.param("code");
  if (!ROOM_CODE_RE.test(code)) return c.json({ error: "방 코드를 확인해 주세요." }, 400);
  const parsed = joinRoomSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "닉네임을 확인해 주세요." }, 400);

  const result = await roomStub(c.env, code).join(parsed.data.nickname);
  if (result.status === "not_found") return c.json({ error: "존재하지 않는 방이에요." }, 404);
  if (result.status === "full") return c.json({ error: `방이 가득 찼어요. (최대 ${MAX_PARTICIPANTS}명)` }, 409);
  return c.json<SessionResponse>({ code, participantId: result.participantId, token: result.token });
});

app.post("/rooms/:code/recover", async (c) => {
  const code = c.req.param("code");
  if (!ROOM_CODE_RE.test(code)) return c.json({ error: "방 코드를 확인해 주세요." }, 400);
  const parsed = recoverRoomSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "복구 코드와 닉네임을 확인해 주세요." }, 400);

  const session = await roomStub(c.env, code).recover(parsed.data.recoveryCode, parsed.data.nickname);
  if (!session) return c.json({ error: "복구 코드가 맞지 않아요." }, 403);
  return c.json<SessionResponse>({ code, ...session });
});

// 실시간 연결: 토큰 검증과 WebSocket 처리는 방(DO)이 맡음
app.get("/rooms/:code/ws", async (c) => {
  const code = c.req.param("code");
  if (!ROOM_CODE_RE.test(code)) return c.text("bad room code", 400);
  if (c.req.header("Upgrade") !== "websocket") return c.text("expected websocket", 426);
  return roomStub(c.env, code).fetch(c.req.raw);
});

// YouTube 곡 제목 조회. oEmbed는 Data API 할당량을 쓰지 않음
app.get("/oembed", async (c) => {
  const videoId = c.req.query("videoId") ?? "";
  if (!VIDEO_ID_RE.test(videoId)) return c.json({ error: "잘못된 영상 ID예요." }, 400);

  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${videoId}`,
  )}`;
  let res: Response;
  try {
    res = await fetch(url, {
      cf: { cacheTtl: 86400, cacheEverything: true },
      signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return timedOut
      ? c.json({ error: "YouTube 응답이 늦어요. 잠시 후 다시 시도해 주세요." }, 504)
      : c.json({ error: "YouTube에 연결하지 못했어요. 잠시 후 다시 시도해 주세요." }, 502);
  }
  // 비공개·삭제·임베드 금지 영상은 YouTube가 401/404를 돌려줌
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    return c.json({ error: "재생할 수 없는 영상이에요. 비공개·삭제되었거나 퍼가기가 막혀 있어요." }, 404);
  }
  if (!res.ok) return c.json({ error: "곡 정보를 불러오지 못했어요." }, 502);

  const data = await res.json<{ title?: unknown; author_name?: unknown }>().catch(() => null);
  if (typeof data?.title !== "string" || !data.title) return c.json({ error: "곡 정보를 불러오지 못했어요." }, 502);
  return c.json({ title: data.title, author: typeof data.author_name === "string" ? data.author_name : "" });
});

app.notFound((c) => c.json({ error: "not found" }, 404));

export default app;
