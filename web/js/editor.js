// Rich text editor shared by compose, templates and signature settings.
// Uses the browser editing commands available in WebView2 / Android WebView.

import { icon } from './icons.js';
import { esc, sanitizeHtml } from './utils.js';

export const FONT_FAMILIES = [
  { label: 'Arial', value: 'Arial' },
  { label: 'Segoe UI', value: 'Segoe UI' },
  { label: 'Tahoma', value: 'Tahoma' },
  { label: 'David', value: 'David' },
  { label: 'Gisha', value: 'Gisha' },
  { label: 'Times New Roman', value: 'Times New Roman' },
  { label: 'Courier New', value: 'Courier New' }
];

export const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 32];

const EMOJIS = [
  '😀', '😊', '😉', '😍', '🤩', '😎', '🙂', '🙃', '😇', '🤝', '👏', '🙏', '👍', '👌', '✌️', '💪',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '✨', '🎉', '🎊', '🎁', '🔥', '⭐', '🌟', '💡', '📌', '📎',
  '📧', '✉️', '📨', '📤', '📅', '⏰', '✅', '❌', '⚠️', '❓', '❗', '💬', '📞', '💼', '🏠', '🚀',
  '☕', '🍰', '🌷', '🌸', '☀️', '🌈', '🎯', '📈', '💯', '🆗', '🔄', '🔔', '🙌', '🤗', '😅', '🤔'
];

function btn(cmd, name, title, extra = '') {
  return `<button type="button" class="tb-btn ${extra}" data-cmd="${cmd}" title="${esc(title)}" aria-label="${esc(title)}">${icon(name, 17)}</button>`;
}

function toolbarHtml(opts = {}) {
  const famOpts = FONT_FAMILIES.map((f) => `<option value="${esc(f.value)}">${esc(f.label)}</option>`).join('');
  const sizeOpts = FONT_SIZES.map((s) => `<option value="${s}">${s}</option>`).join('');
  return `
    <div class="tb-group">
      ${btn('undo', 'undo-2', 'ביטול (Ctrl+Z)')}
      ${btn('redo', 'redo-2', 'חזרה (Ctrl+Y)')}
    </div>
    <div class="tb-group tb-group-selects">
      <select class="tb-select tb-block" data-select="block" title="סגנון טקסט" aria-label="סגנון טקסט">
        <option value="p">טקסט רגיל</option>
        <option value="h1">כותרת 1</option>
        <option value="h2">כותרת 2</option>
        <option value="h3">כותרת 3</option>
        <option value="blockquote">ציטוט</option>
        <option value="pre">גוש קוד</option>
      </select>
      <select class="tb-select tb-font" data-select="font" title="גופן" aria-label="גופן">${famOpts}</select>
      <select class="tb-select tb-size" data-select="size" title="גודל טקסט" aria-label="גודל טקסט">${sizeOpts}</select>
    </div>
    <div class="tb-group">
      ${btn('bold', 'bold', 'מודגש (Ctrl+B)', 'tb-strong')}
      ${btn('italic', 'italic', 'נטוי (Ctrl+I)')}
      ${btn('underline', 'underline', 'קו תחתון (Ctrl+U)')}
      ${btn('strikeThrough', 'strikethrough', 'קו חוצה')}
    </div>
    <div class="tb-group tb-colors">
      <label class="tb-color" title="צבע טקסט">
        ${icon('baseline', 17)}<span class="tb-color-label">צבע</span>
        <input type="color" data-color="fore" value="#1f2937" aria-label="צבע טקסט">
      </label>
      <label class="tb-color" title="צבע סימון">
        ${icon('highlighter', 17)}<span class="tb-color-label">סימון</span>
        <input type="color" data-color="back" value="#fde68a" aria-label="צבע סימון">
      </label>
    </div>
    <div class="tb-group">
      ${btn('justifyRight', 'align-right', 'יישור לימין')}
      ${btn('justifyCenter', 'align-center', 'מרכוז')}
      ${btn('justifyLeft', 'align-left', 'יישור לשמאל')}
      ${btn('justifyFull', 'align-justify', 'יישור לשני הצדדים')}
    </div>
    <div class="tb-group">
      ${btn('insertUnorderedList', 'list', 'רשימה עם תבליטים')}
      ${btn('insertOrderedList', 'list-ordered', 'רשימה ממוספרת')}
      ${btn('outdent', 'indent-decrease', 'הקטנת כניסה')}
      ${btn('indent', 'indent-increase', 'הגדלת כניסה')}
    </div>
    <div class="tb-group">
      ${btn('link', 'link', 'הוספת קישור')}
      ${opts.showImage ? btn('image', 'image', 'הכנסת תמונה לגוף המייל') : ''}
      ${btn('emoji', 'smile', 'אימוג׳י')}
      ${btn('clear', 'eraser', 'ניקוי עיצוב')}
    </div>`;
}

/**
 * @param {object} cfg
 * @param {HTMLElement} cfg.toolbar
 * @param {HTMLElement} cfg.editor
 * @param {Function} [cfg.onChange]
 * @param {Function} [cfg.onImage] async () => void
 * @param {Function} [cfg.onLink] async ({text, hasSelection, existingUrl}) => ({url, text} | null)
 * @param {boolean} [cfg.showImage]
 * @param {string} [cfg.placeholder]
 */
export function createEditor(cfg) {
  const { toolbar, editor, onChange, onImage, onLink } = cfg;
  const showImage = cfg.showImage !== false;
  const placeholder = cfg.placeholder || '';
  let savedRange = null;
  let destroyed = false;

  toolbar.innerHTML = toolbarHtml({ showImage });
  toolbar.classList.add('editor-toolbar');
  editor.setAttribute('contenteditable', 'true');
  editor.setAttribute('dir', 'rtl');
  editor.setAttribute('role', 'textbox');
  editor.setAttribute('aria-multiline', 'true');
  editor.setAttribute('data-placeholder', placeholder);
  editor.classList.add('editor-body');

  // Emoji panel lives inside the toolbar element (its parent is positioned).
  const emojiPanel = document.createElement('div');
  emojiPanel.className = 'emoji-panel';
  emojiPanel.innerHTML = EMOJIS.map((e) => `<button type="button" class="emoji-btn" data-emoji="${e}" tabindex="-1">${e}</button>`).join('');
  toolbar.appendChild(emojiPanel);

  function fireChange() {
    updateEmpty();
    updateToolbar();
    if (typeof onChange === 'function') onChange();
  }

  function isEmpty() {
    if (!editor) return true;
    if (editor.querySelector('img,table,hr')) return false;
    const text = (editor.innerText || '').replace(/\u200b/g, '').replace(/\u00a0/g, ' ').trim();
    return text.length === 0;
  }

  function updateEmpty() {
    editor.classList.toggle('is-empty', isEmpty());
  }

  function currentRange() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0);
    if (!editor.contains(r.commonAncestorContainer)) return null;
    return r;
  }

  function saveSelection() {
    const r = currentRange();
    if (r) savedRange = r.cloneRange();
  }

  function placeCaretAtEnd() {
    editor.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNodeContents(editor);
    r.collapse(false);
    const sel = window.getSelection();
    if (sel) { sel.removeAllRanges(); sel.addRange(r); }
    savedRange = r.cloneRange();
  }

  function restoreSelection() {
    editor.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRange && editor.contains(savedRange.commonAncestorContainer)) {
      try { sel.removeAllRanges(); sel.addRange(savedRange); } catch { /* ignore */ }
    } else if (sel.rangeCount === 0 || !editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      const r = document.createRange();
      r.selectNodeContents(editor);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  }

  function applyFontSize(px) {
    const sel = window.getSelection();
    const anchorNode = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
    const anchorOffset = sel && sel.rangeCount ? sel.getRangeAt(0).startOffset : 0;
    const wasCollapsed = !sel || sel.isCollapsed;
    document.execCommand('fontSize', false, '7');
    let caretTarget = null;
    editor.querySelectorAll('font[size="7"]').forEach((font) => {
      const span = document.createElement('span');
      span.style.fontSize = px + 'px';
      while (font.firstChild) span.appendChild(font.firstChild);
      font.replaceWith(span);
      if (anchorNode && (font === anchorNode || font.contains(anchorNode))) caretTarget = span;
    });
    if (wasCollapsed) {
      const s = window.getSelection();
      if (s) {
        const range = document.createRange();
        if (caretTarget) { range.setStart(caretTarget, 0); range.collapse(true); }
        else { range.selectNodeContents(editor); range.collapse(false); }
        s.removeAllRanges();
        s.addRange(range);
      }
    } else if (anchorNode && anchorNode.isConnected) {
      try {
        const range = document.createRange();
        range.setStart(anchorNode, Math.min(anchorOffset, anchorNode.length || anchorNode.childNodes.length || 0));
        range.collapse(true);
        const s = window.getSelection();
        s.removeAllRanges(); s.addRange(range);
      } catch { /* ignore */ }
    }
    saveSelection();
  }

  function exec(cmd, value = null) {
    restoreSelection();
    try { document.execCommand(cmd, false, value); } catch { /* ignore */ }
    saveSelection();
    fireChange();
  }

  function updateToolbar() {
    if (destroyed) return;
    const stateCmds = ['bold', 'italic', 'underline', 'strikeThrough', 'justifyRight', 'justifyCenter', 'justifyLeft', 'justifyFull', 'insertUnorderedList', 'insertOrderedList'];
    toolbar.querySelectorAll('button[data-cmd]').forEach((b) => {
      const cmd = b.dataset.cmd;
      let active = false;
      if (stateCmds.includes(cmd)) { try { active = document.queryCommandState(cmd); } catch { active = false; } }
      b.classList.toggle('active', !!active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const blockSel = toolbar.querySelector('[data-select="block"]');
    if (blockSel) {
      let val = '';
      try { val = String(document.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[<>]/g, ''); } catch { val = ''; }
      if (['p', 'div', ''].includes(val)) val = 'p';
      if (['p', 'h1', 'h2', 'h3', 'blockquote', 'pre'].includes(val)) blockSel.value = val;
    }
  }

  function anchorForSelection() {
    const r = currentRange() || savedRange;
    if (!r) return null;
    let node = r.startContainer;
    if (node && node.nodeType !== 1) node = node.parentElement;
    return node && node.closest ? node.closest('a') : null;
  }

  async function handleLink() {
    const r = (currentRange() || savedRange);
    const hasSelection = !!(r && !r.collapsed && r.toString().trim().length > 0);
    const selectedText = hasSelection ? r.toString() : '';
    const existing = anchorForSelection();
    const result = await onLink({ text: selectedText, hasSelection, existingUrl: existing ? existing.getAttribute('href') || '' : '' });
    if (!result || !result.url) return;
    restoreSelection();
    if (hasSelection) {
      document.execCommand('createLink', false, result.url);
      editor.querySelectorAll('a').forEach((a) => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); });
    } else {
      const text = (result.text || '').trim() || result.url;
      document.execCommand('insertHTML', false, `<a href="${esc(result.url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>&nbsp;`);
    }
    saveSelection();
    fireChange();
  }

  function onClick(e) {
    const emojiBtn = e.target.closest('[data-emoji]');
    if (emojiBtn) {
      e.preventDefault();
      restoreSelection();
      document.execCommand('insertText', false, emojiBtn.dataset.emoji);
      emojiPanel.classList.remove('show');
      saveSelection();
      fireChange();
      return;
    }
    const b = e.target.closest('button[data-cmd]');
    if (!b || !toolbar.contains(b)) return;
    e.preventDefault();
    const cmd = b.dataset.cmd;
    if (cmd === 'link') { emojiPanel.classList.remove('show'); handleLink(); return; }
    if (cmd === 'image') { emojiPanel.classList.remove('show'); saveSelection(); if (onImage) onImage(); return; }
    if (cmd === 'emoji') {
      const willShow = !emojiPanel.classList.contains('show');
      emojiPanel.classList.toggle('show', willShow);
      return;
    }
    emojiPanel.classList.remove('show');
    if (cmd === 'clear') {
      restoreSelection();
      try { document.execCommand('removeFormat', false, null); document.execCommand('formatBlock', false, 'P'); } catch { /* ignore */ }
      saveSelection();
      fireChange();
      return;
    }
    exec(cmd);
  }

  function onMouseDown(e) {
    // Keep the editor selection when a toolbar button is pressed.
    if (e.target.closest('button[data-cmd]')) e.preventDefault();
  }

  function onChangeSelect(e) {
    const sel = e.target.closest('select[data-select]');
    if (!sel) return;
    const kind = sel.dataset.select;
    if (kind === 'block') {
      restoreSelection();
      try { document.execCommand('formatBlock', false, sel.value.toUpperCase()); } catch { /* ignore */ }
      saveSelection();
      fireChange();
    } else if (kind === 'font') {
      exec('fontName', sel.value);
    } else if (kind === 'size') {
      restoreSelection();
      applyFontSize(Number(sel.value) || 14);
      fireChange();
    }
    emojiPanel.classList.remove('show');
  }

  function onColorInput(e) {
    const input = e.target.closest('input[type="color"]');
    if (!input) return;
    const cmd = input.dataset.color === 'back' ? 'hiliteColor' : 'foreColor';
    restoreSelection();
    try { document.execCommand(cmd, false, input.value); } catch { /* ignore */ }
    saveSelection();
    editor.focus({ preventScroll: true });
    fireChange();
  }

  function onSelectionChange() {
    if (destroyed) return;
    const r = currentRange();
    if (r) {
      savedRange = r.cloneRange();
      updateToolbar();
    }
  }

  function onEditorInput() {
    updateEmpty();
    updateToolbar();
    if (typeof onChange === 'function') onChange();
  }

  function onEditorKeyDown(e) {
    // Close the emoji panel first; otherwise let the app handle Escape (close dialog).
    if (e.key === 'Escape' && emojiPanel.classList.contains('show')) {
      emojiPanel.classList.remove('show');
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function onPaste(e) {
    const cd = e.clipboardData;
    if (!cd) return;
    e.preventDefault();
    const html = cd.getData('text/html');
    const text = cd.getData('text/plain');
    if (html) {
      const clean = sanitizeHtml(html).replace(/<img[^>]+src=["'](?:data:|blob:)[^"']*["'][^>]*>/gi, '');
      document.execCommand('insertHTML', false, clean);
    } else if (text) {
      document.execCommand('insertText', false, text);
    }
    saveSelection();
    fireChange();
  }

  function onDocClick(e) {
    if (!emojiPanel.classList.contains('show')) return;
    if (!toolbar.contains(e.target)) emojiPanel.classList.remove('show');
  }

  function onEditorClick(e) {
    const a = e.target.closest('a');
    if (a) e.preventDefault();
  }

  toolbar.addEventListener('click', onClick);
  toolbar.addEventListener('mousedown', onMouseDown);
  toolbar.addEventListener('change', onChangeSelect);
  toolbar.addEventListener('input', onColorInput);
  editor.addEventListener('input', onEditorInput);
  editor.addEventListener('keyup', () => { saveSelection(); updateToolbar(); });
  editor.addEventListener('mouseup', () => { saveSelection(); updateToolbar(); });
  editor.addEventListener('keydown', onEditorKeyDown);
  editor.addEventListener('paste', onPaste);
  editor.addEventListener('click', onEditorClick);
  editor.addEventListener('blur', saveSelection);
  document.addEventListener('selectionchange', onSelectionChange);
  document.addEventListener('click', onDocClick);

  // Initial values in the selects.
  const fontSel = toolbar.querySelector('[data-select="font"]');
  const sizeSel = toolbar.querySelector('[data-select="size"]');
  if (fontSel) fontSel.value = 'Arial';
  if (sizeSel) sizeSel.value = '14';
  updateEmpty();

  return {
    getHTML() {
      if (isEmpty()) return '';
      // Inline images are shown with a local data URL while editing, but are
      // saved and sent as cid: references linked to the stored attachment.
      // Rewrite them in the HTML string (never on a live <img>, which would
      // make the browser try to fetch the unsupported cid: scheme).
      return sanitizeHtml(editor.innerHTML).replace(/<img\b[^>]*>/gi, (tag) => {
        if (!/\bdata-cid\s*=/i.test(tag)) return tag;
        const m = tag.match(/\bdata-cid\s*=\s*["']([^"']+)["']/i);
        if (!m) return tag;
        return tag
          .replace(/\bsrc\s*=\s*["'][^"']*["']/i, `src="cid:${m[1]}"`)
          .replace(/\sdata-cid\s*=\s*["'][^"']*["']/i, '')
          .replace(/\sdata-attachment-id\s*=\s*["'][^"']*["']/i, '');
      });
    },
    setHTML(html, inlineImages = null) {
      let source = String(html || '');
      const transparent = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
      if (Array.isArray(inlineImages) && inlineImages.length && /cid:/i.test(source)) {
        // Rewrite cid: images in the HTML string itself, before any parser sees them,
        // so the browser never tries to request the unsupported cid: scheme.
        source = source.replace(/<img\b[^>]*>/gi, (tag) => {
          const m = tag.match(/\bsrc\s*=\s*["']cid:([^"']+)["']/i);
          if (!m) return tag;
          const cid = m[1];
          const meta = inlineImages.find((a) => a.inline && a.cid === cid);
          if (!meta) return tag;
          let out = tag.replace(/\bsrc\s*=\s*["'][^"']*["']/i, `src="${transparent}"`);
          if (!/\bdata-cid\s*=/i.test(out)) out = out.replace(/^<img\b/i, `<img data-cid="${esc(cid)}" data-attachment-id="${esc(meta.id || '')}"`);
          if (meta.name && !/\balt\s*=/i.test(out)) out = out.replace(/^<img\b/i, `<img alt="${esc(meta.name)}"`);
          return out;
        });
      }
      editor.innerHTML = sanitizeHtml(source);
      savedRange = null;
      updateEmpty();
      updateToolbar();
    },
    clear() { this.setHTML(''); },
    focus() { editor.focus({ preventScroll: true }); },
    focusEnd() { placeCaretAtEnd(); },
    saveSelection,
    restoreSelection,
    insertImage(meta, previewUrl) {
      restoreSelection();
      const src = previewUrl || 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
      const html = `<img src="${esc(src)}" alt="${esc(meta.name)}" data-cid="${esc(meta.cid)}" data-attachment-id="${esc(meta.id)}" style="max-width:100%;height:auto;">`;
      try { document.execCommand('insertHTML', false, html); }
      catch { editor.insertAdjacentHTML('beforeend', html); }
      saveSelection();
      fireChange();
    },
    setDefaultFont(family, size) {
      if (fontSel) fontSel.value = family || 'Arial';
      if (sizeSel) sizeSel.value = String(size || 14);
    },
    isEmpty,
    destroy() {
      destroyed = true;
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('click', onDocClick);
      toolbar.removeEventListener('click', onClick);
      toolbar.removeEventListener('mousedown', onMouseDown);
      toolbar.removeEventListener('change', onChangeSelect);
      toolbar.removeEventListener('input', onColorInput);
      editor.removeEventListener('input', onEditorInput);
      editor.removeEventListener('keydown', onEditorKeyDown);
      editor.removeEventListener('paste', onPaste);
      editor.removeEventListener('click', onEditorClick);
      emojiPanel.remove();
    }
  };
}
