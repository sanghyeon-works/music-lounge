import type { SessionResponse } from "../../shared/protocol";

// 방별 참여 토큰은 이 브라우저에만 저장됨. 다른 기기에서는 다시 참여(방장은 복구 코드)해야 함
const key = (code: string) => `music-lounge:session:${code}`;

export function loadSession(code: string): SessionResponse | null {
  try {
    const raw = localStorage.getItem(key(code));
    return raw ? (JSON.parse(raw) as SessionResponse) : null;
  } catch {
    return null;
  }
}

export function saveSession(session: SessionResponse) {
  try {
    localStorage.setItem(key(session.code), JSON.stringify(session));
  } catch {
    // 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 새로고침 시 다시 참여
  }
}

export function clearSession(code: string) {
  try {
    localStorage.removeItem(key(code));
  } catch {
    // 무시
  }
}
