import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { InfoTip } from '@/components/ui/info-tip';

describe('info tip', () => {
  it('shows the helper copy inside an accessible tooltip on focus', async () => {
    render(<InfoTip label="Подробнее о статусе" content="Каталог ищет только по metadata." />);

    const triggerIcon = screen.getByRole('img', { name: 'Подробнее о статусе' });
    const trigger = triggerIcon.closest('button');

    expect(trigger).not.toBeNull();

    if (!trigger) {
      throw new Error('InfoTip trigger button is missing.');
    }

    fireEvent.focus(trigger);

    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Каталог ищет только по metadata.',
    );

    fireEvent.blur(trigger);

    await waitFor(() => {
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });
  });
});
