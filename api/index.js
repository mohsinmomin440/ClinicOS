import { URL } from 'node:url';
import { createApp } from '../apps/api/src/app.js';

const app = createApp();

export default function handler(req, res) {
  const urlObj = new URL(req.url, 'http://localhost');
  if (urlObj.pathname === '/api/index' && urlObj.searchParams.has('__clinicos_path')) {
    const rest = urlObj.searchParams.get('__clinicos_path');
    urlObj.searchParams.delete('__clinicos_path');
    const qs = urlObj.searchParams.toString();
    req.url = `/api/${rest}${qs ? `?${qs}` : ''}`;
  }
  return app(req, res);
}
