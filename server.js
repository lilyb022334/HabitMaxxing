const express = require('express');
const fs = require('fs').promises;
const path = require('path');

const app = express();
const DATA_FILE = path.join(__dirname, 'habits.json');
const JOURNALS_FILE = path.join(__dirname, 'journals.json');

app.set('views', path.join(__dirname, 'templates'));
app.set('view engine', 'ejs');

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/static', express.static(path.join(__dirname, 'static')));

function ensureHabitShape(h) {
  if (!h.id) h.id = String(Date.now()) + Math.floor(Math.random() * 1000);
  if (!Array.isArray(h.completions)) h.completions = [];
  return h;
}

async function loadHabits() {
  try {
    const txt = await fs.readFile(DATA_FILE, 'utf8');
    return JSON.parse(txt);
  } catch (e) {
    return [];
  }
}

async function saveHabits(habits) {
  await fs.writeFile(DATA_FILE, JSON.stringify(habits, null, 2), 'utf8');
}

async function loadJournals() {
  try {
    const txt = await fs.readFile(JOURNALS_FILE, 'utf8');
    return JSON.parse(txt);
  } catch (e) {
    return {};
  }
}

async function saveJournals(journals) {
  await fs.writeFile(JOURNALS_FILE, JSON.stringify(journals, null, 2), 'utf8');
}

app.get('/', async (req, res) => {
  const habits = (await loadHabits()).map(ensureHabitShape);
  const message = req.query.message || null;
  res.render('index', { habits, message });
});

app.post('/add', async (req, res) => {
  const name = (req.body.name || '').trim();
  const description = (req.body.description || '').trim();
  if (!name) return res.redirect('/');

  const habits = (await loadHabits()).map(ensureHabitShape);
  // Prevent duplicate habit names (case-insensitive)
  const exists = habits.some(h => (h.name || '').trim().toLowerCase() === name.toLowerCase());
  if (exists) {
    const msg = encodeURIComponent(`Habit "${name}" already exists`);
    return res.redirect('/?message=' + msg);
  }
  const habit = ensureHabitShape({ name, description, created_at: new Date().toISOString() });
  habits.unshift(habit);
  await saveHabits(habits);
  res.redirect('/');
});


app.get('/edit/:id', async (req, res) => {
  const id = req.params.id;
  const habits = (await loadHabits()).map(ensureHabitShape);
  const habit = habits.find(h => h.id === id);
  if (!habit) return res.redirect('/');
  res.render('edit', { habit });
});

app.post('/edit/:id', async (req, res) => {
  const id = req.params.id;
  const name = (req.body.name || '').trim();
  const description = (req.body.description || '').trim();
  const habits = (await loadHabits()).map(ensureHabitShape);
  const i = habits.findIndex(h => h.id === id);
  if (i !== -1) {
    habits[i].name = name || habits[i].name;
    habits[i].description = description;
    await saveHabits(habits);
  }
  res.redirect('/');
});

app.post('/delete/:id', async (req, res) => {
  const id = req.params.id;
  let habits = (await loadHabits()).map(ensureHabitShape);
  habits = habits.filter(h => h.id !== id);
  await saveHabits(habits);
  res.redirect('/');
});

// Toggle completion for a habit on a given date (YYYY-MM-DD)
app.post('/toggle-completion', async (req, res) => {
  const { habitId, date } = req.body;
  if (!habitId || !date) return res.status(400).json({ ok: false });
  const habits = (await loadHabits()).map(ensureHabitShape);
  const h = habits.find(x => x.id === habitId);
  if (!h) return res.status(404).json({ ok: false });
  const idx = h.completions.indexOf(date);
  if (idx === -1) h.completions.push(date);
  else h.completions.splice(idx, 1);
  await saveHabits(habits);
  res.json({ ok: true, completions: h.completions });
});

// Set completions for a specific date: body { date: 'YYYY-MM-DD', habitIds: ['id1','id2'] }
app.post('/set-completions', async (req, res) => {
  const { date, habitIds } = req.body;
  if (!date || !Array.isArray(habitIds)) return res.status(400).json({ ok: false });
  const habits = (await loadHabits()).map(ensureHabitShape);
  for (const h of habits) {
    const has = h.completions.indexOf(date) !== -1;
    const should = habitIds.indexOf(h.id) !== -1;
    if (should && !has) h.completions.push(date);
    if (!should && has) h.completions = h.completions.filter(d => d !== date);
  }
  await saveHabits(habits);
  res.json({ ok: true, habits });
});

function monthGrid(year, month) {
  // month: 0-11
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const weeks = [];
  let week = [];
  // pad start
  for (let i = 0; i < first.getDay(); i++) week.push(null);
  for (let d = 1; d <= last.getDate(); d++) {
    week.push(new Date(year, month, d));
    if (week.length === 7) { weeks.push(week); week = []; }
  }
  while (week.length < 7) week.push(null);
  weeks.push(week);
  return weeks;
}

app.get('/calendar', async (req, res) => {
  const now = new Date();
  const year = parseInt(req.query.year) || now.getFullYear();
  const month = typeof req.query.month !== 'undefined' ? parseInt(req.query.month) : now.getMonth();
  const habits = (await loadHabits()).map(ensureHabitShape);
  const journals = await loadJournals();
  const weeks = monthGrid(year, month);
  // create day strings
  const weeksStr = weeks.map(week => week.map(d => d ? d.toISOString().slice(0,10) : null));
  res.render('calendar', { habits, weeks: weeksStr, year, month, journals });
});

// Get journal entry for a specific date: /data/journal?date=YYYY-MM-DD
app.get('/data/journal', async (req, res) => {
  const date = req.query.date;
  if (!date) return res.status(400).json({ ok: false });
  const journals = await loadJournals();
  const text = journals[date] || '';
  res.json({ ok: true, date, text });
});

// Save journal entry for a date. Body: { date: 'YYYY-MM-DD', text: '...' }
app.post('/journal', async (req, res) => {
  const { date, text } = req.body;
  if (!date) return res.status(400).json({ ok: false });
  const journals = await loadJournals();
  if (text && String(text).trim().length > 0) journals[date] = String(text);
  else delete journals[date];
  await saveJournals(journals);
  res.json({ ok: true, date });
});

app.get('/data/habits', async (req, res) => {
  const habits = (await loadHabits()).map(ensureHabitShape);
  res.json(habits);
});

const port = process.env.PORT || 3000;
app.listen(port, '127.0.0.1', () => console.log(`Server running: http://localhost:${port}`));
