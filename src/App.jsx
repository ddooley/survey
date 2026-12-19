import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildModel, listForms, list, isQuestion } from './model.js';
import {
  emptyResponses, evaluate, messagesFor, toggleChoice, setValue, setChoiceText,
  exportResponses, importResponses, unanswered,
} from './engine.js';
import { Html, plain, firstLine } from './html.jsx';
import { Icon } from './icons.jsx';
import defaultForm from '../forms/bail_options.json';

const SHORT_CHOICE = 32;
// After a button press that brings up a message, wait this long before
// moving to the next question, so the message is seen first.
const BUTTON_MOVE_DELAY_MS = 2000;
const MESSAGE_LABEL = { advice: 'Advice', alert: 'Alert', info: 'Information', document: 'Document' };

export default function App({ initialData = defaultForm }) {
  const [data, setData] = useState(initialData);
  const [formId, setFormId] = useState(() => listForms(initialData)[0]?.form_id);
  const [loadError, setLoadError] = useState(null);

  const model = useMemo(() => {
    try {
      return buildModel(data, formId);
    } catch (e) {
      return { error: e.message };
    }
  }, [data, formId]);

  const openFormFile = async (file) => {
    try {
      const json = JSON.parse(await file.text());
      const forms = listForms(json);
      if (!forms.length) throw new Error('This file has no Form rows. Save the form from DataHarmonizer\'s Form template as JSON.');
      setData(json);
      setFormId(forms[0].form_id);
      setLoadError(null);
    } catch (e) {
      setLoadError(`Could not open ${file.name}: ${e.message}`);
    }
  };

  if (model.error) {
    return (
      <div className="app-error">
        <h1>Form</h1>
        <p>{model.error}</p>
        <FileButton label="Open a form file" accept=".json,application/json" onFile={openFormFile} />
      </div>
    );
  }
  return (
    <FormApp
      key={`${formId}:${model.form.version ?? ''}:${model.items.size}`}
      model={model}
      forms={listForms(data)}
      formId={formId}
      onFormId={setFormId}
      onOpenForm={openFormFile}
      loadError={loadError}
    />
  );
}

function FormApp({ model, forms, formId, onFormId, onOpenForm, loadError }) {
  const { form } = model;
  const [responses, setResponses] = useState(() => emptyResponses(model));
  const [notes, setNotes] = useState([]); // messages shown in the side panel
  const [docId, setDocId] = useState(null);
  const [view, setView] = useState(() => ({ kind: 'section', id: model.topSections[0]?.section_id }));
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [showProblems, setShowProblems] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [notice, setNotice] = useState(loadError);
  const scrollFrom = useRef(null);
  const mainRef = useRef(null);

  useEffect(() => setNotice(loadError), [loadError]);

  const state = useMemo(() => evaluate(model, responses), [model, responses]);

  const showMessages = useCallback((fired) => {
    const docs = fired.filter((f) => f.type === 'document');
    const rest = fired.filter((f) => f.type !== 'document');
    setNotes(rest);
    if (docs.length) setDocId(docs[0].messageId);
  }, []);

  const change = useCallback((next, changedId) => {
    const after = evaluate(model, next);
    showMessages(messagesFor(model, state, after, changedId));
    setResponses(next);
  }, [model, state, showMessages]);

  const moveTimer = useRef(null);
  useEffect(() => () => clearTimeout(moveTimer.current), []);

  // Scroll to the question after `fromId` and flash it, like the original site did.
  const moveToNextQuestion = useCallback((fromId) => {
    if (!mainRef.current) return;
    const all = [...mainRef.current.querySelectorAll('.element.question')].filter((el) => !el.classList.contains('is-disabled'));
    const i = all.findIndex((el) => el.dataset.element === fromId);
    const next = all[i + 1];
    if (next) {
      next.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      next.classList.add('flash');
      setTimeout(() => next.classList.remove('flash'), 900);
    }
  }, []);

  const onChoice = (choiceId) => {
    clearTimeout(moveTimer.current);
    const choice = model.row(choiceId);
    const qid = model.questionOf(choiceId);
    if (choice.choice_type === 'button') {
      // A button ("Finished response") says the respondent has finished a
      // question: its rules give their messages, then the page moves on.
      const after = evaluate(model, responses, choiceId);
      const fired = messagesFor(model, state, after, choiceId);
      showMessages(fired);
      if (autoAdvance) {
        if (fired.length) moveTimer.current = setTimeout(() => moveToNextQuestion(qid), BUTTON_MOVE_DELAY_MS);
        else moveToNextQuestion(qid);
      }
      return;
    }
    const q = model.row(qid);
    if (autoAdvance && q?.element_type === 'single' && !responses.selected[choiceId]) scrollFrom.current = q.element_id;
    change(toggleChoice(model, responses, choiceId), choiceId);
  };

  // Move on after a pick-one answer, once the page shows any follow-up questions.
  useEffect(() => {
    const from = scrollFrom.current;
    scrollFrom.current = null;
    if (from) moveToNextQuestion(from);
  }, [responses, moveToNextQuestion]);

  const openHelp = (messageId) => {
    const m = model.row(messageId);
    if (!m) return;
    if (m.message_type === 'document') setDocId(messageId);
    else setNotes([{ type: 'info', messageId }]);
  };

  const ctx = {
    model, state, responses,
    onChoice,
    onValue: (qid, v) => change(setValue(responses, qid, v), qid),
    onChoiceText: (cid, t) => setResponses(setChoiceText(responses, cid, t)),
    openHelp,
  };

  const visibleTop = model.topSections.filter((s) => state.shown(s.section_id));
  const partsOf = (s) => (s.parts_as_pages ? model.sectionKids(s.section_id).filter((k) => state.shown(k.section_id)) : []);
  // The menu and the Back/Next order: top-level sections, each followed by
  // its parts when it shows them as pages.
  const nav = visibleTop.flatMap((s) => [{ s, depth: 0 }, ...partsOf(s).map((k) => ({ s: k, depth: 1 }))]);
  const go = (v) => {
    setView(v);
    setNavOpen(false);
    mainRef.current?.scrollTo?.({ top: 0 });
    window.scrollTo?.({ top: 0 });
  };

  const saveAnswers = () => {
    const record = exportResponses(model, state, responses);
    download(`${form.form_id}-answers.json`, JSON.stringify(record, null, 2));
  };
  const openAnswers = async (file) => {
    try {
      const record = JSON.parse(await file.text());
      if (record.form_id && record.form_id !== form.form_id) throw new Error(`these answers are for form "${record.form_id}"`);
      setResponses(importResponses(record));
      setNotes([]);
      setNotice(null);
    } catch (e) {
      setNotice(`Could not open ${file.name}: ${e.message}`);
    }
  };
  const [confirmReset, setConfirmReset] = useState(false);
  const startOver = () => setConfirmReset(true);
  const doReset = () => {
    setResponses(emptyResponses(model));
    setNotes([]);
    setConfirmReset(false);
  };

  const problems = state.looped
    ? [{ level: 'error', text: 'The rules keep changing each other\'s results and never settle. Check rules that set or clear choices other rules test.' }, ...model.problems]
    : model.problems;
  const missing = unanswered(model, state, responses);

  let main;
  if (view.kind === 'all') {
    main = visibleTop.map((s) => <SectionView key={s.section_id} section={s} ctx={ctx} depth={0} allParts />);
  } else {
    const s = model.row(view.id);
    const i = nav.findIndex((x) => x.s.section_id === view.id);
    const prev = nav[i - 1]?.s;
    const next = nav[i + 1]?.s;
    main = (
      <>
        {s && state.shown(view.id)
          ? <SectionView section={s} ctx={ctx} depth={0} onOpenPart={(id) => go({ kind: 'section', id })} />
          : <p className="muted">This section is not shown for the answers given so far.</p>}
        <nav className="pager" aria-label="Section navigation">
          {prev ? <button className="btn" onClick={() => go({ kind: 'section', id: prev.section_id })}><Icon name="back" /> {sectionTitle(prev)}</button> : <span />}
          {next && <button className="btn primary" onClick={() => go({ kind: 'section', id: next.section_id })}>{sectionTitle(next)} <Icon name="arrow" /></button>}
        </nav>
      </>
    );
  }

  return (
    <div className={`app ${navOpen ? 'nav-open' : ''}`}>
      <header className="topbar">
        <button className="icon-btn nav-toggle" aria-label="Menu" onClick={() => setNavOpen(!navOpen)}><Icon name="menu" /></button>
        <div className="title">
          <span className="form-title">{form.title || form.form_id}</span>
          {form.version && <span className="version">v{form.version}</span>}
        </div>
        {model.statusChoices.length > 0 && (
          <div className="status-chips" role="status" aria-label="Status">
            {model.statusChoices.map((id) => (
              <span key={id} className={`chip status ${state.selected.has(id) ? 'on' : ''}`} title={plain(model.row(id).description)}>
                {state.selected.has(id) && <Icon name="check" />}{statusLabel(model.row(id))}
              </span>
            ))}
          </div>
        )}
      </header>

      <aside className="sidenav">
        {forms.length > 1 && (
          <label className="form-select">
            <span>Form</span>
            <select value={formId} onChange={(e) => onFormId(e.target.value)}>
              {forms.map((s) => <option key={s.form_id} value={s.form_id}>{s.title}</option>)}
            </select>
          </label>
        )}
        <div className="nav-heading">Sections</div>
        <ul className="nav-list">
          {nav.map(({ s, depth }) => (
            <li key={s.section_id} className={depth ? 'part' : ''}>
              <button className={view.kind === 'section' && view.id === s.section_id ? 'active' : ''} onClick={() => go({ kind: 'section', id: s.section_id })}>
                <Icon name={SECTION_ICON[s.section_type] || 'list'} /> {sectionTitle(s)}
              </button>
            </li>
          ))}
          <li>
            <button className={view.kind === 'all' ? 'active' : ''} onClick={() => go({ kind: 'all' })}><Icon name="all" /> All in one</button>
          </li>
        </ul>
        <div className="nav-heading">Answers</div>
        <div className="nav-tools">
          <button className="btn text" onClick={saveAnswers}><Icon name="save" /> Save answers</button>
          <FileButton className="btn text" label={<><Icon name="open" /> Open answers</>} accept=".json,application/json" onFile={openAnswers} />
          <button className="btn text" onClick={() => window.print()}><Icon name="print" /> Print</button>
          <button className="btn text danger" onClick={startOver}><Icon name="reset" /> Start over</button>
          <label className="switch">
            <input type="checkbox" checked={autoAdvance} onChange={(e) => setAutoAdvance(e.target.checked)} />
            <span>Move to the next question</span>
          </label>
        </div>
        <div className="nav-heading">Form file</div>
        <div className="nav-tools">
          <FileButton className="btn text" label={<><Icon name="open" /> Open a form</>} accept=".json,application/json" onFile={onOpenForm} />
          {problems.length > 0 && (
            <button className="btn text warn" onClick={() => setShowProblems(true)}><Icon name="alert" /> {problems.length} form file {problems.length === 1 ? 'problem' : 'problems'}</button>
          )}
        </div>
      </aside>

      <main className="content" ref={mainRef}>
        {notice && <div className="banner error" role="alert">{notice}<button className="icon-btn" aria-label="Dismiss" onClick={() => setNotice(null)}><Icon name="close" /></button></div>}
        {missing.length > 0 && (
          <div className="banner muted-banner">{missing.length} required {missing.length === 1 ? 'question is' : 'questions are'} not answered yet.</div>
        )}
        {main}
      </main>

      <MessagePanel notes={notes} model={model} onClose={() => setNotes([])} onOpenDoc={setDocId} />
      <DocumentDialog model={model} id={docId} onClose={() => setDocId(null)} />
      {showProblems && <ProblemsDialog problems={problems} onClose={() => setShowProblems(false)} />}
      {confirmReset && (
        <ConfirmDialog title="Start over?" text="This clears every answer in the form." okLabel="Clear answers"
          onOk={doReset} onCancel={() => setConfirmReset(false)} />
      )}
    </div>
  );
}

function sectionTitle(s) {
  return s.title || s.section_id;
}

const SECTION_ICON = { content: 'page', questionnaire: 'list', report: 'doc', printable_form: 'doc' };

function statusLabel(choice) {
  const t = firstLine(choice.description).replace(/^\[hidden\]\s*/i, '');
  return choice.value || (t.length > 28 ? `${t.slice(0, 27)}…` : t) || choice.choice_id;
}

function SectionView({ section, ctx, depth, allParts = false, onOpenPart }) {
  const { model, state } = ctx;
  if (!state.shown(section.section_id)) return null;
  const disabled = !state.enabled(section.section_id);
  const H = depth === 0 ? 'h1' : 'h2';
  const els = model.sectionElements(section.section_id).filter((e) => state.shown(e.element_id));
  const kids = model.sectionKids(section.section_id).filter((k) => state.shown(k.section_id));
  const asPages = section.parts_as_pages && !allParts && depth === 0 && onOpenPart;
  return (
    <section className={`section type-${section.section_type || 'questionnaire'} depth-${depth} ${disabled ? 'is-disabled' : ''}`} id={`section-${section.section_id}`}>
      {section.title && <H className="section-title">{section.title}</H>}
      {section.description && <Html className="section-text" text={section.description} />}
      <ElementList elements={els} ctx={ctx} numbered={section.section_type === 'questionnaire'} />
      {asPages ? (
        <ol className="parts">
          {kids.map((k, i) => (
            <li key={k.section_id}>
              <button className="part-card" onClick={() => onOpenPart(k.section_id)}>
                <span className="part-num">{i + 1}</span>
                <span className="part-title">{sectionTitle(k)}</span>
                <Icon name="arrow" />
              </button>
            </li>
          ))}
        </ol>
      ) : kids.map((k) => <SectionView key={k.section_id} section={k} ctx={ctx} depth={depth + 1} allParts={allParts} />)}
    </section>
  );
}

// Elements in order; runs of references become one reference list.
function ElementList({ elements, ctx, numbered }) {
  const out = [];
  let refs = [];
  let n = 0;
  const flush = () => {
    if (refs.length) out.push(<ReferenceList key={`refs-${refs[0].element_id}`} refs={refs} ctx={ctx} />);
    refs = [];
  };
  for (const e of elements) {
    if (e.element_type === 'reference') { refs.push(e); continue; }
    flush();
    out.push(<ElementView key={e.element_id} e={e} ctx={ctx} number={numbered && isQuestion(e) ? ++n : null} />);
  }
  flush();
  return out;
}

function ReferenceList({ refs, ctx }) {
  return (
    <ul className="references">
      {refs.map((r) => (
        <li key={r.element_id} id={`e-${r.element_id}`} data-element={r.element_id} className={ctx.state.enabled(r.element_id) ? '' : 'is-disabled'}>
          <div className="ref-name">
            {r.see_also && /^(https?:|mailto:)/i.test(r.see_also)
              ? <a href={r.see_also} target="_blank" rel="noreferrer noopener">{r.name || r.see_also}</a>
              : <strong>{r.name || r.element_id}</strong>}
          </div>
          <Html className="ref-text" text={r.description} />
          {r.see_also && <div className="ref-link">{r.see_also}</div>}
        </li>
      ))}
    </ul>
  );
}

function ElementView({ e, ctx, number }) {
  const { model, state } = ctx;
  const id = e.element_id;
  if (!state.shown(id)) return null;
  const enabled = state.enabled(id);
  const type = e.element_type || 'text_block';
  const cls = `element type-${type} ${enabled ? '' : 'is-disabled'} ${isQuestion(e) ? 'question' : 'is-text'}`;
  if (!isQuestion(e)) {
    return (
      <div className={cls} data-element={id} id={`e-${id}`}>
        {e.name && <h3 className="block-title">{e.name}</h3>}
        <Html text={e.description} />
        <HelpIcons ids={e.help_message_ids} ctx={ctx} />
      </div>
    );
  }
  const choices = model.choicesOf(id).filter((c) => state.shown(c.choice_id));
  const options = choices.filter((c) => c.choice_type !== 'button');
  const buttons = choices.filter((c) => c.choice_type === 'button');
  const chips = options.length > 0 && options.length <= 8 && options.every((c) => plain(c.description).length <= SHORT_CHOICE && !/<(p|br|ul|ol|table)\b/i.test(c.description || '') && !c.help_message_ids?.length && c.choice_type !== 'with_text');
  const promptId = `prompt-${id}`;
  return (
    <div className={cls} data-element={id} id={`e-${id}`}>
      <div className="prompt" id={promptId}>
        {number && <span className="qnum">{number}</span>}
        <Html text={e.description} />
        {e.required && <span className="required" title="Required">*</span>}
        <HelpIcons ids={e.help_message_ids} ctx={ctx} />
      </div>
      {(type === 'single' || type === 'multiple') && (
        <div className={chips ? 'chips' : 'options'} role={type === 'single' ? 'radiogroup' : 'group'} aria-labelledby={promptId}>
          {options.map((c) => (
            <ChoiceView key={c.choice_id} c={c} ctx={ctx} multiple={type === 'multiple'} chip={chips} disabled={!enabled || !state.enabled(c.choice_id)} />
          ))}
        </div>
      )}
      {buttons.length > 0 && (
        <div className="question-buttons">
          {buttons.map((b) => (
            <div key={b.choice_id} className="button-row">
              <button className="btn tonal" disabled={!enabled || !state.enabled(b.choice_id)} onClick={() => ctx.onChoice(b.choice_id)}>{b.value || 'Finished response'}</button>
              {plain(b.description) && <Html className="button-text" text={b.description} />}
            </div>
          ))}
        </div>
      )}
      {type === 'text' && <TextEntry q={e} ctx={ctx} disabled={!enabled} />}
      {type === 'textarea' && <TextEntry q={e} ctx={ctx} disabled={!enabled} multiline />}
      {type === 'number' && <TextEntry q={e} ctx={ctx} disabled={!enabled} kind="number" />}
      {type === 'date' && <TextEntry q={e} ctx={ctx} disabled={!enabled} kind="date" />}
      {options.filter((c) => state.selected.has(c.choice_id)).map((c) => {
        const ups = model.followUps(c.choice_id).filter((f) => state.shown(f.element_id));
        if (!ups.length) return null;
        return (
          <div key={c.choice_id} className="followups" aria-label={`Follow-up to ${plain(c.description)}`}>
            <ElementList elements={ups} ctx={ctx} numbered={false} />
          </div>
        );
      })}
    </div>
  );
}

function HelpIcons({ ids, ctx }) {
  const msgs = list(ids).map((id) => ctx.model.row(id)).filter(Boolean);
  if (!msgs.length) return null;
  return (
    <span className="help-icons">
      {msgs.map((m) => (
        <button key={m.message_id} type="button" className="icon-btn small" title={m.title || (m.message_type === 'document' ? 'Read the document' : 'Help')}
          aria-label={m.title || (m.message_type === 'document' ? 'Read the document' : 'Help')} onClick={() => ctx.openHelp(m.message_id)}>
          <Icon name={m.message_type === 'document' ? 'book' : 'info'} />
        </button>
      ))}
    </span>
  );
}

function ChoiceView({ c, ctx, multiple, chip, disabled }) {
  const { state, responses } = ctx;
  const on = state.selected.has(c.choice_id);
  const userOnly = !!responses.selected[c.choice_id];
  const byRule = on && !userOnly;
  const role = multiple && c.choice_type !== 'exclusive' ? 'checkbox' : 'radio';
  const click = () => !disabled && ctx.onChoice(c.choice_id);
  if (chip) {
    return (
      <button type="button" role={role} aria-checked={on} disabled={disabled} className={`chip choice ${on ? 'on' : ''} ${byRule ? 'by-rule' : ''}`} onClick={click} id={`c-${c.choice_id}`}>
        {on && <Icon name="check" />}<Html inline text={c.description} />
      </button>
    );
  }
  return (
    <div className={`option ${on ? 'on' : ''} ${disabled ? 'is-disabled' : ''} ${byRule ? 'by-rule' : ''}`}>
      <button type="button" role={role} aria-checked={on} disabled={disabled} className="option-hit" onClick={click} id={`c-${c.choice_id}`}>
        <span className={`mark ${role}`} aria-hidden="true">{on && <Icon name={role === 'radio' ? 'dot' : 'check'} />}</span>
        <Html className="option-text" text={c.description} />
      </button>
      <HelpIcons ids={c.help_message_ids} ctx={ctx} />
      {c.choice_type === 'with_text' && on && (
        <input className="field inline" aria-label={`Details for ${plain(c.description)}`} value={responses.choiceText?.[c.choice_id] ?? ''}
          onChange={(e) => ctx.onChoiceText(c.choice_id, e.target.value)} disabled={disabled} />
      )}
      {byRule && <span className="rule-note" title="Selected by the form's rules">auto</span>}
    </div>
  );
}

function TextEntry({ q, ctx, disabled, multiline, kind = 'text' }) {
  const value = ctx.responses.values?.[q.element_id] ?? '';
  const common = {
    className: 'field',
    value,
    disabled,
    placeholder: q.placeholder || '',
    'aria-labelledby': `prompt-${q.element_id}`,
    onChange: (e) => ctx.onValue(q.element_id, e.target.value),
  };
  if (multiline) return <textarea rows={4} {...common} />;
  const extra = kind === 'number' ? { min: q.minimum_value ?? undefined, max: q.maximum_value ?? undefined, step: 'any' } : {};
  return <input type={kind} {...common} {...extra} />;
}

function MessagePanel({ notes, model, onClose, onOpenDoc }) {
  if (!notes.length) return null;
  return (
    <aside className="message-panel" aria-live="polite">
      <div className="message-head">
        <span>Messages</span>
        <button className="icon-btn" aria-label="Close messages" onClick={onClose}><Icon name="close" /></button>
      </div>
      {notes.map((n, i) => {
        const m = model.row(n.messageId);
        if (!m) return null;
        return (
          <div key={`${n.messageId}-${i}`} className={`message ${n.type}`}>
            <div className="message-type"><Icon name={n.type === 'alert' ? 'alert' : n.type === 'advice' ? 'bulb' : 'info'} /> {MESSAGE_LABEL[n.type]}{m.title ? `: ${m.title}` : ''}</div>
            <Html text={m.description} />
            {m.message_type === 'document' && <button className="btn text" onClick={() => onOpenDoc(m.message_id)}>Open as a page</button>}
          </div>
        );
      })}
    </aside>
  );
}

function DocumentDialog({ model, id, onClose }) {
  const ref = useRef(null);
  const m = id ? model.row(id) : null;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (m && !d.open) d.showModal?.();
    if (!m && d.open) d.close?.();
  }, [m]);
  return (
    <dialog ref={ref} className="doc-dialog" onClose={onClose} onCancel={onClose}>
      {m && (
        <>
          <div className="dialog-head">
            <h2>{m.title || 'Document'}</h2>
            <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
          </div>
          <div className="dialog-body"><Html text={m.description} /></div>
          <div className="dialog-foot"><button className="btn primary" onClick={onClose}><Icon name="back" /> Return to the form</button></div>
        </>
      )}
    </dialog>
  );
}

function ProblemsDialog({ problems, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal?.(); }, []);
  return (
    <dialog ref={ref} className="doc-dialog" onClose={onClose} onCancel={onClose}>
      <div className="dialog-head">
        <h2>Form file problems</h2>
        <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="dialog-body">
        <p className="muted">These come from the form file. Fix them in DataHarmonizer and open the file again. The form still runs; references that do not resolve are skipped.</p>
        <ul className="problems">
          {problems.map((p, i) => <li key={i} className={p.level}>{p.text}</li>)}
        </ul>
      </div>
    </dialog>
  );
}

function ConfirmDialog({ title, text, okLabel, onOk, onCancel }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal?.(); }, []);
  return (
    <dialog ref={ref} className="doc-dialog small" onClose={onCancel} onCancel={onCancel}>
      <div className="dialog-head"><h2>{title}</h2></div>
      <div className="dialog-body"><p>{text}</p></div>
      <div className="dialog-foot gap">
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn primary danger-fill" onClick={onOk}>{okLabel}</button>
      </div>
    </dialog>
  );
}

function FileButton({ label, accept, onFile, className = 'btn' }) {
  const ref = useRef(null);
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.click()}>{label}</button>
      <input ref={ref} type="file" accept={accept} hidden onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) onFile(f);
        e.target.value = '';
      }} />
    </>
  );
}

function download(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
