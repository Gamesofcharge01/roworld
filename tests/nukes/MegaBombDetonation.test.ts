import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { ConstructionExecution } from "@openfront/engine/execution/ConstructionExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "../util/Setup";
import { TestConfig } from "../util/TestConfig";

class FastNukeTestConfig extends TestConfig {
  nukeSpeed(_: UnitType): number {
    return 50;
  }
}

describe("MegaBomb detonation", () => {
  let game: Game;
  let p1: Player;
  let p2: Player;

  beforeEach(async () => {
    game = await setup(
      "plains",
      {
        infiniteGold: true,
        instantBuild: true,
        arsenal: { megaNuke: true, cluster: true, reinforcement: true, artillery: false, airStrike: false, railgun: false },
      },
      [
        new PlayerInfo("p1", PlayerType.Human, null, "p1"),
        new PlayerInfo("p2", PlayerType.Human, null, "p2"),
      ],
      __dirname,
      FastNukeTestConfig,
    );
    p1 = game.player("p1");
    p2 = game.player("p2");

    p1.conquer(game.ref(0, 0));

    // player2 owns a block around the target so the nuke has a valid
    // non-teammate target to hit.
    for (let x = 10; x < 20; x++) {
      for (let y = 10; y < 20; y++) {
        p2.conquer(game.ref(x, y));
      }
    }

    game.addExecution(
      new ConstructionExecution(p1, UnitType.MissileSilo, game.ref(0, 0)),
    );
    game.executeNextTick();
    game.executeNextTick();
    expect(p1.units(UnitType.MissileSilo)).toHaveLength(1);
  });

  test("detonates without throwing when the bomb is retired", () => {
    const target = game.ref(15, 15);
    game.addExecution(
      new ConstructionExecution(p1, UnitType.MegaBomb, target),
    );

    // The bomb must actually spawn, fly and then detonate (which removes it).
    // Detonation deletes the bomb; historically the detonation sweep also
    // removed the bomb itself, so the follow-up delete crashed with
    // "cannot delete ... not active". If that crash were still present,
    // executeNextTick would throw and fail this test.
    let sawBomb = false;
    let detonated = false;
    for (let i = 0; i < 300 && !detonated; i++) {
      game.executeNextTick();
      const bombs = p1.units(UnitType.MegaBomb);
      if (bombs.length > 0) {
        sawBomb = true;
      } else if (sawBomb) {
        detonated = true;
      }
    }

    expect(sawBomb).toBe(true);
    expect(detonated).toBe(true);
  });
});
