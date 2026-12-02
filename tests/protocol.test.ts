import { describe, expect, it } from 'vitest';
import { Match } from '../src/game/rules';
import { parseToGuest, parseToHost } from '../src/net/protocol';

/** 방장이 실제로 보내는 스냅샷을 JSON으로 한 번 오간 모양으로 만든다 */
function wireSnapshot() {
  const m = new Match();
  m.addPlayer('host', '방장', 'ranger');
  m.addPlayer('guest-1', '참가자', 'mage');
  m.start();
  return JSON.parse(JSON.stringify({ t: 'snap', s: m.snapshot() }));
}

describe('parseToGuest', () => {
  it('방장이 보내는 정상 메시지는 그대로 받는다', () => {
    const snap = wireSnapshot();
    expect(parseToGuest(snap)).toEqual(snap);
    expect(parseToGuest({ t: 'welcome', id: 'guest-1' })).toEqual({ t: 'welcome', id: 'guest-1' });
    expect(parseToGuest({ t: 'full' })).toEqual({ t: 'full' });
    const hit = { t: 'hit', e: { from: 'host', to: 'guest-1', weapon: 'k2', damage: 8, zone: 'body', killed: false } };
    expect(parseToGuest(hit)).toEqual(hit);
    const burn = { t: 'hit', e: { from: '', to: 'guest-1', weapon: 'burn', damage: 0.4, zone: 'burn', killed: false } };
    expect(parseToGuest(burn)).toEqual(burn);
  });

  it('모양이 틀린 메시지는 버린다', () => {
    expect(parseToGuest(null)).toBeNull();
    expect(parseToGuest('snap')).toBeNull();
    expect(parseToGuest({ t: 'welcome' })).toBeNull();
    expect(parseToGuest({ t: 'unknown' })).toBeNull();
    expect(parseToGuest({ t: 'snap', s: { phase: 'warp', killTarget: 5, winnerId: null, players: [] } })).toBeNull();
    expect(parseToGuest({ t: 'snap', s: { phase: 'lobby', killTarget: 5, winnerId: null, players: {} } })).toBeNull();
    expect(parseToGuest({ t: 'hit', e: { from: 'host', to: 'g', weapon: 'laser', damage: 8, zone: 'body', killed: false } })).toBeNull();
    expect(parseToGuest({ t: 'hit', e: { from: 'host', to: 'g', weapon: 'k2', damage: -8, zone: 'body', killed: false } })).toBeNull();
    expect(parseToGuest({ t: 'hit', e: { from: 'host', to: 'g', weapon: 'k2', damage: 8, zone: 'leg', killed: false } })).toBeNull();
    expect(parseToGuest({ t: 'hit', e: { from: 'host', to: 'g', weapon: 'k2', damage: 8, zone: 'body', killed: false, effect: 'freeze' } })).toBeNull();
  });

  it('플레이어 상태에 이상한 값이 하나라도 있으면 스냅샷 전체를 버린다', () => {
    const bad = (patch: Record<string, unknown>) => {
      const snap = wireSnapshot();
      Object.assign(snap.s.players[1], patch);
      return parseToGuest(snap);
    };
    expect(bad({ character: 'dragon' })).toBeNull();
    expect(bad({ hp: null })).toBeNull(); // NaN·Infinity는 JSON에서 null이 된다
    expect(bad({ hp: -1 })).toBeNull();
    expect(bad({ maxHp: 0 })).toBeNull();
    expect(bad({ soakFactor: 0 })).toBeNull();
    expect(bad({ alive: 'yes' })).toBeNull();
    expect(bad({ id: '' })).toBeNull();
    expect(bad({ burnFrom: 5 })).toBeNull();
  });

  it('너무 많은 플레이어가 든 스냅샷은 버린다', () => {
    const snap = wireSnapshot();
    snap.s.players = Array.from({ length: 5 }, (_, i) => ({ ...snap.s.players[0], id: `p${i}` }));
    expect(parseToGuest(snap)).toBeNull();
  });

  it('이름은 정리하고 HP는 최대 HP를 넘지 않게 자른다', () => {
    const snap = wireSnapshot();
    snap.s.players[1].name = '\u0007아주아주아주아주긴이름입니다';
    snap.s.players[1].hp = 999;
    const parsed = parseToGuest(snap);
    expect(parsed?.t).toBe('snap');
    if (parsed?.t !== 'snap') return;
    expect(parsed.s.players[1].name).toBe('아주아주아주아주긴이름입');
    expect(parsed.s.players[1].hp).toBe(parsed.s.players[1].maxHp);
  });
});

describe('parseToHost', () => {
  it('거리를 못 잰 보고(NaN → null)는 NaN으로 되돌린다', () => {
    const msg = parseToHost({ t: 'shot', shot: { weapon: 'k2', head: 0, body: 1, distanceM: null } });
    expect(msg?.t).toBe('shot');
    if (msg?.t === 'shot') expect(msg.shot.distanceM).toBeNaN();
  });
});
