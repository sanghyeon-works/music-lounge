import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PLAYER_PROGRESS_INTERVAL_MS, type NowPlaying } from "../../shared/protocol";
import { useWakeLock } from "../hooks/useWakeLock";
import { loadYouTubeApi } from "../lib/youtube";

const STATE_ENDED = 0;
const STATE_PLAYING = 1;
const STATE_PAUSED = 2;

interface Props {
  nowPlaying: NowPlaying | null;
  onEnded: (itemId: string) => void;
  /** 재생 위치·곡 길이(초) 보고. 서버는 이걸로 이 기기가 끊겨도 곡을 넘길 시각을 정함 */
  onProgress: (itemId: string, position: number, duration: number) => void;
}

/**
 * 재생 기기에서만 렌더링되는 플레이어.
 * 모바일 브라우저는 사용자 터치 없이 소리 있는 자동 재생을 막으므로, 처음 한 번은 "재생 시작" 버튼을 누르게 한다.
 */
export function YouTubePlayer({ nowPlaying, onEnded, onProgress }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YT.Player | null>(null);
  const [ready, setReady] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const nowPlayingRef = useRef(nowPlaying);
  const onEndedRef = useRef(onEnded);
  const onProgressRef = useRef(onProgress);
  nowPlayingRef.current = nowPlaying;
  onEndedRef.current = onEnded;
  onProgressRef.current = onProgress;

  useWakeLock(true);

  const reportProgress = () => {
    const player = playerRef.current;
    const current = nowPlayingRef.current;
    if (!player || !current) return;
    // 곡이 바뀐 직후에는 이전 곡의 길이·위치가 남아 있으므로, 플레이어에 현재 곡이 올라온 뒤에만 보고
    if (player.getVideoData()?.video_id !== current.videoId) return;
    const duration = player.getDuration();
    if (duration > 0) onProgressRef.current(current.id, player.getCurrentTime(), duration);
  };

  useEffect(() => {
    let disposed = false;
    loadYouTubeApi().then((yt) => {
      if (disposed || !containerRef.current) return;
      playerRef.current = new yt.Player(containerRef.current, {
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => setReady(true),
          onStateChange: (event) => {
            if (event.data === STATE_PLAYING) setUnlocked(true);
            if (event.data === STATE_PLAYING || event.data === STATE_PAUSED) reportProgress();
            const current = nowPlayingRef.current;
            if (event.data === STATE_ENDED && current) onEndedRef.current(current.id);
          },
          // 삭제·비공개·임베드 금지 영상은 건너뜀
          onError: () => {
            const current = nowPlayingRef.current;
            if (current) onEndedRef.current(current.id);
          },
        },
      });
    });
    return () => {
      disposed = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, []);

  // 일시정지 중에도 계속 보고해야 서버가 자동 넘김 시각을 뒤로 미룸
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(reportProgress, PLAYER_PROGRESS_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [ready]);

  // 곡이 바뀌면 새 곡을 불러온다. 곡 중간에 재생 기기가 바뀐 경우 경과 시간만큼 건너뛰어 이어 재생
  useEffect(() => {
    const player = playerRef.current;
    if (!ready || !player) return;
    if (!nowPlaying) {
      player.stopVideo();
      return;
    }
    const elapsed = Math.max(0, (Date.now() - nowPlaying.startedAt) / 1000);
    player.loadVideoById(nowPlaying.videoId, elapsed > 3 ? elapsed : 0);
  }, [ready, nowPlaying?.id]);

  return (
    <div className="stage player-stage">
      <div className="player-frame">
        <div ref={containerRef} />
      </div>
      {ready && nowPlaying && !unlocked && (
        <button className="stage-overlay-button" onClick={() => playerRef.current?.playVideo()}>
          <span className="main-play">
            <Play size={28} fill="currentColor" />
          </span>
          재생 시작
        </button>
      )}
    </div>
  );
}
