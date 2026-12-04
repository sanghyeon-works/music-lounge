import { useCallback, useEffect, useRef, useState } from "react";
import {
  WS_CLOSE_LEFT,
  WS_CLOSE_REVOKED,
  WS_PROTOCOL,
  WS_TOKEN_PREFIX,
  type ClientCommand,
  type Role,
  type RoomState,
  type ServerMessage,
} from "../../shared/protocol";

/** unauthorized: 토큰이 무효(방 삭제 등) / revoked: 다른 기기에서 방장 권한을 복구함 / left: 방을 나감 */
export type ConnectionStatus = "connecting" | "open" | "closed" | "unauthorized" | "revoked" | "left";

const PING_INTERVAL_MS = 25_000;
const MAX_BACKOFF_MS = 10_000;

/** 방 WebSocket 연결. 끊기면 지수 백오프로 재연결하고, 접속할 때마다 전체 상태를 다시 받는다 */
export function useRoomSocket(code: string, token: string | null) {
  const [state, setState] = useState<RoomState | null>(null);
  const [you, setYou] = useState<{ id: string; role: Role } | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!token) return;
    let disposed = false;
    let retry = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;

    const connect = () => {
      setStatus("connecting");
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      // 토큰은 URL(로그에 남을 수 있음) 대신 서브프로토콜 헤더로 전달
      const ws = new WebSocket(`${protocol}//${location.host}/api/rooms/${code}/ws`, [
        WS_PROTOCOL,
        WS_TOKEN_PREFIX + token,
      ]);
      socketRef.current = ws;
      let opened = false;

      ws.onopen = () => {
        opened = true;
        retry = 0;
        setStatus("open");
        pingTimer = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send("ping"), PING_INTERVAL_MS);
      };

      ws.onmessage = (event) => {
        if (event.data === "pong") return;
        const message = JSON.parse(event.data as string) as ServerMessage;
        if (message.type === "state") {
          setState(message.state);
          setYou(message.you);
        } else {
          setError(message.message);
        }
      };

      ws.onclose = (event) => {
        clearInterval(pingTimer);
        if (disposed) return;
        if (event.code === WS_CLOSE_LEFT) return setStatus("left");
        if (event.code === WS_CLOSE_REVOKED) return setStatus("revoked");
        // 한 번도 열리지 못하고 닫혔다면 토큰이 무효일 가능성이 큼(서버가 401 응답)
        if (!opened && retry >= 2) {
          setStatus("unauthorized");
          return;
        }
        setStatus("closed");
        retryTimer = setTimeout(connect, Math.min(1000 * 2 ** retry++, MAX_BACKOFF_MS));
      };
    };

    connect();
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      socketRef.current?.close();
    };
  }, [code, token]);

  const send = useCallback((command: ClientCommand) => {
    const ws = socketRef.current;
    if (ws?.readyState !== WebSocket.OPEN) {
      setError("연결이 끊겨 있어요. 잠시 후 다시 시도해 주세요.");
      return;
    }
    setError(null);
    ws.send(JSON.stringify(command));
  }, []);

  return { state, you, status, error, clearError: () => setError(null), send };
}
