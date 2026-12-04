import { Disc3, Info, MonitorSpeaker, QrCode, SkipForward, Users } from "lucide-react";
import type { ClientCommand, RoomState } from "../../shared/protocol";
import { Avatar } from "./Avatar";
import { Thumbnail } from "./Thumbnail";
import { YouTubePlayer } from "./YouTubePlayer";

interface Props {
  state: RoomState;
  youId: string;
  isHost: boolean;
  send: (command: ClientCommand) => void;
  onOpenParticipants: () => void;
  onOpenInvite: () => void;
}

/** 왼쪽 열: 현재 곡 무대(플레이어 또는 아트워크) + 곡 정보 + 참여자·초대 카드 */
export function NowPlayingPanel({ state, youId, isHost, send, onOpenParticipants, onOpenInvite }: Props) {
  const { nowPlaying } = state;
  const isPlayer = state.playerId === youId;
  const player = state.participants.find((p) => p.id === state.playerId);
  const online = state.participants.filter((p) => p.online);

  let note: string;
  if (isPlayer) note = "이 기기에서 재생 중이에요. 휴대폰이라면 화면을 켜 두세요.";
  else if (!player) note = isHost ? "‘이 기기에서 재생’을 누르면 이 기기에서 음악이 나와요." : "방장이 재생 기기를 정하면 음악이 나와요.";
  else if (!player.online) note = `${player.name} 님의 재생 기기 연결이 끊겼어요. 곡은 예상 종료 시각에 자동으로 넘어가요.`;
  else note = `음악은 ${player.name} 님의 기기에서 재생돼요.`;

  return (
    <section className="now-panel" aria-label="지금 재생 중">
      {isPlayer ? (
        <YouTubePlayer
          nowPlaying={nowPlaying}
          onEnded={(itemId) => send({ type: "player_ended", itemId })}
          onProgress={(itemId, position, duration) => send({ type: "player_progress", itemId, position, duration })}
        />
      ) : nowPlaying ? (
        <div className="stage artwork">
          <img className="artwork-bg" src={`https://i.ytimg.com/vi/${nowPlaying.videoId}/hqdefault.jpg`} alt="" />
          <div className="artwork-content">
            <Thumbnail key={nowPlaying.videoId} className="artwork-cover" videoId={nowPlaying.videoId} />
            <span className="artwork-status">
              <span className="equalizer" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {player?.online ? "재생 중" : "대기 중"}
            </span>
          </div>
        </div>
      ) : (
        <div className="stage stage-waiting">
          <span className="record-icon">
            <Disc3 size={30} />
          </span>
          <strong>아직 재생 중인 곡이 없어요</strong>
          <span className="hint">오른쪽에서 첫 곡을 신청해 보세요.</span>
        </div>
      )}

      <div className="current-details">
        <span className="eyebrow">NOW PLAYING</span>
        <h2 className="current-title">{nowPlaying ? nowPlaying.title : "신청곡을 기다리고 있어요"}</h2>
        {nowPlaying && (
          <span className="requester">
            <Avatar name={nowPlaying.requestedByName || "?"} />
            {nowPlaying.requestedByName || "알 수 없음"} 님의 신청곡
          </span>
        )}
      </div>

      {isHost && (
        <div className="host-controls">
          {!isPlayer && (
            <button className="button primary" onClick={() => send({ type: "claim_player" })}>
              <MonitorSpeaker size={16} /> 이 기기에서 재생
            </button>
          )}
          <button className="button secondary" onClick={() => send({ type: "skip" })} disabled={!nowPlaying}>
            <SkipForward size={16} /> 다음 곡
          </button>
        </div>
      )}

      <p className="listening-note">
        <Info size={14} />
        {note}
      </p>

      <div className="companion-grid">
        <button className="companion-card" onClick={onOpenParticipants}>
          <span className="avatar-stack">
            {online.slice(0, 4).map((p) => (
              <Avatar key={p.id} name={p.name} size={28} />
            ))}
            {online.length === 0 && (
              <span className="avatar empty">
                <Users size={14} />
              </span>
            )}
          </span>
          <span className="companion-text">
            <strong>{online.length}명 함께 듣는 중</strong>
            <span className="hint">참여자 {state.participants.length}명 보기</span>
          </span>
        </button>
        <button className="companion-card" onClick={onOpenInvite}>
          <span className="companion-icon">
            <QrCode size={20} />
          </span>
          <span className="companion-text">
            <strong>QR로 초대</strong>
            <span className="hint">코드 {state.code}</span>
          </span>
        </button>
      </div>
    </section>
  );
}
