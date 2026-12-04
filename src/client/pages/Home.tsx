import { DoorOpen, Headphones, Loader2, Plus, Sparkles, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Wordmark } from "../components/Wordmark";
import { api } from "../lib/api";
import { navigate } from "../lib/navigation";
import { saveSession } from "../lib/session";

export function Home() {
  const [roomName, setRoomName] = useState("");
  const [nickname, setNickname] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createRoom = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await api.createRoom(roomName, nickname);
      saveSession(session);
      navigate(`/r/${session.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "방을 만들지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  const joinRoom = (event: FormEvent) => {
    event.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(code)) navigate(`/r/${code}`);
    else setError("방 코드는 영문·숫자 6자리예요.");
  };

  return (
    <main className="shell home-shell">
      <header className="home-header">
        <Wordmark />
      </header>

      <section className="hero">
        <span className="eyebrow">MUSIC LOUNGE</span>
        <h1 className="display">
          함께 듣고, 함께 고르는
          <br />
          우리 공간의 플레이리스트
        </h1>
        <p className="hero-copy">방을 만들고 링크나 QR로 초대하세요. 누구나 곡을 신청하고, 음악은 한 기기에서 흘러나와요.</p>
        <ul className="feature-list">
          <li>
            <Headphones size={16} /> 한 기기에서 재생
          </li>
          <li>
            <Users size={16} /> 누구나 신청
          </li>
          <li>
            <Sparkles size={16} /> 회원가입 없음
          </li>
        </ul>
      </section>

      <div className="home-cards">
        <section className="panel home-card">
          <span className="section-icon">
            <Plus size={22} />
          </span>
          <h2>방 만들기</h2>
          <p className="hint">직접 방을 만들고 사람들을 초대해요.</p>
          <form className="stack-form" onSubmit={createRoom}>
            <input value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="방 이름" maxLength={30} />
            <input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="내 닉네임" maxLength={20} />
            <button className="button primary block" disabled={busy || !roomName.trim() || !nickname.trim()}>
              {busy && <Loader2 size={16} className="spin" />}방 만들기
            </button>
          </form>
        </section>

        <section className="panel home-card">
          <span className="section-icon">
            <DoorOpen size={22} />
          </span>
          <h2>방 참여</h2>
          <p className="hint">받은 방 코드로 친구의 방에 들어가요.</p>
          <form className="stack-form" onSubmit={joinRoom}>
            <input
              className="code-input"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="ABC123"
              maxLength={6}
              autoCapitalize="characters"
              aria-label="방 코드 6자리"
            />
            <button className="button secondary block" disabled={!joinCode.trim()}>
              참여하기
            </button>
          </form>
        </section>
      </div>

      {error && (
        <p className="form-error center" role="alert">
          {error}
        </p>
      )}

      <footer className="home-footer">Music Lounge · 음악으로 이어지는 시간</footer>
    </main>
  );
}
