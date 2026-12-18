// Element types that are questions (take an answer); the others are a block
// of text or a reference.
export const QUESTION_TYPES = new Set(['single', 'multiple', 'text', 'textarea', 'number', 'date']);
export const isQuestion = (row) => QUESTION_TYPES.has(row?.element_type);

// Builds an indexed survey model from DataHarmonizer's Survey template JSON.
//
// DataHarmonizer saves a 1-many template as
//   { schema, version, in_language, container: { Surveys: [...], Sections: [...], ... } }
// Each tab is a list of row objects. This module picks one survey's rows out of
// every tab, sorts them, links them together and reports any reference that
// does not resolve, so authors can fix them in DataHarmonizer.

export const TABS = [
  'Surveys', 'Sections', 'Elements', 'Choices', 'Messages',
  'Rules', 'RuleConditions', 'RuleActions',
];

const STATE_ACTIONS = new Set(['show', 'hide', 'enable', 'disable', 'set', 'clear']);
export const MESSAGE_ACTIONS = new Set(['advice', 'alert', 'info', 'document']);

/** A multivalued cell: JSON arrays as they are; text split on | or ;. */
export function list(v) {
  if (v === null || v === undefined || v === '') return [];
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  return String(v).split(/[|;]/).map((x) => x.trim()).filter(Boolean);
}

// Menu fields. DataHarmonizer may save a menu value as its title, so codes
// are compared case-insensitively with spaces read as underscores.
const CODE_FIELDS = ['section_type', 'element_type', 'choice_type', 'initially', 'message_type', 'match', 'operator', 'branch', 'action'];
export function code(v) {
  return v === undefined || v === null ? '' : String(v).trim().toLowerCase().replace(/[\s-]+/g, '_');
}
function normalize(row) {
  const out = { ...row };
  for (const f of CODE_FIELDS) if (f in out) out[f] = code(out[f]);
  return out;
}

export function bool(v) {
  return v === true || (typeof v === 'string' && ['true', 'yes', '1'].includes(v.trim().toLowerCase()));
}

function byOrder(rows) {
  return rows
    .map((r, i) => [r, i])
    .sort(([a, i], [b, j]) => {
      const x = a.order === undefined || a.order === null || a.order === '' ? Infinity : Number(a.order);
      const y = b.order === undefined || b.order === null || b.order === '' ? Infinity : Number(b.order);
      return x === y ? i - j : x - y;
    })
    .map(([r]) => r);
}

/** The surveys a DataHarmonizer file holds, as [{survey_id, title}]. */
export function listSurveys(data) {
  const c = data?.container ?? data ?? {};
  return (c.Surveys ?? []).map((s) => ({ survey_id: s.survey_id, title: s.title || s.survey_id }));
}

export function buildModel(data, surveyId) {
  const c = data?.container ?? data ?? {};
  const problems = [];
  const surveys = c.Surveys ?? [];
  if (!surveys.length) throw new Error('This file has no Survey rows. Is it a DataHarmonizer Survey template file?');
  const survey = surveyId ? surveys.find((s) => s.survey_id === surveyId) : surveys[0];
  if (!survey) throw new Error(`Survey "${surveyId}" is not in this file.`);
  const sid = survey.survey_id;
  const mine = (tab) => byOrder((c[tab] ?? []).filter((r) => !r.survey_id || r.survey_id === sid).map(normalize));

  const items = new Map(); // id -> { kind, row }
  const claim = (id, kind, row) => {
    if (!id) {
      problems.push({ level: 'error', text: `A ${kind} row has no ID.`, row });
      return false;
    }
    if (items.has(id)) {
      problems.push({ level: 'error', text: `ID "${id}" is used by a ${items.get(id).kind} and a ${kind}. IDs must be unique within a survey.` });
      return false;
    }
    items.set(id, { kind, row });
    return true;
  };

  const sections = mine('Sections').filter((r) => claim(r.section_id, 'section', r));
  const elements = mine('Elements').filter((r) => claim(r.element_id, 'element', r));
  const choices = mine('Choices').filter((r) => claim(r.choice_id, 'choice', r));
  const messages = mine('Messages').filter((r) => claim(r.message_id, 'message', r));
  const rules = mine('Rules').filter((r) => claim(r.rule_id, 'rule', r));

  const kindOf = (id) => items.get(id)?.kind;
  const ref = (owner, id, kinds) => {
    const k = kindOf(id);
    if (!k) problems.push({ level: 'warning', text: `${owner} refers to "${id}", which is not in the survey.` });
    else if (kinds && !kinds.includes(k)) problems.push({ level: 'warning', text: `${owner} refers to ${k} "${id}", but expects a ${kinds.join(' or ')}.` });
    return !!k;
  };

  // Sections ------------------------------------------------------------
  const sectionKids = new Map();
  const topSections = [];
  for (const s of sections) {
    if (s.parent_section_id && ref(`Section "${s.section_id}"`, s.parent_section_id, ['section'])) {
      if (!sectionKids.has(s.parent_section_id)) sectionKids.set(s.parent_section_id, []);
      sectionKids.get(s.parent_section_id).push(s);
    } else topSections.push(s);
  }

  // Elements ------------------------------------------------------------
  const sectionElements = new Map();
  const followUps = new Map(); // choice id -> elements
  for (const q of elements) {
    if (!ref(`Element "${q.element_id}"`, q.section_id, ['section'])) continue;
    if (q.parent_choice_id) {
      if (!ref(`Element "${q.element_id}"`, q.parent_choice_id, ['choice'])) continue;
      if (!followUps.has(q.parent_choice_id)) followUps.set(q.parent_choice_id, []);
      followUps.get(q.parent_choice_id).push(q);
    } else {
      if (!sectionElements.has(q.section_id)) sectionElements.set(q.section_id, []);
      sectionElements.get(q.section_id).push(q);
    }
    for (const m of list(q.help_message_ids)) ref(`Element "${q.element_id}" help`, m, ['message']);
  }

  // Choices -------------------------------------------------------------
  const questionChoices = new Map();
  const choiceQuestion = new Map();
  for (const ch of choices) {
    if (!ref(`Choice "${ch.choice_id}"`, ch.element_id, ['element'])) continue;
    if (!questionChoices.has(ch.element_id)) questionChoices.set(ch.element_id, []);
    questionChoices.get(ch.element_id).push(ch);
    choiceQuestion.set(ch.choice_id, ch.element_id);
    for (const m of list(ch.help_message_ids)) ref(`Choice "${ch.choice_id}" help`, m, ['message']);
  }

  // Rules ---------------------------------------------------------------
  const ruleIndex = new Map(rules.map((r) => [r.rule_id, { ...r, conditions: [], actions: [], triggers: list(r.trigger_ids), match: r.match || 'all' }]));
  for (const cnd of mine('RuleConditions')) {
    const r = ruleIndex.get(cnd.rule_id);
    if (!r) { problems.push({ level: 'warning', text: `A rule condition names rule "${cnd.rule_id}", which is not in the survey.` }); continue; }
    ref(`Rule "${cnd.rule_id}" condition`, cnd.subject_id, ['choice', 'element', 'rule', 'section']);
    r.conditions.push({ subject: cnd.subject_id, operator: cnd.operator || 'is_true', value: cnd.value ?? '' });
  }
  for (const act of mine('RuleActions')) {
    const r = ruleIndex.get(act.rule_id);
    if (!r) { problems.push({ level: 'warning', text: `A rule action names rule "${act.rule_id}", which is not in the survey.` }); continue; }
    const action = act.action;
    if (!STATE_ACTIONS.has(action) && !MESSAGE_ACTIONS.has(action)) {
      problems.push({ level: 'warning', text: `Rule "${act.rule_id}" has an unknown action "${action}".` });
      continue;
    }
    const expect = MESSAGE_ACTIONS.has(action) ? ['message']
      : action === 'set' || action === 'clear' ? ['choice']
      : ['section', 'element', 'choice'];
    const targets = list(act.target_ids).filter((t) => ref(`Rule "${act.rule_id}" ${action}`, t, expect));
    r.actions.push({ branch: act.branch || 'then', action, targets });
  }
  for (const r of ruleIndex.values()) for (const t of r.triggers) ref(`Rule "${r.rule_id}" trigger`, t);

  for (const id of list(survey.status_choice_ids)) ref('Survey status choices', id, ['choice']);

  return {
    survey,
    items,
    kindOf,
    row: (id) => items.get(id)?.row,
    sections,
    topSections,
    sectionKids: (id) => sectionKids.get(id) ?? [],
    sectionElements: (id) => sectionElements.get(id) ?? [],
    followUps: (choiceId) => followUps.get(choiceId) ?? [],
    choicesOf: (elementId) => questionChoices.get(elementId) ?? [],
    questionOf: (choiceId) => choiceQuestion.get(choiceId),
    elements,
    choices,
    messages,
    rules: [...ruleIndex.values()],
    statusChoices: list(survey.status_choice_ids).filter((id) => kindOf(id) === 'choice'),
    problems,
  };
}
