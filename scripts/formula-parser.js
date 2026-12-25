export function getTermType(term) {
  return term?.constructor?.name ?? "UnknownTerm";
}

export function getTermExpression(term) {
  const value = term?.formula ?? term?.expression ?? term?.operator ?? term?.total ?? term?.number;
  return value === undefined || value === null ? "" : String(value).trim();
}

// A die with a flavor ("1d4[Guidance]") shows the flavor as its label, the expression keeps only the dice.
function getDiceDisplayExpression(term) {
  const flavor = term?.flavor ?? term?.options?.flavor;
  const dice = typeof term?.expression === "string" ? term.expression.trim() : "";
  return flavor && dice ? dice : getTermExpression(term);
}

function getSourceLabel(term) {
  const candidates = [
    term?.flavor,
    term?.label,
    term?.options?.flavor,
    term?.options?.label,
    term?.options?.source,
    term?.options?.name,
    term?.roll?.options?.flavor,
    term?.roll?.options?.label,
    term?.roll?.options?.source,
    term?.roll?.options?.name
  ];

  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const normalized = candidate.trim();
    if (normalized) return normalized;
  }

  return null;
}

function normalizeOperator(term) {
  const raw = String(term?.operator ?? term?.formula ?? "+").trim();
  return raw === "-" ? "-" : raw === "+" ? "+" : raw;
}

export function isDiceTerm(term) {
  const diceTermClass = globalThis.foundry?.dice?.terms?.DiceTerm;
  if (diceTermClass && term instanceof diceTermClass) return true;

  const termType = getTermType(term);
  return termType === "DiceTerm" || termType === "Die" || termType === "Coin" || termType === "FateDie";
}

export function hasNestedDice(term) {
  if (Array.isArray(term?.dice) && term.dice.length > 0) return true;
  if (Array.isArray(term?.roll?.dice) && term.roll.dice.length > 0) return true;
  if (Array.isArray(term?.rolls) && term.rolls.some((roll) => Array.isArray(roll?.dice) && roll.dice.length > 0)) return true;
  return false;
}

function formatSignedExpression(operator, expression) {
  if (!expression) return operator === "-" ? "- ?" : "?";
  return operator === "-" ? `- ${expression}` : expression;
}

export function toFiniteNumber(value) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

function formatSignedNumber(value) {
  if (!Number.isFinite(value)) return "0";
  return value >= 0 ? `+${value}` : String(value);
}

function hasMeaningfulModifier(modifier) {
  return Number.isFinite(modifier?.value) && modifier.value !== 0;
}

function createUnresolvedTerm(term, operator) {
  const expression = getTermExpression(term);
  return {
    type: getTermType(term),
    expression: formatSignedExpression(operator, expression || "?"),
    sourceLabel: getSourceLabel(term),
    reason: hasNestedDice(term) ? "contains-dice" : "unresolved"
  };
}

function applySourceResolution(baseValue, resolution) {
  if (!resolution) return baseValue;

  return {
    ...baseValue,
    sourceLabel: resolution.sourceLabel ?? baseValue.sourceLabel ?? null,
    sourceDetail: resolution.sourceDetail ?? baseValue.sourceDetail ?? null,
    confidence: resolution.confidence ?? baseValue.confidence,
    kind: resolution.kind ?? baseValue.kind,
    sourceType: resolution.sourceType ?? baseValue.sourceType ?? null
  };
}

function resolveTermSource(termSourceResolver, payload, fallbackValue) {
  if (typeof termSourceResolver !== "function") return fallbackValue;
  return applySourceResolution(fallbackValue, termSourceResolver(payload));
}

function createModifier(term, operator, numericValue, kind) {
  const magnitude = kind === "static" ? Math.abs(numericValue) : numericValue;
  const signedValue = operator === "-" ? -Math.abs(magnitude) : magnitude;
  const sourceLabel = getSourceLabel(term);

  return {
    expression: formatSignedExpression(operator, getTermExpression(term) || Math.abs(magnitude)),
    sourceLabel,
    value: signedValue,
    valueText: formatSignedNumber(signedValue),
    kind,
    confidence: sourceLabel ? "labeled" : kind === "static" ? "resolved" : "derived"
  };
}

function createComputedTerm(term, operator, numericValue) {
  const sourceLabel = getSourceLabel(term);
  const signedValue = operator === "-" ? -Math.abs(numericValue) : numericValue;
  return {
    type: getTermType(term),
    expression: formatSignedExpression(operator, getTermExpression(term) || "?"),
    sourceLabel,
    total: signedValue,
    totalText: formatSignedNumber(signedValue),
    confidence: sourceLabel ? "labeled" : "derived"
  };
}

const FACTOR_OPERATORS = new Map([["*", "×"], ["/", "/"], ["%", "%"]]);

function factorValue(term) {
  const value = term?.total ?? term?.number ?? term?.term;
  return value === undefined || value === null ? null : toFiniteNumber(value);
}

// 1 * 1d6 is 1d6: a plain factor 1 changes nothing.
function isNeutralFactor({ operator, term }) {
  return operator !== "%" && !isDiceTerm(term) && !hasNestedDice(term) && factorValue(term) === 1;
}

// The factors of one product as a single part, or null when a factor has no value.
function createProduct(factors) {
  const significant = factors.filter((factor) => !isNeutralFactor(factor));
  if (!significant.length) return factors[0];
  if (significant.length === 1 && !["/", "%"].includes(significant[0].operator)) return significant[0];

  let total = null;
  let expression = "";
  for (const { operator, term } of significant) {
    const value = factorValue(term);
    if (value === null) return null;
    const text = isDiceTerm(term) ? getDiceDisplayExpression(term) : getTermExpression(term);
    if (total === null) {
      // 1 / 2d6: the 1 left out above divides after all
      const divided = operator === "/" || operator === "%";
      total = divided ? (operator === "/" ? 1 / value : 1 % value) : value;
      expression = divided ? `1 ${FACTOR_OPERATORS.get(operator)} ${text}` : text;
      continue;
    }
    if (operator === "*") total *= value;
    else if (operator === "/") total /= value;
    else total %= value;
    expression += ` ${FACTOR_OPERATORS.get(operator)} ${text}`;
  }
  if (!Number.isFinite(total)) return null;

  const labeled = significant.find(({ term }) => getSourceLabel(term));
  const hasDice = significant.some(({ term }) => isDiceTerm(term));
  const nested = !hasDice && significant.some(({ term }) => hasNestedDice(term));
  return {
    term: { formula: expression, total: Math.round(total * 1e6) / 1e6, label: labeled ? getSourceLabel(labeled.term) : null },
    termIndex: factors[0].termIndex,
    product: hasDice ? "dice" : nested ? "computed" : "modifier"
  };
}

// The added parts of a roll: [{ operator, term, termIndex, product }]. Factors belong together, 4 * 1d6 is one part and
// not a 4 beside a die. A product Foundry gave no value for stays split, its operators name the missing parts.
export function groupTerms(terms) {
  const list = Array.isArray(terms) ? terms : [];
  const parts = [];
  let operator = "+";
  let factors = [];
  let factorOperator = null;
  const flush = () => {
    factorOperator = null;
    if (!factors.length) return;
    const product = factors.length > 1 ? createProduct(factors) : null;
    if (product) parts.push({ product: null, ...product, operator });
    else for (const [index, factor] of factors.entries()) parts.push({ ...factor, operator: index ? factor.operator : operator, product: null });
    factors = [];
    operator = "+";
  };
  for (const [termIndex, term] of list.entries()) {
    if (getTermType(term) === "OperatorTerm") {
      const next = normalizeOperator(term);
      if (FACTOR_OPERATORS.has(next) && factors.length) {
        factorOperator = next;
        continue;
      }
      flush();
      operator = next;
      continue;
    }
    if (factors.length && factorOperator === null) flush();
    factors.push({ operator: factorOperator ?? "*", term, termIndex });
    factorOperator = null;
  }
  flush();
  return parts;
}

export function parseRoll(roll, { adapterId = "generic", rollIndex = 0, termSourceResolver = null } = {}) {
  const breakdown = {
    adapterId,
    rollIndex,
    formula: String(roll?.formula ?? "").trim(),
    rollTotal: toFiniteNumber(roll?.total),
    diceTerms: [],
    modifiers: [],
    computedTerms: [],
    unresolvedTerms: [],
    totalStaticModifier: 0,
    sourceConfidence: "resolved",
    sourceSummary: null,
    hasVisibleContent: false
  };

  for (const { operator: pendingOperator, term, termIndex, product } of groupTerms(roll?.terms)) {
    const termType = product ? "Product" : getTermType(term);

    if (termType === "NumericTerm" || product === "modifier") {
      const numericValue = toFiniteNumber(term?.total ?? term?.number ?? term?.term);
      if (numericValue === null || !["+", "-"].includes(pendingOperator)) {
        breakdown.unresolvedTerms.push(resolveTermSource(termSourceResolver, {
          classification: "unresolved",
          adapterId,
          roll,
          rollIndex,
          term,
          termIndex,
          termType,
          operator: pendingOperator,
          expression: getTermExpression(term),
          signedValue: null
        }, createUnresolvedTerm(term, pendingOperator)));
      } else {
        const signedValue = pendingOperator === "-" ? -Math.abs(numericValue) : Math.abs(numericValue);
        const modifier = resolveTermSource(termSourceResolver, {
          classification: "modifier",
          adapterId,
          roll,
          rollIndex,
          term,
          termIndex,
          termType,
          operator: pendingOperator,
          expression: getTermExpression(term),
          signedValue,
          numericValue
        }, createModifier(term, pendingOperator, numericValue, "static"));
        breakdown.modifiers.push(modifier);
        breakdown.totalStaticModifier += modifier.value;
      }

      continue;
    }

    if (product === "dice" || isDiceTerm(term)) {
      const diceTerm = resolveTermSource(termSourceResolver, {
        classification: "dice",
        adapterId,
        roll,
        rollIndex,
        term,
        termIndex,
        termType,
        operator: pendingOperator,
        expression: getTermExpression(term),
        signedValue: toFiniteNumber(term?.total)
      }, {
        expression: formatSignedExpression(pendingOperator, getDiceDisplayExpression(term)),
        total: toFiniteNumber(term?.total),
        totalText: term?.total === undefined || term?.total === null ? null : String(term.total),
        faces: toFiniteNumber(term?.faces),
        number: toFiniteNumber(term?.number),
        sourceLabel: getSourceLabel(term),
        sourceDetail: null,
        sourceType: null
      });
      breakdown.diceTerms.push(diceTerm);
      continue;
    }

    const numericValue = toFiniteNumber(term?.total);
    if (numericValue !== null && ["+", "-"].includes(pendingOperator)) {
      if (product === "computed" || hasNestedDice(term)) {
        breakdown.computedTerms.push(resolveTermSource(termSourceResolver, {
          classification: "computed",
          adapterId,
          roll,
          rollIndex,
          term,
          termIndex,
          termType,
          operator: pendingOperator,
          expression: getTermExpression(term),
          signedValue: pendingOperator === "-" ? -Math.abs(numericValue) : numericValue,
          numericValue
        }, createComputedTerm(term, pendingOperator, numericValue)));
      } else {
        const signedValue = pendingOperator === "-" ? -Math.abs(numericValue) : numericValue;
        breakdown.modifiers.push(resolveTermSource(termSourceResolver, {
          classification: "modifier",
          adapterId,
          roll,
          rollIndex,
          term,
          termIndex,
          termType,
          operator: pendingOperator,
          expression: getTermExpression(term),
          signedValue,
          numericValue
        }, createModifier(term, pendingOperator, numericValue, "derived")));
      }

      continue;
    }

    breakdown.unresolvedTerms.push(resolveTermSource(termSourceResolver, {
      classification: "unresolved",
      adapterId,
      roll,
      rollIndex,
      term,
      termIndex,
      termType,
      operator: pendingOperator,
      expression: getTermExpression(term),
      signedValue: null
    }, createUnresolvedTerm(term, pendingOperator)));
  }

  return summarizeBreakdown(breakdown);
}

// Recomputes counts, confidence and visibility after the term lists changed. System adapters call it after
// replacing parsed terms with the labeled parts the roll data provides.
export function summarizeBreakdown(breakdown) {
  const labeledTermCount = [...breakdown.diceTerms, ...breakdown.modifiers, ...breakdown.computedTerms, ...breakdown.unresolvedTerms].filter(
    (term) => Boolean(term.sourceLabel)
  ).length;

  breakdown.sourceSummary = {
    labeledTermCount,
    derivedModifierCount: breakdown.modifiers.filter((modifier) => modifier.kind === "derived").length,
    computedTermCount: breakdown.computedTerms.length,
    unresolvedTermCount: breakdown.unresolvedTerms.length
  };

  const resolvedTerms = [
    ...breakdown.diceTerms,
    ...breakdown.modifiers,
    ...breakdown.computedTerms
  ];

  if (breakdown.unresolvedTerms.length > 0) {
    breakdown.sourceConfidence = "partial";
  } else if (resolvedTerms.some((term) => term.confidence === "derived")) {
    breakdown.sourceConfidence = "derived";
  } else {
    breakdown.sourceConfidence = "resolved";
  }

  breakdown.hasVisibleContent = Boolean(
    breakdown.modifiers.some((modifier) => hasMeaningfulModifier(modifier)) ||
    breakdown.computedTerms.length ||
    breakdown.unresolvedTerms.length
  );

  return breakdown;
}
// A roll without context of the game system (typed in the chat, Dice Tray, an inline roll, a macro) explains itself
// only where its formula names a term, as in 1d20 + 2[Strength]. Without such a name every number would show as an
// unknown modifier, so system adapters show no panel for it.
export function namesOwnTerms(breakdown) {
  return Boolean(breakdown?.sourceSummary?.labeledTermCount);
}
