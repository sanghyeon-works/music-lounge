import { useEffect, useState, type FormEvent } from "react";
import type { SessionResponse } from "../../shared/protocol";
import { QueueList } from "../components/QueueList";
import { RequestForm } from "../components/RequestForm";
import { YouTubePlayer } from "../components/YouTubePlayer";
import { useRoomSocket } from "../hooks/useRoomSocket";
import { api } from "../lib/api";
import { navigate } from "../lib/navigation";
import { clearSession, loadSession, saveSession } from "../lib/session";

export function Room({ code }: { code: string }) {
  const [session, setSession] = useState<SessionResponse | null>(() => loadSession(code));

  if (!session) return <JoinForm code={code} onJoined={setSession} />;
  return (
    <RoomView
      code={code}
      session={session}
      onLeave={() => {
        clearSession(code);
        setSession(null);
      }}
    />
  );
}

function JoinForm({ code, onJoined }: { code: string; onJoined: (s: SessionResponse) => void }) {
  const [nickname, setNickname] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoverMode, setRecoverMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = recoverMode
        ? await api.recoverRoom(code, recoveryCode, nickname)
        : await api.joinRoom(code, nickname);
      saveSession(session);
      onJoined(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "참여하지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="home">
      <section className="card">
        <h2>{recoverMode ? "방장 권한 복구" : "방 참여"} · {code}</h2>
        <form onSubmit={submit}>
          <input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="내 닉네임" maxLength={20} />
          {recoverMode && (
            <input value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} placeholder="복구 코드" />
          )}
          <button className="primary" disabled={busy || !nickname.trim() || (recoverMode && !recoveryCode.trim())}>
            {recoverMode ? "복구하기" : "참여하기"}
          </button>
        </form>
        <button className="link" onClick={() => setRecoverMode((v) => !v)}>
          {recoverMode ? "일반 참여로 돌아가기" : "방장 권한 복구하기"}
        </button>
        {error && <p className="error">{error}</p>}
      </section>
      <button className="link" onClick={() => navigate("/")}>
        처음으로
      </button>
    </main>
  );
}

function RoomView({ code, session, onLeave }: { code: string; session: SessionResponse; onLeave: () => void }) {
  const { state, you, status, error, clearError, send } = useRoomSocket(code, session.token);
  const [showRecovery, setShowRecovery] = useState(Boolean(session.recoveryCode));

  useEffect(() => {
    if (status !== "left") return;
    onLeave();
    navigate("/");
  }, [status]);

  if (status === "left") return null;
  if (status === "unauthorized" || status === "revoked") {
    return (
      <main className="home">
        <p className="error">
          {status === "revoked"
            ? "다른 기기에서 방장 권한을 복구해서 이 기기의 연결이 해제됐어요."
            : "참여 정보가 만료됐거나 방이 삭제됐어요."}
        </p>
        <button className="primary" onClick={onLeave}>
          다시 참여
        </button>
      </main>
    );
  }
  if (!state || !you) return <main className="home"><p>방에 연결하고 있어요…</p></main>;

  const isHost = you.role === "host";
  const isPlayer = state.playerId === you.id;
  const player = state.participants.find((p) => p.id === state.playerId);
  const playerOnline = Boolean(player?.online);

  const copyLink = () => navigator.clipboard?.writeText(`${location.origin}/r/${code}`);

  return (
    <main className="room">
      <header className="room-header">
        <div>
          <h1>{state.name}</h1>
          <button className="link" onClick={copyLink}>
            방 코드 {code} · 링크 복사
          </button>
        </div>
        <span className={`status status-${status}`}>{status === "open" ? "연결됨" : "재연결 중…"}</span>
      </header>

      {isHost && showRecovery && session.recoveryCode && (
        <div className="notice">
          <p>
            방장 복구 코드: <code>{session.recoveryCode}</code>
          </p>
          <p className="hint">다른 기기·브라우저에서 방장 권한을 이어받을 때 필요해요. 따로 보관해 주세요.</p>
          <button className="ghost" onClick={() => setShowRecovery(false)}>
            확인
          </button>
        </div>
      )}

      {error && (
        <div className="error" role="alert">
          {error} <button className="link" onClick={clearError}>닫기</button>
        </div>
      )}

      <section className="card now-playing">
        <h2>지금 재생 중</h2>
        {state.nowPlaying ? (
          <p className="title">
            {state.nowPlaying.title} <span className="meta">· {state.nowPlaying.requestedByName} 님 신청</span>
          </p>
        ) : (
          <p className="empty">재생 중인 곡이 없어요.</p>
        )}

        {isPlayer ? (
          <YouTubePlayer
            nowPlaying={state.nowPlaying}
            onEnded={(itemId) => send({ type: "player_ended", itemId })}
            onProgress={(itemId, position, duration) => send({ type: "player_progress", itemId, position, duration })}
          />
        ) : (
          <p className="hint">
            {player
              ? `${player.name} 님의 기기에서 재생 중${
                  playerOnline ? "" : " (연결 끊김 · 곡은 예상 종료 시각에 자동으로 넘어가요)"
                }`
              : "아직 재생 기기가 없어요."}
          </p>
        )}

        {isHost && (
          <div className="actions">
            {!isPlayer && (
              <button className="primary" onClick={() => send({ type: "claim_player" })}>
                이 기기에서 재생
              </button>
            )}
            <button className="ghost" onClick={() => send({ type: "skip" })} disabled={!state.nowPlaying}>
              다음 곡
            </button>
          </div>
        )}
      </section>

      <section className="card">
        <h2>곡 신청</h2>
        <RequestForm onRequest={(videoId, title) => send({ type: "request_song", videoId, title })} />
      </section>

      <section className="card">
        <h2>대기열 {state.queue.length}곡</h2>
        <QueueList
          queue={state.queue}
          youId={you.id}
          isHost={isHost}
          onRemove={(itemId) => send({ type: "remove_song", itemId })}
        />
      </section>

      <section className="card">
        <h2>참여자</h2>
        <ul className="participants">
          {state.participants.map((p) => (
            <li key={p.id} className={p.online ? "online" : "offline"}>
              {p.name}
              {p.role === "host" && " 👑"}
              {p.id === state.playerId && " 🔊"}
              {p.id === you.id && " (나)"}
            </li>
          ))}
        </ul>
        {!isHost && (
          <div className="actions">
            <button
              className="ghost"
              onClick={() => {
                if (confirm("방을 나갈까요? 신청한 곡은 대기열에 그대로 남아요.")) send({ type: "leave" });
              }}
            >
              방 나가기
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
