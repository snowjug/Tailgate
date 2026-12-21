import { ExternalLink } from "lucide-react";
import { useView } from "../../copy/view";
import { worldOf } from "../../lib/world";
import { LIVE_URL } from "../../static";
import type { Connection, Health } from "../../types";

// The one word on every screen that says which world this is: LIVE (this server runs the agents
// now) or REPLAY (the Pages build). On the replay it is also the way to the live site. In Plain the
// word for a running server is ONLINE, and a few everyday words follow it on a wide screen ("the app
// is ready"): "live" is kept for a run that is not a recording.
export function WorldBadge({
  connection,
  health,
  liveUrl = LIVE_URL,
}: {
  connection: Connection;
  health: Health | null;
  liveUrl?: string;
}) {
  const view = useView();
  const world = worldOf(connection, health, liveUrl, view);
  // The name begins with everything that is written on the badge, so that speaking its words reaches it.
  const written = [world.word, world.note].filter(Boolean).join(" ");
  const body = (
    <>
      <span className="world-dot" aria-hidden="true" />
      {world.word}
      {world.note && (
        <>
          {" "}
          <span className="world-note" aria-hidden="true">
            {world.note}
          </span>
        </>
      )}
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
        aria-label={`${written}. ${world.sentence} Open the live site.`}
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
      aria-label={`${written}. ${world.sentence}`}
    >
      {body}
    </span>
  );
}
