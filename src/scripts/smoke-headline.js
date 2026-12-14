// Sample the actual glyphs so the wisps gather along the outlines of real type.
// The native heading stays selectable and supplies the final, sharp frame.
const title = document.querySelector('#dg-home-title');
const motion = matchMedia('(prefers-reduced-motion: reduce)');

function smoke(phrase, delay, reverse, replay) {
  const {width, height} = phrase.getBoundingClientRect();
  if (!width || !height || width > 900 || height > 180) return;
  const style = getComputedStyle(phrase);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = Math.ceil(width * 1.2);
  canvas.height = Math.ceil(height * 2);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
  ctx.letterSpacing = style.letterSpacing;
  ctx.textBaseline = 'middle';
  ctx.fillText(phrase.textContent, width * .1, height * 1.04);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const particles = [];
  for (let y = 0; y < canvas.height; y += 2) {
    for (let x = 0; x < canvas.width; x += 2) {
      if (pixels[(y * canvas.width + x) * 4 + 3] < 90) continue;
      const position = (x / width - .1);
      particles.push({x, y, start: delay + (reverse ? 1-position : position)*390,
        drift: Math.random()-.5, violet: Math.random() < .42});
    }
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  phrase.append(canvas);
  // A moving soft edge reveals the original letters without splitting words.
  const reveal = phrase.firstElementChild.animate([
    { maskPosition: reverse ? '0% 0' : '100% 0' },
    { maskPosition: reverse ? '100% 0' : '0% 0' }
  ].map(frame => ({...frame, maskSize:'250% 100%',
    maskImage:'linear-gradient(to '+(reverse?'left':'right')+', black 40%, rgba(0,0,0,'+(replay ? .67 : .22)+') 60%)'})),
    {duration:570, delay:delay+180, fill:'backwards'});
  const start = performance.now();
  function draw(now) {
    const time = now - start;
    if (time > delay+980 || motion.matches || document.hidden) {
      reveal.cancel();
      canvas.remove();
      return;
    }
    ctx.clearRect(0,0,canvas.width,canvas.height);
    for (const {x,y,start,drift,violet} of particles) {
      const t = (time-start)/590;
      if (t<=0 || t>=1) continue;
      const spread = height*(1-t)**2;
      const wave = x/height*5 + t*6 + drift;
      const size = 2+spread*.14;
      ctx.globalAlpha = Math.sin(Math.PI*t)*.33;
      ctx.fillStyle = violet ? '#8874ff' : style.color;
      ctx.fillRect(x + spread*(Math.sin(wave)*.28+drift*.45)-size/2,
        y + spread*(Math.cos(wave)*.25+drift*.65-.26)-size/2, size, size);
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}

if (title && Element.prototype.animate) {
  const phrases = [...title.querySelectorAll('.smoke-phrase')];
  function play(reverse, replay) {
    if (motion.matches || title.querySelector('canvas')) return;
    phrases.forEach((part,i)=>smoke(part, (reverse ? 1-i : i)*380, reverse, replay));
  }
  play(false,false);
  title.addEventListener('pointerenter',event=>{
    if (event.pointerType !== 'mouse') return;
    const rect = title.getBoundingClientRect();
    play(event.clientX > rect.left + rect.width/2,true);
  });
}
