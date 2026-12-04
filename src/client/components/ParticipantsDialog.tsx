import { Crown, LogOut, Volume2 } from "lucide-react";
import type { RoomState } from "../../shared/protocol";
import { Avatar } from "./Avatar";
import { Dialog } from "./Dialog";

interface Props {
  open: boolean;
  onClose: () => void;
  state: RoomState;
  youId: string;
  isHost: boolean;
  onLeave: () => void;
}

export function ParticipantsDialog({ open, onClose, state, youId, isHost, onLeave }: Props) {
  const online = state.participants.filter((p) => p.online).length;

  return (
    <Dialog open={open} onClose={onClose} title="참여자">
      <p className="dialog-description">
        {state.participants.length}명 참여 · 지금 접속 {online}명
      </p>
      <ul className="people-list">
        {state.participants.map((p) => (
          <li key={p.id} className={p.online ? "" : "offline"}>
            <span className="presence-wrap">
              <Avatar name={p.name} size={34} />
              <span className={`presence ${p.online ? "on" : ""}`} aria-label={p.online ? "접속 중" : "오프라인"} />
            </span>
            <span className="people-name">
              {p.name}
              {p.id === youId && <span className="hint"> (나)</span>}
            </span>
            <span className="people-badges">
              {p.role === "host" && (
                <span className="badge accent">
                  <Crown size={12} /> 방장
                </span>
              )}
              {p.id === state.playerId && (
                <span className="badge">
                  <Volume2 size={12} /> 재생 기기
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>

      {!isHost && (
        <button
          className="button ghost block"
          onClick={() => {
            if (confirm("방을 나갈까요? 신청한 곡은 대기열에 그대로 남아요.")) onLeave();
          }}
        >
          <LogOut size={16} /> 방 나가기
        </button>
      )}
    </Dialog>
  );
}
