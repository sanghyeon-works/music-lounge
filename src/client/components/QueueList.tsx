import type { QueueItem } from "../../shared/protocol";

interface Props {
  queue: QueueItem[];
  youId: string;
  isHost: boolean;
  onRemove: (itemId: string) => void;
}

export function QueueList({ queue, youId, isHost, onRemove }: Props) {
  if (queue.length === 0) return <p className="empty">대기 중인 곡이 없어요. 첫 곡을 신청해 보세요.</p>;

  return (
    <ol className="queue">
      {queue.map((item) => (
        <li key={item.id}>
          <img src={`https://i.ytimg.com/vi/${item.videoId}/default.jpg`} alt="" width={64} height={48} />
          <div className="queue-text">
            <span className="title">{item.title}</span>
            <span className="meta">{item.requestedByName} 님 신청</span>
          </div>
          {(isHost || item.requestedBy === youId) && (
            <button className="ghost" onClick={() => onRemove(item.id)} aria-label={`${item.title} 삭제`}>
              삭제
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}
