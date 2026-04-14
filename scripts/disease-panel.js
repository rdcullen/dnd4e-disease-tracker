import { DiseaseTracker, MODULE_ID } from "./disease-tracker.js";
import { EnduranceCheck }  from "./endurance-check.js";
import { IncubationCheck } from "./incubation-check.js";

/**
 * Injects the Disease Tracker panel into the dnd4e actor sheet (AppV2 / v13).
 */
export class DiseasePanel {

  /**
   * Called from the renderActorSheet4e hook.
   * @param {ActorSheet4e} app
   * @param {HTMLElement}  element
   * @param {object}       context
   */
  static async inject(app, element) {
    const actor = app.actor;
    if (!actor) return;

    // Only inject for Player Character and NPC actor types
    if (!["Player Character", "NPC"].includes(actor.type)) return;

    // Always read diseases from the world actor so we see persisted data even
    // when inject is called with a synthetic token actor reference.
    const worldActor = game.actors.get(actor.id) ?? actor;
    const diseases = DiseaseTracker.getDiseases(worldActor);
    const templateData = {
      diseases: diseases.map(d => ({
        ...d,
        currentStage:     d.stages[d.currentStageIndex],
        isFinal:          !!d.stages[d.currentStageIndex]?.isFinal,
        canImprove:       d.currentStageIndex > 0 && !d.stages[d.currentStageIndex]?.isFinal,
        canWorsen:        d.currentStageIndex < d.stages.length - 1,
        canCheck:         !d.stages[d.currentStageIndex]?.isFinal,
        stageOptions:     d.stages.map((s, i) => ({ index: i, label: s.label, selected: i === d.currentStageIndex })),
        incubationDC:     d.incubationDC ?? 10,
        incubationTiming: d.incubationTiming === "rest" ? "Extended Rest" : "End of Combat"
      })),
      isGM:    game.user.isGM,
      actorId: actor.id
    };

    const panelHtml = await renderTemplate(
      `modules/${MODULE_ID}/templates/disease-panel.hbs`,
      templateData
    );

    // Remove existing panel if re-rendering
    element.querySelector(".disease-tracker-panel")?.remove();

    // Prefer injecting at the top of the effects tab
    const effectsTab = element.querySelector('section.tab[data-tab="effects"]');
    if (effectsTab) {
      effectsTab.insertAdjacentHTML("afterbegin", panelHtml);
    } else {
      // Fallback: append to the sheet body
      const body = element.querySelector(".section--tabs-content, .sheet-body, .window-content");
      if (body) body.insertAdjacentHTML("beforeend", panelHtml);
    }

    this._bindEvents(app, element, actor);
  }

  static _bindEvents(app, element, actor) {
    const panel = element.querySelector(".disease-tracker-panel");
    if (!panel) return;

    // Add disease (GM only)
    panel.querySelector(".disease-add-btn")?.addEventListener("click", async () => {
      await this._openDiseaseSelector(actor);
      app.render();
    });

    // Check all diseases — route each to the appropriate check type
    panel.querySelector(".disease-check-all-btn")?.addEventListener("click", async () => {
      const diseases   = DiseaseTracker.getDiseases(actor);
      const incubating = diseases.filter(d => DiseaseTracker.isIncubating(d));
      const active     = diseases.filter(d => !DiseaseTracker.isIncubating(d) && !DiseaseTracker.isFinal(d));
      if (incubating.length) await IncubationCheck.prompt(actor, incubating, "manual");
      if (active.length)     await EnduranceCheck.prompt(actor, active, "manual");
      app.render();
    });

    // Per-disease buttons
    panel.querySelectorAll(".disease-entry").forEach(entry => {
      const diseaseId = entry.dataset.diseaseId;

      entry.querySelector(".disease-check-btn")?.addEventListener("click", async () => {
        const diseases = DiseaseTracker.getDiseases(actor);
        const disease  = diseases.find(d => d.id === diseaseId);
        if (!disease) return;
        if (DiseaseTracker.isIncubating(disease)) {
          await IncubationCheck.prompt(actor, [disease], "manual");
        } else {
          await EnduranceCheck.prompt(actor, [disease], "manual");
        }
        app.render();
      });

      entry.querySelector(".disease-improve-btn")?.addEventListener("click", async () => {
        await DiseaseTracker.advanceStage(actor, diseaseId, -1);
        app.render();
      });

      entry.querySelector(".disease-worsen-btn")?.addEventListener("click", async () => {
        await DiseaseTracker.advanceStage(actor, diseaseId, 1);
        app.render();
      });

      entry.querySelector(".disease-remove-btn")?.addEventListener("click", async () => {
        const confirmed = await foundry.applications.api.DialogV2.confirm({
          window: { title: "Remove Disease" },
          content: "<p>Remove this disease from the character?</p>",
          yes: { label: "Remove", icon: "fas fa-trash" }
        });
        if (confirmed) {
          await DiseaseTracker.removeDisease(actor, diseaseId);
          app.render();
        }
      });

      entry.querySelector(".disease-stage-select")?.addEventListener("change", async ev => {
        const idx = parseInt(ev.currentTarget.value);
        await DiseaseTracker.setStage(actor, diseaseId, idx);
        app.render();
      });
    });
  }

  static async _openDiseaseSelector(actor) {
    // Gather diseases from compendium + world items
    const allDiseases = [];

    const pack = game.packs.get(`${MODULE_ID}.diseases`);
    if (pack) {
      const docs = await pack.getDocuments();
      allDiseases.push(...docs);
    }
    game.items.filter(i => i.type === `${MODULE_ID}.disease`).forEach(i => allDiseases.push(i));

    if (!allDiseases.length) {
      ui.notifications.warn("No diseases found in compendium or world items. Create a disease item first.");
      return;
    }

    const options = allDiseases
      .map(d => `<option value="${d.uuid}">${d.name} (Lv. ${d.system?.level ?? "?"})</option>`)
      .join("");

    const content = `
      <form>
        <div class="form-group">
          <label>Disease:</label>
          <select name="diseaseUuid">${options}</select>
        </div>
      </form>`;

    let selectedUuid = null;

    await foundry.applications.api.DialogV2.wait({
      window:      { title: "Add Disease" },
      content,
      rejectClose: false,
      buttons: [
        {
          action:   "add",
          label:    "Add",
          icon:     "fas fa-plus",
          default:  true,
          callback: (_event, _button, dialog) => {
            selectedUuid = dialog.element.querySelector('[name="diseaseUuid"]')?.value ?? null;
          }
        },
        { action: "cancel", label: "Cancel", icon: "fas fa-times" }
      ]
    });

    if (selectedUuid) {
      const item = await fromUuid(selectedUuid);
      // Diseases added manually always use "rest" timing — incubation save at next Extended Rest
      if (item) await DiseaseTracker.addDisease(actor, item, "rest");
    }
  }
}
