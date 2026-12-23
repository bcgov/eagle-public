import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DatePicker } from './date-picker';

const FORMAT_ERROR = 'Use YYYY-MM-DD, for example 2025-06-01';

interface Bounds {
  minDate?: Date;
  maxDate?: Date;
}

function field(value: string, onChange: (value: string) => void, bounds: Bounds) {
  return (
    <>
      <label htmlFor="posted">Posted from</label>
      <DatePicker id="posted" label="Posted from" value={value} onChange={onChange} {...bounds} />
    </>
  );
}

function renderPicker(value = '', bounds: Bounds = {}) {
  const onChange = vi.fn();
  const view = render(field(value, onChange, bounds));
  return {
    onChange,
    rerender: (next: string, nextBounds = bounds) =>
      view.rerender(field(next, onChange, nextBounds)),
  };
}

function input() {
  return screen.getByRole('textbox', { name: 'Posted from' });
}

describe('DatePicker', () => {
  it('is named by its visible label and described by the format it takes', () => {
    renderPicker();

    expect(input()).toHaveAccessibleDescription('YYYY-MM-DD');
    expect(input()).toHaveAttribute('placeholder', 'YYYY-MM-DD');
    expect(input()).not.toHaveAttribute('aria-invalid');
  });

  it('names its calendar and clear buttons after the field', () => {
    renderPicker('2024-01-15');

    expect(screen.getByRole('button', { name: 'Choose Posted from' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear Posted from' })).toBeInTheDocument();
  });

  it('applies a typed date only once it is complete', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();

    await user.type(input(), '2024-01-15');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('2024-01-15');
  });

  it('reads eight digits as the date they spell', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();

    await user.type(input(), '20240115');

    expect(onChange).toHaveBeenLastCalledWith('2024-01-15');
  });

  it('refuses a day the month does not have, and says why', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();

    await user.type(input(), '2024-02-31');

    expect(onChange).not.toHaveBeenCalled();
    expect(input()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(FORMAT_ERROR);
    expect(input()).toHaveAccessibleDescription(`YYYY-MM-DD ${FORMAT_ERROR}`);
  });

  it('holds the error back while a date is part-typed, until the field is left', async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.type(input(), '2024-01');
    expect(input()).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.tab();

    expect(input()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(FORMAT_ERROR);
  });

  it('holds the error back on a second visit too, after the field was left empty', async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.click(input());
    await user.tab();
    await user.type(input(), '2');
    expect(input()).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.tab();

    expect(screen.getByRole('alert')).toHaveTextContent(FORMAT_ERROR);
  });

  it('applies an emptied field as no date', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker('2024-01-15');

    await user.clear(input());

    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('shows a value changed from outside over what was typed', async () => {
    const user = userEvent.setup();
    const { rerender } = renderPicker('2024-01-15');

    await user.clear(input());
    await user.type(input(), '2024-0');
    await user.tab();
    // What a dropped chip does: the filter changes and the field follows, its error gone.
    rerender('2023-05-05');

    expect(input()).toHaveValue('2023-05-05');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps what was typed since when its own emptying comes back late', async () => {
    const user = userEvent.setup();
    const { rerender } = renderPicker('2024-01-15');

    await user.clear(input());
    await user.type(input(), '2');
    rerender('');

    expect(input()).toHaveValue('2');
  });

  it('drops a part-typed date cleared from outside, after it once emptied itself', async () => {
    const user = userEvent.setup();
    const { rerender } = renderPicker('2024-01-15');

    await user.clear(input());
    rerender('');
    rerender('2023-05-05');
    // Edited, not emptied: emptying would make the next '' the field's own change.
    await user.type(input(), '{Backspace}');
    expect(input()).toHaveValue('2023-05-0');
    rerender('');

    expect(input()).toHaveValue('');
  });

  it('gives eight typed digits their dashes once the date is applied', async () => {
    const user = userEvent.setup();
    const { rerender } = renderPicker();

    await user.type(input(), '20240115');
    rerender('2024-01-15');

    expect(input()).toHaveValue('2024-01-15');
  });

  it('opens the calendar on a click and keeps typing in the field, moving the month', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker('2024-01-15');

    await user.click(input());
    expect(screen.getByRole('dialog', { name: 'Choose Posted from' })).toBeInTheDocument();
    expect(input()).toHaveFocus();

    await user.clear(input());
    await user.type(input(), '2023-03-10');

    expect(onChange).toHaveBeenLastCalledWith('2023-03-10');
    expect(screen.getByRole('grid', { name: 'March 2023' })).toBeInTheDocument();
  });

  it('writes the picked day as yyyy-mm-dd, closes the calendar and puts focus back', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker('2024-01-15');

    await user.click(input());
    await user.click(screen.getByRole('button', { name: /January 20th, 2024/ }));

    expect(onChange).toHaveBeenLastCalledWith('2024-01-20');
    expect(input()).toHaveValue('2024-01-20');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(input()).toHaveFocus();
  });

  it('opens from its button with focus on the days', async () => {
    const user = userEvent.setup();
    renderPicker('2024-01-15');

    await user.click(screen.getByRole('button', { name: 'Choose Posted from' }));

    const calendar = screen.getByRole('dialog', { name: 'Choose Posted from' });
    expect(within(calendar).getByRole('button', { name: /January 15th, 2024/ })).toHaveFocus();
  });

  it('hands Tab out of the calendar back to the field, closing it', async () => {
    const user = userEvent.setup();
    renderPicker('2024-01-15');

    await user.click(screen.getByRole('button', { name: 'Choose Posted from' }));
    await user.tab();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(input()).toHaveFocus();
  });

  it('walks Shift+Tab through every calendar control, then back to the field', async () => {
    const user = userEvent.setup();
    renderPicker('2024-01-15');

    await user.click(screen.getByRole('button', { name: 'Choose Posted from' }));
    const calendar = within(screen.getByRole('dialog', { name: 'Choose Posted from' }));

    await user.tab({ shift: true });
    expect(calendar.getByRole('combobox', { name: 'Choose the Year' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(calendar.getByRole('combobox', { name: 'Choose the Month' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(calendar.getByRole('button', { name: 'Go to the Next Month' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(calendar.getByRole('button', { name: 'Go to the Previous Month' })).toHaveFocus();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.tab({ shift: true });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(input()).toHaveFocus();
  });

  it('moves Tab on from a month button to the next control, with the calendar open', async () => {
    const user = userEvent.setup();
    renderPicker('2024-01-15');

    await user.click(screen.getByRole('button', { name: 'Choose Posted from' }));
    await user.click(screen.getByRole('button', { name: 'Go to the Previous Month' }));
    await user.tab();

    expect(screen.getByRole('button', { name: 'Go to the Next Month' })).toHaveFocus();
  });

  it('closes the calendar on Escape and puts focus back in the field', async () => {
    const user = userEvent.setup();
    renderPicker('2024-01-15');

    await user.click(screen.getByRole('button', { name: 'Choose Posted from' }));
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(input()).toHaveFocus();
  });

  it('stays open on a click on a weekday heading, and Escape then goes back to the field', async () => {
    const user = userEvent.setup();
    renderPicker('2024-01-15');

    await user.click(input());
    await user.click(screen.getByText('Mo'));
    expect(screen.getByRole('dialog', { name: 'Choose Posted from' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(input()).toHaveFocus();
  });

  it('closes on a click outside, with focus in the calendar', async () => {
    const user = userEvent.setup();
    renderPicker('2024-01-15');

    await user.click(screen.getByRole('button', { name: 'Choose Posted from' }));
    await user.click(document.body);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens on the month of a value that is a full ISO time', async () => {
    const user = userEvent.setup();
    renderPicker('2024-01-15T00:00:00.000Z');

    await user.click(input());

    expect(screen.getByRole('grid', { name: 'January 2024' })).toBeInTheDocument();
  });

  it('shows a value that is no real day with its format error, not as an empty field', () => {
    renderPicker('2024-13-45');

    expect(input()).toHaveValue('2024-13-45');
    expect(screen.getByRole('alert')).toHaveTextContent(FORMAT_ERROR);
  });

  describe('with a bound outside the month it would open on', () => {
    const JUNE_30 = new Date('2024-06-30T00:00:00Z');

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2025-04-25T19:00:00.000Z'));
    });

    afterEach(() => vi.useRealTimers());

    async function openFromButton() {
      await userEvent.click(screen.getByRole('button', { name: 'Choose Posted from' }));
    }

    it('opens an empty field on the month of an earlier latest date, with focus on a day', async () => {
      renderPicker('', { maxDate: JUNE_30 });

      await openFromButton();

      expect(screen.getByRole('grid', { name: 'June 2024' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /June 1st, 2024/ })).toHaveFocus();
    });

    it('opens on the month of an earliest date in the next year', async () => {
      renderPicker('', { minDate: new Date('2026-02-10T00:00:00Z') });

      await openFromButton();

      expect(screen.getByRole('grid', { name: 'February 2026' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /February 10th, 2026/ })).toHaveFocus();
    });

    it('opens on this month and can go later when the earliest date is in the past', async () => {
      renderPicker('', { minDate: new Date('2024-06-10T00:00:00Z') });

      await openFromButton();
      expect(screen.getByRole('grid', { name: 'April 2025' })).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Go to the Next Month' }));

      expect(screen.getByRole('grid', { name: 'May 2025' })).toBeInTheDocument();
    });

    it('takes up a bound that arrived after it was first shown', async () => {
      const { rerender } = renderPicker();
      rerender('', { maxDate: JUNE_30 });

      await openFromButton();

      expect(screen.getByRole('grid', { name: 'June 2024' })).toBeInTheDocument();
    });

    it('opens on the month of the bound that a typed date is past', async () => {
      renderPicker('2025-01-15', { maxDate: JUNE_30 });

      await openFromButton();

      expect(screen.getByRole('grid', { name: 'June 2024' })).toBeInTheDocument();
    });
  });
});
