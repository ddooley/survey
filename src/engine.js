// The survey rule engine.
//
// Everything a respondent sees follows from two things: the survey model and
// the respondent's answers. evaluate() works out which items are shown and
// enabled, which choices count as selected, and which rules hold. It is a
// pure function, so React can call it on every change.
//
// Rules run in order. A rule holds when its conditions match (all, any or
// none of them). Its "then" actions apply while it holds and its "else"
// actions while it does not. When two rules act on the same item, the later
// one wins. Because rules can test choices that other rules set, evaluation
// repeats until nothing changes (or reports a loop after MAX_PASSES).
//
// Showing an item also shows its question and sections (withContainers()).
//
// A choice counts as selected when a rule sets it, or when the respondent
// selected it and it is shown and enabled, along with its question, any
// choice that question follows up, and its section. So answers inside a
// follow-up question stop counting once the choice it follows is cleared.
//
// Advice, alert, info and document actions are not state: they are messages
// that appear in response to a change (see messagesFor()).

import { bool, list, MESSAGE_ACTIONS } from './model.js';

const MAX_PASSES = 25;

export function emptyResponses(model) {
  const selected = {};
  for (const c of model.choices) if (bool(c.initially_selected)) selected[c.choice_id] = true;
  return { selected, values: {}, choiceText: {} };
}

function initialFlags(row) {
  const init = row?.initially || 'visible';
  return { shown: init !== 'hidden', enabled: init !== 'disabled' };
}

function isButton(model, id) {
  return model.row(id)?.choice_type === 'button';
}

function num(v) {
  if (v === null || v === undefined || String(v).trim() === '') return NaN;
  return Number(v);
}

function compare(a, b) {
  const x = num(a);
  const y = num(b);
  if (!Number.isNaN(x) && !Number.isNaN(y)) return x < y ? -1 : x > y ? 1 : 0;
  return String(a).localeCompare(String(b));
}

/** The answer values of a question: choice values (or IDs) for choice questions, else its entry. */
export function answerValues(model, state, responses, qid) {
  const q = model.row(qid);
  if (!q) return [];
  if (q.input_type === 'single' || q.input_type === 'multiple') {
    return model.choicesOf(qid)
      .filter((c) => c.choice_type !== 'button' && state.selected.has(c.choice_id))
      .map((c) => (c.value ? String(c.value) : c.choice_id));
  }
  const v = responses.values?.[qid];
  return v === undefined || v === null || String(v).trim() === '' ? [] : [String(v)];
}

function testCondition(model, ctx, cond) {
  const { subject, operator, value } = cond;
  const kind = model.kindOf(subject);
  let truth;
  if (kind === 'choice') truth = isButton(model, subject) ? ctx.pressed === subject : ctx.selected.has(subject);
  else if (kind === 'rule') truth = ctx.holds(subject);
  else if (kind === 'section') truth = ctx.shown(subject);
  else if (kind === 'question') {
    const vals = answerValues(model, ctx, ctx.responses, subject);
    truth = vals.length > 0;
    switch (operator) {
      case 'equals': return vals.some((v) => compare(v, value) === 0);
      case 'not_equals': return !vals.some((v) => compare(v, value) === 0);
      case 'less_than': return vals.some((v) => compare(v, value) < 0);
      case 'at_most': return vals.some((v) => compare(v, value) <= 0);
      case 'greater_than': return vals.some((v) => compare(v, value) > 0);
      case 'at_least': return vals.some((v) => compare(v, value) >= 0);
      case 'contains': return vals.some((v) => v.toLowerCase().includes(String(value).toLowerCase()));
      case 'matches': {
        try { const re = new RegExp(value); return vals.some((v) => re.test(v)); } catch { return false; }
      }
      case 'count_at_least': return vals.length >= num(value);
      case 'count_at_most': return vals.length <= num(value);
      default: break;
    }
  } else truth = false; // unknown subject: reported by the model
  return operator === 'is_false' ? !truth : truth;
}

function ruleHolds(model, ctx, rule) {
  const results = rule.conditions.map((c) => testCondition(model, ctx, c));
  if (rule.match === 'any') return results.some(Boolean);
  if (rule.match === 'none') return !results.some(Boolean);
  return results.every(Boolean);
}

/**
 * Work out the state of the survey for the given answers.
 * pressed: the ID of a button being pressed right now, if any.
 * Returns { shown(id), enabled(id), selected: Set, holds: Map, looped }.
 */
export function evaluate(model, responses, pressed = null) {
  const user = responses.selected ?? {};
  let selected = new Set(Object.keys(user).filter((k) => user[k]));
  let holds = new Map();
  let looped = true;
  let flags;
  let eff;

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    flags = new Map();
    const flag = (id) => {
      if (!flags.has(id)) flags.set(id, initialFlags(model.row(id)));
      return flags.get(id);
    };
    const ruleSet = new Set();
    const ruleClear = new Set();
    const newHolds = new Map();
    const ctx = {
      model,
      responses,
      pressed,
      selected,
      holds: (id) => (newHolds.has(id) ? newHolds.get(id) : holds.get(id) ?? false),
      shown: (id) => eff ? eff.shown(id) : flag(id).shown,
    };

    for (const rule of model.rules) {
      const h = ruleHolds(model, ctx, rule);
      newHolds.set(rule.rule_id, h);
      for (const a of rule.actions) {
        if ((a.branch === 'else') === h) continue;
        for (const t of a.targets) {
          switch (a.action) {
            case 'show': for (const id of withContainers(model, t)) flag(id).shown = true; break;
            case 'hide': flag(t).shown = false; break;
            case 'enable': flag(t).enabled = true; break;
            case 'disable': flag(t).enabled = false; break;
            case 'set': ruleSet.add(t); ruleClear.delete(t); break;
            case 'clear': ruleClear.add(t); ruleSet.delete(t); break;
            default: break;
          }
        }
      }
    }

    eff = effective(model, flag, (id) => ruleSet.has(id) || (!ruleClear.has(id) && selected.has(id)));
    const newSelected = new Set();
    for (const c of model.choices) {
      const id = c.choice_id;
      if (ruleSet.has(id)) newSelected.add(id);
      else if (!ruleClear.has(id) && user[id] && eff.shown(id) && eff.enabled(id)) newSelected.add(id);
    }

    const same = newSelected.size === selected.size && [...newSelected].every((x) => selected.has(x))
      && [...newHolds].every(([k, v]) => holds.get(k) === v) && newHolds.size === holds.size;
    selected = newSelected;
    holds = newHolds;
    if (same) { looped = false; break; }
  }

  const finalEff = effective(model, (id) => flags.get(id) ?? initialFlags(model.row(id)), (id) => selected.has(id));
  return { shown: finalEff.shown, enabled: finalEff.enabled, selected, holds, looped };
}

// Showing an item also shows the question it is a choice of and the sections
// it sits in, so a rule can reveal one item of a hidden part of a form. It
// stops at a follow-up question: that still needs its choice selected.
function withContainers(model, id) {
  const out = [id];
  let cur = id;
  for (let i = 0; i < 50; i++) {
    const kind = model.kindOf(cur);
    const row = model.row(cur);
    if (kind === 'choice') cur = model.questionOf(cur);
    else if (kind === 'question' && !row.parent_choice_id) cur = row.section_id;
    else if (kind === 'section' && row.parent_section_id) cur = row.parent_section_id;
    else break;
    if (!cur) break;
    out.push(cur);
  }
  return out;
}

// Shown and enabled with the ancestors taken into account: a choice needs its
// question, a follow-up question needs its choice selected, everything needs
// its section and parent sections.
function effective(model, flag, isSelected) {
  const shownMemo = new Map();
  const enabledMemo = new Map();
  const parentOf = (id) => {
    const kind = model.kindOf(id);
    const row = model.row(id);
    if (kind === 'choice') return model.questionOf(id);
    if (kind === 'question') return row.parent_choice_id || row.section_id;
    if (kind === 'section') return row.parent_section_id;
    return null;
  };
  const shown = (id, depth = 0) => {
    if (shownMemo.has(id)) return shownMemo.get(id);
    if (!model.kindOf(id) || depth > 200) return false;
    let v = flag(id).shown;
    const row = model.row(id);
    if (v && model.kindOf(id) === 'question' && row.parent_choice_id) v = isSelected(row.parent_choice_id);
    const p = parentOf(id);
    if (v && p) v = shown(p, depth + 1);
    shownMemo.set(id, v);
    return v;
  };
  const enabled = (id, depth = 0) => {
    if (enabledMemo.has(id)) return enabledMemo.get(id);
    if (!model.kindOf(id) || depth > 200) return false;
    let v = flag(id).enabled;
    const p = parentOf(id);
    if (v && p) v = enabled(p, depth + 1);
    enabledMemo.set(id, v);
    return v;
  };
  return { shown: (id) => shown(id), enabled: (id) => enabled(id) };
}

/**
 * The messages to show after a change. before and after are evaluate()
 * results; changedId is the choice, question or button the respondent just
 * changed. A rule with triggers shows its messages when one of its triggers
 * changed and its branch applies. A rule without triggers shows them when
 * its branch starts to apply.
 * Returns [{ type: 'advice'|'alert'|'info'|'document', messageId, ruleId }].
 */
export function messagesFor(model, before, after, changedId) {
  const out = [];
  for (const rule of model.rules) {
    const nowHolds = after.holds.get(rule.rule_id) ?? false;
    const wasHolding = before?.holds.get(rule.rule_id) ?? false;
    for (const a of rule.actions) {
      if (!MESSAGE_ACTIONS.has(a.action)) continue;
      const elseBranch = a.branch === 'else';
      const applies = elseBranch ? !nowHolds : nowHolds;
      const applied = elseBranch ? !wasHolding : wasHolding;
      const fire = rule.triggers.length ? rule.triggers.includes(changedId) && applies : applies && !applied;
      if (fire) for (const m of a.targets) out.push({ type: a.action, messageId: m, ruleId: rule.rule_id });
    }
  }
  return out;
}

/** Required questions that are shown and enabled but not answered. */
export function unanswered(model, state, responses) {
  return model.questions.filter((q) => bool(q.required) && q.input_type !== 'statement'
    && state.shown(q.question_id) && state.enabled(q.question_id)
    && answerValues(model, state, responses, q.question_id).length === 0);
}

/** Apply a respondent's click on a choice; returns new responses. */
export function toggleChoice(model, responses, choiceId) {
  const choice = model.row(choiceId);
  const qid = model.questionOf(choiceId);
  const q = model.row(qid);
  const selected = { ...responses.selected };
  const siblings = model.choicesOf(qid).filter((c) => c.choice_id !== choiceId && c.choice_type !== 'button');
  const multiple = q?.input_type === 'multiple';
  const type = choice?.choice_type || '';
  if (selected[choiceId] && (multiple || type === 'inclusive')) {
    delete selected[choiceId];
  } else if (selected[choiceId]) {
    // pick-one: clicking the selected choice again leaves it selected, like a radio button
  } else {
    selected[choiceId] = true;
    for (const s of siblings) {
      const sType = s.choice_type || '';
      const clears = multiple
        ? type === 'exclusive' || sType === 'exclusive'
        : type !== 'inclusive' && sType !== 'inclusive';
      if (clears) delete selected[s.choice_id];
    }
  }
  return { ...responses, selected };
}

export function setValue(responses, questionId, value) {
  return { ...responses, values: { ...responses.values, [questionId]: value } };
}

export function setChoiceText(responses, choiceId, text) {
  return { ...responses, choiceText: { ...responses.choiceText, [choiceId]: text } };
}

/** A plain record of the answers, for saving. */
export function exportResponses(model, state, responses) {
  const answers = {};
  for (const q of model.questions) {
    if (q.input_type === 'statement' || !state.shown(q.question_id)) continue;
    const vals = answerValues(model, state, responses, q.question_id);
    if (!vals.length) continue;
    answers[q.question_id] = q.input_type === 'multiple' ? vals : vals[0];
  }
  const choiceText = {};
  for (const [id, t] of Object.entries(responses.choiceText ?? {})) if (state.selected.has(id) && t) choiceText[id] = t;
  return {
    survey_id: model.survey.survey_id,
    survey_version: model.survey.version ?? '',
    saved: new Date().toISOString(),
    answers,
    choice_text: choiceText,
    selected: Object.keys(responses.selected).filter((k) => responses.selected[k]),
    values: responses.values,
  };
}

/** Responses from a saved record. */
export function importResponses(record) {
  const selected = {};
  for (const id of list(record.selected)) selected[id] = true;
  return { selected, values: { ...(record.values ?? {}) }, choiceText: { ...(record.choice_text ?? {}) } };
}
