import { describe, it, expect } from 'vitest';
import { buildModel } from '../src/model.js';
import { emptyResponses, evaluate, messagesFor, toggleChoice, setValue, unanswered } from '../src/engine.js';
import bail from '../surveys/bail_options.json';

const S = 'demo';
const tiny = {
  container: {
    Surveys: [{ survey_id: S, title: 'Demo', status_choice_ids: ['flag_risk'] }],
    Sections: [
      { survey_id: S, section_id: 's1', order: 1, title: 'One', section_type: 'questionnaire' },
      { survey_id: S, section_id: 'rep', order: 2, title: 'Report', section_type: 'report' },
    ],
    Elements: [
      { survey_id: S, element_id: 'q_smoke', section_id: 's1', order: 1, description: 'Do you smoke?', element_type: 'single' },
      { survey_id: S, element_id: 'q_per_day', section_id: 's1', parent_choice_id: 'smoke_yes', order: 1, description: 'How many a day?', element_type: 'number', required: true },
      { survey_id: S, element_id: 'q_symptoms', section_id: 's1', order: 2, description: 'Symptoms', element_type: 'multiple' },
      { survey_id: S, element_id: 'q_flags', section_id: 'rep', order: 1, description: 'Flags', element_type: 'multiple', initially: 'hidden' },
      { survey_id: S, element_id: 'stmt_heavy', section_id: 'rep', order: 2, description: 'Heavy smoker.', element_type: 'text_block', initially: 'hidden' },
    ],
    Choices: [
      { survey_id: S, choice_id: 'smoke_yes', element_id: 'q_smoke', order: 1, description: 'Yes' },
      { survey_id: S, choice_id: 'smoke_no', element_id: 'q_smoke', order: 2, description: 'No' },
      { survey_id: S, choice_id: 'cough', element_id: 'q_symptoms', order: 1, description: 'Cough' },
      { survey_id: S, choice_id: 'fever', element_id: 'q_symptoms', order: 2, description: 'Fever' },
      { survey_id: S, choice_id: 'none', element_id: 'q_symptoms', order: 3, description: 'None', choice_type: 'exclusive' },
      { survey_id: S, choice_id: 'done', element_id: 'q_symptoms', order: 4, description: 'Done', choice_type: 'button', value: 'Done' },
      { survey_id: S, choice_id: 'flag_risk', element_id: 'q_flags', order: 1, description: 'At risk' },
    ],
    Messages: [
      { survey_id: S, message_id: 'm_heavy', message_type: 'help', description: 'Consider a referral.' },
      { survey_id: S, message_id: 'm_both', message_type: 'help', description: 'Cough and fever.' },
    ],
    Rules: [
      { survey_id: S, rule_id: 'r_heavy', order: 1 },
      { survey_id: S, rule_id: 'r_risk', order: 2, match: 'any' },
      { survey_id: S, rule_id: 'r_done', order: 3, trigger_ids: ['done'] },
    ],
    RuleConditions: [
      { survey_id: S, rule_id: 'r_heavy', order: 1, subject_id: 'smoke_yes' },
      { survey_id: S, rule_id: 'r_heavy', order: 2, subject_id: 'q_per_day', operator: 'at_least', value: '20' },
      { survey_id: S, rule_id: 'r_risk', order: 1, subject_id: 'r_heavy' },
      { survey_id: S, rule_id: 'r_risk', order: 2, subject_id: 'q_symptoms', operator: 'count_at_least', value: '2' },
      { survey_id: S, rule_id: 'r_done', order: 1, subject_id: 'cough' },
      { survey_id: S, rule_id: 'r_done', order: 2, subject_id: 'fever' },
    ],
    RuleActions: [
      { survey_id: S, rule_id: 'r_heavy', order: 1, action: 'show', target_ids: ['stmt_heavy'] },
      { survey_id: S, rule_id: 'r_heavy', order: 2, action: 'advice', target_ids: ['m_heavy'] },
      { survey_id: S, rule_id: 'r_risk', order: 1, action: 'set', target_ids: ['flag_risk'] },
      { survey_id: S, rule_id: 'r_done', order: 1, action: 'alert', target_ids: ['m_both'] },
    ],
  },
};

describe('model', () => {
  it('indexes and links the tabs', () => {
    const m = buildModel(tiny);
    expect(m.problems).toEqual([]);
    expect(m.sectionElements('s1').map((q) => q.element_id)).toEqual(['q_smoke', 'q_symptoms']);
    expect(m.followUps('smoke_yes').map((q) => q.element_id)).toEqual(['q_per_day']);
    expect(m.rules[0].conditions).toHaveLength(2);
  });
  it('reports duplicate and unknown ids', () => {
    const bad = structuredClone(tiny);
    bad.container.Choices.push({ survey_id: S, choice_id: 'cough', element_id: 'q_symptoms', description: 'again' });
    bad.container.RuleActions.push({ survey_id: S, rule_id: 'r_heavy', order: 3, action: 'show', target_ids: ['nope'] });
    const texts = buildModel(bad).problems.map((p) => p.text).join('\n');
    expect(texts).toMatch(/"cough" is used by a choice and a choice/);
    expect(texts).toMatch(/refers to "nope"/);
  });
});

describe('engine', () => {
  const m = buildModel(tiny);
  it('shows a follow-up only while its choice is selected', () => {
    let r = emptyResponses(m);
    expect(evaluate(m, r).shown('q_per_day')).toBe(false);
    r = toggleChoice(m, r, 'smoke_yes');
    expect(evaluate(m, r).shown('q_per_day')).toBe(true);
    r = toggleChoice(m, r, 'smoke_no');
    expect(r.selected.smoke_yes).toBeUndefined();
    expect(evaluate(m, r).shown('q_per_day')).toBe(false);
  });
  it('drops answers inside a follow-up that is no longer shown', () => {
    let r = toggleChoice(m, emptyResponses(m), 'smoke_yes');
    r = setValue(r, 'q_per_day', '25');
    expect(evaluate(m, r).holds.get('r_heavy')).toBe(true);
    r = toggleChoice(m, r, 'smoke_no');
    expect(evaluate(m, r).holds.get('r_heavy')).toBe(false);
  });
  it('compares numbers, chains rules and sets choices', () => {
    let r = toggleChoice(m, emptyResponses(m), 'smoke_yes');
    r = setValue(r, 'q_per_day', '5');
    let st = evaluate(m, r);
    expect(st.shown('stmt_heavy')).toBe(false);
    expect(st.selected.has('flag_risk')).toBe(false);
    r = setValue(r, 'q_per_day', '30');
    st = evaluate(m, r);
    expect(st.shown('stmt_heavy')).toBe(true);
    expect(st.selected.has('flag_risk')).toBe(true); // set by a rule though its question is hidden
  });
  it('counts selected choices and handles exclusive choices', () => {
    let r = toggleChoice(m, emptyResponses(m), 'cough');
    r = toggleChoice(m, r, 'fever');
    expect(evaluate(m, r).selected.has('flag_risk')).toBe(true);
    r = toggleChoice(m, r, 'none');
    expect(Object.keys(r.selected)).toEqual(['none']);
    r = toggleChoice(m, r, 'cough');
    expect(Object.keys(r.selected)).toEqual(['cough']);
  });
  it('fires messages when a rule starts to hold, and on a trigger', () => {
    let r = toggleChoice(m, emptyResponses(m), 'smoke_yes');
    const before = evaluate(m, r);
    r = setValue(r, 'q_per_day', '40');
    const after = evaluate(m, r);
    expect(messagesFor(m, before, after, 'q_per_day')).toEqual([{ type: 'advice', messageId: 'm_heavy', ruleId: 'r_heavy' }]);
    expect(messagesFor(m, after, evaluate(m, setValue(r, 'q_per_day', '41')), 'q_per_day')).toEqual([]);

    let r2 = toggleChoice(m, emptyResponses(m), 'cough');
    r2 = toggleChoice(m, r2, 'fever');
    const s2 = evaluate(m, r2);
    expect(messagesFor(m, s2, s2, 'fever').map((x) => x.messageId)).toEqual([]); // trigger not changed
    expect(messagesFor(m, s2, evaluate(m, r2, 'done'), 'done').map((x) => x.messageId)).toEqual(['m_both']);
  });
  it('lists required questions not answered', () => {
    const r = toggleChoice(m, emptyResponses(m), 'smoke_yes');
    expect(unanswered(m, evaluate(m, r), r).map((q) => q.element_id)).toEqual(['q_per_day']);
  });
});

describe('the converted Bail Options survey', () => {
  const m = buildModel(bail);
  const pick = (r, ...ids) => ids.reduce((acc, id) => toggleChoice(m, acc, id), r);
  it('has content, questionnaire, report, printable form and reference sections', () => {
    expect(m.topSections.map((s) => [s.section_id, s.section_type])).toEqual([
      ['introduction', 'content'], ['instructions', 'content'], ['bail_form', 'questionnaire'],
      ['section_summary', 'report'], ['section_JIR', 'printable_form'], ['references', 'content'],
    ]);
    expect(m.sectionKids('bail_form').map((s) => s.section_id)).toEqual(['section_1', 'section_2', 'section_3', 'section_4']);
    const refs = m.sectionElements('references');
    expect(refs.every((r) => r.element_type === 'reference' && r.name && r.see_also)).toBe(true);
  });
  it('loads, with only the legacy reference problems', () => {
    expect(m.survey.survey_id).toBe('bail_options');
    expect(m.problems.every((p) => p.level === 'warning')).toBe(true);
    expect(evaluate(m, emptyResponses(m)).looped).toBe(false);
  });
  it('starts as agreeable to release, with the release parts of the JIR form', () => {
    const st = evaluate(m, emptyResponses(m));
    expect(st.selected.has('status_release')).toBe(true);
    expect(st.shown('JIR_1')).toBe(true);
    expect(st.shown('JIR_9')).toBe(false);
  });
  it('a young person shows the youth summary and ticks the JIR youth box', () => {
    const r = pick(emptyResponses(m), 's1_youth');
    const st = evaluate(m, r);
    expect(st.shown('s1s_young')).toBe(true);
    expect(st.selected.has('JIR_youth')).toBe(true);
    expect(st.shown('s1_yp_release')).toBe(true); // follow-up question
    const fired = messagesFor(m, evaluate(m, emptyResponses(m)), st, 's1_youth');
    expect(fired.map((f) => f.messageId)).toContain('help_1');
  });
  it('a youth situation sets a 516 adjournment, which swaps the JIR release part for 2A', () => {
    const r = pick(emptyResponses(m), 's1_youth', 'yp_notsafe');
    const st = evaluate(m, r);
    expect(st.selected.has('status_adjourn')).toBe(true);
    expect(st.shown('JIR_2A')).toBe(true);
    expect(st.shown('JIR_1')).toBe(false);
    const pressed = evaluate(m, r, 's1_ypsituationdone');
    expect(messagesFor(m, st, pressed, 's1_ypsituationdone').map((f) => f.messageId)).toEqual(['help_8']);
  });
});

describe('DataHarmonizer saves', () => {
  it('accepts menu values saved as titles and multivalued text', () => {
    const t = structuredClone(tiny);
    t.container.Elements[2].element_type = 'Multiple';
    t.container.RuleConditions[3].operator = 'count at least';
    t.container.RuleActions[2].target_ids = 'flag_risk';
    const m = buildModel(t);
    let r = toggleChoice(m, emptyResponses(m), 'cough');
    r = toggleChoice(m, r, 'fever');
    expect(evaluate(m, r).selected.has('flag_risk')).toBe(true);
  });
});
