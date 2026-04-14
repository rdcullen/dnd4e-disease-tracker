import { DiseaseTracker, MODULE_ID } from "./disease-tracker.js";

/**
 * Handles the incubation saving throw for diseases in their Incubation stage.
 *
 * Mechanics (D&D 4e):
 *   - The check is a standard Saving Throw (1d20 + save bonuses).
 *   - Pass (≥ incubationDC): disease does not take hold → advance toward Cured.
 *   - Fail (< incubationDC): disease takes hold → advance to Initial Effect.
 */
export class IncubationCheck {

  static async prompt(actor, diseases, reason = "encounter") {
    if (!diseases.length) return;

    const reasonLabels = {
      encounter: "end of combat",
      rest:      "extended rest"
    };

    const globalMode     = game.settings.get(MODULE_ID, "defaultCheckMode");
    const shouldAutomate = diseases.some(d => d.automateCheck) || globalMode === "automate";

    const rows = diseases.map(d => `
      <tr data-disease-id="${d.id}">
        <td><strong>${d.name}</strong></td>
        <td>${d.incubationDC ?? 10}</td>
      </tr>`).join("");

    const saveBonus   = actor.system?.details?.savingThrowBonus ?? 0;
    const saveFormula = saveBonus >= 0 ? `1d20 + ${saveBonus}` : `1d20 - ${Math.abs(saveBonus)}`;

    const manualInput = shouldAutomate ? "" : `
      <div class="form-group disease-manual-roll">
        <label>Saving Throw Result:</label>
        <input type="number" name="checkResult" class="check-result-input" min="1" max="30" value="" />
        <button type="button" class="disease-roll-btn">Roll (${saveFormula})</button>
      </div>`;

    const content = `
      <div class="disease-check-dialog">
        <p class="disease-check-reason"><em>Incubation saving throw required at ${reasonLabels[reason]}.</em></p>
        <p class="hint">Pass (≥ DC): disease does not take hold. Fail (&lt; DC): disease progresses to Initial Effect.</p>
        <table class="disease-check-table">
          <thead><tr><th>Disease</th><th>Save DC</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${shouldAutomate
          ? `<p class="hint">Saving throw will be rolled automatically (${saveFormula}).</p>`
          : `<p class="hint">Enter the result or click Roll.</p>`}
        ${manualInput}
      </div>`;

    // Bind the Roll button once the dialog renders. renderDialogV2 passes a
    // genuine HTMLElement as its second argument — more reliable than the
    // render option callback whose argument type varies across AppV2 versions.
    if (!shouldAutomate) {
      Hooks.once("renderDialogV2", (_app, html) => {
        html.querySelector(".disease-roll-btn")?.addEventListener("click", async () => {
          const roll = await IncubationCheck._rollSave(actor, saveFormula);
          if (roll) {
            const input = html.querySelector(".check-result-input");
            if (input) input.value = roll.total;
          }
        });
      });
    }

    return foundry.applications.api.DialogV2.wait({
      window:      { title: `Incubation Saving Throw — ${actor.name}` },
      content,
      rejectClose: false,
      buttons: [
        {
          action:   "apply",
          label:    shouldAutomate ? "Roll & Apply" : "Apply",
          icon:     shouldAutomate ? "fas fa-dice-d20" : "fas fa-check",
          default:  true,
          callback: async (_event, _button, dialog) => {
            // Third arg is the DialogV2 application instance; .element is the HTMLElement
            await IncubationCheck._processChecks(actor, diseases, dialog.element, shouldAutomate, saveFormula);
          }
        },
        {
          action:   "skip",
          label:    "Skip",
          icon:     "fas fa-times"
        }
      ]
    });
  }

  // ─── Internal ────────────────────────────────────────────────────────────────

  static async _rollSave(actor, formula) {
    try {
      const roll = new Roll(formula);
      await roll.evaluate();
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor }),
        flavor:  "Incubation Saving Throw"
      });
      return roll;
    } catch (e) {
      console.error(`${MODULE_ID} | Incubation save roll failed:`, e);
      return null;
    }
  }

  static async _processChecks(actor, diseases, html, automate, formula) {
    let total;

    if (automate) {
      const roll = await this._rollSave(actor, formula);
      total = roll?.total ?? 0;
    } else {
      total = parseInt(html.querySelector(".check-result-input")?.value) || 0;
    }

    for (const disease of diseases) {
      const dc = disease.incubationDC ?? 10;

      if (total >= dc) {
        // Passed — disease never takes hold; remove it entirely.
        await DiseaseTracker.removeDisease(actor, disease.id);
        await ChatMessage.create({
          speaker: ChatMessage.getSpeaker({ actor }),
          content: `<div class="disease-check-result">
            <strong>${disease.name}</strong> — Incubation Saving Throw<br>
            <span class="outcome-improve">✔ Saved! (${total} ≥ DC ${dc}) — Disease does not take hold.</span>
          </div>`
        });
      } else {
        // Failed — advance to Initial Effect (the first non-incubation stage).
        await DiseaseTracker.advanceStage(actor, disease.id, 1);
        await ChatMessage.create({
          speaker: ChatMessage.getSpeaker({ actor }),
          content: `<div class="disease-check-result">
            <strong>${disease.name}</strong> — Incubation Saving Throw<br>
            <span class="outcome-worsen">✘ Failed! (${total} &lt; DC ${dc}) — Disease takes hold.</span>
          </div>`
        });
      }
    }
  }
}
