import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { getDb, verifySessionToken, type SessionPayload } from './db.ts';
import type { ClassroomJoinMode, UserRole, VirtualClassroom } from '../types/lms.ts';

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface SignalingPeerInfo {
  userId: string;
  name: string;
  role: UserRole;
  isHost: boolean;
  joinMode: ClassroomJoinMode;
  isMicOn: boolean;
  isCamOn: boolean;
  isScreenSharing: boolean;
  joinedAt: number;
}

interface ConnectedPeer extends SignalingPeerInfo {
  ws: WebSocket;
  classroomId: string;
  isAlive: boolean;
}

export interface SignalingDeps {
  canUserAccessClassroom: (
    db: ReturnType<typeof getDb>,
    classroom: VirtualClassroom,
    session: SessionPayload
  ) => { allowed: boolean; isHost: boolean; reason?: string };
}

const MAX_SIGNAL_PAYLOAD_BYTES = 128 * 1024;
const rooms = new Map<string, Map<string, ConnectedPeer>>();

export function getIceServers(): IceServerConfig[] {
  const servers: IceServerConfig[] = [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
      ],
    },
  ];
  const turnUrl = (process.env.TURN_URL || '').trim();
  const turnUsername = (process.env.TURN_USERNAME || '').trim();
  const turnCredential = (process.env.TURN_CREDENTIAL || '').trim();
  if (turnUrl && /^(turns?:)/i.test(turnUrl)) {
    servers.push({
      urls: turnUrl,
      ...(turnUsername ? { username: turnUsername } : {}),
      ...(turnCredential ? { credential: turnCredential } : {}),
    });
  }
  return servers;
}

function toPeerInfo(peer: ConnectedPeer): SignalingPeerInfo {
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

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore send failures on closing sockets
    }
  }
}

export function broadcastClassroomEvent(
  classroomId: string,
  payload: Record<string, unknown>,
  excludeUserId?: string
): void {
  const roomPeers = rooms.get(classroomId);
  if (!roomPeers) return;
  for (const [uid, peer] of roomPeers.entries()) {
    if (excludeUserId && uid === excludeUserId) continue;
    sendJson(peer.ws, payload);
  }
}

export function sendClassroomEventToUser(
  classroomId: string,
  targetUserId: string,
  payload: Record<string, unknown>
): void {
  const peer = rooms.get(classroomId)?.get(targetUserId);
  if (peer) {
    sendJson(peer.ws, payload);
  }
}

export function disconnectClassroomPeer(classroomId: string, targetUserId: string, reason: string): void {
  const roomPeers = rooms.get(classroomId);
  const peer = roomPeers?.get(targetUserId);
  if (!peer) return;
  sendJson(peer.ws, { type: 'peer:removed', reason });
  try {
    peer.ws.close(4008, reason.slice(0, 120));
  } catch {
    // ignore
  }
  roomPeers?.delete(targetUserId);
  broadcastClassroomEvent(classroomId, { type: 'peer:left', userId: targetUserId });
  if (roomPeers && roomPeers.size === 0) {
    rooms.delete(classroomId);
  }
}

export function closeSignalingRoom(classroomId: string): void {
  const roomPeers = rooms.get(classroomId);
  if (!roomPeers) return;
  for (const peer of roomPeers.values()) {
    sendJson(peer.ws, { type: 'classroom:ended', classroomId });
    try {
      peer.ws.close(1000, 'Classroom ended');
    } catch {
      // ignore
    }
  }
  rooms.delete(classroomId);
}

export function getLiveSignalingParticipants(classroomId: string): SignalingPeerInfo[] {
  const roomPeers = rooms.get(classroomId);
  if (!roomPeers) return [];
  return Array.from(roomPeers.values()).map(toPeerInfo);
}

export function attachClassroomSignaling(server: http.Server, deps: SignalingDeps): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_SIGNAL_PAYLOAD_BYTES,
  });

  server.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname !== '/ws/classroom') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  const heartbeat = setInterval(() => {
    for (const [classroomId, roomPeers] of rooms.entries()) {
      for (const [uid, peer] of roomPeers.entries()) {
        if (!peer.isAlive) {
          try {
            peer.ws.terminate();
          } catch {
            // ignore
          }
          roomPeers.delete(uid);
          broadcastClassroomEvent(classroomId, { type: 'peer:left', userId: uid });
          continue;
        }
        peer.isAlive = false;
        try {
          peer.ws.ping();
        } catch {
          // ignore
        }
      }
      if (roomPeers.size === 0) {
        rooms.delete(classroomId);
      }
    }
  }, 25_000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const token = (url.searchParams.get('token') || '').trim();
    const classroomId = (url.searchParams.get('room') || '').trim();
    const rawMode = url.searchParams.get('mode');
    const joinMode: ClassroomJoinMode = rawMode === 'audio_only' ? 'audio_only' : 'video';

    const session = verifySessionToken(token);
    if (!session) {
      ws.close(4001, 'Authentication required');
      return;
    }
    if (!classroomId) {
      ws.close(4002, 'Classroom ID required');
      return;
    }

    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === classroomId);
    if (!classroom) {
      ws.close(4004, 'Classroom not found');
      return;
    }
    if (classroom.status === 'ended') {
      ws.close(4009, 'Classroom lesson has ended');
      return;
    }

    const access = deps.canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      ws.close(4003, (access.reason || 'Access denied').slice(0, 120));
      return;
    }

    let roomPeers = rooms.get(classroomId);
    if (!roomPeers) {
      roomPeers = new Map<string, ConnectedPeer>();
      rooms.set(classroomId, roomPeers);
    }

    // Replace any existing stale connection for this same user cleanly
    const existing = roomPeers.get(session.userId);
    if (existing && existing.ws !== ws) {
      try {
        existing.ws.close(4000, 'Replaced by new classroom session');
      } catch {
        // ignore
      }
    }

    const peer: ConnectedPeer = {
      ws,
      classroomId,
      userId: session.userId,
      name: session.name,
      role: session.role,
      isHost: access.isHost,
      joinMode,
      isMicOn: false,
      isCamOn: false,
      isScreenSharing: false,
      joinedAt: Date.now(),
      isAlive: true,
    };

    roomPeers.set(session.userId, peer);

    // Send initial authoritative room snapshot to joining peer
    sendJson(ws, {
      type: 'room:init',
      selfUserId: session.userId,
      isHost: access.isHost,
      iceServers: getIceServers(),
      classroom,
      peers: Array.from(roomPeers.values())
        .filter((p) => p.userId !== session.userId)
        .map(toPeerInfo),
    });

    // Notify existing peers so WebRTC negotiation starts automatically
    broadcastClassroomEvent(
      classroomId,
      {
        type: 'peer:joined',
        peer: toPeerInfo(peer),
      },
      session.userId
    );

    ws.on('pong', () => {
      peer.isAlive = true;
    });

    ws.on('message', (raw) => {
      peer.isAlive = true;
      let msg: Record<string, unknown>;
      try {
        const str = typeof raw === 'string' ? raw : raw.toString('utf-8');
        msg = JSON.parse(str) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      const activeRoom = rooms.get(classroomId);
      if (!activeRoom) return;

      if (type === 'webrtc:offer' || type === 'webrtc:answer' || type === 'webrtc:ice') {
        const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
        if (!targetUserId || targetUserId === session.userId) return;
        const targetPeer = activeRoom.get(targetUserId);
        if (!targetPeer) return;
        sendJson(targetPeer.ws, {
          type,
          fromUserId: session.userId,
          payload: msg.payload,
        });
        return;
      }

      if (type === 'peer:state') {
        if (typeof msg.isMicOn === 'boolean') peer.isMicOn = msg.isMicOn;
        if (typeof msg.isCamOn === 'boolean') peer.isCamOn = msg.isCamOn;
        if (typeof msg.isScreenSharing === 'boolean') peer.isScreenSharing = msg.isScreenSharing;
        if (msg.joinMode === 'video' || msg.joinMode === 'audio_only') peer.joinMode = msg.joinMode;
        broadcastClassroomEvent(
          classroomId,
          {
            type: 'peer:state',
            peer: toPeerInfo(peer),
          },
          session.userId
        );
        return;
      }

      if (type === 'whiteboard:sync' && access.isHost) {
        if (typeof msg.dataUrl === 'string' && msg.dataUrl.startsWith('data:image/png;base64,')) {
          broadcastClassroomEvent(
            classroomId,
            {
              type: 'whiteboard:sync',
              fromUserId: session.userId,
              dataUrl: msg.dataUrl,
            },
            session.userId
          );
        }
        return;
      }

      if (type === 'ping') {
        sendJson(ws, { type: 'pong' });
      }
    });

    ws.on('close', () => {
      const currentRoom = rooms.get(classroomId);
      if (!currentRoom) return;
      if (currentRoom.get(session.userId)?.ws === ws) {
        currentRoom.delete(session.userId);
        broadcastClassroomEvent(classroomId, {
          type: 'peer:left',
          userId: session.userId,
        });
      }
      if (currentRoom.size === 0) {
        rooms.delete(classroomId);
      }
    });
  });

  return wss;
}
