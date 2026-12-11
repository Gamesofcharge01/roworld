import type { ArsenalTech } from "@openfront/engine-api/Schemas";
import { assetUrl } from "@openfront/shared/AssetUrls";
import { html, nothing, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import {
  ARSENAL_PRICES,
  type ArsenalState,
  getState,
  onArsenalChanged,
  unlock,
} from "./ArsenalStore";
import { BaseModal } from "./components/BaseModal";
import { modalHeader } from "./components/ui/ModalHeader";
import { translateText } from "./Utils";

interface TechView {
  id: ArsenalTech;
  nameKey: string;
  descKey: string;
  icon: string;
}

const TECHS: readonly TechView[] = [
  {
    id: "megaNuke",
    nameKey: "arsenal.tech.mega_nuke.name",
    descKey: "arsenal.tech.mega_nuke.desc",
    icon: assetUrl("images/MushroomCloudIconWhite.svg"),
  },
  {
    id: "cluster",
    nameKey: "arsenal.tech.cluster.name",
    descKey: "arsenal.tech.cluster.desc",
    icon: assetUrl("images/MIRVIcon.svg"),
  },
  {
    id: "reinforcement",
    nameKey: "arsenal.tech.reinforcement.name",
    descKey: "arsenal.tech.reinforcement.desc",
    icon: assetUrl("images/PlusIconWhite.svg"),
  },
  {
    id: "artillery",
    nameKey: "arsenal.tech.artillery.name",
    descKey: "arsenal.tech.artillery.desc",
    icon: assetUrl("images/CannonIconWhite.svg"),
  },
  {
    id: "airStrike",
    nameKey: "arsenal.tech.air_strike.name",
    descKey: "arsenal.tech.air_strike.desc",
    icon: assetUrl("images/CannonIconWhite.svg"),
  },
  {
    id: "railgun",
    nameKey: "arsenal.tech.railgun.name",
    descKey: "arsenal.tech.railgun.desc",
    icon: assetUrl("images/CannonIconWhite.svg"),
  },
];

// Russian labels, keeping the original English tech name in parentheses.
const TECH_LABELS_RU: Record<
  ArsenalTech,
  { name: string; desc: string }
> = {
  megaNuke: {
    name: "Мега-ядерная ракета (Mega Nuke)",
    desc: "Тяжёлая ракета с взрывом между атомной и водородной бомбами.",
  },
  cluster: {
    name: "Кассетная ракета (Cluster Missile)",
    desc: "Ракета, разделяющаяся на 5 боеголовок вокруг точки удара.",
  },
  reinforcement: {
    name: "Подкрепление (Reinforcement)",
    desc: "Мгновенно добавляет войска, с ограничением до лимита армии.",
  },
  artillery: {
    name: "Артиллерия (Artillery)",
    desc: "Постройка (150K золота), которая автоматически обстреливает врагов в радиусе 45 тайлов каждые 5 секунд.",
  },
  airStrike: {
    name: "Воздушный удар (Air Strike)",
    desc: "Постройка Аэродрома (250K золота) позволяет вызывать неуязвимые для ПВО авиаудары (300K золота) в радиусе 154 тайлов.",
  },
  railgun: {
    name: "Рельсотрон (Railgun)",
    desc: "Постройка (400K золота) позволяет наносить прицельные удары по любой точке карты с перезарядкой 15 секунд.",
  },
};

const starIcon = (size: string) => html`
  <svg
    class=${size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path
      d="M12 2.5l2.9 6.1 6.7.9-4.9 4.7 1.2 6.7L12 17.7 6.1 20.9l1.2-6.7L2.4 9.5l6.7-.9L12 2.5z"
    />
  </svg>
`;

// ARSENAL: the local meta-progression shop. Opened from the main menu; the
// star balance and unlocks live in ArsenalStore (localStorage).
@customElement("arsenal-modal")
export class ArsenalModal extends BaseModal {
  @state() private state: ArsenalState = getState();

  private unsubscribe: (() => void) | null = null;

  protected modalConfig() {
    return { maxWidth: "720px" };
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.unsubscribe = onArsenalChanged((state) => {
      this.state = state;
    });
  }

  disconnectedCallback(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    super.disconnectedCallback();
  }

  protected renderHeaderSlot() {
    return modalHeader({
      title: "Арсенал (ARSENAL)",
      onBack: () => this.close(),
      ariaLabel: translateText("common.back"),
      rightContent: html`
        <span
          class="flex items-center gap-1.5 rounded-full bg-black/40 px-3 py-1.5 text-sm font-bold tabular-nums text-amber-200"
        >
          ${starIcon("size-4")}
          ${this.state.stars.toLocaleString()}
        </span>
      `,
    });
  }

  private nextLockedPrice(): number | null {
    let next: number | null = null;
    for (const tech of TECHS) {
      if (this.state.unlocked[tech.id]) continue;
      const price = ARSENAL_PRICES[tech.id];
      if (next === null || price < next) next = price;
    }
    return next;
  }

  private renderProgress(): TemplateResult | typeof nothing {
    const next = this.nextLockedPrice();
    if (next === null) return nothing;
    const pct = Math.min(100, (this.state.stars / next) * 100);
    return html`
      <div class="mb-5">
        <div class="mb-2 flex items-baseline justify-between gap-3 text-xs">
          <span class="font-bold uppercase tracking-widest text-white/60">
            ${translateText("arsenal.progress_label")}
          </span>
          <span class="tabular-nums text-amber-200">
            ${this.state.stars.toLocaleString()} /
            ${next.toLocaleString()}
          </span>
        </div>
        <div class="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            class="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-300 transition-[width] duration-500"
            style="width: ${pct}%"
          ></div>
        </div>
      </div>
    `;
  }

  private renderTech(tech: TechView): TemplateResult {
    const unlocked = this.state.unlocked[tech.id];
    const price = ARSENAL_PRICES[tech.id];
    const affordable = this.state.stars >= price;
    const disabled = unlocked || !affordable;
    return html`
      <li
        class="flex items-start gap-4 rounded-xl border p-4 transition-colors ${
          unlocked
            ? "border-emerald-400/30 bg-emerald-400/5"
            : "border-white/10 bg-white/[0.03]"
        }"
      >
        <div
          class="flex size-12 shrink-0 items-center justify-center rounded-lg ${
            unlocked ? "bg-emerald-400/15" : "bg-white/5"
          }"
        >
          <img
            src=${tech.icon}
            alt=""
            class="size-8 object-contain ${
              unlocked ? "" : "opacity-60 grayscale"
            }"
          />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="text-sm font-bold uppercase tracking-wide text-white">
              ${TECH_LABELS_RU[tech.id].name}
            </h3>
            ${
              unlocked
                ? html`<span
                    class="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300"
                    >${translateText("arsenal.unlocked")}</span
                  >`
                : nothing
            }
          </div>
          <p class="mt-1 text-xs leading-relaxed text-white/60">
            ${TECH_LABELS_RU[tech.id].desc}
          </p>
        </div>
        <div class="flex shrink-0 flex-col items-end gap-2">
          <span
            class="flex items-center gap-1 text-sm font-bold tabular-nums ${
              unlocked ? "text-emerald-300" : "text-amber-200"
            }"
          >
            ${starIcon("size-3.5")} ${price.toLocaleString()}
          </span>
          <button
            class="rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors ${
              disabled
                ? "cursor-not-allowed bg-white/5 text-white/30"
                : "bg-amber-400 text-black hover:bg-amber-300"
            }"
            ?disabled=${disabled}
            @click=${() => this.onUnlock(tech.id)}
          >
            ${
              unlocked
                ? translateText("arsenal.unlocked")
                : affordable
                  ? translateText("arsenal.unlock")
                  : translateText("arsenal.not_enough")
            }
          </button>
        </div>
      </li>
    `;
  }

  private onUnlock(tech: ArsenalTech): void {
    unlock(tech);
  }

  protected renderBody(): TemplateResult {
    return html`
      <div class="p-4 lg:p-6">
        <p class="mb-4 text-sm leading-relaxed text-white/60">
          ${translateText("arsenal.intro")}
        </p>
        ${this.renderProgress()}
        <ul class="m-0 flex list-none flex-col gap-3 p-0">
          ${TECHS.map((tech) => this.renderTech(tech))}
        </ul>
        <p class="mt-4 text-[11px] leading-relaxed text-white/35">
          ${translateText("arsenal.solo_only_note")}
        </p>
      </div>
    `;
  }
}
