export function preference(key,values){
 try{const value=localStorage.getItem('desk:'+key);if(values.includes(value))return value;}catch{}
 return values[0];
}
export const period=()=>Number(preference('days',['21','14','7']));
export function recent(value){
 const time=Date.parse(value);
 return Number.isFinite(time)&&time>=Date.now()-period()*86400000;
}
