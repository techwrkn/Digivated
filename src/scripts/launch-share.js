import { el } from './v2-common.js';
import '../styles/launch-share.css';

export function shareLaunch(item, owner = true) {
  if (document.querySelector('.launch-share')) return;
  const url = 'https://digivated.com/p/' + item.slug;
  const image = url + '?card=launch';
  const line = (item.tagline || item.description || '').replace(/\s+/g,' ').trim();
  const copy = owner ? 'I just launched '+item.name+' on Digivated!' : 'Check out '+item.name+' on Digivated.';
  const text = el('textarea',{rows:3, maxlength:240, 'aria-label':'Edit your post'});
  text.value = copy + (line ? '\n'+(line.length>115 ? line.slice(0,114).replace(/\s+\S*$/,'')+'…' : line) : '');
  const note = el('div',{role:'status'});
  const button = (label,onclick) => el('button',{type:'button',class:'wall-btn',onclick},label);
  const close = button('Close',()=>dialog.close());
  const post = () => text.value.trim()+'\n'+url;
  const preview = el('img',{alt:item.name+' launch card',width:1200,height:630});
  const save = el('a',{class:'wall-btn',href:image,download:item.slug+'-launch.png'},'Save image');
  preview.onerror = () => {
    preview.hidden = save.hidden = true;
    note.textContent = 'Image unavailable. You can still share the link.';
  };
  preview.src = image;
  const copyText = async (value,label) => {
    try { await navigator.clipboard.writeText(value); note.textContent=label; }
    catch {
      const manual=el('textarea',{readonly:true,'aria-label':'Copy manually'});
      manual.value=value;
      note.replaceChildren('Select and copy below.',manual);
      manual.select();
    }
  };
  const native = navigator.share && button('Share…',async()=>{
    try { await navigator.share({text:text.value.trim(),url}); }
    catch(error){ if(error.name!=='AbortError')note.textContent='Use Copy post to share manually.'; }
  });
  const x = button('Post on X',()=>window.open('https://twitter.com/intent/tweet?'+new URLSearchParams({text:text.value.trim(),url}),'_blank','noopener,noreferrer'));
  (native||x).classList.add('wall-primary');
  const dialog = el('dialog',{class:'wall-dialog launch-share','aria-labelledby':'launch-title'},
    el('div',{class:'wall-dialog-head'},el('h2',{id:'launch-title'},owner?'Share your launch':'Share this project'),close),
    preview,text,el('a',{href:url,class:'share-url'},url),
    el('div',{class:'share-actions'},native,x,button('Copy post',()=>copyText(post(),'Post and link copied.')),
      button('Copy link',()=>copyText(url,'Link copied.')),save),note);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
}
