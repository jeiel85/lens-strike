#nullable enable
// 다른 기기에서 받은 값 검사. 변조되거나 깨진 메시지 하나로 표시·판정이 멈추지 않게,
// NaN·무한대 좌표와 정의되지 않은 열거값·음수 시간을 걸러 낸다. (웹 버전 src/net/protocol.ts의 parseToGuest와 같은 역할)
using System;
using System.Numerics;

namespace LensStrike.Core
{
    public static class WireCheck
    {
        public static bool IsFinite(float f) => !float.IsNaN(f) && !float.IsInfinity(f);

        public static bool IsFinite(Vector3 v) => IsFinite(v.X) && IsFinite(v.Y) && IsFinite(v.Z);

        /// <summary>방향으로 쓸 수 있는 벡터(유한값이고 길이가 0이 아님)</summary>
        public static bool IsDirection(Vector3 d) => IsFinite(d) && d.LengthSquared() > 1e-6f;

        public static bool IsWeapon(byte b) => b <= (byte)WeaponId.Waterball;

        public static bool IsCharacter(byte b) => b <= (byte)CharacterId.Mage;

        public static bool IsPhase(byte b) => b <= (byte)Phase.Ended;

        private static bool NonNegative(float f) => IsFinite(f) && f >= 0;

        /// <summary>방장이 보낸 플레이어 상태가 화면에 그려도 되는 값인지</summary>
        public static bool IsValidPlayer(PlayerState p) =>
            Enum.IsDefined(typeof(CharacterId), p.Character)
            && IsFinite(p.MaxHp) && p.MaxHp > 0
            && NonNegative(p.Hp) && p.Hp <= p.MaxHp
            && p.Kills >= 0 && p.Deaths >= 0
            && NonNegative(p.RespawnMs) && NonNegative(p.ProtectMs) && NonNegative(p.BurnMs)
            && NonNegative(p.SoakMs) && NonNegative(p.ShockMs)
            && IsFinite(p.SoakFactor) && p.SoakFactor > 0;

        /// <summary>방장이 보낸 명중 이벤트가 정의된 값만 담았는지</summary>
        public static bool IsValidHit(HitEvent e) =>
            (!e.Weapon.HasValue || Enum.IsDefined(typeof(WeaponId), e.Weapon.Value))
            && Enum.IsDefined(typeof(HitZone), e.Zone)
            && Enum.IsDefined(typeof(EffectKind), e.Effect)
            && NonNegative(e.Damage);
    }
}
