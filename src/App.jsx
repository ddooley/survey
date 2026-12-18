import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildModel, listSurveys, list } from './model.js';
import {
  emptyResponses, evaluate, messagesFor, toggleChoice, setValue, setChoiceText,
  exportResponses, importResponses, unanswered,
} from './engine.js';
import { Markdown, plain } from './markdown.jsx';
import { Icon } from './icons.jsx';
import defaultSurvey from '../surveys/bail_options.json';

const SHORT_CHOICE = 32;
const MESSAGE_LABEL = { advice: 'Advice', alert: 'Alert', info: 'Information', document: 'Document' };

export default function App({ initialData = defaultSurvey }) {
  const [data, setData] = useState(initialData);
  const [surveyId, setSurveyId] = useState(() => listSurveys(initialData)[0]?.survey_id);
  const [loadError, setLoadError] = useState(null);

  const model = useMemo(() => {
    try {
      return buildModel(data, surveyId);
    } catch (e) {
      return { error: e.message };
    }
  }, [data, surveyId]);

  const openSurveyFile = async (file) => {
    try {
      const json = JSON.parse(await file.text());
      const surveys = listSurveys(json);
      if (!surveys.length) throw new Error('This file has no Survey rows. Save the survey from DataHarmonizer\'s Survey template as JSON.');
      setData(json);
      setSurveyId(surveys[0].survey_id);
      setLoadError(null);
    } catch (e) {
      setLoadError(`Could not open ${file.name}: ${e.message}`);
    }
  };

  if (model.error) {
    return (
      <div className="app-error">
        <h1>Survey</h1>
        <p>{model.error}</p>
        <FileButton label="Open a survey file" accept=".json,application/json" onFile={openSurveyFile} />
      </div>
    );
  }
  return (
    <SurveyApp
      key={`${surveyId}:${model.survey.version ?? ''}:${model.items.size}`}
      model={model}
      surveys={listSurveys(data)}
      surveyId={surveyId}
      onSurveyId={setSurveyId}
      onOpenSurvey={openSurveyFile}
      loadError={loadError}
    />
  );
}

function SurveyApp({ model, surveys, surveyId, onSurveyId, onOpenSurvey, loadError }) {
  const { survey } = model;
  const [responses, setResponses] = useState(() => emptyResponses(model));
  const [notes, setNotes] = useState([]); // messages shown in the side panel
  const [docId, setDocId] = useState(null);
  const [view, setView] = useState(() => (survey.start_message_id && model.row(survey.start_message_id)
    ? { kind: 'page', id: survey.start_message_id }
    : model.pages[0] ? { kind: 'page', id: model.pages[0].message_id } : { kind: 'section', id: model.topSections[0]?.section_id }));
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

  const onChoice = (choiceId) => {
    const choice = model.row(choiceId);
    if (choice.choice_type === 'button') {
      const after = evaluate(model, responses, choiceId);
      showMessages(messagesFor(model, state, after, choiceId));
      return;
    }
    const q = model.row(model.questionOf(choiceId));
    if (autoAdvance && q?.input_type === 'single' && !responses.selected[choiceId]) scrollFrom.current = q.question_id;
    change(toggleChoice(model, responses, choiceId), choiceId);
  };

  // Move to the next question after a pick-one answer, like the original site did.
  useEffect(() => {
    const from = scrollFrom.current;
    scrollFrom.current = null;
    if (!from || !mainRef.current) return;
    const all = [...mainRef.current.querySelectorAll('[data-question]')].filter((el) => !el.classList.contains('is-statement') && !el.classList.contains('is-disabled'));
    const i = all.findIndex((el) => el.dataset.question === from);
    const next = all[i + 1];
    if (next) {
      next.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      next.classList.add('flash');
      setTimeout(() => next.classList.remove('flash'), 900);
    }
  }, [responses]);

  const openHelp = (messageId) => {
    const m = model.row(messageId);
    if (!m) return;
    if (m.message_type === 'document' || m.message_type === 'page') setDocId(messageId);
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
  const go = (v) => {
    setView(v);
    setNavOpen(false);
    mainRef.current?.scrollTo?.({ top: 0 });
    window.scrollTo?.({ top: 0 });
  };

  const saveAnswers = () => {
    const record = exportResponses(model, state, responses);
    download(`${survey.survey_id}-answers.json`, JSON.stringify(record, null, 2));
  };
  const openAnswers = async (file) => {
    try {
      const record = JSON.parse(await file.text());
      if (record.survey_id && record.survey_id !== survey.survey_id) throw new Error(`these answers are for survey "${record.survey_id}"`);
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
  if (view.kind === 'page') {
    const page = model.row(view.id);
    main = (
      <article className="page">
        {page?.title && <h1>{page.title}</h1>}
        <Markdown text={page?.text} />
        {model.topSections[0] && (
          <div className="page-actions">
            <button className="btn primary" onClick={() => go({ kind: 'section', id: visibleTop[0]?.section_id })}>
              Start the survey <Icon name="arrow" />
            </button>
          </div>
        )}
      </article>
    );
  } else if (view.kind === 'all') {
    main = visibleTop.map((s) => <SectionView key={s.section_id} section={s} ctx={ctx} depth={0} />);
  } else {
    const s = model.row(view.id);
    const i = visibleTop.findIndex((x) => x.section_id === view.id);
    const prev = visibleTop[i - 1];
    const next = visibleTop[i + 1];
    main = (
      <>
        {s && state.shown(view.id)
          ? <SectionView section={s} ctx={ctx} depth={0} />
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
          <span className="survey-title">{survey.title || survey.survey_id}</span>
          {survey.version && <span className="version">v{survey.version}</span>}
        </div>
        {model.statusChoices.length > 0 && (
          <div className="status-chips" role="status" aria-label="Status">
            {model.statusChoices.map((id) => (
              <span key={id} className={`chip status ${state.selected.has(id) ? 'on' : ''}`} title={plain(model.row(id).text)}>
                {state.selected.has(id) && <Icon name="check" />}{statusLabel(model.row(id))}
              </span>
            ))}
          </div>
        )}
      </header>

      <aside className="sidenav">
        {surveys.length > 1 && (
          <label className="survey-select">
            <span>Survey</span>
            <select value={surveyId} onChange={(e) => onSurveyId(e.target.value)}>
              {surveys.map((s) => <option key={s.survey_id} value={s.survey_id}>{s.title}</option>)}
            </select>
          </label>
        )}
        {model.pages.length > 0 && (
          <ul className="nav-list">
            {model.pages.map((p) => (
              <li key={p.message_id}>
                <button className={view.kind === 'page' && view.id === p.message_id ? 'active' : ''} onClick={() => go({ kind: 'page', id: p.message_id })}>
                  <Icon name="page" /> {p.title || p.message_id}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="nav-heading">Sections</div>
        <ul className="nav-list">
          {visibleTop.map((s) => (
            <li key={s.section_id}>
              <button className={view.kind === 'section' && view.id === s.section_id ? 'active' : ''} onClick={() => go({ kind: 'section', id: s.section_id })}>
                <Icon name={s.section_type === 'questionnaire' ? 'list' : 'doc'} /> {sectionTitle(s)}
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
        <div className="nav-heading">Survey file</div>
        <div className="nav-tools">
          <FileButton className="btn text" label={<><Icon name="open" /> Open a survey</>} accept=".json,application/json" onFile={onOpenSurvey} />
          {problems.length > 0 && (
            <button className="btn text warn" onClick={() => setShowProblems(true)}><Icon name="alert" /> {problems.length} survey file {problems.length === 1 ? 'problem' : 'problems'}</button>
          )}
        </div>
      </aside>

      <main className="content" ref={mainRef}>
        {notice && <div className="banner error" role="alert">{notice}<button className="icon-btn" aria-label="Dismiss" onClick={() => setNotice(null)}><Icon name="close" /></button></div>}
        {missing.length > 0 && view.kind !== 'page' && (
          <div className="banner muted-banner">{missing.length} required {missing.length === 1 ? 'question is' : 'questions are'} not answered yet.</div>
        )}
        {main}
      </main>

      <MessagePanel notes={notes} model={model} onClose={() => setNotes([])} onOpenDoc={setDocId} />
      <DocumentDialog model={model} id={docId} onClose={() => setDocId(null)} />
      {showProblems && <ProblemsDialog problems={problems} onClose={() => setShowProblems(false)} />}
      {confirmReset && (
        <ConfirmDialog title="Start over?" text="This clears every answer in the survey." okLabel="Clear answers"
          onOk={doReset} onCancel={() => setConfirmReset(false)} />
      )}
    </div>
  );
}

function sectionTitle(s) {
  return s.title || s.section_id;
}

function statusLabel(choice) {
  const t = plain(String(choice.text || '').split('\n')[0]).replace(/^\[hidden\]\s*/i, '');
  return choice.value || (t.length > 28 ? `${t.slice(0, 27)}…` : t) || choice.choice_id;
}

function SectionView({ section, ctx, depth }) {
  const { model, state } = ctx;
  if (!state.shown(section.section_id)) return null;
  const disabled = !state.enabled(section.section_id);
  const H = depth === 0 ? 'h1' : 'h2';
  const qs = model.sectionQuestions(section.section_id).filter((q) => state.shown(q.question_id));
  const kids = model.sectionKids(section.section_id);
  let n = 0;
  return (
    <section className={`section type-${section.section_type || 'questionnaire'} depth-${depth} ${disabled ? 'is-disabled' : ''}`} id={`section-${section.section_id}`}>
      {section.title && <H className="section-title">{section.title}</H>}
      {section.text && <Markdown className="section-text" text={section.text} />}
      {qs.map((q) => (
        <QuestionView key={q.question_id} q={q} ctx={ctx} number={q.input_type === 'statement' || section.section_type !== 'questionnaire' ? null : ++n} />
      ))}
      {kids.map((k) => <SectionView key={k.section_id} section={k} ctx={ctx} depth={depth + 1} />)}
    </section>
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

function QuestionView({ q, ctx, number }) {
  const { model, state } = ctx;
  const id = q.question_id;
  if (!state.shown(id)) return null;
  const enabled = state.enabled(id);
  const type = q.input_type || 'single';
  const cls = `question type-${type} ${enabled ? '' : 'is-disabled'} ${type === 'statement' ? 'is-statement' : ''}`;
  if (type === 'statement') {
    return (
      <div className={cls} data-question={id} id={`q-${id}`}>
        <Markdown text={q.text} />
        <HelpIcons ids={q.help_message_ids} ctx={ctx} />
      </div>
    );
  }
  const choices = model.choicesOf(id).filter((c) => state.shown(c.choice_id));
  const options = choices.filter((c) => c.choice_type !== 'button');
  const buttons = choices.filter((c) => c.choice_type === 'button');
  const chips = options.length > 0 && options.length <= 8 && options.every((c) => plain(c.text).length <= SHORT_CHOICE && !String(c.text).includes('\n') && !c.help_message_ids?.length && c.choice_type !== 'with_text');
  const promptId = `prompt-${id}`;
  return (
    <div className={cls} data-question={id} id={`q-${id}`}>
      <div className="prompt" id={promptId}>
        {number && <span className="qnum">{number}</span>}
        <Markdown text={q.text} />
        {q.required && <span className="required" title="Required">*</span>}
        <HelpIcons ids={q.help_message_ids} ctx={ctx} />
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
              <button className="btn tonal" disabled={!enabled || !state.enabled(b.choice_id)} onClick={() => ctx.onChoice(b.choice_id)}>{b.value || 'Continue'}</button>
              {plain(b.text) && <Markdown className="button-text" text={b.text} />}
            </div>
          ))}
        </div>
      )}
      {type === 'text' && <TextEntry q={q} ctx={ctx} disabled={!enabled} />}
      {type === 'textarea' && <TextEntry q={q} ctx={ctx} disabled={!enabled} multiline />}
      {type === 'number' && <TextEntry q={q} ctx={ctx} disabled={!enabled} kind="number" />}
      {type === 'date' && <TextEntry q={q} ctx={ctx} disabled={!enabled} kind="date" />}
      {options.filter((c) => state.selected.has(c.choice_id)).map((c) => {
        const ups = model.followUps(c.choice_id).filter((f) => state.shown(f.question_id));
        if (!ups.length) return null;
        return (
          <div key={c.choice_id} className="followups" aria-label={`Follow-up to ${plain(c.text)}`}>
            {ups.map((f) => <QuestionView key={f.question_id} q={f} ctx={ctx} number={null} />)}
          </div>
        );
      })}
    </div>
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
        {on && <Icon name="check" />}<Markdown inlineOnly text={c.text} />
      </button>
    );
  }
  return (
    <div className={`option ${on ? 'on' : ''} ${disabled ? 'is-disabled' : ''} ${byRule ? 'by-rule' : ''}`}>
      <button type="button" role={role} aria-checked={on} disabled={disabled} className="option-hit" onClick={click} id={`c-${c.choice_id}`}>
        <span className={`mark ${role}`} aria-hidden="true">{on && <Icon name={role === 'radio' ? 'dot' : 'check'} />}</span>
        <Markdown className="option-text" text={c.text} />
      </button>
      <HelpIcons ids={c.help_message_ids} ctx={ctx} />
      {c.choice_type === 'with_text' && on && (
        <input className="field inline" aria-label={`Details for ${plain(c.text)}`} value={responses.choiceText?.[c.choice_id] ?? ''}
          onChange={(e) => ctx.onChoiceText(c.choice_id, e.target.value)} disabled={disabled} />
      )}
      {byRule && <span className="rule-note" title="Selected by the survey's rules">auto</span>}
    </div>
  );
}

function TextEntry({ q, ctx, disabled, multiline, kind = 'text' }) {
  const value = ctx.responses.values?.[q.question_id] ?? '';
  const common = {
    className: 'field',
    value,
    disabled,
    placeholder: q.placeholder || '',
    'aria-labelledby': `prompt-${q.question_id}`,
    onChange: (e) => ctx.onValue(q.question_id, e.target.value),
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
            <Markdown text={m.text} />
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
          <div className="dialog-body"><Markdown text={m.text} /></div>
          <div className="dialog-foot"><button className="btn primary" onClick={onClose}><Icon name="back" /> Return to the survey</button></div>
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
        <h2>Survey file problems</h2>
        <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="dialog-body">
        <p className="muted">These come from the survey file. Fix them in DataHarmonizer and open the file again. The survey still runs; references that do not resolve are skipped.</p>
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
