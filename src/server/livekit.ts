import { AccessToken, RoomServiceClient, TrackSource, type VideoGrant } from 'livekit-server-sdk';
import type { UserRole } from '../types/lms.ts';

export interface LiveKitConfigStatus {
  configured: boolean;
  livekitConfigured: boolean;
  mode: 'livekit' | 'builtin_webrtc';
  wsUrlConfigured: boolean;
  maxParticipantsPerRoom: number;
  provider: 'livekit' | 'builtin_webrtc';
  message?: string;
}

export interface LiveKitResolvedConfig {
  wsUrl: string;
  httpUrl: string;
  apiKey: string;
  apiSecret: string;
  configured: boolean;
}

export const MAX_CLASSROOM_PARTICIPANTS = 100;

function normalizeWsUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function toHttpUrl(wsUrl: string): string {
  if (wsUrl.startsWith('wss://')) return `https://${wsUrl.slice(6)}`;
  if (wsUrl.startsWith('ws://')) return `http://${wsUrl.slice(5)}`;
  return wsUrl;
}

export function getLiveKitConfig(): LiveKitResolvedConfig {
  const wsUrl = normalizeWsUrl(process.env.LIVEKIT_URL || '');
  const apiKey = (process.env.LIVEKIT_API_KEY || '').trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET || '').trim();
  const configured = Boolean(wsUrl && apiKey && apiSecret && /^wss?:\/\//i.test(wsUrl));
  return {
    wsUrl,
    httpUrl: wsUrl ? toHttpUrl(wsUrl) : '',
    apiKey,
    apiSecret,
    configured,
  };
}

export function getLiveKitPublicStatus(): LiveKitConfigStatus {
  const cfg = getLiveKitConfig();
  return {
    configured: true,
    livekitConfigured: cfg.configured,
    mode: cfg.configured ? 'livekit' : 'builtin_webrtc',
    wsUrlConfigured: Boolean(cfg.wsUrl && /^wss?:\/\//i.test(cfg.wsUrl)),
    maxParticipantsPerRoom: cfg.configured ? MAX_CLASSROOM_PARTICIPANTS : 16,
    provider: cfg.configured ? 'livekit' : 'builtin_webrtc',
    message: cfg.configured
      ? 'B.H.G Virtual Classroom is running on LiveKit WebRTC SFU for large live sessions.'
      : 'B.H.G Built-In Native WebRTC Classroom is active and ready for live video, audio-only, screen sharing, whiteboard, chat, and host moderation with zero external keys required. (Optional: add LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET anytime to scale to large SFU rooms.)',
  };
}

function createRoomService(): RoomServiceClient | null {
  const cfg = getLiveKitConfig();
  if (!cfg.configured) return null;
  return new RoomServiceClient(cfg.httpUrl, cfg.apiKey, cfg.apiSecret);
}

export async function ensureLiveKitRoom(roomName: string, maxParticipants = MAX_CLASSROOM_PARTICIPANTS): Promise<void> {
  const client = createRoomService();
  if (!client) return;
  const capped = Math.max(2, Math.min(MAX_CLASSROOM_PARTICIPANTS, maxParticipants));
  try {
    await client.createRoom({
      name: roomName,
      emptyTimeout: 600,
      maxParticipants: capped,
    });
  } catch (err) {
    console.warn('[BHG-LIVEKIT] Room create/ensure warning:', err instanceof Error ? err.message : err);
  }
}

export interface MintClassroomTokenInput {
  roomName: string;
  participantIdentity: string;
  participantName: string;
  role: UserRole;
  isHost: boolean;
  canPublishAudio: boolean;
  canPublishCamera: boolean;
  audioOnly: boolean;
}

export async function mintClassroomToken(input: MintClassroomTokenInput): Promise<{
  token: string;
  wsUrl: string;
}> {
  const cfg = getLiveKitConfig();
  if (!cfg.configured) {
    throw new Error(
      'LiveKit server credentials are not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET.'
    );
  }

  await ensureLiveKitRoom(input.roomName, MAX_CLASSROOM_PARTICIPANTS);

  const canPublishSources: TrackSource[] = input.isHost
    ? [TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO]
    : [
        ...(!input.audioOnly && input.canPublishCamera ? [TrackSource.CAMERA] : []),
        ...(input.canPublishAudio ? [TrackSource.MICROPHONE] : []),
      ];

  const grant: VideoGrant = {
    roomJoin: true,
    room: input.roomName,
    canSubscribe: true,
    canPublish: true,
    canPublishData: true,
    canPublishSources,
    roomAdmin: input.isHost,
  };

  const at = new AccessToken(cfg.apiKey, cfg.apiSecret, {
    identity: input.participantIdentity,
    name: input.participantName,
    ttl: '2h',
    metadata: JSON.stringify({
      userId: input.participantIdentity,
      role: input.role,
      isHost: input.isHost,
      joinMode: input.audioOnly ? 'audio_only' : 'video',
      audioOnly: input.audioOnly,
    }),
  });
  at.addGrant(grant);
  const token = await at.toJwt();

  return {
    token,
    wsUrl: cfg.wsUrl,
  };
}

export async function setLiveKitParticipantPermissions(
  roomName: string,
  participantIdentity: string,
  options: { allowAudio: boolean; allowCamera: boolean }
): Promise<void> {
  const client = createRoomService();
  if (!client) return;

  try {
    const participants = await client.listParticipants(roomName);
    const target = participants.find((p) => p.identity === participantIdentity);
    if (!target) return;

    for (const track of target.tracks || []) {
      if (!options.allowAudio && track.source === TrackSource.MICROPHONE && track.sid) {
        await client.mutePublishedTrack(roomName, participantIdentity, track.sid, true);
      }
      if (!options.allowCamera && track.source === TrackSource.CAMERA && track.sid) {
        await client.mutePublishedTrack(roomName, participantIdentity, track.sid, true);
      }
    }

    const sources: TrackSource[] = [];
    if (options.allowCamera) sources.push(TrackSource.CAMERA);
    if (options.allowAudio) sources.push(TrackSource.MICROPHONE);

    await client.updateParticipant(roomName, participantIdentity, {
      permission: {
        canSubscribe: true,
        canPublish: true,
        canPublishData: true,
        canPublishSources: sources,
      },
    });
  } catch (err) {
    console.warn('[BHG-LIVEKIT] Participant permission update warning:', err instanceof Error ? err.message : err);
  }
}

export async function muteAllStudentsInLiveKit(
  roomName: string,
  exemptIdentities: Set<string>,
  cameraBlockedIdentities: Set<string> = new Set()
): Promise<number> {
  const client = createRoomService();
  if (!client) return 0;

  let affected = 0;
  try {
    const participants = await client.listParticipants(roomName);
    for (const p of participants) {
      if (exemptIdentities.has(p.identity)) continue;
      let isHostMeta = false;
      try {
        const meta = p.metadata ? (JSON.parse(p.metadata) as { isHost?: boolean }) : {};
        isHostMeta = Boolean(meta.isHost);
      } catch {
        isHostMeta = false;
      }
      if (isHostMeta) continue;

      for (const track of p.tracks || []) {
        if (track.source === TrackSource.MICROPHONE && track.sid && !track.muted) {
          await client.mutePublishedTrack(roomName, p.identity, track.sid, true);
        }
      }
      const allowCamera = !cameraBlockedIdentities.has(p.identity);
      await client.updateParticipant(roomName, p.identity, {
        permission: {
          canSubscribe: true,
          canPublish: true,
          canPublishData: true,
          canPublishSources: allowCamera ? [TrackSource.CAMERA] : [],
        },
      });
      affected += 1;
    }
  } catch (err) {
    console.warn('[BHG-LIVEKIT] Mute all warning:', err instanceof Error ? err.message : err);
  }
  return affected;
}

export async function removeLiveKitParticipant(
  roomName: string,
  participantIdentity: string
): Promise<void> {
  const client = createRoomService();
  if (!client) return;
  try {
    await client.removeParticipant(roomName, participantIdentity);
  } catch (err) {
    console.warn('[BHG-LIVEKIT] Remove participant warning:', err instanceof Error ? err.message : err);
  }
}

export async function closeLiveKitRoom(roomName: string): Promise<void> {
  const client = createRoomService();
  if (!client) return;
  try {
    await client.deleteRoom(roomName);
  } catch (err) {
    console.warn('[BHG-LIVEKIT] Delete room warning:', err instanceof Error ? err.message : err);
  }
}

export async function listLiveKitParticipantsSafe(roomName: string): Promise<
  Array<{
    identity: string;
    name: string;
    joinedAt: number;
    state: number;
    metadata: string;
  }>
> {
  const client = createRoomService();
  if (!client) return [];
  try {
    const participants = await client.listParticipants(roomName);
    return participants.map((p) => ({
      identity: p.identity,
      name: p.name,
      joinedAt: Number(p.joinedAt || 0),
      state: Number(p.state || 0),
      metadata: p.metadata || '',
    }));
  } catch {
    return [];
  }
}
