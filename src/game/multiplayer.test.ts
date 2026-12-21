import { test } from 'node:test';
import assert from 'node:assert';
import {
  clampRoomMinPlayers,
  clampRoomMaxPlayers,
  sanitizeRoomText,
  sanitizeRoomPassword,
  sanitizeChatText,
  MultiplayerRoomManager,
} from './multiplayerRooms.ts';
import {
  MP_DISCONNECT_GRACE_MS,
  clampMultiplayerLodDistanceM,
  computeRemotePlayerLodTier,
  normalizeMultiplayerPlayerLod,
} from './multiplayerTypes.ts';

test('multiplayer room parameter clamping and sanitization', () => {
  assert.strictEqual(clampRoomMinPlayers(2), 4);
  assert.strictEqual(clampRoomMinPlayers(10), 10);
  assert.strictEqual(clampRoomMinPlayers(20), 15);

  assert.strictEqual(clampRoomMaxPlayers(2, 6), 6);
  assert.strictEqual(clampRoomMaxPlayers(18, 4), 15);

  assert.strictEqual(sanitizeRoomText('  NYC Alleycat  <script>', 'Default', 32), 'NYC Alleycat script');
  assert.strictEqual(sanitizeRoomPassword('  secret123\n\t '), 'secret123');
  assert.strictEqual(sanitizeChatText('Hello <world>!   Check it out'), 'Hello world! Check it out');
});

test('MultiplayerRoomManager room lifecycle and limits', () => {
  const manager = new MultiplayerRoomManager();
  const now = Date.now();

  const createRes = manager.createRoom({
    hostClientId: 'client-1',
    hostName: 'Alice',
    name: 'Alpha Room',
    minPlayers: 4,
    maxPlayers: 15,
    isPrivate: false,
    nowMs: now,
  });
  assert.strictEqual(createRes.ok, true);
  if (!createRes.ok) return;

  assert.strictEqual(createRes.detail.summary.playerCount, 1);
  assert.strictEqual(createRes.detail.summary.status, 'waiting');

  const joinRes1 = manager.joinRoom({
    roomId: createRes.detail.summary.id,
    clientId: 'client-2',
    playerName: 'Bob',
    nowMs: now + 100,
  });
  assert.strictEqual(joinRes1.ok, true);
  if (joinRes1.ok) {
    assert.strictEqual(joinRes1.detail.summary.playerCount, 2);
  }

  const rooms = manager.listRooms();
  assert.strictEqual(rooms.length, 1);
  assert.strictEqual(rooms[0].name, 'Alpha Room');

  // Test private room password
  const privCreate = manager.createRoom({
    hostClientId: 'client-3',
    hostName: 'Charlie',
    name: 'Private Vault',
    minPlayers: 4,
    maxPlayers: 8,
    isPrivate: true,
    password: 'secret',
    nowMs: now,
  });
  assert.strictEqual(privCreate.ok, true);
  if (!privCreate.ok) return;

  const badJoin = manager.joinRoom({
    roomId: privCreate.detail.summary.id,
    clientId: 'client-4',
    playerName: 'Dave',
    password: 'wrong',
    nowMs: now + 200,
  });
  assert.strictEqual(badJoin.ok, false);
  if (!badJoin.ok) {
    assert.strictEqual(badJoin.code, 'INVALID_PASSWORD');
  }

  const goodJoin = manager.joinRoom({
    roomId: privCreate.detail.summary.id,
    clientId: 'client-4',
    playerName: 'Dave',
    password: 'secret',
    nowMs: now + 300,
  });
  assert.strictEqual(goodJoin.ok, true);

  // Chat message rate limiting and sanitization
  const chat1 = manager.addChatMessage('client-1', 'Hello room!', now + 400);
  assert.strictEqual(chat1.ok, true);

  const rateLimitedChat = manager.addChatMessage('client-1', 'Spamming', now + 450);
  assert.strictEqual(rateLimitedChat.ok, false);
  if (!rateLimitedChat.ok) {
    assert.strictEqual(rateLimitedChat.code, 'RATE_LIMITED');
  }

  // Leave room and host transfer
  const leaveRes = manager.leaveRoom('client-3', now + 500);
  assert.notStrictEqual(leaveRes, null);
  assert.strictEqual(leaveRes?.newHostClientId, 'client-4');
});

test('MultiplayerRoomManager preserves seats during disconnect grace and resumes cleanly', () => {
  const manager = new MultiplayerRoomManager();
  const t0 = 1_000_000;

  const hostRes = manager.createRoom({
    hostClientId: 'host-a',
    hostName: 'HostRider',
    name: 'Grace Test',
    minPlayers: 4,
    maxPlayers: 10,
    isPrivate: false,
    nowMs: t0,
  });
  assert.strictEqual(hostRes.ok, true);
  if (!hostRes.ok) return;
  const roomId = hostRes.detail.summary.id;
  const hostToken = hostRes.resumeToken;

  const peerRes = manager.joinRoom({
    roomId,
    clientId: 'peer-b',
    playerName: 'PeerRider',
    nowMs: t0 + 100,
  });
  assert.strictEqual(peerRes.ok, true);
  if (!peerRes.ok) return;

  manager.updatePlayerState(
    'host-a',
    { x: 123.5, y: 1.2, z: -45.25, speedMps: 0 },
    t0 + 200
  );

  // Simulate brief WS drop on host-a; should remain seated and not broadcast any "left" chat
  assert.strictEqual(manager.markClientDisconnected('host-a', t0 + 5_000), true);
  assert.strictEqual(manager.listRooms()[0]?.playerCount, 2);
  const midDetail = manager.getRoomDetail(roomId);
  assert.strictEqual(midDetail?.players.length, 2);
  assert.strictEqual(
    midDetail?.chat.some((msg) => msg.system && msg.text.includes('left')),
    false
  );

  // Not yet past MP_DISCONNECT_GRACE_MS -> should not prune
  const earlyPrune = manager.pruneExpiredDisconnected(t0 + 5_000 + MP_DISCONNECT_GRACE_MS - 100);
  assert.strictEqual(earlyPrune.length, 0);

  // Reconnect with new socket ID + resumeToken -> migrates host seat & coordinates seamlessly
  const resumeRes = manager.resumeRoomSession({
    roomId,
    resumeToken: hostToken,
    newClientId: 'host-a-reconnected',
    nowMs: t0 + 12_000,
  });
  assert.strictEqual(resumeRes.ok, true);
  if (!resumeRes.ok) return;
  assert.strictEqual(resumeRes.oldClientId, 'host-a');
  assert.strictEqual(resumeRes.newClientId, 'host-a-reconnected');
  assert.strictEqual(resumeRes.detail.summary.hostClientId, 'host-a-reconnected');
  assert.strictEqual(resumeRes.player.x, 123.5);
  assert.strictEqual(resumeRes.player.z, -45.25);

  // If peer-b disconnects and never returns past MP_DISCONNECT_GRACE_MS, pruneExpiredDisconnected evicts them
  assert.strictEqual(manager.markClientDisconnected('peer-b', t0 + 15_000), true);
  const latePrune = manager.pruneExpiredDisconnected(t0 + 15_000 + MP_DISCONNECT_GRACE_MS + 1);
  assert.strictEqual(latePrune.length, 1);
  assert.strictEqual(latePrune[0].clientId, 'peer-b');
  assert.strictEqual(latePrune[0].outcome.remainingPlayerIds.length, 1);
  assert.strictEqual(latePrune[0].outcome.systemMessage?.text.includes('PeerRider left'), true);
});

test('computeRemotePlayerLodTier rules', () => {
  assert.strictEqual(
    computeRemotePlayerLodTier({ lodMode: 'aggressive', distanceM: 10, rankByDistance: 0 }),
    'full'
  );
  assert.strictEqual(
    computeRemotePlayerLodTier({ lodMode: 'aggressive', distanceM: 30, rankByDistance: 0 }),
    'lod'
  );
  assert.strictEqual(
    computeRemotePlayerLodTier({ lodMode: 'aggressive', distanceM: 80, rankByDistance: 0 }),
    'culled'
  );
  assert.strictEqual(
    computeRemotePlayerLodTier({ lodMode: 'off', distanceM: 500, rankByDistance: 10 }),
    'full'
  );
  assert.strictEqual(normalizeMultiplayerPlayerLod('invalid'), 'aggressive');

  // Slider override supports < 1 meter (0.5m minimum) up to unlimited (> 200)
  assert.strictEqual(clampMultiplayerLodDistanceM(0.1), 0.5);
  assert.strictEqual(clampMultiplayerLodDistanceM(0.5), 0.5);
  assert.strictEqual(clampMultiplayerLodDistanceM(200), 200);
  assert.strictEqual(clampMultiplayerLodDistanceM(250), Number.POSITIVE_INFINITY);
  assert.strictEqual(
    computeRemotePlayerLodTier({ lodMode: 'moderate', lodDistanceMOverride: 0.5, distanceM: 0.4, rankByDistance: 0 }),
    'full'
  );
  assert.strictEqual(
    computeRemotePlayerLodTier({ lodMode: 'moderate', lodDistanceMOverride: 0.5, distanceM: 0.8, rankByDistance: 0 }),
    'lod'
  );
  assert.strictEqual(
    computeRemotePlayerLodTier({ lodMode: 'moderate', lodDistanceMOverride: 0.5, distanceM: 50.0, rankByDistance: 0 }),
    'culled'
  );
  assert.strictEqual(
    computeRemotePlayerLodTier({ lodMode: 'aggressive', lodDistanceMOverride: 205, distanceM: 400, rankByDistance: 5 }),
    'full'
  );
});
