const form=document.getElementById('project-form');
if(form){
 const panel=document.querySelector('.submission-preview-panel');
 const initials=value=>Array.from(value.trim()||'Your project name').slice(0,2).join('').toUpperCase();
 const draftLogo=document.querySelector('[data-draft-logo]');
 const draftInitials=document.querySelector('[data-draft-initials]');
 const update=()=>{
  const {name,description}=form.elements;
  document.querySelector('[data-description-length]').textContent=description.value.length+' / 600';
  document.querySelector('[data-draft-title]').textContent=name.value.trim()||'Your product';
  document.querySelector('[data-draft-copy]').textContent=description.value.trim()||'Your one-line pitch.';
  draftInitials.textContent=initials(name.value);
  for(const [name,fallback] of [['name','Your project name'],['description','A clear description of what your project does and who it helps.'],['category','Category']])panel.querySelector('[data-listing-'+name+']').textContent=form.elements[name].value.trim()||fallback;
  let domain='your-project.com';try{domain=new URL(form.elements.url.value).hostname;}catch{}
  panel.querySelector('[data-listing-domain]').textContent=domain;
  panel.querySelector('[data-listing-placeholder]').textContent=initials(form.elements.name.value);
 };
 form.addEventListener('input',update);
 const image=panel.querySelector('[data-listing-image]'),placeholder=panel.querySelector('[data-listing-placeholder]');let imageUrl;
 form.elements.image.addEventListener('change',()=>{
  if(imageUrl)URL.revokeObjectURL(imageUrl);
  const file=form.elements.image.files[0];image.hidden=!file;placeholder.hidden=!!file;
  draftLogo.hidden=!file;draftInitials.hidden=!!file;
  if(file){imageUrl=URL.createObjectURL(file);image.src=draftLogo.src=imageUrl;}
  else {image.removeAttribute('src');draftLogo.removeAttribute('src');}
 });
 form.addEventListener('reset',()=>{if(imageUrl)URL.revokeObjectURL(imageUrl);image.hidden=draftLogo.hidden=true;placeholder.hidden=draftInitials.hidden=false;draftLogo.removeAttribute('src');image.removeAttribute('src');requestAnimationFrame(update);});
 update();
}
