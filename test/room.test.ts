import { env, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { MAX_PARTICIPANTS, WS_CLOSE_LEFT, WS_CLOSE_REVOKED, WS_PROTOCOL } from "../src/shared/protocol";
import { ROOM_TTL_MS } from "../src/worker/room";
import { api, connect, createRoom, joinRoom, waitFor } from "./helpers";

const stubFor = (code: string) => env.ROOM.get(env.ROOM.idFromName(code));

/** DO 내부 meta 값을 직접 바꿔 시간 경과를 흉내 냄 */
async function setMeta(code: string, key: string, value: string) {
  await runInDurableObject(stubFor(code), (_instance, state) => {
    state.storage.sql.exec(
      `INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      key,
      value,
    );
  });
}

async function getMeta(code: string, key: string) {
  return runInDurableObject(stubFor(code), (_instance, state) => {
    const row = state.storage.sql.exec<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, key).toArray()[0];
    return row?.value ?? null;
  });
}

describe("방 생성·참여", () => {
  it("방을 만들고 참여하면 둘 다 실시간 상태에 보인다", async () => {
    const host = await createRoom("방장");
    const guest = await joinRoom(host.code, "게스트");
    const h = await connect(host.code, host.token);
    const g = await connect(host.code, guest.token);

    await waitFor(() => h.state().participants.every((p) => p.online) && g.state().participants.length === 2);
    expect(h.state().participants.map((p) => [p.name, p.role])).toEqual([
      ["방장", "host"],
      ["게스트", "guest"],
    ]);
    expect(g.state().code).toBe(host.code);
  });

  it("없는 방 코드로 참여하면 404이고 저장 공간을 만들지 않는다", async () => {
    const res = await api("/api/rooms/ZZZZZZ/join", { nickname: "x" });
    expect(res.status).toBe(404);

    const tables = await runInDurableObject(stubFor("ZZZZZZ"), (_instance, state) =>
      state.storage.sql.exec(`SELECT name FROM sqlite_master WHERE type = 'table'`).toArray(),
    );
    expect(tables).toEqual([]);
  });

  it(`최대 ${MAX_PARTICIPANTS}명까지만 참여할 수 있다`, async () => {
    const host = await createRoom();
    for (let i = 1; i < MAX_PARTICIPANTS; i++) await joinRoom(host.code, `g${i}`);
    const res = await api(`/api/rooms/${host.code}/join`, { nickname: "넘침" });
    expect(res.status).toBe(409);
  });
});

describe("WebSocket 인증", () => {
  it("서브프로토콜로 받은 토큰으로 인증하고, 토큰은 응답 헤더에 돌려주지 않는다", async () => {
    const host = await createRoom();
    const h = await connect(host.code, host.token);
    expect(h.status).toBe(101);
    expect(h.protocol).toBe(WS_PROTOCOL);
  });

  it("토큰이 없거나 틀리면 거부한다", async () => {
    const host = await createRoom();
    expect((await connect(host.code, null)).status).toBe(401);
    expect((await connect(host.code, "wrong")).status).toBe(401);
  });
});

describe("방장 복구", () => {
  it("복구하면 이전 기기 연결·토큰·복구 코드가 모두 무효가 되고 방장은 한 명으로 유지된다", async () => {
    const host = await createRoom("원래 방장");
    const old = await connect(host.code, host.token);
    old.send({ type: "claim_player" });
    await waitFor(() => old.messages.length > 0 && old.state().playerId === host.participantId);

    const recovered = await api<{ token: string; recoveryCode: string; participantId: string }>(
      `/api/rooms/${host.code}/recover`,
      { recoveryCode: host.recoveryCode, nickname: "새 기기" },
    );
    expect(recovered.status).toBe(200);
    expect(recovered.body.recoveryCode).not.toBe(host.recoveryCode);

    // 이전 기기는 권한 회수 코드로 끊기고, 이전 토큰으로는 다시 접속할 수 없음
    await waitFor(() => old.closeCodes.length > 0);
    expect(old.closeCodes[0]).toBe(WS_CLOSE_REVOKED);
    expect((await connect(host.code, host.token)).status).toBe(401);

    // 이전 복구 코드는 더 이상 쓸 수 없음
    const reuse = await api(`/api/rooms/${host.code}/recover`, { recoveryCode: host.recoveryCode, nickname: "x" });
    expect(reuse.status).toBe(403);

    const fresh = await connect(host.code, recovered.body.token);
    await waitFor(() => fresh.messages.length > 0);
    const state = fresh.state();
    expect(state.participants.filter((p) => p.role === "host")).toHaveLength(1);
    expect(state.participants[0].name).toBe("새 기기");
    // 이전 기기가 재생 중이었으므로 재생 기기 지정이 해제됨
    expect(state.playerId).toBeNull();
  });
});

describe("나가기", () => {
  it("게스트가 나가면 참여자에서 빠지지만 신청한 곡과 이름은 남는다", async () => {
    const host = await createRoom();
    const guest = await joinRoom(host.code, "떠날 사람");
    const h = await connect(host.code, host.token);
    const g = await connect(host.code, guest.token);

    g.send({ type: "request_song", videoId: "aaaaaaaaaaa", title: "첫 곡" });
    g.send({ type: "request_song", videoId: "bbbbbbbbbbb", title: "둘째 곡" });
    g.send({ type: "leave" });

    await waitFor(() => g.closeCodes.length > 0);
    expect(g.closeCodes[0]).toBe(WS_CLOSE_LEFT);
    await waitFor(() => h.state().participants.length === 1);
    expect(h.state().nowPlaying?.requestedByName).toBe("떠날 사람");
    expect(h.state().queue.map((q) => q.requestedByName)).toEqual(["떠날 사람"]);
    expect((await connect(host.code, guest.token)).status).toBe(401);
  });

  it("방장은 나갈 수 없다", async () => {
    const host = await createRoom();
    const h = await connect(host.code, host.token);
    h.send({ type: "leave" });
    await waitFor(() => h.errors().length > 0);
    expect(h.errors()[0]).toContain("방장은");
  });
});

describe("Alarm: 곡 자동 넘김", () => {
  it("예상 종료 시각이 지나면 재생 기기 없이도 다음 곡으로 넘어간다", async () => {
    const host = await createRoom();
    const h = await connect(host.code, host.token);
    h.send({ type: "request_song", videoId: "aaaaaaaaaaa", title: "A" });
    h.send({ type: "request_song", videoId: "bbbbbbbbbbb", title: "B" });
    await waitFor(() => h.state().queue.length === 1);

    // 3초짜리 곡이 1분 전에 시작한 것으로 만든 뒤 Alarm 실행
    const playing = { ...h.state().nowPlaying!, startedAt: Date.now() - 60_000, durationSec: 3 };
    await setMeta(host.code, "now_playing", JSON.stringify(playing));
    expect(await runDurableObjectAlarm(stubFor(host.code))).toBe(true);

    await waitFor(() => h.state().nowPlaying?.title === "B");
    expect(h.state().queue).toHaveLength(0);
  });

  it("종료 시각 전이면 넘기지 않고 다시 예약한다", async () => {
    const host = await createRoom();
    const h = await connect(host.code, host.token);
    h.send({ type: "request_song", videoId: "aaaaaaaaaaa", title: "A" });
    await waitFor(() => h.state().nowPlaying !== null);

    await runDurableObjectAlarm(stubFor(host.code));
    expect(await getMeta(host.code, "now_playing")).toContain('"title":"A"');
    const alarm = await runInDurableObject(stubFor(host.code), (_i, state) => state.storage.getAlarm());
    expect(alarm).toBeGreaterThan(Date.now());
  });
});

describe("Alarm: 방 만료", () => {
  it("마지막 활동 후 7일이 지나고 접속자가 없으면 방이 통째로 삭제된다", async () => {
    const host = await createRoom();
    await setMeta(host.code, "last_active_at", String(Date.now() - ROOM_TTL_MS - 1000));

    expect(await runDurableObjectAlarm(stubFor(host.code))).toBe(true);

    const leftover = await runInDurableObject(stubFor(host.code), async (_i, state) => ({
      tables: state.storage.sql.exec(`SELECT name FROM sqlite_master WHERE type = 'table'`).toArray(),
      alarm: await state.storage.getAlarm(),
    }));
    expect(leftover).toEqual({ tables: [], alarm: null });
    expect((await api(`/api/rooms/${host.code}/join`, { nickname: "x" })).status).toBe(404);
  });

  it("만료 시각이 지나도 접속자가 있으면 연장한다", async () => {
    const host = await createRoom();
    const h = await connect(host.code, host.token);
    await waitFor(() => h.messages.length > 0);
    await setMeta(host.code, "last_active_at", String(Date.now() - ROOM_TTL_MS - 1000));

    await runDurableObjectAlarm(stubFor(host.code));
    expect(Number(await getMeta(host.code, "last_active_at"))).toBeGreaterThan(Date.now() - 5000);
    expect((await api(`/api/rooms/${host.code}/join`, { nickname: "x" })).status).toBe(200);
  });
});

describe("권한", () => {
  it("게스트는 곡을 넘길 수 없고, 남의 곡을 지울 수 없다", async () => {
    const host = await createRoom();
    const guest = await joinRoom(host.code);
    const h = await connect(host.code, host.token);
    const g = await connect(host.code, guest.token);

    h.send({ type: "request_song", videoId: "aaaaaaaaaaa", title: "A" });
    h.send({ type: "request_song", videoId: "bbbbbbbbbbb", title: "B" });
    await waitFor(() => g.messages.length > 0 && g.state().queue.length === 1);

    g.send({ type: "skip" });
    g.send({ type: "remove_song", itemId: g.state().queue[0].id });
    await waitFor(() => g.errors().length === 2);
    expect(g.errors()).toEqual(["방장만 곡을 넘길 수 있어요.", "내가 신청한 곡만 지울 수 있어요."]);
  });
});
