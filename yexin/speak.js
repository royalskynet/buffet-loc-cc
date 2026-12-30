(function (root) {
  'use strict';

  function speech() {
    return root.speechSynthesis || null;
  }

  function localVoice() {
    const engine = speech();
    if (!engine || typeof engine.getVoices !== 'function') {
      return null;
    }
    return engine.getVoices().find((voice) => voice.lang === 'zh-TW' && voice.localService === true) || null;
  }

  function dialogueText(source) {
    const text = String(source || '');
    const dialogues = [];
    let start = -1;
    let depth = 0;
    for (let index = 0; index < text.length; index += 1) {
      if (text[index] === '「') {
        if (depth === 0) {
          start = index;
        }
        depth += 1;
      } else if (text[index] === '」' && depth > 0) {
        depth -= 1;
        if (depth === 0) {
          dialogues.push(text.slice(start + 1, index));
        }
      }
    }
    return dialogues.join('');
  }

  function speak(text, onend) {
    const engine = speech();
    const voice = localVoice();
    const dialogue = dialogueText(text);
    if (!engine || !voice || !dialogue || typeof root.SpeechSynthesisUtterance !== 'function') {
      return false;
    }

    const utterance = new root.SpeechSynthesisUtterance(dialogue);
    utterance.voice = voice;
    utterance.lang = 'zh-TW';
    let finished = false;
    const finish = () => {
      if (!finished) {
        finished = true;
        if (typeof onend === 'function') {
          onend();
        }
      }
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    try {
      engine.cancel();
      engine.speak(utterance);
    } catch (error) {
      finish();
      return false;
    }
    return true;
  }

  root.yexinSpeak = {
    hasVoice: () => Boolean(localVoice()),
    speak: speak,
    stop: () => {
      const engine = speech();
      if (engine) {
        engine.cancel();
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
