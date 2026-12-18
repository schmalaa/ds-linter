const SVG_NS = 'http://www.w3.org/2000/svg';

const state = {
  repos: [],
  plans: [],
  activeRepoId: null,
  runs: [],
  selectedRunId: null,
  badgeNonce: 0,
};

function $(id) {
  return document.getElementById(id);
}

function gradeClass(grade) {
  const normalized = String(grade || 'F').toLowerCase();
  return `grade-${normalized}`;
}

function barFillClass(score) {
  if (score >= 90) return 'fill-emerald';
  if (score >= 80) return 'fill-cyan';
  if (score >= 70) return 'fill-amber';
  return 'fill-rose';
}

function formatPlanLabel(plan) {
  if (plan === 'team') return 'Team · $99/mo';
  if (plan === 'enterprise') return 'Enterprise · $499+/mo';
  return 'Free · $0/mo';
}

function formatShortDate(iso) {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function createEl(tag, className, textContent) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (textContent !== undefined) el.textContent = textContent;
  return el;
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
  return el;
}

let toastTimer = null;

function showToast(message, isError = false) {
  const banner = $('toast-banner');
  if (!banner) return;
  banner.textContent = message;
  banner.classList.toggle('is-error', isError);
  banner.hidden = false;
  if (toastTimer) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(() => {
    banner.hidden = true;
  }, 4500);
}

async function apiJson(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed with HTTP ${response.status}`);
  }
  return payload;
}

function getActiveRepo() {
  return state.repos.find((repo) => repo.repoId === state.activeRepoId) || null;
}

function getSelectedRun() {
  if (state.runs.length === 0) return null;
  return (
    state.runs.find((run) => run.id === state.selectedRunId) || state.runs[state.runs.length - 1]
  );
}

function renderRepoSidebar() {
  const listEl = $('repo-list');
  const countEl = $('repo-count-chip');
  if (!listEl || !countEl) return;

  countEl.textContent = String(state.repos.length);
  listEl.replaceChildren();

  if (state.repos.length === 0) {
    listEl.append(createEl('div', 'empty-hint', 'No repositories connected yet.'));
    return;
  }

  for (const repo of state.repos) {
    const button = createEl(
      'button',
      `repo-item${repo.repoId === state.activeRepoId ? ' is-active' : ''}`,
    );
    button.type = 'button';

    const topRow = createEl('div', 'repo-item-top');
    topRow.append(createEl('span', 'repo-item-name', repo.repoName));

    const latest = repo.latestRun;
    if (latest) {
      const score = latest.complianceScore ?? latest.healthScore;
      const grade = latest.complianceGrade ?? latest.healthGrade;
      const pill = createEl(
        'span',
        `score-pill ${gradeClass(grade)}`,
        `${Math.round(score)}/100 ${grade}`,
      );
      topRow.append(pill);
    }

    const bottomRow = createEl('div', 'repo-item-bottom');
    bottomRow.append(createEl('span', '', `${repo.framework} · ${repo.runCount} runs`));
    bottomRow.append(createEl('span', '', repo.plan.toUpperCase()));

    button.append(topRow, bottomRow);
    button.addEventListener('click', () => {
      if (repo.repoId !== state.activeRepoId) {
        selectRepo(repo.repoId);
      }
    });

    listEl.append(button);
  }
}

function renderHeaderAndKpis() {
  const repo = getActiveRepo();
  const latest = state.runs.length > 0 ? state.runs[state.runs.length - 1] : null;

  const repoNameEl = $('active-repo-name');
  const frameworkEl = $('active-repo-framework');
  const planChipEl = $('active-repo-plan');
  const metaEl = $('active-repo-meta');

  if (!repo) {
    if (repoNameEl) repoNameEl.textContent = 'No Repository Selected';
    return;
  }

  if (repoNameEl) repoNameEl.textContent = repo.repoName;
  if (frameworkEl) frameworkEl.textContent = repo.framework;
  if (planChipEl) {
    planChipEl.textContent = formatPlanLabel(repo.plan);
    planChipEl.className = `plan-chip plan-${repo.plan}`;
  }
  if (metaEl && latest) {
    const prText = latest.prNumber ? `PR #${latest.prNumber}` : latest.branch;
    const shaText = latest.commitSha ? ` · commit ${latest.commitSha.slice(0, 7)}` : '';
    metaEl.textContent = `Latest eval on ${prText} (${latest.branch}${shaText}) · ${state.runs.length} historical PR runs`;
  }

  const healthValEl = $('kpi-health-score');
  const healthGradeEl = $('kpi-health-grade');
  const healthSubEl = $('kpi-health-sub');
  const compValEl = $('kpi-compliance-score');
  const compGradeEl = $('kpi-compliance-grade');
  const compSubEl = $('kpi-compliance-sub');
  const deltaEl = $('kpi-trend-delta');
  const deltaSubEl = $('kpi-trend-sub');
  const planNameEl = $('kpi-plan-name');
  const planSubEl = $('kpi-plan-sub');

  if (latest) {
    if (healthValEl) healthValEl.textContent = `${Math.round(latest.healthScore)}/100`;
    if (healthGradeEl) {
      healthGradeEl.textContent = latest.healthGrade;
      healthGradeEl.className = `grade-pill ${gradeClass(latest.healthGrade)}`;
    }
    if (healthSubEl) {
      healthSubEl.textContent = `${latest.driftErrors} drift error(s), ${latest.driftWarnings} warning(s)`;
    }

    const hasCompliance = typeof latest.complianceScore === 'number';
    if (compValEl) {
      compValEl.textContent = hasCompliance ? `${Math.round(latest.complianceScore)}/100` : 'N/A';
    }
    if (compGradeEl) {
      const grade = latest.complianceGrade || '—';
      compGradeEl.textContent = grade;
      compGradeEl.className = `grade-pill ${hasCompliance ? gradeClass(grade) : ''}`;
    }
    if (compSubEl) {
      compSubEl.textContent =
        typeof latest.passRate === 'number'
          ? `${latest.passRate}% pass rate across ${latest.models.length} models`
          : 'Static drift only (no model evals)';
    }
  }

  if (deltaEl) {
    const delta = repo.trendDelta || 0;
    const prefix = delta > 0 ? '+' : '';
    deltaEl.textContent = `${prefix}${delta} pts`;
    deltaEl.className = `kpi-value ${delta > 0 ? 'delta-pos' : delta < 0 ? 'delta-neg' : ''}`;
  }
  if (deltaSubEl) {
    deltaSubEl.textContent =
      state.runs.length >= 2
        ? 'Latest PR vs. previous PR compliance score'
        : 'Record another PR run to compute delta';
  }

  if (planNameEl) planNameEl.textContent = formatPlanLabel(repo.plan);
  if (planSubEl) {
    planSubEl.textContent =
      repo.plan === 'free'
        ? 'Upgrade to Team ($99/mo) for automated PR gates'
        : 'Automated PR evals & historical trendlines active';
  }
}

function renderTrendlineChart() {
  const svg = $('trendline-svg');
  const tooltip = $('chart-tooltip');
  const wrap = $('trendline-chart-wrap');
  if (!svg || !tooltip || !wrap) return;

  svg.replaceChildren();
  tooltip.hidden = true;

  const runs = state.runs;
  const width = 860;
  const height = 270;
  const padLeft = 46;
  const padRight = 26;
  const padTop = 22;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  if (runs.length === 0) {
    const emptyText = createSvgEl('text', {
      x: width / 2,
      y: height / 2,
      fill: '#64748b',
      'text-anchor': 'middle',
      'font-size': 14,
    });
    emptyText.textContent = 'No PR evaluation runs recorded yet.';
    svg.append(emptyText);
    return;
  }

  const defs = createSvgEl('defs');
  const areaGrad = createSvgEl('linearGradient', {
    id: 'compliance-area-grad',
    x1: '0',
    y1: '0',
    x2: '0',
    y2: '1',
  });
  areaGrad.append(
    createSvgEl('stop', { offset: '0%', 'stop-color': '#10b981', 'stop-opacity': '0.32' }),
    createSvgEl('stop', { offset: '100%', 'stop-color': '#10b981', 'stop-opacity': '0.01' }),
  );
  defs.append(areaGrad);
  svg.append(defs);

  const yFor = (score) => padTop + plotH * (1 - Math.max(0, Math.min(100, score)) / 100);
  const xFor = (index) =>
    runs.length === 1 ? padLeft + plotW / 2 : padLeft + (plotW * index) / (runs.length - 1);

  // Horizontal gridlines
  for (const tick of [0, 25, 50, 75, 100]) {
    const y = yFor(tick);
    svg.append(
      createSvgEl('line', {
        x1: padLeft,
        y1: y,
        x2: width - padRight,
        y2: y,
        stroke: '#1e2636',
        'stroke-width': 1,
      }),
    );
    const label = createSvgEl('text', {
      x: padLeft - 10,
      y: y + 4,
      fill: '#64748b',
      'text-anchor': 'end',
      'font-size': 11,
      'font-family': 'JetBrains Mono, monospace',
    });
    label.textContent = String(tick);
    svg.append(label);
  }

  // Pass threshold line (90)
  const thresholdY = yFor(90);
  svg.append(
    createSvgEl('line', {
      x1: padLeft,
      y1: thresholdY,
      x2: width - padRight,
      y2: thresholdY,
      stroke: 'rgba(16, 185, 129, 0.35)',
      'stroke-dasharray': '5 5',
      'stroke-width': 1,
    }),
  );
  const thresholdLabel = createSvgEl('text', {
    x: width - padRight - 4,
    y: thresholdY - 6,
    fill: '#10b981',
    'text-anchor': 'end',
    'font-size': 10,
    'font-family': 'JetBrains Mono, monospace',
  });
  thresholdLabel.textContent = 'Target ≥90';
  svg.append(thresholdLabel);

  // Build points
  const healthPoints = runs.map((run, idx) => ({
    x: xFor(idx),
    y: yFor(run.healthScore),
    run,
  }));
  const compliancePoints = runs.map((run, idx) => ({
    x: xFor(idx),
    y: yFor(run.complianceScore ?? run.healthScore),
    score: run.complianceScore ?? run.healthScore,
    run,
  }));

  // Compliance area polygon
  if (compliancePoints.length > 1) {
    const first = compliancePoints[0];
    const last = compliancePoints[compliancePoints.length - 1];
    const areaPath = [
      `M ${first.x} ${yFor(0)}`,
      ...compliancePoints.map((pt) => `L ${pt.x} ${pt.y}`),
      `L ${last.x} ${yFor(0)}`,
      'Z',
    ].join(' ');
    svg.append(createSvgEl('path', { d: areaPath, fill: 'url(#compliance-area-grad)' }));
  }

  // Context Health line (cyan dashed)
  if (healthPoints.length > 1) {
    const healthD = healthPoints
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
      .join(' ');
    svg.append(
      createSvgEl('path', {
        d: healthD,
        fill: 'none',
        stroke: '#38bdf8',
        'stroke-width': 2,
        'stroke-dasharray': '6 4',
      }),
    );
  }

  // Behavioral Compliance line (emerald solid)
  if (compliancePoints.length > 1) {
    const compD = compliancePoints
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
      .join(' ');
    svg.append(
      createSvgEl('path', {
        d: compD,
        fill: 'none',
        stroke: '#10b981',
        'stroke-width': 3,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
  }

  // Data points, X labels, and hover targets
  const selectedRun = getSelectedRun();
  runs.forEach((run, idx) => {
    const hPt = healthPoints[idx];
    const cPt = compliancePoints[idx];
    const prevScore = idx > 0 ? compliancePoints[idx - 1].score : cPt.score;
    const isRegression = idx > 0 && cPt.score < prevScore - 1;
    const isSelected = selectedRun && selectedRun.id === run.id;

    // Health dot
    svg.append(
      createSvgEl('circle', {
        cx: hPt.x,
        cy: hPt.y,
        r: isSelected ? 4.5 : 3.5,
        fill: '#0b0f17',
        stroke: '#38bdf8',
        'stroke-width': 2,
      }),
    );

    // Compliance dot (rose halo if regression)
    if (isRegression) {
      svg.append(
        createSvgEl('circle', {
          cx: cPt.x,
          cy: cPt.y,
          r: 10,
          fill: 'rgba(244, 63, 94, 0.18)',
          stroke: '#f43f5e',
          'stroke-width': 1.5,
        }),
      );
    }

    svg.append(
      createSvgEl('circle', {
        cx: cPt.x,
        cy: cPt.y,
        r: isSelected ? 6 : 5,
        fill: isRegression ? '#f43f5e' : '#10b981',
        stroke: '#090b10',
        'stroke-width': 2,
      }),
    );

    // X-axis label
    const xLabel = createSvgEl('text', {
      x: cPt.x,
      y: height - 14,
      fill: isSelected ? '#f1f5f9' : '#94a3b8',
      'font-weight': isSelected ? 700 : 400,
      'text-anchor': 'middle',
      'font-size': 11,
      'font-family': 'JetBrains Mono, monospace',
    });
    xLabel.textContent = run.prNumber ? `PR #${run.prNumber}` : formatShortDate(run.recordedAt);
    svg.append(xLabel);

    // Interactive invisible hit target
    const hit = createSvgEl('circle', {
      cx: cPt.x,
      cy: cPt.y,
      r: 16,
      fill: 'transparent',
      class: 'chart-point-hit',
    });

    const showPointTooltip = () => {
      tooltip.replaceChildren();
      const titleText = run.prNumber ? `PR #${run.prNumber} · ${run.branch}` : run.branch;
      tooltip.append(createEl('div', 'tooltip-title', titleText));

      const addRow = (label, value) => {
        const row = createEl('div', 'tooltip-row');
        row.append(createEl('span', '', label), createEl('strong', '', value));
        tooltip.append(row);
      };

      addRow(
        'Compliance',
        `${Math.round(cPt.score)}/100 (${run.complianceGrade || run.healthGrade})`,
      );
      addRow('Context Health', `${Math.round(run.healthScore)}/100 (${run.healthGrade})`);
      if (idx > 0) {
        const diff = Math.round((cPt.score - prevScore) * 100) / 100;
        addRow('Delta', `${diff > 0 ? '+' : ''}${diff} pts`);
      }
      addRow('Drift Errors', String(run.driftErrors));

      tooltip.hidden = false;
      const pctX = (cPt.x / width) * 100;
      const leftPos = Math.min(72, Math.max(4, pctX - 10));
      tooltip.style.left = `${leftPos}%`;
      tooltip.style.top = '14px';
    };

    hit.addEventListener('mouseenter', showPointTooltip);
    hit.addEventListener('mouseleave', () => {
      tooltip.hidden = true;
    });
    hit.addEventListener('click', () => {
      state.selectedRunId = run.id;
      renderSelectedRunDetails();
      renderTrendlineChart();
      renderRunsTable();
    });

    svg.append(hit);
  });
}

function renderModelBreakdown() {
  const container = $('model-bars');
  const chip = $('selected-run-chip');
  const caption = $('models-run-caption');
  if (!container) return;

  container.replaceChildren();
  const run = getSelectedRun();
  if (!run) {
    container.append(createEl('div', 'empty-hint', 'No PR run selected.'));
    return;
  }

  if (chip) {
    chip.textContent = run.prNumber ? `PR #${run.prNumber}` : run.branch;
  }
  if (caption) {
    caption.textContent = `Per-model scores for ${run.branch} (${formatShortDate(run.recordedAt)}).`;
  }

  if (!run.models || run.models.length === 0) {
    container.append(
      createEl('div', 'empty-hint', 'No multi-model behavioral scores recorded for this run.'),
    );
    return;
  }

  for (const model of run.models) {
    const row = createEl('div', 'model-row');

    const head = createEl('div', 'model-row-header');
    const identity = createEl('div', 'model-identity');
    identity.append(
      createEl('span', 'provider-tag', model.provider),
      createEl('span', 'model-name', model.model),
    );

    const metrics = createEl('div', 'model-metrics');
    metrics.append(
      createEl('span', 'model-pass-rate', `${Math.round(model.passRate)}% pass`),
      createEl(
        'span',
        `score-pill ${gradeClass(model.grade)}`,
        `${Math.round(model.score)}/100 ${model.grade}`,
      ),
    );
    head.append(identity, metrics);

    const track = createEl('div', 'progress-track');
    const fill = createEl('div', `progress-fill ${barFillClass(model.score)}`);
    fill.style.width = `${Math.max(4, Math.min(100, model.score))}%`;
    track.append(fill);

    row.append(head, track);
    container.append(row);
  }
}

function renderBadgeAndSnippets() {
  const repo = getActiveRepo();
  const img = $('badge-preview-img');
  const mdCode = $('badge-md-code');
  const ciCode = $('ci-upload-code');
  if (!repo || !img || !mdCode || !ciCode) return;

  const encodedId = encodeURIComponent(repo.repoId);
  const origin = window.location.origin;
  const badgePath = `/api/badge/${encodedId}.svg`;

  img.src = `${badgePath}?t=${state.badgeNonce}`;
  img.alt = `Agent-Readiness badge for ${repo.repoName}`;

  mdCode.textContent = `[![Agent-Readiness](${origin}${badgePath})](${origin}/)`;
  ciCode.textContent = [
    'npx ds-lint eval \\',
    '  --report-out .ds-lint/eval-report.json \\',
    `  --upload-url ${origin}/api/runs`,
  ].join('\n');
}

function renderRunsTable() {
  const tbody = $('runs-table-body');
  if (!tbody) return;
  tbody.replaceChildren();

  if (state.runs.length === 0) {
    const tr = createEl('tr');
    const td = createEl('td', 'empty-hint', 'No PR evaluation runs recorded yet.');
    td.colSpan = 7;
    tr.append(td);
    tbody.append(tr);
    return;
  }

  const selectedRun = getSelectedRun();
  const reversed = [...state.runs].reverse();

  for (const run of reversed) {
    const tr = createEl('tr', selectedRun && selectedRun.id === run.id ? 'is-selected' : '');

    // PR / Branch
    const prTd = createEl('td');
    const prCell = createEl('div', 'pr-cell');
    if (run.prNumber) {
      prCell.append(createEl('span', 'pr-tag', `#${run.prNumber}`));
    }
    prCell.append(createEl('span', 'branch-name', run.branch));
    prTd.append(prCell);

    // Commit
    const commitTd = createEl('td');
    commitTd.append(createEl('code', '', run.commitSha ? run.commitSha.slice(0, 7) : '—'));

    // Health
    const healthTd = createEl('td');
    healthTd.append(
      createEl(
        'span',
        `score-pill ${gradeClass(run.healthGrade)}`,
        `${Math.round(run.healthScore)} ${run.healthGrade}`,
      ),
    );

    // Compliance
    const compTd = createEl('td');
    if (typeof run.complianceScore === 'number') {
      const grade = run.complianceGrade || run.healthGrade;
      compTd.append(
        createEl(
          'span',
          `score-pill ${gradeClass(grade)}`,
          `${Math.round(run.complianceScore)} ${grade}`,
        ),
      );
    } else {
      compTd.textContent = '—';
    }

    // Drift
    const driftTd = createEl('td', '', `${run.driftErrors}E / ${run.driftWarnings}W`);

    // Components
    const compListTd = createEl('td');
    const chips = createEl('div', 'component-chips');
    for (const component of run.scopedComponents.slice(0, 3)) {
      chips.append(createEl('span', 'component-chip', component));
    }
    if (run.scopedComponents.length > 3) {
      chips.append(createEl('span', 'component-chip', `+${run.scopedComponents.length - 3}`));
    }
    compListTd.append(chips);

    // Recorded
    const dateTd = createEl('td', '', formatShortDate(run.recordedAt));

    tr.append(prTd, commitTd, healthTd, compTd, driftTd, compListTd, dateTd);
    tr.addEventListener('click', () => {
      state.selectedRunId = run.id;
      renderSelectedRunDetails();
      renderTrendlineChart();
      renderRunsTable();
    });
    tbody.append(tr);
  }
}

function renderHallucinationsAndDiff() {
  const feedEl = $('hallucinations-feed');
  const countEl = $('hallucination-count-chip');
  const diffViewer = $('patch-diff-viewer');
  const diffSummary = $('patch-diff-summary');
  if (!feedEl || !countEl || !diffViewer) return;

  feedEl.replaceChildren();
  diffViewer.replaceChildren();

  const run = getSelectedRun();
  if (!run) {
    countEl.textContent = '0';
    feedEl.append(createEl('div', 'empty-hint', 'Select a PR run to inspect diagnostics.'));
    diffViewer.append(createEl('div', 'empty-hint', 'No diff selected.'));
    return;
  }

  const hallucinations = run.topHallucinations || [];
  countEl.textContent = String(hallucinations.length);

  if (hallucinations.length === 0) {
    feedEl.append(
      createEl(
        'div',
        'empty-hint',
        'Zero behavioral hallucinations detected across all evaluated models for this PR.',
      ),
    );
  } else {
    for (const item of hallucinations) {
      const card = createEl('div', 'hallucination-card');

      const head = createEl('div', 'hallucination-head');
      head.append(
        createEl('span', 'rule-badge', item.ruleId),
        createEl(
          'span',
          'occ-badge',
          `${item.occurrences}/${item.totalTaskRuns} tasks · ${item.modelId}`,
        ),
      );

      card.append(head, createEl('div', 'hallucination-msg', item.sampleMessage));

      const metaParts = [];
      if (item.component) metaParts.push(`<${item.component}>`);
      if (item.actual) metaParts.push(`actual: ${item.actual}`);
      if (item.expected && item.expected.length > 0) {
        metaParts.push(`expected: ${item.expected.join(', ')}`);
      }
      if (metaParts.length > 0) {
        card.append(createEl('div', 'hallucination-meta', metaParts.join(' · ')));
      }
      if (item.suggestion) {
        card.append(createEl('div', 'hallucination-suggestion', `Fix: ${item.suggestion}`));
      }

      feedEl.append(card);
    }
  }

  if (run.suggestedPatchDiff) {
    if (diffSummary) {
      diffSummary.textContent = `Suggested AGENTS.md patch for ${run.prNumber ? `PR #${run.prNumber}` : run.branch}`;
    }
    for (const line of run.suggestedPatchDiff.split('\n')) {
      let lineClass = 'diff-line';
      if (line.startsWith('+') && !line.startsWith('+++')) {
        lineClass += ' diff-line-add';
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        lineClass += ' diff-line-del';
      } else if (line.startsWith('@@')) {
        lineClass += ' diff-line-hunk';
      }
      diffViewer.append(createEl('div', lineClass, line));
    }
  } else {
    if (diffSummary) {
      diffSummary.textContent = 'No AGENTS.md changes needed for this PR run';
    }
    diffViewer.append(
      createEl('div', 'empty-hint', 'Context files are already aligned with component contracts.'),
    );
  }
}

function renderSelectedRunDetails() {
  renderModelBreakdown();
  renderHallucinationsAndDiff();
}

function renderBillingPlans() {
  const grid = $('plans-grid');
  if (!grid) return;
  grid.replaceChildren();

  const repo = getActiveRepo();
  const currentPlan = repo ? repo.plan : 'free';

  for (const plan of state.plans) {
    const isCurrent = plan.id === currentPlan;
    const card = createEl(
      'article',
      `plan-card${plan.highlighted ? ' is-highlighted' : ''}${isCurrent ? ' is-current' : ''}`,
    );

    const head = createEl('div', 'plan-card-head');
    head.append(createEl('h3', '', plan.name));
    if (isCurrent) {
      head.append(createEl('span', 'score-pill grade-a', 'Current Plan'));
    }

    const price = createEl('div', 'plan-price', plan.priceDisplay);
    const desc = createEl('p', 'plan-desc', plan.description);

    const ul = createEl('ul', 'plan-features');
    for (const feat of plan.features) {
      ul.append(createEl('li', '', feat));
    }

    card.append(head, price, desc, ul);

    if (plan.id === 'team' || plan.id === 'enterprise') {
      const btn = createEl(
        'button',
        `btn ${plan.highlighted ? 'btn-primary' : 'btn-ghost'} btn-block`,
        isCurrent ? `Active on ${repo ? repo.repoName : 'repo'}` : `Upgrade to ${plan.name}`,
      );
      btn.type = 'button';
      btn.disabled = isCurrent || !repo;
      btn.addEventListener('click', () => handlePlanCheckout(plan.id));
      card.append(btn);
    } else {
      const note = createEl(
        'button',
        'btn btn-ghost btn-block',
        isCurrent ? 'Included Free Tier' : 'Open-Core CLI Always Free',
      );
      note.type = 'button';
      note.disabled = true;
      card.append(note);
    }

    grid.append(card);
  }
}

async function handlePlanCheckout(planId) {
  const repo = getActiveRepo();
  if (!repo) return;

  const resultBox = $('checkout-result-box');
  try {
    const data = await apiJson('/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify({
        repoId: repo.repoId,
        plan: planId,
        successUrl: `${window.location.origin}/?billing=success`,
        cancelUrl: `${window.location.origin}/?billing=cancelled`,
      }),
    });

    if (resultBox) {
      resultBox.replaceChildren();
      resultBox.append(
        createEl(
          'div',
          '',
          `Checkout session created (${data.mode}) · Session ID: ${data.sessionId}${data.planUpdated ? ` · Repository "${repo.repoId}" upgraded to ${planId.toUpperCase()}!` : ''}`,
        ),
      );
      const link = createEl('a', '', data.checkoutUrl);
      link.href = data.checkoutUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      resultBox.append(link);
      resultBox.hidden = false;
    }

    showToast(`Plan checkout (${data.mode}) succeeded for ${repo.repoName}.`);
    await refreshReposAndActiveRuns();
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Checkout failed.', true);
  }
}

async function handleSimulatePrRun() {
  const repo = getActiveRepo();
  if (!repo) return;

  const btn = $('simulate-run-btn');
  const modeSelect = $('simulate-mode');
  const mode = modeSelect ? modeSelect.value : 'healthy';

  const latest = state.runs.length > 0 ? state.runs[state.runs.length - 1] : null;
  const nextPr = (latest?.prNumber ?? 140) + 1;
  const fakeSha = Math.random().toString(16).slice(2, 9);
  const isWebComponents = repo.framework === 'web-components';
  const mainComp = isWebComponents ? 'acme-button' : 'Button';
  const secondComp = isWebComponents ? 'acme-modal' : 'Dialog';

  const payload =
    mode === 'regression'
      ? {
          repoId: repo.repoId,
          repoName: repo.repoName,
          framework: repo.framework,
          branch: `feat/pr-${nextPr}-prop-rename`,
          commitSha: fakeSha,
          prNumber: nextPr,
          healthScore: 80,
          driftErrors: 2,
          driftWarnings: 1,
          complianceScore: 76,
          passRate: 60,
          scopedComponents: [mainComp],
          models: [
            {
              modelId: 'anthropic/claude-sonnet-4',
              provider: 'anthropic',
              model: 'claude-sonnet-4',
              score: 74,
              grade: 'C',
              passRate: 60,
            },
            {
              modelId: 'google/gemini-2.5-pro',
              provider: 'google',
              model: 'gemini-2.5-pro',
              score: 76,
              grade: 'C',
              passRate: 60,
            },
            {
              modelId: 'openai/gpt-4.1',
              provider: 'openai',
              model: 'gpt-4.1',
              score: 78,
              grade: 'C',
              passRate: 60,
            },
          ],
          topHallucinations: [
            {
              ruleId: 'behavioral/hallucinated-prop',
              modelId: 'anthropic/claude-sonnet-4',
              component: mainComp,
              symbol: 'size',
              actual: 'size="lg"',
              expected: ['scale="s"', 'scale="m"', 'scale="l"'],
              suggestion: `Document renamed prop "scale" on <${mainComp}> in AGENTS.md.`,
              occurrences: 3,
              totalTaskRuns: 5,
              sampleMessage: `Simulated regression: "size" is not a valid prop on <${mainComp}>.`,
            },
          ],
          suggestedPatchDiff: [
            '--- a/AGENTS.md',
            '+++ b/AGENTS.md',
            '@@ -14,4 +14,5 @@',
            ` ### \`<${mainComp}>\``,
            '-- `size`: `"sm" | "md" | "lg"`',
            '+- `scale`: `"s" | "m" | "l"` (do NOT pass `size="lg"`)',
            '+- Guardrail: Use `scale="l"` for large buttons.',
          ].join('\n'),
        }
      : {
          repoId: repo.repoId,
          repoName: repo.repoName,
          framework: repo.framework,
          branch: `feat/pr-${nextPr}-agents-sync`,
          commitSha: fakeSha,
          prNumber: nextPr,
          healthScore: 99,
          driftErrors: 0,
          driftWarnings: 0,
          complianceScore: 98,
          passRate: 100,
          scopedComponents: [mainComp, secondComp],
          models: [
            {
              modelId: 'anthropic/claude-sonnet-4',
              provider: 'anthropic',
              model: 'claude-sonnet-4',
              score: 99,
              grade: 'A',
              passRate: 100,
            },
            {
              modelId: 'google/gemini-2.5-pro',
              provider: 'google',
              model: 'gemini-2.5-pro',
              score: 97,
              grade: 'A',
              passRate: 100,
            },
            {
              modelId: 'openai/gpt-4.1',
              provider: 'openai',
              model: 'gpt-4.1',
              score: 98,
              grade: 'A',
              passRate: 100,
            },
          ],
          topHallucinations: [],
        };

  if (btn) btn.disabled = true;
  try {
    const result = await apiJson('/api/runs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    state.selectedRunId = result.run.id;
    state.badgeNonce += 1;
    showToast(
      `Recorded PR #${nextPr} (${mode === 'regression' ? 'Regression' : 'Healthy'}) for ${repo.repoName}.`,
    );
    await refreshReposAndActiveRuns();
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Failed to post simulated run.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function selectRepo(repoId) {
  state.activeRepoId = repoId;
  state.selectedRunId = null;
  const data = await apiJson(`/api/repos/${encodeURIComponent(repoId)}/runs`);
  state.runs = data.runs || [];
  if (state.runs.length > 0) {
    state.selectedRunId = state.runs[state.runs.length - 1].id;
  }
  renderAll();
}

function renderAll() {
  renderRepoSidebar();
  renderHeaderAndKpis();
  renderTrendlineChart();
  renderSelectedRunDetails();
  renderBadgeAndSnippets();
  renderRunsTable();
  renderBillingPlans();
}

async function refreshReposAndActiveRuns() {
  const reposData = await apiJson('/api/repos');
  state.repos = reposData.repos || [];

  if (!state.activeRepoId && state.repos.length > 0) {
    state.activeRepoId = state.repos[0].repoId;
  }

  if (state.activeRepoId) {
    const runsData = await apiJson(`/api/repos/${encodeURIComponent(state.activeRepoId)}/runs`);
    state.runs = runsData.runs || [];
    if (!state.selectedRunId && state.runs.length > 0) {
      state.selectedRunId = state.runs[state.runs.length - 1].id;
    }
  } else {
    state.runs = [];
  }

  renderAll();
}

function bindStaticListeners() {
  const simulateBtn = $('simulate-run-btn');
  if (simulateBtn) {
    simulateBtn.addEventListener('click', handleSimulatePrRun);
  }

  const refreshBtn = $('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      state.badgeNonce += 1;
      refreshReposAndActiveRuns()
        .then(() => showToast('Dashboard refreshed from API.'))
        .catch((err) => showToast(err.message, true));
    });
  }

  const toggleDiffBtn = $('toggle-diff-btn');
  const diffDetails = $('patch-diff-details');
  if (toggleDiffBtn && diffDetails) {
    const syncLabel = () => {
      toggleDiffBtn.textContent = diffDetails.open ? 'Collapse' : 'Expand';
    };
    syncLabel();
    toggleDiffBtn.addEventListener('click', () => {
      diffDetails.open = !diffDetails.open;
      syncLabel();
    });
    diffDetails.addEventListener('toggle', syncLabel);
  }

  for (const copyBtn of document.querySelectorAll('.btn-copy[data-copy-target]')) {
    copyBtn.addEventListener('click', async () => {
      const targetId = copyBtn.getAttribute('data-copy-target');
      const targetEl = targetId ? $(targetId) : null;
      if (!targetEl) return;
      try {
        await navigator.clipboard.writeText(targetEl.textContent || '');
        const original = copyBtn.textContent;
        copyBtn.textContent = 'Copied!';
        setTimeout(() => {
          copyBtn.textContent = original;
        }, 1600);
      } catch {
        showToast('Clipboard copy unavailable in this browser context.', true);
      }
    });
  }
}

async function initDashboard() {
  bindStaticListeners();

  const statusPill = $('api-status-pill');
  const statusText = $('api-status-text');

  try {
    const [health, plansData] = await Promise.all([
      apiJson('/api/health'),
      apiJson('/api/billing/plans'),
    ]);
    state.plans = plansData.plans || [];

    if (statusPill && statusText) {
      statusPill.classList.add('is-online');
      statusText.textContent = `API Online · v${health.version}`;
    }

    await refreshReposAndActiveRuns();
  } catch (error) {
    if (statusPill && statusText) {
      statusPill.classList.add('is-offline');
      statusText.textContent = 'API Offline';
    }
    showToast(error instanceof Error ? error.message : 'Failed to load dashboard data.', true);
  }
}

initDashboard();
