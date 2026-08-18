// load habits from server for client-side interactions
window.HABITS = [];
fetch('/data/habits').then(r => r.json()).then(data => { window.HABITS = data; }).catch(()=>{});

document.addEventListener('click', async (e) => {
  const el = e.target;
  // clicking a badge toggles that habit's completion for the day
  if (el.classList.contains('badge')) {
    const habitId = el.dataset.habitId;
    const dayCell = el.closest('.day');
    const date = dayCell && dayCell.dataset.date;
    if (!habitId || !date) return;
    try {
      const res = await fetch('/toggle-completion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `habitId=${encodeURIComponent(habitId)}&date=${encodeURIComponent(date)}`
      });
      const json = await res.json();
      if (json.ok) {
        el.classList.toggle('active');
      }
    } catch (err) {
      console.error(err);
    }
  }
});

// Day modal handling
(() => {
  const overlay = document.getElementById('day-modal');
  const closeBtn = document.getElementById('close-day-modal');
  const cancelBtn = document.getElementById('cancel-day-modal');
  const form = document.getElementById('day-form');
  const list = document.getElementById('day-habits-list');
  const modalDate = document.getElementById('modal-date');
  let currentDate = null;

  function openModal(date) {
    currentDate = date;
    modalDate.textContent = 'Edit ' + date;
    // populate list
    list.innerHTML = '';
    const habits = window.HABITS || [];
    habits.forEach(h => {
      const id = h.id;
      const checked = (h.completions || []).indexOf(date) !== -1;
      const row = document.createElement('label');
      row.style.display = 'flex'; row.style.alignItems = 'center'; row.style.gap = '8px';
      row.innerHTML = `<input type="checkbox" name="habit" value="${id}" ${checked? 'checked':''} /> <span style="font-weight:700">${h.name}</span>`;
      list.appendChild(row);
    });
    overlay.classList.remove('hidden');
  }

  function closeModal() { overlay.classList.add('hidden'); }

  document.addEventListener('click', (e) => {
    const day = e.target.closest && e.target.closest('.day');
    if (!day) return;
    // if clicked a badge, ignore (handled above). If clicked day area, open modal
    if (e.target.classList.contains('badge')) return;
    const date = day.dataset.date;
    if (!date) return;
    openModal(date);
  });

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
  if (overlay) overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });

  if (form) form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const checked = Array.from(form.querySelectorAll('input[name="habit"]:checked')).map(i => i.value);
    try {
      const res = await fetch('/set-completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: currentDate, habitIds: checked }) });
      const json = await res.json();
      if (json.ok) {
        // update window.HABITS and UI badges for the day
        window.HABITS = json.habits;
        const dayCell = document.querySelector(`.day[data-date="${currentDate}"]`);
        if (dayCell) {
          const badges = dayCell.querySelector('.badges');
          badges.innerHTML = '';
          window.HABITS.forEach((h, idx) => {
            if ((h.completions||[]).indexOf(currentDate) !== -1) {
              const span = document.createElement('span');
              span.className = 'badge active';
              span.dataset.habitId = h.id;
              span.title = h.name;
              span.textContent = h.name.charAt(0).toUpperCase();
              span.style.background = `hsl(${(idx*57)%360},70%,60%)`;
              badges.appendChild(span);
            }
          });
        }
        closeModal();
      }
    } catch (err) { console.error(err); }
  });
})();
