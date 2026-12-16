import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DateField } from './date-field';

describe('DateField', () => {
  it('opens its calendar with every day free when the other date does not exist', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <DateField
        layout="picker"
        label="To"
        value="2023-12-15"
        minDate="2024-13-45"
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole('textbox', { name: 'To' }));
    await user.click(screen.getByRole('button', { name: /December 20th, 2023/ }));

    expect(onChange).toHaveBeenCalledWith('2023-12-20');
  });
});
