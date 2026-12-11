import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import App from '../../src/app/App';

test('renders the application heading', () => {
  expect(renderToStaticMarkup(<App />)).toContain('<h1>Sunflower Connect</h1>');
});
