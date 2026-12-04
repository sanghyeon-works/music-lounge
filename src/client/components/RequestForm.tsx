import { Link2, Loader2, Send } from "lucide-react";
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
      onRequest(videoId, (author ? `${title} · ${author}` : title).slice(0, 200));
      setLink("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "곡 정보를 불러오지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel request-panel" aria-labelledby="request-title">
      <span className="eyebrow">REQUEST</span>
      <h2 id="request-title">듣고 싶은 곡을 신청해요</h2>
      <p className="hint">YouTube · YouTube Music 공유 링크를 붙여 넣으면 제목을 자동으로 불러와요.</p>
      <form className="request-form" onSubmit={submit}>
        <label className="field">
          <Link2 size={16} aria-hidden="true" />
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=…"
            inputMode="url"
            aria-label="YouTube 곡 링크"
          />
        </label>
        <button className="button primary" disabled={busy || !link.trim()}>
          {busy ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
          {busy ? "확인 중" : "신청"}
        </button>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
