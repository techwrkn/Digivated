import {createHash} from 'node:crypto';
import {NEWS_SOURCES,canonicalNewsUrl,plainText} from './news-sources.mjs';
import {SECURITY_FIX,isCorporateFluff,isSmallIssuerWire} from '../src/lib/news-editorial.mjs';
export const POLICY_VERSION='news-verified-updates-v7';
export const BREAKING_MAX_AGE=6*3600000;
export const NEWS_MAX_AGE=7*24*3600000;
const negation=/\b(?:not|no|never)\b.{0,45}\b(?:actively exploited|active exploitation|confirmed breach|global outage)\b/i;
const uncertainty=/\b(?:rumou?rs?|unconfirmed|unverified|speculat(?:ion|e|es)|reportedly|could be|might be|may have|possible breach|potential breach|investigating reports)\b/i;
const routine=/\b(?:webinar|podcast|roundup|weekly digest|monthly recap|sponsored|sign up|register now|partnering with|partnership|benchmark|announces approval of application|termination of enforcement|price target|is it time to buy|stocks to buy|if you(?:'d| had) invested)\b/i;
const normalize=s=>plainText(s).toLowerCase().replace(/https?:\/\/\S+/g,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function newsEventKey(candidate){
 const cves=[...new Set((candidate.headline+' '+candidate.sourceText).match(/CVE-\d{4}-\d{4,7}/gi)||[])].map(s=>s.toUpperCase()).sort();
 if(cves.length)return 'cve:'+cves.join(',');
 // Exact normalized editorial claim, not keyword similarity, prevents false merges.
 return 'headline:'+createHash('sha256').update(normalize(candidate.headline)).digest('hex').slice(0,32);
}
function excerpt(value,max=420){
 const text=plainText(value);if(text.length<=max)return text;
 const start=text.slice(0,max-1),boundary=Math.max(start.lastIndexOf('. '),start.lastIndexOf('; '));
 return boundary>180?start.slice(0,boundary+1):start.slice(0,start.lastIndexOf(' '))+'…';
}
function materiality(candidate){
 const headline=candidate.headline,body=candidate.sourceText||'',all=headline+' '+body;
 if(['openai','google'].includes(candidate.sourceId)&&/^(?:Introducing|Announcing) (?:GPT-[1-9]\d*|Gemini [1-9]\d*)[.!:]?$/i.test(headline.trim()))return {importance:85,reason:'official_major_model_generation_launch',breaking:true};
 if(candidate.sourceId==='fed'&&/\bFOMC statement\b|\b(?:raises|cuts|lowers|increases|reduces|maintains)\b.{0,75}\b(?:federal funds|interest rate|target range)\b/i.test(all))return {importance:95,reason:'official_monetary_policy_decision',breaking:true};
 if(candidate.sourceId==='sec'&&/\b(?:emergency|trading suspension|suspends trading|trading halt)\b/i.test(all))return {importance:90,reason:'official_market_intervention',breaking:true};
 if(candidate.sourceId==='sec'&&/\b(?:charges|charged|settles|settlement|fraud)\b/i.test(all)&&/\$[\d,.]+\s*(?:billion|trillion)\b/i.test(all))return {importance:85,reason:'major_official_enforcement_action',breaking:true};
 if(/\b(?:actively exploited|active exploitation|exploited in the wild|under active attack)\b/i.test(all)&&/\b(?:Chrome|Windows|Android|iOS|Exchange|Fortinet|Cisco|Citrix|Ivanti|VMware|PAN.OS|SharePoint|Apache|Linux|Microsoft|Google)\b/i.test(all))return {importance:95,reason:'vendor_confirmed_active_exploitation',breaking:true};
 if(/\b(?:confirms|confirmed|discloses|announces)\b.{0,90}\b(?:global|widespread|major)\b.{0,70}\b(?:outage|security incident|data breach)\b/i.test(all))return {importance:90,reason:'official_major_incident_confirmation',breaking:true};
 if(/\b(?:acquires|acquisition|to acquire)\b/i.test(all)&&/\$[\d,.]+\s*billion\b/i.test(all))return {importance:80,reason:'official_material_acquisition',breaking:true};
 if(candidate.sourceId==='microsoft-security'&&/\b(?:has observed|observed|identified|detected|began targeting)\b/i.test(all)&&/\b(?:threat actor|cybercriminal|attackers|threat actors)\b/i.test(all)&&/\b(?:financial sector|critical infrastructure|government|healthcare|hospitals)\b/i.test(all))return {importance:75,reason:'vendor_observed_significant_threat_campaign',breaking:false};
 return null;
}
function usefulUpdate(candidate){
 const h=candidate.headline,text=h+' '+candidate.sourceText;
 if(candidate.sourceType==='issuer-release'){
  if(!candidate.tickers?.length)return null;
  if(/\b(?:will (?:report|release|announce)|to (?:report|release|announce)|sets? (?:a )?date|schedules?|participate|present at|conference|webcast|class action|shareholder alert|investor alert|price target|stock picks|buy now)\b/i.test(h))return null;
  if(/\b(?:reports?|announces?|releases?)\b.{0,100}\b(?:earnings|financial results|quarter|revenue|dividend|stock split|acquisition|merger|definitive agreement|regulatory approval)\b|\b(?:earnings|financial results|dividend|stock split)\b/i.test(h))return {importance:65,reason:'attributed_listed_company_announcement',breaking:false,category:'markets'};
  return null;
 }
 if(candidate.sourceId==='github')return {importance:58,reason:'official_developer_product_update',breaking:false,category:'indie-building'};
 if(candidate.category==='indie-building'){
  const change=/\b(?:introduc\w*|launch\w*|ship\w*|releas\w*|announc\w*|new|now|more|adds?|changes?|updates?|pricing|billing|free tier|open.source|acquir\w*|raises?|funding|faster|supports?|available|expands?|growth|revenue|profitable|profitability|milestone|shuts? down|closes?|sunsets?|discontinues?|opens?|rolls? out|enables?|integrat\w*|secures?|bootstrapp\w*|reaches?|hits?|sells?|sold|regulat\w*)\b/i.test(h);
  const useful=/\b(?:developers?|builders?|founders?|indie|bootstrapp\w*|startups?|SaaS|products?|tools?|software|apps?|APIs?|SDKs?|database|auth|payments?|subscription|billing|pricing|deploy\w*|workflow|open.source|MCP|agents?|creators?|publishing|publishers?|newsletters?|memberships?|ecommerce|e.commerce|design|editors?|no.code|low.code|marketplaces?|monetiz\w*|distribution|customer acquisition|founder.led)\b/i.test(text);
  if(change&&useful&&!/\b(?:how to|tutorial|case study|webinar|summit|conference|customer story)\b/i.test(h))return {importance:63,reason:'verified_builder_product_update',breaking:false,category:'indie-building'};
  return null;
 }
 if(/\b(?:vulnerabilit(?:y|ies)|CVE-\d{4}|security flaw|security bug|security patch|security update|data breach|ransomware|cyberattack)\b/i.test(h)&&/\b(?:fix(?:es|ed)?|patch(?:es|ed)?|warns?|confirms?|discloses?|releases?|affect(?:s|ed)?|expos(?:es|ed)|breach)\b/i.test(h))return {importance:73,reason:SECURITY_FIX.test(h)?'verified_security_update':'reported_security_incident',breaking:false,category:'security'};
 if(/\b(?:how to|tips|protect|prevent|secure|avoid|defend)\b/i.test(h)&&/\b(?:phishing|ransomware|passwords?|passkeys|authentication|malware|security|cyber|scams?|accounts?)\b/i.test(text)){
  if(/disable.{0,30}(?:security|antivirus|defender)|turn off.{0,30}(?:security|antivirus)/i.test(text))return null;
  return {importance:55,reason:'source_checked_security_guidance',breaking:false,category:'security'};
 }
 const techSource=['google','openai','techcrunch','ars-technica','the-verge','cloudflare','engadget'].includes(candidate.sourceId);
 if(techSource&&/\b(?:launch(?:es|ed)?|introduc(?:es|ing)|announc(?:es|ing)|releas(?:es|ing)|rolls? out|now available|adds?|new features?|updates?|upgrades?|support(?:s)?|API|GPT-\d|Gemini|Copilot|Claude)\b/i.test(h)&&/\b(?:AI|artificial intelligence|model|app|software|hardware|chip|processor|device|phone|laptop|robot|developer|API|browser|cloud|feature|tool|coding|code|search|Android|Chrome|Gemini|GPT|Copilot|Claude|ChatGPT)\b/i.test(text))return {importance:62,reason:'verified_technology_product_update',breaking:false,category:'ai-tech'};
 return null;
}
export function assessCandidate(candidate,{now=Date.now()}={}){
 const reject=reason=>({decision:'reject',classification:'update',summary:'',reasons:[reason],importance:0});
 const review=reason=>({decision:'review',classification:'update',summary:'',reasons:[reason],importance:0});
 if(!candidate||typeof candidate.headline!=='string'||!candidate.headline.trim())return reject('missing_headline');
 const source=NEWS_SOURCES.find(s=>s.id===candidate.sourceId);
 if(!source||!canonicalNewsUrl(candidate.sourceUrl,source))return reject('source_not_allowlisted');
 const timestamp=Date.parse(candidate.sourcePublishedAt||'');
 if(!Number.isFinite(timestamp)||candidate.evidence?.timePrecision!=='second')return review('exact_original_publication_time_unconfirmed');
 const age=now-timestamp;
 if(age<0)return review('source_publication_time_in_future');
 if(age>NEWS_MAX_AGE)return reject('story_outside_recency_window');
 if(candidate.evidence?.verified!==true||!candidate.evidence.headlineMatched||!candidate.evidence.summarySupported||candidate.evidence.originalPublicationTimeConfirmed!==true)return {...review('source_verification_incomplete'),reasons:['source_verification_incomplete',...(candidate.evidence?.verificationReasons||[])]};
 if(candidate.evidence.articlePublishedAt&&Math.abs(Date.parse(candidate.evidence.articlePublishedAt)-timestamp)>60000)return review('source_timestamp_mismatch');
 const text=candidate.headline+' '+candidate.sourceText;
 const historical=/\b(?:last (?:week|month|year)|previously (?:reported|disclosed)|retrospective|looking back)\b/i;
 const upcomingLaunch=candidate.sourceType==='independent-reporting'&&candidate.category==='ai-tech'&&/\b(?:gears? up for|plans? to|prepares? to)\b.{0,40}\b(?:debut|launch|unveil|release)\b/i.test(candidate.headline);
 if(historical.test(candidate.headline)||(!upcomingLaunch&&historical.test(candidate.sourceText)))return review('historical_context_requires_review');
 if(uncertainty.test(text)||negation.test(text))return review('claim_or_importance_requires_editorial_verification');
 if(routine.test(candidate.headline))return reject('routine_or_promotional_update');
 if(isCorporateFluff(candidate))return reject('corporate_blog_fluff');
 if(isSmallIssuerWire(candidate))return reject('small_issuer_wire');
 if(candidate.category==='indie-building'&&!usefulUpdate(candidate))return reject('outside_indie_building_scope');
 if(['securityweek','the-register'].includes(candidate.sourceId)&&!/\b(?:vulnerabilit|exploit|breach|ransomware|malware|phishing|cyberattack|security patch|security update|data leak|attackers?|threat actor|CVE-\d{4})/i.test(text))return reject('outside_security_coverage');
 const guidance=/\b(?:how to|tips|tutorial|guide to|best practices)\b/i.test(candidate.headline);
 const significant=candidate.sourceType==='issuer-release'||guidance?usefulUpdate(candidate):materiality(candidate)||usefulUpdate(candidate);
 // Source-confirmed, recent editorial updates are useful even when they do not
 // match a narrow breaking-news pattern. Keep them clearly labeled Update.
 if(!significant&&candidate.sourceType==='issuer-release')return review('importance_requires_editorial_judgment');
 if(!significant&&candidate.sourceType!=='official-publisher'&&candidate.sourceType!=='independent-reporting')return review('importance_requires_editorial_judgment');
 if(!significant&&candidate.sourceType==='independent-reporting'){
  const headline=candidate.headline;
  const relevant=candidate.category==='markets'
   ? /\b(?:stocks?|shares?|markets?|bonds?|interest rates?|inflation|GDP|earnings|revenue|profit|oil|bitcoin|crypto|Fed|banks?|economy|jobs?|merger|acquisition|IPO|tariffs?)\b/i.test(headline)
   : candidate.category==='security'
    ? /\b(?:vulnerabilit\w*|exploits?|breach|ransomware|malware|phishing|cyberattacks?|security (?:flaw|patch|update)|data leak|CVE-\d{4}|hackers?|attackers?|threat actors?)\b/i.test(headline)
    : /\b(?:AI|artificial intelligence|GPT|Gemini|Claude|OpenAI|Anthropic|DeepMind|Samsung|cyber.attacks?|Nvidia|Microsoft|Google|Apple|Meta|Amazon|software|apps?|devices?|chips?|browsers?|robots?|cloud|developers?|startups?|platforms?|technology|SteamOS|Siri)\b/i.test(headline)&&/\b(?:launch\w*|releas\w*|introduc\w*|updat\w*|announc\w*|add\w*|build\w*|expand\w*|bring\w*|coming|invest\w*|fund\w*|acquir\w*|develop\w*|racing|report\w*|chang\w*|blocks?|bans?|remov\w*|discontinu\w*|cuts?|adopts?|regulat\w*|study|findings|finds|shows|tribunal rules|court rules|parliament demands|acquisition|deal|tackl\w*|strains?|gears? up|confirms?)\b/i.test(headline);
  if(!relevant)return reject('outside_editorial_scope');
 }
 const selected=significant||{importance:45,reason:'verified_source_update',breaking:false};
 const category=selected.category||(/\b(?:vulnerabilit\w*|zero.day|exploits?|breach|cyberattacks?|ransomware|threat actors?)\b/i.test(candidate.headline)?'security':candidate.category);
 if(!['ai-tech','markets','security','indie-building'].includes(category))return review('category_unconfirmed');
 const summary=(candidate.sourceType==='issuer-release'?'Company announcement: ':'')+excerpt(candidate.sourceText);
 if(summary.length<60)return review('source_summary_too_short');
 return {decision:'publish',classification:selected.breaking&&candidate.sourceType!=='independent-reporting'&&age<=BREAKING_MAX_AGE?'breaking':'update',category,summary,importance:selected.importance,reasons:[selected.reason],eventKey:newsEventKey(candidate),policyVersion:POLICY_VERSION};
}
