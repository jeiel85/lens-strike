using System.Numerics;
using LensStrike.Core;
using Xunit;

public class WireCheckTests
{
    private static PlayerState Healthy() => new PlayerState { Id = 1, Name = "A", Character = CharacterId.Mage, Hp = 80, MaxHp = 100 };

    [Fact]
    public void 유한값이_아닌_좌표를_거른다()
    {
        Assert.True(WireCheck.IsFinite(new Vector3(1, 2, 3)));
        Assert.False(WireCheck.IsFinite(new Vector3(float.NaN, 0, 0)));
        Assert.False(WireCheck.IsFinite(new Vector3(0, float.PositiveInfinity, 0)));
        Assert.False(WireCheck.IsFinite(new Vector3(0, 0, float.NegativeInfinity)));
    }

    [Fact]
    public void 길이가_0인_방향은_쓸_수_없다()
    {
        Assert.True(WireCheck.IsDirection(Vector3.UnitZ));
        Assert.False(WireCheck.IsDirection(Vector3.Zero));
        Assert.False(WireCheck.IsDirection(new Vector3(float.NaN, 0, 1)));
    }

    [Fact]
    public void 정의된_열거값만_받는다()
    {
        Assert.True(WireCheck.IsWeapon((byte)WeaponId.Waterball));
        Assert.False(WireCheck.IsWeapon((byte)WeaponId.Waterball + 1));
        Assert.True(WireCheck.IsCharacter((byte)CharacterId.Mage));
        Assert.False(WireCheck.IsCharacter(200));
        Assert.True(WireCheck.IsPhase((byte)Phase.Ended));
        Assert.False(WireCheck.IsPhase(3));
    }

    [Fact]
    public void 정상_플레이어_상태는_통과한다()
    {
        Assert.True(WireCheck.IsValidPlayer(Healthy()));
        var m = new Match();
        m.AddPlayer(1, "A", CharacterId.Ranger);
        m.AddPlayer(2, "B", CharacterId.Trooper);
        m.Start();
        foreach (var p in m.Players) Assert.True(WireCheck.IsValidPlayer(p));
    }

    [Fact]
    public void 이상한_플레이어_상태를_거른다()
    {
        PlayerState With(System.Action<PlayerState> f)
        {
            var p = Healthy();
            f(p);
            return p;
        }
        Assert.False(WireCheck.IsValidPlayer(With(p => p.Character = (CharacterId)9)));
        Assert.False(WireCheck.IsValidPlayer(With(p => p.Hp = float.NaN)));
        Assert.False(WireCheck.IsValidPlayer(With(p => p.Hp = 150)));
        Assert.False(WireCheck.IsValidPlayer(With(p => p.MaxHp = 0)));
        Assert.False(WireCheck.IsValidPlayer(With(p => p.RespawnMs = float.PositiveInfinity)));
        Assert.False(WireCheck.IsValidPlayer(With(p => p.ShockMs = -1)));
        Assert.False(WireCheck.IsValidPlayer(With(p => p.SoakFactor = 0)));
        Assert.False(WireCheck.IsValidPlayer(With(p => p.Kills = -1)));
    }

    [Fact]
    public void 명중_이벤트를_검사한다()
    {
        var ok = new HitEvent { From = 1, To = 2, Weapon = WeaponId.K2, Damage = 8, Zone = HitZone.Body };
        Assert.True(WireCheck.IsValidHit(ok));
        var burn = new HitEvent { From = 1, To = 2, Weapon = null, Damage = 0.4f, Zone = HitZone.Burn };
        Assert.True(WireCheck.IsValidHit(burn));
        Assert.False(WireCheck.IsValidHit(new HitEvent { Weapon = (WeaponId)50, Damage = 8 }));
        Assert.False(WireCheck.IsValidHit(new HitEvent { Weapon = WeaponId.K2, Damage = float.NaN }));
        Assert.False(WireCheck.IsValidHit(new HitEvent { Weapon = WeaponId.K2, Damage = -1 }));
        Assert.False(WireCheck.IsValidHit(new HitEvent { Weapon = WeaponId.K2, Damage = 1, Zone = (HitZone)7 }));
        Assert.False(WireCheck.IsValidHit(new HitEvent { Weapon = WeaponId.K2, Damage = 1, Effect = (EffectKind)9 }));
    }
}
