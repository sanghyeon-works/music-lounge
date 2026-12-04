import { useEffect } from "react";

/**
 * 재생 기기일 때 화면이 꺼지지 않게 유지한다.
 * 모바일에서 화면이 꺼지면 YouTube iframe 재생이 멈추기 때문.
 * 탭이 백그라운드로 갔다 돌아오면 잠금이 풀리므로 다시 요청한다.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) await sentinel.release();
      } catch {
        // 배터리 절약 모드 등에서는 거부될 수 있음
      }
    };

    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      sentinel?.release().catch(() => {});
    };
  }, [active]);
}
