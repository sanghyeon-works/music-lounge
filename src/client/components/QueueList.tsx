import { Crown, ListMusic, Trash2 } from "lucide-react";
import type { Participant, QueueItem } from "../../shared/protocol";
import { Avatar } from "./Avatar";
import { Thumbnail } from "./Thumbnail";

interface Props {
  queue: QueueItem[];
  participants: Participant[];
  youId: string;
  isHost: boolean;
  onRemove: (itemId: string) => void;
}

export function QueueList({ queue, participants, youId, isHost, onRemove }: Props) {
  const hostIds = new Set(participants.filter((p) => p.role === "host").map((p) => p.id));

  return (
    <section className="panel queue-panel" aria-labelledby="queue-title">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">UP NEXT</span>
          <h2 id="queue-title">대기열</h2>
        </div>
        <span className="count-chip">{queue.length}곡</span>
      </div>

      {queue.length === 0 ? (
        <div className="queue-empty">
          <ListMusic size={26} />
          <p>대기 중인 곡이 없어요.</p>
          <span className="hint">신청한 곡은 여기에 순서대로 쌓여요.</span>
        </div>
      ) : (
        <ol className="queue">
          {queue.map((item, index) => {
            const mine = item.requestedBy === youId;
            return (
              <li key={item.id} className={`song-row ${mine ? "mine" : ""}`}>
                <span className="song-index">{index + 1}</span>
                <Thumbnail className="song-thumb" videoId={item.videoId} />
                <span className="song-info">
                  <strong>{item.title}</strong>
                  <span className="requester">
                    <Avatar name={item.requestedByName || "?"} size={20} />
                    {item.requestedByName || "알 수 없음"}
                    {hostIds.has(item.requestedBy) && (
                      <span className="badge accent tiny">
                        <Crown size={10} /> 방장
                      </span>
                    )}
                    {mine && <span className="badge tiny">내 신청</span>}
                  </span>
                </span>
                {(isHost || mine) && (
                  <button className="icon-button" onClick={() => onRemove(item.id)} aria-label={`${item.title} 삭제`}>
                    <Trash2 size={16} />
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
