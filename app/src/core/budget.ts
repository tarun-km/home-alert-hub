/**
 * Message budget. The public ntfy.sh server allows 250 messages a day per home internet
 * connection, shared by every device in the house. Health signals must never use up the
 * messages a real call for help needs, so they are spaced out by the number of devices and
 * stop completely when the remaining quota gets low.
 */
export const PUBLIC_DAILY_LIMIT = 250;
/** At most this many of the daily messages go to health signals, for the whole home. */
export const HEARTBEAT_DAILY_SHARE = 110;
/** Below this many messages left today, health signals stop. The rest is kept for alerts. */
export const RESERVED_FOR_ALERTS = 80;
/** The ESP32 node sends its own health signal at this fixed interval (firmware/). */
export const NODE_HEARTBEAT_MIN = 30;

export function isPublicServer(server: string): boolean {
  return /^https?:\/\/(www\.)?ntfy\.sh\/?$/i.test(server.trim());
}

/** Minutes between health signals for one device. */
export function heartbeatMinutes(server: string, devicesInHome: number): number {
  if (!isPublicServer(server)) return 5;
  const devices = Math.max(1, devicesInHome);
  return Math.max(15, Math.ceil((24 * 60 * devices) / HEARTBEAT_DAILY_SHARE));
}

/** How long a device may be silent before we say it is offline: two and a half intervals. */
export function staleAfterMs(server: string, devicesInHome: number): number {
  const interval = isPublicServer(server) ? Math.max(NODE_HEARTBEAT_MIN, heartbeatMinutes(server, devicesInHome)) : NODE_HEARTBEAT_MIN;
  return interval * 2.5 * 60_000;
}
