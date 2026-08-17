import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import NotFound from '@/app/not-found';

describe('not-found', () => {
  it('offers chat as the primary recovery path', () => {
    render(<NotFound />);

    expect(screen.getByRole('link', { name: 'К разговору' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'В каталог' })).toHaveAttribute('href', '/catalog');
  });
});
