// ==========================================
// Spoiler Alert - Web App & Arduino Bridge
// ==========================================

const $ = id => document.getElementById(id);

// Pre-fill user repository details by default
const DEFAULT_CONFIG = {
  owner: 'yogurtbelly',
  repo: 'SpoilerAlert',
  token: ''
};

const savedCfg = JSON.parse(localStorage.getItem('sa_cfg') || '{}');
const cfg = {
  owner: savedCfg.owner || DEFAULT_CONFIG.owner,
  repo: savedCfg.repo || DEFAULT_CONFIG.repo,
  token: savedCfg.token || DEFAULT_CONFIG.token
};

// Multi-Account / Fridge Profile State
const DEFAULT_PROFILE = { id: 'default', name: 'Main Fridge', path: 'items.json' };
let profiles = JSON.parse(localStorage.getItem('sa_profiles') || 'null');
if (!Array.isArray(profiles) || profiles.length === 0) {
  profiles = [DEFAULT_PROFILE];
}
let activeProfileId = localStorage.getItem('sa_active_profile') || 'default';
if (!profiles.some(p => p.id === activeProfileId)) {
  activeProfileId = profiles[0].id;
}

function getActiveProfile() {
  return profiles.find(p => p.id === activeProfileId) || profiles[0];
}

function saveProfilesState() {
  localStorage.setItem('sa_profiles', JSON.stringify(profiles));
  localStorage.setItem('sa_active_profile', activeProfileId);
}

// State
let items = [];
let sha = null;
let currentFilter = 'all';
let currentCategoryFilter = '';
let searchQuery = '';
let selectedPantryQuery = '';
let selectedPantryQueries = [];
let lastRecipes = [];

// Food emoji dictionary for smart auto-detection
const EMOJI_MAP = {
  milk: '🥛', yogurt: '🥛', cheese: '🧀', butter: '🧈', cream: '🥛',
  meat: '🥩', beef: '🥩', steak: '🥩', chicken: '🍗', pork: '🥓', bacon: '🥓',
  fish: '🐟', salmon: '🐟', tuna: '🐟', shrimp: '🍤', egg: '🥚', eggs: '🥚',
  bread: '🍞', toast: '🍞', bagel: '🥯', croissant: '🥐', sandwich: '🥪',
  apple: '🍎', banana: '🍌', berry: '🍓', strawberry: '🍓', orange: '🍊', lemon: '🍋',
  grape: '🍇', watermelon: '🍉', avocado: '🥑', tomato: '🍅', potato: '🥔',
  carrot: '🥕', corn: '🌽', salad: '🥗', lettuce: '🥬', broccoli: '🥦',
  onion: '🧅', garlic: '🧄', soup: '🍲', pasta: '🍝', pizza: '🍕',
  rice: '🍚', cake: '🍰', cookie: '🍪', beer: '🍺', wine: '🍷', juice: '🧃'
};

function getEmojiForName(name) {
  if (!name) return '🥑';
  const clean = name.toLowerCase().trim();
  for (const [key, emoji] of Object.entries(EMOJI_MAP)) {
    if (clean.includes(key)) return emoji;
  }
  return '🍽️';
}

function detectCategory(item) {
  if (item && item.category) return item.category;
  const n = ((item && item.name) || '').toLowerCase();
  if (/milk|yogurt|cheese|butter|cream|margarine/.test(n)) return 'Dairy';
  if (/egg/.test(n)) return 'Eggs';
  if (/sausage|ham|bacon|salami|deli|hotdog|pepperoni/.test(n)) return 'Deli & Processed Meats';
  if (/frozen.*(fish|salmon|shrimp|meat|beef|chicken)|fillet/.test(n)) return 'Frozen Meat & Seafood';
  if (/fish|salmon|tuna|shrimp|crab|squid|seafood|sushi/.test(n)) return 'Seafood';
  if (/meat|beef|steak|chicken|pork|turkey|duck|meatloaf/.test(n)) return 'Meat & Poultry';
  if (/tofu|tempeh|edamame|seitan|lentil|chickpea|bean/.test(n)) return 'Plant Proteins';
  if (/leftover|soup|stew|curry|bento/.test(n)) return 'Leftovers';
  if (/ketchup|mayo|mustard|dressing|relish|salsa|chutney/.test(n)) return 'Condiments & Sauces';
  if (/olive oil|oil|soy sauce|vinegar|teriyaki|oyster sauce/.test(n)) return 'Oils & Sauces';
  if (/coffee|tea bag|cocoa|matcha|powdered drink/.test(n)) return 'Dry Beverages';
  if (/cola|soda|juice|smoothie|drink|wine|beer|water|boba/.test(n)) return 'Beverages';
  if (/frozen.*(berry|pea|corn|veg|fruit|spinach)/.test(n)) return 'Frozen Produce';
  if (/frozen.*(meal|pizza|nugget|dumpling|lasagna)/.test(n)) return 'Frozen Meals';
  if (/frozen.*(bread|waffle|pastry|bagel|croissant)/.test(n)) return 'Frozen Bakery';
  if (/cake|bolu|cookie|ice cream|dessert|brownie|donut|pudding|pie/.test(n)) return 'Desserts';
  if (/walnut|almond|cashew|raisin|date|dried/.test(n)) return 'Dry Produce';
  if (/can|jar|honey|jam|pickle|tuna can|beans/.test(n)) return 'Canned & Jarred';
  if (/rice|pasta|noodle|oat|quinoa|spaghetti|macaroni|tortilla/.test(n)) return 'Grains & Pasta';
  if (/flour|sugar|baking|yeast|vanilla|bread/.test(n)) return 'Baking';
  if (/salt|pepper|spice|rosemary|thyme|basil|oregano|cinnamon|paprika|garlic powder/.test(n)) return 'Spices & Seasonings';
  if (/chip|peanut|nut|snack|cracker|fries|popcorn|pretzel/.test(n)) return 'Snacks';
  return 'Produce';
}

function formatDisplayDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const parts = isoDate.split('-');
  if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`;
  return isoDate;
}

const CATEGORY_GRAPHIC_MAP = {
  'Produce':                { icon: 'icons/produce.png',             bg: '#CFE4D0' },
  'Dairy':                  { icon: 'icons/dairy.png',               bg: '#CAEAFF' },
  'Eggs':                   { icon: 'icons/eggs.png',                bg: '#F6DCBE' },
  'Meat & Poultry':         { icon: 'icons/meat-poultry.png',        bg: '#F7B9B5' },
  'Seafood':                { icon: 'icons/seafood.png',             bg: '#CAEAFF' },
  'Deli & Processed Meats': { icon: 'icons/deli-processed.png',      bg: '#F7B9B5' },
  'Plant Proteins':         { icon: 'icons/plant-proteins.png',      bg: '#CFE4D0' },
  'Leftovers':              { icon: 'icons/leftovers.png',           bg: '#CAEAFF' },
  'Condiments & Sauces':    { icon: 'icons/condiments-sauces.png',   bg: '#F6DCBE' },
  'Beverages':              { icon: 'icons/beverages.png',           bg: '#F7B9B5' },
  'Frozen Meat & Seafood':  { icon: 'icons/frozen-meat-seafood.png', bg: '#CAEAFF' },
  'Frozen Produce':         { icon: 'icons/frozen-produce.png',      bg: '#F7B9B5' },
  'Frozen Meals':           { icon: 'icons/frozen-meals.png',        bg: '#CAEAFF' },
  'Frozen Bakery':          { icon: 'icons/frozen-bakery.png',       bg: '#F6DCBE' },
  'Desserts':               { icon: 'icons/desserts.png',            bg: '#F7B9B5' },
  'Dry Produce':            { icon: 'icons/dry-produce.png',         bg: '#F6DCBE' },
  'Canned & Jarred':        { icon: 'icons/canned-jarred.png',       bg: '#F6DCBE' },
  'Grains & Pasta':         { icon: 'icons/grains-pasta.png',        bg: '#F6DCBE' },
  'Baking':                 { icon: 'icons/baking.png',              bg: '#F6DCBE' },
  'Oils & Sauces':          { icon: 'icons/oils-sauces.png',         bg: '#CFE4D0' },
  'Spices & Seasonings':    { icon: 'icons/spices-seasonings.png',   bg: '#CFE4D0' },
  'Snacks':                 { icon: 'icons/snacks.png',              bg: '#F6DCBE' },
  'Dry Beverages':          { icon: 'icons/dry-beverages.png',       bg: '#CAEAFF' }
};

function getFoodGraphic(name, category) {
  const resolvedCat = (category && CATEGORY_GRAPHIC_MAP[category])
    ? category
    : detectCategory({ name, category });
  const entry = CATEGORY_GRAPHIC_MAP[resolvedCat] || CATEGORY_GRAPHIC_MAP['Produce'];
  return {
    bg: entry.bg,
    svg: `<img class="food-png-icon" src="${entry.icon}" alt="${escapeHtml(resolvedCat)}" loading="lazy">`
  };
}

let selectedAddCategory = 'Produce';
let consumedCount = parseInt(localStorage.getItem('sa_consumed_count') || '0', 10) || 0;
let wastedCount = parseInt(localStorage.getItem('sa_wasted_count') || '0', 10) || 0;

const AVATAR_SVGS = {
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 19.5C5.6 16.2 8.4 14.5 12 14.5C15.6 14.5 18.4 16.2 19 19.5"/></svg>',
  chef: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 14.5C4.6 14.2 3.5 12.6 3.8 10.7C4 9.1 5.4 8 7 8C7.6 5.9 9.6 4.5 12 4.5C14.4 4.5 16.4 5.9 17 8C18.6 8 20 9.1 20.2 10.7C20.5 12.6 19.4 14.2 17.5 14.5V18.5C17.5 19.3 16.8 20 16 20H8C7.2 20 6.5 19.3 6.5 18.5V14.5Z"/><line x1="7" y1="16.5" x2="17" y2="16.5"/></svg>',
  fridge: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="3"/><line x1="6" y1="10" x2="18" y2="10"/><line x1="9" y1="6.5" x2="9" y2="7.8"/><line x1="9" y1="13" x2="9" y2="15.5"/></svg>',
  leaf: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19c2-8 7-13 14-14-1 7-6 12-14 14z"/><line x1="5" y1="19" x2="12" y2="12"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.2C12 20.2 4.5 15.4 4.5 9.6C4.5 7 6.5 5 9 5C10.6 5 11.7 5.8 12 6.8C12.3 5.8 13.4 5 15 5C17.5 5 19.5 7 19.5 9.6C19.5 15.4 12 20.2 12 20.2Z"/></svg>',
  utensils: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v7a2.5 2.5 0 0 0 5 0V3M8.5 3v18M16 3v18M16 3c2.5 1 3 4 3 6.5h-3"/></svg>',
  cup: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h11v6a5.5 5.5 0 0 1-11 0V8z"/><path d="M16 9.5h2a2.5 2.5 0 0 1 0 5h-2"/><line x1="6" y1="20" x2="15" y2="20"/></svg>'
};
const AVATAR_CHOICES = Object.keys(AVATAR_SVGS);
let profileAvatars = {};
try {
  profileAvatars = JSON.parse(localStorage.getItem('sa_profile_avatars') || '{}') || {};
} catch (_) {
  profileAvatars = {};
}

function getProfileAvatar() {
  const saved = profileAvatars[activeProfileId];
  return (saved && AVATAR_SVGS[saved]) ? saved : 'user';
}

function syncAvatarIcons(avatar = getProfileAvatar()) {
  const key = AVATAR_SVGS[avatar] ? avatar : 'user';
  const markup = AVATAR_SVGS[key];
  if ($('profileAvatarEmoji')) $('profileAvatarEmoji').innerHTML = markup;
  if ($('topAvatarEmoji')) $('topAvatarEmoji').innerHTML = markup;
}

function cycleProfileAvatar() {
  const cur = getProfileAvatar();
  const next = AVATAR_CHOICES[(AVATAR_CHOICES.indexOf(cur) + 1) % AVATAR_CHOICES.length];
  profileAvatars[activeProfileId] = next;
  localStorage.setItem('sa_profile_avatars', JSON.stringify(profileAvatars));
  syncAvatarIcons(next);
}

function setAddPreviewIcon(name, category) {
  const preview = $('emojiPreview');
  if (!preview) return;
  const resolvedCat = (category && CATEGORY_GRAPHIC_MAP[category])
    ? category
    : detectCategory({ name, category });
  const entry = CATEGORY_GRAPHIC_MAP[resolvedCat] || CATEGORY_GRAPHIC_MAP['Produce'];
  preview.innerHTML = `<img class="preview-png-icon" src="${entry.icon}" alt="${escapeHtml(resolvedCat)}">`;
}

function toLocalIsoDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoDateToDayNumber(iso) {
  const parts = String(iso || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return Math.round(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86400000);
}

const STREAK_STORAGE_KEY = 'sa_real_streak_dates';
let streakDates = [];
try {
  const savedStreak = JSON.parse(localStorage.getItem(STREAK_STORAGE_KEY) || '[]');
  if (Array.isArray(savedStreak)) {
    streakDates = Array.from(new Set(savedStreak.filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s)))).sort();
  }
} catch (_) {
  streakDates = [];
}

function computeStreakStats(dates, referenceDate = new Date()) {
  const dateSet = new Set((dates || []).filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s)));
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  const todayStr = toLocalIsoDate(today);

  let currentStreak = 0;
  const cursor = new Date(today);
  if (!dateSet.has(todayStr)) cursor.setDate(cursor.getDate() - 1);
  while (dateSet.has(toLocalIsoDate(cursor))) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  const dayNums = Array.from(dateSet).map(isoDateToDayNumber).filter(n => n !== null).sort((a, b) => a - b);
  let longestStreak = 0;
  let run = 0;
  for (let i = 0; i < dayNums.length; i++) {
    run = (i > 0 && dayNums[i] === dayNums[i - 1] + 1) ? run + 1 : 1;
    if (run > longestStreak) longestStreak = run;
  }

  const monthPrefix = todayStr.slice(0, 7);
  let monthCount = 0;
  dateSet.forEach(s => {
    if (s.startsWith(monthPrefix)) monthCount++;
  });

  // Real count of logged days across the trailing 7-day window ending today
  let weekCount = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    if (dateSet.has(toLocalIsoDate(d))) weekCount++;
  }

  // Build 7-day visual strip anchored so current consecutive streak starts cleanly on the left
  const dayNames = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const startOffset = currentStreak > 0 ? ((currentStreak - 1) % 7) : 0;
  const rawWeekDays = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - startOffset + i);
    const iso = toLocalIsoDate(d);
    rawWeekDays.push({
      iso,
      letter: dayNames[d.getDay()],
      logged: dateSet.has(iso),
      isToday: iso === todayStr
    });
  }

  const weekDays = rawWeekDays.map((day, idx) => {
    let runClass = '';
    if (day.logged) {
      const prevLogged = idx > 0 && rawWeekDays[idx - 1].logged;
      const nextLogged = idx < 6 && rawWeekDays[idx + 1].logged;
      if (prevLogged && nextLogged) runClass = 'run-mid';
      else if (!prevLogged && nextLogged) runClass = 'run-start';
      else if (prevLogged && !nextLogged) runClass = 'run-end';
      else runClass = 'run-single';
    }
    return { ...day, runClass };
  });

  return {
    activeToday: dateSet.has(todayStr),
    currentStreak,
    longestStreak,
    monthCount,
    weekCount,
    weekDays
  };
}

function renderStreakSummary() {
  const stats = computeStreakStats(streakDates);
  if ($('streakHeroNum')) $('streakHeroNum').textContent = stats.currentStreak;
  if ($('streakCurrent')) $('streakCurrent').textContent = `${stats.currentStreak} day${stats.currentStreak === 1 ? '' : 's'}`;
  if ($('streakLongest')) $('streakLongest').textContent = `${stats.longestStreak} day${stats.longestStreak === 1 ? '' : 's'}`;
  if ($('streakMonth')) $('streakMonth').textContent = `${stats.monthCount} day${stats.monthCount === 1 ? '' : 's'}`;
  if ($('streakWeek')) $('streakWeek').textContent = `${stats.weekCount}/7`;

  const capEl = $('streakCaption');
  if (capEl) {
    if (stats.currentStreak >= 2) {
      capEl.innerHTML = `You earned a <span class="streak-highlight">Perfect Streak</span> for logging ${stats.currentStreak} days in a row!`;
    } else if (stats.currentStreak === 1) {
      capEl.innerHTML = `You started a <span class="streak-highlight">Fresh Streak</span> today — log again tomorrow!`;
    } else {
      capEl.textContent = 'Add or use an item today to start your streak!';
    }
  }

  const strip = $('streakWeekStrip');
  if (strip) {
    strip.innerHTML = stats.weekDays.map(d => `
      <div class="streak-day-col" title="${escapeHtml(d.iso)}">
        <span class="streak-day-name${d.isToday ? ' today' : ''}">${d.letter}</span>
        <div class="streak-track-cell">
          ${d.logged
            ? `<div class="streak-pill-seg logged ${d.runClass}"></div><span class="streak-check">✓</span>`
            : `<span class="streak-dot-unlogged"></span>`}
        </div>
      </div>
    `).join('');
  }
}

function recordDailyStreakCheckIn() {
  const todayStr = toLocalIsoDate(new Date());
  if (!streakDates.includes(todayStr)) {
    streakDates.push(todayStr);
    streakDates = Array.from(new Set(streakDates)).sort();
    try {
      localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(streakDates));
    } catch (_) {}
  }
  renderStreakSummary();
}

async function syncRealStreakFromGitHub() {
  if (!cfg.owner || !cfg.repo) return;
  try {
    const path = getActiveProfile().path;
    const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/commits?path=${encodeURIComponent(path)}&per_page=100`;
    const reqHeaders = cfg.token ? headers() : { Accept: 'application/vnd.github+json' };
    const r = await fetch(url, { headers: reqHeaders, cache: 'no-store' });
    if (!r.ok) return;
    const commits = await r.json();
    if (!Array.isArray(commits)) return;

    let added = false;
    commits.forEach(c => {
      const ts = c.commit?.author?.date || c.commit?.committer?.date;
      if (!ts) return;
      const d = new Date(ts);
      if (isNaN(d.getTime())) return;
      const iso = toLocalIsoDate(d);
      if (!streakDates.includes(iso)) {
        streakDates.push(iso);
        added = true;
      }
    });
    if (added) {
      streakDates = Array.from(new Set(streakDates)).sort();
      localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(streakDates));
      renderStreakSummary();
    }
  } catch (_) {}
}

function updateImpactStatsUI() {
  if ($('consumedCount')) $('consumedCount').textContent = consumedCount;
  const total = consumedCount + wastedCount;
  const rescuePct = total > 0 ? Math.round((consumedCount / total) * 100) : 100;
  if ($('wasteScorePct')) $('wasteScorePct').textContent = `${rescuePct}%`;
  if ($('foodWeightSaved')) $('foodWeightSaved').textContent = `${(consumedCount * 0.35).toFixed(1)} kg`;
  if ($('recipeMealsCount')) {
    const completedMeals = parseInt(localStorage.getItem('sa_completed_meals') || '0', 10) || 0;
    let favCount = 0;
    try {
      const favs = JSON.parse(localStorage.getItem('sa_fav_recipes') || '[]');
      if (Array.isArray(favs)) favCount = favs.length;
    } catch (_) {}
    $('recipeMealsCount').textContent = Math.max(completedMeals, favCount);
  }
  recordDailyStreakCheckIn();
}

function bumpConsumedCount(delta = 1) {
  consumedCount += delta;
  localStorage.setItem('sa_consumed_count', String(consumedCount));
  updateImpactStatsUI();
}

function bumpWastedCount(delta = 1) {
  wastedCount += delta;
  localStorage.setItem('sa_wasted_count', String(wastedCount));
  updateImpactStatsUI();
}

const NAV_SCREENS = ['homeView', 'recipesView', 'profileView'];

function moveNavIndicatorToIndex(idx, scaleBoost = false) {
  const pill = $('navPill');
  const ind = $('navGlassIndicator');
  if (!pill || !ind) return;
  const slotW = (pill.clientWidth - 18) / 3;
  const x = idx * (slotW + 4);
  ind.style.transform = scaleBoost
    ? `translateX(${x}px) scale(1.1, 1.12)`
    : `translateX(${x}px) scale(1)`;
}

function showScreen(screenId) {
  NAV_SCREENS.forEach(id => {
    const el = $(id);
    if (el) el.classList.toggle('hidden', id !== screenId);
  });
  document.body.classList.remove('screen-home', 'screen-recipes', 'screen-profile', 'recipes-scrolled');
  if (screenId === 'homeView') document.body.classList.add('screen-home');
  else if (screenId === 'recipesView') document.body.classList.add('screen-recipes');
  else if (screenId === 'profileView') document.body.classList.add('screen-profile');
  if (screenId !== 'homeView') {
    if ($('topBar')) $('topBar').classList.remove('search-open');
    if ($('compactFridgeDock')) $('compactFridgeDock').classList.remove('visible');
    if ($('topBarCompactGreet')) $('topBarCompactGreet').style.opacity = '0';
  }

  const activeIdx = Math.max(0, NAV_SCREENS.indexOf(screenId));
  document.querySelectorAll('.nav-btn').forEach((btn, i) => {
    btn.classList.toggle('active', i === activeIdx);
  });
  moveNavIndicatorToIndex(activeIdx, false);

  if (screenId === 'recipesView') {
    renderPantryChips();
    if (items.length > 0 && $('recipeResults')?.children.length === 0) {
      findRecipesWithAllFridge();
    }
  }
  window.LiquidGlassJS?.refresh();
  window.scrollTo(0, 0);
  if (screenId === 'homeView') {
    requestAnimationFrame(() => window._syncFridgeHeaderState?.());
  }
}

function openAddSheet() {
  const sheet = $('addView');
  const backdrop = $('addSheetBackdrop');
  const addFab = $('navAddBtn');
  if (!sheet || !backdrop) return;

  backdrop.classList.remove('hidden');
  void backdrop.offsetWidth;
  backdrop.classList.add('open');
  sheet.style.transform = '';
  sheet.classList.add('open');
  if (addFab) addFab.classList.add('active');

  setTimeout(() => {
    if ($('name')) $('name').focus();
  }, 220);
}

function closeAddSheet() {
  const sheet = $('addView');
  const backdrop = $('addSheetBackdrop');
  const addFab = $('navAddBtn');
  if (!sheet || !backdrop) return;

  sheet.style.transform = '';
  sheet.classList.remove('open');
  backdrop.classList.remove('open');
  if (addFab) addFab.classList.remove('active');
  setTimeout(() => {
    if (!sheet.classList.contains('open')) {
      backdrop.classList.add('hidden');
    }
  }, 300);
}

// GitHub API Endpoints
const api = () => `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${getActiveProfile().path}`;
const headers = () => ({
  Authorization: 'Bearer ' + cfg.token,
  Accept: 'application/vnd.github+json'
});

// Toast notification helper (visual hierarchy + 5s auto-dismiss; critical alerts never auto-dismiss)
const TOAST_ICONS = {
  info: '<svg class="toast-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="12" y1="10" x2="12" y2="16"/><circle cx="12" cy="7.2" r="0.8" fill="currentColor" stroke="none"/></svg>',
  success: '<svg class="toast-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 15.8 9.5"/></svg>',
  warning: '<svg class="toast-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L2.8 19a1.5 1.5 0 0 0 1.3 2.25h15.8A1.5 1.5 0 0 0 21.2 19L12 3z"/><line x1="12" y1="9.5" x2="12" y2="14"/><circle cx="12" cy="17.2" r="0.8" fill="currentColor" stroke="none"/></svg>',
  error: '<svg class="toast-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/></svg>',
  critical: '<svg class="toast-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L2.8 19a1.5 1.5 0 0 0 1.3 2.25h15.8A1.5 1.5 0 0 0 21.2 19L12 3z"/><line x1="12" y1="9.5" x2="12" y2="14"/><circle cx="12" cy="17.2" r="0.8" fill="currentColor" stroke="none"/></svg>'
};

function showToast(text, type = 'info', durationMs = null) {
  const container = $('toastContainer');
  if (!container) return;
  const normalizedType = TOAST_ICONS[type] ? type : 'info';
  const toast = document.createElement('div');
  toast.className = `toast toast-${normalizedType}`;
  toast.setAttribute('role', normalizedType === 'critical' || normalizedType === 'error' ? 'alert' : 'status');
  toast.innerHTML = `${TOAST_ICONS[normalizedType]}<span class="toast-text">${escapeHtml(String(text || ''))}</span>`;

  const dismiss = () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  };

  if (normalizedType === 'critical' || normalizedType === 'error') {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss');
    closeBtn.textContent = '×';
    closeBtn.onclick = dismiss;
    toast.appendChild(closeBtn);
  }

  container.appendChild(toast);

  // Never auto-dismiss critical alerts; keep standard toasts in the 4-8s range
  if (normalizedType !== 'critical') {
    const ms = durationMs != null ? durationMs : (normalizedType === 'error' ? 6500 : 5000);
    setTimeout(dismiss, ms);
  }
}

// Update connection status & active profile labels
function updateConnectionStatus(isOnline, text = '') {
  const dot = $('statusDot');
  const label = $('repoLabel');
  const prof = getActiveProfile();
  if (isOnline) {
    if (dot) {
      dot.className = 'status-dot pfp-status-dot online';
      dot.title = `${prof.name} • ${cfg.repo} (Synced)`;
    }
    if (label) label.textContent = `${prof.name} • ${cfg.repo}`;
  } else {
    if (dot) {
      dot.className = 'status-dot pfp-status-dot error';
      dot.title = text || 'Disconnected';
    }
    if (label) label.textContent = text || 'Disconnected';
  }
  if ($('homeGreetingName')) $('homeGreetingName').textContent = `${prof.name}!`;
  if ($('dockGreetingName')) $('dockGreetingName').textContent = `${prof.name}!`;
  if ($('profileDisplayName')) $('profileDisplayName').textContent = `${prof.name}!`;
  if ($('profileRepoInfo')) $('profileRepoInfo').textContent = `${cfg.owner}/${cfg.repo}`;
  if ($('profilePathInfo')) $('profilePathInfo').textContent = `File: ${prof.path}`;
  syncAvatarIcons(getProfileAvatar());
  updateImpactStatsUI();
}

// Populate Account Selector & Settings Form
function renderAccountSelect() {
  const sel = $('accountSelect');
  if (!sel) return;
  sel.innerHTML = '';
  profiles.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    if (p.id === activeProfileId) opt.selected = true;
    sel.appendChild(opt);
  });

  const delBtn = $('deleteAccountBtn');
  if (delBtn) {
    delBtn.classList.toggle('hidden', activeProfileId === 'default' || profiles.length <= 1);
  }
}

function switchAccount(profileId) {
  if (!profiles.some(p => p.id === profileId)) return;
  activeProfileId = profileId;
  saveProfilesState();
  items = [];
  sha = null;
  selectedPantryQuery = '';
  selectedPantryQueries = [];
  renderAccountSelect();
  render();
  load();
  syncFridgeMetaToGitHub();
  showToast(`Switched to ${getActiveProfile().name}`, 'info');
}

function addAccountProfile() {
  const input = $('newAccountName');
  const rawName = (input?.value || '').trim();
  if (!rawName) return showToast('Enter an account/fridge name', 'error');

  const slug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `user-${Date.now()}`;
  if (profiles.some(p => p.id === slug)) {
    return showToast('An account with that name already exists', 'error');
  }

  profiles.push({
    id: slug,
    name: rawName,
    path: `profiles/${slug}.json`
  });
  input.value = '';
  switchAccount(slug);
}

function deleteCurrentAccountProfile() {
  if (activeProfileId === 'default' || profiles.length <= 1) return;
  const removed = getActiveProfile();
  profiles = profiles.filter(p => p.id !== activeProfileId);
  activeProfileId = profiles[0].id;
  saveProfilesState();
  switchAccount(activeProfileId);
  showToast(`Removed profile "${removed.name}"`, 'info');
}

// Populate Settings Form
function initSettingsUI() {
  $('owner').value = cfg.owner;
  $('repo').value = cfg.repo;
  $('token').value = cfg.token;
  renderAccountSelect();
}

function saveSettings() {
  cfg.owner = $('owner').value.trim();
  cfg.repo = $('repo').value.trim();
  cfg.token = $('token').value.trim();
  localStorage.setItem('sa_cfg', JSON.stringify(cfg));
  showToast('Settings saved successfully', 'success');
  $('settingsSection').classList.add('hidden');
  load();
}

async function testConnection() {
  if (!cfg.token) {
    return showToast('Please enter a GitHub token', 'error');
  }
  showToast('Testing GitHub connection...', 'info');
  try {
    const r = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}`, {
      headers: headers()
    });
    if (r.ok) {
      showToast(`Connected to ${cfg.owner}/${cfg.repo}!`, 'success');
      updateConnectionStatus(true);
    } else {
      showToast(`Connection failed: HTTP ${r.status}`, 'error');
      updateConnectionStatus(false);
    }
  } catch (e) {
    showToast('Network error: ' + e.message, 'error');
  }
}

// Load items from GitHub (always keeps Fridge as the main menu, supports public read-only without token)
async function load() {
  if (!cfg.owner || !cfg.repo) {
    updateConnectionStatus(false, 'Setup required');
    render();
    syncRealStreakFromGitHub();
    return;
  }

  updateConnectionStatus(false, 'Syncing...');
  try {
    const reqHeaders = cfg.token
      ? headers()
      : { Accept: 'application/vnd.github+json' };
    let r = await fetch(api(), { headers: reqHeaders, cache: 'no-store' });

    if (!r.ok && !cfg.token) {
      const rawUrl = `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/main/${getActiveProfile().path}?t=${Date.now()}`;
      const rawRes = await fetch(rawUrl, { cache: 'no-store' });
      if (rawRes.ok) {
        items = await rawRes.json();
        sha = null;
        updateConnectionStatus(true);
        render();
        syncRealStreakFromGitHub();
        checkAndNotifyExpiringItems();
        return;
      }
    }

    if (r.status === 404) {
      items = [];
      sha = null;
      updateConnectionStatus(true);
    } else if (!r.ok) {
      throw new Error(`HTTP ${r.status}`);
    } else {
      const data = await r.json();
      sha = data.sha;
      const bytes = Uint8Array.from(atob(data.content.replace(/\n/g, '')), c => c.charCodeAt(0));
      items = JSON.parse(new TextDecoder().decode(bytes));
      updateConnectionStatus(true);
    }
    render();
    updateArduinoHardwarePreview();
    syncRealStreakFromGitHub();
    checkAndNotifyExpiringItems();
  } catch (e) {
    updateConnectionStatus(false, 'Sync Error: ' + e.message);
    showToast('Failed to load items: ' + e.message, 'error');
  }
}

// Write items.json to GitHub (auto-fetches latest SHA if Arduino updated GitHub)
async function save(message) {
  if (!sha) {
    try {
      const rSha = await fetch(`${api()}?t=${Date.now()}`, { headers: headers(), cache: 'no-store' });
      if (rSha.ok) {
        const dSha = await rSha.json();
        sha = dSha.sha;
      }
    } catch (_) {}
  }

  const text = JSON.stringify(items, null, 2);
  const encodeContent = () => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

  let body = {
    message: message,
    content: encodeContent()
  };
  if (sha) body.sha = sha;

  let r = await fetch(api(), {
    method: 'PUT',
    headers: { ...headers(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  // If Arduino just deleted an item and changed the SHA on GitHub (409), refresh SHA & retry
  if (r.status === 409) {
    const rLatest = await fetch(`${api()}?t=${Date.now()}`, { headers: headers(), cache: 'no-store' });
    if (rLatest.ok) {
      const dLatest = await rLatest.json();
      sha = dLatest.sha;
      body.sha = sha;
      r = await fetch(api(), {
        method: 'PUT',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    }
  }

  if (!r.ok) {
    const errData = await r.json().catch(() => ({}));
    throw new Error(errData.message || `HTTP ${r.status}`);
  }
  const res = await r.json();
  sha = res.content.sha;
  updateArduinoHardwarePreview();
  syncFridgeMetaToGitHub();
}

// Sync active profile name & path to fridge_meta.json so Arduino follows Web App profiles
let lastSyncedMetaKey = '';
async function syncFridgeMetaToGitHub() {
  if (!cfg.owner || !cfg.repo || !cfg.token) return;
  const prof = getActiveProfile();
  const metaKey = `${prof.name}|${prof.path}`;
  if (metaKey === lastSyncedMetaKey) return;

  const metaUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/fridge_meta.json`;
  try {
    let metaSha = null;
    const rGet = await fetch(`${metaUrl}?t=${Date.now()}`, { headers: headers(), cache: 'no-store' });
    if (rGet.ok) {
      const d = await rGet.json();
      metaSha = d.sha;
    }
    const payload = JSON.stringify({ name: prof.name, path: prof.path }, null, 2) + '\n';
    const body = {
      message: `Set active fridge profile: ${prof.name}`,
      content: btoa(String.fromCharCode(...new TextEncoder().encode(payload)))
    };
    if (metaSha) body.sha = metaSha;
    const rPut = await fetch(metaUrl, {
      method: 'PUT',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (rPut.ok) {
      lastSyncedMetaKey = metaKey;
    }
  } catch (_) {}
}

// Background auto-sync so items deleted on the Arduino disappear in the Web App automatically
let isSavingOrLoading = false;
async function silentSync() {
  if (isSavingOrLoading || !cfg.owner || !cfg.repo || !cfg.token) return;
  try {
    const r = await fetch(`${api()}?t=${Date.now()}`, { headers: headers(), cache: 'no-store' });
    if (!r.ok) return;
    const data = await r.json();
    if (data.sha && data.sha !== sha) {
      const prevCount = items.length;
      sha = data.sha;
      const bytes = Uint8Array.from(atob(data.content.replace(/\n/g, '')), c => c.charCodeAt(0));
      items = JSON.parse(new TextDecoder().decode(bytes));
      updateConnectionStatus(true);
      render();
      updateArduinoHardwarePreview();
      checkAndNotifyExpiringItems();
      if (items.length < prevCount) {
        showToast('Item removed from Arduino display!', 'info');
      } else {
        showToast('Inventory synced with Arduino', 'info');
      }
    }
  } catch (_) {
    // Ignore transient background poll errors
  }
}

// Days remaining calculation
function getDaysRemaining(expiryStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(expiryStr + 'T00:00:00');
  return Math.round((expiry - today) / 86400000);
}

// Update simulated Arduino hardware LEDs & state
function updateArduinoHardwarePreview() {
  const ledGreen = $('ledGreen');
  const ledYellow = $('ledYellow');
  const ledRed = $('ledRed');
  const statusText = $('arduinoStatusText');
  const detailText = $('arduinoDetail');

  ledGreen?.classList.remove('active');
  ledYellow?.classList.remove('active');
  ledRed?.classList.remove('active');

  if (items.length === 0) {
    ledGreen?.classList.add('active');
    if (statusText) statusText.textContent = '🟢 Safe: Inventory is empty';
    if (detailText) detailText.textContent = 'Wi-Fi: HyoBiznet • Polling every 60s';
    return;
  }

  let expiredCount = 0;
  let warnCount = 0;
  let safeCount = 0;

  items.forEach(item => {
    const days = getDaysRemaining(item.expiry);
    if (days <= 1) expiredCount++;
    else if (days <= 3) warnCount++;
    else safeCount++;
  });

  if (expiredCount > 0) {
    ledRed?.classList.add('active');
    if (statusText) statusText.textContent = `🔴 RED ALERT: ${expiredCount} item(s) urgent/spoiled!`;
    if (detailText) detailText.textContent = `Buzzer active • ${warnCount} warning • ${safeCount} fresh`;
  } else if (warnCount > 0) {
    ledYellow?.classList.add('active');
    if (statusText) statusText.textContent = `🟡 WARNING: ${warnCount} item(s) expiring in 2-3 days`;
    if (detailText) detailText.textContent = `Yellow LED lit • ${safeCount} fresh`;
  } else {
    ledGreen?.classList.add('active');
    if (statusText) statusText.textContent = `🟢 ALL CLEAR: All ${safeCount} item(s) fresh`;
    if (detailText) detailText.textContent = 'Green LED lit • Arduino safe status';
  }
}

// Preset shelf life chip handler
function initPresets() {
  const chips = document.querySelectorAll('.chip');
  chips.forEach(chip => {
    chip.onclick = () => {
      chips.forEach(c => c.classList.remove('active-cat'));
      chip.classList.add('active-cat');
      selectedAddCategory = chip.dataset.cat || 'Produce';

      const days = parseInt(chip.dataset.days, 10);
      const d = new Date();
      d.setDate(d.getDate() + days);
      $('date').value = d.toLocaleDateString('en-CA');

      setAddPreviewIcon($('name').value, selectedAddCategory);
    };
  });
}

// Add Item
async function addItem() {
  const nameInput = $('name');
  const dateInput = $('date');
  const qtyInput  = $('quantity');
  const addBtn    = $('addBtn');

  const name = nameInput.value.trim();
  const date = dateInput.value;
  const qty  = Math.max(1, parseInt(qtyInput?.value || '1', 10) || 1);

  if (!name) {
    showToast('Please enter an item name', 'error');
    nameInput.focus();
    return;
  }
  if (!date) {
    showToast('Please pick an expiration date', 'error');
    dateInput.focus();
    return;
  }

  addBtn.disabled = true;
  addBtn.textContent = 'SAVING...';

  const newItem = { name: name.slice(0, 20), expiry: date };
  if (qty > 1) newItem.qty = qty;
  if (selectedAddCategory) newItem.category = selectedAddCategory;

  items.push(newItem);
  items.sort((a, b) => a.expiry.localeCompare(b.expiry));

  try {
    await save(`Add item: ${name}`);
    nameInput.value = '';
    dateInput.value = '';
    if (qtyInput) qtyInput.value = '1';
    setAddPreviewIcon('', selectedAddCategory);
    render();
    recordDailyStreakCheckIn();
    showToast(`Added ${name}! Arduino will update.`, 'success');
    closeAddSheet();
    showScreen('homeView');
  } catch (e) {
    showToast('Save failed: ' + e.message, 'error');
    load();
  } finally {
    addBtn.disabled = false;
    addBtn.textContent = 'ADD TO MY FRIDGE';
  }
}

// Remove single item
async function removeItem(index) {
  const [removed] = items.splice(index, 1);
  if (removed && getDaysRemaining(removed.expiry) < 0) {
    bumpWastedCount(1);
  } else {
    bumpConsumedCount(1);
  }
  render();
  updateArduinoHardwarePreview();

  try {
    await save(`Remove item: ${removed.name}`);
    showToast(`Removed ${removed.name}`, 'info');
  } catch (e) {
    showToast('Failed to delete on GitHub: ' + e.message, 'error');
    load();
  }
}

// Clear all expired items at once
async function clearExpired() {
  const initialLen = items.length;
  items = items.filter(item => getDaysRemaining(item.expiry) > 0);
  const removedCount = initialLen - items.length;

  if (removedCount === 0) return;

  bumpWastedCount(removedCount);
  render();
  updateArduinoHardwarePreview();
  try {
    await save(`Cleaned up ${removedCount} expired items`);
    showToast(`Removed ${removedCount} expired items`, 'success');
  } catch (e) {
    showToast('Failed to update GitHub: ' + e.message, 'error');
    load();
  }
}

// Update the "How is My Fridge Doing?" summary card
function updateSummaryCard() {
  let cFresh = 0, cWarn = 0, cDanger = 0, cExpired = 0;
  items.forEach(item => {
    const d = getDaysRemaining(item.expiry);
    if (d < 0) cExpired++;
    else if (d <= 1) cDanger++;
    else if (d <= 3) cWarn++;
    else cFresh++;
  });

  if ($('countFresh'))   $('countFresh').textContent = cFresh;
  if ($('countWarn'))    $('countWarn').textContent = cWarn;
  if ($('countDanger'))  $('countDanger').textContent = cDanger;
  if ($('countExpired')) $('countExpired').textContent = cExpired;

  const tot = Math.max(1, items.length);
  const setSeg = (id, count) => {
    const el = $(id);
    if (!el) return;
    el.style.display = count > 0 ? 'block' : 'none';
    el.style.width = `${(count / tot) * 100}%`;
  };
  if ($('dockTotalCount')) $('dockTotalCount').textContent = items.length;
  setSeg('segFresh', cFresh);
  setSeg('segWarn', cWarn);
  setSeg('segDanger', cDanger);
  setSeg('segExpired', cExpired);
  setSeg('dockSegFresh', cFresh);
  setSeg('dockSegWarn', cWarn);
  setSeg('dockSegDanger', cDanger);
  setSeg('dockSegExpired', cExpired);
}

// Render the inventory list
function render() {
  const list = $('list');
  const emptyState = $('emptyState');
  const totalCountBadge = $('totalCount');
  const clearExpiredBtn = $('clearExpiredBtn');

  list.innerHTML = '';
  totalCountBadge.textContent = items.length;
  updateSummaryCard();
  renderHomeCategoryFilters();
  renderPantryChips();

  const expiredItems = items.filter(i => getDaysRemaining(i.expiry) < 0);
  if (expiredItems.length > 0) {
    clearExpiredBtn.classList.remove('hidden');
    clearExpiredBtn.textContent = `Clear ${expiredItems.length} Expired`;
  } else {
    clearExpiredBtn.classList.add('hidden');
  }

  // Filter & Search
  let visibleItems = items.map((item, originalIndex) => ({ ...item, originalIndex }));

  if (searchQuery) {
    visibleItems = visibleItems.filter(i => i.name.toLowerCase().includes(searchQuery.toLowerCase()));
  }

  if (currentCategoryFilter) {
    visibleItems = visibleItems.filter(i => detectCategory(i) === currentCategoryFilter);
  }

  if (currentFilter === 'expired') {
    visibleItems = visibleItems.filter(i => getDaysRemaining(i.expiry) < 0);
  } else if (currentFilter === 'danger' || currentFilter === 'urgent') {
    visibleItems = visibleItems.filter(i => {
      const d = getDaysRemaining(i.expiry);
      return d >= 0 && d <= 1;
    });
  } else if (currentFilter === 'warn') {
    visibleItems = visibleItems.filter(i => {
      const d = getDaysRemaining(i.expiry);
      return d > 1 && d <= 3;
    });
  } else if (currentFilter === 'safe') {
    visibleItems = visibleItems.filter(i => getDaysRemaining(i.expiry) > 3);
  }

  if ($('visibleItemsCount')) {
    $('visibleItemsCount').textContent = `${visibleItems.length} item${visibleItems.length === 1 ? '' : 's'}`;
  }

  if (visibleItems.length === 0) {
    emptyState.classList.remove('hidden');
  } else {
    emptyState.classList.add('hidden');
  }

  visibleItems.forEach(item => {
    const days = getDaysRemaining(item.expiry);
    const li = document.createElement('li');

    let pillClass = 'pill-safe';
    let ringPct   = Math.min(72, Math.max(25, Math.round(75 - Math.min(days, 14) * 3.2)));
    let badgeText = 'FRESH';

    if (days < 0) {
      pillClass = 'pill-expired';
      ringPct   = 100;
      badgeText = 'EXPIRED';
    } else if (days <= 1) {
      pillClass = 'pill-urgent';
      ringPct   = 82;
      badgeText = 'DANGER';
    } else if (days <= 3) {
      pillClass = 'pill-warn';
      ringPct   = 62;
      badgeText = 'ALERT';
    }

    li.className = 'wire-swipe-item';

    const catName = detectCategory(item);
    const graphic = getFoodGraphic(item.name, catName);
    const displayDate = formatDisplayDate(item.expiry);
    const qtyTag = (item.qty && item.qty > 1) ? ` <span style="color:#8c9196;font-weight:600;">×${item.qty}</span>` : '';

    li.innerHTML = `
      <button type="button" class="swipe-delete-action" title="Delete ${escapeHtml(item.name)}" aria-label="Delete ${escapeHtml(item.name)}">
        <svg viewBox="0 0 24 24">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
          <path d="M10 11v6"></path>
          <path d="M14 11v6"></path>
          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
        </svg>
      </button>
      <div class="wire-item-row">
        <div class="wire-item-left">
          <div class="ring-avatar" style="--ring-pct:${ringPct}%">
            <div class="ring-inner">
              <div class="ring-icon-bg" style="--icon-bg:${graphic.bg}">${graphic.svg}</div>
            </div>
          </div>
          <div class="wire-item-info">
            <span class="wire-item-name">${escapeHtml(item.name)}${qtyTag}</span>
            <span class="wire-item-date">${escapeHtml(displayDate)}</span>
            <div class="wire-item-meta">
              <span class="cat-mini-pill">${escapeHtml(catName)}</span>
            </div>
          </div>
        </div>
        <div class="wire-item-right">
          <span class="days-pill ${pillClass}" title="${days < 0 ? `Expired ${Math.abs(days)}d ago` : `${days}d left`}">${badgeText}</span>
        </div>
      </div>
    `;

    const rowCard = li.querySelector('.wire-item-row');
    const delAction = li.querySelector('.swipe-delete-action');
    attachSwipeDeleteHandlers(rowCard, delAction, () => removeItem(item.originalIndex));
    list.appendChild(li);
  });
}

let openSwipeRow = null;
function attachSwipeDeleteHandlers(rowCard, delAction, onDelete) {
  const MAX_SWIPE = 84;
  let startX = 0;
  let startY = 0;
  let baseOffset = 0;
  let currentOffset = 0;
  let isPointerDown = false;
  let isHorizontalSwipe = false;

  const setOffset = (x) => {
    currentOffset = Math.max(-MAX_SWIPE, Math.min(0, x));
    rowCard.style.transform = `translateX(${currentOffset}px)`;
    rowCard.parentElement?.classList.toggle('swipe-active', currentOffset < -1);
  };

  const closeRow = () => {
    rowCard.classList.remove('dragging');
    setOffset(0);
    if (openSwipeRow === rowCard) openSwipeRow = null;
  };

  const openRow = () => {
    if (openSwipeRow && openSwipeRow !== rowCard && openSwipeRow._closeSwipe) {
      openSwipeRow._closeSwipe();
    }
    rowCard.classList.remove('dragging');
    setOffset(-MAX_SWIPE);
    openSwipeRow = rowCard;
  };

  rowCard._closeSwipe = closeRow;

  rowCard.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    isPointerDown = true;
    isHorizontalSwipe = false;
    startX = e.clientX;
    startY = e.clientY;
    baseOffset = (openSwipeRow === rowCard) ? -MAX_SWIPE : 0;
    rowCard.classList.add('dragging');
    if (rowCard.setPointerCapture) {
      try { rowCard.setPointerCapture(e.pointerId); } catch (_) {}
    }
  });

  rowCard.addEventListener('pointermove', e => {
    if (!isPointerDown) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!isHorizontalSwipe) {
      if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
        isHorizontalSwipe = true;
      } else if (Math.abs(dy) > 10) {
        isPointerDown = false;
        rowCard.classList.remove('dragging');
        return;
      }
    }
    if (isHorizontalSwipe) {
      setOffset(baseOffset + dx);
    }
  });

  const finishSwipe = () => {
    if (!isPointerDown) return;
    isPointerDown = false;
    if (!isHorizontalSwipe && baseOffset < 0) {
      // Tapping an already-open card closes it
      closeRow();
      return;
    }
    if (currentOffset <= -38) {
      openRow();
    } else {
      closeRow();
    }
  };

  rowCard.addEventListener('pointerup', finishSwipe);
  rowCard.addEventListener('pointercancel', finishSwipe);

  delAction.onclick = e => {
    e.stopPropagation();
    onDelete();
  };
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Live emoji detection on name input
$('name').addEventListener('input', e => {
  const val = e.target.value;
  setAddPreviewIcon(val, detectCategory({ name: val }));
  const preview = $('emojiPreview');
  preview.classList.remove('bounce');
  void preview.offsetWidth; // Trigger reflow for animation
  preview.classList.add('bounce');
});

// ==========================================
// SuperCook Recipe Finder (TheMealDB + Cache + Salt & Pepper)
// ==========================================
const MEALDB_API = 'https://www.themealdb.com/api/json/v1/1';
const FORKIFY_API = 'https://forkify-api.jonas.io/api/v2/recipes';
const recipeDetailCache = new Map();

// Restore cached recipes from localStorage so repeated lookups are instant & zero-network
try {
  const savedCache = JSON.parse(localStorage.getItem('sa_recipe_cache') || '{}');
  Object.entries(savedCache).forEach(([k, v]) => recipeDetailCache.set(k, v));
} catch (_) {}

function persistRecipeCache() {
  try {
    const entries = Array.from(recipeDetailCache.entries()).slice(-60);
    localStorage.setItem('sa_recipe_cache', JSON.stringify(Object.fromEntries(entries)));
  } catch (_) {}
}

function normalizeImageUrl(url) {
  if (!url) return '';
  return url.replace('http://forkify-api.herokuapp.com', 'https://forkify-api.herokuapp.com');
}

function normalizeMealDbRecipe(meal) {
  if (!meal || !meal.idMeal) return null;
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const ing = (meal[`strIngredient${i}`] || '').trim();
    const meas = (meal[`strMeasure${i}`] || '').trim();
    if (ing) {
      ingredients.push({ quantity: meas, unit: '', description: ing });
    }
  }
  const id = `mdb_${meal.idMeal}`;
  const rec = {
    id,
    title: meal.strMeal,
    publisher: meal.strArea ? `${meal.strArea} • ${meal.strCategory || 'Recipe'}` : (meal.strCategory || 'TheMealDB'),
    image_url: meal.strMealThumb,
    cooking_time: Math.max(15, Math.min(60, ingredients.length * 3)),
    servings: 4,
    source_url: meal.strSource || meal.strYoutube || `https://www.themealdb.com/meal/${meal.idMeal}`,
    instructions: (meal.strInstructions || '').trim(),
    ingredients
  };
  recipeDetailCache.set(id, rec);
  return rec;
}

const ING_STOP_WORDS = new Set([
  'g', 'kg', 'mg', 'ml', 'l', 'oz', 'lb', 'lbs', 'cup', 'cups', 'tbsp', 'tablespoon', 'tablespoons',
  'tsp', 'teaspoon', 'teaspoons', 'pack', 'packs', 'packet', 'packets', 'box', 'boxes', 'can', 'cans',
  'tin', 'tins', 'bottle', 'bottles', 'bag', 'bags', 'piece', 'pieces', 'pcs', 'pc', 'slice', 'slices',
  'clove', 'cloves', 'pinch', 'dash', 'bunch', 'bunches', 'head', 'heads', 'stalk', 'stalks', 'sprig',
  'sprigs', 'handful', 'large', 'medium', 'small', 'fresh', 'organic', 'raw', 'whole', 'free', 'range',
  'extra', 'virgin', 'chopped', 'diced', 'minced', 'sliced', 'grated', 'crushed', 'beaten', 'melted',
  'softened', 'peeled', 'finely', 'roughly', 'thinly', 'thickly', 'optional', 'to', 'taste', 'of',
  'and', 'or', 'in', 'for', 'with'
]);

function singularizeWord(word) {
  const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (/(lea|loa|hal|cal)ves$/.test(w)) return w.replace(/ves$/, 'f');
  if (w.length > 4 && w.endsWith('oes')) return w.slice(0, -2);
  if (w.length > 4 && /(ches|shes|xes|zes|sses)$/.test(w)) return w.slice(0, -2);
  if (w === 'peas') return 'pea';
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

function getIngredientTokens(text) {
  const rawWords = String(text || '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (rawWords.length === 0) return [];
  const filtered = rawWords
    .filter(w => !ING_STOP_WORDS.has(w))
    .map(singularizeWord)
    .filter(w => !ING_STOP_WORDS.has(w) && w.length >= 2);
  if (filtered.length > 0) return filtered;
  return rawWords.map(singularizeWord).filter(w => w.length >= 2);
}

function normalizeIngredientKey(text) {
  return getIngredientTokens(text).join(' ');
}

function getSearchVariantsForQuery(rawQuery) {
  const words = String(rawQuery || '')
    .toLowerCase()
    .replace(/[^a-z\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w && !ING_STOP_WORDS.has(w));
  const cleaned = words.length > 0
    ? words.join(' ')
    : String(rawQuery || '').toLowerCase().replace(/[^a-z\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const singular = getIngredientTokens(rawQuery).join(' ');
  const variants = [];
  const add = v => {
    const val = (v || '').trim();
    if (val && !variants.includes(val)) variants.push(val);
  };

  add(cleaned);
  add(singular);
  if (singular && !singular.includes(' ') && !cleaned.endsWith('s')) {
    add(`${singular}s`);
  }
  return variants;
}

const STAPLE_CUSTOM_SVGS = {
  salt: `<svg class="staple-icon" viewBox="0 0 28 28" aria-hidden="true">
    <ellipse cx="14" cy="7.5" rx="4.5" ry="2" fill="#94A3B8"/>
    <path d="M9.5 7.5h9v3c0 1.1-2 1.8-4.5 1.8s-4.5-.7-4.5-1.8v-3z" fill="#CBD5E1"/>
    <path d="M8.5 11.5h11l1.2 10.5c.2 1.5-2.8 2.8-6.7 2.8s-6.9-1.3-6.7-2.8l1.2-10.5z" fill="#E2E8F0"/>
    <path d="M9.4 15.5h9.2l.8 6.4c.1 1-2.2 1.9-5.4 1.9s-5.5-.9-5.4-1.9l.8-6.4z" fill="#FFFFFF"/>
    <circle cx="12.5" cy="7.2" r="0.6" fill="#475569"/><circle cx="14" cy="7.5" r="0.6" fill="#475569"/><circle cx="15.5" cy="7.2" r="0.6" fill="#475569"/>
  </svg>`,
  pepper: `<svg class="staple-icon" viewBox="0 0 28 28" aria-hidden="true">
    <ellipse cx="14" cy="7" rx="4.2" ry="2" fill="#475569"/>
    <path d="M9.8 7h8.4v2.8c0 1-1.9 1.6-4.2 1.6s-4.2-.6-4.2-1.6V7z" fill="#64748B"/>
    <path d="M9 11h10l1 10.8c.2 1.5-2.6 2.7-6 2.7s-6.2-1.2-6-2.7L9 11z" fill="#334155"/>
    <circle cx="12" cy="16" r="1.2" fill="#1E293B"/><circle cx="15.8" cy="17.5" r="1.2" fill="#1E293B"/><circle cx="13.5" cy="20.5" r="1.2" fill="#1E293B"/>
  </svg>`,
  water: `<svg class="staple-icon" viewBox="0 0 28 28" aria-hidden="true">
    <path d="M14 4C14 4 6.5 13 6.5 17.8C6.5 21.8 9.9 24.8 14 24.8C18.1 24.8 21.5 21.8 21.5 17.8C21.5 13 14 4 14 4Z" fill="#7EBCE6"/>
    <path d="M11 16.5c-.6 1.8.2 3.8 1.8 4.6" stroke="#CAEAFF" stroke-width="2" stroke-linecap="round" fill="none"/>
  </svg>`,
  garlic: `<svg class="staple-icon" viewBox="0 0 28 28" aria-hidden="true">
    <path d="M14 5c1 2.2 1.2 4 2.8 5.2 2.8 2 4.7 4.4 4.7 7.6 0 3.7-3.3 6.2-7.5 6.2s-7.5-2.5-7.5-6.2c0-3.2 1.9-5.6 4.7-7.6C12.8 9 13 7.2 14 5z" fill="#F5E6D3"/>
    <path d="M14 8c-2 2.5-3.2 5.8-3 10.2.1 2.4 1.3 4.4 3 5.4 1.7-1 2.9-3 3-5.4.2-4.4-1-7.7-3-10.2z" fill="#FFF7ED"/>
    <path d="M14 7v16" stroke="#DEC5AE" stroke-width="1" stroke-linecap="round"/>
  </svg>`,
  butter: `<svg class="staple-icon" viewBox="0 0 28 28" aria-hidden="true">
    <polygon points="4,17 17,11 24,15 11,21" fill="#FDE68A"/>
    <polygon points="4,17 11,21 11,24.5 4,20.5" fill="#F59E0B"/>
    <polygon points="11,21 24,15 24,18.5 11,24.5" fill="#FBBF24"/>
  </svg>`,
  sugar: `<svg class="staple-icon" viewBox="0 0 28 28" aria-hidden="true">
    <polygon points="8,13 14,10 20,13 14,16" fill="#FFFFFF"/>
    <polygon points="8,13 14,16 14,22 8,19" fill="#E2E8F0"/>
    <polygon points="14,16 20,13 20,19 14,22" fill="#CBD5E1"/>
    <polygon points="14,7.5 18.5,5.5 23,7.5 18.5,9.5" fill="#FFFFFF"/>
    <polygon points="14,7.5 18.5,9.5 18.5,13.5 14,11.5" fill="#E2E8F0"/>
    <polygon points="18.5,9.5 23,7.5 23,11.5 18.5,13.5" fill="#CBD5E1"/>
  </svg>`,
  quick_30: `<svg class="staple-icon" viewBox="0 0 28 28" aria-hidden="true">
    <rect x="11" y="3.5" width="6" height="2.4" rx="1.2" fill="#36739C"/>
    <circle cx="14" cy="15.5" r="8.5" fill="#CAEAFF" stroke="#36739C" stroke-width="2"/>
    <path d="M14 15.5V10.5M14 15.5l3.8 2.2" stroke="#F9A03F" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`
};

const PANTRY_STAPLES_LIST = [
  { id: 'salt', label: 'Salt', svg: STAPLE_CUSTOM_SVGS.salt, match: /\bsalt\b/ },
  {
    id: 'pepper',
    label: 'Pepper',
    svg: STAPLE_CUSTOM_SVGS.pepper,
    match: desc => /\bpepper\b/.test(desc) && !/\b(bell|red|green|yellow|orange|chili|chile|jalapeno|poblano|habanero|serrano|banana)\s+pepper/.test(desc)
  },
  { id: 'water', label: 'Water', svg: STAPLE_CUSTOM_SVGS.water, match: /\b(water|boiling water|warm water|cold water|ice water)\b/ },
  { id: 'oil', label: 'Cooking Oil', icon: 'icons/oils-sauces.png', match: /\b(olive oil|vegetable oil|canola oil|cooking oil|sesame oil|sunflower oil|corn oil|oil)\b/ },
  { id: 'garlic', label: 'Garlic', svg: STAPLE_CUSTOM_SVGS.garlic, match: /\bgarlic\b/ },
  {
    id: 'butter',
    label: 'Butter',
    svg: STAPLE_CUSTOM_SVGS.butter,
    match: desc => /\bbutter\b/.test(desc) && !/\b(peanut|almond|cashew|cocoa|shea)\s+butter/.test(desc)
  },
  {
    id: 'rice',
    label: 'Rice',
    icon: 'icons/leftovers.png',
    match: desc => /\brice\b/.test(desc) && !/\brice\s+(vinegar|wine|noodles?|paper)\b/.test(desc)
  },
  { id: 'soy sauce', label: 'Soy Sauce', icon: 'icons/condiments-sauces.png', match: /\bsoy sauce\b/ },
  { id: 'sugar', label: 'Sugar', svg: STAPLE_CUSTOM_SVGS.sugar, match: /\bsugar\b/ },
  { id: 'flour', label: 'Flour', icon: 'icons/baking.png', match: /\bflour\b/ }
];

let activeStaples = ['salt', 'pepper', 'water'];
try {
  const savedStaples = JSON.parse(localStorage.getItem('sa_pantry_staples') || 'null');
  if (Array.isArray(savedStaples)) activeStaples = savedStaples;
} catch (_) {}

const DIET_PREFS_LIST = [
  {
    id: 'no_pork',
    label: 'No Pork / Halal',
    icon: 'icons/meat-poultry.png',
    banned: true,
    exclude: /\b(pork|bacon|ham|gammon|prosciutto|chorizo|pancetta|lard)\b/
  },
  {
    id: 'vegetarian',
    label: 'Vegetarian',
    icon: 'icons/produce.png',
    exclude: /\b(meat|beef|steak|mince|pork|bacon|ham|gammon|prosciutto|chorizo|pancetta|lard|chicken|turkey|duck|lamb|mutton|veal|venison|fish|salmon|tuna|cod|haddock|mackerel|trout|sardine|anchovy|prawn|prawns|shrimp|crab|lobster|oyster|mussel|clam|squid|calamari|octopus|sausage|sausages|salami)\b/
  },
  {
    id: 'no_seafood',
    label: 'Seafood-Free',
    icon: 'icons/seafood.png',
    banned: true,
    exclude: /\b(fish|salmon|tuna|cod|haddock|mackerel|trout|sardine|anchovy|prawn|prawns|shrimp|crab|lobster|oyster|mussel|clam|squid|calamari|octopus)\b/
  },
  { id: 'quick_30', label: 'Under 30m', svg: STAPLE_CUSTOM_SVGS.quick_30, maxMins: 30 }
];

function renderChipIconMarkup(item) {
  if (item.svg) return item.svg;
  const img = `<img class="staple-icon" src="${item.icon}" alt="">`;
  return item.banned ? `<span class="staple-no-wrap">${img}</span>` : img;
}

let activeDietPrefs = [];
try {
  const savedDiet = JSON.parse(localStorage.getItem('sa_diet_prefs') || '[]');
  if (Array.isArray(savedDiet)) activeDietPrefs = savedDiet;
} catch (_) {}

let shoppingList = [];
try {
  const savedShop = JSON.parse(localStorage.getItem('sa_shopping_list') || '[]');
  if (Array.isArray(savedShop)) shoppingList = savedShop;
} catch (_) {}

function saveShoppingList() {
  localStorage.setItem('sa_shopping_list', JSON.stringify(shoppingList));
}

function isStapleIngredient(ingredientDesc) {
  const desc = (ingredientDesc || '').toLowerCase();
  return PANTRY_STAPLES_LIST.some(st => {
    if (!activeStaples.includes(st.id)) return false;
    return typeof st.match === 'function' ? st.match(desc) : st.match.test(desc);
  });
}

function passesDietaryFilter(rec) {
  if (!rec || activeDietPrefs.length === 0) return true;
  const text = [rec.title || '', ...(rec.ingredients || []).map(i => i.description || '')]
    .join(' ')
    .toLowerCase();
  return DIET_PREFS_LIST.every(pref => {
    if (!activeDietPrefs.includes(pref.id)) return true;
    if (pref.maxMins && (rec.cooking_time || 30) > pref.maxMins) return false;
    if (pref.exclude && pref.exclude.test(text)) return false;
    return true;
  });
}

function reRenderLastRecipes() {
  if (!Array.isArray(lastRecipes) || lastRecipes.length === 0) return;
  const rescored = rankRecipesByReadiness(
    lastRecipes.map(item => ({
      ...item,
      stats: item.fullRec ? scoreRecipe(item.fullRec) : item.stats
    }))
  );
  renderRecipeCards(rescored);
}

function renderPantryStaples() {
  const container = $('pantryStaplesGrid');
  if (!container) return;
  container.innerHTML = '';
  PANTRY_STAPLES_LIST.forEach(st => {
    const isOn = activeStaples.includes(st.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `staple-chip${isOn ? ' active' : ''}`;
    btn.innerHTML = `${renderChipIconMarkup(st)}<span>${escapeHtml(st.label)}</span>`;
    btn.onclick = () => {
      if (activeStaples.includes(st.id)) {
        activeStaples = activeStaples.filter(id => id !== st.id);
      } else {
        activeStaples.push(st.id);
      }
      localStorage.setItem('sa_pantry_staples', JSON.stringify(activeStaples));
      renderPantryStaples();
      reRenderLastRecipes();
    };
    container.appendChild(btn);
  });
}

function renderDietPrefs() {
  const container = $('dietPrefsGrid');
  if (!container) return;
  container.innerHTML = '';
  DIET_PREFS_LIST.forEach(pref => {
    const isOn = activeDietPrefs.includes(pref.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `staple-chip${isOn ? ' active' : ''}`;
    btn.innerHTML = `${renderChipIconMarkup(pref)}<span>${escapeHtml(pref.label)}</span>`;
    btn.onclick = () => {
      if (activeDietPrefs.includes(pref.id)) {
        activeDietPrefs = activeDietPrefs.filter(id => id !== pref.id);
      } else {
        activeDietPrefs.push(pref.id);
      }
      localStorage.setItem('sa_diet_prefs', JSON.stringify(activeDietPrefs));
      renderDietPrefs();
      reRenderLastRecipes();
    };
    container.appendChild(btn);
  });
}

function addShoppingItem(rawName) {
  const clean = formatChipLabel(rawName).slice(0, 30);
  if (!clean) return false;
  const key = normalizeIngredientKey(clean) || clean.toLowerCase();
  if (shoppingList.some(it => (normalizeIngredientKey(it.name) || it.name.toLowerCase()) === key)) {
    showToast(`${clean} is already on your shopping list`, 'info');
    return true;
  }
  shoppingList.unshift({ id: `shop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: clean, done: false });
  saveShoppingList();
  renderShoppingList();
  showToast(`Added ${clean} to shopping list`, 'success');
  return true;
}

function moveShoppingItemToFridge(id) {
  const idx = shoppingList.findIndex(it => it.id === id);
  if (idx < 0) return;
  const [item] = shoppingList.splice(idx, 1);
  saveShoppingList();
  renderShoppingList();
  openAddSheet();
  if ($('name')) {
    $('name').value = item.name;
    setAddPreviewIcon(item.name, detectCategory(item));
  }
}

function renderShoppingList() {
  const listEl = $('shoppingList');
  const badge = $('shoppingCountBadge');
  if (!listEl) return;
  if (badge) badge.textContent = shoppingList.length;
  listEl.innerHTML = '';

  if (shoppingList.length === 0) {
    listEl.innerHTML = '<li class="sub" style="padding:4px 2px;">No items yet — add groceries here or tap "+ Need" in any recipe.</li>';
    return;
  }

  shoppingList.forEach(item => {
    const li = document.createElement('li');
    li.className = `shopping-item${item.done ? ' done' : ''}`;
    li.innerHTML = `
      <label class="shopping-item-left">
        <input type="checkbox" ${item.done ? 'checked' : ''}>
        <img class="pantry-mini-icon" src="${(CATEGORY_GRAPHIC_MAP[detectCategory(item)] || CATEGORY_GRAPHIC_MAP['Produce']).icon}" alt="">
        <span class="shopping-item-name">${escapeHtml(item.name)}</span>
      </label>
      <div class="shopping-item-actions">
        <button type="button" class="shopping-move-btn" title="Move to Fridge">+ Fridge</button>
        <button type="button" class="shopping-del-btn" aria-label="Remove item">✕</button>
      </div>
    `;
    li.querySelector('input[type="checkbox"]').onchange = () => {
      item.done = !item.done;
      saveShoppingList();
      renderShoppingList();
    };
    li.querySelector('.shopping-move-btn').onclick = () => moveShoppingItemToFridge(item.id);
    li.querySelector('.shopping-del-btn').onclick = () => {
      shoppingList = shoppingList.filter(s => s.id !== item.id);
      saveShoppingList();
      renderShoppingList();
    };
    listEl.appendChild(li);
  });
}

function findMatchingFridgeItems(ingredientDesc) {
  const descTokens = getIngredientTokens(ingredientDesc);
  if (descTokens.length === 0) return [];
  const descKey = descTokens.join(' ');

  return items.filter(it => {
    const itemTokens = getIngredientTokens(it.name);
    if (itemTokens.length === 0) return false;
    const itemKey = itemTokens.join(' ');
    if (descKey === itemKey) return true;
    if (itemTokens.every(t => descTokens.includes(t)) || descTokens.every(t => itemTokens.includes(t))) {
      return true;
    }
    return itemTokens.some(t => t.length >= 3 && descTokens.includes(t));
  });
}

function scoreRecipe(rec) {
  const ings = rec?.ingredients || [];
  const totalCount = ings.length;
  if (totalCount === 0) return { haveCount: 0, totalCount: 0, matchPct: 0, missingCount: 0 };

  let haveCount = 0;
  ings.forEach(ing => {
    if (findMatchingFridgeItems(ing.description).length > 0 || isStapleIngredient(ing.description)) {
      haveCount++;
    }
  });

  return {
    haveCount,
    totalCount,
    matchPct: Math.round((haveCount / totalCount) * 100),
    missingCount: totalCount - haveCount
  };
}

function rankRecipesByReadiness(list) {
  return [...list].sort((a, b) => {
    const aReady = (a.stats && a.stats.totalCount > 0 && a.stats.missingCount === 0) ? 1 : 0;
    const bReady = (b.stats && b.stats.totalCount > 0 && b.stats.missingCount === 0) ? 1 : 0;
    if (bReady !== aReady) return bReady - aReady;
    const bTerm = b.matchedTermCount ?? 0;
    const aTerm = a.matchedTermCount ?? 0;
    if (bTerm !== aTerm) return bTerm - aTerm;
    const bPct = b.stats?.matchPct ?? -1;
    const aPct = a.stats?.matchPct ?? -1;
    if (bPct !== aPct) return bPct - aPct;
    const aMiss = a.stats?.missingCount ?? 999;
    const bMiss = b.stats?.missingCount ?? 999;
    if (aMiss !== bMiss) return aMiss - bMiss;
    return (b.stats?.haveCount ?? 0) - (a.stats?.haveCount ?? 0);
  });
}

function buildRecipeMatchPillHtml(stats) {
  if (!stats || stats.totalCount <= 0) return '';
  const isComplete = stats.missingCount === 0;
  const tier = isComplete ? 'match-complete' : 'match-partial';
  const label = `Ready (${stats.haveCount}/${stats.totalCount})`;
  return `
    <div class="recipe-match-pill ${tier}">
      <span class="pct-dot">${stats.matchPct}</span>
      <span>${label}</span>
    </div>
  `;
}

function parseRecipeSteps(rec) {
  const raw = String(rec?.instructions || '').trim();
  if (raw) {
    let parts = raw
      .split(/\r?\n+/)
      .map(s => s.replace(/^\s*(?:step\s*\d+[:.)\-\s]*|\d+[.)]\s*)/i, '').trim())
      .filter(s => s.length > 3);

    if (parts.length <= 2) {
      const sentences = raw
        .replace(/\r?\n+/g, ' ')
        .split(/(?<=[.!?])\s+/)
        .map(s => s.replace(/^\s*(?:step\s*\d+[:.)\-\s]*|\d+[.)]\s*)/i, '').trim())
        .filter(s => s.length > 6);
      if (sentences.length > parts.length) parts = sentences;
    }
    if (parts.length > 0) return parts.slice(0, 12);
  }

  const ings = (rec?.ingredients || []).slice(0, 4).map(i => i.description).filter(Boolean);
  const ingSummary = ings.length ? ings.join(', ') : 'your ingredients';
  return [
    `Gather and prep ${ingSummary}.`,
    'Combine and season the ingredients according to taste.',
    `Cook over medium heat for about ${rec?.cooking_time || 25} minutes until done.`,
    'Plate and serve warm!'
  ];
}

async function fetchRecipeDetail(recipeId) {
  if (recipeDetailCache.has(recipeId)) return recipeDetailCache.get(recipeId);

  if (String(recipeId).startsWith('mdb_')) {
    const rawId = String(recipeId).replace('mdb_', '');
    const r = await fetch(`${MEALDB_API}/lookup.php?i=${encodeURIComponent(rawId)}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    const meal = data?.meals?.[0];
    const rec = normalizeMealDbRecipe(meal);
    if (!rec) throw new Error('Recipe not found');
    persistRecipeCache();
    return rec;
  }

  const r = await fetch(`${FORKIFY_API}/${encodeURIComponent(recipeId)}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = await r.json();
  const rec = data?.data?.recipe;
  if (!rec) throw new Error('Recipe not found');
  recipeDetailCache.set(recipeId, rec);
  persistRecipeCache();
  return rec;
}

function formatChipLabel(str) {
  return String(str || '')
    .trim()
    .split(/\s+/)
    .map(w => w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : '')
    .join(' ');
}

function setActiveRecipeMode(activeBtnId) {
  ['matchAllBtn', 'showFavoritesBtn'].forEach(id => {
    const btn = $(id);
    if (btn) btn.classList.toggle('active', id === activeBtnId);
  });
}

let isPantryExpanded = false;
let isPantryCollapsed = true;

function getUniqueSortedPantryItems() {
  const seen = new Set();
  const unique = [];
  const sorted = [...items].sort((a, b) => getDaysRemaining(a.expiry) - getDaysRemaining(b.expiry));
  sorted.forEach(item => {
    const clean = item.name.trim();
    const key = normalizeIngredientKey(clean) || clean.toLowerCase();
    if (!clean || seen.has(key)) return;
    seen.add(key);
    unique.push({ item, clean, key });
  });
  return unique;
}

function togglePantryExpand() {
  isPantryCollapsed = !isPantryCollapsed;
  isPantryExpanded = !isPantryCollapsed;
  renderPantryChips();
}

function renderPantryChips() {
  const container = $('pantryChips');
  const expandBtn = $('pantryExpandBtn');
  if (!container) return;
  container.innerHTML = '';

  const uniqueItems = getUniqueSortedPantryItems();
  if (expandBtn) {
    const span = expandBtn.querySelector('span');
    if (span) span.textContent = isPantryCollapsed ? `Pantry (${uniqueItems.length}) ▾` : `Pantry (${uniqueItems.length}) ▴`;
    expandBtn.setAttribute('aria-expanded', String(!isPantryCollapsed));
    expandBtn.classList.toggle('active', !isPantryCollapsed);
  }

  container.classList.toggle('hidden', isPantryCollapsed);
  if (isPantryCollapsed) return;

  if (uniqueItems.length === 0) {
    container.innerHTML = '<span class="sub">No ingredients in this fridge yet.</span>';
    return;
  }

  const selectedKeys = new Set(
    selectedPantryQueries.map(q => normalizeIngredientKey(q) || q.toLowerCase())
  );
  if (selectedKeys.size === 0 && selectedPantryQuery) {
    selectedKeys.add(normalizeIngredientKey(selectedPantryQuery) || selectedPantryQuery.toLowerCase());
  }

  uniqueItems.forEach(({ item, clean, key }) => {
    const days = getDaysRemaining(item.expiry);
    const dotClass = days <= 1 ? 'urgent' : (days <= 3 ? 'warn' : 'safe');
    const isSelected = selectedKeys.has(key);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `pantry-chip chip-${dotClass}${isSelected ? ' selected' : ''}`;
    const label = formatChipLabel(clean);
    chip.innerHTML = `
      <span class="pantry-chip-main">
        <span class="pantry-dot ${dotClass}"></span>
        <img class="pantry-mini-icon" src="${(CATEGORY_GRAPHIC_MAP[detectCategory({ name: clean })] || CATEGORY_GRAPHIC_MAP['Produce']).icon}" alt="">
        <span class="pantry-chip-label">${escapeHtml(label)}</span>
      </span>
      <span class="pantry-days">(${days}d)</span>
    `;
    chip.onclick = () => {
      const existsIdx = selectedPantryQueries.findIndex(
        q => (normalizeIngredientKey(q) || q.toLowerCase()) === key
      );
      if (existsIdx >= 0) {
        selectedPantryQueries.splice(existsIdx, 1);
      } else {
        selectedPantryQueries.push(clean);
      }
      selectedPantryQuery = selectedPantryQueries[0] || '';
      $('recipeQuery').value = selectedPantryQueries.join(', ');
      renderPantryChips();
      if (selectedPantryQueries.length > 0) {
        searchRecipes(selectedPantryQueries);
      } else {
        findRecipesWithAllFridge();
      }
    };
    container.appendChild(chip);
  });
}

let favoriteRecipes = JSON.parse(localStorage.getItem('sa_fav_recipes') || '[]');
if (!Array.isArray(favoriteRecipes)) favoriteRecipes = [];

function isFavoriteRecipe(recipeId) {
  return favoriteRecipes.some(r => r.id === recipeId);
}

function toggleFavoriteRecipe(rec) {
  if (!rec || !rec.id) return false;
  if (isFavoriteRecipe(rec.id)) {
    favoriteRecipes = favoriteRecipes.filter(r => r.id !== rec.id);
    localStorage.setItem('sa_fav_recipes', JSON.stringify(favoriteRecipes));
    showToast('Removed from Favorites', 'info');
    return false;
  }
  favoriteRecipes.unshift({
    id: rec.id,
    title: rec.title,
    publisher: rec.publisher,
    image_url: rec.image_url
  });
  localStorage.setItem('sa_fav_recipes', JSON.stringify(favoriteRecipes));
  showToast('Saved to Favorites!', 'success');
  return true;
}

function renderRecipeCards(ranked) {
  const container = $('recipeResults');
  if (!container) return;
  container.innerHTML = '';

  lastRecipes = ranked;
  const filtered = ranked.filter(({ rec, fullRec }) => passesDietaryFilter(fullRec || rec));
  if ($('recipeCount')) $('recipeCount').textContent = filtered.length;

  const emptyEl = $('recipeEmptyState');
  if (filtered.length === 0) {
    if (emptyEl && ranked.length > 0) {
      emptyEl.classList.remove('hidden');
      const titleEl = emptyEl.querySelector('.empty-title');
      const subEl = emptyEl.querySelector('.empty-sub');
      if (titleEl) titleEl.textContent = 'No recipes match your dietary filters';
      if (subEl) subEl.textContent = 'Try adjusting your filters under Profile → Dietary & Recipe Filters.';
    }
    return;
  }
  if (emptyEl) emptyEl.classList.add('hidden');

  filtered.forEach(({ rec, fullRec, stats }) => {
    const isComplete = stats && stats.totalCount > 0 && stats.missingCount === 0;
    const card = document.createElement('div');
    card.className = isComplete ? 'recipe-card recipe-card-ready' : 'recipe-card';

    const matchHtml = buildRecipeMatchPillHtml(stats);

    const cookMins = fullRec?.cooking_time || 15;
    const starCount = (stats && stats.matchPct >= 80) ? 5 : ((stats && stats.matchPct >= 50) ? 4 : 3);
    const stars = '★'.repeat(starCount) + '☆'.repeat(5 - starCount);
    const fav = isFavoriteRecipe(rec.id);
    const heartSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.2C12 20.2 4.5 15.4 4.5 9.6C4.5 7 6.5 5 9 5C10.6 5 11.7 5.8 12 6.8C12.3 5.8 13.4 5 15 5C17.5 5 19.5 7 19.5 9.6C19.5 15.4 12 20.2 12 20.2Z"/></svg>';
    const clockSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>';

    card.innerHTML = `
      <div class="recipe-banner">
        <img class="recipe-thumb" src="${escapeHtml(normalizeImageUrl(rec.image_url))}" alt="${escapeHtml(rec.title)}" loading="lazy">
        <button type="button" class="recipe-fav-btn${fav ? ' favorited' : ''}" title="Favorite recipe" aria-label="Favorite recipe">${heartSvg}</button>
        <span class="recipe-source-tag">${escapeHtml(rec.publisher || 'source')}</span>
      </div>
      <div class="recipe-card-body">
        <div class="recipe-title">${escapeHtml(rec.title)}</div>
        ${matchHtml}
        <div class="recipe-card-footer">
          <span class="recipe-time-inline">${clockSvg}<span>${cookMins} min</span></span>
          <span class="recipe-stars" aria-label="${starCount} out of 5 stars">${stars}</span>
        </div>
      </div>
    `;

    const favBtn = card.querySelector('.recipe-fav-btn');
    favBtn.onclick = e => {
      e.stopPropagation();
      const nowFav = toggleFavoriteRecipe(rec);
      favBtn.classList.toggle('favorited', nowFav);
    };

    card.onclick = () => openRecipeDetail(rec.id);
    container.appendChild(card);
  });
}

async function showFavoriteRecipes() {
  setActiveRecipeMode('showFavoritesBtn');
  selectedPantryQuery = '';
  selectedPantryQueries = [];
  renderPantryChips();
  closeRecipeDetail();
  $('recipeResults').innerHTML = '';
  $('recipeCount').textContent = favoriteRecipes.length;

  if (favoriteRecipes.length === 0) {
    $('recipeQueryLabel').textContent = 'Favorite Recipes';
    $('recipeEmptyState').classList.remove('hidden');
    $('recipeEmptyState').querySelector('.empty-title').textContent = 'No favorite recipes yet';
    $('recipeEmptyState').querySelector('.empty-sub').textContent = 'Tap the heart circle on the top-right of any recipe card to save it here.';
    return;
  }

  $('recipeEmptyState').classList.add('hidden');
  $('recipeQueryLabel').textContent = '❤️ Your Favorite Recipes';

  const settled = await Promise.allSettled(favoriteRecipes.map(rec => fetchRecipeDetail(rec.id)));
  const ranked = rankRecipesByReadiness(favoriteRecipes.map((rec, idx) => {
    const fullRec = settled[idx].status === 'fulfilled' ? settled[idx].value : null;
    const stats = fullRec ? scoreRecipe(fullRec) : { haveCount: 0, totalCount: 0, matchPct: -1, missingCount: 99 };
    return { rec, fullRec, stats };
  }));
  renderRecipeCards(ranked);
}

async function findRecipesWithAllFridge() {
  if (items.length === 0) {
    return showToast('Add items to your fridge first!', 'error');
  }

  setActiveRecipeMode('matchAllBtn');
  selectedPantryQuery = '';
  selectedPantryQueries = [];
  renderPantryChips();
  closeRecipeDetail();
  $('recipeEmptyState').classList.add('hidden');
  $('recipeResults').innerHTML = '';
  $('recipeQueryLabel').textContent = 'Finding most complete recipes across all your ingredients...';

  // Pick up to 8 unique fridge ingredients (closest to expiry first)
  const seen = new Set();
  const queries = [];
  [...items]
    .sort((a, b) => getDaysRemaining(a.expiry) - getDaysRemaining(b.expiry))
    .forEach(it => {
      const clean = it.name.trim();
      const key = normalizeIngredientKey(clean) || clean.toLowerCase();
      if (clean && !seen.has(key) && queries.length < 8) {
        seen.add(key);
        const variants = getSearchVariantsForQuery(clean);
        queries.push(variants[0] || clean);
      }
    });

  try {
    const filterTasks = [];
    const seenVariant = new Set();
    queries.forEach((q, ingIdx) => {
      getSearchVariantsForQuery(q).forEach(v => {
        if (!seenVariant.has(v)) {
          seenVariant.add(v);
          filterTasks.push({
            ingIdx,
            promise: fetch(`${MEALDB_API}/filter.php?i=${encodeURIComponent(v)}`).then(r => r.ok ? r.json() : null)
          });
        }
      });
    });
    const filterRes = await Promise.allSettled(filterTasks.map(t => t.promise));

    const mealHits = new Map();
    const orderList = [];
    filterRes.forEach((res, idx) => {
      if (res.status !== 'fulfilled' || !res.value?.meals) return;
      const ingIdx = filterTasks[idx].ingIdx;
      res.value.meals.forEach(m => {
        const id = `mdb_${m.idMeal}`;
        if (!mealHits.has(id)) {
          mealHits.set(id, new Set());
          orderList.push(id);
        }
        mealHits.get(id).add(ingIdx);
      });
    });

    // If filter by exact ingredient returned few results, also query search.php?s= for the top 3 items
    if (mealHits.size < 4) {
      const sRes = await Promise.allSettled(
        queries.slice(0, 3).map(q => fetch(`${MEALDB_API}/search.php?s=${encodeURIComponent(q)}`).then(r => r.ok ? r.json() : null))
      );
      sRes.forEach((res, idx) => {
        if (res.status !== 'fulfilled' || !res.value?.meals) return;
        res.value.meals.slice(0, 5).forEach(m => {
          const rec = normalizeMealDbRecipe(m);
          if (rec) {
            if (!mealHits.has(rec.id)) {
              mealHits.set(rec.id, new Set());
              orderList.push(rec.id);
            }
            mealHits.get(rec.id).add(idx);
          }
        });
      });
    }

    // Prioritize API candidates matching multiple fridge ingredients first
    const sortedApiIds = [...orderList]
      .sort((a, b) => mealHits.get(b).size - mealHits.get(a).size)
      .slice(0, 16);

    // Also include already-cached recipes that are 100% ready or match 2+ current fridge items
    const cachedReadyIds = [];
    const cachedBonusIds = [];
    recipeDetailCache.forEach((rec, id) => {
      const st = scoreRecipe(rec);
      if (st.totalCount > 0 && st.missingCount === 0) {
        cachedReadyIds.push(id);
      } else if (st.totalCount > 0 && st.haveCount >= 2) {
        cachedBonusIds.push(id);
      }
    });

    const candidates = [...new Set([...cachedReadyIds, ...sortedApiIds, ...cachedBonusIds])];
    if (candidates.length === 0) {
      $('recipeCount').textContent = '0';
      $('recipeQueryLabel').textContent = 'No matches found';
      $('recipeEmptyState').classList.remove('hidden');
      return;
    }

    const settled = await Promise.allSettled(candidates.map(id => fetchRecipeDetail(id)));
    const ranked = rankRecipesByReadiness(
      settled
        .filter(s => s.status === 'fulfilled' && s.value)
        .map(s => ({ rec: s.value, fullRec: s.value, stats: scoreRecipe(s.value) }))
    );

    const ready100 = ranked.filter(r => r.stats.totalCount > 0 && r.stats.missingCount === 0).length;
    $('recipeCount').textContent = ranked.length;
    $('recipeQueryLabel').textContent = ready100 > 0
      ? `✨ ${ready100} complete 100% ready match${ready100 === 1 ? '' : 'es'} from your fridge!`
      : `✨ Best matches across ${queries.length} fridge ingredients (incl. salt & pepper)`;
    renderRecipeCards(ranked);
  } catch (e) {
    $('recipeQueryLabel').textContent = 'Match failed';
    showToast('Could not match recipes: ' + e.message, 'error');
  }
}

function doesRecipeMatchTerm(rec, termEntry) {
  if (!rec) return false;
  const qLower = termEntry.clean.toLowerCase();
  if ((rec.title || '').toLowerCase().includes(qLower)) return true;
  return (rec.ingredients || []).some(ing => {
    const desc = (ing.description || '').toLowerCase();
    if (desc.includes(qLower)) return true;
    const dt = getIngredientTokens(ing.description);
    return termEntry.tokens.length > 0 && termEntry.tokens.every(t => dt.includes(t));
  });
}

async function searchRecipes(queryOverride = null) {
  let rawTerms = [];
  if (Array.isArray(queryOverride)) {
    rawTerms = queryOverride.map(s => String(s || '').trim()).filter(Boolean);
  } else {
    const rawInput = (queryOverride !== null ? String(queryOverride) : $('recipeQuery').value).trim();
    rawTerms = rawInput.split(',').map(s => s.trim()).filter(Boolean);
  }
  if (rawTerms.length === 0) {
    return showToast('Pick a fridge ingredient or type a recipe keyword', 'error');
  }

  if (!Array.isArray(queryOverride)) {
    const uniqueFridge = getUniqueSortedPantryItems();
    selectedPantryQueries = [];
    rawTerms.forEach(term => {
      const tKey = normalizeIngredientKey(term) || term.toLowerCase();
      const match = uniqueFridge.find(u => u.key === tKey);
      if (match && !selectedPantryQueries.some(q => (normalizeIngredientKey(q) || q.toLowerCase()) === match.key)) {
        selectedPantryQueries.push(match.clean);
      }
    });
    selectedPantryQuery = selectedPantryQueries[0] || '';
    renderPantryChips();
  }

  const displayQuery = rawTerms.join(' + ');
  setActiveRecipeMode('');
  closeRecipeDetail();
  $('recipeQueryLabel').textContent = `Matching "${displayQuery}" with your fridge...`;
  $('recipeEmptyState').classList.add('hidden');
  $('recipeResults').innerHTML = '';

  try {
    const termEntries = rawTerms.map(term => {
      const variants = getSearchVariantsForQuery(term);
      const clean = variants[0] || term;
      return {
        raw: term,
        clean,
        variants: variants.length > 0 ? variants : [term],
        tokens: getIngredientTokens(term)
      };
    });

    // Deduplicate filter.php?i= variants while remembering which term indices each variant serves
    const variantMap = new Map();
    termEntries.forEach((entry, termIdx) => {
      entry.variants.forEach(v => {
        if (!variantMap.has(v)) variantMap.set(v, new Set());
        variantMap.get(v).add(termIdx);
      });
    });

    const filterTasks = Array.from(variantMap.entries()).map(([v, termIndices]) => ({
      termIndices,
      promise: fetch(`${MEALDB_API}/filter.php?i=${encodeURIComponent(v)}`).then(r => r.ok ? r.json() : null)
    }));

    const searchTasks = termEntries.length === 1
      ? [fetch(`${MEALDB_API}/search.php?s=${encodeURIComponent(termEntries[0].clean)}`).then(r => r.ok ? r.json() : null)]
      : [];

    const [filterRes, searchRes] = await Promise.all([
      Promise.allSettled(filterTasks.map(t => t.promise)),
      Promise.allSettled(searchTasks)
    ]);

    const fullMap = new Map();
    const termHits = new Map();
    const orderList = [];

    const addTermHit = (id, termIndices) => {
      if (!termHits.has(id)) {
        termHits.set(id, new Set());
        orderList.push(id);
      }
      const hitSet = termHits.get(id);
      termIndices.forEach(idx => hitSet.add(idx));
    };

    if (searchRes.length > 0 && searchRes[0].status === 'fulfilled' && searchRes[0].value?.meals) {
      searchRes[0].value.meals.slice(0, 12).forEach(m => {
        const rec = normalizeMealDbRecipe(m);
        if (rec) {
          fullMap.set(rec.id, rec);
          addTermHit(rec.id, [0]);
        }
      });
    }

    filterRes.forEach((res, idx) => {
      if (res.status !== 'fulfilled' || !res.value?.meals) return;
      const termIndices = filterTasks[idx].termIndices;
      res.value.meals.forEach(m => {
        const id = `mdb_${m.idMeal}`;
        addTermHit(id, termIndices);
      });
    });

    // Fallback search.php?s= when multiple terms yielded few ingredient-filter hits
    if (termEntries.length > 1 && termHits.size < 4) {
      const multiSearch = await Promise.allSettled(
        termEntries.slice(0, 2).map(entry =>
          fetch(`${MEALDB_API}/search.php?s=${encodeURIComponent(entry.clean)}`).then(r => r.ok ? r.json() : null)
        )
      );
      multiSearch.forEach((res, tIdx) => {
        if (res.status !== 'fulfilled' || !res.value?.meals) return;
        res.value.meals.slice(0, 6).forEach(m => {
          const rec = normalizeMealDbRecipe(m);
          if (rec) {
            fullMap.set(rec.id, rec);
            addTermHit(rec.id, [tIdx]);
          }
        });
      });
    }

    const extraIds = orderList
      .filter(id => !fullMap.has(id))
      .sort((a, b) => termHits.get(b).size - termHits.get(a).size)
      .slice(0, 18);

    if (extraIds.length > 0) {
      const settledExtra = await Promise.allSettled(extraIds.map(id => fetchRecipeDetail(id)));
      settledExtra.forEach(s => {
        if (s.status === 'fulfilled' && s.value) fullMap.set(s.value.id, s.value);
      });
    }

    // Include cached recipes matching all selected terms OR 100% ready + at least one selected term
    recipeDetailCache.forEach((rec, id) => {
      if (fullMap.has(id) || !rec) return;
      const matchedCount = termEntries.reduce((n, t) => n + (doesRecipeMatchTerm(rec, t) ? 1 : 0), 0);
      if (matchedCount === 0) return;
      const st = scoreRecipe(rec);
      if (matchedCount === termEntries.length || (st.totalCount > 0 && st.missingCount === 0)) {
        fullMap.set(id, rec);
      }
    });

    persistRecipeCache();
    const list = Array.from(fullMap.values());
    $('recipeCount').textContent = list.length;

    if (list.length === 0) {
      $('recipeQueryLabel').textContent = `Results for "${displayQuery}"`;
      $('recipeEmptyState').classList.remove('hidden');
      $('recipeEmptyState').querySelector('.empty-title').textContent = `No recipes found for "${displayQuery}"`;
      $('recipeEmptyState').querySelector('.empty-sub').textContent = 'Try fewer ingredients or simpler names (e.g. "chicken", "beef", "egg").';
      return;
    }

    const ranked = rankRecipesByReadiness(
      list.map(rec => ({
        rec,
        fullRec: rec,
        stats: scoreRecipe(rec),
        matchedTermCount: termEntries.reduce((n, t) => n + (doesRecipeMatchTerm(rec, t) ? 1 : 0), 0)
      }))
    );

    const ready100 = ranked.filter(r => r.stats.totalCount > 0 && r.stats.missingCount === 0).length;
    $('recipeQueryLabel').textContent = ready100 > 0
      ? `✨ ${ready100} complete 100% ready match${ready100 === 1 ? '' : 'es'} for "${displayQuery}"!`
      : `Best matches for "${displayQuery}" (incl. salt & pepper)`;
    renderRecipeCards(ranked);
  } catch (e) {
    $('recipeQueryLabel').textContent = 'Search failed';
    showToast('Recipe search failed: ' + e.message, 'error');
  }
}

function closeRecipeDetail() {
  const sheet = $('recipeDetailCard');
  const backdrop = $('recipeSheetBackdrop');
  if (!sheet || !backdrop) return;
  sheet.style.transform = '';
  sheet.classList.remove('open');
  backdrop.classList.remove('open');
  setTimeout(() => {
    if (!sheet.classList.contains('open')) {
      backdrop.classList.add('hidden');
    }
  }, 300);
}

async function openRecipeDetail(recipeId) {
  const detailCard = $('recipeDetailCard');
  const backdrop = $('recipeSheetBackdrop');
  if (!detailCard || !backdrop) return;

  backdrop.classList.remove('hidden');
  void backdrop.offsetWidth;
  backdrop.classList.add('open');
  detailCard.style.transform = '';
  detailCard.classList.add('open');
  detailCard.innerHTML = '<div class="sheet-grabber-wrap"><div class="sheet-grabber"></div></div><p class="sub" style="padding:12px 0;">Loading recipe details...</p>';

  try {
    const rec = await fetchRecipeDetail(recipeId);
    const fav = isFavoriteRecipe(rec.id);
    const steps = parseRecipeSteps(rec);
    const cookMins = rec.cooking_time || 30;
    const servings = rec.servings || 2;
    const difficulty = (cookMins <= 25 && steps.length <= 6) ? 'Easy' : (cookMins <= 45 ? 'Medium' : 'Hard');

    const matchedFridgeNames = new Set();
    const ingHtml = (rec.ingredients || []).map(ing => {
      const desc = (ing.description || '').trim();
      const amount = [ing.quantity, ing.unit].filter(Boolean).join(' ').trim() || 'To taste';
      const matches = findMatchingFridgeItems(desc);
      const inFridge = matches.length > 0;
      const isStaple = !inFridge && isStapleIngredient(desc);
      const hasIt = inFridge || isStaple;
      matches.forEach(m => matchedFridgeNames.add(m.name));

      const graphic = getFoodGraphic(desc, detectCategory({ name: desc }));
      const ingKey = normalizeIngredientKey(desc) || desc.toLowerCase();
      const onList = shoppingList.some(it => (normalizeIngredientKey(it.name) || it.name.toLowerCase()) === ingKey);
      const shopBtn = !hasIt
        ? `<button type="button" class="ing-mini-add ing-add-shop-btn${onList ? ' added' : ''}" data-ing="${escapeHtml(desc)}" title="Add to shopping list">${onList ? '✓' : '+'}</button>`
        : '';

      return `
        <li class="recipe-ing-row${hasIt ? ' is-have' : ''}">
          <span class="recipe-ing-left">
            <span class="recipe-ing-icon-circle" style="--ing-bg:${graphic.bg}">${graphic.svg}</span>
            <span class="recipe-ing-name">${escapeHtml(formatChipLabel(desc))}</span>
          </span>
          <span class="recipe-ing-right">
            <span class="recipe-ing-amount">${escapeHtml(amount)}</span>
            ${shopBtn}
          </span>
        </li>
      `;
    }).join('');

    const checkSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="5 12.5 10 17.5 19 7.5"/></svg>';
    const stepsHtml = steps.map((stepText, idx) => `
      <button type="button" class="recipe-step-card" data-step-idx="${idx}" aria-pressed="false">
        <span class="recipe-step-num">${idx + 1}</span>
        <span class="recipe-step-text">${escapeHtml(stepText)}</span>
        <span class="recipe-step-check" aria-hidden="true">${checkSvg}</span>
      </button>
    `).join('');

    const matchedCount = matchedFridgeNames.size;
    const heartSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.2C12 20.2 4.5 15.4 4.5 9.6C4.5 7 6.5 5 9 5C10.6 5 11.7 5.8 12 6.8C12.3 5.8 13.4 5 15 5C17.5 5 19.5 7 19.5 9.6C19.5 15.4 12 20.2 12 20.2Z"/></svg>';

    detailCard.innerHTML = `
      <div class="sheet-grabber-wrap" id="recipeSheetGrabber"><div class="sheet-grabber"></div></div>
      <div class="recipe-detail-topbar">
        <button type="button" id="closeRecipeDetailBtn" class="recipe-back-btn" aria-label="Back to recipes">
          <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <button type="button" id="sheetFavBtn" class="recipe-detail-fav-btn${fav ? ' favorited' : ''}" aria-label="Favorite">${heartSvg}</button>
      </div>
      <div class="recipe-sheet-hero">
        <img src="${escapeHtml(normalizeImageUrl(rec.image_url))}" alt="${escapeHtml(rec.title)}">
      </div>
      <div class="recipe-detail-title-block">
        <h2>${escapeHtml(rec.title)}</h2>
        <p>${escapeHtml(rec.publisher || 'We have curated the best recipes for you!')}</p>
      </div>
      <div class="recipe-meta-bar">
        <div class="recipe-meta-seg seg-diff">
          <svg viewBox="0 0 24 24" aria-hidden="true"><line x1="6" y1="18" x2="6" y2="14"/><line x1="12" y1="18" x2="12" y2="10"/><line x1="18" y1="18" x2="18" y2="6"/></svg>
          <span>${difficulty}</span>
        </div>
        <div class="recipe-meta-seg seg-time">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>
          <span>${cookMins} min</span>
        </div>
        <div class="recipe-meta-seg seg-serv">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v7a2.5 2.5 0 0 0 5 0V3M8.5 3v18M16 3v18M16 3c2.5 1 3 4 3 6.5h-3"/></svg>
          <span>${servings} Servings</span>
        </div>
      </div>
      <section class="recipe-ing-card">
        <div class="recipe-ing-table-head">
          <span>Ingredients</span>
          <span>Amount</span>
        </div>
        <ul class="recipe-ing-table">${ingHtml}</ul>
      </section>
      <section class="recipe-steps-section">
        <div class="recipe-steps-heading">
          <h3>Let's Cook!</h3>
          <span class="recipe-steps-progress" id="recipeStepsProgress">0/${steps.length} done</span>
        </div>
        <div class="recipe-steps-list" id="recipeStepsList">${stepsHtml}</div>
      </section>
      <button type="button" id="recipeCompleteBtn" class="recipe-complete-btn">RECIPE COMPLETED!</button>
      ${rec.source_url ? `<div class="recipe-source-link-row"><a href="${escapeHtml(rec.source_url)}" target="_blank" rel="noopener noreferrer" class="recipe-source-link">View Original Source ↗</a></div>` : ''}
    `;

    $('closeRecipeDetailBtn').onclick = closeRecipeDetail;
    detailCard.querySelectorAll('.ing-add-shop-btn').forEach(btn => {
      btn.onclick = () => {
        if (addShoppingItem(btn.dataset.ing)) {
          btn.classList.add('added');
          btn.textContent = '✓';
        }
      };
    });

    const sheetFavBtn = $('sheetFavBtn');
    if (sheetFavBtn) {
      sheetFavBtn.onclick = () => {
        const nowFav = toggleFavoriteRecipe(rec);
        sheetFavBtn.classList.toggle('favorited', nowFav);
      };
    }

    const completeBtn = $('recipeCompleteBtn');
    const progressEl = $('recipeStepsProgress');
    const stepCards = Array.from(detailCard.querySelectorAll('.recipe-step-card'));

    const updateStepProgress = () => {
      const doneCount = stepCards.filter(c => c.classList.contains('is-done')).length;
      if (progressEl) progressEl.textContent = `${doneCount}/${stepCards.length} done`;
      if (completeBtn) {
        const allDone = stepCards.length > 0 && doneCount === stepCards.length;
        completeBtn.classList.toggle('all-done', allDone);
      }
    };

    stepCards.forEach(card => {
      card.onclick = () => {
        const next = !card.classList.contains('is-done');
        card.classList.toggle('is-done', next);
        card.setAttribute('aria-pressed', String(next));
        updateStepProgress();
      };
    });

    const grabber = $('recipeSheetGrabber');
    if (grabber) {
      let startY = 0, dragY = 0, dragging = false;
      grabber.addEventListener('pointerdown', e => {
        dragging = true; startY = e.clientY; dragY = 0;
        detailCard.style.transition = 'none';
        try { grabber.setPointerCapture(e.pointerId); } catch (_) {}
      });
      grabber.addEventListener('pointermove', e => {
        if (!dragging) return;
        dragY = Math.max(0, e.clientY - startY);
        detailCard.style.transform = `translateX(-50%) translateY(${dragY}px)`;
      });
      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        detailCard.style.transition = '';
        if (dragY > 80) closeRecipeDetail();
        else detailCard.style.transform = '';
      };
      grabber.addEventListener('pointerup', endDrag);
      grabber.addEventListener('pointercancel', endDrag);
    }

    if (completeBtn) {
      completeBtn.onclick = async () => {
        if (isSavingOrLoading) return;
        const prevMeals = parseInt(localStorage.getItem('sa_completed_meals') || '0', 10) || 0;
        localStorage.setItem('sa_completed_meals', String(prevMeals + 1));

        if (matchedCount > 0) {
          isSavingOrLoading = true;
          items = items.filter(it => !matchedFridgeNames.has(it.name));
          bumpConsumedCount(matchedCount);
          render();
          try {
            await save(`Completed recipe: ${rec.title} — used ${matchedCount} item(s)`);
            showToast(`Nice work! Completed ${rec.title} and cleared ${matchedCount} used item(s).`, 'success');
          } catch (e) {
            showToast('Recipe logged! (GitHub sync skipped: ' + e.message + ')', 'warning');
          } finally {
            isSavingOrLoading = false;
          }
        } else {
          updateImpactStatsUI();
          showToast(`Nice work! Completed ${rec.title}!`, 'success');
        }
        closeRecipeDetail();
      };
    }
  } catch (e) {
    detailCard.innerHTML = `<div class="sheet-grabber-wrap"><div class="sheet-grabber"></div></div><p class="sub">Could not load recipe: ${escapeHtml(e.message)}</p>`;
  }
}

// Event Listeners
$('saveSettings').onclick = saveSettings;
$('testConnection').onclick = testConnection;
$('addBtn').onclick = addItem;
if ($('syncBtn')) $('syncBtn').onclick = load;
$('clearExpiredBtn').onclick = clearExpired;
$('accountSelect').onchange = e => switchAccount(e.target.value);
$('addAccountBtn').onclick = addAccountProfile;
$('deleteAccountBtn').onclick = deleteCurrentAccountProfile;
$('recipeSearchBtn').onclick = () => searchRecipes();
if ($('matchAllBtn')) $('matchAllBtn').onclick = findRecipesWithAllFridge;
if ($('showFavoritesBtn')) $('showFavoritesBtn').onclick = showFavoriteRecipes;
if ($('pantrySectionHead')) $('pantrySectionHead').onclick = togglePantryExpand;
if ($('pantryExpandBtn')) {
  $('pantryExpandBtn').onclick = e => {
    e.stopPropagation();
    togglePantryExpand();
  };
}
$('recipeQuery').addEventListener('keydown', e => {
  if (e.key === 'Enter') searchRecipes();
});
if ($('cookExpiringBtn')) {
  $('cookExpiringBtn').onclick = () => {
    if (items.length === 0) return showToast('Your fridge is empty!', 'error');
    const soonest = [...items].sort((a, b) => getDaysRemaining(a.expiry) - getDaysRemaining(b.expiry))[0];
    selectedPantryQuery = soonest.name.trim();
    $('recipeQuery').value = selectedPantryQuery;
    renderPantryChips();
    searchRecipes(selectedPantryQuery);
  };
}

// Interactive Draggable & Expanding Liquid Glass Navbar
(() => {
  const pill = $('navPill');
  const ind = $('navGlassIndicator');
  const btns = [...document.querySelectorAll('.nav-btn')];
  if (!pill || !ind || btns.length !== 3) return;

  let isDown = false;
  let moved = false;
  let startX = 0;

  const getSlotMetrics = () => {
    const rect = pill.getBoundingClientRect();
    const slotW = (rect.width - 18) / 3;
    const maxOffset = rect.width - 10 - slotW;
    return { rect, slotW, maxOffset };
  };

  const idxFromClientX = (clientX) => {
    const { rect } = getSlotMetrics();
    const relX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    return Math.min(2, Math.max(0, Math.floor((relX / rect.width) * 3)));
  };

  let lastHoverIdx = 0;

  pill.addEventListener('pointerdown', e => {
    isDown = true;
    moved = false;
    startX = e.clientX;
    ind.classList.add('dragging');
    const idx = idxFromClientX(e.clientX);
    lastHoverIdx = idx;
    moveNavIndicatorToIndex(idx, true);
    window.LiquidGlassJS?.setDragIntensity(1);
    if (pill.setPointerCapture) {
      try { pill.setPointerCapture(e.pointerId); } catch (_) {}
    }
  });

  pill.addEventListener('pointermove', e => {
    if (!isDown) return;
    if (Math.abs(e.clientX - startX) > 4) moved = true;
    const { rect, slotW, maxOffset } = getSlotMetrics();
    const rawX = (e.clientX - rect.left) - slotW / 2 - 5;
    const clampedX = Math.max(0, Math.min(maxOffset, rawX));
    ind.style.transform = `translateX(${clampedX}px) scale(1.16, 1.2)`;
    window.LiquidGlassJS?.setDragIntensity(1);

    const hoverIdx = idxFromClientX(e.clientX);
    btns.forEach((b, i) => b.classList.toggle('active', i === hoverIdx));
    if (hoverIdx !== lastHoverIdx) {
      lastHoverIdx = hoverIdx;
      NAV_SCREENS.forEach((id, i) => {
        const el = $(id);
        if (el) el.classList.toggle('hidden', i !== hoverIdx);
      });
      if (NAV_SCREENS[hoverIdx] === 'recipesView') {
        renderPantryChips();
        if (items.length > 0 && $('recipeResults')?.children.length === 0) {
          findRecipesWithAllFridge();
        }
      }
    }
  });

  const finishNavDrag = e => {
    if (!isDown) return;
    isDown = false;
    ind.classList.remove('dragging');
    window.LiquidGlassJS?.setDragIntensity(0);
    const targetIdx = (e.type === 'pointercancel' || !Number.isFinite(e.clientX))
      ? lastHoverIdx
      : idxFromClientX(e.clientX);
    showScreen(NAV_SCREENS[targetIdx]);
  };

  pill.addEventListener('pointerup', finishNavDrag);
  pill.addEventListener('pointercancel', finishNavDrag);

  // Horizontal Page Swipe across app-shell (Home <-> Recipes <-> Profile)
  const shell = document.querySelector('.app-shell');
  if (shell) {
    let pStartX = 0, pStartY = 0, pTracking = false;
    shell.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('.wire-swipe-item, .filter-chips-scroll, .chips-container, input, select, textarea, .floating-navbar, .add-bottom-sheet, .recipe-detail-sheet')) {
        pTracking = false;
        return;
      }
      if ($('addView')?.classList.contains('open') || $('recipeDetailCard')?.classList.contains('open')) {
        pTracking = false;
        return;
      }
      pTracking = true;
      pStartX = e.clientX;
      pStartY = e.clientY;
    });

    shell.addEventListener('pointerup', e => {
      if (!pTracking) return;
      pTracking = false;
      const dx = e.clientX - pStartX;
      const dy = e.clientY - pStartY;
      if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.4) return;

      const curIdx = NAV_SCREENS.findIndex(id => !$(id)?.classList.contains('hidden'));
      const nextIdx = dx < 0 ? Math.min(2, curIdx + 1) : Math.max(0, curIdx - 1);
      if (nextIdx !== curIdx) {
        showScreen(NAV_SCREENS[nextIdx]);
      }
    });
    shell.addEventListener('pointercancel', () => { pTracking = false; });
  }

  requestAnimationFrame(() => window.LiquidGlassJS?.refresh());
  window.addEventListener('resize', () => {
    const activeIdx = Math.max(0, btns.findIndex(b => b.classList.contains('active')));
    moveNavIndicatorToIndex(activeIdx, false);
    window.LiquidGlassJS?.refresh();
  });
})();
if ($('navAddBtn')) $('navAddBtn').onclick = openAddSheet;
if ($('closeAddSheetBtn')) $('closeAddSheetBtn').onclick = closeAddSheet;
if ($('addSheetBackdrop')) $('addSheetBackdrop').onclick = closeAddSheet;
if ($('recipeSheetBackdrop')) $('recipeSheetBackdrop').onclick = closeRecipeDetail;
if ($('brandBtn')) $('brandBtn').onclick = () => showScreen('homeView');
if ($('topSearchBtn')) {
  const topBar = $('topBar');
  const searchInput = $('searchBar');
  const closeBtn = $('closeTopSearchBtn');

  const openTopSearch = () => {
    if (!topBar || !searchInput) return;
    topBar.classList.add('search-open');
    setTimeout(() => searchInput.focus(), 60);
  };

  const closeTopSearch = () => {
    if (!topBar || !searchInput) return;
    topBar.classList.remove('search-open');
    if (searchInput.value) {
      searchInput.value = '';
      searchQuery = '';
      render();
    }
  };

  $('topSearchBtn').onclick = () => {
    const onRecipes = !$('recipesView')?.classList.contains('hidden');
    if (!topBar?.classList.contains('search-open')) {
      openTopSearch();
    } else if (onRecipes && searchInput?.value.trim()) {
      searchRecipes(searchInput.value.trim());
    } else {
      searchInput?.focus();
    }
  };

  if (closeBtn) closeBtn.onclick = closeTopSearch;

  if (searchInput) {
    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        closeTopSearch();
      } else if (e.key === 'Enter') {
        const val = searchInput.value.trim();
        const onRecipes = !$('recipesView')?.classList.contains('hidden');
        if (onRecipes && val) {
          $('recipeQuery').value = val;
          searchRecipes(val);
        } else if (val) {
          showScreen('homeView');
        }
      }
    });
  }
}

// Native iOS-style slide-down-to-close for bottom sheets (works from grabber, header, or top of sheet scroll)
function attachSheetSwipeToDismiss(sheet, backdrop, closeFn) {
  if (!sheet) return;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let dragY = 0;
  let tracking = false;
  let dragging = false;
  let startedOnGrabber = false;

  const startTracking = (clientX, clientY, target) => {
    if (!sheet.classList.contains('open')) return false;
    if (window.matchMedia('(min-width: 860px) and (orientation: landscape)').matches) return false;
    startedOnGrabber = Boolean(target && target.closest('.sheet-grabber-wrap, .add-screen-card > .section-row-head, .recipe-detail-topbar'));
    // Allow dragging from grabber/header anytime, or anywhere on the sheet when scrolled to the top
    if (!startedOnGrabber && sheet.scrollTop > 2) return false;
    // Don't hijack horizontal scrolling inside category chips or date/input pickers
    if (!startedOnGrabber && target && target.closest('input, select, textarea')) return false;

    startX = clientX;
    startY = clientY;
    startTime = performance.now();
    dragY = 0;
    tracking = true;
    dragging = false;
    return true;
  };

  const moveTracking = (clientX, clientY, preventFn) => {
    if (!tracking) return;
    const dx = clientX - startX;
    const dy = clientY - startY;

    if (!dragging) {
      if (dy > 8 && dy > Math.abs(dx) * 1.15 && (startedOnGrabber || sheet.scrollTop <= 0)) {
        dragging = true;
        sheet.style.transition = 'none';
        if (backdrop) backdrop.style.transition = 'none';
        // Dismiss mobile keyboard if open while sliding sheet down
        if (document.activeElement && sheet.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
      } else if (Math.abs(dx) > 10 || (dy < -8 && !startedOnGrabber)) {
        tracking = false;
        return;
      } else {
        return;
      }
    }

    if (preventFn) preventFn();
    dragY = Math.max(0, dy);
    sheet.style.transform = `translateX(-50%) translateY(${dragY}px)`;
    if (backdrop) {
      const fade = Math.max(0, 1 - dragY / 320);
      backdrop.style.opacity = String(fade);
    }
  };

  const endTracking = () => {
    if (!tracking && !dragging) return;
    const wasDragging = dragging;
    tracking = false;
    dragging = false;
    if (!wasDragging) return;

    const elapsed = Math.max(1, performance.now() - startTime);
    const velocity = dragY / elapsed; // px per ms

    sheet.style.transition = '';
    if (backdrop) {
      backdrop.style.transition = '';
      backdrop.style.opacity = '';
    }

    if (dragY > 85 || (velocity > 0.45 && dragY > 28)) {
      closeFn();
    } else {
      sheet.style.transform = '';
    }
  };

  // Touch events for smooth iOS Safari / Android slide-down
  sheet.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    startTracking(e.touches[0].clientX, e.touches[0].clientY, e.target);
  }, { passive: true });

  sheet.addEventListener('touchmove', e => {
    if (!tracking || e.touches.length !== 1) return;
    moveTracking(e.touches[0].clientX, e.touches[0].clientY, () => {
      if (e.cancelable) e.preventDefault();
    });
  }, { passive: false });

  sheet.addEventListener('touchend', endTracking, { passive: true });
  sheet.addEventListener('touchcancel', endTracking, { passive: true });

  // Mouse pointer drag support for desktop testing
  sheet.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    if (startTracking(e.clientX, e.clientY, e.target) && sheet.setPointerCapture) {
      try { sheet.setPointerCapture(e.pointerId); } catch (_) {}
    }
  });
  sheet.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    moveTracking(e.clientX, e.clientY, null);
  });
  sheet.addEventListener('pointerup', e => {
    if (e.pointerType === 'touch') return;
    endTracking();
  });
  sheet.addEventListener('pointercancel', e => {
    if (e.pointerType === 'touch') return;
    endTracking();
  });
}

attachSheetSwipeToDismiss($('addView'), $('addSheetBackdrop'), closeAddSheet);
attachSheetSwipeToDismiss($('recipeDetailCard'), $('recipeSheetBackdrop'), closeRecipeDetail);

if ($('profileAvatarBtn')) {
  $('profileAvatarBtn').onclick = cycleProfileAvatar;
}

if ($('addShoppingBtn') && $('shoppingInput')) {
  const handleAddShop = () => {
    const val = $('shoppingInput').value.trim();
    if (!val) return;
    addShoppingItem(val);
    $('shoppingInput').value = '';
  };
  $('addShoppingBtn').onclick = handleAddShop;
  $('shoppingInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') handleAddShop();
  });
}

if ($('logoutBtn')) {
  $('logoutBtn').onclick = () => {
    cfg.token = '';
    localStorage.setItem('sa_cfg', JSON.stringify(cfg));
    initSettingsUI();
    $('settingsSection').classList.remove('hidden');
    updateConnectionStatus(false, 'Logged out');
    showToast('Token cleared. Enter a new token to reconnect.', 'info');
  };
}

$('toggleSettingsBtn').onclick = () => {
  $('settingsSection').classList.toggle('hidden');
};
$('closeSettingsBtn').onclick = () => {
  $('settingsSection').classList.add('hidden');
};

$('toggleTokenVisibility').onclick = () => {
  const tokenInput = $('token');
  const btn = $('toggleTokenVisibility');
  if (tokenInput.type === 'password') {
    tokenInput.type = 'text';
    btn.textContent = 'Hide';
  } else {
    tokenInput.type = 'password';
    btn.textContent = 'Show';
  }
};

// Enter key support
$('name').addEventListener('keydown', e => {
  if (e.key === 'Enter') $('date').focus();
});
$('date').addEventListener('keydown', e => {
  if (e.key === 'Enter') addItem();
});

// Search input
$('searchBar').addEventListener('input', e => {
  searchQuery = e.target.value.trim();
  render();
});

// Filter tabs
function renderHomeCategoryFilters() {
  const containers = [$('homeCategoryFilters'), $('dockCategoryFilters')].filter(Boolean);
  if (containers.length === 0) return;

  const presentCats = [...new Set(items.map(i => detectCategory(i)))];
  const fallbackCats = ['Produce', 'Deli & Processed Meats', 'Dairy', 'Eggs', 'Meat & Poultry', 'Seafood', 'Desserts', 'Snacks'];
  const cats = [...presentCats];
  fallbackCats.forEach(c => {
    if (!cats.includes(c)) cats.push(c);
  });

  containers.forEach(container => {
    container.innerHTML = '';
    cats.forEach(cat => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-cat-pill' + (currentCategoryFilter === cat ? ' active' : '');
      btn.textContent = cat;
      btn.onclick = () => {
        currentCategoryFilter = (currentCategoryFilter === cat) ? '' : cat;
        updateFilterBarUI();
        render();
      };
      container.appendChild(btn);
    });
  });
  updateFilterBarUI();
}

function updateFilterBarUI() {
  const isAll = (currentFilter === 'all' && !currentCategoryFilter);
  [$('filterAllBtn'), $('dockFilterAllBtn')].forEach(b => {
    if (b) b.classList.toggle('active', isAll);
  });
  [$('filterToggleBtn'), $('dockFilterToggleBtn')].forEach(b => {
    if (b) b.classList.toggle('active', currentFilter !== 'all');
  });
  document.querySelectorAll('.status-filter-pill').forEach(p => {
    p.classList.toggle('active', p.dataset.status === currentFilter);
  });
}

[$('filterAllBtn'), $('dockFilterAllBtn')].forEach(btn => {
  if (!btn) return;
  btn.onclick = () => {
    currentFilter = 'all';
    currentCategoryFilter = '';
    updateFilterBarUI();
    render();
  };
});

[$('filterToggleBtn'), $('dockFilterToggleBtn')].forEach(btn => {
  if (!btn) return;
  btn.onclick = () => {
    const drawer = $('statusFilterDrawer');
    if (!drawer) return;
    const isHidden = drawer.classList.toggle('hidden');
    if ($('filterToggleBtn')) $('filterToggleBtn').setAttribute('aria-expanded', String(!isHidden));
  };
});

document.querySelectorAll('.status-filter-pill').forEach(pill => {
  pill.onclick = () => {
    const st = pill.dataset.status;
    currentFilter = (currentFilter === st) ? 'all' : st;
    updateFilterBarUI();
    render();
  };
});

// Initialization
initSettingsUI();
initPresets();
renderPantryStaples();
renderDietPrefs();
renderShoppingList();
updateImpactStatsUI();
showScreen('homeView');
load();

// 1:1 Pixel-Locked Smooth-Lerped Fixed Header (Zero CSS transition fighting, 120fps silky smooth!)
(() => {
  const header = $('homeStickyHeader');
  const inner = header?.querySelector('.home-sticky-inner');
  const spacer = $('homeHeaderSpacer');
  const greetBlock = $('homeGreetingBlock');
  const card = $('fridgeSummaryCard');
  const breakdown = $('summaryBreakdown');
  const amountLbl = $('summaryAmountLabel');
  const heading = $('homeSummaryHeading');
  const topGreet = $('topBarCompactGreet');
  if (!header || !inner || !spacer || !greetBlock || !card || !breakdown || !heading) return;

  let greetH = 0;
  let breakdownH = 0;
  let headingH = 0;
  let baseHeaderTop = 60;
  let curY = 0;
  let targetY = 0;
  let rafId = null;
  let lastFrameMs = 0;
  let followRafId = null;

  const desktopMql = window.matchMedia('(min-width: 860px) and (orientation: landscape)');
  const isDesktopLandscape = () => desktopMql.matches;

  const resetInlineForDesktop = () => {
    greetBlock.style.maxHeight = '';
    greetBlock.style.opacity = '';
    greetBlock.style.marginBottom = '';
    breakdown.style.maxHeight = '';
    breakdown.style.opacity = '';
    breakdown.style.marginTop = '';
    heading.style.maxHeight = '';
    heading.style.opacity = '';
    heading.style.marginBottom = '';
    inner.style.gap = '';
    card.style.padding = '';
    card.style.gap = '';
    card.style.borderRadius = '';
    header.style.transform = '';
    header.classList.remove('is-compact');
    if (amountLbl) {
      amountLbl.style.opacity = '';
      amountLbl.style.visibility = '';
    }
    if (topGreet) {
      topGreet.style.opacity = '0';
      topGreet.setAttribute('aria-hidden', 'true');
    }
  };

  const syncHeaderToSpacer = () => {
    if (isDesktopLandscape()) {
      header.style.transform = '';
      return 0;
    }
    const homeVisible = !$('homeView')?.classList.contains('hidden');
    if (!homeVisible) return 0;
    const spacerTop = spacer.getBoundingClientRect().top;
    const offset = Math.max(0, spacerTop - baseHeaderTop);
    header.style.transform = offset > 0.25 ? `translateY(${offset.toFixed(1)}px)` : '';
    return offset;
  };

  // Expose globally so Pull-to-Refresh can keep header pixel-locked to #list during pull & spring-back
  window._syncFridgeHeaderPull = (keepFollowingMs = 0) => {
    syncHeaderToSpacer();
    if (keepFollowingMs > 0) {
      const endAt = performance.now() + keepFollowingMs;
      const tick = () => {
        const off = syncHeaderToSpacer();
        if (performance.now() < endAt || off > 0.5) {
          followRafId = requestAnimationFrame(tick);
        } else {
          followRafId = null;
        }
      };
      if (followRafId) cancelAnimationFrame(followRafId);
      followRafId = requestAnimationFrame(tick);
    }
  };

  const renderAtScroll = scrollPx => {
    if (isDesktopLandscape()) {
      resetInlineForDesktop();
      return;
    }
    syncHeaderToSpacer();
    let rem = Math.max(0, scrollPx);

    // Phase 1: Greeting block + its 12px gap (1:1)
    const greetSpan = greetH + 12;
    const gUsed = Math.min(rem, greetSpan);
    rem -= gUsed;
    const gP = greetSpan > 0 ? gUsed / greetSpan : 1;
    const gVisH = Math.max(0, greetH - Math.min(gUsed, greetH));
    const gGapShrink = Math.max(0, gUsed - greetH);
    greetBlock.style.maxHeight = `${gVisH.toFixed(2)}px`;
    greetBlock.style.opacity = Math.max(0, 1 - gP * 1.25).toFixed(3);
    greetBlock.style.marginBottom = `${(-gGapShrink).toFixed(2)}px`;

    if (topGreet) {
      const tEase = Math.max(0, Math.min(1, (gP - 0.35) / 0.55));
      topGreet.style.opacity = tEase.toFixed(3);
      topGreet.style.transform = `translate3d(0, ${((1 - tEase) * 6).toFixed(2)}px, 0)`;
      topGreet.setAttribute('aria-hidden', String(tEase < 0.5));
    }

    // Phase 2: Stored Items legend + card vertical padding/gap (1:1)
    const cardPadShrinkMax = 10;
    const cardGapShrinkMax = 3;
    const bSpan = breakdownH + cardPadShrinkMax + cardGapShrinkMax;
    const bUsed = Math.min(rem, bSpan);
    rem -= bUsed;
    const bP = bSpan > 0 ? bUsed / bSpan : 1;

    const bVisH = Math.max(0, breakdownH - Math.min(bUsed, breakdownH));
    const extraCardUsed = Math.max(0, bUsed - breakdownH);
    const padShrink = Math.min(cardPadShrinkMax, extraCardUsed);
    const gapShrink = Math.max(0, extraCardUsed - cardPadShrinkMax);

    breakdown.style.maxHeight = `${bVisH.toFixed(2)}px`;
    breakdown.style.opacity = Math.max(0, 1 - bP * 1.35).toFixed(3);
    breakdown.style.marginTop = `${((1 - bP) * 2).toFixed(2)}px`;
    if (amountLbl) amountLbl.style.opacity = Math.max(0, 1 - bP * 1.5).toFixed(3);

    const padY = 15 - padShrink * 0.5;
    card.style.padding = `${padY.toFixed(2)}px 16px`;
    card.style.gap = `${(10 - gapShrink).toFixed(2)}px`;
    card.style.borderRadius = `${(22 - bP * 5).toFixed(2)}px`;

    // Phase 3: "How is My Fridge Doing?" heading + its 10px gap (1:1)
    const hSpan = headingH + 10;
    const hUsed = Math.min(rem, hSpan);
    const hP = hSpan > 0 ? hUsed / hSpan : 1;
    const hVisH = Math.max(0, headingH - Math.min(hUsed, headingH));
    const hGapShrink = Math.max(0, hUsed - headingH);
    heading.style.maxHeight = `${hVisH.toFixed(2)}px`;
    heading.style.opacity = Math.max(0, 1 - hP * 1.35).toFixed(3);
    heading.style.marginBottom = `${(-hGapShrink).toFixed(2)}px`;

    header.classList.toggle('is-compact', (gP + bP + hP) > 1.2);
  };

  const stepLerp = now => {
    rafId = null;
    const homeVisible = !$('homeView')?.classList.contains('hidden');
    if (!homeVisible) {
      if (topGreet) {
        topGreet.style.opacity = '0';
        topGreet.setAttribute('aria-hidden', 'true');
      }
      return;
    }

    targetY = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
    const dt = lastFrameMs ? Math.min(0.05, (now - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = now;

    // Frame-rate independent smooth exponential lerp (snappy yet silky on 60Hz/120Hz)
    const alpha = 1 - Math.exp(-28 * dt);
    curY += (targetY - curY) * alpha;
    if (Math.abs(targetY - curY) < 0.25) curY = targetY;

    renderAtScroll(curY);

    if (Math.abs(targetY - curY) >= 0.25) {
      rafId = requestAnimationFrame(stepLerp);
    } else {
      lastFrameMs = 0;
    }
  };

  const wakeLerp = () => {
    if (rafId === null) {
      rafId = requestAnimationFrame(stepLerp);
    }
  };

  const measureExpanded = () => {
    if (isDesktopLandscape()) {
      resetInlineForDesktop();
      return;
    }
    const homeVisible = !$('homeView')?.classList.contains('hidden');
    if (!homeVisible) return;
    greetBlock.style.maxHeight = '';
    greetBlock.style.opacity = '';
    greetBlock.style.marginBottom = '';
    breakdown.style.maxHeight = '';
    breakdown.style.opacity = '';
    breakdown.style.marginTop = '';
    heading.style.maxHeight = '';
    heading.style.opacity = '';
    heading.style.marginBottom = '';
    inner.style.gap = '12px';
    card.style.padding = '15px 18px';
    card.style.gap = '10px';
    card.style.borderRadius = '22px';

    greetH = greetBlock.scrollHeight || 96;
    breakdownH = breakdown.scrollHeight || 136;
    headingH = heading.scrollHeight || 30;
    baseHeaderTop = parseFloat(getComputedStyle(header).top) || 60;
    spacer.style.height = `${header.offsetHeight}px`;

    curY = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
    targetY = curY;
    renderAtScroll(curY);
  };

  window._syncFridgeHeaderState = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameMs = 0;
    if (isDesktopLandscape()) {
      resetInlineForDesktop();
      return;
    }
    if (!greetH || !breakdownH) {
      measureExpanded();
      return;
    }
    curY = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
    targetY = curY;
    renderAtScroll(curY);
  };

  window.addEventListener('scroll', () => {
    if (isDesktopLandscape()) return;
    syncHeaderToSpacer();
    wakeLerp();
  }, { passive: true });
  window.addEventListener('resize', () => requestAnimationFrame(measureExpanded), { passive: true });
  if (desktopMql.addEventListener) {
    desktopMql.addEventListener('change', () => requestAnimationFrame(measureExpanded));
  }

  // Lock orientation to portrait on mobile touch devices where supported (Android PWA)
  try {
    if (window.matchMedia('(pointer: coarse)').matches && screen.orientation && typeof screen.orientation.lock === 'function') {
      screen.orientation.lock('portrait').catch(() => {});
    }
  } catch (_) {}

  card.addEventListener('click', () => {
    if ((window.scrollY || 0) > 40) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  requestAnimationFrame(measureExpanded);
})();

// Recipes Scroll-to-Top-Search + Global Floating Back-to-Top Button
(() => {
  const backBtn = $('backToTopBtn');
  const recipeSearchWrap = document.querySelector('.recipe-search-pill-wrap');

  const updateScrollWidgets = () => {
    const y = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
    const onRecipes = document.body.classList.contains('screen-recipes');

    if (backBtn) {
      backBtn.classList.toggle('visible', onRecipes && y > 180);
    }

    if (onRecipes) {
      const passedSearch = recipeSearchWrap
        ? recipeSearchWrap.getBoundingClientRect().bottom < 68
        : y > 88;
      document.body.classList.toggle('recipes-scrolled', passedSearch);
      if (!passedSearch && $('topBar')?.classList.contains('search-open')) {
        $('topBar').classList.remove('search-open');
      }
    } else {
      document.body.classList.remove('recipes-scrolled');
    }
  };

  if (backBtn) {
    backBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  window.addEventListener('scroll', updateScrollWidgets, { passive: true });
  window.addEventListener('resize', updateScrollWidgets, { passive: true });
  updateScrollWidgets();
})();

// Pull-to-Refresh (never blocks native Safari/Chrome PTR, also works in iOS standalone PWA)
(() => {
  const ptr = $('ptrIndicator');
  const ptrText = $('ptrText');
  const stickyHeader = $('homeStickyHeader');
  if (!ptr || !ptrText) return;

  const THRESHOLD = 60;
  const MAX_PULL = 90;
  let startY = 0;
  let startX = 0;
  let pulling = false;
  let pullDist = 0;
  let isRefreshing = false;

  const syncStickyPull = (_px, animate = false) => {
    if (window._syncFridgeHeaderPull) {
      window._syncFridgeHeaderPull(animate ? 420 : 0);
    }
  };

  const resetPtr = () => {
    pulling = false;
    pullDist = 0;
    ptr.classList.remove('pulling', 'ready', 'visible', 'refreshing');
    ptr.style.height = '0px';
    ptrText.textContent = 'Pull to refresh';
    syncStickyPull(0, true);
  };

  document.addEventListener('touchstart', e => {
    if (isRefreshing || e.touches.length !== 1) return;
    if (window.scrollY > 2) return;
    if ($('addView')?.classList.contains('open') || $('recipeDetailCard')?.classList.contains('open')) return;
    if (e.target.closest('.floating-navbar, .add-bottom-sheet, .recipe-detail-sheet, input, select, textarea')) return;

    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
    pulling = true;
    pullDist = 0;
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (!pulling || isRefreshing || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - startY;
    const dx = Math.abs(e.touches[0].clientX - startX);

    if (dy <= 0 || dx > dy * 1.2 || window.scrollY > 2) {
      if (pullDist === 0) pulling = false;
      return;
    }

    // Never call preventDefault() so native Safari/Chrome pull-to-refresh stays 100% enabled!
    pullDist = Math.min(MAX_PULL, dy * 0.55);
    ptr.classList.add('pulling', 'visible');
    ptr.style.height = `${Math.round(pullDist)}px`;
    syncStickyPull(pullDist, false);

    if (pullDist >= THRESHOLD) {
      ptr.classList.add('ready');
      ptrText.textContent = 'Release to refresh';
    } else {
      ptr.classList.remove('ready');
      ptrText.textContent = 'Pull to refresh';
    }
  }, { passive: true });

  document.addEventListener('touchend', async () => {
    if (!pulling || isRefreshing) return;
    pulling = false;
    ptr.classList.remove('pulling');

    if (pullDist >= THRESHOLD) {
      isRefreshing = true;
      ptr.classList.remove('ready');
      ptr.classList.add('refreshing', 'visible');
      ptr.style.height = '48px';
      ptrText.textContent = 'Refreshing...';
      syncStickyPull(48, true);
      try {
        await load();
      } catch (_) {}
      setTimeout(() => {
        isRefreshing = false;
        resetPtr();
      }, 300);
    } else {
      resetPtr();
    }
  }, { passive: true });

  document.addEventListener('touchcancel', () => {
    if (!isRefreshing) resetPtr();
  }, { passive: true });
})();

// Poll GitHub every 5 seconds & when tab gains focus so Arduino deletions sync live
setInterval(silentSync, 5000);
window.addEventListener('focus', silentSync);

// ==========================================
// Phone Notifications (Meal-Timed Rules, Native Web Push, Badges & Granular Controls)
// ==========================================
const VAPID_PUBLIC_KEY = 'BN8VQfPk51RPgeTv061AVICVkTKNkRB_PoJgRGUk4AYg6obzPMq6WsRa1TqK7EOCZM_u1hKuDqVmjYzqRUqT6Ik';

let swRegistration = null;
let currentPushSubscription = null;
let notifEnabled = localStorage.getItem('sa_notif_enabled') === 'true';

const DEFAULT_NOTIF_PREFS = {
  urgent: true,
  recipes: true,
  digest: true,
  quietHours: true
};

let notifPrefs = { ...DEFAULT_NOTIF_PREFS };
try {
  const savedPrefs = JSON.parse(localStorage.getItem('sa_notif_prefs') || 'null');
  if (savedPrefs && typeof savedPrefs === 'object') {
    notifPrefs = { ...DEFAULT_NOTIF_PREFS, ...savedPrefs };
  }
} catch (_) {}

let notifSnoozeUntil = parseInt(localStorage.getItem('sa_notif_snooze_until') || '0', 10) || 0;
let dismissedBannerFingerprint = sessionStorage.getItem('sa_dismissed_banner_fp') || '';
const quickRecipeCache = new Map();

function saveNotifPrefs() {
  localStorage.setItem('sa_notif_prefs', JSON.stringify(notifPrefs));
}

function isNotificationsSnoozed() {
  if (!notifSnoozeUntil) return false;
  if (Date.now() >= notifSnoozeUntil) {
    notifSnoozeUntil = 0;
    localStorage.removeItem('sa_notif_snooze_until');
    return false;
  }
  return true;
}

function setNotificationSnooze(mode) {
  if (mode === '0' || mode === 0) {
    notifSnoozeUntil = 0;
    localStorage.removeItem('sa_notif_snooze_until');
    showToast('Notifications resumed', 'info');
  } else if (mode === 'tomorrow') {
    const next = new Date();
    next.setDate(next.getDate() + 1);
    next.setHours(6, 30, 0, 0);
    notifSnoozeUntil = next.getTime();
    localStorage.setItem('sa_notif_snooze_until', String(notifSnoozeUntil));
    showToast('Alerts muted until tomorrow at 6:30 AM', 'info');
  } else {
    const hours = Math.max(1, parseInt(mode, 10) || 4);
    notifSnoozeUntil = Date.now() + hours * 3600 * 1000;
    localStorage.setItem('sa_notif_snooze_until', String(notifSnoozeUntil));
    showToast(`Alerts snoozed for ${hours} hours`, 'info');
  }
  updateNotificationsUI();
}

function isInQuietHours(now = new Date()) {
  if (!notifPrefs.quietHours) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  return mins >= 22 * 60 || mins < 6 * 60 + 30;
}

function getMealWindowLabel(now = new Date()) {
  const h = now.getHours();
  if (h < 10) return 'Breakfast prep';
  if (h < 15) return 'Lunch prep';
  return 'Dinner prep';
}

function clearNativeAppBadge() {
  try {
    if ('clearAppBadge' in navigator && typeof navigator.clearAppBadge === 'function') {
      navigator.clearAppBadge().catch(() => {});
    }
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_BADGE' });
    }
  } catch (_) {}
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isIosDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalonePwa() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

async function registerSpoilerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    swRegistration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    await navigator.serviceWorker.ready;
    return swRegistration;
  } catch (err) {
    console.warn('Service worker registration failed:', err);
    return null;
  }
}

async function ensurePushSubscription() {
  const reg = swRegistration || (await registerSpoilerServiceWorker());
  if (!reg || !('pushManager' in reg)) return null;
  try {
    let sub = await reg.pushManager.getSubscription();
    if (!sub && Notification.permission === 'granted') {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
      });
    }
    currentPushSubscription = sub;
    updateNotificationsUI();
    return sub;
  } catch (err) {
    console.warn('PushManager subscribe failed:', err);
    return null;
  }
}

async function fetchQuickRecipeForIngredient(ingredientName) {
  const clean = String(ingredientName || '').trim();
  if (!clean) return null;
  const cacheKey = clean.toLowerCase();
  if (quickRecipeCache.has(cacheKey)) return quickRecipeCache.get(cacheKey);

  const normalized = (typeof normalizeIngredientKey === 'function' ? normalizeIngredientKey(clean) : cacheKey) || cacheKey;
  const searchTerms = Array.from(new Set([clean, normalized])).filter(Boolean);

  for (const term of searchTerms) {
    try {
      const r = await fetch(`${MEALDB_API}/filter.php?i=${encodeURIComponent(term)}`);
      if (r.ok) {
        const data = await r.json();
        if (Array.isArray(data?.meals) && data.meals.length > 0) {
          const meal = data.meals[0];
          const recInfo = { id: `mdb_${meal.idMeal}`, name: meal.strMeal };
          quickRecipeCache.set(cacheKey, recInfo);
          return recInfo;
        }
      }
    } catch (_) {}
  }

  try {
    const r2 = await fetch(`${MEALDB_API}/search.php?s=${encodeURIComponent(searchTerms[0])}`);
    if (r2.ok) {
      const data2 = await r2.json();
      if (Array.isArray(data2?.meals) && data2.meals.length > 0) {
        const meal = data2.meals[0];
        const recInfo = { id: `mdb_${meal.idMeal}`, name: meal.strMeal };
        quickRecipeCache.set(cacheKey, recInfo);
        return recInfo;
      }
    }
  } catch (_) {}

  quickRecipeCache.set(cacheKey, null);
  return null;
}

async function showPhoneNotification(title, body, optionsExtra = {}) {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    return false;
  }
  const options = {
    body,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: optionsExtra.tag || 'spoiler-alert-meal',
    renotify: true,
    data: {
      url: optionsExtra.url || './',
      tab: optionsExtra.tab || 'home',
      filter: optionsExtra.filter || '',
      ingredient: optionsExtra.ingredient || '',
      recipeId: optionsExtra.recipeId || '',
      recipeName: optionsExtra.recipeName || ''
    }
  };
  try {
    const reg = swRegistration || (await navigator.serviceWorker?.getRegistration?.('./'));
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, options);
      return true;
    }
  } catch (_) {}

  try {
    new Notification(title, options);
    return true;
  } catch (_) {
    return false;
  }
}

function getUrgentFridgeSnapshot() {
  const expired = [];
  const danger = [];
  const alert = [];

  items.forEach(item => {
    const d = getDaysRemaining(item.expiry);
    if (d < 0) expired.push({ ...item, days: d });
    else if (d <= 1) danger.push({ ...item, days: d });
    else if (d <= 3) alert.push({ ...item, days: d });
  });

  // Prioritize Danger (still cookable!) for recipe recommendations, then Alert, then Expired
  const cookTarget = danger[0] || alert[0] || null;
  return { expired, danger, alert, cookTarget };
}

function renderCriticalInAppBanner(customAlert = null) {
  const banner = $('criticalAlertBanner');
  const titleEl = $('criticalBannerTitle');
  const descEl = $('criticalBannerDesc');
  const recipeBtn = $('criticalBannerRecipeBtn');
  const filterBtn = $('criticalBannerFilterBtn');
  if (!banner || !titleEl || !descEl) return;

  if (customAlert) {
    banner.classList.remove('hidden', 'is-warning');
    if (customAlert.urgency === 'warning') banner.classList.add('is-warning');
    titleEl.textContent = customAlert.title || 'Fridge update';
    descEl.textContent = customAlert.body || '';
    banner.dataset.ingredient = customAlert.ingredient || '';
    banner.dataset.recipeId = customAlert.recipeId || '';
    banner.dataset.filter = customAlert.filter || 'danger';
    if (recipeBtn) {
      recipeBtn.classList.toggle('hidden', !customAlert.ingredient && !customAlert.recipeId);
      recipeBtn.textContent = customAlert.recipeName ? `Open ${customAlert.recipeName}` : 'Open Recipe';
    }
    if (filterBtn) filterBtn.textContent = customAlert.filter === 'expired' ? 'View Expired' : 'View Urgent';
    return;
  }

  const snap = getUrgentFridgeSnapshot();
  const urgentCount = snap.expired.length + snap.danger.length;
  if (urgentCount === 0 || !notifPrefs.urgent) {
    banner.classList.add('hidden');
    return;
  }

  const fp = `${toLocalIsoDate(new Date())}|${snap.expired.map(i => i.name).join(',')}|${snap.danger.map(i => i.name).join(',')}`;
  if (dismissedBannerFingerprint === fp) {
    banner.classList.add('hidden');
    return;
  }

  banner.dataset.fp = fp;
  banner.classList.remove('hidden', 'is-warning');

  const leadItem = snap.danger[0] || snap.expired[0];
  const isExpiredOnly = snap.danger.length === 0 && snap.expired.length > 0;
  const mealLabel = getMealWindowLabel();

  if (isExpiredOnly) {
    titleEl.textContent = `${snap.expired.length} expired item${snap.expired.length === 1 ? '' : 's'} to clear`;
    descEl.textContent = `${snap.expired.slice(0, 2).map(i => i.name).join(', ')} passed its date. Remove to keep your fridge fresh.`;
    banner.dataset.ingredient = '';
    banner.dataset.filter = 'expired';
    if (recipeBtn) recipeBtn.classList.add('hidden');
    if (filterBtn) filterBtn.textContent = 'Review Expired';
  } else {
    const timing = leadItem.days === 0 ? 'today' : 'tomorrow';
    titleEl.textContent = `${mealLabel}: Use ${leadItem.name} ${timing}`;
    const extraCount = urgentCount - 1;
    const extraNote = extraCount > 0 ? ` (+${extraCount} more urgent)` : '';
    descEl.textContent = `${leadItem.name} expires ${timing}${extraNote}. Cook it now to avoid waste.`;
    banner.dataset.ingredient = leadItem.name;
    banner.dataset.filter = 'danger';
    if (recipeBtn) {
      recipeBtn.classList.remove('hidden');
      recipeBtn.textContent = `Cook with ${leadItem.name}`;
    }
    if (filterBtn) filterBtn.textContent = 'View Urgent';

    // Enrich asynchronously with a real recipe idea if Recipes category is enabled
    banner.dataset.recipeId = '';
    if (notifPrefs.recipes) {
      fetchQuickRecipeForIngredient(leadItem.name).then(recInfo => {
        if (recInfo && recInfo.name && banner.dataset.fp === fp && !banner.classList.contains('hidden')) {
          descEl.textContent = `${leadItem.name} expires ${timing}${extraNote}. Idea: try ${recInfo.name}.`;
          banner.dataset.recipeId = recInfo.id || '';
          if (recipeBtn) recipeBtn.textContent = `Open ${recInfo.name}`;
        }
      });
    }
  }
}

function handleNotificationNavigation(payload = {}) {
  const tab = payload.tab || '';
  const ingredient = payload.ingredient || '';
  const recipeId = payload.recipeId || '';
  const filter = payload.filter || '';

  clearNativeAppBadge();

  if (tab === 'recipes' || recipeId || ingredient) {
    showScreen('recipesView');
    if (ingredient) {
      selectedPantryQueries = [ingredient];
      selectedPantryQuery = ingredient;
      if ($('recipeQuery')) $('recipeQuery').value = ingredient;
      renderPantryChips();
      if (typeof searchRecipes === 'function') {
        searchRecipes([ingredient]);
      }
    }
    if (recipeId && typeof openRecipeDetail === 'function') {
      setTimeout(() => openRecipeDetail(recipeId), 150);
    }
    return;
  }

  showScreen('homeView');
  if (filter && ['expired', 'danger', 'warn', 'safe', 'all'].includes(filter)) {
    currentFilter = filter;
    currentCategoryFilter = '';
    render();
    showToast(`Filtered to ${filter} items`, 'info');
  }
}

async function checkAndNotifyExpiringItems(force = false) {
  // Always update the persistent in-app banner & clear native badge while actively viewing
  renderCriticalInAppBanner();
  if (document.visibilityState === 'visible') {
    clearNativeAppBadge();
  }

  // Respect user controls: mute/snooze, quiet hours, and do NOT spam OS push while actively viewing the app
  if (!force) {
    if (!notifEnabled || isNotificationsSnoozed() || isInQuietHours()) return;
    if (document.visibilityState === 'visible') return;
  }

  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const snap = getUrgentFridgeSnapshot();
  const hasUrgent = notifPrefs.urgent && (snap.expired.length > 0 || snap.danger.length > 0);
  const hasDigest = notifPrefs.digest && snap.alert.length > 0;
  if (!hasUrgent && !hasDigest) return;

  const mealLabel = getMealWindowLabel();
  const target = snap.cookTarget;
  let recInfo = null;
  if (target && notifPrefs.recipes) {
    recInfo = await fetchQuickRecipeForIngredient(target.name);
  }
  const recipeName = recInfo ? recInfo.name : '';
  const recipeId = recInfo ? recInfo.id : '';

  let title = `${mealLabel}: Check your fridge`;
  let body = '';
  let tab = 'home';
  let filter = 'danger';
  let ingredient = '';

  if (snap.danger.length > 0 && notifPrefs.urgent) {
    const first = snap.danger[0];
    const when = first.days === 0 ? 'today' : 'tomorrow';
    title = `${mealLabel}: Use ${first.name} ${when}`;
    body = `Expires ${when}. Tap to view urgent items.`;
    tab = 'home';
    filter = 'danger';
  } else if (snap.expired.length > 0 && notifPrefs.urgent) {
    title = `${snap.expired.length} expired item${snap.expired.length === 1 ? '' : 's'} to clear`;
    body = `${snap.expired.slice(0, 2).map(i => i.name).join(', ')} passed its date. Tap to review.`;
    tab = 'home';
    filter = 'expired';
  } else if (hasDigest) {
    const first = snap.alert[0];
    title = `${mealLabel}: Plan ahead for ${first.name}`;
    body = `${snap.alert.length} item(s) expiring in 2–3 days. Tap to review.`;
    tab = 'home';
    filter = 'warn';
  }

  const fp = `${toLocalIsoDate(new Date())}|${mealLabel}|${title}`;
  const lastKey = localStorage.getItem('sa_notif_last_key') || '';
  if (!force && lastKey === fp) return;

  const sent = await showPhoneNotification(title, body, {
    tag: 'spoiler-alert-expiry',
    tab,
    filter,
    url: `./?tab=home&filter=${filter}`
  });
  if (sent) {
    localStorage.setItem('sa_notif_last_key', fp);
    if (target && recipeName && notifPrefs.recipes) {
      await showPhoneNotification(
        `${mealLabel} recipe: ${recipeName}`,
        `Uses ${target.name} from your fridge — tap to open the recipe.`,
        {
          tag: 'spoiler-alert-recipe',
          tab: 'recipes',
          ingredient: target.name,
          recipeId,
          recipeName,
          url: `./?tab=recipes&recipeId=${encodeURIComponent(recipeId)}&ingredient=${encodeURIComponent(target.name)}`
        }
      );
    }
  }
}

function updateNotificationsUI() {
  const pill = $('notifStatusPill');
  const toggleBtn = $('notifToggleBtn');
  const iosBanner = $('notifIosBanner');
  const pushBadge = $('pushSubStatusBadge');
  const snoozeLabel = $('notifSnoozeLabel');

  document.querySelectorAll('.notif-cat-toggle').forEach(btn => {
    const key = btn.dataset.notifCat;
    const isOn = Boolean(notifPrefs[key]);
    btn.classList.toggle('active', isOn);
    btn.setAttribute('aria-pressed', String(isOn));
  });

  const snoozed = isNotificationsSnoozed();
  document.querySelectorAll('.notif-snooze-chip').forEach(chip => {
    const mode = chip.dataset.snooze;
    const isActive = (!snoozed && mode === '0') || (snoozed && mode !== '0' && (
      (mode === '4' && (notifSnoozeUntil - Date.now()) <= 4.5 * 3600 * 1000) ||
      (mode === 'tomorrow' && (notifSnoozeUntil - Date.now()) > 4.5 * 3600 * 1000)
    ));
    chip.classList.toggle('active', isActive);
  });

  if (snoozeLabel) {
    if (snoozed) {
      const until = new Date(notifSnoozeUntil);
      const timeStr = until.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      snoozeLabel.textContent = `Muted until ${timeStr}`;
    } else if (isInQuietHours()) {
      snoozeLabel.textContent = 'Quiet hours active';
    } else {
      snoozeLabel.textContent = 'Active now';
    }
  }

  const needsIosInstall = isIosDevice() && !isStandalonePwa();
  if (iosBanner) {
    iosBanner.classList.toggle('hidden', !needsIosInstall);
  }

  const supported = 'Notification' in window;
  const perm = supported ? Notification.permission : 'unsupported';

  if (pill) {
    pill.classList.remove('is-active', 'is-warn', 'is-blocked');
    if (needsIosInstall) {
      pill.textContent = 'Add to Home Screen';
      pill.classList.add('is-warn');
    } else if (!supported) {
      pill.textContent = 'Unsupported';
      pill.classList.add('is-warn');
    } else if (perm === 'denied') {
      pill.textContent = 'Blocked';
      pill.classList.add('is-blocked');
    } else if (snoozed) {
      pill.textContent = 'Snoozed';
      pill.classList.add('is-warn');
    } else if (perm === 'granted' && notifEnabled) {
      pill.textContent = 'Active';
      pill.classList.add('is-active');
    } else {
      pill.textContent = 'Off';
    }
  }

  if (toggleBtn) {
    toggleBtn.textContent = (perm === 'granted' && notifEnabled)
      ? 'Disable Phone Alerts'
      : 'Enable Phone Alerts';
  }

  if (pushBadge) {
    pushBadge.classList.toggle('is-ready', Boolean(currentPushSubscription));
    pushBadge.textContent = currentPushSubscription ? 'Ready' : 'Tap Enable first';
  }
}

async function togglePhoneNotifications() {
  if (isIosDevice() && !isStandalonePwa()) {
    showToast('Add Spoiler Alert to your iPhone Home Screen first', 'warning');
    updateNotificationsUI();
    return;
  }
  if (!('Notification' in window)) {
    showToast('This browser does not support notifications', 'error');
    return;
  }

  if (notifEnabled && Notification.permission === 'granted') {
    notifEnabled = false;
    localStorage.setItem('sa_notif_enabled', 'false');
    updateNotificationsUI();
    showToast('Phone alerts paused', 'info');
    return;
  }

  let perm = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }

  if (perm !== 'granted') {
    notifEnabled = false;
    localStorage.setItem('sa_notif_enabled', 'false');
    updateNotificationsUI();
    showToast('Notifications blocked — allow them in phone Settings', 'error');
    return;
  }

  await registerSpoilerServiceWorker();
  await ensurePushSubscription();
  notifEnabled = true;
  localStorage.setItem('sa_notif_enabled', 'true');
  updateNotificationsUI();
  showToast('Meal-time phone alerts enabled!', 'success');
}

async function sendTestPhoneNotification() {
  if (isIosDevice() && !isStandalonePwa()) {
    showToast('Open Spoiler Alert from your iPhone Home Screen first', 'warning');
    return;
  }
  if (!('Notification' in window)) {
    showToast('Notifications are not supported on this browser', 'error');
    return;
  }
  if (Notification.permission !== 'granted') {
    await togglePhoneNotifications();
    if (Notification.permission !== 'granted') return;
  }

  const snap = getUrgentFridgeSnapshot();
  const mealLabel = getMealWindowLabel();
  const target = snap.cookTarget || items[0] || null;
  let recInfo = null;
  if (target && notifPrefs.recipes) {
    recInfo = await fetchQuickRecipeForIngredient(target.name);
  }

  // Send separate expiry alert + recipe recommendation (just like the meal-time schedule)
  let sentAny = false;
  if (snap.danger.length > 0) {
    const first = snap.danger[0];
    const when = first.days === 0 ? 'today' : 'tomorrow';
    sentAny = await showPhoneNotification(
      `${mealLabel}: Use ${first.name} ${when}`,
      `${first.name} expires ${when}. Tap to view urgent items.`,
      {
        tag: 'spoiler-alert-test-expiry',
        tab: 'home',
        filter: 'danger',
        url: './?tab=home&filter=danger'
      }
    );
  } else if (snap.expired.length > 0) {
    sentAny = await showPhoneNotification(
      `${snap.expired.length} expired item${snap.expired.length === 1 ? '' : 's'} to clear`,
      `${snap.expired.slice(0, 2).map(i => i.name).join(', ')} passed its date. Tap to review.`,
      {
        tag: 'spoiler-alert-test-expiry',
        tab: 'home',
        filter: 'expired',
        url: './?tab=home&filter=expired'
      }
    );
  }

  if (target && recInfo && recInfo.name) {
    const okRecipe = await showPhoneNotification(
      `${mealLabel} recipe: ${recInfo.name}`,
      `Uses ${target.name} from your fridge — tap to open the recipe.`,
      {
        tag: 'spoiler-alert-test-recipe',
        tab: 'recipes',
        ingredient: target.name,
        recipeId: recInfo.id || '',
        recipeName: recInfo.name,
        url: `./?tab=recipes&recipeId=${encodeURIComponent(recInfo.id || '')}&ingredient=${encodeURIComponent(target.name)}`
      }
    );
    sentAny = sentAny || okRecipe;
  } else if (!sentAny) {
    sentAny = await showPhoneNotification(
      `${mealLabel}: All fridge items are fresh`,
      'Nothing urgent right now — we will only ping when food needs attention.',
      { tag: 'spoiler-alert-test', tab: 'home', filter: 'all' }
    );
  }

  if (sentAny) {
    showToast('Test meal alerts sent!', 'success');
  } else {
    showToast('Could not show notification — check phone settings', 'error');
  }
}

async function copyPushSubscriptionToClipboard() {
  if (isIosDevice() && !isStandalonePwa()) {
    showToast('Open Spoiler Alert from your iPhone Home Screen first', 'warning');
    return;
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    await togglePhoneNotifications();
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
  }

  const sub = currentPushSubscription || (await ensurePushSubscription());
  if (!sub) {
    showToast('Push subscription unavailable on this browser', 'error');
    return;
  }

  const json = JSON.stringify(sub.toJSON ? sub.toJSON() : sub);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(json);
    } else {
      const ta = document.createElement('textarea');
      ta.value = json;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast('Device Push Key copied!', 'success');
  } catch (_) {
    window.prompt('Copy your Device Push Key:', json);
  }
}

function handleLaunchDeepLink() {
  try {
    const params = new URLSearchParams(window.location.search);
    const snooze = params.get('snooze');
    const tab = params.get('tab');
    const ingredient = params.get('ingredient');
    const recipeId = params.get('recipeId');
    const filter = params.get('filter');

    if (snooze) {
      setNotificationSnooze(snooze);
    }
    if (tab || ingredient || recipeId || filter) {
      setTimeout(() => handleNotificationNavigation({ tab, ingredient, recipeId, filter }), 350);
    }
    if (snooze || tab || ingredient || recipeId || filter) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  } catch (_) {}
}

function initNotificationsUI() {
  registerSpoilerServiceWorker().then(() => {
    if ('Notification' in window && Notification.permission === 'granted') {
      ensurePushSubscription();
    }
    clearNativeAppBadge();
  });

  // Listen for Service Worker deep-links & foreground push banners
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      const msg = event.data || {};
      if (msg.type === 'NAVIGATE_NOTIFICATION') {
        handleNotificationNavigation(msg.payload || {});
      } else if (msg.type === 'IN_APP_PUSH_ALERT') {
        renderCriticalInAppBanner(msg.payload || {});
      } else if (msg.type === 'SNOOZE_NOTIFICATIONS') {
        setNotificationSnooze(msg.hours || 4);
      }
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      clearNativeAppBadge();
    }
  });

  const toggleBtn = $('notifToggleBtn');
  if (toggleBtn) toggleBtn.addEventListener('click', togglePhoneNotifications);

  const testBtn = $('notifTestBtn');
  if (testBtn) testBtn.addEventListener('click', sendTestPhoneNotification);

  const copyBtn = $('copyPushSubBtn');
  if (copyBtn) copyBtn.addEventListener('click', copyPushSubscriptionToClipboard);

  document.querySelectorAll('.notif-cat-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.notifCat;
      if (!key) return;
      notifPrefs[key] = !notifPrefs[key];
      saveNotifPrefs();
      updateNotificationsUI();
      renderCriticalInAppBanner();
    });
  });

  document.querySelectorAll('.notif-snooze-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      setNotificationSnooze(chip.dataset.snooze || '0');
    });
  });

  // Critical banner action buttons
  const banner = $('criticalAlertBanner');
  const recipeBtn = $('criticalBannerRecipeBtn');
  const filterBtn = $('criticalBannerFilterBtn');
  const closeBtn = $('criticalBannerCloseBtn');

  if (recipeBtn) {
    recipeBtn.addEventListener('click', () => {
      const ing = banner?.dataset.ingredient || '';
      const recId = banner?.dataset.recipeId || '';
      handleNotificationNavigation({ tab: 'recipes', ingredient: ing, recipeId: recId });
    });
  }
  if (filterBtn) {
    filterBtn.addEventListener('click', () => {
      const flt = banner?.dataset.filter || 'danger';
      handleNotificationNavigation({ tab: 'home', filter: flt });
    });
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      if (banner) {
        dismissedBannerFingerprint = banner.dataset.fp || 'dismissed';
        sessionStorage.setItem('sa_dismissed_banner_fp', dismissedBannerFingerprint);
        banner.classList.add('hidden');
      }
    });
  }

  updateNotificationsUI();
  handleLaunchDeepLink();
}

initNotificationsUI();
