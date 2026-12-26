import { esc } from './app.js?v=7';

const track = document.getElementById('gallery-track');
if (track && track.dataset.galleryReady !== '1') {
    track.dataset.galleryReady = '1';
    initGallery();
}

function initGallery() {
    const cards = Array.from(track.querySelectorAll('.shot-card'));
    const dotsRoot = document.getElementById('gallery-dots');
    const prev = document.getElementById('gallery-prev');
    const next = document.getElementById('gallery-next');
    if (!cards.length) return;

    let active = 0;
    let dragging = false;
    let dragMoved = false;
    let dragStartX = 0;
    let dragStartLeft = 0;
    let autoTimer = null;
    let resumeTimer = null;
    let scrollRaf = 0;

    dotsRoot.innerHTML = cards.map((card, i) => {
        const title = card.querySelector('.shot-title')?.textContent || `Screenshot ${i + 1}`;
        return `<button type="button" class="gallery-dot" data-index="${i}" aria-label="Show ${esc(title)}"></button>`;
    }).join('');
    const dots = Array.from(dotsRoot.querySelectorAll('.gallery-dot'));

    function setActive(index, scroll = false) {
        active = (index + cards.length) % cards.length;
        cards.forEach((card, i) => {
            card.classList.toggle('is-active', i === active);
            if (i !== active) {
                card.style.setProperty('--tilt-x', '0deg');
                card.style.setProperty('--tilt-y', '0deg');
            }
        });
        dots.forEach((dot, i) => {
            dot.classList.toggle('active', i === active);
            dot.setAttribute('aria-current', i === active ? 'true' : 'false');
        });
        if (scroll) scrollToCard(active);
    }

    function scrollToCard(index) {
        const card = cards[index];
        if (!card) return;
        const left = card.offsetLeft - (track.clientWidth - card.clientWidth) / 2;
        track.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
    }

    function updateActiveFromScroll() {
        const center = track.scrollLeft + track.clientWidth / 2;
        let best = 0;
        let bestDistance = Infinity;
        cards.forEach((card, i) => {
            const cardCenter = card.offsetLeft + card.clientWidth / 2;
            const distance = Math.abs(cardCenter - center);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = i;
            }
        });
        if (best !== active) {
            cards.forEach((card, i) => card.classList.toggle('is-active', i === best));
            dots.forEach((dot, i) => {
                dot.classList.toggle('active', i === best);
                dot.setAttribute('aria-current', i === best ? 'true' : 'false');
            });
            active = best;
        }
    }

    track.addEventListener('scroll', () => {
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(() => {
            scrollRaf = 0;
            updateActiveFromScroll();
        });
    }, { passive: true });

    // hover tilt: subtle 3D bend following the cursor
    cards.forEach(card => {
        card.addEventListener('pointermove', event => {
            if (event.pointerType === 'touch' || dragging) return;
            const rect = card.getBoundingClientRect();
            const x = (event.clientX - rect.left) / rect.width;
            const y = (event.clientY - rect.top) / rect.height;
            const nx = (x - 0.5) * 2;
            const ny = (y - 0.5) * 2;
            card.style.setProperty('--tilt-y', `${(nx * 5.5).toFixed(2)}deg`);
            card.style.setProperty('--tilt-x', `${(-ny * 4.5).toFixed(2)}deg`);
        });
        card.addEventListener('pointerleave', () => {
            card.style.setProperty('--tilt-x', '0deg');
            card.style.setProperty('--tilt-y', '0deg');
        });
        card.addEventListener('click', event => {
            if (dragMoved) {
                event.preventDefault();
                return;
            }
            const index = cards.indexOf(card);
            if (index !== active) {
                setActive(index, true);
                return;
            }
            openLightbox(index);
        });
    });

    // pointer drag-scroll (mouse)
    track.addEventListener('pointerdown', event => {
        if (event.pointerType === 'touch' || event.button !== 0) return;
        dragging = true;
        dragMoved = false;
        dragStartX = event.clientX;
        dragStartLeft = track.scrollLeft;
        track.classList.add('dragging');
        track.setPointerCapture(event.pointerId);
        pauseAuto();
    });
    track.addEventListener('pointermove', event => {
        if (!dragging) return;
        const dx = event.clientX - dragStartX;
        if (Math.abs(dx) > 5) dragMoved = true;
        track.scrollLeft = dragStartLeft - dx;
    });
    function endDrag(event) {
        if (!dragging) return;
        dragging = false;
        track.classList.remove('dragging');
        if (track.hasPointerCapture?.(event.pointerId)) track.releasePointerCapture(event.pointerId);
        updateActiveFromScroll();
        scrollToCard(active);
        setTimeout(() => { dragMoved = false; }, 60);
        scheduleAuto();
    }
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);

    prev.addEventListener('click', () => { setActive(active - 1, true); pauseAuto(true); });
    next.addEventListener('click', () => { setActive(active + 1, true); pauseAuto(true); });
    dots.forEach((dot, i) => dot.addEventListener('click', () => { setActive(i, true); pauseAuto(true); }));

    track.addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft') {
            event.preventDefault();
            setActive(active - 1, true);
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            setActive(active + 1, true);
        }
    });

    // autoplay, paused while the user interacts or hovers
    function startAuto() {
        stopAuto();
        autoTimer = setInterval(() => {
            if (document.hidden) return;
            setActive(active + 1, true);
        }, 6500);
    }
    function stopAuto() {
        if (autoTimer) clearInterval(autoTimer);
        autoTimer = null;
    }
    function pauseAuto(resumeLater = false) {
        stopAuto();
        if (resumeTimer) clearTimeout(resumeTimer);
        if (resumeLater) resumeTimer = setTimeout(() => startAuto(), 9000);
    }
    function scheduleAuto() {
        pauseAuto(true);
    }
    track.addEventListener('pointerenter', () => stopAuto());
    track.addEventListener('pointerleave', () => { if (!dragging) startAuto(); });
    track.addEventListener('focusin', () => stopAuto());
    track.addEventListener('focusout', () => startAuto());

    // Lightbox
    let modal = null;
    let modalImg = null;
    let modalCaption = null;
    let modalIndex = 0;
    function ensureModal() {
        if (modal) return;
        modal = document.createElement('div');
        modal.className = 'gallery-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.innerHTML = `
            <button type="button" class="gallery-modal-close" aria-label="Close">×</button>
            <button type="button" class="gallery-modal-arrow prev" aria-label="Previous">‹</button>
            <figure class="gallery-modal-figure">
                <img alt="">
                <figcaption class="gallery-modal-caption"></figcaption>
            </figure>
            <button type="button" class="gallery-modal-arrow next" aria-label="Next">›</button>
        `;
        document.body.appendChild(modal);
        modalImg = modal.querySelector('img');
        modalCaption = modal.querySelector('.gallery-modal-caption');
        modal.querySelector('.gallery-modal-close').addEventListener('click', closeLightbox);
        modal.querySelector('.prev').addEventListener('click', e => { e.stopPropagation(); stepModal(-1); });
        modal.querySelector('.next').addEventListener('click', e => { e.stopPropagation(); stepModal(1); });
        modal.addEventListener('click', event => {
            if (event.target === modal) closeLightbox();
        });
        document.addEventListener('keydown', event => {
            if (!modal.classList.contains('open')) return;
            if (event.key === 'Escape') closeLightbox();
            if (event.key === 'ArrowLeft') stepModal(-1);
            if (event.key === 'ArrowRight') stepModal(1);
        });
    }
    function showModal(index) {
        ensureModal();
        modalIndex = (index + cards.length) % cards.length;
        const card = cards[modalIndex];
        const img = card.querySelector('img');
        modalImg.src = img.src;
        modalImg.alt = img.alt;
        modalCaption.textContent = `${card.querySelector('.shot-num')?.textContent || ''} — ${card.querySelector('.shot-title')?.textContent || ''} · ${card.querySelector('.shot-sub')?.textContent || ''}`;
        modal.classList.add('open');
        document.body.classList.add('modal-open');
    }
    function stepModal(delta) {
        showModal(modalIndex + delta);
        setActive(modalIndex, true);
    }
    function openLightbox(index) {
        showModal(index);
        pauseAuto();
    }
    function closeLightbox() {
        if (!modal) return;
        modal.classList.remove('open');
        document.body.classList.remove('modal-open');
        scheduleAuto();
    }

    setActive(0);
    requestAnimationFrame(() => scrollToCard(0));
    startAuto();
}
