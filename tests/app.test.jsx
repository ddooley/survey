import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';

afterEach(cleanup);
import App from '../src/App.jsx';

describe('survey app', () => {
  it('opens on the introduction page and moves into the first section', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Introduction' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Start the survey/ }));
    expect(screen.getByRole('heading', { name: 'Preliminary Logic' })).toBeTruthy();
  });

  it('shows a follow-up question and advice when a choice is picked', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Start the survey/ }));
    const q = container.querySelector('[data-question="IDAQ14HD_2"]');
    expect(container.querySelector('[data-question="s1_yp_release"]')).toBeNull();
    fireEvent.click(within(q).getByRole('radio', { name: 'Yes' }));
    expect(container.querySelector('[data-question="s1_yp_release"]')).not.toBeNull();
    expect(screen.getByText(/Advice/)).toBeTruthy();
    // status chips in the top bar follow the rules
    const status = screen.getByRole('status');
    expect(within(status).getByText(/Agreeable To Release/)).toBeTruthy();
  });
});

describe('start over', () => {
  it('asks in the page before clearing answers', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Start the survey/ }));
    const q = container.querySelector('[data-question="IDAQ14HD_2"]');
    fireEvent.click(within(q).getByRole('radio', { name: 'Yes' }));
    fireEvent.click(screen.getByRole('button', { name: /Start over/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear answers', hidden: true }));
    expect(within(container.querySelector('[data-question="IDAQ14HD_2"]')).getByRole('radio', { name: 'Yes' }).getAttribute('aria-checked')).toBe('false');
  });
});
