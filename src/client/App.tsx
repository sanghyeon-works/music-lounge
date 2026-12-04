import { usePathname } from "./lib/navigation";
import { Home } from "./pages/Home";
import { Room } from "./pages/Room";

export function App() {
  const pathname = usePathname();
  const roomMatch = pathname.match(/^\/r\/([A-Za-z0-9]{6})\/?$/);

  if (roomMatch) return <Room code={roomMatch[1].toUpperCase()} />;
  return <Home />;
}
