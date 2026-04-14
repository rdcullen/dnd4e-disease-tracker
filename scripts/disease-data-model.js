/**
 * Data model for Disease items.
 * Registered as a custom item subtype: dnd4e-disease-tracker.disease
 */
export class DiseaseDataModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const fields = foundry.data.fields;

    const effectChangeSchema = new fields.SchemaField({
      label:    new fields.StringField({ blank: true, initial: "" }),
      key:      new fields.StringField({ required: true, blank: false, initial: "system.attributes.hp.value" }),
      mode:     new fields.NumberField({ integer: true, initial: 2 }),   // CONST.ACTIVE_EFFECT_MODES.ADD
      value:    new fields.StringField({ blank: true, initial: "0" }),
      priority: new fields.NumberField({ integer: true, initial: 20 })
    });

    const stageSchema = new fields.SchemaField({
      key:          new fields.StringField({ required: true, blank: false, initial: "stage" }),
      label:        new fields.StringField({ required: true, blank: false, initial: "Stage" }),
      description:  new fields.HTMLField({ required: false, blank: true, initial: "" }),
      isCured:      new fields.BooleanField({ initial: false }),
      isIncubation: new fields.BooleanField({ initial: false }),
      isFinal:      new fields.BooleanField({ initial: false }),
      statuses:     new fields.ArrayField(new fields.StringField({ blank: false }), { required: false, initial: [] }),
      effects:      new fields.ArrayField(effectChangeSchema, { initial: [] })
    });

    return {
      flavor:       new fields.StringField({ blank: true, initial: "" }),
      description:  new fields.HTMLField({ required: false, blank: true, initial: "" }),
      level:        new fields.NumberField({ integer: true, min: 1, max: 30, initial: 1 }),
      improveDC:    new fields.NumberField({ integer: true, min: 1, initial: 15 }),
      maintainDC:   new fields.NumberField({ integer: true, min: 1, initial: 10 }),
      // DC for the incubation saving throw (standard save = 10)
      incubationDC: new fields.NumberField({ integer: true, min: 1, initial: 10 }),
      // When the incubation saving throw is made. Progression checks are always Extended Rest.
      incubationTiming: new fields.StringField({
        choices: { encounter: "End of Combat", rest: "Extended Rest" },
        initial: "encounter"
      }),
      automateCheck: new fields.BooleanField({ initial: false }),
      stages: new fields.ArrayField(stageSchema, {
        initial: () => [
          { key: "incubation",   label: "Incubation",    description: "The disease is incubating. Make a Saving Throw at the appropriate time to see whether it takes hold.", isCured: false, isIncubation: true,  isFinal: false, statuses: [], effects: [] },
          { key: "initial",      label: "Initial",       description: "",                                                                                                      isCured: false, isIncubation: false, isFinal: false, statuses: [], effects: [] },
          { key: "intermediate", label: "Intermediate",  description: "",                                                                                                      isCured: false, isIncubation: false, isFinal: false, statuses: [], effects: [] },
          { key: "final",        label: "Final",         description: "",                                                                                                      isCured: false, isIncubation: false, isFinal: true,  statuses: [], effects: [] }
        ]
      })
    };
  }
}
