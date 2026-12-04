import type { SessionResponse } from "../../shared/protocol";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? "요청에 실패했어요.");
  return body as T;
}

export const api = {
  createRoom: (roomName: string, nickname: string) =>
    request<SessionResponse>("/api/rooms", { method: "POST", body: JSON.stringify({ roomName, nickname }) }),

  joinRoom: (code: string, nickname: string) =>
    request<SessionResponse>(`/api/rooms/${code}/join`, { method: "POST", body: JSON.stringify({ nickname }) }),

  recoverRoom: (code: string, recoveryCode: string, nickname: string) =>
    request<SessionResponse>(`/api/rooms/${code}/recover`, {
      method: "POST",
      body: JSON.stringify({ recoveryCode, nickname }),
    }),

  oembed: (videoId: string) =>
    request<{ title: string; author: string }>(`/api/oembed?videoId=${encodeURIComponent(videoId)}`),
};
