// Modos adicionales de Word Quest: memorama y repaso guiado.
let hintLevels = saved.hints || {};
let missedEntries = saved.missedEntries || {};
let activeMode = "play";
let memoryDeck = [];
let memoryOpen = [];
let memoryMatched = new Set();
let memoryMoves = 0;
let memoryBusy = false;

const originalPersist = persist;
persist = function () {
  localStorage.setItem(stateKey, JSON.stringify({
    known: [...known], missed: [...missed], streak, best, total, hints: hintLevels, missedEntries
  }));
};

const originalChoose = choose;
choose = function (button, option, question) {
  if (option.w === question.w) { delete hintLevels[question.w]; delete missedEntries[question.w]; }
  else { hintLevels[question.w] = 0; missedEntries[question.w] = question; }
  originalChoose(button, option, question);
  renderReview();
};

const originalStats = stats;
stats = function () {
  originalStats();
  const badge = document.getElementById("reviewCount");
  if (badge) badge.textContent = missed.size ? `(${missed.size})` : "";
};

function setMode(mode) {
  activeMode = mode;
  document.getElementById("gameLayout").hidden = mode !== "play";
  document.getElementById("memoryPanel").hidden = mode !== "memory";
  document.getElementById("reviewPanel").hidden = mode !== "review";
  document.querySelectorAll(".mode-tab").forEach(tab => {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-pressed", String(active));
  });
  if (mode === "memory") newMemoryGame();
  if (mode === "review") renderReview();
  stats();
}

document.querySelectorAll(".mode-tab").forEach(tab => {
  tab.addEventListener("click", () => setMode(tab.dataset.mode));
});
document.getElementById("review").onclick = () => setMode("review");
document.getElementById("startReview").onclick = () => {
  if (!missed.size) { setMode("play"); reviewMode = false; start(); return; }
  reviewMode = true;
  setMode("play");
  start();
};

function hintFor(entry, level) {
  const answer = (entry.m.split(/[;,]/)[0] || entry.m).trim();
  if (level === 0) {
    const letters = [...answer];
    const shown = letters.map((ch, i) => /[\p{L}\p{N}]/u.test(ch) && i > 0 ? "·" : ch).join("");
    return `Pista 1 de 3 · Significado: ${shown} (${letters.filter(ch => /[\p{L}\p{N}]/u.test(ch)).length} letras).`;
  }
  if (level === 1) {
    let seen = 0;
    const shown = [...answer].map(ch => {
      if (!/[\p{L}\p{N}]/u.test(ch)) return ch;
      seen++;
      return seen % 2 === 1 || seen === 2 ? ch : "·";
    }).join("");
    return `Pista 2 de 3 · Ya tienes algunas letras del significado: ${shown}.`;
  }
  return `Pista 3 de 3 · Significa «${answer}».`;
}

function renderReview() {
  const list = document.getElementById("reviewList");
  const intro = document.getElementById("reviewIntro");
  if (!list) return;
  const words = [...missed].map(word => missedEntries[word] || byWord.get(word)).filter(Boolean).sort((a, b) => a.rank - b.rank);
  intro.textContent = words.length
    ? `${words.length} palabra${words.length === 1 ? "" : "s"} para reforzar. Pide pistas hasta recordar el significado.`
    : "Aquí aparecerán las palabras que falles en los retos.";
  const quizButton = document.getElementById("startReview");
  quizButton.textContent = words.length ? "Practicar en reto →" : "Volver al reto →";
  list.innerHTML = "";
  if (!words.length) {
    list.innerHTML = '<div class="empty-review"><strong>¡Todo limpio!</strong>Cuando falles una palabra, aparecerá aquí con pistas paso a paso.</div>';
    return;
  }
  for (const entry of words) {
    const level = Math.min(3, hintLevels[entry.w] || 0);
    const card = document.createElement("article");
    card.className = "review-item";
    const content = document.createElement("div");
    const word = document.createElement("div");
    word.className = "review-word";
    word.textContent = entry.w;
    const meta = document.createElement("div");
    meta.className = "review-meta";
    meta.textContent = `Palabra frecuente · posición ${entry.rank}`;
    const hint = document.createElement("div");
    hint.className = "hintline";
    hint.textContent = level ? hintFor(entry, level - 1) : "¿Recuerdas qué significa? Puedes pedir una pista.";
    content.append(word, meta, hint);
    const actions = document.createElement("div");
    actions.className = "review-actions";
    const hintButton = document.createElement("button");
    hintButton.textContent = level >= 3 ? "Ver significado" : `Dame una pista (${level}/3)`;
    hintButton.disabled = level >= 3;
    hintButton.onclick = () => { hintLevels[entry.w] = Math.min(3, level + 1); persist(); renderReview(); };
    const learnedButton = document.createElement("button");
    learnedButton.className = "learned";
    learnedButton.textContent = "Ya la aprendí ✓";
    learnedButton.onclick = () => {
      missed.delete(entry.w);
      delete hintLevels[entry.w];
      delete missedEntries[entry.w];
      known.add(entry.w);
      persist();
      stats();
      renderReview();
    };
    actions.append(hintButton, learnedButton);
    card.append(content, actions);
    list.append(card);
  }
}

function newMemoryGame() {
  const seenWords = new Set();
  const pool = entries.filter(entry => {
    if (entry.w.includes(" ") || seenWords.has(entry.w)) return false;
    seenWords.add(entry.w);
    return true;
  });
  const pairs = shuffle(pool).slice(0, 8);
  memoryDeck = shuffle(pairs.flatMap(entry => [
    { key: entry.w, side: "en", text: entry.w },
    { key: entry.w, side: "es", text: entry.m }
  ]));
  memoryOpen = [];
  memoryMatched = new Set();
  memoryMoves = 0;
  memoryBusy = false;
  renderMemory();
}

function renderMemory() {
  const grid = document.getElementById("memoryGrid");
  const status = document.getElementById("memoryStatus");
  grid.innerHTML = "";
  for (const [index, card] of memoryDeck.entries()) {
    const button = document.createElement("button");
    button.className = "memory-card";
    const isOpen = memoryOpen.includes(index);
    const isMatched = memoryMatched.has(card.key);
    if (isOpen) button.classList.add("flipped");
    if (isMatched) button.classList.add("matched");
    button.textContent = isOpen || isMatched ? card.text : "✦";
    button.setAttribute("aria-label", isOpen || isMatched ? card.text : "Tarjeta oculta");
    button.disabled = isMatched || memoryBusy;
    button.onclick = () => flipMemory(index);
    grid.append(button);
  }
  status.textContent = memoryMatched.size === 8
    ? `¡Encontraste las 8 parejas en ${memoryMoves} intentos!`
    : `Parejas: ${memoryMatched.size}/8 · Intentos: ${memoryMoves}`;
}

function flipMemory(index) {
  if (memoryBusy || memoryOpen.includes(index) || memoryMatched.has(memoryDeck[index].key)) return;
  memoryOpen.push(index);
  if (memoryOpen.length < 2) { renderMemory(); return; }
  memoryMoves++;
  const [first, second] = memoryOpen;
  if (memoryDeck[first].key === memoryDeck[second].key && memoryDeck[first].side !== memoryDeck[second].side) {
    memoryMatched.add(memoryDeck[first].key);
    memoryOpen = [];
    renderMemory();
    return;
  }
  memoryBusy = true;
  renderMemory();
  window.setTimeout(() => { memoryOpen = []; memoryBusy = false; renderMemory(); }, 850);
}

document.getElementById("newMemory").onclick = newMemoryGame;
stats();
renderReview();
