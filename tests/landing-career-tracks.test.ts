import { waitFor } from '@testing-library/react';
import landingHtml from '../public/landing.html?raw';

/*
 * The website's "Programme Snapshot – Career Tracks to Choose From" (public/landing.html; the tracks are the CMS courses of
 * GET /landing): up to 8 tracks are all shown; with more, the first 6 and a "Show all N tracks" button that shows the rest
 * (they then scroll inside the card) and hides them again, so many courses never stretch the hero.
 */

const page = new DOMParser().parseFromString(landingHtml, 'text/html');
const pageScript = [...page.querySelectorAll('script')].map((s) => s.textContent ?? '').find((t) => t.includes("'use strict'")) ?? '';

const course = (i: number, extra: Record<string, unknown> = {}) => ({ id: `t${i}`, title: `Dummy Track ${i + 1}`, icon: 'code', is_active: true, ...extra });
const courses = (n: number) => Array.from({ length: n }, (_, i) => course(i));

/* The website as a browser opens it, its GET /landing answering with `list`; each run in a document of its own. */
async function openWebsite(list: unknown[]) {
  const doc = document.implementation.createHTMLDocument('');
  doc.head.innerHTML = page.head.innerHTML;
  doc.body.innerHTML = page.body.innerHTML;
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
  const answer = JSON.stringify({ data: { content: {}, courses: list, faqs: [] } });
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(answer, { status: 200, headers: { 'Content-Type': 'application/json' } }));
  new Function('document', pageScript)(doc);
  await waitFor(() => expect(localStorage.getItem('ipp-landing-cms-v1')).not.toBeNull());
  const snapshot = doc.querySelector('aside.snapshot');
  expect(snapshot).not.toBeNull();
  return {
    items: [...snapshot!.querySelectorAll('ul.snap-list > li')],
    list: snapshot!.querySelector<HTMLUListElement>('ul.snap-list')!,
    button: snapshot!.querySelector<HTMLButtonElement>('button.snap-more'),
  };
}

describe('the career tracks of the programme snapshot', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('shows every track, with no button, while there are at most 8', async () => {
    for (const n of [1, 3, 8]) {
      localStorage.clear();
      vi.restoreAllMocks();
      const { items, list, button } = await openWebsite(courses(n));
      expect(items).toHaveLength(n);
      expect(list.querySelectorAll('.snap-extra')).toHaveLength(0);
      expect(list.classList.contains('has-more')).toBe(false);
      expect(button).toBeNull();
    }
  });

  it('with more, shows the first 6 and a "Show all" button that shows the rest and hides them again', async () => {
    const { items, list, button } = await openWebsite(courses(40));
    expect(items).toHaveLength(40);
    expect(items.slice(0, 6).every((li) => !li.classList.contains('snap-extra'))).toBe(true);
    expect(items.slice(6).every((li) => li.classList.contains('snap-extra'))).toBe(true);
    expect(list.classList.contains('has-more')).toBe(true);
    expect(list.classList.contains('all')).toBe(false);
    expect(list.getAttribute('aria-label')).toBe('Career Tracks to Choose From');

    /* A real button, tied to the list it opens. */
    expect(button).not.toBeNull();
    expect(button!.getAttribute('type')).toBe('button');
    expect(list.id).not.toBe('');
    expect(button!.getAttribute('aria-controls')).toBe(list.id);
    expect(button!.getAttribute('aria-expanded')).toBe('false');
    expect(button!.textContent).toBe('Show all 40 tracks');

    button!.click();
    expect(button!.getAttribute('aria-expanded')).toBe('true');
    expect(button!.textContent).toBe('Show fewer tracks');
    expect(list.classList.contains('all')).toBe(true);

    button!.click();
    expect(button!.getAttribute('aria-expanded')).toBe('false');
    expect(button!.textContent).toBe('Show all 40 tracks');
    expect(list.classList.contains('all')).toBe(false);
    expect(list.hasAttribute('tabindex')).toBe(false);
  });

  it('counts only the tracks that are shown (an inactive course is left out)', async () => {
    const { items, button } = await openWebsite([...courses(8), course(8, { is_active: false })]);
    expect(items).toHaveLength(8);
    expect(button).toBeNull();
  });

  it('shows the short name, as text', async () => {
    const { items } = await openWebsite([
      course(0, { short_title: 'Full Stack (MERN)' }),
      course(1, { short_title: '<img src=x onerror="alert(1)">' }),
    ]);
    expect(items[0]!.querySelector('.snap-name')!.textContent).toBe('Full Stack (MERN)');
    expect(items[1]!.querySelector('.snap-name')!.textContent).toBe('<img src=x onerror="alert(1)">');
    expect(items[1]!.querySelector('img')).toBeNull();
  });
});
