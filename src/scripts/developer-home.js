// The developer home: the first request runs by itself, and its answer is shown as JSON and as the card it can become.
import './api-reference.js';
import { cardIn } from './ai-card.js';

const first = document.querySelector('[data-first]'), box = first.querySelector('[data-drawn]'), card = cardIn(box);
card.wait();
box.parentElement.hidden = false;
first.addEventListener('answer', event => {
  if (event.detail?.products?.length) card.draw('leaderboard', event.detail);
  else box.parentElement.hidden = true;
});
first.querySelector('[data-run]').click();
