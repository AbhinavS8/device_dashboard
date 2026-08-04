import { render, screen } from '@testing-library/react';
import App from './App';

test('renders Device Dashboard header', () => {
  render(<App />);
  const headingElement = screen.getByText(/Device Dashboard/i);
  expect(headingElement).toBeInTheDocument();
});

