import { reviewedCreatorDetails } from './creator-reviewed-details.mjs';

// Profiles fill blank details from the member's own launches, so makers look complete without editing.
// Only empty fields are filled, nothing is saved, and anything the member typed always wins.
function launchDefaults(profile,projects){
 const latest=projects[0];
 if(!latest)return{};
 const fill={};
 if(!String(profile.building||'').trim())fill.building=`${latest.name}${latest.description?` — ${String(latest.description).replace(/\s+/g,' ').trim().slice(0,160)}`:''}`;
 if(!String(profile.headline||'').trim())fill.headline=projects.length>1?`Maker of ${latest.name} and ${projects.length-1} more`:`Maker of ${latest.name}`;
 if(!String(profile.website||'').trim()&&latest.url)fill.website=latest.url;
 // Launching on Digivated is asking for feedback.
 if(!(Array.isArray(profile.openTo)&&profile.openTo.length))fill.openTo=['feedback'];
 return fill;
}

// Temporarily hide the owner's LinkedIn across Techwrk and both Digivated profiles.
const HIDE_PUBLIC_LINKEDIN = new Set([
 '3e8db551-84e8-4776-b1f1-7a14a0d7d740',
 'ee178701-c930-4193-b809-01174a1433aa',
 'f93275da-b86c-4bba-8d98-846c2e780f3a',
]);

const blank = value => !String(value ?? '').trim();
const productLogo = value => /^\/(?:api\/projects\?image=|media\/project-logos\/)/.test(value || '') ? value : '';

// Projects must already be filtered to this creator's published public launches.
// Never infer an identity, private contact detail, or social account from a name.
export function creatorDisplayDetails(id, profile, projects) {
 // Products the member shared but did not make never become "Maker of …".
 const made=(projects||[]).filter(project=>project?.hunted!==true);
 const filled={...profile,...launchDefaults(profile,made)};
 const reviewed=reviewedCreatorDetails(id,filled,made);
 const display={...filled,...reviewed};
 if(HIDE_PUBLIC_LINKEDIN.has(id))display.linkedin='';
 const latest=made[0];
 if(latest && blank(display.bio))display.bio=`Maker of ${latest.name}.`;
 if(latest && blank(display.social) && /^https?:\/\//.test(latest.socialUrl || ''))display.social=latest.socialUrl;
 // A neutral community avatar and introduction keep incomplete profiles readable
 // without assigning an unverified product, biography or social identity.
 if(blank(display.bio))display.bio='Part of the Digivated community.';
 if(blank(display.headline))display.headline='Community member';
 display.logoUrl=profile.hasLogo?`/api/creator-profile?logo=${id}`:(reviewed.logoUrl || projects.map(project=>productLogo(project.image)).find(Boolean) || '/community-avatar.svg');
 return display;
}
