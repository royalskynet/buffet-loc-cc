(function (root) {
  'use strict';

  function splitNovel(text) {
    const source = String(text || '');
    const parts = [];
    let cursor = 0;

    function push(type, value) {
      if (value) {
        parts.push({ type: type, text: value });
      }
    }

    // 找最外層的收尾」；巢狀沒收齊時退回第一個」。
    function closeOf(open) {
      let depth = 0;
      for (let i = open; i < source.length; i += 1) {
        if (source[i] === '「') {
          depth += 1;
        } else if (source[i] === '」') {
          depth -= 1;
          if (depth === 0) {
            return i;
          }
        }
      }
      return source.indexOf('」', open + 1);
    }

    function isDialogue(open, close) {
      const last = source[close - 1] === '』' ? source[close - 2] : source[close - 1];
      if ('。！？!?…—～~，'.includes(last)) {
        return true;
      }
      const lineStart = source.lastIndexOf('\n', open) + 1;
      const lineEnd = source.indexOf('\n', close);
      const line = source.slice(lineStart, lineEnd === -1 ? source.length : lineEnd);
      return line.trim() === source.slice(open, close + 1);
    }

    let search = 0;
    while (search < source.length) {
      const open = source.indexOf('「', search);
      if (open === -1) {
        break;
      }

      const close = closeOf(open);
      if (close === -1) {
        break;
      }

      if (isDialogue(open, close)) {
        push('narration', source.slice(cursor, open));
        push('dialogue', source.slice(open, close + 1));
        cursor = close + 1;
      }
      search = close + 1;
    }
    push('narration', source.slice(cursor));

    return parts;
  }

  // delta < 0 是往上滑（往下捲），delta > 0 是往下滑（往上捲）。
  function canScrollStory(scrollTop, clientHeight, scrollHeight, delta) {
    return delta < 0 ? scrollTop + clientHeight < scrollHeight - 1 : scrollTop >= 1;
  }

  // 把『』手寫字切出來，其餘文字照原順序保留。
  // 單行照舊配對；跨行時中間不可再有『，免得沒收尾的『吃掉後面的紙條。
  function splitNotes(source) {
    return String(source || '').split(/(『[^』\n]*』|『[^『』]*』)/).filter(Boolean)
      .map((text) => ({ note: text.charAt(0) === '『' && text.charAt(text.length - 1) === '』', text: text }));
  }

  // 已開的信紙排在前面，上鎖的信封排在後面。
  function lettersFirst(entries) {
    return entries.slice().sort((a, b) => Number(Boolean(a.locked)) - Number(Boolean(b.locked)));
  }

  root.splitNovel = splitNovel;
  root.splitNotes = splitNotes;
  root.lettersFirst = lettersFirst;
  root.canScrollStory = canScrollStory;

  if (!root.document) {
    return;
  }

  const doc = root.document;
  const live = Boolean(root.COMPANION_LIVE);
  const deviceMemory = Boolean(root.api.deviceMemory);
  const localMemory = !live && deviceMemory;
  const closedText = '內測版尚未開放';
  const app = doc.getElementById('app');
  const announcer = doc.getElementById('announcer');
  const svgNs = 'http:' + '//www.w3.org/2000/svg';
  const draftKey = 'aic-web-ui.create-draft.v1';
  const cardKey = 'aic-web-ui.create-card.v1';
  const settingsKey = 'aic-web-ui.settings.v1';
  const settings = readSettings();
  const personaKey = 'aic-web-ui.persona.v1';
  const savedKey = 'aic-web-ui.saved-replies.v1';
  const pinnedKey = 'aic-web-ui.pinned-chats.v1';
  const hiddenKey = 'aic-web-ui.hidden-chats.v1';
  const memoryStore = {};
  const menuSync = new Map();
  let openedMenu = null;
  let openedDialog = null;
  let speakingButton = null;
  let speakingToken = 0;
  let messageHold = null;
  let suppressLongPressClick = false;
  let suppressLongPressTimer = null;

  const state = {
    renderToken: 0,
    cast: null,
    castPromise: null,
    collections: null,
    collectionsPromise: null,
    homeTab: 'recommend',
    homeQuery: '',
    homeTag: '',
    menuOpen: false,
    searchOpen: false,
    feedTab: 'recommend',
    feedIndex: 0,
    feedSuggestionOpen: false,
    feedDrafts: {},
    diaryRead: {},
    artStatus: {},
    shownRoute: null,
    refocus: false,
    chatStick: false,
    chatJump: false,
    chatSuggestionOpen: {},
    suggestions: {},
    suggestionPromises: {},
    chatThreads: {},
    chatThreadPromises: {},
    chatDrafts: {},
    timelines: {},
    timelinePromises: {},
    timelineErrors: {},
    timelineFocus: null,
    repairOpen: {},
    affinityData: {},
    affinityPromises: {},
    diaryData: {},
    diaryPromises: {},
    memoryData: {},
    memoryPromises: {},
    memoryTab: 'facts',
    memorySearchOpen: false,
    memoryQuery: '',
    memoryEditing: null,
    memoryDeleteId: null,
    settingsNameEditing: false,
    settingsNameDraft: '',
    favorites: {},
    walletTab: 'spent',
    rewardTab: 'daily',
    createStep: 0,
    createCard: null,
    changelog: null,
    scorecard: null,
    draftClearAsk: false,
    draftCleared: false,
    wallet: null
  };

  function readSettings() {
    let stored = {};
    try {
      stored = JSON.parse(root.localStorage.getItem(settingsKey) || '{}') || {};
    } catch (error) {
      // 讀不到時用預設值。
    }
    return {
      textSize: stored.textSize === 'small' || stored.textSize === 'large' ? stored.textSize : 'medium',
      reduceMotion: stored.reduceMotion === true,
      dark: stored.dark === true,
      speak: stored.speak === true,
      greet: stored.greet !== false,
      lang: stored.lang === 'hans' ? 'hans' : 'hant'
    };
  }

  function applySettings() {
    doc.documentElement.dataset.reduceMotion = String(settings.reduceMotion);
    doc.documentElement.dataset.theme = settings.dark ? 'dark' : 'light';
    const paint = settings.dark ? '#141019' : '#F5F0E8';
    const themeMeta = doc.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', paint);
    const schemeMeta = doc.querySelector('meta[name="color-scheme"]');
    if (schemeMeta) schemeMeta.setAttribute('content', settings.dark ? 'dark' : 'light');
  }

  function saveSettings() {
    applySettings();
    try {
      root.localStorage.setItem(settingsKey, JSON.stringify(settings));
    } catch (error) {
      // 無法寫入時只在這次瀏覽有效。
    }
  }

  // 讀不到或內容壞掉時回傳 null；寫入失敗時退回記憶體。
  function readStore(name) {
    try {
      return JSON.parse(name in memoryStore ? memoryStore[name] : root.localStorage.getItem(name));
    } catch (error) {
      return null;
    }
  }

  function writeStore(name, value) {
    const text = JSON.stringify(value);
    try {
      root.localStorage.setItem(name, text);
      delete memoryStore[name];
      return true;
    } catch (error) {
      memoryStore[name] = text;
      return false;
    }
  }

  function asObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function stringList(value) {
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  }

  function toggleInList(name, item, on) {
    const list = stringList(readStore(name)).filter((other) => other !== item);
    if (on) {
      list.push(item);
    }
    writeStore(name, list);
  }

  function savedReplies(key) {
    return stringList(asObject(readStore(savedKey))[key]);
  }

  function setReplySaved(key, text, saved) {
    const all = asObject(readStore(savedKey));
    const list = stringList(all[key]).filter((item) => item !== text);
    if (saved) {
      list.push(text);
    }
    all[key] = list;
    writeStore(savedKey, all);
    app.querySelectorAll('.save-button').forEach((button) => {
      if (button.replyText === text) {
        markSaveButton(button, saved);
      }
    });
  }

  function markSaveButton(button, saved) {
    button.dataset.act = 'save';
    button.setAttribute('aria-label', saved ? '取消收藏' : '收藏');
    button.replaceChildren(icon('bookmark'));
    button.setAttribute('aria-pressed', String(saved));
  }

  function saveButton(key, text) {
    const button = el('button', 'msg-action save-button');
    button.type = 'button';
    button.replyText = text;
    markSaveButton(button, savedReplies(key).indexOf(text) !== -1);
    button.addEventListener('click', () => {
      setReplySaved(key, text, button.getAttribute('aria-pressed') !== 'true');
    });
    return button;
  }

  function el(tagName, className, text) {
    const node = doc.createElement(tagName);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function icon(name) {
    const svg = doc.createElementNS(svgNs, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');

    const paths = {
      speak: ['M4.5 9.5v5h3l4.5 4v-13l-4.5 4z', 'M15.4 9.2a4 4 0 0 1 0 5.6', 'M18 6.8a7.4 7.4 0 0 1 0 10.4'],
      stop: ['M7.5 7.5h9v9h-9z'],
      copy: ['M9 9h10.5v10.5H9z', 'M15 6V4.5H4.5V15H6'],
      check: ['M5 12.5l4.5 4.5L19 7.5'],
      bookmark: ['M7 4h10v16l-5-4-5 4z'],
      onward: ['M5.5 6l6 6-6 6', 'M12.5 6l6 6-6 6'],
      repair: ['M20 7.2a4.6 4.6 0 0 1-6.2 5.6l-6.4 6.4a1.9 1.9 0 0 1-2.7-2.7l6.4-6.4A4.6 4.6 0 0 1 16.8 4l-2.6 2.6.5 2.7 2.7.5z'],
      pin: ['M9 4h6l-.8 6 3.3 3.5h-11L9.8 10z', 'M12 13.5V20'],
      menu: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
      search: ['M10.7 5a5.7 5.7 0 1 0 0 11.4 5.7 5.7 0 0 0 0-11.4z', 'M15 15l4.7 4.7'],
      heart: ['M12 20s-7.2-4.5-9.1-9C1.7 8.2 3.5 5 6.6 5c2 0 3.7 1 4.9 2.8C12.6 6 14.3 5 16.3 5c3.1 0 4.9 3.2 3.7 6-1.9 4.5-8 9-8 9z'],
      comment: ['M5 6.5A3.5 3.5 0 0 1 8.5 3h7A3.5 3.5 0 0 1 19 6.5v5a3.5 3.5 0 0 1-3.5 3.5H12l-4.8 4v-4H8.5A3.5 3.5 0 0 1 5 11.5z'],
      clock: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M12 8v4.4l3 1.8'],
      rank: ['M5 20v-7h4v7', 'M10 20V5h4v15', 'M15 20v-9.5h4V20', 'M4 20h16'],
      flame: ['M12 3.5c.6 3.2 5.5 5 5.5 10a5.5 5.5 0 0 1-11 0c0-2.2 1.2-3.6 2.3-4.9.4 1.4 1 2 1.7 2.2C10.2 8.2 10.6 5.5 12 3.5z'],
      next: ['M9 5l7 7-7 7'],
      send: ['M12 19V5', 'M6 11l6-6 6 6'],
      down: ['M12 5v14', 'M6 13l6 6 6-6'],
      sparkle: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z', 'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z'],
      plus: ['M12 5v14', 'M5 12h14'],
      back: ['M15 5l-7 7 7 7'],
      close: ['M6 6l12 12', 'M18 6L6 18'],
      lock: ['M8 10V8a4 4 0 0 1 8 0v2', 'M6.5 10h11v10h-11z'],
      gift: ['M4 9h16v11H4z', 'M12 9v11', 'M3 6h18v3H3z', 'M12 6c-2.5 0-4-1.2-4-2.5C8 2 9.5 1.5 10.5 2.2c1 .7 1.5 2.2 1.5 3.8 0-1.6.5-3.1 1.5-3.8C14.5 1.5 16 2 16 3.5 16 4.8 14.5 6 12 6z'],
      compass: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M15.5 8.5l-2 5-5 2 2-5z'],
      user: ['M12 11a3.7 3.7 0 1 0 0-7.4A3.7 3.7 0 0 0 12 11z', 'M5 20a7 7 0 0 1 14 0'],
      book: ['M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22.5z', 'M12 3h5.5A2.5 2.5 0 0 1 20 5.5v17a2.5 2.5 0 0 0-2.5-2.5H12z', 'M12 3v17'],
      memory: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 1 3.5 10.9c-.7.5-1 1.2-1 2.1h-5c0-.9-.3-1.6-1-2.1A6 6 0 0 1 12 3z'],
      image: ['M4 5h16v14H4z', 'M8 10a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 8 10z', 'M4 17l4.5-4.5 3 3L16 11l4 4'],
      pen: ['M5 19l.8-3.8L15.5 5.5l3 3L8.8 18.2z', 'M14 7l3 3'],
      refresh: ['M19 12a7 7 0 1 1-2.1-5', 'M19 4v5h-5'],
      trophy: ['M8 4h8v5a4 4 0 0 1-8 0z', 'M8 6H5a3 3 0 0 0 3.5 4', 'M16 6h3a3 3 0 0 1-3.5 4', 'M12 13v4', 'M8 20h8'],
      wallet: ['M4 7h16v12H4z', 'M4 7l12-3v3', 'M15 13h2'],
      database: ['M12 4c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z', 'M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'],
      gear: ['M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M12 3v3', 'M12 18v3', 'M3 12h3', 'M18 12h3', 'M5.6 5.6l2.2 2.2', 'M16.2 16.2l2.2 2.2', 'M18.4 5.6l-2.2 2.2', 'M7.8 16.2l-2.2 2.2']
    };

    (paths[name] || paths.sparkle).forEach((d) => {
      const path = doc.createElementNS(svgNs, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.8');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
    });

    return svg;
  }

  function iconButton(label, iconName, className) {
    const button = el('button', className || 'icon-button');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.appendChild(icon(iconName));
    return button;
  }

  function portrait(character, half) {
    const key = character.key;
    const slot = half ? key + '-stage' : key;
    const wrapper = el('div', 'portrait portrait--' + key);
    wrapper.appendChild(el('span', 'portrait-initial', character.name.slice(0, 1)));
    if (character.custom) {
      wrapper.classList.add('portrait--custom', 'portrait--missing');
      return wrapper;
    }
    if (state.artStatus[slot] === 'missing') {
      wrapper.classList.add('portrait--missing');
      return wrapper;
    }
    // 圖片載入成功才放進畫面，缺檔時不會出現破圖圖示。
    const image = doc.createElement('img');
    image.className = 'portrait-image';
    image.alt = character.name + '立繪';
    const show = () => {
      wrapper.classList.add('portrait--loaded');
      wrapper.appendChild(image);
    };
    image.addEventListener('load', () => {
      state.artStatus[slot] = 'ready';
      show();
    });
    image.addEventListener('error', () => {
      state.artStatus[slot] = 'missing';
      wrapper.classList.add('portrait--missing');
    });
    image.src = half ? 'assets/' + key + '-stage.jpg' : 'assets/' + key + '-base.jpg';
    if (state.artStatus[slot] === 'ready') {
      show();
    }
    return wrapper;
  }

  // 眼線對齊裁切：五個數字跟著角色資料走，版位的值留在 CSS。
  function r2Art(character, lazy, half, tag) {
    const art = el(tag || 'div', 'r2-art');
    if (character.custom) {
      art.appendChild(el('span', 'custom-initial', character.name.slice(0, 1)));
      return art;
    }
    const crop = half ? character.stage : character.art;
    const names = { eyeX: '--eye-x', eyeY: '--eye-y', crown: '--crown', chin: '--chin', ar: '--ar' };
    Object.keys(names).forEach((name) => art.style.setProperty(names[name], String(crop[name])));
    const key = character.key;
    const image = el('img');
    image.alt = '';
    if (lazy) {
      image.loading = 'lazy';
    }
    image.addEventListener('error', () => image.remove());
    image.src = 'assets/' + key + (half ? '-stage.jpg' : '-base.jpg');
    art.appendChild(image);
    return art;
  }

  function announce(text) {
    if (announcer) {
      announcer.textContent = '';
      root.setTimeout(() => {
        announcer.textContent = text;
      }, 20);
    }
  }

  let toastTimer = null;
  let toast = null;

  function showToast(text) {
    if (!toast) {
      toast = el('div', 'toast');
      doc.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.hidden = false;
    announce(text);
    root.clearTimeout(toastTimer);
    toastTimer = root.setTimeout(() => {
      toast.hidden = true;
    }, 2500);
  }

  function closeMenu(restore) {
    if (!openedMenu) {
      return;
    }
    const menu = openedMenu;
    openedMenu = null;
    menuSync.clear();
    menu.node.remove();
    const trigger = menu.findTrigger();
    if (trigger) {
      trigger.setAttribute('aria-expanded', 'false');
      if (restore) {
        trigger.focus({ preventScroll: true });
      }
    }
  }

  // 聊天頁重繪後，仍開著的選單要跟上新的按鈕與回覆狀態。
  function syncMenu() {
    if (!openedMenu) {
      return;
    }
    const trigger = openedMenu.findTrigger();
    if (trigger) {
      trigger.setAttribute('aria-expanded', 'true');
    }
    menuSync.forEach((disabled, entry) => {
      entry.setAttribute('aria-disabled', String(disabled()));
    });
  }

  // 選單掛在 body 上，聊天頁重繪時不會被清掉。
  function openMenu(label, findTrigger, items) {
    closeMenu(false);
    const trigger = findTrigger();
    const grouped = items.some((item) => Array.isArray(item.items));
    const node = el('div', grouped ? 'popup-menu popup-menu--sheet' : 'popup-menu');
    node.setAttribute('role', 'menu');
    node.setAttribute('aria-label', label);
    const addItem = (item, parent) => {
      const entry = el(item.href ? 'a' : 'button', 'popup-item');
      if (item.icon) {
        entry.appendChild(icon(item.icon));
      }
      const copy = el('span', 'popup-item-text');
      copy.appendChild(el('span', 'popup-item-label', item.text));
      if (item.note) {
        copy.appendChild(el('span', 'popup-item-note', item.note));
      }
      entry.appendChild(copy);
      if (item.href) {
        entry.href = item.href;
      } else {
        entry.type = 'button';
      }
      entry.setAttribute('role', 'menuitem');
      entry.tabIndex = -1;
      if (item.disabled) {
        entry.setAttribute('aria-disabled', String(item.disabled()));
        menuSync.set(entry, item.disabled);
      }
      entry.addEventListener('click', (event) => {
        event.preventDefault();
        if (item.disabled && item.disabled()) {
          return;
        }
        closeMenu(true);
        if (item.href) {
          root.location.hash = item.href;
        } else {
          item.run();
        }
      });
      parent.appendChild(entry);
    };
    if (grouped) {
      items.forEach((group, index) => {
        if (index) {
          const separator = el('div', 'popup-separator');
          separator.setAttribute('role', 'separator');
          node.appendChild(separator);
        }
        const groupNode = el('div', 'popup-group');
        groupNode.setAttribute('role', 'group');
        const title = el('div', 'popup-group-title', group.label);
        title.id = 'popup-group-title-' + index;
        groupNode.setAttribute('aria-labelledby', title.id);
        groupNode.appendChild(title);
        group.items.forEach((item) => addItem(item, groupNode));
        node.appendChild(groupNode);
      });
    } else {
      items.forEach((item) => addItem(item, node));
    }
    node.addEventListener('keydown', (event) => {
      const entries = Array.from(node.querySelectorAll('[role="menuitem"]'));
      const index = entries.indexOf(doc.activeElement);
      const next = {
        ArrowDown: (index + 1) % entries.length,
        ArrowUp: (index + entries.length - 1) % entries.length,
        Home: 0,
        End: entries.length - 1
      }[event.key];
      if (next !== undefined) {
        event.preventDefault();
        entries[next].focus();
      } else if (event.key === ' ') {
        event.preventDefault();
        doc.activeElement.click();
      } else if (event.key === 'Tab') {
        closeMenu(true);
      }
    });
    doc.body.appendChild(node);
    openedMenu = { node: node, findTrigger: findTrigger };
    trigger.setAttribute('aria-expanded', 'true');

    const sheetAtBottom = grouped && root.matchMedia('(max-width: 1023px)').matches;
    if (!sheetAtBottom) {
      const rect = trigger.getBoundingClientRect();
      const width = node.offsetWidth;
      const height = node.offsetHeight;
      const clamp = (value, max) => Math.max(8, Math.min(value, max));
      const top = rect.bottom + 6 + height <= root.innerHeight - 8 ? rect.bottom + 6 : rect.top - 6 - height;
      node.style.left = clamp(rect.right - width, root.innerWidth - width - 8) + 'px';
      node.style.top = clamp(top, root.innerHeight - height - 8) + 'px';
    }
    const first = node.querySelector('[role="menuitem"]');
    if (first) {
      first.focus({ preventScroll: true });
    }
  }

  function menuButton(className, text, findTrigger, open) {
    const button = el('button', className, text);
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => {
      if (openedMenu && openedMenu.findTrigger() === button) {
        closeMenu(true);
      } else {
        open();
      }
    });
    return button;
  }

  function closeDialog(restore) {
    if (!openedDialog) {
      return;
    }
    openedDialog.remove();
    openedDialog = null;
    app.inert = false;
    sideNav.inert = false;
    const more = app.querySelector('.more-button');
    if (restore && more) {
      more.focus({ preventScroll: true });
    }
  }

  function openDialog(title, build) {
    closeDialog(false);
    const overlay = el('div', 'dialog-overlay');
    const box = el('div', 'dialog');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'dialog-title');
    box.tabIndex = -1;
    const heading = el('h2', 'dialog-title', title);
    heading.id = 'dialog-title';
    box.appendChild(heading);
    const body = el('div', 'dialog-body');
    box.appendChild(body);
    overlay.appendChild(box);
    doc.body.appendChild(overlay);
    openedDialog = overlay;
    app.inert = true;
    sideNav.inert = true;
    build(body);
    focusDialog();
  }

  function dialogFocusables() {
    return Array.from(openedDialog.querySelectorAll(focusSelector)).filter((node) => canTakeFocus(node) && !node.disabled);
  }

  function focusDialog() {
    (dialogFocusables()[0] || openedDialog.firstElementChild).focus();
  }

  function focusDialogIfNeeded() {
    if (openedDialog && !openedDialog.contains(doc.activeElement)) {
      focusDialog();
    }
  }

  function dialogActions(parent, buttons) {
    const actions = el('div', 'dialog-actions');
    buttons.forEach(([text, className, run]) => {
      const button = el('button', className, text);
      button.type = 'button';
      button.addEventListener('click', run);
      actions.appendChild(button);
    });
    parent.appendChild(actions);
  }

  // 換性別後，已載入的稱呼全部重讀。
  function refreshAddress() {
    state.castPromise = null;
    state.collectionsPromise = null;
    ['affinity', 'diary', 'memory'].forEach((kind) => {
      state[kind + 'Data'] = {};
      state[kind + 'Promises'] = {};
    });
    Object.keys(state.chatThreads).forEach((key) => {
      const thread = state.chatThreads[key];
      if (thread.pending) {
        return;
      }
      if (live || thread.messages.length === 1) {
        delete state.chatThreads[key];
        delete state.chatThreadPromises[key];
        return;
      }
      root.api.history(key).then((messages) => {
        thread.messages[0].text = messages[0].text;
      });
    });
    return Promise.all([ensureCast(), ensureCollections()]).then(render, render);
  }

  // 對話與日記只在這台裝置，清除後角色就不認得玩家。
  function forgetField() {
    const card = el('div', 'memory-card');
    const draw = (step) => {
      card.replaceChildren(el('p', '', step === 'ask' ? '確定清除所有角色的對話與日記？清除後無法復原。'
        : step === 'done' ? '對話與日記已清除'
          : step === 'fail' ? '清除失敗，請稍後再試'
            : root.api.forPlayer('對話與日記只存在這個瀏覽器，換裝置或清除瀏覽資料就會消失。清除後，他們會像第一次見到妳。')));
      const actions = el('div', 'memory-actions');
      const add = (text, className, run) => {
        const button = el('button', className, text);
        button.type = 'button';
        button.addEventListener('click', run);
        actions.appendChild(button);
      };
      if (step === 'ask') {
        add('取消', 'small-action', () => draw(''));
        add('確認清除', 'small-action danger-action', () => {
          try {
            root.api.forgetAll();
            ['affinityData', 'affinityPromises', 'chatThreads', 'chatThreadPromises', 'diaryData', 'diaryPromises', 'diaryRead'].forEach((name) => {
              state[name] = {};
            });
            draw('done');
            announce('對話與日記已清除');
          } catch (error) {
            draw('fail');
            announce('清除失敗');
          }
        });
      } else {
        add('清除對話與日記', 'small-action danger-action', () => draw('ask'));
      }
      card.appendChild(actions);
    };
    draw('');
    return card;
  }

  if (deviceMemory) {
    // 新日記寫好後換掉舊資料；不重畫，免得打斷正在輸入的字。
    root.api.onDiary = (key) => {
      delete state.diaryData[key];
      delete state.diaryPromises[key];
      state.diaryRead[key] = false;
      ensureKeyedData('diary', key).catch(() => null);
    };

    // 好感有變就重抓；升階時說一聲，不重畫，免得打斷正在輸入的字。
    root.api.onLove = (key, reached) => {
      delete state.affinityData[key];
      delete state.affinityPromises[key];
      state.wallet = null;
      if (reached) {
        const text = '和' + findCharacter(key).name + '的關係變成「' + reached + '」了';
        showToast(text);
        announce(text);
      }
    };
  }

  function openFeedback(key) {
    openDialog('意見回報', (body) => {
      body.appendChild(el('p', 'form-note', '選一項就會送出。只送出這個選項，不會附上對話。'));
      const send = (kind) => () => {
        closeDialog(true);
        root.api.feedback(kind, key).then((ok) => {
          const text = ok ? '收到了，謝謝' : '沒有送出去，請稍後再試';
          showToast(text);
          announce(text);
        });
      };
      const choices = el('div', 'feedback-choices');
      body.appendChild(choices);
      dialogActions(choices, [
        ['聊得很開心', 'secondary-button', send('good')],
        ['回覆不通順', 'secondary-button', send('odd')],
        ['記錯或亂編往事', 'secondary-button', send('memory')],
        ['不像這個角色', 'secondary-button', send('character')],
        ['等太久或常忙線', 'secondary-button', send('slow')],
        ['畫面有問題', 'secondary-button', send('broken')],
        ['內容讓人不舒服', 'secondary-button', send('unsafe')]
      ]);
      dialogActions(body, [['取消', 'secondary-button', () => closeDialog(true)]]);
    });
  }

  function shareCharacter(key) {
    const character = findCharacter(key);
    const url = new URL('c/' + key + '.html', root.location.href.split('#')[0]).href;
    if (root.navigator.share) {
      root.navigator.share({ title: character.name + '｜夜信', text: character.tagline, url: url }).catch(() => null);
      return;
    }
    root.navigator.clipboard.writeText(url).then(() => showToast('連結已複製'), () => showToast(url));
  }

  // 性別選了就存；我的身份與設定頁共用。
  function genderField() {
    const group = el('fieldset', 'memory-card settings-group');
    const legend = root.api.forPlayer('妳的性別');
    group.appendChild(el('legend', 'visually-hidden', legend));
    const title = el('h3', '', legend);
    title.setAttribute('aria-hidden', 'true');
    group.appendChild(title);
    const radios = [['女性', '女生，角色稱呼「妳」'], ['男性', '男生，角色稱呼「你」']].map(([value, text]) => {
      const label = el('label', 'settings-option');
      const radio = doc.createElement('input');
      radio.type = 'radio';
      radio.name = 'player-gender';
      radio.value = value;
      radio.checked = root.api.playerGender() === value;
      radio.addEventListener('change', () => {
        root.api.savePlayerGender(value).then(() => {
          showToast('已儲存，接下來的回覆會用「' + root.api.forPlayer('妳') + '」');
          return refreshAddress();
        }, (error) => {
          radios.forEach((item) => { item.checked = item.value === root.api.playerGender(); });
          showToast(error.message);
        });
      });
      label.appendChild(radio);
      label.appendChild(doc.createTextNode(text));
      group.appendChild(label);
      return radio;
    });
    return group;
  }

  function valuePromise(value) {
    return value && typeof value.then === 'function' ? value : Promise.resolve(value);
  }

  function modelInfo() {
    if (typeof root.api.models !== 'function') {
      return null;
    }
    try {
      return root.api.models();
    } catch (error) {
      return null;
    }
  }

  function modelField(title, name, current, choices, save, card) {
    const group = el('fieldset', (card ? 'memory-card ' : '') + 'settings-group reply-mode');
    group.appendChild(el('legend', 'field-label', title));
    let selected = current;
    const radios = choices.map(([value, text, locked]) => {
      const label = el('label', locked === true ? 'reply-mode-option reply-mode-option--locked' : 'reply-mode-option');
      const radio = doc.createElement('input');
      radio.type = 'radio';
      radio.name = name;
      radio.value = value;
      radio.disabled = locked === true;
      const copy = el('span', 'reply-mode-text', text);
      label.appendChild(radio);
      label.appendChild(copy);
      group.appendChild(label);
      radio.addEventListener('change', () => {
        if (!radio.checked || radio.value === selected) {
          draw();
          return;
        }
        const chosen = radio.value;
        const finish = () => {
          selected = chosen;
          draw();
          showToast('已儲存');
        };
        let saved;
        try {
          saved = save(chosen);
        } catch (error) {
          draw();
          showToast(error.message);
          return;
        }
        if (saved && typeof saved.then === 'function') {
          saved.then(finish, (error) => {
            draw();
            showToast(error.message);
          });
        } else {
          finish();
        }
      });
      return { input: radio, label: label, value: value };
    });
    const draw = () => {
      radios.forEach((item) => {
        item.input.checked = item.value === selected;
        item.label.classList.toggle('reply-mode-option--selected', item.value === selected);
      });
    };
    draw();
    return group;
  }

  function modelChoices(info, first = []) {
    const locked = (info.locked || []).map((item) => [item.code, item.code + '（' + item.note + '）', true]);
    return [...first, ...info.options.map((code) => [code, code]), ...locked];
  }

  function modelFieldAsync(title, name, readCurrent, first, save, card) {
    const info = modelInfo();
    if (!info) {
      return null;
    }
    const slot = el('div', 'model-field-slot');
    valuePromise(info).then((data) => {
      if (!data || !Array.isArray(data.options)) {
        throw new Error('models unavailable');
      }
      return valuePromise(readCurrent(data)).then((current) => {
        const code = typeof current === 'string' ? current : (current && current.code) || '';
        const field = modelField(title, name, code, modelChoices(data, first), save, card);
        if (slot.isConnected) {
          slot.replaceWith(field);
        }
      });
    }).catch(() => slot.remove());
    return slot;
  }

  function defaultModelField() {
    return modelFieldAsync('預設模型', 'default-model', (info) => info.default,
      [], (code) => root.api.setModel(code), true);
  }

  function characterModelField(key, onSaved) {
    const save = (code) => {
      const saved = root.api.setCharacterModel(key, code);
      const done = () => {
        if (typeof onSaved === 'function') {
          onSaved();
        }
      };
      if (saved && typeof saved.then === 'function') {
        return saved.then((result) => {
          done();
          return result;
        });
      }
      done();
      return saved;
    };
    return modelFieldAsync('這個角色的模型', 'character-model-' + key, () => root.api.characterModel(key),
      [['', '跟隨預設']], save, false);
  }

  function openPersona(key) {
    const stored = asObject(readStore(personaKey));
    const own = asObject(stored.byCharacter)[key];
    const current = asObject(own || stored.shared);
    openDialog('我的身份', (body) => {
      body.appendChild(el('p', 'form-note', live ? ta(key) + '會參考這份設定。所有角色共用。'
        : '內測版先存在這台裝置。接上真的 AI 後，' + ta(key) + root.api.forPlayer('才會照這份設定認識妳。')));
      body.appendChild(genderField());
      const field = (label, id, input, max, value) => {
        const wrap = el('div', 'field');
        const labelRow = el('label', 'field-label', label);
        labelRow.setAttribute('for', id);
        input.id = id;
        input.maxLength = max;
        input.value = typeof value === 'string' ? value.slice(0, max) : '';
        wrap.appendChild(labelRow);
        wrap.appendChild(input);
        body.appendChild(wrap);
        return input;
      };
      const name = field(root.api.forPlayer('妳的稱呼'), 'persona-name', el('input', 'text-input'), live ? 20 : 15, live ? '' : current.name);
      const about = field(root.api.forPlayer('關於妳'), 'persona-about', el('textarea', 'textarea'), 500, live ? '' : current.about);
      if (live) {
        let loaded = false;
        dialogActions(body, [
          ['取消', 'secondary-button', () => closeDialog(true)],
          ['儲存', 'primary-button', () => {
            // 舊設定還沒讀到前不存，免得用空白蓋掉。
            if (!loaded) {
              return;
            }
            root.api.saveProfile({ name: name.value.trim(), bio: about.value.trim() }).then(() => {
              closeDialog(true);
              showToast('已儲存');
            }, (error) => showToast(error.message));
          }]
        ]);
        root.api.profile().then((profile) => {
          name.value = profile.name;
          about.value = profile.bio;
          loaded = true;
        }, (error) => showToast(error.message));
        return;
      }
      const scope = el('fieldset', 'dialog-scope');
      scope.appendChild(el('legend', 'visually-hidden', '套用範圍'));
      const radios = [['shared', '所有角色共用'], ['own', '只給這個角色']].map(([value, text]) => {
        const label = el('label', 'settings-option');
        const radio = doc.createElement('input');
        radio.type = 'radio';
        radio.name = 'persona-scope';
        radio.value = value;
        radio.checked = value === (own ? 'own' : 'shared');
        label.appendChild(radio);
        label.appendChild(doc.createTextNode(text));
        scope.appendChild(label);
        return radio;
      });
      body.appendChild(scope);
      dialogActions(body, [
        ['取消', 'secondary-button', () => closeDialog(true)],
        ['儲存', 'primary-button', () => {
          const data = asObject(readStore(personaKey));
          const byCharacter = asObject(data.byCharacter);
          const value = { name: name.value.trim(), about: about.value.trim() };
          if (radios[1].checked) {
            byCharacter[key] = value;
          } else {
            data.shared = value;
            delete byCharacter[key];
          }
          data.byCharacter = byCharacter;
          const ok = writeStore(personaKey, data);
          closeDialog(true);
          showToast(ok ? '已儲存' : '無法寫入這台裝置，只在這次瀏覽有效');
        }]
      ]);
    });
  }

  function replyModeField(key) {
    const group = el('fieldset', 'settings-group reply-mode');
    group.hidden = true;
    group.appendChild(el('legend', 'field-label', '回覆長度'));
    let current = 'chat';
    let busy = false;
    const radios = [
      ['chat', '短聊：像傳訊息，一則約 20 到 60 字'],
      ['story', '劇情：像小說，一則約 250 到 550 字，等待較久']
    ].map(([value, text]) => {
      const label = el('label', 'reply-mode-option');
      const radio = doc.createElement('input');
      radio.type = 'radio';
      radio.name = 'reply-mode';
      radio.value = value;
      const copy = el('span', 'reply-mode-text', text);
      label.appendChild(radio);
      label.appendChild(copy);
      group.appendChild(label);
      radio.addEventListener('change', () => {
        if (busy || !radio.checked || radio.value === current) {
          draw();
          return;
        }
        const next = radio.value;
        busy = true;
        radios.forEach((item) => { item.input.disabled = true; });
        const finish = () => {
          busy = false;
          radios.forEach((item) => { item.input.disabled = false; });
          draw();
        };
        root.api.saveReplyMode(key, next).then((data) => {
          current = data.mode === 'story' ? 'story' : 'chat';
          if (state.chatThreads[key]) state.chatThreads[key].mode = current;
          finish();
          showToast(next === 'story' ? '已切換成劇情，下一則回覆生效' : '已切換成短聊，下一則回覆生效');
        }, (error) => {
          finish();
          showToast(error.message);
        });
      });
      return { input: radio, label: label, value: value };
    });
    const draw = () => {
      radios.forEach((item) => {
        item.input.checked = item.value === current;
        item.label.classList.toggle('reply-mode-option--selected', item.value === current);
      });
    };
    root.api.replyMode(key).then((data) => {
      if (!data.available) {
        group.remove();
        return;
      }
      current = data.mode === 'story' ? 'story' : 'chat';
      draw();
      group.hidden = false;
    }, () => group.remove());
    return group;
  }

  function buildStyleSection(body, key, onModelSaved) {
    if (typeof root.api.replyMode === 'function') {
      body.appendChild(replyModeField(key));
    }
    const characterModel = characterModelField(key, onModelSaved);
    if (characterModel) {
      body.appendChild(characterModel);
    }
    body.appendChild(el('p', 'form-note', '只影響寫法；' + ta(key) + '的底線、記憶與關係階段不會因此改變。'));
    const wrap = el('div', 'field');
    const label = el('label', 'field-label', '字數、格式、狀態欄、內心獨白、要不要代寫台詞');
    label.setAttribute('for', 'style-text');
    const input = el('textarea', 'textarea');
    input.id = 'style-text';
    input.maxLength = 300;
    wrap.appendChild(label);
    wrap.appendChild(input);
    body.appendChild(wrap);
    const presets = el('div', 'style-presets');
    body.appendChild(presets);
    let loaded = false;
    root.api.stylePresets().then((list) => list.forEach((preset) => {
      const button = el('button', 'secondary-button', preset.label);
      button.type = 'button';
      button.addEventListener('click', () => {
        const now = input.value.trim();
        if (!loaded) {
          showToast('舊設定還在載入，請稍候');
        } else if (now.includes(preset.text)) {
          showToast('已經加過了');
        } else if ((now + '\n' + preset.text).length > input.maxLength) {
          showToast('超過 300 字，請先刪短');
        } else {
          input.value = now ? now + '\n' + preset.text : preset.text;
        }
      });
      presets.appendChild(button);
    }), () => {});
    dialogActions(body, [
      ['取消', 'secondary-button', () => closeDialog(true)],
      ['儲存', 'primary-button', () => {
        // 舊設定還沒讀到前不存，免得用空白蓋掉。
        if (!loaded) {
          return;
        }
        root.api.saveStyle(key, input.value.trim()).then(() => {
          closeDialog(true);
          showToast('已儲存');
        }, (error) => showToast(error.message));
      }]
    ]);
    root.api.style(key).then((data) => {
      input.value = data.text || '';
      loaded = true;
    }, (error) => showToast(error.message));
  }

  function effectiveModelCode(key) {
    if (typeof root.api.models !== 'function') {
      return Promise.resolve('');
    }
    return valuePromise(modelInfo()).then((info) => {
      if (!info) {
        return '';
      }
      const current = typeof root.api.characterModel === 'function' ? root.api.characterModel(key) : '';
      return valuePromise(current).then((value) => {
        const own = typeof value === 'string' ? value : (value && value.code) || '';
        return own || info.default || '';
      });
    }).catch(() => '');
  }

  function buildVersionSection(body, key) {
    let modelLine = null;
    const refreshModelLine = () => {
      const line = modelLine;
      if (!line || !line.isConnected) {
        return;
      }
      effectiveModelCode(key).then((code) => {
        if (line !== modelLine || !line.isConnected) {
          return;
        }
        if (!code) {
          line.hidden = true;
          return;
        }
        line.textContent = '目前生效的模型代號：' + code;
        line.hidden = false;
      });
    };
    const draw = (data) => {
      // 回應回來時對話框可能已經關掉。
      if (!body.isConnected) {
        return;
      }
      body.replaceChildren();
      modelLine = el('p', 'form-note');
      modelLine.hidden = true;
      body.appendChild(modelLine);
      refreshModelLine();
      [['這段對話目前使用', data.pinned], ['最新版本', data.current]].forEach(([title, info]) => {
        const card = el('div', 'memory-card');
        card.appendChild(el('h3', '', title));
        card.appendChild(el('p', '', '規則：' + info.rules));
        body.appendChild(card);
      });
      const mode = el('p', 'form-note mode-note');
      body.appendChild(mode);
      root.api.mode(key).then((info) => {
        mode.textContent = info.text;
        mode.hidden = !info.text;
      }, () => mode.remove());
      if (data.upgradable) {
        body.appendChild(el('p', 'form-note', '不升級就維持原本的模型與規則。'));
        dialogActions(body, [['升級到新版', 'primary-button', () => {
          root.api.upgradeVersion(key).then(draw, (error) => showToast(error.message));
        }]]);
      } else {
        body.appendChild(el('p', 'form-note', '已經是最新版'));
      }
    };
    body.appendChild(el('p', 'form-note', '載入中…'));
    root.api.version(key).then(draw, (error) => {
      if (body.isConnected) {
        body.firstElementChild.textContent = error.message;
      }
    });
    return refreshModelLine;
  }

  function openReplySettings(key) {
    openDialog('回覆設定', (body) => {
      const style = el('section', 'reply-settings-section');
      const version = el('section', 'reply-settings-version');
      body.appendChild(style);
      body.appendChild(version);
      const refreshModelLine = buildVersionSection(version, key);
      buildStyleSection(style, key, refreshModelLine);
    });
  }

  function openSavedReplies(key) {
    openDialog('收藏夾', (body) => {
      const draw = () => {
        body.replaceChildren();
        const items = savedReplies(key);
        if (!items.length) {
          body.appendChild(el('p', 'empty-text', '還沒有收藏'));
        }
        items.forEach((text) => {
          const card = el('article', 'memory-card');
          card.appendChild(el('p', 'saved-text', text));
          dialogActions(card, [['移除', 'small-action', () => {
            setReplySaved(key, text, false);
            draw();
            focusDialog();
          }]]);
          body.appendChild(card);
        });
        dialogActions(body, [['關閉', 'secondary-button', () => closeDialog(true)]]);
      };
      draw();
    });
  }

  function timelineShort(id, lines) {
    const text = String(id);
    const six = text.slice(0, 6);
    const repeated = lines.some((line) => line.id !== id && String(line.id).slice(0, 6) === six);
    return text.slice(0, repeated ? 8 : 6);
  }

  function timelineDepth(line, lines) {
    let depth = 0;
    let parent = line.parent;
    const seen = new Set([String(line.id)]);
    while (parent !== null && parent !== undefined && !seen.has(String(parent))) {
      seen.add(String(parent));
      const next = lines.find((item) => String(item.id) === String(parent));
      if (!next) {
        break;
      }
      depth += 1;
      parent = next.parent;
    }
    return depth;
  }

  function orderTimelineLines(lines) {
    const active = lines.find((line) => line.active);
    const rest = lines.filter((line) => line !== active);
    const original = new Map(lines.map((line, index) => [String(line.id), index]));
    const byParent = new Map();
    const roots = [];
    rest.forEach((line) => {
      const hasParent = line.parent !== null && line.parent !== undefined
        && rest.some((item) => String(item.id) === String(line.parent));
      if (!hasParent) {
        roots.push(line);
        return;
      }
      const key = String(line.parent);
      if (!byParent.has(key)) {
        byParent.set(key, []);
      }
      byParent.get(key).push(line);
    });
    const ordered = [];
    const seen = new Set();
    const visit = (line) => {
      const id = String(line.id);
      if (seen.has(id)) {
        return;
      }
      seen.add(id);
      ordered.push(line);
      (byParent.get(id) || []).slice()
        .sort((a, b) => original.get(String(a.id)) - original.get(String(b.id)))
        .forEach(visit);
    };
    roots.slice().sort((a, b) => original.get(String(a.id)) - original.get(String(b.id))).forEach(visit);
    rest.slice().sort((a, b) => original.get(String(a.id)) - original.get(String(b.id))).forEach(visit);
    return active ? [active].concat(ordered) : ordered;
  }

  function focusTimelineControl() {
    const target = app.querySelector('.timeline-button') || app.querySelector('.more-button');
    if (target) {
      target.focus({ preventScroll: true });
    }
  }

  function retryTimelineLoad(key) {
    const button = app.querySelector('.timeline-button');
    if (button) {
      button.textContent = '正在讀取時間線……';
      button.dataset.state = 'loading';
      button.setAttribute('aria-disabled', 'true');
    }
    const done = () => {
      const route = routeInfo();
      if (route.name === 'chat' && route.key === key) {
        render();
      }
    };
    ensureTimelines(key, true).then(done, done);
  }

  function openTimelines(key) {
    let dialogNode = null;
    let lines = [];
    let loading = true;
    let loadError = '';
    let switchError = '';
    let switching = false;
    let switchingId = null;

    const closeToButton = () => {
      closeDialog(false);
      focusTimelineControl();
    };

    const finishSwitch = (dialog, draw, ok) => {
      if (ok !== true) {
        switching = false;
        switchingId = null;
        switchError = '切換失敗，仍在原本的時間線。';
        if (openedDialog === dialog) {
          draw();
        }
        return;
      }
      const draft = state.chatDrafts[key];
      clearCharacterScreenState(key);
      if (draft !== undefined) {
        state.chatDrafts[key] = draft;
      }
      state.timelineFocus = key;
      if (openedDialog === dialog) {
        closeDialog(false);
      }
      render();
    };

    openDialog('選擇時間線', (body) => {
      dialogNode = openedDialog;
      const dialog = dialogNode;
      const load = () => {
        Promise.resolve().then(() => root.api.timelines(key)).then((fresh) => {
          state.timelines[key] = fresh;
          delete state.timelinePromises[key];
          delete state.timelineErrors[key];
          if (openedDialog !== dialog) {
            return;
          }
          lines = fresh;
          loading = false;
          loadError = '';
          draw();
        }, () => {
          delete state.timelines[key];
          delete state.timelinePromises[key];
          state.timelineErrors[key] = true;
          if (openedDialog !== dialog) {
            return;
          }
          loading = false;
          loadError = '時間線讀取失敗，請稍後再試。';
          draw();
        });
      };
      const retryLoad = () => {
        if (loading) {
          return;
        }
        loading = true;
        loadError = '';
        draw();
        load();
      };
      const draw = () => {
        if (openedDialog !== dialog) {
          return;
        }
        body.replaceChildren();
        body.appendChild(el('p', 'form-note', '切換到另一條線會回到那條線最後的內容，原線會保留。'));
        if (loading) {
          body.appendChild(el('p', 'form-note', '正在讀取時間線……'));
        } else if (loadError) {
          const error = el('p', 'history-error', loadError);
          error.setAttribute('role', 'alert');
          body.appendChild(error);
        } else {
          orderTimelineLines(lines).forEach((line) => {
            const button = el('button', 'timeline-item');
            button.type = 'button';
            button.dataset.id = String(line.id);
            const depth = line.active ? 0 : timelineDepth(line, lines);
            button.dataset.depth = String(depth);
            button.style.setProperty('--timeline-indent', (Math.min(depth, 3) * 18) + 'px');
            button.disabled = switching;
            if (line.active) {
              button.setAttribute('aria-current', 'true');
            }
            const head = el('span', 'timeline-item-head');
            head.appendChild(el('span', 'timeline-name', line.name || '最初'));
            head.appendChild(el('span', 'timeline-code', '#' + timelineShort(line.id, lines)));
            button.appendChild(head);
            if (line.parent) {
              const parent = lines.find((item) => item.id === line.parent);
              button.appendChild(el('span', 'timeline-meta', '從「' + (parent ? parent.name : '未知時間線') + '」分出'));
            }
            const marks = [];
            if (line.active) {
              marks.push('使用中');
            }
            if (line.restore === 'full') {
              marks.push('完整還原');
            }
            if (line.restore === 'approximate') {
              marks.push('約略還原');
            }
            if (switching && String(switchingId) === String(line.id)) {
              marks.push('正在切換');
            }
            if (marks.length) {
              button.appendChild(el('span', 'timeline-meta', marks.join('・')));
            }
            button.addEventListener('click', () => {
              if (switching) {
                return;
              }
              if (line.active) {
                closeToButton();
                return;
              }
              switching = true;
              switchingId = line.id;
              switchError = '';
              draw();
              Promise.resolve().then(() => root.api.useTimeline(key, line.id)).then(
                (ok) => finishSwitch(dialog, draw, ok),
                () => finishSwitch(dialog, draw, false)
              );
            });
            body.appendChild(button);
          });
        }
        if (switchError) {
          const error = el('p', 'history-error', switchError);
          error.setAttribute('role', 'alert');
          body.appendChild(error);
        }
        const actions = [];
        if (loadError && !loading) {
          actions.push(['重試', 'secondary-button', retryLoad]);
        }
        actions.push(['關閉', 'secondary-button', closeToButton]);
        dialogActions(body, actions);
        focusDialogIfNeeded();
      };
      load();
      draw();
    });
  }

  function openRewind(key, selectedMessage) {
    const thread = state.chatThreads[key];
    const messages = thread ? thread.messages.slice() : [];
    const character = findCharacter(key);
    const characterName = character ? character.name : '角色';
    const errorMessage = (error) => error && error.message ? error.message : String(error || '未知錯誤');
    const timelinePromise = Promise.resolve().then(() => root.api.timelines(key)).then((lines) => {
      const active = lines.find((line) => line.active);
      if (!active) {
        throw new Error('找不到目前使用中的時間線');
      }
      return { parent: active.id, count: lines.length };
    }).then((info) => ({ info: info }), (error) => ({ error: errorMessage(error) }));
    let dialogNode = null;
    let currentSelection = null;

    const speaker = (message) => {
      if (message.role === 'user' || message.role === 'player') {
        return '你';
      }
      return message.role === 'assistant' || message.role === 'character' ? characterName : '系統';
    };
    const historyItem = (message, label) => {
      const item = el('div', 'history-context-item');
      item.appendChild(el('p', 'history-context-speaker', label + '・' + speaker(message)));
      item.appendChild(el('p', 'history-context-text', message.text || ''));
      return item;
    };
    const makeRequestId = () => root.crypto && typeof root.crypto.randomUUID === 'function'
      ? root.crypto.randomUUID()
      : Date.now() + '-' + Math.random().toString(36).slice(2);

    openDialog('對話紀錄', (body) => {
      dialogNode = openedDialog;
      const list = () => {
        currentSelection = null;
        body.replaceChildren();
        const available = messages.filter((message) =>
          Number.isSafeInteger(message.id)
          && ['user', 'player', 'assistant', 'character'].indexOf(message.role) !== -1);
        if (!available.length) {
          body.appendChild(el('p', 'empty-text', '還沒有可以選的訊息'));
        }
        available.forEach((message) => {
          const button = el('button', 'history-item');
          button.type = 'button';
          button.dataset.id = String(message.id);
          button.appendChild(el('span', 'history-speaker', speaker(message)));
          button.appendChild(el('span', 'history-text', message.text || ''));
          button.addEventListener('click', () => confirmSelection(message));
          body.appendChild(button);
        });
        dialogActions(body, [['關閉', 'secondary-button', () => closeDialog(true)]]);
        focusDialogIfNeeded();
      };

      const rewind = (message) => {
        if (!thread) {
          return;
        }
        const index = thread.messages.indexOf(message);
        if (thread.pending || index === -1) {
          return;
        }
        const previous = thread.messages.slice(0, index).reverse()
          .find((item) => Number.isSafeInteger(item.id));
        const rewindId = previous ? previous.id : (live ? undefined : 0);
        const previousDraft = state.chatDrafts[key];
        const apply = () => {
          thread.messages.splice(index);
          state.chatDrafts[key] = message.text;
          state.repairOpen[key] = false;
          thread.lastCost = '';
          ['memory', 'diary', 'affinity'].forEach((kind) => {
            if (state[kind + 'Data']) delete state[kind + 'Data'][key];
            if (state[kind + 'Promises']) delete state[kind + 'Promises'][key];
          });
          state.diaryRead[key] = false;
        };
        state.chatDrafts[key] = message.text;
        thread.pending = true;
        closeDialog(true);
        render();
        Promise.resolve().then(() => root.api.rewind(key, rewindId)).then(() => {
          apply();
          settleThread(key, thread);
        }, (error) => {
          if (previousDraft === undefined) {
            delete state.chatDrafts[key];
          } else {
            state.chatDrafts[key] = previousDraft;
          }
          showToast(error.message || '回溯失敗，資料未變更。');
          settleThread(key, thread);
        });
      };

      const confirmSelection = (message) => {
        const index = messages.indexOf(message);
        const player = message.role === 'user' || message.role === 'player';
        let pointIndex = index;
        if (player) {
          pointIndex = -1;
          for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
            if (Number.isSafeInteger(messages[cursor].id)) {
              pointIndex = cursor;
              break;
            }
          }
        }
        const point = pointIndex >= 0 && Number.isSafeInteger(messages[pointIndex].id)
          ? messages[pointIndex] : null;
        const context = {
          message: message,
          index: index,
          player: player,
          point: point,
          afterCount: point ? messages.slice(pointIndex + 1).filter((item) => Number.isSafeInteger(item.id)).length : 0,
          requestId: makeRequestId(),
          name: '',
          nameInitialized: false,
          userNamed: false,
          parent: null,
          preview: point ? 'loading' : 'none',
          restore: '',
          previewError: '',
          createError: '',
          branchCreated: false,
          busy: false
        };
        currentSelection = context;

        const isCurrent = () => openedDialog === dialogNode && currentSelection === context;
        let slots = null;
        let input = null;
        const draw = () => {
          if (!isCurrent()) {
            return;
          }
          if (!slots) {
            body.replaceChildren();
            slots = {
              context: el('div', 'history-confirm-stack'),
              summary: el('div', 'history-confirm-stack'),
              preview: el('div', 'history-confirm-stack'),
              error: el('div', 'history-confirm-stack'),
              actions: el('div', 'history-confirm-stack')
            };
            const field = el('div', 'field history-name-field');
            const label = el('label', 'field-label', '新時間線名稱');
            label.htmlFor = 'timeline-name';
            input = el('input', 'text-input');
            input.type = 'text';
            input.id = 'timeline-name';
            input.name = 'timeline-name';
            input.maxLength = 20;
            input.addEventListener('input', () => {
              context.name = input.value;
              context.nameInitialized = true;
              context.userNamed = true;
            });
            input.addEventListener('compositionstart', () => {
              context.userNamed = true;
            });
            input.addEventListener('compositionend', () => {
              context.name = input.value;
              context.nameInitialized = true;
            });
            field.appendChild(label);
            field.appendChild(input);
            body.appendChild(slots.context);
            body.appendChild(slots.summary);
            body.appendChild(slots.preview);
            body.appendChild(field);
            body.appendChild(slots.error);
            body.appendChild(slots.actions);
          }

          slots.context.replaceChildren();
          if (index > 0) {
            slots.context.appendChild(historyItem(messages[index - 1], '前一則'));
          }
          slots.context.appendChild(historyItem(message, '選中的訊息'));
          if (index + 1 < messages.length) {
            slots.context.appendChild(historyItem(messages[index + 1], '後一則'));
          }

          slots.summary.replaceChildren();
          if (player) {
            slots.summary.appendChild(el('p', 'history-summary', '新時間線會停在這句之前，這句會放進輸入框，可以直接送出或修改。'));
            if (point) {
              slots.summary.appendChild(el('p', 'history-summary', '後面 ' + context.afterCount + ' 則不會帶過去。'));
            } else {
              slots.summary.appendChild(el('p', 'history-summary', '這是第一句，前面沒有可以保留的紀錄。'));
            }
            slots.summary.appendChild(el('p', 'form-note', '這則之後的對話會移除，無法復原。'));
          } else if (context.afterCount) {
            slots.summary.appendChild(el('p', 'history-summary', '新時間線會保留到這一則，後面 ' + context.afterCount + ' 則不會帶過去。'));
          } else {
            slots.summary.appendChild(el('p', 'history-summary', '新時間線會保留到這一則。'));
          }
          slots.summary.appendChild(el('p', 'form-note', '原本的時間線不會改變。'));

          slots.preview.replaceChildren();
          if (context.preview === 'loading') {
            slots.preview.appendChild(el('p', 'form-note', '正在讀取還原程度……'));
          } else if (context.preview === 'error') {
            slots.preview.appendChild(el('p', 'history-error', '還原預覽讀取失敗：' + context.previewError));
          } else if (context.preview === 'ready') {
            slots.preview.appendChild(el('p', 'history-restore-label', '還原程度'));
            const restore = el('div', 'history-restore');
            restore.dataset.restore = context.restore;
            restore.appendChild(el('p', '', context.restore === 'full' ? '完整還原' : '約略還原'));
            if (context.restore === 'approximate') {
              restore.appendChild(el('p', 'form-note', '這是舊紀錄。對話會完整保留，好感和部分記憶只能大致還原。'));
            }
            slots.preview.appendChild(restore);
          }

          input.disabled = context.busy;
          const shownName = context.nameInitialized ? context.name : '分支 1';
          if (!context.userNamed && input.value !== shownName) {
            input.value = shownName;
          }

          slots.error.replaceChildren();
          if (context.createError) {
            const error = el('p', 'history-error', context.createError);
            error.setAttribute('role', 'alert');
            slots.error.appendChild(error);
          }

          const actions = el('div', 'dialog-actions');
          const cancel = el('button', 'secondary-button', '取消');
          cancel.type = 'button';
          cancel.disabled = context.busy;
          cancel.addEventListener('click', () => list());
          actions.appendChild(cancel);
          if (point && !context.branchCreated) {
            const create = el('button', 'primary-button', context.busy ? '正在分出時間線' : '開新時間線');
            create.type = 'button';
            create.disabled = context.busy || context.preview !== 'ready';
            create.addEventListener('click', () => {
              if (context.busy || context.preview !== 'ready' || context.parent === null || context.parent === undefined) {
                return;
              }
              context.busy = true;
              context.createError = '';
              draw();
              Promise.resolve().then(() => root.api.createBranch(key, point.id, {
                name: context.name.trim(),
                parent: context.parent,
                requestId: context.requestId
              })).then((line) => {
                if (!line || line.id === undefined || line.id === null) {
                  throw new Error('新時間線沒有可用的識別碼');
                }
                return Promise.resolve().then(() => root.api.useTimeline(key, line.id)).then(
                  (switched) => ({ line: line, switched: switched === true }),
                  () => ({ line: line, switched: false })
                );
              }).then((result) => {
                if (!result.switched) {
                  context.busy = false;
                  context.branchCreated = true;
                  context.createError = '新時間線已建立，但切換失敗，仍在原本的時間線。';
                  if (isCurrent()) {
                    draw();
                  }
                  return;
                }
                const previousDraft = state.chatDrafts[key];
                clearCharacterScreenState(key);
                if (player) {
                  state.chatDrafts[key] = message.text;
                } else if (previousDraft !== undefined) {
                  state.chatDrafts[key] = previousDraft;
                }
                state.timelineFocus = key;
                if (openedDialog === dialogNode) {
                  closeDialog(false);
                }
                render();
              }, (error) => {
                context.busy = false;
                context.createError = '沒有建立成功，原本的對話沒有變動。' + (errorMessage(error) ? ' ' + errorMessage(error) : '');
                if (isCurrent()) {
                  draw();
                }
              });
            });
            actions.appendChild(create);
          }
          if (player) {
            const rewindButton = el('button', 'secondary-button', '在這條線倒回');
            rewindButton.type = 'button';
            rewindButton.disabled = context.busy || !thread || thread.pending;
            rewindButton.addEventListener('click', () => rewind(message));
            actions.appendChild(rewindButton);
          }
          slots.actions.replaceChildren(actions);
          focusDialogIfNeeded();
        };

        draw();
        timelinePromise.then((result) => {
          if (currentSelection !== context) {
            return;
          }
          if (!result.info) {
            context.preview = 'error';
            context.previewError = result.error;
            draw();
            return;
          }
          context.parent = result.info.parent;
          if (!context.nameInitialized) {
            context.name = '分支 ' + (result.info.count + 1);
            context.nameInitialized = true;
          }
          if (!point) {
            context.preview = 'none';
            draw();
            return;
          }
          draw();
          Promise.resolve().then(() => root.api.branchPreview(key, point.id, context.parent)).then((preview) => {
            if (currentSelection !== context) {
              return;
            }
            if (!preview || (preview.restore !== 'full' && preview.restore !== 'approximate')) {
              context.preview = 'error';
              context.previewError = '無法辨識還原程度';
            } else {
              context.preview = 'ready';
              context.restore = preview.restore;
            }
            draw();
          }, (error) => {
            if (currentSelection !== context) {
              return;
            }
            context.preview = 'error';
            context.previewError = errorMessage(error);
            draw();
          });
        });
      };

      list();
      if (selectedMessage && messages.indexOf(selectedMessage) !== -1) {
        confirmSelection(selectedMessage);
      }
    });
    dialogNode = openedDialog;
  }

  function moreButton(key) {
    const find = () => app.querySelector('.more-button');
    return menuButton('quick-key more-button', '更多', find, () => {
      const groups = [
        {
          label: '對話與偏好',
          items: [
            { text: '對話紀錄', icon: 'clock', disabled: () => state.chatThreads[key].pending, run: () => openRewind(key) },
            { text: '回覆設定', icon: 'gear', run: () => openReplySettings(key) },
            { text: '我的身份', icon: 'user', run: () => openPersona(key) },
            { text: '收藏夾', icon: 'bookmark', run: () => openSavedReplies(key) }
          ]
        },
        {
          label: '角色與記錄',
          items: [
            { text: '角色書', icon: 'book', href: '#/character/' + key },
            { text: '記憶', icon: 'memory', href: "#/memory/" + key },
            { text: '心動日記', icon: 'heart', href: '#/diary/' + key }
          ]
        }
      ];
      if (typeof root.api.feedback === 'function') {
        groups.push({
          label: '需要幫忙',
          items: [{ text: '意見回報', icon: 'comment', run: () => openFeedback(key) }]
        });
      }
      openMenu('更多', find, groups);
    });
  }

  doc.addEventListener('pointerdown', (event) => {
    if (!openedMenu) {
      return;
    }
    const trigger = openedMenu.findTrigger();
    if (!openedMenu.node.contains(event.target) && !(trigger && trigger.contains(event.target))) {
      closeMenu(false);
    }
  });

  function cancelMessageHold() {
    if (messageHold) {
      clearTimeout(messageHold.timer);
      messageHold = null;
    }
  }

  doc.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch') {
      return;
    }
    if (messageHold) {
      cancelMessageHold();
      return;
    }
    if (!event.isPrimary) {
      return;
    }
    const target = event.target;
    const bubble = target && target.closest ? target.closest('.message[data-message-id]') : null;
    if (!bubble || (target.closest && target.closest('button, a'))) {
      return;
    }
    const route = routeInfo();
    const thread = route.name === 'chat' && state.chatThreads[route.key];
    if (!thread || thread.pending) {
      return;
    }
    const message = thread.messages.find((item) =>
      String(item.id) === bubble.dataset.messageId
      && ['user', 'player', 'assistant', 'character'].indexOf(item.role) !== -1);
    if (!message) {
      return;
    }
    const hold = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      bubble: bubble,
      key: route.key,
      thread: thread,
      message: message,
      fired: false,
      timer: null
    };
    hold.timer = setTimeout(() => {
      if (messageHold !== hold || !bubble.isConnected
          || routeInfo().name !== 'chat' || routeInfo().key !== hold.key
          || state.chatThreads[hold.key] !== thread || thread.pending) {
        cancelMessageHold();
        return;
      }
      hold.fired = true;
      openRewind(hold.key, hold.message);
    }, 500);
    messageHold = hold;
  }, true);

  doc.addEventListener('pointermove', (event) => {
    if (!messageHold) {
      return;
    }
    if (event.pointerType === 'touch' && event.pointerId !== messageHold.pointerId) {
      cancelMessageHold();
      return;
    }
    if (event.pointerId === messageHold.pointerId
        && Math.hypot(event.clientX - messageHold.x, event.clientY - messageHold.y) > 10) {
      cancelMessageHold();
    }
  }, true);

  doc.addEventListener('pointerup', (event) => {
    if (!messageHold || event.pointerId !== messageHold.pointerId) {
      return;
    }
    const fired = messageHold.fired;
    cancelMessageHold();
    if (fired) {
      suppressLongPressClick = true;
      clearTimeout(suppressLongPressTimer);
      suppressLongPressTimer = setTimeout(() => {
        suppressLongPressClick = false;
      }, 1000);
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  doc.addEventListener('pointercancel', (event) => {
    if (messageHold && event.pointerId === messageHold.pointerId) {
      cancelMessageHold();
    }
  }, true);

  doc.addEventListener('click', (event) => {
    if (!suppressLongPressClick) {
      return;
    }
    suppressLongPressClick = false;
    clearTimeout(suppressLongPressTimer);
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  doc.addEventListener('keydown', (event) => {
    if (event.isComposing) {
      return;
    }
    if (event.key === 'Escape' && (openedMenu || openedDialog)) {
      event.preventDefault();
      if (openedMenu) {
        closeMenu(true);
      } else {
        closeDialog(true);
      }
    } else if (event.key === 'Tab' && openedDialog) {
      const nodes = dialogFocusables();
      const index = nodes.indexOf(doc.activeElement);
      const edge = event.shiftKey ? index <= 0 : index === -1 || index === nodes.length - 1;
      if (edge && nodes.length) {
        event.preventDefault();
        nodes[event.shiftKey ? nodes.length - 1 : 0].focus();
      }
    }
  });
  root.addEventListener('resize', () => {
    closeMenu(false);
    syncJumpLatest();
  });
  root.addEventListener('scroll', () => {
    closeMenu(false);
    markPast();
  });

  // 角色頁名字捲出畫面後，頁首改實色並顯示名字。
  function markPast() {
    const page = app.querySelector('.r2-profile-page');
    if (page) {
      page.classList.toggle('r2-past', page.querySelector('h1').getBoundingClientRect().bottom < 60);
    }
  }

  function syncJumpLatest() {
    const scroll = app.querySelector('.message-scroll');
    const button = app.querySelector('.jump-latest');
    if (!scroll || !button) {
      return;
    }
    const gap = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight;
    button.hidden = gap <= scroll.clientHeight / 3;
  }

  function placeChat(key, scroll, before) {
    // 只有開場白時停在開頭，讓玩家從第一行讀起。
    const openingOnly = scroll.dataset.openingOnly === 'true';
    const toBottom = !openingOnly && (!before || (!state.chatHold && (before.atBottom || state.chatStick)));
    scroll.scrollTop = toBottom ? scroll.scrollHeight : (before ? before.top : 0);
    state.chatStick = false;
    state.chatHold = false;
    if (state.chatJump) {
      // 新回覆到達：捲到使用者那則訊息，從回覆開頭讀起。
      state.chatJump = false;
      const own = Array.from(scroll.querySelectorAll('.message--user')).pop();
      if (own) {
        scroll.scrollTop += own.getBoundingClientRect().top - scroll.getBoundingClientRect().top
          - parseFloat(root.getComputedStyle(scroll).paddingTop) - 14;
      }
    }
  }

  function findCharacter(key) {
    return (state.cast || []).find((character) => character.key === key) || null;
  }

  // 介面提到角色時用的代稱。
  function ta(key) {
    const character = findCharacter(key);
    return character && character.gender === '女性' ? '她' : '他';
  }

  // 自訂角色沒有立繪與標籤，補齊畫面需要的欄位。
  function customCharacter(item) {
    return {
      key: item.key,
      custom: true,
      name: item.name,
      gender: item.gender,
      age: item.age,
      job: item.job || '',
      opening: item.opening || '',
      tagline: item.intro || '',
      identity: [item.job, item.age + '歲'].filter(Boolean).join('・'),
      tags: Array.isArray(item.tags) ? item.tags : [],
      hearts: 0,
      comments: 0,
      textCost: 5
    };
  }

  function ensureCast() {
    if (!state.castPromise) {
      let missingOwn = false;
      const own = live ? root.api.myCharacters().catch(() => {
        missingOwn = true;
        return [];
      }) : Promise.resolve([]);
      state.castPromise = Promise.all([root.api.cast(), own]).then(([cast, mine]) => {
        state.cast = cast.concat(mine.map(customCharacter));
        // 自訂角色沒讀到時，下次換頁再讀一次。
        if (missingOwn) {
          state.castPromise = null;
        }
        return state.cast;
      }, (error) => {
        state.castPromise = null;
        throw error;
      });
    }
    return state.castPromise;
  }

  function ensureCollections() {
    if (!state.collectionsPromise) {
      state.collectionsPromise = root.api.collections().then((collections) => {
        state.collections = collections;
        return collections;
      }, (error) => {
        state.collectionsPromise = null;
        throw error;
      });
    }
    return state.collectionsPromise;
  }

  function ensureWallet() {
    if (state.wallet) {
      return Promise.resolve(state.wallet);
    }
    return root.api.wallet().then((wallet) => {
      state.wallet = wallet;
      return wallet;
    });
  }

  function ensureSuggestions(key) {
    if (state.suggestions[key]) {
      return Promise.resolve(state.suggestions[key]);
    }
    if (!state.suggestionPromises[key]) {
      state.suggestionPromises[key] = root.api.suggest(key).then((items) => {
        state.suggestions[key] = items;
        return items;
      }, (error) => {
        delete state.suggestionPromises[key];
        throw error;
      });
    }
    return state.suggestionPromises[key];
  }

  function ensureThread(key) {
    if (state.chatThreads[key]) {
      return Promise.resolve(state.chatThreads[key]);
    }
    if (!state.chatThreadPromises[key]) {
      const modeRequest = live && typeof root.api.replyMode === 'function'
        ? root.api.replyMode(key).then((data) => data, () => null)
        : Promise.resolve(null);
      const request = Promise.all([root.api.history(key), modeRequest]).then(([messages, modeData]) => {
        if (state.chatThreadPromises[key] !== request) {
          return state.chatThreads[key] || null;
        }
        state.chatThreads[key] = {
          messages: messages.map((message) => ({
            id: message.id,
            role: message.role === 'player' ? 'user' : message.role,
            text: message.text,
            kind: message.kind || 'normal',
            versions: message.versions,
            ver: message.ver,
            at: message.at,
            date: message.date
          })),
          pending: false,
          error: ''
        };
        const thread = state.chatThreads[key];
        if (modeData && modeData.available) {
          thread.mode = modeData.mode;
        }
        refreshAnnotations(key, false);
        return thread;
      }, (error) => {
        if (state.chatThreadPromises[key] === request) {
          delete state.chatThreadPromises[key];
        }
        throw error;
      });
      state.chatThreadPromises[key] = request;
    }
    return state.chatThreadPromises[key];
  }

  function ensureTimelines(key, refresh) {
    if (refresh) {
      delete state.timelines[key];
      delete state.timelinePromises[key];
      delete state.timelineErrors[key];
    }
    if (state.timelines[key]) {
      return Promise.resolve(state.timelines[key]);
    }
    if (!state.timelinePromises[key]) {
      const request = Promise.resolve().then(() => root.api.timelines(key)).then((lines) => {
        if (state.timelinePromises[key] === request) {
          state.timelines[key] = lines;
          delete state.timelinePromises[key];
          delete state.timelineErrors[key];
        }
        return lines;
      }, (error) => {
        if (state.timelinePromises[key] === request) {
          delete state.timelinePromises[key];
          state.timelineErrors[key] = true;
        }
        throw error;
      });
      state.timelinePromises[key] = request;
    }
    return state.timelinePromises[key];
  }

  function ensureKeyedData(kind, key) {
    const dataMap = state[kind + 'Data'];
    const promiseMap = state[kind + 'Promises'];
    if (dataMap[key]) {
      return Promise.resolve(dataMap[key]);
    }
    if (!promiseMap[key]) {
      promiseMap[key] = root.api[kind](key).then((data) => {
        dataMap[key] = data;
        return data;
      }, (error) => {
        delete promiseMap[key];
        throw error;
      });
    }
    return promiseMap[key];
  }

  // 記憶、好感與錢包會在後端變動，下次用到時重抓。
  function forgetCached() {
    state.memoryData = {};
    state.memoryPromises = {};
    state.diaryData = {};
    state.diaryPromises = {};
    state.affinityData = {};
    state.affinityPromises = {};
    state.wallet = null;
    refreshSideBalance();
  }

  function clearCharacterScreenState(key) {
    [
      'chatThreads', 'chatThreadPromises', 'chatDrafts', 'chatSuggestionOpen',
      'timelines', 'timelinePromises', 'timelineErrors', 'suggestions', 'suggestionPromises', 'repairOpen', 'affinityData',
      'affinityPromises', 'diaryData', 'diaryPromises', 'memoryData',
      'memoryPromises', 'diaryRead'
    ].forEach((name) => {
      delete state[name][key];
    });
    state.chatStick = false;
    state.chatJump = false;
    state.chatHold = false;
  }

  function routeInfo() {
    const hash = root.location.hash || '#/';
    const clean = hash.replace(/^#\/?/, '');
    const parts = clean.split('/').filter(Boolean).map((part) => {
      try {
        return decodeURIComponent(part);
      } catch (error) {
        return part;
      }
    });

    if (!parts.length) {
      return { name: 'home' };
    }
    if (parts[0] === 'feed') {
      return { name: 'feed' };
    }
    if (parts[0] === 'collections') {
      return { name: 'collections' };
    }
    if (parts[0] === 'create') {
      return { name: 'create' };
    }
    if (parts[0] === 'changelog') {
      return { name: 'changelog' };
    }
    if (parts[0] === 'me') {
      return { name: 'me' };
    }
    if (parts[0] === 'ranking' || parts[0] === 'rewards' || (parts[0] === 'wallet' && localMemory)) {
      return { name: 'home' };
    }
    if (parts[0] === 'wallet') {
      return { name: 'wallet' };
    }
    if (parts[0] === 'settings') {
      return { name: 'settings', section: parts[1] || '' };
    }
    if (parts[0] === 'character' && parts[1]) {
      return { name: 'character', key: parts[1] };
    }
    if (parts[0] === 'chats') {
      return { name: 'chats' };
    }
    if (parts[0] === 'chat' && parts[1]) {
      return { name: 'chat', key: parts[1] };
    }
    if (parts[0] === 'affinity' && parts[1]) {
      return { name: 'affinity', key: parts[1] };
    }
    if (parts[0] === 'diary' && parts[1]) {
      return { name: 'diary', key: parts[1] };
    }
    if (parts[0] === 'memory' && parts[1]) {
      return {
        name: 'memory',
        key: parts[1]
      };
    }
    return { name: 'home' };
  }

  function routePageName(route) {
    return route.name;
  }

  function loadingPage(route) {
    const page = el('section', 'page loading-page');
    page.dataset.page = routePageName(route);
    const box = el('div', 'loading-box');
    const spinner = el('span', 'loading-spinner');
    spinner.setAttribute('aria-hidden', 'true');
    box.appendChild(spinner);
    box.appendChild(el('p', '', '載入中…'));
    page.appendChild(box);
    return page;
  }

  function prepareRoute(route) {
    return ensureCast().then(() => {
      const tasks = [];
      if (route.key && !findCharacter(route.key)) {
        throw new Error('找不到角色：' + route.key);
      }
      if (route.name === 'collections') {
        tasks.push(ensureCollections());
      }
      if (route.name === 'wallet' || route.name === 'rewards') {
        tasks.push(ensureWallet());
      }
      if (route.name === 'chat') {
        tasks.push(ensureThread(route.key));
        // 時間線清單失敗只藏起線名，不可擋住聊天。
        tasks.push(ensureTimelines(route.key).catch(() => null));
        // 日記提示卡載入失敗不可擋住聊天。
        tasks.push(ensureKeyedData('diary', route.key).catch(() => null));
        if (live) {
          tasks.push(ensureKeyedData('affinity', route.key).catch(() => null));
        }
      }
      if (live && route.name === 'feed') {
        const order = feedOrder();
        tasks.push(ensureThread(order[state.feedIndex % order.length].key));
      }
      if (route.name === 'affinity') {
        tasks.push(ensureKeyedData('affinity', route.key));
      }
      if (route.name === 'diary') {
        tasks.push(ensureKeyedData('diary', route.key));
      }
      if (route.name === 'memory') {
        tasks.push(ensureKeyedData('memory', route.key));
      }
      if (route.name === 'changelog') {
        // 兩個檔各自失敗，不擋住另一區。
        tasks.push(root.api.changelog().then((data) => {
          state.changelog = data;
        }, () => {
          state.changelog = null;
        }));
        tasks.push(root.api.scorecard().then((data) => {
          state.scorecard = data;
        }, () => {
          state.scorecard = null;
        }));
      }
      return Promise.all(tasks);
    });
  }

  const focusSelector = 'a[href]:not([hidden]), button:not([hidden]), input:not([hidden]), textarea:not([hidden]), select:not([hidden])';

  function canTakeFocus(node) {
    return !node.closest('[hidden]') && !(node.tagName === 'INPUT' && node.type === 'hidden');
  }

  function focusables() {
    return Array.from(app.querySelectorAll(focusSelector)).filter(canTakeFocus);
  }

  function focusId(node) {
    return [
      node.tagName,
      node.classList[0],
      // 同名角色的按鈕靠 key 區分，置頂換位後焦點才跟得上。
      (node.dataset && node.dataset.key) || node.getAttribute('aria-label') || node.getAttribute('href') || (node.tagName === 'BUTTON' ? node.textContent : ''),
      node.type === 'radio' ? node.value : node.name
    ].join('|');
  }

  function captureFocus() {
    const active = doc.activeElement;
    if (!active || active === app || !app.contains(active)) {
      return null;
    }
    const nodes = focusables();
    const id = focusId(active);
    return {
      id: id,
      index: Math.max(0, nodes.indexOf(active)),
      nth: nodes.filter((node) => focusId(node) === id).indexOf(active),
      start: active.selectionStart,
      end: active.selectionEnd
    };
  }

  function focusPage() {
    const page = app.firstElementChild;
    if (page) {
      page.tabIndex = -1;
      page.focus({ preventScroll: true });
    }
  }

  function restoreFocus(saved) {
    const nodes = focusables();
    let target = nodes.filter((node) => focusId(node) === saved.id)[saved.nth];
    if (!target || target.disabled) {
      const distance = (node) => Math.abs(nodes.indexOf(node) - saved.index);
      target = nodes.filter((node) => !node.disabled).sort((a, b) => distance(a) - distance(b))[0];
    }
    if (!target) {
      focusPage();
      return;
    }
    target.focus({ preventScroll: true });
    if (typeof saved.start === 'number' && focusId(target) === saved.id && target.setSelectionRange) {
      target.setSelectionRange(saved.start, saved.end);
    }
  }

  function render() {
    const token = ++state.renderToken;
    const route = routeInfo();
    const routeId = route.name + '/' + (route.key || route.section || '');
    if (state.shownRoute && state.shownRoute !== routeId) {
      stopSpeaking();
    }
    if (route.name !== 'settings') {
      state.draftClearAsk = false;
      state.draftCleared = false;
    }
    markSideNav(route);
    app.classList.toggle('r2-wide', ['home', 'ranking', 'character', 'chat'].indexOf(route.name) !== -1);
    // 同一頁重繪時保留舊畫面，不換成載入頁，捲動與焦點才留得住。
    if (state.shownRoute !== routeId) {
      state.refocus = state.refocus || Boolean(captureFocus());
      state.shownRoute = null;
      app.replaceChildren(loadingPage(route));
      syncBackdrop();
    }
    prepareRoute(route).then(() => {
      if (token !== state.renderToken) {
        return;
      }
      const sameRoute = state.shownRoute === routeId;
      const saved = sameRoute ? captureFocus() : null;
      const oldScroll = sameRoute ? app.querySelector('.message-scroll') : null;
      const scrollState = oldScroll ? {
        top: oldScroll.scrollTop,
        atBottom: oldScroll.scrollHeight - oldScroll.scrollTop - oldScroll.clientHeight < 48
      } : null;
      // 同頁重繪會重建按鈕；把正在朗讀的停止狀態接到新按鈕。
      if (sameRoute && speakingButton) {
        speakingButton.speakingRebind = true;
      }
      app.replaceChildren();
      renderRoute(route);
      const view = app.firstElementChild;
      if (view && route.key) {
        view.dataset.tone = route.key;
      }
      // 只有換頁才播進場動畫，同頁重繪不閃動。
      if (view && !sameRoute) {
        view.classList.add('page-enter');
      }
      state.shownRoute = routeId;
      syncBackdrop();
      syncMenu();

      const scroll = app.querySelector('.message-scroll');
      if (scroll) {
        placeChat(route.key, scroll, scrollState);
        syncJumpLatest();
      }
      markPast();
      if (saved) {
        restoreFocus(saved);
      } else if (state.refocus) {
        focusPage();
      }
      state.refocus = false;
      if (state.timelineFocus === route.key) {
        const target = app.querySelector('.timeline-button') || app.querySelector('.more-button');
        if (target) {
          target.focus({ preventScroll: true });
        }
        state.timelineFocus = null;
      }
    }, (error) => {
      if (token !== state.renderToken) {
        return;
      }
      state.shownRoute = null;
      app.replaceChildren(errorPage(route, error));
      syncBackdrop();
    });
  }

  function renderRoute(route) {
    if (route.name === 'feed') {
      renderFeed();
    } else if (route.name === 'collections') {
      renderCollections();
    } else if (route.name === 'create') {
      renderCreate();
    } else if (route.name === 'me') {
      renderMe();
    } else if (route.name === 'changelog') {
      renderChangelog();
    } else if (route.name === 'character') {
      renderCharacter(route.key);
    } else if (route.name === 'ranking') {
      renderRanking();
    } else if (route.name === 'wallet') {
      renderWallet();
    } else if (route.name === 'rewards') {
      renderRewards();
    } else if (route.name === 'settings') {
      renderSettings(route.section);
    } else if (route.name === 'chats') {
      renderChats();
    } else if (route.name === 'chat') {
      renderChat(route.key);
    } else if (route.name === 'affinity') {
      renderAffinity(route.key);
    } else if (route.name === 'diary') {
      renderDiary(route.key);
    } else if (route.name === 'memory') {
      renderMemory(route.key);
    } else {
      renderHome();
    }
  }

  function errorPage(route, error) {
    const page = el('section', 'page simple-page');
    page.dataset.page = routePageName(route);
    const top = lightHeader('載入失敗', '#/');
    page.appendChild(top);
    const box = el('div', 'memory-card');
    box.appendChild(el('h3', '', '暫時載入失敗'));
    box.appendChild(el('p', '', error && error.message ? error.message : '請稍後再試。'));
    const retry = el('button', 'primary-button', '重試');
    retry.type = 'button';
    retry.addEventListener('click', render);
    box.appendChild(retry);
    page.appendChild(box);
    return page;
  }

  function bottomNav(active) {
    const nav = el('nav', 'bottom-nav');
    nav.setAttribute('aria-label', '主要導覽');
    const items = [
      ['home', '#/', '探索', 'compass'],
      ['feed', '#/feed', '沉浸', 'heart'],
      ['create', '#/create', '創角', 'pen'],
      ['chats', '#/chats', '聊天室', 'comment'],
      ['me', '#/me', '我的', 'user']
    ];
    items.forEach((item) => {
      const link = el('a', 'nav-item');
      link.href = item[1];
      if (item[0] === active) {
        link.setAttribute('aria-current', 'page');
      }
      link.appendChild(icon(item[3]));
      link.appendChild(el('span', '', item[2]));
      nav.appendChild(link);
    });
    return nav;
  }

  // 桌面版直欄只建立一次，放在 #app 外面；顯示與否交給 CSS。
  const sideNav = el('nav', 'side-nav');
  sideNav.setAttribute('aria-label', '側邊導覽');
  sideNav.appendChild(el('p', 'side-nav-label', localMemory ? '夜信' : '內測版'));
  const sideItems = [
    ['home', '#/', '探索', 'compass'],
    ['create', '#/create', '創角', 'pen'],
    ['chats', '#/chats', '聊天室', 'comment'],
    ['me', '#/me', '我的', 'user']
  ];
  if (!localMemory) {
    sideItems.push(['wallet', '#/wallet', '錢包', 'wallet']);
  }
  const sideLinks = sideItems.map((item) => {
    const link = el('a', 'side-nav-item');
    link.href = item[1];
    link.appendChild(icon(item[3]));
    link.appendChild(el('span', '', item[2]));
    sideNav.appendChild(link);
    return { name: item[0], link: link };
  });
  doc.body.insertBefore(sideNav, doc.body.firstChild);

  const walletItem = sideLinks.find((item) => item.name === 'wallet');
  const walletBalance = walletItem ? el('span', 'side-nav-balance') : null;
  if (walletItem) {
    walletItem.link.classList.add('side-nav-wallet');
    walletItem.link.appendChild(walletBalance);
  }
  function refreshSideBalance() {
    if (!walletItem) {
      return;
    }
    ensureWallet().then((wallet) => {
      walletBalance.textContent = wallet.balance + ' 點';
    }, () => {});
  }
  refreshSideBalance();

  let sideRecentToken = 0;

  function markSideNav(route) {
    const recentToken = ++sideRecentToken;
    const active = { collections: 'home', character: 'home', chat: 'chats' }[route.name] || route.name;
    sideLinks.forEach((item) => {
      if (item.name === active) {
        item.link.setAttribute('aria-current', 'page');
      } else {
        item.link.removeAttribute('aria-current');
      }
    });

    const oldRecent = sideNav.querySelector('.side-recent');
    if (typeof root.api.recent !== 'function') {
      if (oldRecent) {
        oldRecent.remove();
      }
      return;
    }

    let recent;
    try {
      recent = root.api.recent();
    } catch (error) {
      recent = [];
    }
    Promise.resolve(recent).catch(() => []).then((recent) => {
      if (recentToken !== sideRecentToken) return;
      if (!Array.isArray(recent) || !recent.length) {
        if (oldRecent) {
          oldRecent.remove();
        }
        return;
      }

      if (oldRecent) {
        oldRecent.remove();
      }
      const updateRecent = () => {
        if (recentToken !== sideRecentToken) {
          return;
        }
        const section = el('div', 'side-recent');
        section.appendChild(el('p', 'side-recent-title', '最近的聊天'));
        recent.slice(0, 5).forEach((item) => {
          const character = findCharacter(item.key);
          if (!character) {
            return;
          }
          const link = el('a', 'side-recent-item');
          link.href = '#/chat/' + character.key;
          if (route.name === 'chat' && route.key === character.key) {
            link.setAttribute('aria-current', 'page');
          }
          const avatar = el('span', 'avatar');
          avatar.appendChild(r2Art(character, true, true, 'span'));
          link.appendChild(avatar);
          link.appendChild(el('span', 'side-recent-name', character.name));
          unreadDot(link, character.key);
          section.appendChild(link);
        });
        if (section.querySelector('.side-recent-item')) {
          sideNav.appendChild(section);
        }
      };

      if (state.cast) {
        updateRecent();
      } else {
        ensureCast().then(updateRecent, () => {});
      }
    });
  }

  // 桌面版兩側的場景氛圍；窄螢幕不建立節點，也就不載圖。
  const sceneRoutes = ['feed', 'affinity', 'diary'];
  const wideScreen = root.matchMedia('(min-width: 1024px)');
  let backdrop = null;

  function syncBackdrop() {
    const view = app.firstElementChild;
    const key = view && sceneRoutes.indexOf(routeInfo().name) !== -1 ? view.dataset.tone : '';
    if (!wideScreen.matches || sceneRoutes.indexOf(routeInfo().name) === -1) {
      if (backdrop) {
        backdrop.remove();
        backdrop = null;
      }
      return;
    }
    // 載入中的頁面還不知道角色，先沿用上一張。
    if (!key) {
      return;
    }
    if (!backdrop) {
      backdrop = el('div', 'scene-backdrop');
      backdrop.setAttribute('aria-hidden', 'true');
      backdrop.appendChild(el('div', 'scene-backdrop-image'));
      doc.body.insertBefore(backdrop, app);
    }
    if (backdrop.dataset.key !== key) {
      backdrop.dataset.key = key;
      backdrop.firstChild.style.backgroundImage = 'url("assets/' + key + '-scene.jpg")';
    }
  }
  wideScreen.addEventListener('change', syncBackdrop);

  function lightHeader(title, backHref) {
    const header = el('header', 'light-header');
    const back = el('a', 'icon-button');
    back.href = backHref || '#/';
    back.setAttribute('aria-label', '返回');
    back.appendChild(icon('back'));
    header.appendChild(back);
    header.appendChild(el('h1', 'header-title', title));
    header.appendChild(el('span', ''));
    return header;
  }

  function darkHeader(title, backHref) {
    const header = el('header', 'dark-header');
    const back = el('a', 'icon-button icon-button--solid');
    back.href = backHref || '#/feed';
    back.setAttribute('aria-label', '返回');
    back.appendChild(icon('back'));
    header.appendChild(back);
    header.appendChild(el('h1', 'header-title', title));
    header.appendChild(el('span', ''));
    return header;
  }

  function sceneImage(key, className) {
    const character = findCharacter(key);
    if (character && character.custom) {
      return el('span', 'custom-initial', character.name.slice(0, 1));
    }
    const image = el('img', className);
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('error', () => image.remove());
    image.src = 'assets/' + key + '-scene.jpg';
    return image;
  }

  function sceneBlock(className, key) {
    const block = el('div', 'scene ' + className);
    block.dataset.tone = key;
    block.appendChild(sceneImage(key, 'scene-image'));
    return block;
  }

  function appendNovel(container, source, withNotes) {
    splitNovel(source).forEach((part) => {
      const pieces = withNotes ? splitNotes(part.text) : [{ note: false, text: part.text }];
      pieces.forEach((piece) => {
        const lines = piece.note ? [piece.text] : piece.text.split(/\n+/).filter(Boolean);
        lines.forEach((line) => {
          container.appendChild(el('p', piece.note ? 'note-slip' : 'novel-line ' + part.type, line));
        });
      });
    });
  }

  function renderHome() {
    const page = el('section', 'r2-page r2-home');
    page.dataset.page = 'home';

    const topbar = el('header', 'r2-top');
    const menu = iconButton('開啟選單', 'menu');
    menu.setAttribute('aria-expanded', String(state.menuOpen));
    menu.addEventListener('click', () => {
      state.menuOpen = !state.menuOpen;
      render();
    });
    topbar.appendChild(menu);

    const tabs = el('div', 'r2-tabs');
    tabs.setAttribute('role', 'tablist');
    [
      ['explore', '探索'],
      ['recommend', '推薦'],
      ['collections', '合輯']
    ].forEach((tab) => {
      const button = el('button', 'r2-tab', tab[1]);
      button.type = 'button';
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(state.homeTab === tab[0]));
      button.addEventListener('click', () => {
        if (tab[0] === 'collections') {
          root.location.hash = '#/collections';
          return;
        }
        state.homeTab = tab[0];
        render();
      });
      tabs.appendChild(button);
    });
    topbar.appendChild(tabs);

    const search = iconButton('搜尋角色', 'search');
    search.setAttribute('aria-expanded', String(state.searchOpen));
    search.addEventListener('click', () => {
      state.searchOpen = !state.searchOpen;
      render();
    });
    topbar.appendChild(search);
    page.appendChild(topbar);

    if (state.menuOpen) {
      const panel = el('div', 'utility-panel');
      panel.appendChild(el('strong', '', '內測選單'));
      panel.appendChild(el('p', '', root.api.menuSummary));
      (state.cast || []).forEach((character) => {
        const diaryLink = el('a', 'text-link', '查看' + character.name + (root.COMPANION_LIVE ? '的日記' : '的上鎖日記'));
        diaryLink.href = '#/diary/' + character.key;
        panel.appendChild(diaryLink);
      });
      page.appendChild(panel);
    }

    if (state.searchOpen) {
      const form = el('form', 'utility-panel search-panel');
      form.setAttribute('role', 'search');
      const input = el('input', 'text-input');
      input.type = 'search';
      input.name = 'q';
      input.value = state.homeQuery;
      input.placeholder = '輸入名字、職業或標籤';
      input.setAttribute('aria-label', '搜尋角色');
      const submit = el('button', 'primary-button', '搜尋');
      submit.type = 'submit';
      form.appendChild(input);
      form.appendChild(submit);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        state.homeQuery = input.value.trim();
        render();
      });
      page.appendChild(form);
    }

    const total = (state.cast || []).length;
    const many = total >= 9;
    if (many && !state.homeQuery && !state.homeTag) {
      appendDaily(page);
    }
    if (many) {
      const chips = el('div', 'r2-chips');
      const tags = [].concat(...state.cast.map((character) => character.tags.slice(0, 2)));
      [''].concat(Array.from(new Set(tags))).forEach((tag) => {
        const chip = el('button', 'r2-chip', tag || '全部');
        chip.type = 'button';
        chip.setAttribute('aria-pressed', String(state.homeTag === tag));
        chip.addEventListener('click', () => {
          state.homeTag = tag;
          render();
        });
        chips.appendChild(chip);
      });
      page.appendChild(chips);
    }

    const shown = visibleHomeCharacters().filter((character) => !many || !state.homeTag || character.tags.indexOf(state.homeTag) !== -1);
    const cast = el('ul', 'r2-cast');
    cast.dataset.density = shown.length <= 3 ? 'trio' : shown.length <= 8 ? 'few' : 'many';
    cast.style.setProperty('--n', String(Math.max(1, Math.min(shown.length, 3))));
    shown.forEach((character, index) => {
      const item = el('li');
      const card = el('a', 'r2-card');
      card.href = '#/character/' + character.key;
      card.dataset.tone = character.key;
      card.appendChild(r2Art(character, index > 2, true));
      const cap = el('div', 'r2-cap');
      cap.appendChild(el('h2', 'r2-name', character.name));
      cap.appendChild(el('p', 'r2-id', character.identity));
      cap.appendChild(el('p', 'r2-line', character.tagline));
      card.appendChild(cap);
      item.appendChild(card);
      cast.appendChild(item);
    });
    page.appendChild(cast);
    if (!shown.length) {
      page.appendChild(el('p', 'empty-text', '找不到符合的角色。'));
    }

    if (many) {
      appendShelves(page);
    } else {
      appendFirstLines(page);
    }
    page.appendChild(bottomNav('home'));
    app.appendChild(page);
  }

  function appendFirstLines(page) {
    page.appendChild(el('h2', 'r2-heading', '第一句話'));
    const list = el('div', 'r2-firsts');
    (state.cast || []).slice(0, 6).forEach((character) => {
      const card = el('a', 'r2-first');
      card.href = '#/chat/' + character.key;
      card.dataset.tone = character.key;
      const picture = el('div', 'r2-pic');
      picture.appendChild(sceneImage(character.key, ''));
      card.appendChild(picture);
      const text = el('div', 'r2-txt');
      text.appendChild(el('p', 'r2-nar', character.opening.split('\n')[0]));
      const said = splitNovel(character.opening).find((part) => part.type === 'dialogue');
      if (said) {
        text.appendChild(el('p', 'r2-say', said.text));
      }
      const who = el('p', 'r2-who', '和' + character.name + '聊聊');
      who.appendChild(icon('next'));
      text.appendChild(who);
      card.appendChild(text);
      list.appendChild(card);
    });
    page.appendChild(list);
  }

  // 角色夠多（9 位以上）才有的推薦與上架區。
  function appendShelves(page) {
    const shelf = el('section', 'section');
    const grid = el('div', 'mini-grid');
    miniOrder().forEach((character) => {
      const card = el('a', 'mini-card');
      card.href = '#/character/' + character.key;
      card.appendChild(portrait(character));
      card.appendChild(el('span', '', character.name));
      grid.appendChild(card);
    });
    shelf.appendChild(grid);
    page.appendChild(shelf);
  }

  // 每日推薦：排在首頁最上面，依日期輪替起點，每天看到的前幾位不同。
  function appendDaily(page) {
    const daily = el('section', 'section daily-top');
    const dailyHead = el('div', 'section-heading');
    dailyHead.appendChild(el('h2', 'section-title', '每日推薦'));
    daily.appendChild(dailyHead);
    const row = el('div', 'cards-row');
    const all = visibleHomeCharacters();
    const start = all.length ? Math.floor(Date.now() / 86400000) % all.length : 0;
    all.slice(start).concat(all.slice(0, start)).slice(0, 6).forEach((character) => {
      const card = el('a', 'character-card');
      card.href = '#/character/' + character.key;
      card.dataset.tone = character.key;
      card.appendChild(portrait(character));
      const copy = el('span', 'card-copy');
      copy.appendChild(el('span', 'card-name', character.name));
      copy.appendChild(el('span', 'card-line', character.tagline));
      card.appendChild(copy);
      row.appendChild(card);
    });
    daily.appendChild(row);
    page.appendChild(daily);
  }

  // 開站角色照指定順序排前面，自訂角色接在後面，不會被排序吃掉。
  function reorder(cast, first) {
    return first.map((index) => cast[index]).concat(cast.slice(3)).filter(Boolean);
  }

  function homeOrder() {
    const cast = state.cast || [];
    if (state.homeTab === 'explore') {
      return reorder(cast, [2, 0, 1]);
    }
    return cast;
  }

  function visibleHomeCharacters() {
    const query = state.homeQuery.trim();
    if (!query) {
      return homeOrder();
    }
    return homeOrder().filter((character) => {
      const haystack = [character.name, character.job, character.tagline].concat(character.tags).join(' ');
      return haystack.indexOf(query) !== -1;
    });
  }

  function miniOrder() {
    return state.cast || [];
  }

  function feedOrder() {
    const cast = state.cast || [];
    if (state.feedTab === 'latest') {
      return reorder(cast, [2, 1, 0]);
    }
    return cast;
  }

  function renderFeed() {
    const order = feedOrder();
    const character = order[state.feedIndex % order.length];
    const page = el('section', 'page feed-page');
    page.dataset.page = 'feed';
    page.dataset.tone = character.key;

    let touchStartY = null;
    page.addEventListener('touchstart', (event) => {
      touchStartY = event.changedTouches[0].clientY;
    }, { passive: true });
    page.addEventListener('touchend', (event) => {
      if (touchStartY === null) {
        return;
      }
      const delta = event.changedTouches[0].clientY - touchStartY;
      if (Math.abs(delta) > 72) {
        state.feedIndex = (state.feedIndex + (delta < 0 ? 1 : order.length - 1)) % order.length;
        state.feedSuggestionOpen = false;
        render();
      }
      touchStartY = null;
    }, { passive: true });

    const stage = el('div', 'feed-stage');
    const art = el('div', 'full-art');
    art.appendChild(portrait(character, true));
    stage.appendChild(art);

    const overlay = el('div', 'feed-overlay');
    const topLine = el('div', 'feed-topline');
    topLine.appendChild(el('span', 'top-spacer'));
    const tabs = el('div', 'feed-tabs');
    tabs.setAttribute('role', 'tablist');
    [
      ['recommend', '推薦'],
      ['latest', '最新']
    ].forEach((tab) => {
      const button = el('button', 'feed-tab', tab[1]);
      button.type = 'button';
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(state.feedTab === tab[0]));
      button.addEventListener('click', () => {
        state.feedTab = tab[0];
        state.feedIndex = 0;
        state.feedSuggestionOpen = false;
        render();
      });
      tabs.appendChild(button);
    });
    topLine.appendChild(tabs);
    const change = iconButton('換下一個角色', 'refresh', 'icon-button icon-button--solid');
    change.addEventListener('click', () => {
      state.feedIndex = (state.feedIndex + 1) % order.length;
      state.feedSuggestionOpen = false;
      render();
    });
    topLine.appendChild(change);
    overlay.appendChild(topLine);

    const content = el('div', 'feed-content');
    const novel = el('div', 'novel-box feed-story');
    novel.tabIndex = 0;
    novel.setAttribute('role', 'region');
    const thread = live ? state.chatThreads[character.key] : null;
    const latest = thread ? thread.messages.filter((message) => message.role === 'assistant').pop() : null;
    const story = latest ? latest.text : character.opening;
    novel.setAttribute('aria-label', character.name + (latest && latest.kind !== 'opening' ? '的最新劇情' : '的開場劇情'));
    // 框內在滑動方向上還能捲時只捲文字；以觸控開始當下的捲動位置為準。
    let storyStartTop = 0;
    novel.addEventListener('touchstart', () => {
      storyStartTop = novel.scrollTop;
    }, { passive: true });
    novel.addEventListener('touchend', (event) => {
      if (touchStartY === null) {
        return;
      }
      const delta = event.changedTouches[0].clientY - touchStartY;
      // 事件冒泡到整頁前清掉起點，這次滑動就不換角色。
      if (canScrollStory(storyStartTop, novel.clientHeight, novel.scrollHeight, delta)) {
        touchStartY = null;
      }
    }, { passive: true });
    appendNovel(novel, story, Boolean(latest));
    content.appendChild(novel);

    const strip = el('div', 'character-strip');
    const avatar = el('a', 'avatar');
    avatar.href = '#/character/' + character.key;
    avatar.setAttribute('aria-label', character.name + '的角色頁');
    avatar.appendChild(portrait(character));
    strip.appendChild(avatar);
    const identity = el('a', 'identity-link');
    identity.href = '#/character/' + character.key;
    identity.appendChild(el('span', 'identity-name', character.name));
    identity.appendChild(el('span', 'identity-meta', character.identity));
    strip.appendChild(identity);
    const stats = el('div', 'stats');
    const hearts = el('button', 'stat-item stat-like');
    hearts.type = 'button';
    hearts.appendChild(icon('heart'));
    const heartCount = el('span', '', String(character.hearts));
    hearts.appendChild(heartCount);
    const markLike = () => {
      hearts.setAttribute('aria-pressed', String(character.hearts > 0));
      hearts.setAttribute('aria-label', '愛心 ' + character.hearts);
      heartCount.textContent = String(character.hearts);
    };
    hearts.addEventListener('click', () => {
      character.hearts = root.api.toggleLike(character.key);
      markLike();
    });
    markLike();
    stats.appendChild(hearts);
    const history = el('a', 'stat-link');
    history.href = '#/chat/' + character.key;
    history.setAttribute('aria-label', '查看聊天歷史');
    history.appendChild(icon('clock'));
    history.appendChild(el('span', '', '歷史'));
    stats.appendChild(history);
    strip.appendChild(stats);
    content.appendChild(strip);

    const input = el('input', 'capsule-input');
    if (state.feedSuggestionOpen) {
      content.appendChild(suggestionPanel(character.key, input));
    }

    const composer = el('div', 'feed-composer');
    const inspire = iconButton('顯示靈感建議', 'sparkle', 'icon-button');
    inspire.setAttribute('aria-expanded', String(state.feedSuggestionOpen));
    inspire.addEventListener('click', () => {
      state.feedSuggestionOpen = !state.feedSuggestionOpen;
      if (state.feedSuggestionOpen) {
        ensureSuggestions(character.key).then(() => {
          if (state.feedSuggestionOpen) {
            render();
          }
        });
      }
      render();
    });
    composer.appendChild(inspire);

    input.value = state.feedDrafts[character.key] || '';
    input.addEventListener('input', () => {
      state.feedDrafts[character.key] = input.value;
    });
    input.type = 'text';
    input.placeholder = '自由輸入…';
    input.setAttribute('aria-label', '自由輸入');
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        openChatWithDraft(character.key, input.value);
      }
    });
    composer.appendChild(input);

    const open = iconButton('開始聊天', 'plus', 'icon-button');
    open.addEventListener('click', () => {
      openChatWithDraft(character.key, input.value);
    });
    composer.appendChild(open);
    content.appendChild(composer);
    overlay.appendChild(content);
    stage.appendChild(overlay);
    page.appendChild(stage);
    page.appendChild(bottomNav('feed'));
    app.appendChild(page);
  }

  function openChatWithDraft(key, value) {
    const draft = String(value || '').trim();
    delete state.feedDrafts[key];
    if (draft) {
      try {
        root.sessionStorage.setItem('pending-draft:' + key, draft);
      } catch (error) {
        state.chatDrafts[key] = draft;
      }
    }
    root.location.hash = '#/chat/' + key;
  }

  function suggestionPanel(key, input) {
    const panel = el('div', 'suggestion-panel');
    const items = state.suggestions[key];
    if (!items) {
      panel.appendChild(el('span', '', '載入建議中…'));
      return panel;
    }
    items.forEach((text) => {
      const button = el('button', '', text);
      button.type = 'button';
      button.dataset.suggestion = text;
      button.addEventListener('click', () => {
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
      });
      panel.appendChild(button);
    });
    return panel;
  }

  function renderCollections() {
    const page = el('section', 'page simple-page');
    page.dataset.page = 'collections';
    const titleRow = el('div', 'page-title-row');
    titleRow.appendChild(el('h1', 'page-title', '精選合輯'));
    page.appendChild(titleRow);

    (state.collections || []).forEach((collection, index) => {
      const block = el('section', 'collection-block');
      const banner = sceneBlock('collection-cover', ['lu_chengyuan', 'gu_yelan', 'song_zhiwei'][index % 3]);
      banner.appendChild(el('h2', 'collection-title', collection.title));
      block.appendChild(banner);
      block.appendChild(el('p', 'collection-intro', collection.intro));
      const covers = el('div', 'collection-covers');
      collection.keys.map(findCharacter).filter(Boolean).forEach((character) => {
        const cover = el('a', 'cover-card');
        cover.href = '#/chat/' + character.key;
        cover.appendChild(portrait(character, true));
        cover.appendChild(el('strong', '', character.name));
        covers.appendChild(cover);
      });
      block.appendChild(covers);
      page.appendChild(block);
    });
    page.appendChild(bottomNav('home'));
    app.appendChild(page);
  }

  function readCreateDraft() {
    try {
      return JSON.parse(root.localStorage.getItem(draftKey) || '{}') || {};
    } catch (error) {
      return {};
    }
  }

  function writeCreateDraft(form) {
    try {
      root.localStorage.setItem(draftKey, JSON.stringify(form));
      return true;
    } catch (error) {
      return false;
    }
  }

  function countChars(value) {
    return Array.from(String(value || '')).length;
  }

  function renderCreate() {
    const draft = readCreateDraft();
    const page = el('section', 'page form-page');
    page.dataset.page = 'create';

    const top = el('header', 'form-topbar');
    const close = iconButton('關閉創角', 'close');
    close.addEventListener('click', () => {
      root.location.hash = '#/';
    });
    top.appendChild(close);
    top.appendChild(el('strong', '', '創角'));
    const save = el('button', 'text-button', '暫存');
    save.type = 'button';
    top.appendChild(save);
    page.appendChild(top);

    const form = el('form', 'create-form');
    form.noValidate = true;
    const stepNames = ['基本資料', '個性化設定', '角色後台', '其他設置'];
    const stepList = el('ol', 'create-steps');
    stepList.setAttribute('aria-label', '創角步驟');
    const stepItems = stepNames.map((name) => stepList.appendChild(el('li', 'create-step', name)));
    form.appendChild(stepList);
    const panels = stepNames.map((name) => {
      const panel = el('section');
      panel.appendChild(el('h1', 'form-section-title', name));
      return panel;
    });

    const imageLabel = el('label', 'image-picker');
    imageLabel.appendChild(el('span', '', '角色形象 *'));
    const imageInput = doc.createElement('input');
    imageInput.type = 'file';
    imageInput.className = 'image-input';
    imageInput.accept = 'image/*';
    imageInput.setAttribute('aria-label', '選擇角色形象');
    imageLabel.appendChild(imageInput);
    const preview = doc.createElement('img');
    preview.className = 'image-preview';
    preview.alt = '角色形象預覽';
    preview.hidden = true;
    preview.addEventListener('error', () => {
      preview.hidden = true;
    });
    imageLabel.appendChild(preview);
    const imageNote = el('span', 'form-note image-note', draft.imageName ? '上次暫存：' + draft.imageName : '尚未選擇圖片');
    let keptImageName = typeof draft.imageName === 'string' ? draft.imageName : '';
    imageLabel.appendChild(imageNote);
    imageInput.addEventListener('change', () => {
      const file = imageInput.files && imageInput.files[0];
      keptImageName = file ? file.name : '';
      imageNote.textContent = file ? file.name : '尚未選擇圖片';
      if (preview.src) {
        root.URL.revokeObjectURL(preview.src);
        preview.removeAttribute('src');
      }
      preview.hidden = !file;
      if (file) {
        preview.src = root.URL.createObjectURL(file);
      }
      saveLocalDraft();
    });
    panels[0].appendChild(imageLabel);

    const cardInput = doc.createElement('input');
    cardInput.type = 'file';
    cardInput.accept = '.json';
    cardInput.hidden = true;
    const cardButton = el('button', 'secondary-button', '匯入角色卡');
    cardButton.type = 'button';
    cardButton.addEventListener('click', () => cardInput.click());
    if (!state.createCard) {
      try {
        const kept = JSON.parse(root.localStorage.getItem(cardKey) || 'null');
        state.createCard = kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : null;
      } catch (error) {
        state.createCard = null;
      }
    }
    const cardNote = el('p', 'form-note', state.createCard ? '已匯入角色卡' : '可匯入 JSON 角色卡');
    cardNote.setAttribute('aria-live', 'polite');
    cardInput.addEventListener('change', () => {
      const file = cardInput.files && cardInput.files[0];
      if (!file) {
        return;
      }
      const reader = new root.FileReader();
      const fail = () => {
        cardNote.textContent = '讀不到角色卡：請選擇合法的 JSON 檔。';
        announce(cardNote.textContent);
      };
      reader.addEventListener('error', fail);
      reader.addEventListener('load', () => {
        let card;
        try {
          card = JSON.parse(reader.result);
        } catch (error) {
          fail();
          return;
        }
        if (!card || typeof card !== 'object' || Array.isArray(card)) {
          fail();
          return;
        }
        state.createCard = card;
        try {
          root.localStorage.setItem(cardKey, JSON.stringify(card));
        } catch (error) {
          // 存不下（卡太大或瀏覽器擋）就只留在這次頁面，不影響建立。
        }
        fillFromCard(asObject(card.data || card));
        cardNote.textContent = '已匯入角色卡：' + file.name;
        saveLocalDraft();
      });
      reader.readAsText(file);
      cardInput.value = '';
    });
    panels[0].appendChild(cardButton);
    panels[0].appendChild(cardInput);
    panels[0].appendChild(cardNote);

    const fields = {};
    fields.nickname = countedInput('角色暱稱', 'nickname', 15, draft.nickname || '', true);
    fields.job = countedInput('職業／身份', 'job', 30, draft.job || '', true);
    fields.intro = countedTextarea('公開簡介', 'intro', 200, draft.intro || '', true, false);
    fields.setting = countedTextarea('設定', 'setting', live ? 2000 : 30000, draft.setting || '', false, true);
    fields.core = countedTextarea('性格基石', 'core', 1000, draft.core || '', false, false);
    ['nickname', 'job', 'intro', 'setting', 'core'].forEach((key) => {
      panels[0].appendChild(fields[key].wrap);
    });

    const age = doc.createElement('input');
    age.type = 'number';
    age.min = '18';
    age.required = true;
    age.value = draft.age || '';
    panels[0].appendChild(plainField('年齡', 'age', age, true));
    const gender = selectInput(['男性', '女性', '未知'], draft.gender || '未知');
    panels[0].appendChild(plainField('性別', 'gender', gender, false));

    fields.opening = countedTextarea('開場白', 'opening', 1000, draft.opening || '', false, false);
    fields.examples = countedTextarea('語氣範例', 'examples', 1000, draft.examples || '', false, false);
    panels[1].appendChild(fields.opening.wrap);
    panels[1].appendChild(fields.examples.wrap);

    fields.boundary = countedTextarea('底線', 'boundary', 1000, draft.boundary || '', false, false);
    addFieldNote(fields.boundary, '角色絕不會做的事');
    fields.hidden = countedTextarea('隱藏劇情', 'hidden', 3000, draft.hidden || '', false, true);
    addFieldNote(fields.hidden, '玩家聊到才會揭開');
    if (live) {
      [fields.core, fields.examples, fields.boundary].forEach((field) => addFieldNote(field, '一行一項，最多 10 項，每項最多 200 字'));
    }
    panels[2].appendChild(fields.boundary.wrap);
    panels[2].appendChild(fields.hidden.wrap);

    fields.tags = countedInput('標籤', 'tags', 60, draft.tags || '', false);
    panels[3].appendChild(fields.tags.wrap);
    const visibility = selectInput(['私人'], '私人');
    const visibilityField = plainField('公開範圍', 'visibility', visibility, false);
    visibilityField.appendChild(el('p', 'form-note', '內測期間不開放公開'));
    panels[3].appendChild(visibilityField);

    panels.forEach((panel) => form.appendChild(panel));

    const alert = el('p', 'form-alert');
    alert.setAttribute('role', 'alert');
    form.appendChild(alert);

    const actions = el('div', 'create-actions');
    const previous = el('button', 'secondary-button', '上一步');
    previous.type = 'button';
    const next = el('button', 'primary-button');
    next.type = 'button';
    actions.appendChild(previous);
    actions.appendChild(next);
    form.appendChild(actions);

    const status = el('p', 'form-note form-status', '欄位會自動暫存在這台裝置。');
    status.setAttribute('aria-live', 'polite');
    form.appendChild(status);
    page.appendChild(form);
    page.appendChild(bottomNav('create'));
    app.appendChild(page);

    function showStep(index) {
      state.createStep = index;
      panels.forEach((panel, i) => {
        panel.hidden = i !== index;
        if (i === index) {
          stepItems[i].setAttribute('aria-current', 'step');
        } else {
          stepItems[i].removeAttribute('aria-current');
        }
      });
      previous.hidden = index === 0;
      next.textContent = index === panels.length - 1 ? (live ? '完成' : '完成草稿') : '下一步';
      alert.textContent = '';
    }

    function firstStepError() {
      if (!(Number(age.value) >= 18)) {
        return { message: '角色必須年滿 18 歲。', input: age };
      }
      const missing = ['nickname', 'job', 'intro'].find((key) => !fields[key].input.value.trim());
      return missing ? { message: '請填寫角色暱稱、職業／身份與公開簡介', input: fields[missing].input } : null;
    }

    function goToStep(index) {
      showStep(index);
      status.textContent = '';
      root.scrollTo(0, 0);
    }

    previous.addEventListener('click', () => goToStep(state.createStep - 1));
    next.addEventListener('click', () => {
      const error = state.createStep === 0 ? firstStepError() : null;
      if (error) {
        alert.textContent = error.message;
        error.input.focus();
        return;
      }
      if (state.createStep < panels.length - 1) {
        goToStep(state.createStep + 1);
        return;
      }
      if (live) {
        submitCharacter();
        return;
      }
      status.textContent = writeCreateDraft(collectForm()) ? '草稿已存在這台裝置' : '暫存失敗：瀏覽器無法寫入本機儲存。';
    });
    showStep(state.createStep);

    // 角色卡只補還沒填的欄位。
    function fillFromCard(data) {
      [['nickname', data.name], ['intro', data.description], ['setting', data.description], ['opening', data.first_mes]].forEach(([name, value]) => {
        const field = fields[name];
        if (typeof value === 'string' && !field.input.value.trim()) {
          field.input.value = Array.from(value).slice(0, field.max).join('');
        }
      });
    }

    function submitCharacter() {
      // 草稿可能在年齡改小後直接停在最後一步，送出前再擋一次。
      const invalid = firstStepError();
      if (invalid) {
        goToStep(0);
        alert.textContent = invalid.message;
        invalid.input.focus();
        return;
      }
      const lines = (name) => fields[name].input.value.split('\n').map((line) => line.trim()).filter(Boolean);
      const data = {
        name: fields.nickname.input.value.trim(),
        age: Number(age.value),
        job: fields.job.input.value.trim(),
        traits: lines('core'),
        limits: lines('boundary'),
        voice: lines('examples'),
        world: fields.setting.input.value.trim(),
        opening: fields.opening.input.value.trim(),
        intro: fields.intro.input.value.trim(),
        hidden: fields.hidden.input.value.trim(),
        tags: fields.tags.input.value.split(/[\s,，、#]+/).map((tag) => tag.trim().slice(0, 12)).filter(Boolean).slice(0, 5),
        gender: gender.value
      };
      if (state.createCard) {
        data.card = state.createCard;
      }
      next.disabled = true;
      alert.textContent = '';
      status.textContent = '建立中…';
      root.api.createCharacter(data).then((made) => {
        state.createCard = null;
        state.createStep = 0;
        try {
          root.localStorage.removeItem(draftKey);
          root.localStorage.removeItem(cardKey);
        } catch (error) {
          // 草稿清不掉不影響已建立的角色。
        }
        // 清單要重讀，新角色的聊天頁才找得到。
        state.castPromise = null;
        root.location.hash = '#/chat/' + made.key;
      }, (error) => {
        next.disabled = false;
        status.textContent = '';
        alert.textContent = error.message;
        announce(error.message);
      });
    }

    function collectForm() {
      const data = {
        imageName: imageInput.files && imageInput.files[0] ? imageInput.files[0].name : keptImageName,
        age: age.value,
        gender: gender.value,
        visibility: visibility.value
      };
      Object.keys(fields).forEach((key) => {
        data[key] = fields[key].input.value;
      });
      return data;
    }

    function updateCounts() {
      Object.keys(fields).forEach((key) => {
        const field = fields[key];
        field.count.textContent = countChars(field.input.value) + '/' + field.max;
      });
    }

    function saveLocalDraft() {
      updateCounts();
      const ok = writeCreateDraft(collectForm());
      status.textContent = ok ? '已自動暫存。重新整理後還在。' : '暫存失敗：瀏覽器無法寫入本機儲存。';
    }

    Object.keys(fields).forEach((key) => {
      fields[key].input.addEventListener('input', saveLocalDraft);
    });
    age.addEventListener('input', saveLocalDraft);
    gender.addEventListener('change', saveLocalDraft);
    updateCounts();

    save.addEventListener('click', () => {
      const formData = collectForm();
      const localOk = writeCreateDraft(formData);
      if (live) {
        status.textContent = localOk ? '已暫存在這台裝置。' : '暫存失敗，請再試一次。';
        return;
      }
      status.textContent = '暫存中…';
      root.api.saveDraft(formData).then(() => {
        status.textContent = localOk ? '已暫存。重新整理後還在。' : '伺服器假資料已接收，但本機儲存失敗。';
      }, () => {
        status.textContent = localOk ? '雲端暫存失敗；本機草稿已保留。' : '暫存失敗，請再試一次。';
      });
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
    });
  }

  function plainField(label, name, input, required) {
    const wrap = el('div', 'field');
    const labelRow = el('label', 'field-label');
    const text = el('span', '', label + ' ');
    if (required) {
      text.appendChild(el('span', 'required', '*'));
    }
    labelRow.appendChild(text);
    input.id = 'create-' + name;
    input.name = name;
    input.className = 'text-input';
    labelRow.setAttribute('for', input.id);
    wrap.appendChild(labelRow);
    wrap.appendChild(input);
    return wrap;
  }

  function selectInput(options, value) {
    const select = doc.createElement('select');
    options.forEach((option) => {
      const node = el('option', '', option);
      node.value = option;
      select.appendChild(node);
    });
    select.value = options.indexOf(value) === -1 ? options[options.length - 1] : value;
    return select;
  }

  function addFieldNote(field, text) {
    const note = el('p', 'form-note', text);
    note.id = field.input.id + '-note';
    field.input.setAttribute('aria-describedby', note.id);
    field.wrap.appendChild(note);
  }

  function countedInput(label, name, max, value, required) {
    const wrap = el('div', 'field');
    const id = 'create-' + name;
    const labelRow = el('label', 'field-label');
    labelRow.setAttribute('for', id);
    const text = el('span');
    text.appendChild(doc.createTextNode(label + ' '));
    if (required) {
      text.appendChild(el('span', 'required', '*'));
    }
    const count = el('span', 'char-count', '0/' + max);
    labelRow.appendChild(text);
    labelRow.appendChild(count);
    const input = el('input', 'text-input');
    input.id = id;
    input.name = name;
    input.type = 'text';
    input.maxLength = max;
    input.value = value;
    if (required) {
      input.required = true;
    }
    wrap.appendChild(labelRow);
    wrap.appendChild(input);
    return { wrap: wrap, input: input, count: count, max: max };
  }

  function countedTextarea(label, name, max, value, required, long) {
    const wrap = el('div', 'field');
    const id = 'create-' + name;
    const labelRow = el('label', 'field-label');
    labelRow.setAttribute('for', id);
    const text = el('span');
    text.appendChild(doc.createTextNode(label + ' '));
    if (required) {
      text.appendChild(el('span', 'required', '*'));
    }
    const count = el('span', 'char-count', '0/' + max);
    labelRow.appendChild(text);
    labelRow.appendChild(count);
    const input = el('textarea', long ? 'textarea textarea--long' : 'textarea');
    input.id = id;
    input.name = name;
    input.maxLength = max;
    input.value = value;
    if (required) {
      input.required = true;
    }
    wrap.appendChild(labelRow);
    wrap.appendChild(input);
    return { wrap: wrap, input: input, count: count, max: max };
  }

  function chatMode(key, thread) {
    return typeof root.api.setMode === 'function' ? root.api.love(key).mode : thread.mode;
  }

  function modeSheet(page, trigger, character, thread) {
    const key = character.key;
    const current = chatMode(key, thread);
    let selected = current === 'story' ? 'chat' : 'story';
    const shade = el('div', 'mode-scrim');
    const sheet = el('div', 'mode-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'mode-title');
    const title = el('h2', '', '換一種聊法');
    title.id = 'mode-title';
    const options = el('fieldset', 'mode-options');
    options.appendChild(el('legend', 'visually-hidden', '聊天模式'));
    const cancel = el('button', 'secondary-button', '先不換');
    const apply = el('button', 'primary-button');
    const quota = el('p', 'mode-quota', live ? '有免費額度時優先使用。' : '試玩版兩種都免費。每次回覆或續寫各用一則每日額度。');
    if (live) root.api.wallet().then(w => {
      quota.textContent = '剩餘免費 ' + Math.floor(w.units / 2) + ' 則，餘額 ' + w.balance + ' 點。';
    }, () => {});
    const update = () => {
      apply.disabled = selected === current;
      apply.textContent = selected === 'story' ? '改用劇情模式' : '改用聊天模式';
    };
    for (const [value, name, desc, sample] of [
      ['chat', '聊天', '像傳訊息，簡短、直接。', '「雨還沒停。我送妳。」'],
      ['story', '劇情', '像讀小說，有動作與場景，等待較久。', '他在門口撐開傘，往妳這邊偏了偏。「雨還沒停。我送妳。」']
    ]) {
      const label = el('label', 'mode-option');
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'mode';
      radio.value = value;
      radio.checked = value === selected;
      radio.onchange = () => { selected = value; update(); };
      const heading = el('span', 'mode-name', name);
      if (value === current) heading.appendChild(el('small', '', '目前'));
      label.append(radio, heading, el('span', 'mode-price', live ? character.textCost + ' 點／則' : '免費'),
        el('span', 'mode-desc', desc), el('span', 'mode-sample', root.api.forPlayer(sample)));
      options.appendChild(label);
    }
    const actions = el('div', 'mode-actions');
    actions.append(cancel, apply);
    sheet.append(title, options, quota, actions);
    const background = [...page.children].filter(child => !child.inert);
    background.forEach(child => { child.inert = true; });
    const close = () => {
      background.forEach(child => { child.inert = false; });
      shade.remove();
      sheet.remove();
      trigger.focus();
    };
    shade.onclick = cancel.onclick = close;
    sheet.onkeydown = event => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
      const first = options.querySelector(':checked');
      if (event.key === 'Tab') {
        const last = apply.disabled ? cancel : apply;
        if (event.shiftKey && event.target === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && event.target === last) { event.preventDefault(); first.focus(); }
      }
    };
    apply.onclick = async () => {
      apply.disabled = options.disabled = true;
      try {
        if (live) thread.mode = (await root.api.saveReplyMode(key, selected)).mode;
        else root.api.setMode(key, selected);
        close();
        render();
        app.querySelector('.quick-key[aria-haspopup]')?.focus();
      } catch (error) {
        apply.disabled = options.disabled = false;
        showToast(error.message);
      }
    };
    update();
    page.append(shade, sheet);
    options.querySelector(':checked').focus();
  }

  async function continueStory(key, thread, message) {
    if (thread.pending || chatMode(key, thread) !== 'story') return;
    thread.pending = true;
    thread.messages.push({ role: 'system', kind: 'pending', text: '正在續寫……' });
    render();
    try {
      const result = await root.api.onward(key, message.id);
      if (!result) throw new Error('這則訊息已變更。');
      announce(result.text.slice(message.text.length));
      message.text = result.text;
      if (live) thread.lastCost = costLabel(result);
      state.chatStick = true;
    } catch (error) { showToast(error.message); }
    finally { settleThread(key, thread); }
  }

  function appendStage(list, key, stage, id) {
    const storage = 'yexin:closed:' + key + ':' + stage.date + ':' + id;
    if (readStore(storage)) return;
    const wrap = el('div', 'stage-wrap');
    const link = el('a', 'stage-card');
    link.href = '#/affinity/' + key;
    link.onclick = () => { state.jumpDays = key; };
    const copy = el('span', 'stage-card-copy');
    const more = el('span', 'stage-card-link', '看我們的日子');
    more.appendChild(icon('next'));
    const before = ['陌生', '熟識', '曖昧'][stage.level - 2];
    copy.append(el('span', 'stage-card-date', stage.date),
      el('strong', 'stage-card-title', '從' + before + '，到' + stage.title), more);
    link.append(emblemBadge(stage.level, true), copy);
    const close = iconButton('關閉紀念卡', 'close', 'msg-action');
    close.onclick = () => { writeStore(storage, true); wrap.remove(); };
    wrap.append(link, close);
    list.appendChild(wrap);
  }

  async function refreshAnnotations(key, fresh) {
    const thread = state.chatThreads[key];
    if (!thread || typeof root.api.annotations !== 'function') return;
    const token = thread.annotationToken = (thread.annotationToken || 0) + 1;
    let data;
    try { data = await root.api.annotations(key); } catch (error) { return; }
    if (thread.annotationToken !== token || JSON.stringify(thread.annotations || {}) === JSON.stringify(data)) return;
    const old = thread.annotations || {};
    thread.annotations = data;
    thread.newNotes = new Set();
    for (const [id, item] of Object.entries(data)) {
      if (fresh && item.note && item.note.id !== old[id]?.note?.id) thread.newNotes.add(item.note.id);
    }
    delete state.affinityData[key];
    delete state.memoryData[key];
    if (routeInfo().name === 'chat' && routeInfo().key === key) render();
  }

  if (typeof root.api.annotations === 'function') root.api.onNotes = key => refreshAnnotations(key, true);

  function renderChat(key) {
    const character = findCharacter(key);
    const thread = state.chatThreads[key];
    if (typeof root.api.markRead === 'function') root.api.markRead(key);
    if (typeof root.api.openingFor === 'function' && thread.messages[0]?.kind === 'opening') {
      thread.messages[0].text = root.api.openingFor(key);
    }
    if (typeof root.api.greet === 'function' && !thread.greetStarted) {
      thread.greetStarted = true;
      Promise.resolve().then(() => root.api.greet(key)).then((greeting) => {
        if (greeting && typeof greeting.text === 'string' && greeting.text.trim()) {
          thread.messages.push(Object.assign({
            role: 'assistant',
            text: greeting.text,
            kind: 'greet',
            at: greeting.at
          }, Number.isSafeInteger(greeting.id) ? { id: greeting.id } : {}));
          render();
        }
      }, () => {});
    }
    // 進過聊天頁的角色重新出現在聊天室列表。
    if (stringList(readStore(hiddenKey)).indexOf(key) !== -1) {
      toggleInList(hiddenKey, key, false);
    }
    const page = el('section', 'chat-page');
    page.dataset.page = 'chat';
    page.dataset.textSize = settings.textSize;

    const pending = thread.messages.find((message) => message.kind === 'pending');
    page.dataset.tone = key;
    r2Stage(page, character);

    const layer = el('div', 'chat-layer');
    const header = el('header', 'chat-header');
    const back = el('a', 'icon-button icon-button--solid');
    back.href = '#/feed';
    back.setAttribute('aria-label', '返回沉浸頁');
    back.appendChild(icon('back'));
    header.appendChild(back);
    const title = el('div', 'chat-title');
    const nameRow = el('div', 'chat-name-row');
    nameRow.appendChild(el('span', 'chat-name', character.name));
    const affinity = live ? state.affinityData[key] : localMemory ? root.api.love(key) : { level: 1, title: '陌生' };
    if (affinity) {
      nameRow.appendChild(el('span', 'level-pill', 'Lv.' + affinity.level + ' ' + affinity.title));
    }
    title.appendChild(nameRow);
    const timelines = state.timelines[key];
    const lineButton = el('button', 'timeline-button');
    lineButton.type = 'button';
    lineButton.setAttribute('aria-haspopup', 'dialog');
    if (state.timelineErrors[key]) {
      lineButton.textContent = '時間線讀取失敗，點此重試';
      lineButton.dataset.state = 'error';
      lineButton.addEventListener('click', () => retryTimelineLoad(key));
    } else if (Array.isArray(timelines) && timelines.length) {
      const active = timelines.find((line) => line.active) || timelines[0];
      lineButton.textContent = '時間線：' + (active.name || '最初');
      lineButton.dataset.state = 'ready';
      lineButton.addEventListener('click', () => openTimelines(key));
    } else {
      lineButton.textContent = '正在讀取時間線……';
      lineButton.dataset.state = 'loading';
      lineButton.setAttribute('aria-disabled', 'true');
    }
    title.appendChild(lineButton);
    header.appendChild(title);
    const diaryLink = el('a', 'memory-link', ta(key) + '的日記');
    diaryLink.href = '#/diary/' + key;
    header.appendChild(diaryLink);
    const top = el('div', 'chat-top');
    top.appendChild(header);
    layer.appendChild(top);

    const diary = state.diaryData[key];
    if (!live && diary && !state.diaryRead[key]) {
      const hint = el('a', 'diary-hint');
      hint.href = '#/diary/' + key;
      hint.appendChild(icon('lock'));
      hint.appendChild(el('span', '', diary.notice));
      top.appendChild(hint);
    }

    const scroll = el('div', 'message-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', '對話內容');
    const list = el('div', 'message-list');
    scroll.dataset.openingOnly = String(thread.messages.length === 1 && thread.messages[0].role === 'assistant');
    let latestReplyIndex = -1;
    thread.messages.forEach((message, index) => {
      if (message.role === 'assistant' && message.kind !== 'opening') {
        latestReplyIndex = index;
      }
    });
    const lastMessage = thread.messages[thread.messages.length - 1];
    if (lastMessage && lastMessage.kind === 'greet') {
      latestReplyIndex = -1;
    }
    // 後端只能重寫最後一則回覆。
    {
      const last = thread.messages.filter((message) => message.role !== 'system').pop();
      if (!last || last !== thread.messages[latestReplyIndex]) {
        latestReplyIndex = -1;
      }
    }
    thread.messages.forEach((message, index) => {
      if (message === pending) {
        return;
      }
      const bubble = chatMessageNode(key, character, thread, message, index === latestReplyIndex);
      if (message === thread.fresh) {
        bubble.classList.add('r2-fresh');
        bubble.querySelectorAll('.novel-line, .note-slip').forEach((line, n) => line.style.setProperty('--n', String(n)));
      }
      list.appendChild(bubble);
      const stage = thread.annotations?.[message.id]?.stage;
      if (stage) appendStage(list, key, stage, message.id);
    });
    thread.fresh = null;
    if (pending && pending.partial) {
      list.appendChild(chatMessageNode(key, character, thread,
        { role: 'assistant', kind: 'partial', text: pending.partial }, false));
      const typing = el('p', 'reply-typing');
      typing.setAttribute('role', 'status');
      typing.appendChild(el('span', 'thinking', pending.text));
      list.appendChild(typing);
    } else if (pending) {
      const bubble = el('article', 'message message--assistant message--typing');
      bubble.setAttribute('role', 'status');
      bubble.appendChild(el('span', 'message-meta', character.name));
      bubble.appendChild(el('span', 'visually-hidden', pending.text));
      const dots = el('span', 'typing-dots');
      dots.setAttribute('aria-hidden', 'true');
      dots.append(el('i'), el('i'), el('i'));
      bubble.appendChild(dots);
      list.appendChild(bubble);
    }
    scroll.appendChild(list);
    layer.appendChild(scroll);

    const composerWrap = el('div', 'chat-composer-wrap');
    const jumpLatest = iconButton('回到最新', 'down', 'jump-latest');
    jumpLatest.hidden = true;
    scroll.addEventListener('scroll', syncJumpLatest, { passive: true });
    jumpLatest.addEventListener('click', () => {
      const reduced = settings.reduceMotion
        || (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (reduced) {
        scroll.scrollTop = scroll.scrollHeight;
      } else {
        scroll.scrollTo({ top: scroll.scrollHeight, behavior: 'smooth' });
      }
    });
    composerWrap.appendChild(jumpLatest);
    const price = el('div', 'price-line');
    const priceText = chatMode(key, thread) === 'story' && localMemory ? '劇情模式免費・繼續一次使用每日額度 1 則' : !live ? (localMemory ? '試玩版聊天免費' : '本則 ' + character.textCost + ' 點（內測點數，不收費）')
      : thread.lastCost ? '這則花費：' + thread.lastCost
        : '有免費額度時先用，之後每則 ' + character.textCost + ' 點（內測點數，不收費）';
    price.appendChild(el('span', '', priceText));

    const input = el('textarea', 'chat-input');
    input.rows = 1;
    input.placeholder = '輸入訊息…';
    input.setAttribute('aria-label', '輸入訊息');
    input.value = consumeChatDraft(key);
    input.readOnly = thread.pending;

    if (state.chatSuggestionOpen[key]) {
      composerWrap.appendChild(suggestionPanel(key, input));
    }

    const quick = el('div', 'quick-keys');
    [
      ['（行動）', '插入行動', '（', '）'],
      ['「臺詞」', '插入臺詞', '「', '」'],
      ['#便簽', '插入便簽', '#', '']
    ].forEach((item) => {
      const button = el('button', 'quick-key', item[0]);
      button.type = 'button';
      button.setAttribute('aria-label', item[1]);
      button.disabled = thread.pending;
      // 按下時不搶走焦點，手機鍵盤才不會收起。
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => {
        insertAtCursor(input, item[2], item[3]);
      });
      quick.appendChild(button);
    });
    const inspire = iconButton('顯示靈感建議', 'sparkle', 'icon-button r2-inspire');
    inspire.setAttribute('aria-expanded', String(Boolean(state.chatSuggestionOpen[key])));
    inspire.addEventListener('click', () => {
      state.chatSuggestionOpen[key] = !state.chatSuggestionOpen[key];
      state.chatDrafts[key] = input.value;
      if (state.chatSuggestionOpen[key]) {
        ensureSuggestions(key).then(render);
      }
      render();
    });
    if (chatMode(key, thread)) {
      const story = el('button', 'quick-key', '劇情');
      story.type = 'button';
      story.disabled = thread.pending;
      story.setAttribute('aria-pressed', String(chatMode(key, thread) === 'story'));
      story.setAttribute('aria-haspopup', 'dialog');
      story.addEventListener('click', () => modeSheet(page, story, character, thread));
      quick.appendChild(story);
    }
    quick.appendChild(inspire);
    quick.appendChild(moreButton(key));
    composerWrap.appendChild(quick);

    if (typeof root.api.callName === 'function' && root.api.callName() === null) {
      const nameAsk = el('form', 'name-ask');
      nameAsk.setAttribute('aria-label', '設定稱呼');
      const head = el('div', 'name-ask-head');
      const nameLabel = el('label', '', root.api.forPlayer('怎麼稱呼妳？'));
      nameLabel.htmlFor = 'chat-player-name';
      head.appendChild(nameLabel);

      const skip = el('button', 'name-ask-skip', '略過');
      skip.type = 'button';
      skip.addEventListener('click', () => {
        if (root.api.setCallName('')) {
          state.nameAskDraft = '';
          render();
        }
      });
      head.appendChild(skip);
      nameAsk.appendChild(head);

      const nameRow = el('div', 'name-ask-row');
      const nameInput = el('input', 'text-input');
      nameInput.type = 'text';
      nameInput.id = 'chat-player-name';
      nameInput.maxLength = 8;
      nameInput.value = state.nameAskDraft || '';
      nameInput.setAttribute('aria-label', root.api.forPlayer('怎麼稱呼妳？'));
      nameRow.appendChild(nameInput);

      const youSwitch = el('div', 'you-switch');
      youSwitch.setAttribute('role', 'group');
      youSwitch.setAttribute('aria-label', '選擇稱呼');
      [['女性', '妳'], ['男性', '你']].forEach(([value, text]) => {
        const choice = el('button', '', text);
        choice.type = 'button';
        choice.setAttribute('aria-pressed', String(root.api.playerGender() === value));
        choice.addEventListener('click', () => {
          state.nameAskDraft = nameInput.value;
          Promise.resolve(root.api.savePlayerGender(value)).then(render, (error) => {
            showToast(error.message);
          });
        });
        youSwitch.appendChild(choice);
      });
      nameRow.appendChild(youSwitch);

      const saveName = el('button', 'small-action', '好');
      saveName.type = 'submit';
      saveName.disabled = !nameInput.value.trim();
      nameRow.appendChild(saveName);
      nameInput.addEventListener('input', () => {
        state.nameAskDraft = nameInput.value;
        saveName.disabled = !nameInput.value.trim();
        nameInput.removeAttribute('aria-invalid');
        const note = nameAsk.querySelector('.form-note');
        if (note) {
          note.remove();
        }
      });
      nameAsk.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!root.api.setCallName(nameInput.value)) {
          nameInput.setAttribute('aria-invalid', 'true');
          if (!nameAsk.querySelector('.form-note')) {
            nameAsk.appendChild(el('p', 'form-note', '最多 8 個字，只能用中文或英文字母'));
          }
          return;
        }
        state.nameAskDraft = '';
        render();
      });
      nameAsk.appendChild(nameRow);
      composerWrap.appendChild(nameAsk);
    }

    const row = el('div', 'chat-input-row');

    const send = iconButton('送出', 'send', 'send-button');
    send.disabled = thread.pending || !input.value.trim();

    input.addEventListener('input', () => {
      state.chatDrafts[key] = input.value;
      send.disabled = thread.pending || !input.value.trim();
    });
    input.addEventListener('keydown', (event) => {
      const coarse = root.matchMedia && root.matchMedia('(pointer: coarse)').matches;
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !coarse) {
        event.preventDefault();
        sendChat(key, input);
      }
    });
    row.appendChild(input);
    send.addEventListener('click', () => {
      sendChat(key, input);
    });
    row.appendChild(send);
    composerWrap.appendChild(row);
    composerWrap.appendChild(price);
    layer.appendChild(composerWrap);
    page.appendChild(layer);
    app.appendChild(page);

  }

  // 有選取文字時包進符號裡，不覆蓋掉。
  function insertAtCursor(input, open, close) {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const selected = input.value.slice(start, end);
    input.value = input.value.slice(0, start) + open + selected + close + input.value.slice(end);
    input.focus();
    input.setSelectionRange(start + open.length, start + open.length + selected.length);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // 非安全連線沒有 clipboard API，改用隱藏欄位複製。
  function copyText(text) {
    if (root.navigator.clipboard) {
      return root.navigator.clipboard.writeText(text);
    }
    const area = el('textarea', 'visually-hidden');
    area.value = text;
    const active = doc.activeElement;
    doc.body.appendChild(area);
    area.select();
    const ok = doc.execCommand('copy');
    area.remove();
    if (active) {
      active.focus({ preventScroll: true });
    }
    return ok ? Promise.resolve() : Promise.reject(new Error('copy failed'));
  }

  function copyButton(text) {
    const button = iconButton('複製', 'copy', 'msg-action');
    button.type = 'button';
    let timer = null;
    const flash = (label) => {
      button.replaceChildren(icon(label === '已複製' ? 'check' : 'copy'));
      announce(label);
      root.clearTimeout(timer);
      timer = root.setTimeout(() => {
        button.replaceChildren(icon('copy'));
      }, 1500);
    };
    button.addEventListener('click', () => {
      copyText(text).then(() => flash('已複製'), () => flash('複製失敗'));
    });
    return button;
  }

  function hasLocalSpeechVoice() {
    return Boolean(root.yexinSpeak && typeof root.yexinSpeak.hasVoice === 'function' && root.yexinSpeak.hasVoice());
  }

  function setSpeakingState(button, speaking) {
    button.replaceChildren(icon(speaking ? 'stop' : 'speak'));
    button.setAttribute('aria-label', speaking ? '停止朗讀' : '朗讀');
    button.setAttribute('aria-pressed', String(speaking));
    button.classList.toggle('is-speaking', speaking);
  }

  function stopSpeaking() {
    if (!speakingButton) {
      return;
    }
    const button = speakingButton;
    speakingButton = null;
    button.speakingRebind = false;
    speakingToken += 1;
    if (root.yexinSpeak && typeof root.yexinSpeak.stop === 'function') {
      root.yexinSpeak.stop();
    }
    setSpeakingState(button, false);
  }

  function speakButton(text) {
    const button = iconButton('朗讀', 'speak', 'msg-action speak-button');
    button.type = 'button';
    button.setAttribute('aria-label', '朗讀');
    button.setAttribute('aria-pressed', 'false');
    if (speakingButton && speakingButton.speakingRebind && speakingButton.speakingText === text) {
      speakingButton.speakingRebind = false;
      speakingButton = button;
      button.speakingText = text;
      setSpeakingState(button, true);
    }
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') {
        stopSpeaking();
        return;
      }
      stopSpeaking();
      const token = ++speakingToken;
      speakingButton = button;
      button.speakingText = text;
      setSpeakingState(button, true);
      const started = root.yexinSpeak.speak(text, () => {
        if (token !== speakingToken) {
          return;
        }
        speakingButton = null;
        speakingToken += 1;
        setSpeakingState(button, false);
      });
      if (!started && token === speakingToken) {
        speakingButton = null;
        speakingToken += 1;
        setSpeakingState(button, false);
      }
    });
    return button;
  }

  function consumeChatDraft(key) {
    // 從沉浸頁帶來的新草稿優先於聊天頁舊草稿。
    try {
      const pending = root.sessionStorage.getItem('pending-draft:' + key);
      if (pending) {
        root.sessionStorage.removeItem('pending-draft:' + key);
        state.chatDrafts[key] = pending;
      }
    } catch (error) {
      // 無法讀取 sessionStorage 時沿用記憶體草稿。
    }
    return state.chatDrafts[key] || '';
  }

  function crisisCard(text, kind) {
    const card = el('article', 'message');
    card.classList.add('crisis-card');
    card.appendChild(el('p', 'crisis-text', text));
    // 未成年提示用同一種卡片，但不放求助電話。
    (kind === 'underage' ? [] : [['tel:1925', '撥 1925 安心專線'], ['tel:119', '撥 119']]).forEach(([href, label]) => {
      const link = el('a', 'crisis-call', label);
      link.href = href;
      card.appendChild(link);
    });
    return card;
  }

  function chatMessageNode(key, character, thread, message, isLatestReply) {
    if (message.kind === 'crisis' || message.kind === 'underage') {
      return crisisCard(message.text, message.kind);
    }
    const roleClass = message.role === 'user' ? 'message--user' : message.role === 'system' ? 'message--system' : 'message--assistant';
    const bubble = el('article', 'message ' + roleClass);
    if (message.id !== undefined && message.id !== null) {
      bubble.dataset.messageId = String(message.id);
    }
    if (message.kind === 'error') bubble.classList.add('message--error');
    if (message.role === 'assistant') {
      if (message.kind === 'greet') {
        const at = new Date(message.at);
        if (Number.isFinite(at.getTime())) {
          const shifted = new Date(at.getTime() + 8 * 60 * 60 * 1000);
          const today = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const date = shifted.toISOString().slice(0, 10);
          const stamp = date === today
            ? String(shifted.getUTCHours()).padStart(2, '0') + ':' + String(shifted.getUTCMinutes()).padStart(2, '0')
            : (shifted.getUTCMonth() + 1) + '/' + shifted.getUTCDate();
          bubble.appendChild(el('p', 'message-origin', '先開口・' + stamp));
        }
      }
      bubble.appendChild(el('span', 'message-meta', character.name + (message.costLabel ? '・' + message.costLabel : '')));
      appendNovel(bubble, message.text, true);
    } else if (message.role === 'user') {
      bubble.appendChild(el('span', 'message-meta', root.api.forPlayer('妳')));
      bubble.style.whiteSpace = 'pre-line';
      bubble.appendChild(doc.createTextNode(message.text));
    } else {
      bubble.appendChild(el('span', message.kind === 'pending' ? 'thinking' : '', message.text));
      if (!live && message.kind === 'error' && message.retryText) {
        const retry = el('button', 'small-action', '重試');
        retry.type = 'button';
        retry.addEventListener('click', () => {
          retryChat(key);
        });
        bubble.appendChild(retry);
      }
    }

    if (message.role === 'assistant' && message.kind !== 'partial') {
      const note = thread.annotations?.[message.id]?.note;
      if (note) {
        const link = el('a', 'noted');
        link.href = "#/memory/" + key;
        if (thread.newNotes?.delete(note.id)) link.classList.add('is-new');
        link.append(icon('pen'), el('span', 'noted-text', '記下了：' + root.api.forPlayer(note.text)), icon('next'));
        link.addEventListener('click', () => {
          state.noteTarget = note.id;
          state.memoryQuery = '';
          state.memoryTab = 'facts';
          delete state.memoryData[key];
          delete state.memoryPromises[key];
        });
        bubble.appendChild(link);
      }
      const foot = el('div', 'msg-foot');
      const copyRow = el('div', 'msg-actions');
      const dialogue = splitNovel(message.text)
        .filter((part) => part.type === 'dialogue')
        .map((part) => part.text)
        .join('');
      if (settings.speak && dialogue && hasLocalSpeechVoice() && typeof root.yexinSpeak.speak === 'function') {
        copyRow.appendChild(speakButton(dialogue));
      }
      copyRow.appendChild(copyButton(message.text));
      copyRow.appendChild(saveButton(key, message.text));
      foot.appendChild(copyRow);
      bubble.appendChild(foot);
      if (isLatestReply && message.kind === 'normal' && (!thread.pending || thread.rewording === message)) {
        if (message.versions === 2) {
          const pager = el('div', 'msg-pager');
          const count = el('span', 'msg-pager-count', message.ver + '/2');
          count.setAttribute('aria-live', 'polite');
          const arrow = (label, name, version) => {
            const button = iconButton(label, name, 'msg-action');
            button.disabled = message.ver === version;
            button.addEventListener('click', async () => {
              if (thread.pending) return;
              thread.pending = true;
              try {
                const picked = await root.api.pickVersion(key, message.id);
                if (picked) Object.assign(message, picked);
              } catch (error) { showToast(error.message); }
              finally { thread.pending = false; render(); }
            });
            return button;
          };
          pager.append(arrow('上一版', 'back', 1), count, arrow('下一版', 'next', 2));
          foot.prepend(pager);
        }
        if (typeof root.api.reword === 'function') {
          const reword = iconButton('換個說法', 'refresh', 'msg-action reword-button');
          reword.addEventListener('click', () => rewordReply(key, message));
          copyRow.appendChild(reword);
        }
        if (chatMode(key, thread) === 'story' && typeof root.api.onward === 'function') {
          const onward = iconButton('繼續', 'onward', 'msg-action');
          if (live) onward.appendChild(el('span', 'msg-cost', character.textCost + '點'));
          onward.addEventListener('click', () => continueStory(key, thread, message));
          copyRow.appendChild(onward);
        }
        if (typeof root.api.reword !== 'function') {
          const toggle = iconButton('修復這則', 'repair', 'msg-action');
          toggle.setAttribute('aria-expanded', String(Boolean(state.repairOpen[key])));
          toggle.addEventListener('click', () => {
            state.repairOpen[key] = !state.repairOpen[key];
            render();
          });
          copyRow.appendChild(toggle);
          if (state.repairOpen[key]) bubble.appendChild(repairPanel(key, thread));
        }
        if (thread.pending) {
          bubble.classList.add('is-rewriting');
          foot.querySelectorAll('button').forEach(button => { button.disabled = true; });
        }
      }
    }
    return bubble;
  }

  function repairPanel(key, thread) {
    const panel = el('fieldset', 'repair-panel');
    panel.appendChild(el('legend', '', '這則哪裡不對？'));
    const character = findCharacter(key);
    const rewriteCost = Math.ceil((character ? character.textCost : 1) / 2);
    const options = [
      ['memory', '忘記或記錯　免費'],
      ['persona', '不像' + ta(key) + '　免費'],
      ['broken', '斷掉、亂碼、太短　免費'],
      ['image', '圖片不像' + ta(key) + '　免費'],
      ['rewrite', '只想換個說法 ' + rewriteCost + ' 點']
    ];
    if (live) {
      options.splice(0, options.length,
        ['forgot', '忘記或記錯\u3000免費'],
        ['persona', '不像' + ta(key) + '\u3000免費'],
        ['error', '斷掉、亂碼、太短\u3000免費']);
    }
    let selected = options[0][1];
    let reason = options[0][0];
    options.forEach((option, index) => {
      const label = el('label', 'repair-option');
      const radio = doc.createElement('input');
      radio.type = 'radio';
      radio.name = 'repair-' + key;
      radio.value = option[0];
      radio.checked = index === 0;
      radio.addEventListener('change', () => {
        selected = option[1];
        reason = option[0];
      });
      label.appendChild(radio);
      label.appendChild(doc.createTextNode(option[1]));
      panel.appendChild(label);
    });
    const actions = el('div', 'repair-actions');
    const cancel = el('button', 'secondary-button', '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      state.repairOpen[key] = false;
      render();
    });
    const regenerate = el('button', 'primary-button', '重新生成');
    regenerate.type = 'button';
    regenerate.addEventListener('click', () => {
      if (live) {
        repairReply(key, reason);
        return;
      }
      thread.messages.push({
        role: 'system',
        kind: 'repair-note',
        text: '已收到「' + selected + '」。內測版尚未接上重新生成，原回覆已保留。'
      });
      state.repairOpen[key] = false;
      render();
    });
    actions.appendChild(cancel);
    actions.appendChild(regenerate);
    panel.appendChild(actions);
    return panel;
  }

  function sendChat(key, input) {
    const thread = state.chatThreads[key];
    if (!thread || thread.pending) {
      return;
    }
    const text = input.value.trim();
    if (!text) {
      return;
    }
    // 失敗後直接再按送出同一段草稿也算重試，不重複玩家訊息。
    const retrying = !live && thread.messages.some((message) => message.kind === 'error' && message.retryText === text);
    if (!retrying) {
      thread.messages.push({ role: 'user', text: text, kind: 'normal' });
    }
    state.chatDrafts[key] = '';
    input.value = '';
    deliver(key, text);
  }

  function retryChat(key) {
    const thread = state.chatThreads[key];
    const failed = thread.messages.find((message) => message.kind === 'error');
    if (!failed || thread.pending) {
      return;
    }
    if ((state.chatDrafts[key] || '').trim() === failed.retryText) {
      state.chatDrafts[key] = '';
    }
    deliver(key, failed.retryText);
  }

  function costLabel(response) {
    return response.cost ? response.cost + ' 點' : '免費';
  }

  function settleThread(key, thread, streamed) {
    removePending(thread);
    thread.rewording = null;
    thread.pending = false;
    if (state.chatThreads[key] !== thread) {
      return;
    }
    refreshAnnotations(key, true);
    if (live) {
      forgetCached();
    }
    const route = routeInfo();
    if ((route.name === 'chat' && route.key === key) || (live && route.name === 'feed')) {
      state.chatJump = route.name === 'chat' && Boolean(thread.fresh);
      // 開頭段已經在畫面上：接上後文時停在原位。
      state.chatHold = route.name === 'chat' && Boolean(streamed);
      render();
    }
  }

  function deliver(key, text) {
    const thread = state.chatThreads[key];
    thread.messages = thread.messages.filter((message) => message.kind !== 'error');
    const own = thread.messages[thread.messages.length - 1];
    thread.pending = true;
    const pending = { role: 'system', text: ta(key) + '正在想……', kind: 'pending' };
    thread.messages.push(pending);
    state.chatStick = true;
    render();

    const onPart = (part) => {
      // 斷線重試可能再收到一次開頭段。
      if (pending.partial || thread.messages.indexOf(pending) === -1) {
        return;
      }
      pending.partial = part;
      const route = routeInfo();
      if (route.name === 'chat' && route.key === key) {
        state.chatJump = true;
        render();
      }
    };

    root.api.send(key, text, onPart).then((response) => {
      // 求助卡不是角色的台詞：後端沒存這句、沒扣點，也不播進場動畫。
      if (response.kind === 'crisis' || response.kind === 'underage') {
        thread.messages.push({ role: 'system', kind: response.kind, text: response.text });
        thread.lastCost = '';
        thread.fresh = null;
        state.chatStick = true;
        announce(response.text);
        settleThread(key, thread);
        return;
      }
      const reply = { role: 'assistant', id: response.id, text: response.text, kind: response.kind === 'recorded' ? 'recorded' : 'normal' };
      if (live || Number.isSafeInteger(response.player_id)) {
        own.id = response.player_id;
      }
      if (live) {
        reply.id = response.id;
        reply.costLabel = costLabel(response);
        thread.lastCost = reply.costLabel;
      }
      thread.messages.push(reply);
      // 分段顯示過的回覆不再播進場動畫，開頭段才不會閃。
      thread.fresh = pending.partial ? null : reply;
      // 斷線重試後整則重寫：開頭對不上時要講明，不默默換字。
      const notice = pending.partial && !response.text.startsWith(pending.partial)
        ? '連線中斷過，這則重新寫過。' : '';
      if (notice) {
        showToast(notice);
      }
      // 朗讀區只留最後一次內容，提示要和回覆一起念。
      announce(notice + response.text);
      settleThread(key, thread, pending.partial);
    }, (error) => {
      state.chatDrafts[key] = state.chatDrafts[key] || text;
      if (live) {
        // 後端沒有存這句，只留在輸入框。
        thread.messages.splice(thread.messages.indexOf(own), 1);
        thread.messages.push({ role: 'system', text: error.message, kind: 'error' });
        announce(error.message);
      } else {
        thread.messages.push({ role: 'system', text: '送出失敗，草稿已回到輸入框。', kind: 'error', retryText: text });
      }
      settleThread(key, thread);
    });
  }

  function repairReply(key, reason) {
    const thread = state.chatThreads[key];
    if (thread.pending) {
      return;
    }
    thread.messages = thread.messages.filter((message) => message.kind !== 'error');
    const old = thread.messages.filter((message) => message.role === 'assistant').pop();
    state.repairOpen[key] = false;
    thread.rewording = old;
    thread.pending = true;
    thread.messages.push({ role: 'system', text: ta(key) + '正在想……', kind: 'pending' });
    state.chatStick = true;
    render();
    root.api.repair(key, reason).then((response) => {
      old.id = response.id;
      old.versions = 2;
      old.ver = 2;
      old.text = response.text;
      old.costLabel = '免費';
      thread.lastCost = '免費';
      thread.fresh = old;
      announce(response.text);
      settleThread(key, thread);
    }, (error) => {
      thread.messages.push({ role: 'system', text: error.message, kind: 'error' });
      announce(error.message);
      settleThread(key, thread);
    });
  }

  function rewordReply(key, message) {
    const thread = state.chatThreads[key];
    if (thread.pending) {
      return;
    }
    thread.messages = thread.messages.filter((item) => item.kind !== 'error');
    thread.pending = true;
    thread.rewording = message;
    thread.messages.push({ role: 'system', text: ta(key) + '正在想……', kind: 'pending' });
    state.chatStick = true;
    render();
    root.api.reword(key).then((response) => {
      if (response && typeof response.text === 'string') {
        message.text = response.text;
        message.versions = 2;
        message.ver = 2;
        announce(response.text);
      }
      thread.rewording = null;
      settleThread(key, thread);
    }, (error) => {
      thread.rewording = null;
      thread.messages.push({ role: 'system', text: error.message, kind: 'error' });
      announce(error.message);
      settleThread(key, thread);
    });
  }

  function removePending(thread) {
    for (let index = thread.messages.length - 1; index >= 0; index -= 1) {
      if (thread.messages[index].kind === 'pending') {
        thread.messages.splice(index, 1);
      }
    }
  }

  // 五階紋章：同一套金屬邊，外形、主石與花紋各不同。[外框, 主石, 主石色, 花紋]
  const emblems = [
    ['M32 4a28 28 0 1 1 0 56 28 28 0 0 1 0-56z', 'M32 21a11 11 0 1 1 0 22 11 11 0 0 1 0-22z', '#ffb2d3', 'M32 9v6M32 49v6M9 32h6M49 32h6'],
    ['M8 8h48v26c0 13-10 21-24 26C18 55 8 47 8 34z', 'M23 21h18v18H23z', '#f78fbf', 'M14 14l6 6M50 14l-6 6M20 46q12-2 12 8q0-10 12-8'],
    ['M32 3l27 15v28L32 61 5 46V18z', 'M32 45C22 38 19 33 19 28a7 7 0 0 1 13-4 7 7 0 0 1 13 4c0 5-3 10-13 17z', '#ed458c', 'M32 9v8M12 22l8 4M52 22l-8 4M12 43l8-4M52 43l-8-4M32 55v-6'],
    ['M32 2l8 13 15-2-2 15 9 8-12 8 1 15-13-4-6 9-6-9-13 4 1-15-12-8 9-8-2-15 15 2z', 'M32 18l12 14-12 16-12-16z', '#d72c78', 'M32 10v8M15 20l8 7M49 20l-8 7M17 46l8-6M47 46l-8-6'],
    ['M2 16l16 4 14-18 14 18 16-4-6 24-12 6-12 16-12-16-12-6z', 'M32 20c7 0 10 6 10 12s-3 13-10 13-10-7-10-13 3-12 10-12z', '#b3155d', 'M9 23l12 8M55 23l-12 8M14 37h8M50 37h-8M32 10v6M32 49v7']
  ];

  function svgNode(parent, tag, attrs) {
    const node = doc.createElementNS(svgNs, tag);
    Object.keys(attrs).forEach((name) => node.setAttribute(name, attrs[name]));
    if (parent) {
      parent.appendChild(node);
    }
    return node;
  }

  let emblemSeq = 0;

  function emblemBadge(level, unlocked) {
    const [frame, stone, color, pattern] = emblems[(level - 1) % emblems.length];
    // 同一頁可能畫兩個同階徽章（升階列與紀念卡），id 要各自唯一。
    const id = 'emblem-' + level + '-' + (emblemSeq += 1);
    const svg = svgNode(null, 'svg', { class: 'emblem', viewBox: '0 0 64 64', 'aria-hidden': 'true', focusable: 'false' });
    const defs = svgNode(svg, 'defs', {});
    const metal = svgNode(defs, 'linearGradient', { id: id + '-metal', x1: '0', y1: '0', x2: '1', y2: '1' });
    (unlocked ? ['#ffa2ca', '#b3155d', '#f27bae'] : ['#c8c8d0', '#83838d', '#b0b0ba']).forEach((tint, i) => {
      svgNode(metal, 'stop', { offset: String(i / 2), 'stop-color': tint });
    });
    svgNode(svgNode(defs, 'clipPath', { id: id + '-clip' }), 'path', { d: frame });
    const edge = 'url(#' + id + '-metal)';
    svgNode(svg, 'path', { d: frame, fill: '#ffffff', stroke: edge, 'stroke-width': '4', 'stroke-linejoin': 'round' });
    svgNode(svg, 'path', { d: pattern, fill: 'none', stroke: unlocked ? '#b3155d' : '#83838d', 'stroke-width': '1.5', 'stroke-linecap': 'round' });
    svgNode(svg, 'path', { d: stone, fill: unlocked ? color : '#dedee4', stroke: edge, 'stroke-width': '2' });
    if (unlocked) {
      svgNode(svg, 'path', { d: 'M26 29l6-6 4 2-8 8z', fill: '#fff', opacity: '0.45' });
      const clip = svgNode(svg, 'g', { 'clip-path': 'url(#' + id + '-clip)' });
      svgNode(clip, 'path', { class: 'emblem-sweep', d: 'M-30 0h12l-20 64h-12z', fill: 'rgba(255,255,255,0.55)' });
    } else {
      svgNode(svg, 'path', { d: 'M28 32v-3a4 4 0 0 1 8 0v3M27 32h10v8H27z', fill: 'none', stroke: '#484850', 'stroke-width': '1.8' });
    }
    return svg;
  }

  function taipeiNow() {
    const shifted = new Date(Date.now() + 8 * 60 * 60 * 1000);
    return { year: shifted.getUTCFullYear(), date: shifted.toISOString().slice(0, 10) };
  }

  function dayDateText(item) {
    const now = taipeiNow();
    if (item.date === now.date) {
      return '今天';
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(item.date || '');
    if (!match) {
      return '第 ' + item.day + ' 天';
    }
    return (Number(match[1]) !== now.year ? match[1] + ' 年 ' : '') +
      Number(match[2]) + ' 月 ' + Number(match[3]) + ' 日・第 ' + item.day + ' 天';
  }

  // 未解鎖日記上的封蠟。
  function waxSeal() {
    const svg = svgNode(null, 'svg', { class: 'wax-seal', viewBox: '0 0 52 52', 'aria-hidden': 'true', focusable: 'false' });
    svgNode(svg, 'path', { d: 'M26 3c5 0 7 4 12 5s9 5 8 11 5 9 2 15-8 5-11 10-9 7-14 4-12 1-15-5-6-8-4-14-1-11 5-14 6-7 10-8 4-4 7-4z', fill: '#ffbbd7' });
    svgNode(svg, 'circle', { cx: '26', cy: '26', r: '15', fill: '#fff0f6', stroke: '#ed458c', 'stroke-width': '2' });
    svgNode(svg, 'path', { d: 'M22 25v-3a4 4 0 0 1 8 0v3M20 25h12v9H20z', fill: 'none', stroke: '#b3155d', 'stroke-width': '1.8', 'stroke-linejoin': 'round' });
    return svg;
  }

  function renderAffinity(key) {
    const character = findCharacter(key);
    const data = state.affinityData[key];
    const page = el('section', 'page affinity-page');
    page.dataset.page = 'affinity';
    page.appendChild(darkHeader(character.name + '的好感', '#/chat/' + key));

    const hero = el('section', 'affinity-hero');
    hero.appendChild(portrait(character));
    const copy = el('div', 'affinity-copy');
    copy.appendChild(el('div', 'badge-shape', 'Lv.' + data.level));
    copy.appendChild(el('p', 'affinity-kicker', 'RELATIONSHIP'));
    copy.appendChild(el('h2', 'affinity-title', data.title));
    const progress = el('div', 'progress-track');
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', String(data.goal));
    progress.setAttribute('aria-valuenow', String(data.score));
    const fill = el('div', 'progress-fill');
    fill.style.width = Math.min(100, Math.round((data.score / data.goal) * 100)) + '%';
    progress.appendChild(fill);
    copy.appendChild(progress);
    copy.appendChild(el('p', 'progress-text', data.score + '/' + data.goal));
    if (data.next) {
      copy.appendChild(el('p', 'affinity-next', data.next));
    }
    hero.appendChild(copy);
    const top = el('div', 'affinity-top');
    const ambience = el('div', 'affinity-ambience');
    ambience.setAttribute('aria-hidden', 'true');
    if (!key.startsWith('u_')) {
      const scene = key === 'lu_chengyuan' ? 'lu-affinity-ambience' : key + '-scene';
      ambience.style.setProperty('--ambience', 'url("assets/' + scene + '.jpg")');
    }
    top.appendChild(ambience);
    top.appendChild(hero);

    const stages = el('div', 'stage-row');
    const current = data.stages.filter((stage) => stage.unlocked).pop();
    data.stages.forEach((stage) => {
      const item = el('div', 'stage' + (stage.unlocked ? ' stage--unlocked' : '') + (stage === current ? ' stage--current' : ''));
      item.appendChild(emblemBadge(stage.level, stage.unlocked));
      item.appendChild(el('span', '', stage.name));
      item.appendChild(el('span', '', stage.unlocked ? '已解鎖' : stage.requirement));
      stages.appendChild(item);
    });
    top.appendChild(stages);
    page.appendChild(top);

    if (data.days) {
      const days = el('section', 'days');
      days.setAttribute('aria-labelledby', 'days-title');
      const banner = el('div', 'days-banner');
      const title = el('h2', '', '我們的日子');
      title.id = 'days-title';
      const count = el('p', 'days-count');
      count.appendChild(doc.createTextNode('認識第'));
      count.appendChild(el('b', '', data.days.count));
      count.appendChild(doc.createTextNode('天'));
      banner.appendChild(title);
      banner.appendChild(count);
      days.appendChild(banner);
      const list = el('ol', 'days-list');
      (data.days.items || []).forEach((item) => {
        const row = el('li', 'days-item');
        const mark = el('span', 'days-mark');
        mark.appendChild(item.kind === 'stage' ? emblemBadge(item.level, true) : icon('comment'));
        const copyBox = el('div');
        copyBox.appendChild(el('p', 'days-title', item.title));
        copyBox.appendChild(el('p', 'days-date', dayDateText(item)));
        row.appendChild(mark);
        row.appendChild(copyBox);
        list.appendChild(row);
      });
      days.appendChild(list);
      if ((data.days.items || []).length === 1) {
        days.appendChild(el('p', 'days-next', '升階、第一個完成的約定，之後會依日期排在這裡。'));
      }
      page.appendChild(days);
      if (state.jumpDays === key) {
        state.jumpDays = null;
        root.requestAnimationFrame(() => days.scrollIntoView({ block: 'start' }));
      }
    }

    const history = el('section', 'affinity-changes');
    history.appendChild(el('h2', '', '最近的變動'));
    const changes = data.changes || [];
    const rows = el('ul');
    changes.forEach((change) => {
      const delta = change.delta > 0 ? '+' + change.delta : change.delta === 0 ? '±0' : String(change.delta);
      const row = el('li');
      row.appendChild(el('span', '', '第 ' + change.day + ' 天'));
      row.appendChild(el('strong', '', delta));
      row.appendChild(el('span', '', change.reason));
      rows.appendChild(row);
    });
    history.appendChild(changes.length ? rows : el('p', 'empty-text', '聊滿一批對話後，這裡會列出每次好感變動的原因。'));
    page.appendChild(history);

    if (localMemory && data.level > 1) {
      const card = el('form', 'memory-card nickname-card');
      const label = el('label', 'field-label', root.api.forPlayer('要怎麼叫妳'));
      label.setAttribute('for', 'nickname-input');
      const input = el('input', 'text-input');
      input.id = 'nickname-input';
      input.maxLength = 8;
      input.autocomplete = 'off';
      input.placeholder = '最多 8 個字，請用暱稱';
      input.value = root.api.love(key).nickname;
      const save = el('button', 'small-action', '記住');
      save.type = 'submit';
      card.append(label, input, save);
      card.addEventListener('submit', (event) => {
        event.preventDefault();
        const text = !root.api.setNickname(key, input.value) ? '只能用中文或英文字母'
          : input.value.trim() ? '好，以後就這樣叫' : '已改回原本的稱呼';
        showToast(text);
        announce(text);
      });
      page.appendChild(card);
    }

    const rewards = el('div', 'reward-list');
    const nextReward = data.rewards.find((reward) => reward.locked);
    data.rewards.forEach((reward) => {
      const card = el('div', 'reward-card' + (reward === nextReward ? ' reward-card--next' : ''));
      const gift = el('span', 'stage-icon');
      gift.appendChild(icon('gift'));
      card.appendChild(gift);
      const copyBox = el('div');
      copyBox.appendChild(el('p', 'reward-title', reward.title));
      copyBox.appendChild(el('p', 'reward-detail', reward.detail));
      if (live && typeof root.api.saveNickname === 'function' && reward.kind === 'nickname' && !reward.locked) {
        const form = el('form', 'nickname-form');
        const input = el('input', 'text-input');
        input.type = 'text';
        input.maxLength = 12;
        input.value = reward.value || '';
        input.placeholder = '最多 12 字，留空取消';
        input.setAttribute('aria-label', '專屬稱呼');
        const save = el('button', 'small-action', '儲存');
        save.type = 'submit';
        form.appendChild(input);
        form.appendChild(save);
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          save.disabled = true;
          const cancel = !input.value.trim();
          root.api.saveNickname(key, input.value).then((updated) => {
            state.affinityData[key] = updated;
            showToast(cancel ? '已取消專屬稱呼' : '稱呼已儲存');
            render();
          }, (error) => {
            save.disabled = false;
            showToast(error.message || '儲存失敗');
          });
        });
        copyBox.appendChild(form);
      }
      card.appendChild(copyBox);
      card.appendChild(el('span', 'lock-label', reward.locked ? '待解鎖' : '已解鎖'));
      rewards.appendChild(card);
    });
    if (!data.rewards.length) {
      rewards.appendChild(el('p', 'empty-text', closedText));
    }
    page.appendChild(rewards);
    app.appendChild(page);
  }

  function renderDiary(key) {
    const character = findCharacter(key);
    const data = state.diaryData[key];
    state.diaryRead[key] = true;
    const page = el('section', 'diary-page');
    page.dataset.page = 'diary';
    const banner = sceneBlock('diary-banner', key);
    banner.appendChild(darkHeader(character.name + '的日記', '#/chat/' + key));
    page.appendChild(banner);
    const content = el('div', 'diary-content');
    const notice = el('div', 'diary-notice');
    notice.appendChild(el('strong', '', data.notice));
    content.appendChild(notice);
    lettersFirst(data.entries).forEach((entry) => {
      const card = el('article', 'diary-card ' + (entry.locked ? 'diary-card--locked' : 'diary-card--letter'));
      if (entry.locked) {
        card.appendChild(waxSeal());
        card.appendChild(el('p', 'diary-condition', entry.condition));
      } else {
        card.appendChild(el('h2', 'diary-title', entry.title));
        card.appendChild(el('p', 'diary-text', entry.text));
        const seal = el('span', 'letter-seal', character.name.slice(0, 1));
        seal.setAttribute('aria-hidden', 'true');
        card.appendChild(seal);
      }
      content.appendChild(card);
    });
    page.appendChild(content);
    app.appendChild(page);
  }

  function renderMemory(key) {
    const data = state.memoryData[key];
    const page = el('section', 'memory-page');
    page.dataset.page = 'memory';
    const header = lightHeader(ta(key) + '記得的事', '#/chat/' + key);
    const search = iconButton('搜尋記憶', 'search');
    search.setAttribute('aria-expanded', String(state.memorySearchOpen));
    search.addEventListener('click', () => {
      state.memorySearchOpen = !state.memorySearchOpen;
      render();
    });
    header.replaceChild(search, header.lastChild);
    page.appendChild(header);

    if (state.memorySearchOpen) {
      const form = el('form', 'utility-panel search-panel');
      form.setAttribute('role', 'search');
      const input = el('input', 'text-input');
      input.type = 'search';
      input.value = state.memoryQuery;
      input.placeholder = '搜尋事實或大事';
      input.setAttribute('aria-label', '搜尋記憶');
      const submit = el('button', 'primary-button', '搜尋');
      submit.type = 'submit';
      form.appendChild(input);
      form.appendChild(submit);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        state.memoryQuery = input.value.trim();
        render();
      });
      page.appendChild(form);
    }

    const itemsFor = (name) => Array.isArray(data[name]) ? data[name] : [];
    const promises = itemsFor('relation').filter((item) => item.label === '約定');
    const groups = [
      ['facts', root.api.forPlayer('關於妳')],
      ['relation', '約好的事'],
      ['events', '我們的大事']
    ];
    const visibleGroups = groups.filter((tab) => tab[0] === 'facts'
      || (tab[0] === 'relation' ? promises.length : itemsFor('events').length));
    const activeTab = visibleGroups.some((tab) => tab[0] === state.memoryTab)
      ? state.memoryTab
      : 'facts';

    if (visibleGroups.length) {
      const tabs = el('div', 'memory-tabs');
      tabs.style.gridTemplateColumns = 'repeat(' + visibleGroups.length + ', minmax(0, 1fr))';
      tabs.setAttribute('role', 'tablist');
      visibleGroups.forEach((tab) => {
        const button = el('button', 'memory-tab', tab[1]);
        button.type = 'button';
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', String(activeTab === tab[0]));
        button.addEventListener('click', () => {
          state.memoryTab = tab[0];
          render();
        });
        tabs.appendChild(button);
      });
      page.appendChild(tabs);
    }

    const panel = el('div', 'memory-panel');
    panel.setAttribute('role', 'tabpanel');
    if (activeTab === 'facts') {
      if (itemsFor('facts').length) {
        renderFactPanel(panel, data, key);
      } else {
        renderMemoryEmpty(panel, key);
      }
    } else if (activeTab === 'relation') {
      filteredMemoryItems(promises, ['value']).forEach((item) => {
        const card = el('article', 'memory-card mem-item');
        card.appendChild(el('h3', '', root.api.forPlayer(item.value)));
        card.appendChild(el('p', 'mem-meta', item.label));
        panel.appendChild(card);
      });
    } else {
      filteredMemoryItems(itemsFor('events'), ['title', 'detail']).forEach((item) => {
        const card = el('article', 'memory-card mem-item');
        card.appendChild(el('h3', '', item.detail));
        card.appendChild(el('p', 'mem-meta', [item.date, item.title].filter(Boolean).join('・')));
        panel.appendChild(card);
      });
    }
    page.appendChild(panel);
    app.appendChild(page);
  }

  function renderMemoryEmpty(panel, key) {
    const empty = el('div', 'mem-empty');
    const art = el('div', 'mem-empty-art');
    art.setAttribute('role', 'img');
    art.setAttribute('aria-label', '夜裡的書桌，桌燈下有攤開的空白筆記本和信紙');
    empty.appendChild(art);
    empty.appendChild(el('h2', '', '這一頁還是空白的'));
    empty.appendChild(el('p', '', root.api.forPlayer('聊天時提到的事，' + ta(key) + '會記在這裡。記錯了，妳隨時可以更正或刪除。')));
    const chat = el('a', 'small-action', '去聊天');
    chat.href = '#/chat/' + key;
    empty.appendChild(chat);
    panel.appendChild(empty);
  }

  function infoCard(title, body) {
    const card = el('article', 'memory-card');
    card.appendChild(el('h3', '', title));
    card.appendChild(el('p', '', body));
    return card;
  }

  function filteredMemoryItems(items, fields) {
    const query = state.memoryQuery.trim();
    if (!query) {
      return items;
    }
    return items.filter((item) => fields.some((field) => String(item[field] || '').indexOf(query) !== -1));
  }

  function changeMemory(key, action, id, value) {
    root.api.memoryAction(key, action, id, value).then((data) => {
      state.memoryData[key] = data;
      refreshAnnotations(key, false);
      delete state.diaryData[key];
      delete state.diaryPromises[key];
      state.memoryEditing = null;
      state.memoryDeleteId = null;
      render();
    }, (error) => showToast(error.message));
  }

  function renderFactPanel(panel, data, key) {
    const allFacts = Array.isArray(data.facts) ? data.facts : [];
    const facts = filteredMemoryItems(allFacts, ['text']);
    const pinnedCount = allFacts.filter((fact) => fact.pinned).length;
    const pinFull = pinnedCount >= 20;

    const renderFact = (fact) => {
      const card = el('article', 'memory-card mem-item');
      if (state.noteTarget === fact.id) {
        state.noteTarget = null;
        card.tabIndex = -1;
        root.requestAnimationFrame(() => {
          card.focus();
          card.scrollIntoView({ block: 'center' });
        });
      }
      if (state.memoryEditing === fact.id) {
        const input = el('textarea', 'textarea');
        input.value = fact.text;
        input.setAttribute('aria-label', '更正這件事');
        card.appendChild(input);
        const actions = el('div', 'memory-actions');
        const save = el('button', 'small-action', '儲存');
        save.type = 'button';
        save.addEventListener('click', () => {
          const next = input.value.trim() || fact.text;
          const cut = fact.text.indexOf('：');
          const prefix = cut === -1 ? '' : fact.text.slice(0, cut + 1);
          const value = prefix && next.indexOf(prefix) === 0 ? next.slice(prefix.length).trim() : next;
          save.disabled = true;
          changeMemory(key, 'correct', fact.id, value);
        });
        const cancel = el('button', 'small-action', '取消');
        cancel.type = 'button';
        cancel.addEventListener('click', () => {
          state.memoryEditing = null;
          render();
        });
        actions.appendChild(save);
        actions.appendChild(cancel);
        card.appendChild(actions);
      } else if (state.memoryDeleteId === fact.id) {
        const text = root.api.forPlayer(fact.text);
        card.appendChild(el('h3', '', '永久刪除這則記憶？'));
        card.appendChild(el('p', '', live ? ta(key) + '會忘記「' + text + '」。對話內容會保留。'
          : '將刪除原話「' + text + '」、衍生事實與重算摘要。'));
        const actions = el('div', 'memory-actions');
        const cancel = el('button', 'small-action', '取消');
        cancel.type = 'button';
        cancel.addEventListener('click', () => {
          state.memoryDeleteId = null;
          render();
        });
        const remove = el('button', 'small-action danger-action', '永久刪除');
        remove.type = 'button';
        remove.addEventListener('click', () => changeMemory(key, 'delete', fact.id));
        actions.appendChild(cancel);
        actions.appendChild(remove);
        card.appendChild(actions);
      } else {
        card.appendChild(el('h3', '', root.api.forPlayer(fact.text)));
        card.appendChild(el('p', 'mem-meta', live ? [fact.date, fact.recalled && ta(key) + '在' + fact.recalled + '想起過', fact.muted && ta(key) + '會少提'].filter(Boolean).join('・')
          : fact.date + ' 起'));
        const actions = el('div', 'mem-actions');
        if (live) {
          const pin = iconButton(fact.pinned ? '取消釘選' : '釘選', 'pin', 'msg-action mem-pin');
          pin.setAttribute('aria-pressed', String(Boolean(fact.pinned)));
          pin.type = 'button';
          pin.disabled = pinFull && !fact.pinned;
          pin.addEventListener('click', () => changeMemory(key, fact.pinned ? 'unpin' : 'pin', fact.id));
          card.appendChild(pin);
          const mute = el('button', 'mem-action', fact.muted ? '可以再提' : '少提這件');
          mute.type = 'button';
          mute.addEventListener('click', () => changeMemory(key, fact.muted ? 'unmute' : 'mute', fact.id));
          actions.appendChild(mute);
        }
        const edit = el('button', 'mem-action', '更正');
        edit.type = 'button';
        edit.addEventListener('click', () => {
          state.memoryEditing = fact.id;
          render();
        });
        const remove = el('button', 'mem-action mem-action--remove', '刪除');
        remove.type = 'button';
        remove.addEventListener('click', () => {
          state.memoryDeleteId = fact.id;
          render();
        });
        actions.appendChild(edit);
        actions.appendChild(remove);
        card.appendChild(actions);
      }
      panel.appendChild(card);
    };

    if (!live) {
      facts.forEach(renderFact);
      return;
    }
    const pinnedTitle = el('p', 'mem-group', '釘選 ');
    pinnedTitle.appendChild(el('span', '', pinnedCount + '/20'));
    panel.appendChild(pinnedTitle);
    if (pinFull) {
      const full = el('p', 'mem-full', '釘選滿 20 則了。先取消一則，才能再釘新的。');
      full.setAttribute('role', 'status');
      panel.appendChild(full);
    }
    facts.filter((fact) => fact.pinned).forEach(renderFact);
    panel.appendChild(el('p', 'mem-group', '其他'));
    facts.filter((fact) => !fact.pinned).forEach(renderFact);
  }

  function linkList(label, items) {
    const links = el('nav', 'me-links');
    links.setAttribute('aria-label', label);
    items.forEach((item) => {
      const link = el('a', 'me-link');
      link.href = item[0];
      link.appendChild(icon(item[2]));
      link.appendChild(el('span', '', item[1]));
      links.appendChild(link);
    });
    return links;
  }

  function balanceBox(balance) {
    const box = el('div', 'wallet-balance');
    box.appendChild(el('span', '', '內測點數'));
    box.appendChild(el('strong', '', balance));
    return box;
  }

  function renderRewards() {
    const page = el('section', 'me-page');
    page.dataset.page = 'rewards';
    page.appendChild(lightHeader('任務', '#/me'));
    page.appendChild(el('p', 'page-note', '內測點數沒有現金價值'));
    const balance = balanceBox(state.wallet.balance);
    page.appendChild(balance);
    page.appendChild(tabList('memory-tabs--two', [
      ['daily', '每日任務'],
      ['achievement', '成就任務']
    ], state.rewardTab, (tab) => {
      state.rewardTab = tab;
    }));
    const panel = el('div', 'memory-panel');
    panel.setAttribute('role', 'tabpanel');
    root.api.rewards().filter((reward) => reward.tab === state.rewardTab).forEach((reward) => {
      const card = el('article', 'memory-card reward-row');
      const copy = el('div');
      copy.appendChild(el('h3', '', reward.name));
      copy.appendChild(el('p', '', reward.progress + '/' + reward.goal + '・+' + reward.points + ' 點'));
      card.appendChild(copy);
      const claim = el('button', 'small-action', reward.claimed ? '已領取' : '領取');
      claim.type = 'button';
      claim.setAttribute('aria-label', (reward.claimed ? '已領取：' : '領取：') + reward.name);
      claim.disabled = reward.claimed || reward.progress < reward.goal;
      claim.addEventListener('click', () => {
        const wallet = root.api.claimReward(reward.id);
        if (!wallet) {
          return;
        }
        // 點下去當下就更新畫面，不等下一次重繪。
        state.wallet = wallet;
        balance.querySelector('strong').textContent = wallet.balance;
        claim.textContent = '已領取';
        claim.setAttribute('aria-label', '已領取：' + reward.name);
        claim.disabled = true;
        refreshSideBalance();
        announce('已領取 ' + reward.points + ' 點');
      });
      card.appendChild(claim);
      panel.appendChild(card);
    });
    if (live) {
      panel.appendChild(el('p', 'empty-text', closedText));
    }
    page.appendChild(panel);
    page.appendChild(bottomNav('me'));
    app.appendChild(page);
  }

  function openMove() {
    openDialog('搬到另一台裝置', (body) => {
      body.appendChild(el('p', 'form-note', '匯出的檔案裡有全部對話與日記，請自己收好。匯入會取代這台裝置現有的紀錄。'));
      const file = el('input', 'text-input');
      file.type = 'file';
      file.accept = '.json,application/json';
      file.setAttribute('aria-label', '選擇匯入檔');
      const save = () => {
        const url = URL.createObjectURL(new Blob([root.api.exportData()], { type: 'application/json' }));
        const link = el('a');
        link.href = url;
        link.download = '夜信搬家檔.json';
        link.click();
        root.setTimeout(() => URL.revokeObjectURL(url), 10000);
      };
      const load = () => {
        if (!file.files[0]) {
          showToast('請先選擇匯入檔');
          return;
        }
        file.files[0].text().then((text) => {
          if (!root.api.importData(text)) {
            showToast('這個檔案不能用，原本的紀錄沒有變動');
            return;
          }
          showToast('搬好了');
          root.setTimeout(() => root.location.reload(), 1200);
        }, () => showToast('讀不到這個檔案'));
      };
      dialogActions(body, [['匯出檔案', 'secondary-button', save]]);
      body.appendChild(file);
      dialogActions(body, [
        ['匯入並取代', 'secondary-button', load],
        ['關閉', 'secondary-button', () => closeDialog(true)]
      ]);
    });
  }

  function openTransfer() {
    if (localMemory) {
      openMove();
      return;
    }
    openDialog('帳號轉移', (body) => {
      const result = el('div', 'transfer-result');
      result.setAttribute('aria-live', 'polite');
      const fail = (error) => {
        result.replaceChildren(el('p', 'form-alert', error.message));
      };
      const makeCode = () => {
        root.api.transferCode().then((data) => {
          result.replaceChildren(
            el('p', 'transfer-code', data.code),
            el('p', 'form-note', '10 分鐘內有效，只能用一次。'),
            el('p', 'form-note', '在新裝置的同一個畫面輸入這組碼'));
        }, fail);
      };
      const enterCode = () => {
        const wrap = el('div', 'field');
        const label = el('label', 'field-label', '轉移碼');
        label.setAttribute('for', 'transfer-input');
        const input = el('input', 'text-input');
        input.id = 'transfer-input';
        input.autocomplete = 'off';
        wrap.appendChild(label);
        wrap.appendChild(input);
        const confirm = el('button', 'primary-button', '確認');
        confirm.type = 'button';
        confirm.addEventListener('click', () => {
          const code = input.value.trim();
          if (!code) {
            input.focus();
            return;
          }
          confirm.disabled = true;
          root.api.claimTransfer(code).then(() => {
            showToast('已換成原本的帳號');
            // 留一下讓提示看得到。
            root.setTimeout(() => root.location.reload(), 1200);
          }, (error) => {
            confirm.disabled = false;
            showToast(error.message);
          });
        });
        result.replaceChildren(wrap, confirm);
        input.focus();
      };
      dialogActions(body, [
        ['產生轉移碼', 'secondary-button', makeCode],
        ['輸入轉移碼', 'secondary-button', enterCode]
      ]);
      body.appendChild(result);
      dialogActions(body, [['關閉', 'secondary-button', () => closeDialog(true)]]);
    });
  }

  const SCORECARD_MODEL_CODES = ['r', 'fp', 'cp', 'a', 'ch', 'cs5.6', 'd', '防禦龍'];

  function scorecardModelLabel(value) {
    if (SCORECARD_MODEL_CODES.includes(value)) {
      return value;
    }
    return value === 'haiku' ? 'ch' : '未標示';
  }

  function scorecardArchiveStatus(report) {
    const statuses = ['封存卷尚未考', '封存卷已考'];
    if (statuses.includes(report.archive_status)) {
      return report.archive_status;
    }
    const legacyVersion = typeof report.version === 'string' ? report.version : '';
    return statuses.find((status) => legacyVersion.includes(status)) || '封存狀態未標示';
  }

  function scorecardSummary(report) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(report.date || '') ? report.date : '日期未標示';
    const total = report.groups.reduce((largest, group) =>
      Math.max(largest, Number.isSafeInteger(group.total) && group.total > 0 ? group.total : 0), 0);
    return date + '　記憶考核　' + (total ? total + ' 題' : '題數未標示') +
      '　' + scorecardArchiveStatus(report);
  }

  function renderChangelog() {
    const page = el('section', 'me-page');
    page.dataset.page = 'changelog';
    page.appendChild(lightHeader('改版紀錄與已知問題', '#/me'));
    const panel = el('div', 'memory-panel changelog-panel');
    const section = (title) => {
      panel.appendChild(el('h2', 'changelog-heading', title));
    };
    const card = (title) => {
      const node = el('article', 'memory-card');
      node.appendChild(el('h3', '', title));
      panel.appendChild(node);
      return node;
    };
    const note = (text) => panel.appendChild(el('p', 'empty-text', text));
    const log = state.changelog || {};

    section('改版紀錄');
    if (Array.isArray(log.versions)) {
      log.versions.forEach((version) => {
        const node = card(version.date + '　' + version.title);
        const list = el('ul');
        (version.changes || []).forEach((change) => list.appendChild(el('li', '', change)));
        node.appendChild(list);
      });
    } else {
      note('讀取失敗');
    }

    section('已知問題');
    if (Array.isArray(log.issues)) {
      log.issues.forEach((issue) => card(issue.title).appendChild(el('p', '', issue.status)));
    } else {
      note('讀取失敗');
    }

    section('記憶成績單');
    const report = state.scorecard || {};
    if (report.status === 'unpublished') {
      note('尚未公布');
      if (report.reason) {
        note(report.reason);
      }
    } else if (report.status === 'published' && Array.isArray(report.groups)) {
      note(scorecardSummary(report));
      report.groups.forEach((group) => {
        const method = ['A', 'B', 'C'].includes(group.method) ? group.method : '未標示';
        const node = card(method + '・' + scorecardModelLabel(group.chat_model));
        node.appendChild(el('p', '', '判定：' + group.verdict));
        const list = el('ul');
        (group.items || []).forEach((item) => {
          const value = typeof item.value === 'number' && item.value >= 0 && item.value <= 1
            ? Math.round(item.value * 1000) / 10 + '%' : item.value === null ? '—' : String(item.value);
          list.appendChild(el('li', '', item.label + '：' + value + '（' + item.n + ' 題，' + item.verdict + '）'));
        });
        node.appendChild(list);
      });
    } else {
      note('讀取失敗');
    }

    page.appendChild(panel);
    page.appendChild(bottomNav('me'));
    app.appendChild(page);
  }

  function renderSettings(section) {
    const sections = [
      { key: 'profile', title: '稱呼與語言', summary: '稱呼、玩家性別與中文顯示', icon: 'user' },
      { key: 'display', title: '畫面與閱讀', summary: '文字大小、深色模式、動態效果與朗讀', icon: 'image' },
      { key: 'chat', title: '聊天體驗', summary: '預設模型與角色先開口', icon: 'comment' },
      { key: 'data', title: '資料與裝置', summary: '匯出、轉移與清除這台裝置的資料', icon: 'database' }
    ];
    const current = sections.find((item) => item.key === section) || null;
    const page = el('section', 'me-page settings-page');
    page.dataset.page = 'settings';
    page.appendChild(lightHeader(current ? current.title : '設定', current ? '#/settings' : '#/me'));

    const shell = el('div', 'settings-shell');
    if (current) {
      const nav = el('nav', 'settings-nav');
      nav.setAttribute('aria-label', '設定分區');
      sections.forEach((item) => {
        const link = el('a', 'settings-nav-link', item.title);
        link.href = '#/settings/' + item.key;
        if (item.key === current.key) {
          link.setAttribute('aria-current', 'page');
        }
        nav.appendChild(link);
      });
      shell.appendChild(nav);
    }

    const content = el('div', 'settings-content');
    shell.appendChild(content);

    if (!current) {
      content.appendChild(el('p', 'settings-intro', '稱呼、畫面、聊天和資料各有自己的位置。個人偏好會套用在所有角色；角色專屬設定留在聊天中的「更多」。'));
      const list = el('nav', 'settings-sections');
      list.setAttribute('aria-label', '設定分區');
      sections.forEach((item) => {
        const link = el('a', 'settings-section-link');
        link.href = '#/settings/' + item.key;
        const mark = el('span', 'settings-section-icon');
        mark.appendChild(icon(item.icon));
        const copy = el('span', 'settings-section-copy');
        copy.appendChild(el('span', 'settings-section-name', item.title));
        copy.appendChild(el('span', 'settings-section-summary', item.summary));
        link.appendChild(mark);
        link.appendChild(copy);
        link.appendChild(icon('next'));
        list.appendChild(link);
      });
      content.appendChild(list);
    } else {
      const panel = el('div', 'memory-panel settings-panel');

      if (current.key === 'profile') {
        if (typeof root.api.callName === 'function') {
          const savedCallName = root.api.callName();
          const currentName = savedCallName && typeof savedCallName.name === 'string' ? savedCallName.name : '';
          const pronoun = root.api.forPlayer('妳');
          if (state.settingsNameEditing) {
            const nameRow = el('form', 'memory-card name-row name-row--edit');
            const title = el('h3');
            const label = el('label', '', '稱呼');
            label.htmlFor = 'settings-call-name';
            title.appendChild(label);
            nameRow.appendChild(title);

            const askRow = el('div', 'name-ask-row');
            const nameInput = el('input', 'text-input');
            nameInput.type = 'text';
            nameInput.id = 'settings-call-name';
            nameInput.maxLength = 8;
            nameInput.value = state.settingsNameDraft;
            askRow.appendChild(nameInput);

            const youSwitch = el('div', 'you-switch');
            youSwitch.setAttribute('role', 'group');
            youSwitch.setAttribute('aria-label', '選擇稱呼');
            [['女性', '妳'], ['男性', '你']].forEach(([value, text]) => {
              const choice = el('button', '', text);
              choice.type = 'button';
              choice.setAttribute('aria-pressed', String(root.api.playerGender() === value));
              choice.addEventListener('click', () => {
                state.settingsNameDraft = nameInput.value;
                Promise.resolve(root.api.savePlayerGender(value)).then(render, (error) => {
                  showToast(error.message);
                });
              });
              youSwitch.appendChild(choice);
            });
            askRow.appendChild(youSwitch);
            nameRow.appendChild(askRow);

            const actions = el('div', 'memory-actions');
            const cancel = el('button', 'secondary-button', '取消');
            cancel.type = 'button';
            cancel.addEventListener('click', () => {
              state.settingsNameEditing = false;
              state.settingsNameDraft = '';
              render();
            });
            actions.appendChild(cancel);
            const save = el('button', 'small-action', '儲存');
            save.type = 'submit';
            actions.appendChild(save);
            nameRow.appendChild(actions);

            nameInput.addEventListener('input', () => {
              state.settingsNameDraft = nameInput.value;
              nameInput.removeAttribute('aria-invalid');
              const note = nameRow.querySelector('.form-note');
              if (note) {
                note.remove();
              }
            });
            nameRow.addEventListener('submit', (event) => {
              event.preventDefault();
              if (!root.api.setCallName(nameInput.value)) {
                nameInput.setAttribute('aria-invalid', 'true');
                if (!nameRow.querySelector('.form-note')) {
                  nameRow.appendChild(el('p', 'form-note', '最多 8 個字，只能用中文或英文字母'));
                }
                return;
              }
              state.settingsNameEditing = false;
              state.settingsNameDraft = '';
              render();
            });
            panel.appendChild(nameRow);
          } else {
            const nameRow = el('div', 'memory-card name-row');
            nameRow.appendChild(el('h3', '', '稱呼'));
            nameRow.appendChild(el('p', 'name-value', (currentName || '還沒設定') + '・' + pronoun));
            const change = el('button', 'small-action', '更改');
            change.type = 'button';
            change.addEventListener('click', () => {
              state.settingsNameEditing = true;
              state.settingsNameDraft = currentName;
              render();
            });
            nameRow.appendChild(change);
            nameRow.appendChild(el('p', 'form-note', '所有角色都用這個稱呼。升階後的專屬暱稱，在各角色的好感頁改。'));
            panel.appendChild(nameRow);
          }
        }
        panel.appendChild(genderField());

        const langGroup = el('fieldset', 'memory-card settings-group');
        langGroup.appendChild(el('legend', 'visually-hidden', '中文顯示'));
        const langTitle = el('h3', '', '中文顯示');
        langTitle.setAttribute('aria-hidden', 'true');
        langGroup.appendChild(langTitle);
        langGroup.appendChild(el('p', 'form-note', '選擇畫面中文；已儲存對話和輸入中的文字不會改。選擇簡體時下載字典；自動轉換偶爾可能出錯。'));
        const langStatus = el('p', 'form-note lang-status');
        langStatus.setAttribute('aria-live', 'polite');
        const retryLang = el('button', 'secondary-button lang-retry', '重試下載');
        retryLang.type = 'button';
        retryLang.hidden = true;
        const langRadios = {};
        const failLangDownload = () => {
          settings.lang = 'hant';
          saveSettings();
          if (root.uiLang) {
            root.uiLang.deactivate();
          }
          langRadios.hant.checked = true;
          langStatus.textContent = '下載失敗，仍顯示原文字。請重試。';
          retryLang.hidden = false;
        };
        const chooseLang = (value) => {
          langRadios[value].checked = true;
          retryLang.hidden = true;
          if (value === 'hant') {
            settings.lang = 'hant';
            saveSettings();
            if (root.uiLang) {
              root.uiLang.deactivate();
            }
            langStatus.textContent = '';
            return;
          }
          if (!root.uiLang) {
            failLangDownload();
            return;
          }
          langStatus.textContent = '正在下載簡體轉換字典，完成前顯示原文字。';
          root.uiLang.activate().then((ok) => {
            if (!ok) {
              return;
            }
            settings.lang = 'hans';
            saveSettings();
            langStatus.textContent = '';
          }, failLangDownload);
        };
        retryLang.addEventListener('click', () => chooseLang('hans'));
        [['hant', '繁體中文（預設）'], ['hans', '简体中文']].forEach((option) => {
          const label = el('label', 'settings-option');
          label.setAttribute('data-lang-keep', '');
          const radio = doc.createElement('input');
          radio.type = 'radio';
          radio.name = 'lang';
          radio.value = option[0];
          radio.checked = settings.lang === option[0];
          radio.addEventListener('change', () => chooseLang(option[0]));
          langRadios[option[0]] = radio;
          const text = el('span', '', option[1]);
          text.setAttribute('data-lang-keep', '');
          label.appendChild(radio);
          label.appendChild(text);
          langGroup.appendChild(label);
        });
        langGroup.appendChild(langStatus);
        langGroup.appendChild(retryLang);
        panel.appendChild(langGroup);
      }

      if (current.key === 'display') {
        const sizes = el('fieldset', 'memory-card settings-group');
        sizes.appendChild(el('legend', 'visually-hidden', '聊天文字大小'));
        const sizeTitle = el('h3', '', '聊天文字大小');
        sizeTitle.setAttribute('aria-hidden', 'true');
        sizes.appendChild(sizeTitle);
        [['small', '小'], ['medium', '中'], ['large', '大']].forEach((option) => {
          const label = el('label', 'settings-option');
          const radio = doc.createElement('input');
          radio.type = 'radio';
          radio.name = 'text-size';
          radio.value = option[0];
          radio.checked = settings.textSize === option[0];
          radio.addEventListener('change', () => {
            settings.textSize = option[0];
            saveSettings();
          });
          label.appendChild(radio);
          label.appendChild(doc.createTextNode(option[1]));
          sizes.appendChild(label);
        });
        panel.appendChild(sizes);

        const dark = el('label', 'memory-card settings-option');
        const darkToggle = doc.createElement('input');
        darkToggle.type = 'checkbox';
        darkToggle.name = 'dark-mode';
        darkToggle.setAttribute('role', 'switch');
        darkToggle.checked = settings.dark;
        darkToggle.addEventListener('change', () => {
          settings.dark = darkToggle.checked;
          saveSettings();
        });
        dark.appendChild(darkToggle);
        dark.appendChild(doc.createTextNode('深色模式'));
        panel.appendChild(dark);

        const motion = el('label', 'memory-card settings-option');
        const toggle = doc.createElement('input');
        toggle.type = 'checkbox';
        toggle.name = 'reduce-motion';
        toggle.setAttribute('role', 'switch');
        toggle.checked = settings.reduceMotion;
        toggle.addEventListener('change', () => {
          settings.reduceMotion = toggle.checked;
          saveSettings();
        });
        motion.appendChild(toggle);
        motion.appendChild(doc.createTextNode('減少動態效果'));
        panel.appendChild(motion);

        if (hasLocalSpeechVoice()) {
          const speak = el('label', 'memory-card settings-option');
          const speakToggle = doc.createElement('input');
          speakToggle.type = 'checkbox';
          speakToggle.name = 'speak';
          speakToggle.setAttribute('role', 'switch');
          speakToggle.checked = settings.speak;
          speakToggle.addEventListener('change', () => {
            settings.speak = speakToggle.checked;
            saveSettings();
          });
          speak.appendChild(speakToggle);
          speak.appendChild(doc.createTextNode('朗讀'));
          speak.appendChild(el('span', 'settings-help', '用這台裝置內建的聲音念出對白'));
          panel.appendChild(speak);
        }
      }

      if (current.key === 'chat') {
        const defaultModel = defaultModelField();
        if (defaultModel) {
          panel.appendChild(defaultModel);
        }

        if (typeof root.api.greet === 'function') {
          const greet = el('label', 'memory-card settings-option');
          const greetToggle = doc.createElement('input');
          greetToggle.type = 'checkbox';
          greetToggle.name = 'greet';
          greetToggle.setAttribute('role', 'switch');
          greetToggle.defaultChecked = settings.greet;
          greetToggle.checked = settings.greet;
          greetToggle.addEventListener('change', () => {
            settings.greet = greetToggle.checked;
            greetToggle.defaultChecked = settings.greet;
            saveSettings();
          });
          greet.appendChild(greetToggle);
          greet.appendChild(doc.createTextNode('角色先開口'));
          greet.appendChild(el('span', 'settings-help', '隔了一陣子再打開聊天時，角色會先說一句。'));
          panel.appendChild(greet);
        }
      }

      if (current.key === 'data') {
        const transferRow = el('div', 'memory-card settings-action-row');
        const transfer = el('button', 'small-action', localMemory ? '匯出／匯入' : '帳號轉移');
        transfer.type = 'button';
        transfer.addEventListener('click', openTransfer);
        transferRow.appendChild(transfer);
        panel.appendChild(transferRow);

        const drafts = el('div', 'memory-card');
        const actions = el('div', 'memory-actions');
        const action = (text, className, run) => {
          const button = el('button', className, text);
          button.type = 'button';
          button.addEventListener('click', () => {
            run();
            render();
          });
          actions.appendChild(button);
        };
        if (state.draftClearAsk) {
          drafts.appendChild(el('p', '', '確定清除創角草稿？清除後無法復原。'));
          action('取消', 'small-action', () => {
            state.draftClearAsk = false;
          });
          action('確認清除', 'small-action danger-action', () => {
            state.draftClearAsk = false;
            try {
              root.localStorage.removeItem(draftKey);
              root.localStorage.removeItem(cardKey);
              state.draftCleared = true;
              state.createStep = 0;
              announce('草稿已清除');
            } catch (error) {
              announce('清除失敗');
            }
          });
        } else {
          if (state.draftCleared) {
            drafts.appendChild(el('p', '', '草稿已清除'));
          }
          action('清除這台裝置的草稿', 'small-action danger-action', () => {
            state.draftClearAsk = true;
            state.draftCleared = false;
          });
        }
        drafts.appendChild(actions);
        panel.appendChild(drafts);
        if (localMemory) {
          panel.appendChild(forgetField());
        }
      }

      content.appendChild(panel);
    }

    page.appendChild(shell);
    page.appendChild(bottomNav('me'));
    app.appendChild(page);
  }

  function renderMe() {
    const page = el('section', 'me-page');
    page.dataset.page = 'me';

    const profileSection = el('section', 'me-section me-section-profile');
    profileSection.dataset.section = 'profile';
    profileSection.appendChild(el('h2', 'me-section-title', '我的資料'));
    const profile = el('header', 'profile');
    const avatar = el('span', 'profile-avatar');
    const called = typeof root.api.callName === 'function' ? root.api.callName() : null;
    const calledName = called && called.name ? called.name : '';
    if (calledName) {
      avatar.classList.add('profile-avatar-named');
      avatar.appendChild(el('span', 'profile-initial', Array.from(calledName)[0]));
    } else {
      avatar.appendChild(icon('user'));
    }
    profile.appendChild(avatar);
    profile.appendChild(el('h1', 'profile-name', calledName || '內測玩家'));
    const intro = el('p', 'profile-intro', '還沒有開始聊天');
    profile.appendChild(intro);
    const gear = iconButton('設定', 'gear', 'icon-button profile-settings');
    gear.addEventListener('click', () => {
      root.location.hash = '#/settings';
    });
    profile.appendChild(gear);
    profileSection.appendChild(profile);
    page.appendChild(profileSection);

    // 聊過的人：只列真的聊過的角色；沒聊過就給一個去探索的入口。
    const met = el('section', 'me-met');
    met.dataset.section = 'chat';
    met.appendChild(el('h2', 'me-met-title', '聊天'));
    const metRow = el('div', 'me-met-row');
    met.appendChild(metRow);
    page.appendChild(met);
    const fillMet = (recent) => {
      const list = (Array.isArray(recent) ? recent : []).map((item) => findCharacter(item.key)).filter(Boolean);
      if (!list.length) {
        const empty = el('div', 'me-met-empty');
        empty.appendChild(el('p', '', '這裡會放妳聊過的每一個人。'));
        const go = el('a', 'small-action', '去認識他們');
        go.href = '#/';
        empty.appendChild(go);
        metRow.replaceWith(empty);
        return;
      }
      intro.textContent = '聊過 ' + list.length + ' 位';
      list.forEach((character) => {
        const card = el('a', 'character-card');
        card.href = '#/chat/' + character.key;
        card.dataset.tone = character.key;
        card.appendChild(portrait(character));
        const copy = el('span', 'card-copy');
        copy.appendChild(el('span', 'card-name', character.name));
        copy.appendChild(el('span', 'card-tags', character.identity.split('・')[0]));
        card.appendChild(copy);
        metRow.appendChild(card);
      });
    };
    let recent = [];
    try {
      recent = typeof root.api.recent === 'function' ? root.api.recent() : [];
    } catch (error) {
      recent = [];
    }
    Promise.resolve(recent).catch(() => []).then((value) => {
      if (state.cast) {
        fillMet(value);
      } else {
        ensureCast().then(() => fillMet(value), () => fillMet([]));
      }
    });

    const support = el('section', 'me-section me-support');
    support.dataset.section = 'support';
    support.appendChild(el('h2', 'me-section-title', '帳務與支援'));
    const supportLinks = el('nav', 'me-links me-support-links');
    const supportLink = (href, text, iconName) => {
      const link = el('a', 'me-link me-support-row');
      link.href = href;
      link.appendChild(icon(iconName));
      link.appendChild(el('span', '', text));
      supportLinks.appendChild(link);
    };
    if (!localMemory) {
      supportLink('#/wallet', '錢包', 'wallet');
    }
    if (localMemory) {
      const report = el('button', 'me-link me-support-row', '意見回報');
      report.type = 'button';
      report.insertBefore(icon('comment'), report.firstChild);
      report.addEventListener('click', () => openFeedback());
      supportLinks.appendChild(report);
    }
    supportLink('#/changelog', '改版紀錄與已知問題', 'clock');
    support.appendChild(supportLinks);
    page.appendChild(support);

    page.appendChild(bottomNav('me'));
    app.appendChild(page);
  }

  function tabList(className, tabs, active, select) {
    const list = el('div', 'memory-tabs ' + className);
    list.setAttribute('role', 'tablist');
    tabs.forEach((tab) => {
      const button = el('button', 'memory-tab', tab[1]);
      button.type = 'button';
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(active === tab[0]));
      button.addEventListener('click', () => {
        select(tab[0]);
        render();
      });
      list.appendChild(button);
    });
    return list;
  }

  // 角色頁與聊天頁共用的立繪舞台。
  function r2Stage(page, character) {
    const backdrop = el('div', 'r2-sheet-bg');
    backdrop.setAttribute('aria-hidden', 'true');
    page.appendChild(backdrop);
    if (!character.custom && character.stage) {
      page.style.setProperty('--stage-chin', String(character.stage.chin));
    }
    const stage = el('div', 'r2-stage');
    stage.appendChild(r2Art(character, false, true));
    page.appendChild(stage);
    return stage;
  }

  function renderCharacter(key) {
    const character = findCharacter(key);
    const page = el('section', 'r2-page r2-profile-page');
    page.dataset.page = 'character';
    page.dataset.tone = key;
    r2Stage(page, character);

    const header = el('header', 'r2-stage-top');
    const back = el('a', 'icon-button');
    back.href = '#/';
    back.setAttribute('aria-label', '返回');
    back.appendChild(icon('back'));
    header.appendChild(back);
    const crumb = el('span', 'r2-crumb', character.name);
    crumb.setAttribute('aria-hidden', 'true');
    header.appendChild(crumb);
    page.appendChild(header);

    const profile = el('div', 'r2-profile');
    const who = el('div', 'r2-who');
    who.appendChild(el('h1', 'r2-title', character.name));
    who.appendChild(el('p', 'r2-ident', character.identity));
    who.appendChild(el('p', 'r2-tagline', character.tagline));
    const tags = el('p', 'r2-tags');
    character.tags.forEach((tag) => tags.appendChild(el('span', '', '#' + tag)));
    who.appendChild(tags);
    profile.appendChild(who);
    const nav = el('nav', 'r2-sections');
    nav.setAttribute('aria-label', '角色區段');
    profile.appendChild(nav);

    const actions = el('div', 'r2-cta');
    const start = el('a', 'primary-button', '開始聊天');
    start.href = '#/chat/' + key;
    actions.appendChild(start);
    const favorite = el('button', 'secondary-button favorite-button');
    favorite.type = 'button';
    favorite.appendChild(icon('heart'));
    const label = el('span');
    favorite.appendChild(label);
    const mark = () => {
      favorite.setAttribute('aria-pressed', String(Boolean(state.favorites[key])));
      label.textContent = state.favorites[key] ? '已收藏' : '收藏';
    };
    favorite.addEventListener('click', () => {
      state.favorites[key] = !state.favorites[key];
      mark();
    });
    mark();
    actions.appendChild(favorite);
    if (localMemory) {
      const share = el('button', 'secondary-button', '分享');
      share.type = 'button';
      share.addEventListener('click', () => shareCharacter(key));
      actions.appendChild(share);
    }
    profile.appendChild(actions);

    const body = el('div', 'r2-body');
    function addSection(id, title, content, heading = true) {
      const section = el('section', 'r2-section');
      section.id = 'character-' + id;
      if (heading) section.appendChild(el('h2', 'r2-subheading', title));
      section.appendChild(content);
      body.appendChild(section);
      const button = el('button', '', title);
      button.type = 'button';
      button.setAttribute('aria-controls', section.id);
      button.addEventListener('click', () => section.scrollIntoView({ block: 'start' }));
      nav.appendChild(button);
      return { section, button };
    }

    const novel = el('div', 'r2-novel');
    appendNovel(novel, character.opening, true);
    if (novel.textContent.trim()) addSection('opening', '開場', novel);

    const affinity = el('a', 'r2-linkrow');
    affinity.href = '#/affinity/' + key;
    const linkText = el('span', '', '查看好感');
    const level = live ? state.affinityData[key] : localMemory ? root.api.love(key) : { level: 1, title: '陌生' };
    if (level) {
      linkText.appendChild(el('small', '', 'Lv.' + level.level + ' ' + level.title));
    }
    affinity.appendChild(linkText);
    affinity.appendChild(icon('next'));
    addSection('affinity', '好感', affinity, false);

    if (!character.custom) {
      const scene = el('div', 'r2-scene');
      const picture = sceneImage(key, '');
      picture.alt = character.name + '的場景';
      scene.appendChild(picture);
      const { section, button } = addSection('scene', '場景', scene);
      picture.addEventListener('error', () => {
        section.remove();
        button.remove();
      });
    }
    profile.appendChild(body);
    page.appendChild(profile);
    page.appendChild(bottomNav('home'));
    app.appendChild(page);
  }

  function renderRanking() {
    const page = el('section', 'r2-page r2-ranking');
    page.dataset.page = 'ranking';
    const kinds = [
      ['heat', '熱度榜', '熱度', 'flame'],
      ['saved', '收藏榜', '收藏', 'heart'],
      ['interaction', '互動榜', '互動', 'comment']
    ];
    const kind = kinds.find((item) => item[0] === state.rankTab) || kinds[0];

    const topbar = el('header', 'r2-top');
    const back = el('a', 'icon-button');
    back.href = '#/me';
    back.setAttribute('aria-label', '返回');
    back.appendChild(icon('back'));
    topbar.appendChild(back);
    topbar.appendChild(el('h1', 'visually-hidden', '榜單'));
    const tabs = el('div', 'r2-tabs');
    tabs.setAttribute('role', 'tablist');
    kinds.forEach((item) => {
      const button = el('button', 'r2-tab', item[1]);
      button.type = 'button';
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(kind === item));
      button.addEventListener('click', () => {
        state.rankTab = item[0];
        render();
      });
      tabs.appendChild(button);
    });
    topbar.appendChild(tabs);
    page.appendChild(topbar);
    page.appendChild(el('p', 'r2-note', '內測期間從 0 起算，同分時依角色順序排列'));

    // 目前沒有任何真實數據，一律寫 0。
    const score = () => {
      const node = el('span', 'r2-score');
      node.appendChild(icon(kind[3]));
      node.appendChild(el('span', 'visually-hidden', kind[2]));
      node.appendChild(el('span', '', '0'));
      return node;
    };
    const cast = state.cast || [];
    const panel = el('div');
    panel.setAttribute('role', 'tabpanel');
    const podium = el('ol', cast.length <= 3 ? 'r2-rank r2-only' : 'r2-rank');
    cast.slice(0, 3).forEach((character, index) => {
      const item = el('li');
      const card = el('a', 'r2-place');
      card.href = '#/character/' + character.key;
      card.dataset.tone = character.key;
      card.appendChild(r2Art(character, false, true));
      const cap = el('div', 'r2-place-cap');
      cap.appendChild(el('span', 'r2-num', String(index + 1)));
      cap.appendChild(el('h2', 'r2-name', character.name));
      cap.appendChild(score());
      card.appendChild(cap);
      item.appendChild(card);
      podium.appendChild(item);
    });
    panel.appendChild(podium);
    const rows = el('ol', 'r2-rows');
    rows.start = 4;
    cast.slice(3).forEach((character, index) => {
      const item = el('li');
      const row = el('a', 'r2-row');
      row.href = '#/character/' + character.key;
      row.dataset.tone = character.key;
      row.appendChild(el('span', 'r2-num', String(index + 4)));
      const thumb = el('span', 'r2-thumb');
      thumb.appendChild(r2Art(character, true, true));
      row.appendChild(thumb);
      const text = el('span', 'r2-txt');
      text.appendChild(el('h2', 'r2-name', character.name));
      text.appendChild(el('p', 'r2-line', character.tagline));
      row.appendChild(text);
      row.appendChild(score());
      item.appendChild(row);
      rows.appendChild(item);
    });
    panel.appendChild(rows);
    page.appendChild(panel);
    page.appendChild(bottomNav('home'));
    app.appendChild(page);
  }

  function renderWallet() {
    const wallet = state.wallet;
    const page = el('section', 'me-page');
    page.dataset.page = 'wallet';
    page.appendChild(lightHeader('錢包', '#/me'));
    page.appendChild(balanceBox(wallet.balance));
    page.appendChild(el('p', 'page-note', '內測期間不開放儲值，也不會收費'));
    page.appendChild(tabList('memory-tabs--two', [
      ['spent', '消耗'],
      ['earned', '獲得']
    ], state.walletTab, (tab) => {
      state.walletTab = tab;
    }));
    const panel = el('div', 'memory-panel');
    panel.setAttribute('role', 'tabpanel');
    wallet[state.walletTab].forEach((record) => {
      const points = (record.points > 0 ? '+' : '') + record.points + ' 點';
      panel.appendChild(infoCard(record.item, record.time + '・' + points));
    });
    if (!wallet[state.walletTab].length) {
      panel.appendChild(el('p', 'empty-text', '目前沒有紀錄'));
    }
    page.appendChild(panel);
    page.appendChild(bottomNav('me'));
    app.appendChild(page);
  }

  function chatOptionsButton(character, pinned) {
    const label = character.name + '的聊天選項';
    const find = () => Array.from(app.querySelectorAll('.chat-options'))
      .find((node) => node.dataset.key === character.key);
    const button = menuButton('icon-button chat-options', '⋯', find, () => {
      openMenu(label, find, [
        {
          text: pinned ? '取消置頂' : '置頂聊天',
          run: () => {
            toggleInList(pinnedKey, character.key, !pinned);
            render();
          }
        },
        {
          text: '從列表移除',
          note: '只會從聊天室列表隱藏，再次聊天就會回來；不會刪除對話。',
          run: () => {
            toggleInList(hiddenKey, character.key, true);
            showToast('已從列表移除，再次聊天就會回來');
            render();
          }
        }
      ]);
    });
    button.setAttribute('aria-label', label);
    button.dataset.key = character.key;
    return button;
  }

  function unreadDot(link, key) {
    if (typeof root.api.unread !== 'function' || !root.api.unread(key)) return false;
    const dot = el('span', 'unread-dot');
    dot.setAttribute('aria-hidden', 'true');
    link.append(dot, el('span', 'visually-hidden', '有新訊息'));
    return true;
  }

  function renderChats() {
    const page = el('section', 'me-page');
    page.dataset.page = 'chats';
    page.appendChild(lightHeader('聊天室', '#/'));
    const list = el('div', 'chat-list');
    const pinned = stringList(readStore(pinnedKey));
    const hidden = stringList(readStore(hiddenKey));
    const isPinned = (character) => pinned.indexOf(character.key) !== -1;
    // 像 LINE：只列已經聊過的角色；還沒建立對話的不出現。
    const fill = (recent) => {
      const order = (Array.isArray(recent) ? recent : []).map((item) => item && item.key);
      const shown = order.map((key) => findCharacter(key)).filter((character) => character && hidden.indexOf(character.key) === -1);
      list.textContent = '';
      shown.filter(isPinned).concat(shown.filter((character) => !isPinned(character))).forEach((character) => {
        const row = el('div', 'chat-row');
        const card = el('a', 'chat-list-card');
        card.href = '#/chat/' + character.key;
        const avatar = el('span', 'avatar');
        avatar.appendChild(r2Art(character, false, true));
        card.appendChild(avatar);
        const copy = el('span');
        const name = el('p', 'chat-list-name', character.name);
        if (isPinned(character)) {
          name.appendChild(el('span', 'pin-label', '置頂'));
        }
        copy.appendChild(name);
        copy.appendChild(el('p', 'chat-list-preview', character.opening.split('\n')[0]));
        card.appendChild(copy);
        card.appendChild(icon('back'));
        if (unreadDot(card, character.key)) card.classList.add('chat-list-card--unread');
        row.appendChild(card);
        row.appendChild(chatOptionsButton(character, isPinned(character)));
        list.appendChild(row);
      });
      if (!shown.length) {
        const empty = el('div', 'me-met-empty chat-list-empty');
        empty.appendChild(el('p', '', '還沒有聊天。和誰說過話，誰才會出現在這裡。'));
        const go = el('a', 'small-action', '去認識他們');
        go.href = '#/';
        empty.appendChild(go);
        list.appendChild(empty);
      }
    };
    let recent = [];
    try {
      recent = typeof root.api.recent === 'function' ? root.api.recent() : [];
    } catch (error) {
      recent = [];
    }
    if (Array.isArray(recent)) {
      fill(recent);
    } else {
      Promise.resolve(recent).catch(() => []).then((value) => {
        if (page.isConnected) fill(value);
      });
    }
    page.appendChild(list);
    page.appendChild(bottomNav('chats'));
    app.appendChild(page);
  }

  applySettings();
  if (settings.lang === 'hans' && root.uiLang) {
    root.uiLang.activate().then(() => {}, () => {
      settings.lang = 'hant';
      saveSettings();
      if (routeInfo().name === 'settings') {
        render();
      }
    });
  }
  if (localMemory) {
    root.api.countVisit();
  }
  root.addEventListener('hashchange', () => {
    closeMenu(false);
    closeDialog(false);
    if (live) {
      forgetCached();
    } else if (localMemory) {
      state.memoryData = {};
      state.memoryPromises = {};
    }
    render();
  });

  if (!root.location.hash) {
    root.location.replace('#/');
    render();
  } else {
    render();
  }
})(typeof window !== 'undefined' ? window : globalThis);
