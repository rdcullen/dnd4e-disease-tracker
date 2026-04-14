import { DiseaseTracker, MODULE_ID } from "./disease-tracker.js";

/**
 * Handles endurance check prompts, automation, and result processing.
 */
export class EnduranceCheck {

  /**
   * Show the endurance check dialog for one or more diseases on an actor.
   * @param {Actor}  actor
   * @param {Array}  diseases   - Array of disease records (from DiseaseTracker.getDiseases)
   * @param {string} reason     - "encounter" | "rest" | "manual"
   */
  static async prompt(actor, diseases, reason = "manual") {
    if (!diseases.length) return;

    const reasonLabels = {
      encounter: "end of combat",
      rest:      "extended rest",
      manual:    "manual check"
    };

    const globalMode     = game.settings.get(MODULE_ID, "defaultCheckMode");
    const shouldAutomate = diseases.some(d => d.automateCheck) || globalMode === "automate";

    const rows = diseases.map(d => {
      const stage = d.stages[d.currentStageIndex];
      return `<tr data-disease-id="${d.id}">
        <td><strong>${d.name}</strong></td>
        <td>${stage?.label ?? "—"}</td>
        <td>${d.improveDC}</td>
        <td>${d.maintainDC}</td>
      </tr>`;
    }).join("");

    const endBonus = actor.system?.skills?.end?.total ?? 0;
    const formula  = endBonus >= 0 ? `1d20 + ${endBonus}` : `1d20 - ${Math.abs(endBonus)}`;

    const manualInput = shouldAutomate ? "" : `
      <div class="form-group disease-manual-roll">
        <label>Endurance Result:</label>
        <input type="number" name="checkResult" class="check-result-input" min="1" max="50" value="" />
        <button type="button" class="disease-roll-btn" title="Roll ${formula}">
          <i class="fas fa-dice-d20"></i> Roll (${formula})
        </button>
      </div>`;

    const content = `
      <div class="disease-check-dialog">
        <p class="disease-check-reason"><em>Endurance check required at ${reasonLabels[reason]}.</em></p>
        <table class="disease-check-table">
          <thead>
            <tr>
              <th>Disease</th><th>Current Stage</th>
              <th>Improve DC</th><th>Maintain DC</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        ${shouldAutomate
          ? `<p class="hint">Rolls will be made automatically using Endurance (${formula}).</p>`
          : `<p class="hint">Enter your Endurance check result or click Roll.</p>`}
        ${manualInput}
      </div>`;

    if (!shouldAutomate) {
      Hooks.once("renderDialogV2", (_app, html) => {
        html.querySelector(".disease-roll-btn")?.addEventListener("click", async () => {
          const roll = await EnduranceCheck._rollEndurance(actor, formula);
          if (roll) {
            const input = html.querySelector(".check-result-input");
            if (input) input.value = roll.total;
          }
        });
      });
    }

    return foundry.applications.api.DialogV2.wait({
      window:      { title: `Endurance Check — ${actor.name}` },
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
            await EnduranceCheck._processChecks(actor, diseases, dialog.element, shouldAutomate, formula);
          }
        },
        {
          action: "skip",
          label:  "Skip",
          icon:   "fas fa-times"
        }
      ],
      rejectClose: false
    });
  }

  // ─── Internal ────────────────────────────────────────────────────────────────

  static async _rollEndurance(actor, formula) {
    try {
      const roll = new Roll(formula);
      await roll.evaluate();
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor }),
        flavor:  "Endurance Check (Disease)"
      });
      return roll;
    } catch (e) {
      console.error(`${MODULE_ID} | Endurance roll failed:`, e);
      return null;
    }
  }

  static async _processChecks(actor, diseases, el, automate, formula) {
    let total;

    if (automate) {
      const roll = await this._rollEndurance(actor, formula);
      total = roll?.total ?? 0;
    } else {
      total = parseInt(el.querySelector(".check-result-input")?.value) || 0;
    }

    for (const disease of diseases) {
      let outcomeHtml;

      if (total >= disease.improveDC) {
        outcomeHtml = `<span class="outcome-improve">✔ Improved! (${total} ≥ DC ${disease.improveDC})</span>`;
        await DiseaseTracker.advanceStage(actor, disease.id, -1);
      } else if (total >= disease.maintainDC) {
        outcomeHtml = `<span class="outcome-maintain">~ Maintained (${total} ≥ DC ${disease.maintainDC})</span>`;
      } else {
        outcomeHtml = `<span class="outcome-worsen">✘ Worsened! (${total} < DC ${disease.maintainDC})</span>`;
        await DiseaseTracker.advanceStage(actor, disease.id, 1);
      }

      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content: `<div class="disease-check-result">
          <strong>${disease.name}</strong> — Endurance Check<br>
          ${outcomeHtml}
        </div>`
      });
    }
  }
}
