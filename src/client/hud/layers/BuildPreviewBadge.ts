/**
 * BuildPreviewBadge — compact cursor badge for the build preview.
 *
 * While a build ghost is active, BuildPreviewController pushes a
 * BuildPreviewBadgeEvent (name, cost, validity). This element renders a small
 * multi-line badge that follows the cursor: a bold title, a cost row, a green
 * /red status line and a cancel hint. It is framed green when the build is
 * affordable on an own (placeable) tile, red otherwise.
 */

import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { renderNumber } from "@openfront/engine-lib/Format";
import { EventBus } from "@openfront/shared/EventBus";
import { html, LitElement } from "lit";
import { customElement, state } from "lit/decorators.js";
import { BuildPreviewBadgeEvent } from "../../InputHandler";

/** Ghost types that are launched rather than built. */
const LAUNCH_UNITS = new Set<UnitType>([
  UnitType.AtomBomb,
  UnitType.HydrogenBomb,
  UnitType.MegaBomb,
  UnitType.MIRV,
  UnitType.ClusterMissile,
  UnitType.AirStrike,
  UnitType.RailgunStrike,
]);

@customElement("build-preview-badge")
export class BuildPreviewBadge extends LitElement {
  @state() private visible = false;
  @state() private name = "";
  @state() private type: UnitType = UnitType.City;
  @state() private cost = 0;
  @state() private ok = false;
  @state() private multiplier = 1;

  private posX = 0;
  private posY = 0;
  private eventBus: EventBus | null = null;

  createRenderRoot() {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("pointermove", this.handlePointerMove);
  }

  disconnectedCallback(): void {
    window.removeEventListener("pointermove", this.handlePointerMove);
    this.eventBus?.off(BuildPreviewBadgeEvent, this.handleBadgeEvent);
    super.disconnectedCallback();
  }

  private handlePointerMove = (e: PointerEvent): void => {
    this.posX = e.clientX;
    this.posY = e.clientY;
    if (this.visible) this.requestUpdate();
  };

  private handleBadgeEvent = (ev: BuildPreviewBadgeEvent): void => {
    const state = ev.state;
    if (state === null) {
      this.visible = false;
      this.requestUpdate();
      return;
    }
    this.name = state.name;
    this.type = state.type;
    this.cost = state.cost;
    this.multiplier = state.multiplier ?? 1;
    this.ok = state.canPlace && state.canAfford;
    this.visible = true;
    this.requestUpdate();
  };

  setEventBus(eventBus: EventBus): void {
    this.eventBus = eventBus;
    eventBus.on(BuildPreviewBadgeEvent, this.handleBadgeEvent);
  }

  updated() {
    // Anchor the badge just below-right of the cursor (+16px each axis) and
    // clamp it so it never runs past the right or bottom edge of the window.
    if (!this.visible) return;
    const plate = this.firstElementChild as HTMLElement | null;
    if (!plate) return;
    const edge = 4;
    const left = Math.min(
      this.posX + 16,
      window.innerWidth - plate.offsetWidth - edge,
    );
    const top = Math.min(
      this.posY + 16,
      window.innerHeight - plate.offsetHeight - edge,
    );
    plate.style.left = `${Math.max(0, left)}px`;
    plate.style.top = `${Math.max(0, top)}px`;
  }

  render() {
    if (!this.visible) return html``;
    const launch = LAUNCH_UNITS.has(this.type);
    const title = launch ? `Запустить ${this.name}` : `Построить ${this.name}`;
    const price = `${renderNumber(this.cost)} золота${
      this.multiplier > 1 ? ` ×${this.multiplier}` : ""
    }`;
    const status = this.ok
      ? "◎ Нажмите, чтобы построить здесь"
      : "✕ Нельзя построить здесь";

    return html`
      <div
        class="fixed z-[1200] pointer-events-none whitespace-nowrap rounded-lg border px-3 py-2 shadow-xl backdrop-blur-sm bg-zinc-900/90 ${
          this.ok ? "border-emerald-400" : "border-red-500"
        }"
        style="left: ${this.posX + 16}px; top: ${this.posY + 16}px;"
      >
        <div class="text-sm font-bold text-white">${title}</div>
        <div class="mt-1 flex items-baseline gap-2">
          <span class="text-xs text-gray-400">Стоимость</span>
          <span
            class="ml-auto text-xs font-semibold text-cyber-yellow tabular-nums"
            >${price}</span
          >
        </div>
        <div
          style="border-top: 1px solid rgba(255, 255, 255, 0.12); padding-top: 6px; margin-top: 6px;"
        ></div>
        <div
          class="text-xs font-medium ${
            this.ok ? "text-emerald-300" : "text-red-300"
          }"
        >
          ${status}
        </div>
        <div class="mt-1 text-[10px] text-white/45">
          Нажмите правой кнопкой мыши или X, чтобы отменить
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "build-preview-badge": BuildPreviewBadge;
  }
}
