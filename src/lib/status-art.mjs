// Trusted, self-contained SVG artwork in COMMUNITY_STATUSES order.
// No fragment IDs, so activity feeds can clone the marks freely.
const art = [
  // Newcomer — a seedling breaking through its shell
  `<path fill="#53cd92" d="M31 34Q7 36 5 12q25-3 26 22Z"/>
   <path fill="#a1e66e" d="M32 27Q31 3 58 4q1 24-26 23Z"/>
   <path d="M32 46V27l15-13M32 35 17 23"/>
   <path fill="#ffc15b" d="m11 36 12 6 9-9 9 9 12-6Q51 59 32 59T11 36Z"/>
   <path d="M21 47q3 5 10 5" stroke="#fff6ce"/>
   <path fill="#ffdd6b" d="m48 26 2 5 5 1-5 2-2 5-2-5-5-2 5-1Z" stroke-width="2"/>`,
  // Contributor — a feather pen
  `<path fill="#59d7df" d="M11 53 14 31l9-4-4-3Q30 4 58 5l-3 16-11 5 8 1-10 13-10 1 4 4-8 5Z"/>
   <path fill="#239eaf" stroke="none" d="M14 51 54 10l-1 10-14 7 10 1-8 10-13 2 5 5-6 4Z"/>
   <path d="M26 27Q32 17 42 13" stroke="white"/>
   <path d="M5 59 46 18M17 57h33"/>
   <path fill="#ffcf59" d="m11 4 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z" stroke-width="2"/>`,
  // Trusted Contributor — a folded shield
  `<path fill="#82ceff" d="M32 3Q43 11 57 12v13q0 23-25 36Q7 48 7 25V12Q21 11 32 3Z"/>
   <path fill="#4275ef" stroke="none" d="M32 6q11 7 23 8v11q0 21-23 33Z"/>
   <path d="M32 11q8 5 18 7v8q0 16-18 26-18-10-18-26v-8q10-2 18-7Z" stroke="white" stroke-width="2"/>
   <path fill="#fff6bd" d="m16 30 6-6 7 7 13-14 6 6-19 20Z"/>`,
  // Community Expert — a faceted amethyst
  `<path fill="#c3a2ff" d="M4 23 17 8h30l13 15-28 35Z"/>
   <path fill="#8052ce" stroke="none" d="M6 23h52L32 55Z"/>
   <path fill="#ae85ff" d="m19 23 13 35 12-35Z" stroke-width="2"/>
   <path fill="#f8eaff" d="M19 23 32 8l12 15Z" stroke-width="2"/>
   <path d="M5 23h54M17 9l2 14M47 9l-3 14" stroke-width="2"/>
   <path fill="#fffacb" d="m48 21 3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" stroke-width="2.4"/>
   <path d="m25 28 4 10" stroke="white"/>`,
  // Community Leader — a summit pennant
  `<path d="M31 5v30" stroke-width="4"/>
   <path fill="#ff725b" d="M31 5c10-5 16 6 28 1l-6 8 5 8c-11 5-17-6-27-1Z"/>
   <path fill="#4ab8ac" d="M3 55 20 29l5 7 7-12 28 31Z"/>
   <path fill="#207b83" stroke="none" d="m32 27 25 27H25l12-13-6-2Z"/>
   <path fill="#fff" d="m19 46 13-22 17 22-12-5-5 5-5-6Z" stroke-width="2.4"/>
   <path d="m10 16 5 4m3-12 3 6M7 26h5" stroke="#ef8a2e"/>`,
  // Digivated Elite — a winged star
  `<path fill="#ff9149" d="M32 29 2 15q1 10 7 14l-3 1q3 8 10 10l-3 2q6 8 19 6 13 2 19-6l-3-2q7-2 10-10l-3-1q6-4 7-14Z"/>
   <path d="m8 25 14 6m34-6-14 6M14 35l8 3m28-3-8 3" stroke="#ffedaa"/>
   <path fill="#ffdb5b" d="m32 6 7 16 17 2-13 12 4 18-15-9-15 9 4-18L8 24l17-2Z"/>
   <path fill="#ff9b35" stroke="none" d="m32 11 1 20 17-6-9 11 3 14-12-7-11 7 12-19Z"/>
   <path d="m30 19-3 7-8 1" stroke="white"/>`,
  // Digivated Legend — a ruby coronet
  `<path fill="#ffcc49" d="m5 17 16 12L32 7l11 22 16-12-7 33H12Z"/>
   <path fill="#ef8a26" stroke="none" d="m9 26 12 12 11-14 11 14 12-12-5 21H14Z"/>
   <path fill="#fff3a5" d="M12 46h40v9H12Z"/>
   <path fill="#ff547b" d="m32 23 8 10-8 10-8-10Z"/>
   <path d="m30 33 2-3" stroke="white"/>
   <g fill="#ffe576"><circle cx="32" cy="7" r="4"/><circle cx="6" cy="17" r="4"/><circle cx="58" cy="17" r="4"/></g>
   <path d="M18 50h3m22 0h3"/>`,
];

export function statusArt(index) {
  return `<g fill="none" stroke="#213048" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${art[index] ?? art[0]}</g>`;
}
