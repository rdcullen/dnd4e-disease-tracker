import { DiseaseTracker, MODULE_ID } from "./disease-tracker.js";

/**
 * Handles the "Apply Disease on Hit" feature.
 *
 * How it works:
 *   When the dnd4e system copies a power's Active Effect onto a hit target it:
 *     a) Creates the AE on the target actor  →  fires createActiveEffect hook
 *     b) Stores the original effect's UUID in the new AE as `changesID`
 *
 *   We use createActiveEffect to detect this, then follow changesID back to
 *   the original effect on the power to read our diseaseUuid flag.
 *
 *   The dnd4e.rollAttack hook is kept as a secondary path for the case where
 *   the system uses automatic effect application mode.
 */
export class DiseaseAttackEffect {

  static init() {
    Hooks.on("renderActiveEffectConfig", DiseaseAttackEffect._onRenderEffectConfig);
    Hooks.on("dnd4e.rollAttack",         DiseaseAttackEffect._onRollAttack);
    Hooks.on("createActiveEffect",       DiseaseAttackEffect._onCreateActiveEffect);
  }

  // ── Effect Config Sheet Injection ──────────────────────────────────────────

  static async _onRenderEffectConfig(app, html, _data) {
    const effect = app.document ?? app.object;
    if (!effect) return;

    const parent = effect.parent;
    if (!parent || parent.documentName !== "Item") return;
    if (parent.type !== "power") return;

    const el = html instanceof HTMLElement ? html : html[0];
    if (!el) return;

    // Replace any prior injection so re-renders stay fresh
    el.querySelector(".dt-disease-on-hit")?.remove();

    const diseases = await DiseaseAttackEffect._getAllDiseases();
    if (!diseases.length) return;

    const currentUuid = effect.flags?.[MODULE_ID]?.diseaseUuid ?? "";
    const optionHtml = [
      `<option value="">— None —</option>`,
      ...diseases.map(d =>
        `<option value="${d.uuid}" ${currentUuid === d.uuid ? "selected" : ""}>`
        + `${d.name} (Lv. ${d.system?.level ?? "?"})</option>`
      )
    ].join("");

    // Build as an element so we can control display before inserting
    const section = document.createElement("div");
    section.className = "form-group dt-disease-on-hit";
    section.style.cssText = "display:none;border-top:1px solid #b08030;padding-top:8px;margin-top:8px;";
    section.innerHTML = `
      <label><i class="fas fa-biohazard"></i> Apply Disease on Hit</label>
      <div class="form-fields">
        <select class="dt-disease-uuid-select">${optionHtml}</select>
      </div>
      <p class="hint">
        Select a disease to apply to hit targets when this effect triggers.
        Set <em>Affect Targets</em> to <strong>Hit</strong> (or <em>Hit or Miss</em>).
        The disease is added at the Incubation stage with encounter timing.
      </p>`;

    const footer = el.querySelector(".form-footer, footer");
    if (footer) footer.insertAdjacentElement("beforebegin", section);
    else         el.appendChild(section);

    section.querySelector(".dt-disease-uuid-select")?.addEventListener("change", async ev => {
      const uuid = ev.currentTarget.value || null;
      try {
        await effect.setFlag(MODULE_ID, "diseaseUuid", uuid);
      } catch (err) {
        console.error(`${MODULE_ID} | Could not save diseaseUuid flag:`, err);
      }
    });

    // ── Visibility: show only on Details/Changes tab AND when Disease keyword set ──

    const updateVisibility = () => {
      const tabOk  = DiseaseAttackEffect._isRelevantTab(el);
      const kwOk   = DiseaseAttackEffect._hasDiseaseKeyword(el, effect);
      section.style.display = (tabOk && kwOk) ? "" : "none";
    };

    updateVisibility();

    // Re-check on tab navigation clicks (after Foundry updates the active class)
    el.querySelectorAll("a[data-action='tab']").forEach(btn => {
      btn.addEventListener("click", () => requestAnimationFrame(updateVisibility));
    });

    // Re-check when keyword chips are added or removed from the tags container
    const tagsContainer = el.querySelector("multi-select .tags, .input-element-tags");
    if (tagsContainer) {
      new MutationObserver(updateVisibility).observe(tagsContainer, { childList: true });
    }
  }

  /** Returns true when the currently active tab is Details or Changes. */
  static _isRelevantTab(el) {
    const activeTab = (
      el.querySelector("nav.sheet-tabs a.active, a[data-action='tab'].active")?.dataset?.tab ?? ""
    ).toLowerCase();
    // If no tab system is detected, default to showing the section
    if (!activeTab) return true;
    return activeTab === "details" || activeTab === "changes";
  }

  /** Returns true when the "Disease" keyword is present on the effect. */
  static _hasDiseaseKeyword(el, effect) {
    // Check live DOM first — the tag chip is present before/after saves
    if (el.querySelector('.tag[data-key="disease"]')) return true;

    // Fallback: check saved flag data (flags.dnd4e.keywords is an array of value strings)
    const keywords = effect.flags?.dnd4e?.keywords;
    if (Array.isArray(keywords) && keywords.includes("disease")) return true;

    return false;
  }

  // ── Path A: dnd4e.rollAttack hook ───────────────────────────────────────────
  // Fires after attack resolution. targetData.targetHit may be empty for
  // single-target manual rolls — Path B covers that case.

  static async _onRollAttack(item, targetData, _speaker) {
    const effects = item?.effects
      ? (typeof item.effects[Symbol.iterator] === "function" ? [...item.effects] : [])
      : [];

    const hitTokens = targetData?.targetHit ?? [];
    if (!hitTokens.length || !effects.length) return;

    const uuids = DiseaseAttackEffect._collectDiseaseUuids(effects, ["hit", "hitOrMiss"]);
    if (!uuids.length) return;

    console.log(`${MODULE_ID} | rollAttack path: applying diseases`, uuids, "to", hitTokens.length, "target(s)");
    await DiseaseAttackEffect._applyDiseasesToTokens(hitTokens, uuids);
  }

  // ── Path B: createActiveEffect hook ────────────────────────────────────────
  // The dnd4e system applies a power's effects to the target actor by creating
  // new AE documents on that actor. Each new AE carries a `changesID` field
  // containing the UUID of the original effect on the power item.
  // We follow that link back to read our diseaseUuid flag.

  static async _onCreateActiveEffect(effect, _options, _userId) {
    if (!game.user.isGM) return;

    // Must be on an actor (the hit target), not on an item
    const actor = effect.parent;
    if (!actor || actor.documentName !== "Actor") return;

    // Skip our own disease stage / condition effects
    if (effect.flags?.[MODULE_ID]?.diseaseId || effect.flags?.[MODULE_ID]?.conditionFor) return;

    // The dnd4e system preserves all flags when it copies a power AE onto the
    // target actor, so our diseaseUuid flag is available directly on the copy.
    let diseaseUuid = effect.flags?.[MODULE_ID]?.diseaseUuid;

    // Fallback: follow changesID back to the original power effect
    if (!diseaseUuid) {
      const changesID = effect.changesID ?? effect.flags?.dnd4e?.effectData?.changesID;
      if (!changesID) return;
      try {
        const sourceEffect = await fromUuid(changesID);
        diseaseUuid = sourceEffect?.flags?.[MODULE_ID]?.diseaseUuid;
      } catch (e) {
        console.debug(`${MODULE_ID} | createActiveEffect: could not resolve changesID "${changesID}"`);
        return;
      }
    }

    if (!diseaseUuid) return;

    console.log(`${MODULE_ID} | createActiveEffect path: applying disease ${diseaseUuid} to ${actor.name}`);

    const diseaseItem = await fromUuid(diseaseUuid).catch(() => null);
    if (!diseaseItem) {
      console.warn(`${MODULE_ID} | Could not resolve disease UUID "${diseaseUuid}"`);
      return;
    }

    await DiseaseAttackEffect._safeAddDisease(actor, diseaseItem, "encounter");

    // Remove the power's passive AE from the target — the disease tracker manages
    // all mechanical effects itself. Removing it here also ensures a clean slate
    // so the disease can be contracted again in a future encounter.
    try {
      await effect.delete();
    } catch (err) {
      console.warn(`${MODULE_ID} | Could not remove power AE after disease application:`, err);
    }
  }

  // ── Shared helpers ──────────────────────────────────────────────────────────

  static _collectDiseaseUuids(effects, allowedTypes) {
    const uuids = new Set();
    for (const effect of effects) {
      const diseaseUuid = effect.flags?.[MODULE_ID]?.diseaseUuid;
      if (!diseaseUuid) continue;
      const powerTypes = effect.flags?.dnd4e?.effectData?.powerEffectTypes;
      if (!allowedTypes.includes(powerTypes)) continue;
      uuids.add(diseaseUuid);
    }
    return [...uuids];
  }

  static async _applyDiseasesToTokens(tokens, uuids) {
    const diseaseItems = [];
    for (const uuid of uuids) {
      const item = await fromUuid(uuid).catch(() => null);
      if (item) diseaseItems.push(item);
      else console.warn(`${MODULE_ID} | Disease not found for UUID: ${uuid}`);
    }
    if (!diseaseItems.length) return;

    for (const token of tokens) {
      const actor = token.actor ?? token.document?.actor;
      if (!actor) continue;
      for (const disease of diseaseItems) {
        await DiseaseAttackEffect._safeAddDisease(actor, disease, "encounter");
      }
    }
  }

  static async _safeAddDisease(actor, diseaseItem, incubationTiming) {
    try {
      await DiseaseTracker.addDisease(actor, diseaseItem, incubationTiming);
    } catch (err) {
      console.error(`${MODULE_ID} | Failed to add disease "${diseaseItem.name}" to ${actor.name}:`, err);
    }
  }

  static async _getAllDiseases() {
    const results = [];
    const pack = game.packs.get(`${MODULE_ID}.diseases`);
    if (pack) {
      try {
        const docs = await pack.getDocuments();
        results.push(...docs);
      } catch (e) {
        console.warn(`${MODULE_ID} | Could not load diseases compendium`, e);
      }
    }
    game.items
      .filter(i => i.type === `${MODULE_ID}.disease`)
      .forEach(i => results.push(i));

    results.sort((a, b) => a.name.localeCompare(b.name));
    return results;
  }
}
