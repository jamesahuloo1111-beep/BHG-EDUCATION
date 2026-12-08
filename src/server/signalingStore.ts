import { getRemoteKvConfig, runRemoteKvCommand } from './storage.ts';
import type { ClassroomJoinMode, UserRole, VirtualClassroom } from '../types/lms.ts';

export interface HttpSignalPeer {
  userId: string;
  name: string;
  role: UserRole;
  isHost: boolean;
  joinMode: ClassroomJoinMode;
  isMicOn: boolean;
  isCamOn: boolean;
  isScreenSharing: boolean;
  joinedAt: number;
  lastSeenAt: number;
}

interface HttpSignalEventRecord {
  seq: number;
  at: number;
  targetUserId?: string;
  excludeUserId?: string;
  payload: Record<string, unknown>;
}

interface HttpSignalRoomState {
  nextSeq: number;
  peers: Record<string, HttpSignalPeer>;
  events: HttpSignalEventRecord[];
}

const ROOM_TTL_SECONDS = 7200; // 2 hours
const STALE_PEER_MS = 28_000; // 28 seconds without heartbeat
const MAX_ROOM_EVENTS = 250;
const MAX_WHITEBOARD_DATA_URL_BYTES = 1_500_000;

const localRooms = new Map<string, HttpSignalRoomState>();
const roomLocks = new Map<string, Promise<unknown>>();

function roomKvKey(classroomId: string): string {
  return `bhg:sig:room:${classroomId}`;
}

function createEmptyRoomState(): HttpSignalRoomState {
  return {
    nextSeq: 1,
    peers: {},
    events: [],
  };
}

function withRoomLock<T>(classroomId: string, task: () => Promise<T>): Promise<T> {
  const previous = roomLocks.get(classroomId) || Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  roomLocks.set(classroomId, next);
  next.finally(() => {
    if (roomLocks.get(classroomId) === next) {
      roomLocks.delete(classroomId);
    }
  });
  return next;
}

async function loadRoomState(classroomId: string): Promise<HttpSignalRoomState> {
  const kv = getRemoteKvConfig();
  if (kv.configured) {
    const res = await runRemoteKvCommand<string | null>(['GET', roomKvKey(classroomId)], 5000);
    if (res.ok && typeof res.result === 'string' && res.result.length > 0) {
      try {
        const parsed = JSON.parse(res.result) as Partial<HttpSignalRoomState>;
        if (parsed && typeof parsed === 'object' && typeof parsed.nextSeq === 'number') {
          return {
            nextSeq: Math.max(1, parsed.nextSeq),
            peers: parsed.peers && typeof parsed.peers === 'object' ? parsed.peers : {},
            events: Array.isArray(parsed.events) ? parsed.events : [],
          };
        }
      } catch {
        // fall through to empty room state
      }
    }
    return createEmptyRoomState();
  }

  let existing = localRooms.get(classroomId);
  if (!existing) {
    existing = createEmptyRoomState();
    localRooms.set(classroomId, existing);
  }
  return existing;
}

async function persistRoomState(classroomId: string, state: HttpSignalRoomState): Promise<void> {
  if (state.events.length > MAX_ROOM_EVENTS) {
    state.events = state.events.slice(-MAX_ROOM_EVENTS);
  }
  const kv = getRemoteKvConfig();
  if (kv.configured) {
    await runRemoteKvCommand(['SET', roomKvKey(classroomId), JSON.stringify(state), 'EX', ROOM_TTL_SECONDS], 5000);
    return;
  }
  localRooms.set(classroomId, state);
}

function appendEvent(
  state: HttpSignalRoomState,
  payload: Record<string, unknown>,
  options?: { targetUserId?: string; excludeUserId?: string }
): number {
  const seq = state.nextSeq;
  state.nextSeq += 1;
  state.events.push({
    seq,
    at: Date.now(),
    targetUserId: options?.targetUserId,
    excludeUserId: options?.excludeUserId,
    payload,
  });
  if (state.events.length > MAX_ROOM_EVENTS) {
    state.events = state.events.slice(-MAX_ROOM_EVENTS);
  }
  return seq;
}

function pruneStalePeers(state: HttpSignalRoomState, nowMs: number): boolean {
  let prunedAny = false;
  for (const [uid, peer] of Object.entries(state.peers)) {
    if (nowMs - peer.lastSeenAt > STALE_PEER_MS) {
      delete state.peers[uid];
      appendEvent(state, { type: 'peer:left', userId: uid }, { excludeUserId: uid });
      prunedAny = true;
    }
  }
  return prunedAny;
}

function serializePeer(peer: HttpSignalPeer) {
  return {
    userId: peer.userId,
    name: peer.name,
    role: peer.role,
    isHost: peer.isHost,
    joinMode: peer.joinMode,
    isMicOn: peer.isMicOn,
    isCamOn: peer.isCamOn,
    isScreenSharing: peer.isScreenSharing,
    joinedAt: peer.joinedAt,
  };
}

export async function joinHttpSignalRoom(
  classroomId: string,
  peerInput: Omit<HttpSignalPeer, 'joinedAt' | 'lastSeenAt'>,
  classroomSnapshot: VirtualClassroom,
  iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>
): Promise<{
  cursor: number;
  roomInit: Record<string, unknown>;
}> {
  return withRoomLock(classroomId, async () => {
    const now = Date.now();
    const state = await loadRoomState(classroomId);
    pruneStalePeers(state, now);

    const existing = state.peers[peerInput.userId];
    const peer: HttpSignalPeer = {
      ...peerInput,
      joinedAt: existing?.joinedAt || now,
      lastSeenAt: now,
    };
    state.peers[peer.userId] = peer;

    appendEvent(
      state,
      {
        type: 'peer:joined',
        peer: serializePeer(peer),
      },
      { excludeUserId: peer.userId }
    );

    const otherPeers = Object.values(state.peers)
      .filter((p) => p.userId !== peer.userId)
      .map(serializePeer);

    const cursor = state.nextSeq - 1;
    await persistRoomState(classroomId, state);

    return {
      cursor,
      roomInit: {
        type: 'room:init',
        selfId: peer.userId,
        isHost: peer.isHost,
        peers: otherPeers,
        iceServers,
        classroom: classroomSnapshot,
      },
    };
  });
}

export async function sendHttpSignal(
  classroomId: string,
  senderUserId: string,
  senderIsHost: boolean,
  msg: Record<string, unknown>
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const type = typeof msg.type === 'string' ? msg.type : '';
  if (!type) {
    return { ok: false, status: 400, error: 'Missing signal message type.' };
  }

  return withRoomLock(classroomId, async () => {
    const now = Date.now();
    const state = await loadRoomState(classroomId);
    const senderPeer = state.peers[senderUserId];
    if (senderPeer) {
      senderPeer.lastSeenAt = now;
    }

    if (type === 'webrtc:offer' || type === 'webrtc:answer' || type === 'webrtc:ice') {
      const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId.trim() : '';
      if (!targetUserId) {
        return { ok: false, status: 400, error: 'targetUserId is required for WebRTC signaling.' };
      }
      appendEvent(
        state,
        {
          type,
          fromUserId: senderUserId,
          payload: msg.payload,
        },
        { targetUserId }
      );
      await persistRoomState(classroomId, state);
      return { ok: true };
    }

    if (type === 'peer:state') {
      if (senderPeer) {
        if (typeof msg.isMicOn === 'boolean') senderPeer.isMicOn = msg.isMicOn;
        if (typeof msg.isCamOn === 'boolean') senderPeer.isCamOn = msg.isCamOn;
        if (typeof msg.isScreenSharing === 'boolean') senderPeer.isScreenSharing = msg.isScreenSharing;
        if (msg.joinMode === 'audio_only' || msg.joinMode === 'video') senderPeer.joinMode = msg.joinMode;
        appendEvent(
          state,
          {
            type: 'peer:state',
            peer: serializePeer(senderPeer),
          },
          { excludeUserId: senderUserId }
        );
        await persistRoomState(classroomId, state);
      }
      return { ok: true };
    }

    if (type === 'whiteboard:sync') {
      if (!senderIsHost) {
        return { ok: false, status: 403, error: 'Only the classroom host can broadcast whiteboard updates.' };
      }
      if (typeof msg.dataUrl !== 'string' || msg.dataUrl.length > MAX_WHITEBOARD_DATA_URL_BYTES) {
        return { ok: false, status: 400, error: 'Invalid or oversized whiteboard snapshot.' };
      }
      appendEvent(
        state,
        {
          type: 'whiteboard:sync',
          fromUserId: senderUserId,
          dataUrl: msg.dataUrl,
        },
        { excludeUserId: senderUserId }
      );
      await persistRoomState(classroomId, state);
      return { ok: true };
    }

    return { ok: false, status: 400, error: `Unsupported signaling event type: ${type}` };
  });
}

export async function pollHttpSignals(
  classroomId: string,
  userId: string,
  sinceSeq: number
): Promise<{
  cursor: number;
  events: Record<string, unknown>[];
  peerCount: number;
}> {
  return withRoomLock(classroomId, async () => {
    const now = Date.now();
    const state = await loadRoomState(classroomId);
    const pruned = pruneStalePeers(state, now);

    let touched = pruned;
    if (state.peers[userId]) {
      // Refresh peer heartbeat so active polling clients stay online
      state.peers[userId].lastSeenAt = now;
      touched = true;
    }

    const safeSince = Number.isFinite(sinceSeq) && sinceSeq >= 0 ? sinceSeq : 0;
    const events = state.events
      .filter((ev) => {
        if (ev.seq <= safeSince) return false;
        if (ev.targetUserId && ev.targetUserId !== userId) return false;
        if (ev.excludeUserId && ev.excludeUserId === userId) return false;
        return true;
      })
      .map((ev) => ev.payload);

    const cursor = state.nextSeq - 1;
    if (touched) {
      await persistRoomState(classroomId, state);
    }

    return {
      cursor,
      events,
      peerCount: Object.keys(state.peers).length,
    };
  });
}

export async function leaveHttpSignalRoom(classroomId: string, userId: string): Promise<void> {
  await withRoomLock(classroomId, async () => {
    const state = await loadRoomState(classroomId);
    if (state.peers[userId]) {
      delete state.peers[userId];
      appendEvent(state, { type: 'peer:left', userId }, { excludeUserId: userId });
      await persistRoomState(classroomId, state);
    }
  });
}

export async function publishHttpSignalEvent(
  classroomId: string,
  payload: Record<string, unknown>,
  options?: { targetUserId?: string; excludeUserId?: string }
): Promise<void> {
  await withRoomLock(classroomId, async () => {
    const state = await loadRoomState(classroomId);
    // Avoid creating unnecessary KV traffic when no HTTP peers are present unless it's a terminal room event
    const hasPeers = Object.keys(state.peers).length > 0;
    const isImportant =
      payload.type === 'classroom:ended' ||
      payload.type === 'peer:removed' ||
      payload.type === 'moderation:applied' ||
      payload.type === 'chat:new' ||
      payload.type === 'classroom:updated';
    if (!hasPeers && !isImportant) {
      return;
    }
    appendEvent(state, payload, options);
    await persistRoomState(classroomId, state);
  });
}

export async function removeHttpSignalPeer(
  classroomId: string,
  targetUserId: string,
  reason: string
): Promise<void> {
  await withRoomLock(classroomId, async () => {
    const state = await loadRoomState(classroomId);
    appendEvent(state, { type: 'peer:removed', reason }, { targetUserId });
    if (state.peers[targetUserId]) {
      delete state.peers[targetUserId];
      appendEvent(state, { type: 'peer:left', userId: targetUserId }, { excludeUserId: targetUserId });
    }
    await persistRoomState(classroomId, state);
  });
}

export async function closeHttpSignalRoom(classroomId: string): Promise<void> {
  await withRoomLock(classroomId, async () => {
    const state = await loadRoomState(classroomId);
    appendEvent(state, { type: 'classroom:ended' });
    state.peers = {};
    await persistRoomState(classroomId, state);
  });
}

export async function getHttpSignalPeers(classroomId: string): Promise<HttpSignalPeer[]> {
  const now = Date.now();
  const state = await loadRoomState(classroomId);
  return Object.values(state.peers).filter((p) => now - p.lastSeenAt <= STALE_PEER_MS);
}
