import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { ConstructionExecution } from "@openfront/engine/execution/ConstructionExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";

const CLUSTER_COST = 1_500_000n;

describe("Cluster Missile price + launch via ConstructionExecution", () => {
  let game: Game;
  let p1: Player;
  let p2: Player;

  beforeEach(async () => {
    game = await setup(
      "big_plains",
      {
        instantBuild: true,
        arsenal: { megaNuke: true, cluster: true, reinforcement: true, artillery: false, airStrike: false, railgun: false },
      },
      [
        new PlayerInfo("p1", PlayerType.Human, "c1", "p1"),
        new PlayerInfo("p2", PlayerType.Human, "c2", "p2"),
      ],
    );
    p1 = game.player("p1");
    p2 = game.player("p2");

    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        p1.conquer(game.ref(x, y));
      }
    }
    for (let x = 60; x < 200; x++) {
      for (let y = 60; y < 200; y++) {
        const t = game.ref(x, y);
        if (!game.isImpassable(t) && game.isLand(t)) {
          p2.conquer(t);
        }
      }
    }
    p1.addGold(1_000_000_000n);
    p2.addGold(1_000_000_000n);
    p1.buildUnit(UnitType.MissileSilo, game.ref(0, 0), {});
  });

  test("player's buildableUnits reports the correct ClusterMissile cost", () => {
    const buildables = p1.buildableUnits(game.ref(120, 120));
    const cluster = buildables.find((b) => b.type === UnitType.ClusterMissile);
    expect(cluster).toBeDefined();
    expect(cluster!.cost).toBe(CLUSTER_COST);
  });

  test("launching through ConstructionExecution yields the 5-warhead cluster, not a MIRV", () => {
    const dst = game.ref(120, 120);
    const goldBefore = p1.gold();
    game.addExecution(
      new ConstructionExecution(p1, UnitType.ClusterMissile, dst),
    );

    const targets = new Set<number>();
    for (let i = 0; i < 600 && targets.size < 5; i++) {
      game.executeNextTick();
      for (const w of p1.units(UnitType.MIRVWarhead)) {
        targets.add(w.targetTile()!);
      }
    }

    expect(targets.size).toBe(5);
    const cx = game.x(dst);
    const cy = game.y(dst);
    for (const t of targets) {
      expect(Math.hypot(game.x(t) - cx, game.y(t) - cy)).toBeLessThanOrEqual(
        70,
      );
    }

    // The correct price is deducted from the launcher.
    expect(goldBefore - p1.gold()).toBe(CLUSTER_COST);
  });
});
