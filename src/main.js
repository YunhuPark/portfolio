const siteHeader = document.querySelector('#siteHeader');
const intro = document.querySelector('#hero');
const progressBar = document.querySelector('#progressBar');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const forceReducedMotion = new URLSearchParams(location.search).get('reducedMotion') === '1';
const noMotion = reducedMotion.matches || forceReducedMotion;
let lenisInstance = null;
let updatePending = false;

function updateScrollUI() {
  updatePending = false;
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll));
  if (progressBar) progressBar.style.transform = `scaleX(${progress})`;

  if (siteHeader && intro) {
    const rect = intro.getBoundingClientRect();
    const visible = window.innerWidth <= 767 ? window.scrollY < 32 : rect.bottom > 0 && rect.top < window.innerHeight;
    siteHeader.classList.toggle('is-visible', visible);
  }
}

function requestScrollUIUpdate() {
  if (updatePending) return;
  updatePending = true;
  requestAnimationFrame(updateScrollUI);
}

window.addEventListener('scroll', requestScrollUIUpdate, { passive: true });
window.addEventListener('resize', requestScrollUIUpdate, { passive: true });
window.addEventListener('load', requestScrollUIUpdate, { once: true });
requestScrollUIUpdate();
initCardVideoPreviews();

function initCardVideoPreviews() {
  if (noMotion) return;

  document.querySelectorAll('[data-card-preview]').forEach(media => {
    const video = media.querySelector('video');
    const card = media.closest('.featured-card');
    if (!video || !card) return;

    let pointerOver = false;
    let focusWithin = false;
    let shouldPlay = false;

    const playPreview = () => {
      shouldPlay = true;
      const playback = video.play();
      if (playback && typeof playback.then === 'function') {
        playback.then(() => {
          if (shouldPlay) media.classList.add('is-playing');
        }).catch(() => {
          if (shouldPlay) media.classList.remove('is-playing');
        });
      } else {
        media.classList.add('is-playing');
      }
    };

    const stopPreview = () => {
      shouldPlay = false;
      video.pause();
      media.classList.remove('is-playing');
      try { video.currentTime = 0; } catch (error) { /* metadata may not be ready yet */ }
    };

    media.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      pointerOver = true;
      playPreview();
    });
    media.addEventListener('pointerleave', () => {
      pointerOver = false;
      if (!focusWithin) stopPreview();
    });
    card.addEventListener('focusin', () => {
      focusWithin = true;
      playPreview();
    });
    card.addEventListener('focusout', event => {
      if (card.contains(event.relatedTarget)) return;
      focusWithin = false;
      if (!pointerOver) stopPreview();
    });

    const previewEnd = Number(video.dataset.previewEnd);
    video.addEventListener('timeupdate', () => {
      if (shouldPlay && previewEnd > 0 && video.currentTime >= previewEnd) video.currentTime = 0;
    });
  });
}

function initScrollMotion() {
  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  const Lenis = window.Lenis;
  if (noMotion) return;

  if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  if (Lenis) {
    lenisInstance = new Lenis({
      autoRaf: false,
      smoothWheel: true,
      lerp: 0.085,
      anchors: true,
      respectReducedMotion: true
    });
    lenisInstance.on('scroll', requestScrollUIUpdate);

    if (gsap) {
      if (ScrollTrigger) lenisInstance.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(time => lenisInstance?.raf(time * 1000));
      gsap.ticker.lagSmoothing(0);
    } else {
      const lenisFrame = time => {
        lenisInstance?.raf(time);
        if (lenisInstance) requestAnimationFrame(lenisFrame);
      };
      requestAnimationFrame(lenisFrame);
    }
    window.addEventListener('pagehide', () => lenisInstance?.destroy(), { once: true });
  }

  if (!gsap) return;
  const heroItems = [...document.querySelectorAll('[data-hero-reveal]')];
  if (heroItems.length) {
    gsap.from(heroItems, { y: 22, autoAlpha: 0, duration: .8, stagger: .09, delay: .14, ease: 'power3.out' });
  }

  if (!ScrollTrigger) return;
  const reveals = [...document.querySelectorAll('[data-reveal]')];
  reveals.forEach(element => {
    gsap.from(element, {
      y: 24,
      autoAlpha: 0,
      duration: .72,
      ease: 'power3.out',
      scrollTrigger: { trigger: element, start: 'top 88%', once: true }
    });
  });
  window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });
}

initScrollMotion();
