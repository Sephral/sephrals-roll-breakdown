import assert from "node:assert/strict";
import test from "node:test";

import { importStable, resetGlobals } from "./helpers/test-helpers.mjs";

class OperatorTerm {
  constructor(operator) {
    this.operator = operator;
  }
}

class NumericTerm {
  constructor(value, extras = {}) {
    this.number = value;
    this.total = value;
    Object.assign(this, extras);
  }
}

class DiceTerm {
  constructor(formula, total, extras = {}) {
    this.formula = formula;
    this.total = total;
    Object.assign(this, extras);
  }
}

class ParentheticalTerm {
  constructor(total, formula, extras = {}) {
    this.total = total;
    this.formula = formula;
    Object.assign(this, extras);
  }
}

class StringTerm {
  constructor(formula, extras = {}) {
    this.formula = formula;
    Object.assign(this, extras);
  }
}

test("parseRoll classifies dice, modifiers, computed terms, and unresolved terms", async () => {
  resetGlobals();
  globalThis.foundry = { dice: { terms: { DiceTerm } } };

  const parser = await importStable("scripts/formula-parser.js");

  const roll = {
    formula: "1d20 + 3 - 2d4 + mystery",
    total: 17,
    terms: [
      new DiceTerm("1d20", 14, { faces: 20, number: 1, label: "Attack roll" }),
      new OperatorTerm("+"),
      new NumericTerm(3, { label: "External Module: Proficiency" }),
      new OperatorTerm("-"),
      new ParentheticalTerm(2, "2d4", { rolls: [{ dice: [{}] }], label: "Bless" }),
      new OperatorTerm("+"),
      new StringTerm("mystery", { label: "Mystery term" })
    ]
  };

  const breakdown = parser.parseRoll(roll, {
    adapterId: "unit",
    rollIndex: 2,
    termSourceResolver(payload) {
      if (payload.classification === "dice") {
        return { sourceLabel: "Attack roll", sourceDetail: "from d20", sourceType: "item", confidence: "exact" };
      }

      if (payload.classification === "modifier") {
        return { sourceLabel: "Proficiency", sourceDetail: "from actor", sourceType: "actor", confidence: "exact" };
      }

      if (payload.classification === "computed") {
        return { sourceLabel: "Bless", sourceDetail: "nested 2d4", sourceType: "effect", confidence: "derived" };
      }

      return null;
    }
  });

  assert.equal(breakdown.adapterId, "unit");
  assert.equal(breakdown.rollIndex, 2);
  assert.equal(breakdown.rollTotal, 17);
  assert.equal(breakdown.diceTerms.length, 1);
  assert.equal(breakdown.modifiers.length, 1);
  assert.equal(breakdown.computedTerms.length, 1);
  assert.equal(breakdown.unresolvedTerms.length, 1);
  assert.equal(breakdown.modifiers[0].value, 3);
  assert.equal(breakdown.modifiers[0].valueText, "+3");
  assert.equal(breakdown.modifiers[0].sourceLabel, "Proficiency");
  assert.equal(breakdown.computedTerms[0].totalText, "-2");
  assert.equal(breakdown.unresolvedTerms[0].reason, "unresolved");
  assert.equal(breakdown.sourceSummary.labeledTermCount, 4);
  assert.equal(breakdown.sourceSummary.computedTermCount, 1);
  assert.equal(breakdown.sourceConfidence, "partial");
  assert.equal(breakdown.hasVisibleContent, true);
});

test("helper functions normalize numeric and dice term behavior", async () => {
  resetGlobals();
  globalThis.foundry = { dice: { terms: { DiceTerm } } };

  const parser = await importStable("scripts/formula-parser.js");

  assert.equal(parser.getTermType(new NumericTerm(5)), "NumericTerm");
  assert.equal(parser.getTermExpression({ formula: " 1d6 " }), "1d6");
  assert.equal(parser.getTermExpression({ expression: " + 2 " }), "+ 2");
  assert.equal(parser.getTermExpression({ operator: "-" }), "-");
  assert.equal(parser.getTermExpression({ total: 4 }), "4");
  assert.equal(parser.getTermExpression({ number: 9 }), "9");
  assert.equal(parser.isDiceTerm(new DiceTerm("1d6", 4)), true);
  assert.equal(parser.hasNestedDice({ dice: [{}] }), true);
  assert.equal(parser.hasNestedDice({ roll: { dice: [{}] } }), true);
  assert.equal(parser.hasNestedDice({ rolls: [{ dice: [{}] }] }), true);
  assert.equal(parser.toFiniteNumber("12"), 12);
  assert.equal(parser.toFiniteNumber("not-a-number"), null);

  const unresolved = parser.parseRoll({
    formula: "?",
    terms: [{ constructor: { name: "WeirdTerm" }, formula: "?", rolls: [{ dice: [{}] }] }]
  });
  assert.equal(unresolved.unresolvedTerms[0].reason, "contains-dice");
  assert.equal(unresolved.sourceConfidence, "partial");
});

test("parseRoll keeps the factors of a product together", async () => {
  resetGlobals();
  globalThis.foundry = { dice: { terms: { DiceTerm } } };
  const parser = await importStable("scripts/formula-parser.js");
  const { totalText } = await importStable("scripts/line-parts.js");
  const d6 = (total) => new DiceTerm("1d6", total, { number: 1, faces: 6 });
  const op = (operator) => new OperatorTerm(operator);
  const parse = (total, ...terms) => parser.parseRoll({ formula: "x", total, terms });

  // 1 * 1d6 is a plain die
  const neutral = parse(6, new NumericTerm(1), op("*"), d6(6));
  assert.deepEqual([neutral.diceTerms.length, neutral.modifiers.length, neutral.unresolvedTerms.length], [1, 0, 0]);
  assert.equal(neutral.diceTerms[0].expression, "1d6");
  assert.equal(neutral.diceTerms[0].faces, 6);
  assert.equal(neutral.hasVisibleContent, false);
  assert.equal(totalText(neutral), "6");

  const four = parse(17, new NumericTerm(4), op("*"), d6(3), op("+"), new NumericTerm(5));
  assert.equal(four.diceTerms[0].expression, "4 × 1d6");
  assert.equal(four.diceTerms[0].total, 12);
  assert.equal(four.totalStaticModifier, 5);
  assert.equal(totalText(four), "17 = 12 + 5");

  // the minus stands before the whole product, numbers alone are a modifier
  const numbers = parse(4, new DiceTerm("1d20", 10, { number: 1, faces: 20 }), op("-"), new NumericTerm(2, { label: "Rage" }), op("*"), new NumericTerm(3));
  assert.deepEqual(numbers.modifiers.map((modifier) => [modifier.expression, modifier.value, modifier.sourceLabel]), [["- 2 × 3", -6, "Rage"]]);
  assert.equal(numbers.totalStaticModifier, -6);

  const half = parse(3, d6(6), op("/"), new NumericTerm(2));
  assert.deepEqual([half.diceTerms[0].expression, half.diceTerms[0].total], ["1d6 / 2", 3]);
  const inverse = parse(0.5, new NumericTerm(1), op("/"), d6(2));
  assert.deepEqual([inverse.diceTerms[0].expression, inverse.diceTerms[0].total], ["1 / 1d6", 0.5]);

  // dice inside brackets, and a factor without a value
  const nested = parse(8, new NumericTerm(2), op("*"), new ParentheticalTerm(4, "(1d4 + 1)", { rolls: [{ dice: [{}] }] }));
  assert.deepEqual([nested.computedTerms[0].expression, nested.computedTerms[0].total], ["2 × (1d4 + 1)", 8]);
  const broken = parse(null, new NumericTerm(2), op("*"), new StringTerm("mystery"));
  assert.equal(broken.unresolvedTerms.length, 1);
});

test("parseRoll handles unresolved numeric operators, derived totals, and empty rolls", async () => {
  resetGlobals();
  globalThis.foundry = { dice: { terms: { DiceTerm } } };

  const parser = await importStable("scripts/formula-parser.js");

  const weirdRoll = parser.parseRoll({
    formula: "*4 + 6",
    terms: [
      new OperatorTerm("*"),
      new NumericTerm(4, { formula: "weird 4" }),
      new OperatorTerm("+"),
      new ParentheticalTerm(6, "derived total")
    ]
  });

  assert.equal(weirdRoll.unresolvedTerms.length, 1);
  assert.equal(weirdRoll.unresolvedTerms[0].expression, "weird 4");
  assert.equal(weirdRoll.modifiers.length, 1);
  assert.equal(weirdRoll.modifiers[0].kind, "derived");

  const emptyRoll = parser.parseRoll({ formula: "", terms: [] });
  assert.equal(emptyRoll.hasVisibleContent, false);

  const diceOnlyRoll = parser.parseRoll({
    formula: "1d6",
    total: 6,
    terms: [new DiceTerm("1d6", 6, { number: 1, faces: 6 })]
  });
  assert.equal(diceOnlyRoll.diceTerms.length, 1);
  assert.equal(diceOnlyRoll.modifiers.length, 0);
  assert.equal(diceOnlyRoll.hasVisibleContent, false);

  const zeroModifierRoll = parser.parseRoll({
    formula: "1d20 + 0",
    total: 11,
    terms: [
      new DiceTerm("1d20", 11, { number: 1, faces: 20 }),
      new OperatorTerm("+"),
      new NumericTerm(0)
    ]
  });
  assert.equal(zeroModifierRoll.modifiers.length, 1);
  assert.equal(zeroModifierRoll.modifiers[0].value, 0);
  assert.equal(zeroModifierRoll.hasVisibleContent, false);
});