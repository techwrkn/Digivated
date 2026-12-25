// A handful of little Ds, thrown once when something good is finished.
const COLORS = ['#1d9bf0', '#e7701b', '#109a62', '#7b5cf0', '#8d96a5'];

export function burst(target) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !target.animate) return;
  const box = target.getBoundingClientRect();
  // A D with a flame takes off first, leaves the room, and comes back down from above.
  if (target.matches('.has-flame')) {
    target.animate([
      { transform: 'none' }, { transform: 'scale(1.1,.86)', offset: .14, easing: 'cubic-bezier(.6,0,.9,.4)' },
      { transform: 'translateY(-420px) scale(.9,1.12)', offset: .44, easing: 'step-end' },
      { transform: 'translateY(-420px)', offset: .5, easing: 'cubic-bezier(.1,.8,.3,1)' },
      { transform: 'scale(1.07,.92)', offset: .88 }, { transform: 'none' },
    ], { duration: 2000, transformOrigin: '50% 60%' });
  }
  for (let n = 0; n < 18; n += 1) {
    const bit = document.createElement('i');
    bit.setAttribute('aria-hidden', 'true');
    bit.style.cssText = `position:fixed;z-index:400;pointer-events:none;left:${box.left + box.width / 2}px;top:${box.top + box.height / 2}px;width:9px;height:9px;border-radius:9px 9px 1px 1px;background:${COLORS[n % COLORS.length]}`;
    const angle = Math.PI * (1.05 + .9 * n / 17), reach = 70 + (n * 37) % 80;
    const x = Math.cos(angle) * reach, y = Math.sin(angle) * reach;
    document.body.append(bit);
    bit.animate([
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 },
      { transform: `translate(${x}px,${y}px) rotate(${x * 2}deg)`, opacity: 1, offset: .45, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: `translate(${x * 1.15}px,${y + 120}px) rotate(${x * 4}deg)`, opacity: 0 },
    ], { duration: 1300 + (n * 53) % 400, easing: 'cubic-bezier(.1,.8,.3,1)' }).finished.finally(() => bit.remove());
  }
}
