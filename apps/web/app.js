/**
 * Minimal, zero-dependency interaction layer for the ds-linter site:
 * - 1-click Copy buttons for CLI commands
 * - 1-click Save Page as PDF (triggers clean @media print layout)
 * - Accessible mobile navigation toggle
 */

function initCopyButtons() {
  document.addEventListener('click', async (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('[data-copy]');
    if (!(button instanceof HTMLButtonElement)) return;

    const text = button.getAttribute('data-copy');
    if (!text) return;

    const originalLabel = button.textContent ?? 'Copy';
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied';
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      button.textContent = 'Copied';
    }

    window.setTimeout(() => {
      button.textContent = originalLabel;
    }, 1600);
  });
}

function initPrintButtons() {
  for (const button of document.querySelectorAll('[data-print-pdf]')) {
    button.addEventListener('click', () => {
      window.print();
    });
  }
}

function initMobileNav() {
  const toggle = document.getElementById('mobile-toggle');
  const nav = document.getElementById('mobile-nav');
  if (!(toggle instanceof HTMLButtonElement) || !(nav instanceof HTMLElement)) return;

  toggle.addEventListener('click', () => {
    const isHidden = nav.hasAttribute('hidden');
    if (isHidden) {
      nav.removeAttribute('hidden');
      toggle.setAttribute('aria-expanded', 'true');
    } else {
      nav.setAttribute('hidden', '');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });

  for (const link of nav.querySelectorAll('a')) {
    link.addEventListener('click', () => {
      nav.setAttribute('hidden', '');
      toggle.setAttribute('aria-expanded', 'false');
    });
  }
}

function initLocalDevLinks() {
  const { hostname } = window.location;
  if (hostname !== 'localhost' && hostname !== '127.0.0.1') return;

  const prodOrigin = 'https://dashboard-schmalaas-projects.vercel.app';
  const localOrigin = `http://${hostname}:4174`;
  for (const link of document.querySelectorAll(`a[href^="${prodOrigin}"]`)) {
    const href = link.getAttribute('href');
    if (href) {
      link.setAttribute('href', href.replace(prodOrigin, localOrigin));
    }
  }
}

initCopyButtons();
initPrintButtons();
initMobileNav();
initLocalDevLinks();
