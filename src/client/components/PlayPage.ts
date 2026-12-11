import { LitElement, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { getStars, getState, onArsenalChanged } from "../ArsenalStore";
import { ARSENAL_TECHS } from "@openfront/engine-api/Schemas";
import { ArsenalModal } from "../ArsenalModal";
import { whenModalLoaded } from "../LazyModals";
import { translateText } from "../Utils";
import type { SinglePlayerModal } from "../SinglePlayerModal";
import type { HostLobbyModal } from "../HostLobbyModal";
import type { JoinLobbyModal } from "../JoinLobbyModal";
import { SHOW_ONLINE_UI } from "../config";
import "./CosmeticBackground";
import "./JingleJamBanner";
import "./NavAccountMenu";
import "./NavUtilityIcons";
import "./NewsBox";
import "./SteamWishlist";
import "./StreamingNow";

@customElement("play-page")
export class PlayPage extends LitElement {
  @state() private stars = getStars();
  @state() private unlockedCount = 0;
  // The homepage's multiplayer view: "offline" is the clean launcher (default),
  // "picker" asks local vs online, "local" shows only private-lobby entry
  // points, and "online" enables the full network UI (game-mode-selector).
  @state() private mpView: "offline" | "picker" | "local" | "online" =
    SHOW_ONLINE_UI ? "online" : "offline";
  private unsubscribeArsenal: (() => void) | null = null;

  createRenderRoot() {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.syncOfflineUi();
    this.unlockedCount = Object.values(getState().unlocked).filter(Boolean)
      .length;
    this.unsubscribeArsenal = onArsenalChanged((state) => {
      this.stars = state.stars;
      this.unlockedCount = Object.values(state.unlocked).filter(Boolean).length;
    });
  }

  disconnectedCallback(): void {
    document.body.classList.toggle("offline-ui", false);
    this.unsubscribeArsenal?.();
    this.unsubscribeArsenal = null;
    super.disconnectedCallback();
  }

  // Offline launcher mode: hide the online nav tabs and multiplayer entry
  // points via the body class (CSS in styles.css). In sync with the active
  // view so choosing «Онлайн» reveals the full network interface again.
  private syncOfflineUi(): void {
    document.body.classList.toggle("offline-ui", this.mpView !== "online");
  }

  private openArsenal = (): void => {
    whenModalLoaded("arsenal-modal", () => {
      const modal = document.querySelector("arsenal-modal") as ArsenalModal | null;
      modal?.open();
    });
  };

  private openSinglePlayer = (): void => {
    whenModalLoaded("single-player-modal", () => {
      const modal = document.querySelector(
        "single-player-modal",
      ) as SinglePlayerModal | null;
      modal?.open();
    });
  };

  private startTutorial = (): void => {
    document.dispatchEvent(new CustomEvent("start-tutorial"));
  };

  private setMpView(
    view: "offline" | "picker" | "local" | "online",
  ): void {
    this.mpView = view;
    this.syncOfflineUi();
  }

  private openMultiplayerPicker = (): void => {
    this.setMpView("picker");
  };

  private backFromPicker = (): void => {
    this.setMpView("offline");
  };

  private backFromOnline = (): void => {
    this.setMpView("offline");
  };

  private chooseLocal = (): void => {
    this.setMpView("local");
  };

  private chooseOnline = (): void => {
    this.setMpView("online");
  };

  private openHostLobby = (): void => {
    whenModalLoaded("host-lobby-modal", () => {
      const modal = document.querySelector(
        "host-lobby-modal",
      ) as HostLobbyModal | null;
      modal?.open();
    });
  };

  private openJoinLobby = (): void => {
    whenModalLoaded("join-lobby-modal", () => {
      const modal = document.querySelector(
        "join-lobby-modal",
      ) as JoinLobbyModal | null;
      modal?.open();
    });
  };

  private renderOfflineLauncher() {
    const star = html`<svg
      class="size-4"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        d="M12 2.5l2.9 6.1 6.7.9-4.9 4.7 1.2 6.7L12 17.7 6.1 20.9l1.2-6.7L2.4 9.5l6.7-.9L12 2.5z"
      />
    </svg>`;
    return html`
      <div class="mx-auto flex w-full max-w-125 flex-col items-center gap-3">
        <div class="flex w-full gap-3">
          <button
            id="solo-btn"
            type="button"
            class="flex h-16 flex-[2] items-center justify-center rounded-xl bg-malibu-blue text-lg font-bold uppercase tracking-widest text-white transition-colors hover:bg-aquarius active:bg-malibu-blue/80"
            @click=${this.openSinglePlayer}
          >
            СОЛО
          </button>
          <button
            id="tutorial-btn"
            type="button"
            class="flex h-16 flex-1 items-center justify-center rounded-xl bg-cyber-yellow text-sm font-bold uppercase tracking-widest text-gray-900 transition-colors hover:bg-yellow-300"
            @click=${this.startTutorial}
          >
            ОБУЧЕНИЕ
          </button>
        </div>
        <button
          id="multiplayer-btn"
          type="button"
          class="flex h-16 w-full items-center justify-center rounded-xl border border-malibu-blue/60 bg-malibu-blue/15 text-lg font-bold uppercase tracking-widest text-white transition-colors hover:bg-malibu-blue/30 active:bg-malibu-blue/40"
          @click=${this.openMultiplayerPicker}
        >
          МУЛЬТИПЛЕЕР
        </button>
        <button
          id="arsenal-card"
          type="button"
          class="group flex w-full items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent px-4 py-3 text-left transition-colors hover:border-amber-400/50 hover:from-amber-500/15"
          @click=${this.openArsenal}
        >
          <span class="flex min-w-0 items-center gap-3">
            <span
              class="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-amber-300"
            >
              ${star}
            </span>
            <span class="flex min-w-0 flex-col">
              <span
                class="text-sm font-bold uppercase tracking-widest text-white"
                >ARSENAL</span
              >
              <span class="truncate text-xs text-white/50"
                >${this.unlockedCount} / ${ARSENAL_TECHS.length} открыто</span
              >
            </span>
          </span>
          <span
            class="flex shrink-0 items-center gap-1.5 rounded-full bg-black/30 px-3 py-1.5 text-sm font-bold tabular-nums text-amber-200"
          >
            ${star}
            ${this.stars.toLocaleString()}
          </span>
        </button>
      </div>
    `;
  }

  private renderMainArea() {
    if (this.mpView === "online") {
      return this.renderOnlineUI();
    }
    if (this.mpView === "local") {
      return this.renderLocalUI();
    }
    return this.renderOfflineLauncher();
  }

  private renderOnlineUI() {
    return html`
      <button
        id="back-from-online-btn"
        type="button"
        class="flex h-10 items-center gap-2 self-start text-sm font-bold uppercase tracking-widest text-white/60 transition-colors hover:text-white"
        @click=${this.backFromOnline}
      >
        ← НАЗАД В ОФФЛАЙН
      </button>
      <button
        id="arsenal-btn"
        type="button"
        class="group flex w-full items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent px-4 py-3 text-left transition-colors hover:border-amber-400/50 hover:from-amber-500/15"
        @click=${this.openArsenal}
      >
        <span class="flex min-w-0 items-center gap-3">
          <span
            class="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-amber-300"
          >
            <svg
              class="size-5"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                d="M12 2.5l2.9 6.1 6.7.9-4.9 4.7 1.2 6.7L12 17.7 6.1 20.9l1.2-6.7L2.4 9.5l6.7-.9L12 2.5z"
              />
            </svg>
          </span>
          <span class="flex min-w-0 flex-col">
            <span
              class="text-sm font-bold uppercase tracking-widest text-white"
              >${translateText("arsenal.title")}</span
            >
            <span class="truncate text-xs text-white/50"
              >${translateText("arsenal.subtitle")}</span
            >
          </span>
        </span>
        <span
          class="flex shrink-0 items-center gap-1.5 rounded-full bg-black/30 px-3 py-1.5 text-sm font-bold tabular-nums text-amber-200"
        >
          <svg
            class="size-4"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              d="M12 2.5l2.9 6.1 6.7.9-4.9 4.7 1.2 6.7L12 17.7 6.1 20.9l1.2-6.7L2.4 9.5l6.7-.9L12 2.5z"
            />
          </svg>
          ${this.stars.toLocaleString()}
        </span>
      </button>

      <game-mode-selector></game-mode-selector>
    `;
  }

  private renderLocalUI() {
    return html`
      <div class="mx-auto flex w-full max-w-125 flex-col items-center gap-3">
        <button
          id="back-from-local-btn"
          type="button"
          class="flex h-10 items-center gap-2 self-start text-sm font-bold uppercase tracking-widest text-white/60 transition-colors hover:text-white"
          @click=${this.backFromPicker}
        >
          ← Назад
        </button>
        <div class="flex w-full flex-col gap-3">
          <button
            id="local-host-lobby-btn"
            type="button"
            class="flex h-16 w-full items-center justify-center rounded-xl bg-malibu-blue text-base font-bold uppercase tracking-widest text-white transition-colors hover:bg-aquarius active:bg-malibu-blue/80"
            @click=${this.openHostLobby}
          >
            Создать лобби
          </button>
          <button
            id="local-join-lobby-btn"
            type="button"
            class="flex h-16 w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-base font-bold uppercase tracking-widest text-white transition-colors hover:border-malibu-blue/50 hover:bg-malibu-blue/15"
            @click=${this.openJoinLobby}
          >
            Присоединиться к лобби
          </button>
        </div>
      </div>
    `;
  }

  private renderMultiplayerPicker() {
    if (this.mpView !== "picker") return nothing;
    return html`
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        role="presentation"
      >
        <div
          class="flex w-full max-w-md flex-col gap-3 rounded-2xl border border-white/10 bg-surface p-6 shadow-2xl"
        >
          <h2
            class="text-center text-lg font-bold uppercase tracking-widest text-white"
          >
            МУЛЬТИПЛЕЕР
          </h2>
          <button
            id="picker-local-btn"
            type="button"
            class="flex flex-col items-start gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-4 text-left transition-colors hover:border-malibu-blue/50 hover:bg-malibu-blue/15"
            @click=${this.chooseLocal}
          >
            <span class="text-base font-bold uppercase tracking-widest text-white">
              Локально
            </span>
            <span class="text-sm text-white/60">LAN / Для друзей — приватные лобби</span>
          </button>
          <button
            id="picker-online-btn"
            type="button"
            class="flex flex-col items-start gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-4 text-left transition-colors hover:border-malibu-blue/50 hover:bg-malibu-blue/15"
            @click=${this.chooseOnline}
          >
            <span class="text-base font-bold uppercase tracking-widest text-white">
              Онлайн
            </span>
            <span class="text-sm text-white/60">Публичные серверы, матчи и лобби</span>
          </button>
          <button
            id="picker-back-btn"
            type="button"
            class="flex h-12 w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-sm font-bold uppercase tracking-widest text-white transition-colors hover:bg-white/[0.08]"
            @click=${this.backFromPicker}
          >
            Назад
          </button>
        </div>
      </div>
    `;
  }

  render() {
    return html`
      <div
        id="page-play"
        class="flex flex-col gap-2 w-full px-0 lg:px-4 min-h-0"
      >
        <token-login class="absolute"></token-login>
        <rewards-modal class="absolute"></rewards-modal>

        <!-- Mobile: Fixed top bar -->
        <div
          class="lg:hidden fixed left-0 right-0 top-[var(--top-ad-height,0px)] z-40 pt-[env(safe-area-inset-top)] bg-surface border-b border-white/10"
        >
          <div
            class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center h-14 px-2 gap-2"
          >
            <button
              id="hamburger-btn"
              class="col-start-1 justify-self-start h-10 shrink-0 aspect-[4/3] flex text-white/90 rounded-md items-center justify-center transition-colors"
              data-i18n-aria-label="main.menu"
              aria-expanded="false"
              aria-controls="sidebar-menu"
              aria-haspopup="dialog"
              data-i18n-title="main.menu"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke-width="1.5"
                stroke="currentColor"
                class="size-8"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"
                />
              </svg>
            </button>

            <div
              class="col-start-2 flex items-center justify-center text-malibu-blue min-w-0"
            >
              <span
                class="brand-wordmark"
                style="font-family:'OpenFront', Inter, sans-serif; font-size:clamp(1.35rem,5vh,1.75rem); line-height:1; letter-spacing:0.03em; white-space:nowrap;"
                role="img"
                aria-label="ROWORLD"
              >ROWORLD</span>
            </div>

            <!-- Right slot: bell, help, settings and the profile control. The menu is
                 the account affordance on every platform now — on CrazyGames
                 its "Sign in" item hands off to their SDK prompt. -->
            <div
              class="col-start-3 justify-self-end shrink-0 flex items-center gap-0.5"
            >
              <nav-utility-icons size="mobile"></nav-utility-icons>
              <nav-account-menu variant="mobile"></nav-account-menu>
            </div>
          </div>
        </div>

        <!-- Top strip: news + identity on the left, Streaming Now on the right. The 2fr/1fr
             split only exists while the panel is live (.streaming-live via has-[]) —
             otherwise the left column takes the full row. -->
        <div
          class="group/strip w-full pb-4 lg:pb-0 sm:compact:pb-0 flex flex-col gap-4 sm:-mx-4 sm:w-[calc(100%+2rem)] lg:mx-0 lg:w-full lg:grid lg:grid-cols-1 lg:has-[.streaming-live]:grid-cols-[2fr_1fr] lg:gap-4 lg:items-stretch"
        >
          <!-- Mobile: spacer for fixed top bar -->
          <div
            class="lg:hidden h-[calc(env(safe-area-inset-top)+56px)] -mb-4"
          ></div>

          <!-- Jingle Jam (GOSH Charity), 1–14 Dec: full width above news and identity.
               Hidden unless /jinglejam.json says otherwise. -->
          <jj-banner class="block lg:col-span-full min-w-0"></jj-banner>

          <!-- Left column: news banner + identity row, stacked tight. -->
          <div class="flex flex-col gap-2 min-w-0">
            <!-- Off on compact screens (see styles.css), like Streaming Now. -->
            <news-box class="compact:hidden"></news-box>

            <!-- Identity row: username over the currently selected cosmetic background. -->
            <div
              class="relative bg-surface border-y border-white/10 overflow-visible flex items-center sm:min-h-[60px] sm:compact:min-h-[45px] sm:flex-1 sm:z-20 sm:border-y-0 sm:rounded-xl"
            >
              <!-- Selected skin/pattern fills the bubble like the player's territory in game. -->
              <cosmetic-background
                class="absolute inset-0 z-0 overflow-hidden sm:rounded-xl pointer-events-none"
              ></cosmetic-background>
              <div
                class="relative z-10 flex h-full w-full min-w-0 items-center bg-surface/80 p-1 sm:rounded-xl"
              >
                <username-input
                  class="flex-1 min-w-0 h-10 sm:h-[50px] sm:compact:h-[38px]"
                ></username-input>
              </div>
            </div>
          </div>

          <!-- Right column: Streaming Now (desktop only), stretched to the left column's
               full height so the top strip has no dead space. -->
          <streaming-now
            class="hidden lg:flex lg:h-full lg:flex-col w-full min-w-0"
          ></streaming-now>
        </div>

        ${this.renderMainArea()}

        <!-- Desktop gets the compact footer button instead. -->
        <steam-wishlist
          campaign="home_mobile"
          class="block px-2 pb-4 lg:hidden"
        ></steam-wishlist>

        ${this.renderMultiplayerPicker()}
      </div>
    `;
  }
}
