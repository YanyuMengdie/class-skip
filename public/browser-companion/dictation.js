function append(left, right) {
  const separator = /[a-z0-9.,!?;:]$/i.test(left) && /^[a-z0-9]/i.test(right) ? ' ' : '';
  return left + separator + right;
}

export function createDictation({ input, button, inStudy, notice, onActive }) {
  let active = null;
  function start() {
    if (active) return;
    const id = crypto.randomUUID();
    let committed = input.value, partial = '', recognition, timeout, finishing = false;
    const transcriptEvent = 'cat-transcript-' + id;
    const stopEvent = 'cat-dictate-stop-' + id;
    const render = () => { input.value = append(committed, partial); input.scrollTop = input.scrollHeight; };
    function end() {
      if (active !== session) return;
      active = null;
      clearTimeout(timeout);
      window.removeEventListener(transcriptEvent, receive);
      if (recognition) {
        recognition.onend = recognition.onerror = recognition.onresult = null;
        try { recognition.abort(); } catch {}
      }
      input.readOnly = false;
      button.textContent = '语音输入';
      button.disabled = false;
      onActive(false);
    }
    function native() {
      const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Speech) { notice('语音服务暂不可用，已保留输入框里的文字。'); end(); return; }
      const rec = new Speech();
      recognition = rec;
      rec.lang = 'zh-CN';
      rec.continuous = true;
      rec.interimResults = true;
      button.textContent = '停止输入';
      rec.onresult = e => {
        // A result list contains the whole current recognition cycle, including revisions.
        partial = Array.from(e.results).reduce((text, result) => append(text, result[0].transcript), '');
        render();
      };
      rec.onerror = e => {
        if (e.error === 'no-speech' || (finishing && e.error === 'aborted')) return;
        notice(e.error === 'not-allowed' ? '请允许小猫使用麦克风后再试。' : '浏览器语音输入中断，已保留文字。');
        end();
      };
      rec.onend = () => {
        if (finishing) { end(); return; }
        committed = input.value;
        partial = '';
        timeout = setTimeout(() => {
          try { rec.start(); } catch { notice('麦克风暂不可用，已保留文字。'); end(); }
        }, 200);
      };
      try { rec.start(); } catch { notice('麦克风暂不可用。'); end(); }
    }
    function receive(event) {
      const { kind, text } = event.detail;
      if (kind === 'unavailable' && !finishing) {
        window.removeEventListener(transcriptEvent, receive);
        committed = input.value;
        partial = '';
        notice('ElevenLabs 连接中断，正在尝试浏览器听写。');
        native();
      } else if (kind === 'end' || kind === 'unavailable') end();
      else if (kind === 'break') { committed = input.value; partial = ''; }
      else if (kind === 'partial') { partial = text; render(); }
      else if (kind === 'committed' && text) { committed = append(committed, text); partial = ''; render(); }
      else if (kind === 'listening' && !finishing) button.textContent = '停止输入';
    }
    const session = {
      stop(flush) {
        if (!flush) {
          window.dispatchEvent(new CustomEvent(stopEvent));
          end();
          return;
        }
        if (finishing) return;
        finishing = true;
        clearTimeout(timeout);
        button.disabled = true;
        button.textContent = '正在收尾…';
        if (recognition) {
          timeout = setTimeout(end, 1500);
          try { recognition.stop(); } catch { end(); }
        } else window.dispatchEvent(new CustomEvent(stopEvent, { detail: 'finish' }));
      },
    };
    active = session;
    input.readOnly = true;
    onActive(true);
    button.textContent = '停止输入';
    if (inStudy) {
      window.addEventListener(transcriptEvent, receive);
      if (!window.dispatchEvent(new CustomEvent('cat-dictate', { cancelable: true, detail: { id } }))) return;
      window.removeEventListener(transcriptEvent, receive);
    }
    native();
  }
  return { toggle: () => active ? active.stop(true) : start(), cancel: () => active?.stop(false) };
}
