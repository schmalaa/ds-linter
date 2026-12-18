/* ==========================================================================
   ds-linter — Interactive Promotional & Educational Website Logic
   Pure vanilla ES module, zero external runtime dependencies.
   ========================================================================== */

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clamp(value, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function roundTwo(value) {
  return Math.round(value * 100) / 100;
}

function scoreToGrade(score) {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

function scoreColorVar(score) {
  if (score >= 90) return 'var(--emerald)';
  if (score >= 70) return 'var(--amber)';
  return 'var(--rose)';
}

function gradeBadgeClass(score) {
  if (score >= 90) return 'badge-emerald';
  if (score >= 70) return 'badge-amber';
  return 'badge-rose';
}

/* --------------------------------------------------------------------------
   1. Clipboard Copy Helper
   -------------------------------------------------------------------------- */

async function copyText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

function initCopyDelegation() {
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('[data-copy]');
    if (!(button instanceof HTMLButtonElement)) return;
    const payload = button.getAttribute('data-copy');
    if (!payload) return;

    const originalLabel = button.dataset.originalLabel ?? button.textContent ?? 'Copy';
    button.dataset.originalLabel = originalLabel;

    copyText(payload)
      .then(() => {
        button.textContent = 'Copied!';
        button.classList.add('is-copied');
        window.setTimeout(() => {
          button.textContent = originalLabel;
          button.classList.remove('is-copied');
        }, 1800);
      })
      .catch(() => {
        button.textContent = 'Copy failed';
        window.setTimeout(() => {
          button.textContent = originalLabel;
        }, 1800);
      });
  });
}

/* --------------------------------------------------------------------------
   2. Mobile Drawer Navigation
   -------------------------------------------------------------------------- */

function initMobileNav() {
  const toggle = document.getElementById('mobile-nav-toggle');
  const drawer = document.getElementById('mobile-drawer');
  if (!toggle || !drawer) return;

  const setOpen = (open) => {
    drawer.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  toggle.addEventListener('click', () => {
    const isOpen = drawer.classList.contains('is-open');
    setOpen(!isOpen);
  });

  drawer.addEventListener('click', (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest('a')) {
      setOpen(false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drawer.classList.contains('is-open')) {
      setOpen(false);
      toggle.focus();
    }
  });
}

/* --------------------------------------------------------------------------
   3. Hero 3-Persona Lens Switcher + Interactive Before / After Showcase
   -------------------------------------------------------------------------- */

const HERO_PERSONAS = {
  leaders: {
    badgeClass: 'badge-violet',
    badgeText: 'Business Leaders · Executive ROI & Governance',
    viewTag: 'Executive PR Impact',
    titleHtml:
      'Protect your design system ROI in the era of <span class="accent is-leaders">AI-generated UI</span>.',
    subtitleHtml:
      'AI tools quietly erode multi-million-dollar design systems when coding agents invent off-brand styles and broken components. <strong>ds-linter</strong> enforces brand consistency automatically inside your own CI—<strong>zero VPC exposure</strong> and flat per-repo pricing.',
    actionsHtml: `
      <a class="btn btn-primary" href="#pricing">Compare Per-Repo Pricing ($99/mo)</a>
      <a class="btn btn-leaders-cta" href="#leaderboard">View Benchmark Lift</a>
    `,
    stats: [
      { value: '58 → 100', label: 'Executive AI Readiness Trend' },
      { value: '$99/mo', label: 'Flat Per-Repo — Never Per-Seat' },
      { value: '0 bytes', label: 'Source Code Leaving Your VPC' },
    ],
    beforeLabel: 'Before (At Risk — 58/100)',
    afterLabel: 'After (Protected — 100/100)',
    states: {
      before: {
        score: 58,
        grade: 'F',
        statusClass: 'is-fail',
        summaryTitle: 'Executive PR Impact Brief · Checkout Redesign PR #418',
        summarySub: 'Why AI tools quietly erode your design system investment before release',
        kpis: [
          { label: 'Est. Design & QA Rework', value: '6.5 hrs / PR', tone: 'is-fail' },
          { label: 'Brand Readiness Score', value: '58 / 100 (F)', tone: 'is-fail' },
          { label: 'VPC Code Exposure', value: '0% (In-CI)', tone: 'is-pass' },
        ],
        items: [
          {
            level: 'error',
            tag: 'ROI Erosion',
            meta: 'Off-brand UI',
            title: 'AI bypassed approved brand tokens with raw color & spacing overrides.',
            detail:
              'Impact: Breaks dark mode & visual consistency—forcing extra design QA cycles across product squads.',
          },
          {
            level: 'error',
            tag: 'Rework Cost',
            meta: 'Stale context',
            title: 'Deprecated component API copied from outdated internal guidelines.',
            detail:
              'Impact: Silent UI regressions slip into staging when 100+ engineers rely on unverified AI docs.',
          },
          {
            level: 'warn',
            tag: 'Procurement',
            meta: 'Predictable spend',
            title: 'Without automated CI guardrails, visual debt compounds on every sprint.',
            detail:
              'Alternative: Flat $99/mo per repo protects unlimited engineers inside your own CI runner.',
          },
        ],
        footerLeft: '✗ High rework risk caught before merge',
        footerRight: 'Runs inside your CI · Zero VPC exposure',
      },
      after: {
        score: 100,
        grade: 'A',
        statusClass: 'is-pass',
        summaryTitle: 'Executive PR Impact Brief · Checkout Redesign PR #418',
        summarySub: 'Executive readiness verified · 58/100 → 100/100 across Claude, Gemini & GPT',
        kpis: [
          { label: 'Design & QA Rework', value: '0 hrs', tone: 'is-pass' },
          { label: 'Brand Readiness Score', value: '100 / 100 (A)', tone: 'is-pass' },
          { label: 'Predictable Cost', value: '$99/mo / repo', tone: 'is-cyan' },
        ],
        items: [
          {
            level: 'pass',
            tag: 'ROI Protected',
            meta: '100% On-Brand',
            title: 'Every AI-generated component matches approved brand tokens and APIs.',
            detail:
              'Outcome: Protects your multi-year design system investment while keeping AI delivery velocity high.',
          },
          {
            level: 'pass',
            tag: 'Zero VPC Risk',
            meta: 'In-Runner CI',
            title:
              'Deterministic checks run entirely inside your GitHub Actions or self-hosted VPC.',
            detail:
              'Outcome: Proprietary source code and design tokens never leave your security perimeter.',
          },
          {
            level: 'pass',
            tag: 'Scale Affordably',
            meta: 'Per-Repo Pricing',
            title:
              'One flat $99/mo repository tier covers 100+ product engineers—no per-seat bloat.',
            detail:
              'Outcome: Clear 0–100 executive trendlines for VPs of Engineering, Design, and Product.',
          },
        ],
        footerLeft: '✓ Ready to ship · 58 → 100 Readiness Lift',
        footerRight: 'Predictable $99/mo per repo · Auditable CI score',
      },
    },
  },

  designers: {
    badgeClass: 'badge-coral',
    badgeText: 'Designers · Visual Craft & Token Fidelity',
    viewTag: 'Token & Visual Audit',
    titleHtml:
      'Keep every AI-generated screen true to your <span class="accent is-designers">tokens &amp; craft</span>.',
    subtitleHtml:
      'Stop spending design reviews catching raw hex codes, broken dark mode, and invented button sizes. <strong>ds-linter</strong> audits color swatches, spacing scales, and component anatomy automatically—and keeps <code>DESIGN.md</code> &amp; <code>AGENTS.md</code> synced with zero manual doc maintenance.',
    actionsHtml: `
      <a class="btn btn-primary" href="#rules">Inspect Token &amp; Craft Rules</a>
      <a class="btn btn-designers-cta" href="#scoring">Preview Token Discipline Score</a>
    `,
    stats: [
      { value: '100%', label: 'Semantic Color & Spacing Token Fidelity' },
      { value: 'Auto-Sync', label: 'DESIGN.md & AGENTS.md Stay Current' },
      { value: '0px / 1px', label: 'Smart Hairline Exemptions Built In' },
    ],
    beforeLabel: 'Before (Token Drift — 58/100)',
    afterLabel: 'After (Token-True — 100/100)',
    states: {
      before: {
        score: 58,
        grade: 'F',
        statusClass: 'is-fail',
        summaryTitle: 'Visual Design & Token Fidelity Audit · Destructive Modal',
        summarySub: '3 off-brand visual deviations caught before design review',
        audits: [
          {
            kind: 'color',
            level: 'error',
            category: 'Color Token Bypass',
            badSwatch: '#ff0000',
            badLabel: '#ff0000 (raw hex)',
            goodSwatch: '#dc2626',
            goodLabel: 'var(--color-danger)',
            note: 'Raw hex bypasses semantic danger palette—breaks dark mode and WCAG AA contrast.',
          },
          {
            kind: 'spacing',
            level: 'warn',
            category: 'Spacing & Typography Check',
            badValue: 'padding: 24px',
            goodValue: 'padding: var(--space-lg)',
            note: 'Hardcoded pixel override drifts off your 8pt spacing scale on compact viewports.',
          },
          {
            kind: 'anatomy',
            level: 'error',
            category: 'Variant & Anatomy Drift',
            badValue: 'size="lg"',
            goodValue: 'scale="l"',
            note: 'AI invented an unapproved Figma/code variant prop from stale DESIGN.md prose.',
          },
        ],
        syncBanner:
          'DESIGN.md & AGENTS.md drifted from v4.2 tokens — run auto-sync instead of manual doc edits.',
        footerLeft: '✗ 3 visual fidelity regressions blocked',
        footerRight: 'Zero manual DESIGN.md upkeep needed',
      },
      after: {
        score: 100,
        grade: 'A',
        statusClass: 'is-pass',
        summaryTitle: 'Visual Design & Token Fidelity Audit · Destructive Modal',
        summarySub: 'All color swatches, spacing tokens & component variants match Figma & code',
        audits: [
          {
            kind: 'color-pass',
            level: 'pass',
            category: 'Semantic Color Tokens Bound',
            swatches: [
              { hex: '#dc2626', token: '--color-danger' },
              { hex: '#18181b', token: '--surface-elevated' },
              { hex: '#f8fafc', token: '--text-on-danger' },
            ],
            note: '100% semantic token coverage—automatically adapts across light, dark & high-contrast themes.',
          },
          {
            kind: 'spacing-pass',
            level: 'pass',
            category: 'Spacing & Typography Scale Verified',
            tokens: ['var(--space-lg)', 'var(--radius-md)', 'var(--font-label-md)'],
            note: 'Zero arbitrary px literals; 0px and 1px hairline borders intelligently preserved.',
          },
          {
            kind: 'anatomy-pass',
            level: 'pass',
            category: 'Approved Anatomy + Auto-Synced Docs',
            approved: '<Button variant="danger" scale="l">',
            note: 'DESIGN.md and AGENTS.md token tables regenerated cleanly without touching design prose.',
          },
        ],
        syncBanner:
          'DESIGN.md & AGENTS.md auto-synced to live W3C DTCG & CSS tokens (100/100 Coverage).',
        footerLeft: '✓ 100% Token Discipline · Theme & dark-mode safe',
        footerRight: 'DESIGN.md / AGENTS.md auto-synced',
      },
    },
  },

  developers: {
    badgeClass: 'badge-cyan',
    badgeText: 'Developers · Open-Core CLI + Deterministic Eval Harness',
    viewTag: 'CLI & PR Diff',
    titleHtml:
      'Stop coding agents from <span class="accent is-developers">hallucinating</span> your design system.',
    subtitleHtml:
      '<strong>ds-linter</strong> verifies <strong>Code-to-Context Drift</strong> in your <code>AGENTS.md</code> and grades AI-generated UI for <strong>Behavioral Compliance</strong> using <code>tsc</code>, AST, and PostCSS against your real component contracts. <strong>Zero LLM-as-a-judge.</strong>',
    actionsHtml: `
      <div class="command-pill" role="group" aria-label="Quick run CLI command">
        <span class="command-pill-text">
          <span class="command-pill-prompt" aria-hidden="true">$</span>npx ds-lint check
        </span>
        <button
          type="button"
          class="copy-btn"
          data-copy="npx ds-lint check"
          aria-label="Copy npx ds-lint check"
        >
          Copy
        </button>
      </div>
      <a class="btn btn-accent" href="#scoring">Try Scoring Simulator</a>
    `,
    stats: [
      { value: '100%', label: 'Deterministic AST + tsc + PostCSS' },
      { value: '5 + 4', label: 'Behavioral & Static Drift Rules' },
      { value: '--format json', label: 'Agent Self-Healing Diagnostics' },
    ],
    beforeLabel: 'Before (Drifted — 58/100)',
    afterLabel: 'After (Compiled — 100/100)',
    states: {
      before: {
        command: 'npx ds-lint check --pr #418 --format json',
        score: 58,
        grade: 'F',
        statusClass: 'is-fail',
        summaryTitle: 'PR #418 · Static Drift & Scoped Behavioral Eval',
        summarySub: 'Context Health: 58/100 (F) · Behavioral Compliance dropped 96% → 58%',
        diagnostics: [
          {
            level: 'error',
            rule: 'behavioral/hallucinated-prop',
            loc: 'eval/destructive-modal.tsx:14',
            msg: 'Unknown prop "size" on <Button>. Model hallucinated size="lg" in 3/5 runs.',
            fix: 'Fix: Contract declares scale: "s" | "m" | "l" → use scale="l".',
          },
          {
            level: 'error',
            rule: 'drift/invalid-code-example',
            loc: 'AGENTS.md:42 (fenced tsx block)',
            msg: 'Example uses deprecated prop size="lg" removed in @acme/ds@4.2.0.',
            fix: 'Fix: Run `npx ds-lint compile` or pipe `--format json` to auto-heal.',
          },
          {
            level: 'warn',
            rule: 'behavioral/raw-style-bypass',
            loc: 'eval/destructive-modal.tsx:19',
            msg: 'Hardcoded color "#dc2626" bypasses design system color tokens.',
            fix: 'Fix: Replace with var(--ds-color-danger-600).',
          },
        ],
        footerLeft: '✗ 2 blocking errors · 1 warning · Exit code 1',
        footerRight: '--format json ready for agent self-healing',
      },
      after: {
        command: 'npx ds-lint compile && npx ds-lint check --pr #418',
        score: 100,
        grade: 'A',
        statusClass: 'is-pass',
        summaryTitle: 'PR #418 · Compiled Managed Context Verified',
        summarySub: 'Context Health: 100/100 (A) · Behavioral Compliance: 100/100 (3/3 models)',
        diagnostics: [
          {
            level: 'pass',
            rule: 'drift/sync-verified',
            loc: 'AGENTS.md (<!-- ds-lint:start -->)',
            msg: 'Managed contract block matches ComponentContract SHA-256 (9a4f2c1e).',
            fix: 'Token budget: 2,840 / 4,000 soft limit (Conciseness: 100/100).',
          },
          {
            level: 'pass',
            rule: 'behavioral/api-adherence',
            loc: 'tsc + TS/parse5 AST · 5/5 tasks',
            msg: '0 hallucinated props, 0 invalid enums, 0 missing required props, 0 bad slots/events.',
            fix: 'All models generated <Button variant="danger" scale="l"> cleanly.',
          },
          {
            level: 'pass',
            rule: 'behavioral/token-discipline',
            loc: 'PostCSS token gate · 18 declarations',
            msg: '100% of color and spacing styles resolve to var(--ds-*) tokens.',
            fix: 'Zero raw hex literals or arbitrary px values detected.',
          },
        ],
        footerLeft: '✓ 0 errors · 0 warnings · Exit code 0',
        footerRight: 'PR Check Passed · Cached by contract hash',
      },
    },
  },
};

function renderLeadersDemoPanel(data) {
  const kpisHtml = data.kpis
    .map(
      (kpi) => `
        <div class="exec-kpi-tile">
          <span class="exec-kpi-label">${escapeHtml(kpi.label)}</span>
          <span class="exec-kpi-val ${escapeHtml(kpi.tone)}">${escapeHtml(kpi.value)}</span>
        </div>
      `,
    )
    .join('');

  const rowsHtml = data.items
    .map((item) => {
      const cls =
        item.level === 'error' ? 'is-error' : item.level === 'warn' ? 'is-warn' : 'is-pass';
      return `
        <div class="diag-row ${cls}">
          <div class="diag-top">
            <span class="diag-rule ${cls}">${escapeHtml(item.tag)}</span>
            <span class="diag-loc">${escapeHtml(item.meta)}</span>
          </div>
          <div class="diag-msg is-prose">${escapeHtml(item.title)}</div>
          <div class="diag-fix is-prose">${escapeHtml(item.detail)}</div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="demo-score-header">
      <div class="demo-score-meta">
        <span class="demo-score-title">${escapeHtml(data.summaryTitle)}</span>
        <span class="demo-score-sub">${escapeHtml(data.summarySub)}</span>
      </div>
      <span class="demo-score-pill ${data.statusClass}">
        ${data.score}/100 (${escapeHtml(data.grade)})
      </span>
    </div>

    <div
      class="health-bar-track"
      role="progressbar"
      aria-valuenow="${data.score}"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-label="Executive Readiness Score"
    >
      <div class="health-bar-fill ${data.statusClass}" style="width: ${data.score}%"></div>
    </div>

    <div class="exec-kpi-grid">${kpisHtml}</div>

    <div class="terminal-lines">${rowsHtml}</div>

    <div class="demo-pr-footer">
      <span>${escapeHtml(data.footerLeft)}</span>
      <span class="footer-accent-violet">${escapeHtml(data.footerRight)}</span>
    </div>
  `;
}

function renderDesignersDemoPanel(data) {
  const rowsHtml = data.audits
    .map((audit) => {
      const cls =
        audit.level === 'error' ? 'is-error' : audit.level === 'warn' ? 'is-warn' : 'is-pass';

      let visualHtml = '';
      if (audit.kind === 'color') {
        visualHtml = `
          <div class="token-compare-row">
            <span class="token-chip is-bad">
              <span class="swatch-dot" style="background: ${escapeHtml(audit.badSwatch)};" aria-hidden="true"></span>
              ${escapeHtml(audit.badLabel)}
            </span>
            <span class="token-arrow" aria-hidden="true">→</span>
            <span class="token-chip is-good">
              <span class="swatch-dot" style="background: ${escapeHtml(audit.goodSwatch)};" aria-hidden="true"></span>
              ${escapeHtml(audit.goodLabel)}
            </span>
          </div>
        `;
      } else if (audit.kind === 'spacing' || audit.kind === 'anatomy') {
        visualHtml = `
          <div class="token-compare-row">
            <span class="token-chip is-bad">${escapeHtml(audit.badValue)}</span>
            <span class="token-arrow" aria-hidden="true">→</span>
            <span class="token-chip is-good">${escapeHtml(audit.goodValue)}</span>
          </div>
        `;
      } else if (audit.kind === 'color-pass') {
        const swatchesHtml = audit.swatches
          .map(
            (s) => `
              <span class="token-chip is-good">
                <span class="swatch-dot" style="background: ${escapeHtml(s.hex)};" aria-hidden="true"></span>
                ${escapeHtml(s.token)}
              </span>
            `,
          )
          .join('');
        visualHtml = `<div class="token-compare-row">${swatchesHtml}</div>`;
      } else if (audit.kind === 'spacing-pass') {
        const tokensHtml = audit.tokens
          .map((tok) => `<span class="token-chip is-good">${escapeHtml(tok)}</span>`)
          .join('');
        visualHtml = `<div class="token-compare-row">${tokensHtml}</div>`;
      } else if (audit.kind === 'anatomy-pass') {
        visualHtml = `
          <div class="token-compare-row">
            <span class="token-chip is-good">${escapeHtml(audit.approved)}</span>
          </div>
        `;
      }

      const statusLabel =
        audit.level === 'error' ? 'Flagged' : audit.level === 'warn' ? 'Warning' : 'Verified';

      return `
        <div class="diag-row ${cls}">
          <div class="diag-top">
            <span class="diag-rule ${cls}">${escapeHtml(audit.category)}</span>
            <span class="diag-loc">${escapeHtml(statusLabel)}</span>
          </div>
          ${visualHtml}
          <div class="diag-fix is-prose">${escapeHtml(audit.note)}</div>
        </div>
      `;
    })
    .join('');

  const syncClass = data.statusClass === 'is-pass' ? 'is-synced' : 'is-drifted';

  return `
    <div class="demo-score-header">
      <div class="demo-score-meta">
        <span class="demo-score-title">${escapeHtml(data.summaryTitle)}</span>
        <span class="demo-score-sub">${escapeHtml(data.summarySub)}</span>
      </div>
      <span class="demo-score-pill ${data.statusClass}">
        ${data.score}/100 (${escapeHtml(data.grade)})
      </span>
    </div>

    <div
      class="health-bar-track"
      role="progressbar"
      aria-valuenow="${data.score}"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-label="Visual and Token Fidelity Score"
    >
      <div class="health-bar-fill ${data.statusClass}" style="width: ${data.score}%"></div>
    </div>

    <div class="terminal-lines">${rowsHtml}</div>

    <div class="design-sync-strip ${syncClass}">
      <span class="design-sync-dot" aria-hidden="true"></span>
      <span>${escapeHtml(data.syncBanner)}</span>
    </div>

    <div class="demo-pr-footer">
      <span>${escapeHtml(data.footerLeft)}</span>
      <span class="footer-accent-coral">${escapeHtml(data.footerRight)}</span>
    </div>
  `;
}

function renderDevelopersDemoPanel(data) {
  const rowsHtml = data.diagnostics
    .map((item) => {
      const cls =
        item.level === 'error' ? 'is-error' : item.level === 'warn' ? 'is-warn' : 'is-pass';
      return `
        <div class="diag-row ${cls}">
          <div class="diag-top">
            <span class="diag-rule ${cls}">${escapeHtml(item.rule)}</span>
            <span class="diag-loc">${escapeHtml(item.loc)}</span>
          </div>
          <div class="diag-msg">${escapeHtml(item.msg)}</div>
          <div class="diag-fix">${escapeHtml(item.fix)}</div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="demo-cmd-line">
      <span class="demo-cmd-prompt" aria-hidden="true">$</span> ${escapeHtml(data.command)}
    </div>

    <div class="demo-score-header">
      <div class="demo-score-meta">
        <span class="demo-score-title">${escapeHtml(data.summaryTitle)}</span>
        <span class="demo-score-sub">${escapeHtml(data.summarySub)}</span>
      </div>
      <span class="demo-score-pill ${data.statusClass}">
        ${data.score}/100 (${escapeHtml(data.grade)})
      </span>
    </div>

    <div
      class="health-bar-track"
      role="progressbar"
      aria-valuenow="${data.score}"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-label="Context Health Score"
    >
      <div class="health-bar-fill ${data.statusClass}" style="width: ${data.score}%"></div>
    </div>

    <div class="terminal-lines">${rowsHtml}</div>

    <div class="demo-pr-footer">
      <span>${escapeHtml(data.footerLeft)}</span>
      <span style="color: var(--cyan);">${escapeHtml(data.footerRight)}</span>
    </div>
  `;
}

function initHeroDemo() {
  const panel = document.getElementById('demo-panel');
  const widget = document.getElementById('demo-widget');
  const viewTag = document.getElementById('demo-view-tag');
  const lensBadge = document.getElementById('hero-lens-badge');
  const titleEl = document.getElementById('hero-title');
  const subtitleEl = document.getElementById('hero-subtitle');
  const actionsEl = document.getElementById('hero-actions');
  const proofStripEl = document.getElementById('hero-proof-strip');
  const beforeBtn = document.getElementById('demo-tab-before');
  const afterBtn = document.getElementById('demo-tab-after');
  const personaButtons = Array.from(document.querySelectorAll('[data-persona]'));
  const stateButtons = Array.from(document.querySelectorAll('.demo-toggle-btn'));

  if (!panel || stateButtons.length === 0) return;

  const urlLens = new URLSearchParams(window.location.search).get('lens');
  let activePersona = urlLens && Object.hasOwn(HERO_PERSONAS, urlLens) ? urlLens : 'developers';
  let activeState = 'before';

  const render = () => {
    const persona = HERO_PERSONAS[activePersona];
    if (!persona) return;
    const stateData = persona.states[activeState];
    if (!stateData) return;

    for (const btn of personaButtons) {
      const selected = btn.getAttribute('data-persona') === activePersona;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    }

    for (const btn of stateButtons) {
      const selected = btn.getAttribute('data-state') === activeState;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    }

    if (widget) {
      widget.setAttribute('data-active-persona', activePersona);
    }
    if (viewTag) {
      viewTag.textContent = persona.viewTag;
    }
    if (lensBadge) {
      lensBadge.className = `badge ${persona.badgeClass}`;
      lensBadge.textContent = persona.badgeText;
    }
    if (titleEl) {
      titleEl.innerHTML = persona.titleHtml;
    }
    if (subtitleEl) {
      subtitleEl.innerHTML = persona.subtitleHtml;
    }
    if (actionsEl) {
      actionsEl.innerHTML = persona.actionsHtml;
    }
    if (proofStripEl) {
      proofStripEl.innerHTML = persona.stats
        .map(
          (stat) => `
            <div class="proof-stat">
              <span class="proof-value">${escapeHtml(stat.value)}</span>
              <span class="proof-label">${escapeHtml(stat.label)}</span>
            </div>
          `,
        )
        .join('');
    }
    if (beforeBtn) {
      beforeBtn.textContent = persona.beforeLabel;
    }
    if (afterBtn) {
      afterBtn.textContent = persona.afterLabel;
    }

    if (activePersona === 'leaders') {
      panel.innerHTML = renderLeadersDemoPanel(stateData);
    } else if (activePersona === 'designers') {
      panel.innerHTML = renderDesignersDemoPanel(stateData);
    } else {
      panel.innerHTML = renderDevelopersDemoPanel(stateData);
    }
  };

  for (const btn of personaButtons) {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-persona');
      if (next && Object.hasOwn(HERO_PERSONAS, next)) {
        activePersona = next;
        render();
      }
    });
  }

  for (const btn of stateButtons) {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-state');
      if (next === 'before' || next === 'after') {
        activeState = next;
        render();
      }
    });
  }

  render();
}

/* --------------------------------------------------------------------------
   4. 3-Stage Architecture Explorer
   -------------------------------------------------------------------------- */

const ARCH_STAGES = [
  {
    plainTakeaway:
      'No manual spreadsheets or duplicate docs—ds-linter reads the exact components and design tokens your teams already ship.',
    title: '01. Read Your Real Components & Design Tokens',
    desc: 'ds-linter ingests the exact build artifacts your design-token pipeline and component compiler already emit—eliminating hand-maintained YAML.',
    fileLabel: 'sources: custom-elements.json · Button.tsx · tokens.css',
    bullets: [
      {
        label: 'Web Components (CEM)',
        text: 'Parses custom-elements.json manifests (Shoelace, Spectrum WC, Lit) for tag names, reflected attributes, slots, events, and CSS parts.',
      },
      {
        label: 'React / TypeScript',
        text: 'Uses the TypeScript Compiler API to extract exported component props, literal unions, required flags, and subcomponents.',
      },
      {
        label: 'W3C DTCG & CSS Tokens',
        text: 'Ingests W3C Design Tokens JSON ($value/$type) and CSS :root custom properties (--ds-color-*, --ds-space-*).',
      },
    ],
    code: `// 1) Web Components: custom-elements.json
{
  "tagName": "sp-button",
  "members": [{ "name": "size", "attribute": "size", "type": { "text": "'s' | 'm' | 'l' | 'xl'" } }],
  "slots": [{ "name": "" }, { "name": "icon" }],
  "events": [{ "name": "sp-click" }]
}

// 2) React TypeScript: Button.tsx
export interface ButtonProps {
  variant?: 'primary' | 'secondary' | 'danger';
  scale?: 's' | 'm' | 'l';
  label: string; // required: true
}

// 3) Design Tokens: tokens.css / W3C DTCG
:root {
  --ds-color-danger-600: #dc2626;
  --ds-space-md: 16px;
}`,
  },
  {
    plainTakeaway:
      'Translates React, Web Components, and design tokens into one shared blueprint that leaders, designers, developers, and AI agents all trust.',
    title: '02. Build One Shared ComponentContract (v1.0.0)',
    desc: 'Every ingestor emits one Zod v4-validated JSON contract. Rules, compilers, and eval graders consume ComponentContract exclusively—never raw framework ASTs.',
    fileLabel: 'ComponentContract (v1.0.0) · SHA-256 cached',
    bullets: [
      {
        label: 'Zod v4 Schema + JSON Schema',
        text: 'Exportable via `ds-lint schema` using native Zod v4 z.toJSONSchema() for IDE validation and custom tooling.',
      },
      {
        label: 'Deterministic Hashing',
        text: 'computeContractHash() computes an order-independent SHA-256 digest (excluding timestamps) to cache CI behavioral evals.',
      },
      {
        label: 'Single Source of Truth',
        text: 'Adding Vue or Svelte later requires only a new ingestor—zero changes to the 9 deterministic rules or scoring math.',
      },
    ],
    code: `{
  "schemaVersion": "1.0.0",
  "designSystem": {
    "name": "Acme UI",
    "packageName": "@acme/ds",
    "framework": "react"
  },
  "components": [
    {
      "name": "Button",
      "framework": "react",
      "props": [
        { "name": "label", "type": { "kind": "string", "raw": "string" }, "required": true },
        { "name": "scale", "type": { "kind": "enum", "values": ["s", "m", "l"] }, "required": false }
      ],
      "slots": [],
      "events": [{ "name": "onClick" }]
    }
  ],
  "tokens": [
    { "name": "color.danger.600", "cssVariable": "--ds-color-danger-600", "category": "color", "value": "#dc2626" }
  ]
}`,
  },
  {
    plainTakeaway:
      'Every check is repeatable, explainable, and auditable down to the exact line—never guesswork from another AI judge.',
    title: '03. Score Every PR Objectively with tsc, AST & PostCSS',
    desc: 'Whether checking fenced code blocks inside AGENTS.md or grading multi-model PR eval outputs, every violation is deterministic and reproducible.',
    fileLabel: 'gradeCode() → Deterministic Diagnostics + 0–100 Score',
    bullets: [
      {
        label: 'AST Extractors',
        text: 'TypeScript AST parses JSX/TSX usages and inline styles; parse5 parses HTML custom elements, slot attributes, and event bindings.',
      },
      {
        label: 'PostCSS Token Gate',
        text: 'Inspects <style> blocks and CSS declarations to catch raw hex/rgb/hsl colors and arbitrary px values (exempting var(--*), 0px, 1px).',
      },
      {
        label: 'Transparent Math',
        text: 'Produces bounded 0–100 Context Health & Behavioral Compliance scores with structured symbol/expected/actual/suggestion fields.',
      },
    ],
    code: `{
  "language": "tsx",
  "typecheck": { "passed": true, "diagnostics": [] },
  "compliance": {
    "score": 58,
    "grade": "F",
    "passed": false,
    "subscores": { "compilation": 100, "apiAdherence": 42.86, "tokenDiscipline": 66.67 }
  },
  "diagnostics": [
    {
      "ruleId": "behavioral/hallucinated-prop",
      "severity": "error",
      "component": "Button",
      "symbol": "size",
      "expected": "variant | scale | label | disabled",
      "actual": "size=\\"lg\\"",
      "suggestion": "Replace unknown prop \\"size\\" with contract prop \\"scale\\" ('s' | 'm' | 'l')."
    }
  ]
}`,
  },
];

function initArchitectureExplorer() {
  const panel = document.getElementById('arch-panel');
  const tabs = Array.from(document.querySelectorAll('.stage-btn'));
  if (!panel || tabs.length === 0) return;

  let activeIndex = 0;

  const render = () => {
    const stage = ARCH_STAGES[activeIndex];
    if (!stage) return;

    for (const tab of tabs) {
      const idx = Number(tab.getAttribute('data-stage'));
      tab.setAttribute('aria-selected', idx === activeIndex ? 'true' : 'false');
    }

    const bulletsHtml = stage.bullets
      .map(
        (b) => `
          <li>
            <strong>${escapeHtml(b.label)}:</strong> ${escapeHtml(b.text)}
          </li>
        `,
      )
      .join('');

    panel.innerHTML = `
      <div class="arch-meta">
        <div class="plain-takeaway">
          <span class="plain-takeaway-label">Plain-English Takeaway</span>
          <p>${escapeHtml(stage.plainTakeaway)}</p>
        </div>
        <h3>${escapeHtml(stage.title)}</h3>
        <p>${escapeHtml(stage.desc)}</p>
        <ul class="arch-bullets">${bulletsHtml}</ul>
      </div>

      <div class="code-frame">
        <div class="code-frame-header">
          <span class="code-frame-title">${escapeHtml(stage.fileLabel)}</span>
          <button type="button" class="copy-btn" data-copy="${escapeHtml(stage.code)}">Copy</button>
        </div>
        <pre class="code-block"><code>${escapeHtml(stage.code)}</code></pre>
      </div>
    `;
  };

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const idx = Number(tab.getAttribute('data-stage'));
      if (Number.isInteger(idx) && idx >= 0 && idx < ARCH_STAGES.length) {
        activeIndex = idx;
        render();
      }
    });
  }

  render();
}

/* --------------------------------------------------------------------------
   5. Interactive Rules Explorer (5 Behavioral + 4 Static Drift Rules)
   -------------------------------------------------------------------------- */

const RULES_DATA = [
  // 5 Canonical Behavioral Rules
  {
    id: 'behavioral/hallucinated-prop',
    category: 'behavioral',
    severity: 'error',
    name: 'Hallucinated Prop or Attribute',
    description:
      'Flags any prop or HTML attribute used on a design system component that does not exist in its ComponentContract (exempts native HTML, aria-*, data-*, key, ref).',
    businessImpact:
      'Prevents broken interactive states & shipping bugs. When AI invents properties like size="lg" or isLoading, buttons silently ignore sizing or loading indicators—slipping into production QA.',
    deterministicWhy:
      'Compares every JSX attribute (TypeScript AST) or HTML attribute (parse5) directly against the component’s declared prop/attribute set in ComponentContract. Zero LLM judgment.',
    examples: {
      react: {
        bad: `<Button
  variant="danger"
  size="lg"
  isLoading={true}
>
  Delete Project
</Button>`,
        good: `<Button
  variant="danger"
  scale="l"
  loading={true}
>
  Delete Project
</Button>`,
        diagnostic: {
          symbol: 'size, isLoading',
          expected: 'variant | scale | loading | disabled',
          actual: 'size="lg", isLoading={true}',
          suggestion: 'Use "scale" instead of "size" and "loading" instead of "isLoading".',
        },
      },
      wc: {
        bad: `<sl-button
  variant="danger"
  color="red"
  is-loading
>
  Delete Project
</sl-button>`,
        good: `<sl-button
  variant="danger"
  loading
>
  Delete Project
</sl-button>`,
        diagnostic: {
          symbol: 'color, is-loading',
          expected: 'variant | size | type | disabled | loading | outline | pill',
          actual: 'color="red", is-loading',
          suggestion: 'Remove unknown attribute "color" and replace "is-loading" with "loading".',
        },
      },
    },
  },
  {
    id: 'behavioral/invalid-enum-value',
    category: 'behavioral',
    severity: 'error',
    name: 'Invalid Enum or Union Value',
    description:
      'Flags literal prop or attribute values that fall outside the allowed enum or string union literals declared in ComponentContract.',
    businessImpact:
      'Protects brand semantics & visual hierarchy. Passing unapproved values like variant="error" instead of "danger" causes components to drop intended styling, leaving destructive actions visually ambiguous.',
    deterministicWhy:
      'Checks string literal AST values against the exact `type.values` array extracted from TypeScript union types or CEM attribute definitions.',
    examples: {
      react: {
        bad: `<Badge variant="error" size="large">
  Suspended
</Badge>`,
        good: `<Badge variant="danger" size="lg">
  Suspended
</Badge>`,
        diagnostic: {
          symbol: 'variant',
          expected: "'primary' | 'success' | 'neutral' | 'warning' | 'danger'",
          actual: '"error"',
          suggestion: 'Replace variant="error" with allowed literal "danger".',
        },
      },
      wc: {
        bad: `<sp-button variant="danger" size="large">
  Delete Workspace
</sp-button>`,
        good: `<sp-button variant="negative" size="l">
  Delete Workspace
</sp-button>`,
        diagnostic: {
          symbol: 'variant, size',
          expected: "variant: 'accent'|'primary'|'secondary'|'negative'; size: 's'|'m'|'l'|'xl'",
          actual: 'variant="danger", size="large"',
          suggestion: 'Use variant="negative" and size="l" per Spectrum WC contract.',
        },
      },
    },
  },
  {
    id: 'behavioral/missing-required-prop',
    category: 'behavioral',
    severity: 'error',
    name: 'Missing Required Prop',
    description:
      'Flags component instances rendered without one or more props marked `required: true` in ComponentContract.',
    businessImpact:
      'Safeguards accessibility & critical UX flows. Omitting required titles, labels, or close handlers creates dialogs that fail WCAG accessibility audits or trap keyboard users.',
    deterministicWhy:
      'Computes the set difference between `component.props.filter(p => p.required)` and the observed attributes/props on each rendered element node.',
    examples: {
      react: {
        bad: `<ConfirmDialog open={isOpen}>
  <p>This action cannot be undone.</p>
</ConfirmDialog>`,
        good: `<ConfirmDialog
  open={isOpen}
  title="Delete project?"
  onClose={handleClose}
>
  <p>This action cannot be undone.</p>
</ConfirmDialog>`,
        diagnostic: {
          symbol: 'title, onClose',
          expected: 'Required props: title, onClose',
          actual: 'Provided: open',
          suggestion: 'Add required props "title" and "onClose" to <ConfirmDialog>.',
        },
      },
      wc: {
        bad: `<sl-dialog open>
  <p>This action cannot be undone.</p>
</sl-dialog>`,
        good: `<sl-dialog open label="Delete project?">
  <p>This action cannot be undone.</p>
</sl-dialog>`,
        diagnostic: {
          symbol: 'label',
          expected: 'Required attribute: label (string)',
          actual: 'Provided: open',
          suggestion: 'Add required attribute label="..." to <sl-dialog> for accessible headings.',
        },
      },
    },
  },
  {
    id: 'behavioral/invalid-slot-or-event',
    category: 'behavioral',
    severity: 'error',
    name: 'Invalid Slot or Event',
    description:
      'Flags named `slot="..."` assignments or custom component event bindings not declared in the component’s `slots` or `events` contract.',
    businessImpact:
      'Prevents dead buttons & invisible layouts. Misnamed slots silently hide action bars, while invented events like onDismiss create clickable buttons that never trigger.',
    deterministicWhy:
      'Inspects child `slot` attributes and `on*` / `@event` / `addEventListener` bindings via AST/parse5 against `component.slots` and `component.events` (exempting standard DOM events).',
    examples: {
      react: {
        bad: `<Modal
  open={isOpen}
  title="Revoke Token"
  onDismiss={handleClose}
/>`,
        good: `<Modal
  open={isOpen}
  title="Revoke Token"
  onClose={handleClose}
/>`,
        diagnostic: {
          symbol: 'onDismiss',
          expected: 'Declared events: onClose, onConfirm',
          actual: 'onDismiss',
          suggestion: 'Bind declared event handler "onClose" instead of "onDismiss".',
        },
      },
      wc: {
        bad: `<sl-dialog open label="Revoke Token" @sl-close="handleClose">
  <div slot="actions">
    <sl-button variant="danger">Revoke</sl-button>
  </div>
</sl-dialog>`,
        good: `<sl-dialog open label="Revoke Token" @sl-hide="handleClose">
  <div slot="footer">
    <sl-button variant="danger">Revoke</sl-button>
  </div>
</sl-dialog>`,
        diagnostic: {
          symbol: 'slot="actions", @sl-close',
          expected:
            'Slots: default, label, header-actions, footer · Events: sl-show, sl-hide, sl-request-close',
          actual: 'slot="actions", event "sl-close"',
          suggestion: 'Use slot="footer" and listen for "@sl-hide".',
        },
      },
    },
  },
  {
    id: 'behavioral/raw-style-bypass',
    category: 'behavioral',
    severity: 'warning',
    name: 'Raw Style Bypassing Design Tokens',
    description:
      'Flags hardcoded hex/rgb/hsl color literals or arbitrary pixel values (`px`, excluding `0px` and `1px` hairlines) when matching design tokens exist.',
    businessImpact:
      'Prevents dark-mode breakage & off-brand colors. Raw hex values and arbitrary pixel overrides break multi-brand theming, violate contrast standards, and create compounding visual debt.',
    deterministicWhy:
      'Runs PostCSS over CSS blocks and inspects JSX `style={{ ... }}` objects. Recognizes `var(--*)` token usages and skips `0px`/`1px` hairlines to prevent noisy false positives.',
    examples: {
      react: {
        bad: `<Card
  style={{
    backgroundColor: '#f4f4f5',
    padding: '20px',
    border: '1px solid #e4e4e7',
  }}
/>`,
        good: `<Card
  style={{
    backgroundColor: 'var(--ds-color-neutral-100)',
    padding: 'var(--ds-spacing-large)',
    border: '1px solid var(--ds-color-neutral-200)',
  }}
/>`,
        diagnostic: {
          symbol: 'backgroundColor, padding, border',
          expected: 'Design token via var(--ds-*)',
          actual: '#f4f4f5, 20px, #e4e4e7',
          suggestion: 'Use var(--ds-color-neutral-100) and var(--ds-spacing-large).',
        },
      },
      wc: {
        bad: `<style>
  .danger-panel {
    color: #dc2626;
    padding: 16px;
    border-radius: 6px;
  }
</style>`,
        good: `<style>
  .danger-panel {
    color: var(--sl-color-danger-600);
    padding: var(--sl-spacing-medium);
    border-radius: var(--sl-border-radius-medium);
  }
</style>`,
        diagnostic: {
          symbol: 'color, padding, border-radius',
          expected: 'Token CSS custom property (var(--sl-*))',
          actual: '#dc2626, 16px, 6px',
          suggestion:
            'Replace raw values with --sl-color-danger-600, --sl-spacing-medium, --sl-border-radius-medium.',
        },
      },
    },
  },

  // 4 Static Drift Rules
  {
    id: 'drift/hallucination-trap',
    category: 'drift',
    severity: 'error',
    name: 'Hallucination Trap',
    description:
      'Flags components, props, slots, events, or CSS tokens documented in AGENTS.md / DESIGN.md that no longer exist in compiled source code.',
    businessImpact:
      'Stops stale docs from poisoning every AI session. One outdated prop left in AGENTS.md causes coding agents across your entire org to replicate broken UI hundreds of times.',
    deterministicWhy:
      'Cross-references every extracted symbol in agent context files against ComponentContract. If a prop was renamed or removed yesterday, CI fails before an agent ever reads the stale doc.',
    examples: {
      react: {
        bad: `<!-- AGENTS.md -->
### Button
Use \`<Button appearance="solid" size="lg" />\` for primary CTAs.`,
        good: `<!-- AGENTS.md (synced via ds-lint compile) -->
### Button
Use \`<Button variant="primary" scale="l" />\` for primary CTAs.`,
        diagnostic: {
          symbol: 'Button.appearance, Button.size',
          expected: 'Props in ComponentContract: variant, scale, loading, disabled',
          actual: 'Documented non-existent props: appearance, size',
          suggestion: 'Remove stale props or run `npx ds-lint compile` to regenerate API tables.',
        },
      },
      wc: {
        bad: `<!-- AGENTS.md -->
### sl-alert
Listen to \`sl-dismiss\` and place buttons in \`slot="actions"\`.`,
        good: `<!-- AGENTS.md -->
### sl-alert
Listen to \`sl-hide\` and place icons in \`slot="icon"\`.`,
        diagnostic: {
          symbol: 'sl-alert@sl-dismiss, slot="actions"',
          expected: 'Events: sl-show, sl-hide · Slots: default, icon',
          actual: 'Documented non-existent event "sl-dismiss" & slot "actions"',
          suggestion: 'Update AGENTS.md to reference real CEM event "sl-hide" and slot "icon".',
        },
      },
    },
  },
  {
    id: 'drift/blind-spot',
    category: 'drift',
    severity: 'warning',
    name: 'Documentation Blind Spot',
    description:
      'Flags public non-deprecated components or required props present in source code that are missing from agent instruction files.',
    businessImpact:
      'Eliminates silent gaps in AI adoption. When new components or required properties aren’t documented, AI falls back to hand-coded HTML hacks instead of using your design system.',
    deterministicWhy:
      'Computes contract surface coverage (`coveredContractSurfaceUnits / totalContractSurfaceUnits`) directly from ComponentContract vs. parsed context mentions.',
    examples: {
      react: {
        bad: `<!-- AGENTS.md -->
### ConfirmDialog
Props: \`open\`, \`variant\`
<!-- Missing required prop: title & onClose -->`,
        good: `<!-- AGENTS.md -->
### ConfirmDialog
Required props: \`title: string\`, \`onClose: () => void\`
Optional props: \`open?: boolean\`, \`variant?: 'default' | 'danger'\``,
        diagnostic: {
          symbol: 'ConfirmDialog.title, ConfirmDialog.onClose',
          expected: 'All public components & required props documented',
          actual: '2 required props undocumented (Coverage reduced)',
          suggestion: 'Document required props "title" and "onClose" or run `ds-lint compile`.',
        },
      },
      wc: {
        bad: `<!-- AGENTS.md -->
### sl-tab & sl-tab-panel
Wrap tabs inside \`<sl-tab-group>\`.
<!-- Required attributes panel / name omitted -->`,
        good: `<!-- AGENTS.md -->
### sl-tab & sl-tab-panel
- \`<sl-tab panel="general">\` (\`panel\` required)
- \`<sl-tab-panel name="general">\` (\`name\` required)`,
        diagnostic: {
          symbol: 'sl-tab[panel], sl-tab-panel[name]',
          expected: 'Required attributes documented in AGENTS.md',
          actual: 'Required attributes omitted from agent instructions',
          suggestion: 'Add required attribute markers for sl-tab[panel] and sl-tab-panel[name].',
        },
      },
    },
  },
  {
    id: 'drift/invalid-code-example',
    category: 'drift',
    severity: 'error',
    name: 'Invalid Code Example in Context',
    description:
      'Flags fenced code blocks (`tsx`, `html`, `css`) inside AGENTS.md or DESIGN.md that themselves violate one or more of the 5 deterministic behavioral rules.',
    businessImpact:
      'Fixes broken copy-paste templates at the source. Coding agents mimic example snippets verbatim—verifying every example stops off-brand styles and invalid props from spreading.',
    deterministicWhy:
      'Extracts every fenced code block from Markdown and feeds it through the exact same AST/parse5/PostCSS behavioral grader—eliminating bad few-shot examples agents blindly copy.',
    examples: {
      react: {
        bad: `\`\`\`tsx
// Inside AGENTS.md — agents copy this verbatim!
<Button variant="solid" style={{ color: '#0284c7' }}>
  Save Changes
</Button>
\`\`\``,
        good: `\`\`\`tsx
// Validated against ComponentContract
<Button variant="primary" scale="m">
  Save Changes
</Button>
\`\`\``,
        diagnostic: {
          symbol: 'AGENTS.md fenced block #2',
          expected: 'Valid ComponentContract usage & token discipline',
          actual: 'invalid-enum-value (variant="solid") + raw-style-bypass (#0284c7)',
          suggestion: 'Fix the fenced example in AGENTS.md so agents stop copying broken code.',
        },
      },
      wc: {
        bad: `\`\`\`html
<!-- Inside AGENTS.md -->
<sp-button size="large" variant="danger">Delete</sp-button>
\`\`\``,
        good: `\`\`\`html
<!-- Validated against custom-elements.json -->
<sp-button size="l" variant="negative">Delete</sp-button>
\`\`\``,
        diagnostic: {
          symbol: 'AGENTS.md fenced block #1',
          expected: "variant: 'negative', size: 'l'",
          actual: 'variant="danger", size="large"',
          suggestion: 'Update the HTML snippet to match Spectrum Web Components CEM enum values.',
        },
      },
    },
  },
  {
    id: 'drift/context-bloat',
    category: 'drift',
    severity: 'warning',
    name: 'Context Token Bloat',
    description:
      'Flags agent instruction files that exceed recommended LLM attention token budgets (soft limit 4,000 tokens; hard limit 12,000 tokens).',
    businessImpact:
      'Keeps AI fast, accurate & cost-efficient. Bloated doc dumps waste API spend and dilute model attention—causing coding agents to miss critical brand rules buried in prose.',
    deterministicWhy:
      'Estimates active token load deterministically across instruction files and applies linear conciseness decay between softLimit (4,000) and hardLimit (12,000).',
    examples: {
      react: {
        bad: `<!-- AGENTS.md (9,400 tokens) -->
- Full Storybook MDX prose pasted verbatim
- 60+ unindexed CSS variables & historical changelogs
- Conciseness subscore drops to 32.5 / 100`,
        good: `<!-- AGENTS.md (2,650 tokens) -->
<!-- ds-lint:start -->
Compact prop tables + 1 verified TSX example per component
<!-- ds-lint:end -->
- Conciseness subscore: 100 / 100`,
        diagnostic: {
          symbol: 'AGENTS.md (estimatedTokens)',
          expected: '≤ 4,000 tokens (soft budget)',
          actual: '9,400 tokens (Conciseness: 32.5/100)',
          suggestion:
            'Split component-specific skills or compile compact tables via `ds-lint compile`.',
        },
      },
      wc: {
        bad: `<!-- AGENTS.md (12,400 tokens) -->
- Raw custom-elements.json dumped into context
- Internal private Lit lifecycle methods included
- Conciseness subscore drops to 0 / 100`,
        good: `<!-- AGENTS.md (3,120 tokens) -->
<!-- ds-lint:start -->
Public tag names, enum attributes, slots & events only
<!-- ds-lint:end -->
- Conciseness subscore: 100 / 100`,
        diagnostic: {
          symbol: 'AGENTS.md (estimatedTokens)',
          expected: '≤ 4,000 tokens (soft budget)',
          actual: '12,400 tokens (exceeds 12,000 hard limit)',
          suggestion:
            'Run `npx ds-lint compile` to emit lean public-API-only Web Component tables.',
        },
      },
    },
  },
];

function initRulesExplorer() {
  const listEl = document.getElementById('rules-list');
  const detailEl = document.getElementById('rule-detail');
  const catTabs = Array.from(document.querySelectorAll('[data-rule-category]'));
  const fwTabs = Array.from(document.querySelectorAll('[data-rule-framework]'));
  if (!listEl || !detailEl) return;

  let activeCategory = 'behavioral';
  let activeFramework = 'react';
  let activeRuleId = 'behavioral/hallucinated-prop';

  const getFilteredRules = () => RULES_DATA.filter((r) => r.category === activeCategory);

  const renderDetail = () => {
    const rule = RULES_DATA.find((r) => r.id === activeRuleId) ?? getFilteredRules()[0];
    if (!rule) return;
    const ex = rule.examples[activeFramework];
    if (!ex) return;

    const sevClass = rule.severity === 'error' ? 'sev-error' : 'sev-warning';
    const fwLabel = activeFramework === 'react' ? 'React TSX' : 'Web Components HTML';

    detailEl.innerHTML = `
      <div class="rule-detail-header">
        <div>
          <div class="rule-detail-id">${escapeHtml(rule.id)}</div>
          <h3 class="rule-detail-title">${escapeHtml(rule.name)}</h3>
        </div>
        <span class="sev-pill ${sevClass}">Default: ${escapeHtml(rule.severity)}</span>
      </div>

      <p class="rule-detail-desc">${escapeHtml(rule.description)}</p>

      <div class="impact-note">
        <strong>Why It Matters (Design &amp; Business Impact):</strong> ${escapeHtml(rule.businessImpact)}
      </div>

      <div class="rule-compare-grid">
        <div class="compare-card is-bad">
          <div class="compare-head">
            <span>✗ Flagged Violation</span>
            <span>${escapeHtml(fwLabel)}</span>
          </div>
          <pre class="code-block"><code>${escapeHtml(ex.bad)}</code></pre>
        </div>

        <div class="compare-card is-good">
          <div class="compare-head">
            <span>✓ Compliant Fix</span>
            <span>${escapeHtml(fwLabel)}</span>
          </div>
          <pre class="code-block"><code>${escapeHtml(ex.good)}</code></pre>
        </div>
      </div>

      <div class="diagnostic-box" aria-label="Structured diagnostic fields">
        <div class="diagnostic-kv">
          <span class="diagnostic-k">symbol:</span>
          <span class="diagnostic-v" style="color: var(--rose);">${escapeHtml(ex.diagnostic.symbol)}</span>
        </div>
        <div class="diagnostic-kv">
          <span class="diagnostic-k">expected:</span>
          <span class="diagnostic-v" style="color: var(--emerald);">${escapeHtml(ex.diagnostic.expected)}</span>
        </div>
        <div class="diagnostic-kv">
          <span class="diagnostic-k">actual:</span>
          <span class="diagnostic-v">${escapeHtml(ex.diagnostic.actual)}</span>
        </div>
        <div class="diagnostic-kv">
          <span class="diagnostic-k">suggestion:</span>
          <span class="diagnostic-v" style="color: var(--cyan);">${escapeHtml(ex.diagnostic.suggestion)}</span>
        </div>
      </div>

      <div class="deterministic-note">
        <strong>Why 100% Deterministic:</strong> ${escapeHtml(rule.deterministicWhy)}
      </div>
    `;
  };

  const renderList = () => {
    const filtered = getFilteredRules();
    if (!filtered.some((r) => r.id === activeRuleId) && filtered[0]) {
      activeRuleId = filtered[0].id;
    }

    for (const tab of catTabs) {
      const selected = tab.getAttribute('data-rule-category') === activeCategory;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    }

    for (const tab of fwTabs) {
      const selected = tab.getAttribute('data-rule-framework') === activeFramework;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    }

    listEl.innerHTML = filtered
      .map((rule) => {
        const selected = rule.id === activeRuleId;
        const sevClass = rule.severity === 'error' ? 'sev-error' : 'sev-warning';
        return `
          <button
            type="button"
            role="option"
            class="rule-item-btn"
            data-rule-id="${escapeHtml(rule.id)}"
            aria-selected="${selected ? 'true' : 'false'}"
          >
            <div class="rule-item-top">
              <span class="rule-id-text">${escapeHtml(rule.id)}</span>
              <span class="sev-pill ${sevClass}">${escapeHtml(rule.severity)}</span>
            </div>
            <span class="rule-item-name">${escapeHtml(rule.name)}</span>
          </button>
        `;
      })
      .join('');

    renderDetail();
  };

  listEl.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest('[data-rule-id]');
    if (!btn) return;
    const nextId = btn.getAttribute('data-rule-id');
    if (nextId) {
      activeRuleId = nextId;
      renderList();
    }
  });

  for (const tab of catTabs) {
    tab.addEventListener('click', () => {
      const cat = tab.getAttribute('data-rule-category');
      if (cat === 'behavioral' || cat === 'drift') {
        activeCategory = cat;
        renderList();
      }
    });
  }

  for (const tab of fwTabs) {
    tab.addEventListener('click', () => {
      const fw = tab.getAttribute('data-rule-framework');
      if (fw === 'react' || fw === 'wc') {
        activeFramework = fw;
        renderList();
      }
    });
  }

  renderList();
}

/* --------------------------------------------------------------------------
   6. Interactive Workflow Tabs (CLI / Agent Self-Healing / GH Action / SDK)
   -------------------------------------------------------------------------- */

const WORKFLOW_TABS = {
  cli: {
    audienceTag: 'Best for: Developers & Design System Maintainers',
    audienceClass: 'badge-cyan',
    title: 'Local Open-Core CLI (60-Second Setup)',
    desc: 'Auto-detect React TypeScript or Web Components CEM manifests, lint your existing AGENTS.md / DESIGN.md for drift, and compile lean managed API blocks without touching human prose.',
    fileLabel: 'Terminal · zsh / pwsh',
    highlights: [
      'init auto-detects custom-elements.json, React/TS entrypoints & CSS/DTCG tokens',
      'check outputs a 0–100 Context Health Score with non-zero CI exit codes on drift',
      'compile updates only <!-- ds-lint:start --> blocks so designer & team prose stays untouched',
    ],
    code: `# 1. Auto-detect framework, token files, and existing AGENTS.md
npx ds-lint init

# 2. Run deterministic Code-to-Context Drift checks (0–100 score)
npx ds-lint check

# 3. Generate or refresh token-optimized managed context blocks
npx ds-lint compile

# 4. Inspect registered rules or export the live ComponentContract JSON Schema
npx ds-lint rules --format json
npx ds-lint schema > component-contract.schema.json`,
  },
  agent: {
    audienceTag: 'Best for: Designers & Devs Tired of Manual Doc Upkeep',
    audienceClass: 'badge-coral',
    title: 'Agent Self-Healing Loop (--format json)',
    desc: 'Every ds-lint command emits deterministic, structured JSON designed for Claude Code, Cursor, or Antigravity to read diagnostics and patch stale docs automatically.',
    fileLabel: 'npx ds-lint check --format json',
    highlights: [
      'Stable ruleId, severity, symbol, expected, actual, and suggestion fields',
      'Zero brittle regex parsing of ANSI terminal colors',
      'Coding agents can loop check → patch AGENTS.md → re-verify until score reaches 100',
    ],
    code: `{
  "schemaVersion": "1.0.0",
  "command": "check",
  "contractHash": "9a4f2c1e8b7d4012",
  "healthScore": {
    "score": 58,
    "grade": "F",
    "subscores": { "accuracy": 50, "coverage": 60, "conciseness": 80 }
  },
  "diagnostics": [
    {
      "ruleId": "drift/hallucination-trap",
      "severity": "error",
      "file": "AGENTS.md",
      "line": 42,
      "component": "Button",
      "symbol": "size",
      "expected": "scale ('s' | 'm' | 'l')",
      "actual": "size=\\"lg\\"",
      "suggestion": "Replace prop 'size' with 'scale' or run 'npx ds-lint compile'."
    }
  ]
}`,
  },
  ci: {
    audienceTag: 'Best for: Engineering Leaders & Security Teams (In-VPC)',
    audienceClass: 'badge-violet',
    title: 'GitHub Action CI (Runs Inside Your Own Runner)',
    desc: 'Run static drift as a blocking gate and scoped behavioral evals directly in your GitHub Actions workflow with BYOK API keys—private component source never leaves your CI.',
    fileLabel: '.github/workflows/ds-lint.yml',
    highlights: [
      'Private source code stays inside your own runner / enterprise VPC',
      'Scopes behavioral evals strictly to components modified in the PR diff',
      'Caches eval results by (contractHash + contextHash + model) to keep API spend tiny',
    ],
    code: `name: Design System Agent-Readiness
on:
  pull_request:
    paths:
      - 'packages/components/**'
      - 'packages/tokens/**'
      - 'AGENTS.md'

jobs:
  ds-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci && npm run build

      # Blocking gate: fail PR on static Code-to-Context Drift
      - name: Static Drift Check
        run: npx ds-lint check --format json

      # Advisory/gated behavioral eval on PR-touched components (BYOK)
      - name: Scoped Behavioral Eval
        env:
          ANTHROPIC_API_KEY: \${{ secrets.ANTHROPIC_API_KEY }}
          GEMINI_API_KEY: \${{ secrets.GEMINI_API_KEY }}
          OPENAI_API_KEY: \${{ secrets.OPENAI_API_KEY }}
        run: npx tsx benchmarks/src/runner.ts --mode both --format markdown`,
  },
  sdk: {
    audienceTag: 'Best for: Platform Engineers & Custom Pipelines',
    audienceClass: 'badge-emerald',
    title: 'Programmatic TypeScript SDK (@ds-linter/core & @ds-linter/eval)',
    desc: 'Embed deterministic contract ingestion, SHA-256 contract hashing, and AST/tsc/PostCSS code grading directly inside internal design system tooling or custom CI pipelines.',
    fileLabel: 'scripts/grade-agent-output.ts',
    highlights: [
      'Pure ESM TypeScript packages with strict Zod v4 contracts',
      'gradeCode() auto-extracts Markdown fences and detects TSX vs. HTML',
      'Zero network calls required for ingestion or deterministic grading',
    ],
    code: `import { readFile } from 'node:fs/promises';
import {
  computeContractHash,
  ingestCustomElementsManifest,
  ingestTokens,
} from '@ds-linter/core';
import { gradeCode } from '@ds-linter/eval';

const cemJson = await readFile('./dist/custom-elements.json', 'utf8');
const tokensCss = await readFile('./dist/tokens.css', 'utf8');

const contract = ingestCustomElementsManifest(cemJson, {
  designSystemName: 'Acme WC',
  tokens: ingestTokens(tokensCss, { format: 'css' }),
});

const hash = computeContractHash(contract);
const result = gradeCode({
  contract,
  code: '<acme-button variant="danger" size="large">Delete</acme-button>',
  language: 'html',
  runTypecheck: false, // HTML-only: renormalizes compliance weights automatically
});

console.log({ hash, score: result.compliance.score, diagnostics: result.diagnostics });`,
  },
};

function initWorkflowTabs() {
  const panel = document.getElementById('workflow-panel');
  const tabs = Array.from(document.querySelectorAll('.workflow-tab'));
  if (!panel || tabs.length === 0) return;

  let activeKey = 'cli';

  const render = () => {
    const wf = WORKFLOW_TABS[activeKey];
    if (!wf) return;

    for (const tab of tabs) {
      const selected = tab.getAttribute('data-workflow') === activeKey;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    }

    const highlightsHtml = wf.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join('');

    panel.innerHTML = `
      <div class="workflow-info">
        <div>
          <span class="badge ${escapeHtml(wf.audienceClass)}">${escapeHtml(wf.audienceTag)}</span>
        </div>
        <h3>${escapeHtml(wf.title)}</h3>
        <p>${escapeHtml(wf.desc)}</p>
        <ul class="workflow-highlights">${highlightsHtml}</ul>
      </div>

      <div class="code-frame">
        <div class="code-frame-header">
          <span class="code-frame-title">${escapeHtml(wf.fileLabel)}</span>
          <button type="button" class="copy-btn" data-copy="${escapeHtml(wf.code)}">Copy</button>
        </div>
        <pre class="code-block"><code>${escapeHtml(wf.code)}</code></pre>
      </div>
    `;
  };

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const key = tab.getAttribute('data-workflow');
      if (key && Object.hasOwn(WORKFLOW_TABS, key)) {
        activeKey = key;
        render();
      }
    });
  }

  render();
}

/* --------------------------------------------------------------------------
   7. Interactive Transparent Scoring Simulator
   Exact math mirrored from packages/core/src/scoring/{health,compliance}-score.ts
   -------------------------------------------------------------------------- */

function computeContextHealth(state) {
  const softLimit = state.softLimit;
  const hardLimit = Math.max(softLimit + 1, state.hardLimit);
  const refs = Math.max(0, state.refs);
  const traps = Math.max(0, state.traps);
  const totalSurface = Math.max(0, state.totalSurface);
  const coveredSurface = clamp(state.coveredSurface, 0, totalSurface);
  const tokens = Math.max(0, state.tokens);

  let accuracy;
  if (refs === 0 && traps === 0) {
    accuracy = totalSurface === 0 ? 100 : 0;
  } else {
    const denom = Math.max(refs, traps, 1);
    accuracy = clamp(100 * (1 - traps / denom));
  }

  const coverage = totalSurface === 0 ? 100 : clamp(100 * (coveredSurface / totalSurface));

  let conciseness;
  if (tokens <= softLimit) {
    conciseness = 100;
  } else if (tokens >= hardLimit) {
    conciseness = 0;
  } else {
    conciseness = clamp(100 * ((hardLimit - tokens) / (hardLimit - softLimit)));
  }

  const weighted = 0.5 * accuracy + 0.35 * coverage + 0.15 * conciseness;
  const score = Math.round(clamp(weighted));

  return {
    score,
    grade: scoreToGrade(score),
    accuracy: roundTwo(accuracy),
    coverage: roundTwo(coverage),
    conciseness: roundTwo(conciseness),
    softLimit,
    hardLimit,
    coveredSurface,
  };
}

function computeBehavioralCompliance(state) {
  const usages = Math.max(1, state.bindings);
  const apiErrors = Math.max(0, state.apiErrors);
  const styleDecls = Math.max(0, state.styleDecls);
  const styleBypasses = Math.max(0, state.styleBypasses);

  let apiAdherence;
  if (!state.recognizedUsage) {
    apiAdherence = 0;
  } else {
    const denom = Math.max(usages, apiErrors, 1);
    apiAdherence = clamp(100 * (1 - apiErrors / denom));
  }

  let tokenDiscipline;
  if (styleDecls === 0) {
    tokenDiscipline = 100;
  } else {
    const denom = Math.max(styleDecls, styleBypasses, 1);
    tokenDiscipline = clamp(100 * (1 - styleBypasses / denom));
  }

  const compilation = state.skipTsc ? null : state.tscPassed ? 100 : 0;

  let activeWeightSum = 0.6 + 0.2;
  let weightedSum = 0.6 * apiAdherence + 0.2 * tokenDiscipline;
  if (compilation !== null) {
    activeWeightSum += 0.2;
    weightedSum += 0.2 * compilation;
  }

  const score = Math.round(clamp(weightedSum / activeWeightSum));
  return {
    score,
    grade: scoreToGrade(score),
    passed: score >= 90,
    compilation,
    apiAdherence: roundTwo(apiAdherence),
    tokenDiscipline: roundTwo(tokenDiscipline),
    activeWeightSum: roundTwo(activeWeightSum),
    effectiveWeights:
      compilation === null
        ? { compilation: 0, api: 75, token: 25 }
        : { compilation: 20, api: 60, token: 20 },
  };
}

function initScoringSimulator() {
  const panel = document.getElementById('sim-panel');
  const presetsEl = document.getElementById('sim-presets');
  const tabs = Array.from(document.querySelectorAll('[data-sim]'));
  if (!panel || !presetsEl || tabs.length === 0) return;

  let activeMode = 'health';

  const healthState = {
    refs: 40,
    traps: 4,
    totalSurface: 40,
    coveredSurface: 32,
    tokens: 3200,
    softLimit: 4000,
    hardLimit: 12000,
  };

  const complianceState = {
    skipTsc: false,
    tscPassed: true,
    recognizedUsage: true,
    bindings: 20,
    apiErrors: 3,
    styleDecls: 10,
    styleBypasses: 2,
  };

  const HEALTH_PRESETS = [
    {
      label: 'Drifted Docs',
      apply: () => {
        Object.assign(healthState, {
          refs: 36,
          traps: 16,
          totalSurface: 40,
          coveredSurface: 26,
          tokens: 6800,
          softLimit: 4000,
          hardLimit: 12000,
        });
      },
    },
    {
      label: 'Bloated Context',
      apply: () => {
        Object.assign(healthState, {
          refs: 50,
          traps: 2,
          totalSurface: 40,
          coveredSurface: 38,
          tokens: 12800,
          softLimit: 4000,
          hardLimit: 12000,
        });
      },
    },
    {
      label: 'Compiled Optimal',
      apply: () => {
        Object.assign(healthState, {
          refs: 48,
          traps: 0,
          totalSurface: 40,
          coveredSurface: 40,
          tokens: 2850,
          softLimit: 4000,
          hardLimit: 12000,
        });
      },
    },
  ];

  const COMPLIANCE_PRESETS = [
    {
      label: 'Baseline Drift',
      apply: () => {
        Object.assign(complianceState, {
          skipTsc: false,
          tscPassed: true,
          recognizedUsage: true,
          bindings: 16,
          apiErrors: 9,
          styleDecls: 9,
          styleBypasses: 4,
        });
      },
    },
    {
      label: 'HTML-Only (WC)',
      apply: () => {
        Object.assign(complianceState, {
          skipTsc: true,
          tscPassed: true,
          recognizedUsage: true,
          bindings: 24,
          apiErrors: 1,
          styleDecls: 12,
          styleBypasses: 0,
        });
      },
    },
    {
      label: 'Compiled Pass',
      apply: () => {
        Object.assign(complianceState, {
          skipTsc: false,
          tscPassed: true,
          recognizedUsage: true,
          bindings: 22,
          apiErrors: 0,
          styleDecls: 10,
          styleBypasses: 0,
        });
      },
    },
  ];

  const renderRingHtml = (score, grade, subtitle, extraBadge) => {
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference * (1 - score / 100);
    const strokeColor = scoreColorVar(score);
    const badgeCls = gradeBadgeClass(score);

    return `
      <div class="score-ring-wrap">
        <div class="score-ring">
          <svg viewBox="0 0 132 132" aria-hidden="true">
            <circle class="ring-bg" cx="66" cy="66" r="${radius}"></circle>
            <circle
              class="ring-progress"
              cx="66"
              cy="66"
              r="${radius}"
              style="stroke: ${strokeColor}; stroke-dasharray: ${circumference.toFixed(2)}; stroke-dashoffset: ${offset.toFixed(2)};"
            ></circle>
          </svg>
          <div class="ring-center">
            <span class="ring-score" style="color: ${strokeColor};">${score}</span>
            <span class="ring-unit">/ 100</span>
          </div>
        </div>

        <div class="score-summary-meta">
          <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center;">
            <span class="grade-badge ${badgeCls}">Grade ${escapeHtml(grade)}</span>
            ${extraBadge}
          </div>
          <div style="font-size: 0.85rem; color: var(--text-secondary);">
            ${escapeHtml(subtitle)}
          </div>
        </div>
      </div>
    `;
  };

  const renderPresets = () => {
    const list = activeMode === 'health' ? HEALTH_PRESETS : COMPLIANCE_PRESETS;
    presetsEl.innerHTML = list
      .map(
        (preset, idx) =>
          `<button type="button" class="preset-btn" data-preset-idx="${idx}">${escapeHtml(preset.label)}</button>`,
      )
      .join('');
  };

  const updateReadoutOnly = () => {
    const readout = document.getElementById('sim-readout');
    if (!readout) return;

    if (activeMode === 'health') {
      const res = computeContextHealth(healthState);
      const subtitle =
        res.score >= 90
          ? 'Context files accurately mirror ComponentContract within token budget.'
          : res.score >= 70
            ? 'Moderate drift or bloat detected—run ds-lint compile to tighten docs.'
            : 'High hallucination risk—coding agents will invent deprecated APIs.';

      readout.innerHTML = `
        ${renderRingHtml(res.score, res.grade, subtitle, '<span class="badge">Static Drift Gate</span>')}

        <div class="subscore-list">
          <div class="subscore-row">
            <div class="subscore-top">
              <span class="subscore-name">Accuracy (weight 50%)</span>
              <span class="subscore-val">${res.accuracy} / 100</span>
            </div>
            <div class="subscore-track">
              <div class="subscore-fill" style="width: ${res.accuracy}%; background: ${scoreColorVar(res.accuracy)};"></div>
            </div>
          </div>

          <div class="subscore-row">
            <div class="subscore-top">
              <span class="subscore-name">Coverage (weight 35%)</span>
              <span class="subscore-val">${res.coverage} / 100</span>
            </div>
            <div class="subscore-track">
              <div class="subscore-fill" style="width: ${res.coverage}%; background: ${scoreColorVar(res.coverage)};"></div>
            </div>
          </div>

          <div class="subscore-row">
            <div class="subscore-top">
              <span class="subscore-name">Conciseness (weight 15%)</span>
              <span class="subscore-val">${res.conciseness} / 100</span>
            </div>
            <div class="subscore-track">
              <div class="subscore-fill" style="width: ${res.conciseness}%; background: ${scoreColorVar(res.conciseness)};"></div>
            </div>
          </div>
        </div>

        <div class="formula-box">
          <div><strong>ContextHealthScore</strong> = round(0.50 × Accuracy + 0.35 × Coverage + 0.15 × Conciseness)</div>
          <div>= round(0.50 × ${res.accuracy} + 0.35 × ${res.coverage} + 0.15 × ${res.conciseness})</div>
          <div>= round(${(0.5 * res.accuracy + 0.35 * res.coverage + 0.15 * res.conciseness).toFixed(2)}) = <strong>${res.score} (${res.grade})</strong></div>
          <div style="margin-top: 6px; color: var(--text-muted);">
            Token budget: softLimit = ${res.softLimit.toLocaleString()}, hardLimit = ${res.hardLimit.toLocaleString()}
          </div>
        </div>
      `;
    } else {
      const res = computeBehavioralCompliance(complianceState);
      const passBadge = res.passed
        ? '<span class="badge badge-emerald">PASS (≥ 90)</span>'
        : '<span class="badge badge-rose">FAIL (&lt; 90)</span>';
      const subtitle =
        res.compilation === null
          ? 'HTML-only mode: tsc skipped → weights renormalized to 75% API Adherence + 25% Token Discipline.'
          : 'Full TSX mode: 20% Compilation Gate + 60% API Adherence + 20% Token Discipline.';

      const formulaLine =
        res.compilation === null
          ? `= round((0.60 × ${res.apiAdherence} + 0.20 × ${res.tokenDiscipline}) / 0.80)`
          : `= round((0.20 × ${res.compilation} + 0.60 × ${res.apiAdherence} + 0.20 × ${res.tokenDiscipline}) / 1.00)`;

      const compBarWidth = res.compilation === null ? 0 : res.compilation;
      const compText =
        res.compilation === null ? 'Skipped (renormalized)' : `${res.compilation} / 100`;

      readout.innerHTML = `
        ${renderRingHtml(res.score, res.grade, subtitle, passBadge)}

        <div class="subscore-list">
          <div class="subscore-row" style="${res.compilation === null ? 'opacity: 0.55;' : ''}">
            <div class="subscore-top">
              <span class="subscore-name">Compilation Gate (effective ${res.effectiveWeights.compilation}%)</span>
              <span class="subscore-val">${compText}</span>
            </div>
            <div class="subscore-track">
              <div class="subscore-fill" style="width: ${compBarWidth}%; background: ${res.compilation === 100 ? 'var(--emerald)' : 'var(--rose)'};"></div>
            </div>
          </div>

          <div class="subscore-row">
            <div class="subscore-top">
              <span class="subscore-name">API Adherence — Rules 1–4 (effective ${res.effectiveWeights.api}%)</span>
              <span class="subscore-val">${res.apiAdherence} / 100</span>
            </div>
            <div class="subscore-track">
              <div class="subscore-fill" style="width: ${res.apiAdherence}%; background: ${scoreColorVar(res.apiAdherence)};"></div>
            </div>
          </div>

          <div class="subscore-row">
            <div class="subscore-top">
              <span class="subscore-name">Token Discipline — Rule 5 (effective ${res.effectiveWeights.token}%)</span>
              <span class="subscore-val">${res.tokenDiscipline} / 100</span>
            </div>
            <div class="subscore-track">
              <div class="subscore-fill" style="width: ${res.tokenDiscipline}%; background: ${scoreColorVar(res.tokenDiscipline)};"></div>
            </div>
          </div>
        </div>

        <div class="formula-box">
          <div><strong>BehavioralComplianceScore</strong> = round((Σ w_i · s_i) / Σ w_i)</div>
          <div>${formulaLine}</div>
          <div>= <strong>${res.score} (${res.grade})</strong> · Pass threshold ≥ 90</div>
        </div>
      `;
    }
  };

  const renderPanel = () => {
    for (const tab of tabs) {
      const selected = tab.getAttribute('data-sim') === activeMode;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    }
    renderPresets();

    if (activeMode === 'health') {
      panel.innerHTML = `
        <div class="sim-controls">
          <div class="control-card">
            <div class="control-header">
              <label class="control-label" for="sim-refs">Documented References Inspected (R)</label>
              <span class="control-value" id="val-refs">${healthState.refs}</span>
            </div>
            <input id="sim-refs" type="range" min="0" max="100" step="1" value="${healthState.refs}" />
            <span class="control-hint">Symbol mentions and fenced code-block bindings audited in AGENTS.md / DESIGN.md.</span>
          </div>

          <div class="control-card">
            <div class="control-header">
              <label class="control-label" for="sim-traps">Hallucination Traps &amp; Invalid Examples (E_trap)</label>
              <span class="control-value" id="val-traps">${healthState.traps}</span>
            </div>
            <input id="sim-traps" type="range" min="0" max="50" step="1" value="${healthState.traps}" />
            <span class="control-hint">Drives the 50% Accuracy subscore: 100 × (1 − E_trap / max(R, E_trap, 1)).</span>
          </div>

          <div class="control-card">
            <div class="control-header">
              <label class="control-label" for="sim-covered">Covered Contract Surface (S_covered / ${healthState.totalSurface})</label>
              <span class="control-value" id="val-covered">${healthState.coveredSurface} / ${healthState.totalSurface}</span>
            </div>
            <input id="sim-covered" type="range" min="0" max="${healthState.totalSurface}" step="1" value="${healthState.coveredSurface}" />
            <span class="control-hint">Public non-deprecated components and required props documented without blind spots.</span>
          </div>

          <div class="control-card">
            <div class="control-header">
              <label class="control-label" for="sim-tokens">Estimated Context Tokens</label>
              <span class="control-value" id="val-tokens">${healthState.tokens.toLocaleString()} tok</span>
            </div>
            <input id="sim-tokens" type="range" min="0" max="14000" step="100" value="${healthState.tokens}" />

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 6px;">
              <div>
                <div class="control-header">
                  <label class="control-hint" for="sim-soft">Soft Limit</label>
                  <span class="control-hint" style="color: var(--emerald);" id="val-soft">${healthState.softLimit.toLocaleString()}</span>
                </div>
                <input id="sim-soft" type="range" min="1000" max="8000" step="250" value="${healthState.softLimit}" />
              </div>
              <div>
                <div class="control-header">
                  <label class="control-hint" for="sim-hard">Hard Limit</label>
                  <span class="control-hint" style="color: var(--rose);" id="val-hard">${healthState.hardLimit.toLocaleString()}</span>
                </div>
                <input id="sim-hard" type="range" min="5000" max="14000" step="250" value="${healthState.hardLimit}" />
              </div>
            </div>
            <span class="control-hint">Conciseness is 100 up to softLimit, decaying linearly to 0 at hardLimit.</span>
          </div>
        </div>

        <div class="sim-readout" id="sim-readout"></div>
      `;

      const bindRange = (id, key, labelId, formatFn) => {
        const input = document.getElementById(id);
        const label = document.getElementById(labelId);
        if (!(input instanceof HTMLInputElement) || !label) return;
        input.addEventListener('input', () => {
          healthState[key] = Number(input.value);
          if (key === 'softLimit' && healthState.hardLimit <= healthState.softLimit) {
            healthState.hardLimit = Math.min(14000, healthState.softLimit + 500);
            const hardInput = document.getElementById('sim-hard');
            const hardLabel = document.getElementById('val-hard');
            if (hardInput instanceof HTMLInputElement) {
              hardInput.value = String(healthState.hardLimit);
            }
            if (hardLabel) {
              hardLabel.textContent = healthState.hardLimit.toLocaleString();
            }
          }
          if (key === 'hardLimit' && healthState.hardLimit <= healthState.softLimit) {
            healthState.softLimit = Math.max(1000, healthState.hardLimit - 500);
            const softInput = document.getElementById('sim-soft');
            const softLabel = document.getElementById('val-soft');
            if (softInput instanceof HTMLInputElement) {
              softInput.value = String(healthState.softLimit);
            }
            if (softLabel) {
              softLabel.textContent = healthState.softLimit.toLocaleString();
            }
          }
          label.textContent = formatFn(healthState[key]);
          updateReadoutOnly();
        });
      };

      bindRange('sim-refs', 'refs', 'val-refs', (v) => String(v));
      bindRange('sim-traps', 'traps', 'val-traps', (v) => String(v));
      bindRange(
        'sim-covered',
        'coveredSurface',
        'val-covered',
        (v) => `${v} / ${healthState.totalSurface}`,
      );
      bindRange('sim-tokens', 'tokens', 'val-tokens', (v) => `${v.toLocaleString()} tok`);
      bindRange('sim-soft', 'softLimit', 'val-soft', (v) => v.toLocaleString());
      bindRange('sim-hard', 'hardLimit', 'val-hard', (v) => v.toLocaleString());
    } else {
      panel.innerHTML = `
        <div class="sim-controls">
          <div class="toggle-row">
            <div>
              <div class="control-label">Skip tsc (HTML-only Web Components)</div>
              <div class="control-hint">Sets compilation = null and renormalizes weights to 75% API / 25% Token.</div>
            </div>
            <label class="toggle-switch">
              <input id="sim-skip-tsc" type="checkbox" ${complianceState.skipTsc ? 'checked' : ''} />
              <span>Skip tsc</span>
            </label>
          </div>

          <div class="toggle-row ${complianceState.skipTsc ? 'is-disabled' : ''}" id="row-tsc-passed">
            <div>
              <div class="control-label">tsc Compilation Gate Passed</div>
              <div class="control-hint">100 if TypeScript syntax &amp; compilation gate succeeds, 0 if it fails.</div>
            </div>
            <label class="toggle-switch">
              <input
                id="sim-tsc-passed"
                type="checkbox"
                ${complianceState.tscPassed ? 'checked' : ''}
                ${complianceState.skipTsc ? 'disabled' : ''}
              />
              <span>Passed</span>
            </label>
          </div>

          <div class="toggle-row">
            <div>
              <div class="control-label">Recognized Design System Components Used</div>
              <div class="control-hint">If an agent returns raw HTML &lt;div&gt;/&lt;button&gt; only, API Adherence scores 0.</div>
            </div>
            <label class="toggle-switch">
              <input id="sim-recognized" type="checkbox" ${complianceState.recognizedUsage ? 'checked' : ''} />
              <span>Used DS</span>
            </label>
          </div>

          <div class="control-card">
            <div class="control-header">
              <label class="control-label" for="sim-bindings">Component Usages &amp; Bindings Inspected (U)</label>
              <span class="control-value" id="val-bindings">${complianceState.bindings}</span>
            </div>
            <input id="sim-bindings" type="range" min="1" max="50" step="1" value="${complianceState.bindings}" />
          </div>

          <div class="control-card">
            <div class="control-header">
              <label class="control-label" for="sim-api-errors">API Errors — Rules 1–4 (E_api)</label>
              <span class="control-value" id="val-api-errors">${complianceState.apiErrors}</span>
            </div>
            <input id="sim-api-errors" type="range" min="0" max="25" step="1" value="${complianceState.apiErrors}" />
            <span class="control-hint">Hallucinated props + invalid enums + missing required props + invalid slots/events.</span>
          </div>

          <div class="control-card">
            <div class="control-header">
              <label class="control-label" for="sim-style-decls">Style Declarations (D) &amp; Raw Bypasses (E_style)</label>
              <span class="control-value" id="val-style-summary">${complianceState.styleBypasses} / ${complianceState.styleDecls}</span>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
              <div>
                <div class="control-header">
                  <label class="control-hint" for="sim-style-decls">Declarations (D)</label>
                  <span class="control-hint" id="val-style-decls">${complianceState.styleDecls}</span>
                </div>
                <input id="sim-style-decls" type="range" min="0" max="30" step="1" value="${complianceState.styleDecls}" />
              </div>
              <div>
                <div class="control-header">
                  <label class="control-hint" for="sim-style-bypasses">Raw Bypasses (E_style)</label>
                  <span class="control-hint" id="val-style-bypasses">${complianceState.styleBypasses}</span>
                </div>
                <input id="sim-style-bypasses" type="range" min="0" max="20" step="1" value="${complianceState.styleBypasses}" />
              </div>
            </div>
          </div>
        </div>

        <div class="sim-readout" id="sim-readout"></div>
      `;

      const skipTscInput = document.getElementById('sim-skip-tsc');
      const tscPassedInput = document.getElementById('sim-tsc-passed');
      const tscRow = document.getElementById('row-tsc-passed');
      const recognizedInput = document.getElementById('sim-recognized');

      if (skipTscInput instanceof HTMLInputElement) {
        skipTscInput.addEventListener('change', () => {
          complianceState.skipTsc = skipTscInput.checked;
          if (tscPassedInput instanceof HTMLInputElement) {
            tscPassedInput.disabled = complianceState.skipTsc;
          }
          if (tscRow) {
            tscRow.classList.toggle('is-disabled', complianceState.skipTsc);
          }
          updateReadoutOnly();
        });
      }

      if (tscPassedInput instanceof HTMLInputElement) {
        tscPassedInput.addEventListener('change', () => {
          complianceState.tscPassed = tscPassedInput.checked;
          updateReadoutOnly();
        });
      }

      if (recognizedInput instanceof HTMLInputElement) {
        recognizedInput.addEventListener('change', () => {
          complianceState.recognizedUsage = recognizedInput.checked;
          updateReadoutOnly();
        });
      }

      const bindCompRange = (id, key, labelId) => {
        const input = document.getElementById(id);
        const label = document.getElementById(labelId);
        if (!(input instanceof HTMLInputElement) || !label) return;
        input.addEventListener('input', () => {
          complianceState[key] = Number(input.value);
          label.textContent = String(complianceState[key]);
          const summary = document.getElementById('val-style-summary');
          if (summary) {
            summary.textContent = `${complianceState.styleBypasses} / ${complianceState.styleDecls}`;
          }
          updateReadoutOnly();
        });
      };

      bindCompRange('sim-bindings', 'bindings', 'val-bindings');
      bindCompRange('sim-api-errors', 'apiErrors', 'val-api-errors');
      bindCompRange('sim-style-decls', 'styleDecls', 'val-style-decls');
      bindCompRange('sim-style-bypasses', 'styleBypasses', 'val-style-bypasses');
    }

    updateReadoutOnly();
  };

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const next = tab.getAttribute('data-sim');
      if (next === 'health' || next === 'compliance') {
        activeMode = next;
        renderPanel();
      }
    });
  }

  presetsEl.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest('[data-preset-idx]');
    if (!btn) return;
    const idx = Number(btn.getAttribute('data-preset-idx'));
    const list = activeMode === 'health' ? HEALTH_PRESETS : COMPLIANCE_PRESETS;
    const preset = list[idx];
    if (preset) {
      preset.apply();
      renderPanel();
    }
  });

  renderPanel();
}

/* --------------------------------------------------------------------------
   8. Filterable Agent-Readiness Leaderboard Preview
   Exact figures from `node benchmarks/dist/runner.js --dry-run`
   -------------------------------------------------------------------------- */

const LEADERBOARD_ROWS = [
  {
    rank: 1,
    name: 'Mantine',
    packageName: '@mantine/core',
    framework: 'react',
    frameworkLabel: 'React',
    baselineScore: 61,
    baselineGrade: 'D',
    compiledScore: 100,
    compiledGrade: 'A',
    delta: 39,
    topTrap: 'invalid-enum-value (variant, 84x)',
  },
  {
    rank: 2,
    name: 'Primer React',
    packageName: '@primer/react',
    framework: 'react',
    frameworkLabel: 'React',
    baselineScore: 61,
    baselineGrade: 'D',
    compiledScore: 100,
    compiledGrade: 'A',
    delta: 39,
    topTrap: 'invalid-enum-value (size, 72x)',
  },
  {
    rank: 3,
    name: 'Shoelace / Web Awesome',
    packageName: '@shoelace-style/shoelace',
    framework: 'web-components',
    frameworkLabel: 'Web Components',
    baselineScore: 55,
    baselineGrade: 'F',
    compiledScore: 100,
    compiledGrade: 'A',
    delta: 45,
    topTrap: 'invalid-enum-value (size, 45x)',
  },
  {
    rank: 4,
    name: 'Spectrum Web Components',
    packageName: '@spectrum-web-components/bundle',
    framework: 'web-components',
    frameworkLabel: 'Web Components',
    baselineScore: 54,
    baselineGrade: 'F',
    compiledScore: 100,
    compiledGrade: 'A',
    delta: 46,
    topTrap: 'invalid-enum-value (size, 72x)',
  },
];

function getBadgeTier(score) {
  const safeScore = Math.round(clamp(Number(score) || 0, 0, 100));
  if (safeScore >= 90) {
    return {
      score: safeScore,
      tier: 'emerald',
      label: 'Emerald',
      badgeClass: 'badge-emerald',
      fill: '#059669',
      accent: '#10b981',
    };
  }
  if (safeScore >= 80) {
    return {
      score: safeScore,
      tier: 'cyan',
      label: 'Cyan',
      badgeClass: 'badge-cyan',
      fill: '#0284c7',
      accent: '#38bdf8',
    };
  }
  if (safeScore >= 70) {
    return {
      score: safeScore,
      tier: 'amber',
      label: 'Amber',
      badgeClass: 'badge-amber',
      fill: '#d97706',
      accent: '#f59e0b',
    };
  }
  return {
    score: safeScore,
    tier: 'rose',
    label: 'Rose',
    badgeClass: 'badge-rose',
    fill: '#e11d48',
    accent: '#f43f5e',
  };
}

function renderAgentReadyBadgeSvg(score, options = {}) {
  const info = getBadgeTier(score);
  const valueText = `${info.score}/100`;
  const leftW = 104;
  const rightW = info.score === 100 ? 62 : info.score >= 10 ? 54 : 48;
  const totalW = leftW + rightW;
  const height = 22;
  const rightCenter = leftW + rightW / 2;
  const cls = options.preview ? 'agent-badge-svg is-preview' : 'agent-badge-svg';
  const ariaLabel = `Agent-Ready: ${valueText}`;

  return `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${height}" viewBox="0 0 ${totalW} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}"><title>${escapeHtml(ariaLabel)}</title><path d="M 4 0 H ${leftW} V ${height} H 4 A 4 4 0 0 1 0 18 V 4 A 4 4 0 0 1 4 0 Z" fill="#1e293b"/><path d="M ${leftW} 0 H ${totalW - 4} A 4 4 0 0 1 ${totalW} 4 V 18 A 4 4 0 0 1 ${totalW - 4} ${height} H ${leftW} Z" fill="${info.fill}"/><rect x="${leftW}" y="0" width="${rightW}" height="1.5" fill="${info.accent}" opacity="0.65"/><rect x="0.5" y="0.5" width="${totalW - 1}" height="${height - 1}" rx="3.5" fill="none" stroke="rgba(255,255,255,0.16)"/><path d="M 9 7.5 L 13 5.2 L 17 7.5 V 12.2 C 17 14.4 15.2 16 13 16.8 C 10.8 16 9 14.4 9 12.2 Z" fill="none" stroke="${info.accent}" stroke-width="1.35" stroke-linejoin="round"/><path d="M 11.2 11.1 L 12.5 12.4 L 15 9.8" fill="none" stroke="${info.accent}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/><text x="61" y="14.5" text-anchor="middle" fill="#f1f5f9" font-family="Inter, ui-sans-serif, system-ui, sans-serif" font-size="11" font-weight="600">Agent-Ready</text><text x="${rightCenter}" y="14.5" text-anchor="middle" fill="#ffffff" font-family="JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="700">${escapeHtml(valueText)}</text></svg>`;
}

function initLeaderboard() {
  const tbody = document.getElementById('leaderboard-tbody');
  const filterTabs = Array.from(document.querySelectorAll('[data-lb-filter]'));
  if (!tbody || filterTabs.length === 0) return;

  let activeFilter = 'all';

  const render = () => {
    for (const tab of filterTabs) {
      const selected = tab.getAttribute('data-lb-filter') === activeFilter;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    }

    const visible =
      activeFilter === 'all'
        ? LEADERBOARD_ROWS
        : LEADERBOARD_ROWS.filter((row) => row.framework === activeFilter);

    tbody.innerHTML = visible
      .map((row) => {
        const fwBadge = row.framework === 'react' ? 'badge-cyan' : 'badge-amber';
        const baseTier = getBadgeTier(row.baselineScore);

        return `
          <tr>
            <td style="font-family: var(--font-mono); color: var(--text-muted); font-weight: 700;">#${row.rank}</td>
            <td>
              <div class="ds-name-cell">
                <span class="ds-name">${escapeHtml(row.name)}</span>
                <span class="ds-pkg">${escapeHtml(row.packageName)}</span>
              </div>
            </td>
            <td><span class="badge ${fwBadge}">${escapeHtml(row.frameworkLabel)}</span></td>
            <td>
              <span class="badge ${baseTier.badgeClass}">
                ${row.baselineScore} (${escapeHtml(row.baselineGrade)})
              </span>
            </td>
            <td>
              ${renderAgentReadyBadgeSvg(row.compiledScore)}
            </td>
            <td>
              <div class="lift-bar">
                <div class="lift-track" aria-hidden="true">
                  <div class="lift-base" style="width: ${row.baselineScore}%;"></div>
                  <div class="lift-gain" style="left: ${row.baselineScore}%; width: ${row.delta}%;"></div>
                </div>
                <strong style="font-family: var(--font-mono); color: var(--emerald);">+${row.delta} pts</strong>
              </div>
            </td>
            <td style="font-family: var(--font-mono); font-size: 0.78rem; color: var(--text-secondary);">
              ${escapeHtml(row.topTrap)}
            </td>
          </tr>
        `;
      })
      .join('');
  };

  for (const tab of filterTabs) {
    tab.addEventListener('click', () => {
      const next = tab.getAttribute('data-lb-filter');
      if (next === 'all' || next === 'react' || next === 'web-components') {
        activeFilter = next;
        render();
      }
    });
  }

  render();
}

/* --------------------------------------------------------------------------
   8b. Interactive OSS Repo Leaderboard Submission & Free Badge Builder
   -------------------------------------------------------------------------- */

function buildLeaderboardIssueUrl({ name, repository, framework, score }) {
  const payload = {
    schemaVersion: '1.0.0',
    submissionType: 'oss-leaderboard',
    name,
    repository,
    framework,
    previewScore: score,
    badge: `Agent-Ready: ${score}/100`,
  };

  const title = `[Leaderboard Submission] ${name}`;
  const body = [
    '### OSS Design System Leaderboard Submission',
    '',
    `Submitting **${name}** (\`${framework}\`) for the public \`ds-linter\` Agent-Readiness Leaderboard.`,
    '',
    '```json',
    JSON.stringify(payload, null, 2),
    '```',
    '',
    '#### Local Verification Commands',
    '```bash',
    'npx ds-lint check --format json',
    'npx ds-lint badge --out agent-readiness-badge.svg',
    '```',
  ].join('\n');

  const params = new URLSearchParams({ title, body });
  return `https://github.com/schmalaa/ds-linter/issues/new?${params.toString()}`;
}

function initOssBadgeBuilder() {
  const nameInput = document.getElementById('oss-repo-name');
  const urlInput = document.getElementById('oss-repo-url');
  const frameworkSelect = document.getElementById('oss-repo-framework');
  const scoreInput = document.getElementById('oss-repo-score');
  const scoreValEl = document.getElementById('oss-repo-score-val');
  const tierPillEl = document.getElementById('oss-badge-tier-pill');
  const previewMetaEl = document.getElementById('oss-preview-repo-meta');
  const badgePreviewEl = document.getElementById('oss-badge-preview');
  const markdownCodeEl = document.getElementById('oss-markdown-code');
  const copyMarkdownBtn = document.getElementById('oss-copy-markdown');
  const cliCodeEl = document.getElementById('oss-cli-code');
  const copyCliBtn = document.getElementById('oss-copy-cli');
  const submitLink = document.getElementById('oss-github-submit');

  if (
    !(nameInput instanceof HTMLInputElement) ||
    !(urlInput instanceof HTMLInputElement) ||
    !(frameworkSelect instanceof HTMLSelectElement) ||
    !(scoreInput instanceof HTMLInputElement) ||
    !scoreValEl ||
    !tierPillEl ||
    !previewMetaEl ||
    !badgePreviewEl ||
    !markdownCodeEl ||
    !(copyMarkdownBtn instanceof HTMLButtonElement) ||
    !cliCodeEl ||
    !(copyCliBtn instanceof HTMLButtonElement) ||
    !(submitLink instanceof HTMLAnchorElement)
  ) {
    return;
  }

  const cliCommand = 'npx ds-lint badge --out agent-readiness-badge.svg';
  cliCodeEl.textContent = cliCommand;
  copyCliBtn.setAttribute('data-copy', cliCommand);

  const update = () => {
    const rawName = nameInput.value.trim();
    const rawUrl = urlInput.value.trim();
    const name = rawName.length > 0 ? rawName : 'My Design System';
    const repository = rawUrl.length > 0 ? rawUrl : 'https://github.com/owner/repo';
    const framework = frameworkSelect.value || 'React';
    const info = getBadgeTier(scoreInput.value);
    const grade = scoreToGrade(info.score);

    scoreValEl.textContent = `${info.score} / 100 (${grade})`;
    previewMetaEl.textContent = `${name} · ${framework}`;

    tierPillEl.innerHTML = `<span class="badge ${info.badgeClass}">Grade ${escapeHtml(grade)} · ${escapeHtml(info.label)} (${info.score}/100)</span>`;

    badgePreviewEl.innerHTML = `
      ${renderAgentReadyBadgeSvg(info.score, { preview: true })}
      <span class="oss-badge-stage-note">
        Semantic tier: <strong>${escapeHtml(info.label)}</strong> · Grade ${escapeHtml(grade)}
      </span>
    `;

    const markdownSnippet = `[![Agent-Ready: ${info.score}/100](./agent-readiness-badge.svg)](https://github.com/schmalaa/ds-linter#leaderboard)`;
    markdownCodeEl.textContent = markdownSnippet;
    copyMarkdownBtn.setAttribute('data-copy', markdownSnippet);

    submitLink.href = buildLeaderboardIssueUrl({
      name,
      repository,
      framework,
      score: info.score,
    });
  };

  nameInput.addEventListener('input', update);
  urlInput.addEventListener('input', update);
  frameworkSelect.addEventListener('change', update);
  scoreInput.addEventListener('input', update);

  update();
}

/* --------------------------------------------------------------------------
   9. Keyboard Navigation Support for All Horizontal Tablists
   -------------------------------------------------------------------------- */

function initTablistKeyboardNav() {
  const tablists = Array.from(document.querySelectorAll('[role="tablist"]'));
  for (const list of tablists) {
    list.addEventListener('keydown', (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (
        event.key !== 'ArrowRight' &&
        event.key !== 'ArrowLeft' &&
        event.key !== 'Home' &&
        event.key !== 'End'
      ) {
        return;
      }

      const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
      if (tabs.length === 0) return;

      const currentIndex = tabs.findIndex((t) => t === document.activeElement);
      if (currentIndex === -1) return;

      event.preventDefault();
      let nextIndex = currentIndex;
      if (event.key === 'ArrowRight') {
        nextIndex = (currentIndex + 1) % tabs.length;
      } else if (event.key === 'ArrowLeft') {
        nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
      } else if (event.key === 'Home') {
        nextIndex = 0;
      } else if (event.key === 'End') {
        nextIndex = tabs.length - 1;
      }

      const nextTab = tabs[nextIndex];
      if (nextTab instanceof HTMLElement) {
        nextTab.focus();
        nextTab.click();
      }
    });
  }
}

/* --------------------------------------------------------------------------
   Boot
   -------------------------------------------------------------------------- */

initCopyDelegation();
initMobileNav();
initHeroDemo();
initArchitectureExplorer();
initRulesExplorer();
initWorkflowTabs();
initScoringSimulator();
initLeaderboard();
initOssBadgeBuilder();
initTablistKeyboardNav();
