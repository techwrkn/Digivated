// Keep the six existing choice IDs. Saved profile images remain user-owned.
export const D_FACES = [
  { id:'cobalt', name:'Blue horizon', paper:'#dceaff', ink:'#2456cf', art:'<circle cx="28" cy="17" r="8"/><path d="M0 32Q12 17 26 30T54 24V48H0Z"/>' },
  { id:'orange', name:'Amber sun', paper:'#ffedcf', ink:'#ce571a', art:'<circle cx="24" cy="24" r="8"/>'+Array.from({length:8},(_,i)=>`<rect x="22" y="6" width="4" height="7" rx="2" transform="rotate(${i*45} 24 24)"/>`).join('') },
  { id:'green', name:'Green leaves', paper:'#cef1e3', ink:'#107958', art:'<path d="M23 39Q6 35 6 17Q24 19 23 39M24 29Q20 11 40 7Q41 26 24 29M25 39Q26 29 40 28Q39 38 25 39"/>' },
  { id:'violet', name:'Violet bloom', paper:'#ebe4ff', ink:'#7041c4', art:Array.from({length:6},(_,i)=>`<ellipse cx="24" cy="15" rx="6" ry="9" transform="rotate(${i*60} 24 24)"/>`).join('')+'<circle cx="24" cy="24" r="4" fill="#ebe4ff"/>' },
  { id:'ink', name:'Slate peaks', paper:'#e1e6ee', ink:'#364662', art:'<path d="M2 35 16 15 23 25 32 11 47 35Z"/>' },
  { id:'night', name:'Moonlight', paper:'#172541', ink:'#f5f7ff', art:'<path d="M31 10a15 15 0 1 0 7 22A14 14 0 0 1 31 10M35 12l1.7 5.3L42 19l-5.3 1.7L35 26l-1.7-5.3L28 19l5.3-1.7Z"/>' },
];
export const faceSvg = face => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 48 48"><rect width="48" height="48" fill="${face.paper}"/><g fill="${face.ink}">${face.art}</g></svg>`;
