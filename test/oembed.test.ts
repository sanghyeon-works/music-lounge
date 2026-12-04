import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./helpers";

// 테스트와 Worker가 같은 isolate에서 돌기 때문에 전역 fetch를 바꿔 YouTube 응답을 흉내 낼 수 있음
const mockFetch = (impl: () => Promise<Response>) => vi.spyOn(globalThis, "fetch").mockImplementation(impl);

describe("GET /api/oembed", () => {
  afterEach(() => vi.restoreAllMocks());

  it("곡 제목과 채널명을 돌려준다", async () => {
    mockFetch(async () => Response.json({ title: "곡 제목", author_name: "가수" }));
    const res = await api("/api/oembed?videoId=dQw4w9WgXcQ");
    expect(res).toEqual({ status: 200, body: { title: "곡 제목", author: "가수" } });
  });

  it("잘못된 영상 ID는 외부 요청 없이 400", async () => {
    const spy = mockFetch(async () => Response.json({}));
    expect((await api("/api/oembed?videoId=bad")).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("시간 초과는 504", async () => {
    mockFetch(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    expect((await api("/api/oembed?videoId=dQw4w9WgXcQ")).status).toBe(504);
  });

  it("네트워크 오류는 502", async () => {
    mockFetch(async () => {
      throw new TypeError("network down");
    });
    expect((await api("/api/oembed?videoId=dQw4w9WgXcQ")).status).toBe(502);
  });

  it("재생할 수 없는 영상(YouTube 401/404)은 안내 문구와 404", async () => {
    mockFetch(async () => new Response("Unauthorized", { status: 401 }));
    const res = await api<{ error: string }>("/api/oembed?videoId=dQw4w9WgXcQ");
    expect(res.status).toBe(404);
    expect(res.body.error).toContain("재생할 수 없는 영상");
  });

  it("JSON이 아니거나 제목이 없는 응답은 502", async () => {
    mockFetch(async () => new Response("<html>", { status: 200 }));
    expect((await api("/api/oembed?videoId=dQw4w9WgXcQ")).status).toBe(502);
    mockFetch(async () => Response.json({ author_name: "가수" }));
    expect((await api("/api/oembed?videoId=dQw4w9WgXcQ")).status).toBe(502);
  });
});
