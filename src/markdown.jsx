// A small Markdown renderer for survey text. It builds React elements, never
// HTML strings, so text from a survey file cannot inject markup or scripts.
//
// Supported: paragraphs (a single line break is kept as a line break),
// **bold**, *italic*, [links](https://...), "- " and "1. " lists, "#" headings
// and pipe tables. Underscores are left alone because forms use ____ for blanks.

import React from 'react';

const SAFE_URL = /^(https?:|mailto:|#|\/|\.\/|\.\.\/)/i;

export function inline(text, keyBase = 'i') {
  const out = [];
  let buf = '';
  let i = 0;
  let k = 0;
  const flush = () => { if (buf) { out.push(buf); buf = ''; } };
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) { buf += text[i + 1]; i += 2; continue; }
    if (ch === '\n') { flush(); out.push(<br key={`${keyBase}-${k++}`} />); i++; continue; }
    if (text.startsWith('**', i)) {
      const end = findClose(text, '**', i + 2);
      if (end > i + 2) { flush(); out.push(<strong key={`${keyBase}-${k++}`}>{inline(text.slice(i + 2, end), `${keyBase}-${k}`)}</strong>); i = end + 2; continue; }
    }
    if (ch === '*' && text[i + 1] !== ' ') {
      const end = findClose(text, '*', i + 1);
      if (end > i + 1) { flush(); out.push(<em key={`${keyBase}-${k++}`}>{inline(text.slice(i + 1, end), `${keyBase}-${k}`)}</em>); i = end + 1; continue; }
    }
    if (ch === '[') {
      const m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(text.slice(i));
      if (m) {
        flush();
        if (SAFE_URL.test(m[2])) {
          out.push(<a key={`${keyBase}-${k++}`} href={m[2]} target="_blank" rel="noreferrer noopener">{inline(m[1], `${keyBase}-${k}`)}</a>);
        } else out.push(m[1]);
        i += m[0].length;
        continue;
      }
    }
    buf += ch;
    i++;
  }
  flush();
  return out;
}

function findClose(text, mark, from) {
  for (let j = from; j < text.length; j++) {
    if (text[j] === '\\') { j++; continue; }
    if (mark === '**') { if (text.startsWith('**', j)) return j; continue; }
    if (text.startsWith('**', j)) { j++; continue; }
    if (text[j] === '*') return j;
  }
  return -1;
}

function splitRow(line) {
  const cells = [];
  let cur = '';
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\' && body[i + 1] === '|') { cur += '|'; i++; continue; }
    if (body[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += body[i];
  }
  cells.push(cur.trim());
  return cells;
}

export function Markdown({ text, className, inlineOnly = false }) {
  if (text === undefined || text === null) return null;
  const src = String(text).replace(/\r\n?/g, '\n').trim();
  if (inlineOnly) return <span className={className}>{inline(src)}</span>;
  const blocks = src.split(/\n\s*\n/);
  const out = blocks.map((block, b) => {
    const lines = block.split('\n');
    const key = `b${b}`;
    if (lines.every((l) => l.trim().startsWith('|')) && lines.length >= 2 && /^\s*\|?\s*:?-{2,}/.test(lines[1])) {
      const head = splitRow(lines[0]);
      const rows = lines.slice(2).map(splitRow);
      return (
        <div className="md-table-wrap" key={key}>
          <table className="md-table">
            <thead><tr>{head.map((h, i) => <th key={i}>{inline(h, `${key}h${i}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r, j) => <tr key={j}>{r.map((c, i) => <td key={i}>{inline(c, `${key}r${j}c${i}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    }
    if (lines.every((l) => /^\s*[-*] /.test(l))) {
      return <ul key={key}>{lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*[-*] /, ''), `${key}l${i}`)}</li>)}</ul>;
    }
    if (lines.every((l) => /^\s*\d+[.)] /.test(l))) {
      return <ol key={key}>{lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*\d+[.)] /, ''), `${key}l${i}`)}</li>)}</ol>;
    }
    const h = /^(#{1,4}) (.*)$/.exec(lines[0]);
    if (h && lines.length === 1) {
      const Tag = `h${Math.min(h[1].length + 2, 6)}`;
      return <Tag key={key}>{inline(h[2], key)}</Tag>;
    }
    return <p key={key}>{inline(block, key)}</p>;
  });
  return <div className={className ? `md ${className}` : 'md'}>{out}</div>;
}

/** Plain text of a Markdown string (for chips, titles and the like). */
export function plain(text) {
  return String(text ?? '')
    .replace(/\\([*|\\[\]])/g, '$1')
    .replace(/\*\*|\*/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
