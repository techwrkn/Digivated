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

// Temporarily hide LinkedIn from the owner's public maker profile.
const TECHWRK_CREATOR_ID = '3e8db551-84e8-4776-b1f1-7a14a0d7d740';

const blank = value => !String(value ?? '').trim();
const productLogo = value => /^\/(?:api\/projects\?image=|media\/project-logos\/)/.test(value || '') ? value : '';

// Projects must already be filtered to this creator's published public launches.
// Never infer an identity, private contact detail, or social account from a name.
export function creatorDisplayDetails(id, profile, projects) {
 const filled={...profile,...launchDefaults(profile,projects)};
 const reviewed=reviewedCreatorDetails(id,filled,projects);
 const display={...filled,...reviewed};
 if(id===TECHWRK_CREATOR_ID)display.linkedin='';
 const latest=projects[0];
 if(latest && blank(display.bio))display.bio=`Maker of ${latest.name}.`;
 if(latest && blank(display.social) && /^https?:\/\//.test(latest.socialUrl || ''))display.social=latest.socialUrl;
 // A neutral community avatar and introduction keep incomplete profiles readable
 // without assigning an unverified product, biography or social identity.
 if(blank(display.bio))display.bio='Part of the Digivated community.';
 if(blank(display.headline))display.headline='Community member';
 display.logoUrl=profile.hasLogo?`/api/creator-profile?logo=${id}`:(reviewed.logoUrl || projects.map(project=>productLogo(project.image)).find(Boolean) || '/community-avatar.svg');
 return display;
}
