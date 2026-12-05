import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AgentBoardScreen } from "@/components/rooms/AgentBoardScreen";
import { FilesScreen } from "@/components/rooms/FilesScreen";
import { InboxScreen } from "@/components/rooms/InboxScreen";
import { MissionControlScreen } from "@/components/rooms/MissionControlScreen";
import { WorkflowsScreen } from "@/components/rooms/WorkflowsScreen";
import { MemoriesScreen } from "@/components/MemoriesScreen";
import { AgentHint } from "@/components/AgentHint";
import { MusicDeck } from "@/components/player/MusicDeck";
import { RoomPlaceholder } from "@/components/RoomPlaceholder";
import { TodayScreen } from "@/components/TodayScreen";
import { ROOMS, roomById } from "@/lib/rooms";

export function generateStaticParams() {
  return ROOMS.filter((room) => room.id !== "command" && room.id !== "settings").map((room) => ({
    slug: room.id,
  }));
}

export default async function RoomPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const room = roomById(slug);
  if (!room || room.id === "command" || room.id === "settings") notFound();
  if (room.id === "today") return <TodayScreen />;
  if (room.id === "second-brain") return <MemoriesScreen />;
  if (room.id === "agent-board") return <AgentBoardScreen />;
  if (room.id === "mission-control") return <MissionControlScreen />;
  if (room.id === "inbox") return <InboxScreen />;
  if (room.id === "workflows") return <WorkflowsScreen />;
  if (room.id === "files") return <FilesScreen />;
  if (room.id === "music" || room.id === "jukebox") return <MusicDeck room={room} />;
  return (
    <>
      <RoomPlaceholder room={room} />
      {room.id === "bot-city" ? (
        <div className="room-page" style={{ paddingTop: 0 }}>
          <Suspense>
            <AgentHint />
          </Suspense>
        </div>
      ) : null}
    </>
  );
}
