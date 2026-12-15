const title = document.querySelector('#dg-home-title');
const motion = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');

if (title && Element.prototype.animate && 'IntersectionObserver' in window) {
  const phrases = [...title.querySelectorAll('.smoke-phrase')];
  let stop;
  const cooldownMs = 15000;
  let nextReplay = 0;

  function play(replay = false) {
    if (stop || motion.matches || document.hidden) return;
    const layers = [];
    const animations = [];
    const range = document.createRange();
    // Measure the shaped text first so kerning, wrapping and the final frame
    // belong to the browser. Only the temporary ink moves.
    let index = 0;
    for (const phrase of phrases) {
      const label = phrase.firstElementChild;
      const node = label?.firstChild;
      if (node?.nodeType !== Node.TEXT_NODE) return;
      const origin = phrase.getBoundingClientRect();
      const layer = document.createElement('span');
      layer.className = 'smoke-ink';
      layer.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < node.length; i++) {
        if (/\s/.test(node.data[i])) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const ink = document.createElement('span');
        ink.textContent = node.data[i];
        ink.style.left = (range.getBoundingClientRect().left - origin.left) + 'px';
        layer.append(ink);
      }
      layers.push({phrase, label, layer});
    }

    const cleanup = () => {
      animations.forEach(animation => animation.cancel());
      layers.forEach(({layer}) => layer.remove());
      nextReplay = performance.now() + cooldownMs;
      stop = undefined;
    };
    stop = cleanup;
    try {
      for (const {phrase, layer} of layers) {
        phrase.append(layer);
        for (const letter of layer.children) {
          const curl = Math.sin(index * .83);
          const delay = index++ * 82;
          animations.push(letter.animate([
            {opacity: 0, transform: 'translate(.34em,.62em) skewX(24deg) scaleY(1.42)', filter: 'blur(.2em)', color: '#8873cc'},
            {offset: .32, opacity: .47, transform: 'translate(.11em,' + (.26 + curl * .1) + 'em) skewX(15deg) scaleY(1.2)', filter: 'blur(.085em)', color: '#927acb', textShadow: '.1em .15em .15em #9876de99'},
            {offset: .64, opacity: .9, transform: 'translate(0,.045em) skewX(-4deg)', filter: 'blur(.025em)', color: '#9381c2'},
            {opacity: 1, transform: 'none', filter: 'blur(0)', color: 'inherit', textShadow: 'none'}
          ], {duration: 750, delay, fill: 'both'}));
        }
      }
      const duration = (index - 1) * 82 + 750;
      for (const {label} of layers) {
        animations.push(label.animate([{opacity: replay ? .32 : 0}, {opacity: 0}], {duration, fill: 'both'}));
      }
      animations.at(-1).onfinish = cleanup;
    } catch {
      cleanup();
    }
  }

  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    play();
  });
  observer.observe(title);
  title.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse' && performance.now() >= nextReplay) play(true);
  });
  motion.addEventListener('change', () => stop?.());
  window.addEventListener('resize', () => stop?.());
  document.addEventListener('visibilitychange', () => stop?.());
}
