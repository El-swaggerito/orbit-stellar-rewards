import {existsSync, readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach, expect, it, vi} from 'vitest';
import Home, {metadata} from '../app/page';
import Layout from '../app/layout';
import {links} from '../lib/public-links';

const mode = vi.hoisted(() => ({demoWallet: ''}));
vi.mock('../lib/demo', () => mode);
vi.mock('next/navigation', () => ({usePathname: () => '/'}));

afterEach(() => {
  mode.demoWallet = '';
  vi.unstubAllEnvs();
});

function render() {
  return renderToStaticMarkup(<Layout><Home/></Layout>);
}

it.each([true, false])('renders the homepage and correct mode footer (hosted %s)', hosted => {
  mode.demoWallet = hosted ? 'sample-wallet-marker' : '';
  vi.stubEnv('NEXT_PUBLIC_HOSTED_DEMO', hosted ? '1' : '0');
  const html = render();
  expect(html.match(/<h1\b/g)).toHaveLength(1);
  expect(html).toContain('Turn chat orders');
  expect(html).toContain('The AI can never pay anyone.');
  expect(html).toContain('The hosted demo is simulated.');
  expect(html).toContain(hosted ? 'Simulated mode' : 'Test tokens have no cash value');
  expect(html.includes('Simulated demo, resets daily')).toBe(hosted);
  expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*>Home<\/a>/);
  expect(html.match(/Try the demo/g)).toHaveLength(2);
});

it('resolves local routes, page anchors and public evidence against the README', () => {
  const html = render();
  const hrefs = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(match => match[1]);
  const {home, ...destinations} = links;
  expect(new Set(hrefs)).toEqual(new Set(['/', '/claim', '/merchant', '#how-it-works', ...Object.values(destinations)]));
  const readme = readFileSync('../README.md', 'utf8');
  for (const href of hrefs) {
    if (href.startsWith('#')) expect(html).toContain('id="' + href.slice(1) + '"');
    else if (href.startsWith('/')) expect(existsSync('app' + href.replace(/\/$/, '') + '/page.tsx')).toBe(true);
    else {
      const url = new URL(href);
      expect(url.protocol).toBe('https:');
      expect(['github.com', 'stellar.expert']).toContain(url.hostname);
      if (url.pathname.includes('/blob/main/')) expect(existsSync('../' + url.pathname.split('/blob/main/')[1])).toBe(true);
      else expect(readme).toContain(href.split('#')[0]);
    }
  }
  expect(readme).toContain('## Contract IDs and transaction hashes');
  expect(links.transactions).toBe(links.repo + '#contract-ids-and-transaction-hashes');
  expect(metadata.openGraph).toMatchObject({url: home, title: metadata.title, description: metadata.description});
});

it('keeps server credentials, wallet identifiers and contact data out of public markup', () => {
  for (const name of ['API_KEY','LLM_API_KEY','ASSISTANT_SECRET','MERCHANT_PASSWORD']) {
    vi.stubEnv(name, 'private-canary-' + name);
  }
  mode.demoWallet = 'sample-wallet-marker';
  const output = render() + JSON.stringify(metadata);
  const unsafe = /private-canary-|sample-wallet-marker|\b[SG][A-Z2-7]{55}\b|[\w.+-]+@[\w.-]+\.[a-z]+|\b(?:234|0)[789]\d{9}\b|\/Users\//i;
  expect(unsafe.test(output)).toBe(false);
});

it('only enables ring and scroll animations when motion is welcome', () => {
  const css = readFileSync('app/landing/landing.module.css', 'utf8');
  const motion = css.match(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/)?.[0] ?? '';
  expect(motion).toContain('animation: revolve');
  expect(motion).toContain('animation: arrive');
  expect(css.replace(motion, '')).not.toMatch(/animation\s*:/);
});

it('keeps text readable before a section scrolls into view', () => {
  const css = readFileSync('app/landing/landing.module.css', 'utf8');
  const opacity = css.match(/@keyframes arrive\s*\{\s*from\s*\{\s*opacity:\s*([\d.]+)/);
  expect(Number(opacity?.[1])).toBeGreaterThanOrEqual(0.96);
});
