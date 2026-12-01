(() => {
  const slides = document.querySelector('#deck');
  const architecture = slides.querySelector('[data-architecture]');
  const paths = architecture.querySelectorAll('[data-arch-highlight]');
  const diagram = architecture.querySelector('.arch-lines');
  const architectureSlide = architecture.closest('.slide');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const printView = window.matchMedia('print');

  function syncDiagramMotion() {
    const visible = architectureSlide.classList.contains('active') && !document.hidden;
    if (visible && !reducedMotion.matches && !printView.matches) diagram.unpauseAnimations();
    else diagram.pauseAnimations();
  }

  document.addEventListener('deckpagechange', syncDiagramMotion);
  document.addEventListener('visibilitychange', syncDiagramMotion);
  reducedMotion.addEventListener('change', syncDiagramMotion);
  printView.addEventListener('change', syncDiagramMotion);
  syncDiagramMotion();

  for (const path of paths) {
    path.addEventListener('click', () => {
      const selection = path.dataset.archHighlight;
      const active = architecture.dataset.focus !== selection;
      if (active) architecture.dataset.focus = selection;
      else delete architecture.dataset.focus;
      for (const button of paths) {
        button.setAttribute('aria-pressed', String(active && button === path));
      }
    });
  }

  const copyStatus = slides.querySelector('[data-copy-status]');
  const copyTimers = new WeakMap();
  const translate = (zh, en) => window.DeckI18n.t(zh, en);

  function selectPrompt(prompt) {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(prompt);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  async function copyPrompt(button) {
    const prompt = button.closest('.prompt-card').querySelector('.prompt-text');
    const text = prompt.textContent.trim();
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      selectPrompt(prompt);
      copied = document.execCommand('copy');
      if (copied) window.getSelection().removeAllRanges();
    }

    const label = button.querySelector('span');
    label.dataset.enText = copied ? 'Copied' : 'Text selected';
    label.textContent = copied ? '已复制' : '已选中';
    button.toggleAttribute('data-copied', copied);
    copyStatus.textContent = copied
      ? translate('提示词已复制。', 'Prompt copied.')
      : translate('提示词已选中，请手动复制。', 'Prompt selected. Copy it using your browser.');
    clearTimeout(copyTimers.get(button));
    copyTimers.set(button, setTimeout(() => {
      label.dataset.enText = 'Copy prompt';
      label.textContent = '复制提示词';
      button.removeAttribute('data-copied');
      copyStatus.textContent = '';
    }, 1700));
  }

  for (const button of slides.querySelectorAll('[data-copy-prompt]')) {
    button.addEventListener('click', () => void copyPrompt(button));
  }

  const recording = slides.querySelector('[data-recording-src]');
  const recordingSlide = recording.closest('.slide');
  const placeholder = recording.querySelector('.recording-placeholder');
  const video = recording.querySelector('video');
  const chapters = Array.from(recording.querySelectorAll('[data-recording-chapter]'));
  const cues = Array.from(recording.querySelectorAll('[data-recording-cue]'));
  const timestamps = chapters.map(chapter => {
    const time = chapter.dataset.recordingTime.trim();
    return time === '' ? NaN : Number(time);
  });
  let activeChapter = 0;

  function selectChapter(index) {
    if (index === activeChapter) return;
    activeChapter = index;
    for (const [position, chapter] of chapters.entries()) {
      chapter.setAttribute('aria-pressed', String(position === index));
      cues[position].hidden = position !== index;
    }
  }

  function syncChapters() {
    const current = timestamps.findLastIndex(time => time >= 0 && time <= video.currentTime);
    selectChapter(Math.max(0, current));
  }

  for (const [index, chapter] of chapters.entries()) {
    chapter.addEventListener('click', () => {
      if (video.hidden) {
        selectChapter(index);
        return;
      }
      if (timestamps[index] >= 0 && timestamps[index] < video.duration) {
        video.currentTime = timestamps[index];
        syncChapters();
      }
    });
  }

  function pauseWhenAway() {
    if (!recordingSlide.classList.contains('active') || document.hidden) video.pause();
  }

  if (recording.dataset.recordingSrc) {
    if (recording.dataset.recordingPoster) video.poster = recording.dataset.recordingPoster;

    video.addEventListener('loadedmetadata', () => {
      chapters.forEach((chapter, index) => {
        chapter.disabled = !(timestamps[index] >= 0 && timestamps[index] < video.duration);
      });
      placeholder.hidden = true;
      video.hidden = false;
      syncChapters();
    });

    video.addEventListener('error', () => {
      video.hidden = true;
      placeholder.hidden = false;
      chapters.forEach(chapter => { chapter.disabled = false; });
    });

    // Keep the deck's arrow and space shortcuts out of native video controls.
    video.addEventListener('keydown', event => {
      if ([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
        event.stopPropagation();
      }
    });
    video.addEventListener('timeupdate', syncChapters);
    video.addEventListener('seeked', syncChapters);
    document.addEventListener('deckpagechange', pauseWhenAway);
    document.addEventListener('visibilitychange', pauseWhenAway);
    window.addEventListener('beforeprint', () => video.pause());
    video.src = recording.dataset.recordingSrc;
  }
})();
