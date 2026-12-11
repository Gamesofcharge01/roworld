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
 * ARSENAL Airfield: a passive structure that unlocks the Air Strike. It has
 * no behaviour of its own — the execution exists to keep the structure
 * managed (built on first tick, snapshot-safe) and to stay active for as
 * long as the airfield is alive.
 */
export class AirfieldExecution implements Execution {
  private mg: Game;
  private active = true;

  constructor(
    private player: Player,
    private tile: TileRef | null,
    private airfield: Unit | null = null,
  ) {
    if (airfield !== null) {
      this.tile = airfield.tile();
    }
  }

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.mg === null || this.player === null) {
      throw new Error("Not initialized");
    }
    if (this.airfield === null) {
      if (this.tile === null) {
        throw new Error("tile is null");
      }
      const spawnTile = this.player.canBuild(UnitType.Airfield, this.tile);
      if (spawnTile === false) {
        console.warn("cannot build Airfield");
        this.active = false;
        return;
      }
      this.airfield = this.player.buildUnit(UnitType.Airfield, spawnTile, {});
    }
    if (this.airfield.isUnderConstruction()) {
      return;
    }
    if (!this.airfield.isActive()) {
      this.active = false;
      return;
    }
    if (this.player !== this.airfield.owner()) {
      this.player = this.airfield.owner();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return AirfieldExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      tile: this.tile,
      airfield: w.unitOrNull(this.airfield),
    });
  }

  restoreSnapshot(s: AirfieldState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.tile = s.tile;
    this.airfield = r.unitOrNull(s.airfield);
  }
}

const AirfieldStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  tile: zTile().nullable(),
  airfield: zRef().nullable(),
});
type AirfieldState = z.infer<typeof AirfieldStateSchema>;

export const AirfieldExecutionSnapshot = execSnapshotType({
  name: "Airfield",
  version: 1,
  schema: AirfieldStateSchema,
  cls: () => AirfieldExecution,
});
