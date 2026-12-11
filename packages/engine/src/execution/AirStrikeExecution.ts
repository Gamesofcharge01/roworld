import { TileRef } from "@openfront/engine-api/game/GameMap";
import { Structures, UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  zInt,
  zNum,
  zPlayerRef,
  zRef,
  zTile,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player, Unit } from "../game/Game";
import { UnitTypeSchema } from "../snapshot/CommonSchemas";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

// Air Strike behaviour constants (ticks = 100ms).
const AIRSTRIKE_SPEED = 14; // tiles per tick
const AIRSTRIKE_COOLDOWN_TICKS = 50; // 5 seconds between strikes
const AIRSTRIKE_BLAST_RADIUS = 10;
const AIRSTRIKE_BLAST_SQUARED =
  AIRSTRIKE_BLAST_RADIUS * AIRSTRIKE_BLAST_RADIUS;

/**
 * ARSENAL Air Strike: an airstrike launched from an owned Airfield that flies
 * in a straight line toward its target at a fixed speed. It is not
 * interceptable by SAMs (SAMLauncherExecution only targets bomb types), and on
 * arrival it delivers a carpet bomb (radius 10): enemy structures are
 * destroyed, enemy territory inside the blast is neutralized, and affected
 * enemy players lose troops.
 */
export class AirStrikeExecution implements Execution {
  private active = true;
  private mg: Game;
  private strike: Unit | null = null;
  private path: TileRef[] = [];
  private pathIndex = 0;

  constructor(
    private player: Player,
    private dst: TileRef,
    private src?: TileRef | null,
    private speed: number = AIRSTRIKE_SPEED,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    if (this.src !== undefined && this.src !== null) {
      this.path = this.buildLine(this.src, this.dst);
    }
  }

  tick(ticks: number): void {
    if (this.mg === null || this.player === null) {
      throw new Error("Not initialized");
    }
    if (this.strike === null) {
      const spawn = this.player.canBuild(UnitType.AirStrike, this.dst);
      if (spawn === false) {
        console.warn("cannot build Air Strike");
        this.active = false;
        return;
      }
      this.src ??= spawn;
      this.path = this.buildLine(this.src, this.dst);
      this.strike = this.player.buildUnit(UnitType.AirStrike, this.src, {
        targetTile: this.dst,
        trajectory: this.path,
      });
      // The strike definitely launched: start the 5-second spam cooldown.
      this.player.setAirStrikeReadyAtTick(
        this.mg.ticks() + AIRSTRIKE_COOLDOWN_TICKS,
      );
      this.pathIndex = 0;
      return;
    }

    if (!this.strike.isActive()) {
      this.active = false;
      return;
    }
    if (this.player !== this.strike.owner()) {
      this.player = this.strike.owner();
    }

    this.pathIndex += this.speed;
    if (this.pathIndex >= this.path.length - 1) {
      // Reached the target: land on it and deliver the carpet bomb.
      this.strike.move(this.path[this.path.length - 1]);
      this.detonate();
      return;
    }
    this.strike.move(this.path[this.pathIndex]);
  }

  /** Vertical line (Bresenham) from `src` to `dst`, one tile per step. */
  private buildLine(src: TileRef, dst: TileRef): TileRef[] {
    const mg = this.mg;
    const x0 = mg.x(src);
    const y0 = mg.y(src);
    const x1 = mg.x(dst);
    const y1 = mg.y(dst);
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0;
    let y = y0;
    const path: TileRef[] = [src];
    while (!(x === x1 && y === y1)) {
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
      path.push(mg.ref(x, y));
    }
    return path;
  }

  /** Carpet bomb: destroy enemy structures, neutralize enemy land, remove troops. */
  private detonate(): void {
    const mg = this.mg;
    const center = this.dst;

    // Destroy enemy structures inside the blast radius.
    for (const unit of mg.units()) {
      if (unit.owner() === this.player) continue;
      if (this.player.isFriendly(unit.owner())) continue;
      if (
        mg.euclideanDistSquared(center, unit.tile()) >
        AIRSTRIKE_BLAST_SQUARED
      ) {
        continue;
      }
      if (Structures.has(unit.type())) {
        unit.delete(true, this.player);
      }
    }

    // Neutralize remaining enemy-owned land inside the blast radius. Collect
    // first: relinquish mutates the very tile set we iterate over.
    const affected = new Map<Player, number>();
    for (const player of mg.players()) {
      if (player === this.player || this.player.isFriendly(player)) continue;
      const toRelinquish: TileRef[] = [];
      for (const tile of player.tiles()) {
        if (mg.euclideanDistSquared(center, tile) <= AIRSTRIKE_BLAST_SQUARED) {
          toRelinquish.push(tile);
        }
      }
      for (const tile of toRelinquish) {
        player.relinquish(tile);
      }
      if (toRelinquish.length > 0) {
        affected.set(player, toRelinquish.length);
      }
    }

    // Affected enemy players lose troops, scaled by how much of their
    // territory the bomb covered.
    for (const [player, numTiles] of affected) {
      const total = player.numTilesOwned() + numTiles;
      const fraction = Math.min(0.8, numTiles / Math.max(1, total));
      player.removeTroops(Math.floor(player.troops() * fraction));
    }

    // Surface the explosion as FX at the blast centre (drained each tick by
    // the renderer and drawn as a pulse ring).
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
    return AirStrikeExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      dst: this.dst,
      src: this.src,
      speed: this.speed,
      pathIndex: this.pathIndex,
      strike: w.unitOrNull(this.strike),
    });
  }

  restoreSnapshot(s: AirStrikeState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) {
      this.mg = r.game;
      if (s.src !== null && s.src !== undefined) {
        this.path = this.buildLine(s.src, s.dst);
      }
    }
    this.player = r.player(s.player);
    this.dst = s.dst;
    this.src = s.src;
    this.speed = s.speed;
    this.pathIndex = s.pathIndex;
    this.strike = r.unitOrNull(s.strike);
  }
}

const AirStrikeStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  dst: zTile(),
  src: zTile().nullable().optional(),
  speed: zNum(),
  pathIndex: zInt(),
  strike: zRef().nullable(),
});
type AirStrikeState = z.infer<typeof AirStrikeStateSchema>;

export const AirStrikeExecutionSnapshot = execSnapshotType({
  name: "AirStrike",
  version: 1,
  schema: AirStrikeStateSchema,
  cls: () => AirStrikeExecution,
});
