const EVENT_ID = 1;

const state = {
  event: null,
  selectedBookingId: null,
  pollTimer: null,
};

const els = {
  healthPill: document.getElementById('health-pill'),
  healthText: document.getElementById('health-text'),
  refreshBtn: document.getElementById('refresh-btn'),
  eventIdBadge: document.getElementById('event-id-badge'),
  eventDate: document.getElementById('event-date'),
  eventTitle: document.getElementById('event-title'),
  seatsRemaining: document.getElementById('seats-remaining'),
  seatsCapacity: document.getElementById('seats-capacity'),
  seatProgressBar: document.getElementById('seat-progress-bar'),
  seatGrid: document.getElementById('seat-grid'),

  bookForm: document.getElementById('book-form'),
  nameInput: document.getElementById('name-input'),
  emailInput: document.getElementById('email-input'),
  bookSubmitBtn: document.getElementById('book-submit-btn'),
  bookFeedback: document.getElementById('book-feedback'),

  lookupForm: document.getElementById('lookup-form'),
  lookupIdInput: document.getElementById('lookup-id-input'),
  lookupFeedback: document.getElementById('lookup-feedback'),

  burstBtn: document.getElementById('burst-btn'),
  burstResult: document.getElementById('burst-result'),

  pollingIndicator: document.getElementById('polling-indicator'),
  ticketEmpty: document.getElementById('ticket-empty'),
  ticketDetails: document.getElementById('ticket-details'),
  ticketBookingId: document.getElementById('ticket-booking-id'),
  ticketStatusBadge: document.getElementById('ticket-status-badge'),
  removeBookingBtn: document.getElementById('remove-booking-btn'),
  ticketName: document.getElementById('ticket-name'),
  ticketEmail: document.getElementById('ticket-email'),
  ticketCodeValue: document.getElementById('ticket-code-value'),
  copyCodeBtn: document.getElementById('copy-code-btn'),

  rosterCount: document.getElementById('roster-count'),
  rosterEmpty: document.getElementById('roster-empty'),
  rosterList: document.getElementById('roster-list'),
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showFeedback(el, type, message) {
  el.className = `feedback ${type}`;
  el.textContent = message;
  el.classList.remove('hidden');
}

function hideFeedback(el) {
  el.classList.add('hidden');
}

async function checkHealth() {
  const started = performance.now();
  try {
    const res = await fetch('/health');
    const ms = Math.round(performance.now() - started);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    els.healthPill.className = 'health-pill ok';
    els.healthText.textContent = `API Healthy • ${ms} ms`;
  } catch {
    els.healthPill.className = 'health-pill down';
    els.healthText.textContent = 'API Unreachable';
  }
}

async function loadEvent() {
  try {
    const res = await fetch(`/events/${EVENT_ID}`);
    if (!res.ok) throw new Error('Failed to load event');
    const event = await res.json();
    state.event = event;
    renderEvent(event);
  } catch (err) {
    els.eventTitle.textContent = 'Could not load event';
    els.eventDate.textContent = err.message;
  }
}

function renderEvent(event) {
  els.eventIdBadge.textContent = `Event #${event.id}`;
  els.eventTitle.textContent = event.title;
  els.eventDate.textContent = new Date(event.startsAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  els.seatsRemaining.textContent = String(event.remaining);
  els.seatsCapacity.textContent = String(event.capacity);

  const occupancyPct =
    event.capacity > 0 ? Math.min(100, (event.taken / event.capacity) * 100) : 0;
  els.seatProgressBar.style.width = `${occupancyPct}%`;

  // Render individual seat tiles
  const bookings = event.bookings || [];
  const tiles = [];
  for (let i = 0; i < event.capacity; i++) {
    const booking = bookings[i];
    if (!booking) {
      tiles.push(`
        <div class="seat-tile open">
          <span class="seat-num">Seat ${i + 1}</span>
          <span class="seat-holder">Available</span>
          <span class="seat-state">Open</span>
        </div>
      `);
    } else {
      const statusClass = booking.status === 'confirmed' ? 'confirmed' : 'pending';
      const label =
        booking.status === 'confirmed'
          ? booking.ticketCode || 'Confirmed'
          : 'Generating…';
      tiles.push(`
        <div class="seat-tile ${statusClass} clickable" data-booking-id="${booking.id}">
          <span class="seat-num">Seat ${i + 1} • #${booking.id}</span>
          <span class="seat-holder">${escapeHtml(booking.name)}</span>
          <span class="seat-state">${escapeHtml(label)}</span>
        </div>
      `);
    }
  }
  els.seatGrid.innerHTML = tiles.join('');

  els.seatGrid.querySelectorAll('[data-booking-id]').forEach((tile) => {
    tile.addEventListener('click', () => {
      const id = Number(tile.getAttribute('data-booking-id'));
      selectBooking(id);
    });
  });

  // Render roster list
  els.rosterCount.textContent = String(bookings.length);
  if (bookings.length === 0) {
    els.rosterEmpty.classList.remove('hidden');
    els.rosterList.innerHTML = '';
  } else {
    els.rosterEmpty.classList.add('hidden');
    els.rosterList.innerHTML = bookings
      .map((b) => {
        const isActive = state.selectedBookingId === b.id ? 'active' : '';
        const statusCls =
          b.status === 'confirmed' ? 'status-confirmed' : 'status-pending';
        return `
          <li class="roster-item ${isActive}" data-booking-id="${b.id}">
            <div class="roster-main">
              <div class="roster-name">#${b.id} ${escapeHtml(b.name)}</div>
              <div class="roster-email">${escapeHtml(b.email)}</div>
            </div>
            <div class="roster-right">
              <div class="roster-actions">
                <span class="status-badge ${statusCls}">${escapeHtml(b.status)}</span>
                <button
                  class="btn btn-danger-ghost btn-sm roster-remove-btn"
                  type="button"
                  data-remove-id="${b.id}"
                  title="Remove booking #${b.id}"
                >
                  Remove
                </button>
              </div>
              <span class="roster-code">${escapeHtml(b.ticketCode || 'queued')}</span>
            </div>
          </li>
        `;
      })
      .join('');

    els.rosterList.querySelectorAll('[data-booking-id]').forEach((item) => {
      item.addEventListener('click', () => {
        const id = Number(item.getAttribute('data-booking-id'));
        selectBooking(id);
      });
    });

    els.rosterList.querySelectorAll('[data-remove-id]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute('data-remove-id'));
        await removeBooking(id, btn);
      });
    });
  }

  // Disable booking form if full
  const isFull = event.remaining <= 0;
  els.bookSubmitBtn.disabled = isFull;
  els.bookSubmitBtn.textContent = isFull ? 'Event Full' : 'Reserve Seat';
}

function renderBookingDetails(booking) {
  els.ticketEmpty.classList.add('hidden');
  els.ticketDetails.classList.remove('hidden');

  els.ticketBookingId.textContent = `#${booking.id}`;
  els.ticketName.textContent = booking.name;
  els.ticketEmail.textContent = booking.email;

  const isConfirmed = booking.status === 'confirmed';
  els.ticketStatusBadge.textContent = booking.status;
  els.ticketStatusBadge.className = `status-badge ${
    isConfirmed ? 'status-confirmed' : 'status-pending'
  }`;

  if (isConfirmed && booking.ticketCode) {
    els.ticketCodeValue.textContent = booking.ticketCode;
    els.copyCodeBtn.classList.remove('hidden');
    els.pollingIndicator.classList.add('hidden');
  } else {
    els.ticketCodeValue.textContent = 'Generating in worker (~3s)…';
    els.copyCodeBtn.classList.add('hidden');
    els.pollingIndicator.classList.remove('hidden');
  }
}

function stopPolling() {
  if (state.pollTimer) {
    clearTimeout(state.pollTimer);
    state.pollTimer = null;
  }
}

function clearSelectedBooking() {
  stopPolling();
  state.selectedBookingId = null;
  els.pollingIndicator.classList.add('hidden');
  els.ticketDetails.classList.add('hidden');
  els.ticketEmpty.classList.remove('hidden');
}

async function removeBooking(bookingId, triggerBtn = null) {
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = 'Removing…';
  }

  try {
    const res = await fetch(`/bookings/${bookingId}`, { method: 'DELETE' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.message || `Could not remove booking #${bookingId}`);
    }

    if (state.selectedBookingId === bookingId) {
      clearSelectedBooking();
    }

    showFeedback(
      els.bookFeedback,
      'success',
      `Booking #${bookingId} removed. Seat is now available.`,
    );
    await loadEvent();
  } catch (err) {
    showFeedback(els.bookFeedback, 'error', err.message || 'Failed to remove booking');
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = 'Remove';
    }
  }
}

async function fetchBooking(bookingId) {
  const res = await fetch(`/bookings/${bookingId}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Booking #${bookingId} not found`);
  }
  return data;
}

async function selectBooking(bookingId) {
  stopPolling();
  state.selectedBookingId = bookingId;
  if (state.event) renderEvent(state.event);

  try {
    const booking = await fetchBooking(bookingId);
    renderBookingDetails(booking);

    if (booking.status === 'pending') {
      state.pollTimer = setTimeout(() => pollSelectedBooking(bookingId), 600);
    } else {
      await loadEvent();
    }
  } catch (err) {
    els.pollingIndicator.classList.add('hidden');
    showFeedback(els.lookupFeedback, 'error', err.message);
  }
}

async function pollSelectedBooking(bookingId) {
  if (state.selectedBookingId !== bookingId) return;
  try {
    const booking = await fetchBooking(bookingId);
    renderBookingDetails(booking);
    if (booking.status === 'pending') {
      state.pollTimer = setTimeout(() => pollSelectedBooking(bookingId), 600);
    } else {
      els.pollingIndicator.classList.add('hidden');
      await loadEvent();
    }
  } catch {
    state.pollTimer = setTimeout(() => pollSelectedBooking(bookingId), 1000);
  }
}

els.bookForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideFeedback(els.bookFeedback);

  const name = els.nameInput.value.trim();
  const email = els.emailInput.value.trim();
  if (!name || !email) {
    showFeedback(els.bookFeedback, 'error', 'Please enter both name and email.');
    return;
  }

  els.bookSubmitBtn.disabled = true;
  els.bookSubmitBtn.textContent = 'Reserving…';
  const started = performance.now();

  try {
    const res = await fetch(`/events/${EVENT_ID}/book`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email }),
    });
    const ms = Math.round(performance.now() - started);
    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      showFeedback(
        els.bookFeedback,
        'error',
        `${body.message || 'Booking rejected'} (${res.status} in ${ms} ms)`,
      );
      await loadEvent();
      return;
    }

    showFeedback(
      els.bookFeedback,
      'success',
      `Seat reserved in ${ms} ms! Booking #${body.id} is queued for ticket generation.`,
    );
    els.nameInput.value = '';
    els.emailInput.value = '';

    await loadEvent();
    await selectBooking(body.id);
  } catch (err) {
    showFeedback(els.bookFeedback, 'error', err.message || 'Request failed');
  } finally {
    if (state.event && state.event.remaining > 0) {
      els.bookSubmitBtn.disabled = false;
      els.bookSubmitBtn.textContent = 'Reserve Seat';
    }
  }
});

els.lookupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideFeedback(els.lookupFeedback);

  const id = Number(els.lookupIdInput.value);
  if (!Number.isInteger(id) || id <= 0) {
    showFeedback(els.lookupFeedback, 'error', 'Enter a valid booking ID.');
    return;
  }

  await selectBooking(id);
});

els.copyCodeBtn.addEventListener('click', async () => {
  const code = els.ticketCodeValue.textContent;
  if (!code) return;
  await navigator.clipboard.writeText(code).catch(() => undefined);
  const prev = els.copyCodeBtn.textContent;
  els.copyCodeBtn.textContent = 'Copied';
  setTimeout(() => {
    els.copyCodeBtn.textContent = prev;
  }, 1200);
});

els.removeBookingBtn.addEventListener('click', async () => {
  if (!state.selectedBookingId) return;
  await removeBooking(state.selectedBookingId, els.removeBookingBtn);
  els.removeBookingBtn.disabled = false;
  els.removeBookingBtn.textContent = 'Remove';
});

els.burstBtn.addEventListener('click', async () => {
  els.burstBtn.disabled = true;
  els.burstBtn.textContent = 'Sending 20 concurrent requests…';
  els.burstResult.classList.remove('hidden');
  els.burstResult.textContent = 'Firing 20 POST /events/1/book requests simultaneously…';

  const batchTag = Date.now().toString().slice(-5);
  const requests = Array.from({ length: 20 }, (_, i) => {
    const started = performance.now();
    return fetch(`/events/${EVENT_ID}/book`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Guest ${i + 1}`,
        email: `guest-${batchTag}-${i + 1}@example.com`,
      }),
    }).then(async (res) => ({
      status: res.status,
      ok: res.ok,
      ms: Math.round(performance.now() - started),
      body: await res.json().catch(() => ({})),
    }));
  });

  const startedAll = performance.now();
  const results = await Promise.all(requests);
  const wallMs = Math.round(performance.now() - startedAll);

  const booked = results.filter((r) => r.ok);
  const rejected = results.filter((r) => r.status >= 400 && r.status < 500);
  const errors = results.filter((r) => r.status >= 500 || r.status === 0);
  const maxMs = Math.max(...results.map((r) => r.ms));

  els.burstResult.textContent = [
    `Wall time: ${wallMs} ms (slowest request: ${maxMs} ms)`,
    `Booked (2xx): ${booked.length} | Rejected (4xx): ${rejected.length} | Errors (5xx): ${errors.length}`,
    booked.length > 0
      ? `First booked ID: #${booked[0].body.id} — polling ticket live…`
      : 'No seats were available for this batch.',
  ].join('\n');

  els.burstBtn.disabled = false;
  els.burstBtn.textContent = 'Send 20 Concurrent Bookings';

  await loadEvent();
  await checkHealth();
  if (booked.length > 0) {
    await selectBooking(booked[0].body.id);
  }
});

els.refreshBtn.addEventListener('click', async () => {
  await Promise.all([loadEvent(), checkHealth()]);
  if (state.selectedBookingId) {
    await selectBooking(state.selectedBookingId);
  }
});

// Background refresh for seat map while tickets are generating
setInterval(async () => {
  await checkHealth();
  if (state.event && state.event.bookings?.some((b) => b.status === 'pending')) {
    await loadEvent();
  }
}, 2000);

checkHealth();
loadEvent();
