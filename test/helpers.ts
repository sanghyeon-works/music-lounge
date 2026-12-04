import { SELF } from "cloudflare:test";
import { WS_PROTOCOL, WS_TOKEN_PREFIX, type ServerMessage, type SessionResponse } from "../src/shared/protocol";

const BASE = "http://lounge.test";

export async function api<T = unknown>(path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await SELF.fetch(BASE + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as T };
}

export async function createRoom(nickname = "host") {
  const res = await api<SessionResponse>("/api/rooms", { roomName: "테스트 방", nickname });
  if (res.status !== 200) throw new Error(`create failed: ${res.status}`);
  return res.body;
}

export async function joinRoom(code: string, nickname = "guest") {
  const res = await api<SessionResponse>(`/api/rooms/${code}/join`, { nickname });
  if (res.status !== 200) throw new Error(`join failed: ${res.status}`);
  return res.body;
}

export interface TestSocket {
  status: number;
  protocol: string | null;
  ws: WebSocket;
  messages: ServerMessage[];
  closeCodes: number[];
  send: (command: unknown) => void;
  /** 가장 최근에 받은 상태 */
  state: () => Extract<ServerMessage, { type: "state" }>["state"];
  errors: () => string[];
}

/** 브라우저와 같은 방식(서브프로토콜에 토큰)으로 방에 WebSocket 연결 */
export async function connect(code: string, token: string | null): Promise<TestSocket> {
  const headers: Record<string, string> = { Upgrade: "websocket" };
  if (token !== null) headers["Sec-WebSocket-Protocol"] = `${WS_PROTOCOL}, ${WS_TOKEN_PREFIX}${token}`;
  const res = await SELF.fetch(`${BASE}/api/rooms/${code}/ws`, { headers });

  const messages: ServerMessage[] = [];
  const closeCodes: number[] = [];
  const ws = res.webSocket!;
  if (ws) {
    ws.accept();
    ws.addEventListener("message", (e) => {
      messages.push(JSON.parse(e.data as string));
    });
    ws.addEventListener("close", (e) => {
      closeCodes.push(e.code);
    });
  }
  return {
    status: res.status,
    protocol: res.headers.get("Sec-WebSocket-Protocol"),
    ws,
    messages,
    closeCodes,
    send: (command) => ws.send(JSON.stringify(command)),
    state: () => {
      const last = messages.filter((m) => m.type === "state").at(-1);
      if (!last || last.type !== "state") throw new Error("no state received yet");
      return last.state;
    },
    errors: () => messages.flatMap((m) => (m.type === "error" ? [m.message] : [])),
  };
}

/** 조건이 참이 될 때까지 기다림 (WebSocket 메시지는 비동기로 도착). 조건에서 예외가 나면 아직 아닌 것으로 봄 */
export async function waitFor(check: () => boolean, timeoutMs = 2000) {
  const start = Date.now();
  const passes = () => {
    try {
      return check();
    } catch {
      return false;
    }
  };
  while (!passes()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
}
