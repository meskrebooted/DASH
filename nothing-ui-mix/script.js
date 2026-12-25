(function(){
  "use strict";

  /* ===================== CONFIG ===================== */
  // No worker needed - using free public APIs (standalone build: no remote service worker)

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
  const LS_THEME  = 'dash_theme_v1';
  const LS_PICKER_TONE = 'dash_picker_tone_v1';
  const DEFAULT_ACCENT = '#e5231b';
  const DEFAULT_BG_OPACITY = 72;
  const DEFAULT_THEME = 'dark';
  const GEO_MAX_AGE = 20 * 60 * 1000; // 20 min: reuse last fix instead of re-prompting/re-polling GPS

  /* ===================== APPEARANCE (theme, accent color, custom background) ===================== */
  function normalizeHex(hex){
    let h = String(hex || '').trim().toLowerCase();
    if(/^#[0-9a-f]{3}$/.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
    return /^#[0-9a-f]{6}$/.test(h) ? h : DEFAULT_ACCENT;
  }
  function hexToRgb(hex){
    const h = normalizeHex(hex).slice(1);
    const num = parseInt(h, 16);
    return { r:(num >> 16) & 255, g:(num >> 8) & 255, b:num & 255 };
  }
  function accentContrastFor(r, g, b){
    // WCAG relative luminance: keep text and controls readable on any accent card.
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return L > 0.18 ? '#111111' : '#ffffff';
  }
  function applyAccentColor(hex){
    const value = normalizeHex(hex);
    const { r, g, b } = hexToRgb(value);
    const root = document.documentElement.style;
    root.setProperty('--accent', value);
    root.setProperty('--card-accent', value);
    root.setProperty('--accent-contrast', accentContrastFor(r, g, b));
    root.setProperty('--accent-glow', `rgba(${r},${g},${b},0.35)`);
    root.setProperty('--accent-dim', `rgb(${Math.round(r*0.3)},${Math.round(g*0.3)},${Math.round(b*0.3)})`);
    const picker = document.getElementById('accentColorInput');
    if(picker) picker.value = value;
    document.querySelectorAll('#swatches .swatch').forEach(s => {
      s.classList.toggle('active', (s.dataset.color || '').toLowerCase() === value);
    });
  }
  function applyTheme(theme, persist){
    const value = theme === 'light' ? 'light' : 'dark';
    document.body.classList.toggle('light', value === 'light');
    document.body.dataset.theme = value;
    document.querySelectorAll('.seg [data-theme]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === value)));
    if(persist) localStorage.setItem(LS_THEME, value);
    return value;
  }
  function applyCustomBg(url, opacityPct){
    const n = Number(opacityPct);
    const pct = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : DEFAULT_BG_OPACITY;
    document.documentElement.style.setProperty('--bg-overlay', String(pct / 100));
    const body = document.body;
    const clean = String(url || '').trim();
    if(clean){
      body.style.backgroundImage = `url("${clean.replace(/\\/g, '%5C').replace(/"/g, '%22')}")`;
      body.classList.add('has-custom-bg');
    } else {
      body.style.backgroundImage = '';
      body.classList.remove('has-custom-bg');
    }
  }
  // Apply saved appearance immediately so there's no flash of the default theme or accent
  (function initAppearance(){
    applyTheme(localStorage.getItem(LS_THEME) === 'light' ? 'light' : DEFAULT_THEME, false);
    const savedAccent = localStorage.getItem(LS_ACCENT);
    applyAccentColor(savedAccent || DEFAULT_ACCENT);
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
      'search': 'Search the web · try !ai !yt !gh !w',
      'add-widget-btn': '+ Add widget',
      'add-widget': '• ADD WIDGET',
      'close': 'Close',
      'settings': '• SETTINGS',
      'settings-title': 'Settings',
      'edit-layout': 'Edit layout',
      'widget': 'Widget',
      'done': 'Done',
      'theme': 'Theme',
      'theme-desc': 'Pure black or light interface',
      'theme-dark': 'Dark',
      'theme-light': 'Light',
      'local-time': 'Local time',
      'search-city': 'Search city…',
      'go': 'Go',
      'add': 'Add',
      'resize': 'Resize',
      'size-title': 'Widget size',
      'size-note': 'The more widgets you add, the more the others shrink to make room — the board never scrolls.',
      'tone-label': 'Widget color',
      'fit': 'Layout',
      'cols': 'Grid columns',
      'rows': 'Grid rows (full screen)',
      'anim': 'Animations',
      'on': 'On',
      'off': 'Off',
      'fit-desc': 'Fill the screen, or a normal scrolling page',
      'fit-full': 'Full screen',
      'fit-normal': 'Normal',
      'shape-round': 'Rounded',
      'shape-square': 'Square',
      'shape-pill': 'Pill',
      'shape-circle': 'Circle',
      'shape-leaf': 'Leaf',
      'shape-arch': 'Arch',
      'tone-dark': 'Black',
      'tone-color': 'Color',
      'no-space-widget': 'Board full: shrink or remove a widget',
      'no-space-size': 'Not enough space for this size',
      'no-space-layout': 'Not enough space for this arrangement',
      'widget-added-compact': 'Widget added · others shrunk',
      'layout-compacted': 'Space made: other widgets shrunk',
      'size-changed': 'Widget resized',
      'remove': 'Remove',
      'new-quote': 'New quote',
      'ac-bookmarks': 'Bookmarks',
      'ac-bangs': 'Bangs',
      'ac-web': 'Web suggestions',
      'ac-search': 'Search',
      'widget-added': 'Widget added',
      'widget-removed': 'Widget removed',
      'undo': 'Undo',
      'layout-saved': 'Layout saved',
      'layout-reset': 'Layout restored',
      'confirm-reset': 'Reset layout to default?',
      'confirm-clear': 'Clear all notes, todos, events, bookmarks, and city data?',
      'seed-todo-1': 'Try the new DASH',
      'seed-todo-2': 'Explore the widgets',
      'seed-todo-3': 'Backup data',
      'seed-event-1': 'DASH demo',
      'seed-event-2': 'Backup data',
      'no-tasks': 'No tasks yet',
      'notes-placeholder': 'Type a quick note…',
      'todo-placeholder': 'Add task…',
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
      'search': 'Cerca nel web · prova !ai !yt !gh !w',
      'add-widget-btn': '+ Aggiungi widget',
      'add-widget': '• AGGIUNGI WIDGET',
      'close': 'Chiudi',
      'settings': '• IMPOSTAZIONI',
      'settings-title': 'Impostazioni',
      'edit-layout': 'Modifica layout',
      'widget': 'Widget',
      'done': 'Fine',
      'theme': 'Tema',
      'theme-desc': 'Sfondo nero o chiaro per l\'interfaccia',
      'theme-dark': 'Scuro',
      'theme-light': 'Chiaro',
      'local-time': 'Ora locale',
      'search-city': 'Cerca città…',
      'go': 'Vai',
      'add': 'Aggiungi',
      'resize': 'Ridimensiona',
      'size-title': 'Dimensione widget',
      'size-note': 'Più widget aggiungi, più gli altri si riducono per fare spazio — la board non scorre.',
      'tone-label': 'Colore widget',
      'fit': 'Disposizione',
      'cols': 'Colonne griglia',
      'rows': 'Righe griglia (schermo intero)',
      'anim': 'Animazioni',
      'on': 'Attive',
      'off': 'Spente',
      'fit-desc': 'Schermo intero, oppure pagina normale che scorre',
      'fit-full': 'Schermo intero',
      'fit-normal': 'Normale',
      'shape-round': 'Arrotondato',
      'shape-square': 'Squadrato',
      'shape-pill': 'Pillola',
      'shape-circle': 'Cerchio',
      'shape-leaf': 'Foglia',
      'shape-arch': 'Arco',
      'tone-dark': 'Nero',
      'tone-color': 'Colorato',
      'no-space-widget': 'Board piena: riduci o rimuovi un widget',
      'no-space-size': 'Spazio insufficiente per questa dimensione',
      'no-space-layout': 'Spazio insufficiente per questa disposizione',
      'widget-added-compact': 'Widget aggiunto · altri ridotti',
      'layout-compacted': 'Spazio creato: altri widget ridotti',
      'size-changed': 'Widget ridimensionato',
      'remove': 'Rimuovi',
      'new-quote': 'Nuova citazione',
      'ac-bookmarks': 'Segnalibri',
      'ac-bangs': 'Bang',
      'ac-web': 'Suggerimenti web',
      'ac-search': 'Cerca',
      'widget-added': 'Widget aggiunto',
      'widget-removed': 'Widget rimosso',
      'undo': 'Annulla',
      'layout-saved': 'Layout salvato',
      'layout-reset': 'Layout ripristinato',
      'confirm-reset': 'Ripristinare il layout predefinito?',
      'confirm-clear': 'Cancellare note, todo, eventi, segnalibri e città?',
      'seed-todo-1': 'Provare il nuovo DASH',
      'seed-todo-2': 'Esplorare i widget',
      'seed-todo-3': 'Backup dati',
      'seed-event-1': 'Demo DASH',
      'seed-event-2': 'Backup dati',
      'no-tasks': 'Nessuna attività',
      'notes-placeholder': 'Scrivi una nota veloce…',
      'todo-placeholder': 'Aggiungi attività…',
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

  const savedLang = localStorage.getItem(LS_LANG);
  let currentLang = (savedLang === 'it' || savedLang === 'en')
    ? savedLang
    : ((navigator.language || 'en').toLowerCase().startsWith('it') ? 'it' : 'en');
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
    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
      const key = el.getAttribute('data-i18n-aria');
      el.setAttribute('aria-label', t(key));
    });
    const langSel = document.getElementById('langSelect');
    if(langSel) langSel.value = currentLang;
    // keep the theme segment in sync when the language changes
    const theme = document.body.dataset.theme === 'light' ? 'light' : 'dark';
    document.querySelectorAll('.seg [data-theme]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === theme)));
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

  // Board sizes: 3 widths (quarter / half / full) x 4 heights on a 4-column board
  const SIZES = [1,2,3,4].flatMap(r => [1,2,3,4].map(c => c + 'x' + r));
  const SIZE_RE = /^([1-4])x([1-4])$/;
  const pref = (k, list, def) => { const v = localStorage.getItem('dash_' + k); return list.includes(v) ? v : def; };
  let BOARD_COLS = +pref('cols_v1', ['4','6','8'], '4');
  let BASE_ROWS = +pref('rows_v1', ['4','5','6'], '4');
  function sizeUnit(size){
    const m = SIZE_RE.exec(size || '');
    return m ? { cols:+m[1], rows:+m[2] } : { cols:1, rows:1 };
  }
  function spanCols(cols){ return Math.min(cols, BOARD_COLS); }
  function normalizeSize(size){
    if(SIZE_RE.test(size)) return size;
    // legacy sizes from the removed advanced layout
    const [c, r] = String(size || '1x1').split('x').map(Number);
    return (c >= 5 ? 2 : 1) + 'x' + (r >= 3 ? 2 : 1);
  }
  function normalizeTone(w){
    if(w && (w.tone === 'color' || w.tone === 'dark')) return w.tone;
    return w && w.type === 'weather' ? 'color' : 'dark';
  }
  function loadLayout(){
    try{
      const raw = localStorage.getItem(LS_LAYOUT);
      if(raw) return JSON.parse(raw).filter(w => w.type !== 'chatsimple' && w.type !== 'chatbyok').map(w => {
        w.size = normalizeSize(w.size);
        w.tone = normalizeTone(w);
        return w;
      });
    }catch(e){}
    // Nothing Mix default board: a compact 4x4 mosaic on the 4-column grid
    // [calendar 2x2 | weather 2x1]
    // [calendar     | clock 1x2 | bookmarks 1x2]
    // [todo 2x1          | clock   | bookmarks]
    // [habits 2x1        | notes 2x1]
    // Fixed ids keep configs and widget data stable even before the layout is first saved.
    return [
      { id:'w-calendar',  type:'calendar',  size:'2x2', tone:'dark' },
      { id:'w-weather',   type:'weather',   size:'2x1', tone:'color' },
      { id:'w-clock',     type:'clock',     size:'1x2', tone:'dark' },
      { id:'w-bookmarks', type:'bookmarks', size:'1x2', tone:'dark' },
      { id:'w-todo',      type:'todo',      size:'2x1', tone:'dark' },
      { id:'w-habits',    type:'habits',    size:'2x1', tone:'dark' },
      { id:'w-notes',     type:'notes',     size:'2x1', tone:'dark' }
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
    bookmarks: [['GitHub','github.com'],['YouTube','youtube.com'],['AniList','anilist.co'],['Wikipedia','wikipedia.org']].map(([name,u]) => ({ name, url:'https://' + u })),
    crypto: [{id:'bitcoin',sym:'BTC'},{id:'ethereum',sym:'ETH'},{id:'solana',sym:'SOL'}],
    worldclock: [{city:'NYC',tz:'America/New_York'},{city:'LON',tz:'Europe/London'},{city:'TYO',tz:'Asia/Tokyo'},{city:'SYD',tz:'Australia/Sydney'}],
    habits: [{name:'Allenarsi'},{name:'Leggere'},{name:'Bere acqua'}]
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
    closeSizeMenu();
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
  if(!localStorage.getItem('dash_sizes_v2')){
    layout.forEach(w => { w.size = String(w.size).replace(/^3x/, '4x'); });
    saveLayout(); localStorage.setItem('dash_sizes_v2', '1');
  }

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
    anilistrecent:  { icon:'▶', size:'2x1', build: buildAniListRecent },
    anilistnotif:   { icon:'◎', size:'1x2', build: buildAniListNotif },
    anilisttracker: { icon:'✓', size:'2x2', build: buildAniListTracker },
    webpage:    { icon:'⧉', size:'2x2', build: buildWebpage, customizable: true },
    habits:     { icon:'▣', size:'2x1', build: buildHabits, customizable: true }
  };
  function widgetTitle(key){ return (I18N[currentLang]['widget-title'] && I18N[currentLang]['widget-title'][key]) || I18N.en['widget-title'][key] || key.toUpperCase(); }
  function widgetDesc(key){ return (I18N[currentLang]['widget-desc'] && I18N[currentLang]['widget-desc'][key]) || I18N.en['widget-desc'][key] || ''; }

  /* ===================== RENDER GRID ===================== */
  const gridEl = document.getElementById('grid');
  let isEditing = false;
  function widgetTone(w){ return w.tone === 'color' ? 'color' : 'dark'; }
  function widgetClass(w){
    const { cols, rows } = sizeUnit(w.size);
    return (cols === 4 ? 'w-3x' + rows + ' ' : '') + 'widget w-' + w.size + ' type-' + w.type + ' shape-' + (SHAPES.includes(w.shape) ? w.shape : 'round') + (widgetTone(w) === 'color' ? ' tone-color' : '');
  }
  function rebuild(w){
    const host = [...gridEl.children].find(el => el.dataset.id === w.id);
    const old = host?.querySelector(':scope > .widget-body');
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
    el.dataset.type = w.type;
    el.dataset.tone = widgetTone(w);
    el.className = widgetClass(w);
    el.draggable = isEditing;
    el.innerHTML = `
      <button type="button" class="w-remove" title="${escapeHtml(t('remove'))}" aria-label="${escapeHtml(t('remove'))}">✕</button>
      <div class="widget-header">
        <span class="eyebrow"><span class="dot">•</span>${escapeHtml(widgetTitle(w.type))}</span>
        <span class="widget-controls">
          ${def.customizable ? `<button type="button" class="icon-btn" data-act="cust" title="${escapeHtml(t('customize'))}" aria-label="${escapeHtml(t('customize'))}">⚙</button>` : ''}
          <button type="button" class="icon-btn" data-act="size" title="${escapeHtml(t('resize'))}" aria-label="${escapeHtml(t('resize'))}">⤢</button>
          <button type="button" class="icon-btn" data-act="remove" title="${escapeHtml(t('remove'))}" aria-label="${escapeHtml(t('remove'))}">✕</button>
        </span>
      </div>
      <div class="widget-body"></div>
      <button type="button" class="w-grip" title="${escapeHtml(t('resize'))}" aria-label="${escapeHtml(t('resize'))}"></button>`;
    gridEl.appendChild(el);
    def.build(el.querySelector('.widget-body'), w);
    return el;
  }
  // order is set with CSS so moving a widget never reloads its map or iframe
  const SHAPES = ['round','square','pill','circle','leaf','arch'];
  function boardFit(){ return localStorage.getItem('dash_fit_v1') === 'normal' ? 'normal' : 'full'; }
  const SPRING = CSS.supports('animation-timing-function', 'linear(0, 1)')
    ? 'linear(0, .22 8%, .6 18%, .88 30%, 1.02 45%, 1.035 55%, 1.01 72%, 1)' : 'cubic-bezier(.22,1,.36,1)';
  function renderGrid(fresh){
    const cards = () => [...gridEl.querySelectorAll(':scope > .widget')];
    const before = new Map(fresh || document.body.classList.contains('no-anim') ? [] : cards().map(el => [el.dataset.id, el.getBoundingClientRect()]));
    paintGrid(fresh);
    if(!before.size) return;
    cards().forEach(el => {
      const a = before.get(el.dataset.id), b = el.getBoundingClientRect();
      if(!a || !b.width || (a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)) return;
      el.animate([{ transformOrigin:'0 0', transform:`translate(${a.x-b.x}px,${a.y-b.y}px) scale(${a.width/b.width},${a.height/b.height})` }, { transformOrigin:'0 0', transform:'none' }], { duration:520, easing:SPRING });
    });
  }
  function paintGrid(fresh){
    if(fresh) gridEl.innerHTML = '';
    const ids = new Set(layout.map(w => w.id));
    [...gridEl.children].forEach(el => { if(el.dataset.id && !ids.has(el.dataset.id)) el.remove(); });
    layout.forEach((w, i) => {
      if(!DEFS[w.type]) return;
      const el = [...gridEl.children].find(c => c.dataset.id === w.id) || createWidget(w);
      el.className = widgetClass(w);
      el.dataset.tone = widgetTone(w);
      el.style.order = i;
      el.style.setProperty('--w', spanCols(sizeUnit(w.size).cols));
      el.style.setProperty('--h', sizeUnit(w.size).rows);
      el.style.setProperty('--i', i);
      el.draggable = isEditing;
    });
    if(!layout.length) gridEl.innerHTML = `<div class="empty-state grid-empty">${escapeHtml(t('no-widgets'))}</div>`;
    if(isStrictBoard()) gridEl.style.setProperty('--board-rows', String(displayRows(layout)));
    else gridEl.style.removeProperty('--board-rows');
  }
  const widgetOf = node => layout.find(w => w.id === node.closest?.('.widget')?.dataset.id);

  /* ---------- SINGLE-SCREEN BOARD FIT (no page scroll) ---------- */
  // On desktop the board fills the viewport exactly; widgets may only use sizes
  // that fit. On narrow/mobile layouts the board falls back to vertical scroll.
  function isStrictBoard(){ return window.innerWidth > 900 && boardFit() === 'full'; }
  function maxBoardRows(){
    if(!gridEl) return BASE_ROWS + 4;
    const cs = getComputedStyle(gridEl);
    const gap = parseFloat(cs.rowGap) || 0;
    const h = gridEl.clientHeight || Math.max(320, window.innerHeight - 130);
    // Grow the row count as widgets are added, down to ~78px rows, so all
    // cards shrink together instead of pushing the board off screen.
    return Math.max(BASE_ROWS, Math.min(9, Math.floor((h + gap + 0.5) / (78 + gap))));
  }
  // Mirrors CSS sparse auto-placement to predict how many rows a layout needs.
  function requiredRows(items){
    const W = BOARD_COLS, rows = [];
    const occupied = (r0, rs, c0, cs) => {
      for(let r = r0; r < r0 + rs; r++) for(let c = c0; c < c0 + cs; c++) if((rows[r] || 0) & (1 << c)) return true;
      return false;
    };
    const occupy = (r0, rs, c0, cs) => {
      for(let r = r0; r < r0 + rs; r++){ rows[r] = rows[r] || 0; for(let c = c0; c < c0 + cs; c++) rows[r] |= (1 << c); }
    };
    let curR = 0, curC = 0, maxR = 0;
    for(const w of items){
      if(!w || !DEFS[w.type]) continue;
      const unit = sizeUnit(w.size);
      const cols = Math.min(W, spanCols(unit.cols)), rs = unit.rows;
      let r = curR, c = curC, guard = 0;
      while(guard++ < 4000){
        if(c + cols > W){ c = 0; r++; }
        if(!occupied(r, rs, c, cols)){
          occupy(r, rs, c, cols);
          curR = r; curC = c;
          if(r + rs > maxR) maxR = r + rs;
          break;
        }
        c++;
      }
    }
    return maxR;
  }
  function displayRows(items){
    return isStrictBoard() ? Math.max(BASE_ROWS, requiredRows(items)) : BASE_ROWS;
  }
  function downgradeSize(size){
    const { cols, rows } = sizeUnit(size);
    if(rows > 1) return cols + 'x' + (rows - 1);
    if(cols > 1) return (cols - 1) + 'x1';
    return null;
  }
  // Pick the largest card that can still be compacted, skipping protected ids.
  function pickDowngrade(exclude){
    let pick = -1, best = -1;
    layout.forEach((w, i) => {
      if(exclude && exclude.has(w.id)) return;
      const u = sizeUnit(w.size);
      if(u.cols === 1 && u.rows === 1) return;
      const area = spanCols(u.cols) * u.rows;
      if(area > best || (area === best && i > pick)){ best = area; pick = i; }
    });
    return pick;
  }
  function downgradeUntil(predicate, exclude){
    let changed = false, guard = 0;
    while(!predicate() && guard++ < 500){
      const idx = pickDowngrade(exclude);
      if(idx < 0) break;
      layout[idx].size = downgradeSize(layout[idx].size);
      changed = true;
    }
    return changed;
  }
  // Applies a layout mutation (drag reorder) and compacts other cards if the
  // arrangement would otherwise need more rows than the board can show.
  function commitLayout(mutator, opts = {}){
    const strict = isStrictBoard();
    const backup = layout.map(w => ({ ...w }));
    const beforeRows = displayRows(layout);
    mutator(layout);
    if(!strict){
      saveLayout(); renderGrid();
      return { ok:true, compacted:false, rows:BASE_ROWS };
    }
    const protect = opts.protect ? new Set([].concat(opts.protect)) : null;
    let compacted = downgradeUntil(() => requiredRows(layout) <= beforeRows, protect);
    let need = requiredRows(layout);
    const maxR = maxBoardRows();
    if(need > maxR){
      compacted = downgradeUntil(() => requiredRows(layout) <= maxR, null) || compacted;
      need = requiredRows(layout);
    }
    if(need > maxR){
      layout = backup;
      renderGrid();
      return { ok:false, compacted:false, rows:displayRows(layout) };
    }
    saveLayout(); renderGrid();
    return { ok:true, compacted: compacted || requiredRows(layout) > beforeRows, rows:Math.max(BASE_ROWS, need) };
  }
  // Window resize / startup sanity check: compact oversized cards instead of
  // ever dropping widgets or letting the single-screen board scroll.
  function fitLayoutToBoard(){
    if(!isStrictBoard()){ renderGrid(); return false; }
    const maxR = maxBoardRows();
    if(requiredRows(layout) <= maxR){ renderGrid(); return false; }
    const changed = downgradeUntil(() => requiredRows(layout) <= maxR, null);
    if(changed) saveLayout();
    renderGrid();
    return changed;
  }
  function sizeFits(w, size){
    if(!isStrictBoard()) return true;
    // The chosen size is always kept; every other card may shrink to 1x1 first.
    const probe = layout.map(x => x.id === w.id ? { ...x, size } : { ...x, size:'1x1' });
    return requiredRows(probe) <= maxBoardRows();
  }

  function removeWidget(w){
    const at = layout.indexOf(w);
    if(at < 0) return;
    closeSizeMenu();
    layout.splice(at, 1);
    saveLayout(); renderGrid();
    toast(t('widget-removed'), t('undo'), () => {
      if(layout.some(x => x.id === w.id)) return;
      layout.splice(Math.min(at, layout.length), 0, w);
      saveLayout(); renderGrid();
    });
  }
  function applyWidgetSize(w, size){
    if(!w || !DEFS[w.type] || !SIZE_RE.test(size)) return false;
    if(w.size === size) return true;
    if(!isStrictBoard()){
      const target = layout.find(x => x.id === w.id);
      if(target) target.size = size;
      saveLayout(); renderGrid();
      return true;
    }
    const backup = layout.map(x => ({ ...x }));
    const beforeRows = displayRows(layout);
    const target = layout.find(x => x.id === w.id);
    if(!target) return false;
    target.size = size;
    // Keep the requested card at its new size and shrink the other cards.
    // If they are all at 1x1 and the board still needs more rows, let the
    // board grow (up to its row limit) so the whole mosaic shrinks instead
    // of rejecting the resize.
    const maxR = maxBoardRows();
    let compacted = downgradeUntil(() => requiredRows(layout) <= beforeRows, new Set([w.id]));
    let need = requiredRows(layout);
    if(need > maxR){
      compacted = downgradeUntil(() => requiredRows(layout) <= maxR, new Set([w.id])) || compacted;
      need = requiredRows(layout);
    }
    if(need > maxR){
      layout = backup;
      renderGrid();
      toast(t('no-space-size'));
      return false;
    }
    saveLayout(); renderGrid();
    // Growing the row count also makes every card on screen shrink.
    const shrunk = compacted || need > beforeRows;
    if(shrunk) toast(t('layout-compacted'));
    return true;
  }

  /* ---------- SIZE MENU (3 widths × 4 heights = 12 sizes) ---------- */
  let sizeMenuEl = null, sizeMenuFor = null;
  function ensureSizeMenu(){
    if(sizeMenuEl) return sizeMenuEl;
    sizeMenuEl = document.createElement('div');
    sizeMenuEl.id = 'sizeMenu';
    sizeMenuEl.className = 'size-menu';
    sizeMenuEl.setAttribute('role', 'dialog');
    document.body.appendChild(sizeMenuEl);
    sizeMenuEl.addEventListener('click', e => {
      if(e.target.closest('.size-menu-x')){ closeSizeMenu(); return; }
      const sh = e.target.closest('.shape-opt');
      if(sh && sizeMenuFor){
        const w = layout.find(x => x.id === sizeMenuFor);
        if(w){ w.shape = sh.dataset.shape; saveLayout(); renderGrid(); sizeMenuEl.querySelectorAll('.shape-opt').forEach(x => x.classList.toggle('active', x === sh)); }
        return;
      }
      const b = e.target.closest('.size-opt');
      if(!b || !sizeMenuFor) return;
      const w = layout.find(x => x.id === sizeMenuFor);
      if(!w){ closeSizeMenu(); return; }
      if(b.dataset.size === w.size){ closeSizeMenu(); return; }
      if(applyWidgetSize(w, b.dataset.size)) closeSizeMenu();
    });
    return sizeMenuEl;
  }
  function closeSizeMenu(){
    if(!sizeMenuEl) return;
    sizeMenuEl.classList.remove('open');
    sizeMenuFor = null;
  }
  function openSizeMenu(w, anchor){
    if(!w || !DEFS[w.type]) return;
    if(sizeMenuEl?.classList.contains('open') && sizeMenuFor === w.id){ closeSizeMenu(); return; }
    closePicker();
    const el = ensureSizeMenu();
    sizeMenuFor = w.id;
    el.innerHTML = `
      <div class="size-menu-head">
        <span>${escapeHtml(t('size-title'))}</span>
        <button type="button" class="size-menu-x" aria-label="${escapeHtml(t('close'))}">✕</button>
      </div>
      <div class="size-grid">${SIZES.map(size => {
        const { cols, rows } = sizeUnit(size);
        const ok = sizeFits(w, size), active = size === w.size;
        const label = cols + '×' + rows + (ok ? '' : ' — ' + t('no-space-size'));
        return `<button type="button" class="size-opt${active ? ' active' : ''}${ok ? '' : ' unfit'}" data-size="${size}" aria-pressed="${active}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">
          <span class="size-glyph"><i style="--c:${cols};--r:${rows}"></i></span>
          <span class="size-label">${cols}×${rows}</span>
        </button>`;
      }).join('')}</div>
      <div class="shape-row">${SHAPES.map(k => `<button type="button" class="shape-opt${(w.shape||'round') === k ? ' active' : ''}" data-shape="${k}" title="${escapeHtml(t('shape-'+k))}" aria-label="${escapeHtml(t('shape-'+k))}"><i class="shape-${k}"></i></button>`).join('')}</div>
      <div class="size-menu-note">${escapeHtml(t('size-note'))}</div>`;
    el.style.left = '0px'; el.style.top = '0px';
    el.classList.add('open');
    const mw = el.offsetWidth, mh = el.offsetHeight;
    const ar = anchor?.getBoundingClientRect?.();
    let left = ar ? ar.left + ar.width / 2 - mw / 2 : (innerWidth - mw) / 2;
    left = Math.max(12, Math.min(left, innerWidth - mw - 12));
    let top = ar ? ar.bottom + 10 : (innerHeight - mh) / 2;
    if(ar && top + mh > innerHeight - 92) top = ar.top - mh - 10;
    top = Math.max(12, Math.min(top, innerHeight - mh - 12));
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
  }
  document.addEventListener('pointerdown', e => {
    if(!sizeMenuEl?.classList.contains('open')) return;
    if(e.target.closest('#sizeMenu, [data-act="size"], .w-grip')) return;
    closeSizeMenu();
  }, true);

  gridEl.addEventListener('click', e => {
    const w = widgetOf(e.target); if(!w) return;
    if(document.body.classList.contains('editing')){
      if(e.target.closest('.w-remove')){ e.preventDefault(); e.stopPropagation(); removeWidget(w); return; }
      if(e.target.closest('.w-grip')){ e.preventDefault(); e.stopPropagation(); openSizeMenu(w, e.target.closest('.w-grip')); return; }
      return;
    }
    const b = e.target.closest('.widget-header [data-act]'); if(!b) return;
    if(b.dataset.act === 'cust') return openCustomizer(w);
    if(b.dataset.act === 'size') return openSizeMenu(w, b);
    if(b.dataset.act === 'remove'){ removeWidget(w); return; }
  });

  let dragged = null, dragFromControl = false;
  gridEl.addEventListener('pointerdown', e => {
    dragFromControl = !!e.target.closest('.w-remove,.w-grip');
  });
  gridEl.addEventListener('dragstart', e => {
    if(!isEditing || dragFromControl){ e.preventDefault(); return; }
    const card = e.target.closest?.('.widget');
    if(!card){ e.preventDefault(); return; }
    dragged = widgetOf(card);
    if(!dragged){ e.preventDefault(); return; }
    closeSizeMenu();
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragged.id);
    e.dataTransfer.setDragImage(card, 24, 24);
    setTimeout(() => { if(dragged) card.classList.add('dragging'); }, 0);
  });
  gridEl.addEventListener('dragover', e => {
    if(!isEditing || !dragged) return;
    const target = e.target.closest?.('.widget');
    const to = target ? widgetOf(target) : null;
    if(!to || to === dragged){ if(target) target.classList.remove('drag-over'); return; }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    gridEl.querySelectorAll('.widget.drag-over').forEach(el => { if(el !== target) el.classList.remove('drag-over'); });
    target.classList.add('drag-over');
  });
  gridEl.addEventListener('drop', e => {
    if(!isEditing || !dragged) return;
    const to = widgetOf(e.target);
    if(!to || to === dragged) return;
    e.preventDefault();
    const res = commitLayout(() => {
      const fromAt = layout.indexOf(dragged), toAt = layout.indexOf(to);
      if(fromAt < 0 || toAt < 0) return;
      layout.splice(fromAt, 1);
      layout.splice(toAt, 0, dragged);
    }, { protect: dragged.id });
    dragged = null;
    gridEl.querySelectorAll('.dragging,.drag-over').forEach(el => el.classList.remove('dragging', 'drag-over'));
    if(!res.ok) toast(t('no-space-layout'));
    else if(res.compacted) toast(t('layout-compacted'));
  });
  gridEl.addEventListener('dragend', () => {
    dragged = null; dragFromControl = false;
    gridEl.querySelectorAll('.dragging,.drag-over').forEach(el => el.classList.remove('dragging', 'drag-over'));
  });

  function setEditing(on){
    isEditing = !!on;
    document.body.classList.toggle('editing', isEditing);
    closeSizeMenu();
    gridEl.querySelectorAll(':scope > .widget').forEach(el => { el.draggable = isEditing; });
    if(!isEditing){
      dragged = null; dragFromControl = false;
      gridEl.querySelectorAll('.dragging,.drag-over').forEach(el => el.classList.remove('dragging', 'drag-over'));
      closePicker();
    }
  }
  // Keep the board single-screen when the window is resized.
  let boardResizeTimer = null;
  window.addEventListener('resize', () => {
    closeSizeMenu();
    clearTimeout(boardResizeTimer);
    boardResizeTimer = setTimeout(() => { fitLayoutToBoard(); }, 140);
  });

  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function toast(msg, action, fn){
    if(!toastEl) return;
    clearTimeout(toastTimer);
    toastEl.innerHTML = `<span>${escapeHtml(msg)}</span>` + (action ? `<button type="button">${escapeHtml(action)}</button>` : '');
    if(action && typeof fn === 'function'){
      const btn = toastEl.querySelector('button');
      if(btn) btn.addEventListener('click', () => {
        clearTimeout(toastTimer);
        toastEl.classList.remove('show');
        fn();
      });
    }
    toastEl.classList.add('show');
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), action ? 5200 : 2200);
  }

  /* ===================== CLOCK (dot-matrix) ===================== */
  const CLOCK_GLYPHS = {
    '0': ['01110','10001','10001','10001','10001','10001','01110'],
    '1': ['00100','01100','00100','00100','00100','00100','01110'],
    '2': ['01110','10001','00001','00010','00100','01000','11111'],
    '3': ['11110','00001','00001','01110','00001','00001','11110'],
    '4': ['00010','00110','01010','10010','11111','00010','00010'],
    '5': ['11111','10000','10000','11110','00001','00001','11110'],
    '6': ['01110','10000','10000','11110','10001','10001','01110'],
    '7': ['11111','00001','00010','00100','01000','01000','01000'],
    '8': ['01110','10001','10001','01110','10001','10001','01110'],
    '9': ['01110','10001','10001','01111','00001','00001','01110']
  };
  const CLOCK_SVG_NS = 'http://www.w3.org/2000/svg';
  function buildClock(body){
    const kicker = document.createElement('div'); kicker.className = 'clock-kicker';
    const dotClock = document.createElement('div'); dotClock.className = 'dot-clock'; dotClock.setAttribute('role', 'img');
    const foot = document.createElement('div'); foot.className = 'clock-foot';
    const label = document.createElement('span'); label.className = 'clock-label'; label.textContent = t('local-time');
    const seconds = document.createElement('span'); seconds.className = 'clock-seconds'; seconds.textContent = '00';
    foot.append(label, seconds);
    body.append(kicker, dotClock, foot);

    let digitEls = [], clockMode = null, lastMinute = '';
    const pad2 = n => String(n).padStart(2, '0');

    function buildSVG(mode){
      const svg = document.createElementNS(CLOCK_SVG_NS, 'svg');
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('viewBox', mode === 'h' ? '0 0 25 7' : '0 0 11 15');
      const offsets = mode === 'h'
        ? [{ x:0, y:0 }, { x:6, y:0 }, { x:14, y:0 }, { x:20, y:0 }]
        : [{ x:0, y:0 }, { x:6, y:0 }, { x:0, y:8 }, { x:6, y:8 }];
      const els = [];
      offsets.forEach(o => {
        const circles = [];
        for(let r = 0; r < 7; r++){
          for(let c = 0; c < 5; c++){
            const circle = document.createElementNS(CLOCK_SVG_NS, 'circle');
            circle.setAttribute('cx', o.x + c + 0.5);
            circle.setAttribute('cy', o.y + r + 0.5);
            circle.setAttribute('r', '0.44');
            circle.setAttribute('class', 'off');
            svg.appendChild(circle);
            circles.push(circle);
          }
        }
        els.push({ circles, value: null });
      });
      if(mode === 'h'){
        [[12.5, 2], [12.5, 4]].forEach(([x, y]) => {
          const dot = document.createElementNS(CLOCK_SVG_NS, 'circle');
          dot.setAttribute('cx', x);
          dot.setAttribute('cy', y);
          dot.setAttribute('r', '0.48');
          dot.setAttribute('class', 'colon');
          svg.appendChild(dot);
        });
      }
      dotClock.replaceChildren(svg);
      return els;
    }

    function paintDigits(str){
      digitEls.forEach((d, i) => {
        const val = str[i] || '0';
        if(d.value === val) return;
        d.value = val;
        const glyph = CLOCK_GLYPHS[val] || CLOCK_GLYPHS['0'];
        let k = 0;
        for(let r = 0; r < 7; r++){
          for(let c = 0; c < 5; c++){
            const on = glyph[r][c] === '1';
            d.circles[k].classList.toggle('on', on);
            d.circles[k].classList.toggle('off', !on);
            k++;
          }
        }
      });
    }

    function ensureClock(){
      const w = dotClock.clientWidth, h = dotClock.clientHeight;
      if(!w || !h) return;
      const mode = (w / h) > 1.7 ? 'h' : 'v';
      if(mode !== clockMode){
        clockMode = mode;
        digitEls = buildSVG(mode);
        lastMinute = '';
      }
    }

    function tick(){
      if(!body.isConnected) return;
      ensureClock();
      const now = new Date();
      let dateStr;
      try{
        dateStr = now.toLocaleDateString(currentLang === 'it' ? 'it-IT' : 'en-US', { weekday:'long', day:'numeric', month:'long' });
      }catch(e){ dateStr = now.toDateString(); }
      kicker.textContent = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
      label.textContent = t('local-time');
      seconds.textContent = pad2(now.getSeconds());
      const hh = pad2(now.getHours()), mm = pad2(now.getMinutes());
      const minuteStr = hh + mm;
      dotClock.setAttribute('aria-label', `${hh}:${mm}`);
      if(minuteStr !== lastMinute){
        lastMinute = minuteStr;
        if(digitEls.length) paintDigits(minuteStr);
      }
    }

    if(window.ResizeObserver){
      const ro = new ResizeObserver(() => {
        if(!dotClock.isConnected){ ro.disconnect(); return; }
        ensureClock();
      });
      ro.observe(dotClock);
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
    row.innerHTML = `<input type="text" placeholder="${escapeHtml(t('search-city'))}" id="ci-${escapeHtml(w.id)}" aria-label="${escapeHtml(t('search-city'))}"><button type="button" id="cb-${escapeHtml(w.id)}" title="${escapeHtml(t('go'))}">${escapeHtml(t('go'))}</button>`;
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
    function evText(val){ return val ? [].concat(val).filter(Boolean).join(' · ') : ''; }

    function render(){
      const y = view.getFullYear(), m = view.getMonth();
      const today = new Date();
      head.innerHTML = `<button type="button" class="cal-nav" data-dir="-1" aria-label="Previous month">‹</button><span class="cal-title">${escapeHtml(view.toLocaleDateString(currentLang, {month:'long', year:'numeric'}).toUpperCase())}</span><button type="button" class="cal-nav" data-dir="1" aria-label="Next month">›</button>`;
      head.querySelectorAll('.cal-nav').forEach(b=> b.addEventListener('click', ()=>{
        view = new Date(y, m + parseInt(b.dataset.dir, 10), 1);
        render();
      }));

      grid.innerHTML = '';
      (currentLang === 'it' ? ['L','M','M','G','V','S','D'] : ['M','T','W','T','F','S','S']).forEach(d=>{
        const el = document.createElement('div'); el.className='cal-dow'; el.textContent=d; grid.appendChild(el);
      });

      const firstDay = (new Date(y, m, 1).getDay() + 6) % 7;
      const daysInMonth = new Date(y, m+1, 0).getDate();
      const todayStr = today.toDateString();
      const ev = events();

      /* Tiny cards show only the week containing today (or the first week of
         another month) as a single readable strip: weekday row + 7 days. */
      const nowDate = new Date();
      const todayRow = (y === nowDate.getFullYear() && m === nowDate.getMonth())
        ? Math.floor((firstDay + nowDate.getDate() - 1) / 7) : 0;
      const focusFor = idx => Math.floor(idx / 7) === todayRow ? ' cal-focus' : '';

      for(let i=0;i<firstDay;i++){
        const e = document.createElement('div'); e.className='cal-day empty' + focusFor(i); grid.appendChild(e);
      }
      for(let d=1; d<=daysInMonth; d++){
        const dateObj = new Date(y,m,d);
        const key = todayKey(dateObj);
        const labelText = evText(ev[key]);
        const cell = document.createElement('div');
        cell.className = 'cal-day' + focusFor(firstDay + d - 1) + (dateObj.toDateString()===todayStr ? ' today' : '') + (labelText ? ' has-ev' : '');
        cell.setAttribute('role', 'button');
        cell.tabIndex = 0;
        const num = document.createElement('div'); num.className='cal-num'; num.textContent=d;
        cell.appendChild(num);
        if(labelText){
          const label = document.createElement('div'); label.className='cal-ev-label';
          label.textContent = labelText;
          cell.appendChild(label);
          cell.title = labelText;
        }
        cell.setAttribute('aria-label', dateObj.toLocaleDateString(currentLang) + (labelText ? ' — ' + labelText : ''));
        const openEditor = ()=>{
          body.querySelector('.cal-edit')?.remove();
          const box = document.createElement('input');
          box.className = 'cal-edit'; box.value = labelText; box.placeholder = dateObj.toLocaleDateString(currentLang) + ' · Enter ↵';
          box.addEventListener('keydown', e => {
            if(e.key === 'Escape'){ e.stopPropagation(); box.remove(); return; }
            if(e.key !== 'Enter') return;
            const now = events(), text = box.value.trim();
            if(text) now[key] = text; else delete now[key];
            saveEvents(now); box.remove(); render();
          });
          body.appendChild(box); box.focus();
        };
        cell.addEventListener('click', openEditor);
        cell.addEventListener('keydown', e => {
          if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openEditor(); }
        });
        grid.appendChild(cell);
      }
    }
    render();
  }

  /* ===================== QUOTE ===================== */
  function buildQuote(body){
    const text = document.createElement('div'); text.className='quote-text'; text.textContent='Loading…';
    const foot = document.createElement('div'); foot.className='quote-foot';
    const author = document.createElement('div'); author.className='quote-author';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'quote-refresh'; btn.textContent = '↻';
    btn.title = t('new-quote'); btn.setAttribute('aria-label', t('new-quote'));
    foot.append(author, btn);
    body.append(text, foot);

    async function fetchQuote(){
      text.textContent = 'Loading…'; author.textContent='';
      try{
        const r = await fetch('https://api.kanye.rest/');
        if(!r.ok) throw new Error('HTTP ' + r.status);
        const d = await r.json();
        text.textContent = d.quote ? `“${d.quote}”` : '—';
        author.textContent = d.author || 'Kanye West';
      }catch(e){
        text.textContent = 'Could not load a quote right now.';
      }
    }
    btn.addEventListener('click', fetchQuote);
    fetchQuote();
  }

  /* ===================== NOTES ===================== */
  function buildNotes(body, w){
    const cfg = loadCfg('notes', w.id, {});
    const key = LS_NOTES + w.id;
    const area = document.createElement('textarea');
    area.className='notes-area';
    area.placeholder = cfg.placeholder || t('notes-placeholder');
    area.value = localStorage.getItem(key) || '';
    area.addEventListener('input', () => localStorage.setItem(key, area.value));
    body.appendChild(area);
  }

  /* ===================== CRYPTO ===================== */
  function buildCrypto(body, w){
    const list = document.createElement('div'); list.className = 'crypto-list';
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
    const cfg = loadCfg('todo', w.id, {});
    const key = LS_TODO + w.id;
    const todoPh = cfg.placeholder || t('todo-placeholder');
    const inputRow = document.createElement('div'); inputRow.className='todo-input-row';
    inputRow.innerHTML = `<input type="text" placeholder="${escapeHtml(todoPh)}" aria-label="${escapeHtml(todoPh)}"><button type="button" title="${escapeHtml(t('add'))}" aria-label="${escapeHtml(t('add'))}">+</button>`;
    const list = document.createElement('div'); list.className='todo-list';
    body.appendChild(inputRow); body.appendChild(list);

    function load(){
      try{
        const arr = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(arr) ? arr : [];
      }catch(e){ return []; }
    }
    function save(items){ localStorage.setItem(key, JSON.stringify(items)); }

    function render(){
      const items = load();
      if(items.length === 0){
        list.innerHTML = `<div class="empty-state">${escapeHtml(t('no-tasks'))}</div>`;
        return;
      }
      list.innerHTML = items.map((it, i) => `
        <div class="todo-item ${it.done?'done':''}" data-i="${i}">
          <input type="checkbox" ${it.done?'checked':''}>
          <span class="todo-text">${escapeHtml(it.text)}</span>
          <button class="todo-del" title="${escapeHtml(t('remove'))}" aria-label="${escapeHtml(t('remove'))}">✕</button>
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
    const totalFor = m => m === 'work' ? 25 * 60 : 5 * 60;
    const BARS = 16;

    const modeEl = document.createElement('div'); modeEl.className = 'timer-mode work';
    const display = document.createElement('div'); display.className = 'timer-display';
    const progress = document.createElement('div'); progress.className = 'timer-progress';
    for(let i = 0; i < BARS; i++) progress.appendChild(document.createElement('i'));
    const ctrls = document.createElement('div'); ctrls.className = 'timer-controls';
    ctrls.innerHTML = `
      <button type="button" class="primary" data-act="start">Start</button>
      <button type="button" data-act="reset">Reset</button>
      <button type="button" data-act="switch">Switch</button>
    `;
    body.append(modeEl, display, progress, ctrls);

    function fmt(s){
      const m = Math.floor(s/60), r = s%60;
      return String(m).padStart(2,'0') + ':' + String(r).padStart(2,'0');
    }
    function paint(){
      const total = totalFor(mode);
      display.textContent = fmt(remaining);
      modeEl.textContent = mode === 'work' ? '◉ WORK' : '◌ BREAK';
      modeEl.className = 'timer-mode ' + mode;
      progress.className = 'timer-progress' + (mode === 'break' ? ' break' : '');
      const filled = Math.ceil((remaining / total) * BARS);
      progress.querySelectorAll('i').forEach((bar, i) => bar.classList.toggle('on', i < filled));
      const startBtn = ctrls.querySelector('[data-act="start"]');
      startBtn.textContent = running ? 'Pause' : (remaining === total ? 'Start' : 'Resume');
    }
    function tick(){
      if(!body.isConnected){ clearInterval(interval); running = false; return; }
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
        remaining = totalFor(mode);
        paint();
      }
    }
    ctrls.addEventListener('click', e => {
      const btn = e.target.closest('[data-act]');
      const a = btn?.dataset.act;
      if(a === 'start'){
        if(running){ clearInterval(interval); running = false; }
        else { endAt = Date.now() + remaining * 1000; interval = setInterval(tick, 500); running = true; }
        paint();
      } else if(a === 'reset'){
        clearInterval(interval); running = false;
        remaining = totalFor(mode);
        paint();
      } else if(a === 'switch'){
        clearInterval(interval); running = false;
        mode = mode === 'work' ? 'break' : 'work';
        remaining = totalFor(mode);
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
      grid.innerHTML = items.map(it => {
        const name = it.name || '';
        const initial = (name.trim().charAt(0) || '?').toUpperCase();
        const fav = favicon(it.url);
        return `
        <a class="bookmark-item" href="${escapeHtml(it.url)}" target="_blank" rel="noopener" title="${escapeHtml(name)} · ${escapeHtml(it.url)}">
          <span class="bm-icon"><span class="bm-fallback" style="display:block;grid-area:1/1">${escapeHtml(initial)}</span>${fav ? `<img src="${escapeHtml(fav)}" alt="" style="grid-area:1/1" onload="this.previousElementSibling.style.display='none'" onerror="this.style.display='none'">` : ''}</span>
          <span class="bm-name">${escapeHtml(name)}</span>
        </a>`;
      }).join('');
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
    inputRow.innerHTML = `<input type="text" placeholder="GitHub username…" aria-label="GitHub username"><button type="button" title="${escapeHtml(t('go'))}" aria-label="${escapeHtml(t('go'))}">→</button>`;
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
          <span><strong>${d.public_repos}</strong><small>repos</small></span>
          <span><strong>${d.followers}</strong><small>followers</small></span>
          <span><strong>${d.following}</strong><small>following</small></span>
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
    else emptyState.style.display = '';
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
        const rec = (h.id && data[h.id]) || data[h.name] || {};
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
              <span class="habit-name" title="${escapeHtml(h.name)}">${escapeHtml(h.name)}</span>
              <span class="habit-streak">${streak > 0 ? '🔥 ' + streak : ''}</span>
            </div>
            <div class="habit-grid">${cells}</div>
          </div>`;
      }).join('') || `<div class="empty-state">${t('cust-habits-sub')}</div>`;

      wrap.querySelectorAll('.habit-cell').forEach(cell => {
        cell.addEventListener('click', () => {
          const habit = cell.dataset.habit;
          const day = cell.dataset.day;
          let rec = data[habit];
          if(!rec){
            // migrate data saved under the old name-based key
            const def = cfg.find(h => (h.id || h.name) === habit);
            rec = (def && data[def.name]) || {};
          }
          data[habit] = { ...rec, [day]: !rec[day] };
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

  /* ===================== MODALS (widget picker + settings) ===================== */
  const settingsBackdrop = document.getElementById('settingsBackdrop');
  const picker = document.getElementById('picker');
  const pickerList = document.getElementById('pickerList');
  const pickerToneEl = document.getElementById('pickerTone');
  let pickerTone = localStorage.getItem(LS_PICKER_TONE) === 'color' ? 'color' : 'dark';
  function paintPickerTone(){
    pickerToneEl?.querySelectorAll('.tone-opt').forEach(btn => {
      const active = btn.dataset.tone === pickerTone;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  pickerToneEl?.addEventListener('click', e => {
    const btn = e.target.closest('.tone-opt');
    if(!btn) return;
    pickerTone = btn.dataset.tone === 'color' ? 'color' : 'dark';
    try{ localStorage.setItem(LS_PICKER_TONE, pickerTone); }catch(err){}
    paintPickerTone();
  });
  paintPickerTone();

  function openModal(el){ closeSizeMenu(); el?.classList.add('open'); }
  function closeModal(el){ el?.classList.remove('open'); }
  function closeSettings(){ closeModal(settingsBackdrop); }
  function closePicker(){ picker?.classList.remove('open'); }

  function addWidget(type){
    if(!DEFS[type]) return;
    const backup = layout.map(w => ({ ...w }));
    const candidate = { id: uid(), type, size: DEFS[type].size, tone: pickerTone };
    const beforeRows = displayRows(layout);
    layout.push(candidate);
    let compacted = false;
    if(isStrictBoard()){
      // 1) Make room by shrinking the existing cards first, keeping the new
      //    widget at its default size.
      compacted = downgradeUntil(() => requiredRows(layout) <= beforeRows, new Set([candidate.id]));
      // 2) All existing cards are already at 1x1 and we still need more room:
      //    let the board grow a row (up to the limit), which shrinks every
      //    card instead of downgrading the new widget straight away.
      if(requiredRows(layout) > maxBoardRows()){
        // 3) Last resort: compact the new widget too before refusing.
        compacted = downgradeUntil(() => requiredRows(layout) <= maxBoardRows(), null) || compacted;
      }
      if(requiredRows(layout) > maxBoardRows()){
        layout = backup;
        renderGrid();
        toast(t('no-space-widget'));
        return;
      }
    }
    const shrunk = compacted || requiredRows(layout) > beforeRows;
    saveLayout(); renderGrid();
    closePicker();
    toast(shrunk ? t('widget-added-compact') : t('widget-added'));
  }
  function paintPicker(){
    if(!pickerList) return;
    paintPickerTone();
    pickerList.innerHTML = Object.entries(DEFS).map(([key, def]) => `
      <button type="button" class="picker-row" data-type="${key}">
        <span class="picker-glyph">${def.icon}</span>
        <span class="picker-info">
          <span class="picker-name">${escapeHtml(widgetTitle(key))}</span>
          <span class="picker-desc">${escapeHtml(widgetDesc(key))}</span>
        </span>
        <span class="picker-plus">+</span>
      </button>`).join('');
    pickerList.querySelectorAll('.picker-row').forEach(row => {
      row.addEventListener('click', () => addWidget(row.dataset.type));
    });
  }
  function openPicker(){ paintPicker(); closeSettings(); openModal(picker); }
  function togglePicker(){ if(!picker) return; picker.classList.contains('open') ? closePicker() : openPicker(); }

  document.getElementById('addBtn')?.addEventListener('click', e => { e.stopPropagation(); togglePicker(); });
  document.getElementById('widgetBtn')?.addEventListener('click', e => { e.stopPropagation(); togglePicker(); });
  document.getElementById('pickerClose')?.addEventListener('click', closePicker);
  picker?.addEventListener('click', e => e.stopPropagation());
  document.addEventListener('click', e => {
    if(picker?.classList.contains('open') && !e.target.closest('#picker, #addBtn, #widgetBtn')) closePicker();
  });

  // Edit mode (Modifica) dock
  document.getElementById('editBtn')?.addEventListener('click', () => { closePicker(); setEditing(true); });
  document.getElementById('doneBtn')?.addEventListener('click', () => { setEditing(false); saveLayout(); toast(t('layout-saved')); });

  // Esc closes the topmost layer; "/" focuses search when not typing
  window.addEventListener('keydown', e => {
    if(e.key === 'Escape'){
      if(sizeMenuEl?.classList.contains('open')){ closeSizeMenu(); return; }
      if(picker?.classList.contains('open')){ closePicker(); return; }
      if(settingsBackdrop?.classList.contains('open')){ closeSettings(); return; }
      if(custBackdrop?.classList.contains('open')){ closeCustomizer(); return; }
      if(document.body.classList.contains('editing')){ setEditing(false); return; }
    }
    if(e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input,textarea,select,[contenteditable]')){
      e.preventDefault();
      searchInput.focus();
      searchInput.select?.();
      if(searchInput.value.trim()) renderAutocomplete(searchInput.value);
    }
  });

  // Settings
  const settingsBtn = document.getElementById('settingsBtn');
  settingsBtn?.addEventListener('click', () => { closePicker(); openModal(settingsBackdrop); });
  document.getElementById('settingsClose')?.addEventListener('click', closeSettings);
  settingsBackdrop?.addEventListener('click', e => { if(e.target === settingsBackdrop) closeSettings(); });

  // Theme (dark / light)
  document.querySelectorAll('.seg [data-theme]').forEach(btn => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.theme, true));
  });

  // Language selector
  const langSelect = document.getElementById('langSelect');
  if(langSelect){
    langSelect.value = currentLang;
    langSelect.addEventListener('change', () => {
      currentLang = langSelect.value === 'it' ? 'it' : 'en';
      localStorage.setItem(LS_LANG, currentLang);
      applyI18n();
      if(picker?.classList.contains('open')) paintPicker();
      renderGrid(true);
    });
  }

  // Accent color picker
  const accentColorInput = document.getElementById('accentColorInput');
  const resetAccentColorBtn = document.getElementById('resetAccentColor');
  if(accentColorInput){
    accentColorInput.value = normalizeHex(localStorage.getItem(LS_ACCENT) || DEFAULT_ACCENT);
    accentColorInput.addEventListener('input', () => {
      const color = normalizeHex(accentColorInput.value);
      applyAccentColor(color);
      localStorage.setItem(LS_ACCENT, color);
    });
  }
  document.querySelectorAll('#swatches .swatch').forEach(sw => {
    sw.addEventListener('click', () => {
      const color = normalizeHex(sw.dataset.color);
      applyAccentColor(color);
      localStorage.setItem(LS_ACCENT, color);
    });
  });
  if(resetAccentColorBtn){
    resetAccentColorBtn.addEventListener('click', () => {
      localStorage.removeItem(LS_ACCENT);
      applyAccentColor(DEFAULT_ACCENT);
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

  document.getElementById('resetLayout')?.addEventListener('click', () => {
    if(!confirm(t('confirm-reset'))) return;
    localStorage.removeItem(LS_LAYOUT);
    layout = loadLayout();
    saveLayout();
    renderGrid(true);
    fitLayoutToBoard();
    closeSettings();
    toast(t('layout-reset'));
  });

  document.getElementById('clearAll')?.addEventListener('click', () => {
    if(!confirm(t('confirm-clear'))) return;
    Object.keys(localStorage).filter(k => /^dashc?_/.test(k)).forEach(k => localStorage.removeItem(k));
    try{ sessionStorage.setItem(SKIP_SEED_KEY, '1'); }catch(e){}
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
        try{ sessionStorage.setItem(SKIP_SEED_KEY, '1'); }catch(e){}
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
  document.getElementById('searchForm')?.addEventListener('submit', e => e.preventDefault());
  window.addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'Enter' && !['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)) { e.preventDefault(); searchInput?.focus(); searchInput?.select(); if(searchInput?.value?.trim()) renderAutocomplete(searchInput.value); } });
  let acIndex = -1;
  let acItems = [];

  const BANGS = {
    '!ai': q => 'https://chatgpt.com/?q=' + encodeURIComponent(q),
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
      html+=`<div class="ac-section"><div class="ac-section-title">${escapeHtml(t('ac-bookmarks').toUpperCase())}</div>`;
      bm.slice(0,4).forEach(b=>{
        let host='';try{host=new URL(b.url).hostname;}catch(e){}
        html+=`<div class="ac-item"><span class="ac-icon">☆</span><span class="ac-text">${escapeHtml(b.name)}</span><span class="ac-hint">${escapeHtml(host)}</span></div>`;
        items.push({type:'bookmark',url:b.url});
      });
      html+='</div>';
    }
    if(bangMatches.length){
      html+=`<div class="ac-section"><div class="ac-section-title">${escapeHtml(t('ac-bangs').toUpperCase())}</div>`;
      bangMatches.forEach(b=>{
        html+=`<div class="ac-item"><span class="ac-icon">⚡</span><span class="ac-text">${b}</span><span class="ac-hint">${escapeHtml(t('ac-search'))}</span></div>`;
        items.push({type:'bang',bang:b});
      });
      html+='</div>';
    }
    if(suggestions.length){
      html+=`<div class="ac-section"><div class="ac-section-title">${escapeHtml(t('ac-web').toUpperCase())}</div>`;
      suggestions.forEach(q=>{
        html+=`<div class="ac-item"><span class="ac-icon">⌕</span><span class="ac-text">${escapeHtml(q)}</span></div>`;
        items.push({type:'suggestion',query:q});
      });
      html+='</div>';
    }
    if(!html){html=`<div class="ac-empty">${escapeHtml(t('ac-search'))} "${escapeHtml(v)}"</div>`;items=[{type:'web',query:v}];}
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
  document.addEventListener('click',e=>{if(!e.target.closest('.dock-search'))autocomplete.classList.remove('open');});

  searchInput.addEventListener('keydown',e=>{
    const items=autocomplete.querySelectorAll('.ac-item');
    if(e.key==='Escape'){e.stopPropagation();autocomplete.classList.remove('open');searchHint.textContent='';return;}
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
  const SKIP_SEED_KEY = 'dash_nm_skip_seed';
  const SEEDED_KEY = 'nm_dash_seeded_v1'; // non-dash key: survives "Clear data" so demo content never returns
  function seedDemoData(){
    // "Clear data" / import also set a one-shot session flag; mark seeded and skip
    let skip = false;
    try{
      skip = !!sessionStorage.getItem(SKIP_SEED_KEY);
      sessionStorage.removeItem(SKIP_SEED_KEY);
    }catch(e){}
    if(skip){ try{ localStorage.setItem(SEEDED_KEY, '1'); }catch(e){} return; }
    if(localStorage.getItem(SEEDED_KEY)) return;
    try{ localStorage.setItem(SEEDED_KEY, '1'); }catch(e){}
    // Only populate demo content for a brand-new install, never for existing DASH data
    const hasTodoData = Object.keys(localStorage).some(k => k.startsWith(LS_TODO));
    const fresh = !localStorage.getItem(LS_LAYOUT) && localStorage.getItem(LS_EVENTS) === null && !hasTodoData;
    if(!fresh) return;
    if(localStorage.getItem(LS_EVENTS) === null){
      const ev = {};
      const now = new Date();
      const d1 = new Date(now); d1.setDate(now.getDate() + 2);
      const d2 = new Date(now); d2.setDate(now.getDate() + 7);
      ev[todayKey(d1)] = [t('seed-event-1')];
      ev[todayKey(d2)] = [t('seed-event-2')];
      localStorage.setItem(LS_EVENTS, JSON.stringify(ev));
      // already keyed by local date: skip the legacy UTC->local migration
      localStorage.setItem('dash_events_local', '1');
    }
    const todoSeed = [
      { text: t('seed-todo-1'), done: false },
      { text: t('seed-todo-2'), done: false },
      { text: t('seed-todo-3'), done: false }
    ];
    layout.filter(w => w.type === 'todo').forEach(w => {
      if(localStorage.getItem(LS_TODO + w.id) === null) localStorage.setItem(LS_TODO + w.id, JSON.stringify(todoSeed));
    });
  }
  seedDemoData();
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
  fitLayoutToBoard();
  const fitBtns = document.querySelectorAll('[data-fit]');
  function applyFit(){
    document.body.classList.toggle('fit-normal', boardFit() === 'normal');
    fitBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fit === boardFit())));
  }
  fitBtns.forEach(b => b.addEventListener('click', () => {
    localStorage.setItem('dash_fit_v1', b.dataset.fit);
    applyFit(); fitLayoutToBoard();
  }));
  applyFit(); fitLayoutToBoard();
  const PREFS = { cols:['cols_v1','4'], rows:['rows_v1','4'], anim:['anim_v1','on'] };
  function applyPrefs(){
    const val = k => localStorage.getItem('dash_' + PREFS[k][0]) || PREFS[k][1];
    BOARD_COLS = +val('cols'); BASE_ROWS = +val('rows');
    document.body.style.setProperty('--cols', BOARD_COLS);
    document.body.classList.toggle('no-anim', val('anim') === 'off');
    document.querySelectorAll('[data-pref]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === val(b.dataset.pref))));
  }
  document.querySelectorAll('[data-pref]').forEach(b => b.addEventListener('click', () => {
    localStorage.setItem('dash_' + PREFS[b.dataset.pref][0], b.dataset.val);
    applyPrefs(); fitLayoutToBoard();
  }));
  applyPrefs(); fitLayoutToBoard();

  // Ctrl+Enter or "/": dim the page and bring the search to the middle
  const spot = on => document.body.classList.toggle('spot', on);
  window.addEventListener('keydown', e => {
    const typing = e.target.closest?.('input,textarea,select,[contenteditable]');
    if(typing || !((e.ctrlKey || e.metaKey) && e.key === 'Enter' || e.key === '/')) return;
    e.preventDefault();
    if(document.body.classList.contains('editing')) setEditing(false);
    spot(true); searchInput.focus(); searchInput.select();
  }, true);
  searchInput.addEventListener('keydown', e => { if(e.key === 'Escape'){ spot(false); searchInput.blur(); } });
  searchInput.addEventListener('blur', () => setTimeout(() => { if(document.activeElement !== searchInput) spot(false); }, 150));
})();
