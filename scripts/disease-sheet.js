import { MODULE_ID } from "./disease-tracker.js";

/**
 * Item sheet for Disease items. Uses the classic ItemSheet API for broad compatibility.
 * DMs use this to create and edit diseases (stages, DCs, effects, timing).
 */
export class DiseaseSheet extends ItemSheet {

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes:  ["dnd4e-disease-tracker", "sheet", "item", "disease"],
      template: `modules/${MODULE_ID}/templates/disease-sheet.hbs`,
      width:    640,
      height:   680,
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "stages" }]
    });
  }

  /** @override — preserve sheet-body scroll position across re-renders. */
  async _render(force, options) {
    const body = this.element?.find(".sheet-body")?.[0];
    const scrollTop = body?.scrollTop ?? 0;
    await super._render(force, options);
    if (scrollTop) this.element?.find(".sheet-body")?.[0]?.scrollTo({ top: scrollTop });
  }

  /** @override */
  async getData() {
    const ctx    = await super.getData();
    const system = this.item.system;

    ctx.system = system;
    ctx.isGM   = game.user.isGM;

    // Build a sorted list of all available dnd4e status effects for the picker
    const allStatuses = Object.entries(CONFIG.DND4E?.statusEffect ?? {}).map(([id, data]) => ({
      id,
      label: game.i18n.localize(data.name),
      img:   data.img
    })).sort((a, b) => a.label.localeCompare(b.label));

    ctx.stages = (system.stages ?? []).map((stage, index) => {
      const activeStatuses = new Set(stage.statuses ?? []);
      return {
        ...stage,
        index,
        effects: (stage.effects ?? []).map((eff, ei) => ({ ...eff, stageIndex: index, effectIndex: ei })),
        statusChoices: allStatuses.map(s => ({ ...s, stageIndex: index, checked: activeStatuses.has(s.id) })),
        effectModeChoices: [
          { value: 0, label: "Custom" },
          { value: 1, label: "Multiply" },
          { value: 2, label: "Add" },
          { value: 3, label: "Downgrade" },
          { value: 4, label: "Override" },
          { value: 5, label: "Upgrade" }
        ]
      };
    });

    ctx.incubationTimingChoices = [
      { value: "encounter", label: "End of Combat (monster attack)" },
      { value: "rest",      label: "Extended Rest (other exposure)" }
    ];

    return ctx;
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    // Add stage (inserts before the last stage)
    html.find(".add-stage-btn").on("click", async () => {
      const stages = foundry.utils.deepClone(this.item.system.stages ?? []);
      const insertAt = Math.max(stages.length - 1, 1);
      stages.splice(insertAt, 0, {
        key:         `stage${stages.length}`,
        label:       `Stage ${stages.length}`,
        description: "",
        isCured:     false,
        isFinal:     false,
        effects:     []
      });
      await this.item.update({ "system.stages": stages });
    });

    // Remove stage
    html.find(".remove-stage-btn").on("click", async ev => {
      const index  = parseInt(ev.currentTarget.dataset.index);
      const stages = (this.item.system.stages ?? []).filter((_, i) => i !== index);
      await this.item.update({ "system.stages": stages });
    });

    // Move stage up
    html.find(".move-stage-up").on("click", async ev => {
      const index  = parseInt(ev.currentTarget.dataset.index);
      if (index <= 0) return;
      const stages = foundry.utils.deepClone(this.item.system.stages ?? []);
      [stages[index - 1], stages[index]] = [stages[index], stages[index - 1]];
      await this.item.update({ "system.stages": stages });
    });

    // Move stage down
    html.find(".move-stage-down").on("click", async ev => {
      const index  = parseInt(ev.currentTarget.dataset.index);
      const stages = foundry.utils.deepClone(this.item.system.stages ?? []);
      if (index >= stages.length - 1) return;
      [stages[index], stages[index + 1]] = [stages[index + 1], stages[index]];
      await this.item.update({ "system.stages": stages });
    });

    // Add effect to a stage
    html.find(".add-effect-btn").on("click", async ev => {
      const stageIndex = parseInt(ev.currentTarget.dataset.stageIndex);
      const stages = foundry.utils.deepClone(this.item.system.stages ?? []);
      if (!stages[stageIndex]) return;
      stages[stageIndex].effects = stages[stageIndex].effects ?? [];
      stages[stageIndex].effects.push({
        label:    "New Effect",
        key:      "",
        mode:     2,
        value:    "0",
        priority: 20
      });
      await this.item.update({ "system.stages": stages });
    });

    // Remove effect from a stage
    html.find(".remove-effect-btn").on("click", async ev => {
      const stageIndex  = parseInt(ev.currentTarget.dataset.stageIndex);
      const effectIndex = parseInt(ev.currentTarget.dataset.effectIndex);
      const stages = foundry.utils.deepClone(this.item.system.stages ?? []);
      stages[stageIndex]?.effects?.splice(effectIndex, 1);
      await this.item.update({ "system.stages": stages });
    });
  }

  /** @override */
  async _updateObject(_event, formData) {
    const expanded = foundry.utils.expandObject(formData);

    // Merge array-keyed stages back into proper arrays
    if (expanded.system?.stages && !Array.isArray(expanded.system.stages)) {
      expanded.system.stages = Object.values(expanded.system.stages).map(stage => {
        if (stage.effects && !Array.isArray(stage.effects)) {
          stage.effects = Object.values(stage.effects);
        }
        return stage;
      });
    }

    // Collect status checkboxes from the DOM (unchecked boxes produce no formData entry).
    // this.element is a jQuery object in ItemSheet, so use .find() and [0] for raw nodes.
    if (expanded.system?.stages) {
      this.element.find(".stage-entry").each((_, stageEl) => {
        const index = parseInt(stageEl.dataset.index);
        if (isNaN(index) || !expanded.system.stages[index]) return;
        const checked = [...stageEl.querySelectorAll(".status-checkbox:checked")]
          .map(cb => cb.value);
        expanded.system.stages[index].statuses = checked;
      });
    }

    return this.item.update(expanded);
  }
}
