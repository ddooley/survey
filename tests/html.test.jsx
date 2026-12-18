import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { Html, plain, firstLine } from '../src/html.jsx';

afterEach(cleanup);

describe('html fields', () => {
  it('keeps simple formatting and drops scripts, styles and unsafe links', () => {
    const { container } = render(<Html text={'<p>A <b>bold</b> <i>word</i></p><ul><li>one</li></ul><script>alert(1)</script><a href="javascript:alert(1)">x</a><a href="https://example.org">ok</a><img src=x onerror=alert(1)>'} />);
    expect(container.querySelector('strong').textContent).toBe('bold');
    expect(container.querySelector('em').textContent).toBe('word');
    expect(container.querySelector('li').textContent).toBe('one');
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    const links = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['https://example.org']);
  });
  it('reads text without tags as plain paragraphs', () => {
    const { container } = render(<Html text={'First line\nsecond line\n\nNext paragraph'} />);
    expect(container.querySelectorAll('p')).toHaveLength(2);
    expect(container.querySelector('br')).not.toBeNull();
  });
  it('gives plain text and first lines for labels', () => {
    expect(plain('<p><strong>Seeking</strong> a 516</p>')).toBe('Seeking a 516');
    expect(firstLine('<strong>Detention Order</strong><br>on one or more of')).toBe('Detention Order');
  });
});
