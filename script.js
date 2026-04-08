// ============================================================
//  GitMaster — script.js
//  Terminal Training : reconnaissance, fuzzy match, score
// ============================================================

// ──────────────────────────────────────────────
//  BASE DE DONNÉES DES COMMANDES GIT
// ──────────────────────────────────────────────
const GIT_COMMANDS = [
  // ── DÉBUTANT ──────────────────────────────
  {
    keys: ["git init"],
    title: "git init",
    level: "🟢 Débutant",
    desc: "Initialise un nouveau dépôt Git dans le dossier courant. Crée un dossier caché <code>.git</code> qui contient tout l'historique. À faire une seule fois au départ d'un projet vide.",
    usage: "Exemple : cd mon-projet && git init",
    danger: null,
  },
  {
    keys: ["git clone"],
    title: "git clone [url]",
    level: "🟢 Débutant",
    desc: "Copie un dépôt distant (GitHub, GitLab…) sur ton PC. Télécharge tous les fichiers, l'historique complet et configure automatiquement le remote 'origin'.",
    usage: "Exemple : git clone https://github.com/moi/JadBoboM.git",
    danger: null,
  },
  {
    keys: ["git status"],
    title: "git status",
    level: "🟢 Débutant",
    desc: "Affiche l'état complet de ton espace de travail : fichiers modifiés (rouge), fichiers en attente de commit / staged (vert), fichiers non suivis. La commande à taper en premier quand tu ne sais pas où tu en es.",
    usage: "Utilise-la très souvent, elle ne modifie rien.",
    danger: null,
  },
  {
    keys: ["git add ."],
    title: "git add .",
    level: "🟢 Débutant",
    desc: "Prépare TOUS les fichiers modifiés du dossier courant pour le prochain commit. Le point (.) signifie 'tout'. Tu peux aussi cibler un seul fichier : git add header.php.",
    usage: "Exemple : git add . puis git commit -m \"message\"",
    danger: null,
  },
  {
    keys: ["git add"],
    title: "git add [fichier]",
    level: "🟢 Débutant",
    desc: "Ajoute un fichier spécifique à la zone de staging. Utile quand tu veux commiter seulement certains fichiers parmi ceux que tu as modifiés.",
    usage: "Exemple : git add header.php style.css",
    danger: null,
  },
  {
    keys: ["git commit"],
    title: "git commit -m \"message\"",
    level: "🟢 Débutant",
    desc: "Crée une sauvegarde locale avec un message descriptif. Les commits forment l'historique de ton projet. Un bon message = ce que tu as fait, pas comment tu l'as fait.",
    usage: "Exemple : git commit -m \"fix: header responsive 350px\"",
    danger: null,
  },
  {
    keys: ["git log"],
    title: "git log",
    level: "🟢 Débutant",
    desc: "Affiche l'historique complet des commits : hash, auteur, date, message. Utilise <code>--oneline</code> pour un affichage compact, <code>--graph --all</code> pour voir toutes les branches en ASCII.",
    usage: "git log --oneline -5 → les 5 derniers commits sur une ligne",
    danger: null,
  },
  {
    keys: ["git log --oneline"],
    title: "git log --oneline",
    level: "🟢 Débutant",
    desc: "Affiche chaque commit sur une seule ligne : hash court + message. Très utile pour identifier rapidement un hash avant un reset ou cherry-pick.",
    usage: "git log --oneline -10 → les 10 derniers",
    danger: null,
  },
  {
    keys: ["git log --oneline --graph --all"],
    title: "git log --oneline --graph --all",
    level: "🟡 Intermédiaire",
    desc: "Affiche un arbre ASCII de TOUTES les branches avec leurs divergences et fusions. Idéal pour visualiser l'état de main, junior et gulu en même temps.",
    usage: "À utiliser après un merge pour vérifier le résultat.",
    danger: null,
  },
  {
    keys: ["git diff"],
    title: "git diff",
    level: "🟢 Débutant",
    desc: "Montre ligne par ligne ce qui a changé depuis le dernier commit. Les lignes en vert (+) ont été ajoutées, en rouge (-) supprimées. Sans argument = fichiers non stagés. Avec --staged = fichiers stagés.",
    usage: "git diff style.css → voir les changements dans un fichier précis",
    danger: null,
  },

  // ── REMOTE ────────────────────────────────
  {
    keys: ["git remote", "git remote -v"],
    title: "git remote -v",
    level: "🟡 Intermédiaire",
    desc: "Affiche tous les remotes configurés avec leurs URLs (fetch et push). 'origin' est le nom par défaut du remote principal. Tu peux en avoir plusieurs (ex: origin + production).",
    usage: "Résultat : origin  https://github.com/moi/JadBoboM.git (fetch)",
    danger: null,
  },
  {
    keys: ["git remote add"],
    title: "git remote add origin [url]",
    level: "🟡 Intermédiaire",
    desc: "Lie ton dépôt local à un dépôt distant. 'origin' est le surnom que tu donnes à ce lien. Tu peux utiliser n'importe quel nom mais origin est la convention universelle.",
    usage: "Exemple : git remote add origin https://github.com/moi/repo.git",
    danger: null,
  },
  {
    keys: ["git fetch"],
    title: "git fetch",
    level: "🟡 Intermédiaire",
    desc: "Télécharge les nouveautés du remote SANS les fusionner dans ton code. Tu vois ce qui a changé sans risquer de conflit. Après un fetch, utilise git merge ou git rebase pour intégrer.",
    usage: "git fetch origin → puis git log origin/main pour voir les nouveaux commits",
    danger: null,
  },
  {
    keys: ["git pull"],
    title: "git pull",
    level: "🟡 Intermédiaire",
    desc: "Fait un fetch + merge en une seule commande. Télécharge les changements du remote et les fusionne dans ta branche locale. Équivaut à : git fetch puis git merge origin/main.",
    usage: "git pull origin main → mettre à jour ta branche main locale",
    danger: null,
  },
  {
    keys: ["git push"],
    title: "git push",
    level: "🟡 Intermédiaire",
    desc: "Envoie tes commits locaux vers le remote (GitHub). Doit être utilisé après un commit. Si c'est le premier push d'une nouvelle branche, utilise -u pour mémoriser la destination.",
    usage: "git push origin main → envoyer la branche main sur GitHub",
    danger: null,
  },
  {
    keys: ["git push -u origin"],
    title: "git push -u origin [branche]",
    level: "🟡 Intermédiaire",
    desc: "Pousse la branche ET mémorise le tracking. Après ça, un simple 'git push' suffira sans préciser origin ni le nom de branche. Le -u signifie --set-upstream.",
    usage: "git push -u origin junior → première fois qu'on pousse la branche junior",
    danger: null,
  },

  // ── BRANCHES ──────────────────────────────
  {
    keys: ["git branch"],
    title: "git branch",
    level: "🟡 Intermédiaire",
    desc: "Sans argument : liste toutes les branches locales. La branche active est marquée d'un astérisque *. Avec -a : affiche aussi les branches distantes. Avec -r : uniquement les distantes.",
    usage: "git branch -a → voir main, junior, gulu et leurs copies distantes",
    danger: null,
  },
  {
    keys: ["git branch -d", "git branch -D"],
    title: "git branch -d [nom]",
    level: "🟡 Intermédiaire",
    desc: "Supprime une branche locale. -d (minuscule) est sûr : refuse si la branche n'est pas encore mergée. -D (majuscule) force la suppression même si le travail n'est pas intégré.",
    usage: "git branch -d junior → après avoir mergé junior dans main",
    danger: "-D force la suppression et peut faire perdre du travail non mergé !",
  },
  {
    keys: ["git switch"],
    title: "git switch [branche]",
    level: "🟡 Intermédiaire",
    desc: "Nouvelle commande (Git 2.23+) dédiée au changement de branche. Plus claire que checkout. Utilise -c pour créer ET aller sur la nouvelle branche en une commande.",
    usage: "git switch junior → aller sur junior | git switch -c gulu → créer et aller sur gulu",
    danger: null,
  },
  {
    keys: ["git switch -c"],
    title: "git switch -c [nom]",
    level: "🟡 Intermédiaire",
    desc: "Crée une nouvelle branche ET y bascule immédiatement. Équivaut à l'ancienne syntaxe git checkout -b. La branche est créée depuis le commit actuel (HEAD).",
    usage: "git switch -c gulu → crée gulu depuis la branche courante",
    danger: null,
  },
  {
    keys: ["git checkout"],
    title: "git checkout [branche]",
    level: "🟡 Intermédiaire",
    desc: "Ancienne commande multi-usage : changer de branche, créer une branche (-b), ou restaurer un fichier. Toujours valide mais switch + restore sont maintenant préférés pour leur clarté.",
    usage: "git checkout junior → aller sur junior | git checkout -b gulu → créer gulu",
    danger: null,
  },
  {
    keys: ["git checkout -b"],
    title: "git checkout -b [nom]",
    level: "🟡 Intermédiaire",
    desc: "Ancienne syntaxe pour créer et aller sur une branche. Équivaut à git switch -c. Les deux fonctionnent parfaitement.",
    usage: "git checkout -b gulu → même résultat que git switch -c gulu",
    danger: null,
  },

  // ── MERGE ─────────────────────────────────
  {
    keys: ["git merge"],
    title: "git merge [branche]",
    level: "🟡 Intermédiaire",
    desc: "Fusionne une branche dans la branche active. Tu dois être sur la branche QUI REÇOIT les changements. Exemple : pour fusionner junior dans main, va sur main puis tape git merge junior.",
    usage: "git switch main && git merge junior → junior est maintenant dans main",
    danger: null,
  },

  // ── RESET ─────────────────────────────────
  {
    keys: ["git reset --soft"],
    title: "git reset --soft HEAD~N",
    level: "🔴 Expert",
    desc: "Annule N commits en conservant tous les changements de fichiers en zone 'staged'. C'est l'annulation la plus sûre : tu peux recommiter différemment sans rien perdre.",
    usage: "git reset --soft HEAD~2 → annule 2 commits, garde tout stagé",
    danger: null,
  },
  {
    keys: ["git reset --mixed"],
    title: "git reset --mixed HEAD~N",
    level: "🔴 Expert",
    desc: "Annule N commits et remet les fichiers en 'unstaged' (modifiés mais non stagés). Tu dois refaire git add avant de commiter. C'est le comportement par défaut de git reset.",
    usage: "git reset HEAD~1 → annule 1 commit, fichiers non stagés",
    danger: null,
  },
  {
    keys: ["git reset --hard"],
    title: "git reset --hard HEAD~N",
    level: "🔴 Expert",
    desc: "Annule N commits ET efface définitivement tous les changements de fichiers. Le code revient exactement à l'état du commit cible. Irréversible sans backup.",
    usage: "git reset --hard HEAD~1 → supprimer le dernier commit et ses fichiers",
    danger: "⚠️ DANGEREUX : les fichiers modifiés sont définitivement perdus. Crée une branche de sauvegarde avant !",
  },
  {
    keys: ["git reset --hard orig_head", "git reset --hard orig"],
    title: "git reset --hard ORIG_HEAD",
    level: "🔴 Expert",
    desc: "Annule le dernier merge immédiatement. Git mémorise l'état avant le merge dans ORIG_HEAD. Disponible uniquement juste après un merge, avant tout nouveau commit.",
    usage: "À utiliser juste après un git merge qui a mal tourné",
    danger: "⚠️ Efface les changements du merge. Utiliser git reset --soft ORIG_HEAD pour garder les fichiers.",
  },
  {
    keys: ["git reset --soft orig_head", "git reset --soft orig"],
    title: "git reset --soft ORIG_HEAD",
    level: "🔴 Expert",
    desc: "Annule le dernier merge en conservant tous les fichiers modifiés. Version sûre du reset ORIG_HEAD. Les changements du merge restent stagés.",
    usage: "Annuler un merge tout en gardant le travail effectué",
    danger: null,
  },
  {
    keys: ["git revert"],
    title: "git revert [hash]",
    level: "🔴 Expert",
    desc: "Crée un NOUVEAU commit qui fait l'exact opposé d'un ancien. L'histoire n'est pas réécrite, le commit annulé reste visible. Méthode propre pour corriger des erreurs déjà poussées sur GitHub.",
    usage: "git revert e225ad6 → crée un commit 'Revert site terminé'",
    danger: null,
  },
  {
    keys: ["git revert -m"],
    title: "git revert -m 1 [hash_merge]",
    level: "🔴 Expert",
    desc: "Annule un commit de MERGE déjà poussé sur GitHub. Le -m 1 indique qu'on garde la branche principale (parent 1). C'est la méthode propre pour défusionner publiquement.",
    usage: "git log → trouver le hash du commit de merge → git revert -m 1 [hash]",
    danger: null,
  },

  // ── STASH ─────────────────────────────────
  {
    keys: ["git stash"],
    title: "git stash",
    level: "🟡 Intermédiaire",
    desc: "Met tous tes changements non commités 'au garage' et nettoie ton espace de travail. Utile quand tu dois changer de branche en urgence sans vouloir faire de commit incomplet.",
    usage: "git stash → change de branche → git stash pop pour récupérer ton travail",
    danger: null,
  },
  {
    keys: ["git stash pop"],
    title: "git stash pop",
    level: "🟡 Intermédiaire",
    desc: "Réapplique le dernier stash et le supprime de la liste. C'est le pendant de git stash. Si tu as plusieurs stash, utilise git stash apply stash@{N} pour choisir lequel.",
    usage: "Après un git stash pop, tes fichiers reprennent là où tu t'étais arrêté",
    danger: null,
  },
  {
    keys: ["git stash list"],
    title: "git stash list",
    level: "🟡 Intermédiaire",
    desc: "Affiche tous les stash sauvegardés : stash@{0} est le plus récent, stash@{1} le suivant, etc. Chaque stash garde le nom de la branche et le message du dernier commit.",
    usage: "git stash list → puis git stash apply stash@{2} pour récupérer un stash précis",
    danger: null,
  },
  {
    keys: ["git stash apply"],
    title: "git stash apply stash@{N}",
    level: "🟡 Intermédiaire",
    desc: "Applique un stash précis sans le supprimer de la liste. Utile si tu veux appliquer le même stash sur plusieurs branches. Contrairement à pop, le stash reste disponible.",
    usage: "git stash apply stash@{1} → applique le deuxième stash en partant du haut",
    danger: null,
  },

  // ── AVANCÉ ────────────────────────────────
  {
    keys: ["git rebase"],
    title: "git rebase [branche]",
    level: "🔴 Expert",
    desc: "Déplace tous les commits de ta branche pour qu'ils commencent après le dernier commit de la branche cible. Résultat : une histoire linéaire sans commit de merge. Parfait pour garder un historique propre.",
    usage: "git switch junior → git rebase main → junior est reconstruit après main",
    danger: "⚠️ Ne jamais rebase une branche déjà partagée avec d'autres (rebase réécrit les hashs).",
  },
  {
    keys: ["git cherry-pick"],
    title: "git cherry-pick [hash]",
    level: "🔴 Expert",
    desc: "Importe un seul commit précis d'une autre branche dans ta branche courante. Utile pour récupérer un bugfix de gulu dans main sans tout fusionner.",
    usage: "git log --oneline gulu → trouver le hash → git cherry-pick a3f12bc",
    danger: null,
  },
  {
    keys: ["git commit --amend"],
    title: "git commit --amend",
    level: "🔴 Expert",
    desc: "Modifie le tout dernier commit : change le message, ajoute un fichier oublié, ou les deux. Git remplace le commit par un nouveau. Très pratique pour corriger une coquille.",
    usage: "git commit --amend -m \"nouveau message\" | ou : git add oubli.php → git commit --amend --no-edit",
    danger: "⚠️ Ne pas amend un commit déjà pushé sur GitHub. Cela crée des conflits pour les autres.",
  },
];

// ──────────────────────────────────────────────
//  FUZZY MATCHING — distance de Levenshtein
// ──────────────────────────────────────────────
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
  return dp[m][n];
}

// Normalise une commande pour la comparaison
function normalize(str) {
  return str.toLowerCase().trim().replace(/\s+/g, " ");
}

// Cherche la commande exacte ou la plus proche
function findCommand(input) {
  const norm = normalize(input);

  // 1. Correspondance exacte ou contenue
  for (const cmd of GIT_COMMANDS) {
    for (const key of cmd.keys) {
      if (normalize(key) === norm) return { cmd, exact: true, dist: 0 };
      // Correspondance partielle : l'entrée commence par la clé ou l'inverse
      if (norm.startsWith(normalize(key)) || normalize(key).startsWith(norm.split(" ").slice(0, 3).join(" "))) {
        return { cmd, exact: true, dist: 0 };
      }
    }
  }

  // 2. Fuzzy : trouver la clé la plus proche
  let best = null, bestDist = Infinity;
  for (const cmd of GIT_COMMANDS) {
    for (const key of cmd.keys) {
      const d = levenshtein(norm, normalize(key));
      if (d < bestDist) { bestDist = d; best = cmd; }
    }
  }

  // Seuil : si la distance est trop grande, vraiment inconnu
  const threshold = Math.max(8, Math.floor(norm.length * 0.55));
  if (bestDist <= threshold) return { cmd: best, exact: false, dist: bestDist };
  return null;
}

// ──────────────────────────────────────────────
//  COULEUR DU LEVEL
// ──────────────────────────────────────────────
function levelColor(level) {
  if (level.includes("Débutant"))    return "#4fffb0";
  if (level.includes("Intermédiaire")) return "#ffcc00";
  return "#ff6b6b";
}

// ──────────────────────────────────────────────
//  ÉTAT DE L'APPLICATION
// ──────────────────────────────────────────────
let score = 0;
const history = [];

// ──────────────────────────────────────────────
//  RENDU DU TERMINAL
// ──────────────────────────────────────────────
function renderHistory() {
  const el = document.getElementById("terminal-history");
  el.innerHTML = history.map(item => {
    if (item.type === "input") {
      return `<div><span class="t-prompt">$ </span><span class="t-cmd">${escapeHtml(item.text)}</span></div>`;
    }
    if (item.type === "success") {
      return `<div class="t-success">✓ Commande reconnue : <strong>${escapeHtml(item.name)}</strong></div>`;
    }
    if (item.type === "suggest") {
      return `<div class="t-error">✗ Commande inconnue</div>
              <div class="t-suggest">→ Vous vouliez peut-être dire : <strong>${escapeHtml(item.suggested)}</strong></div>`;
    }
    if (item.type === "unknown") {
      return `<div class="t-error">✗ Commande introuvable. Essayez de commencer par "git"</div>`;
    }
    return "";
  }).join("");
  el.scrollTop = el.scrollHeight;
}

function showResult(result, isExact, input) {
  const panel = document.getElementById("result-panel");
  const rTitle = document.getElementById("r-title");
  const rDesc  = document.getElementById("r-desc");
  const rUsage = document.getElementById("r-usage");
  const rDanger = document.getElementById("r-danger");

  if (!result) {
    panel.className = "result-panel error";
    panel.style.display = "block";
    rTitle.innerHTML = `<span style="color:#ff6b6b">✗ Commande non reconnue</span>`;
    rDesc.innerHTML  = `"<strong>${escapeHtml(input)}</strong>" ne correspond à aucune commande Git connue. Toutes les commandes Git commencent par <code style="font-family:monospace;color:#4fffb0">git</code>.`;
    rUsage.textContent  = "";
    rDanger.textContent = "";
    return;
  }

  const cmd = result.cmd;
  panel.style.display = "block";

  if (isExact) {
    panel.className = "result-panel success";
    rTitle.innerHTML = `<span style="color:${levelColor(cmd.level)}">${escapeHtml(cmd.level)}</span> &nbsp; ${escapeHtml(cmd.title)}`;
  } else {
    panel.className = "result-panel error";
    rTitle.innerHTML = `<span style="color:#ffcc00">⚠ Commande proche trouvée :</span> &nbsp; <span style="color:#e0e6f0">${escapeHtml(cmd.title)}</span>`;
  }

  rDesc.innerHTML    = cmd.desc;
  rUsage.innerHTML   = cmd.usage ? `<strong>Usage :</strong> <code style="font-family:monospace">${escapeHtml(cmd.usage)}</code>` : "";
  rDanger.innerHTML  = cmd.danger ? `${cmd.danger}` : "";
}

// ──────────────────────────────────────────────
//  TRAITEMENT DE L'ENTRÉE
// ──────────────────────────────────────────────
function processInput(raw) {
  const input = raw.trim();
  if (!input) return;

  // Ajoute à l'historique terminal
  history.push({ type: "input", text: input });

  // Vérifie que ça commence par "git"
  if (!normalize(input).startsWith("git")) {
    history.push({ type: "unknown" });
    renderHistory();
    showResult(null, false, input);
    return;
  }

  const found = findCommand(input);

  if (!found) {
    history.push({ type: "unknown" });
    renderHistory();
    showResult(null, false, input);
    return;
  }

  if (found.exact) {
    score++;
    document.getElementById("score-val").textContent = score;
    history.push({ type: "success", name: found.cmd.title });
  } else {
    history.push({ type: "suggest", suggested: found.cmd.title });
  }

  renderHistory();
  showResult(found, found.exact, input);
}

// ──────────────────────────────────────────────
//  HELPER — escape HTML
// ──────────────────────────────────────────────
function escapeHtml(str) {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ──────────────────────────────────────────────
//  REMPLIR L'INPUT (chips)
// ──────────────────────────────────────────────
function fillInput(text) {
  const inp = document.getElementById("git-input");
  inp.value = text;
  inp.focus();
}

// ──────────────────────────────────────────────
//  ÉVÉNEMENTS
// ──────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  const input = document.getElementById("git-input");

  // Entrée clavier
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const val = input.value;
      processInput(val);
      input.value = "";
    }
  });

  // Auto-focus sur le terminal au clic
  document.querySelector(".terminal-wrap").addEventListener("click", () => {
    input.focus();
  });

  // Navigation sidebar : active link au scroll
  const sections = document.querySelectorAll(".section, #training");
  const navLinks  = document.querySelectorAll(".nav-link");

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          navLinks.forEach((l) => l.classList.remove("active"));
          const id = entry.target.id;
          const active = document.querySelector(`.nav-link[href="#${id}"]`);
          if (active) active.classList.add("active");
        }
      });
    },
    { threshold: 0.3 }
  );

  sections.forEach((s) => observer.observe(s));

  // Focus input au chargement
  input.focus();
});