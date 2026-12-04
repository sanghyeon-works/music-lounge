import { Music } from "lucide-react";
import { useState } from "react";

interface Props {
  videoId: string;
  quality?: "mqdefault" | "hqdefault";
  className?: string;
}

/**
 * YouTube 썸네일. 썸네일이 없는 영상은 404와 함께 120×90 회색 대체 이미지가 와서
 * onError가 아니라 이미지 크기로 감지해 음표 아이콘으로 바꾼다.
 */
export function Thumbnail({ videoId, quality = "mqdefault", className }: Props) {
  const [broken, setBroken] = useState(false);

  if (broken) {
    return (
      <span className={`${className ?? ""} thumb-fallback`} aria-hidden="true">
        <Music size={18} />
      </span>
    );
  }
  return (
    <img
      className={className}
      src={`https://i.ytimg.com/vi/${videoId}/${quality}.jpg`}
      alt=""
      loading="lazy"
      onLoad={(e) => e.currentTarget.naturalWidth <= 120 && setBroken(true)}
      onError={() => setBroken(true)}
    />
  );
}
