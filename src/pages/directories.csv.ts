import { directories } from '../data/directories.mjs';
export function GET() {
  const fields=['name','domain','focus','url','price','follow','timing','instant','source','checked'] as const;
  const rows=directories.map(d=>fields.map(field=>'"'+d[field].replaceAll('"','""')+'"').join(','));
  return new Response([fields.join(','),...rows].join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8'}});
}
