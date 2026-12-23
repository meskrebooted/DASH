(function(){
  "use strict";

  if('serviceWorker' in navigator && localStorage.getItem('dash_sw_asked') !== 'no') navigator.serviceWorker.register('./sw.js').catch(()=>{});

  /* ===================== CONFIG ===================== */
  // No worker needed - using free public APIs

  /* ===================== STORAGE ===================== */
  const LS_LAYOUT = 'dash_layout_v1';
  const LS_NOTES  = 'dash_notes_v1_';
  const LS_EVENTS = 'dash_events_v1';
  const LS_CITY   = 'dash_city_v1';
  const LS_TODO   = 'dash_todo_v1_';
  const LS_BM     = 'dash_bookmarks_v1';
  const LS_GH     = 'dash_github_v1';
  const LS_LANG   = 'dash_lang_v1';
  const LS_GEO    = 'dash_geo_cache_v1';
  const LS_ACCENT = 'dash_accent_color_v1';
  const LS_BG     = 'dash_custom_bg_v1';
  const LS_BG_OPACITY = 'dash_bg_opacity_v1';
  const DEFAULT_ACCENT = '#e5231b';
  const DEFAULT_BG_OPACITY = 72;
  const GEO_MAX_AGE = 20 * 60 * 1000; // 20 min: reuse last fix instead of re-prompting/re-polling GPS

  /* ===================== APPEARANCE (accent color + custom background) ===================== */
  function hexToRgb(hex){
    let h = String(hex || '').replace('#', '').trim();
    if(h.length === 3) h = h.split('').map(c => c + c).join('');
    const num = parseInt(h, 16);
    if(h.length !== 6 || Number.isNaN(num)) return { r:229, g:35, b:27 };
    return { r:(num >> 16) & 255, g:(num >> 8) & 255, b:num & 255 };
  }
  function applyAccentColor(hex){
    const { r, g, b } = hexToRgb(hex);
    const root = document.documentElement.style;
    root.setProperty('--accent', hex);
    root.setProperty('--accent-glow', `rgba(${r},${g},${b},0.35)`);
    root.setProperty('--accent-dim', `rgb(${Math.round(r*0.3)},${Math.round(g*0.3)},${Math.round(b*0.3)})`);
  }
  function applyCustomBg(url, opacityPct){
    const body = document.body.style;
    if(url){
      const alpha = Math.max(0, Math.min(100, opacityPct ?? DEFAULT_BG_OPACITY)) / 100;
      body.backgroundImage = `linear-gradient(rgba(0,0,0,${alpha}), rgba(0,0,0,${alpha})), url("${url.replace(/"/g, '%22')}")`;
      body.backgroundSize = 'cover';
      body.backgroundPosition = 'center';
      body.backgroundAttachment = 'fixed';
      body.backgroundRepeat = 'no-repeat';
    } else {
      body.backgroundImage = '';
      body.backgroundSize = '';
      body.backgroundPosition = '';
      body.backgroundAttachment = '';
      body.backgroundRepeat = '';
    }
  }
  // Apply saved appearance immediately so there's no flash of the default theme
  (function initAppearance(){
    const savedAccent = localStorage.getItem(LS_ACCENT);
    if(savedAccent) applyAccentColor(savedAccent);
    const savedBg = localStorage.getItem(LS_BG);
    if(savedBg){
      const savedOpacity = parseInt(localStorage.getItem(LS_BG_OPACITY), 10);
      applyCustomBg(savedBg, Number.isFinite(savedOpacity) ? savedOpacity : DEFAULT_BG_OPACITY);
    }
  })();

  /* ===================== SHARED GEOLOCATION ===================== */
  // Single source of truth for "where am I" so weather/map (and anything
  // else) share ONE request instead of each triggering its own permission
  // prompt. Result is cached for GEO_MAX_AGE so a page refresh doesn't
  // ask again or re-poll the GPS every time.
  function loadGeoCache(){
    try{ return JSON.parse(localStorage.getItem(LS_GEO) || 'null'); }catch(e){ return null; }
  }
  function saveGeoCache(lat, lon){
    localStorage.setItem(LS_GEO, JSON.stringify({ lat, lon, ts: Date.now() }));
  }
  let __geoPromise = null;
  function getSharedLocation(){
    if(window.__dashGeo) return Promise.resolve(window.__dashGeo);
    const cached = loadGeoCache();
    if(cached && (Date.now() - cached.ts) < GEO_MAX_AGE){
      window.__dashGeo = { lat: cached.lat, lon: cached.lon };
      return Promise.resolve(window.__dashGeo);
    }
    if(__geoPromise) return __geoPromise;
    if(!navigator.geolocation) return Promise.resolve(null);
    __geoPromise = new Promise(resolve => {
      navigator.geolocation.getCurrentPosition(
        pos => {
          const loc = { lat: pos.coords.latitude, lon: pos.coords.longitude };
          window.__dashGeo = loc;
          saveGeoCache(loc.lat, loc.lon);
          __geoPromise = null;
          resolve(loc);
        },
        () => { __geoPromise = null; resolve(null); },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: GEO_MAX_AGE }
      );
    });
    return __geoPromise;
  }

  /* ===================== I18N ===================== */
  const I18N = {
    en: {
      'search': 'Search the web · try !yt !gh !w',
      'add-widget-btn': '+ Add widget',
      'add-widget': '• ADD WIDGET',
      'close': 'Close',
      'settings': '• SETTINGS',
      'lang': 'Language',
      'lang-desc': 'Switch interface between English and Italian',
      'accent-color': 'Accent color',
      'accent-color-desc': 'Pick a custom color for buttons, borders and glows',
      'reset-color-title': 'Reset to default color',
      'custom-bg': 'Custom background',
      'custom-bg-desc': 'Paste an image link to use as the dashboard background',
      'custom-bg-ph': 'https://example.com/image.jpg',
      'reset-bg-title': 'Remove custom background',
      'bg-opacity': 'Background overlay opacity',
      'bg-opacity-desc': 'Adjust how dark the overlay on the background image is',
      'reset': 'Reset layout',
      'reset-desc': 'Restore the default widget layout',
      'clear': 'Clear data',
      'clear-desc': 'Delete notes, todos, events and bookmarks',
      'export': 'Export',
      'export-desc': 'Save layout, widgets and data to a JSON file',
      'import': 'Import',
      'import-desc': 'Restore from a previously exported JSON file',
      'import-confirm': 'This will overwrite your current layout and data. Continue?',
      'import-success': 'Data imported — reloading…',
      'import-error': 'Could not read that file — is it a DASH export?',
      'customize': 'Customize',
      'no-widgets': 'No widgets yet — click "+ Add widget" to get started.',
      'widget-title': {
        clock:'CLOCK', weather:'WEATHER', calendar:'CALENDAR', quote:'QUOTE',
        notes:'NOTES', crypto:'CRYPTO', map:'MAP', todo:'TODO', timer:'TIMER',
        bookmarks:'BOOKMARKS', news:'NEWS', github:'GITHUB', worldclock:'WORLD CLOCK',
        anilistrecent:'AL RECENT', anilistnotif:'AL NOTIFS', anilisttracker:'AL TRACKER',
        webpage:'WEB PAGE', habits:'HABITS'
      },
      'widget-desc': {
        clock:'Live digital clock',
        weather:'Open-Meteo forecast, search any city',
        calendar:'Month view with saved events',
        quote:'Random Kanye West quote',
        notes:'Quick scratchpad, auto-saved',
        crypto:'Live prices via CoinGecko',
        map:'Dark-theme map with your location',
        todo:'Checklist, auto-saved',
        timer:'Pomodoro 25/5 cycles',
        bookmarks:'Quick link grid, editable',
        news:'Stories from Hacker News',
        github:'GitHub user profile and stats',
        worldclock:'Multiple timezones at a glance',
        anilistrecent:'Anime aired in the last 7 days via AniList',
        anilistnotif:'Your AniList activity notifications',
        anilisttracker:'Browse and update your AniList anime library',
        webpage:'Embed any website as a small interactive window',
        habits:'Daily habit tracker with a GitHub-style streak grid'
      },
      // customize modal titles
      'cust-bookmarks-title': 'CUSTOMIZE BOOKMARKS',
      'cust-bookmarks-sub': 'Add, remove or reorder your quick links',
      'cust-weather-title': 'CUSTOMIZE WEATHER',
      'cust-weather-sub': 'Default city shown when the widget loads',
      'cust-crypto-title': 'CUSTOMIZE CRYPTO',
      'cust-crypto-sub': 'Choose the coins shown and their ticker symbols',
      'cust-news-title': 'CUSTOMIZE NEWS',
      'cust-news-sub': 'Choose which source to fetch stories from',
      'cust-github-title': 'CUSTOMIZE GITHUB',
      'cust-github-sub': 'Default GitHub username shown when the widget loads',
      'cust-worldclock-title': 'CUSTOMIZE WORLD CLOCK',
      'cust-worldclock-sub': 'Choose the cities and timezones shown in the grid',
      'cust-notes-title': 'CUSTOMIZE NOTES',
      'cust-notes-sub': 'Set the default placeholder text',
      'cust-todo-title': 'CUSTOMIZE TODO',
      'cust-todo-sub': 'Set the default placeholder text',
      'cust-webpage-title': 'CUSTOMIZE WEB PAGE',
      'cust-webpage-sub': 'Set the URL to embed and whether to remember navigation',
      'cust-habits-title': 'CUSTOMIZE HABITS',
      'cust-habits-sub': 'Add, remove or reorder the habits you track',
      // field labels
      'lbl-name': 'Name',
      'lbl-url': 'URL',
      'lbl-city': 'City',
      'lbl-tz': 'Timezone',
      'lbl-coin-id': 'CoinGecko ID',
      'lbl-sym': 'Symbol',
      'lbl-source': 'Source',
      'lbl-username': 'Username',
      'lbl-placeholder': 'Placeholder',
      'lbl-default-city': 'Default city',
      'lbl-habit-name': 'Habit name',
      'lbl-remember-nav': 'Remember last visited page',
      'add-link': '+ Add link',
      'add-zone': '+ Add timezone',
      'add-coin': '+ Add coin',
      'add-habit': '+ Add habit',
      'wp-placeholder': 'https://example.com',
      'wp-go': 'Go',
      'wp-open-ext': 'Open in new tab',
      'wp-refresh': 'Reload',
      'wp-blocked-hint': 'If the page stays blank, that site refuses to be embedded (X-Frame-Options/CSP) — use "Open in new tab" instead.',
      'wp-empty': 'Enter a URL and press Go, or set a default one in Customize.',
      'your-location': 'Your location',
      'save': 'Save',
      'cancel': 'Cancel'
    },
    it: {
      'search': 'Cerca nel web · prova !yt !gh !w',
      'add-widget-btn': '+ Aggiungi widget',
      'add-widget': '• AGGIUNGI WIDGET',
      'close': 'Chiudi',
      'settings': '• IMPOSTAZIONI',
      'lang': 'Lingua',
      'lang-desc': 'Interfaccia in italiano o inglese',
      'accent-color': 'Colore d\'accento',
      'accent-color-desc': 'Scegli un colore personalizzato per pulsanti, bordi e bagliori',
      'reset-color-title': 'Ripristina colore predefinito',
      'custom-bg': 'Sfondo personalizzato',
      'custom-bg-desc': 'Incolla il link di un\'immagine da usare come sfondo',
      'custom-bg-ph': 'https://esempio.com/immagine.jpg',
      'reset-bg-title': 'Rimuovi sfondo personalizzato',
      'bg-opacity': 'Opacità overlay sfondo',
      'bg-opacity-desc': 'Regola quanto scurire l\'immagine di sfondo',
      'reset': 'Reset',
      'reset-desc': 'Ripristina i widget predefiniti',
      'clear': 'Cancella dati',
      'clear-desc': 'Elimina note, todo, eventi e segnalibri',
      'export': 'Esporta',
      'export-desc': 'Salva layout, widget e dati in un file JSON',
      'import': 'Importa',
      'import-desc': 'Ripristina da un file JSON esportato in precedenza',
      'import-confirm': 'Questo sovrascriverà layout e dati attuali. Continuare?',
      'import-success': 'Dati importati — ricaricamento…',
      'import-error': 'Impossibile leggere il file — è un export di DASH?',
      'customize': 'Personalizza',
      'no-widgets': 'Nessun widget — clicca "+ Aggiungi widget" per iniziare.',
      'widget-title': {
        clock:'OROLOGIO', weather:'METEO', calendar:'CALENDARIO', quote:'CITAZIONE',
        notes:'NOTE', crypto:'CRIPTO', map:'MAPPA', todo:'TODO', timer:'TIMER',
        bookmarks:'SEGNALIBRI', news:'NOTIZIE',        github:'GITHUB', worldclock:'OROLOGIO MONDIALE',
        anilistrecent:'AL RECENTI', anilistnotif:'AL NOTIFICHE', anilisttracker:'AL TRACKER',
        webpage:'PAGINA WEB', habits:'ABITUDINI'
      },
      'widget-desc': {
        clock:'Orologio digitale in tempo reale',
        weather:'Previsioni Open-Meteo, cerca qualsiasi città',
        calendar:'Vista mensile con eventi salvati',
        quote:'Citazione casuale di Kanye West',
        notes:'Blocco note rapido, salvataggio automatico',
        crypto:'Prezzi live da CoinGecko',
        map:'Mappa dark con la tua posizione',
        todo:'Checklist, salvataggio automatico',
        timer:'Cicli Pomodoro 25/5',
        bookmarks:'Griglia link rapidi, modificabile',
        news:'Top stories da Hacker News',
        github:'Statistiche profilo GitHub',
        worldclock:'Più fusi orari a colpo d\'occhio',
        anilistrecent:'Anime trasmessi negli ultimi 7 giorni via AniList',
        anilistnotif:'Le tue notifiche di attività AniList',
        anilisttracker:'Sfoglia e aggiorna la tua libreria anime AniList',
        webpage:'Incorpora un sito qualsiasi come piccola finestra interattiva',
        habits:'Tracker abitudini quotidiane con griglia streak stile GitHub'
      },
      'cust-bookmarks-title': 'PERSONALIZZA SEGNALIBRI',
      'cust-bookmarks-sub': 'Aggiungi, rimuovi o riordina i tuoi link rapidi',
      'cust-weather-title': 'PERSONALIZZA METEO',
      'cust-weather-sub': 'Città predefinita mostrata all\'apertura del widget',
      'cust-crypto-title': 'PERSONALIZZA CRIPTO',
      'cust-crypto-sub': 'Scegli le criptovalute mostrate e i loro ticker',
      'cust-news-title': 'PERSONALIZZA NOTIZIE',
      'cust-news-sub': 'Scegli da quale fonte leggere le notizie',
      'cust-github-title': 'PERSONALIZZA GITHUB',
      'cust-github-sub': 'Username GitHub predefinito mostrato all\'apertura del widget',
      'cust-worldclock-title': 'PERSONALIZZA OROLOGIO MONDIALE',
      'cust-worldclock-sub': 'Scegli le città e i fusi orari mostrati nella griglia',
      'cust-notes-title': 'PERSONALIZZA NOTE',
      'cust-notes-sub': 'Imposta il testo del placeholder predefinito',
      'cust-todo-title': 'PERSONALIZZA TODO',
      'cust-todo-sub': 'Imposta il testo del placeholder predefinito',
      'cust-webpage-title': 'PERSONALIZZA PAGINA WEB',
      'cust-webpage-sub': 'Imposta l\'URL da incorporare e se ricordare la navigazione',
      'cust-habits-title': 'PERSONALIZZA ABITUDINI',
      'cust-habits-sub': 'Aggiungi, rimuovi o riordina le abitudini da tracciare',
      'lbl-name': 'Nome',
      'lbl-url': 'URL',
      'lbl-city': 'Città',
      'lbl-tz': 'Fuso orario',
      'lbl-coin-id': 'id CoinGecko',
      'lbl-sym': 'Simbolo',
      'lbl-source': 'Fonte',
      'lbl-username': 'Username',
      'lbl-placeholder': 'Placeholder',
      'lbl-default-city': 'Città predefinita',
      'lbl-habit-name': 'Nome abitudine',
      'lbl-remember-nav': 'Ricorda ultima pagina visitata',
      'add-link': '+ Aggiungi link',
      'add-zone': '+ Aggiungi fuso',
      'add-coin': '+ Aggiungi cripto',
      'add-habit': '+ Aggiungi abitudine',
      'wp-placeholder': 'https://esempio.com',
      'wp-go': 'Vai',
      'wp-open-ext': 'Apri in nuova scheda',
      'wp-refresh': 'Ricarica',
      'wp-blocked-hint': 'Se la pagina resta vuota, quel sito rifiuta di essere incorporato (X-Frame-Options/CSP) — usa "Apri in nuova scheda".',
      'wp-empty': 'Inserisci un URL e premi Vai, oppure impostane uno predefinito in Personalizza.',
      'your-location': 'La tua posizione',
      'save': 'Salva',
      'cancel': 'Annulla'
    }
  };

  let currentLang = localStorage.getItem(LS_LANG) || 'en';
  function t(key){
    const dict = I18N[currentLang] || I18N.en;
    return dict[key] ?? I18N.en[key] ?? key;
  }
  function applyI18n(){
    document.documentElement.lang = currentLang;
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      el.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-ph]').forEach(el => {
      const key = el.getAttribute('data-i18n-ph');
      el.placeholder = t(key);
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      const key = el.getAttribute('data-i18n-title');
      el.title = t(key);
    });
    // re-render widget choice list if modal is closed (so the next time it opens it's localized)
    const langSel = document.getElementById('langSelect');
    if(langSel) langSel.value = currentLang;
  }

  const ESC = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
  function escapeHtml(s){ return String(s ?? '').replace(/[&<>"']/g, c => ESC[c]); }
  function safeUrl(u){
    u = String(u || '').trim();
    if(!u) return '';
    if(!/^([a-z][a-z0-9+.-]*:\/\/|mailto:)/i.test(u)) u = 'https://' + u;
    try{ const p = new URL(u); return /^(https?|mailto):$/.test(p.protocol) ? u : ''; }catch(e){ return ''; }
  }
  // interval that dies with its widget and pauses in background tabs
  function every(el, fn, ms){
    const id = setInterval(() => { if(!el.isConnected) clearInterval(id); else if(!document.hidden) fn(); }, ms);
  }
  async function getJSON(url){
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if(!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  // show the last answer instantly, refresh only when older than ttl
  async function cached(key, ttl, load, paint, fail){
    let hit = null;
    try{ hit = JSON.parse(localStorage.getItem('dashc_' + key)); }catch(e){}
    if(hit) paint(hit.v);
    if(hit && Date.now() - hit.t < ttl) return;
    try{
      const v = await load();
      paint(v);
      try{ localStorage.setItem('dashc_' + key, JSON.stringify({ t: Date.now(), v })); }catch(e){}
    }catch(e){ if(!hit) fail(); }
  }

  function loadLayout(){
    try{
      const raw = localStorage.getItem(LS_LAYOUT);
      if(raw) return JSON.parse(raw).filter(w => w.type !== 'chatsimple' && w.type !== 'chatbyok').map(w => {
        // sizes saved by the removed advanced (12-column) layout
        if(!/^[12]x[12]$/.test(w.size)){ const [c,r] = String(w.size).split('x').map(Number); w.size = (c >= 5 ? 2 : 1) + 'x' + (r >= 3 ? 2 : 1); }
        return w;
      });
    }catch(e){}
    return [
      { id: uid(), type:'clock',   size:'1x1' },
      { id: uid(), type:'weather', size:'2x1' },
      { id: uid(), type:'map',     size:'2x2' },
      { id: uid(), type:'quote',   size:'1x2' },
      { id: uid(), type:'crypto',  size:'1x1' },
      { id: uid(), type:'calendar',size:'2x2' },
      { id: uid(), type:'notes',   size:'1x2' }
    ];
  }
  function saveLayout(){ localStorage.setItem(LS_LAYOUT, JSON.stringify(layout)); }
  function uid(){ return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2,7); }

  // Rimuove i dati residui delle vecchie chat (compresa l'API key salvata)
  ['dash_chat_byok','dash_chat_byok_history'].forEach(k => { try{ localStorage.removeItem(k); }catch(e){} });

  /* ===================== WIDGET CONFIG STORAGE ===================== */
  function configKey(type, id){ return 'dash_cfg_' + type + '_' + id; }
  function loadCfg(type, id, defaults){
    try{ return JSON.parse(localStorage.getItem(configKey(type, id)) || 'null') || defaults; }
    catch(e){ return defaults; }
  }
  function saveCfg(type, id, data){ localStorage.setItem(configKey(type, id), JSON.stringify(data)); }

  /* ===================== CUSTOMIZER MODAL ===================== */
  const custBackdrop = document.getElementById('custBackdrop');
  const custModal = document.getElementById('custModal');
  const DEFAULTS = {
    bookmarks: [['GitHub','github.com'],['YouTube','youtube.com'],['Reddit','reddit.com'],['Hacker News','news.ycombinator.com'],['Wikipedia','wikipedia.org'],['MDN','developer.mozilla.org']].map(([name,u]) => ({ name, url:'https://' + u })),
    crypto: [{id:'bitcoin',sym:'BTC'},{id:'ethereum',sym:'ETH'},{id:'solana',sym:'SOL'}],
    worldclock: [{city:'NYC',tz:'America/New_York'},{city:'LON',tz:'Europe/London'},{city:'TYO',tz:'Asia/Tokyo'},{city:'SYD',tz:'Australia/Sydney'}],
    habits: [{name:'Leggere'},{name:'Allenarsi'},{name:'Bere acqua'}]
  };
  const ZONES = Intl.supportedValuesOf ? ['UTC', ...Intl.supportedValuesOf('timeZone')] : ['UTC','Europe/Rome','Europe/London','America/New_York','Asia/Tokyo','Australia/Sydney'];
  const NEWS = { topstories:'Hacker News · Top', beststories:'Hacker News · Best', newstories:'Hacker News · New', askstories:'Ask HN', showstories:'Show HN' };
  const LISTS = {
    bookmarks:  { add:'add-link',  fields:[['name','lbl-name'],['url','lbl-url']], clean: a => a.map(i => ({ url: safeUrl(i.url), name: String(i.name||'').trim() })).filter(i => i.url).map(i => ({ ...i, name: i.name && i.name !== 'Link' ? i.name : new URL(i.url).hostname || i.url })) },
    crypto:     { add:'add-coin',  fields:[['id','lbl-coin-id'],['sym','lbl-sym']], clean: a => a.filter(i => i.id && i.id.trim()).map(i => ({ id: i.id.trim().toLowerCase(), sym: (i.sym || i.id).trim().toUpperCase() })) },
    worldclock: { add:'add-zone',  fields:[['city','lbl-city'],['tz','lbl-tz', ZONES]], clean: a => a.filter(i => ZONES.includes(i.tz)).map(i => ({ tz: i.tz, city: (i.city||'').trim() || i.tz.split('/').pop().replace(/_/g,' ') })) },
    habits:     { add:'add-habit', fields:[['name','lbl-habit-name']], clean: a => a.filter(i => i.name && i.name.trim()).map(i => ({ id: i.id || uid(), name: i.name.trim() })) }
  };
  const FORMS = {
    weather: [['city','lbl-default-city']],
    news:    [['source','lbl-source', Object.keys(NEWS)]],
    github:  [['username','lbl-username']],
    notes:   [['placeholder','lbl-placeholder']],
    todo:    [['placeholder','lbl-placeholder']],
    webpage: [['url','lbl-url'],['rememberNav','lbl-remember-nav','checkbox']]
  };
  function loadList(type, id){ const v = loadCfg(type, id, DEFAULTS[type]); return LISTS[type].clean(Array.isArray(v) ? v : DEFAULTS[type]); }

  let editing = null; // { w, draft }
  function openCustomizer(w){
    let draft;
    if(LISTS[w.type]){
      const raw = loadCfg(w.type, w.id, DEFAULTS[w.type]);
      draft = LISTS[w.type].clean(raw.map(i => w.type === 'habits' ? { id: i.id || i.name, name: i.name } : { ...i }));
    } else draft = { ...loadCfg(w.type, w.id, {}) };
    editing = { w, draft };
    paintCustomizer();
    custBackdrop.classList.add('open');
  }
  function control([key, label, kind], value, idx){
    const attr = `data-k="${key}" data-i="${idx}" aria-label="${t(label)}"`;
    if(Array.isArray(kind)) return `<select ${attr}>${kind.map(o => `<option value="${o}" ${o === value ? 'selected' : ''}>${NEWS[o] || o}</option>`).join('')}</select>`;
    if(kind === 'checkbox') return `<input type="checkbox" ${attr} ${value ? 'checked' : ''}>`;
    return `<input type="text" ${attr} value="${escapeHtml(value)}" placeholder="${t(label)}">`;
  }
  function paintCustomizer(){
    const { w, draft } = editing, list = LISTS[w.type];
    const main = list
      ? `<div class="cust-list">${draft.map((it, i) => `<div class="cust-item"><div class="cust-fields">${list.fields.map(f => control(f, it[f[0]], i)).join('')}</div>
          <button class="cust-del" data-act="up" data-i="${i}" aria-label="Up">↑</button><button class="cust-del" data-act="down" data-i="${i}" aria-label="Down">↓</button><button class="cust-del" data-act="del" data-i="${i}" aria-label="Delete">✕</button></div>`).join('')}</div>
         <button class="cust-add" data-act="add">${t(list.add)}</button>`
      : FORMS[w.type].map(f => `<div class="cust-field ${f[2] === 'checkbox' ? 'cust-field-row' : ''}"><label>${t(f[1])}</label>${control(f, draft[f[0]] ?? '', -1)}</div>`).join('');
    custModal.innerHTML = `<h2>${t('cust-' + w.type + '-title')}</h2><div class="cust-sub">${t('cust-' + w.type + '-sub')}</div>${main}
      <div class="cust-actions"><button class="cust-cancel" data-act="cancel">${t('cancel')}</button><button class="cust-save" data-act="save">${t('save')}</button></div>`;
  }
  function closeCustomizer(){ custBackdrop.classList.remove('open'); editing = null; }
  custModal.addEventListener('input', e => {
    const k = e.target.dataset.k; if(!k || !editing) return;
    const i = +e.target.dataset.i;
    (i < 0 ? editing.draft : editing.draft[i])[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  });
  custModal.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if(!b || !editing) return;
    const { w, draft } = editing, act = b.dataset.act, i = +b.dataset.i;
    if(act === 'cancel') return closeCustomizer();
    if(act === 'save') return saveCustomizer();
    if(act === 'add') draft.push(w.type === 'worldclock' ? { city:'', tz:'Europe/Rome' } : {});
    if(act === 'del') draft.splice(i, 1);
    const j = act === 'up' ? i - 1 : act === 'down' ? i + 1 : -1;
    if(j >= 0 && j < draft.length) [draft[i], draft[j]] = [draft[j], draft[i]];
    paintCustomizer();
    if(act === 'add') custModal.querySelector('.cust-item:last-child input')?.focus();
  });
  custModal.addEventListener('keydown', e => { if(e.key === 'Enter' && e.target.tagName === 'INPUT') saveCustomizer(); });
  function saveCustomizer(){
    const { w, draft } = editing;
    let data = LISTS[w.type] ? LISTS[w.type].clean(draft) : draft;
    if(w.type === 'weather'){ data = { city: (draft.city || '').trim() }; localStorage.removeItem(LS_CITY); }
    if(w.type === 'news') data.source = data.source || 'topstories';
    if(w.type === 'github'){ data.username = (data.username || '').trim(); localStorage.removeItem(LS_GH); }
    if(w.type === 'webpage'){ data.url = safeUrl(data.url); if(!data.rememberNav) data.lastUrl = ''; }
    if((w.type === 'notes' || w.type === 'todo') && !data.placeholder) delete data.placeholder;
    saveCfg(w.type, w.id, data);
    closeCustomizer();
    rebuild(w);
    if(w.type === 'weather') rebuildType('map');
  }
  custBackdrop.addEventListener('click', e => { if(e.target === custBackdrop) closeCustomizer(); });

  let layout = loadLayout();

  /* ===================== WIDGET REGISTRY ===================== */
  const DEFS = {
    clock:      { icon:'◷', size:'1x1', build: buildClock },
    weather:    { icon:'☁', size:'2x1', build: buildWeather, customizable: true },
    calendar:   { icon:'▦', size:'2x2', build: buildCalendar },
    quote:      { icon:'❝', size:'1x2', build: buildQuote },
    notes:      { icon:'✎', size:'1x2', build: buildNotes, customizable: true },
    crypto:     { icon:'₿', size:'1x1', build: buildCrypto, customizable: true },
    map:        { icon:'◉', size:'2x2', build: buildMap },
    todo:       { icon:'☑', size:'1x2', build: buildTodo, customizable: true },
    timer:      { icon:'◐', size:'1x1', build: buildTimer },
    bookmarks:  { icon:'☆', size:'1x2', build: buildBookmarks, customizable: true },
    news:       { icon:'◴', size:'2x1', build: buildNews, customizable: true },
    github:     { icon:'◔', size:'1x2', build: buildGithub, customizable: true },
    worldclock: { icon:'◑', size:'2x1', build: buildWorldClock, customizable: true },
    anilistrecent:  { icon:'▶', size:'2x2', build: buildAniListRecent },
    anilistnotif:   { icon:'◎', size:'1x2', build: buildAniListNotif },
    anilisttracker: { icon:'✓', size:'2x2', build: buildAniListTracker },
    webpage:    { icon:'⧉', size:'2x2', build: buildWebpage, customizable: true },
    habits:     { icon:'▣', size:'1x2', build: buildHabits, customizable: true }
  };
  function widgetTitle(key){ return (I18N[currentLang]['widget-title'] && I18N[currentLang]['widget-title'][key]) || I18N.en['widget-title'][key] || key.toUpperCase(); }
  function widgetDesc(key){ return (I18N[currentLang]['widget-desc'] && I18N[currentLang]['widget-desc'][key]) || I18N.en['widget-desc'][key] || ''; }

  const SIZES = ['1x1','2x1','1x2','2x2'];

  /* ===================== RENDER GRID ===================== */
  const gridEl = document.getElementById('grid');
  function rebuild(w){
    const old = gridEl.querySelector(`[data-id="${w.id}"] > .widget-body`);
    if(!old) return;
    const body = document.createElement('div'); body.className = 'widget-body';
    old.replaceWith(body);
    DEFS[w.type].build(body, w);
  }
  function rebuildType(type){ layout.filter(w => w.type === type).forEach(rebuild); }
  function createWidget(w){
    const def = DEFS[w.type];
    const el = document.createElement('div');
    el.dataset.id = w.id;
    el.innerHTML = `<div class="widget-header" draggable="true">
        <span class="eyebrow"><span class="dot">•</span>${widgetTitle(w.type)}</span>
        <span class="widget-controls">
          ${def.customizable ? `<button class="icon-btn" data-act="cust" title="${t('customize')}">⚙</button>` : ''}
          <button class="icon-btn" data-act="size" title="Resize">⤢</button>
          <button class="icon-btn" data-act="remove" title="Remove">✕</button>
        </span></div><div class="widget-body"></div>`;
    gridEl.appendChild(el);
    def.build(el.lastElementChild, w);
    return el;
  }
  // order is set with CSS so moving a widget never reloads its map or iframe
  function renderGrid(fresh){
    if(fresh) gridEl.innerHTML = '';
    const ids = new Set(layout.map(w => w.id));
    [...gridEl.children].forEach(el => { if(!ids.has(el.dataset.id)) el.remove(); });
    layout.forEach((w, i) => {
      if(!DEFS[w.type]) return;
      const el = gridEl.querySelector(`[data-id="${w.id}"]`) || createWidget(w);
      el.className = 'widget w-' + w.size;
      el.style.order = i;
    });
    if(!layout.length) gridEl.innerHTML = `<div class="empty-state grid-empty">${t('no-widgets')}</div>`;
  }
  const widgetOf = node => layout.find(w => w.id === node.closest('.widget')?.dataset.id);
  gridEl.addEventListener('click', e => {
    const b = e.target.closest('.widget-header [data-act]'); if(!b) return;
    const w = widgetOf(b); if(!w) return;
    if(b.dataset.act === 'cust') return openCustomizer(w);
    if(b.dataset.act === 'size'){ w.size = SIZES[(SIZES.indexOf(w.size) + 1) % SIZES.length]; }
    else {
      const at = layout.indexOf(w);
      layout.splice(at, 1);
      toast(currentLang === 'it' ? 'Widget rimosso' : 'Widget removed', currentLang === 'it' ? 'Annulla' : 'Undo', () => { layout.splice(at, 0, w); saveLayout(); renderGrid(); });
    }
    saveLayout(); renderGrid();
  });
  let dragged = null;
  gridEl.addEventListener('dragstart', e => {
    if(!e.target.classList?.contains('widget-header')) return;
    dragged = widgetOf(e.target);
    e.dataTransfer.setData('text/plain', dragged.id);
    e.dataTransfer.setDragImage(e.target.parentElement, 20, 20);
  });
  gridEl.addEventListener('dragover', e => { if(dragged && e.target.closest('.widget')) e.preventDefault(); });
  gridEl.addEventListener('drop', e => {
    const to = widgetOf(e.target);
    if(!dragged || !to) return;
    e.preventDefault();
    if(to !== dragged){
      const at = layout.indexOf(to);
      layout.splice(layout.indexOf(dragged), 1);
      layout.splice(at, 0, dragged);
      saveLayout(); renderGrid();
    }
  });
  gridEl.addEventListener('dragend', () => { dragged = null; });
  function toast(msg, action, fn){
    document.querySelector('.toast')?.remove();
    const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role','status');
    el.innerHTML = `<span>${msg}</span><button>${action}</button>`;
    el.querySelector('button').onclick = () => { fn(); el.remove(); };
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 5000);
  }

  /* ===================== CLOCK ===================== */
  function buildClock(body){
    const time = document.createElement('div'); time.className='clock-time';
    const date = document.createElement('div'); date.className='clock-date';
    body.appendChild(time); body.appendChild(date);
    function tick(){
      const now = new Date();
      time.textContent = now.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false});
      date.textContent = now.toLocaleDateString([], {weekday:'long', year:'numeric', month:'long', day:'numeric'}).toUpperCase();
    }
    tick();
    every(body, tick, 1000);
  }

  /* ===================== WEATHER ===================== */
  const WMO = {
    0:'Clear sky',1:'Mainly clear',2:'Partly cloudy',3:'Overcast',
    45:'Fog',48:'Rime fog',51:'Light drizzle',53:'Drizzle',55:'Dense drizzle',
    61:'Light rain',63:'Rain',65:'Heavy rain',66:'Freezing rain',67:'Heavy freezing rain',
    71:'Light snow',73:'Snow',75:'Heavy snow',77:'Snow grains',
    80:'Light showers',81:'Showers',82:'Violent showers',
    85:'Snow showers',86:'Heavy snow showers',
    95:'Thunderstorm',96:'Thunderstorm w/ hail',99:'Severe thunderstorm w/ hail'
  };

  const WMO_ICON = {
    0:'☀️',1:'🌤️',2:'⛅',3:'☁️',
    45:'🌫️',48:'🌫️',51:'🌦️',53:'🌦️',55:'🌧️',
    61:'🌧️',63:'🌧️',65:'🌧️',66:'🌨️',67:'🌨️',
    71:'🌨️',73:'❄️',75:'❄️',77:'🌨️',
    80:'🌦️',81:'🌧️',82:'⛈️',
    85:'🌨️',86:'🌨️',
    95:'⛈️',96:'⛈️',99:'⛈️'
  };

  function buildWeather(body, w){
    const row = document.createElement('div'); row.className='weather-city-row';
    row.innerHTML = `<input type="text" placeholder="Search city…" id="ci-${w.id}"><button id="cb-${w.id}">Go</button>`;
    const main = document.createElement('div'); main.className='weather-main';
    main.innerHTML = `<div class="weather-temp">--°</div><div class="weather-cond">Loading…</div>`;
    const loc = document.createElement('div'); loc.className='weather-loc'; loc.textContent='Locating…';
    const sub = document.createElement('div'); sub.className='weather-sub';
    const forecast = document.createElement('div'); forecast.className='weather-forecast';

    body.appendChild(row); body.appendChild(main); body.appendChild(loc); body.appendChild(sub); body.appendChild(forecast);

    const input = row.querySelector('input');
    const btn = row.querySelector('button');

    function show(d, label){
      const c = d.current;
      main.innerHTML = `<div class="weather-temp">${Math.round(c.temperature_2m)}°</div><div class="weather-cond">${WMO[c.weather_code]||'—'}</div>`;
      loc.textContent = label.toUpperCase();
      sub.innerHTML = `<span>💧 ${c.relative_humidity_2m}%</span><span>💨 ${Math.round(c.wind_speed_10m)} km/h</span>`;
      forecast.innerHTML = d.hourly.time.map((time, i) => ({ time, i })).filter(h => h.time > c.time).slice(0, 7).map(({ time, i }) =>
        `<div class="wf-slot"><div class="wf-time">${time.slice(11,13)}</div><div class="wf-icon">${WMO_ICON[d.hourly.weather_code[i]]||'—'}</div><div class="wf-temp">${Math.round(d.hourly.temperature_2m[i])}°</div></div>`).join('');
    }
    function fetchWeather(lat, lon, label){
      const load = () => getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m&hourly=temperature_2m,weather_code&timezone=auto&forecast_days=2`);
      cached(`wx_${(+lat).toFixed(2)}_${(+lon).toFixed(2)}`, 600000, load, d => show(d, label), () => { main.innerHTML = `<div class="weather-cond">Couldn't load weather</div>`; });
    }
    async function searchCity(name){
      try{
        const [city, cc] = name.split(',').map(s => s.trim());
        const d = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10&language=${currentLang}`);
        const g = d.results?.find(r => cc && r.country_code === cc.toUpperCase()) || d.results?.[0];
        if(!g){ loc.textContent = 'City not found'; return; }
        const pin = { lat: g.latitude, lon: g.longitude, label: g.name + (g.country_code ? ', ' + g.country_code : '') };
        saveCfg('weather', w.id, { city: pin.label, ...pin });
        localStorage.setItem(LS_CITY, JSON.stringify({ ...pin, manual:true }));
        fetchWeather(pin.lat, pin.lon, pin.label);
        rebuildType('map');
      }catch(e){ loc.textContent = 'Search failed'; }
    }
    const submit = () => { if(input.value.trim()) searchCity(input.value.trim()); };
    btn.addEventListener('click', submit);
    input.addEventListener('keydown', e => { if(e.key === 'Enter') submit(); });

    const cfg = loadCfg('weather', w.id, { city: '' });
    let saved = null; try{ saved = JSON.parse(localStorage.getItem(LS_CITY)); }catch(e){}
    const auto = () => {
      if(cfg.city && cfg.lat) fetchWeather(cfg.lat, cfg.lon, cfg.label);
      else if(cfg.city) searchCity(cfg.city);
      else if(saved?.manual) fetchWeather(saved.lat, saved.lon, saved.label);
      else getSharedLocation().then(p => p ? fetchWeather(p.lat, p.lon, t('your-location')) : searchCity('London'));
    };
    auto();
    every(body, auto, 900000);
  }

  /* ===================== MAP ===================== */
  let leafletReady = null;
  function loadLeaflet(){
    return leafletReady ||= new Promise((ok, ko) => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; css.crossOrigin = '';
      document.head.prepend(css);
      const js = document.createElement('script'); js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; js.crossOrigin = '';
      js.onload = ok; js.onerror = () => { leafletReady = null; js.remove(); ko(); };
      document.head.appendChild(js);
    });
  }
  function buildMap(body){
    loadLeaflet().then(() => { if(body.isConnected) drawMap(body); }, () => { body.innerHTML = '<div class="empty-state">Map unavailable</div>'; });
  }
  function drawMap(body){
    const container = document.createElement('div');
    container.className = 'map-container';
    body.appendChild(container);

    const map = L.map(container, {
      zoomControl: true,
      attributionControl: true
    }).setView([40, 0], 2);

    new ResizeObserver(() => { if(container.isConnected) map.invalidateSize(); }).observe(container);

    // CARTO's free raster basemaps now require an API key (Aug 2026 policy
    // change) and watermark unauthenticated tiles. Standard OpenStreetMap
    // tiles stay keyless; a CSS filter (applied in style.css on
    // .map-container) recreates the dark look instead.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(map);

    const markerIcon = L.divIcon({
      className: '',
      html: '<div class="user-marker"></div>',
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });

    function locate(lat, lon, label){
      map.setView([lat, lon], 13);
      L.marker([lat, lon], { icon: markerIcon }).addTo(map)
        .bindPopup(label || 'You are here');
    }

    const saved = JSON.parse(localStorage.getItem(LS_CITY) || 'null');
    if(saved && saved.manual){
      locate(saved.lat, saved.lon, saved.label);
    } else {
      getSharedLocation().then(loc => {
        if(loc) locate(loc.lat, loc.lon, t('your-location'));
      });
    }

  }

  /* ===================== CALENDAR (iOS-style) ===================== */
  function buildCalendar(body, w){
    let view = new Date();
    const head = document.createElement('div'); head.className='cal-head';
    const grid = document.createElement('div'); grid.className='cal-grid';
    body.appendChild(head); body.appendChild(grid);

    function events(){ try{ return JSON.parse(localStorage.getItem(LS_EVENTS)||'{}'); }catch(e){ return {}; } }
    function saveEvents(ev){ localStorage.setItem(LS_EVENTS, JSON.stringify(ev)); }

    function render(){
      const y = view.getFullYear(), m = view.getMonth();
      const today = new Date();
      head.innerHTML = `<button class="cal-nav" data-dir="-1">‹</button><span>${view.toLocaleDateString(currentLang, {month:'long', year:'numeric'}).toUpperCase()}</span><button class="cal-nav" data-dir="1">›</button>`;
      head.querySelectorAll('.cal-nav').forEach(b=> b.addEventListener('click', ()=>{
        view = new Date(y, m + parseInt(b.dataset.dir), 1);
        render();
      }));

      grid.innerHTML = '';
      ['M','T','W','T','F','S','S'].forEach(d=>{
        const el = document.createElement('div'); el.className='cal-dow'; el.textContent=d; grid.appendChild(el);
      });

      const firstDay = (new Date(y, m, 1).getDay() + 6) % 7;
      const daysInMonth = new Date(y, m+1, 0).getDate();
      const todayStr = today.toDateString();
      const ev = events();

      for(let i=0;i<firstDay;i++){
        const e = document.createElement('div'); e.className='cal-day empty'; grid.appendChild(e);
      }
      for(let d=1; d<=daysInMonth; d++){
        const dateObj = new Date(y,m,d);
        const key = todayKey(dateObj);
        const cell = document.createElement('div');
        cell.className = 'cal-day' + (dateObj.toDateString()===todayStr ? ' today' : '');
        const num = document.createElement('div'); num.className='cal-day-num'; num.textContent=d;
        cell.appendChild(num);
        if(ev[key]){
          const label = document.createElement('div'); label.className='cal-ev-label';
          label.textContent = ev[key].length > 8 ? ev[key].slice(0,7)+'…' : ev[key];
          cell.appendChild(label);
          cell.title = ev[key];
        }
        cell.addEventListener('click', ()=>{
          body.querySelector('.cal-edit')?.remove();
          const box = document.createElement('input');
          box.className = 'cal-edit'; box.value = ev[key] || ''; box.placeholder = dateObj.toLocaleDateString(currentLang) + ' · Enter ↵';
          box.addEventListener('keydown', e => {
            if(e.key === 'Escape') box.remove();
            if(e.key !== 'Enter') return;
            const now = events(), text = box.value.trim();
            if(text) now[key] = text; else delete now[key];
            saveEvents(now); box.remove(); render();
          });
          body.appendChild(box); box.focus();
        });
        grid.appendChild(cell);
      }

    }
    render();
  }

  /* ===================== QUOTE ===================== */
  function buildQuote(body){
    const text = document.createElement('div'); text.className='quote-text'; text.textContent='Loading…';
    const author = document.createElement('div'); author.className='quote-author';
    body.appendChild(text); body.appendChild(author);

    async function fetchQuote(){
      text.textContent = 'Loading…'; author.textContent='';
      try{
        const r = await fetch('https://api.kanye.rest/');
        const d = await r.json();
        text.textContent = '"' + d.quote + '"';
        author.textContent = '— ' + (d.author || 'Kanye West');
      }catch(e){
        text.textContent = 'Could not load a quote right now.';
      }
    }
    fetchQuote();
    const btn = document.createElement('button');
    btn.className='icon-btn'; btn.style.alignSelf='flex-start'; btn.style.marginTop='10px';
    btn.textContent='↻ new quote';
    btn.style.fontFamily='var(--mono)'; btn.style.fontSize='10px'; btn.style.color='var(--text-faint)';
    btn.addEventListener('click', fetchQuote);
    body.appendChild(btn);
  }

  /* ===================== NOTES ===================== */
  function buildNotes(body, w){
    const cfg = loadCfg('notes', w.id, { placeholder: 'Type a quick note…' });
    const key = LS_NOTES + w.id;
    const area = document.createElement('textarea');
    area.className='notes-area';
    area.placeholder = cfg.placeholder || 'Type a quick note…';
    area.value = localStorage.getItem(key) || '';
    area.addEventListener('input', () => localStorage.setItem(key, area.value));
    body.appendChild(area);
  }

  /* ===================== CRYPTO ===================== */
  function buildCrypto(body, w){
    const list = document.createElement('div'); list.style.marginTop='auto';
    body.appendChild(list);
    const coins = loadList('crypto', w.id);
    const ids = coins.map(c => c.id).join(',');
    const fetchPrices = () => cached('cr_' + ids, 55000,
      () => getJSON(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd&include_24hr_change=true`),
      d => { list.innerHTML = coins.map(c => {
        const p = d[c.id]; if(!p) return '';
        const ch = p.usd_24h_change || 0;
        return `<div class="crypto-row"><span class="crypto-sym">${escapeHtml(c.sym)}</span><span class="crypto-price">$${p.usd.toLocaleString(undefined,{maximumFractionDigits: p.usd<10?4:2})} <span class="${ch>=0?'crypto-up':'crypto-down'}">${ch>=0?'+':''}${ch.toFixed(1)}%</span></span></div>`;
      }).join(''); },
      () => { list.innerHTML = '<div class="empty-state">Could not load prices</div>'; });
    fetchPrices();
    every(body, fetchPrices, 60000);
  }

  /* ===================== TODO ===================== */
  function buildTodo(body, w){
    const cfg = loadCfg('todo', w.id, { placeholder: 'Add task…' });
    const key = LS_TODO + w.id;
    const inputRow = document.createElement('div'); inputRow.className='todo-input-row';
    inputRow.innerHTML = `<input type="text" placeholder="${escapeHtml(cfg.placeholder || 'Add task…')}"><button>Add</button>`;
    const list = document.createElement('div'); list.className='todo-list';
    body.appendChild(inputRow); body.appendChild(list);

    function load(){ try{ return JSON.parse(localStorage.getItem(key)||'[]'); }catch(e){ return []; } }
    function save(items){ localStorage.setItem(key, JSON.stringify(items)); }

    function render(){
      const items = load();
      if(items.length === 0){
        list.innerHTML = '<div class="empty-state">No tasks yet</div>';
        return;
      }
      list.innerHTML = items.map((it, i) => `
        <div class="todo-item ${it.done?'done':''}" data-i="${i}">
          <input type="checkbox" ${it.done?'checked':''}>
          <span class="todo-text">${escapeHtml(it.text)}</span>
          <button class="todo-del" title="Delete">✕</button>
        </div>
      `).join('');
      list.querySelectorAll('.todo-item').forEach(row => {
        const i = parseInt(row.dataset.i);
        row.querySelector('input').addEventListener('change', () => {
          const items = load();
          items[i].done = !items[i].done;
          save(items); render();
        });
        row.querySelector('.todo-del').addEventListener('click', () => {
          const items = load();
          items.splice(i, 1);
          save(items); render();
        });
      });
    }

    function escapeHtml(s){ return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

    const input = inputRow.querySelector('input');
    const addBtn = inputRow.querySelector('button');
    function add(){
      const v = input.value.trim();
      if(!v) return;
      const items = load();
      items.push({ text: v, done: false });
      save(items);
      input.value = '';
      render();
    }
    addBtn.addEventListener('click', add);
    input.addEventListener('keydown', e => { if(e.key==='Enter') add(); });

    render();
  }

  /* ===================== TIMER (POMODORO) ===================== */
  function buildTimer(body){
    let mode = 'work'; // 'work' | 'break'
    let remaining = 25 * 60;
    let running = false;
    let interval = null, endAt = 0;

    const modeEl = document.createElement('div'); modeEl.className = 'timer-mode work';
    const display = document.createElement('div'); display.className = 'timer-display';
    const ctrls = document.createElement('div'); ctrls.className = 'timer-controls';
    ctrls.innerHTML = `
      <button class="primary" data-act="start">Start</button>
      <button data-act="reset">Reset</button>
      <button data-act="switch">Switch</button>
    `;
    body.appendChild(modeEl); body.appendChild(display); body.appendChild(ctrls);

    function fmt(s){
      const m = Math.floor(s/60), r = s%60;
      return String(m).padStart(2,'0') + ':' + String(r).padStart(2,'0');
    }
    function paint(){
      display.textContent = fmt(remaining);
      modeEl.textContent = mode === 'work' ? '◉ WORK' : '◌ BREAK';
      modeEl.className = 'timer-mode ' + mode;
      ctrls.querySelector('[data-act="start"]').textContent = running ? 'Pause' : (remaining === (mode==='work'?25*60:5*60) ? 'Start' : 'Resume');
    }
    function tick(){
      if(!body.isConnected){ clearInterval(interval); return; }
      remaining = Math.max(0, Math.round((endAt - Date.now()) / 1000));
      if(remaining > 0) paint();
      else {
        clearInterval(interval); running = false;
        // simple beep via oscillator
        try {
          const ctx = new (window.AudioContext || window.webkitAudioContext)();
          const o = ctx.createOscillator(); const g = ctx.createGain();
          o.connect(g); g.connect(ctx.destination);
          o.frequency.value = 880; g.gain.value = 0.1;
          o.start(); setTimeout(() => { o.stop(); ctx.close(); }, 200);
        } catch(e){}
        mode = mode === 'work' ? 'break' : 'work';
        remaining = mode === 'work' ? 25*60 : 5*60;
        paint();
      }
    }
    ctrls.addEventListener('click', e => {
      const a = e.target.dataset.act;
      if(a === 'start'){
        if(running){ clearInterval(interval); running = false; }
        else { endAt = Date.now() + remaining * 1000; interval = setInterval(tick, 500); running = true; }
        paint();
      } else if(a === 'reset'){
        clearInterval(interval); running = false;
        remaining = mode === 'work' ? 25*60 : 5*60;
        paint();
      } else if(a === 'switch'){
        clearInterval(interval); running = false;
        mode = mode === 'work' ? 'break' : 'work';
        remaining = mode === 'work' ? 25*60 : 5*60;
        paint();
      }
    });
    paint();
  }

  /* ===================== BOOKMARKS ===================== */
  function buildBookmarks(body, w){
    const grid = document.createElement('div'); grid.className = 'bookmarks-grid';
    body.appendChild(grid);

    function favicon(url){
      try { return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(new URL(url).hostname) + '&sz=32'; }
      catch(e){ return ''; }
    }

    function render(){
      const items = loadList('bookmarks', w.id);
      grid.innerHTML = items.map(it => `
        <a class="bookmark-item" href="${escapeHtml(it.url)}" target="_blank" rel="noopener">
          <span class="bm-icon"><img src="${favicon(it.url)}" alt="" width="12" height="12" style="border-radius:2px;" onerror="this.style.display='none'"></span>
          <span class="bm-name">${escapeHtml(it.name)}</span>
        </a>
      `).join('');
    }

    render();
  }

/* ===================== NEWS (Hacker News) ===================== */
  function buildNews(body, w){
    const saved = loadCfg('news', w.id, {}).source;
    const source = NEWS[saved] ? saved : 'topstories';
    const list = document.createElement('div'); list.className = 'news-list';
    list.innerHTML = '<div class="empty-state">Loading…</div>';
    body.appendChild(list);
    const HN = 'https://hacker-news.firebaseio.com/v0/';
    const fetchNews = () => cached('news_' + source, 240000,
      async () => Promise.all((await getJSON(HN + source + '.json')).slice(0, 8).map(id => getJSON(`${HN}item/${id}.json`))),
      stories => { list.innerHTML = stories.filter(Boolean).map(s => `
        <a class="news-item" href="${escapeHtml(s.url || 'https://news.ycombinator.com/item?id=' + s.id)}" target="_blank" rel="noopener">
          <div class="news-title">${escapeHtml(s.title)}</div>
          <div class="news-meta"><span>▲ ${s.score}</span><span>by ${escapeHtml(s.by)}</span><span>💬 ${s.descendants || 0}</span></div>
        </a>`).join(''); },
      () => { list.innerHTML = '<div class="empty-state">Could not load news</div>'; });
    fetchNews();
    every(body, fetchNews, 300000);
  }

  /* ===================== GITHUB ===================== */
  function buildGithub(body, w){
    const cfg = loadCfg('github', w.id, { username: '' });
    const inputRow = document.createElement('div'); inputRow.className = 'gh-input-row';
    inputRow.innerHTML = `<input type="text" placeholder="GitHub username…"><button>Go</button>`;
    const profile = document.createElement('div'); profile.className = 'gh-profile';
    const bio = document.createElement('div'); bio.className = 'gh-bio';
    const stats = document.createElement('div'); stats.className = 'gh-stats';
    body.appendChild(inputRow); body.appendChild(profile); body.appendChild(bio); body.appendChild(stats);

    let saved = null; try{ saved = JSON.parse(localStorage.getItem(LS_GH)); }catch(e){}

    async function loadUser(username){
      try {
        const r = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`);
        if(!r.ok) throw new Error('User not found');
        const d = await r.json();
        profile.innerHTML = `
          <img class="gh-avatar" src="${d.avatar_url}" alt="">
          <div>
            <div class="gh-name">${escapeHtml(d.name || d.login)}</div>
            <div class="gh-login">@${d.login}</div>
          </div>
        `;
        bio.textContent = d.bio || '';
        stats.innerHTML = `
          <span><strong>${d.public_repos}</strong> repos</span>
          <span><strong>${d.followers}</strong> followers</span>
          <span><strong>${d.following}</strong> following</span>
        `;
        saveCfg('github', w.id, { username: d.login });
      } catch(e){
        profile.innerHTML = '';
        bio.textContent = e.message;
        stats.innerHTML = '';
      }
    }

    const input = inputRow.querySelector('input');
    const btn = inputRow.querySelector('button');
    btn.addEventListener('click', () => { if(input.value.trim()) loadUser(input.value.trim()); });
    input.addEventListener('keydown', e => { if(e.key==='Enter' && input.value.trim()) loadUser(input.value.trim()); });

    if(cfg.username || saved) loadUser(cfg.username || saved);
  }

  /* ===================== WORLD CLOCK ===================== */
  function buildWorldClock(body, w){
    const zones = loadList('worldclock', w.id);
    const grid = document.createElement('div'); grid.className = 'wc-grid';
    body.appendChild(grid);

    function paint(){
      grid.innerHTML = zones.map(z => {
        const t = new Date().toLocaleTimeString('en-US', { timeZone: z.tz, hour:'2-digit', minute:'2-digit', hour12:false });
        return `<div class="wc-item"><div class="wc-city">${escapeHtml(z.city)}</div><div class="wc-time">${t}</div></div>`;
      }).join('');
    }
    paint();
    every(body, paint, 1000);
  }

  /* ===================== WEB PAGE (mini browser) ===================== */
  function buildWebpage(body, w){
    const cfg = loadCfg('webpage', w.id, { url:'', rememberNav:false, lastUrl:'' });
    body.classList.add('wp-body');

    const toolbar = document.createElement('div'); toolbar.className = 'wp-toolbar';
    toolbar.innerHTML = `
      <input type="text" class="wp-url-input" placeholder="${t('wp-placeholder')}">
      <button class="wp-btn wp-go" title="${t('wp-go')}">↵</button>
      <button class="wp-btn wp-reload" title="${t('wp-refresh')}">⟳</button>
      <button class="wp-btn wp-ext" title="${t('wp-open-ext')}">↗</button>
    `;
    const frameWrap = document.createElement('div'); frameWrap.className = 'wp-frame-wrap';
    const hint = document.createElement('div'); hint.className = 'wp-hint'; hint.textContent = t('wp-blocked-hint');
    const emptyState = document.createElement('div'); emptyState.className = 'empty-state wp-empty'; emptyState.textContent = t('wp-empty');

    body.appendChild(toolbar);
    body.appendChild(frameWrap);
    body.appendChild(emptyState);

    const urlInput = toolbar.querySelector('.wp-url-input');
    const goBtn = toolbar.querySelector('.wp-go');
    const reloadBtn = toolbar.querySelector('.wp-reload');
    const extBtn = toolbar.querySelector('.wp-ext');

    let iframe = null;
    let hintTimer = null;

    function normalizeUrl(raw){
      let u = (raw || '').trim();
      if(!u) return '';
      if(!/^https?:\/\//i.test(u)) u = 'https://' + u;
      return u;
    }

    function load(rawUrl, { persist } = { persist: true }){
      const url = normalizeUrl(rawUrl);
      if(!url) return;
      urlInput.value = url;
      emptyState.style.display = 'none';
      frameWrap.style.display = 'flex';
      hint.remove();
      clearTimeout(hintTimer);

      if(iframe) iframe.remove();
      iframe = document.createElement('iframe');
      iframe.className = 'wp-iframe';
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox');
      iframe.referrerPolicy = 'no-referrer';
      iframe.src = url;
      frameWrap.appendChild(iframe);

      // Sites that block embedding (X-Frame-Options/CSP) fail silently —
      // no reliable onerror fires, so surface a hint after a short wait.
      hintTimer = setTimeout(() => { frameWrap.appendChild(hint); }, 2500);
      iframe.addEventListener('load', () => { clearTimeout(hintTimer); });

      if(persist){
        const next = loadCfg('webpage', w.id, { url:'', rememberNav:false, lastUrl:'' });
        next.lastUrl = url;
        if(next.rememberNav) saveCfg('webpage', w.id, next);
      }
    }

    goBtn.addEventListener('click', () => load(urlInput.value));
    urlInput.addEventListener('keydown', e => { if(e.key === 'Enter') load(urlInput.value); });
    reloadBtn.addEventListener('click', () => { if(urlInput.value) load(urlInput.value, { persist:false }); });
    extBtn.addEventListener('click', () => {
      const url = normalizeUrl(urlInput.value);
      if(url) window.open(url, '_blank', 'noopener,noreferrer');
    });

    frameWrap.style.display = 'none';
    const startUrl = (cfg.rememberNav && cfg.lastUrl) ? cfg.lastUrl : cfg.url;
    if(startUrl) load(startUrl);
    else emptyState.style.display = 'flex';
  }

  /* ===================== HABIT TRACKER ===================== */
  function habitDataKey(id){ return 'dash_habits_data_' + id; }
  function loadHabitData(id){
    try{ return JSON.parse(localStorage.getItem(habitDataKey(id)) || '{}'); }catch(e){ return {}; }
  }
  function saveHabitData(id, data){ localStorage.setItem(habitDataKey(id), JSON.stringify(data)); }
  function todayKey(d = new Date()){ return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0,10); }

  function buildHabits(body, w){
    const cfg = loadCfg('habits', w.id, DEFAULTS.habits).filter(h => h.name?.trim());
    const data = loadHabitData(w.id); // { habitName: { 'YYYY-MM-DD': true } }
    const DAYS = 35; // 5 weeks, GitHub-contributions style

    const wrap = document.createElement('div'); wrap.className = 'habits-wrap';
    body.appendChild(wrap);

    function dateRange(){
      const arr = [];
      const now = new Date();
      for(let i = DAYS - 1; i >= 0; i--){
        const d = new Date(now); d.setDate(now.getDate() - i);
        arr.push(todayKey(d));
      }
      return arr;
    }

    function paint(){
      const days = dateRange();
      const today = todayKey();
      wrap.innerHTML = cfg.map(h => {
        const rec = data[h.id || h.name] || {};
        const streak = days.slice().reverse().reduce((acc, day, idx) => {
          if(acc.broken) return acc;
          if(rec[day]) acc.count++;
          else if(day !== today) acc.broken = true;
          return acc;
        }, { count:0, broken:false }).count;
        const cells = days.map(day => {
          const on = !!rec[day];
          return `<span class="habit-cell${on?' on':''}${day===today?' today':''}" data-habit="${escapeHtml(h.id || h.name)}" data-day="${day}" title="${day}"></span>`;
        }).join('');
        return `
          <div class="habit-row">
            <div class="habit-row-top">
              <span class="habit-name">${escapeHtml(h.name)}</span>
              <span class="habit-streak">${streak > 0 ? '🔥 ' + streak : ''}</span>
            </div>
            <div class="habit-grid">${cells}</div>
          </div>`;
      }).join('') || `<div class="empty-state">${t('cust-habits-sub')}</div>`;

      wrap.querySelectorAll('.habit-cell').forEach(cell => {
        cell.addEventListener('click', () => {
          const habit = cell.dataset.habit;
          const day = cell.dataset.day;
          data[habit] = data[habit] || {};
          data[habit][day] = !data[habit][day];
          saveHabitData(w.id, data);
          paint();
        });
      });
    }
    paint();
  }

  /* ===================== ANILIST ===================== */
  const LS_ANILIST_TOKEN = 'dash_anilist_token';
  const LS_ANILIST_USER  = 'dash_anilist_user';
  const ANILIST_GQL = 'https://graphql.anilist.co';

  // Read token from URL fragment after OAuth redirect (implicit grant)
  (function parseAniListToken(){
    const hash = window.location.hash;
    if(!hash.includes('access_token')) return;
    const params = new URLSearchParams(hash.replace('#',''));
    const token = params.get('access_token');
    if(token){
      localStorage.setItem(LS_ANILIST_TOKEN, token);
      history.replaceState(null,'',window.location.pathname+window.location.search);
    }
  })();

  function getAniListToken(){ return localStorage.getItem(LS_ANILIST_TOKEN)||null; }

  async function aniGQL(query, variables={}, token=null){
    const headers = { 'Content-Type':'application/json', 'Accept':'application/json' };
    if(token) headers['Authorization'] = 'Bearer ' + token;
    const r = await fetch(ANILIST_GQL, {
      method:'POST',
      headers,
      body: JSON.stringify({ query, variables })
    });
    const d = await r.json();
    if(d.errors) throw new Error(d.errors[0].message);
    return d.data;
  }

  // Shared login UI shown when no token
  function renderAniListAuth(body, clientIdKey){
    const savedId = localStorage.getItem(clientIdKey)||'';
    body.innerHTML = `
      <div class="al-auth">
        <div class="al-auth-logo">▶ AniList</div>
        <p class="al-auth-hint">Inserisci il tuo Client ID dall’app AniList (<a href="https://anilist.co/settings/developer" target="_blank">settings/developer</a>), poi clicca Login.</p>
        <input class="al-client-input" type="text" placeholder="Client ID" value="${escapeHtml(savedId)}">
        <button class="al-go-btn">Login →</button>
        <div class="al-auth-note">Nella tua app AniList imposta come Redirect URL <code>${escapeHtml(location.origin + location.pathname)}</code>.</div>
      </div>`;
    body.querySelector('.al-go-btn').addEventListener('click', ()=>{
      const id = body.querySelector('.al-client-input').value.trim();
      if(!id) return;
      localStorage.setItem(clientIdKey, id);
      window.location.href = `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(id)}&response_type=token`;
    });
  }

  /* ---- Widget 1: Recently Aired Anime ---- */
  function buildAniListRecent(body){
    const token = getAniListToken();
    if(!token){ renderAniListAuth(body,'dash_al_clientid'); return; }

    body.innerHTML = '<div class="al-loading">Caricamento…</div>';

    const QUERY = `
      query($page:Int,$perPage:Int,$airingAt_greater:Int,$airingAt_lesser:Int){
        Page(page:$page,perPage:$perPage){
          airingSchedules(airingAt_greater:$airingAt_greater,airingAt_lesser:$airingAt_lesser,sort:TIME_DESC){
            episode
            airingAt
            media{
              id
              title{ userPreferred }
              coverImage{ medium color }
              format
              episodes
              siteUrl
              mediaListEntry{ status progress }
            }
          }
        }
      }`;
    const now = Math.floor(Date.now()/1000);
    const weekAgo = now - 7*24*3600;

    aniGQL(QUERY,{page:1,perPage:25,airingAt_greater:weekAgo,airingAt_lesser:now},token)
      .then(d=>{
        const schedules = d?.Page?.airingSchedules||[];
        if(!schedules.length){ body.innerHTML='<div class="al-empty">Nessun anime recente</div>'; return; }
        body.innerHTML = `
          <div class="al-header">
            <span>Ultimi 7 giorni</span>
            <button class="al-logout-btn" title="Disconnetti">Esci</button>
          </div>
          <div class="al-recent-list"></div>`;
        body.querySelector('.al-logout-btn').addEventListener('click',()=>{
          localStorage.removeItem(LS_ANILIST_TOKEN);
          buildAniListRecent(body);
        });
        const list = body.querySelector('.al-recent-list');
        list.innerHTML = schedules.map(s=>{
          const m = s.media;
          const color = m.coverImage?.color||'#3db4f2';
          const status = m.mediaListEntry?.status||'';
          const statusBadge = status ? `<span class="al-status-badge al-status-${status.toLowerCase()}">${status}</span>` : '';
          const date = new Date(s.airingAt*1000);
          const dateStr = date.toLocaleDateString([],{month:'short',day:'numeric'});
          return `<a class="al-recent-item" href="${escapeHtml(m.siteUrl)}" target="_blank" rel="noopener" style="--al-color:${escapeHtml(color)}">
            <img class="al-cover" src="${escapeHtml(m.coverImage?.medium||'')}" alt="" loading="lazy">
            <div class="al-recent-info">
              <div class="al-title">${escapeHtml(m.title?.userPreferred||'')}</div>
              <div class="al-meta">Ep ${s.episode}${m.episodes?'/'+m.episodes:''} · ${dateStr} ${statusBadge}</div>
            </div>
          </a>`;
        }).join('');
      })
      .catch(e=>{
        if(e.message&&e.message.toLowerCase().includes('invalid')){
          localStorage.removeItem(LS_ANILIST_TOKEN);
          renderAniListAuth(body,'dash_al_clientid');
        } else {
          body.innerHTML = `<div class="al-empty">Errore: ${escapeHtml(e.message)}</div>`;
        }
      });
  }

  /* ---- Widget 2: Notifications ---- */
  function buildAniListNotif(body){
    const token = getAniListToken();
    if(!token){ renderAniListAuth(body,'dash_al_clientid'); return; }

    body.innerHTML = '<div class="al-loading">Caricamento…</div>';

    const QUERY = `
      query($perPage:Int){
        Page(perPage:$perPage){
          notifications(resetNotificationCount:false){
            ... on AiringNotification{
              type episode media{ id title{ userPreferred } siteUrl coverImage{ medium color } }
            }
            ... on RelatedMediaAdditionNotification{
              type media{ id title{ userPreferred } siteUrl coverImage{ medium color } }
            }
            ... on MediaDataChangeNotification{
              type reason media{ id title{ userPreferred } siteUrl }
            }
            ... on ActivityMentionNotification{
              type createdAt user{ name }
            }
            ... on ActivityReplyNotification{
              type createdAt user{ name }
            }
            ... on ActivityLikeNotification{
              type createdAt user{ name }
            }
            ... on FollowingNotification{
              type createdAt user{ name avatar{ medium } }
            }
          }
        }
      }`;

    aniGQL(QUERY,{perPage:20},token)
      .then(d=>{
        const notifs = d?.Page?.notifications||[];
        body.innerHTML = `
          <div class="al-header">
            <span>Notifiche (${notifs.length})</span>
            <button class="al-logout-btn" title="Disconnetti">Esci</button>
          </div>
          <div class="al-notif-list"></div>`;
        body.querySelector('.al-logout-btn').addEventListener('click',()=>{
          localStorage.removeItem(LS_ANILIST_TOKEN);
          buildAniListNotif(body);
        });
        const list = body.querySelector('.al-notif-list');
        if(!notifs.length){ list.innerHTML='<div class="al-empty">Nessuna notifica</div>'; return; }
        list.innerHTML = notifs.map(n=>{
          let icon='◎', text='', href='#', cover='';
          switch(n.type){
            case 'AIRING':
              icon='▶'; text=`Ep ${n.episode} di <b>${escapeHtml(n.media?.title?.userPreferred||'')}</b> disponibile`;
              href=n.media?.siteUrl||'#'; cover=n.media?.coverImage?.medium||'';
              break;
            case 'RELATED_MEDIA_ADDITION':
              icon='➕'; text=`<b>${escapeHtml(n.media?.title?.userPreferred||'')}</b> aggiunto ai correlati`;
              href=n.media?.siteUrl||'#'; cover=n.media?.coverImage?.medium||'';
              break;
            case 'ACTIVITY_MENTION':
              icon='@'; text=`<b>${escapeHtml(n.user?.name||'')}</b> ti ha menzionato`; break;
            case 'ACTIVITY_REPLY':
              icon='↩'; text=`<b>${escapeHtml(n.user?.name||'')}</b> ha risposto`; break;
            case 'ACTIVITY_LIKE':
              icon='♥'; text=`<b>${escapeHtml(n.user?.name||'')}</b> ha messo like`; break;
            case 'FOLLOWING':
              icon='❤'; text=`<b>${escapeHtml(n.user?.name||'')}</b> ti segue ora`;
              cover=n.user?.avatar?.medium||''; break;
            case 'MEDIA_DATA_CHANGE':
              icon='✏'; text=`Dati aggiornati: <b>${escapeHtml(n.media?.title?.userPreferred||'')}</b>`;
              href=n.media?.siteUrl||'#'; break;
            default:
              icon='◎'; text=escapeHtml(n.type||'');
          }
          const imgHtml = cover ? `<img class="al-notif-cover" src="${escapeHtml(cover)}" alt="">` : `<span class="al-notif-icon">${icon}</span>`;
          return `<${href!=='#'?`a href="${escapeHtml(href)}" target="_blank" rel="noopener"`:'div'} class="al-notif-item">
            ${imgHtml}
            <span class="al-notif-text">${text}</span>
          </${href!=='#'?'a':'div'}>`;
        }).join('');
      })
      .catch(e=>{
        if(e.message&&e.message.toLowerCase().includes('invalid')){
          localStorage.removeItem(LS_ANILIST_TOKEN);
          renderAniListAuth(body,'dash_al_clientid');
        } else {
          body.innerHTML = `<div class="al-empty">Errore: ${escapeHtml(e.message)}</div>`;
        }
      });
  }

  /* ---- Widget 3: List Tracker - full category browser ---- */
  function buildAniListTracker(body){
    const token = getAniListToken();
    if(!token){ renderAniListAuth(body,'dash_al_clientid'); return; }

    body.innerHTML = '<div class="al-loading">Loading…</div>';

    const CATEGORIES = [
      { key:'CURRENT',   label:'Watching',   icon:'▶' },
      { key:'COMPLETED', label:'Completed',  icon:'✔' },
      { key:'PLANNING',  label:'Planning',   icon:'⏰' },
      { key:'PAUSED',    label:'Paused',     icon:'⏸' },
      { key:'DROPPED',   label:'Dropped',    icon:'✕' },
      { key:'REPEATING', label:'Rewatching', icon:'↻' }
    ];

    const STATUS_LABELS = {
      CURRENT:'Watching', COMPLETED:'Completed', PLANNING:'Planning',
      PAUSED:'Paused', DROPPED:'Dropped', REPEATING:'Rewatching'
    };

    const VIEWER_Q = `query{ Viewer{ id name } }`;
    aniGQL(VIEWER_Q,{},token).then(vd=>{
      const userId = vd?.Viewer?.id;
      const userName = vd?.Viewer?.name||'';
      localStorage.setItem(LS_ANILIST_USER, JSON.stringify({id:userId,name:userName}));

      // Fetch ALL lists at once
      const LIST_Q = `
        query($userId:Int){
          MediaListCollection(userId:$userId,type:ANIME,sort:UPDATED_TIME_DESC){
            lists{
              name status
              entries{
                id mediaId progress score(format:POINT_100)
                media{
                  id title{ userPreferred } episodes coverImage{ large medium color }
                  siteUrl nextAiringEpisode{ episode } averageScore isFavourite
                }
              }
            }
          }
        }`;

      return aniGQL(LIST_Q,{userId},token).then(ld=>{
        const allLists = ld?.MediaListCollection?.lists||[];
        // Build a map: status -> entries[]
        const byStatus = {};
        allLists.forEach(list=>{
          const s = list.status||list.name;
          byStatus[s] = (byStatus[s]||[]).concat(list.entries||[]);
        });

        let activeTab = 'CURRENT';

        body.innerHTML = `
          <div class="al-tracker-wrap">
            <div class="al-trk-header">
              <span class="al-trk-user">▶ ${escapeHtml(userName)}</span>
              <button class="al-logout-btn" title="Logout">Exit</button>
            </div>
            <div class="al-tab-bar"></div>
            <div class="al-search-row"><input class="al-search" type="text" placeholder="Filter anime…"></div>
            <div class="al-grid-wrap"></div>
          </div>`;

        body.querySelector('.al-logout-btn').addEventListener('click',()=>{
          localStorage.removeItem(LS_ANILIST_TOKEN);
          buildAniListTracker(body);
        });

        const tabBar   = body.querySelector('.al-tab-bar');
        const searchEl = body.querySelector('.al-search');
        const gridWrap = body.querySelector('.al-grid-wrap');

        // Edit panel (overlays body)
        const editPanel = document.createElement('div');
        editPanel.className = 'al-edit-panel';
        editPanel.style.display = 'none';
        body.appendChild(editPanel);

        function openEditPanel(entry, onSaved){
          const m = entry.media;
          const total = m.episodes||m.nextAiringEpisode?.episode||'?';
          const isFav = entry.media?.isFavourite||false;
          editPanel.innerHTML = `
            <div class="al-ep-header">
              <img class="al-ep-cover" src="${escapeHtml(m.coverImage?.large||m.coverImage?.medium||'')}" alt="">
              <div class="al-ep-meta">
                <a class="al-ep-title" href="${escapeHtml(m.siteUrl)}" target="_blank" rel="noopener">${escapeHtml(m.title?.userPreferred||'')}</a>
                ${m.averageScore ? `<div class="al-ep-avg">★ ${m.averageScore}/100</div>` : ''}
              </div>
              <button class="al-ep-close">✕</button>
            </div>
            <div class="al-ep-fields">
              <div class="al-ep-field">
                <label>Episodes watched</label>
                <div class="al-ep-counter">
                  <button class="al-ep-dec">−</button>
                  <input class="al-ep-num" type="number" min="0" max="${typeof total==='number'?total:9999}" value="${entry.progress}">
                  <span class="al-ep-of">/ ${total}</span>
                  <button class="al-ep-inc">+</button>
                </div>
              </div>
              <div class="al-ep-field">
                <label>Status</label>
                <select class="al-ep-status">
                  ${Object.entries(STATUS_LABELS).map(([k,v])=>`<option value="${k}" ${k===entry._currentStatus?'selected':''}>${v}</option>`).join('')}
                </select>
              </div>
              <div class="al-ep-field">
                <label>Score (0–100)</label>
                <div class="al-ep-score-wrap">
                  <input class="al-ep-score" type="number" min="0" max="100" step="5" value="${Math.round(entry.score)||0}">
                  <span class="al-ep-score-unit">/ 100</span>
                </div>
              </div>
              <div class="al-ep-field al-ep-fav-field">
                <label>Favourite</label>
                <button class="al-fav-btn ${isFav?'al-fav-on':''}">${isFav?'♥ Favourited':'♡ Add to Favourites'}</button>
              </div>
            </div>
            <div class="al-ep-actions">
              <button class="al-ep-cancel">Cancel</button>
              <button class="al-ep-save">Save</button>
            </div>`;

          editPanel.style.display = 'flex';

          const numEl    = editPanel.querySelector('.al-ep-num');
          const statusEl = editPanel.querySelector('.al-ep-status');
          const scoreEl  = editPanel.querySelector('.al-ep-score');
          const favBtn   = editPanel.querySelector('.al-fav-btn');
          let favState   = isFav;

          editPanel.querySelector('.al-ep-dec').onclick = ()=>{ const v=parseInt(numEl.value)||0; if(v>0) numEl.value=v-1; };
          editPanel.querySelector('.al-ep-inc').onclick = ()=>{ const v=parseInt(numEl.value)||0; const mx=parseInt(numEl.max)||9999; if(v<mx) numEl.value=v+1; };
          favBtn.onclick = ()=>{ favState=!favState; favBtn.classList.toggle('al-fav-on',favState); favBtn.textContent=favState?'♥ Favourited':'♡ Add to Favourites'; };
          editPanel.querySelector('.al-ep-close').onclick = ()=>{ editPanel.style.display='none'; };
          editPanel.querySelector('.al-ep-cancel').onclick = ()=>{ editPanel.style.display='none'; };
          editPanel.querySelector('.al-ep-save').onclick = async ()=>{
            const saveBtn = editPanel.querySelector('.al-ep-save');
            saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
            try{
              const MUT = `mutation($id:Int,$mediaId:Int,$progress:Int,$status:MediaListStatus,$scoreRaw:Int){
                SaveMediaListEntry(id:$id,mediaId:$mediaId,progress:$progress,status:$status,scoreRaw:$scoreRaw){ id progress status score }
              }`;
              const newProgress = parseInt(numEl.value)||0;
              const newStatus   = statusEl.value;
              const newScore    = Math.max(0, Math.min(100, Math.round(scoreEl.value)||0));
              await aniGQL(MUT,{id:entry.id,mediaId:entry.mediaId,progress:newProgress,status:newStatus,scoreRaw:newScore},token);
              // Toggle favourite if changed
              if(favState !== isFav){
                const FAV_MUT = `mutation($id:Int){ ToggleFavourite(animeId:$id){ anime{ nodes{ id } } } }`;
                await aniGQL(FAV_MUT,{id:entry.mediaId},token);
              }
              // Update local entry data
              entry.progress = newProgress;
              entry.score = newScore;
              if(entry.media) entry.media.isFavourite = favState;
              entry._currentStatus = newStatus;
              // If status changed, move between categories
              if(newStatus !== activeTab){
                const oldArr = byStatus[activeTab]||[];
                const idx = oldArr.findIndex(e=>e.id===entry.id);
                if(idx>=0) oldArr.splice(idx,1);
                if(!byStatus[newStatus]) byStatus[newStatus]=[];
                entry._currentStatus = newStatus;
                byStatus[newStatus].unshift(entry);
              }
              editPanel.style.display='none';
              renderGrid(searchEl.value);
              if(onSaved) onSaved();
            }catch(err){
              saveBtn.disabled=false; saveBtn.textContent='Save';
              saveBtn.style.background='var(--accent)';
              setTimeout(()=>saveBtn.style.background='',1000);
            }
          };
        }

        // Build tabs
        function buildTabs(){
          tabBar.innerHTML = CATEGORIES.map(c=>{
            const cnt = (byStatus[c.key]||[]).length;
            return `<button class="al-tab ${c.key===activeTab?'al-tab-active':''}" data-key="${c.key}">
              <span class="al-tab-icon">${c.icon}</span>
              <span class="al-tab-label">${c.label}</span>
              ${cnt?`<span class="al-tab-count">${cnt}</span>`:''}
            </button>`;
          }).join('');
          tabBar.querySelectorAll('.al-tab').forEach(btn=>{
            btn.addEventListener('click',()=>{
              activeTab = btn.dataset.key;
              buildTabs();
              renderGrid(searchEl.value);
            });
          });
        }

        function renderGrid(filter=''){
          const entries = byStatus[activeTab]||[];
          // Attach status to entries for use in edit panel
          entries.forEach(e=>{ if(!e._currentStatus) e._currentStatus=activeTab; });
          const lf = filter.toLowerCase();
          const shown = lf ? entries.filter(e=>e.media?.title?.userPreferred?.toLowerCase().includes(lf)) : entries;

          if(!shown.length){
            gridWrap.innerHTML = `<div class="al-empty">No anime in this list</div>`;
            return;
          }

          gridWrap.innerHTML = `<div class="al-poster-grid"></div>`;
          const grid = gridWrap.querySelector('.al-poster-grid');
          grid.innerHTML = shown.map((entry,i)=>{
            const m = entry.media;
            const color = m.coverImage?.color||'#3db4f2';
            const total = m.episodes||m.nextAiringEpisode?.episode||'?';
            return `<div class="al-poster-item" data-idx="${i}" style="--al-color:${escapeHtml(color)}">
              <img class="al-poster-img" src="${escapeHtml(m.coverImage?.large||m.coverImage?.medium||'')}" alt="" loading="lazy">
              <div class="al-poster-hover">
                <span class="al-poster-hint">Edit</span>
              </div>
              <div class="al-poster-footer">
                <span class="al-poster-name">${escapeHtml(m.title?.userPreferred||'')}</span>
                ${activeTab==='CURRENT'||activeTab==='REPEATING'?`<span class="al-poster-ep">${entry.progress}/${total}</span>`:''}
                ${entry.score?`<span class="al-poster-score">★${Math.round(entry.score/10)}</span>`:''}
                ${entry.media?.isFavourite?'<span class="al-poster-fav">♥</span>':''}
              </div>
            </div>`;
          }).join('');

          grid.querySelectorAll('.al-poster-item').forEach((el,i)=>{
            el.addEventListener('click',()=>{
              const entry = shown[i];
              openEditPanel(entry, ()=>{ buildTabs(); renderGrid(searchEl.value); });
            });
          });
        }

        buildTabs();
        renderGrid();
        searchEl.addEventListener('input',()=>renderGrid(searchEl.value));
      });
    }).catch(e=>{
      if(e.message&&e.message.toLowerCase().includes('invalid')){
        localStorage.removeItem(LS_ANILIST_TOKEN);
        renderAniListAuth(body,'dash_al_clientid');
      } else {
        body.innerHTML = `<div class="al-empty">Error: ${escapeHtml(e.message)}</div>`;
      }
    });
  }

  /* ===================== MODALS (widget + settings) ===================== */
  const modalBackdrop = document.getElementById('modalBackdrop');
  const settingsBackdrop = document.getElementById('settingsBackdrop');
  const choiceList = document.getElementById('choiceList');

  function openModal(backdrop){ backdrop.classList.add('open'); }
  function closeModal(backdrop){ backdrop.classList.remove('open'); }
  window.addEventListener('keydown', e => {
    if(e.key === 'Escape'){ closeModal(modalBackdrop); closeModal(settingsBackdrop); closeCustomizer(); }
    if(e.key === '/' && !e.target.closest('input,textarea,select')){ e.preventDefault(); searchInput.focus(); }
  });

  document.getElementById('addBtn').addEventListener('click', ()=>{
    choiceList.innerHTML = Object.entries(DEFS).map(([key, def])=>`
      <div class="widget-choice" data-type="${key}">
        <div class="wc-icon">${def.icon}</div>
        <div><div class="wc-label">${widgetTitle(key)}</div><div class="wc-desc">${widgetDesc(key)}</div></div>
      </div>`).join('');
    choiceList.querySelectorAll('.widget-choice').forEach(c=>{
      c.addEventListener('click', ()=>{
        const type = c.dataset.type;
        layout.push({ id: uid(), type, size: DEFS[type].size });
        saveLayout();
        renderGrid();
        closeModal(modalBackdrop);
      });
    });
    openModal(modalBackdrop);
  });
  document.getElementById('modalClose').addEventListener('click', ()=> closeModal(modalBackdrop));
  modalBackdrop.addEventListener('click', e=>{ if(e.target===modalBackdrop) closeModal(modalBackdrop); });

  // Settings
  const settingsBtn = document.getElementById('settingsBtn');
  settingsBtn.addEventListener('click', ()=> openModal(settingsBackdrop));
  document.getElementById('settingsClose').addEventListener('click', ()=> closeModal(settingsBackdrop));
  settingsBackdrop.addEventListener('click', e=>{ if(e.target===settingsBackdrop) closeModal(settingsBackdrop); });

  // Language selector
  const langSelect = document.getElementById('langSelect');
  if(langSelect){
    langSelect.value = currentLang;
    langSelect.addEventListener('change', () => {
      currentLang = langSelect.value;
      localStorage.setItem(LS_LANG, currentLang);
      applyI18n();
      renderGrid(true);
    });
  }

  // Accent color picker
  const accentColorInput = document.getElementById('accentColorInput');
  const resetAccentColorBtn = document.getElementById('resetAccentColor');
  if(accentColorInput){
    accentColorInput.value = localStorage.getItem(LS_ACCENT) || DEFAULT_ACCENT;
    accentColorInput.addEventListener('input', () => {
      applyAccentColor(accentColorInput.value);
      localStorage.setItem(LS_ACCENT, accentColorInput.value);
    });
  }
  if(resetAccentColorBtn){
    resetAccentColorBtn.addEventListener('click', () => {
      localStorage.removeItem(LS_ACCENT);
      applyAccentColor(DEFAULT_ACCENT);
      if(accentColorInput) accentColorInput.value = DEFAULT_ACCENT;
    });
  }

  // Custom background link + overlay opacity
  const bgOpacityInput = document.getElementById('bgOpacityInput');
  const bgOpacityValue = document.getElementById('bgOpacityValue');
  function currentBgOpacity(){
    const saved = parseInt(localStorage.getItem(LS_BG_OPACITY), 10);
    return Number.isFinite(saved) ? saved : DEFAULT_BG_OPACITY;
  }
  const customBgInput = document.getElementById('customBgInput');
  const resetCustomBgBtn = document.getElementById('resetCustomBg');
  if(bgOpacityInput){
    bgOpacityInput.value = currentBgOpacity();
    if(bgOpacityValue) bgOpacityValue.textContent = bgOpacityInput.value + '%';
    bgOpacityInput.addEventListener('input', () => {
      const val = parseInt(bgOpacityInput.value, 10);
      localStorage.setItem(LS_BG_OPACITY, String(val));
      if(bgOpacityValue) bgOpacityValue.textContent = val + '%';
      if(customBgInput && customBgInput.value.trim()) applyCustomBg(customBgInput.value.trim(), val);
    });
  }
  if(customBgInput){
    customBgInput.value = localStorage.getItem(LS_BG) || '';
    const commitBg = () => {
      const url = customBgInput.value.trim();
      if(url) localStorage.setItem(LS_BG, url); else localStorage.removeItem(LS_BG);
      applyCustomBg(url, currentBgOpacity());
    };
    customBgInput.addEventListener('change', commitBg);
    customBgInput.addEventListener('keydown', e => { if(e.key === 'Enter') customBgInput.blur(); });
  }
  if(resetCustomBgBtn){
    resetCustomBgBtn.addEventListener('click', () => {
      localStorage.removeItem(LS_BG);
      localStorage.removeItem(LS_BG_OPACITY);
      if(customBgInput) customBgInput.value = '';
      if(bgOpacityInput) bgOpacityInput.value = DEFAULT_BG_OPACITY;
      if(bgOpacityValue) bgOpacityValue.textContent = DEFAULT_BG_OPACITY + '%';
      applyCustomBg('');
    });
  }

  localStorage.removeItem('dash_complex');

  document.getElementById('resetLayout').addEventListener('click', ()=>{
    if(!confirm('Reset layout to default?')) return;
    localStorage.removeItem(LS_LAYOUT);
    layout = loadLayout();
    renderGrid();
    closeModal(settingsBackdrop);
  });

  document.getElementById('clearAll').addEventListener('click', ()=>{
    if(!confirm('Clear all notes, todos, events, bookmarks, and city data?')) return;
    Object.keys(localStorage).filter(k => /^dashc?_/.test(k)).forEach(k => localStorage.removeItem(k));
    location.reload();
  });

  /* ===================== EXPORT / IMPORT ===================== */
  document.getElementById('exportData').addEventListener('click', () => {
    const dump = {};
    Object.keys(localStorage).forEach(k => {
      if(k.startsWith('dash_') && k !== 'dash_anilist_token') dump[k] = localStorage.getItem(k);
    });
    const payload = { app:'DASH', version:1, exportedAt: new Date().toISOString(), data: dump };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type:'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dash-backup-${todayKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  const importFileInput = document.getElementById('importFileInput');
  document.getElementById('importData').addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', () => {
    const file = importFileInput.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const payload = JSON.parse(reader.result);
        if(!payload || payload.app !== 'DASH' || !payload.data || typeof payload.data !== 'object') throw new Error('bad format');
        if(!confirm(t('import-confirm'))) return;
        Object.keys(localStorage).filter(k => k.startsWith('dash_') && k !== 'dash_anilist_token').forEach(k => localStorage.removeItem(k));
        Object.entries(payload.data).filter(([k]) => k.startsWith('dash_')).forEach(([k, v]) => localStorage.setItem(k, v));
        alert(t('import-success'));
        location.reload();
      } catch(e){
        alert(t('import-error'));
      } finally {
        importFileInput.value = '';
      }
    };
    reader.readAsText(file);
  });


  /* ===================== SEARCH BAR + AUTOCOMPLETE ===================== */
  const searchInput = document.getElementById('searchInput');
  const searchHint = document.getElementById('searchHint');
  const autocomplete = document.getElementById('autocomplete');
  window.addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'Enter' && !['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)) { e.preventDefault(); searchInput?.focus(); searchInput?.select(); if(searchInput?.value?.trim()) renderAutocomplete(searchInput.value); } });
  let acIndex = -1;
  let acItems = [];

  const BANGS = {
    '!yt': q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q),
    '!gh': q => 'https://github.com/search?q=' + encodeURIComponent(q),
    '!w':  q => 'https://en.wikipedia.org/wiki/Special:Search?search=' + encodeURIComponent(q),
    '!ddg': q => 'https://duckduckgo.com/?q=' + encodeURIComponent(q),
    '!r':  q => 'https://reddit.com/search/?q=' + encodeURIComponent(q),
    '!so': q => 'https://stackoverflow.com/search?q=' + encodeURIComponent(q),
    '!npm': q => 'https://www.npmjs.com/search?q=' + encodeURIComponent(q),
    '!ghr': q => 'https://github.com/search?q=' + encodeURIComponent(q) + '&type=repositories'
  };

  function getBookmarks(){ return layout.filter(w => w.type === 'bookmarks').flatMap(w => loadList('bookmarks', w.id)); }

  let acTimer=null;

  function fetchPublicAutocomplete(query){
    return new Promise(resolve => {
      const cbName = '__gsac_' + Date.now() + Math.random().toString(36).slice(2,6);
      const s = document.createElement('script');
      let settled = false;
      const finish = (res) => {
        if(settled) return;
        settled = true;
        clearTimeout(timer);
        try{ document.head.removeChild(s); }catch(e){}
        window[cbName] = () => {};
        resolve(res);
      };
      const timer = setTimeout(() => finish([]), 3000);
      window[cbName] = (data) => {
        try{ finish((data[1]||[]).slice(0,8).map(x=> Array.isArray(x)?x[0]:x).filter(Boolean)); }
        catch(e){ finish([]); }
      };
      s.onerror = () => finish([]);
      s.src = 'https://suggestqueries.google.com/complete/search?client=firefox&q='
        + encodeURIComponent(query) + '&callback=' + cbName;
      document.head.appendChild(s);
    });
  }

  async function renderAutocomplete(query){
    const v=query.trim();
    if(!v){autocomplete.classList.remove('open');acItems=[];acIndex=-1;searchHint.textContent='';return;}
    const lower=v.toLowerCase();
    const bang=Object.keys(BANGS).find(b=>lower.startsWith(b+' ')||lower===b);
    searchHint.textContent=bang?bang.toUpperCase():'';

    const bm=getBookmarks().filter(b=>b.name.toLowerCase().includes(lower)||b.url.toLowerCase().includes(lower));
    const bangMatches=lower.startsWith('!')?Object.keys(BANGS).filter(b=>b.startsWith(lower)):[];
    paintAC(v,bm,bangMatches,[]);
    const suggestions=await fetchPublicAutocomplete(v);
    if(searchInput.value.trim()===v && document.activeElement===searchInput && acIndex<0 && suggestions.length) paintAC(v,bm,bangMatches,suggestions);
  }
  function paintAC(v,bm,bangMatches,suggestions){

    let html='', items=[];
    if(bm.length){
      html+=`<div class="ac-section"><div class="ac-section-title">BOOKMARKS</div>`;
      bm.slice(0,4).forEach(b=>{
        let host='';try{host=new URL(b.url).hostname;}catch(e){}
        html+=`<div class="ac-item"><span class="ac-icon">☆</span><span class="ac-text">${escapeHtml(b.name)}</span><span class="ac-hint">${escapeHtml(host)}</span></div>`;
        items.push({type:'bookmark',url:b.url});
      });
      html+='</div>';
    }
    if(bangMatches.length){
      html+=`<div class="ac-section"><div class="ac-section-title">BANGS</div>`;
      bangMatches.forEach(b=>{
        html+=`<div class="ac-item"><span class="ac-icon">⚡</span><span class="ac-text">${b}</span><span class="ac-hint">Search</span></div>`;
        items.push({type:'bang',bang:b});
      });
      html+='</div>';
    }
    if(suggestions.length){
      html+=`<div class="ac-section"><div class="ac-section-title">WEB SUGGESTIONS</div>`;
      suggestions.forEach(q=>{
        html+=`<div class="ac-item"><span class="ac-icon">⌕</span><span class="ac-text">${escapeHtml(q)}</span></div>`;
        items.push({type:'suggestion',query:q});
      });
      html+='</div>';
    }
    if(!html){html=`<div class="ac-empty">Search "${escapeHtml(v)}"</div>`;items=[{type:'web',query:v}];}
    autocomplete.innerHTML=html;autocomplete.classList.add('open');acItems=items;acIndex=-1;
    autocomplete.querySelectorAll('.ac-item').forEach((el,i)=>el.addEventListener('mousedown',e=>{e.preventDefault();executeAutocomplete(acItems[i]);}));
  }

  function selectAutocomplete(index){
    const items=autocomplete.querySelectorAll('.ac-item');
    items.forEach((el,i)=>el.classList.toggle('active',i===index));
    if(index>=0&&index<items.length)items[index].scrollIntoView({block:'nearest'});
  }

  function executeAutocomplete(item){
    if(item.type==='bookmark')window.open(item.url,'_blank');
    else if(item.type==='bang'){searchInput.value=item.bang+' ';searchInput.focus();renderAutocomplete(searchInput.value);}
    else {
      const q=item.query||'';
      const bangKey=Object.keys(BANGS).find(b=>q.toLowerCase().startsWith(b+' '));
      const url=bangKey?BANGS[bangKey](q.slice(bangKey.length).trim()):'https://www.google.com/search?q='+encodeURIComponent(q);
      window.open(url,'_blank');
    }
    if(item.type!=='bang'){searchInput.value='';autocomplete.classList.remove('open');searchHint.textContent='';}
  }

  searchInput.addEventListener('input',()=>{
    clearTimeout(acTimer);
    acTimer=setTimeout(()=>renderAutocomplete(searchInput.value),180);
  });
  searchInput.addEventListener('focus',()=>{if(searchInput.value.trim())renderAutocomplete(searchInput.value);});
  document.addEventListener('click',e=>{if(!e.target.closest('.search-wrap'))autocomplete.classList.remove('open');});

  searchInput.addEventListener('keydown',e=>{
    const items=autocomplete.querySelectorAll('.ac-item');
    if(e.key==='Escape'){autocomplete.classList.remove('open');return;}
    if(e.key==='ArrowDown'){e.preventDefault();if(!items.length)return;acIndex=Math.min(acIndex+1,items.length-1);selectAutocomplete(acIndex);return;}
    if(e.key==='ArrowUp'){e.preventDefault();acIndex=Math.max(acIndex-1,-1);selectAutocomplete(acIndex);return;}
    if(e.key==='Tab'){
      if(!autocomplete.classList.contains('open')||!acItems.length)return;
      e.preventDefault();
      acIndex=Math.min(acIndex+1,acItems.length-1);
      selectAutocomplete(acIndex);
      const item=acItems[acIndex];
      if(!item)return;
      if(item.type==='bookmark'){searchInput.value=item.url;}
      else if(item.type==='bang'){searchInput.value=item.bang+' ';}
      else{searchInput.value=item.query||'';}
      return;
    }
    if(e.key==='Enter'){
      if(acIndex>=0&&acItems[acIndex]){e.preventDefault();executeAutocomplete(acItems[acIndex]);return;}
      e.preventDefault();const v=searchInput.value.trim();if(!v)return;
      const bangKey=Object.keys(BANGS).find(b=>v.toLowerCase().startsWith(b+' '));
      const url=bangKey?BANGS[bangKey](v.slice(bangKey.length).trim()):'https://www.google.com/search?q='+encodeURIComponent(v);
      window.open(url,'_blank');searchInput.value='';autocomplete.classList.remove('open');searchHint.textContent='';
    }
  });

  /* ===================== INIT ===================== */
  (function migrate(){
    // calendar events used to be keyed by UTC date (one day early in Italy)
    if(localStorage.getItem('dash_events_local')) return;
    try{
      const old = JSON.parse(localStorage.getItem(LS_EVENTS) || '{}'), next = {};
      Object.entries(old).forEach(([k, v]) => {
        const hit = [-1,0,1].map(n => { const [y,m,d] = k.split('-').map(Number); return new Date(y, m-1, d+n); }).find(d => d.toISOString().slice(0,10) === k);
        next[hit ? todayKey(hit) : k] = v;
      });
      localStorage.setItem(LS_EVENTS, JSON.stringify(next));
    }catch(e){}
    localStorage.setItem('dash_events_local', '1');
  })();
  const offline = () => document.body.classList.toggle('offline', !navigator.onLine);
  window.addEventListener('online', offline); window.addEventListener('offline', offline); offline();

  // Apply i18n first
  applyI18n();

  // Render grid once. Weather/map widgets ask for location themselves via
  // getSharedLocation(), which dedupes concurrent calls into a single
  // permission request and caches the result — no full-grid re-render
  // and no repeated location prompt on every refresh.
  renderGrid();
})();
