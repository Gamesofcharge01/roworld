import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  BuildMenus,
  GameMode,
  GameType,
  Gold,
  PlayerBuildableUnitType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import { ClientID } from "@openfront/engine-api/Schemas";
import { Config } from "@openfront/engine-lib/configuration/Config";
import { renderNumber, renderTroops } from "@openfront/engine-lib/Format";
import { assetUrl } from "@openfront/shared/AssetUrls";
import {
  EventBus,
  type EventConstructor,
  type GameEvent,
} from "@openfront/shared/EventBus";
import { LitElement, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import { Controller } from "../../Controller";
import {
  AttackRatioEvent,
  highlightTypesForUnit,
  ToggleStructureEvent,
} from "../../InputHandler";
import { SendReinforceIntentEvent } from "../../Transport";
import { UIState } from "../../UIState";
import { USER_SETTINGS_CHANGED_EVENT, UserSettings } from "../../UserSettings";
import { getGamesPlayed, translateText } from "../../Utils";
import { GameView } from "../../view";
import { PlayerView } from "../../view/PlayerView";
import "../../components/OfIcon";
import type { OfIconName } from "../../components/OfIcon";
import { TICKS_PER_SECOND, ticksToSeconds } from "../GameTicks";
import { OnboardingLowTroopsEvent } from "../Onboarding";
import { TutorialHighlight, TutorialHighlightEvent } from "../Tutorial";
// Safari before 17 has no popovers; the gold gain pop falls back to sitting
// inside the gold box there.
const supportsPopover = "showPopover" in HTMLElement.prototype;

// Look. Sizes, colours, radii and spacing of each part live here, so a
// change of look is one edit. The templates below only hold structure.
// In portrait on phones the panel runs to the bottom of the screen, so it's
// padded clear of the rounded corners there.
const PANEL =
  "relative w-full px-2 py-1 text-sm side-bar:px-5 side-bar:pb-[9px] lg:p-2";
const CHIP = "flex h-6 items-center rounded-sm font-bold tabular-nums";
const BAR_TEXT_SHADOW = "drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]";
const TRACK = "rounded-sm border bg-black/40";
const TRACK_BORDER = {
  calm: "border-transparent",
  alert: "border-red-500",
} as const;
const TROOP_FILL = "bg-malibu-blue";
const TROOPS_OUT = "bg-sky-300";
const TROOPS_LINE = "gap-1 px-1.5";
const TROOPS = `text-xs font-bold text-white lg:text-base ${BAR_TEXT_SHADOW}`;
const MAX_TROOPS = "lg:w-14";
const RATE = `text-[11px] transition-colors duration-700 ${BAR_TEXT_SHADOW}`;
const RATE_TREND = {
  up: "text-green-400",
  down: "text-orange-400",
} as const;
const GOLD = "gap-1 px-1.5 text-xs text-cyber-yellow min-w-18.5 lg:px-2 lg:text-sm";
const GOLD_POPS =
  "bottom-full start-1 mb-2 lg:start-1.5 lg:mb-3 justify-items-start sm:max-lg:landscape:top-0.5 sm:max-lg:landscape:bottom-auto sm:max-lg:landscape:start-auto sm:max-lg:landscape:end-full sm:max-lg:landscape:mb-0 sm:max-lg:landscape:me-4 sm:max-lg:landscape:justify-items-end";
const GOLD_POP_LAYER =
  "fixed inset-auto m-0 p-0 border-0 bg-transparent overflow-visible pointer-events-none";
const GOLD_POP =
  "group col-start-1 row-start-1 origin-left sm:max-lg:landscape:origin-right whitespace-nowrap text-[15px] leading-4.5 font-extrabold tabular-nums text-green-400 text-shadow-hud-rim animate-gold-pop motion-reduce:animate-gold-pop-fade transition-transform duration-220 ease-out motion-reduce:transition-none data-[rank=1]:-translate-y-4.5 data-[rank=2]:-translate-y-9 data-[rank=3]:-translate-y-13.5";
const GOLD_POP_AMOUNT =
  "inline-block origin-[inherit] transition-opacity duration-220 group-data-[rank=1]:opacity-78 group-data-[rank=2]:opacity-56 group-data-[rank=3]:opacity-0 group-data-[rank=3]:duration-150 max-lg:group-data-[rank=1]:opacity-0 max-lg:group-data-[rank=2]:opacity-0 data-bump:animate-gold-pop-bump motion-reduce:data-bump:animate-none";
const HINT =
  "mb-1 flex items-start gap-1.5 rounded-sm px-1.5 py-1 text-xs font-medium";
const HINT_TONE = {
  warning: "bg-orange-400/10 text-orange-300",
  info: "bg-blue-400/10 text-blue-300",
} as const;

// RoWorld-style look for the panel's compact top row and bottom slot strip.
const TOP_ROW =
  "flex items-center gap-2 lg:gap-3";
const BLOCK =
  "flex flex-col justify-center gap-0.5 rounded-sm border border-white/10 bg-black/25 px-2 py-1";
const BLOCK_TITLE =
  "text-[9px] font-bold tracking-wider text-white/50 hud-caps";
const QUICK_ATTACK =
  "rounded-sm border border-white/15 bg-white/5 px-1 py-0.5 text-[10px] font-bold text-white tabular-nums transition-colors pointer-fine:hover:bg-white/10 active:bg-white/20";
const SLOT_STRIP =
  "mt-1 flex items-center gap-1 overflow-x-auto rounded-sm border border-white/10 bg-black/25 px-1.5 py-1";
const SLOT =
  "relative flex w-9 shrink-0 flex-col items-center justify-center gap-0.5 rounded-sm border border-white/10 bg-white/5 py-1 text-white transition-colors pointer-fine:hover:bg-white/10 active:bg-white/15";
const SLOT_SELECTED =
  "border-aquarius bg-malibu-blue/25 pointer-fine:hover:bg-malibu-blue/35";
const SLOT_HOTKEY =
  "pointer-events-none absolute left-0.5 top-0.5 text-[9px] leading-none text-white/45";
const SLOT_PRICE = "text-[8px] leading-none text-cyber-yellow/90 tabular-nums";
const SLOT_SEPARATOR = "mx-0.5 h-8 w-px shrink-0 bg-white/20";

// Gains this close together add up in one pop.
const GOLD_POP_MERGE_MS = 90;
const GOLD_POP_OPEN_MS = 1000;
const GOLD_POP_MAX = 3;

type GoldPop = { id: number; amount: bigint; merges: number; at: number };

const ATTACK_PRESETS = [10, 25, 35, 50, 75, 100];

interface SlotDef {
  key: string;
  icon: OfIconName;
  img?: string;
  hotkey: string;
  type: PlayerBuildableUnitType;
  price?: Gold;
  arsenal?: "megaNuke" | "cluster" | "artillery" | "airStrike" | "railgun";
  reinforce?: boolean;
  /** Show a ×N built-count badge (buildings 1–7). */
  countable?: boolean;
}

// Standard build slots 1–7, then the base rockets 8, 9 and 0 with their prices.
const STANDARD_SLOTS: SlotDef[] = [
  {
    type: UnitType.City,
    key: "city",
    icon: "city",
    img: assetUrl("images/CityIconWhite.svg"),
    hotkey: "1",
    countable: true,
  },
  {
    type: UnitType.Factory,
    key: "factory",
    icon: "factory",
    img: assetUrl("images/FactoryIconWhite.svg"),
    hotkey: "2",
    countable: true,
  },
  {
    type: UnitType.Port,
    key: "port",
    icon: "port",
    img: assetUrl("images/PortIconWhite.svg"),
    hotkey: "3",
    countable: true,
  },
  {
    type: UnitType.DefensePost,
    key: "defense_post",
    icon: "shield",
    img: assetUrl("images/DefensePostIconWhite.svg"),
    hotkey: "4",
    countable: true,
  },
  {
    type: UnitType.MissileSilo,
    key: "missile_silo",
    icon: "missile-silo",
    img: assetUrl("images/MissileSiloIconWhite.svg"),
    hotkey: "5",
    countable: true,
  },
  {
    type: UnitType.SAMLauncher,
    key: "sam_launcher",
    icon: "sam-launcher",
    img: assetUrl("images/SamLauncherIconWhite.svg"),
    hotkey: "6",
    countable: true,
  },
  {
    type: UnitType.Warship,
    key: "warship",
    icon: "warship",
    img: assetUrl("images/BattleshipIconWhite.svg"),
    hotkey: "7",
    countable: true,
  },
  {
    type: UnitType.AtomBomb,
    key: "atom_bomb",
    icon: "atom-bomb",
    img: assetUrl("images/NukeIconWhite.svg"),
    hotkey: "8",
    price: 750_000n,
  },
  {
    type: UnitType.HydrogenBomb,
    key: "hydrogen_bomb",
    icon: "hydrogen-bomb",
    img: assetUrl("images/HydrogenBombIconWhite.svg"),
    hotkey: "9",
    price: 5_000_000n,
  },
  {
    type: UnitType.MIRV,
    key: "mirv",
    icon: "mirv",
    img: assetUrl("images/MIRVIcon.svg"),
    hotkey: "0",
    price: 25_000_000n,
  },
];

// ARSENAL tech slots: shown after a separator, only when unlocked.
const ARSENAL_SLOTS: SlotDef[] = [
  {
    type: UnitType.MegaBomb,
    key: "mega_bomb",
    icon: "hydrogen-bomb",
    img: assetUrl("images/MegaNukeIconWhite.svg"),
    hotkey: "Z",
    price: 2_000_000n,
    arsenal: "megaNuke",
  },
  {
    type: UnitType.ClusterMissile,
    key: "cluster_missile",
    icon: "mirv",
    img: assetUrl("images/MoonIconWhite.svg"),
    hotkey: "H",
    price: 1_500_000n,
    arsenal: "cluster",
  },
  {
    type: UnitType.TransportShip,
    key: "reinforcement",
    icon: "troops",
    img: assetUrl("images/ReinforcementIconWhite.svg"),
    hotkey: "V",
    price: 100_000n,
    reinforce: true,
  },
  {
    type: UnitType.Artillery,
    key: "artillery",
    icon: "shield",
    img: assetUrl("images/CannonIconWhite.svg"),
    hotkey: ";",
    price: 150_000n,
    arsenal: "artillery",
  },
  {
    type: UnitType.Airfield,
    key: "airfield",
    icon: "city",
    img: assetUrl("images/AirfieldIconWhite.svg"),
    hotkey: "[",
    price: 250_000n,
    arsenal: "airStrike",
  },
  {
    type: UnitType.AirStrike,
    key: "air_strike",
    icon: "hydrogen-bomb",
    img: assetUrl("images/AirStrikeIconWhite.svg"),
    hotkey: "]",
    price: 300_000n,
    arsenal: "airStrike",
  },
  {
    type: UnitType.Railgun,
    key: "railgun",
    icon: "city",
    img: assetUrl("images/roworld/railgun.svg"),
    hotkey: "'",
    price: 400_000n,
    arsenal: "railgun",
    countable: true,
  },
  {
    type: UnitType.RailgunStrike,
    key: "railgun_strike",
    icon: "hydrogen-bomb",
    img: assetUrl("images/TargetIconWhite.svg"),
    hotkey: "/",
    price: 50_000n,
    arsenal: "railgun",
  },
];

// Human-readable Russian tooltip titles+descriptions for the ARSENAL buttons.
const ARSENAL_TOOLTIPS: Record<string, string> = {
  mega_bomb: "Мега-ядерная ракета\nСамая мощная ракета арсенала",
  cluster_missile: "Кассетная ракета\nРаспадается на несколько боеголовок над целью",
  reinforcement: "Подкрепление\nМгновенно добавляет войска за золото",
  artillery: "Артиллерия\nВедёт огонь по вражеским структурам",
  airfield: "Аэродром\nОткрывает зону для авиаударов",
  air_strike: "Воздушный удар\nНаносит бомбовый удар в выбранной точке",
  railgun: "Рельсотрон\nПостройка (400K золота) для прицельных ударов по любой точке карты",
  railgun_strike: "Выстрел рельсотрона\nНаносит удар (50K золота) в выбранной точке с перезарядкой 15 сек",
};

@customElement("control-panel")
export class ControlPanel extends LitElement implements Controller {
  public game: GameView;
  public clientID: ClientID;
  public eventBus: EventBus;
  public uiState: UIState;

  @state()
  private attackRatio: number = 0.2;

  @state()
  private _maxTroops: number;

  @state()
  private troopRate: number;

  @state()
  private _troops: number;

  @state()
  private _isVisible = false;

  @state()
  private _notification: { type: "warning" | "info"; message: string } | null =
    null;

  @state()
  private _gold: Gold;

  @state()
  private _attackingTroops: number = 0;

  /** Tick the ARSENAL reinforcement cooldown ends (0 = ready). */
  @state()
  private _reinforcementReadyAtTick = 0;

  /** Tick the Air Strike cooldown ends (0 = ready). */
  @state()
  private _airStrikeReadyAtTick = 0;

  /** Tick the Railgun Strike cooldown ends (0 = ready). */
  @state()
  private _railgunReadyAtTick = 0;

  /** The gold gains on screen, oldest first. */
  @state()
  private _goldPops: GoldPop[] = [];
  /** The pop a fourth gain pushed out, fading until its animation ends. */
  @state()
  private _goldPopOut: GoldPop | null = null;
  private _goldPopSeq = 0;
  private _lastGoldGainAt = -Infinity;

  @state()
  private _tutorialHighlight: TutorialHighlight | null = null;
  /** The onboarding tutorial's low-troops warning is up: flash the bar. */
  @state()
  private _lowTroopsAlert = false;

  /** The trend the rate chip shows, and the ticks in a row against it. */
  private _rateTrendUp = true;
  private _rateTrendStreak = 0;

  private _lastTroopIncreaseRate: number | undefined;

  /** Dynamic build costs (type → gold), refreshed from the worker each tick. */
  private _buildCosts = new Map<UnitType, Gold>();

  // Border detection cache
  private _nearbyPlayerIDs: Set<number> = new Set();
  private _borderRefreshCounter: number = 0;
  private _borderTilesPromise: Promise<void> | null = null;
  private _borderGeneration = 0;
  // Track last attack tick per target player (for 15-second threshold)
  private _lastAttackTickByTarget: Map<number, number> = new Map();
  private static readonly BORDER_REFRESH_INTERVAL = 10; // recompute every 1s
  private static readonly ATTACK_THRESHOLD_TICKS = 15 * TICKS_PER_SECOND;
  // The rate wobbles from tick to tick as troops leave and land changes hands;
  // three ticks (0.3 s) tell a real turn from a wobble.
  private static readonly RATE_TREND_TICKS = 3;

  private eventUnsubscribers: Array<() => void> = [];
  private initGeneration = 0;

  private onBus<T extends GameEvent>(
    eventType: EventConstructor<T>,
    handler: (event: T) => void,
  ): void {
    const bus = this.eventBus;
    if (!bus) return;
    bus.on(eventType, handler);
    this.eventUnsubscribers.push(() => bus.off?.(eventType, handler));
  }

  private unsubscribeBus(): void {
    for (const unsub of this.eventUnsubscribers) {
      unsub();
    }
    this.eventUnsubscribers = [];
  }

  connectedCallback() {
    super.connectedCallback();
    globalThis.addEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:settings.attackRatio`,
      this.onAttackRatioSettingChanged,
    );
  }

  init(): () => void {
    this.unsubscribeBus();
    const gen = ++this.initGeneration;
    this.attackRatio = new UserSettings().attackRatio();
    this.uiState.attackRatio = this.attackRatio;
    this.onBus(TutorialHighlightEvent, (e) => {
      this._tutorialHighlight = e.target;
    });
    this.onBus(OnboardingLowTroopsEvent, (e) => {
      this._lowTroopsAlert = e.low;
    });
    this.onBus(AttackRatioEvent, (event) => {
      let newAttackRatio = this.attackRatio + event.attackRatio / 100;

      if (newAttackRatio < 0.01) {
        newAttackRatio = 0.01;
      }

      if (newAttackRatio > 1) {
        newAttackRatio = 1;
      }

      if (newAttackRatio === 0.11 && this.attackRatio === 0.01) {
        // If we're changing the ratio from 1%, then set it to 10% instead of 11% to keep a consistency
        newAttackRatio = 0.1;
      }

      this.attackRatio = newAttackRatio;
      this.onAttackRatioChange(this.attackRatio);
    });
    return () => {
      if (gen === this.initGeneration) {
        this.dispose();
      }
    };
  }

  tick() {
    if (!this._isVisible && !this.game.inSpawnPhase()) {
      this.setVisibile(true);
    }

    const player = this.game.myPlayer();
    if (player === null || !player.isAlive()) {
      this.setVisibile(false);
      return;
    }

    this.updateTroopIncrease();

    const config = this.game.config();
    this._maxTroops = config.maxTroops(player);
    this._gold = player.gold();
    this._troops = player.troops();
    this._reinforcementReadyAtTick = player.reinforcementReadyAtTick();
    this._airStrikeReadyAtTick = player.airStrikeReadyAtTick();
    this._railgunReadyAtTick = player.railgunReadyAtTick();
    this._attackingTroops = player
      .outgoingAttacks()
      .map((a) => a.troops)
      .reduce((a, b) => a + b, 0);
    this.troopRate = config.troopIncreaseRate(player) * TICKS_PER_SECOND;

    // Refresh dynamic build costs (they escalate with how many are already
    // built), so the building slot prices stay accurate.
    player
      .buildables(undefined, BuildMenus.types)
      .then((buildables) => {
        this._buildCosts = new Map(buildables.map((b) => [b.type, b.cost]));
        this.requestUpdate();
      })
      .catch((error) => console.warn("Failed to refresh build costs", error));

    const helpEnabled = new UserSettings().helpMessages();

    // Don't target veteran players
    if (helpEnabled && getGamesPlayed() < 20) {
      // Track outgoing attacks for 15-second threshold
      this.trackOutgoingAttacks(player);

      // Refresh border detection cache periodically
      this.refreshNearbyPlayers(player);

      // Compute notification
      this._notification = this.computeNotification(player, config);
    }

    const updates = this.game.updatesSinceLastTick();
    if (updates) {
      const myID = player.id();
      const bonusEvents = updates[GameUpdateType.BonusEvent];
      if (bonusEvents) {
        for (const ev of bonusEvents) {
          if (ev.player === myID && ev.gold > 0) {
            this.addGoldGain(BigInt(ev.gold));
          }
        }
      }
      const conquestEvents = updates[GameUpdateType.ConquestEvent];
      if (conquestEvents) {
        for (const ev of conquestEvents) {
          if (ev.conquerorId === myID && ev.gold > 0n) {
            this.addGoldGain(ev.gold);
          }
        }
      }
      const donateEvents = updates[GameUpdateType.DonateEvent];
      if (donateEvents) {
        for (const ev of donateEvents) {
          if (
            ev.donationType === "gold" &&
            ev.recipientId === myID &&
            ev.amount > 0n
          ) {
            this.addGoldGain(ev.amount);
          }
        }
      }
    }

    this.requestUpdate();
  }

  private addGoldGain(amount: bigint) {
    const now = performance.now();
    const newest = this._goldPops[this._goldPops.length - 1];
    if (
      newest &&
      now - this._lastGoldGainAt < GOLD_POP_MERGE_MS &&
      now - newest.at < GOLD_POP_OPEN_MS
    ) {
      // The merged pop keeps its animation; its amount bumps.
      this._goldPops = [
        ...this._goldPops.slice(0, -1),
        {
          ...newest,
          amount: newest.amount + amount,
          merges: newest.merges + 1,
        },
      ];
    } else {
      const pops = [
        ...this._goldPops,
        { id: ++this._goldPopSeq, amount, merges: 0, at: now },
      ];
      // The oldest fades out instead of vanishing. One still fading from the
      // last push goes at once.
      if (pops.length > GOLD_POP_MAX) this._goldPopOut = pops.shift()!;
      this._goldPops = pops;
    }
    this._lastGoldGainAt = now;
  }

  // A pop's animation is its whole life (two seconds): it goes when the
  // animation ends, so no timer has to match it.
  private endGoldPop(e: Event, id: number) {
    // The amount's bump ends too, and bubbles up here.
    if (e.target !== e.currentTarget) return;
    if (this._goldPopOut?.id === id) this._goldPopOut = null;
    else this._goldPops = this._goldPops.filter((p) => p.id !== id);
  }

  private clearGoldGain() {
    this._goldPops = [];
    this._goldPopOut = null;
  }

  // A popover, so it's drawn in the top layer.
  private renderGoldPops() {
    const live = this._goldPops;
    const out = this._goldPopOut;
    if (live.length === 0 && out === null) return nothing;
    const pops = html`<span
      data-gold-pops
      class="pointer-events-none absolute grid ${GOLD_POPS}"
    >
      ${repeat(
        out ? [out, ...live] : live,
        (p) => p.id,
        (p) =>
          html`<span
            data-gold-pop
            data-rank=${
              p === out ? GOLD_POP_MAX : live.length - 1 - live.indexOf(p)
            }
            class=${GOLD_POP}
            aria-hidden="true"
            @animationend=${(e: Event) => this.endGoldPop(e, p.id)}
            @animationcancel=${(e: Event) => this.endGoldPop(e, p.id)}
            >${
              // A merge draws the amount again, so its bump plays again.
              keyed(
                p.merges,
                html`<span ?data-bump=${p.merges > 0} class=${GOLD_POP_AMOUNT}
                  >+${renderNumber(p.amount)}</span
                >`,
              )
            }</span
          >`,
      )}
    </span>`;
    return supportsPopover
      ? html`<div popover="manual" data-gold-pop-layer class=${GOLD_POP_LAYER}>
          ${pops}
        </div>`
      : pops;
  }

  updated() {
    const layer = this.querySelector<HTMLElement>("[data-gold-pop-layer]");
    if (layer === null) return;
    const chip = layer.parentElement!;
    const box = chip.getBoundingClientRect();
    // Not laid out: the panel is hidden.
    if (box.width === 0) return;
    const zoom = chip.currentCSSZoom ?? 1;
    layer.style.left = `${box.left / zoom + chip.clientLeft}px`;
    layer.style.top = `${box.top / zoom + chip.clientTop}px`;
    layer.style.width = `${chip.clientWidth}px`;
    layer.style.height = `${chip.clientHeight}px`;
    if (!layer.matches(":popover-open")) layer.showPopover();
  }

  private trackOutgoingAttacks(player: PlayerView) {
    const currentTick = this.game.ticks();
    for (const attack of player.outgoingAttacks()) {
      if (attack.targetID !== 0 && !attack.retreating) {
        this._lastAttackTickByTarget.set(attack.targetID, currentTick);
      }
    }
    // Clean up old entries
    for (const [playerID, tick] of this._lastAttackTickByTarget.entries()) {
      if (currentTick - tick > ControlPanel.ATTACK_THRESHOLD_TICKS * 2) {
        this._lastAttackTickByTarget.delete(playerID);
      }
    }
  }

  private refreshNearbyPlayers(player: PlayerView) {
    this._borderRefreshCounter++;
    if (
      this._borderRefreshCounter < ControlPanel.BORDER_REFRESH_INTERVAL ||
      this._borderTilesPromise !== null
    ) {
      return;
    }
    this._borderRefreshCounter = 0;
    const gen = this._borderGeneration;
    this._borderTilesPromise = player
      .borderTiles()
      .then((bt) => {
        if (gen !== this._borderGeneration) return;
        this._borderTilesPromise = null;
        const myID = player.smallID();
        const nearby = new Set<number>();
        for (const tile of bt.borderTiles) {
          for (const neighbor of this.game.neighbors(tile as TileRef)) {
            const ownerID = this.game.ownerID(neighbor);
            if (ownerID !== 0 && ownerID !== myID) {
              nearby.add(ownerID);
            }
          }
        }
        this._nearbyPlayerIDs = nearby;
      })
      .catch(() => {
        if (gen === this._borderGeneration) {
          this._borderTilesPromise = null;
        }
      });
  }

  private computeNotification(
    player: PlayerView,
    config: Config,
  ): { type: "warning" | "info"; message: string } | null {
    const currentTick = this.game.ticks();

    // Army limit warning
    const { gameMode, gameType } = config.gameConfig();
    const isPublicTeamGame =
      gameMode === GameMode.Team && gameType === GameType.Public;
    const canDonateTroops = config.donateTroops();
    if (isPublicTeamGame && canDonateTroops) {
      const ratio = this._troops / Math.max(this._maxTroops, 1);
      if (ratio >= config.armyLimitWarningThreshold()) {
        return {
          type: "warning",
          message: "control_panel.army_limit_warning",
        };
      }
    }

    // Low troops (Less than 1k) warning
    if (this._troops < 10000 && this._troops > 0) {
      return { type: "warning", message: "control_panel.low_troops_warning" };
    }

    // Info messages: check nearby players for traitors, AFK allies, AFK teammates
    for (const nearbyID of this._nearbyPlayerIDs) {
      let other;
      try {
        other = this.game.playerBySmallID(nearbyID);
      } catch {
        continue;
      }
      if (!other.isPlayer() || !other.isAlive()) continue;

      const lastAttackTick = this._lastAttackTickByTarget.get(nearbyID) ?? -1;
      const secondsSinceAttack = ticksToSeconds(currentTick - lastAttackTick);
      const hasNotAttackedRecently =
        lastAttackTick < 0 || secondsSinceAttack > 15;

      if (!hasNotAttackedRecently) continue;

      if (other.isTraitor() && player.isAlliedWith(other)) {
        return { type: "info", message: "control_panel.traitor_neighbor_info" };
      }
      if (other.isDisconnected() && player.isAlliedWith(other)) {
        return {
          type: "info",
          message: "control_panel.allied_afk_neighbor_info",
        };
      }
      if (other.isDisconnected() && player.isOnSameTeam(other)) {
        return {
          type: "info",
          message: "control_panel.teammate_afk_neighbor_info",
        };
      }
    }

    return null;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    globalThis.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:settings.attackRatio`,
      this.onAttackRatioSettingChanged,
    );
    this.clearGoldGain();
  }

  private updateTroopIncrease() {
    const player = this.game?.myPlayer();
    if (player === null) return;
    const troopIncreaseRate = this.game.config().troopIncreaseRate(player);
    const last = this._lastTroopIncreaseRate;
    this._lastTroopIncreaseRate = troopIncreaseRate;
    // The first tick has nothing to compare with: it keeps the colour shown.
    if (last === undefined) return;

    // Follow a turn only once it has held, so the colour does not flicker.
    const up = troopIncreaseRate >= 0 && troopIncreaseRate >= last;
    if (up === this._rateTrendUp) {
      this._rateTrendStreak = 0;
    } else if (++this._rateTrendStreak >= ControlPanel.RATE_TREND_TICKS) {
      this._rateTrendUp = up;
      this._rateTrendStreak = 0;
    }
  }

  onAttackRatioChange(newRatio: number) {
    if (this.uiState === undefined) return;
    this.uiState.attackRatio = newRatio;
  }

  private onAttackRatioSettingChanged = () => {
    if (this.uiState === undefined) return;
    this.attackRatio = new UserSettings().attackRatio();
    this.onAttackRatioChange(this.attackRatio);
    this.requestUpdate();
  };

  setVisibile(visible: boolean) {
    this._isVisible = visible;
    if (!visible) this.clearGoldGain();
    this.requestUpdate();
  }

  setVisible(visible: boolean) {
    this.setVisibile(visible);
  }

  dispose(): void {
    this.initGeneration++;
    this.unsubscribeBus();
    this.clearGoldGain();
    this._nearbyPlayerIDs.clear();
    this._lastAttackTickByTarget.clear();
    this._notification = null;
    this._tutorialHighlight = null;
    this._lowTroopsAlert = false;
    this._borderRefreshCounter = 0;
    this._borderGeneration++;
    this._borderTilesPromise = null;
    this.setVisible(false);
  }

  private calculateTroopBar(): { greenPercent: number; orangePercent: number } {
    const base = Math.max(this._maxTroops, 1);
    const greenPercentRaw = (this._troops / base) * 100;
    const orangePercentRaw = (this._attackingTroops / base) * 100;

    const greenPercent = Math.max(0, Math.min(100, greenPercentRaw));
    const orangePercent = Math.max(
      0,
      Math.min(100 - greenPercent, orangePercentRaw),
    );

    return { greenPercent, orangePercent };
  }

  private renderTroopBar() {
    const { greenPercent } = this.calculateTroopBar();
    return html`
      <div
        data-troop-bar
        ?data-alert=${this._lowTroopsAlert}
        class="relative h-1 min-w-10 shrink-0 overflow-hidden rounded-sm ${TRACK} ${
          this._lowTroopsAlert ? TRACK_BORDER.alert : TRACK_BORDER.calm
        } ${this.tutorialHighlightClass("troops")}"
      >
        <div
          class="absolute inset-y-0 left-0 origin-left transition-transform duration-200 ease-out ${TROOP_FILL}"
          style="transform: scaleX(${greenPercent / 100});"
        ></div>
      </div>
    `;
  }

  private tutorialHighlightClass(target: TutorialHighlight): string {
    return this._tutorialHighlight === target ? "tutorial-highlight" : "";
  }

  private renderNotification() {
    if (!this._notification) return html``;
    const { type, message } = this._notification;
    return html`
      <div data-hint=${type} class="${HINT} ${HINT_TONE[type]}">
        <of-icon name=${type} size="14" class="mt-px shrink-0"></of-icon>
        <span>${translateText(message)}</span>
      </div>
    `;
  }

  private renderGold() {
    return html`
      <span
        data-gold
        class="relative shrink-0 ${CHIP} ${GOLD} ${this.tutorialHighlightClass(
          "gold",
        )}"
        translate="no"
      >
        ${this.renderGoldPops()}
        <of-icon name="gold" size="14"></of-icon>
        <span class="ms-auto hud-caps">${renderNumber(this._gold)}</span>
      </span>
    `;
  }

  // ---- RoWorld: top info row ----

  private worldSharePercent(): number {
    try {
      const player = this.game?.myPlayer();
      const width = this.game?.width?.();
      const height = this.game?.height?.();
      if (!player || !width || !height || width <= 0 || height <= 0) return 0;
      const owned = player.numTilesOwned?.() ?? 0;
      return (owned / (width * height)) * 100;
    } catch {
      return 0;
    }
  }

  private goldRatePerSecond(): Gold {
    try {
      const cfg = this.game?.config() as {
        goldAdditionRate?: (player: PlayerView) => Gold;
      } | undefined;
      if (!cfg?.goldAdditionRate) return 0n;
      const player = this.game?.myPlayer();
      if (!player) return 0n;
      return cfg.goldAdditionRate(player) * BigInt(TICKS_PER_SECOND);
    } catch {
      return 0n;
    }
  }

  private renderPlayerIdentity() {
    const player = this.game?.myPlayer();
    const name = player?.name?.() ?? "";
    const percent = this.worldSharePercent();
    return html`
      <div class="flex flex-col justify-center gap-0.5 px-1">
        <span class="max-w-24 truncate text-xs font-bold text-white"
          >${name}</span
        >
        <span class="text-[10px] text-white/60 tabular-nums"
          >${percent.toFixed(1)}% of the world</span
        >
      </div>
    `;
  }

  private renderTroopsBlock() {
    const sign = this.troopRate < 0 ? "−" : "+";
    const rate = `${sign}${renderTroops(Math.abs(this.troopRate))}/s`;
    const trend = this._rateTrendUp ? "up" : "down";
    return html`
      <div class="${BLOCK} min-w-0 flex-1">
        <span
          data-troop-rate
          data-rate-trend=${trend}
          class="text-[10px] leading-none ${RATE_TREND[trend]} ${BAR_TEXT_SHADOW}"
        >
          <span class="lg:hud-caps">${rate}</span>
        </span>
        <div class="flex items-center gap-1" translate="no">
          <span
            data-troops
            class="whitespace-nowrap text-xs font-bold text-white ${BAR_TEXT_SHADOW}"
            ><span class="hud-caps">${renderTroops(this._troops)}</span></span
          >
          <span class="text-xs text-white/40">/</span>
          <span data-max-troops class="whitespace-nowrap text-xs text-white/70"
            ><span class="hud-caps">${renderTroops(this._maxTroops)}</span></span
          >
          ${this.renderTroopBar()}
        </div>
      </div>
    `;
  }

  private renderAttackBlock() {
    const player = this.game?.myPlayer();
    const troops = renderTroops((player?.troops?.() ?? 0) * this.attackRatio);
    return html`
      <div class="${BLOCK} min-w-0 flex-1">
        <div class="flex items-center gap-1">
          ${ATTACK_PRESETS.map(
            (pct) => html`
              <button
                type="button"
                data-attack-quick=${pct}
                class=${QUICK_ATTACK}
                ?data-active=${this.attackRatio === pct / 100}
                @click=${() => this.setQuickAttackRatio(pct)}
              >${pct}%</button>
            `,
          )}
        </div>
        <span class="whitespace-nowrap text-[10px] text-white/70"
          >${translateText("control_panel.sends_troops", { troops })}</span
        >
      </div>
    `;
  }

  private setQuickAttackRatio(percent: number) {
    this.attackRatio = percent / 100;
    this.onAttackRatioChange(this.attackRatio);
    this.requestUpdate();
  }

  private renderGoldBlock() {
    const rate = this.goldRatePerSecond();
    return html`
      <div class="${BLOCK} shrink-0">
        <span class="text-[10px] leading-none text-cyber-yellow/80 tabular-nums"
          >+${renderNumber(rate)}/s</span
        >
        ${this.renderGold()}
      </div>
    `;
  }

  // ---- RoWorld: bottom slot strip ----

  private renderSlot(def: SlotDef) {
    const player = this.game?.myPlayer();
    const selected = this.uiState?.ghostStructure === def.type;
    const isReinforce = def.reinforce === true;
    const isAirStrike = def.type === UnitType.AirStrike;
    const isRailgunStrike = def.type === UnitType.RailgunStrike;
    // Buildings 1–7 show how many are already built; their price is fetched
    // from the worker (it escalates), falling back to the static slot price.
    const count = def.countable ? player?.units(def.type).length ?? 0 : 0;
    const price = def.price ?? this._buildCosts.get(def.type);

    // ARSENAL buttons get a human-readable Russian tooltip.
    const arsenalTip = ARSENAL_TOOLTIPS[def.key];
    const tooltipTitle = arsenalTip ?? translateText("unit_type." + def.key);

    let ready = true;
    let label = tooltipTitle;
    let clickable = true;
    let cooldownTicks = 0;

    if (isReinforce) {
      const config =
        typeof this.game?.config === "function" ? this.game.config() : undefined;
      cooldownTicks = Math.max(
        0,
        this._reinforcementReadyAtTick - (this.game?.ticks?.() ?? 0),
      );
      const canAfford = (player?.gold?.() ?? 0n) >= (config?.reinforcementGoldCost?.() ?? 0n);
      ready = cooldownTicks === 0 && canAfford && (player?.isAlive?.() ?? false);
      label = cooldownTicks > 0 ? `${cooldownTicks / TICKS_PER_SECOND}s` : label;
      clickable = ready;
    } else if (isAirStrike) {
      // The Air Strike button is gated by its own 5-second cooldown.
      cooldownTicks = Math.max(
        0,
        this._airStrikeReadyAtTick - (this.game?.ticks?.() ?? 0),
      );
      if (cooldownTicks > 0) {
        ready = false;
        clickable = false;
        label = `${cooldownTicks / TICKS_PER_SECOND}s`;
      }
    } else if (isRailgunStrike) {
      // The Railgun Strike button is gated by its own 15-second cooldown
      // and requires at least one built Railgun.
      cooldownTicks = Math.max(
        0,
        this._railgunReadyAtTick - (this.game?.ticks?.() ?? 0),
      );
      const hasRailgun = (player?.units(UnitType.Railgun) ?? []).some(
        (u) => u.isActive() && !u.isUnderConstruction(),
      );
      if (cooldownTicks > 0 || !hasRailgun) {
        ready = false;
        clickable = false;
        if (cooldownTicks > 0) {
          label = `${cooldownTicks / TICKS_PER_SECOND}s`;
        }
      }
    }

    const cooldownSeconds = Math.ceil(cooldownTicks / TICKS_PER_SECOND);

    return html`
      <button
        type="button"
        data-slot=${def.key}
        ?data-selected=${selected}
        ?disabled=${!clickable}
        class="${SLOT} ${selected ? SLOT_SELECTED : ""}"
        aria-label=${label}
        title=${tooltipTitle}
        @click=${() => this.onSlotClick(def)}
      >
        <span class=${SLOT_HOTKEY}>${def.hotkey}</span>
        ${
          def.img
            ? html`<img src=${def.img} alt="" class="size-4 object-contain" />`
            : html`<of-icon name=${def.icon} size="16"></of-icon>`
        }
        ${
          count > 0
            ? html`<span
                class="absolute right-0.5 top-0 text-[8px] leading-none text-white/45 tabular-nums"
                >×${count}</span
              >`
            : nothing
        }
        ${
          price !== undefined
            ? html`<span class=${SLOT_PRICE}>${renderNumber(price)}</span>`
            : nothing
        }
        ${
          cooldownTicks > 0
            ? html`<span
                data-reinforcement-cooldown
                class="absolute inset-0 flex items-center justify-center rounded-sm bg-black/60 text-[9px] font-bold text-white"
                >${cooldownSeconds}s</span
              >`
            : nothing
        }
      </button>
    `;
  }

  private onSlotClick(def: SlotDef) {
    if (def.reinforce) {
      this.eventBus?.emit(new SendReinforceIntentEvent());
      return;
    }
    if (!this.uiState) return;
    const next = this.uiState.ghostStructure === def.type ? null : def.type;
    this.uiState.ghostStructure = next;
    this.eventBus?.emit(
      new ToggleStructureEvent(next === null ? null : highlightTypesForUnit(next)),
    );
    this.requestUpdate();
  }

  private renderStandardSlots() {
    return html`${STANDARD_SLOTS.map((s) => this.renderSlot(s))}`;
  }

  private renderArsenalSlots() {
    const player = this.game?.myPlayer();
    if (typeof this.game?.config !== "function") return nothing;
    const config = this.game.config();
    if (!player || !config || typeof config.arsenalUnlocked !== "function") {
      return nothing;
    }
    const shown = ARSENAL_SLOTS.filter((s) => {
      if (s.reinforce) return config.arsenalUnlocked("reinforcement", player);
      return config.arsenalUnlocked(s.arsenal!, player);
    });
    if (shown.length === 0) return nothing;
    return html`
      <span class=${SLOT_SEPARATOR}></span>
      ${shown.map((s) => this.renderSlot(s))}
    `;
  }

  render() {
    return html`
      <div
        data-control-panel
        class="pointer-events-auto ${this._isVisible ? PANEL : "hidden"}"
        @contextmenu=${(e: MouseEvent) => e.preventDefault()}
      >
        ${this.renderNotification()}
        <div class=${TOP_ROW}>
          ${this.renderPlayerIdentity()} ${this.renderTroopsBlock()}
          ${this.renderAttackBlock()} ${this.renderGoldBlock()}
        </div>
        <div class=${SLOT_STRIP}>
          ${this.renderStandardSlots()} ${this.renderArsenalSlots()}
        </div>
      </div>
    `;
  }

  createRenderRoot() {
    return this; // Disable shadow DOM to allow Tailwind styles
  }
}
