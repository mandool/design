/**
 * HAKOMILK - Main Application Controller
 * Smooth Scrolling (Lenis), GSAP ScrollTrigger, Custom Cursor, Preloader, Modals
 */

(function () {
  'use strict';

  let lenis = null;

  // Initialize Smooth Scrolling with Lenis
  function initLenis() {
    if (typeof Lenis !== 'undefined') {
      lenis = new Lenis({
        duration: 1.25,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        orientation: 'vertical',
        smoothWheel: true,
        wheelMultiplier: 0.95,
        touchMultiplier: 1.5
      });

      function raf(time) {
        lenis.raf(time);
        requestAnimationFrame(raf);
      }
      requestAnimationFrame(raf);

      // Connect Lenis to GSAP ScrollTrigger if available
      if (window.gsap && window.ScrollTrigger) {
        lenis.on('scroll', ScrollTrigger.update);
        gsap.ticker.add((time) => {
          lenis.raf(time * 1000);
        });
        gsap.ticker.lagSmoothing(0);
      }
    }
  }

  // Preloader Logic
  function initPreloader() {
    const preloader = document.getElementById('preloader');
    const counterEl = document.getElementById('preloader-counter');
    const barFillEl = document.getElementById('preloader-bar-fill');

    let count = 0;
    let target = 100;
    let isModelReady = false;

    window.addEventListener('3d-model-ready', () => {
      isModelReady = true;
    });

    // Safety timeout: dismiss preloader after 2 seconds regardless of any event
    const safetyTimer = setTimeout(() => {
      finishPreloader();
    }, 2200);

    function finishPreloader() {
      if (counterEl) counterEl.textContent = '100';
      if (barFillEl) barFillEl.style.width = '100%';
      if (preloader) preloader.classList.add('loaded');
      document.body.classList.remove('preloader-active');
      initScrollAnimations();
    }

    const interval = setInterval(() => {
      if (count < 92 || isModelReady) {
        count += Math.floor(Math.random() * 5) + 3;
        if (count >= 100) {
          count = 100;
          clearInterval(interval);
          clearTimeout(safetyTimer);
          setTimeout(finishPreloader, 300);
        }

        if (counterEl) counterEl.textContent = count < 10 ? '0' + count : count;
        if (barFillEl) barFillEl.style.width = count + '%';
      }
    }, 25);
  }

  // Custom Cursor
  function initCustomCursor() {
    const cursor = document.getElementById('custom-cursor');
    const dot = cursor ? cursor.querySelector('.cursor-dot') : null;
    const circle = cursor ? cursor.querySelector('.cursor-circle') : null;

    if (!cursor || !dot || !circle) return;

    let mouseX = window.innerWidth / 2;
    let mouseY = window.innerHeight / 2;
    let dotX = mouseX;
    let dotY = mouseY;
    let circleX = mouseX;
    let circleY = mouseY;

    window.addEventListener('mousemove', (e) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    });

    function renderCursor() {
      // Dot follows immediately
      dotX += (mouseX - dotX) * 0.75;
      dotY += (mouseY - dotY) * 0.75;
      dot.style.transform = `translate(${dotX}px, ${dotY}px)`;

      // Circle follows with soft lag
      circleX += (mouseX - circleX) * 0.16;
      circleY += (mouseY - circleY) * 0.16;
      circle.style.transform = `translate(${circleX}px, ${circleY}px)`;

      requestAnimationFrame(renderCursor);
    }
    requestAnimationFrame(renderCursor);

    // Interactive Hover States
    const interactiveElements = document.querySelectorAll(
      'a, button, input, select, .spec-card, .product-card, .editorial-visual-card'
    );
    interactiveElements.forEach((el) => {
      el.addEventListener('mouseenter', () => document.body.classList.add('is-hovering'));
      el.addEventListener('mouseleave', () => document.body.classList.remove('is-hovering'));
    });

    const canvasContainer = document.getElementById('webgl-canvas-container');
    if (canvasContainer) {
      canvasContainer.addEventListener('mouseenter', () => {
        if (canvasContainer.classList.contains('interactive')) {
          document.body.classList.add('is-inspecting');
        }
      });
      canvasContainer.addEventListener('mouseleave', () => {
        document.body.classList.remove('is-inspecting');
      });
    }
  }

  // Header Scroll State
  function initHeader() {
    const header = document.querySelector('.site-header');
    if (!header) return;

    window.addEventListener('scroll', () => {
      if (window.scrollY > 60) {
        header.classList.add('scrolled');
      } else {
        header.classList.remove('scrolled');
      }
    });
  }

  // GSAP Entrance & Scroll Animations
  function initScrollAnimations() {
    if (!window.gsap) return;

    // Hero title entrance
    gsap.from('.hero-headline', {
      opacity: 0,
      y: 60,
      duration: 1.6,
      ease: 'power3.out',
      delay: 0.2
    });

    gsap.from('.hero-sub', {
      opacity: 0,
      y: 30,
      duration: 1.4,
      ease: 'power3.out',
      delay: 0.5
    });

    gsap.from('.hero-cta-group', {
      opacity: 0,
      y: 20,
      duration: 1.2,
      ease: 'power3.out',
      delay: 0.8
    });

    if (window.ScrollTrigger) {
      // Editorial section text reveals
      gsap.utils.toArray('.reveal-on-scroll').forEach((elem) => {
        gsap.from(elem, {
          scrollTrigger: {
            trigger: elem,
            start: 'top 85%',
            toggleActions: 'play none none reverse'
          },
          opacity: 0,
          y: 45,
          duration: 1.2,
          ease: 'power3.out'
        });
      });

      // Spec Cards Stagger
      gsap.from('.spec-card', {
        scrollTrigger: {
          trigger: '#anatomy',
          start: 'top 70%'
        },
        opacity: 0,
        y: 60,
        stagger: 0.2,
        duration: 1.2,
        ease: 'power3.out'
      });

      // Product cards stagger
      gsap.from('.product-card', {
        scrollTrigger: {
          trigger: '#editions',
          start: 'top 75%'
        },
        opacity: 0,
        y: 50,
        stagger: 0.15,
        duration: 1.2,
        ease: 'power3.out'
      });
    }
  }

  // 3D Model Inspect Mode Toggle
  function initInspectMode() {
    const inspectBtn = document.getElementById('btn-inspect-mode');
    const exitInspectBtn = document.getElementById('btn-exit-inspect');
    const inspectBanner = document.getElementById('inspect-banner');

    if (inspectBtn) {
      inspectBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (window.Hako3D) {
          window.Hako3D.toggleInspectMode(true);
          if (inspectBanner) inspectBanner.classList.add('visible');
          if (lenis) lenis.stop();
        }
      });
    }

    if (exitInspectBtn) {
      exitInspectBtn.addEventListener('click', () => {
        if (window.Hako3D) {
          window.Hako3D.toggleInspectMode(false);
          if (inspectBanner) inspectBanner.classList.remove('visible');
          if (lenis) lenis.start();
        }
      });
    }

    // Escape key exit
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && inspectBanner && inspectBanner.classList.contains('visible')) {
        if (window.Hako3D) window.Hako3D.toggleInspectMode(false);
        inspectBanner.classList.remove('visible');
        if (lenis) lenis.start();
      }
    });
  }

  // Reservation / Allocation Form & Modal
  function initReservation() {
    const form = document.getElementById('allocation-form');
    const modal = document.getElementById('reservation-modal');
    const modalClose = document.getElementById('modal-close-btn');
    const serialEl = document.getElementById('modal-serial-code');

    if (form && modal) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();

        // Generate serial HKM-2026-XXXX
        const randCode = Math.floor(1000 + Math.random() * 9000);
        if (serialEl) serialEl.textContent = `HKM-2026-${randCode}`;

        modal.classList.add('active');
        if (lenis) lenis.stop();
      });
    }

    if (modalClose && modal) {
      modalClose.addEventListener('click', () => {
        modal.classList.remove('active');
        if (lenis) lenis.start();
      });

      modal.addEventListener('click', (e) => {
        if (e.target === modal) {
          modal.classList.remove('active');
          if (lenis) lenis.start();
        }
      });
    }

    // Card reserve buttons scroll to allocation section
    document.querySelectorAll('.btn-card-reserve, .btn-reserve-header').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const allocSection = document.getElementById('allocation');
        if (allocSection) {
          if (lenis) {
            lenis.scrollTo(allocSection, { offset: -40, duration: 1.6 });
          } else {
            allocSection.scrollIntoView({ behavior: 'smooth' });
          }
        }
      });
    });
  }

  // Live World Time Clocks (White Desert style)
  function initWorldClocks() {
    function updateTimes() {
      const now = new Date();

      const tokyo = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(now);

      const zurich = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Europe/Zurich',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(now);

      const ny = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(now);

      const tEl = document.getElementById('clock-tokyo');
      const zEl = document.getElementById('clock-zurich');
      const nEl = document.getElementById('clock-ny');

      if (tEl) tEl.textContent = tokyo;
      if (zEl) zEl.textContent = zurich;
      if (nEl) nEl.textContent = ny;
    }

    updateTimes();
    setInterval(updateTimes, 1000);
  }

  // Smooth Anchors
  function initAnchorLinks() {
    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
      anchor.addEventListener('click', function (e) {
        const targetId = this.getAttribute('href');
        if (targetId === '#') return;
        const targetElement = document.querySelector(targetId);
        if (targetElement) {
          e.preventDefault();
          if (lenis) {
            lenis.scrollTo(targetElement, { offset: -60, duration: 1.5 });
          } else {
            targetElement.scrollIntoView({ behavior: 'smooth' });
          }
        }
      });
    });
  }

  // DOM Loaded
  document.addEventListener('DOMContentLoaded', () => {
    initPreloader();
    initLenis();
    initCustomCursor();
    initHeader();
    initInspectMode();
    initReservation();
    initWorldClocks();
    initAnchorLinks();
  });
})();
