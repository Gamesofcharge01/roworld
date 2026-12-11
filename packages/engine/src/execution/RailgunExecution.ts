import { TileRef } from "@openfront/engine-api/game/GameMap";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  zPlayerRef,
  zRef,
  zTile,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/**
 * ARSENAL Railgun: a passive structure that unlocks the Railgun Strike. It
 * has no behaviour of its own — the execution exists to keep the structure
 * managed (built on first tick, snapshot-safe) and to stay active for as
 * long as the railgun is alive.
 */
export class RailgunExecution implements Execution {
  private mg: Game;
  private active = true;

  constructor(
    private player: Player,
    private tile: TileRef | null,
    private railgun: Unit | null = null,
  ) {
    if (railgun !== null) {
      this.tile = railgun.tile();
    }
  }

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.mg === null || this.player === null) {
      throw new Error("Not initialized");
    }
    if (this.railgun === null) {
      if (this.tile === null) {
        throw new Error("tile is null");
      }
      const spawnTile = this.player.canBuild(UnitType.Railgun, this.tile);
      if (spawnTile === false) {
        console.warn("cannot build Railgun");
        this.active = false;
        return;
      }
      this.railgun = this.player.buildUnit(UnitType.Railgun, spawnTile, {});
    }
    if (this.railgun.isUnderConstruction()) {
      return;
    }
    if (!this.railgun.isActive()) {
      this.active = false;
      return;
    }
    if (this.player !== this.railgun.owner()) {
      this.player = this.railgun.owner();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return RailgunExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      tile: this.tile,
      railgun: w.unitOrNull(this.railgun),
    });
  }

  restoreSnapshot(s: RailgunState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.tile = s.tile;
    this.railgun = r.unitOrNull(s.railgun);
  }
}

const RailgunStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  tile: zTile().nullable(),
  railgun: zRef().nullable(),
});
type RailgunState = z.infer<typeof RailgunStateSchema>;

export const RailgunExecutionSnapshot = execSnapshotType({
  name: "Railgun",
  version: 1,
  schema: RailgunStateSchema,
  cls: () => RailgunExecution,
});
