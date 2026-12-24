/* 닌자 프로필 — 현재 프로필 내용을 고화질 PNG로 저장 */
(() => {
  'use strict';
  const EXPORT_WIDTH = 1100;
  const PIXEL_RATIO = 2;
  const FONT_CSS_URL = 'https://fonts.googleapis.com/css2?family=Gowun+Dodum&display=swap';
  const EXPORT_FONT = 'NinExportGowunDodum';
  const fontDataCache = new Map();

  function matchesRange(range, code) {
    return range.split(',').some(value => {
      const token = value.trim().replace(/^U\+/i, '');
      if (!token) return false;
      if (token.includes('?')) {
        return code >= parseInt(token.replace(/\?/g, '0'), 16) &&
               code <= parseInt(token.replace(/\?/g, 'F'), 16);
      }
      const [first, last = first] = token.split('-');
      return code >= parseInt(first, 16) && code <= parseInt(last, 16);
    });
  }

  function fontData(url) {
    if (!fontDataCache.has(url)) {
      const promise = fetch(url, { mode: 'cors' }).then(response => {
        if (!response.ok) throw new Error('고운돋움 폰트 파일을 내려받지 못했어요.');
        return response.blob();
      }).then(blob => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      })).catch(error => { fontDataCache.delete(url); throw error; });
      fontDataCache.set(url, promise);
    }
    return fontDataCache.get(url);
  }

  async function makeEmbeddedFontCSS(text) {
    const response = await fetch(FONT_CSS_URL, { mode: 'cors' });
    if (!response.ok) throw new Error('고운돋움 폰트 정보를 불러오지 못했어요.');
    const css = await response.text();
    const codes = [...new Set(Array.from(text, char => char.codePointAt(0)))];
    const rules = [...css.matchAll(/@font-face\s*\{([^}]+)\}/gi)].filter(match => {
      const range = match[1].match(/unicode-range\s*:\s*([^;]+)/i);
      return !range || codes.some(code => matchesRange(range[1], code));
    });
    if (!rules.length) throw new Error('고운돋움 글꼴을 찾을 수 없어요.');
    return (await Promise.all(rules.map(async match => {
      let rule = match[1];
      const urls = [...rule.matchAll(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi)];
      if (!urls.length) throw new Error('고운돋움 파일 주소가 없어요.');
      for (const entry of urls) {
        const source = new URL(entry[2], FONT_CSS_URL).href;
        const dataURL = await fontData(source);
        rule = rule.replace(entry[0], 'url("' + dataURL + '")');
      }
      rule = rule.replace(/font-family\s*:[^;]+;/i, 'font-family:"' + EXPORT_FONT + '";');
      rule = rule.replace(/font-display\s*:[^;]+;/i, 'font-display:block;');
      return '@font-face{' + rule + '}';
    }))).join('\n');
  }

  async function prepareExportFont(doc, card) {
    const text = card.innerText || card.textContent || '';
    const css = await makeEmbeddedFontCSS(text);
    const style = doc.createElement('style');
    style.textContent = css;
    (doc.head || doc.documentElement).append(style);
    // Apply the embedded font only to elements that already used Gowun Dodum.
    // This preserves the existing Georgia numerals, font sizes and weights.
    const elements = [card, ...card.querySelectorAll('*')];
    const families = elements.map(el => doc.defaultView.getComputedStyle(el).fontFamily);
    elements.forEach((el, i) => {
      if (/Gowun Dodum/i.test(families[i])) {
        el.style.fontFamily = families[i].replace(/["']?Gowun Dodum["']?/gi, '"' + EXPORT_FONT + '"');
      }
    });
    const faces = await doc.fonts.load('400 18px "' + EXPORT_FONT + '"', text);
    if (!faces.length || faces.some(face => face.status !== 'loaded')) {
      throw new Error('고운돋움 로딩에 실패했어요. 대체 글꼴로 저장하지 않았어요.');
    }
    await doc.fonts.ready;
    return css;
  }
  const LIBRARY_URL = 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.13/dist/html-to-image.js';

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
      // Pass self-contained @font-face rules directly into the SVG renderer.
      // Waiting for document.fonts alone does not embed fonts in the exported image.
      const fontEmbedCSS = await withTimeout(
        prepareExportFont(doc, card), 30000,
        '고운돋움을 불러오지 못했어요. 대체 글꼴로 저장하지 않았어요.'
      );
      const loaded = new Promise((resolve, reject) => {
        const script = doc.createElement('script');
        script.src = LIBRARY_URL;
        script.onload = resolve;
        script.onerror = () => reject(new Error('이미지 저장 기능을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
        doc.head.append(script);
      });
      await withTimeout(loaded, 20000, '이미지 저장 기능을 불러오지 못했어요.');
      const api = frame.contentWindow.htmlToImage;
      if (!api || typeof api.toBlob !== 'function') throw new Error('PNG 저장 기능을 열지 못했어요.');
      const height = Math.ceil(card.getBoundingClientRect().height);
      const blob = await withTimeout(api.toBlob(card, {
        width: EXPORT_WIDTH, height,
        pixelRatio: PIXEL_RATIO,
        fontEmbedCSS,
        skipAutoScale: true
      }), 45000, '이미지 생성 시간이 초과됐어요.');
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
