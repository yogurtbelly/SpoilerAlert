// Spoiler Alert - Service Worker for Native PWA Web Push & Smart Notification Rules
const SW_VERSION = 'sa-sw-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

async function syncNativeBadge(count) {
  try {
    if (!self.navigator) return;
    if (count > 0 && typeof self.navigator.setAppBadge === 'function') {
      await self.navigator.setAppBadge(count);
    } else if (typeof self.navigator.clearAppBadge === 'function') {
      await self.navigator.clearAppBadge();
    }
  } catch (_) {}
}

// Allow the web app to clear/sync native badges as soon as the user views items
self.addEventListener('message', event => {
  const msg = event.data || {};
  if (msg.type === 'CLEAR_BADGE') {
    event.waitUntil(syncNativeBadge(0));
  } else if (msg.type === 'SET_BADGE') {
    event.waitUntil(syncNativeBadge(Number(msg.count) || 0));
  }
});

// Actionable notification tap: deep-link directly to recipe or expiring items
self.addEventListener('notificationclick', event => {
  const data = (event.notification && event.notification.data) || {};
  const action = event.action || '';
  event.notification.close();

  event.waitUntil((async () => {
    await syncNativeBadge(0);

    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });

    if (action === 'snooze') {
      if (clients.length > 0) {
        clients[0].postMessage({ type: 'SNOOZE_NOTIFICATIONS', hours: 4 });
        return;
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow('./?snooze=4');
      }
      return;
    }

    const targetUrl = (action === 'cook' && data.recipeUrl) ? data.recipeUrl : (data.url || './');

    for (const client of clients) {
      if ('focus' in client) {
        await client.focus();
        client.postMessage({
          type: 'NAVIGATE_NOTIFICATION',
          payload: {
            url: targetUrl,
            tab: data.tab || '',
            filter: data.filter || '',
            ingredient: data.ingredient || '',
            recipeId: data.recipeId || '',
            recipeName: data.recipeName || ''
          }
        });
        return;
      }
    }

    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});

// Native Web Push handler: suppress OS push if user is actively viewing the app
self.addEventListener('push', event => {
  let payload = {
    title: 'Spoiler Alert',
    body: 'Check your fridge — items need attention.',
    tag: 'spoiler-alert-meal',
    url: './?tab=home&filter=danger',
    tab: 'home',
    filter: 'danger',
    ingredient: '',
    recipeId: '',
    recipeName: '',
    urgency: 'warning',
    badgeCount: 1
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch (_) {
    if (event.data) payload.body = event.data.text();
  }

  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const activeClient = clients.find(c => c.visibilityState === 'visible' && c.focused);

    // Delay/suppress noisy OS lock-screen push if user is already viewing the app
    if (activeClient) {
      activeClient.postMessage({
        type: 'IN_APP_PUSH_ALERT',
        payload
      });
      await syncNativeBadge(0);
      return;
    }

    await syncNativeBadge(Number(payload.badgeCount) || 0);

    const actions = [];
    if (payload.recipeId || payload.ingredient) {
      actions.push({ action: 'cook', title: 'Open Recipe' });
    } else {
      actions.push({ action: 'open', title: 'Open Fridge' });
    }
    actions.push({ action: 'snooze', title: 'Snooze 4h' });

    const recipeUrl = payload.recipeId
      ? `./?tab=recipes&recipeId=${encodeURIComponent(payload.recipeId)}&ingredient=${encodeURIComponent(payload.ingredient || '')}`
      : (payload.ingredient ? `./?tab=recipes&ingredient=${encodeURIComponent(payload.ingredient)}` : './');

    await self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: payload.tag || 'spoiler-alert-meal',
      renotify: true,
      requireInteraction: payload.urgency === 'critical',
      actions,
      data: {
        url: payload.url || './',
        recipeUrl,
        tab: payload.tab || 'home',
        filter: payload.filter || '',
        ingredient: payload.ingredient || '',
        recipeId: payload.recipeId || '',
        recipeName: payload.recipeName || '',
        urgency: payload.urgency || 'warning'
      }
    });
  })());
});
