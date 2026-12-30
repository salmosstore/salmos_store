// SALMOS 27.0
(() => {
  'use strict';

  const cfg = window.SALMOS_CONFIG || {};
  const API = (cfg.API_BASE_URL || '').replace(/\/$/, '');
  const apiUrl = path => {const value=String(path||'');return !value?'':/^(?:https?:\/\/|blob:|data:|\/\/)/i.test(value)?value:`${API}${value.startsWith('/')?'':'/'}${value}`;};
  const money = (cents = 0) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format((Number(cents) || 0) / 100);
  const escapeHtml = (v = '') => String(v).replace(/[&<>'"]/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&quot;'}[s]));
  const qs = (s, root = document) => root.querySelector(s);
  const qsa = (s, root = document) => [...root.querySelectorAll(s)];

  function productPathSegment(value='') {
    return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  }
  function productPathKey(value='') { return productPathSegment(value).toLowerCase(); }
  function productSharePath(product) { return `/${productPathSegment(product?.slug||product?.name||'producto')}`; }
  function currentProductPathKey() {
    const raw=decodeURIComponent(location.pathname||'/').replace(/^\/+|\/+$/g,'');
    if(!raw || /^(index\.html?|admin\.html?|404\.html?)$/i.test(raw) || raw.includes('/')) return '';
    return productPathKey(raw);
  }
  function setProductPath(product) {
    if(!product)return;
    const path=productSharePath(product);
    if(location.pathname!==path) history.replaceState({salmosProduct:Number(product.id)||null},'',path+location.search+location.hash);
  }
  function clearProductPath() {
    if(currentProductPathKey()) history.replaceState({},'',`/${location.search}${location.hash}`);
  }

  function checkoutToken() {
    let token = localStorage.getItem('salmos_checkout_token') || '';
    if (!/^[A-Za-z0-9_-]{16,100}$/.test(token)) {
      token = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g,'');
      localStorage.setItem('salmos_checkout_token', token);
    }
    return token;
  }

  const state = {
    config: null,
    categories: [],
    products: [],
    storefrontCatalog: false,
    homeCollection: null,
    catalogType: 'all',
    query: '',
    cart: loadJSON('salmos_cart', []),
    auth: { ready:false, user:null, firebaseAuth:null, favoriteIds:new Set(), addresses:[], orders:[], profile:null, syncing:false },
    accountTab: 'profile',
    cartSyncTimer: null,
    paymentApprovedReturn: false,
    checkoutToken: checkoutToken(),
    pendingCheckout: loadJSON('salmos_pending_checkout', null),
    selectedProduct: null,
    selectedColor: null,
    selectedVariantId: null,
    checkoutStep: 1,
    customer: loadJSON('salmos_customer', { name: '', phone: '', email: '' }),
    shipping: { method: null, costCents: 0, distanceKm: null, address: null, lat: null, lng: null, quoteId: null, correo: null },
    deliveryAddress: loadJSON('salmos_delivery_address',{provinceCode:'',provinceName:'',locality:'',addressInput:'',postalCode:'',formattedAddress:'',lat:null,lng:null,selected:false,correoAddress:null}),
    deliverySuggestions: [],
    deliveryLocalitySuggestions: [],
    deliveryLocalitySeq: 0,
    pendingDeliveryCorrection: null,
    deliveryMapPreview: null,
    deliveryArea: null,
    deliveryMap: null,
    deliveryMapMarkers: [],
    deliverySuggestTimer: null,
    deliverySuggestSeq: 0,
    shippingQuotes: {moto:null,correoHome:null,correoAgency:null},
    checkoutQuoteOnly: false,
    shippingQuoteCarry: false,
    googleLoaded: false,
    googleMap: null,
    googleMarker: null,
    autocomplete: null,
    placesLib: null,
    areaSessionToken: null,
    streetSessionToken: null,
    area: null,
    coupon: null,
    order: null,
    flyers: [],
    designCatalog: [],
    designCatalogLoaded: false,
    designCatalogPromise: null,
    shippingQueriesRemaining: null,
    correoAgencies: [],
    correoAgenciesLoading: false,
    correoAddressSuggestions: [],
    correoAgencySuggestions: [],
    correoAgencyArea: null,
    correoFilterArea: null,
    correoMap: null,
    correoMapMarkers: [],
    correoMapPreview: null,
    correoSuggestTimer: null,
    correoSuggestSeq: 0,
    correoLastParcel: null
  };

  function loadJSON(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }

  const LAST_SHIPPING_KEY = 'salmos_last_shipping';
  function localDayKey() {
    const d=new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  function readLastShipping() {
    const saved=loadJSON(LAST_SHIPPING_KEY,null);
    if(!saved || !saved.address || !Number.isFinite(Number(saved.lat)) || !Number.isFinite(Number(saved.lng))) return null;
    return saved;
  }
  function saveLastShipping({withQuote=false,carry=state.shippingQuoteCarry}={}) {
    if(!state.shipping.address || !Number.isFinite(Number(state.shipping.lat)) || !Number.isFinite(Number(state.shipping.lng))) return;
    const previous=readLastShipping();
    const sameAddress=Boolean(previous && String(previous.address).trim().toLowerCase()===String(state.shipping.address).trim().toLowerCase()
      && Math.abs(Number(previous.lat)-Number(state.shipping.lat))<0.00001
      && Math.abs(Number(previous.lng)-Number(state.shipping.lng))<0.00001);
    const keepPreviousQuote=Boolean(!withQuote && sameAddress && previous.quotedDay===localDayKey() && previous.pricingVersion===2 && Number(previous.costCents)>0);
    const payload={
      address:state.shipping.address,
      lat:Number(state.shipping.lat),
      lng:Number(state.shipping.lng),
      area:state.area||null,
      costCents:withQuote ? Number(state.shipping.costCents)||0 : keepPreviousQuote ? Number(previous.costCents)||0 : 0,
      distanceKm:withQuote ? state.shipping.distanceKm : keepPreviousQuote ? previous.distanceKm : null,
      quoteId:withQuote ? state.shipping.quoteId : keepPreviousQuote ? previous.quoteId : null,
      bandDiscount:withQuote ? state.shippingQuotes?.moto?.bandDiscount||null : keepPreviousQuote ? previous.bandDiscount||null : null,
      pricingVersion:2,
      quotedDay:withQuote && Number(state.shipping.costCents)>0 ? localDayKey() : keepPreviousQuote ? previous.quotedDay : null,
      carryToCart:withQuote ? Boolean(carry && Number(state.shipping.costCents)>0) : keepPreviousQuote ? Boolean(previous.carryToCart) : false
    };
    localStorage.setItem(LAST_SHIPPING_KEY,JSON.stringify(payload));
  }
  function updateSavedShippingCarry(carry) {
    const saved=readLastShipping();
    if(!saved)return;
    saved.carryToCart=Boolean(carry && saved.quotedDay===localDayKey() && Number(saved.costCents)>0);
    localStorage.setItem(LAST_SHIPPING_KEY,JSON.stringify(saved));
  }
  function restoreLastShipping({activateMoto=false,allowQuote=true,restoreCarry=false}={}) {
    const saved=readLastShipping();
    if(!saved)return false;
    const quoteValid=allowQuote && saved.quotedDay===localDayKey() && saved.pricingVersion===2 && Number(saved.costCents)>0;
    state.area=saved.area||state.area;
    state.shipping={
      method:activateMoto?'moto':null,
      costCents:quoteValid?Number(saved.costCents):0,
      distanceKm:quoteValid?saved.distanceKm:null,
      address:saved.address,
      lat:Number(saved.lat),
      lng:Number(saved.lng),
      quoteId:quoteValid?saved.quoteId:null
    };
    state.shippingQuotes.moto=quoteValid?{distanceKm:saved.distanceKm,costCents:Number(saved.costCents),quoteId:saved.quoteId||null,bandDiscount:saved.bandDiscount||null}:null;
    if(restoreCarry && quoteValid && saved.carryToCart && state.cart.length){
      state.shipping.method='moto';
      state.shippingQuoteCarry=true;
    }
    return true;
  }
  function sameSavedShippingAddress(saved=readLastShipping()) {
    if(!saved || !state.shipping.address)return false;
    return String(saved.address).trim().toLowerCase()===String(state.shipping.address).trim().toLowerCase()
      && Math.abs(Number(saved.lat)-Number(state.shipping.lat))<0.00001
      && Math.abs(Number(saved.lng)-Number(state.shipping.lng))<0.00001;
  }

  function saveCart(sync = true) {
    localStorage.setItem('salmos_cart', JSON.stringify(state.cart));
    renderCart();
    if (sync && state.auth.user) scheduleCartSync();
  }
  function toast(message, type = '') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    qs('#toastStack').appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }
  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    if (!headers.has('X-Salmos-Checkout-Token')) headers.set('X-Salmos-Checkout-Token', state.checkoutToken);
    const controller=String(options.method||'GET').toUpperCase()==='GET'&&!options.signal?new AbortController():null;
    const timer=controller?setTimeout(()=>controller.abort(),25000):null;
    let res,text;
    try{res=await fetch(apiUrl(path), { ...options, headers,...(controller?{signal:controller.signal}:{}) });text=await res.text();}
    catch(error){if(controller?.signal.aborted){const timeout=new Error('La carga está tardando demasiado. Volvé a intentar.');timeout.status=504;throw timeout;}throw error;}
    finally{if(timer)clearTimeout(timer);}
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
    if (!res.ok) {const error=new Error(data?.error || data?.message || `Error ${res.status}`);error.status=res.status;throw error;}
    return data;
  }

  function setTheme(theme) {
    const actual = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = actual;
    localStorage.setItem('salmos_theme', actual);
    const meta = qs('meta[name="theme-color"]');
    if (meta) meta.content = actual === 'light' ? '#f6f2e8' : '#0b0b0c';
    window.SalmosHome?.render();window.SalmosWholesale?.render();
    if(state.storeProductsLoaded)renderProducts();
    if(state.selectedProduct)renderProductModal();
  }
  function initTheme() {
    setTheme('light');
  }


  function loadScriptOnce(src) {
    return new Promise((resolve,reject)=>{
      const old=[...document.scripts].find(s=>s.src===src);
      if(old){ if(old.dataset.loaded==='1') return resolve(); old.addEventListener('load',resolve,{once:true}); old.addEventListener('error',reject,{once:true}); return; }
      const s=document.createElement('script');s.src=src;s.async=true;s.dataset.loaded='0';s.onload=()=>{s.dataset.loaded='1';resolve()};s.onerror=()=>reject(new Error('No se pudo cargar el acceso con Google.'));document.head.appendChild(s);
    });
  }

  async function ensurePlacesLibrary() {
    if (state.placesLib) return state.placesLib;
    const key = state.config?.googleMapsWebKey || cfg.GOOGLE_MAPS_WEB_KEY || '';
    if (!key) throw new Error('Google Places no está configurado para la tienda.');

    const hasImportLibrary = () => typeof window.google?.maps?.importLibrary === 'function';
    const hasAutocompleteSuggestion = () => !!window.google?.maps?.places?.AutocompleteSuggestion;

    if (!hasImportLibrary() && !hasAutocompleteSuggestion()) {
      const src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&libraries=places`;
      await new Promise((resolve,reject)=>{
        const existing=[...document.scripts].find(x=>x.src.includes('maps.googleapis.com/maps/api/js'));
        if(existing){
          // Si ya existe un script de Maps, esperamos brevemente a que termine de exponer Places.
          let attempts=0;
          const wait=()=>{
            if(hasImportLibrary() || hasAutocompleteSuggestion()) return resolve();
            if(++attempts>=30) return reject(new Error('Google Places se cargó incompleto. Recargá la página.'));
            setTimeout(wait,100);
          };
          wait();
          return;
        }
        const el=document.createElement('script');el.src=src;el.async=true;el.defer=true;
        el.onload=()=>{
          let attempts=0;
          const wait=()=>{
            if(hasImportLibrary() || hasAutocompleteSuggestion()) return resolve();
            if(++attempts>=30) return reject(new Error('Google Places se cargó incompleto. Recargá la página.'));
            setTimeout(wait,100);
          };
          wait();
        };
        el.onerror=()=>reject(new Error('No se pudo cargar Google Places.'));
        document.head.appendChild(el);
      });
    }

    // Primero usamos Places ya expuesto por el script. Evita llamar importLibrary cuando
    // Google dejó una propiedad con ese nombre que no es una función.
    if (hasAutocompleteSuggestion()) {
      state.placesLib = google.maps.places;
      return state.placesLib;
    }
    if (hasImportLibrary()) {
      state.placesLib = await google.maps.importLibrary('places');
      return state.placesLib;
    }
    throw new Error('Google Places se cargó incompleto. Recargá la página.');
  }

  function normalizeSearch(v='') {
    return String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  }

  function expandedSearch(v='') {
    return normalizeSearch(v)
      .replace(/^sta\b/,'santa')
      .replace(/^sto\b/,'santo')
      .replace(/^av\b/,'avenida');
  }

  function viewportLiteral(vp) {
    if (!vp) return null;
    try {
      const ne = typeof vp.getNorthEast === 'function' ? vp.getNorthEast() : null;
      const sw = typeof vp.getSouthWest === 'function' ? vp.getSouthWest() : null;
      if (ne && sw) return { north:ne.lat(), east:ne.lng(), south:sw.lat(), west:sw.lng() };
      if ([vp.north,vp.east,vp.south,vp.west].every(Number.isFinite)) return vp;
    } catch {}
    return null;
  }
  const knownVisitSources={
    instagram:'instagram',ig:'instagram',facebook:'facebook',fb:'facebook',whatsapp:'whatsapp',
    wa:'whatsapp',google:'google',tiktok:'tiktok',youtube:'youtube',newsletter:'newsletter',pinterest:'pinterest'
  };
  function storefrontVisitSource(){
    const utm=new URLSearchParams(location.search).get('utm_source')?.trim().toLowerCase();
    if(Object.hasOwn(knownVisitSources,utm))return knownVisitSources[utm];
    if(!document.referrer)return '';
    try{
      const host=new URL(document.referrer).hostname.toLowerCase();
      if(!host||host===location.hostname||host==='salmos.com.ar'||host.endsWith('.salmos.com.ar'))return '';
      for(const [domain,channel] of [['instagram.com','instagram'],['facebook.com','facebook'],['fb.com','facebook'],['whatsapp.com','whatsapp'],['wa.me','whatsapp'],['youtube.com','youtube'],['youtu.be','youtube'],['tiktok.com','tiktok'],['pinterest.com','pinterest']]){
        if(host===domain||host.endsWith('.'+domain))return channel;
      }
      return /^(.+\.)?google\.[a-z.]+$/.test(host)?'google':host;
    }catch{return '';}
  }
  let pendingVisitSource=storefrontVisitSource(),storefrontVisit;
  const recordedStoreActivity=new Map();
  function recordStoreActivity(section,productId=0){
    const user=state.auth.user;
    if(!user||state.storeOrderEditor?.enabled)return;
    const at=Date.now();
    if(!storefrontVisit){
      try{storefrontVisit=JSON.parse(sessionStorage.getItem('salmos-store-visit')||'null');}catch{}
    }
    if(!storefrontVisit||storefrontVisit.uid!==user.uid||at-storefrontVisit.at>=1800000||
      pendingVisitSource&&storefrontVisit.source!==pendingVisitSource){
      storefrontVisit={uid:user.uid,id:crypto.randomUUID(),source:pendingVisitSource,at};
      recordedStoreActivity.clear();
    }
    pendingVisitSource='';storefrontVisit.at=at;
    try{sessionStorage.setItem('salmos-store-visit',JSON.stringify(storefrontVisit));}catch{}
    const key=storefrontVisit.id+'|'+section+'|'+productId;
    if(at-(recordedStoreActivity.get(key)||0)<60000)return;
    recordedStoreActivity.set(key,at);
    void authApi('/api/account/activity',{method:'POST',body:JSON.stringify({
      visitId:storefrontVisit.id,source:storefrontVisit.source,section,productId
    })}).catch(()=>{if(recordedStoreActivity.get(key)===at)recordedStoreActivity.delete(key);});
  }
  function recordStoreSection(){
    recordStoreActivity(state.wholesaleMode?'mayorista':state.homeCollection||
      (state.storefrontCatalog||state.query?'catalogo':'tienda'));
  }

  async function initFirebaseAuth() {
    if (!cfg.FIREBASE_CONFIG?.apiKey) { state.auth.ready=true; return; }
    try {
      await loadScriptOnce('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
      await loadScriptOnce('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js');
      const appName='salmosCustomerAuth';
      const fbApp = firebase.apps.find(a=>a.name===appName) || firebase.initializeApp(cfg.FIREBASE_CONFIG, appName);
      const auth = fbApp.auth();
      state.auth.firebaseAuth=auth;
      await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
      await auth.getRedirectResult().catch(()=>null);
      auth.onAuthStateChanged(async user=>{
        if(state.auth.user?.uid!==user?.uid){
          setAccountPhoto(null);
          state.auth.profile=null;
        }
        state.auth.user=user||null;
        state.auth.ready=true;
        window.SalmosStoreShipping?.refreshRequest();
        window.SalmosDigital?.refreshPurchases();
        if(user){
          try {
            if(state.paymentApprovedReturn) {
              await authApi('/api/account/cart',{method:'PUT',body:JSON.stringify({items:[]})});
              state.auth.favoriteIds=new Set();
            }
            await loadAccountData(!state.paymentApprovedReturn);
          } catch(err) { console.error(err); toast(err.message,'error'); }
        } else {
          state.auth.profile=null;state.auth.favoriteIds=new Set();state.auth.addresses=[];state.auth.orders=[];
        }
        state.paymentApprovedReturn=false;
        if(user&&state.selectedProduct?.id)recordStoreActivity('producto',Number(state.selectedProduct.id));
        renderAuthButtons();renderProducts();renderFeatured();renderAccountPanel();
      });
    } catch(err) {
      console.error(err);state.auth.ready=true;toast('No se pudo iniciar Google en este momento. La compra sin cuenta sigue disponible.','error');
    }
  }
  async function currentIdToken(force=false) {
    if(!state.auth.user) return '';
    return state.auth.user.getIdToken(force);
  }
  async function authApi(path, options={}) {
    const {responseType,...request}=options;
    const token=await currentIdToken();
    if(!token) throw new Error('Ingresá con Google para usar esta función.');
    const headers=new Headers(options.headers||{});
    headers.set('Authorization',`Bearer ${token}`);
    headers.set('X-Salmos-Checkout-Token', state.checkoutToken);
    if(!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) headers.set('Content-Type','application/json');
    let res=await fetch(apiUrl(path),{...request,headers});
    if(res.status===401){
      const refreshed=await currentIdToken(true);
      headers.set('Authorization',`Bearer ${refreshed}`);
      res=await fetch(apiUrl(path),{...request,headers});
    }
    if(res.ok&&responseType==='blob')return res.blob();
    const text=await res.text();let data=null;try{data=text?JSON.parse(text):null}catch{data={message:text}};
    if(!res.ok) throw new Error(data?.error||data?.message||`Error ${res.status}`);
    return data;
  }
  function mergeCarts(local, remote) {
    const byId=new Map();
    for(const x of [...remote,...local]){
      const id=Number(x.variantId);if(!id)continue;
      const old=byId.get(id);
      if(!old) byId.set(id,{...x,variantId:id,qty:Number(x.qty)||1});
      else {
        const maxStock=Math.max(Number(old.maxStock)||0,Number(x.maxStock)||0,99);
        byId.set(id,{...old,...x,qty:Math.min(Math.max(Number(old.qty)||1,Number(x.qty)||1),maxStock)});
      }
    }
    return [...byId.values()];
  }
  async function loadAccountData(mergeCart=true) {
    const uid=state.auth.user?.uid;
    const d=await authApi('/api/account/bootstrap');
    if(state.auth.user?.uid!==uid)return;
    state.auth.profile=d.user||{};
    state.auth.favoriteIds=new Set((d.favoriteIds||[]).map(Number));
    state.auth.addresses=d.addresses||[];
    state.auth.orders=d.orders||[];
    if(!state.auth.profile.has_avatar_photo)setAccountPhoto(null);
    else if(!state.auth.avatarUrl){
      try{
        const photo=await authApi('/api/account/avatar',{responseType:'blob'});
        if(state.auth.user?.uid===uid&&state.auth.profile?.has_avatar_photo&&!state.auth.avatarUrl)
          setAccountPhoto(photo);
      }catch(error){console.warn('Foto de perfil sin cargar',error);}
    }
    if(state.auth.user?.uid!==uid)return;
    if(mergeCart){
      const merged=mergeCarts(state.cart,d.cart||[]);
      state.cart=merged;saveCart(false);
      await syncCartNow();
    }
    const u=state.auth.user;
    if(u){
      state.customer={
        name: state.auth.profile?.display_name || u.displayName || state.customer.name || '',
        phone: state.auth.profile?.phone || state.customer.phone || '',
        email: u.email || state.customer.email || ''
      };
      localStorage.setItem('salmos_customer',JSON.stringify(state.customer));
    }
  }
  function scheduleCartSync() {
    clearTimeout(state.cartSyncTimer);
    state.cartSyncTimer=setTimeout(()=>syncCartNow().catch(err=>console.error(err)),450);
  }
  async function syncCartNow(items=state.cart) {
    if(!state.auth.user || state.auth.syncing)return;
    state.auth.syncing=true;
    try { await authApi('/api/account/cart',{method:'PUT',body:JSON.stringify({items:items.map(x=>({variantId:x.variantId,quantity:x.qty}))})}); }
    finally { state.auth.syncing=false; }
  }
  async function signInGoogle() {
    if(!state.auth.firebaseAuth) { toast('Google todavía está cargando. Probá nuevamente en unos segundos.'); return; }
    const provider=new firebase.auth.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
    try { await state.auth.firebaseAuth.signInWithPopup(provider); }
    catch(err){
      if(['auth/popup-blocked','auth/cancelled-popup-request','auth/web-storage-unsupported'].includes(err.code)) await state.auth.firebaseAuth.signInWithRedirect(provider);
      else if(err.code!=='auth/popup-closed-by-user') toast('No pudimos iniciar sesión con Google.','error');
    }
  }
  async function signOutGoogle() {
    if(state.auth.firebaseAuth) await state.auth.firebaseAuth.signOut();
    closeAccount();
    toast('Sesión cerrada.');
  }
  function ensureAccountUi() {
    const actions=qs('.header-actions');
    if(actions && !qs('#accountBtn')){
      const acc=document.createElement('button');acc.className='icon-btn account-btn';acc.id='accountBtn';acc.title='Mi cuenta';acc.setAttribute('aria-label','Mi cuenta');acc.innerHTML=`<span id="accountButtonContent"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></span>`;
      const cart=qs('#cartBtn');actions.insertBefore(acc,cart||null);
    }
    if(!qs('#accountBackdrop')){
      document.body.insertAdjacentHTML('beforeend',`
        <div class="drawer-backdrop account-backdrop" id="accountBackdrop"></div>
        <aside class="drawer account-drawer" id="accountDrawer" aria-label="Mi cuenta">
          <div class="drawer-head"><div><div class="account-kicker">SALMOS</div><h3>Mi cuenta</h3></div><button class="icon-btn" id="closeAccountBtn" aria-label="Cerrar">×</button></div>
          <div class="drawer-body" id="accountContent"></div>
        </aside>`);
    }
    renderAuthButtons();renderAccountPanel();
  }
  function renderAuthButtons() {
    const host=qs('#accountButtonContent'), badge=qs('#favoritesBadge');
    if(host){
      if(accountPortrait()) host.innerHTML=`<img class="account-avatar-small" src="${escapeHtml(accountPortrait())}" alt="">`;
      else host.innerHTML=`<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>`;
    }
    const favoritesBtn=qs('#favoritesBtn');if(favoritesBtn)favoritesBtn.classList.toggle('hidden',!state.auth.user);
    const n=state.auth.favoriteIds.size;if(badge){badge.textContent=n;badge.classList.toggle('hidden',!state.auth.user||!n);}
    const adminLink=qs('#adminOnlyLink');if(adminLink){const adminEmail=String(cfg.ADMIN_EMAIL||'salmos.store7@gmail.com').toLowerCase();const allowed=Boolean(state.auth.user?.email && state.auth.user.email.toLowerCase()===adminEmail);adminLink.classList.toggle('hidden',!allowed);}
  }
  function openAccount(tab='profile') { state.accountTab=tab;renderAccountPanel();qs('#accountDrawer')?.classList.add('open');qs('#accountBackdrop')?.classList.add('open');document.body.classList.add('no-scroll'); }
  function closeAccount() { qs('#accountDrawer')?.classList.remove('open');qs('#accountBackdrop')?.classList.remove('open');document.body.classList.remove('no-scroll'); }
  function accountTabs() {
    return `<div class="account-tabs">
      <button class="${state.accountTab==='profile'?'active':''}" data-account-tab="profile">Cuenta</button>
      <button class="${state.accountTab==='favorites'?'active':''}" data-account-tab="favorites">Favoritos</button>
      <button class="${state.accountTab==='orders'?'active':''}" data-account-tab="orders">Pedidos</button>
      <button class="${state.accountTab==='addresses'?'active':''}" data-account-tab="addresses">Direcciones</button>
    </div>`;
  }
  function statusLabel(s){return ({pending:'Pendiente',paid:'Pagado',rejected:'Rechazado',refunded:'Reintegrado',cancelled:'Cancelado',new:'Nuevo',preparing:'Preparando',ready:'Listo',on_the_way:'En camino',delivered:'Entregado'})[s]||s||'—'}
  const accountAvatars={varon:'Varón chibi',mujer:'Mujer chibi'};
  function setAccountPhoto(blob){
    if(state.auth.avatarUrl)URL.revokeObjectURL(state.auth.avatarUrl);
    state.auth.avatarUrl=blob?URL.createObjectURL(blob):'';
  }
  function accountPortrait(){
    if(!state.auth.user)return '';
    const choice=state.auth.profile?.avatar_choice;
    return state.auth.avatarUrl||(Object.hasOwn(accountAvatars,choice)?`avatars/${choice}.webp`:'')||state.auth.user.photoURL||'';
  }
  function avatarControls(){
    const p=state.auth.profile||{};
    const portrait=accountPortrait();
    return `<div class="account-identity">
      ${portrait?`<img src="${escapeHtml(portrait)}" alt="">`:''}
      <div><strong>${escapeHtml(p.display_name||state.auth.user.displayName||'Cliente SALMOS')}</strong><small>${escapeHtml(state.auth.user.email||'')}</small></div>
    </div><fieldset class="account-avatar-controls">
      <legend>Foto de perfil</legend>
      <button type="button" class="btn btn-ghost" id="selectProfilePhoto">Subir foto</button>
      <input type="file" id="uploadProfilePhoto" accept="image/jpeg,image/png,image/webp" hidden>
      ${Object.entries(accountAvatars).map(([key,label])=>`<button type="button" class="btn btn-ghost" data-avatar-choice="${key}" title="${label}" aria-label="${label}" aria-pressed="${p.avatar_choice===key}"><img src="avatars/${key}.webp" alt=""></button>`).join('')}
      ${p.has_avatar_photo||p.avatar_choice?`<button type="button" class="btn btn-ghost" data-avatar-choice="" title="Usar el perfil de Google">Usar perfil de Google</button>`:''}
    </fieldset>`;
  }
  async function resizeProfilePhoto(file){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024)
      throw new Error('Elegí una foto JPG, PNG o WebP de hasta 15 MB.');
    const image=await createImageBitmap(file);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=320;
    const ctx=canvas.getContext('2d',{alpha:false}),side=Math.min(image.width,image.height);
    try{
      ctx.fillStyle='#f5ebdf';
      ctx.fillRect(0,0,320,320);
      ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,320,320);
      return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('No se pudo preparar la foto.')),'image/jpeg',.87));
    }finally{image.close();}
  }
  async function saveAvatar({choice,file}){
    const uid=state.auth.user?.uid,controls=qs('#accountAvatarProfile');
    if(!uid||state.auth.savingAvatar)return;
    state.auth.savingAvatar=true;
    const disable=value=>controls?.querySelectorAll('button').forEach(b=>{b.disabled=value;});
    disable(true);
    try{
      const photo=file?await resizeProfilePhoto(file):null;
      if(state.auth.user?.uid!==uid)return;
      const meta=await authApi('/api/account/avatar',{method:'PUT',body:photo||JSON.stringify({choice}),
        headers:{'Content-Type':photo?'image/jpeg':'application/json'}});
      if(state.auth.user?.uid!==uid)return;
      Object.assign(state.auth.profile??={},meta);
      setAccountPhoto(photo);
      renderAuthButtons();
      const profile=qs('#accountAvatarProfile');if(profile)profile.innerHTML=avatarControls();
      toast('Perfil actualizado','success');
    }catch(error){toast(error.message||'No se pudo actualizar la foto.','error');}
    finally{state.auth.savingAvatar=false;disable(false);}
  }
  function renderAccountPanel() {
    const host=qs('#accountContent');if(!host)return;
    if(!state.auth.ready){host.innerHTML='<div class="empty-state"><strong>Cargando acceso...</strong></div>';return;}
    if(!state.auth.user){
      host.innerHTML=`<div class="account-guest">
        <div class="account-google-mark">G</div>
        <h3>Ingresá con Google</h3>
        <p>Tu cuenta es opcional. Podés comprar sin registrarte; al ingresar guardamos favoritos, carrito, pedidos y direcciones para usarlos en cualquier dispositivo.</p>
        <button class="btn btn-primary full" id="googleSignInBtn">Continuar con Google</button>
        <div class="notice">SALMOS no administra contraseñas. El único ingreso de clientes es mediante Google. Con tu cuenta abierta, SALMOS registra el acceso, la procedencia disponible y los productos que visitás.</div>
      </div>`;return;
    }
    const u=state.auth.user,p=state.auth.profile||{};
    let content='';
    if(state.accountTab==='profile') content=`<div class="account-profile">
      <div id="accountAvatarProfile">${avatarControls()}</div>
      <div class="field"><label>Nombre y apellido</label><input class="input" id="accountName" value="${escapeHtml(p.display_name||u.displayName||'')}"></div>
      <div class="field"><label>WhatsApp</label><input class="input" id="accountPhone" inputmode="tel" value="${escapeHtml(p.phone||'')}"></div>
      <button class="btn btn-primary full" id="saveProfileBtn">Guardar mis datos</button>
      <button class="btn btn-ghost full" id="signOutBtn">Cerrar sesión</button>
    </div>`;
    if(state.accountTab==='favorites'){
      const favs=state.products.filter(p=>state.auth.favoriteIds.has(Number(p.id)));
      content=favs.length?`<div class="account-list">${favs.map(p=>`<button class="account-product-row" data-open-favorite="${p.id}">${p.primary_image_url?`<img src="${escapeHtml(p.primary_image_url)}" alt="">`:'<span class="account-product-placeholder">S</span>'}<span><strong>${escapeHtml(p.name)}</strong><small>${storefrontPriceLabel(p)}</small></span><b>›</b></button>`).join('')}</div>`:'<div class="empty-state"><strong>Todavía no guardaste favoritos.</strong>Tocá el corazón de cualquier producto.</div>';
    }
    if(state.accountTab==='orders'){
      content=state.auth.orders.length?`<div class="account-orders">${state.auth.orders.map(o=>`<div class="account-order"><div><strong>${escapeHtml(o.code)}</strong><small>${new Date(o.created_at).toLocaleDateString('es-AR')}</small></div><div class="account-order-total">${money(o.total_cents)}</div><div class="account-statuses"><span>${escapeHtml(Number(o.deposit_paid_cents)>0&&Number(o.balance_due_cents)>0?'Seña abonada':statusLabel(o.payment_status))}</span><span>${escapeHtml(statusLabel(o.fulfillment_status))}</span></div>${Number(o.balance_due_cents)>0?`<small>Saldo pendiente: ${money(o.balance_due_cents)}</small>`:''}${o.tracking_number?`<small>Seguimiento: ${escapeHtml(o.tracking_number)}</small>`:''}</div>`).join('')}</div>`:'<div class="empty-state"><strong>Todavía no hay pedidos en esta cuenta.</strong>Las compras que hagas conectado con Google aparecerán acá.</div>';
    }
    if(state.accountTab==='addresses'){
      const rows=state.auth.addresses.map(a=>`<div class="account-address"><div><strong>${escapeHtml(a.label||'Dirección')}</strong>${a.is_default?'<span class="mini-pill">Predeterminada</span>':''}<p>${escapeHtml(a.formatted_address)}</p>${a.recipient_name?`<small>${escapeHtml(a.recipient_name)}${a.phone?' · '+escapeHtml(a.phone):''}</small>`:''}</div><div class="account-address-actions">${!a.is_default?`<button class="btn btn-ghost" data-default-address="${a.id}">Usar por defecto</button>`:''}<button class="btn btn-danger" data-delete-address="${a.id}">Eliminar</button></div></div>`).join('');
      content=`${rows?`<div class="account-list">${rows}</div>`:'<div class="empty-state"><strong>No tenés direcciones guardadas.</strong>Podés agregarlas acá o guardar la dirección al comprar.</div>'}
      <div class="account-address-form">
        <h4>Agregar dirección</h4>
        <div class="field"><label>Nombre (ej. Casa)</label><input class="input" id="newAddressLabel" value="Casa"></div>
        <div class="field"><label>Dirección completa</label><input class="input" id="newAddressText" placeholder="Calle, altura, localidad, provincia"></div>
        <div class="field"><label>Quién recibe</label><input class="input" id="newAddressRecipient" value="${escapeHtml(p.display_name||u.displayName||'')}"></div>
        <div class="field"><label>WhatsApp</label><input class="input" id="newAddressPhone" value="${escapeHtml(p.phone||'')}"></div>
        <label class="account-check"><input type="checkbox" id="newAddressDefault"> Usar como predeterminada</label>
        <button class="btn btn-primary full" id="validateSaveAddressBtn">Validar y guardar</button>
      </div>`;
    }
    host.innerHTML=accountTabs()+`<div class="account-tab-content">${content}</div>`;
  }
  async function toggleFavorite(productId) {
    if(!state.auth.user){openAccount('favorites');toast('Ingresá con Google para guardar favoritos.');return;}
    const id=Number(productId),on=state.auth.favoriteIds.has(id);
    try{
      await authApi(`/api/account/favorites/${id}`,{method:on?'DELETE':'PUT'});
      if(on)state.auth.favoriteIds.delete(id);else state.auth.favoriteIds.add(id);
      renderAuthButtons();renderProducts();renderFeatured();if(state.selectedProduct?.id===id)renderProductModal();renderAccountPanel();
      toast(on?'Quitado de favoritos':'Guardado en favoritos','success');
    }catch(err){toast(err.message,'error')}
  }
  async function refreshAccount() { if(state.auth.user){await loadAccountData(false);renderAuthButtons();renderAccountPanel();} }
  async function saveProfile() {
    const displayName=qs('#accountName')?.value.trim()||'',phone=qs('#accountPhone')?.value.trim()||'';
    await authApi('/api/account/profile',{method:'PUT',body:JSON.stringify({displayName,phone})});
    state.auth.profile={...(state.auth.profile||{}),display_name:displayName,phone};
    state.customer={...state.customer,name:displayName||state.customer.name,phone,email:state.auth.user?.email||state.customer.email};localStorage.setItem('salmos_customer',JSON.stringify(state.customer));
    renderAccountPanel();toast('Datos guardados','success');
  }
  async function validateAndSaveAddress() {
    const address=qs('#newAddressText')?.value.trim();if(!address){toast('Escribí la dirección completa.','error');return;}
    const btn=qs('#validateSaveAddressBtn');if(btn){btn.disabled=true;btn.textContent='Validando...'}
    try{
      const v=await api('/api/geo/validate-address',{method:'POST',body:JSON.stringify({address})});
      const loc=v.geocode?.location||{};const lat=Number(loc.latitude??loc.lat),lng=Number(loc.longitude??loc.lng);
      if(!Number.isFinite(lat)||!Number.isFinite(lng))throw new Error('Google pudo leer la dirección, pero falta confirmar el punto. Guardala desde el checkout usando el mapa.');
      await authApi('/api/account/addresses',{method:'POST',body:JSON.stringify({
        label:qs('#newAddressLabel')?.value.trim()||'Casa',recipientName:qs('#newAddressRecipient')?.value.trim()||'',phone:qs('#newAddressPhone')?.value.trim()||'',
        formattedAddress:v.formattedAddress||address,lat,lng,isDefault:Boolean(qs('#newAddressDefault')?.checked)
      })});
      await refreshAccount();toast('Dirección guardada','success');
    }catch(err){toast(err.message,'error')}finally{if(btn){btn.disabled=false;btn.textContent='Validar y guardar'}}
  }
  async function saveCheckoutAddressIfRequested() {
    if(!state.auth.user||state.shipping.method!=='moto'||!qs('#saveCheckoutAddress')?.checked)return;
    const duplicate=state.auth.addresses.some(a=>String(a.formatted_address).toLowerCase()===String(state.shipping.address||'').toLowerCase());
    if(duplicate)return;
    await authApi('/api/account/addresses',{method:'POST',body:JSON.stringify({
      label:'Casa',recipientName:state.customer.name,phone:state.customer.phone,formattedAddress:state.shipping.address,lat:state.shipping.lat,lng:state.shipping.lng,isDefault:state.auth.addresses.length===0
    })});
    await loadAccountData(false);
  }

  async function loadPublicFlyers() {
    const launch=qs('#flyersLaunchBtn'),section=qs('#flyersSection'),host=qs('#flyerScroll');
    if(!launch||!section||!host)return;
    try{
      const d=await api('/api/flyers');state.flyers=d.items||[];
      launch.classList.toggle('hidden',!state.flyers.length);
      if(!state.flyers.length){section.classList.add('hidden');host.innerHTML='';return;}
      host.innerHTML=state.flyers.map(f=>`<article class="flyer-card"><div class="flyer-media">${String(f.mime_type||'').startsWith('video/')?`<video src="${escapeHtml(f.url)}" controls playsinline preload="metadata"></video>`:String(f.mime_type||'').includes('pdf')?`<a class="flyer-pdf" href="${escapeHtml(f.url)}" target="_blank" rel="noopener">PDF<br><small>${escapeHtml(f.title||'Flyer')}</small></a>`:`<img src="${escapeHtml(f.url)}" alt="${escapeHtml(f.title||'Flyer SALMOS')}">`}</div><div class="flyer-actions"><strong>${escapeHtml(f.title||'SALMOS')}</strong><button class="btn btn-ghost" data-share-flyer="${f.id}">Compartir</button></div></article>`).join('');
    }catch(err){console.error(err);launch.classList.add('hidden');section.classList.add('hidden');}
  }
  function shareFlyer(id){const flyer=state.flyers.find(x=>Number(x.id)===Number(id));if(flyer)window.SalmosShare.open({flyer});}

  function renderSkeletons(){for(const id of ['productGrid','orderProductGrid']){const grid=qs('#'+id);if(grid)grid.innerHTML=Array.from({length:6},()=>'<div class="product-card store-loading-card" aria-hidden="true"><div class="product-media"></div><div class="product-body"><span class="store-loading-line"></span></div></div>').join('');}}
  async function loadStore() {
    const sequence=state.storeLoadSequence=(state.storeLoadSequence||0)+1,current=()=>sequence===state.storeLoadSequence;
    state.storeProductsLoaded=false;
    renderSkeletons();
    document.body.classList.remove('store-pending');
    qs('#productos')?.classList.remove('hidden');
    const refresh=()=>{if(!current()||!state.storeProductsLoaded)return;renderCategories();renderProducts();renderFeatured();renderCart();};
    // El catálogo se muestra apenas llega, sin esperar configuración, filtros ni flyers.
    const configLoad=api('/api/config/public').then(config=>{
      if(!current())return;state.config={...config,shipping:{...config.shipping,correo:{...config.shipping?.correo,enabled:false,testMode:false}}};
      refresh();
      if(qs('#productModal').classList.contains('open'))renderProductModal();
    }).catch(error=>console.warn('Configuración de tienda:',error.message));
    const categoriesLoad=api('/api/categories').then(data=>{if(!current())return;state.categories=data.items||[];refresh();}).catch(error=>console.warn('Categorías:',error.message));
    try {
      const products=await api('/api/products');
      if(!current())return;
      if(!Array.isArray(products?.items))throw new Error('No se pudo leer el catálogo. Volvé a intentar.');
      state.products=products.items;
      if(!state.categories.length)state.categories=[...new Map(state.products.filter(product=>product.category_slug).map(product=>[product.category_slug,{name:product.category_name,slug:product.category_slug}])).values()];
      state.storeProductsLoaded=true;
      qs('#porPedido')?.classList.remove('hidden');
      refresh();
      Promise.allSettled([configLoad,categoriesLoad]).then(async()=>{if(!current()||state.storeOrderEditor?.enabled)return;await initStoreOrderEditor();if(!current())return;refresh();}).catch(error=>console.warn('Editor de orden:',error.message));
      loadPublicFlyers().catch(error=>console.warn('Flyers:',error.message));
      openProductFromCurrentPath().catch(error=>console.warn('Producto compartido:',error.message));
    } catch (err) {
      if(!current())return;
      console.error(err);
      const grid=qs('#productGrid');if(grid)grid.innerHTML='<div class="empty-state" style="grid-column:1/-1" role="status"><strong>No pudimos cargar los productos.</strong><p>Volvé a intentar en unos segundos.</p><button type="button" class="btn btn-primary" data-store-retry>Reintentar</button></div>';
      const orderGrid=qs('#orderProductGrid');if(orderGrid)orderGrid.innerHTML='';
      qs('#productos')?.classList.remove('hidden');
      qs('#porPedido')?.classList.remove('hidden');
    }
  }

  function catalogAudienceProducts() {
    return state.products.filter(product=>window.SalmosHome.matchesCatalogAudience(product,state.homeCollection));
  }

  function categoryChip(attribute, key, label, active) {
    return `<button type="button" class="chip${active?' active':''}" ${attribute}="${escapeHtml(key)}" aria-pressed="${active}">${escapeHtml(label)}</button>`;
  }

  function renderCategories() {
    const bar=qs('#categoryBar'),row=qs('#categoryRow');
    const show=!state.wholesaleMode && (state.storefrontCatalog || Boolean(state.query));
    bar.classList.toggle('hidden',!show);
    if(!show)return;
    row.classList.add('catalog-filter-row');
    const previousScroll=qs('.catalog-type-chips',row)?.scrollLeft||0;
    const types=window.SalmosHome.catalogTypesFor(catalogAudienceProducts());
    const side=state.activeSideGallery;
    if(side?.key===state.catalogType&&!types.some(type=>type.key===side.key))types.push({key:side.key,name:side.title});
    const reset=state.storeProductsLoaded && state.catalogType!=='all' && !types.some(type=>type.key===state.catalogType);
    if(reset)state.catalogType='all';
    const audiences=window.SalmosHome.catalogAudiences.map(({key,name})=>categoryChip('data-catalog-audience',key,name,key===(state.homeCollection||'all'))).join('');
    const typeChips=types.length?[{key:'all',name:'Todos los tipos'},...types].map(({key,name})=>categoryChip('data-catalog-type',key,name,key===state.catalogType)).join(''):'';
    row.innerHTML=`<div class="catalog-audience-chips" role="group" aria-label="Colecciones">${audiences}</div>${typeChips?`<div class="catalog-type-chips" role="group" aria-label="Tipo de producto">${typeChips}</div>`:''}`;
    if(typeChips){
      const group=qs('.catalog-type-chips',row),active=qs('.active',group);
      group.scrollLeft=reset?0:previousScroll;
      if(active && group.scrollWidth>group.clientWidth){
        const chip=active.getBoundingClientRect(),strip=group.getBoundingClientRect();
        group.scrollLeft+=Math.min(0,chip.left-strip.left)+Math.max(0,chip.right-strip.right);
      }
    }
    row.onclick=event=>{
      const button=event.target.closest('button.chip');
      if(!button||state.storeOrderEditor?.saving)return;
      const {catalogAudience,catalogType}=button.dataset;
      state.activeSideGallery=null;
      if(catalogAudience!==undefined)state.homeCollection=catalogAudience==='all'?null:catalogAudience;
      else state.catalogType=catalogType;
      renderCategories();
      renderProducts();
      row.querySelector(`[${catalogAudience!==undefined?'data-catalog-audience':'data-catalog-type'}].active`)?.focus({preventScroll:true});
      window.scrollTo({top:0,behavior:'instant'});
    };
  }

  function orderedStoreProducts(items,scope=state.homeCollection||'all') {
    const side=state.activeSideGallery?.key===state.catalogType?state.activeSideGallery:null,editor=state.storeOrderEditor;
    const saved=state.config?.storefrontHome?.orders||{};
    const ids=side?(editor?.homeDrafts.get(side.id)||saved[side.id]||[]):
      (editor?.drafts.get(scope)||(scope==='all'?[]:saved[`collection:${scope}`]||[]));
    const ranks=new Map(ids.map((id,index)=>[Number(id),index]));
    // A saved manual order is authoritative. Unordered collections start grouped by product category.
    const categoryKey=p=>String(p.category_slug||p.category_name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    const categoryRank=p=>{const key=categoryKey(p),groups=[/remera|camiseta|shirt/,/chomba|polo/,/buzo|hoodie/,/gorra|cap/,/taza|vaso|mug|glass/,/termo/,/agenda/,/cuaderno/,/album|figurita/,/libro|actividades/];const index=groups.findIndex(re=>re.test(key));return index<0?groups.length:index;};
    const groupUnordered=scope!=='all'&&!side;
    return [...items].sort((a,b)=>
      (ranks.get(Number(a.id))??1e9)-(ranks.get(Number(b.id))??1e9)||
      (groupUnordered?(categoryRank(a)-categoryRank(b)||categoryKey(a).localeCompare(categoryKey(b),'es')):0)||
      Number(a.display_order??999999)-Number(b.display_order??999999));
  }

  async function initStoreOrderEditor(){
    if(new URLSearchParams(location.search).get('ordenar')!=='1')return;
    const section=qs('#productos');if(!section)return;
    const toolbar=document.createElement('div');toolbar.id='storeOrderToolbar';toolbar.className='store-order-toolbar';(qs('#wholesaleCatalog')||qs('#storeHome')||section).before(toolbar);
    toolbar.innerHTML='<strong>Abriendo el editor de orden…</strong>';
    let editableProducts=[];try{const data=await api('/api/admin/products',{credentials:'include',redirect:'manual'});editableProducts=data.items||[];}catch{toolbar.innerHTML='<strong>No se pudo abrir el editor. Entrá a Admin con tu sesión y tocá «Ordenar en la tienda».</strong><a class="btn btn-ghost" href="admin.html">Ir a Admin</a>';return;}
    state.storeMontageProductIds=new Set(editableProducts.filter(product=>product.has_production_recipe).map(product=>Number(product.id)));state.storeForegroundPrepared=new Set();state.storeOrderEditor={enabled:true,view:'home',drafts:new Map(),orderBases:new Map(),homeDrafts:new Map(),saving:false,backgroundPanel:null};state.storefrontCatalog=false;state.homeCollection=null;state.query='';const search=qs('#searchInput');if(search){search.value='';search.disabled=true;}
    document.body.classList.add('store-order-editing');
    const style=document.createElement('style');style.textContent=`
      .store-order-toolbar{scroll-margin-top:110px;position:relative;z-index:60;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px;margin:12px 0;border:1px solid var(--gold,#e8b66e);border-radius:12px;background:var(--surface,#171318);color:var(--text,#fff);box-shadow:0 6px 22px #0004}
      .store-order-toolbar small{display:block;margin-top:4px}.store-order-actions{display:flex;gap:6px;flex-wrap:wrap}.store-order-toolbar .btn{padding:7px 10px}
      body.store-order-editing{padding-bottom:calc(var(--store-order-bar-height,130px) + 28px + env(safe-area-inset-bottom,0px))}.store-order-fixedbar{position:fixed;bottom:calc(10px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);z-index:75;box-sizing:border-box;width:min(1100px,calc(100% - 20px));display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border:1px solid var(--gold,#e8b66e);border-radius:12px;background:var(--surface,#171318);box-shadow:0 4px 24px #0006}.store-order-heading{min-width:0}.store-order-fixedbar .store-order-actions{flex-shrink:0}.store-order-fixedbar .btn{white-space:normal;text-align:center}
      @media(max-width:700px){.store-order-fixedbar{display:grid;gap:7px;padding:9px;width:calc(100% - 16px)}.store-order-fixedbar .store-order-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}.store-order-fixedbar .btn{min-width:0;padding:7px 4px;font-size:.75rem}.store-order-fixedbar small{font-size:.72rem}}
      .store-order-editing .product-media{cursor:grab;touch-action:none}.store-order-editing .product-media img{pointer-events:none;user-select:none;-webkit-user-drag:none}.store-order-editing .favorite-btn{display:none}
      .store-order-editing .product-card.sorting{opacity:.6;outline:3px solid var(--gold,#e8b66e)}.store-order-editing .product-card{user-select:none}
      .store-order-card-controls{display:flex;align-items:center;justify-content:space-between;gap:5px;margin-top:8px}.store-order-card-controls button{border:1px solid var(--gold,#e8b66e);border-radius:8px;background:transparent;color:inherit;min-width:34px;min-height:32px;cursor:pointer}
      @media(max-width:700px){.store-order-toolbar{padding:9px}.store-order-actions .btn{font-size:.75rem}.store-order-toolbar small{font-size:.75rem}}
    `;document.head.appendChild(style);
    toolbar.innerHTML='<div class="store-order-fixedbar"><div class="store-order-heading"><strong id="storeOrderTitle"></strong><small id="storeOrderStatus" role="status"></small></div><div class="store-order-actions"><button class="btn btn-primary" type="button" id="saveStoreOrder">Guardar cambios</button><button class="btn btn-ghost" type="button" id="discardStoreOrder">Descartar cambios</button><a class="btn btn-ghost" href="admin.html">Volver a Admin</a></div></div><div class="store-order-mode"><button type="button" data-store-edit-view="home">Portada</button><button type="button" data-store-edit-view="catalog">Colecciones</button><button type="button" data-store-edit-view="wholesale">Mayoristas</button></div><details class="store-order-backgrounds"><summary>Fondos de la tienda</summary><div id="storeBackgroundPanel"></div></details>';
    const actionBar=qs('.store-order-fixedbar',toolbar),syncActionBarSpace=()=>document.body.style.setProperty('--store-order-bar-height',Math.ceil(actionBar.getBoundingClientRect().height)+'px');new ResizeObserver(syncActionBarSpace).observe(actionBar);syncActionBarSpace();
    const editor=state.storeOrderEditor;
    function preview(view){
      if(editor.saving)return;
      if(view==='home')window.SalmosHome.goHome();
      else if(view==='wholesale')window.SalmosWholesale.open();
      else window.SalmosHome.navigate('all',false);
    }
    qs('#saveStoreOrder').addEventListener('click',saveStoreProductOrders);
    qs('#discardStoreOrder').addEventListener('click',()=>{
      if(editor.saving)return;
      editor.drafts.clear();
      editor.orderBases.clear();
      editor.homeDrafts.clear();
      delete editor.sideGalleryDraft;
      if(editor.backgroundPanel)editor.backgroundPanel.reset();
      else renderProducts();
    });
    toolbar.addEventListener('click',event=>{
      const button=event.target.closest('[data-store-edit-view]');
      if(button)preview(button.dataset.storeEditView);
    });
    const backgroundHost=qs('#storeBackgroundPanel');
    backgroundHost.textContent='Cargando fondos…';
    api('/api/admin/mockup-assets',{credentials:'include'}).then(({items=[]})=>{
      editor.backgroundPanel=window.SalmosStorefrontVisualsAdmin.backgroundPanel(backgroundHost,{
        backgrounds:state.config?.storefrontBackgrounds,visuals:state.config?.storefrontVisuals,
        assets:items.filter(asset=>asset.asset_type==='background'),categories:state.categories,products:state.products,
        assetUrl:asset=>apiUrl(asset.source_url||asset.url||'/api/admin/mockup-assets/'+asset.id+'/file'),
        uploadBackground:async(file,name,token)=>{
          const form=new FormData();
          form.append('file',file);
          form.append('name',name);
          form.append('assetType','background');
          form.append('uploadToken',token);
          const data=await api('/api/admin/mockup-assets',{method:'POST',credentials:'include',body:form});
          const asset=data.item;
          if(!asset?.id)throw new Error('No se confirmó el fondo. Volvé a intentar.');
          const library=state.config.productBackgroundAssets??=[];
          if(!library.some(item=>Number(item.id)===Number(asset.id)))library.push({id:Number(asset.id),name:asset.name,url:'/api/product-backgrounds/'+asset.id+'/file'});
          return asset;
        },
        onView:preview,
        onChange:value=>{state.config.storefrontBackgrounds=value;renderProducts();}
      });
      renderStoreOrderControls();
    }).catch(error=>{backgroundHost.textContent=error.message;});
    document.addEventListener('salmos-color-error',event=>toast(event.detail,'error'));
    document.addEventListener('click',event=>{
      const card=event.target.closest('.product-card');
      if(!card||!editor.enabled)return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if(editor.saving)return;
      if(event.target.closest('[data-edit-store-production]')){openStoreProductProduction(card);return;}
      if(event.target.closest('[data-store-product-background]')){
        qs('.store-order-backgrounds',toolbar).open=true;
        editor.backgroundPanel?.setLocation('catalog','product:'+card.dataset.productId);
        toolbar.scrollIntoView({block:'start',behavior:'smooth'});
        return;
      }
      const photo=event.target.closest('[data-card-media-step]');
      if(photo){cycleProductCardMedia(photo);return;}
      const step=event.target.closest('[data-store-order-step]');
      if(!step)return;
      const grid=card.parentElement,cards=[...grid.children],direction=Number(step.dataset.storeOrderStep);
      const next=cards[cards.indexOf(card)+direction];
      if(next){grid.insertBefore(card,direction<0?next:next.nextSibling);rememberStoreProductOrder();}
    },true);
    window.addEventListener('beforeunload',event=>{
      if(editor.drafts.size||editor.homeDrafts.size||editor.sideGalleryDraft||editor.backgroundPanel?.dirty()){event.preventDefault();event.returnValue='';}
    });
    for(const id of ['productGrid','orderProductGrid'])bindStoreOrderGrid(qs('#'+id));
  }
  async function openStoreProductProduction(card,options={}){
    if((!card&&!options.create)||document.querySelector('#storeProductionDialog'))return;
    const productId=Number(card?.dataset.productId)||0,product=state.products.find(row=>Number(row.id)===productId),index=Number(card?.querySelector?.('.product-media')?.dataset.mediaIndex)||0,mediaId=Number(options.mediaId||(product?productCollectionImages(product)[index]?.id:0))||0;
    if(!productId&&!options.create)return;
    const dialog=document.createElement('dialog');dialog.id='storeProductionDialog';dialog.className='store-production-dialog';dialog.setAttribute('aria-label','Producción y publicación');
    dialog.innerHTML='<button type="button" class="icon-btn" aria-label="Cerrar producción y publicación">×</button><iframe title="Producción y publicación del producto"></iframe>';
    const frame=dialog.querySelector('iframe'),url=new URL('admin.html',location.href);url.searchParams.set('embeddedProduction','1');if(options.create){url.searchParams.set('productionNew','1');url.searchParams.set('productionAudience',options.audience||'');}else url.searchParams.set('productionProduct',String(productId));if(mediaId)url.searchParams.set('productionMedia',String(mediaId));
    frame.src=url.href;document.body.append(dialog);
    const requestClose=()=>frame.contentWindow?.postMessage({type:'salmos-request-production-close'},location.origin);
    dialog.querySelector('button').addEventListener('click',requestClose);dialog.addEventListener('cancel',event=>{event.preventDefault();requestClose();});
    const receive=async event=>{
      if(event.origin!==location.origin||event.source!==frame.contentWindow||event.data?.type!=='salmos-production-closed')return;
      window.removeEventListener('message',receive);dialog.close();dialog.remove();
      if(event.data.saved){
        try{const savedId=Number(event.data.productId)||productId,data=await api(`/api/products/${savedId}`,{cache:'no-store'});if(data.item){productDetailCache.delete(String(savedId));const index=state.products.findIndex(row=>Number(row.id)===savedId);if(index>=0)state.products[index]={...state.products[index],...data.item};else state.products.push(data.item);}}
        catch(error){if(error.status===404)state.products=state.products.filter(row=>Number(row.id)!==productId);else toast('Guardado. Recargá para ver las nuevas fotos.','error');}
        renderCategories();renderProducts();
      }
    };
    window.addEventListener('message',receive);dialog.showModal();
  }
  function bindStoreOrderGrid(grid){
    if(!grid||grid.dataset.orderBound)return;grid.dataset.orderBound='1';let drag=null;
    grid.addEventListener('pointerdown',e=>{if(state.storeOrderEditor?.saving||state.storeOrderEditor?.preparing||e.target.closest('button')||!e.target.closest('.product-media')||(e.button!==0&&e.pointerType!=='touch'))return;const card=e.target.closest('.product-card');if(!card)return;drag={card,id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};grid.setPointerCapture?.(e.pointerId);e.preventDefault();});
    grid.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;drag.moved=true;drag.card.classList.add('sorting');e.preventDefault();
      const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.product-card');if(target&&target!==drag.card&&target.parentElement===grid){const cards=[...grid.children],forward=cards.indexOf(drag.card)<cards.indexOf(target);grid.insertBefore(drag.card,forward?target.nextSibling:target);}
      if(e.clientY>window.innerHeight-64)window.scrollBy(0,18);else if(e.clientY<140)window.scrollBy(0,-18);
    });
    const finish=e=>{if(!drag||e.pointerId!==drag.id)return;const {moved,card}=drag;card.classList.remove('sorting');drag=null;if(moved)rememberStoreProductOrder();else if(e.type==='pointerup')openStoreProductProduction(card);};grid.addEventListener('pointerup',finish);grid.addEventListener('pointercancel',finish);grid.addEventListener('lostpointercapture',finish);
    grid.addEventListener('dragstart',e=>e.preventDefault());
  }
  function mergeVisibleProductOrder(fullIds,visibleIds){
    const visible=new Set(visibleIds.map(Number)),sequence=visibleIds.map(Number);let index=0;
    return fullIds.map(Number).map(id=>visible.has(id)?sequence[index++]:id);
  }
  function rememberStoreProductOrder() {
    const editor=state.storeOrderEditor,scope=state.homeCollection||'all';
    const side=state.activeSideGallery?.key===state.catalogType?state.activeSideGallery:null;
    const products=catalogAudienceProducts();
    let ids=orderedStoreProducts(side?products.filter(product=>window.SalmosHome.matchesCatalogType(product,side.key)):products,scope).map(product=>Number(product.id));
    const base=editor.orderBases.get(scope)||ids;
    for(const id of ['productGrid','orderProductGrid']){
      const visible=qsa('.product-card',qs('#'+id)).map(card=>Number(card.dataset.productId));
      ids=mergeVisibleProductOrder(ids,visible);
    }
    if(side){editor.homeDrafts.set(side.id,ids);renderStoreOrderControls();return;}
    if(ids.every((id,index)=>id===base[index])){
      editor.drafts.delete(scope);
      editor.orderBases.delete(scope);
    }else{
      editor.orderBases.set(scope,base);
      editor.drafts.set(scope,ids);
    }
    renderStoreOrderControls();
  }

  function renderStoreOrderControls() {
    const editor=state.storeOrderEditor;
    if(!editor?.enabled)return;
    const view=state.wholesaleMode?'wholesale':window.SalmosHome.isHome()?'home':'catalog';
    const target=view==='catalog'?(state.catalogType!=='all'?state.catalogType:state.homeCollection||'page'):'page';
    const position=`${view}:${target}`;
    if(position!==editor.backgroundLocation && editor.backgroundPanel){
      editor.backgroundLocation=position;
      editor.backgroundPanel.setLocation(view);
    }
    const dirty=editor.drafts.size+editor.homeDrafts.size+Number(Boolean(editor.sideGalleryDraft))+Number(editor.backgroundPanel?.dirty()||false);
    qs('#saveStoreOrder').disabled=editor.saving||!dirty;
    qs('#discardStoreOrder').disabled=editor.saving||!dirty;
    editor.backgroundPanel?.setBusy(editor.saving);
    qsa('[data-store-edit-view]').forEach(button=>{
      const active=button.dataset.storeEditView===view;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',String(active));
    });
    const title=qs('#catalogCollectionTitle')?.textContent||'Todos los productos';
    qs('#storeOrderTitle').textContent=view==='home'?'Editar portada':view==='wholesale'?'Fondos de Mayoristas':`Ordenar: ${title}`;
    qs('#storeOrderStatus').textContent=editor.saving?(editor.preparing?'Preparando las fotos…':'Guardando…'):
      `${dirty?'Tenés cambios sin guardar. ':''}${view==='wholesale'?'Elegí el fondo de página o de las fichas.':'Arrastrá las fichas o usá las flechas para moverlas.'}`;
    if(view!=='catalog')return;
    let number=0;
    for(const id of ['productGrid','orderProductGrid']){
      const cards=qsa('.product-card',qs('#'+id));
      cards.forEach((card,index)=>{
        let controls=qs('.store-order-card-controls',card);
        if(!controls){
          controls=document.createElement('div');
          controls.className='store-order-card-controls';
          qs('.product-body',card).appendChild(controls);
        }
        const name=escapeHtml(qs('.product-name',card)?.textContent||'producto');
        controls.innerHTML=`<button type="button" data-store-order-step="-1" aria-label="Mover ${name} antes" ${editor.saving||index===0?'disabled':''}>←</button>
          <span>#${++number}</span><button type="button" data-store-order-step="1" aria-label="Mover ${name} después" ${editor.saving||index===cards.length-1?'disabled':''}>→</button>
          <button type="button" class="store-order-product-background" data-store-product-background aria-label="Fondo de ${name}">Fondo</button>`;
      });
    }
  }

  async function saveStoreProductOrders() {
    const editor=state.storeOrderEditor;
    if(!editor||editor.saving)return;
    const panel=editor.backgroundPanel,backgrounds=panel?.patch()||{};
    const hasBackgrounds=panel?.dirty()||false;
    const sideGalleries=editor.sideGalleryDraft;
    const orders=Object.fromEntries([...editor.homeDrafts,...[...editor.drafts].filter(([key])=>key!=='all').map(([key,ids])=>[`collection:${key}`,ids])]);
    if(!editor.drafts.size&&!editor.homeDrafts.size&&!sideGalleries&&!hasBackgrounds)return;
    editor.saving=true;
    renderStoreOrderControls();
    try{
      if(editor.drafts.has('all')){
        const ids=editor.drafts.get('all'),baseIds=editor.orderBases.get('all')||ids;
        const saved=await api('/api/admin/products/order',{method:'PATCH',credentials:'include',redirect:'manual',body:JSON.stringify({category:'all',ids,baseIds})});
        const ranks=new Map((saved.ids||ids).map((id,index)=>[Number(id),index]));
        for(const product of state.products)if(ranks.has(Number(product.id)))product.display_order=ranks.get(Number(product.id));
        editor.drafts.delete('all');
        editor.orderBases.delete('all');
      }
      if(hasBackgrounds&&Object.values(backgrounds).some(targets=>Object.entries(targets).some(([key,modes])=>key!=='page'&&Object.values(modes).some(id=>id!==null)))){
        const legacy=state.products.filter(product=>state.storeMontageProductIds.has(Number(product.id))&&!state.storeForegroundPrepared.has(Number(product.id))&&
          product.images?.some(image=>!image.foreground_url));
        if(legacy.length){
          editor.preparing=true;
          renderStoreOrderControls();
          await prepareStoreForegrounds(legacy);
          editor.preparing=false;
        }
      }
      if(hasBackgrounds||sideGalleries||Object.keys(orders).length){
        const saved=await api('/api/admin/storefront/preferences',{method:'PATCH',credentials:'include',body:JSON.stringify({orders,...(sideGalleries?{sideGalleries}:{}),...(hasBackgrounds?{backgrounds}:{})})});
        state.config.storefrontHome=saved.home;
        if(hasBackgrounds){
          state.config.storefrontBackgrounds=saved.backgrounds;
          panel.commit(saved.backgrounds);
        }
        editor.drafts.clear();
        editor.orderBases.clear();
        editor.homeDrafts.clear();
        delete editor.sideGalleryDraft;
      }
      toast('Cambios guardados en la tienda','success');
    }catch(error){toast(`No se guardaron todos los cambios. ${error.message}`,'error');}
    finally{editor.preparing=editor.saving=false;renderProducts();}
  }

  function scopedStorefrontBackground(view,targets,theme) {
    const choices=state.config?.storefrontBackgrounds?.[view];
    for(const target of targets){
      const id=choices?.[target]?.[theme];
      if(id===0)return {asset:null,withoutBackground:true};
      if(id){
        const asset=state.config?.productBackgroundAssets?.find(item=>Number(item.id)===id);
        if(asset)return {asset};
      }
    }
    return null;
  }

  function storefrontPageBackground(view) {
    const theme=document.documentElement.dataset.theme==='light'?'light':'dark';
    const scoped=scopedStorefrontBackground(view,['page'],theme);
    if(scoped?.withoutBackground)return 'none';
    const asset=scoped?.asset||window.SalmosStorefrontVisualsAdmin.legacyBackground(state.config?.storefrontVisuals,view,'page',theme);
    return asset?.url?`url("${apiUrl(asset.url)}")`:'';
  }

  function productPhotoMedia(product,scope='catalog',group) {
    const {asset,withoutBackground}=productPhotoBackground(product,scope,group);
    return (product.images||[]).map(image=>{
      const original=apiUrl(image.original_url||image.url||'');
      const foreground=image.foreground_url?apiUrl(image.foreground_url):'';
      return {...image,original_url:original,url:(asset||withoutBackground)&&productImageAvailable(foreground)?foreground:original};
    });
  }
  async function prepareStoreForegrounds(products){
    let catalogs=null;const remaining=[...products];
    const prepare=async()=>{while(remaining.length){const product=remaining.shift(),data=await api(`/api/admin/products/${Number(product.id)}`,{credentials:'include'}),detail=data.item,project=detail?.mount?.project;
      if(project){const views=Object.entries(project.views||{}).filter(([,view])=>Number(view.baseId)>0&&Number(view.outputMediaId)>0),images=product.images||[];
        for(const [key,view] of views){const media=images.find(image=>Number(image.id)===Number(view.outputMediaId));if(!media||media.foreground_url)continue;
          catalogs??=Promise.all([api('/api/admin/mockup-assets',{credentials:'include'}),api('/api/admin/design-assets',{credentials:'include'})]);const [photos,designs]=await catalogs,base=(photos.items||[]).find(asset=>Number(asset.id)===Number(view.baseId));if(!base)throw new Error('Falta una foto base del montaje. Abrí ese producto para actualizarla.');
          const blob=await window.SalmosForeground.render({project,view,key,base,designs:designs.items||[],assetUrl:(asset,design=false)=>apiUrl(`/api/admin/${design?'design-assets':'mockup-assets'}/${Number(asset.id)}/file`)}),form=new FormData();form.append('file',new File([blob],'vista-sin-fondo.png',{type:'image/png'}));const saved=await api(`/api/admin/products/${Number(product.id)}/media/${Number(media.id)}/foreground`,{method:'POST',credentials:'include',body:form});media.foreground_url=saved.foreground_url;
        }
      }state.storeForegroundPrepared.add(Number(product.id));
    }};
    const results=await Promise.allSettled([prepare(),prepare()]);const failed=results.find(result=>result.status==='rejected');if(failed)throw failed.reason;
  }
  function productPhotoBackground(product,scope='catalog',group) {
    const home=window.SalmosHome,garment=home.isGarment(product);
    const theme=document.documentElement.dataset.theme==='light'?'light':'dark';
    const visual=state.config?.storefrontVisuals,category=`category:${product.category_slug||''}`;
    if(state.config?.storefrontBackgrounds?.[scope]){
      const selectedGroup=group||(scope==='catalog'?state.homeCollection:null);
      const audiences={hombre:'Hombre',mujer:'Mujer',kids:'Kids'};
      const productAudiences=home.audience(product);
      const audience=Object.hasOwn(audiences,selectedGroup)?selectedGroup:Object.keys(audiences).find(key=>productAudiences.includes(audiences[key]));
      const kinds=Object.keys(window.SalmosStorefrontVisualsAdmin.groups).filter(key=>!Object.hasOwn(audiences,key)&&key!=='ropa'&&home.matchesCatalogType(product,key));
      const type=scope==='catalog'&&state.catalogType!=='all'&&state.catalogType!=='ropa'&&home.matchesCatalogType(product,state.catalogType)?state.catalogType:
        selectedGroup&&!Object.hasOwn(audiences,selectedGroup)?selectedGroup.replace(/^category-/,'category:'):null;
      const targets=[`product:${product.id}`,type,category,...(garment?[audience,'ropa','people']:[...kinds,audience,'objects'])].filter(Boolean);
      const scopedChoice=scopedStorefrontBackground(scope,targets,theme);
      if(scopedChoice)return scopedChoice;
    }
    if(scope==='wholesale'){
      const asset=(garment?visual?.wholesalePeoplePhotoBackgrounds:visual?.wholesaleObjectPhotoBackgrounds)?.[theme]||null;
      return {asset,withoutBackground:!asset};
    }
    const settings=state.config?.productPhotoBackgrounds;
    const choice=window.SalmosColors.photoBackgroundFor(settings,product.category_slug,product.id);
    const specific=Object.hasOwn(settings?.products||{},String(product.id))||Object.hasOwn(settings?.categories||{},String(product.category_slug));
    const themed=(garment?visual?.peoplePhotoBackgrounds:visual?.objectPhotoBackgrounds)?.[theme]||null;
    const selected=(state.config?.productBackgroundAssets||[]).find(asset=>Number(asset.id)===choice);
    if(specific&&choice===0)return {asset:null,withoutBackground:true};
    if(specific&&selected)return {asset:selected};
    if(themed?.configured)return {asset:themed};
    if(choice===0)return {asset:null,withoutBackground:true};
    if(selected&&(!garment||!/tazas?|vasos?|mug|chop/i.test(selected.name||'')))return {asset:home.backgroundAsset(product,selected)};
    return {asset:themed};
  }

  function productBackgroundAttrs(product,scope='catalog',group) {
    const {asset,withoutBackground}=productPhotoBackground(product,scope,group);
    const image=asset?.url?`url(&quot;${escapeHtml(apiUrl(asset.url))}&quot;)`:'none';
    return `data-photo-background="${withoutBackground?'none':asset?.id||'original'}" style="--product-photo-background:${image}"`;
  }
  function filteredProducts() {
    const query=state.query.trim().toLowerCase();
    const home=window.SalmosHome;
    const items=catalogAudienceProducts().filter(product=>home.matchesCatalogType(product,state.catalogType)&&
      (!query||[product.name,product.short_description,product.category_name].some(value=>String(value||'').toLowerCase().includes(query))));
    return orderedStoreProducts(items);
  }

  function hasStorefrontPrice(product){return Number(product?.price_cents)>0;}
  function storefrontPriceLabel(product){return hasStorefrontPrice(product)?money(product.price_cents):'Consultar precio';}
  function productCard(p) {
    const media=productCollectionImages(p),first=media[0];
    const catalogKind=window.SalmosHome.isGarment(p) ? 'garment' : 'object';
    const image = first?.url
      ? `<img loading="lazy" src="${escapeHtml(first.url)}" alt="${escapeHtml(first.alt_text||p.name)}" data-catalog-framing="${catalogPhotoFraming(first)}" draggable="false">`
      : `<div class="product-placeholder">SALMOS</div>`;
    const tags = [Number(p.physical_available_stock)>0?'<span class="tag" style="font-size:9px;text-transform:none;background:#e8f0e8;color:#315c3b;border:1px solid #bfcebf;padding:3px 6px;border-radius:6px">Entrega inmediata</span>':'',p.is_new ? '<span class="tag gold">NUEVO</span>' : '', p.is_bestseller ? '<span class="tag">MÁS VENDIDO</span>' : '', hasStorefrontPrice(p)&&Number(p.available_stock)<=0 ? '<span class="tag">AGOTADO</span>' : ''].join('');
    return `<article class="product-card" data-product-id="${p.id}" data-sale-mode="${escapeHtml(p.sale_mode||'stock')}" ${catalogKind?`data-catalog-kind="${catalogKind}"`:''} ${productBackgroundAttrs(p)}>
      <div class="product-media" data-media-index="0">${image}${state.storeOrderEditor?.enabled?`<button type="button" class="product-edit-production" data-edit-store-production="${p.id}" aria-label="Editar producción y publicación de ${escapeHtml(p.name)}">Editar producción</button>`:''}${media.length>1?`<button type="button" class="product-photo-arrow previous" data-card-media-step="-1" aria-label="Foto anterior de ${escapeHtml(p.name)}">‹</button><button type="button" class="product-photo-arrow next" data-card-media-step="1" aria-label="Foto siguiente de ${escapeHtml(p.name)}">›</button><span class="product-photo-count" aria-live="polite">1 / ${media.length}</span>`:''}<div class="product-tags">${tags}</div><button class="favorite-btn ${state.auth.favoriteIds.has(Number(p.id))?'active':''}" data-favorite-product="${p.id}" aria-label="Guardar en favoritos" title="Favorito"><svg class="favorite-heart-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z" fill="currentColor"/></svg></button></div>
      <div class="product-body">
        <div class="product-name">${escapeHtml(p.name)}</div>
        <div class="price-row"><span class="price">${storefrontPriceLabel(p)}</span>${hasStorefrontPrice(p)&&p.compare_at_cents > p.price_cents ? `<span class="price-old">${money(p.compare_at_cents)}</span>` : ''}</div>
        ${state.storeOrderEditor?.enabled?'':quickCartButton(p)}
      </div>
    </article>`;
  }
  function catalogPhotoFraming(image) {
    if (image.presentation_audience==='Producto') return 'object';
    return image.presentation_audience==='Kids' || state.homeCollection==='kids' ? 'kids' : 'adult';
  }
  function productCollectionImages(product) {
    const key=state.homeCollection,home=window.SalmosHome;
    if (!['hombre','mujer','kids'].includes(key) || !home.isGarment(product)) return productCardImages(product);
    const images=home.imagesFor(product,key);
    if (images.length || window.SalmosAudience.parse(product.audience).length!==1) return images;
    return productCardImages(product).filter(image=>!image.presentation_audience && image.presentation_printed!==false);
  }
  function productMediaKey(url){try{return new URL(apiUrl(url),location.origin).href;}catch{return String(url||'');}}
  function productImageAvailable(url){return url&&!state.failedProductMedia?.has(productMediaKey(url));}
  function productCardImages(product,scope='catalog',group){const images=productPhotoMedia(product,scope,group).filter(im=>productImageAvailable(im.url)&&(!im.media_type||im.media_type==='image'));return images.length?images:productImageAvailable(product.primary_image_url)?[{url:apiUrl(product.primary_image_url),alt_text:product.name}]:[];}
  function reconcileCartImages(){
    if(!state.storeProductsLoaded)return;
    let changed=false;for(const item of state.cart){const product=state.products.find(product=>Number(product.id)===Number(item.productId)),image=product?productCardImages(product)[0]?.url||'':'';if(item.image!==image){item.image=image;changed=true;}}
    if(changed)localStorage.setItem('salmos_cart',JSON.stringify(state.cart));
  }
  function recoverOriginalProductPhoto(img){
    const failed=img.currentSrc||img.src;if(!failed)return false;const key=productMediaKey(failed);
    let original=img.dataset.originalSrc||'';
    if(!original)for(const product of [state.selectedProduct,...state.products]){if(!product)continue;const image=(product.images||[]).find(image=>image.foreground_url&&productMediaKey(image.foreground_url)===key);if(image){original=image.original_url||image.url||'';break;}}
    if(!original||productMediaKey(original)===key)return false;
    (state.failedProductMedia??=new Set()).add(key);if(!productImageAvailable(original))return false;
    img.src=apiUrl(original);img.hidden=false;
    const host=img.closest('.home-product-photo,.wholesale-product-image,.product-media,.detail-media-slide,.cart-item');if(host)host.style.setProperty('--product-photo-background','none');
    return true;
  }
  function handleStoreProductImageError(img){
    const card=img.closest('.product-card'),cart=img.closest('[data-cart-product]');
    const home=img.closest('[data-home-photo-product]'),wholesale=img.closest('[data-wholesale-photo-product]');
    if(!card&&!cart&&!home&&!wholesale)return false;
    const url=img.currentSrc||img.src;
    if(!url)return true;
    (state.failedProductMedia??=new Set()).add(productMediaKey(url));
    const id=card?.dataset.productId||cart?.dataset.cartProduct||home?.dataset.homePhotoProduct||wholesale?.dataset.wholesalePhotoProduct;
    const product=state.products.find(product=>Number(product.id)===Number(id));
    const images=product?(card?productCollectionImages(product):productCardImages(product,wholesale?'wholesale':home?'home':'catalog')):[];
    const row=home?.closest('[data-home-row]')?.dataset.homeRow||wholesale?.dataset.wholesalePhotoCollection;
    const next=home?window.SalmosHome.imageFor(product,row,'home'):
      (wholesale&&product?window.SalmosHome.imageFor(product,row,'wholesale'):null)||images[0];
    if(next){
      img.src=apiUrl(next.url);
      img.alt=next.alt_text||product.name;
      img.dataset.originalSrc=next.original_url||'';
      const edit=home?.closest('[data-home-product-card]')?.querySelector('[data-home-edit]');
      if(edit&&next.id)edit.dataset.homeMedia=String(next.id);
      if(card){
        img.dataset.catalogFraming=catalogPhotoFraming(next);
        const host=qs('.product-media',card),count=qs('.product-photo-count',card);
        if(host)host.dataset.mediaIndex='0';
        if(count)count.textContent=`1 / ${images.length}`;
      }
    }else{
      img.removeAttribute('src');
      img.hidden=true;
      img.insertAdjacentHTML('afterend','<div class="product-placeholder" role="status">Foto no disponible</div>');
    }
    if(cart)reconcileCartImages();
    return true;
  }
  function cycleProductCardMedia(button){
    const card=button.closest('.product-card'),host=qs('.product-media',card),product=state.products.find(p=>Number(p.id)===Number(card.dataset.productId));
    if(!product||!host)return;const media=productCollectionImages(product);if(media.length<2)return;
    const index=((Number(host.dataset.mediaIndex)||0)+Number(button.dataset.cardMediaStep)+media.length)%media.length;host.dataset.mediaIndex=String(index);
    const img=qs('img',host);if(img){img.src=media[index].url;img.alt=media[index].alt_text||product.name;img.dataset.catalogFraming=catalogPhotoFraming(media[index]);}
    const count=qs('.product-photo-count',host);if(count)count.textContent=`${index+1} / ${media.length}`;
  }

  function renderProducts() {
    recordStoreSection();
    window.SalmosHome?.render();
    if(!state.storeProductsLoaded)return;
    if(window.SalmosHome?.isHome()){qs('#productos')?.classList.add('hidden');qs('#porPedido')?.classList.add('hidden');renderStoreOrderControls();return;}
    if(state.wholesaleMode){window.SalmosWholesale.render();renderStoreOrderControls();return;}
    const items = filteredProducts();
    const stockItems=items.filter(p=>p.sale_mode!=='order');
    const orderItems=items.filter(p=>p.sale_mode==='order');
    const collection=window.SalmosHome.selectedName();
    const type=qs('#categoryRow [data-catalog-type].active:not([data-catalog-type="all"])')?.textContent;
    const title = (state.activeSideGallery?.key===state.catalogType?state.activeSideGallery.title:'')||[collection,type].filter(Boolean).join(' · ')||'Todos los productos';
    if(qs('#catalogCollectionTitle'))qs('#catalogCollectionTitle').textContent=state.query?`Resultados para “${state.query}”`:title;
    if(qs('#catalogCollectionCount'))qs('#catalogCollectionCount').textContent=items.length?`${items.length} ${items.length===1?'producto':'productos'}`:'Todavía no hay publicaciones en esta colección.';
    const t=qs('#productsTitle'),sub=qs('#productsSubtitle'),clear=qs('#clearFiltersBtn');
    if(t)t.textContent = state.query ? `Resultados para “${state.query}”` : title;
    if(sub)sub.textContent = items.length ? `${items.length} ${items.length === 1 ? 'producto' : 'productos'}` : 'No encontramos productos con ese filtro.';
    if(clear)clear.classList.toggle('hidden', state.catalogType==='all' && !state.query && !state.homeCollection);
    const grid=qs('#productGrid'),orderGrid=qs('#orderProductGrid'),productsSection=qs('#productos');
    const filtering=Boolean(state.query || state.homeCollection || state.catalogType!=='all');
    if(grid)grid.innerHTML = stockItems.length ? stockItems.map(productCard).join('') : (filtering?`<div class="empty-state" style="grid-column:1/-1"><strong>No encontramos productos con ese filtro.</strong>Probá otra búsqueda.</div>`:'');
    if(productsSection)productsSection.classList.toggle('hidden',!stockItems.length&&!filtering);
    if(orderGrid)orderGrid.innerHTML=orderItems.map(productCard).join('');
    qs('#porPedido')?.classList.toggle('hidden',!orderItems.length);
    renderStoreOrderControls();
  }

  function renderFeatured() {
    const section=qs('#featuredSection');if(section)section.classList.add('hidden');
    const grid=qs('#featuredGrid');if(grid)grid.innerHTML='';
  }

  const productDetailCache=new Map(),productDetailRequests=new Map();let productOpenSequence=0;
  function requestProductDetails(id){
    const key=String(id);if(productDetailRequests.has(key))return productDetailRequests.get(key);
    const request=api(`/api/products/${encodeURIComponent(key)}`).then(data=>{if(!data?.item)throw new Error('No se pudo cargar el producto.');productDetailCache.set(key,{item:data.item,at:Date.now()});productDetailCache.set(String(data.item.id),{item:data.item,at:Date.now()});return data.item;}).finally(()=>productDetailRequests.delete(key));productDetailRequests.set(key,request);return request;
  }
  function selectProductDetail(p,options){
    const preferredMediaId=Number(options.mediaId)||Number(window.SalmosHome?.imageFor(p,state.homeCollection)?.id)||0;
    state.detailMediaIndex=Math.max(0,(p.images||[]).findIndex(image=>Number(image.id)===preferredMediaId));state.selectedProduct=p;state.selectedColor=p.colors?.[0]||null;state.selectedVariantId=productUsesSizes(p)?null:firstAvailableVariant(p,state.selectedColor)?.id||null;
  }
  async function openProduct(id,options={}){
    state.selectedProductPhotoGroup=options.photoGroup||null;
    const sequence=++productOpenSequence,cached=productDetailCache.get(String(id)),fresh=cached&&Date.now()-cached.at<20000,catalog=state.products.find(product=>Number(product.id)===Number(id)||product.slug===String(id)),initial=cached?.item||catalog||{id,name:'Producto',images:[]};
    state.productDetailLoading=!fresh;state.productDetailError='';selectProductDetail(initial,options);renderProductModal();openModal('#productModal');if(options.updatePath!==false&&initial.slug)setProductPath(initial);if(fresh){recordStoreActivity('producto',Number(cached.item.id));return cached.item;}
    try{const product=await requestProductDetails(id);if(sequence!==productOpenSequence||!state.selectedProduct||!qs('#productModal').classList.contains('open'))return product;state.productDetailLoading=false;selectProductDetail(product,options);renderProductModal();if(options.updatePath!==false)setProductPath(product);recordStoreActivity('producto',Number(product.id));return product;}
    catch(error){if(sequence!==productOpenSequence||!state.selectedProduct||!qs('#productModal').classList.contains('open'))return null;state.productDetailLoading=false;state.productDetailError=error.message||'No se pudieron cargar las opciones.';renderProductModal();return null;}
  }

  async function openProductFromCurrentPath() {
    const key=currentProductPathKey();
    if(!key)return;
    const found=state.products.find(p=>productPathKey(p.slug)===key)||state.products.find(p=>productPathKey(p.name)===key);
    if(found){await openProduct(found.id,{updatePath:false});return;}
    // Si el enlace quedó viejo por un cambio de nombre, no rompemos la tienda.
    toast('Ese producto no está disponible o el enlace cambió.','error');
  }

  async function copyLink(text, successMessage='Link copiado') {
    await window.SalmosProductSharing.copyUrl(text);
    toast(successMessage, 'success');
  }

  async function fetchShareFile(url, name='salmos') {
    try {
      const res = await fetch(url, { cache:'force-cache' });
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob.type.startsWith('image/')) return null;
      const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
      return new File([blob], `${productPathSegment(name) || 'salmos'}.${ext}`, { type: blob.type });
    } catch {
      return null;
    }
  }

  const pageShareVersion = '50.40';

  async function sharePage() {
    const url=`${location.origin}/api/share/salmos?v=${pageShareVersion}`,title='SALMOS — Tienda',text='SALMOS · creer · amar · crear · remeras y más',file=state.pageShareFile;
    try{if(navigator.share){if(file&&navigator.canShare?.({files:[file]})){await navigator.share({title,text:`${text}\n${url}`,files:[file]});return;}await navigator.share({title,text,url});return;}await copyLink(url,'Link de SALMOS copiado');}
    catch(err){if(err?.name==='AbortError')return;try{await copyLink(url,'Link de SALMOS copiado');}catch{toast(url);}}
  }

  async function shareSelectedProduct() {
    const product=state.selectedProduct;if(!product)return;
    try{
      const result=await window.SalmosProductSharing.share(product,{apiBase:API});
      if(result==='copied')toast('Enlace copiado.','success');
    }catch(error){toast(error.message,'error');}
  }

  function firstAvailableVariant(p, color) {
    return (p.variants || []).find(v => v.active!==0&&(!color || v.color === color) && publicVariantStock(v) > 0) || null;
  }

  function publicVariantStock(variant){return Math.max(0,Number(variant?.available_stock??variant?.virtual_stock)||0);}
  // Enabled only by the payment server once partial-payment support is deployed.
  function stockDepositsEnabled(){return state.config?.stockDeposits===true;}
  function realAvailableStock(variant){
    const value=variant?.physical_available_stock;
    return value!==null&&value!==undefined&&Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):null;
  }
  function stockDeliveryMarkup(variants,selected,color){
    const relevant=variants.filter(v=>!color||v.color===color);
    if(!relevant.length||relevant.some(v=>realAvailableStock(v)===null))return '';
    const real=relevant.filter(v=>realAvailableStock(v)>0);
    const sizes=[...new Set(real.map(v=>normalizePublicSize(v.size)).filter(v=>v&&v!=='Único'))].sort(publicSizeOrder);
    const sized=productUsesSizes(state.selectedProduct||{});
    const ready=real.length?(sized&&sizes.length?'Disponible en '+(sizes.length===1?'talle ':'talles ')+sizes.join(', ')+' · Entrega inmediata.':'Entrega inmediata.'):'';
    const order=sized?(real.length?'En caso de necesitar otro talle, ¡hacé tu pedido! Lo tendremos listo en menos de 72 hs hábiles con una seña del 50%.':'¡Hacé tu pedido! Lo tendremos listo en menos de 72 hs hábiles con una seña del 50%.'):real.length?'':'Lista en menos de 72 hs hábiles. Pedila con una seña del 50%.';
    return '<div class="stock-note" style="text-align:center;font-size:.85em;line-height:1.45">'+(ready?'<strong>'+escapeHtml(ready)+'</strong>':'')+(order?'<div>'+escapeHtml(order)+'</div>':'')+'</div>';
  }
  // The server must use the same allocation and integer-cent rounding. No client-supplied price is trusted.
  function calculateStockDepositPlan(items,base,moto,coupon){
    if(items.some(item=>item.realAvailable===null||item.realAvailable===undefined||!Number.isSafeInteger(Number(item.realAvailable))||Number(item.realAvailable)<0))return null;
    const amounts=items.map((item,i)=>Math.max(0,Math.round(base.lines?.[i]?.finalTotalCents??item.priceCents*item.qty)));
    const initial=amounts.reduce((a,b)=>a+b,0);
    const extra=Math.min(initial,Math.max(0,Math.round(Number(moto?.motoBandProductDiscountCents||0)+Number(coupon?.productDiscountCents||0))));
    const allocations=amounts.map((value,i)=>({i,value:initial?Math.floor(extra*value/initial):0,remainder:initial?(extra*value)%initial:0}));
    let left=extra-allocations.reduce((sum,x)=>sum+x.value,0);
    for(const x of [...allocations].sort((a,b)=>b.remainder-a.remainder||a.i-b.i)){if(left>0&&x.value<amounts[x.i]){x.value++;left--;}}
    const lines=items.map((item,i)=>{
      const qty=Math.max(0,Math.trunc(Number(item.qty))),realQty=Math.min(qty,Number(item.realAvailable)),orderQty=qty-realQty,net=amounts[i]-allocations[i].value;
      const ordered=qty?Math.round(net*orderQty/qty):0,deposit=Math.ceil(ordered/2),balance=ordered-deposit;
      return {realQty,orderQty,totalCents:net,depositCents:deposit,balanceCents:balance,dueNowCents:net-balance};
    });
    const total=Math.max(0,Math.round(coupon?.totalCents??moto?.totalAfterMotoCents??base.totalCents??initial));
    const balance=lines.reduce((sum,x)=>sum+x.balanceCents,0);
    return {lines,hasOrder:lines.some(x=>x.orderQty>0),depositCents:lines.reduce((sum,x)=>sum+x.depositCents,0),balanceCents:balance,dueNowCents:Math.max(0,total-balance),totalCents:total};
  }
  function stockDepositPlan(base,moto,coupon){return calculateStockDepositPlan(state.cart,base,moto,coupon);}
  function depositRowsMarkup(plan){
    if(!plan?.hasOrder)return '';
    return '<div style="margin:10px 0 6px;padding:10px;border-radius:12px;border:1px solid color-mix(in srgb,currentColor 20%,transparent)"><p style="font-size:.88em;line-height:1.45;margin:0 0 8px">¡Preparamos tu pedido especialmente para vos! Aboná una seña del 50% de los productos por encargo y los tendremos listos en menos de 72 hs hábiles.</p><div class="total-row grand" style="font-size:1.15em"><span>Aboná ahora</span><strong>'+money(plan.dueNowCents)+'</strong></div><div class="total-row" style="font-size:.88em"><span>Al recibir tu pedido</span><strong>'+money(plan.balanceCents)+'</strong></div>'+(!stockDepositsEnabled()?'<small style="display:block;margin-top:6px">Por el momento, coordiná la seña con SALMOS.</small>':'')+'</div>';
  }
  function depositLineMarkup(line){
    if(!line)return '';
    if(!line.orderQty)return '<small>Entrega inmediata</small>';
    return '<small style="display:block;margin-top:5px;font-weight:600">'+(line.realQty?line.realQty+' para entrega inmediata · ':'')+(line.orderQty===1?'1 por encargo':line.orderQty+' por encargo')+'</small><small style="display:block;line-height:1.35">Preparamos tu modelo, color y talle con la estampa elegida.</small>';
  }
  async function refreshCartPhysicalStock(){
    const ids=[...new Set(state.cart.map(item=>Number(item.productId)))];
    const products=await Promise.all(ids.map(id=>requestProductDetails(id)));
    for(const item of state.cart){
      const variant=products.find(p=>Number(p.id)===Number(item.productId))?.variants?.find(v=>Number(v.id)===Number(item.variantId));
      item.realAvailable=realAvailableStock(variant);
      if(item.realAvailable===null)throw Error('No pudimos verificar el stock real. Volvé a intentar antes de pagar.');
      if(item.qty>publicVariantStock(variant))throw Error('Cambió la disponibilidad de '+item.name+'. Revisá tu carrito.');
    }
    saveCart(false);
  }
  function normalizePublicSize(value){const text=String(value||'').trim(),key=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();return ['unico','unica','talle unico'].includes(key)?'Único':/^[a-z0-9]+$/i.test(text)?text.toUpperCase().replace(/^2XL$/,'XXL').replace(/^3XL$/,'XXXL'):text;}
  function publicSizeOrder(a,b){
    const order=['XXS','XS','S','M','L','XL','XXL','XXXL','4XL','5XL','6XL'],key=value=>String(value).trim().toUpperCase().replace(/^2XL$/,'XXL').replace(/^3XL$/,'XXXL'),rank=value=>{const index=order.indexOf(key(value));return index<0?100:index;};
    return rank(a)-rank(b)||String(a).localeCompare(String(b),'es',{numeric:true});
  }

  function detailMediaType(item) {
    if (item?.media_type) return item.media_type === 'video' ? 'video' : 'image';
    return /\.(mp4|webm|mov|m4v|ogv)(?:$|\?)/i.test(String(item?.r2_key || item?.url || '')) ? 'video' : 'image';
  }
  function renderDetailMedia(item, productName='SALMOS') {
    if (!item?.url) return '<div class="product-placeholder">SALMOS</div>';
    if (detailMediaType(item) === 'video') return `<video class="detail-main-video" src="${escapeHtml(item.url)}" controls playsinline preload="metadata" aria-label="Video de ${escapeHtml(productName)}"></video>`;
    return `<img class="detail-main-image" src="${escapeHtml(item.url)}" alt="${escapeHtml(item.alt_text || productName)}">`;
  }
  function firstProductImage(p) {
    return (p?.images || []).find(item => detailMediaType(item) === 'image')?.url || '';
  }

  function openProductImageViewer(src, alt='SALMOS', showStoreBackground=false) {
    if (!src) return;
    let viewer=qs('#productImageViewer');
    if(!viewer){
      viewer=document.createElement('div');
      viewer.id='productImageViewer';
      viewer.className='product-image-viewer';
      document.body.appendChild(viewer);
    }
    const photo=`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`;
    viewer.innerHTML=`<button class="icon-btn product-image-viewer-close" data-close-image-viewer aria-label="Cerrar imagen">×</button>${showStoreBackground?`<div class="product-image-viewer-marble">${photo}</div>`:photo}`;
    viewer.classList.add('open');
  }

  function closeProductImageViewer(){
    const viewer=qs('#productImageViewer');
    if(viewer)viewer.classList.remove('open');
  }

  function productUsesSizes(product){
    return Boolean(product && window.SalmosHome?.isGarment(product));
  }

  function sizeGuideFor(product) {
    return productUsesSizes(product) ? window.SalmosSizeGuides.matching(product, state.config?.sizeCharts) : null;
  }

  function sizeGuideMarkup(chart) {
    return `<figure class="product-size-chart">
      <figcaption><span>SALMOS · GUÍA DE TALLES</span><strong>${escapeHtml(chart.title)}</strong></figcaption>
      <div class="product-size-chart-content">
        <img src="${window.SalmosSizeGuides.illustration(chart)}" width="1086" height="1448" loading="lazy" decoding="async" alt="Diagrama con el ancho de axila a axila y el largo desde el hombro">
        <table aria-label="Medidas en centímetros">
          <thead><tr><th scope="col">Talle</th><th scope="col">Ancho</th><th scope="col">Largo</th></tr></thead>
          <tbody>${chart.rows.map(row=>`<tr><th scope="row">${escapeHtml(row.size)}</th><td>${escapeHtml(row.width)} cm</td><td>${escapeHtml(row.height)} cm</td></tr>`).join('')}</tbody>
        </table>
      </div>
      <small>${escapeHtml(chart.notes || 'Medidas aproximadas')}</small>
    </figure>`;
  }

  function showSizeGuide(product) {
    const chart = sizeGuideFor(product);
    if (!chart) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'product-choice-dialog size-guide-dialog';
    dialog.setAttribute('aria-label', 'Guía de talles');
    dialog.innerHTML = `<div class="product-choice-head"><h3>Guía de talles</h3><button type="button" class="icon-btn" aria-label="Cerrar">×</button></div>${sizeGuideMarkup(chart)}`;
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    document.body.append(dialog);
    dialog.showModal();
  }

  function productDetailScope(){
    return state.wholesaleMode?'wholesale':window.SalmosHome.isHome()?'home':'catalog';
  }
  function productVerseMarkup(product){
    if(!product.verse_text)return '';
    const reference=product.verse_reference?`<div class="detail-verse-reference">${escapeHtml(product.verse_reference)}</div>`:'';
    return `<div class="detail-verse-centered"><div class="detail-verse-text">${escapeHtml(product.verse_text)}</div>${reference}</div>`;
  }
  function quickCartButton(product) {
    if(!hasStorefrontPrice(product))return '';
    return `<button class="quick-cart-button" type="button" data-quick-cart="${Number(product.id)}"
      title="Agregar al carrito" aria-label="Agregar ${escapeHtml(product.name)} al carrito"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i></button>`;
  }

  function renderProductModal() {
    const p = state.selectedProduct;
    if (!p) return;
    const scope=productDetailScope(),group=state.selectedProductPhotoGroup;
    const media = p.images?.length ? productPhotoMedia(p,scope,group) : [{ url: '', alt_text: p.name, media_type:'image' }];
    const guide = sizeGuideFor(p);
    if (guide) media.push({sizeGuide:guide});
    const catalogVariants = (p.variants || []).filter(v=>v.active!==0).map(v=>({...v,size:normalizePublicSize(v.size)}));
    const loading=Boolean(state.productDetailLoading),detailError=state.productDetailError||'';
    const hasPrice=hasStorefrontPrice(p);
    const availableVariants = loading||detailError||!hasPrice?[]:catalogVariants.filter(v => publicVariantStock(v) > 0);
    const activeVariant = availableVariants.find(v => v.id === Number(state.selectedVariantId)) || null;
    const colors = [...new Set(catalogVariants.map(v => v.color || '').filter((v,i,a) => a.indexOf(v) === i))];
    if (state.selectedColor && !colors.includes(state.selectedColor)) state.selectedColor = colors[0] || null;
    if (!activeVariant && !productUsesSizes(p)) {
      const fallback = firstAvailableVariant({ variants: availableVariants }, state.selectedColor);
      state.selectedVariantId = fallback?.id || null;
    }
    const selected = availableVariants.find(v => v.id === Number(state.selectedVariantId)) || null;
    const usesSizes=productUsesSizes(p);
    const attributeCells=[];

    if(usesSizes&&p.fit)attributeCells.push(`<div class="product-attribute-cell product-attribute-fit"><span class="detail-label">Corte</span><span class="attribute-static attribute-chip">${escapeHtml(p.fit)}</span></div>`);
    if(colors.length&&!loading&&!detailError)attributeCells.push(`<div class="product-attribute-cell product-attribute-color"><span class="detail-label">Color</span><div class="attribute-options">${colors.map(c=>`<button class="option compact-option ${c===state.selectedColor?'active':''}" data-color="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div></div>`);
    const modal = qs('#productModal'),previousContent=qs('.product-modal-content',modal),previousScroll=previousContent?.dataset.productId===String(p.id)?previousContent.scrollTop:0;
    modal.innerHTML = `
      <div class="product-modal-content" data-product-id="${p.id}">
      <div class="product-modal-topbar"><button class="icon-btn modal-close product-modal-close" data-close-product aria-label="Cerrar">×</button></div>
      <div class="product-detail product-detail-v4">
        <div class="detail-gallery detail-gallery-scroll" ${productBackgroundAttrs(p,scope,group)}>
          <div class="detail-media-strip" id="detailMediaStrip">${media.map((item,i)=>{
            if(item.sizeGuide)return `<div class="detail-media-slide size-guide-slide" data-slide="${i}">${sizeGuideMarkup(item.sizeGuide)}<button type="button" class="btn btn-ghost" data-detail-size-guide>Ampliar guía</button></div>`;
            return `<div class="detail-media-slide" data-slide="${i}">${renderDetailMedia(item,p.name)}</div>`;
          }).join('')}</div>
          ${media.length>1?'<button type="button" class="product-photo-arrow previous" data-detail-media-step="-1" aria-label="Foto o video anterior">‹</button><button type="button" class="product-photo-arrow next" data-detail-media-step="1" aria-label="Foto o video siguiente">›</button>':''}
          <button class="favorite-btn detail-favorite ${state.auth.favoriteIds.has(Number(p.id))?'active':''}" data-favorite-product="${p.id}" aria-label="Guardar en favoritos"><svg class="favorite-heart-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z" fill="currentColor"/></svg></button>
          ${media.length>1?`<div class="media-dots">${media.map((item,i)=>`<button type="button" data-detail-media-index="${i}" class="${i===(state.detailMediaIndex||0)?'active':''}" aria-label="${item.sizeGuide?'Ver guía de talles':'Ver imagen '+(i+1)}"></button>`).join('')}</div>`:''}
        </div>
        <div class="detail-info detail-info-v4">
          <h2>${escapeHtml(p.name)}</h2>
          <div class="price-row detail-price-centered ${p.digitalBook?.enabled&&hasPrice?'hidden':''}"><span class="price">${storefrontPriceLabel(p)}</span>${hasPrice&&p.compare_at_cents > p.price_cents ? `<span class="price-old">${money(p.compare_at_cents)}</span>` : ''}</div>
          ${window.SalmosDigital?.editionHtml(p)||''}
          ${loading?'<div class="product-detail-status" role="status">Cargando opciones…</div>':detailError?`<div class="product-detail-status" role="alert">${escapeHtml(detailError)}<button type="button" class="btn btn-ghost" data-retry-product="${escapeHtml(p.id)}">Reintentar</button></div>`:''}
          ${attributeCells.length?`<div class="product-attribute-line" aria-label="Opciones del producto">${attributeCells.join('')}</div>`:''}
          ${guide?'<button type="button" class="product-size-guide-link" data-detail-size-guide>Ver guía de talles</button>':''}
          ${!loading&&!detailError&&hasPrice?stockDeliveryMarkup(availableVariants,selected,state.selectedColor):''}
          ${productVerseMarkup(p)}
          <p class="detail-description">${escapeHtml(p.short_description || '')}</p>
          ${p.meaning_text ? `<p class="detail-description detail-meaning-plain">${escapeHtml(p.meaning_text)}</p>` : ''}
          ${!loading&&!detailError?`<div class="stock-note" style="text-align:center;font-size:.85em;line-height:1.45;margin-top:10px">${usesSizes?'¡Podés pedir la estampa que quieras en el corte y color que quieras! La preparamos para vos.':'¡Podés pedir el diseño y color que quieras! Lo preparamos para vos.'}<div><button type="button" class="btn btn-ghost" data-customize-detail style="margin-top:5px">También personalizamos</button></div></div>`:''}
          ${hasPrice&&!availableVariants.some(v=>!state.selectedColor||v.color===state.selectedColor)&&!loading&&!detailError?'<div class="stock-note" style="text-align:center"><strong>Sin stock disponible por el momento.</strong></div>':''}
        </div>
      </div>
      </div>
          <div class="detail-actions product-modal-actions">
            <button class="btn btn-ghost detail-share-inline" data-share-product type="button" title="Compartir este producto" ${p.slug?'':'disabled'}><span class="detail-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.1M8.7 13.3l6.6 4.1"/></svg></span><span>Compartir</span></button>
            ${hasPrice?`<button class="btn btn-secondary" data-add-cart ${!availableVariants.some(v=>!state.selectedColor||v.color===state.selectedColor)?'disabled':''}><span class="detail-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M3 4h2l2.4 10.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 7H6"/></svg></span><span>${p.digitalBook?.enabled?'Agregar impreso':'Agregar al carrito'}</span></button>
            <button class="btn btn-primary" data-buy-now ${!availableVariants.some(v=>!state.selectedColor||v.color===state.selectedColor)?'disabled':''}><span class="detail-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12v9H4v-9"/><path d="M2 7h20v5H2zM12 7v14"/><path d="M12 7H8.5A2.5 2.5 0 1 1 11 4.5V7Zm0 0h3.5A2.5 2.5 0 1 0 13 4.5V7Z"/></svg></span><span>${p.digitalBook?.enabled?'Comprar impreso':'Comprar ahora'}</span></button>`:
              `<a class="btn btn-primary" href="${escapeHtml(window.SalmosHome.whatsapp('Hola SALMOS, quisiera consultar el precio de '+p.name+'.'))}" target="_blank" rel="noopener noreferrer">Consultar por WhatsApp</a>`}
          </div>`;
    qs('.product-modal-content',modal).scrollTop=previousScroll;
    const strip=qs('#detailMediaStrip');
    if(strip&&media.length>1){
      const first=Math.min(media.length-1,state.detailMediaIndex||0);
      const activeIndex=()=>Math.round(strip.scrollLeft/Math.max(1,strip.clientWidth));
      requestAnimationFrame(()=>{
        if(!strip.isConnected)return;
        strip.scrollTo({left:first*strip.clientWidth,behavior:'instant'});
      });
      strip.addEventListener('scroll',()=>{
        const index=activeIndex();state.detailMediaIndex=index;
        qsa('[data-detail-media-index]',modal).forEach((dot,n)=>dot.classList.toggle('active',n===index));
      },{passive:true});
    }
  }

  let productChoiceContext=null;
  function closeProductChoice(){document.getElementById('productChoiceDialog')?.close();productChoiceContext=null;}
  function productChoice(title,body,onChoice){
    let dialog=qs('#productChoiceDialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='productChoiceDialog';dialog.className='product-choice-dialog';document.body.append(dialog);dialog.addEventListener('click',event=>{const button=event.target.closest('[data-product-choice]');if(button)productChoiceContext?.(button.dataset.productChoice);if(event.target.closest('[data-close-product-choice]')||event.target===dialog)closeProductChoice();});dialog.addEventListener('close',()=>{if(!dialog.open)productChoiceContext=null;});}
    dialog.setAttribute('aria-label',title);
    dialog.innerHTML=`<div class="product-choice-head"><h3>${escapeHtml(title)}</h3><button type="button" class="icon-btn" data-close-product-choice aria-label="Cerrar">×</button></div>${body}`;productChoiceContext=onChoice;dialog.showModal();
  }
  function remainingVariantStock(variant) {
    const reserved = state.cart.find(item => Number(item.variantId) === Number(variant.id))?.qty || 0;
    return Math.min(99, publicVariantStock(variant)) - reserved;
  }

  function addProductVariants(product, rows, {checkout=false, wholesale=false, fromDetail=false}={}) {
    if (rows.some(({variant, quantity}) => !Number.isSafeInteger(quantity) || quantity < 1 || quantity > remainingVariantStock(variant))) {
      toast('No hay disponibilidad suficiente para esa cantidad.', 'error');
      return false;
    }
    let units = 0,ordered=0;
    for (const {variant, quantity} of rows) {
      const existing = state.cart.find(item => Number(item.variantId) === Number(variant.id));
      units += quantity;
      const real=realAvailableStock(variant),prior=Number(existing?.qty)||0;if(real!==null)ordered+=Math.max(0,prior+quantity-real)-Math.max(0,prior-real);
      if (existing) {
        existing.maxStock = publicVariantStock(variant);
        existing.realAvailable = realAvailableStock(variant);
        existing.qty += quantity;
      } else {
        state.cart.push({
          productId:product.id, variantId:variant.id, name:product.name,
          color:variant.color, size:variant.size, priceCents:product.price_cents,
          qty:quantity, maxStock:publicVariantStock(variant), realAvailable:realAvailableStock(variant), image:firstProductImage(product)
        });
      }
    }
    closeProductChoice();
    saveCart();
    if (fromDetail) closeModal('#productModal');
    toast(ordered?`${ordered} por encargo · menos de 72 hs hábiles · seña del 50%`:units === 1 ? 'Producto agregado al carrito' : `${units} unidades agregadas al carrito`, 'success');
    if (checkout) startCheckout();
    else if (fromDetail && !wholesale) openCart();
    return true;
  }

  function chooseProductVariants(product, variants, quantity, options) {
    const usesSizes = productUsesSizes(product);
    const groups = [...new Set(variants.map(variant => variant.color || ''))];
    const picked = new Set();
    let currentGroup = Math.max(0, groups.indexOf(options.color || ''));
    const guide = sizeGuideFor(product);
    const type = promotionProductType(product.category_slug || product.category_name, product.fit);
    const curveRule = (state.config?.promotions || []).find(rule => rule.active !== false && rule.requireCurve &&
      (!rule.triggerType || rule.triggerType === type) &&
      (!rule.triggerProductId || Number(rule.triggerProductId) === Number(product.id)));
    const canChoose = variant => remainingVariantStock(variant) >= quantity;
    const title = usesSizes ? '¿Qué talles querés?' : 'Elegí una opción';
    const help = usesSizes ? '<small class="product-choice-wholesale-hint">Desde 5 unidades surtidas podés acceder a descuentos exclusivos. Si llevás una unidad de cada talle del mismo modelo y color, el carrito calcula el mejor descuento vigente.</small>' : '';
    const colorSelect = usesSizes && groups.length > 1 ? `<label class="field product-choice-color">Color
      <select class="select" data-size-choice-color>${groups.map((color, i) => `<option value="${i}" ${i===currentGroup?'selected':''}>${escapeHtml(color || 'Sin color')}${variants.some(v => (v.color||'')===color && canChoose(v))?'':' · sin stock'}</option>`).join('')}</select></label>` : '';
    const renderChoices = () => {
      const rows = usesSizes ? variants.filter(v => (v.color||'') === groups[currentGroup]).sort((a,b)=>publicSizeOrder(a.size,b.size)) : variants;
      const curveSizes = curveRule?.curveSizes?.length ? curveRule.curveSizes.map(normalizePublicSize) : rows.map(row=>normalizePublicSize(row.size));
      const curve = [...new Set(curveSizes)].map(size=>rows.find(variant=>normalizePublicSize(variant.size)===size && canChoose(variant)));
      const canSelectCurve = usesSizes && options.wholesale && curve.length > 1 && curve.every(Boolean);
      return `<div class="product-size-choices">${rows.map(variant => {
        const label = usesSizes ? normalizePublicSize(variant.size) || 'Único' : cartVariantLabel(variant) || 'Único';
        return `<button type="button" class="option compact-option${picked.has(variant.id)?' active':''}" data-product-choice="${Number(variant.id)}"
          aria-pressed="${picked.has(variant.id)}" ${canChoose(variant)?'':'disabled'}>${escapeHtml(label)}${realAvailableStock(variant)!==null&&canChoose(variant)?`<small style="display:block;font-size:.72em;font-weight:400">${realAvailableStock(variant)>=(quantity+(state.cart.find(x=>Number(x.variantId)===Number(variant.id))?.qty||0))?'Inmediata':'Por encargo'}</small>`:''}</button>`;
      }).join('')}</div>
      ${guide?'<button type="button" class="product-size-guide-link" data-product-choice="guide">Ver guía de talles</button>':''}
      ${canSelectCurve?'<button type="button" class="btn btn-ghost product-choose-curve" data-product-choice="curve">Elegir curva completa</button>':''}`;
    };
    const sync = dialog => {
      for (const button of qsa('.product-size-choices [data-product-choice]', dialog)) {
        const active = picked.has(Number(button.dataset.productChoice));
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      }
      qs('[data-product-choice="confirm"]', dialog).disabled = !picked.size;
      qs('[data-choice-count]', dialog).textContent = picked.size ? `${picked.size} ${picked.size === 1 ? 'seleccionado' : 'seleccionados'}` : '';
    };
    productChoice(title, `<p class="product-choice-note"><strong>${escapeHtml(product.name)}</strong><br>${usesSizes?'Tocá uno o varios talles y confirmá.':quantity > 1 ? `Agregamos ${quantity} unidades de la opción elegida.` : 'Seleccioná y confirmá.'}</p>
      ${colorSelect}<div data-size-choice-options>${renderChoices()}</div>${help}
      <div class="product-choice-confirm"><small data-choice-count role="status"></small><button type="button" class="btn btn-primary" data-product-choice="confirm" disabled>
        <i class="fa-solid fa-circle-check" aria-hidden="true"></i> Agregar al carrito</button></div>`, choice => {
      const dialog = qs('#productChoiceDialog');
      if (choice === 'guide') { showSizeGuide(product); return; }
      if (choice === 'confirm') {
        const rows = variants.filter(v=>picked.has(v.id)).map(variant=>({variant,quantity}));
        if (rows.length) addProductVariants(product, rows, options);
        return;
      }
      if (choice === 'curve') {
        const current = variants.filter(v=>(v.color||'')===groups[currentGroup] && canChoose(v));
        const sizes = curveRule?.curveSizes?.map(normalizePublicSize) || [];
        for (const variant of current) {
          if (!sizes.length || sizes.includes(normalizePublicSize(variant.size))) picked.add(variant.id);
        }
      } else {
        const id = Number(choice);
        const variant = variants.find(v=>v.id===id);
        if (!variant || !canChoose(variant)) return;
        if (picked.has(id)) picked.delete(id);
        else {
          if (!usesSizes) picked.clear();
          picked.add(id);
        }
      }
      sync(dialog);
    });
    const dialog = qs('#productChoiceDialog'), select = qs('[data-size-choice-color]', dialog);
    select?.addEventListener('change', () => {
      currentGroup = Number(select.value);
      qs('[data-size-choice-options]', dialog).innerHTML = renderChoices();
      sync(dialog);
    });
  }

  function beginProductPurchase(product, options) {
    if(!hasStorefrontPrice(product)){toast('Consultá el precio antes de comprar.','error');return;}
    const variants = (product.variants || []).filter(variant => variant.active !== 0).map(variant=>({...variant,id:Number(variant.id)}));
    const category = product.category_slug || product.category_name;
    const type = product.production_catalog?.materialType || promotionProductType(category, product.fit);
    const quantity = options.wholesale && ['cap','gorra','mug','glass'].includes(type) ? 6 : 1;
    const available = variants.filter(variant => remainingVariantStock(variant) >= quantity);
    if (!available.length) {
      toast(quantity > 1 ? 'No quedan 6 unidades disponibles del mismo producto y color.' : 'Este producto no tiene stock disponible.', 'error');
      return;
    }
    if (productUsesSizes(product)) chooseProductVariants(product, variants, 1, options);
    else if (options.fromDetail || variants.length === 1) {
      const selected = available.find(v => v.id === Number(state.selectedVariantId));
      const variant = selected || available.find(v => !options.color || v.color === options.color);
      if (variant) addProductVariants(product, [{variant,quantity}], options);
      else toast('No hay suficiente stock del color elegido.', 'error');
    } else chooseProductVariants(product, variants, quantity, options);
  }

  function addSelectedToCart(checkout=false) {
    if (!state.selectedProduct || state.productDetailLoading || state.productDetailError) return;
    beginProductPurchase(state.selectedProduct, {checkout, wholesale:Boolean(state.wholesaleMode), fromDetail:true, color:state.selectedColor});
  }

  let quickCartLoading = false;
  async function addCardToCart(button) {
    if (quickCartLoading || qs('#productChoiceDialog')?.open) return;
    const id = Number(button.dataset.quickCart);
    const summary = state.products.find(product => Number(product.id) === id);
    if (summary?.sale_mode === 'order') { openCustomOrder('clothing', summary); return; }
    const wholesale = Boolean(state.wholesaleMode);
    quickCartLoading = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      const cached = productDetailCache.get(String(id));
      const product = cached && Date.now()-cached.at < 20000 ? cached.item : await requestProductDetails(id);
      if (button.isConnected && Boolean(state.wholesaleMode) === wholesale) beginProductPurchase(product, {wholesale});
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      quickCartLoading = false;
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  }

  function cartVariantLabel(item){return [item?.color,item?.size].map(v=>String(v||'').trim()).filter(Boolean).join(' · ')}

function normalizePromotions(value){
  if(typeof value==='string'){try{value=JSON.parse(value)}catch{throw new Error('Revisá las promociones guardadas.')}}
  if(!Array.isArray(value)||value.length>50)throw new Error('Podés guardar hasta 50 promociones.');
  return value.map((r,i)=>{
    const p={id:String(r.id||`promo-${i+1}`).slice(0,80),name:String(r.name||'').trim().slice(0,100),active:![false,0,'false','0'].includes(r.active),trigger:r.trigger,threshold:Number(r.threshold),triggerProductId:Number(r.triggerProductId)||0,triggerType:String(r.triggerType||'').slice(0,50),target:r.target,targetProductId:Number(r.targetProductId)||0,targetType:String(r.targetType||'').slice(0,50),benefit:r.benefit,value:Number(r.value),basis:r.basis==='unit'?'unit':'total'};
    if(!p.name||!['amount','quantity','combination'].includes(p.trigger)||!['products','shipping','order'].includes(p.target)||!['percent','fixed','unit_price'].includes(p.benefit)||!Number.isSafeInteger(p.threshold)||p.threshold<(p.trigger==='quantity'?1:0)||!Number.isFinite(p.value)||p.value<0||!Number.isSafeInteger(p.triggerProductId)||p.triggerProductId<0||!Number.isSafeInteger(p.targetProductId)||p.targetProductId<0)throw new Error(`Revisá los campos de la promoción ${i+1}.`);
    p.requireCurve=r.requireCurve===true;p.allowAssorted=r.allowAssorted!==false;p.curveMixed=r.curveMixed!==false;p.curveSizes=[...new Set((Array.isArray(r.curveSizes)?r.curveSizes:[]).map(promotionSize).filter(Boolean))];
    if(p.requireCurve&&(!p.curveSizes.length||p.curveSizes.length>30))throw new Error('Elegí los talles de la curva mayorista.');
    if(p.trigger==='combination'){
      if(!Array.isArray(r.requirements)||!r.requirements.length||r.requirements.length>20)throw new Error('Agregá los tipos y cantidades de la combinación.');
      p.requirements=r.requirements.map(x=>({type:String(x.type||'').trim().slice(0,50),quantity:Number(x.quantity)}));
      if(p.requirements.some(x=>!x.type||x.type==='__combination__'||!Number.isSafeInteger(x.quantity)||x.quantity<1||x.quantity>10000)||new Set(p.requirements.map(x=>x.type)).size!==p.requirements.length)throw new Error('Cada tipo debe aparecer una sola vez, con una cantidad válida.');
    }
    if(p.targetType==='__combination__'&&p.trigger!=='combination')throw new Error('El beneficio sobre la combinación necesita una condición combinada.');
    if(p.benefit==='percent'&&p.value>100)throw new Error('El porcentaje no puede superar 100.');
    if(p.benefit!=='percent'&&!Number.isSafeInteger(p.value))throw new Error('Revisá el importe de la promoción.');
    if(p.benefit==='unit_price'&&p.target!=='products')throw new Error('El precio por unidad solo se aplica a productos.');
    return p;
  });
}
function promotionProductType(category='',fit=''){const c=String(category).toLowerCase(),f=String(fit).toLowerCase();if(c.includes('remera')||c.includes('shirt'))return f.includes('over')?'shirt_oversize':f.includes('crop')?'shirt_crop':'shirt_classic';if(c.includes('gorra')||c.includes('cap'))return 'cap';if(c.includes('taza')||c.includes('mug'))return 'mug';if(c.includes('vaso')||c.includes('glass'))return 'glass';if(c.includes('termo')||c.includes('thermos'))return 'thermos';return c;}
function promotionSize(value){return String(value??'').trim().toUpperCase().replace(/\s+/g,'').replace(/^2XL$/,'XXL').replace(/^3XL$/,'XXXL');}
function calculatePromotions(rules,items,shippingCostCents=0){
  const lines=items.map((x,index)=>({index,variantId:x.variantId??x.variant_id,productId:Number(x.productId??x.product_id),type:x.promotionType||promotionProductType(x.category_slug||x.category_name,x.fit),size:promotionSize(x.size),color:String(x.color||'').trim().toLowerCase(),quantity:Math.max(0,Math.floor(Number(x.quantity??x.qty)||0)),price:Math.max(0,Math.round(Number(x.priceCents??x.price_cents)||0))})),subtotal=lines.reduce((n,x)=>n+x.quantity*x.price,0),shipping=Math.max(0,Math.round(Number(shippingCostCents)||0)),candidates=[];
  const active=r=>![false,0,'false','0'].includes(r.active),typeMatches=(expected,actual)=>expected==='__garments__'?/^(shirt_|remera|chomba|buzo|hoodie|ropa|prenda)/i.test(actual):actual===expected;
  const effective=[...(rules||[])];
  for(const rule of rules||[]){
    const garment=/^(shirt_|remera|chomba|buzo|hoodie|ropa|prenda)/i.test(rule.triggerType||rule.targetType||'');
    if(active(rule)&&rule.allowAssorted!==false&&garment&&rule.trigger==='quantity'&&rule.target==='products'&&(rule.requireCurve||Number(rule.threshold)>=5))effective.push({...rule,id:String(rule.id).slice(0,65)+'-surtido',name:String(rule.name)+' · surtidos',requireCurve:false,threshold:rule.requireCurve?5:Math.max(5,Number(rule.threshold)),triggerProductId:0,triggerType:'__garments__'});
  }
  for(const rule of effective){if(!active(rule))continue;const combined=rule.trigger==='combination',requirements=rule.requirements||[],condition=lines.filter(x=>(!rule.triggerProductId||x.productId===Number(rule.triggerProductId))&&(!rule.triggerType||typeMatches(rule.triggerType,x.type)));
    if(combined){if(!requirements.length||requirements.some(r=>lines.filter(x=>x.type===r.type).reduce((n,x)=>n+x.quantity,0)<Number(r.quantity)))continue;}
    else if(!condition.length||condition.reduce((n,x)=>n+(rule.trigger==='quantity'?x.quantity:x.quantity*x.price),0)<Number(rule.threshold))continue;
    if(rule.requireCurve){const sizes=(rule.curveSizes||[]).map(promotionSize),complete=pool=>sizes.length>0&&sizes.every(size=>pool.filter(x=>x.size===size).reduce((n,x)=>n+x.quantity,0)>=1);if(rule.curveMixed===false){if(![...new Set(condition.map(x=>x.productId+'|'+x.color))].some(key=>complete(condition.filter(x=>x.productId+'|'+x.color===key))))continue;}else if(!complete(condition))continue;}
    let targets=lines.filter(x=>(!rule.targetProductId||x.productId===Number(rule.targetProductId))&&(!rule.targetType||(rule.targetType==='__combination__'?requirements.some(r=>r.type===x.type):typeMatches(rule.targetType,x.type))));if(rule.requireCurve&&rule.curveMixed===false&&rule.target==='products'){const sizes=rule.curveSizes.map(promotionSize),valid=new Set(condition.map(x=>x.productId+'|'+x.color).filter(key=>sizes.every(size=>condition.some(x=>x.productId+'|'+x.color===key&&x.size===size&&x.quantity>0))));targets=targets.filter(x=>valid.has(x.productId+'|'+x.color));}const base=rule.target==='shipping'?shipping:rule.target==='order'?subtotal+shipping:targets.reduce((n,x)=>n+x.quantity*x.price,0),quantity=targets.reduce((n,x)=>n+x.quantity,0);
    let discount=rule.benefit==='unit_price'?targets.reduce((n,x)=>n+Math.max(0,x.price-Number(rule.value))*x.quantity,0):rule.benefit==='percent'?Math.round(base*Number(rule.value)/100):Number(rule.value)*(rule.target==='products'&&rule.basis==='unit'?quantity:1);discount=Math.max(0,Math.min(base,Math.round(discount)||0));if(!discount)continue;
    candidates.push({rule,discount,targets:rule.target==='order'?lines:targets,shipping:rule.target!=='products',product:rule.target!=='shipping'});
  }
  // Pick the largest compatible discount without applying two offers to the same item or shipping charge.
  const masks=new Map();for(const c of candidates){let mask=c.shipping?1n<<BigInt(lines.length):0n;if(c.product)for(const x of c.targets)mask|=1n<<BigInt(x.index);const key=mask.toString(),old=masks.get(key);if(!old||c.discount>old.discount)masks.set(key,{...c,mask});}
  const options=[...masks.values()].sort((a,b)=>b.discount-a.discount||String(a.rule.id).localeCompare(String(b.rule.id))),suffix=new Array(options.length+1).fill(0);for(let i=options.length-1;i>=0;i--)suffix[i]=suffix[i+1]+options[i].discount;
  let best=0,chosen=[],used=0n;for(const c of options)if(!(used&c.mask)){used|=c.mask;best+=c.discount;chosen.push(c);}const memo=new Map();
  const search=(i,mask,total,selected)=>{if(total+suffix[i]<=best)return;if(i===options.length){best=total;chosen=[...selected];return;}const key=i+':'+mask.toString(),prior=memo.get(key);if(prior!==undefined&&prior>=total)return;memo.set(key,total);const c=options[i];if(!(mask&c.mask)){selected.push(c);search(i+1,mask|c.mask,total+c.discount,selected);selected.pop();}search(i+1,mask,total,selected);};search(0,0n,0,[]);
  const discounts=lines.map(()=>0);let pd=0,sd=0;const applied=[];
  for(const c of chosen){const productBase=c.targets.reduce((n,x)=>n+x.quantity*x.price,0),productPart=c.product?Math.min(c.discount,productBase):0,shippingPart=c.shipping?Math.min(shipping-sd,c.discount-productPart):0;if(!productPart&&!shippingPart)continue;
    let left=productPart;const eligible=c.targets.filter(x=>x.quantity*x.price>0);eligible.forEach((x,i)=>{const raw=c.rule.benefit==='unit_price'&&c.rule.target==='products'?Math.max(0,x.price-Number(c.rule.value))*x.quantity:Math.floor(productPart*x.quantity*x.price/Math.max(1,productBase));const amount=Math.min(left,x.quantity*x.price,i===eligible.length-1?left:raw);discounts[x.index]+=amount;left-=amount;});if(left)for(const x of eligible){const room=x.quantity*x.price-discounts[x.index],extra=Math.min(left,room);discounts[x.index]+=extra;left-=extra;if(!left)break;}pd+=productPart;sd+=shippingPart;applied.push(c.rule);}
  return {id:applied.map(x=>x.id).join(',')||null,label:applied.map(x=>x.name).join(' + '),applied:applied.map(x=>x.id),productDiscountCents:pd,shippingDiscountCents:sd,totalDiscountCents:pd+sd,subtotalCents:subtotal,finalSubtotalCents:subtotal-pd,finalShippingCostCents:shipping-sd,totalCents:subtotal+shipping-pd-sd,lines:lines.map(x=>({index:x.index,variantId:x.variantId,quantity:x.quantity,originalUnitCents:x.price,originalTotalCents:x.price*x.quantity,discountCents:discounts[x.index],finalTotalCents:x.price*x.quantity-discounts[x.index],finalUnitCents:x.quantity?(x.price*x.quantity-discounts[x.index])/x.quantity:x.price}))};
}


  function renderCart() {
    reconcileCartImages();
    const count = state.cart.reduce((n, x) => n + x.qty, 0);
    const badge = qs('#cartBadge');
    badge.textContent = count;
    badge.classList.toggle('hidden', count === 0);
    const items = qs('#cartItems');
    const base=cartPromotion(cartShippingAmount()),moto=applyMotoBandDiscount(base),plan=stockDepositPlan(base,moto,null),linePrices=cartPromotion(0).lines||[];
    if (!state.cart.length) {
      items.innerHTML = '<div class="empty-state"><strong>Tu carrito está vacío.</strong>Agregá un producto para comenzar.</div>';
    } else {
      items.innerHTML = state.cart.map((x,i) => `<div class="cart-item" data-cart-product="${Number(x.productId)}">
        ${state.storeProductsLoaded&&x.image ? `<img class="cart-thumb" src="${escapeHtml(x.image)}" alt="">` : '<div class="cart-thumb product-placeholder">S</div>'}
        <div class="cart-meta"><strong>${escapeHtml(x.name)}</strong>${cartVariantLabel(x)?`<small>${escapeHtml(cartVariantLabel(x))}</small>`:''}${depositLineMarkup(plan?.lines[i])}<div class="qty"><button data-qty="-1" data-index="${i}">−</button><b>${x.qty}</b><button data-qty="1" data-index="${i}">+</button></div></div>
        <div class="cart-price15"><strong>${money(linePrices[i]?.finalUnitCents??x.priceCents)} <span>/ u</span></strong>${(linePrices[i]?.discountCents||0)>0?`<del>${money(x.priceCents)} / u</del>`:''}<small>Subtotal (${x.qty}): ${money(linePrices[i]?.finalTotalCents??x.priceCents*x.qty)}</small></div>
        <button class="cart-remove" data-remove="${i}" aria-label="Eliminar">×</button>
      </div>`).join('');
    }
    renderCartShippingCarry();
    window.SalmosHome?.refreshContactLinks();window.SalmosWholesale?.render();
    qs('#checkoutBtn').disabled = !state.cart.length;
  }
  function cartPromotion(shipping=0){return calculatePromotions(state.config?.promotions||[],state.cart.map(x=>{const product=state.products.find(p=>Number(p.id)===Number(x.productId));return {...x,category_slug:product?.category_slug||product?.category_name||'',fit:product?.fit||''}}),shipping)}
  function applyMotoBandDiscount(promotion){
    const quote=state.shippingQuotes?.moto,rule=quote?.bandDiscount,active=state.shipping.method==='moto'||state.shippingQuoteCarry;
    if(!active||!rule)return {...promotion,motoBandDiscountCents:0,motoBandDiscountLabel:'',totalAfterMotoCents:promotion.totalCents};
    const base=Math.max(0,Number(promotion.totalCents)||0),raw=rule.type==='percent'?Math.round(base*Number(rule.value||0)/100):Math.round(Number(rule.value||0)*100),discount=Math.min(base,Math.max(0,raw)),productDiscount=Math.min(discount,Number(promotion.finalSubtotalCents)||0),shippingDiscount=Math.min(discount-productDiscount,Number(promotion.finalShippingCostCents)||0);
    return {...promotion,motoBandDiscountCents:productDiscount+shippingDiscount,motoBandProductDiscountCents:productDiscount,motoBandShippingDiscountCents:shippingDiscount,motoBandDiscountLabel:quote.discountLabel||`Descuento por tramo de motomensajería`,finalSubtotalAfterMotoCents:Math.max(0,promotion.finalSubtotalCents-productDiscount),finalShippingAfterMotoCents:Math.max(0,promotion.finalShippingCostCents-shippingDiscount),totalAfterMotoCents:Math.max(0,base-productDiscount-shippingDiscount)};
  }
  function cartShippingAmount(){
    const method=state.shipping.method,cents=Math.max(0,Math.round(Number(state.shipping.costCents)||0));
    if(!state.cart.length||!cents||['pickup','via_cargo'].includes(method))return 0;
    const quoteBelongsToMethod=(method==='moto'&&Boolean(state.shipping.address))||(method==='correo'&&Boolean(state.deliveryAddress?.selected));
    const carriedQuote=state.shippingQuoteCarry&&(!method||method==='moto'||method==='correo');
    return quoteBelongsToMethod||carriedQuote?cents:0;
  }
  function renderCartShippingCarry() {
    const shipping=cartShippingAmount(),basePromotion=cartPromotion(shipping),p=applyMotoBandDiscount(basePromotion),via=state.shipping.method==='via_cargo',pickup=state.shipping.method==='pickup';
    const depositPlan=stockDepositPlan(basePromotion,p,null),subtotal=cartSubtotal(),discountCents=Math.min(subtotal+shipping,Math.max(0,Math.round(Number(basePromotion.totalDiscountCents)||0)+Number(p.motoBandDiscountCents||0))),totalCents=Math.max(0,subtotal+shipping-discountCents);
    qs('#cartSubtotal').textContent=money(subtotal);
    const cost=qs('#cartShippingCost');if(cost)cost.textContent=state.shipping.method==='manual'?'A cotizar con SALMOS':via?'A cotizar · pago separado':shipping?money(shipping):pickup?'Gratis':'A coordinar';
    const total=qs('#cartTotal');if(total)total.textContent=money(totalCents);
    const label=qs('#cartTotalLabel');if(label)label.textContent=via?'Total de productos':shipping||pickup?'Total de la compra':'Total sin envío';
    const totalRow=total?.closest('.total-row');if(totalRow)totalRow.classList.toggle('grand',!depositPlan?.hasOrder);
    const discountRow=qs('#cartPromotion');if(discountRow){const rows=[];if(basePromotion.totalDiscountCents)rows.push(`<span>${escapeHtml(basePromotion.label)}</span><strong>− ${money(basePromotion.totalDiscountCents)}</strong>`);if(p.motoBandDiscountCents)rows.push(`<span>${escapeHtml(p.motoBandDiscountLabel)}</span><strong>− ${money(p.motoBandDiscountCents)}</strong>`);discountRow.hidden=!rows.length;discountRow.innerHTML=rows.join('');}
    const address=qs('#cartShippingAddress');if(address)address.textContent=shipping?state.shipping.address||'':'';
    let breakdown=qs('#cartStockDepositBreakdown');if(!breakdown&&total){breakdown=document.createElement('div');breakdown.id='cartStockDepositBreakdown';total.closest('.total-row')?.after(breakdown);}
    if(breakdown)breakdown.innerHTML=depositRowsMarkup(depositPlan);
    const checkout=qs('#checkoutBtn');if(checkout)checkout.textContent=depositPlan?.hasOrder?'Encargar mi pedido':'Continuar compra';
  }
  function cartSubtotal() { return state.cart.reduce((sum, x) => sum + x.priceCents * x.qty, 0); }
  function openCart() { renderCart(); qs('#cartDrawer').classList.add('open'); qs('#drawerBackdrop').classList.add('open'); document.body.classList.add('no-scroll'); refreshCartPhysicalStock().catch(error=>toast(error.message,'error')); }
  function closeCart() { qs('#cartDrawer').classList.remove('open'); qs('#drawerBackdrop').classList.remove('open'); document.body.classList.remove('no-scroll'); }

  function openModal(sel) { qs(sel).classList.add('open'); qs('#modalBackdrop').classList.add('open'); document.body.classList.add('no-scroll'); }
  function closeModal(sel) { qs(sel).classList.remove('open'); if(sel==='#customOrderModal') releaseCustomFilePreviews(); if(sel==='#productModal'){closeProductChoice();state.selectedProduct=null;state.selectedColor=null;state.selectedVariantId=null;clearProductPath();} if (!qsa('.modal.open').length) { qs('#modalBackdrop').classList.remove('open'); document.body.classList.remove('no-scroll'); } }

  async function startCheckout() {
    if (!state.cart.length) return;
    try{await refreshCartPhysicalStock();if(!stockDepositsEnabled()&&state.cart.some(item=>item.qty>item.realAvailable)){toast('El pago de señas está temporalmente pausado. No se cobrará el total de un encargo. Consultá con SALMOS.','error');return;}}catch(error){toast(error.message,'error');return;}
    closeCart();
    state.checkoutQuoteOnly = false;
    state.checkoutStep = 1;
    const keepQuotedShipping = state.shippingQuoteCarry && state.shipping.method === 'moto' && state.shipping.address && Number.isFinite(Number(state.shipping.lat)) && Number.isFinite(Number(state.shipping.lng));
    if (!keepQuotedShipping) restoreLastShipping({activateMoto:false,allowQuote:true});
    state.coupon = null;
    renderCheckout();
    openModal('#checkoutModal');
  }

  function startShippingQuote() {
    if(window.SalmosHome?.manualCorreoShipping){window.SalmosHome.openShipping();return;}
    closeCart();
    state.checkoutQuoteOnly = true;
    state.checkoutStep = 2;
    const restored=restoreLastShipping({activateMoto:true,allowQuote:true});
    if(!restored) state.shipping = { method: null, costCents: 0, distanceKm: null, address: null, lat: null, lng: null, quoteId: null, correo: null };
    state.coupon = null;
    renderCheckout();
    openModal('#checkoutModal');
  }

  function renderCheckout() {
    qsa('.step', qs('#checkoutModal')).forEach((el, i) => el.classList.toggle('active', i < state.checkoutStep));
    if (state.checkoutStep === 1) renderCheckoutCustomer();
    else if (state.checkoutStep === 2) renderCheckoutShipping();
    else renderCheckoutSummary();
  }

  function renderCheckoutCustomer() {
    qs('#checkoutContent').innerHTML = `
      <h2>Tus datos</h2><div class="checkout-sub">Solo lo necesario para preparar y coordinar tu pedido.</div>
      ${state.auth.user?`<div class="notice account-checkout-note">✓ Comprando con ${escapeHtml(state.auth.user.email||'tu cuenta de Google')}. Este pedido aparecerá en Mi cuenta.</div>`:`<div class="notice account-checkout-note">Podés comprar sin cuenta. <button class="link-action inline-link" id="checkoutGoogleBtn">Ingresar con Google</button> para sincronizar carrito, favoritos y pedidos.</div>`}
      <div class="form-grid">
        <div class="field full"><label>Nombre y apellido</label><input class="input" id="customerName" autocomplete="name" value="${escapeHtml(state.customer.name)}"></div>
        <div class="field"><label>WhatsApp</label><input class="input" id="customerPhone" inputmode="tel" autocomplete="tel" placeholder="11 1234 5678" value="${escapeHtml(state.customer.phone)}"></div>
        <div class="field"><label>Email</label><input class="input" id="customerEmail" type="email" autocomplete="email" placeholder="opcional" value="${escapeHtml(state.customer.email)}"></div>
      </div>
      <div class="checkout-actions"><span></span><button class="btn btn-primary" id="toShippingBtn">Continuar</button></div>`;
  }

  function deliveryProvinceName(code=''){
    const list=state.config?.shipping?.correo?.provinces||[];
    return list.find(p=>String(p.code)===String(code))?.name||'';
  }
  function deliveryReady(){const d=state.deliveryAddress||{};return Boolean(d.selected&&d.provinceCode&&d.formattedAddress&&Number.isFinite(Number(d.lat))&&Number.isFinite(Number(d.lng)));}
  function saveDeliveryAddress(){try{localStorage.setItem('salmos_delivery_address',JSON.stringify(state.deliveryAddress||{}))}catch{}}
  function resetDeliveryQuotes(){
    state.deliveryQuoteRequest=null;state.deliveryQuotesPending=false;
    state.shippingQuotes={moto:null,correoHome:null,correoAgency:null};
    state.shipping.costCents=0;state.shipping.distanceKm=null;state.shipping.quoteId=null;state.correoLastParcel=null;
    state.correoAgencies=[];state.correoAgencyArea=null;
    if(state.shipping.correo){state.shipping.correo.agencyId='';state.shipping.correo.agencyName='';state.shipping.correo.selectedAgency=null;state.correoAgenciesError='';}
  }
  function deliveryAreaKey(d={}){return `${d.provinceCode||''}|${d.locality||''}|${d.postalCode||''}`.toLowerCase()}
  function paintDeliveryLocalitySuggestions(){const h=qs('#deliveryLocalitySuggestions');if(!h)return;h.innerHTML=(state.deliveryLocalitySuggestions||[]).map((x,i)=>`<button type="button" class="correo-suggestion" data-delivery-locality="${i}"><strong>${escapeHtml(x.name)}</strong>${x.department?`<small>${escapeHtml(x.department)}</small>`:''}</button>`).join('');}
  async function fetchDeliveryLocalities(value){const q=String(value||'').trim(),d=state.deliveryAddress||{};if(q.length<2||!d.provinceCode){state.deliveryLocalitySuggestions=[];paintDeliveryLocalitySuggestions();return}const seq=++state.deliveryLocalitySeq;const data=await api('/api/geo/localities',{method:'POST',body:JSON.stringify({input:q,provinceCode:d.provinceCode,provinceName:correoProvinceQueryName(d.provinceCode)})});if(seq!==state.deliveryLocalitySeq)return;state.deliveryLocalitySuggestions=data.items||[];paintDeliveryLocalitySuggestions();}
  function deliveryQuoteKey(d=state.deliveryAddress||{}){
    return `${localDayKey()}|${Number(d.lat).toFixed(5)}|${Number(d.lng).toFixed(5)}|${normalizeSearch(d.formattedAddress||'')}`;
  }
  const deliveryMotoRequests=new Map();
  async function deliveryMotoQuote(d){
    const day=localDayKey(),key=deliveryQuoteKey(d),cache=loadJSON('salmos_moto_quotes_v2',{});
    if(cache.day===day&&cache.quotes?.[key])return cache.quotes[key];
    if(deliveryMotoRequests.has(key))return deliveryMotoRequests.get(key);
    const run=(async()=>{
      const saved=readLastShipping();
      const same=saved&&saved.pricingVersion===2&&saved.quotedDay===day&&Number(saved.costCents)>0&&normalizeSearch(saved.address)===normalizeSearch(d.formattedAddress)&&Math.abs(Number(saved.lat)-Number(d.lat))<.00001&&Math.abs(Number(saved.lng)-Number(d.lng))<.00001;
      const quote=same?{distanceKm:saved.distanceKm,costCents:Number(saved.costCents),quoteId:saved.quoteId||null,bandDiscount:saved.bandDiscount||null}:await api('/api/shipping/moto/quote',{method:'POST',body:JSON.stringify({destination:{lat:Number(d.lat),lng:Number(d.lng),address:d.formattedAddress}})});
      const latest=loadJSON('salmos_moto_quotes_v2',{}),quotes=latest.day===day?latest.quotes||{}:{};
      quotes[key]=quote;
      try{localStorage.setItem('salmos_moto_quotes_v2',JSON.stringify({day,quotes:Object.fromEntries(Object.entries(quotes).slice(-20))}))}catch{}
      return quote;
    })();
    deliveryMotoRequests.set(key,run);
    try{return await run}finally{if(deliveryMotoRequests.get(key)===run)deliveryMotoRequests.delete(key)}
  }
  async function autoQuoteDeliveryOptions(){
    if(!deliveryReady()||state.pendingDeliveryCorrection||state.deliveryQuoteRequest)return;
    const d={...state.deliveryAddress},key=deliveryQuoteKey(d),motoEnabled=state.config?.shipping?.moto?.enabled!==false,correoEnabled=Boolean(state.config?.shipping?.correo?.enabled);
    const needMoto=motoEnabled&&!state.shippingQuotes?.moto,needCorreo=correoEnabled&&!state.shippingQuotes?.correoHome;
    if(!needMoto&&!needCorreo)return;
    const run={key};state.deliveryQuoteRequest=run;state.deliveryQuotesPending=true;syncDeliveryToShipping();renderCheckoutShippingPriceOnly();
    const results={},tasks=[];
    if(needMoto)tasks.push((async()=>{
      try{results.moto=await deliveryMotoQuote(d)}catch(err){results.moto={error:err.message||'No pudimos calcular el envío.',status:err.status||0}}
    })());
    if(needCorreo)tasks.push((async()=>{
      try{
        const items=state.cart.map(i=>({productId:i.productId,variantId:i.variantId,quantity:i.qty||1})),subtotalCents=state.cart.reduce((sum,i)=>sum+(Number(i.priceCents)||0)*(Number(i.qty)||1),0);
        const data=await api('/api/shipping/correo/quote',{method:'POST',body:JSON.stringify({deliveryType:'homeDelivery',items,subtotalCents})});
        results.correoHome={costCents:Number(data.costCents)||0,quoteId:data.quoteId||null,parcel:data.parcel||null};
      }catch(err){results.correoHome={error:err.message||'No pudimos calcular el envío.',status:err.status||0}}
    })());
    await Promise.allSettled(tasks);
    if(state.deliveryQuoteRequest!==run)return;
    state.deliveryQuoteRequest=null;state.deliveryQuotesPending=false;
    if(!deliveryReady()||state.pendingDeliveryCorrection||key!==deliveryQuoteKey())return;
    Object.assign(state.shippingQuotes,results);
    if(Number.isFinite(Number(results.moto?.queriesRemaining)))state.shippingQueriesRemaining=Number(results.moto.queriesRemaining);
    const q=state.shipping.method==='moto'?state.shippingQuotes.moto:state.shipping.method==='correo'&&(state.shipping.correo?.deliveryType||'homeDelivery')==='homeDelivery'?state.shippingQuotes.correoHome:null;
    if(q){state.shipping.costCents=Number(q.costCents)||0;state.shipping.quoteId=q.quoteId||null;if(state.shipping.method==='moto')state.shipping.distanceKm=q.distanceKm;}
    renderCheckoutShipping();
  }
  function commitDeliveryAddress(proposed){
    clearTimeout(state.deliverySuggestTimer);state.deliverySuggestSeq++;state.deliveryLocalitySeq++;state.deliveryValidationSeq=(state.deliveryValidationSeq||0)+1;
    state.deliveryAddress=proposed;state.pendingDeliveryCorrection=null;state.deliveryMapPreview=null;state.deliveryArea=null;
    state.deliverySuggestions=[];state.deliveryLocalitySuggestions=[];
    resetDeliveryQuotes();syncDeliveryToShipping();saveDeliveryAddress();saveLastShipping({withQuote:false,carry:false});renderCheckoutShipping();
  }
  function deliveryQuoteLabel(q,enabled=true){
    if(Number(q?.costCents)>0)return money(q.costCents);
    if(q?.error)return q.status===429?'Límite diario':'No disponible';
    return enabled&&state.deliveryQuotesPending?'Calculando…':'—';
  }
  function renderDeliveryQuoteStatus(){
    const host=qs('#deliveryQuoteStatus');if(!host)return;
    host.innerHTML=deliveryReady()&&!state.pendingDeliveryCorrection&&state.shippingQuotes?.moto?.error?`<div class="notice delivery-quote-error" role="status"><strong>Motomensajería:</strong> ${escapeHtml(state.shippingQuotes.moto.error)}</div>`:'';
  }
  function refreshDeliveryAddressStatus(){
    const host=qs('#deliveryAddressStatus');if(host)host.innerHTML='<small class="field-help">Confirmá la dirección editada para actualizar localidad, código postal y costo de envío.</small>';
    qs('#deliveryConfirmedBadge')?.remove();
    if(state.deliveryMapMarkers)state.deliveryMapMarkers.forEach(marker=>marker.setMap?.(null));
    state.deliveryMapMarkers=[];
    const mapStatus=qs('#deliveryMapStatus');if(mapStatus)mapStatus.textContent='Dirección editada. Confirmala para actualizar el punto del mapa.';
    renderDeliveryQuoteStatus();
  }

  async function resolveDeliveryArea(force=false){
    const d=state.deliveryAddress||{},provinceCode=String(d.provinceCode||''),provinceName=deliveryProvinceName(provinceCode);
    if(!provinceCode)throw new Error('Elegí la provincia.');
    const key=deliveryAreaKey(d);
    if(!force&&state.deliveryArea?.key===key&&hasCorreoCoords(state.deliveryArea?.lat,state.deliveryArea?.lng))return state.deliveryArea;
    const postal=String(d.postalCode||'').trim().toUpperCase(),locality=String(d.locality||'').trim();
    if(!postal&&!locality){
      const fixed=CORREO_PROVINCE_MAP[provinceCode];
      if(fixed){state.deliveryArea={key,formattedAddress:provinceName,provinceName,state:provinceCode,lat:fixed.lat,lng:fixed.lng,zoom:fixed.zoom,locality:'',postalCode:'',viewport:null};return state.deliveryArea;}
    }
    const query=postal||locality||provinceName;
    const data=await api('/api/geo/resolve-area',{method:'POST',body:JSON.stringify({query,provinceCode,provinceName:correoProvinceQueryName(provinceCode),postalCode:postal||''})});
    state.deliveryArea={...data,key,state:provinceCode,provinceName:provinceName||data.provinceName||'',locality:locality||data.locality||'',postalCode:postal||data.postalCode||''};
    return state.deliveryArea;
  }
  function paintDeliverySuggestions(){
    const host=qs('#deliveryAddressSuggestions');if(!host)return;
    host.innerHTML=(state.deliverySuggestions||[]).map((x,i)=>`<button type="button" class="correo-suggestion" data-delivery-suggestion="${i}"><strong>${escapeHtml(x.mainText||x.text)}</strong>${x.secondaryText?`<small>${escapeHtml(x.secondaryText)}</small>`:''}${x.kind==='street'?'<small class="correo-suggestion-hint">Elegí la calle y agregá la altura</small>':''}</button>`).join('');
  }
  async function fetchDeliverySuggestions(value){
    const q=String(value||'').trim(),d=state.deliveryAddress||{};if(q.length<2||!d.provinceCode){state.deliverySuggestions=[];paintDeliverySuggestions();return}
    const seq=++state.deliverySuggestSeq;
    const area=await resolveDeliveryArea().catch(()=>null);if(seq!==state.deliverySuggestSeq||!area)return;
    const data=await api('/api/geo/autocomplete',{method:'POST',body:JSON.stringify({input:q,area,provinceCode:d.provinceCode,provinceName:correoProvinceName(d.provinceCode),postalCode:d.postalCode||''})});
    if(seq!==state.deliverySuggestSeq)return;
    state.deliverySuggestions=data.items||[];paintDeliverySuggestions();
  }
  function syncDeliveryToShipping(){
    const d=state.deliveryAddress||{},ca=state.shipping.correo||{deliveryType:'homeDelivery'};
    const agency=state.shipping.method==='correo'&&ca.deliveryType==='agency';
    if(deliveryReady()){
      const home={label:d.formattedAddress,formattedAddress:d.formattedAddress,lat:Number(d.lat),lng:Number(d.lng),address:d.correoAddress||null};
      state.shipping.correo={...ca,state:d.provinceCode||ca.state||'',postalCode:d.postalCode||'',inputAddress:d.formattedAddress,homeSelection:home,address:agency?(ca.selectedAgency?.location||null):(d.correoAddress||null)};
      if(!agency){state.shipping.address=d.formattedAddress;state.shipping.lat=Number(d.lat);state.shipping.lng=Number(d.lng);}
      else if(ca.selectedAgency){const a=ca.selectedAgency;state.shipping.address=correoAgencyAddress(a);state.shipping.lat=hasCorreoCoords(a.location?.latitude,a.location?.longitude)?Number(a.location.latitude):null;state.shipping.lng=hasCorreoCoords(a.location?.latitude,a.location?.longitude)?Number(a.location.longitude):null;}
      else{state.shipping.address=null;state.shipping.lat=null;state.shipping.lng=null;}
    }
  }
  function correoAgencyAddress(a={}){return [a.agencyName,[a.location?.streetName,a.location?.streetNumber].filter(Boolean).join(' '),a.location?.cityName,a.location?.zipCode].filter(Boolean).join(' · ');}
  function activeCorreoAgency(){const ca=state.shipping.correo;return state.shipping.method==='correo'&&ca?.deliveryType==='agency'&&ca.agencyId?ca.selectedAgency||null:null;}

  async function confirmDeliveryAddress(candidate=null){
    const d={...(state.deliveryAddress||{})},addressKey=JSON.stringify(state.deliveryAddress),validationSeq=state.deliveryValidationSeq=(state.deliveryValidationSeq||0)+1;if(!d.provinceCode)throw new Error('Elegí la provincia.');
    let raw=String(candidate?.text||d.addressInput||'').trim();
    if(raw.length<3)throw new Error('Escribí la dirección.');
    if(candidate?.kind==='street'&&!/\b\d{1,6}[A-Za-z]?\b/.test(raw)){
      d.addressInput=`${candidate.streetName||candidate.mainText||raw} `;d.selected=false;state.deliveryAddress=d;state.deliverySuggestions=[];paintDeliverySuggestions();const input=qs('#deliveryAddressInput');if(input){input.value=d.addressInput;input.focus();input.setSelectionRange(input.value.length,input.value.length)}return false;
    }
    if(!/\b\d{1,6}[A-Za-z]?\b/.test(raw))throw new Error('Agregá la altura para confirmar la dirección.');
    const provinceName=deliveryProvinceName(d.provinceCode),locality=String(d.locality||'').trim();
    const full=[raw,locality,provinceName,'Argentina'].filter(Boolean).join(', ');
    const data=await api('/api/geo/validate-address',{method:'POST',body:JSON.stringify({address:full,placeId:candidate?.placeId||'',provinceCode:d.provinceCode,postalCode:''})});
    if(validationSeq!==state.deliveryValidationSeq||addressKey!==JSON.stringify(state.deliveryAddress))return false;
    const loc=data.geocode?.location||{},lat=Number(loc.latitude??loc.lat),lng=Number(loc.longitude??loc.lng);
    if(!Number.isFinite(lat)||!Number.isFinite(lng))throw new Error('No pudimos ubicar esa dirección.');
    const ca=data.correoAddress||{},actualLocality=ca.cityName||locality,actualPostal=String(ca.zipCode||(d.postalCodeSource==='manual'?d.postalCode:'')||'').trim().toUpperCase();
    const proposed={...d,provinceName:provinceName,locality:actualLocality,addressInput:[ca.streetName,ca.streetNumber].filter(Boolean).join(' ')||data.formattedAddress||raw,postalCode:actualPostal,postalCodeSource:'resolved',formattedAddress:data.formattedAddress||raw,lat,lng,selected:true,correoAddress:ca};
    if(locality&&actualLocality&&normalizeSearch(locality)!==normalizeSearch(actualLocality)){state.pendingDeliveryCorrection=proposed;state.deliveryMapPreview={lat,lng,formattedAddress:proposed.formattedAddress};renderCheckoutShipping();return false;}
    commitDeliveryAddress(proposed);return true;
  }
  async function chooseDeliverySuggestion(index){
    const item=state.deliverySuggestions[Number(index)];if(!item)return false;
    if(item.kind==='street')return confirmDeliveryAddress(item);
    return confirmDeliveryAddress(item);
  }
  async function renderDeliveryMap(){
    const el=qs('#deliveryMap');if(!el)return;
    try{await ensurePlacesLibrary()}catch{return}
    if(!window.google?.maps?.Map)return;
    const d=state.deliveryAddress||{};let center={lat:-34.6037,lng:-58.3816},zoom=5;
    if(state.deliveryMapPreview&&hasCorreoCoords(state.deliveryMapPreview.lat,state.deliveryMapPreview.lng)){center={lat:Number(state.deliveryMapPreview.lat),lng:Number(state.deliveryMapPreview.lng)};zoom=16}else if(deliveryReady()){center={lat:Number(d.lat),lng:Number(d.lng)};zoom=16}
    else if(hasCorreoCoords(state.deliveryArea?.lat,state.deliveryArea?.lng)){center={lat:Number(state.deliveryArea.lat),lng:Number(state.deliveryArea.lng)};zoom=Number(state.deliveryArea.zoom)||12}
    const map=new google.maps.Map(el,{center,zoom,mapTypeControl:false,streetViewControl:false,fullscreenControl:true,gestureHandling:'greedy'});state.deliveryMap=map;state.deliveryMapMarkers=[];
    const bounds=new google.maps.LatLngBounds();let points=0;
    const add=(pos,opts={})=>{const m=new google.maps.Marker({map,position:pos,title:opts.title||'',label:opts.label||undefined});if(opts.onClick)m.addListener('click',opts.onClick);state.deliveryMapMarkers.push(m);bounds.extend(pos);points++;return m};
    if(state.deliveryMapPreview&&hasCorreoCoords(state.deliveryMapPreview.lat,state.deliveryMapPreview.lng))add({lat:Number(state.deliveryMapPreview.lat),lng:Number(state.deliveryMapPreview.lng)},{title:'Dirección encontrada'});else if(deliveryReady())add({lat:Number(d.lat),lng:Number(d.lng)},{title:'Tu domicilio'});
    if(state.shipping.method==='correo'&&(state.shipping.correo?.deliveryType||'homeDelivery')==='agency'){
      for(const a of state.correoAgencies||[]){const lat=Number(a.location?.latitude),lng=Number(a.location?.longitude);if(!hasCorreoCoords(lat,lng))continue;const paq=/paq/i.test(String(a.agencyName||''));add({lat,lng},{title:a.agencyName||'',label:paq?'P':'C',onClick:()=>selectCorreoAgency(a.agencyId).catch(err=>toast(err.message,'error'))});}
      if(points>1)map.fitBounds(bounds,70);
    }
    const status=qs('#deliveryMapStatus');if(status)status.textContent=activeCorreoAgency()?`Sucursal elegida: ${correoAgencyAddress(activeCorreoAgency())}`:state.deliveryMapPreview?`Revisá este punto: ${state.deliveryMapPreview.formattedAddress}`:deliveryReady()?`Domicilio confirmado: ${d.formattedAddress}`:state.deliveryArea?.formattedAddress?`Zona: ${state.deliveryArea.formattedAddress}`:'Elegí provincia y dirección para confirmar el punto.';
  }
  function sharedDeliveryPanel(){
    const home=state.deliveryAddress||{},agency=activeCorreoAgency(),loc=agency?.location||{},d=agency?{...home,locality:loc.cityName||'',addressInput:[loc.streetName,loc.streetNumber].filter(Boolean).join(' '),postalCode:loc.zipCode||'',formattedAddress:correoAgencyAddress(agency)}:{...home,addressInput:home.selected&&home.correoAddress?.streetName?[home.correoAddress.streetName,home.correoAddress.streetNumber].filter(Boolean).join(' '):home.addressInput},conf=state.config?.shipping?.correo||{},provinces=Array.isArray(conf.provinces)?conf.provinces:[];
    const options=['<option value="">Provincia *</option>',...provinces.map(x=>`<option value="${escapeHtml(x.code)}" ${String(d.provinceCode||'')===String(x.code)?'selected':''}>${escapeHtml(x.name)}</option>`)].join('');
    return `<section class="shared-delivery-panel"><div class="shared-delivery-head"><div><strong>${agency?'Sucursal elegida':'Tu domicilio de entrega'}</strong><small>${agency?'La dirección se completó con la sucursal. Al volver a domicilio recuperás tus datos.':'Confirmá la dirección para consultar la motomensajería disponible en tu zona.'}</small></div>${deliveryReady()?'<span class="mini-pill success" id="deliveryConfirmedBadge">CONFIRMADO</span>':''}</div><div class="shared-delivery-workspace"><div class="shared-delivery-fields"><div class="delivery-field-grid">
      <div class="field"><label>Provincia *</label><select class="select" id="deliveryProvinceSelect" ${agency?'disabled':''}>${options}</select></div>
      <div class="field"><label>Localidad</label><input class="input" id="deliveryLocalityInput" ${agency?'readonly':''} autocomplete="off" value="${escapeHtml(d.locality||'')}" placeholder="Escribí la localidad"><div class="correo-suggestions locality-suggestions" id="deliveryLocalitySuggestions"></div></div>
      <div class="field full delivery-address-field"><label>Dirección *</label><div class="delivery-address-action"><input class="input" id="deliveryAddressInput" ${agency?'readonly':''} autocomplete="off" value="${escapeHtml(d.addressInput||'')}" placeholder="Calle y altura"><button class="btn btn-secondary" id="confirmDeliveryAddressBtn" type="button" ${agency?'disabled':''}>Confirmar</button></div><div class="correo-suggestions" id="deliveryAddressSuggestions"></div></div>
      <div class="field"><label>Código postal</label><input class="input" id="deliveryPostalInput" ${agency?'readonly':''} autocomplete="postal-code" value="${escapeHtml(d.postalCode||'')}" placeholder="Opcional"></div>
    </div><div id="deliveryAddressStatus">${state.pendingDeliveryCorrection?`<div class="notice delivery-correction-notice"><strong>La dirección encontrada pertenece a otra localidad.</strong><br>${escapeHtml(state.pendingDeliveryCorrection.formattedAddress)}<br><small>Revisá el punto en el mapa. Si es correcto, actualizamos automáticamente localidad y código postal.</small><div class="delivery-correction-actions"><button class="btn btn-ghost" type="button" id="cancelDeliveryCorrectionBtn">Corregir datos</button><button class="btn btn-primary" type="button" id="acceptDeliveryCorrectionBtn">Sí, usar esta dirección</button></div></div>`:deliveryReady()?`<div class="address-confirm"><strong>${agency?'Dirección de la sucursal':'Dirección confirmada'}</strong><br>${escapeHtml(d.formattedAddress)}</div>`:'<small class="field-help">Provincia y dirección son obligatorias. Localidad y código postal ayudan a afinar las sugerencias.</small>'}</div></div><aside class="shared-delivery-map-card"><div class="correo-map" id="deliveryMap"></div><div class="correo-map-status" id="deliveryMapStatus"></div><small class="field-help">Corroborá visualmente que el punto sea correcto antes de elegir el envío.</small></aside></div></section>`;
  }

  function renderCheckoutShipping() {
    const pc=state.config||{},pickupEnabled=Boolean(pc.shipping?.pickup?.enabled),motoEnabled=pc.shipping?.moto?.enabled!==false;
    if(!state.shipping.method||state.shipping.method==='correo')state.shipping={...state.shipping,method:'manual',costCents:0,quoteId:null};
    const manual=state.shipping.method==='manual';
    qs('#checkoutContent').innerHTML=`<h2>Entrega</h2><div class="checkout-sub">Elegí cómo querés recibir tu pedido.</div>
      <div class="shipping-options">
        <button type="button" class="shipping-card ${manual?'active':''}" data-shipping="manual"><span class="shipping-icon">📦</span><span class="shipping-copy"><strong>Envío a coordinar</strong><small>Consultá el costo con SALMOS</small></span><span class="shipping-price">A cotizar</span></button>
        ${motoEnabled?`<button type="button" class="shipping-card ${state.shipping.method==='moto'?'active':''}" data-shipping="moto"><span class="shipping-icon">🏍️</span><span class="shipping-copy"><strong>Motomensajería</strong><small>Según tu zona · entrega coordinada</small></span><span class="shipping-price">${deliveryQuoteLabel(state.shippingQuotes?.moto,true)}</span></button>`:''}
        ${pickupEnabled?`<button type="button" class="shipping-card ${state.shipping.method==='pickup'?'active':''}" data-shipping="pickup"><span class="shipping-icon">📍</span><span class="shipping-copy"><strong>Retiro en SALMOS</strong><small>${escapeHtml(pc.shipping.pickup.address||'Coordinar retiro')}</small></span><span class="shipping-price">Gratis</span></button>`:''}
        ${pc.shipping?.viaCargo?.enabled?`<button type="button" class="shipping-card ${state.shipping.method==='via_cargo'?'active':''}" data-shipping="via_cargo"><span class="shipping-icon">🚚</span><span class="shipping-copy"><strong>Vía Cargo</strong><small>A coordinar · envío separado</small></span><span class="shipping-price">A cotizar</span></button>`:''}
      </div>
      ${manual?window.SalmosHome.manualDeliveryForm():state.shipping.method==='moto'?sharedDeliveryPanel():''}
      <div id="deliveryQuoteStatus"></div><div id="shippingDetail"></div>
      <div class="checkout-actions"><button class="btn btn-ghost" id="backCustomerBtn">Atrás</button>${manual?'':`<button class="btn btn-primary" id="toSummaryBtn" ${canContinueShipping()?'':'disabled'}>Continuar</button>`}</div>`;
    window.SalmosHome.refreshContactLinks();
    renderShippingDetail();
    if(state.shipping.method==='moto'){
      renderDeliveryQuoteStatus();paintDeliverySuggestions();paintDeliveryLocalitySuggestions();
      setTimeout(()=>{resolveDeliveryArea().catch(()=>{}).finally(()=>renderDeliveryMap().catch(()=>{}))},0);
      if(deliveryReady()&&!state.pendingDeliveryCorrection&&!state.deliveryQuotesPending&&!state.shippingQuotes?.moto)setTimeout(()=>autoQuoteDeliveryOptions().catch(()=>{state.deliveryQuotesPending=false;}),0);
    }
    renderCartShippingCarry();
  }

  function canContinueShipping(){
    if(state.shipping.method==='manual'||state.shipping.method==='correo')return false;
    if(state.shipping.method==='pickup')return true;
    if(state.shipping.method==='via_cargo'){const v=state.shipping.viaCargo;return Boolean(state.config?.shipping?.viaCargo?.enabled&&v?.destination?.trim().length>=3&&v.acceptSeparatePayment);}
    return Boolean(state.shipping.method&&Number(state.shipping.costCents)>0&&(state.shipping.method!=='correo'||state.shipping.correo?.deliveryType!=='agency'||state.shipping.correo?.agencyId));
  }
  function renderViaCargoDetail(host){
    const v=state.shipping.viaCargo||{};host.innerHTML=`<section class="via-cargo-detail"><h3>Vía Cargo</h3><p>${escapeHtml(state.config?.shipping?.viaCargo?.instructions||'Coordinamos el despacho por WhatsApp.')}</p><div class="form-grid"><label class="field">Localidad y provincia de destino<input class="input" id="viaCargoDestination" value="${escapeHtml(v.destination||'')}" placeholder="Ej.: Córdoba, Córdoba"></label><label class="field">Entrega<select class="select" id="viaCargoDeliveryType"><option value="agency" ${v.deliveryType!=='home'?'selected':''}>A agencia</option><option value="home" ${v.deliveryType==='home'?'selected':''}>A domicilio</option></select></label><label class="field">Agencia preferida / dirección (opcional)<input class="input" id="viaCargoAgency" value="${escapeHtml(v.agency||'')}" placeholder="Lo podemos coordinar por WhatsApp"></label></div><div class="admin-actions"><a class="btn btn-ghost" href="https://viacargo.com.ar/" target="_blank" rel="noopener">Cotizador y agencias de Vía Cargo</a></div><label class="via-cargo-accept"><input type="checkbox" id="viaCargoAccept" ${v.acceptSeparatePayment?'checked':''}>Entiendo que el envío se cotiza y abona por separado; no está incluido en el pago de los productos.</label></section>`;
  }
  function syncViaCargoFields(){const v=state.shipping.viaCargo??={};v.destination=qs('#viaCargoDestination')?.value?.trim()||'';v.agency=qs('#viaCargoAgency')?.value?.trim()||'';v.deliveryType=qs('#viaCargoDeliveryType')?.value||'agency';v.acceptSeparatePayment=Boolean(qs('#viaCargoAccept')?.checked);state.shipping.address=v.destination;const next=qs('#toSummaryBtn');if(next)next.disabled=!canContinueShipping();}

  function renderShippingDetail() {
    const host=qs('#shippingDetail');if(!host)return;
    host.innerHTML='';
    if(state.shipping.method==='via_cargo'){renderViaCargoDetail(host);return;}
    if(state.shipping.method!=='correo')return;
    syncDeliveryToShipping();
    const ca=state.shipping.correo||{deliveryType:'homeDelivery'},agency=ca.deliveryType==='agency';
    let body='';
    if(agency){
      body=`<div class="correo-agency-tools"><p class="muted">Tocá una sucursal en el mapa o en la lista para completar su dirección.</p><button class="btn btn-ghost" type="button" id="loadCorreoAgenciesBtn" ${!deliveryReady()||state.correoAgenciesLoading?'disabled':''}>${state.correoAgenciesLoading?'Buscando…':'Actualizar sucursales'}</button></div><div class="correo-agency-list">${state.correoAgenciesLoading?'<div class="notice">Consultando sucursales cercanas…</div>':state.correoAgencies.length?state.correoAgencies.map(a=>`<button type="button" class="correo-agency-card ${String(ca.agencyId)===String(a.agencyId)?'active':''}" data-correo-agency="${escapeHtml(a.agencyId)}"><strong>${escapeHtml(a.agencyName)}</strong><small>${escapeHtml([a.location?.streetName,a.location?.streetNumber,a.location?.cityName,a.location?.zipCode].filter(Boolean).join(' '))}</small>${a.distanceKm!=null&&Number.isFinite(Number(a.distanceKm))?`<small class="agency-distance">A ${Number(a.distanceKm).toFixed(1)} km aprox.</small>`:''}</button>`).join(''):`<div class="notice">${!deliveryReady()?'Confirmá tu domicilio para buscar sucursales cercanas.':state.correoAgenciesError?'El listado de sucursales de Correo Argentino todavía no está disponible. Podés elegir entrega a domicilio.':'No hay sucursales disponibles para esta zona por el momento. Podés elegir entrega a domicilio.'}</div>`}</div>`;
    }
    host.innerHTML=`<div class="correo-delivery-options"><div class="correo-delivery-tabs" aria-label="Entrega de Correo Argentino"><button type="button" data-correo-delivery="homeDelivery" aria-pressed="${!agency}" class="btn ${agency?'btn-ghost':'btn-primary active'}">A domicilio</button><button type="button" data-correo-delivery="agency" aria-pressed="${agency}" class="btn ${agency?'btn-primary active':'btn-ghost'}">A sucursal</button></div>${body}<div id="correoQuoteHost"></div></div>`;
    renderCorreoQuote();renderCheckoutShippingPriceOnly();
  }

  function renderCorreoQuote(){
    const host=qs('#correoQuoteHost');if(!host)return;
    const ca=state.shipping.correo||{},q=ca.deliveryType==='agency'?state.shippingQuotes?.correoAgency:state.shippingQuotes?.correoHome;
    host.innerHTML=q?.error?`<div class="notice">${escapeHtml(q.error)}</div>`:'';
  }

  async function quoteCorreoShipping(){
    if(window.SalmosHome?.manualCorreoShipping)throw new Error('Consultá el envío con SALMOS por WhatsApp.');
    const ca=state.shipping.correo||{},deliveryType=ca.deliveryType||'homeDelivery',agencyId=ca.agencyId||'',addressKey=JSON.stringify(state.deliveryAddress);
    if(!deliveryReady())throw new Error('Primero confirmá el domicilio.');
    if(deliveryType==='agency'&&!agencyId)throw new Error('Elegí una sucursal o punto PAQ.AR.');
    const items=state.cart.map(i=>({productId:i.productId,variantId:i.variantId,quantity:i.qty||1})),subtotalCents=state.cart.reduce((sum,i)=>sum+(Number(i.priceCents)||0)*(Number(i.qty)||1),0);
    const data=await api('/api/shipping/correo/quote',{method:'POST',body:JSON.stringify({deliveryType,agencyId,items,subtotalCents})});
    if(addressKey!==JSON.stringify(state.deliveryAddress))return data;
    const key=deliveryType==='agency'?'correoAgency':'correoHome',quote={costCents:Number(data.costCents)||0,quoteId:data.quoteId||null,parcel:data.parcel||null,agencyId};
    state.shippingQuotes[key]=quote;
    if(state.shipping.method==='correo'&&(state.shipping.correo.deliveryType||'homeDelivery')===deliveryType&&(deliveryType!=='agency'||state.shipping.correo.agencyId===agencyId)){state.shipping.costCents=quote.costCents;state.shipping.quoteId=quote.quoteId;state.correoLastParcel=quote.parcel;}
    renderCorreoQuote();renderCheckoutShippingPriceOnly();return data;
  }

  function renderCheckoutShippingPriceOnly(){
    const correo=qs('[data-shipping="correo"] .shipping-price'),moto=qs('[data-shipping="moto"] .shipping-price'),ca=state.shipping.correo||{};
    const cq=ca.deliveryType==='agency'?state.shippingQuotes?.correoAgency:state.shippingQuotes?.correoHome;
    if(correo)correo.textContent=cq?.costCents?money(cq.costCents):(cq?.error?'No disponible':'—');
    if(moto)moto.textContent=deliveryQuoteLabel(state.shippingQuotes?.moto,state.config?.shipping?.moto?.enabled!==false);renderDeliveryQuoteStatus();
    const next=qs('#toSummaryBtn');if(next)next.disabled=!canContinueShipping();
  }
  function correoProvinceName(code=''){
    const list=state.config?.shipping?.correo?.provinces||[];return list.find(p=>String(p.code)===String(code))?.name||'';
  }
  const CORREO_PROVINCE_MAP={
    A:{lat:-24.7821,lng:-65.4232,zoom:7},B:{lat:-36.6769,lng:-60.5588,zoom:6},C:{lat:-34.6037,lng:-58.3816,zoom:11},D:{lat:-33.3017,lng:-66.3378,zoom:7},E:{lat:-31.7747,lng:-60.4956,zoom:7},F:{lat:-29.4131,lng:-66.8558,zoom:7},G:{lat:-27.7834,lng:-64.2642,zoom:7},H:{lat:-26.5858,lng:-60.9540,zoom:7},J:{lat:-30.8654,lng:-68.8895,zoom:7},K:{lat:-28.4696,lng:-65.7852,zoom:7},L:{lat:-37.8957,lng:-65.0958,zoom:7},M:{lat:-34.6299,lng:-68.5831,zoom:7},N:{lat:-26.9377,lng:-54.4342,zoom:7},P:{lat:-24.8949,lng:-59.9324,zoom:7},Q:{lat:-38.9516,lng:-68.0591,zoom:7},R:{lat:-40.8261,lng:-63.0266,zoom:7},S:{lat:-31.5855,lng:-60.7238,zoom:7},T:{lat:-26.8083,lng:-65.2176,zoom:8},U:{lat:-43.2934,lng:-65.1115,zoom:7},V:{lat:-54.8019,lng:-68.3030,zoom:7},W:{lat:-28.7743,lng:-57.8012,zoom:7},X:{lat:-31.4201,lng:-64.1888,zoom:7},Y:{lat:-23.3201,lng:-65.7593,zoom:7},Z:{lat:-48.7737,lng:-69.1917,zoom:6}
  };
  function correoProvinceQueryName(code=''){
    if(String(code)==='C')return 'Ciudad Autónoma de Buenos Aires';
    if(String(code)==='B')return 'Provincia de Buenos Aires';
    return correoProvinceName(code);
  }
  function correoProvinceCodeFromName(name=''){
    const raw=normalizeSearch(name);
    if(!raw)return '';
    if(raw.includes('ciudad autonoma de buenos aires')||raw==='caba'||raw.includes('capital federal'))return 'C';
    if(raw.includes('provincia de buenos aires')||raw==='buenos aires province')return 'B';
    const n=raw.replace(/^provincia de /,'').replace(/^ciudad autonoma de /,'');
    const list=state.config?.shipping?.correo?.provinces||[];
    const hit=list.find(p=>{const pn=normalizeSearch(p.name).replace(/^provincia de /,'').replace(/^ciudad autonoma de /,'');return pn===n || n.includes(pn) || pn.includes(n)});
    return hit?.code||'';
  }
  function validCorreoPostal(value=''){return /^[A-Za-z]?\d{4}[A-Za-z]{0,3}$/.test(String(value||'').replace(/\s+/g,''));}
  function hasCorreoCoords(lat,lng){return lat!==null&&lat!==undefined&&lat!==''&&lng!==null&&lng!==undefined&&lng!==''&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lng));}
  function googleAddressPart(components=[],type=''){
    const c=(components||[]).find(x=>(x.types||[]).includes(type));return c?.long_name||c?.longText||'';
  }
  function correoAreaKey(ca={}){
    return `${ca.state||''}|${String(ca.postalCode||'').trim().toUpperCase()}`;
  }
  function correoHomeReference(ca={}){
    const h=ca.homeSelection||null;
    return h&&hasCorreoCoords(h.lat,h.lng)?h:null;
  }
  function setCorreoPreviewFromReference(ref){
    if(ref&&hasCorreoCoords(ref.lat,ref.lng)) state.correoMapPreview={lat:Number(ref.lat),lng:Number(ref.lng),label:ref.label||ref.formattedAddress||'Domicilio ingresado'};
    else state.correoMapPreview=null;
  }
  function syncCorreoFilterControls(){
    const ca=state.shipping.correo||{},ready=Boolean(ca.state||validCorreoPostal(ca.postalCode||''));
    const province=qs('#correoProvinceSelect');if(province&&ca.state)province.value=ca.state;
    const home=qs('#correoAddressInput');if(home)home.disabled=!ready;
    const ref=qs('#correoAgencyReferenceInput');if(ref)ref.disabled=!ready;
  }
  function paintCorreoAddressSuggestions(){
    const host=qs('#correoAddressSuggestions');if(!host)return;
    host.innerHTML=state.correoAddressSuggestions.map((x,i)=>`<button type="button" class="correo-suggestion" data-correo-address-suggestion="${i}"><strong>${escapeHtml(x.mainText||x.text)}</strong>${x.secondaryText?`<small>${escapeHtml(x.secondaryText)}</small>`:''}${x.kind==='street'?'<small class="correo-suggestion-hint">Elegí la calle y después escribí la altura</small>':''}</button>`).join('');
  }
  async function resolveCorreoFilterArea(force=false){
    const ca=state.shipping.correo||{},postal=String(ca.postalCode||'').trim().toUpperCase(),province=correoProvinceQueryName(ca.state);
    if(!ca.state&&!postal)throw new Error('Elegí una provincia o escribí un código postal.');
    if(postal&&!validCorreoPostal(postal))throw new Error('Escribí un código postal argentino válido.');
    const key=correoAreaKey(ca);
    if(!force&&state.correoFilterArea?.key===key&&hasCorreoCoords(state.correoFilterArea?.lat,state.correoFilterArea?.lng))return state.correoFilterArea;

    // Provincia sola: movimiento inmediato del mapa, sin pedir geocodificación al navegador.
    if(ca.state&&!postal){
      const fixed=CORREO_PROVINCE_MAP[String(ca.state)]||null;
      if(fixed){
        state.correoFilterArea={key,formattedAddress:correoProvinceName(ca.state)||province,lat:fixed.lat,lng:fixed.lng,locality:'',postalCode:'',provinceName:correoProvinceName(ca.state)||province,state:ca.state,viewport:null,zoom:fixed.zoom,scope:'province'};
        return state.correoFilterArea;
      }
    }

    // Todo lo demás se resuelve en el Worker con la clave backend. Esto evita depender de
    // Geocoding en la clave pública del navegador.
    const data=await api('/api/geo/resolve-area',{method:'POST',body:JSON.stringify({
      query:postal||province,provinceCode:ca.state||'',provinceName:province,postalCode:postal||''
    })});
    if(!ca.state&&data.state)ca.state=data.state;
    state.shipping.correo=ca;
    state.correoFilterArea={...data,key,query:postal||province,postalCode:postal||data.postalCode||'',state:ca.state||data.state||'',provinceName:province||data.provinceName||''};
    return state.correoFilterArea;
  }
  async function previewCorreoAddress(text){
    const q=String(text||'').trim();
    const ca=state.shipping.correo||{};
    if(q.length<2){
      const home=correoHomeReference(ca);
      if(ca.deliveryType==='agency'&&home)setCorreoPreviewFromReference(home);else state.correoMapPreview=null;
      await renderCorreoMap();return null;
    }
    const area=await resolveCorreoFilterArea();
    try{
      const data=await api('/api/geo/autocomplete',{method:'POST',body:JSON.stringify({input:q,area,provinceCode:ca.state||'',provinceName:correoProvinceName(ca.state),postalCode:ca.postalCode||''})});
      const first=(data.items||[]).find(x=>x?.location&&hasCorreoCoords(x.location.lat,x.location.lng));
      if(first){state.correoMapPreview={lat:Number(first.location.lat),lng:Number(first.location.lng),label:first.text||first.mainText||q};await renderCorreoMap();return state.correoMapPreview;}
    }catch{}
    return null;
  }
  async function fetchCorreoSuggestions(kind,input){
    const q=String(input||'').trim();if(kind!=='home')return;
    const seq=++state.correoSuggestSeq;
    if(q.length<2){state.correoAddressSuggestions=[];state.correoMapPreview=null;paintCorreoAddressSuggestions();await renderCorreoMap().catch(()=>{});return;}
    const area=await resolveCorreoFilterArea();
    const ca=state.shipping.correo||{};
    const data=await api('/api/geo/autocomplete',{method:'POST',body:JSON.stringify({input:q,area,provinceCode:ca.state||'',provinceName:correoProvinceName(ca.state),postalCode:ca.postalCode||''})});
    if(seq!==state.correoSuggestSeq)return;
    state.correoAddressSuggestions=(data.items||[]).slice(0,20);
    const first=state.correoAddressSuggestions.find(x=>x?.location&&hasCorreoCoords(x.location.lat,x.location.lng));
    state.correoMapPreview=first?{lat:Number(first.location.lat),lng:Number(first.location.lng),label:first.text||first.mainText||q}:null;
    paintCorreoAddressSuggestions();
    await renderCorreoMap().catch(()=>{});
  }
  async function chooseCorreoHomeSuggestion(index){
    const item=state.correoAddressSuggestions[Number(index)];if(!item)return false;
    const ca=state.shipping.correo||{};
    if(item.kind==='street'){
      const street=String(item.streetName||item.mainText||'').trim();if(!street)return false;
      ca.inputAddress=`${street} `;ca.address=null;ca.homeSelection=null;state.shipping.correo=ca;state.correoAddressSuggestions=[];state.correoMapPreview=null;paintCorreoAddressSuggestions();
      const el=qs('#correoAddressInput');if(el){el.value=ca.inputAddress;el.focus();try{el.setSelectionRange(el.value.length,el.value.length)}catch{}}
      await renderCorreoMap().catch(()=>{});return false;
    }
    const province=correoProvinceName(ca.state),postal=String(ca.postalCode||'').trim();
    let a=null,lat=null,lng=null,displayAddress=String(item.text||item.mainText||'').trim();
    if(item.provider==='georef'&&item.addressData&&item.location&&hasCorreoCoords(item.location.lat,item.location.lng)){
      a={...item.addressData};lat=Number(item.location.lat);lng=Number(item.location.lng);
    }else{
      const data=await api('/api/geo/validate-address',{method:'POST',body:JSON.stringify({address:item.text||item.mainText||'',placeId:item.placeId||'',provinceCode:ca.state||'',provinceName:province,postalCode:postal})});
      a=data.correoAddress||{};lat=Number(data.geocode?.location?.latitude??data.geocode?.location?.lat);lng=Number(data.geocode?.location?.longitude??data.geocode?.location?.lng);displayAddress=data.formattedAddress||displayAddress;
    }
    if(!a?.streetName||!a?.streetNumber||!a?.cityName)throw new Error('Esa opción no tiene calle, altura y localidad completas. Elegí otra dirección.');
    const stateCode=String(a.state||ca.state||'').toUpperCase();if(ca.state&&stateCode&&stateCode!==String(ca.state))throw new Error('Esa dirección pertenece a otra provincia.');
    if(!hasCorreoCoords(lat,lng))throw new Error('No pudimos ubicar esa dirección en el mapa. Elegí otra sugerencia.');
    let finalZip=postal||a.zipCode||'';
    if(!finalZip){
      try{const rev=await api('/api/geo/reverse',{method:'POST',body:JSON.stringify({lat,lng})});finalZip=String(rev?.postalCode||'').trim();}catch{}
    }
    if(!finalZip){
      try{const checked=await api('/api/geo/validate-address',{method:'POST',body:JSON.stringify({address:displayAddress,provinceCode:ca.state||stateCode,provinceName:province})});finalZip=String(checked?.correoAddress?.zipCode||'').trim();}catch{}
    }
    if(!finalZip)throw new Error('No pudimos obtener automáticamente el código postal de esa dirección. Podés escribirlo manualmente o elegir otra sugerencia.');
    const correoAddress={streetName:String(a.streetName),streetNumber:String(a.streetNumber),cityName:String(a.cityName),state:stateCode||ca.state,zipCode:finalZip,floor:'',department:''};
    const homeSelection={label:displayAddress,formattedAddress:displayAddress,lat,lng,address:correoAddress};
    state.shipping.address=displayAddress;state.shipping.lat=lat;state.shipping.lng=lng;state.shipping.costCents=0;state.shipping.quoteId=null;state.correoLastParcel=null;state.correoAddressSuggestions=[];state.correoMapPreview=null;state.shipping.correo={...ca,state:ca.state||stateCode,postalCode:postal||finalZip,deliveryType:'homeDelivery',inputAddress:displayAddress,address:correoAddress,homeSelection};
    await quoteCorreoShipping();renderShippingDetail();return true;
  }

  async function loadCorreoAgencies(){
    if(!deliveryReady())return;
    const d={...state.deliveryAddress},key=JSON.stringify(state.deliveryAddress);
    state.correoAgenciesLoading=true;state.correoAgenciesError='';renderShippingDetail();
    try{
      const data=await api(`/api/shipping/correo/agencies?stateId=${encodeURIComponent(d.provinceCode)}&postalCode=${encodeURIComponent(d.postalCode||'')}&lat=${encodeURIComponent(d.lat)}&lng=${encodeURIComponent(d.lng)}`);
      if(key!==JSON.stringify(state.deliveryAddress))return;
      state.correoAgencies=Array.isArray(data.items)?data.items:[];
      const ca=state.shipping.correo||{};
      if(ca.agencyId&&!state.correoAgencies.some(a=>String(a.agencyId)===String(ca.agencyId))){ca.agencyId='';ca.agencyName='';ca.selectedAgency=null;delete state.shippingQuotes.correoAgency;if(ca.deliveryType==='agency'){state.shipping.costCents=0;state.shipping.quoteId=null;}syncDeliveryToShipping();}
    }catch(err){if(key===JSON.stringify(state.deliveryAddress)){state.correoAgenciesError=err.message||'No disponible';}}
    finally{state.correoAgenciesLoading=false;if(qs('#shippingDetail'))renderCheckoutShipping();}
  }

  async function selectCorreoAgency(id){
    const a=state.correoAgencies.find(x=>String(x.agencyId)===String(id));if(!a)return;
    state.shipping.correo={...state.shipping.correo,deliveryType:'agency',agencyId:a.agencyId,agencyName:a.agencyName,selectedAgency:a};
    state.shipping.costCents=0;state.shipping.quoteId=null;state.coupon=null;delete state.shippingQuotes.correoAgency;syncDeliveryToShipping();renderCheckoutShipping();
    try{await quoteCorreoShipping();}catch(err){state.shippingQuotes.correoAgency={error:err.message};renderCorreoQuote();renderCheckoutShippingPriceOnly();throw err;}
  }

  async function renderCorreoMap(){
    const el=qs('#correoMap');if(!el)return;
    await ensurePlacesLibrary();
    if(!window.google?.maps?.Map)return;
    const ca=state.shipping.correo||{};let center=null,zoom=4;
    if(hasCorreoCoords(state.shipping.lat,state.shipping.lng)){center={lat:Number(state.shipping.lat),lng:Number(state.shipping.lng)};zoom=16;}
    else if(hasCorreoCoords(state.correoMapPreview?.lat,state.correoMapPreview?.lng)){center={lat:Number(state.correoMapPreview.lat),lng:Number(state.correoMapPreview.lng)};zoom=15;}
    else if(hasCorreoCoords(state.correoFilterArea?.lat,state.correoFilterArea?.lng)){center={lat:Number(state.correoFilterArea.lat),lng:Number(state.correoFilterArea.lng)};zoom=state.shipping.correo?.postalCode?13:(Number(state.correoFilterArea?.zoom)||7);}
    else center={lat:-38.4161,lng:-63.6167};
    const map=new google.maps.Map(el,{center,zoom,mapTypeControl:false,streetViewControl:false,fullscreenControl:true,gestureHandling:'greedy'});
    state.correoMap=map;state.correoMapMarkers=[];const bounds=new google.maps.LatLngBounds();let points=0;
    const addMarker=(pos,opts={})=>{const m=new google.maps.Marker({position:pos,map,title:opts.title||'',label:opts.label||undefined});if(opts.onClick)m.addListener('click',opts.onClick);state.correoMapMarkers.push(m);bounds.extend(pos);points++;return m;};
    if(ca.deliveryType!=='agency'){
      if(hasCorreoCoords(state.shipping.lat,state.shipping.lng))addMarker({lat:Number(state.shipping.lat),lng:Number(state.shipping.lng)},{title:state.shipping.address||'Dirección de entrega'});
      else if(hasCorreoCoords(state.correoMapPreview?.lat,state.correoMapPreview?.lng))addMarker({lat:Number(state.correoMapPreview.lat),lng:Number(state.correoMapPreview.lng)},{title:state.correoMapPreview.label||'Vista preliminar'});
    }
    if(ca.deliveryType==='agency'){
      const home=correoHomeReference(ca);
      const ref=hasCorreoCoords(state.correoMapPreview?.lat,state.correoMapPreview?.lng)?state.correoMapPreview:home;
      if(ref&&hasCorreoCoords(ref.lat,ref.lng))addMarker({lat:Number(ref.lat),lng:Number(ref.lng)},{title:ref.label||ref.formattedAddress||'Punto de referencia',label:'•'});
      for(const a of state.correoAgencies){const lat=Number(a.location?.latitude),lng=Number(a.location?.longitude);if(!hasCorreoCoords(lat,lng))continue;const pos={lat,lng};const paq=/paq/i.test(String(a.agencyName||''));addMarker(pos,{title:`${paq?'Punto PAQ.AR':'Sucursal Correo Argentino'} · ${a.agencyName||''}`,label:paq?'P':'C',onClick:()=>selectCorreoAgency(a.agencyId).catch(err=>toast(err.message,'error'))});}
    }
    if(points>1)map.fitBounds(bounds,70);else if(points===1)map.setZoom(ca.deliveryType==='agency'?14:16);
    const status=qs('#correoMapStatus');if(status){status.textContent=state.shipping.address?`Ubicación seleccionada: ${state.shipping.address}`:state.correoMapPreview?.label?`Vista preliminar: ${state.correoMapPreview.label}`:state.correoFilterArea?.formattedAddress?`Zona de búsqueda: ${state.correoFilterArea.formattedAddress}`:'Elegí una provincia para empezar; el código postal puede completarse desde la dirección.';}
  }

  async function resolveAreaChoice(item) {
    if (!item?.prediction) throw new Error('Elegí una localidad de la lista.');
    const status = qs('#areaStatus');
    if (status) { status.className='area-status loading'; status.textContent='Cargando zona...'; }
    const place = item.prediction.toPlace();
    await place.fetchFields({ fields:['displayName','formattedAddress','location','viewport','addressComponents'] });
    const lat=Number(place.location?.lat?.() ?? place.location?.lat);
    const lng=Number(place.location?.lng?.() ?? place.location?.lng);
    if(!Number.isFinite(lat)||!Number.isFinite(lng)) throw new Error('No pudimos ubicar esa localidad.');
    const components=place.addressComponents || [];
    const part=(type)=>{
      const c=components.find(x=>(x.types||[]).includes(type));
      return c?.longText || c?.long_name || '';
    };
    const label=item.mainText || place.displayName || item.text || '';
    state.area = {
      placeId:item.placeId || place.id || '',
      query:label,
      selectedLabel:label,
      formattedAddress:place.formattedAddress || item.text || label,
      locality:part('locality') || part('sublocality_level_1') || part('sublocality') || part('administrative_area_level_2') || label,
      postalCode:part('postal_code'),
      lat,lng,
      viewport:viewportLiteral(place.viewport)
    };
    state.shipping.address=null;state.shipping.lat=null;state.shipping.lng=null;state.shipping.costCents=0;state.shipping.distanceKm=null;
    state.areaSuggestions=[];state.areaSessionToken=null;state.streetSessionToken=null;
    const input=qs('#areaInput');if(input) input.value=label;
    const list=qs('#areaSuggestions');if(list){list.innerHTML='';list.classList.add('hidden');}
    if(status){status.className='area-status ready';status.textContent=`✓ Zona elegida: ${label}`;}
    await setupAddressAutocomplete();
  }

  function setupAreaAutocomplete() {
    const input=qs('#areaInput');
    if(!input || input.dataset.autoBound==='1') return;
    input.dataset.autoBound='1';
    let timer=null;
    input.addEventListener('input',()=>{
      clearTimeout(timer);
      const q=input.value.trim();
      const chosen=String(state.area?.selectedLabel || '').trim();
      if(state.area && normalizeSearch(q)!==normalizeSearch(chosen)){
        state.area=null;state.areaSuggestions=[];state.areaSessionToken=null;state.streetSessionToken=null;
        state.shipping.address=null;state.shipping.lat=null;state.shipping.lng=null;state.shipping.costCents=0;state.shipping.distanceKm=null;
        const streetHost=qs('#autocompleteHost');if(streetHost)streetHost.innerHTML='';
        const confirm=qs('#addressConfirm');if(confirm){confirm.innerHTML='';confirm.classList.add('hidden');}
        const quote=qs('#quoteHost');if(quote)quote.innerHTML='';
        const status=qs('#areaStatus');if(status){status.className='area-status';status.textContent='Elegí una localidad de la lista.';}
      }
      const list=qs('#areaSuggestions');
      if(q.length<2){if(list){list.innerHTML='';list.classList.add('hidden');}return;}
      timer=setTimeout(()=>fetchAreaSuggestions(q).catch(err=>{
        console.error(err);
        if(list){list.innerHTML='<div class="address-suggestion-empty">No pudimos cargar las localidades. Volvé a intentar.</div>';list.classList.remove('hidden');}
        const status=qs('#areaStatus');if(status){status.className='area-status error';status.textContent='No pudimos cargar las sugerencias.';}
      }),220);
    });
    input.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});
  }

  async function fetchAreaSuggestions(input) {
    const list=qs('#areaSuggestions');if(!list)return;
    list.innerHTML='<div class="address-suggestion-empty">Buscando localidades...</div>';list.classList.remove('hidden');
    const {AutocompleteSuggestion,AutocompleteSessionToken}=await ensurePlacesLibrary();
    if(!state.areaSessionToken) state.areaSessionToken=new AutocompleteSessionToken();
    const {suggestions=[]}=await AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input,
      sessionToken:state.areaSessionToken,
      includedRegionCodes:['ar'],
      includedPrimaryTypes:['(regions)'],
      language:'es-AR',
      region:'ar'
    });
    const items=[];const seen=new Set();const q=expandedSearch(input);
    for(const s of suggestions){
      const p=s.placePrediction;if(!p)continue;
      const main=p.mainText?.text || p.text?.text || '';
      const secondary=p.secondaryText?.text || '';
      const text=p.text?.text || [main,secondary].filter(Boolean).join(', ');
      const matchText=expandedSearch(main+' '+text);
      if(q && !matchText.includes(q)) continue;
      if(seen.has(p.placeId))continue;seen.add(p.placeId);
      items.push({placeId:p.placeId,text,mainText:main,secondaryText:secondary,prediction:p});
    }
    state.areaSuggestions=items;
    if(!items.length){list.innerHTML='<div class="address-suggestion-empty">No encontramos localidades con ese texto.</div>';return;}
    list.innerHTML=items.map((x,i)=>`<button class="address-suggestion" data-area-suggestion="${i}"><strong>${escapeHtml(x.mainText||x.text)}</strong>${x.secondaryText?`<small>${escapeHtml(x.secondaryText)}</small>`:''}</button>`).join('')+'<div class="google-attribution">Sugerencias de Google</div>';
  }

  async function setupAddressAutocomplete() {
    const host=qs('#autocompleteHost');if(!host||!state.area)return;
    host.innerHTML=`
      <label class="detail-label">Calle y altura</label>
      <div class="address-search-row">
        <input class="input" id="streetAddressInput" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Calle y altura" value="${escapeHtml(state.shipping.address||'')}">
        <button class="btn btn-secondary" id="confirmTypedAddressBtn">Usar dirección</button>
      </div>
      <div class="address-suggestions hidden" id="addressSuggestions"></div>
      <div class="address-helper">Te mostramos calles dentro de la localidad o código postal elegido. Escribí el nombre y después agregá la altura.</div>`;
    const input=qs('#streetAddressInput');if(!input)return;
    state.streetSessionToken=null;
    let timer=null;
    input.addEventListener('input',()=>{
      clearTimeout(timer);const q=input.value.trim();const list=qs('#addressSuggestions');if(!list)return;
      if(q.length<2){list.innerHTML='';list.classList.add('hidden');return;}
      timer=setTimeout(()=>fetchAddressSuggestions(q).catch(err=>{console.error(err);list.innerHTML='';list.classList.add('hidden');}),220);
    });
  }

  async function fetchAddressSuggestions(input) {
    const list=qs('#addressSuggestions');if(!list||!state.area)return;
    list.innerHTML='<div class="address-suggestion-empty">Buscando calles...</div>';list.classList.remove('hidden');
    const q=expandedSearch(input.replace(/\b\d{1,6}[A-Za-z]?\b/g,' '));
    const items=[];const seen=new Set();

    // Primera pasada: Places del navegador, priorizando la zona elegida sin encerrar
    // demasiado la búsqueda. Así también contempla calles de localidades del mismo partido.
    try{
      const {AutocompleteSuggestion,AutocompleteSessionToken}=await ensurePlacesLibrary();
      if(!state.streetSessionToken) state.streetSessionToken=new AutocompleteSessionToken();
      const request={
        input,
        sessionToken:state.streetSessionToken,
        includedRegionCodes:['ar'],
        includedPrimaryTypes:/\b\d{1,6}[A-Za-z]?\b/.test(input)?['street_address','route','premise']:['route'],
        language:'es-AR',region:'ar'
      };
      const areaBounds=viewportLiteral(state.area.viewport);
      if(areaBounds){
        request.locationRestriction=areaBounds;
      }else if(Number.isFinite(Number(state.area.lat))&&Number.isFinite(Number(state.area.lng))){
        request.locationRestriction={center:{lat:Number(state.area.lat),lng:Number(state.area.lng)},radius:12000};
      }
      const {suggestions=[]}=await AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
      for(const suggestion of suggestions){
        const pred=suggestion.placePrediction;if(!pred)continue;
        const main=pred.mainText?.text || pred.text?.text || '';
        const secondary=pred.secondaryText?.text || '';
        const text=pred.text?.text || [main,secondary].filter(Boolean).join(', ');
        const matchText=expandedSearch(`${main} ${text}`);
        if(q && !matchText.includes(q))continue;
        const key=pred.placeId||text;
        if(seen.has(key))continue;seen.add(key);
        items.push({placeId:pred.placeId||'',text,mainText:main,secondaryText:secondary,prediction:pred});
      }
    }catch(err){console.error('Places navegador',err);}

    // Si Google no encontró por el comienzo del nombre, consultamos el Worker.
    // Ese respaldo consulta el Worker para ampliar coincidencias de calles dentro de la zona elegida.
    if(items.length<5){
      try{
        const data=await api('/api/geo/autocomplete',{method:'POST',body:JSON.stringify({input,area:state.area})});
        for(const x of (data.items||[])){
          const text=x.text||'';
          const main=x.mainText||text;
          const secondary=x.secondaryText||'';
          const matchText=expandedSearch(`${main} ${text}`);
          if(q && !matchText.includes(q))continue;
          const key=x.placeId||text;
          if(!text||seen.has(key))continue;seen.add(key);
          items.push({placeId:x.placeId||'',text,mainText:main,secondaryText:secondary});
          if(items.length>=7)break;
        }
      }catch(err){console.error('Respaldo de calles',err);}
    }

    state.addressSuggestions=items;
    if(!items.length){
      list.innerHTML='<div class="address-suggestion-empty">No encontramos esa calle todavía. Podés seguir escribiendo o poner calle y altura y tocar “Usar dirección”.</div>';
      list.classList.remove('hidden');
      return;
    }
    list.innerHTML=items.map((x,i)=>`<button class="address-suggestion" data-address-suggestion="${i}" data-address-text="${escapeHtml(x.text)}" data-address-main="${escapeHtml(x.mainText||x.text)}"><strong>${escapeHtml(x.mainText||x.text)}</strong>${x.secondaryText?`<small>${escapeHtml(x.secondaryText)}</small>`:''}</button>`).join('')+'<div class="google-attribution">Sugerencias de Google</div>';
  }

  async function confirmTypedAddress(addressText) {
    const raw = String(addressText || '').trim();
    if (raw.length < 3) throw new Error('Escribí la calle.');
    if (!/\b\d{1,6}[A-Za-z]?\b/.test(raw)) throw new Error('Ahora agregá la altura (número) para confirmar la dirección.');
    const areaText = state.area?.formattedAddress || state.area?.query || '';
    const full = raw.toLowerCase().includes('argentina') ? raw : `${raw}, ${areaText}, Argentina`;
    const data = await api('/api/geo/validate-address', { method:'POST', body:JSON.stringify({ address:full }) });
    const loc = data.geocode?.location || {};
    const lat = Number(loc.latitude ?? loc.lat), lng = Number(loc.longitude ?? loc.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('No pudimos ubicar esa dirección. Probá escribiendo calle, altura y localidad.');
    state.shipping.address = data.formattedAddress || raw;
    state.shipping.lat = lat; state.shipping.lng = lng; state.shipping.costCents = 0; state.shipping.distanceKm = null;
    state.shippingQuoteCarry=false;
    saveLastShipping({withQuote:false,carry:false});
    await showMap(lat,lng,state.shipping.address);
    await quoteMoto();
  }

  async function showMap(lat, lng, address) {
    const confirm = qs('#addressConfirm');
    if (!confirm) return;
    state.shipping.lat = Number(lat); state.shipping.lng = Number(lng);
    if (address) state.shipping.address = address;
    confirm.classList.remove('hidden');
    confirm.innerHTML = `<strong>Dirección seleccionada:</strong><br>${escapeHtml(state.shipping.address || '')}`;
    renderMotoQuoteButton();
  }

  function renderMotoQuoteButton() {
    const host=qs('#quoteHost');if(!host)return;
    if(!deliveryReady()){host.innerHTML='';return}
    const q=state.shippingQuotes?.moto;
    if(q?.costCents){
      state.shipping.distanceKm=q.distanceKm;state.shipping.costCents=Number(q.costCents)||0;state.shipping.quoteId=q.quoteId||null;
      host.innerHTML=`<div class="quote-box"><div><strong>${Number(q.distanceKm||0).toLocaleString('es-AR',{maximumFractionDigits:1})} km</strong><div class="delivery-note">Horarios de envíos entre las 8 am y las 23 hs con una demora de entre ${state.config?.shipping?.moto?.minHours || 1} y ${state.config?.shipping?.moto?.maxHours || 4} horas sujeto a disponibilidad</div></div><strong class="price">${money(q.costCents)}</strong></div><div style="margin-top:9px"><a class="btn btn-ghost full" target="_blank" rel="noopener" href="${motoWhatsappUrl()}">Consultar demora por WhatsApp</a></div>`;
    }else if(q?.error){
      host.innerHTML=`<div class="notice">Motomensajería no disponible para este domicilio: ${escapeHtml(q.error)}</div>`;
    }else{
      host.innerHTML='<div class="notice">La motomensajería se calcula automáticamente al confirmar el domicilio.</div>';
    }
    const toSummary=qs('#toSummaryBtn');if(toSummary)toSummary.disabled=!canContinueShipping();
  }

  async function quoteMoto() {
    if(!deliveryReady())throw new Error('Primero confirmá el domicilio.');
    syncDeliveryToShipping();
    if (!state.shipping.lat || !state.shipping.lng) throw new Error('Primero elegí una dirección.');
    state.coupon=null;
    const saved=readLastShipping();
    if(saved && sameSavedShippingAddress(saved) && saved.pricingVersion===2 && saved.quotedDay===localDayKey() && Number(saved.costCents)>0){
      state.shipping.distanceKm=saved.distanceKm;
      state.shipping.costCents=Number(saved.costCents);
      state.shipping.quoteId=saved.quoteId||null;state.shippingQuotes.moto={distanceKm:saved.distanceKm,costCents:Number(saved.costCents),quoteId:saved.quoteId||null,bandDiscount:saved.bandDiscount||null};
      renderMotoQuoteButton();renderCheckoutShippingPriceOnly();
      toast('Usamos la cotización guardada de hoy para no gastar otra consulta.','success');
      return;
    }
    const data = await deliveryMotoQuote({...state.deliveryAddress});
    state.shipping.distanceKm = data.distanceKm; state.shipping.costCents = data.costCents; state.shipping.quoteId = data.quoteId; state.shippingQuotes.moto={distanceKm:data.distanceKm,costCents:data.costCents,quoteId:data.quoteId,bandDiscount:data.bandDiscount||null,discountLabel:data.discountLabel||''};
    if(Number.isFinite(Number(data.queriesRemaining))) state.shippingQueriesRemaining=Number(data.queriesRemaining);
    saveLastShipping({withQuote:true,carry:state.shippingQuoteCarry});
    renderMotoQuoteButton();renderCheckoutShippingPriceOnly();
    if(Number.isFinite(state.shippingQueriesRemaining)) toast(`Cotización lista · te quedan ${state.shippingQueriesRemaining} consulta${state.shippingQueriesRemaining===1?'':'s'} hoy.`, 'success');
  }

  async function getBestCurrentPosition() {
    if(!navigator.geolocation) throw new Error('Tu navegador no permite obtener ubicación.');
    return await new Promise((resolve,reject)=>{
      let best=null,done=false;
      const finish=(value,error)=>{if(done)return;done=true;clearTimeout(timer);if(watchId!=null)navigator.geolocation.clearWatch(watchId);error?reject(error):resolve(value);};
      const timer=setTimeout(()=>{
        if(best) finish(best);
        else finish(null,new Error('No pudimos detectar tu ubicación. Revisá que la ubicación del dispositivo esté activada.'));
      },12000);
      let watchId=navigator.geolocation.watchPosition(pos=>{
        if(!best || Number(pos.coords.accuracy)<Number(best.coords.accuracy)) best=pos;
        if(Number(pos.coords.accuracy)<=45) finish(pos);
      },err=>{
        if(err.code===1) finish(null,new Error('Chrome tiene bloqueada tu ubicación. Permitila desde el ícono junto a la dirección del sitio y volvé a probar.'));
        else if(!best && err.code===2) finish(null,new Error('El dispositivo no pudo obtener una ubicación precisa.'));
      },{enableHighAccuracy:true,timeout:11000,maximumAge:0});
    });
  }

  async function useCurrentLocation() {
    const pos=await getBestCurrentPosition();
    const lat=Number(pos.coords.latitude),lng=Number(pos.coords.longitude),accuracy=Math.round(Number(pos.coords.accuracy)||0);
    const data=await api('/api/geo/reverse',{method:'POST',body:JSON.stringify({lat,lng})});
    const zoneName=data.locality || data.postalCode || '';
    if(!zoneName) throw new Error('Detectamos tu posición, pero no pudimos identificar la localidad. Elegila manualmente.');
    let resolved=null;
    try{resolved=await api('/api/geo/resolve-area',{method:'POST',body:JSON.stringify({query:zoneName})});}catch{}
    state.area={...(resolved||{}),query:zoneName,selectedLabel:zoneName,formattedAddress:resolved?.formattedAddress||data.formattedAddress||zoneName,lat:resolved?.lat??lat,lng:resolved?.lng??lng,locality:zoneName,postalCode:data.postalCode||resolved?.postalCode||''};
    const areaInput=qs('#areaInput');if(areaInput)areaInput.value=zoneName;
    const status=qs('#areaStatus');
    if(accuracy>100){
      state.shipping.address=null;state.shipping.lat=null;state.shipping.lng=null;state.shipping.costCents=0;state.shipping.distanceKm=null;
      if(status){status.className='area-status ready';status.textContent=`✓ Zona detectada: ${zoneName}`;}
      await setupAddressAutocomplete();
      throw new Error(`La ubicación del dispositivo es aproximada (±${accuracy} m). Para no mandar el pedido a una dirección equivocada, completá calle y altura.`);
    }
    state.shipping.address=data.formattedAddress;state.shipping.lat=lat;state.shipping.lng=lng;state.shipping.costCents=0;state.shipping.distanceKm=null;
    state.shippingQuoteCarry=false;
    saveLastShipping({withQuote:false,carry:false});
    if(status){status.className='area-status ready';status.textContent=`✓ Zona detectada: ${zoneName}`;}
    await setupAddressAutocomplete();
    await showMap(lat,lng,data.formattedAddress);
    await quoteMoto();
  }

  function motoWhatsappUrl() {
    const whatsapp = state.config?.whatsapp || cfg.STORE_WHATSAPP || '5491162691341';
    const orderTxt = state.order?.code ? ` ${state.order.code}` : '';
    const msg = `Hola, quiero consultar la demora de motomensajería para mi pedido${orderTxt}. Dirección: ${state.shipping.address || ''}. Distancia calculada: ${state.shipping.distanceKm || ''} km.`;
    return `https://wa.me/${whatsapp}?text=${encodeURIComponent(msg)}`;
  }

  async function applyCouponCode() {
    const code=String(qs('#couponInput')?.value||'').trim();
    if(!code){toast('Ingresá un código de cupón.','error');return;}
    const btn=qs('#applyCouponBtn');
    if(btn){btn.disabled=true;btn.textContent='Aplicando...';}
    try{
      const base=applyMotoBandDiscount(cartPromotion(state.shipping.costCents));
      const data=await api('/api/coupons/preview',{method:'POST',body:JSON.stringify({
        code,
        subtotalCents:base.finalSubtotalAfterMotoCents??base.finalSubtotalCents,
        shippingCostCents:base.finalShippingAfterMotoCents??base.finalShippingCostCents
      })});
      state.coupon=data;
      toast(`Cupón ${data.code} aplicado`,'success');
      renderCheckoutSummary();
    }catch(err){
      state.coupon=null;
      toast(err.message,'error');
      if(btn){btn.disabled=false;btn.textContent='Aplicar';}
    }
  }
  function removeCouponCode(){state.coupon=null;renderCheckoutSummary();}

  function renderCheckoutSummary() {
    const subtotal=cartSubtotal();
    const shippingBase=state.shipping.costCents;
    const basePromotion=cartPromotion(shippingBase),promotion=applyMotoBandDiscount(basePromotion);
    const discount=state.coupon?.totalDiscountCents||0;
    const total=state.coupon?.totalCents ?? promotion.totalAfterMotoCents;
    const plan=stockDepositPlan(basePromotion,promotion,state.coupon);
    qs('#checkoutContent').innerHTML = `
      <h2>Revisá tu compra</h2><div class="checkout-sub">Antes de pagar, confirmá que esté todo correcto.</div>
      <div class="summary-list">${state.cart.map(x=>`<div class="summary-item"><div><strong>${escapeHtml(x.name)}</strong><br><small>${cartVariantLabel(x)?`${escapeHtml(cartVariantLabel(x))} · `:''}x${x.qty}</small></div><strong>${money(x.priceCents*x.qty)}</strong></div>`).join('')}</div>

      <div class="coupon-box">
        <div class="coupon-title"><strong>¿Tenés un cupón de descuento?</strong><small>Ingresalo antes de pagar.</small></div>
        <div class="coupon-row">
          <input class="input" id="couponInput" autocomplete="off" placeholder="Código de cupón" value="${escapeHtml(state.coupon?.code||'')}">
          <button class="btn btn-secondary" id="applyCouponBtn">Aplicar</button>
        </div>
        ${state.coupon?`<div class="coupon-applied"><div><strong>✓ ${escapeHtml(state.coupon.code)}</strong><small>${escapeHtml(state.coupon.label||'Descuento aplicado')}</small></div><button class="link-action" id="removeCouponBtn">Quitar</button></div>`:''}
      </div>

      <div style="margin-top:16px">
        <div class="total-row"><span>Subtotal</span><strong>${money(subtotal)}</strong></div>
        <div class="total-row"><span>Envío</span><strong>${state.shipping.method==='via_cargo'?'A cotizar · pago separado':shippingBase ? money(shippingBase) : 'Gratis'}</strong></div>
        ${basePromotion.totalDiscountCents?`<div class="total-row discount-row"><span>${escapeHtml(basePromotion.label)}</span><strong>− ${money(basePromotion.totalDiscountCents)}</strong></div>`:''}
        ${promotion.motoBandDiscountCents?`<div class="total-row discount-row"><span>${escapeHtml(promotion.motoBandDiscountLabel)}</span><strong>− ${money(promotion.motoBandDiscountCents)}</strong></div>`:''}
        ${discount?`<div class="total-row discount-row"><span>Descuento · ${escapeHtml(state.coupon.code)}</span><strong>− ${money(discount)}</strong></div>`:''}
        <div class="total-row grand"><span>${state.shipping.method==='via_cargo'?'Total de productos':'Total'}</span><strong>${money(total)}</strong></div>
        ${depositRowsMarkup(plan)}
      </div>
      <div class="notice" style="margin-top:14px"><strong>${shippingMethodLabel()}</strong><br>${state.shipping.method==='moto' ? `${escapeHtml(state.shipping.address || '')}<br>${state.shipping.distanceKm} km<br>Horarios de envíos entre las 8 am y las 23 hs con una demora de entre ${state.config?.shipping?.moto?.minHours || 1} y ${state.config?.shipping?.moto?.maxHours || 4} horas sujeto a disponibilidad` : state.shipping.method==='correo' ? `${escapeHtml(state.shipping.correo?.deliveryType==='agency'?`Sucursal: ${state.shipping.correo?.agencyName||state.shipping.correo?.agencyId||''}`:(state.shipping.address||''))}${state.config?.shipping?.correo?.testMode?'<br><small>Integración PAQ.AR en entorno TEST · tarifa provisoria de prueba.</small>':''}` : ''}</div>
      ${state.shipping.method==='via_cargo'?`<div class="notice">${escapeHtml(state.shipping.viaCargo?.destination||'')} · ${state.shipping.viaCargo?.deliveryType==='home'?'A domicilio':'A agencia'}${state.shipping.viaCargo?.agency?` · ${escapeHtml(state.shipping.viaCargo.agency)}`:''}<br>El costo del envío no está incluido en este pago. Lo coordinamos por WhatsApp.</div>`:''}
      ${state.shipping.method==='moto' ? `<a class="btn btn-ghost full" style="margin-top:10px" target="_blank" rel="noopener" href="${motoWhatsappUrl()}">Consultar demora por WhatsApp</a>` : ''}
      ${state.auth.user && state.shipping.method==='moto' ? `<label class="account-check save-address-check"><input type="checkbox" id="saveCheckoutAddress"> Guardar esta dirección en Mi cuenta</label>` : ''}
      <div class="checkout-actions"><button class="btn btn-ghost" id="backShippingBtn">Atrás</button><button class="btn btn-primary" id="payBtn">${state.config?.mercadopago?.enabled ? (plan?.hasOrder?'Abonar '+money(plan.dueNowCents):'Pagar con Mercado Pago') : 'Crear pedido'}</button></div>
      ${!state.config?.mercadopago?.enabled ? '<div class="stock-note" style="text-align:right">Mercado Pago quedará activo apenas soporte habilite la visualización de las credenciales.</div>' : ''}`;
  }

  function shippingMethodLabel() { return state.shipping.method === 'manual' ? 'Envío a coordinar con SALMOS' : state.shipping.method === 'moto' ? '🏍️ Motomensajería' : state.shipping.method === 'correo' ? '📦 Correo Argentino' : state.shipping.method==='via_cargo'?'🚚 Vía Cargo · costo de envío separado':'📍 Retiro en SALMOS'; }

  async function releaseOwnPendingReservation() {
    try { await api('/api/orders/release-reservation', { method:'POST' }); } catch (err) { console.error(err); }
    state.pendingCheckout = null;
    localStorage.removeItem('salmos_pending_checkout');
  }

  async function createOrderAndPay() {
    if(['manual','correo'].includes(state.shipping.method)){state.checkoutStep=2;renderCheckout();toast('Primero coordiná el costo del envío con SALMOS.','error');return;}
    const btn=qs('#payBtn'); if (btn) { btn.disabled=true; btn.textContent='Procesando...'; }
    try {
      await refreshCartPhysicalStock();
      if(!stockDepositsEnabled()&&state.cart.some(item=>item.qty>item.realAvailable))throw Error('El pago de señas no está habilitado. No se cobrará el importe completo del encargo.');
      const orderHeaders=new Headers();const customerToken=await currentIdToken().catch(()=> '');if(customerToken)orderHeaders.set('Authorization',`Bearer ${customerToken}`);
      const order = await api('/api/orders', { method:'POST', headers:orderHeaders, body:JSON.stringify({ customer:state.customer, items:state.cart.map(x=>({variantId:x.variantId,quantity:x.qty})), shipping:{...state.shipping,clientLocation:{address:state.deliveryAddress?.formattedAddress||state.shipping.address||'',locality:state.deliveryAddress?.locality||'',province:state.deliveryAddress?.provinceName||''}}, couponCode:state.coupon?.code||'' }) });
      if(stockDepositsEnabled()||state.cart.some(item=>item.qty>item.realAvailable)){
        const plan=stockDepositPlan(cartPromotion(state.shipping.costCents),applyMotoBandDiscount(cartPromotion(state.shipping.costCents)),state.coupon);
        if(!plan||order.order.amount_due_now_cents===undefined||order.order.balance_due_cents===undefined||Number(order.order.amount_due_now_cents)!==plan.dueNowCents||Number(order.order.balance_due_cents)!==plan.balanceCents){
          await releaseOwnPendingReservation();await refreshCartPhysicalStock().catch(()=>{});renderCheckoutSummary();throw Error('Cambió el importe o la disponibilidad. Revisá el pedido antes de pagar.');
        }
      }
      state.order = order.order;
      state.pendingCheckout = { id:order.order.id, code:order.order.code, at:Date.now() };
      localStorage.setItem('salmos_pending_checkout', JSON.stringify(state.pendingCheckout));
      await saveCheckoutAddressIfRequested().catch(err=>console.error(err));
      if(order.order.payment_status==='paid'&&Number(order.order.total_cents)===0){
        state.cart=[];state.shippingQuoteCarry=false;updateSavedShippingCarry(false);saveCart(false);state.pendingCheckout=null;localStorage.removeItem('salmos_pending_checkout');if(state.auth.user)await syncCartNow([]);
        qs('#checkoutContent').innerHTML=`<div class="empty-state"><strong>Pedido ${escapeHtml(order.order.code)} confirmado.</strong>El total quedó cubierto por los descuentos. No necesitás realizar un pago.</div><button class="btn btn-primary full" id="finishNoPayBtn">Volver a la tienda</button>`;
      }else if (state.config?.mercadopago?.enabled) {
        const pref = await api('/api/payments/mercadopago/preference', { method:'POST', body:JSON.stringify({ orderId:order.order.id }) });
        window.location.href = pref.initPoint;
      } else {
        state.cart=[]; state.shippingQuoteCarry=false; updateSavedShippingCarry(false); saveCart(false); if(state.auth.user) await syncCartNow([]);
        qs('#checkoutContent').innerHTML = `<div class="empty-state"><strong>Pedido ${escapeHtml(order.order.code)} creado.</strong>El pago online todavía está pendiente de las credenciales de Mercado Pago. El pedido ya quedó registrado para probar el flujo administrativo.</div><div style="margin-top:14px"><button class="btn btn-primary full" id="finishNoPayBtn">Volver a la tienda</button></div>`;
      }
    } catch (err) { toast(err.message,'error'); if(btn){btn.disabled=false;btn.textContent='Intentar nuevamente';} }
  }

  async function handlePaymentReturn() {
    const p = new URLSearchParams(location.search);
    if(p.has('pdf_order'))return;
    const status = p.get('status') || p.get('collection_status');
    const returnKind = p.get('mp_return');
    const ref = p.get('external_reference') || state.pendingCheckout?.code || '';
    if (!status && !returnKind) return;
    if (status === 'approved' || returnKind === 'success' && status === 'approved') {
      state.cart=[]; state.shippingQuoteCarry=false; updateSavedShippingCarry(false); saveCart(false); state.paymentApprovedReturn=true;
      state.pendingCheckout=null; localStorage.removeItem('salmos_pending_checkout');
      toast(`Pago aprobado${ref ? ` · ${ref}` : ''}`, 'success');
    } else if (status === 'pending' || status === 'in_process' || returnKind === 'pending') {
      toast(`Pago pendiente${ref ? ` · ${ref}` : ''}`);
    } else {
      await releaseOwnPendingReservation();
      toast(`Pago cancelado o no aprobado${ref ? ` · ${ref}` : ''}. El producto volvió a quedar disponible.`, 'error');
    }
    history.replaceState({},'',location.pathname+location.hash);
  }

  function bindEvents() {
    document.addEventListener('click',event=>{if(event.target.closest('[data-store-retry]'))loadStore();});
    qs('#themeBtn').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'));
    qs('#pageShareBtn')?.addEventListener('click', sharePage);
    fetchShareFile(`/api/share/salmos/image?v=${pageShareVersion}`, 'salmos').then(file => {
      state.pageShareFile = file;
    });
    qs('#searchBtn')?.addEventListener('click',()=>{const panel=qs('#headerSearchPanel');if(!panel)return;const opening=panel.classList.contains('hidden');panel.classList.toggle('hidden',!opening);qs('#searchBtn')?.classList.toggle('active',opening);if(opening)setTimeout(()=>qs('#searchInput')?.focus(),0);});
    qs('#accountBtn')?.addEventListener('click',()=>openAccount('profile'));
    qs('#favoritesBtn')?.addEventListener('click',()=>openAccount('favorites'));
    qs('#closeAccountBtn')?.addEventListener('click',closeAccount);
    qs('#accountBackdrop')?.addEventListener('click',closeAccount);
    qs('#cartBtn')?.addEventListener('click', openCart); qs('#footerCartBtn')?.addEventListener('click', openCart);
    qs('#closeCartBtn').addEventListener('click', closeCart); qs('#drawerBackdrop').addEventListener('click', closeCart);
    qs('#modalBackdrop').addEventListener('click', () => { if(qs('#checkoutModal')?.classList.contains('open')) return; closeModal('#productModal'); closeModal('#customOrderModal'); });
    qs('#closeCheckoutBtn').addEventListener('click', () => closeModal('#checkoutModal'));
    qs('#checkoutBtn').addEventListener('click', startCheckout);
    qs('#footerShippingQuoteBtn')?.addEventListener('click', startShippingQuote);
    qs('#heroShopBtn')?.addEventListener('click', () => qs('#productos')?.scrollIntoView({behavior:'smooth'}));
    qs('#flyersLaunchBtn')?.addEventListener('click',()=>{const sec=qs('#flyersSection');if(sec){sec.classList.remove('hidden');sec.scrollIntoView({behavior:'smooth',block:'start'});}});
    qs('#closeFlyersBtn')?.addEventListener('click',()=>qs('#flyersSection')?.classList.add('hidden'));
    qs('#clearFiltersBtn')?.addEventListener('click', () => { state.homeCollection=null;state.activeSideGallery=null;state.storefrontCatalog=true;state.catalogType='all'; state.query=''; qs('#searchInput').value=''; renderCategories(); renderProducts(); });
    qs('#searchInput').addEventListener('input', e => { state.storefrontCatalog=true;state.query=e.target.value; renderCategories();renderProducts(); });
    if(qs('#year')) qs('#year').textContent = new Date().getFullYear();
    window.addEventListener('popstate',()=>{const key=currentProductPathKey();if(!key){if(qs('#productModal')?.classList.contains('open'))closeModal('#productModal');return;}openProductFromCurrentPath();});
    document.addEventListener('error',e=>{const img=e.target;if(!(img instanceof HTMLImageElement))return;if(recoverOriginalProductPhoto(img)||handleStoreProductImageError(img))return;const thumb=img.closest('.thumb');if(thumb)thumb.remove();if(img.classList.contains('detail-main-image')){(state.failedProductMedia??=new Set()).add(productMediaKey(img.currentSrc||img.src));const next=state.selectedProduct?.images?.find(m=>detailMediaType(m)==='image'&&productImageAvailable(m.url));const host=qs('#detailMainMedia');if(host)host.innerHTML=next?renderDetailMedia(next,state.selectedProduct?.name||'SALMOS'):'<div class="product-placeholder">SALMOS</div>';}},true);

    document.addEventListener('keydown',e=>{
      if(e.key==='Escape' && qs('#productImageViewer')?.classList.contains('open')){closeProductImageViewer();return;}
      if(e.target?.id==='couponInput' && e.key==='Enter'){e.preventDefault();applyCouponCode();}
    });
    document.addEventListener('change',e=>{
      if(e.target.id==='uploadProfilePhoto'&&e.target.files[0]){
        const file=e.target.files[0];e.target.value='';
        void saveAvatar({file});
      }
    });

    document.addEventListener('click', async e => {
      const sf=e.target.closest('[data-share-flyer]');if(sf){e.preventDefault();await shareFlyer(sf.dataset.shareFlyer);return;}
      const fav=e.target.closest('[data-favorite-product]');if(fav){e.preventDefault();e.stopPropagation();await toggleFavorite(fav.dataset.favoriteProduct);return;}
      if(e.target.id==='googleSignInBtn'||e.target.id==='checkoutGoogleBtn'){await signInGoogle();return;}
      if(e.target.id==='signOutBtn'){await signOutGoogle();return;}
      if(e.target.id==='selectProfilePhoto'){qs('#uploadProfilePhoto')?.click();return;}
      const avatar=e.target.closest('[data-avatar-choice]');if(avatar){await saveAvatar({choice:avatar.dataset.avatarChoice});return;}
      const tab=e.target.closest('[data-account-tab]');if(tab){state.accountTab=tab.dataset.accountTab;renderAccountPanel();return;}
      if(e.target.id==='saveProfileBtn'){try{await saveProfile()}catch(err){toast(err.message,'error')}return;}
      if(e.target.id==='validateSaveAddressBtn'){await validateAndSaveAddress();return;}
      const def=e.target.closest('[data-default-address]');if(def){const a=state.auth.addresses.find(x=>Number(x.id)===Number(def.dataset.defaultAddress));if(a){try{await authApi(`/api/account/addresses/${a.id}`,{method:'PUT',body:JSON.stringify({label:a.label,recipientName:a.recipient_name,phone:a.phone,formattedAddress:a.formatted_address,lat:a.lat,lng:a.lng,notes:a.notes,isDefault:true})});await refreshAccount()}catch(err){toast(err.message,'error')}}return;}
      const del=e.target.closest('[data-delete-address]');if(del){try{await authApi(`/api/account/addresses/${del.dataset.deleteAddress}`,{method:'DELETE'});await refreshAccount();toast('Dirección eliminada','success')}catch(err){toast(err.message,'error')}return;}
      const af=e.target.closest('[data-open-favorite]');if(af){closeAccount();await openProduct(Number(af.dataset.openFavorite));return;}
      const useAddr=e.target.closest('[data-use-address]');if(useAddr){const a=state.auth.addresses.find(x=>Number(x.id)===Number(useAddr.dataset.useAddress));if(a){state.shipping.address=a.formatted_address;state.shipping.lat=Number(a.lat);state.shipping.lng=Number(a.lng);state.shipping.costCents=0;state.shipping.distanceKm=null;state.shippingQuoteCarry=false;state.area={query:a.label||'Dirección guardada',formattedAddress:a.formatted_address,lat:Number(a.lat),lng:Number(a.lng)};saveLastShipping({withQuote:false,carry:false});renderShippingDetail();try{await quoteMoto()}catch(err){toast(err.message,'error')}}return;}
      const areaSuggestion=e.target.closest('[data-area-suggestion]');if(areaSuggestion){const item=(state.areaSuggestions||[])[Number(areaSuggestion.dataset.areaSuggestion)];if(item){try{await resolveAreaChoice(item)}catch(err){toast(err.message,'error')}}return;}
      const addrSuggestion=e.target.closest('[data-address-suggestion]');if(addrSuggestion){const item=(state.addressSuggestions||[])[Number(addrSuggestion.dataset.addressSuggestion)];const text=item?.text||addrSuggestion.dataset.addressText||'';const main=item?.mainText||addrSuggestion.dataset.addressMain||text;const input=qs('#streetAddressInput');const hasNumber=/\b\d{1,6}[A-Za-z]?\b/.test(main);if(input){input.value=hasNumber?text:main;input.focus();if(!hasNumber)input.setSelectionRange(input.value.length,input.value.length);}const list=qs('#addressSuggestions');if(list)list.classList.add('hidden');state.streetSessionToken=null;if(hasNumber){try{await confirmTypedAddress(text)}catch(err){toast(err.message,'error')}}else{toast('Calle encontrada. Ahora agregá la altura.','success')}return;}
      if(e.target.id==='confirmTypedAddressBtn'){try{e.target.disabled=true;e.target.textContent='Ubicando...';await confirmTypedAddress(qs('#streetAddressInput')?.value||'')}catch(err){toast(err.message,'error')}finally{e.target.disabled=false;e.target.textContent='Usar dirección'}return;}
      if(e.target.closest('[data-close-image-viewer]') || (e.target.id==='productImageViewer' && e.target.classList.contains('open'))){closeProductImageViewer();return;}
      const detailImage=e.target.closest('.detail-main-image');if(detailImage){openProductImageViewer(detailImage.currentSrc||detailImage.src,detailImage.alt||state.selectedProduct?.name||'SALMOS',Boolean(detailImage.closest('.detail-gallery-scroll[data-photo-background="none"]')));return;}
      if(e.target.closest('[data-customize-detail]')){const product=state.selectedProduct;if(product){closeModal('#productModal');openCustomOrder('clothing',product);}return;}
      if(e.target.closest('[data-share-product]')){await shareSelectedProduct();return;}
      const cardMedia=e.target.closest('[data-card-media-step]');if(cardMedia){e.preventDefault();e.stopPropagation();cycleProductCardMedia(cardMedia);return;}
      const detailMedia=e.target.closest('[data-detail-media-step],[data-detail-media-index]');if(detailMedia){
        e.preventDefault();const strip=qs('#detailMediaStrip'),slides=strip?Array.from(strip.children):[];
        if(slides.length){
          const direct=detailMedia.dataset.detailMediaIndex!==undefined;
          const current=Math.round(strip.scrollLeft/Math.max(1,strip.clientWidth));
          const index=direct?Number(detailMedia.dataset.detailMediaIndex):(current+Number(detailMedia.dataset.detailMediaStep)+slides.length)%slides.length;
          if(slides[index])strip.scrollTo({left:slides[index].offsetLeft-slides[0].offsetLeft,behavior:direct?'instant':'smooth'});
        }return;
      }
      const quickCart=e.target.closest('[data-quick-cart]');
      if(quickCart){e.preventDefault();await addCardToCart(quickCart);return;}
      if(e.target.closest('[data-detail-size-guide]')){showSizeGuide(state.selectedProduct);return;}
      const card=e.target.closest('.product-card'); if(card){ if(card.dataset.saleMode==='order'){const p=state.products.find(x=>Number(x.id)===Number(card.dataset.productId));openCustomOrder('clothing',p||null);return;} openProduct(Number(card.dataset.productId)); return; }
      const retryProduct=e.target.closest('[data-retry-product]');if(retryProduct){openProduct(retryProduct.dataset.retryProduct);return;}
      if(e.target.closest('[data-close-product]')) { closeModal('#productModal'); return; }
      const thumb=e.target.closest('[data-media-url]'); if(thumb){ qsa('.thumb',qs('#productModal')).forEach(x=>x.classList.remove('active')); thumb.classList.add('active'); const host=qs('#detailMainMedia'); if(host){ const item={url:thumb.dataset.mediaUrl,media_type:thumb.dataset.mediaType,alt_text:thumb.dataset.mediaAlt}; host.innerHTML=renderDetailMedia(item,state.selectedProduct?.name||'SALMOS'); } return; }
      const color=e.target.closest('[data-color]'); if(color){ state.selectedColor=color.dataset.color; const v=firstAvailableVariant(state.selectedProduct,state.selectedColor); state.selectedVariantId=productUsesSizes(state.selectedProduct)?null:v?.id||null; renderProductModal(); return; }
      const variant=e.target.closest('[data-variant]'); if(variant){ state.selectedVariantId=Number(variant.dataset.variant); renderProductModal(); return; }
      if(e.target.closest('[data-add-cart]')) { addSelectedToCart(false); return; }
      if(e.target.closest('[data-buy-now]')) { addSelectedToCart(true); return; }
      const qty=e.target.closest('[data-qty]'); if(qty){ const i=Number(qty.dataset.index), d=Number(qty.dataset.qty), item=state.cart[i]; if(!item)return; item.qty=Math.max(1,Math.min(item.maxStock||99,item.qty+d)); saveCart(); return; }
      const rem=e.target.closest('[data-remove]'); if(rem){ state.cart.splice(Number(rem.dataset.remove),1); saveCart(); return; }
      if(e.target.id==='toShippingBtn'){
        const name=qs('#customerName').value.trim(), phone=qs('#customerPhone').value.trim(), email=qs('#customerEmail').value.trim();
        if(name.length<3 || phone.length<6){toast('Completá nombre y WhatsApp.','error');return;}
        state.customer={name,phone,email:state.auth.user?.email||email}; localStorage.setItem('salmos_customer',JSON.stringify(state.customer)); if(state.auth.user)authApi('/api/account/profile',{method:'PUT',body:JSON.stringify({displayName:name,phone})}).catch(()=>{}); state.checkoutStep=2; renderCheckout(); return;
      }
      if(e.target.id==='backCustomerBtn'){state.checkoutStep=1;renderCheckout();return;}
      if(e.target.id==='closeQuoteCheckoutBtn'){state.checkoutQuoteOnly=false;closeModal('#checkoutModal');return;}
      if(e.target.id==='quoteAddProductBtn'){state.shippingQuoteCarry=Boolean(state.shipping.method==='moto'&&state.shipping.address&&Number.isFinite(Number(state.shipping.lat))&&Number.isFinite(Number(state.shipping.lng))&&Number(state.shipping.costCents)>0);if(state.shippingQuoteCarry){saveLastShipping({withQuote:true,carry:true});updateSavedShippingCarry(true);}state.checkoutQuoteOnly=false;closeModal('#checkoutModal');renderCart();qs('#productos')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
      if(e.target.id==='acceptDeliveryCorrectionBtn'){const proposed=state.pendingDeliveryCorrection;if(proposed){commitDeliveryAddress(proposed);toast('Dirección confirmada y datos corregidos','success');}return;}if(e.target.id==='cancelDeliveryCorrectionBtn'){state.pendingDeliveryCorrection=null;state.deliveryMapPreview=null;renderCheckoutShipping();return;}if(e.target.id==='confirmDeliveryAddressBtn'){try{e.target.disabled=true;if(await confirmDeliveryAddress())toast('Dirección confirmada','success')}catch(err){toast(err.message,'error')}finally{e.target.disabled=false}return;}
      const localitySuggestion=e.target.closest('[data-delivery-locality]');if(localitySuggestion){const item=(state.deliveryLocalitySuggestions||[])[Number(localitySuggestion.dataset.deliveryLocality)];if(item){const d=state.deliveryAddress||{};d.locality=item.name||'';d.postalCode=item.postalCode||'';d.postalCodeSource='area';state.deliveryArea=null;resetDeliveryQuotes();d.addressInput='';d.selected=false;d.formattedAddress='';d.lat=null;d.lng=null;d.correoAddress=null;state.deliveryAddress=d;state.deliveryLocalitySuggestions=[];state.deliverySuggestions=[];saveDeliveryAddress();renderCheckoutShipping();}return;}
      const deliverySuggestion=e.target.closest('[data-delivery-suggestion]');if(deliverySuggestion){try{const done=await chooseDeliverySuggestion(deliverySuggestion.dataset.deliverySuggestion);if(done)toast('Dirección confirmada','success')}catch(err){toast(err.message,'error')}return;}
      const ship=e.target.closest('[data-shipping]'); if(ship && !ship.disabled){
        const method=ship.dataset.shipping;state.shipping.method=method;state.shipping.costCents=0;state.shipping.quoteId=null;state.coupon=null;
        if(method==='moto'){syncDeliveryToShipping();const q=state.shippingQuotes?.moto;if(q){state.shipping.costCents=Number(q.costCents)||0;state.shipping.distanceKm=q.distanceKm;state.shipping.quoteId=q.quoteId||null;}}
        else if(method==='correo'){state.shipping.correo=state.shipping.correo||{deliveryType:'homeDelivery',agencyId:'',agencyName:''};syncDeliveryToShipping();const q=(state.shipping.correo.deliveryType||'homeDelivery')==='agency'?state.shippingQuotes?.correoAgency:state.shippingQuotes?.correoHome;if(q){state.shipping.costCents=Number(q.costCents)||0;state.shipping.quoteId=q.quoteId||null;}}
        else if(method==='via_cargo'){const d=state.deliveryAddress||{};state.shipping.viaCargo??={destination:[d.locality,d.provinceName].filter(Boolean).join(', '),agency:'',deliveryType:'agency',acceptSeparatePayment:false};state.shipping.address=state.shipping.viaCargo.destination;state.shipping.lat=null;state.shipping.lng=null;state.shipping.distanceKm=null;}
        else if(method==='pickup'){state.shipping.costCents=0;state.shipping.address=state.config?.shipping?.pickup?.address||'Retiro en SALMOS';state.shipping.lat=null;state.shipping.lng=null;}
        renderCheckout();return;
      }
      const correoDelivery=e.target.closest('[data-correo-delivery]');if(correoDelivery){
        const type=correoDelivery.dataset.correoDelivery,prev=state.shipping.correo||{},d=state.deliveryAddress||{};
        if(type===prev.deliveryType)return;
        const home=deliveryReady()?{label:d.formattedAddress,formattedAddress:d.formattedAddress,lat:Number(d.lat),lng:Number(d.lng),address:d.correoAddress||null}:prev.homeSelection||null;
        state.shipping.correo={...prev,deliveryType:type,state:d.provinceCode||prev.state||'',postalCode:d.postalCode||prev.postalCode||'',homeSelection:home,agencyId:prev.agencyId||'',agencyName:prev.agencyName||''};
        state.shipping.costCents=0;state.shipping.quoteId=null;syncDeliveryToShipping();
        const cached=type==='agency'?state.shippingQuotes?.correoAgency:state.shippingQuotes?.correoHome;if(cached&&(type!=='agency'||(prev.agencyId&&String(cached.agencyId)===String(prev.agencyId)))){state.shipping.costCents=Number(cached.costCents)||0;state.shipping.quoteId=cached.quoteId||null;}
        state.coupon=null;renderCheckoutShipping();
        if(type==='agency'&&deliveryReady()&&!state.correoAgencies.length){setTimeout(()=>loadCorreoAgencies().catch(err=>toast(err.message,'error')),0);}
        return;
      }
      if(e.target.id==='loadCorreoAgenciesBtn'){try{e.target.disabled=true;await loadCorreoAgencies()}catch(err){toast(err.message,'error');state.correoAgenciesLoading=false;renderShippingDetail()}return;}
      const correoHomeSuggestion=e.target.closest('[data-correo-address-suggestion]');if(correoHomeSuggestion){try{const done=await chooseCorreoHomeSuggestion(correoHomeSuggestion.dataset.correoAddressSuggestion);if(done)toast('Dirección seleccionada','success')}catch(err){toast(err.message,'error')}return;}
      if(e.target.id==='quoteCorreoBtn'){try{e.target.disabled=true;e.target.textContent='Calculando...';await quoteCorreoShipping()}catch(err){toast(err.message,'error');e.target.disabled=false;e.target.textContent='Calcular envío'}return;}
      const correoAgency=e.target.closest('[data-correo-agency]');if(correoAgency){try{await selectCorreoAgency(correoAgency.dataset.correoAgency);toast('Sucursal seleccionada','success')}catch(err){toast(err.message,'error')}return;}
      if(e.target.id==='useLocationBtn'){ try{e.target.disabled=true;await useCurrentLocation();}catch(err){toast(err.message,'error')}finally{e.target.disabled=false;} return; }
      if(e.target.id==='toSummaryBtn'){if(!canContinueShipping()){toast('Completá y confirmá los datos del envío.','error');return;} if(!state.shipping.method) return; if(['moto','correo'].includes(state.shipping.method)&&!state.shipping.costCents){toast(state.shipping.method==='moto'?'Primero calculá la motomensajería.':'Primero completá y calculá el envío por Correo Argentino.','error');return;} state.checkoutStep=3;renderCheckout();return; }
      if(e.target.id==='backShippingBtn'){state.checkoutStep=2;renderCheckout();return;}
      if(e.target.id==='applyCouponBtn'){await applyCouponCode();return;}
      if(e.target.id==='removeCouponBtn'){removeCouponCode();return;}
      if(e.target.id==='payBtn'){await createOrderAndPay();return;}
      if(e.target.id==='finishNoPayBtn'){closeModal('#checkoutModal');return;}
    });
    document.addEventListener('change',async e=>{
      if(e.target.id==='deliveryProvinceSelect'){
        const d=state.deliveryAddress||{};d.provinceCode=e.target.value;d.provinceName=deliveryProvinceName(e.target.value);d.locality='';d.postalCode='';d.postalCodeSource='';d.addressInput='';d.formattedAddress='';d.lat=null;d.lng=null;d.selected=false;d.correoAddress=null;state.deliveryAddress=d;state.deliveryArea=null;state.deliverySuggestSeq++;state.deliveryLocalitySeq++;state.deliveryLocalitySuggestions=[];state.deliverySuggestions=[];state.pendingDeliveryCorrection=null;state.deliveryMapPreview=null;resetDeliveryQuotes();state.deliveryValidationSeq=(state.deliveryValidationSeq||0)+1;refreshDeliveryAddressStatus();renderCheckoutShippingPriceOnly();saveDeliveryAddress();
        const loc=qs('#deliveryLocalityInput'),addr=qs('#deliveryAddressInput'),cp=qs('#deliveryPostalInput');if(loc)loc.value='';if(addr)addr.value='';if(cp)cp.value='';paintDeliverySuggestions();
        try{await resolveDeliveryArea(true)}catch{}await renderDeliveryMap().catch(()=>{});renderShippingDetail();return;
      }
      if(e.target.id==='correoProvinceSelect'){
        const ca=state.shipping.correo||{};ca.state=e.target.value;ca.address=null;ca.homeSelection=null;ca.agencyId='';ca.agencyName='';ca.inputAddress='';ca.agencyReference='';state.shipping.correo=ca;
        state.correoFilterArea=null;state.correoMapPreview=null;state.correoAgencies=[];state.correoAddressSuggestions=[];state.shipping.address=null;state.shipping.lat=null;state.shipping.lng=null;state.shipping.costCents=0;
        renderShippingDetail();
        if(ca.state||validCorreoPostal(ca.postalCode||'')){try{await resolveCorreoFilterArea(true);renderShippingDetail();}catch(err){toast(err.message,'error')}}
        return;
      }
    });
    document.addEventListener('input',e=>{
      if(['deliveryLocalityInput','deliveryPostalInput','deliveryAddressInput'].includes(e.target.id)){
        const d=state.deliveryAddress||{};
        if(e.target.id==='deliveryLocalityInput'){d.locality=e.target.value;d.addressInput='';d.postalCode='';d.postalCodeSource='';d.selected=false;d.formattedAddress='';d.lat=null;d.lng=null;d.correoAddress=null;const addr=qs('#deliveryAddressInput'),cp=qs('#deliveryPostalInput');if(addr)addr.value='';if(cp)cp.value='';}
        if(e.target.id==='deliveryPostalInput'){d.postalCode=e.target.value.replace(/\s+/g,'').toUpperCase();d.postalCodeSource='manual';d.selected=false;d.formattedAddress='';d.lat=null;d.lng=null;d.correoAddress=null;}
        if(e.target.id==='deliveryAddressInput'){if(d.postalCodeSource!=='manual'||d.selected){d.postalCode='';d.postalCodeSource='';const cp=qs('#deliveryPostalInput');if(cp)cp.value='';}d.addressInput=e.target.value;d.selected=false;d.formattedAddress='';d.lat=null;d.lng=null;d.correoAddress=null;}
        state.deliveryAddress=d;state.deliveryArea=null;state.deliverySuggestSeq++;state.deliveryLocalitySeq++;state.deliverySuggestions=[];paintDeliverySuggestions();state.pendingDeliveryCorrection=null;state.deliveryMapPreview=null;resetDeliveryQuotes();state.shipping.address=null;state.shipping.lat=null;state.shipping.lng=null;if(state.shipping.correo){state.shipping.correo.address=null;state.shipping.correo.homeSelection=null;state.shipping.correo.postalCode=d.postalCode||'';}state.deliveryValidationSeq=(state.deliveryValidationSeq||0)+1;refreshDeliveryAddressStatus();renderCheckoutShippingPriceOnly();saveDeliveryAddress();clearTimeout(state.deliverySuggestTimer);
        if(e.target.id==='deliveryAddressInput'){const value=e.target.value;state.deliverySuggestTimer=setTimeout(()=>fetchDeliverySuggestions(value).catch(err=>{if(err?.status!==422)toast(err.message,'error')}),260);}else if(e.target.id==='deliveryLocalityInput'){const value=e.target.value;state.deliverySuggestTimer=setTimeout(()=>fetchDeliveryLocalities(value).catch(()=>{}),220);}else{
          state.deliverySuggestTimer=setTimeout(async()=>{try{await resolveDeliveryArea(true);await renderDeliveryMap()}catch{}},420);
        }
        return;
      }
      if(e.target.id==='correoPostalCode'){
        const input=e.target,ca=state.shipping.correo||{};ca.postalCode=input.value.replace(/\s+/g,'').toUpperCase();ca.address=null;ca.homeSelection=null;ca.agencyId='';ca.agencyName='';ca.inputAddress='';ca.agencyReference='';state.shipping.correo=ca;
        state.correoFilterArea=null;state.correoMapPreview=null;state.correoAgencies=[];state.correoAddressSuggestions=[];state.shipping.address=null;state.shipping.lat=null;state.shipping.lng=null;state.shipping.costCents=0;
        clearTimeout(state.correoSuggestTimer);const seq=++state.correoSuggestSeq;state.correoSuggestTimer=setTimeout(async()=>{
          if(seq!==state.correoSuggestSeq)return;
          if(ca.postalCode&&!validCorreoPostal(ca.postalCode)){syncCorreoFilterControls();await renderCorreoMap().catch(()=>{});return;}
          if(!ca.postalCode&&!ca.state){state.correoFilterArea=null;state.correoMapPreview=null;syncCorreoFilterControls();await renderCorreoMap().catch(()=>{});return;}
          try{await resolveCorreoFilterArea(true);if(seq!==state.correoSuggestSeq)return;syncCorreoFilterControls();await renderCorreoMap();}catch(err){toast(err.message,'error')}
        },500);return;
      }
      if(e.target.id==='correoAgencyReferenceInput'){
        const value=e.target.value,ca=state.shipping.correo||{};ca.agencyReference=value;ca.agencyId='';ca.agencyName='';state.shipping.correo=ca;state.shipping.address=null;state.shipping.lat=null;state.shipping.lng=null;state.shipping.costCents=0;state.correoAgencies=[];
        clearTimeout(state.correoSuggestTimer);state.correoSuggestTimer=setTimeout(()=>previewCorreoAddress(value).catch(()=>{}),260);return;
      }
      if(e.target.id!=='correoAddressInput')return;
      const value=e.target.value;const ca=state.shipping.correo||{};ca.inputAddress=value;ca.address=null;ca.homeSelection=null;state.shipping.correo=ca;state.shipping.address=null;state.shipping.lat=null;state.shipping.lng=null;state.shipping.costCents=0;state.correoLastParcel=null;
      clearTimeout(state.correoSuggestTimer);state.correoSuggestTimer=setTimeout(async()=>{
        await fetchCorreoSuggestions('home',value).catch(err=>toast(err.message,'error'));
      },280);
    });
  }


  let deferredInstallPrompt=null;
  function initInfoRotator(){
  }
  function initPwaInstall(){
    window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstallPrompt=e;qs('#pwaInstallBtn')?.classList.remove('hidden')});
    window.addEventListener('appinstalled',()=>{deferredInstallPrompt=null;qs('#pwaInstallBtn')?.classList.add('hidden');toast('SALMOS quedó instalada','success')});
    qs('#pwaInstallBtn')?.addEventListener('click',async()=>{if(!deferredInstallPrompt){toast('Usá la opción “Instalar aplicación” de tu navegador.');return;}deferredInstallPrompt.prompt();await deferredInstallPrompt.userChoice;deferredInstallPrompt=null;qs('#pwaInstallBtn')?.classList.add('hidden')});
  }

  function customFamily(value){
    const key=String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if(/shirt|remera|camiseta/.test(key))return 'shirt';
    if(/chomba|polo/.test(key))return 'chomba';
    if(/hoodie|buzo/.test(key))return 'hoodie';
    if(/gorra|cap/.test(key))return 'cap';
    if(/taza|mug/.test(key))return 'mug';
    if(/vaso|glass/.test(key))return 'glass';
    if(/termo|thermos/.test(key))return 'thermos';
    if(/bolso|bag/.test(key))return 'bag';
    if(/libro|cuaderno|agenda|album|figurita|colorear|actividades/.test(key))return 'book';
    return key.replace(/s$/,'').trim();
  }
  function customDesignMatches(form,items){
    if(form.elements.kind.value!=='clothing')return items;
    const type=customProductTypes().find(t=>t.code===form.elements.subtype?.value),family=customFamily(type?.code||type?.label);
    return items.filter(d=>customFamily(d.category_name)===family);
  }
  function customColorKey(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();}
  function customColorCss(value){
    const key=customColorKey(value);
    if(/^#[0-9a-f]{3,8}$/i.test(key))return key;
    const map={'negro':'#171717','negra':'#171717','black':'#171717','blanco':'#ffffff','blanca':'#ffffff','white':'#ffffff','gris':'#9a9a9a','gris melange':'#b0b0b0','gris claro':'#cfd2d5','gris oscuro':'#555555','azul':'#2d55a0','azul marino':'#172c4d','celeste':'#8bc5e8','rosa':'#e68bb2','rosa bebe':'#f4c8d9','rosado':'#e68bb2','rojo':'#bd202c','bordo':'#70263c','verde':'#338653','verde militar':'#596347','verde agua':'#77bfac','amarillo':'#e9cb52','naranja':'#e78a39','marron':'#704b35','beige':'#d8bd99','crema':'#f3e6d2','crudo':'#f3e6d2','natural':'#f3e6d2','arena':'#d2b48c','lila':'#b59ada','violeta':'#73529d'};
    return map[key]||'#d5d5d5';
  }
  function paintCustomColors(form,items=[]){
    const host=qs('[data-custom-color-options]',form);if(!host)return;
    const selected=selectedSalmosDesigns(form),ids=new Set(selected.map(d=>Number(d.id)));
    const chosen=ids.size?items.filter(d=>ids.has(Number(d.id))):items;
    const colors=new Map();
    for(const d of chosen)for(const value of d.colors||[]){if(value)colors.set(customColorKey(value),value);}
    const family=customFamily(form.elements.subtype?.value);
    if(['shirt','chomba','hoodie'].includes(family)&&!colors.has('negro')&&!colors.has('negra'))colors.set('negro','Negro');
    const options=[...colors.values()].sort((a,b)=>Number(!/^negr[oa]$/i.test(a))-Number(!/^negr[oa]$/i.test(b))||a.localeCompare(b,'es'));
    const input=form.elements.customColor,previous=input.value,current=options.find(c=>customColorKey(c)===customColorKey(previous))||options[0]||'';
    input.value=current;
    const circle=c=>'<span aria-hidden="true" style="display:inline-block;width:23px;height:23px;border-radius:50%;background:'+customColorCss(c)+';border:1px solid #999;flex:none"></span>';
    host.innerHTML=options.length?'<details style="position:relative"><summary style="display:flex;align-items:center;gap:8px;cursor:pointer;list-style:none">'+circle(current)+'<span>'+escapeHtml(current)+'</span><span style="margin-left:auto">⌄</span></summary><div style="display:flex;flex-wrap:wrap;gap:8px;padding:9px 0">'+options.map(c=>'<button type="button" class="btn btn-ghost" data-custom-color="'+escapeHtml(c)+'" title="'+escapeHtml(c)+'" aria-pressed="'+(c===current)+'" style="padding:4px;display:inline-flex;align-items:center;gap:5px">'+circle(c)+'<small>'+escapeHtml(c)+'</small></button>').join('')+'</div></details>':'<small>Indicá el color deseado en Aclaraciones.</small>';
    host.onclick=e=>{const b=e.target.closest('[data-custom-color]');if(!b)return;input.value=b.dataset.customColor;paintCustomColors(form,items);};
  }
  async function loadSalmosDesignCatalog(){
    if(state.designCatalogLoaded)return state.designCatalog;
    if(state.designCatalogPromise)return state.designCatalogPromise;
    state.designCatalogPromise=api('/api/designs').then(d=>{
      state.designCatalog=Array.isArray(d?.items)?d.items:[];
      state.designCatalogLoaded=true;
      return state.designCatalog;
    }).finally(()=>{state.designCatalogPromise=null});
    return state.designCatalogPromise;
  }
  function selectedSalmosDesigns(form){
    const ids=qsa('[name="selectedDesignIds"]:checked',form).map(x=>Number(x.value)).filter(Number.isInteger);
    const byId=new Map(state.designCatalog.map(d=>[Number(d.id),d]));
    return ids.map(id=>byId.get(id)||{id,name:`Diseño #${id}`}).filter(Boolean);
  }
  function updateDesignPickerCards(form){
    qsa('.salmos-design-card',form).forEach(card=>card.classList.toggle('selected',Boolean(qs('input[type="checkbox"]',card)?.checked)));
  }
  function syncDtfRowsFromSelectedDesigns(form){
    if(form.elements.kind?.value!=='dtf'||form.elements.designSource?.value!=='salmos')return;
    const selected=selectedSalmosDesigns(form);if(!selected.length)return;
    const list=qs('#customDtfDesignList',form);if(!list)return;
    const designMode=form.elements.designMode?.value||'same';
    if(designMode==='same_sizes'){
      const name=selected[0].name;
      const rows=qsa('[data-dtf-design-row]',list);
      if(!rows.length)list.innerHTML=dtfDesignRow(0,{label:name});
      qsa('[data-dtf-design-row]',list).forEach((row,i)=>{const input=qs('[data-dtf-label]',row);if(input)input.value=name;});
      return;
    }
    const existing=new Map(collectDtfDesigns(form).map(d=>[String(d.label||'').trim(),d]));
    const wanted=designMode==='same'?selected.slice(0,1):selected;
    list.innerHTML=wanted.map((d,i)=>dtfDesignRow(i,{...(existing.get(d.name)||{}),label:d.name})).join('');
  }
  async function refreshSalmosDesignPicker(form){
    const box=qs('#salmosDesignPicker',form);if(!box)return;
    const source=form.elements.designSource?.value||'personalizado',request=(form._designRequest||0)+1;form._designRequest=request;
    box.classList.toggle('hidden',source!=='salmos');
    if(source!=='salmos'){if(form.elements.kind.value==='clothing'){try{const all=await loadSalmosDesignCatalog();if(form._designRequest===request&&form.isConnected)paintCustomColors(form,customDesignMatches(form,all));}catch{}}return;}
    const previous=new Set(qsa('[name="selectedDesignIds"]:checked',form).map(x=>Number(x.value)));
    const initialId=Number(form.elements.productId?.value)||0;
    box.innerHTML='<div class="salmos-design-loading">Cargando diseños SALMOS…</div>';
    try{
      const all=await loadSalmosDesignCatalog();if(form._designRequest!==request||!form.isConnected||box!==qs('#salmosDesignPicker',form))return;
      const items=customDesignMatches(form,all);
      if(form.elements.kind.value==='clothing')paintCustomColors(form,items);
      if(!items.length){box.innerHTML='<div class="notice">Todavía no hay diseños publicados para elegir.</div>';return;}
      box.innerHTML=`<div class="salmos-design-picker-head"><strong>Elegí diseño SALMOS</strong><small>Podés marcar uno o varios.</small></div><div class="salmos-design-grid">${items.map(d=>{const checked=previous.has(Number(d.id))||(!previous.size&&initialId===Number(d.id));return `<label class="salmos-design-card ${checked?'selected':''}"><input type="checkbox" name="selectedDesignIds" value="${Number(d.id)}" ${checked?'checked':''}><span class="salmos-design-thumb">${d.primary_image_url?`<img src="${escapeHtml(d.primary_image_url)}" alt="${escapeHtml(d.name)}" loading="lazy">`:'<span>SALMOS</span>'}</span><span class="salmos-design-name">${escapeHtml(d.name)}</span></label>`}).join('')}</div>`;
      if(form.elements.kind?.value==='dtf'&&['same','same_sizes'].includes(form.elements.designMode?.value||'same')){
        const checked=qsa('[name="selectedDesignIds"]:checked',form);checked.slice(1).forEach(x=>x.checked=false);
      }
      updateDesignPickerCards(form);
      if(form.elements.kind.value==='clothing')paintCustomColors(form,items);
      syncDtfRowsFromSelectedDesigns(form);
      if(form.elements.kind?.value==='dtf')updateDtfEstimate(form);
    }catch(err){box.innerHTML=`<div class="notice">No pudimos cargar los diseños. ${escapeHtml(err.message||'')}</div>`;}
  }
  function bindDesignPicker(form){
    if(form.dataset.designPickerBound==='1')return;form.dataset.designPickerBound='1';
    form.addEventListener('change',e=>{
      if(e.target.name==='designSource'||(e.target.name==='subtype'&&form.elements.kind.value==='clothing')){refreshSalmosDesignPicker(form);return;}
      if(e.target.name==='designMode'){
        if(['same','same_sizes'].includes(form.elements.designMode?.value||'same')){
          const checked=qsa('[name="selectedDesignIds"]:checked',form);checked.slice(1).forEach(x=>x.checked=false);
        }
        updateDesignPickerCards(form);syncDtfRowsFromSelectedDesigns(form);updateDtfEstimate(form);return;
      }
      if(e.target.name==='selectedDesignIds'){
        if(form.elements.kind?.value==='dtf'&&['same','same_sizes'].includes(form.elements.designMode?.value||'same')&&e.target.checked){qsa('[name="selectedDesignIds"]',form).forEach(x=>{if(x!==e.target)x.checked=false;});}
        updateDesignPickerCards(form);syncDtfRowsFromSelectedDesigns(form);if(form.elements.kind?.value==='dtf')updateDtfEstimate(form);else paintCustomColors(form,customDesignMatches(form,state.designCatalog||[]));
      }
    });
  }

  function customFileModeHint(kind,subtype,mode,material='textile'){
    if(kind!=='dtf')return 'Podés adjuntar imágenes o archivos de referencia. El original se guarda sin recomprimir.';
    const policy=window.SalmosOrderPricing.normalize(state.config?.customPricing||{}),row=policy.dtf[material==='uv'?'uv':'textile'],price=subtype==='individual'?(mode==='configure'?row.individualConfigureCents:row.individualReadyCents):(mode==='configure'?row.configureCents:row.readyCents);
    return `${material==='uv'?'DTF UV':'DTF Textil'} · ${subtype==='individual'?'por diseño':`${row.widthCm} × ${row.lengthCm} cm`}: ${money(price)}. ${mode==='ready'?`PNG a 300 DPI${subtype==='sheet'?`, máximo ${row.widthCm} × ${row.lengthCm} cm`:''}.`:'Podés subir el diseño como lo tengas.'}`;
  }

  async function readPngInfo(file){
    const buf=await file.arrayBuffer(),v=new DataView(buf);
    const sig=[137,80,78,71,13,10,26,10];for(let i=0;i<8;i++)if(v.getUint8(i)!==sig[i])throw new Error('No es un PNG válido.');
    const width=v.getUint32(16),height=v.getUint32(20);let dpi=null,off=8;
    while(off+12<=buf.byteLength){const len=v.getUint32(off),type=String.fromCharCode(v.getUint8(off+4),v.getUint8(off+5),v.getUint8(off+6),v.getUint8(off+7));if(type==='pHYs'&&len>=9){const x=v.getUint32(off+8),unit=v.getUint8(off+16);if(unit===1)dpi=x*0.0254;break;}off+=12+len;}
    return {width,height,dpi};
  }
  async function validateReadyDtfFiles(files,subtype,material='textile'){
    const length=material==='uv'?50:100,maxHeight=Math.ceil(length/2.54*300);
    const results=[];for(const f of files){
      try{
        if(f.type!=='image/png'&&!/\.png$/i.test(f.name))throw new Error('Debe ser PNG');
        const inf=await readPngInfo(f);
        if(!inf.dpi||Math.abs(inf.dpi-300)>6)throw new Error(inf.dpi?`DPI detectados: ${Math.round(inf.dpi)} (se requieren 300)`:'El PNG no informa 300 DPI');
        if(subtype==='sheet'&&(inf.width>6851||inf.height>maxHeight))throw new Error(`Supera 58 × ${length} cm a 300 DPI (${inf.width}×${inf.height}px)`);
        results.push({file:f,ok:true,text:`${f.name}: ${inf.width}×${inf.height}px · ${Math.round(inf.dpi)} DPI`});
      }catch(e){results.push({file:f,ok:false,text:`${f.name}: ${e.message}`});}
    }return results;
  }
  const customFileUrls = new Set();
  function releaseCustomFilePreviews() {
    for (const url of customFileUrls) URL.revokeObjectURL(url);
    customFileUrls.clear();
  }
  function customAttachmentInput(accept, hint='') {
    return `<div class="field full custom-attachments">
      <span class="custom-attachments-title">Archivos / referencias</span>
      <div class="custom-attachment-control">
        <input class="visually-hidden" id="customOrderFiles" name="files" type="file" multiple accept="${accept}">
        <label class="btn btn-secondary custom-attachment-button" for="customOrderFiles">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>
          Adjuntar archivos
        </label>
      </div>
      <div class="custom-file-hint" id="customFileHint">${escapeHtml(hint)}</div>
      <div class="custom-attachment-previews" aria-live="polite"></div>
      <div class="custom-file-checks" id="customFileChecks"></div>
    </div>`;
  }
  function renderCustomFilePreviews(input) {
    releaseCustomFilePreviews();
    const host = qs('.custom-attachment-previews',input.form);
    host.replaceChildren();
    for (const file of input.files) {
      const item = document.createElement('figure'), caption = document.createElement('figcaption');
      item.className = 'custom-attachment-card';
      caption.textContent = file.name;
      caption.title = file.name;
      const fallback = document.createElement('span');
      fallback.className = 'custom-attachment-format';
      fallback.textContent = (file.name.match(/\.([a-z0-9]{1,8})$/i)?.[1] || 'Archivo').toUpperCase();
      if (file.type.startsWith('image/') || file.type === 'application/pdf') {
        const url = URL.createObjectURL(file);
        customFileUrls.add(url);
        if (file.type === 'application/pdf') {
          const preview = document.createElement('object');
          preview.className = 'custom-attachment-pdf';
          preview.type = 'application/pdf';
          preview.data = url+'#toolbar=0&navpanes=0&page=1';
          preview.setAttribute('aria-label','Vista previa de '+file.name);
          preview.append(fallback);
          item.append(preview);
        } else {
          const img = new Image();
          img.alt = 'Vista previa de '+file.name;
          img.src = url;
          img.addEventListener('error',()=>img.replaceWith(fallback),{once:true});
          item.append(img);
        }
      } else item.append(fallback);
      item.append(caption);
      host.append(item);
    }
  }
  function closeCustomOrder(){closeModal('#customOrderModal');}
  function dtfDesignRow(index,{label='',widthCm=30,heightCm=30,quantity=1}={}){
    return `<div class="custom-dtf-design-row" data-dtf-design-row>
      <div class="design-label-field"><label>Diseño</label><input class="input" data-dtf-label value="${escapeHtml(label||`Diseño ${index+1}`)}" placeholder="Nombre o referencia"></div>
      <div><label>Ancho cm</label><input class="input" data-dtf-width type="number" min="1" max="58" step="0.5" value="${Number(widthCm)||30}"></div>
      <div><label>Alto cm</label><input class="input" data-dtf-height type="number" min="1" max="100" step="0.5" value="${Number(heightCm)||30}"></div>
      <div><label>Cantidad</label><input class="input" data-dtf-qty type="number" min="1" max="999" value="${Number(quantity)||1}"></div>
      <button class="custom-dtf-remove" type="button" data-remove-dtf-design aria-label="Quitar diseño">×</button>
    </div>`;
  }
  function collectDtfDesigns(form){
    return qsa('[data-dtf-design-row]',form).map((row,i)=>({
      label:qs('[data-dtf-label]',row)?.value.trim()||`Diseño ${i+1}`,
      widthCm:Math.max(1,Math.min(58,Number(qs('[data-dtf-width]',row)?.value)||30)),
      heightCm:Math.max(1,Math.min(100,Number(qs('[data-dtf-height]',row)?.value)||30)),
      quantity:Math.max(1,Math.min(999,Math.trunc(Number(qs('[data-dtf-qty]',row)?.value)||1)))
    }));
  }
  function customProductTypes(){return state.config?.customProductTypes||window.SalmosOrderPricing.productTypes();}
  function customProductTypeFor(product){const type=product?.production_catalog?.materialType||'',promo=promotionProductType(product?.category_slug||product?.category_name,product?.fit);return customProductTypes().find(t=>t.code===promo)||customProductTypes().find(t=>t.code===type)||customProductTypes().find(t=>t.promotionType===promo);}
  function dtfEstimate(form){
    const designs=collectDtfDesigns(form),totalQty=designs.reduce((n,d)=>n+d.quantity,0),material=form.elements.dtfMaterial?.value||'textile',row=window.SalmosOrderPricing.normalize(state.config?.customPricing||{}).dtf[material];
    const quote=window.SalmosOrderPricing.quote(state.config?.customPricing||{},{kind:'dtf',subtype:form.elements.subtype.value,dtfMaterial:material,fileMode:form.elements.fileMode.value,quantity:totalQty,requestedSheets:Number(form.elements.requestedSheets?.value)||1,designs,promotionType:'dtf_'+material},state.config?.promotions||[]);
    return {...quote,designs,totalQty,totalArea:designs.reduce((n,d)=>n+d.widthCm*d.heightCm*d.quantity,0),requestedSheets:form.elements.subtype.value==='sheet'?Number(form.elements.requestedSheets?.value)||1:0,areaSheets:quote.areaUnits,estimatedSheets:form.elements.subtype.value==='sheet'?quote.units:0,totalPesos:quote.totalCents/100,unitPesos:quote.unitCents/100,row};
  }
  function quoteSummaryHtml(quote,unitLabel='unidad'){
    if(quote.totalCents==null)return '<strong>Precio a cotizar.</strong> Te confirmamos el importe y la seña del 50% antes de producir.';
    return `<div class="custom-quote-row"><span>${quote.units} × ${money(quote.unitCents)} / ${unitLabel}</span><span>${money(quote.subtotalCents)}</span></div>${quote.discountCents?`<div class="custom-quote-row custom-quote-saving"><span>${escapeHtml(quote.label)}</span><strong>− ${money(quote.discountCents)}</strong></div>`:''}<div class="custom-quote-row"><strong>Total estimado</strong><strong class="custom-dtf-price">${money(quote.totalCents)}</strong></div><small>Seña estimada del 50%: ${money(quote.depositCents)}. Envío a coordinar.</small>`;
  }
  function updateDtfEstimate(form){
    const box=qs('#customDtfEstimate',form);if(!box)return;
    try{const quote=dtfEstimate(form),individual=form.elements.subtype.value==='individual',uv=form.elements.dtfMaterial?.value==='uv';box.innerHTML=quoteSummaryHtml(quote,individual?'diseño':uv?'medio metro':'metro')+(individual?'':`<p class="custom-file-hint">Plancha: ${quote.row.widthCm} × ${quote.row.lengthCm} cm. Mínimo por superficie: ${quote.areaSheets}. El acomodo final se confirma antes de producir.</p>`);}catch(error){box.textContent=error.message;}
  }
  function updateCustomProductEstimate(form,product){
    const box=qs('#customProductEstimate',form);if(!box)return;const type=customProductTypes().find(t=>t.code===form.elements.subtype.value),reference=product&&customProductTypeFor(product)?.code===type?.code&&form.elements.finish?.value!=='lisa'?Number(product.price_cents):null;
    try{const quote=window.SalmosOrderPricing.quote(state.config?.customPricing||{},{kind:'clothing',productType:type?.code,quantity:Number(form.elements.quantity.value),finish:form.elements.finish?.value,promotionType:type?.promotionType},state.config?.promotions||[],reference);box.innerHTML=quoteSummaryHtml(quote);}catch(error){box.textContent=error.message;}
  }
  function renderCustomDynamicFields(form,kind,product=null){
    const host=qs('#customDynamicFields',form);if(!host)return;
    const productName=product?.name||form.elements.productName?.value||'';
    if(kind==='clothing'){
      host.innerHTML=`
        <div class="custom-order-section-title">PRODUCTOS por pedido</div>
        <div class="field"><label>Producto</label><select class="select" name="subtype">${customProductTypes().map(t=>`<option value="${escapeHtml(t.code)}" ${t.code===customProductTypeFor(product)?.code?'selected':''}>${escapeHtml(t.label)}</option>`).join('')}</select></div>
        <div class="field"><label>Terminación</label><select class="select" name="finish"><option value="estampada">Estampada</option><option value="lisa">Lisa</option></select></div>
        <div class="field"><label>Diseño</label><select class="select" name="designSource"><option value="salmos" selected>Diseño SALMOS</option><option value="personalizado">Diseño personalizado</option></select></div>
        <div class="field"><label>Cantidad</label><input class="input" type="number" name="quantity" min="1" value="1"></div>
        <div class="field full"><label>Color del producto</label><input type="hidden" name="customColor" value="Negro"><div data-custom-color-options><span style="display:inline-flex;align-items:center;gap:8px"><span style="width:23px;height:23px;border-radius:50%;background:#171717"></span> Negro · Cargando colores…</span></div></div>
        <div class="custom-dtf-estimate field full" id="customProductEstimate" aria-live="polite"></div><div class="field full salmos-design-picker hidden" id="salmosDesignPicker"></div>
        ${customAttachmentInput('image/*,application/pdf,.psd,.ai,.eps,.svg','Podés adjuntar referencias. Guardamos el original sin recomprimir.')}`;
      return;
    }
    host.innerHTML=`
      <div class="custom-order-section-title">DTF Textil / DTF UV</div>
      <div class="field"><label>Material</label><select class="select" name="dtfMaterial"><option value="textile">DTF Textil</option><option value="uv">DTF UV</option></select></div>
      <div class="field"><label>Modalidad</label><select class="select" name="subtype"><option value="sheet" data-dtf-sheet-option>Por plancha / metro (58 × 100 cm)</option><option value="individual">Diseño individual</option></select></div>
      <div class="field"><label>Preparación del archivo</label><select class="select" name="fileMode"><option value="ready">Listo para imprimir</option><option value="configure">A configurar</option></select></div>
      <div class="field"><label>Origen del diseño</label><select class="select" name="designSource"><option value="salmos">Diseño SALMOS</option><option value="personalizado" selected>Diseño personalizado</option></select></div>
      <div class="field"><label>Diseños</label><select class="select" name="designMode"><option value="same">Mismo diseño · misma medida</option><option value="same_sizes">Mismo diseño · diferentes medidas</option><option value="different">Diseños diferentes</option></select></div>
      <div class="field full salmos-design-picker hidden" id="salmosDesignPicker"></div>
      <div class="field" data-sheet-request-field><label data-dtf-quantity-label>Metros / planchas solicitadas</label><input class="input" type="number" name="requestedSheets" min="1" step="1" value="1"><div class="custom-file-hint" data-dtf-sheet-hint>1 plancha = 58 × 100 cm = 1 metro.</div></div>
      <div class="custom-dtf-builder">
        <div class="custom-dtf-builder-head"><strong>Tamaño y cantidad de cada diseño</strong><button class="btn btn-ghost hidden" type="button" id="addDtfDesignBtn">+ Agregar diseño</button></div>
        <div class="custom-dtf-design-list" id="customDtfDesignList">${dtfDesignRow(0)}</div>
        <div class="custom-dtf-estimate" id="customDtfEstimate" aria-live="polite"></div>
      </div>
      ${customAttachmentInput('image/*,application/pdf,.psd,.ai,.eps,.svg,.tif,.tiff')}`;
    bindDtfBuilder(form);
  }
  function bindDtfBuilder(form){
    form._dtfEvents?.abort();form._dtfEvents=new AbortController();const events={signal:form._dtfEvents.signal};
    const sync=()=>{
      if(form.elements.kind.value!=='dtf')return;
      const material=form.elements.dtfMaterial?.value||'textile',length=material==='uv'?50:100;
      qs('[data-dtf-sheet-option]',form).textContent=material==='uv'?'Por medio metro (58 × 50 cm)':'Por plancha / metro (58 × 100 cm)';
      qs('[data-dtf-quantity-label]',form).textContent=material==='uv'?'Medios metros / planchas solicitadas':'Metros / planchas solicitadas';
      qs('[data-dtf-sheet-hint]',form).textContent=`1 plancha = 58 × ${length} cm = ${material==='uv'?'medio metro':'1 metro'}.`;
      qsa('[data-dtf-height]',form).forEach(input=>input.max=String(length));
      const subtype=form.elements.subtype?.value||'sheet',mode=form.elements.fileMode?.value||'ready',designMode=form.elements.designMode?.value||'same';
      const sheetField=qs('[data-sheet-request-field]',form);if(sheetField)sheetField.classList.toggle('hidden',subtype!=='sheet');
      const designSource=form.elements.designSource?.value||'personalizado';
      const add=qs('#addDtfDesignBtn',form);
      if(add){
        add.textContent=designMode==='same_sizes'?'+ Agregar medida':'+ Agregar diseño';
        add.classList.toggle('hidden',designMode==='same'||(designMode==='different'&&designSource==='salmos'));
      }
      const rows=qsa('[data-dtf-design-row]',form);if(designMode==='same'&&rows.length>1)rows.slice(1).forEach(r=>r.remove());
      if(designSource==='salmos')syncDtfRowsFromSelectedDesigns(form);
      const currentRows=qsa('[data-dtf-design-row]',form);
      qsa('[data-remove-dtf-design]',form).forEach((b,i)=>b.classList.toggle('hidden',designMode==='same'||(i===0&&currentRows.length===1)));
      const hint=qs('#customFileHint',form);if(hint)hint.textContent=customFileModeHint('dtf',subtype,mode,material);
      updateDtfEstimate(form);
    };
    form.addEventListener('input',e=>{if(e.target.closest('#customDynamicFields'))sync();},events);
    form.addEventListener('change',async e=>{
      if(e.target.closest('#customDynamicFields'))sync();
      if(e.target.id==='customOrderFiles'){
        const checks=qs('#customFileChecks',form);
        if(checks) checks.replaceChildren();
        if(form.elements.fileMode?.value!=='ready') return;
        const files=e.target.files;
        const res=await validateReadyDtfFiles([...files],form.elements.subtype.value,form.elements.dtfMaterial?.value);
        if(checks?.isConnected && files===e.target.files) checks.innerHTML=res.map(x=>`<div class="custom-file-check ${x.ok?'ok':'bad'}">${escapeHtml(x.ok?'✓ '+x.text:'✕ '+x.text)}</div>`).join('');
      }
    },events);
    qs('#addDtfDesignBtn',form)?.addEventListener('click',()=>{const list=qs('#customDtfDesignList',form);if(!list)return;const mode=form.elements.designMode?.value||'same';const selected=selectedSalmosDesigns(form);const label=mode==='same_sizes'&&form.elements.designSource?.value==='salmos'&&selected[0]?selected[0].name:'';list.insertAdjacentHTML('beforeend',dtfDesignRow(qsa('[data-dtf-design-row]',form).length,{label}));sync();});
    qs('#customDtfDesignList',form)?.addEventListener('click',e=>{const b=e.target.closest('[data-remove-dtf-design]');if(!b)return;b.closest('[data-dtf-design-row]')?.remove();sync();});
    sync();
  }
  function renderCustomConditions(form) {
    const host=qs('[data-custom-order-conditions]',form);
    const fields=form.elements;
    const request={kind:fields.kind.value,subtype:fields.subtype?.value,finish:fields.finish?.value,
      dtfMaterial:fields.dtfMaterial?.value,fileMode:fields.fileMode?.value};
    const conditions=window.SalmosOrderPricing.conditionsFor(state.config?.customPricing,request);
    host.hidden=!conditions.length;
    const html=conditions.length?`<strong>Condiciones del pedido</strong><ul>${conditions.map(rule=>`<li>${escapeHtml(rule.text)}</li>`).join('')}</ul>`:'';
    if(host.innerHTML!==html)host.innerHTML=html;
  }
  function setCustomKind(form,kind,product=null){
    if(form.elements.kind.value===kind && form.elements.files) return;
    releaseCustomFilePreviews();
    if(kind!=='dtf')form._dtfEvents?.abort();
    form.elements.kind.value=kind;
    qsa('[data-custom-type]',form).forEach(b=>b.classList.toggle('active',b.dataset.customType===kind));
    renderCustomDynamicFields(form,kind,product);
    if(kind==='clothing')updateCustomProductEstimate(form,product);
    refreshSalmosDesignPicker(form);
    renderCustomConditions(form);
  }
  function openCustomOrder(kind='choose',product=null){
    const host=qs('#customOrderContent');if(!host)return;openModal('#customOrderModal');
    const initialKind=kind==='dtf'?'dtf':'clothing',productName=product?.name||'';
    host.innerHTML=`<div class="custom-order-head"><div class="eyebrow">SALMOS · Por pedido</div><h2>${productName?escapeHtml(productName):'Solicitar por pedido'}</h2><p class="custom-discounts-notice">Aplicamos descuentos automáticos al alcanzar las cantidades de cada promoción.</p></div>
      <form class="custom-order-form" id="customOrderForm">
        <input type="hidden" name="kind" value="${initialKind}"><input type="hidden" name="productId" value="${product?.id||''}"><input type="hidden" name="productName" value="${escapeHtml(productName)}">
        <div class="custom-order-type-row">
          <button class="custom-order-type-btn ${initialKind==='clothing'?'active':''}" type="button" data-custom-type="clothing"><strong>PRODUCTOS</strong><small>Elegí entre los tipos disponibles</small></button>
          <button class="custom-order-type-btn ${initialKind==='dtf'?'active':''}" type="button" data-custom-type="dtf"><strong>DTF Textil / DTF UV</strong><small>Planchas o diseños individuales</small></button>
        </div>
        <div class="form-grid">
          <div id="customDynamicFields" class="form-grid-nested" style="display:contents"></div>
          <div class="field full"><label>Aclaraciones</label><textarea class="textarea" name="notes" rows="4" placeholder="Talles, colores, ubicación de estampa, medidas especiales u observaciones..."></textarea></div>
          <div class="custom-order-section-title full">Tus datos</div>
          <div class="field"><label>Nombre y apellido</label><input class="input" name="customerName" required value="${escapeHtml(state.customer?.name||'')}"></div>
          <div class="field"><label>WhatsApp</label><input class="input" name="customerPhone" required value="${escapeHtml(state.customer?.phone||'')}"></div>
          <div class="field full"><label>Email (opcional)</label><input class="input" type="email" name="customerEmail" value="${escapeHtml(state.auth.user?.email||state.customer?.email||'')}"></div>
        </div>
        <div class="order-conditions" data-custom-order-conditions aria-live="polite" hidden></div>
        <button class="btn btn-primary full" type="submit" id="submitCustomOrderBtn">Enviar solicitud</button>
      </form>`;
    const form=qs('#customOrderForm',host);
    bindDesignPicker(form);
    form.addEventListener('input',()=>{if(form.elements.kind.value==='clothing')updateCustomProductEstimate(form,product);});
    form.addEventListener('change',event=>{
      if(event.target.id==='customOrderFiles')renderCustomFilePreviews(event.target);
      if(form.elements.kind.value==='clothing')updateCustomProductEstimate(form,product);
      if(event.target.matches('select'))renderCustomConditions(form);
    });
    qsa('[data-custom-type]',form).forEach(b=>b.addEventListener('click',()=>setCustomKind(form,b.dataset.customType,product)));
    setCustomKind(form,initialKind,product);
    form.addEventListener('submit',submitCustomOrder);
  }
  async function submitCustomOrder(e){
    e.preventDefault();const form=e.currentTarget,btn=qs('#submitCustomOrderBtn',form),fd=new FormData(form),kind=fd.get('kind'),subtype=fd.get('subtype'),fileMode=fd.get('fileMode')||'',files=[...(form.elements.files?.files||[])];
    try{
      btn.disabled=true;btn.textContent='Preparando pedido...';
      if(kind==='dtf'&&fileMode==='ready'&&files.length){const res=await validateReadyDtfFiles(files,subtype,fd.get('dtfMaterial'));const bad=res.find(x=>!x.ok);if(bad)throw new Error(`Revisá el archivo: ${bad.text}`);}
      const notes=[fd.get('finish')?`Terminación: ${fd.get('finish')}`:'',kind==='clothing'&&fd.get('customColor')?`Color: ${fd.get('customColor')}`:'',fd.get('notes')||''].filter(Boolean).join('\n');
      const designSource=fd.get('designSource')||'personalizado';
      const selectedDesigns=designSource==='salmos'?selectedSalmosDesigns(form):[];
      if(designSource==='salmos'&&!selectedDesigns.length)throw new Error('Elegí al menos un diseño SALMOS.');
      if(kind==='dtf'&&['same','same_sizes'].includes(fd.get('designMode')||'same')&&selectedDesigns.length>1)throw new Error('Para “Mismo diseño” elegí un solo diseño SALMOS.');
      let designs=[],requestedSheets=0,estimated=null,quantity=Number(fd.get('quantity'))||1;
      if(kind==='dtf'){
        syncDtfRowsFromSelectedDesigns(form);
        estimated=dtfEstimate(form);designs=estimated.designs;quantity=estimated.totalQty;requestedSheets=estimated.requestedSheets;
      }
      const firstSelected=selectedDesigns[0]||null;
      const selectedNames=selectedDesigns.map(d=>d.name).join(' · ');
      const payload={customerName:fd.get('customerName'),customerPhone:fd.get('customerPhone'),customerEmail:fd.get('customerEmail'),kind,subtype,dtfMaterial:fd.get('dtfMaterial')||'textile',finish:fd.get('finish')||'estampada',productId:fd.get('productId'),productName:selectedNames||fd.get('productName'),designSource,fileMode,designMode:fd.get('designMode')||'',quantity,requestedSheets,sheets:requestedSheets,designs,selectedDesigns:selectedDesigns.map(d=>({id:d.id})),notes};
      const created=await api('/api/custom-orders',{method:'POST',body:JSON.stringify(payload)});const order=created.item;
      if(files.length){btn.textContent='Subiendo archivos originales...';const up=new FormData();up.append('uploadToken',order.uploadToken);files.forEach(f=>up.append('files',f));await api(`/api/custom-orders/${order.id}/files`,{method:'POST',body:up});}
      const known=Number(order.knownExtraCents)||0,total=Number(order.quotedTotalCents)||0,deposit=Number(order.depositCents)||0,whatsapp=state.config?.whatsapp||'5491162691341';
      const dtfDetail=kind==='dtf'?[
        `${fd.get('dtfMaterial')==='uv'?'DTF UV':'DTF Textil'}: ${subtype==='sheet'?(fd.get('dtfMaterial')==='uv'?'por medio metro 58x50':'por plancha/metro 58x100'):'individual'} · ${fileMode==='ready'?'listo para imprimir':'a configurar'}`,
        `Diseños: ${(fd.get('designMode')||'same')==='different'?'diferentes':(fd.get('designMode')||'same')==='same_sizes'?'mismo diseño en diferentes medidas':'mismo diseño'}`,
        designs.map(d=>`${d.label}: ${d.widthCm}×${d.heightCm} cm × ${d.quantity}`).join(' | '),
        subtype==='sheet'?`Metros solicitados: ${requestedSheets} · estimados: ${Number(order.estimatedSheets)||estimated?.estimatedSheets||requestedSheets}`:''
      ].filter(Boolean):[];
      const selectedSummary=selectedDesigns.length?`Diseño(s) SALMOS: ${selectedDesigns.map(d=>d.name).join(' · ')}`:(fd.get('productName')?`Diseño: ${fd.get('productName')}`:'');
      const summary=[`Hola SALMOS, envié el pedido ${order.code}.`,...dtfDetail,kind==='clothing'?`Producto: ${customProductTypes().find(t=>t.code===subtype)?.label||subtype}`:'',selectedSummary,kind==='clothing'&&fd.get('customColor')?`Color: ${fd.get('customColor')}`:'',`Cantidad total: ${quantity}`,total?`Total estimado: ${money(total)} · Seña 50%: ${money(deposit)}`:(known?`Costo de configuración ya determinado: ${money(known)}. Falta confirmar el total.`:`La seña será del 50% del total confirmado.`),kind==='dtf'&&subtype==='sheet'?'La cantidad final de metros queda sujeta al acomodo de los diseños.':''].filter(Boolean).join('\n');
      releaseCustomFilePreviews();
      qs('#customOrderContent').innerHTML=`<div class="custom-order-result"><div class="eyebrow">Solicitud recibida</div><h2>Tu pedido quedó registrado</h2><div class="code">${escapeHtml(order.code)}</div><p>Guardamos los archivos originales. ${deposit?`Seña estimada: <strong>${money(deposit)}</strong>. El total se confirma antes de producir.`:''} Ahora podés enviarnos el resumen por WhatsApp para acordar los detalles finales.</p><a class="btn btn-whatsapp" target="_blank" rel="noopener" href="https://wa.me/${encodeURIComponent(whatsapp)}?text=${encodeURIComponent(summary)}">Continuar por WhatsApp</a><button class="btn btn-ghost" type="button" id="finishCustomOrderBtn">Cerrar</button></div>`;
    }catch(err){toast(err.message,'error');btn.disabled=false;btn.textContent='Enviar solicitud';}
  }
  document.addEventListener('click',e=>{
    const custom=e.target.closest('[data-custom-kind]');if(custom){openCustomOrder(custom.dataset.customKind);return;}
    if(e.target.id==='closeCustomOrderBtn'||e.target.id==='finishCustomOrderBtn'){closeCustomOrder();return;}
  });

  async function boot() {
    initTheme();initInfoRotator();initPwaInstall();
    restoreLastShipping({activateMoto:false,allowQuote:true,restoreCarry:true});
    ensureAccountUi(); bindEvents();
    await Promise.allSettled([loadStore(),initFirebaseAuth(),handlePaymentReturn()]);
    await window.SalmosDigital?.resume();
  }
  document.addEventListener('input',e=>{if(e.target.matches?.('#viaCargoDestination,#viaCargoAgency'))syncViaCargoFields();});
  document.addEventListener('change',e=>{if(e.target.matches?.('#viaCargoDeliveryType,#viaCargoAccept'))syncViaCargoFields();});
  function initBackToTop() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'store-back-top';
    button.setAttribute('aria-label', 'Volver arriba');
    button.title = 'Volver arriba';
    button.innerHTML = '<i class="fa-solid fa-circle-up" aria-hidden="true"></i>';
    document.body.append(button);
    let started = 0, last = -Infinity, idle;
    const hide = () => button.classList.remove('visible');
    window.addEventListener('scroll', () => {
      const now = performance.now();
      if (now - last > 550) started = now;
      last = now;
      clearTimeout(idle);
      if (window.scrollY < 280) hide();
      else if (now - started > 1500) button.classList.add('visible');
      idle = setTimeout(() => { if (document.activeElement !== button) hide(); }, 2400);
    }, {passive:true});
    button.addEventListener('blur', () => { if (performance.now() - last >= 2400) hide(); });
    button.addEventListener('click', () => {
      window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    });
  }
  initBackToTop();
  window.SalmosWholesale?.init({state,storefrontPageBackground,money,escapeHtml,apiUrl,openProduct,openCart,cartPromotion,renderCategories,renderProducts,quickCartButton,productCardImages,productBackgroundAttrs});
  window.SalmosHome?.init({state,storefrontPageBackground,cfg,apiUrl,quickCartButton,renderCategories,renderProducts,
    productCardImages,productBackgroundAttrs,openCart,closeCart,money,priceLabel:storefrontPriceLabel,openProduct,
    editProduct:(id,mediaId)=>openStoreProductProduction({dataset:{productId:String(id)},querySelector:()=>null},{mediaId}),
    newProduct:key=>openStoreProductProduction(null,{create:true,audience:{hombre:'Hombre',mujer:'Mujer',kids:'Kids'}[key]||''}),
    onHomeOrder:(key,ids)=>{state.storeOrderEditor?.homeDrafts.set(key,ids);renderStoreOrderControls();},
    onSideGalleryChange:renderStoreOrderControls
  });
  window.SalmosStoreShipping?.init({
    state,api,apiUrl,authApi,currentIdToken,escapeHtml,signIn:signInGoogle,
    whatsapp:window.SalmosHome.whatsapp,dialog:window.SalmosHome.dialog
  });
  window.SalmosDigital?.init({state,api,apiUrl,money,toast,authToken:currentIdToken,signIn:signInGoogle});
  boot();
})();
