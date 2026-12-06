import { notFound } from "next/navigation";
import { ApprovalsScreen } from "@/components/rooms/ApprovalsScreen";
import { BotCityScreen } from "@/components/rooms/BotCityScreen";
import { ReleaseQueueScreen } from "@/components/rooms/ReleaseQueueScreen";
import { SkillsScreen } from "@/components/rooms/SkillsScreen";
import { WatchersScreen } from "@/components/rooms/WatchersScreen";
import { AgentBoardScreen } from "@/components/rooms/AgentBoardScreen";
import { FilesScreen } from "@/components/rooms/FilesScreen";
import { InboxScreen } from "@/components/rooms/InboxScreen";
import { MissionControlScreen } from "@/components/rooms/MissionControlScreen";
import { WorkflowsScreen } from "@/components/rooms/WorkflowsScreen";
import { MemoriesScreen } from "@/components/MemoriesScreen";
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
  if (room.id === "bot-city") return <BotCityScreen />;
  if (room.id === "approvals") return <ApprovalsScreen />;
  if (room.id === "release-queue") return <ReleaseQueueScreen />;
  if (room.id === "skills") return <SkillsScreen />;
  if (room.id === "watchers") return <WatchersScreen />;
  return <RoomPlaceholder room={room} />;
}
