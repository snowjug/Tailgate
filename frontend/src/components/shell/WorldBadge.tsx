import { ExternalLink } from "lucide-react";
import { worldOf } from "../../lib/world";
import { LIVE_URL } from "../../static";
import type { Connection, Health } from "../../types";

// The one word on every screen that says which world this is: LIVE (this server runs the agents
// now) or REPLAY (the Pages build). On the replay it is also the way to the live site.
export function WorldBadge({
  connection,
  health,
  liveUrl = LIVE_URL,
}: {
  connection: Connection;
  health: Health | null;
  liveUrl?: string;
}) {
  const world = worldOf(connection, health, liveUrl);
  const body = (
    <>
      <span className="world-dot" aria-hidden="true" />
      {world.word}
      {world.kind === "replay" && liveUrl && (
        <ExternalLink size={13} aria-hidden="true" />
      )}
    </>
  );
  if (world.kind === "replay" && liveUrl)
    return (
      <a
        className="world-badge"
        data-world={world.kind}
        href={liveUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={world.sentence}
        aria-label={`${world.word}. ${world.sentence} Open the live site.`}
      >
        {body}
      </a>
    );
  return (
    <span
      className="world-badge"
      data-world={world.kind}
      role="img"
      title={world.sentence}
      aria-label={`${world.word}. ${world.sentence}`}
    >
      {body}
    </span>
  );
}
