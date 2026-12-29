import { entries } from '../../data/directories.mjs';
import { escapeHtml } from '../../lib/news-story.mjs';
export function getStaticPaths() {
  return entries('leaderboard').map((d,i)=>({params:{badge:d.slug},props:{rank:i+1,name:d.name}}));
}
export function GET({props}:{props:{rank:number,name:string}}) {
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="210" height="48" viewBox="0 0 210 48"><title>${escapeHtml(props.name)} on the Digivated DR leaderboard</title><rect width="210" height="48" rx="12" fill="#131928"/><path fill="#5faaff" d="M8 24l10-6v12z"/><g fill="white" font-family="system-ui,sans-serif"><text x="23" y="30" font-size="17" font-weight="700">Digivated</text><text x="124" y="19" font-size="10">DEC 2026</text><text x="124" y="35" font-size="13" font-weight="600">DR rank #${props.rank}</text></g></svg>`,{headers:{'Content-Type':'image/svg+xml'}});
}
