import { zPlayerRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/**
 * ARSENAL Reinforcement: spends gold for an instant +20% of max troops,
 * capped so the player never exceeds maxTroops, then starts the cooldown.
 *
 * All validation lives here (not in the client): the unlock is solo/human
 * only, and the player must have spawned, be alive, afford the gold and be
 * off cooldown. A rejected call is a no-op.
 */
export class ReinforcementExecution implements Execution {
  private active = true;
  private mg: Game;

  constructor(private player: Player) {}

  init(mg: Game): void {
    this.mg = mg;
    const config = mg.config();

    if (!config.arsenalUnlocked("reinforcement", this.player)) {
      console.warn(
        `SECURITY: reinforcement not unlocked for ${this.player.displayName()}`,
      );
      this.active = false;
      return;
    }
    if (!this.player.isAlive() || !this.player.hasSpawned()) {
      this.active = false;
      return;
    }
    if (mg.ticks() < this.player.reinforcementReadyAtTick()) {
      console.warn(
        `SECURITY: reinforcement on cooldown for ${this.player.displayName()}`,
      );
      this.active = false;
      return;
    }

    const cost = config.reinforcementGoldCost();
    if (this.player.gold() < cost) {
      this.active = false;
      return;
    }
    this.player.removeGold(cost);

    const grant = config.reinforcementTroopsToGrant(this.player);
    if (grant > 0) {
      this.player.addTroops(grant);
    }
    this.player.setReinforcementReadyAtTick(
      mg.ticks() + config.reinforcementCooldownTicks(),
    );
    this.active = false;
  }

  tick(): void {}

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return ReinforcementExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
    });
  }

  restoreSnapshot(s: ReinforcementState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
  }
}

const ReinforcementStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
});
type ReinforcementState = z.infer<typeof ReinforcementStateSchema>;

export const ReinforcementExecutionSnapshot = execSnapshotType({
  name: "Reinforcement",
  version: 1,
  schema: ReinforcementStateSchema,
  cls: () => ReinforcementExecution,
});
