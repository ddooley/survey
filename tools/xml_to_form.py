#!/usr/bin/env python3
"""
Convert the legacy Bail Options form (survey_document.xml, help_document.xml,
info_document.xml, content.html, instructions.html and the hand-written rules
in index.js) into a DataHarmonizer "Form" template JSON file.

The result has an Introduction and Instructions (content sections), the
Bail Options Form with its four parts, the Submissions Document (report),
the Judicial Interim Release Form (printable form) and References (content).
Text becomes simple HTML for the template's html fields.

The output is the JSON that DataHarmonizer saves for the Form template
(web/templates/form in DH_rework), so it can be opened, edited and saved in
DataHarmonizer, and read by the React form engine in this repository.

Usage:
    python3 tools/xml_to_form.py legacy/ forms/bail_options.json

Problems found in the legacy files (duplicate IDs, references to IDs that do
not exist, help types the engine never ran) are printed as warnings.
"""

import html
import json
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

FORM_ID = 'bail_options'
SCHEMA_ID = 'https://example.com/Form'

warnings = []


def warn(msg):
    warnings.append(msg)


# ---------------------------------------------------------------- text ----
# Text becomes simple HTML (the Form template's html type): p, br, strong,
# em, ul/ol/li, a, table. The engine shows only those tags.

def esc(t):
    return re.sub(r'\s+', ' ', html.escape(t or '', quote=False))


def inline_html(el):
    """HTML for the mixed content of a <paragraph> or similar element."""
    out = [esc(el.text)]
    for child in el:
        tag = child.tag
        inner = inline_html(child)
        if tag in ('strong', 'emphasis'):
            t = 'strong' if tag == 'strong' else 'em'
            m = re.match(r'^(\s*(?:<br>\s*)*)(.*?)((?:\s*<br>)*\s*)$', inner, re.S)
            out.append(f'{m.group(1)}<{t}>{m.group(2)}</{t}>{m.group(3)}' if m.group(2).strip() else inner)
        elif tag == 'linebreak':
            out.append('<br>')
        elif tag == 'link':
            href = child.get('href', '')
            if href and href != '#' and not child.get('onclick'):
                out.append(f'<a href="{html.escape(href)}">{inner.strip() or esc(href)}</a>')
            else:
                out.append(inner)
        elif tag == 'superscript':
            out.append(f'<sup>{inner}</sup>')
        elif tag == 'code':
            pass
        else:
            out.append(inner)
        out.append(esc(child.tail))
    return ''.join(out)


def tidy(h):
    h = re.sub(r'\s*<br>\s*', '<br>', h).strip()
    h = re.sub(r'^(<br>)+|(<br>)+$', '', h)
    h = re.sub(r'(<br>){3,}', '<br><br>', h)
    return h.strip()


def table_html(table):
    rows = []
    for tr in table.iter('tr'):
        cells = []
        for cell in tr:
            if cell.tag in ('td', 'th'):
                txt = '<br>'.join(t for t in (tidy(inline_html(p)) for p in cell) if t) or tidy(inline_html(cell))
                cells.append(f'<{cell.tag}>{txt}</{cell.tag}>')
        if cells:
            rows.append('<tr>' + ''.join(cells) + '</tr>')
    return '<table>' + ''.join(rows) + '</table>' if rows else ''


def block_html(el):
    """HTML for a block element: paragraph, orderedlist, table."""
    if el.tag == 'paragraph':
        if any(c.tag == 'link' and c.get('onclick', '').find('showForm') >= 0 for c in el):
            return ''  # legacy "Continue to next section" links; the engine has its own
        parts = []
        buf = ET.Element('paragraph')
        buf.text = el.text
        for child in el:   # tables can sit inside paragraphs; split around them
            if child.tag == 'table':
                parts.append(tidy(inline_html(buf)))
                parts.append(table_html(child))
                buf = ET.Element('paragraph')
                buf.text = child.tail
            else:
                buf.append(child)
        parts.append(tidy(inline_html(buf)))
        return ''.join(p if p.startswith('<table') else f'<p>{p}</p>' for p in parts if p)
    if el.tag in ('orderedlist', 'list', 'unorderedlist'):
        items = ''.join(f'<li>{tidy(inline_html(i))}</li>' for i in el if i.tag == 'item')
        return f'<ol>{items}</ol>' if el.tag == 'orderedlist' else f'<ul>{items}</ul>'
    if el.tag == 'table':
        return table_html(el)
    t = tidy(inline_html(el))
    return f'<p>{t}</p>' if t else ''


def blocks_html(els):
    return ''.join(block_html(e) for e in els)


def plain_text(h):
    return html.unescape(re.sub(r'<[^>]+>', ' ', h)).split()


class PageToHtml(HTMLParser):
    """Keeps the simple parts of the two static legacy pages."""
    KEEP = {'p': 'p', 'div': 'p', 'b': 'strong', 'strong': 'strong', 'i': 'em', 'em': 'em',
            'ul': 'ul', 'ol': 'ol', 'li': 'li', 'br': 'br'}

    def __init__(self):
        super().__init__()
        self.out = []
        self.in_body = False

    def handle_starttag(self, tag, attrs):
        if tag == 'body':
            self.in_body = True
        if not self.in_body:
            return
        if tag in self.KEEP:
            self.out.append(f'<{self.KEEP[tag]}>')
        elif tag == 'img':
            icon = {'icon_document.gif': 'Book icon:', 'icon_info.gif': 'Info icon:'}.get(dict(attrs).get('src', '').split('/')[-1])
            if icon:
                self.out.append(f'<strong>{icon}</strong> ')

    def handle_endtag(self, tag):
        if self.in_body and tag in self.KEEP and tag != 'br':
            self.out.append(f'</{self.KEEP[tag]}>')
        if tag == 'body':
            self.in_body = False

    def handle_data(self, data):
        if self.in_body:
            self.out.append(esc(data))

    def result(self):
        h = ''.join(self.out)
        h = re.sub(r'\s+', ' ', h)
        h = re.sub(r'<p>\s*</p>|<li>\s*</li>', '', h)
        h = re.sub(r'</li>([^<]+)</li>', r'</li><li>\1</li>', h)   # the legacy page has a stray </li>
        h = re.sub(r'\s*(</?(p|ul|ol|li)>)\s*', r'\1', h)
        # text outside any block goes in a paragraph
        h = re.sub(r'(^|</p>|</ul>|</ol>)([^<][^<]*?)(?=<p>|<ul>|<ol>|$)', lambda m: m.group(1) + (f'<p>{m.group(2).strip()}</p>' if m.group(2).strip() else ''), h)
        return h.strip()


def html_page(path):
    p = PageToHtml()
    p.feed(path.read_text(encoding='utf-8', errors='replace'))
    return p.result()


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
        self.sections, self.elements, self.choices = [], [], []
        self.cited = {}          # web address -> title of the help document that cites it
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
                text = blocks_html(blocks)
                title = tidy(inline_html(title_el)) if title_el is not None else ''
                if not title and mtype == 'document':
                    # a leading bold-only paragraph is the document's heading
                    m = re.match(r'^<p><strong>([^<]+)</strong></p>', text)
                    if m:
                        title = html.unescape(m.group(1)).strip()
                        text = text[m.end():].strip()
                for a in re.finditer(r'<a href="(https?://[^"]+)">', text):
                    self.cited.setdefault(html.unescape(a.group(1)), title or mid)
                self.messages.append(dict(form_id=FORM_ID, message_id=self.claim(mid, 'message'),
                                          message_type=mtype, title=title, description=text or '<p>(empty)</p>'))

    # form -----------------------------------------------------------
    def content_section(self, sid, order, title, description):
        self.sections.append(dict(form_id=FORM_ID, section_id=self.claim(sid, 'section'), order=order,
                                  title=title, section_type='content', description=description))

    def load_form(self):
        order = 0
        for name, sid, title in (('content.html', 'introduction', 'Introduction'),
                                 ('instructions.html', 'instructions', 'Instructions')):
            if (self.src / name).exists():
                order += 1
                self.content_section(sid, order, title, html_page(self.src / name))

        root = read_xml(self.src / 'survey_document.xml')
        version = (root.findtext('version') or '').replace('Version', '').strip()
        if version.startswith('.'):
            version = '0' + version
        order += 1
        # The legacy menu grouped the four question sections as "Bail Options Forms".
        self.sections.append(dict(form_id=FORM_ID, section_id=self.claim('bail_form', 'section'), order=order,
                                  title='Bail Options Form', section_type='questionnaire', parts_as_pages=True,
                                  description='<p>Answer the questions in each part. Your answers build the Submissions Document and the Judicial Interim Release Form.</p>'))
        part = 0
        for sec in [s for s in root if s.tag == 'section']:
            sid = sec.get('id', '')
            if sid in ('section_1', 'section_2', 'section_3', 'section_4'):
                part += 1
                self.section(sec, part, 'bail_form')
            elif sid.endswith('_summary') and sid != 'section_summary':
                part += 1
                self.section(sec, 100 + part, 'section_summary')   # legacy menu showed these together
            else:
                order += 1
                self.section(sec, order, None)
        return version, order

    def references(self, order):
        """A reference list: the legacy menu's supporting document and the web pages the help documents cite."""
        sid = self.claim('references', 'section')
        self.sections.append(dict(form_id=FORM_ID, section_id=sid, order=order, title='References',
                                  section_type='content',
                                  description='<p>Supporting documents and the web pages that the help documents refer to. Some of these addresses date from the original site and may have moved.</p>'))
        refs = [('ref_charge_precedents', 'Charge Precedents',
                 '<p>Precedent wording for charges, from the original site\'s Supporting Documents menu (Word document).</p>',
                 'https://github.com/ddooley/survey/raw/main/reference/Justin_Precedents.doc')]
        names = {
            'canlii.org/ca/sta/c-46/sec503': 'Criminal Code, section 503',
            'canlii.org/ca/sta/c-46/sec505': 'Criminal Code, section 505',
            'police_release_February2005': 'Police release, February 2005 (BC Ministry of Public Safety and Solicitor General)',
            'telus.net/prtc/Bail01': 'Henry Waldock: bail conditions',
        }
        n = 1
        for url, cited_in in self.cited.items():
            name = next((v for k, v in names.items() if k in url), url)
            n += 1
            refs.append((f'ref_{n}', name, f'<p>Cited in the help document "{html.escape(cited_in, quote=False)}".</p>', url))
        for i, (rid, name, desc, url) in enumerate(refs, 1):
            self.elements.append(dict(form_id=FORM_ID, element_id=self.claim(rid, 'element'), section_id=sid,
                                      order=i, element_type='reference', name=name, description=desc, see_also=url))

    def section(self, el, order, parent):
        sid = self.claim(self.new_id('section_', el.get('id')), 'section')
        stype = 'printable_form' if sid == 'section_JIR' or parent == 'section_JIR' else 'report' if 'summary' in sid else 'questionnaire'
        title = tidy(inline_html(el.find('title'))) if el.find('title') is not None else ''
        row = dict(form_id=FORM_ID, section_id=sid, order=order, section_type=stype)
        if title:
            row['title'] = html.unescape(title)
        if parent:
            row['parent_section_id'] = parent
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
                text = block_html(child)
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
            row['description'] = ''.join(intro)

    def statement(self, el, sid, order, hidden, want, text=None):
        eid = self.claim(self.new_id('text_', want), 'element')
        if text is None:
            text = blocks_html([c for c in el if c.tag in ('paragraph', 'table', 'orderedlist')])
        row = dict(form_id=FORM_ID, element_id=eid, section_id=sid, order=order,
                   element_type='text_block', description=text or '<p></p>')
        if hidden:
            row['initially'] = 'hidden'
        self.elements.append(row)

    def question(self, el, sid, parent_choice, order):
        eid = self.claim(self.new_id('q_', el.get('id')), 'element')
        qtype = el.get('type') or 'radio'
        answers = [a for a in el if a.tag == 'answer']
        text = blocks_html([c for c in el if c.tag in ('paragraph', 'table', 'orderedlist')])
        etype = 'text_block' if not answers else {'radio': 'single', 'checkbox': 'multiple'}.get(qtype, 'single')
        row = dict(form_id=FORM_ID, element_id=eid, section_id=sid, order=order,
                   element_type=etype, description=text or '<p></p>')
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
        helps = self.help_ids(el, eid)
        if helps:
            row['help_message_ids'] = helps
        for h in el.findall('help'):
            if h.get('type') not in ('document', None, 'info'):
                warn(f'question {eid}: <help type="{h.get("type")}"> on a question was never run by index.js; not converted')
        self.elements.append(row)
        for i, a in enumerate(answers, 1):
            self.answer(a, eid, qtype, i, sid)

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
        text = blocks_html(blocks)
        if text.count('<p>') == 1 and text.startswith('<p>') and text.endswith('</p>'):
            text = text[3:-4]   # a one-paragraph choice needs no <p>
        row = dict(form_id=FORM_ID, choice_id=cid, element_id=qid, order=order, description=text or ' ')
        if atype == 'button':
            row['choice_type'] = 'button'
            # The legacy "Done" buttons are labelled by what they mean (Damion, 2026-12-19).
            label = (el.findtext('value') or '').strip()
            row['value'] = 'Finished response' if label in ('', 'Done') else label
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
        row = dict(form_id=FORM_ID, rule_id=rid, order=len(self.rules) + 1)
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
            crow = dict(form_id=FORM_ID, rule_id=rid, order=n, subject_id=subject)
            if op != 'is_true':
                crow['operator'] = op
            self.conditions.append(crow)
        for n, a in enumerate(actions, 1):
            branch, action, targets = a if len(a) == 3 else ('then', *a)
            arow = dict(form_id=FORM_ID, rule_id=rid, order=n, action=action, target_ids=list(targets))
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
                    dis = [i for i in ids if self.kind.get(i) in ('element', 'choice')]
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
        for q in self.elements:
            chk(f'element {q["element_id"]} help', q.get('help_message_ids', []))
        for c in self.choices:
            chk(f'choice {c["choice_id"]} help', c.get('help_message_ids', []))
        for c in self.conditions:
            chk(f'rule {c["rule_id"]} condition', [c['subject_id']])
        for a in self.actions:
            chk(f'rule {a["rule_id"]} action {a["action"]}', a['target_ids'])

    def run(self):
        self.load_messages()
        version, order = self.load_form()
        self.references(order + 1)
        self.declarative_rules()
        self.coded_rules()
        self.check_refs()
        form = dict(form_id=FORM_ID, title='Bail Options in British Columbia', version=version or '0.5',
                      description='<p>Guides officers through judicial interim release (bail) decisions in British Columbia and builds a Submissions Document and a Judicial Interim Release (JIR) form.</p>',
                      in_language='en',
                      status_choice_ids=['status_release', 'status_stop', 'status_yd', 'status_adjourn', 'status_do', 'status_ro'],
                      author_notes='Converted from the legacy XML/XSLT version by tools/xml_to_form.py.')
        return {
            'schema': SCHEMA_ID,
            'location': 'templates/form',
            'version': '0.3.0',
            'in_language': 'en',
            'container': {
                'Forms': [form],
                'Sections': self.sections,
                'Elements': self.elements,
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
