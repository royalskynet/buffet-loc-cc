(function (root) {
  'use strict';

  if (!root.document) {
    return;
  }

  const doc = root.document;
  const attrs = ['aria-label', 'placeholder', 'title', 'alt'];
  const skipSelector = 'script,style,noscript,[data-lang-keep]';
  const textOriginal = new WeakMap();
  const textConverted = new WeakMap();
  const attrOriginal = new WeakMap();
  let converter = null;
  let loading = null;
  let active = false;
  let generation = 0;

  function editable(node) {
    if (node.isContentEditable) {
      return true;
    }
    const host = node.closest ? node.closest('[contenteditable]') : null;
    return Boolean(host && host.getAttribute('contenteditable') !== 'false');
  }

  function skippedElement(node) {
    return !node || Boolean(node.closest && node.closest(skipSelector)) || editable(node);
  }

  function skippedText(node) {
    const parent = node.parentElement;
    return skippedElement(parent) || Boolean(parent && parent.closest('textarea'));
  }

  function convertText(node) {
    if (!converter || skippedText(node)) {
      return;
    }
    const current = node.data;
    const shown = textConverted.get(node);
    if (textOriginal.has(node) && current === shown) {
      return;
    }
    const original = current;
    textOriginal.set(node, original);
    const next = converter(original);
    textConverted.set(node, next);
    if (next !== current) {
      node.data = next;
    }
  }

  function convertAttr(node, name) {
    if (!converter || skippedElement(node) || !node.hasAttribute(name)) {
      return;
    }
    let record = attrOriginal.get(node);
    if (!record) {
      record = {};
      attrOriginal.set(node, record);
    }
    const current = node.getAttribute(name);
    const entry = record[name];
    if (entry && current === entry.converted) {
      return;
    }
    const original = current;
    const next = converter(original);
    record[name] = { original: original, converted: next };
    if (next !== current) {
      node.setAttribute(name, next);
    }
  }

  function convertAttrs(node) {
    attrs.forEach((name) => convertAttr(node, name));
  }

  function processNode(node) {
    if (!active || !converter) {
      return;
    }
    if (node.nodeType === 3) {
      convertText(node);
      return;
    }
    if (node.nodeType !== 1 || skippedElement(node)) {
      return;
    }
    convertAttrs(node);
    if (node.querySelectorAll) {
      node.querySelectorAll('[aria-label],[placeholder],[title],[alt]').forEach(convertAttrs);
    }
    const walker = doc.createTreeWalker(node, root.NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      convertText(walker.currentNode);
    }
  }

  function convertAll() {
    processNode(doc.documentElement);
  }

  function restoreAll() {
    const walker = doc.createTreeWalker(doc.documentElement, root.NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) {
      texts.push(walker.currentNode);
    }
    texts.forEach((node) => {
      if (textOriginal.has(node)) {
        node.data = textOriginal.get(node);
        textOriginal.delete(node);
        textConverted.delete(node);
      }
    });

    const elements = [doc.documentElement].concat(Array.from(doc.documentElement.getElementsByTagName('*')));
    elements.forEach((node) => {
      const record = attrOriginal.get(node);
      if (!record) {
        return;
      }
      attrs.forEach((name) => {
        const entry = record[name];
        if (entry && node.hasAttribute(name)) {
          node.setAttribute(name, entry.original);
        }
      });
      attrOriginal.delete(node);
    });
  }

  function loadConverter() {
    if (converter) {
      return Promise.resolve();
    }
    if (loading) {
      return loading;
    }
    loading = new Promise((resolve, reject) => {
      const script = doc.createElement('script');
      let settled = false;
      const done = (error) => {
        if (settled) {
          return;
        }
        settled = true;
        loading = null;
        if (error) {
          script.remove();
          reject(error);
          return;
        }
        resolve();
      };
      script.src = 'vendor/opencc-t2cn.js';
      script.async = true;
      script.addEventListener('load', () => {
        if (root.OpenCC && typeof root.OpenCC.Converter === 'function') {
          converter = root.OpenCC.Converter({ from: 'twp', to: 'cn' });
          done(null);
        } else {
          done(new Error('簡體字典格式錯誤'));
        }
      });
      script.addEventListener('error', () => done(new Error('簡體字典下載失敗')));
      doc.head.appendChild(script);
    });
    return loading;
  }

  function activate() {
    if (active) {
      return Promise.resolve(true);
    }
    const ticket = ++generation;
    return loadConverter().then(() => {
      if (ticket !== generation) {
        return false;
      }
      active = true;
      doc.documentElement.lang = 'zh-Hans';
      convertAll();
      return true;
    });
  }

  function deactivate() {
    generation += 1;
    if (!active) {
      doc.documentElement.lang = 'zh-Hant';
      return;
    }
    active = false;
    restoreAll();
    doc.documentElement.lang = 'zh-Hant';
  }

  const observer = new root.MutationObserver((records) => {
    if (!active || !converter) {
      return;
    }
    records.forEach((record) => {
      if (record.type === 'characterData') {
        convertText(record.target);
      } else if (record.type === 'attributes') {
        convertAttr(record.target, record.attributeName);
      } else {
        record.addedNodes.forEach(processNode);
      }
    });
  });
  observer.observe(doc.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: attrs
  });

  root.uiLang = {
    activate: activate,
    deactivate: deactivate,
    active: () => active,
    ready: () => Boolean(converter)
  };
})(typeof window !== 'undefined' ? window : globalThis);
