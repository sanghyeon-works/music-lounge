import { useState, type FormEvent } from "react";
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
    else setError("방 코드는 6자리예요.");
  };

  return (
    <main className="home">
      <header>
        <h1>Music Lounge</h1>
        <p>함께 듣고, 함께 고르는 플레이리스트</p>
      </header>

      <section className="card">
        <h2>방 만들기</h2>
        <form onSubmit={createRoom}>
          <input value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="방 이름" maxLength={30} />
          <input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="내 닉네임" maxLength={20} />
          <button className="primary" disabled={busy || !roomName.trim() || !nickname.trim()}>
            방 만들기
          </button>
        </form>
      </section>

      <section className="card">
        <h2>방 참여</h2>
        <form onSubmit={joinRoom}>
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="방 코드 6자리"
            maxLength={6}
            autoCapitalize="characters"
          />
          <button className="primary" disabled={!joinCode.trim()}>
            참여하기
          </button>
        </form>
      </section>

      {error && <p className="error">{error}</p>}
    </main>
  );
}
