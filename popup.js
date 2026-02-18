// Popup UI Script - Multi-Site

// DOM elementleri
const sitesContainer = document.getElementById('sitesContainer');
const checkAllBtn = document.getElementById('checkAllBtn');

// Aktif olarak düzenlenen input'ları takip et
const activeInputs = new Set();

// Sayfa yüklendiğinde durumu göster
document.addEventListener('DOMContentLoaded', () => {
  updateUI();
});

// Durumu güncelle
async function updateUI() {
  try {
    const data = await chrome.storage.local.get(['sites']);
    const sites = data.sites || {};
    
    // Eğer hiç site yoksa
    if (Object.keys(sites).length === 0) {
      sitesContainer.innerHTML = `
        <div class="empty-state">
          <h3>Henüz site eklenmemiş</h3>
          <p>Kontrol edilecek siteler otomatik olarak eklenecek</p>
        </div>
      `;
      return;
    }
    
    // Mevcut kartları güncelle veya yeni ekle
    for (const siteId in sites) {
      const site = sites[siteId];
      const existingCard = document.querySelector(`[data-site-id="${siteId}"]`);
      
      // Eğer bu site için aktif input varsa, kartı güncelleme
      if (activeInputs.has(siteId)) {
        continue;
      }
      
      // Mevcut kartı bul
      let cardContainer = sitesContainer.querySelector(`[data-card-id="${siteId}"]`);
      
      if (cardContainer) {
        // Mevcut kartı güncelle
        const newCard = createSiteCard(site);
        cardContainer.replaceWith(newCard);
      } else {
        // Yeni kart ekle
        const newCard = createSiteCard(site);
        sitesContainer.appendChild(newCard);
      }
    }
    
    // Check all butonu durumu
    const hasAnySite = Object.keys(sites).length > 0;
    const isAnyChecking = Object.values(sites).some(s => s.isChecking);
    checkAllBtn.disabled = !hasAnySite || isAnyChecking;
    
    if (isAnyChecking) {
      checkAllBtn.innerHTML = '<span class="loading"></span> Kontrol ediliyor...';
    } else {
      checkAllBtn.innerHTML = '🔄 Tümünü Kontrol Et';
    }
    
  } catch (error) {
    console.error('UI güncelleme hatası:', error);
    sitesContainer.innerHTML = `
      <div class="empty-state">
        <h3>Hata oluştu</h3>
        <p>${error.message}</p>
      </div>
    `;
  }
}

// Site kartı oluştur
function createSiteCard(site) {
  const card = document.createElement('div');
  card.className = `site-card ${!site.enabled ? 'disabled' : ''}`;
  card.setAttribute('data-card-id', site.id);
  
  // Status dot class
  let statusDotClass = 'no-change';
  if (site.isChecking) {
    statusDotClass = 'checking';
  } else if (site.hasChange) {
    statusDotClass = 'change';
  }
  
  card.innerHTML = `
    <div class="site-header">
      <div class="site-name">
        ${site.name}
      </div>
      <div class="site-controls">
        <button class="toggle-btn ${site.enabled ? 'enabled' : ''}" data-site-id="${site.id}">
          ${site.enabled ? '✓ Aktif' : '✗ Pasif'}
        </button>
        <button class="check-site-btn" data-site-id="${site.id}" ${!site.enabled || site.isChecking ? 'disabled' : ''}>
          ${site.isChecking ? '⏳' : '🔄'}
        </button>
      </div>
    </div>
    
    <div class="status-indicator">
      <div class="status-dot ${statusDotClass}"></div>
      <div class="status-text">${site.status}</div>
    </div>
    
    <div class="info-row">
      <span class="info-label">Son Kontrol:</span>
      <span class="info-value" title="${site.lastCheck || '-'}">${site.lastCheck || 'Henüz kontrol edilmedi'}</span>
    </div>
    
    <div class="info-row">
      <span class="info-label">Toplam Kontrol:</span>
      <span class="info-value">${site.checkCount}</span>
    </div>
    
    <div class="info-row">
      <span class="info-label">URL:</span>
      <span class="info-value" title="${site.url}">${truncateUrl(site.url)}</span>
    </div>
  `;
  
  // Açılacak URL'yi belirle (config varsa customUrl kullan)
  const openUrl = (site.config?.customUrl && site.hasConfig) ? site.config.customUrl : site.url;
  
  // Siteyi Aç butonunu ekle
  const openSiteBtn = document.createElement('button');
  openSiteBtn.className = 'open-site-btn';
  openSiteBtn.textContent = '🌐 Siteyi Aç';
  openSiteBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: openUrl });
  });
  card.appendChild(openSiteBtn);
  
  // Config alanı ekle (eğer varsa)
  if (site.hasConfig && site.id === 'paribucineverse') {
    const configSection = document.createElement('div');
    configSection.className = 'config-section';
    configSection.innerHTML = `
      <div class="config-row">
        <span class="config-label">Site URL:</span>
        <input type="text" class="config-input" id="config-${site.id}-customUrl" 
               value="${site.config?.customUrl || site.url}" 
               placeholder="Örn: https://www.paribucineverse.com/sinemalar/...">
      </div>
      <div class="config-row">
        <span class="config-label">Aranacak Tarih:</span>
        <input type="text" class="config-input" id="config-${site.id}-targetText" 
               value="${site.config?.targetText || '25 Aralık'}" 
               placeholder="Örn: 25 Aralık">
      </div>
      <div class="config-row" style="justify-content: flex-end;">
        <button class="config-save-btn" data-site-id="${site.id}">💾 Kaydet</button>
      </div>
    `;
    card.appendChild(configSection);
    
    // Input'lara focus/blur event listener'ları ekle
    const inputs = configSection.querySelectorAll('.config-input');
    inputs.forEach(input => {
      input.addEventListener('focus', () => {
        activeInputs.add(site.id);
      });
      input.addEventListener('blur', () => {
        // 500ms sonra active inputs'tan çıkar (kullanıcı başka bir input'a geçebilir)
        setTimeout(() => {
          activeInputs.delete(site.id);
        }, 500);
      });
    });
    
    // Config save event listener
    const saveConfigBtn = configSection.querySelector('.config-save-btn');
    saveConfigBtn.addEventListener('click', () => {
      const urlInput = configSection.querySelector(`#config-${site.id}-customUrl`);
      const textInput = configSection.querySelector(`#config-${site.id}-targetText`);
      updateSiteConfig(site.id, { 
        customUrl: urlInput.value,
        targetText: textInput.value 
      });
      saveConfigBtn.textContent = '✓ Kaydedildi';
      activeInputs.delete(site.id);
      setTimeout(() => {
        saveConfigBtn.textContent = '💾 Kaydet';
      }, 2000);
    });
  }
  
  // Event listener'ları ekle
  const toggleBtn = card.querySelector('.toggle-btn');
  toggleBtn.addEventListener('click', () => toggleSite(site.id));
  
  const checkBtn = card.querySelector('.check-site-btn');
  checkBtn.addEventListener('click', () => checkSite(site.id));
  
  return card;
}

// URL'yi kısalt
function truncateUrl(url) {
  if (url.length > 35) {
    return url.substring(0, 35) + '...';
  }
  return url;
}

// Site'ı aktif/pasif yap
async function toggleSite(siteId) {
  try {
    const response = await chrome.runtime.sendMessage({ 
      action: 'toggleSite', 
      siteId: siteId 
    });
    
    if (response.success) {
      console.log(`Site ${siteId} ${response.enabled ? 'aktif' : 'pasif'} yapıldı`);
      // UI otomatik güncellenecek (storage change listener sayesinde)
    } else {
      console.error('Toggle hatası:', response.error);
    }
  } catch (error) {
    console.error('Toggle mesaj hatası:', error);
  }
}

// Tek bir site'ı kontrol et
async function checkSite(siteId) {
  try {
    const response = await chrome.runtime.sendMessage({ 
      action: 'checkSite', 
      siteId: siteId 
    });
    
    if (!response.success) {
      console.error('Kontrol hatası:', response.error);
    }
  } catch (error) {
    console.error('Kontrol mesaj hatası:', error);
  }
}

// Site config'ini güncelle
async function updateSiteConfig(siteId, config) {
  try {
    const response = await chrome.runtime.sendMessage({ 
      action: 'updateSiteConfig', 
      siteId: siteId,
      config: config
    });
    
    if (response.success) {
      console.log(`Site ${siteId} config güncellendi`);
    } else {
      console.error('Config güncelleme hatası:', response.error);
    }
  } catch (error) {
    console.error('Config güncelleme mesaj hatası:', error);
  }
}

// Tüm siteleri kontrol et
checkAllBtn.addEventListener('click', async () => {
  checkAllBtn.disabled = true;
  checkAllBtn.innerHTML = '<span class="loading"></span> Kontrol ediliyor...';
  
  try {
    const response = await chrome.runtime.sendMessage({ action: 'checkNow' });
    
    if (!response.success) {
      console.error('Kontrol hatası:', response.error);
    }
  } catch (error) {
    console.error('Mesaj gönderme hatası:', error);
  }
  
  // UI otomatik güncellenecek (storage change listener sayesinde)
});

// Storage değişikliklerini dinle
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'local' && changes.sites) {
    updateUI();
  }
});

// Periyodik UI güncellemesi (her 2 saniyede bir)
setInterval(updateUI, 2000);
