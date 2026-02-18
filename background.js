// Background Service Worker - Birden fazla site için değişiklik kontrolü

const CHECK_INTERVAL = 10; // dakika

// Site tanımları - her site için farklı kontrol mantığı
const SITE_DEFINITIONS = {

  paribucineverse: {
    id: 'paribucineverse',
    name: 'Paribu Cineverse Bilet Tarihi',
    url: 'https://www.paribucineverse.com/sinemalar/ankamall',
    checkFunction: checkParibuCineverse,
    enabled: true,
    hasConfig: true // Bu site için config alanı var
  }
};

// Eklenti yüklendiğinde
chrome.runtime.onInstalled.addListener(async () => {
  console.log('Multi-Site Kontrol eklentisi yüklendi');


  // Mevcut sites verisini al
  const storage = await chrome.storage.local.get(['sites']);
  let sites = storage.sites || {};

  // KlassGame varsa sil (artık desteklenmiyor)
  if (sites.klassgame) {
    delete sites.klassgame;
  }

  // Site tanımlarını kontrol et ve eksikleri ekle
  Object.keys(SITE_DEFINITIONS).forEach(key => {
    if (!sites[key]) {
      const site = SITE_DEFINITIONS[key];
      sites[site.id] = {
        id: site.id,
        name: site.name,
        url: site.url,
        enabled: site.enabled,
        status: 'Henüz kontrol edilmedi',
        lastCheck: null,
        checkCount: 0,
        isChecking: false,
        hasChange: false,
        hasConfig: site.hasConfig || false,
        config: site.id === 'paribucineverse' ? {
          targetText: '', // Kullanıcının belirleyeceği tarih/metin
          customUrl: '' // Kullanıcının belirleyeceği URL
        } : {}
      };
    }
  });

  await chrome.storage.local.set({ sites });

  // Alarm oluştur
  chrome.alarms.create('checkSites', {
    periodInMinutes: CHECK_INTERVAL
  });

  // İlk kontrolü hemen yap
  checkAllSites();
});

// Alarm tetiklendiğinde
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'checkSites') {
    checkAllSites();
  }
});

// Tüm aktif siteleri kontrol et
async function checkAllSites() {
  console.log('Tüm siteler kontrol ediliyor...');

  const storage = await chrome.storage.local.get(['sites']);
  const sites = storage.sites || {};

  // Her aktif site için kontrol fonksiyonunu çalıştır
  for (const siteId in sites) {
    const site = sites[siteId];
    if (site.enabled && SITE_DEFINITIONS[siteId]) {
      const definition = SITE_DEFINITIONS[siteId];
      await definition.checkFunction(siteId);
    }
  }
}

// KlassGame GB kontrolü


// Paribu Cineverse kontrolü
async function checkParibuCineverse(siteId) {
  console.log('Paribu Cineverse kontrol ediliyor...');

  const TARGET_CLASS = 'meeting-datepicker-month';

  await updateSiteStatus(siteId, { isChecking: true, status: 'Kontrol ediliyor...' });

  try {
    const storage = await chrome.storage.local.get(['sites']);
    const site = storage.sites[siteId];

    // Config'den target text ve URL'i al
    const TARGET_TEXT = site.config?.targetText;
    const checkUrl = site.config?.customUrl || site.url;

    if (!TARGET_TEXT) {
      await updateSiteStatus(siteId, {
        status: '⚠️ Lütfen ayarlardan aranacak tarihi girin',
        isChecking: false,
        hasChange: false
      });
      return;
    }

    const response = await fetch(checkUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();

    // meeting-datepicker-month class'ını ara
    const classPattern = new RegExp(`class=["'][^"']*${TARGET_CLASS}[^"']*["'][^>]*>([^<]+)`, 'gi');
    let found = false;
    let match;

    while ((match = classPattern.exec(html)) !== null) {
      const content = match[1].trim();
      if (content.includes(TARGET_TEXT)) {
        found = true;
        break;
      }
    }

    console.log(`Paribu Cineverse: ${TARGET_TEXT} ${found ? 'BULUNDU' : 'BULUNAMADI'}`);

    const wasFound = site.hasChange || false;
    const statusMessage = found
      ? `✅ ${TARGET_TEXT} bulundu!`
      : `❌ ${TARGET_TEXT} bulunamadı`;

    await updateSiteStatus(siteId, {
      status: statusMessage,
      isChecking: false,
      hasChange: found,
      lastCheck: new Date().toLocaleString('tr-TR'),
      checkCount: site.checkCount + 1
    });

    // Eğer yeni bulunduysa bildirim gönder
    if (found && !wasFound) {
      await notifyUser(site.name, statusMessage, site.url);
    }

  } catch (error) {
    console.error('Paribu Cineverse kontrol hatası:', error);
    const storage = await chrome.storage.local.get(['sites']);
    const site = storage.sites[siteId];

    await updateSiteStatus(siteId, {
      status: `Hata: ${error.message}`,
      isChecking: false,
      hasChange: false,
      lastCheck: new Date().toLocaleString('tr-TR'),
      checkCount: site.checkCount + 1
    });
  }
}

// Site durumunu güncelle
async function updateSiteStatus(siteId, updates) {
  const storage = await chrome.storage.local.get(['sites']);
  const sites = storage.sites || {};

  if (!sites[siteId]) {
    console.error(`Site bulunamadı: ${siteId}`);
    return;
  }

  sites[siteId] = {
    ...sites[siteId],
    ...updates
  };

  await chrome.storage.local.set({ sites });

  // Badge güncelle - herhangi bir site değişiklik tespit ettiyse
  updateBadge(sites);
}

// Badge'i güncelle
function updateBadge(sites) {
  let hasAnyChange = false;
  let activeCount = 0;

  for (const siteId in sites) {
    const site = sites[siteId];
    if (site.enabled) {
      activeCount++;
      if (site.hasChange) {
        hasAnyChange = true;
      }
    }
  }

  if (hasAnyChange) {
    chrome.action.setBadgeText({ text: '✓' });
    chrome.action.setBadgeBackgroundColor({ color: '#00AA00' });
  } else if (activeCount > 0) {
    chrome.action.setBadgeText({ text: String(activeCount) });
    chrome.action.setBadgeBackgroundColor({ color: '#8E0E00' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

// Kullanıcıya bildirim gönder
async function notifyUser(siteName, message, url) {
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title: `🔔 ${siteName}`,
    message: message,
    priority: 2,
    requireInteraction: true,
    buttons: [
      { title: 'Siteyi Aç' }
    ]
  }, (notificationId) => {
    console.log('Bildirim gönderildi:', notificationId);

    // Bildirim düğmesi tıklandığında
    chrome.notifications.onButtonClicked.addListener((id, buttonIndex) => {
      if (id === notificationId && buttonIndex === 0) {
        chrome.tabs.create({ url: url });
      }
    });

    // Bildirim tıklandığında
    chrome.notifications.onClicked.addListener((id) => {
      if (id === notificationId) {
        chrome.tabs.create({ url: url });
      }
    });
  });

  // İkonu yanıp söndür
  flashIcon();
}

// İkonu yanıp söndür
function flashIcon() {
  let count = 0;
  const maxFlashes = 10;

  const interval = setInterval(() => {
    if (count >= maxFlashes) {
      clearInterval(interval);
      // Badge'i normal duruma döndür
      chrome.storage.local.get(['sites'], (storage) => {
        updateBadge(storage.sites || {});
      });
      return;
    }

    if (count % 2 === 0) {
      chrome.action.setBadgeText({ text: '!' });
      chrome.action.setBadgeBackgroundColor({ color: '#FF0000' });
    } else {
      chrome.action.setBadgeText({ text: '✓' });
      chrome.action.setBadgeBackgroundColor({ color: '#00AA00' });
    }

    count++;
  }, 500);
}

// Popup'tan gelen mesajları dinle
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'checkNow') {
    checkAllSites().then(() => {
      sendResponse({ success: true });
    }).catch((error) => {
      sendResponse({ success: false, error: error.message });
    });
    return true;
  }

  if (request.action === 'checkSite') {
    const siteId = request.siteId;
    if (SITE_DEFINITIONS[siteId]) {
      SITE_DEFINITIONS[siteId].checkFunction(siteId).then(() => {
        sendResponse({ success: true });
      }).catch((error) => {
        sendResponse({ success: false, error: error.message });
      });
    } else {
      sendResponse({ success: false, error: 'Site tanımı bulunamadı' });
    }
    return true;
  }

  if (request.action === 'toggleSite') {
    const siteId = request.siteId;
    chrome.storage.local.get(['sites'], (storage) => {
      const sites = storage.sites || {};
      if (sites[siteId]) {
        sites[siteId].enabled = !sites[siteId].enabled;
        chrome.storage.local.set({ sites }, () => {
          updateBadge(sites);
          sendResponse({ success: true, enabled: sites[siteId].enabled });
        });
      } else {
        sendResponse({ success: false, error: 'Site bulunamadı' });
      }
    });
    return true;
  }

  if (request.action === 'addCustomSite') {
    // Özel site ekleme özelliği - gelecekte genişletilebilir
    const { id, name, url } = request.site;
    chrome.storage.local.get(['sites'], (storage) => {
      const sites = storage.sites || {};
      sites[id] = {
        id: id,
        name: name,
        url: url,
        enabled: true,
        status: 'Henüz kontrol edilmedi',
        lastCheck: null,
        checkCount: 0,
        isChecking: false,
        hasChange: false,
        isCustom: true
      };
      chrome.storage.local.set({ sites }, () => {
        sendResponse({ success: true });
      });
    });
    return true;
  }

  if (request.action === 'removeSite') {
    const siteId = request.siteId;
    chrome.storage.local.get(['sites'], (storage) => {
      const sites = storage.sites || {};
      if (sites[siteId] && sites[siteId].isCustom) {
        delete sites[siteId];
        chrome.storage.local.set({ sites }, () => {
          updateBadge(sites);
          sendResponse({ success: true });
        });
      } else {
        sendResponse({ success: false, error: 'Site silinemez (built-in site)' });
      }
    });
    return true;
  }

  if (request.action === 'updateSiteConfig') {
    const { siteId, config } = request;
    chrome.storage.local.get(['sites'], (storage) => {
      const sites = storage.sites || {};
      if (sites[siteId]) {
        sites[siteId].config = { ...sites[siteId].config, ...config };
        chrome.storage.local.set({ sites }, () => {
          sendResponse({ success: true });
        });
      } else {
        sendResponse({ success: false, error: 'Site bulunamadı' });
      }
    });
    return true;
  }
});
