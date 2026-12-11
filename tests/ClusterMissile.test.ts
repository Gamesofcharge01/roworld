import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { MirvExecution } from "@openfront/engine/execution/MIRVExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";

// The Cluster Missile is an ARSENAL unit: a smaller, cheaper carrier that
// splits into exactly 5 warheads scattered in a tight circle (radius 70)
// around the clicked tile, unlike the MIRV which carpets a huge territory.
const CLUSTER_SCATTER_RADIUS = 70;

let game: Game;
let player1: Player;
let player2: Player;

describe("Cluster Missile", () => {
  beforeEach(async () => {
    game = await setup(
      "big_plains",
      { instantBuild: true, arsenal: { megaNuke: true, cluster: true, reinforcement: true, artillery: false, airStrike: false, railgun: false } },
      [
        new PlayerInfo("player1", PlayerType.Human, "c1", "p1"),
        new PlayerInfo("player2", PlayerType.Human, "c2", "p2"),
      ],
    );

    player1 = game.player("p1");
    player2 = game.player("p2");

    // player1 holds a corner where its missile silo goes.
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        player1.conquer(game.ref(x, y));
      }
    }

    // player2 holds a solid block around the strike target so every warhead
    // has a valid owned landing tile.
    for (let x = 60; x < 200; x++) {
      for (let y = 60; y < 200; y++) {
        const t = game.ref(x, y);
        if (!game.isImpassable(t) && game.isLand(t)) {
          player2.conquer(t);
        }
      }
    }

    player1.addGold(1_000_000_000n);
    player2.addGold(1_000_000_000n);

    player1.buildUnit(UnitType.MissileSilo, game.ref(0, 0), {});
  });

  test("splits into exactly 5 warheads within 70 tiles of the click", () => {
    const dst = game.ref(120, 120);
    game.addExecution(
      new MirvExecution(player1, dst, {
        carrierType: UnitType.ClusterMissile,
      }),
    );

    const targets = new Set<number>();
    for (let i = 0; i < 600 && targets.size < 5; i++) {
      game.executeNextTick();
      for (const w of player1.units(UnitType.MIRVWarhead)) {
        targets.add(w.targetTile()!);
      }
    }

    // Exactly 5 distinct warhead targets spawn, and none exceeds the 70-tile
    // scatter radius around the clicked tile.
    expect(targets.size).toBe(5);

    const cx = game.x(dst);
    const cy = game.y(dst);
    for (const t of targets) {
      const d = Math.hypot(game.x(t) - cx, game.y(t) - cy);
      expect(d).toBeLessThanOrEqual(CLUSTER_SCATTER_RADIUS);
    }
  });

  test("a regular MIRV still carpets a wide area (not capped at 5)", () => {
    const dst = game.ref(120, 120);
    game.addExecution(new MirvExecution(player1, dst));

    const targets = new Set<number>();
    for (let i = 0; i < 1500 && targets.size < 20; i++) {
      game.executeNextTick();
      for (const w of player1.units(UnitType.MIRVWarhead)) {
        targets.add(w.targetTile()!);
      }
    }

    // The standard MIRV splits into many more than 5 warheads and spreads them
    // far beyond the cluster's tight 70-tile circle.
    expect(targets.size).toBeGreaterThan(5);
    let sawFar = false;
    const cx = game.x(dst);
    const cy = game.y(dst);
    for (const t of targets) {
      const d = Math.hypot(game.x(t) - cx, game.y(t) - cy);
      if (d > CLUSTER_SCATTER_RADIUS) {
        sawFar = true;
      }
    }
    expect(sawFar).toBe(true);
  });
});
