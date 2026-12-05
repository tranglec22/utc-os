import { PlayerProvider } from "@/components/player/PlayerProvider";
import { Shell } from "@/components/Shell";
import "../player.css";
import { requireOwner } from "@/lib/auth/owner";

// Owner check runs on every request; nothing behind the gate is prerendered.
export const dynamic = "force-dynamic";

/** Every Mothership room lives behind the owner session. /login sits outside this group. */
export default async function VesselLayout({ children }: { children: React.ReactNode }) {
  await requireOwner();
  return (
    <PlayerProvider>
      <Shell>{children}</Shell>
    </PlayerProvider>
  );
}
