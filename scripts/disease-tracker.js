/**
 * Core logic for tracking diseases on actors.
 * Disease state is stored in actor flags under MODULE_ID.
 */

export const MODULE_ID = "dnd4e-disease-tracker";

export class DiseaseTracker {

  /**
   * Resolve to the persistent world actor document.
   * Token actors (synthetic) share actor.id with the world actor but are
   * separate in-memory objects — flag writes on them don't persist to the DB.
   */
  static _world(actor) {
    return game.actors.get(actor.id) ?? actor;
  }

  /** @returns {Array} Array of active disease records for the actor */
  static getDiseases(actor) {
    return this._world(actor).getFlag(MODULE_ID, "diseases") ?? [];
  }

  /**
   * Add a disease to an actor, always starting at the Incubation stage.
   * @param {Actor}  actor
   * @param {Item}   diseaseItem       - A disease-type Item document
   * @param {string} incubationTiming  - "encounter" (monster attack) | "rest" (other exposure)
   */
  static async addDisease(actor, diseaseItem, incubationTiming = "encounter") {
    actor = this._world(actor);
    const diseases = this.getDiseases(actor);

    // Prevent duplicate diseases of the same item
    if (diseases.some(d => d.itemUuid === diseaseItem.uuid)) {
      ui.notifications.warn(`${actor.name} already has ${diseaseItem.name}.`);
      return null;
    }

    const sys = diseaseItem.system;

    // Find the incubation stage; fall back to stage 1 if none is marked
    const incubationIndex = sys.stages.findIndex(s => s.isIncubation);
    const startStageIndex = incubationIndex >= 0 ? incubationIndex : Math.min(1, sys.stages.length - 1);

    const record = {
      id:                    foundry.utils.randomID(),
      itemUuid:              diseaseItem.uuid,
      name:                  diseaseItem.name,
      img:                   diseaseItem.img ?? "icons/svg/biohazard.svg",
      currentStageIndex:     startStageIndex,
      // JSON round-trip ensures plain objects — deepClone skips prototype getters
      // which TypeDataModel may use for schema fields like isCured.
      stages:                JSON.parse(JSON.stringify(sys.stages ?? [])),
      improveDC:             sys.improveDC,
      maintainDC:            sys.maintainDC,
      incubationDC:          sys.incubationDC ?? 10,
      incubationTiming,
      automateCheck:         sys.automateCheck,
      contractedOn:          new Date().toISOString(),
      pendingEncounterCheck: !!(game.combat?.active)
    };

    const updated = [...diseases, record];
    await actor.setFlag(MODULE_ID, "diseases", updated);

    await this._applyStageEffects(actor, record);
    await this._addDiseasedCondition(actor, record);

    ui.notifications.warn(`${actor.name} has contracted ${diseaseItem.name}!`);
    return record;
  }

  /**
   * Remove a disease from an actor entirely (cured or DM override).
   */
  static async removeDisease(actor, diseaseId) {
    actor = this._world(actor);
    const diseases = this.getDiseases(actor);
    const record = diseases.find(d => d.id === diseaseId);
    if (!record) return;

    await this._removeStageEffects(actor, record);
    await this._removeDiseasedCondition(actor, record);

    await DiseaseTracker._saveDiseasesRemove(actor, diseases, diseaseId);
    ui.notifications.info(`${record.name} removed from ${actor.name}.`);
    if (actor.sheet?.rendered) actor.sheet.render();
  }

  /**
   * Advance or improve a disease by `delta` stages (+1 = worsen, -1 = improve).
   * Arriving at the Incubation stage (isIncubation: true) while coming from a
   * non-incubation stage means the disease has been overcome — remove it.
   * Passing the incubation saving throw removes the disease directly via
   * removeDisease() rather than this method (since you cannot advance past index 0).
   */
  static async advanceStage(actor, diseaseId, delta) {
    actor = this._world(actor);
    const diseases = this.getDiseases(actor);
    const record = diseases.find(d => d.id === diseaseId);
    if (!record) return;

    const oldIndex = record.currentStageIndex;
    const newIndex = Math.clamp(oldIndex + delta, 0, record.stages.length - 1);
    if (newIndex === oldIndex) return;

    // Remove current stage effects before changing
    await this._removeStageEffects(actor, record);

    record.currentStageIndex = newIndex;
    const newStage = record.stages[newIndex];

    // Arriving at an Incubation-marked stage from a later stage means recovery.
    if (newStage?.isIncubation) {
      await this.removeDisease(actor, diseaseId);
      ui.notifications.info(`${actor.name} has recovered from ${record.name}!`);
      return;
    }

    await this._applyStageEffects(actor, record);
    await actor.setFlag(MODULE_ID, "diseases", diseases);

    const dirLabel = delta > 0 ? "worsened" : "improved";
    ui.notifications.warn(`${actor.name}'s ${record.name} has ${dirLabel} to ${newStage?.label}.`);
  }

  /**
   * Set a disease to a specific stage index (GM override).
   */
  static async setStage(actor, diseaseId, stageIndex) {
    actor = this._world(actor);
    const diseases = this.getDiseases(actor);
    const record = diseases.find(d => d.id === diseaseId);
    if (!record) return;
    const delta = stageIndex - record.currentStageIndex;
    if (delta !== 0) await this.advanceStage(actor, diseaseId, delta);
  }

  // ─── Internal Helpers ───────────────────────────────────────────────────────

  static async _applyStageEffects(actor, record) {
    const stage = record.stages[record.currentStageIndex];
    if (!stage) return;

    const toCreate = [];

    // ── Attribute-change effect ──────────────────────────────────────────────
    // One AE carries the mechanical changes (attack penalties, damage mods, etc.)
    if (stage.effects?.length > 0) {
      toCreate.push({
        name:    `${record.name}: ${stage.label}`,
        icon:    record.img,
        origin:  `Disease.${record.id}`,
        flags: {
          dnd4e:       { effectData: { durationType: "" } },
          [MODULE_ID]: { diseaseId: record.id, stageKey: stage.key, isChanges: true }
        },
        changes: stage.effects.map(c => ({
          key:      c.key,
          mode:     c.mode,
          value:    c.value,
          priority: c.priority
        })),
        disabled: false,
        duration: {}
      });
    }

    // ── Status / condition effects ───────────────────────────────────────────
    // Each status needs its own AE built by spreading the matching CONFIG.statusEffects
    // entry. This causes ActiveEffect4e's constructor to see data.id and move it into
    // flags.core.statusId, which is what the dnd4e system uses to link an AE to the
    // token HUD icon. Without this, the icon never appears on the canvas token.
    for (const statusId of (stage.statuses ?? [])) {
      const statusConfig = CONFIG.statusEffects.find(e => e.id === statusId);
      if (!statusConfig) {
        console.warn(`${MODULE_ID} | Unknown status "${statusId}" on ${record.name} — skipping`);
        continue;
      }
      toCreate.push({
        ...statusConfig,          // includes id: statusId → constructor → flags.core.statusId
        name:    `${record.name}: ${stage.label} (${statusConfig.name ?? statusId})`,
        origin:  `Disease.${record.id}`,
        flags: {
          dnd4e:       { effectData: { durationType: "" } },
          [MODULE_ID]: { diseaseId: record.id, stageKey: stage.key, isStatus: true, statusId }
        },
        statuses: [statusId],
        changes:  [],
        disabled: false,
        duration: {}
      });
    }

    if (toCreate.length) await actor.createEmbeddedDocuments("ActiveEffect", toCreate);
  }

  static async _removeStageEffects(actor, record) {
    const toRemove = actor.effects
      .filter(e => {
        const f = e.flags?.[MODULE_ID];
        return f?.diseaseId === record.id && !f?.isCondition;
      })
      .map(e => e.id);
    if (toRemove.length) await actor.deleteEmbeddedDocuments("ActiveEffect", toRemove);
  }

  static async _addDiseasedCondition(actor, record) {
    const existing = actor.effects.find(e => e.flags?.[MODULE_ID]?.conditionFor === record.id);
    if (existing) return;

    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name:     `Diseased: ${record.name}`,
      icon:     "icons/svg/biohazard.svg",
      origin:   `Disease.${record.id}`,
      flags: {
        dnd4e:      { effectData: { durationType: "" } },
        [MODULE_ID]: { diseaseId: record.id, conditionFor: record.id, isCondition: true }
      },
      changes:  [],
      statuses: ["diseased"],
      disabled: false,
      duration: {}
    }]);
  }

  static async _removeDiseasedCondition(actor, record) {
    const condition = actor.effects.find(e => e.flags?.[MODULE_ID]?.conditionFor === record.id);
    if (condition) await condition.delete();
  }

  /** Returns true if the disease record is currently in its Incubation stage. */
  static isIncubating(record) {
    return !!record.stages[record.currentStageIndex]?.isIncubation;
  }

  /** Returns true if the disease record is currently at its Final stage. */
  static isFinal(record) {
    return !!record.stages[record.currentStageIndex]?.isFinal;
  }

  /**
   * Remove one disease from the actor's flag array and persist.
   *
   * Foundry's recursive mergeObject treats an empty array [] as "nothing to
   * merge" — setting a flag to [] does NOT clear the existing stored array.
   * We work around this by calling unsetFlag (which deletes the key entirely)
   * when the result would be empty; getDiseases() falls back to [] on read.
   */
  static async _saveDiseasesRemove(actor, diseases, diseaseId) {
    const remaining = diseases.filter(d => d.id !== diseaseId);
    const target = this._world(actor);
    if (remaining.length === 0) {
      await target.unsetFlag(MODULE_ID, "diseases");
    } else {
      await target.setFlag(MODULE_ID, "diseases", remaining);
    }
  }
}
