import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DateRangePicker } from './date-range-picker';

/** Holds the applied bounds as the page does, so Clear really empties them. */
function Range({ start: initialStart = '', end: initialEnd = '' }) {
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd);
  return (
    <DateRangePicker
      label="Date posted"
      start={start}
      end={end}
      onStartChange={(value) => setStart(value ?? '')}
      onEndChange={(value) => setEnd(value ?? '')}
    />
  );
}

describe('DateRangePicker', () => {
  it('empties a part-typed date on Clear, and puts focus in From', async () => {
    const user = userEvent.setup();
    render(<Range start="2024-01-01" />);

    await user.click(screen.getByRole('button', { name: 'Filter by Date posted' }));
    await user.type(screen.getByRole('textbox', { name: 'To' }), '2025-0');
    await user.click(screen.getByRole('button', { name: 'Clear Date posted' }));

    expect(screen.getByRole('textbox', { name: 'To' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'From' })).toHaveFocus();
  });

  it('closes only the From calendar on Escape when just a past To date is set', async () => {
    const user = userEvent.setup();
    render(<Range end="2024-06-30" />);

    await user.click(screen.getByRole('button', { name: 'Filter by Date posted' }));
    await user.click(screen.getByRole('button', { name: 'Choose From' }));
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Choose From' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'From' })).toHaveFocus();
  });
});
