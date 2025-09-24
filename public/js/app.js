(() => {
  const API = (window.NEXT_PUBLIC_API_BASE || 'http://localhost:4000') + '/api';

  function el(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  async function getJSON(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('Request failed');
    return res.json();
  }

  async function fetchCompounds() {
    const data = await getJSON(`${API}/compounds`);
    return data.items || [];
  }

  async function fetchCompound(id) {
    const data = await getJSON(`${API}/compound/${id}`);
    return data;
  }

  async function addToCart(payload) {
    const res = await fetch(`${API}/cart/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.json();
  }

  async function getCartCount() {
    try {
      const res = await fetch(`${API}/cart`, { cache: 'no-store' });
      const data = await res.json();
      return (data.items || []).reduce((n, it)=> n + Number(it.quantity||0), 0);
    } catch { return 0; }
  }

  async function updateCartCount(selector) {
    const elc = document.querySelector(selector);
    if (!elc) return;
    elc.textContent = String(await getCartCount());
  }

  function showToast(message, variant = 'success') {
    let area = document.getElementById('pharmoryToasts');
    if (!area) {
      area = document.createElement('div');
      area.id = 'pharmoryToasts';
      area.className = 'toast-container position-fixed top-0 end-0 p-3';
      document.body.append(area);
    }
    const bg = variant === 'success' ? 'bg-success text-white' : (variant === 'error' ? 'bg-danger text-white' : 'bg-dark text-white');
    const toastEl = el(`
      <div class="toast ${bg}" role="alert" aria-live="assertive" aria-atomic="true">
        <div class="d-flex">
          <div class="toast-body">${message}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
        </div>
      </div>
    `);
    area.append(toastEl);
    const t = window.bootstrap ? new window.bootstrap.Toast(toastEl, { delay: 2000 }) : null;
    if (t) t.show();
    setTimeout(()=> toastEl.remove(), 2500);
  }

  function renderCards(container, items) {
    const host = document.querySelector(container);
    host.innerHTML = '';
    items.forEach((c) => {
      const catBadges = ``;
      host.append(
        el(`
          <div class="col">
            <div class="p-3 border border-secondary rounded-3 bg-black-50 h-100 d-flex flex-column">
              <a href="/compound.html#${c.id}" class="text-decoration-none">
                <div class="ratio ratio-4x3 rounded-2 mb-2" style="background:${c.image_url ? `url(${c.image_url}) center/cover` : '#111'}"></div>
              </a>
              <div class="d-flex justify-content-between align-items-start gap-2">
                <div class="min-w-0">
                  <a href="/compound.html#${c.id}" class="text-decoration-none"><div class="fw-semibold text-light clamp-2" title="${c.name}">${c.name}</div></a>
                  <div class="small text-secondary">${c.molecular_formula || ''}</div>
                  <div class="small mt-1">${catBadges}</div>
                </div>
                ${c.prices?.[0] ? `<div class="small fw-semibold text-light">$${c.prices[0].priceUsd}</div>` : ''}
              </div>
              <div class="mt-2 d-flex gap-2">
                <button type="button" data-id="${c.id}" class="btn btn-primary add-to-cart">Add to cart</button>
                <a href="/compound.html#${c.id}" class="btn btn-outline-light">Details</a>
              </div>
            </div>
          </div>
        `)
      );
    });
    host.querySelectorAll('.add-to-cart').forEach((btn)=>{
      btn.addEventListener('click', async ()=>{
        const id = btn.getAttribute('data-id');
        try {
          const comp = await fetchCompound(id);
          const pack = comp.prices?.[0];
          if (!pack) return alert('No packs available');
          await addToCart({ compoundId: comp.id, packGrams: pack.packGrams, quantity: 1 });
          showToast('Added to cart');
          updateCartCount('#cartCountIndex');
          updateCartCount('#cartCountCatalog');
        } catch(e) { alert('Failed to add'); }
      });
    });
  }

  async function renderFeatured(container) {
    const items = (await fetchCompounds()).slice(0, 6);
    renderCards(container, items);
  }

  async function renderCatalog(container) {
    const all = await fetchCompounds();
    const qInput = document.getElementById('q');
    const sortSel = document.getElementById('sort');
    const perSel = document.getElementById('perPage');
    const pager = document.getElementById('pager');
    const massMin = document.getElementById('massMin');
    const massMax = document.getElementById('massMax');
    const clearBtn = document.getElementById('clearFilters');
    const tagChecks = [];
    let state = { q: '', sort: 'relevance', per: 12, page: 1 };

    function applyFilters() {
      let items = all.slice();
      const q = state.q.trim().toLowerCase();
      if (q) {
        items = items.filter(c => {
          const name = (c.name || '').toLowerCase();
          const formula = (c.molecular_formula || '').toLowerCase();
          const cidMatch = String(c.cid).includes(q);
          const syns = Array.isArray(c.synonyms) ? c.synonyms.join(' ').toLowerCase() : '';
          return name.includes(q) || formula.includes(q) || cidMatch || syns.includes(q);
        });
      }
      const min = parseFloat(massMin?.value || '');
      const max = parseFloat(massMax?.value || '');
      items = items.filter(c => {
        const mw = Number(c.molecular_weight);
        const geMin = isNaN(min) ? true : (mw >= min);
        const leMax = isNaN(max) ? true : (mw <= max);
        return geMin && leMax;
      });
      // tags removed per Day 5 requirements
      switch (state.sort) {
        case 'price-asc':
          items.sort((a,b)=> (a.prices?.[0]?.priceUsd||999999) - (b.prices?.[0]?.priceUsd||999999)); break;
        case 'price-desc':
          items.sort((a,b)=> (b.prices?.[0]?.priceUsd||0) - (a.prices?.[0]?.priceUsd||0)); break;
        case 'name-asc':
          items.sort((a,b)=> (a.name||'').localeCompare(b.name||'')); break;
        case 'name-desc':
          items.sort((a,b)=> (b.name||'').localeCompare(a.name||'')); break;
        default: break;
      }
      return items;
    }

    function renderPage() {
      const items = applyFilters();
      const per = state.per;
      const totalPages = Math.max(1, Math.ceil(items.length / per));
      if (state.page > totalPages) state.page = totalPages;
      const start = (state.page - 1) * per;
      const slice = items.slice(start, start + per);
      renderCards(container, slice);
      pager.innerHTML = '';
      for (let p = 1; p <= totalPages; p++) {
        const li = el(`<li class="page-item ${p===state.page?'active':''}"><a class="page-link" href="#">${p}</a></li>`);
        li.addEventListener('click', (e)=>{ e.preventDefault(); state.page = p; renderPage(); });
        pager.append(li);
      }
    }

    qInput?.addEventListener('input', ()=>{ state.q = qInput.value; state.page = 1; renderPage(); });
    sortSel?.addEventListener('change', ()=>{ state.sort = sortSel.value; state.page = 1; renderPage(); });
    perSel?.addEventListener('change', ()=>{ state.per = Number(perSel.value)||12; state.page = 1; renderPage(); });
    massMin?.addEventListener('input', ()=>{ state.page=1; renderPage(); });
    massMax?.addEventListener('input', ()=>{ state.page=1; renderPage(); });
    // no tag listeners
    clearBtn?.addEventListener('click', ()=>{
      if (massMin) massMin.value='';
      if (massMax) massMax.value='';
      state.q=''; if(qInput) qInput.value='';
      state.sort='relevance'; if (sortSel) sortSel.value='relevance';
      state.page=1; renderPage();
    });

    renderPage();
  }

  async function renderCompound() {
    const url = new URL(location.href);
    const paramId = url.searchParams.get('id');
    const id = paramId || location.hash.replace('#', '') || location.pathname.split('/').pop();
    if (!id) return;
    const c = await fetchCompound(id);
    document.getElementById('crumb').textContent = c.name;
    document.getElementById('name').textContent = c.name;
    document.getElementById('meta').textContent = `Formula: ${c.molecular_formula || '—'} · Mol. weight: ${c.molecular_weight || '—'}`;
    const image = document.getElementById('image');
    image.style.background = c.image_url ? `url(${c.image_url}) center/cover` : '#111';
    const packs = document.getElementById('packs');
    packs.innerHTML = '';
    let selectedPack = (c.prices || [])[0] || null;
    (c.prices || []).forEach(p => {
      const active = selectedPack && String(selectedPack.packGrams)===String(p.packGrams);
      const btn = el(`<button type="button" class="btn btn-sm ${active?'btn-light text-dark':'btn-outline-light'}">${p.packGrams}g — $${p.priceUsd}</button>`);
      btn.addEventListener('click', () => {
        selectedPack = p;
        packs.querySelectorAll('button').forEach(b=>b.className='btn btn-sm btn-outline-light');
        btn.className = 'btn btn-sm btn-light text-dark';
      });
      packs.append(btn);
    });
    const addMain = document.getElementById('addMain');
    if (addMain) addMain.onclick = async () => {
      if (!selectedPack) return showToast('Select a pack', 'error');
      await addToCart({ compoundId: c.id, packGrams: selectedPack.packGrams, quantity: 1 });
      showToast('Added to cart');
      updateCartCount('#cartCountIndex');
      updateCartCount('#cartCountCatalog');
    };
    const desc = document.getElementById('desc');
    desc.textContent = c.description || 'No additional description available.';
    try {
      const all = await fetchCompounds();
      const base = Number(c.molecular_weight)||0;
      const sim = all
        .filter(x => x.id !== c.id)
        .map(x => ({ x, d: Math.abs((Number(x.molecular_weight)||0) - base) }))
        .sort((a,b)=>a.d-b.d)
        .slice(0,3)
        .map(s=>s.x);
      renderCards('#similar', sim);
    } catch {}
  }

  window.pharmory = { renderFeatured, renderCatalog, renderCompound };
  window.pharmory.updateCartCount = updateCartCount;
})();


