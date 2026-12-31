// GA4 sessionSourceMedium labels. Keep original labels for exact drill-down.
export function discoverySources(rows){
  const ai=[],search=[];
  for(const row of rows){
    const [host,medium]=row.label.toLowerCase().split(/\s+\/\s+/);
    if(!row.sessions) continue;
    if(/(^|\.)(chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|grok\.com)$/.test(host)) ai.push(row);
    else if(medium==='organic') search.push(row);
  }
  return {ai,search};
}
