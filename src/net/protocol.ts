// 방장(host) ↔ 참가자(guest) 메시지. 방장 기기가 경기 규칙(Match)을 돌린다.

import { isCharacterId, isWeaponId, type CharacterId } from '../config/weapons';
import type { EffectKind } from '../config/weapons';
import type { HitEvent, MatchSnapshot, Phase, PlayerState, ShotReport } from '../game/rules';

export type ToHost =
  | { t: 'hello'; name: string; character: CharacterId }
  | { t: 'shot'; shot: ShotReport };

export type ToGuest =
  | { t: 'welcome'; id: string }
  | { t: 'full' }
  | { t: 'snap'; s: MatchSnapshot }
  | { t: 'hit'; e: HitEvent };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const PHASES: readonly Phase[] = ['lobby', 'playing', 'ended'];
const EFFECTS: readonly EffectKind[] = ['burn', 'soak', 'shock'];
const ZONES: readonly HitEvent['zone'][] = ['head', 'body', 'burn'];
/** 1대1이지만 연습 표적·나간 사람이 잠깐 겹칠 수 있어 여유를 둔다 */
const MAX_SNAPSHOT_PLAYERS = 4;

export function cleanName(v: unknown): string {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12) : '';
  return s || '이름없음';
}

/** 참가자가 보낸 메시지를 검사한다. 모양이 틀리면 null. */
export function parseToHost(raw: unknown): ToHost | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (m.t === 'hello' && isCharacterId(m.character)) {
    return { t: 'hello', name: cleanName(m.name), character: m.character };
  }
  if (m.t === 'shot' && m.shot && typeof m.shot === 'object') {
    const s = m.shot as Record<string, unknown>;
    if (!isWeaponId(s.weapon) || !num(s.head) || !num(s.body)) return null;
    // 거리를 못 잰 경우 NaN은 JSON에서 null이 되므로 그대로 NaN으로 되돌린다
    const distanceM = num(s.distanceM) ? s.distanceM : NaN;
    return {
      t: 'shot',
      shot: { weapon: s.weapon, head: s.head, body: s.body, distanceM, charge: num(s.charge) ? s.charge : undefined },
    };
  }
  return null;
}

/** 숫자 필드가 모두 유한한 0 이상 값인지 본다(시간·HP·횟수). */
const nonNeg = (v: unknown): v is number => num(v) && v >= 0;

function parsePlayer(raw: unknown): PlayerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (!str(p.id) || !isCharacterId(p.character) || !bool(p.alive)) return null;
  const times = [p.hp, p.kills, p.deaths, p.respawnMs, p.protectMs, p.burnMs, p.burnDps, p.soakMs, p.shockMs];
  if (!times.every(nonNeg) || !num(p.maxHp) || p.maxHp <= 0 || !num(p.soakFactor) || p.soakFactor <= 0) return null;
  if (p.burnFrom !== null && !str(p.burnFrom)) return null;
  return {
    id: p.id,
    name: cleanName(p.name),
    character: p.character,
    hp: Math.min(p.hp as number, p.maxHp),
    maxHp: p.maxHp,
    kills: Math.floor(p.kills as number),
    deaths: Math.floor(p.deaths as number),
    alive: p.alive,
    respawnMs: p.respawnMs as number,
    protectMs: p.protectMs as number,
    burnMs: p.burnMs as number,
    burnDps: p.burnDps as number,
    burnFrom: p.burnFrom as string | null,
    soakMs: p.soakMs as number,
    soakFactor: p.soakFactor,
    shockMs: p.shockMs as number,
  };
}

function parseSnapshot(raw: unknown): MatchSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (!PHASES.includes(s.phase as Phase) || !nonNeg(s.killTarget)) return null;
  if (s.winnerId !== null && !str(s.winnerId)) return null;
  if (!Array.isArray(s.players) || s.players.length > MAX_SNAPSHOT_PLAYERS) return null;
  const players: PlayerState[] = [];
  for (const raw of s.players) {
    const p = parsePlayer(raw);
    if (!p) return null;
    players.push(p);
  }
  return { phase: s.phase as Phase, killTarget: Math.floor(s.killTarget), winnerId: s.winnerId, players };
}

function parseHit(raw: unknown): HitEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  // 화상 지속 피해는 건 사람을 모를 수 있어 from이 빈 문자열일 수 있다
  if (typeof e.from !== 'string' || e.from.length > 64 || !str(e.to)) return null;
  if (!(e.weapon === 'burn' || isWeaponId(e.weapon)) || !nonNeg(e.damage) || !ZONES.includes(e.zone as HitEvent['zone'])) return null;
  if (!bool(e.killed)) return null;
  if (e.effect !== undefined && !EFFECTS.includes(e.effect as EffectKind)) return null;
  return {
    from: e.from,
    to: e.to,
    weapon: e.weapon,
    damage: e.damage,
    zone: e.zone as HitEvent['zone'],
    killed: e.killed,
    ...(e.effect !== undefined ? { effect: e.effect as EffectKind } : {}),
  };
}

/** 방장이 보낸 메시지를 검사한다. 모양이 틀리면 null(그 메시지는 버린다). */
export function parseToGuest(raw: unknown): ToGuest | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (m.t === 'welcome') return str(m.id) ? { t: 'welcome', id: m.id } : null;
  if (m.t === 'full') return { t: 'full' };
  if (m.t === 'snap') {
    const s = parseSnapshot(m.s);
    return s ? { t: 'snap', s } : null;
  }
  if (m.t === 'hit') {
    const e = parseHit(m.e);
    return e ? { t: 'hit', e } : null;
  }
  return null;
}
