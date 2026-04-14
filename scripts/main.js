/**
 * D&D 4e Disease Tracker — Main Entry Point
 *
 * Foundry VTT v13 | dnd4e system
 */

import { DiseaseDataModel }      from "./disease-data-model.js";
import { DiseaseSheet }          from "./disease-sheet.js";
import { DiseaseTracker, MODULE_ID } from "./disease-tracker.js";
import { DiseasePanel }          from "./disease-panel.js";
import { EnduranceCheck }        from "./endurance-check.js";
import { IncubationCheck }       from "./incubation-check.js";
import { DEFAULT_DISEASES }      from "./default-diseases.js";
import { DiseaseAttackEffect }   from "./disease-attack-effect.js";

// ─── Init ─────────────────────────────────────────────────────────────────────

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | Initializing D&D 4e Disease Tracker`);

  // Register the custom Disease item subtype data model
  CONFIG.Item.dataModels[`${MODULE_ID}.disease`] = DiseaseDataModel;

  // Register the Disease item sheet
  Items.registerSheet(MODULE_ID, DiseaseSheet, {
    types:       [`${MODULE_ID}.disease`],
    makeDefault: true,
    label:       "Disease Sheet"
  });

  // World settings
  game.settings.register(MODULE_ID, "defaultCheckMode", {
    name:    "Default Endurance Check Mode",
    hint:    "Whether endurance checks for disease are automated (auto-roll) or just reminders.",
    scope:   "world",
    config:  true,
    type:    String,
    choices: { remind: "Remind Only", automate: "Automate Rolls" },
    default: "remind"
  });

  // Register disease-on-hit attack effect hooks
  DiseaseAttackEffect.init();

  // Handlebars helpers
  Handlebars.registerHelper("dt_eq",   (a, b) => a === b);
  Handlebars.registerHelper("dt_gte",  (a, b) => a >= b);
  Handlebars.registerHelper("dt_add",  (a, b) => a + b);
  Handlebars.registerHelper("dt_range", n => Array.from({ length: n }, (_, i) => i));
});

// ─── Setup — runs after all init hooks, safe to set typeLabels ───────────────

Hooks.once("setup", () => {
  // CONFIG.Item.typeLabels is read by Foundry's createDialog() to populate the
  // Type dropdown. Setting it here (after the system's init) prevents it being
  // overwritten. localize() passes the value through i18n; since "Disease" is
  // not a translation key it is returned as-is, which is what we want.
  CONFIG.Item.typeLabels[`${MODULE_ID}.disease`] = "Disease";
});

// DOM-level fallback: the Create Item dialog in Foundry v13 uses DialogV2
// which fires renderDialogV2, not renderDialog. Directly rewrite the option text.
Hooks.on("renderDialogV2", (_dialog, html) => {
  const el = html instanceof HTMLElement ? html : html[0];
  el?.querySelectorAll(`option[value="${MODULE_ID}.disease"]`)
    .forEach(opt => { opt.textContent = "Disease"; });
});

// ─── Ready ────────────────────────────────────────────────────────────────────

Hooks.once("ready", async () => {
  // Expose public API — reseedCompendium() is a dev-time helper, not called automatically.
  game[MODULE_ID] = { DiseaseTracker, EnduranceCheck, IncubationCheck, MODULE_ID, reseedCompendium };

  // Wrap Actor4e.longRest using libWrapper.
  // On Extended Rest two things happen in sequence:
  //   1. Incubating diseases with incubationTiming "rest" make their Saving Throw.
  //   2. All non-incubating (active) diseases make their Endurance check.
  if (typeof libWrapper !== "undefined") {
    libWrapper.register(
      MODULE_ID,
      "CONFIG.Actor.documentClass.prototype.longRest",
      async function (wrapped, ...args) {
        const result = await wrapped(...args);
        if (game.user.isGM) {
          const allDiseases = DiseaseTracker.getDiseases(this);

          // Diseases currently in incubation that check at Extended Rest
          const incubating = allDiseases.filter(d =>
            DiseaseTracker.isIncubating(d) && d.incubationTiming === "rest"
          );
          if (incubating.length) await IncubationCheck.prompt(this, incubating, "rest");

          // Diseases already past incubation when the rest began.
          // Exclude any disease that just went through an incubation check above —
          // if the save failed it advanced to Initial stage but should NOT also
          // trigger a progression check until the next Extended Rest.
          const incubatingIds = new Set(incubating.map(d => d.id));
          const progressing = allDiseases.filter(d =>
            !DiseaseTracker.isIncubating(d) &&
            !DiseaseTracker.isFinal(d) &&
            !incubatingIds.has(d.id)
          );
          if (progressing.length) await EnduranceCheck.prompt(this, progressing, "rest");
        }
        return result;
      },
      "WRAPPER"
    );
    console.log(`${MODULE_ID} | Registered libWrapper hook on Actor4e.prototype.longRest`);
  } else {
    console.warn(`${MODULE_ID} | libWrapper not found — rest-timing disease checks will not fire. Please install the libWrapper module.`);
  }

});

// ─── Panel Injection (Character Sheet) ────────────────────────────────────────

Hooks.on("renderActorSheet4e", (app, element) => {
  DiseasePanel.inject(app, element).catch(err =>
    console.error(`${MODULE_ID} | Panel injection failed:`, err)
  );
});

// Catch all actor sheets — the dnd4e PC sheet fires a class-specific hook
// (e.g. renderActorSheet4eCharacter) that does not bubble to renderActorSheet4e.
Hooks.on("renderActorSheet", (app, html) => {
  if (app.actor?.system?.skills?.end !== undefined) {
    const element = html instanceof HTMLElement ? html : html[0];
    DiseasePanel.inject(app, element).catch(err =>
      console.error(`${MODULE_ID} | Panel injection failed:`, err)
    );
  }
});

// ─── Reactive sheet refresh ────────────────────────────────────────────────────
// Whenever our flags change on an actor (disease added, removed, stage changed),
// re-render any open sheet for that actor. This is more reliable than calling
// actor.sheet.render() from inside the tracker, which fails for token actors
// whose sheet property may not resolve to the currently visible sheet.

Hooks.on("updateActor", (actor, changes) => {
  if (!foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) return;
  Object.values(ui.windows).forEach(app => {
    const appActor = app.actor ?? app.object;
    if (appActor?.id === actor.id && app.rendered) app.render();
  });
});

// ─── Combat End — Trigger Encounter Checks ────────────────────────────────────
// Only incubating diseases with incubationTiming "encounter" check here.
// Progression checks always happen on Extended Rest, never at combat end.

Hooks.on("deleteCombat", async combat => {
  if (!game.user.isGM) return;

  const actorsSeen = new Set();

  for (const combatant of combat.combatants.contents) {
    const actor = combatant.actor;
    if (!actor || actorsSeen.has(actor.id)) continue;
    actorsSeen.add(actor.id);

    const incubating = DiseaseTracker.getDiseases(actor).filter(d =>
      DiseaseTracker.isIncubating(d) && d.incubationTiming === "encounter"
    );
    if (incubating.length) await IncubationCheck.prompt(actor, incubating, "encounter");
  }
});

// ─── Compendium Seeding ───────────────────────────────────────────────────────
// Development helper — call once from the browser console to populate the
// compendium, then ship the resulting LDB files with the module.
//
// Usage (browser console, logged in as GM):
//   await game["dnd4e-disease-tracker"].reseedCompendium()

async function reseedCompendium() {
  if (!game.user.isGM) {
    ui.notifications.warn("Only the GM can reseed the compendium.");
    return;
  }

  const pack = game.packs.get(`${MODULE_ID}.diseases`);
  if (!pack) {
    console.error(`${MODULE_ID} | Pack "dnd4e-disease-tracker.diseases" not found.`);
    return;
  }

  await pack.configure({ locked: false });

  const existing = await pack.getDocuments();
  if (existing.length > 0) {
    await pack.documentClass.deleteDocuments(
      existing.map(i => i.id),
      { pack: pack.collection }
    );
    console.log(`${MODULE_ID} | Removed ${existing.length} existing entries.`);
  }

  for (const diseaseData of DEFAULT_DISEASES) {
    await Item.create(diseaseData, { pack: pack.collection });
  }
  console.log(`${MODULE_ID} | Seeded ${DEFAULT_DISEASES.length} diseases into compendium.`);

  await pack.configure({ locked: true });
  ui.notifications.info(`D&D 4e Disease Tracker | Compendium seeded with ${DEFAULT_DISEASES.length} diseases.`);
}
