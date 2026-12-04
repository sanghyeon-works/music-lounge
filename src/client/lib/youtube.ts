import { VIDEO_ID_RE } from "../../shared/protocol";

/** YouTube / YouTube Music 공유 링크에서 영상 ID를 꺼낸다 */
export function parseVideoId(input: string): string | null {
  const text = input.trim();
  if (VIDEO_ID_RE.test(text)) return text;

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "music.youtube.com") {
    id = url.searchParams.get("v");
    const pathMatch = url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/);
    if (!id && pathMatch) id = pathMatch[1];
  }
  return id && VIDEO_ID_RE.test(id) ? id : null;
}

let apiPromise: Promise<typeof YT> | null = null;

/** IFrame Player API 스크립트를 한 번만 불러온다 */
export function loadYouTubeApi(): Promise<typeof YT> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(script);
  });
  return apiPromise;
}
