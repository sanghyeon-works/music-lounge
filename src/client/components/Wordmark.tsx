import { Music2 } from "lucide-react";
import { navigate } from "../lib/navigation";

export function Wordmark() {
  return (
    <a
      href="/"
      className="wordmark"
      onClick={(e) => {
        e.preventDefault();
        navigate("/");
      }}
    >
      <span className="logo">
        <Music2 size={20} />
      </span>
      <span className="wordmark-text">Music Lounge</span>
    </a>
  );
}
