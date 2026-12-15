import { welcomeMaker } from './maker-welcome.js';
import { nextFreeLaunch, freeLaunchAtDate } from '../lib/launch-calendar.mjs';
import { prepareProjectImage } from './submission-image.js';
import { celebrate } from './celebrate.js';
import { rememberForm } from './form-draft.js';
import { accountConnection } from './account-session.js';
import { projectStage, trackerElement } from './launch-tracker.js';
import { badgePicker } from './badge-picker.js';
import { launchDateParts } from '../lib/launch-date-label.mjs';
import { startStripeCheckout, CheckoutError } from './stripe-checkout.js';
const form = document.getElementById('project-form');
if (form) {
  let accountClient, accountVerified = false, instantConfig, pendingInstantId, planInfo = null, launchDraft;
  const resumePanel = document.getElementById('instant-launch-resume');
  const checkout = document.getElementById('instant-launch-checkout');
  const verify = document.getElementById('instant-launch-verify');
  const paymentStatus = document.getElementById('instant-launch-status');
  const listing = document.getElementById('instant-launch-listing');
  // Instant flow: save the project, open checkout in a new tab, then publish
  // automatically as soon as the payment shows up (no extra clicks needed).
  let pollTimer, pollUntil = 0, checking = false, accountEmail = '';
  const checkoutHref = () => {
    const url = new URL(instantConfig.checkoutUrl);
    url.searchParams.set('wanted', 'true');
    if (accountEmail) url.searchParams.set('email', accountEmail);
    return url.href;
  };
  const stopPolling = () => { clearTimeout(pollTimer); pollUntil = 0; };
  const schedule = () => { clearTimeout(pollTimer); if (Date.now() < pollUntil) pollTimer = setTimeout(() => checkPayment(true), 5000); };
  const checkPayment = async quiet => {
    if (checking || !pendingInstantId) return;
    checking = true;
    if (!quiet) { verify.disabled = true; paymentStatus.textContent = 'Checking your payment…'; }
    try {
      const { data: { session } } = await accountClient.auth.getSession();
      if (!session) throw new Error('Your session expired. Sign in and resume from My launches.');
      const response = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ action: 'publish-instant', id: pendingInstantId }),
        signal: AbortSignal.timeout(26000)
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 409 && /could not find an eligible payment/i.test(data.error || '')) {
        if (!quiet) paymentStatus.textContent = 'Payment hasn’t come through yet. Finish checkout in the other tab and we’ll publish your project once it goes through.';
        if (!pollUntil) pollUntil = Date.now() + 15 * 60000;
        return schedule();
      }
      if (!response.ok) throw new Error(data.error || 'Could not verify the purchase.');
      showLive(data.pageUrl);
    } catch (error) {
      if (quiet) return schedule();
      paymentStatus.textContent = error.message || 'Could not verify your payment. Try again.';
    } finally {
      checking = false;
      verify.disabled = false;
    }
  };
  const cancelButton = document.getElementById('instant-launch-cancel');
  let checkoutTab = null;
  const showLive = pageUrl => {
    celebrate('Your project is live');
    stopPolling();
    document.getElementById('instant-launch-title').textContent = 'Your project is live ⚡';
    document.getElementById('instant-launch-copy').textContent = 'Payment received. Your project is published and has an open homepage spot for 7 days.';
    paymentStatus.textContent = 'Your project is live.';
    listing.href = pageUrl;
    listing.hidden = false;
    checkout.hidden = true;
    verify.hidden = true;
    cancelButton.hidden = true;
    document.getElementById('instant-launch-cancel-note').hidden = true;
    listing.focus();
  };
  // Backing out: nothing is charged until checkout is completed.
  cancelButton.addEventListener('click', async () => {
    if (!pendingInstantId) return;
    cancelButton.disabled = true;
    verify.disabled = true;
    stopPolling();
    paymentStatus.textContent = 'Cancelling…';
    try {
      const { data: { session } } = await accountClient.auth.getSession();
      if (!session) throw new Error('Your session expired. Sign in, then cancel from My launches.');
      const response = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ action: 'cancel-instant', id: pendingInstantId }),
        signal: AbortSignal.timeout(26000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not cancel. Try again.');
      if (data.published) return showLive(data.pageUrl);
      try { checkoutTab?.close(); } catch {}
      checkoutTab = null;
      pendingInstantId = undefined;
      paymentStatus.textContent = '';
      resumePanel.hidden = true;
      details.hidden = false;
      if (query.get('resume')) history.replaceState(null, '', location.pathname);
      status.textContent = 'Payment was canceled. You weren’t charged. Your details are still here. Choose a launch option to try again.';
      document.getElementById('sub-step-launch').scrollIntoView({ block: 'start' });
      (document.querySelector('[data-tiers] input:checked') || status).focus();
      document.dispatchEvent(new CustomEvent('digivated:notifications-updated'));
    } catch (error) {
      paymentStatus.textContent = error.message || 'Could not cancel. Try again.';
      pollUntil = Date.now() + 15 * 60000;
      schedule();
    } finally {
      cancelButton.disabled = false;
      verify.disabled = false;
    }
  });
  const showCheckout = (id, popup) => {
    checkoutTab = popup && !popup.closed ? popup : null;
    pendingInstantId = id;
    checkout.href = checkoutHref();
    if (popup && !popup.closed) popup.location.href = checkout.href;
    else popup?.close?.();
    document.getElementById('instant-launch-email').textContent = accountEmail || 'your account email';
    details.hidden = true;
    resumePanel.hidden = false;
    paymentStatus.textContent = popup && !popup.closed ? 'Waiting for your payment…' : 'Open checkout to pay. This page publishes your project as soon as payment goes through.';
    pollUntil = Date.now() + 15 * 60000;
    schedule();
    resumePanel.scrollIntoView({ block: 'start' });
    (popup && !popup.closed ? verify : checkout).focus();
  };
  checkout.addEventListener('click', () => { pollUntil = Date.now() + 15 * 60000; schedule(); paymentStatus.textContent = 'Waiting for your payment…'; });
  verify.addEventListener('click', () => checkPayment(false));
  // Coming back from the checkout tab triggers an immediate check.
  const onReturn = () => { if (!document.hidden && pollUntil && !resumePanel.hidden) checkPayment(true); };
  document.addEventListener('visibilitychange', onReturn);
  window.addEventListener('focus', onReturn);
  // Website import: accepts a bare domain, fills only empty fields, shows what changed.
  const urlInput=form.elements.url;
  const editor = document.getElementById('launch-editor');
  const manual = document.getElementById('manual-launch');
  const fresh = document.getElementById('launch-fresh');
  let submitting = false;
  let activeImport;
  urlInput.addEventListener('input', () => {
    activeImport?.abort();
    importStatus.hidden = true;
    if (!submitting) status.textContent = '';
  });
  function openEditor(focus = false) {
    editor.hidden = false;
    manual.hidden = true;
    fresh.hidden = false;
    document.querySelector('.submission-preview-panel').hidden = false;
    if (intent.value === 'directory') void ensureReservation();
    if (focus) form.elements.name.focus();
  }
  const importButton = document.getElementById('project-import');
  const importStatus = document.getElementById('project-import-status');
  const sayImport = (state, text) => { importStatus.hidden = false; importStatus.dataset.state = state; importStatus.textContent = text; };
  // Signed-out visitors can start here too. Their link (or the manual choice) waits in
  // this browser through sign-up, and the form picks it back up when they return.
  const START_KEY = 'digivated:launch-start:v1';
  const keepStart = start => { try { localStorage.setItem(START_KEY, JSON.stringify({ ...start, at: Date.now() })); } catch { /* sign-up still works */ } };
  // Arriving from the homepage "Launch it free" box: keep the pasted link for the draft.
  const linked = new URLSearchParams(location.search).get('url');
  if (linked && /^https?:\/\/[^\s]+\.[^\s]+/i.test(linked) && linked.length <= 500) {
    urlInput.value = linked;
    keepStart({ url: linked });
    try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* the link still works */ }
  }
  const takeStart = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(START_KEY) || 'null');
      localStorage.removeItem(START_KEY);
      return saved && Date.now() - Number(saved.at) < 864e5 ? saved : null;
    } catch { return null; }
  };
  const startAccount = (start, state) => {
    keepStart(start);
    const guest = state !== 'unverified';
    sayImport('loading', guest ? 'Saved. Next, create your free account…' : 'Saved. Sign in to keep going…');
    location.assign(guest ? '/login?mode=signup&next=%2Flaunch' : '/login?next=%2Flaunch');
  };
  let accountState = '';
  const accountReady = () => {
    if (accountVerified) return Promise.resolve('verified');
    if (!accountState) sayImport('loading', 'Checking your account…');
    return accountCheck;
  };
  manual.addEventListener('click', async () => {
    if (accountVerified) return openEditor(true);
    const state = await accountReady();
    if (state === 'verified') { importStatus.hidden = true; openEditor(true); }
    else if (state === 'unavailable') sayImport('error', 'Accounts are temporarily unavailable. Please try again shortly.');
    else startAccount({ manual: true }, state);
  });
  const normalizeUrl=()=>{const v=urlInput.value.trim();if(v&&!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)&&/^[^\s/]+\.[^\s]+$/.test(v))urlInput.value=`https://${v}`;};
  urlInput.addEventListener('blur',normalizeUrl);
  urlInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();importButton.click();}});
  // Pasting a link drafts the listing right away; it only ever fills empty fields.
  urlInput.addEventListener('paste',()=>setTimeout(()=>{
    if(!accountVerified||!editor.hidden||importButton.disabled)return;
    normalizeUrl();
    if(urlInput.value&&urlInput.checkValidity())importButton.click();
  },0));
  document.querySelector('[data-launch-signin]')?.addEventListener('click',()=>{normalizeUrl();if(urlInput.value&&urlInput.checkValidity())keepStart({url:urlInput.value});});
  const SPIN='⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  const iconToFile=async(logo,name)=>{
    // Normalize any site icon (PNG, SVG, ICO…) into a square PNG for the logo field.
    const img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=`data:${logo.type};base64,${logo.data}`;});
    const natural=Math.max(img.naturalWidth||0,img.naturalHeight||0)||256;
    if(natural<48&&!/svg/.test(logo.type))return null; // too small to look good
    const side=Math.min(512,Math.max(256,natural));
    const canvas=document.createElement('canvas');canvas.width=canvas.height=side;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
    const w=img.naturalWidth||side,h=img.naturalHeight||side,scale=Math.min(side/w,side/h);
    ctx.drawImage(img,(side-w*scale)/2,(side-h*scale)/2,w*scale,h*scale);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    return blob?new File([blob],`${(name||'logo').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'logo'}-logo.png`,{type:'image/png'}):null;
  };
  importButton.onclick=async()=>{
    const button=importButton,label=button.querySelector('.dg-import-label'),icon=button.querySelector('.dg-import-icon');
    const say=sayImport;
    normalizeUrl();
    if(!urlInput.reportValidity())return;
    const requested = urlInput.value;
    if(!accountVerified){
      const state=await accountReady();
      if (requested !== urlInput.value || button.disabled) return;
      if(state==='unavailable')return say('error','Accounts are temporarily unavailable. Please try again shortly.');
      if(state!=='verified')return startAccount({url:urlInput.value},state);
    }
    if (submitting || activeImport) return;
    const controller = activeImport = new AbortController();
    updateButton();
    let host='';try{host=new URL(urlInput.value).hostname.replace(/^www\./,'');}catch{}
    button.disabled=true;button.setAttribute('aria-busy','true');label.textContent='Importing';
    let frame=0;const spin=setInterval(()=>{icon.textContent=SPIN[frame++%SPIN.length];},80);
    say('loading',`Reading ${host||'your website'}…`);
    try{
      const {data:{session}}=await accountClient.auth.getSession();
      if(!session)throw Error('Sign in before importing project details.');
      const response=await fetch('/api/submissions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:'read-site',url:requested}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(40000)])});
      const data=await response.json();if(!response.ok)throw Error(data.error||'Could not read that website.');
      let file;
      if (data.logo) {
        try { file = await iconToFile(data.logo, data.name); } catch { /* Logo upload remains available. */ }
      }
      if (controller.signal.aborted || requested !== urlInput.value) return;
      let filled = 0;
      // Refresh only values supplied by the previous import. Keep manual edits.
      const previous = imported;
      imported = {};
      for (const key of ['name', 'description', 'social', 'category']) {
        const field = form.elements[key];
        if (field.value.trim() && field.value !== previous[key]) continue;
        const value = data[key] || '';
        if (!value && requested === previous.url) {
          imported[key] = field.value;
          continue;
        }
        field.value = value;
        if (field.value) { imported[key] = field.value; filled++; }
      }
      if (/^https:\/\//.test(data.url)) urlInput.value = data.url;
      imported.url = urlInput.value;
      if (previous.logo && requested !== previous.url) {
        imageInput.value = '';
        imageInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (file && !imageInput.files.length && !preparedImage) {
        const dt = new DataTransfer();
        dt.items.add(file);
        imageInput.files = dt.files;
        imageInput.dispatchEvent(new Event('change', { bubbles: true }));
        imported.logo = true;
        filled++;
      } else if (previous.logo && requested === previous.url) imported.logo = true;
      launchDraft?.save({ imported });
      renderBadgeFirst();
      form.dispatchEvent(new Event('input',{bubbles:true}));
      if(filled)say('ok',`✓ ${filled} detail${filled===1?'':'s'} imported from ${host}. Check them below.`);
      else say('ok','Your fields were already filled, so nothing changed.');
    } catch (error) {
      if (!controller.signal.aborted) say('error', error.message || 'Import unavailable. You can enter your details manually.');
    } finally {
      activeImport = null;
      clearInterval(spin);
      icon.textContent = '⇣';
      label.textContent = 'Draft from link';
      button.disabled = false;
      button.removeAttribute('aria-busy');
      updateButton();
      if (!controller.signal.aborted) openEditor(document.activeElement === button);
    }
  };
  const accountStatus=document.getElementById('submission-account-status');
  const details=document.getElementById('submission-details');
  // The maker name comes from the sign-in provider (Google) when the field is still empty.
  const prefillCreator=user=>{
    const field=form.elements.creator,meta=user?.user_metadata||{};
    const name=String(meta.full_name||meta.name||'').replace(/[\u0000-\u001f\u007f]/g,'').replace(/\s+/g,' ').trim().slice(0,100);
    if(!field||field.value.trim()||name.length<2||name.includes('@'))return;
    field.value=name;
    form.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const accountCheck=accountConnection({optional:true}).then(async connection=>{
    if(!connection)return accountState='guest';
    accountClient=connection.client;
    const {data:{session}}=await accountClient.auth.getSession();
    if(!session)return accountState='guest';
    if(session?.user?.email_confirmed_at){
      const response=await fetch('/api/project-account',{headers:{Authorization:`Bearer ${session.access_token}`},cache:'no-store'});
      if(response.ok){
        const account = await response.json();
        document.getElementById('submission-maker-navigation').hidden = false;
        accountVerified=true;form.elements.email.value=session.user.email;form.elements.email.readOnly=true;document.getElementById('submission-account-callout').hidden=true;details.hidden=false;accountStatus.hidden=false;accountStatus.textContent=`Submitting as ${session.user.email}`;updateButton();
        accountUserId = session.user.id || '';
        if (query.get('membership') || query.get('spot') || query.get('resume')) openEditor();
        configureLaunch(account);
        loadPlan(false);
        renderBadgeFirst();
        accountState='verified';

        // Back from sign-up: draft from the link they started with, or open the blank form.
        const start=takeStart();
        connectDraft(!start && !urlInput.value);
        prefillCreator(session.user);
        if(typeof start?.url==='string'&&/^https?:\/\//i.test(start.url)&&start.url.length<=500){urlInput.value=start.url;importButton.click();}
        else if(start?.manual)openEditor(true);
        return accountState;
      }
      else {accountStatus.hidden=false;accountStatus.innerHTML='To submit a project, <a href="/login">sign in or create an account</a> first.';}
    }
    return accountState='unverified';
  }).catch(()=>{accountStatus.hidden=false;accountStatus.textContent='Accounts are temporarily unavailable. Please try again shortly.';return accountState='unavailable';});
  const button = form.querySelector('button[type=submit]');
  const status = document.getElementById('submission-status');
  const badgePanel = document.getElementById('submission-badge');
  const badgePickerSlot = document.getElementById('submission-badge-picker');
  // "Check my website" right on the saved screen, using the same verify call as the dashboard.
  function setupBadgeCheck(item, signedIn) {
    const button = document.getElementById('submission-badge-verify');
    const note = document.getElementById('submission-badge-status');
    const dashboard = document.getElementById('submission-badge-dashboard');
    note.textContent = ''; note.dataset.tone = '';
    button.hidden = !signedIn;
    dashboard.classList.toggle('primary', !signedIn);
    if (!signedIn) { note.textContent = 'Confirm your email and sign in, then press “Check my website” in your dashboard.'; return; }
    let host = 'your website';
    try { host = new URL(item.url).hostname.replace(/^www\./, ''); } catch {}
    button.onclick = async () => {
      button.disabled = true; button.textContent = 'Checking your website…'; note.dataset.tone = '';
      note.textContent = `Looking for your badge on ${host}. This can take up to 30 seconds.`;
      try {
        const { data: { session: current } } = await accountClient.auth.getSession();
        if (!current) throw Error('Your session expired. Sign in again, then check from your dashboard.');
        const response = await fetch('/api/submissions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${current.access_token}` }, body: JSON.stringify({ action: 'verify-badge', id: item.id }), signal: AbortSignal.timeout(30000) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw Error(result.error || 'Badge could not be verified. Try again.');
        const verified = { ...item, status: result.pageUrl ? 'approved' : item.status, launch: { ...item.launch, scheduledAt: result.scheduledAt || item.launch.scheduledAt, badgeVerifiedAt: new Date().toISOString() } };
        document.getElementById('submission-badge-tracker').replaceChildren(trackerElement(projectStage(verified)));
        const when = new Date(verified.launch.scheduledAt);
        note.dataset.tone = 'ok';
        note.textContent = result.pageUrl ? 'Badge verified. Your project is live!'
          : verified.launch.instant ? 'Badge verified. We’re publishing your project.'
          : `Badge verified. Your launch is scheduled${Number.isFinite(when.getTime()) ? ' for ' + when.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''}. Keep the badge on your site.`;
        document.getElementById('submission-badge-title').textContent = result.pageUrl ? 'You’re live.' : 'Badge verified. You’re all set.';
        badgePickerSlot.replaceChildren();
        badgePanel.querySelector('.badge-next-steps')?.setAttribute('hidden', '');
        document.getElementById('submission-badge-launch').textContent = '';
        button.hidden = true; dashboard.classList.add('primary');
        if (result.pageUrl) { celebrate('Your project is live'); dashboard.href = result.pageUrl; dashboard.textContent = 'View your project →'; }
        document.dispatchEvent(new CustomEvent('digivated:notifications-updated'));
      } catch (error) {
        note.dataset.tone = 'error';
        note.textContent = error.name === 'TimeoutError' ? 'Your website took too long to respond. Make sure it is published, then try again.' : error.message;
      } finally { button.disabled = false; if (!button.hidden) button.textContent = 'Check my website'; }
    };
  }
  const intent = document.getElementById('submission-type');
  // "Someone else made it": shared like a Product Hunt hunter. No badge on a site you don't own,
  // so free shares wait for a quick review and join a scheduled launch day.
  const isHunter = () => form.elements.submitterRole?.value === 'hunter';
  const membershipFields = document.getElementById('membership-fields');
  const imageInput = document.getElementById('project-image');
  const imagePreview = document.getElementById('project-image-preview');
  const imagePreviewPicture = imagePreview?.querySelector('img');
  const imageName = document.getElementById('project-image-name');
  const imageEmpty = document.getElementById('project-image-empty');
  const imageDrop = document.querySelector('.submission-dropzone');
  let imagePreviewUrl;
  let preparedImage = '';
  let preparing = null;
  const imageError = document.getElementById('project-image-error');
  const showImageError = message => { if (!imageError) return; imageError.hidden = !message; imageError.textContent = message || ''; };
  const showPrepared = (data, name) => {
    preparedImage = data || '';
    if (imageInput) imageInput.required = !preparedImage;
    if (imagePreview) imagePreview.hidden = !preparedImage;
    if (imageEmpty) imageEmpty.hidden = Boolean(preparedImage);
    if (imagePreviewPicture) { if (preparedImage) imagePreviewPicture.src = preparedImage; else imagePreviewPicture.removeAttribute('src'); }
    if (imageName) imageName.textContent = preparedImage ? (name || 'Cropped logo, ready to submit') : '';
  };
  const acceptLogo = file => {
    showImageError('');
    const revision = ++logoRevision;
    preparing = prepareProjectImage(file).then(data => {
      if (revision !== logoRevision) return;
      showPrepared(data, 'Cropped logo, ready to submit');
      launchDraft?.save({ image: data });
    }).catch(error => {
      if (revision !== logoRevision) return;
      preparedImage = '';
      if (imageInput) imageInput.value = '';
      updateImagePreview();
      showImageError(error.message || 'Use a JPG, PNG, or WebP logo.');
    });
    return preparing;
  };
  const updateImagePreview = () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    imagePreviewUrl = undefined;
    const file = imageInput?.files?.[0];
    if (imagePreview) imagePreview.hidden = !file;
    if (imageEmpty) imageEmpty.hidden = Boolean(file);
    if (!file) { imagePreviewPicture?.removeAttribute('src'); if (imageName) imageName.textContent = ''; return; }
    imageName.textContent = file.name;
    imagePreviewUrl = URL.createObjectURL(file);
    imagePreviewPicture.src = imagePreviewUrl;
  };
  function markSteps() {
    const filled = (name) => String(form.elements[name]?.value || '').trim();
    document.getElementById('sub-step-details')?.classList.toggle('is-complete', Boolean(filled('name') && filled('category') && filled('description').length >= 20));
    document.getElementById('sub-step-logo')?.classList.toggle('is-complete', Boolean(imageInput?.files?.length || preparedImage));
    document.getElementById('sub-step-you')?.classList.toggle('is-complete', Boolean(filled('creator') && filled('email')));
  }
  form.addEventListener('input', markSteps);
  form.addEventListener('change', markSteps);
  imageInput?.addEventListener('change', () => {
    imported.logo = false;
    ++logoRevision;
    imageInput.required = true;
    const file = imageInput.files?.[0];
    if (!file) { preparedImage = ''; launchDraft?.save({ image: '' }); updateImagePreview(); markSteps(); return; }
    acceptLogo(file); markSteps();
  });
  markSteps();
  document.getElementById('project-image-replace')?.addEventListener('click', () => imageInput?.click());
  document.getElementById('project-image-remove')?.addEventListener('click', () => {
    if (!imageInput) return;
    preparedImage = '';
    launchDraft?.save({ image: '' });
    imageInput.value = '';
    imageInput.dispatchEvent(new Event('change', { bubbles: true }));
  });
  if (imageDrop && imageInput) {
    const logoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    imageDrop.addEventListener('dragover', event => { event.preventDefault(); imageDrop.classList.add('is-dragover'); });
    imageDrop.addEventListener('dragleave', () => imageDrop.classList.remove('is-dragover'));
    imageDrop.addEventListener('drop', event => {
      event.preventDefault();
      imageDrop.classList.remove('is-dragover');
      const dropped = [...(event.dataTransfer?.files || [])];
      const file = dropped.find(item => logoTypes.has(item.type));
      if (!file) { showImageError(dropped.length ? 'Use a JPG, PNG, or WebP logo.' : ''); return; }
      const transfer = new DataTransfer();
      transfer.items.add(file);
      imageInput.files = transfer.files;
      imageInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  let imported = {}, logoRevision = 0;
  function connectDraft(restore) {
    if (!accountUserId) return;
    const key = 'digivated:launch-draft:v2:' + accountUserId;
    launchDraft = rememberForm(form, key, {
      restore,
      skip: ['company', 'email', 'submissionType', 'dg-tier'],
      onRestore(extra) {
        imported = extra.imported || {};
        if (typeof extra.image === 'string' && extra.image.startsWith('data:image/')) showPrepared(extra.image, 'Saved logo, ready to submit');
      },
    });
    if (restore && (form.elements.name.value || form.elements.description.value || preparedImage)) {
      openEditor();
      sayImport('ok', 'Your draft is ready to continue.');
      form.dispatchEvent(new Event('input'));
    }
  }
  function resetProject() {
    activeImport?.abort();
    ++logoRevision;
    preparing = null;
    imported = {};
    const { email, creator } = form.elements;
    const identity = [email.value, creator.value];
    form.reset();
    [email.value, creator.value] = identity;
    if (planInfo?.instant) intent.value = PLAN_TIER[planInfo.plan];
    showPrepared('');
    showImageError('');
    updateImagePreview();
    importStatus.hidden = true;
    syncIntent();
    renderBadgeFirst();
    form.dispatchEvent(new Event('input'));
    launchDraft?.clear({ resume: true });
  }
  fresh.addEventListener('click', () => {
    if (submitting || !confirm('Discard this draft and start a new project?')) return;
    resetProject();
    roleCopy();
    status.textContent = '';
    editor.hidden = fresh.hidden = document.querySelector('.submission-preview-panel').hidden = true;
    manual.hidden = false;
    urlInput.focus();
  });
  // Upload plans: Free 1 project, Starter 3, Membership unlimited. The server
  // decides; this only shows the plan, the slots left and how to upgrade.
  const PLAN_TIER = { free: 'directory', starter: 'instant', member: 'founding-feature' };
  const TIER_PLAN = { directory: 'free', instant: 'starter', 'founding-feature': 'member' };
  const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' }).format(cents / 100);
  const ownsTier = tier => {
    if (!planInfo) return false;
    const rank = { free: 0, starter: 1, member: 2 };
    return rank[planInfo.plan] >= rank[TIER_PLAN[tier]];
  };
  const planStatus = document.getElementById('plan-status');
  const planBuy = document.getElementById('plan-buy');
  const planBuyStatus = document.getElementById('plan-buy-status');
  const planRecheck = document.getElementById('plan-recheck');
  const renderPlan = () => {
    if (!planInfo || !planStatus) return;
    const used = Number(planInfo.used) || 0;
    const slots = planInfo.limit ? `${Math.min(used, planInfo.limit)} of ${planInfo.limit} project${planInfo.limit === 1 ? '' : 's'} used` : `${used} project${used === 1 ? '' : 's'} · unlimited`;
    planStatus.replaceChildren('Your plan: ', Object.assign(document.createElement('strong'), { textContent: planInfo.name }), ` · ${slots}.`);
    if (planInfo.limit && planInfo.remaining === 0 && planInfo.plan !== 'member') {
      const projects = document.createElement('a');
      projects.href = '/dashboard#account-submissions';
      projects.textContent = 'My launches';
      planStatus.append(' Upgrade below or archive a project in ', projects, ' to add another.');
    }
    planStatus.hidden = false;
  };
  function syncPlanBuy() {
    if (!membershipFields) return;
    const tier = intent.value;
    const needsBuy = (tier === 'instant' || tier === 'founding-feature') && !ownsTier(tier);
    membershipFields.hidden = !needsBuy;
    if (!needsBuy) return;
    const offer = tier === 'instant' ? planInfo?.offers?.starter : planInfo?.offers?.member;
    const label = tier === 'instant' ? 'Starter' : 'Pro';
    document.querySelectorAll('[data-plan-email]').forEach(node => { node.textContent = accountEmail || 'your account email'; });
    if (offer?.price && planBuy) {
      planBuy.dataset.plan = tier === 'instant' ? 'starter' : 'member';
      planBuy.href = '/membership';
      planBuy.textContent = `Buy ${label} · ${money(offer.price)} once ↗`;
      planBuy.hidden = false;
    } else if (planBuy) planBuy.hidden = true;
    if (planBuyStatus && !planBuyStatus.dataset.busy) planBuyStatus.textContent = planInfo ? '' : 'Sign in to see your plan.';
  }
  async function loadPlan(fresh) {
    try {
      const { data: { session } } = await accountClient.auth.getSession();
      if (!session) return;
      const response = await fetch('/api/submissions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ action: 'plan', fresh }), signal: AbortSignal.timeout(20000) });
      if (!response.ok) return;
      const info = await response.json().catch(() => null);
      if (!info || typeof info.plan !== 'string' || typeof info.name !== 'string') return;
      planInfo = info;
      // The Starter choice is selectable whenever it can be bought or is already owned.
      const instantOption = document.getElementById('submission-instant-option');
      if (instantOption && (planInfo.plan === 'starter' || planInfo.offers?.starter)) {
        instantOption.disabled = false;
        instantOption.hidden = false;
        instantOption.textContent = planInfo.offers?.starter?.price ? `Starter (${money(planInfo.offers.starter.price)})` : 'Starter';
      }
      if (session.user?.email) accountEmail = accountEmail || session.user.email;
      // Owners of a paid plan start on it; others keep what they picked.
      if (planInfo.instant && intent.value === 'directory') intent.value = PLAN_TIER[planInfo.plan];
      renderPlan();
      syncIntent();
      renderBadgeFirst();
      updateButton();
    } catch { /* The form still works; the server enforces the plan. */ }
  }
  // Stripe Checkout opens in its own tab so the form you filled in stays put. The server
  // grants the plan the moment Stripe confirms payment, so this page just watches for it.
  let planPollTimer;
  const watchForPlan = () => {
    clearTimeout(planPollTimer);
    const before = planInfo?.plan;
    const until = Date.now() + 15 * 60000;
    const tick = async () => {
      await loadPlan(false);
      if (planInfo && planInfo.plan !== before && planInfo.instant) {
        if (planBuyStatus) planBuyStatus.textContent = `You’re on ${planInfo.name}. Choose when to publish below.`;
        return;
      }
      if (Date.now() < until && !document.hidden) planPollTimer = setTimeout(tick, 4000);
      else if (Date.now() < until) planPollTimer = setTimeout(tick, 10000);
    };
    planPollTimer = setTimeout(tick, 4000);
  };
  planBuy?.addEventListener('click', async event => {
    event.preventDefault();
    if (planBuy.dataset.busy) return;
    planBuy.dataset.busy = '1';
    const say = text => { if (planBuyStatus) { planBuyStatus.dataset.busy = '1'; planBuyStatus.textContent = text; } };
    const tab = window.open('', '_blank');
    say('Opening secure checkout…');
    try {
      const url = await startStripeCheckout(planBuy.dataset.plan);
      if (tab && !tab.closed) tab.location.href = url; else location.assign(url);
      say('Finish checkout in the new tab. Your plan will unlock here.');
      watchForPlan();
    } catch (error) {
      try { tab?.close(); } catch {}
      if (error instanceof CheckoutError && error.code === 'signin') say('Sign in to your Digivated account, then choose a plan.');
      else say(error?.message || 'Checkout is temporarily unavailable. Please try again shortly.');
    } finally {
      delete planBuy.dataset.busy;
    }
  });
  planRecheck?.addEventListener('click', async () => {
    planRecheck.disabled = true;
    if (planBuyStatus) { planBuyStatus.dataset.busy = '1'; planBuyStatus.textContent = 'Checking your purchase…'; }
    const before = planInfo?.plan;
    await loadPlan(true);
    if (planBuyStatus) {
      delete planBuyStatus.dataset.busy;
      planBuyStatus.textContent = planInfo && planInfo.plan !== before && planInfo.instant ? `You’re on ${planInfo.name}. Choose when to publish below.` : planInfo?.checkFailed ? 'We couldn’t check your plan right now. Try again in a moment.' : 'No purchase found on your account yet. If you just paid, give it a minute.';
    }
    planRecheck.disabled = false;
  });
  const mode = document.getElementById('launch-mode');
  const launchDate = document.getElementById('launch-date');
  const reviewDate = document.getElementById('submission-review-date');
  const launchNote = document.getElementById('free-launch-date');
  launchDate.defaultValue = nextFreeLaunch().slice(0, 10);
  function refreshLaunchDate() {
    const iso = launchDate.disabled ? null : freeLaunchAtDate(launchDate.value);
    const expired = iso && Date.parse(iso) <= Date.now();
    if (!launchDate.disabled) launchDate.min = nextFreeLaunch().slice(0, 10);
    launchNote.textContent = launchDate.disabled ? '' : expired
      ? 'This launch time has passed. Choose another date.'
      : 'Scheduled launches publish at 9:00 AM Eastern.';
    const date = iso && !expired ? launchDateParts(iso) : null;
    const summary = date ? date.sentence : '';
    if (reviewDate.textContent !== summary) reviewDate.textContent = summary;
    reviewDate.hidden = !summary;
  }
  launchDate.addEventListener('input', refreshLaunchDate);
  launchDate.addEventListener('focus', refreshLaunchDate);
  launchDate.addEventListener('click', () => {
    try { launchDate.showPicker?.(); } catch { /* Native keyboard input remains available. */ }
  });
  document.addEventListener('visibilitychange', refreshLaunchDate);
  mode.addEventListener('change', () => { syncIntent(); updateButton(); });
  const syncIntent = () => {
    const help = {directory:'free-launch-help',instant:'instant-launch-help','founding-feature':'membership-fields'};
    intent.setAttribute('aria-describedby', help[intent.value] || help.directory);
    const paidTier = ['instant', 'founding-feature'].includes(intent.value);
    const hasTiming = paidTier || intent.value === 'directory';
    document.getElementById('launch-timing').hidden = !hasTiming;
    mode.options[0].textContent = paidTier ? 'Instant · Publish now' : 'Instant · After badge check';
    mode.options[0].disabled = !paidTier && isHunter();
    if (mode.options[0].disabled && mode.value === 'now') mode.value = 'date';
    const scheduling = hasTiming && mode.value === 'date';
    document.getElementById('free-launch-help').hidden = !scheduling;
    launchDate.disabled = !scheduling;
    refreshLaunchDate();
    syncTiers();
    syncPlanBuy();
  };
  const query = new URLSearchParams(location.search);
  if (query.get('membership') === '1') intent.value = 'founding-feature';
  intent.addEventListener('change',()=>{ syncIntent(); updateButton(); syncTiers(); }); syncIntent();
  // Tier cards mirror the select: availability (Instant only shows once checkout is
  // ready), price, and the chosen option, in both directions.
  function syncTiers() {
    const tiers = document.querySelector('[data-tiers]');
    const instantOption = document.getElementById('submission-instant-option');
    if (!tiers) return;
    const instantCard = tiers.querySelector('[data-tier="instant"]');
    const ready = (instantOption && !instantOption.disabled && !instantOption.hidden) || planInfo?.plan === 'starter' || Boolean(planInfo?.offers?.starter);
    instantCard.hidden = !ready;
    instantCard.querySelector('input').disabled = !ready;
    const price = instantOption?.textContent.match(/\(([^)]+)\)/)?.[1];
    if (price) instantCard.querySelector('[data-tier-price]').textContent = price;
    for (const card of tiers.querySelectorAll('[data-tier]')) {
      const input = card.querySelector('input');
      const own = card.querySelector('[data-tier-own]');
      if (own) own.hidden = !planInfo || PLAN_TIER[planInfo.plan] !== card.dataset.tier;
      // Paid accounts do not need the free badge workflow.
      if (card.dataset.tier === 'directory') card.hidden = Boolean(planInfo?.instant);
      input.checked = card.dataset.tier === intent.value;
      card.classList.toggle('is-selected', input.checked);
    }
  }
  const tierGroup = document.querySelector('[data-tiers]');
  tierGroup?.addEventListener('change', event => {
    if (event.target.name !== 'dg-tier' || intent.value === event.target.value) return;
    intent.value = event.target.value;
    intent.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const instantChoice = document.getElementById('submission-instant-option');
  if (instantChoice) new MutationObserver(syncTiers).observe(instantChoice, { attributes: true, characterData: true, childList: true, subtree: true });
  syncTiers();
  const configureLaunch = async account => {
    try {
      const response = await fetch('/api/submissions?action=launch-options', { cache: 'no-store' });
      if (!response.ok) return;
      const { instant } = await response.json();

      if (!instant) return;
      instantConfig = instant;
      syncTiers();
      const option = document.getElementById('submission-instant-option');
      option.disabled = false;
      option.hidden = false;
      const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' }).format(instant.price / 100);
      option.textContent = `Starter (${price})`;
      if (account.email) accountEmail = account.email;
      const resumeId = query.get('resume');
      const pending = account.submissions?.find(item => item.awaitingInstantPayment && (!resumeId || item.id === resumeId)) || account.submissions?.find(item => item.awaitingInstantPayment);
      if (pending) showCheckout(pending.id);
      if (!pending && query.get('spot') === '1') intent.value = 'instant';
      syncIntent();
      updateButton();
    } catch {
      // Free submissions remain available if the optional checkout is unavailable.
    }
  };
  // Badge-first free launch: reserve this project's ID up front so the real badge
  // can be installed, then one press verifies it and submits.
  let reservedBadge=null, reserving=null, accountUserId='';
  const badgeFirst=document.getElementById('badge-first');
  const reserveKey=()=>`digivated:badge-reserve:${accountUserId}`;
  const ensureReservation=async()=>{
    if(editor.hidden||reservedBadge||reserving||!accountVerified||!accountUserId)return reserving;
    try{const saved=JSON.parse(localStorage.getItem(reserveKey())||'null');if(typeof saved?.id==='string'&&typeof saved?.token==='string'&&saved.token){reservedBadge=saved;renderBadgeFirst();return;}}catch{}
    reserving=(async()=>{
      try{
        const {data:{session}}=await accountClient.auth.getSession();if(!session)return;
        const response=await fetch('/api/submissions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:'reserve-badge'}),signal:AbortSignal.timeout(15000)});
        const data=await response.json().catch(()=>({}));
        // Only a signed reservation counts; anything else keeps the classic flow.
        if(!response.ok||typeof data.id!=='string'||typeof data.token!=='string'||!data.token)return;
        reservedBadge={id:data.id,token:data.token};
        try{localStorage.setItem(reserveKey(),JSON.stringify(reservedBadge));}catch{}
        renderBadgeFirst();
      }catch{ /* The saved-project badge remains available if reservation fails. */ }finally{reserving=null;}
    })();
    return reserving;
  };
  const renderBadgeFirst=()=>{
    if(!badgeFirst)return;
    const show=accountVerified&&intent.value==='directory'&&!!reservedBadge&&!isHunter();
    badgeFirst.hidden=!show;
    if(!show)return;
    const slot=document.getElementById('badge-first-picker');
    if(slot.dataset.id!==reservedBadge.id){slot.dataset.id=reservedBadge.id;slot.replaceChildren(badgePicker(reservedBadge.id,{label:'Your badge'}));}
    let host='your site';try{host=new URL(form.elements.url.value).hostname.replace(/^www\./,'')||host;}catch{}
    badgeFirst.querySelector('[data-badge-host]').textContent=host;
    updateButton();
  };
  form.elements.url?.addEventListener('change',()=>renderBadgeFirst());
  intent.addEventListener('change',()=>{if(intent.value==='directory')ensureReservation();renderBadgeFirst();});
  const roleCopy = () => {
    const hunter = isHunter();
    form.dataset.role = hunter ? 'hunter' : 'maker';
    const label = form.querySelector('[data-creator-label]'); if (label) label.textContent = hunter ? 'Your name' : 'Maker name';
    const help = form.querySelector('[data-creator-help]'); if (help) help.textContent = hunter ? 'Shown as “Submitted by”. You won’t be listed as the maker.' : 'Shown as the maker on your launch.';
    const free = document.querySelector('[data-tier="directory"] .dg-tier-sub'); if (free) free.textContent = hunter ? '1 project. A quick review, then a scheduled launch day.' : '1 project with a verified badge.';
    const launchHelp = form.querySelector('[data-launch-help]'); if (launchHelp) launchHelp.textContent = hunter ? 'Starter and Pro go live right away. Free shares get a quick review and launch on the day you pick.' : 'Instant works any time. Free launches go live as soon as we verify your badge.';
    const consent = form.querySelector('[data-consent-copy]'); if (consent) consent.textContent = hunter ? 'This is a real, public product and I’m sharing it in good faith. Digivated can show its public details and logo.' : 'I have permission to submit this project and let Digivated display its details and logo.';
    for (const node of form.querySelectorAll('[data-maker-only]')) node.hidden = hunter;
    syncIntent(); renderBadgeFirst(); updateButton();
  };
  for (const radio of form.querySelectorAll('input[name="submitterRole"]')) radio.addEventListener('change', roleCopy);
  const slotEmpty = document.getElementById('submission-slot-empty');
  document.getElementById('submission-upgrade')?.addEventListener('click', () => {
    const starterCard = document.querySelector('[data-tier="instant"]');
    const starterInput = starterCard?.querySelector('input');
    const starterReady = Boolean(starterCard && !starterCard.hidden && starterInput && !starterInput.disabled && !ownsTier('instant'));
    const next = starterReady ? 'instant' : 'founding-feature';
    if (intent.value !== next) {
      intent.value = next;
      intent.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      syncIntent();
      updateButton();
    }
    (document.getElementById('membership-fields') || document.getElementById('sub-step-launch'))?.scrollIntoView({ block: 'nearest' });
  });
  const updateButton = () => {
    const paidTier = intent.value === 'instant' || intent.value === 'founding-feature';
    const locked = paidTier && !ownsTier(intent.value);
    const full = Boolean(planInfo && !planInfo.checkFailed && planInfo.limit && planInfo.remaining === 0);
    const showUpgrade = Boolean(accountVerified && full && !locked);
    button.disabled = submitting || !!activeImport || !accountVerified || locked || full;
    button.hidden = showUpgrade;
    if (slotEmpty) slotEmpty.hidden = !showUpgrade;
    button.textContent = !accountVerified ? 'Sign in to submit your project'
      : locked ? `Buy ${intent.value === 'instant' ? 'Starter' : 'Pro'} above to publish`
      : full ? 'No project slots left'
      : paidTier ? (mode.value === 'date' ? 'Schedule launch' : 'Publish now')
      : intent.value === 'directory' ? (isHunter() ? 'Submit for review' : reservedBadge ? 'Verify badge & submit' : 'Save and get your badge')
      : 'Submit for review';
  };
  updateButton();
  roleCopy();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    if (!accountVerified) { status.innerHTML='Please <a href="/login">sign in or create an account</a> before submitting.'; return; }
    if (!form.reportValidity()) return;
    // Open the checkout tab now, while this tap still counts as a user action
    // (browsers block tabs opened later). It's pointed at checkout once saved.
    let popup = null;
    submitting = true;
    form.inert = true;
    button.disabled = true;
    status.textContent = intent.value === 'directory' ? (reservedBadge && !isHunter() ? 'Checking your site for the badge… this can take up to 30 seconds.' : 'Saving your project…') : !launchDate.disabled ? 'Scheduling your launch…' : intent.value === 'promotion' ? 'Submitting your project…' : 'Publishing your project…';
    try {
      const values = new FormData(form);
      const payload = Object.fromEntries([...values].filter(([key])=>key!=='image'));
      if (intent.value === 'directory' && mode.value === 'now') payload.launchNow = true;
      if (!launchDate.disabled) {
        payload.scheduleLaunch = true;
        payload.launchAt = freeLaunchAtDate(launchDate.value);
      }
      payload.consent = values.get('consent') === 'on';
      payload.activityNotifications = values.get('activityNotifications') === 'on';
      payload.emailOutreachConsent = values.get('emailOutreachConsent') === 'on';
      if (payload.submitterRole !== 'hunter') delete payload.submitterRole;
      const badgeFirstSubmit = payload.submissionType === 'directory' && reservedBadge && !isHunter();
      if (badgeFirstSubmit) { payload.reservedId = reservedBadge.id; payload.reservedToken = reservedBadge.token; payload.verifyBadge = true; }
      if (preparing) { try { await preparing; } catch { /* acceptLogo already reported it */ } }
      if (!preparedImage) throw new Error(imageError?.textContent || 'Add your project logo.');
      payload.image = preparedImage;
      const {data:{session}}=await accountClient.auth.getSession();
      if(!session?.user?.email_confirmed_at)throw new Error('Your session expired. Sign in again before submitting.');
      const response = await fetch('/api/submissions', {method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(session?.user?.email_confirmed_at?{Authorization:`Bearer ${session.access_token}`}:{})},body:JSON.stringify(payload),signal:AbortSignal.timeout(payload.verifyBadge?45000:20000)});
      const data = await response.json().catch(()=>({}));
      if (!response.ok && /launch date is no longer available/.test(data.error || '')) refreshLaunchDate();
      if (!response.ok) throw new Error(data.error || 'Your project could not be submitted. Your details are still here; please try again.');
      document.dispatchEvent(new CustomEvent('digivated:notifications-updated'));
      window.digivatedTrack?.('project_submit', {project_category:payload.category});
      if (badgeFirstSubmit) {
        try { localStorage.removeItem(reserveKey()); } catch {}
        reservedBadge = null;
      }
      form.inert = false;
      resetProject();
      roleCopy();
      if (planInfo) { planInfo = { ...planInfo, used: (Number(planInfo.used) || 0) + 1, remaining: planInfo.limit ? Math.max(0, planInfo.remaining - 1) : null }; renderPlan(); }
      // Profile setup is independent of the successful submission and its receipt.
      welcomeMaker(session, payload, data).catch(() => {});
      if (data.status === 'approved' && data.pageUrl) {
        celebrate('Your project is live');
        status.replaceChildren('Your project is live ⚡ ', Object.assign(document.createElement('a'), { href: data.pageUrl, textContent: 'View it →' }));
        status.focus();
        return;
      }
      if (data.review) {
        const when = data.launch?.scheduledAt ? launchDateParts(data.launch.scheduledAt).sentence : '';
        status.replaceChildren(`Thanks for sharing it. We’ll take a quick look before it goes live.${when ? ' ' + when : ''} `, Object.assign(document.createElement('a'), { href: '/dashboard#account-submissions', textContent: 'Track it in My launches →' }));
        status.scrollIntoView({ block: 'center' });
        status.focus();
        return;
      }
      if (data.launch?.planApprovedAt) {
        status.textContent = 'Launch scheduled. ' + launchDateParts(data.launch.scheduledAt).sentence;
        status.focus();
        return;
      }
      if (data.launch?.instant && data.launch.badgeVerifiedAt) {
        status.textContent = 'Badge verified. We’re publishing your project.';
        status.focus();
        return;
      }
      if (data.launch?.badgeVerifiedAt) {
        // Verified at submit: no badge steps left, just the locked-in launch.
        const scheduledDate = new Date(data.launch.scheduledAt);
        const when = Number.isFinite(scheduledDate.getTime()) ? scheduledDate.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}) : 'your launch day';
        status.textContent = `✓ Badge verified. Your project is in Launching Next for ${when}.`;
        badgePickerSlot.replaceChildren();
        document.getElementById('submission-badge-title').textContent = 'Badge found. You’re in the launch.';
        badgePanel.querySelector('.badge-next-steps')?.setAttribute('hidden', '');
        document.getElementById('submission-badge-launch').textContent = `${when} at 9:00 AM Eastern.`;
        document.getElementById('submission-badge-verify').hidden = true;
        badgePanel.hidden = false;
        form.classList.add('is-saved');
        const savedItem = { id: data.id, name: payload.name, url: payload.url, date: new Date().toISOString(), status: 'pending', launch: data.launch };
        document.getElementById('submission-badge-tracker').replaceChildren(trackerElement(projectStage(savedItem)));
        document.getElementById('submission-badge-dashboard').href = '/dashboard#project-' + encodeURIComponent(data.id);
        badgePanel.scrollIntoView({ block: 'start' });
        document.getElementById('submission-badge-title').focus();
        return;
      }
      if (data.launch) {
        if (data.launch.badge) {
          status.textContent = 'Project saved. Add and verify your website badge to launch.';
          badgePickerSlot.replaceChildren(badgePicker(data.id, { label: `Badge styles for ${payload.name}` }));
          const scheduledDate = new Date(data.launch.scheduledAt);
          document.getElementById('submission-badge-launch').textContent = data.launch.instant
            ? 'Your project goes live as soon as we verify your badge.'
            : Number.isFinite(scheduledDate.getTime())
            ? `${scheduledDate.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'})} at 9:00 AM Eastern.`
            : 'Your scheduled launch date is shown in My launches.';
          badgePanel.hidden = false;
          form.classList.add('is-saved');
          const savedItem = { id: data.id, name: payload.name, url: payload.url, date: new Date().toISOString(), status: 'pending', launch: data.launch };
          document.getElementById('submission-badge-tracker').replaceChildren(trackerElement(projectStage(savedItem)));
          document.getElementById('submission-badge-dashboard').href = '/dashboard#project-' + encodeURIComponent(data.id);
          setupBadgeCheck(savedItem, Boolean(session?.user?.email_confirmed_at));
          badgePanel.scrollIntoView({ block: 'start' });
          document.getElementById('submission-badge-title').focus();
        } else {
          status.replaceChildren('Project saved. ', Object.assign(document.createElement('a'), {
            href: '/dashboard#account-submissions', textContent: 'Get your website badge in My launches →'
          }));
          status.focus();
        }
        return;
      }
      status.textContent = 'Thanks, we got your project. It stays private while we review it.' + (session ? ' Track it and read any feedback in My launches.' : ' Sign in next time to track your submissions.');
      status.focus();
    } catch (error) {
      popup?.close?.();
      status.textContent = error.name === 'TimeoutError' ? 'The response took too long. Your submission may have been received; please wait before trying again.' : (error.message || 'Unable to submit. Please try again.');
    } finally { submitting = false; form.inert = false; updateButton(); }
  });
}
