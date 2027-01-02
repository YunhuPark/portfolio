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
  // 추가 프로젝트부터는 음악 버튼이 글자를 가리지 않게 비켜 줌
  const more = document.querySelector('.featured-section--more');
  if (more) document.documentElement.classList.toggle('past-show', more.getBoundingClientRect().top < window.innerHeight * .9);

  if (siteHeader && intro) {
    const rect = intro.getBoundingClientRect();
    const visible = window.innerWidth <= 767 ? window.scrollY < 32 : rect.bottom > 0 && rect.top < window.innerHeight;
    siteHeader.classList.toggle('is-visible', visible);
    // 스크롤 줌이 없는 환경에서도 어두운 자기소개 위에서는 헤더 글자를 밝게
    const about = document.querySelector('#introduction');
    if (about && !intro.classList.contains('is-zoom')) {
      const box = about.getBoundingClientRect();
      document.documentElement.classList.toggle('in-screen', box.top < 40 && box.bottom > 40);
    }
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

// 대표 프로젝트 영상: 화면에 나오면 저절로 재생, 벗어나면 멈춤
function initCardVideoPreviews() {
  if (noMotion) return;

  document.querySelectorAll('[data-card-preview]').forEach(media => {
    const video = media.querySelector('video');
    if (!video) return;
    let wanted = false;

    const play = () => {
      if (wanted) return;
      wanted = true;
      if (video.currentTime > 0) video.currentTime = 0;
      video.play().then(() => {
        if (wanted) media.classList.add('is-playing');
      }).catch(() => { wanted = false; }); // 절전 모드 등으로 막히면 그림이 그대로 보임
    };
    const stop = () => {
      wanted = false;
      video.pause();
      media.classList.remove('is-playing');
    };

    // 빔프로젝터에서는 src/projector.js가 장면에 맞춰 알려 줌
    media.addEventListener('preview:play', play);
    media.addEventListener('preview:stop', stop);
    if (media.closest('.is-projecting')) {
      if (media.closest('.is-live') && media.closest('.is-on-screen')) play();
      return;
    }
    new IntersectionObserver(entries => (entries.at(-1).isIntersecting ? play() : stop()), { threshold: .6 }).observe(media);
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

    let suspended = false;
    let lenisRaf = 0;
    const ticker = time => {
      if (!suspended) lenisInstance?.raf(time * 1000);
    };
    const lenisFrame = time => {
      lenisRaf = 0;
      if (!lenisInstance || suspended) return;
      lenisInstance.raf(time);
      lenisRaf = requestAnimationFrame(lenisFrame);
    };
    if (gsap) {
      if (ScrollTrigger) lenisInstance.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(ticker);
      gsap.ticker.lagSmoothing(0);
    } else {
      lenisRaf = requestAnimationFrame(lenisFrame);
    }
    window.addEventListener('pagehide', event => {
      if (!lenisInstance) return;
      suspended = true;
      if (lenisRaf) cancelAnimationFrame(lenisRaf);
      lenisRaf = 0;
      if (event.persisted) {
        lenisInstance.stop();
      } else {
        if (gsap) gsap.ticker.remove(ticker);
        lenisInstance.destroy();
        lenisInstance = null;
      }
    });
    window.addEventListener('pageshow', event => {
      if (!event.persisted || !suspended || !lenisInstance) return;
      lenisInstance.start();
      suspended = false;
      if (!gsap && !lenisRaf) lenisRaf = requestAnimationFrame(lenisFrame);
      requestScrollUIUpdate();
      ScrollTrigger?.refresh();
    });
  }

  // 하트가 완성되면 그 속으로 데려감 (src/heart.js). 도중에 스크롤하면 바로 멈춤
  window.addEventListener('heart:enter', ({ detail: { from, to } }) => {
    if (!lenisInstance) { window.scrollTo({ top: from, behavior: 'instant' }); window.scrollTo({ top: to, behavior: 'smooth' }); return; }
    lenisInstance.scrollTo(from, { immediate: true, force: true });
    lenisInstance.scrollTo(to, { duration: 3.6, easing: t => (t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2) });
  });

  if (!gsap) return;
  const heroItems = [...document.querySelectorAll('[data-hero-reveal]')];
  gsap.from('.intro-word span', { yPercent: 34, autoAlpha: 0, duration: 1, stagger: .07, ease: 'power4.out' });
  if (heroItems.length) {
    gsap.from(heroItems, { y: 22, autoAlpha: 0, duration: .8, stagger: .09, delay: .14, ease: 'power3.out' });
  }

  if (!ScrollTrigger) return;
  const reveals = [...document.querySelectorAll('[data-reveal]')].filter(element => !element.closest('.is-projecting'));
  reveals.forEach(element => {
    gsap.from(element, {
      y: 24,
      opacity: 0, // visibility까지 숨기면 키보드 Tab이 건너뜀
      duration: .72,
      ease: 'power3.out',
      scrollTrigger: { trigger: element, start: 'top 88%', once: true }
    });
  });
  window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });
}

initScrollMotion();
