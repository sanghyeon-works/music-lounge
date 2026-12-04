import { Check, KeyRound, Link2, Loader2, LogIn, QrCode, Users, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { SessionResponse } from "../../shared/protocol";
import { InviteDialog } from "../components/InviteDialog";
import { NowPlayingPanel } from "../components/NowPlayingPanel";
import { ParticipantsDialog } from "../components/ParticipantsDialog";
import { QueueList } from "../components/QueueList";
import { RequestForm } from "../components/RequestForm";
import { Wordmark } from "../components/Wordmark";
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

/** 방 바깥 화면(참여·연결 중·오류)의 공통 틀 */
function StateShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="shell state-shell">
      <Wordmark />
      <section className="panel state-panel">{children}</section>
    </main>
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
    <StateShell>
      <span className="section-icon">{recoverMode ? <KeyRound size={22} /> : <LogIn size={22} />}</span>
      <span className="eyebrow">ROOM {code}</span>
      <h1 className="state-title">{recoverMode ? "방장 권한을 복구해요" : "음악 라운지에 참여해요"}</h1>
      <p className="hint">
        {recoverMode
          ? "보관한 복구 코드를 입력하면 이 기기에서 방장 권한을 이어받아요. 이전 기기는 연결이 해제돼요."
          : "닉네임만 정하면 바로 곡을 신청하고 함께 들을 수 있어요."}
      </p>
      <form className="stack-form" onSubmit={submit}>
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="닉네임" maxLength={20} />
        {recoverMode && (
          <input value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} placeholder="복구 코드" />
        )}
        <button
          className="button primary block"
          disabled={busy || !nickname.trim() || (recoverMode && !recoveryCode.trim())}
        >
          {busy && <Loader2 size={16} className="spin" />}
          {recoverMode ? "복구하기" : "참여하기"}
        </button>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="text-button" onClick={() => setRecoverMode((v) => !v)}>
        {recoverMode ? "일반 참여로 돌아가기" : "방장이신가요? 권한 복구하기"}
      </button>
    </StateShell>
  );
}

function RoomView({ code, session, onLeave }: { code: string; session: SessionResponse; onLeave: () => void }) {
  const { state, you, status, error, clearError, send } = useRoomSocket(code, session.token);
  const [showRecovery, setShowRecovery] = useState(Boolean(session.recoveryCode));
  const [inviteOpen, setInviteOpen] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (status !== "left") return;
    onLeave();
    navigate("/");
  }, [status]);

  if (status === "left") return null;
  if (status === "unauthorized" || status === "revoked") {
    return (
      <StateShell>
        <span className="section-icon">
          <X size={22} />
        </span>
        <h1 className="state-title">연결이 해제됐어요</h1>
        <p className="hint">
          {status === "revoked"
            ? "다른 기기에서 방장 권한을 복구해서 이 기기의 연결이 해제됐어요."
            : "참여 정보가 만료됐거나 방이 삭제됐어요."}
        </p>
        <button className="button primary block" onClick={onLeave}>
          다시 참여하기
        </button>
      </StateShell>
    );
  }
  if (!state || !you) {
    return (
      <StateShell>
        <Loader2 size={28} className="spin muted-icon" />
        <p>음악 공간에 연결하고 있어요.</p>
      </StateShell>
    );
  }

  const isHost = you.role === "host";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/r/${code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setInviteOpen(true);
    }
  };

  return (
    <main className="shell room-shell">
      <header className="room-header">
        <Wordmark />
        <div className="room-identity">
          <h1 className="room-title">{state.name}</h1>
          <span className="room-meta">
            <span className="code-chip">{code}</span>
            <span className={`connection ${status === "open" ? "on" : ""}`}>
              {status === "open" ? "연결됨" : "다시 연결하는 중…"}
            </span>
          </span>
        </div>
        <div className="header-actions">
          <button className="button secondary" onClick={() => setParticipantsOpen(true)}>
            <Users size={16} />
            <span className="label">{state.participants.filter((p) => p.online).length}명</span>
          </button>
          <button className="button secondary" onClick={copyLink}>
            {copied ? <Check size={16} /> : <Link2 size={16} />}
            <span className="label">{copied ? "복사됨" : "링크 복사"}</span>
          </button>
          <button className="button primary" onClick={() => setInviteOpen(true)}>
            <QrCode size={16} />
            <span className="label">QR 초대</span>
          </button>
        </div>
      </header>

      {isHost && showRecovery && session.recoveryCode && (
        <div className="notice" role="status">
          <KeyRound size={18} />
          <div>
            <strong>방장 복구 코드</strong> <code>{session.recoveryCode}</code>
            <p className="hint">다른 기기·브라우저에서 방장 권한을 이어받을 때 필요해요. 따로 보관해 주세요.</p>
          </div>
          <button className="icon-button" onClick={() => setShowRecovery(false)} aria-label="복구 코드 안내 닫기">
            <X size={16} />
          </button>
        </div>
      )}

      {error && (
        <div className="notice error" role="alert">
          <span>{error}</span>
          <button className="icon-button" onClick={clearError} aria-label="오류 닫기">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="room-grid">
        <NowPlayingPanel
          state={state}
          youId={you.id}
          isHost={isHost}
          send={send}
          onOpenParticipants={() => setParticipantsOpen(true)}
          onOpenInvite={() => setInviteOpen(true)}
        />
        <div className="room-side">
          <RequestForm onRequest={(videoId, title) => send({ type: "request_song", videoId, title })} />
          <QueueList
            queue={state.queue}
            participants={state.participants}
            youId={you.id}
            isHost={isHost}
            onRemove={(itemId) => send({ type: "remove_song", itemId })}
          />
        </div>
      </div>

      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} code={code} roomName={state.name} />
      <ParticipantsDialog
        open={participantsOpen}
        onClose={() => setParticipantsOpen(false)}
        state={state}
        youId={you.id}
        isHost={isHost}
        onLeave={() => send({ type: "leave" })}
      />
    </main>
  );
}
