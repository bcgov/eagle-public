import { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CustomMultiSelect, type CustomMultiSelectOption } from './custom-multi-select';

/** The same phase name under each Act, each its own value. */
const phases: CustomMultiSelectOption[] = [
  { value: 'pre-2018', label: 'Pre-Application', legislation: '2018' },
  { value: 'early-2018', label: 'Early Engagement', legislation: '2018' },
  { value: 'pre-2002', label: 'Pre-Application', legislation: '2002' },
];

interface FieldProps {
  items?: CustomMultiSelectOption[];
  groupBy?: string | null;
  initial?: CustomMultiSelectOption[];
  onChange?: (selected: CustomMultiSelectOption[]) => void;
}

/** The field as its callers draw it: a label tied to the box, and a selection the parent holds. */
function Field({ items = phases, groupBy = 'legislation', initial = [], onChange }: FieldProps) {
  const [selected, setSelected] = useState(initial);
  return (
    <>
      <label htmlFor="phase">Project Phase</label>
      <CustomMultiSelect
        id="phase"
        label="Project Phase"
        items={items}
        selected={selected}
        groupBy={groupBy}
        placeholder="Search phase"
        onChange={(next) => {
          setSelected(next);
          onChange?.(next);
        }}
      />
      <button type="button">Next field</button>
    </>
  );
}

const box = () => screen.getByRole('combobox', { name: 'Project Phase' });
const optionNames = () => screen.queryAllByRole('option').map((option) => option.textContent);

/** The option the box points a screen reader at. */
function activeOption(): HTMLElement | null {
  const id = box().getAttribute('aria-activedescendant');
  return id ? document.getElementById(id) : null;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CustomMultiSelect', () => {
  it('narrows to one Act when the search names its year', async () => {
    const user = userEvent.setup();
    render(<Field />);

    await user.type(box(), '2018');

    expect(screen.queryByRole('group', { name: '2002' })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: '2018' })).toBeInTheDocument();
    expect(optionNames()).toEqual(['Pre-Application', 'Early Engagement']);
  });

  describe('with the Act year stored as a number', () => {
    const numericPhases = phases.map((phase) => ({
      ...phase,
      legislation: Number(phase['legislation']),
    }));

    it('matches a single typed digit against the name only, not the year', async () => {
      const user = userEvent.setup();
      render(<Field items={numericPhases} />);

      await user.type(box(), '2');

      expect(box()).toHaveAttribute('aria-expanded', 'true');
      expect(optionNames()).toEqual([]);
    });

    it('still narrows to one Act on a typed year', async () => {
      const user = userEvent.setup();
      render(<Field items={numericPhases} />);

      await user.type(box(), '2002');

      expect(optionNames()).toEqual(['Pre-Application']);
    });
  });

  it('keeps a chip on its own node when an earlier chip is removed', () => {
    const props = {
      id: 'phase',
      label: 'Project Phase',
      items: phases,
      groupBy: 'legislation',
      onChange: vi.fn(),
    };
    const { rerender } = render(<CustomMultiSelect {...props} selected={[phases[0], phases[1]]} />);
    const chip = screen.getByText('Early Engagement').closest('.custom-multi-select__value');

    rerender(<CustomMultiSelect {...props} selected={[phases[1]]} />);

    expect(screen.getByText('Early Engagement').closest('.custom-multi-select__value')).toBe(chip);
  });

  it('names the Act on a chip remove button, drops only that term and moves focus to the box', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Field initial={[phases[0], phases[2]]} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Remove Pre-Application (2002)' }));

    expect(onChange).toHaveBeenCalledWith([phases[0]]);
    expect(box()).toHaveFocus();
    expect(box()).toHaveAttribute('aria-expanded', 'false');
  });

  it('clears every chip and moves focus to the box', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Field initial={[phases[0], phases[2]]} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Clear all Project Phase selections' }));

    expect(onChange).toHaveBeenCalledWith([]);
    expect(box()).toHaveFocus();
  });

  it('keys options by value, so two of one name draw without a key clash', async () => {
    const user = userEvent.setup();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <Field
        items={[
          { value: 'a', label: 'Amendment' },
          { value: 'b', label: 'Amendment' },
        ]}
        groupBy={null}
      />,
    );

    await user.click(box());

    expect(screen.getAllByRole('option', { name: 'Amendment' })).toHaveLength(2);
    const clashes = error.mock.calls.filter((call) => String(call[0]).includes('same key'));
    expect(clashes).toEqual([]);
  });

  it('makes only the chip buttons, the box and the clear button Tab stops, and closes on Tab', async () => {
    const user = userEvent.setup();
    render(<Field initial={[phases[0]]} />);

    await user.tab();
    expect(screen.getByRole('button', { name: 'Remove Pre-Application (2018)' })).toHaveFocus();
    await user.tab();
    expect(box()).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(box()).toHaveAttribute('aria-expanded', 'true');

    await user.tab();
    expect(
      screen.getByRole('button', { name: 'Clear all Project Phase selections' }),
    ).toHaveFocus();
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    expect(optionNames()).toEqual([]);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Next field' })).toHaveFocus();
  });

  it('opens on Down, then moves the active option with the arrows and wraps at both ends', async () => {
    const user = userEvent.setup();
    render(<Field />);
    await user.tab();

    await user.keyboard('{ArrowDown}');
    const options = screen.getAllByRole('option');
    expect(screen.getByRole('listbox', { name: 'Project Phase options' })).toHaveAttribute(
      'id',
      box().getAttribute('aria-controls'),
    );
    expect(activeOption()).toBeNull();

    await user.keyboard('{ArrowDown}');
    expect(activeOption()).toBe(options[0]);
    await user.keyboard('{ArrowUp}');
    expect(activeOption()).toBe(options[2]);
    await user.keyboard('{ArrowDown}');
    expect(activeOption()).toBe(options[0]);
    await user.keyboard('{ArrowDown}');
    expect(activeOption()).toBe(options[1]);
    expect(box()).toHaveFocus();
  });

  it('toggles the active option on Enter and keeps the list open and focus in the box', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Field onChange={onChange} />);

    await user.type(box(), 'early{ArrowDown}{Enter}');

    expect(onChange).toHaveBeenLastCalledWith([phases[1]]);
    expect(box()).toHaveFocus();
    expect(box()).toHaveValue('');
    // Dropping the typed text brings the whole list back, so the pick changes position.
    expect(optionNames()).toHaveLength(3);
    expect(screen.getByRole('option', { selected: true })).toBe(activeOption());
    expect(activeOption()).toHaveTextContent('Early Engagement');

    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('leaves Enter alone while text is being composed', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Field onChange={onChange} />);
    await user.type(box(), '{ArrowDown}');
    expect(activeOption()).not.toBeNull();

    // userEvent has no text composition, so the browser's event is built by hand.
    const enter = createEvent.keyDown(box(), { key: 'Enter', isComposing: true });
    fireEvent(box(), enter);

    expect(enter.defaultPrevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes the list on Escape, dropping the typed text and keeping focus', async () => {
    const user = userEvent.setup();
    render(<Field />);

    await user.type(box(), 'early{Escape}');

    expect(box()).toHaveAttribute('aria-expanded', 'false');
    expect(box()).toHaveValue('');
    expect(box()).toHaveFocus();
  });

  it('picks with the mouse without taking focus from the box, and closes on a click elsewhere', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Field onChange={onChange} />);

    await user.click(box());
    await user.click(screen.getByRole('option', { name: 'Early Engagement' }));

    expect(onChange).toHaveBeenCalledWith([phases[1]]);
    expect(box()).toHaveFocus();
    expect(box()).toHaveAttribute('aria-expanded', 'true');

    await user.click(document.body);
    expect(box()).toHaveAttribute('aria-expanded', 'false');
  });

  it('says how many options match, and when none do', async () => {
    const user = userEvent.setup();
    const { container } = render(<Field />);
    const message = container.querySelector('[aria-live="polite"]');
    expect(message).toBeEmptyDOMElement();

    await user.click(box());
    expect(message).toHaveTextContent(/^3 options$/);
    await user.type(box(), 'early');
    expect(message).toHaveTextContent(/^1 option$/);
    await user.type(box(), 'zzz');
    expect(message).toHaveTextContent(/^No items found$/);
    expect(screen.getByRole('listbox')).toBeEmptyDOMElement();
  });
});
