/* 닌자 프로필 — 현재 프로필 내용을 고화질 PNG로 저장 */
(() => {
  'use strict';
  const EXPORT_WIDTH = 1100;
  const PIXEL_RATIO = 2;
  const LIBRARY_URL = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';

  function withTimeout(promise, ms, message) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })
    ]).finally(() => clearTimeout(timer));
  }

  async function exportProfile(sheet) {
    // 별도의 넓은 화면에서 렌더링하여 모바일에서도 동일한 가로형 구도를 사용합니다.
    const frame = document.createElement('iframe');
    frame.title = '프로필 이미지 생성';
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    Object.assign(frame.style, {
      position: 'fixed', left: '-12000px', top: '0',
      width: EXPORT_WIDTH + 'px', height: '740px',
      border: '0', pointerEvents: 'none'
    });
    try {
      const clone = sheet.cloneNode(true);
      const sourceImages = sheet.querySelectorAll('img');
      clone.querySelectorAll('img').forEach((image, i) => {
        // Preserve the selected/current image even if the profile uses responsive sources.
        image.src = sourceImages[i].currentSrc || sourceImages[i].src;
        image.removeAttribute('srcset');
        image.removeAttribute('sizes');
        image.loading = 'eager';
      });
      const base = document.createElement('base');
      base.href = document.baseURI;
      const head = [...document.querySelectorAll('link[rel~="stylesheet"], style')]
        .map(node => node.outerHTML).join('\n');
      const exportCSS = '<style>html,body{margin:0!important;min-height:0!important;display:block!important;overflow:hidden!important}.sheet{width:1100px!important;max-width:none!important;margin:0!important}</style>';
      const ready = new Promise((resolve, reject) => {
        frame.onload = resolve;
        frame.onerror = () => reject(new Error('프로필을 불러오지 못했어요.'));
      });
      frame.srcdoc = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + base.outerHTML + head + exportCSS + '</head><body>' + clone.outerHTML + '</body></html>';
      document.body.append(frame);
      await withTimeout(ready, 20000, '프로필을 불러오는 데 시간이 너무 오래 걸려요.');
      const doc = frame.contentDocument;
      const card = doc.querySelector('.sheet');
      if (!card) throw new Error('프로필 카드가 없어요.');
      await withTimeout(Promise.all([
        doc.fonts ? doc.fonts.ready : Promise.resolve(),
        ...[...card.querySelectorAll('img')].map(image => image.decode().catch(() => {
          if (!image.naturalWidth) throw new Error('프로필 사진을 불러오지 못했어요.');
        }))
      ]), 20000, '사진 또는 글꼴을 불러오지 못했어요.');
      // html2canvas paints text with Canvas 2D using fonts loaded in this browser.
      // Replace the one unsupported repeating CSS gradient with its exact 44px tile.
      const background = doc.defaultView.getComputedStyle(card).backgroundImage;
      const colors = [...background.matchAll(/rgba?\([^)]*\)/gi)].map(m => m[0]);
      if (background.startsWith('repeating-linear-gradient') && colors.length >= 2) {
        const tile = doc.createElement('canvas');
        tile.width = 88;
        tile.height = 2;
        const ctx = tile.getContext('2d');
        ctx.fillStyle = colors[0];
        ctx.fillRect(0, 0, 88, 2);
        ctx.fillStyle = colors.find(color => color !== colors[0]) || colors[0];
        ctx.fillRect(44, 0, 44, 2);
        card.style.backgroundImage = 'url("' + tile.toDataURL('image/png') + '")';
        card.style.backgroundSize = '44px 1px';
        card.style.backgroundRepeat = 'repeat';
      }
      const loaded = new Promise((resolve, reject) => {
        const script = doc.createElement('script');
        script.src = LIBRARY_URL;
        script.onload = resolve;
        script.onerror = () => reject(new Error('이미지 저장 기능을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
        doc.head.append(script);
      });
      await withTimeout(loaded, 20000, '이미지 저장 기능을 불러오지 못했어요.');
      const render = frame.contentWindow.html2canvas;
      if (typeof render !== 'function') throw new Error('PNG 저장 기능을 열지 못했어요.');
      const height = Math.ceil(card.getBoundingClientRect().height);
      const canvas = await withTimeout(render(card, {
        width: EXPORT_WIDTH, height, scale: PIXEL_RATIO,
        windowWidth: EXPORT_WIDTH, windowHeight: height,
        useCORS: true, allowTaint: false, logging: false,
        backgroundColor: null,
        onclone: async clonedDoc => {
          if (clonedDoc.fonts) await clonedDoc.fonts.ready;
          const images = clonedDoc.querySelectorAll('.sheet img');
          await Promise.all([...images].map(async image => {
            try { await image.decode(); }
            catch { if (!image.naturalWidth) throw new Error('사진을 불러오지 못했어요.'); }
          }));
        }
      }), 45000, '이미지 생성 시간이 초과됐어요.');
      if (canvas.width !== EXPORT_WIDTH * PIXEL_RATIO || canvas.height !== height * PIXEL_RATIO) {
        throw new Error('이미지 해상도가 올바르지 않아요.');
      }
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob || blob.type !== 'image/png' || blob.size === 0) throw new Error('PNG 파일을 생성하지 못했어요.');
      return blob;
    } finally {
      frame.remove();
    }
  }

  function install() {
    const sheet = document.querySelector('.sheet');
    if (!sheet || document.getElementById('save-profile-png')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'save-profile-png';
    button.textContent = 'PNG 저장';
    button.title = 'Canvas 내보내기 v3';
    Object.assign(button.style, {
      position: 'fixed', bottom: '16px', right: '16px', zIndex: '1000',
      background: '#fffdfb', border: '1px solid #e3c7d2',
      borderRadius: '7px', color: '#8e6578',
      padding: '9px 14px', font: 'inherit', fontSize: '13px',
      boxShadow: '0 2px 8px #a77b8e16', cursor: 'pointer'
    });
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      button.disabled = true;
      button.textContent = '저장 중…';
      button.style.cursor = 'wait';
      try {
        const blob = await exportProfile(sheet);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = '닌자-프로필.png';
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        button.textContent = '저장 완료 ♡';
        setTimeout(() => { if (!button.disabled) button.textContent = 'PNG 저장'; }, 2000);
      } catch (error) {
        console.error('프로필 PNG 저장 오류:', error);
        button.textContent = 'PNG 저장';
        alert(error.message || '이미지 저장에 실패했어요. 다시 시도해 주세요.');
      } finally {
        button.disabled = false;
        button.style.cursor = 'pointer';
      }
    });
    document.body.append(button);
    const printStyle = document.createElement('style');
    printStyle.textContent = '@media print{#save-profile-png{display:none!important}}';
    document.head.append(printStyle);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true });
  else install();
})();
