import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChoiceGroup } from './choice-group';

const OPTIONS = [
  { value: 'red', label: 'Red' },
  { value: 'green', label: 'Green' },
  { value: 'blue', label: 'Blue' },
];

function Colours() {
  const [colour, setColour] = useState('green');
  return (
    <>
      <button type="button">Before</button>
      <ChoiceGroup
        label="Colour"
        tourId="colours"
        className="colours"
        optionClassName="colours__option"
        options={OPTIONS}
        value={colour}
        onChange={setColour}
      />
      <button type="button">After</button>
    </>
  );
}

const option = (name: string) => screen.getByRole('radio', { name });

/** Focus on the chosen option, reached the way a keyboard user reaches it. */
async function tabToGroup() {
  const user = userEvent.setup();
  render(<Colours />);
  await user.click(screen.getByRole('button', { name: 'Before' }));
  await user.tab();
  return user;
}

describe('ChoiceGroup', () => {
  it('names the group and checks only the chosen option', () => {
    render(<Colours />);

    expect(screen.getByRole('radiogroup', { name: 'Colour' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio', { checked: true })).toEqual([option('Green')]);
    expect(screen.getAllByRole('radio', { checked: false })).toEqual([
      option('Red'),
      option('Blue'),
    ]);
  });

  it('takes one Tab stop, on the chosen option', async () => {
    const user = await tabToGroup();
    expect(option('Green')).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();

    await user.tab({ shift: true });
    expect(option('Green')).toHaveFocus();
  });

  it.each([
    ['{ArrowRight}', 'Blue'],
    ['{ArrowDown}', 'Blue'],
    ['{ArrowLeft}', 'Red'],
    ['{ArrowUp}', 'Red'],
    ['{ArrowRight}{ArrowRight}', 'Red'],
    ['{ArrowLeft}{ArrowLeft}', 'Blue'],
  ])('%s moves focus to %s and leaves the choice alone', async (keys, name) => {
    const user = await tabToGroup();

    await user.keyboard(keys);

    expect(option(name)).toHaveFocus();
    expect(option('Green')).toBeChecked();
  });

  it('leaves an arrow with a modifier to the browser', async () => {
    const user = await tabToGroup();

    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');

    expect(option('Green')).toHaveFocus();
  });

  it('is left with one Tab from an option the arrows reached', async () => {
    const user = await tabToGroup();

    // Red sits before the chosen Green, so a Tab stop still on Green would catch this Tab.
    await user.keyboard('{ArrowLeft}');
    await user.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();

    await user.tab({ shift: true });
    expect(option('Green')).toHaveFocus();
  });

  it.each([
    ['Space', ' '],
    ['Enter', '{Enter}'],
  ])('%s chooses the option in focus', async (_key, press) => {
    const user = await tabToGroup();

    await user.keyboard(`{ArrowRight}${press}`);

    expect(option('Blue')).toBeChecked();
    expect(option('Green')).not.toBeChecked();
    expect(option('Blue')).toHaveFocus();
  });
});
