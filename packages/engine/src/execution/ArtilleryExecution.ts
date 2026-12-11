import { TileRef } from "@openfront/engine-api/game/GameMap";
import { Structures, UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  zInt,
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

// Artillery behaviour constants (ticks = 100ms).
const ARTILLERY_RANGE = 45;
const ARTILLERY_BLAST_RADIUS = 5;
const ARTILLERY_FIRE_INTERVAL_TICKS = 50; // every 5 seconds
const ARTILLERY_RANGE_SQUARED = ARTILLERY_RANGE * ARTILLERY_RANGE;
const ARTILLERY_BLAST_SQUARED =
  ARTILLERY_BLAST_RADIUS * ARTILLERY_BLAST_RADIUS;

/**
 * ARSENAL Artillery: a structure that, every 3 seconds, deterministically
 * fires a ground blast (radius 5). Targeting priority: (1) non-friendly
 * structure within 45 tiles, (2) non-friendly territory tile, (3) if no enemy
 * is in range, the nearest neutral land tile — which is conquered (the blast
 * circle is captured for the cannon's owner). Pure ground fire — nothing is
 * launched, so no SAM can shoot it down.
 */
export class ArtilleryExecution implements Execution {
  private mg: Game;
  private active = true;
  private nextFireTick = 0;

  constructor(
    private player: Player,
    private tile: TileRef | null,
    private artillery: Unit | null = null,
  ) {
    if (artillery !== null) {
      this.tile = artillery.tile();
    }
  }

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.mg === null || this.player === null) {
      throw new Error("Not initialized");
    }
    if (this.artillery === null) {
      if (this.tile === null) {
        throw new Error("tile is null");
      }
      const spawnTile = this.player.canBuild(UnitType.Artillery, this.tile);
      if (spawnTile === false) {
        console.warn("cannot build Artillery");
        this.active = false;
        return;
      }
      this.artillery = this.player.buildUnit(UnitType.Artillery, spawnTile, {});
    }
    if (this.artillery.isUnderConstruction()) {
      return;
    }
    if (!this.artillery.isActive()) {
      this.active = false;
      return;
    }
    if (this.player !== this.artillery.owner()) {
      this.player = this.artillery.owner();
    }

    if (ticks < this.nextFireTick) {
      return;
    }
    this.nextFireTick = ticks + ARTILLERY_FIRE_INTERVAL_TICKS;
    this.fire();
  }

  private fire(): void {
    const artillery = this.artillery!;
    const barrel = artillery.tile();

    // Priority 1: first non-friendly structure inside range wins.
    //
    // An enemy is any unit whose owner is not us and not friendly (allied or
    // on our team). Treating AFK players as friendly (the `true` arg) let the
    // gun ignore neighbours, so use the plain check.
    let targetTile = this.findEnemyStructureInRange(barrel);

    // Priority 2: if no enemy structure is in range, fall back to any enemy-
    // owned territory tile in range (prefer the frontier, then any interior
    // tile), so the gun still fires at a neighbour who has no buildings.
    if (targetTile === null) {
      targetTile = this.findEnemyTerritoryInRange(barrel);
    }

    // Priority 3: if no enemy is in range at all, shell the nearest neutral
    // (unowned) land tile and conquer the blast circle for the cannon's owner
    // — so the gun is visibly working and quietly expands the player's borders.
    let neutralBlast = false;
    if (targetTile === null) {
      targetTile = this.findNeutralLandInRange(barrel);
      neutralBlast = targetTile !== null;
    }

    if (targetTile === null) {
      return;
    }

    // Surface the strike as FX at the blast centre (drained each tick by the
    // renderer and drawn as a pulse ring).
    this.mg.queueArtilleryImpact(targetTile);

    if (neutralBlast) {
      // Conquest shot: capture the radius-5 circle around the neutral target.
      this.applyConquest(targetTile);
    } else {
      // Un-interceptable ground blast: destroy enemy structures and neutralize
      // enemy land inside the blast radius.
      this.applyBlast(targetTile);
    }
  }

  /** First enemy-owned structure within range, or null. */
  private findEnemyStructureInRange(barrel: TileRef): TileRef | null {
    for (const unit of this.mg.units()) {
      if (unit.owner() === this.player) continue;
      if (this.player.isFriendly(unit.owner())) continue;
      if (
        this.mg.euclideanDistSquared(barrel, unit.tile()) <=
        ARTILLERY_RANGE_SQUARED
      ) {
        return unit.tile();
      }
    }
    return null;
  }

  /**
   * Fall back to enemy-owned territory when no enemy structure is in range:
   * first the enemy frontier (border tiles), then any enemy tile.
   */
  private findEnemyTerritoryInRange(barrel: TileRef): TileRef | null {
    return (
      this.findEnemyTileInRange(barrel, true) ??
      this.findEnemyTileInRange(barrel, false)
    );
  }

  /** First enemy-owned tile within range, optionally restricted to the frontier. */
  private findEnemyTileInRange(
    barrel: TileRef,
    bordersOnly: boolean,
  ): TileRef | null {
    for (const player of this.mg.players()) {
      if (player === this.player || this.player.isFriendly(player)) continue;
      const tiles = bordersOnly ? player.borderTiles() : player.tiles();
      for (const tile of tiles) {
        if (
          this.mg.euclideanDistSquared(barrel, tile) <=
          ARTILLERY_RANGE_SQUARED
        ) {
          return tile;
        }
      }
    }
    return null;
  }

  /**
   * Nearest unowned land tile within range, or null. Falls back to this when
   * no enemy structure or territory is in range, so the gun always has
   * something to fire at.
   */
  private findNeutralLandInRange(barrel: TileRef): TileRef | null {
    let best: TileRef | null = null;
    let bestD2 = Infinity;
    this.mg.forEachTile((tile) => {
      if (!this.mg.isLand(tile)) return;
      if (this.mg.isImpassable(tile)) return;
      if (this.mg.hasOwner(tile)) return;
      const d2 = this.mg.euclideanDistSquared(barrel, tile);
      if (d2 > ARTILLERY_RANGE_SQUARED) return;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = tile;
      }
    });
    return best;
  }

  /**
   * Conquer every land tile in the radius-5 blast circle around `center` for
   * the cannon's owner. Skips water/impassable (GameImpl.conquer throws on
   * them) and tiles owned by a friendly player.
   */
  private applyConquest(center: TileRef): void {
    this.mg.forEachTile((tile) => {
      if (
        this.mg.euclideanDistSquared(center, tile) >
        ARTILLERY_BLAST_SQUARED
      ) {
        return;
      }
      if (!this.mg.isLand(tile) || this.mg.isImpassable(tile)) {
        return;
      }
      if (this.tileOwnerIsFriendly(tile)) {
        return;
      }
      this.player.conquer(tile);
    });
  }

  /** Whether the tile's owner is a player friendly to `this.player`. */
  private tileOwnerIsFriendly(tile: TileRef): boolean {
    if (!this.mg.hasOwner(tile)) {
      return false;
    }
    const id = this.mg.ownerID(tile);
    if (id === this.player.smallID()) {
      return false;
    }
    for (const p of this.mg.players()) {
      if (p.smallID() === id) {
        return this.player.isFriendly(p);
      }
    }
    return false;
  }

  /**
   * Whatever is enemy-owned inside the blast radius around `center` is either
   * destroyed (structures) or neutralized (land tiles relinquished).
   */
  private applyBlast(center: TileRef): void {
    // Destroy enemy structures inside the blast radius. Remember the tiles they
    // stand on so we never relinquish underneath them (losing the owner would
    // delete the structure entirely).
    const structureTiles = new Set<TileRef>();
    for (const unit of this.mg.units()) {
      if (unit.owner() === this.player) continue;
      if (this.player.isFriendly(unit.owner())) continue;
      if (
        this.mg.euclideanDistSquared(center, unit.tile()) >
        ARTILLERY_BLAST_SQUARED
      ) {
        continue;
      }
      if (Structures.has(unit.type())) {
        // A multi-level structure is downgraded by one level instead of being
        // destroyed outright; a level-1 (or levelless) structure is destroyed.
        // Each unit appears once in units(), so a structure can't take damage
        // twice within a single volley.
        structureTiles.add(unit.tile());
        if (unit.level() > 1) {
          unit.decreaseLevel(this.player);
        } else {
          unit.delete(true, this.player);
        }
      }
    }

    // Neutralize remaining enemy-owned land inside the blast radius. Collect
    // first: relinquish mutates the very tile set we iterate over. Each tile
    // is relinquished through its owning player (the Game-level API is not
    // exposed to executions).
    const toRelinquish: { player: Player; tile: TileRef }[] = [];
    for (const player of this.mg.players()) {
      if (player === this.player || this.player.isFriendly(player)) continue;
      for (const tile of player.tiles()) {
        if (
          this.mg.euclideanDistSquared(center, tile) <=
          ARTILLERY_BLAST_SQUARED
        ) {
          // Never relinquish a tile under a structure: removing the owner
          // auto-deletes the structure entirely.
          if (structureTiles.has(tile)) continue;
          toRelinquish.push({ player, tile });
        }
      }
    }
    for (const { player, tile } of toRelinquish) {
      player.relinquish(tile);
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return ArtilleryExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      tile: this.tile,
      artillery: w.unitOrNull(this.artillery),
      nextFireTick: this.nextFireTick,
    });
  }

  restoreSnapshot(s: ArtilleryState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.tile = s.tile;
    this.artillery = r.unitOrNull(s.artillery);
    this.nextFireTick = s.nextFireTick;
  }
}

const ArtilleryStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  tile: zTile().nullable(),
  artillery: zRef().nullable(),
  nextFireTick: zInt(),
});
type ArtilleryState = z.infer<typeof ArtilleryStateSchema>;

export const ArtilleryExecutionSnapshot = execSnapshotType({
  name: "Artillery",
  version: 1,
  schema: ArtilleryStateSchema,
  cls: () => ArtilleryExecution,
});
