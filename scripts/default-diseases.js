import { MODULE_ID } from "./disease-tracker.js";

/**
 * Default disease data seeded into the compendium on first load.
 * Based on D&D 4th Edition Monster Manual / Dungeon Master's Guide.
 */
export const DEFAULT_DISEASES = [
  {
    name: "Zombie Rot",
    type: `${MODULE_ID}.disease`,
    img:  "icons/svg/biohazard.svg",
    system: {
      flavor:        "The disease of the walking dead. Those who contract it slowly waste away.",
      level:         1,
      improveDC:     15,
      maintainDC:    10,
      automateCheck: false,
      stages: [
        { key: "incubation",   label: "Incubation",   description: "The disease is incubating. Make a Saving Throw at the appropriate time to see whether it takes hold.", isIncubation: true,  isFinal: false, statuses: [], effects: [] },
        { key: "initial",      label: "Initial",       description: "The target loses a healing surge.",                                                                    isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "intermediate", label: "Intermediate",  description: "The target cannot regain hit points and takes a –2 penalty to attack rolls.",                          isIncubation: false, isFinal: false, statuses: [],
          effects: [{ label: "Zombie Rot: Attack Penalty", key: "system.bonuses.attack.overall", mode: 2, value: "-2", priority: 20 }] },
        { key: "final",        label: "Final",         description: "The target cannot regain hit points. When the target dies, it rises as a zombie at the start of its next turn.", isIncubation: false, isFinal: true, statuses: [], effects: [] }
      ]
    }
  },
  {
    name: "Filth Fever",
    type: `${MODULE_ID}.disease`,
    img:  "icons/svg/biohazard.svg",
    system: {
      flavor:        "A wretched disease spread by filth-encrusted claws and bites.",
      level:         3,
      improveDC:     18,
      maintainDC:    12,
      automateCheck: false,
      stages: [
        { key: "incubation",   label: "Incubation",   description: "The disease is incubating. Make a Saving Throw at the appropriate time to see whether it takes hold.", isIncubation: true,  isFinal: false, statuses: [], effects: [] },
        { key: "initial",      label: "Initial",       description: "The target loses a healing surge.",                                                                    isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "intermediate", label: "Intermediate",  description: "The target loses a healing surge and takes a –2 penalty to ability checks and skill checks.",          isIncubation: false, isFinal: false, statuses: [],
          effects: [{ label: "Filth Fever: Skill Penalty", key: "system.bonuses.skill.overall", mode: 2, value: "-2", priority: 20 }] },
        { key: "final",        label: "Final",         description: "The target is weakened and takes a –2 penalty to attack rolls and Fortitude defense.",                 isIncubation: false, isFinal: true,  statuses: [],
          effects: [{ label: "Filth Fever: Attack & Fort Penalty", key: "system.bonuses.attack.overall", mode: 2, value: "-2", priority: 20 }] }
      ]
    }
  },
  {
    name: "Blinding Sickness",
    type: `${MODULE_ID}.disease`,
    img:  "icons/svg/biohazard.svg",
    system: {
      flavor:        "A foul magical disease that slowly robs its victims of sight.",
      level:         5,
      improveDC:     20,
      maintainDC:    14,
      automateCheck: false,
      stages: [
        { key: "incubation",   label: "Incubation",   description: "The disease is incubating. Make a Saving Throw at the appropriate time to see whether it takes hold.", isIncubation: true,  isFinal: false, statuses: [], effects: [] },
        { key: "initial",      label: "Initial",       description: "The target is blinded until the end of the encounter.",                                                isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "intermediate", label: "Intermediate",  description: "The target takes a –2 penalty to attack rolls.",                                                       isIncubation: false, isFinal: false, statuses: [],
          effects: [{ label: "Blinding Sickness: Attack Penalty", key: "system.bonuses.attack.overall", mode: 2, value: "-2", priority: 20 }] },
        { key: "final",        label: "Final",         description: "The target is permanently blinded (save ends each extended rest).",                                    isIncubation: false, isFinal: true,  statuses: [], effects: [] }
      ]
    }
  },
  {
    name: "Slimy Doom",
    type: `${MODULE_ID}.disease`,
    img:  "icons/svg/biohazard.svg",
    system: {
      flavor:        "A horrific affliction that dissolves its host from within, leaving behind a puddle of slime.",
      level:         7,
      improveDC:     21,
      maintainDC:    15,
      automateCheck: false,
      stages: [
        { key: "incubation",   label: "Incubation",   description: "The disease is incubating. Make a Saving Throw at the appropriate time to see whether it takes hold.", isIncubation: true,  isFinal: false, statuses: [], effects: [] },
        { key: "initial",      label: "Initial",       description: "The target loses a healing surge.",                                                                    isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "intermediate", label: "Intermediate",  description: "The target takes a –2 penalty to Fortitude.",                                                          isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "final",        label: "Final",         description: "The target is slowed and takes ongoing 5 damage (save ends both). If the target dies, it dissolves.", isIncubation: false, isFinal: true,  statuses: [], effects: [] }
      ]
    }
  },
  {
    name: "Cascade Fever",
    type: `${MODULE_ID}.disease`,
    img:  "icons/svg/biohazard.svg",
    system: {
      flavor:        "A magical disease that causes uncontrollable surges of arcane energy from within.",
      level:         11,
      improveDC:     25,
      maintainDC:    18,
      automateCheck: false,
      stages: [
        { key: "incubation",   label: "Incubation",   description: "The disease is incubating. Make a Saving Throw at the appropriate time to see whether it takes hold.", isIncubation: true,  isFinal: false, statuses: [], effects: [] },
        { key: "initial",      label: "Initial",       description: "The target loses a healing surge.",                                                                    isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "intermediate", label: "Intermediate",  description: "The target takes a –2 penalty to all defenses.",                                                       isIncubation: false, isFinal: false, statuses: [],
          effects: [{ label: "Cascade Fever: Defense Penalty", key: "system.defences.ac.value", mode: 2, value: "-2", priority: 20 }] },
        { key: "final",        label: "Final",         description: "The target is dazed and loses a healing surge after each extended rest.",                              isIncubation: false, isFinal: true,  statuses: [], effects: [] }
      ]
    }
  },
  {
    name: "Demon Fever",
    type: `${MODULE_ID}.disease`,
    img:  "icons/svg/biohazard.svg",
    system: {
      flavor:        "Spread by demons of the Abyss. The fever makes the afflicted restless and reckless.",
      level:         14,
      improveDC:     28,
      maintainDC:    21,
      automateCheck: false,
      stages: [
        { key: "incubation",      label: "Incubation",      description: "The disease is incubating. Make a Saving Throw at the appropriate time to see whether it takes hold.", isIncubation: true,  isFinal: false, statuses: [], effects: [] },
        { key: "initial",         label: "Initial",          description: "The target loses a healing surge.",                                                                     isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "intermediate_1",  label: "Intermediate 1",   description: "The target takes a –2 penalty to Will defense.",                                                        isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "intermediate_2",  label: "Intermediate 2",   description: "The target takes a –2 penalty to Will and Fortitude defenses and loses a healing surge after each extended rest.", isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "final",           label: "Final",            description: "The target is dominated by a demon lord (no save). It attacks its allies on its turn.",                isIncubation: false, isFinal: true,  statuses: [], effects: [] }
      ]
    }
  },
  {
    name: "Mummy Rot",
    type: `${MODULE_ID}.disease`,
    img:  "icons/svg/biohazard.svg",
    system: {
      flavor:        "Cursed disease inflicted by mummies. The body wastes away; only a Remove Affliction ritual can cure it.",
      level:         8,
      improveDC:     22,
      maintainDC:    16,
      automateCheck: false,
      stages: [
        { key: "incubation",   label: "Incubation",   description: "The disease is incubating. Make a Saving Throw at the appropriate time to see whether it takes hold.", isIncubation: true,  isFinal: false, statuses: [], effects: [] },
        { key: "initial",      label: "Initial",       description: "The target loses a healing surge.",                                                                    isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "intermediate", label: "Intermediate",  description: "The target loses a healing surge and takes a –2 penalty to Fortitude.",                                isIncubation: false, isFinal: false, statuses: [], effects: [] },
        { key: "final",        label: "Final",         description: "The target cannot regain hit points. When it dies, its body crumbles to dust.",                        isIncubation: false, isFinal: true,  statuses: [], effects: [] }
      ]
    }
  }
];
