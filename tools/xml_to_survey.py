#!/usr/bin/env python3
"""
Convert the legacy Bail Options survey (survey_document.xml, help_document.xml,
info_document.xml, content.html, instructions.html and the hand-written rules
in index.js) into a DataHarmonizer "Survey" template JSON file.

The output is the JSON that DataHarmonizer saves for the Survey template
(web/templates/survey in DH_rework), so it can be opened, edited and saved in
DataHarmonizer, and read by the React survey engine in this repository.

Usage:
    python3 tools/xml_to_survey.py legacy/ surveys/bail_options.json

Problems found in the legacy files (duplicate IDs, references to IDs that do
not exist, help types the engine never ran) are printed as warnings.
"""

import json
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

SURVEY_ID = 'bail_options'
SCHEMA_ID = 'https://example.com/Survey'

warnings = []


def warn(msg):
    warnings.append(msg)


# ---------------------------------------------------------------- text ----

def inline_md(el):
    """Markdown for the mixed content of a <paragraph> or similar element."""
    out = [escape_md(el.text or '')]
    for child in el:
        tag = child.tag
        inner = inline_md(child)
        if tag in ('strong', 'emphasis'):
            mark = '**' if tag == 'strong' else '*'
            m = re.match(r'^(\s*)(.*?)(\s*)$', inner, re.S)
            out.append(f'{m.group(1)}{mark}{m.group(2)}{mark}{m.group(3)}' if m.group(2) else inner)
        elif tag == 'linebreak':
            out.append('\n')
        elif tag == 'link':
            href = child.get('href', '')
            if href and href != '#' and not child.get('onclick'):
                out.append(f'[{inner.strip() or href}]({href})')
            else:
                out.append(inner)
        elif tag in ('superscript', 'subscript', 'value', 'span'):
            out.append(inner)
        elif tag == 'code':
            pass
        else:
            out.append(inner)
        out.append(escape_md(child.tail or ''))
    return ''.join(out)


def escape_md(s):
    # Only * starts emphasis in the engine's markdown, so only it needs care.
    return re.sub(r'\s+', ' ', s).replace('*', '\\*')


def clean_lines(s):
    lines = [ln.strip() for ln in s.split('\n')]
    # collapse runs of blank lines made by <linebreak/><linebreak/>
    text = '\n'.join(lines)
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()


def table_md(table):
    rows = []
    for tr in table.iter('tr'):
        cells = []
        for cell in tr:
            if cell.tag in ('td', 'th'):
                txt = ' '.join(clean_lines(inline_md(p)).replace('\n', ' ') for p in cell) or clean_lines(inline_md(cell))
                cells.append(txt.replace('|', '\\|').strip() or ' ')
        if cells:
            rows.append(cells)
    if not rows:
        return ''
    width = max(len(r) for r in rows)
    rows = [r + [' '] * (width - len(r)) for r in rows]
    lines = ['| ' + ' | '.join(rows[0]) + ' |', '|' + '---|' * width]
    lines += ['| ' + ' | '.join(r) + ' |' for r in rows[1:]]
    return '\n'.join(lines)


def block_md(el):
    """Markdown for a block element: paragraph, orderedlist, table."""
    if el.tag == 'paragraph':
        if any(c.tag == 'link' and c.get('onclick', '').find('showForm') >= 0 for c in el):
            return ''  # legacy "Continue to next section" links; the engine has its own
        parts = []
        buf = ET.Element('paragraph')
        buf.text = el.text
        # tables can sit inside paragraphs; split around them
        for child in el:
            if child.tag == 'table':
                parts.append(clean_lines(inline_md(buf)))
                parts.append(table_md(child))
                buf = ET.Element('paragraph')
                buf.text = child.tail
            else:
                buf.append(child)
        parts.append(clean_lines(inline_md(buf)))
        return '\n\n'.join(p for p in parts if p)
    if el.tag in ('orderedlist', 'list', 'unorderedlist'):
        items = [clean_lines(inline_md(i)).replace('\n', ' ') for i in el if i.tag == 'item']
        if el.tag == 'orderedlist':
            return '\n'.join(f'{n}. {t}' for n, t in enumerate(items, 1))
        return '\n'.join(f'- {t}' for t in items)
    if el.tag == 'table':
        return table_md(el)
    return clean_lines(inline_md(el))


def blocks_md(els):
    return '\n\n'.join(b for b in (block_md(e) for e in els) if b)


class HtmlToMd(HTMLParser):
    """Just enough HTML to Markdown for the two static legacy pages."""

    def __init__(self):
        super().__init__()
        self.out = []
        self.in_body = False
        self.list_stack = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'body':
            self.in_body = True
        if not self.in_body:
            return
        if tag in ('p', 'div'):
            self.out.append('\n\n')
        elif tag in ('b', 'strong'):
            self.out.append('**')
        elif tag == 'br':
            self.out.append('\n')
        elif tag in ('ul', 'ol'):
            self.list_stack.append(tag)
            self.out.append('\n')
        elif tag == 'li':
            self.out.append('\n- ')
        elif tag == 'img':
            src = a.get('src', '')
            icon = {'icon_document.gif': 'Book icon:', 'icon_info.gif': 'Info icon:'}.get(src.split('/')[-1])
            if icon:
                self.out.append(f'**{icon}**')

    def handle_endtag(self, tag):
        if not self.in_body:
            return
        if tag in ('b', 'strong'):
            self.out.append('**')
        elif tag in ('p', 'div'):
            self.out.append('\n\n')
        elif tag in ('ul', 'ol') and self.list_stack:
            self.list_stack.pop()
            self.out.append('\n\n')

    def handle_data(self, data):
        if self.in_body:
            self.out.append(re.sub(r'\s+', ' ', data).replace('*', '\\*'))

    def markdown(self):
        text = ''.join(self.out)
        text = re.sub(r'\*\*\s+', '** ', text)
        text = re.sub(r'[ \t]+\n', '\n', text)
        text = re.sub(r'\n[ \t]+', '\n', text)
        text = re.sub(r'\n{3,}', '\n\n', text)
        text = text.replace('\n- \n', '\n')
        return text.strip()


def html_page_md(path):
    p = HtmlToMd()
    p.feed(path.read_text(encoding='utf-8', errors='replace'))
    return p.markdown()


def read_xml(path):
    raw = path.read_bytes()
    if raw[:2] in (b'\xff\xfe', b'\xfe\xff'):
        text = raw.decode('utf-16')
    else:
        text = raw.decode('utf-8', errors='replace')
    text = re.sub(r'<\?xml[^>]*\?>', '', text, count=1)
    return ET.fromstring(text)


# ------------------------------------------------------------- convert ----

class Converter:
    def __init__(self, src):
        self.src = Path(src)
        self.sections, self.questions, self.choices = [], [], []
        self.messages, self.rules, self.conditions, self.actions = [], [], [], []
        self.kind = {}            # id -> section|question|choice|message|rule
        self.anon = 0
        self.pending_rules = []   # (choice_id, [(help type, [ids])]) resolved after all ids are known

    def new_id(self, prefix, want):
        if want and want not in self.kind:
            return want
        if want:
            self.anon += 1
            new = f'{want}_{self.anon}'
            warn(f'duplicate id {want!r}; the second one is renamed {new!r}')
            return new
        self.anon += 1
        return f'{prefix}{self.anon}'

    def claim(self, ident, kind):
        self.kind[ident] = kind
        return ident

    # messages ---------------------------------------------------------
    def load_messages(self):
        order = 0
        for name, page_id, title in (('content.html', 'page_introduction', 'Introduction'),
                                     ('instructions.html', 'page_instructions', 'Instructions')):
            path = self.src / name
            if path.exists():
                order += 1
                self.messages.append(dict(survey_id=SURVEY_ID, message_id=self.claim(page_id, 'message'),
                                          message_type='page', order=order, title=title, text=html_page_md(path)))
        for name, mtype in (('help_document.xml', 'help'), ('info_document.xml', 'document')):
            path = self.src / name
            if not path.exists():
                continue
            root = read_xml(path)
            for h in root.iter('help'):
                mid = h.get('id')
                if not mid:
                    continue
                if mid in self.kind:
                    warn(f'{name}: duplicate message id {mid!r} skipped')
                    continue
                blocks = [c for c in h if c.tag != 'title']
                title_el = h.find('title')
                text = blocks_md(blocks)
                title = clean_lines(inline_md(title_el)) if title_el is not None else ''
                if not title and mtype == 'document':
                    # a leading bold-only paragraph is the document's heading
                    m = re.match(r'^\*\*([^*\n]+)\*\*\s*(\n\n|$)', text)
                    if m:
                        title = m.group(1).strip()
                        text = text[m.end():].strip()
                self.messages.append(dict(survey_id=SURVEY_ID, message_id=self.claim(mid, 'message'),
                                          message_type=mtype, title=title, text=text or '(empty)'))

    # survey -----------------------------------------------------------
    def load_survey(self):
        root = read_xml(self.src / 'survey_document.xml')
        version = (root.findtext('version') or '').replace('Version', '').strip()
        order = 0
        for sec in [s for s in root if s.tag == 'section']:
            order += 1
            parent = None
            if sec.get('id', '').endswith('_summary') and sec.get('id') != 'section_summary':
                parent = 'section_summary'   # legacy menu showed these together
            self.section(sec, order, parent)
        return version

    def section(self, el, order, parent):
        sid = self.claim(self.new_id('section_', el.get('id')), 'section')
        stype = 'form' if sid == 'section_JIR' else 'report' if 'summary' in sid else 'questionnaire'
        if parent is not None and parent in self.kind:
            stype = 'report'
        title = clean_lines(inline_md(el.find('title'))) if el.find('title') is not None else ''
        row = dict(survey_id=SURVEY_ID, section_id=sid, order=order, section_type=stype)
        if title:
            row['title'] = title
        if parent:
            row['parent_section_id'] = parent
        if el.tag == 'subsection':
            row['section_type'] = 'form' if sid.startswith('JIR') or parent == 'section_JIR' else row['section_type']
        cls = (el.get('class') or '').split()
        if 'hidden' in cls:
            row['initially'] = 'hidden'
        elif el.tag == 'subsection' and 'visible' not in cls:
            row['initially'] = 'hidden'
        self.sections.append(row)

        intro, n, sub = [], 0, 0
        started = False
        for child in el:
            if child.tag in ('header', 'title'):
                continue
            if child.tag == 'question':
                started = True
                n += 1
                self.question(child, sid, None, n)
            elif child.tag == 'summary':
                started = True
                n += 1
                self.statement(child, sid, n, hidden=True, want=child.get('id'))
            elif child.tag == 'subsection':
                sub += 1
                self.section(child, 1000 + sub, sid)
            elif child.tag in ('paragraph', 'table', 'orderedlist'):
                text = block_md(child)
                if not text:
                    continue
                if not started:
                    intro.append(text)
                else:
                    n += 1
                    self.statement(child, sid, n, hidden=False, want=None, text=text)
            else:
                warn(f'section {sid}: element <{child.tag}> not converted')
        if intro:
            row['text'] = '\n\n'.join(intro)

    def statement(self, el, sid, order, hidden, want, text=None):
        qid = self.claim(self.new_id('stmt_', want), 'question')
        if text is None:
            text = blocks_md([c for c in el if c.tag in ('paragraph', 'table', 'orderedlist')])
        row = dict(survey_id=SURVEY_ID, question_id=qid, section_id=sid, order=order,
                   text=text or ' ', input_type='statement')
        if hidden:
            row['initially'] = 'hidden'
        self.questions.append(row)

    def question(self, el, sid, parent_choice, order):
        qid = self.claim(self.new_id('q_', el.get('id')), 'question')
        qtype = el.get('type') or 'radio'
        answers = [a for a in el if a.tag == 'answer']
        blocks = [c for c in el if c.tag in ('paragraph', 'table', 'orderedlist')]
        text = blocks_md(blocks)
        if not answers:
            input_type = 'statement'
        else:
            input_type = {'radio': 'single', 'checkbox': 'multiple'}.get(qtype, 'single')
        row = dict(survey_id=SURVEY_ID, question_id=qid, section_id=sid, order=order,
                   text=text or ' ', input_type=input_type)
        if parent_choice:
            row['parent_choice_id'] = parent_choice
        cls = (el.get('class') or '').split()
        if 'hidden' in cls:
            row['initially'] = 'hidden'
        elif 'disabled' in cls:
            row['initially'] = 'disabled'
        elif 'visible' not in cls and not parent_choice:
            # legacy CSS hid a top-level question unless it had class "visible"
            row['initially'] = 'hidden'
        helps = self.help_ids(el, qid)
        if helps:
            row['help_message_ids'] = helps
        for h in el.findall('help'):
            if h.get('type') not in ('document', None, 'info'):
                warn(f'question {qid}: <help type="{h.get("type")}"> on a question was never run by index.js; not converted')
        self.questions.append(row)
        for i, a in enumerate(answers, 1):
            self.answer(a, qid, qtype, i, sid)

    def help_ids(self, el, owner):
        ids = []
        for h in el.findall('help'):
            if h.get('type') == 'document':
                ids += [i.text.strip() for i in h.findall('id') if i.text and i.text.strip()]
        return ids

    def answer(self, el, qid, qtype, order, sid):
        cid = self.claim(self.new_id('c_', el.get('id')), 'choice')
        atype = el.get('type') or ''
        blocks = [c for c in el if c.tag in ('paragraph', 'table', 'orderedlist')]
        text = blocks_md(blocks)
        row = dict(survey_id=SURVEY_ID, choice_id=cid, question_id=qid, order=order, text=text or ' ')
        if atype == 'button':
            row['choice_type'] = 'button'
            row['value'] = (el.findtext('value') or 'Done').strip()
        elif atype == 'radio' and qtype == 'checkbox':
            row['choice_type'] = 'exclusive'
        elif atype == 'checkbox' and qtype != 'checkbox':
            row['choice_type'] = 'inclusive'
        elif atype == 'text':
            row['choice_type'] = 'with_text'
        if el.get('state') == 'true':
            row['initially_selected'] = True
        cls = (el.get('class') or '').split()
        if 'hidden' in cls:
            row['initially'] = 'hidden'
        elif 'disabled' in cls:
            row['initially'] = 'disabled'
        helps = self.help_ids(el, cid)
        if helps:
            row['help_message_ids'] = helps
        code = ' '.join(c.text.strip() for c in el.findall('code') if c.text)
        if code:
            row['author_notes'] = code
        self.choices.append(row)

        acts = []
        for h in el.findall('help'):
            htype = h.get('type') or 'info'
            if htype == 'document':
                continue
            ids = [i.text.strip() for i in h.findall('id') if i.text and i.text.strip()]
            if ids:
                acts.append((htype, ids))
        if acts:
            if atype == 'button':
                warn(f'button {cid}: its <help> actions were never run by index.js (buttons only ran the coded rules); not converted')
            else:
                self.pending_rules.append((cid, acts))

        for i, q in enumerate([c for c in el if c.tag == 'question'], 1):
            self.question(q, sid, cid, i)

    # rules ------------------------------------------------------------
    def add_rule(self, rid, conds, actions, match='all', triggers=None, description='', notes=''):
        rid = self.claim(self.new_id('r_', rid), 'rule')
        row = dict(survey_id=SURVEY_ID, rule_id=rid, order=len(self.rules) + 1)
        if description:
            row['description'] = description
        if match != 'all':
            row['match'] = match
        if triggers:
            row['trigger_ids'] = triggers
        if notes:
            row['author_notes'] = notes
        self.rules.append(row)
        for n, c in enumerate(conds, 1):
            subject, op = (c, 'is_true') if isinstance(c, str) else c
            crow = dict(survey_id=SURVEY_ID, rule_id=rid, order=n, subject_id=subject)
            if op != 'is_true':
                crow['operator'] = op
            self.conditions.append(crow)
        for n, a in enumerate(actions, 1):
            branch, action, targets = a if len(a) == 3 else ('then', *a)
            arow = dict(survey_id=SURVEY_ID, rule_id=rid, order=n, action=action, target_ids=list(targets))
            if branch != 'then':
                arow['branch'] = branch
            self.actions.append(arow)
        return rid

    def declarative_rules(self):
        """One rule per legacy answer that carried <help> show/hide/set/advice/alert/info."""
        for cid, acts in self.pending_rules:
            actions = []
            for htype, ids in acts:
                if htype == 'hide':
                    # index.js disabled questions and answers it hid, and hid anything else
                    dis = [i for i in ids if self.kind.get(i) in ('question', 'choice')]
                    hid = [i for i in ids if i not in dis]
                    if dis:
                        actions.append(('disable', dis))
                    if hid:
                        actions.append(('hide', hid))
                elif htype == 'set':
                    sets = [i for i in ids if self.kind.get(i) == 'choice']
                    other = [i for i in ids if i not in sets]
                    if sets:
                        actions.append(('set', sets))
                    if other:
                        warn(f'choice {cid}: "set" on {other} (not choices) did nothing in index.js; converted to "show"')
                        actions.append(('show', other))
                elif htype in ('show', 'advice', 'alert', 'info'):
                    actions.append((htype, ids))
                else:
                    warn(f'choice {cid}: help type {htype!r} not converted')
            if actions:
                self.add_rule(f'r_{cid}', [cid], actions)

    def coded_rules(self):
        """The rules index.js coded by hand in doInput()'s switch statement."""
        R = self.add_rule
        R('r_ypsituationdone', ['yp_notsafe', 'yp_vneedinfo', 'yp_notresident', 'yp_needhistory', 'yp_investigation', 'yp_mentalhealth'],
          [('advice', ['help_8'])], match='any', triggers=['s1_ypsituationdone'],
          description='Done pressed with any young-person situation ticked: advise a 516 adjournment.')
        R('r_moreinfodone', ['s1_identity', 's1_address', 's1_immigration'], [('alert', ['help_17'])],
          match='any', triggers=['s1_moreinfodone'],
          description='Done pressed with identity, address or immigration ticked.')
        R('r_ydwarrantnoother', ['s1_ydwarrantnoother'],
          [('clear', ['status_release', 'status_adjourn', 'status_do', 'status_ro'])],
          description='Youth detention warrant only: clear every status but stop and youth detention.',
          notes='index.js cleared these once when clicked; here they stay cleared while the choice is selected.')
        R('r_benchwarrant_other', ['s1_warrantnobail', 's1_warrantbreach', 's1_warrantfamily', 's1_warrantnoshow'], [],
          match='any', description='Helper: any warrant type other than a bench warrant is ticked.')
        R('r_benchwarrant_advice', ['s1_benchwarrant', 'r_benchwarrant_other'], [('advice', ['help_60'])],
          description='Bench warrant together with another warrant type: advice.',
          notes='The legacy note said "IF only this is checked then ADVICE help_60 OTHERWISE status_do", but index.js did the reverse; this follows index.js.')
        R('r_benchwarrant_detain', ['s1_benchwarrant', ('r_benchwarrant_other', 'is_false')], [('set', ['status_do'])],
          description='Bench warrant alone: seek a detention order.')
        R('r_warrantnoshow_youth', ['s1_warrantnoshow', 's1_youth'], [('show', ['JIR_B9', 'JIR_C3'])])
        R('r_warrantnoshow_adult', ['s1_warrantnoshow', ('s1_youth', 'is_false')], [('show', ['JIR_B1', 'JIR_B2', 'JIR_C2'])])
        R('r_yesmultiple', ['s1_yesmultiple', 's1_newoffence', 's1_unendorsed'],
          [('alert', ['help_62']), ('set', ['status_do'])])
        R('r_yescriminalrec', ['s1_yescriminalrec', 's1_newoffence'], [('alert', ['help_63'])])
        R('r_criminalcobreach_any', ['s1_yescriminalrec', 's1_newoffence'], [], match='any',
          description='Helper: a criminal record or a new offence.')
        R('r_criminalcobreach', ['s1_criminalcobreach', 'r_criminalcobreach_any'],
          [('set', ['status_do']), ('alert', ['help_67'])])
        R('r_criminalnoshow_breach', ['s1_criminalnoshow', 's1_criminalcobreach'], [('set', ['status_do'])])
        R('r_criminalnoshow_youth', ['s1_criminalnoshow', ('s1_criminalcobreach', 'is_false'), 's1_newoffence', 's1_youth'],
          [('show', ['JIR_B9', 'JIR_C3'])])
        R('r_criminalnoshow_adult', ['s1_criminalnoshow', ('s1_criminalcobreach', 'is_false'), 's1_newoffence', ('s1_youth', 'is_false')],
          [('show', ['JIR_B2', 'JIR_C2'])])
        R('r_boundbyconditions_any', ['s1_yescriminalrec', 's1_criminalcobreach'], [], match='any',
          description='Helper: a criminal record or a breach of conditions.')
        R('r_boundbyconditions', ['s1_boundbyconditions', 's1_newoffence', 'r_boundbyconditions_any'], [('set', ['status_do'])])
        R('r_outside200_both', ['s1_prevrelwsc', 's1_benchwarrant'], [], description='Helper: previous release and bench warrant.')
        R('r_outside200_detain', ['s2_outside200', 'r_outside200_both'],
          [('alert', ['help_36']), ('set', ['status_do']),
           ('show', ['JIR_4', 'JIR_8A', 'JIR_9.5', 'JIR_A', 'JIR_B4', 'JIR_B5', 'JIR_D1', 'JIR_D3', 's2s_non200skip'])])
        R('r_outside200_advice', ['s2_outside200', ('r_outside200_both', 'is_false')],
          [('advice', ['help_35']), ('show', ['s2s_non200'])])
        R('r_motivetoflee_both', ['s1_prefrelwsc', 's1_newoffence'], [],
          description='Helper: previous release and a new offence.',
          notes='index.js tested "s1_prefrelwsc", an id that does not exist (probably a typo for s1_prevrelwsc), so this never held. Kept as written.')
        R('r_motivetoflee_detain', ['s2_motivetoflee', 'r_motivetoflee_both'],
          [('alert', ['help_39']), ('set', ['status_do']), ('show', ['JIR_7A', 'JIR_9.5', 's2s_fleemotivealready'])])
        R('r_motivetoflee_show', ['s2_motivetoflee', ('r_motivetoflee_both', 'is_false')], [('show', ['s2s_fleemotive'])])
        R('r_latenearhome_youth', ['s3_latenearhome', 's1_youth'], [('show', ['JIR_L3', 'JIR_L4', 'JIR_L7'])])
        R('r_latenearhome_adult', ['s3_latenearhome', ('s1_youth', 'is_false')], [('show', ['JIR_L1A', 'JIR_L1B', 'JIR_L1C'])])
        R('r_status_do_mental', ['status_do', 's1_mentalhealthyes'],
          [('disable', ['s2_qmentalhealth']),
           ('show', ['JIR_A', 'JIR_B2', 'JIR_B3', 'JIR_B6', 'JIR_B7', 'JIR_C', 'JIR_C2', 'JIR_O1', 'JIR_N'])])
        R('r_status_do', ['status_do'], [('show', ['s3qrecent'])])
        # run after every answer in index.js
        R('r_jir_adjourn', ['status_adjourn'], [('show', ['JIR_2A'])])
        R('r_jir_detain', ['status_do'], [('show', ['JIR_9'])])
        R('r_jir_reverse_onus', ['status_ro'], [('show', ['JIR_6'])])
        R('r_jir_release', ['status_do', 'status_adjourn'], [('show', ['JIR_1', 'JIR_10'])], match='none',
          description='Neither detention nor adjournment: show the release parts of the JIR form.')

    def check_refs(self):
        def chk(owner, ids):
            for i in ids:
                if i not in self.kind:
                    warn(f'{owner}: refers to unknown id {i!r}')
        for q in self.questions:
            chk(f'question {q["question_id"]} help', q.get('help_message_ids', []))
        for c in self.choices:
            chk(f'choice {c["choice_id"]} help', c.get('help_message_ids', []))
        for c in self.conditions:
            chk(f'rule {c["rule_id"]} condition', [c['subject_id']])
        for a in self.actions:
            chk(f'rule {a["rule_id"]} action {a["action"]}', a['target_ids'])

    def run(self):
        self.load_messages()
        version = self.load_survey()
        self.declarative_rules()
        self.coded_rules()
        self.check_refs()
        survey = dict(survey_id=SURVEY_ID, title='Bail Options in British Columbia', version=version or '0.5',
                      description='Guides officers through judicial interim release (bail) decisions in British Columbia and builds a Submissions document and a Judicial Interim Release (JIR) form.',
                      in_language='en',
                      status_choice_ids=['status_release', 'status_stop', 'status_yd', 'status_adjourn', 'status_do', 'status_ro'],
                      start_message_id='page_introduction',
                      author_notes='Converted from the legacy XML/XSLT version by tools/xml_to_survey.py.')
        return {
            'schema': SCHEMA_ID,
            'location': 'templates/survey',
            'version': '0.1.0',
            'in_language': 'en',
            'container': {
                'Surveys': [survey],
                'Sections': self.sections,
                'Questions': self.questions,
                'Choices': self.choices,
                'Messages': self.messages,
                'Rules': self.rules,
                'RuleConditions': self.conditions,
                'RuleActions': self.actions,
            },
        }


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    data = Converter(sys.argv[1]).run()
    Path(sys.argv[2]).parent.mkdir(parents=True, exist_ok=True)
    Path(sys.argv[2]).write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    c = data['container']
    print(', '.join(f'{len(v)} {k}' for k, v in c.items()))
    for w in warnings:
        print('WARNING:', w)


if __name__ == '__main__':
    main()
