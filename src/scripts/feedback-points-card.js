import { accountSession } from './account-session.js';
import { emptyState } from './empty-state.js';
import { COMMUNITY_STATUSES, communityProgress, communityWeek } from '../lib/reputation.mjs';
import { boostProgress } from '../lib/feedback-score.mjs';
import { showLevelUp } from './level-up.js';

const page = document.querySelector('[data-feedback-points]');
const header = document.querySelector('[data-site-header]');

if (page && header) {
  const find = selector => page.querySelector(selector);
  const balance = find('[data-points-balance]');
  const status = find('[data-points-status]');
  const metrics = find('[data-points-metrics]');
  const signIn = find('[data-points-signin]');
  const track = find('.points-track');
  const fill = find('[data-points-fill]');
  const format = new Intl.NumberFormat();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const reputation = page.dataset.reputation === 'enabled';
  const activity = find('[data-reputation-activity]');
  const activityState = find('[data-reputation-activity-state]');
  let balanceData;
  let counterFrame;
  const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

  const achievements = [...page.querySelectorAll('[data-achievement]')];
  const achievementResult = find('[data-achievement-result]');
  const board = find('[data-reputation-board]');
  const period = find('[data-reputation-period]');
  const boardState = find('[data-reputation-board-state]');
  let boardRequest = 0;
  const activityEmpty = find('[data-reputation-activity-empty]');
  const boardEmpty = find('[data-reputation-board-empty]');
  const tierPicker = find('.reputation-tier-picker');
  const tierOptions = [...page.querySelectorAll('[data-tier-option]')];
  const tierPreviews = [...page.querySelectorAll('[data-tier-preview]')];
  const milestones = [...page.querySelectorAll('[data-reputation-milestone]')];
  const tierAnnouncement = find('[data-tier-announcement]');
  let selectedManually = false;
  let seenActivity = null;
  let seenStatus = null;
  let seenUnlocked = null;
  let shownTotal = 0;
  const goalLine = find('[data-next-goal]');
  const firstGoal = COMMUNITY_STATUSES[1];

  function goalText(total) {
    const { current, next } = communityProgress(total);
    return next ? `${format.format(Math.max(0, next.minimum - total))} points to ${next.name}` : `${current.name} reached`;
  }

  function paintQuest(total) {
    const { current, next } = communityProgress(Number(total) || 0);
    const index = Math.max(0, COMMUNITY_STATUSES.indexOf(current));
    const path = find('[data-quest-path]');
    path?.style.setProperty('--quest-step', String(index));
    path?.querySelectorAll('[data-quest-node]').forEach((node, position) => {
      const locked = position > index;
      const wasLocked = node.hasAttribute('data-quest-locked');
      node.toggleAttribute('data-quest-locked', locked);
      node.toggleAttribute('data-quest-current', position === index);
      node.toggleAttribute('data-quest-next', Boolean(next) && position === index + 1);
      if (wasLocked && !locked && seenStatus !== null) node.classList.add('is-unlocking');
    });
    milestones.forEach((milestone, position) => {
      const locked = position > index;
      const wasLocked = milestone.hasAttribute('data-tier-locked');
      milestone.toggleAttribute('data-tier-locked', locked);
      if (wasLocked && !locked && seenStatus !== null) milestone.classList.add('is-unlocking');
    });
  }

  function noteStatus(total) {
    const index = Math.max(0, COMMUNITY_STATUSES.indexOf(communityProgress(total).current));
    if (seenStatus !== null && index > seenStatus) {
      const tier = COMMUNITY_STATUSES[index];
      showLevelUp({ status: tier.name, emblem: tier.emblem }, { discovery: page.dataset.discovery === 'on' });
    }
    seenStatus = index;
  }

  function paintChallenge(data) {
    const done = Math.max(0, Math.min(3, Number(data?.challenge?.done) || 0));
    const count = find('[data-quest-count]');
    if (count) count.textContent = `${format.format(done)}/3 projects`;
    find('[data-quest-fill]')?.style.setProperty('--quest-fill', String(done / 3));
  }

  function paintClock() {
    const clock = find('[data-quest-countdown]');
    if (!clock) return;
    const left = Math.max(0, communityWeek().end - Date.now());
    const days = Math.floor(left / 86_400_000);
    const hours = Math.floor((left % 86_400_000) / 3_600_000);
    const minutes = Math.floor((left % 3_600_000) / 60_000);
    clock.textContent = days > 0 ? `${days}d ${hours}h left` : `${hours}h ${minutes}m left`;
  }

  function floatAward(anchor, amount) {
    if (!anchor || reduce.matches || !(amount > 0)) return;
    const host = anchor.closest('div') || anchor;
    const floater = document.createElement('span');
    floater.className = 'reputation-plus';
    floater.textContent = `+${format.format(amount)}`;
    floater.setAttribute('aria-hidden', 'true');
    host.append(floater);
    setTimeout(() => floater.remove(), 900);
  }

  function selectTier(index, announce = false) {
    tierPicker?.style.setProperty('--selected-tier', String(index));
    tierPreviews.forEach((preview, position) => { preview.hidden = position !== index; });
    tierOptions.forEach((option, position) => { option.setAttribute('aria-pressed', String(position === index)); });
    if (announce) tierAnnouncement.textContent = tierPreviews[index].textContent.trim().replace(/\s+/g, ' ');
  }

  tierOptions.forEach((option, index) => {
    option.addEventListener('keydown', event => {
      const last = tierOptions.length - 1;
      const target = { ArrowLeft: index ? index - 1 : last, ArrowRight: index === last ? 0 : index + 1, Home: 0, End: last }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      tierOptions[target].focus();
      tierOptions[target].click();
    });
    option.addEventListener('click', () => {
      selectedManually = true;
      selectTier(index, true);
    });
  });

  const badgeMarks = new Map([
    ...milestones.map(row => [row.dataset.reputationMilestone, row.querySelector('.reputation-mark')]),
    ...achievements.map(card => [card.querySelector('h3').textContent, card.querySelector('.reputation-mark')]),
    ...[...page.querySelectorAll('[data-reputation-award]')].map(row => [row.dataset.reputationAward, row.querySelector('.reputation-mark')]),
  ]);

  function feedIcon(name, fallback = 'Meaningful feedback') {
    const icon = document.createElement('span');
    icon.className = 'reputation-icon';
    const mark = badgeMarks.get(name) || badgeMarks.get(fallback);
    if (mark) icon.append(mark.cloneNode(true));
    return icon;
  }

  function feedDetail(title, detail) {
    const text = document.createElement('div');
    const description = document.createElement('small');
    description.textContent = detail;
    text.append(title, description);
    return text;
  }

  function feedAmount(value) {
    const amount = document.createElement('span');
    amount.className = 'reputation-feed-amount';
    amount.textContent = value;
    return amount;
  }

  function renderAchievements(data = {}) {
    for (const card of achievements) {
      const entry = data.achievements?.find(item => item.id === card.dataset.achievement);
      const button = card.querySelector('button');
      button.hidden = !entry?.unlocked;
      const equipped = data.label === card.dataset.achievement;
      button.textContent = equipped ? 'Remove label' : 'Equip label';
      button.setAttribute('aria-pressed', String(equipped));
      const target = Number(card.dataset.target);
      const count = Math.max(0, Math.min(target, Number(entry?.count) || 0));
      const unlocked = Boolean(entry?.unlocked);
      const known = seenUnlocked?.get(card.dataset.achievement);
      card.toggleAttribute('data-achievement-unlocked', unlocked);
      card.toggleAttribute('data-streak-live', card.dataset.achievement === 'streak' && Number(entry?.count) > 0);
      const lock = card.querySelector('[data-achievement-lock]');
      if (seenUnlocked && unlocked && !known) {
        card.classList.add('is-flipping');
        lock.hidden = reduce.matches;
        if (!reduce.matches) setTimeout(() => { lock.hidden = true; }, 700);
      } else lock.hidden = unlocked;
      card.style.setProperty('--achievement-progress', String(count / target));
      card.querySelector('[data-achievement-progress]').textContent = equipped ? 'Equipped'
        : unlocked ? 'Unlocked'
        : `${format.format(count)} / ${format.format(target)}`;
    }
    seenUnlocked = new Map(achievements.map(card => [card.dataset.achievement, card.hasAttribute('data-achievement-unlocked')]));
  }

  for (const card of achievements) {
    const button = card.querySelector('button');
    button.addEventListener('click', async () => {
      if (!balanceData) return;
      const label = balanceData.label === card.dataset.achievement ? '' : card.dataset.achievement;
      for (const item of achievements) item.querySelector('button').disabled = true;
      try {
        const result = await accountSession({ optional: true });
        if (result.state !== 'signed-in') throw Error('Sign in to equip a label.');
        const response = await fetch('/api/feedback-points', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${result.session.access_token}` },
          body: JSON.stringify({ action: 'equip-achievement', label }), signal: AbortSignal.timeout(10000),
        });
        if (!response.ok || !balanceData) throw Error('Your label could not be updated.');
        balanceData.label = label;
        renderAchievements(balanceData);
        achievementResult.textContent = label ? 'Achievement label equipped.' : 'Achievement label removed.';
      } catch (error) {
        achievementResult.textContent = error.message;
      } finally {
        for (const item of achievements) item.querySelector('button').disabled = false;
      }
    });
  }

  async function loadBoard() {
    const request = ++boardRequest;
    const prior = new Map([...board.children].map(row => [row.dataset.href, row.getBoundingClientRect().top]));
    boardEmpty.hidden = false;
    boardState.textContent = 'Loading contributors…';
    try {
      const response = await fetch(`/api/feedback-points?action=leaders&period=${encodeURIComponent(period.value)}`, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw Error();
      const { items } = await response.json();
      if (request !== boardRequest) return;
      boardState.textContent = items.length ? '' : 'No public contributors have earned points in this period yet.';
      boardEmpty.hidden = items.length > 0;
      board.replaceChildren(...items.map((item, index) => {
        const row = document.createElement('li');
        row.dataset.href = item.href;
        const link = document.createElement('a');
        link.textContent = item.name;
        link.href = item.href;
        const rank = document.createElement('span');
        rank.className = 'reputation-feed-rank';
        rank.textContent = String(index + 1);
        rank.setAttribute('aria-label', `Rank ${index + 1}`);
        const identity = feedDetail(link, `${item.status}${item.label ? ` · ${item.label}` : ''}`);
        identity.prepend(rank);
        row.append(feedIcon(item.status, 'Newcomer'), identity, feedAmount(`${format.format(item.points)} FP`));
        return row;
      }));
      if (!reduce.matches) {
        for (const row of board.children) {
          const before = prior.get(row.dataset.href);
          if (before == null) continue;
          const delta = before - row.getBoundingClientRect().top;
          if (Math.abs(delta) < 1) continue;
          row.animate([{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
        }
      }
    } catch {
      if (request === boardRequest) boardState.textContent = 'The contributor leaderboard is temporarily unavailable.';
    }
  }
  if (period) {
    period.addEventListener('change', loadBoard);
    loadBoard();
  }

  function renderReputation(total, rows) {
    const { current, next, progress } = communityProgress(total);
    find('[data-points-boost]').replaceChildren(feedIcon(current.name), current.name);
    const label = goalText(total);
    find('[data-points-progress-label]').textContent = label;
    if (goalLine) goalLine.textContent = label;
    track.setAttribute('aria-label', 'Progress to your next community status');
    track.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    fill.style.setProperty('--points-progress', String(progress));
    find('.points-meter')?.style.setProperty('--points-progress', String(progress));
    paintQuest(total);
    noteStatus(total);
    if (!selectedManually) selectTier(COMMUNITY_STATUSES.indexOf(current));
    milestones.forEach(milestone => {
      const active = milestone.dataset.reputationMilestone === current.name;
      milestone.toggleAttribute('data-tier-current', active);
      if (active) milestone.setAttribute('aria-current', 'step');
      else milestone.removeAttribute('aria-current');
    });
    activityEmpty.hidden = rows.length > 0;
    activityState.textContent = 'Your earned points will appear here.';
    const previousRows = seenActivity;
    const rowKey = row => `${row.type || 'points'}:${row.label}:${row.date}`;
    activity.replaceChildren(...rows.map(row => {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = row.label;
      const label = row.type === 'status' ? 'Status reached'
        : row.type === 'achievement' ? 'Achievement unlocked'
        : Number.isFinite(row.points) ? `+${format.format(row.points)}` : '';
      const fresh = previousRows && !previousRows.has(rowKey(row));
      if (fresh) item.classList.add('is-fresh');
      item.append(feedIcon(row.label), feedDetail(title, dates.format(row.date)), feedAmount(label));
      if (fresh && !reduce.matches && Number.isFinite(row.points)) {
        const floater = document.createElement('span');
        floater.className = 'reputation-plus';
        floater.textContent = `+${format.format(row.points)}`;
        floater.setAttribute('aria-hidden', 'true');
        item.append(floater);
      }
      return item;
    }));
    seenActivity = new Set(rows.map(rowKey));
    cancelAnimationFrame(counterFrame);
    const counter = find('[data-points-total]');
    const from = shownTotal;
    if (reduce.matches) {
      counter.textContent = format.format(total);
      shownTotal = total;
      return;
    }
    const start = performance.now();
    const advance = now => {
      const portion = Math.min(1, (now - start) / 700);
      counter.textContent = format.format(Math.round(from + (total - from) * portion));
      if (portion < 1) counterFrame = requestAnimationFrame(advance);
      else shownTotal = total;
    };
    counterFrame = requestAnimationFrame(advance);
  }

  function paint() {
    const signedIn = header.dataset.account === 'signed-in';
    balance.hidden = !signedIn;
    signIn.hidden = signedIn;
    if (!signedIn) {
      balanceData = undefined;
      cancelAnimationFrame(counterFrame);
      if (activity) {
        renderAchievements();
        achievementResult.textContent = '';
        activity.replaceChildren();
        activityEmpty.hidden = false;
        if (!selectedManually) selectTier(0);
        milestones.forEach(milestone => {
          milestone.removeAttribute('data-tier-current');
          milestone.removeAttribute('aria-current');
        });
        activityState.textContent = 'Sign in to see your recent Feedback Points.';
        seenActivity = null;
        seenStatus = null;
        seenUnlocked = null;
        shownTotal = 0;
        if (goalLine) goalLine.textContent = `${format.format(firstGoal.minimum)} points to ${firstGoal.name}`;
        paintQuest(0);
        paintChallenge();
      }
      return;
    }
    metrics.hidden = !balanceData;
    status.hidden = !!balanceData;
  }

  document.addEventListener('digivated:points', event => {
    const { total, week } = event.detail || {};
    if (!Number.isFinite(total) || !Number.isFinite(week)) {
      if (!balanceData) {
        status.replaceChildren(document.createTextNode('Points are temporarily unavailable. '));
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'button';
        retry.textContent = 'Try again';
        retry.addEventListener('click', () => location.reload());
        status.append(retry);
        const slot = find('[data-points-empty]');
        if (slot) {
          slot.hidden = false;
          slot.replaceChildren(emptyState({ kind: 'error', title: 'Points are temporarily unavailable', description: 'Your points are still safe. Try loading them again.', actions: [{ label: 'Try again', className: 'button', onClick: () => location.reload() }] }));
        }
      }
      return;
    }
    balanceData = event.detail;
    const progress = boostProgress(week);
    if (!reputation) find('[data-points-total]').textContent = format.format(total);
    find('[data-points-recent]').textContent = format.format(week);
    const slot = find('[data-points-empty]');
    if (slot) {
      slot.hidden = total !== 0;
      if (total === 0) slot.replaceChildren(emptyState({ kind: 'points', title: 'No points yet', description: 'Visit a project, try it, and leave specific feedback to earn your first point.', actions: [{ label: 'Find a project to review', href: '/discover?sort=needs', className: 'button' }] }));
    }
    if (reputation) {
      find('[data-reputation-projects]').textContent = format.format(event.detail.projects || 0);
      renderAchievements(event.detail);
      paintChallenge(event.detail);
      renderReputation(total, event.detail.activity || []);
      paint();
      return;
    }
    find('[data-points-boost]').textContent = '+' + format.format(progress.boosts);
    find('[data-points-progress-label]').textContent = `${progress.toNext} more ${progress.toNext === 1 ? 'point' : 'points'} to your next boost`;
    track.setAttribute('aria-valuenow', String(progress.into));
    fill.style.setProperty('--points-progress', String(progress.into / Number(track.getAttribute('aria-valuemax'))));
    paint();
  });
  new MutationObserver(paint).observe(header, { attributes: true, attributeFilter: ['data-account'] });
  paint();
  if (reputation) {
    paintClock();
    paintQuest(0);
    setInterval(paintClock, 30000);
    document.addEventListener('digivated:points-awarded', event => {
      const awarded = Number(event.detail?.points);
      const total = Number(event.detail?.total);
      if (!balanceData || !Number.isFinite(total)) return;
      balanceData.total = total;
      if (Number.isFinite(awarded)) balanceData.week = (Number(balanceData.week) || 0) + awarded;
      find('[data-points-recent]').textContent = format.format(balanceData.week);
      renderReputation(total, balanceData.activity || []);
      floatAward(find('[data-points-total]'), awarded);
    });
    const hero = find('.reputation-hero');
    const depth = find('.reputation-hero-depth');
    if (hero && depth && !reduce.matches) {
      hero.addEventListener('pointermove', event => {
        const box = hero.getBoundingClientRect();
        depth.style.setProperty('--hx', ((event.clientX - box.left) / box.width - 0.5).toFixed(3));
        depth.style.setProperty('--hy', ((event.clientY - box.top) / box.height - 0.5).toFixed(3));
      });
      const onScroll = () => {
        if (!hero.classList.contains('is-inview')) return;
        const shift = Math.max(-1, Math.min(1, hero.getBoundingClientRect().top / 420));
        depth.style.setProperty('--hs', shift.toFixed(3));
      };
      document.addEventListener('scroll', onScroll, { passive: true });
    }
    const reveal = page.querySelectorAll('.reputation-hero, .reputation-section, .quest-path, .quest-card, .points-balance');
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          entry.target.classList.toggle('is-inview', entry.isIntersecting);
          if (entry.isIntersecting) entry.target.classList.add('is-revealed');
        }
      }, { rootMargin: '48px' });
      reveal.forEach(node => observer.observe(node));
    } else reveal.forEach(node => node.classList.add('is-inview', 'is-revealed'));
  }

  const list = find('[data-points-demo-list]');
  const project = find('[data-points-demo-boosted]');
  const score = find('[data-points-demo-score]');
  const button = find('[data-points-demo-button]');
  const exampleStatus = find('[data-points-demo-status]');
  let boosted = false;

  if (button) button.hidden = false;
  button?.addEventListener('click', () => {
    const rows = [...list.children];
    for (const row of rows) row.getAnimations()?.forEach(animation => animation.cancel());
    const positions = new Map(rows.map(row => [row, row.getBoundingClientRect().top]));
    boosted = !boosted;
    if (boosted) list.prepend(project);
    else list.append(project);
    project.classList.toggle('is-boosted', boosted);
    score.textContent = boosted ? '10 upvotes + 2 boost' : '10 upvotes';
    button.textContent = boosted ? 'Reset example' : 'Show example boost';
    exampleStatus.textContent = boosted ? 'Project B moves to first place with a directory score of 12.' : 'Project A returns to first place.';
    if (reduce.matches) return;
    for (const row of rows) {
      const distance = positions.get(row) - row.getBoundingClientRect().top;
      row.animate([{ transform: `translateY(${distance}px)` }, { transform: 'translateY(0)' }], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  });
}
