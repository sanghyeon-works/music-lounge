/** 닉네임 첫 글자로 만드는 동그란 아바타 */
export function Avatar({ name, size = 24 }: { name: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.46) }} aria-hidden="true">
      {name.trim().charAt(0) || "?"}
    </span>
  );
}
