import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { parseVideoId } from "../lib/youtube";

interface Props {
  onRequest: (videoId: string, title: string) => void;
}

/** 링크 붙여넣기 → oEmbed로 제목 확인 → 신청. 검색(YouTube Data API)은 할당량 때문에 다음 단계에서 추가 */
export function RequestForm({ onRequest }: Props) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const videoId = parseVideoId(link);
    if (!videoId) {
      setError("YouTube 또는 YouTube Music의 곡 링크를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { title, author } = await api.oembed(videoId);
      onRequest(videoId, `${title} · ${author}`.slice(0, 200));
      setLink("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "곡 정보를 불러오지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="request-form" onSubmit={submit}>
      <input
        value={link}
        onChange={(e) => setLink(e.target.value)}
        placeholder="https://www.youtube.com/watch?v=…"
        inputMode="url"
        aria-label="YouTube 곡 링크"
      />
      <button className="primary" disabled={busy || !link.trim()}>
        {busy ? "확인 중…" : "신청"}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
