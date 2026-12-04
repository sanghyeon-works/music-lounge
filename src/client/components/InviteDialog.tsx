import { Check, Copy, Share2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Dialog } from "./Dialog";

interface Props {
  open: boolean;
  onClose: () => void;
  code: string;
  roomName: string;
}

/** 방 링크 QR. 브라우저 안에서 그리므로 링크가 외부 서비스로 나가지 않음 */
export function InviteDialog({ open, onClose, code, roomName }: Props) {
  const url = `${location.origin}/r/${code}`;
  const [svg, setSvg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#3b2a1f", light: "#ffffff" } })
      .then(setSvg)
      .catch(() => setSvg(null));
  }, [open, url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // http(LAN) 환경 등 클립보드를 못 쓰면 입력칸을 선택해 직접 복사하게 함
      (document.getElementById("invite-url") as HTMLInputElement | null)?.select();
    }
  };

  const canShare = typeof navigator.share === "function";

  return (
    <Dialog open={open} onClose={onClose} title="QR로 초대" className="invite-dialog">
      <p className="dialog-description">휴대폰 카메라로 QR을 찍으면 ‘{roomName}’에 바로 참여할 수 있어요.</p>

      <div className="qr-frame">
        {svg ? (
          // qrcode 라이브러리가 우리 URL로 만든 SVG
          <div className="qr" role="img" aria-label={`${url} QR 코드`} dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <p className="hint">QR 코드를 만들지 못했어요. 아래 링크를 복사해 주세요.</p>
        )}
      </div>

      <div className="invite-code-block">
        <span className="hint">방 코드</span>
        <strong className="invite-code">{code}</strong>
      </div>

      <div className="invite-link">
        <input id="invite-url" value={url} readOnly aria-label="초대 링크" onFocus={(e) => e.currentTarget.select()} />
        <button className="button secondary" onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? "복사됨" : "복사"}
        </button>
      </div>

      {canShare && (
        <button
          className="button primary block"
          onClick={() => navigator.share({ title: roomName, text: `${roomName}에 초대해요`, url }).catch(() => {})}
        >
          <Share2 size={16} /> 공유하기
        </button>
      )}
    </Dialog>
  );
}
