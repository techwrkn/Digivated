import { directories } from '../data/directories.mjs';
export function GET() {
  const fields=['name','domain','focus','url','price','follow','timing','instant','source','checked','priceChecked','sampleUrl','sampleLink','sampleRel','sampleChecked'] as const;
  const rows=directories.map(site=>({
    ...site,sampleUrl:site.evidence?.url,sampleLink:site.evidence?.link,
    sampleRel:site.evidence?.rel,sampleChecked:site.evidence?.checked,
  })).map(d=>fields.map(field=>'"'+String(d[field] ?? '').replaceAll('"','""')+'"').join(','));
  return new Response([fields.join(','),...rows].join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8'}});
}
