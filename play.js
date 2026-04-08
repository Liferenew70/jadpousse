/* =========================================================
   Git Playground — play.js
   Moteur terminal, graphe canvas, UI GitHub, accompagnement
   ========================================================= */
(function () {
    'use strict';

    /* ---------------------------------------------------------
       1. ÉTAT GLOBAL DE L'ENVIRONNEMENT
       --------------------------------------------------------- */
    const state = {
        user: '',
        repo: '',
        branch: 'main',
        branches: [{ name: 'main', color: '#00ff88', track: true }],
        localCommits: [],   // { hash, msg, branch, parents: [], isMerge: false }
        remoteCommits: [],
        staged: [],
        modified: [],
        headIdx: -1,
        remotes: {},
        stash: [],
        isGuided: false,
        guideStep: 0
    };

    const COLORS = {
        main: '#00ff88',
        junior: '#ffd166',
        gulu: '#74b9ff',
        default: '#c678dd'
    };

    function getBranchColor(name) {
        return COLORS[name.toLowerCase()] || COLORS.default;
    }

    function genHash() {
        return Math.random().toString(16).substr(2, 7);
    }

    function now() {
        const d = new Date();
        return d.getHours().toString().padStart(2,'0') + ':' + d.getMinutes().toString().padStart(2,'0');
    }

    /* ---------------------------------------------------------
       2. DOM ELEMENTS
       --------------------------------------------------------- */
    const $ = (s) => document.querySelector(s);
    const inpUser = $('#inp-user');
    const inpRepo = $('#inp-repo');
    const btnStart = $('#btn-start');
    const onbError = $('#onb-error');
    const overlay = $('#onboarding-overlay');
    const tbRepo = $('#tb-repo');
    const termInput = $('#term-input');
    const termHistory = $('#term-history');
    const termPrompt = $('#term-prompt');
    const termSuggest = $('#term-suggest');
    const btnClear = $('#btn-clear-term');
    const graphContainer = $('#graph-container');
    const canvas = $('#git-graph-canvas');
    const ctx = canvas.getContext('2d');
    const ghUser = $('#gh-user');
    const ghRepo = $('#gh-repo');
    const ghFiles = $('#gh-files');
    const ghCommitsList = $('#gh-commits-list');
    const ghBranchesList = $('#gh-branches-list');
    const ghCountCommit = $('#gh-count-commit');
    const ghCountBranch = $('#gh-count-branch');
    const chkGuide = $('#chk-guide');
    const guidePanel = $('#guide-panel');
    const guideBody = $('#guide-body');
    const btnCloseGuide = $('#btn-close-guide');

    /* ---------------------------------------------------------
       3. ONBOARDING
       --------------------------------------------------------- */
    function checkOnb() {
        btnStart.disabled = !(inpUser.value.trim() && inpRepo.value.trim());
    }
    inpUser.addEventListener('input', checkOnb);
    inpRepo.addEventListener('input', checkOnb);

    btnStart.addEventListener('click', () => {
        state.user = inpUser.value.trim().replace(/\s/g, '-');
        state.repo = inpRepo.value.trim().replace(/\s/g, '-');
        if (!/^[a-zA-Z0-9_-]+$/.test(state.user) || !/^[a-zA-Z0-9_.-]+$/.test(state.repo)) {
            onbError.textContent = 'Caractères invalides (lettres, chiffres, tirets uniquement).';
            return;
        }
        overlay.style.opacity = '0';
        setTimeout(() => { overlay.style.display = 'none'; }, 300);
        tbRepo.textContent = state.user + '/' + state.repo;
        ghUser.textContent = state.user;
        ghRepo.textContent = state.repo;
        termInput.disabled = false;
        termInput.focus();
        updatePrompt();
        addLine('Environnement prêt. Tu es dans ~/'.replace('~/', '~/' + state.repo), 'sys');
        addLine('Fichiers détectés : index.html, style.css', 'sys');
        addLine('Tape "help" pour la liste des commandes.', 'info');
        simulateModify();
    });

    /* ---------------------------------------------------------
       4. TERMINAL I/O
       --------------------------------------------------------- */
    let cmdHistory = [];
    let histIdx = -1;

    function addLine(text, cls) {
        const d = document.createElement('div');
        d.className = 't-line ' + (cls || '');
        d.innerHTML = text;
        termHistory.appendChild(d);
        termHistory.scrollTop = termHistory.scrollHeight;
    }

    function clearTerm() {
        termHistory.innerHTML = '';
    }

    function updatePrompt() {
        termPrompt.textContent = state.user + '@' + state.branch + ':~/' + state.repo + '$ ';
    }

    termInput.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && termSuggest.textContent) {
            e.preventDefault();
            termInput.value += termSuggest.textContent;
            termSuggest.textContent = '';
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (histIdx < cmdHistory.length - 1) {
                histIdx++;
                termInput.value = cmdHistory[cmdHistory.length - 1 - histIdx];
                termInput.dispatchEvent(new Event('input'));
            }
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            const val = termInput.value.trim();
            termInput.value = '';
            termSuggest.textContent = '';
            if (val) {
                cmdHistory.push(val);
                histIdx = -1;
                processCmd(val);
            }
        }
    });

    termInput.addEventListener('input', () => {
        const v = termInput.value;
        termSuggest.textContent = '';
        if (!v) return;
        for (let i = 0; i < CMDS.length; i++) {
            if (CMDS[i].syntax.startsWith(v) && CMDS[i].syntax !== v) {
                termSuggest.textContent = CMDS[i].syntax.slice(v.length);
                break;
            }
        }
    });

    btnClear.addEventListener('click', clearTerm);

    /* ---------------------------------------------------------
       5. BASE DE DONNÉES COMMANDES
       --------------------------------------------------------- */
    const CMDS = [
        { syntax: 'git init', pattern: /^git init$/, exec: cmdInit },
        { syntax: 'git clone [url]', pattern: /^git clone\s+\S+/, exec: cmdClone },
        { syntax: 'git status', pattern: /^git status$/, exec: cmdStatus },
        { syntax: 'git add .', pattern: /^git add\s+\.$/, exec: cmdAddDot },
        { syntax: 'git add [fichier]', pattern: /^git add\s+\S+$/, exec: cmdAddFile },
        { syntax: 'git commit -m "msg"', pattern: /^git commit\s+-m\s+.+$/, exec: cmdCommit },
        { syntax: 'git commit --amend', pattern: /^git commit\s+--amend(\s+--no-edit|\s+-m\s+.+)?$/, exec: cmdAmend },
        { syntax: 'git log', pattern: /^git log(\s+--oneline)?$/, exec: cmdLog },
        { syntax: 'git log --oneline --graph', pattern: /^git log\s+--oneline\s+--graph/, exec: cmdLogGraph },
        { syntax: 'git diff', pattern: /^git diff(\s+--staged|\s+\S+\.\.\S+)?$/, exec: cmdDiff },
        { syntax: 'git branch', pattern: /^git branch$/, exec: cmdBranchList },
        { syntax: 'git branch [nom]', pattern: /^git branch\s+[a-zA-Z]\S*$/, exec: cmdBranchCreate },
        { syntax: 'git branch -d [nom]', pattern: /^git branch\s+-d\s+\S+$/, exec: cmdBranchDel },
        { syntax: 'git branch -D [nom]', pattern: /^git branch\s+-D\s+\S+$/, exec: cmdBranchDelForce },
        { syntax: 'git switch [nom]', pattern: /^git switch\s+[a-zA-Z]\S*$/, exec: cmdSwitch },
        { syntax: 'git switch -c [nom]', pattern: /^git switch\s+-c\s+\S+$/, exec: cmdSwitchCreate },
        { syntax: 'git checkout [nom]', pattern: /^git checkout\s+[a-zA-Z]\S*$/, exec: cmdSwitch },
        { syntax: 'git checkout -b [nom]', pattern: /^git checkout\s+-b\s+\S+$/, exec: cmdSwitchCreate },
        { syntax: 'git checkout [hash]', pattern: /^git checkout\s+[a-f0-9]{4,40}$/, exec: cmdCheckoutHash },
        { syntax: 'git merge [nom]', pattern: /^git merge\s+[a-zA-Z]\S*$/, exec: cmdMerge },
        { syntax: 'git merge --abort', pattern: /^git merge\s+--abort$/, exec: () => addLine('Aucun merge en cours.', 'info') },
        { syntax: 'git pull', pattern: /^git pull(\s+origin\s+\S+)?$/, exec: cmdPull },
        { syntax: 'git push', pattern: /^git push$/, exec: cmdPush },
        { syntax: 'git push -u origin [branche]', pattern: /^git push\s+-u\s+origin\s+\S+$/, exec: cmdPushU },
        { syntax: 'git push origin --delete [nom]', pattern: /^git push\s+origin\s+--delete\s+\S+$/, exec: cmdPushDelete },
        { syntax: 'git fetch', pattern: /^git fetch(\s+origin)?$/, exec: cmdFetch },
        { syntax: 'git remote -v', pattern: /^git remote(\s+-v)?$/, exec: cmdRemoteV },
        { syntax: 'git remote add origin [url]', pattern: /^git remote\s+add\s+\S+\s+\S+$/, exec: cmdRemoteAdd },
        { syntax: 'git remote remove [nom]', pattern: /^git remote\s+remove\s+\S+$/, exec: cmdRemoteRemove },
        { syntax: 'git stash', pattern: /^git stash$/, exec: cmdStash },
        { syntax: 'git stash pop', pattern: /^git stash\s+pop$/, exec: cmdStashPop },
        { syntax: 'git stash list', pattern: /^git stash\s+list$/, exec: () => addLine(state.stash.length ? state.stash.map((s,i) => `stash@{${i}}: ${s}`).join('\n') : 'Aucun stash.', 'info') },
        { syntax: 'git reset --soft HEAD~N', pattern: /^git reset\s+--soft\s+HEAD~\d+$/, exec: cmdResetSoft },
        { syntax: 'git reset --hard HEAD~N', pattern: /^git reset\s+--hard\s+HEAD~\d+$/, exec: cmdResetHard },
        { syntax: 'git reset --hard [hash]', pattern: /^git reset\s+--hard\s+[a-f0-9]{4,40}$/, exec: cmdResetHardHash },
        { syntax: 'git revert [hash]', pattern: /^git revert(\s+-m\s+\d+)?\s+[a-f0-9]{4,40}$/, exec: cmdRevert },
        { syntax: 'git rebase [branche]', pattern: /^git rebase\s+[a-zA-Z]\S*$/, exec: cmdRebase },
        { syntax: 'git rebase --continue', pattern: /^git rebase\s+--continue$/, exec: () => addLine('Rebase continué.', 'ok') },
        { syntax: 'git rebase --abort', pattern: /^git rebase\s+--abort$/, exec: () => addLine('Rebase annulé.', 'ok') },
        { syntax: 'git cherry-pick [hash]', pattern: /^git cherry-pick\s+[a-f0-9]{4,40}$/, exec: cmdCherryPick },
        { syntax: 'git reflog', pattern: /^git reflog$/, exec: cmdReflog },
        { syntax: 'clear', pattern: /^clear$/, exec: clearTerm },
        { syntax: 'help', pattern: /^help$/, exec: cmdHelp }
    ];

    /* ---------------------------------------------------------
       6. LEVENSHTEIN & PROCESSING
       --------------------------------------------------------- */
    function levenshtein(a, b) {
        if (!a.length) return b.length; if (!b.length) return a.length;
        const m = [];
        for (let i = 0; i <= b.length; i++) m[i] = [i];
        for (let j = 0; j <= a.length; j++) m[0][j] = j;
        for (let i = 1; i <= b.length; i++) {
            for (let j = 1; j <= a.length; j++) {
                m[i][j] = b[i-1] === a[j-1] ? m[i-1][j-1] : Math.min(m[i-1][j-1]+1, m[i][j-1]+1, m[i-1][j]+1);
            }
        }
        return m[b.length][a.length];
    }

    function closestMatch(input) {
        let min = Infinity, best = null;
        CMDS.forEach(c => {
            if (c.syntax === 'clear' || c.syntax === 'help') return;
            const d = levenshtein(input, c.syntax);
            if (d < min) { min = d; best = c; }
        });
        return { cmd: best, dist: min };
    }

    function processCmd(raw) {
        addLine(`<span style="color:var(--green)">${termPrompt.textContent}</span>${raw}`, 'cmd');
        
        // Détections d'erreurs spécifiques courantes
        if (/^git remote\s+origin\s+\S+/.test(raw) && !/^git remote\s+add/.test(raw)) {
            addLine('✖ Commande incorrecte.', 'err');
            addLine('→ "git remote origin main" n\'est pas une syntaxe valide.', 'warn');
            addLine('→ Syntaxe correcte : <code>git remote add origin [url]</code>', 'warn');
            return;
        }
        if (/^git add\s+"?$/.test(raw)) {
            addLine('✖ Il manque le fichier ou le flag.', 'err');
            addLine('→ Utilise <code>git add .</code> pour tout ajouter, ou <code>git add [fichier]</code>.', 'warn');
            return;
        }

        let matched = null;
        for (let i = 0; i < CMDS.length; i++) {
            if (CMDS[i].pattern.test(raw)) { matched = CMDS[i]; break; }
        }

        if (matched) {
            matched.exec(raw);
        } else {
            addLine('✖ Commande non reconnue.', 'err');
            const c = closestMatch(raw);
            if (c.cmd && c.dist <= 10) {
                addLine(`→ Syntaxe proche : <code style="color:var(--cyan)">${c.cmd.syntax}</code>`, 'warn');
            } else {
                addLine('→ Tape "help" pour voir les commandes disponibles.', 'warn');
            }
        }
    }

    /* ---------------------------------------------------------
       7. SIMULATION D'ÉTAT (FICHIERS)
       --------------------------------------------------------- */
    function simulateModify() {
        if (!state.modified.find(f => f.name === 'index.html')) {
            state.modified.push({ name: 'index.html', status: 'modified' });
        }
        if (!state.modified.find(f => f.name === 'style.css')) {
            state.modified.push({ name: 'style.css', status: 'modified' });
        }
    }

    /* ---------------------------------------------------------
       8. EXÉCUTION DES COMMANDES
       --------------------------------------------------------- */
    function cmdInit() {
        addLine('Dépôt Git initialisé dans ~/'.replace('~/', '~/' + state.repo + '/.git/'), 'ok');
        state.headIdx = -1;
        advanceGuide('init');
    }

    function cmdClone(raw) {
        const url = raw.match(/\S+/g)[1];
        addLine(`Clonage de ${url}...`, 'info');
        setTimeout(() => { addLine('✓ Dépôt cloné. Remote "origin" configuré.', 'ok'); state.remotes.origin = url; updateAll(); }, 400);
    }

    function cmdStatus() {
        addLine(`Sur la branche <span style="color:${getBranchColor(state.branch)}">${state.branch}</span>`, 'info');
        const all = [...state.staged, ...state.modified];
        if (!all.length && state.staged.length === 0) {
            addLine('Rien à committer, arbre de travail propre.', 'ok');
        }
        if (state.staged.length) {
            addLine('Modifications qui seront validées :', 'warn');
            state.staged.forEach(f => addLine(`  <span style="color:var(--green)">nouveau fichier : ${f.name}</span>`, 'info'));
        }
        if (state.modified.length) {
            addLine('Modifications non indexées :', 'warn');
            state.modified.forEach(f => addLine(`  <span style="color:var(--red)">modifié : ${f.name}</span>`, 'info'));
        }
    }

    function cmdAddDot() {
        state.staged.push(...state.modified.splice(0));
        addLine(`✓ ${state.staged.length} fichier(s) indexé(s).`, 'ok');
        advanceGuide('add');
        updateGitHub();
    }

    function cmdAddFile(raw) {
        const f = raw.split(/\s+/)[1];
        const idx = state.modified.findIndex(m => m.name === f);
        if (idx > -1) {
            state.staged.push(state.modified.splice(idx, 1)[0]);
            addLine(`✓ ${f} indexé.`, 'ok');
        } else {
            addLine(`Fichier ${f} non modifié ou introuvable.`, 'err');
        }
        updateGitHub();
    }

    function cmdCommit(raw) {
        if (!state.staged.length) { addLine('Rien à committer. Fais "git add" d\'abord.', 'err'); return; }
        const msg = raw.match(/"(.+?)"/)?.[1] || raw.match(/'(.+?)'/)?.[1] || 'commit';
        const hash = genHash();
        const parents = state.headIdx >= 0 ? [state.localCommits[state.headIdx].hash] : [];
        state.localCommits.push({ hash, msg, branch: state.branch, parents, isMerge: false, time: now() });
        state.headIdx = state.localCommits.length - 1;
        state.staged = [];
        addLine(`<span style="color:var(--cyan)">[${state.branch} ${hash}]</span> ${msg}`, 'ok');
        addLine(` ${state.staged.length ? 0 : 2} fichiers modifiés`, 'info');
        simulateModify();
        advanceGuide('commit');
        updateAll();
    }

    function cmdAmend(raw) {
        if (state.headIdx < 0) { addLine('Aucun commit à modifier.', 'err'); return; }
        const last = state.localCommits[state.headIdx];
        const msgMatch = raw.match(/-m\s+["'](.+?)["']/);
        if (msgMatch) last.msg = msgMatch[1];
        addLine(`✓ Commit ${last.hash} modifié.`, 'ok');
        updateAll();
        advanceGuide('amend');
    }

    function cmdLog() {
        if (!state.localCommits.length) { addLine('Aucun commit.', 'info'); return; }
        state.localCommits.slice().reverse().forEach(c => {
            const head = state.localCommits[state.headIdx].hash === c.hash ? ` (HEAD -> ${c.branch})` : ` (${c.branch})`;
            addLine(`<span style="color:var(--cyan)">${c.hash}</span>${head} ${c.msg}`, 'info');
        });
    }

    function cmdLogGraph() { cmdLog(); addLine('(Graphique visible dans le panneau "Git Graph")', 'sys'); }

    function cmdDiff() { 
        if(state.modified.length) {
            addLine('diff --git a/index.html b/index.html', 'info');
            addLine('<span style="color:var(--red)">- &lt;div class="old"&gt;</span>', 'err');
            addLine('<span style="color:var(--green)">+ &lt;div class="new"&gt;</span>', 'ok');
        } else { addLine('Aucune différence.', 'info'); }
    }

    function cmdBranchList() {
        if (!state.branches.length) { addLine('Aucune branche.', 'info'); return; }
        state.branches.forEach(b => {
            const active = b.name === state.branch ? '* ' : '  ';
            addLine(`${active}<span style="color:${getBranchColor(b.name)}">${b.name}</span>`, 'info');
        });
    }

    function cmdBranchCreate(raw) {
        const name = raw.split(/\s+/).pop();
        if (state.branches.find(b => b.name === name)) { addLine(`Branche ${name} existe déjà.`, 'err'); return; }
        state.branches.push({ name, color: getBranchColor(name), track: false });
        addLine(`✓ Branche ${name} créée (mais tu es toujours sur ${state.branch}).`, 'ok');
        updateAll();
    }

    function cmdBranchDel(raw) {
        const name = raw.split(/\s+/).pop();
        if (name === state.branch) { addLine('Impossible de supprimer la branche active.', 'err'); return; }
        state.branches = state.branches.filter(b => b.name !== name);
        addLine(`✓ Branche ${name} supprimée.`, 'ok');
        updateAll();
    }

    function cmdBranchDelForce(raw) { cmdBranchDel(raw); addLine('(Suppression forcée)', 'warn'); }

    function cmdSwitch(raw) {
        const name = raw.split(/\s+/).pop();
        if (!state.branches.find(b => b.name === name)) { addLine(`Branche ${name} inexistante.`, 'err'); return; }
        state.branch = name;
        updatePrompt();
        addLine(`✓ Basculé sur la branche <span style="color:${getBranchColor(name)}">${name}</span>.`, 'ok');
        simulateModify();
        updateAll();
        if (name !== 'main') advanceGuide('switch');
    }

    function cmdSwitchCreate(raw) {
        const name = raw.split(/\s+/).pop();
        if (state.branches.find(b => b.name === name)) { addLine(`Branche ${name} existe déjà.`, 'err'); return; }
        state.branches.push({ name, color: getBranchColor(name), track: false });
        state.branch = name;
        updatePrompt();
        addLine(`✓ Création et basculement sur <span style="color:${getBranchColor(name)}">${name}</span>.`, 'ok');
        simulateModify();
        updateAll();
        advanceGuide('branch');
    }

    function cmdCheckoutHash(raw) {
        addLine('⚠ Mode "detached HEAD". Tu inspectes un commit sans être sur une branche.', 'warn');
        addLine('Tape "git switch main" pour revenir à la normale.', 'info');
    }

    function cmdMerge(raw) {
        const name = raw.split(/\s+/).pop();
        if (!state.branches.find(b => b.name === name)) { addLine(`Branche ${name} inexistante.`, 'err'); return; }
        const targetCommits = state.localCommits.filter(c => c.branch === name);
        if (!targetCommits.length) { addLine(`Rien à fusionner depuis ${name}.`, 'err'); return; }
        
        const hash = genHash();
        const parents = [state.localCommits[state.headIdx].hash, targetCommits[targetCommits.length-1].hash];
        state.localCommits.push({ hash, msg: `Merge branch '${name}' into ${state.branch}`, branch: state.branch, parents, isMerge: true, time: now() });
        state.headIdx = state.localCommits.length - 1;
        
        addLine(`Merge fait par la stratégie 'ort'.`, 'ok');
        addLine(`Fusion de ${name} dans ${state.branch} réussie.`, 'ok');
        advanceGuide('merge');
        updateAll();
    }

    function cmdPull() {
        addLine('Déjà à jour.', 'ok');
        updateAll();
    }

    function cmdPush() {
        const branch = state.branches.find(b => b.name === state.branch);
        if (!branch.track) { addLine(`Branche ${state.branch} non liée à un remote. Utilise "git push -u origin ${state.branch}".`, 'err'); return; }
        syncToRemote();
        addLine(`✓ Poussé vers origin/${state.branch}.`, 'ok');
        advanceGuide('push');
        updateAll();
    }

    function cmdPushU(raw) {
        const name = raw.split(/\s+/).pop();
        const branch = state.branches.find(b => b.name === name);
        if (branch) branch.track = true;
        if (name === state.branch) syncToRemote();
        addLine(`✓ Poussé vers origin/${name}. Tracking configuré.`, 'ok');
        advanceGuide('push-u');
        updateAll();
    }

    function cmdPushDelete(raw) {
        const name = raw.split(/\s+/).pop();
        state.branches = state.branches.filter(b => b.name !== name);
        state.remoteCommits = state.remoteCommits.filter(c => c.branch !== name);
        addLine(`✓ Branche distante origin/${name} supprimée.`, 'ok');
        updateAll();
    }

    function cmdFetch() {
        addLine('Récupération depuis origin...', 'info');
        setTimeout(() => addLine('✓ Nouveautés récupérées (sans fusion).', 'ok'), 300);
    }

    function cmdRemoteV() {
        if (!Object.keys(state.remotes).length) { addLine('Aucun remote configuré.', 'info'); return; }
        Object.entries(state.remotes).forEach(([k,v]) => {
            addLine(`${k}\t${v} (fetch)`, 'info');
            addLine(`${k}\t${v} (push)`, 'info');
        });
    }

    function cmdRemoteAdd(raw) {
        const parts = raw.split(/\s+/);
        const name = parts[2], url = parts[3];
        state.remotes[name] = url;
        addLine(`✓ Remote ${name} ajouté -> ${url}`, 'ok');
        advanceGuide('remote');
        updateAll();
    }

    function cmdRemoteRemove(raw) {
        const name = raw.split(/\s+/).pop();
        delete state.remotes[name];
        addLine(`✓ Remote ${name} supprimé.`, 'ok');
    }

    function cmdStash() {
        if (!state.modified.length) { addLine('Rien à stasher.', 'err'); return; }
        state.stash.push(`WIP on ${state.branch}: ${state.modified.map(f=>f.name).join(', ')}`);
        state.modified = [];
        addLine('✓ Changements mis en stash.', 'ok');
        updateGitHub();
    }

    function cmdStashPop() {
        if (!state.stash.length) { addLine('Aucun stash.', 'err'); return; }
        state.stash.pop();
        simulateModify();
        addLine('✓ Stash restauré.', 'ok');
        updateGitHub();
    }

    function cmdResetSoft(raw) {
        const n = parseInt(raw.match(/HEAD~(\d+)/)[1]);
        if (n > state.localCommits.length) { addLine('Pas assez de commits.', 'err'); return; }
        for(let i=0; i<n; i++) state.staged.push({name:'index.html', status:'modified'});
        state.localCommits.splice(state.localCommits.length - n, n);
        state.headIdx = state.localCommits.length - 1;
        addLine(`✓ ${n} commit(s) annulé(s). Fichiers dans la staging area.`, 'ok');
        advanceGuide('reset');
        updateAll();
    }

    function cmdResetHard(raw) {
        const n = parseInt(raw.match(/HEAD~(\d+)/)[1]);
        if (n > state.localCommits.length) { addLine('Pas assez de commits.', 'err'); return; }
        state.localCommits.splice(state.localCommits.length - n, n);
        state.headIdx = state.localCommits.length - 1;
        state.staged = []; state.modified = [];
        addLine(`✗ ${n} commit(s) supprimé(s) avec leurs changements.`, 'err');
        updateAll();
    }

    function cmdResetHardHash(raw) {
        const hash = raw.match(/[a-f0-9]{4,40}/)[0];
        const idx = state.localCommits.findIndex(c => c.hash === hash);
        if (idx === -1) { addLine('Hash introuvable.', 'err'); return; }
        state.localCommits.splice(idx + 1);
        state.headIdx = idx;
        addLine(`✓ HEAD réinitialisé à ${hash}.`, 'ok');
        updateAll();
    }

    function cmdRevert(raw) {
        const hash = raw.match(/[a-f0-9]{4,40}/)[0];
        const original = state.localCommits.find(c => c.hash === hash);
        if (!original) { addLine('Hash introuvable.', 'err'); return; }
        const newHash = genHash();
        state.localCommits.push({ hash: newHash, msg: `Revert "${original.msg}"`, branch: state.branch, parents: [state.localCommits[state.headIdx].hash], isMerge: false, time: now() });
        state.headIdx = state.localCommits.length - 1;
        addLine(`✓ Commit de revert créé : ${newHash}`, 'ok');
        advanceGuide('revert');
        updateAll();
    }

    function cmdRebase(raw) {
        const name = raw.split(/\s+/).pop();
        addLine(`Rebase de ${state.branch} sur ${name}...`, 'info');
        setTimeout(() => addLine(`✓ Rebase réussi.`, 'ok'), 400);
    }

    function cmdCherryPick(raw) {
        const hash = raw.match(/[a-f0-9]{4,40}/)[0];
        const original = state.localCommits.find(c => c.hash === hash);
        if (!original) { addLine('Hash introuvable.', 'err'); return; }
        const newHash = genHash();
        state.localCommits.push({ hash: newHash, msg: original.msg, branch: state.branch, parents: [state.localCommits[state.headIdx].hash], isMerge: false, time: now() });
        state.headIdx = state.localCommits.length - 1;
        addLine(`✓ Commit ${newHash} cherry-pické.`, 'ok');
        updateAll();
    }

    function cmdReflog() {
        if (!state.localCommits.length) { addLine('Vide.', 'info'); return; }
        state.localCommits.forEach((c,i) => addLine(`${c.hash} HEAD@{${i}}: ${c.msg}`, 'info'));
    }

    function cmdHelp() {
        addLine('--- COMMANDES DISPONIBLES ---', 'sys');
        CMDS.filter(c=>c.syntax!=='clear'&&c.syntax!=='help').forEach(c => addLine(`  ${c.syntax}`, 'info'));
    }

    function syncToRemote() {
        state.localCommits.forEach(c => {
            if (!state.remoteCommits.find(r => r.hash === c.hash)) {
                state.remoteCommits.push({...c});
            }
        });
    }

    /* ---------------------------------------------------------
       9. MISE À JOUR UI (GITHUB & GRAPH)
       --------------------------------------------------------- */
    function updateAll() { updateGitHub(); drawGraph(); }

    function updateGitHub() {
        // Files
        const allFiles = [{ name: 'index.html', icon: '📄' }, { name: 'style.css', icon: '🎨' }];
        let html = '<div class="gh-file-row head"><span>Fichier</span><span>Statut</span></div>';
        allFiles.forEach(f => {
            const mod = state.modified.find(m => m.name === f.name);
            const stg = state.staged.find(s => s.name === f.name);
            let status = '<span class="gh-status clean">Clean</span>';
            if (mod) status = '<span class="gh-status modified">Modified</span>';
            if (stg) status = '<span class="gh-status added">Staged</span>';
            html += `<div class="gh-file-row"><span>${f.icon} ${f.name}</span>${status}</div>`;
        });
        ghFiles.innerHTML = html;

        // Commits
        const pushed = state.remoteCommits.slice().reverse();
        ghCountCommit.textContent = pushed.length;
        if (!pushed.length) {
            ghCommitsList.innerHTML = '<div class="gh-empty">Aucun commit poussé.</div>';
        } else {
            let cHtml = '';
            pushed.forEach(c => {
                cHtml += `<div class="gh-commit-row"><span class="gh-commit-hash">${c.hash}</span><span class="gh-commit-msg">${c.msg}</span><span class="gh-commit-time">${c.time}</span></div>`;
            });
            ghCommitsList.innerHTML = cHtml;
        }

        // Branches
        ghCountBranch.textContent = state.branches.length;
        let bHtml = '';
        state.branches.forEach(b => {
            const isDef = b.name === 'main' ? '<span class="gh-def">Default</span>' : '';
            const cls = b.name === 'main' ? 'default' : '';
            bHtml += `<div class="gh-branch-row ${cls}"><span class="gh-branch-icon">${b.name==='main'?'⭐':'🌿'}</span> ${b.name} ${isDef}</div>`;
        });
        ghBranchesList.innerHTML = bHtml;
    }

    // Onglets GitHub
    document.querySelectorAll('.gh-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.gh-tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.gh-tab-pane').forEach(p => p.classList.remove('active'));
            tab.classList.add('active');
            document.getElementById('pane-' + tab.dataset.tab).classList.add('active');
        });
    });

    /* ---------------------------------------------------------
       10. DESSIN DU GRAPHE GIT (CANVAS)
       --------------------------------------------------------- */
    function drawGraph() {
        const dpr = window.devicePixelRatio || 1;
        const rect = graphContainer.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        canvas.style.width = rect.width + 'px';
        canvas.style.height = rect.height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, rect.width, rect.height);

        if (!state.localCommits.length) {
            ctx.fillStyle = '#3d4a6a';
            ctx.font = '12px "JetBrains Mono"';
            ctx.textAlign = 'center';
            ctx.fillText('Aucun commit', rect.width / 2, rect.height / 2);
            return;
        }

        const cols = {};
        let colIdx = 0;
        const uniqueBranches = [...new Set(state.localCommits.map(c => c.branch))];
        uniqueBranches.forEach(b => { cols[b] = colIdx; colIdx++; });
        
        const colW = Math.min(80, (rect.width - 40) / Math.max(1, uniqueBranches.length));
        const rowH = 50;
        const startX = 30;
        const startY = 30;

        state.localCommits.forEach((c, i) => {
            const x = startX + (cols[c.branch] || 0) * colW;
            const y = startY + i * rowH;
            const color = getBranchColor(c.branch);

            // Lignes parents
            c.parents.forEach(pHash => {
                const pIdx = state.localCommits.findIndex(pc => pc.hash === pHash);
                if (pIdx > -1) {
                    const p = state.localCommits[pIdx];
                    const px = startX + (cols[p.branch] || 0) * colW;
                    const py = startY + pIdx * rowH;
                    
                    ctx.beginPath();
                    ctx.moveTo(px, py);
                    if (px === x) {
                        ctx.lineTo(x, y);
                    } else {
                        ctx.bezierCurveTo(px, py + 20, x, y - 20, x, y);
                    }
                    ctx.strokeStyle = '#252e40';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }
            });

            // Cercle commit
            ctx.beginPath();
            ctx.arc(x, y, c.isMerge ? 8 : 6, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
            if (c.isMerge) { ctx.strokeStyle = '#0a0d12'; ctx.lineWidth = 2; ctx.stroke(); }

            // Label hash
            ctx.fillStyle = '#6b7a90';
            ctx.font = '10px "JetBrains Mono"';
            ctx.textAlign = 'left';
            ctx.fillText(c.hash, x + 14, y + 4);

            // Label msg
            ctx.fillStyle = '#d8dee9';
            ctx.font = '11px "Space Grotesk"';
            ctx.fillText(c.msg.substring(0, 25) + (c.msg.length > 25 ? '...' : ''), x + 80, y + 4);

            // Label HEAD
            if (i === state.headIdx) {
                ctx.fillStyle = color;
                ctx.font = 'bold 10px "JetBrains Mono"';
                ctx.fillText('HEAD', x + 14, y - 10);
            }
        });
    }

    window.addEventListener('resize', drawGraph);

    /* ---------------------------------------------------------
       11. SYSTÈME D'ACCOMPAGNEMENT GUIDÉ
       --------------------------------------------------------- */
    const GUIDE_STEPS = [
        { id: 'init', title: 'Étape 1 : Initialiser', hint: 'Tu dois initialiser Git dans ton dossier. Quelle commande permet de démarrer un dépôt ?' },
        { id: 'remote', title: 'Étape 2 : Lier le dépôt', hint: 'Maintenant, relie ce dossier à ton compte GitHub simulé. Tu dois ajouter un remote nommé "origin" avec l\'URL : <code>https://github.com/'+('${user}')+'/'+('${repo}')+'.git</code>.<br><span class="g-warn">Indice : git remote add ...</span>' },
        { id: 'add', title: 'Étape 3 : Indexer les fichiers', hint: 'Tes fichiers sont modifiés. Il faut les préparer pour le commit. Comment indexe-t-on tous les fichiers d\'un coup ?' },
        { id: 'commit', title: 'Étape 4 : Premier commit', hint: 'Fais ton premier commit avec un message de ton choix.<br><span class="g-warn">Indice : git commit -m "..."</span>' },
        { id: 'push-u', title: 'Étape 5 : Envoyer sur GitHub', hint: 'Envoie ta branche "main" sur le serveur et configure le suivi (tracking) en une commande.' },
        { id: 'branch', title: 'Étape 6 : Créer une branche', hint: 'Crée une nouvelle branche nommée "junior" et bascule dessus immédiatement.' },
        { id: 'switch', title: 'Étape 7 : Travailler sur junior', hint: 'Tu es sur junior. Simulons un changement. Tape <code>git add .</code> puis fais un commit.' },
        { id: 'push', title: 'Étape 8 : Pousser junior', hint: 'Envoie la branche "junior" sur GitHub (pense au tracking avec -u).' },
        { id: 'merge', title: 'Étape 9 : Fusionner', hint: 'Retourne sur "main", puis fusionne "junior" dedans. Observe le graphe !' },
        { id: 'revert', title: 'Étape 10 : Défusionner (Revert)', hint: 'Oops, on veut annuler ce merge. Trouve le hash du commit de merge avec <code>git log</code>, puis utilise <code>git revert [hash]</code>.' },
        { id: 'reset', title: 'Étape 11 : Reculer (Reset Soft)', hint: 'Annule le dernier commit mais garde les fichiers. Recule de 1 commit en mode "soft".' },
        { id: 'amend', title: 'Étape 12 : Avancer/Corriger (Amend)', hint: 'Recommitte proprement, puis modifie ce dernier commit avec amend pour changer son message.' },
        { id: 'end', title: 'Fin de l\'accompagnement', hint: 'Bravo ! Tu as couvert les bases de la collaboration Git. Pouss une dernière fois pour voir le résultat sur GitHub.' }
    ];

    function advanceGuide(id) {
        if (!state.isGuided) return;
        const curIdx = GUIDE_STEPS.findIndex(s => s.id === id);
        if (curIdx > -1 && curIdx >= state.guideStep) {
            state.guideStep = curIdx + 1;
            renderGuide();
        }
    }

    function renderGuide() {
        if (state.guideStep >= GUIDE_STEPS.length) {
            guideBody.innerHTML = '<span class="g-step">✓ Parcours terminé !</span><br>Explore librement le terminal.';
            btnCloseGuide.click(); // Décoche la case
            return;
        }
        const step = GUIDE_STEPS[state.guideStep];
        let hint = step.hint.replace('${user}', state.user).replace('${repo}', state.repo);
        guideBody.innerHTML = `<span class="g-step">${step.title}</span><div class="g-hint">${hint}</div>`;
    }

    chkGuide.addEventListener('change', () => {
        state.isGuided = chkGuide.checked;
        if (state.isGuided) {
            guidePanel.classList.remove('hidden');
            state.guideStep = 0;
            renderGuide();
        } else {
            guidePanel.classList.add('hidden');
        }
    });

    btnCloseGuide.addEventListener('click', () => {
        state.isGuided = false;
        chkGuide.checked = false;
        guidePanel.classList.add('hidden');
    });

})();