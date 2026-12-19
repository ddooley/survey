import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';

afterEach(cleanup);
import App from '../src/App.jsx';

describe('form app', () => {
  it('opens on the introduction and moves through the form parts', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Introduction' })).toBeTruthy();
    fireEvent.click(within(document.querySelector('.sidenav')).getByRole('button', { name: /Instructions/ }));
    fireEvent.click(within(document.querySelector('.sidenav')).getByRole('button', { name: /Bail Options Form/ }));
    expect(screen.getByRole('heading', { name: 'Bail Options Form' })).toBeTruthy();
    fireEvent.click(within(document.querySelector('.parts')).getByRole('button', { name: /Preliminary Logic/ }));
    expect(screen.getByRole('heading', { name: 'Preliminary Logic' })).toBeTruthy();
  });

  it('lists references with their links', () => {
    render(<App />);
    fireEvent.click(within(document.querySelector('.sidenav')).getByRole('button', { name: /References/ }));
    const link = screen.getByRole('link', { name: 'Criminal Code, section 503' });
    expect(link.getAttribute('href')).toMatch(/canlii/);
  });

  it('shows a follow-up question and advice when a choice is picked', () => {
    const { container } = render(<App />);
    fireEvent.click(within(container.querySelector('.sidenav')).getByRole('button', { name: /Preliminary Logic/ }));
    const q = container.querySelector('[data-element="IDAQ14HD_2"]');
    expect(container.querySelector('[data-element="s1_yp_release"]')).toBeNull();
    fireEvent.click(within(q).getByRole('radio', { name: 'Yes' }));
    expect(container.querySelector('[data-element="s1_yp_release"]')).not.toBeNull();
    expect(screen.getByText(/Advice/)).toBeTruthy();
    // status chips in the top bar follow the rules
    const status = screen.getByRole('status');
    expect(within(status).getByText(/Agreeable To Release/)).toBeTruthy();
  });
});

describe('start over', () => {
  it('asks in the page before clearing answers', () => {
    const { container } = render(<App />);
    fireEvent.click(within(container.querySelector('.sidenav')).getByRole('button', { name: /Preliminary Logic/ }));
    const q = container.querySelector('[data-element="IDAQ14HD_2"]');
    fireEvent.click(within(q).getByRole('radio', { name: 'Yes' }));
    fireEvent.click(screen.getByRole('button', { name: /Start over/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear answers', hidden: true }));
    expect(within(container.querySelector('[data-element="IDAQ14HD_2"]')).getByRole('radio', { name: 'Yes' }).getAttribute('aria-checked')).toBe('false');
  });
});

describe('Finished response button', () => {
  it('shows its advice, then moves to the next question two seconds later', async () => {
    const { vi } = await import('vitest');
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    vi.useFakeTimers();
    try {
      const { container } = render(<App />);
      fireEvent.click(within(container.querySelector('.sidenav')).getByRole('button', { name: /Preliminary Logic/ }));
      fireEvent.click(within(container.querySelector('[data-element="IDAQ14HD_2"]')).getByRole('radio', { name: 'Yes' }));
      const q = container.querySelector('[data-element="IDA25KOD"]');
      fireEvent.click(within(q).getByRole('checkbox', { name: /not in a safe environment/ }));
      scroll.mockClear();
      fireEvent.click(within(q).getByRole('button', { name: 'Finished response' }));
      expect(screen.getByText(/Advice/)).toBeTruthy();
      expect(scroll).not.toHaveBeenCalled();
      vi.advanceTimersByTime(2000);
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
