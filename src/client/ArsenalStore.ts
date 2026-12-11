import {
  ARSENAL_TECHS,
  type ArsenalConfig,
  type ArsenalTech,
} from "@openfront/engine-api/Schemas";

// Local, never-synced ARSENAL meta-progression. Stars and unlocks live in
// localStorage only: they are a solo-player reward track, not an account
// currency, so nothing here ever leaves the browser.
const STORAGE_KEY = "openfront.arsenal.v1";
const CHANGE_EVENT = "arsenal-changed";
// Keep the dedupe list bounded: a gameID older than this many matches can no
// longer be re-awarded, which is fine (the end screen is long gone).
const MAX_AWARDED_GAMES = 200;

export const ARSENAL_PRICES: Record<ArsenalTech, number> = {
  megaNuke: 20_000,
  cluster: 40_000,
  reinforcement: 40_000,
  artillery: 50_000,
  airStrike: 200_000,
  railgun: 500_000,
};

export interface ArsenalState {
  version: 1;
  stars: number;
  unlocked: Record<ArsenalTech, boolean>;
  /** gameIDs already paid out, newest last. */
  awardedGames: string[];
}

export interface MatchAward {
  gameID: string;
  seconds: number;
  /** 0..1 of the map (or of the team's share); null when the player is dead. */
  landShare: number | null;
  /** 1-based finishing place; null when the player never spawned. */
  rank: number | null;
  difficulty: string;
}

const DIFFICULTY_STARS: Record<string, number> = {
  Easy: 100,
  Medium: 250,
  Hard: 500,
  Impossible: 1000,
};

const emptyState = (): ArsenalState => ({
  version: 1,
  stars: 0,
  unlocked: {
    megaNuke: false,
    cluster: false,
    reinforcement: false,
    artillery: false,
    airStrike: false,
    railgun: false,
  },
  awardedGames: [],
});

let cache: ArsenalState | null = null;

function readRaw(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Private mode / disabled storage: run with an in-memory state for this
    // page instead of crashing the menu.
    return null;
  }
}

function writeRaw(state: ArsenalState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // A failed write must not break the UI; the in-memory cache stays valid.
  }
}

/** Coerces anything read back from storage into a well-formed state. */
function sanitize(raw: unknown): ArsenalState {
  if (raw === null || typeof raw !== "object") return emptyState();
  const r = raw as Partial<ArsenalState>;
  const unlocked = emptyState().unlocked;
  if (r.unlocked !== null && typeof r.unlocked === "object") {
    for (const tech of ARSENAL_TECHS) {
      unlocked[tech] = (r.unlocked as Record<string, unknown>)[tech] === true;
    }
  }
  const stars =
    typeof r.stars === "number" && Number.isFinite(r.stars)
      ? Math.max(0, Math.floor(r.stars))
      : 0;
  const awardedGames = Array.isArray(r.awardedGames)
    ? r.awardedGames.filter((g): g is string => typeof g === "string")
    : [];
  return {
    version: 1,
    stars,
    unlocked,
    awardedGames: awardedGames.slice(-MAX_AWARDED_GAMES),
  };
}

export function getState(): ArsenalState {
  if (cache !== null) return cache;
  const raw = readRaw();
  if (raw === null) {
    cache = emptyState();
    return cache;
  }
  try {
    cache = sanitize(JSON.parse(raw));
  } catch {
    cache = emptyState();
  }
  return cache;
}

function save(next: ArsenalState): void {
  cache = next;
  writeRaw(next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<ArsenalState>(CHANGE_EVENT, { detail: next }),
    );
  }
}

export function getStars(): number {
  return getState().stars;
}

export function isUnlocked(tech: ArsenalTech): boolean {
  return getState().unlocked[tech];
}

/** Spends stars and permanently unlocks `tech`. False when unaffordable. */
export function unlock(tech: ArsenalTech): boolean {
  const state = getState();
  if (state.unlocked[tech]) return true;
  const price = ARSENAL_PRICES[tech];
  if (state.stars < price) return false;
  save({
    ...state,
    stars: state.stars - price,
    unlocked: { ...state.unlocked, [tech]: true },
  });
  return true;
}

export function hasAwarded(gameID: string): boolean {
  return getState().awardedGames.includes(gameID);
}

/**
 * Credits the stars earned by a finished match. Returns the amount added
 * (0 when the match was already paid, too short, or unranked).
 *
 * Formula: territory share up to 6000, time at 10 stars/minute up to 3000,
 * a flat difficulty bonus, and 1000 for first place. A loss still earns the
 * time + difficulty portion, so every real match progresses the track.
 */
export function awardMatch(award: MatchAward): number {
  // An unspawned player has neither a rank nor land: this is a game that
  // ended before they joined the map (or a spectator), not a real result.
  if (award.rank === null && award.landShare === null) return 0;
  if (award.seconds < 30) return 0;

  const state = getState();
  if (state.awardedGames.includes(award.gameID)) return 0;

  const landStars = Math.round((award.landShare ?? 0) * 6000);
  const timeStars = Math.min(3000, Math.floor(award.seconds / 6));
  const difficultyStars = DIFFICULTY_STARS[award.difficulty] ?? 0;
  const winBonus = award.rank === 1 ? 1000 : 0;
  const total = landStars + timeStars + difficultyStars + winBonus;
  if (total <= 0) return 0;

  save({
    ...state,
    stars: state.stars + total,
    awardedGames: [...state.awardedGames, award.gameID].slice(
      -MAX_AWARDED_GAMES,
    ),
  });
  return total;
}

/**
 * The unlocks to hand the engine for a solo match, or undefined when nothing
 * is unlocked (keeps the config byte-identical to a stock game).
 */
export function arsenalForMatch(): ArsenalConfig | undefined {
  const u = getState().unlocked;
  if (
    !u.megaNuke &&
    !u.cluster &&
    !u.reinforcement &&
    !u.artillery &&
    !u.airStrike &&
    !u.railgun
  ) {
    return undefined;
  }
  return {
    megaNuke: u.megaNuke,
    cluster: u.cluster,
    reinforcement: u.reinforcement,
    artillery: u.artillery,
    airStrike: u.airStrike,
    railgun: u.railgun,
  };
}

/** Subscribes to changes from any component; returns an unsubscribe function. */
export function onArsenalChanged(
  listener: (state: ArsenalState) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<ArsenalState>).detail;
    listener(detail ?? getState());
  };
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

/** Test/debug helper: wipes the local track and its cache. */
export function resetArsenal(): void {
  cache = emptyState();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage failures, same as writeRaw.
    }
  }
  save(emptyState());
}
