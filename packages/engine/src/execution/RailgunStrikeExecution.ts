import { TileRef } from "@openfront/engine-api/game/GameMap";
import { Structures, UnitType } from "@openfront/engine-api/game/GameTypes";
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

// Railgun Strike behaviour constants (ticks = 100ms).
const RAILGUN_COOLDOWN_TICKS = 150; // 15 seconds between strikes
const RAILGUN_BLAST_RADIUS = 3;
const RAILGUN_BLAST_SQUARED =
  RAILGUN_BLAST_RADIUS * RAILGUN_BLAST_RADIUS;

/**
 * ARSENAL Railgun Strike: a precision strike fired from an owned Railgun that
 * hits any non-friendly point on the map instantly (no range limit, no flight
 * time). It is not interceptable by SAMs (SAMLauncherExecution only targets
 * bomb types). On impact in a radius-3 blast it lowers enemy structures by one
 * level (or destroys level-1 ones), neutralizes enemy territory, and surfaces
 * an artillery impact FX at the target.
 */
export class RailgunStrikeExecution implements Execution {
  private active = true;
  private mg: Game;
  private strike: Unit | null = null;

  constructor(private player: Player, private dst: TileRef) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.mg === null || this.player === null) {
      throw new Error("Not initialized");
    }
    if (this.strike === null) {
      const spawn = this.player.canBuild(UnitType.RailgunStrike, this.dst);
      if (spawn === false) {
        console.warn("cannot build Railgun Strike");
        this.active = false;
        return;
      }
      this.strike = this.player.buildUnit(
        UnitType.RailgunStrike,
        spawn,
        { targetTile: this.dst, trajectory: [this.dst] },
      );
      // The strike definitely launched: start the 15-second cooldown.
      this.player.setRailgunReadyAtTick(
        this.mg.ticks() + RAILGUN_COOLDOWN_TICKS,
      );
      this.detonate();
      return;
    }

    if (!this.strike.isActive()) {
      this.active = false;
      return;
    }
  }

  /** Precision strike: lower enemy structures, neutralize enemy land. */
  private detonate(): void {
    const mg = this.mg;
    const center = this.dst;

    // Enemy structures inside the blast: level 1 is destroyed, higher levels
    // are knocked down one level. Remember the tiles they stand on so we never
    // relinquish underneath them (losing the owner would delete the structure).
    const structureTiles = new Set<TileRef>();
    for (const unit of mg.units()) {
      if (unit.owner() === this.player) continue;
      if (this.player.isFriendly(unit.owner())) continue;
      if (
        mg.euclideanDistSquared(center, unit.tile()) >
        RAILGUN_BLAST_SQUARED
      ) {
        continue;
      }
      if (Structures.has(unit.type())) {
        structureTiles.add(unit.tile());
        if (unit.level() > 1) {
          unit.decreaseLevel(this.player);
        } else {
          unit.delete(true, this.player);
        }
      }
    }

    // Neutralize enemy-owned land inside the blast radius. Collect first:
    // relinquish mutates the very tile set we iterate over.
    for (const player of mg.players()) {
      if (player === this.player || this.player.isFriendly(player)) continue;
      const toRelinquish: TileRef[] = [];
      for (const tile of player.tiles()) {
        if (mg.euclideanDistSquared(center, tile) <= RAILGUN_BLAST_SQUARED) {
          // Never relinquish a tile under a structure: removing the owner
          // auto-deletes the structure entirely.
          if (structureTiles.has(tile)) continue;
          toRelinquish.push(tile);
        }
      }
      for (const tile of toRelinquish) {
        player.relinquish(tile);
      }
    }

    // Surface the impact as FX at the blast centre (drained each tick by the
    // renderer and drawn as a pulse ring).
    mg.queueArtilleryImpact(center);

    this.active = false;
    if (this.strike !== null && this.strike.isActive()) {
      this.strike.setReachedTarget();
      this.strike.delete(false);
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return RailgunStrikeExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      dst: this.dst,
      strike: w.unitOrNull(this.strike),
    });
  }

  restoreSnapshot(s: RailgunStrikeState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.dst = s.dst;
    this.strike = r.unitOrNull(s.strike);
  }
}

const RailgunStrikeStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  dst: zTile(),
  strike: zRef().nullable(),
});
type RailgunStrikeState = z.infer<typeof RailgunStrikeStateSchema>;

export const RailgunStrikeExecutionSnapshot = execSnapshotType({
  name: "RailgunStrike",
  version: 1,
  schema: RailgunStrikeStateSchema,
  cls: () => RailgunStrikeExecution,
});
