import { render, screen } from '@testing-library/react';
import App from '../App';

describe('App', () => {
  it('renders the game without crashing', () => {
    render(<App />);
    // The view-toggle button is rendered once the game has initialized;
    // its presence is a stable smoke-test signal.
    expect(screen.getByRole('button', { name: /Switch to/i })).toBeInTheDocument();
  });
});